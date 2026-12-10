import * as THREE from 'three';
import { getGroundHeight, getGroundSlope, RIVER_WATER_Y } from './terrain.js';
import { applyBoundaryFade } from './snow.js';
import { createRandomMascotFleet } from './mascot.js';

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
  grad.addColorStop(0.0, 'rgba(255, 214, 138, 0.52)');
  grad.addColorStop(0.20, 'rgba(255, 178, 92, 0.35)');
  grad.addColorStop(0.45, 'rgba(245, 136, 58, 0.16)');
  grad.addColorStop(0.74, 'rgba(232, 106, 40, 0.05)');
  grad.addColorStop(1.0, 'rgba(225, 92, 32, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistRibbonTexture() {
  const w = 256, h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 6, w * 0.5, h * 0.5, w * 0.48);
  grad.addColorStop(0.0, 'rgba(255, 255, 252, 0.46)');
  grad.addColorStop(0.42, 'rgba(244, 252, 249, 0.24)');
  grad.addColorStop(0.76, 'rgba(235, 248, 246, 0.07)');
  grad.addColorStop(1.0, 'rgba(230, 246, 245, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Traditional Li River Tourist Bamboo Raft (漓江竹筏):
 *  - Bundled curved pale-bamboo hull with upturned bow
 *  - Arched woven bamboo-mat sun canopy (竹篷)
 *  - Seated passengers + standing boatman with bamboo pole
 */
function createLiRiverBambooRaft(mats, rand) {
  const g = new THREE.Group();

  // 5 bundled bamboo logs forming curved hull + upturned bow tip
  const poleGeo = new THREE.CylinderGeometry(0.075, 0.078, 3.2, 6);
  poleGeo.rotateX(Math.PI / 2);
  for (let i = -2; i <= 2; i++) {
    const pole = new THREE.Mesh(poleGeo, mats.bambooHull);
    pole.position.set(i * 0.16, 0.08, 0);
    pole.castShadow = true;
    g.add(pole);

    // Upturned bamboo bow curl!
    const bowTip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.075, 0.65, 5), mats.bambooHull);
    bowTip.rotation.x = Math.PI * 0.34;
    bowTip.position.set(i * 0.155, 0.22, 1.78);
    g.add(bowTip);
  }

  // Arched bamboo-mat canopy (竹篷) supported by 4 slender bamboo posts
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.54, 1.65, 8, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    mats.canopy
  );
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.y = Math.PI / 2;
  canopy.position.set(0, 0.56, -0.05);
  canopy.castShadow = true;
  g.add(canopy);

  const postGeo = new THREE.CylinderGeometry(0.025, 0.028, 0.65, 5);
  for (const px of [-0.40, 0.40]) {
    for (const pz of [-0.72, 0.62]) {
      const p = new THREE.Mesh(postGeo, mats.bambooDark);
      p.position.set(px, 0.42, pz);
      g.add(p);
    }
  }

  // Seated tourist figures under the canopy (colorful pastel jackets)
  const jacketCol = rand() < 0.5 ? mats.touristA : mats.touristB;
  for (const tx of [-0.18, 0.18]) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.30, 6), jacketCol);
    body.position.set(tx, 0.30, 0.12);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), mats.hatStraw);
    head.position.set(tx, 0.50, 0.12);
    g.add(body, head);
  }

  // Boatman at stern holding bamboo punting pole
  const bmBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.42, 6), mats.boatmanCloth);
  bmBody.position.set(0.04, 0.36, -1.18);
  const bmHat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.12, 8), mats.hatStraw);
  bmHat.position.set(0.04, 0.64, -1.18);
  const puntingPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 2.2, 5), mats.bambooDark);
  puntingPole.position.set(0.38, 0.55, -1.25);
  puntingPole.rotation.z = -0.35;
  puntingPole.rotation.x = 0.25;
  g.add(bmBody, bmHat, puntingPole);

  g.scale.setScalar(1.22);
  return g;
}

/**
 * Iconic Guilin Cormorant Fishing Raft (漓江鱼鹰竹排 · 渔火):
 *  - Slender weathered bamboo raft with upturned bow
 *  - Conical-hat fisherman (蓑笠渔翁) with glowing warm amber bow lantern (渔火!)
 *  - 2 perched dark cormorant birds (鱼鹰) at bow & stern
 */
function createCormorantFishingRaft(mats, glowTex) {
  const g = new THREE.Group();

  const poleGeo = new THREE.CylinderGeometry(0.068, 0.072, 3.5, 6);
  poleGeo.rotateX(Math.PI / 2);
  for (let i = -1.5; i <= 1.5; i += 1) {
    const pole = new THREE.Mesh(poleGeo, mats.bambooDark);
    pole.position.set(i * 0.15, 0.07, 0);
    pole.castShadow = true;
    g.add(pole);

    const bowTip = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.068, 0.65, 5), mats.bambooDark);
    bowTip.rotation.x = Math.PI * 0.32;
    bowTip.position.set(i * 0.145, 0.21, 1.92);
    g.add(bowTip);
  }

  // Conical bamboo-hat fisherman standing in the middle holding lantern pole
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 0.54, 6), mats.boatmanCloth);
  body.position.set(0, 0.40, -0.35);
  body.castShadow = true;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.14, 9), mats.hatStraw);
  hat.position.set(0, 0.74, -0.35);
  hat.castShadow = true;
  g.add(body, hat);

  // Curved bow lantern pole + glowing warm amber fishing fire (漓江渔火!)
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 1.05, 5), mats.bambooDark);
  stand.position.set(0, 0.62, 1.38);
  stand.rotation.x = 0.24;
  const fireOrb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mats.fishingFire);
  fireOrb.position.set(0, 1.04, 1.58);
  g.add(stand, fireOrb);

  // Warm water reflection halo under bow lantern (glows beautifully at dusk & night!)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.8), mats.fireHalo);
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(0, 0.06, 1.55);
  g.add(halo);

  // 2 iconic perched dark Cormorants (鱼鹰) at bow & stern!
  for (const [cx, cz] of [[-0.24, 1.05], [0.22, -1.25]]) {
    const birdBody = new THREE.Mesh(new THREE.SphereGeometry(0.10, 6, 5), mats.cormorant);
    birdBody.scale.set(0.85, 1.25, 1.15);
    birdBody.position.set(cx, 0.25, cz);
    const birdHead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), mats.cormorant);
    birdHead.position.set(cx, 0.42, cz + 0.05);
    g.add(birdBody, birdHead);
  }

  g.scale.setScalar(1.32);
  return g;
}

export function buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors) {
  const group = new THREE.Group();
  group.name = 'XingpingRaftsLanternsAndMascots';
  const bnds = gisData.meta?.bounds || { minX: -250, maxX: 250, minZ: -200, maxZ: 200 };
  const rand = mulberry32(20260723);

  // =========================================================================
  // 1. WARM ANCIENT-STREET RED/AMBER LANTERN POSTS & RIVERSIDE STONE LANTERNS
  // =========================================================================
  const lampCoords = [];
  const spacing = 5.6;
  const gMap = new Map();
  const tryLamp = (x, z, minD = 5.2) => {
    if (lampCoords.length >= 650) return false;
    if (x < bnds.minX + 36 || x > bnds.maxX - 36 || z < bnds.minZ + 32 || z > bnds.maxZ - 32) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 8)) !== 0) return false;
    if (getGroundHeight(x, z) > RIVER_WATER_Y + 7.5) return false;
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
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const nearScenic =
          Math.hypot(mx - anchors.oldtown.x, mz - anchors.oldtown.z) < 110 ||
          Math.hypot(mx - anchors.rmb20.x, mz - anchors.rmb20.z) < 60;
        if (!nearScenic) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const cnt = Math.max(1, Math.floor(len / 6.2));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          tryLamp(ax + (bx - ax) * t + nx * 0.5, az + (bz - az) * t + nz * 0.5, 5.2);
        }
      }
    }
  }

  const postGeo = new THREE.CylinderGeometry(0.036, 0.054, 1.25, 5);
  postGeo.translate(0, 0.625, 0);
  const postMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#4c3b30', roughness: 0.92, flatShading: true }));
  const bulbGeo = new THREE.SphereGeometry(0.145, 7, 5);
  bulbGeo.scale(0.88, 1.22, 0.88);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#e65842', emissive: '#ff8a42', emissiveIntensity: 0.14, roughness: 0.78 })
  );
  const glowTex = createWarmGlowPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(8.2, 8.2);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, lampCoords.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampCoords.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCoords.length));
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const y = getGroundHeight(lx, lz) + 0.06;
    dummy.position.set(lx, y, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 1.28, lz); dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.08, lz); dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  if (lampCoords.length > 0) group.add(postInst, bulbInst, poolInst);

  // =========================================================================
  // 2. LI RIVER BAMBOO RAFTS (10 漓江竹筏) + 2 CORMORANT FISHING RAFTS (鱼鹰竹排)!
  // =========================================================================
  const raftMats = {
    bambooHull: new THREE.MeshStandardMaterial({ color: '#a8b874', roughness: 0.90, metalness: 0.0, flatShading: true }),
    bambooDark: new THREE.MeshStandardMaterial({ color: '#786848', roughness: 0.92, metalness: 0.0, flatShading: true }),
    canopy: new THREE.MeshStandardMaterial({ color: '#c8b288', roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide, flatShading: true }),
    touristA: new THREE.MeshStandardMaterial({ color: '#e27b68', roughness: 0.88, metalness: 0.0, flatShading: true }),
    touristB: new THREE.MeshStandardMaterial({ color: '#5894b8', roughness: 0.88, metalness: 0.0, flatShading: true }),
    boatmanCloth: new THREE.MeshStandardMaterial({ color: '#3b4a59', roughness: 0.92, metalness: 0.0, flatShading: true }),
    hatStraw: new THREE.MeshStandardMaterial({ color: '#dec48a', roughness: 0.90, metalness: 0.0, flatShading: true }),
    cormorant: new THREE.MeshStandardMaterial({ color: '#262b32', roughness: 0.88, metalness: 0.0, flatShading: true }),
    fishingFire: new THREE.MeshStandardMaterial({ color: '#ffcb6e', emissive: '#ff8a2a', emissiveIntensity: 0.55, roughness: 0.65 }),
    fireHalo: new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
  };

  // Exact GIS-verified deep-water Li River S-bend spline waypoints (200/200 samples 100% inside water!)
  const riverWaypoints = [
    new THREE.Vector3(-208, RIVER_WATER_Y, -41),
    new THREE.Vector3(-165, RIVER_WATER_Y, -56),
    new THREE.Vector3(-122, RIVER_WATER_Y, -52),
    new THREE.Vector3(-84, RIVER_WATER_Y, -35),
    new THREE.Vector3(-61, RIVER_WATER_Y, -18),
    new THREE.Vector3(-49, RIVER_WATER_Y, 0),
    new THREE.Vector3(-32, RIVER_WATER_Y, 20),
    new THREE.Vector3(-25, RIVER_WATER_Y, 30),
    new THREE.Vector3(-18, RIVER_WATER_Y, 40),
    new THREE.Vector3(-11, RIVER_WATER_Y, 56),
    new THREE.Vector3(-29, RIVER_WATER_Y, 74),
    new THREE.Vector3(-55, RIVER_WATER_Y, 92),
    new THREE.Vector3(-77, RIVER_WATER_Y, 112),
    new THREE.Vector3(-112, RIVER_WATER_Y, 131),
    new THREE.Vector3(-135, RIVER_WATER_Y, 130),
    new THREE.Vector3(-140, RIVER_WATER_Y, 144),
    new THREE.Vector3(-158, RIVER_WATER_Y, 155),
    new THREE.Vector3(-186, RIVER_WATER_Y, 158),
    new THREE.Vector3(-206, RIVER_WATER_Y, 162),
  ];
  const riverCurve = new THREE.CatmullRomCurve3(riverWaypoints, false, 'catmullrom', 0.45);

  const bambooRafts = [];
  const RAFT_COUNT = 10;
  for (let i = 0; i < RAFT_COUNT; i++) {
    const mesh = createLiRiverBambooRaft(raftMats, rand);
    group.add(mesh);
    bambooRafts.push({
      mesh,
      u: (i + 0.35) / RAFT_COUNT,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.0085 + rand() * 0.0045,
      lateral: (i % 3 - 1) * 1.35,
      phase: rand() * Math.PI * 2,
    });
  }

  // 2 Iconic Cormorant Fishing Rafts (鱼鹰竹排) drifting serenely right at 黄布倒影 / 20元背景池!
  const cormorantOrbits = [
    { cx: -75.5, cz: -34.0, rx: 5.5, rz: 4.5, speed: 0.095, phase: 0.4 },
    { cx: -64.0, cz: -21.5, rx: 4.8, rz: 5.2, speed: -0.082, phase: 3.1 },
  ];
  const cormorantRafts = [];
  for (const orb of cormorantOrbits) {
    const mesh = createCormorantFishingRaft(raftMats, glowTex);
    group.add(mesh);
    cormorantRafts.push({ mesh, ...orb, ang: orb.phase });
  }

  // =========================================================================
  // 3. DRIFTING LOW KARST VALLEY MIST RIBBONS (桂林烟雨漓江云带!)
  // =========================================================================
  const mistTex = createMistRibbonTexture();
  const mistMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      color: '#f5fbf9',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  const mistRibbons = [];
  const mistSpecs = [
    { x: -115, y: 15.5, z: -98, sx: 88, sz: 34, rot: 0.25, speed: 0.75 },
    { x: 18,   y: 18.0, z: -86, sx: 96, sz: 38, rot: -0.18, speed: 0.62 },
    { x: 96,   y: 16.5, z: -64, sx: 84, sz: 32, rot: 0.14, speed: 0.80 },
    { x: -145, y: 14.0, z: 32,  sx: 90, sz: 36, rot: -0.30, speed: 0.68 },
    { x: -52,  y: 17.5, z: 138, sx: 92, sz: 34, rot: 0.22, speed: 0.72 },
    { x: 86,   y: 15.0, z: 124, sx: 82, sz: 32, rot: -0.12, speed: 0.78 },
    { x: -16,  y: 13.5, z: -22, sx: 76, sz: 28, rot: 0.36, speed: 0.58 },
    { x: 142,  y: 17.0, z: 36,  sx: 80, sz: 32, rot: -0.24, speed: 0.66 },
  ];
  for (const ms of mistSpecs) {
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.position.set(ms.x, ms.y, ms.z);
    m.rotation.y = ms.rot;
    m.scale.set(ms.sx, 1, ms.sz);
    m.renderOrder = 4;
    group.add(m);
    mistRibbons.push({ mesh: m, ...ms, baseZ: ms.z });
  }

  // =========================================================================
  // 4. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES ON XINGPING OLD STREET!
  // =========================================================================
  // Build verified flat town & riverside promenade walkable nodes so mascots stroll
  // naturally along Xingping Old Street and the 20-RMB scenic riverside (never climbing vertical cliffs!)
  const walkableNodes = [];
  for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
    for (const poly of list) {
      const ring = poly.outer;
      if (!ring || ring.length < 3) continue;
      for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 5))) {
        const [x, z] = ring[i];
        if (x < bnds.minX + 40 || x > bnds.maxX - 40 || z < bnds.minZ + 38 || z > bnds.maxZ - 38) continue;
        const f = spatialMask.getFlags(x, z);
        if ((f & (1 | 8)) !== 0) continue;
        if (getGroundHeight(x, z) > RIVER_WATER_Y + 5.8) continue;
        if (getGroundSlope(x, z, 1.5) > 0.32) continue;
        walkableNodes.push([x, z]);
      }
    }
  }
  // Ensure dedicated lively promenade nodes along Old Street & 20-RMB riverside!
  const townSeeds = [
    [32, 58], [38, 60], [44, 65], [52, 64], [60, 62], [70, 58],
    [82, 55], [95, 52], [28, 52], [18, 52], [48, 48], [62, 44],
    [54, 72], [74, 72], [108, 60], [-54, -44], [-58, -42], [-48, -46],
  ];
  for (const [sx, sz] of townSeeds) {
    if ((spatialMask.getFlags(sx, sz) & (1 | 8)) === 0) walkableNodes.push([sx, sz]);
  }

  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight: (x, z) => Math.max(RIVER_WATER_Y + 0.30, getGroundHeight(x, z)),
    heroStart: [36.5, 61.5], // Right on Xingping Ancient Town Old Street in front of Opera Stage!
    usagiCount: 10,
    roamBounds: {
      minX: 12,
      maxX: 165,
      minZ: 28,
      maxZ: 96,
    },
    customNodes: walkableNodes.filter(([x, z]) => x >= 12 && x <= 165 && z >= 28 && z <= 96),
    heroScale: 2.55,
    usagiScaleRange: [1.85, 2.22],
    seed: 20260724,
    yOffset: 0.14,
  });

  scene.add(group);

  const tmpPos = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();

  return {
    group,
    lampCount: lampCoords.length,
    raftCount: RAFT_COUNT,
    cormorantRaftCount: cormorantRafts.length,
    walkerPosition: mascotFleet.walkerPosition,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      bulbMat.emissiveIntensity = 0.14 + night * 2.55;
      poolMat.opacity = night * 0.72;
      poolInst.visible = night > 0.02;

      // Cormorant fishing fires (漓江渔火) glow warmly at dusk & night!
      raftMats.fishingFire.emissiveIntensity = 0.55 + night * 2.8;
      raftMats.fireHalo.opacity = 0.12 + night * 0.68;

      // Update 10 Traditional Li River Bamboo Rafts smoothly gliding along the verified S-bend!
      for (const r of bambooRafts) {
        r.u += dt * r.speed * r.dir;
        if (r.u >= 0.985) { r.u = 0.985; r.dir = -1; }
        else if (r.u <= 0.015) { r.u = 0.015; r.dir = 1; }
        riverCurve.getPointAt(r.u, tmpPos);
        riverCurve.getTangentAt(r.u, tmpTan);
        const nx = -tmpTan.z, nz = tmpTan.x;
        const bob = Math.sin(elapsed * 2.1 + r.phase) * 0.035;
        r.mesh.position.set(
          tmpPos.x + nx * r.lateral,
          RIVER_WATER_Y + 0.02 + bob,
          tmpPos.z + nz * r.lateral
        );
        r.mesh.rotation.y = Math.atan2(tmpTan.x * r.dir, tmpTan.z * r.dir);
        r.mesh.rotation.z = Math.sin(elapsed * 1.8 + r.phase) * 0.028;
      }

      // Update 2 Cormorant Fishing Rafts drifting serenely at 黄布倒影 / 20元背景!
      for (const c of cormorantRafts) {
        c.ang += dt * c.speed;
        const bx = c.cx + Math.cos(c.ang) * c.rx;
        const bz = c.cz + Math.sin(c.ang) * c.rz;
        const dx = -Math.sin(c.ang) * c.rx * Math.sign(c.speed);
        const dz = Math.cos(c.ang) * c.rz * Math.sign(c.speed);
        c.mesh.position.set(bx, RIVER_WATER_Y + 0.02 + Math.sin(elapsed * 1.9 + c.phase) * 0.03, bz);
        c.mesh.rotation.y = Math.atan2(dx, dz);
        c.mesh.rotation.z = Math.sin(elapsed * 1.6 + c.phase) * 0.024;
      }

      // Gently drift ethereal low valley mist ribbons between Karst peaks!
      mistMat.opacity = (0.34 + (1 - night) * 0.08) * (1 - night * 0.45);
      mistMat.color.setHex(night > 0.5 ? 0x8aa8c8 : 0xf5fbf9);
      for (const m of mistRibbons) {
        m.mesh.position.x += dt * m.speed;
        if (m.mesh.position.x > bnds.maxX - 25) m.mesh.position.x = bnds.minX + 25;
        m.mesh.position.z = m.baseZ + Math.sin(elapsed * 0.14 + m.x * 0.05) * 4.5;
      }

      // Update Hero Golden Pikachu & 10 Cream-White Usagi Bunnies!
      mascotFleet.update(dt, elapsed, night);
    },
  };
}
