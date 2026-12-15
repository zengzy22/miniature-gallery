import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
let activeBounds = { minX: -566, maxX: 566, minZ: -466, maxZ: 466 };
export const SEA_WATER_Y = 0.0;
export const WATER_THRESHOLD_M = 0.36;

export function setDEMData(dem, bounds) {
  activeDEM = dem || null;
  if (bounds) activeBounds = bounds;
}

/**
 * Raw bilinear interpolation of AWS Terrarium z12 elevation in real meters (-0.1m .. 633.1m).
 */
export function sampleRawElevationM(x, z) {
  if (!activeDEM || !activeDEM.grid || !activeDEM.cols) return 0;
  const { cols, rows, grid } = activeDEM;
  const { minX, maxX, minZ, maxZ } = activeBounds;
  const u = THREE.MathUtils.clamp((x - minX) / Math.max(1e-5, maxX - minX), 0, 1);
  const v = THREE.MathUtils.clamp((z - minZ) / Math.max(1e-5, maxZ - minZ), 0, 1);
  const fx = u * (cols - 1);
  const fz = v * (rows - 1);
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(cols - 1, x0 + 1), z1 = Math.min(rows - 1, z0 + 1);
  const tx = fx - x0, tz = fz - z0;
  const h00 = grid[z0 * cols + x0];
  const h10 = grid[z0 * cols + x1];
  const h01 = grid[z1 * cols + x0];
  const h11 = grid[z1 * cols + x1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

/**
 * 1:1 Reine, Lofoten terrain elevation (1 unit = 6 real meters):
 * - Preserves razor-sharp Lofoten peaks (Olstinden, Reinebringen, Lilandstinden)
 * - Soft-knee summit compression above 58u (~350m) so towering spires peak cleanly around ~78u
 *   without ever clipping the isometric camera!
 * - Smooth plunge below SEA_WATER_Y (0.0) into the fjord basin for elevM <= WATER_THRESHOLD_M.
 */
function getRawGroundHeight(x, z) {
  const elevM = sampleRawElevationM(x, z);
  if (elevM <= WATER_THRESHOLD_M) {
    // Smooth coastal drop into seabed (-1.15u) so shoreline meets y=0.0 organically
    const subT = THREE.MathUtils.clamp((WATER_THRESHOLD_M - elevM) / 0.52, 0, 1);
    return SEA_WATER_Y - 0.04 - subT * 1.12;
  }
  const relM = elevM - WATER_THRESHOLD_M;
  const rawY = 0.14 + (relM / 6.0) * 0.96;
  if (rawY <= 58.0) return SEA_WATER_Y + rawY;
  return SEA_WATER_Y + 58.0 + 20.0 * Math.tanh((rawY - 58.0) / 34.0);
}

export function isNearLevelRoad(x, z, extraMargin = 1.45) {
  return activeRoadNetwork ? activeRoadNetwork.isNearRoad(x, z, extraMargin) : false;
}

export function getGroundHeight(x, z) {
  const raw = getRawGroundHeight(x, z);
  return activeRoadNetwork ? activeRoadNetwork.getSurfaceHeight(x, z, raw) : raw;
}

export function getGroundSlope(x, z) {
  const eps = 2.0;
  const hx = (getGroundHeight(x + eps, z) - getGroundHeight(x - eps, z)) / (2 * eps);
  const hz = (getGroundHeight(x, z + eps) - getGroundHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
}

export function isSeaPoint(x, z) {
  return sampleRawElevationM(x, z) <= WATER_THRESHOLD_M;
}

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

export function smoothCurvedRing(ring, bounds, passes = 2) {
  if (!ring || ring.length < 4) return ring;
  let pts = ring.slice();
  const closed =
    pts.length > 2 &&
    Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05;
  if (closed) pts.pop();
  if (pts.length < 3) return ring;

  const nearEdge = (p) =>
    bounds &&
    (Math.abs(p[0] - bounds.minX) < 0.75 ||
      Math.abs(p[0] - bounds.maxX) < 0.75 ||
      Math.abs(p[1] - bounds.minZ) < 0.75 ||
      Math.abs(p[1] - bounds.maxZ) < 0.75);

  for (let pass = 0; pass < passes; pass++) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const d1 = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
      const d2 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
      if (d1 < 0.25 || d2 < 0.25 || nearEdge(curr)) {
        out.push(curr);
        continue;
      }
      const ux = (curr[0] - prev[0]) / d1, uz = (curr[1] - prev[1]) / d1;
      const vx = (next[0] - curr[0]) / d2, vz = (next[1] - curr[1]) / d2;
      const cosA = ux * vx + uz * vz;
      if (cosA <= -0.15 || cosA >= 0.996) {
        out.push(curr);
        continue;
      }
      const f1 = Math.min(0.24, 1.05 / d1);
      const f2 = Math.min(0.24, 1.05 / d2);
      out.push([curr[0] - (curr[0] - prev[0]) * f1, curr[1] - (curr[1] - prev[1]) * f1]);
      out.push([curr[0] + (next[0] - curr[0]) * f2, curr[1] + (next[1] - curr[1]) * f2]);
    }
    pts = out;
  }
  if (closed) pts.push(pts[0]);
  return pts;
}

export function gisPolyToShape(outer, holes = [], bounds = null, smoothPasses = 0) {
  if (!outer || outer.length < 3) return null;
  const ring = smoothPasses > 0 ? smoothCurvedRing(outer, bounds, smoothPasses) : outer;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) shape.lineTo(ring[i][0], -ring[i][1]);
  shape.closePath();

  for (const h of holes || []) {
    if (!h || h.length < 3) continue;
    const hr = smoothPasses > 0 ? smoothCurvedRing(h, bounds, smoothPasses) : h;
    const path = new THREE.Path();
    path.moveTo(hr[0][0], -hr[0][1]);
    for (let i = 1; i < hr.length; i++) path.lineTo(hr[i][0], -hr[i][1]);
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function subdivideAndDrapeLandOnly(rawGeo, yOffset, surfaceHeight, maxEdge = 2.0, skipWater = true) {
  const srcPos = rawGeo.attributes.position;
  let tris = [];
  for (let i = 0; i < srcPos.count; i += 3) {
    tris.push([
      [srcPos.getX(i), srcPos.getZ(i)],
      [srcPos.getX(i + 1), srcPos.getZ(i + 1)],
      [srcPos.getX(i + 2), srcPos.getZ(i + 2)],
    ]);
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = [];
    for (const [a, b, c] of tris) {
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
      if (Math.max(ab, bc, ca) > maxEdge) {
        const mAB = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
        const mBC = [(b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5];
        const mCA = [(c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5];
        next.push([a, mAB, mCA], [mAB, b, mBC], [mCA, mBC, c], [mAB, mBC, mCA]);
      } else {
        next.push([a, b, c]);
      }
    }
    tris = next;
  }

  const kept = [];
  for (const [a, b, c] of tris) {
    const ha = surfaceHeight(a[0], a[1]);
    const hb = surfaceHeight(b[0], b[1]);
    const hc = surfaceHeight(c[0], c[1]);
    if (skipWater && (ha < SEA_WATER_Y + 0.04 || hb < SEA_WATER_Y + 0.04 || hc < SEA_WATER_Y + 0.04)) {
      continue;
    }
    kept.push(
      a[0], ha + yOffset, a[1],
      b[0], hb + yOffset, b[1],
      c[0], hc + yOffset, c[1]
    );
  }
  if (kept.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  g.computeVertexNormals();
  return g;
}

function drapePolygonList(list, yOffset, bounds, surfaceHeight, smoothPasses = 1, maxEdge = 2.0, skipWater = true) {
  const bucket = [];
  for (const p of list || []) {
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrapeLandOnly(g, yOffset, surfaceHeight, maxEdge, skipWater);
      g.dispose();
      if (draped) bucket.push(draped);
    } catch {
      // skip degenerate polygon
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

/**
 * 1024x1024 Sub-Texel Accurate Shoreline SDF Texture for Reinefjorden & Vestfjorden:
 *   R channel = EXACT distance into fjord sea from visible terrain-water contour (0..36u)
 *   G channel = EXACT distance inland onto rocky islands & peaks from waterline (0..24u)
 */
function createShoreDistanceTexture(bnds, surfaceHeight) {
  const N = 1024;
  const wSpan = bnds.maxX - bnds.minX;
  const dSpan = bnds.maxZ - bnds.minZ;
  const cellW = wSpan / N;
  const cellD = dSpan / N;
  const diag = Math.hypot(cellW, cellD);

  const heightGrid = new Float32Array(N * N);
  const isWaterGrid = new Uint8Array(N * N);
  const waterDist = new Float32Array(N * N);
  const landDist = new Float32Array(N * N);

  for (let iz = 0; iz < N; iz++) {
    const wz = bnds.minZ + ((iz + 0.5) / N) * dSpan;
    for (let ix = 0; ix < N; ix++) {
      const wx = bnds.minX + ((ix + 0.5) / N) * wSpan;
      const idx = iz * N + ix;
      const h = surfaceHeight(wx, wz);
      heightGrid[idx] = h;
      const isWater = h < SEA_WATER_Y ? 1 : 0;
      isWaterGrid[idx] = isWater;
      waterDist[idx] = isWater ? 9999 : 0;
      landDist[idx] = isWater ? 0 : 9999;
    }
  }

  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const idx = iz * N + ix;
      const h = heightGrid[idx];
      const w = isWaterGrid[idx];
      const checkNeighbor = (nx, nz, step) => {
        if (nx < 0 || nx >= N || nz < 0 || nz >= N) return;
        const nIdx = nz * N + nx;
        if (isWaterGrid[nIdx] === w) return;
        const hn = heightGrid[nIdx];
        const denom = Math.abs(hn - h);
        const frac = denom > 1e-4 ? THREE.MathUtils.clamp(Math.abs(SEA_WATER_Y - h) / denom, 0.02, 1.0) : 0.5;
        const d = frac * step;
        if (w) {
          if (d < waterDist[idx]) waterDist[idx] = d;
        } else {
          if (d < landDist[idx]) landDist[idx] = d;
        }
      };
      checkNeighbor(ix - 1, iz, cellW);
      checkNeighbor(ix + 1, iz, cellW);
      checkNeighbor(ix, iz - 1, cellD);
      checkNeighbor(ix, iz + 1, cellD);
    }
  }

  const runChamfer = (arr) => {
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x > 0) v = Math.min(v, arr[i - 1] + cellW);
        if (z > 0) v = Math.min(v, arr[i - N] + cellD);
        if (x > 0 && z > 0) v = Math.min(v, arr[i - N - 1] + diag);
        if (x < N - 1 && z > 0) v = Math.min(v, arr[i - N + 1] + diag);
        arr[i] = v;
      }
    }
    for (let z = N - 1; z >= 0; z--) {
      for (let x = N - 1; x >= 0; x--) {
        const i = z * N + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x < N - 1) v = Math.min(v, arr[i + 1] + cellW);
        if (z < N - 1) v = Math.min(v, arr[i + N] + cellD);
        if (x < N - 1 && z < N - 1) v = Math.min(v, arr[i + N + 1] + diag);
        if (x > 0 && z < N - 1) v = Math.min(v, arr[i + N - 1] + diag);
        arr[i] = v;
      }
    }
  };
  runChamfer(waterDist);
  runChamfer(landDist);

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    rgba[i * 4] = Math.min(255, Math.round((Math.min(36, waterDist[i]) / 36) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(24, landDist[i]) / 24) * 255));
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function applyNordicRoadShader(material, cacheKey) {
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoadWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoadWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRoadWPos;
         float _rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _rn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_rh(i), _rh(i + vec2(1.0, 0.0)), f.x),
                      mix(_rh(i + vec2(0.0, 1.0)), _rh(i + vec2(1.0, 1.0)), f.x), f.y);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 rxz = vRoadWPos.xz;
           float macro = _rn(rxz * 0.16) * 0.65 + _rn(rxz * 0.44) * 0.35;
           float grain = (_rh(floor(rxz * 2.4)) - 0.5) * 0.08;
           float modVal = mix(0.90, 1.08, macro) + grain;
           diffuseColor.rgb *= vec3(modVal * 0.99, modVal, modVal * 1.02);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

export function buildSpatialMask(gisData, clearZones = []) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);

  const bnds = gisData.meta?.bounds || { minX: -566, maxX: 566, minZ: -466, maxZ: 466 };
  const minX = Math.floor(bnds.minX), maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ), maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1, h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

  // 1. Mark fjord sea basin directly from real DEM coastline (bit 8)
  for (let iz = 0; iz < h; iz++) {
    const pz = minZ + iz + 0.5;
    for (let ix = 0; ix < w; ix++) {
      const px = minX + ix + 0.5;
      if (sampleRawElevationM(px, pz) <= WATER_THRESHOLD_M + 0.06) {
        grid[iz * w + ix] |= 8;
      }
    }
  }

  const stampPoly = (outer, holes, bit, pad = 0) => {
    if (!outer || outer.length < 3) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const ix0 = Math.max(0, Math.floor(x0 - pad) - minX);
    const ix1 = Math.min(w - 1, Math.ceil(x1 + pad) - minX);
    const iz0 = Math.max(0, Math.floor(z0 - pad) - minZ);
    const iz1 = Math.min(h - 1, Math.ceil(z1 + pad) - minZ);

    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + iz + 0.5;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ix + 0.5;
        if (!pointInRing(px, pz, outer)) continue;
        let inHole = false;
        for (const hl of holes || []) {
          if (hl && hl.length >= 3 && pointInRing(px, pz, hl)) { inHole = true; break; }
        }
        if (!inHole) grid[iz * w + ix] |= bit;
      }
    }
  };

  for (const wt of gisData.waters || []) stampPoly(wt.outer, wt.holes, 8, 0.2);
  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.35);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0.15);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0.1);

  for (const cz of clearZones) {
    if (cz.r) {
      const r2 = cz.r * cz.r;
      for (let z = Math.floor(cz.z - cz.r); z <= Math.ceil(cz.z + cz.r); z++) {
        for (let x = Math.floor(cz.x - cz.r); x <= Math.ceil(cz.x + cz.r); x++) {
          if ((x - cz.x) * (x - cz.x) + (z - cz.z) * (z - cz.z) <= r2) {
            const ix = x - minX, iz = z - minZ;
            if (ix >= 0 && ix < w && iz >= 0 && iz < h) grid[iz * w + ix] |= 16;
          }
        }
      }
    }
  }

  return {
    getFlags(x, z) {
      const ix = Math.floor(x) - minX, iz = Math.floor(z) - minZ;
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
  };
}

/**
 * Builds the 1:1 Reine, Lofoten Fjord Granite Mountains, Rocky Islets, Draped E10/Village Roads,
 * Alpine Tarns, and Reinefjorden/Vestfjorden Arctic Sea.
 */
export function buildReineTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);

  const bnds = gisData.meta?.bounds || { minX: -566, maxX: 566, minZ: -466, maxZ: 466 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'ReineFjordTerrainAndWater';

  // High-resolution 380x312 mesh so razor-sharp shark-fin peaks & islet coastlines read crisply!
  const columns = 420, rows = 350;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    pos.setY(i, getRawGroundHeight(vx, vz));
  }

  // Civil-engineered horizontal Arctic coastal roads + hillside cut-and-fill grading!
  // Only skip the exact water spans replaced by bespoke 3D arched E10 bridges & the stone breakwater mole
  // (keep all coastal & island approach roads intact right up to every bridge abutment!).
  const isBridgeOrMoleSpan = (x, z) => {
    // 1. Reinebrua West water span
    if (x > -139.5 && x < -123.5 && z > -79.2 && z < -68.5) return true;
    // 2. Reinebrua South water span
    if (x > -135.8 && x < -128.2 && z > -6.5 && z < 0.0) return true;
    // 3. Sakrisøy Bridge water span
    if (x > 57.5 && x < 95.5 && z > -126.5 && z < -114.8) return true;
    // 4. Sakrisøy–Toppøya short bridge water span
    if (x > 137.0 && x < 143.5 && z > -111.8 && z < -104.8) return true;
    // 5. Hamnøy Bridge water span
    if (x > 217.5 && x < 257.5 && z > -186.0 && z < -178.0) return true;
    // 6. Breakwater mole & harbor pier water segments
    if (x > 1.8 && x < 43.0 && z > -14.0 && z < 23.2) return true;
    return getRawGroundHeight(x, z) < SEA_WATER_Y - 0.65;
  };
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight,
    bounds: bnds,
    waterLevel: SEA_WATER_Y,
    minFloorY: SEA_WATER_Y + 0.30,
    skipRoadPredicate: isBridgeOrMoleSpan,
    skipSidewalkPredicate: (x, z) => isBridgeOrMoleSpan(x, z) || getRawGroundHeight(x, z) < SEA_WATER_Y - 0.15,
    roadLift: 0.17,
    sidewalkLift: 0.10,
  });
  activeRoadNetwork.gradeTerrainGeometry(groundGeo, (_vx, vy) => vy < SEA_WATER_Y - 0.05);
  groundGeo.computeVertexNormals();

  function surfaceHeight(x, z) {
    const gx = THREE.MathUtils.clamp(((x - bnds.minX) / mapW) * columns, 0, columns);
    const gz = THREE.MathUtils.clamp(((z - bnds.minZ) / mapD) * rows, 0, rows);
    const ix = Math.min(Math.floor(gx), columns - 1);
    const iz = Math.min(Math.floor(gz), rows - 1);
    const tx = gx - ix, tz = gz - iz;
    const a = iz * (columns + 1) + ix;
    const b = a + columns + 1;
    const topRight = pos.getY(a + 1), bottomLeft = pos.getY(b);
    if (tx + tz <= 1) return pos.getY(a) * (1 - tx - tz) + topRight * tx + bottomLeft * tz;
    return pos.getY(b + 1) * (tx + tz - 1) + topRight * (1 - tz) + bottomLeft * (1 - tx);
  }

  const shoreDistTex = createShoreDistanceTexture(bnds, surfaceHeight);
  const shoreBoundsVec = new THREE.Vector4(bnds.minX, mapW, bnds.minZ, mapD);

  const vCount = groundGeo.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
    uWinter: { value: 0 },
    uCliffDark: { value: new THREE.Color('#45505c') },
    uCliffMid: { value: new THREE.Color('#5c6976') },
    uSnowTint: { value: new THREE.Color('#f6fbff') },
  };

  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.0,
    flatShading: false,
  });

  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGWinter = groundUniforms.uWinter;
    shader.uniforms.uGCliffDark = groundUniforms.uCliffDark;
    shader.uniforms.uGCliffMid = groundUniforms.uCliffMid;
    shader.uniforms.uGSnowTint = groundUniforms.uSnowTint;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTerrainPos;\nvarying vec3 vTerrainNorm;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vTerrainNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGShoreTex;
         uniform vec4 uGShoreBounds;
         uniform float uGNight;
         uniform float uGWinter;
         uniform vec3 uGCliffDark;
         uniform vec3 uGCliffMid;
         uniform vec3 uGSnowTint;
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNorm;
         float _lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _ln(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_lh(i), _lh(i + vec2(1.0, 0.0)), f.x),
                      mix(_lh(i + vec2(0.0, 1.0)), _lh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _lfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 4; i++) {
             v += a * _ln(p);
             p = rot * p * 2.04 + vec2(11.3, 6.7);
             a *= 0.5;
           }
           return v;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 xz = vTerrainPos.xz;
           float elev = max(0.0, vTerrainPos.y);
           vec3 nrm = normalize(vTerrainNorm);
           float steepness = 1.0 - nrm.y;

           // 1. Sub-arctic moss & heathland organic texture on benches & islands
           vec2 warp = vec2(_lfbm(xz * 0.05 + vec2(2.1, 7.4)), _lfbm(xz * 0.05 + vec2(9.2, 3.1))) - 0.5;
           float macroPatch = _lfbm(xz * 0.075 + warp * 1.45);
           float fineMoss = _lfbm(xz * 0.24);
           float heathMod = mix(0.88, 1.12, smoothstep(0.22, 0.78, macroPatch * 0.65 + fineMoss * 0.35));
           diffuseColor.rgb *= mix(heathMod, 1.0, uGWinter * 0.65);

           // 2. Crisp Lofoten Granite Crags reserved for genuinely steep cliff faces & high ridges
           // (keep coastal benches & rolling spring/summer hillsides fresh, sunny green like Shirakawa-go!)
           float graniteMask = smoothstep(0.36, 0.62, steepness) * 0.86
                             + smoothstep(32.0, 54.0, elev) * smoothstep(0.20, 0.44, steepness) * 0.38;
           graniteMask = clamp(graniteMask, 0.0, 1.0);

           // Vertical glacial fractures & faceted granite ribs
           float ribNoise = _lfbm(vec2(xz.x * 0.16 + xz.y * 0.12, elev * 0.22));
           float fissure = smoothstep(0.32, 0.78, _ln(vec2((xz.x - xz.y) * 0.28 + ribNoise * 1.8, elev * 0.14)));
           vec3 graniteCol = mix(uGCliffDark * 0.94, uGCliffMid * 1.12, fissure * 0.68 + ribNoise * 0.32);
           graniteCol *= mix(vec3(0.96, 0.99, 1.03), vec3(1.06, 1.05, 1.00), smoothstep(0.4, 0.85, macroPatch));
           diffuseColor.rgb = mix(diffuseColor.rgb, graniteCol, graniteMask * (1.0 - uGWinter * 0.28));

           // 3. Keep land coastline clean & sunlit (shoreline shadow lives strictly on the water side in sapphire blue!)
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 24.0;
           float shoreLush = 1.0 - smoothstep(0.0, 3.2, inlandD);
           diffuseColor.rgb *= mix(vec3(1.0), vec3(0.98, 1.03, 0.96), shoreLush * 0.22 * (1.0 - uGWinter * 0.45));

           // 4. Crisp Permanent Alpine Snow Gullies & Ridges on upper peaks (elev > 32u)!
           // Gives Olstinden & Reinebringen iconic Arctic snow couloirs contrasting against dark granite!
           float gullyNoise = _lfbm(xz * 0.095 + vec2(elev * 0.035, -elev * 0.028));
           float ridgeHeight = smoothstep(30.0, 56.0, elev + (gullyNoise - 0.5) * 14.0);
           // Snow clings to gullies & ledges (moderate slope) while sheer vertical ribs stay dark slate!
           float snowHold = 1.0 - smoothstep(0.34, 0.66, steepness - gullyNoise * 0.14);
           float alpineSnow = clamp(ridgeHeight * snowHold * 1.25, 0.0, 0.94);
           // Enhance snow streaks slightly more in spring/winter, keep crisp residual snow patches in summer/autumn
           diffuseColor.rgb = mix(diffuseColor.rgb, uGSnowTint, alpineSnow * mix(0.86, 1.0, uGWinter));

           // 5. Tactile hand-crafted paper / rock grain
           float g1 = _lh(floor(xz * 1.8)) - 0.5;
           float g2 = _lh(floor(xz * 4.4) + vec2(29.3, 14.1)) - 0.5;
           float grain = (g1 * 0.55 + g2 * 0.45) * 0.075;
           diffuseColor.rgb *= mix(1.0 + grain, 1.0, uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'reine-lofoten-granite-v1';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.88, threshold: 0.48 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // Level 3D E10 Highway & Island Village Roads + Footpaths + Granite Retaining Walls (skipping open-water bridges!)
  const roadMat = applySnowCoating(
    applyNordicRoadShader(
      new THREE.MeshStandardMaterial({
        color: '#7a8189',
        roughness: 0.92,
        metalness: 0.0,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      'reine-road-asphalt-v1'
    ),
    { pattern: 'road', coverage: 0.72, threshold: 0.44 }
  );
  const pathMat = applySnowCoating(
    applyNordicRoadShader(
      new THREE.MeshStandardMaterial({ color: '#dbd5c8', roughness: 0.94, metalness: 0.0, flatShading: false }),
      'reine-path-gravel-v1'
    ),
    { pattern: 'pavement', coverage: 0.84, threshold: 0.48 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#6b727b', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.65, threshold: 0.56 }
  );

  const { roadGeo, pathGeo, retainingGeo } = activeRoadNetwork.buildGeometries();
  if (roadGeo) {
    const m = new THREE.Mesh(roadGeo, roadMat);
    m.receiveShadow = true;
    group.add(m);
  }
  if (pathGeo) {
    const m = new THREE.Mesh(pathGeo, pathMat);
    m.receiveShadow = true;
    group.add(m);
  }
  if (retainingGeo) {
    const m = new THREE.Mesh(retainingGeo, retainingMat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // =========================================================================
  // REINEFJORDEN & VESTFJORDEN ARCTIC SEA WATER SHADER (SEA_WATER_Y = 0.0)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#a8e6e8') },
    uShallow: { value: new THREE.Color('#5fb9d0') },
    uDeep: { value: new THREE.Color('#357ba6') },
    uFoam: { value: new THREE.Color('#f4fbff') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };

  const seaGeo = new THREE.PlaneGeometry(mapW, mapD, 96, 78);
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(centerX, SEA_WATER_Y, centerZ);

  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#4690b2',
    roughness: 0.36,
    metalness: 0.04,
    flatShading: false,
  });

  rawWaterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterUniforms.uTime;
    shader.uniforms.uShoreCol = waterUniforms.uShore;
    shader.uniforms.uShallow = waterUniforms.uShallow;
    shader.uniforms.uDeep = waterUniforms.uDeep;
    shader.uniforms.uFoam = waterUniforms.uFoam;
    shader.uniforms.uWaterNight = waterUniforms.uNight;
    shader.uniforms.uWShoreTex = waterUniforms.uShoreTex;
    shader.uniforms.uWShoreBounds = waterUniforms.uShoreBounds;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vWaterXZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         uniform vec3 uShoreCol;
         uniform vec3 uShallow;
         uniform vec3 uDeep;
         uniform vec3 uFoam;
         uniform float uWaterNight;
         uniform sampler2D uWShoreTex;
         uniform vec4 uWShoreBounds;
         varying vec2 vWaterXZ;
         float _wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _wn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_wh(i), _wh(i + vec2(1.0, 0.0)), f.x),
                      mix(_wh(i + vec2(0.0, 1.0)), _wh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _wfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 3; i++) {
             v += a * _wn(p);
             p = rot * p * 2.03 + vec2(9.1, 5.4);
             a *= 0.5;
           }
           return v;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 wp = vWaterXZ;
           vec2 wuv = vec2((wp.x - uWShoreBounds.x) / uWShoreBounds.y, (wp.y - uWShoreBounds.z) / uWShoreBounds.w);
           float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 36.0;

           // 1. Xingping-grade Feathered Nordic Turquoise Shoals -> Luminous Fjord Deep Blue
           float dryGrain = (_wn(wp * 0.88) * 0.55 + _wn(wp * 2.4 + vec2(7.3, 3.1)) * 0.45) - 0.5;
           float wobble = sin(wp.x * 0.08 + uWaterTime * 0.82) * 0.45
                        + cos(wp.y * 0.075 - uWaterTime * 0.72) * 0.45
                        + (_wn(wp * 0.11 + vec2(uWaterTime * 0.10, -uWaterTime * 0.08)) - 0.5) * 1.3
                        + dryGrain * 1.6;
           float animShore = max(0.0, rawShore + wobble);

           float tDeep = smoothstep(4.5, 21.0, animShore);
           float shoalGlow = smoothstep(3.0, 7.8, animShore) * (1.0 - smoothstep(7.8, 15.0, animShore));
           vec3 wCol = mix(uShallow, uDeep, tDeep);
           wCol = mix(wCol, uShoreCol, shoalGlow * 0.26);

           // 2. Water-side Deep Sapphire-Blue Shoreline Shadow (靠近岸边水侧的宝蓝色暗影 — 比水深一些的宝蓝色!)
           float coastVar = _wfbm(wp * 0.070) * 0.60 + _wn(wp * 0.19) * 0.40;
           float contactWidth = mix(2.6, 5.8, smoothstep(0.15, 0.85, coastVar));
           float contactDist = max(0.0, rawShore + (_wn(wp * 0.30) - 0.5) * 0.38);
           float contactShadow = pow(1.0 - smoothstep(0.0, contactWidth, contactDist), 1.15);
           vec3 sapphireShadow = mix(uDeep * vec3(0.22, 0.40, 0.94), vec3(0.006, 0.052, 0.36), 0.58);
           wCol = mix(wCol, sapphireShadow, contactShadow * 0.82 * (1.0 - uWaterNight * 0.28));

           float wash = _wfbm(wp * 0.026 + vec2(uWaterTime * 0.018, -uWaterTime * 0.012));
           wCol *= mix(0.95, 1.05, smoothstep(0.26, 0.74, wash + dryGrain * 0.12));

           // 3. Xingping-grade Dry-Brush Flowing Arctic Fjord Ripples
           vec2 bUv = vec2(wp.x * 0.92 + wp.y * 0.39, -wp.x * 0.39 + wp.y * 0.92);
           float wWarp = (_wfbm(bUv * 0.06 + vec2(uWaterTime * 0.055, -uWaterTime * 0.032)) - 0.5) * 2.6;
           float tooth = smoothstep(0.22, 0.78, _wn(bUv * vec2(0.78, 2.4) + vec2(uWaterTime * 0.12, 0.0)));
           float openMask = smoothstep(1.4, 5.8, rawShore);

           vec2 sUv1 = vec2(bUv.x * 0.11 + uWaterTime * 0.072, bUv.y * 0.50 + wWarp);
           float dash1 = smoothstep(0.24, 0.66, _wn(vec2(sUv1.x * 0.84, floor(sUv1.y * 0.74) * 1.9 + sUv1.y * 0.25)));
           float stroke1 = smoothstep(0.60, 0.92, sin(sUv1.y * 3.14159 + _wn(sUv1 * 1.3) * 2.3)) * dash1;
           float envLight = smoothstep(0.24, 0.70, _wfbm(wp * 0.025 + vec2(uWaterTime * 0.034, -uWaterTime * 0.020)));
           float lightAmt = clamp(stroke1 * envLight * tooth, 0.0, 1.0) * openMask;
           wCol = mix(wCol, uFoam, lightAmt * 0.28 * (1.0 - uWaterNight * 0.42));

           // Subtle emerald-cyan aurora shimmer reflected on the calm night fjord!
           float auroraRefl = smoothstep(0.35, 0.85, uWaterNight)
                            * smoothstep(0.35, 0.78, _wfbm(wp * 0.018 + vec2(uWaterTime * 0.025, -uWaterTime * 0.018)))
                            * openMask;
           wCol += vec3(0.04, 0.16, 0.14) * auroraRefl * (0.45 + 0.55 * sin(uWaterTime * 0.6 + wp.x * 0.025));

           // 4. Delicate Offshore Lapping Ripples (preserve deep sapphire-blue water-side shoreline shadow!)
           float nFlow1 = _wn(wp * 0.38 + vec2(uWaterTime * 0.22, uWaterTime * 0.14));
           float lap = sin(animShore * 1.65 - uWaterTime * 1.9 + nFlow1 * 1.35);
           float lapBand = smoothstep(0.62, 0.94, lap)
                         * (1.0 - smoothstep(2.8, 12.0, animShore))
                         * smoothstep(2.4, 4.8, rawShore) * (0.45 + 0.55 * tooth);
           wCol = mix(wCol, uFoam, clamp(lapBand * 0.16, 0.0, 0.26) * (1.0 - uWaterNight * 0.48));

           diffuseColor.rgb = wCol;
         }`
      );
  };
  rawWaterMat.customProgramCacheKey = () => 'reine-fjord-water-v1';
  const waterMat = applyBoundaryFade(rawWaterMat);
  const seaMesh = new THREE.Mesh(seaGeo, waterMat);
  seaMesh.receiveShadow = true;
  group.add(seaMesh);

  // Elevated Alpine Tarns (Reinevatnet & coastal rock ponds from gisData.waters)
  const tarnMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#3f7c9e',
      roughness: 0.32,
      metalness: 0.06,
      flatShading: false,
    })
  );
  const tarnParts = [];
  for (const wt of gisData.waters || []) {
    const shape = gisPolyToShape(wt.outer, wt.holes, bnds, 1);
    if (!shape) continue;
    let minY = Infinity;
    for (const [x, z] of wt.outer) minY = Math.min(minY, getGroundHeight(x, z));
    if (!Number.isFinite(minY) || minY < SEA_WATER_Y + 0.5) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      g.translate(0, minY + 0.35, 0);
      tarnParts.push(g);
    } catch {
      // skip
    }
  }
  if (tarnParts.length > 0) {
    const mergedTarns = BufferGeometryUtils.mergeGeometries(tarnParts, false);
    for (const g of tarnParts) g.dispose();
    const tarnMesh = new THREE.Mesh(mergedTarns, tarnMat);
    tarnMesh.receiveShadow = true;
    group.add(tarnMesh);
  }

  scene.add(group);

  const gPos = groundGeo.attributes.position;
  const gNorm = groundGeo.attributes.normal;
  const gColAttr = groundGeo.attributes.color;
  const tmpColor = new THREE.Color();
  const ridgeCol = new THREE.Color();

  function updateSeason(state) {
    groundUniforms.uWinter.value = state.weights[3];
    groundUniforms.uCliffDark.value.copy(state.cliffDark);
    groundUniforms.uCliffMid.value.copy(state.cliffMid);
    groundUniforms.uSnowTint.value.copy(state.snowTint);

    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);
    tarnMat.color.copy(state.waterShallow).lerp(state.waterDeep, 0.55);

    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), ny = gNorm.getY(i), nz = gNorm.getZ(i);
      const elev = Math.max(0, vy - SEA_WATER_Y);

      const n1 = Math.sin(vx * 0.025 + vz * 0.019) * Math.cos(vz * 0.026 - vx * 0.015);
      const n2 = Math.sin(vx * 0.064 - vz * 0.054) * 0.30;
      const aspect = THREE.MathUtils.clamp((nx * 0.45 + nz * 0.62) * 0.44, -0.30, 0.30);
      const t = THREE.MathUtils.clamp(0.48 + n1 * 0.25 + n2 * 0.15 + aspect, 0, 1);

      if (t < 0.5) tmpColor.copy(state.grassDark).lerp(state.grassMid, t * 2.0);
      else tmpColor.copy(state.grassMid).lerp(state.grassLight, (t - 0.5) * 2.0);

      // High-altitude rocky tundra transition into Lofoten granite ridges (keep lower hills lush green!)
      const alpineT = THREE.MathUtils.smoothstep(elev, 20.0, 44.0);
      const cliffT = 1.0 - THREE.MathUtils.smoothstep(ny, 0.44, 0.78);
      const rockMix = Math.min(1, cliffT * 0.78 + alpineT * 0.36);
      if (rockMix > 0.01) {
        ridgeCol.copy(state.cliffDark).lerp(state.cliffRidge, THREE.MathUtils.clamp(0.35 + n1 * 0.35 + elev * 0.008, 0, 1));
        tmpColor.lerp(ridgeCol, rockMix * (1.0 - state.weights[3] * 0.25));
      }

      gColAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    gColAttr.needsUpdate = true;
  }

  return {
    group,
    surfaceHeight,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed;
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
