import * as THREE from 'three';
import { getGroundHeight } from './terrain.js';
import { applyBoundaryFade } from './snow.js';
import { createRandomMascotFleet } from './mascot.js';

function createWarmGlowPoolTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 224, 152, 0.56)');
  grad.addColorStop(0.20, 'rgba(255, 194, 104, 0.36)');
  grad.addColorStop(0.46, 'rgba(248, 154, 66, 0.16)');
  grad.addColorStop(0.75, 'rgba(235, 120, 40, 0.05)');
  grad.addColorStop(1.0, 'rgba(230, 108, 34, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWinterLightupSpillTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 214, 134, 0.34)');
  grad.addColorStop(0.26, 'rgba(255, 184, 94, 0.22)');
  grad.addColorStop(0.58, 'rgba(242, 146, 62, 0.09)');
  grad.addColorStop(0.86, 'rgba(225, 118, 46, 0.02)');
  grad.addColorStop(1.0, 'rgba(220, 110, 40, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Turning Wooden Irrigation Waterwheel (白川乡水车) beside Ogimachi village canals!
 */
function createWoodenWaterwheel(woodMat, darkTimberMat, waterFoamMat) {
  const root = new THREE.Group();

  // Timber A-frame support & stone trough beside canal
  const standL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.95, 0.10), darkTimberMat);
  standL.position.set(-0.24, 0.45, 0);
  const standR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.95, 0.10), darkTimberMat);
  standR.position.set(0.24, 0.45, 0);
  const trough = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.35), darkTimberMat);
  trough.position.set(0, 0.08, 0.15);
  const chute = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 1.05), woodMat);
  chute.position.set(0.22, 1.02, -0.45);
  chute.rotation.x = 0.26;
  root.add(standL, standR, trough, chute);

  // Rotating wheel hub, dual rims, 8 spokes, and 8 water paddles
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, 0.86, 0);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.56, 6), darkTimberMat);
  axle.rotation.z = Math.PI / 2;
  wheelPivot.add(axle);

  const rimGeo = new THREE.TorusGeometry(0.68, 0.045, 5, 12);
  rimGeo.rotateY(Math.PI / 2);
  const rimL = new THREE.Mesh(rimGeo, woodMat); rimL.position.x = -0.14;
  const rimR = new THREE.Mesh(rimGeo, woodMat); rimR.position.x = 0.14;
  wheelPivot.add(rimL, rimR);

  const spokeGeo = new THREE.BoxGeometry(0.04, 1.36, 0.06);
  const paddleGeo = new THREE.BoxGeometry(0.32, 0.16, 0.04);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI;
    const spL = new THREE.Mesh(spokeGeo, darkTimberMat);
    spL.position.x = -0.14; spL.rotation.x = ang;
    const spR = new THREE.Mesh(spokeGeo, darkTimberMat);
    spR.position.x = 0.14; spR.rotation.x = ang;
    wheelPivot.add(spL, spR);
  }
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const pad = new THREE.Mesh(paddleGeo, woodMat);
    pad.position.set(0, Math.sin(ang) * 0.72, Math.cos(ang) * 0.72);
    pad.rotation.x = -ang;
    wheelPivot.add(pad);
  }
  root.add(wheelPivot);

  // Little shimmering splash ring at the wheel base
  const splash = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.42, 10), waterFoamMat);
  splash.rotation.x = -Math.PI / 2;
  splash.position.set(0, 0.16, 0);
  root.add(splash);

  return { root, wheelPivot, splash };
}

export function buildShirakawagoPropsAndMascots(scene, gisData, spatialMask, anchors) {
  const group = new THREE.Group();
  group.name = 'ShirakawagoPropsAndMascots';
  const bnds = gisData.meta?.bounds || { minX: -217, maxX: 217, minZ: -183, maxZ: 183 };

  // 1. Turning Wooden Irrigation Waterwheels (水车) beside village canals!
  const wheelWoodMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#9c6e44', roughness: 0.90, flatShading: true })
  );
  const wheelDarkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#533c2a', roughness: 0.92, flatShading: true })
  );
  const splashMat = new THREE.MeshBasicMaterial({
    color: '#e6f7fa', transparent: true, opacity: 0.45, depthWrite: false,
  });

  const waterwheelSpots = [
    { x: 17.8, z: -29.5, yaw: 0.12, speed: 0.95 }, // Beside Wada House irrigation canal
    { x: 18.9, z: 3.5, yaw: 0.05, speed: 1.05 },   // Central Ogimachi canal waterwheel
    { x: 24.4, z: 16.5, yaw: -0.08, speed: 0.88 }, // Near Kanda & Nagase Houses
    { x: 13.5, z: 38.2, yaw: 0.18, speed: 1.0 },   // Beside Myozenji Temple canal
  ];
  const waterwheels = [];
  for (const spot of waterwheelSpots) {
    const ww = createWoodenWaterwheel(wheelWoodMat, wheelDarkMat, splashMat);
    ww.root.position.set(spot.x, getGroundHeight(spot.x, spot.z) + 0.04, spot.z);
    ww.root.rotation.y = spot.yaw;
    ww.root.scale.setScalar(1.22);
    group.add(ww.root);
    waterwheels.push({ ...ww, speed: spot.speed });
  }

  // 2. Traditional Wooden Village Street Lanterns (行灯) lining Ogimachi lanes & Deai-bashi approaches!
  const lampCoords = [];
  const spacing = 5.2;
  const gMap = new Map();
  const tryLamp = (x, z, minD = 4.8) => {
    if (lampCoords.length >= 650) return false;
    if (x < bnds.minX + 35 || x > bnds.maxX - 35 || z < bnds.minZ + 35 || z > bnds.maxZ - 35) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 8)) !== 0) return false;
    const cx = Math.floor(x / spacing), cz = Math.floor(z / spacing);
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

  for (const list of [gisData.roads || [], gisData.sidewalks || []]) {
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
          tryLamp(ax + (bx - ax) * t + nx * 0.42, az + (bz - az) * t + nz * 0.42, 4.8);
        }
      }
    }
  }

  // Wooden Edo-style village street lantern posts + warm lantern heads + golden ground glow pools
  const postGeo = new THREE.BoxGeometry(0.08, 1.08, 0.08);
  postGeo.translate(0, 0.54, 0);
  const postMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#463426', roughness: 0.92, flatShading: true })
  );
  const capGeo = new THREE.ConeGeometry(0.22, 0.14, 4);
  capGeo.rotateY(Math.PI / 4);
  const bulbGeo = new THREE.BoxGeometry(0.17, 0.21, 0.17);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#f8efdc', emissive: '#ffbb52', emissiveIntensity: 0.06, roughness: 0.72 })
  );
  const glowTex = createWarmGlowPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(7.2, 7.2);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, lampCoords.length));
  const capInst = new THREE.InstancedMesh(capGeo, postMat, Math.max(1, lampCoords.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampCoords.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCoords.length));
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const y = getGroundHeight(lx, lz) + 0.06;
    dummy.position.set(lx, y, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 1.15, lz); dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 1.30, lz); dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.08, lz); dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  if (lampCoords.length > 0) group.add(postInst, capInst, bulbInst, poolInst);

  // 3. Magical Shirakawa-go Winter Illumination Glow Pools (白川乡冬季点灯祭!)
  // Warm amber-gold illumination spilling across snow-covered lanes & thatched houses at dusk/night!
  const spills = [];
  for (const b of gisData.buildings || []) {
    if (!Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
    if (b.cx < -85 || b.cx > 85 || b.cz < -115 || b.cz > 95) continue;
    spills.push({
      x: b.cx, z: b.cz,
      scale: Math.min(1.55, 0.85 + Math.sqrt(Math.max(2, b.area || 4)) * 0.14),
    });
  }
  spills.push(
    { x: anchors.wada.x, z: anchors.wada.z, scale: 2.3 },
    { x: anchors.kanda.x, z: anchors.kanda.z, scale: 1.9 },
    { x: anchors.nagase.x, z: anchors.nagase.z, scale: 1.9 },
    { x: anchors.myozenjiHall.x, z: anchors.myozenjiHall.z, scale: 2.1 },
    { x: anchors.myozenjiGate.x, z: anchors.myozenjiGate.z, scale: 1.6 },
    { x: anchors.deaiEast.x, z: anchors.deaiEast.z, scale: 1.5 },
    { x: anchors.deaiWest.x, z: anchors.deaiWest.z, scale: 1.5 },
    { x: anchors.shiroyama.x, z: anchors.shiroyama.z, scale: 1.7 }
  );

  const spillTex = createWinterLightupSpillTexture();
  const spillGeo = new THREE.PlaneGeometry(11.5, 11.5);
  spillGeo.rotateX(-Math.PI / 2);
  const spillMat = new THREE.MeshBasicMaterial({
    map: spillTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const spillInst = new THREE.InstancedMesh(spillGeo, spillMat, Math.max(1, spills.length));
  for (let i = 0; i < spills.length; i++) {
    const s = spills[i];
    dummy.position.set(s.x, getGroundHeight(s.x, s.z) + 0.18, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.scale, 1, s.scale);
    dummy.updateMatrix();
    spillInst.setMatrixAt(i, dummy.matrix);
  }
  spillInst.instanceMatrix.needsUpdate = true;
  group.add(spillInst);

  // 4. Hero Silky Golden Pikachu + 10 Cream-White Usagi Bunnies strolling through Ogimachi!
  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight,
    heroStart: [17.0, -4.0], // Starts right on Ogimachi Main Street between Wada House & Kanda House!
    usagiCount: 10,
    roamBounds: {
      minX: -48,
      maxX: 48,
      minZ: -64,
      maxZ: 68,
    },
    heroScale: 1.95,
    usagiScaleRange: [1.38, 1.70],
    seed: 20261210,
    yOffset: 0.12,
  });

  scene.add(group);

  return {
    group,
    lampCount: lampCoords.length,
    waterwheelCount: waterwheels.length,
    walkerPosition: mascotFleet.walkerPosition,
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      const winter = state.weights[3];
      // Winter Illumination Festival boost makes snow-covered Ogimachi glow magically at dusk/night!
      const lightUpBoost = 1.0 + winter * 0.48;

      bulbMat.emissiveIntensity = (0.06 + night * 2.5) * lightUpBoost;
      poolMat.opacity = Math.min(0.95, night * 0.72 * lightUpBoost);
      poolInst.visible = night > 0.02;
      spillMat.opacity = Math.min(0.96, night * 0.66 * lightUpBoost);
      spillInst.visible = night > 0.02;

      // Turn wooden irrigation waterwheels gently along the village canals!
      for (const ww of waterwheels) {
        ww.wheelPivot.rotation.x += dt * ww.speed;
        const pulse = 0.88 + 0.22 * Math.sin(elapsed * 3.8 + ww.speed * 5.0);
        ww.splash.scale.set(pulse, pulse, 1);
      }

      // Update Hero Golden Pikachu & 10 Usagi Bunnies strolling through Ogimachi
      mascotFleet.update(dt, elapsed, night);
    },
  };
}
