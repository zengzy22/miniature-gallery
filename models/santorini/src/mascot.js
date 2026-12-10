import * as THREE from 'three';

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

let sharedLockGeo = null;
function getSilkyFlowingFurLockGeometry() {
  if (sharedLockGeo) return sharedLockGeo;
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
  sharedLockGeo = geo;
  return geo;
}

function createFlowFurMaterial(furTimeUniform, walkPhaseUniform, cacheKey) {
  const furMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.0 });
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
  furMat.customProgramCacheKey = () => cacheKey;
  return furMat;
}

/**
 * 1. HERO MASCOT: 10,800-Strand Silky Flowing-Fur Golden Pikachu-Chibi!
 */
export function createSilkyPikachuMascot(furTimeUniform, walkPhaseUniform, opts = {}) {
  const scale = opts.scale ?? 2.7;
  const rand = mulberry32(opts.seed ?? 20261209);
  const walker = new THREE.Group();
  walker.name = 'DioramaSilkyPikachu';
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

  const torsoCore = new THREE.Mesh(new THREE.SphereGeometry(0.50, 24, 18), goldenSkinMat);
  torsoCore.scale.set(0.96, 1.08, 0.94); torsoCore.position.set(0, 0.62, 0); torsoCore.castShadow = true;
  const headCore = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 18), goldenSkinMat);
  headCore.scale.set(1.10, 0.96, 1.02); headCore.position.set(0, 1.24, 0.04); headCore.castShadow = true;
  charGroup.add(torsoCore, headCore);

  const strandGeo = getSilkyFlowingFurLockGeometry();
  const furMat = createFlowFurMaterial(furTimeUniform, walkPhaseUniform, 'diorama-silky-pikachu-v1');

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

  const eyeGeo = new THREE.SphereGeometry(0.092, 16, 12), catchBig = new THREE.SphereGeometry(0.035, 8, 6), catchSmall = new THREE.SphereGeometry(0.015, 6, 6), cheekGeo = new THREE.SphereGeometry(0.115, 14, 10);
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

  walker.scale.setScalar(scale);
  return { root: walker, bodyRig, charGroup, leftFoot, rightFoot, leftArm, rightArm, leftEar, rightEar, tailPivot, walkerLanternMat };
}

/**
 * 2. COMPANION MASCOT: Adorable Cream-White Usagi-Style Bunny ("乌萨奇"风小白兔)!
 * - Plump round cream-ivory silhouette, tall upright rounded rabbit ears with pastel-peach inner ears
 * - Big shiny black dot eyes + white starlight catchlights, soft rosy peach cheeks, happy :3 smile, fluffy cotton tail
 * - Covered in silky combed flowing cream-white fur locks (~1,400 locks per bunny — silky 60fps with 8-12 bunnies!)
 */
export function createSilkyUsagiMascot(furTimeUniform, walkPhaseUniform, opts = {}) {
  const scale = opts.scale ?? 2.05;
  const rand = mulberry32(opts.seed ?? 20260711);
  const root = new THREE.Group();
  root.name = 'DioramaWhiteUsagi';
  const bodyRig = new THREE.Group();
  root.add(bodyRig);

  const whiteSkinMat = new THREE.MeshStandardMaterial({ color: '#faf6ec', roughness: 0.91, metalness: 0.0 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: '#f2c1b8', roughness: 0.90, metalness: 0.0 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1615', roughness: 0.14, metalness: 0.04 });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const cheekMat = new THREE.MeshStandardMaterial({ color: '#f29f9b', roughness: 0.86, metalness: 0.0 });

  function makeFoot(side) {
    const fg = new THREE.Group();
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 8), whiteSkinMat);
    foot.scale.set(0.92, 0.58, 1.38); foot.castShadow = true;
    fg.add(foot); fg.position.set(side * 0.20, 0.085, 0.07);
    return fg;
  }
  const leftFoot = makeFoot(-1), rightFoot = makeFoot(1);
  bodyRig.add(leftFoot, rightFoot);

  const charGroup = new THREE.Group();
  bodyRig.add(charGroup);

  // Iconic chubby pear-shaped Chiikawa / Usagi silhouette (seamless plump body + round head)
  const torsoCore = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 14), whiteSkinMat);
  torsoCore.scale.set(1.04, 1.06, 0.98); torsoCore.position.set(0, 0.64, 0); torsoCore.castShadow = true;
  const headCore = new THREE.Mesh(new THREE.SphereGeometry(0.47, 20, 14), whiteSkinMat);
  headCore.scale.set(1.12, 0.98, 1.02); headCore.position.set(0, 1.18, 0.03); headCore.castShadow = true;
  charGroup.add(torsoCore, headCore);

  // Silky combed cream-white fur coat (1,400 flowing locks per Usagi)
  const strandGeo = getSilkyFlowingFurLockGeometry();
  const furMat = createFlowFurMaterial(furTimeUniform, walkPhaseUniform, 'diorama-silky-usagi-v1');
  const FUR_COUNT = 1400;
  const furInst = new THREE.InstancedMesh(strandGeo, furMat, FUR_COUNT);
  furInst.castShadow = true; furInst.receiveShadow = true;

  const dummy = new THREE.Object3D(), upVec = new THREE.Vector3(0, 1, 0), normVec = new THREE.Vector3();
  const flowTarget = new THREE.Vector3(0, -0.78, -0.62).normalize(), tangVec = new THREE.Vector3(), dirVec = new THREE.Vector3();
  const qAlign = new THREE.Quaternion(), qJit = new THREE.Quaternion(), eulerJit = new THREE.Euler();
  const cMilkWhite = new THREE.Color('#fffdf8'), cWarmCream = new THREE.Color('#f7efe0'), cSoftIvory = new THREE.Color('#efe4cf'), tmpCol = new THREE.Color();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < FUR_COUNT; i++) {
    const isHead = i >= 820;
    const localN = isHead ? (FUR_COUNT - 820) : 820;
    const localI = isHead ? (i - 820) : i;
    const yNorm = 1 - ((localI + 0.5) / localN) * 2;
    const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const th = goldenAngle * localI;
    const nx = Math.cos(th) * rRing, ny = yNorm, nz = Math.sin(th) * rRing;

    const px = nx * (isHead ? 0.50 : 0.51);
    const py = (isHead ? 1.18 : 0.64) + ny * (isHead ? 0.44 : 0.52);
    const pz = (isHead ? 0.03 : 0.0) + nz * (isHead ? 0.46 : 0.48);

    const nearFace = isHead && nz > 0.34 && Math.hypot(nx * 0.92, (ny + 0.02) * 1.08) < 0.74;
    normVec.set(nx, ny, nz).normalize();
    tangVec.copy(flowTarget).addScaledVector(normVec, -flowTarget.dot(normVec));
    if (tangVec.lengthSq() < 0.0005) tangVec.set(0, -0.3, -0.95);
    tangVec.normalize();
    dirVec.copy(tangVec).multiplyScalar(0.84).addScaledVector(normVec, 0.16).normalize();
    qAlign.setFromUnitVectors(upVec, dirVec);
    eulerJit.set((rand() - 0.5) * 0.2, (rand() - 0.5) * 0.24, (rand() - 0.5) * 0.2);
    qJit.setFromEuler(eulerJit);

    const lenSc = nearFace ? 0.24 : (nz < -0.1 ? 1.15 : 0.85) + rand() * 0.42;
    const widSc = nearFace ? 0.68 : 1.05 + rand() * 0.34;
    dummy.position.set(px, py, pz); dummy.quaternion.copy(qAlign).multiply(qJit); dummy.scale.set(widSc, lenSc, widSc); dummy.updateMatrix();
    furInst.setMatrixAt(i, dummy.matrix);

    tmpCol.copy(cMilkWhite).lerp(ny < -0.25 ? cSoftIvory : cWarmCream, rand() * 0.62);
    furInst.setColorAt(i, tmpCol);
  }
  furInst.instanceMatrix.needsUpdate = true;
  furInst.instanceColor.needsUpdate = true;
  charGroup.add(furInst);

  // Iconic Tall Upright Rounded Rabbit Ears (乌萨奇招牌竖长兔耳 + 柔粉内耳!)
  function makeUsagiEar(side) {
    const ep = new THREE.Group();
    ep.position.set(side * 0.20, 1.56, 0.02);
    ep.rotation.set(-0.08, 0, -side * 0.14);
    const outer = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.52, 6, 12), whiteSkinMat);
    outer.scale.set(1.0, 1.0, 0.72); outer.position.y = 0.36; outer.castShadow = true;
    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.38, 5, 10), innerEarMat);
    inner.scale.set(1.0, 1.0, 0.35); inner.position.set(0, 0.34, 0.068);
    ep.add(outer, inner);
    return ep;
  }
  const leftEar = makeUsagiEar(-1), rightEar = makeUsagiEar(1);
  charGroup.add(leftEar, rightEar);

  // Cute Usagi face: big shiny dark eyes, peach oval cheeks, tiny joyful :3 smile
  const eyeGeo = new THREE.SphereGeometry(0.082, 14, 10), catchGeo = new THREE.SphereGeometry(0.030, 8, 6), cheekGeo = new THREE.SphereGeometry(0.11, 12, 10);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat); eye.position.set(side * 0.185, 1.24, 0.475); eye.scale.set(0.95, 1.08, 0.72); charGroup.add(eye);
    const c1 = new THREE.Mesh(catchGeo, catchMat); c1.position.set(side * 0.185 + 0.022, 1.275, 0.532);
    const cheek = new THREE.Mesh(cheekGeo, cheekMat); cheek.scale.set(1.18, 0.78, 0.38); cheek.position.set(side * 0.32, 1.13, 0.44); cheek.rotation.y = side * 0.32;
    charGroup.add(c1, cheek);
  }
  for (const side of [-1, 1]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.015, 7, 12, Math.PI), eyeMat);
    arc.rotation.z = Math.PI; arc.position.set(side * 0.050, 1.145, 0.515);
    charGroup.add(arc);
  }

  // Stubby cute arms & fluffy round cotton tail!
  const armGeo = new THREE.SphereGeometry(0.125, 10, 8);
  const leftArm = new THREE.Mesh(armGeo, whiteSkinMat); leftArm.position.set(-0.46, 0.78, 0.24); leftArm.scale.set(0.82, 0.75, 1.32); leftArm.rotation.y = 0.32; leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, whiteSkinMat); rightArm.position.set(0.46, 0.78, 0.24); rightArm.scale.set(0.82, 0.75, 1.32); rightArm.rotation.y = -0.32; rightArm.castShadow = true;
  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0.46, -0.49);
  const tailBall = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), whiteSkinMat);
  tailBall.castShadow = true; tailPivot.add(tailBall);
  charGroup.add(leftArm, rightArm, tailPivot);

  const walkerLanternMat = new THREE.MeshBasicMaterial({ color: '#fff3cc', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const lanternHalo = new THREE.Mesh(new THREE.CircleGeometry(1.4, 14), walkerLanternMat);
  lanternHalo.rotation.x = -Math.PI / 2; lanternHalo.position.y = 0.08; root.add(lanternHalo);

  root.scale.setScalar(scale);
  return { root, bodyRig, charGroup, leftFoot, rightFoot, leftArm, rightArm, leftEar, rightEar, tailPivot, walkerLanternMat, isUsagi: true };
}

export function animateSilkyPikachuMascot(rig, elapsed, nightFactor = 0, phaseOffset = 0, isMoving = true) {
  const step = elapsed * (rig.isUsagi ? 6.4 : 5.8) + phaseOffset;
  const moveMul = isMoving ? 1.0 : 0.18;
  const bounce = Math.abs(Math.sin(step)) * moveMul;
  rig.charGroup.position.y = bounce * (rig.isUsagi ? 0.22 : 0.14);
  rig.charGroup.rotation.z = Math.sin(step) * (rig.isUsagi ? 0.10 : 0.085) * moveMul;
  rig.charGroup.rotation.x = (0.04 + bounce * 0.045) * moveMul;
  rig.leftFoot.position.z = 0.08 + Math.sin(step) * 0.14 * moveMul;
  rig.leftFoot.position.y = 0.09 + Math.max(0, Math.sin(step)) * 0.09 * moveMul;
  rig.rightFoot.position.z = 0.08 - Math.sin(step) * 0.14 * moveMul;
  rig.rightFoot.position.y = 0.09 + Math.max(0, -Math.sin(step)) * 0.09 * moveMul;
  rig.leftArm.rotation.x = -Math.sin(step) * 0.34 * moveMul;
  rig.rightArm.rotation.x = Math.sin(step) * 0.34 * moveMul;
  const baseEarZ = rig.isUsagi ? 0.14 : 0.56;
  rig.leftEar.rotation.z = baseEarZ + Math.sin(step * 2) * (rig.isUsagi ? 0.12 : 0.09);
  rig.rightEar.rotation.z = -baseEarZ - Math.sin(step * 2) * (rig.isUsagi ? 0.12 : 0.09);
  rig.tailPivot.rotation.y = Math.sin(step * 1.5) * 0.36;
  rig.walkerLanternMat.opacity = nightFactor * (rig.isUsagi ? 0.24 : 0.36);
  return step;
}

/**
 * 3. WIDE RANDOMIZED FREE-ROAMING MASCOT FLEET CONTROLLER
 * Drives BOTH the hero Golden Pikachu AND 8-12 Cream-White Usagi companions across a
 * WIDE area with organic, randomized, non-repetitive steering (never stuck in buildings or water!).
 */
export function createRandomMascotFleet({
  group,
  gisData,
  spatialMask,
  getGroundHeight,
  heroStart,
  usagiCount = 9,
  roamBounds = null,
  heroScale = 2.75,
  usagiScaleRange = [1.85, 2.25],
  seed = 20261209,
  customNodes = null, // Optional array of [x, z] walkable graph nodes (e.g. Great Wall ramparts + trails!)
  yOffset = 0.08,
  includeHero = true,
}) {
  const rand = mulberry32(seed);
  const bnds = roamBounds || {
    minX: (gisData.meta?.bounds?.minX ?? -260) + 75,
    maxX: (gisData.meta?.bounds?.maxX ?? 260) - 75,
    minZ: (gisData.meta?.bounds?.minZ ?? -220) + 70,
    maxZ: (gisData.meta?.bounds?.maxZ ?? 220) - 70,
  };

  // Build a wide pool of verified walkable points across sidewalks, roads, parks & open ground!
  const walkablePool = [];
  if (customNodes && customNodes.length >= 6) {
    for (const pt of customNodes) walkablePool.push([pt[0], pt[1]]);
  } else {
    // 1. Sample points along sidewalks & scenic paths across the ENTIRE wide roamBounds
    for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
      for (const poly of list) {
        const ring = poly.outer;
        if (!ring || ring.length < 3) continue;
        for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 4))) {
          const [x, z] = ring[i];
          if (x < bnds.minX || x > bnds.maxX || z < bnds.minZ || z > bnds.maxZ) continue;
          const f = spatialMask.getFlags(x, z);
          if ((f & (1 | 8)) === 0) walkablePool.push([x, z]);
        }
      }
    }
    // 2. Also add wide open meadow / park spots across the whole map!
    for (let tries = 0; tries < 1800 && walkablePool.length < 1600; tries++) {
      const x = bnds.minX + rand() * (bnds.maxX - bnds.minX);
      const z = bnds.minZ + rand() * (bnds.maxZ - bnds.minZ);
      const f = spatialMask.getFlags(x, z);
      if ((f & (1 | 8)) === 0) walkablePool.push([x, z]);
    }
  }
  if (walkablePool.length === 0) walkablePool.push([heroStart?.[0] ?? 0, heroStart?.[1] ?? 0]);

  const isWalkable = (x, z) => {
    if (x < bnds.minX || x > bnds.maxX || z < bnds.minZ || z > bnds.maxZ) return false;
    if (customNodes && customNodes.length >= 6) return true;
    const f = spatialMask.getFlags(x, z);
    return (f & (1 | 8)) === 0;
  };

  const segmentClear = (ax, az, bx, bz) => {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(4, Math.ceil(dist / 3.5));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (!isWalkable(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  };

  function pickNextTarget(cx, cz, minDist = 28, maxDist = 115, fallbackPt = null) {
    // Try to pick a random reachable destination far enough away for wide lively exploration!
    for (let tries = 0; tries < 56; tries++) {
      const [tx, tz] = walkablePool[Math.floor(rand() * walkablePool.length)];
      const d = Math.hypot(tx - cx, tz - cz);
      if (d < minDist || d > maxDist) continue;
      if (segmentClear(cx, cz, tx, tz)) return [tx, tz];
    }
    // Fallback 1: closer reachable random step (14–48u)
    for (let tries = 0; tries < 48; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 14 + rand() * 34;
      const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r;
      if (segmentClear(cx, cz, tx, tz)) return [tx, tz];
    }
    // Fallback 2: short reachable step (5–16u) so mascots on narrow causeways/islands NEVER cross water!
    for (let tries = 0; tries < 36; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 5 + rand() * 11;
      const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r;
      if (segmentClear(cx, cz, tx, tz)) return [tx, tz];
    }
    if (fallbackPt) return [fallbackPt[0], fallbackPt[1]];
    return [cx, cz];
  }

  function makeCurvedLeg(sx, sz, ex, ez) {
    const mx = (sx + ex) * 0.5, mz = (sz + ez) * 0.5;
    const dx = ex - sx, dz = ez - sz;
    const len = Math.max(1, Math.hypot(dx, dz));
    const nx = -dz / len, nz = dx / len;
    const bend = (rand() - 0.5) * Math.min(24, len * 0.36);
    const cx = mx + nx * bend, cz = mz + nz * bend;
    const midOk = segmentClear(sx, sz, cx, cz) && segmentClear(cx, cz, ex, ez);
    return { sx, sz, cx: midOk ? cx : mx, cz: midOk ? cz : mz, ex, ez, len };
  }

  const furTimeUniform = { value: 0 };
  const walkPhaseUniform = { value: 0 };

  // Build Hero Golden Pikachu + Fleet of Cream-White Usagi Bunnies!
  const agents = [];
  if (includeHero) {
    const spawnPosHero = heroStart && isWalkable(heroStart[0], heroStart[1])
      ? [heroStart[0], heroStart[1]]
      : walkablePool[0];

    const heroRig = createSilkyPikachuMascot(furTimeUniform, walkPhaseUniform, { scale: heroScale, seed: seed + 1 });
    group.add(heroRig.root);
    const heroFirst = pickNextTarget(spawnPosHero[0], spawnPosHero[1], 34, 130);
    agents.push({
      rig: heroRig,
      isHero: true,
      pos: new THREE.Vector3(spawnPosHero[0], getGroundHeight(spawnPosHero[0], spawnPosHero[1]) + yOffset, spawnPosHero[1]),
      leg: makeCurvedLeg(spawnPosHero[0], spawnPosHero[1], heroFirst[0], heroFirst[1]),
      t: 0,
      speed: 6.2,
      pauseLeft: 0,
      phase: 0,
      yaw: 0,
    });
  }

  for (let i = 0; i < usagiCount; i++) {
    const sp = walkablePool[Math.floor(rand() * walkablePool.length)];
    const sc = usagiScaleRange[0] + rand() * (usagiScaleRange[1] - usagiScaleRange[0]);
    const uRig = createSilkyUsagiMascot(furTimeUniform, walkPhaseUniform, { scale: sc, seed: seed + 100 + i * 37 });
    group.add(uRig.root);
    const nxt = pickNextTarget(sp[0], sp[1], 28, 125);
    agents.push({
      rig: uRig,
      isHero: false,
      pos: new THREE.Vector3(sp[0], getGroundHeight(sp[0], sp[1]) + yOffset, sp[1]),
      leg: makeCurvedLeg(sp[0], sp[1], nxt[0], nxt[1]),
      t: rand() * 0.4,
      speed: 4.4 + rand() * 2.6,
      pauseLeft: rand() < 0.2 ? 0.8 + rand() * 1.6 : 0,
      phase: rand() * Math.PI * 2,
      yaw: rand() * Math.PI * 2,
    });
  }

  function evalQuad(leg, t) {
    const u = 1 - t;
    return [
      u * u * leg.sx + 2 * u * t * leg.cx + t * t * leg.ex,
      u * u * leg.sz + 2 * u * t * leg.cz + t * t * leg.ez,
    ];
  }

  return {
    walkerPosition: agents[0]?.pos || new THREE.Vector3(),
    agents,
    update(dt, elapsed, nightFactor = 0) {
      furTimeUniform.value = elapsed;
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        let moving = true;
        if (a.pauseLeft > 0) {
          a.pauseLeft -= dt;
          moving = false;
          // Cute idle look-around while paused
          a.rig.root.rotation.y = a.yaw + Math.sin(elapsed * 1.8 + a.phase) * 0.25;
        } else {
          a.t += (dt * a.speed) / Math.max(8, a.leg.len);
          if (a.t >= 1.0) {
            const [sx, sz] = [a.leg.sx, a.leg.sz];
            const [ex, ez] = [a.leg.ex, a.leg.ez];
            const [nx, nz] = pickNextTarget(ex, ez, a.isHero ? 36 : 26, a.isHero ? 140 : 125, [sx, sz]);
            a.leg = makeCurvedLeg(ex, ez, nx, nz);
            a.t = 0;
            if (rand() < 0.30) a.pauseLeft = 0.7 + rand() * 1.8;
          }
          const [px, pz] = evalQuad(a.leg, a.t);
          const [nx, nz] = evalQuad(a.leg, Math.min(1, a.t + 0.03));
          const gy = getGroundHeight(px, pz) + yOffset;
          a.pos.set(px, gy, pz);
          a.rig.root.position.copy(a.pos);
          const targetYaw = Math.atan2(nx - px, nz - pz);
          // Shortest-angle smooth steering turn
          let dYaw = targetYaw - a.yaw;
          while (dYaw > Math.PI) dYaw -= Math.PI * 2;
          while (dYaw < -Math.PI) dYaw += Math.PI * 2;
          a.yaw += dYaw * Math.min(1, dt * 6.5);
          a.rig.root.rotation.y = a.yaw;
        }
        const ph = animateSilkyPikachuMascot(a.rig, elapsed, nightFactor, a.phase, moving);
        if (a.isHero) walkPhaseUniform.value = ph;
      }
    },
  };
}
