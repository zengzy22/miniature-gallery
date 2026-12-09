import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade, BOUNDARY_UNIFORMS } from './snow.js';
import {
  createShoreDistanceTexture,
  applyOrganicMeadowShader,
  applySketchWaterShader,
} from './surface_shaders.js';

export const HILL_TOP_Y = 3.0;
export const WATER_LEVEL = 0.08;

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Real-world terrain height centered at Washington Monument (0, 0) at 1 unit = 6 meters.
 */
export function getGroundHeight(x, z) {
  const rMon = Math.hypot(x, z);
  let y = (1 - smoothstep(12.2, 24.5, rMon)) * HILL_TOP_Y;

  const rLincoln = Math.hypot(x + 215.5, z - 3.4);
  if (rLincoln < 28) {
    y = Math.max(y, (1 - smoothstep(10, 26, rLincoln)) * 1.8);
  }

  const rCap = Math.hypot((x - 378.1) * 0.75, (z + 7.7) * 0.75);
  if (rCap < 44) {
    y = Math.max(y, (1 - smoothstep(16, 42, rCap)) * 2.2);
  }

  return y;
}

/**
 * Selective Chaikin corner-refinement pass for closed 2D polygons:
 * - Smooths obtuse / curved road bends, rounded street corners, Ellipse ovals, and water shorelines
 *   into silky high-resolution curves
 * - Preserves crisp right-angle architectural corners (cosAngle < 0.25) and map clip boundaries!
 */
function smoothCurvedRing(ring, iterations = 1, bounds = null) {
  if (!ring || ring.length < 5) return ring;
  let pts = ring.slice(0, -1); // open loop
  const bMinX = (bounds ? bounds.minX : -590) + 0.6;
  const bMaxX = (bounds ? bounds.maxX : 750) - 0.6;
  const bMinZ = (bounds ? bounds.minZ : -400) + 0.6;
  const bMaxZ = (bounds ? bounds.maxZ : 380) - 0.6;

  for (let it = 0; it < iterations; it++) {
    const n = pts.length;
    if (n < 4 || n > 1200) break;
    const next = [];
    for (let i = 0; i < n; i++) {
      const pPrev = pts[(i - 1 + n) % n];
      const pCur = pts[i];
      const pNext = pts[(i + 1) % n];

      const v1x = pCur[0] - pPrev[0];
      const v1z = pCur[1] - pPrev[1];
      const v2x = pNext[0] - pCur[0];
      const v2z = pNext[1] - pCur[1];
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);

      // Keep crisp corners / very short micro-segments / map boundary clip vertices strictly flush!
      const onClip =
        pCur[0] <= bMinX || pCur[0] >= bMaxX || pCur[1] <= bMinZ || pCur[1] >= bMaxZ;
      if (onClip || l1 < 0.25 || l2 < 0.25) {
        next.push(pCur);
        continue;
      }

      const cosAng = (v1x * v2x + v1z * v2z) / (l1 * l2);
      // Smooth curved bends & fillets (angles between ~30° and 176°) while keeping sharp acute corners crisp!
      if (cosAng > -0.15 && cosAng < 0.996) {
        const pull1 = Math.min(0.24, 1.1 / l1);
        const pull2 = Math.min(0.24, 1.1 / l2);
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

/**
 * Converts a 2D GIS polygon `{ outer, holes }` in (x, z) into a Three.js Shape in (x, -z).
 */
export function gisPolyToShape(outer, holes = [], smoothPasses = 0, bounds = null) {
  if (!outer || outer.length < 4) return null;
  const oRing = smoothPasses > 0 ? smoothCurvedRing(outer, smoothPasses, bounds) : outer;
  const shape = new THREE.Shape();
  shape.moveTo(oRing[0][0], -oRing[0][1]);
  for (let i = 1; i < oRing.length; i++) {
    shape.lineTo(oRing[i][0], -oRing[i][1]);
  }
  for (const h of holes) {
    if (!h || h.length < 4) continue;
    const hRing = smoothPasses > 0 ? smoothCurvedRing(h, smoothPasses, bounds) : h;
    const path = new THREE.Path();
    path.moveTo(hRing[0][0], -hRing[0][1]);
    for (let i = 1; i < hRing.length; i++) {
      path.lineTo(hRing[i][0], -hRing[i][1]);
    }
    shape.holes.push(path);
  }
  return shape;
}

/**
 * Merges an array of GIS polygons into ONE high-resolution BufferGeometry with smooth curved edges
 * draped cleanly onto getGroundHeight(x, z) + yOffset!
 * Also subdivides long triangles over sloped terrain (Monument Hill) so paths never float or clip!
 */
function buildMergedFlatPolygons(polyList, yOffset, smoothPasses = 1, bounds = null) {
  const geos = [];
  for (let i = 0; i < polyList.length; i++) {
    const p = polyList[i];
    const shape = gisPolyToShape(p.outer, p.holes, smoothPasses, bounds);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 2);
      g.rotateX(-Math.PI / 2);
      let nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();

      // Subdivide triangles inside Monument Hill / Capitol Hill slopes so curved paths drape smoothly!
      const pos0 = nonIdx.attributes.position;
      let needsSub = false;
      for (let v = 0; v < pos0.count; v++) {
        const vx = pos0.getX(v), vz = pos0.getZ(v);
        if (Math.hypot(vx, vz) < 30 || Math.hypot(vx - 378, vz + 8) < 46) {
          needsSub = true;
          break;
        }
      }
      if (needsSub) {
        for (let pass = 0; pass < 2; pass++) {
          const pA = nonIdx.attributes.position;
          const out = [];
          for (let k = 0; k < pA.count; k += 3) {
            const ax = pA.getX(k), az = pA.getZ(k);
            const bx = pA.getX(k + 1), bz = pA.getZ(k + 1);
            const cx = pA.getX(k + 2), cz = pA.getZ(k + 2);
            const maxL = Math.max(
              Math.hypot(bx - ax, bz - az),
              Math.hypot(cx - bx, cz - bz),
              Math.hypot(ax - cx, az - cz)
            );
            if (maxL > 2.2) {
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
      }

      const pos = nonIdx.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vz = pos.getZ(v);
        pos.setY(v, getGroundHeight(vx, vz) + yOffset);
      }
      for (const name of Object.keys(nonIdx.attributes)) {
        if (name !== 'position' && name !== 'normal') nonIdx.deleteAttribute(name);
      }
      nonIdx.computeVertexNormals();
      geos.push(nonIdx);
    } catch {
      // Skip malformed polygon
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
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToRing(px, pz, ring) {
  let minD = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = ring[i][0], az = ring[i][1];
    const bx = ring[i + 1][0], bz = ring[i + 1][1];
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq < 1e-8 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
    const d = Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Fast 2D spatial occupancy grid (1 world unit per cell):
 * Flags: 1 = building, 2 = road, 4 = sidewalk, 8 = water
 */
export function buildSpatialMask(gisData) {
  const b = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const minX = Math.floor(b.minX);
  const maxX = Math.ceil(b.maxX);
  const minZ = Math.floor(b.minZ);
  const maxZ = Math.ceil(b.maxZ);
  const w = maxX - minX;
  const h = maxZ - minZ;
  const grid = new Uint8Array(w * h);

  function rasterizePoly(outer, holes, flag, pad = 0) {
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (z < bz0) bz0 = z;
      if (z > bz1) bz1 = z;
    }
    const ix0 = Math.max(0, Math.floor(bx0 - pad - minX));
    const ix1 = Math.min(w - 1, Math.ceil(bx1 + pad - minX));
    const iz0 = Math.max(0, Math.floor(bz0 - pad - minZ));
    const iz1 = Math.min(h - 1, Math.ceil(bz1 + pad - minZ));

    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + iz + 0.5;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ix + 0.5;
        if (!pointInRing(px, pz, outer)) continue;
        let inHole = false;
        for (const hole of holes || []) {
          if (pointInRing(px, pz, hole)) {
            inHole = true;
            break;
          }
        }
        if (!inHole) grid[iz * w + ix] |= flag;
      }
    }
  }

  for (const b of gisData.buildings) rasterizePoly(b.outer, b.holes, 1, 0);
  for (const r of gisData.roads) rasterizePoly(r.outer, r.holes, 2, 0);
  for (const s of gisData.sidewalks) rasterizePoly(s.outer, s.holes, 4, 0);
  for (const wt of gisData.waters) rasterizePoly(wt.outer, wt.holes, 8, 0);

  return {
    getFlags(x, z) {
      const ix = Math.floor(x - minX);
      const iz = Math.floor(z - minZ);
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
    isOccupied(x, z, radius = 1) {
      const cx = Math.floor(x - minX);
      const cz = Math.floor(z - minZ);
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const ix = cx + dx;
          const iz = cz + dz;
          if (ix < 0 || ix >= w || iz < 0 || iz >= h) return true;
          if (grid[iz * w + ix] !== 0) return true;
        }
      }
      return false;
    },
    isNearWater(x, z, radius = 5) {
      const cx = Math.floor(x - minX);
      const cz = Math.floor(z - minZ);
      for (let dz = -radius; dz <= radius; dz += 2) {
        for (let dx = -radius; dx <= radius; dx += 2) {
          const ix = cx + dx;
          const iz = cz + dz;
          if (ix >= 0 && ix < w && iz >= 0 && iz < h && (grid[iz * w + ix] & 8) !== 0) {
            return true;
          }
        }
      }
      return false;
    },
  };
}

// ============================================================================
// NATURAL DEPTH-BLENDED SHADER FOR REAL 1:1 GIS WATERBODIES
// ============================================================================
const GIS_WATER_VERT = /* glsl */ `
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

const GIS_WATER_FRAG = /* glsl */ `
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

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 wp = vWorldPos.xz;
    float t = uTime * 0.4;
    float f1 = fbm(wp * 0.12 + vec2(t * 0.4, -t * 0.25));
    float f2 = fbm(wp * 0.25 - vec2(t * 0.3, t * 0.35));

    float d = max(0.0, vShoreDist + (f1 - 0.5) * 0.55);
    float shallowT = smoothstep(0.0, 2.8, d);
    float deepT = smoothstep(1.8, 10.5, d);

    vec3 col = mix(uShoreColor, uShallowColor, shallowT);
    col = mix(col, uDeepColor, deepT);

    col += (f1 * 0.6 + f2 * 0.4 - 0.5) * 0.055 * (1.0 - uDusk * 0.45);

    float shoreLip = 1.0 - smoothstep(0.0, 0.8 + uWinter * 0.65, d);
    float rippleBand = smoothstep(0.25, 0.7, d) * (1.0 - smoothstep(0.9, 2.5, d));
    float rippleWave = smoothstep(0.35, 0.88, sin(d * 4.5 - uTime * 1.8 + f1 * 3.8));
    float foam = clamp(shoreLip * (0.36 + uWinter * 0.42) + rippleBand * rippleWave * 0.22, 0.0, 0.72) * (1.0 - uDusk * 0.4);
    col = mix(col, uFoamColor, foam);

    if (uWinter > 0.01) {
      float ice = smoothstep(0.35, 0.75, f1 * 0.7 + (1.0 - shallowT) * 0.45);
      col = mix(col, uFoamColor, ice * uWinter * 0.26);
    }

    float gl1 = fbm(wp * 0.65 + vec2(uTime * 0.5, -uTime * 0.2));
    float gl2 = fbm(wp * 1.25 - vec2(uTime * 0.35, uTime * 0.4));
    float shimmer = smoothstep(0.68, 0.86, gl1 * gl2 * 1.65) * smoothstep(0.5, 3.0, d);
    col = mix(col, mix(uFoamColor, vec3(0.96, 0.9, 0.82), uDusk), shimmer * (0.12 + uDusk * 0.22));

    if (wp.x > -188.0 && wp.x < -82.0 && abs(wp.y - 1.7) < 4.5) {
      float zC = 1.0 - smoothstep(0.0, 1.5, abs(wp.y - 1.7) + (f2 - 0.5) * 0.5);
      float xF = smoothstep(-175.0, -86.0, wp.x);
      vec3 refl = mix(vec3(0.96, 0.94, 0.88), vec3(0.96, 0.78, 0.56), uDusk);
      col = mix(col, refl, zC * xF * (0.22 + uDusk * 0.14));
    }

    float alpha = mix(0.32, 0.94, smoothstep(0.0, 1.6, d));
    // Organic feathered boundary dissolve into background sky so river edges never show a hard cut!
    float _wob = sin(wp.x * 0.019 + wp.y * 0.014) * 20.0 + cos(wp.y * 0.027 - wp.x * 0.012) * 14.0;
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

function buildRealWaterGeometry(waters, bounds) {
  const geos = [];
  const sampleStep = 3.2;
  const bMinX = (bounds ? bounds.minX : -590) + 1.5;
  const bMaxX = (bounds ? bounds.maxX : 750) - 1.5;
  const bMinZ = (bounds ? bounds.minZ : -400) + 1.5;
  const bMaxZ = (bounds ? bounds.maxZ : 380) - 1.5;

  for (const wt of waters) {
    const outer = smoothCurvedRing(wt.outer, 2, bounds);
    const holes = (wt.holes || []).map((h) => smoothCurvedRing(h, 1, bounds));
    if (!outer || outer.length < 4) continue;

    const shape = gisPolyToShape(outer, holes, 0, bounds);
    if (!shape) continue;

    try {
      const sg = new THREE.ShapeGeometry(shape, 2);
      sg.rotateX(-Math.PI / 2);

      let nonIdx = sg.toNonIndexed();
      sg.dispose();

      for (let pass = 0; pass < 3; pass++) {
        const pAttr = nonIdx.attributes.position;
        const newPos = [];
        for (let i = 0; i < pAttr.count; i += 3) {
          const ax = pAttr.getX(i), az = pAttr.getZ(i);
          const bx = pAttr.getX(i + 1), bz = pAttr.getZ(i + 1);
          const cx = pAttr.getX(i + 2), cz = pAttr.getZ(i + 2);
          const maxL = Math.max(
            Math.hypot(bx - ax, bz - az),
            Math.hypot(cx - bx, cz - bz),
            Math.hypot(ax - cx, az - cz)
          );
          if (maxL > sampleStep * 2.2) {
            const mabX = (ax + bx) * 0.5, mabZ = (az + bz) * 0.5;
            const mbcX = (bx + cx) * 0.5, mbcZ = (bz + cz) * 0.5;
            const mcaX = (cx + ax) * 0.5, mcaZ = (cz + az) * 0.5;
            newPos.push(
              ax, WATER_LEVEL, az, mabX, WATER_LEVEL, mabZ, mcaX, WATER_LEVEL, mcaZ,
              mabX, WATER_LEVEL, mabZ, bx, WATER_LEVEL, bz, mbcX, WATER_LEVEL, mbcZ,
              mbcX, WATER_LEVEL, mbcZ, cx, WATER_LEVEL, cz, mcaX, WATER_LEVEL, mcaZ,
              mabX, WATER_LEVEL, mabZ, mbcX, WATER_LEVEL, mbcZ, mcaX, WATER_LEVEL, mcaZ
            );
          } else {
            newPos.push(ax, WATER_LEVEL, az, bx, WATER_LEVEL, bz, cx, WATER_LEVEL, cz);
          }
        }
        nonIdx.dispose();
        nonIdx = new THREE.BufferGeometry();
        nonIdx.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
      }

      const pos = nonIdx.attributes.position;
      const dists = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        let d = distToRing(vx, vz, outer);
        for (const h of holes) d = Math.min(d, distToRing(vx, vz, h));
        // Keep open river edges clipped at map boundary deep-colored instead of fake foam along cut edge!
        if (vx < bMinX || vx > bMaxX || vz < bMinZ || vz > bMaxZ) d = Math.max(d, 12.0);
        dists[i] = d;
      }
      nonIdx.setAttribute('aShoreDist', new THREE.BufferAttribute(dists, 1));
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

/**
 * Builds High-Resolution 1:1 Surveyed Washington D.C. Terrain (360 x 240 mesh!),
 * Smooth Chaikin-refined Rounded Roads, Sidewalks, Plazas & Real Waterbodies!
 */
export function buildGisTerrainAndWater(scene, gisData, spatialMask = null) {
  const group = new THREE.Group();
  group.name = 'GisTerrainAndWater';

  const bounds = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const mapW = bounds.maxX - bounds.minX;
  const mapD = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  // 1. Exact-cut high-resolution terrain mesh matching GIS bounds with ZERO protruding flat ground outside!
  const terrainGeo = new THREE.PlaneGeometry(mapW, mapD, 440, 260);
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
  const fCount = fPos.count;
  const faceShade = new Float32Array(fCount);
  const faceUrban = new Float32Array(fCount);
  const colors = new Float32Array(fCount * 3);

  for (let i = 0; i < fCount; i++) {
    const vx = fPos.getX(i);
    const vz = fPos.getZ(i);
    // Clean, consistent, velvety parkland lawn along the ENTIRE central National Mall axis & Monument Grounds
    // (zero patchy stripes or abrupt rectangular seams!)
    const gentleNoise = Math.sin(vx * 0.038) * Math.cos(vz * 0.042) * 0.14;
    faceShade[i] = THREE.MathUtils.clamp(0.5 + gentleNoise, 0.22, 0.78);

    // Smoothly feathered urban ground tint strictly outside the central National Mall, White House & Capitol green axes
    const inWhiteHouseCorridor = vx > -52 && vx < 18 && vz > -176 && vz < -42;
    const northUrban = inWhiteHouseCorridor ? 0 : smoothstep(-48, -64, vz);
    const southUrban = smoothstep(38, 54, vz) * smoothstep(24, 42, vx);
    faceUrban[i] = Math.max(northUrban, southUrban) * 0.55;
  }
  facetedGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const shoreDistTex = spatialMask ? createShoreDistanceTexture(spatialMask, bounds) : null;
  const shoreBoundsVec = new THREE.Vector4(bounds.minX, bounds.maxX - bounds.minX, bounds.minZ, bounds.maxZ - bounds.minZ);
  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
  };
  const rawTerrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    flatShading: true,
  });
  applyOrganicMeadowShader(rawTerrainMat, groundUniforms, { baseElev: 0.0, maxElev: 12.0, cacheKey: 'dc-organic-meadow-v5' });
  const terrainMat = applySnowCoating(rawTerrainMat, { pattern: 'pavement', coverage: 0.92, threshold: 0.44 });
  const terrainMesh = new THREE.Mesh(facetedGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Smooth Curve-Refined Sidewalks, Plazas & Mall Footpaths (Chaikin 1-pass smoothed!)
  const sidewalkMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ece5d4'),
      roughness: 0.89,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'pavement', coverage: 0.9, threshold: 0.45 }
  );
  const sidewalkGeo = buildMergedFlatPolygons(gisData.sidewalks, 0.06, 1, bounds);
  const sidewalkMesh = new THREE.Mesh(sidewalkGeo, sidewalkMat);
  sidewalkMesh.receiveShadow = true;
  group.add(sidewalkMesh);

  // 3. Smooth Curve-Refined Rounded Roadways (Chaikin 2-pass ultra-smooth curves & rounded street corners!)
  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6a727e'),
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    }),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );
  const roadGeo = buildMergedFlatPolygons(gisData.roads, 0.12, 2, bounds);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 4. High-Segment Circular Monument Plaza (96 segments for razor-smooth curve!)
  const stoneCurbMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dfd9ca'),
      roughness: 0.86,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.45 }
  );
  const plazaDisc = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.6, 0.22, 96), sidewalkMat);
  plazaDisc.position.set(0, HILL_TOP_Y - 0.01, 0);
  plazaDisc.receiveShadow = true;
  group.add(plazaDisc);

  const innerLawnMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8ac452'),
    roughness: 0.92,
    flatShading: true,
  });
  const innerRingLawn = new THREE.Mesh(new THREE.RingGeometry(5.5, 9.6, 96), innerLawnMat);
  innerRingLawn.rotation.x = -Math.PI / 2;
  innerRingLawn.position.set(0, HILL_TOP_Y + 0.115, 0);
  innerRingLawn.receiveShadow = true;
  group.add(innerRingLawn);

  const innerApron = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.7, 0.16, 16), stoneCurbMat);
  innerApron.position.set(0, HILL_TOP_Y + 0.06, 0);
  innerApron.rotation.y = Math.PI / 16;
  innerApron.receiveShadow = true;
  innerApron.castShadow = true;
  group.add(innerApron);

  // 5. Smooth Curve-Refined Real Waterbodies
  const waterBankMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dfd3b5'),
      roughness: 0.92,
      flatShading: true,
    })
  );
  const waterBankGeo = buildMergedFlatPolygons(gisData.waters, 0.04, 2, bounds);
  const waterBankMesh = new THREE.Mesh(waterBankGeo, waterBankMat);
  waterBankMesh.receiveShadow = true;
  group.add(waterBankMesh);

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
  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#5c8ca3',
    roughness: 0.44,
    metalness: 0.02,
    flatShading: false,
  });
  if (shoreDistTex) {
    applySketchWaterShader(rawWaterMat, waterUniforms, { cacheKey: 'dc-sketch-water-v5' });
  }
  const waterMat = applyBoundaryFade(rawWaterMat);

  const waterGeo = buildRealWaterGeometry(gisData.waters, bounds);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.receiveShadow = true;
  waterMesh.renderOrder = 2;
  group.add(waterMesh);

  // WWII Memorial Fountain Water Puffs
  const sprayMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f4f9fc'),
    emissive: new THREE.Color('#b8dcff'),
    emissiveIntensity: 0.12,
    roughness: 0.55,
    flatShading: true,
    transparent: true,
    opacity: 0.86,
  });
  const puffGeo = new THREE.IcosahedronGeometry(0.42, 1);
  const fountainPuffs = [];
  for (let i = 0; i < 7; i++) {
    const isCenter = i === 0;
    const a = ((i - 1) / 6) * Math.PI * 2;
    const r = isCenter ? 0 : 2.1;
    const p = new THREE.Mesh(puffGeo, sprayMat);
    p.position.set(-75.4 + Math.cos(a) * r, 0.8, 1.6 + Math.sin(a) * r);
    group.add(p);
    fountainPuffs.push({
      mesh: p,
      baseY: isCenter ? 1.15 : 0.7,
      amp: isCenter ? 0.28 : 0.16,
      phase: i * 0.9,
      baseScale: isCenter ? 1.1 : 0.62,
    });
  }

  scene.add(group);

  const tmpC1 = new THREE.Color();
  const urbanBase = new THREE.Color();

  function updateTerrainColors(state) {
    const colAttr = facetedGeo.attributes.color;
    const arr = colAttr.array;
    const winter = state.weights[3];
    urbanBase.copy(state.pathColor).multiplyScalar(0.88).lerp(state.snowTint, winter * 0.78);

    for (let i = 0; i < fCount; i++) {
      const s = faceShade[i];
      if (s < 0.5) tmpC1.copy(state.grassLight).lerp(state.grassMid, s * 2);
      else tmpC1.copy(state.grassMid).lerp(state.grassDark, (s - 0.5) * 2);

      if (faceUrban[i] > 0.01) tmpC1.lerp(urbanBase, faceUrban[i]);
      arr[i * 3] = tmpC1.r;
      arr[i * 3 + 1] = tmpC1.g;
      arr[i * 3 + 2] = tmpC1.b;
    }
    colAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason(state) {
      updateTerrainColors(state);
      sidewalkMat.color.copy(state.pathColor);
      // Match Monument inner ring lawn seamlessly to the central axis grass tone!
      innerLawnMat.color.copy(state.grassMid);

      const night = state.nightFactor;
      const winter = state.weights[3];
      roadMat.color.copy(state.roadColor).lerp(new THREE.Color('#343c4d'), night * 0.56);
      stoneCurbMat.color.copy(state.curbColor).lerp(new THREE.Color('#7a8499'), night * 0.58);
      waterBankMat.color
        .copy(state.bankSand)
        .lerp(new THREE.Color('#545e6e'), night * 0.68)
        .lerp(state.snowTint, winter * 0.65);
    },
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed * 1.5;
      waterUniforms.uShore.value.copy(state.waterShore);
      waterUniforms.uShallow.value.copy(state.waterShallow);
      waterUniforms.uDeep.value.copy(state.waterDeep);
      waterUniforms.uFoam.value.copy(state.waterFoam);
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;

      for (const fp of fountainPuffs) {
        const w = Math.sin(elapsed * 4.2 + fp.phase);
        fp.mesh.position.y = fp.baseY + w * fp.amp;
        const s = fp.baseScale * (0.92 + w * 0.14);
        fp.mesh.scale.set(s, s * 1.25, s);
      }
      sprayMat.emissiveIntensity = 0.12 + state.nightFactor * 0.38;
    },
  };
}
