import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, sampleRawElevationM } from './terrain.js';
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
 * Creates a classic Norwegian Lofoten 'Sjark' fishing trawler or small wooden rowboat!
 */
function createNordicFishingBoat({ hullColor = '#284562', cabinColor = '#f4efe4', scale = 1.0, isTrawler = true }) {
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

  // Tapered Nordic boat hull
  const hullLen = isTrawler ? 3.2 : 1.95;
  const hullWid = isTrawler ? 1.15 : 0.76;
  const hullH = isTrawler ? 0.56 : 0.34;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(hullWid, hullH, hullLen * 0.72), hullMat);
  hull.position.y = hullH * 0.32;
  hull.castShadow = true;
  boat.add(hull);

  // Pointed bow prow
  const bow = new THREE.Mesh(new THREE.ConeGeometry(hullWid * 0.64, hullLen * 0.44, 4), hullMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.rotation.y = Math.PI * 0.25;
  bow.scale.set(1.0, 1.0, hullH / (hullWid * 0.9));
  bow.position.set(0, hullH * 0.36, hullLen * 0.52);
  boat.add(bow);

  // Deck plank surface
  const deck = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.88, 0.08, hullLen * 0.68), deckMat);
  deck.position.y = hullH * 0.62;
  boat.add(deck);

  let lanternMat = null;
  if (isTrawler) {
    // Classic Sjark wheelhouse cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.76, 0.85, 1.08), cabinMat);
    cabin.position.set(0, hullH * 0.65 + 0.42, 0.28);
    cabin.castShadow = true;
    boat.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.84, 0.11, 1.22), trimMat);
    roof.position.set(0, hullH * 0.65 + 0.88, 0.28);
    boat.add(roof);

    // Fishing mast & derrick boom
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6), deckMat);
    mast.position.set(0, hullH * 0.65 + 1.15, -0.55);
    boat.add(mast);

    // Warm masthead & wheelhouse lantern for magical night fjord reflections!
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
 * Builds Active Nordic Fishing Trawlers, Moored Harbor Boats, Coastal Pier & Bridge Lanterns,
 * and the Free-Roaming Silky Pikachu + 10 Usagi Mascot Fleet!
 */
export function buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20266793);
  const group = new THREE.Group();
  group.name = 'ReinePropsBoatsAndMascots';
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };

  // =========================================================================
  // 1. CRUISING NORDIC 'SJARK' FISHING TRAWLERS ON OPEN FJORD LOOPS
  // =========================================================================
  const trawlerLoops = [
    {
      pts: [[-20, -36], [16, -56], [46, -60], [66, -34], [36, -24], [-4, -18]],
      speed: 0.020, hull: '#264663', scale: 1.05,
    },
    {
      pts: [[18, 24], [46, 10], [74, 26], [58, 62], [24, 58], [10, 38]],
      speed: 0.018, hull: '#b53f34', scale: 1.0,
    },
    {
      pts: [[105, 55], [165, 20], [210, -28], [218, 46], [158, 108], [92, 98]],
      speed: 0.015, hull: '#2f525a', scale: 1.15,
    },
    {
      pts: [[4, -182], [86, -186], [136, -166], [104, -156], [36, -168], [-22, -172]],
      speed: 0.017, hull: '#304a6e', scale: 1.05,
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
  for (let i = 0; i < trawlerLoops.length; i++) {
    const spec = trawlerLoops[i];
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.06, z)),
      true,
      'centripetal'
    );
    const { root, lanternMat } = createNordicFishingBoat({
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
  // 2. MOORED HARBOR BOATS & WOODEN SKIFFS (Verified Open-Water Spots Near Piers!)
  // =========================================================================
  const harborHubs = [
    { x: -16, z: 14, r: 22, count: 5 },   // Reine Inner Harbor
    { x: -50, z: -8, r: 16, count: 3 },   // Reine North Rorbu Cove
    { x: 118, z: -86, r: 16, count: 4 },  // Sakrisøy Cove
    { x: 242, z: -188, r: 16, count: 3 }, // Hamnøy Bridge Cove
    { x: 64, z: -108, r: 16, count: 2 },  // Olenilsøya Cove
  ];

  const mooredBoats = [];
  const hullPalettes = ['#b84237', '#264663', '#f2ede2', '#d89f38', '#3c625e'];
  for (const hub of harborHubs) {
    let placed = 0;
    for (let tries = 0; tries < 180 && placed < hub.count; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 3.5 + rand() * hub.r;
      const bx = hub.x + Math.cos(a) * r;
      const bz = hub.z + Math.sin(a) * r;
      // Ensure strictly in open water (elev <= 0.06m) and not colliding with another moored boat
      if (sampleRawElevationM(bx, bz) > 0.06) continue;
      if (mooredBoats.some((m) => Math.hypot(m.x - bx, m.z - bz) < 4.5)) continue;

      const isTrawler = rand() < 0.45;
      const { root, lanternMat } = createNordicFishingBoat({
        hullColor: hullPalettes[Math.floor(rand() * hullPalettes.length)],
        cabinColor: '#f5efe4',
        scale: isTrawler ? 0.88 + rand() * 0.20 : 0.92 + rand() * 0.25,
        isTrawler,
      });
      const baseYaw = rand() * Math.PI * 2;
      root.position.set(bx, SEA_WATER_Y + 0.05, bz);
      root.rotation.y = baseYaw;
      group.add(root);
      mooredBoats.push({ root, lanternMat, x: bx, z: bz, baseYaw, phase: rand() * Math.PI * 2 });
      placed++;
    }
  }

  // =========================================================================
  // 3. WARM COASTAL PIER, VILLAGE & BRIDGE LANTERNS
  // =========================================================================
  const lampSpots = [];
  const pushLamp = (x, z, yOverride = null) => {
    if (lampSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 7.5)) return;
    const gy = yOverride !== null ? yOverride : getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.15) return;
    lampSpots.push({ x, y: gy, z });
  };

  // Place warm lanterns along Reine village, Sakrisøy, Olenilsøya & Hamnøy roads
  for (const r of gisData.roads || []) {
    const ring = r.outer;
    if (!ring || ring.length < 3) continue;
    const step = Math.max(2, Math.floor(ring.length / 4));
    for (let i = 0; i < ring.length && lampSpots.length < 88; i += step) {
      const [rx, rz] = ring[i];
      if (rx < bnds.minX + 20 || rx > bnds.maxX - 20 || rz < bnds.minZ + 20 || rz > bnds.maxZ - 20) continue;
      if (sampleRawElevationM(rx, rz) > 0.65 && sampleRawElevationM(rx, rz) < 35) {
        pushLamp(rx, rz);
      }
    }
  }
  // Add glowing deck lamps along Sakrisøy & Hamnøy bridges (aligned to updated bridge endpoints!)
  for (const [sx, sz, ex, ez, peakY] of [
    [55.2, -124.8, 97.8, -117.8, 4.1],
    [213.8, -180.9, 260.4, -181.1, 4.5],
  ]) {
    for (const t of [0.22, 0.50, 0.78]) {
      const lx = THREE.MathUtils.lerp(sx, ex, t);
      const lz = THREE.MathUtils.lerp(sz, ez, t);
      const ly = Math.max(SEA_WATER_Y + 0.65, getGroundHeight(sx, sz)) + Math.sin(t * Math.PI) * peakY + 0.30;
      pushLamp(lx, lz, ly);
    }
  }

  // Warm golden cabin window light-spill pools around Reine, Sakrisøy, Olenilsøya & Hamnøy rorbuer at night!
  const cabinSpills = [];
  for (const b of gisData.buildings || []) {
    if (!Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
    if (cabinSpills.length >= 260) break;
    if (cabinSpills.some((s) => (s.x - b.cx) * (s.x - b.cx) + (s.z - b.cz) * (s.z - b.cz) < 16)) continue;
    cabinSpills.push({ x: b.cx, z: b.cz, scale: Math.min(1.5, 0.85 + Math.sqrt(Math.max(2, b.area || 6)) * 0.14) });
  }
  const spillGeo = new THREE.PlaneGeometry(10.5, 10.5);
  spillGeo.rotateX(-Math.PI / 2);
  const spillMat = new THREE.MeshBasicMaterial({
    map: createWarmGlowPoolTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spillInst = new THREE.InstancedMesh(spillGeo, spillMat, Math.max(1, cabinSpills.length));
  const spillDummy = new THREE.Object3D();
  for (let i = 0; i < cabinSpills.length; i++) {
    const s = cabinSpills[i];
    const gy = Math.max(SEA_WATER_Y + 0.16, getGroundHeight(s.x, s.z) + 0.18);
    spillDummy.position.set(s.x, gy, s.z);
    spillDummy.rotation.set(0, 0, 0);
    spillDummy.scale.set(s.scale, 1, s.scale);
    spillDummy.updateMatrix();
    spillInst.setMatrixAt(i, spillDummy.matrix);
  }
  spillInst.instanceMatrix.needsUpdate = true;
  if (cabinSpills.length > 0) group.add(spillInst);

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
  // Collect verified walkable coastal village nodes across Reine promontory, Sakrisøy & Olenilsøya
  const walkableNodes = [];
  for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
    for (const poly of list) {
      const ring = poly.outer;
      if (!ring || ring.length < 3) continue;
      for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 3))) {
        const [x, z] = ring[i];
        // Keep mascots on Reine village promontory, Olenilsøya & Sakrisøy low walkable lanes
        if (x < -150 || x > 148 || z < -145 || z > 155) continue;
        const elevM = sampleRawElevationM(x, z);
        if (elevM < 0.85 || elevM > 32) continue;
        const f = spatialMask.getFlags(x, z);
        if ((f & (1 | 8)) === 0) walkableNodes.push([x, z]);
      }
    }
  }

  // Choose hero Pikachu start right on Reine village harbor waterfront near Reine Kirke!
  let heroStart = [-44.5, 28.5];
  if (walkableNodes.length > 0) {
    let bestD = Infinity;
    for (const pt of walkableNodes) {
      const d = Math.hypot(pt[0] - -44.5, pt[1] - 28.5);
      if (d < bestD) { bestD = d; heroStart = pt; }
    }
  }

  // Bridge-aware walkable surface height so Pikachu & Usagi roam smoothly over ALL E10 fjord bridges & island roads!
  const reineBridges = [
    { start: [-142.0, -68.8], end: [-122.0, -75.6], peakY: 2.6 },
    { start: [-136.5, 0.6], end: [-127.6, -3.3], peakY: 1.4 },
    { start: [55.2, -124.8], end: [97.8, -117.8], peakY: 4.1 },
    { start: [135.8, -109.8], end: [145.0, -106.4], peakY: 1.35 },
    { start: [213.8, -180.9], end: [260.4, -181.1], peakY: 4.5 },
  ];
  const getWalkHeight = (x, z) => {
    let y = Math.max(SEA_WATER_Y + 0.36, getGroundHeight(x, z));
    for (const br of reineBridges) {
      const sx = br.start[0], sz = br.start[1], ex = br.end[0], ez = br.end[1];
      const dx = ex - sx, dz = ez - sz;
      const lenSq = dx * dx + dz * dz;
      const t = THREE.MathUtils.clamp(((x - sx) * dx + (z - sz) * dz) / lenSq, 0, 1);
      const qx = sx + t * dx, qz = sz + t * dz;
      if ((x - qx) * (x - qx) + (z - qz) * (z - qz) < 4.5 * 4.5) {
        const sY = Math.max(SEA_WATER_Y + 0.46, getGroundHeight(sx, sz) + 0.16);
        const eY = Math.max(SEA_WATER_Y + 0.46, getGroundHeight(ex, ez) + 0.16);
        const deckY = THREE.MathUtils.lerp(sY, eY, t) + Math.sin(t * Math.PI) * br.peakY + 0.10;
        if (deckY > y) y = deckY;
      }
    }
    return y;
  };

  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight: getWalkHeight,
    heroStart,
    usagiCount: 12,
    heroScale: 2.35,
    usagiScaleRange: [1.60, 1.95],
    seed: 20266793,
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
    boatCount: activeBoats.length + mooredBoats.length,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      // Update active trawlers along fjord loops
      for (const b of activeBoats) {
        const u = (b.phase + elapsed * b.speed) % 1;
        b.curve.getPointAt(u, boatPos);
        b.curve.getPointAt((u + 0.008) % 1, boatAhead);
        b.root.position.set(
          boatPos.x,
          SEA_WATER_Y + 0.06 + Math.sin(elapsed * 2.1 + b.phase * 10) * 0.06,
          boatPos.z
        );
        b.root.rotation.y = Math.atan2(boatAhead.x - boatPos.x, boatAhead.z - boatPos.z);
        b.root.rotation.z = Math.sin(elapsed * 1.7 + b.phase * 8) * 0.04;
        if (b.lanternMat) b.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.25, 0.72) * 0.95;
      }

      // Gentle harbor swell bobbing on moored boats
      for (const m of mooredBoats) {
        m.root.position.y = SEA_WATER_Y + 0.05 + Math.sin(elapsed * 1.8 + m.phase) * 0.05;
        m.root.rotation.z = Math.sin(elapsed * 1.4 + m.phase) * 0.045;
        m.root.rotation.y = m.baseYaw + Math.sin(elapsed * 0.6 + m.phase) * 0.05;
        if (m.lanternMat) m.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.30, 0.75) * 0.85;
      }

      // Coastal lantern glow & warm rorbuer cabin light pools at dusk & night
      bulbMat.color.copy(bulbDayCol).lerp(bulbNightCol, THREE.MathUtils.clamp(night * 1.3, 0, 1));
      poolMat.opacity = THREE.MathUtils.smoothstep(night, 0.18, 0.72) * 0.85;
      spillMat.opacity = THREE.MathUtils.smoothstep(night, 0.16, 0.68) * 0.76;
      spillInst.visible = night > 0.05;
      wakeMat.opacity = 0.28 * (1 - night * 0.55);

      // Update Hero Golden Pikachu & 10 Usagi companions
      mascotFleet.update(dt, elapsed, night);
    },
  };
}
