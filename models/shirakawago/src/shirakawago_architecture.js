import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, getGroundSlope, isNearWaterOrStream } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { normalizeAndMerge } from './building_templates.js';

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

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

function polyHitsPoint(list, px, pz, pad = 0) {
  for (const item of list || []) {
    const outer = item.outer;
    if (!outer || outer.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    if (px < x0 - pad || px > x1 + pad || pz < z0 - pad || pz > z1 + pad) continue;
    if (pointInRing(px, pz, outer)) return true;
    if (pad > 0) {
      for (const [ox, oz] of [[-pad, 0], [pad, 0], [0, -pad], [0, pad]]) {
        if (pointInRing(px + ox, pz + oz, outer)) return true;
      }
    }
  }
  return false;
}

/**
 * Resolve exact surveyed GIS anchors for Shirakawa-go Ogimachi Village hero landmarks.
 */
export function resolveShirakawagoAnchors(gisData) {
  const findLm = (keyword, fallback) => {
    const hit = (gisData.landmarks || []).find((l) => l.name && l.name.includes(keyword));
    return hit ? { x: hit.x, z: hit.z } : fallback;
  };

  const wada = { x: 23.2, z: -30.5 };
  const kanda = findLm('神田家', { x: 27.86, z: 12.12 });
  const nagase = findLm('長瀬家', { x: 26.98, z: 15.02 });
  // Offset Nagase slightly south so Kanda & Nagase sit side-by-side cleanly without roof collision
  const nagasePlaced = { x: nagase.x - 1.2, z: nagase.z + 4.4 };
  const myozenjiHall = findLm('明善寺本堂', { x: 9.97, z: 45.61 });
  const myozenjiGate = { x: 9.8, z: 39.2 };
  const myozenjiKuri = { x: 15.2, z: 41.2 };
  const deaiEast = { x: -17.8, z: 32.45 };
  const deaiWest = { x: -36.55, z: 33.1 };
  const deaiMid = { x: (deaiEast.x + deaiWest.x) * 0.5, z: (deaiEast.z + deaiWest.z) * 0.5 };
  const shiroyama = findLm('荻町城跡展望台', { x: 35.36, z: -86.14 });
  const tenshukaku = findLm('天守閣展望台', { x: 41.83, z: -85.92 });
  const villageCore = findLm('白川乡', { x: 18.43, z: 17.67 });
  const otaSakura = findLm('おおたザクラ', { x: -1.66, z: 19.07 });
  const hachiman = findLm('白川八幡神社', { x: -2.78, z: 52.86 });
  const onsen = findLm('白川郷の湯', { x: 10.6, z: -52.3 });
  const touristInfo = findLm('白川郷観光案内所', { x: -43.32, z: 33.29 });

  const clearZones = [
    { x: wada.x, z: wada.z, r: 8.2 },
    { x: kanda.x, z: kanda.z, r: 4.8 },
    { x: nagasePlaced.x, z: nagasePlaced.z, r: 4.8 },
    { x: myozenjiHall.x, z: myozenjiHall.z, r: 5.5 },
    { x: myozenjiGate.x, z: myozenjiGate.z, r: 3.4 },
    { x: myozenjiKuri.x, z: myozenjiKuri.z, r: 4.8 },
    { x: deaiMid.x, z: deaiMid.z, r: 10.5 },
    { x: deaiEast.x, z: deaiEast.z, r: 4.2 },
    { x: deaiWest.x, z: deaiWest.z, r: 4.2 },
    { x: shiroyama.x, z: shiroyama.z, r: 6.5 },
    { x: tenshukaku.x, z: tenshukaku.z, r: 4.8 },
    { x: hachiman.x, z: hachiman.z, r: 5.2 },
  ];

  return {
    wada,
    kanda,
    nagase: nagasePlaced,
    myozenjiHall,
    myozenjiGate,
    myozenjiKuri,
    deaiEast,
    deaiWest,
    deaiMid,
    shiroyama,
    tenshukaku,
    villageCore,
    otaSakura,
    hachiman,
    onsen,
    touristInfo,
    clearZones,
  };
}

/**
 * Real OSM data has 239 buildings north of z=0 and only 4 south of z=0, despite 18 roads & 28 sidewalks
 * in southern Ogimachi! Synthesize ~60 authentic North-South Gassho-zukuri farmhouses strictly along the
 * surveyed southern village lanes and push them into `gisData.buildings` BEFORE `buildBuildingContactAO` runs!
 */
export function populateSouthernOgimachiHouses(gisData, anchors) {
  const existingSouth = (gisData.buildings || []).filter((b) => (b.cz ?? 0) >= 0).length;
  if (existingSouth >= 60) return 0;

  const rand = mulberry32(19951209);
  const placed = [];

  // Push hero footprints first for spacing checks
  const avoidCenters = [
    { x: anchors.wada.x, z: anchors.wada.z, r: 8.0 },
    { x: anchors.kanda.x, z: anchors.kanda.z, r: 5.4 },
    { x: anchors.nagase.x, z: anchors.nagase.z, r: 5.4 },
    { x: anchors.myozenjiHall.x, z: anchors.myozenjiHall.z, r: 6.2 },
    { x: anchors.myozenjiGate.x, z: anchors.myozenjiGate.z, r: 4.2 },
    { x: anchors.myozenjiKuri.x, z: anchors.myozenjiKuri.z, r: 5.2 },
    { x: anchors.deaiEast.x, z: anchors.deaiEast.z, r: 5.0 },
    { x: anchors.deaiWest.x, z: anchors.deaiWest.z, r: 5.0 },
    { x: anchors.hachiman.x, z: anchors.hachiman.z, r: 5.8 },
    { x: anchors.otaSakura.x, z: anchors.otaSakura.z, r: 3.4 },
  ];

  for (const b of gisData.buildings || []) {
    avoidCenters.push({ x: b.cx, z: b.cz, r: Math.max(2.6, Math.sqrt(b.area || 4) * 0.85) });
  }

  const canPlaceHouse = (cx, cz, hw, hl) => {
    if (cx < -20 || cx > 56 || cz < -1 || cz > 94) return false;
    const h = getGroundHeight(cx, cz);
    if (h > 12.2) return false;
    if (getGroundSlope(cx, cz) > 0.20) return false;

    const minR = Math.hypot(hw, hl) + 0.68;
    for (const a of avoidCenters) {
      if (Math.hypot(cx - a.x, cz - a.z) < a.r + minR * 0.48) return false;
    }

    // Check corners & center against waters, roads, sidewalks
    const samples = [
      [cx, cz],
      [cx - hw, cz - hl], [cx + hw, cz - hl],
      [cx + hw, cz + hl], [cx - hw, cz + hl],
      [cx, cz - hl], [cx, cz + hl],
    ];
    for (const [sx, sz] of samples) {
      if (isNearWaterOrStream(sx, sz, 1.85)) return false;
      if (polyHitsPoint(gisData.waters, sx, sz, 1.25)) return false;
      if (polyHitsPoint(gisData.roads, sx, sz, 0.42)) return false;
      if (polyHitsPoint(gisData.sidewalks, sx, sz, 0.25)) return false;
    }
    return true;
  };

  // Sample candidate lots strictly along the surveyed southern Ogimachi roads & lanes!
  const candidates = [];
  for (const r of gisData.roads || []) {
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      if (Math.max(az, bz) < -2 || Math.min(az, bz) > 94) continue;
      if (Math.max(ax, bx) < -20 || Math.min(ax, bx) > 56) continue;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.6) continue;
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      const steps = Math.max(1, Math.floor(len / 3.8));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const mx = ax + (bx - ax) * t;
        const mz = az + (bz - az) * t;
        for (const side of [-1, 1]) {
          for (const dist of [2.6, 5.2, 8.0, 11.0]) {
            candidates.push([
              mx + nx * side * (dist + (rand() - 0.5) * 1.0),
              mz + nz * side * (dist + (rand() - 0.5) * 1.0),
            ]);
          }
        }
      }
    }
  }

  // Also add structured village-heart clusters around Kanda, Nagase, Shirakawa-go main street & Myozenji
  for (let z = 1; z <= 86; z += 4.5) {
    for (let x = -16; x <= 50; x += 4.4) {
      candidates.push([x + (rand() - 0.5) * 2.0, z + (rand() - 0.5) * 2.0]);
    }
  }

  // Shuffle deterministically
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = candidates[i]; candidates[i] = candidates[j]; candidates[j] = tmp;
  }

  const TARGET_SYNTH = 60;
  for (const [cx, cz] of candidates) {
    if (placed.length >= TARGET_SYNTH) break;
    const isGrand = rand() < 0.22;
    const isSmall = !isGrand && rand() < 0.30;
    const width = isGrand ? 2.35 + rand() * 0.65 : isSmall ? 1.30 + rand() * 0.38 : 1.78 + rand() * 0.55;
    const length = isGrand ? 3.7 + rand() * 0.95 : isSmall ? 1.9 + rand() * 0.50 : 2.75 + rand() * 0.85;
    const hw = width * 0.5;
    const hl = length * 0.5;
    if (!canPlaceHouse(cx, cz, hw, hl)) continue;

    // Slight organic N-S alignment (+-9 deg) matching real Ogimachi wind/sun alignment
    const yaw = (rand() - 0.5) * 0.26;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const corners = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([lx, lz]) => [
      Number((cx + lx * ca - lz * sa).toFixed(2)),
      Number((cz + lx * sa + lz * ca).toFixed(2)),
    ]);
    corners.push(corners[0]);

    const synthBldg = {
      cx: Number(cx.toFixed(2)),
      cz: Number(cz.toFixed(2)),
      area: Number((width * length).toFixed(2)),
      h: isGrand ? 3.1 : isSmall ? 1.8 : 2.5,
      hSource: 'synthesized-gassho',
      levels: isGrand ? 3 : isSmall ? 1 : 2,
      bType: 'gassho',
      name: '',
      outer: corners,
      holes: [],
      _width: width,
      _length: length,
      _yaw: yaw,
      _synthetic: true,
    };
    gisData.buildings.push(synthBldg);
    placed.push(synthBldg);
    avoidCenters.push({ x: cx, z: cz, r: Math.hypot(hw, hl) + 0.65 });
  }

  // Also stamp hero footprints into gisData.buildings so buildBuildingContactAO grounds every hero landmark!
  const stampHeroFootprint = (cx, cz, w, l, name) => {
    const hw = w * 0.5, hl = l * 0.5;
    gisData.buildings.push({
      cx, cz, area: w * l, h: 4.5, name,
      outer: [[cx - hw, cz - hl], [cx + hw, cz - hl], [cx + hw, cz + hl], [cx - hw, cz + hl], [cx - hw, cz - hl]],
      holes: [],
      _isHeroAnchor: true,
    });
  };
  stampHeroFootprint(anchors.wada.x, anchors.wada.z, 5.0, 7.6, '和田家住宅');
  stampHeroFootprint(anchors.kanda.x, anchors.kanda.z, 3.6, 5.4, '神田家');
  stampHeroFootprint(anchors.nagase.x, anchors.nagase.z, 3.6, 5.4, '長瀬家');
  stampHeroFootprint(anchors.myozenjiHall.x, anchors.myozenjiHall.z, 5.0, 6.2, '明善寺本堂');
  stampHeroFootprint(anchors.myozenjiGate.x, anchors.myozenjiGate.z, 2.8, 2.6, '明善寺鐘楼門');
  stampHeroFootprint(anchors.myozenjiKuri.x, anchors.myozenjiKuri.z, 3.5, 5.2, '明善寺庫裡');
  stampHeroFootprint(anchors.hachiman.x, anchors.hachiman.z, 3.0, 3.8, '白川八幡神社');

  return placed.length;
}

// ============================================================================
// GEOMETRY PRIMITIVES FOR TRUE 60° STEEP GASSHO-ZUKURI (合掌造) ARCHITECTURE
// ============================================================================
function addTransformedGeo(bucket, geo, x, y, z, rotY = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(x, y, z);
  bucket.push(g);
}

function addBox(bucket, w, h, d, cx, cy, cz, rotY = 0, rotX = 0, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  if (rotY) g.rotateY(rotY);
  g.translate(cx, cy, cz);
  bucket.push(g);
}

/**
 * Thick 60° Steep Equilateral Triangular Kaya Thatched Roof (with deep overhanging gable verges,
 * thick visible thatch eaves, and crisp slope normals for winter snow blanket!).
 * Ridge runs along local Z axis (`length`), triangular gable faces +Z and -Z (`width` along X).
 */
function createThickGasshoRoofGeo(width, length, roofH, thickness, eaveDrop = 0.24) {
  const hw = width * 0.5;
  const hl = length * 0.5;
  // Build extruded cross-section of a thick inverted-V thatched roof along Z!
  const shape = new THREE.Shape();
  const outerHw = hw + 0.34;
  const innerHw = Math.max(0.18, hw - 0.04);
  const outerTopY = roofH + thickness * 0.95;
  const innerTopY = Math.max(0.25, roofH - thickness * 0.35);

  shape.moveTo(-outerHw, -eaveDrop);
  shape.lineTo(0, outerTopY);
  shape.lineTo(outerHw, -eaveDrop);
  shape.lineTo(outerHw - thickness * 0.72, -eaveDrop - thickness * 0.15);
  shape.lineTo(innerHw, 0.02);
  shape.lineTo(0, innerTopY);
  shape.lineTo(-innerHw, 0.02);
  shape.lineTo(-outerHw + thickness * 0.72, -eaveDrop - thickness * 0.15);
  shape.closePath();

  const extrudeLen = length + 0.88; // deep N-S gable overhang!
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeLen,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -extrudeLen * 0.5);
  return geo;
}

/**
 * Triangular Cream Shikkui Plaster Gable Wall sitting cleanly beneath the 60° thatched roof.
 */
function createGablePrismGeo(width, length, roofH) {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, roofH + 0.05);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -length * 0.5);
  return geo;
}

/**
 * Full Parametric Gassho-zukuri Farmhouse (合掌造):
 * - Weathered river-stone plinth embedded cleanly into slope
 * - Dark cedar timber post-and-beam frame + warm cream shikkui plaster body & triangular gable walls
 * - Steep ~60° thick kaya thatched roof (3 weathered thatch tone buckets) + layered ridge poles (*umagi*)
 * - Multi-level glowing shoji lattice windows on 1F/2F/3F gables & sides (golden-amber at dusk/night!)
 */
function buildGasshoHouseIntoBuckets(buckets, opts) {
  const {
    cx, cz, width, length, yaw = 0,
    wallH = 1.05,
    roofPitch = 1.48, // tan(~56..60 deg) -> steep authentic Gassho roof!
    floors = 3,
    thatchIdx = 0,
    isHero = false,
    hasSmokeVent = false,
  } = opts;

  const gy = getGroundHeight(cx, cz);
  const roofH = Math.min(isHero ? 4.35 : 3.25, Math.max(1.25, width * 0.5 * roofPitch));
  const thickness = isHero ? 0.34 : 0.24;
  const eaveY = gy + wallH;

  const localToWorld = (lx, ly, lz) => {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    return [cx + lx * ca + lz * sa, gy + ly, cz - lx * sa + lz * ca];
  };
  const placeBox = (bucket, w, h, d, lx, ly, lz, extraRotX = 0, extraRotZ = 0) => {
    const [wx, wy, wz] = localToWorld(lx, ly, lz);
    addBox(bucket, w, h, d, wx, wy, wz, yaw, extraRotX, extraRotZ);
  };

  // 1. Grounded River-Stone Foundation Plinth (embedded 0.9u into terrain so slopes never float!)
  placeBox(buckets.stone, width + 0.24, 1.08, length + 0.24, 0, -0.36, 0);

  // 2. 1F Cream Shikkui Plaster Body + Triangular Gable Wall Prism
  placeBox(buckets.plaster, width, wallH, length, 0, wallH * 0.5 + 0.08, 0);
  const gableGeo = createGablePrismGeo(width * 0.96, length * 0.97, roofH);
  addTransformedGeo(buckets.plaster, gableGeo, cx, eaveY, cz, yaw);

  // 3. Dark Cedar Timber Framing (Corner Posts, Horizontal Floor Beams, Gable Lattice Mullions!)
  const hw = width * 0.5, hl = length * 0.5;
  const postT = isHero ? 0.13 : 0.10;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      placeBox(buckets.timber, postT, wallH + 0.12, postT, sx * (hw + 0.01), wallH * 0.5 + 0.08, sz * (hl + 0.01));
    }
    // Side 1F eave plate & sill beam
    placeBox(buckets.timber, postT * 0.9, postT, length + 0.08, sx * (hw + 0.01), wallH + 0.06, 0);
    placeBox(buckets.timber, postT * 0.9, postT * 1.1, length + 0.08, sx * (hw + 0.01), 0.16, 0);
  }
  // Horizontal floor-level timber beams across both North (+Z) & South (-Z) triangular gables!
  for (const sz of [-1, 1]) {
    const gz = sz * (hl * 0.985 + 0.02);
    placeBox(buckets.timber, width + 0.08, postT, postT, 0, wallH + 0.06, gz);
    // 2F, 3F, (4F) horizontal gable beams narrowing with the 60° triangle!
    const gableTiers = isHero ? 3 : floors >= 3 ? 2 : 1;
    for (let t = 1; t <= gableTiers; t++) {
      const frac = t / (gableTiers + 1.15);
      const ty = wallH + roofH * frac;
      const spanW = width * (1 - frac) * 0.96;
      if (spanW > 0.45) {
        placeBox(buckets.timber, spanW, postT * 0.85, postT, 0, ty, gz);
      }
    }
    // Central vertical gable king-post
    placeBox(buckets.timber, postT * 0.85, roofH * 0.85, postT, 0, wallH + roofH * 0.43, gz);
    // 1F Dark wooden sliding entrance/veranda skirt on lower wall
    placeBox(buckets.timber, width * 0.92, wallH * 0.34, 0.07, 0, 0.28, sz * (hl + 0.02));
  }

  // 4. Steep 60° Thick Kaya Thatched Roof (3 natural weathered thatch tone buckets!)
  const roofGeo = createThickGasshoRoofGeo(width, length, roofH, thickness, isHero ? 0.34 : 0.24);
  addTransformedGeo(buckets.thatch[thatchIdx % buckets.thatch.length], roofGeo, cx, eaveY, cz, yaw);

  // 5. Layered Ridge Cap Beam + Bamboo Cross-Bindings along Peak (authentic Gassho crest!)
  const ridgeY = eaveY + roofH + thickness * 0.92;
  const ridgeLen = length + 0.96;
  placeBox(buckets.ridge, isHero ? 0.34 : 0.24, isHero ? 0.22 : 0.16, ridgeLen, 0, ridgeY - gy, 0);
  const crossCnt = isHero ? 6 : Math.max(3, Math.round(length / 0.95));
  for (let i = 0; i < crossCnt; i++) {
    const tz = -ridgeLen * 0.42 + (i / Math.max(1, crossCnt - 1)) * ridgeLen * 0.84;
    placeBox(buckets.timber, isHero ? 0.56 : 0.40, 0.08, 0.09, 0, ridgeY - gy - 0.04, tz);
  }
  if (hasSmokeVent) {
    // Small gabled smoke-vent louver at the very top of the grand roof (Wada/Kanda/Nagase)
    placeBox(buckets.timber, 0.46, 0.34, 0.56, 0, ridgeY - gy + 0.14, 0);
  }

  // 6. Multi-Row Glowing Traditional Shoji Lattice Windows (warm golden-amber at dusk & winter illumination!)
  for (const sz of [-1, 1]) {
    const wz = sz * (hl + 0.035);
    // 1F Shoji row
    const w1Cols = isHero ? 3 : width > 2.1 ? 2 : 1;
    const w1W = Math.min(0.56, (width * 0.62) / w1Cols);
    for (let c = 0; c < w1Cols; c++) {
      const wx = w1Cols === 1 ? 0 : -width * 0.26 + (c / (w1Cols - 1)) * width * 0.52;
      placeBox(buckets.window, w1W, wallH * 0.42, 0.06, wx, wallH * 0.62 + 0.05, wz);
    }
    // 2F Gable Shoji windows (signature Shirakawa-go glowing triangle!)
    const g2Y = wallH + roofH * 0.24;
    const g2Span = width * 0.52;
    const w2Cols = isHero ? 3 : 2;
    for (let c = 0; c < w2Cols; c++) {
      const wx = w2Cols === 1 ? 0 : -g2Span * 0.45 + (c / (w2Cols - 1)) * g2Span * 0.9;
      placeBox(buckets.window, isHero ? 0.46 : 0.34, isHero ? 0.42 : 0.32, 0.06, wx, g2Y, sz * (hl * 0.985 + 0.035));
    }
    // 3F Upper Attic Shoji window
    if (isHero || floors >= 2) {
      const g3Y = wallH + roofH * 0.53;
      placeBox(buckets.window, isHero ? 0.58 : 0.38, isHero ? 0.38 : 0.28, 0.06, 0, g3Y, sz * (hl * 0.985 + 0.035));
    }
    // 4F Peak Attic Window (hero estates only)
    if (isHero) {
      const g4Y = wallH + roofH * 0.76;
      placeBox(buckets.window, 0.34, 0.26, 0.06, 0, g4Y, sz * (hl * 0.985 + 0.035));
    }
  }
  // Side 1F warm shoji windows tucked cleanly under the overhanging thatch eaves
  const sideCols = isHero ? 4 : Math.max(2, Math.floor(length / 1.35));
  for (const sx of [-1, 1]) {
    for (let c = 0; c < sideCols; c++) {
      const lz = -hl * 0.65 + (c / Math.max(1, sideCols - 1)) * hl * 1.3;
      placeBox(buckets.window, 0.06, wallH * 0.40, 0.42, sx * (hw + 0.025), wallH * 0.58 + 0.06, lz);
    }
  }
}

// ============================================================================
// HERO LANDMARK BUILDERS (EXACT SURVEYED GIS COORDINATES!)
// ============================================================================

/**
 * 1. 和田家住宅 (Wada House Estate) at (23.2, -30.5):
 * Flagship 4-storey Gassho-zukuri residence + stone garden enclosure + koi pond timber deck + thatched kura outbuildings.
 */
function buildWadaHouseEstate(buckets, anchor) {
  const { x, z } = anchor;
  const gy = getGroundHeight(x, z);

  // Main 4-storey flagship Gassho-zukuri residence
  buildGasshoHouseIntoBuckets(buckets, {
    cx: x, cz: z, width: 4.5, length: 7.2, yaw: 0.06,
    wallH: 1.48, roofPitch: 1.62, floors: 4, thatchIdx: 0, isHero: true, hasSmokeVent: true,
  });

  // Two smaller thatched outbuildings (土蔵 / 納屋) flanking the estate courtyard
  buildGasshoHouseIntoBuckets(buckets, {
    cx: x - 4.4, cz: z - 2.6, width: 2.0, length: 2.9, yaw: 0.08,
    wallH: 0.92, roofPitch: 1.48, floors: 2, thatchIdx: 1, isHero: false,
  });
  buildGasshoHouseIntoBuckets(buckets, {
    cx: x + 4.3, cz: z + 2.5, width: 1.8, length: 2.6, yaw: -0.05,
    wallH: 0.88, roofPitch: 1.45, floors: 2, thatchIdx: 2, isHero: false,
  });

  // Traditional low stone garden perimeter wall around Wada courtyard
  const wallSegs = [
    [x - 6.2, z + 5.2, 11.4, 0.36],
    [x - 6.2, z - 5.4, 11.4, 0.36],
    [x - 6.2, z - 0.1, 0.36, 10.6],
  ];
  for (const [wx, wz, ww, wd] of wallSegs) {
    const wy = getGroundHeight(wx, wz);
    addBox(buckets.stone, ww, 0.72, wd, wx, wy + 0.25, wz);
    addBox(buckets.timber, ww + 0.08, 0.10, wd + 0.08, wx, wy + 0.64, wz);
  }
  // Wooden garden bridge/viewing deck bordering Wada's real koi pond (waters[4] at x~25, z~-34)
  const py = getGroundHeight(x + 2.8, z - 3.8);
  addBox(buckets.wood, 2.2, 0.18, 1.4, x + 2.8, py + 0.14, z - 3.8, 0.12);
  // Traditional timber estate gatepost (門柱)
  addBox(buckets.timber, 0.22, 1.35, 0.22, x - 1.2, gy + 0.68, z + 5.2);
  addBox(buckets.timber, 0.22, 1.35, 0.22, x + 1.2, gy + 0.68, z + 5.2);
  addBox(buckets.ridge, 2.85, 0.20, 0.55, x, gy + 1.40, z + 5.2);
}

/**
 * 2. 明善寺本堂 & 鐘楼門 & 庫裡 (Myozenji Temple Complex) at (10, 45.6):
 * Rare thatched-roof Buddhist temple hall + iconic 2-storey thatched bell-tower gate + priest's Gassho kuri!
 */
function buildMyozenjiComplex(buckets, anchors) {
  // Main Hall (明善寺本堂)
  buildGasshoHouseIntoBuckets(buckets, {
    cx: anchors.myozenjiHall.x, cz: anchors.myozenjiHall.z,
    width: 4.8, length: 6.0, yaw: 0.12,
    wallH: 1.55, roofPitch: 1.45, floors: 3, thatchIdx: 1, isHero: true, hasSmokeVent: false,
  });
  // Temple Front Timber Veranda & Wide Entrance Steps
  const hy = getGroundHeight(anchors.myozenjiHall.x, anchors.myozenjiHall.z - 3.2);
  addBox(buckets.wood, 3.6, 0.26, 1.15, anchors.myozenjiHall.x, hy + 0.22, anchors.myozenjiHall.z - 3.35, 0.12);

  // Myozenji Kuri (明善寺庫裡 — 4-storey thatched residence)
  buildGasshoHouseIntoBuckets(buckets, {
    cx: anchors.myozenjiKuri.x, cz: anchors.myozenjiKuri.z,
    width: 3.5, length: 5.1, yaw: 0.08,
    wallH: 1.32, roofPitch: 1.56, floors: 3, thatchIdx: 0, isHero: true, hasSmokeVent: true,
  });

  // Iconic Thatched Bell-Tower Gate (明善寺鐘楼門) — 2-storey open timber gate with bronze temple bell!
  const gx = anchors.myozenjiGate.x, gz = anchors.myozenjiGate.z;
  const gy = getGroundHeight(gx, gz);
  // 4 stone pillar plinths + 4 tall cedar gate pillars
  for (const sx of [-1.05, 1.05]) {
    for (const sz of [-0.9, 0.9]) {
      addBox(buckets.stone, 0.36, 0.55, 0.36, gx + sx, gy + 0.08, gz + sz);
      addBox(buckets.timber, 0.22, 2.35, 0.22, gx + sx, gy + 1.42, gz + sz);
    }
  }
  // 2F Belfry timber platform & balustrade
  addBox(buckets.wood, 2.55, 0.18, 2.25, gx, gy + 1.45, gz);
  for (const sz of [-1.06, 1.06]) addBox(buckets.timber, 2.55, 0.42, 0.10, gx, gy + 1.72, gz + sz);
  for (const sx of [-1.22, 1.22]) addBox(buckets.timber, 0.10, 0.42, 2.25, gx + sx, gy + 1.72, gz);
  // Hanging dark bronze temple bell (梵鐘) inside the belfry!
  const bellGeo = new THREE.CylinderGeometry(0.20, 0.30, 0.56, 8);
  bellGeo.translate(gx, gy + 2.02, gz);
  buckets.metal.push(bellGeo);
  // Steep pyramidal-gable thatched gate roof!
  const gateRoof = createThickGasshoRoofGeo(2.9, 2.6, 2.15, 0.28, 0.24);
  addTransformedGeo(buckets.thatch[2], gateRoof, gx, gy + 2.52, gz, 0.08);
  addBox(buckets.ridge, 0.28, 0.18, 3.2, gx, gy + 2.52 + 2.15 + 0.26, gz, 0.08);
}

/**
 * 3. であい橋 (Deai-bashi 107m Pedestrian Suspension Bridge) spanning Sho River at (-36.55, 33.1) -> (-17.8, 32.45):
 * Twin light-concrete H-frame towers, true catenary steel main cables, vertical suspender rods,
 * cambered wooden walkway deck, railings, and warm glowing bridgehead lanterns!
 */
function buildDeaiBashiBridge(buckets, anchors) {
  const { deaiWest: W, deaiEast: E } = anchors;
  const dx = E.x - W.x, dz = E.z - W.z;
  const spanLen = Math.hypot(dx, dz); // ~18.76u (= 112.5m real span!)
  const yaw = Math.atan2(dx, dz); // local +Z points from West to East
  const ux = dx / spanLen, uz = dz / spanLen;
  const px = -uz, pz = ux; // perpendicular vector

  const yWest = getGroundHeight(W.x, W.z);
  const yEast = getGroundHeight(E.x, E.z);
  const deckBaseY = Math.max(yWest, yEast) + 0.45;
  const deckW = 1.48;

  const atSpan = (t, lateral = 0, yOff = 0) => {
    // Gentle architectural deck camber peaking +0.55u at mid-river
    const camber = Math.sin(t * Math.PI) * 0.55;
    const x = W.x + dx * t + px * lateral;
    const z = W.z + dz * t + pz * lateral;
    const y = THREE.MathUtils.lerp(yWest, yEast, t) + 0.48 + camber + yOff;
    return [x, y, z];
  };

  // Concrete bank abutments embedded cleanly into both banks
  for (const [endPt, ey] of [[W, yWest], [E, yEast]]) {
    addBox(buckets.concrete, deckW + 0.7, 2.2, 1.4, endPt.x, ey - 0.55, endPt.z, yaw);
  }

  // Segmented cambered wooden suspension deck + steel stiffening girder + side railings
  const segs = 16;
  const segLen = spanLen / segs;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs, tm = (t0 + t1) * 0.5;
    const [mx, my, mz] = atSpan(tm, 0, 0);
    const [, y0] = atSpan(t0), [, y1] = atSpan(t1);
    const pitch = -Math.atan2(y1 - y0, segLen);
    // Warm timber plank deck
    addBox(buckets.wood, deckW, 0.16, segLen + 0.05, mx, my, mz, yaw, pitch);
    // Under-deck stiffening girder
    addBox(buckets.concrete, deckW * 0.86, 0.22, segLen + 0.04, mx, my - 0.16, mz, yaw, pitch);
    // Left & right handrails
    for (const side of [-1, 1]) {
      const [rx, ry, rz] = atSpan(tm, side * (deckW * 0.48), 0.46);
      addBox(buckets.metal, 0.06, 0.06, segLen + 0.04, rx, ry, rz, yaw, pitch);
      const [rx2, ry2, rz2] = atSpan(tm, side * (deckW * 0.48), 0.24);
      addBox(buckets.metal, 0.04, 0.04, segLen + 0.04, rx2, ry2, rz2, yaw, pitch);
    }
  }

  // Twin Concrete H-Frame Suspension Towers near both riverbanks (t = 0.14 & t = 0.86)
  const towerTs = [0.14, 0.86];
  const towerH = 4.6;
  const towerTopYs = [];
  for (const tt of towerTs) {
    const [tx, ty, tz] = atSpan(tt, 0, 0);
    const topY = ty + towerH;
    towerTopYs.push(topY);
    for (const side of [-1, 1]) {
      const lx = tx + px * side * (deckW * 0.56);
      const lz = tz + pz * side * (deckW * 0.56);
      addBox(buckets.concrete, 0.32, towerH + 2.4, 0.36, lx, ty + towerH * 0.5 - 1.0, lz, yaw);
      // Tower saddle cap
      addBox(buckets.metal, 0.40, 0.18, 0.44, lx, topY + 0.08, lz, yaw);
    }
    // Two horizontal portal crossbeams on each tower
    addBox(buckets.concrete, deckW * 1.18, 0.30, 0.28, tx, topY - 0.35, tz, yaw);
    addBox(buckets.concrete, deckW * 1.18, 0.24, 0.24, tx, topY - 1.55, tz, yaw);
  }

  // True Parabolic Catenary Main Steel Suspension Cables + 14 Pairs of Vertical Suspender Rods!
  const cableYAt = (t) => {
    const [tL, tR] = towerTs;
    const yL = towerTopYs[0] + 0.08, yR = towerTopYs[1] + 0.08;
    if (t < tL) {
      const f = t / tL;
      return THREE.MathUtils.lerp(yWest + 0.5, yL, f);
    } else if (t > tR) {
      const f = (t - tR) / (1 - tR);
      return THREE.MathUtils.lerp(yR, yEast + 0.5, f);
    } else {
      const u = (t - tL) / (tR - tL); // 0..1 between towers
      const sag = 4 * u * (1 - u) * 3.25; // graceful deep catenary swoop!
      return THREE.MathUtils.lerp(yL, yR, u) - sag;
    }
  };

  const cableSegs = 24;
  for (const side of [-1, 1]) {
    const lat = side * (deckW * 0.56);
    for (let i = 0; i < cableSegs; i++) {
      const t0 = i / cableSegs, t1 = (i + 1) / cableSegs;
      const p0 = new THREE.Vector3(W.x + dx * t0 + px * lat, cableYAt(t0), W.z + dz * t0 + pz * lat);
      const p1 = new THREE.Vector3(W.x + dx * t1 + px * lat, cableYAt(t1), W.z + dz * t1 + pz * lat);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const len = p0.distanceTo(p1);
      const cyl = new THREE.CylinderGeometry(0.055, 0.055, len + 0.02, 5);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        p1.clone().sub(p0).normalize()
      );
      cyl.applyQuaternion(q);
      cyl.translate(mid.x, mid.y, mid.z);
      buckets.metal.push(cyl);
    }
    // Vertical suspender rods connecting main cable down to bridge deck
    for (let k = 1; k <= 13; k++) {
      const t = towerTs[0] + (k / 14) * (towerTs[1] - towerTs[0]);
      const [, deckY] = atSpan(t, lat, 0);
      const topY = cableYAt(t);
      const rodH = Math.max(0.25, topY - deckY);
      const rx = W.x + dx * t + px * lat;
      const rz = W.z + dz * t + pz * lat;
      addBox(buckets.metal, 0.032, rodH, 0.032, rx, deckY + rodH * 0.5, rz, yaw);
    }
  }

  // Warm glowing bridgehead lanterns at both ends of Deai-bashi
  for (const tt of [0.02, 0.98]) {
    for (const side of [-1, 1]) {
      const [lx, ly, lz] = atSpan(tt, side * (deckW * 0.68), 0);
      addBox(buckets.timber, 0.14, 1.05, 0.14, lx, ly + 0.52, lz, yaw);
      addBox(buckets.window, 0.24, 0.26, 0.24, lx, ly + 1.12, lz, yaw);
      addBox(buckets.ridge, 0.34, 0.10, 0.34, lx, ly + 1.30, lz, yaw);
    }
  }
}

/**
 * 4. 荻町城跡展望台 & 天守閣展望台 (Shiroyama Viewpoint Deck) on the northern bluff at (35.4, -86.1):
 * Stone retaining terrace, cantilevered timber viewing deck overlooking Ogimachi, and small thatched tea pavilion!
 */
function buildShiroyamaViewpoint(buckets, anchors) {
  const { x, z } = anchors.shiroyama;
  const gy = getGroundHeight(x, z);

  // Stone retaining terrace anchored into the northern bluff
  addBox(buckets.stone, 8.6, 2.4, 4.4, x, gy - 0.85, z, 0.18);
  // Warm timber cantilevered viewing deck
  addBox(buckets.wood, 8.8, 0.24, 4.6, x, gy + 0.42, z, 0.18);
  // Timber safety railing posts & top rail facing South toward Ogimachi village
  for (let i = -3; i <= 3; i++) {
    const ox = i * 1.25;
    addBox(buckets.timber, 0.10, 0.65, 0.10, x + ox * Math.cos(0.18) + 2.1 * Math.sin(0.18), gy + 0.78, z - ox * Math.sin(0.18) + 2.1 * Math.cos(0.18), 0.18);
  }
  addBox(buckets.timber, 8.6, 0.10, 0.10, x + 2.1 * Math.sin(0.18), gy + 1.08, z + 2.1 * Math.cos(0.18), 0.18);

  // Small traditional timber-and-thatch viewpoint shelter pavilion at Tenshukaku (41.8, -85.9)
  buildGasshoHouseIntoBuckets(buckets, {
    cx: anchors.tenshukaku.x, cz: anchors.tenshukaku.z,
    width: 2.8, length: 3.6, yaw: 0.22,
    wallH: 1.08, roofPitch: 1.42, floors: 2, thatchIdx: 1, isHero: false,
  });
}

/**
 * 5. 白川八幡神社 (Shirakawa Hachiman Shrine) at (-2.8, 52.9):
 * Vermilion-red Torii gate, stone lantern pair, and dark cedar shrine hall!
 */
function buildHachimanShrine(buckets, anchor) {
  const { x, z } = anchor;
  const gy = getGroundHeight(x, z);

  // Shrine Hall (拝殿)
  buildGasshoHouseIntoBuckets(buckets, {
    cx: x, cz: z, width: 3.0, length: 3.8, yaw: 0.15,
    wallH: 1.15, roofPitch: 1.38, floors: 2, thatchIdx: 2, isHero: false,
  });

  // Iconic Vermilion-Red Wooden Torii Gate (鳥居) along the north shrine approach
  const tx = x + 0.4, tz = z - 3.6;
  const ty = getGroundHeight(tx, tz);
  for (const side of [-0.92, 0.92]) {
    addBox(buckets.stone, 0.28, 0.42, 0.28, tx + side, ty + 0.08, tz);
    addBox(buckets.vermilion, 0.16, 2.35, 0.16, tx + side, ty + 1.30, tz);
  }
  addBox(buckets.vermilion, 2.55, 0.16, 0.18, tx, ty + 2.02, tz); // Nuki beam
  addBox(buckets.vermilion, 2.95, 0.20, 0.26, tx, ty + 2.48, tz); // Kasagi lintel
  addBox(buckets.ridge, 3.10, 0.10, 0.30, tx, ty + 2.60, tz);     // Dark top cap
}

// ============================================================================
// MAIN ARCHITECTURE BUILDER — ZERO FLAT BOXES, ALL GASSHO-ZUKURI!
// ============================================================================
export function buildShirakawagoArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(19950412);
  const group = new THREE.Group();
  group.name = 'ShirakawagoArchitecture';

  const buckets = {
    thatch: [[], [], []], // 3 organic weathered kaya thatch tones
    plaster: [],
    timber: [],
    ridge: [],
    stone: [],
    wood: [],
    concrete: [],
    metal: [],
    vermilion: [],
    window: [],
  };

  // 1. Build ALL Hero Landmarks at exact surveyed GIS coordinates
  buildWadaHouseEstate(buckets, anchors.wada);
  buildGasshoHouseIntoBuckets(buckets, {
    cx: anchors.kanda.x, cz: anchors.kanda.z,
    width: 3.6, length: 5.5, yaw: 0.05,
    wallH: 1.35, roofPitch: 1.58, floors: 4, thatchIdx: 1, isHero: true, hasSmokeVent: true,
  });
  buildGasshoHouseIntoBuckets(buckets, {
    cx: anchors.nagase.x, cz: anchors.nagase.z,
    width: 3.5, length: 5.4, yaw: -0.04,
    wallH: 1.34, roofPitch: 1.56, floors: 4, thatchIdx: 2, isHero: true, hasSmokeVent: true,
  });
  buildMyozenjiComplex(buckets, anchors);
  buildDeaiBashiBridge(buckets, anchors);
  buildShiroyamaViewpoint(buckets, anchors);
  buildHachimanShrine(buckets, anchors.hachiman);

  // 2. Build EVERY OSM & Synthesized Ogimachi Farmhouse as authentic North-South 60° Gassho-zukuri!
  const heroSkipList = [
    { x: anchors.wada.x, z: anchors.wada.z, r: 7.4 },
    { x: anchors.kanda.x, z: anchors.kanda.z, r: 4.4 },
    { x: anchors.nagase.x, z: anchors.nagase.z, r: 4.4 },
    { x: anchors.myozenjiHall.x, z: anchors.myozenjiHall.z, r: 5.2 },
    { x: anchors.myozenjiGate.x, z: anchors.myozenjiGate.z, r: 3.2 },
    { x: anchors.myozenjiKuri.x, z: anchors.myozenjiKuri.z, r: 4.2 },
    { x: anchors.hachiman.x, z: anchors.hachiman.z, r: 4.4 },
    { x: anchors.shiroyama.x, z: anchors.shiroyama.z, r: 5.2 },
    { x: anchors.tenshukaku.x, z: anchors.tenshukaku.z, r: 3.8 },
  ];

  let gasshoCount = 11; // hero houses + outbuildings
  let totalBuildings = 11;

  for (const b of gisData.buildings || []) {
    if (b._isHeroAnchor) continue;
    const cx = b.cx, cz = b.cz;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;

    // Skip footprints already represented by custom hero landmarks
    let nearHero = false;
    for (const hs of heroSkipList) {
      if (Math.hypot(cx - hs.x, cz - hs.z) < hs.r) { nearHero = true; break; }
    }
    if (nearHero) continue;
    if (isNearWaterOrStream(cx, cz, 2.55)) continue;

    // Derive natural footprint dimensions from exact OSM polygon bbox
    let width = b._width, length = b._length;
    if (!width || !length) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [px, pz] of b.outer || []) {
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
      }
      const spanX = Math.max(1.1, x1 - x0);
      const spanZ = Math.max(1.1, z1 - z0);
      // Enforce classic Ogimachi rectangular Gassho proportion (ridge aligned N-S along Z!)
      const rawShort = Math.min(spanX, spanZ);
      const rawLong = Math.max(spanX, spanZ);
      width = THREE.MathUtils.clamp(rawShort * 0.94, 1.35, 3.6);
      length = THREE.MathUtils.clamp(Math.max(rawLong * 0.96, width * 1.32), 1.9, 5.6);
    }

    // Authentic Ogimachi North-South Ridgeline Alignment (+-11 deg organic variation)
    const yaw = b._yaw ?? (rand() - 0.5) * 0.24;
    const isLarge = width * length > 6.8;
    const isSmall = width * length < 3.4;

    buildGasshoHouseIntoBuckets(buckets, {
      cx, cz, width, length, yaw,
      wallH: isLarge ? 1.18 + rand() * 0.16 : isSmall ? 0.78 + rand() * 0.14 : 0.96 + rand() * 0.18,
      roofPitch: isSmall ? 1.38 + rand() * 0.12 : 1.48 + rand() * 0.16,
      floors: isLarge ? 3 : isSmall ? 1 : 2,
      thatchIdx: Math.floor(rand() * 3),
      isHero: false,
      hasSmokeVent: isLarge && rand() < 0.45,
    });
    gasshoCount++;
    totalBuildings++;
  }

  // ============================================================================
  // MATERIALS — STRICTLY MATTE + SNOW COATING (LOW THRESHOLD 0.20 FOR 60° ROOFS!)
  // ============================================================================
  // Steep 60° Gassho-zukuri roofs have normal.y ≈ 0.50 -> threshold 0.18 coats them with crisp fairytale winter snow!
  const thatchColors = ['#664d39', '#755942', '#594332'];
  const thatchMats = thatchColors.map((hex) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.94, metalness: 0.0, flatShading: true }),
      { pattern: 'roof', coverage: 0.95, threshold: 0.18 }
    )
  );
  const ridgeMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#3f2e22', roughness: 0.93, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.22 }
  );
  const plasterMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.91, metalness: 0.0, flatShading: true })
  );
  const timberMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#4c3728', roughness: 0.92, metalness: 0.0, flatShading: true })
  );
  const stoneMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#7d7a72', roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.78, threshold: 0.45 }
  );
  const woodMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#b88659', roughness: 0.90, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.76, threshold: 0.45 }
  );
  const concreteMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#cfc9be', roughness: 0.91, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.80, threshold: 0.42 }
  );
  const metalMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#586066', roughness: 0.84, metalness: 0.12, flatShading: true })
  );
  const vermilionMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#c44234', roughness: 0.88, metalness: 0.0, flatShading: true }),
    { pattern: 'roof', coverage: 0.85, threshold: 0.42 }
  );
  // Warm shoji windows glowing golden-amber (#ffbe55) at dusk and winter illumination night!
  const windowMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#5a4636',
      emissive: '#ffbe55',
      emissiveIntensity: 0.08,
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
    })
  );

  let drawCalls = 0;
  const emitMerged = (bucket, mat, castShadow = true, receiveShadow = true) => {
    const merged = normalizeAndMerge(bucket);
    for (const g of bucket) g.dispose();
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
    drawCalls++;
    return mesh;
  };

  for (let i = 0; i < 3; i++) emitMerged(buckets.thatch[i], thatchMats[i], true, true);
  emitMerged(buckets.ridge, ridgeMat, true, true);
  emitMerged(buckets.plaster, plasterMat, true, true);
  emitMerged(buckets.timber, timberMat, true, true);
  emitMerged(buckets.stone, stoneMat, true, true);
  emitMerged(buckets.wood, woodMat, true, true);
  emitMerged(buckets.concrete, concreteMat, true, true);
  emitMerged(buckets.metal, metalMat, true, false);
  emitMerged(buckets.vermilion, vermilionMat, true, true);
  emitMerged(buckets.window, windowMat, false, false);

  scene.add(group);

  const dayWinCol = new THREE.Color('#664f3c');
  const nightWinCol = new THREE.Color('#ffe09c');

  return {
    group,
    stats: {
      totalBuildings,
      gasshoHouses: gasshoCount,
      drawCalls,
      heroLandmarks: 7,
    },
    update(dt, state) {
      const night = state.nightFactor;
      const winter = state.weights[3];
      // Magical Shirakawa-go winter illumination boost (白川乡冬季点灯祭!)
      const lightUpBoost = 1.0 + winter * 0.42;
      windowMat.emissiveIntensity = (0.08 + night * 2.35) * lightUpBoost;
      windowMat.color.copy(dayWinCol).lerp(nightWinCol, night * 0.85);
      plasterMat.color.copy(state.buildingWall);
      woodMat.color.copy(state.bridgeWood);
    },
  };
}
