import * as THREE from 'three';
import { getGroundHeight, gisPolyToShape } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import {
  normalizeAndMerge,
  createCurvedConicalRoof,
  createChineseSweptRoof,
  createPolygonalSweptRoof,
  buildMarbleBalustradeRing,
  buildImperialStairway,
  buildCircularDougongRing,
  buildLingxingGate,
  buildImperialHall,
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
 * Resolves exact 1:1 local coordinates of Temple of Heaven's sacred north-south axis & imperial complexes
 * directly from fetched OSM landmarks/buildings (with verified GPS fallback!).
 */
export function resolveTiantanAnchors(gisData) {
  const findPt = (regex, fbX, fbZ) => {
    const bl = (gisData.buildings || []).find((b) => regex.test(b.name || ''));
    if (bl) return { x: bl.cx, z: bl.cz };
    const lm = (gisData.landmarks || []).find((l) => regex.test(l.name || ''));
    if (lm) return { x: lm.x, z: lm.z };
    return { x: fbX, z: fbZ };
  };

  // Exact verified 1:1 WGS-84 coordinates from OSM tiantan_gis.json!
  const qinian = findPt(/^祈年殿$/, -83.7, -12.0);
  const huangqiong = findPt(/^皇穹宇$/, -79.4, 82.5);
  const yuanqiuGate = findPt(/^圆丘门$/, -79.3, 97.5);
  const huanqiu = { x: yuanqiuGate.x, z: yuanqiuGate.z + 15.5 };
  const zhaigong = findPt(/^无梁殿$|斋宫/, -171.1, 60.3);
  const zhonglou = findPt(/^钟楼$/, -157.6, 51.3);
  const shuanghuan = findPt(/^双环万寿亭$/, -169.0, -11.5);
  const axisX = (qinian.x + huangqiong.x) * 0.5;

  return {
    axisX,
    qinian,
    huangqiong,
    huanqiu,
    zhaigong,
    zhonglou,
    shuanghuan,
    clearZones: [
      { x: qinian.x, z: qinian.z, r: 16.5 },
      { x: huangqiong.x, z: huangqiong.z, r: 11.5 },
      { x: huanqiu.x, z: huanqiu.z, r: 14.5 },
      { x: zhaigong.x, z: zhaigong.z, r: 10.5 },
      { x: shuanghuan.x, z: shuanghuan.z, r: 5.5 },
      { rect: [axisX - 6.5, qinian.z + 10, axisX + 6.5, huangqiong.z - 8] },
    ],
  };
}

/**
 * Builds Museum-Grade 1:1 Temple of Heaven Chinese Imperial Architecture:
 *  - 祈年殿 (3-tier Xumizuo marble altar + 望柱栏板 + 螭首 + 御路丹陛阶 + 24红柱 + 隔扇门窗 + 三重青绿金线斗拱 + 举折瓦垄宝蓝琉璃攒尖顶 + 鎏金宝顶 + 匾额)
 *  - 祈年门 / 皇乾殿 / 祈谷坛东西配殿 / 成贞门 / 七十二长廊
 *  - 丹陛桥 (三路海墁石道 + 汉白玉望柱栏板)
 *  - 皇穹宇 (曲坡瓦垄蓝琉璃攒尖顶 + 斗拱 + 柱廊) + 东西配殿 + 三音石 + 回音壁 + 皇穹宇三券大门
 *  - 圜丘坛 (三层汉白玉圆坛 + 艾叶青石同心九环 + 天心石 + 望柱栏板 + 内圆外方双壝墙 + 八座汉白玉棂星门!)
 *  - 斋宫无梁殿 (翡翠绿重檐庑殿顶 + 拱券) + 钟楼 + 双环万寿亭 (双环八角重檐攒尖顶)
 *  - 双层「天圆地方」人字瓦顶朱红宫墙 + 四向坛门楼 + 200+ OBB精准对齐曲坡飞檐园内古建
 *  - 园外真实北京城市街区 + 严格锁轨灰路车流
 */
export function buildTiantanArchitecture(scene, gisData, spatialMask, anchors) {
  const group = new THREE.Group();
  group.name = 'TiantanArchitecture';
  const rand = mulberry32(14200618);

  const makeMat = (hex, opts = {}) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: opts.roughness ?? 0.84,
        metalness: opts.metalness ?? 0.0,
        flatShading: opts.flatShading ?? true,
      }),
      { pattern: 'roof', coverage: opts.coverage ?? 0.92, threshold: opts.threshold ?? 0.34 }
    );

  // Authentic Ming/Qing Imperial Material Palette — STRICTLY VELVETY MATTE (No shiny/plastic glare!)
  const marbleMat = makeMat('#f3efe6', { roughness: 0.90, metalness: 0.0, threshold: 0.44 });       // 汉白玉 (Matte Carved Marble)
  const bluestoneMat = makeMat('#7f8a94', { roughness: 0.92, metalness: 0.0, threshold: 0.40 });    // 艾叶青石 (Matte Qing-Shi Stone)
  const crimsonMat = makeMat('#b83c34', { roughness: 0.91, metalness: 0.0, threshold: 0.50 });      // 宫廷朱红 (Matte Mineral Vermilion)
  const deepRedMat = makeMat('#8e2d27', { roughness: 0.93, metalness: 0.0, threshold: 0.52 });      // 暗朱红柱廊阴影
  const cobaltTileMat = makeMat('#245391', { roughness: 0.88, metalness: 0.0, threshold: 0.24 });   // 宝蓝哑光琉璃瓦 (祈年殿/皇穹宇)
  const cobaltRidgeMat = makeMat('#3165a8', { roughness: 0.86, metalness: 0.0, threshold: 0.32 });  // 宝蓝哑光正脊/垂脊/吻兽
  const jadeTileMat = makeMat('#2c705b', { roughness: 0.88, metalness: 0.0, threshold: 0.24 });     // 翡翠绿哑光琉璃瓦 (斋宫)
  const imperialGoldTileMat = makeMat('#d4a238', { roughness: 0.86, metalness: 0.0, threshold: 0.26 }); // 明黄哑光琉璃瓦 (双环万寿亭)
  const greyTileMat = makeMat('#5c6570', { roughness: 0.91, metalness: 0.0, threshold: 0.26 });     // 京味哑光灰筒瓦
  const goldMat = makeMat('#e5ba52', { roughness: 0.82, metalness: 0.04, threshold: 0.56 });        // 柔哑矿物质鎏金 (宝顶/和玺金线)
  const tealDouMat = makeMat('#266f70', { roughness: 0.90, metalness: 0.0, threshold: 0.48 });      // 青绿哑光和玺彩画斗拱
  const bronzeMat = makeMat('#5c4f3d', { roughness: 0.86, metalness: 0.05, threshold: 0.50 });      // 哑光古铜 (香炉/古钟)

  const heroNightLights = [];
  const glowLatticeMat = new THREE.MeshStandardMaterial({
    color: '#73533b',
    emissive: '#ffbc54',
    emissiveIntensity: 0.12,
    roughness: 0.88,
    metalness: 0.0,
  });
  heroNightLights.push(glowLatticeMat);

  const sharedMats = (roofMat, ridgeMat = goldMat) => ({
    marble: marbleMat,
    crimson: crimsonMat,
    teal: tealDouMat,
    gold: goldMat,
    glow: glowLatticeMat,
    roof: roofMat,
    ridge: ridgeMat,
  });

  // =========================================================================
  // 1. HERO CENTERPIECE: 祈年殿 (Hall of Prayer for Good Harvests)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getGroundHeight(anchors.qinian.x, anchors.qinian.z);
    g.position.set(anchors.qinian.x, gy, anchors.qinian.z);

    // A. Three-Tier Carved Hanbaiyu Xumizuo Altar (三层汉白玉须弥座祈谷坛)
    const tiers = [
      { r: 7.35, h: 0.62, yBot: 0.0, posts: 44, openArc: 0.19 },
      { r: 6.22, h: 0.58, yBot: 0.62, posts: 36, openArc: 0.22 },
      { r: 5.12, h: 0.58, yBot: 1.20, posts: 32, openArc: 0.25 },
    ];
    for (const t of tiers) {
      // Lower plinth + inset waist (须弥座束腰) + upper overhang cornice
      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(t.r + 0.1, t.r + 0.16, t.h * 0.28, 40), marbleMat);
      baseRing.position.y = t.yBot + t.h * 0.14;
      baseRing.castShadow = true; baseRing.receiveShadow = true;
      const waistRing = new THREE.Mesh(new THREE.CylinderGeometry(t.r - 0.02, t.r + 0.02, t.h * 0.44, 40), marbleMat);
      waistRing.position.y = t.yBot + t.h * 0.5;
      waistRing.castShadow = true; waistRing.receiveShadow = true;
      const topCornice = new THREE.Mesh(new THREE.CylinderGeometry(t.r + 0.06, t.r, t.h * 0.28, 40), marbleMat);
      topCornice.position.y = t.yBot + t.h * 0.86;
      topCornice.castShadow = true; topCornice.receiveShadow = true;
      g.add(baseRing, waistRing, topCornice);

      // Authentic carved marble balustrade posts (望柱) + panels (栏板) + dragon spouts (螭首)!
      buildMarbleBalustradeRing(g, t.r - 0.08, t.yBot + t.h, t.posts, marbleMat, {
        openAngles: [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5],
        openHalfArc: t.openArc,
        railH: 0.26,
        includeChishou: true,
      });
    }

    // Subtle bluestone ceremonial terrace paving ring on top of altar
    const altarTop = 1.78;
    const paving = new THREE.Mesh(new THREE.CylinderGeometry(4.82, 4.82, 0.05, 36), bluestoneMat);
    paving.position.y = altarTop + 0.025;
    paving.receiveShadow = true;
    g.add(paving);

    // B. Four Cardinal Stepped Imperial Marble Stairways (四出陛踏跺 + 南北丹陛雕龙御路!)
    for (let s = 0; s < 4; s++) {
      const ang = (s * Math.PI) / 2; // 0 = South (+Z), PI = North (-Z)
      const isMainAxis = s === 0 || s === 2;
      const st = buildImperialStairway(
        g,
        { width: isMainAxis ? 2.15 : 1.55, height: altarTop, depth: 3.45, steps: 9, hasDanbiRamp: isMainAxis },
        marbleMat,
        isMainAxis ? goldMat : null
      );
      st.position.set(Math.sin(ang) * 6.55, 0, Math.cos(ang) * 6.55);
      st.rotation.y = ang;
      g.add(st);
    }

    // C. Circular Vermilion Hall Core + 24 Eave Columns + Lattice Doors (隔扇门窗) + Gold Plaque!
    const hallH = 2.28;
    const hallCore = new THREE.Mesh(new THREE.CylinderGeometry(2.58, 2.62, hallH, 32), deepRedMat);
    hallCore.position.y = altarTop + hallH * 0.5;
    hallCore.castShadow = true;
    g.add(hallCore);

    // Lower crimson brick wainscoting wall (槛墙)
    const wainscot = new THREE.Mesh(new THREE.CylinderGeometry(2.69, 2.72, 0.62, 32), crimsonMat);
    wainscot.position.y = altarTop + 0.31;
    g.add(wainscot);

    // Glowing golden lattice window drum recessed neatly behind vermilion colonnade!
    const glowDrum = new THREE.Mesh(new THREE.CylinderGeometry(2.66, 2.66, 1.18, 32, 1, true), glowLatticeMat);
    glowDrum.position.y = altarTop + 1.22;
    g.add(glowDrum);

    // 24 Vermilion Eave Columns + Marble Pillar Bases + Lattice Mullions!
    const colBucket = [], baseBucket = [];
    for (let p = 0; p < 24; p++) {
      const a = (p / 24) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Outer veranda column (檐柱)
      const col = new THREE.CylinderGeometry(0.088, 0.098, hallH, 8);
      col.translate(ca * 3.05, altarTop + hallH * 0.5, sa * 3.05);
      colBucket.push(col);
      // Marble drum column base (柱础)
      const cb = new THREE.CylinderGeometry(0.13, 0.15, 0.12, 8);
      cb.translate(ca * 3.05, altarTop + 0.06, sa * 3.05);
      baseBucket.push(cb);
      // Vertical lattice mullion framing the glowing隔扇 doors
      const mul = new THREE.BoxGeometry(0.075, 1.24, 0.09);
      mul.rotateY(-a);
      mul.translate(ca * 2.69, altarTop + 1.22, sa * 2.69);
      colBucket.push(mul);
    }
    const colMesh = new THREE.Mesh(normalizeAndMerge(colBucket), crimsonMat);
    colMesh.castShadow = true; g.add(colMesh);
    for (const x of colBucket) x.dispose();
    const baseMesh = new THREE.Mesh(normalizeAndMerge(baseBucket), marbleMat);
    g.add(baseMesh);
    for (const x of baseBucket) x.dispose();

    // South-facing Imperial Gold-Framed Vertical Plaque ("祈年殿" 御笔金匾!)
    const plFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.88, 0.12), goldMat);
    plFrame.position.set(0, altarTop + 2.25, 3.36);
    const plInner = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.72, 0.14), cobaltTileMat);
    plInner.position.set(0, altarTop + 2.25, 3.37);
    g.add(plFrame, plInner);

    // D. TRIPLE-EAVE CURVED CONICAL COBALT-BLUE GLAZED ROOF (三重檐举折瓦垄宝蓝琉璃攒尖顶!)
    const eaveTiers = [
      { y: altarTop + 2.22, rBot: 4.55, rTop: 2.72, h: 1.25, douR: 3.08, douN: 32, ribs: 40, neckR: 2.65, neckH: 0.72 },
      { y: altarTop + 3.72, rBot: 3.68, rTop: 1.98, h: 1.25, douR: 2.42, douN: 26, ribs: 32, neckR: 1.92, neckH: 0.68 },
      { y: altarTop + 5.15, rBot: 2.78, rTop: 0.18, h: 2.25, douR: 1.78, douN: 20, ribs: 28, neckR: 0, neckH: 0 },
    ];
    for (let ti = 0; ti < eaveTiers.length; ti++) {
      const ev = eaveTiers[ti];
      // Upper clerestory drum wall between tiers (平坐层红墙)
      if (ev.neckH > 0) {
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(ev.neckR, ev.neckR + 0.04, ev.neckH, 28), crimsonMat);
        neck.position.y = ev.y + ev.h * 0.72 + ev.neckH * 0.5;
        neck.castShadow = true;
        g.add(neck);
      }

      // Authentic Qing-Lv & Gold Circular Dougong Bracket Ring right under each eave!
      buildCircularDougongRing(g, ev.douR, ev.y - 0.12, ev.douN, tealDouMat, goldMat, crimsonMat);

      // Clean curved concave roof with razor-thin eave edge (no chunky border rim!)
      const roofGeo = createCurvedConicalRoof(ev.rBot, ev.rTop, ev.h, {
        radialSegs: 64,
        heightSegs: 11,
        sagPow: ti === 2 ? 1.58 : 1.75,
        eaveCurl: 0.16,
        ribCount: ev.ribs,
        ribAmp: 0.014,
        soffitThick: 0.03,
      });
      const roofMesh = new THREE.Mesh(roofGeo, cobaltTileMat);
      roofMesh.position.y = ev.y;
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      g.add(roofMesh);
    }

    // E. Sculpted Tiered Gilded Lotus Finial (鎏金须弥座仰莲宝顶!)
    const finY = altarTop + 7.36;
    const lotusBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.24, 16), cobaltRidgeMat);
    lotusBase.position.y = finY + 0.06;
    const lotusPetals = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.22, 16), goldMat);
    lotusPetals.position.y = finY + 0.26;
    const finNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.24, 14), goldMat);
    finNeck.position.y = finY + 0.46;
    const finOrb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), goldMat);
    finOrb.scale.set(1, 1.38, 1);
    finOrb.position.y = finY + 0.85;
    const finTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 10), goldMat);
    finTip.position.y = finY + 1.38;
    g.add(lotusBase, lotusPetals, finNeck, finOrb, finTip);

    // Pair of bronze ceremonial braziers (鎏金铜炉) flanking the southern stair!
    for (const sgn of [-1, 1]) {
      const censer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.52, 10), bronzeMat);
      censer.position.set(sgn * 2.25, 0.26, 8.85);
      censer.castShadow = true;
      g.add(censer);
    }

    group.add(g);
  }

  // =========================================================================
  // 2. 丹陛桥 (Danbi Bridge — 360m Tri-Lane Sacred White Marble Causeway!)
  // =========================================================================
  {
    const ax = anchors.qinian.x, az = anchors.qinian.z + 17.5;
    const bx = anchors.huangqiong.x, bz = anchors.huangqiong.z - 12.0;
    const dx = bx - ax, dz = bz - az;
    const len = Math.max(20, Math.hypot(dx, dz));
    const yaw = Math.atan2(dx, dz);
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const gy = getGroundHeight(mx, mz);

    const brGroup = new THREE.Group();
    brGroup.position.set(mx, gy, mz);
    brGroup.rotation.y = yaw;

    // Lower crimson brick-arched masonry body + upper Hanbaiyu white marble deck!
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(5.15, 0.48, len), crimsonMat);
    baseWall.position.y = 0.24;
    baseWall.castShadow = true; baseWall.receiveShadow = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.26, len), marbleMat);
    deck.position.y = 0.61;
    deck.castShadow = true; deck.receiveShadow = true;
    brGroup.add(baseWall, deck);

    // Iconic Tri-Lane Paving: Center 神道 (Slightly raised white marble) flanked by 艾叶青石 御道/王道!
    const centerSacred = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, len - 0.4), marbleMat);
    centerSacred.position.y = 0.755;
    brGroup.add(centerSacred);
    for (const sgn of [-1, 1]) {
      const sideLane = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.03, len - 0.4), bluestoneMat);
      sideLane.position.set(sgn * 1.55, 0.745, 0);
      brGroup.add(sideLane);
    }

    // Carved marble curbs + repeating 望柱 balustrade posts along both edges!
    const railBucket = [];
    for (const sgn of [-1, 1]) {
      const curb = new THREE.BoxGeometry(0.22, 0.22, len);
      curb.translate(sgn * 2.52, 0.84, 0);
      railBucket.push(curb);
      const rail = new THREE.BoxGeometry(0.14, 0.09, len);
      rail.translate(sgn * 2.52, 1.06, 0);
      railBucket.push(rail);
      const posts = Math.max(8, Math.floor(len / 2.2));
      for (let i = 0; i <= posts; i++) {
        const pz = -len * 0.5 + (i / posts) * len;
        const post = new THREE.BoxGeometry(0.16, 0.46, 0.16);
        post.translate(sgn * 2.52, 0.96, pz);
        railBucket.push(post);
      }
    }
    const railMesh = new THREE.Mesh(normalizeAndMerge(railBucket), marbleMat);
    railMesh.castShadow = true;
    brGroup.add(railMesh);
    for (const x of railBucket) x.dispose();

    group.add(brGroup);
  }

  // =========================================================================
  // 3. 皇穹宇 & 回音壁 (Imperial Vault of Heaven + Flanking Halls + Echo Wall + Gate!)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getGroundHeight(anchors.huangqiong.x, anchors.huangqiong.z);
    g.position.set(anchors.huangqiong.x, gy, anchors.huangqiong.z);

    // A. Carved Hanbaiyu Circular Xumizuo Plinth + Balustrade + South Stepped Stairway
    const plinthH = 0.72;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.52, plinthH, 32), marbleMat);
    base.position.y = plinthH * 0.5;
    base.castShadow = true; base.receiveShadow = true;
    g.add(base);
    buildMarbleBalustradeRing(g, 3.24, plinthH, 24, marbleMat, {
      openAngles: [0], // Open South for main entrance stair!
      openHalfArc: 0.28,
      railH: 0.24,
      includeChishou: true,
    });
    const st = buildImperialStairway(g, { width: 1.55, height: plinthH, depth: 1.85, steps: 5, hasDanbiRamp: true }, marbleMat, goldMat);
    st.position.set(0, 0, 3.85);
    g.add(st);

    // B. Circular Vermilion Hall + 16 Eave Columns + Glowing Lattice Doors + Dougong!
    const drumH = 1.92;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.9, drumH, 24), deepRedMat);
    drum.position.y = plinthH + drumH * 0.5;
    drum.castShadow = true;
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.92, 1.05, 24, 1, true), glowLatticeMat);
    glow.position.y = plinthH + 1.02;
    g.add(drum, glow);

    const colB = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const c = new THREE.CylinderGeometry(0.075, 0.085, drumH, 7);
      c.translate(Math.cos(a) * 2.28, plinthH + drumH * 0.5, Math.sin(a) * 2.28);
      colB.push(c);
    }
    const cMesh = new THREE.Mesh(normalizeAndMerge(colB), crimsonMat);
    cMesh.castShadow = true; g.add(cMesh);
    for (const x of colB) x.dispose();

    buildCircularDougongRing(g, 2.32, plinthH + drumH - 0.1, 20, tealDouMat, goldMat, crimsonMat);

    // C. Single-Eave Curved Cobalt-Blue Glazed Conical Roof (clean razor-thin eave!)
    const hqRoof = createCurvedConicalRoof(3.45, 0.16, 2.35, {
      radialSegs: 52,
      heightSegs: 10,
      sagPow: 1.62,
      eaveCurl: 0.18,
      ribCount: 32,
      ribAmp: 0.014,
      soffitThick: 0.03,
    });
    const hqRoofMesh = new THREE.Mesh(hqRoof, cobaltTileMat);
    hqRoofMesh.position.y = plinthH + drumH;
    hqRoofMesh.castShadow = true; hqRoofMesh.receiveShadow = true;
    g.add(hqRoofMesh);

    const hqFinBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.22, 12), goldMat);
    hqFinBase.position.y = plinthH + drumH + 2.38;
    const hqFinOrb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), goldMat);
    hqFinOrb.scale.set(1, 1.45, 1);
    hqFinOrb.position.y = plinthH + drumH + 2.75;
    g.add(hqFinBase, hqFinOrb);

    // D. 三音石 (Three-Echo Stones inlaid along marble path South of 皇穹宇!)
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 4.6), marbleMat);
    walkway.position.set(0, 0.04, 6.2);
    g.add(walkway);
    for (let s = 0; s < 3; s++) {
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.1, 0.45), bluestoneMat);
      stone.position.set(0, 0.06, 5.15 + s * 0.72);
      g.add(stone);
    }

    // E. Iconic Circular Echo Wall (`回音壁`) with Cobalt-Blue Pitched Tile Coping!
    const wallR = 7.15;
    const segs = 44;
    const wallB = [], roofB = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      if (Math.cos(a) > 0.89) continue; // South opening for 皇穹宇三券大门!
      const segLen = (2 * Math.PI * wallR) / segs + 0.14;
      const wSeg = new THREE.BoxGeometry(segLen, 1.22, 0.36);
      wSeg.rotateY(a);
      wSeg.translate(Math.sin(a) * wallR, 0.61, Math.cos(a) * wallR);
      wallB.push(wSeg);
      // Pitched glazed tile wall roof cap (人字坡蓝琉璃墙顶!)
      const cap1 = new THREE.BoxGeometry(segLen + 0.05, 0.16, 0.56);
      cap1.rotateY(a);
      cap1.translate(Math.sin(a) * wallR, 1.28, Math.cos(a) * wallR);
      roofB.push(cap1);
      const ridge = new THREE.BoxGeometry(segLen + 0.05, 0.14, 0.24);
      ridge.rotateY(a);
      ridge.translate(Math.sin(a) * wallR, 1.40, Math.cos(a) * wallR);
      roofB.push(ridge);
    }
    const ewMesh = new THREE.Mesh(normalizeAndMerge(wallB), crimsonMat);
    ewMesh.castShadow = true; ewMesh.receiveShadow = true;
    const erMesh = new THREE.Mesh(normalizeAndMerge(roofB), cobaltTileMat);
    erMesh.castShadow = true;
    g.add(ewMesh, erMesh);
    for (const x of wallB) x.dispose();
    for (const x of roofB) x.dispose();

    // F. 皇穹宇南大门 (Three-Bay Royal Blue Xieshan Gatehouse completing the Echo Wall ring!)
    const hqGate = buildImperialHall({
      len: 4.1,
      width: 1.75,
      plinthH: 0.35,
      wallH: 1.45,
      roofH: 1.05,
      xieshan: true,
      hasStairs: true,
      isGate: true,
      hasPlaque: true,
      mats: sharedMats(cobaltTileMat, cobaltRidgeMat),
    });
    hqGate.position.set(0, 0, wallR + 0.1);
    g.add(hqGate);

    group.add(g);
  }

  // =========================================================================
  // 4. 圜丘坛 (Circular Mound Altar — 3-Tier Marble Altar + 内圆外方双壝墙 + 八座汉白玉棂星门!)
  // =========================================================================
  {
    const g = new THREE.Group();
    const gy = getGroundHeight(anchors.huanqiu.x, anchors.huanqiu.z);
    g.position.set(anchors.huanqiu.x, gy, anchors.huanqiu.z);

    // A. 3-Tier Concentric Hanbaiyu Marble Altar with 9-Multiple Balustrade Posts & 艾叶青石 Rings!
    const moundTiers = [
      { r: 6.25, h: 0.56, yBot: 0.0, posts: 36, openArc: 0.19 },
      { r: 4.78, h: 0.54, yBot: 0.56, posts: 27, openArc: 0.22 },
      { r: 3.32, h: 0.54, yBot: 1.10, posts: 18, openArc: 0.27 },
    ];
    for (const t of moundTiers) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r + 0.12, t.h, 36), marbleMat);
      disc.position.y = t.yBot + t.h * 0.5;
      disc.castShadow = true; disc.receiveShadow = true;
      g.add(disc);
      // 艾叶青石 concentric stone deck ring!
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(t.r - 0.22, t.r - 0.22, 0.05, 36), bluestoneMat);
      deck.position.y = t.yBot + t.h + 0.02;
      deck.receiveShadow = true;
      g.add(deck);

      buildMarbleBalustradeRing(g, t.r - 0.1, t.yBot + t.h, t.posts, marbleMat, {
        openAngles: [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5],
        openHalfArc: t.openArc,
        railH: 0.24,
        includeChishou: true,
      });
    }

    // Concentric 9-Ring Sacred Stone Lines + 天心石 (Heaven's Heart Stone) atop 3rd tier!
    const topY = 1.66;
    for (let ringI = 1; ringI <= 4; ringI++) {
      const rRing = new THREE.Mesh(new THREE.TorusGeometry(ringI * 0.68, 0.025, 5, 32), marbleMat);
      rRing.rotation.x = Math.PI / 2;
      rRing.position.y = topY + 0.02;
      g.add(rRing);
    }
    const heart = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.09, 18), marbleMat);
    heart.position.y = topY + 0.04;
    const heartGold = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.105, 16), goldMat);
    heartGold.position.y = topY + 0.045;
    g.add(heart, heartGold);

    // 4 Cardinal Nine-Step Imperial Marble Stairways!
    for (let s = 0; s < 4; s++) {
      const ang = (s * Math.PI) / 2;
      const st = buildImperialStairway(g, { width: 1.5, height: 1.64, depth: 3.15, steps: 9, hasDanbiRamp: false }, marbleMat);
      st.position.set(Math.sin(ang) * 5.25, 0, Math.cos(ang) * 5.25);
      st.rotation.y = ang;
      g.add(st);
    }

    // B. 内圆外方双层朱红壝墙 (Inner Circular Wall + Outer Square Wall capped with Blue Glazed Tiles!)
    const innerR = 9.0;
    const outerHalf = 11.4;
    const wRedB = [], wBlueB = [];

    // Inner Circular Wall (内壝圆墙) with 4 cardinal openings for Lingxing Gates!
    const cSegs = 44;
    for (let i = 0; i < cSegs; i++) {
      const a = (i / cSegs) * Math.PI * 2;
      if (Math.abs(Math.sin(a)) < 0.24 || Math.abs(Math.cos(a)) < 0.24) continue;
      const segLen = (2 * Math.PI * innerR) / cSegs + 0.12;
      const ws = new THREE.BoxGeometry(segLen, 0.92, 0.3);
      ws.rotateY(a); ws.translate(Math.sin(a) * innerR, 0.46, Math.cos(a) * innerR);
      wRedB.push(ws);
      const cp = new THREE.BoxGeometry(segLen + 0.04, 0.2, 0.46);
      cp.rotateY(a); cp.translate(Math.sin(a) * innerR, 1.0, Math.cos(a) * innerR);
      wBlueB.push(cp);
    }

    // Outer Square Wall (外壝方墙) with 4 cardinal openings for outer Lingxing Gates!
    const gateGap = 2.4;
    const sideHalfLen = outerHalf - gateGap;
    for (const sgn of [-1, 1]) {
      for (const halfSgn of [-1, 1]) {
        const offset = halfSgn * (gateGap + sideHalfLen * 0.5);
        // North & South walls
        const wNS = new THREE.BoxGeometry(sideHalfLen + 0.2, 0.98, 0.34);
        wNS.translate(offset, 0.49, sgn * outerHalf);
        wRedB.push(wNS);
        const cNS = new THREE.BoxGeometry(sideHalfLen + 0.24, 0.22, 0.52);
        cNS.translate(offset, 1.06, sgn * outerHalf);
        wBlueB.push(cNS);
        // East & West walls
        const wEW = new THREE.BoxGeometry(0.34, 0.98, sideHalfLen + 0.2);
        wEW.translate(sgn * outerHalf, 0.49, offset);
        wRedB.push(wEW);
        const cEW = new THREE.BoxGeometry(0.52, 0.22, sideHalfLen + 0.24);
        cEW.translate(sgn * outerHalf, 1.06, offset);
        wBlueB.push(cEW);
      }
    }
    const wRedMesh = new THREE.Mesh(normalizeAndMerge(wRedB), crimsonMat);
    wRedMesh.castShadow = true; wRedMesh.receiveShadow = true;
    const wBlueMesh = new THREE.Mesh(normalizeAndMerge(wBlueB), cobaltTileMat);
    wBlueMesh.castShadow = true;
    g.add(wRedMesh, wBlueMesh);
    for (const x of wRedB) x.dispose();
    for (const x of wBlueB) x.dispose();

    // C. EIGHT Carved White Marble Lingxing Gates (内圆四向 + 外方四向 汉白玉棂星门!)
    for (let s = 0; s < 4; s++) {
      const ang = (s * Math.PI) / 2;
      const innerGate = buildLingxingGate(3.4, 1.85, marbleMat, crimsonMat, goldMat);
      innerGate.position.set(Math.sin(ang) * innerR, 0, Math.cos(ang) * innerR);
      innerGate.rotation.y = ang;
      g.add(innerGate);

      const outerGate = buildLingxingGate(3.9, 2.05, marbleMat, crimsonMat, goldMat);
      outerGate.position.set(Math.sin(ang) * outerHalf, 0, Math.cos(ang) * outerHalf);
      outerGate.rotation.y = ang;
      g.add(outerGate);
    }

    group.add(g);
  }

  // =========================================================================
  // 5. HERO NAMED IMPERIAL PALACES, PAVILIONS & GATES (1:1 Surveyed WGS-84!)
  // =========================================================================
  const customHandledIds = new Set();

  // Helper to place a finely crafted imperial hall directly at an OSM building's exact footprint!
  function buildHeroNamedHall(b, cfg) {
    const obb = computePolygonOBB(b.outer);
    if (!obb) return;
    customHandledIds.add(b);
    const gy = getGroundHeight(obb.cx, obb.cz);
    const hall = buildImperialHall({
      len: Math.max(cfg.minLen ?? 2.4, obb.len),
      width: Math.max(cfg.minW ?? 1.5, obb.width),
      plinthH: cfg.plinthH ?? 0.45,
      wallH: cfg.wallH ?? 1.75,
      roofH: cfg.roofH ?? 1.25,
      doubleEave: cfg.doubleEave ?? false,
      xieshan: cfg.xieshan ?? true,
      hasStairs: cfg.hasStairs ?? true,
      hasPlaque: cfg.hasPlaque ?? false,
      isGate: cfg.isGate ?? false,
      isVaultArch: cfg.isVaultArch ?? false,
      mats: sharedMats(cfg.roofMat, cfg.ridgeMat ?? goldMat),
    });
    hall.position.set(obb.cx, gy, obb.cz);
    hall.rotation.y = obb.yaw;
    group.add(hall);
  }

  // A. 双环万寿亭 (Twin-Interlocking Octagonal Imperial Pavilion!)
  {
    const g = new THREE.Group();
    const gy = getGroundHeight(anchors.shuanghuan.x, anchors.shuanghuan.z);
    g.position.set(anchors.shuanghuan.x, gy, anchors.shuanghuan.z);

    for (const sgn of [-1, 1]) {
      const ox = sgn * 1.12;
      // Stepped octagonal marble terrace
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.62, 0.46, 8), marbleMat);
      plinth.position.set(ox, 0.23, 0);
      plinth.castShadow = true; plinth.receiveShadow = true;
      g.add(plinth);
      // 8 vermilion columns
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 1.48, 6), crimsonMat);
        col.position.set(ox + Math.cos(a) * 1.18, 0.46 + 0.74, Math.sin(a) * 1.18);
        col.castShadow = true;
        g.add(col);
      }
      // Teal-gold octagonal architrave
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.24, 0.26, 8), tealDouMat);
      beam.position.set(ox, 1.85, 0);
      g.add(beam);
      // Lower & Upper Octagonal Curved Swept Yellow-Glazed Roofs (双环重檐八角攒尖顶!)
      const low = createPolygonalSweptRoof(8, 1.88, 1.1, 0.65, { lift: 0.22, flare: 0.16 });
      const lowM = new THREE.Mesh(low.roofGeo, imperialGoldTileMat);
      lowM.position.set(ox, 1.92, 0); lowM.castShadow = true; g.add(lowM);
      if (low.ridgeGeo) {
        const lrM = new THREE.Mesh(low.ridgeGeo, cobaltRidgeMat);
        lrM.position.set(ox, 1.92, 0); g.add(lrM);
      }
      const up = createPolygonalSweptRoof(8, 1.42, 0.08, 1.12, { lift: 0.28, flare: 0.18 });
      const upM = new THREE.Mesh(up.roofGeo, imperialGoldTileMat);
      upM.position.set(ox, 2.52, 0); upM.castShadow = true; g.add(upM);
      if (up.ridgeGeo) {
        const urM = new THREE.Mesh(up.ridgeGeo, cobaltRidgeMat);
        urM.position.set(ox, 2.52, 0); g.add(urM);
      }
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), goldMat);
      fin.scale.set(1, 1.5, 1);
      fin.position.set(ox, 3.74, 0);
      g.add(fin);
    }
    group.add(g);
  }

  // B. 斋宫钟楼 (Double-Eave Square Jade-Glazed Bell Tower!)
  {
    const g = new THREE.Group();
    const gy = getGroundHeight(anchors.zhonglou.x, anchors.zhonglou.z);
    g.position.set(anchors.zhonglou.x, gy, anchors.zhonglou.z);

    // Tall brick-red square arched platform
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.45, 2.55), crimsonMat);
    towerBase.position.y = 0.725; towerBase.castShadow = true; towerBase.receiveShadow = true;
    const baseCap = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.16, 2.72), marbleMat);
    baseCap.position.y = 1.5;
    g.add(towerBase, baseCap);

    // Upper open wooden belfry with 4 corner pillars + hanging bronze Ming bell!
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 1.45, 7), crimsonMat);
        col.position.set(sx * 0.92, 1.58 + 0.725, sz * 0.92);
        col.castShadow = true;
        g.add(col);
      }
    }
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.65, 12), bronzeMat);
    bell.position.y = 2.22;
    g.add(bell);

    const lowR = createPolygonalSweptRoof(4, 2.18, 1.35, 0.62, { lift: 0.22, flare: 0.15 });
    const lowM = new THREE.Mesh(lowR.roofGeo, jadeTileMat);
    lowM.rotation.y = Math.PI / 4; lowM.position.y = 1.56; lowM.castShadow = true; g.add(lowM);

    const topR = createPolygonalSweptRoof(4, 1.95, 0.1, 1.25, { lift: 0.3, flare: 0.18 });
    const topM = new THREE.Mesh(topR.roofGeo, jadeTileMat);
    topM.rotation.y = Math.PI / 4; topM.position.y = 2.95; topM.castShadow = true; g.add(topM);
    if (topR.ridgeGeo) {
      const trM = new THREE.Mesh(topR.ridgeGeo, goldMat);
      trM.rotation.y = Math.PI / 4; trM.position.y = 2.95; g.add(trM);
    }
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), goldMat);
    fin.scale.set(1, 1.5, 1); fin.position.y = 4.3; g.add(fin);

    group.add(g);
  }

  // C. Upgrade ALL surveyed Named Imperial Halls & Gates in Tiantan!
  for (const b of gisData.buildings || []) {
    const nm = b.name || '';
    if (!nm) continue;
    if (/^祈年殿$|^皇穹宇$|^双环万寿亭$|^钟楼$/.test(nm)) {
      customHandledIds.add(b);
      continue;
    }
    if (/^皇乾殿$/.test(nm)) {
      buildHeroNamedHall(b, { plinthH: 0.65, wallH: 2.15, roofH: 1.55, roofMat: cobaltTileMat, ridgeMat: cobaltRidgeMat, hasPlaque: true });
    } else if (/^祈年殿正门$/.test(nm)) {
      buildHeroNamedHall(b, { plinthH: 0.62, wallH: 2.05, roofH: 1.5, roofMat: cobaltTileMat, ridgeMat: cobaltRidgeMat, isGate: true, hasPlaque: true });
    } else if (/^无梁殿$/.test(nm)) {
      buildHeroNamedHall(b, { plinthH: 0.72, wallH: 2.35, roofH: 1.75, doubleEave: true, xieshan: false, roofMat: jadeTileMat, ridgeMat: goldMat, hasPlaque: true, isVaultArch: true });
    } else if (/^东配殿$|^西配殿$/.test(nm)) {
      const nearHQ = Math.hypot(b.cx - anchors.huangqiong.x, b.cz - anchors.huangqiong.z) < 12;
      buildHeroNamedHall(b, {
        plinthH: nearHQ ? 0.32 : 0.52,
        wallH: nearHQ ? 1.45 : 1.88,
        roofH: nearHQ ? 1.02 : 1.38,
        roofMat: cobaltTileMat,
        ridgeMat: cobaltRidgeMat,
      });
    } else if (/^成贞门$|^圆丘门$|^皇乾门$|^具服殿$/.test(nm)) {
      buildHeroNamedHall(b, { plinthH: 0.42, wallH: 1.68, roofH: 1.18, roofMat: cobaltTileMat, ridgeMat: cobaltRidgeMat, isGate: /门/.test(nm), hasPlaque: true });
    } else if (/门$/.test(nm) && b.cx > -235 && b.cx < 20 && b.cz > -95 && b.cz < 160) {
      // 四向坛门 (天坛北门 / 昭亨门 / 北天门 / 东天门 / 西天门 / 广利门 / 泰元门 / 三座门)
      buildHeroNamedHall(b, { plinthH: 0.46, wallH: 1.85, roofH: 1.35, roofMat: greyTileMat, ridgeMat: goldMat, isGate: true, hasPlaque: true });
    } else if (/^百花亭$/.test(nm)) {
      customHandledIds.add(b);
      const gy = getGroundHeight(b.cx, b.cz);
      const pav = new THREE.Group();
      pav.position.set(b.cx, gy, b.cz);
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.35, 6), marbleMat); pl.position.y = 0.18; pav.add(pl);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 1.25, 6), crimsonMat);
        col.position.set(Math.cos(a) * 0.85, 0.98, Math.sin(a) * 0.85);
        pav.add(col);
      }
      const r6 = createPolygonalSweptRoof(6, 1.45, 0.06, 0.95, { lift: 0.24, flare: 0.16 });
      const r6M = new THREE.Mesh(r6.roofGeo, jadeTileMat); r6M.position.y = 1.56; r6M.castShadow = true; pav.add(r6M);
      group.add(pav);
    }
  }

  // =========================================================================
  // 6. IMPERIAL "天圆地方" PALACE WALLS (Pitched Glazed-Tile Coping + Pilasters!)
  // =========================================================================
  const wallCrimsonBucket = [];
  const wallCopingBucket = [];
  const wallMarbleBaseBucket = [];
  const parkTealBucket = [];
  const parkRidgeGoldBucket = [];

  function addPalaceWallPolyline(pts, h = 1.08) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.4) continue;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const gy = getGroundHeight(mx, mz);
      const yaw = -Math.atan2(bz - az, bx - ax);

      // Stone wall plinth (砖石墙基)
      const baseG = new THREE.BoxGeometry(len + 0.18, 0.22, 0.46);
      baseG.rotateY(yaw); baseG.translate(mx, gy + 0.11, mz);
      wallMarbleBaseBucket.push(baseG);

      // Crimson wall body
      const wGeo = new THREE.BoxGeometry(len + 0.16, h, 0.36);
      wGeo.rotateY(yaw); wGeo.translate(mx, gy + 0.18 + h * 0.5, mz);
      wallCrimsonBucket.push(wGeo);

      // Two-tier pitched glazed tile wall coping (人字坡琉璃墙帽!)
      const cGeo = new THREE.BoxGeometry(len + 0.2, 0.18, 0.62);
      cGeo.rotateY(yaw); cGeo.translate(mx, gy + 0.18 + h + 0.07, mz);
      wallCopingBucket.push(cGeo);
      const rGeo = new THREE.BoxGeometry(len + 0.2, 0.14, 0.28);
      rGeo.rotateY(yaw); rGeo.translate(mx, gy + 0.18 + h + 0.21, mz);
      wallCopingBucket.push(rGeo);
    }
  }

  for (const seg of gisData.wallSegments || []) addPalaceWallPolyline(seg.pts);

  function buildTianYuanDiFangRing(xMin, xMax, zNorth, zSouth, northCornerR) {
    const pts = [];
    pts.push([xMin, zSouth], [xMax, zSouth]);
    pts.push([xMax, zNorth + northCornerR]);
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * (Math.PI / 2);
      pts.push([xMax - northCornerR + Math.cos(a) * northCornerR, zNorth + northCornerR - Math.sin(a) * northCornerR]);
    }
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI / 2 + (i / 12) * (Math.PI / 2);
      pts.push([xMin + northCornerR + Math.cos(a) * northCornerR, zNorth + northCornerR - Math.sin(a) * northCornerR]);
    }
    pts.push([xMin, zSouth]);
    return pts;
  }
  // Outer Wall (外坛墙: 天圆地方!)
  addPalaceWallPolyline(buildTianYuanDiFangRing(-230, 16, -89, 155, 68), 1.15);
  // Inner Wall (内坛墙: 天圆地方!)
  addPalaceWallPolyline(buildTianYuanDiFangRing(-188, -14, -51, 142, 48), 1.05);
  // 斋宫 Palace Compound Wall (Square imperial red enclosure around 无梁殿 & 钟楼!)
  const zcx = anchors.zhaigong.x + 6, zcz = anchors.zhaigong.z - 2;
  addPalaceWallPolyline(
    [[zcx - 16, zcz - 16], [zcx + 16, zcz - 16], [zcx + 16, zcz + 16], [zcx - 16, zcz + 16], [zcx - 16, zcz - 16]],
    0.95
  );

  // =========================================================================
  // 7. ALL OTHER OSM BUILDINGS (Upgraded Curved-Roof Park Halls + Surrounding Beijing City!)
  // =========================================================================
  const cityStoneBuckets = [[], [], []];
  const parkRoofBlueBucket = [];
  const parkRoofJadeBucket = [];
  const parkRoofGreyBucket = [];
  const windows = [];

  for (const b of gisData.buildings || []) {
    if (customHandledIds.has(b)) continue;
    // Skip raw OSM footprints directly underneath our hand-crafted hero complexes!
    if (
      Math.hypot(b.cx - anchors.qinian.x, b.cz - anchors.qinian.z) < 11.2 ||
      Math.hypot(b.cx - anchors.huangqiong.x, b.cz - anchors.huangqiong.z) < 7.2 ||
      Math.hypot(b.cx - anchors.huanqiu.x, b.cz - anchors.huanqiu.z) < 12.2
    ) {
      continue;
    }

    const shape = gisPolyToShape(b.outer, b.holes);
    if (!shape) continue;

    const inPark = b.cx > -232 && b.cx < 18 && b.cz > -92 && b.cz < 158;
    const baseY = getGroundHeight(b.cx, b.cz);
    const h = inPark
      ? Math.max(1.45, Math.min(3.1, b.h || 1.95))
      : Math.max(2.2, Math.min(11.5, b.h || (b.area > 60 ? 6.2 : 3.6)));

    try {
      if (inPark) {
        const obb = computePolygonOBB(b.outer);
        const isRegularHall = obb && obb.len > 1.3 && obb.width > 1.1 && obb.len < 32 && obb.width < 18 && b.area < 140;

        // White marble foundation plinth under every park building!
        const plinthExt = new THREE.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: false, curveSegments: 1 });
        plinthExt.rotateX(-Math.PI / 2);
        plinthExt.translate(0, baseY, 0);
        wallMarbleBaseBucket.push(plinthExt);

        // Crimson walls
        const ext = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
        ext.rotateX(-Math.PI / 2);
        ext.translate(0, baseY + 0.26, 0);
        wallCrimsonBucket.push(ext);

        if (isRegularHall) {
          // Qing-Lv painted eaves band right beneath the swept roof!
          const band = new THREE.BoxGeometry(obb.len + 0.12, 0.22, obb.width + 0.12);
          band.rotateY(obb.yaw);
          band.translate(obb.cx, baseY + 0.26 + h - 0.12, obb.cz);
          parkTealBucket.push(band);

          // True Curved Swept Xieshan Chinese Roof oriented to exact OBB angle!
          const rH = Math.min(1.55, Math.max(0.65, Math.min(obb.len, obb.width) * 0.34));
          const swept = createChineseSweptRoof(obb.len + 0.82, obb.width + 0.82, rH, {
            xieshan: true,
            segU: 6,
            segT: 4,
            lift: rH * 0.26,
            flare: 0.13,
          });
          swept.roofGeo.rotateY(obb.yaw);
          swept.roofGeo.translate(obb.cx, baseY + 0.26 + h - 0.02, obb.cz);

          const nearZhai = Math.hypot(b.cx - anchors.zhaigong.x, b.cz - anchors.zhaigong.z) < 34;
          const nearQinian = Math.hypot(b.cx - anchors.qinian.x, b.cz - anchors.qinian.z) < 42;
          if (nearZhai) parkRoofJadeBucket.push(swept.roofGeo);
          else if (nearQinian) parkRoofBlueBucket.push(swept.roofGeo);
          else parkRoofGreyBucket.push(swept.roofGeo);

          if (swept.ridgeGeo) {
            swept.ridgeGeo.rotateY(obb.yaw);
            swept.ridgeGeo.translate(obb.cx, baseY + 0.26 + h - 0.02, obb.cz);
            parkRidgeGoldBucket.push(swept.ridgeGeo);
          }
        } else {
          // Complex / long corridor footprints (e.g. 七十二长廊): sleek pitched tile overhang cap
          const cap = new THREE.ExtrudeGeometry(shape, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.22, bevelSegments: 1, curveSegments: 1 });
          cap.rotateX(-Math.PI / 2);
          cap.translate(0, baseY + 0.26 + h, 0);
          parkRoofGreyBucket.push(cap);
        }
      } else {
        // Surrounding Beijing Urban Architecture
        const ext = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
        ext.rotateX(-Math.PI / 2);
        ext.translate(0, baseY, 0);
        const toneIdx = Math.floor(rand() * 3);
        cityStoneBuckets[toneIdx].push(ext);
      }

      // Airy daytime / warm glowing night windows along facades!
      const floors = Math.max(1, Math.min(5, Math.round(h / 1.35)));
      const floorH = (h - 0.4) / floors;
      const ring = b.outer;
      for (let i = 0; i < ring.length - 1 && windows.length < 18000; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.2) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const ry = Math.atan2(nx, nz);
        const cnt = Math.min(12, Math.max(1, Math.floor(len / (inPark ? 1.85 : 2.5))));
        for (let f = 0; f < floors && windows.length < 18000; f++) {
          const fy = baseY + (inPark ? 0.56 : 0.4) + (f + 0.5) * floorH;
          for (let k = 0; k < cnt && windows.length < 18000; k++) {
            const t = (k + 0.5) / cnt;
            windows.push({
              x: ax + (bx - ax) * t + nx * 0.06,
              y: fy,
              z: az + (bz - az) * t + nz * 0.06,
              w: inPark ? 0.62 : 0.85,
              h: floorH * 0.56,
              rotY: ry,
              lit: rand() < (inPark ? 0.82 : 0.62) ? (rand() < 0.48 ? 1.0 : 0.55) : 0.0,
              warmth: rand(),
            });
          }
        }
      }
    } catch {
      // skip degenerate polygon
    }
  }

  const cityMats = [
    makeMat('#e4dcd0', { roughness: 0.90, metalness: 0.0, threshold: 0.42 }),
    makeMat('#d7c8b2', { roughness: 0.90, metalness: 0.0, threshold: 0.42 }),
    makeMat('#aeb4be', { roughness: 0.90, metalness: 0.0, threshold: 0.42 }),
  ];
  const addMerged = (bucket, mat, cast = true) => {
    const g = normalizeAndMerge(bucket);
    for (const b of bucket) b.dispose();
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
  };
  addMerged(wallMarbleBaseBucket, marbleMat, true);
  addMerged(wallCrimsonBucket, crimsonMat, true);
  addMerged(wallCopingBucket, greyTileMat, true);
  addMerged(parkTealBucket, tealDouMat, false);
  addMerged(parkRidgeGoldBucket, cobaltRidgeMat, true);
  addMerged(parkRoofBlueBucket, cobaltTileMat, true);
  addMerged(parkRoofJadeBucket, jadeTileMat, true);
  addMerged(parkRoofGreyBucket, greyTileMat, true);
  for (let t = 0; t < 3; t++) addMerged(cityStoneBuckets[t], cityMats[t], true);

  // Airy daytime + glowing night windows InstancedMesh
  const nightGlowUniform = { value: 0.0 };
  const duskTintUniform = { value: 0.0 };
  const winMat = new THREE.MeshStandardMaterial({ color: '#788b9d', roughness: 0.82, metalness: 0.0, emissive: '#000000' });
  winMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightGlow = nightGlowUniform;
    shader.uniforms.uDuskTint = duskTintUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aRoomData;\nvarying vec2 vRoomData;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoomData = aRoomData;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNightGlow;\nuniform float uDuskTint;\nvarying vec2 vRoomData;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vec3(0.085, 0.105, 0.125) * (1.0 - uDuskTint);
         float litAmt = vRoomData.x * uNightGlow;
         if (litAmt > 0.01) {
           vec3 warmGold = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.9, 0.68), vRoomData.y);
           totalEmissiveRadiance += warmGold * litAmt * 2.1;
         }`
      );
  };
  winMat.customProgramCacheKey = () => 'tiantan-windows-v2';
  applyBoundaryFade(winMat);

  const dummy = new THREE.Object3D();
  if (windows.length > 0) {
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const rAttr = new Float32Array(windows.length * 2);
    for (let i = 0; i < windows.length; i++) {
      rAttr[i * 2] = windows[i].lit;
      rAttr[i * 2 + 1] = windows[i].warmth;
    }
    pGeo.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(rAttr, 2));
    const winInst = new THREE.InstancedMesh(pGeo, winMat, windows.length);
    winInst.castShadow = false;
    winInst.receiveShadow = false;
    for (let i = 0; i < windows.length; i++) {
      const p = windows[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.w, p.h, 1);
      dummy.updateMatrix();
      winInst.setMatrixAt(i, dummy.matrix);
    }
    winInst.instanceMatrix.needsUpdate = true;
    group.add(winInst);
  }

  // =========================================================================
  // 8. STRICTLY ROAD-LOCKED BEIJING AVENUE TRAFFIC (Outside Park Only!)
  // =========================================================================
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };
  const safeMinX = bnds.minX + 85, safeMaxX = bnds.maxX - 85;
  const safeMinZ = bnds.minZ + 75, safeMaxZ = bnds.maxZ - 75;
  const isGrayRoad = (x, z) => {
    if (x < safeMinX || x > safeMaxX || z < safeMinZ || z > safeMaxZ) return false;
    const f = spatialMask.getFlags(x, z);
    return (f & 2) !== 0 && (f & 1) === 0 && (f & 8) === 0 && (f & 16) === 0;
  };
  const verifiedLanes = [];
  const usedCell = new Set();
  for (let ri = 0; ri < (gisData.roads || []).length && verifiedLanes.length < 60; ri++) {
    const ring = gisData.roads[ri].outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && verifiedLanes.length < 60; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 14 || len > 160) continue;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const ck = `${Math.floor(mx / 16)},${Math.floor(mz / 16)}`;
      if (usedCell.has(ck)) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      let dir = 0;
      if (isGrayRoad(mx + nx * 1.0, mz + nz * 1.0)) dir = 1;
      else if (isGrayRoad(mx - nx * 1.0, mz - nz * 1.0)) dir = -1;
      else continue;
      const ox = nx * 1.0 * dir, oz = nz * 1.0 * dir;
      const pAx = ax + (bx - ax) * 0.08 + ox, pAz = az + (bz - az) * 0.08 + oz;
      const pBx = ax + (bx - ax) * 0.92 + ox, pBz = az + (bz - az) * 0.92 + oz;
      let ok = true;
      for (let s = 0; s <= 8; s++) {
        const f = s / 8;
        if (!isGrayRoad(pAx + (pBx - pAx) * f, pAz + (pBz - pAz) * f)) { ok = false; break; }
      }
      if (!ok) continue;
      usedCell.add(ck);
      verifiedLanes.push({ a: [pAx, pAz], b: [pBx, pBz], len });
    }
  }

  const carPalette = ['#e56b5d', '#f2c96b', '#5d8eb8', '#ebe6dc', '#5ca684', '#505866'];
  const cars = [];
  for (const lane of verifiedLanes) {
    const ang = Math.atan2(lane.b[0] - lane.a[0], lane.b[1] - lane.a[1]);
    const cnt = Math.max(1, Math.min(2, Math.floor(lane.len / 28)));
    for (let i = 0; i < cnt; i++) {
      cars.push({
        ax: lane.a[0], az: lane.a[1], bx: lane.b[0], bz: lane.b[1],
        t: (i / cnt + rand() * 0.3) % 1,
        speed: (5.5 + rand() * 3.5) / Math.max(12, lane.len),
        ang,
        color: new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]),
      });
    }
  }
  const carGeo = new THREE.BoxGeometry(0.95, 0.54, 1.85);
  const carMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, flatShading: true }),
    { pattern: 'roof', coverage: 0.55, threshold: 0.65 }
  );
  const carInst = new THREE.InstancedMesh(carGeo, carMat, Math.max(1, cars.length));
  carInst.castShadow = true;
  for (let i = 0; i < cars.length; i++) carInst.setColorAt(i, cars[i].color);
  if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;
  if (cars.length > 0) group.add(carInst);

  scene.add(group);

  const duskCool = new THREE.Color('#606b82');
  const tmpC = new THREE.Color();

  return {
    group,
    stats: {
      buildings: (gisData.buildings || []).length,
      walls: (gisData.wallSegments || []).length,
      cars: cars.length,
    },
    update(dt, state) {
      const night = state.nightFactor;
      nightGlowUniform.value = Math.min(1.0, night * 1.2);
      duskTintUniform.value = night;
      for (const m of heroNightLights) m.emissiveIntensity = 0.1 + night * 2.5;

      const softLift = 0.14 * (1 - night * 0.85);
      tmpC.copy(state.marbleCap).lerp(new THREE.Color('#bcc4d6'), night * 0.44);
      marbleMat.color.copy(tmpC);
      marbleMat.emissive.copy(tmpC).multiplyScalar(softLift * 0.9);
      crimsonMat.emissive.set('#b83830').multiplyScalar(softLift * 0.62);
      cobaltTileMat.emissive.set('#1f4e8f').multiplyScalar(softLift * 0.55);

      const tones = [state.buildingRoof, state.curbColor, state.buildingWall];
      for (let t = 0; t < 3; t++) {
        tmpC.copy(tones[t]).lerp(duskCool, night * 0.5);
        cityMats[t].color.copy(tmpC);
        cityMats[t].emissive.copy(tmpC).multiplyScalar(softLift);
      }

      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.t = (c.t + dt * c.speed) % 1;
        const x = c.ax + (c.bx - c.ax) * c.t;
        const z = c.az + (c.bz - c.az) * c.t;
        const endFade = Math.min(1, c.t * 14, (1 - c.t) * 14);
        dummy.position.set(x, getGroundHeight(x, z) + 0.38, z);
        dummy.rotation.set(0, c.ang, 0);
        dummy.scale.setScalar(Math.max(0.01, endFade));
        dummy.updateMatrix();
        carInst.setMatrixAt(i, dummy.matrix);
      }
      if (cars.length > 0) carInst.instanceMatrix.needsUpdate = true;
    },
  };
}
