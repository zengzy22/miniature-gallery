import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade, BOUNDARY_UNIFORMS } from './snow.js';
import { createShoreDistanceTexture, applyOrganicMeadowShader, applySketchWaterShader } from './surface_shaders.js';

let DEM = null;
let BOUNDS = { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };
const WATER_LEVEL = 0.08;

export function initTerrainDem(gisData) {
  BOUNDS = gisData.meta?.bounds || BOUNDS;
  DEM = gisData.meta?.elevation || null;
}

/**
 * Smooth Beijing plain micro-relief from real Terrarium DEM, kept gently level inside the sacred Temple of Heaven walls.
 */
export function getGroundHeight(x, z) {
  if (!DEM || !DEM.grid) return 0;
  // Keep inner Temple of Heaven compound (WGS-84 x:-232..+18, z:-92..+158) gracefully level for altars & Danbi Bridge!
  const inPark = x > -235 && x < 22 && z > -95 && z < 162;
  if (inPark) return 0.15;
  const cols = DEM.cols;
  const rows = DEM.rows;
  const u = THREE.MathUtils.clamp((x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX), 0, 1) * (cols - 1);
  const v = THREE.MathUtils.clamp((z - BOUNDS.minZ) / (BOUNDS.maxZ - BOUNDS.minZ), 0, 1) * (rows - 1);
  const ix = Math.min(cols - 2, Math.floor(u));
  const iz = Math.min(rows - 2, Math.floor(v));
  const fx = u - ix, fz = v - iz;
  const g = DEM.grid;
  const h00 = g[iz * cols + ix], h10 = g[iz * cols + ix + 1];
  const h01 = g[(iz + 1) * cols + ix], h11 = g[(iz + 1) * cols + ix + 1];
  const elevM = (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
  const rawH = Math.max(0, (elevM - DEM.minElevM) * (1 / 6.0) * 0.25);
  const dPark = Math.max(-235 - x, x - 22, -95 - z, z - 162, 0);
  const edgeBlend = THREE.MathUtils.smoothstep(dPark, 0, 35);
  return THREE.MathUtils.lerp(0.15, rawH, edgeBlend);
}

function smoothCurvedRing(ring, iterations = 1, bounds = BOUNDS) {
  if (!ring || ring.length < 5) return ring;
  let pts = ring.slice(0, -1);
  const bMinX = bounds.minX + 0.6, bMaxX = bounds.maxX - 0.6;
  const bMinZ = bounds.minZ + 0.6, bMaxZ = bounds.maxZ - 0.6;
  for (let it = 0; it < iterations; it++) {
    const n = pts.length;
    if (n < 4 || n > 1000) break;
    const next = [];
    for (let i = 0; i < n; i++) {
      const pPrev = pts[(i - 1 + n) % n], pCur = pts[i], pNext = pts[(i + 1) % n];
      const v1x = pCur[0] - pPrev[0], v1z = pCur[1] - pPrev[1];
      const v2x = pNext[0] - pCur[0], v2z = pNext[1] - pCur[1];
      const l1 = Math.hypot(v1x, v1z), l2 = Math.hypot(v2x, v2z);
      const onClip = pCur[0] <= bMinX || pCur[0] >= bMaxX || pCur[1] <= bMinZ || pCur[1] >= bMaxZ;
      if (onClip || l1 < 0.25 || l2 < 0.25) { next.push(pCur); continue; }
      const cosAng = (v1x * v2x + v1z * v2z) / (l1 * l2);
      if (cosAng > -0.15 && cosAng < 0.996) {
        const pull1 = Math.min(0.24, 1.0 / l1), pull2 = Math.min(0.24, 1.0 / l2);
        next.push([pCur[0] - v1x * pull1, pCur[1] - v1z * pull1]);
        next.push([pCur[0] + v2x * pull2, pCur[1] + v2z * pull2]);
      } else next.push(pCur);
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

function buildFlatMergedPolygons(polyList, yOffset, smoothPasses = 1, bounds = BOUNDS) {
  const geos = [];
  for (let i = 0; i < polyList.length; i++) {
    const p = polyList[i];
    const shape = gisPolyToShape(p.outer, p.holes, smoothPasses, bounds);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1);
      g.rotateX(-Math.PI / 2);
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();
      const pos = nonIdx.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        pos.setY(v, getGroundHeight(pos.getX(v), pos.getZ(v)) + yOffset);
      }
      for (const name of Object.keys(nonIdx.attributes)) {
        if (name !== 'position' && name !== 'normal') nonIdx.deleteAttribute(name);
      }
      nonIdx.computeVertexNormals();
      geos.push(nonIdx);
    } catch {
      // skip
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
    const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

function distToRing(px, pz, ring) {
  let minD = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = ring[i][0], az = ring[i][1], bx = ring[i + 1][0], bz = ring[i + 1][1];
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq < 1e-8 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
    const d = Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
    if (d < minD) minD = d;
  }
  return minD;
}

export function buildSpatialMask(gisData, heroClearZones = []) {
  const b = gisData.meta?.bounds || BOUNDS;
  const minX = Math.floor(b.minX), maxX = Math.ceil(b.maxX);
  const minZ = Math.floor(b.minZ), maxZ = Math.ceil(b.maxZ);
  const w = maxX - minX, h = maxZ - minZ;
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
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
      if (z < bz0) bz0 = z; if (z > bz1) bz1 = z;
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
        for (const hole of holes || []) if (pointInRing(px, pz, hole)) { inHole = true; break; }
        if (!inHole) grid[iz * w + ix] |= flag;
      }
    }
  }

  for (const bld of gisData.buildings || []) rasterizePoly(bld.outer, bld.holes, 1);
  for (const r of gisData.roads || []) rasterizePoly(r.outer, r.holes, 2);
  for (const s of gisData.sidewalks || []) rasterizePoly(s.outer, s.holes, 4);
  for (const wt of gisData.waters || []) rasterizePoly(wt.outer, wt.holes, 8);

  // Mark palace walls & sacred altar courtyards with flag 16 so ancient cypresses frame them cleanly!
  for (const seg of gisData.wallSegments || []) {
    for (let i = 0; i < seg.pts.length - 1; i++) {
      const [ax, az] = seg.pts[i], [bx, bz] = seg.pts[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        markDisk(ax + (bx - ax) * t, az + (bz - az) * t, 1.8, 16);
      }
    }
  }
  for (const z of heroClearZones) {
    if (z.rect) {
      const [rx0, rz0, rx1, rz1] = z.rect;
      const ix0 = Math.max(0, Math.floor(rx0 - minX)), ix1 = Math.min(w - 1, Math.ceil(rx1 - minX));
      const iz0 = Math.max(0, Math.floor(rz0 - minZ)), iz1 = Math.min(h - 1, Math.ceil(rz1 - minZ));
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) grid[iz * w + ix] |= 16;
    } else {
      markDisk(z.x, z.z, z.r, 16);
    }
  }

  return {
    getFlags(x, z) {
      const ix = Math.floor(x - minX), iz = Math.floor(z - minZ);
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
  };
}

const WATER_VERT = /* glsl */ `
  attribute float aShoreDist;
  varying vec3 vWorldPos;
  varying float vShoreDist;
  void main() {
    vShoreDist = aShoreDist;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShoreColor;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform float uDusk;
  uniform float uWinter;
  uniform vec4 uMapBounds;
  uniform vec3 uEdgeColor;
  uniform float uEdgeFadeWidth;
  varying vec3 vWorldPos;
  varying float vShoreDist;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    vec2 wp = vWorldPos.xz;
    float f1 = vnoise(wp * 0.16 + vec2(uTime * 0.18, -uTime * 0.12));
    float d = max(0.0, vShoreDist + (f1 - 0.5) * 0.45);
    vec3 col = mix(uShoreColor, uShallowColor, smoothstep(0.0, 2.4, d));
    col = mix(col, uDeepColor, smoothstep(1.6, 8.5, d));
    float foam = (1.0 - smoothstep(0.0, 0.7 + uWinter * 0.6, d)) * (0.35 + uWinter * 0.4) * (1.0 - uDusk * 0.4);
    col = mix(col, uFoamColor, foam);
    float alpha = mix(0.35, 0.94, smoothstep(0.0, 1.4, d));

    float _wob = sin(wp.x * 0.019 + wp.y * 0.014) * 18.0 + cos(wp.y * 0.027 - wp.x * 0.012) * 12.0;
    float _dx = min(wp.x - uMapBounds.x, uMapBounds.y - wp.x) + _wob;
    float _dz = min(wp.y - uMapBounds.z, uMapBounds.w - wp.y) - _wob * 0.7;
    float _cx = max(0.0, uEdgeFadeWidth - _dx);
    float _cz = max(0.0, uEdgeFadeWidth - _dz);
    float _edgeT = clamp(length(vec2(_cx, _cz)) / uEdgeFadeWidth, 0.0, 1.0);
    float _fade = clamp(pow(_edgeT * _edgeT * (3.0 - 2.0 * _edgeT), 0.9) * 1.18, 0.0, 1.0);
    col = mix(col, uEdgeColor, _fade);
    alpha *= (1.0 - _fade * 0.98);
    gl_FragColor = vec4(col, alpha);
  }
`;

function buildSmoothWaterGeometry(waters, bounds) {
  const geos = [];
  const bMinX = bounds.minX + 1.5, bMaxX = bounds.maxX - 1.5;
  const bMinZ = bounds.minZ + 1.5, bMaxZ = bounds.maxZ - 1.5;
  for (const wt of waters || []) {
    const outer = smoothCurvedRing(wt.outer, 2, bounds);
    if (!outer || outer.length < 4) continue;
    const shape = gisPolyToShape(outer, wt.holes, 0, bounds);
    if (!shape) continue;
    try {
      const sg = new THREE.ShapeGeometry(shape, 2);
      sg.rotateX(-Math.PI / 2);
      let nonIdx = sg.toNonIndexed();
      sg.dispose();
      const pos = nonIdx.attributes.position;
      const dists = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        pos.setY(i, getGroundHeight(vx, vz) + WATER_LEVEL + 0.14);
        let d = distToRing(vx, vz, outer);
        if (vx < bMinX || vx > bMaxX || vz < bMinZ || vz > bMaxZ) d = Math.max(d, 10.0);
        dists[i] = d;
      }
      nonIdx.setAttribute('aShoreDist', new THREE.BufferAttribute(dists, 1));
      for (const name of Object.keys(nonIdx.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'aShoreDist') nonIdx.deleteAttribute(name);
      }
      nonIdx.computeVertexNormals();
      geos.push(nonIdx);
    } catch {
      // skip
    }
  }
  if (geos.length === 0) return new THREE.BufferGeometry();
  const merged = BufferGeometryUtils.mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

export function buildTiantanTerrainAndWater(scene, gisData, spatialMask = null) {
  initTerrainDem(gisData);
  const group = new THREE.Group();
  group.name = 'TiantanTerrain';

  const bounds = gisData.meta?.bounds || BOUNDS;
  const mapW = bounds.maxX - bounds.minX;
  const mapD = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  const terrainGeo = new THREE.PlaneGeometry(mapW, mapD, 300, 250);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(centerX, 0, centerZ);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, getGroundHeight(pos.getX(i), pos.getZ(i)));
  const facetedGeo = terrainGeo.toNonIndexed();
  terrainGeo.dispose();
  facetedGeo.computeVertexNormals();

  const fPos = facetedGeo.attributes.position;
  const fCount = fPos.count;
  const faceShade = new Float32Array(fCount);
  const faceUrban = new Float32Array(fCount);
  const colors = new Float32Array(fCount * 3);

  for (let i = 0; i < fCount; i++) {
    const vx = fPos.getX(i), vz = fPos.getZ(i);
    // Smooth uniform deep parkland grass inside the sacred Temple of Heaven walls (x:-232..+18, z:-92..+158)
    faceShade[i] = THREE.MathUtils.clamp(0.5 + Math.sin(vx * 0.04) * Math.cos(vz * 0.042) * 0.13, 0.25, 0.75);
    const dOut = Math.max(-232 - vx, vx - 18, -92 - vz, vz - 158, 0);
    faceUrban[i] = THREE.MathUtils.smoothstep(dOut, 0, 26) * 0.54;
  }
  facetedGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const shoreDistTex = spatialMask ? createShoreDistanceTexture(spatialMask, bounds) : null;
  const shoreBoundsVec = new THREE.Vector4(bounds.minX, bounds.maxX - bounds.minX, bounds.minZ, bounds.maxZ - bounds.minZ);
  const groundUniforms = { uShoreTex: { value: shoreDistTex }, uShoreBounds: { value: shoreBoundsVec }, uNight: { value: 0 } };
  const rawTerrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: true });
  applyOrganicMeadowShader(rawTerrainMat, groundUniforms, { baseElev: 0.0, maxElev: 10.0, cacheKey: 'tiantan-organic-meadow-v5' });
  const terrainMat = applySnowCoating(rawTerrainMat, { pattern: 'pavement', coverage: 0.92, threshold: 0.44 });
  const terrainMesh = new THREE.Mesh(facetedGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  const sidewalkMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ece5d4', roughness: 0.89, flatShading: true }),
    { pattern: 'pavement', coverage: 0.9, threshold: 0.45 }
  );
  if ((gisData.sidewalks || []).length > 0) {
    const walkMesh = new THREE.Mesh(buildFlatMergedPolygons(gisData.sidewalks, 0.06, 1, bounds), sidewalkMat);
    walkMesh.receiveShadow = true;
    group.add(walkMesh);
  }

  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#6b727d', roughness: 0.88, metalness: 0.04, flatShading: true }),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );
  if ((gisData.roads || []).length > 0) {
    const roadMesh = new THREE.Mesh(buildFlatMergedPolygons(gisData.roads, 0.12, 2, bounds), roadMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  const waterBankMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#dfd2b0', roughness: 0.92, flatShading: true })
  );
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#9ec6c9') },
    uShallow: { value: new THREE.Color('#6fa0b2') },
    uDeep: { value: new THREE.Color('#507e96') },
    uFoam: { value: new THREE.Color('#e9f4f7') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };
  const rawWaterMat = new THREE.MeshStandardMaterial({ color: '#5c8ca3', roughness: 0.44, metalness: 0.02, flatShading: false });
  if (shoreDistTex) applySketchWaterShader(rawWaterMat, waterUniforms, { cacheKey: 'tiantan-sketch-water-v5' });
  const waterMat = applyBoundaryFade(rawWaterMat);
  if ((gisData.waters || []).length > 0) {
    const bankMesh = new THREE.Mesh(buildFlatMergedPolygons(gisData.waters, 0.04, 2, bounds), waterBankMat);
    bankMesh.receiveShadow = true;
    const waterMesh = new THREE.Mesh(buildSmoothWaterGeometry(gisData.waters, bounds), waterMat);
    waterMesh.receiveShadow = true;
    waterMesh.renderOrder = 2;
    group.add(bankMesh, waterMesh);
  }

  scene.add(group);

  const tmpC1 = new THREE.Color();
  const urbanBase = new THREE.Color();

  return {
    group,
    updateSeason(state) {
      const colAttr = facetedGeo.attributes.color;
      const arr = colAttr.array;
      const winter = state.weights[3];
      urbanBase.copy(state.pathColor).multiplyScalar(0.88).lerp(state.snowTint, winter * 0.78);
      for (let i = 0; i < fCount; i++) {
        const s = faceShade[i];
        if (s < 0.5) tmpC1.copy(state.grassLight).lerp(state.grassMid, s * 2);
        else tmpC1.copy(state.grassMid).lerp(state.grassDark, (s - 0.5) * 2);
        if (faceUrban[i] > 0.01) tmpC1.lerp(urbanBase, faceUrban[i]);
        arr[i * 3] = tmpC1.r; arr[i * 3 + 1] = tmpC1.g; arr[i * 3 + 2] = tmpC1.b;
      }
      colAttr.needsUpdate = true;

      sidewalkMat.color.copy(state.pathColor);
      const night = state.nightFactor;
      roadMat.color.copy(state.roadColor).lerp(new THREE.Color('#343c4d'), night * 0.56);
      waterBankMat.color.copy(state.bankSand).lerp(new THREE.Color('#545e6e'), night * 0.68).lerp(state.snowTint, winter * 0.65);
    },
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed * 1.5;
      waterUniforms.uShore.value.copy(state.waterShore);
      waterUniforms.uShallow.value.copy(state.waterShallow);
      waterUniforms.uDeep.value.copy(state.waterDeep);
      waterUniforms.uFoam.value.copy(state.waterFoam);
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
