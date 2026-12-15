import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
let activeWaterPolys = [];
let activeBounds = { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };
export const SEA_WATER_Y = 0.0;
export const WATER_THRESHOLD_M = 1506.0;

export function setDEMData(dem, bounds, waters = null) {
  activeDEM = dem || null;
  if (bounds) activeBounds = bounds;
  if (waters) activeWaterPolys = waters;
}

function bufferPolylineToRibbon(pts, halfW, cls) {
  if (!pts || pts.length < 2) return null;
  const left = [];
  const right = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    left.push([pts[i][0] + nx * halfW, pts[i][1] + nz * halfW]);
    right.push([pts[i][0] - nx * halfW, pts[i][1] - nz * halfW]);
  }
  const outer = [...left, ...right.reverse(), left[0]];
  return { outer, holes: [], cls };
}

/**
 * Raw bilinear interpolation of AWS Terrarium z13 elevation in real meters (1425.0m .. 3410.0m).
 */
export function sampleRawElevationM(x, z) {
  if (!activeDEM || !activeDEM.grid || !activeDEM.cols) return 1500;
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

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

function isInsideJinshaRiverPoly(x, z) {
  for (const w of activeWaterPolys) {
    if (w.outer && w.outer.length >= 3 && pointInRing(x, z, w.outer)) return true;
  }
  return false;
}

/**
 * Evaluates normalized distance from the center of the Giant Mushroom-Shaped Rock Platform
 * (天然蘑菇状巨石台地, centered at (-2.0, -3.0), semi-axes ~27u x 37u).
 * Returns rNorm < 1.0 when on the monolith crown, [1.0 .. 1.24] on the sheer limestone cliff wall.
 */
export function getMushroomRockNormDist(x, z) {
  const dx = x - (-2.0);
  const dz = z - (-3.0);
  const ang = 0.24;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const ux = dx * cos - dz * sin;
  const uz = dx * sin + dz * cos;
  const theta = Math.atan2(uz, ux);
  const lobe = 1.0 + 0.065 * Math.cos(theta * 3.0 - 0.5) + 0.035 * Math.sin(theta * 5.0 + 1.1);
  return Math.hypot(ux / 26.8, uz / 36.8) / lobe;
}

/**
 * Evaluates whether (x, z) lies inside the contoured Naxi agricultural terrace belt (千亩梯田)
 * surrounding the Baoshan Stone City monolith on the north, west, south, and riverward slopes.
 */
export function getTerraceMask(x, z) {
  const rRock = getMushroomRockNormDist(x, z);
  if (rRock < 1.24) return 0.0;
  const distCenter = Math.hypot((x - (-14.0)) * 0.85, (z - (-5.0)) * 0.72);
  if (distCenter > 142.0) return 0.0;
  const outerFade = 1.0 - THREE.MathUtils.smoothstep(distCenter, 84.0, 140.0);
  const innerFade = THREE.MathUtils.smoothstep(rRock, 1.24, 1.42);
  return innerFade * outerFade;
}

/**
 * Smooth rock crown elevation for Baoshan Stone City ("百户人家住一石"),
 * sloping gently from the SW spine (~34u) down toward the NE Jinsha River cliff (~27u).
 */
export function getMonolithCrownY(x, z) {
  const spineSlope = -x * 0.13 + z * 0.075;
  const rawCrown = 30.2 + spineSlope;
  // Softly stepped rock benches (smooth transition so groundGeo never kinks!)
  const crownStep = 1.55;
  const phase = rawCrown / crownStep;
  const stepped = (Math.floor(phase) + THREE.MathUtils.smoothstep(phase - Math.floor(phase), 0.72, 0.98)) * crownStep;
  return THREE.MathUtils.lerp(rawCrown, stepped, 0.45);
}

/**
 * 1:1 Baoshan Stone City & Jinsha River Grand Canyon terrain elevation:
 * - Jinsha River (金沙江) sits at SEA_WATER_Y = 0.0
 * - Smoothly contoured Naxi agricultural terraces (千亩梯田, stepH = 1.65u -> ZERO jagged zebra artifacts!)
 * - Iconic Mushroom-Shaped Monolithic Rock Platform with smooth terrain ramp under a continuous
 *   sculpted faceted 3D Limestone Cliff Overhang Skirt!
 */
function getRawGroundHeight(x, z) {
  const elevM = sampleRawElevationM(x, z);
  const inRiver = elevM <= WATER_THRESHOLD_M || isInsideJinshaRiverPoly(x, z);
  if (inRiver) {
    const subT = THREE.MathUtils.clamp((WATER_THRESHOLD_M - Math.min(elevM, WATER_THRESHOLD_M - 1.5)) / 18.0, 0.08, 1.0);
    return SEA_WATER_Y - 0.10 - subT * 1.25;
  }

  const relM = Math.max(0, elevM - WATER_THRESHOLD_M);
  let baseY = 0.25 + (relM / 6.0) * 0.70;
  if (baseY > 52.0) {
    baseY = 52.0 + 26.0 * Math.tanh((baseY - 52.0) / 48.0);
  }

  // 1. Gently sculpted Naxi Agricultural Terraces (千亩梯田) — clean 1.65u wide steps (no sawtooth noise!)
  const tMask = getTerraceMask(x, z);
  if (tMask > 0.01 && baseY > 2.4 && baseY < 46.0) {
    const stepH = 1.65;
    const f = baseY / stepH;
    const idx = Math.floor(f);
    const frac = f - idx;
    const steppedFrac = THREE.MathUtils.smoothstep(frac, 0.68, 0.96);
    const terracedY = (idx + steppedFrac * 0.92 + frac * 0.08) * stepH;
    baseY = THREE.MathUtils.lerp(baseY, terracedY, tMask * 0.68);
  }

  // 2. Giant Mushroom-Shaped Rock Monolith (天然蘑菇状巨石台地) at (-2, -3)
  const rRock = getMushroomRockNormDist(x, z);
  if (rRock < 1.14) {
    const crownY = Math.max(baseY + 6.4, getMonolithCrownY(x, z));
    if (rRock <= 0.94) {
      return SEA_WATER_Y + crownY;
    }
    // Tight inner drop tucked cleanly BEHIND our sculpted 3D faceted limestone overhang cliff mesh!
    const cliffT = THREE.MathUtils.smoothstep(rRock, 0.94, 1.14);
    return SEA_WATER_Y + THREE.MathUtils.lerp(crownY, baseY, cliffT);
  }

  return SEA_WATER_Y + baseY;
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
  return getRawGroundHeight(x, z) <= SEA_WATER_Y - 0.02;
}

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
      waterDist[idx] = isWater ? 1e5 : 0;
      landDist[idx] = isWater ? 0 : 1e5;
    }
  }

  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const idx = iz * N + ix;
      const h0 = heightGrid[idx];
      const w0 = isWaterGrid[idx];
      if (ix + 1 < N && isWaterGrid[idx + 1] !== w0) {
        const h1 = heightGrid[idx + 1];
        const frac = THREE.MathUtils.clamp(Math.abs(h0 - SEA_WATER_Y) / Math.max(1e-5, Math.abs(h1 - h0)), 0, 1);
        const d0 = frac * cellW, d1 = (1 - frac) * cellW;
        if (w0) { waterDist[idx] = Math.min(waterDist[idx], d0); landDist[idx + 1] = Math.min(landDist[idx + 1], d1); }
        else { landDist[idx] = Math.min(landDist[idx], d0); waterDist[idx + 1] = Math.min(waterDist[idx + 1], d1); }
      }
      if (iz + 1 < N && isWaterGrid[idx + N] !== w0) {
        const h1 = heightGrid[idx + N];
        const frac = THREE.MathUtils.clamp(Math.abs(h0 - SEA_WATER_Y) / Math.max(1e-5, Math.abs(h1 - h0)), 0, 1);
        const d0 = frac * cellD, d1 = (1 - frac) * cellD;
        if (w0) { waterDist[idx] = Math.min(waterDist[idx], d0); landDist[idx + N] = Math.min(landDist[idx + N], d1); }
        else { landDist[idx] = Math.min(landDist[idx], d0); waterDist[idx + N] = Math.min(waterDist[idx + N], d1); }
      }
    }
  }

  const runChamfer = (arr) => {
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const idx = iz * N + ix;
        let d = arr[idx];
        if (ix > 0) d = Math.min(d, arr[idx - 1] + cellW);
        if (iz > 0) d = Math.min(d, arr[idx - N] + cellD);
        if (ix > 0 && iz > 0) d = Math.min(d, arr[idx - N - 1] + diag);
        if (ix < N - 1 && iz > 0) d = Math.min(d, arr[idx - N + 1] + diag);
        arr[idx] = d;
      }
    }
    for (let iz = N - 1; iz >= 0; iz--) {
      for (let ix = N - 1; ix >= 0; ix--) {
        const idx = iz * N + ix;
        let d = arr[idx];
        if (ix < N - 1) d = Math.min(d, arr[idx + 1] + cellW);
        if (iz < N - 1) d = Math.min(d, arr[idx + N] + cellD);
        if (ix < N - 1 && iz < N - 1) d = Math.min(d, arr[idx + N + 1] + diag);
        if (ix > 0 && iz < N - 1) d = Math.min(d, arr[idx + N - 1] + diag);
        arr[idx] = d;
      }
    }
  };
  runChamfer(waterDist);
  runChamfer(landDist);

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    rgba[i * 4] = Math.min(255, Math.round((waterDist[i] / 36.0) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((landDist[i] / 24.0) * 255));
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

function applyStoneSlabRoadShader(material, cacheKey) {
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
           float macro = _rn(rxz * 0.18) * 0.65 + _rn(rxz * 0.48) * 0.35;
           float flagstone = (_rh(floor(rxz * 2.8)) - 0.5) * 0.10;
           float modVal = mix(0.89, 1.09, macro) + flagstone;
           diffuseColor.rgb *= vec3(modVal * 1.01, modVal, modVal * 0.98);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Synthesizes Baoshan Stone City's authentic "三横五纵" stone-flagstone alley network
 * on the Mushroom Monolith + South/North Gate approaches + Jinsha River Ferry Trail +
 * Terrace Hamlet paths directly into gisData BEFORE prepareLevelRoadNetwork!
 */
function augmentBaoshanRoadNetwork(gisData) {
  if (gisData._baoshanRoadsAugmented) return;
  gisData._baoshanRoadsAugmented = true;
  if (!gisData.roads) gisData.roads = [];
  if (!gisData.sidewalks) gisData.sidewalks = [];

  // Helper converting local monolith coordinates (u, v) to world (x, z)
  const ang = 0.24;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const monoToWorld = (u, v) => [-2.0 + u * cos + v * sin, -3.0 - u * sin + v * cos];

  const stoneAlleys = [
    // 3 Vertical Spine Alleys (纵巷) running N-S across the Mushroom Monolith from North Gate to South Gate
    [monoToWorld(-1.2, -31.5), monoToWorld(-1.2, -16.0), monoToWorld(-1.2, 0.0), monoToWorld(-1.2, 16.0), monoToWorld(-1.2, 29.5)],
    [monoToWorld(-11.5, -24.0), monoToWorld(-11.5, -10.0), monoToWorld(-11.5, 4.0), monoToWorld(-11.5, 18.0)],
    [monoToWorld(9.5, -23.0), monoToWorld(9.5, -8.0), monoToWorld(9.5, 6.0), monoToWorld(9.5, 20.0)],
    // 4 Horizontal Contour Alleys (横巷) stepping down toward the Jinsha River cliff
    [monoToWorld(-16.5, -18.5), monoToWorld(-11.5, -18.5), monoToWorld(-1.2, -18.5), monoToWorld(9.5, -18.5), monoToWorld(16.0, -18.5)],
    [monoToWorld(-19.5, -6.0), monoToWorld(-11.5, -6.0), monoToWorld(-1.2, -6.0), monoToWorld(9.5, -6.0), monoToWorld(18.5, -6.0)],
    [monoToWorld(-19.5, 6.5), monoToWorld(-11.5, 6.5), monoToWorld(-1.2, 6.5), monoToWorld(9.5, 6.5), monoToWorld(18.5, 6.5)],
    [monoToWorld(-15.5, 19.0), monoToWorld(-11.5, 19.0), monoToWorld(-1.2, 19.0), monoToWorld(9.5, 19.0), monoToWorld(14.5, 19.0)],
    // External Approach: South Gate -> Real OSM Mountain Road (-14, 39) -> West Terraces
    [[-3.0, 38.0], [-11.5, 42.0], [-26.0, 48.0], [-46.0, 46.0], [-68.0, 52.0]],
    // External Approach: North Gate (Taiziguan) -> Wumancan Hamlet (13.5, -35.1) -> North Canyon Trail
    [[-6.0, -45.0], [4.0, -44.0], [15.0, -37.0], [28.0, -34.0]],
    // Scenic Stone Trail descending East Terraces to Kublai Khan Jinsha Ferry Pier (102, -12)
    [[34.0, 12.0], [50.0, 6.0], [66.0, -2.0], [82.0, -8.0], [96.0, -11.0]],
    // Western Terrace Loop past Muniuke (-90, -73) & Terrace Viewpoint (-46, -24)
    [[-46.0, 46.0], [-52.0, 20.0], [-54.0, -8.0], [-50.0, -34.0], [-68.0, -56.0], [-88.0, -72.0]],
  ];

  for (const pts of stoneAlleys) {
    const poly = bufferPolylineToRibbon(pts, 0.56, 'footway');
    if (poly) gisData.sidewalks.push(poly);
  }
}

/**
 * Builds a single continuous sculpted 3D Faceted Limestone Mushroom-Monolith Overhang Cliff Mesh
 * (ZERO separate cylinder barrels!) with natural undercut neck, horizontal travertine bedding
 * strata, and weathered grey-cream Yunnan karst rock coloring!
 */
function buildMushroomCliffSkirtAndAqueduct(parentGroup) {
  const segsU = 96;
  const segsV = 6;
  const positions = [];
  const colors = [];
  const indices = [];

  const ang = 0.24;
  const cos = Math.cos(ang), sin = Math.sin(ang);

  const colLip = new THREE.Color('#7f786d');
  const colOverhang = new THREE.Color('#6b655c');
  const colUndercut = new THREE.Color('#4d4942');
  const colTalus = new THREE.Color('#666258');
  const tmpC = new THREE.Color();

  for (let iu = 0; iu <= segsU; iu++) {
    const t = (iu / segsU) * Math.PI * 2;
    const lobe = 1.0 + 0.065 * Math.cos(t * 3.0 - 0.5) + 0.035 * Math.sin(t * 5.0 + 1.1);
    const crag = 1.0 + Math.sin(t * 17.0) * 0.022 + Math.cos(t * 29.0 + 0.8) * 0.014;
    const baseUx = Math.cos(t) * 26.8 * lobe;
    const baseUz = Math.sin(t) * 36.8 * lobe;

    const toW = (scale) => [
      -2.0 + baseUx * scale * cos + baseUz * scale * sin,
      -3.0 - baseUx * scale * sin + baseUz * scale * cos,
    ];

    const [topX, topZ] = toW(0.92);
    const [botX, botZ] = toW(1.28);
    const topY = getRawGroundHeight(topX, topZ);
    const botY = getRawGroundHeight(botX, botZ);

    // Sculpted mushroom rock overhang wrapping cleanly OUTSIDE the terrain drop (ZERO grey pillow skirt!)
    const profile = [
      { s: 0.92, yT: 0.00, col: colLip },
      { s: 1.06 * crag, yT: 0.14, col: colOverhang },
      { s: 1.08 * crag, yT: 0.34, col: colOverhang },
      { s: 1.02 * crag, yT: 0.58, col: colUndercut }, // sculpted mushroom-neck undercut shadow!
      { s: 1.18 * crag, yT: 0.82, col: colTalus },
      { s: 1.26, yT: 1.00, col: colTalus },
      { s: 1.31, yT: 1.18, col: colUndercut },
    ];

    for (let iv = 0; iv <= segsV; iv++) {
      const p = profile[iv];
      const [wx, wz] = toW(p.s);
      const wy = THREE.MathUtils.lerp(topY + 0.14, botY - 1.6, p.yT);
      positions.push(wx, wy, wz);
      const shade = 0.92 + 0.14 * Math.sin(t * 9.0 + iv * 1.4);
      tmpC.copy(p.col).multiplyScalar(shade);
      colors.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }

  const stride = segsV + 1;
  for (let iu = 0; iu < segsU; iu++) {
    for (let iv = 0; iv < segsV; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = (iu + 1) * stride + (iv + 1);
      const d = iu * stride + (iv + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const cliffGeo = new THREE.BufferGeometry();
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  cliffGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  cliffGeo.setIndex(indices);
  cliffGeo.computeVertexNormals();

  const rockMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.52, threshold: 0.58 }
  );

  const skirtMesh = new THREE.Mesh(cliffGeo, rockMat);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  parentGroup.add(skirtMesh);

  // 2. Baoshan Stone-Lined Irrigation Aqueduct (宝山河引水渠) winding gently around the western terrace rim
  const canalPts = [
    [-92, 48], [-68, 34], [-48, 16], [-42, -10], [-38, -36], [-18, -54], [14, -56], [42, -46],
  ].map(([x, z]) => new THREE.Vector3(x, getGroundHeight(x, z) + 0.18, z));
  const canalCurve = new THREE.CatmullRomCurve3(canalPts);
  const canalGeo = new THREE.TubeGeometry(canalCurve, 56, 0.36, 6, false);
  const canalMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#45a69c', roughness: 0.34, metalness: 0.04 })
  );
  const canalMesh = new THREE.Mesh(canalGeo, canalMat);
  parentGroup.add(canalMesh);
}

export function buildSpatialMask(gisData, clearZones = []) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds, gisData.waters);
  augmentBaoshanRoadNetwork(gisData);

  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };
  const minX = Math.floor(bnds.minX), maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ), maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1, h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

  for (let iz = 0; iz < h; iz++) {
    const pz = minZ + iz + 0.5;
    for (let ix = 0; ix < w; ix++) {
      const px = minX + ix + 0.5;
      if (getRawGroundHeight(px, pz) <= SEA_WATER_Y + 0.05) {
        grid[iz * w + ix] |= 8;
      }
      if (getMushroomRockNormDist(px, pz) < 1.24) {
        grid[iz * w + ix] |= 16;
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
 * Builds the 1:1 Baoshan Stone City Mushroom Rock Monolith, Lush Contoured Naxi Agricultural Terraces,
 * "三横五纵" Stone Alleys + Cliffside Mountain Roads, and Emerald Jinsha River Grand Canyon!
 */
export function buildBaoshanTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds, gisData.waters);
  augmentBaoshanRoadNetwork(gisData);

  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'BaoshanStoneCityTerrainAndWater';

  const columns = 420, rows = 360;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    pos.setY(i, getRawGroundHeight(vx, vz));
  }

  // Keep ALL monolith crown "三横五纵" stone alleys (rRock < 0.94) AND external mountain roads!
  // Only skip the sheer vertical limestone drop (0.94..1.25) and Jinsha River!
  const isCliffDropOrRiver = (x, z) => {
    if (getRawGroundHeight(x, z) < SEA_WATER_Y + 0.35) return true;
    const rRock = getMushroomRockNormDist(x, z);
    return rRock >= 0.94 && rRock <= 1.25;
  };
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight,
    bounds: bnds,
    waterLevel: SEA_WATER_Y,
    minFloorY: SEA_WATER_Y + 0.45,
    skipRoadPredicate: isCliffDropOrRiver,
    skipSidewalkPredicate: isCliffDropOrRiver,
    roadLift: 0.18,
    sidewalkLift: 0.12,
  });
  activeRoadNetwork.gradeTerrainGeometry(
    groundGeo,
    (vx, vy, vz) => vy < SEA_WATER_Y - 0.05 || (getMushroomRockNormDist(vx, vz) > 0.90 && getMushroomRockNormDist(vx, vz) < 1.28)
  );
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
    uAutumn: { value: 0 },
    uCliffDark: { value: new THREE.Color('#545049') },
    uCliffMid: { value: new THREE.Color('#7c756b') },
    uSnowTint: { value: new THREE.Color('#f5fbff') },
  };

  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: false,
  });

  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGWinter = groundUniforms.uWinter;
    shader.uniforms.uGAutumn = groundUniforms.uAutumn;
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
         uniform float uGAutumn;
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

           // 1. Lush Yunnan Jinsha Canyon organic foliage modulation
           vec2 warp = vec2(_lfbm(xz * 0.045 + vec2(2.1, 7.4)), _lfbm(xz * 0.045 + vec2(9.2, 3.1))) - 0.5;
           float macroPatch = _lfbm(xz * 0.07 + warp * 1.4);
           diffuseColor.rgb *= mix(0.88, 1.12, smoothstep(0.22, 0.78, macroPatch));

           // 2. Painterly Contoured Naxi Agricultural Terraces (千亩梯田: vibrant jade-emerald crops in spring/summer, warm golden rice in autumn!)
           vec2 rel = xz - vec2(-2.0, -3.0);
           float cA = 0.9713, sA = 0.2377;
           vec2 rotRel = vec2(rel.x * cA - rel.y * sA, rel.x * sA + rel.y * cA);
           float distRock = length(rotRel / vec2(26.8, 36.8));
           float inTerraceBelt = smoothstep(1.06, 1.24, distRock) * (1.0 - smoothstep(3.4, 5.2, distRock)) * (1.0 - smoothstep(0.38, 0.58, steepness));

           float tierIdx = floor(elev / 1.65);
           float stepPhase = fract(elev / 1.65);
           float tierVar = _lh(vec2(tierIdx, floor((xz.x + xz.y) * 0.035)));
           // Soft dry-stone bund edge along each 1.65u contour step
           float terraceRiser = smoothstep(0.76, 0.94, stepPhase) * inTerraceBelt;

           // Spring/summer: varied emerald-jade & young-rice chartreuse terraces; Autumn: golden wheat & harvest ochre
           vec3 springTerrace = mix(vec3(0.42, 0.62, 0.34), vec3(0.60, 0.74, 0.42), tierVar);
           vec3 autumnTerrace = mix(vec3(0.74, 0.58, 0.28), vec3(0.86, 0.70, 0.36), tierVar);
           vec3 terraceCropCol = mix(springTerrace, autumnTerrace, uGAutumn);
           diffuseColor.rgb = mix(diffuseColor.rgb, terraceCropCol, inTerraceBelt * (1.0 - terraceRiser) * 0.76 * (1.0 - uGWinter * 0.85));

           vec3 stoneBundCol = mix(uGCliffDark * 0.94, uGCliffMid * 1.06, _ln(xz * 0.40));
           diffuseColor.rgb = mix(diffuseColor.rgb, stoneBundCol, terraceRiser * 0.62 * (1.0 - uGWinter * 0.45));

           // 3. Giant Mushroom-Shaped Monolith Limestone Crown & Sheer Canyon Cliffs
           float onMonolith = 1.0 - smoothstep(0.88, 1.05, distRock);
           float cliffMask = smoothstep(0.24, 0.50, steepness) * 0.92 + onMonolith * 0.86;
           cliffMask = clamp(cliffMask, 0.0, 1.0);

           float strata = 0.5 + 0.5 * sin(elev * 2.1 + _lfbm(xz * 0.08) * 2.8);
           vec3 warmLimestone = mix(uGCliffDark * 0.88, vec3(0.66, 0.62, 0.56), strata);
           // Slightly lighter worn grey flagstone bedrock on top of the village monolith
           warmLimestone = mix(warmLimestone, vec3(0.68, 0.65, 0.60), onMonolith * 0.55);
           diffuseColor.rgb = mix(diffuseColor.rgb, warmLimestone, cliffMask * (1.0 - uGWinter * 0.28));

           // 4. Jinsha River canyon rocky bank rim
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 24.0;
           float rockyShore = 1.0 - smoothstep(0.4, 3.2, inlandD);
           diffuseColor.rgb = mix(diffuseColor.rgb, uGCliffDark * 0.84, rockyShore * 0.72);

           // 5. Tactile paper / limestone grain
           float g1 = _lh(floor(xz * 1.8)) - 0.5;
           float g2 = _lh(floor(xz * 4.4) + vec2(29.3, 14.1)) - 0.5;
           float grain = (g1 * 0.55 + g2 * 0.45) * 0.075;
           diffuseColor.rgb *= mix(1.0 + grain, 1.0, uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'baoshan-stone-city-terrain-v2';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.78, threshold: 0.52 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // Build Continuous Sculpted Mushroom Monolith Limestone Overhang Skirt & Aqueduct
  buildMushroomCliffSkirtAndAqueduct(group);

  // Level 3D Cliffside Roads, Naxi Flagstone "三横五纵" Alleys & Stone Retaining Walls
  const roadMat = applySnowCoating(
    applyStoneSlabRoadShader(
      new THREE.MeshStandardMaterial({
        color: '#827c73',
        roughness: 0.92,
        metalness: 0.0,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      'baoshan-road-stone-v2'
    ),
    { pattern: 'road', coverage: 0.68, threshold: 0.48 }
  );
  const pathMat = applySnowCoating(
    applyStoneSlabRoadShader(
      new THREE.MeshStandardMaterial({ color: '#c4bcb0', roughness: 0.94, metalness: 0.0, flatShading: false }),
      'baoshan-path-flagstone-v2'
    ),
    { pattern: 'pavement', coverage: 0.76, threshold: 0.50 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#6b655c', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.60, threshold: 0.58 }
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
  // JINSHA RIVER GRAND CANYON EMERALD-JADE WATER SHADER (SEA_WATER_Y = 0.0)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#8cd9cc') },
    uShallow: { value: new THREE.Color('#3ca89b') },
    uDeep: { value: new THREE.Color('#1f7572') },
    uFoam: { value: new THREE.Color('#f2fbf9') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };

  const seaGeo = new THREE.PlaneGeometry(mapW, mapD, 96, 84);
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(centerX, SEA_WATER_Y, centerZ);

  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#349288',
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
           float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 36.0;

           float wobble = sin(wp.x * 0.08 + uWaterTime * 0.85) * 0.45
                        + cos(wp.y * 0.075 - uWaterTime * 0.72) * 0.45;
           float animShore = max(0.0, rawShore + wobble);

           float tMid = smoothstep(0.0, 7.5, animShore);
           float tDeep = smoothstep(5.0, 22.0, animShore);
           vec3 wCol = mix(uShoreCol, uShallow, tMid);
           wCol = mix(wCol, uDeep, tDeep);

           float flow = _wfbm(vec2(wp.x * 0.08, wp.y * 0.03 - uWaterTime * 0.08));
           wCol *= mix(0.92, 1.08, smoothstep(0.24, 0.78, flow));

           float contactShadow = (1.0 - smoothstep(0.0, 2.6, rawShore)) * 0.65;
           wCol *= mix(vec3(1.0), vec3(0.32, 0.44, 0.46), contactShadow * (0.85 - uWaterNight * 0.35));

           diffuseColor.rgb = wCol;
         }`
      );
  };
  rawWaterMat.customProgramCacheKey = () => 'baoshan-jinsha-river-v2';
  const waterMat = applyBoundaryFade(rawWaterMat);
  const seaMesh = new THREE.Mesh(seaGeo, waterMat);
  seaMesh.receiveShadow = true;
  group.add(seaMesh);

  scene.add(group);

  const gPos = groundGeo.attributes.position;
  const gNorm = groundGeo.attributes.normal;
  const gColAttr = groundGeo.attributes.color;
  const tmpColor = new THREE.Color();
  const ridgeCol = new THREE.Color();

  function updateSeason(state) {
    groundUniforms.uWinter.value = state.weights[3];
    groundUniforms.uAutumn.value = state.weights[2];
    groundUniforms.uCliffDark.value.copy(state.cliffDark);
    groundUniforms.uCliffMid.value.copy(state.cliffMid);
    groundUniforms.uSnowTint.value.copy(state.snowTint);

    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);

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

      const cliffT = 1.0 - THREE.MathUtils.smoothstep(ny, 0.58, 0.88);
      if (cliffT > 0.01) {
        ridgeCol.copy(state.cliffDark).lerp(state.cliffRidge, THREE.MathUtils.clamp(0.35 + n1 * 0.35 + elev * 0.008, 0, 1));
        tmpColor.lerp(ridgeCol, cliffT * 0.88 * (1.0 - state.weights[3] * 0.25));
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
