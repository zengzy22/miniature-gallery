import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
let activeBounds = { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };
export const SEA_WATER_Y = 0.0;
export const WATER_THRESHOLD_M = 1.5;

export function setDEMData(dem, bounds) {
  activeDEM = dem || null;
  if (bounds) activeBounds = bounds;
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
 * Raw bilinear interpolation of AWS Terrarium z12 elevation in real meters (-28.9m .. 764.0m).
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
 * Smooth, organic Gásadalur basalt headland coastline curve along Mykinesfjørður:
 * Passes cleanly through Múlafossur (-28.45, 55.43) and curves around the classic
 * eastern viewpoint promontory (-10, 68) without piecewise-linear kinks or grid sawtooths!
 */
export function getSeaCliffRimZ(x) {
  const coveWobble = Math.sin(x * 0.055 + 0.6) * 2.4 + Math.cos(x * 0.028 - 0.4) * 3.0;
  if (x <= -28.45) {
    // Gentle NW arc west of Múlafossur toward Heinanøva sea cliffs
    const t = THREE.MathUtils.clamp((x - (-190.0)) / (-28.45 - (-190.0)), 0, 1);
    const base = THREE.MathUtils.lerp(-18.0, 55.43, Math.pow(t, 0.92));
    return base + coveWobble * THREE.MathUtils.smoothstep(Math.abs(x - (-28.45)), 4.0, 26.0);
  }
  // Smooth promontory jutting out east of Múlafossur, then curving south along the Vágar coast
  const dx = x - (-28.45);
  const promo = THREE.MathUtils.smoothstep(dx, 0.0, 38.0) * 26.0;
  const southSweep = Math.max(0, dx - 34.0) * 1.48;
  return 55.43 + promo + southSweep + coveWobble * THREE.MathUtils.smoothstep(dx, 6.0, 32.0);
}

/**
 * Natural Dalsá stream centerline X as a function of Z (-48 .. 55.43),
 * flowing smoothly through the village meadow under the stone footbridge to Múlafossur!
 */
export function getDalsaStreamX(z) {
  const t = THREE.MathUtils.clamp((z - (-48.0)) / (55.43 - (-48.0)), 0, 1);
  return THREE.MathUtils.lerp(-17.5, -28.45, t) + Math.sin(t * Math.PI * 2.2) * 2.4 * (1.0 - t * 0.65);
}

/**
 * Sculpted Tindhólmur (5-peaked jagged shark-tooth islet) & Drangarnir sea stacks in Mykinesfjørður
 */
function sampleOffshoreIslets(x, z) {
  const tx = (x - (-150.0)) * 0.85 + (z - 195.0) * 0.52;
  const tz = -(x - (-150.0)) * 0.52 + (z - 195.0) * 0.85;
  if (Math.abs(tx) < 58 && Math.abs(tz) < 28) {
    const ridgeEnv = Math.max(0, 1.0 - (tx / 52.0) * (tx / 52.0) - (tz / 20.0) * (tz / 20.0));
    const spires = 0.65 + 0.35 * Math.cos(tx * 0.32);
    const northSheer = tz < 0 ? Math.exp(-tz * tz * 0.032) : Math.exp(-tz * tz * 0.011);
    const h = ridgeEnv * northSheer * spires * 36.0;
    if (h > 0.25) return h;
  }

  const dx1 = x - (-84.0), dz1 = z - 150.0;
  const r2_1 = (dx1 * dx1) / 95.0 + (dz1 * dz1) / 48.0;
  if (r2_1 < 1.2) {
    return Math.exp(-r2_1 * 2.2) * 15.5;
  }
  return 0.0;
}

/**
 * Pure inland Gásadalur valley elevation (before sea-cliff plunge), used both by terrain
 * and the sculpted 3D basalt sea-cliff skirt so the cliff lip meets the valley meadow seamlessly.
 */
function sampleValleyLandY(x, z) {
  const elevM = sampleRawElevationM(x, z);
  const relM = Math.max(24.0, elevM - WATER_THRESHOLD_M);
  let rawY = 0.22 + (relM / 6.0) * 0.88;
  if (rawY > 54.0) {
    rawY = 54.0 + 22.0 * Math.tanh((rawY - 54.0) / 38.0);
  }

  // Gentle hanging-valley meadow shaping around Gásadalur & Múlafossur lip (~14.5u .. 22u)
  // Smooth radial blend (NO rectangular pancake box!)
  const valleyDist = Math.hypot((x - (-28.0)) / 78.0, (z - 22.0) / 68.0);
  if (valleyDist < 1.0) {
    const vBlend = 1.0 - THREE.MathUtils.smoothstep(valleyDist, 0.35, 1.0);
    // Natural gentle seaward slope from ~20u at village back down to ~14.2u at Múlafossur cliff lip
    const idealMeadowY = 18.6 - (z - 12.0) * 0.095;
    rawY = THREE.MathUtils.lerp(rawY, Math.max(13.6, Math.min(rawY, idealMeadowY)), vBlend * 0.55);
  }

  // Carve a soft natural channel for Dalsá stream leading to Múlafossur (-28.45, 55.43)
  if (z >= -48 && z <= 58.0) {
    const streamX = getDalsaStreamX(z);
    const dStream = Math.abs(x - streamX);
    if (dStream < 4.2) {
      const ch = 1.0 - THREE.MathUtils.smoothstep(dStream, 0.4, 4.2);
      rawY -= ch * 0.95;
    }
  }
  return Math.max(12.2, rawY);
}

/**
 * 1:1 Gásadalur terrain elevation:
 * Uses a smooth 10.5u ramp across the sea-cliff rim so the indexed PlaneGeometry NEVER produces
 * jagged diagonal sawtooth triangles, while our sculpted 3D Basalt Sea-Cliff Facade Skirt wraps
 * cleanly along the rim to form razor-crisp vertical Faroese trap-basalt sea cliffs!
 */
function getRawGroundHeight(x, z) {
  const rimZ = getSeaCliffRimZ(x);
  const seaDist = z - rimZ; // > 0 means seaward of the cliff lip

  if (seaDist > 9.5) {
    const isletH = sampleOffshoreIslets(x, z);
    if (isletH > 0.35) return SEA_WATER_Y + isletH;
    const subT = THREE.MathUtils.clamp((seaDist - 9.5) / 6.0, 0, 1);
    return SEA_WATER_Y - 0.10 - subT * 1.25;
  }

  const elevM = sampleRawElevationM(x, z);
  if (seaDist < -10.0 && elevM <= WATER_THRESHOLD_M) {
    const subT = THREE.MathUtils.clamp((WATER_THRESHOLD_M - elevM) / 3.0, 0, 1);
    return SEA_WATER_Y - 0.08 - subT * 1.15;
  }

  const landY = sampleValleyLandY(x, z);

  // Smooth coastal plunge across seaDist in [-1.5 .. +9.5] (11u = ~4.5 grid cells -> ZERO sawtooth!)
  if (seaDist > -1.5) {
    const cliffT = THREE.MathUtils.smoothstep(seaDist, -1.5, 9.5);
    return THREE.MathUtils.lerp(SEA_WATER_Y + landY, SEA_WATER_Y - 0.16, cliffT);
  }

  return SEA_WATER_Y + landY;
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

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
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

function applyFaroeseRoadShader(material, cacheKey) {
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

/**
 * Builds a clean, continuous sculpted 3D Layered Trap-Basalt Sea Cliff Skirt directly along
 * Gásadalur's headland rim (x in [-180 .. +88]), completely eliminating grid-sawtooth aliasing
 * and creating authentic vertical Faroese columnar basalt cliffs plunging into Mykinesfjørður!
 */
function buildBasaltSeaCliffSkirt(parentGroup) {
  const segsU = 140;
  const segsV = 6; // horizontal basalt strata ledges from cliff lip down to sea floor
  const positions = [];
  const colors = [];
  const indices = [];

  const colTurf = new THREE.Color('#4f7c42');
  const colBasaltLight = new THREE.Color('#535d67');
  const colBasaltDark = new THREE.Color('#2d353d');
  const colWetBase = new THREE.Color('#20272e');
  const tmpC = new THREE.Color();

  for (let iu = 0; iu <= segsU; iu++) {
    const u = iu / segsU;
    const x = THREE.MathUtils.lerp(-180.0, 88.0, u);
    const rimZ = getSeaCliffRimZ(x);
    const lipY = sampleValleyLandY(x, rimZ - 1.5);
    // Outward normal along the cliff curve
    const dzdx = (getSeaCliffRimZ(x + 1.0) - getSeaCliffRimZ(x - 1.0)) * 0.5;
    const nLen = Math.hypot(-dzdx, 1.0) || 1;
    const outX = -dzdx / nLen;
    const outZ = 1.0 / nLen;

    // Slight faceted columnar rib undulation (looks like carved volcanic trap-basalt!)
    const colRib = Math.sin(iu * 1.45) * 0.55 + Math.cos(iu * 2.7) * 0.30;

    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV; // 0 = grassy lip inland, 1 = submerged cliff foot
      let outOffset, py;
      if (iv === 0) {
        outOffset = -2.4;
        py = lipY - 0.10;
        tmpC.copy(colTurf);
      } else if (iv === 1) {
        outOffset = 0.25 + colRib * 0.25;
        py = lipY - 0.65;
        tmpC.copy(colBasaltLight);
      } else {
        const dropT = (iv - 1) / (segsV - 1);
        // Steep nearly vertical basalt face with subtle stepped horizontal strata benches
        const ledgeStep = (iv % 2 === 0 ? 0.45 : 0.0);
        outOffset = 0.4 + Math.pow(dropT, 1.15) * 4.8 + ledgeStep + colRib * (0.45 + dropT * 0.55);
        py = THREE.MathUtils.lerp(lipY - 0.65, SEA_WATER_Y - 1.4, dropT);
        tmpC.copy(colBasaltLight).lerp(colBasaltDark, dropT * 0.78);
        if (iv === segsV) tmpC.copy(colWetBase);
        else if (iv % 2 === 0) tmpC.multiplyScalar(1.08);
      }

      positions.push(x + outX * outOffset, py, rimZ + outZ * outOffset);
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

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.45, threshold: 0.62 }
  );

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parentGroup.add(mesh);
}

/**
 * Builds the clear emerald Dalsá Valley Brook + multi-layered Múlafossur Plunging Waterfall!
 */
function buildMulafossurWaterfallAndStream(parentGroup) {
  const wfUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };

  // 1. Dalsá clear mountain stream sitting snugly inside its carved meadow channel
  const streamPts = [];
  for (let i = 0; i <= 34; i++) {
    const t = i / 34;
    const z = THREE.MathUtils.lerp(-44.0, 55.4, t);
    const x = getDalsaStreamX(z);
    const y = getGroundHeight(x, z) + 0.14;
    streamPts.push(new THREE.Vector3(x, y, z));
  }
  const streamCurve = new THREE.CatmullRomCurve3(streamPts);
  const streamPos = [];
  const streamUvs = [];
  const streamIdx = [];
  const segs = 48;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = streamCurve.getPointAt(u);
    const tan = streamCurve.getTangentAt(u);
    const nx = -tan.z, nz = tan.x;
    const hw = 0.62 + u * 0.42;
    streamPos.push(p.x - nx * hw, p.y, p.z - nz * hw);
    streamPos.push(p.x + nx * hw, p.y, p.z + nz * hw);
    streamUvs.push(0, u, 1, u);
    if (i < segs) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      streamIdx.push(a, b, c, b, d, c);
    }
  }
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(streamPos, 3));
  streamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(streamUvs, 2));
  streamGeo.setIndex(streamIdx);
  streamGeo.computeVertexNormals();

  // Clear mountain brook shader (deep teal-turquoise water, foaming white near cliff lip!)
  const streamMat = new THREE.ShaderMaterial({
    uniforms: { uTime: wfUniforms.uTime, uNight: wfUniforms.uNight },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      float _h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float _n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(_h(i), _h(i + vec2(1.0, 0.0)), f.x),
                   mix(_h(i + vec2(0.0, 1.0)), _h(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float bank = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float centerWater = smoothstep(0.10, 0.30, vUv.x) * smoothstep(0.90, 0.70, vUv.x);
        float flow = _n(vec2(vUv.x * 7.0, vUv.y * 32.0 - uTime * 2.4));
        float lipFoam = smoothstep(0.88, 1.0, vUv.y);
        vec3 pebbleCol = vec3(0.24, 0.27, 0.25);
        vec3 waterCol = mix(vec3(0.09, 0.34, 0.48), vec3(0.28, 0.62, 0.74), flow * 0.75);
        waterCol = mix(waterCol, vec3(0.94, 0.98, 1.0), clamp(lipFoam * 0.85 + smoothstep(0.78, 0.95, flow) * 0.32, 0.0, 0.94));
        vec3 col = mix(pebbleCol, waterCol, centerWater);
        col *= (1.0 - uNight * 0.58);
        gl_FragColor = vec4(col, bank * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 2. Plunging Múlafossur Waterfall Veil leaping off the vertical basalt cliff lip at (-28.45, 55.43)
  const topY = sampleValleyLandY(-28.45, 54.4) + 0.06;
  const wfPos = [];
  const wfUvs = [];
  const wfIdx = [];
  const vSegs = 28, uSegs = 10;
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    const zOff = 0.6 + Math.pow(v, 0.75) * 4.4;
    const y = THREE.MathUtils.lerp(topY, SEA_WATER_Y - 0.1, v);
    const halfW = THREE.MathUtils.lerp(0.92, 2.55, Math.pow(v, 0.82));
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const x = -28.45 + (u - 0.5) * 2.0 * halfW;
      const z = 55.4 + zOff + Math.sin(u * Math.PI) * 0.65;
      wfPos.push(x, y, z);
      wfUvs.push(u, v);
    }
  }
  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      wfIdx.push(a, c, b, b, c, d);
    }
  }
  const wfGeo = new THREE.BufferGeometry();
  wfGeo.setAttribute('position', new THREE.Float32BufferAttribute(wfPos, 3));
  wfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wfUvs, 2));
  wfGeo.setIndex(wfIdx);
  wfGeo.computeVertexNormals();

  const wfMat = new THREE.ShaderMaterial({
    uniforms: { uTime: wfUniforms.uTime, uNight: wfUniforms.uNight },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float flutter = sin(uv.y * 12.0 - uTime * 5.8 + uv.x * 6.0) * 0.28 * uv.y;
        p.x += flutter;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      float _h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float _n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(_h(i), _h(i + vec2(1.0, 0.0)), f.x),
                   mix(_h(i + vec2(0.0, 1.0)), _h(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float streak1 = _n(vec2(vUv.x * 10.0, vUv.y * 5.0 - uTime * 3.0));
        float streak2 = _n(vec2(vUv.x * 22.0 + 3.1, vUv.y * 9.0 - uTime * 4.5));
        float foam = smoothstep(0.20, 0.80, streak1 * 0.6 + streak2 * 0.4);
        vec3 waterCol = mix(vec3(0.42, 0.78, 0.90), vec3(0.96, 0.99, 1.0), foam * 0.86 + 0.14);
        waterCol *= (1.0 - uNight * 0.54);
        float alpha = edge * (0.72 + foam * 0.26);
        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  const wfMesh = new THREE.Mesh(wfGeo, wfMat);
  parentGroup.add(streamMesh, wfMesh);

  // 3. Foaming Ocean Impact Spray Ring at the foot of Múlafossur (-28.45, SEA_WATER_Y + 0.08, 60.5)
  const splashGeo = new THREE.RingGeometry(0.4, 6.4, 28);
  splashGeo.rotateX(-Math.PI * 0.5);
  const splashMat = new THREE.ShaderMaterial({
    uniforms: { uTime: wfUniforms.uTime, uNight: wfUniforms.uNight },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      void main() {
        vec2 c = vUv - 0.5;
        float r = length(c) * 2.0;
        float wave = 0.5 + 0.5 * sin(r * 14.0 - uTime * 3.8);
        float mask = (1.0 - smoothstep(0.15, 1.0, r)) * (0.45 + 0.55 * wave);
        vec3 col = vec3(0.94, 0.98, 1.0) * (1.0 - uNight * 0.52);
        gl_FragColor = vec4(col, mask * 0.82);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const splashMesh = new THREE.Mesh(splashGeo, splashMat);
  splashMesh.position.set(-28.45, SEA_WATER_Y + 0.08, 60.5);
  parentGroup.add(splashMesh);

  return wfUniforms;
}

/**
 * Augments Gásadalur's road & footpath network with clean village lane connections
 * (tunnel approach -> village center -> Dalsá footbridge -> Múlafossur cliffside viewpoint).
 */
function augmentGasadalurRoadNetwork(gisData) {
  if (gisData._gasadalurRoadsAugmented) return;
  gisData._gasadalurRoadsAugmented = true;
  if (!gisData.roads) gisData.roads = [];
  if (!gisData.sidewalks) gisData.sidewalks = [];

  const extraPaths = [
    // Classic Múlafossur cliffside viewpoint footpath from the village bridge out to the promontory
    {
      cls: 'footway',
      hw: 0.54,
      pts: [[-30, 14], [-24, 18], [-16, 28], [-12, 42], [-10.5, 56]],
    },
    // Western village meadow lane connecting Gásadalsgarður to southern turf cottages
    {
      cls: 'footway',
      hw: 0.52,
      pts: [[-56, 2], [-48, 10], [-40, 18], [-32, 24], [-24, 18]],
    },
  ];
  for (const p of extraPaths) {
    const poly = bufferPolylineToRibbon(p.pts, p.hw, p.cls);
    if (poly) gisData.sidewalks.push(poly);
  }
}

export function buildSpatialMask(gisData, clearZones = []) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);
  augmentGasadalurRoadNetwork(gisData);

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
 * Builds the 1:1 Gásadalur Emerald Hanging Valley, Sculpted Layered Trap-Basalt Sea Cliffs,
 * Múlafossur Plunging Waterfall, Tindhólmur & Drangarnir Sea Stacks, and Mykinesfjørður Ocean.
 */
export function buildGasadalurTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);
  augmentGasadalurRoadNetwork(gisData);

  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'GasadalurTerrainAndWater';

  const columns = 420, rows = 360;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    pos.setY(i, getRawGroundHeight(vx, vz));
  }

  // Skip road segments seaward of the cliff rim OR inside the eastern tunnel bore (x > 46, z in [60..145])
  const isCliffOrTunnel = (x, z) =>
    getRawGroundHeight(x, z) < SEA_WATER_Y + 0.8 ||
    z > getSeaCliffRimZ(x) - 3.0 ||
    (x > 48.0 && x < 235.0 && z > 62.0 && z < 190.0);

  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight,
    bounds: bnds,
    waterLevel: SEA_WATER_Y,
    minFloorY: SEA_WATER_Y + 0.5,
    skipRoadPredicate: isCliffOrTunnel,
    skipSidewalkPredicate: isCliffOrTunnel,
    roadLift: 0.18,
    sidewalkLift: 0.11,
  });
  activeRoadNetwork.gradeTerrainGeometry(
    groundGeo,
    (vx, vy, vz) => vy < SEA_WATER_Y - 0.05 || vz > getSeaCliffRimZ(vx) - 4.0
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
    uCliffDark: { value: new THREE.Color('#2f3840') },
    uCliffMid: { value: new THREE.Color('#4a5660') },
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

           // 1. Lush Faroese velvet-emerald sheep pastures & damp peat hollows
           vec2 warp = vec2(_lfbm(xz * 0.05 + vec2(2.1, 7.4)), _lfbm(xz * 0.05 + vec2(9.2, 3.1))) - 0.5;
           float macroPatch = _lfbm(xz * 0.072 + warp * 1.45);
           float fineMoss = _lfbm(xz * 0.24);
           float heathMod = mix(0.86, 1.12, smoothstep(0.20, 0.80, macroPatch * 0.65 + fineMoss * 0.35));
           diffuseColor.rgb *= mix(heathMod, 1.0, uGWinter * 0.65);

           // 2. Iconic Faroese Stepped Horizontal Trap-Basalt Strata (Hamrar) on Árnafjall & Sea Cliffs!
           float basaltMask = smoothstep(0.24, 0.48, steepness) * 0.96
                            + smoothstep(32.0, 56.0, elev) * smoothstep(0.15, 0.36, steepness) * 0.58;
           basaltMask = clamp(basaltMask, 0.0, 1.0);

           float strata = 0.5 + 0.5 * sin(elev * 2.6 + _ln(xz * 0.08) * 1.4);
           float colJoints = smoothstep(0.28, 0.75, _ln(vec2((xz.x + xz.y) * 0.40, elev * 0.16)));
           vec3 basaltCol = mix(uGCliffDark * 0.82, uGCliffMid * 1.06, strata * 0.65 + colJoints * 0.35);
           diffuseColor.rgb = mix(diffuseColor.rgb, basaltCol, basaltMask * (1.0 - uGWinter * 0.25));

           // 3. Dark wet basalt sea-cliff foot along Mykinesfjørður
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 24.0;
           float rockyShore = 1.0 - smoothstep(0.4, 3.6, inlandD + (fineMoss - 0.5) * 1.1);
           vec3 shoreBasalt = mix(uGCliffDark * 0.72, uGCliffMid * 0.88, fineMoss);
           diffuseColor.rgb = mix(diffuseColor.rgb, shoreBasalt, rockyShore * 0.85 * (1.0 - uGWinter * 0.40));

           // 4. High-mountain snow dusting ONLY in winter (Faroe Islands peaks are emerald-green & dark basalt in spring/summer!)
           float gullyNoise = _lfbm(xz * 0.095 + vec2(elev * 0.035, -elev * 0.028));
           float ridgeHeight = smoothstep(42.0, 64.0, elev + (gullyNoise - 0.5) * 12.0);
           float snowHold = 1.0 - smoothstep(0.34, 0.66, steepness - gullyNoise * 0.14);
           float alpineSnow = clamp(ridgeHeight * snowHold * 1.10, 0.0, 0.85);
           diffuseColor.rgb = mix(diffuseColor.rgb, uGSnowTint, alpineSnow * uGWinter);

           // 5. Tactile paper / turf grain
           float g1 = _lh(floor(xz * 1.8)) - 0.5;
           float g2 = _lh(floor(xz * 4.4) + vec2(29.3, 14.1)) - 0.5;
           float grain = (g1 * 0.55 + g2 * 0.45) * 0.075;
           diffuseColor.rgb *= mix(1.0 + grain, 1.0, uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'gasadalur-basalt-cliff-v2';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.86, threshold: 0.48 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // Add the razor-clean sculpted 3D Layered Trap-Basalt Sea Cliff Skirt (ZERO grid sawtooth!)
  buildBasaltSeaCliffSkirt(group);

  // Level 3D Gásadalur Village Roads, Cliff Viewpoint Footpaths & Stone Retaining Walls
  const roadMat = applySnowCoating(
    applyFaroeseRoadShader(
      new THREE.MeshStandardMaterial({
        color: '#6b737c',
        roughness: 0.92,
        metalness: 0.0,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      'gasadalur-road-asphalt-v2'
    ),
    { pattern: 'road', coverage: 0.72, threshold: 0.44 }
  );
  const pathMat = applySnowCoating(
    applyFaroeseRoadShader(
      new THREE.MeshStandardMaterial({ color: '#cfc8b8', roughness: 0.94, metalness: 0.0, flatShading: false }),
      'gasadalur-path-gravel-v2'
    ),
    { pattern: 'pavement', coverage: 0.84, threshold: 0.48 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#535b64', roughness: 0.94, metalness: 0.0, flatShading: true }),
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

  // Build Múlafossur Waterfall & Clear Dalsá Valley Brook!
  const wfUniforms = buildMulafossurWaterfallAndStream(group);

  // =========================================================================
  // MYKINESFJØRÐUR NORTH ATLANTIC OCEAN SHADER (SEA_WATER_Y = 0.0)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#9be0e4') },
    uShallow: { value: new THREE.Color('#4aa8c2') },
    uDeep: { value: new THREE.Color('#245d82') },
    uFoam: { value: new THREE.Color('#f4fbff') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };

  const seaGeo = new THREE.PlaneGeometry(mapW, mapD, 96, 84);
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(centerX, SEA_WATER_Y, centerZ);

  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#387ea2',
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

           float wobble = sin(wp.x * 0.08 + uWaterTime * 0.95) * 0.55
                        + cos(wp.y * 0.075 - uWaterTime * 0.82) * 0.55
                        + (_wn(wp * 0.11 + vec2(uWaterTime * 0.12, -uWaterTime * 0.09)) - 0.5) * 1.35;
           float animShore = max(0.0, rawShore + wobble);

           float tMid = smoothstep(0.0, 8.5, animShore);
           float tDeep = smoothstep(6.0, 26.0, animShore);
           vec3 wCol = mix(uShoreCol, uShallow, tMid);
           wCol = mix(wCol, uDeep, tDeep);

           float wash = _wfbm(wp * 0.025 + vec2(uWaterTime * 0.018, -uWaterTime * 0.014));
           wCol *= mix(0.91, 1.08, smoothstep(0.24, 0.78, wash));

           float nFlow = _wn(wp * 0.36 + vec2(uWaterTime * 0.26, uWaterTime * 0.18));
           float lap = sin(animShore * 1.45 - uWaterTime * 2.25 + nFlow * 1.4);
           float lapBand = smoothstep(0.54, 0.95, lap)
                         * (1.0 - smoothstep(2.5, 13.0, animShore))
                         * smoothstep(0.3, 2.4, rawShore);
           wCol = mix(wCol, uFoam, clamp(lapBand * 0.38, 0.0, 0.52) * (1.0 - uWaterNight * 0.50));

           float contactShadow = (1.0 - smoothstep(0.0, 2.8, rawShore)) * 0.68;
           wCol *= mix(vec3(1.0), vec3(0.30, 0.40, 0.50), contactShadow * (0.85 - uWaterNight * 0.35));

           diffuseColor.rgb = wCol;
         }`
      );
  };
  rawWaterMat.customProgramCacheKey = () => 'gasadalur-atlantic-water-v2';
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

      const alpineT = THREE.MathUtils.smoothstep(elev, 28.0, 56.0);
      const cliffT = 1.0 - THREE.MathUtils.smoothstep(ny, 0.58, 0.88);
      const rockMix = Math.min(1, cliffT * 0.92 + alpineT * 0.42);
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
      wfUniforms.uTime.value = elapsed;
      wfUniforms.uNight.value = state.nightFactor;
    },
  };
}
