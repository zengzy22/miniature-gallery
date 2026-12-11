import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { getGroundHeight, getGroundSlope, isNearLevelRoad, SEA_WATER_Y } from './terrain.js';
import { STYLE_CONFIGS } from './seasons.js';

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

/**
 * Tiered Japanese Cedar (Sugi 杉) sculpted faceted crown — lush multi-tiered coastal silhouette!
 */
function createJapaneseCedarCrownGeometry(seed = 101) {
  const rand = mulberry32(seed);
  const parts = [];
  const tiers = [
    { y: 1.05, r: 0.78, h: 1.25 },
    { y: 1.82, r: 0.62, h: 1.15 },
    { y: 2.52, r: 0.42, h: 0.96 },
  ];
  for (let t = 0; t < tiers.length; t++) {
    const g = new THREE.ConeGeometry(tiers[t].r, tiers[t].h, 7, 1).toNonIndexed();
    g.rotateY(t * 0.45 + rand() * 0.4);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const jit = 0.90 + rand() * 0.20;
      pos.setXYZ(i, x * jit, y, z * jit);
    }
    g.translate(0, tiers[t].y, 0);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Chunky faceted multi-lobe Japanese Maple (Momiji) & Sakura Blossom crown!
 */
function createBroadleafCrownGeometry(seed = 202) {
  const rand = mulberry32(seed);
  const lobes = [
    [-0.44, 1.38, -0.14, 0.66],
    [0.46, 1.46, 0.08, 0.68],
    [0.04, 1.40, 0.48, 0.64],
    [-0.08, 1.80, -0.34, 0.62],
    [0.08, 1.86, 0.14, 0.70],
  ];
  const parts = [];
  for (let i = 0; i < lobes.length; i++) {
    const [lx, ly, lz, rad] = lobes[i];
    const g = new THREE.IcosahedronGeometry(rad, 0).toNonIndexed();
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      const s = 0.88 + rand() * 0.24;
      pos.setXYZ(k, x * s, y * 0.80 * s, z * s);
    }
    g.translate(lx, ly, lz);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createContactShadowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(26, 36, 28, 0.34)');
  grad.addColorStop(0.55, 'rgba(26, 36, 28, 0.15)');
  grad.addColorStop(1.0, 'rgba(26, 36, 28, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function applyFoliageWind(material, timeUniform, cacheKey) {
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uWindTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 _wInst = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           _wInst = instanceMatrix * _wInst;
         #endif
         float _wPhase = _wInst.x * 0.14 + _wInst.z * 0.11;
         float _wLift = smoothstep(0.5, 2.8, transformed.y);
         transformed.x += sin(uWindTime * 1.45 + _wPhase) * 0.075 * _wLift;
         transformed.z += cos(uWindTime * 1.18 + _wPhase * 1.3) * 0.055 * _wLift;`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Builds lush Tango Peninsula Japanese Cedar (Sugi), Coastal Black Pine,
 * Crimson Japanese Maples (Momiji), Spring Sakura Cherry Trees along Route 622 & parks,
 * forested Aoshima Island, Contact AO discs, and drifting seasonal petals/leaves/snow!
 */
export function buildIneVegetation(scene, gisData, spatialMask) {
  const rand = mulberry32(19920511);
  const group = new THREE.Group();
  group.name = 'IneCoastalVegetation';
  const bnds = gisData.meta?.bounds || { minX: -466, maxX: 466, minZ: -366, maxZ: 366 };

  const cedars = [];
  const maples = [];
  const sakuras = [];

  // Spatial hash to keep tree spacing crisp & organic (zero overlapping blobs!)
  const cellSz = 2.6;
  const occ = new Map();
  const canPlace = (x, z, minD) => {
    const cx = Math.floor(x / cellSz), cz = Math.floor(z / cellSz);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = occ.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [px, pz] of list) {
          if ((px - x) * (px - x) + (pz - z) * (pz - z) < minD * minD) return false;
        }
      }
    }
    return true;
  };
  const registerPt = (x, z) => {
    const k = `${Math.floor(x / cellSz)},${Math.floor(z / cellSz)}`;
    if (!occ.has(k)) occ.set(k, []);
    occ.get(k).push([x, z]);
  };

  // 1. Curated Sakura Cherry Trees along Route 622, Observatory park, Kaizo-ji & Ineura Park!
  const sakuraHotspots = [
    [68, -26, 12], // Funaya no Sato Observatory
    [14, -52, 11], // Ineura Park & Route 622 curve
    [-6, -46, 10], // Kaizo-ji Temple hillside
    [-34, 8, 12],  // West Funaya hillside road
    [44, -36, 10], // North bay road
    [104, 52, 12], // East bay road
    [-86, 43, 10], // Nichion-ji Temple
  ];
  for (const [hx, hz, rad] of sakuraHotspots) {
    let added = 0;
    for (let tries = 0; tries < 95 && added < 18; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 1.5 + rand() * rad;
      const x = hx + Math.cos(a) * r;
      const z = hz + Math.sin(a) * r;
      if (x < bnds.minX + 18 || x > bnds.maxX - 18 || z < bnds.minZ + 18 || z > bnds.maxZ - 18) continue;
      const f = spatialMask.getFlags(x, z);
      if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
      const gy = getGroundHeight(x, z);
      if (gy < SEA_WATER_Y + 0.55) continue;
      if (!canPlace(x, z, 2.3)) continue;
      registerPt(x, z);
      sakuras.push({ x, y: gy - 0.1, z, scale: 0.78 + rand() * 0.48, yaw: rand() * Math.PI * 2, shadeIdx: Math.floor(rand() * 100) });
      added++;
    }
  }

  // 2. Dense Tango Peninsula Hills & Forefront Aoshima Island Forest (Cedar + Japanese Maple weave!)
  const step = 5.2;
  for (let z = bnds.minZ + 12; z <= bnds.maxZ - 12; z += step) {
    for (let x = bnds.minX + 12; x <= bnds.maxX - 12; x += step) {
      const jx = x + (rand() - 0.5) * step * 0.85;
      const jz = z + (rand() - 0.5) * step * 0.85;
      const f = spatialMask.getFlags(jx, jz);
      if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(jx, jz, 1.45)) continue;

      const gy = getGroundHeight(jx, jz);
      if (gy < SEA_WATER_Y + 0.45) continue;
      const slope = getGroundSlope(jx, jz);
      if (slope > 1.25) continue;

      // Slightly tighter canopy on Aoshima Island & lush hillsides; slightly airier right behind the road
      const onAoshima = jx > -62 && jx < 2 && jz > 94 && jz < 168;
      const minSpacing = onAoshima ? 2.45 : (gy > SEA_WATER_Y + 4.0 ? 2.85 : 3.2);
      if (!canPlace(jx, jz, minSpacing)) continue;

      // Organic density gating so some natural grassy mountain clearings breathe
      const groveWave = Math.sin(jx * 0.042 + jz * 0.031) * Math.cos(jz * 0.048 - jx * 0.025);
      if (!onAoshima && groveWave < -0.58 && rand() < 0.7) continue;

      registerPt(jx, jz);
      const scale = (onAoshima ? 0.88 : 0.92) + rand() * 0.68;
      const yaw = rand() * Math.PI * 2;
      const shadeIdx = Math.floor(rand() * 100);

      // Authentic Kyoto coastal mix: ~64% Japanese Cedar/Pine, ~31% Japanese Maple, ~5% wild hillside Sakura!
      const speciesRoll = rand();
      if (speciesRoll < 0.64) {
        cedars.push({ x: jx, y: gy - 0.14, z: jz, scale, yaw, shadeIdx });
      } else if (speciesRoll < 0.95) {
        maples.push({ x: jx, y: gy - 0.14, z: jz, scale: scale * 0.94, yaw, shadeIdx });
      } else {
        sakuras.push({ x: jx, y: gy - 0.12, z: jz, scale: scale * 0.88, yaw, shadeIdx });
      }
    }
  }

  const windTime = { value: 0 };

  const cedarGeo = createJapaneseCedarCrownGeometry(303);
  const mapleGeo = createBroadleafCrownGeometry(404);
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.17, 1.25, 5);
  trunkGeo.translate(0, 0.58, 0);

  const cedarMat = applySnowCoating(
    applyFoliageWind(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, flatShading: true }), windTime, 'ine-cedar-v1'),
    { pattern: 'foliage', coverage: 0.90, threshold: 0.42 }
  );
  const mapleMat = applySnowCoating(
    applyFoliageWind(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.90, flatShading: true }), windTime, 'ine-maple-v1'),
    { pattern: 'foliage', coverage: 0.86, threshold: 0.44 }
  );
  const sakuraMat = applySnowCoating(
    applyFoliageWind(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, flatShading: true }), windTime, 'ine-sakura-v1'),
    { pattern: 'foliage', coverage: 0.85, threshold: 0.44 }
  );
  const trunkMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#6e513e', roughness: 0.95, flatShading: true }));

  const dummy = new THREE.Object3D();
  const buildSpeciesMesh = (list, geo, mat) => {
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    if (list.length > 0) group.add(inst);
    return inst;
  };

  const cedarInst = buildSpeciesMesh(cedars, cedarGeo, cedarMat);
  const mapleInst = buildSpeciesMesh(maples, mapleGeo, mapleMat);
  const sakuraInst = buildSpeciesMesh(sakuras, mapleGeo, sakuraMat);

  // Shared Trunks & Contact AO Discs for all trees
  const allTrees = [...cedars, ...maples, ...sakuras];
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, allTrees.length));
  const aoGeo = new THREE.PlaneGeometry(2.8, 2.8);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, Math.max(1, allTrees.length));
  for (let i = 0; i < allTrees.length; i++) {
    const t = allTrees[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, t.y + 0.16, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(t.scale * 0.82);
    dummy.updateMatrix();
    aoInst.setMatrixAt(i, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  aoInst.instanceMatrix.needsUpdate = true;
  if (allTrees.length > 0) group.add(trunkInst, aoInst);

  // =========================================================================
  // SEASONAL DRIFTING PARTICLES (Spring Sakura Petals / Autumn Maples / Winter Snow)
  // =========================================================================
  const P_COUNT = 340;
  const pPos = new Float32Array(P_COUNT * 3);
  const pSeed = new Float32Array(P_COUNT * 3);
  for (let i = 0; i < P_COUNT; i++) {
    pPos[i * 3] = (rand() - 0.5) * 260;
    pPos[i * 3 + 1] = SEA_WATER_Y + 4 + rand() * 44;
    pPos[i * 3 + 2] = (rand() - 0.5) * 210;
    pSeed[i * 3] = 0.6 + rand() * 0.9;
    pSeed[i * 3 + 1] = rand() * Math.PI * 2;
    pSeed[i * 3 + 2] = 0.7 + rand() * 0.8;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: '#ffc8d8',
    size: 1.55,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);

  scene.add(group);

  const tmpColA = new THREE.Color();
  const tmpColB = new THREE.Color();
  const tmpSeasonCol = new THREE.Color();
  const tmpFinal = new THREE.Color();

  function sampleSpeciesPalette(styleKey, speciesKey, shadeIdx, weights, out) {
    const pal = STYLE_CONFIGS[styleKey]?.trees?.[speciesKey] || STYLE_CONFIGS.painterly.trees[speciesKey];
    const sKeys = ['spring', 'summer', 'autumn', 'winter'];
    out.setRGB(0, 0, 0);
    for (let s = 0; s < 4; s++) {
      const w = weights[s];
      if (w < 0.001) continue;
      const arr = pal[sKeys[s]];
      tmpSeasonCol.set(arr[shadeIdx % arr.length]);
      out.r += tmpSeasonCol.r * w;
      out.g += tmpSeasonCol.g * w;
      out.b += tmpSeasonCol.b * w;
    }
  }

  function updateSeason(state) {
    trunkMat.color.copy(state.trunkColor);
    pMat.color.copy(state.particleColor);
    pMat.opacity = state.particleAlpha * (1 - state.nightFactor * 0.35);
    aoMat.opacity = 0.68 * (1 - state.nightFactor * 0.45);

    const updateList = (list, inst, speciesKey) => {
      for (let i = 0; i < list.length; i++) {
        sampleSpeciesPalette(state.fromStyleKey, speciesKey, list[i].shadeIdx, state.weights, tmpColA);
        sampleSpeciesPalette(state.toStyleKey, speciesKey, list[i].shadeIdx, state.weights, tmpColB);
        tmpFinal.copy(tmpColA).lerp(tmpColB, state.styleT);
        inst.setColorAt(i, tmpFinal);
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    };
    updateList(cedars, cedarInst, 'cedar');
    updateList(maples, mapleInst, 'maple');
    updateList(sakuras, sakuraInst, 'sakura');
  }

  function updateParticles(dt, elapsed, winterWeight, camTarget) {
    windTime.value = elapsed;
    const arr = pGeo.attributes.position.array;
    const fallSpd = THREE.MathUtils.lerp(2.4, 5.2, winterWeight);
    const swayAmp = THREE.MathUtils.lerp(2.2, 1.3, winterWeight);
    const cx = camTarget ? camTarget.x : 0;
    const cz = camTarget ? camTarget.z : 0;

    for (let i = 0; i < P_COUNT; i++) {
      const spd = pSeed[i * 3];
      const ph = pSeed[i * 3 + 1];
      let x = arr[i * 3] + Math.sin(elapsed * 0.9 + ph) * swayAmp * dt + 0.85 * dt;
      let y = arr[i * 3 + 1] - fallSpd * spd * dt;
      let z = arr[i * 3 + 2] + Math.cos(elapsed * 0.75 + ph) * swayAmp * 0.7 * dt;

      if (y < SEA_WATER_Y + 0.5) {
        y = SEA_WATER_Y + 34 + (i % 15) * 1.4;
        x = cx + ((Math.sin(i * 12.9898 + elapsed) * 43758.5453) % 1) * 130;
        z = cz + ((Math.cos(i * 78.233 + elapsed) * 19341.23) % 1) * 110;
      }
      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = z;
    }
    pGeo.attributes.position.needsUpdate = true;
  }

  return {
    group,
    stats: {
      cedarCount: cedars.length,
      mapleCount: maples.length,
      sakuraCount: sakuras.length,
      totalTrees: allTrees.length,
    },
    updateSeason,
    updateParticles,
  };
}
