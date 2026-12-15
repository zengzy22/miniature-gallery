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
 * 3. TRUE GIS ROAD-NETWORK GRAPH RANDOM WALKER
 * Extracts exact centerlines from real surveyed GIS roads & sidewalks, fuses intersections and
 * T-junctions into a connected graph, and walks BOTH Golden Pikachu AND all Cream-White Usagi
 * companions strictly along the real road/footpath network with natural random turns!
 */
export function createRandomMascotFleet({
  group,
  gisData,
  spatialMask,
  getGroundHeight,
  heroStart,
  usagiCount = 9,
  roamBounds = null,
  strictRoamBounds = false,
  heroScale = 2.75,
  usagiScaleRange = [1.85, 2.25],
  seed = 20261209,
  customNodes = null,
  yOffset = 0.08,
  includeHero = true,
}) {
  const rand = mulberry32(seed);
  const mapB = gisData?.meta?.bounds || { minX: -260, maxX: 260, minZ: -220, maxZ: 220 };
  // Default to FULL-MAP road network ("有路的地方都可以走") with only a thin 18u boundary-fog margin!
  // Legacy cramped roamBounds are automatically expanded to the full road network unless strictRoamBounds === true.
  const safeMap = {
    minX: mapB.minX + 18,
    maxX: mapB.maxX - 18,
    minZ: mapB.minZ + 18,
    maxZ: mapB.maxZ - 18,
  };
  const bnds =
    strictRoamBounds && roamBounds
      ? {
          minX: Math.max(safeMap.minX, roamBounds.minX),
          maxX: Math.min(safeMap.maxX, roamBounds.maxX),
          minZ: Math.max(safeMap.minZ, roamBounds.minZ),
          maxZ: Math.min(safeMap.maxZ, roamBounds.maxZ),
        }
      : safeMap;

  // --- Step A: Extract exact centerlines from GIS road & sidewalk ribbon polygons ---
  function extractCenterline(ring) {
    if (!ring || ring.length < 4) return [];
    let n = ring.length;
    const f = ring[0], l = ring[n - 1];
    if (n > 3 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 0.05) n--;
    if (n < 4) return [];

    // Symmetric ribbon pairing (matches fetch_osm_scene left + right.reverse() construction)
    const half = Math.floor(n / 2);
    const pts = [];
    let widthSum = 0, widthCnt = 0;
    for (let i = 0; i < half; i++) {
      const a = ring[i];
      const b = ring[n - 1 - i];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      widthSum += d;
      widthCnt++;
      if (d < 10.5) {
        pts.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
      }
    }
    if (pts.length >= 2 && widthCnt > 0 && widthSum / widthCnt < 9.5) {
      return pts;
    }

    // Fallback for clipped / odd polygons: pair vertices on first half with closest on second half
    const alt = [];
    for (let i = 0; i < half; i++) {
      const a = ring[i];
      let bestD = 9.5, bestB = null;
      for (let j = half; j < n; j++) {
        const b = ring[j];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (d < bestD) { bestD = d; bestB = b; }
      }
      if (bestB) alt.push([(a[0] + bestB[0]) * 0.5, (a[1] + bestB[1]) * 0.5]);
    }
    return alt.length >= 2 ? alt : [];
  }

  function buildRoadGraph(activeBounds) {
    const SNAP = 3.0;
    const CELL = 3.6;
    const MAX_NODES = 6500;
    const nodes = [];
    const grid = new Map();

    const cellKey = (cx, cz) => `${cx},${cz}`;
    const inBounds = (x, z) =>
      x >= activeBounds.minX && x <= activeBounds.maxX &&
      z >= activeBounds.minZ && z <= activeBounds.maxZ;

    const getOrAddNode = (x, z) => {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      let bestId = -1, bestD2 = SNAP * SNAP;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const bucket = grid.get(cellKey(cx + dx, cz + dz));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const id = bucket[k];
            const nd = nodes[id];
            const d2 = (nd.x - x) * (nd.x - x) + (nd.z - z) * (nd.z - z);
            if (d2 < bestD2) { bestD2 = d2; bestId = id; }
          }
        }
      }
      if (bestId !== -1) return bestId;
      if (nodes.length >= MAX_NODES) return -1;
      const id = nodes.length;
      nodes.push({ x, z, adj: [] });
      const k = cellKey(cx, cz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(id);
      return id;
    };

    const addEdge = (u, v) => {
      if (u < 0 || v < 0 || u === v) return;
      const a = nodes[u], b = nodes[v];
      if (!a.adj.includes(v)) a.adj.push(v);
      if (!b.adj.includes(u)) b.adj.push(u);
    };

    const addPolyline = (pts) => {
      let prevId = -1;
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i];
        if (!inBounds(x, z)) { prevId = -1; continue; }
        if (prevId !== -1) {
          const p = nodes[prevId];
          const segLen = Math.hypot(x - p.x, z - p.z);
          if (segLen < 0.35) continue;
          if (segLen > 38.0) { prevId = getOrAddNode(x, z); continue; }
          if (segLen > 10.5) {
            const subs = Math.min(6, Math.ceil(segLen / 8.5));
            let cur = prevId;
            for (let s = 1; s <= subs; s++) {
              const t = s / subs;
              const nid = getOrAddNode(p.x + (x - p.x) * t, p.z + (z - p.z) * t);
              addEdge(cur, nid);
              cur = nid;
            }
            prevId = cur;
            continue;
          }
        }
        const nid = getOrAddNode(x, z);
        if (prevId !== -1) addEdge(prevId, nid);
        prevId = nid;
      }
    };

    if (customNodes && customNodes.length >= 6) {
      addPolyline(customNodes);
    }

    const sources = [gisData?.sidewalks || [], gisData?.roads || []];
    // For ultra-dense urban datasets (like DC with 17k road polygons), stride cleanly for instant boot
    const totalPolys = sources[0].length + sources[1].length;
    const stride = totalPolys > 7000 ? Math.ceil(totalPolys / 4500) : 1;
    for (const list of sources) {
      for (let idx = 0; idx < list.length; idx += stride) {
        const poly = list[idx];
        if (!poly?.outer) continue;
        const cl = extractCenterline(poly.outer);
        if (cl.length >= 2) addPolyline(cl);
        if (nodes.length >= MAX_NODES) break;
      }
      if (nodes.length >= MAX_NODES) break;
    }

    // Pass 1: Stitch near-miss T-junctions & road-sidewalk intersections within 6.4u (never crossing buildings!)
    const STITCH = 6.4;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a.adj.length > 2) continue;
      const cx = Math.floor(a.x / CELL), cz = Math.floor(a.z / CELL);
      let bestJ = -1, bestD2 = STITCH * STITCH;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const bucket = grid.get(cellKey(cx + dx, cz + dz));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k];
            if (j === i || a.adj.includes(j)) continue;
            const b = nodes[j];
            const d2 = (b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z);
            if (d2 >= bestD2) continue;
            if (spatialMask) {
              const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
              if ((spatialMask.getFlags(mx, mz) & 1) !== 0) continue; // never stitch through a building
            }
            bestD2 = d2;
            bestJ = j;
          }
        }
      }
      if (bestJ !== -1) addEdge(i, bestJ);
    }

    // Pass 2: Find connected components and bridge short OSM breaks / bridge abutments (<= 14u)
    const computeComponents = () => {
      const compId = new Int32Array(nodes.length).fill(-1);
      const comps = [];
      for (let i = 0; i < nodes.length; i++) {
        if (compId[i] !== -1 || nodes[i].adj.length === 0) continue;
        const c = comps.length;
        const members = [];
        const q = [i];
        compId[i] = c;
        while (q.length) {
          const u = q.pop();
          members.push(u);
          for (const v of nodes[u].adj) {
            if (compId[v] === -1) { compId[v] = c; q.push(v); }
          }
        }
        comps.push(members);
      }
      return { compId, comps };
    };

    let { compId, comps } = computeComponents();
    if (comps.length > 1) {
      const BRIDGE_STITCH = 14.0;
      const BRIDGE_CELL = Math.ceil(BRIDGE_STITCH / CELL);
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (compId[i] < 0 || a.adj.length > 2) continue;
        const cx = Math.floor(a.x / CELL), cz = Math.floor(a.z / CELL);
        let bestJ = -1, bestD2 = BRIDGE_STITCH * BRIDGE_STITCH;
        for (let dz = -BRIDGE_CELL; dz <= BRIDGE_CELL; dz++) {
          for (let dx = -BRIDGE_CELL; dx <= BRIDGE_CELL; dx++) {
            const bucket = grid.get(cellKey(cx + dx, cz + dz));
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const j = bucket[k];
              if (compId[j] < 0 || compId[j] === compId[i]) continue;
              const b = nodes[j];
              const d2 = (b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z);
              if (d2 >= bestD2) continue;
              if (spatialMask) {
                const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
                if ((spatialMask.getFlags(mx, mz) & 1) !== 0) continue;
              }
              bestD2 = d2;
              bestJ = j;
            }
          }
        }
        if (bestJ !== -1) addEdge(i, bestJ);
      }
      ({ compId, comps } = computeComponents());
    }

    comps.sort((a, b) => b.length - a.length);
    const validNodes = [];
    const minCompSize = comps.length && comps[0].length >= 8 ? 3 : 2;
    for (const c of comps) {
      if (c.length >= minCompSize) {
        for (const id of c) validNodes.push(id);
      }
    }
    return { nodes, validNodes, mainComp: comps[0] || [] };
  }

  // Try roamBounds first; if too sparse (< 16 road nodes), automatically expand to full safeMap road network!
  let graph = buildRoadGraph(bnds);
  if (graph.validNodes.length < 16) {
    graph = buildRoadGraph(safeMap);
  }
  const { nodes, validNodes, mainComp } = graph;

  const pickNearestNode = (tx, tz, pool) => {
    const src = pool && pool.length ? pool : validNodes;
    if (!src.length) return -1;
    let best = src[0], bestD2 = Infinity;
    for (let i = 0; i < src.length; i++) {
      const id = src[i];
      const nd = nodes[id];
      const d2 = (nd.x - tx) * (nd.x - tx) + (nd.z - tz) * (nd.z - tz);
      if (d2 < bestD2) { bestD2 = d2; best = id; }
    }
    return best;
  };

  const pickNextNeighbor = (currId, prevId) => {
    const cur = nodes[currId];
    if (!cur || cur.adj.length === 0) return currId;
    if (cur.adj.length === 1) return cur.adj[0];

    const cands = cur.adj.filter((id) => id !== prevId);
    if (!cands.length) return cur.adj[0];
    if (prevId < 0 || !nodes[prevId]) {
      return cands[Math.floor(rand() * cands.length)];
    }

    const prev = nodes[prevId];
    const inX = cur.x - prev.x, inZ = cur.z - prev.z;
    const inLen = Math.hypot(inX, inZ) || 1;
    const ux = inX / inLen, uz = inZ / inLen;

    // Weight smooth forward / gentle intersection turns higher while staying authentically random
    let totalW = 0;
    const weights = cands.map((id) => {
      const nb = nodes[id];
      const ox = nb.x - cur.x, oz = nb.z - cur.z;
      const oLen = Math.hypot(ox, oz) || 1;
      const dot = (ux * ox + uz * oz) / oLen;
      const w = 0.45 + Math.max(0, dot + 0.55) * 1.15;
      totalW += w;
      return w;
    });
    let r = rand() * totalW;
    for (let i = 0; i < cands.length; i++) {
      r -= weights[i];
      if (r <= 0) return cands[i];
    }
    return cands[cands.length - 1];
  };

  const furTimeUniform = { value: 0 };
  const walkPhaseUniform = { value: 0 };
  const agents = [];

  const spawnRoadAgent = (rig, isHero, startNodeId, speed) => {
    if (startNodeId < 0 || !nodes[startNodeId]) {
      const fx = heroStart?.[0] ?? 0, fz = heroStart?.[1] ?? 0;
      const pos = new THREE.Vector3(fx, getGroundHeight(fx, fz) + yOffset, fz);
      rig.root.position.copy(pos);
      agents.push({ rig, isHero, pos, staticOnly: true, phase: rand() * Math.PI * 2, yaw: 0 });
      return;
    }
    const nextId = pickNextNeighbor(startNodeId, -1);
    const a = nodes[startNodeId], b = nodes[nextId];
    const edgeLen = Math.max(0.5, Math.hypot(b.x - a.x, b.z - a.z));
    const initT = isHero ? 0.0 : rand() * 0.7;
    const px = a.x + (b.x - a.x) * initT;
    const pz = a.z + (b.z - a.z) * initT;
    const pos = new THREE.Vector3(px, getGroundHeight(px, pz) + yOffset, pz);
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    rig.root.position.copy(pos);
    rig.root.rotation.y = yaw;
    agents.push({
      rig,
      isHero,
      pos,
      prevId: -1,
      fromId: startNodeId,
      toId: nextId,
      edgeLen,
      dist: initT * edgeLen,
      speed,
      pauseLeft: isHero ? 0 : (rand() < 0.16 ? 0.5 + rand() * 1.1 : 0),
      phase: isHero ? 0 : rand() * Math.PI * 2,
      yaw,
    });
  };

  const spawnPool = mainComp.length >= 12 ? mainComp : validNodes;

  if (includeHero) {
    const heroRig = createSilkyPikachuMascot(furTimeUniform, walkPhaseUniform, { scale: heroScale, seed: seed + 1 });
    group.add(heroRig.root);
    const heroNode = pickNearestNode(heroStart?.[0] ?? 0, heroStart?.[1] ?? 0, spawnPool);
    spawnRoadAgent(heroRig, true, heroNode, 5.8);
  }

  // Spread Usagi companions across the ENTIRE road network via farthest-point sampling
  // so both central plazas AND outer scenic roads / bridges / hillside trails feel alive!
  const chosenPositions = [];
  if (agents.length > 0) chosenPositions.push([agents[0].pos.x, agents[0].pos.z]);
  for (let i = 0; i < usagiCount; i++) {
    const sc = usagiScaleRange[0] + rand() * (usagiScaleRange[1] - usagiScaleRange[0]);
    const uRig = createSilkyUsagiMascot(furTimeUniform, walkPhaseUniform, { scale: sc, seed: seed + 100 + i * 37 });
    group.add(uRig.root);
    let nodeId = -1;
    if (validNodes.length) {
      // Evaluate 36 random candidates across the entire map road graph and pick the one farthest from existing mascots
      let bestScore = -1;
      const sampleTries = Math.min(36, validNodes.length);
      for (let t = 0; t < sampleTries; t++) {
        const cand = validNodes[Math.floor(rand() * validNodes.length)];
        const cn = nodes[cand];
        let minD2 = Infinity;
        for (let k = 0; k < chosenPositions.length; k++) {
          const dx = cn.x - chosenPositions[k][0];
          const dz = cn.z - chosenPositions[k][1];
          const d2 = dx * dx + dz * dz;
          if (d2 < minD2) minD2 = d2;
        }
        if (chosenPositions.length === 0 || minD2 > bestScore) {
          bestScore = minD2;
          nodeId = cand;
        }
      }
      if (nodeId !== -1) chosenPositions.push([nodes[nodeId].x, nodes[nodeId].z]);
    }
    spawnRoadAgent(uRig, false, nodeId, 4.3 + rand() * 2.2);
  }

  return {
    walkerPosition: agents[0]?.pos || new THREE.Vector3(),
    agents,
    roadNodeCount: validNodes.length,
    update(dt, elapsed, nightFactor = 0) {
      furTimeUniform.value = elapsed;
      const stepDt = Math.min(dt, 0.08);
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (a.staticOnly) {
          const ph = animateSilkyPikachuMascot(a.rig, elapsed, nightFactor, a.phase, false);
          if (a.isHero) walkPhaseUniform.value = ph;
          continue;
        }
        let moving = true;
        if (a.pauseLeft > 0) {
          a.pauseLeft -= stepDt;
          moving = false;
          a.rig.root.rotation.y = a.yaw + Math.sin(elapsed * 1.9 + a.phase) * 0.24;
        } else {
          a.dist += a.speed * stepDt;
          let guard = 0;
          while (a.dist >= a.edgeLen && guard < 4) {
            guard++;
            a.dist -= a.edgeLen;
            const arrived = a.toId;
            const cameFrom = a.fromId;
            const isDeadEnd = nodes[arrived].adj.length <= 1;
            const nextId = pickNextNeighbor(arrived, cameFrom);
            a.prevId = cameFrom;
            a.fromId = arrived;
            a.toId = nextId;
            const nA = nodes[a.fromId], nB = nodes[a.toId];
            a.edgeLen = Math.max(0.5, Math.hypot(nB.x - nA.x, nB.z - nA.z));
            if (isDeadEnd) {
              a.dist = 0;
              a.pauseLeft = 0.75 + rand() * 1.1;
              break;
            }
          }
          const nA = nodes[a.fromId], nB = nodes[a.toId];
          const t = THREE.MathUtils.clamp(a.dist / a.edgeLen, 0, 1);
          const px = nA.x + (nB.x - nA.x) * t;
          const pz = nA.z + (nB.z - nA.z) * t;
          const gy = getGroundHeight(px, pz) + yOffset;
          a.pos.set(px, gy, pz);
          a.rig.root.position.copy(a.pos);

          const targetYaw = Math.atan2(nB.x - nA.x, nB.z - nA.z);
          let dYaw = targetYaw - a.yaw;
          while (dYaw > Math.PI) dYaw -= Math.PI * 2;
          while (dYaw < -Math.PI) dYaw += Math.PI * 2;
          a.yaw += dYaw * Math.min(1, stepDt * 7.5);
          a.rig.root.rotation.y = a.yaw;
        }
        const ph = animateSilkyPikachuMascot(a.rig, elapsed, nightFactor, a.phase, moving);
        if (a.isHero) walkPhaseUniform.value = ph;
      }
    },
  };
}
