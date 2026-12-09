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

/**
 * Charming drifting low-poly puffy miniature clouds floating gently over Washington D.C.!
 * - Smoothly tinted by the 24-hour clock (crisp white midday, warm peach-gold at dawn/sunset, moonlit silver-indigo at night)
 * - Casts soft subtle moving shadows over the miniature city & parks below!
 */
export function buildDriftingClouds(scene, bounds = null, baseAlt = 88) {
  const b = bounds || { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };
  const safeMinX = b.minX + 90;
  const safeMaxX = b.maxX - 90;
  const safeMinZ = b.minZ + 80;
  const safeMaxZ = b.maxZ - 80;
  const group = new THREE.Group();
  group.name = 'DriftingClouds';

  const rand = mulberry32(19840704);

  const cloudMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.94,
    metalness: 0.0,
    flatShading: true,
    transparent: true,
    opacity: 0.88,
  });

  const puffGeo = new THREE.IcosahedronGeometry(1.0, 1);
  const clouds = [];
  const CLOUD_COUNT = 24;

  for (let i = 0; i < CLOUD_COUNT; i++) {
    const cg = new THREE.Group();
    const puffCount = 4 + Math.floor(rand() * 4);
    const scaleBase = 2.8 + rand() * 3.4;

    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      const offsetFrac = p / Math.max(1, puffCount - 1) - 0.5;
      const r = (1 - Math.abs(offsetFrac) * 0.65) * (0.85 + rand() * 0.4);
      puff.position.set(
        offsetFrac * scaleBase * 1.45,
        (rand() - 0.35) * scaleBase * 0.25,
        (rand() - 0.5) * scaleBase * 0.65
      );
      puff.scale.set(r * scaleBase * 0.72, r * scaleBase * 0.44, r * scaleBase * 0.58);
      puff.rotation.set(rand() * 0.4, rand() * Math.PI, rand() * 0.4);
      puff.castShadow = true;
      cg.add(puff);
    }

    const x = safeMinX + rand() * (safeMaxX - safeMinX);
    const y = baseAlt + rand() * 18;
    const z = safeMinZ + rand() * (safeMaxZ - safeMinZ);
    cg.position.set(x, y, z);
    cg.rotation.y = (rand() - 0.5) * 0.45;
    group.add(cg);

    clouds.push({
      mesh: cg,
      baseY: y,
      speed: 1.4 + rand() * 1.5,
      phase: rand() * Math.PI * 2,
    });
  }

  scene.add(group);

  const dayCol = new THREE.Color('#ffffff');
  const sunsetCol = new THREE.Color('#ffd3ba');
  const nightCol = new THREE.Color('#5a6d94');
  const tmpCol = new THREE.Color();

  return {
    group,
    update(dt, elapsed, state) {
      const h = state.hour;
      const night = state.nightFactor;
      const winter = state.weights[3];

      // Warm golden-peach cloud glow right around sunrise (~6:15) and sunset (~18:00)
      const sunriseWarmth = Math.max(0, 1 - Math.abs(h - 6.3) / 1.8);
      const sunsetWarmth = Math.max(0, 1 - Math.abs(h - 18.0) / 1.8);
      const golden = Math.max(sunriseWarmth, sunsetWarmth);

      tmpCol.copy(dayCol).lerp(sunsetCol, golden * 0.85).lerp(nightCol, night * 0.88);
      cloudMat.color.copy(tmpCol);
      cloudMat.opacity = 0.86 + winter * 0.08 - night * 0.22;

      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        c.mesh.position.y = c.baseY + Math.sin(elapsed * 0.65 + c.phase) * 0.55;
        if (c.mesh.position.x > safeMaxX) {
          c.mesh.position.x = safeMinX;
        }
        // Smoothly shrink clouds to 0 near inner safe borders so NO cloud ever drifts outside the boundary!
        const dIn = Math.min(c.mesh.position.x - safeMinX, safeMaxX - c.mesh.position.x);
        const sFade = THREE.MathUtils.smoothstep(dIn, 0, 55);
        c.mesh.scale.setScalar(Math.max(0.001, sFade));
        c.mesh.visible = sFade > 0.02;
      }
    },
  };
}
