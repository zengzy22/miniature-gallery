import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { getGroundHeight, getGroundSlope, getGroveCover, SEA_WATER_Y } from './terrain.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createLowScrubGeometry(radius, seed, squashY = 0.62, detail = 1) {
  const rand = mulberry32(seed);
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  const pos = raw.attributes.position;
  const offsetMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    let scale = offsetMap.get(key);
    if (scale === undefined) {
      scale = 0.82 + rand() * 0.34;
      offsetMap.set(key, scale);
    }
    const yOut = y < 0 ? y * squashY * 0.55 : y * squashY * scale;
    pos.setXYZ(i, x * scale, yOut, z * scale);
  }
  raw.computeVertexNormals();
  return raw;
}

function createCypressCrownGeometry(seed) {
  const rand = mulberry32(seed);
  const raw = new THREE.ConeGeometry(0.46, 2.75, 7, 3);
  raw.translate(0, 1.38, 0);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const hNorm = THREE.MathUtils.clamp(y / 2.75, 0, 1);
    const profile = Math.sin(Math.pow(hNorm, 0.72) * Math.PI) * 1.12 + 0.16 * (1 - hNorm);
    const jit = 0.92 + rand() * 0.16;
    pos.setXYZ(i, x * profile * jit, y, z * profile * jit);
  }
  const nonIndexed = raw.toNonIndexed();
  raw.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function createOliveCrown() {
  const lobes = [
    [-0.48, 1.44, -0.15, 0.68], [0.48, 1.56, -0.02, 0.71],
    [0.06, 1.48, 0.52, 0.66], [0.01, 1.9, -0.43, 0.67],
    [0.02, 1.95, 0.13, 0.72],
  ];
  const crowns = lobes.map(([x, y, z, radius], i) => {
    const crown = createLowScrubGeometry(radius, 807 + i * 17, 0.8, 0);
    crown.translate(x, y, z);
    return crown;
  });
  const mesh = mergeGeometries(crowns);
  for (const crown of crowns) crown.dispose();
  return mesh;
}

/**
 * Gently arched, slightly tapered coconut-palm trunk with organic lean so it never looks like a stiff stick.
 */
function createCurvedPalmTrunkGeometry(height = 2.45, baseR = 0.145, topR = 0.088, bendX = 0.30) {
  const segsY = 6;
  const radialSegs = 6;
  const vertices = [];

  const ringPoints = [];
  for (let s = 0; s <= segsY; s++) {
    const t = s / segsY;
    const y = t * height - 0.12;
    const cx = Math.pow(t, 1.45) * bendX;
    // Slight flare right at root collar
    const flare = s === 0 ? 1.24 : 1.0;
    const r = THREE.MathUtils.lerp(baseR, topR, t) * flare;
    const ring = [];
    for (let k = 0; k < radialSegs; k++) {
      const a = (k / radialSegs) * Math.PI * 2;
      ring.push([cx + Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    ringPoints.push(ring);
  }

  for (let s = 0; s < segsY; s++) {
    const r0 = ringPoints[s];
    const r1 = ringPoints[s + 1];
    for (let k = 0; k < radialSegs; k++) {
      const kn = (k + 1) % radialSegs;
      const a = r0[k], b = r0[kn], c = r1[kn], d = r1[k];
      vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted Coconut-Palm Crown with 6 or 7 clearly separated, broad, arching pointed fronds
 * featuring split/serrated coconut-palm pinnae leaflets that read unmistakably from overhead AND close-up.
 */
function createPalmCrown(frondCount = 7, seed = 101, hubX = 0.30, hubY = 2.38) {
  const rand = mulberry32(seed);
  const vertices = [];
  const colors = [];

  const pushTri = (a, b, c, shade, warmTint = 0) => {
    vertices.push(...a, ...b, ...c);
    const r = shade * (0.94 + warmTint * 0.08);
    const g = shade * 1.02;
    const bCol = shade * (0.86 - warmTint * 0.04);
    for (let i = 0; i < 3; i++) colors.push(r, g, bCol);
  };

  // Compact leafy crownshaft hub + tiny coconut cluster so center is full & grounded
  const hubGeo = new THREE.IcosahedronGeometry(0.24, 0).toNonIndexed();
  hubGeo.scale(1.15, 0.85, 1.15);
  hubGeo.translate(hubX, hubY - 0.06, 0);
  const hPos = hubGeo.attributes.position;
  for (let i = 0; i < hPos.count; i += 3) {
    pushTri(
      [hPos.getX(i), hPos.getY(i), hPos.getZ(i)],
      [hPos.getX(i + 1), hPos.getY(i + 1), hPos.getZ(i + 1)],
      [hPos.getX(i + 2), hPos.getY(i + 2), hPos.getZ(i + 2)],
      0.72,
      0.25
    );
  }
  hubGeo.dispose();

  for (let f = 0; f < frondCount; f++) {
    const baseAngle = (f * Math.PI * 2) / frondCount;
    const angle = baseAngle + (rand() - 0.5) * 0.16;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    // Alternate slightly in reach & lift so the 6-7 frond rosette has lively 3D depth
    const isUpper = f % 2 === 1;
    const reach = (isUpper ? 2.18 : 2.52) + (rand() - 0.5) * 0.18;
    const peak = (isUpper ? 0.64 : 0.48) + (rand() - 0.5) * 0.06;
    const droop = (isUpper ? 0.54 : 0.78) + (rand() - 0.5) * 0.08;
    const maxHalfWidth = (isUpper ? 0.44 : 0.50) + (rand() - 0.5) * 0.04;

    const pt = (t, across, dip = 0) => {
      const dist = t * reach;
      const archY = Math.sin(Math.min(1, t) * Math.PI * 0.86) * peak - Math.pow(Math.max(0, t), 2.2) * droop;
      return [
        hubX + cosA * dist - sinA * across,
        hubY + archY - dip,
        sinA * dist + cosA * across,
      ];
    };

    // Frond width profile: broad through the middle, tapering cleanly to a crisp pointed spear tip
    const widthAt = (t) => {
      const clamped = THREE.MathUtils.clamp(t, 0, 1);
      return maxHalfWidth * Math.sin(Math.pow(clamped, 0.72) * Math.PI) + 0.065 * (1 - clamped);
    };

    // 1. Solid V-creased central leaf spine / inner lamina (prevents any spindly gap!)
    const spineSegs = 7;
    for (let s = 0; s < spineSegs; s++) {
      const t0 = (s / spineSegs) * 0.88;
      const t1 = ((s + 1) / spineSegs) * 0.88;
      const w0 = widthAt(t0) * 0.36;
      const w1 = widthAt(t1) * 0.36;
      const d0 = w0 * 0.22;
      const d1 = w1 * 0.22;

      const c0 = pt(t0, 0, -0.02);
      const c1 = pt(t1, 0, -0.02);
      const l0 = pt(t0, -w0, d0);
      const l1 = pt(t1, -w1, d1);
      const r0 = pt(t0, w0, d0);
      const r1 = pt(t1, w1, d1);

      // Left half of central blade
      pushTri(c0, l0, l1, 0.90, 0.0);
      pushTri(c0, l1, c1, 0.95, 0.05);
      // Right half of central blade (slightly brighter for crisp dihedral sunlit ridge)
      pushTri(c0, c1, r1, 1.06, 0.12);
      pushTri(c0, r1, r0, 1.01, 0.08);
    }

    // 2. Six pairs of bold, forward-swept split coconut-palm pinnae/leaflet lobes with notched gaps!
    const lobePairs = 6;
    for (let k = 0; k < lobePairs; k++) {
      const tStart = 0.12 + k * 0.122;
      const tEnd = tStart + 0.095; // Leaves crisp ~0.027 notched split between neighboring leaflets!
      const tMid = (tStart + tEnd) * 0.5;
      const span = widthAt(tMid);
      const innerW = span * 0.30;
      const outerTipT = Math.min(1.03, tEnd + 0.095);

      for (const side of [-1, 1]) {
        const shadeBase = side > 0 ? 1.02 : 0.84;
        const innerA = pt(tStart, side * innerW * 0.85, innerW * 0.18);
        const innerB = pt(tEnd, side * innerW * 0.85, innerW * 0.18);
        const midRidge = pt(tMid + 0.035, side * span * 0.72, span * 0.26);
        const tip = pt(outerTipT, side * span * 1.04, span * 0.44);
        const trail = pt(tEnd + 0.04, side * span * 0.64, span * 0.30);

        // Two-triangle sculpted diamond-chevron leaflet lobe
        pushTri(innerA, midRidge, tip, shadeBase * 1.02, side > 0 ? 0.14 : 0.0);
        pushTri(innerA, tip, innerB, shadeBase * 0.92, side > 0 ? 0.06 : 0.0);
        pushTri(innerB, tip, trail, shadeBase * 0.82, 0.0);
      }
    }

    // 3. Sharp pointed spear-shaped frond tip (t = 0.84 .. 1.06)
    const tipBaseL = pt(0.84, -widthAt(0.84) * 0.58, 0.06);
    const tipBaseR = pt(0.84, widthAt(0.84) * 0.58, 0.06);
    const tipBaseC = pt(0.84, 0, -0.01);
    const tipApex = pt(1.06, 0, 0.14);
    pushTri(tipBaseC, tipBaseL, tipApex, 0.92, 0.04);
    pushTri(tipBaseC, tipApex, tipBaseR, 1.05, 0.14);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function createContactShadowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(34, 28, 24, 0.36)');
  grad.addColorStop(0.55, 'rgba(34, 28, 24, 0.17)');
  grad.addColorStop(1.0, 'rgba(34, 28, 24, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Restrained Arid Mediterranean Palettes + dedicated deeper forest-olive Coconut Palm palette!
const MED_PALETTES = {
  pastel: {
    scrub: {
      spring: ['#6d7b5b', '#7a8768', '#5f6d4f', '#838f73'],
      summer: ['#697457', '#757f62', '#5b664b', '#7d856a'],
      autumn: ['#7e7c5c', '#8a8362', '#6f6d51', '#918769'],
      winter: ['#879084', '#959d92', '#788276', '#a4aba2'],
    },
    cypress: {
      spring: ['#4a5e47', '#53684f', '#40523d'],
      summer: ['#445741', '#4d6149', '#3b4c38'],
      autumn: ['#475842', '#50624a', '#3d4d39'],
      winter: ['#5a695c', '#647366', '#4f5d51'],
    },
    palm: {
      spring: ['#385735', '#41623d', '#304c2e'],
      summer: ['#335130', '#3c5c38', '#2b4629'],
      autumn: ['#3b5434', '#445f3c', '#324a2c'],
      winter: ['#506152', '#5b6c5d', '#465648'],
    },
    bougainvillea: {
      spring: ['#cf6b8a', '#da7b98', '#be5c7b'],
      summer: ['#d66284', '#e07494', '#c45274'],
      autumn: ['#c77a78', '#d38a86', '#b56a68'],
      winter: ['#a98d90', '#b89da0', '#997d80'],
    },
  },
  maquette: {
    scrub: {
      spring: ['#747f63', '#808a6f', '#667156', '#8a937a'],
      summer: ['#727a60', '#7e866c', '#646c53', '#868d75'],
      autumn: ['#858063', '#918a6c', '#767157', '#999073'],
      winter: ['#969c94', '#a4aaa2', '#878e86', '#b2b6b0'],
    },
    cypress: {
      spring: ['#53634e', '#5d6e58', '#485744'],
      summer: ['#4e5e4a', '#576752', '#445240'],
      autumn: ['#52604b', '#5b6953', '#475441'],
      winter: ['#68746a', '#737f75', '#5d685f'],
    },
    palm: {
      spring: ['#445840', '#4d6248', '#3a4d37'],
      summer: ['#40543c', '#495e44', '#374933'],
      autumn: ['#47573f', '#516148', '#3d4c36'],
      winter: ['#5d6b5f', '#68766a', '#536055'],
    },
    bougainvillea: {
      spring: ['#c67486', '#d18394', '#b66577'],
      summer: ['#cc6c82', '#d77c90', '#bb5d73'],
      autumn: ['#bf817b', '#ca8f89', '#ae726c'],
      winter: ['#aa9494', '#b7a3a3', '#9c8686'],
    },
  },
  painterly: {
    scrub: {
      spring: ['#4e8238', '#629644', '#79aa50', '#3f6e2d', '#8bb65a'],
      summer: ['#457832', '#588c3e', '#6ea048', '#386328', '#80ac52'],
      autumn: ['#9b8d42', '#b38e46', '#7b8038', '#c29f50', '#8c743c'],
      winter: ['#7b8579', '#899387', '#6d776b', '#98a197'],
    },
    cypress: {
      spring: ['#3f7032', '#50843c', '#335d28', '#619446'],
      summer: ['#38662c', '#487936', '#2d5524', '#598a40'],
      autumn: ['#486c34', '#5a7e3e', '#3a592b', '#6c8e48'],
      winter: ['#4e5e50', '#58695a', '#445346'],
    },
    // Noticeably deeper, richer dark palm green compared to regular rounded olive/scrub canopies!
    palm: {
      spring: ['#255221', '#2d5d27', '#1e461b', '#35652d'],
      summer: ['#204a1d', '#285623', '#1a3f18', '#305f29'],
      autumn: ['#2c5123', '#365b29', '#24451d', '#3e632f'],
      winter: ['#415544', '#4b604e', '#384a3b'],
    },
    bougainvillea: {
      spring: ['#c95176', '#d76386', '#b54266'],
      summer: ['#d14a72', '#de5e84', '#bc3b62'],
      autumn: ['#c26968', '#d07a76', '#ae5958'],
      winter: ['#9d8084', '#ad9094', '#8d7074'],
    },
  },
  postcard: {
    scrub: {
      spring: ['#6a7752', '#77845e', '#5c6846', '#818c69'],
      summer: ['#67704c', '#747c58', '#596141', '#7d8362'],
      autumn: ['#807650', '#8e8259', '#706745', '#968760'],
      winter: ['#858b80', '#93998e', '#767d72', '#a2a79e'],
    },
    cypress: {
      spring: ['#42543a', '#4b5f42', '#384831'],
      summer: ['#3d4f35', '#46593d', '#34442d'],
      autumn: ['#435137', '#4c5b3f', '#39462f'],
      winter: ['#576456', '#626f61', '#4d594c'],
    },
    palm: {
      spring: ['#314b2d', '#3a5535', '#294025'],
      summer: ['#2d4629', '#365131', '#253b22'],
      autumn: ['#36492b', '#405433', '#2d3e24'],
      winter: ['#4d5c4c', '#576756', '#445243'],
    },
    bougainvillea: {
      spring: ['#cc5974', '#d96b84', '#b84964'],
      summer: ['#d4526f', '#e06480', '#bf435f'],
      autumn: ['#c46e68', '#d27f78', '#b05e58'],
      winter: ['#a48889', '#b39899', '#947879'],
    },
  },
};

const PARSED_MED = {};
for (const sk of Object.keys(MED_PALETTES)) {
  PARSED_MED[sk] = {};
  for (const sp of ['scrub', 'cypress', 'palm', 'bougainvillea']) {
    PARSED_MED[sk][sp] = {
      spring: MED_PALETTES[sk][sp].spring.map((h) => new THREE.Color(h)),
      summer: MED_PALETTES[sk][sp].summer.map((h) => new THREE.Color(h)),
      autumn: MED_PALETTES[sk][sp].autumn.map((h) => new THREE.Color(h)),
      winter: MED_PALETTES[sk][sp].winter.map((h) => new THREE.Color(h)),
    };
  }
}

function injectWindSway(material, timeUniform, strength = 0.24, cacheKey = 'santorini-wind', withCanopyAO = false) {
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uWindTime = timeUniform;
    shader.uniforms.uWindStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;\n${withCanopyAO ? 'varying float vCanopyLocalY;' : ''}`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         ${withCanopyAO ? 'vCanopyLocalY = position.y;' : ''}
         vec3 _instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           _instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float _rollGust = 0.55 + 0.55 * sin(uWindTime * 0.72 + _instPos.x * 0.022 + _instPos.z * 0.018);
         float _primary = sin(uWindTime * 1.65 + _instPos.x * 0.08 + _instPos.z * 0.06);
         float _rustle = cos(uWindTime * 2.85 + _instPos.x * 0.22 - _instPos.z * 0.17) * 0.28;
         float _swayH = smoothstep(-0.25, 1.15, position.y);
         float _sw = (_primary + _rustle) * _rollGust * uWindStrength * _swayH;
         transformed.x += _sw;
         transformed.z += (cos(uWindTime * 1.35 + _instPos.z * 0.08 - _instPos.x * 0.05) + _rustle * 0.55) * _rollGust * uWindStrength * 0.68 * _swayH;
         transformed.y -= abs(_sw) * 0.14;`
      );
    if (withCanopyAO) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vCanopyLocalY;`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             float _aoT = smoothstep(-0.45, 0.95, vCanopyLocalY);
             vec3 _canopyAO = mix(vec3(0.70, 0.78, 0.75), vec3(1.06, 1.04, 0.94), _aoT);
             diffuseColor.rgb *= _canopyAO;
           }`
        );
    }
  };
  material.customProgramCacheKey = () => `${cacheKey}-${strength}-${withCanopyAO ? 'ao' : 'na'}`;
  return material;
}

export function buildSantoriniVegetation(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'SantoriniMediterraneanVegetation';

  const bnds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };
  const rand = mulberry32(20260718);

  const scrubs = [];
  const cypresses = [];
  const bougainvilleas = [];

  const cellSize = 1.6;
  const cellMap = new Map();
  const cellKey = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  function hasNearby(x, z, minD) {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    const minSq = minD * minD;
    const cellRadius = Math.ceil(minD / cellSize);
    for (let dz = -cellRadius; dz <= cellRadius; dz++) {
      for (let dx = -cellRadius; dx <= cellRadius; dx++) {
        const list = cellMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const ddx = list[i].x - x;
          const ddz = list[i].z - z;
          if (ddx * ddx + ddz * ddz < minSq) return true;
        }
      }
    }
    return false;
  }

  function registerInHash(item) {
    const k = cellKey(item.x, item.z);
    let arr = cellMap.get(k);
    if (!arr) { arr = []; cellMap.set(k, arr); }
    arr.push(item);
  }

  // Keep all hero landmarks visually crisp & completely unobstructed!
  const heroClear = [
    [-38.8, -2.8, 8.8],   // Three Blue Domes
    [-78.5, 18.7, 9.8],   // Oia Byzantine Castle
    [-93.5, -7.5, 8.8],   // Windmills
    [-35.3, -17.7, 7.2],  // Panagia Platsani
    [-68.9, -7.2, 5.5],   // Naval Museum
    [-119.5, 12.0, 7.2],  // Ammoudi Bay waterfront tavernas
    [-90.7, 65.1, 9.2],   // Agios Nikolaos Islet Chapel
    [74.5, -13.6, 6.2],   // Saint George Church
  ];
  const inHeroClear = (x, z) => heroClear.some(([hx, hz, hr]) => Math.hypot(x - hx, z - hz) < hr);

  function isBareCalderaFace(x, z, slope) {
    if (slope > 0.46) return true;
    if ((z > 14 || x < -98) && slope > 0.34) return true;
    return false;
  }

  // 1. Low Drought-Tolerant Mediterranean Maquis Scrub & Olive Shrubs
  // Concentrated cleanly inside organic green parcels + forest-edge rims + curated coastal pockets!
  const MAX_SCRUBS = 4600;
  function tryPushScrub(x, z, scaleMin, scaleMax, minSpacing = 1.45, maxSlopeOverride = null) {
    if (scrubs.length >= MAX_SCRUBS) return false;
    if (x < bnds.minX + 18 || x > bnds.maxX - 18 || z < bnds.minZ + 18 || z > bnds.maxZ - 18) return false;
    const f = spatialMask.getFlags(x, z);
    if (f !== 0) return false;
    const y = getGroundHeight(x, z);
    if (y < SEA_WATER_Y + 0.65) return false;
    const slope = getGroundSlope(x, z);
    if (maxSlopeOverride !== null) {
      if (slope > maxSlopeOverride) return false;
    } else if (isBareCalderaFace(x, z, slope)) {
      return false;
    }
    if (inHeroClear(x, z)) return false;
    if (hasNearby(x, z, minSpacing)) return false;

    const scale = scaleMin + rand() * (scaleMax - scaleMin);
    const item = {
      x, y, z, scale,
      rotY: rand() * Math.PI * 2,
      variant: rand() < 0.55 ? 0 : 1,
      cSeed: rand(),
      hueJitter: (rand() - 0.5) * 0.015,
      satJitter: (rand() - 0.5) * 0.05,
      litJitter: (rand() - 0.5) * 0.06,
    };
    scrubs.push(item);
    registerInHash(item);
    return true;
  }

  // Fill expanded green parcels + lush forest-edge rims (林缘) with layered low shrubs
  for (let z = -244; z < 52; z += 2.65) {
    for (let x = -216; x < 216; x += 2.65) {
      const px = x + (rand() - 0.5) * 2.3;
      const pz = z + (rand() - 0.5) * 2.3;
      const cover = getGroveCover(px, pz);
      // Slight extra density right along the organic forest-edge band (0.14..0.62) for soft bushy rims
      const rimBoost = cover > 0.12 && cover < 0.65 ? 0.24 : 0.0;
      if (cover > 0.10 && rand() < Math.min(0.92, cover * 0.78 + rimBoost)) {
        const coastalSlopeOk = pz > 4 ? 0.88 : null;
        tryPushScrub(px, pz, 0.56, 1.02, 1.32, coastalSlopeOk);
      }
    }
  }

  // Sparse natural scrub pockets in far outer hills (outside core framed village)
  const spanX = bnds.maxX - bnds.minX - 60;
  const spanZ = bnds.maxZ - bnds.minZ - 60;
  for (let i = 0; i < 110 && scrubs.length < MAX_SCRUBS; i++) {
    const gx = bnds.minX + 30 + rand() * spanX;
    const gz = bnds.minZ + 30 + rand() * spanZ;
    // Keep core bare-earth lots cleanly un-cluttered; allow only inside parcels or far outer edges
    if (gx > -155 && gx < 175 && gz > -155 && gz < 55 && getGroveCover(gx, gz) < 0.2) continue;
    const gf = spatialMask.getFlags(gx, gz);
    if ((gf & 8) !== 0) continue;
    const gy = getGroundHeight(gx, gz);
    if (gy < SEA_WATER_Y + 1.0) continue;
    if (isBareCalderaFace(gx, gz, getGroundSlope(gx, gz))) continue;

    const rad = 5.0 + rand() * 8.5;
    const cnt = 8 + Math.floor(rand() * 12);
    for (let k = 0; k < cnt && scrubs.length < MAX_SCRUBS; k++) {
      const ang = rand() * Math.PI * 2;
      const rNorm = Math.pow(rand(), 0.68);
      tryPushScrub(gx + Math.cos(ang) * rNorm * rad, gz + Math.sin(ang) * rNorm * rad, 0.50, 0.90, 1.55);
    }
  }

  // 2. Slender Mediterranean Cypresses (vertical accents along lanes & Finikia terraces)
  const MAX_CYPRESS = 220;
  function tryPushCypress(x, z, minSpacing = 4.5) {
    if (cypresses.length >= MAX_CYPRESS) return false;
    if (x < bnds.minX + 35 || x > bnds.maxX - 35 || z < bnds.minZ + 35 || z > bnds.maxZ - 35) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & 27) !== 0) return false;
    const y = getGroundHeight(x, z);
    if (y < SEA_WATER_Y + 2.0) return false;
    if (getGroundSlope(x, z) > 0.38) return false;
    if (inHeroClear(x, z)) return false;
    if (hasNearby(x, z, minSpacing)) return false;

    const scale = 0.78 + rand() * 0.42;
    const item = {
      x, y, z, scale,
      rotY: rand() * Math.PI * 2,
      cSeed: rand(),
      hueJitter: (rand() - 0.5) * 0.012,
      satJitter: (rand() - 0.5) * 0.04,
      litJitter: (rand() - 0.5) * 0.05,
    };
    cypresses.push(item);
    registerInHash(item);
    return true;
  }

  for (const r of gisData.roads || []) {
    if (cypresses.length >= 145) break;
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && cypresses.length < 145; i += 3) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 3.5) continue;
      if (rand() > 0.35) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      const px = (ax + bx) * 0.5, pz = (az + bz) * 0.5;
      if (!tryPushCypress(px + nx * 1.65, pz + nz * 1.65, 5.6)) {
        tryPushCypress(px - nx * 1.65, pz - nz * 1.65, 5.6);
      }
    }
  }
  for (let i = 0; i < 320 && cypresses.length < MAX_CYPRESS; i++) {
    const x = -110 + rand() * 340;
    const z = -150 + rand() * 145;
    if (getGroveCover(x, z) < 0.25) continue;
    tryPushCypress(x, z, 6.4);
  }

  // 3. Cohesive Bougainvillea Courtyard Flower Clusters
  const MAX_BOUG = 135;
  const BOUG_POCKETS = [
    [-46, -8, 12], [-25, -14, 13], [-60, -10, 11], [-12, -12, 12],
    [12, -10, 12], [45, -12, 12], [70, -14, 10], [134, -12, 14],
    [-82, -12, 10],
  ];
  for (const [bx, bz, br] of BOUG_POCKETS) {
    const targetCnt = 9 + Math.floor(rand() * 7);
    let placed = 0;
    for (let tries = 0; tries < 95 && placed < targetCnt && bougainvilleas.length < MAX_BOUG; tries++) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand()) * br;
      const x = bx + Math.cos(ang) * rad;
      const z = bz + Math.sin(ang) * rad;
      const f = spatialMask.getFlags(x, z);
      if ((f & 27) !== 0) continue;
      const y = getGroundHeight(x, z);
      if (y < SEA_WATER_Y + 6.0) continue;
      if (getGroundSlope(x, z) > 0.48) continue;
      if (hasNearby(x, z, 1.9)) continue;

      const scale = 0.48 + rand() * 0.34;
      const item = {
        x, y, z, scale,
        rotY: rand() * Math.PI * 2,
        cSeed: rand(),
        hueJitter: (rand() - 0.5) * 0.016,
        satJitter: (rand() - 0.5) * 0.05,
        litJitter: (rand() - 0.5) * 0.05,
      };
      bougainvilleas.push(item);
      registerInHash(item);
      placed++;
    }
  }

  // 4. Rounded Olive Groves (strictly clustered inside crisp green parcels + curated coastal pockets!)
  const olives = [];
  const palmsA = []; // 7-frond coconut palms
  const palmsB = []; // 6-frond coconut palms

  function plantTree(list, x, z, minScale, maxScale, spacing, maxSlope, minYAboveSea = 0.95) {
    if (spatialMask.getFlags(x, z) !== 0 || inHeroClear(x, z)) return false;
    if (getGroundSlope(x, z) > maxSlope || hasNearby(x, z, spacing)) return false;
    const y = getGroundHeight(x, z);
    if (y < SEA_WATER_Y + minYAboveSea) return false;
    const side = 0.65;
    const blocked = (spatialMask.getFlags(x + side, z) | spatialMask.getFlags(x - side, z)
      | spatialMask.getFlags(x, z + side) | spatialMask.getFlags(x, z - side)) & 31;
    if (blocked) return false;
    const item = {
      x, y, z,
      scale: THREE.MathUtils.lerp(minScale, maxScale, rand()),
      rotY: rand() * Math.PI * 2,
      cSeed: rand(),
      hueJitter: (rand() - 0.5) * 0.020,
      satJitter: (rand() - 0.5) * 0.11,
      litJitter: (rand() - 0.5) * 0.06,
    };
    list.push(item);
    registerInHash(item);
    return true;
  }

  // Pack lush rounded olive canopies cleanly inside all expanded green parcels & organic forest-edge rims (林缘)
  for (let z = -244; z < 52; z += 2.55) {
    for (let x = -216; x < 216; x += 2.55) {
      const px = x + (rand() - 0.5) * 2.25;
      const pz = z + (rand() - 0.5) * 2.25;
      const cover = getGroveCover(px, pz);
      if (cover > 0.15 && rand() < Math.min(0.94, cover * 0.90 + 0.12)) {
        const slopeCap = pz > 4 ? 0.88 : 0.58;
        plantTree(olives, px, pz, 0.90, 1.68, 1.72, slopeCap, 0.80);
      }
    }
  }

  // Curated coastal tree & shrub clusters along the new coastal dirt paths, gentle slopes & harbours
  // (Enriching coastal greenery while keeping exposed volcanic cliff faces & shoreline clearly readable!)
  const coastalGroves = [
    // Ammoudi west coastal road & bluff approach
    { x: -135, z: -26, r: 8.5, trees: 6, scrubs: 9, maxSlope: 0.50 },
    { x: -131, z: -6, r: 7.5, trees: 5, scrubs: 8, maxSlope: 0.48 },
    // Southern headland gentle slopes between Ammoudi, Castle & Agios Nikolaos
    { x: -103, z: 34, r: 9.0, trees: 9, scrubs: 13, maxSlope: 0.46 },
    { x: -105, z: 45, r: 7.5, trees: 6, scrubs: 9, maxSlope: 0.42 },
    { x: -86, z: 36, r: 8.0, trees: 7, scrubs: 11, maxSlope: 0.60 },
    // Sheltered coastal path pockets along southern caldera & Armeni Bay cove (leaving dramatic bare cliffs below!)
    { x: -66, z: 24, r: 6.5, trees: 5, scrubs: 8, maxSlope: 0.96 },
    { x: -50, z: 21, r: 7.0, trees: 6, scrubs: 9, maxSlope: 0.98 },
    { x: -24, z: 16, r: 6.5, trees: 5, scrubs: 8, maxSlope: 0.95 },
    { x: -8, z: 12, r: 6.0, trees: 4, scrubs: 7, maxSlope: 0.92 },
    { x: 18, z: 12, r: 7.5, trees: 6, scrubs: 10, maxSlope: 0.85 },
    { x: 34, z: 10, r: 8.5, trees: 7, scrubs: 11, maxSlope: 0.78 },
    { x: 64, z: 11, r: 9.5, trees: 8, scrubs: 12, maxSlope: 0.78 },
    { x: 102, z: 11, r: 10.0, trees: 8, scrubs: 12, maxSlope: 0.78 },
    { x: 138, z: 34, r: 11.0, trees: 9, scrubs: 14, maxSlope: 0.48 },
  ];

  for (const cg of coastalGroves) {
    let tPlaced = 0;
    for (let tries = 0; tries < 75 && tPlaced < cg.trees; tries++) {
      const a = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * cg.r;
      const px = cg.x + Math.cos(a) * dist;
      const pz = cg.z + Math.sin(a) * dist;
      if (plantTree(olives, px, pz, 0.78, 1.32, 2.25, cg.maxSlope, 0.65)) tPlaced++;
    }
    let sPlaced = 0;
    for (let tries = 0; tries < 65 && sPlaced < cg.scrubs; tries++) {
      const a = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * (cg.r + 1.5);
      const px = cg.x + Math.cos(a) * dist;
      const pz = cg.z + Math.sin(a) * dist;
      if (tryPushScrub(px, pz, 0.48, 0.86, 1.35, cg.maxSlope)) sPlaced++;
    }
  }

  // 5. Sculpted Dark-Green Coconut Palms:
  // Placed along coastal paths & harbours, cliffside terraces, and selected village courtyards
  // (never blocking hero landmarks!).
  function tryPlantPalm(x, z, minScale = 0.96, maxScale = 1.38, spacing = 3.2, maxSlope = 0.66) {
    const targetList = rand() < 0.58 ? palmsA : palmsB;
    return plantTree(targetList, x, z, minScale, maxScale, spacing, maxSlope, 0.55);
  }

  // Guaranteed hero-visible coastal & terrace palm anchors (jittered gently to land on valid ground)
  const curatedPalmSites = [
    // Ammoudi Bay harbour approach & waterfront palms
    [-129.5, 6.2], [-125.8, 3.8], [-122.5, 6.0], [-132.5, -1.5], [-134.8, -11.5],
    // Southern headland & coastal dirt path palms (leaving rock & shoreline open!)
    [-108.5, 25.5], [-100.5, 31.5], [-93.5, 35.5], [-98.5, 48.0], [-106.5, 52.5],
    [-82.0, 42.0], [-72.5, 30.0], [-56.0, 24.5], [-42.0, 22.5], [-26.0, 19.0], [-8.0, 12.0],
    // Armeni Bay & eastern coastal trail palms
    [14.5, 13.5], [27.5, 11.2], [38.5, 11.2], [56.0, 13.0], [72.0, 14.5],
    [90.0, 12.5], [108.0, 13.5], [126.0, 22.5], [138.0, 39.0],
    // Cliffside terrace overlooks (崖边平台)
    [-104.5, 4.5], [-91.0, 10.0], [-65.0, 9.5], [-52.0, 6.5], [-21.5, 4.5],
    [2.5, 3.5], [22.0, 2.5], [52.0, 3.0],
    // Selected Oia village courtyards (街区若干庭院, clear of Blue Domes/Platsani/Castle/Windmills)
    [-84.5, -15.5], [-76.0, -2.5], [-56.0, -14.5], [-47.0, -11.0],
    [-25.5, -10.5], [-14.0, -7.5], [8.5, -9.5], [32.0, -11.0],
    [52.0, -12.5], [88.0, -14.0], [116.0, -12.5], [134.0, -18.0],
  ];

  for (const [ax, az] of curatedPalmSites) {
    const slopeLimit = az > 10 && ax > -78 && ax < 45 ? 1.02 : 0.78;
    let planted = tryPlantPalm(ax, az, 1.02, 1.38, 3.0, slopeLimit);
    if (!planted) {
      for (let tries = 0; tries < 28 && !planted; tries++) {
        const a = (tries / 28) * Math.PI * 2 + rand() * 0.4;
        const r = 1.2 + (tries / 28) * 5.2;
        planted = tryPlantPalm(ax + Math.cos(a) * r, az + Math.sin(a) * r, 0.98, 1.36, 3.0, slopeLimit);
      }
    }
  }

  // Additional scattered palm pockets on terraces, coastal benches & rural courtyard edges
  const palmPockets = [
    [-124, 16, 13, 3], [-104, 38, 14, 4], [-68, 4, 12, 3], [-48, -5, 11, 2],
    [-20, -6, 13, 3], [14, -6, 13, 3], [42, 6, 14, 4], [72, 8, 15, 4],
    [-112, -38, 16, 3], [-134, -46, 14, 3], [96, -24, 16, 3],
  ];
  for (const [x, z, radius, maxCnt] of palmPockets) {
    for (let i = 0, count = 0; i < 65 && count < maxCnt; i++) {
      const theta = rand() * Math.PI * 2;
      const distance = Math.sqrt(rand()) * radius;
      if (tryPlantPalm(x + Math.cos(theta) * distance, z + Math.sin(theta) * distance, 0.96, 1.38, 3.6, 0.66)) {
        count++;
      }
    }
  }

  // =========================================================================
  // INSTANCED MESHES (Low Draw Calls + GPU Wind Sway + Snow + Boundary Fade)
  // =========================================================================
  const windTimeUniform = { value: 0 };

  const scrubGeoA = createLowScrubGeometry(0.82, 301, 0.58);
  const scrubGeoB = createLowScrubGeometry(0.72, 419, 0.66);
  const scrubMat = applySnowCoating(
    injectWindSway(
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.91, flatShading: true }),
      windTimeUniform,
      0.16,
      'santorini-scrub-wind',
      true
    ),
    { pattern: 'foliage', coverage: 0.55, threshold: 0.45 }
  );

  const cypressTrunkGeo = new THREE.CylinderGeometry(0.055, 0.095, 0.85, 5);
  cypressTrunkGeo.translate(0, 0.4, 0);
  const trunkMat = applyBoundaryFade(
    injectWindSway(
      new THREE.MeshStandardMaterial({ color: '#6b5642', roughness: 0.94, flatShading: true }),
      windTimeUniform,
      0.06,
      'santorini-trunk-wind',
      false
    )
  );

  const cypressCrownGeo = createCypressCrownGeometry(509);
  const cypressMat = applySnowCoating(
    injectWindSway(
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, flatShading: true }),
      windTimeUniform,
      0.24,
      'santorini-cypress-wind',
      true
    ),
    { pattern: 'foliage', coverage: 0.62, threshold: 0.38 }
  );

  const bougGeo = createLowScrubGeometry(0.68, 709, 0.64);
  const bougMat = applySnowCoating(
    injectWindSway(
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, flatShading: true }),
      windTimeUniform,
      0.16,
      'santorini-boug-wind',
      true
    ),
    { pattern: 'foliage', coverage: 0.48, threshold: 0.46 }
  );

  const dummy = new THREE.Object3D();
  const scrubA = [], scrubB = [];
  for (const s of scrubs) (s.variant === 0 ? scrubA : scrubB).push(s);

  const scrubInstA = new THREE.InstancedMesh(scrubGeoA, scrubMat, Math.max(1, scrubA.length));
  scrubInstA.castShadow = true;
  scrubInstA.receiveShadow = true;
  const scrubInstB = new THREE.InstancedMesh(scrubGeoB, scrubMat, Math.max(1, scrubB.length));
  scrubInstB.castShadow = true;
  scrubInstB.receiveShadow = true;

  function setupScrubInst(inst, list, yLift = 0.24) {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      dummy.position.set(s.x, s.y + yLift * s.scale, s.z);
      dummy.rotation.set((s.cSeed - 0.5) * 0.14, s.rotY, Math.sin(s.x) * 0.08);
      dummy.scale.set(s.scale, s.scale * (0.88 + s.cSeed * 0.22), s.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, PARSED_MED.painterly.scrub.spring[0]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }
  setupScrubInst(scrubInstA, scrubA, 0.24);
  setupScrubInst(scrubInstB, scrubB, 0.22);
  if (scrubA.length > 0) group.add(scrubInstA);
  if (scrubB.length > 0) group.add(scrubInstB);

  const cypressTrunkInst = new THREE.InstancedMesh(cypressTrunkGeo, trunkMat, Math.max(1, cypresses.length));
  cypressTrunkInst.castShadow = false;
  cypressTrunkInst.receiveShadow = true;
  const cypressCrownInst = new THREE.InstancedMesh(cypressCrownGeo, cypressMat, Math.max(1, cypresses.length));
  cypressCrownInst.castShadow = true;
  cypressCrownInst.receiveShadow = true;
  for (let i = 0; i < cypresses.length; i++) {
    const c = cypresses[i];
    dummy.position.set(c.x, c.y - 0.14, c.z);
    dummy.rotation.set(0, c.rotY, 0);
    dummy.scale.set(c.scale, c.scale, c.scale);
    dummy.updateMatrix();
    cypressTrunkInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(c.x, c.y + 0.52 * c.scale, c.z);
    dummy.scale.set(c.scale, c.scale * (0.95 + c.cSeed * 0.25), c.scale);
    dummy.updateMatrix();
    cypressCrownInst.setMatrixAt(i, dummy.matrix);
    cypressCrownInst.setColorAt(i, PARSED_MED.painterly.cypress.spring[0]);
  }
  cypressTrunkInst.instanceMatrix.needsUpdate = true;
  cypressCrownInst.instanceMatrix.needsUpdate = true;
  if (cypressCrownInst.instanceColor) cypressCrownInst.instanceColor.needsUpdate = true;
  if (cypresses.length > 0) group.add(cypressTrunkInst, cypressCrownInst);

  const bougInst = new THREE.InstancedMesh(bougGeo, bougMat, Math.max(1, bougainvilleas.length));
  bougInst.castShadow = true;
  bougInst.receiveShadow = true;
  for (let i = 0; i < bougainvilleas.length; i++) {
    const b = bougainvilleas[i];
    dummy.position.set(b.x, b.y + 0.25 * b.scale, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(b.scale * 1.15, b.scale * 0.85, b.scale * 1.15);
    dummy.updateMatrix();
    bougInst.setMatrixAt(i, dummy.matrix);
    bougInst.setColorAt(i, PARSED_MED.painterly.bougainvillea.spring[0]);
  }
  bougInst.instanceMatrix.needsUpdate = true;
  if (bougInst.instanceColor) bougInst.instanceColor.needsUpdate = true;
  if (bougainvilleas.length > 0) group.add(bougInst);

  function addTreeInstances(list, canopyGeo, trunkGeo, mat) {
    if (list.length === 0) return null;
    const stems = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    stems.castShadow = true;
    stems.receiveShadow = true;
    const crowns = new THREE.InstancedMesh(canopyGeo, mat, list.length);
    crowns.castShadow = true;
    crowns.receiveShadow = true;
    for (const [i, tree] of list.entries()) {
      dummy.position.set(tree.x, tree.y - 0.06, tree.z);
      dummy.rotation.set(0, tree.rotY, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
      crowns.setColorAt(i, PARSED_MED.painterly.palm.summer[0]);
    }
    stems.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    group.add(stems, crowns);
    return crowns;
  }

  const palmMat = applySnowCoating(
    injectWindSway(
      new THREE.MeshStandardMaterial({
        color: '#ffffff', vertexColors: true, roughness: 0.86, side: THREE.DoubleSide, flatShading: true,
      }),
      windTimeUniform, 0.11, 'santorini-palm-wind-v3', false
    ),
    { pattern: 'foliage', coverage: 0.50, threshold: 0.48 }
  );

  const oliveTrunkGeo = new THREE.CylinderGeometry(0.07, 0.12, 1.65, 6);
  oliveTrunkGeo.translate(0, 1.65 * 0.5 - 0.05, 0);
  const oliveCrowns = addTreeInstances(olives, createOliveCrown(), oliveTrunkGeo, scrubMat);

  const palmTrunkA = createCurvedPalmTrunkGeometry(2.45, 0.15, 0.09, 0.30);
  const palmTrunkB = createCurvedPalmTrunkGeometry(2.28, 0.145, 0.085, 0.24);
  const palmCrownsA = addTreeInstances(palmsA, createPalmCrown(7, 101, 0.30, 2.34), palmTrunkA, palmMat);
  const palmCrownsB = addTreeInstances(palmsB, createPalmCrown(6, 203, 0.24, 2.18), palmTrunkB, palmMat);

  // 6. Single-draw-call Ground Contact Shadow AO Discs under Trees & Palms
  const aoTargets = [...cypresses, ...bougainvilleas, ...olives, ...palmsA, ...palmsB];
  if (aoTargets.length > 0) {
    const aoGeo = new THREE.PlaneGeometry(2.2, 2.2);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoTargets.length);
    for (let i = 0; i < aoTargets.length; i++) {
      const a = aoTargets[i];
      dummy.position.set(a.x, a.y + 0.08, a.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(a.scale, 1, a.scale);
      dummy.updateMatrix();
      aoInst.setMatrixAt(i, dummy.matrix);
    }
    aoInst.instanceMatrix.needsUpdate = true;
    group.add(aoInst);
  }

  // 7. Gentle Aegean Sea-Breeze Seasonal Particles
  const PARTICLE_COUNT = 320;
  const petalGeo = new THREE.IcosahedronGeometry(0.18, 0);
  const petalMat = new THREE.MeshBasicMaterial({ color: '#f3b7c8', transparent: true, opacity: 0.45 });
  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PARTICLE_COUNT);
  const particles = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push({
      x: -140 + rand() * 280,
      y: 12 + rand() * 38,
      z: -90 + rand() * 160,
      speedY: 0.55 + rand() * 0.65,
      driftX: 1.1 + rand() * 0.9,
      driftZ: 0.45 + rand() * 0.55,
      phase: rand() * Math.PI * 2,
      scale: 0.65 + rand() * 0.75,
    });
  }
  group.add(petalInst);
  scene.add(group);

  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  const hslTmp = { h: 0, s: 0, l: 0 };

  function samplePalette(palSet, item, weights, out) {
    const [wSp, wSu, wAu, wWi] = weights;
    const cSp = palSet.spring[Math.floor(item.cSeed * palSet.spring.length) % palSet.spring.length];
    const cSu = palSet.summer[Math.floor(item.cSeed * palSet.summer.length) % palSet.summer.length];
    const cAu = palSet.autumn[Math.floor(item.cSeed * palSet.autumn.length) % palSet.autumn.length];
    const cWi = palSet.winter[Math.floor(item.cSeed * palSet.winter.length) % palSet.winter.length];
    out.setRGB(
      cSp.r * wSp + cSu.r * wSu + cAu.r * wAu + cWi.r * wWi,
      cSp.g * wSp + cSu.g * wSu + cAu.g * wAu + cWi.g * wWi,
      cSp.b * wSp + cSu.b * wSu + cAu.b * wAu + cWi.b * wWi
    );
    out.getHSL(hslTmp);
    out.setHSL(
      (hslTmp.h + item.hueJitter + 1) % 1,
      THREE.MathUtils.clamp(hslTmp.s + item.satJitter * (1 - wWi * 0.5), 0.04, 0.85),
      THREE.MathUtils.clamp(hslTmp.l + item.litJitter, 0.12, 0.82)
    );
  }

  function updateInstColors(inst, list, species, state) {
    if (!inst || list.length === 0) return;
    const medFrom = PARSED_MED[state.fromStyleKey] || PARSED_MED.storybook || PARSED_MED.painterly;
    const medTo = PARSED_MED[state.toStyleKey] || PARSED_MED.storybook || PARSED_MED.painterly;
    const palFrom = medFrom[species];
    const palTo = medTo[species];
    const st = state.styleT;
    for (let i = 0; i < list.length; i++) {
      if (st >= 0.999) {
        samplePalette(palTo, list[i], state.weights, tmpA);
        inst.setColorAt(i, tmpA);
      } else {
        samplePalette(palFrom, list[i], state.weights, tmpA);
        samplePalette(palTo, list[i], state.weights, tmpB);
        tmpA.lerp(tmpB, st);
        inst.setColorAt(i, tmpA);
      }
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  return {
    group,
    stats: {
      scrubs: scrubs.length,
      olives: olives.length,
      palms: palmsA.length + palmsB.length,
      cypresses: cypresses.length,
      bougainvilleas: bougainvilleas.length,
    },
    updateSeason(state) {
      updateInstColors(oliveCrowns, olives, 'scrub', state);
      updateInstColors(palmCrownsA, palmsA, 'palm', state);
      updateInstColors(palmCrownsB, palmsB, 'palm', state);
      if (scrubA.length > 0) updateInstColors(scrubInstA, scrubA, 'scrub', state);
      if (scrubB.length > 0) updateInstColors(scrubInstB, scrubB, 'scrub', state);
      if (cypresses.length > 0) updateInstColors(cypressCrownInst, cypresses, 'cypress', state);
      if (bougainvilleas.length > 0) updateInstColors(bougInst, bougainvilleas, 'bougainvillea', state);

      petalMat.color.copy(state.particleColor);
      const isWin = state.weights[3];
      petalMat.opacity = state.particleAlpha * (0.28 + isWin * 0.72) * (1 - state.nightFactor * 0.65);
      trunkMat.color
        .copy(state.trunkColor)
        .lerp(new THREE.Color('#3b3e4c'), state.nightFactor * 0.5);
    },
    updateParticles(dt, elapsed, winterWeight = 0, focusCenter = null) {
      windTimeUniform.value = elapsed * 1.5;
      const activeCount = Math.round(130 + winterWeight * (PARTICLE_COUNT - 130));
      const fallMul = 0.72 + winterWeight * 1.35;
      const sizeMul = 0.85 + winterWeight * 0.55;
      const cx = focusCenter ? focusCenter.x : -45;
      const cz = focusCenter ? focusCenter.z : -5;
      const baseAlt = focusCenter ? focusCenter.y : 18;

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        if (i >= activeCount) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          petalInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const p = particles[i];
        p.y -= p.speedY * fallMul * dt;
        p.x += (p.driftX + Math.sin(elapsed * 0.9 + p.phase) * 0.65) * dt;
        p.z += (p.driftZ + Math.cos(elapsed * 0.75 + p.phase) * 0.45) * dt;
        if (p.y < baseAlt - 14) {
          p.y = baseAlt + 28 + rand() * 14;
          p.x = cx + (rand() - 0.5) * 190;
          p.z = cz + (rand() - 0.5) * 150;
        }
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(elapsed + p.phase, elapsed * 0.7 + p.phase, 0);
        dummy.scale.setScalar(p.scale * sizeMul);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;
    },
  };
}
