import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, getSeaCliffRimZ } from './terrain.js';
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
  grad.addColorStop(0.0, 'rgba(255, 224, 156, 0.56)');
  grad.addColorStop(0.22, 'rgba(255, 192, 108, 0.36)');
  grad.addColorStop(0.48, 'rgba(248, 154, 68, 0.16)');
  grad.addColorStop(0.76, 'rgba(232, 118, 42, 0.05)');
  grad.addColorStop(1.0, 'rgba(225, 104, 32, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a Low-Poly Faroese Sheep (Føroyskur seyður) with fluffy wool coat, dark face/legs & curved horns!
 */
function createFaroeseSheep({ woolMat, faceMat, hornMat, scale = 1.0 }) {
  const sheep = new THREE.Group();

  // Fluffy rounded wool body
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), woolMat);
  body.scale.set(0.88, 0.78, 1.24);
  body.position.set(0, 0.44, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  sheep.add(body);

  // 4 slender dark legs
  for (const sx of [-0.18, 0.18]) {
    for (const sz of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.08), faceMat);
      leg.position.set(sx, 0.17, sz);
      sheep.add(leg);
    }
  }

  // Pivoting head & neck group for gentle grazing animation
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.54, 0.42);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.32), faceMat);
  head.position.set(0, 0, 0.12);
  head.castShadow = true;
  headPivot.add(head);

  // Curved Faroese ram horns
  for (const sx of [-0.15, 0.15]) {
    const horn = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.18), hornMat);
    horn.position.set(sx, 0.08, 0.06);
    horn.rotation.z = sx > 0 ? -0.35 : 0.35;
    headPivot.add(horn);
  }
  sheep.add(headPivot);

  sheep.scale.setScalar(scale);
  return { root: sheep, headPivot };
}

/**
 * Creates a Faroese Wooden Boat (Føroyskur bátur) or North Atlantic Fishing Trawler.
 */
function createAtlanticBoat({ hullColor = '#284562', cabinColor = '#f4efe4', scale = 1.0, isTrawler = true }) {
  const boat = new THREE.Group();

  const hullMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.72, metalness: 0.05, flatShading: true })
  );
  const deckMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#c8b496', roughness: 0.88, metalness: 0.0, flatShading: true })
  );
  const cabinMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: cabinColor, roughness: 0.82, metalness: 0.0, flatShading: true })
  );
  const trimMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#b84237', roughness: 0.80, metalness: 0.0 })
  );

  const hullLen = isTrawler ? 3.2 : 2.1;
  const hullWid = isTrawler ? 1.15 : 0.76;
  const hullH = isTrawler ? 0.56 : 0.34;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(hullWid, hullH, hullLen * 0.72), hullMat);
  hull.position.y = hullH * 0.32;
  hull.castShadow = true;
  boat.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(hullWid * 0.64, hullLen * 0.44, 4), hullMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.rotation.y = Math.PI * 0.25;
  bow.scale.set(1.0, 1.0, hullH / (hullWid * 0.9));
  bow.position.set(0, hullH * 0.36, hullLen * 0.52);
  boat.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.88, 0.08, hullLen * 0.68), deckMat);
  deck.position.y = hullH * 0.62;
  boat.add(deck);

  let lanternMat = null;
  if (isTrawler) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.76, 0.85, 1.08), cabinMat);
    cabin.position.set(0, hullH * 0.65 + 0.42, 0.28);
    cabin.castShadow = true;
    boat.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.84, 0.11, 1.22), trimMat);
    roof.position.set(0, hullH * 0.65 + 0.88, 0.28);
    boat.add(roof);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6), deckMat);
    mast.position.set(0, hullH * 0.65 + 1.15, -0.55);
    boat.add(mast);

    lanternMat = new THREE.MeshBasicMaterial({ color: '#ffd984', transparent: true, opacity: 0.0 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanternMat);
    lamp.position.set(0, hullH * 0.65 + 2.25, -0.55);
    boat.add(lamp);

    const win = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.80, 0.28, 0.72), lanternMat);
    win.position.set(0, hullH * 0.65 + 0.58, 0.34);
    boat.add(win);
  }

  boat.scale.setScalar(scale);
  return { root: boat, lanternMat };
}

/**
 * Builds ~38 Grazing Faroese Sheep across the Gásadalur pastures, Cruising Atlantic Boats in Mykinesfjørður,
 * Village & Cliff Path Lanterns, and the Free-Roaming Pikachu + 10 Usagi Mascot Fleet!
 */
export function buildPropsBoatsAndWalker(scene, gisData, spatialMask) {
  const rand = mulberry32(20266212);
  const group = new THREE.Group();
  group.name = 'GasadalurSheepBoatsAndMascots';

  // =========================================================================
  // 1. GRAZING FAROESE SHEEP FLOCKS (FØROYSKUR SEYÐUR) IN THE VALLEY MEADOWS!
  // =========================================================================
  const woolWhiteMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#f2ede2', roughness: 0.92, metalness: 0.0, flatShading: true })
  );
  const woolBrownMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#7a523b', roughness: 0.92, metalness: 0.0, flatShading: true })
  );
  const woolBlackMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#383534', roughness: 0.92, metalness: 0.0, flatShading: true })
  );
  const faceMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#2b2827', roughness: 0.90, metalness: 0.0, flatShading: true })
  );
  const hornMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#c4b292', roughness: 0.84, metalness: 0.0, flatShading: true })
  );

  // Curated pasture zones around Múlafossur viewpoint, Dalsá stream & Gásadalur village
  const pastureHubs = [
    { x: -16.0, z: 42.0, r: 12.0, count: 9 },  // Múlafossur cliffside meadow!
    { x: -35.0, z: 32.0, r: 11.0, count: 8 },  // West stream meadow above Múlafossur
    { x: -10.0, z: 16.0, r: 14.0, count: 8 },  // East village pasture
    { x: -46.0, z: -12.0, r: 14.0, count: 7 }, // Upper Gásadalsgarður pasture
    { x: 10.0, z: -28.0, r: 14.0, count: 6 },  // Múlafossur Cottages pasture
  ];

  const sheepFlock = [];
  for (const hub of pastureHubs) {
    let placed = 0;
    for (let tries = 0; tries < 80 && placed < hub.count; tries++) {
      const a = rand() * Math.PI * 2;
      const dist = rand() * hub.r;
      const sx = hub.x + Math.cos(a) * dist;
      const sz = hub.z + Math.sin(a) * dist;
      if (sz > getSeaCliffRimZ(sx) - 4.5) continue;
      const f = spatialMask.getFlags(sx, sz);
      if ((f & (1 | 2 | 4 | 8)) !== 0) continue;
      const sy = getGroundHeight(sx, sz);
      if (sy < SEA_WATER_Y + 3.0) continue;

      const r = rand();
      const woolMat = r < 0.62 ? woolWhiteMat : r < 0.84 ? woolBrownMat : woolBlackMat;
      const { root, headPivot } = createFaroeseSheep({
        woolMat,
        faceMat,
        hornMat,
        scale: 1.15 + rand() * 0.35,
      });
      const yaw = rand() * Math.PI * 2;
      root.position.set(sx, sy + 0.04, sz);
      root.rotation.y = yaw;
      group.add(root);
      sheepFlock.push({
        root,
        headPivot,
        phase: rand() * Math.PI * 2,
        speed: 1.4 + rand() * 1.2,
      });
      placed++;
    }
  }

  // =========================================================================
  // 2. CRUISING NORTH ATLANTIC BOATS IN MYKINESFJØRÐUR OFF MÚLAFOSSUR & DRANGARNIR
  // =========================================================================
  const boatLoops = [
    {
      pts: [[-58, 86], [-24, 92], [-4, 118], [-38, 125], [-72, 108]],
      speed: 0.019, hull: '#264663', scale: 1.08,
    },
    {
      pts: [[-118, 132], [-96, 118], [-64, 136], [-68, 168], [-108, 165]],
      speed: 0.016, hull: '#b53f34', scale: 1.05,
    },
  ];

  const wakeMat = new THREE.MeshBasicMaterial({
    color: '#e8f6fc',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const wakeGeo = new THREE.ConeGeometry(0.9, 5.2, 4);
  wakeGeo.rotateX(-Math.PI * 0.5);
  wakeGeo.scale(1, 0.05, 1);

  const activeBoats = [];
  for (const spec of boatLoops) {
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.06, z)),
      true,
      'centripetal'
    );
    const { root, lanternMat } = createAtlanticBoat({
      hullColor: spec.hull,
      cabinColor: '#f4efe4',
      scale: spec.scale,
      isTrawler: true,
    });
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.04, -3.6);
    root.add(wake);
    group.add(root);
    activeBoats.push({ root, lanternMat, curve, speed: spec.speed, phase: rand() });
  }

  // =========================================================================
  // 3. WARM VILLAGE & VIEWPOINT PATH LANTERNS
  // =========================================================================
  const lampSpots = [];
  const pushLamp = (x, z) => {
    if (lampSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 7.2)) return;
    if (z > getSeaCliffRimZ(x) - 3.5) return;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 2.0) return;
    lampSpots.push({ x, y: gy, z });
  };

  for (const r of [...(gisData.roads || []), ...(gisData.sidewalks || [])]) {
    const ring = r.outer;
    if (!ring || ring.length < 3) continue;
    const step = Math.max(2, Math.floor(ring.length / 4));
    for (let i = 0; i < ring.length && lampSpots.length < 68; i += step) {
      const [rx, rz] = ring[i];
      if (rx < -85 || rx > 55 || rz < -70 || rz > 62) continue;
      pushLamp(rx, rz);
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 1.95, 5);
  poleGeo.translate(0, 0.97, 0);
  const poleMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#3b424a', roughness: 0.78, metalness: 0.35 })
  );
  const bulbGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffda88' });
  const poolGeo = new THREE.PlaneGeometry(7.2, 7.2);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: createWarmGlowPoolTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, lampSpots.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampSpots.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampSpots.length));
  const dummy = new THREE.Object3D();

  for (let i = 0; i < lampSpots.length; i++) {
    const p = lampSpots[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 1.98, p.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 0.16, p.z);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, bulbInst, poolInst);

  // =========================================================================
  // 4. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES FLEET!
  // =========================================================================
  const walkableNodes = [];
  for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
    for (const poly of list) {
      const ring = poly.outer;
      if (!ring || ring.length < 3) continue;
      for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 3))) {
        const [x, z] = ring[i];
        if (x < -72 || x > 38 || z < -58 || z > 52) continue;
        if (z > getSeaCliffRimZ(x) - 5.0) continue;
        const gy = getGroundHeight(x, z);
        if (gy < SEA_WATER_Y + 4.0 || gy > 36.0) continue;
        const f = spatialMask.getFlags(x, z);
        if ((f & (1 | 8)) === 0) walkableNodes.push([x, z]);
      }
    }
  }

  let heroStart = [-24.0, 22.0];
  if (walkableNodes.length > 0) {
    let bestD = Infinity;
    for (const pt of walkableNodes) {
      const d = Math.hypot(pt[0] - (-24.0), pt[1] - 22.0);
      if (d < bestD) { bestD = d; heroStart = pt; }
    }
  }

  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight,
    heroStart,
    usagiCount: 10,
    roamBounds: { minX: -72, maxX: 38, minZ: -58, maxZ: 52 },
    heroScale: 2.35,
    usagiScaleRange: [1.60, 1.95],
    seed: 20266212,
    yOffset: 0.08,
    includeHero: true,
  });

  scene.add(group);

  const bulbDayCol = new THREE.Color('#c8d4de');
  const bulbNightCol = new THREE.Color('#ffda82');
  const boatPos = new THREE.Vector3();
  const boatAhead = new THREE.Vector3();

  return {
    group,
    walkerPosition: mascotFleet.walkerPosition,
    lampCount: lampSpots.length,
    boatCount: activeBoats.length,
    sheepCount: sheepFlock.length,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      // Gentle grazing head-nodding on Faroese sheep
      for (const s of sheepFlock) {
        const grazeWave = Math.sin(elapsed * s.speed + s.phase);
        s.headPivot.rotation.x = grazeWave > 0.15 ? 0.42 * grazeWave : -0.08;
        s.headPivot.rotation.y = Math.cos(elapsed * 0.7 + s.phase) * 0.16;
      }

      // Active North Atlantic boats
      for (const b of activeBoats) {
        const u = (b.phase + elapsed * b.speed) % 1;
        b.curve.getPointAt(u, boatPos);
        b.curve.getPointAt((u + 0.008) % 1, boatAhead);
        b.root.position.set(
          boatPos.x,
          SEA_WATER_Y + 0.06 + Math.sin(elapsed * 2.2 + b.phase * 10) * 0.07,
          boatPos.z
        );
        b.root.rotation.y = Math.atan2(boatAhead.x - boatPos.x, boatAhead.z - boatPos.z);
        b.root.rotation.z = Math.sin(elapsed * 1.8 + b.phase * 8) * 0.05;
        if (b.lanternMat) b.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.25, 0.72) * 0.95;
      }

      bulbMat.color.copy(bulbDayCol).lerp(bulbNightCol, THREE.MathUtils.clamp(night * 1.3, 0, 1));
      poolMat.opacity = THREE.MathUtils.smoothstep(night, 0.22, 0.75) * 0.82;
      wakeMat.opacity = 0.28 * (1 - night * 0.55);

      mascotFleet.update(dt, elapsed, night);
    },
  };
}
