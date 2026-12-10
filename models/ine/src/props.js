import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';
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
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 222, 152, 0.50)');
  grad.addColorStop(0.22, 'rgba(255, 190, 102, 0.30)');
  grad.addColorStop(0.48, 'rgba(244, 150, 68, 0.14)');
  grad.addColorStop(0.76, 'rgba(232, 118, 44, 0.04)');
  grad.addColorStop(1.0, 'rgba(226, 106, 32, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterReflectionSpillTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 206, 128, 0.34)');
  grad.addColorStop(0.32, 'rgba(250, 174, 92, 0.18)');
  grad.addColorStop(0.65, 'rgba(236, 140, 64, 0.06)');
  grad.addColorStop(1.0, 'rgba(220, 110, 40, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Handcrafted Traditional Japanese Wooden Fishing Boat (Wasen 和船 / Ine Bay Skiff)
 * moored in front of the Funaya boat garages! Uses shared materials to minimize draw calls.
 */
function createJapaneseFishingBoat(mats, isWhiteSkiff = false) {
  const g = new THREE.Group();
  const hullMat = isWhiteSkiff ? mats.whiteHull : mats.cedarHull;
  const trimMat = isWhiteSkiff ? mats.navyTrim : mats.darkWood;

  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 1.85), hullMat);
  hull.position.y = 0.10;
  hull.castShadow = true;
  g.add(hull);

  // Pointed Japanese wasen upturned bow
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.78, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(0.95, 1.0, 0.42);
  bow.position.set(0, 0.14, 1.24);
  bow.castShadow = true;
  g.add(bow);

  // Gunwale trim & cedar floorboards
  const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 1.88), trimMat);
  gunwale.position.y = 0.24;
  g.add(gunwale);

  // Small wheelhouse or wooden bench thwart
  if (isWhiteSkiff) {
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.48), mats.whiteHull);
    helm.position.set(0, 0.42, -0.25);
    helm.castShadow = true;
    g.add(helm);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.56), trimMat);
    roof.position.set(0, 0.63, -0.25);
    g.add(roof);
  } else {
    const thwart = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.26), mats.cedarHull);
    thwart.position.set(0, 0.24, 0.15);
    g.add(thwart);
  }

  return g;
}

/**
 * Iconic Two-Deck Ine Bay Sightseeing Cruiser (伊根湾めぐり遊覧船) gliding across the sheltered bay!
 */
function createIneSightseeingCruiser(mats, lanternMat) {
  const g = new THREE.Group();

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 4.1), mats.whiteHull);
  hull.position.y = 0.22;
  hull.castShadow = true;
  g.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.08, 1.55, 4), mats.whiteHull);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(0.96, 1.0, 0.40);
  bow.position.set(0, 0.24, 2.75);
  bow.castShadow = true;
  g.add(bow);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.14, 4.16), mats.navyTrim);
  stripe.position.y = 0.36;
  g.add(stripe);

  // Lower enclosed passenger salon with warm glowing window strip
  const salon = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.66, 2.75), mats.whiteHull);
  salon.position.set(0, 0.80, -0.15);
  salon.castShadow = true;
  g.add(salon);

  const winStrip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 2.25), lanternMat);
  winStrip.position.set(0, 0.82, -0.10);
  g.add(winStrip);

  // Upper observation deck & wheelhouse (famous for seagull-feeding tourists!)
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.10, 2.60), mats.cedarHull);
  upperDeck.position.set(0, 1.16, -0.20);
  g.add(upperDeck);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.48, 1.15), mats.whiteHull);
  bridge.position.set(0, 1.44, 0.35);
  bridge.castShadow = true;
  g.add(bridge);

  const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.08, 1.32), mats.navyTrim);
  bridgeRoof.position.set(0, 1.70, 0.35);
  g.add(bridgeRoof);

  // Red-and-white Japanese cruiser funnel & mast light
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.55, 7), mats.buoyRed);
  funnel.position.set(0, 1.56, -0.68);
  g.add(funnel);

  const mastLamp = new THREE.Mesh(new THREE.SphereGeometry(0.10, 6, 5), lanternMat);
  mastLamp.position.set(0, 2.02, 0.45);
  g.add(mastLamp);

  // Subtle translucent foam wake V behind stern
  const wakeGeo = new THREE.PlaneGeometry(1.65, 3.4);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeMesh = new THREE.Mesh(wakeGeo, mats.wakeFoam);
  wakeMesh.position.set(0, 0.04, -3.55);
  g.add(wakeMesh);

  return g;
}

/**
 * Builds Ine Funaya props:
 *  - Traditional Japanese Timber Paper-Lantern Streetlamps (行灯街灯) + warm night glow pools
 *  - Waterfront Funaya reflection shimmer pools at night
 *  - Moored Japanese Wooden Fishing Boats (Wasen) & Skiffs right in front of the Funaya boathouses
 *  - 2 Gliding Ine Bay Sightseeing Cruisers (伊根湾めぐり遊覧船)
 *  - Wooden dock pilings & floating fishing buoys
 *  - Hero Golden Pikachu + 10 Cream-White Usagi Bunnies roaming coastal Route 622 & piers!
 */
export function buildIneProps(scene, gisData, spatialMask, architecture) {
  const rand = mulberry32(20260903);
  const group = new THREE.Group();
  group.name = 'InePropsBoatsAndMascots';
  const bnds = gisData.meta?.bounds || { minX: -233, maxX: 233, minZ: -183, maxZ: 183 };

  // =========================================================================
  // 1. JAPANESE TIMBER PAPER-LANTERN STREETLAMPS ALONG ROUTE 622 & PIERS
  // =========================================================================
  const lampCoords = [];
  const lampSpacing = 5.2;
  const gMap = new Map();
  const tryLamp = (x, z, minD = 4.6) => {
    if (lampCoords.length >= 420) return false;
    if (x < bnds.minX + 35 || x > bnds.maxX - 35 || z < bnds.minZ + 35 || z > bnds.maxZ - 35) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & 1) !== 0 || (f & 8) !== 0) return false;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.25 || gy > SEA_WATER_Y + 14.0) return false;
    const cx = Math.floor(x / lampSpacing), cz = Math.floor(z / lampSpacing);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = gMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [lx, lz] of list) {
          if ((lx - x) * (lx - x) + (lz - z) * (lz - z) < minD * minD) return false;
        }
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
        const cnt = Math.max(1, Math.floor(len / 5.4));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          tryLamp(ax + (bx - ax) * t + nx * 0.35, az + (bz - az) * t + nz * 0.35, 4.6);
        }
      }
    }
  }
  // Extra warm lanterns at Observatory, Mukai Brewery, Ineura Park & Fishing Port
  const extraLamps = [
    [66, -24], [70, -25], [68, -29],
    [-1, -30], [-3, -34],
    [14, -52], [18, -48], [12, -49],
    [76, -15], [82, -17], [60, -19],
  ];
  for (const [lx, lz] of extraLamps) tryLamp(lx, lz, 2.5);

  const postGeo = new THREE.BoxGeometry(0.08, 0.95, 0.08);
  postGeo.translate(0, 0.48, 0);
  const postMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#3b2e26', roughness: 0.85 }));
  const lanternGeo = new THREE.BoxGeometry(0.18, 0.24, 0.18);
  const lanternMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#f8efe0',
      emissive: '#ffb854',
      emissiveIntensity: 0.12,
      roughness: 0.35,
    })
  );
  const glowTex = createWarmGlowPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(7.2, 7.2);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, lampCoords.length));
  const bulbInst = new THREE.InstancedMesh(lanternGeo, lanternMat, Math.max(1, lampCoords.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCoords.length));
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const y = Math.max(SEA_WATER_Y + 0.28, getGroundHeight(lx, lz));
    dummy.position.set(lx, y, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 1.02, lz); dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.15, lz); dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  if (lampCoords.length > 0) group.add(postInst, bulbInst, poolInst);

  // Warm Golden Water-Reflection Spill along the Funaya Boathouses at dusk/night!
  const docks = architecture?.funayaDocks || [];
  const waterSpillMat = new THREE.MeshBasicMaterial({
    map: createWaterReflectionSpillTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const waterSpillGeo = new THREE.PlaneGeometry(6.4, 6.4);
  waterSpillGeo.rotateX(-Math.PI / 2);
  const spillPts = docks.filter((_, idx) => idx % 2 === 0);
  const waterSpillInst = new THREE.InstancedMesh(waterSpillGeo, waterSpillMat, Math.max(1, spillPts.length));
  for (let i = 0; i < spillPts.length; i++) {
    const d = spillPts[i];
    dummy.position.set(d.x + d.dirX * 1.4, SEA_WATER_Y + 0.05, d.z + d.dirZ * 1.4);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    waterSpillInst.setMatrixAt(i, dummy.matrix);
  }
  waterSpillInst.instanceMatrix.needsUpdate = true;
  if (spillPts.length > 0) group.add(waterSpillInst);

  // =========================================================================
  // 2. WOODEN DOCK PILINGS & FLOATING FISHING BUOYS (2 INSTANCED DRAW CALLS)
  // =========================================================================
  const pilingCoords = [];
  const buoyCoords = [];
  for (let i = 0; i < docks.length; i++) {
    const d = docks[i];
    const px = d.x - d.dirZ * (d.wid * 0.42);
    const pz = d.z + d.dirX * (d.wid * 0.42);
    pilingCoords.push([px, pz]);
    if (i % 3 === 0) {
      buoyCoords.push([d.x + d.dirX * 2.2, d.z + d.dirZ * 2.2]);
    }
  }
  const pilingGeo = new THREE.CylinderGeometry(0.07, 0.085, 1.35, 5);
  const pilingMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#4c3a2d', roughness: 0.92 }));
  const pilingInst = new THREE.InstancedMesh(pilingGeo, pilingMat, Math.max(1, pilingCoords.length));
  for (let i = 0; i < pilingCoords.length; i++) {
    dummy.position.set(pilingCoords[i][0], SEA_WATER_Y + 0.15, pilingCoords[i][1]);
    dummy.rotation.set((rand() - 0.5) * 0.06, 0, (rand() - 0.5) * 0.06);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    pilingInst.setMatrixAt(i, dummy.matrix);
  }
  pilingInst.instanceMatrix.needsUpdate = true;
  if (pilingCoords.length > 0) group.add(pilingInst);

  const buoyGeo = new THREE.SphereGeometry(0.18, 6, 5);
  const buoyMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#e25c3e', roughness: 0.65 }));
  const buoyInst = new THREE.InstancedMesh(buoyGeo, buoyMat, Math.max(1, buoyCoords.length));
  for (let i = 0; i < buoyCoords.length; i++) {
    dummy.position.set(buoyCoords[i][0], SEA_WATER_Y + 0.05, buoyCoords[i][1]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 0.78, 1);
    dummy.updateMatrix();
    buoyInst.setMatrixAt(i, dummy.matrix);
  }
  buoyInst.instanceMatrix.needsUpdate = true;
  if (buoyCoords.length > 0) group.add(buoyInst);

  // =========================================================================
  // 3. MOORED JAPANESE FISHING BOATS (WASEN) & 2 BAY SIGHTSEEING CRUISERS
  // =========================================================================
  const boatMats = {
    whiteHull: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#ece7dc', roughness: 0.78, flatShading: true })),
    cedarHull: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#8f6744', roughness: 0.86, flatShading: true })),
    darkWood: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#4c382a', roughness: 0.90, flatShading: true })),
    navyTrim: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2b4d78', roughness: 0.74, flatShading: true })),
    buoyRed: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#cf4834', roughness: 0.72, flatShading: true })),
    wakeFoam: new THREE.MeshBasicMaterial({
      color: '#eafaf8',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  };
  const boatLanternMat = new THREE.MeshStandardMaterial({
    color: '#fff2d6',
    emissive: '#ffbc56',
    emissiveIntensity: 0.16,
    roughness: 0.3,
  });

  const mooredBoats = [];
  const usedBoatPts = [];
  const tryMooredBoat = (x, z, yaw, isWhite) => {
    if (mooredBoats.length >= 28) return;
    for (const [ux, uz] of usedBoatPts) {
      if ((ux - x) * (ux - x) + (uz - z) * (uz - z) < 5.5 * 5.5) return;
    }
    // Confirm open water so boats never clip land
    if (getGroundHeight(x, z) > SEA_WATER_Y + 0.05) return;
    usedBoatPts.push([x, z]);
    const mesh = createJapaneseFishingBoat(boatMats, isWhite);
    mesh.position.set(x, SEA_WATER_Y + 0.02, z);
    mesh.rotation.y = yaw;
    group.add(mesh);
    mooredBoats.push({ mesh, baseYaw: yaw, phase: rand() * Math.PI * 2 });
  };

  // Moored right in front of Funaya boathouses around the crescent horseshoe bay!
  for (let i = 0; i < docks.length; i++) {
    const d = docks[i];
    const bx = d.x + d.dirX * 1.45;
    const bz = d.z + d.dirZ * 1.45;
    // Align bow pointing out into the bay
    const yaw = Math.atan2(d.dirX, d.dirZ) + (rand() - 0.5) * 0.22;
    tryMooredBoat(bx, bz, yaw, rand() < 0.55);
  }
  // Extra fishing boats moored along Ine Fishing Port & Sightseeing Pier
  const harborBoats = [
    [71.5, -13.2, 2.3, true],
    [74.2, -9.8, 2.5, true],
    [68.8, -14.5, 2.1, false],
    [55.5, -16.8, 2.6, true],
    [16.5, -39.5, 2.8, false],
    [-19.5, 4.5, 1.4, false],
    [-33.5, 24.0, 1.3, true],
    [82.5, 42.5, -1.6, true],
  ];
  for (const [bx, bz, yaw, isWhite] of harborBoats) {
    tryMooredBoat(bx, bz, yaw, isWhite);
  }

  // 2 Ine Bay Sightseeing Cruisers (伊根湾めぐり遊覧船) gliding smoothly across the sheltered bay!
  const cruiserSpecs = [
    {
      speed: 0.014,
      phase: 0.08,
      pts: [
        [10, 10],
        [42, 6],
        [62, 22],
        [56, 52],
        [24, 62],
        [-12, 46],
        [-14, 22],
      ],
    },
    {
      speed: 0.011,
      phase: 0.58,
      pts: [
        [36, 14],
        [58, 34],
        [44, 66],
        [20, 88],
        [-2, 66],
        [4, 26],
      ],
    },
  ];
  const cruisers = cruiserSpecs.map((spec) => {
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.04, z)),
      true,
      'centripetal'
    );
    const mesh = createIneSightseeingCruiser(boatMats, boatLanternMat);
    group.add(mesh);
    return { mesh, curve, t: spec.phase, speed: spec.speed };
  });

  // =========================================================================
  // 4. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES (COASTAL ROAMING!)
  // =========================================================================
  // Constrain mascot walking strictly to scenic walkable coastal roads, piers & village lanes
  // (blocking bay water, buildings, AND steep backwoods hillsides above SEA_WATER_Y + 9.5u!)
  const coastalMascotMask = {
    getFlags(x, z) {
      const f = spatialMask.getFlags(x, z);
      if ((f & (1 | 8)) !== 0) return f;
      const gy = getGroundHeight(x, z);
      if (gy < SEA_WATER_Y + 0.22 || gy > SEA_WATER_Y + 9.8) return f | 8;
      return f;
    },
  };

  // Start Hero Pikachu right on the scenic coastal Route 622 near Ineura Park & Mukai Sake Brewery!
  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask: coastalMascotMask,
    getGroundHeight: (x, z) => Math.max(SEA_WATER_Y + 0.28, getGroundHeight(x, z)),
    heroStart: [9.5, -53.8],
    usagiCount: 10,
    roamBounds: { minX: -128, maxX: 122, minZ: -62, maxZ: 74 },
    heroScale: 2.35,
    usagiScaleRange: [1.60, 1.95],
    seed: 20260718,
    yOffset: 0.12,
    includeHero: true,
  });

  scene.add(group);

  const tmpPos = new THREE.Vector3();
  const tmpNext = new THREE.Vector3();

  return {
    group,
    walkerPosition: mascotFleet.walkerPosition,
    lampCount: lampCoords.length,
    boatCount: mooredBoats.length + cruisers.length,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      // Cozy Japanese coastal paper-lantern glow & bay water shimmer at dusk/night
      lanternMat.emissiveIntensity = 0.10 + night * 1.85;
      poolMat.opacity = Math.pow(night, 1.2) * 0.72;
      waterSpillMat.opacity = Math.pow(night, 1.15) * 0.58;
      boatLanternMat.emissiveIntensity = 0.14 + night * 1.65;
      boatMats.wakeFoam.opacity = 0.28 * (1 - night * 0.55);

      // Gentle bay bobbing on moored Funaya fishing boats
      for (let i = 0; i < mooredBoats.length; i++) {
        const b = mooredBoats[i];
        b.mesh.position.y = SEA_WATER_Y + 0.02 + Math.sin(elapsed * 1.45 + b.phase) * 0.035;
        b.mesh.rotation.z = Math.sin(elapsed * 1.15 + b.phase) * 0.04;
        b.mesh.rotation.x = Math.cos(elapsed * 0.95 + b.phase * 1.3) * 0.025;
      }

      // Smooth gliding Ine Bay Sightseeing Cruisers
      for (let i = 0; i < cruisers.length; i++) {
        const c = cruisers[i];
        c.t = (c.t + dt * c.speed) % 1.0;
        c.curve.getPointAt(c.t, tmpPos);
        c.curve.getPointAt((c.t + 0.008) % 1.0, tmpNext);
        c.mesh.position.set(tmpPos.x, SEA_WATER_Y + 0.04 + Math.sin(elapsed * 1.6 + i * 2.1) * 0.03, tmpPos.z);
        c.mesh.rotation.y = Math.atan2(tmpNext.x - tmpPos.x, tmpNext.z - tmpPos.z);
        c.mesh.rotation.z = Math.sin(elapsed * 1.3 + i * 1.7) * 0.025;
      }

      mascotFleet.update(dt, elapsed, night);
    },
  };
}
