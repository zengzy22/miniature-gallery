import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, getGroundSlope, LAKE_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { applyArchGroundAOShader } from './surface_shaders.js';
import {
  normalizeAndMerge,
  createAiryNightWindowMaterial,
} from './building_templates.js';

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
 * Push a BufferGeometry with uniform per-vertex RGB color baked in so we can merge
 * hundreds of varied pastel plaster chalets & shingled roofs into single draw calls!
 */
function pushColoredGeo(bucket, rawGeo, hexOrColor) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const c = hexOrColor instanceof THREE.Color ? hexOrColor : new THREE.Color(hexOrColor);
  const cnt = g.attributes.position.count;
  const arr = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  // Strip unused attributes so mergeGeometries never mismatches
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'color') g.deleteAttribute(attr);
  }
  bucket.push(g);
}

/**
 * Compute principal Oriented Bounding Box (OBB) of a building outer polygon ring.
 */
function computeOBB(outer) {
  let cx = 0, cz = 0;
  const n = outer.length;
  for (let i = 0; i < n; i++) { cx += outer[i][0]; cz += outer[i][1]; }
  cx /= n; cz /= n;

  // Find dominant longest edge direction
  let bestLen2 = 0, angle = 0;
  for (let i = 0; i < n; i++) {
    const a = outer[i], b = outer[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    if (l2 > bestLen2) {
      bestLen2 = l2;
      angle = Math.atan2(dz, dx);
    }
  }
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of outer) {
    const dx = x - cx, dz = z - cz;
    const u = dx * cos - dz * sin;
    const v = dx * sin + dz * cos;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  const len = Math.max(0.8, maxU - minU);
  const wid = Math.max(0.8, maxV - minV);
  const midU = (minU + maxU) * 0.5;
  const midV = (minV + maxV) * 0.5;
  const rCos = Math.cos(angle), rSin = Math.sin(angle);
  return {
    cx: cx + midU * rCos - midV * rSin,
    cz: cz + midU * rSin + midV * rCos,
    len,
    wid,
    angle,
  };
}

/**
 * Steep Austrian Alpine Gable (or Jerkinhead clipped-gable) roof prism aligned along local X (length).
 */
function createAlpineGableRoofGeo(len, wid, ridgeH, overhangX = 0.32, overhangZ = 0.34, jerkinhead = false) {
  const hl = len * 0.5 + overhangX;
  const hw = wid * 0.5 + overhangZ;
  const rl = jerkinhead ? Math.max(0.15, hl - Math.min(hw * 0.55, hl * 0.28)) : hl;
  const eaveDrop = 0.08;

  const pFL = [-hl, -eaveDrop, hw];
  const pFR = [hl, -eaveDrop, hw];
  const pBR = [hl, -eaveDrop, -hw];
  const pBL = [-hl, -eaveDrop, -hw];
  const rL = [-rl, ridgeH, 0];
  const rR = [rl, ridgeH, 0];

  const verts = [];
  const tri = (a, b, c) => verts.push(...a, ...b, ...c);
  // Front slope
  tri(pFL, pFR, rR); tri(pFL, rR, rL);
  // Back slope
  tri(pBR, pBL, rL); tri(pBR, rL, rR);
  // End gables (or clipped jerkinhead slopes)
  tri(pBL, pFL, rL);
  tri(pFR, pBR, rR);
  // Under-eave soffit closure
  tri(pFL, pBL, pBR); tri(pFL, pBR, pFR);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Resolve all surveyed Hallstatt landmark anchors from hallstatt_gis.json
 * (including exact Evangelische Christuskirche spire lat/lon -> local coords!).
 */
export function resolveHallstattAnchors(gisData) {
  const meta = gisData.meta || {};
  const originLat = meta.originLat ?? 47.5618;
  const originLon = meta.originLon ?? 13.6502;
  const mpu = meta.metersPerUnit ?? 6.0;

  const latLonToLocal = (lat, lon) => ({
    x: ((lon - originLon) * 111320 * Math.cos((originLat * Math.PI) / 180)) / mpu,
    z: -((lat - originLat) * 111320) / mpu,
  });

  const findBld = (rx) => (gisData.buildings || []).find((b) => b.name && rx.test(b.name));
  const findLm = (rx) => (gisData.landmarks || []).find((l) => l.name && rx.test(l.name));

  const evangBld = findBld(/Evangelische Kirche/i);
  const pfarrBld = findBld(/Pfarrkirche Maria/i);
  const beinBld = findBld(/Beinhaus|Michaels Kapelle/i);
  const rudolfBld = findBld(/Rudolfsturm/i);
  const talBld = findBld(/Talstation Salzbergbahn/i);
  const grubBld = findBld(/Schloss Grub/i);

  const marktLm = findLm(/集市广场|Markt/i);
  const skyLm = findLm(/Welterbe-Blick/i);
  const salzLm = findLm(/Salzwelten/i);
  const badeLm = findLm(/Badeinsel/i);

  // Exact surveyed spire coordinate of Evangelische Pfarrkirche (Christuskirche: 47.56271, 13.64953)
  const spireSurvey = latLonToLocal(47.56271, 13.64953);

  const christuskirche = {
    x: evangBld ? evangBld.cx : -7.7,
    z: evangBld ? evangBld.cz : -16.7,
    spireX: spireSurvey.x,
    spireZ: spireSurvey.z,
  };
  const pfarrkirche = {
    x: pfarrBld ? pfarrBld.cx : -17.1,
    z: pfarrBld ? pfarrBld.cz : -29.5,
  };
  const beinhaus = {
    x: beinBld ? beinBld.cx : -18.8,
    z: beinBld ? beinBld.cz : -33.9,
  };
  const marktplatz = {
    x: marktLm ? marktLm.x : -10.7,
    z: marktLm ? marktLm.z : -11.5,
  };
  const welterbeblick = {
    x: skyLm ? skyLm.x : -82.16,
    z: skyLm ? skyLm.z : 11.44,
  };
  const rudolfsturm = {
    x: rudolfBld ? rudolfBld.cx : -89.2,
    z: rudolfBld ? rudolfBld.cz : 13.2,
  };
  const salzbergbahn = {
    x: talBld ? talBld.cx : (salzLm ? salzLm.x : -61.3),
    z: talBld ? talBld.cz : (salzLm ? salzLm.z : 106.3),
  };
  const badeinsel = {
    x: badeLm ? badeLm.x : 7.02,
    z: badeLm ? badeLm.z : 147.49,
  };
  const schlossGrub = {
    x: grubBld ? grubBld.cx : 172.4,
    z: grubBld ? grubBld.cz : -9.1,
  };
  const classicView = { x: -4.8, z: -48.5 };
  const ferryPier = { x: -1.8, z: -13.5 };
  const lahnPier = { x: -7.0, z: 122.0 };

  const clearZones = [
    { x: christuskirche.x, z: christuskirche.z, r: 6.5 },
    { x: pfarrkirche.x, z: pfarrkirche.z, r: 7.0 },
    { x: marktplatz.x, z: marktplatz.z, r: 5.8 },
    { x: welterbeblick.x + 3.0, z: welterbeblick.z, r: 7.5 },
    { x: rudolfsturm.x, z: rudolfsturm.z, r: 5.5 },
    { x: salzbergbahn.x, z: salzbergbahn.z, r: 6.5 },
    { x: badeinsel.x, z: badeinsel.z, r: 4.5 },
    { x: schlossGrub.x, z: schlossGrub.z, r: 6.5 },
  ];

  return {
    christuskirche,
    pfarrkirche,
    beinhaus,
    marktplatz,
    welterbeblick,
    rudolfsturm,
    salzbergbahn,
    badeinsel,
    schlossGrub,
    classicView,
    ferryPier,
    lahnPier,
    clearZones,
  };
}

/**
 * Build Bespoke Austrian Salzkammergut Architecture + Iconic Hallstatt Hero Landmarks!
 */
export function buildHallstattArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(47561813);
  const group = new THREE.Group();
  group.name = 'HallstattAlpineArchitecture';

  // Material-grouped buckets -> merged into ~14 static draw calls!
  const plasterBucket = [];   // vertex-colored pastel Hallstatt lime-plaster walls
  const stoneBucket = [];     // deep alpine stone/masonry foundations, retaining walls, ashlar plinths
  const timberBucket = [];    // dark-oiled larch/spruce upper stories, balconies, boathouses, jetties
  const roofBucket = [];      // vertex-colored steep gable roofs (shingle, slate, Austrian clay tile)
  const flowerBucket = [];    // vibrant red/coral balcony geranium flower boxes!
  const accentBucket = [];    // white chimney stacks, Baroque column trim, spire finial, skywalk steel
  const slateBucket = [];     // iconic Christuskirche dark-slate spire & gothic roof
  const glassBucket = [];     // Skywalk glass railing / clear alpine accents
  const windowBucket = [];    // cozy warm dusk/night illuminated windows

  // Heritage Hallstatt pastel lime-plaster wall colors
  const PLASTER_PALETTE = [
    '#f4ecdc', // warm cream
    '#ecd7a6', // soft butter-ochre
    '#e4b8a6', // dusty terracotta-rose
    '#d6e2d0', // soft sage-mint
    '#eed0b4', // warm apricot
    '#f3e5c0', // sunlit pale yellow
    '#efe0d6', // soft rose-ivory
    '#e9e4d8', // alpine warm limestone
  ];

  // Authentic Austrian Salzkammergut roof tones
  const ROOF_PALETTE = [
    '#6c5344', // weathered larch wood shingle
    '#5e483b', // dark alpine wood shingle
    '#5b626c', // dark alpine slate
    '#4f5761', // deep charcoal slate
    '#9c5944', // warm Austrian clay tile
    '#8c4e3c', // muted terracotta tile
  ];

  const FLOWER_PALETTE = ['#d94b46', '#e86f7c', '#e65850', '#f08290', '#cc3e42'];

  const tmpM4 = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);

  const addBox = (bucket, cx, cy, cz, sx, sy, sz, rotY = 0, color = null) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (rotY !== 0) g.rotateY(rotY);
    g.translate(cx, cy, cz);
    if (color) pushColoredGeo(bucket, g, color);
    else bucket.push(g);
  };

  const addCyl = (bucket, cx, cy, cz, rt, rb, h, segs = 10, color = null) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(cx, cy, cz);
    if (color) pushColoredGeo(bucket, g, color);
    else bucket.push(g);
  };

  // =========================================================================
  // 1. ALL 586 REAL OSM BUILDINGS (Hallstatt Alpine Mixed Construction)
  // =========================================================================
  const heroSkipRegex = /Evangelische Kirche|Pfarrkirche Maria|Beinhaus|Michaels Kapelle|Rudolfsturm|Schloss Grub/i;
  let builtCount = 0;
  let boathouseCount = 0;
  let balconyFlowerCount = 0;

  for (let i = 0; i < (gisData.buildings || []).length; i++) {
    const b = gisData.buildings[i];
    if (!b.outer || b.outer.length < 3) continue;
    builtCount++;
    if (b.name && heroSkipRegex.test(b.name)) continue;

    // Sample ground height across ALL footprint vertices so terraced chalets NEVER float!
    let minGY = Infinity, maxGY = -Infinity;
    for (const [vx, vz] of b.outer) {
      const gy = getGroundHeight(vx, vz);
      if (gy < minGY) minGY = gy;
      if (gy > maxGY) maxGY = gy;
    }
    const cGY = getGroundHeight(b.cx, b.cz);
    minGY = Math.min(minGY, cGY);
    maxGY = Math.max(maxGY, cGY);

    const slope = getGroundSlope(b.cx, b.cz);
    const obb = computeOBB(b.outer);
    const area = b.area || (obb.len * obb.wid);

    // Check if this footprint sits right along the Hallstätter See waterfront!
    const nearLake =
      b.cx > -42 && b.cx < 20 &&
      (
        (spatialMask.getFlags(b.cx + obb.wid * 0.65 + 1.8, b.cz) & 8) !== 0 ||
        (spatialMask.getFlags(b.cx + 2.4, b.cz) & 8) !== 0 ||
        (spatialMask.getFlags(b.cx, b.cz + 2.4) & 8) !== 0 ||
        (spatialMask.getFlags(b.cx, b.cz - 2.4) & 8) !== 0
      );

    // Detect authentic Waterfront Timber Boathouses (small sheds right on the lake edge)
    const isBoathouse = nearLake && area < 9.5 && (maxGY - LAKE_WATER_Y) < 2.2;

    // Deep foundation depth extending safely below steep terrain slope / lakebed!
    const foundationBottom = Math.min(minGY - (slope > 0.35 ? 6.5 : 3.8), LAKE_WATER_Y - 1.1);
    const mainBaseY = Math.max(LAKE_WATER_Y + 0.25, maxGY + 0.12);

    // Build exact OSM footprint prism helper
    const makeFootprintPrism = (bottomY, height) => {
      const shape = new THREE.Shape();
      shape.moveTo(b.outer[0][0], -b.outer[0][1]);
      for (let k = 1; k < b.outer.length; k++) shape.lineTo(b.outer[k][0], -b.outer[k][1]);
      shape.closePath();
      try {
        const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
        g.rotateX(-Math.PI / 2);
        g.translate(0, bottomY, 0);
        return g;
      } catch {
        const g = new THREE.BoxGeometry(obb.len, height, obb.wid);
        g.rotateY(-obb.angle);
        g.translate(obb.cx, bottomY + height * 0.5, obb.cz);
        return g;
      }
    };

    if (isBoathouse) {
      boathouseCount++;
      const wallH = 1.15 + rand() * 0.45;
      // Stone/piling wet base
      stoneBucket.push(makeFootprintPrism(foundationBottom, mainBaseY - foundationBottom + 0.22));
      // Dark-oiled timber boathouse body
      timberBucket.push(makeFootprintPrism(mainBaseY, wallH));

      // Steep wooden-shingle gable roof
      const roofH = Math.min(1.5, Math.max(0.75, Math.min(obb.len, obb.wid) * 0.44));
      const rGeo = createAlpineGableRoofGeo(obb.len, obb.wid, roofH, 0.26, 0.28, false);
      rGeo.rotateY(-obb.angle);
      rGeo.translate(obb.cx, mainBaseY + wallH, obb.cz);
      pushColoredGeo(roofBucket, rGeo, '#5c4435');

      // Projecting wooden jetty deck & pilings extending toward Hallstätter See (+X)!
      const deckX = obb.cx + obb.len * 0.48 + 0.85;
      const deckY = LAKE_WATER_Y + 0.26;
      addBox(timberBucket, deckX, deckY, obb.cz, 1.9, 0.14, Math.min(obb.wid, 2.2), 0);
      addCyl(timberBucket, deckX + 0.72, deckY - 0.55, obb.cz - 0.65, 0.08, 0.09, 1.2, 6);
      addCyl(timberBucket, deckX + 0.72, deckY - 0.55, obb.cz + 0.65, 0.08, 0.09, 1.2, 6);
      // Dark recessed boat door facing the lake
      addBox(windowBucket, obb.cx + Math.min(obb.len, obb.wid) * 0.46, mainBaseY + 0.45, obb.cz, 0.14, 0.78, 0.72, 0);
      continue;
    }

    // Standard Hallstatt Alpine Chalet / Historic Townhouse!
    const inHistoricCore = b.cx > -45 && b.cx < 10 && b.cz > -75 && b.cz < 40;
    const baseStoryH = b.h
      ? THREE.MathUtils.clamp(b.h * 1.15, 1.55, 4.4)
      : (inHistoricCore ? 2.1 + rand() * 1.65 : 1.7 + rand() * 1.25);

    const plasterColor = PLASTER_PALETTE[Math.floor(rand() * PLASTER_PALETTE.length)];
    const roofColor = ROOF_PALETTE[Math.floor(rand() * ROOF_PALETTE.length)];
    const hasTimberUpper = rand() < (inHistoricCore ? 0.84 : 0.72);
    const plasterH = hasTimberUpper ? baseStoryH * 0.62 : baseStoryH;
    const timberUpperH = hasTimberUpper ? baseStoryH * 0.40 : 0;

    // 1. Deep Stone/Masonry Foundation (anchored solidly into steep Alpine rock!)
    const stoneTopY = mainBaseY + 0.42;
    stoneBucket.push(makeFootprintPrism(foundationBottom, stoneTopY - foundationBottom));

    // 2. Pastel Lime-Plaster Lower/Main Wall Story
    const plasterGeo = makeFootprintPrism(stoneTopY - 0.04, plasterH + 0.06);
    pushColoredGeo(plasterBucket, plasterGeo, plasterColor);

    // 3. Dark-Oiled Larch/Spruce Timber Upper Story (authentic Salzkammergut mixed construction!)
    const eaveY = stoneTopY + plasterH + timberUpperH;
    if (hasTimberUpper) {
      const upperGeo = makeFootprintPrism(stoneTopY + plasterH - 0.04, timberUpperH + 0.08);
      timberBucket.push(upperGeo);
    }

    // 4. Steep Alpine Gable or Jerkinhead Roof with overhanging eaves!
    const spanShort = Math.min(obb.len, obb.wid);
    const spanLong = Math.max(obb.len, obb.wid);
    const roofH = THREE.MathUtils.clamp(spanShort * (0.44 + rand() * 0.16), 0.85, 2.85);
    const useJerkin = rand() < 0.34 && spanLong > 2.4;
    const rAngle = obb.len >= obb.wid ? -obb.angle : -(obb.angle + Math.PI * 0.5);
    const rGeo = createAlpineGableRoofGeo(spanLong, spanShort, roofH, 0.32, 0.36, useJerkin);
    rGeo.rotateY(rAngle);
    rGeo.translate(obb.cx, eaveY, obb.cz);
    pushColoredGeo(roofBucket, rGeo, roofColor);

    // 5. Crisp White Plaster Chimney Stack on the roof slope
    if (area > 3.2 && rand() < 0.72) {
      const chOffX = (rand() - 0.5) * spanLong * 0.38;
      const chOffZ = (rand() < 0.5 ? 1 : -1) * spanShort * 0.18;
      const cosR = Math.cos(-rAngle), sinR = Math.sin(-rAngle);
      const chX = obb.cx + chOffX * cosR - chOffZ * sinR;
      const chZ = obb.cz + chOffX * sinR + chOffZ * cosR;
      addBox(accentBucket, chX, eaveY + roofH * 0.72, chZ, 0.30, roofH * 0.58 + 0.35, 0.30, rAngle);
    }

    // 6. Projecting Wooden Balconies & Red/Coral Geranium Flower Boxes (especially facing lake!)
    const cosR = Math.cos(-rAngle), sinR = Math.sin(-rAngle);
    const addSideDetails = (sideSign) => {
      const nX = -sinR * sideSign;
      const nZ = cosR * sideSign;
      const wallOff = spanShort * 0.5 + 0.08;

      // Wooden balcony deck & parapet railing on upper story
      if (spanLong >= 2.0 && (nearLake || inHistoricCore || rand() < 0.45)) {
        const balcW = Math.min(spanLong * 0.78, 3.8);
        const balcD = 0.46;
        const bx = obb.cx + nX * (wallOff + balcD * 0.45);
        const bz = obb.cz + nZ * (wallOff + balcD * 0.45);
        const by = stoneTopY + plasterH - 0.06;
        addBox(timberBucket, bx, by, bz, balcW, 0.10, balcD, rAngle);
        // Wooden balustrade wall
        const rx = obb.cx + nX * (wallOff + balcD * 0.85);
        const rz = obb.cz + nZ * (wallOff + balcD * 0.85);
        addBox(timberBucket, rx, by + 0.24, rz, balcW, 0.36, 0.08, rAngle);

        // Vibrant red/coral geranium flower dots along lakeside & village balconies!
        if (nearLake || inHistoricCore || rand() < 0.60) {
          balconyFlowerCount++;
          const fCol = FLOWER_PALETTE[Math.floor(rand() * FLOWER_PALETTE.length)];
          const fx = obb.cx + nX * (wallOff + balcD * 0.96);
          const fz = obb.cz + nZ * (wallOff + balcD * 0.96);
          const dots = Math.max(2, Math.min(5, Math.floor(balcW * 1.4)));
          for (let d = 0; d < dots; d++) {
            const u = dots === 1 ? 0 : (d / (dots - 1) - 0.5) * (balcW - 0.34);
            const px = fx + cosR * u;
            const pz = fz + sinR * u;
            const gFl = new THREE.BoxGeometry(0.24, 0.16, 0.16);
            gFl.rotateY(rAngle);
            gFl.translate(px, by + 0.44, pz);
            pushColoredGeo(flowerBucket, gFl, fCol);
          }
        }
      }

      // Warm cozy illuminated alpine windows along the facade
      const winCols = Math.max(1, Math.min(4, Math.floor(spanLong / 1.15)));
      const winRows = baseStoryH > 2.45 ? 2 : 1;
      for (let r = 0; r < winRows; r++) {
        const wy = stoneTopY + 0.58 + r * 1.12;
        if (wy > eaveY - 0.36) continue;
        for (let c = 0; c < winCols; c++) {
          const u = winCols === 1 ? 0 : (c / (winCols - 1) - 0.5) * (spanLong - 0.85);
          const wx = obb.cx + cosR * u + nX * (wallOff + 0.02);
          const wz = obb.cz + sinR * u + nZ * (wallOff + 0.02);
          addBox(windowBucket, wx, wy, wz, 0.36, 0.48, 0.08, rAngle);
        }
      }
    };

    // Place balconies & windows on the east/lake-facing side and opposite side
    addSideDetails(1);
    if (spanShort >= 1.8) addSideDetails(-1);
  }

  // =========================================================================
  // 2. HERO LANDMARK 1: EVANGELISCHE PFARRKIRCHE (CHRISTUSKIRCHE — ICONIC SPIRE!)
  //    Exact surveyed location (-7.7, -16.7), Spire at (-8.39, -16.88)
  // =========================================================================
  {
    const ck = anchors.christuskirche;
    const baseY = Math.max(LAKE_WATER_Y + 0.25, getGroundHeight(ck.x, ck.z));
    const rot = -0.32; // Aligned along the historic shoreline & Marktplatz
    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    const localToWorld = (lx, lz) => [ck.x + lx * cosR - lz * sinR, ck.z + lx * sinR + lz * cosR];

    // Heavy stone waterfront plinth anchored deep into lakebed
    const plinthH = baseY - (LAKE_WATER_Y - 1.5) + 0.45;
    addBox(stoneBucket, ck.x, LAKE_WATER_Y - 1.5 + plinthH * 0.5, ck.z, 3.6, plinthH, 6.0, -rot);

    // Pale Ashlar-Limestone Neo-Gothic Nave
    const naveY = baseY + 0.45;
    const naveH = 3.55;
    addBox(plasterBucket, ck.x, naveY + naveH * 0.5, ck.z, 2.75, naveH, 4.9, -rot, '#efeae0');

    // Side Gothic Buttresses along East & West walls
    for (const side of [-1, 1]) {
      for (const lz of [-1.6, -0.5, 0.6, 1.7]) {
        const [bx, bz] = localToWorld(side * 1.44, lz);
        addBox(plasterBucket, bx, naveY + naveH * 0.44, bz, 0.28, naveH * 0.88, 0.26, -rot, '#e5dfd3');
      }
    }

    // Pointed Gothic Lancet Windows (warm amber stained glass at dusk/night!)
    for (const side of [-1, 1]) {
      for (const lz of [-1.05, 0.05, 1.15]) {
        const [wx, wz] = localToWorld(side * 1.40, lz);
        addBox(windowBucket, wx, naveY + 1.85, wz, 0.12, 1.65, 0.44, -rot);
      }
    }

    // Steep Dark-Slate Neo-Gothic Nave Gable Roof
    const naveRoof = createAlpineGableRoofGeo(5.1, 2.95, 2.15, 0.22, 0.24, false);
    naveRoof.rotateY(-rot + Math.PI * 0.5);
    naveRoof.translate(ck.x, naveY + naveH, ck.z);
    slateBucket.push(naveRoof);

    // SOARING SLENDER BELL TOWER & ICONIC NEEDLE SPIRE at exact spire survey coords!
    const tx = ck.spireX;
    const tz = ck.spireZ - 0.55; // Slight north-west offset matching real Christuskirche facade tower
    const towerBaseH = 6.9;
    addBox(plasterBucket, tx, naveY + towerBaseH * 0.5, tz, 1.65, towerBaseH, 1.65, -rot, '#f2ede3');
    // Stone tower corner quoins / cornice band
    addBox(stoneBucket, tx, naveY + towerBaseH - 0.2, tz, 1.82, 0.26, 1.82, -rot);
    // Warm belfry arched windows & clock faces
    for (const [ox, oz, sx, sz] of [[0.85, 0, 0.1, 0.42], [-0.85, 0, 0.1, 0.42], [0, 0.85, 0.42, 0.1], [0, -0.85, 0.42, 0.1]]) {
      const [wx, wz] = [tx + ox * cosR - oz * sinR, tz + ox * sinR + oz * cosR];
      addBox(windowBucket, wx, naveY + towerBaseH - 1.15, wz, sx, 1.05, sz, -rot);
    }
    // Four tiny Neo-Gothic corner gablets at spire base
    const spireBaseY = naveY + towerBaseH;
    const spireCone = new THREE.ConeGeometry(0.96, 6.8, 8);
    spireCone.translate(tx, spireBaseY + 3.4, tz);
    slateBucket.push(spireCone);
    // Secondary slender needle pinnacle + golden cross finial!
    addCyl(accentBucket, tx, spireBaseY + 7.1, tz, 0.05, 0.07, 1.05, 6);
    addBox(accentBucket, tx, spireBaseY + 7.35, tz, 0.46, 0.08, 0.08, -rot);

    // Waterfront Ferry Pier & White Waiting Pavilion right beside Christuskirche
    const fp = anchors.ferryPier;
    const deckY = LAKE_WATER_Y + 0.30;
    addBox(timberBucket, fp.x + 1.4, deckY, fp.z, 3.8, 0.18, 2.2, 0.12);
    for (const px of [fp.x + 0.2, fp.x + 1.8, fp.x + 3.0]) {
      for (const pz of [fp.z - 0.85, fp.z + 0.85]) {
        addCyl(timberBucket, px, deckY - 0.65, pz, 0.10, 0.12, 1.4, 6);
      }
    }
    addBox(plasterBucket, fp.x + 0.8, deckY + 0.65, fp.z, 1.3, 1.1, 1.3, 0.12, '#f5f0e6');
    const pierRoof = createAlpineGableRoofGeo(1.5, 1.5, 0.62, 0.18, 0.18, false);
    pierRoof.rotateY(0.12);
    pierRoof.translate(fp.x + 0.8, deckY + 1.2, fp.z);
    pushColoredGeo(roofBucket, pierRoof, '#55606b');
  }

  // =========================================================================
  // 3. HERO LANDMARK 2: PFARRKIRCHE MARIÄ HIMMELFAHRT & BEINHAUS (ON ROCK TERRACE!)
  // =========================================================================
  {
    const pf = anchors.pfarrkirche;
    const bh = anchors.beinhaus;
    const pfY = getGroundHeight(pf.x, pf.z);
    const terraceH = pfY - (LAKE_WATER_Y - 1.0) + 0.65;
    // Dramatic medieval stone retaining wall terrace anchoring the church to the rock cliff
    addBox(stoneBucket, pf.x + 0.6, pfY - terraceH * 0.5 + 0.35, pf.z - 0.6, 5.8, terraceH, 7.6, 0.14);

    const floorY = pfY + 0.38;
    // Main Catholic Parish Church Nave (creamy alpine plaster + steep shingled roof)
    addBox(plasterBucket, pf.x, floorY + 1.65, pf.z, 3.3, 3.3, 5.4, 0.14, '#f3ebd8');
    const pfRoof = createAlpineGableRoofGeo(5.6, 3.55, 2.1, 0.28, 0.30, true);
    pfRoof.rotateY(0.14 + Math.PI * 0.5);
    pfRoof.translate(pf.x, floorY + 3.3, pf.z);
    pushColoredGeo(roofBucket, pfRoof, '#684e3d');

    // Sturdy medieval Romanesque-Gothic Bell Tower (west side of terrace)
    addBox(plasterBucket, pf.x - 1.55, floorY + 2.85, pf.z - 0.4, 1.75, 5.7, 1.75, 0.14, '#ece3cf');
    const tCap = new THREE.ConeGeometry(1.38, 2.6, 4);
    tCap.rotateY(Math.PI * 0.25 + 0.14);
    tCap.translate(pf.x - 1.55, floorY + 5.7 + 1.3, pf.z - 0.4);
    pushColoredGeo(roofBucket, tCap, '#5a4335');
    addBox(windowBucket, pf.x + 1.68, floorY + 1.7, pf.z - 1.1, 0.12, 1.3, 0.45, 0.14);
    addBox(windowBucket, pf.x + 1.68, floorY + 1.7, pf.z + 0.4, 0.12, 1.3, 0.45, 0.14);
    addBox(windowBucket, pf.x + 1.68, floorY + 1.7, pf.z + 1.6, 0.12, 1.3, 0.45, 0.14);

    // Adjacent St. Michaels Kapelle / Beinhaus (Bone House!)
    const bhY = getGroundHeight(bh.x, bh.z);
    addBox(stoneBucket, bh.x, bhY - 1.8, bh.z, 2.6, 4.2, 2.8, 0.14);
    addBox(plasterBucket, bh.x, bhY + 1.1, bh.z, 2.2, 2.0, 2.5, 0.14, '#efe4ce');
    const bhRoof = createAlpineGableRoofGeo(2.7, 2.4, 1.25, 0.22, 0.24, false);
    bhRoof.rotateY(0.14);
    bhRoof.translate(bh.x, bhY + 2.1, bh.z);
    pushColoredGeo(roofBucket, bhRoof, '#6e5240');
  }

  // =========================================================================
  // 4. HERO LANDMARK 3: MARKTPLATZ & HOLY TRINITY BAROQUE COLUMN (DREIFALTIGKEITSSÄULE)
  // =========================================================================
  {
    const mp = anchors.marktplatz;
    const mpY = Math.max(LAKE_WATER_Y + 0.35, getGroundHeight(mp.x, mp.z));
    // Stepped octagonal Baroque fountain basin
    addCyl(stoneBucket, mp.x, mpY + 0.18, mp.z, 1.35, 1.48, 0.36, 8);
    addCyl(stoneBucket, mp.x, mpY + 0.44, mp.z, 1.05, 1.12, 0.34, 8);
    // Ornate Holy Trinity Column shaft + gilded Baroque capital & sunburst finial
    addCyl(accentBucket, mp.x, mpY + 1.35, mp.z, 0.22, 0.30, 1.65, 8);
    addCyl(accentBucket, mp.x, mpY + 2.28, mp.z, 0.34, 0.20, 0.26, 8);
    const colTop = new THREE.OctahedronGeometry(0.24, 0);
    colTop.translate(mp.x, mpY + 2.58, mp.z);
    accentBucket.push(colTop);

    // Colorful Marktplatz flower planters around the square
    for (const [ox, oz] of [[-2.4, -1.8], [2.2, -1.6], [-2.1, 2.0], [2.1, 1.9]]) {
      const py = getGroundHeight(mp.x + ox, mp.z + oz);
      addBox(timberBucket, mp.x + ox, py + 0.22, mp.z + oz, 0.72, 0.32, 0.42, 0.2);
      const fg = new THREE.BoxGeometry(0.64, 0.20, 0.34);
      fg.rotateY(0.2);
      fg.translate(mp.x + ox, py + 0.46, mp.z + oz);
      pushColoredGeo(flowerBucket, fg, '#e65850');
    }
  }

  // =========================================================================
  // 5. HERO LANDMARK 4: WELTERBE-BLICK SKYWALK & RUDOLFSTURM (HIGH ABOVE HALLSTATT!)
  // =========================================================================
  {
    const sw = anchors.welterbeblick;
    const rt = anchors.rudolfsturm;
    const swY = getGroundHeight(sw.x, sw.z);
    const rtY = getGroundHeight(rt.x, rt.z);

    // Triangular cantilevered steel-and-glass Skywalk jutting dramatically East (+X) over the abyss!
    const deckShape = new THREE.Shape();
    deckShape.moveTo(-2.5, -2.8);
    deckShape.lineTo(10.5, 0.0); // dramatic pointed tip overlooking Hallstatt village & lake!
    deckShape.lineTo(-2.5, 2.8);
    deckShape.closePath();
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.42, bevelEnabled: false });
    deckGeo.rotateX(-Math.PI / 2);
    deckGeo.translate(sw.x, swY + 1.4, sw.z);
    slateBucket.push(deckGeo);

    // Crisp translucent glass balustrade rail around the triangular viewing deck
    const railShape = new THREE.Shape();
    railShape.moveTo(-2.4, -2.7);
    railShape.lineTo(10.35, 0.0);
    railShape.lineTo(-2.4, 2.7);
    railShape.lineTo(-2.4, 2.48);
    railShape.lineTo(9.6, 0.0);
    railShape.lineTo(-2.4, -2.48);
    railShape.closePath();
    const railGeo = new THREE.ExtrudeGeometry(railShape, { depth: 0.65, bevelEnabled: false });
    railGeo.rotateX(-Math.PI / 2);
    railGeo.translate(sw.x, swY + 1.82, sw.z);
    glassBucket.push(railGeo);

    // Diagonal steel support truss struts anchoring the Skywalk into the Dachstein limestone cliff
    const strut = new THREE.BoxGeometry(7.8, 0.34, 0.36);
    strut.rotateZ(0.58);
    strut.translate(sw.x + 2.2, swY - 0.85, sw.z - 0.75);
    slateBucket.push(strut);
    const strut2 = strut.clone();
    strut2.translate(0, 0, 1.5);
    slateBucket.push(strut2);
    // Concrete anchor abutment at cliff rim
    addBox(stoneBucket, sw.x - 1.8, swY - 1.8, sw.z, 3.8, 6.8, 6.2, 0);

    // Historic Rudolfsturm Medieval Defense Tower right behind Skywalk!
    addBox(stoneBucket, rt.x, rtY - 2.6, rt.z, 4.4, 6.4, 4.4, 0.42);
    addBox(plasterBucket, rt.x, rtY + 2.2, rt.z, 3.6, 4.0, 3.8, 0.42, '#efe5d0');
    const rtRoof = createAlpineGableRoofGeo(4.2, 4.0, 2.35, 0.32, 0.32, true);
    rtRoof.rotateY(0.42);
    rtRoof.translate(rt.x, rtY + 4.2, rt.z);
    pushColoredGeo(roofBucket, rtRoof, '#98503c');
    // Glowing panoramic restaurant windows facing Hallstatt
    addBox(windowBucket, rt.x + 1.72, rtY + 2.6, rt.z + 0.5, 0.14, 0.85, 1.8, 0.42);
    addBox(windowBucket, rt.x + 1.72, rtY + 1.3, rt.z + 0.5, 0.14, 0.72, 1.4, 0.42);
  }

  // =========================================================================
  // 6. HERO LANDMARK 5: SALZBERGBAHN FUNICULAR TRACK & ANIMATED ALPINE CABIN!
  // =========================================================================
  const funicularStart = new THREE.Vector3(anchors.salzbergbahn.x, getGroundHeight(anchors.salzbergbahn.x, anchors.salzbergbahn.z) + 0.75, anchors.salzbergbahn.z);
  const funicularEnd = new THREE.Vector3(anchors.rudolfsturm.x + 3.2, getGroundHeight(anchors.rudolfsturm.x + 3.2, anchors.rudolfsturm.z + 2.4) + 0.75, anchors.rudolfsturm.z + 2.4);
  const funicularPts = [];
  const fSegs = 28;
  for (let s = 0; s <= fSegs; s++) {
    const t = s / fSegs;
    const fx = THREE.MathUtils.lerp(funicularStart.x, funicularEnd.x, t);
    const fz = THREE.MathUtils.lerp(funicularStart.z, funicularEnd.z, t);
    const fy = getGroundHeight(fx, fz) + 0.72;
    funicularPts.push(new THREE.Vector3(fx, fy, fz));
  }
  const funicularCurve = new THREE.CatmullRomCurve3(funicularPts);

  // Build funicular steel rails, cross-ties & concrete viaduct piers
  for (let s = 0; s < fSegs; s++) {
    const p0 = funicularPts[s], p1 = funicularPts[s + 1];
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const dir = p1.clone().sub(p0);
    const segLen = dir.length();
    const lookM = new THREE.Matrix4().lookAt(p0, p1, yAxis);
    const q = new THREE.Quaternion().setFromRotationMatrix(lookM);

    // Twin steel rails
    for (const side of [-0.36, 0.36]) {
      const rBox = new THREE.BoxGeometry(0.10, 0.14, segLen + 0.08);
      rBox.translate(side, 0, 0);
      rBox.applyQuaternion(q);
      rBox.translate(mid.x, mid.y, mid.z);
      slateBucket.push(rBox);
    }
    // Viaduct pier every 2 segments
    if (s % 2 === 0) {
      addBox(stoneBucket, p0.x, p0.y - 1.9, p0.z, 0.95, 3.6, 0.95, 0);
    }
  }

  // Animated bright-red & cream Salzbergbahn Funicular Cabin
  const funicularCabin = new THREE.Group();
  funicularCabin.name = 'SalzbergbahnFunicularCabin';
  const cabinRedMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#d4423b', roughness: 0.52, metalness: 0.08 }));
  const cabinCreamMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#f7f2e8', roughness: 0.62, metalness: 0.04 }));
  const cabinGlassMat = applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#2b3e52', emissive: '#ffcf7d', emissiveIntensity: 0.25, roughness: 0.25 }));
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 2.35), cabinRedMat);
  cabBody.position.y = 0.75;
  cabBody.castShadow = true;
  const cabTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.58, 2.28), cabinCreamMat);
  cabTop.position.y = 1.48;
  cabTop.castShadow = true;
  const cabWin = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.42, 1.92), cabinGlassMat);
  cabWin.position.y = 1.46;
  funicularCabin.add(cabBody, cabTop, cabWin);
  group.add(funicularCabin);

  // =========================================================================
  // 7. HERO LANDMARK 6: BADEINSEL HALLSTATT (LAKE BATHING ISLAND & TIMBER BRIDGE!)
  // =========================================================================
  {
    const bi = anchors.badeinsel;
    const bridgeDeckY = LAKE_WATER_Y + 0.65;
    // Wooden footbridge spanning from Lahn shoreline (-1.2, 145.0) onto Badeinsel (4.5, 145.5)
    for (let s = 0; s < 6; s++) {
      const t = (s + 0.5) / 6;
      const bx = THREE.MathUtils.lerp(-1.2, 4.4, t);
      const bz = THREE.MathUtils.lerp(145.0, 145.6, t);
      const arch = Math.sin(t * Math.PI) * 0.38;
      addBox(timberBucket, bx, bridgeDeckY + arch, bz, 1.08, 0.16, 1.35, -0.10);
      addBox(timberBucket, bx, bridgeDeckY + arch + 0.34, bz - 0.62, 1.05, 0.08, 0.08, -0.10);
      addBox(timberBucket, bx, bridgeDeckY + arch + 0.34, bz + 0.62, 1.05, 0.08, 0.08, -0.10);
      if (s === 1 || s === 4) {
        addCyl(timberBucket, bx, bridgeDeckY - 0.65, bz - 0.52, 0.09, 0.10, 1.5, 6);
        addCyl(timberBucket, bx, bridgeDeckY - 0.65, bz + 0.52, 0.09, 0.10, 1.5, 6);
      }
    }
    // Cozy lakeside timber sun-deck & wooden bathing pavilion on Badeinsel
    const biY = Math.max(LAKE_WATER_Y + 0.45, getGroundHeight(bi.x, bi.z));
    addBox(timberBucket, bi.x + 1.2, LAKE_WATER_Y + 0.32, bi.z - 2.0, 2.4, 0.16, 3.2, 0.15);
    addBox(timberBucket, bi.x - 0.6, biY + 0.55, bi.z - 1.5, 1.65, 1.15, 1.85, 0.15);
    const biRoof = createAlpineGableRoofGeo(2.0, 1.85, 0.78, 0.22, 0.22, false);
    biRoof.rotateY(0.15);
    biRoof.translate(bi.x - 0.6, biY + 1.15, bi.z - 1.5);
    pushColoredGeo(roofBucket, biRoof, '#6c5344');
  }

  // =========================================================================
  // 8. HERO LANDMARK 7: SCHLOSS GRUB (EASTERN SHORE ROMANTIC LAKESIDE CASTLE!)
  // =========================================================================
  {
    const sg = anchors.schlossGrub;
    const sgY = getGroundHeight(sg.x, sg.z);
    addBox(stoneBucket, sg.x, sgY - 1.6, sg.z, 5.2, 4.4, 4.4, 0.35);
    addBox(plasterBucket, sg.x, sgY + 1.9, sg.z, 4.5, 3.2, 3.6, 0.35, '#f6eedc');
    const sgRoof = createAlpineGableRoofGeo(4.8, 3.8, 1.85, 0.28, 0.28, true);
    sgRoof.rotateY(0.35);
    sgRoof.translate(sg.x, sgY + 3.5, sg.z);
    pushColoredGeo(roofBucket, sgRoof, '#98503c');
    // Romantic cylindrical lakeside corner turret
    addCyl(plasterBucket, sg.x - 2.1, sgY + 2.4, sg.z - 1.4, 0.92, 0.96, 4.4, 10, '#f3e9d6');
    const tSpire = new THREE.ConeGeometry(1.12, 2.35, 10);
    tSpire.translate(sg.x - 2.1, sgY + 4.6 + 1.15, sg.z - 1.4);
    slateBucket.push(tSpire);
    addBox(windowBucket, sg.x - 2.1, sgY + 2.1, sg.z + 0.5, 0.12, 0.72, 2.2, 0.35);
  }

  // =========================================================================
  // MERGE STATIC BUCKETS INTO LOW-DRAW-CALL MATERIALS (~10 STATIC MESHES!)
  // =========================================================================
  const nightGlowUniform = { value: 0.0 };
  const duskTintUniform = { value: new THREE.Color('#ffcf86') };

  const plasterMat = applySnowCoating(
    applyArchGroundAOShader(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0.0 }),
      { baseY: LAKE_WATER_Y, heightSpan: 2.2, cacheKey: 'hallstatt-plaster-ao-v1' }
    ),
    { pattern: 'roof', coverage: 0.35, threshold: 0.65 }
  );

  const stoneMat = applySnowCoating(
    applyArchGroundAOShader(
      new THREE.MeshStandardMaterial({ color: '#9c978d', roughness: 0.94, metalness: 0.0 }),
      { baseY: LAKE_WATER_Y, heightSpan: 2.5, cacheKey: 'hallstatt-stone-ao-v1' }
    ),
    { pattern: 'roof', coverage: 0.65, threshold: 0.52 }
  );

  const timberMat = applySnowCoating(
    applyArchGroundAOShader(
      new THREE.MeshStandardMaterial({ color: '#6b4933', roughness: 0.91, metalness: 0.0 }),
      { baseY: LAKE_WATER_Y, heightSpan: 2.0, cacheKey: 'hallstatt-timber-ao-v1' }
    ),
    { pattern: 'roof', coverage: 0.55, threshold: 0.55 }
  );

  const roofMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02, flatShading: true }),
    { pattern: 'roof', coverage: 0.94, threshold: 0.34 }
  );

  const slateMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#47525f', roughness: 0.78, metalness: 0.08, flatShading: true }),
    { pattern: 'roof', coverage: 0.88, threshold: 0.32 }
  );

  const flowerMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0 })
  );

  const accentMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#f5efe2', roughness: 0.84, metalness: 0.05 }),
    { pattern: 'roof', coverage: 0.65, threshold: 0.50 }
  );

  const glassMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#cde5f2', roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.68 })
  );

  const windowMat = applyBoundaryFade(
    createAiryNightWindowMaterial(nightGlowUniform, duskTintUniform, 'hallstatt-windows-v1')
  );

  let drawCalls = 0;
  const mountBucket = (bucket, mat, cast = true, receive = true) => {
    const merged = normalizeAndMerge(bucket);
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
    drawCalls++;
    return mesh;
  };

  // Merge colored buckets safely preserving vertex colors
  const mountColoredBucket = (bucket, mat, cast = true, receive = true) => {
    if (!bucket.length) return null;
    const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
    for (const g of bucket) g.dispose();
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
    drawCalls++;
    return mesh;
  };

  mountColoredBucket(plasterBucket, plasterMat, true, true);
  mountBucket(stoneBucket, stoneMat, true, true);
  mountBucket(timberBucket, timberMat, true, true);
  mountColoredBucket(roofBucket, roofMat, true, true);
  mountBucket(slateBucket, slateMat, true, true);
  mountColoredBucket(flowerBucket, flowerMat, false, true);
  mountBucket(accentBucket, accentMat, true, true);
  mountBucket(glassBucket, glassMat, false, false);
  mountBucket(windowBucket, windowMat, false, false);

  scene.add(group);

  let funicularClock = 0;
  const fPos = new THREE.Vector3();
  const fNext = new THREE.Vector3();

  return {
    group,
    stats: {
      buildings: builtCount,
      boathouses: boathouseCount,
      flowerBalconies: balconyFlowerCount,
      drawCalls,
    },
    update(dt, state) {
      // Smooth warm cabin & village window illumination at dusk/night!
      const n = state.nightFactor;
      const glow = THREE.MathUtils.smoothstep(n, 0.18, 0.82);
      nightGlowUniform.value = glow;
      cabinGlassMat.emissiveIntensity = 0.20 + glow * 1.45;

      // Adapt maquette / style material tints cleanly
      const maquette = Number(state.fromStyleKey === 'maquette') * (1 - state.styleT)
        + Number(state.toStyleKey === 'maquette') * state.styleT;
      stoneMat.color.copy(state.stoneTint);
      timberMat.color.copy(state.timberTint);
      slateMat.color.copy(state.slateTint);
      plasterMat.color.set('#ffffff').lerp(state.plasterTint, maquette * 0.72);
      roofMat.color.set('#ffffff').lerp(state.roofTint, maquette * 0.72);

      // Animate Salzbergbahn Funicular Cabin climbing smoothly up & down Salzberg!
      funicularClock += dt * 0.055;
      const ping = 0.5 - 0.5 * Math.cos(funicularClock * Math.PI * 2);
      const t = 0.06 + ping * 0.88;
      funicularCurve.getPoint(t, fPos);
      funicularCurve.getPoint(Math.min(1, t + 0.015), fNext);
      funicularCabin.position.copy(fPos);
      funicularCabin.lookAt(fNext.x, fPos.y, fNext.z);
    },
  };
}
