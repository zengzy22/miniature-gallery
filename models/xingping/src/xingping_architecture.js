import * as THREE from 'three';
import { getGroundHeight, getGroundSlope, RIVER_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { applyArchGroundAOShader } from './surface_shaders.js';
import {
  normalizeAndMerge,
  createChineseMattePalette,
  createChineseSweptRoof,
  createPolygonalSweptRoof,
  buildImperialHall,
  buildChinesePaifang,
  buildChineseArchBridge,
  buildWatersidePavilion,
  computePolygonOBB,
} from './chinese_arch.js';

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
 * Resolves exact surveyed GIS coordinates of ALL iconic Xingping & Li River landmarks!
 */
export function resolveXingpingAnchors(gisData) {
  const findLm = (regex, fbX, fbZ) => {
    const lm = (gisData.landmarks || []).find((l) => regex.test(l.name || ''));
    if (lm) return { x: lm.x, z: lm.z };
    return { x: fbX, z: fbZ };
  };

  const huangbu = findLm(/黄布倒影/, -73.36, -48.18);
  const rmb20Water = findLm(/20元/, -60.8, -37.75);
  // Bank terrace just northeast of the water edge overlooking 黄布倒影
  const rmb20 = { x: -57.2, z: -41.5, pierX: rmb20Water.x, pierZ: rmb20Water.z };
  const oldtown = findLm(/兴坪古镇/, 43.89, 62.5);
  const houshan = findLm(/后山/, 52.02, -29.38);

  // Historic Stone Archway welcoming visitors along the road from Xingping Pier into Old Street
  const paifang = { x: 25.0, z: 57.5 };
  // Xingping Ancient Town riverside bamboo-raft & ferry pier
  const pier = { x: 9.2, z: 51.5 };
  // Laozhai Mountain (老寨山) dramatic 392m Karst peak overlooking the Li River S-bend
  const laozhai = { x: -12.0, z: 129.0 };
  // Surveyed road-creek crossing across Xingping Creek (兴坪古石拱桥)
  const bridgeMain = { x: 88.1, z: 17.5 };
  // Northern creek footbridge leading directly into Xingping Ancient Town
  const bridgeTown = { x: 40.5, z: 27.5 };

  return {
    huangbu,
    rmb20,
    oldtown,
    houshan,
    paifang,
    pier,
    laozhai,
    bridgeMain,
    bridgeTown,
    clearZones: [
      { x: oldtown.x, z: oldtown.z, r: 9.5 },
      { x: paifang.x, z: paifang.z, r: 5.5 },
      { x: rmb20.x, z: rmb20.z, r: 8.5 },
      { x: rmb20Water.x, z: rmb20Water.z, r: 6.5 },
      { x: pier.x, z: pier.z, r: 6.5 },
      { x: laozhai.x, z: laozhai.z, r: 7.0 },
      { x: bridgeMain.x, z: bridgeMain.z, r: 7.0 },
      { x: bridgeTown.x, z: bridgeTown.z, r: 5.5 },
    ],
  };
}

function makeRotatedRectRing(cx, cz, len, wid, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const hl = len * 0.5, hw = wid * 0.5;
  const corners = [
    [-hl, -hw],
    [hl, -hw],
    [hl, hw],
    [-hl, hw],
    [-hl, -hw],
  ];
  return corners.map(([lx, lz]) => [
    +(cx + lx * c - lz * s).toFixed(2),
    +(cz + lx * s + lz * c).toFixed(2),
  ]);
}

/**
 * Synthesizes ~195–230 authentic Ming/Qing Guibei (桂北) courtyard houses & shophouses
 * strictly locked along surveyed OSM streets & alleys around 兴坪古镇 (44,63) and riverside hamlets!
 * MUST be called AFTER setDEMData & buildSpatialMask, and BEFORE buildBuildingContactAO so every
 * synthesized building gets crisp Contact AO and never overlaps roads, water, or steep Karst cliffs!
 */
export function synthesizeXingpingBuildings(gisData, spatialMask, anchors) {
  const rand = mulberry32(20260720);
  const bnds = gisData.meta?.bounds || { minX: -250, maxX: 250, minZ: -200, maxZ: 200 };
  if (!Array.isArray(gisData.buildings)) gisData.buildings = [];

  const placed = [];

  // Record existing OSM buildings so synthesized houses never collide with them
  for (const b of gisData.buildings) {
    if (Number.isFinite(b.cx) && Number.isFinite(b.cz)) {
      placed.push({ x: b.cx, z: b.cz, r: Math.max(2.6, Math.sqrt(b.area || 18) * 0.65) });
    }
  }

  const canPlaceHouse = (cx, cz, len, wid, yaw) => {
    if (cx < bnds.minX + 26 || cx > bnds.maxX - 26 || cz < bnds.minZ + 24 || cz > bnds.maxZ - 24) return false;
    // Keep strictly on alluvial town/hamlet ground (never on Karst cliffs!)
    const gy = getGroundHeight(cx, cz);
    if (gy > RIVER_WATER_Y + 6.4) return false;
    const slope = getGroundSlope(cx, cz, 1.8);
    if (slope > 0.34) return false;

    // Check center + all 4 corners + edge midpoints against roads (2), sidewalks (4), water (8), buildings (1), clearZones (16)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hl = len * 0.5 + 0.35, hw = wid * 0.5 + 0.35;
    const probes = [
      [0, 0], [-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw],
      [0, -hw], [0, hw], [-hl, 0], [hl, 0],
    ];
    for (const [lx, lz] of probes) {
      const px = cx + lx * c - lz * s;
      const pz = cz + lx * s + lz * c;
      const f = spatialMask.getFlags(px, pz);
      if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) return false;
      if (Math.abs(getGroundHeight(px, pz) - gy) > 1.35) return false;
    }

    // Check against previously placed houses using bounding circle clearance
    const rad = Math.hypot(len, wid) * 0.44;
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      const minD = rad + p.r;
      const dx = cx - p.x, dz = cz - p.z;
      if (dx * dx + dz * dz < minD * minD) return false;
    }
    return true;
  };

  const commitHouse = (cx, cz, len, wid, yaw, styleKind, isShophouse, zone) => {
    const outer = makeRotatedRectRing(cx, cz, len, wid, yaw);
    const floors = isShophouse ? (rand() < 0.72 ? 2 : 1) : (rand() < 0.48 ? 2 : 1);
    const wallH = floors === 2 ? 2.15 + rand() * 0.48 : 1.32 + rand() * 0.34;
    const roofH = 0.85 + wid * 0.16 + rand() * 0.18;
    const rec = {
      cx: +cx.toFixed(2),
      cz: +cz.toFixed(2),
      area: +(len * wid).toFixed(1),
      h: +(wallH + roofH).toFixed(2),
      wallH,
      roofH,
      len,
      wid,
      yaw,
      floors,
      styleKind,     // 'brick' | 'plaster' | 'mixed'
      isShophouse,
      hasMatou: isShophouse ? rand() < 0.68 : rand() < 0.42,
      hasLanterns: isShophouse && rand() < 0.78,
      zone,
      synthesized: true,
      outer,
      holes: [],
    };
    gisData.buildings.push(rec);
    spatialMask.stampBuildingFootprint(outer, 0.35);
    placed.push({ x: cx, z: cz, r: Math.hypot(len, wid) * 0.44 });
    return rec;
  };

  const synthesized = [];

  // Phase 1: Walk real surveyed OSM alleys (`sidewalks`) & streets (`roads`) to lock shophouses right onto street fronts!
  const allPaths = [
    ...(gisData.sidewalks || []).map((p) => ({ poly: p, isAlley: true })),
    ...(gisData.roads || []).map((p) => ({ poly: p, isAlley: false })),
  ];

  // Prioritize paths near Xingping Ancient Town core first so the historic town heart is rich & cohesive!
  const pathCenter = (ring) => {
    let sx = 0, sz = 0;
    for (const [x, z] of ring) { sx += x; sz += z; }
    return [sx / ring.length, sz / ring.length];
  };
  allPaths.sort((a, b) => {
    const [ax, az] = pathCenter(a.poly.outer || [[0, 0]]);
    const [bx, bz] = pathCenter(b.poly.outer || [[0, 0]]);
    const da = Math.hypot(ax - anchors.oldtown.x, az - anchors.oldtown.z);
    const db = Math.hypot(bx - anchors.oldtown.x, bz - anchors.oldtown.z);
    return da - db;
  });

  for (const entry of allPaths) {
    if (synthesized.length >= 210) break;
    const ring = entry.poly.outer;
    if (!ring || ring.length < 4) continue;

    // Sample only the first half of the polygon perimeter (buffered road polygons run forward + back)
    const maxEdge = Math.max(2, Math.floor(ring.length * 0.52));
    for (let i = 0; i < maxEdge && synthesized.length < 210; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 2.2) continue;

      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const distTown = Math.hypot(mx - anchors.oldtown.x, mz - anchors.oldtown.z);
      const distRmb = Math.hypot(mx - anchors.rmb20.x, mz - anchors.rmb20.z);

      // Focus authentic clusters around Xingping Ancient Town + riverside hamlets + fisherman cottages near 20-RMB!
      const inTownCore = distTown < 68;
      const inTownOuter = distTown < 122 && mx > 5 && mz > -18 && mz < 118;
      const inRmbHamlet = distRmb < 52 && distRmb > 11;
      if (!inTownCore && !inTownOuter && !inRmbHamlet) continue;

      const ux = (bx - ax) / segLen;
      const uz = (bz - az) / segLen;
      const nx = -uz;
      const nz = ux;
      const yaw = Math.atan2(uz, ux);

      const step = inTownCore ? 4.4 : 6.4;
      const count = Math.max(1, Math.floor(segLen / step));

      for (let k = 0; k < count && synthesized.length < 210; k++) {
        const t = (k + 0.5) / count;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;

        for (const side of [-1, 1]) {
          if (synthesized.length >= 210) break;
          if (!inTownCore && rand() < 0.42) continue;

          const len = inTownCore ? 3.2 + rand() * 2.4 : 2.9 + rand() * 2.0;
          const wid = inTownCore ? 2.2 + rand() * 1.4 : 2.1 + rand() * 1.2;
          const offset = (entry.isAlley ? 1.55 : 2.2) + wid * 0.52 + rand() * 0.45;
          const cx = px + nx * side * offset;
          const cz = pz + nz * side * offset;

          if (!canPlaceHouse(cx, cz, len, wid, yaw)) continue;
          const stylePick = rand();
          const styleKind = stylePick < 0.46 ? 'brick' : stylePick < 0.80 ? 'plaster' : 'mixed';
          const isShophouse = inTownCore && (entry.isAlley || distTown < 42);
          const rec = commitHouse(
            cx, cz, len, wid, yaw, styleKind, isShophouse,
            inTownCore ? 'oldtown' : inRmbHamlet ? 'rmb20_hamlet' : 'village'
          );
          synthesized.push(rec);
        }
      }
    }
  }

  // Phase 2: Fill second-row Ming/Qing courtyard clusters behind Old Street inside Xingping town peninsula
  // so the ancient town reads as a lush, tightly-knit historic quarter of interlocking grey-tile roofs!
  const townGridCenters = [
    [anchors.oldtown.x, anchors.oldtown.z, 54, 0.08],
    [anchors.oldtown.x + 42, anchors.oldtown.z + 4, 42, -0.05],
    [anchors.oldtown.x + 82, anchors.oldtown.z + 2, 36, 0.12],
  ];
  for (const [gx, gz, rad, baseYaw] of townGridCenters) {
    for (let tries = 0; tries < 260 && synthesized.length < 235; tries++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * rad;
      const cx = gx + Math.cos(ang) * dist;
      const cz = gz + Math.sin(ang) * dist;
      const yaw = baseYaw + (rand() < 0.5 ? 0 : Math.PI * 0.5) + (rand() - 0.5) * 0.18;
      const len = 3.1 + rand() * 2.5;
      const wid = 2.2 + rand() * 1.4;
      if (!canPlaceHouse(cx, cz, len, wid, yaw)) continue;
      const stylePick = rand();
      const styleKind = stylePick < 0.48 ? 'brick' : stylePick < 0.82 ? 'plaster' : 'mixed';
      const rec = commitHouse(cx, cz, len, wid, yaw, styleKind, dist < 32 && rand() < 0.65, 'courtyard');
      synthesized.push(rec);
    }
  }

  return synthesized;
}

/**
 * Builds Museum-Grade 1:1 Xingping Ancient Town (兴坪古镇) Ming/Qing Guibei Architecture & Landmarks:
 *  - ~195–235 surveyed-road-locked Ming/Qing Guibei courtyard houses & shophouses (merged by material!)
 *  - 兴坪古戏台 & 关帝庙 (Qing-era Ancient Opera Stage & Guandi Temple) at (43.89, 62.5)
 *  - 兴坪古镇石牌坊 (Historic Stone Archway) at old street entrance
 *  - 20元人民币观景台 & 朝板山码头 (20-RMB Viewpoint Stone Terrace, Viewing Pavilion & Bamboo-Raft Pier) at (-61, -38)
 *  - 老寨山友好亭 (Laozhai Mountain Summit Hexagonal Pavilion & Winding Stone Stairway) at (-12, 129)
 *  - 兴坪古石拱桥 (Xingping Stone Arch Bridges across Xingping Creek)
 */
export function buildXingpingArchitecture(scene, gisData, spatialMask, anchors) {
  const group = new THREE.Group();
  group.name = 'XingpingArchitecture';
  const rand = mulberry32(20260721);

  const pal = createChineseMattePalette(applySnowCoating);

  // Authentic Guibei (桂北) Vernacular Matte Materials with Building-to-Ground Contact AO!
  const makeGuibeiMat = (hex, opts = {}) => {
    const raw = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: opts.roughness ?? 0.93,
      metalness: opts.metalness ?? 0.0,
      flatShading: opts.flatShading ?? true,
    });
    if (opts.archAO !== false) {
      applyArchGroundAOShader(raw, {
        aoHeight: opts.aoHeight ?? 2.2,
        aoStrength: opts.aoStrength ?? 0.34,
        grainAmp: opts.grainAmp ?? 0.06,
      });
    }
    return applySnowCoating(raw, {
      pattern: opts.pattern || 'roof',
      coverage: opts.coverage ?? 0.88,
      threshold: opts.threshold ?? 0.34,
    });
  };

  const matGreyBrick = makeGuibeiMat('#7f878e', { roughness: 0.94, threshold: 0.44 });      // 桂北风化青砖
  const matWarmBrick = makeGuibeiMat('#8f9496', { roughness: 0.94, threshold: 0.44 });      // 浅青灰砖
  const matLimePlaster = makeGuibeiMat('#e8e0cf', { roughness: 0.94, threshold: 0.48 });    // 温润老石灰粉墙
  const matTimber = makeGuibeiMat('#634736', { roughness: 0.92, threshold: 0.50 });         // 深栗木质铺面与梁柱
  const matSmallTile = makeGuibeiMat('#5f6d7c', { roughness: 0.92, threshold: 0.24 });      // 小青瓦黛蓝坡顶
  const matBluestone = makeGuibeiMat('#959fa6', { roughness: 0.93, threshold: 0.42 });      // 青石台基与石阶
  const matCrimson = makeGuibeiMat('#c45444', { roughness: 0.91, threshold: 0.52 });        // 朱红古建庙柱
  const matGold = makeGuibeiMat('#e8c464', { roughness: 0.85, metalness: 0.03, threshold: 0.56 });
  const matWarmWin = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#6b4e38',
      emissive: '#ffbe58',
      emissiveIntensity: 0.12,
      roughness: 0.86,
      metalness: 0.0,
    })
  );
  const matLanternRed = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#d9483b',
      emissive: '#ff6438',
      emissiveIntensity: 0.25,
      roughness: 0.82,
      metalness: 0.0,
    })
  );

  // Buckets for ultra-low-draw-call merged town architecture (~9 draw calls for 220+ houses!)
  const buckets = {
    stone: [],
    greyBrick: [],
    warmBrick: [],
    plaster: [],
    timber: [],
    tile: [],
    winGlow: [],
    lantern: [],
  };

  const pushGeo = (bucket, geo, cx, cy, cz, yaw = 0) => {
    if (yaw !== 0) geo.rotateY(-yaw);
    geo.translate(cx, cy, cz);
    bucket.push(geo);
  };

  /**
   * Adds one bespoke Guibei (桂北) Ming/Qing courtyard house or shophouse into the merged buckets!
   */
  const addGuibeiHouse = (b) => {
    const cx = b.cx, cz = b.cz;
    const len = b.len, wid = b.wid, yaw = b.yaw;
    const wallH = b.wallH, roofH = b.roofH;
    const gy = getGroundHeight(cx, cz);

    // 1. Grounded Bluestone plinth (extends -0.75u down into terrain so sloped houses NEVER float!)
    const plinthH = 0.92;
    const plinth = new THREE.BoxGeometry(len + 0.26, plinthH, wid + 0.26);
    plinth.translate(0, plinthH * 0.5 - 0.65, 0);
    pushGeo(buckets.stone, plinth, cx, gy, cz, yaw);

    const baseY = gy + 0.27;

    // 2. Main Wall Body: Weathered Grey-Brick (青砖) or Warm Aged Lime-Plaster (粉墙)
    if (b.styleKind === 'mixed' && b.floors === 2) {
      // Authentic Guibei 2-storey shophouse: grey-brick lower floor + lime-plaster upper floor!
      const lowH = wallH * 0.52;
      const hiH = wallH - lowH;
      const g1 = new THREE.BoxGeometry(len, lowH, wid);
      g1.translate(0, lowH * 0.5, 0);
      pushGeo(buckets.greyBrick, g1, cx, baseY, cz, yaw);
      const g2 = new THREE.BoxGeometry(len * 0.98, hiH, wid * 0.98);
      g2.translate(0, lowH + hiH * 0.5, 0);
      pushGeo(buckets.plaster, g2, cx, baseY, cz, yaw);
    } else {
      const wallBucket =
        b.styleKind === 'brick'
          ? (rand() < 0.55 ? buckets.greyBrick : buckets.warmBrick)
          : buckets.plaster;
      const body = new THREE.BoxGeometry(len, wallH, wid);
      body.translate(0, wallH * 0.5, 0);
      pushGeo(wallBucket, body, cx, baseY, cz, yaw);
    }

    // 3. Dark Chestnut Timber Shopfront Frame (木质铺面) + Glowing Lattice Windows!
    const frontH = b.floors === 2 ? wallH * 0.46 : wallH * 0.72;
    for (const faceZ of [1, -1]) {
      if (faceZ === -1 && !b.isShophouse) continue;
      const zOff = faceZ * (wid * 0.5 + 0.03);
      // Horizontal timber lintel beam + lower wooden shop panel
      const lintel = new THREE.BoxGeometry(len * 0.96, 0.11, 0.10);
      lintel.translate(0, frontH, zOff);
      pushGeo(buckets.timber, lintel, cx, baseY, cz, yaw);

      // Vertical timber shopfront pillars
      const bays = Math.max(2, Math.min(4, Math.round(len / 1.35)));
      for (let i = 0; i <= bays; i++) {
        const px = -len * 0.45 + (i / bays) * len * 0.90;
        const post = new THREE.BoxGeometry(0.09, frontH, 0.09);
        post.translate(px, frontH * 0.5, zOff);
        pushGeo(buckets.timber, post, cx, baseY, cz, yaw);
      }

      // Glowing warm interior shopfront & upper lattice windows
      const winW = len * 0.68;
      const winH = frontH * 0.52;
      const win = new THREE.BoxGeometry(winW, winH, 0.05);
      win.translate(0, frontH * 0.56, zOff - faceZ * 0.015);
      pushGeo(buckets.winGlow, win, cx, baseY, cz, yaw);

      if (b.floors === 2) {
        const upWin = new THREE.BoxGeometry(len * 0.54, wallH * 0.22, 0.05);
        upWin.translate(0, wallH * 0.74, zOff - faceZ * 0.015);
        pushGeo(buckets.winGlow, upWin, cx, baseY, cz, yaw);

        // Projecting wooden balcony eave strip (二层挑檐)
        const midEave = new THREE.BoxGeometry(len + 0.34, 0.09, 0.36);
        midEave.translate(0, frontH + 0.06, faceZ * (wid * 0.5 + 0.16));
        pushGeo(buckets.tile, midEave, cx, baseY, cz, yaw);
      }

      // Warm Hanging Red Lanterns under Xingping Old Street shopfront eaves!
      if (b.hasLanterns && faceZ === 1) {
        const lCount = len > 4.2 ? 2 : 1;
        for (let li = 0; li < lCount; li++) {
          const lx = lCount === 2 ? (li === 0 ? -len * 0.30 : len * 0.30) : 0;
          const lant = new THREE.SphereGeometry(0.115, 7, 5);
          lant.scale(0.88, 1.18, 0.88);
          lant.translate(lx, frontH - 0.14, wid * 0.5 + 0.24);
          pushGeo(buckets.lantern, lant, cx, baseY, cz, yaw);
        }
      }
    }

    // 4. Upturned Chinese Small-Grey-Tile Pitched Roof (小青瓦硬山顶 / 悬山顶!)
    const roof = createChineseSweptRoof(len + 0.38, wid + 0.72, roofH, {
      xieshan: false,
      ridgeFrac: 0.94,
      lift: roofH * 0.18,
      flare: 0.08,
      segU: 4,
      segT: 4,
    });
    roof.roofGeo.translate(0, wallH - 0.04, 0);
    pushGeo(buckets.tile, roof.roofGeo, cx, baseY, cz, yaw);
    if (roof.ridgeGeo) roof.ridgeGeo.dispose();

    // 5. Iconic Guibei Stepped Gable Fire Walls (马头墙 / 封火墙!)
    if (b.hasMatou) {
      const gableBucket = b.styleKind === 'plaster' ? buckets.plaster : buckets.warmBrick;
      const steps = b.floors === 2 ? 3 : 2;
      for (const sgnX of [-1, 1]) {
        const gx = sgnX * (len * 0.5 + 0.06);
        for (let st = 0; st < steps; st++) {
          const f = st / steps;
          const spanZ = (wid + 0.44) * (1 - f * 0.62);
          const topY = wallH + 0.22 + f * (roofH + 0.28);
          const seg = new THREE.BoxGeometry(0.17, topY, spanZ);
          seg.translate(gx, topY * 0.5, 0);
          pushGeo(gableBucket, seg, cx, baseY, cz, yaw);

          const cap = new THREE.BoxGeometry(0.32, 0.11, spanZ + 0.18);
          cap.translate(gx, topY + 0.05, 0);
          pushGeo(buckets.tile, cap, cx, baseY, cz, yaw);
        }
      }
    }
  };

  // Build ALL synthesized + existing OSM buildings in unified authentic Guibei Ming/Qing style!
  let houseCount = 0;
  for (const b of gisData.buildings || []) {
    if (b.synthesized) {
      addGuibeiHouse(b);
      houseCount++;
    } else if (b.outer && b.outer.length >= 4) {
      const obb = computePolygonOBB(b.outer);
      if (!obb || obb.len < 1.2 || obb.width < 1.0) continue;
      // Subdivide overly long OSM footprint into charming Ming/Qing merchant hall proportions
      const len = Math.min(11.5, Math.max(2.8, obb.len));
      const wid = Math.min(6.2, Math.max(2.2, obb.width));
      addGuibeiHouse({
        cx: obb.cx,
        cz: obb.cz,
        len,
        wid,
        yaw: obb.yaw,
        floors: 2,
        wallH: 2.35,
        roofH: 1.25,
        styleKind: 'mixed',
        isShophouse: true,
        hasMatou: true,
        hasLanterns: true,
      });
      houseCount++;
    }
  }

  // Merge all village building buckets into 8 crisp draw calls!
  const addMerged = (bucket, mat, cast = true) => {
    const geo = normalizeAndMerge(bucket);
    for (const g of bucket) g.dispose();
    if (geo) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      group.add(m);
    }
  };
  addMerged(buckets.stone, matBluestone, true);
  addMerged(buckets.greyBrick, matGreyBrick, true);
  addMerged(buckets.warmBrick, matWarmBrick, true);
  addMerged(buckets.plaster, matLimePlaster, true);
  addMerged(buckets.timber, matTimber, true);
  addMerged(buckets.tile, matSmallTile, true);
  addMerged(buckets.winGlow, matWarmWin, false);
  addMerged(buckets.lantern, matLanternRed, false);

  // =========================================================================
  // HERO LANDMARKS (AT EXACT SURVEYED GIS COORDINATES!)
  // =========================================================================
  const heroMats = {
    marble: matBluestone,
    bluestone: matBluestone,
    cityBrick: matGreyBrick,
    plasterWhite: matLimePlaster,
    crimson: matCrimson,
    woodChestnut: matTimber,
    teal: pal.teal,
    gold: matGold,
    roof: matSmallTile,
    ridge: matBluestone,
    inkTile: matSmallTile,
    glow: matWarmWin,
  };

  // 1. 兴坪古戏台 & 关帝庙 (Qing-era Ancient Opera Stage & Guandi Temple) at (43.89, 62.5)
  {
    const ot = anchors.oldtown;
    const gy = getGroundHeight(ot.x, ot.z);
    const complex = new THREE.Group();
    complex.position.set(ot.x, gy, ot.z);
    complex.rotation.y = 0.22;

    // Bluestone courtyard plaza foundation (extends down into terrain)
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.95, 13.5), matBluestone);
    plaza.position.y = -0.25;
    plaza.receiveShadow = true;
    complex.add(plaza);

    // Main Qing-era Guandi Temple Hall (关帝庙大殿 — double-eave flying roof!)
    const temple = buildImperialHall({
      len: 8.6,
      width: 5.2,
      plinthH: 0.48,
      wallH: 2.35,
      roofH: 1.95,
      doubleEave: true,
      xieshan: true,
      hasStairs: true,
      hasPlaque: true,
      mats: heroMats,
    });
    temple.position.set(0, 0.22, -2.6);
    complex.add(temple);

    // Facing Qing-era Ancient Opera Stage (兴坪古戏台 — open timber stage with upturned eaves!)
    const stage = buildWatersidePavilion({
      len: 5.8,
      width: 3.6,
      deckY: 0.85,
      mats: { ...heroMats, marble: matBluestone, crimson: matCrimson, roof: matSmallTile },
    });
    stage.position.set(0, 0.22, 3.6);
    stage.rotation.y = Math.PI;
    complex.add(stage);

    // Opera stage carved timber backdrop screen (戏台屏风)
    const screen = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.45, 0.22), matTimber);
    screen.position.set(0, 1.82, 4.55);
    screen.castShadow = true;
    complex.add(screen);

    // Glowing festive red lanterns framing the Opera Stage & Temple eaves!
    const lGeo = new THREE.SphereGeometry(0.18, 8, 6);
    lGeo.scale(0.9, 1.2, 0.9);
    for (const [lx, ly, lz] of [
      [-2.4, 2.55, 2.0], [2.4, 2.55, 2.0],
      [-3.4, 2.75, -0.1], [3.4, 2.75, -0.1],
      [-1.2, 2.75, -0.1], [1.2, 2.75, -0.1],
    ]) {
      const m = new THREE.Mesh(lGeo, matLanternRed);
      m.position.set(lx, ly, lz);
      complex.add(m);
    }

    group.add(complex);
  }

  // 2. 兴坪古镇石牌坊 & 石板老街门楼 (Historic Stone Archway) at (25.0, 57.5)
  {
    const pf = anchors.paifang;
    const gy = getGroundHeight(pf.x, pf.z);
    const archway = buildChinesePaifang({
      bays: 3,
      width: 6.4,
      height: 3.85,
      mats: { ...heroMats, crimson: matBluestone, teal: matGreyBrick },
    });
    archway.position.set(pf.x, gy + 0.08, pf.z);
    archway.rotation.y = Math.PI * 0.42;
    group.add(archway);
  }

  // 3. 20元人民币观景台 & 朝板山码头 (20-RMB Viewpoint Stone Terrace & Bamboo-Raft Pier) at (-61, -38)
  {
    const vp = anchors.rmb20;
    const gy = getGroundHeight(vp.x, vp.z);
    const viewGroup = new THREE.Group();
    viewGroup.position.set(vp.x, gy, vp.z);
    // Face southwest directly toward 黄布倒影 (-73.4, -48.2) & the 20-RMB Karst peaks!
    const viewYaw = Math.atan2(anchors.huangbu.x - vp.x, anchors.huangbu.z - vp.z);
    viewGroup.rotation.y = viewYaw;

    // Stepped bluestone viewing terrace
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.35, 5.2), matBluestone);
    deck.position.set(0, -0.42, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    viewGroup.add(deck);

    // Classic viewing pavilion (观景亭) on the terrace
    const pav = buildWatersidePavilion({
      len: 4.4,
      width: 2.9,
      deckY: 0.42,
      mats: { ...heroMats, marble: matBluestone, crimson: matTimber, roof: matSmallTile },
    });
    pav.position.set(-1.3, 0.22, -0.4);
    viewGroup.add(pav);

    // Iconic 20-RMB Scenic Stone Stele (20元背景打卡石碑!)
    const steleBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.75), matBluestone);
    steleBase.position.set(2.3, 0.42, 1.1);
    const steleBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.55, 0.32), matLimePlaster);
    steleBody.position.set(2.3, 1.28, 1.1);
    steleBody.castShadow = true;
    const steleCap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.24, 0.48), matSmallTile);
    steleCap.position.set(2.3, 2.12, 1.1);
    viewGroup.add(steleBase, steleBody, steleCap);

    // Cantilevered Wooden Bamboo-Raft Pier jutting out over the Li River toward (-60.8, -37.75)!
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 7.6), matTimber);
    pierDeck.position.set(0.4, RIVER_WATER_Y - gy + 0.34, 5.4);
    pierDeck.castShadow = true;
    pierDeck.receiveShadow = true;
    viewGroup.add(pierDeck);

    // Timber pier pilings anchored into riverbed
    const pileGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.6, 6);
    for (const px of [-0.95, 0.95]) {
      for (const pz of [2.6, 4.6, 6.6, 8.6]) {
        const pile = new THREE.Mesh(pileGeo, matTimber);
        pile.position.set(0.4 + px, RIVER_WATER_Y - gy - 0.35, pz);
        viewGroup.add(pile);
      }
    }
    group.add(viewGroup);
  }

  // 4. 兴坪古镇游船码头 (Xingping Ancient Town Wooden Pier) at (9.2, 51.5)
  {
    const pr = anchors.pier;
    const gy = getGroundHeight(pr.x, pr.z);
    const pierGroup = new THREE.Group();
    pierGroup.position.set(pr.x, RIVER_WATER_Y, pr.z);
    pierGroup.rotation.y = -0.35;

    const stoneRamp = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.95, 4.2), matBluestone);
    stoneRamp.position.set(2.6, (gy - RIVER_WATER_Y) * 0.5, 0);
    stoneRamp.receiveShadow = true;
    const woodJetty = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.18, 2.6), matTimber);
    woodJetty.position.set(-2.4, 0.34, 0);
    woodJetty.castShadow = true;
    woodJetty.receiveShadow = true;
    pierGroup.add(stoneRamp, woodJetty);

    const pileGeo = new THREE.CylinderGeometry(0.11, 0.12, 1.5, 6);
    for (const px of [-5.4, -3.4, -1.4]) {
      for (const pz of [-1.05, 1.05]) {
        const p = new THREE.Mesh(pileGeo, matTimber);
        p.position.set(px, -0.32, pz);
        pierGroup.add(p);
      }
    }
    group.add(pierGroup);
  }

  // 5. 老寨山友好亭 (Laozhai Mountain Summit Hexagonal Pavilion & Winding Stone Stairway) at (-12.0, 129.0)
  {
    const lz = anchors.laozhai;
    const peakY = getGroundHeight(lz.x, lz.z);
    const pavGroup = new THREE.Group();
    pavGroup.position.set(lz.x, peakY, lz.z);

    // Tall octagonal bluestone cliff base anchored deep into Karst summit!
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.6, 2.8, 6), matBluestone);
    base.position.y = -0.75;
    base.castShadow = true;
    base.receiveShadow = true;
    pavGroup.add(base);

    // 6 Crimson summit columns
    const colGeo = new THREE.CylinderGeometry(0.13, 0.15, 2.35, 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(colGeo, matCrimson);
      col.position.set(Math.cos(a) * 2.15, 0.65 + 1.18, Math.sin(a) * 2.15);
      col.castShadow = true;
      pavGroup.add(col);
    }

    // Double-eave Hexagonal Swept Roof (重檐六角攒尖友好亭!)
    const lowerRoof = createPolygonalSweptRoof(6, 3.55, 1.85, 1.35, { lift: 0.38, flare: 0.20, finial: false });
    const lrMesh = new THREE.Mesh(lowerRoof.roofGeo, matSmallTile);
    lrMesh.position.y = 2.85;
    lrMesh.castShadow = true;
    pavGroup.add(lrMesh);

    const upperCore = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.48, 1.05, 6), matWarmWin);
    upperCore.position.y = 4.05;
    pavGroup.add(upperCore);

    const upperRoof = createPolygonalSweptRoof(6, 2.75, 0.08, 1.85, { lift: 0.44, flare: 0.22, finial: true });
    const urMesh = new THREE.Mesh(upperRoof.roofGeo, matSmallTile);
    urMesh.position.y = 4.42;
    urMesh.castShadow = true;
    pavGroup.add(urMesh);
    if (upperRoof.finialGeo) {
      const fin = new THREE.Mesh(upperRoof.finialGeo, matGold);
      fin.position.y = 4.42;
      pavGroup.add(fin);
    }
    group.add(pavGroup);

    // Winding Stone Mountain Stairway (老寨山登山石阶) descending north toward Xingping town!
    const stairBucket = [];
    const stairSteps = 28;
    for (let s = 1; s <= stairSteps; s++) {
      const t = s / stairSteps;
      const sx = lz.x + t * 24.0 + Math.sin(t * Math.PI * 2.5) * 3.8;
      const sz = lz.z - t * 40.0;
      const sy = getGroundHeight(sx, sz);
      const step = new THREE.BoxGeometry(1.55, 0.55, 1.55);
      step.rotateY(t * 0.8);
      step.translate(sx, sy - 0.12, sz);
      stairBucket.push(step);
    }
    addMerged(stairBucket, matBluestone, true);
  }

  // 6. 兴坪古石拱桥 (Two Graceful Chinese Stone Arch Bridges across Xingping Creek!)
  {
    // Main 3-arch stone bridge at the exact surveyed road-creek crossing (88.1, 17.5)
    const br1 = buildChineseArchBridge({
      length: 13.5,
      width: 2.9,
      arches: 3,
      archHeight: 1.55,
      covered: false,
      mats: { ...heroMats, marble: matBluestone },
    });
    br1.position.set(anchors.bridgeMain.x, RIVER_WATER_Y + 0.06, anchors.bridgeMain.z);
    br1.rotation.y = 1.32;
    group.add(br1);

    // Charming single-arch covered wind-rain footbridge (兴坪风雨古桥) at northern town entrance (40.5, 27.5)
    const br2 = buildChineseArchBridge({
      length: 9.8,
      width: 2.3,
      arches: 1,
      archHeight: 1.35,
      covered: true,
      mats: { ...heroMats, marble: matBluestone, crimson: matTimber, roof: matSmallTile },
    });
    br2.position.set(anchors.bridgeTown.x, RIVER_WATER_Y + 0.06, anchors.bridgeTown.z);
    br2.rotation.y = 1.38;
    group.add(br2);
  }

  scene.add(group);

  return {
    group,
    stats: {
      buildings: houseCount,
      landmarks: 7,
    },
    update(dt, state) {
      const night = state.nightFactor;
      matWarmWin.emissiveIntensity = 0.12 + night * 2.15;
      matLanternRed.emissiveIntensity = 0.25 + night * 2.45;
    },
  };
}
