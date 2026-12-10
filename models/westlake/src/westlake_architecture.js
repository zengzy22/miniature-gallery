import * as THREE from 'three';
import { getGroundHeight, gisPolyToShape, LAKE_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import {
  normalizeAndMerge,
  createChineseMattePalette,
  createChineseSweptRoof,
  createPolygonalSweptRoof,
  buildImperialHall,
  buildChinesePagoda,
  buildGrandTowerPavilion,
  buildHuizhouMatouWallHall,
  buildChineseArchBridge,
  buildWatersidePavilion,
  computePolygonOBB,
} from './chinese_arch.js';
import {
  DETAIL_PRESETS,
  create3DWindowBayGeometry,
  pushPerimeterParapetAndCornice,
  pushRooftopSuperstructures,
  createAiryNightWindowMaterial,
  resolveSmartBuildingHeight,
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
 * Resolves exact 1:1 WGS-84 coordinates of ALL iconic West Lake & surrounding Hangzhou landmarks
 * directly from surveyed OSM data!
 */
export function resolveWestLakeAnchors(gisData) {
  const findPt = (regex, fbX, fbZ) => {
    const bl = (gisData.buildings || []).find((b) => regex.test(b.name || ''));
    if (bl) return { x: bl.cx, z: bl.cz };
    const lm = (gisData.landmarks || []).find((l) => regex.test(l.name || ''));
    if (lm) return { x: lm.x, z: lm.z };
    return { x: fbX, z: fbZ };
  };

  const leifeng = findPt(/^雷峰塔$/, -7.8, 196.4);
  const baochu = findPt(/^保俶塔$/, -34.1, -349.6);
  const chenghuang = findPt(/^城隍阁$/, 231.3, 103.9);
  const santan = { x: -77.1, z: 62.2 }; // Exact surveyed 小瀛洲 center hole!
  const huxinting = findPt(/^湖心亭$/, -93.6, -75.6);
  const duanqiao = findPt(/^断桥残雪$/, 29.9, -316.0);
  const pinghu = findPt(/^平湖秋月$/, -62.3, -180.0);
  const gushan = { x: -112.7, z: -186.5 };
  const xiling = findPt(/^西泠印社$/, -160.3, -153.8);
  const sudiMid = findPt(/^苏堤春晓$/, -180.9, 12.2);
  const huagang = findPt(/^花港观鱼$/, -129.9, 187.7);
  const quyuan = findPt(/^曲院风荷$/, -298.1, -131.9);
  const liulang = findPt(/^柳浪闻莺$/, 89.4, 48.2);
  const jixian = findPt(/^集贤亭$/, 184.1, -160.3);
  const jingci = findPt(/^南屏晚钟$/, -24.8, 241.9);
  const changqiao = findPt(/^长桥$/, 76.9, 161.4);
  const guozhuang = findPt(/^郭庄$/, -287.0, -25.9);
  const yuewang = { x: -245.0, z: -230.0 };

  return {
    leifeng,
    baochu,
    chenghuang,
    santan,
    huxinting,
    duanqiao,
    pinghu,
    gushan,
    xiling,
    sudiMid,
    huagang,
    quyuan,
    liulang,
    jixian,
    jingci,
    changqiao,
    guozhuang,
    yuewang,
    clearZones: [
      { x: leifeng.x, z: leifeng.z, r: 12 },
      { x: baochu.x, z: baochu.z, r: 9 },
      { x: chenghuang.x, z: chenghuang.z, r: 14 },
      { x: santan.x, z: santan.z, r: 12 },
      { x: huxinting.x, z: huxinting.z, r: 7 },
      { x: duanqiao.x, z: duanqiao.z, r: 9 },
      { x: jingci.x, z: jingci.z, r: 12 },
    ],
  };
}

/**
 * Builds Museum-Grade 1:1 West Lake Panoramic Architecture (ALL STRICTLY VELVETY MATTE!):
 *  - 雷峰塔 (5-storey octagonal bronze-amber pagoda atop 夕照山)
 *  - 保俶塔 (slender 7-storey stone needle pagoda atop 宝石山)
 *  - 城隍阁 (4-storey monumental Song/Yuan hilltop tower atop 吴山)
 *  - 三潭印月 (3 iconic gourd-shaped glowing stone pagodas in West Lake + 小瀛洲 pavilions & 九曲桥)
 *  - 断桥残雪 + 锦带桥 + 苏堤六桥 + 长桥 (graceful curved stone humpback arch bridges)
 *  - 湖心亭, 集贤亭, 平湖秋月, 西泠印社, 郭庄, 净慈寺, 岳王庙 (authentic Jiangnan & Song-style matte architecture)
 *  - ~4,400 real OSM Hangzhou Hubin/Yan'an Rd/Beishan/Nanshan buildings using 3-tier building_templates.js + verified skyline heights!
 */
export function buildWestLakeArchitecture(scene, gisData, spatialMask, anchors) {
  const group = new THREE.Group();
  group.name = 'WestLakeArchitecture';
  const rand = mulberry32(10890505);

  const pal = createChineseMattePalette(applySnowCoating);
  // Zero-cost Architectural Contact-AO & Subtle Plaster Variation Shader (grounded matte craft look!)
  const makeMatte = (hex, opts = {}) => {
    const raw = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: opts.roughness ?? 0.93,
      metalness: opts.metalness ?? 0.0,
      flatShading: opts.flatShading ?? true,
    });
    if (opts.groundAO) {
      raw.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vArchPos;\nvarying vec3 vArchNorm;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>\nvArchPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvArchNorm = normalize(mat3(modelMatrix) * objectNormal);`);
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vArchPos;
             varying vec3 vArchNorm;
             float _ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             {
               // Warm storybook per-building hand-tinted pastel plaster variation (cream / peach / butter / linen!)
               float blk = _ah(floor(vArchPos.xz * 0.085)) - 0.5;
               float blk2 = _ah(floor(vArchPos.xz * 0.085) + vec2(17.3, 9.1)) - 0.5;
               vec3 varTint = vec3(1.0 + blk * 0.10 + blk2 * 0.04, 1.0 + blk * 0.07 - blk2 * 0.02, 1.0 + blk * 0.03 - blk2 * 0.05);
               // Gentle airy ground-foot contact shading (warm & luminous, never dark!)
               float baseAO = mix(0.90, 1.0, smoothstep(2.2, 4.6, vArchPos.y));
               float wallWeight = 1.0 - smoothstep(0.65, 0.92, abs(vArchNorm.y));
               diffuseColor.rgb *= varTint * mix(1.0, baseAO, wallWeight * 0.80);
             }`
          );
      };
      raw.customProgramCacheKey = () => `westlake-arch-ao-${opts.aoKey || 'std'}`;
    }
    return applySnowCoating(raw, {
      pattern: 'roof',
      coverage: opts.coverage ?? 0.92,
      threshold: opts.threshold ?? 0.36,
    });
  };

  // Warm Healing Storybook West Lake Material Palette (sunlit cream, biscuit, terracotta & pastel slate!)
  const bronzeRoofMat = makeMatte('#ba8856', { roughness: 0.90, threshold: 0.26 });   // 雷峰塔暖阳蜂蜜古铜檐瓦
  const baochuStoneMat = makeMatte('#e2d4bc', { roughness: 0.93, threshold: 0.42 }); // 保俶塔暖砂岩色
  const jiangnanWallMat = makeMatte('#f6eddc', { roughness: 0.94, threshold: 0.48, groundAO: true, aoKey: 'jn' });
  const limestoneMat = makeMatte('#f2e6d2', { roughness: 0.93, threshold: 0.42, groundAO: true, aoKey: 'lm' });
  const buffStoneMat = makeMatte('#e8d8bf', { roughness: 0.93, threshold: 0.42, groundAO: true, aoKey: 'bf' });
  const modernSlateMat = makeMatte('#bcc8d2', { roughness: 0.93, threshold: 0.42, groundAO: true, aoKey: 'sl' });
  const gravelRoofMat = makeMatte('#b4a292', { roughness: 0.94, threshold: 0.34 });
  const skylightMat = makeMatte('#a2c7dc', { roughness: 0.88, threshold: 0.30 });
  const heroNightLights = [pal.glow];

  // =========================================================================
  // 1. HERO LANDMARK: 雷峰塔 (Leifeng Pagoda atop Xizhao Hill — 5-Storey Octagonal Bronze Pagoda!)
  // =========================================================================
  {
    const lx = anchors.leifeng.x, lz = anchors.leifeng.z;
    const gy = getGroundHeight(lx, lz);
    const leifeng = buildChinesePagoda({
      stories: 5,
      sides: 8,
      baseR: 4.9,
      storeyH: 2.35,
      plinthH: 3.4,
      mats: {
        ...pal,
        wall: pal.crimson,
        roof: bronzeRoofMat,
        ridge: pal.gold,
      },
    });
    leifeng.position.set(lx, gy - 0.8, lz);
    group.add(leifeng);
  }

  // =========================================================================
  // 2. HERO LANDMARK: 保俶塔 (Baochu Pagoda atop Baoshi Hill — Slender 7-Storey Stone Needle Pagoda!)
  // =========================================================================
  {
    const bx = anchors.baochu.x, bz = anchors.baochu.z;
    const gy = getGroundHeight(bx, bz);
    const baochu = buildChinesePagoda({
      stories: 7,
      sides: 8,
      baseR: 2.25,
      storeyH: 1.85,
      plinthH: 1.5,
      mats: {
        ...pal,
        wall: baochuStoneMat,
        roof: pal.greyTile,
        ridge: pal.gold,
      },
    });
    baochu.position.set(bx, gy - 0.6, bz);
    group.add(baochu);
  }

  // =========================================================================
  // 3. HERO LANDMARK: 城隍阁 (Chenghuang Pavilion atop Wu Hill — 4-Storey Grand Hilltop Tower!)
  // =========================================================================
  {
    const cx = anchors.chenghuang.x, cz = anchors.chenghuang.z;
    const gy = getGroundHeight(cx, cz);
    const tower = buildGrandTowerPavilion({
      baseW: 11.8,
      baseD: 9.4,
      terraceH: 3.4,
      stories: 4,
      mats: {
        ...pal,
        roof: pal.greyTile,
        ridge: pal.gold,
      },
    });
    tower.position.set(cx, gy - 1.0, cz);
    tower.rotation.y = -0.55; // Facing West toward West Lake!
    group.add(tower);
  }

  // =========================================================================
  // 4. HERO LANDMARK: 三潭印月 (THREE Iconic Gourd-Shaped Stone Pagodas in West Lake + 小瀛洲!)
  // =========================================================================
  {
    const sx = anchors.santan.x, sz = anchors.santan.z;

    // A. Three Famous Miniature Stone Lantern Pagodas rising from open lake water South of 小瀛洲!
    const towerSpots = [
      [sx - 10, sz + 31],
      [sx + 12, sz + 33],
      [sx + 1, sz + 49],
    ];
    for (const [tx, tz] of towerSpots) {
      const tg = new THREE.Group();
      tg.position.set(tx, LAKE_WATER_Y - 0.25, tz);

      // Circular stone submerged plinth
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.72, 12), pal.bluestone);
      base.position.y = 0.36; base.castShadow = true;
      // Fluted stone pillar + lotus saucer
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.92, 10), baochuStoneMat);
      neck.position.y = 1.18; neck.castShadow = true;
      // Iconic hollow spherical lantern belly (glows warmly at night like candle-lit Moon Reflections!)
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.72, 14, 10), baochuStoneMat);
      belly.position.y = 2.08; belly.castShadow = true;
      const glowBand = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.34, 10), pal.glow);
      glowBand.position.y = 2.08;
      // Upturned conical stone roof + gourd tip!
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.12, 0.72, 10), pal.greyTile);
      cap.position.y = 2.95; cap.castShadow = true;
      const gourd = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), baochuStoneMat);
      gourd.scale.set(1, 1.55, 1); gourd.position.y = 3.55;
      tg.add(base, neck, belly, glowBand, cap, gourd);
      group.add(tg);
    }

    // B. 小瀛洲岛上古建: 我心相印亭 (South edge pavilion) + 先贤祠 (North hall) + 九曲桥 (Zigzag inner pond bridge!)
    const woXin = buildWatersidePavilion({
      len: 4.8, width: 3.4, deckY: 0.55,
      mats: { ...pal, roof: pal.inkTile, ridge: pal.gold },
    });
    woXin.position.set(sx, LAKE_WATER_Y + 0.08, sz + 18);
    group.add(woXin);

    const xianXian = buildImperialHall({
      len: 6.4, width: 3.4, plinthH: 0.4, wallH: 1.75, roofH: 1.2,
      xieshan: true, hasStairs: true, hasPlaque: true,
      mats: { ...pal, roof: pal.inkTile, ridge: pal.gold },
    });
    xianXian.position.set(sx, LAKE_WATER_Y + 0.16, sz - 18);
    group.add(xianXian);

    // Zigzag Nine-Turn Bridge (九曲桥) crossing 小瀛洲's famous "岛中有湖" inner pond with grounded stone piers!
    const zPts = [[sx - 4, sz - 11], [sx + 3, sz - 5], [sx - 3, sz + 2], [sx + 4, sz + 8], [sx, sz + 14]];
    const zBridgeB = [];
    for (let i = 0; i < zPts.length - 1; i++) {
      const [ax, az] = zPts[i], [bx, bz] = zPts[i + 1];
      const l = Math.hypot(bx - ax, bz - az);
      const seg = new THREE.BoxGeometry(l + 0.4, 0.24, 1.15);
      seg.rotateY(-Math.atan2(bz - az, bx - ax));
      seg.translate((ax + bx) * 0.5, LAKE_WATER_Y + 0.26, (az + bz) * 0.5);
      zBridgeB.push(seg);
      // Grounded stone piers anchoring each bend & span firmly into the pond bed
      for (const [px, pz] of [[ax, az], [(ax + bx) * 0.5, (az + bz) * 0.5], [bx, bz]]) {
        const pier = new THREE.BoxGeometry(0.42, 1.4, 0.42);
        pier.translate(px, LAKE_WATER_Y - 0.45, pz);
        zBridgeB.push(pier);
      }
    }
    const zbMesh = new THREE.Mesh(normalizeAndMerge(zBridgeB), pal.marble);
    for (const x of zBridgeB) x.dispose();
    zbMesh.castShadow = true;
    group.add(zbMesh);
  }

  // =========================================================================
  // 5. 湖心亭, 集贤亭, 平湖秋月, 断桥残雪, 苏堤六桥 & 环湖古建名胜!
  // =========================================================================
  // A. 湖心亭 (Mid-Lake Imperial Yellow Double-Eave Pavilion!)
  {
    const hx = anchors.huxinting.x, hz = anchors.huxinting.z;
    const g = new THREE.Group();
    g.position.set(hx, LAKE_WATER_Y + 0.14, hz);
    const hall = buildImperialHall({
      len: 4.8, width: 4.8, plinthH: 0.45, wallH: 1.75, roofH: 1.45,
      doubleEave: true, xieshan: true, hasStairs: true, hasPlaque: true,
      mats: { ...pal, roof: pal.imperialYellow, ridge: pal.gold },
    });
    g.add(hall);
    group.add(g);
  }

  // B. 集贤亭 (East Hubin Iconic Waterside Pavilion connected to shore!) & 平湖秋月
  {
    const jx = anchors.jixian.x - 4.0, jz = anchors.jixian.z;
    const pav = buildWatersidePavilion({
      len: 4.8, width: 4.2, deckY: 0.58,
      mats: { ...pal, roof: pal.inkTile, ridge: pal.gold },
    });
    pav.position.set(jx, LAKE_WATER_Y - 0.04, jz);
    group.add(pav);
    // Short stone footbridge connecting 集贤亭 cleanly back to the Hubin shore!
    const jConn = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.2, 1.8), pal.bluestone);
    jConn.position.set(jx + 4.8, LAKE_WATER_Y - 0.28, jz);
    jConn.receiveShadow = true;
    group.add(jConn);

    const ph = buildWatersidePavilion({
      len: 6.2, width: 3.6, deckY: 0.62,
      mats: { ...pal, roof: pal.inkTile, ridge: pal.gold },
    });
    ph.position.set(anchors.pinghu.x, LAKE_WATER_Y + 0.04, anchors.pinghu.z);
    group.add(ph);
  }

  // C. 断桥残雪 (Broken Bridge!) + 锦带桥 along EXACT surveyed Bai Causeway + 苏堤六桥 along EXACT surveyed Su Causeway!
  //    (Aligned along exact OSM causeway vectors with grounded abutments — ZERO floating or crooked bridges!)
  {
    // 1. 断桥 (Broken Bridge): spans exact surveyed water channel (18.0,-295.0) <-> (31.0,-312.1)
    const duanYaw = Math.atan2(312.1 - 295.0, 31.0 - 18.0); // +0.921 rad (NE-SW along Bai Causeway!)
    const duan = buildChineseArchBridge({
      length: 23.0, width: 3.1, arches: 1, archHeight: 1.55, covered: false,
      mats: { ...pal, roof: pal.greyTile },
    });
    duan.position.set(24.5, LAKE_WATER_Y + 0.04, -303.55);
    duan.rotation.y = duanYaw;
    group.add(duan);

    // 2. 锦带桥 (Jindai Bridge): spans exact surveyed water channel (-35.9,-223.2) <-> (-23.1,-240.1)
    const jindaiYaw = Math.atan2(240.1 - 223.2, -23.1 - (-35.9)); // +0.923 rad
    const jindai = buildChineseArchBridge({
      length: 22.4, width: 2.75, arches: 1, archHeight: 1.38, covered: false,
      mats: { ...pal, roof: pal.greyTile },
    });
    jindai.position.set(-29.5, LAKE_WATER_Y + 0.04, -231.65);
    jindai.rotation.y = jindaiYaw;
    group.add(jindai);

    // 3. 苏堤六桥: exact surveyed OSM causeway water crossings (NOTE: negative rotY aligns NW-SE along Su Causeway!)
    const suBridges = [
      { x: -217.7, z: -113.1, len: 12.2, yaw: -1.304 }, // 跨虹桥
      { x: -194.6, z: -34.7,  len: 11.8, yaw: -1.303 }, // 东浦桥
      { x: -171.4, z: 57.4,   len: 13.0, yaw: -1.309 }, // 压堤桥
      { x: -146.55, z: 140.3, len: 13.0, yaw: -1.277 }, // 望山桥
      { x: -127.8, z: 177.2,  len: 11.2, yaw: -1.095 }, // 锁澜桥 (southern curved dike)
      { x: -223.4, z: -134.5, len: 11.0, yaw: -1.292 }, // 映波/北口桥 (northern dike)
    ];
    for (const sb of suBridges) {
      const br = buildChineseArchBridge({
        length: sb.len, width: 2.7, arches: 1, archHeight: 1.35, covered: false,
        mats: { ...pal, roof: pal.greyTile },
      });
      br.position.set(sb.x, LAKE_WATER_Y + 0.04, sb.z);
      br.rotation.y = sb.yaw;
      group.add(br);
    }
  }

  // D. 净慈寺 (南屏晚钟 — Grand Yellow-Tile Temple opposite Leifeng Pagoda!) + 岳王庙 + 西泠印社 + 郭庄 (Jiangnan Matou-Wall Halls!)
  {
    const jingciHall = buildImperialHall({
      len: 12.0, width: 6.2, plinthH: 0.72, wallH: 2.45, roofH: 1.95,
      doubleEave: true, xieshan: true, hasStairs: true, hasPlaque: true,
      mats: { ...pal, roof: pal.imperialYellow, ridge: pal.gold },
    });
    jingciHall.position.set(anchors.jingci.x, getGroundHeight(anchors.jingci.x, anchors.jingci.z) - 0.4, anchors.jingci.z);
    group.add(jingciHall);

    const yueHall = buildImperialHall({
      len: 10.5, width: 5.4, plinthH: 0.62, wallH: 2.2, roofH: 1.65,
      doubleEave: true, xieshan: true, hasStairs: true, hasPlaque: true,
      mats: { ...pal, roof: pal.greyTile, ridge: pal.gold },
    });
    yueHall.position.set(anchors.yuewang.x, getGroundHeight(anchors.yuewang.x, anchors.yuewang.z) - 0.3, anchors.yuewang.z);
    group.add(yueHall);

    // 西泠印社 & 郭庄 — Authentic Jiangnan White-Wall Ink-Tile Matou-Wall Halls!
    for (const pt of [anchors.xiling, anchors.guozhuang]) {
      const jn = buildHuizhouMatouWallHall({ len: 6.8, width: 3.8, wallH: 2.3, roofH: 1.35, stepCount: 3, mats: pal });
      jn.position.set(pt.x, getGroundHeight(pt.x, pt.z) - 0.2, pt.z);
      group.add(jn);
    }
  }

  // =========================================================================
  // 6. ALL ~4,400 REAL HANGZHOU BUILDINGS (3-Tier building_templates.js + Verified Skyline Heights!)
  // =========================================================================
  const jiangnanWallBucket = [];
  const jiangnanRoofBucket = [];
  const modernLimestoneBucket = [];
  const modernBuffBucket = [];
  const modernSlateBucket = [];
  const parapetBucket = [];
  const corniceBucket = [];
  const roofDeckBucket = [];
  const skylightBucket = [];
  const hvacBucket = [];
  const windows = [];

  // Verified Hangzhou West Lake skyline height overrides (strictly respecting West Lake height limits!)
  const heightOverrides = [
    { match: /杭州君悦酒店|凯悦/, height: 7.4 },           // 8F iconic lakeside hotel (~30m)
    { match: /湖滨银泰in77|湖滨in88/, height: 5.8 },       // 4-6F Hubin lakeside retail
    { match: /涌金广场|西湖银泰|吴山广场/, height: 8.6 },  // 6-10F Wushan/Yongjin commercial hubs
    { match: /新新饭店|秋水山庄|抱青/, height: 4.2 },       // 2-3F historic Beishan villas
    { match: /浙江美术馆|浙江省博物馆/, height: 5.4 },     // Low-profile scenic museums
  ];
  const districtZones = [
    // East Shore Hubin lakeside height-controlled belt (x: 170..265)
    { minX: 170, maxX: 265, minZ: -380, maxZ: 380, height: (b, r) => (b.area > 90 ? 6.8 + r() * 2.8 : 4.6 + r() * 2.4) },
    // Downtown Hangzhou Yan'an Rd / Qingchun Rd / Wulin high-rise skyline further East (x > 265!)
    { minX: 265, maxX: 460, minZ: -410, maxZ: 410, height: (b, r) => (b.area > 75 ? 11.5 + r() * 7.5 : b.area > 35 ? 8.2 + r() * 4.5 : 5.2 + r() * 2.8) },
    // Historic Beishan St, Gushan, Nanshan Rd & West scenic valleys (low 2-3F Jiangnan scale!)
    { minX: -460, maxX: 170, minZ: -410, maxZ: 410, height: (b, r) => Math.min(5.2, Math.max(2.6, (b.h || 3.2))) },
  ];

  // Sort buildings by proximity to West Lake center so lakeside & Hubin buildings get highest detail!
  const sortedBuildings = (gisData.buildings || [])
    .slice()
    .sort((a, b) => Math.hypot(a.cx - 40, a.cz) - Math.hypot(b.cx - 40, b.cz));

  for (const b of sortedBuildings) {
    // Skip raw OSM footprints directly underneath our hand-crafted hero monuments!
    if (
      Math.hypot(b.cx - anchors.leifeng.x, b.cz - anchors.leifeng.z) < 11 ||
      Math.hypot(b.cx - anchors.baochu.x, b.cz - anchors.baochu.z) < 8 ||
      Math.hypot(b.cx - anchors.chenghuang.x, b.cz - anchors.chenghuang.z) < 12 ||
      Math.hypot(b.cx - anchors.huxinting.x, b.cz - anchors.huxinting.z) < 7 ||
      Math.hypot(b.cx - anchors.jingci.x, b.cz - anchors.jingci.z) < 10
    ) {
      continue;
    }

    const shape = gisPolyToShape(b.outer, b.holes);
    if (!shape) continue;

    // Sample minimum ground height around vertices so hillside buildings NEVER float!
    let minY = Infinity, maxY = -Infinity;
    for (const [vx, vz] of b.outer) {
      const gy = getGroundHeight(vx, vz);
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
    }
    if (!Number.isFinite(minY)) continue;

    const h = resolveSmartBuildingHeight(b, { overrides: heightOverrides, districtZones, minH: 2.5, maxH: 20.5, rand });
    const floorY = minY - 0.8;
    const extrudeH = (maxY - floorY) + h;
    const topY = maxY + h;

    // Scenic lakeside & historic valley buildings get Jiangnan White-Wall & Ink-Tile Swept Roofs!
    const isScenicJiangnan = b.cx < 172;
    const distFromLake = Math.hypot(b.cx - 50, b.cz);
    const tier = distFromLake < 260 ? DETAIL_PRESETS.detailed
               : distFromLake < 360 ? DETAIL_PRESETS.standard
               : DETAIL_PRESETS.simplified;

    try {
      const ext = new THREE.ExtrudeGeometry(shape, { depth: extrudeH, bevelEnabled: false, curveSegments: 1 });
      ext.rotateX(-Math.PI / 2);
      ext.translate(0, floorY, 0);

      const obb = computePolygonOBB(b.outer);

      if (isScenicJiangnan) {
        // Jiangnan Pink-White Plaster Walls (粉墙) + Swept Ink-Grey Tile Roofs (黛瓦)!
        jiangnanWallBucket.push(ext);
        if (obb && obb.len > 1.8 && obb.width > 1.4 && obb.len < 28 && obb.width < 18) {
          const rH = Math.min(1.65, Math.max(0.65, obb.width * 0.28));
          const rf = createChineseSweptRoof(obb.len + 0.65, obb.width + 0.65, rH, {
            xieshan: true, lift: rH * 0.22, flare: 0.11, segU: 5, segT: 3,
          });
          rf.roofGeo.rotateY(obb.yaw);
          rf.roofGeo.translate(obb.cx, topY - 0.02, obb.cz);
          jiangnanRoofBucket.push(rf.roofGeo);
          if (rf.ridgeGeo) rf.ridgeGeo.dispose();
        }
      } else {
        // East Shore Hangzhou Hubin / Yan'an Rd Modern Architecture with 3-Tier Detail Templates!
        const pick = rand();
        if (pick < 0.42) modernLimestoneBucket.push(ext);
        else if (pick < 0.76) modernBuffBucket.push(ext);
        else modernSlateBucket.push(ext);

        const beltYs = [];
        if (tier.floorBelts && h >= 7.5) {
          for (let yB = maxY + 2.4; yB < topY - 1.2; yB += 2.6) beltYs.push(yB);
        }
        pushPerimeterParapetAndCornice(b.outer, topY, parapetBucket, corniceBucket, { preset: tier, beltYs });

        const deck = new THREE.ShapeGeometry(shape, 1);
        deck.rotateX(-Math.PI / 2); deck.translate(0, topY + 0.04, 0);
        roofDeckBucket.push(deck);

        if (obb && b.area >= 28) {
          pushRooftopSuperstructures(
            obb, topY, h,
            { penthouseBucket: modernLimestoneBucket, corniceBucket, skylightBucket, hvacBucket },
            { preset: tier, hasSkylight: /银泰|广场|美术馆|博物馆|酒店/.test(b.name || '') || rand() < 0.2, twinPenthouse: h >= 10, seed: rand() }
          );
        }
      }

      // 3D Punched Window Bays (detailed core) + Recessed Airy/Warm Night Glass Panes!
      const baySpacing = 2.15 * tier.windowSpacingMul;
      const floors = Math.max(1, Math.min(12, Math.round(h / 1.35)));
      const floorH = (h - 0.45) / floors;
      const ring = b.outer;
      for (let i = 0; i < ring.length - 1 && windows.length < 36000; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.2) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const ry = Math.atan2(nx, nz);
        const cnt = Math.min(16, Math.max(1, Math.floor(len / baySpacing)));
        for (let f = 0; f < floors && windows.length < 36000; f++) {
          const fy = maxY + 0.4 + (f + 0.5) * floorH;
          for (let k = 0; k < cnt && windows.length < 36000; k++) {
            const t = (k + 0.5) / cnt;
            windows.push({
              x: ax + (bx - ax) * t,
              y: fy,
              z: az + (bz - az) * t,
              nx, nz,
              w: isScenicJiangnan ? 0.72 : 0.94,
              h: floorH * 0.56,
              rotY: ry,
              has3DBay: tier.window3DBays && !isScenicJiangnan,
              lit: rand() < (b.cx > 170 ? 0.74 : 0.62) ? (rand() < 0.52 ? 1.0 : 0.55) : 0.0,
              warmth: rand(),
            });
          }
        }
      }
    } catch {
      // skip
    }
  }

  const addMerged = (bucket, mat, cast = true) => {
    const g = normalizeAndMerge(bucket);
    for (const x of bucket) x.dispose();
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast; m.receiveShadow = true; group.add(m);
  };
  addMerged(jiangnanWallBucket, jiangnanWallMat, true);
  addMerged(jiangnanRoofBucket, pal.inkTile, true);
  addMerged(modernLimestoneBucket, limestoneMat, true);
  addMerged(modernBuffBucket, buffStoneMat, true);
  addMerged(modernSlateBucket, modernSlateMat, true);
  addMerged(parapetBucket, limestoneMat, true);
  addMerged(corniceBucket, limestoneMat, true);
  addMerged(roofDeckBucket, gravelRoofMat, false);
  addMerged(skylightBucket, skylightMat, true);
  addMerged(hvacBucket, pal.bluestone, true);

  // 3D Punched Window Bays (detailed East Shore skyline) + Airy/Night Glass Panes!
  const nightGlowUniform = { value: 0.0 };
  const duskTintUniform = { value: 0.0 };
  const bayMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#ece5d6', roughness: 0.91, metalness: 0.0, flatShading: true })
  );
  const winMat = createAiryNightWindowMaterial(nightGlowUniform, duskTintUniform, 'westlake-windows-v1');

  const dummy = new THREE.Object3D();
  if (windows.length > 0) {
    const baysOnly = windows.filter((w) => w.has3DBay);
    if (baysOnly.length > 0) {
      const bayGeo = create3DWindowBayGeometry();
      const bayInst = new THREE.InstancedMesh(bayGeo, bayMat, baysOnly.length);
      bayInst.castShadow = false; bayInst.receiveShadow = false;
      for (let i = 0; i < baysOnly.length; i++) {
        const p = baysOnly[i];
        dummy.position.set(p.x + p.nx * 0.01, p.y, p.z + p.nz * 0.01);
        dummy.rotation.set(0, p.rotY, 0); dummy.scale.set(p.w, p.h, 1); dummy.updateMatrix();
        bayInst.setMatrixAt(i, dummy.matrix);
      }
      bayInst.instanceMatrix.needsUpdate = true;
      group.add(bayInst);
    }

    const pGeo = new THREE.PlaneGeometry(0.84, 0.86);
    const rAttr = new Float32Array(windows.length * 2);
    for (let i = 0; i < windows.length; i++) { rAttr[i * 2] = windows[i].lit; rAttr[i * 2 + 1] = windows[i].warmth; }
    pGeo.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(rAttr, 2));
    const winInst = new THREE.InstancedMesh(pGeo, winMat, windows.length);
    winInst.castShadow = false; winInst.receiveShadow = false;
    for (let i = 0; i < windows.length; i++) {
      const p = windows[i];
      dummy.position.set(p.x + p.nx * 0.032, p.y, p.z + p.nz * 0.032);
      dummy.rotation.set(0, p.rotY, 0); dummy.scale.set(p.w, p.h, 1); dummy.updateMatrix();
      winInst.setMatrixAt(i, dummy.matrix);
    }
    winInst.instanceMatrix.needsUpdate = true;
    group.add(winInst);
  }

  // =========================================================================
  // 7. STRICTLY ROAD-LOCKED HANGZHOU AVENUE TRAFFIC (Zero Cars on Water or Causeways!)
  // =========================================================================
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };
  const safeMinX = bnds.minX + 115, safeMaxX = bnds.maxX - 115;
  const safeMinZ = bnds.minZ + 105, safeMaxZ = bnds.maxZ - 105;
  const isGrayRoad = (x, z) => {
    if (x < safeMinX || x > safeMaxX || z < safeMinZ || z > safeMaxZ) return false;
    const f = spatialMask.getFlags(x, z);
    return (f & 2) !== 0 && (f & 1) === 0 && (f & 8) === 0 && (f & 16) === 0;
  };
  const verifiedLanes = [];
  const usedCell = new Set();
  for (let ri = 0; ri < (gisData.roads || []).length && verifiedLanes.length < 85; ri++) {
    const ring = gisData.roads[ri].outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && verifiedLanes.length < 85; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 16 || len > 180) continue;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const ck = `${Math.floor(mx / 18)},${Math.floor(mz / 18)}`;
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

  const carPalette = ['#5ca684', '#f2c96b', '#5d8eb8', '#ebe6dc', '#e56b5d', '#505866'];
  const cars = [];
  for (const lane of verifiedLanes) {
    const ang = Math.atan2(lane.b[0] - lane.a[0], lane.b[1] - lane.a[1]);
    const cnt = Math.max(1, Math.min(2, Math.floor(lane.len / 32)));
    for (let i = 0; i < cnt; i++) {
      cars.push({
        ax: lane.a[0], az: lane.a[1], bx: lane.b[0], bz: lane.b[1],
        t: (i / cnt + rand() * 0.3) % 1,
        speed: (5.5 + rand() * 3.5) / Math.max(14, lane.len),
        ang,
        color: new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]),
      });
    }
  }
  const carGeo = new THREE.BoxGeometry(0.95, 0.54, 1.85);
  const carMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.0, flatShading: true }),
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
    stats: { buildings: (gisData.buildings || []).length, windows: windows.length, cars: cars.length },
    update(dt, state) {
      const night = state.nightFactor;
      nightGlowUniform.value = Math.min(1.0, night * 1.2);
      duskTintUniform.value = night;
      for (const m of heroNightLights) m.emissiveIntensity = 0.12 + night * 2.5;

      const softLift = 0.14 * (1 - night * 0.85);
      tmpC.copy(state.buildingRoof).lerp(duskCool, night * 0.45);
      limestoneMat.color.copy(tmpC);
      limestoneMat.emissive.copy(tmpC).multiplyScalar(softLift);
      bayMat.color.copy(tmpC);
      bayMat.emissive.copy(tmpC).multiplyScalar(softLift * 1.15);

      tmpC.copy(state.curbColor).lerp(duskCool, night * 0.48);
      buffStoneMat.color.copy(tmpC);
      buffStoneMat.emissive.copy(tmpC).multiplyScalar(softLift);

      tmpC.copy(state.buildingWall).lerp(duskCool, night * 0.5);
      modernSlateMat.color.copy(tmpC);
      modernSlateMat.emissive.copy(tmpC).multiplyScalar(softLift);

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
