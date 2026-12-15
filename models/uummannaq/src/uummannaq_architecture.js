import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, isNearLevelRoad } from './terrain.js';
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
 * Resolves exact 1:1 world anchors in Uummannaq, Greenland from real OSM & Terrarium DEM features.
 */
export function resolveUummannaqAnchors(gisData) {
  const findBldg = (substr, fbX, fbZ) => {
    const m = (gisData.buildings || []).find((b) => (b.name || '').toLowerCase().includes(substr.toLowerCase()));
    return m ? { x: m.cx, z: m.cz } : { x: fbX, z: fbZ };
  };
  const findLm = (substr, fbX, fbZ) => {
    const m = (gisData.landmarks || []).find((l) => (l.name || '').toLowerCase().includes(substr.toLowerCase()));
    return m ? { x: m.x, z: m.z } : { x: fbX, z: fbZ };
  };

  const church = findBldg('church of uummannaq', -5.2, 222.2);
  const blubberHouse = findBldg('blubber house', 4.5, 229.8);
  const museum = findBldg('uummannaq museum', -12.4, 230.5);
  const royalGreenland = findBldg('royal greenland', 42.8, 238.3);
  const hotel = findBldg('hotel uummannaq', 63.8, 99.8);
  const hospital = findBldg('hospital', -6.3, 211.7);
  const sportsCentre = findBldg('sports centre', -40.2, 209.3);
  const childrenHome = findLm('children home', -13.0, 179.9);
  const santaCastle = findBldg('mountain mans house', -90.4, -242.7);
  const sledDogPlace = findLm('dog place', 39.1, 82.8);

  return {
    townCenter: { x: -8.0, z: 192.0 },
    church,
    blubberHouse,
    museum,
    turfHouses: { x: -16.8, z: 223.5 },
    royalGreenland,
    harborPier: { x: 26.0, z: 239.0 },
    hotel,
    hospital,
    sportsCentre,
    childrenHome,
    santaCastle,
    sledDogPlace,
    teleMast: { x: -49.9, z: 60.9 },
    heliport: { x: 68.0, z: 142.0 },
    tasersuaqLake: { x: -47.5, z: 112.7 },
    heartMountain: { x: -42.0, z: -415.0 },
    clearZones: [
      { x: church.x, z: church.z, r: 6.5 },
      { x: blubberHouse.x, z: blubberHouse.z, r: 4.5 },
      { x: -16.8, z: 223.5, r: 5.5 },
      { x: -49.9, z: 60.9, r: 5.5 },
      { x: 68.0, z: 142.0, r: 6.5 },
      { x: santaCastle.x, z: santaCastle.z, r: 6.0 },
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

function createGableRoofGeometry(len, wid, ridgeH, eaveOverhangX = 0.22, eaveOverhangZ = 0.25) {
  const hl = len * 0.5 + eaveOverhangX;
  const hw = wid * 0.5 + eaveOverhangZ;
  const thick = 0.14;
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

  const capW = Math.min(0.12, hw * 0.14);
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
 * Pushes an authentic Greenlandic Type-House (Illorput / Colonial Timber House):
 * - Grounded concrete/granite plinth OR timber stilt legs anchored into solid gneiss bedrock
 * - Exterior wooden deck & access stairs with white handrails
 * - Bold Greenlandic color-coded clapboard walls (Red, Yellow, Blue, Green, Black, White)
 * - Crisp white corner posts, window surrounds, and gable bargeboards
 * - Steep snow-shedding pitched roof & chimney
 */
function pushGreenlandicHouse({
  buckets,
  windowMatrices,
  frameBucket,
  obb,
  wallBucketKey,
  baseY,
  minGroundY,
  wallH,
  ridgeH,
  onStilts,
  rand,
}) {
  const { cx, cz, len, wid, angle } = obb;
  const yaw = -angle;
  const clampedLen = THREE.MathUtils.clamp(len, 1.35, 11.8);
  const clampedWid = THREE.MathUtils.clamp(wid, 1.15, 7.8);
  const minY = Number.isFinite(minGroundY) ? minGroundY : baseY - 1.2;

  // 1. Foundation: Timber stilt piers or deep granite/concrete bedrock plinth
  if (onStilts) {
    const deckY = Math.max(SEA_WATER_Y + 0.55, baseY + 0.22);
    const deckLen = clampedLen + 0.45;
    const deckWid = clampedWid + 0.55;
    const deck = new THREE.BoxGeometry(deckLen, 0.20, deckWid);
    buckets.pierTimber.push(placeGeo(deck, cx, deckY - 0.10, cz, yaw));

    const pilingH = Math.max(1.6, deckY - (minY - 1.6));
    const nx = Math.max(2, Math.min(4, Math.round(deckLen / 2.0)));
    const nz = Math.max(2, Math.min(3, Math.round(deckWid / 2.0)));
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    for (let ix = 0; ix < nx; ix++) {
      const lx = -deckLen * 0.42 + (ix / (nx - 1)) * deckLen * 0.84;
      for (let iz = 0; iz < nz; iz++) {
        const lz = -deckWid * 0.42 + (iz / (nz - 1)) * deckWid * 0.84;
        const wx = cx + lx * cosY + lz * sinY;
        const wz = cz - lx * sinY + lz * cosY;
        const pile = new THREE.BoxGeometry(0.16, pilingH, 0.16);
        pile.translate(wx, deckY - 0.18 - pilingH * 0.5, wz);
        buckets.pierPilings.push(pile);
      }
    }
    baseY = deckY;
  } else {
    // Deep granite/concrete plinth anchoring house solidly into steep Uummannaq rock benches
    const plinthBottom = minY - 1.65;
    const plinthTop = baseY + 0.24;
    const skirtH = Math.max(1.85, plinthTop - plinthBottom);
    const plinth = new THREE.BoxGeometry(clampedLen + 0.18, skirtH, clampedWid + 0.18);
    buckets.stonePlinth.push(placeGeo(plinth, cx, plinthBottom + skirtH * 0.5, cz, yaw));
  }

  // Exterior Greenlandic wooden entry porch & stairs on ~55% of houses
  if (clampedLen >= 2.0 && rand() < 0.56) {
    const porchW = Math.min(1.2, clampedLen * 0.35);
    const porchD = 0.65;
    const side = rand() < 0.5 ? 1 : -1;
    const porch = new THREE.BoxGeometry(porchW, 0.14, porchD);
    porch.translate(0, 0.08, side * (clampedWid * 0.5 + porchD * 0.5));
    buckets.pierTimber.push(placeGeo(porch, cx, baseY, cz, yaw));

    const stairFlight = new THREE.BoxGeometry(0.45, 0.12, 0.95);
    stairFlight.rotateX(side * 0.48);
    stairFlight.translate(porchW * 0.35, -0.22, side * (clampedWid * 0.5 + porchD + 0.32));
    buckets.pierTimber.push(placeGeo(stairFlight, cx, baseY, cz, yaw));
  }

  // 2. Main Timber Wall Body + Solid Gable Wall Triangles
  const body = new THREE.BoxGeometry(clampedLen, wallH, clampedWid);
  buckets[wallBucketKey].push(placeGeo(body, cx, baseY + wallH * 0.5, cz, yaw));

  const gPos = [];
  const hl = clampedLen * 0.5 - 0.02;
  const hw = clampedWid * 0.5 - 0.02;
  const pushT = (a, b, c) => gPos.push(...a, ...b, ...c);
  pushT([hl, 0, hw], [hl, 0, -hw], [hl, ridgeH - 0.04, 0]);
  pushT([-hl, 0, -hw], [-hl, 0, hw], [-hl, ridgeH - 0.04, 0]);
  const gableGeo = new THREE.BufferGeometry();
  gableGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  gableGeo.computeVertexNormals();
  buckets[wallBucketKey].push(placeGeo(gableGeo, cx, baseY + wallH, cz, yaw));

  // 3. Steep Arctic Gable Roof (Dark Charcoal Felt/Slate or Oxide-Red Metal)
  const roofBucketKey = rand() < 0.72 ? 'roofSlateDark' : 'roofSlateMid';
  const roofGeo = createGableRoofGeometry(clampedLen, clampedWid, ridgeH, 0.22, 0.26);
  buckets[roofBucketKey].push(placeGeo(roofGeo, cx, baseY + wallH - 0.04, cz, yaw));

  // 4. Crisp White Greenlandic Corner Trim Posts & Gable Bargeboards
  const trimW = 0.11;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.BoxGeometry(trimW, wallH + 0.04, trimW);
      post.translate(sx * (clampedLen * 0.5 + 0.01), wallH * 0.5, sz * (clampedWid * 0.5 + 0.01));
      buckets.whiteTrim.push(placeGeo(post, cx, baseY, cz, yaw));
    }
    const slopeLen = Math.hypot(clampedWid * 0.5 + 0.28, ridgeH);
    const slopeAng = Math.atan2(ridgeH, clampedWid * 0.5 + 0.28);
    for (const side of [-1, 1]) {
      const board = new THREE.BoxGeometry(0.11, 0.14, slopeLen);
      board.rotateX(side * slopeAng);
      board.translate(
        sx * (clampedLen * 0.5 + 0.20),
        wallH + ridgeH * 0.5 - 0.03,
        side * (clampedWid * 0.25 + 0.11)
      );
      buckets.whiteTrim.push(placeGeo(board, cx, baseY, cz, yaw));
    }
  }

  // 5. Chimney pipe
  if (clampedLen >= 2.1 && rand() < 0.70) {
    const chim = new THREE.BoxGeometry(0.26, ridgeH * 0.62 + 0.52, 0.26);
    chim.translate((rand() - 0.5) * clampedLen * 0.40, wallH + ridgeH * 0.72, (rand() < 0.5 ? 1 : -1) * clampedWid * 0.12);
    buckets.chimney.push(placeGeo(chim, cx, baseY, cz, yaw));
  }

  // 6. Crisp White Window Frames + Warm Glowing Amber Arctic Windows
  const floors = wallH > 2.35 ? 2 : 1;
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const addWindow = (lx, ly, lz, rotY, ww = 0.45, wh = 0.54) => {
    const wx = cx + lx * cosY + lz * sinY;
    const wz = cz - lx * sinY + lz * cosY;
    const wy = baseY + ly;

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

  const countLong = Math.max(1, Math.min(5, Math.floor(clampedLen / 1.45)));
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
  if (ridgeH >= 1.15 && clampedWid >= 1.7) {
    addWindow(clampedLen * 0.5 + 0.02, wallH + ridgeH * 0.36, 0, Math.PI * 0.5, 0.34, 0.42);
    addWindow(-(clampedLen * 0.5 + 0.02), wallH + ridgeH * 0.36, 0, -Math.PI * 0.5, 0.34, 0.42);
  }
}

/**
 * Hero Landmark 1: Uummannaq Granite Stone Church (1935, Greenland's largest stone church) at (-5.2, 222.2)
 * Built from hand-quarried local grey-rose granite boulders with stepped gables, square tower & white trim.
 */
function pushUummannaqChurch(buckets, windowMatrices, anchor) {
  const cx = anchor.x, cz = anchor.z;
  const baseY = Math.max(SEA_WATER_Y + 0.6, getGroundHeight(cx, cz));
  const yaw = -0.32;

  const plinth = new THREE.BoxGeometry(5.6, 1.8, 3.4);
  buckets.stonePlinth.push(placeGeo(plinth, cx, baseY - 0.65, cz, yaw));

  // Rough-hewn granite stone nave
  const nave = new THREE.BoxGeometry(4.8, 2.5, 2.85);
  buckets.churchGranite.push(placeGeo(nave, cx, baseY + 1.25, cz, yaw));

  // Stepped granite gables on east & west ends
  for (const sx of [-1, 1]) {
    for (let st = 0; st < 4; st++) {
      const w = 2.6 - st * 0.58;
      const h = 0.52;
      const step = new THREE.BoxGeometry(0.32, h, w);
      step.translate(sx * 2.38, 2.5 + st * 0.48 + h * 0.5, 0);
      buckets.churchGranite.push(placeGeo(step, cx, baseY, cz, yaw));
    }
  }

  // Steep dark-red / slate pitched church roof
  const naveRoof = createGableRoofGeometry(4.75, 2.85, 2.05, 0.24, 0.28);
  buckets.wallRedDeep.push(placeGeo(naveRoof, cx, baseY + 2.46, cz, yaw));

  // Square granite West Bell Tower with pyramidal spire & golden cross
  const tower = new THREE.BoxGeometry(1.72, 5.2, 1.72);
  tower.translate(-2.35, 2.6, 0);
  buckets.churchGranite.push(placeGeo(tower, cx, baseY, cz, yaw));

  // White louvered belfry windows & trim collar
  const collar = new THREE.BoxGeometry(1.88, 0.28, 1.88);
  collar.translate(-2.35, 5.15, 0);
  buckets.whiteTrim.push(placeGeo(collar, cx, baseY, cz, yaw));

  const spire = new THREE.ConeGeometry(1.12, 3.4, 4);
  spire.rotateY(Math.PI * 0.25);
  spire.translate(-2.35, 6.85, 0);
  buckets.wallRedDeep.push(placeGeo(spire, cx, baseY, cz, yaw));

  const crossV = new THREE.BoxGeometry(0.11, 0.90, 0.11);
  crossV.translate(-2.35, 8.85, 0);
  const crossH = new THREE.BoxGeometry(0.11, 0.11, 0.55);
  crossH.translate(-2.35, 9.02, 0);
  buckets.goldAccent.push(placeGeo(crossV, cx, baseY, cz, yaw), placeGeo(crossH, cx, baseY, cz, yaw));

  // Tall white-framed sanctuary windows
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  for (let i = -1; i <= 1; i++) {
    const lx = i * 1.32 + 0.22;
    for (const side of [-1, 1]) {
      const lz = side * 1.46;
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      const rotY = side > 0 ? 0 : Math.PI;
      const frame = new THREE.BoxGeometry(0.62, 1.24, 0.08);
      frame.rotateY(rotY + yaw);
      frame.translate(wx, baseY + 1.38, wz);
      buckets.whiteTrim.push(frame);

      dummy.position.set(wx + Math.sin(rotY + yaw) * 0.04, baseY + 1.38, wz + Math.cos(rotY + yaw) * 0.04);
      dummy.rotation.set(0, rotY + yaw, 0);
      dummy.scale.set(0.48, 1.10, 1);
      dummy.updateMatrix();
      windowMatrices.push(dummy.matrix.clone());
    }
  }
}

/**
 * Hero Landmark 2: Historic Inuit Peat-Turf Winter Houses (Illut Issortuut / Qarmaq) & Santa's Castle
 * Thick layered sod/stone walls, low entrance tunnel (torsuusak), timber door & grassy/snowy sod roof.
 */
function pushInuitTurfHouseCluster(buckets, windowMatrices, cx, cz, count = 3, isSantasCastle = false) {
  const offsets = isSantasCastle
    ? [
        { dx: 0, dz: 0, len: 3.4, wid: 2.5, h: 1.45, yaw: 0.25 },
        { dx: 2.8, dz: 1.2, len: 2.4, wid: 1.9, h: 1.20, yaw: -0.35 },
      ]
    : [
        { dx: 0, dz: 0, len: 2.8, wid: 2.2, h: 1.30, yaw: 0.18 },
        { dx: -3.2, dz: 1.6, len: 2.5, wid: 2.0, h: 1.22, yaw: 0.52 },
        { dx: 2.9, dz: 2.1, len: 2.4, wid: 1.9, h: 1.18, yaw: -0.22 },
      ].slice(0, count);

  const dummy = new THREE.Object3D();
  for (const off of offsets) {
    const hx = cx + off.dx, hz = cz + off.dz;
    const hy = Math.max(SEA_WATER_Y + 0.35, getGroundHeight(hx, hz));

    // Thick battered stone-and-peat sod outer mound wall
    const sodOuter = new THREE.BoxGeometry(off.len + 0.55, off.h, off.wid + 0.55);
    buckets.stonePlinth.push(placeGeo(sodOuter, hx, hy + off.h * 0.42, hz, off.yaw));

    // Inner timber cabin core protruding slightly at front gable
    const core = new THREE.BoxGeometry(off.len, off.h + 0.22, off.wid);
    buckets[isSantasCastle ? 'wallRed' : 'wallBlack'].push(placeGeo(core, hx, hy + off.h * 0.55, hz, off.yaw));

    // Rounded turf-sod roof cap
    const sodRoof = createGableRoofGeometry(off.len + 0.45, off.wid + 0.45, 0.78, 0.15, 0.15);
    buckets.turfSodRoof.push(placeGeo(sodRoof, hx, hy + off.h - 0.02, hz, off.yaw));

    // Low stone/sod cold-trap entrance passage (torsuusak)
    const tunnel = new THREE.BoxGeometry(0.95, 0.92, 1.25);
    tunnel.translate(0, 0.45, off.wid * 0.5 + 0.55);
    buckets.stonePlinth.push(placeGeo(tunnel, hx, hy, hz, off.yaw));

    // Small glowing paned window
    const cosY = Math.cos(off.yaw), sinY = Math.sin(off.yaw);
    const wx = hx + 0.55 * cosY + (off.wid * 0.5 + 0.30) * sinY;
    const wz = hz - 0.55 * sinY + (off.wid * 0.5 + 0.30) * cosY;
    const frame = new THREE.BoxGeometry(0.50, 0.50, 0.08);
    frame.rotateY(off.yaw);
    frame.translate(wx, hy + off.h * 0.65, wz);
    buckets.whiteTrim.push(frame);

    dummy.position.set(wx + Math.sin(off.yaw) * 0.04, hy + off.h * 0.65, wz + Math.cos(off.yaw) * 0.04);
    dummy.rotation.set(0, off.yaw, 0);
    dummy.scale.set(0.38, 0.38, 1);
    dummy.updateMatrix();
    windowMatrices.push(dummy.matrix.clone());
  }
}

/**
 * Hero Landmark 3: Royal Greenland Arctic Harbor Quay, Crane & Shipping Containers at (42.8, 238.3)
 */
function pushHarborQuayAndHeliport(buckets, anchors, scene) {
  // 1. Stone & Concrete Arctic Harbor Quay Pier along the south-east cove
  const piers = [
    { x: 34.5, z: 241.5, len: 22.0, wid: 5.2, yaw: -0.18 },
    { x: 18.0, z: 241.0, len: 14.0, wid: 3.4, yaw: 0.12 },
    { x: -1.5, z: 237.5, len: 11.0, wid: 2.8, yaw: 0.35 },
  ];
  for (const p of piers) {
    const quay = new THREE.BoxGeometry(p.len, 1.9, p.wid);
    buckets.stonePlinth.push(placeGeo(quay, p.x, SEA_WATER_Y - 0.25, p.z, p.yaw));
    const deck = new THREE.BoxGeometry(p.len - 0.2, 0.16, p.wid - 0.2);
    buckets.bridgeConcrete.push(placeGeo(deck, p.x, SEA_WATER_Y + 0.72, p.z, p.yaw));
  }

  // Colorful Royal Arctic Line shipping containers stacked on the harbor quay
  const containerDefs = [
    { x: 31.0, z: 240.5, yaw: -0.18, key: 'wallRed' },
    { x: 33.8, z: 240.0, yaw: -0.18, key: 'wallBlue' },
    { x: 33.8, z: 240.0, dy: 0.78, yaw: -0.18, key: 'wallYellow' },
    { x: 37.2, z: 241.2, yaw: 0.42, key: 'wallGreen' },
  ];
  for (const c of containerDefs) {
    const box = new THREE.BoxGeometry(2.1, 0.76, 0.92);
    buckets[c.key].push(placeGeo(box, c.x, SEA_WATER_Y + 0.80 + (c.dy || 0) + 0.38, c.z, c.yaw));
  }

  // 2. Uummannaq Heliport (JHM) circular pad on eastern rocky terrace
  const hx = anchors.heliport.x, hz = anchors.heliport.z;
  const hy = Math.max(SEA_WATER_Y + 0.65, getGroundHeight(hx, hz));
  const padPlinth = new THREE.CylinderGeometry(4.4, 4.8, 1.6, 16);
  padPlinth.translate(hx, hy - 0.55, hz);
  buckets.stonePlinth.push(padPlinth);

  const padTop = new THREE.CylinderGeometry(4.1, 4.1, 0.16, 16);
  padTop.translate(hx, hy + 0.30, hz);
  buckets.roofSlateDark.push(padTop);

  // White 'H' helipad marking
  const hLeft = new THREE.BoxGeometry(0.32, 0.06, 2.4);
  hLeft.translate(hx - 0.85, hy + 0.39, hz);
  const hRight = new THREE.BoxGeometry(0.32, 0.06, 2.4);
  hRight.translate(hx + 0.85, hy + 0.39, hz);
  const hBar = new THREE.BoxGeometry(1.7, 0.06, 0.32);
  hBar.translate(hx, hy + 0.39, hz);
  buckets.whiteTrim.push(hLeft, hRight, hBar);

  // 3. Tele Greenland Red-and-White Arctic Radio Relay Mast on rocky ridge (-49.9, 60.9)
  const mx = anchors.teleMast.x, mz = anchors.teleMast.z;
  const my = Math.max(SEA_WATER_Y + 2.0, getGroundHeight(mx, mz));
  const mastBase = new THREE.BoxGeometry(2.2, 1.5, 2.2);
  mastBase.translate(mx, my - 0.4, mz);
  buckets.stonePlinth.push(mastBase);

  for (let seg = 0; seg < 6; seg++) {
    const r0 = 0.55 * (1 - seg * 0.11);
    const r1 = 0.55 * (1 - (seg + 1) * 0.11);
    const cyl = new THREE.CylinderGeometry(r1, r0, 1.85, 6);
    cyl.translate(mx, my + 0.92 + seg * 1.85, mz);
    buckets[seg % 2 === 0 ? 'wallRed' : 'wallWhite'].push(cyl);
  }
  // Parabolic microwave dishes
  for (const dy of [4.8, 7.2]) {
    const dish = new THREE.CylinderGeometry(0.62, 0.42, 0.25, 10);
    dish.rotateX(Math.PI * 0.5);
    dish.translate(mx + 0.48, my + dy, mz + 0.35);
    buckets.whiteTrim.push(dish);
  }

  // Blinking red aviation beacon at top of Tele Mast
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff5242' });
  const beaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), beaconMat);
  beaconMesh.position.set(mx, my + 11.4, mz);
  scene.add(beaconMesh);
  return beaconMat;
}

/**
 * Greenlandic Wooden Halibut / Dog-Food Drying Racks & Above-Ground Insulated Utility Pipelines
 */
function pushArcticRacksAndPipelines(buckets, rand) {
  const rackSpots = [
    { x: 36.5, z: 84.5, yaw: 0.28 },
    { x: 43.0, z: 79.0, yaw: -0.15 },
    { x: -24.5, z: 229.0, yaw: 0.42 },
    { x: 14.5, z: 234.0, yaw: -0.22 },
  ];
  for (const sp of rackSpots) {
    const gy = getGroundHeight(sp.x, sp.z);
    if (gy < SEA_WATER_Y + 0.2) continue;
    const len = 3.8, h = 1.45, wid = 1.1;
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.BoxGeometry(0.09, h, 0.09);
        post.translate(sx * len * 0.45, h * 0.5, sz * wid * 0.45);
        buckets.pierTimber.push(placeGeo(post, sp.x, gy, sp.z, sp.yaw));
      }
      const beam = new THREE.BoxGeometry(0.09, 0.09, wid);
      beam.translate(sx * len * 0.45, h * 0.92, 0);
      buckets.pierTimber.push(placeGeo(beam, sp.x, gy, sp.z, sp.yaw));
    }
    for (const sz of [-0.32, 0, 0.32]) {
      const pole = new THREE.BoxGeometry(len + 0.3, 0.07, 0.07);
      pole.translate(0, h * 0.96, sz);
      buckets.pierTimber.push(placeGeo(pole, sp.x, gy, sp.z, sp.yaw));
    }
  }
}

/**
 * Builds all 641 real OSM buildings in Uummannaq + 1935 Granite Church + Inuit Turf Houses +
 * Santa's Castle + Royal Greenland Harbor Quay + Heliport + Tele Greenland Mast!
 */
export function buildUummannaqArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20267068);
  const group = new THREE.Group();
  group.name = 'UummannaqGreenlandArchitecture';

  const buckets = {
    wallRed: [],          // Classic Colonial Greenlandic Red (Trade / Church / Residential)
    wallRedDeep: [],      // Deep oxide crimson-red
    wallYellow: [],       // Colonial Ochre / Mustard Yellow (Hospital / Residential)
    wallYellowWarm: [],   // Warm amber-gold timber
    wallBlue: [],         // Arctic Fjord Blue (Royal Greenland / Fishery / Coastal homes)
    wallGreen: [],        // Greenlandic Pine/Mint Green (Telecom / Hillside homes)
    wallBlack: [],        // Historic tarred black timber (1860 Blubber House / Colonial warehouse)
    wallWhite: [],        // Crisp Arctic white timber houses
    churchGranite: [],    // Rough-hewn rose-grey granite blocks (1935 Uummannaq Church)
    turfSodRoof: [],      // Living peat/grass sod roofs on historic Inuit Qarmaq houses
    roofSlateDark: [],    // Dark charcoal felt/slate pitched roofs
    roofSlateMid: [],     // Weathered slate-grey roofs
    whiteTrim: [],        // Crisp white window frames, bargeboards, corner posts, helipad H
    pierTimber: [],       // Exterior wooden stairs, boardwalk decks & drying racks
    pierPilings: [],      // Timber stilt legs anchored into rock
    stonePlinth: [],      // Granite bedrock foundations & harbor quay walls
    bridgeConcrete: [],   // Concrete quay deck slabs
    chimney: [],          // Metal/brick chimneys
    goldAccent: [],       // Church spire cross
  };

  const windowMatrices = [];
  let stiltCount = 0;
  let colorCounts = { red: 0, yellow: 0, blue: 0, green: 0, black: 0, white: 0 };
  let builtCount = 0;

  for (const b of gisData.buildings || []) {
    if (!b.outer || b.outer.length < 3) continue;
    const bName = (b.name || '').toLowerCase();

    // Skip Church & Mountain Man's House (Santa's Castle) which get bespoke hero models
    if (bName.includes('church of uummannaq') || bName.includes('mountain mans house')) {
      builtCount++;
      continue;
    }

    const obb = computePolygonOBB(b.outer);
    const { cx, cz, len, wid } = obb;

    const isSmallShed = b.bType === 'shed' || b.bType === 'garage' || b.bType === 'container' || len * wid < 2.8;
    // Prevent tiny sheds/artifacts from sitting directly on top of a level vehicular roadbed
    if (isSmallShed && isNearLevelRoad(cx, cz, 0.45)) continue;

    let minY = Infinity, maxY = -Infinity;
    for (const [px, pz] of b.outer) {
      const hy = getGroundHeight(px, pz);
      if (hy < minY) minY = hy;
      if (hy > maxY) maxY = hy;
    }
    const centerY = getGroundHeight(cx, cz);
    if (centerY < SEA_WATER_Y + 0.12) continue;
    const slopeDelta = maxY - minY;
    const onStilts = (minY < SEA_WATER_Y + 1.55 && centerY > SEA_WATER_Y + 0.25) || slopeDelta > 1.75;
    if (onStilts) stiltCount++;

    // Authentic Greenlandic Colonial Color-Coding + Named Landmark Colors!
    let wallBucketKey = 'wallRed';
    if (bName.includes('blubber house')) {
      wallBucketKey = 'wallBlack';
      colorCounts.black++;
    } else if (bName.includes('royal greenland')) {
      wallBucketKey = 'wallBlue';
      colorCounts.blue++;
    } else if (bName.includes('hospital') || bName.includes('polar pub')) {
      wallBucketKey = 'wallYellow';
      colorCounts.yellow++;
    } else if (bName.includes('hotel uummannaq') || bName.includes('sports centre')) {
      wallBucketKey = 'wallWhite';
      colorCounts.white++;
    } else if (bName.includes('museum') || bName.includes('pilersuisoq')) {
      wallBucketKey = 'wallRed';
      colorCounts.red++;
    } else {
      // Vivid tapestry of Greenlandic colorful wooden houses across the granite terraces!
      const r = rand();
      if (r < 0.30) {
        wallBucketKey = rand() < 0.58 ? 'wallRed' : 'wallRedDeep';
        colorCounts.red++;
      } else if (r < 0.52) {
        wallBucketKey = rand() < 0.58 ? 'wallYellow' : 'wallYellowWarm';
        colorCounts.yellow++;
      } else if (r < 0.72) {
        wallBucketKey = 'wallBlue';
        colorCounts.blue++;
      } else if (r < 0.85) {
        wallBucketKey = 'wallGreen';
        colorCounts.green++;
      } else if (r < 0.94) {
        wallBucketKey = 'wallWhite';
        colorCounts.white++;
      } else {
        wallBucketKey = 'wallBlack';
        colorCounts.black++;
      }
    }

    const baseFloors = b.levels ? Math.min(2.6, b.levels) : (isSmallShed ? 0.85 : 1.20 + rand() * 0.72);
    const wallH = isSmallShed ? 1.10 + rand() * 0.35 : THREE.MathUtils.clamp(baseFloors * 1.18 + 0.42, 1.42, 3.25);
    const ridgeH = THREE.MathUtils.clamp(wid * (0.40 + rand() * 0.15), 0.68, 2.20);
    const baseY = Math.max(SEA_WATER_Y + 0.36, Math.max(centerY, maxY - 0.35));

    pushGreenlandicHouse({
      buckets,
      windowMatrices,
      frameBucket: buckets.whiteTrim,
      obb,
      wallBucketKey,
      baseY,
      minGroundY: minY,
      wallH,
      ridgeH,
      onStilts,
      rand,
    });
    builtCount++;
  }

  // Hero Landmark 1: 1935 Uummannaq Granite Church
  pushUummannaqChurch(buckets, windowMatrices, anchors.church);

  // Hero Landmark 2: Historic Inuit Peat-Turf Winter Houses behind the church + Santa's Castle in Spraglebugten!
  pushInuitTurfHouseCluster(buckets, windowMatrices, anchors.turfHouses.x, anchors.turfHouses.z, 3, false);
  pushInuitTurfHouseCluster(buckets, windowMatrices, anchors.santaCastle.x, anchors.santaCastle.z, 2, true);

  // Hero Landmark 3: Royal Greenland Harbor Quay, Shipping Containers, Helipad & Tele Greenland Mast
  const beaconMat = pushHarborQuayAndHeliport(buckets, anchors, group);

  // Hero Landmark 4: Greenlandic Fish/Sled-Dog Drying Racks
  pushArcticRacksAndPipelines(buckets, rand);

  // =========================================================================
  // MERGE STATIC GEOMETRIES BY MATERIAL (~18 draw calls total!)
  // =========================================================================
  const makeWallMat = (hex, key) =>
    applyBoundaryFade(
      applyArchGroundAOShader(
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88, metalness: 0.0, flatShading: true }),
        key
      )
    );

  const makeSnowMat = (hex, roughness = 0.88, snowCfg = { pattern: 'roof', coverage: 0.88, threshold: 0.42 }) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.04, flatShading: true }),
      snowCfg
    );

  const materialDefs = {
    wallRed: makeWallMat('#c24338', 'uum-wall-red'),
    wallRedDeep: makeWallMat('#9e342c', 'uum-wall-red-deep'),
    wallYellow: makeWallMat('#e2ac3f', 'uum-wall-yellow'),
    wallYellowWarm: makeWallMat('#cf9230', 'uum-wall-yellow-warm'),
    wallBlue: makeWallMat('#3c78a8', 'uum-wall-blue'),
    wallGreen: makeWallMat('#4c8c64', 'uum-wall-green'),
    wallBlack: makeWallMat('#34373c', 'uum-wall-black'),
    wallWhite: makeWallMat('#eee9df', 'uum-wall-white'),
    churchGranite: makeWallMat('#8e8480', 'uum-church-granite'),
    turfSodRoof: makeSnowMat('#5f7848', 0.94, { pattern: 'roof', coverage: 0.92, threshold: 0.36 }),
    roofSlateDark: makeSnowMat('#363d46', 0.82),
    roofSlateMid: makeSnowMat('#4a535e', 0.84),
    whiteTrim: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#f6f1e8', roughness: 0.86, metalness: 0.0 })),
    pierTimber: makeSnowMat('#5c4b3e', 0.92, { pattern: 'pavement', coverage: 0.70, threshold: 0.48 }),
    pierPilings: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#42362d', roughness: 0.94, metalness: 0.0 })),
    stonePlinth: makeSnowMat('#686d75', 0.93, { pattern: 'roof', coverage: 0.62, threshold: 0.50 }),
    bridgeConcrete: makeSnowMat('#dcd8d0', 0.88, { pattern: 'pavement', coverage: 0.74, threshold: 0.46 }),
    chimney: makeSnowMat('#524d50', 0.90),
    goldAccent: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#e8c458', roughness: 0.35, metalness: 0.65 })),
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

  // Instanced Warm Glowing Arctic Windows (1 draw call!)
  const winNightGlow = { value: 0.0 };
  const winDuskTint = { value: 0.0 };
  const winMat = createAiryNightWindowMaterial(winNightGlow, winDuskTint, 'uummannaq-windows-v1');
  const winGeo = new THREE.PlaneGeometry(1, 1);
  const winCount = Math.max(1, windowMatrices.length);
  const roomDataArr = new Float32Array(winCount * 2);
  for (let i = 0; i < winCount; i++) {
    roomDataArr[i * 2] = rand() < 0.76 ? (0.48 + rand() * 0.52) : 0.0;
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
    wallRed: new THREE.Color('#c24338'),
    wallRedDeep: new THREE.Color('#9e342c'),
    wallYellow: new THREE.Color('#e2ac3f'),
    wallYellowWarm: new THREE.Color('#cf9230'),
    wallBlue: new THREE.Color('#3c78a8'),
    wallGreen: new THREE.Color('#4c8c64'),
    wallBlack: new THREE.Color('#34373c'),
    wallWhite: new THREE.Color('#eee9df'),
  };
  const maquetteWall = new THREE.Color('#dfd5c3');
  const maquetteAccent = new THREE.Color('#c8b69c');

  let pulseTime = 0;

  return {
    group,
    stats: {
      buildings: builtCount,
      stiltHouses: stiltCount,
      colorCounts,
      windows: windowMatrices.length,
      drawCalls,
    },
    update(dt, state) {
      pulseTime += dt;
      const nf = state?.nightFactor ?? 0;
      winNightGlow.value = nf;
      winDuskTint.value = state?.duskFactor ?? Math.min(1, nf * 1.25);

      const maq =
        Number(state.fromStyleKey === 'maquette') * (1 - state.styleT) +
        Number(state.toStyleKey === 'maquette') * state.styleT;
      for (const [k, baseCol] of Object.entries(baseColors)) {
        materialDefs[k].color.copy(baseCol).lerp(k.includes('Red') ? maquetteAccent : maquetteWall, maq * 0.84);
      }

      // Turf sod roof seasonal tint
      if (state.grassMid) {
        materialDefs.turfSodRoof.color.copy(state.grassMid).lerp(state.grassDark, 0.35);
      }

      const pulse = 0.65 + 0.35 * Math.sin(pulseTime * 3.0);
      beaconMat.color.setRGB(1.0, 0.32 + 0.25 * pulse, 0.24);
    },
  };
}
