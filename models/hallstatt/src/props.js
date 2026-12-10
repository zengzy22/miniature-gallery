import * as THREE from 'three';
import { getGroundHeight, LAKE_WATER_Y } from './terrain.js';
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
  grad.addColorStop(0.0, 'rgba(255, 226, 162, 0.54)');
  grad.addColorStop(0.20, 'rgba(255, 196, 112, 0.34)');
  grad.addColorStop(0.45, 'rgba(248, 158, 72, 0.15)');
  grad.addColorStop(0.76, 'rgba(235, 122, 44, 0.04)');
  grad.addColorStop(1.0, 'rgba(230, 108, 34, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Graceful White Alpine Swan (Hallstätter See icon!)
 */
function createAlpineSwan(whiteMat, beakMat, wakeMat) {
  const g = new THREE.Group();
  // Sculpted buoyant body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), whiteMat);
  body.scale.set(0.78, 0.58, 1.38);
  body.position.set(0, 0.14, 0);
  body.castShadow = true;
  // Slightly lifted folded wings
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), whiteMat);
    wing.scale.set(0.48, 0.72, 1.25);
    wing.position.set(s * 0.18, 0.22, -0.05);
    wing.rotation.z = s * -0.25;
    g.add(wing);
  }
  // Curved graceful S-neck
  const neck1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.34, 6), whiteMat);
  neck1.position.set(0, 0.34, 0.28);
  neck1.rotation.x = 0.22;
  const neck2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.24, 6), whiteMat);
  neck2.position.set(0, 0.54, 0.33);
  neck2.rotation.x = -0.20;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), whiteMat);
  head.position.set(0, 0.63, 0.36);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.13, 5), beakMat);
  beak.rotation.x = Math.PI * 0.55;
  beak.position.set(0, 0.61, 0.45);
  // Subtle wake ring on water
  const wake = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.46, 14), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.y = 0.03;

  g.add(body, neck1, neck2, head, beak, wake);
  return g;
}

/**
 * Classic Hallstatt "Stefanie" White-and-Wood Lake Excursion Ferry
 */
function createStefanieFerry(hullMat, woodMat, cabinWinMat, trimMat, wakeMat) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 4.8), hullMat);
  hull.position.set(0, 0.20, 0);
  hull.castShadow = true;
  // Tapered bow
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.84, 1.35, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(0.92, 1.0, 0.44);
  bow.position.set(0, 0.22, 2.92);
  // Mahogany deck & cabin
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 4.65), woodMat);
  deck.position.set(0, 0.48, -0.05);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.68, 2.75), hullMat);
  cabin.position.set(0, 0.86, -0.15);
  cabin.castShadow = true;
  const winBand = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.32, 2.38), cabinWinMat);
  winBand.position.set(0, 0.90, -0.15);
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.10, 2.95), woodMat);
  upperDeck.position.set(0, 1.24, -0.15);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.07, 1.65), trimMat);
  awning.position.set(0, 1.72, -0.45);
  // Stern wake V-trail
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 4.2), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.04, -4.1);

  g.add(hull, bow, deck, cabin, winBand, upperDeck, awning, wake);
  return g;
}

/**
 * Charming Wooden Electric Rental Boat on Hallstätter See
 */
function createElectricBoat(woodMat, canopyMat, wakeMat) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.28, 1.85), woodMat);
  hull.position.y = 0.12;
  hull.castShadow = true;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 4), woodMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(0.88, 1.0, 0.46);
  bow.position.set(0, 0.13, 1.15);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.10, 0.32), canopyMat);
  seat.position.set(0, 0.28, -0.25);
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 1.8), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.03, -1.65);
  g.add(hull, bow, seat, wake);
  return g;
}

/**
 * Builds Hallstatt's Alpine Swans, Lake Ferry & Electric Boats, Wrought-Iron Streetlamps,
 * and Hero Golden Pikachu + 10 Cream-White Usagi Bunnies!
 */
export function buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(47568811);
  const group = new THREE.Group();
  group.name = 'HallstattPropsBoatsAndMascots';

  // =========================================================================
  // 1. GRACEFUL WHITE ALPINE SWANS ON HALLSTÄTTER SEE
  // =========================================================================
  const swanWhiteMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#fbfbf8', roughness: 0.78 }));
  const swanBeakMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#e67d2e', roughness: 0.65 }));
  const wakeMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({ color: '#eef9fa', transparent: true, opacity: 0.34, depthWrite: false })
  );

  const swanOrbits = [
    { cx: 5.5, cz: -14.5, rx: 4.5, rz: 6.0, speed: 0.16, phase: 0.2, scale: 1.18 },  // Right by Christuskirche!
    { cx: 7.2, cz: -12.0, rx: 3.8, rz: 4.8, speed: 0.14, phase: 2.1, scale: 1.12 },
    { cx: 4.5, cz: -28.0, rx: 4.2, rz: 6.5, speed: 0.15, phase: 4.0, scale: 1.15 },  // Classic postcard shore!
    { cx: 6.8, cz: -44.0, rx: 5.0, rz: 7.5, speed: 0.13, phase: 1.3, scale: 1.10 },
    { cx: 14.0, cz: 142.0, rx: 6.2, rz: 5.2, speed: 0.15, phase: 3.2, scale: 1.15 }, // Near Badeinsel Hallstatt!
    { cx: 11.5, cz: 132.0, rx: 5.2, rz: 4.4, speed: 0.17, phase: 5.1, scale: 1.08 },
    { cx: -12.0, cz: 32.0, rx: 4.5, rz: 6.2, speed: 0.14, phase: 0.9, scale: 1.12 }, // Seestraße cove
    { cx: -16.0, cz: 78.0, rx: 5.5, rz: 5.8, speed: 0.15, phase: 2.8, scale: 1.10 }, // Lahn waterfront
  ];

  const swans = swanOrbits.map((cfg) => {
    const mesh = createAlpineSwan(swanWhiteMat, swanBeakMat, wakeMat);
    mesh.scale.setScalar(cfg.scale);
    group.add(mesh);
    return { mesh, ...cfg };
  });

  // =========================================================================
  // 2. HALLSTATT "STEFANIE" LAKE FERRY & WOODEN ELECTRIC BOATS
  // =========================================================================
  const ferryHullMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#f7f5ef', roughness: 0.62 }));
  const ferryWoodMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#7d4d2c', roughness: 0.80 }));
  const ferryTrimMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2b6a88', roughness: 0.65 }));
  const ferryWinMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#263a4d', emissive: '#ffc972', emissiveIntensity: 0.25, roughness: 0.25 })
  );

  const ferryCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(6.5, LAKE_WATER_Y, -13.0),   // Marktplatz Ferry Pier
      new THREE.Vector3(38.0, LAKE_WATER_Y, -28.0),
      new THREE.Vector3(96.0, LAKE_WATER_Y, -38.0),
      new THREE.Vector3(138.0, LAKE_WATER_Y, -18.0), // Near Schloss Grub / Obertraun shore
      new THREE.Vector3(112.0, LAKE_WATER_Y, 55.0),
      new THREE.Vector3(56.0, LAKE_WATER_Y, 118.0),
      new THREE.Vector3(18.0, LAKE_WATER_Y, 118.0),  // Approaching Lahn & Badeinsel
      new THREE.Vector3(14.0, LAKE_WATER_Y, 48.0),
    ],
    true
  );
  const stefanieFerry = createStefanieFerry(ferryHullMat, ferryWoodMat, ferryWinMat, ferryTrimMat, wakeMat);
  group.add(stefanieFerry);

  const electricCanopyMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#d85446', roughness: 0.78 }));
  const boatRoutes = [
    { cx: 34, cz: -55, rx: 18, rz: 28, speed: 0.085, phase: 0.5 },
    { cx: 48, cz: 32, rx: 22, rz: 30, speed: 0.075, phase: 2.3 },
    { cx: 74, cz: -8, rx: 26, rz: 34, speed: 0.068, phase: 4.1 },
    { cx: 32, cz: 92, rx: 16, rz: 22, speed: 0.092, phase: 1.6 },
  ];
  const electricBoats = boatRoutes.map((cfg) => {
    const mesh = createElectricBoat(ferryWoodMat, electricCanopyMat, wakeMat);
    group.add(mesh);
    return { mesh, ...cfg };
  });

  // =========================================================================
  // 3. HISTORIC WROUGHT-IRON ALPINE STREETLAMPS (MARKTPLATZ, GOSAUMÜHLSTRASSE & SEESTRASSE)
  // =========================================================================
  const lampPoints = [];
  const tryAddLamp = (x, z) => {
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 8)) !== 0) return;
    for (const lp of lampPoints) {
      if (Math.hypot(lp[0] - x, lp[1] - z) < 6.8) return;
    }
    lampPoints.push([x, z]);
  };

  // Curated warm streetlamps along Marktplatz & scenic lakeside promenade
  const curatedLamps = [
    [-13.5, -13.5], [-8.0, -13.2], [-13.2, -8.5], [-8.2, -8.4],
    [-6.0, -21.5], [-7.5, -30.5], [-6.8, -40.0], [-4.5, -51.0], [-3.8, -62.0],
    [-11.5, -2.5], [-17.5, 5.5], [-23.0, 14.5], [-31.0, 26.0],
    [-37.5, 42.0], [-39.0, 56.0], [-39.5, 70.0], [-37.5, 84.0],
    [-29.5, 98.0], [-21.5, 112.0], [-14.5, 128.0], [-8.5, 142.0],
    [4.8, 145.5],
  ];
  for (const [lx, lz] of curatedLamps) tryAddLamp(lx, lz);

  // Additional lamps sampled along village roads
  for (const r of gisData.roads || []) {
    if (!r.outer || r.outer.length < 3) continue;
    const p = r.outer[0];
    if (p[0] > -68 && p[0] < 12 && p[1] > -75 && p[1] < 158) {
      tryAddLamp(p[0], p[1]);
    }
    if (lampPoints.length >= 48) break;
  }

  const poleGeo = new THREE.CylinderGeometry(0.055, 0.085, 1.85, 6);
  poleGeo.translate(0, 0.92, 0);
  const poleMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2e3338', roughness: 0.75, metalness: 0.35 }));
  const bulbGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffbe5c', emissiveIntensity: 0.35, roughness: 0.3 })
  );
  const glowGeo = new THREE.PlaneGeometry(5.6, 5.6);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createWarmGlowPoolTexture(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const lampCount = lampPoints.length;
  if (lampCount > 0) {
    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCount);
    const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, lampCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampCount; i++) {
      const [lx, lz] = lampPoints[i];
      const ly = Math.max(LAKE_WATER_Y + 0.22, getGroundHeight(lx, lz));
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx, ly + 1.92, lz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx, ly + 0.18, lz);
      dummy.updateMatrix();
      glowInst.setMatrixAt(i, dummy.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    glowInst.instanceMatrix.needsUpdate = true;
    group.add(poleInst, bulbInst, glowInst);
  }

  // =========================================================================
  // 4. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES STROLLING HALLSTATT!
  //    Using verified lakeside walkable nodes along Gosaumühlstraße, Marktplatz,
  //    Seestraße, and Lahn promenade so mascots stay cleanly on scenic village lanes!
  // =========================================================================
  const customNodes = [];
  const scenicSpine = [
    [-4.2, -62.0], [-4.5, -52.0], [-5.2, -44.0], [-6.8, -36.0], [-8.8, -28.0],
    [-10.2, -20.5], [-10.7, -11.5], [-12.5, -10.5], [-9.2, -10.5],
    [-12.2, -4.5], [-16.5, 2.5], [-21.0, 11.0], [-27.0, 21.0],
    [-33.5, 34.0], [-38.0, 48.0], [-39.5, 62.0], [-39.5, 76.0],
    [-38.5, 88.0], [-33.0, 98.0], [-27.5, 108.0], [-22.0, 118.0],
    [-16.5, 130.0], [-12.0, 140.0], [-5.5, 145.0],
  ];
  for (const pt of scenicSpine) {
    const f = spatialMask.getFlags(pt[0], pt[1]);
    if ((f & 8) === 0) customNodes.push(pt);
  }
  // Add verified village sidewalk & road points in the lakeside & Lahn valley strip
  for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
    for (const poly of list) {
      if (!poly.outer || poly.outer.length < 3) continue;
      for (let i = 0; i < poly.outer.length; i += Math.max(1, Math.floor(poly.outer.length / 3))) {
        const [x, z] = poly.outer[i];
        if (x < -66 || x > 8 || z < -70 || z > 152) continue;
        const f = spatialMask.getFlags(x, z);
        if ((f & (1 | 8)) !== 0) continue;
        if (getGroundHeight(x, z) > LAKE_WATER_Y + 8.5) continue;
        customNodes.push([x, z]);
      }
    }
  }

  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight: (x, z) => Math.max(LAKE_WATER_Y + 0.25, getGroundHeight(x, z)),
    heroStart: [anchors.marktplatz.x, anchors.marktplatz.z],
    usagiCount: 10,
    roamBounds: { minX: -66, maxX: 8, minZ: -70, maxZ: 152 },
    heroScale: 1.95,
    usagiScaleRange: [1.32, 1.62],
    seed: 47561899,
    customNodes,
    yOffset: 0.14,
    includeHero: true,
  });

  scene.add(group);

  const fPos = new THREE.Vector3();
  const fNext = new THREE.Vector3();

  return {
    group,
    lampCount,
    swanCount: swans.length,
    get walkerPosition() { return mascotFleet.walkerPosition; },
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      const glow = THREE.MathUtils.smoothstep(night, 0.20, 0.78);
      bulbMat.emissiveIntensity = 0.25 + glow * 2.4;
      glowMat.opacity = glow * 0.85;
      ferryWinMat.emissiveIntensity = 0.20 + glow * 1.6;

      // 1. Swans gliding gracefully on Hallstätter See
      for (const s of swans) {
        const ang = elapsed * s.speed + s.phase;
        const x = s.cx + Math.cos(ang) * s.rx;
        const z = s.cz + Math.sin(ang) * s.rz;
        const nx = s.cx + Math.cos(ang + 0.05) * s.rx;
        const nz = s.cz + Math.sin(ang + 0.05) * s.rz;
        const bob = Math.sin(elapsed * 2.1 + s.phase) * 0.04;
        s.mesh.position.set(x, LAKE_WATER_Y + bob, z);
        s.mesh.rotation.y = Math.atan2(nx - x, nz - z);
      }

      // 2. Hallstatt "Stefanie" excursion ferry cruising between piers
      const ft = (elapsed * 0.014) % 1.0;
      ferryCurve.getPointAt(ft, fPos);
      ferryCurve.getPointAt((ft + 0.006) % 1.0, fNext);
      stefanieFerry.position.set(fPos.x, LAKE_WATER_Y + Math.sin(elapsed * 1.4) * 0.05, fPos.z);
      stefanieFerry.rotation.y = Math.atan2(fNext.x - fPos.x, fNext.z - fPos.z);

      // 3. Electric rental boats gliding across open glacial water
      for (const b of electricBoats) {
        const ang = elapsed * b.speed + b.phase;
        const x = b.cx + Math.cos(ang) * b.rx;
        const z = b.cz + Math.sin(ang) * b.rz;
        const nx = b.cx + Math.cos(ang + 0.04) * b.rx;
        const nz = b.cz + Math.sin(ang + 0.04) * b.rz;
        b.mesh.position.set(x, LAKE_WATER_Y + Math.sin(elapsed * 1.8 + b.phase) * 0.04, z);
        b.mesh.rotation.y = Math.atan2(nx - x, nz - z);
      }

      // 4. Mascot fleet (Golden Pikachu + 10 Cream-White Usagi bunnies)
      mascotFleet.update(dt, elapsed, night);
    },
  };
}
