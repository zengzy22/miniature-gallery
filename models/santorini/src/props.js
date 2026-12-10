import * as THREE from 'three';
import { getGroundHeight, getGroundSlope, SEA_WATER_Y } from './terrain.js';
import { applyBoundaryFade } from './snow.js';
import {
  createSilkyPikachuMascot,
  animateSilkyPikachuMascot,
  createRandomMascotFleet,
} from './mascot.js';

function createWarmGlowPoolTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 224, 156, 0.52)');
  grad.addColorStop(0.2, 'rgba(255, 192, 108, 0.34)');
  grad.addColorStop(0.45, 'rgba(245, 152, 68, 0.16)');
  grad.addColorStop(0.75, 'rgba(232, 118, 42, 0.05)');
  grad.addColorStop(1.0, 'rgba(226, 106, 32, 0.0)');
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
  grad.addColorStop(0.0, 'rgba(255, 214, 146, 0.25)');
  grad.addColorStop(0.3, 'rgba(252, 184, 102, 0.15)');
  grad.addColorStop(0.62, 'rgba(238, 146, 68, 0.06)');
  grad.addColorStop(0.88, 'rgba(220, 118, 48, 0.015)');
  grad.addColorStop(1.0, 'rgba(215, 108, 38, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Handcrafted Traditional Greek Wooden Fishing Boat (Caïque / Καΐκι) for Ammoudi & Armeni Bays.
 */
function createGreekFishingBoat(hullColor, trimColor, lanternMat) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.80, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.78, flatShading: true });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#c49d72', roughness: 0.86, flatShading: true });
  const cabinMat = new THREE.MeshStandardMaterial({ color: '#ebe5d8', roughness: 0.88, flatShading: true });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.44, 2.35), hullMat);
  hull.position.y = 0.18;
  hull.castShadow = true;
  g.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.0, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(0.96, 1.0, 0.46);
  bow.position.set(0, 0.2, 1.62);
  bow.castShadow = true;
  g.add(bow);

  const stern = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.75, 4), hullMat);
  stern.rotation.x = -Math.PI / 2;
  stern.rotation.y = Math.PI / 4;
  stern.scale.set(0.96, 1.0, 0.44);
  stern.position.set(0, 0.19, -1.52);
  g.add(stern);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.12, 2.38), trimMat);
  stripe.position.y = 0.38;
  g.add(stripe);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 2.15), deckMat);
  deck.position.y = 0.41;
  g.add(deck);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.78), cabinMat);
  cabin.position.set(0, 0.68, -0.25);
  cabin.castShadow = true;
  g.add(cabin);

  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.88), trimMat);
  cabinRoof.position.set(0, 0.94, -0.25);
  g.add(cabinRoof);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.45, 5), deckMat);
  mast.position.set(0, 1.12, 0.45);
  g.add(mast);

  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), lanternMat);
  lantern.position.set(0, 1.75, 0.45);
  g.add(lantern);

  return g;
}

/**
 * Graceful Aegean White-Sailed Yacht / Catamaran cruising the Caldera waters.
 */
function createAegeanSailboat(trimColor, lanternMat) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: '#ece7dc', roughness: 0.76, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.78, flatShading: true });
  const sailMat = new THREE.MeshStandardMaterial({
    color: '#f2ece0',
    roughness: 0.86,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const mastMat = new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.62 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 3.1), hullMat);
  hull.position.y = 0.16;
  hull.castShadow = true;
  g.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.4, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(0.95, 1.0, 0.36);
  bow.position.set(0, 0.18, 2.2);
  g.add(bow);

  const waterline = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 3.14), trimMat);
  waterline.position.y = 0.3;
  g.add(waterline);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 4.1, 6), mastMat);
  mast.position.set(0, 2.25, 0.2);
  g.add(mast);

  const mainShape = new THREE.Shape();
  mainShape.moveTo(0, 0);
  mainShape.lineTo(-1.85, 0.12);
  mainShape.lineTo(0, 3.35);
  mainShape.closePath();
  const mainGeo = new THREE.ShapeGeometry(mainShape);
  mainGeo.rotateY(Math.PI / 2);
  const mainSail = new THREE.Mesh(mainGeo, sailMat);
  mainSail.position.set(0.05, 0.72, 0.12);
  mainSail.rotation.y = 0.16;
  mainSail.castShadow = true;
  g.add(mainSail);

  const jibShape = new THREE.Shape();
  jibShape.moveTo(0, 0);
  jibShape.lineTo(1.55, 0.05);
  jibShape.lineTo(0, 2.95);
  jibShape.closePath();
  const jibGeo = new THREE.ShapeGeometry(jibShape);
  jibGeo.rotateY(Math.PI / 2);
  const jibSail = new THREE.Mesh(jibGeo, sailMat);
  jibSail.position.set(-0.04, 0.68, 0.32);
  jibSail.rotation.y = 0.22;
  jibSail.castShadow = true;
  g.add(jibSail);

  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), lanternMat);
  lamp.position.set(0, 4.3, 0.2);
  g.add(lamp);

  return g;
}

export function buildSantoriniProps(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'SantoriniPropsAndBoats';
  const bnds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };

  // =========================================================================
  // 1. WARM CLIFFSIDE TERRACE LANTERNS & PROMENADE STREETLAMPS
  // =========================================================================
  const lampCoords = [];
  const spacing = 4.2;
  const gMap = new Map();
  const tryLamp = (x, z, minD = 3.8) => {
    if (lampCoords.length >= 1100) return false;
    if (x < bnds.minX + 80 || x > bnds.maxX - 80 || z < bnds.minZ + 70 || z > bnds.maxZ - 70) return false;
    const f = spatialMask.getFlags(x, z);
    if ((f & 1) !== 0 || (f & 8) !== 0) return false;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.35) return false;
    // Keep Oia's cliffside amphitheater warmly lit while outer rural hillsides stay serene at night
    const inCoreVillage = x >= -138 && x <= 148 && z >= -42 && z <= 32;
    const effMinD = inCoreVillage ? minD : Math.max(minD, 8.8);
    const cx = Math.floor(x / spacing), cz = Math.floor(z / spacing);
    const rCells = inCoreVillage ? 1 : 2;
    for (let dz = -rCells; dz <= rCells; dz++) {
      for (let dx = -rCells; dx <= rCells; dx++) {
        const list = gMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [lx, lz] of list) if ((lx - x) * (lx - x) + (lz - z) * (lz - z) < effMinD * effMinD) return false;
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
        if (len < 1.8) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const cnt = Math.max(1, Math.floor(len / 4.2));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          tryLamp(ax + (bx - ax) * t + nx * 0.32, az + (bz - az) * t + nz * 0.32, 3.6);
        }
      }
    }
  }
  for (const [sx, sz] of gisData.ammoudiSteps || []) {
    tryLamp(sx, sz, 2.8);
  }
  for (let x = -132; x <= -104; x += 4.5) {
    tryLamp(x, 10.5 + (x + 132) * 0.22, 3.2);
  }

  const postGeo = new THREE.CylinderGeometry(0.026, 0.04, 0.96, 5);
  postGeo.translate(0, 0.48, 0);
  const postMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2b313a', roughness: 0.72, flatShading: true }));
  const bulbGeo = new THREE.IcosahedronGeometry(0.095, 0);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#f7efe0', emissive: '#ffba5a', emissiveIntensity: 0.08, roughness: 0.35 })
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
    const y = getGroundHeight(lx, lz) + 0.1;
    dummy.position.set(lx, y, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.98, lz); dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, y + 0.14, lz); dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  if (lampCoords.length > 0) group.add(postInst, bulbInst, poolInst);

  // Building-to-terrace warm sunset/night ambient light spill (Oia's famous golden amphitheater glow!)
  const spills = [];
  for (const b of gisData.buildings || []) {
    if (b.cx < -135 || b.cx > 185 || b.cz < -65 || b.cz > 32) continue;
    spills.push({ x: b.cx, z: b.cz, scale: Math.min(1.35, 0.72 + Math.sqrt(b.area || 18) * 0.032) });
  }
  const spillTex = createBuildingSpillTexture();
  const spillGeo = new THREE.PlaneGeometry(13.5, 13.5);
  spillGeo.rotateX(-Math.PI / 2);
  const spillMat = new THREE.MeshBasicMaterial({
    map: spillTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const spillInst = new THREE.InstancedMesh(spillGeo, spillMat, Math.max(1, spills.length));
  for (let i = 0; i < spills.length; i++) {
    const s = spills[i];
    dummy.position.set(s.x, getGroundHeight(s.x, s.z) + 0.25, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.scale, 1, s.scale);
    dummy.updateMatrix();
    spillInst.setMatrixAt(i, dummy.matrix);
  }
  spillInst.instanceMatrix.needsUpdate = true;
  if (spills.length > 0) group.add(spillInst);

  // =========================================================================
  // 2. AEGEAN BOATS: AMMOUDI & ARMENI MOORED FISHING BOATS + CALDERA SAILBOATS
  // =========================================================================
  const boatLanternMat = new THREE.MeshStandardMaterial({
    color: '#fff1d0',
    emissive: '#ffb84e',
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });

  const mooredBoats = [];
  const mooredSpecs = [
    { x: -133.5, z: 13.8, yaw: 0.4, hull: '#ebe4d6', trim: '#235891', scale: 0.92 },
    { x: -129.0, z: 16.5, yaw: -0.25, hull: '#d9ccb6', trim: '#b84c3c', scale: 0.86 },
    { x: -123.5, z: 18.8, yaw: 0.72, hull: '#ebe4d6', trim: '#2b6b8f', scale: 0.9 },
    { x: -117.2, z: 22.0, yaw: -0.5, hull: '#e2d7c5', trim: '#24588a', scale: 0.85 },
    { x: -112.0, z: 25.5, yaw: 0.35, hull: '#ebe4d6', trim: '#c25b44', scale: 0.82 },
    { x: -125.8, z: 27.2, yaw: 1.15, hull: '#ece6d8', trim: '#1f5692', scale: 0.95 },
    { x: 30.2, z: 21.8, yaw: -0.4, hull: '#ebe4d6', trim: '#235891', scale: 0.88 },
    { x: 37.5, z: 21.2, yaw: 0.55, hull: '#dfd4c2', trim: '#b84f3e', scale: 0.84 },
  ];
  for (let i = 0; i < mooredSpecs.length; i++) {
    const sp = mooredSpecs[i];
    const b = createGreekFishingBoat(sp.hull, sp.trim, boatLanternMat);
    b.position.set(sp.x, SEA_WATER_Y + 0.04, sp.z);
    b.rotation.y = sp.yaw;
    b.scale.setScalar(sp.scale);
    group.add(b);
    mooredBoats.push({ mesh: b, baseYaw: sp.yaw, phase: i * 1.37 });
  }

  const sailboats = [];
  const sailRoutes = [
    {
      pts: [[-138, 44], [-108, 36], [-62, 34], [-22, 42], [-44, 68], [-110, 76]],
      trim: '#1f5692', scale: 1.25, speed: 0.011, t: 0.22,
    },
    {
      pts: [[-48, 36], [-8, 30], [34, 38], [62, 58], [16, 72], [-34, 58]],
      trim: '#2d6a8e', scale: 1.18, speed: 0.0095, t: 0.36,
    },
    {
      pts: [[-158, 22], [-142, 40], [-118, 56], [-145, 76], [-172, 46]],
      trim: '#b65442', scale: 1.12, speed: 0.0105, t: 0.42,
    },
    {
      pts: [[18, 48], [66, 44], [108, 58], [86, 86], [34, 78]],
      trim: '#1f5692', scale: 1.15, speed: 0.0085, t: 0.25,
    },
  ];
  for (let i = 0; i < sailRoutes.length; i++) {
    const r = sailRoutes[i];
    const curve = new THREE.CatmullRomCurve3(
      r.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.06, z)),
      true,
      'centripetal',
      0.5
    );
    const mesh = createAegeanSailboat(r.trim, boatLanternMat);
    mesh.scale.setScalar(r.scale);
    group.add(mesh);
    sailboats.push({ mesh, curve, t: r.t, speed: r.speed, phase: i * 2.1 });
  }

  // =========================================================================
  // 3. LATEST SKILL SILKY FLOWING-FUR PIKACHU + 10 CREAM-WHITE USAGI FLEET!
  //    - Hero 10,800-strand Silky Pikachu strolling Oia's Nikolaou Nomikou cliff promenade
  //    - 10 Cream-White Silky Usagi Bunnies (白色乌萨奇) free-roaming Oia's terraces & hills!
  // =========================================================================
  const heroFurTime = { value: 0 };
  const heroWalkPhase = { value: 0 };
  const heroPikachu = createSilkyPikachuMascot(heroFurTime, heroWalkPhase, { scale: 2.35, seed: 20260919 });
  group.add(heroPikachu.root);

  // Surveyed Oia cliffside marble promenade:
  // Panagia Platsani -> Three Blue Domes terrace -> Naval Museum -> Oia Byzantine Castle
  const rawWalkCoords = [
    [-16.0, -14.8],
    [-26.5, -16.2],
    [-34.5, -15.0],
    [-40.5, -8.5],
    [-46.0, -5.0],
    [-55.0, -6.0],
    [-65.0, -6.8],
    [-72.5, -1.2],
    [-76.8, 8.0],
    [-78.5, 16.2],
  ];
  const walkPts = rawWalkCoords.map(([x, z]) => new THREE.Vector3(x, getGroundHeight(x, z) + 0.16, z));
  const walkCurve = new THREE.CatmullRomCurve3(walkPts, false, 'centripetal', 0.4);
  const curveLen = Math.max(20, walkCurve.getLength());
  let walkT = 0.36;
  let walkDir = 1;
  let heroPause = 0;
  let heroYaw = 0;
  const walkerPos = walkCurve.getPointAt(walkT);
  const walkerNext = new THREE.Vector3();

  // Safe land-only wrapper mask so Usagi bunnies never walk onto steep bare volcanic cliffs or into the sea
  const safeUsagiMask = {
    getFlags(x, z) {
      const f = spatialMask.getFlags(x, z);
      if ((f & (1 | 8)) !== 0) return f;
      if (getGroundHeight(x, z) < SEA_WATER_Y + 3.0) return f | 8;
      if (getGroundSlope(x, z) > 0.42) return f | 1;
      return f;
    },
  };

  const usagiFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask: safeUsagiMask,
    getGroundHeight,
    roamBounds: { minX: -112, maxX: 165, minZ: -95, maxZ: 14 },
    includeHero: false,
    usagiCount: 10,
    usagiScaleRange: [1.55, 2.05],
    yOffset: 0.14,
    seed: 20260718,
  });

  scene.add(group);

  const tmpSailPos = new THREE.Vector3();
  const tmpSailNext = new THREE.Vector3();

  return {
    group,
    lampCount: lampCoords.length,
    boatCount: mooredBoats.length + sailboats.length,
    walkerPosition: walkerPos,
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      const sunsetBoost = state.hour >= 17.2 && state.hour <= 19.4 ? 0.38 : 0.0;
      const glowLvl = Math.min(1.0, Math.max(night, sunsetBoost));

      bulbMat.emissiveIntensity = 0.08 + glowLvl * 2.55;
      poolMat.opacity = glowLvl * 0.74;
      poolInst.visible = glowLvl > 0.03;
      spillMat.opacity = glowLvl * 0.62;
      spillInst.visible = glowLvl > 0.03;
      boatLanternMat.emissiveIntensity = 0.15 + glowLvl * 2.4;

      // Gently bob moored Greek wooden fishing boats in Ammoudi & Armeni Bays
      for (const mb of mooredBoats) {
        mb.mesh.position.y = SEA_WATER_Y + 0.04 + Math.sin(elapsed * 1.65 + mb.phase) * 0.055;
        mb.mesh.rotation.z = Math.sin(elapsed * 1.35 + mb.phase) * 0.055;
        mb.mesh.rotation.x = Math.cos(elapsed * 1.1 + mb.phase) * 0.035;
      }

      // Glide white-sailed Caldera yachts across the deep Aegean Sea
      for (const sb of sailboats) {
        sb.t = (sb.t + dt * sb.speed) % 1.0;
        sb.curve.getPointAt(sb.t, tmpSailPos);
        sb.curve.getPointAt((sb.t + 0.008) % 1.0, tmpSailNext);
        sb.mesh.position.copy(tmpSailPos);
        sb.mesh.position.y += Math.sin(elapsed * 1.45 + sb.phase) * 0.065;
        sb.mesh.rotation.y = Math.atan2(tmpSailNext.x - tmpSailPos.x, tmpSailNext.z - tmpSailPos.z);
        sb.mesh.rotation.z = Math.sin(elapsed * 1.15 + sb.phase) * 0.065;
      }

      // Advance Hero 10,800-strand Silky Pikachu along Oia's cliffside marble promenade
      heroFurTime.value = elapsed;
      let heroMoving = true;
      if (heroPause > 0) {
        heroPause -= dt;
        heroMoving = false;
        heroPikachu.root.rotation.y = heroYaw + Math.sin(elapsed * 1.8) * 0.25;
      } else {
        const heroSpeed = 4.6 / curveLen;
        walkT += dt * heroSpeed * walkDir;
        if (walkT >= 0.96) { walkT = 0.96; walkDir = -1; heroPause = 1.4; }
        if (walkT <= 0.04) { walkT = 0.04; walkDir = 1; heroPause = 1.4; }

        walkCurve.getPointAt(walkT, walkerPos);
        const nextT = THREE.MathUtils.clamp(walkT + 0.012 * walkDir, 0, 1);
        walkCurve.getPointAt(nextT, walkerNext);
        heroPikachu.root.position.copy(walkerPos);
        const targetYaw = Math.atan2(walkerNext.x - walkerPos.x, walkerNext.z - walkerPos.z);
        let dYaw = targetYaw - heroYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        heroYaw += dYaw * Math.min(1, dt * 6.5);
        heroPikachu.root.rotation.y = heroYaw;
      }
      heroWalkPhase.value = animateSilkyPikachuMascot(heroPikachu, elapsed, glowLvl, 0, heroMoving);

      // Update free-roaming 10 Cream-White Usagi Bunnies!
      usagiFleet.update(dt, elapsed, glowLvl);
    },
  };
}
