import * as THREE from 'three';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { getGroundHeight } from './terrain.js';
import { createContactShadowTexture } from './surface_shaders.js';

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

function createFacetedCanopyGeometry(radius, detail, seed, squashY = 0.9) {
  const rand = mulberry32(seed);
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  const pos = raw.attributes.position;
  const offsetMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    let scale = offsetMap.get(key);
    if (scale === undefined) { scale = 0.88 + rand() * 0.24; offsetMap.set(key, scale); }
    pos.setXYZ(i, x * scale, y * scale * squashY, z * scale);
  }
  const nonIndexed = raw.toNonIndexed();
  raw.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

// Golden Color Depth Gradient: Deep Park Lawn > Medium Ancient Cypress Groves > Lightest Street Trees!
// Autumn celebrates iconic Temple of Heaven Golden Ginkgo Avenues (天坛银杏大道)!
const STREET_TREE_COLORS = {
  pastel: { spring: new THREE.Color('#a4cfa6'), summer: new THREE.Color('#93c297'), autumn: new THREE.Color('#ebd06c'), winter: new THREE.Color('#e6eef6') },
  maquette: { spring: new THREE.Color('#aec29e'), summer: new THREE.Color('#9eb58f'), autumn: new THREE.Color('#e3c878'), winter: new THREE.Color('#ecebe7') },
  painterly: { spring: new THREE.Color('#96d66e'), summer: new THREE.Color('#84c75e'), autumn: new THREE.Color('#f2cb52'), winter: new THREE.Color('#e6f1fc') },
  postcard: { spring: new THREE.Color('#acc478'), summer: new THREE.Color('#9cb86a'), autumn: new THREE.Color('#ecc055'), winter: new THREE.Color('#f0ece3') },
};

const PARK_TREE_PALETTES = {
  pastel: {
    green: {
      spring: ['#80b387', '#89bc8f', '#77aa7f'],
      summer: ['#72a67d', '#7baf85', '#699d75'],
      autumn: ['#7fa482', '#d9b562', '#8aad8a'],
      winter: ['#d0dae6', '#dae3ee', '#c6d1de'],
    },
    accent: {
      spring: ['#f5adc3', '#fac2d4', '#ec9bb5'],
      summer: ['#ea94a8', '#f2a6b8', '#df849a'],
      autumn: ['#ecc45c', '#e49a58', '#f2d474'],
      winter: ['#e4d9e4', '#ede3ed', '#dad0db'],
    },
  },
  maquette: {
    green: {
      spring: ['#90a881', '#98b088', '#879f79'],
      summer: ['#829c74', '#8aa47b', '#79936c'],
      autumn: ['#8ba17e', '#cfb268', '#95ab87'],
      winter: ['#dddcd7', '#e6e4df', '#d3d1cc'],
    },
    accent: {
      spring: ['#e8bab8', '#f0cac8', '#deaba9'],
      summer: ['#daa4a2', '#e4b2b1', '#ce9694'],
      autumn: ['#e0bc64', '#d6975c', '#e8ca7a'],
      winter: ['#e9e1de', '#f2ebe9', '#e0d8d5'],
    },
  },
  painterly: {
    green: {
      spring: ['#71b656', '#79be5d', '#69ac4f'],
      summer: ['#60a449', '#68ad50', '#589a42'],
      // Ancient evergreen cypresses mingling with golden autumn foliage!
      autumn: ['#5d9650', '#d8a83e', '#6aa358'],
      winter: ['#ccdbe9', '#d7e4f1', '#c0d0e1'],
    },
    accent: {
      // Spring lilac/peony/apricot blossoms -> Autumn radiant golden ginkgo & maple!
      spring: ['#f7a5be', '#fcbdd1', '#ef92af'],
      summer: ['#ec8094', '#f498aa', '#e16e84'],
      autumn: ['#f2c53d', '#e88b35', '#f7d65c'],
      winter: ['#e3ebf5', '#edf3fa', '#d8e2ee'],
    },
  },
  postcard: {
    green: {
      spring: ['#8aa65c', '#93af64', '#819d54'],
      summer: ['#7b9950', '#84a258', '#729049'],
      autumn: ['#789658', '#d9a446', '#85a262'],
      winter: ['#dcd6ce', '#e5dfd7', '#d2cbc3'],
    },
    accent: {
      spring: ['#ef9689', '#f7ada0', '#e48478'],
      summer: ['#e48177', '#ee958a', '#d77269'],
      autumn: ['#edb944', '#e07b3c', '#f4cc5e'],
      winter: ['#ebe1da', '#f3eae4', '#e2d7d0'],
    },
  },
};

const PARSED_PARK = {};
for (const sk of Object.keys(PARK_TREE_PALETTES)) {
  PARSED_PARK[sk] = {};
  for (const sp of ['green', 'accent']) {
    PARSED_PARK[sk][sp] = {
      spring: PARK_TREE_PALETTES[sk][sp].spring.map((h) => new THREE.Color(h)),
      summer: PARK_TREE_PALETTES[sk][sp].summer.map((h) => new THREE.Color(h)),
      autumn: PARK_TREE_PALETTES[sk][sp].autumn.map((h) => new THREE.Color(h)),
      winter: PARK_TREE_PALETTES[sk][sp].winter.map((h) => new THREE.Color(h)),
    };
  }
}

function injectWindSway(material, timeUniform, strength = 0.24) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.uniforms.uWindStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;\nvarying float vCanopyY;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyY = position.y;
         vec3 _instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           _instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float _gEnv = 0.55 + 0.55 * sin(uWindTime * 0.72 + _instPos.x * 0.022 + _instPos.z * 0.018);
         float _gust = sin(uWindTime * 1.65 + _instPos.x * 0.07 + _instPos.z * 0.055);
         float _flutter = cos(uWindTime * 2.85 + _instPos.x * 0.13 - _instPos.z * 0.11) * 0.28;
         float _swayH = smoothstep(-0.95, 0.85, position.y);
         float _sw = (_gust + _flutter) * uWindStrength * _gEnv * _swayH;
         transformed.x += _sw;
         transformed.z += _sw * 0.62;
         transformed.y -= abs(_sw) * 0.14;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vCanopyY;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float aoT = smoothstep(-1.05, 0.95, vCanopyY);
           diffuseColor.rgb *= mix(vec3(0.76, 0.89, 0.86), vec3(1.06, 1.04, 0.94), aoT);
         }`
      );
  };
  material.customProgramCacheKey = () => `tiantan-ao-wind-${strength}`;
  return material;
}

export function buildVegetation(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'TiantanCypressForests';

  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };
  const rand = mulberry32(14201010);
  const parkTrees = [];
  const streetTrees = [];

  const cellSize = 1.1;
  const cellMap = new Map();
  const cellKey = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  function hasNearby(x, z, minD) {
    const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
    const minSq = minD * minD;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = cellMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const ddx = list[i].x - x, ddz = list[i].z - z;
          if (ddx * ddx + ddz * ddz < minSq) return true;
        }
      }
    }
    return false;
  }

  function registerInHash(t) {
    const k = cellKey(t.x, t.z);
    let arr = cellMap.get(k);
    if (!arr) { arr = []; cellMap.set(k, arr); }
    arr.push(t);
  }

  // 1. Crisp 20-Face Low-Poly Street Trees lining surrounding Beijing avenues & park perimeter boulevards!
  const MAX_STREET = 11000;
  function tryPushStreet(x, z, minSpacing = 1.18) {
    if (streetTrees.length >= MAX_STREET) return false;
    if (x < bnds.minX + 5 || x > bnds.maxX - 5 || z < bnds.minZ + 5 || z > bnds.maxZ - 5) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & 27) !== 0) return false;
    if (hasNearby(x, z, minSpacing)) return false;
    const st = { x, y: getGroundHeight(x, z), z, rotY: rand() * Math.PI * 2 };
    streetTrees.push(st);
    registerInHash(st);
    return true;
  }

  for (const r of gisData.roads || []) {
    if (streetTrees.length >= MAX_STREET) break;
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && streetTrees.length < MAX_STREET; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.4) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      const cnt = Math.max(1, Math.floor(len / 1.25));
      for (let k = 0; k < cnt; k++) {
        const t = (k + 0.5) / cnt;
        const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        if (!tryPushStreet(px + nx * 1.05, pz + nz * 1.05, 1.18)) {
          tryPushStreet(px - nx * 1.05, pz - nz * 1.05, 1.18);
        }
      }
    }
  }

  // 2. Vast Dense Ancient Cypress Groves + Cohesive Ginkgo / Blossom Bouquets (古柏林海 + 百花园/银杏大道!)
  const MAX_PARK = 30000;
  const ACCENT_CENTERS = [
    // Iconic Temple of Heaven Ginkgo Avenue (North Gate -> Qinian Hall) & Hundred Flower Garden (西侧百花园)
    [-85, -62, 22], [-152, 8, 28], [-165, -24, 24], [-132, 95, 24],
    [-42, 22, 24], [-35, 92, 24], [-135, 132, 22], [-45, -45, 22],
    [95, 85, 26], [140, -90, 24],
  ];

  function isAccentPatch(x, z) {
    for (let i = 0; i < ACCENT_CENTERS.length; i++) {
      const [bx, bz, br] = ACCENT_CENTERS[i];
      const d = Math.hypot(x - bx, z - bz);
      const wob = Math.sin(x * 0.13 + i * 1.7) * 3.2 + Math.cos(z * 0.13 - i * 1.3) * 3.2;
      if (d < br + wob) return true;
    }
    return false;
  }

  function tryPushPark(x, z, species, scaleMin, scaleMax, minSpacing = 0.88) {
    if (parkTrees.length >= MAX_PARK) return false;
    if (x < bnds.minX + 4 || x > bnds.maxX - 4 || z < bnds.minZ + 4 || z > bnds.maxZ - 4) return false;
    if (spatialMask.getFlags(x, z) !== 0) return false;
    if (hasNearby(x, z, minSpacing)) return false;

    const scale = scaleMin + rand() * (scaleMax - scaleMin);
    const tree = {
      x, y: getGroundHeight(x, z), z, scale,
      rotY: rand() * Math.PI * 2,
      species,
      variant: rand() < 0.55 ? 0 : 1,
      cSeed: rand(),
      hueJitter: (rand() - 0.5) * 0.014,
      satJitter: (rand() - 0.5) * 0.05,
      litJitter: (rand() - 0.5) * 0.055,
    };
    parkTrees.push(tree);
    registerInHash(tree);
    return true;
  }

  // Dense ancient cypress groves filling Temple of Heaven Park (exact WGS-84 compound x:-228..+14, z:-88..+154)!
  for (let i = 0; i < 720 && parkTrees.length < MAX_PARK; i++) {
    const gx = -226 + rand() * 238;
    const gz = -86 + rand() * 238;
    if (spatialMask.getFlags(gx, gz) !== 0) continue;
    const rad = 5.5 + rand() * 9.5;
    const cnt = 45 + Math.floor(rand() * 55);
    for (let k = 0; k < cnt && parkTrees.length < MAX_PARK; k++) {
      const ang = rand() * Math.PI * 2;
      const rNorm = Math.pow(rand(), 0.58);
      const x = gx + Math.cos(ang) * rNorm * rad;
      const z = gz + Math.sin(ang) * rNorm * rad;
      const sp = isAccentPatch(x, z) ? (rand() < 0.93 ? 'accent' : 'green') : (rand() < 0.985 ? 'green' : 'accent');
      const boost = 1.15 - rNorm * 0.32;
      tryPushPark(x, z, sp, 0.68 * boost, 1.12 * boost, 0.85);
    }
  }

  // Surrounding Beijing parks (Longtan Park, Yongdingmen Park, neighborhood courtyards)
  const spanX = bnds.maxX - bnds.minX - 12;
  const spanZ = bnds.maxZ - bnds.minZ - 12;
  for (let i = 0; i < 650 && parkTrees.length < MAX_PARK; i++) {
    const gx = bnds.minX + 6 + rand() * spanX;
    const gz = bnds.minZ + 6 + rand() * spanZ;
    if (spatialMask.getFlags(gx, gz) !== 0) continue;
    const rad = 6.0 + rand() * 9.0;
    const cnt = 38 + Math.floor(rand() * 44);
    for (let k = 0; k < cnt && parkTrees.length < MAX_PARK; k++) {
      const ang = rand() * Math.PI * 2;
      const rNorm = Math.pow(rand(), 0.58);
      const x = gx + Math.cos(ang) * rNorm * rad;
      const z = gz + Math.sin(ang) * rNorm * rad;
      const sp = isAccentPatch(x, z) ? (rand() < 0.92 ? 'accent' : 'green') : (rand() < 0.985 ? 'green' : 'accent');
      const boost = 1.14 - rNorm * 0.3;
      tryPushPark(x, z, sp, 0.64 * boost, 1.06 * boost, 0.95);
    }
  }

  const windTimeUniform = { value: 0 };
  const trunkGeo = new THREE.CylinderGeometry(0.085, 0.14, 0.88, 5);
  trunkGeo.translate(0, 0.44, 0);
  const trunkMat = applyBoundaryFade(
    injectWindSway(new THREE.MeshStandardMaterial({ color: '#5a4332', roughness: 0.94, flatShading: true }), windTimeUniform, 0.05)
  );

  const canopyGeoA = createFacetedCanopyGeometry(0.96, 0, 101, 0.96);
  const canopyGeoB = createFacetedCanopyGeometry(0.88, 1, 209, 1.08);
  const canopyMat = applySnowCoating(
    injectWindSway(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, flatShading: true }), windTimeUniform, 0.24),
    { pattern: 'foliage', coverage: 0.85, threshold: 0.28 }
  );

  const streetCanopyGeo = new THREE.IcosahedronGeometry(0.76, 0);
  streetCanopyGeo.scale(1.0, 1.08, 1.0);
  const streetTrunkGeo = new THREE.CylinderGeometry(0.06, 0.095, 0.78, 5);
  streetTrunkGeo.translate(0, 0.39, 0);
  const streetCanopyMat = applySnowCoating(
    injectWindSway(new THREE.MeshStandardMaterial({ color: '#8ec466', roughness: 0.92, flatShading: true }), windTimeUniform, 0.19),
    { pattern: 'foliage', coverage: 0.82, threshold: 0.32 }
  );

  const dummy = new THREE.Object3D();
  const groupA = [], groupB = [];
  for (const t of parkTrees) (t.variant === 0 ? groupA : groupB).push(t);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, parkTrees.length));
  trunkInst.castShadow = false;
  trunkInst.receiveShadow = true;
  for (let i = 0; i < parkTrees.length; i++) {
    const t = parkTrees[i];
    dummy.position.set(t.x, t.y - 0.06, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.scale, t.scale * 0.95, t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;

  const canopyInstA = new THREE.InstancedMesh(canopyGeoA, canopyMat, Math.max(1, groupA.length));
  canopyInstA.castShadow = true; canopyInstA.receiveShadow = true;
  const canopyInstB = new THREE.InstancedMesh(canopyGeoB, canopyMat, Math.max(1, groupB.length));
  canopyInstB.castShadow = true; canopyInstB.receiveShadow = true;

  function setupCanopy(inst, list) {
    const meta = list.map((t) => ({ species: t.species, cSeed: t.cSeed, hueJitter: t.hueJitter, satJitter: t.satJitter, litJitter: t.litJitter }));
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x, t.y + 1.02 * t.scale, t.z);
      dummy.rotation.set((t.cSeed - 0.5) * 0.16, t.rotY, Math.sin(t.x) * 0.07);
      dummy.scale.set(t.scale, t.scale * (0.94 + t.cSeed * 0.18), t.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, PARSED_PARK.painterly[t.species].spring[0]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return meta;
  }

  const metaA = setupCanopy(canopyInstA, groupA);
  const metaB = setupCanopy(canopyInstB, groupB);

  const aoDiscGeo = new THREE.PlaneGeometry(2.3, 2.3);
  aoDiscGeo.rotateX(-Math.PI / 2);
  const aoDiscMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const aoAll = [...parkTrees, ...streetTrees];
  const aoDiscInst = new THREE.InstancedMesh(aoDiscGeo, aoDiscMat, Math.max(1, aoAll.length));
  aoDiscInst.renderOrder = 2;
  for (let i = 0; i < aoAll.length; i++) {
    const t = aoAll[i];
    const r = (t.scale || 1.0) * 1.08;
    dummy.position.set(t.x, t.y + 0.08, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, 1, r);
    dummy.updateMatrix();
    aoDiscInst.setMatrixAt(i, dummy.matrix);
  }
  aoDiscInst.instanceMatrix.needsUpdate = true;
  group.add(aoDiscInst, trunkInst, canopyInstA, canopyInstB);

  if (streetTrees.length > 0) {
    const stTrunkInst = new THREE.InstancedMesh(streetTrunkGeo, trunkMat, streetTrees.length);
    stTrunkInst.castShadow = false;
    const stCanInst = new THREE.InstancedMesh(streetCanopyGeo, streetCanopyMat, streetTrees.length);
    stCanInst.castShadow = true; stCanInst.receiveShadow = true;
    for (let i = 0; i < streetTrees.length; i++) {
      const s = streetTrees[i];
      dummy.position.set(s.x, s.y - 0.04, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stTrunkInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(s.x, s.y + 0.98, s.z);
      dummy.updateMatrix();
      stCanInst.setMatrixAt(i, dummy.matrix);
    }
    stTrunkInst.instanceMatrix.needsUpdate = true;
    stCanInst.instanceMatrix.needsUpdate = true;
    group.add(stTrunkInst, stCanInst);
  }

  // Seasonal drifting petals / golden ginkgo leaves / winter snow
  const PARTICLE_COUNT = 600;
  const petalGeo = new THREE.IcosahedronGeometry(0.24, 0);
  const petalMat = new THREE.MeshBasicMaterial({ color: '#f8bfd0', transparent: true, opacity: 0.85 });
  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PARTICLE_COUNT);
  const particles = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push({
      x: (rand() - 0.5) * 300, y: 2 + rand() * 44, z: (rand() - 0.5) * 260,
      speedY: 1.1 + rand() * 1.1, driftX: 0.9 + rand() * 0.9, driftZ: 0.4 + rand() * 0.6,
      phase: rand() * Math.PI * 2, scale: 0.72 + rand() * 0.85,
    });
  }
  group.add(petalInst);
  scene.add(group);

  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  const hslTmp = { h: 0, s: 0, l: 0 };

  function sampleParkColor(palSet, m, weights, out) {
    const [wSp, wSu, wAu, wWi] = weights;
    const cSp = palSet.spring[Math.floor(m.cSeed * palSet.spring.length) % palSet.spring.length];
    const cSu = palSet.summer[Math.floor(m.cSeed * palSet.summer.length) % palSet.summer.length];
    const cAu = palSet.autumn[Math.floor(m.cSeed * palSet.autumn.length) % palSet.autumn.length];
    const cWi = palSet.winter[Math.floor(m.cSeed * palSet.winter.length) % palSet.winter.length];
    out.setRGB(
      cSp.r * wSp + cSu.r * wSu + cAu.r * wAu + cWi.r * wWi,
      cSp.g * wSp + cSu.g * wSu + cAu.g * wAu + cWi.g * wWi,
      cSp.b * wSp + cSu.b * wSu + cAu.b * wAu + cWi.b * wWi
    );
    out.getHSL(hslTmp);
    out.setHSL(
      (hslTmp.h + m.hueJitter + 1) % 1,
      THREE.MathUtils.clamp(hslTmp.s + m.satJitter * (1 - wWi * 0.6), 0.05, 0.92),
      THREE.MathUtils.clamp(hslTmp.l + m.litJitter, 0.14, 0.88)
    );
  }

  function updateTreeColors(inst, metaList, state) {
    const palFrom = PARSED_PARK[state.fromStyleKey] || PARSED_PARK.storybook || PARSED_PARK.painterly;
    const palTo = PARSED_PARK[state.toStyleKey] || PARSED_PARK.storybook || PARSED_PARK.painterly;
    const st = state.styleT;
    for (let i = 0; i < metaList.length; i++) {
      const m = metaList[i];
      if (st >= 0.999) {
        sampleParkColor(palTo[m.species], m, state.weights, tmpA);
        inst.setColorAt(i, tmpA);
      } else {
        sampleParkColor(palFrom[m.species], m, state.weights, tmpA);
        sampleParkColor(palTo[m.species], m, state.weights, tmpB);
        tmpA.lerp(tmpB, st);
        inst.setColorAt(i, tmpA);
      }
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  return {
    group,
    treeCount: parkTrees.length,
    streetTreeCount: streetTrees.length,
    updateSeason(state) {
      updateTreeColors(canopyInstA, metaA, state);
      updateTreeColors(canopyInstB, metaB, state);
      const pFrom = STREET_TREE_COLORS[state.fromStyleKey] || STREET_TREE_COLORS.storybook || STREET_TREE_COLORS.painterly;
      const pTo = STREET_TREE_COLORS[state.toStyleKey] || STREET_TREE_COLORS.storybook || STREET_TREE_COLORS.painterly;
      const [wSp, wSu, wAu, wWi] = state.weights;
      tmpA.setRGB(
        pFrom.spring.r * wSp + pFrom.summer.r * wSu + pFrom.autumn.r * wAu + pFrom.winter.r * wWi,
        pFrom.spring.g * wSp + pFrom.summer.g * wSu + pFrom.autumn.g * wAu + pFrom.winter.g * wWi,
        pFrom.spring.b * wSp + pFrom.summer.b * wSu + pFrom.autumn.b * wAu + pFrom.winter.b * wWi
      );
      tmpB.setRGB(
        pTo.spring.r * wSp + pTo.summer.r * wSu + pTo.autumn.r * wAu + pTo.winter.r * wWi,
        pTo.spring.g * wSp + pTo.summer.g * wSu + pTo.autumn.g * wAu + pTo.winter.g * wWi,
        pTo.spring.b * wSp + pTo.summer.b * wSu + pTo.autumn.b * wAu + pTo.winter.b * wWi
      );
      streetCanopyMat.color.copy(tmpA).lerp(tmpB, state.styleT);

      petalMat.color.copy(state.particleColor);
      petalMat.opacity = state.particleAlpha;
      trunkMat.color.copy(state.trunkColor).lerp(new THREE.Color('#393c4a'), state.nightFactor * 0.52).lerp(new THREE.Color('#666260'), wWi * 0.35);
      aoDiscMat.opacity = Math.max(0.22, 0.66 * (1 - wWi * 0.45) * (1 - state.nightFactor * 0.55));
    },
    updateParticles(dt, elapsed, winterWeight = 0, focusCenter = null) {
      windTimeUniform.value = elapsed * 1.5;
      const activeCount = Math.round(220 + winterWeight * (PARTICLE_COUNT - 220));
      const fallMul = 0.85 + winterWeight * 1.45;
      const sizeMul = 0.9 + winterWeight * 0.65;
      const cx = focusCenter ? focusCenter.x : 0;
      const cz = focusCenter ? focusCenter.z : 0;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        if (i >= activeCount) { dummy.scale.setScalar(0.0001); dummy.updateMatrix(); petalInst.setMatrixAt(i, dummy.matrix); continue; }
        const p = particles[i];
        p.x += (p.driftX * (1 - winterWeight * 0.35) + Math.sin(elapsed * 1.35 + p.phase) * 1.15) * dt;
        p.z += (p.driftZ + Math.cos(elapsed * 1.05 + p.phase) * 0.75) * dt;
        p.y -= p.speedY * fallMul * dt;
        if (p.y < 0.3 || Math.abs(p.x - cx) > 125 || Math.abs(p.z - cz) > 115 || p.x < bnds.minX + 80 || p.x > bnds.maxX - 80 || p.z < bnds.minZ + 70 || p.z > bnds.maxZ - 70) {
          p.x = THREE.MathUtils.clamp(cx + (((i * 73.1) % 210) - 105), bnds.minX + 85, bnds.maxX - 85);
          p.z = THREE.MathUtils.clamp(cz + (((i * 97.7) % 190) - 95), bnds.minZ + 75, bnds.maxZ - 75);
          p.y = 24 + (i % 24);
        }
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(elapsed * 1.4 + p.phase, elapsed * 1.1 + p.phase, Math.sin(elapsed + p.phase));
        dummy.scale.set(p.scale * sizeMul, p.scale * sizeMul * (0.35 + winterWeight * 0.65), p.scale * sizeMul);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;
    },
  };
}
