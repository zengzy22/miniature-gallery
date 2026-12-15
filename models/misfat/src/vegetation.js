import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import {
  getHeightAt,
  getOasisTerraceMask,
  getWadiCanyonCenterX,
  isNearLevelRoad,
  isNearFalaj,
} from './terrain.js';

function seededRand(seed) {
  let s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Builds a single multi-frond Omani Date Palm (Phoenix dactylifera) prototype:
 * - Ringed curved trunk (`trunkGeo`)
 * - 9 arching palm fronds (`frondGeo`)
 * - 4 hanging golden-amber date clusters (`datesGeo`)
 */
function createDatePalmPrototype() {
  const trunkParts = [];
  const segs = 5;
  const totalH = 4.6;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const h = totalH / segs;
    const rBottom = THREE.MathUtils.lerp(0.28, 0.20, t0);
    const rTop = THREE.MathUtils.lerp(0.26, 0.18, (i + 1) / segs);
    const cyl = new THREE.CylinderGeometry(rTop, rBottom, h + 0.06, 6);
    const leanX = Math.sin(t0 * Math.PI * 0.65) * 0.22;
    cyl.translate(leanX, i * h + h * 0.5, 0);
    trunkParts.push(cyl);
  }
  const trunkGeo = BufferGeometryUtils.mergeGeometries(trunkParts, false);

  const frondParts = [];
  const crownX = 0.22;
  const crownY = 4.55;
  const frondCount = 9;
  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.18;
    const tierPitch = f % 2 === 0 ? 0.32 : 0.62;
    const bladeSegs = [
      { len: 0.95, w: 0.34, dy: 0.34, r0: 0.15 },
      { len: 1.05, w: 0.44, dy: 0.08, r0: 1.02 },
      { len: 0.95, w: 0.26, dy: -0.42, r0: 1.98 },
    ];
    for (const seg of bladeSegs) {
      const box = new THREE.BoxGeometry(seg.w, 0.10, seg.len);
      box.rotateX(tierPitch * 0.45 - seg.dy * 0.45);
      box.translate(0, crownY + seg.dy, seg.r0 + seg.len * 0.42);
      box.rotateY(yaw);
      box.translate(crownX, 0, 0);
      frondParts.push(box);
    }
  }
  const frondGeo = BufferGeometryUtils.mergeGeometries(frondParts, false);

  const dateParts = [];
  for (let d = 0; d < 4; d++) {
    const ang = (d / 4) * Math.PI * 2 + 0.4;
    const cluster = new THREE.DodecahedronGeometry(0.28, 0);
    cluster.scale(0.85, 1.35, 0.85);
    cluster.translate(crownX + Math.cos(ang) * 0.42, crownY - 0.38, Math.sin(ang) * 0.42);
    dateParts.push(cluster);
  }
  const datesGeo = BufferGeometryUtils.mergeGeometries(dateParts, false);

  return { trunkGeo, frondGeo, datesGeo };
}

function addGentleWindShader(mat, windUniforms, cacheKey) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.time;
    shader.uniforms.uWindStrength = windUniforms.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec3 _instW = vec3(0.0);
         #ifdef USE_INSTANCING
           _instW = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float _tip = smoothstep(2.0, 5.0, position.y);
         float _gust = 0.55 + 0.55 * sin(uWindTime * 0.85 + _instW.x * 0.03 + _instW.z * 0.025);
         float _sw = sin(uWindTime * 1.9 + _instW.x * 0.09 + _instW.z * 0.07) * uWindStrength * _gust * _tip;
         transformed.x += _sw;
         transformed.z += _sw * 0.55;`
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
  return mat;
}

export function buildVegetation(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'MisfatVegetation';

  const windUniforms = { time: { value: 0 }, strength: { value: 0.22 } };

  const palmTrunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: 0x6e523b, roughness: 0.93, metalness: 0.0, flatShading: true })
  );
  const palmFrondMat = applySnowCoating(
    addGentleWindShader(
      new THREE.MeshStandardMaterial({ color: 0x3b7638, roughness: 0.88, metalness: 0.0, flatShading: true }),
      windUniforms,
      'misfat-palm-fronds-v2'
    ),
    { pattern: 'foliage', coverage: 0.25, threshold: 0.62 }
  );
  const dateClusterMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: 0xd88828, roughness: 0.86, metalness: 0.0, flatShading: true })
  );
  const fruitCanopyMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: 0x4e8e3e, roughness: 0.89, metalness: 0.0, flatShading: true }),
    { pattern: 'foliage', coverage: 0.25, threshold: 0.62 }
  );
  const bananaLeafMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: 0x5ca444, roughness: 0.87, metalness: 0.0, flatShading: true }),
    { pattern: 'foliage', coverage: 0.25, threshold: 0.62 }
  );
  const desertScrubMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: 0x7c824e, roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'foliage', coverage: 0.22, threshold: 0.64 }
  );

  // Build quick building avoidance check from gisData.buildings (including synthesized houses!)
  const bldgList = (gisData?.buildings || []).filter((b) => Number.isFinite(b.cx) && Number.isFinite(b.cz));
  const isBlocked = (x, z, roadMargin = 1.65, bldgMargin = 3.2) => {
    if (isNearLevelRoad(x, z, roadMargin)) return true;
    if (isNearFalaj(x, z, 1.35)) return true;
    if (spatialMask && (spatialMask.getFlags(x, z) & (1 | 2 | 4 | 16)) !== 0) return true;
    for (let i = 0; i < bldgList.length; i++) {
      const b = bldgList[i];
      if (Math.hypot(b.cx - x, b.cz - z) < bldgMargin) return true;
    }
    return false;
  };

  const { trunkGeo, frondGeo, datesGeo } = createDatePalmPrototype();
  const palmPlacements = [];
  let seed = 17;

  // 1. Dense Date-Palm Grove across the stepped oasis terraces below Old Misfah (strictly off roads/buildings/Falaj!)
  for (let x = -30; x <= 68; x += 3.4) {
    for (let z = -34; z <= 58; z += 3.4) {
      seed++;
      const jx = x + (seededRand(seed * 1.3) - 0.5) * 2.4;
      const jz = z + (seededRand(seed * 2.7) - 0.5) * 2.4;
      const tMask = getOasisTerraceMask(jx, jz);
      if (tMask < 0.18) continue;
      if (jx > 17 && jx < 57 && jz > -54 && jz < -20) continue;
      if (isBlocked(jx, jz, 1.65, 3.3)) continue;
      if (seededRand(seed * 4.1) > 0.24 + tMask * 0.66) continue;
      palmPlacements.push({
        x: jx,
        z: jz,
        scale: 0.78 + seededRand(seed * 5.3) * 0.50,
        yaw: seededRand(seed * 6.7) * Math.PI * 2,
      });
    }
  }

  // 2. Date-Palm Ribbon along the Wadi Al-Saq canyon banks
  for (let z = -145; z <= 135; z += 5.2) {
    seed++;
    const wadiX = getWadiCanyonCenterX(z);
    for (const side of [-1, 1]) {
      if (seededRand(seed * 3.7 + side) > 0.62) continue;
      const px = wadiX + side * (4.2 + seededRand(seed * 7.1 + side) * 4.5);
      const pz = z + (seededRand(seed * 2.1 + side) - 0.5) * 2.6;
      if (isBlocked(px, pz, 1.8, 3.5)) continue;
      palmPlacements.push({
        x: px,
        z: pz,
        scale: 0.72 + seededRand(seed * 9.3 + side) * 0.44,
        yaw: seededRand(seed * 4.9 + side) * Math.PI * 2,
      });
    }
  }

  const dummy = new THREE.Object3D();
  const palmCount = Math.max(1, palmPlacements.length);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, palmTrunkMat, palmCount);
  const frondInst = new THREE.InstancedMesh(frondGeo, palmFrondMat, palmCount);
  const datesInst = new THREE.InstancedMesh(datesGeo, dateClusterMat, palmCount);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  frondInst.castShadow = true;
  frondInst.receiveShadow = true;

  palmPlacements.forEach((p, idx) => {
    const py = getHeightAt(p.x, p.z);
    dummy.position.set(p.x, py - 0.16, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    frondInst.setMatrixAt(idx, dummy.matrix);
    datesInst.setMatrixAt(idx, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  datesInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst, frondInst, datesInst);

  // 3. Understory Citrus, Pomegranate, Mango & Banana Groves inside the oasis terraces
  const fruitPlacements = [];
  const bananaPlacements = [];
  for (let x = -28; x <= 66; x += 3.8) {
    for (let z = -30; z <= 54; z += 3.8) {
      seed++;
      const jx = x + (seededRand(seed * 1.7) - 0.5) * 2.8;
      const jz = z + (seededRand(seed * 3.1) - 0.5) * 2.8;
      const tMask = getOasisTerraceMask(jx, jz);
      if (tMask < 0.28) continue;
      if (jx > 17 && jx < 57 && jz > -54 && jz < -20) continue;
      if (isBlocked(jx, jz, 1.55, 2.9)) continue;

      const r = seededRand(seed * 5.9);
      if (r < 0.44) {
        fruitPlacements.push({ x: jx, z: jz, scale: 0.72 + seededRand(seed * 7.3) * 0.58, yaw: seededRand(seed * 8.1) * Math.PI * 2 });
      } else if (r < 0.72) {
        bananaPlacements.push({ x: jx, z: jz, scale: 0.65 + seededRand(seed * 6.3) * 0.52, yaw: seededRand(seed * 9.1) * Math.PI * 2 });
      }
    }
  }

  const fruitGeo = new THREE.IcosahedronGeometry(1.15, 0);
  fruitGeo.scale(1.12, 0.78, 1.08);
  fruitGeo.translate(0, 1.25, 0);
  const fruitInst = new THREE.InstancedMesh(fruitGeo, fruitCanopyMat, Math.max(1, fruitPlacements.length));
  fruitInst.castShadow = true;
  fruitInst.receiveShadow = true;
  fruitPlacements.forEach((p, idx) => {
    dummy.position.set(p.x, getHeightAt(p.x, p.z) - 0.1, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    fruitInst.setMatrixAt(idx, dummy.matrix);
  });
  fruitInst.instanceMatrix.needsUpdate = true;
  group.add(fruitInst);

  const bananaGeo = new THREE.ConeGeometry(1.25, 1.75, 6);
  bananaGeo.rotateX(Math.PI);
  bananaGeo.translate(0, 1.05, 0);
  const bananaInst = new THREE.InstancedMesh(bananaGeo, bananaLeafMat, Math.max(1, bananaPlacements.length));
  bananaInst.castShadow = true;
  bananaInst.receiveShadow = true;
  bananaPlacements.forEach((p, idx) => {
    dummy.position.set(p.x, getHeightAt(p.x, p.z) - 0.08, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    bananaInst.setMatrixAt(idx, dummy.matrix);
  });
  bananaInst.instanceMatrix.needsUpdate = true;
  group.add(bananaInst);

  // 4. Sparse Western Hajar Mountain Acacia & Desert Scrub across the rocky canyon slopes
  const scrubPlacements = [];
  for (let i = 0; i < 480; i++) {
    seed++;
    const sx = (seededRand(seed * 1.9) - 0.5) * 620;
    const sz = (seededRand(seed * 2.3) - 0.5) * 540;
    if (getOasisTerraceMask(sx, sz) > 0.25) continue;
    if (sx > 14 && sx < 62 && sz > -58 && sz < -16) continue;
    if (isBlocked(sx, sz, 1.9, 3.8)) continue;
    scrubPlacements.push({
      x: sx,
      z: sz,
      scale: 0.45 + seededRand(seed * 4.7) * 0.65,
      yaw: seededRand(seed * 5.3) * Math.PI * 2,
    });
  }
  const scrubGeo = new THREE.DodecahedronGeometry(0.85, 0);
  scrubGeo.scale(1.25, 0.52, 1.15);
  scrubGeo.translate(0, 0.35, 0);
  const scrubInst = new THREE.InstancedMesh(scrubGeo, desertScrubMat, Math.max(1, scrubPlacements.length));
  scrubInst.castShadow = false;
  scrubInst.receiveShadow = true;
  scrubPlacements.forEach((p, idx) => {
    dummy.position.set(p.x, getHeightAt(p.x, p.z) - 0.05, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    scrubInst.setMatrixAt(idx, dummy.matrix);
  });
  scrubInst.instanceMatrix.needsUpdate = true;
  group.add(scrubInst);

  scene.add(group);

  return {
    group,
    treeCount: palmPlacements.length + fruitPlacements.length,
    shrubCount: bananaPlacements.length + scrubPlacements.length,
    stats: { palms: palmPlacements.length, fruits: fruitPlacements.length, bananas: bananaPlacements.length },
    updateSeason(state) {
      if (state.grassDark && state.grassLight) {
        palmFrondMat.color.copy(state.grassDark).lerp(state.grassMid, 0.45);
        fruitCanopyMat.color.copy(state.grassMid);
        bananaLeafMat.color.copy(state.grassLight);
      }
      if (state.weights) {
        const autumn = state.weights[2];
        dateClusterMat.color.setHex(autumn > 0.4 ? 0xe49228 : 0xc88230);
      }
    },
    updateParticles(_dt, elapsed) {
      windUniforms.time.value = elapsed * 1.45;
    },
    update(_dt, elapsed) {
      windUniforms.time.value = elapsed * 1.45;
    },
  };
}
