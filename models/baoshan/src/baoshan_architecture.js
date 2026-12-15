import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, getMushroomRockNormDist, isNearLevelRoad } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { applyArchGroundAOShader } from './surface_shaders.js';
import { createAiryNightWindowMaterial } from './building_templates.js';
import { createChineseSweptRoof, normalizeAndMerge } from './chinese_arch.js';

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
 * Resolves exact 1:1 world anchors in Baoshan Stone City, Yunnan from real OSM & Terrarium DEM features.
 */
export function resolveBaoshanAnchors(gisData) {
  const findLm = (substr, fbX, fbZ) => {
    const m = (gisData.landmarks || []).find((l) => (l.name || '').includes(substr));
    return m ? { x: m.x, z: m.z } : { x: fbX, z: fbZ };
  };

  const wumangu = findLm('屋满古', -18.3, 9.6);
  const xujiaInn = findLm('徐家客栈', -15.2, 24.8);
  const cliffCafe = findLm('开门见山', 4.7, 18.4);
  const wumancan = findLm('屋满灿', 13.5, -35.1);
  const baoshanVillage = findLm('宝山村', -208.2, -52.3);
  const muniuke = findLm('母牛科', -89.9, -73.4);

  return {
    monolithCenter: { x: -2.0, z: -3.0 },
    wumangu,
    xujiaInn,
    cliffCafe,
    wumancan,
    baoshanVillage,
    muniuke,
    northGate: { x: -3.5, z: -37.2 },   // 北城门 · 太子关
    southGate: { x: -2.5, z: 31.2 },    // 南城门
    eastCliffOverlook: { x: 18.5, z: 2.0 }, // 东崖金沙江观景台
    ferryPier: { x: 102.0, z: -12.0 },  // 忽必烈革囊渡江古渡口
    terraceView: { x: -46.0, z: -24.0 },// 千亩层叠梯田
    clearZones: [
      { x: -3.5, z: -37.2, r: 5.5 },
      { x: -2.5, z: 31.2, r: 5.5 },
      { x: 102.0, z: -12.0, r: 6.5 },
    ],
  };
}

function placeGeo(geo, x, y, z, yaw = 0) {
  if (yaw !== 0) geo.rotateY(yaw);
  geo.translate(x, y, z);
  return geo;
}

/**
 * Pushes a Naxi Traditional Stone-and-Timber Courtyard / House (纳西木楞石屋 / 三坊一照壁民居):
 * - Bedrock-carved rough stone plinth & lower masonry wall (stoneWall)
 * - Warm Yunnan rammed-earth / lime-plaster upper wall or chestnut timber gallery
 * - Swept concave Yunnan grey-tile roof (createChineseSweptRoof) with ridge ornaments
 * - Optional L-shaped or U-shaped Naxi courtyard wing + stone boundary wall
 */
function pushNaxiStoneHouse({
  buckets,
  windowMatrices,
  cx,
  cz,
  len,
  wid,
  yaw,
  floors = 2,
  isCourtyard = false,
  rand,
}) {
  const baseY = Math.max(SEA_WATER_Y + 0.5, getGroundHeight(cx, cz));
  const wallH = floors === 2 ? 2.15 + rand() * 0.35 : 1.45 + rand() * 0.25;
  const roofH = THREE.MathUtils.clamp(wid * (0.42 + rand() * 0.10), 0.78, 1.55);

  // 1. Deep rock-hewn Naxi stone foundation plinth anchored below lowest corner (ZERO floating!)
  const cosY0 = Math.cos(yaw), sinY0 = Math.sin(yaw);
  let minCornerY = baseY;
  for (const sx of [-0.5, 0.5]) {
    for (const sz of [-0.5, 0.5]) {
      const wx = cx + sx * len * cosY0 + sz * wid * sinY0;
      const wz = cz - sx * len * sinY0 + sz * wid * cosY0;
      minCornerY = Math.min(minCornerY, getGroundHeight(wx, wz));
    }
  }
  const plinthBottom = minCornerY - 1.9;
  const plinthTop = baseY + 0.38;
  const skirtH = Math.max(2.1, plinthTop - plinthBottom);
  const plinth = new THREE.BoxGeometry(len + 0.28, skirtH, wid + 0.28);
  buckets.stonePlinth.push(placeGeo(plinth, cx, plinthBottom + skirtH * 0.5, cz, yaw));

  // 2. Lower rough-stone masonry story + Upper timber/rammed-earth story
  const lowerH = wallH * 0.52;
  const upperH = wallH * 0.48;
  const lowerBody = new THREE.BoxGeometry(len, lowerH, wid);
  buckets.stoneWall.push(placeGeo(lowerBody, cx, baseY + 0.35 + lowerH * 0.5, cz, yaw));

  const upperKey = rand() < 0.48 ? 'woodChestnut' : rand() < 0.78 ? 'rammedEarth' : 'plasterWarm';
  const upperBody = new THREE.BoxGeometry(len - 0.06, upperH, wid - 0.06);
  buckets[upperKey].push(placeGeo(upperBody, cx, baseY + 0.35 + lowerH + upperH * 0.5, cz, yaw));

  // Chestnut timber corner columns & eave beam ring
  const beam = new THREE.BoxGeometry(len + 0.12, 0.16, wid + 0.12);
  buckets.woodChestnut.push(placeGeo(beam, cx, baseY + 0.35 + wallH - 0.05, cz, yaw));

  // 3. Swept Naxi Grey-Tile Roof (悬山/歇山青瓦飞檐屋顶)
  const { roofGeo, ridgeGeo } = createChineseSweptRoof(len + 0.58, wid + 0.58, roofH, {
    lift: roofH * 0.24,
    flare: 0.11,
    xieshan: rand() < 0.45,
    includeRidges: true,
  });
  const tileKey = rand() < 0.58 ? 'tileDark' : 'tileGrey';
  buckets[tileKey].push(placeGeo(roofGeo, cx, baseY + 0.35 + wallH - 0.04, cz, yaw));
  if (ridgeGeo) {
    buckets.tileRidge.push(placeGeo(ridgeGeo, cx, baseY + 0.35 + wallH - 0.04, cz, yaw));
  }

  // 4. Optional L-shaped Naxi Courtyard Wing (耳房/厢房) & Screen Wall (照壁)
  if (isCourtyard && len >= 3.2) {
    const wingLen = wid * 0.92;
    const wingWid = 1.65;
    const wingH = wallH * 0.78;
    const side = rand() < 0.5 ? 1 : -1;
    const wxOff = side * (len * 0.5 - wingWid * 0.45);
    const wzOff = wid * 0.5 + wingLen * 0.45;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const wCx = cx + wxOff * cosY + wzOff * sinY;
    const wCz = cz - wxOff * sinY + wzOff * cosY;

    const wingBody = new THREE.BoxGeometry(wingWid, wingH, wingLen);
    buckets.stoneWall.push(placeGeo(wingBody, wCx, baseY + 0.30 + wingH * 0.5, wCz, yaw));

    const { roofGeo: wRoof } = createChineseSweptRoof(wingLen + 0.44, wingWid + 0.44, roofH * 0.72, {
      lift: roofH * 0.16,
      flare: 0.09,
      xieshan: false,
      includeRidges: false,
    });
    wRoof.rotateY(Math.PI * 0.5);
    buckets[tileKey].push(placeGeo(wRoof, wCx, baseY + 0.30 + wingH - 0.04, wCz, yaw));

    // White Naxi screen wall (照壁) closing the courtyard front
    const screenWall = new THREE.BoxGeometry(len * 0.68, 1.15, 0.24);
    screenWall.translate(0, 0.30 + 0.58, wid * 0.5 + wingLen * 0.85);
    buckets.plasterWarm.push(placeGeo(screenWall, cx, baseY, cz, yaw));
  }

  // 5. Warm Glowing Naxi Lattice Windows
  const dummy = new THREE.Object3D();
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const addWindow = (lx, ly, lz, rotY, ww = 0.46, wh = 0.54) => {
    const wx = cx + lx * cosY + lz * sinY;
    const wz = cz - lx * sinY + lz * cosY;
    const wy = baseY + 0.35 + ly;

    const frame = new THREE.BoxGeometry(ww + 0.10, wh + 0.10, 0.06);
    frame.rotateY(rotY + yaw);
    frame.translate(wx, wy, wz);
    buckets.woodChestnut.push(frame);

    dummy.position.set(wx + Math.sin(rotY + yaw) * 0.032, wy, wz + Math.cos(rotY + yaw) * 0.032);
    dummy.rotation.set(0, rotY + yaw, 0);
    dummy.scale.set(ww, wh, 1);
    dummy.updateMatrix();
    windowMatrices.push(dummy.matrix.clone());
  };

  const countLong = Math.max(1, Math.min(3, Math.floor(len / 1.45)));
  for (let fl = 0; fl < floors; fl++) {
    const wy = floors === 1 ? wallH * 0.52 : wallH * (fl === 0 ? 0.32 : 0.74);
    for (let i = 0; i < countLong; i++) {
      const lx = countLong === 1 ? 0 : -len * 0.32 + (i / (countLong - 1)) * len * 0.64;
      addWindow(lx, wy, wid * 0.5 + 0.02, 0);
      addWindow(lx, wy, -(wid * 0.5 + 0.02), Math.PI);
    }
  }
}

/**
 * Hero Landmarks of Baoshan Stone City:
 * 1. Perimeter Stone Rampart Wall (天险石城墙) along the rim of the Mushroom Monolith
 * 2. North Stone Gate Tower (北城门 · 太子关) & South Cliff Gate Tower (南城门)
 * 3. Cliff-Edge Viewing Deck at 开门见山咖啡民宿 (18.5, 2.0 & 4.7, 18.4)
 * 4. Kublai Khan "革囊渡江" Ancient Jinsha River Ferry Pier (102.0, -12.0)
 */
function pushBaoshanFortressAndHeroLandmarks(buckets, windowMatrices, anchors) {
  // 1. North & South Stone Cliff Gate Towers (太子关 / 南北石城门)
  const gateSpecs = [
    { x: anchors.northGate.x, z: anchors.northGate.z, yaw: 0.18 },
    { x: anchors.southGate.x, z: anchors.southGate.z, yaw: -0.15 },
  ];
  for (const g of gateSpecs) {
    const gy = getGroundHeight(g.x, g.z);
    // Massive stone gate bastion with central arched passage
    for (const sx of [-1.65, 1.65]) {
      const pier = new THREE.BoxGeometry(1.6, 2.8, 2.6);
      pier.translate(sx, 1.1, 0);
      buckets.stonePlinth.push(placeGeo(pier, g.x, gy, g.z, g.yaw));
    }
    const lintel = new THREE.BoxGeometry(4.9, 1.0, 2.6);
    lintel.translate(0, 2.0, 0);
    buckets.stonePlinth.push(placeGeo(lintel, g.x, gy, g.z, g.yaw));

    // Upper timber watchtower pavilion (谯楼)
    const tower = new THREE.BoxGeometry(3.8, 1.65, 2.1);
    tower.translate(0, 3.3, 0);
    buckets.woodChestnut.push(placeGeo(tower, g.x, gy, g.z, g.yaw));

    const { roofGeo, ridgeGeo } = createChineseSweptRoof(4.6, 2.85, 1.45, {
      lift: 0.42,
      flare: 0.14,
      xieshan: true,
      includeRidges: true,
    });
    buckets.tileDark.push(placeGeo(roofGeo, g.x, gy + 4.1, g.z, g.yaw));
    if (ridgeGeo) buckets.tileRidge.push(placeGeo(ridgeGeo, g.x, gy + 4.1, g.z, g.yaw));

    // Rock-hewn access stair flight descending from the gate
    const dirZ = g.z < 0 ? -1 : 1;
    for (let s = 1; s <= 8; s++) {
      const step = new THREE.BoxGeometry(1.8, 0.55, 0.85);
      step.translate(0, -s * 0.42, dirZ * (1.2 + s * 0.72));
      buckets.stonePlinth.push(placeGeo(step, g.x, gy, g.z, g.yaw));
    }
  }

  // 2. Perimeter Stone Rampart Parapet segments along the Mushroom Monolith rim
  const rimSegs = 36;
  const ang = 0.24;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  for (let i = 0; i < rimSegs; i++) {
    const t0 = (i / rimSegs) * Math.PI * 2;
    const t1 = ((i + 1) / rimSegs) * Math.PI * 2;
    const tm = (t0 + t1) * 0.5;
    const lobe = 1.0 + 0.07 * Math.cos(tm * 3.0 - 0.5) + 0.04 * Math.sin(tm * 5.0 + 1.1);
    const ux = Math.cos(tm) * 24.4 * lobe;
    const uz = Math.sin(tm) * 34.0 * lobe;
    const wx = -2.0 + ux * cos + uz * sin;
    const wz = -3.0 - ux * sin + uz * cos;
    // Skip right at North & South gates
    if (Math.hypot(wx - anchors.northGate.x, wz - anchors.northGate.z) < 4.2) continue;
    if (Math.hypot(wx - anchors.southGate.x, wz - anchors.southGate.z) < 4.2) continue;

    const wy = getGroundHeight(wx, wz);
    const wall = new THREE.BoxGeometry(0.55, 1.35, 4.8);
    wall.rotateY(-tm + ang);
    wall.translate(wx, wy + 0.45, wz);
    buckets.stonePlinth.push(wall);
  }

  // 3. Cliff-Edge Panoramic Viewing Deck at 开门见山咖啡民宿 (4.7, 18.4) & East Cliff Overlook (18.5, 2.0)
  for (const ov of [
    { x: anchors.cliffCafe.x + 3.2, z: anchors.cliffCafe.z + 1.5, yaw: 0.35 },
    { x: anchors.eastCliffOverlook.x, z: anchors.eastCliffOverlook.z, yaw: 0.15 },
  ]) {
    const oy = getGroundHeight(ov.x, ov.z);
    const deck = new THREE.BoxGeometry(4.8, 0.24, 3.4);
    buckets.woodChestnut.push(placeGeo(deck, ov.x, oy + 0.45, ov.z, ov.yaw));
    const rail = new THREE.BoxGeometry(4.8, 0.58, 0.14);
    rail.translate(0, 0.82, 1.62);
    buckets.woodChestnut.push(placeGeo(rail, ov.x, oy, ov.z, ov.yaw));
  }

  // 4. Kublai Khan "革囊渡江" Jinsha River Stone Ferry Pier at (102.0, -12.0)
  const fx = anchors.ferryPier.x, fz = anchors.ferryPier.z;
  const pierStone = new THREE.BoxGeometry(8.5, 1.6, 3.6);
  pierStone.translate(fx, SEA_WATER_Y + 0.25, fz);
  buckets.stonePlinth.push(pierStone);

  const pavilion = new THREE.BoxGeometry(2.6, 2.1, 2.6);
  pavilion.translate(fx - 2.2, SEA_WATER_Y + 1.95, fz);
  buckets.woodChestnut.push(pavilion);
  const { roofGeo: pRoof } = createChineseSweptRoof(3.5, 3.5, 1.35, { lift: 0.38, flare: 0.14, xieshan: true });
  buckets.tileDark.push(placeGeo(pRoof, fx - 2.2, SEA_WATER_Y + 2.98, fz, 0));
}

/**
 * Builds ~124 Naxi Traditional Stone-and-Timber Houses across the Giant Mushroom Rock Platform ("三横五纵")
 * and surrounding terraced hamlets (屋满灿, 宝山村, 母牛科), plus Fortress Walls, North/South Gates & Ferry Pier!
 */
export function buildBaoshanArchitecture(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20262747);
  const group = new THREE.Group();
  group.name = 'BaoshanStoneCityArchitecture';

  const buckets = {
    stoneWall: [],       // Rough-hewn Naxi limestone/travertine house walls
    stonePlinth: [],     // Bedrock-carved foundations, fortress ramparts & cliff gates
    woodChestnut: [],    // Yunnan chestnut timber columns, beams, decks & window frames
    rammedEarth: [],     // Warm ochre Yunnan rammed-earth gable infill
    plasterWarm: [],     // Soft lime-plaster courtyard & screen walls (照壁)
    tileDark: [],        // Concave Naxi dark grey-slate roof tiles (黛瓦)
    tileGrey: [],        // Weathered medium grey roof tiles (青灰筒瓦)
    tileRidge: [],       // Roof ridge ornaments
  };

  const windowMatrices = [];
  const placedCenters = [];
  let monolithHouses = 0;
  let outerHouses = 0;

  const canPlace = (x, z, minDist = 3.8) => {
    for (const p of placedCenters) {
      if (Math.hypot(p.x - x, p.z - z) < minDist) return false;
    }
    return true;
  };

  // =========================================================================
  // 1. DENSE "三横五纵" NAXI STONE VILLAGE ON THE MUSHROOM ROCK MONOLITH!
  //    Aligned strictly in the monolith's natural rotated grid & clear of every stone alley!
  // =========================================================================
  const monoAng = 0.24;
  const mCos = Math.cos(monoAng), mSin = Math.sin(monoAng);
  const monoToWorld = (u, v) => [-2.0 + u * mCos + v * mSin, -3.0 - u * mSin + v * mCos];

  // Blocks between the 3 vertical spine alleys (u = -11.5, -1.2, +9.5) & 4 horizontal alleys (v = -18.5, -6.0, +6.5, +19.0)
  for (let mv = -30.5; mv <= 28.5; mv += 3.30) {
    for (let mu = -21.5; mu <= 20.5; mu += 3.35) {
      const ju = mu + (rand() - 0.5) * 0.65;
      const jv = mv + (rand() - 0.5) * 0.65;
      const [jx, jz] = monoToWorld(ju, jv);
      const rRock = getMushroomRockNormDist(jx, jz);
      if (rRock > 0.89) continue;
      // Keep every "三横五纵" stone flagstone alley open while packing houses tightly alongside!
      if (isNearLevelRoad(jx, jz, 0.96)) continue;
      if (Math.hypot(jx - anchors.northGate.x, jz - anchors.northGate.z) < 4.0) continue;
      if (Math.hypot(jx - anchors.southGate.x, jz - anchors.southGate.z) < 4.0) continue;
      if (!canPlace(jx, jz, 2.95)) continue;

      const len = 2.95 + rand() * 1.25;
      const wid = 2.05 + rand() * 0.65;
      // Orient every Naxi roof cleanly along the monolith's "三横五纵" axes!
      const yaw = monoAng + (rand() - 0.5) * 0.08 + (rand() < 0.22 ? Math.PI * 0.5 : 0);
      const isCourtyard = rand() < 0.30;

      pushNaxiStoneHouse({
        buckets,
        windowMatrices,
        cx: jx,
        cz: jz,
        len,
        wid,
        yaw,
        floors: rand() < 0.74 ? 2 : 1,
        isCourtyard,
        rand,
      });
      placedCenters.push({ x: jx, z: jz });
      monolithHouses++;

      const hw = len * 0.5, hd = wid * 0.5;
      gisData.buildings.push({
        outer: [
          [jx - hw, jz - hd],
          [jx + hw, jz - hd],
          [jx + hw, jz + hd],
          [jx - hw, jz + hd],
          [jx - hw, jz - hd],
        ],
        cx: jx,
        cz: jz,
      });
    }
  }

  // =========================================================================
  // 2. ROAD-ALIGNED OUTER TERRACE HAMLETS (屋满灿, 南门外, 西梯田, 母牛科, 宝山村)
  //    Aligned cleanly along the real/augmented cliff trails & roads — NEVER random circles!
  // =========================================================================
  const roadLinedHamlets = [
    // South Gate Approach Village Cluster (along the real OSM approach road -11.. -68)
    { pts: [[-10, 42], [-24, 48], [-44, 46], [-66, 52]], spacing: 5.4, offset: 3.8 },
    // North Gate -> Wumancan Hamlet (屋满灿)
    { pts: [[-4, -44], [8, -42], [18, -36], [30, -33]], spacing: 5.2, offset: 3.6 },
    // Western Terrace Trail Hamlets (along -52, 20 -> -54, -8 -> -50, -34 -> -88, -72)
    { pts: [[-52, 22], [-54, -4], [-50, -32], [-68, -56], [-90, -73]], spacing: 6.8, offset: 4.0 },
    // Baoshan Main Village Ridge (宝山村)
    { pts: [[-188, -46], [-208, -52], [-228, -58]], spacing: 5.8, offset: 4.0 },
  ];

  for (const lane of roadLinedHamlets) {
    for (let i = 0; i < lane.pts.length - 1; i++) {
      const [x0, z0] = lane.pts[i], [x1, z1] = lane.pts[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.floor(segLen / lane.spacing));
      const dx = (x1 - x0) / segLen, dz = (z1 - z0) / segLen;
      const nx = -dz, nz = dx;
      const laneYaw = Math.atan2(-dz, dx);

      for (let s = 0; s <= steps; s++) {
        const t = (s + 0.35 + rand() * 0.3) / (steps + 0.6);
        if (t > 0.98) continue;
        const px = THREE.MathUtils.lerp(x0, x1, t);
        const pz = THREE.MathUtils.lerp(z0, z1, t);
        for (const side of [-1, 1]) {
          if (rand() > 0.76) continue;
          const off = lane.offset + rand() * 2.2;
          const hx = px + nx * side * off;
          const hz = pz + nz * side * off;
          if (getMushroomRockNormDist(hx, hz) < 1.30) continue;
          if (isNearLevelRoad(hx, hz, 1.6)) continue;
          const hy = getGroundHeight(hx, hz);
          if (hy < SEA_WATER_Y + 3.0) continue;
          if (!canPlace(hx, hz, 4.4)) continue;

          const len = 3.2 + rand() * 1.4;
          const wid = 2.25 + rand() * 0.75;
          pushNaxiStoneHouse({
            buckets,
            windowMatrices,
            cx: hx,
            cz: hz,
            len,
            wid,
            yaw: laneYaw + (rand() - 0.5) * 0.14,
            floors: rand() < 0.60 ? 2 : 1,
            isCourtyard: rand() < 0.38,
            rand,
          });
          placedCenters.push({ x: hx, z: hz });
          outerHouses++;

          const hw = len * 0.5, hd = wid * 0.5;
          gisData.buildings.push({
            outer: [
              [hx - hw, hz - hd],
              [hx + hw, hz - hd],
              [hx + hw, hz + hd],
              [hx - hw, hz + hd],
              [hx - hw, hz - hd],
            ],
            cx: hx,
            cz: hz,
          });
        }
      }
    }
  }

  // 3. Build Fortress Ramparts, North/South Stone Gates, Cliff Viewing Decks & Jinsha Ferry Pier
  pushBaoshanFortressAndHeroLandmarks(buckets, windowMatrices, anchors);

  // =========================================================================
  // MERGE STATIC GEOMETRIES BY MATERIAL (~9 draw calls total!)
  // =========================================================================
  const makeWallMat = (hex, key) =>
    applyBoundaryFade(
      applyArchGroundAOShader(
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.90, metalness: 0.0, flatShading: true }),
        key
      )
    );

  const makeSnowMat = (hex, roughness = 0.90, snowCfg = { pattern: 'roof', coverage: 0.86, threshold: 0.40 }) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.02, flatShading: true }),
      snowCfg
    );

  const materialDefs = {
    stoneWall: makeWallMat('#8c8376', 'bs-stone-wall'),
    stonePlinth: makeSnowMat('#6e685f', 0.93, { pattern: 'roof', coverage: 0.60, threshold: 0.52 }),
    woodChestnut: makeWallMat('#664838', 'bs-wood-chestnut'),
    rammedEarth: makeWallMat('#b89872', 'bs-rammed-earth'),
    plasterWarm: makeWallMat('#e2dbd0', 'bs-plaster-warm'),
    tileDark: makeSnowMat('#4a525c', 0.88),
    tileGrey: makeSnowMat('#5e6670', 0.89),
    tileRidge: makeSnowMat('#3d444d', 0.86),
  };

  let drawCalls = 0;
  for (const [key, list] of Object.entries(buckets)) {
    if (!list || list.length === 0) continue;
    const merged = normalizeAndMerge(list);
    for (const g of list) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, materialDefs[key]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    drawCalls++;
  }

  // Instanced Warm Glowing Naxi Windows (1 draw call!)
  const winNightGlow = { value: 0.0 };
  const winDuskTint = { value: 0.0 };
  const winMat = createAiryNightWindowMaterial(winNightGlow, winDuskTint, 'baoshan-windows-v1');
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
    stoneWall: new THREE.Color('#8c8376'),
    woodChestnut: new THREE.Color('#664838'),
    rammedEarth: new THREE.Color('#b89872'),
    plasterWarm: new THREE.Color('#e2dbd0'),
  };
  const maquetteWall = new THREE.Color('#dfd5c3');
  const maquetteAccent = new THREE.Color('#c8b69c');

  return {
    group,
    stats: {
      buildings: monolithHouses + outerHouses,
      monolithHouses,
      outerHouses,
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
        materialDefs[k].color.copy(baseCol).lerp(k === 'woodChestnut' ? maquetteAccent : maquetteWall, maq * 0.82);
      }
    },
  };
}
