import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, gisPolyToShape } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';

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

function normalizeAndMerge(bucket) {
  if (bucket.length === 0) return null;
  const norm = [];
  for (let i = 0; i < bucket.length; i++) {
    const src = bucket[i];
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    norm.push(g);
  }
  const merged = BufferGeometryUtils.mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!merged) return null;
  merged.computeVertexNormals();
  return merged;
}

/**
 * Resamples a 2D polyline at uniform world-unit spacing and smooths DEM elevation slightly
 * so Ming stone masonry flows naturally over rugged mountain ridges.
 */
function resampleWallPolyline(pts, step = 1.45) {
  if (!pts || pts.length < 2) return [];
  const raw = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) continue;
    const count = Math.max(1, Math.round(len / step));
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      raw.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  const ys = raw.map(([x, z]) => getGroundHeight(x, z));
  // 2-pass gentle ridge smoothing along the wall spine
  let smY = ys.slice();
  for (let pass = 0; pass < 2; pass++) {
    const next = smY.slice();
    for (let i = 1; i < smY.length - 1; i++) {
      next[i] = smY[i - 1] * 0.22 + smY[i] * 0.56 + smY[i + 1] * 0.22;
    }
    smY = next;
  }
  return raw.map(([x, z], i) => ({ x, y: smY[i], z }));
}

function pushQuad(arr, a, b, c, d) {
  arr.push(
    a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
    a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
  );
}

/**
 * Stitches connected Great Wall polyline segments into continuous longest chains
 * so our 10,800-strand red furry plushie can hike smoothly along a long iconic Badaling stretch!
 */
function buildLongestWallChain(wallSegments) {
  const segs = (wallSegments || [])
    .filter((s) => s.pts && s.pts.length >= 2)
    .map((s) => s.pts.slice());
  if (segs.length === 0) return [];

  const used = new Array(segs.length).fill(false);
  const chains = [];
  const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  for (let startIdx = 0; startIdx < segs.length; startIdx++) {
    if (used[startIdx]) continue;
    used[startIdx] = true;
    let chain = segs[startIdx].slice();

    let grew = true;
    while (grew) {
      grew = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestMode = '';
      let bestD = 9.0; // connect segments within 9 units (spanning watchtower footprints!)

      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        const s = segs[i];
        const s0 = s[0], s1 = s[s.length - 1];
        const dTail0 = dist2(tail, s0);
        const dTail1 = dist2(tail, s1);
        const dHead1 = dist2(head, s1);
        const dHead0 = dist2(head, s0);
        if (dTail0 < bestD) { bestD = dTail0; bestIdx = i; bestMode = 't0'; }
        if (dTail1 < bestD) { bestD = dTail1; bestIdx = i; bestMode = 't1'; }
        if (dHead1 < bestD) { bestD = dHead1; bestIdx = i; bestMode = 'h1'; }
        if (dHead0 < bestD) { bestD = dHead0; bestIdx = i; bestMode = 'h0'; }
      }
      if (bestIdx >= 0) {
        used[bestIdx] = true;
        const s = segs[bestIdx];
        if (bestMode === 't0') chain = chain.concat(s);
        else if (bestMode === 't1') chain = chain.concat(s.slice().reverse());
        else if (bestMode === 'h1') chain = s.concat(chain);
        else if (bestMode === 'h0') chain = s.slice().reverse().concat(chain);
        grew = true;
      }
    }
    chains.push(chain);
  }

  // Prefer the longest continuous Great Wall chain passing right through Badaling North/Guancheng core (北一楼 -> 北八楼)!
  let bestChain = chains[0] || [];
  let bestScore = -1;
  for (const ch of chains) {
    let totalLen = 0;
    let minCoreD = Infinity;
    for (let i = 0; i < ch.length; i++) {
      // Favor the iconic core stretch between Guancheng (-10, 25) and North 8th Tower (118, -93)
      const dC = Math.min(Math.hypot(ch[i][0] - 40, ch[i][1] + 20), Math.hypot(ch[i][0] + 10, ch[i][1] - 25));
      if (dC < minCoreD) minCoreD = dC;
      if (i > 0) totalLen += dist2(ch[i - 1], ch[i]);
    }
    const score = totalLen * (minCoreD < 45 ? 3.0 : minCoreD < 95 ? 1.4 : 0.35);
    if (score > bestScore) {
      bestScore = score;
      bestChain = ch;
    }
  }
  return bestChain;
}

/**
 * Symmetric 4-sided Ming hipped/gable roof geometry for watchtower pavilions & traditional scenic buildings!
 */
function createChineseRoofGeometry(len, width, height) {
  const hw = width * 0.5;
  const hl = len * 0.5;
  const topHW = hw * 0.16;
  const topHL = Math.max(0.25, hl - hw * 0.65);
  const v = [
    [-hl, 0, -hw], [hl, 0, -hw], [hl, 0, hw], [-hl, 0, hw],
    [-topHL, height, -topHW], [topHL, height, -topHW], [topHL, height, topHW], [-topHL, height, topHW],
  ];
  const pos = [];
  pushQuad(pos, v[4], v[7], v[6], v[5]);
  pushQuad(pos, v[0], v[4], v[5], v[1]);
  pushQuad(pos, v[1], v[5], v[6], v[2]);
  pushQuad(pos, v[2], v[6], v[7], v[3]);
  pushQuad(pos, v[3], v[7], v[4], v[0]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the 1:1 Badaling Great Wall Architecture:
 * - Continuous battered Ming granite ramparts with deep mountain-anchoring plinths
 * - Paved walkway deck (`马道`), inner parapet (`宇墙`), outer crenellated battlements (`垛口`)
 * - Authentic multi-story Ming Watchtowers (`敌楼` 北一楼~北十二楼, 南一楼~南七楼, 关城) with arched glowing windows & grey-tile `铺房` roofs
 * - Night Great Wall ("夜长城") warm golden dragon illumination along the entire ridge!
 * - Moving Badaling Scenic Cable Cars (`索道`) & traditional scenic valley buildings + road-locked vehicles!
 */
export function buildGreatWallAndBuildings(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'BadalingGreatWall';
  const rand = mulberry32(15050909);

  // Materials (with thin snow coating + silky rounded-corner boundary dissolve!)
  const makeStoneMat = (hex, thresh = 0.42) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: 0.89,
        metalness: 0.0,
        flatShading: true,
      }),
      { pattern: 'roof', coverage: 0.94, threshold: thresh }
    );

  const wallStoneMat = makeStoneMat('#d6cfc1', 0.44); // Ming weathered granite & grey brick
  const wallDeckMat = makeStoneMat('#c4bdb0', 0.36);  // Paved Great Wall brick walkway
  const merlonMat = makeStoneMat('#dfd8ca', 0.4);     // Crisp lighter limestone/brick battlements & cornices
  const tileRoofMat = makeStoneMat('#555e68', 0.26);  // Traditional Chinese grey clay tile roofs!
  const crimsonMat = makeStoneMat('#a4483c', 0.5);    // Imperial crimson wood beams & gate accents

  const wallPos = [];
  const deckPos = [];
  const merlonBucket = [];
  const towerStoneBucket = [];
  const towerTrimBucket = [];
  const roofTileBucket = [];
  const crimsonBucket = [];
  const glowingWindows = [];
  const wallLanterns = [];

  const WALL_H = 1.65;
  const WALL_BASE_DEPTH = 2.6; // Embedded deep into steep Yanshan mountain slopes (zero floating!)
  const HALF_TOP = 0.64;
  const HALF_BOT = 1.02;

  const allWallSamples = [];
  const rawSegments = gisData.wallSegments || [];

  for (let si = 0; si < rawSegments.length; si++) {
    const samples = resampleWallPolyline(rawSegments[si].pts, 1.45);
    if (samples.length < 2) continue;
    allWallSamples.push(samples);

    let accumMerlon = 0;
    let accumLantern = 0;

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) continue;

      const nx = -dz / len;
      const nz = dx / len;
      const yaw = -Math.atan2(dz, dx);

      const ayTop = a.y + WALL_H;
      const byTop = b.y + WALL_H;
      const ayBot = a.y - WALL_BASE_DEPTH;
      const byBot = b.y - WALL_BASE_DEPTH;

      // 8 corners of battered trapezoidal Ming rampart segment
      const aTL = [a.x + nx * HALF_TOP, ayTop, a.z + nz * HALF_TOP];
      const aTR = [a.x - nx * HALF_TOP, ayTop, a.z - nz * HALF_TOP];
      const bTL = [b.x + nx * HALF_TOP, byTop, b.z + nz * HALF_TOP];
      const bTR = [b.x - nx * HALF_TOP, byTop, b.z - nz * HALF_TOP];

      const aBL = [a.x + nx * HALF_BOT, ayBot, a.z + nz * HALF_BOT];
      const aBR = [a.x - nx * HALF_BOT, ayBot, a.z - nz * HALF_BOT];
      const bBL = [b.x + nx * HALF_BOT, byBot, b.z + nz * HALF_BOT];
      const bBR = [b.x - nx * HALF_BOT, byBot, b.z - nz * HALF_BOT];

      // Side battered stone walls + end caps
      pushQuad(wallPos, aBL, bBL, bTL, aTL);
      pushQuad(wallPos, bBR, aBR, aTR, bTR);
      // Top paved walkway deck (`马道`)
      pushQuad(deckPos, aTL, bTL, bTR, aTR);

      // Continuous low inner parapet (`宇墙`) along right side (-n)
      const pH = 0.42;
      const pW = 0.16;
      const pBox = new THREE.BoxGeometry(len + 0.12, pH, pW);
      pBox.rotateY(yaw);
      const midX = (a.x + b.x) * 0.5;
      const midY = (ayTop + byTop) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      // Tilt parapet gently along wall slope
      const pitch = Math.atan2(byTop - ayTop, len);
      const mRot = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationZ(pitch));
      const pGeo = new THREE.BoxGeometry(len + 0.14, pH, pW);
      pGeo.applyMatrix4(mRot);
      pGeo.translate(midX - nx * (HALF_TOP - 0.08), midY + pH * 0.45, midZ - nz * (HALF_TOP - 0.08));
      merlonBucket.push(pGeo);
      pBox.dispose();

      // Outer crenellated parapet base (`女墙基座`) + alternating brick merlons (`垛口`) along left side (+n)
      const oBase = new THREE.BoxGeometry(len + 0.14, 0.24, 0.18);
      oBase.applyMatrix4(mRot);
      oBase.translate(midX + nx * (HALF_TOP - 0.09), midY + 0.12, midZ + nz * (HALF_TOP - 0.09));
      merlonBucket.push(oBase);

      accumMerlon += len;
      if (accumMerlon >= 0.92) {
        accumMerlon = 0;
        const mGeo = new THREE.BoxGeometry(0.54, 0.36, 0.18);
        mGeo.rotateY(yaw);
        mGeo.translate(midX + nx * (HALF_TOP - 0.09), midY + 0.38, midZ + nz * (HALF_TOP - 0.09));
        merlonBucket.push(mGeo);
      }

      // Warm "夜长城" ridge floodlights spaced cleanly along the rampart
      accumLantern += len;
      if (accumLantern >= 6.8) {
        accumLantern = 0;
        wallLanterns.push({ x: midX, y: midY + 0.32, z: midZ });
      }
    }
  }

  // Merge rampart stone walls, paved decks & crenellations
  if (wallPos.length > 0) {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wg.computeVertexNormals();
    const wm = new THREE.Mesh(wg, wallStoneMat);
    wm.castShadow = true;
    wm.receiveShadow = true;
    group.add(wm);
  }
  if (deckPos.length > 0) {
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
    dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, wallDeckMat);
    dm.receiveShadow = true;
    group.add(dm);
  }

  // =========================================================================
  // 2. AUTHENTIC MING DYNASTY WATCHTOWERS (敌楼: 北一楼~北十二楼, 南一楼~南七楼, 关城!)
  // =========================================================================
  const towers = (gisData.watchtowers || []).slice();
  // Ensure even spacing along long wall segments if OSM missed a tower
  const hasTowerNear = (x, z, r = 18) => towers.some((t) => Math.hypot(t.x - x, t.z - z) < r);
  for (const samples of allWallSamples) {
    let distAcc = 14;
    for (let i = 1; i < samples.length; i++) {
      distAcc += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
      if (distAcc >= 34) {
        distAcc = 0;
        const p = samples[i];
        if (!hasTowerNear(p.x, p.z, 22)) {
          towers.push({ x: p.x, z: p.z, name: '', major: false });
        }
      }
    }
  }

  // Helper: find tangent angle of nearest Great Wall segment so every watchtower aligns with the ridge!
  function getNearestWallYaw(tx, tz) {
    let bestD = Infinity;
    let bestYaw = 0;
    for (const samples of allWallSamples) {
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i], b = samples[i + 1];
        const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
        const d = Math.hypot(mx - tx, mz - tz);
        if (d < bestD) {
          bestD = d;
          bestYaw = -Math.atan2(b.z - a.z, b.x - a.x);
        }
      }
    }
    return bestYaw;
  }

  for (let ti = 0; ti < towers.length; ti++) {
    const tw = towers[ti];
    const gy = getGroundHeight(tw.x, tw.z);
    const yaw = getNearestWallYaw(tw.x, tw.z);
    const isMajor = tw.major || /北八|北四|北一|南四|南一|关城/.test(tw.name || '');

    const w = isMajor ? 4.4 : 3.4;
    const d = isMajor ? 4.0 : 3.2;
    const baseDepth = 2.8;
    const bodyH = isMajor ? 3.9 : 3.2;
    const topY = gy + bodyH;

    // Battered stone fortress base embedded deeply into the mountain ridge
    const plinth = new THREE.BoxGeometry(w + 0.55, baseDepth + 1.1, d + 0.55);
    plinth.rotateY(yaw);
    plinth.translate(tw.x, gy - baseDepth * 0.5 + 0.55, tw.z);
    towerStoneBucket.push(plinth);

    // Main brick watchtower fortress shaft
    const body = new THREE.BoxGeometry(w, bodyH, d);
    body.rotateY(yaw);
    body.translate(tw.x, gy + bodyH * 0.5, tw.z);
    towerStoneBucket.push(body);

    // Projecting brick eave cornice belt
    const cornice = new THREE.BoxGeometry(w + 0.36, 0.24, d + 0.36);
    cornice.rotateY(yaw);
    cornice.translate(tw.x, topY - 0.08, tw.z);
    towerTrimBucket.push(cornice);

    // Rooftop perimeter merlons (垛口) on all 4 sides of watchtower deck!
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const localToWorld = (lx, ly, lz) => [
      tw.x + lx * cosY + lz * sinY,
      ly,
      tw.z - lx * sinY + lz * cosY,
    ];
    for (const sgn of [-1, 1]) {
      // North/South merlon rows
      for (let k = -1; k <= 1; k++) {
        const m = new THREE.BoxGeometry(0.65, 0.46, 0.2);
        m.rotateY(yaw);
        const [mx, my, mz] = localToWorld(k * (w * 0.31), topY + 0.25, sgn * (d * 0.5 - 0.12));
        m.translate(mx, my, mz);
        towerTrimBucket.push(m);
      }
      // East/West merlon rows
      for (let k = -1; k <= 1; k++) {
        const m = new THREE.BoxGeometry(0.2, 0.46, 0.65);
        m.rotateY(yaw);
        const [mx, my, mz] = localToWorld(sgn * (w * 0.5 - 0.12), topY + 0.25, k * (d * 0.31));
        m.translate(mx, my, mz);
        towerTrimBucket.push(m);
      }
    }

    // Arched glowing embrasure windows (`箭窗`) on all 4 facades (3 arches per side!)
    const winY = gy + bodyH * 0.68;
    for (const side of [
      { lx: 0, lz: d * 0.5 + 0.03, ry: yaw, span: w, axis: 'x' },
      { lx: 0, lz: -(d * 0.5 + 0.03), ry: yaw + Math.PI, span: w, axis: 'x' },
      { lx: w * 0.5 + 0.03, lz: 0, ry: yaw + Math.PI / 2, span: d, axis: 'z' },
      { lx: -(w * 0.5 + 0.03), lz: 0, ry: yaw - Math.PI / 2, span: d, axis: 'z' },
    ]) {
      for (let k = -1; k <= 1; k++) {
        const off = k * (side.span * 0.27);
        const [wx, wy, wz] = localToWorld(
          side.axis === 'x' ? off : side.lx,
          winY,
          side.axis === 'z' ? off : side.lz
        );
        glowingWindows.push({ x: wx, y: wy, z: wz, w: 0.46, h: 0.68, rotY: side.ry, lit: 0.92, warmth: rand() });
      }
    }

    // Traditional Ming Dynasty grey-tile roof pavilion (`铺房`) on major iconic watchtowers (北八楼/北四楼/关城/南四楼...)
    if (isMajor || ti % 3 === 0) {
      const pavW = w * 0.64;
      const pavD = d * 0.6;
      const pavH = isMajor ? 1.25 : 0.95;
      const pav = new THREE.BoxGeometry(pavW, pavH, pavD);
      pav.rotateY(yaw);
      pav.translate(tw.x, topY + pavH * 0.5, tw.z);
      crimsonBucket.push(pav);

      const roof = createChineseRoofGeometry(pavW + 0.95, pavD + 0.95, isMajor ? 1.25 : 0.95);
      roof.rotateY(yaw);
      roof.translate(tw.x, topY + pavH - 0.05, tw.z);
      roofTileBucket.push(roof);
    }

    wallLanterns.push({ x: tw.x, y: topY + 0.5, z: tw.z });
  }

  // =========================================================================
  // 3. BADALING SCENIC VALLEY TRADITIONAL CHINESE BUILDINGS (博物馆 / 登城口 / 关城建筑群)
  // =========================================================================
  for (const b of gisData.buildings || []) {
    const shape = gisPolyToShape(b.outer, b.holes);
    if (!shape) continue;

    // Sloped mountain foundation skirt so valley buildings NEVER float on hillsides!
    let minY = Infinity, maxY = -Infinity;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [vx, vz] of b.outer) {
      const gy = getGroundHeight(vx, vz);
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
    }
    const floorY = minY - 1.2;
    const wallH = Math.max(1.5, Math.min(4.2, b.h || 2.0));
    const totalExtrude = (maxY - floorY) + wallH;
    const roofY = maxY + wallH;

    try {
      const ext = new THREE.ExtrudeGeometry(shape, { depth: totalExtrude, bevelEnabled: false, curveSegments: 1 });
      ext.rotateX(-Math.PI / 2);
      ext.translate(0, floorY, 0);
      towerStoneBucket.push(ext);

      // Traditional pitched grey-tile Chinese roof crowning scenic buildings!
      const bw = maxX - minX;
      const bd = maxZ - minZ;
      if (bw > 1.8 && bd > 1.8 && bw < 32 && bd < 32) {
        const roof = createChineseRoofGeometry(bw + 0.65, bd + 0.65, Math.min(1.6, Math.min(bw, bd) * 0.28));
        roof.translate((minX + maxX) * 0.5, roofY - 0.04, (minZ + maxZ) * 0.5);
        roofTileBucket.push(roof);
      }

      // Warm lit windows along scenic valley buildings
      const ring = b.outer;
      for (let i = 0; i < ring.length - 1 && glowingWindows.length < 4500; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.2) continue;
        const nx = (bz - az) / len, nz = -(bx - ax) / len;
        const ry = Math.atan2(nx, nz);
        const cnt = Math.min(8, Math.max(1, Math.floor(len / 2.2)));
        for (let k = 0; k < cnt; k++) {
          const t = (k + 0.5) / cnt;
          glowingWindows.push({
            x: ax + (bx - ax) * t + nx * 0.06,
            y: maxY + wallH * 0.55,
            z: az + (bz - az) * t + nz * 0.06,
            w: 0.72,
            h: 0.68,
            rotY: ry,
            lit: rand() < 0.72 ? 0.85 : 0.2,
            warmth: rand(),
          });
        }
      }
    } catch {
      // skip malformed building
    }
  }

  // Add merged static architectural meshes
  const addMerged = (bucket, mat, cast = true) => {
    const g = normalizeAndMerge(bucket);
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
  };
  addMerged(merlonBucket, merlonMat, true);
  addMerged(towerStoneBucket, wallStoneMat, true);
  addMerged(towerTrimBucket, merlonMat, true);
  addMerged(roofTileBucket, tileRoofMat, true);
  addMerged(crimsonBucket, crimsonMat, true);

  // =========================================================================
  // 4. RECESSED AIRY DAYTIME WINDOWS + WARM NIGHT LANTERN GLOW (敌楼箭窗 & 景区建筑)
  // =========================================================================
  const nightGlowUniform = { value: 0.0 };
  const duskTintUniform = { value: 0.0 };
  const winMat = new THREE.MeshStandardMaterial({
      color: '#6b7c8e',
      roughness: 0.4,
      metalness: 0.06,
      emissive: '#000000',
    });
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
         totalEmissiveRadiance += vec3(0.08, 0.095, 0.11) * (1.0 - uDuskTint);
         float litAmt = vRoomData.x * uNightGlow;
         if (litAmt > 0.01) {
           vec3 warmGold = mix(vec3(1.0, 0.68, 0.28), vec3(1.0, 0.88, 0.58), vRoomData.y);
           totalEmissiveRadiance += warmGold * litAmt * 2.25;
         }`
      );
  };
  winMat.customProgramCacheKey = () => 'badaling-watchtower-windows-v1';
  applyBoundaryFade(winMat);

  const dummy = new THREE.Object3D();
  if (glowingWindows.length > 0) {
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const rAttr = new Float32Array(glowingWindows.length * 2);
    for (let i = 0; i < glowingWindows.length; i++) {
      rAttr[i * 2] = glowingWindows[i].lit;
      rAttr[i * 2 + 1] = glowingWindows[i].warmth;
    }
    pGeo.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(rAttr, 2));
    const winInst = new THREE.InstancedMesh(pGeo, winMat, glowingWindows.length);
    winInst.castShadow = false;
    winInst.receiveShadow = false;
    for (let i = 0; i < glowingWindows.length; i++) {
      const p = glowingWindows[i];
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
  // 5. "夜长城" GOLDEN RIDGE FLOODLIGHT GLOW POOLS (Illuminates the Winding Great Wall at Night!)
  // =========================================================================
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d');
  const gGrad = gCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gGrad.addColorStop(0.0, 'rgba(255, 224, 148, 0.58)');
  gGrad.addColorStop(0.28, 'rgba(255, 186, 92, 0.34)');
  gGrad.addColorStop(0.65, 'rgba(240, 140, 52, 0.10)');
  gGrad.addColorStop(1.0, 'rgba(235, 118, 36, 0.0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 128, 128);
  const wallGlowTex = new THREE.CanvasTexture(glowCanvas);
  wallGlowTex.colorSpace = THREE.SRGBColorSpace;

  const wallGlowMat = new THREE.MeshBasicMaterial({
    map: wallGlowTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const wallGlowGeo = new THREE.PlaneGeometry(8.5, 8.5);
  wallGlowGeo.rotateX(-Math.PI / 2);
  const wallGlowInst = new THREE.InstancedMesh(wallGlowGeo, wallGlowMat, Math.max(1, wallLanterns.length));
  const orbGeo = new THREE.IcosahedronGeometry(0.14, 0);
  const orbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#fff2d2',
      emissive: '#ffb84d',
      emissiveIntensity: 0.05,
      roughness: 0.3,
    })
  );
  const orbInst = new THREE.InstancedMesh(orbGeo, orbMat, Math.max(1, wallLanterns.length));

  for (let i = 0; i < wallLanterns.length; i++) {
    const l = wallLanterns[i];
    dummy.position.set(l.x, l.y + 0.15, l.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wallGlowInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x, l.y + 0.1, l.z);
    dummy.updateMatrix();
    orbInst.setMatrixAt(i, dummy.matrix);
  }
  wallGlowInst.instanceMatrix.needsUpdate = true;
  orbInst.instanceMatrix.needsUpdate = true;
  group.add(wallGlowInst, orbInst);

  // =========================================================================
  // 6. BADALING AERIAL CABLEWAY (八达岭北线/南线空中索道 & 移动缆车!)
  // =========================================================================
  const cableCars = [];
  const cableMat = new THREE.LineBasicMaterial({ color: '#3b424d', transparent: true, opacity: 0.72 });
  const pylonMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#58626e', roughness: 0.75, flatShading: true }),
    { pattern: 'roof', coverage: 0.7, threshold: 0.5 }
  );
  const cabinGeo = new THREE.BoxGeometry(1.15, 0.92, 1.35);
  const cabinColors = ['#e65c4f', '#f2b84b', '#4d9de0', '#58b368'];

  for (const cw of gisData.cableways || []) {
    if (!cw.pts || cw.pts.length < 2) continue;
    const pts3D = cw.pts.map(([x, z]) => new THREE.Vector3(x, getGroundHeight(x, z) + 5.8, z));
    const curve = new THREE.CatmullRomCurve3(pts3D);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
    group.add(new THREE.Line(lineGeo, cableMat));

    // Support pylons along cableway
    for (let i = 0; i < pts3D.length; i++) {
      const p = pts3D[i];
      const gy = getGroundHeight(p.x, p.z);
      const ph = p.y - gy + 0.8;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, ph, 5), pylonMat);
      pylon.position.set(p.x, gy + ph * 0.5, p.z);
      pylon.castShadow = true;
      group.add(pylon);
    }

    // Moving scenic gondola cabins gliding smoothly along the cable!
    for (let c = 0; c < 4; c++) {
      const cab = new THREE.Mesh(
        cabinGeo,
        new THREE.MeshStandardMaterial({ color: cabinColors[(c + cableCars.length) % cabinColors.length], roughness: 0.5, flatShading: true })
      );
      cab.castShadow = true;
      group.add(cab);
      cableCars.push({ mesh: cab, curve, t: (c / 4 + 0.1) % 1, dir: c % 2 === 0 ? 1 : -1, speed: 0.022 });
    }
  }

  // =========================================================================
  // 7. ROAD-LOCKED MOUNTAIN SCENIC TRAFFIC (Strictly on Gray Roads Only!)
  // =========================================================================
  const bnds = gisData.meta?.bounds || { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };
  const safeMinX = bnds.minX + 85, safeMaxX = bnds.maxX - 85;
  const safeMinZ = bnds.minZ + 75, safeMaxZ = bnds.maxZ - 75;
  const isGrayRoad = (x, z) => {
    if (x < safeMinX || x > safeMaxX || z < safeMinZ || z > safeMaxZ) return false;
    const f = spatialMask.getFlags(x, z);
    return (f & 2) !== 0 && (f & 1) === 0 && (f & 8) === 0 && (f & 16) === 0;
  };

  const verifiedLanes = [];
  const usedCell = new Set();
  for (let ri = 0; ri < (gisData.roads || []).length && verifiedLanes.length < 48; ri++) {
    const ring = gisData.roads[ri].outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && verifiedLanes.length < 48; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 12 || len > 140) continue;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const ck = `${Math.floor(mx / 16)},${Math.floor(mz / 16)}`;
      if (usedCell.has(ck)) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      let dir = 0;
      if (isGrayRoad(mx + nx * 0.85, mz + nz * 0.85)) dir = 1;
      else if (isGrayRoad(mx - nx * 0.85, mz - nz * 0.85)) dir = -1;
      else continue;
      const ox = nx * 0.85 * dir, oz = nz * 0.85 * dir;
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

  // =========================================================================
  // 8. BUILD CONTINUOUS 3D GREAT WALL WALK ROUTE FOR HERO RED PLUSHIE!
  // =========================================================================
  const longestChain = buildLongestWallChain(rawSegments);
  const resampledHero = resampleWallPolyline(longestChain, 2.2);
  // Trim ends slightly inside safe bounds so our hero plushie stays right along the scenic central ridge!
  const heroWalkPoints = resampledHero
    .filter((p) => p.x > bnds.minX + 65 && p.x < bnds.maxX - 65 && p.z > bnds.minZ + 60 && p.z < bnds.maxZ - 60)
    .map((p) => new THREE.Vector3(p.x, p.y + WALL_H + 0.08, p.z));

  scene.add(group);

  const duskCool = new THREE.Color('#5a647a');
  const tmpWall = new THREE.Color();
  const tmpDeck = new THREE.Color();
  const tmpTrim = new THREE.Color();

  return {
    group,
    heroWalkPoints,
    stats: {
      wallSegments: rawSegments.length,
      watchtowers: towers.length,
      buildings: (gisData.buildings || []).length,
      cableways: (gisData.cableways || []).length,
      cars: cars.length,
    },
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      nightGlowUniform.value = Math.min(1.0, night * 1.25);
      duskTintUniform.value = night;

      wallGlowMat.opacity = night * 0.72;
      wallGlowInst.visible = night > 0.02;
      orbMat.emissiveIntensity = 0.05 + night * 3.0;

      // Soft architectural facade lift keeps watchtower masonry airy while preserving ground shadows!
      const softLift = 0.14 * (1 - night * 0.85);
      tmpWall.copy(state.buildingRoof).lerp(duskCool, night * 0.48);
      tmpDeck.copy(state.curbColor).lerp(duskCool, night * 0.52);
      tmpTrim.copy(state.marbleCap).lerp(duskCool, night * 0.45);

      wallStoneMat.color.copy(tmpWall);
      wallStoneMat.emissive.copy(tmpWall).multiplyScalar(softLift);
      wallDeckMat.color.copy(tmpDeck);
      wallDeckMat.emissive.copy(tmpDeck).multiplyScalar(softLift * 0.85);
      merlonMat.color.copy(tmpTrim);
      merlonMat.emissive.copy(tmpTrim).multiplyScalar(softLift);
      tileRoofMat.color.set('#555e68').lerp(new THREE.Color('#303846'), night * 0.52);
      crimsonMat.color.set('#a4483c').lerp(new THREE.Color('#563038'), night * 0.5);

      // Animate moving cableway cabins
      for (const cc of cableCars) {
        cc.t += dt * cc.speed * cc.dir;
        if (cc.t >= 0.96) { cc.t = 0.96; cc.dir = -1; }
        if (cc.t <= 0.04) { cc.t = 0.04; cc.dir = 1; }
        const p = cc.curve.getPointAt(cc.t);
        cc.mesh.position.set(p.x, p.y - 0.65, p.z);
        cc.mesh.rotation.z = Math.sin(elapsed * 2.2 + cc.t * 10) * 0.04;
      }

      // Animate strictly road-locked mountain vehicles
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.t = (c.t + dt * c.speed) % 1;
        const x = c.ax + (c.bx - c.ax) * c.t;
        const z = c.az + (c.bz - c.az) * c.t;
        const endFade = Math.min(1, c.t * 14, (1 - c.t) * 14);
        dummy.position.set(x, getGroundHeight(x, z) + 0.46, z);
        dummy.rotation.set(0, c.ang, 0);
        dummy.scale.setScalar(Math.max(0.01, endFade));
        dummy.updateMatrix();
        carInst.setMatrixAt(i, dummy.matrix);
      }
      if (cars.length > 0) carInst.instanceMatrix.needsUpdate = true;
    },
  };
}
