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
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 214, 146, 0.56)');
  grad.addColorStop(0.22, 'rgba(255, 178, 96, 0.36)');
  grad.addColorStop(0.48, 'rgba(248, 134, 58, 0.16)');
  grad.addColorStop(0.76, 'rgba(232, 98, 38, 0.05)');
  grad.addColorStop(1.0, 'rgba(225, 84, 28, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a Traditional Jinsha River Wooden Ferry Boat with Curved Canopy & Warm Bow Lantern!
 */
function createJinshaFerryBoat({ scale = 1.0 }) {
  const boat = new THREE.Group();

  const woodMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#6b4d38', roughness: 0.88, metalness: 0.0, flatShading: true })
  );
  const canopyMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#9c7c56', roughness: 0.90, metalness: 0.0, flatShading: true })
  );

  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 2.8), woodMat);
  hull.position.y = 0.18;
  hull.castShadow = true;
  boat.add(hull);

  for (const sz of [-1.55, 1.55]) {
    const prow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.75, 4), woodMat);
    prow.rotation.x = sz > 0 ? Math.PI * 0.45 : -Math.PI * 0.45;
    prow.rotation.y = Math.PI * 0.25;
    prow.position.set(0, 0.24, sz);
    boat.add(prow);
  }

  // Woven bamboo/wood arched river canopy
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 1.35, 6, 1, false, 0, Math.PI), canopyMat);
  canopy.rotation.z = Math.PI * 0.5;
  canopy.rotation.y = Math.PI * 0.5;
  canopy.position.set(0, 0.36, 0);
  canopy.castShadow = true;
  boat.add(canopy);

  const lanternMat = new THREE.MeshBasicMaterial({ color: '#ffb85c', transparent: true, opacity: 0.0 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanternMat);
  lamp.position.set(0, 0.62, 1.45);
  boat.add(lamp);

  boat.scale.setScalar(scale);
  return { root: boat, lanternMat };
}

/**
 * Builds Jinsha River Ferry Boats, Warm Naxi Red Stone-Alley Lanterns,
 * and the Free-Roaming Pikachu + 10 Usagi Mascot Fleet!
 */
export function buildPropsBoatsAndWalker(scene, gisData, spatialMask) {
  const rand = mulberry32(20262748);
  const group = new THREE.Group();
  group.name = 'BaoshanPropsBoatsAndMascots';

  // =========================================================================
  // 1. JINSHA RIVER TRADITIONAL WOODEN FERRY BOATS (金沙江渡船)
  // =========================================================================
  const ferryLoops = [
    {
      pts: [[122, -65], [126, -15], [124, 38], [132, 38], [134, -15], [130, -65]],
      speed: 0.018, scale: 1.15,
    },
    {
      pts: [[108, -14], [122, -10], [128, 12], [116, 16], [108, -2]],
      speed: 0.022, scale: 1.05,
    },
  ];

  const wakeMat = new THREE.MeshBasicMaterial({
    color: '#e6f8f5',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const wakeGeo = new THREE.ConeGeometry(0.85, 4.8, 4);
  wakeGeo.rotateX(-Math.PI * 0.5);
  wakeGeo.scale(1, 0.05, 1);

  const activeBoats = [];
  for (const spec of ferryLoops) {
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.06, z)),
      true,
      'centripetal'
    );
    const { root, lanternMat } = createJinshaFerryBoat({ scale: spec.scale });
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.04, -2.8);
    root.add(wake);
    group.add(root);
    activeBoats.push({ root, lanternMat, curve, speed: spec.speed, phase: rand() });
  }

  // =========================================================================
  // 2. WARM NAXI RED COURTYARD & STONE ALLEY LANTERNS
  // =========================================================================
  const lampSpots = [];
  const pushLamp = (x, z) => {
    if (lampSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 5.5)) return;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 1.0) return;
    lampSpots.push({ x, y: gy, z });
  };

  // Place warm lanterns along the "三横五纵" stone alleys on the Mushroom Rock Monolith
  for (const z of [-28, -18, -10, -2, 6, 15, 24]) {
    for (const x of [-14, -3, 7, 15]) {
      pushLamp(x, z);
    }
  }
  // Plus along the terrace footpaths & roads
  for (const r of [...(gisData.sidewalks || []), ...(gisData.roads || [])]) {
    const ring = r.outer;
    if (!ring || ring.length < 3) continue;
    const step = Math.max(2, Math.floor(ring.length / 4));
    for (let i = 0; i < ring.length && lampSpots.length < 88; i += step) {
      const [rx, rz] = ring[i];
      if (rx < -95 || rx > 95 || rz < -85 || rz > 85) continue;
      pushLamp(rx, rz);
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 1.85, 5);
  poleGeo.translate(0, 0.92, 0);
  const poleMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#4d382c', roughness: 0.84, metalness: 0.1 })
  );
  const bulbGeo = new THREE.SphereGeometry(0.18, 8, 6);
  bulbGeo.scale(1, 1.25, 1);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ff8a48' });
  const poolGeo = new THREE.PlaneGeometry(7.0, 7.0);
  poolGeo.rotateX(-Math.PI * 0.5);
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

    dummy.position.set(p.x, p.y + 1.88, p.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 0.18, p.z);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, bulbInst, poolInst);

  // =========================================================================
  // 3. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES FLEET!
  //    Walks strictly along the rendered "三横五纵" stone alleys & terrace trails!
  // =========================================================================
  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight,
    heroStart: [-1.8, 3.2],
    usagiCount: 10,
    roamBounds: { minX: -58, maxX: 32, minZ: -44, maxZ: 48 },
    heroScale: 2.25,
    usagiScaleRange: [1.55, 1.88],
    seed: 20262748,
    yOffset: 0.14,
    includeHero: true,
  });

  scene.add(group);

  const bulbDayCol = new THREE.Color('#c8523b');
  const bulbNightCol = new THREE.Color('#ffae52');
  const boatPos = new THREE.Vector3();
  const boatAhead = new THREE.Vector3();

  return {
    group,
    walkerPosition: mascotFleet.walkerPosition,
    lampCount: lampSpots.length,
    boatCount: activeBoats.length,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      for (const b of activeBoats) {
        const u = (b.phase + elapsed * b.speed) % 1;
        b.curve.getPointAt(u, boatPos);
        b.curve.getPointAt((u + 0.008) % 1, boatAhead);
        b.root.position.set(
          boatPos.x,
          SEA_WATER_Y + 0.06 + Math.sin(elapsed * 2.0 + b.phase * 10) * 0.05,
          boatPos.z
        );
        b.root.rotation.y = Math.atan2(boatAhead.x - boatPos.x, boatAhead.z - boatPos.z);
        if (b.lanternMat) b.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.25, 0.72) * 0.95;
      }

      bulbMat.color.copy(bulbDayCol).lerp(bulbNightCol, THREE.MathUtils.clamp(night * 1.3, 0, 1));
      poolMat.opacity = THREE.MathUtils.smoothstep(night, 0.22, 0.75) * 0.84;
      wakeMat.opacity = 0.26 * (1 - night * 0.55);

      mascotFleet.update(dt, elapsed, night);
    },
  };
}
