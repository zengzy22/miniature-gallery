import * as THREE from 'three';
import { getGroundHeight } from './terrain.js';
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
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 226, 162, 0.50)');
  grad.addColorStop(0.18, 'rgba(255, 196, 112, 0.34)');
  grad.addColorStop(0.42, 'rgba(248, 158, 72, 0.16)');
  grad.addColorStop(0.72, 'rgba(235, 122, 44, 0.05)');
  grad.addColorStop(1.0, 'rgba(230, 108, 34, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingSpillTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 218, 154, 0.24)');
  grad.addColorStop(0.28, 'rgba(255, 190, 110, 0.16)');
  grad.addColorStop(0.6, 'rgba(240, 150, 74, 0.065)');
  grad.addColorStop(0.86, 'rgba(225, 122, 52, 0.015)');
  grad.addColorStop(1.0, 'rgba(220, 110, 40, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 10,800-Strand Ultra-Dense Furry Red Plushie Character Hiking Along the Great Wall!
 * (2x large adorable hero scale = 2.96, strawberry-red -> coral-pink -> rosy-peach velvet fur!)
 */
function createDenseFurryRedPlushie(furTimeUniform) {
  const rand = mulberry32(20261208);
  const walker = new THREE.Group();
  walker.name = 'GreatWallRedPlushie';

  const bodyRig = new THREE.Group();
  walker.add(bodyRig);

  const bootMat = new THREE.MeshStandardMaterial({ color: '#ffe3b3', roughness: 0.72, metalness: 0.04 });
  const bootSoleMat = new THREE.MeshStandardMaterial({ color: '#c96f4a', roughness: 0.85 });

  function makeFoot(side) {
    const fg = new THREE.Group();
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), bootMat);
    shoe.scale.set(0.95, 0.72, 1.38);
    shoe.castShadow = true;
    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.05, 12), bootSoleMat);
    sole.position.y = -0.1;
    sole.scale.set(0.95, 1, 1.32);
    fg.add(shoe, sole);
    fg.position.set(side * 0.22, 0.14, 0.06);
    return fg;
  }

  const leftFoot = makeFoot(-1);
  const rightFoot = makeFoot(1);
  bodyRig.add(leftFoot, rightFoot);

  const fluffGroup = new THREE.Group();
  fluffGroup.position.y = 0.78;
  bodyRig.add(fluffGroup);

  const coreMat = new THREE.MeshStandardMaterial({ color: '#d93243', roughness: 0.94 });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 28, 20), coreMat);
  core.scale.set(1.02, 0.96, 1.0);
  core.castShadow = true;
  core.receiveShadow = true;
  fluffGroup.add(core);

  // 10,800 individual ultra-dense tapered velvet plush fur strands (1 InstancedMesh!)
  const BODY_STRANDS = 9600;
  const EAR_STRANDS = 600;
  const TOTAL_STRANDS = BODY_STRANDS + EAR_STRANDS * 2;

  const strandGeo = new THREE.ConeGeometry(0.021, 0.25, 4, 1, false);
  strandGeo.translate(0, 0.1, 0);

  const furMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, metalness: 0.0 });
  furMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurTime = furTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uFurTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float tipMask = clamp((position.y + 0.025) / 0.25, 0.0, 1.0);
         float fPhase = float(gl_InstanceID) * 0.37 + uFurTime * 5.2;
         transformed.x += sin(fPhase) * 0.019 * tipMask * tipMask;
         transformed.z += cos(fPhase * 0.83) * 0.019 * tipMask * tipMask;`
      );
  };
  furMat.customProgramCacheKey = () => 'badaling-plush-fur-10800-v1';

  const furInst = new THREE.InstancedMesh(strandGeo, furMat, TOTAL_STRANDS);
  furInst.castShadow = true;
  furInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qJitter = new THREE.Quaternion();
  const eulerJit = new THREE.Euler();

  const cDeepRed = new THREE.Color('#d62b3d');
  const cBrightRed = new THREE.Color('#f04155');
  const cCoralPink = new THREE.Color('#ff6e7f');
  const cPeachBelly = new THREE.Color('#ffadb6');
  const tmpCol = new THREE.Color();

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  let sIdx = 0;

  for (let i = 0; i < BODY_STRANDS; i++) {
    const yNorm = 1 - ((i + 0.5) / BODY_STRANDS) * 2;
    const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const theta = goldenAngle * i;
    const nx = Math.cos(theta) * rRing;
    const ny = yNorm;
    const nz = Math.sin(theta) * rRing;
    const px = nx * 0.53, py = ny * 0.50, pz = nz * 0.52;

    const distFace = Math.hypot(px * 0.9, (py - 0.04) * 1.15, pz - 0.56);
    const nearFace = pz > 0.34 && distFace < 0.36;

    dirVec.set(nx, ny * 1.05 - 0.18, nz).normalize();
    qAlign.setFromUnitVectors(upVec, dirVec);
    eulerJit.set((rand() - 0.5) * 0.42, rand() * Math.PI * 2, (rand() - 0.5) * 0.42);
    qJitter.setFromEuler(eulerJit);

    dummy.position.set(px, py, pz);
    dummy.quaternion.copy(qAlign).multiply(qJitter);
    const lenScale = nearFace ? 0.28 : 0.85 + rand() * 0.52 + (ny > 0.65 ? 0.25 : 0);
    const thickScale = nearFace ? 0.6 : 0.82 + rand() * 0.42;
    dummy.scale.set(thickScale, lenScale, thickScale);
    dummy.updateMatrix();
    furInst.setMatrixAt(sIdx, dummy.matrix);

    const bellyMask = Math.max(0, nz) * Math.max(0, 1 - Math.abs(ny + 0.12) * 1.6) * (1 - Math.abs(nx) * 1.2);
    if (bellyMask > 0.35) tmpCol.copy(cCoralPink).lerp(cPeachBelly, (bellyMask - 0.35) * 1.25);
    else if (ny > 0.25) tmpCol.copy(cDeepRed).lerp(cBrightRed, 0.35 + rand() * 0.45);
    else tmpCol.copy(cBrightRed).lerp(cCoralPink, rand() * 0.65);
    tmpCol.multiplyScalar(0.9 + rand() * 0.2);
    furInst.setColorAt(sIdx, tmpCol);
    sIdx++;
  }

  for (const side of [-1, 1]) {
    const earCx = side * 0.36, earCy = 0.48, earCz = 0.04;
    const earCore = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), coreMat);
    earCore.scale.set(0.9, 1.25, 0.85);
    earCore.position.set(earCx, earCy, earCz);
    earCore.rotation.z = -side * 0.32;
    earCore.castShadow = true;
    fluffGroup.add(earCore);

    for (let i = 0; i < EAR_STRANDS; i++) {
      const yN = 1 - ((i + 0.5) / EAR_STRANDS) * 2;
      const rR = Math.sqrt(Math.max(0, 1 - yN * yN));
      const th = goldenAngle * i;
      const ex = Math.cos(th) * rR, ey = yN, ez = Math.sin(th) * rR;
      dirVec.set(ex, ey, ez).normalize();
      qAlign.setFromUnitVectors(upVec, dirVec);
      dummy.position.set(earCx + ex * 0.13, earCy + ey * 0.18, earCz + ez * 0.13);
      dummy.quaternion.copy(qAlign);
      dummy.scale.set(0.75, 0.65 + rand() * 0.45, 0.75);
      dummy.updateMatrix();
      furInst.setMatrixAt(sIdx, dummy.matrix);
      tmpCol.copy(cBrightRed).lerp(cPeachBelly, ey > 0.3 ? 0.55 : 0.15);
      furInst.setColorAt(sIdx, tmpCol);
      sIdx++;
    }
  }
  furInst.instanceMatrix.needsUpdate = true;
  furInst.instanceColor.needsUpdate = true;
  fluffGroup.add(furInst);

  const armGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const armMat = new THREE.MeshStandardMaterial({ color: '#ef4558', roughness: 0.92 });
  const leftArm = new THREE.Mesh(armGeo, armMat);
  leftArm.position.set(-0.62, -0.06, 0.14);
  leftArm.scale.set(1.15, 0.85, 0.9);
  leftArm.castShadow = true;
  fluffGroup.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, armMat);
  rightArm.position.set(0.62, -0.06, 0.14);
  rightArm.scale.set(1.15, 0.85, 0.9);
  rightArm.castShadow = true;
  fluffGroup.add(rightArm);

  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1416', roughness: 0.08, metalness: 0.1 });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const cheekMat = new THREE.MeshStandardMaterial({ color: '#ff96aa', roughness: 0.85 });
  const eyeGeo = new THREE.SphereGeometry(0.105, 18, 14);
  const catchBig = new THREE.SphereGeometry(0.036, 10, 8);
  const catchSmall = new THREE.SphereGeometry(0.017, 8, 6);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.2, 0.1, 0.6);
    eye.scale.set(0.95, 1.15, 0.78);
    fluffGroup.add(eye);
    const c1 = new THREE.Mesh(catchBig, catchMat);
    c1.position.set(side * 0.2 + 0.03, 0.148, 0.676);
    fluffGroup.add(c1);
    const c2 = new THREE.Mesh(catchSmall, catchMat);
    c2.position.set(side * 0.2 - 0.025, 0.068, 0.674);
    fluffGroup.add(c2);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), cheekMat);
    cheek.scale.set(1.3, 0.68, 0.45);
    cheek.position.set(side * 0.34, -0.02, 0.55);
    fluffGroup.add(cheek);
  }

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.02, 8, 16, Math.PI), eyeMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.01, 0.635);
  fluffGroup.add(smile);

  const scarfMat = new THREE.MeshStandardMaterial({ color: '#ffd24c', roughness: 0.86 });
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.095, 10, 24), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.set(0, -0.37, 0.02);
  scarfRing.castShadow = true;
  fluffGroup.add(scarfRing);

  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.42), scarfMat);
  scarfTail.position.set(0.18, -0.38, -0.44);
  scarfTail.rotation.set(-0.22, -0.38, 0);
  scarfTail.castShadow = true;
  fluffGroup.add(scarfTail);

  const walkerLanternMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffd380'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lanternHalo = new THREE.Mesh(new THREE.CircleGeometry(1.7, 18), walkerLanternMat);
  lanternHalo.rotation.x = -Math.PI / 2;
  lanternHalo.position.y = 0.08;
  walker.add(lanternHalo);

  // 2x large hero scale so our furry red hiker shines clearly along the Great Wall!
  walker.scale.setScalar(2.65);

  return {
    root: walker, bodyRig, fluffGroup, leftFoot, rightFoot, leftArm, rightArm, scarfTail, walkerLanternMat,
  };
}

export function buildPropsAndGreatWallWalker(scene, gisData, spatialMask, heroWalkPoints) {
  const group = new THREE.Group();
  group.name = 'BadalingPropsAndWalker';
  const bnds = gisData.meta?.bounds || { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };

  // 1. Dense Soft Scenic Valley Streetlamps + Building-to-Road Night Light Spill
  const lampCoords = [];
  const spacing = 4.8;
  const gMap = new Map();
  const tryLamp = (x, z, minD = 4.4) => {
    if (lampCoords.length >= 1600) return false;
    if (x < bnds.minX + 75 || x > bnds.maxX - 75 || z < bnds.minZ + 70 || z > bnds.maxZ - 70) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & 1) !== 0 || (f & 8) !== 0 || (f & 16) !== 0) return false;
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

  for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
    for (const p of list) {
      const ring = p.outer;
      if (!ring || ring.length < 4) continue;
      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.2) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const cnt = Math.max(1, Math.floor(len / 5.0));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          tryLamp(ax + (bx - ax) * t + nx * 0.35, az + (bz - az) * t + nz * 0.35, 4.4);
        }
      }
    }
  }

  const postGeo = new THREE.CylinderGeometry(0.028, 0.044, 1.08, 5);
  postGeo.translate(0, 0.54, 0);
  const postMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2a2f36', roughness: 0.72, flatShading: true }));
  const bulbGeo = new THREE.IcosahedronGeometry(0.105, 0);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#f7efe0', emissive: '#ffbe62', emissiveIntensity: 0.05, roughness: 0.35 })
  );
  const glowTex = createWarmGlowPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(7.8, 7.8);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, lampCoords.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampCoords.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCoords.length));
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const y = getGroundHeight(lx, lz) + 0.14;
    dummy.position.set(lx, y, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 1.1, lz); dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.12, lz); dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  if (lampCoords.length > 0) group.add(postInst, bulbInst, poolInst);

  // Building-to-road soft ambient spill
  const spills = [];
  for (const b of gisData.buildings || []) {
    if (b.cx < bnds.minX + 75 || b.cx > bnds.maxX - 75 || b.cz < bnds.minZ + 70 || b.cz > bnds.maxZ - 70) continue;
    spills.push({ x: b.cx, z: b.cz, scale: Math.min(1.4, 0.85 + Math.sqrt(b.area || 20) * 0.03) });
  }
  const spillTex = createBuildingSpillTexture();
  const spillGeo = new THREE.PlaneGeometry(14.0, 14.0);
  spillGeo.rotateX(-Math.PI / 2);
  const spillMat = new THREE.MeshBasicMaterial({
    map: spillTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const spillInst = new THREE.InstancedMesh(spillGeo, spillMat, Math.max(1, spills.length));
  for (let i = 0; i < spills.length; i++) {
    const s = spills[i];
    dummy.position.set(s.x, getGroundHeight(s.x, s.z) + 0.24, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.scale, 1, s.scale);
    dummy.updateMatrix();
    spillInst.setMatrixAt(i, dummy.matrix);
  }
  spillInst.instanceMatrix.needsUpdate = true;
  if (spills.length > 0) group.add(spillInst);

  // =========================================================================
  // 2. HERO 10,800-STRAND RED FURRY PLUSHIE HIKING RIGHT ON THE GREAT WALL!
  // =========================================================================
  const furTimeUniform = { value: 0 };
  const walker = createDenseFurryRedPlushie(furTimeUniform);
  group.add(walker.root);

  let walkPts = heroWalkPoints && heroWalkPoints.length >= 4 ? heroWalkPoints : [
    new THREE.Vector3(-40, getGroundHeight(-40, 0) + 1.8, 0),
    new THREE.Vector3(0, getGroundHeight(0, 0) + 1.8, 0),
    new THREE.Vector3(40, getGroundHeight(40, -15) + 1.8, -15),
    new THREE.Vector3(80, getGroundHeight(80, -30) + 1.8, -30),
  ];
  // Build smooth open CatmullRom path right atop the real Great Wall rampart deck (ping-pong uphill & downhill!)
  const walkCurve = new THREE.CatmullRomCurve3(walkPts, false, 'centripetal', 0.35);
  const curveLen = Math.max(20, walkCurve.getLength());
  let walkT = 0.35;
  let walkDir = 1;
  const walkerPos = walkCurve.getPointAt(walkT);
  const walkerNext = new THREE.Vector3();

  // 3. Cute Colorful Mini-Furball Hikers Also Climbing the Great Wall!
  const hikerColors = ['#ffd15c', '#58c9b9', '#b197fc', '#5bb8f5', '#ff9854', '#ff7486'];
  const miniCoreGeo = new THREE.SphereGeometry(0.32, 12, 10);
  const miniSpikeGeo = new THREE.ConeGeometry(0.055, 0.16, 4);
  miniSpikeGeo.translate(0, 0.06, 0);
  const miniEyeMat = new THREE.MeshStandardMaterial({ color: '#1b1416', roughness: 0.15 });
  const miniEyeGeo = new THREE.SphereGeometry(0.052, 8, 8);
  const upV = new THREE.Vector3(0, 1, 0), tmpD = new THREE.Vector3(), qTmp = new THREE.Quaternion();
  const hikers = [];

  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const vMat = new THREE.MeshStandardMaterial({ color: hikerColors[i], roughness: 0.92 });
    const ball = new THREE.Mesh(miniCoreGeo, vMat);
    ball.position.y = 0.38;
    ball.castShadow = true;
    g.add(ball);
    const miniFur = new THREE.InstancedMesh(miniSpikeGeo, vMat, 140);
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let k = 0; k < 140; k++) {
      const yN = 1 - ((k + 0.5) / 140) * 2;
      const rR = Math.sqrt(Math.max(0, 1 - yN * yN));
      const nx = Math.cos(ga * k) * rR, nz = Math.sin(ga * k) * rR;
      tmpD.set(nx, yN, nz).normalize();
      qTmp.setFromUnitVectors(upV, tmpD);
      dummy.position.set(nx * 0.29, 0.38 + yN * 0.29, nz * 0.29);
      dummy.quaternion.copy(qTmp);
      dummy.scale.setScalar(0.9);
      dummy.updateMatrix();
      miniFur.setMatrixAt(k, dummy.matrix);
    }
    miniFur.instanceMatrix.needsUpdate = true;
    g.add(miniFur);
    const eL = new THREE.Mesh(miniEyeGeo, miniEyeMat); eL.position.set(-0.11, 0.42, 0.3);
    const eR = new THREE.Mesh(miniEyeGeo, miniEyeMat); eR.position.set(0.11, 0.42, 0.3);
    g.add(eL, eR);
    g.scale.setScalar(1.35);
    group.add(g);
    hikers.push({ mesh: g, t: 0.1 + i * 0.14, dir: i % 2 === 0 ? 1 : -1, speed: (3.2 + (i % 3) * 0.7) / curveLen, phase: i * 1.7 });
  }

  scene.add(group);

  return {
    group,
    lampCount: lampCoords.length,
    walkerPosition: walkerPos,
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      furTimeUniform.value = elapsed;

      bulbMat.emissiveIntensity = 0.06 + night * 2.45;
      poolMat.opacity = night * 0.72;
      poolInst.visible = night > 0.02;
      spillMat.opacity = night * 0.62;
      spillInst.visible = night > 0.02;

      // Advance Hero 10,800-strand Red Plushie along the Great Wall rampart deck!
      const heroSpeed = 4.2 / curveLen;
      walkT += dt * heroSpeed * walkDir;
      if (walkT >= 0.96) { walkT = 0.96; walkDir = -1; }
      if (walkT <= 0.04) { walkT = 0.04; walkDir = 1; }

      walkCurve.getPointAt(walkT, walkerPos);
      const nextT = THREE.MathUtils.clamp(walkT + 0.008 * walkDir, 0, 1);
      walkCurve.getPointAt(nextT, walkerNext);
      walker.root.position.copy(walkerPos);
      walker.root.rotation.y = Math.atan2(walkerNext.x - walkerPos.x, walkerNext.z - walkerPos.z);

      const hopPhase = elapsed * 7.8;
      const bounce = Math.abs(Math.sin(hopPhase));
      walker.bodyRig.position.y = bounce * 0.24;
      walker.bodyRig.rotation.z = Math.sin(hopPhase) * 0.085;
      const stretchY = 0.92 + bounce * 0.16;
      const squashXZ = 1.04 - bounce * 0.07;
      walker.fluffGroup.scale.set(squashXZ, stretchY, squashXZ);
      walker.leftFoot.position.z = 0.06 + Math.sin(hopPhase) * 0.2;
      walker.rightFoot.position.z = 0.06 - Math.sin(hopPhase) * 0.2;
      walker.leftArm.position.y = -0.06 + Math.sin(hopPhase) * 0.09;
      walker.rightArm.position.y = -0.06 - Math.sin(hopPhase) * 0.09;
      walker.scarfTail.rotation.x = -0.22 + Math.sin(elapsed * 9.5) * 0.15;
      walker.walkerLanternMat.opacity = night * 0.7;

      // Animate mini companion hikers along the Great Wall
      for (const h of hikers) {
        h.t += dt * h.speed * h.dir;
        if (h.t >= 0.95) { h.t = 0.95; h.dir = -1; }
        if (h.t <= 0.05) { h.t = 0.05; h.dir = 1; }
        const p = walkCurve.getPointAt(h.t);
        const pNext = walkCurve.getPointAt(THREE.MathUtils.clamp(h.t + 0.006 * h.dir, 0, 1));
        h.mesh.position.copy(p);
        h.mesh.rotation.y = Math.atan2(pNext.x - p.x, pNext.z - p.z);
        const vb = Math.abs(Math.sin(elapsed * 6.8 + h.phase));
        h.mesh.position.y += vb * 0.16;
      }
    },
  };
}
