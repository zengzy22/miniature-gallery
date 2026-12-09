import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';

let activeDEM = null;
export const LAKE_WATER_Y = 2.2;

export function setDEMData(dem) {
  activeDEM = dem || null;
}

/**
 * Smooth 3D ground height for Hangzhou West Lake ("三面云山一面城", 1 unit = 6 real meters).
 * Clamps flat basin/lake floor cleanly at LAKE_WATER_Y while preserving all dramatic surrounding
 * mountains (宝石山, 葛岭, 孤山, 南屏山, 夕照山, 吴山)!
 */
export function getGroundHeight(x, z) {
  if (!activeDEM || !activeDEM.heights || !activeDEM.cols) return LAKE_WATER_Y + 0.15;
  const { minX, maxX, minZ, maxZ, cols, rows, heights, verticalScale = 1.15 } = activeDEM;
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

  // West Lake real water surface sits around ~7.5m ASL. Anything <= 9m sits smoothly just above LAKE_WATER_Y!
  const relM = Math.max(0, elevM - 7.5);
  return LAKE_WATER_Y + 0.16 + (relM / 6.0) * (verticalScale * 0.72);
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
  // 1-pass midpoint subdivision on long hillside triangles so roads hug 3D slopes cleanly
  const next = [];
  for (const [a, b, c] of tris) {
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
    if (Math.max(ab, bc, ca) > 6.5) {
      const mAB = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
      const mBC = [(b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5];
      const mCA = [(c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5];
      next.push([a, mAB, mCA], [mAB, b, mBC], [mCA, mBC, c], [mAB, mBC, mCA]);
    } else {
      next.push([a, b, c]);
    }
  }
  const outArr = new Float32Array(next.length * 9);
  let idx = 0;
  for (const [a, b, c] of next) {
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
      // skip
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

/**
 * Fast 2-pass Chamfer Euclidean Distance Transform (512x512, <8ms on CPU):
 *   R channel = distance into water from nearest shore / island / causeway (0..48 world units)
 *   G channel = distance onto land from nearest water edge (0..24 world units)
 * Guarantees pixel-accurate shallow-to-deep bathymetry & animated lapping shore waves
 * across ALL of West Lake — even in the middle of huge polygons!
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
      const isWater = (f & 8) !== 0 && (f & (2 | 4)) === 0;
      const idx = iz * N + ix;
      waterDist[idx] = isWater ? 9999 : 0;
      landDist[idx] = isWater ? 0 : 9999;
    }
  }

  const runChamfer = (arr) => {
    // Forward pass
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
    // Backward pass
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
    rgba[i * 4] = Math.min(255, Math.round((Math.min(48, waterDist[i]) / 48) * 255));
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
      for (let i = 0; i < pos.count; i++) pos.setY(i, LAKE_WATER_Y);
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
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };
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
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0);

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

export function buildWestLakeTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.dem);
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'WestLakeTerrainAndWater';

  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, 300, 260);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const f = spatialMask.getFlags(vx, vz);
    const isWater = (f & 8) !== 0 && (f & (2 | 4)) === 0;
    const h = getGroundHeight(vx, vz);
    // Gently carve lake bed below LAKE_WATER_Y so water shines crystal-clear with zero z-fighting!
    pos.setY(i, isWater ? LAKE_WATER_Y - 0.55 : h);
  }
  const nonIdxGround = groundGeo.toNonIndexed();
  groundGeo.dispose();
  nonIdxGround.computeVertexNormals();

  // Precompute exact 512x512 Signed Shore Distance Texture for pixel-accurate water & lakeside grass shading!
  const shoreDistTex = createShoreDistanceTexture(spatialMask, bnds);
  const shoreBoundsVec = new THREE.Vector4(bnds.minX, bnds.maxX - bnds.minX, bnds.minZ, bnds.maxZ - bnds.minZ);

  const vCount = nonIdxGround.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  nonIdxGround.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  // Rich Painterly Grass & Meadow Shadow-Color Variation Shader (chained BEFORE applySnowCoating!)
  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
  };
  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: true,
  });
  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMeadowPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvMeadowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGShoreTex;
         uniform vec4 uGShoreBounds;
         uniform float uGNight;
         varying vec3 vMeadowPos;
         float _mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         vec2 _mh2(vec2 p) {
           return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
         }
         float _mn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_mh(i), _mh(i + vec2(1.0, 0.0)), f.x),
                      mix(_mh(i + vec2(0.0, 1.0)), _mh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         // Returns vec3(cellSeed, edgeDist, cellSeed2) for soft low-contrast Voronoi meadow patches!
         vec3 _mVoronoi(vec2 p) {
           vec2 n = floor(p), f = fract(p);
           float md1 = 8.0, md2 = 8.0;
           vec2 bestCell = vec2(0.0);
           for (int j = -1; j <= 1; j++) {
             for (int i = -1; i <= 1; i++) {
               vec2 g = vec2(float(i), float(j));
               vec2 o = _mh2(n + g);
               vec2 r = g + o * 0.86 - f;
               float d = dot(r, r);
               if (d < md1) { md2 = md1; md1 = d; bestCell = n + g; }
               else if (d < md2) { md2 = d; }
             }
           }
           float edgeD = sqrt(md2) - sqrt(md1);
           return vec3(_mh(bestCell), edgeD, _mh(bestCell + vec2(19.3, 7.1)));
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 xz = vMeadowPos.xz;
           float elev = max(0.0, vMeadowPos.y - 2.2);

           // 1. DEM Elevation Hypsometric Color Banding (综合DEM高度分层配色: 湖畔嫩翠 -> 山麓浓绿 -> 山巅苍松微冷)
           float eLow  = smoothstep(0.0, 6.5, elev);
           float eHigh = smoothstep(7.0, 26.0, elev);
           vec3 demTint = mix(vec3(1.04, 1.05, 0.96), vec3(0.91, 0.97, 0.90), eLow);
           demTint = mix(demTint, vec3(0.84, 0.92, 0.93), eHigh);

           // 2. Subtle Soft-Edged Voronoi Patchwork (泰森多边形柔美低反差色块!)
           vec2 warp = vec2(_mn(xz * 0.035) - 0.5, _mn(xz * 0.035 + vec2(9.2, 4.7)) - 0.5) * 0.55;
           vec3 vor = _mVoronoi(xz * 0.046 + warp);
           // Keep cell-to-cell contrast gentle & refined (low-contrast editorial palette!)
           float cellTone = (vor.x - 0.5) * 0.14;        // subtle +-7% brightness shift
           float cellWarm = (vor.z - 0.5) * 0.08;        // subtle warm/cool green hue nudge
           float softEdge = smoothstep(0.0, 0.18, vor.y); // gently soften cell seams
           vec3 vorTint = vec3(1.0 + cellTone + cellWarm * 0.7, 1.0 + cellTone * 0.85, 1.0 + cellTone - cellWarm * 0.6);
           vorTint = mix(vec3(0.95, 0.97, 0.95), vorTint, 0.45 + 0.55 * softEdge);

           // 3. Soft Broad Dappled Meadow Shadow + Lush Lakeside Moss
           float nBroad = _mn(xz * 0.020);
           vec3 shadowMod = mix(vec3(0.89, 0.94, 0.93), vec3(1.07, 1.05, 0.95), smoothstep(0.22, 0.78, nBroad));
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 24.0;
           float shoreLush = 1.0 - smoothstep(0.0, 8.5, inlandD);
           shadowMod *= mix(vec3(1.0), vec3(0.88, 0.95, 0.91), shoreLush * 0.6);

           // 4. Vintage Analog Photo Film Grain (复古照片胶片细颗粒噪点感!)
           float g1 = _mh(floor(xz * 2.8)) - 0.5;
           float g2 = _mh(floor(xz * 6.4) + vec2(37.1, 11.7)) - 0.5;
           float filmGrain = (g1 * 0.58 + g2 * 0.42) * 0.095;
           vec3 grainTint = vec3(1.0 + filmGrain * 1.08, 1.0 + filmGrain * 1.0, 1.0 + filmGrain * 0.86);

           vec3 finalMod = demTint * vorTint * shadowMod * grainTint;
           diffuseColor.rgb *= mix(finalMod, vec3(1.0), uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'westlake-voronoi-dem-grain-v3';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'pavement', coverage: 0.92, threshold: 0.44 });
  const groundMesh = new THREE.Mesh(nonIdxGround, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Roads, Su Causeway, Bai Causeway, Yanggong Causeway & Lakeside Walkways (strictly matte!)
  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#6b727a', roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );
  const pathMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ddd3be', roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.9, threshold: 0.45 }
  );
  const roadGeo = drapePolygonList(gisData.roads, 0.14, bnds, 2);
  if (roadGeo) { const m = new THREE.Mesh(roadGeo, roadMat); m.receiveShadow = true; group.add(m); }
  const pathGeo = drapePolygonList(gisData.sidewalks, 0.07, bnds, 1);
  if (pathGeo) { const m = new THREE.Mesh(pathGeo, pathMat); m.receiveShadow = true; group.add(m); }

  // =========================================================================
  // ANIMATED PAINTERLY WEST LAKE WATER SHADER (西湖碧波: 岸边波动深浅渐变 + 多重水波纹理!)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#97d6ce') },
    uShallow: { value: new THREE.Color('#6dbac4') },
    uDeep: { value: new THREE.Color('#2c6b86') },
    uFoam: { value: new THREE.Color('#eef9fb') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };
  const waterGeo = buildWaterGeometry(gisData.waters, bnds);
  if (waterGeo) {
    const rawWaterMat = new THREE.MeshStandardMaterial({
      color: '#4c98ad', roughness: 0.28, metalness: 0.05, flatShading: false,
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
             float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 48.0;

             // 1. Animated breathing shoreline depth variation (岸边水深随波律动!)
             float wobble = sin(wp.x * 0.09 + uWaterTime * 1.05) * 0.75
                          + cos(wp.y * 0.085 - uWaterTime * 0.92) * 0.75
                          + (_wn(wp * 0.11 + vec2(uWaterTime * 0.16, -uWaterTime * 0.12)) - 0.5) * 1.8;
             float animShore = max(0.0, rawShore + wobble);

             // Smooth bathymetry transitioning to calm pure serene open lake center!
             float tMid  = smoothstep(0.0, 7.0, animShore);
             float tDeep = smoothstep(5.5, 24.0, animShore);
             vec3 wCol = mix(uShoreCol, uShallow, tMid);
             wCol = mix(wCol, uDeep, tDeep);

             // 2. Delicate fine ripples ONLY near the shore, fading completely to pure calm water in lake center!
             float shoreZone = 1.0 - smoothstep(2.0, 18.0, animShore);
             float nFlow1 = _wn(wp * 0.42 + vec2(uWaterTime * 0.24, uWaterTime * 0.15));
             float nFlow2 = _wn(wp * 0.75 + vec2(-uWaterTime * 0.18, uWaterTime * 0.26));
             float fineRip = sin(wp.x * 0.95 + wp.y * 0.65 + uWaterTime * 1.5 + nFlow1 * 2.2) * 0.5
                           + cos(wp.x * -0.75 + wp.y * 1.05 - uWaterTime * 1.2 + nFlow2 * 2.0) * 0.5;
             wCol += vec3(0.032, 0.044, 0.048) * smoothstep(0.35, 0.95, fineRip) * shoreZone * (1.0 - uWaterNight * 0.5);

             // 3. Keep the beloved concentric animated shore-lapping waves fading gracefully toward open water!
             float lap = sin(animShore * 1.85 - uWaterTime * 2.2 + nFlow1 * 1.6);
             float lapBand = smoothstep(0.55, 0.95, lap) * (1.0 - smoothstep(0.8, 12.0, animShore)) * smoothstep(0.0, 0.7, animShore);
             float edgeFoam = smoothstep(1.65, 0.0, animShore) * (0.45 + 0.38 * nFlow2);
             float foamAlpha = clamp(lapBand * 0.40 + edgeFoam * 0.52, 0.0, 0.72) * (1.0 - uWaterNight * 0.62);
             wCol = mix(wCol, uFoam, foamAlpha);

             diffuseColor.rgb = wCol;
           }`
        );
    };
    rawWaterMat.customProgramCacheKey = () => 'westlake-animated-water-v3';
    // Chain applyBoundaryFade AFTER water shader so boundary dissolve stays 100% intact!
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
  const cliffRock = new THREE.Color('#8e897e');

  function updateSeason(state) {
    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);

    // Rich topographic + multi-octave sunlit/shady grass vertex shading (rejects flat solid color!)
    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), ny = gNorm.getY(i), nz = gNorm.getZ(i);
      const n1 = Math.sin(vx * 0.018 + vz * 0.013) * Math.cos(vz * 0.021 - vx * 0.011);
      const n2 = Math.sin(vx * 0.055 - vz * 0.048) * 0.35;
      // Warm sunlit SE slopes vs cool deep emerald NW valley/hillside shadows
      const aspect = THREE.MathUtils.clamp((nx * 0.6 + nz * 0.55) * 0.55, -0.35, 0.35);
      const elevBoost = THREE.MathUtils.clamp((vy - LAKE_WATER_Y) / 30.0, 0, 0.32);
      const t = THREE.MathUtils.clamp(0.46 + n1 * 0.28 + n2 * 0.16 + aspect + elevBoost * 0.35, 0, 1);

      if (t < 0.52) tmpColor.copy(state.grassDark).lerp(state.grassMid, t / 0.52);
      else tmpColor.copy(state.grassMid).lerp(state.grassLight, (t - 0.52) / 0.48 * 0.55);

      // Expose weathered Jiangnan stone rock on steep hill cliffs (宝石山/葛岭/吴山)
      if (ny < 0.89) {
        const rockT = THREE.MathUtils.smoothstep(0.89 - ny, 0, 0.22);
        tmpColor.lerp(cliffRock, rockT * 0.52);
      }
      gColAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    gColAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed;
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
