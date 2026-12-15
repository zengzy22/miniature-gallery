import * as THREE from 'three';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { applyArchGroundAOShader } from './surface_shaders.js';
import { normalizeAndMerge, createAiryNightWindowMaterial } from './building_templates.js';
import {
  getHeightAt,
  getOasisTerraceMask,
  getWadiCanyonCenterX,
  isNearLevelRoad,
  isNearFalaj,
} from './terrain.js';

export function resolveMisfatAnchors(gisData) {
  const findLm = (substr, fbX, fbZ) => {
    const m = (gisData?.landmarks || []).find((l) => (l.name || '').includes(substr));
    return m ? { x: m.x, z: m.z } : { x: fbX, z: fbZ };
  };
  return {
    oldMisfah: findLm('Old Misfah', 43.45, -40.38),
    roganCastle: findLm('Hissen Al-Misfah', 42.77, -46.62),
    roganCafe: findLm('Rogan Cafe', 42.06, -36.66),
    halwaCoffee: findLm('Halwa Coffee', 44.98, -45.27),
    hospitalityInn: findLm('Al misfah Hospitality Inn', 46.95, -43.54),
    pensionOldHouse: findLm('Pension Misfah Old House', 50.8, -25.7),
    falajBasin: { x: 52.0, z: -37.0 },
    babAlMisfah: { x: 18.5, z: -39.5 },
    oasisTerraces: { x: 31.0, z: -6.5 },
    wadiCanyon: { x: 78.0, z: -35.0 },
    viewpoint: findLm('Viewpoint', 27.16, 43.62),
    albustan: findLm('Albustan House', -18.78, -17.28),
    clearZones: [
      { x: 42.77, z: -46.62, r: 5.5 },
      { x: 18.5, z: -39.5, r: 4.5 },
      { x: 52.0, z: -37.0, r: 4.8 },
      { x: 27.16, z: 43.62, r: 5.5 },
    ],
  };
}

function seededRand(seed) {
  let s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function buildMisfatArchitecture(scene, gisData) {
  const group = new THREE.Group();
  group.name = 'MisfatArchitecture';

  const makeWallMat = (hex, key) =>
    applyBoundaryFade(
      applyArchGroundAOShader(
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.90, metalness: 0.0, flatShading: true }),
        key
      )
    );

  const makeSnowMat = (hex, roughness = 0.92) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.0, flatShading: true }),
      { pattern: 'roof', coverage: 0.30, threshold: 0.62 }
    );

  const materialDefs = {
    stonePlinth: makeSnowMat('#8a735c', 0.93),
    wallTerracotta: makeWallMat('#c68458', 'mis-wall-terracotta'),
    wallOchre: makeWallMat('#d9a472', 'mis-wall-ochre'),
    wallSandstone: makeWallMat('#e4c8a2', 'mis-wall-sandstone'),
    wallSaroojDark: makeWallMat('#ad6c46', 'mis-wall-sarooj'),
    roofTerrace: makeSnowMat('#c29870', 0.92),
    teakWood: applyBoundaryFade(new THREE.MeshStandardMaterial({ color: '#4c301e', roughness: 0.88, metalness: 0.0, flatShading: true })),
    arishCanopy: makeSnowMat('#9d7a4e', 0.92),
    castleStone: makeWallMat('#a4825e', 'mis-castle-stone'),
  };

  const buckets = {};
  for (const k of Object.keys(materialDefs)) buckets[k] = [];
  const windowMatrices = [];
  const wallKeys = ['wallTerracotta', 'wallOchre', 'wallSandstone', 'wallSaroojDark'];

  const pushBox = (key, w, h, d, x, y, z, yaw = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y, z);
    buckets[key].push(g);
  };

  const dummy = new THREE.Object3D();

  /**
   * Builds an authentic Omani cliffside mudbrick & stone tower house (بيت طيني عماني):
   * - Deep dry-stone bedrock plinth anchored below lowest terrain corner (ZERO floating!)
   * - 2 to 4 storeys of warm sarooj / ochre / terracotta mudbrick (stepped upper terrace)
   * - Flat earthen roof terrace with perimeter mudbrick parapet & stepped corner merlons
   * - Protruding palm-log roof joists, carved dark teakwood Omani doors & instanced airy windows
   * - Optional palm-frond rooftop Arish pergola
   */
  function addOmaniMudbrickHouse({
    x,
    z,
    w = 3.8,
    d = 3.2,
    yaw = 0,
    levels = 3,
    seed = 1,
    hasArish = false,
    wallKeyOverride = null,
  }) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const corners = [
      [-w * 0.5, -d * 0.5],
      [w * 0.5, -d * 0.5],
      [w * 0.5, d * 0.5],
      [-w * 0.5, d * 0.5],
    ];
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [lx, lz] of corners) {
      const wx = x + lx * cos + lz * sin;
      const wz = z - lx * sin + lz * cos;
      const hy = getHeightAt(wx, wz);
      if (hy < minY) minY = hy;
      if (hy > maxY) maxY = hy;
    }
    const centerY = getHeightAt(x, z);
    const baseFloorY = Math.max(centerY, maxY - 0.30);

    // 1. Deep dry-stone cliff foundation plinth
    const plinthBottom = minY - 2.6;
    const plinthTop = baseFloorY + 0.42;
    const plinthH = Math.max(1.5, plinthTop - plinthBottom);
    pushBox('stonePlinth', w + 0.32, plinthH, d + 0.32, x, plinthBottom + plinthH * 0.5, z, yaw);

    const wallKey = wallKeyOverride || wallKeys[Math.floor(seededRand(seed * 3.1) * wallKeys.length)];

    // 2. Main mudbrick storeys
    const lowerLevels = Math.max(1, levels - 1);
    const lowerH = lowerLevels * 1.42;
    pushBox(wallKey, w, lowerH, d, x, plinthTop + lowerH * 0.5, z, yaw);

    let roofBaseY = plinthTop + lowerH;
    let topW = w;
    let topD = d;

    if (levels >= 2) {
      const topH = 1.36;
      const stepInset = seededRand(seed * 7.3) > 0.36 ? 0.84 : 1.0;
      topW = w * stepInset;
      topD = d * (stepInset === 1.0 ? 1.0 : 0.86);
      pushBox(wallKey, topW, topH, topD, x, roofBaseY + topH * 0.5, z, yaw);
      roofBaseY += topH;
    }

    const addLocalBox = (key, bw, bh, bd, lx, ly, lz) => {
      const g = new THREE.BoxGeometry(bw, bh, bd);
      g.translate(lx, ly, lz);
      if (yaw !== 0) g.rotateY(yaw);
      g.translate(x, 0, z);
      buckets[key].push(g);
    };

    // 3. Flat rooftop terrace slab, perimeter mudbrick parapet & stepped Omani corner merlons
    pushBox('roofTerrace', topW - 0.16, 0.16, topD - 0.16, x, roofBaseY + 0.04, z, yaw);
    const pH = 0.44;
    const pThick = 0.20;
    addLocalBox(wallKey, topW, pH, pThick, 0, roofBaseY + pH * 0.5, topD * 0.5 - pThick * 0.5);
    addLocalBox(wallKey, topW, pH, pThick, 0, roofBaseY + pH * 0.5, -topD * 0.5 + pThick * 0.5);
    addLocalBox(wallKey, pThick, pH, topD, topW * 0.5 - pThick * 0.5, roofBaseY + pH * 0.5, 0);
    addLocalBox(wallKey, pThick, pH, topD, -topW * 0.5 + pThick * 0.5, roofBaseY + pH * 0.5, 0);

    const mW = 0.32, mH = 0.28;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addLocalBox(
          wallKey,
          mW,
          mH,
          mW,
          sx * (topW * 0.5 - mW * 0.5),
          roofBaseY + pH + mH * 0.5,
          sz * (topD * 0.5 - mW * 0.5)
        );
      }
    }

    // 4. Optional palm-frond rooftop Arish shade pergola
    if (hasArish) {
      const arishH = 1.18;
      const aw = topW * 0.74;
      const ad = topD * 0.70;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addLocalBox('teakWood', 0.12, arishH, 0.12, sx * aw * 0.45, roofBaseY + arishH * 0.5, sz * ad * 0.45);
        }
      }
      addLocalBox('arishCanopy', aw + 0.28, 0.14, ad + 0.28, 0, roofBaseY + arishH + 0.05, 0);
    }

    // 5. Recessed dark teakwood window frames + Instanced Warm Glowing Omani Windows (zero shadow pits!)
    const addWin = (lx, ly, lz, rotY, ww = 0.38, wh = 0.50) => {
      const wx = x + lx * cos + lz * sin;
      const wz = z - lx * sin + lz * cos;
      const frame = new THREE.BoxGeometry(ww + 0.10, wh + 0.10, 0.06);
      frame.rotateY(rotY + yaw);
      frame.translate(wx, ly, wz);
      buckets.teakWood.push(frame);

      dummy.position.set(wx + Math.sin(rotY + yaw) * 0.032, ly, wz + Math.cos(rotY + yaw) * 0.032);
      dummy.rotation.set(0, rotY + yaw, 0);
      dummy.scale.set(ww, wh, 1);
      dummy.updateMatrix();
      windowMatrices.push(dummy.matrix.clone());
    };

    const totalFloors = Math.min(levels, 3);
    const cols = Math.max(1, Math.min(3, Math.floor(w / 1.35)));
    for (let fl = 0; fl < totalFloors; fl++) {
      const wy = plinthTop + fl * 1.40 + 0.78;
      const curW = fl === levels - 1 ? topW : w;
      const curD = fl === levels - 1 ? topD : d;
      for (let c = 0; c < cols; c++) {
        const lx = cols === 1 ? 0 : ((c + 0.5) / cols - 0.5) * (curW * 0.66);
        addWin(lx, wy, curD * 0.5 + 0.02, 0);
        addWin(lx, wy, -(curD * 0.5 + 0.02), Math.PI);
      }
      if (curD >= 2.4) {
        addWin(curW * 0.5 + 0.02, wy, 0, Math.PI * 0.5, 0.34, 0.46);
        addWin(-(curW * 0.5 + 0.02), wy, 0, -Math.PI * 0.5, 0.34, 0.46);
      }
    }

    // Carved Omani teakwood entrance door on ground floor
    addLocalBox('teakWood', 0.62, 1.05, 0.08, 0, plinthTop + 0.54, d * 0.5 + 0.02);
  }

  const occupiedCenters = [];
  let totalBuildings = 0;
  const isFree = (x, z, minDist = 3.8) => {
    for (const [ox, oz] of occupiedCenters) {
      if (Math.hypot(x - ox, z - oz) < minDist) return false;
    }
    return true;
  };

  const recordBuildingFootprint = (cx, cz, w, d) => {
    occupiedCenters.push([cx, cz]);
    totalBuildings++;
    if (!gisData.buildings) gisData.buildings = [];
    const hw = w * 0.5, hd = d * 0.5;
    gisData.buildings.push({
      outer: [
        [cx - hw, cz - hd],
        [cx + hw, cz - hd],
        [cx + hw, cz + hd],
        [cx - hw, cz + hd],
        [cx - hw, cz - hd],
      ],
      cx,
      cz,
    });
  };

  // 1. Render all real OSM buildings in Misfat Al Abriyeen (skipping distant Al Hamra plain outliers)
  const osmSnapshot = [...(gisData?.buildings || [])];
  osmSnapshot.forEach((b, idx) => {
    if (!b.outer || b.outer.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of b.outer) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    const cx = b.cx ?? (minX + maxX) * 0.5;
    const cz = b.cz ?? (minZ + maxZ) * 0.5;
    if (cz > 220) return;
    if (isNearFalaj(cx, cz, 1.05)) return;

    const dx = b.outer[1][0] - b.outer[0][0];
    const dz = b.outer[1][1] - b.outer[0][1];
    const yaw = Math.atan2(-dz, dx);
    const rawW = THREE.MathUtils.clamp((maxX - minX) * 0.86, 3.2, 6.8);
    const rawD = THREE.MathUtils.clamp((maxZ - minZ) * 0.86, 2.8, 5.8);
    const inOldMisfah = cx > 14 && cx < 62 && cz > -56 && cz < -14;
    const levels = inOldMisfah ? (idx % 3 === 0 ? 4 : 3) : 2 + (idx % 2);

    addOmaniMudbrickHouse({
      x: cx,
      z: cz,
      w: rawW,
      d: rawD,
      yaw,
      levels,
      seed: idx + 11,
      hasArish: Boolean(b.name) || (inOldMisfah && idx % 4 === 0),
    });
    occupiedCenters.push([cx, cz]);
    totalBuildings++;
  });

  // 2. Dense Historic Cluster of Old Misfah (حارة المسفاة القديمة) aligned STRICTLY along the rendered stone alleys!
  //    Every house checks isNearLevelRoad(x, z, 1.35) & isNearFalaj(x, z, 1.5) so alleys & aqueducts stay crystal-clear!
  const oldMisfahAlleys = [
    // Upper Old Misfah Western Entrance Bridge (connecting Bab Al-Misfah densely into the labyrinth)
    { pts: [[16.0, -43.5], [24.5, -44.2], [33.0, -45.0]], offset: 2.7, spacing: 3.65, levels: 3 },
    { pts: [[16.5, -35.8], [24.5, -36.5], [32.5, -36.8]], offset: 2.8, spacing: 3.65, levels: 3 },
    // North & South sides of Upper Main Spine Alley (18.5,-39.5 -> 50,-38.5)
    { pts: [[20.5, -39.8], [34.5, -40.8], [48.5, -38.8]], offset: 3.2, spacing: 3.75, levels: 3 },
    // Castle Ridge Alley flanking Hissen Al-Misfah (26,-40.5 -> 49.5,-45.5)
    { pts: [[24.0, -44.2], [35.0, -48.0], [49.0, -47.5]], offset: 2.8, spacing: 3.85, levels: 3 },
    // Middle Old Misfah Labyrinth Alley (22,-33.5 -> 50,-32.5)
    { pts: [[22.0, -33.5], [36.0, -34.0], [49.5, -32.8]], offset: 3.1, spacing: 3.70, levels: 3 },
    // Lower Cliff-Edge Alley overlooking the Date-Palm Oasis (27,-27 -> 50.8,-25.7)
    { pts: [[25.0, -27.2], [38.0, -26.8], [49.5, -26.0]], offset: 3.0, spacing: 3.80, levels: 3 },
    // Southern Terrace Lip overlooking the oasis bowl
    { pts: [[28.0, -21.0], [39.0, -21.2], [48.0, -20.8]], offset: 2.6, spacing: 4.10, levels: 2 },
  ];

  let synthSeed = 201;
  for (const lane of oldMisfahAlleys) {
    for (let i = 0; i < lane.pts.length - 1; i++) {
      const [x0, z0] = lane.pts[i], [x1, z1] = lane.pts[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(2, Math.floor(segLen / lane.spacing));
      const dx = (x1 - x0) / segLen, dz = (z1 - z0) / segLen;
      const nx = -dz, nz = dx;
      const laneYaw = Math.atan2(-dz, dx);

      for (let s = 0; s <= steps; s++) {
        const t = (s + 0.2) / (steps + 0.4);
        if (t > 0.98) continue;
        const bx = THREE.MathUtils.lerp(x0, x1, t);
        const bz = THREE.MathUtils.lerp(z0, z1, t);
        for (const side of [-1, 1]) {
          synthSeed++;
          const off = lane.offset + (seededRand(synthSeed * 1.9) - 0.5) * 0.7;
          const hx = bx + nx * side * off;
          const hz = bz + nz * side * off;

          // Keep clear of Rogan Castle peak, Bab Al-Misfah gate, Falaj Basin, alleys & Falaj channel!
          if (Math.hypot(hx - 42.8, hz - (-46.6)) < 5.4) continue;
          if (Math.hypot(hx - 18.5, hz - (-39.5)) < 4.4) continue;
          if (Math.hypot(hx - 52.0, hz - (-37.0)) < 4.6) continue;
          if (isNearLevelRoad(hx, hz, 1.35)) continue;
          if (isNearFalaj(hx, hz, 1.55)) continue;
          if (!isFree(hx, hz, 3.55)) continue;

          const w = 3.25 + seededRand(synthSeed * 2.3) * 1.15;
          const d = 2.85 + seededRand(synthSeed * 3.7) * 0.95;
          const levels = lane.levels + (seededRand(synthSeed * 5.1) > 0.60 ? 1 : 0);

          addOmaniMudbrickHouse({
            x: hx,
            z: hz,
            w,
            d,
            yaw: laneYaw + (seededRand(synthSeed) - 0.5) * 0.14,
            levels: Math.min(4, levels),
            seed: synthSeed,
            hasArish: seededRand(synthSeed * 4.1) > 0.72,
          });
          recordBuildingFootprint(hx, hz, w, d);
        }
      }
    }
  }

  // 3. Road-Aligned New Misfat & Western Mountain Approach Hillside Compounds!
  //    Placed cleanly on both sides of the real paved mountain road leading up to Bab Al-Misfah.
  const approachLanes = [
    // Upper approach road from Albustan House to Bab Al-Misfah
    { pts: [[-46, 8], [-34, -4], [-22, -16], [-12, -28], [0, -36], [12, -39]], spacing: 5.2, offset: 4.3, levels: 2 },
    // Lower western approach switchbacks & New Misfat terrace compounds
    { pts: [[-92, 50], [-74, 42], [-56, 32], [-42, 18]], spacing: 5.6, offset: 4.6, levels: 2 },
    { pts: [[-112, 74], [-96, 62], [-80, 52]], spacing: 6.2, offset: 4.8, levels: 2 },
    // Southern ridge overlooking the oasis toward the Viewpoint Pavilion
    { pts: [[-18, 22], [0, 32], [18, 42]], spacing: 6.4, offset: 4.6, levels: 2 },
  ];

  for (const lane of approachLanes) {
    for (let i = 0; i < lane.pts.length - 1; i++) {
      const [x0, z0] = lane.pts[i], [x1, z1] = lane.pts[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(2, Math.floor(segLen / lane.spacing));
      const dx = (x1 - x0) / segLen, dz = (z1 - z0) / segLen;
      const nx = -dz, nz = dx;
      const roadYaw = Math.atan2(-dz, dx);

      for (let s = 0; s <= steps; s++) {
        const t = (s + 0.3) / (steps + 0.6);
        if (t > 0.97) continue;
        const bx = THREE.MathUtils.lerp(x0, x1, t);
        const bz = THREE.MathUtils.lerp(z0, z1, t);
        for (const side of [-1, 1]) {
          synthSeed++;
          if (seededRand(synthSeed * 2.9) > 0.72) continue;
          const off = lane.offset + seededRand(synthSeed * 1.3) * 2.2;
          const hx = bx + nx * side * off;
          const hz = bz + nz * side * off;

          if (Math.hypot(hx - 18.5, hz - (-39.5)) < 5.0) continue;
          if (Math.hypot(hx - 27.16, hz - 43.62) < 6.5) continue;
          if (isNearLevelRoad(hx, hz, 1.85)) continue;
          if (isNearFalaj(hx, hz, 1.8)) continue;
          if (getOasisTerraceMask(hx, hz) > 0.55) continue; // Keep palm oasis gardens lush & open!
          if (!isFree(hx, hz, 4.4)) continue;

          const w = 4.0 + seededRand(synthSeed * 1.9) * 1.4;
          const d = 3.4 + seededRand(synthSeed * 2.9) * 1.1;
          addOmaniMudbrickHouse({
            x: hx,
            z: hz,
            w,
            d,
            yaw: roadYaw + (seededRand(synthSeed) - 0.5) * 0.12,
            levels: lane.levels + (synthSeed % 3 === 0 ? 1 : 0),
            seed: synthSeed,
            hasArish: synthSeed % 5 === 0,
          });
          recordBuildingFootprint(hx, hz, w, d);
        }
      }
    }
  }

  // 4. Authentic Vaulted Over-Alley Bridges (Sabat / ساباط) spanning directly across Old Misfah's shaded alleys!
  const sabatArches = [
    { x: 29.0, z: -40.6, yaw: 0.04 },
    { x: 39.5, z: -40.5, yaw: -0.08 },
    { x: 34.0, z: -34.0, yaw: 0.05 },
    { x: 44.5, z: -33.4, yaw: -0.10 },
  ];
  for (const arch of sabatArches) {
    const ay = getHeightAt(arch.x, arch.z);
    pushBox('wallTerracotta', 2.4, 1.75, 3.6, arch.x, ay + 2.85, arch.z, arch.yaw);
    pushBox('teakWood', 2.5, 0.22, 3.7, arch.x, ay + 1.90, arch.z, arch.yaw);
  }

  // 5. HERO LANDMARK 1: Hissen Al-Misfah / Rogan Castle (حصن المسفاة) at (42.77, -46.62)
  {
    const cx = 42.77, cz = -46.62;
    const cy = getHeightAt(cx, cz);

    const bastionGeo = new THREE.CylinderGeometry(4.2, 5.2, 4.4, 10);
    bastionGeo.translate(cx, cy + 1.0, cz);
    buckets.castleStone.push(bastionGeo);

    const towerGeo = new THREE.CylinderGeometry(2.55, 3.05, 6.2, 12);
    towerGeo.translate(cx, cy + 5.5, cz);
    buckets.wallOchre.push(towerGeo);

    const crownRing = new THREE.CylinderGeometry(2.82, 2.68, 0.88, 12);
    crownRing.translate(cx, cy + 8.9, cz);
    buckets.wallTerracotta.push(crownRing);

    for (let m = 0; m < 10; m++) {
      const ang = (m / 10) * Math.PI * 2;
      const mx = cx + Math.cos(ang) * 2.58;
      const mz = cz + Math.sin(ang) * 2.58;
      pushBox('wallTerracotta', 0.42, 0.52, 0.42, mx, cy + 9.55, mz, -ang);
    }

    const ridgePts = [
      [36.5, -47.8], [39.5, -47.2], [42.8, -46.6], [46.5, -46.8], [50.2, -47.4],
    ];
    for (let i = 0; i < ridgePts.length - 1; i++) {
      const [x0, z0] = ridgePts[i], [x1, z1] = ridgePts[i + 1];
      const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
      const my = getHeightAt(mx, mz);
      const len = Math.hypot(x1 - x0, z1 - z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      pushBox('castleStone', 0.82, 2.8, len + 0.3, mx, my + 0.95, mz, yaw);
    }
  }

  // 6. HERO LANDMARK 2: Bab Al-Misfah (باب المسفاة — Historic Village Entrance Gate) straddling road at (18.5, -39.5)
  {
    const gx = 18.5, gz = -39.5;
    const gy = getHeightAt(gx, gz);
    const gYaw = 1.48; // Perpendicular to the E-W approach road so walkers pass cleanly through the arch!
    const cos = Math.cos(gYaw), sin = Math.sin(gYaw);
    for (const side of [-1, 1]) {
      const tx = gx + side * 2.25 * cos;
      const tz = gz - side * 2.25 * sin;
      pushBox('wallTerracotta', 1.75, 4.4, 1.75, tx, gy + 2.0, tz, gYaw);
      pushBox('stonePlinth', 1.95, 1.8, 1.95, tx, gy + 0.3, tz, gYaw);
    }
    pushBox('wallOchre', 5.8, 1.65, 1.65, gx, gy + 3.4, gz, gYaw);
    pushBox('teakWood', 2.7, 0.28, 1.75, gx, gy + 2.5, gz, gYaw);
  }

  // 7. HERO LANDMARK 3: Southern Oasis Viewpoint Pavilion (مطل مسفاة العبريين) at (27.16, 43.62)
  {
    const vx = 27.16, vz = 43.62;
    const vy = getHeightAt(vx, vz);
    const deckGeo = new THREE.CylinderGeometry(4.4, 5.2, 2.2, 8);
    deckGeo.translate(vx, vy + 0.3, vz);
    buckets.stonePlinth.push(deckGeo);

    for (let p = 0; p < 6; p++) {
      const ang = (p / 6) * Math.PI * 2;
      const px = vx + Math.cos(ang) * 3.0;
      const pz = vz + Math.sin(ang) * 3.0;
      pushBox('wallSandstone', 0.42, 2.5, 0.42, px, vy + 2.4, pz, ang);
    }
    const roofCone = new THREE.ConeGeometry(4.0, 1.35, 8);
    roofCone.translate(vx, vy + 4.2, vz);
    buckets.arishCanopy.push(roofCone);
  }

  // Merge all static architectural geometry batches by material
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

  // Instanced Warm Glowing Omani Windows (1 draw call, castShadow = false -> ZERO black window pits!)
  const winNightGlow = { value: 0.0 };
  const winDuskTint = { value: 0.0 };
  const winMat = createAiryNightWindowMaterial(winNightGlow, winDuskTint, 'misfat-windows-v2');
  const winGeo = new THREE.PlaneGeometry(1, 1);
  const winCount = Math.max(1, windowMatrices.length);
  const roomDataArr = new Float32Array(winCount * 2);
  for (let i = 0; i < winCount; i++) {
    roomDataArr[i * 2] = seededRand(i * 1.7 + 3) < 0.78 ? 0.50 + seededRand(i * 3.3) * 0.50 : 0.0;
    roomDataArr[i * 2 + 1] = seededRand(i * 5.1 + 7);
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
    wallTerracotta: new THREE.Color('#c68458'),
    wallOchre: new THREE.Color('#d9a472'),
    wallSandstone: new THREE.Color('#e4c8a2'),
    wallSaroojDark: new THREE.Color('#ad6c46'),
  };
  const maquetteWall = new THREE.Color('#dfd5c3');
  const maquetteAccent = new THREE.Color('#c8b69c');

  return {
    group,
    stats: {
      buildings: totalBuildings,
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
        materialDefs[k].color.copy(baseCol).lerp(k === 'wallTerracotta' ? maquetteAccent : maquetteWall, maq * 0.82);
      }
    },
  };
}
