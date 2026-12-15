import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeElev = null;
let activeRoadNetwork = null;
let activeBounds = { minX: -500, maxX: 500, minZ: -400, maxZ: 400 };
export const RIVER_WATER_Y = 2.2;
// Real Li River surface at Xingping sits around ~117.5m ASL
const RIVER_BASE_M = 117.5;

export function setDEMData(gisData) {
  activeBounds = gisData?.meta?.bounds || { minX: -500, maxX: 500, minZ: -400, maxZ: 400 };
  const el = gisData?.meta?.elevation || gisData?.dem || null;
  if (el && (el.grid || el.heights) && el.cols && el.rows) {
    activeElev = {
      cols: el.cols,
      rows: el.rows,
      heights: el.grid || el.heights,
      minX: el.minX ?? activeBounds.minX,
      maxX: el.maxX ?? activeBounds.maxX,
      minZ: el.minZ ?? activeBounds.minZ,
      maxZ: el.maxZ ?? activeBounds.maxZ,
      verticalScale: el.verticalScale ?? 1.15,
    };
  } else {
    activeElev = null;
  }
}

/**
 * Samples raw real-world elevation in meters from AWS Terrarium z13 DEM.
 */
export function getRawElevationMeters(x, z) {
  if (!activeElev) return RIVER_BASE_M + 2;
  const { minX, maxX, minZ, maxZ, cols, rows, heights } = activeElev;
  const u = THREE.MathUtils.clamp((x - minX) / Math.max(1e-5, maxX - minX), 0, 1);
  const v = THREE.MathUtils.clamp((z - minZ) / Math.max(1e-5, maxZ - minZ), 0, 1);
  const fx = u * (cols - 1);
  const fz = v * (rows - 1);
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(cols - 1, x0 + 1), z1 = Math.min(rows - 1, z0 + 1);
  const tx = fx - x0, tz = fz - z0;
  const h00 = heights[z0 * cols + x0];
  const h10 = heights[z0 * cols + x1];
  const h01 = heights[z1 * cols + x0];
  const h11 = heights[z1 * cols + x1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

/**
 * Smooth 3D ground height for Xingping Ancient Town & Guilin Karst Peak Forest (1u = 6m):
 *  - Flat riverbanks & alluvial ancient town peninsula stay cleanly buildable just above RIVER_WATER_Y.
 *  - Dramatic Guilin Karst tower peaks (220m..426m) rise boldly into sculpted limestone cones (~38..48u tall!).
 */
function getRawGroundHeight(x, z) {
  if (!activeElev) return RIVER_WATER_Y + 0.2;
  const elevM = getRawElevationMeters(x, z);
  const relM = Math.max(0, elevM - RIVER_BASE_M);
  // Gentle alluvial shelf (0..18m above river) transitions smoothly into dramatic Karst tower relief!
  const lowPart = Math.min(relM, 18.0) * (0.58 / 6.0);
  const karstPart = Math.max(0, relM - 18.0) * ((activeElev.verticalScale * 0.78) / 6.0);
  return RIVER_WATER_Y + 0.18 + lowPart + karstPart;
}

export function isNearLevelRoad(x, z, extraMargin = 1.45) {
  return activeRoadNetwork ? activeRoadNetwork.isNearRoad(x, z, extraMargin) : false;
}

export function getGroundHeight(x, z) {
  const raw = getRawGroundHeight(x, z);
  return activeRoadNetwork ? activeRoadNetwork.getSurfaceHeight(x, z, raw) : raw;
}

/**
 * Estimates local terrain slope (dy / horizontal dist) for placement validation.
 */
export function getGroundSlope(x, z, step = 1.6) {
  const hx0 = getGroundHeight(x - step, z);
  const hx1 = getGroundHeight(x + step, z);
  const hz0 = getGroundHeight(x, z - step);
  const hz1 = getGroundHeight(x, z + step);
  const dx = (hx1 - hx0) / (2 * step);
  const dz = (hz1 - hz0) / (2 * step);
  return Math.hypot(dx, dz);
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
    (Math.abs(p[0] - bounds.minX) < 0.65 ||
      Math.abs(p[0] - bounds.maxX) < 0.65 ||
      Math.abs(p[1] - bounds.minZ) < 0.65 ||
      Math.abs(p[1] - bounds.maxZ) < 0.65);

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

function subdivideAndDrape(rawGeo, yOffset) {
  const srcPos = rawGeo.attributes.position;
  let tris = [];
  for (let i = 0; i < srcPos.count; i += 3) {
    tris.push([
      [srcPos.getX(i), srcPos.getZ(i)],
      [srcPos.getX(i + 1), srcPos.getZ(i + 1)],
      [srcPos.getX(i + 2), srcPos.getZ(i + 2)],
    ]);
  }
  // 2-pass midpoint subdivision on long hillside segments so alleys & roads hug Karst slopes cleanly
  for (let pass = 0; pass < 2; pass++) {
    const next = [];
    const maxEdge = pass === 0 ? 7.5 : 4.2;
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
      outArr[idx++] = getGroundHeight(p[0], p[1]) + yOffset;
      outArr[idx++] = p[1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outArr, 3));
  g.computeVertexNormals();
  return g;
}

function drapePolygonList(list, yOffset, bounds, smoothPasses = 1) {
  const bucket = [];
  for (const p of list || []) {
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrape(g, yOffset);
      g.dispose();
      bucket.push(draped);
    } catch {
      // skip degenerate ring
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

/**
 * 512x512 Signed Chamfer Shore Distance Texture:
 *   R = distance into Li River from nearest riverbank/sandbar (0..32u)
 *   G = distance inland from nearest riverbank (0..22u)
 */
function createShoreDistanceTexture(spatialMask, bnds) {
  const N = 512;
  const wSpan = bnds.maxX - bnds.minX;
  const dSpan = bnds.maxZ - bnds.minZ;
  const cellW = wSpan / N;
  const cellD = dSpan / N;
  const diag = Math.hypot(cellW, cellD);

  const waterDist = new Float32Array(N * N);
  const landDist = new Float32Array(N * N);

  for (let iz = 0; iz < N; iz++) {
    const wz = bnds.minZ + ((iz + 0.5) / N) * dSpan;
    for (let ix = 0; ix < N; ix++) {
      const wx = bnds.minX + ((ix + 0.5) / N) * wSpan;
      const f = spatialMask.getFlags(wx, wz);
      const isWater = (f & 8) !== 0;
      const idx = iz * N + ix;
      waterDist[idx] = isWater ? 9999 : 0;
      landDist[idx] = isWater ? 0 : 9999;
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
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(22, landDist[i]) / 22) * 255));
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

function buildWaterGeometry(waters, bounds) {
  const bucket = [];
  for (const w of waters || []) {
    const ring = smoothCurvedRing(w.outer, bounds, 1);
    const holes = (w.holes || []).map((h) => smoothCurvedRing(h, bounds, 1));
    const shape = gisPolyToShape(ring, holes, bounds, 0);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setY(i, RIVER_WATER_Y);
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      g.computeVertexNormals();
      bucket.push(g);
    } catch {
      // skip
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

export function buildSpatialMask(gisData, clearZones = []) {
  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -400, maxZ: 400 };
  const minX = Math.floor(bnds.minX), maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ), maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1, h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

  const pointInRing = (px, pz, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1];
      const xj = ring[j][0], zj = ring[j][1];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
    }
    return inside;
  };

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
  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.35);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0.25);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0.15);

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
    stampBuildingFootprint(outer, pad = 0.4) {
      stampPoly(outer, [], 1, pad);
    },
  };
}

export function buildXingpingTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData);
  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -400, maxZ: 400 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'XingpingKarstTerrainAndLiRiver';

  // High-resolution 260x210 DEM mesh to sculpt crisp Guilin Karst tower peaks & riverbanks!
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, 380, 310);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const f = spatialMask.getFlags(vx, vz);
    const isWater = (f & 8) !== 0;
    const h = getRawGroundHeight(vx, vz);
    // Carve Li River channel below RIVER_WATER_Y so water shines crystal-clear with zero z-fighting!
    pos.setY(i, isWater ? RIVER_WATER_Y - 0.65 : h);
  }

  // Civil-engineered horizontal riverside roads & Karst hillside cut-and-fill grading!
  const isLiRiver = (x, z) => (spatialMask.getFlags(x, z) & 8) !== 0;
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight,
    bounds: bnds,
    waterLevel: RIVER_WATER_Y,
    minFloorY: RIVER_WATER_Y + 0.26,
    skipRoadPredicate: isLiRiver,
    skipSidewalkPredicate: isLiRiver,
    roadLift: 0.17,
    sidewalkLift: 0.10,
  });
  activeRoadNetwork.gradeTerrainGeometry(groundGeo, (vx, vy, vz) => vy < RIVER_WATER_Y - 0.15 || (spatialMask.getFlags(vx, vz) & 8) !== 0);
  groundGeo.computeVertexNormals();
  const nonIdxGround = groundGeo;

  const shoreDistTex = createShoreDistanceTexture(spatialMask, bnds);
  const shoreBoundsVec = new THREE.Vector4(bnds.minX, bnds.maxX - bnds.minX, bnds.minZ, bnds.maxZ - bnds.minZ);

  const vCount = nonIdxGround.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  nonIdxGround.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  // Custom Guilin Karst Peak + Pale Limestone Cliff Strata + Misty Watercolor Base + Pebble Sandbars!
  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
    uLimestone: { value: new THREE.Color('#cfc9bc') },
    uBankSand: { value: new THREE.Color('#e5d9bf') },
  };
  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: true,
  });
  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGLimestone = groundUniforms.uLimestone;
    shader.uniforms.uGBankSand = groundUniforms.uBankSand;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vKarstPos;\nvarying vec3 vKarstNormal;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vKarstPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vKarstNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGShoreTex;
         uniform vec4 uGShoreBounds;
         uniform float uGNight;
         uniform vec3 uGLimestone;
         uniform vec3 uGBankSand;
         varying vec3 vKarstPos;
         varying vec3 vKarstNormal;
         float _kh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _kn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_kh(i), _kh(i + vec2(1.0, 0.0)), f.x),
                      mix(_kh(i + vec2(0.0, 1.0)), _kh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _kfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 4; i++) {
             v += a * _kn(p);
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
           vec2 xz = vKarstPos.xz;
           float elev = max(0.0, vKarstPos.y - 2.2);
           vec3 worldN = normalize(vKarstNormal);

           // 1. Hand-Painted Gouache Subtropical Emerald Greenery Pools
           vec2 warp1 = vec2(_kfbm(xz * 0.048 + vec2(1.7, 9.2)), _kfbm(xz * 0.048 + vec2(8.3, 2.8))) - 0.5;
           float macroPatch = _kfbm(xz * 0.068 + warp1 * 1.8);
           float dryTooth = (_kn(xz * 1.45) * 0.6 + _kn(xz * 3.8 + vec2(4.2, 9.1)) * 0.4) - 0.5;
           float rawPatch = macroPatch + dryTooth * 0.14;
           float bandLo = smoothstep(0.30, 0.48, rawPatch);
           float bandHi = smoothstep(0.56, 0.74, rawPatch);
           vec3 jadeShade   = vec3(0.84, 0.94, 0.90);
           vec3 emeraldMid  = vec3(0.99, 1.01, 0.95);
           vec3 sunlitMoss  = vec3(1.07, 1.06, 0.93);
           vec3 meadowTex = mix(jadeShade, emeraldMid, bandLo);
           meadowTex = mix(meadowTex, sunlitMoss, bandHi);

           // 2. Poetic Eastern Misty Ink-Wash Elevation Layering (青绿山水层峦叠翠!)
           float eLow  = smoothstep(2.0, 8.0, elev + dryTooth * 1.6);
           float eMid  = smoothstep(12.0, 24.0, elev + dryTooth * 1.8);
           float eHigh = smoothstep(26.0, 42.0, elev + dryTooth * 1.8);
           vec3 demTint = mix(vec3(1.03, 1.02, 0.97), vec3(0.92, 0.98, 0.95), eLow);
           demTint = mix(demTint, vec3(0.84, 0.93, 0.96), eMid);
           demTint = mix(demTint, vec3(0.79, 0.89, 0.96), eHigh);

           // Soft misty watercolor valley base veil along peak foothills (3..12u)
           float valleyMist = exp(-pow((elev - 6.5) / 7.5, 2.0)) * (0.12 + 0.10 * _kfbm(xz * 0.032));

           // 3. Steep Guilin Karst Exposed Limestone Cliff Faces & Horizontal Strata!
           float steepness = 1.0 - clamp(worldN.y, 0.0, 1.0);
           float cliffMask = smoothstep(0.42, 0.74, steepness + dryTooth * 0.09) * smoothstep(2.5, 7.5, elev);
           // Horizontal bedded karst limestone strata + vertical water-dissolution streaks
           float strata = sin(vKarstPos.y * 2.15 + _kn(xz * 0.14) * 3.5) * 0.5 + 0.5;
           float fissure = smoothstep(0.35, 0.78, _kn(vec2(xz.x * 0.42 + xz.y * 0.35, vKarstPos.y * 0.18)));
           vec3 karstStone = uGLimestone * mix(vec3(0.88, 0.89, 0.91), vec3(1.07, 1.04, 0.98), strata * 0.65 + fissure * 0.35);

           // 4. Feathered Li River Pebble Sandbars & Riverbank Shoals (especially near 黄布倒影!)
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 22.0;
           float flatNearWater = (1.0 - smoothstep(0.0, 6.2, inlandD + dryTooth * 1.4)) * (1.0 - smoothstep(0.8, 3.2, elev));
           float pebbleVar = _kn(xz * 1.85) * 0.6 + _kn(xz * 4.5) * 0.4;
           vec3 pebbleCol = uGBankSand * mix(0.90, 1.08, pebbleVar);

           // 5. Delicate Hand-Drawn Diagonal Ink Hatching on slopes
           vec2 hatchUv = vec2(xz.x * 0.82 + xz.y * 0.57, -xz.x * 0.57 + xz.y * 0.82);
           vec2 hCell = floor(hatchUv * vec2(0.75, 0.24));
           vec2 hLoc  = fract(hatchUv * vec2(0.75, 0.24));
           float hRnd = _kh(hCell);
           float hCluster = smoothstep(0.55, 0.80, _kn(xz * 0.10 + vec2(3.1, 7.4)));
           float dashLine = smoothstep(0.14, 0.02, abs(hLoc.x - 0.5 - (hLoc.y - 0.5) * 0.25))
                          * smoothstep(0.08, 0.22, hLoc.y) * smoothstep(0.92, 0.72, hLoc.y)
                          * step(0.54, hRnd) * hCluster;
           vec3 hatchCol = mix(vec3(0.54, 0.76, 0.80), vec3(0.74, 0.86, 0.92), uGNight);

           vec3 finalMod = meadowTex * demTint;
           diffuseColor.rgb *= mix(finalMod, mix(vec3(0.84, 0.94, 1.08), finalMod, 0.55), uGNight * 0.55);
           // Blend warm river pebble shoals at flat water edges
           diffuseColor.rgb = mix(diffuseColor.rgb, pebbleCol * (1.0 - uGNight * 0.38), flatNearWater * 0.72);
           // Blend pale Guilin karst limestone rock faces on steep cliff walls!
           diffuseColor.rgb = mix(diffuseColor.rgb, karstStone * (1.0 - uGNight * 0.36), cliffMask * 0.88);
           // Subtle misty valley watercolor tint
           vec3 mistTint = mix(vec3(0.90, 0.96, 0.95), vec3(0.32, 0.48, 0.68), uGNight);
           diffuseColor.rgb = mix(diffuseColor.rgb, mistTint, valleyMist * 0.65);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * hatchCol, dashLine * 0.38 * (1.0 - cliffMask * 0.6));
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'xingping-karst-terrain-v1';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'pavement', coverage: 0.88, threshold: 0.44 });
  const groundMesh = new THREE.Mesh(nonIdxGround, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Level 3D Riverside Roads & Historic Xingping Flagstone Ancient Town Alleys + Bluestone Retaining Walls!
  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: '#8d9398',
      roughness: 0.93,
      metalness: 0.0,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    { pattern: 'road', coverage: 0.70, threshold: 0.46 }
  );
  const pathMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#dfd6c4', roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.86, threshold: 0.46 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#7a7f7c', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.62, threshold: 0.56 }
  );
  const { roadGeo, pathGeo, retainingGeo } = activeRoadNetwork.buildGeometries();
  if (roadGeo) { const m = new THREE.Mesh(roadGeo, roadMat); m.receiveShadow = true; group.add(m); }
  if (pathGeo) { const m = new THREE.Mesh(pathGeo, pathMat); m.receiveShadow = true; group.add(m); }
  if (retainingGeo) { const m = new THREE.Mesh(retainingGeo, retainingMat); m.castShadow = true; m.receiveShadow = true; group.add(m); }

  // =========================================================================
  // SERENE JADE-EMERALD LI RIVER WATER SHADER (漓江碧水 · 黄布倒影!)
  // Wide feathered celadon shoreline + gentle emerald river flow + dry-brush reflections!
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#bce8dc') },
    uShallow: { value: new THREE.Color('#7fd2c6') },
    uDeep: { value: new THREE.Color('#53aeb0') },
    uFoam: { value: new THREE.Color('#f7fffb') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };
  const waterGeo = buildWaterGeometry(gisData.waters, bnds);
  if (waterGeo) {
    const rawWaterMat = new THREE.MeshStandardMaterial({
      color: '#4ea8a8', roughness: 0.82, metalness: 0.0, flatShading: false,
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

             // 1. Wide Feathered Jade-Celadon Bathymetry (shallow sandbars -> deep emerald channel!)
             float dryGrain = (_wn(wp * 0.88) * 0.55 + _wn(wp * 2.4 + vec2(7.3, 3.1)) * 0.45) - 0.5;
             float wobble = sin(wp.x * 0.09 + uWaterTime * 0.78) * 0.48
                          + cos(wp.y * 0.085 - uWaterTime * 0.72) * 0.48
                          + (_wn(wp * 0.11 + vec2(uWaterTime * 0.10, -uWaterTime * 0.09)) - 0.5) * 1.4
                          + dryGrain * 1.8;
             float animShore = max(0.0, rawShore + wobble);

             float tDeep = smoothstep(4.5, 18.0, animShore);
             float shoalGlow = smoothstep(2.8, 7.2, animShore) * (1.0 - smoothstep(7.2, 14.0, animShore));
             vec3 wCol = mix(uShallow, uDeep, tDeep);
             wCol = mix(wCol, uShoreCol, shoalGlow * 0.30);

             // Golden-amber Yellow Cloth Shoal (黄布倒影!) submerged limestone glow near (-73, -48)
             float huangbuD = length(wp - vec2(-73.4, -48.2));
             float huangbuGlow = smoothstep(26.0, 4.0, huangbuD) * (1.0 - uWaterNight * 0.72);
             wCol = mix(wCol, vec3(0.82, 0.88, 0.72), huangbuGlow * 0.24);

             // Water-side deep sapphire-blue shoreline shadow (靠近岸边水侧的宝蓝色暗影 — 比水深一些的宝蓝色，绝非灰色或白边!)
             float coastVar = _wfbm(wp * 0.068) * 0.60 + _wn(wp * 0.19) * 0.40;
             float bankShadowW = mix(2.6, 5.8, smoothstep(0.15, 0.85, coastVar));
             float bankDist = max(0.0, rawShore + (_wn(wp * 0.28) - 0.5) * 0.40);
             float bankWaterShade = pow(1.0 - smoothstep(0.0, bankShadowW, bankDist), 1.15);
             vec3 sapphireShadow = mix(uDeep * vec3(0.22, 0.40, 0.94), vec3(0.006, 0.052, 0.36), 0.58);
             wCol = mix(wCol, sapphireShadow, bankWaterShade * 0.82 * (1.0 - uWaterNight * 0.28));

             // Soft flowing river current pigment wash
             float wash = _wfbm(wp * 0.028 + vec2(uWaterTime * 0.022, -uWaterTime * 0.014));
             wCol *= mix(0.95, 1.04, smoothstep(0.28, 0.72, wash + dryGrain * 0.12));

             // 2. Dry-Brush Flowing Li River Ripples
             vec2 bUv = vec2(wp.x * 0.92 + wp.y * 0.39, -wp.x * 0.39 + wp.y * 0.92);
             float wWarp = (_wfbm(bUv * 0.06 + vec2(uWaterTime * 0.06, -uWaterTime * 0.04)) - 0.5) * 2.6;
             float tooth = smoothstep(0.22, 0.78, _wn(bUv * vec2(0.78, 2.4) + vec2(uWaterTime * 0.12, 0.0)));
             float openMask = smoothstep(1.2, 5.4, rawShore);

             vec2 sUv1 = vec2(bUv.x * 0.11 + uWaterTime * 0.08, bUv.y * 0.50 + wWarp);
             float dash1 = smoothstep(0.24, 0.66, _wn(vec2(sUv1.x * 0.84, floor(sUv1.y * 0.74) * 1.9 + sUv1.y * 0.25)));
             float stroke1 = smoothstep(0.60, 0.92, sin(sUv1.y * 3.14159 + _wn(sUv1 * 1.3) * 2.3)) * dash1;

             float envLight = smoothstep(0.24, 0.70, _wfbm(wp * 0.025 + vec2(uWaterTime * 0.036, -uWaterTime * 0.020)));
             float lightAmt = clamp(stroke1 * envLight * tooth, 0.0, 1.0) * openMask;
             wCol = mix(wCol, uFoam, lightAmt * 0.30 * (1.0 - uWaterNight * 0.35));

             // 3. Delicate Offshore Lapping Ripples (keep shoreline strictly rich sapphire blue, zero white wash!)
             float nFlow1 = _wn(wp * 0.38 + vec2(uWaterTime * 0.22, uWaterTime * 0.15));
             float lap = sin(animShore * 1.65 - uWaterTime * 1.95 + nFlow1 * 1.5);
             float lapBand = smoothstep(0.60, 0.92, lap) * (1.0 - smoothstep(2.6, 11.5, animShore)) * smoothstep(2.2, 4.4, rawShore) * (0.45 + 0.55 * tooth);
             wCol = mix(wCol, uFoam, clamp(lapBand * 0.18, 0.0, 0.26) * (1.0 - uWaterNight * 0.45));

             diffuseColor.rgb = wCol;
           }`
        );
    };
    rawWaterMat.customProgramCacheKey = () => 'xingping-liriver-water-v1';
    const waterMat = applyBoundaryFade(rawWaterMat);
    const wMesh = new THREE.Mesh(waterGeo, waterMat);
    wMesh.receiveShadow = true;
    group.add(wMesh);
  }

  scene.add(group);

  const gPos = nonIdxGround.attributes.position;
  const gNorm = nonIdxGround.attributes.normal;
  const gColAttr = nonIdxGround.attributes.color;
  const tmpColor = new THREE.Color();

  function updateSeason(state) {
    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);
    groundUniforms.uLimestone.value.copy(state.limestoneRock);
    groundUniforms.uBankSand.value.copy(state.bankSand);

    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), ny = gNorm.getY(i), nz = gNorm.getZ(i);
      const n1 = Math.sin(vx * 0.022 + vz * 0.016) * Math.cos(vz * 0.024 - vx * 0.014);
      const n2 = Math.sin(vx * 0.062 - vz * 0.052) * 0.32;
      const aspect = THREE.MathUtils.clamp((nx * 0.6 + nz * 0.55) * 0.52, -0.34, 0.34);
      const elevBoost = THREE.MathUtils.clamp((vy - RIVER_WATER_Y) / 34.0, 0, 0.34);
      const t = THREE.MathUtils.clamp(0.46 + n1 * 0.26 + n2 * 0.15 + aspect + elevBoost * 0.32, 0, 1);

      if (t < 0.52) tmpColor.copy(state.grassDark).lerp(state.grassMid, t / 0.52);
      else tmpColor.copy(state.grassMid).lerp(state.grassLight, ((t - 0.52) / 0.48) * 0.58);

      // Base vertex rock tint reinforced by fragment karst limestone strata shader
      if (ny < 0.84) {
        const rockT = THREE.MathUtils.smoothstep(0.84 - ny, 0, 0.26);
        tmpColor.lerp(state.limestoneRock, rockT * 0.45);
      }
      gColAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    gColAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed * 1.45;
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
