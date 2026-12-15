import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, sampleRawElevationM } from './terrain.js';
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
 * Resolves exact 1:1 world anchors in Reine, Lofoten from real OSM & Terrarium DEM features.
 */
export function resolveReineAnchors(gisData) {
  const findBldg = (substr, fbX, fbZ) => {
    const m = (gisData.buildings || []).find((b) => (b.name || '').toLowerCase().includes(substr.toLowerCase()));
    return m ? { x: m.cx, z: m.cz } : { x: fbX, z: fbZ };
  };
  const findLm = (substr, fbX, fbZ) => {
    const m = (gisData.landmarks || []).find((l) => (l.name || '').toLowerCase().includes(substr.toLowerCase()));
    return m ? { x: m.x, z: m.z } : { x: fbX, z: fbZ };
  };

  const reineKirke = findBldg('reine kirke', -49.7, 35.1);
  const reineRorbuer = findBldg('nybua', -51.2, 2.7);
  const hannaMathilde = findLm('hanna mathilde', -51.4, 23.5);
  const reinehalsen = findLm('reinehalsen', -77.7, 132.7);
  const preikstolen = findLm('preikstolen', -86.8, -88.0);
  const gadus = findBldg('gadus', 260.2, -207.6);

  const anchors = {
    reineVillage: { x: -43.0, z: 54.0 },
    reineKirke,
    reineRorbuer,
    reineHarbor: { x: -24.0, z: 16.0 },
    reineLighthouse: { x: 31.6, z: -7.5 },
    hannaMathilde,
    reinehalsen,
    preikstolen,
    olenilsoya: { x: 24.0, z: -129.0 },
    reinebruaWest: { x: -133.0, z: -73.0 },
    sakrisoyBridge: { x: 76.5, z: -120.5 },
    sakrisoy: { x: 121.0, z: -108.0 },
    toppoya: { x: 175.0, z: -140.0 },
    hamnoyBridge: { x: 238.5, z: -181.5 },
    hamnoy: { x: 256.0, z: -206.0 },
    gadus,
    olstinden: { x: -225.0, z: -21.0 },
    reinebringen: { x: -136.0, z: 148.0 },
    clearZones: [
      { x: reineKirke.x, z: reineKirke.z, r: 6.5 },
      { x: 31.6, z: -7.5, r: 5.5 },
      { x: 76.5, z: -120.5, r: 10.0 },
      { x: 238.5, z: -181.5, r: 10.0 },
      { x: 36.0, z: -120.0, r: 8.5 },
    ],
  };
  return anchors;
}

/**
 * Computes minimum-width Oriented Bounding Box (OBB) of a 2D polygon ring along its longest edge.
 */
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
  // Ensure ridge runs along the LONGER axis (len >= wid)
  if (lenV > lenU) {
    return { cx, cz, len: lenV, wid: lenU, angle: bestAngle + Math.PI * 0.5 };
  }
  return { cx, cz, len: lenU, wid: lenV, angle: bestAngle };
}

/**
 * Creates a crisp steep Nordic pitched gable roof prism (ridge along X, eaves along Z)
 * with overhanging eaves and clean triangular gable end faces.
 */
function createGableRoofGeometry(len, wid, ridgeH, eaveOverhangX = 0.24, eaveOverhangZ = 0.26) {
  const hl = len * 0.5 + eaveOverhangX;
  const hw = wid * 0.5 + eaveOverhangZ;
  const thick = 0.14;
  // Top & underside roof planes + solid gable prism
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

  // Front & back roof slopes
  pushQuad(fL, fR, rR, rL);
  pushQuad(bR, bL, rL, rR);
  // Gable ends
  pushTri(fR, bR, rR);
  pushTri(bL, fL, rL);
  // Eave underside closure
  pushQuad(bL, bR, fR, fL);

  // Thin ridge cap bar along the crest for miniature architectural crispness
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

/**
 * Helper to orient & place a BufferGeometry in world space at (x, y, z) rotated around Y by -angle.
 */
function placeGeo(geo, x, y, z, yaw = 0) {
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(x, y, z);
  return geo;
}

/**
 * Pushes a Nordic wooden rorbu / house (walls, gable end triangles, crisp white bargeboards,
 * corner trims, steep slate gable roof, chimney, optional dormer, optional stilt pilings & pier deck,
 * and warm glowing cabin window panes) into material buckets!
 */
function pushNordicBuilding({
  buckets,
  windowMatrices,
  frameBucket,
  b,
  obb,
  wallBucketKey,
  baseY,
  wallH,
  ridgeH,
  onStilts,
  rand,
}) {
  const { cx, cz, len, wid, angle } = obb;
  const yaw = -angle;
  const clampedLen = THREE.MathUtils.clamp(len, 1.35, 11.5);
  const clampedWid = THREE.MathUtils.clamp(wid, 1.15, 7.6);

  // 1. Foundation / Waterfront Stilt Pilings & Dark Timber Pier Deck
  if (onStilts) {
    const deckY = Math.max(SEA_WATER_Y + 0.42, baseY + 0.10);
    const pierPadX = 0.55 + rand() * 0.35;
    const pierPadZ = 0.65 + rand() * 0.45;
    const deckLen = clampedLen + pierPadX * 2;
    const deckWid = clampedWid + pierPadZ * 2;

    const deck = new THREE.BoxGeometry(deckLen, 0.24, deckWid);
    buckets.pierTimber.push(placeGeo(deck, cx, deckY - 0.12, cz, yaw));

    // Vertical wooden stilt pilings reaching cleanly down into seabed (-1.5u)
    const pilingH = deckY - (SEA_WATER_Y - 1.5);
    const nx = Math.max(2, Math.min(5, Math.round(deckLen / 1.9)));
    const nz = Math.max(2, Math.min(4, Math.round(deckWid / 1.8)));
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    for (let ix = 0; ix < nx; ix++) {
      const lx = -deckLen * 0.44 + (ix / (nx - 1)) * deckLen * 0.88;
      for (let iz = 0; iz < nz; iz++) {
        // Perimeter pilings + center support
        if (ix > 0 && ix < nx - 1 && iz > 0 && iz < nz - 1) continue;
        const lz = -deckWid * 0.44 + (iz / (nz - 1)) * deckWid * 0.88;
        const wx = cx + lx * cosY + lz * sinY;
        const wz = cz - lx * sinY + lz * cosY;
        const pile = new THREE.CylinderGeometry(0.11, 0.13, pilingH, 6);
        pile.translate(wx, deckY - 0.20 - pilingH * 0.5, wz);
        buckets.pierPilings.push(pile);
      }
    }
    baseY = deckY;
  } else {
    // Grounded stone plinth skirt plunging 1.6u into steep Lofoten hillsides (zero floating corners!)
    const skirtH = 1.65;
    const plinth = new THREE.BoxGeometry(clampedLen + 0.18, skirtH, clampedWid + 0.18);
    buckets.stonePlinth.push(placeGeo(plinth, cx, baseY - skirtH * 0.5 + 0.18, cz, yaw));
  }

  // 2. Main Timber Wall Body + Solid Gable Wall Triangles
  const body = new THREE.BoxGeometry(clampedLen, wallH, clampedWid);
  buckets[wallBucketKey].push(placeGeo(body, cx, baseY + wallH * 0.5, cz, yaw));

  // Gable wall infill triangles (matching wall color right beneath the steep pitched roof!)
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

  // 3. Steep Nordic Charcoal Slate / Corrugated Metal Gable Roof
  const roofBucketKey = rand() < 0.58 ? 'roofSlateDark' : 'roofSlateMid';
  const roofGeo = createGableRoofGeometry(clampedLen, clampedWid, ridgeH, 0.24, 0.28);
  buckets[roofBucketKey].push(placeGeo(roofGeo, cx, baseY + wallH - 0.04, cz, yaw));

  // 4. Crisp White Nordic Corner Trim Posts & Gable Bargeboards
  const trimW = 0.11;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.BoxGeometry(trimW, wallH + 0.04, trimW);
      post.translate(sx * (clampedLen * 0.5 + 0.01), wallH * 0.5, sz * (clampedWid * 0.5 + 0.01));
      buckets.whiteTrim.push(placeGeo(post, cx, baseY, cz, yaw));
    }
    // Sloped white bargeboards along both gable ends
    const slopeLen = Math.hypot(clampedWid * 0.5 + 0.30, ridgeH);
    const slopeAng = Math.atan2(ridgeH, clampedWid * 0.5 + 0.30);
    for (const side of [-1, 1]) {
      const board = new THREE.BoxGeometry(0.11, 0.14, slopeLen);
      board.rotateX(side * slopeAng);
      board.translate(
        sx * (clampedLen * 0.5 + 0.22),
        wallH + ridgeH * 0.5 - 0.03,
        side * (clampedWid * 0.25 + 0.12)
      );
      buckets.whiteTrim.push(placeGeo(board, cx, baseY, cz, yaw));
    }
  }

  // 5. Optional Nordic Roof Dormer + Chimney on medium/larger buildings
  if (clampedLen >= 3.0 && clampedWid >= 2.1 && rand() < 0.55) {
    const dormW = Math.min(1.15, clampedLen * 0.28);
    const dormH = Math.min(0.82, ridgeH * 0.58);
    const dormD = clampedWid * 0.34;
    const dSide = rand() < 0.5 ? 1 : -1;
    const dBox = new THREE.BoxGeometry(dormW, dormH, dormD);
    dBox.translate(0, wallH + dormH * 0.45, dSide * (clampedWid * 0.24));
    buckets[wallBucketKey].push(placeGeo(dBox, cx, baseY, cz, yaw));

    const dRoof = createGableRoofGeometry(dormD + 0.22, dormW + 0.16, dormH * 0.46, 0.10, 0.10);
    dRoof.rotateY(Math.PI * 0.5);
    dRoof.translate(0, wallH + dormH * 0.88, dSide * (clampedWid * 0.25));
    buckets[roofBucketKey].push(placeGeo(dRoof, cx, baseY, cz, yaw));
  }

  if (clampedLen >= 2.2 && rand() < 0.72) {
    const chim = new THREE.BoxGeometry(0.28, ridgeH * 0.62 + 0.55, 0.28);
    chim.translate((rand() - 0.5) * clampedLen * 0.42, wallH + ridgeH * 0.72, (rand() < 0.5 ? 1 : -1) * clampedWid * 0.12);
    buckets.chimney.push(placeGeo(chim, cx, baseY, cz, yaw));
  }

  // 6. Crisp White Window Frames + Warm Glowing Amber Cabin Windows
  const floors = wallH > 2.35 ? 2 : 1;
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const addWindow = (lx, ly, lz, rotY, ww = 0.46, wh = 0.56) => {
    const wx = cx + lx * cosY + lz * sinY;
    const wz = cz - lx * sinY + lz * cosY;
    const wy = baseY + ly;

    // White wooden Nordic frame surround (thin 0.04u backing so glass pane sits cleanly IN FRONT!)
    const frame = new THREE.BoxGeometry(ww + 0.14, wh + 0.14, 0.04);
    frame.rotateY(rotY + yaw);
    frame.translate(wx, wy, wz);
    frameBucket.push(frame);

    // Glowing 3D glass pane protruding cleanly OUTSIDE the white frame (+0.052 > +0.020 — zero occlusion!)
    dummy.position.set(wx + Math.sin(rotY + yaw) * 0.052, wy, wz + Math.cos(rotY + yaw) * 0.052);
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
    // Gable end windows
    if (clampedWid >= 1.65) {
      addWindow(clampedLen * 0.5 + 0.02, wy, 0, Math.PI * 0.5);
      addWindow(-(clampedLen * 0.5 + 0.02), wy, 0, -Math.PI * 0.5);
    }
  }
  // Attic gable triangle window
  if (ridgeH >= 1.15 && clampedWid >= 1.7) {
    addWindow(clampedLen * 0.5 + 0.02, wallH + ridgeH * 0.36, 0, Math.PI * 0.5, 0.36, 0.44);
    addWindow(-(clampedLen * 0.5 + 0.02), wallH + ridgeH * 0.36, 0, -Math.PI * 0.5, 0.36, 0.44);
  }
}

/**
 * Hero Landmark 1: Reine Church (Reine Kirke) at exact OSM (-49.7, 35.1)
 * Traditional white Norwegian wooden parish church with dark charcoal spire & gold cross.
 */
function pushReineKirke(buckets, windowMatrices, anchor) {
  const cx = anchor.x, cz = anchor.z;
  const baseY = Math.max(SEA_WATER_Y + 0.6, getGroundHeight(cx, cz));
  const yaw = -0.56; // aligned with exact OSM footprint orientation

  // Stone church plinth
  const plinth = new THREE.BoxGeometry(5.6, 1.8, 3.3);
  buckets.stonePlinth.push(placeGeo(plinth, cx, baseY - 0.65, cz, yaw));

  // White timber nave
  const nave = new THREE.BoxGeometry(4.8, 2.35, 2.75);
  buckets.wallWhite.push(placeGeo(nave, cx, baseY + 1.18, cz, yaw));

  // Chancel extension on east end
  const chancel = new THREE.BoxGeometry(1.5, 1.95, 1.95);
  chancel.translate(2.85, 0.98, 0);
  buckets.wallWhite.push(placeGeo(chancel, cx, baseY, cz, yaw));

  // Steep dark slate nave & chancel gable roofs
  const naveRoof = createGableRoofGeometry(4.8, 2.75, 2.05, 0.28, 0.30);
  buckets.roofSlateDark.push(placeGeo(naveRoof, cx, baseY + 2.32, cz, yaw));

  const chancRoof = createGableRoofGeometry(1.5, 1.95, 1.45, 0.22, 0.22);
  chancRoof.translate(2.85, 1.92, 0);
  buckets.roofSlateDark.push(placeGeo(chancRoof, cx, baseY, cz, yaw));

  // Tall white Nordic bell tower on west front
  const tower = new THREE.BoxGeometry(1.65, 4.9, 1.65);
  tower.translate(-2.35, 2.45, 0);
  buckets.wallWhite.push(placeGeo(tower, cx, baseY, cz, yaw));

  // Octagonal / square belfry collar + slender dark slate steeple spire
  const collar = new THREE.BoxGeometry(1.88, 0.30, 1.88);
  collar.translate(-2.35, 4.95, 0);
  buckets.whiteTrim.push(placeGeo(collar, cx, baseY, cz, yaw));

  const spire = new THREE.ConeGeometry(0.95, 4.3, 8);
  spire.translate(-2.35, 7.15, 0);
  buckets.roofSlateDark.push(placeGeo(spire, cx, baseY, cz, yaw));

  // Tiny gilded spire cross
  const crossV = new THREE.BoxGeometry(0.11, 0.92, 0.11);
  crossV.translate(-2.35, 9.55, 0);
  const crossH = new THREE.BoxGeometry(0.11, 0.11, 0.56);
  crossH.translate(-2.35, 9.72, 0);
  buckets.goldAccent.push(placeGeo(crossV, cx, baseY, cz, yaw), placeGeo(crossH, cx, baseY, cz, yaw));

  // Tall glowing sanctuary windows along both sides of nave
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  for (let i = -1; i <= 1; i++) {
    const lx = i * 1.35 + 0.2;
    for (const side of [-1, 1]) {
      const lz = side * 1.42;
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      const rotY = side > 0 ? 0 : Math.PI;
      dummy.position.set(wx, baseY + 1.32, wz);
      dummy.rotation.set(0, rotY + yaw, 0);
      dummy.scale.set(0.48, 1.12, 1);
      dummy.updateMatrix();
      windowMatrices.push(dummy.matrix.clone());
    }
  }
}

/**
 * Hero Landmark 2: Signature E10 Arched Concrete Fjord Bridges
 * Builds graceful arched Nordic coastal bridges (Reinebrua West, Sakrisøy Bridge, Hamnøy Bridge)
 * with smooth curved deck, arched concrete girder ribs, slim piers into the seabed, asphalt carriageway,
 * and slender white safety guardrails!
 */
function pushNordicFjordBridge(buckets, { start, end, peakY, width = 2.6, piers = 3, archCurve = 0 }) {
  const sx = start[0], sz = start[1], ex = end[0], ez = end[1];
  const dx = ex - sx, dz = ez - sz;
  const spanLen = Math.hypot(dx, dz);
  const nx = -dz / spanLen, nz = dx / spanLen;
  const startY = Math.max(SEA_WATER_Y + 0.46, getGroundHeight(sx, sz) + 0.16);
  const endY = Math.max(SEA_WATER_Y + 0.46, getGroundHeight(ex, ez) + 0.16);

  const segs = Math.max(12, Math.round(spanLen / 2.2));
  const ptAt = (t) => {
    const bend = Math.sin(t * Math.PI) * archCurve;
    const x = sx + dx * t + nx * bend;
    const z = sz + dz * t + nz * bend;
    const archH = Math.sin(t * Math.PI) * peakY;
    const y = THREE.MathUtils.lerp(startY, endY, t) + archH;
    return new THREE.Vector3(x, y, z);
  };

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const p0 = ptAt(t0), p1 = ptAt(t1);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const segVec = p1.clone().sub(p0);
    const segLen = segVec.length();
    const horizLen = Math.hypot(segVec.x, segVec.z);
    const yaw = Math.atan2(segVec.x, segVec.z);
    const pitch = -Math.atan2(segVec.y, Math.max(1e-4, horizLen));

    const orientSeg = (geo, localOffX = 0, localOffY = 0) => {
      geo.translate(localOffX, localOffY, 0);
      geo.rotateX(pitch);
      geo.rotateY(yaw);
      geo.translate(mid.x, mid.y, mid.z);
      return geo;
    };

    // Concrete deck slab & curved under-arch box girder
    const archDepth = 0.52 + 0.35 * (1 - Math.sin(((t0 + t1) * 0.5) * Math.PI));
    buckets.bridgeConcrete.push(
      orientSeg(new THREE.BoxGeometry(width + 0.45, archDepth, segLen + 0.14), 0, -archDepth * 0.5)
    );
    // Dark asphalt roadway ribbon on top
    buckets.bridgeAsphalt.push(
      orientSeg(new THREE.BoxGeometry(width - 0.15, 0.08, segLen + 0.12), 0, 0.05)
    );
    // Twin slender white Nordic bridge guardrails & posts
    for (const side of [-1, 1]) {
      const rx = side * (width * 0.5 + 0.12);
      buckets.whiteTrim.push(
        orientSeg(new THREE.BoxGeometry(0.11, 0.10, segLen + 0.08), rx, 0.54),
        orientSeg(new THREE.BoxGeometry(0.09, 0.08, segLen + 0.08), rx, 0.28)
      );
      if (i % 2 === 0) {
        buckets.whiteTrim.push(orientSeg(new THREE.BoxGeometry(0.11, 0.58, 0.11), rx, 0.28));
      }
    }
  }

  // Slim white concrete bridge piers plunging cleanly into seabed (-2.0u)
  for (let p = 1; p <= piers; p++) {
    const t = p / (piers + 1);
    const pt = ptAt(t);
    const ptNext = ptAt(Math.min(1, t + 0.02));
    const yaw = Math.atan2(ptNext.x - pt.x, ptNext.z - pt.z);
    const pierH = pt.y - (SEA_WATER_Y - 2.0);
    const pier = new THREE.BoxGeometry(width * 0.78, pierH, 0.62);
    pier.rotateY(yaw);
    pier.translate(pt.x, pt.y - 0.35 - pierH * 0.5, pt.z);
    buckets.bridgeConcrete.push(pier);

    // Submerged stone cutwater footing at waterline
    const foot = new THREE.BoxGeometry(width * 0.92, 1.4, 1.05);
    foot.rotateY(yaw);
    foot.translate(pt.x, SEA_WATER_Y - 0.45, pt.z);
    buckets.stonePlinth.push(foot);
  }
}

/**
 * Hero Landmark 3: Reine Harbor Breakwater Causeway & Coastal Lighthouse at (31.6, -7.5)
 */
function pushReineBreakwaterAndLighthouse(buckets, anchor, scene) {
  // Rocky stone breakwater mole connecting Reine east shore (0, 24) -> lighthouse islet (31.6, -7.5)
  const pts = [
    [0.0, 24.5], [8.5, 17.5], [17.5, 10.2], [25.5, 2.0], [31.6, -7.5],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(bx - ax, bz - az);
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const mole = new THREE.BoxGeometry(2.6, 1.85, len + 0.6);
    mole.rotateY(yaw);
    mole.translate(mx, SEA_WATER_Y - 0.15, mz);
    buckets.stonePlinth.push(mole);

    const topRoad = new THREE.BoxGeometry(1.75, 0.14, len + 0.4);
    topRoad.rotateY(yaw);
    topRoad.translate(mx, SEA_WATER_Y + 0.80, mz);
    buckets.bridgeAsphalt.push(topRoad);
  }

  // Reine Harbor Lighthouse on rocky outer islet
  const lx = anchor.x, lz = anchor.z;
  const ly = Math.max(SEA_WATER_Y + 0.82, getGroundHeight(lx, lz));

  const base = new THREE.CylinderGeometry(1.65, 2.05, 1.8, 10);
  base.translate(lx, ly - 0.65, lz);
  buckets.stonePlinth.push(base);

  const shaft = new THREE.CylinderGeometry(0.68, 0.92, 4.4, 12);
  shaft.translate(lx, ly + 2.35, lz);
  buckets.wallWhite.push(shaft);

  // Iconic Nordic red band + gallery + lantern dome
  const redBand = new THREE.CylinderGeometry(0.76, 0.82, 0.95, 12);
  redBand.translate(lx, ly + 3.2, lz);
  buckets.wallRed.push(redBand);

  const gallery = new THREE.CylinderGeometry(1.02, 0.86, 0.24, 12);
  gallery.translate(lx, ly + 4.55, lz);
  buckets.wallRed.push(gallery);

  const capRoof = new THREE.ConeGeometry(0.86, 1.15, 12);
  capRoof.translate(lx, ly + 5.75, lz);
  buckets.wallRed.push(capRoof);

  // Glowing Lighthouse Beacon Lantern (live pulsing at dusk/night!)
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ffdf8e' });
  const beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.72, 10), beaconMat);
  beaconMesh.position.set(lx, ly + 4.95, lz);
  scene.add(beaconMesh);

  return beaconMat;
}

/**
 * Hero Landmark 4: Traditional Lofoten Wooden Stockfish Drying Racks (Hjell / 鳕鱼晒架)
 * Iconic triangular A-frame timber structures with horizontal poles & hanging rows of silver-ivory cod!
 */
function pushStockfishRackCluster(buckets, cx, cz, yaw, rackCount = 4, rand) {
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  for (let r = 0; r < rackCount; r++) {
    const offZ = (r - (rackCount - 1) * 0.5) * 2.15;
    const rx = cx + offZ * sinY;
    const rz = cz + offZ * cosY;
    const gy = getGroundHeight(rx, rz);
    if (gy < SEA_WATER_Y + 0.15) continue;

    const rackLen = 4.6 + rand() * 1.4;
    const rackH = 1.65;
    const rackSpan = 1.25;

    // 3 triangular A-frame timber bents per rack
    for (let b = -1; b <= 1; b++) {
      const bx = b * (rackLen * 0.44);
      for (const side of [-1, 1]) {
        const leg = new THREE.CylinderGeometry(0.055, 0.068, rackH * 1.15, 5);
        leg.rotateX(side * 0.34);
        leg.translate(bx, rackH * 0.48, side * rackSpan * 0.26);
        buckets.rackTimber.push(placeGeo(leg, rx, gy, rz, yaw));
      }
      // Crossbeam
      const cross = new THREE.BoxGeometry(0.08, 0.08, rackSpan * 0.65);
      cross.translate(bx, rackH * 0.72, 0);
      buckets.rackTimber.push(placeGeo(cross, rx, gy, rz, yaw));
    }

    // Horizontal drying poles along the top
    for (const pz of [-0.36, 0, 0.36]) {
      const pole = new THREE.BoxGeometry(rackLen + 0.3, 0.06, 0.06);
      pole.translate(0, rackH * 0.94 - Math.abs(pz) * 0.22, pz);
      buckets.rackTimber.push(placeGeo(pole, rx, gy, rz, yaw));
    }

    // Rows of hanging silver-ivory stockfish (dried Arctic cod pairs!)
    const fishCols = Math.floor(rackLen * 2.4);
    for (let f = 0; f < fishCols; f++) {
      const fx = -rackLen * 0.44 + (f / Math.max(1, fishCols - 1)) * rackLen * 0.88;
      for (const fz of [-0.28, 0.28]) {
        if (rand() < 0.14) continue;
        const fish = new THREE.BoxGeometry(0.11, 0.46 + rand() * 0.14, 0.09);
        fish.rotateZ((rand() - 0.5) * 0.12);
        fish.translate(fx, rackH * 0.68, fz);
        buckets.stockfish.push(placeGeo(fish, rx, gy, rz, yaw));
      }
    }
  }
}

/**
 * Builds all 402 real OSM buildings + 3 E10 fjord bridges + Reine Kirke + Reine Lighthouse + Stockfish Hjell racks!
 */
export function buildReineArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20260679);
  const group = new THREE.Group();
  group.name = 'ReineLofotenArchitecture';

  const buckets = {
    wallRed: [],       // Traditional Nordic Iron-Oxide Falu Red rorbuer!
    wallRedDeep: [],   // Richer crimson-rust Falu Red variation
    wallYellow: [],    // Iconic Sakrisøy Mustard / Ochre-Yellow rorbuer!
    wallYellowWarm: [],
    wallWhite: [],     // Crisp Nordic White timber houses & Reine Kirke
    wallSlateBlue: [], // Pale Nordic Fjord Blue-Grey houses
    roofSlateDark: [], // Dark charcoal slate / corrugated roofs
    roofSlateMid: [],  // Slightly lighter weathered slate roofs
    whiteTrim: [],     // Crisp white window frames, bargeboards, corner posts, bridge rails
    pierTimber: [],    // Dark weathered timber pier decks
    pierPilings: [],   // Submerged dark wooden stilt pilings
    stonePlinth: [],   // Granite foundations & breakwater mole
    bridgeConcrete: [],// E10 white-grey arched concrete bridge structures
    bridgeAsphalt: [], // E10 bridge roadway decks
    rackTimber: [],    // Weathered driftwood-grey stockfish drying racks (Hjell)
    stockfish: [],     // Hanging silver-ivory Arctic cod
    chimney: [],       // Dark brick/slate chimneys
    goldAccent: [],    // Church spire cross
  };

  const windowMatrices = [];
  let stiltCount = 0;
  let sakrisoyYellowCount = 0;
  let faluRedCount = 0;
  let builtCount = 0;

  // Build every real OSM building (skipping Reine kirke polygon which gets its bespoke hero church!)
  for (const b of gisData.buildings || []) {
    if (!b.outer || b.outer.length < 3) continue;
    if ((b.name || '').toLowerCase().includes('reine kirke')) {
      builtCount++;
      continue;
    }

    const obb = computePolygonOBB(b.outer);
    const { cx, cz, len, wid } = obb;

    // Sample corner heights to detect waterfront / over-water stilt rorbuer!
    let minY = Infinity, maxY = -Infinity, waterCorners = 0;
    for (const [px, pz] of b.outer) {
      const hy = getGroundHeight(px, pz);
      if (hy < minY) minY = hy;
      if (hy > maxY) maxY = hy;
      if (sampleRawElevationM(px, pz) <= 0.75) waterCorners++;
    }
    const centerY = getGroundHeight(cx, cz);

    // Geographic district classification (100% Authentic Real-World Lofoten!)
    const isSakrisoy = cx >= 95 && cx <= 150 && cz >= -130 && cz <= -30;
    const isHamnoy = cx >= 230 && cz <= -180;
    const isToppoya = cx >= 150 && cx < 230 && cz <= -45;
    const isOlenilsoya = cx >= -5 && cx <= 72 && cz <= -95;
    const isWaterfront = waterCorners > 0 || minY < SEA_WATER_Y + 0.95 || b.bType === 'cabin' || b.bType === 'boathouse';

    const onStilts = waterCorners >= 1 || minY < SEA_WATER_Y + 0.72 || b.bType === 'boathouse' || (b.bType === 'cabin' && minY < SEA_WATER_Y + 1.4);
    if (onStilts) stiltCount++;

    // Authentic geographic color assignment!
    let wallBucketKey = 'wallRed';
    if (isSakrisoy) {
      // Iconic Sakrisøy mustard-yellow / ochre rorbuer!
      wallBucketKey = rand() < 0.88 ? (rand() < 0.58 ? 'wallYellow' : 'wallYellowWarm') : 'wallWhite';
      if (wallBucketKey.startsWith('wallYellow')) sakrisoyYellowCount++;
    } else if (isHamnoy) {
      // Hamnøy (Eliassen Rorbuer): iconic Falu Red rorbuer + rare white trim house
      wallBucketKey = rand() < 0.88 ? (rand() < 0.55 ? 'wallRed' : 'wallRedDeep') : 'wallWhite';
    } else if (isToppoya || isOlenilsoya) {
      // Olenilsøya & Toppøya: mostly Falu Red rorbuer + occasional Nordic white/ochre
      const r = rand();
      wallBucketKey = r < 0.72 ? (rand() < 0.55 ? 'wallRed' : 'wallRedDeep') : r < 0.90 ? 'wallWhite' : 'wallYellowWarm';
    } else if (isWaterfront) {
      // Reine waterfront rorbuer: classic Falu Red & deep crimson-red!
      const r = rand();
      wallBucketKey = r < 0.82 ? (rand() < 0.55 ? 'wallRed' : 'wallRedDeep') : r < 0.92 ? 'wallYellow' : 'wallWhite';
    } else {
      // Inland Reine village & West shore: cozy Nordic red, crisp white, fjord blue-grey, warm ochre
      const r = rand();
      if (r < 0.42) wallBucketKey = rand() < 0.55 ? 'wallRed' : 'wallRedDeep';
      else if (r < 0.72) wallBucketKey = 'wallWhite';
      else if (r < 0.88) wallBucketKey = 'wallSlateBlue';
      else wallBucketKey = 'wallYellowWarm';
    }
    if (wallBucketKey === 'wallRed' || wallBucketKey === 'wallRedDeep') faluRedCount++;

    // Scale realistic Nordic cabin / village house proportions (1u = 6m, gently magnified for diorama legibility)
    const isSmallShed = b.bType === 'garage' || b.bType === 'shed' || b.bType === 'bunker' || len * wid < 3.0;
    const baseFloors = b.levels ? Math.min(2.4, b.levels) : (isSmallShed ? 0.85 : 1.25 + rand() * 0.65);
    const wallH = isSmallShed ? 1.15 + rand() * 0.35 : THREE.MathUtils.clamp(baseFloors * 1.18 + 0.45, 1.45, 3.15);
    const ridgeH = THREE.MathUtils.clamp(wid * (0.42 + rand() * 0.14), 0.72, 2.25);
    const baseY = onStilts ? Math.max(SEA_WATER_Y + 0.38, minY) : Math.max(SEA_WATER_Y + 0.22, centerY);

    pushNordicBuilding({
      buckets,
      windowMatrices,
      frameBucket: buckets.whiteTrim,
      b,
      obb,
      wallBucketKey,
      baseY,
      wallH,
      ridgeH,
      onStilts,
      rand,
    });
    builtCount++;
  }

  // Hero Landmark 1: Reine Kirke (White Nordic wooden church with dark spire)
  pushReineKirke(buckets, windowMatrices, anchors.reineKirke);

  // Hero Landmark 2: Signature E10 Arched Fjord Bridges (exact flush alignment with surveyed E10 road endpoints!)
  const bridges = [
    // Bridge 1: NW E10 West Channel Bridge (Reinebrua West: Road 221 <-> Road 196)
    { name: 'Reinebrua West', start: [-142.0, -68.8], end: [-122.0, -75.6], peakY: 2.6, width: 2.7, piers: 2, archCurve: 0.4 },
    // Bridge 2: Reinebrua South Causeway Bridge (Road 34 <-> Road 21 island curve)
    { name: 'Reinebrua South', start: [-136.5, 0.6], end: [-127.6, -3.3], peakY: 1.4, width: 2.4, piers: 1, archCurve: -0.6 },
    // Bridge 3: E10 Sakrisøy Bridge (Olenilsøya Road 136 <-> Sakrisøy Road 143/105)
    { name: 'Sakrisøy Bridge', start: [55.2, -124.8], end: [97.8, -117.8], peakY: 4.1, width: 2.9, piers: 3, archCurve: -1.1 },
    // Bridge 4: E10 Sakrisøy–Toppøya Short Fjord Bridge (Road 105 <-> Road 101)
    { name: 'Sakrisøy-Toppøya Bridge', start: [135.8, -109.8], end: [145.0, -106.4], peakY: 1.35, width: 2.8, piers: 1, archCurve: 0.0 },
    // Bridge 5: Iconic E10 Hamnøy Bridge (Toppøya Road 103 <-> Hamnøy Road 135/102)
    { name: 'Hamnøy Bridge', start: [213.8, -180.9], end: [260.4, -181.1], peakY: 4.5, width: 2.9, piers: 3, archCurve: 0.0 },
  ];
  for (const br of bridges) pushNordicFjordBridge(buckets, br);

  // Hero Landmark 3: Reine Harbor Breakwater Causeway & Red/White Lighthouse
  const beaconMat = pushReineBreakwaterAndLighthouse(buckets, anchors.reineLighthouse, group);

  // Hero Landmark 4: Traditional Wooden Stockfish Drying Racks (Hjell / 鳕鱼晒架)
  pushStockfishRackCluster(buckets, 36.5, -118.5, 0.32, 5, rand);   // Olenilsøya famous stockfish racks!
  pushStockfishRackCluster(buckets, 47.0, -128.0, -0.20, 4, rand);  // Olenilsøya East racks
  pushStockfishRackCluster(buckets, 114.0, -94.0, 0.45, 3, rand);   // Sakrisøy cove racks
  pushStockfishRackCluster(buckets, -55.5, 11.5, -0.35, 3, rand);   // Reine harbor north racks
  pushStockfishRackCluster(buckets, -19.0, 22.0, 0.25, 3, rand);    // Reine harbor east racks

  // Hero Waterfront Timber Boat Piers (Reine Harbor, Sakrisøy & Hamnøy)
  const extraPiers = [
    { x: -34.0, z: 10.5, len: 9.5, wid: 2.0, yaw: 0.48 },
    { x: -45.5, z: 22.0, len: 8.5, wid: 1.9, yaw: 0.30 },
    { x: 112.0, z: -102.0, len: 8.0, wid: 1.8, yaw: -0.52 },
    { x: 248.5, z: -201.0, len: 8.5, wid: 1.9, yaw: 0.62 },
  ];
  for (const ep of extraPiers) {
    const deck = new THREE.BoxGeometry(ep.len, 0.22, ep.wid);
    buckets.pierTimber.push(placeGeo(deck, ep.x, SEA_WATER_Y + 0.46, ep.z, ep.yaw));
    const cosY = Math.cos(ep.yaw), sinY = Math.sin(ep.yaw);
    for (let i = -2; i <= 2; i++) {
      const lx = i * (ep.len * 0.22);
      for (const sz of [-0.72, 0.72]) {
        const wx = ep.x + lx * cosY + sz * sinY;
        const wz = ep.z - lx * sinY + sz * cosY;
        const pile = new THREE.CylinderGeometry(0.11, 0.13, 1.95, 6);
        pile.translate(wx, SEA_WATER_Y - 0.52, wz);
        buckets.pierPilings.push(pile);
      }
    }
  }

  // =========================================================================
  // MERGE STATIC GEOMETRIES BY MATERIAL (~15 draw calls total!)
  // =========================================================================
  const makeWallMat = (hex, key) =>
    applyBoundaryFade(
      applyArchGroundAOShader(
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88, metalness: 0.0, flatShading: true }),
        key
      )
    );

  const makeSnowMat = (hex, roughness = 0.88, snowCfg = { pattern: 'roof', coverage: 0.86, threshold: 0.44 }) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.04, flatShading: true }),
      snowCfg
    );

  const materialDefs = {
    wallRed: makeWallMat('#b84237', 'reine-wall-red'),
    wallRedDeep: makeWallMat('#9e362e', 'reine-wall-red-deep'),
    wallYellow: makeWallMat('#dfa83e', 'reine-wall-yellow'),
    wallYellowWarm: makeWallMat('#cf9330', 'reine-wall-yellow-warm'),
    wallWhite: makeWallMat('#ede7dc', 'reine-wall-white'),
    wallSlateBlue: makeWallMat('#93a8b8', 'reine-wall-slate'),
    roofSlateDark: makeSnowMat('#3a424c', 0.82),
    roofSlateMid: makeSnowMat('#4b545f', 0.84),
    whiteTrim: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#f5efe4', roughness: 0.86, metalness: 0.0 })),
    pierTimber: makeSnowMat('#4e4036', 0.92, { pattern: 'pavement', coverage: 0.68, threshold: 0.50 }),
    pierPilings: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#392f28', roughness: 0.94, metalness: 0.0 })),
    stonePlinth: makeSnowMat('#6c7178', 0.93, { pattern: 'roof', coverage: 0.60, threshold: 0.52 }),
    bridgeConcrete: makeSnowMat('#e4e0d8', 0.88, { pattern: 'roof', coverage: 0.72, threshold: 0.48 }),
    bridgeAsphalt: makeSnowMat('#687079', 0.92, { pattern: 'road', coverage: 0.74, threshold: 0.45 }),
    rackTimber: makeSnowMat('#786b5e', 0.94, { pattern: 'roof', coverage: 0.65, threshold: 0.50 }),
    stockfish: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#d8d2c2', roughness: 0.86, metalness: 0.04 })),
    chimney: makeSnowMat('#555052', 0.90),
    goldAccent: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#e8c458', roughness: 0.35, metalness: 0.65 })),
  };

  let drawCalls = 0;
  for (const [key, list] of Object.entries(buckets)) {
    if (!list || list.length === 0) continue;
    const merged = normalizeAndMerge(list);
    for (const g of list) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, materialDefs[key]);
    mesh.castShadow = key !== 'stockfish' && key !== 'whiteTrim';
    mesh.receiveShadow = true;
    group.add(mesh);
    drawCalls++;
  }

  // Instanced Warm Glowing Arctic Cabin Windows (1 draw call, 3D protruding glass panes so frames never occlude!)
  const winNightGlow = { value: 0.0 };
  const winDuskTint = { value: 0.0 };
  const winMat = createAiryNightWindowMaterial(winNightGlow, winDuskTint, 'reine-windows-v2');
  const winGeo = new THREE.BoxGeometry(1, 1, 0.05);
  const winCount = Math.max(1, windowMatrices.length);
  const roomDataArr = new Float32Array(winCount * 2);
  for (let i = 0; i < winCount; i++) {
    roomDataArr[i * 2] = rand() < 0.90 ? (0.68 + rand() * 0.32) : 0.28;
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

  // Subtle style adaptation for maquette vs colorful Nordic rorbuer!
  const baseRed = new THREE.Color('#b84237');
  const baseRedDeep = new THREE.Color('#9e362e');
  const baseYellow = new THREE.Color('#dfa83e');
  const baseYellowWarm = new THREE.Color('#cf9330');
  const baseWhite = new THREE.Color('#ede7dc');
  const baseSlateBlue = new THREE.Color('#93a8b8');
  const maquetteWall = new THREE.Color('#dfd5c3');
  const maquetteAccent = new THREE.Color('#c8b69c');
  const beaconDayCol = new THREE.Color('#d8e2e8');
  const beaconNightCol = new THREE.Color('#ffda78');

  let pulseTime = 0;

  return {
    group,
    stats: {
      buildings: builtCount,
      stiltRorbuer: stiltCount,
      sakrisoyYellow: sakrisoyYellowCount,
      faluRed: faluRedCount,
      bridges: bridges.length,
      windows: windowMatrices.length,
      drawCalls,
    },
    update(dt, state) {
      pulseTime += dt;
      const nf = state?.nightFactor ?? 0;
      winNightGlow.value = nf;
      winDuskTint.value = state?.duskFactor ?? Math.min(1, nf * 1.25);

      // Gently desaturate into warm cream plaster ONLY when user selects 'maquette' white-model mode!
      const maq =
        Number(state.fromStyleKey === 'maquette') * (1 - state.styleT) +
        Number(state.toStyleKey === 'maquette') * state.styleT;
      materialDefs.wallRed.color.copy(baseRed).lerp(maquetteAccent, maq * 0.85);
      materialDefs.wallRedDeep.color.copy(baseRedDeep).lerp(maquetteAccent, maq * 0.85);
      materialDefs.wallYellow.color.copy(baseYellow).lerp(maquetteWall, maq * 0.82);
      materialDefs.wallYellowWarm.color.copy(baseYellowWarm).lerp(maquetteWall, maq * 0.82);
      materialDefs.wallWhite.color.copy(baseWhite).lerp(maquetteWall, maq * 0.55);
      materialDefs.wallSlateBlue.color.copy(baseSlateBlue).lerp(maquetteWall, maq * 0.78);

      // Gentle Reine Harbor Lighthouse beacon pulse at dusk & night
      const pulse = 0.72 + 0.28 * Math.sin(pulseTime * 2.4);
      beaconMat.color.copy(beaconDayCol).lerp(beaconNightCol, THREE.MathUtils.clamp(state.nightFactor * 1.25, 0, 1));
      beaconMat.color.multiplyScalar(1.0 + state.nightFactor * 0.45 * pulse);
    },
  };
}
