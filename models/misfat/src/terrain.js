import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { prepareLevelRoadNetwork } from '../../../shared/road_network.js';

let activeDEM = null;
let activeRoadNetwork = null;
let activeBounds = { minX: -483.33, maxX: 483.33, minZ: -416.67, maxZ: 416.67 };
export const BASE_ELEV_M = 650.0; // Al Hamra valley floor reference (650m -> y = 0.0)
export const SEA_WATER_Y = 0.0;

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
 * Raw bilinear interpolation of AWS Terrarium z13 elevation in real meters (643.8m .. 1524.5m).
 */
export function sampleRawElevationM(x, z) {
  if (!activeDEM || !activeDEM.grid || !activeDEM.cols) return 930;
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
 * Evaluates whether (x, z) lies inside the lush stepped Date-Palm Oasis Agricultural Terraces
 * (واحة المسفاة المدرجة) on the canyon slopes below Old Misfah and along the Misfah Roundway W9c loop.
 */
export function getOasisTerraceMask(x, z) {
  // Zone 1: Main Misfat Al Abriyeen Oasis Bowl south & southwest of Old Misfah
  const dx1 = (x - 24.0) / 46.0;
  const dz1 = (z - 4.0) / 44.0;
  const r1 = Math.hypot(dx1, dz1);
  let m1 = 1.0 - THREE.MathUtils.smoothstep(r1, 0.54, 1.02);

  // Exclude the high rocky cliff spur where Old Misfah & Hissen Al-Misfah perch (x: 18..58, z: -55..-24)
  const spurDx = (x - 40.0) / 20.0;
  const spurDz = (z - (-40.0)) / 14.5;
  const spurDist = Math.hypot(spurDx, spurDz);
  const spurExclude = THREE.MathUtils.smoothstep(spurDist, 0.72, 1.15);
  m1 *= spurExclude;

  // Zone 2: Western Falaj Terrace strip around Albustan House (-18, -17)
  const dx2 = (x - (-14.0)) / 28.0;
  const dz2 = (z - (-10.0)) / 22.0;
  const r2 = Math.hypot(dx2, dz2);
  const m2 = (1.0 - THREE.MathUtils.smoothstep(r2, 0.50, 1.0)) * 0.85;

  return Math.min(1.0, Math.max(m1, m2));
}

/**
 * Computes the centerline X of the deep Wadi Al-Saq canyon gorge (وادي الساق) east of Old Misfah.
 */
export function getWadiCanyonCenterX(z) {
  if (z < -60) return 86.0 + (-60 - z) * 0.22;
  if (z < 25) {
    const t = (z - (-60)) / 85.0;
    return THREE.MathUtils.lerp(86.0, 66.0, Math.sin(t * Math.PI * 0.65));
  }
  return 66.0 + (z - 25.0) * 0.18;
}

// Cleanly routed Falaj Al-Misfah irrigation aqueducts (hugging the eastern cliff & oasis contours, NEVER slicing through houses!)
export const FALAJ_PATHS = [
  // Main Cliffside Source Aqueduct descending from upper Wadi Al-Saq spring into the Eastern Falaj Basin (52, -37)
  [[82.0, -76.0], [72.0, -58.0], [63.5, -45.0], [56.5, -39.5], [52.0, -37.0]],
  // Eastern Terrace Branch feeding the stepped oasis terraces below Old Misfah
  [[52.0, -37.0], [54.5, -24.0], [53.5, -10.0], [49.0, 6.0], [42.0, 22.0], [35.0, 36.0]],
  // Central Oasis Contour Branch distributing spring water through the terraced date-palm bowl
  [[52.0, -37.0], [46.0, -24.5], [38.0, -16.5], [31.0, -6.5], [22.0, 4.5], [14.0, 18.0]],
  // Western Oasis Branch supplying the terraced gardens below Albustan House
  [[38.0, -16.5], [22.0, -16.0], [6.0, -14.5], [-10.0, -14.0], [-24.0, -9.0]],
];

export function isNearFalaj(x, z, margin = 1.45) {
  for (const pts of FALAJ_PATHS) {
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const bx = pts[i + 1][0], bz = pts[i + 1][1];
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1);
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < margin) return true;
    }
  }
  return false;
}

/**
 * Converts real elevation meters to 1:1 scene Y units (1 unit = 6 meters),
 * gently smoothing Terrarium z13 steps and sculpting:
 *  1) Hissen Al-Misfah / Rogan Castle rocky cliff spur at (42.8, -46.6)
 *  2) Deep Wadi Al-Saq rocky gorge east of Old Misfah
 *  3) Smoothly stepped Omani dry-stone oasis agricultural terraces (1.65u wide steps)
 */
export function sampleRawTerrainY(x, z) {
  const rawM = sampleRawElevationM(x, z);
  let baseY = Math.max(0.0, (rawM - BASE_ELEV_M) / 6.0);
  if (baseY > 68.0) {
    baseY = 68.0 + 32.0 * Math.tanh((baseY - 68.0) / 52.0);
  }

  // 1. Sculpt the rocky cliff spur of Hissen Al-Misfah & Old Misfah (x: 30..56, z: -54..-26)
  const spurDx = (x - 42.8) / 16.0;
  const spurDz = (z - (-42.0)) / 14.0;
  const spurR = Math.hypot(spurDx, spurDz);
  if (spurR < 1.35) {
    const crown = 1.0 - THREE.MathUtils.smoothstep(spurR, 0.45, 1.20);
    const castleCrag = Math.exp(-((x - 42.8) ** 2 + (z - (-46.6)) ** 2) / (7.0 ** 2)) * 2.8;
    baseY += crown * 2.0 + castleCrag;
  }

  // 2. Sculpt the dramatic Wadi Al-Saq rocky gorge east of Old Misfah
  if (z > -260 && z < 160) {
    const wadiX = getWadiCanyonCenterX(z);
    const distWadi = Math.abs(x - wadiX);
    if (distWadi < 34.0) {
      const zFade =
        THREE.MathUtils.smoothstep(z, -250, -150) *
        (1.0 - THREE.MathUtils.smoothstep(z, 90, 155));
      const gorgeProfile = 1.0 - THREE.MathUtils.smoothstep(distWadi, 4.0, 30.0);
      baseY -= gorgeProfile * 7.8 * zFade;
    }
  }

  // 3. Smoothly stepped Omani Oasis Agricultural Terraces (واحة المسفاة)
  const tMask = getOasisTerraceMask(x, z);
  if (tMask > 0.01) {
    const stepH = 1.65;
    const f = baseY / stepH;
    const idx = Math.floor(f);
    const frac = f - idx;
    const shapedFrac = THREE.MathUtils.smoothstep(frac, 0.68, 0.96);
    const terracedY = (idx + shapedFrac * 0.90 + frac * 0.10) * stepH;
    baseY = THREE.MathUtils.lerp(baseY, terracedY, tMask * 0.72);
  }

  return Math.max(0.0, baseY);
}

export function isNearLevelRoad(x, z, extraMargin = 1.45) {
  return activeRoadNetwork ? activeRoadNetwork.isNearRoad(x, z, extraMargin) : false;
}

export function getHeightAt(x, z) {
  const rawY = sampleRawTerrainY(x, z);
  return activeRoadNetwork ? activeRoadNetwork.getSurfaceHeight(x, z, rawY) : rawY;
}

export const getGroundHeight = getHeightAt;

export function getGroundSlope(x, z) {
  const eps = 2.0;
  const hx = (getHeightAt(x + eps, z) - getHeightAt(x - eps, z)) / (2 * eps);
  const hz = (getHeightAt(x, z + eps) - getHeightAt(x, z - eps)) / (2 * eps);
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

/**
 * Synthesizes Old Misfah's iconic shaded stone pedestrian alleyways, Bab Al-Misfah village entrance,
 * Rogan Castle stepped footpath, and the famous W9c Palm Oasis Garden Loop into gisData BEFORE
 * prepareLevelRoadNetwork so they are properly graded, rendered in 3D, AND walked by mascots!
 */
function augmentMisfatRoadNetwork(gisData) {
  if (gisData._misfatRoadsAugmented) return;
  gisData._misfatRoadsAugmented = true;
  if (!gisData.roads) gisData.roads = [];
  if (!gisData.sidewalks) gisData.sidewalks = [];

  // Ensure smooth paved mountain approach road right up to Bab Al-Misfah car park & gate (18.5, -39.5)
  const extraRoads = [
    {
      cls: 'residential',
      hw: 1.05,
      pts: [[-46, 8], [-34, -4], [-22, -16], [-12, -28], [0, -36], [12, -39], [18.5, -39.5]],
    },
  ];

  // Old Misfah pedestrian stone alleys & W9 / W9c Oasis Garden Loop
  const extraPaths = [
    // Upper Old Misfah Main Spine Alley (Bab Al-Misfah -> Rogan Cafe -> Halwa Coffee -> Falaj Basin)
    {
      cls: 'footway',
      hw: 0.62,
      pts: [[18.5, -39.5], [26.0, -40.5], [34.5, -40.8], [42.5, -40.2], [49.5, -38.5], [52.0, -37.0]],
    },
    // Castle Ridge Stepped Alley (up to Hissen Al-Misfah / Rogan Castle)
    {
      cls: 'footway',
      hw: 0.56,
      pts: [[26.0, -40.5], [33.5, -45.5], [42.8, -46.6], [49.5, -45.5], [52.0, -37.0]],
    },
    // Middle Old Misfah Shaded Alley (past Rogan Cafe & Misfah Old House)
    {
      cls: 'footway',
      hw: 0.58,
      pts: [[22.0, -33.5], [31.5, -34.0], [41.5, -34.2], [50.0, -32.5], [52.0, -37.0]],
    },
    // Lower Cliff-Edge Alley (linking Old Misfah down to Pension Misfah Old House & Oasis Terraces)
    {
      cls: 'footway',
      hw: 0.56,
      pts: [[18.5, -39.5], [22.0, -33.5], [27.0, -27.0], [36.5, -26.8], [46.5, -26.5], [50.8, -25.7]],
    },
    // Famous W9c Oasis Date-Palm Garden Loop (Pension Old House -> Oasis Cistern -> Viewpoint Pavilion -> Western Terraces -> Bab Al-Misfah)
    {
      cls: 'footway',
      hw: 0.56,
      pts: [
        [50.8, -25.7], [46.5, -16.0], [38.0, -10.5], [31.0, -6.5],
        [24.0, 5.0], [20.5, 20.0], [27.2, 43.6],
      ],
    },
    {
      cls: 'footway',
      hw: 0.54,
      pts: [
        [31.0, -6.5], [16.5, -11.5], [2.0, -15.5], [-14.0, -17.0], [-18.8, -17.3],
      ],
    },
    // Upper W9 Canyon Hiking Trail heading north above the Falaj source
    {
      cls: 'path',
      hw: 0.50,
      pts: [[52.0, -37.0], [58.0, -48.0], [64.0, -64.0], [70.0, -86.0]],
    },
  ];

  for (const r of extraRoads) {
    const poly = bufferPolylineToRibbon(r.pts, r.hw, r.cls);
    if (poly) gisData.roads.push(poly);
  }
  for (const p of extraPaths) {
    const poly = bufferPolylineToRibbon(p.pts, p.hw, p.cls);
    if (poly) gisData.sidewalks.push(poly);
  }
}

export function buildSpatialMask(gisData, clearZones = []) {
  const bnds = gisData?.meta?.bounds || activeBounds;
  setDEMData(gisData?.meta?.elevation, bnds);
  augmentMisfatRoadNetwork(gisData);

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

  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.45);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0.2);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0.15);

  for (const cz of clearZones || []) {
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
    bounds: bnds,
    getFlags(x, z) {
      const ix = Math.floor(x) - minX, iz = Math.floor(z) - minZ;
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      let flags = grid[iz * w + ix];
      const wadiX = getWadiCanyonCenterX(z);
      if (Math.abs(x - wadiX) < 3.5 && z > -180 && z < 150) flags |= 8;
      return flags;
    },
  };
}

function applyOmaniRoadShader(material, cacheKey) {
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
           float grain = (_rh(floor(rxz * 2.6)) - 0.5) * 0.09;
           float modVal = mix(0.90, 1.09, macro) + grain;
           diffuseColor.rgb *= vec3(modVal * 1.01, modVal, modVal * 0.97);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Builds the turquoise Falaj Al-Misfah (فلج المسفاة) stone-walled aqueduct channels,
 * the historic stone bathing/washing pool (حوض الفلج), and the Wadi Al-Saq canyon pools.
 */
function buildFalajAndWadiWater(parentGroup) {
  const group = new THREE.Group();
  group.name = 'MisfatFalajAndWadiWater';

  const stoneChannelMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: 0xb69c7e,
      roughness: 0.91,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.32, threshold: 0.60 }
  );

  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(0x166862) },
      uShallowColor: { value: new THREE.Color(0x2ea698) },
      uFoamColor: { value: new THREE.Color(0xe6f9f5) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float distEdge = max(abs(vWorldPos.x) / 483.0, abs(vWorldPos.z) / 417.0);
        if (distEdge > 0.985) discard;
        vec2 flowUv = vWorldPos.xz * 0.28 + vec2(0.0, -uTime * 1.15);
        float n1 = noise(flowUv);
        float n2 = noise(flowUv * 2.3 + vec2(uTime * 0.65, -uTime * 0.85));
        float ripple = n1 * 0.6 + n2 * 0.4;
        vec3 col = mix(uDeepColor, uShallowColor, smoothstep(0.22, 0.78, ripple));
        float edgeFoam = smoothstep(0.36, 0.49, abs(vUv.x - 0.5));
        float crestFoam = smoothstep(0.75, 0.90, ripple) * 0.42;
        col = mix(col, uFoamColor, clamp(edgeFoam * 0.45 + crestFoam, 0.0, 0.78));
        float fade = 1.0 - smoothstep(0.84, 0.985, distEdge);
        gl_FragColor = vec4(col, 0.92 * fade);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  function addFalajChannel(points, halfWidth = 0.40, wallHeight = 0.48) {
    const wallGeos = [];
    const waterPos = [];
    const waterUvs = [];
    const waterIndices = [];

    const densePts = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i], p1 = points[i + 1];
      const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const steps = Math.max(2, Math.ceil(segLen / 1.8));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        densePts.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
      }
    }
    densePts.push(points[points.length - 1]);

    for (let i = 0; i < densePts.length; i++) {
      const p = densePts[i];
      const prev = densePts[Math.max(0, i - 1)];
      const next = densePts[Math.min(densePts.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const py = getHeightAt(p[0], p[1]) + 0.16;

      waterPos.push(p[0] - nx * halfWidth, py + wallHeight * 0.52, p[1] - nz * halfWidth);
      waterPos.push(p[0] + nx * halfWidth, py + wallHeight * 0.52, p[1] + nz * halfWidth);
      waterUvs.push(0, i * 0.25, 1, i * 0.25);
      if (i < densePts.length - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        waterIndices.push(a, b, c, b, d, c);
      }

      if (i < densePts.length - 1) {
        const q = densePts[i + 1];
        const segLen = Math.hypot(q[0] - p[0], q[1] - p[1]) + 0.12;
        const yaw = Math.atan2(q[0] - p[0], q[1] - p[1]);
        const mx = (p[0] + q[0]) * 0.5, mz = (p[1] + q[1]) * 0.5;
        const my = getHeightAt(mx, mz) + 0.16;
        for (const side of [-1, 1]) {
          const wBox = new THREE.BoxGeometry(0.22, wallHeight, segLen);
          wBox.rotateY(yaw);
          wBox.translate(mx + nx * side * (halfWidth + 0.10), my + wallHeight * 0.36, mz + nz * side * (halfWidth + 0.10));
          wallGeos.push(wBox);
        }
      }
    }

    if (wallGeos.length) {
      const mergedWalls = BufferGeometryUtils.mergeGeometries(wallGeos, false);
      for (const g of wallGeos) g.dispose();
      const wallMesh = new THREE.Mesh(mergedWalls, stoneChannelMat);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      group.add(wallMesh);
    }

    const waterGeo = new THREE.BufferGeometry();
    waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3));
    waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(waterUvs, 2));
    waterGeo.setIndex(waterIndices);
    waterGeo.computeVertexNormals();
    group.add(new THREE.Mesh(waterGeo, waterMat));
  }

  for (let i = 0; i < FALAJ_PATHS.length; i++) {
    addFalajChannel(FALAJ_PATHS[i], i === 0 ? 0.44 : 0.36, i === 0 ? 0.52 : 0.44);
  }

  // Historic Falaj Stone Basin & Bathing Pool (حوض الفلج) at eastern gate (52.0, -37.0) + oasis cisterns
  const pools = [
    { x: 52.0, z: -37.0, w: 4.2, d: 3.2, yaw: 0.25 },
    { x: 31.0, z: -6.5, w: 3.6, d: 2.8, yaw: -0.30 },
    { x: 49.0, z: 6.0, w: 3.4, d: 2.6, yaw: 0.12 },
  ];
  for (const p of pools) {
    const py = getHeightAt(p.x, p.z);
    const basinRim = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.7, 0.85, p.d + 0.7), stoneChannelMat);
    basinRim.position.set(p.x, py + 0.26, p.z);
    basinRim.rotation.y = p.yaw;
    basinRim.castShadow = true;
    basinRim.receiveShadow = true;
    group.add(basinRim);

    const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.d), waterMat);
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.set(p.x, py + 0.70, p.z);
    poolWater.rotation.z = -p.yaw;
    group.add(poolWater);
  }

  // Wadi Al-Saq Canyon Stream & Rock Pools along the eastern gorge floor
  const wadiWaypoints = [
    [110.0, -175.0], [98.0, -125.0], [86.0, -52.0], [74.0, -18.0],
    [66.5, 16.0], [71.0, 52.0], [81.0, 95.0], [75.0, 145.0],
  ];
  addFalajChannel(wadiWaypoints, 2.0, 0.22);

  parentGroup.add(group);
  return { group, waterMat };
}

/**
 * Builds the 1:1 Misfat Al Abriyeen Western Hajar Mountain Limestone Terrain,
 * Properly Leveled & Graded Omani Mountain Roads + Old Misfah Stone Pedestrian Alleys,
 * Contoured Date-Palm Oasis Terraces, and Turquoise Falaj Al-Misfah Aqueducts!
 */
export function buildMisfatTerrainAndWater(scene, gisData) {
  const bnds = gisData?.meta?.bounds || activeBounds;
  setDEMData(gisData?.meta?.elevation, bnds);
  augmentMisfatRoadNetwork(gisData);

  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'MisfatTerrainAndWater';

  const columns = 420, rows = 360;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    pos.setY(i, sampleRawTerrainY(vx, vz));
  }

  // PROPER options-object call to shared/road_network.js!
  // Generates crisp level mountain approach roads, Old Misfah stone pedestrian alleys, and dry-stone retaining walls!
  // Skip stray OSM rough dirt tracks slicing across the sheer eastern Wadi Al-Saq canyon cliff wall (x > 60, z in [-65, 85]).
  const skipEasternCanyonCliff = (x, z) => x > 60.0 && z > -65.0 && z < 85.0;
  activeRoadNetwork = prepareLevelRoadNetwork({
    gisData,
    getRawGroundHeight: sampleRawTerrainY,
    bounds: bnds,
    waterLevel: -10.0,
    minFloorY: 0.2,
    skipRoadPredicate: skipEasternCanyonCliff,
    skipSidewalkPredicate: (x, z) => x > 64.0 && z > -55.0 && z < 85.0,
    roadLift: 0.19,
    sidewalkLift: 0.13,
  });
  activeRoadNetwork.gradeTerrainGeometry(groundGeo);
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

  const vCount = groundGeo.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  const groundUniforms = {
    uNight: { value: 0 },
    uWinter: { value: 0 },
    uCliffDark: { value: new THREE.Color('#6f4934') },
    uCliffMid: { value: new THREE.Color('#a4714c') },
    uOasisGreen: { value: new THREE.Color('#4f8640') },
    uSnowTint: { value: new THREE.Color('#f8f6f0') },
  };

  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: false, // Smooth interpolated normals + rich procedural GLSL strata -> ZERO ugly flat-shaded brown triangles!
  });

  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGWinter = groundUniforms.uWinter;
    shader.uniforms.uGCliffDark = groundUniforms.uCliffDark;
    shader.uniforms.uGCliffMid = groundUniforms.uCliffMid;
    shader.uniforms.uGOasisGreen = groundUniforms.uOasisGreen;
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
         uniform float uGNight;
         uniform float uGWinter;
         uniform vec3 uGCliffDark;
         uniform vec3 uGCliffMid;
         uniform vec3 uGOasisGreen;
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

           // 1. Stratified Western Hajar Limestone, Warm Desert Sandstone & Bronze Canyon Crags
           vec2 warp = vec2(_lfbm(xz * 0.038 + vec2(2.1, 7.4)), _lfbm(xz * 0.038 + vec2(9.2, 3.1))) - 0.5;
           float macroRock = _lfbm(xz * 0.055 + warp * 1.6);
           float fineRock = _lfbm(xz * 0.18 + vec2(4.2, 8.7));
           float strataBand = 0.5 + 0.5 * sin(elev * 1.45 + macroRock * 4.5);

           vec3 limestonePale = vec3(0.81, 0.71, 0.57);
           vec3 hajarOchre = mix(uGCliffMid * 0.94, vec3(0.76, 0.56, 0.40), strataBand);
           vec3 canyonBronze = mix(uGCliffDark * 0.82, uGCliffMid * 0.92, fineRock);

           vec3 rockCol = mix(limestonePale, hajarOchre, smoothstep(0.18, 0.82, macroRock * 0.6 + strataBand * 0.4));
           float cliffMask = smoothstep(0.16, 0.44, steepness);
           rockCol = mix(rockCol, canyonBronze, cliffMask * 0.78);
           rockCol *= mix(0.90, 1.08, fineRock);

           // Blend with vertex-painted oasis terraces (green oasis bowl vs Hajar rock)
           float isGreenOasis = smoothstep(0.04, 0.22, diffuseColor.g - diffuseColor.r * 0.88);
           vec3 baseCol = mix(rockCol, diffuseColor.rgb * mix(0.88, 1.12, macroRock), isGreenOasis);

           // Crisp Omani dry-stone terrace riser walls inside the oasis bowl
           float stepPhase = fract(elev / 1.65);
           float terraceRiser = smoothstep(0.74, 0.94, stepPhase) * isGreenOasis;
           vec3 dryStone = mix(vec3(0.64, 0.54, 0.43), vec3(0.76, 0.66, 0.54), fineRock);
           baseCol = mix(baseCol, dryStone, terraceRiser * 0.72);

           // Subtle tactile sandstone & paper grain
           float g1 = _lh(floor(xz * 1.8)) - 0.5;
           float g2 = _lh(floor(xz * 4.4) + vec2(29.3, 14.1)) - 0.5;
           float grain = (g1 * 0.55 + g2 * 0.45) * 0.075;
           diffuseColor.rgb = baseCol * mix(1.0 + grain, 1.0, uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'misfat-hajar-limestone-v2';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.35, threshold: 0.62 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // Level 3D Omani Mountain Approach Roads, Old Misfah Stone Pedestrian Alleys & Dry-Stone Retaining Walls
  const roadMat = applySnowCoating(
    applyOmaniRoadShader(
      new THREE.MeshStandardMaterial({
        color: '#7f7468',
        roughness: 0.92,
        metalness: 0.0,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      'misfat-road-asphalt-v2'
    ),
    { pattern: 'road', coverage: 0.25, threshold: 0.60 }
  );
  const pathMat = applySnowCoating(
    applyOmaniRoadShader(
      new THREE.MeshStandardMaterial({ color: '#cbb596', roughness: 0.93, metalness: 0.0, flatShading: false }),
      'misfat-path-stone-v2'
    ),
    { pattern: 'pavement', coverage: 0.28, threshold: 0.60 }
  );
  const retainingMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#9c8369', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.25, threshold: 0.64 }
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

  // Build Turquoise Falaj Al-Misfah Stone Channels, Stone Bathing Basin & Wadi Al-Saq Pools
  const { waterMat } = buildFalajAndWadiWater(group);

  scene.add(group);

  const gPos = groundGeo.attributes.position;
  const gNorm = groundGeo.attributes.normal;
  const gColAttr = groundGeo.attributes.color;
  const colSand = new THREE.Color('#cfa87e');
  const colOchre = new THREE.Color('#b67e54');
  const colBronze = new THREE.Color('#7a5038');
  const colWadi = new THREE.Color('#c6ad8e');
  const tmpColor = new THREE.Color();

  function updateSeason(state) {
    groundUniforms.uWinter.value = state.weights[3];
    groundUniforms.uCliffDark.value.copy(state.cliffDark);
    groundUniforms.uCliffMid.value.copy(state.cliffMid);
    groundUniforms.uOasisGreen.value.copy(state.grassMid);
    groundUniforms.uSnowTint.value.copy(state.snowTint);

    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    if (waterMat?.uniforms) {
      waterMat.uniforms.uDeepColor.value.copy(state.waterDeep);
      waterMat.uniforms.uShallowColor.value.copy(state.waterShallow);
      waterMat.uniforms.uFoamColor.value.copy(state.waterFoam);
    }

    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const ny = gNorm.getY(i);
      const slope = 1.0 - THREE.MathUtils.clamp(ny, 0, 1);

      const tMask = getOasisTerraceMask(vx, vz);
      const wadiX = getWadiCanyonCenterX(vz);
      const distWadi = Math.abs(vx - wadiX);

      const hT = THREE.MathUtils.clamp(vy / 58.0, 0, 1);
      tmpColor.copy(colSand).lerp(colOchre, hT);
      const cliffF = THREE.MathUtils.smoothstep(slope, 0.22, 0.56);
      tmpColor.lerp(colBronze, cliffF * 0.72);

      if (distWadi < 9.5 && vz > -220 && vz < 150) {
        const wb = (1.0 - distWadi / 9.5) * (1.0 - cliffF);
        tmpColor.lerp(colWadi, wb * 0.72);
      }

      if (tMask > 0.02) {
        const flatBench = 1.0 - THREE.MathUtils.smoothstep(slope, 0.16, 0.42);
        const oasisW = tMask * flatBench * 0.90;
        const gVar = 0.5 + 0.5 * Math.sin(vx * 0.09 + vz * 0.07);
        const oasisCol = state.grassDark.clone().lerp(state.grassLight, gVar);
        tmpColor.lerp(oasisCol, oasisW);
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
      if (waterMat?.uniforms?.uTime) waterMat.uniforms.uTime.value = elapsed;
      if (state) groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
