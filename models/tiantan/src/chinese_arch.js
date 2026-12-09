import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * ============================================================================
 * UNIVERSAL CHINESE CLASSICAL ARCHITECTURE PROCEDURAL TOOLKIT (chinese_arch.js)
 * ============================================================================
 * Velvety-matte, low-draw-call, zero-NaN procedural builders for ALL iconic
 * Chinese historic architectural typologies:
 *   1. createChineseMattePalette()   — Strictly matte mineral/clay/wood materials (NO glossy plastic!)
 *   2. createCurvedConicalRoof()     — 举折+飞檐+瓦垄 circular conical/tiered roof (祈年殿 / 皇穹宇)
 *   3. createChineseSweptRoof()      — 歇山顶 / 庑殿顶 + 正脊吻兽 + 垂脊走兽
 *   4. createPolygonalSweptRoof()    — 四/六/八角攒尖亭阁顶 (双环万寿亭 / 钟楼 / 宝塔)
 *   5. buildMarbleBalustradeRing()   — 汉白玉望柱 + 栏板 + 寻杖 + 螭首排水兽
 *   6. buildImperialStairway()       — 踏跺石阶 + 垂带石 + 御路丹陛石
 *   7. buildCircularDougongRing()    — 青绿金线和玺彩画额枋 + 踩翘斗拱环
 *   8. buildLingxingGate()           — 六柱汉白玉棂星门 (圜丘坛 / 孔庙)
 *   9. buildImperialHall()           — 完整单檐/重檐宫殿与门楼 (皇乾殿 / 太和殿 / 无梁殿 / 坛门)
 *  10. buildChinesePagoda()          — 多层八角/六角宝塔 (大雁塔 / 雷峰塔 / 佛香阁 / 应县木塔)
 *  11. buildGrandTowerPavilion()     — 高台重檐名楼 (黄鹤楼 / 岳阳楼 / 滕王阁 / 蓬莱阁)
 *  12. buildChinesePaifang()         — 三间四柱 / 五间六柱牌坊牌楼 (抱鼓石 + 错落楼顶)
 *  13. buildHuizhouMatouWallHall()   — 江南/徽派粉墙黛瓦马头墙厅堂 (苏州园林 / 乌镇 / 宏村)
 *  14. buildChineseArchBridge()      — 单孔/多孔中式石拱桥 & 风雨廊桥 (十七孔桥 / 玉带桥 / 卢沟桥)
 *  15. buildCoveredCorridor()        — 沿任意折线延伸的中式长廊/曲廊 (颐和园长廊 / 七十二长廊)
 *  16. buildCityGateTower()          — 明清城台券洞与重檐箭楼/城门楼 (西安城墙 / 正阳门 / 天安门)
 *  17. buildSiheyuanCompound()       — 标准北京四合院合院单元 (正房 + 厢房 + 倒座 + 影壁)
 *  18. buildWatersidePavilion()      — 临水平台水榭 / 舫 (颐和园水榭 / 苏州水榭)
 *  19. computePolygonOBB()           — Principal-axis OBB alignment for OSM footprints
 */

/**
 * Safely normalizes & merges an array of BufferGeometries into one draw-call mesh geometry.
 */
export function normalizeAndMerge(bucket) {
  if (!bucket || bucket.length === 0) return null;
  const norm = [];
  for (let i = 0; i < bucket.length; i++) {
    const src = bucket[i];
    if (!src || !src.attributes || !src.attributes.position) continue;
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    norm.push(g);
  }
  if (norm.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!merged) return null;
  merged.computeVertexNormals();
  return merged;
}

/**
 * Helper to append a quad (a,b,c,d in CCW outward winding) into flat position array.
 */
function pushQuad(pos, a, b, c, d) {
  pos.push(
    a[0], a[1], a[2],
    b[0], b[1], b[2],
    c[0], c[1], c[2],
    a[0], a[1], a[2],
    c[0], c[1], c[2],
    d[0], d[1], d[2]
  );
}

/**
 * 0. Strictly Velvety-Matte Chinese Classical Material Factory!
 * Prevents glossy/plastic specular hotspots on roofs & facades in isometric miniatures.
 * Pass `applySnowCoating` from `./snow.js` (or omit for plain MeshStandardMaterial).
 */
export function createChineseMattePalette(applySnowCoatingFn = null) {
  const wrap = (hex, opts = {}) => {
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: opts.roughness ?? 0.90,
      metalness: opts.metalness ?? 0.0,
      flatShading: opts.flatShading ?? true,
    });
    if (typeof applySnowCoatingFn === 'function') {
      return applySnowCoatingFn(mat, {
        pattern: 'roof',
        coverage: opts.coverage ?? 0.92,
        threshold: opts.threshold ?? 0.34,
      });
    }
    return mat;
  };

  return {
    marble: wrap('#eae4d7', { roughness: 0.92, threshold: 0.44 }),       // 汉白玉 (Soft Matte Stone)
    bluestone: wrap('#828b93', { roughness: 0.93, threshold: 0.40 }),    // 艾叶青石 / 青砖
    cityBrick: wrap('#757b82', { roughness: 0.94, threshold: 0.42 }),    // 古城墙青灰砖
    plasterWhite: wrap('#e4ded1', { roughness: 0.94, threshold: 0.48 }), // 温润江南粉墙白 (杜绝刺眼塑料纯白!)
    crimson: wrap('#b04c42', { roughness: 0.92, threshold: 0.50 }),      // 宫廷哑光朱红
    deepRed: wrap('#8c3b34', { roughness: 0.94, threshold: 0.52 }),      // 暗朱红柱廊
    woodChestnut: wrap('#634739', { roughness: 0.92, threshold: 0.50 }), // 江南栗壳木柱/梁枋
    cobaltTile: wrap('#345e8f', { roughness: 0.90, threshold: 0.24 }),   // 宝蓝哑光琉璃瓦
    cobaltRidge: wrap('#416d9e', { roughness: 0.88, threshold: 0.32 }),  // 宝蓝哑光脊饰
    imperialYellow: wrap('#cfa34c', { roughness: 0.89, threshold: 0.26 }), // 明黄哑光琉璃瓦
    jadeTile: wrap('#3b7360', { roughness: 0.90, threshold: 0.24 }),     // 翡翠绿哑光琉璃瓦
    greyTile: wrap('#68707a', { roughness: 0.92, threshold: 0.26 }),     // 温润哑光灰筒瓦
    inkTile: wrap('#565e68', { roughness: 0.93, threshold: 0.26 }),      // 江南风化黛瓦 (柔和瓦灰，杜绝死黑!)
    teal: wrap('#387272', { roughness: 0.91, threshold: 0.48 }),         // 青绿哑光和玺彩画斗拱
    gold: wrap('#dbb560', { roughness: 0.85, metalness: 0.03, threshold: 0.56 }),   // 柔哑矿物鎏金
    bronze: wrap('#665947', { roughness: 0.88, metalness: 0.04, threshold: 0.50 }), // 哑光青铜
    glow: new THREE.MeshStandardMaterial({
      color: '#73533b',
      emissive: '#ffbc54',
      emissiveIntensity: 0.12,
      roughness: 0.88,
      metalness: 0.0,
    }),
  };
}

/**
 * 1. Authentic Curved Conical / Circular Eave Roof (圆攒尖顶 / 重檐圆屋顶)
 * Features true Chinese 举折 (juzhe concave slope), 反宇飞檐 (upturned eave curl),
 * radial 瓦垄 (glazed tile flutes/ribs), and solid underside soffit deck!
 */
export function createCurvedConicalRoof(rBot, rTop, h, opts = {}) {
  const radialSegs = opts.radialSegs ?? 64;
  const heightSegs = opts.heightSegs ?? 10;
  const sagPow = opts.sagPow ?? 1.65;
  const eaveCurl = opts.eaveCurl ?? 0.14;
  const ribCount = opts.ribCount ?? 32;
  const ribAmp = opts.ribAmp ?? 0.016;
  const soffitThick = opts.soffitThick ?? 0.032;

  const pos = [];
  const ringPts = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    const rCurve = Math.pow(t, 0.88);
    const baseR = rTop + (rBot - rTop) * rCurve;
    const drop = 1 - Math.pow(1 - t, sagPow);
    const curl = Math.pow(Math.max(0, (t - 0.62) / 0.38), 2.2) * eaveCurl * h;
    const baseY = h * (1 - drop) + curl;

    const ring = [];
    for (let ir = 0; ir <= radialSegs; ir++) {
      const a = (ir / radialSegs) * Math.PI * 2;
      const flute = Math.sin(a * ribCount) * ribAmp * (0.2 + 0.8 * t);
      const r = baseR + flute * 0.45;
      const y = baseY + flute;
      ring.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    ringPts.push(ring);
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ir = 0; ir < radialSegs; ir++) {
      pushQuad(pos, ringPts[iy][ir], ringPts[iy][ir + 1], ringPts[iy + 1][ir + 1], ringPts[iy + 1][ir]);
    }
  }

  const outerRing = ringPts[heightSegs];
  const innerR = Math.max(0.15, rTop * 0.92);
  const soffitY = Math.max(0.0, outerRing[0][1] - soffitThick);
  for (let ir = 0; ir < radialSegs; ir++) {
    const o0 = outerRing[ir];
    const o1 = outerRing[ir + 1];
    const b0 = [o0[0] * 0.992, o0[1] - soffitThick, o0[2] * 0.992];
    const b1 = [o1[0] * 0.992, o1[1] - soffitThick, o1[2] * 0.992];
    pushQuad(pos, o0, o1, b1, b0);
    const a0 = (ir / radialSegs) * Math.PI * 2;
    const a1 = ((ir + 1) / radialSegs) * Math.PI * 2;
    const in0 = [Math.cos(a0) * innerR, soffitY + 0.08, Math.sin(a0) * innerR];
    const in1 = [Math.cos(a1) * innerR, soffitY + 0.08, Math.sin(a1) * innerR];
    pushQuad(pos, b0, b1, in1, in0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 2. Clean Sculptural Chinese Swept Hip / Xieshan Roof (极简精致举折飞檐歇山顶 / 庑殿顶)
 * Pure concave-slope + flying-eave corner-lift silhouette with razor-thin eave edge —
 * NO chunky ridge bars or thick eave borders by default (set `includeRidges: true` only if explicitly wanted)!
 */
export function createChineseSweptRoof(len, width, height, opts = {}) {
  const segU = opts.segU ?? 8;
  const segT = opts.segT ?? 5;
  const sagPow = opts.sagPow ?? 1.85;
  const lift = opts.lift ?? height * 0.28;
  const flare = opts.flare ?? 0.13;
  const xieshan = opts.xieshan ?? true;
  const ridgeFrac = opts.ridgeFrac ?? Math.max(0.18, 1 - (width * (xieshan ? 0.48 : 0.62)) / Math.max(len, 0.5));
  const includeRidges = opts.includeRidges ?? false;

  const hl = len * 0.5;
  const hw = width * 0.5;
  const ridgeHL = Math.max(0.08, hl * ridgeFrac);
  const ridgeHW = 0.025;
  const soffitDrop = 0.025;

  const roofPos = [];

  function evalSlope(side, u, t) {
    const tc = Math.min(1, Math.max(0, t));
    const g = 1 - Math.pow(1 - tc, sagPow);
    const corner = u * u;
    const fl = 1 + flare * corner * Math.pow(tc, 3.0);
    const yBase = height * (1 - g) + lift * corner * Math.pow(tc, 2.5);

    let rx, rz, ex, ez;
    if (side === 0) {
      rx = u * ridgeHL; rz = ridgeHW;
      ex = u * hl; ez = hw;
    } else if (side === 1) {
      rx = -u * ridgeHL; rz = -ridgeHW;
      ex = -u * hl; ez = -hw;
    } else if (side === 2) {
      rx = ridgeHL; rz = -u * ridgeHW;
      ex = hl; ez = -u * hw;
    } else {
      rx = -ridgeHL; rz = u * ridgeHW;
      ex = -hl; ez = u * hw;
    }

    const x = (rx + (ex - rx) * tc) * fl;
    const z = (rz + (ez - rz) * tc) * fl;
    return [x, yBase, z];
  }

  for (let side = 0; side < 4; side++) {
    const sU = side < 2 ? segU : Math.max(4, Math.round(segU * 0.6));
    const grid = [];
    for (let it = 0; it <= segT; it++) {
      const t = it / segT;
      const row = [];
      for (let iu = 0; iu <= sU; iu++) {
        const u = -1 + (iu / sU) * 2;
        row.push(evalSlope(side, u, t));
      }
      grid.push(row);
    }

    for (let it = 0; it < segT; it++) {
      for (let iu = 0; iu < sU; iu++) {
        pushQuad(roofPos, grid[it][iu], grid[it + 1][iu], grid[it + 1][iu + 1], grid[it][iu + 1]);
      }
    }

    // Razor-thin clean eave underside soffit (zero chunky rim!)
    const eaveRow = grid[segT];
    for (let iu = 0; iu < sU; iu++) {
      const p0 = eaveRow[iu], p1 = eaveRow[iu + 1];
      const b0 = [p0[0] * 0.996, p0[1] - soffitDrop, p0[2] * 0.996];
      const b1 = [p1[0] * 0.996, p1[1] - soffitDrop, p1[2] * 0.996];
      pushQuad(roofPos, p0, b0, b1, p1);
      const in0 = [p0[0] * 0.72, -0.02, p0[2] * 0.72];
      const in1 = [p1[0] * 0.72, -0.02, p1[2] * 0.72];
      pushQuad(roofPos, b0, in0, in1, b1);
    }
  }

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
  roofGeo.computeVertexNormals();

  if (!includeRidges) {
    return { roofGeo, ridgeGeo: null };
  }

  // Optional slim main ridge only when explicitly requested
  const ridgeBucket = [];
  const mainRidge = new THREE.BoxGeometry(ridgeHL * 2.0, 0.05, 0.045);
  mainRidge.translate(0, height + 0.02, 0);
  ridgeBucket.push(mainRidge);
  const ridgeGeo = normalizeAndMerge(ridgeBucket);
  for (const g of ridgeBucket) g.dispose();

  return { roofGeo, ridgeGeo };
}

/**
 * 3. Clean Sculptural Octagonal / N-gonal Swept Pavilion & Pagoda Roof (纯净飞檐四/六/八角攒尖顶!)
 * Zero chunky hip-ridge bars or thick eave rims — pure delicate flying-eave geometry!
 */
export function createPolygonalSweptRoof(sides, rBot, rTop, h, opts = {}) {
  const segT = opts.segT ?? 6;
  const sagPow = opts.sagPow ?? 1.8;
  const lift = opts.lift ?? h * 0.26;
  const flare = opts.flare ?? 0.14;
  const soffitDrop = 0.025;

  const pos = [];
  const evalPt = (ang0, ang1, u, t) => {
    const tc = Math.min(1, Math.max(0, t));
    const g = 1 - Math.pow(1 - tc, sagPow);
    const corner = Math.pow(Math.abs(u * 2 - 1), 2.0);
    const fl = 1 + flare * corner * Math.pow(tc, 3.0);
    const r0 = rTop + (rBot - rTop) * tc;
    const x0 = Math.cos(ang0) * r0, z0 = Math.sin(ang0) * r0;
    const x1 = Math.cos(ang1) * r0, z1 = Math.sin(ang1) * r0;
    const x = (x0 + (x1 - x0) * u) * fl;
    const z = (z0 + (z1 - z0) * u) * fl;
    const y = h * (1 - g) + lift * corner * Math.pow(tc, 2.4);
    return [x, y, z];
  };

  for (let s = 0; s < sides; s++) {
    const a0 = (s / sides) * Math.PI * 2;
    const a1 = ((s + 1) / sides) * Math.PI * 2;
    const sU = 4;
    const grid = [];
    for (let it = 0; it <= segT; it++) {
      const row = [];
      for (let iu = 0; iu <= sU; iu++) row.push(evalPt(a0, a1, iu / sU, it / segT));
      grid.push(row);
    }
    for (let it = 0; it < segT; it++) {
      for (let iu = 0; iu < sU; iu++) {
        pushQuad(pos, grid[it][iu], grid[it][iu + 1], grid[it + 1][iu + 1], grid[it + 1][iu]);
      }
    }
    for (let iu = 0; iu < sU; iu++) {
      const p0 = grid[segT][iu], p1 = grid[segT][iu + 1];
      const b0 = [p0[0] * 0.996, p0[1] - soffitDrop, p0[2] * 0.996];
      const b1 = [p1[0] * 0.996, p1[1] - soffitDrop, p1[2] * 0.996];
      pushQuad(pos, p0, p1, b1, b0);
      pos.push(b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], 0, 0, 0);
    }
  }

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  roofGeo.computeVertexNormals();
  return { roofGeo, ridgeGeo: null };
}

/**
 * 4. Authentic Carved White Marble Balustrade Ring with 望柱 (Lotus Posts) & 螭首 (Drain Spouts)
 */
export function buildMarbleBalustradeRing(parent, radius, yBase, postCount, matMarble, opts = {}) {
  const openAngles = opts.openAngles ?? [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
  const openHalfArc = opts.openHalfArc ?? 0.16;
  const railH = opts.railH ?? 0.28;
  const includeChishou = opts.includeChishou ?? true;
  const bucket = [];

  const isOpen = (ang) => {
    for (const oa of openAngles) {
      let diff = Math.abs(ang - oa);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < openHalfArc) return true;
    }
    return false;
  };

  for (let i = 0; i < postCount; i++) {
    const a0 = (i / postCount) * Math.PI * 2;
    const a1 = ((i + 1) / postCount) * Math.PI * 2;
    const midA = (a0 + a1) * 0.5;
    if (isOpen(a0)) continue;

    const px = Math.sin(a0) * radius;
    const pz = Math.cos(a0) * radius;
    const post = new THREE.BoxGeometry(0.085, railH * 1.48, 0.085);
    post.rotateY(a0);
    post.translate(px, yBase + railH * 0.74, pz);
    bucket.push(post);

    const cap = new THREE.SphereGeometry(0.062, 6, 5);
    cap.scale(1, 1.35, 1);
    cap.translate(px, yBase + railH * 1.54, pz);
    bucket.push(cap);

    if (includeChishou && i % 2 === 0) {
      const spout = new THREE.BoxGeometry(0.08, 0.075, 0.24);
      spout.rotateY(a0);
      spout.translate(Math.sin(a0) * (radius + 0.14), yBase - 0.04, Math.cos(a0) * (radius + 0.14));
      bucket.push(spout);
    }

    if (!isOpen(a1) && !isOpen(midA)) {
      const segLen = 2 * radius * Math.sin(Math.PI / postCount);
      const panel = new THREE.BoxGeometry(segLen, railH * 0.76, 0.05);
      panel.rotateY(midA);
      panel.translate(Math.sin(midA) * radius, yBase + railH * 0.42, Math.cos(midA) * radius);
      bucket.push(panel);

      const handrail = new THREE.BoxGeometry(segLen + 0.02, 0.055, 0.085);
      handrail.rotateY(midA);
      handrail.translate(Math.sin(midA) * radius, yBase + railH * 0.88, Math.cos(midA) * radius);
      bucket.push(handrail);
    }
  }

  const merged = normalizeAndMerge(bucket);
  for (const g of bucket) g.dispose();
  if (merged) {
    const m = new THREE.Mesh(merged, matMarble);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
  }
}

/**
 * 5. Authentic Stepped Imperial Marble Stairway (踏跺石阶 + 垂带石 + 御路丹陛石)
 */
export function buildImperialStairway(parent, { width = 1.8, height = 1.5, depth = 3.2, steps = 7, hasDanbiRamp = true }, matMarble, matGold = null) {
  const g = new THREE.Group();
  const marbleBucket = [];

  for (let s = 0; s < steps; s++) {
    const f0 = s / steps;
    const f1 = (s + 1) / steps;
    const stepH = height * (1 - f0);
    const stepZ = depth * (f0 + f1) * 0.5 - depth * 0.5;
    const stepD = depth / steps + 0.04;
    const box = new THREE.BoxGeometry(width, stepH, stepD);
    box.translate(0, stepH * 0.5, stepZ);
    marbleBucket.push(box);
  }

  const slopeAng = Math.atan2(height, depth);
  const diagLen = Math.hypot(height, depth);
  for (const sgn of [-1, 1]) {
    const cheek = new THREE.BoxGeometry(0.14, 0.28, diagLen);
    cheek.rotateX(slopeAng);
    cheek.translate(sgn * (width * 0.5 + 0.07), height * 0.5 + 0.14, 0);
    marbleBucket.push(cheek);

    for (const end of [-1, 1]) {
      const py = end < 0 ? height : 0.04;
      const pz = end * (depth * 0.5 - 0.05);
      const np = new THREE.BoxGeometry(0.16, 0.42, 0.16);
      np.translate(sgn * (width * 0.5 + 0.07), py + 0.21, pz);
      marbleBucket.push(np);
    }
  }

  if (hasDanbiRamp) {
    const slab = new THREE.BoxGeometry(width * 0.42, 0.12, diagLen * 0.96);
    slab.rotateX(slopeAng);
    slab.translate(0, height * 0.5 + 0.08, 0);
    marbleBucket.push(slab);
    if (matGold) {
      const relief = new THREE.BoxGeometry(width * 0.26, 0.04, diagLen * 0.84);
      relief.rotateX(slopeAng);
      relief.translate(0, height * 0.5 + 0.14, 0);
      g.add(new THREE.Mesh(relief, matGold));
    }
  }

  const merged = normalizeAndMerge(marbleBucket);
  for (const b of marbleBucket) b.dispose();
  if (merged) {
    const m = new THREE.Mesh(merged, matMarble);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

/**
 * 6. Circular Dougong Bracket Ring (圆形青绿金线斗拱踩翘环)
 */
export function buildCircularDougongRing(parent, radius, y, count, matTeal, matGold, matCrimson) {
  const tealBucket = [];
  const goldBucket = [];
  const redBucket = [];

  const beam = new THREE.CylinderGeometry(radius, radius * 0.99, 0.34, Math.max(24, count));
  beam.translate(0, y, 0);
  tealBucket.push(beam);

  for (const dy of [-0.15, 0.15]) {
    const band = new THREE.CylinderGeometry(radius + 0.04, radius + 0.04, 0.055, Math.max(24, count));
    band.translate(0, y + dy, 0);
    goldBucket.push(band);
  }

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const arm1 = new THREE.BoxGeometry(0.11, 0.12, 0.28);
    arm1.rotateY(-a + Math.PI * 0.5);
    arm1.translate(ca * (radius + 0.08), y + 0.06, sa * (radius + 0.08));
    redBucket.push(arm1);

    const arm2 = new THREE.BoxGeometry(0.16, 0.11, 0.38);
    arm2.rotateY(-a + Math.PI * 0.5);
    arm2.translate(ca * (radius + 0.14), y + 0.16, sa * (radius + 0.14));
    tealBucket.push(arm2);

    const cap = new THREE.BoxGeometry(0.08, 0.06, 0.08);
    cap.rotateY(-a);
    cap.translate(ca * (radius + 0.26), y + 0.22, sa * (radius + 0.26));
    goldBucket.push(cap);
  }

  const add = (b, m) => {
    const g = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (g) {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      parent.add(mesh);
    }
  };
  add(tealBucket, matTeal);
  add(goldBucket, matGold);
  add(redBucket, matCrimson);
}

/**
 * 7. Authentic White Marble Lingxing Gate (汉白玉棂星门 — 圜丘坛 / 孔庙)
 */
export function buildLingxingGate(width, height, matMarble, matCrimson, matGold) {
  const g = new THREE.Group();
  const marbleBucket = [], redBucket = [], goldBucket = [];

  const xs = [-width * 0.48, -width * 0.24, -width * 0.16, width * 0.16, width * 0.24, width * 0.48];
  for (let i = 0; i < xs.length; i++) {
    const isCenter = i === 2 || i === 3;
    const ph = height * (isCenter ? 1.12 : 0.94);
    const col = new THREE.BoxGeometry(0.14, ph, 0.14);
    col.translate(xs[i], ph * 0.5, 0);
    marbleBucket.push(col);

    const fin = new THREE.SphereGeometry(0.095, 7, 6);
    fin.scale(1, 1.5, 1);
    fin.translate(xs[i], ph + 0.1, 0);
    marbleBucket.push(fin);

    const wing = new THREE.BoxGeometry(0.32, 0.08, 0.07);
    wing.translate(xs[i], ph - 0.18, 0);
    marbleBucket.push(wing);
  }

  const spans = [
    { a: xs[0], b: xs[1], h: height * 0.72 },
    { a: xs[2], b: xs[3], h: height * 0.86 },
    { a: xs[4], b: xs[5], h: height * 0.72 },
  ];
  for (const sp of spans) {
    const sw = sp.b - sp.a;
    const cx = (sp.a + sp.b) * 0.5;
    const lintel = new THREE.BoxGeometry(sw + 0.12, 0.14, 0.16);
    lintel.translate(cx, sp.h, 0);
    marbleBucket.push(lintel);

    const door = new THREE.BoxGeometry(sw * 0.88, sp.h * 0.84, 0.07);
    door.translate(cx, sp.h * 0.42, 0);
    redBucket.push(door);

    const stud = new THREE.BoxGeometry(sw * 0.65, 0.07, 0.1);
    stud.translate(cx, sp.h * 0.55, 0);
    goldBucket.push(stud);
  }

  const add = (b, m) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
  };
  add(marbleBucket, matMarble);
  add(redBucket, matCrimson);
  add(goldBucket, matGold);
  return g;
}

/**
 * 8. Master Procedural Chinese Imperial Hall / Gatehouse Builder (单檐/重檐宫殿与门楼)
 */
export function buildImperialHall({
  len = 6.0,
  width = 3.0,
  plinthH = 0.55,
  wallH = 1.95,
  roofH = 1.35,
  doubleEave = false,
  xieshan = true,
  hasStairs = true,
  hasPlaque = false,
  isGate = false,
  isVaultArch = false,
  mats,
}) {
  const g = new THREE.Group();
  const marbleB = [], crimsonB = [], tealB = [], goldB = [], glowB = [], roofB = [], ridgeB = [];

  if (plinthH > 0.05) {
    const pBot = new THREE.BoxGeometry(len + 1.0, plinthH * 0.45, width + 1.0);
    pBot.translate(0, plinthH * 0.225, 0);
    marbleB.push(pBot);
    const pTop = new THREE.BoxGeometry(len + 0.72, plinthH * 0.55, width + 0.72);
    pTop.translate(0, plinthH * 0.725, 0);
    marbleB.push(pTop);

    if (plinthH >= 0.4) {
      const curbH = 0.16;
      for (const sgn of [-1, 1]) {
        const cZ = new THREE.BoxGeometry(len + 0.65, curbH, 0.08);
        cZ.translate(0, plinthH + curbH * 0.5, sgn * (width * 0.5 + 0.3));
        marbleB.push(cZ);
        const cX = new THREE.BoxGeometry(0.08, curbH, width + 0.65);
        cX.translate(sgn * (len * 0.5 + 0.3), plinthH + curbH * 0.5, 0);
        marbleB.push(cX);
      }
    }

    if (hasStairs) {
      const stW = Math.min(len * 0.34, 1.5);
      const stD = Math.max(0.75, plinthH * 1.65);
      const stairFront = buildImperialStairway(g, { width: stW, height: plinthH, depth: stD, steps: 4, hasDanbiRamp: plinthH >= 0.45 }, mats.marble, mats.gold);
      stairFront.position.set(0, 0, width * 0.5 + 0.35 + stD * 0.42);
      g.add(stairFront);
      if (isGate) {
        const stairBack = buildImperialStairway(g, { width: stW, height: plinthH, depth: stD, steps: 4, hasDanbiRamp: false }, mats.marble);
        stairBack.rotation.y = Math.PI;
        stairBack.position.set(0, 0, -(width * 0.5 + 0.35 + stD * 0.42));
        g.add(stairBack);
      }
    }
  }

  const coreL = len * 0.88;
  const coreW = width * 0.82;
  const wallBox = new THREE.BoxGeometry(coreL, wallH, coreW);
  wallBox.translate(0, plinthH + wallH * 0.5, 0);
  crimsonB.push(wallBox);

  const baysX = Math.max(3, Math.min(9, Math.round(len / 0.95)));
  const baysZ = Math.max(2, Math.min(5, Math.round(width / 1.05)));
  const colR = Math.min(0.095, Math.max(0.055, width * 0.028));
  for (let ix = 0; ix <= baysX; ix++) {
    const cx = -len * 0.48 + (ix / baysX) * len * 0.96;
    for (const sgnZ of [-1, 1]) {
      const col = new THREE.CylinderGeometry(colR, colR * 1.06, wallH, 7);
      col.translate(cx, plinthH + wallH * 0.5, sgnZ * width * 0.47);
      crimsonB.push(col);
      const drum = new THREE.CylinderGeometry(colR * 1.45, colR * 1.65, 0.1, 7);
      drum.translate(cx, plinthH + 0.05, sgnZ * width * 0.47);
      marbleB.push(drum);
    }
  }
  for (let iz = 1; iz < baysZ; iz++) {
    const cz = -width * 0.47 + (iz / baysZ) * width * 0.94;
    for (const sgnX of [-1, 1]) {
      const col = new THREE.CylinderGeometry(colR, colR * 1.06, wallH, 7);
      col.translate(sgnX * len * 0.48, plinthH + wallH * 0.5, cz);
      crimsonB.push(col);
    }
  }

  const doorCount = Math.max(1, Math.min(5, baysX - 2));
  for (let i = 0; i < doorCount; i++) {
    const t = doorCount === 1 ? 0.5 : i / (doorCount - 1);
    const dx = -coreL * 0.36 + t * coreL * 0.72;
    const dw = Math.min(0.62, (coreL * 0.65) / Math.max(1, doorCount));
    const dh = wallH * (isVaultArch ? 0.62 : 0.58);
    for (const sgnZ of [-1, 1]) {
      const pane = new THREE.BoxGeometry(dw, dh, 0.06);
      pane.translate(dx, plinthH + wallH * (isVaultArch ? 0.42 : 0.45), sgnZ * (coreW * 0.5 + 0.02));
      glowB.push(pane);
      const bar = new THREE.BoxGeometry(dw + 0.06, 0.05, 0.09);
      bar.translate(dx, plinthH + wallH * 0.45 + dh * 0.5, sgnZ * (coreW * 0.5 + 0.03));
      goldB.push(bar);
    }
  }

  const douY = plinthH + wallH - 0.14;
  const eFang = new THREE.BoxGeometry(len * 0.96, 0.24, width * 0.94);
  eFang.translate(0, douY, 0);
  tealB.push(eFang);

  if (hasPlaque) {
    const plFrame = new THREE.BoxGeometry(Math.min(0.9, len * 0.22), 0.36, 0.08);
    plFrame.translate(0, douY + 0.04, width * 0.51 + 0.06);
    goldB.push(plFrame);
    const plCore = new THREE.BoxGeometry(Math.min(0.78, len * 0.19), 0.26, 0.095);
    plCore.translate(0, douY + 0.04, width * 0.51 + 0.065);
    tealB.push(plCore);
  }

  if (doubleEave) {
    const lowerRoof = createChineseSweptRoof(len + 1.35, width + 1.35, roofH * 0.55, {
      xieshan: false, lift: roofH * 0.18, flare: 0.12, segU: 10, segT: 5,
    });
    lowerRoof.roofGeo.translate(0, plinthH + wallH - 0.02, 0);
    roofB.push(lowerRoof.roofGeo);
    if (lowerRoof.ridgeGeo) {
      lowerRoof.ridgeGeo.translate(0, plinthH + wallH - 0.02, 0);
      ridgeB.push(lowerRoof.ridgeGeo);
    }

    const upY = plinthH + wallH + roofH * 0.38;
    const upWallH = wallH * 0.36;
    const upCore = new THREE.BoxGeometry(len * 0.72, upWallH, width * 0.68);
    upCore.translate(0, upY + upWallH * 0.5, 0);
    crimsonB.push(upCore);

    const upTeal = new THREE.BoxGeometry(len * 0.75, 0.22, width * 0.72);
    upTeal.translate(0, upY + upWallH - 0.06, 0);
    tealB.push(upTeal);

    const upperRoof = createChineseSweptRoof(len * 0.94 + 0.7, width * 0.94 + 0.7, roofH * 0.85, {
      xieshan, lift: roofH * 0.26, flare: 0.15, segU: 10, segT: 6,
    });
    upperRoof.roofGeo.translate(0, upY + upWallH, 0);
    roofB.push(upperRoof.roofGeo);
    if (upperRoof.ridgeGeo) {
      upperRoof.ridgeGeo.translate(0, upY + upWallH, 0);
      ridgeB.push(upperRoof.ridgeGeo);
    }
  } else {
    const mainRoof = createChineseSweptRoof(len + 1.15, width + 1.15, roofH, {
      xieshan, lift: roofH * 0.28, flare: 0.14, segU: 10, segT: 6,
    });
    mainRoof.roofGeo.translate(0, plinthH + wallH - 0.02, 0);
    roofB.push(mainRoof.roofGeo);
    if (mainRoof.ridgeGeo) {
      mainRoof.ridgeGeo.translate(0, plinthH + wallH - 0.02, 0);
      ridgeB.push(mainRoof.ridgeGeo);
    }
  }

  const add = (b, m, cast = true) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
  };
  add(marbleB, mats.marble, true);
  add(crimsonB, mats.crimson, true);
  add(tealB, mats.teal, true);
  add(goldB, mats.gold, false);
  add(glowB, mats.glow, false);
  add(roofB, mats.roof, true);
  add(ridgeB, mats.ridge || mats.gold, true);

  return g;
}

/**
 * ============================================================================
 * ADDITIONAL CLASSIC CHINESE ARCHITECTURAL TYPOLOGIES (For Nationwide Landmarks!)
 * ============================================================================
 */

/**
 * 9. Multi-Storey Chinese Pagoda (多层八角/六角宝塔 — 雷峰塔 / 佛香阁 / 大雁塔 / 应县木塔)
 * Features stepped stone terrace, tapering stories, balcony 平坐, upturned flying eaves on
 * every tier, and a multi-ring gilded 塔刹 spire!
 */
export function buildChinesePagoda({
  stories = 5,
  sides = 8,
  baseR = 3.2,
  storeyH = 1.65,
  plinthH = 1.0,
  mats,
}) {
  const g = new THREE.Group();
  const marbleB = [], wallB = [], tealB = [], roofB = [], ridgeB = [], goldB = [], glowB = [];

  // Stepped polygonal Xumizuo base terrace
  const p1 = new THREE.CylinderGeometry(baseR * 1.48, baseR * 1.56, plinthH * 0.5, sides);
  p1.translate(0, plinthH * 0.25, 0);
  marbleB.push(p1);
  const p2 = new THREE.CylinderGeometry(baseR * 1.28, baseR * 1.32, plinthH * 0.5, sides);
  p2.translate(0, plinthH * 0.75, 0);
  marbleB.push(p2);

  let yCur = plinthH;
  let rCur = baseR;
  for (let s = 0; s < stories; s++) {
    const isTop = s === stories - 1;
    const hCur = storeyH * (s === 0 ? 1.15 : Math.pow(0.94, s));

    // Balcony 平坐 ledge & railing ring
    if (s > 0) {
      const deck = new THREE.CylinderGeometry(rCur * 1.18, rCur * 1.12, 0.14, sides);
      deck.translate(0, yCur + 0.07, 0);
      marbleB.push(deck);
      const rail = new THREE.TorusGeometry(rCur * 1.14, 0.045, 5, sides);
      rail.rotateX(Math.PI / 2);
      rail.translate(0, yCur + 0.28, 0);
      wallB.push(rail);
    }

    // Core shaft + corner timber columns + warm arched/lattice window bays
    const shaft = new THREE.CylinderGeometry(rCur * 0.96, rCur, hCur, sides);
    shaft.translate(0, yCur + hCur * 0.5, 0);
    wallB.push(shaft);

    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const col = new THREE.CylinderGeometry(0.07, 0.08, hCur, 6);
      col.translate(Math.cos(a) * (rCur * 1.04), yCur + hCur * 0.5, Math.sin(a) * (rCur * 1.04));
      wallB.push(col);

      // Glowing arched niche on cardinal/alternate faces
      if (k % 2 === 0) {
        const midA = ((k + 0.5) / sides) * Math.PI * 2;
        const win = new THREE.BoxGeometry(rCur * 0.34, hCur * 0.48, 0.08);
        win.rotateY(-midA + Math.PI * 0.5);
        win.translate(Math.cos(midA) * (rCur * 0.94), yCur + hCur * 0.45, Math.sin(midA) * (rCur * 0.94));
        glowB.push(win);
      }
    }

    // Qing-Lv Dougong band beneath each tier's flying eave
    const dg = new THREE.CylinderGeometry(rCur * 1.08, rCur * 1.02, 0.24, sides);
    dg.translate(0, yCur + hCur - 0.1, 0);
    tealB.push(dg);

    // Upturned flying eave polygonal roof!
    const eaveH = isTop ? rCur * 0.92 : Math.max(0.55, rCur * 0.34);
    const eaveRBot = rCur * (isTop ? 1.52 : 1.48);
    const eaveRTop = isTop ? 0.1 : rCur * 0.86;
    const roof = createPolygonalSweptRoof(sides, eaveRBot, eaveRTop, eaveH, {
      lift: eaveH * 0.28,
      flare: 0.18,
      segT: 6,
    });
    roof.roofGeo.translate(0, yCur + hCur - 0.02, 0);
    roofB.push(roof.roofGeo);
    if (roof.ridgeGeo) {
      roof.ridgeGeo.translate(0, yCur + hCur - 0.02, 0);
      ridgeB.push(roof.ridgeGeo);
    }

    yCur += hCur + (isTop ? eaveH : eaveH * 0.62);
    rCur *= 0.87;
  }

  // Crowning multi-ring 塔刹 (Pagoda Finial Spire: 仰莲座 + 相轮九环 + 宝珠!)
  const lotus = new THREE.CylinderGeometry(0.32, 0.44, 0.26, 12);
  lotus.translate(0, yCur + 0.1, 0);
  goldB.push(lotus);
  const spireLen = Math.max(1.4, baseR * 0.55);
  const rod = new THREE.CylinderGeometry(0.05, 0.12, spireLen, 8);
  rod.translate(0, yCur + 0.2 + spireLen * 0.5, 0);
  goldB.push(rod);
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.TorusGeometry(0.24 - i * 0.032, 0.035, 6, 14);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, yCur + 0.38 + i * (spireLen * 0.14), 0);
    goldB.push(ring);
  }
  const orb = new THREE.SphereGeometry(0.18, 10, 8);
  orb.scale(1, 1.35, 1);
  orb.translate(0, yCur + 0.26 + spireLen, 0);
  goldB.push(orb);

  const add = (b, m, cast = true) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
  };
  add(marbleB, mats.marble, true);
  add(wallB, mats.wall || mats.crimson, true);
  add(tealB, mats.teal, true);
  add(glowB, mats.glow, false);
  add(roofB, mats.roof, true);
  add(ridgeB, mats.ridge || mats.gold, true);
  add(goldB, mats.gold, true);
  return g;
}

/**
 * 10. Grand Landmark Multi-Storey Scenic Tower (高台重檐名楼 — 黄鹤楼 / 岳阳楼 / 滕王阁 / 蓬莱阁)
 * Features massive battered stone/brick terrace + tapering multi-eave halls with veranda colonnades!
 */
export function buildGrandTowerPavilion({
  baseW = 10.0,
  baseD = 8.0,
  terraceH = 2.4,
  stories = 3,
  mats,
}) {
  const g = new THREE.Group();
  const stoneB = [], marbleB = [];

  // Massive battered stone high terrace (高台基座)
  const terrace = new THREE.CylinderGeometry(0.71, 0.78, terraceH, 4);
  terrace.rotateY(Math.PI / 4);
  terrace.scale(baseW, 1, baseD);
  terrace.translate(0, terraceH * 0.5, 0);
  stoneB.push(terrace);

  // White marble parapet rim around terrace top
  const rim = new THREE.BoxGeometry(baseW * 1.02, 0.24, baseD * 1.02);
  rim.translate(0, terraceH + 0.1, 0);
  marbleB.push(rim);

  const st = buildImperialStairway(g, { width: Math.min(2.6, baseW * 0.3), height: terraceH, depth: terraceH * 1.45, steps: 8, hasDanbiRamp: true }, mats.marble, mats.gold);
  st.position.set(0, 0, baseD * 0.5 + terraceH * 0.65);
  g.add(st);

  let yCur = terraceH + 0.22;
  let curW = baseW * 0.78;
  let curD = baseD * 0.74;
  for (let s = 0; s < stories; s++) {
    const isTop = s === stories - 1;
    const wH = 1.85 * Math.pow(0.92, s);
    const rH = isTop ? 1.85 : 0.95;
    const tier = buildImperialHall({
      len: curW,
      width: curD,
      plinthH: s === 0 ? 0.32 : 0.12,
      wallH: wH,
      roofH: rH,
      doubleEave: false,
      xieshan: true,
      hasStairs: false,
      hasPlaque: s === 0 || isTop,
      mats,
    });
    tier.position.y = yCur;
    g.add(tier);
    yCur += (s === 0 ? 0.32 : 0.12) + wH + rH * 0.45;
    curW *= 0.76;
    curD *= 0.76;
  }

  const sGeo = normalizeAndMerge(stoneB);
  for (const x of stoneB) x.dispose();
  if (sGeo) {
    const m = new THREE.Mesh(sGeo, mats.cityBrick || mats.bluestone || mats.marble);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  const mGeo = normalizeAndMerge(marbleB);
  for (const x of marbleB) x.dispose();
  if (mGeo) {
    const m = new THREE.Mesh(mGeo, mats.marble);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  return g;
}

/**
 * 11. Authentic Chinese Ceremonial Paifang / Pailou Archway (三间四柱五楼 / 五间六柱七楼牌坊)
 */
export function buildChinesePaifang({
  bays = 3, // 3 (四柱三间) or 5 (六柱五间)
  width = 6.2,
  height = 3.6,
  mats,
}) {
  const g = new THREE.Group();
  const stoneB = [], colB = [], tealB = [], goldB = [], roofB = [], ridgeB = [];

  const numCols = bays + 1;
  const colXs = [];
  for (let i = 0; i < numCols; i++) {
    colXs.push(-width * 0.5 + (i / (numCols - 1)) * width);
  }

  const centerIdx = (numCols - 1) * 0.5;
  for (let i = 0; i < numCols; i++) {
    const distFromCenter = Math.abs(i - centerIdx);
    const colH = height * (distFromCenter < 0.7 ? 1.0 : distFromCenter < 1.7 ? 0.84 : 0.72);
    // Carved stone drum base (抱鼓石 / 夹杆石!)
    const drum = new THREE.BoxGeometry(0.32, 0.55, 0.62);
    drum.translate(colXs[i], 0.275, 0);
    stoneB.push(drum);
    // Tall lacquered pillar
    const col = new THREE.CylinderGeometry(0.11, 0.125, colH, 8);
    col.translate(colXs[i], colH * 0.5, 0);
    colB.push(col);
  }

  // Span lintel beams (额枋) + staggered swept mini-roofs (明楼 / 次楼 / 边楼!)
  for (let b = 0; b < bays; b++) {
    const x0 = colXs[b], x1 = colXs[b + 1];
    const spanW = x1 - x0;
    const cx = (x0 + x1) * 0.5;
    const isCenter = b === Math.floor(bays / 2);
    const beamY = height * (isCenter ? 0.78 : Math.abs(b - Math.floor(bays / 2)) === 1 ? 0.66 : 0.56);

    const beam1 = new THREE.BoxGeometry(spanW, 0.22, 0.22);
    beam1.translate(cx, beamY, 0);
    tealB.push(beam1);

    const beam2 = new THREE.BoxGeometry(spanW, 0.16, 0.26);
    beam2.translate(cx, beamY + 0.34, 0);
    goldB.push(beam2);

    if (isCenter) {
      const plaque = new THREE.BoxGeometry(Math.min(0.9, spanW * 0.52), 0.38, 0.12);
      plaque.translate(cx, beamY + 0.18, 0.1);
      goldB.push(plaque);
    }

    const rH = isCenter ? 0.72 : 0.56;
    const roof = createChineseSweptRoof(spanW + 0.42, 1.15, rH, {
      xieshan: true, lift: rH * 0.34, flare: 0.18, segU: 6, segT: 4,
    });
    roof.roofGeo.translate(cx, beamY + 0.42, 0);
    roofB.push(roof.roofGeo);
    if (roof.ridgeGeo) {
      roof.ridgeGeo.translate(cx, beamY + 0.42, 0);
      ridgeB.push(roof.ridgeGeo);
    }
  }

  const add = (b, m) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
    }
  };
  add(stoneB, mats.marble);
  add(colB, mats.crimson);
  add(tealB, mats.teal);
  add(goldB, mats.gold);
  add(roofB, mats.roof);
  add(ridgeB, mats.ridge || mats.gold);
  return g;
}

/**
 * 12. Jiangnan / Huizhou White-Wall Matou-Wall Hall (江南粉墙黛瓦 · 徽派马头墙厅堂)
 */
export function buildHuizhouMatouWallHall({
  len = 5.4,
  width = 3.2,
  wallH = 2.1,
  roofH = 1.25,
  stepCount = 3,
  mats,
}) {
  const g = new THREE.Group();
  const stoneB = [], whiteB = [], woodB = [], tileB = [], glowB = [];

  // Bluestone plinth
  const plinth = new THREE.BoxGeometry(len + 0.4, 0.32, width + 0.4);
  plinth.translate(0, 0.16, 0);
  stoneB.push(plinth);

  // Whitewashed lime-plaster hall body (粉墙)
  const core = new THREE.BoxGeometry(len, wallH, width);
  core.translate(0, 0.32 + wallH * 0.5, 0);
  whiteB.push(core);

  // Dark chestnut wood front colonnade & carved lattice window strip (栗壳木构)
  const bays = Math.max(3, Math.round(len / 1.2));
  for (let i = 0; i <= bays; i++) {
    const x = -len * 0.46 + (i / bays) * len * 0.92;
    const col = new THREE.BoxGeometry(0.11, wallH, 0.11);
    col.translate(x, 0.32 + wallH * 0.5, width * 0.5 + 0.04);
    woodB.push(col);
  }
  const winStrip = new THREE.BoxGeometry(len * 0.72, wallH * 0.44, 0.06);
  winStrip.translate(0, 0.32 + wallH * 0.46, width * 0.5 + 0.02);
  glowB.push(winStrip);

  // Crisp pitched dark-grey tile roof (黛瓦人字坡屋顶)
  const roof = createChineseSweptRoof(len - 0.15, width + 0.75, roofH, {
    xieshan: false, ridgeFrac: 0.96, lift: roofH * 0.14, flare: 0.06, segU: 6, segT: 5,
  });
  roof.roofGeo.translate(0, 0.32 + wallH - 0.02, 0);
  tileB.push(roof.roofGeo);
  if (roof.ridgeGeo) {
    roof.ridgeGeo.translate(0, 0.32 + wallH - 0.02, 0);
    tileB.push(roof.ridgeGeo);
  }

  // Iconic Stepped Horse-Head Fire Gable Walls (两侧阶梯状马头墙 + 黛瓦翘檐帽!)
  for (const sgnX of [-1, 1]) {
    const gx = sgnX * (len * 0.5 + 0.08);
    for (let st = 0; st < stepCount; st++) {
      const f = st / stepCount;
      const stepSpanZ = (width + 0.55) * (1 - f * 0.64);
      const stepTopY = 0.32 + wallH + 0.35 + f * (roofH + 0.35);
      const stepBaseY = 0.32;
      const wallSeg = new THREE.BoxGeometry(0.2, stepTopY - stepBaseY, stepSpanZ);
      wallSeg.translate(gx, (stepTopY + stepBaseY) * 0.5, 0);
      whiteB.push(wallSeg);

      // Overhanging upturned dark-tile 马头墙 coping cap!
      const cap = new THREE.BoxGeometry(0.42, 0.14, stepSpanZ + 0.24);
      cap.translate(gx, stepTopY + 0.06, 0);
      tileB.push(cap);
    }
  }

  const add = (b, m, cast = true) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = cast; mesh.receiveShadow = true; g.add(mesh);
    }
  };
  add(stoneB, mats.bluestone || mats.marble, true);
  add(whiteB, mats.plasterWhite || mats.marble, true);
  add(woodB, mats.woodChestnut || mats.crimson, true);
  add(tileB, mats.inkTile || mats.roof, true);
  add(glowB, mats.glow, false);
  return g;
}

/**
 * 13. Authentic Chinese Stone Arch Bridge & Covered Wind-Rain Bridge (十七孔桥 / 玉带桥 / 风雨廊桥)
 * Oriented along +X from -length/2 to +length/2!
 */
export function buildChineseArchBridge({
  length = 18.0,
  width = 2.6,
  arches = 5,         // 1 = 玉带桥/断桥, 5-17 = 十七孔桥/卢沟桥!
  archHeight = 1.65,
  covered = false,    // true = 风雨廊桥 (with swept tiled roof & columns!)
  mats,
}) {
  const g = new THREE.Group();
  const stoneB = [], marbleB = [], colB = [], roofB = [], ridgeB = [];

  const deckY = (u) => {
    // Graceful humpback curve (u in [-1, 1]): smoothly lands flush at causeway level (0.14) at both ends!
    return 0.14 + archHeight * (1 - u * u);
  };

  // Build bridge body from sliced arched segments with deep grounded abutments/piers (-1.5u below water!)
  const spanLen = length / arches;
  const subPerArch = 10;
  for (let a = 0; a < arches; a++) {
    const xStart = -length * 0.5 + a * spanLen;
    const xCenter = xStart + spanLen * 0.5;
    const uMid = xCenter / (length * 0.5);
    const localMaxH = Math.max(0.45, deckY(uMid) - 0.34);

    // Deeply grounded stone pier extending firmly into lakebed (-1.5u)
    const pTop = deckY(xStart / (length * 0.5));
    const pierH = pTop + 1.5;
    const pier = new THREE.BoxGeometry(Math.min(0.85, spanLen * 0.24), pierH, width * 1.10);
    pier.translate(xStart, pTop - pierH * 0.5, 0);
    stoneB.push(pier);

    for (let s = 0; s < subPerArch; s++) {
      const f0 = s / subPerArch;
      const f1 = (s + 1) / subPerArch;
      const fm = (f0 + f1) * 0.5;
      const sx = xStart + fm * spanLen;
      const u = sx / (length * 0.5);
      const topY = deckY(u);
      // Graceful arch soffit dipping into water at pier footings (never floating!)
      const archSin = Math.sin(fm * Math.PI);
      const botY = archSin * localMaxH * 0.78 - 0.32;
      const thick = Math.max(0.32, topY - botY);
      const seg = new THREE.BoxGeometry(spanLen / subPerArch + 0.08, thick, width);
      seg.translate(sx, botY + thick * 0.5, 0);
      stoneB.push(seg);
    }
  }
  // End grounded abutment pier + gentle flared stone ramp approaches at both ends
  const endTop = deckY(1);
  const endPierH = endTop + 1.5;
  const endPier = new THREE.BoxGeometry(Math.min(0.85, spanLen * 0.24), endPierH, width * 1.10);
  endPier.translate(length * 0.5, endTop - endPierH * 0.5, 0);
  stoneB.push(endPier);
  for (const sgn of [-1, 1]) {
    const ramp = new THREE.BoxGeometry(1.4, 1.55, width * 1.14);
    ramp.translate(sgn * (length * 0.5 + 0.65), endTop - 0.78, 0);
    stoneB.push(ramp);
  }

  // Carved marble parapets & repeating 望柱 posts along both sides!
  const postCnt = Math.max(6, Math.round(length / 1.35));
  for (const sgnZ of [-1, 1]) {
    const pz = sgnZ * (width * 0.5 - 0.1);
    for (let i = 0; i <= postCnt; i++) {
      const u = -1 + (i / postCnt) * 2;
      const x = u * length * 0.5;
      const y = deckY(u);
      const post = new THREE.BoxGeometry(0.13, 0.52, 0.13);
      post.translate(x, y + 0.26, pz);
      marbleB.push(post);
      const cap = new THREE.SphereGeometry(0.08, 6, 5);
      cap.translate(x, y + 0.55, pz);
      marbleB.push(cap);
      if (i < postCnt) {
        const uNext = -1 + ((i + 1) / postCnt) * 2;
        const xNext = uNext * length * 0.5;
        const yNext = deckY(uNext);
        const dx = xNext - x, dy = yNext - y;
        const segL = Math.hypot(dx, dy);
        const panel = new THREE.BoxGeometry(segL + 0.03, 0.34, 0.07);
        panel.rotateZ(Math.atan2(dy, dx));
        panel.translate((x + xNext) * 0.5, (y + yNext) * 0.5 + 0.22, pz);
        marbleB.push(panel);
      }
    }
  }

  // Optional Covered Wind-Rain Bridge Pavilion Roof (风雨廊桥!)
  if (covered) {
    const covLen = length * 0.72;
    const baseDeck = deckY(0.45);
    const cols = Math.max(4, Math.round(covLen / 1.8));
    for (let i = 0; i <= cols; i++) {
      const cx = -covLen * 0.5 + (i / cols) * covLen;
      const cy = deckY(cx / (length * 0.5));
      for (const sgnZ of [-1, 1]) {
        const col = new THREE.CylinderGeometry(0.07, 0.08, 1.55, 6);
        col.translate(cx, cy + 0.775, sgnZ * (width * 0.45));
        colB.push(col);
      }
    }
    const covRoof = createChineseSweptRoof(covLen + 1.0, width + 0.9, 0.95, {
      xieshan: true, lift: 0.26, flare: 0.14, segU: 8, segT: 5,
    });
    covRoof.roofGeo.translate(0, deckY(0) + 1.48, 0);
    roofB.push(covRoof.roofGeo);
    if (covRoof.ridgeGeo) {
      covRoof.ridgeGeo.translate(0, deckY(0) + 1.48, 0);
      ridgeB.push(covRoof.ridgeGeo);
    }
  }

  const add = (b, m) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
    }
  };
  add(stoneB, mats.bluestone || mats.marble);
  add(marbleB, mats.marble);
  add(colB, mats.crimson);
  add(roofB, mats.roof);
  add(ridgeB, mats.ridge || mats.gold);
  return g;
}

/**
 * 14. Chinese Imperial / Garden Covered Corridor (长廊 / 七十二长廊 / 苏州曲廊)
 * Follows ANY 2D polyline `points = [[x0, z0], [x1, z1], ...]`, automatically sampling terrain height!
 */
export function buildCoveredCorridor({
  points,
  getGroundHeightFn = () => 0,
  width = 1.65,
  wallH = 1.45,
  roofH = 0.72,
  mats,
}) {
  const g = new THREE.Group();
  const stoneB = [], colB = [], tealB = [], roofB = [], ridgeB = [];

  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.8) continue;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const gy = getGroundHeightFn(mx, mz);
    const yaw = -Math.atan2(bz - az, bx - ax);

    // Continuous stone curb foundation
    const plinth = new THREE.BoxGeometry(len + 0.25, 0.26, width + 0.3);
    plinth.rotateY(yaw); plinth.translate(mx, gy + 0.13, mz);
    stoneB.push(plinth);

    // Repeating rhythmic vermilion columns + 美人靠 low benches
    const bays = Math.max(2, Math.round(len / 1.55));
    for (let k = 0; k <= bays; k++) {
      const u = -len * 0.5 + (k / bays) * len;
      for (const sgnZ of [-1, 1]) {
        const col = new THREE.CylinderGeometry(0.06, 0.068, wallH, 6);
        col.translate(u, 0.26 + wallH * 0.5, sgnZ * (width * 0.45));
        col.rotateY(yaw); col.translate(mx, gy, mz);
        colB.push(col);
      }
    }
    // Painted Suzhou-style beam band (苏式彩画额枋)
    const beam = new THREE.BoxGeometry(len + 0.15, 0.22, width * 0.94);
    beam.rotateY(yaw); beam.translate(mx, gy + 0.26 + wallH - 0.1, mz);
    tealB.push(beam);

    // Curved pitched corridor roof
    const rf = createChineseSweptRoof(len + 0.55, width + 0.85, roofH, {
      xieshan: false, ridgeFrac: 0.94, lift: roofH * 0.16, flare: 0.06, segU: 6, segT: 4,
    });
    rf.roofGeo.rotateY(yaw); rf.roofGeo.translate(mx, gy + 0.26 + wallH - 0.02, mz);
    roofB.push(rf.roofGeo);
    if (rf.ridgeGeo) {
      rf.ridgeGeo.rotateY(yaw); rf.ridgeGeo.translate(mx, gy + 0.26 + wallH - 0.02, mz);
      ridgeB.push(rf.ridgeGeo);
    }
  }

  const add = (b, m) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
    }
  };
  add(stoneB, mats.marble);
  add(colB, mats.crimson);
  add(tealB, mats.teal);
  add(roofB, mats.roof);
  add(ridgeB, mats.ridge || mats.gold);
  return g;
}

/**
 * 15. Fortified Ming/Qing City Gate & Watchtower (城台券洞 + 垛口 + 重檐歇山城门楼 — 西安城墙 / 正阳门 / 天安门)
 */
export function buildCityGateTower({
  width = 11.0,
  depth = 5.4,
  wallH = 3.2,
  arches = 3, // 1 or 3 arched gate portals
  mats,
}) {
  const g = new THREE.Group();
  const wallB = [], voidB = [], marbleB = [];

  // Battered city wall bastion platform (收分城台)
  const bastion = new THREE.CylinderGeometry(0.71, 0.77, wallH, 4);
  bastion.rotateY(Math.PI / 4);
  bastion.scale(width, 1, depth);
  bastion.translate(0, wallH * 0.5, 0);
  wallB.push(bastion);

  // Crenellated crenellations (城墙垛口女墙!)
  const merlons = Math.max(6, Math.round(width / 1.05));
  for (let i = 0; i <= merlons; i++) {
    const x = -width * 0.48 + (i / merlons) * width * 0.96;
    for (const sgnZ of [-1, 1]) {
      const merl = new THREE.BoxGeometry(0.52, 0.42, 0.22);
      merl.translate(x, wallH + 0.21, sgnZ * (depth * 0.48));
      wallB.push(merl);
    }
  }

  // Arched recessed gate portals (券洞城门洞!)
  const archSpacing = width / (arches + 1);
  for (let a = 0; a < arches; a++) {
    const ax = -width * 0.5 + (a + 1) * archSpacing;
    const isCenter = arches === 3 && a === 1;
    const aw = isCenter ? 1.45 : 1.15;
    const ah = isCenter ? wallH * 0.64 : wallH * 0.54;
    for (const sgnZ of [-1, 1]) {
      const portal = new THREE.BoxGeometry(aw, ah * 0.72, 0.35);
      portal.translate(ax, ah * 0.36, sgnZ * (depth * 0.5 + 0.04));
      voidB.push(portal);
      const archTop = new THREE.CylinderGeometry(aw * 0.5, aw * 0.5, 0.35, 12);
      archTop.rotateX(Math.PI / 2);
      archTop.translate(ax, ah * 0.72, sgnZ * (depth * 0.5 + 0.04));
      voidB.push(archTop);
      // White marble arch trim surround
      const trim = new THREE.TorusGeometry(aw * 0.52, 0.065, 6, 12, Math.PI);
      trim.translate(ax, ah * 0.72, sgnZ * (depth * 0.5 + 0.16));
      marbleB.push(trim);
    }
  }

  // Grand double-eave watchtower perched atop the bastion!
  const tower = buildImperialHall({
    len: width * 0.78,
    width: depth * 0.66,
    plinthH: 0.38,
    wallH: 2.15,
    roofH: 1.85,
    doubleEave: true,
    xieshan: true,
    hasStairs: false,
    hasPlaque: true,
    mats,
  });
  tower.position.y = wallH;
  g.add(tower);

  const darkVoidMat = new THREE.MeshStandardMaterial({ color: '#2b2524', roughness: 0.95, metalness: 0.0 });
  const add = (b, m) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
    }
  };
  add(wallB, mats.cityBrick || mats.crimson);
  add(voidB, darkVoidMat);
  add(marbleB, mats.marble);
  return g;
}

/**
 * 16. Traditional Beijing Siheyuan Courtyard Compound (北京四合院合院单元: 正房+东西厢房+倒座房+影壁)
 */
export function buildSiheyuanCompound({
  width = 8.6,
  depth = 9.4,
  mats,
}) {
  const g = new THREE.Group();
  const hallMats = { ...mats, roof: mats.greyTile || mats.roof, ridge: mats.greyTile || mats.ridge };

  // North Main Hall (正房)
  const mainHall = buildImperialHall({
    len: width * 0.68, width: 2.2, plinthH: 0.34, wallH: 1.45, roofH: 0.92,
    xieshan: false, hasStairs: true, mats: hallMats,
  });
  mainHall.position.set(0, 0, -depth * 0.5 + 1.45);
  g.add(mainHall);

  // East & West Wing Halls (东西厢房)
  for (const sgnX of [-1, 1]) {
    const wing = buildImperialHall({
      len: depth * 0.44, width: 1.75, plinthH: 0.22, wallH: 1.25, roofH: 0.78,
      xieshan: false, hasStairs: false, mats: hallMats,
    });
    wing.rotation.y = Math.PI * 0.5;
    wing.position.set(sgnX * (width * 0.5 - 1.1), 0, 0.35);
    g.add(wing);
  }

  // South Gatehouse / Opposite Hall (倒座房)
  const southHall = buildImperialHall({
    len: width * 0.62, width: 1.65, plinthH: 0.18, wallH: 1.2, roofH: 0.72,
    xieshan: false, hasStairs: false, isGate: true, mats: hallMats,
  });
  southHall.position.set(-width * 0.08, 0, depth * 0.5 - 1.05);
  g.add(southHall);

  // Enclosing grey-brick courtyard walls + 影壁 (Spirit Screen Wall)
  const wallB = [], capB = [];
  const addWall = (cx, cz, l, w) => {
    const b = new THREE.BoxGeometry(l, 0.95, w);
    b.translate(cx, 0.475, cz); wallB.push(b);
    const c = new THREE.BoxGeometry(l + 0.12, 0.18, w + 0.16);
    c.translate(cx, 1.02, cz); capB.push(c);
  };
  addWall(0, -depth * 0.5, width, 0.24);
  addWall(0, depth * 0.5, width, 0.24);
  addWall(-width * 0.5, 0, 0.24, depth);
  addWall(width * 0.5, 0, 0.24, depth);
  // Spirit Screen Wall (影壁) inside SE entrance!
  addWall(width * 0.34, depth * 0.34, 1.4, 0.2);

  const wGeo = normalizeAndMerge(wallB);
  for (const x of wallB) x.dispose();
  if (wGeo) { const m = new THREE.Mesh(wGeo, mats.cityBrick || mats.bluestone); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  const cGeo = normalizeAndMerge(capB);
  for (const x of capB) x.dispose();
  if (cGeo) { const m = new THREE.Mesh(cGeo, mats.greyTile || mats.roof); m.castShadow = true; g.add(m); }
  return g;
}

/**
 * 17. Waterside Pavilion / Stone Boat Terrace (水榭 / 临水亭阁 — 颐和园 / 苏州园林)
 */
export function buildWatersidePavilion({
  len = 4.6,
  width = 2.8,
  deckY = 0.65,
  mats,
}) {
  const g = new THREE.Group();
  const stoneB = [], colB = [], roofB = [], ridgeB = [];

  // Stone piers descending into water + cantilevered platform deck
  for (const sx of [-0.42, 0, 0.42]) {
    for (const sz of [-0.4, 0.4]) {
      const pier = new THREE.BoxGeometry(0.35, deckY + 1.1, 0.35);
      pier.translate(sx * len, (deckY - 1.1) * 0.5, sz * width);
      stoneB.push(pier);
    }
  }
  const deck = new THREE.BoxGeometry(len + 0.8, 0.22, width + 0.8);
  deck.translate(0, deckY, 0);
  stoneB.push(deck);

  // Open veranda columns + low 美人靠 rails
  for (const sx of [-0.45, -0.15, 0.15, 0.45]) {
    for (const sz of [-0.44, 0.44]) {
      const col = new THREE.CylinderGeometry(0.065, 0.072, 1.55, 6);
      col.translate(sx * len, deckY + 0.11 + 0.775, sz * width);
      colB.push(col);
    }
  }
  const rf = createChineseSweptRoof(len + 1.0, width + 1.0, 1.15, {
    xieshan: true, lift: 0.34, flare: 0.18, segU: 8, segT: 5,
  });
  rf.roofGeo.translate(0, deckY + 1.64, 0);
  roofB.push(rf.roofGeo);
  if (rf.ridgeGeo) {
    rf.ridgeGeo.translate(0, deckY + 1.64, 0);
    ridgeB.push(rf.ridgeGeo);
  }

  const add = (b, m) => {
    const geo = normalizeAndMerge(b);
    for (const x of b) x.dispose();
    if (geo) { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); }
  };
  add(stoneB, mats.marble);
  add(colB, mats.crimson);
  add(roofB, mats.roof);
  add(ridgeB, mats.ridge || mats.gold);
  return g;
}

/**
 * 18. Computes the oriented bounding box (center, len, width, yaw) of a 2D OSM polygon
 * aligned to its longest edge — so curved Chinese roofs match slightly angled halls 1:1!
 */
export function computePolygonOBB(ring) {
  if (!ring || ring.length < 3) return null;
  let bestLen = -1, bestAng = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const dx = ring[i + 1][0] - ring[i][0];
    const dz = ring[i + 1][1] - ring[i][1];
    const l = Math.hypot(dx, dz);
    if (l > bestLen) {
      bestLen = l;
      bestAng = Math.atan2(dz, dx);
    }
  }
  const c = Math.cos(-bestAng), s = Math.sin(-bestAng);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of ring) {
    const u = x * c - z * s;
    const v = x * s + z * c;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  const len = maxU - minU;
  const width = maxV - minV;
  const mu = (minU + maxU) * 0.5;
  const mv = (minV + maxV) * 0.5;
  const ca = Math.cos(bestAng), sa = Math.sin(bestAng);
  const cx = mu * ca - mv * sa;
  const cz = mu * sa + mv * ca;
  if (width > len) {
    return { cx, cz, len: width, width: len, yaw: -(bestAng + Math.PI * 0.5) };
  }
  return { cx, cz, len, width, yaw: -bestAng };
}
