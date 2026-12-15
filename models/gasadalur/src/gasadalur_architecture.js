import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, isNearLevelRoad, getDalsaStreamX } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { applyArchGroundAOShader } from './surface_shaders.js';
import { normalizeAndMerge, createAiryNightWindowMaterial } from './building_templates.js';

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
 * Resolves exact 1:1 world anchors in Gásadalur, Faroe Islands from real OSM & Terrarium DEM features.
 */
export function resolveGasadalurAnchors(gisData) {
  const findBldg = (substr, fbX, fbZ) => {
    const m = (gisData.buildings || []).find((b) => (b.name || '').toLowerCase().includes(substr.toLowerCase()));
    return m ? { x: m.cx, z: m.cz } : { x: fbX, z: fbZ };
  };
  const findLm = (substr, fbX, fbZ) => {
    const m = (gisData.landmarks || []).find((l) => (l.name || '').toLowerCase().includes(substr.toLowerCase()));
    return m ? { x: m.x, z: m.z } : { x: fbX, z: fbZ };
  };

  const villageCenter = findLm('gásadalur', -30.5, 14.1);
  const mulafossur = findLm('múlafossur', -28.45, 55.43);
  const gasadalsgardur = findLm('gásadalsgarður', -56.2, 2.4);
  const mulafossurCottages = findLm('múlafossur cottages', 19.2, -45.35);
  const arnafjall = findLm('árnafjall', -30.9, -386.6);
  const eysturtindur = findLm('eysturtindur', 300.6, -118.2);
  const oldSchool = findBldg('school', -56.2, 10.7);

  return {
    villageCenter,
    mulafossur,
    mulafossurViewpoint: { x: -10.5, z: 58.0 },
    gasadalsgardur,
    mulafossurCottages,
    oldSchool,
    streamBridge: { x: getDalsaStreamX(18.5), z: 18.5 },
    wwiiStairs: { x: -42.0, z: 38.0 },
    tunnelPortal: { x: 46.5, z: 76.5 },
    tindholmur: { x: -150.0, z: 195.0 },
    drangarnir: { x: -84.0, z: 150.0 },
    arnafjall,
    eysturtindur,
    clearZones: [
      { x: mulafossur.x, z: mulafossur.z, r: 9.0 },
      { x: -10.5, z: 58.0, r: 6.5 },
      { x: -23.5, z: 18.5, r: 5.5 },
      { x: 46.5, z: 76.5, r: 7.0 },
    ],
  };
}

function computePolygonOBB(outer) {
  let bestAngle = 0;
  let longestSq = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % outer.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const d2 = dx * dx + dz * dz;
    if (d2 > longestSq) {
      longestSq = d2;
      bestAngle = Math.atan2(dz, dx);
    }
  }
  const cos = Math.cos(-bestAngle), sin = Math.sin(-bestAngle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of outer) {
    const u = x * cos - z * sin;
    const v = x * sin + z * cos;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  const lenU = Math.max(1.2, maxU - minU);
  const lenV = Math.max(1.1, maxV - minV);
  const midU = (minU + maxU) * 0.5;
  const midV = (minV + maxV) * 0.5;
  const cCos = Math.cos(bestAngle), cSin = Math.sin(bestAngle);
  const cx = midU * cCos - midV * cSin;
  const cz = midU * cSin + midV * cCos;
  if (lenV > lenU) {
    return { cx, cz, len: lenV, wid: lenU, angle: bestAngle + Math.PI * 0.5 };
  }
  return { cx, cz, len: lenU, wid: lenV, angle: bestAngle };
}

function createGableRoofGeometry(len, wid, ridgeH, eaveOverhangX = 0.24, eaveOverhangZ = 0.28, thick = 0.22) {
  const hl = len * 0.5 + eaveOverhangX;
  const hw = wid * 0.5 + eaveOverhangZ;
  const pos = [];
  const pushTri = (a, b, c) => pos.push(...a, ...b, ...c);
  const pushQuad = (a, b, c, d) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  const fL = [-hl, 0, hw];
  const fR = [hl, 0, hw];
  const bL = [-hl, 0, -hw];
  const bR = [hl, 0, -hw];
  const rL = [-hl, ridgeH, 0];
  const rR = [hl, ridgeH, 0];

  pushQuad(fL, fR, rR, rL);
  pushQuad(bR, bL, rL, rR);
  pushTri(fR, bR, rR);
  pushTri(bL, fL, rL);
  pushQuad(bL, bR, fR, fL);

  const capW = Math.min(0.16, hw * 0.16);
  const capH = thick * 0.65;
  const c0 = [-hl, ridgeH + capH, capW], c1 = [hl, ridgeH + capH, capW];
  const c2 = [hl, ridgeH + capH, -capW], c3 = [-hl, ridgeH + capH, -capW];
  pushQuad(c0, c1, c2, c3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function placeGeo(geo, x, y, z, yaw = 0) {
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(x, y, z);
  return geo;
}

/**
 * Pushes an authentic Faroese Turf-Roof House (Sethús við Flagtaki / Gróttekja):
 * - Whitewashed basalt stone basement plinth (kjallari) grounded into the valley pasture
 * - Tarred black-brown vertical timber walls (or Nordic red/white/ochre)
 * - Crisp white window surrounds, corner posts & gable bargeboards
 * - Thick living grass turf roof (turfRoof) or corrugated slate roof
 */
function pushFaroeseHouse({
  buckets,
  windowMatrices,
  frameBucket,
  obb,
  wallBucketKey,
  hasTurfRoof,
  baseY,
  wallH,
  ridgeH,
  rand,
}) {
  const { cx, cz, len, wid, angle } = obb;
  const yaw = -angle;
  const clampedLen = THREE.MathUtils.clamp(len, 1.45, 10.5);
  const clampedWid = THREE.MathUtils.clamp(wid, 1.25, 7.2);

  // 1. Whitewashed / Basalt Stone Basement Plinth (Kjallari) grounded deep into hillside
  const cosY0 = Math.cos(yaw), sinY0 = Math.sin(yaw);
  let minCornerY = baseY;
  for (const sx of [-0.5, 0.5]) {
    for (const sz of [-0.5, 0.5]) {
      const wx = cx + sx * clampedLen * cosY0 + sz * clampedWid * sinY0;
      const wz = cz - sx * clampedLen * sinY0 + sz * clampedWid * cosY0;
      minCornerY = Math.min(minCornerY, getGroundHeight(wx, wz));
    }
  }
  const plinthBottom = minCornerY - 1.85;
  const plinthTop = baseY + 0.34;
  const skirtH = Math.max(1.85, plinthTop - plinthBottom);
  const plinth = new THREE.BoxGeometry(clampedLen + 0.18, skirtH, clampedWid + 0.18);
  const plinthKey = rand() < 0.65 ? 'whiteBasement' : 'stonePlinth';
  buckets[plinthKey].push(placeGeo(plinth, cx, plinthBottom + skirtH * 0.5, cz, yaw));

  // 2. Main Timber Wall Body + Solid Gable Wall Triangles
  const body = new THREE.BoxGeometry(clampedLen, wallH, clampedWid);
  buckets[wallBucketKey].push(placeGeo(body, cx, baseY + 0.32 + wallH * 0.5, cz, yaw));

  const gPos = [];
  const hl = clampedLen * 0.5 - 0.02;
  const hw = clampedWid * 0.5 - 0.02;
  const pushT = (a, b, c) => gPos.push(...a, ...b, ...c);
  pushT([hl, 0, hw], [hl, 0, -hw], [hl, ridgeH - 0.04, 0]);
  pushT([-hl, 0, -hw], [-hl, 0, hw], [-hl, ridgeH - 0.04, 0]);
  const gableGeo = new THREE.BufferGeometry();
  gableGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  gableGeo.computeVertexNormals();
  buckets[wallBucketKey].push(placeGeo(gableGeo, cx, baseY + 0.32 + wallH, cz, yaw));

  // 3. Thick Living Faroese Grass Turf Roof (Flagtak) or Slate Roof
  const roofBucketKey = hasTurfRoof
    ? (rand() < 0.58 ? 'turfRoofLush' : 'turfRoofDeep')
    : 'roofSlateDark';
  const roofGeo = createGableRoofGeometry(clampedLen, clampedWid, ridgeH, 0.26, 0.30, hasTurfRoof ? 0.28 : 0.14);
  buckets[roofBucketKey].push(placeGeo(roofGeo, cx, baseY + 0.32 + wallH - 0.04, cz, yaw));

  // 4. Crisp White Faroese Corner Trim Posts & Gable Bargeboards
  const trimW = 0.11;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.BoxGeometry(trimW, wallH + 0.04, trimW);
      post.translate(sx * (clampedLen * 0.5 + 0.01), 0.32 + wallH * 0.5, sz * (clampedWid * 0.5 + 0.01));
      buckets.whiteTrim.push(placeGeo(post, cx, baseY, cz, yaw));
    }
    const slopeLen = Math.hypot(clampedWid * 0.5 + 0.32, ridgeH);
    const slopeAng = Math.atan2(ridgeH, clampedWid * 0.5 + 0.32);
    for (const side of [-1, 1]) {
      const board = new THREE.BoxGeometry(0.11, 0.16, slopeLen);
      board.rotateX(side * slopeAng);
      board.translate(
        sx * (clampedLen * 0.5 + 0.24),
        0.32 + wallH + ridgeH * 0.5 - 0.02,
        side * (clampedWid * 0.25 + 0.13)
      );
      buckets.whiteTrim.push(placeGeo(board, cx, baseY, cz, yaw));
    }
  }

  // 5. Crisp White Window Frames + Warm Glowing Amber Windows
  const floors = wallH > 2.25 ? 2 : 1;
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const addWindow = (lx, ly, lz, rotY, ww = 0.44, wh = 0.54) => {
    const wx = cx + lx * cosY + lz * sinY;
    const wz = cz - lx * sinY + lz * cosY;
    const wy = baseY + 0.32 + ly;

    const frame = new THREE.BoxGeometry(ww + 0.12, wh + 0.12, 0.07);
    frame.rotateY(rotY + yaw);
    frame.translate(wx, wy, wz);
    frameBucket.push(frame);

    dummy.position.set(wx + Math.sin(rotY + yaw) * 0.032, wy, wz + Math.cos(rotY + yaw) * 0.032);
    dummy.rotation.set(0, rotY + yaw, 0);
    dummy.scale.set(ww, wh, 1);
    dummy.updateMatrix();
    windowMatrices.push(dummy.matrix.clone());
  };

  const countLong = Math.max(1, Math.min(4, Math.floor(clampedLen / 1.45)));
  for (let fl = 0; fl < floors; fl++) {
    const wy = floors === 1 ? wallH * 0.54 : wallH * (fl === 0 ? 0.34 : 0.74);
    for (let i = 0; i < countLong; i++) {
      const lx = countLong === 1 ? 0 : -clampedLen * 0.34 + (i / (countLong - 1)) * clampedLen * 0.68;
      addWindow(lx, wy, clampedWid * 0.5 + 0.02, 0);
      addWindow(lx, wy, -(clampedWid * 0.5 + 0.02), Math.PI);
    }
    if (clampedWid >= 1.65) {
      addWindow(clampedLen * 0.5 + 0.02, wy, 0, Math.PI * 0.5);
      addWindow(-(clampedLen * 0.5 + 0.02), wy, 0, -Math.PI * 0.5);
    }
  }
}

/**
 * Hero Landmarks of Gásadalur:
 * 1. Dalsá Stone Arch Footbridge & Múlafossur Cliffside Viewpoint Platform (-10.5, 58.0)
 * 2. 1940 British WWII Cliffside Boat-Landing Stairway (-42.0, 38.0)
 * 3. Gásadalstunnilin (2004 Mountain Tunnel Portal) at (38.0, 24.0)
 * 4. Drangarnir Natural Basalt Sea-Arch (Stóri Drangur) at (-82.0, 148.0)
 * 5. Dry-Stone Faroese Sheep Pasture Walls (Gróthús / Garður)
 */
function pushGasadalurHeroLandmarks(buckets, anchors) {
  // 1. Dalsá Stone Footbridge along the footpath to Múlafossur (aligned cleanly perpendicular to stream!)
  const bz = 16.5;
  const bx = getDalsaStreamX(bz);
  const streamYaw = -Math.atan2(getDalsaStreamX(bz + 1.0) - getDalsaStreamX(bz - 1.0), 2.0);
  const by = Math.max(13.0, getGroundHeight(bx, bz));
  const bridgeArch = new THREE.BoxGeometry(4.0, 0.52, 2.0);
  buckets.stonePlinth.push(placeGeo(bridgeArch, bx, by + 0.36, bz, streamYaw));
  for (const sz of [-0.88, 0.88]) {
    const rail = new THREE.BoxGeometry(4.0, 0.44, 0.18);
    rail.translate(0, 0.42, sz);
    buckets.stonePlinth.push(placeGeo(rail, bx, by + 0.36, bz, streamYaw));
  }

  // 2. Múlafossur Cliffside Viewpoint Platform & Stone Parapet (-10.5, 58.0)
  const vx = anchors.mulafossurViewpoint.x, vz = anchors.mulafossurViewpoint.z;
  const vy = Math.max(13.0, getGroundHeight(vx, vz));
  const viewPad = new THREE.CylinderGeometry(3.2, 3.6, 1.2, 12);
  viewPad.translate(vx, vy - 0.35, vz);
  buckets.stonePlinth.push(viewPad);
  const parapet = new THREE.BoxGeometry(4.6, 0.58, 0.30);
  parapet.rotateY(-0.38);
  parapet.translate(vx - 0.8, vy + 0.48, vz + 1.8);
  buckets.stonePlinth.push(parapet);

  // 3. 1940 British WWII Cliffside Landing Stairway descending the basalt cliff at (-42.0, 38.0)
  const sx = anchors.wwiiStairs.x, sz = anchors.wwiiStairs.z;
  const topY = Math.max(12.5, getGroundHeight(sx, sz - 2.0));
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const stepY = THREE.MathUtils.lerp(topY, SEA_WATER_Y + 0.6, t);
    const zig = (i % 6 < 3 ? 1 : -1) * 0.38;
    const stepBox = new THREE.BoxGeometry(1.05, 0.80, 1.25);
    stepBox.translate(sx - i * 0.40 + zig, stepY, sz + i * 0.34);
    buckets.stonePlinth.push(stepBox);
  }

  // 4. Gásadalstunnilin (2004 Mountain Road Tunnel Portal) embedded into eastern mountainside at (46.5, 76.5)
  const tx = anchors.tunnelPortal.x, tz = anchors.tunnelPortal.z;
  const ty = Math.max(12.0, getGroundHeight(tx, tz));
  const pYaw = -0.35;
  // Basalt rock portal headwall + concrete tunnel collar + dark bore
  const rockMound = new THREE.CylinderGeometry(4.2, 5.4, 4.6, 8);
  rockMound.scale(1.15, 1.0, 0.9);
  buckets.stonePlinth.push(placeGeo(rockMound, tx + 2.2, ty + 1.6, tz + 0.8, pYaw));
  const portalWall = new THREE.BoxGeometry(1.6, 3.2, 4.8);
  buckets.whiteBasement.push(placeGeo(portalWall, tx, ty + 1.35, tz, pYaw));
  const portalBore = new THREE.BoxGeometry(1.85, 2.15, 2.75);
  buckets.wallTarBlack.push(placeGeo(portalBore, tx - 0.18, ty + 0.95, tz, pYaw));

  // 5. Drangarnir Natural Sea-Arch Stack (Stóri Drangur) in Mykinesfjørður at (-84.0, 150.0)
  const dx = anchors.drangarnir.x, dz = anchors.drangarnir.z;
  const leftPillar = new THREE.ConeGeometry(4.2, 16.5, 6);
  leftPillar.translate(dx - 3.8, SEA_WATER_Y + 7.2, dz - 1.2);
  const rightPillar = new THREE.ConeGeometry(3.6, 14.8, 6);
  rightPillar.translate(dx + 3.6, SEA_WATER_Y + 6.4, dz + 1.2);
  const archSpan = new THREE.BoxGeometry(8.8, 3.6, 4.2);
  archSpan.rotateY(0.32);
  archSpan.translate(dx, SEA_WATER_Y + 9.8, dz);
  buckets.stonePlinth.push(leftPillar, rightPillar, archSpan);

  // 6. Subtle Terrain-Conforming Faroese Dry-Stone Paddock Walls around the upper farmstead (strictly off roads & stream!)
  const wallRuns = [
    [[-68, -6], [-62, -11], [-54, -14], [-46, -15]],
    [[-64, 14], [-58, 19], [-51, 24], [-44, 27]],
  ];
  for (const run of wallRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      const [ax, az] = run[i], [bx2, bz2] = run[i + 1];
      const totalLen = Math.hypot(bx2 - ax, bz2 - az);
      const subSegs = Math.max(2, Math.ceil(totalLen / 2.4));
      for (let s = 0; s < subSegs; s++) {
        const t0 = s / subSegs, t1 = (s + 1) / subSegs;
        const sx0 = THREE.MathUtils.lerp(ax, bx2, t0), sz0 = THREE.MathUtils.lerp(az, bz2, t0);
        const sx1 = THREE.MathUtils.lerp(ax, bx2, t1), sz1 = THREE.MathUtils.lerp(az, bz2, t1);
        const mx = (sx0 + sx1) * 0.5, mz = (sz0 + sz1) * 0.5;
        if (isNearLevelRoad(mx, mz, 1.35)) continue;
        if (Math.abs(mx - getDalsaStreamX(mz)) < 2.6) continue;
        const len = Math.hypot(sx1 - sx0, sz1 - sz0) + 0.08;
        const yaw = Math.atan2(sx1 - sx0, sz1 - sz0);
        const my = getGroundHeight(mx, mz);
        const seg = new THREE.BoxGeometry(0.36, 0.72, len);
        seg.rotateY(yaw);
        seg.translate(mx, my + 0.16, mz);
        buckets.stonePlinth.push(seg);
      }
    }
  }
}

/**
 * Builds all 43 real OSM buildings in Gásadalur + curated historic turf-roofed cottages +
 * Múlafossur Viewpoint + Dalsá Footbridge + WWII Cliff Stairway + Gásadalstunnilin Portal + Drangarnir Sea Arch!
 */
export function buildGasadalurArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20266211);
  const group = new THREE.Group();
  group.name = 'GasadalurFaroeArchitecture';

  const buckets = {
    wallTarBlack: [],     // Traditional Faroese tarred black/dark-brown timber walls!
    wallTarBrown: [],     // Warm dark walnut-brown timber walls
    wallRed: [],          // Classic Nordic oxide-red cottage walls
    wallWhite: [],        // Crisp white timber cottages
    wallOchre: [],        // Warm Faroese ochre cottage walls
    whiteBasement: [],    // Whitewashed basalt stone basement (kjallari) & tunnel portal
    turfRoofLush: [],     // Living Faroese turf-grass roof (flagtak) - primary shade
    turfRoofDeep: [],     // Living Faroese turf-grass roof (flagtak) - deeper moss shade
    roofSlateDark: [],    // Dark charcoal corrugated metal / slate roofs
    whiteTrim: [],        // Crisp white window frames, corner posts & gable bargeboards
    stonePlinth: [],      // Dark basalt stone foundations, sheep walls, footbridge & Drangarnir arch
  };

  const windowMatrices = [];
  let turfRoofCount = 0;
  let builtCount = 0;

  // 1. Build all 43 real OSM buildings in Gásadalur
  for (const b of gisData.buildings || []) {
    if (!b.outer || b.outer.length < 3) continue;
    const obb = computePolygonOBB(b.outer);
    const { cx, cz, len, wid } = obb;
    const centerY = getGroundHeight(cx, cz);
    if (centerY < SEA_WATER_Y + 1.0) continue;

    // 78% of Gásadalur houses have authentic Faroese living turf roofs (flagtak)!
    const hasTurfRoof = rand() < 0.78;
    if (hasTurfRoof) turfRoofCount++;

    const r = rand();
    let wallBucketKey = 'wallTarBlack';
    if (r < 0.48) wallBucketKey = 'wallTarBlack';
    else if (r < 0.72) wallBucketKey = 'wallTarBrown';
    else if (r < 0.85) wallBucketKey = 'wallWhite';
    else if (r < 0.94) wallBucketKey = 'wallRed';
    else wallBucketKey = 'wallOchre';

    const isSmallShed = len * wid < 3.2;
    const wallH = isSmallShed ? 1.15 + rand() * 0.35 : 1.55 + rand() * 0.75;
    const ridgeH = THREE.MathUtils.clamp(wid * (0.44 + rand() * 0.14), 0.78, 2.25);

    pushFaroeseHouse({
      buckets,
      windowMatrices,
      frameBucket: buckets.whiteTrim,
      obb,
      wallBucketKey,
      hasTurfRoof,
      baseY: centerY,
      wallH,
      ridgeH,
      rand,
    });
    builtCount++;
  }

  // 2. Add curated traditional turf-roofed cottages & slatted drying sheds (hjallur)
  // aligned cleanly along the village lanes & valley contours (never overlapping roads or Dalsá stream!)
  const curatedCottages = [
    { cx: -35.5, cz: 26.5, len: 3.8, wid: 2.5, angle: 0.22, wall: 'wallTarBlack', turf: true },
    { cx: -43.5, cz: 21.5, len: 3.4, wid: 2.3, angle: 0.15, wall: 'wallTarBrown', turf: true },
    { cx: -37.5, cz: 15.0, len: 3.6, wid: 2.4, angle: 0.25, wall: 'wallTarBlack', turf: true },
    { cx: -18.5, cz: 32.5, len: 3.2, wid: 2.2, angle: -0.24, wall: 'wallRed', turf: true },
    { cx: -12.5, cz: 24.5, len: 3.6, wid: 2.5, angle: 0.12, wall: 'wallTarBlack', turf: true },
    { cx: -41.0, cz: 8.5, len: 3.8, wid: 2.6, angle: 0.08, wall: 'wallWhite', turf: true },
    { cx: -29.5, cz: 3.5, len: 3.4, wid: 2.4, angle: -0.18, wall: 'wallTarBrown', turf: true },
    { cx: -48.5, cz: -4.5, len: 3.7, wid: 2.5, angle: 0.10, wall: 'wallTarBlack', turf: true },
    { cx: -34.0, cz: -8.5, len: 3.5, wid: 2.3, angle: -0.08, wall: 'wallTarBrown', turf: true },
    { cx: -24.5, cz: -10.5, len: 3.2, wid: 2.2, angle: 0.14, wall: 'wallOchre', turf: true },
    { cx: -52.5, cz: 12.5, len: 3.6, wid: 2.4, angle: 0.20, wall: 'wallTarBlack', turf: true },
    { cx: -61.0, cz: 6.5, len: 3.9, wid: 2.6, angle: -0.12, wall: 'wallTarBrown', turf: true },
    { cx: -4.5, cz: 12.5, len: 3.5, wid: 2.4, angle: -0.35, wall: 'wallTarBlack', turf: true },
    { cx: 2.5, cz: 26.5, len: 3.3, wid: 2.3, angle: -0.45, wall: 'wallWhite', turf: true },
    { cx: 11.5, cz: 36.5, len: 3.4, wid: 2.4, angle: -0.52, wall: 'wallTarBlack', turf: true },
    { cx: 14.5, cz: -42.0, len: 3.5, wid: 2.4, angle: 0.42, wall: 'wallTarBlack', turf: true },
    { cx: 23.5, cz: -46.5, len: 3.3, wid: 2.3, angle: -0.18, wall: 'wallTarBrown', turf: true },
    { cx: 18.8, cz: -51.5, len: 3.2, wid: 2.2, angle: 0.24, wall: 'wallRed', turf: true },
  ];
  const existingCenters = (gisData.buildings || []).map((b) => [b.cx, b.cz]);
  for (const c of curatedCottages) {
    if (isNearLevelRoad(c.cx, c.cz, 1.55)) continue;
    if (Math.abs(c.cx - getDalsaStreamX(c.cz)) < 2.8) continue;
    if (existingCenters.some(([ox, oz]) => Math.hypot(ox - c.cx, oz - c.cz) < 4.2)) continue;
    const by = getGroundHeight(c.cx, c.cz);
    if (by < SEA_WATER_Y + 4.0) continue;
    turfRoofCount++;
    builtCount++;
    existingCenters.push([c.cx, c.cz]);
    pushFaroeseHouse({
      buckets,
      windowMatrices,
      frameBucket: buckets.whiteTrim,
      obb: c,
      wallBucketKey: c.wall,
      hasTurfRoof: c.turf,
      baseY: by,
      wallH: 1.68,
      ridgeH: 1.22,
      rand,
    });
  }

  // 3. Build Hero Landmarks (Footbridge, Viewpoint, WWII Stairs, Tunnel Portal, Drangarnir Sea Arch, Sheep Walls)
  pushGasadalurHeroLandmarks(buckets, anchors);

  // =========================================================================
  // MERGE STATIC GEOMETRIES BY MATERIAL (~12 draw calls total!)
  // =========================================================================
  const makeWallMat = (hex, key) =>
    applyBoundaryFade(
      applyArchGroundAOShader(
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.89, metalness: 0.0, flatShading: true }),
        key
      )
    );

  const makeSnowMat = (hex, roughness = 0.90, snowCfg = { pattern: 'roof', coverage: 0.90, threshold: 0.38 }) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.02, flatShading: true }),
      snowCfg
    );

  const materialDefs = {
    wallTarBlack: makeWallMat('#2d2b2a', 'gas-wall-tar-black'),
    wallTarBrown: makeWallMat('#46382e', 'gas-wall-tar-brown'),
    wallRed: makeWallMat('#b44035', 'gas-wall-red'),
    wallWhite: makeWallMat('#ece7dc', 'gas-wall-white'),
    wallOchre: makeWallMat('#cf9638', 'gas-wall-ochre'),
    whiteBasement: makeWallMat('#e4dfd4', 'gas-white-basement'),
    turfRoofLush: makeSnowMat('#5c9648', 0.94, { pattern: 'roof', coverage: 0.92, threshold: 0.35 }),
    turfRoofDeep: makeSnowMat('#4b823c', 0.94, { pattern: 'roof', coverage: 0.92, threshold: 0.35 }),
    roofSlateDark: makeSnowMat('#3a424c', 0.84),
    whiteTrim: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#f5f0e6', roughness: 0.86, metalness: 0.0 })),
    stonePlinth: makeSnowMat('#525862', 0.93, { pattern: 'roof', coverage: 0.62, threshold: 0.50 }),
  };

  let drawCalls = 0;
  for (const [key, list] of Object.entries(buckets)) {
    if (!list || list.length === 0) continue;
    const merged = normalizeAndMerge(list);
    for (const g of list) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, materialDefs[key]);
    mesh.castShadow = key !== 'whiteTrim';
    mesh.receiveShadow = true;
    group.add(mesh);
    drawCalls++;
  }

  // Instanced Warm Glowing Faroese Cottage Windows (1 draw call!)
  const winNightGlow = { value: 0.0 };
  const winDuskTint = { value: 0.0 };
  const winMat = createAiryNightWindowMaterial(winNightGlow, winDuskTint, 'gasadalur-windows-v1');
  const winGeo = new THREE.PlaneGeometry(1, 1);
  const winCount = Math.max(1, windowMatrices.length);
  const roomDataArr = new Float32Array(winCount * 2);
  for (let i = 0; i < winCount; i++) {
    roomDataArr[i * 2] = rand() < 0.78 ? (0.50 + rand() * 0.50) : 0.0;
    roomDataArr[i * 2 + 1] = rand();
  }
  winGeo.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(roomDataArr, 2));
  const winInst = new THREE.InstancedMesh(winGeo, winMat, winCount);
  for (let i = 0; i < windowMatrices.length; i++) {
    winInst.setMatrixAt(i, windowMatrices[i]);
  }
  winInst.instanceMatrix.needsUpdate = true;
  winInst.castShadow = false;
  winInst.receiveShadow = false;
  group.add(winInst);
  drawCalls++;

  scene.add(group);

  const baseColors = {
    wallTarBlack: new THREE.Color('#2d2b2a'),
    wallTarBrown: new THREE.Color('#46382e'),
    wallRed: new THREE.Color('#b44035'),
    wallWhite: new THREE.Color('#ece7dc'),
    wallOchre: new THREE.Color('#cf9638'),
  };
  const maquetteWall = new THREE.Color('#dfd5c3');
  const maquetteAccent = new THREE.Color('#c8b69c');

  return {
    group,
    stats: {
      buildings: builtCount,
      turfRoofs: turfRoofCount,
      windows: windowMatrices.length,
      drawCalls,
    },
    update(_dt, state) {
      const nf = state?.nightFactor ?? 0;
      winNightGlow.value = nf;
      winDuskTint.value = state?.duskFactor ?? Math.min(1, nf * 1.25);

      const maq =
        Number(state.fromStyleKey === 'maquette') * (1 - state.styleT) +
        Number(state.toStyleKey === 'maquette') * state.styleT;
      for (const [k, baseCol] of Object.entries(baseColors)) {
        materialDefs[k].color.copy(baseCol).lerp(k === 'wallRed' ? maquetteAccent : maquetteWall, maq * 0.84);
      }

      // Synchronize living Faroese grass-turf roofs (flagtak) with the seasonal valley grass palette!
      if (state.grassLight && state.grassMid && state.grassDark) {
        materialDefs.turfRoofLush.color.copy(state.grassMid).lerp(state.grassLight, 0.38).lerp(maquetteWall, maq * 0.78);
        materialDefs.turfRoofDeep.color.copy(state.grassDark).lerp(state.grassMid, 0.42).lerp(maquetteWall, maq * 0.78);
      }
    },
  };
}
