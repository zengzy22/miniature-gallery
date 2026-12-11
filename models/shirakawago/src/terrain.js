import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
export const VALLEY_BASE_Y = 2.0;
const BASE_ELEV_M = 470.0;

export function setDEMData(gisData) {
  const elev = gisData?.meta?.elevation || gisData?.dem;
  const bnds = gisData?.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
  if (!elev) {
    activeDEM = null;
    return;
  }
  activeDEM = {
    minX: elev.minX ?? bnds.minX,
    maxX: elev.maxX ?? bnds.maxX,
    minZ: elev.minZ ?? bnds.minZ,
    maxZ: elev.maxZ ?? bnds.maxZ,
    cols: elev.cols,
    rows: elev.rows,
    heights: elev.grid || elev.heights,
    metersPerUnit: gisData?.meta?.metersPerUnit || 6.0,
  };
}

/**
 * Real 1:1 Shirakawa-go Shogawa River Valley 3D DEM height (AWS Terrarium z13: 469.2m..1064.6m).
 * Preserves the exact flat Ogimachi valley floor + Shiroyama Viewpoint bluff while softly
 * compressing extreme outer alpine ridges above ~38u toward a cozy ~62u crest so the valley
 * feels cradled and intimate without ever clipping the camera!
 */
function getRawGroundHeight(x, z) {
  if (!activeDEM || !activeDEM.heights || !activeDEM.cols) return VALLEY_BASE_Y + 3.0;
  const { minX, maxX, minZ, maxZ, cols, rows, heights, metersPerUnit } = activeDEM;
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
  const elevM = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;

  const rawUnits = (elevM - BASE_ELEV_M) / metersPerUnit;
  const knee = 36.0;
  let h;
  if (rawUnits <= knee) {
    h = Math.max(-1.8, rawUnits * 0.90);
  } else {
    const excess = rawUnits - knee;
    h = knee * 0.90 + 27.6 * Math.tanh(excess / 34.0);
  }
  return VALLEY_BASE_Y + h;
}

export function isNearLevelRoad(x, z, extraMargin = 1.45) {
  return activeRoadNetwork ? activeRoadNetwork.isNearRoad(x, z, extraMargin) : false;
}

export function getGroundHeight(x, z) {
  const raw = getRawGroundHeight(x, z);
  return activeRoadNetwork ? activeRoadNetwork.getSurfaceHeight(x, z, raw) : raw;
}

export function getGroundSlope(x, z) {
  const e = 1.6;
  const dx = (getGroundHeight(x + e, z) - getGroundHeight(x - e, z)) / (2 * e);
  const dz = (getGroundHeight(x, z + e) - getGroundHeight(x, z - e)) / (2 * e);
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

function subdivideAndDrape(rawGeo, yOffset, maxEdge = 5.0, passes = 1, heightFn = getGroundHeight) {
  const srcPos = rawGeo.attributes.position;
  let tris = [];
  for (let i = 0; i < srcPos.count; i += 3) {
    tris.push([
      [srcPos.getX(i), srcPos.getZ(i)],
      [srcPos.getX(i + 1), srcPos.getZ(i + 1)],
      [srcPos.getX(i + 2), srcPos.getZ(i + 2)],
    ]);
  }
  for (let p = 0; p < passes; p++) {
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
    for (const pt of [a, b, c]) {
      outArr[idx++] = pt[0];
      outArr[idx++] = heightFn(pt[0], pt[1]) + yOffset;
      outArr[idx++] = pt[1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outArr, 3));
  g.computeVertexNormals();
  return g;
}

function drapePolygonList(list, yOffset, bounds, smoothPasses = 1, skipPredicate = null) {
  const bucket = [];
  for (let idx = 0; idx < (list || []).length; idx++) {
    const p = list[idx];
    if (skipPredicate && skipPredicate(p, idx)) continue;
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrape(g, yOffset, 4.8, 2);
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

/**
 * 512x512 2-pass Chamfer Euclidean Distance Transform:
 *   R = distance into water from nearest bank (0..28 world units)
 *   G = distance onto land from nearest Sho River / pond edge (0..20 world units)
 *   B = village paddy mask (255 = clean valley floor away from roads/buildings/water)
 */
function createShoreAndPaddyTexture(spatialMask, bnds) {
  const N = 512;
  const wSpan = bnds.maxX - bnds.minX;
  const dSpan = bnds.maxZ - bnds.minZ;
  const cellW = wSpan / N;
  const cellD = dSpan / N;
  const diag = Math.hypot(cellW, cellD);

  const waterDist = new Float32Array(N * N);
  const landDist = new Float32Array(N * N);
  const paddyMask = new Uint8Array(N * N);

  for (let iz = 0; iz < N; iz++) {
    const wz = bnds.minZ + ((iz + 0.5) / N) * dSpan;
    for (let ix = 0; ix < N; ix++) {
      const wx = bnds.minX + ((ix + 0.5) / N) * wSpan;
      const f = spatialMask.getFlags(wx, wz);
      const isWater = (f & 8) !== 0;
      const idx = iz * N + ix;
      waterDist[idx] = isWater ? 9999 : 0;
      landDist[idx] = isWater ? 0 : 9999;

      // Terraced rectangular rice paddies on the flat Shogawa valley floor around Ogimachi!
      if ((f & (1 | 2 | 4 | 8 | 16)) === 0) {
        const h = getGroundHeight(wx, wz);
        const slope = getGroundSlope(wx, wz);
        const inValley = wx > -68 && wx < 66 && wz > -130 && wz < 118;
        if (inValley && h < 9.8 && slope < 0.145) {
          paddyMask[idx] = 255;
        }
      }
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

  // Soft 1-pass box blur on paddyMask so paddy edges feather cleanly into village lawns
  const paddyBlur = new Uint8Array(N * N);
  for (let z = 1; z < N - 1; z++) {
    for (let x = 1; x < N - 1; x++) {
      const i = z * N + x;
      const sum =
        paddyMask[i] * 2 +
        paddyMask[i - 1] + paddyMask[i + 1] +
        paddyMask[i - N] + paddyMask[i + N];
      paddyBlur[i] = Math.round(sum / 6);
    }
  }

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    rgba[i * 4] = Math.min(255, Math.round((Math.min(28, waterDist[i]) / 28) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(20, landDist[i]) / 20) * 255));
    rgba[i * 4 + 2] = paddyBlur[i];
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
 * Build sloped mountain-river water geometry for Sho River (庄川) + Wada koi ponds + village irrigation canals!
 * Subdivides polygons and drapes onto local DEM gradient (`getGroundHeight(x,z) - 0.16`) so the
 * rushing mountain river flows cleanly down the 33m valley drop with zero floating or z-fighting.
 */
function buildSlopedRiverAndCanalGeometry(waters, bounds) {
  const bucket = [];
  for (const w of waters || []) {
    const ring = smoothCurvedRing(w.outer, bounds, 1);
    const holes = (w.holes || []).map((h) => smoothCurvedRing(h, bounds, 1));
    const shape = gisPolyToShape(ring, holes, bounds, 0);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrape(g, -0.16, 4.5, 2);
      g.dispose();
      bucket.push(draped);
    } catch {
      // skip
    }
  }

  // Narrow Ogimachi village irrigation canals (用水路) weaving alongside main street, Wada House, and Myozenji!
  const canals = [
    [
      [15.0, -56.0], [16.2, -38.0], [18.5, -24.0], [19.4, -8.0],
      [18.8, 8.0], [16.8, 24.0], [13.2, 40.0], [8.6, 54.0],
    ],
    [
      [25.5, -28.0], [25.8, -12.0], [25.4, 4.0], [24.2, 20.0], [21.8, 36.0],
    ],
  ];
  for (const path of canals) {
    const halfW = 0.42;
    const verts = [];
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const segs = Math.max(2, Math.ceil(len / 3.0));
      const nx = (-(bz - az) / len) * halfW;
      const nz = ((bx - ax) / len) * halfW;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        const p0x = ax + (bx - ax) * t0, p0z = az + (bz - az) * t0;
        const p1x = ax + (bx - ax) * t1, p1z = az + (bz - az) * t1;
        const y0 = getGroundHeight(p0x, p0z) + 0.055;
        const y1 = getGroundHeight(p1x, p1z) + 0.055;
        const a = [p0x - nx, y0, p0z - nz];
        const b = [p0x + nx, y0, p0z + nz];
        const c = [p1x + nx, y1, p1z + nz];
        const d = [p1x - nx, y1, p1z - nz];
        verts.push(...a, ...c, ...b, ...a, ...d, ...c);
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    cg.computeVertexNormals();
    bucket.push(cg);
  }

  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

export function buildSpatialMask(gisData, clearZones = []) {
  const bnds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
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
    stampBuildingRect(cx, cz, halfW, halfL, pad = 0.5) {
      const ix0 = Math.max(0, Math.floor(cx - halfW - pad) - minX);
      const ix1 = Math.min(w - 1, Math.ceil(cx + halfW + pad) - minX);
      const iz0 = Math.max(0, Math.floor(cz - halfL - pad) - minZ);
      const iz1 = Math.min(h - 1, Math.ceil(cz + halfL + pad) - minZ);
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          grid[iz * w + ix] |= 1;
        }
      }
    },
  };
}

export function buildShirakawagoTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData);
  const bnds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'ShirakawagoTerrainAndWater';

  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, 380, 320);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const f = spatialMask.getFlags(vx, vz);
    const isWater = (f & 8) !== 0;
    const h = getRawGroundHeight(vx, vz);
    // Carve Sho River & pond beds cleanly below the draped water surface!
    pos.setY(i, isWater ? h - 0.85 : h);
  }

  // Civil-engineered horizontal Ogimachi streets & Shiroyama Viewpoint switchbacks + cut-and-fill grading!
  const isShoRiver = (x, z) => (spatialMask.getFlags(x, z) & 8) !== 0;
  const isDeaiBashiOrRiver = (x, z) =>
    (spatialMask.getFlags(x, z) & 8) !== 0 || (x > -37 && x < -17 && z > 30 && z < 35.5);
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight,
    bounds: bnds,
    waterLevel: -999,
    minFloorY: VALLEY_BASE_Y - 1.6,
    skipRoadPredicate: isShoRiver,
    skipSidewalkPredicate: isDeaiBashiOrRiver,
    roadLift: 0.16,
    sidewalkLift: 0.10,
  });
  activeRoadNetwork.gradeTerrainGeometry(groundGeo, (vx, _vy, vz) => (spatialMask.getFlags(vx, vz) & 8) !== 0);
  groundGeo.computeVertexNormals();
  const nonIdxGround = groundGeo;

  const shoreAndPaddyTex = createShoreAndPaddyTexture(spatialMask, bnds);
  const shoreBoundsVec = new THREE.Vector4(bnds.minX, bnds.maxX - bnds.minX, bnds.minZ, bnds.maxZ - bnds.minZ);

  const vCount = nonIdxGround.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  nonIdxGround.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  // Rich Alpine Valley Meadow + Cobblestone Riverbanks + Seasonal Patchwork Terraced Rice Paddies Shader!
  const groundUniforms = {
    uShoreTex: { value: shoreAndPaddyTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uSeasons: { value: new THREE.Vector4(1, 0, 0, 0) }, // spring, summer, autumn, winter
  };
  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.93, metalness: 0.0, flatShading: true,
  });
  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGTime = groundUniforms.uTime;
    shader.uniforms.uGSeasons = groundUniforms.uSeasons;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMeadowPos;\nvarying vec3 vMeadowNorm;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvMeadowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMeadowNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGShoreTex;
         uniform vec4 uGShoreBounds;
         uniform float uGNight;
         uniform float uGTime;
         uniform vec4 uGSeasons;
         varying vec3 vMeadowPos;
         varying vec3 vMeadowNorm;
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
           vec2 xz = vMeadowPos.xz;
           float elev = max(0.0, vMeadowPos.y - 2.0);
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           vec3 mapData = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).rgb;
           float inlandD = mapData.g * 20.0;
           float paddyZone = mapData.b;

           // 1. Hand-Painted Gouache Storybook Mountain Valley Meadow
           vec2 warp1 = vec2(_mfbm(xz * 0.048 + vec2(1.7, 9.2)), _mfbm(xz * 0.048 + vec2(8.3, 2.8))) - 0.5;
           float macroPatch = _mfbm(xz * 0.068 + warp1 * 1.8);
           float dryTooth = (_mn(xz * 1.45) * 0.6 + _mn(xz * 3.8 + vec2(4.2, 9.1)) * 0.4) - 0.5;

           float rawPatch = macroPatch * 0.72 + _mn(xz * 0.19) * 0.28 + dryTooth * 0.12;
           float bandLo = smoothstep(0.28, 0.48, rawPatch);
           float bandHi = smoothstep(0.54, 0.74, rawPatch);
           vec3 meadowTex = mix(vec3(0.88, 0.94, 0.91), vec3(0.99, 1.01, 0.95), bandLo);
           meadowTex = mix(meadowTex, vec3(1.07, 1.06, 0.94), bandHi);

           // 2. Layered Alpine Ridge Atmospheric Silhouettes
           float elevBand = elev + dryTooth * 1.5;
           float eLow  = smoothstep(6.0, 14.0, elevBand);
           float eMid  = smoothstep(18.0, 32.0, elevBand);
           float eHigh = smoothstep(38.0, 56.0, elevBand);
           vec3 demTint = mix(vec3(1.03, 1.02, 0.97), vec3(0.94, 0.98, 0.95), eLow);
           demTint = mix(demTint, vec3(0.87, 0.93, 0.96), eMid);
           demTint = mix(demTint, vec3(0.82, 0.90, 0.98), eHigh);

           // 3. Cobblestone Shogawa Riverbanks (0..5.2u smooth river-pebble & sand gradient!)
           float cobbleBand = pow(1.0 - smoothstep(0.0, 5.2, inlandD + dryTooth * 1.1), 1.4);
           float pebbleTex = _mn(xz * 2.6) * 0.5 + _mn(xz * 5.8 + vec2(3.1, 7.2)) * 0.5;
           vec3 riverPebbleCol = mix(vec3(0.68, 0.66, 0.61), vec3(0.83, 0.79, 0.72), pebbleTex);
           float shoreLush = 1.0 - smoothstep(2.0, 12.0, inlandD);
           vec3 shoreTint = mix(vec3(1.0), vec3(0.92, 0.97, 0.94), shoreLush * 0.28);

           // 4. Hand-drawn diagonal grass hatch strokes
           vec2 hatchUv = vec2(xz.x * 0.82 + xz.y * 0.57, -xz.x * 0.57 + xz.y * 0.82);
           vec2 hCell = floor(hatchUv * vec2(0.75, 0.24));
           vec2 hLoc  = fract(hatchUv * vec2(0.75, 0.24));
           float hRnd = _mh(hCell);
           float hCluster = smoothstep(0.55, 0.79, _mn(xz * 0.095 + vec2(3.1, 7.4)));
           float dashLine = smoothstep(0.14, 0.02, abs(hLoc.x - 0.5 - (hLoc.y - 0.5) * 0.25))
                          * smoothstep(0.08, 0.22, hLoc.y) * smoothstep(0.92, 0.72, hLoc.y)
                          * step(0.54, hRnd) * hCluster;
           vec3 hatchCol = mix(vec3(0.58, 0.78, 0.80), vec3(0.76, 0.88, 0.94), uGNight);

           vec3 finalMod = meadowTex * demTint * shoreTint;
           diffuseColor.rgb *= mix(finalMod, mix(vec3(0.85, 0.94, 1.08), finalMod, 0.55), uGNight * 0.55);
           diffuseColor.rgb = mix(diffuseColor.rgb, riverPebbleCol * mix(1.0, 0.52, uGNight), cobbleBand * 0.68 * (1.0 - uGSeasons.w * 0.65));
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * hatchCol, dashLine * 0.42 * (1.0 - paddyZone * 0.8));

           // 5. Iconic Shirakawa-go Patchwork Terraced Rice Paddies (水田 / 稻田) in Flat Valley Floor!
           float flatMask = smoothstep(0.93, 0.985, vMeadowNorm.y) * smoothstep(0.18, 0.72, paddyZone) * smoothstep(2.2, 5.2, inlandD);
           if (flatMask > 0.01) {
             // Slight 11-deg rotation aligned with Ogimachi village lanes
             vec2 pUv = vec2(xz.x * 0.981 + xz.y * 0.191, -xz.x * 0.191 + xz.y * 0.981);
             float colIdx = floor(pUv.x / 6.2);
             float stagger = fract(sin(colIdx * 91.7) * 43758.5) * 4.5;
             vec2 cellPos = vec2(pUv.x / 6.2, (pUv.y + stagger) / 9.2);
             vec2 cellId = floor(cellPos);
             vec2 cellF = fract(cellPos);
             float plotRnd = _mh(cellId);
             float plotRnd2 = _mh(cellId + vec2(17.3, 9.1));

             // Neat earthen bund ridges (畦 / 田埂) around each rectangular rice paddy
             float edgeX = min(cellF.x, 1.0 - cellF.x) * 6.2;
             float edgeZ = min(cellF.y, 1.0 - cellF.y) * 9.2;
             float bundMask = 1.0 - smoothstep(0.18, 0.54, min(edgeX, edgeZ));

             // Delicate planted rice-shoot rows inside each plot
             float rowWave = 0.5 + 0.5 * sin((plotRnd2 > 0.5 ? pUv.x : pUv.y) * 5.2 + plotRnd * 6.28);

             // Spring: shimmering pale-aqua flooded mirror paddies + tender rice shoots!
             float shimmer = 0.5 + 0.5 * sin(pUv.x * 0.8 + pUv.y * 0.6 + uGTime * 1.4 + plotRnd * 6.0);
             vec3 spFlood = mix(vec3(0.49, 0.74, 0.78), vec3(0.64, 0.85, 0.86), plotRnd * 0.65 + shimmer * 0.25);
             vec3 spShoot = mix(spFlood, vec3(0.48, 0.75, 0.44), rowWave * 0.24 + (plotRnd2 > 0.72 ? 0.35 : 0.0));

             // Summer: lush vibrant emerald & chartreuse patchwork rice paddies
             vec3 suGreen = mix(vec3(0.36, 0.68, 0.30), vec3(0.55, 0.80, 0.36), plotRnd);
             suGreen *= 0.92 + 0.14 * rowWave;

             // Autumn: warm golden harvest wheat-gold & amber rice paddies
             vec3 auGold = mix(vec3(0.76, 0.57, 0.24), vec3(0.91, 0.76, 0.35), plotRnd);
             auGold *= 0.92 + 0.14 * rowWave;

             // Winter: crisp snow-blanketed terraced paddies with subtle cool blue shadow contours
             vec3 wiSnow = mix(vec3(0.86, 0.91, 0.96), vec3(0.95, 0.98, 1.00), plotRnd * 0.5 + 0.35);

             vec3 paddyCol = spShoot * uGSeasons.x + suGreen * uGSeasons.y + auGold * uGSeasons.z + wiSnow * uGSeasons.w;
             vec3 bundCol = mix(vec3(0.48, 0.54, 0.35), vec3(0.56, 0.46, 0.30), uGSeasons.z);
             bundCol = mix(bundCol, vec3(0.76, 0.82, 0.89), uGSeasons.w * 0.85);
             paddyCol = mix(paddyCol, bundCol, bundMask * 0.72);
             paddyCol *= mix(1.0, 0.44, uGNight);

             diffuseColor.rgb = mix(diffuseColor.rgb, paddyCol, flatMask * 0.78);
           }
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'shirakawago-valley-paddy-v1';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'pavement', coverage: 0.93, threshold: 0.42 });
  const groundMesh = new THREE.Mesh(nonIdxGround, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Level 3D Ogimachi Main Street & Shiroyama Ascent Road + Hida Stone Retaining Walls!
  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: '#848078',
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    { pattern: 'road', coverage: 0.74, threshold: 0.44 }
  );
  const pathMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#e5dbc7', roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.88, threshold: 0.44 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#848076', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.65, threshold: 0.56 }
  );
  const { roadGeo, pathGeo, retainingGeo } = activeRoadNetwork.buildGeometries();
  if (roadGeo) { const m = new THREE.Mesh(roadGeo, roadMat); m.receiveShadow = true; group.add(m); }
  if (pathGeo) { const m = new THREE.Mesh(pathGeo, pathMat); m.receiveShadow = true; group.add(m); }
  if (retainingGeo) { const m = new THREE.Mesh(retainingGeo, retainingMat); m.castShadow = true; m.receiveShadow = true; group.add(m); }

  // =========================================================================
  // SHOGAWA MOUNTAIN RIVER WATER SHADER (庄川清溪 — turquoise glacial flow + rushing ripples!)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#bceae2') },
    uShallow: { value: new THREE.Color('#7fd2d8') },
    uDeep: { value: new THREE.Color('#54acc4') },
    uFoam: { value: new THREE.Color('#f9fffd') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreAndPaddyTex },
    uShoreBounds: { value: shoreBoundsVec },
  };
  const waterGeo = buildSlopedRiverAndCanalGeometry(gisData.waters, bnds);
  if (waterGeo) {
    const rawWaterMat = new THREE.MeshStandardMaterial({
      color: '#54acc4', roughness: 0.82, metalness: 0.0, flatShading: false,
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
           }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             vec2 wp = vWaterXZ;
             vec2 wuv = vec2((wp.x - uWShoreBounds.x) / uWShoreBounds.y, (wp.y - uWShoreBounds.z) / uWShoreBounds.w);
             float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 28.0;

             // Northward-rushing mountain stream flow along Sho River (-Z direction)
             float flowT = uWaterTime * 1.45;
             float n1 = _wn(vec2(wp.x * 0.45, wp.y * 0.24 + flowT));
             float n2 = _wn(vec2(wp.x * 0.92 - 2.1, wp.y * 0.48 + flowT * 1.35));
             float animShore = max(0.0, rawShore + (n1 - 0.5) * 1.8);

             float tMid = smoothstep(0.0, 5.2, animShore);
             float tDeep = smoothstep(3.5, 11.5, animShore);
             vec3 wCol = mix(uShoreCol, uShallow, tMid);
             wCol = mix(wCol, uDeep, tDeep);

             // Crisp flowing white-water rapid streaks & sunlit mountain stream ripples
             float streak = smoothstep(0.64, 0.92, sin(wp.x * 1.35 + n1 * 3.8) * 0.5 + 0.5) * smoothstep(0.42, 0.78, n2);
             float bankFoam = smoothstep(2.4, 0.0, rawShore + (n2 - 0.5) * 1.1) * smoothstep(0.25, 0.75, n1);
             float foamAmt = clamp(streak * 0.28 + bankFoam * 0.36, 0.0, 0.52) * (1.0 - uWaterNight * 0.45);
             wCol = mix(wCol, uFoam, foamAmt);

             diffuseColor.rgb = wCol;
           }`
        );
    };
    rawWaterMat.customProgramCacheKey = () => 'shirakawago-shogawa-river-v1';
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
  const alpineRock = new THREE.Color('#86837a');

  function updateSeason(state) {
    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);
    groundUniforms.uSeasons.value.set(
      state.weights[0], state.weights[1], state.weights[2], state.weights[3]
    );

    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), ny = gNorm.getY(i), nz = gNorm.getZ(i);
      const n1 = Math.sin(vx * 0.024 + vz * 0.017) * Math.cos(vz * 0.025 - vx * 0.014);
      const n2 = Math.sin(vx * 0.068 - vz * 0.056) * 0.32;
      const aspect = THREE.MathUtils.clamp((nx * 0.6 + nz * 0.55) * 0.55, -0.35, 0.35);
      const elevBoost = THREE.MathUtils.clamp((vy - VALLEY_BASE_Y) / 48.0, 0, 0.32);
      const t = THREE.MathUtils.clamp(0.46 + n1 * 0.28 + n2 * 0.16 + aspect + elevBoost * 0.30, 0, 1);

      if (t < 0.52) tmpColor.copy(state.grassDark).lerp(state.grassMid, t / 0.52);
      else tmpColor.copy(state.grassMid).lerp(state.grassLight, ((t - 0.52) / 0.48) * 0.55);

      // Expose weathered alpine granite on steeper valley cliffs
      if (ny < 0.84) {
        const rockT = THREE.MathUtils.smoothstep(0.84 - ny, 0, 0.26);
        tmpColor.lerp(alpineRock, rockT * 0.50);
      }
      gColAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    gColAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed * 1.4;
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
      groundUniforms.uTime.value = elapsed;
    },
  };
}
