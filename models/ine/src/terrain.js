import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
let activeBounds = { minX: -466, maxX: 466, minZ: -366, maxZ: 366 };
let activeSpatialMask = null;
let activeWaterDistGrid = null;
let activeWaterGridN = 512;

// Sea level plane in world units (1 unit = 6 real meters)
export const SEA_WATER_Y = 2.0;
// Calibrated shoreline elevation contour in meters (kisses right beneath the Funaya boathouses!)
const SEA_CONTOUR_M = 1.65;

export function setDEMData(dem, bounds) {
  activeDEM = dem || null;
  if (bounds) activeBounds = bounds;
}

/**
 * Raw bilinear interpolation of 1:1 AWS Terrarium z13 DEM elevation (in real meters).
 */
export function getRawElevM(x, z) {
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
 * Soft bathymetric cleaning for the open interior of horseshoe Ine Bay and the channels
 * flanking Aoshima Island (青岛) so 30m DEM mudflat noise (+0.6..1.8m) never pokes through
 * the middle of the calm bay, while preserving 100% of the Funaya shoreline, Route 622,
 * Tango Peninsula hills, and Aoshima's forested breakwater silhouette!
 */
function getCalibratedElevM(x, z) {
  let e = getRawElevM(x, z);

  // 1. Central horseshoe Ine Bay open-water basin (strictly clear of buildings & coastal roads)
  // Smooth ellipse centered around (24, 34) with rx=52, rz=42
  const bx = (x - 24) / 50;
  const bz = (z - 34) / 38;
  const bayR = Math.hypot(bx, bz);
  if (bayR < 1.15 && e < 3.6) {
    const basinW = 1 - THREE.MathUtils.smoothstep(bayR, 0.58, 1.12);
    const lowW = 1 - THREE.MathUtils.smoothstep(e, 1.6, 3.5);
    e -= basinW * lowW * 3.8;
  }

  // 2. Northern inner cove pocket toward Ineura Park & Mukai Sake Brewery (around x=14..42, z=-22..6)
  const ncx = (x - 26) / 22;
  const ncz = (z + 6) / 22;
  const ncR = Math.hypot(ncx, ncz);
  if (ncR < 1.05 && e < 2.6) {
    const w = (1 - THREE.MathUtils.smoothstep(ncR, 0.45, 1.02)) * (1 - THREE.MathUtils.smoothstep(e, 1.2, 2.5));
    e -= w * 2.8;
  }

  // 3. Southern bay mouth channels flanking Aoshima Island (west mouth & east mouth)
  // West channel: x around -66..-52, z around 82..178
  const wChan = Math.abs(x - (-66 + (z - 90) * 0.08));
  if (z > 74 && wChan < 18 && e < 4.5) {
    const w = (1 - THREE.MathUtils.smoothstep(wChan, 5, 18)) * THREE.MathUtils.smoothstep(z, 74, 96) * (1 - THREE.MathUtils.smoothstep(e, 2.2, 4.5));
    e -= w * 4.2;
  }
  // East channel between Aoshima Island and the eastern Tango headland (x around 6..32, z around 84..176)
  const eChan = Math.abs(x - (16 + (z - 110) * 0.06));
  if (z > 76 && eChan < 22 && e < 5.8) {
    const w = (1 - THREE.MathUtils.smoothstep(eChan, 6, 22)) * THREE.MathUtils.smoothstep(z, 76, 98) * (1 - THREE.MathUtils.smoothstep(e, 3.2, 5.8));
    e -= w * 5.0;
  }

  // 4. Gently accentuate forested Aoshima Island (青岛) breakwater silhouette at (-32, 128)
  const aoDx = (x + 32) / 30;
  const aoDz = (z - 128) / 28;
  const aoR = Math.hypot(aoDx, aoDz);
  if (aoR < 1.05 && e > 1.8) {
    const lift = (1 - THREE.MathUtils.smoothstep(aoR, 0.2, 1.0)) * 4.5;
    e += lift;
  }

  return e;
}

export function isBayWater(x, z) {
  if (activeSpatialMask) {
    const f = activeSpatialMask.getFlags(x, z);
    if ((f & (2 | 4)) !== 0) return false; // Coastal roads & sidewalks stay dry!
  }
  return getCalibratedElevM(x, z) <= SEA_CONTOUR_M;
}

/**
 * World-space ground height (in Three.js units, 1u = 6m) for terrain, buildings, vegetation, props & mascots.
 */
function getRawGroundHeight(x, z) {
  if (!activeDEM || !activeDEM.grid || !activeDEM.cols) return SEA_WATER_Y + 0.2;
  const elevM = getCalibratedElevM(x, z);
  const vScale = 1.12;
  if (elevM <= SEA_CONTOUR_M) {
    // Smooth plunge to seabed just below SEA_WATER_Y
    const depthFrac = THREE.MathUtils.clamp((SEA_CONTOUR_M - elevM) / 3.5, 0, 1);
    return SEA_WATER_Y - 0.12 - depthFrac * 0.72;
  }
  const relM = elevM - SEA_CONTOUR_M;
  return SEA_WATER_Y + 0.14 + (relM / 6.0) * vScale;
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

/**
 * Fast query of distance to nearest bay water (in world units) & direction vector toward water,
 * computed from the actual baked coastline contour! Used by architecture & moored boats!
 */
export function queryBayCoast(x, z) {
  if (!activeWaterDistGrid) {
    // Fallback gradient toward central bay (24, 28)
    const dx = 24 - x, dz = 28 - z;
    const d = Math.hypot(dx, dz) || 1;
    return { dist: Math.max(0, getCalibratedElevM(x, z) - SEA_CONTOUR_M) * 1.8, dirX: dx / d, dirZ: dz / d };
  }
  const N = activeWaterGridN;
  const { minX, maxX, minZ, maxZ } = activeBounds;
  const spanX = maxX - minX, spanZ = maxZ - minZ;
  const fx = THREE.MathUtils.clamp(((x - minX) / spanX) * (N - 1), 1, N - 2);
  const fz = THREE.MathUtils.clamp(((z - minZ) / spanZ) * (N - 1), 1, N - 2);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const g = activeWaterDistGrid;
  const d00 = g[iz * N + ix];
  const d10 = g[iz * N + ix + 1];
  const d01 = g[(iz + 1) * N + ix];
  const d11 = g[(iz + 1) * N + ix + 1];
  const dist = (d00 * (1 - tx) + d10 * tx) * (1 - tz) + (d01 * (1 - tx) + d11 * tx) * tz;

  // Negative gradient of landDist points directly toward the nearest water edge!
  const gx = g[iz * N + ix + 1] - g[iz * N + ix - 1];
  const gz = g[(iz + 1) * N + ix] - g[(iz - 1) * N + ix];
  const gl = Math.hypot(gx, gz);
  if (gl > 1e-4) {
    return { dist, dirX: -gx / gl, dirZ: -gz / gl };
  }
  const dx = 24 - x, dz = 28 - z;
  const d = Math.hypot(dx, dz) || 1;
  return { dist, dirX: dx / d, dirZ: dz / d };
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
      const f1 = Math.min(0.24, 0.95 / d1);
      const f2 = Math.min(0.24, 0.95 / d2);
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

function subdivideAndDrape(rawGeo, yOffset, surfaceHeight, maxEdge = 2.0, minFloorY = SEA_WATER_Y + 0.28) {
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
  const outArr = new Float32Array(tris.length * 9);
  let idx = 0;
  for (const [a, b, c] of tris) {
    for (const p of [a, b, c]) {
      outArr[idx++] = p[0];
      outArr[idx++] = Math.max(minFloorY, surfaceHeight(p[0], p[1]) + yOffset);
      outArr[idx++] = p[1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outArr, 3));
  g.computeVertexNormals();
  return g;
}

function drapePolygonList(list, yOffset, bounds, surfaceHeight, smoothPasses = 1, maxEdge = 2.0, minFloorY = SEA_WATER_Y + 0.28) {
  const bucket = [];
  for (const p of list || []) {
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrape(g, yOffset, surfaceHeight, maxEdge, minFloorY);
      g.dispose();
      bucket.push(draped);
    } catch {
      // skip invalid polygon
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

function applyCoastalRoadShader(material, cacheKey) {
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
           float macro = _rn(rxz * 0.16) * 0.65 + _rn(rxz * 0.45) * 0.35;
           float grain = (_rh(floor(rxz * 2.5)) - 0.5) * 0.08;
           float modVal = mix(0.91, 1.06, macro) + grain;
           diffuseColor.rgb *= vec3(modVal, modVal * 0.99, modVal * 0.97);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Spatial occupancy bitmask:
 *   bit 1 = building footprint
 *   bit 2 = road (Route 622 & coastal streets)
 *   bit 4 = sidewalk / waterfront alley
 *   bit 8 = bay water (computed from calibrated DEM!)
 *   bit 16 = clearZone (hero plazas / observatory deck)
 */
export function buildSpatialMask(gisData, clearZones = []) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);

  const bnds = gisData.meta?.bounds || { minX: -466, maxX: 466, minZ: -366, maxZ: 366 };
  const minX = Math.floor(bnds.minX), maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ), maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1, h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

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

  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.25);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0.0);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0.0);

  // Stamp bay water bit (8) strictly from calibrated sea-level DEM (excluding roads & sidewalks)
  for (let iz = 0; iz < h; iz++) {
    const pz = minZ + iz + 0.5;
    for (let ix = 0; ix < w; ix++) {
      const idx = iz * w + ix;
      if ((grid[idx] & (2 | 4)) !== 0) continue;
      const px = minX + ix + 0.5;
      if (getCalibratedElevM(px, pz) <= SEA_CONTOUR_M) {
        grid[idx] |= 8;
      }
    }
  }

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

  const maskApi = {
    getFlags(x, z) {
      const ix = Math.floor(x) - minX, iz = Math.floor(z) - minZ;
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
  };
  activeSpatialMask = maskApi;
  return maskApi;
}

/**
 * 1024x1024 Sub-Texel Accurate Shoreline SDF Texture:
 *   R = distance into Ine Bay water from the exact visible shoreline (0..32u)
 *   G = distance inland onto Tango Peninsula / Aoshima from the exact visible shoreline (0..28u)
 *   B = road/building clearing mask for clean stone shore transitions
 *   A = forest canopy density hint
 * Also caches a 512x512 landDist grid for ultra-fast `queryBayCoast(x, z)` queries in architecture & props!
 */
function createShoreDistanceTexture(spatialMask, bnds, surfaceHeight) {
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

  // Include Fishing Port breakwater jetty & Ineura Sightseeing Pier as solid shore contours
  const isOnQuayOrBreakwater = (wx, wz) => {
    // Ine Fishing Port stone quay & breakwater mole extending SW to lighthouse at (65, -4.2)
    if (wx >= 72.5 && wx <= 87.0 && wz >= -22.0 && wz <= -10.0) return true;
    if (wx >= 63.2 && wx <= 75.5 && wz >= -13.5 && wz <= -2.8) {
      const t = THREE.MathUtils.clamp((wx - 65.0) / 10.0, 0, 1);
      const czLine = -4.2 + t * (-13.2 - -4.2);
      if (Math.abs(wz - czLine) <= 1.6) return true;
    }
    // Sightseeing Boat Pier floating jetty near (60.8, -19.8) extending SW toward (50, -9)
    if (wx >= 49.0 && wx <= 63.0 && wz >= -22.0 && wz <= -8.5) {
      const t = THREE.MathUtils.clamp((wx - 50.5) / 10.3, 0, 1);
      const czLine = -9.5 + t * (-19.8 - -9.5);
      if (Math.abs(wz - czLine) <= 1.35) return true;
    }
    return false;
  };

  for (let iz = 0; iz < N; iz++) {
    const wz = bnds.minZ + ((iz + 0.5) / N) * dSpan;
    for (let ix = 0; ix < N; ix++) {
      const wx = bnds.minX + ((ix + 0.5) / N) * wSpan;
      const idx = iz * N + ix;
      let h = surfaceHeight(wx, wz);
      if (h < SEA_WATER_Y && isOnQuayOrBreakwater(wx, wz)) {
        h = SEA_WATER_Y + 0.35;
      }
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

  // Cache 512x512 landDist grid for fast building & boat coastline orientation queries
  const halfN = 512;
  activeWaterGridN = halfN;
  activeWaterDistGrid = new Float32Array(halfN * halfN);
  for (let iz = 0; iz < halfN; iz++) {
    for (let ix = 0; ix < halfN; ix++) {
      activeWaterDistGrid[iz * halfN + ix] = landDist[(iz * 2) * N + ix * 2];
    }
  }

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const ix = i % N;
    const iz = (i - ix) / N;
    const wx = bnds.minX + (ix + 0.5) * cellW;
    const wz = bnds.minZ + (iz + 0.5) * cellD;
    const f = spatialMask.getFlags(wx, wz);

    rgba[i * 4] = Math.min(255, Math.round((Math.min(32, waterDist[i]) / 32) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(28, landDist[i]) / 28) * 255));
    rgba[i * 4 + 2] = (f & (1 | 2 | 4)) !== 0 ? 255 : 0;
    rgba[i * 4 + 3] = isWaterGrid[i] ? 0 : 255;
  }

  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 3D Ine Bay Horseshoe DEM Terrain, Forested Tango Peninsula Hills,
 * Aoshima Island Breakwater, Draped Route 622 Coastal Roads, and Calm Celadon-Turquoise Bay Water.
 */
export function buildIneTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);
  activeSpatialMask = spatialMask;

  const bnds = gisData.meta?.bounds || { minX: -466, maxX: 466, minZ: -366, maxZ: 366 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'IneBayTerrainAndWater';

  // High-resolution 340x270 terrain mesh for silky horseshoe coastline curves
  const columns = 400, rows = 320;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const f = spatialMask.getFlags(vx, vz);
    let h = getRawGroundHeight(vx, vz);
    // Keep coastal Route 622 cleanly above sea level so it never floods!
    if ((f & (2 | 4)) !== 0 && h < SEA_WATER_Y + 0.28) {
      h = SEA_WATER_Y + 0.28;
    }
    pos.setY(i, h);
  }

  // Civil-engineered horizontal Route 622 & hillside Funaya lanes + cut-and-fill grading!
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight: (x, z) => {
      const f = spatialMask.getFlags(x, z);
      const raw = getRawGroundHeight(x, z);
      return (f & (2 | 4)) !== 0 && raw < SEA_WATER_Y + 0.28 ? SEA_WATER_Y + 0.28 : raw;
    },
    bounds: bnds,
    waterLevel: SEA_WATER_Y,
    minFloorY: SEA_WATER_Y + 0.30,
    roadLift: 0.17,
    sidewalkLift: 0.11,
  });
  activeRoadNetwork.gradeTerrainGeometry(groundGeo, (_vx, vy) => vy < SEA_WATER_Y - 0.08);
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

  const shoreDistTex = createShoreDistanceTexture(spatialMask, bnds, surfaceHeight);
  const shoreBoundsVec = new THREE.Vector4(bnds.minX, mapW, bnds.minZ, mapD);

  const vCount = groundGeo.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
    uRockColor: { value: new THREE.Color('#7e7a72') },
    uWinter: { value: 0 },
  };

  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    flatShading: false,
  });

  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGRockCol = groundUniforms.uRockColor;
    shader.uniforms.uGWinter = groundUniforms.uWinter;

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
         uniform vec3 uGRockCol;
         uniform float uGWinter;
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNorm;
         float _mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _mn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_mh(i), _mh(i + vec2(1.0, 0.0)), f.x),
                      mix(_mh(i + vec2(0.0, 1.0)), _mh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _mfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 4; i++) {
             v += a * _mn(p);
             p = rot * p * 2.04 + vec2(13.7, 7.9);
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
           float slopeMask = 1.0 - smoothstep(0.62, 0.90, normalize(vTerrainNorm).y);

           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           vec4 landMask = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0));
           float inlandD = landMask.g * 28.0;

           // Organic mossy Japanese cedar forest floor variation
           float nMacro = _mfbm(xz * 0.055);
           float nMid = _mfbm(xz * 0.16);
           float patchT = smoothstep(0.24, 0.78, nMacro * 0.62 + nMid * 0.38);
           vec3 forestMod = mix(vec3(0.88, 0.93, 0.87), vec3(1.10, 1.08, 0.96), patchT);

           // Exposed coastal granite rock on sheer headlands & damp stone shoreline edge
           float rockBlend = slopeMask * 0.55 * (1.0 - uGWinter * 0.45);
           diffuseColor.rgb = mix(diffuseColor.rgb * forestMod, uGRockCol * mix(0.84, 1.08, nMid), rockBlend);

           // Coastal stone/pebble embankment trim right at the waterline (0..2.2u inland)
           float shoreBand = 1.0 - smoothstep(0.0, 2.2, inlandD);
           vec3 stoneTrim = uGRockCol * vec3(0.76, 0.75, 0.72);
           diffuseColor.rgb = mix(diffuseColor.rgb, stoneTrim, shoreBand * 0.68 * (1.0 - uGWinter * 0.35));

           // Tactile storybook paper grain
           float g1 = _mh(floor(xz * 2.0)) - 0.5;
           float g2 = _mh(floor(xz * 4.8) + vec2(37.1, 11.7)) - 0.5;
           float filmGrain = (g1 * 0.55 + g2 * 0.45) * 0.085;
           diffuseColor.rgb *= mix(vec3(1.0 + filmGrain), vec3(1.0), uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'ine-tango-peninsula-terrain-v1';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'ground', coverage: 0.88, threshold: 0.52 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // Level 3D Route 622 Coastal Road & Stone Waterfront Alleys + Stone Retaining Embankments
  const roadMat = applySnowCoating(
    applyCoastalRoadShader(
      new THREE.MeshStandardMaterial({
        color: '#73787d',
        roughness: 0.92,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      'ine-route622-road-v1'
    ),
    { pattern: 'road', coverage: 0.76, threshold: 0.45 }
  );
  const pathMat = applySnowCoating(
    applyCoastalRoadShader(
      new THREE.MeshStandardMaterial({ color: '#cec3b0', roughness: 0.94, metalness: 0.0 }),
      'ine-coastal-alley-v1'
    ),
    { pattern: 'pavement', coverage: 0.84, threshold: 0.48 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#817d74', roughness: 0.94, metalness: 0.0, flatShading: true }),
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
  // CALM SHELTERED INE BAY WATER SHADER (Translucent Celadon-Turquoise +
  // Wide Feathered Shoreline Darkening + Gentle Hand-Sketched Ripples)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#b8ede3') },
    uShallow: { value: new THREE.Color('#7cd4d8') },
    uDeep: { value: new THREE.Color('#53aec4') },
    uFoam: { value: new THREE.Color('#fbfffc') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };

  const waterGeo = new THREE.PlaneGeometry(mapW, mapD, 96, 78);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(centerX, SEA_WATER_Y, centerZ);

  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#5fbcc8',
    roughness: 0.34,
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
           float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 32.0;

           // 1. Calm celadon-turquoise sheltered bay gradient
           float wobble = sin(wp.x * 0.09 + uWaterTime * 0.72) * 0.38
                        + cos(wp.y * 0.085 - uWaterTime * 0.64) * 0.38
                        + (_wn(wp * 0.11 + vec2(uWaterTime * 0.09, -uWaterTime * 0.07)) - 0.5) * 0.95;
           float animShore = max(0.0, rawShore + wobble);

           float tMid = smoothstep(0.0, 6.8, animShore);
           float tDeep = smoothstep(5.5, 22.0, animShore);
           vec3 wCol = mix(uShoreCol, uShallow, tMid);
           wCol = mix(wCol, uDeep, tDeep);

           float wash = _wfbm(wp * 0.025 + vec2(uWaterTime * 0.014, -uWaterTime * 0.011));
           wCol *= mix(0.94, 1.05, smoothstep(0.25, 0.78, wash));

           // 2. Serene sheltered-bay watercolor ripple strokes
           vec2 bUv = vec2(wp.x * 0.95 + wp.y * 0.31, -wp.x * 0.31 + wp.y * 0.95);
           float wWarp = (_wfbm(bUv * 0.06 + vec2(uWaterTime * 0.04, -uWaterTime * 0.025)) - 0.5) * 2.8;
           float envLight = smoothstep(0.28, 0.72,
             _wfbm(wp * 0.024 + vec2(uWaterTime * 0.028, -uWaterTime * 0.016))
             + sin(uWaterTime * 0.42 + wp.x * 0.015 - wp.y * 0.012) * 0.15);
           float envDark = smoothstep(0.26, 0.70,
             _wfbm(wp * 0.028 + vec2(-uWaterTime * 0.022, uWaterTime * 0.020) + vec2(17.3, 4.8)));
           float openMask = smoothstep(1.8, 6.8, rawShore);

           vec2 sUv1 = vec2(bUv.x * 0.11 + uWaterTime * 0.055, bUv.y * 0.54 + wWarp);
           float dash1 = smoothstep(0.26, 0.68, _wn(vec2(sUv1.x * 0.85, floor(sUv1.y * 0.75) * 1.9 + sUv1.y * 0.25)));
           float stroke1 = smoothstep(0.70, 0.96, sin(sUv1.y * 3.14159 + _wn(sUv1 * 1.3) * 2.2)) * dash1;

           vec2 sUvD = vec2(bUv.x * 0.095 + uWaterTime * 0.036 + 7.4, bUv.y * 0.48 + wWarp * 0.8 + 1.3);
           float dashD = smoothstep(0.26, 0.68, _wn(sUvD * vec2(0.75, 0.55)));
           float strokeDark = smoothstep(0.64, 0.94, sin(sUvD.y * 3.14159 + _wn(sUvD * 1.2) * 2.4)) * dashD;

           float lightAmt = clamp(stroke1 * envLight, 0.0, 1.0) * openMask;
           float darkAmt  = clamp(strokeDark * envDark, 0.0, 1.0) * openMask;

           vec3 deepInkCol = uDeep * vec3(0.68, 0.76, 0.84);
           wCol = mix(wCol, deepInkCol, darkAmt * 0.34 * (1.0 - uWaterNight * 0.35));
           wCol = mix(wCol, uFoam, lightAmt * 0.28 * (1.0 - uWaterNight * 0.55));

           // 3. Wide feathered shoreline darkening & Funaya quay reflection depth
           float coastVar = _wfbm(wp * 0.075) * 0.6 + _wn(wp * 0.20) * 0.4;
           float contactWidth = mix(2.2, 5.2, smoothstep(0.15, 0.85, coastVar));
           float contactDist = max(0.0, rawShore + (_wn(wp * 0.34) - 0.5) * 0.32);
           float contactInner = 1.0 - smoothstep(0.0, contactWidth * 0.38, contactDist);
           float contactOuter = 1.0 - smoothstep(0.0, contactWidth, contactDist);
           float contactShadow = clamp(contactOuter * 0.58 + contactInner * 0.42, 0.0, 1.0);
           wCol *= mix(vec3(1.0), vec3(0.32, 0.44, 0.50), contactShadow * (0.86 - uWaterNight * 0.32));

           // 4. Gentle lapping bay edge highlight
           float nFlow = _wn(wp * 0.40 + vec2(uWaterTime * 0.16, uWaterTime * 0.11));
           float lap = sin(animShore * 1.65 - uWaterTime * 1.55 + nFlow * 1.25);
           float lapBand = smoothstep(0.64, 0.96, lap)
                         * (1.0 - smoothstep(2.2, 11.5, animShore))
                         * smoothstep(1.2, 3.8, rawShore);
           float foamAlpha = clamp(lapBand * 0.075, 0.0, 0.28) * (1.0 - uWaterNight * 0.55);
           wCol = mix(wCol, uFoam, foamAlpha);

           diffuseColor.rgb = wCol;
         }`
      );
  };
  rawWaterMat.customProgramCacheKey = () => 'ine-bay-water-v1';
  const waterMat = applyBoundaryFade(rawWaterMat);
  const wMesh = new THREE.Mesh(waterGeo, waterMat);
  wMesh.receiveShadow = true;
  group.add(wMesh);

  scene.add(group);

  const gPos = groundGeo.attributes.position;
  const gNorm = groundGeo.attributes.normal;
  const gColAttr = groundGeo.attributes.color;
  const tmpColor = new THREE.Color();

  function updateSeason(state) {
    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    groundUniforms.uRockColor.value.copy(state.bankRock);
    groundUniforms.uWinter.value = state.weights[3];

    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);

    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), nz = gNorm.getZ(i);
      const elev = Math.max(0, vy - SEA_WATER_Y);
      const n1 = Math.sin(vx * 0.028 + vz * 0.022) * Math.cos(vz * 0.030 - vx * 0.018);
      const n2 = Math.sin(vx * 0.072 - vz * 0.062) * 0.28;
      const aspect = THREE.MathUtils.clamp((nx * 0.45 + nz * 0.65) * 0.42, -0.28, 0.28);
      const elevShade = THREE.MathUtils.clamp(elev / 38.0, 0, 1) * 0.14;
      const t = THREE.MathUtils.clamp(0.46 + n1 * 0.24 + n2 * 0.14 + aspect - elevShade, 0, 1);

      if (t < 0.5) tmpColor.copy(state.grassDark).lerp(state.grassMid, t * 2.0);
      else tmpColor.copy(state.grassMid).lerp(state.grassLight, (t - 0.5) * 2.0);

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
