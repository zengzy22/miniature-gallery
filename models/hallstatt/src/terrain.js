import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
let activeMinM = 507.7;
let activeBounds = { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
export const LAKE_WATER_Y = 2.0;

export function setDEMData(dem, bounds) {
  activeDEM = dem || null;
  if (bounds) activeBounds = bounds;
  if (activeDEM && activeDEM.grid && activeDEM.grid.length > 0) {
    let mn = Infinity;
    for (let i = 0; i < activeDEM.grid.length; i++) {
      if (activeDEM.grid[i] < mn) mn = activeDEM.grid[i];
    }
    activeMinM = Number.isFinite(mn) ? mn : 507.7;
  }
}

export function sampleRawElevationM(x, z) {
  if (!activeDEM || !activeDEM.grid || !activeDEM.cols) return activeMinM;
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
 * Smoothly compressed 1:1 Hallstatt Dachstein Alpine elevation (1u = 6m horizontal):
 * - Lake surface = 507.7m -> y = LAKE_WATER_Y (2.0)
 * - Waterfront village & Marktplatz (0..12m) -> gentle authentic lakeshore relief (2.2..3.6u)
 * - Pfarrkirche Maria am Berg terrace (25m) -> 5.4u
 * - Welterbe-Blick Skywalk & Rudolfsturm (310..340m) -> 41..45u
 * - Towering Dachstein alpine peaks (500..887m) -> softly compressed via tanh to 56..74u
 *   so the alpine backdrop looks monumental without dwarfing the village or clipping the ortho frustum!
 */
function getRawGroundHeight(x, z) {
  // Badeinsel Hallstatt islet lift around (7.0, 147.5) so it sits crisply above the lake
  const dBade = Math.hypot((x - 5.5) * 1.15, (z - 143.5) * 0.72);
  const elevM = sampleRawElevationM(x, z);
  const relM = Math.max(0, elevM - activeMinM);

  // Linear up to 38u (~290m relief), smooth hyperbolic soft-cap above toward ~74u
  const rawUnits = (relM / 6.0) * 0.78;
  const compressed = rawUnits <= 38.0
    ? rawUnits
    : 38.0 + 36.0 * Math.tanh((rawUnits - 38.0) / 48.0);

  let y = LAKE_WATER_Y + 0.18 + compressed;
  if (dBade < 5.8) {
    const islandLift = Math.max(0, 1 - Math.pow(dBade / 5.8, 2)) * 0.72;
    y = Math.max(y, LAKE_WATER_Y + 0.35 + islandLift);
  }
  return y;
}

export function isNearLevelRoad(x, z, extraMargin = 1.45) {
  return activeRoadNetwork ? activeRoadNetwork.isNearRoad(x, z, extraMargin) : false;
}

export function getGroundHeight(x, z) {
  const raw = getRawGroundHeight(x, z);
  return activeRoadNetwork ? activeRoadNetwork.getSurfaceHeight(x, z, raw) : raw;
}

export function getGroundSlope(x, z) {
  const eps = 1.8;
  const hx = (getGroundHeight(x + eps, z) - getGroundHeight(x - eps, z)) / (2 * eps);
  const hz = (getGroundHeight(x, z + eps) - getGroundHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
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
      if (d1 < 0.22 || d2 < 0.22 || nearEdge(curr)) {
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
      const f1 = Math.min(0.24, 0.9 / d1);
      const f2 = Math.min(0.24, 0.9 / d2);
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

function subdivideAndDrape(rawGeo, yOffset, surfaceHeight, maxEdge = 1.9) {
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
      outArr[idx++] = Math.max(LAKE_WATER_Y + 0.12, surfaceHeight(p[0], p[1])) + yOffset;
      outArr[idx++] = p[1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outArr, 3));
  g.computeVertexNormals();
  return g;
}

function drapePolygonList(list, yOffset, bounds, surfaceHeight, smoothPasses = 1, maxEdge = 1.9) {
  const bucket = [];
  for (const p of list || []) {
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrape(g, yOffset, surfaceHeight, maxEdge);
      g.dispose();
      bucket.push(draped);
    } catch {
      // skip degenerate polygon
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

function applyCobbleRoadShader(material, cacheKey) {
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
           float macro = _rn(rxz * 0.16) * 0.62 + _rn(rxz * 0.48) * 0.38;
           float cobble = (_rh(floor(rxz * 2.8)) - 0.5) * 0.10;
           float modVal = mix(0.90, 1.08, macro) + cobble;
           diffuseColor.rgb *= vec3(modVal * 1.01, modVal * 0.99, modVal * 0.97);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Spatial occupancy mask:
 *   bit 1  = building footprint
 *   bit 2  = road
 *   bit 4  = sidewalk / plaza / footpath
 *   bit 8  = Hallstätter See water (both OSM water polygons + eastern DEM lake basin!)
 *   bit 16 = clear zone around hero landmarks
 */
export function buildSpatialMask(gisData, clearZones = []) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);

  const bnds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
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

  for (const wt of gisData.waters || []) stampPoly(wt.outer, wt.holes, 8, 0.0);

  // Also ensure any eastern Hallstätter See DEM basin at lake level (<= minM + 1.0m) is water,
  // while preserving Badeinsel Hallstatt (7.0, 147.5) & small northern lake islet (147, -145)!
  for (let iz = 0; iz < h; iz++) {
    const pz = minZ + iz + 0.5;
    for (let ix = 0; ix < w; ix++) {
      const px = minX + ix + 0.5;
      if (px > 18 && px < 142 && Math.hypot(px - 5.5, pz - 143.5) > 7.5 && Math.hypot(px - 147.3, pz + 145.2) > 4.5) {
        if (sampleRawElevationM(px, pz) <= activeMinM + 1.15) {
          grid[iz * w + ix] |= 8;
        }
      }
    }
  }

  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.25);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0.0);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0.0);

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
 * 1024x1024 Sub-Texel Accurate Hallstätter See Shoreline Distance Texture:
 *   R = exact distance into Hallstätter See from visible shoreline (0..32u)
 *   G = exact distance onto Alpine land from waterline (0..24u)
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
      const isWater = h < LAKE_WATER_Y ? 1 : 0;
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
        const frac = denom > 1e-4 ? THREE.MathUtils.clamp(Math.abs(LAKE_WATER_Y - h) / denom, 0.02, 1.0) : 0.5;
        const d = frac * step;
        if (w) { if (d < waterDist[idx]) waterDist[idx] = d; }
        else { if (d < landDist[idx]) landDist[idx] = d; }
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
    rgba[i * 4] = Math.min(255, Math.round((Math.min(32, waterDist[i]) / 32) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(24, landDist[i]) / 24) * 255));
    rgba[i * 4 + 2] = isWaterGrid[i] ? 0 : 255;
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

/**
 * Builds the 1:1 Hallstatt Dachstein Alpine Terrain, Draped Streets & Marktplatz Cobblestones,
 * and Crystal-Clear Turquoise Hallstätter See Water!
 */
export function buildHallstattTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);

  const bnds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'HallstattAlpineTerrainAndWater';

  // High-resolution 360x300 Alpine Terrain Mesh for crisp lakeshore curves & steep Salzberg cliffs!
  const columns = 420, rows = 350;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;

  const sampleWaterBit = (sx, sz) => {
    const sf = spatialMask.getFlags(sx, sz);
    // Keep Badeinsel Hallstatt island & waterfront roads/buildings dry!
    if ((sf & (1 | 2 | 4)) !== 0) return 0;
    return (sf & 8) !== 0 ? 1 : 0;
  };

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const cBit = sampleWaterBit(vx, vz);
    const h = getRawGroundHeight(vx, vz);
    const r = 1.25;
    let wSum = cBit * 2.0;
    wSum += sampleWaterBit(vx + r, vz) + sampleWaterBit(vx - r, vz);
    wSum += sampleWaterBit(vx, vz + r) + sampleWaterBit(vx, vz - r);
    wSum += 0.65 * (
      sampleWaterBit(vx + r, vz + r) + sampleWaterBit(vx - r, vz + r) +
      sampleWaterBit(vx + r, vz - r) + sampleWaterBit(vx - r, vz - r)
    );
    const wFrac = wSum / 8.6;
    if (wFrac >= 0.98) {
      pos.setY(i, LAKE_WATER_Y - 0.85);
    } else if (wFrac <= 0.02) {
      pos.setY(i, h);
    } else {
      const t = wFrac * wFrac * (3 - 2 * wFrac);
      pos.setY(i, THREE.MathUtils.lerp(h, LAKE_WATER_Y - 0.85, t));
    }
  }

  // Civil-engineered horizontal roadbeds + hillside cut-and-fill terrace grading!
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight,
    bounds: bnds,
    waterLevel: LAKE_WATER_Y,
    minFloorY: LAKE_WATER_Y + 0.28,
    roadLift: 0.17,
    sidewalkLift: 0.11,
  });
  activeRoadNetwork.gradeTerrainGeometry(groundGeo, (_vx, vy) => vy < LAKE_WATER_Y - 0.12);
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

  const vCount = pos.count;
  const gColors = new Float32Array(vCount * 3);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  // =========================================================================
  // ALPINE DACHSTEIN MOUNTAIN SLOPE SHADER:
  //   - Lower emerald alpine meadows (0..18u)
  //   - Rich spruce-forest moss mid-slopes (16..46u)
  //   - Exposed pale Dachstein stratified limestone cliffs on steep gradients
  //   - Snow-dusted alpine peaks (> 46u even in spring/autumn, full winter snow!)
  // =========================================================================
  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uCliffLight: { value: new THREE.Color('#d7d3cb') },
    uCliffDark: { value: new THREE.Color('#868c94') },
    uPeakSnow: { value: new THREE.Color('#f7fbff') },
    uAutumnWeight: { value: 0.0 },
    uWinterWeight: { value: 0.0 },
    uNight: { value: 0.0 },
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
    shader.uniforms.uCliffLight = groundUniforms.uCliffLight;
    shader.uniforms.uCliffDark = groundUniforms.uCliffDark;
    shader.uniforms.uPeakSnow = groundUniforms.uPeakSnow;
    shader.uniforms.uGAutumn = groundUniforms.uAutumnWeight;
    shader.uniforms.uGWinter = groundUniforms.uWinterWeight;
    shader.uniforms.uGNight = groundUniforms.uNight;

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
         uniform vec3 uCliffLight;
         uniform vec3 uCliffDark;
         uniform vec3 uPeakSnow;
         uniform float uGAutumn;
         uniform float uGWinter;
         uniform float uGNight;
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNorm;
         float _ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _an(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_ah(i), _ah(i + vec2(1.0, 0.0)), f.x),
                      mix(_ah(i + vec2(0.0, 1.0)), _ah(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _afbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 4; i++) {
             v += a * _an(p);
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
           float elev = max(0.0, vTerrainPos.y - 2.0);
           vec3 wN = normalize(vTerrainNorm);
           float steepness = 1.0 - wN.y;

           // 1. Organic Alpine meadow & spruce-moss brushwork modulation
           float macro = _afbm(xz * 0.045);
           float mid = _afbm(xz * 0.14 + vec2(macro * 1.4, -macro * 1.1));
           float meadowMod = mix(0.89, 1.11, smoothstep(0.22, 0.78, macro * 0.58 + mid * 0.42));

           // Deepen spruce-forest understory slightly on mid-slopes (16..46u)
           float forestBand = smoothstep(12.0, 22.0, elev) * (1.0 - smoothstep(42.0, 56.0, elev));
           vec3 baseCol = diffuseColor.rgb * meadowMod * mix(vec3(1.0), vec3(0.84, 0.90, 0.86), forestBand * (1.0 - uGWinter * 0.75) * 0.65);

           // 2. Exposed Pale Dachstein Stratified Limestone Cliffs on steep gradients!
           float cliffMask = smoothstep(0.26, 0.56, steepness + (mid - 0.5) * 0.14);
           // High alpine scree also reveals pale limestone above 42u
           float screeMask = smoothstep(40.0, 58.0, elev + (macro - 0.5) * 8.0) * 0.55;
           float rockAmt = clamp(max(cliffMask, screeMask), 0.0, 1.0);

           float strata = sin(elev * 1.35 + _afbm(xz * 0.08) * 3.2 + xz.y * 0.03);
           float fissure = _an(vec2(xz.x * 0.16, elev * 0.72));
           vec3 limestone = mix(uCliffDark, uCliffLight, smoothstep(-0.35, 0.45, strata) * 0.72 + fissure * 0.28);
           baseCol = mix(baseCol, limestone, rockAmt * (0.90 - uGWinter * 0.28));

           // 3. Snow-dusted high Dachstein alpine peaks (year-round gentle summit dusting!)
           float peakLine = 46.0 - uGAutumn * 5.0 - uGWinter * 36.0;
           float peakSnow = smoothstep(peakLine, peakLine + 14.0, elev + (macro - 0.5) * 7.5)
                          * smoothstep(0.42, 0.76, wN.y + 0.12);
           baseCol = mix(baseCol, uPeakSnow, peakSnow * mix(0.72, 0.94, uGWinter));

           // 4. Keep land shore clean & natural (shoreline shadow lives on the water side in sapphire blue!)
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 24.0;
           float shoreLush = 1.0 - smoothstep(0.0, 3.5, inlandD);
           baseCol *= mix(vec3(1.0), vec3(0.97, 1.02, 0.97), shoreLush * 0.22);

           // 5. Fine tactile gouache grain
           float grain = (_ah(floor(xz * 2.2)) - 0.5) * 0.06;
           baseCol *= (1.0 + grain * (1.0 - uGNight * 0.45));
           diffuseColor.rgb = baseCol;
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'hallstatt-alpine-terrain-v1';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.88, threshold: 0.48 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // =========================================================================
  // LEVEL 3D LAKESIDE STREETS (Gosaumühlstraße, Seestraße, Lahn) + RETAINING WALLS
  // =========================================================================
  const roadMat = applySnowCoating(
    applyCobbleRoadShader(
      new THREE.MeshStandardMaterial({
        color: '#9b968c',
        roughness: 0.93,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      'hallstatt-road-v1'
    ),
    { pattern: 'road', coverage: 0.76, threshold: 0.44 }
  );
  const pathMat = applySnowCoating(
    applyCobbleRoadShader(
      new THREE.MeshStandardMaterial({ color: '#e7dcc8', roughness: 0.94, metalness: 0.0 }),
      'hallstatt-path-v1'
    ),
    { pattern: 'pavement', coverage: 0.84, threshold: 0.46 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#97938a', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.62, threshold: 0.56 }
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

  // Add Marktplatz cobblestone square polygon at (-10.7, -11.5) cleanly draped into the footpath layer!
  const marktSquare = {
    outer: [
      [-14.6, -14.8], [-7.8, -14.6], [-7.2, -8.2], [-14.2, -8.0], [-14.6, -14.8],
    ],
    holes: [],
  };
  const marktGeo = drapePolygonList([marktSquare], 0.13, bnds, surfaceHeight, 1, 1.65);
  if (marktGeo) {
    const m = new THREE.Mesh(marktGeo, pathMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // =========================================================================
  // HALLSTÄTTER SEE ALPINE GLACIAL LAKE SHADER
  // Full lake-level plane beneath terrain ensures 100% seamless shoreline coverage
  // across OSM waters + eastern lake basin + Badeinsel island cove!
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#9fe0dc') },
    uShallow: { value: new THREE.Color('#5ab9c8') },
    uDeep: { value: new THREE.Color('#2e7ea1') },
    uFoam: { value: new THREE.Color('#f5fcfb') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };

  const waterGeo = new THREE.PlaneGeometry(mapW, mapD, 96, 80);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(centerX, LAKE_WATER_Y, centerZ);

  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#4eaec2',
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

           // 1. Xingping-grade Feathered Alpine Turquoise-Teal Bathymetry
           float dryGrain = (_wn(wp * 0.88) * 0.55 + _wn(wp * 2.4 + vec2(7.3, 3.1)) * 0.45) - 0.5;
           float wobble = sin(wp.x * 0.09 + uWaterTime * 0.72) * 0.42
                        + cos(wp.y * 0.08 - uWaterTime * 0.64) * 0.42
                        + (_wn(wp * 0.11 + vec2(uWaterTime * 0.09, -uWaterTime * 0.07)) - 0.5) * 1.2
                        + dryGrain * 1.5;
           float animShore = max(0.0, rawShore + wobble);

           float tDeep = smoothstep(4.5, 20.0, animShore);
           float shoalGlow = smoothstep(3.0, 7.6, animShore) * (1.0 - smoothstep(7.6, 14.5, animShore));
           vec3 wCol = mix(uShallow, uDeep, tDeep);
           wCol = mix(wCol, uShoreCol, shoalGlow * 0.26);

           // 2. Water-side Deep Sapphire-Blue Shoreline Shadow (水侧宝蓝色深影，非灰色!)
           float coastVar = _wfbm(wp * 0.072) * 0.60 + _wn(wp * 0.20) * 0.40;
           float contactWidth = mix(2.6, 5.8, smoothstep(0.15, 0.85, coastVar));
           float contactDist = max(0.0, rawShore + (_wn(wp * 0.30) - 0.5) * 0.38);
           float contactShadow = pow(1.0 - smoothstep(0.0, contactWidth, contactDist), 1.15);
           vec3 sapphireShadow = mix(uDeep * vec3(0.22, 0.40, 0.94), vec3(0.006, 0.052, 0.36), 0.58);
           wCol = mix(wCol, sapphireShadow, contactShadow * 0.82 * (1.0 - uWaterNight * 0.28));

           float wash = _wfbm(wp * 0.026 + vec2(uWaterTime * 0.014, -uWaterTime * 0.010));
           wCol *= mix(0.95, 1.05, smoothstep(0.26, 0.74, wash + dryGrain * 0.12));

           // 3. Xingping-grade Dry-Brush Flowing Lake Ripples
           vec2 bUv = vec2(wp.x * 0.92 + wp.y * 0.38, -wp.x * 0.38 + wp.y * 0.92);
           float wWarp = (_wfbm(bUv * 0.06 + vec2(uWaterTime * 0.048, -uWaterTime * 0.03)) - 0.5) * 2.6;
           float tooth = smoothstep(0.22, 0.78, _wn(bUv * vec2(0.78, 2.4) + vec2(uWaterTime * 0.10, 0.0)));
           float openMask = smoothstep(1.4, 5.8, rawShore);

           float envLight = smoothstep(0.24, 0.72, _wfbm(wp * 0.025 + vec2(uWaterTime * 0.030, -uWaterTime * 0.018)));
           vec2 sUv = vec2(bUv.x * 0.11 + uWaterTime * 0.065, bUv.y * 0.50 + wWarp);
           float dash = smoothstep(0.24, 0.66, _wn(vec2(sUv.x * 0.84, floor(sUv.y * 0.74) * 1.9 + sUv.y * 0.25)));
           float stroke = smoothstep(0.60, 0.92, sin(sUv.y * 3.14159 + _wn(sUv * 1.3) * 2.3)) * dash;
           float lightAmt = clamp(stroke * envLight * tooth, 0.0, 1.0) * openMask;
           wCol = mix(wCol, uFoam, lightAmt * 0.28 * (1.0 - uWaterNight * 0.42));

           // 4. Delicate Offshore Lapping Ripples (keep shoreline rich sapphire blue!)
           float nFlow1 = _wn(wp * 0.38 + vec2(uWaterTime * 0.20, uWaterTime * 0.14));
           float lap = sin(animShore * 1.65 - uWaterTime * 1.75 + nFlow1 * 1.35);
           float lapBand = smoothstep(0.62, 0.94, lap)
                         * (1.0 - smoothstep(2.8, 12.0, animShore))
                         * smoothstep(2.4, 4.8, rawShore) * (0.45 + 0.55 * tooth);
           wCol = mix(wCol, uFoam, clamp(lapBand * 0.16, 0.0, 0.26) * (1.0 - uWaterNight * 0.48));

           diffuseColor.rgb = wCol;
         }`
      );
  };
  rawWaterMat.customProgramCacheKey = () => 'hallstatt-glacial-lake-v1';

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
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);
    groundUniforms.uCliffLight.value.copy(state.cliffLight);
    groundUniforms.uCliffDark.value.copy(state.cliffDark);
    groundUniforms.uPeakSnow.value.copy(state.snowTint);
    groundUniforms.uAutumnWeight.value = state.weights[2];
    groundUniforms.uWinterWeight.value = state.weights[3];

    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), nz = gNorm.getZ(i);
      const elev = Math.max(0, vy - LAKE_WATER_Y);

      const n1 = Math.sin(vx * 0.028 + vz * 0.022) * Math.cos(vz * 0.031 - vx * 0.018);
      const n2 = Math.sin(vx * 0.075 - vz * 0.062) * 0.28;
      const aspect = THREE.MathUtils.clamp((nx * 0.45 + nz * 0.55) * 0.40, -0.26, 0.26);
      const elevShade = THREE.MathUtils.clamp(1.0 - elev / 55.0, 0.15, 1.0);
      const t = THREE.MathUtils.clamp((0.46 + n1 * 0.24 + n2 * 0.14 + aspect) * (0.65 + 0.35 * elevShade), 0, 1);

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
