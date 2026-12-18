import { simple } from './edition.js';
import { paintMaterial } from './pigment.js';
import { survey } from './survey.js';
import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, sampleRawElevationM } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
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
    reineLighthouse: { x: 46.5, z: -16.4 },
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
    olstinden: { x: -130, z: -388.27 },
    reinebringen: { x: -167.95, z: 141.77 },
    clearZones: [
      { x: reineKirke.x, z: reineKirke.z, r: 6.5 },
      { x: 46.5, z: -16.4, r: 5.5 },
      { x: 76.5, z: -120.5, r: 10.0 },
      { x: 238.5, z: -181.5, r: 10.0 },
      { x: 36.0, z: -120.0, r: 8.5 },
    ],
  };
  return anchors;
}

/**
 * Creates a crisp steep Nordic pitched gable roof prism (ridge along X, eaves along Z)
 * with overhanging eaves and clean triangular gable end faces.
 */
function createGableRoofGeometry(len, wid, ridgeH, eaveOverhangX = 0.24, eaveOverhangZ = 0.26) {
  const hl = len * 0.5 + eaveOverhangX;
  const hw = wid * 0.5 + eaveOverhangZ;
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

// Extrude one closed profile along the ridge. The thin roof has a real
// underside: the gable reads in the wall colour all the way to the peak.
function profile(span, yz) {
  const shape = new THREE.Shape(yz.map(([y, z]) => new THREE.Vector2(-z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: false });
  return geo.translate(0, 0, -span / 2).rotateY(Math.PI / 2);
}

function pushNordicBuilding({
  buckets,
  windowMatrices,
  obb,
  wallBucketKey,
  baseY,
  wallH,
  ridgeH,
  onStilts,
  rand,
}) {
  const { cx, cz, angle } = obb;
  const l = obb.len,
    w = obb.wid,
    h = wallH;
  const half = w / 2,
    lip = Math.min(0.118, w * 0.087);
  const put = (key, geo, x = 0, y = 0, z = 0) =>
    buckets[key].push(placeGeo(geo.translate(x, y, z), cx, baseY, cz, -angle));
  if (onStilts) {
    put('pierTimber', new THREE.BoxGeometry(l + 0.26, 0.16, w + 0.26), 0, -0.08);
    const n = Math.ceil(l / 1.65);
    for (let i = 0; i <= n; i++)
      for (const side of [-1, 1]) {
        put(
          'pierPilings',
          new THREE.CylinderGeometry(0.084, 0.097, baseY + 1, 6),
          l * (i / n - 0.5),
          -(baseY + 1) / 2,
          side * (half + 0.03),
        );
      }
  } else {
    put('stonePlinth', new THREE.BoxGeometry(l + 0.048, baseY + 1, w + 0.048), 0, -(baseY + 1) / 2);
  }
  const eave = h - (lip * ridgeH) / half;
  const crown = h + ridgeH,
    t = 0.099,
    reach = half + lip;
  put(
    wallBucketKey,
    profile(l, [
      [0, -half],
      [0, half],
      [h, half],
      [crown, 0],
      [h, -half],
    ]),
  );
  put(
    rand() < 0.61 ? 'roofSlateDark' : 'roofSlateMid',
    profile(l + 2 * lip, [
      [eave, -reach],
      [crown, 0],
      [eave, reach],
      [eave + t * 0.63, reach],
      [eave + t + 0.018, reach - 0.044],
      [crown + t, 0],
      [eave + t + 0.018, -reach + 0.044],
      [eave + t * 0.63, -reach],
    ]),
  );

  // A single row of inset-colour panes, with no applied trim or frame texture.
  if (simple && l < 1.26) return;
  const pane = new THREE.Object3D();
  function windowAt(x, z, yaw, width, height, cy) {
    pane.position.set(
      cx + x * Math.cos(angle) - z * Math.sin(angle),
      baseY + cy,
      cz + x * Math.sin(angle) + z * Math.cos(angle),
    );
    pane.rotation.y = yaw - angle;
    pane.scale.set(width, height, 0.48);
    pane.updateMatrix();
    windowMatrices.push(pane.matrix.clone());
  }
  const size = Math.min(0.29, h * 0.31);
  const n = Math.min(4, Math.max(1, Math.round(l / 1.27)));
  for (const side of [-1, 1]) {
    if (l > 1.28)
      for (let i = 0; i < n; i++) {
        windowAt(
          ((i + 0.5) / n - 0.5) * l,
          side * (half + 0.009),
          side > 0 ? 0 : Math.PI,
          size * 1.08,
          size,
          h * 0.54,
        );
      }
    if (side === 1 || (!simple && w > 1.12))
      windowAt(side * (l / 2 + 0.009), 0, (side * Math.PI) / 2, Math.min(w * 0.29, 0.37), h * 0.62, h * 0.315);
  }
}

/**
 * Hero Landmark 1: Reine Church (Reine Kirke) at exact OSM (-49.7, 35.1)
 * Traditional white Norwegian wooden parish church with dark charcoal spire & gold cross.
 */
function pushReineKirke(buckets, windowMatrices, anchor) {
  const cx = anchor.x,
    cz = anchor.z;
  const baseY = Math.max(SEA_WATER_Y + 0.6, getGroundHeight(cx, cz));
  const yaw = -1.004; // aligned with exact OSM footprint orientation

  // Stone church plinth
  const start = Object.fromEntries(Object.entries(buckets).map(([key, items]) => [key, items.length]));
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
  const naveRoof = createGableRoofGeometry(4.8, 2.75, 2.05, 0.28, 0.3);
  buckets.roofSlateDark.push(placeGeo(naveRoof, cx, baseY + 2.32, cz, yaw));

  const chancRoof = createGableRoofGeometry(1.5, 1.95, 1.45, 0.22, 0.22);
  chancRoof.translate(2.85, 1.92, 0);
  buckets.roofSlateDark.push(placeGeo(chancRoof, cx, baseY, cz, yaw));

  // Tall white Nordic bell tower on west front
  const tower = new THREE.BoxGeometry(1.65, 4.9, 1.65);
  tower.translate(-2.35, 2.45, 0);
  buckets.wallWhite.push(placeGeo(tower, cx, baseY, cz, yaw));

  // Octagonal / square belfry collar + slender dark slate steeple spire
  const collar = new THREE.BoxGeometry(1.88, 0.3, 1.88);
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

  // Fit the nave and tower together to the surveyed 4.9-unit footprint.
  const scale = 0.54;
  for (const [key, items] of Object.entries(buckets)) {
    for (const part of items.slice(start[key])) {
      part.translate(-cx, -baseY, -cz).scale(scale, scale, scale).translate(cx, baseY, cz);
    }
  }
  // Tall glowing sanctuary windows along both sides of nave
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw),
    sinY = Math.sin(yaw);
  for (let i = -1; i <= 1; i++) {
    const lx = (i * 1.35 + 0.2) * scale;
    for (const side of [-1, 1]) {
      const lz = side * 1.39 * scale;
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      const rotY = side > 0 ? 0 : Math.PI;
      dummy.position.set(wx, baseY + 1.32 * scale, wz);
      dummy.rotation.set(0, rotY + yaw, 0);
      dummy.scale.set(0.48 * scale, 1.12 * scale, 0.5);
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
function pushNordicFjordBridge(buckets, bridge) {
  const width = 1.71,
    ptAt = bridge.point;
  const segs = Math.max(12, Math.ceil(bridge.length / 0.43));
  const piers = bridge.length > 18 ? 3 : 0;
  // Re-use the same stations and transverse offsets for the deck and rails.
  // Deforming a subdivided solid keeps adjacent sections welded at bends.
  const stations = Array.from({ length: segs + 1 }, (_, i) => {
    const t = i / segs,
      p = ptAt(t);
    const d = ptAt(Math.min(1, t + 0.001)).sub(ptAt(Math.max(0, t - 0.001)));
    const len = Math.hypot(d.x, d.z);
    return { p, dx: d.z / len, dz: -d.x / len };
  });
  function sweep(w, h, x, y, haunch = 0) {
    const geo = new THREE.BoxGeometry(w, h, 1, 1, 1, segs);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const i = Math.round((pos.getZ(j) + 0.5) * segs);
      const { p, dx, dz } = stations[i],
        u = pos.getX(j) + x;
      const drop = pos.getY(j) < 0 ? haunch * (1 - Math.sin((Math.PI * i) / segs)) : 0;
      pos.setXYZ(j, p.x + dx * u, p.y + y + pos.getY(j) - drop, p.z + dz * u);
    }
    geo.computeVertexNormals();
    return geo;
  }
  const thickness = piers ? 0.46 : 0.24;
  buckets.bridgeConcrete.push(sweep(1.98, thickness, 0, 0.036 - thickness / 2, piers ? 0.33 : 0.09));
  buckets.bridgeAsphalt.push(sweep(1.56, 0.056, 0, 0.062));
  for (const side of [-1, 1]) {
    const x = side * 0.91;
    buckets.whiteTrim.push(sweep(0.071, 0.071, x, 0.39), sweep(0.047, 0.048, x, 0.216));
    const count = Math.ceil(bridge.length / 1.76);
    for (let i = 0; i <= count; i++) {
      const { p, dx, dz } = stations[Math.round((i * segs) / count)];
      buckets.whiteTrim.push(
        placeGeo(
          new THREE.BoxGeometry(0.067, 0.4, 0.067),
          p.x + dx * x,
          p.y + 0.2,
          p.z + dz * x,
          Math.atan2(-dz, dx),
        ),
      );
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
  // Reine Harbor Lighthouse on rocky outer islet
  const lx = anchor.x,
    lz = anchor.z;
  const ly = Math.max(SEA_WATER_Y + 0.82, getGroundHeight(lx, lz));

  const base = new THREE.CylinderGeometry(1.35, 1.65, 1.8, 10);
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
  const cosY = Math.cos(yaw),
    sinY = Math.sin(yaw);
  for (let r = 0; r < rackCount; r++) {
    const offZ = (r - (rackCount - 1) * 0.5) * 2.15;
    const rx = cx + offZ * sinY;
    const rz = cz + offZ * cosY;
    const gy = getGroundHeight(rx, rz);
    if (gy < 0.2 || survey.developed(rx, rz)) continue;

    const rackLen = 4.6 + rand() * 1.4;
    const rackH = 1.65;
    const rackSpan = 1.25;
    survey.rackBeds.push([rx, rz, rackLen * 0.5 + 0.15, rackSpan * 0.5, -yaw]);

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
 * Builds OSM buildings and fjord bridges + Reine Kirke + Reine Lighthouse + Stockfish Hjell racks!
 */
export function buildReineArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20260679);
  const group = new THREE.Group();
  group.name = 'ReineLofotenArchitecture';

  const buckets = {
    wallRed: [], // Traditional Nordic Iron-Oxide Falu Red rorbuer!
    wallRedDeep: [], // Richer crimson-rust Falu Red variation
    wallYellow: [], // Iconic Sakrisøy Mustard / Ochre-Yellow rorbuer!
    wallYellowWarm: [],
    wallWhite: [], // Crisp Nordic White timber houses & Reine Kirke
    wallSlateBlue: [], // Pale Nordic Fjord Blue-Grey houses
    roofSlateDark: [], // Dark charcoal slate / corrugated roofs
    roofSlateMid: [], // Slightly lighter weathered slate roofs
    whiteTrim: [], // Church collar and bridge rails
    pierTimber: [], // Dark weathered timber pier decks
    pierPilings: [], // Submerged dark wooden stilt pilings
    stonePlinth: [], // Granite foundations & breakwater mole
    bridgeConcrete: [], // E10 white-grey arched concrete bridge structures
    bridgeAsphalt: [], // E10 bridge roadway decks
    rackTimber: [], // Weathered driftwood-grey stockfish drying racks (Hjell)
    stockfish: [], // Hanging silver-ivory Arctic cod
    goldAccent: [], // Church spire cross
  };

  const windowMatrices = [];
  let stiltCount = 0;
  let sakrisoyYellowCount = 0;
  let faluRedCount = 0;
  let builtCount = 0;

  // Build every real OSM building (skipping Reine kirke polygon which gets its bespoke hero church!)
  for (const [index, b] of gisData.buildings.entries()) {
    if (!b.outer || b.outer.length < 3) continue;
    if ((b.name || '').toLowerCase().includes('reine kirke')) {
      builtCount++;
      continue;
    }

    const [cx, cz, len, wid, angle] = survey.blocks[index];
    const obb = { cx, cz, len, wid, angle };

    // Sample corner heights to detect waterfront / over-water stilt rorbuer!
    let minY = Infinity,
      maxY = -Infinity,
      waterCorners = 0;
    for (const u of [-len / 2, len / 2])
      for (const v of [-wid / 2, wid / 2]) {
        const px = cx + u * Math.cos(angle) - v * Math.sin(angle),
          pz = cz + u * Math.sin(angle) + v * Math.cos(angle);
        const hy = getGroundHeight(px, pz);
        if (hy < minY) minY = hy;
        if (hy > maxY) maxY = hy;
        if (sampleRawElevationM(px, pz) <= 0.75) waterCorners++;
      }
    const centerY = getGroundHeight(cx, cz);

    // Geographic district classification (approximate colour districts)
    const isSakrisoy = cx >= 95 && cx <= 150 && cz >= -130 && cz <= -30;
    const isHamnoy = cx >= 230 && cz <= -180;
    const isToppoya = cx >= 150 && cx < 230 && cz <= -45;
    const isOlenilsoya = cx >= -5 && cx <= 72 && cz <= -95;
    const isWaterfront =
      waterCorners > 0 || minY < SEA_WATER_Y + 0.32 || b.bType === 'cabin' || b.bType === 'boathouse';

    const onStilts =
      waterCorners >= 1 ||
      minY < SEA_WATER_Y + 0.18 ||
      b.bType === 'boathouse' ||
      (b.bType === 'cabin' && minY < SEA_WATER_Y + 1.4);
    if (onStilts) stiltCount++;

    // Authentic geographic color assignment!
    let wallBucketKey = 'wallRed';
    if (isSakrisoy) {
      // Iconic Sakrisøy mustard-yellow / ochre rorbuer!
      wallBucketKey = rand() < 0.88 ? (rand() < 0.58 ? 'wallYellow' : 'wallYellowWarm') : 'wallWhite';
    } else if (isHamnoy) {
      // Hamnøy (Eliassen Rorbuer): iconic Falu Red rorbuer + rare white trim house
      wallBucketKey = rand() < 0.88 ? (rand() < 0.55 ? 'wallRed' : 'wallRedDeep') : 'wallWhite';
    } else if (isToppoya || isOlenilsoya) {
      // Olenilsøya & Toppøya: mostly Falu Red rorbuer + occasional Nordic white/ochre
      const r = rand();
      wallBucketKey =
        r < 0.72 ? (rand() < 0.55 ? 'wallRed' : 'wallRedDeep') : r < 0.9 ? 'wallWhite' : 'wallYellowWarm';
    } else if (isWaterfront) {
      // Reine waterfront rorbuer: classic Falu Red & deep crimson-red!
      const r = rand();
      wallBucketKey =
        r < 0.82 ? (rand() < 0.55 ? 'wallRed' : 'wallRedDeep') : r < 0.92 ? 'wallYellow' : 'wallWhite';
    } else {
      // Inland Reine village & West shore: cozy Nordic red, crisp white, fjord blue-grey, warm ochre
      const r = rand();
      if (r < 0.42) wallBucketKey = rand() < 0.55 ? 'wallRed' : 'wallRedDeep';
      else if (r < 0.72) wallBucketKey = 'wallWhite';
      else if (r < 0.88) wallBucketKey = 'wallSlateBlue';
      else wallBucketKey = 'wallYellowWarm';
    }

    // Scale realistic Nordic cabin / village house proportions (1u = 6m, gently magnified for diorama legibility)
    const isSmallShed = b.bType === 'garage' || b.bType === 'shed' || b.bType === 'bunker' || len * wid < 3.0;
    if (simple) {
      wallBucketKey = isSakrisoy
        ? 'wallYellow'
        : isWaterfront || isHamnoy || wallBucketKey.startsWith('wallRed')
          ? 'wallRed'
          : 'wallWhite';
    }
    if (wallBucketKey.startsWith('wallRed')) faluRedCount++;
    if (isSakrisoy && wallBucketKey.startsWith('wallYellow')) sakrisoyYellowCount++;
    const measured = b.hSource !== 'inferred' && b.h > 0;
    const wallH = isSmallShed
      ? 0.57 + rand() * 0.14
      : THREE.MathUtils.clamp(measured ? b.h * 0.82 : 0.73 + rand() * 0.32 + wid * 0.045, 0.73, 1.38);
    const ridgeH = THREE.MathUtils.clamp(wid * (0.33 + rand() * 0.088), 0.29, 1.09);
    const baseY = Math.max(onStilts ? 0.47 : 0.22, centerY + 0.055, maxY - 0.085);
    if (!onStilts) survey.occlude(cx, cz, Math.max(len, wid) * 0.68 + 0.6);
    pushNordicBuilding({
      buckets,
      windowMatrices,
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
  const bridges = survey.bridges;
  for (const br of bridges) pushNordicFjordBridge(buckets, br);

  // Hero Landmark 3: Reine Harbor Breakwater Causeway & Red/White Lighthouse
  const beaconMat = pushReineBreakwaterAndLighthouse(buckets, anchors.reineLighthouse, group);

  // Hero Landmark 4: Traditional Wooden Stockfish Drying Racks (Hjell / 鳕鱼晒架)
  if (!simple) {
    pushStockfishRackCluster(buckets, 36.5, -118.5, 0.32, 5, rand); // Olenilsøya famous stockfish racks!
    pushStockfishRackCluster(buckets, 47.0, -128.0, -0.2, 4, rand); // Olenilsøya East racks
    pushStockfishRackCluster(buckets, 114.0, -94.0, 0.45, 3, rand); // Sakrisøy cove racks
    pushStockfishRackCluster(buckets, -55.5, 11.5, -0.35, 3, rand); // Reine harbor north racks
    pushStockfishRackCluster(buckets, -19.0, 22.0, 0.25, 3, rand); // Reine harbor east racks
  }
  // Surveyed timber piers, including the inner harbour fingers.
  for (const line of survey.timberPiers) {
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [u, v] = line[i];
      const len = Math.hypot(u - x, v - z);
      const yaw = Math.atan2(z - v, u - x);
      buckets.pierTimber.push(
        placeGeo(new THREE.BoxGeometry(len + 0.12, 0.17, 0.52), (x + u) / 2, 0.37, (z + v) / 2, yaw),
      );
      for (let j = 0; j <= Math.ceil(len / 1.6); j++) {
        const t = j / Math.ceil(len / 1.6);
        buckets.pierPilings.push(
          placeGeo(new THREE.CylinderGeometry(0.088, 0.095, 1.7, 6), x + (u - x) * t, -0.34, z + (v - z) * t),
        );
      }
    }
  }
  // =========================================================================
  // MERGE STATIC GEOMETRIES BY MATERIAL (~15 draw calls total!)
  // =========================================================================
  const makeWallMat = (color) =>
    applyBoundaryFade(new THREE.MeshStandardMaterial({ color, roughness: 0.96, metalness: 0, flatShading: true }));

  const makeSnowMat = (hex, roughness = 0.88, snowCfg = { pattern: 'roof', coverage: 0.86, threshold: 0.44 }) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.04, flatShading: true }),
      snowCfg,
    );

  const materialDefs = {
    wallRed: makeWallMat('#a62c22'),
    wallRedDeep: makeWallMat('#7f211b'),
    wallYellow: makeWallMat('#d4891e'),
    wallYellowWarm: makeWallMat('#b86d19'),
    wallWhite: makeWallMat('#e8decb'),
    wallSlateBlue: makeWallMat('#4a6473'),
    roofSlateDark: makeSnowMat('#252d38', 0.68),
    roofSlateMid: makeSnowMat('#3b444f', 0.72),
    whiteTrim: applyBoundaryFade(
      new THREE.MeshStandardMaterial({ color: '#ebe4d6', roughness: 0.84, metalness: 0.0 }),
    ),
    pierTimber: makeSnowMat('#4a3728', 0.9, { pattern: 'pavement', coverage: 0.68, threshold: 0.5 }),
    pierPilings: applyBoundaryFade(
      new THREE.MeshStandardMaterial({ color: '#2e221a', roughness: 0.94, metalness: 0.0 }),
    ),
    stonePlinth: makeSnowMat('#575a58', 0.92, { pattern: 'roof', coverage: 0.6, threshold: 0.52 }),
    bridgeConcrete: makeSnowMat('#c7c0b3', 0.86, { pattern: 'roof', coverage: 0.72, threshold: 0.48 }),
    bridgeAsphalt: makeSnowMat('#464d56', 0.9, { pattern: 'road', coverage: 0.74, threshold: 0.45 }),
    rackTimber: makeSnowMat('#615244', 0.94, { pattern: 'roof', coverage: 0.65, threshold: 0.5 }),
    stockfish: applyBoundaryFade(
      new THREE.MeshStandardMaterial({ color: '#cfc5b0', roughness: 0.86, metalness: 0.04 }),
    ),
    goldAccent: applyBoundaryFade(
      new THREE.MeshStandardMaterial({ color: '#e6b83e', roughness: 0.32, metalness: 0.68 }),
    ),
  };

  if (simple) {
    materialDefs.roofSlateDark.color.set('#28313c');
    materialDefs.roofSlateMid.color.set('#3c4550');
    materialDefs.whiteTrim.color.set('#dad4c6');
    materialDefs.bridgeConcrete.color.set('#beb7aa');
  }
  if (!simple) {
    materialDefs.roofSlateDark.color.set('#252d38');
    materialDefs.roofSlateMid.color.set('#3d4652');
  }
  let drawCalls = 0;
  for (const [key, list] of Object.entries(buckets)) {
    if (!list || list.length === 0) continue;
    const merged = normalizeAndMerge(list);
    if (!merged) continue;
    if (!simple && key.startsWith('roof')) {
      const pos = merged.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      let start = 0;
      // Keep the roof quiet, with a cooler eave and a sun-bleached ridge.
      for (const part of list) {
        const end = start + (part.index?.count ?? part.attributes.position.count);
        let low = Infinity,
          high = -Infinity;
        for (let j = start; j < end; j++) {
          low = Math.min(low, pos.getY(j));
          high = Math.max(high, pos.getY(j));
        }
        const tint = Math.sin(pos.getX(start) * 0.94 + pos.getZ(start) * 1.73);
        for (let j = start; j < end; j++) {
          const lift = (pos.getY(j) - low) / Math.max(0.01, high - low);
          const value = 0.72 + 0.48 * lift;
          colors[j * 3] = value * (1 + 0.11 * tint);
          colors[j * 3 + 1] = value;
          colors[j * 3 + 2] = value * (1.04 - 0.09 * tint);
        }
        start = end;
      }
      merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      materialDefs[key].vertexColors = true;
    }
    if (key.startsWith('wall')) {
      // Local height per volume keeps the shadow at the foot of each house.
      const pos = merged.attributes.position,
        colors = [];
      let start = 0;
      for (const part of list) {
        const end = start + (part.index?.count ?? part.attributes.position.count);
        let ymin = Infinity;
        for (let j = start; j < end; j++) ymin = Math.min(ymin, pos.getY(j));
        for (let j = start; j < end; j++) {
          const foot = Math.exp(-Math.max(0, pos.getY(j) - ymin) * 9);
          colors.push(1 - 0.39 * foot, 1 - 0.33 * foot, 1 - 0.23 * foot);
        }
        start = end;
      }
      merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      materialDefs[key].vertexColors = true;
    }
    if (!simple && (key.startsWith('wallRed') || key.startsWith('wallYellow'))) {
      // A little bounce from the sunlit piers carries colour into the shaded fronts.
      const mat = materialDefs[key],
        previous = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        previous.call(mat, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          outgoingLight+=diffuseColor.rgb*vec3(.105,.064,.039)*(1.-uGNightFactor);
          #include <opaque_fragment>`,
        );
      };
      mat.customProgramCacheKey = () => 'reine-pier-bounce';
    }
    if (/^(roof|wall|pier|stone)/.test(key)) paintMaterial(materialDefs[key], 1);
    for (const g of list) g.dispose();
    const mesh = new THREE.Mesh(merged, materialDefs[key]);
    mesh.name = key;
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
    roomDataArr[i * 2] = rand() < 0.9 ? 0.68 + rand() * 0.32 : 0.28;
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
  const baseRed = new THREE.Color('#a62c22');
  const baseRedDeep = new THREE.Color('#7f211b');
  const baseYellow = new THREE.Color('#d4891e');
  const baseYellowWarm = new THREE.Color('#b86d19');
  const baseWhite = new THREE.Color('#e8decb');
  const baseSlateBlue = new THREE.Color('#4a6473');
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
      materialDefs.bridgeAsphalt.color.copy(state.roadColor).multiplyScalar(simple ? 0.86 : 0.9);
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
      beaconMat.color
        .copy(beaconDayCol)
        .lerp(beaconNightCol, THREE.MathUtils.clamp(state.nightFactor * 1.25, 0, 1));
      beaconMat.color.multiplyScalar(1.0 + state.nightFactor * 0.45 * pulse);
    },
  };
}
