import * as THREE from 'three';
import { getGroundHeight, LAKE_WATER_Y } from './terrain.js';
import { applyBoundaryFade } from './snow.js';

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

function createWarmGlowPoolTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 226, 162, 0.50)');
  grad.addColorStop(0.18, 'rgba(255, 196, 112, 0.34)');
  grad.addColorStop(0.42, 'rgba(248, 158, 72, 0.16)');
  grad.addColorStop(0.72, 'rgba(235, 122, 44, 0.05)');
  grad.addColorStop(1.0, 'rgba(230, 108, 34, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingSpillTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 218, 154, 0.24)');
  grad.addColorStop(0.28, 'rgba(255, 190, 110, 0.16)');
  grad.addColorStop(0.6, 'rgba(240, 150, 74, 0.065)');
  grad.addColorStop(0.86, 'rgba(225, 122, 52, 0.015)');
  grad.addColorStop(1.0, 'rgba(220, 110, 40, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSilkyFlowingFurLockGeometry() {
  const segsY = 4, sides = 4, len = 0.34;
  const pos = [], along = [];
  const ring = (t) => {
    const y = t * len;
    const profile = t < 0.2 ? 0.85 + t * 1.1 : Math.pow(1 - (t - 0.2) / 0.8, 0.85);
    const rx = Math.max(0.003, 0.036 * profile);
    const rz = Math.max(0.002, 0.017 * profile);
    const bendZ = -0.055 * t * t;
    const pts = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      pts.push([Math.cos(a) * rx, y, bendZ + Math.sin(a) * rz]);
    }
    return pts;
  };
  const rings = [];
  for (let i = 0; i <= segsY; i++) rings.push(ring(i / segsY));
  for (let i = 0; i < segsY; i++) {
    const t0 = i / segsY, t1 = (i + 1) / segsY;
    const r0 = rings[i], r1 = rings[i + 1];
    for (let s = 0; s < sides; s++) {
      const sn = (s + 1) % sides;
      const a = r0[s], b = r0[sn], c = r1[sn], d = r1[s];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      along.push(t0, t0, t1, t0, t1, t1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  geo.computeVertexNormals();
  return geo;
}

function createSilkyPikachuMascot(furTimeUniform, walkPhaseUniform) {
  const rand = mulberry32(20261209);
  const walker = new THREE.Group();
  walker.name = 'WestLakeSilkyPikachu';
  const bodyRig = new THREE.Group();
  walker.add(bodyRig);

  const goldenSkinMat = new THREE.MeshStandardMaterial({ color: '#fad038', roughness: 0.90, metalness: 0.0 });
  const earTipMat = new THREE.MeshStandardMaterial({ color: '#27211d', roughness: 0.92, metalness: 0.0 });
  const brownAccentMat = new THREE.MeshStandardMaterial({ color: '#7d4d25', roughness: 0.91, metalness: 0.0 });
  const pawMat = new THREE.MeshStandardMaterial({ color: '#ffd94a', roughness: 0.88, metalness: 0.0 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1a1514', roughness: 0.14, metalness: 0.05 });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const cheekMat = new THREE.MeshStandardMaterial({ color: '#f24b44', roughness: 0.84, metalness: 0.0 });

  function makeFoot(side) {
    const fg = new THREE.Group();
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), pawMat);
    foot.scale.set(0.85, 0.56, 1.48); foot.castShadow = true;
    fg.add(foot); fg.position.set(side * 0.2, 0.09, 0.08);
    return fg;
  }
  const leftFoot = makeFoot(-1), rightFoot = makeFoot(1);
  bodyRig.add(leftFoot, rightFoot);

  const charGroup = new THREE.Group();
  bodyRig.add(charGroup);

  const torsoCore = new THREE.Mesh(new THREE.SphereGeometry(0.50, 28, 20), goldenSkinMat);
  torsoCore.scale.set(0.96, 1.08, 0.94); torsoCore.position.set(0, 0.62, 0); torsoCore.castShadow = true;
  const headCore = new THREE.Mesh(new THREE.SphereGeometry(0.46, 28, 20), goldenSkinMat);
  headCore.scale.set(1.10, 0.96, 1.02); headCore.position.set(0, 1.24, 0.04); headCore.castShadow = true;
  charGroup.add(torsoCore, headCore);

  const strandGeo = createSilkyFlowingFurLockGeometry();
  const furMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.87, metalness: 0.0 });
  furMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurTime = furTimeUniform;
    shader.uniforms.uWalkPhase = walkPhaseUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aAlong;\nuniform float uFurTime;\nuniform float uWalkPhase;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float tipMask = aAlong * aAlong;
         float fId = float(gl_InstanceID) * 0.17;
         float flowWave = sin(uFurTime * 5.6 - position.y * 12.0 + fId);
         float crossWave = cos(uFurTime * 4.2 - position.y * 8.5 + fId * 0.63);
         float hopTrail = sin(uWalkPhase) * 0.036;
         transformed.x += crossWave * 0.024 * tipMask;
         transformed.z += (-0.032 + flowWave * 0.026 + hopTrail) * tipMask;
         transformed.y += abs(sin(uWalkPhase)) * 0.018 * tipMask;`
      );
  };
  furMat.customProgramCacheKey = () => 'westlake-silky-pikachu-v1';

  const dummy = new THREE.Object3D(), upVec = new THREE.Vector3(0, 1, 0), normVec = new THREE.Vector3();
  const flowTarget = new THREE.Vector3(0, -0.78, -0.62).normalize(), tangVec = new THREE.Vector3(), dirVec = new THREE.Vector3();
  const qAlign = new THREE.Quaternion(), qJit = new THREE.Quaternion(), eulerJit = new THREE.Euler();
  const cSunGold = new THREE.Color('#ffd83b'), cWarmGold = new THREE.Color('#f5be28'), cCreamYellow = new THREE.Color('#fff096');
  const cHoneyShade = new THREE.Color('#e6a21e'), cBackStripe = new THREE.Color('#8a5426'), cCharcoalTip = new THREE.Color('#28221e'), tmpCol = new THREE.Color();

  const TORSO_STRANDS = 5200, HEAD_STRANDS = 4000;
  const bodyFurInst = new THREE.InstancedMesh(strandGeo, furMat, TORSO_STRANDS + HEAD_STRANDS);
  bodyFurInst.castShadow = true; bodyFurInst.receiveShadow = true;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  let sIdx = 0;

  function placeCombedLock(inst, idx, px, py, pz, nx, ny, nz, lenSc, widSc, col, customFlow = null) {
    normVec.set(nx, ny, nz).normalize();
    const gFlow = customFlow || flowTarget;
    tangVec.copy(gFlow).addScaledVector(normVec, -gFlow.dot(normVec));
    if (tangVec.lengthSq() < 0.0005) tangVec.set(0, -0.3, -0.95);
    tangVec.normalize();
    dirVec.copy(tangVec).multiplyScalar(0.84).addScaledVector(normVec, 0.16).normalize();
    qAlign.setFromUnitVectors(upVec, dirVec);
    eulerJit.set((rand() - 0.5) * 0.18, (rand() - 0.5) * 0.22, (rand() - 0.5) * 0.18);
    qJit.setFromEuler(eulerJit);
    dummy.position.set(px, py, pz); dummy.quaternion.copy(qAlign).multiply(qJit); dummy.scale.set(widSc, lenSc, widSc); dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix); inst.setColorAt(idx, col);
  }

  for (let i = 0; i < TORSO_STRANDS; i++) {
    const yNorm = 1 - ((i + 0.5) / TORSO_STRANDS) * 2, rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm)), th = goldenAngle * i;
    const nx = Math.cos(th) * rRing, ny = yNorm, nz = Math.sin(th) * rRing;
    const onBackStripe = nz < -0.45 && Math.abs(nx) < 0.62 && (Math.abs(ny - 0.18) < 0.11 || Math.abs(ny + 0.2) < 0.11);
    const bellyMask = Math.max(0, nz) * Math.max(0, 1 - Math.abs(ny + 0.08) * 1.45) * (1 - Math.abs(nx) * 1.1);
    if (onBackStripe) tmpCol.copy(cBackStripe).multiplyScalar(0.92 + rand() * 0.16);
    else if (bellyMask > 0.38) tmpCol.copy(cSunGold).lerp(cCreamYellow, Math.min(1, (bellyMask - 0.38) * 1.35));
    else if (ny < -0.35) tmpCol.copy(cWarmGold).lerp(cHoneyShade, rand() * 0.45);
    else tmpCol.copy(cSunGold).lerp(cWarmGold, rand() * 0.55);
    tmpCol.multiplyScalar(0.95 + rand() * 0.1);
    placeCombedLock(bodyFurInst, sIdx++, nx * 0.47, 0.62 + ny * 0.53, nz * 0.46, nx, ny, nz, (nz < -0.15 ? 1.15 : 0.85) + rand() * 0.48, 0.88 + rand() * 0.34, tmpCol);
  }
  for (let i = 0; i < HEAD_STRANDS; i++) {
    const yNorm = 1 - ((i + 0.5) / HEAD_STRANDS) * 2, rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm)), th = goldenAngle * i;
    const nx = Math.cos(th) * rRing, ny = yNorm, nz = Math.sin(th) * rRing;
    const nearFace = nz > 0.36 && Math.hypot(nx * 0.95, (ny + 0.02) * 1.1) < 0.72;
    const headFlow = new THREE.Vector3(nx * 0.25, -0.78, -0.62).normalize();
    tmpCol.copy(cSunGold).lerp(ny > 0.55 ? cCreamYellow : cWarmGold, rand() * 0.4);
    placeCombedLock(bodyFurInst, sIdx++, nx * 0.495, 1.24 + ny * 0.43, 0.04 + nz * 0.46, nx, ny, nz, nearFace ? 0.26 + rand() * 0.1 : (nz < 0 ? 1.12 : 0.78) + rand() * 0.44, nearFace ? 0.65 : 0.86 + rand() * 0.32, tmpCol, headFlow);
  }
  bodyFurInst.instanceMatrix.needsUpdate = true; bodyFurInst.instanceColor.needsUpdate = true;
  charGroup.add(bodyFurInst);

  const earFlowUpBack = new THREE.Vector3(0, 0.55, -0.82).normalize();
  function makePikachuEar(side) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.27, 1.56, 0.02); earPivot.rotation.set(-0.18, 0, -side * 0.56);
    const lowerEar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.14, 0.54, 14), goldenSkinMat);
    lowerEar.scale.set(1, 1, 0.78); lowerEar.position.y = 0.27; lowerEar.castShadow = true;
    const upperTip = new THREE.Mesh(new THREE.ConeGeometry(0.096, 0.32, 14), earTipMat);
    upperTip.scale.set(1, 1, 0.78); upperTip.position.y = 0.70; upperTip.castShadow = true;
    earPivot.add(lowerEar, upperTip);
    const EAR_COUNT = 800;
    const earFur = new THREE.InstancedMesh(strandGeo, furMat, EAR_COUNT);
    earFur.castShadow = true;
    for (let i = 0; i < EAR_COUNT; i++) {
      const t = (i + 0.5) / EAR_COUNT, a = goldenAngle * i;
      const r = t < 0.65 ? 0.135 - t * 0.062 : 0.095 * (1 - (t - 0.65) / 0.35);
      tmpCol.copy(t > 0.64 ? cCharcoalTip : cSunGold).lerp(t > 0.64 ? cCharcoalTip : cWarmGold, rand() * 0.35);
      placeCombedLock(earFur, i, Math.cos(a) * r, t * 0.82, Math.sin(a) * r * 0.76, Math.cos(a), 0.15, Math.sin(a), 0.55 + (1 - t) * 0.45, 0.72, tmpCol, earFlowUpBack);
    }
    earFur.instanceMatrix.needsUpdate = true; earFur.instanceColor.needsUpdate = true;
    earPivot.add(earFur);
    return earPivot;
  }
  const leftEar = makePikachuEar(-1), rightEar = makePikachuEar(1);
  charGroup.add(leftEar, rightEar);

  const eyeGeo = new THREE.SphereGeometry(0.092, 18, 14), catchBig = new THREE.SphereGeometry(0.035, 10, 8), catchSmall = new THREE.SphereGeometry(0.015, 8, 6), cheekGeo = new THREE.SphereGeometry(0.115, 16, 12);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat); eye.position.set(side * 0.195, 1.30, 0.475); eye.scale.set(0.95, 1.12, 0.72); charGroup.add(eye);
    const c1 = new THREE.Mesh(catchBig, catchMat); c1.position.set(side * 0.195 + 0.025, 1.34, 0.54);
    const c2 = new THREE.Mesh(catchSmall, catchMat); c2.position.set(side * 0.195 - 0.028, 1.265, 0.535);
    const cheek = new THREE.Mesh(cheekGeo, cheekMat); cheek.scale.set(1.05, 0.96, 0.42); cheek.position.set(side * 0.33, 1.155, 0.445); cheek.rotation.y = side * 0.34;
    charGroup.add(c1, c2, cheek);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.032, 3), eyeMat); nose.rotation.x = Math.PI; nose.position.set(0, 1.225, 0.53); charGroup.add(nose);
  for (const side of [-1, 1]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 8, 14, Math.PI), eyeMat); arc.rotation.z = Math.PI; arc.position.set(side * 0.052, 1.165, 0.515); charGroup.add(arc);
  }
  const armGeo = new THREE.SphereGeometry(0.13, 12, 10);
  const leftArm = new THREE.Mesh(armGeo, pawMat); leftArm.position.set(-0.44, 0.78, 0.28); leftArm.scale.set(0.85, 0.75, 1.35); leftArm.rotation.y = 0.35; leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, pawMat); rightArm.position.set(0.44, 0.78, 0.28); rightArm.scale.set(0.85, 0.75, 1.35); rightArm.rotation.y = -0.35; rightArm.castShadow = true;
  charGroup.add(leftArm, rightArm);

  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0.44, -0.44);
  const tSeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.14), brownAccentMat); tSeg1.position.set(0, 0.12, -0.09); tSeg1.rotation.x = -0.68;
  const tSeg2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.32, 0.18), goldenSkinMat); tSeg2.position.set(0, 0.30, -0.14); tSeg2.rotation.x = 0.42;
  const tSeg3 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.54, 0.34), goldenSkinMat); tSeg3.position.set(0, 0.62, -0.30); tSeg3.rotation.x = -0.58;
  tailPivot.add(tSeg1, tSeg2, tSeg3); charGroup.add(tailPivot);

  const walkerLanternMat = new THREE.MeshBasicMaterial({ color: '#ffe082', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const lanternHalo = new THREE.Mesh(new THREE.CircleGeometry(1.85, 18), walkerLanternMat);
  lanternHalo.rotation.x = -Math.PI / 2; lanternHalo.position.y = 0.08; walker.add(lanternHalo);

  walker.scale.setScalar(2.9);
  return { root: walker, bodyRig, charGroup, leftFoot, rightFoot, leftArm, rightArm, leftEar, rightEar, tailPivot, walkerLanternMat };
}

/**
 * Miniature West Lake Painted Pleasure Boat (西湖画舫!)
 */
function createPaintedPleasureBoat(lanternMats) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: '#6b452c', roughness: 0.90, metalness: 0.0, flatShading: true });
  const cabinMat = new THREE.MeshStandardMaterial({ color: '#b83c34', roughness: 0.90, metalness: 0.0, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#46505c', roughness: 0.91, metalness: 0.0, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#e5ba52', roughness: 0.84, metalness: 0.04, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ color: '#7a5a3a', emissive: '#ffbf58', emissiveIntensity: 0.1, roughness: 0.85 });
  lanternMats.push(glowMat);

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 3.3), hullMat); hull.position.y = 0.17; hull.castShadow = true;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.0, 4), hullMat); bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.position.set(0, 0.22, 2.0);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 1.85), glowMat); cabin.position.y = 0.62;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 2.25), roofMat); roof.position.y = 1.04; roof.castShadow = true;
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 2.35), goldMat); ridge.position.y = 1.18;
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), cabinMat); lantern.position.set(0, 0.96, 1.35);
  g.add(hull, bow, cabin, roof, ridge, lantern);
  g.scale.setScalar(1.15);
  return g;
}

export function buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors) {
  const group = new THREE.Group();
  group.name = 'WestLakePropsBoatsAndWalker';
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };
  const rand = mulberry32(1089);

  // 1. Dense Soft Lakeside Streetlamps (白堤/苏堤/北山街/南山路/湖滨路) + Night Spill!
  const lampCoords = [];
  const spacing = 5.4;
  const gMap = new Map();
  const tryLamp = (x, z, minD = 5.0) => {
    if (lampCoords.length >= 2800) return false;
    if (x < bnds.minX + 95 || x > bnds.maxX - 95 || z < bnds.minZ + 85 || z > bnds.maxZ - 85) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & 1) !== 0 || (f & 8) !== 0) return false;
    const cx = Math.floor(x / spacing), cz = Math.floor(z / spacing);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = gMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [lx, lz] of list) if ((lx - x) * (lx - x) + (lz - z) * (lz - z) < minD * minD) return false;
      }
    }
    lampCoords.push([x, z]);
    const k = `${cx},${cz}`;
    if (!gMap.has(k)) gMap.set(k, []);
    gMap.get(k).push([x, z]);
    return true;
  };

  for (const list of [gisData.roads || [], gisData.sidewalks || []]) {
    for (const p of list) {
      const ring = p.outer;
      if (!ring || ring.length < 4) continue;
      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.4) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const cnt = Math.max(1, Math.floor(len / 5.6));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          tryLamp(ax + (bx - ax) * t + nx * 0.35, az + (bz - az) * t + nz * 0.35, 5.0);
        }
      }
    }
  }

  const postGeo = new THREE.CylinderGeometry(0.032, 0.048, 1.15, 5);
  postGeo.translate(0, 0.575, 0);
  const postMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2a2f36', roughness: 0.90, flatShading: true }));
  const bulbGeo = new THREE.IcosahedronGeometry(0.115, 0);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#f7efe0', emissive: '#ffbe62', emissiveIntensity: 0.05, roughness: 0.72 })
  );
  const glowTex = createWarmGlowPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(8.5, 8.5);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, lampCoords.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampCoords.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCoords.length));
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const y = getGroundHeight(lx, lz) + 0.08;
    dummy.position.set(lx, y, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 1.18, lz); dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.07, lz); dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true; bulbInst.instanceMatrix.needsUpdate = true; poolInst.instanceMatrix.needsUpdate = true;
  if (lampCoords.length > 0) group.add(postInst, bulbInst, poolInst);

  // Warm Ambient Building-to-Road & Landmark Night Spill!
  const spills = [];
  for (const b of gisData.buildings || []) {
    if (b.cx < bnds.minX + 95 || b.cx > bnds.maxX - 95 || b.cz < bnds.minZ + 85 || b.cz > bnds.maxZ - 85) continue;
    if (b.area < 24) continue;
    spills.push({ x: b.cx, z: b.cz, scale: Math.min(1.6, 0.95 + Math.sqrt(b.area) * 0.024) });
  }
  spills.push(
    { x: anchors.leifeng.x, z: anchors.leifeng.z, scale: 2.2 },
    { x: anchors.baochu.x, z: anchors.baochu.z, scale: 1.8 },
    { x: anchors.chenghuang.x, z: anchors.chenghuang.z, scale: 2.2 },
    { x: anchors.santan.x, z: anchors.santan.z, scale: 2.0 },
    { x: anchors.duanqiao.x, z: anchors.duanqiao.z, scale: 1.6 }
  );
  const spillTex = createBuildingSpillTexture();
  const spillGeo = new THREE.PlaneGeometry(15.5, 15.5);
  spillGeo.rotateX(-Math.PI / 2);
  const spillMat = new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const spillInst = new THREE.InstancedMesh(spillGeo, spillMat, Math.max(1, spills.length));
  for (let i = 0; i < spills.length; i++) {
    const s = spills[i];
    dummy.position.set(s.x, getGroundHeight(s.x, s.z) + 0.18, s.z);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(s.scale, 1, s.scale); dummy.updateMatrix();
    spillInst.setMatrixAt(i, dummy.matrix);
  }
  spillInst.instanceMatrix.needsUpdate = true;
  group.add(spillInst);

  // 2. Gliding West Lake Painted Pleasure Boats (西湖画舫 cruising around 三潭印月 & 湖心亭!)
  const boatLanternMats = [];
  const boats = [];
  const boatOrbits = [
    { cx: anchors.santan.x + 55, cz: anchors.santan.z - 25, rx: 38, rz: 45, speed: 0.075, phase: 0.2 },
    { cx: anchors.santan.x + 65, cz: anchors.santan.z - 15, rx: 48, rz: 52, speed: -0.062, phase: 2.1 },
    { cx: anchors.huxinting.x + 42, cz: anchors.huxinting.z + 10, rx: 34, rz: 36, speed: 0.082, phase: 1.4 },
    { cx: anchors.huxinting.x + 38, cz: anchors.huxinting.z - 32, rx: 28, rz: 24, speed: -0.09, phase: 3.8 },
    { cx: anchors.santan.x - 45, cz: anchors.santan.z - 40, rx: 30, rz: 38, speed: 0.07, phase: 4.5 },
    { cx: anchors.santan.x + 15, cz: anchors.santan.z + 65, rx: 46, rz: 24, speed: 0.068, phase: 5.2 },
    { cx: anchors.jixian.x - 40, cz: anchors.jixian.z + 20, rx: 26, rz: 42, speed: -0.074, phase: 0.9 },
    { cx: anchors.jixian.x - 55, cz: anchors.jixian.z - 35, rx: 32, rz: 34, speed: 0.065, phase: 2.8 },
  ];
  for (const orb of boatOrbits) {
    const mesh = createPaintedPleasureBoat(boatLanternMats);
    group.add(mesh);
    boats.push({ mesh, ...orb, ang: orb.phase });
  }

  // 3. HERO SILKY PIKACHU STROLLING ALONG BAI CAUSEWAY (白堤: 断桥残雪 -> 锦带桥 -> 平湖秋月)!
  const furTimeUniform = { value: 0 };
  const walkPhaseUniform = { value: 0 };
  const walker = createSilkyPikachuMascot(furTimeUniform, walkPhaseUniform);
  group.add(walker.root);

  const bStart = anchors.duanqiao;
  const bEnd = anchors.pinghu;
  const baiY = Math.max(LAKE_WATER_Y + 0.34, getGroundHeight((bStart.x + bEnd.x) * 0.5, (bStart.z + bEnd.z) * 0.5) + 0.16);
  const walkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(bStart.x + 12, baiY, bStart.z - 4),
    new THREE.Vector3(bStart.x, baiY + 0.35, bStart.z),
    new THREE.Vector3((bStart.x + bEnd.x) * 0.5, baiY + 0.2, (bStart.z + bEnd.z) * 0.5),
    new THREE.Vector3(bEnd.x, baiY, bEnd.z),
  ]);
  let walkT = 0.25, walkDir = 1;
  const walkerPos = walkCurve.getPointAt(walkT);
  const walkerNext = new THREE.Vector3();

  scene.add(group);

  return {
    group,
    lampCount: lampCoords.length,
    walkerPosition: walkerPos,
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      const hopPhase = elapsed * 7.2;
      furTimeUniform.value = elapsed;
      walkPhaseUniform.value = hopPhase;

      bulbMat.emissiveIntensity = 0.06 + night * 2.45;
      poolMat.opacity = night * 0.72; poolInst.visible = night > 0.02;
      spillMat.opacity = night * 0.62; spillInst.visible = night > 0.02;
      for (const m of boatLanternMats) m.emissiveIntensity = 0.1 + night * 2.3;

      // Update West Lake Pleasure Boats smoothly gliding over water!
      for (const b of boats) {
        b.ang += dt * b.speed;
        const bx = b.cx + Math.cos(b.ang) * b.rx;
        const bz = b.cz + Math.sin(b.ang) * b.rz;
        const dx = -Math.sin(b.ang) * b.rx * Math.sign(b.speed);
        const dz = Math.cos(b.ang) * b.rz * Math.sign(b.speed);
        b.mesh.position.set(bx, LAKE_WATER_Y + 0.02 + Math.sin(elapsed * 2.2 + b.phase) * 0.04, bz);
        b.mesh.rotation.y = Math.atan2(dx, dz);
        b.mesh.rotation.z = Math.sin(elapsed * 1.9 + b.phase) * 0.03;
      }

      // Update Bai Causeway Silky Pikachu Mascot!
      walkT += dt * 0.036 * walkDir;
      if (walkT >= 0.96) { walkT = 0.96; walkDir = -1; }
      if (walkT <= 0.04) { walkT = 0.04; walkDir = 1; }
      walkCurve.getPointAt(walkT, walkerPos);
      walkCurve.getPointAt(THREE.MathUtils.clamp(walkT + 0.01 * walkDir, 0, 1), walkerNext);
      walker.root.position.copy(walkerPos);
      walker.root.rotation.y = Math.atan2(walkerNext.x - walkerPos.x, walkerNext.z - walkerPos.z);

      const bounce = Math.abs(Math.sin(hopPhase));
      walker.bodyRig.position.y = bounce * 0.22;
      walker.bodyRig.rotation.z = Math.sin(hopPhase) * 0.075;
      walker.charGroup.scale.set(1.03 - bounce * 0.055, 0.95 + bounce * 0.11, 1.03 - bounce * 0.055);
      walker.leftFoot.position.z = 0.08 + Math.sin(hopPhase) * 0.18;
      walker.rightFoot.position.z = 0.08 - Math.sin(hopPhase) * 0.18;
      walker.leftArm.position.y = 0.78 + Math.sin(hopPhase) * 0.08;
      walker.rightArm.position.y = 0.78 - Math.sin(hopPhase) * 0.08;
      walker.leftEar.rotation.z = 0.56 + bounce * 0.14 + Math.sin(hopPhase * 0.5) * 0.05;
      walker.rightEar.rotation.z = -0.56 - bounce * 0.14 + Math.sin(hopPhase * 0.5) * 0.05;
      walker.tailPivot.rotation.y = Math.sin(elapsed * 8.2) * 0.34;
      walker.walkerLanternMat.opacity = night * 0.7;
    },
  };
}
