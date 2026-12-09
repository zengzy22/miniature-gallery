import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade, BOUNDARY_UNIFORMS } from './snow.js';
import { applyOrganicMeadowShader } from './surface_shaders.js';

let DEM = null;
let BOUNDS = { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };

export function initTerrainDem(gisData) {
  BOUNDS = gisData.meta?.bounds || BOUNDS;
  DEM = gisData.meta?.elevation || null;
}

/**
 * Bilinear interpolation of real 1:1 Badaling Yanshan Mountain 30m DEM elevation
 * (1 world unit = 6 real meters, true 1:1 vertical mountain relief!).
 */
export function getGroundHeight(x, z) {
  if (!DEM || !DEM.grid) return 0;
  const cols = DEM.cols;
  const rows = DEM.rows;
  const u = THREE.MathUtils.clamp((x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX), 0, 1) * (cols - 1);
  const v = THREE.MathUtils.clamp((z - BOUNDS.minZ) / (BOUNDS.maxZ - BOUNDS.minZ), 0, 1) * (rows - 1);
  const ix = Math.min(cols - 2, Math.floor(u));
  const iz = Math.min(rows - 2, Math.floor(v));
  const fx = u - ix;
  const fz = v - iz;
  const g = DEM.grid;
  const h00 = g[iz * cols + ix];
  const h10 = g[iz * cols + ix + 1];
  const h01 = g[(iz + 1) * cols + ix];
  const h11 = g[(iz + 1) * cols + ix + 1];
  const elevM = (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
  return Math.max(0, (elevM - DEM.minElevM) * (1 / 6.0) * (DEM.verticalScale || 1.0));
}

export function getGroundSlope(x, z) {
  const eps = 2.0;
  const hx = (getGroundHeight(x + eps, z) - getGroundHeight(x - eps, z)) / (2 * eps);
  const hz = (getGroundHeight(x, z + eps) - getGroundHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz); // tan(slopeAngle)
}

function smoothCurvedRing(ring, iterations = 1, bounds = BOUNDS) {
  if (!ring || ring.length < 5) return ring;
  let pts = ring.slice(0, -1);
  const bMinX = bounds.minX + 0.6;
  const bMaxX = bounds.maxX - 0.6;
  const bMinZ = bounds.minZ + 0.6;
  const bMaxZ = bounds.maxZ - 0.6;

  for (let it = 0; it < iterations; it++) {
    const n = pts.length;
    if (n < 4 || n > 1000) break;
    const next = [];
    for (let i = 0; i < n; i++) {
      const pPrev = pts[(i - 1 + n) % n];
      const pCur = pts[i];
      const pNext = pts[(i + 1) % n];
      const v1x = pCur[0] - pPrev[0], v1z = pCur[1] - pPrev[1];
      const v2x = pNext[0] - pCur[0], v2z = pNext[1] - pCur[1];
      const l1 = Math.hypot(v1x, v1z), l2 = Math.hypot(v2x, v2z);
      const onClip = pCur[0] <= bMinX || pCur[0] >= bMaxX || pCur[1] <= bMinZ || pCur[1] >= bMaxZ;
      if (onClip || l1 < 0.25 || l2 < 0.25) {
        next.push(pCur);
        continue;
      }
      const cosAng = (v1x * v2x + v1z * v2z) / (l1 * l2);
      if (cosAng > -0.15 && cosAng < 0.996) {
        const pull1 = Math.min(0.24, 1.0 / l1);
        const pull2 = Math.min(0.24, 1.0 / l2);
        next.push([pCur[0] - v1x * pull1, pCur[1] - v1z * pull1]);
        next.push([pCur[0] + v2x * pull2, pCur[1] + v2z * pull2]);
      } else {
        next.push(pCur);
      }
    }
    pts = next;
  }
  pts.push(pts[0]);
  return pts;
}

export function gisPolyToShape(outer, holes = [], smoothPasses = 0, bounds = BOUNDS) {
  if (!outer || outer.length < 4) return null;
  const oRing = smoothPasses > 0 ? smoothCurvedRing(outer, smoothPasses, bounds) : outer;
  const shape = new THREE.Shape();
  shape.moveTo(oRing[0][0], -oRing[0][1]);
  for (let i = 1; i < oRing.length; i++) shape.lineTo(oRing[i][0], -oRing[i][1]);
  for (const h of holes || []) {
    if (!h || h.length < 4) continue;
    const hRing = smoothPasses > 0 ? smoothCurvedRing(h, smoothPasses, bounds) : h;
    const path = new THREE.Path();
    path.moveTo(hRing[0][0], -hRing[0][1]);
    for (let i = 1; i < hRing.length; i++) path.lineTo(hRing[i][0], -hRing[i][1]);
    shape.holes.push(path);
  }
  return shape;
}

/**
 * Drapes road / sidewalk polygons cleanly onto the steep 3D Yanshan mountains
 * with midpoint subdivision so ribbons follow curved mountain roads without floating or clipping!
 */
function buildDrapedPolygons(polyList, yOffset, smoothPasses = 1, bounds = BOUNDS) {
  const geos = [];
  for (let i = 0; i < polyList.length; i++) {
    const p = polyList[i];
    const shape = gisPolyToShape(p.outer, p.holes, smoothPasses, bounds);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1);
      g.rotateX(-Math.PI / 2);
      let nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();

      // Subdivide long triangles so paved surfaces hug 3D mountain slopes seamlessly!
      for (let pass = 0; pass < 2; pass++) {
        const pA = nonIdx.attributes.position;
        const out = [];
        for (let k = 0; k < pA.count; k += 3) {
          const ax = pA.getX(k), az = pA.getZ(k);
          const bx = pA.getX(k + 1), bz = pA.getZ(k + 1);
          const cx = pA.getX(k + 2), cz = pA.getZ(k + 2);
          const maxL = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz), Math.hypot(ax - cx, az - cz));
          if (maxL > 2.8) {
            const mabX = (ax + bx) * 0.5, mabZ = (az + bz) * 0.5;
            const mbcX = (bx + cx) * 0.5, mbcZ = (bz + cz) * 0.5;
            const mcaX = (cx + ax) * 0.5, mcaZ = (cz + az) * 0.5;
            out.push(
              ax, 0, az, mabX, 0, mabZ, mcaX, 0, mcaZ,
              mabX, 0, mabZ, bx, 0, bz, mbcX, 0, mbcZ,
              mbcX, 0, mbcZ, cx, 0, cz, mcaX, 0, mcaZ,
              mabX, 0, mabZ, mbcX, 0, mbcZ, mcaX, 0, mcaZ
            );
          } else {
            out.push(ax, 0, az, bx, 0, bz, cx, 0, cz);
          }
        }
        nonIdx.dispose();
        nonIdx = new THREE.BufferGeometry();
        nonIdx.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
      }

      const pos = nonIdx.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v), vz = pos.getZ(v);
        pos.setY(v, getGroundHeight(vx, vz) + yOffset);
      }
      for (const name of Object.keys(nonIdx.attributes)) {
        if (name !== 'position' && name !== 'normal') nonIdx.deleteAttribute(name);
      }
      nonIdx.computeVertexNormals();
      geos.push(nonIdx);
    } catch {
      // skip malformed polygon
    }
  }
  if (geos.length === 0) return new THREE.BufferGeometry();
  const merged = BufferGeometryUtils.mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

/**
 * 1-unit resolution 2D spatial bitmask:
 *   1 = building, 2 = road, 4 = sidewalk, 8 = water, 16 = Great Wall / Watchtower clearance!
 */
export function buildSpatialMask(gisData) {
  const b = gisData.meta?.bounds || BOUNDS;
  const minX = Math.floor(b.minX);
  const maxX = Math.ceil(b.maxX);
  const minZ = Math.floor(b.minZ);
  const maxZ = Math.ceil(b.maxZ);
  const w = maxX - minX;
  const h = maxZ - minZ;
  const grid = new Uint8Array(w * h);

  function markDisk(cx, cz, rad, flag) {
    const r = Math.ceil(rad);
    const ix0 = Math.max(0, Math.floor(cx - minX) - r);
    const ix1 = Math.min(w - 1, Math.floor(cx - minX) + r);
    const iz0 = Math.max(0, Math.floor(cz - minZ) - r);
    const iz1 = Math.min(h - 1, Math.floor(cz - minZ) + r);
    const rSq = rad * rad;
    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + iz + 0.5;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ix + 0.5;
        if ((px - cx) * (px - cx) + (pz - cz) * (pz - cz) <= rSq) grid[iz * w + ix] |= flag;
      }
    }
  }

  function rasterizePoly(outer, holes, flag) {
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (z < bz0) bz0 = z;
      if (z > bz1) bz1 = z;
    }
    const ix0 = Math.max(0, Math.floor(bx0 - minX));
    const ix1 = Math.min(w - 1, Math.ceil(bx1 - minX));
    const iz0 = Math.max(0, Math.floor(bz0 - minZ));
    const iz1 = Math.min(h - 1, Math.ceil(bz1 - minZ));
    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + iz + 0.5;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ix + 0.5;
        if (!pointInRing(px, pz, outer)) continue;
        let inHole = false;
        for (const hole of holes || []) {
          if (pointInRing(px, pz, hole)) { inHole = true; break; }
        }
        if (!inHole) grid[iz * w + ix] |= flag;
      }
    }
  }

  for (const bld of gisData.buildings || []) rasterizePoly(bld.outer, bld.holes, 1);
  for (const r of gisData.roads || []) rasterizePoly(r.outer, r.holes, 2);
  for (const s of gisData.sidewalks || []) rasterizePoly(s.outer, s.holes, 4);
  for (const wt of gisData.waters || []) rasterizePoly(wt.outer, wt.holes, 8);

  // Mark Great Wall rampart corridor & Watchtower footprints with flag 16 so forest trees hug cleanly beside the wall!
  for (const seg of gisData.wallSegments || []) {
    const pts = seg.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 1.2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        markDisk(ax + (bx - ax) * t, az + (bz - az) * t, 2.6, 16);
      }
    }
  }
  for (const tw of gisData.watchtowers || []) {
    markDisk(tw.x, tw.z, tw.major ? 4.2 : 3.4, 16);
  }

  return {
    getFlags(x, z) {
      const ix = Math.floor(x - minX);
      const iz = Math.floor(z - minZ);
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
  };
}

/**
 * Builds the 3D Yanshan Mountain Terrain Mesh around Badaling Great Wall:
 * - Exact-cut to GIS bounds (zero flat overhang, zero dark cutaway skirt — silky rounded-corner boundary dissolve!)
 * - Slope-aware vertex shading: deep meadow/forest green slopes + exposed weathered Yanshan granite cliffs on steep faces!
 * - Smooth draped scenic roads, plazas, and mountain water!
 */
export function buildBadalingTerrain(scene, gisData) {
  initTerrainDem(gisData);
  const group = new THREE.Group();
  group.name = 'BadalingMountainTerrain';

  const bounds = gisData.meta?.bounds || BOUNDS;
  const mapW = bounds.maxX - bounds.minX;
  const mapD = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  // High-resolution 3D mountain terrain mesh (320 x 250 = 160,000 crisp low-poly mountain facets!)
  const terrainGeo = new THREE.PlaneGeometry(mapW, mapD, 320, 250);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(centerX, 0, centerZ);

  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, getGroundHeight(pos.getX(i), pos.getZ(i)));
  }

  const facetedGeo = terrainGeo.toNonIndexed();
  terrainGeo.dispose();
  facetedGeo.computeVertexNormals();

  const fPos = facetedGeo.attributes.position;
  const fNorm = facetedGeo.attributes.normal;
  const fCount = fPos.count;
  const faceShade = new Float32Array(fCount);
  const faceRock = new Float32Array(fCount);
  const colors = new Float32Array(fCount * 3);

  for (let i = 0; i < fCount; i++) {
    const vx = fPos.getX(i);
    const vy = fPos.getY(i);
    const vz = fPos.getZ(i);
    const ny = fNorm.getY(i);

    // Gentle organic mountain grass variation (stays deep & calm per Lawn > Park Trees > Street Trees!)
    const gentleNoise = Math.sin(vx * 0.045) * Math.cos(vz * 0.048) * 0.14;
    const altBias = THREE.MathUtils.clamp(vy / 85, 0, 1) * 0.14;
    faceShade[i] = THREE.MathUtils.clamp(0.46 + gentleNoise - altBias, 0.18, 0.82);

    // Exposed weathered Yanshan granite cliffs on steep mountain faces (slope > ~30 deg)
    const rockNoise = Math.sin(vx * 0.13 + vz * 0.09) * 0.04;
    faceRock[i] = THREE.MathUtils.smoothstep(0.87 + rockNoise - ny, 0.0, 0.16);
  }
  facetedGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const groundUniforms = { uNight: { value: 0 } };
  const rawTerrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    flatShading: true,
  });
  applyOrganicMeadowShader(rawTerrainMat, groundUniforms, { baseElev: 0.0, maxElev: 62.0, cacheKey: 'badaling-organic-meadow-v5' });
  const terrainMat = applySnowCoating(rawTerrainMat, { pattern: 'roof', coverage: 0.86, threshold: 0.58 });
  const terrainMesh = new THREE.Mesh(facetedGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true; // Mountain ridges cast majestic real shadows across valleys!
  group.add(terrainMesh);

  // Draped Scenic Walkways & Plazas
  const sidewalkMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ece5d4'),
      roughness: 0.89,
      flatShading: true,
    }),
    { pattern: 'pavement', coverage: 0.9, threshold: 0.45 }
  );
  if ((gisData.sidewalks || []).length > 0) {
    const walkGeo = buildDrapedPolygons(gisData.sidewalks, 0.14, 1, bounds);
    const walkMesh = new THREE.Mesh(walkGeo, sidewalkMat);
    walkMesh.receiveShadow = true;
    group.add(walkMesh);
  }

  // Draped Mountain Scenic Roads & Expressway
  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6b727d'),
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    }),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );
  if ((gisData.roads || []).length > 0) {
    const roadGeo = buildDrapedPolygons(gisData.roads, 0.22, 2, bounds);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  // Mountain Waterbodies (if present in bbox)
  const waterMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#46b3cb'),
      roughness: 0.3,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
    })
  );
  if ((gisData.waters || []).length > 0) {
    const waterGeo = buildDrapedPolygons(gisData.waters, 0.25, 2, bounds);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    group.add(waterMesh);
  }

  scene.add(group);

  const tmpC1 = new THREE.Color();
  const rockCol = new THREE.Color();
  const graniteDay = new THREE.Color('#9c9488');
  const graniteNight = new THREE.Color('#454c5c');

  function updateTerrainColors(state) {
    const colAttr = facetedGeo.attributes.color;
    const arr = colAttr.array;
    const night = state.nightFactor;
    const winter = state.weights[3];

    rockCol
      .copy(graniteDay)
      .lerp(state.buildingWall, 0.35)
      .lerp(graniteNight, night * 0.62)
      .lerp(state.snowTint, winter * 0.28);

    for (let i = 0; i < fCount; i++) {
      const s = faceShade[i];
      if (s < 0.5) tmpC1.copy(state.grassLight).lerp(state.grassMid, s * 2);
      else tmpC1.copy(state.grassMid).lerp(state.grassDark, (s - 0.5) * 2);

      const rk = faceRock[i];
      if (rk > 0.01) tmpC1.lerp(rockCol, rk * 0.82);

      arr[i * 3] = tmpC1.r;
      arr[i * 3 + 1] = tmpC1.g;
      arr[i * 3 + 2] = tmpC1.b;
    }
    colAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason(state) {
      groundUniforms.uNight.value = state.nightFactor;
      updateTerrainColors(state);
      sidewalkMat.color.copy(state.pathColor);
      const night = state.nightFactor;
      roadMat.color.copy(state.roadColor).lerp(new THREE.Color('#343c4d'), night * 0.56);
      waterMat.color.copy(state.waterShallow);
    },
  };
}
