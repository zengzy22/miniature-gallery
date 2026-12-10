import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, queryBayCoast, SEA_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { createAiryNightWindowMaterial } from './building_templates.js';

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

function addMergedBucket(bucket, mat, castShadow = true, receiveShadow = true) {
  if (!bucket || bucket.length === 0) return null;
  const normalized = [];
  for (let i = 0; i < bucket.length; i++) {
    const src = bucket[i];
    if (!src || !src.attributes?.position) continue;
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    normalized.push(g);
  }
  if (normalized.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) return null;
  merged.computeVertexNormals();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function applyWoodAndPlasterVariation(material, cacheKey = 'ine-arch-var-v1') {
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vArchPos;\nvarying vec3 vArchNorm;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vArchPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vArchNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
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
           float blk = _ah(floor(vArchPos.xz * 0.22)) - 0.5;
           vec3 varTint = vec3(1.0 + blk * 0.075, 1.0 + blk * 0.06, 1.0 + blk * 0.04);
           float wallWeight = 1.0 - smoothstep(0.65, 0.92, abs(vArchNorm.y));
           // Subtle horizontal cedar clapboard / plaster course micro-texture
           float clap = 0.93 + 0.07 * smoothstep(-0.3, 0.7, sin(vArchPos.y * 8.5));
           diffuseColor.rgb *= varTint * mix(1.0, clap, wallWeight * 0.72);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

function computePolygonOBB(ring) {
  let pts = ring.slice();
  if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05) {
    pts.pop();
  }
  let bestAngle = 0;
  let maxLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > maxLen) {
      maxLen = len;
      bestAngle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  const cosA = Math.cos(bestAngle), sinA = Math.sin(bestAngle);
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const [x, z] of pts) {
    const u = x * cosA + z * sinA;
    const v = -x * sinA + z * cosA;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  const uMid = (uMin + uMax) * 0.5;
  const vMid = (vMin + vMax) * 0.5;
  const cx = uMid * cosA - vMid * sinA;
  const cz = uMid * sinA + vMid * cosA;
  return {
    cx,
    cz,
    len: Math.max(0.85, uMax - uMin),
    wid: Math.max(0.85, vMax - vMin),
    angle: bestAngle,
  };
}

/**
 * Helper to create a clean transformed box in local building frame (origin at (cx, baseY, cz), yaw around Y).
 * Note: Three.js rotateY(yaw) maps local +X to (cos(yaw), 0, -sin(yaw)), so to align local +X with
 * world direction (cos(a), 0, sin(a)), pass yaw = -a!
 */
function makeLocalBox(w, h, d, lx, ly, lz, cx, baseY, cz, yaw) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(lx, ly, lz);
  g.rotateY(yaw);
  g.translate(cx, baseY, cz);
  return g;
}

/**
 * Builds a crisp Japanese Kirizuma-zukuri (切妻造) dual-slope gabled roof geometry
 * whose ridge runs along local X (`ridgeLen` long), spanning local Z (`spanWid` wide),
 * rising `roofH` high with realistic thickness (`thick`) & overhanging eaves!
 * Also returns separate gable triangle infill & bargeboard/ridge geometries!
 */
function buildKirizumaRoofParts(ridgeLen, spanWid, roofH, baseY, cx, cz, yaw, roofBucket, ridgeBucket, gableBucket, bargeBucket) {
  const eaveOverX = 0.24;
  const eaveOverZ = 0.28;
  const halfX = ridgeLen * 0.5 + eaveOverX;
  const halfZ = spanWid * 0.5 + eaveOverZ;
  const slopeLen = Math.hypot(halfZ, roofH);
  const slopeAngle = Math.atan2(roofH, halfZ);
  const thick = 0.14;

  // Two pitched ibushi-gawara roof slabs meeting cleanly at ridge (y = roofH)
  for (const side of [-1, 1]) {
    const slab = new THREE.BoxGeometry(halfX * 2, thick, slopeLen + 0.08);
    // Rotate around X so outer edge drops downward in Y
    slab.rotateX(side * slopeAngle);
    slab.translate(0, roofH * 0.5 + thick * 0.35, side * halfZ * 0.5);
    slab.rotateY(yaw);
    slab.translate(cx, baseY, cz);
    roofBucket.push(slab);
  }

  // Crisp white plaster ridge beam (mune 棟) with slightly flared ends
  const ridge = makeLocalBox(halfX * 2 + 0.10, 0.14, 0.17, 0, roofH + 0.08, 0, cx, baseY, cz, yaw);
  ridgeBucket.push(ridge);

  // Projecting gable bargeboards (hafu 破風) on both +X (waterfront!) and -X gable ends
  if (bargeBucket) {
    for (const endX of [-halfX + 0.03, halfX - 0.03]) {
      for (const side of [-1, 1]) {
        const barge = new THREE.BoxGeometry(0.08, 0.14, slopeLen + 0.06);
        barge.rotateX(side * slopeAngle);
        barge.translate(endX, roofH * 0.5 + 0.02, side * halfZ * 0.5);
        barge.rotateY(yaw);
        barge.translate(cx, baseY, cz);
        bargeBucket.push(barge);
      }
    }
  }

  // Triangular gable wall infill (tsuma 妻壁) flush with wall face
  if (gableBucket) {
    const hw = spanWid * 0.5 - 0.02;
    const hl = ridgeLen * 0.5 - 0.01;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(0, roofH + 0.02);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: hl * 2, bevelEnabled: false });
    // ExtrudeGeometry builds shape in XY and extrudes along +Z; rotateY(PI/2) puts shape in ZY and extrudes along +X!
    g.rotateY(Math.PI / 2);
    g.translate(-hl, 0, 0);
    g.rotateY(yaw);
    g.translate(cx, baseY, cz);
    gableBucket.push(g);
  }
}

/**
 * Builds an authentic Japanese Irimoya (入母屋造) hip-and-gable temple / pavilion roof!
 */
function buildIrimoyaRoof(len, wid, hipH, gableH, baseY, cx, cz, yaw, roofBucket, ridgeBucket, gableBucket) {
  // Lower hipped skirt frustum
  const hl = len * 0.5 + 0.48, hw = wid * 0.5 + 0.48;
  const tl = len * 0.42, tw = wid * 0.34;
  const v = [
    [-hl, 0, -hw], [hl, 0, -hw], [hl, 0, hw], [-hl, 0, hw],
    [-tl, hipH, -tw], [tl, hipH, -tw], [tl, hipH, tw], [-tl, hipH, tw],
  ];
  const pos = [];
  const q = (a, b, c, d) => pos.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
  q(0, 4, 5, 1); q(1, 5, 6, 2); q(2, 6, 7, 3); q(3, 7, 4, 0); q(4, 7, 6, 5);
  const hipGeo = new THREE.BufferGeometry();
  hipGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hipGeo.computeVertexNormals();
  hipGeo.rotateY(yaw);
  hipGeo.translate(cx, baseY, cz);
  roofBucket.push(hipGeo);

  // Upper Kirizuma gable crown
  buildKirizumaRoofParts(tl * 2.02, tw * 2.05, gableH, baseY + hipH - 0.04, cx, cz, yaw, roofBucket, ridgeBucket, gableBucket, null);
}

export function resolveIneAnchors() {
  return {
    observatory: { x: 68.08, z: -26.6 },
    fishingPort: { x: 79.8, z: -16.0 },
    lighthouse: { x: 65.0, z: -4.2 },
    mukaiBrewery: { x: -1.6, z: -32.4 },
    sightseeingPier: { x: 60.8, z: -19.8 },
    ineuraPark: { x: 14.05, z: -54.36 },
    kaizoji: { x: -6.3, z: -48.6 },
    nichionji: { x: -86.0, z: 43.2 },
    aoshimaTorii: { x: -28.5, z: 96.5 },
    clearZones: [
      { x: 68.08, z: -26.6, r: 7.5 },
      { x: 79.8, z: -16.0, r: 9.0 },
      { x: 60.8, z: -19.8, r: 5.5 },
      { x: -1.6, z: -32.4, r: 5.0 },
      { x: 14.05, z: -54.36, r: 6.5 },
    ],
  };
}

/**
 * Builds all 341 real OSM Ine Funaya buildings (classified into Waterfront Funaya Boathouses,
 * Hillside Main Houses/Storehouses, and Temples) plus handcrafted Hero Landmarks:
 *   - 舟屋群展望所 (Funaya no Sato Observatory Pavilion & Viewing Deck)
 *   - 伊根漁港 (Ine Fishing Port Pier, Breakwater & White Lighthouse)
 *   - 向井酒造 (Mukai Sake Brewery with Sugidama & Indigo Noren)
 *   - 遊覧船乗り場 & 伊根浦公園桟橋 (Sightseeing Boat Pier & Floating Wooden Jetty)
 *   - 青島 蛭子神社鳥居 (Aoshima Island Coastal Shrine Torii)
 */
export function buildIneArchitecture(scene, gisData) {
  const rand = mulberry32(20260718);
  const group = new THREE.Group();
  group.name = 'IneFunayaArchitecture';

  const anchors = resolveIneAnchors();

  // Material buckets (kept lean for ~14-18 total architectural draw calls!)
  const buckets = {
    stoneQuay: [],
    darkCedar: [],
    midCedar: [],
    warmCedar: [],
    whitePlaster: [],
    tileRoofDark: [],
    tileRoofSilver: [],
    ridgePlaster: [],
    boatBayVoid: [],
    vermilion: [],
    indigoNoren: [],
    lighthouseWhite: [],
    sugidamaGreen: [],
    woodDeck: [],
  };

  // Instanced warm shoji windows (cozy amber glow at dusk & night!)
  const windowMatrices = [];
  const winDummy = new THREE.Object3D();
  const funayaDocks = [];

  const pushWindow = (lx, ly, lz, w, h, cx, baseY, cz, yaw, faceYawOffset = 0) => {
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    // Standard Three.js rotateY(yaw): x' = x*cos + z*sin, z' = -x*sin + z*cos
    const wx = cx + lx * cosY + lz * sinY;
    const wz = cz - lx * sinY + lz * cosY;
    winDummy.position.set(wx, baseY + ly, wz);
    winDummy.rotation.set(0, yaw + faceYawOffset, 0);
    winDummy.scale.set(w, h, 1);
    winDummy.updateMatrix();
    windowMatrices.push(winDummy.matrix.clone());
  };

  // Explicit Funaya name hints from real OSM tags
  const FUNAYA_RE = /舟屋|民宿|与謝荘|かもめ|幸洋丸|亀島丸|喜左衛門|あめや|和光|潮音|倉忠|ながはま|汐の香|海凪|雅|風雅|宿|艇|船/;

  let funayaCount = 0;
  let omoyaCount = 0;
  let templeCount = 0;

  for (let bi = 0; bi < (gisData.buildings || []).length; bi++) {
    const b = gisData.buildings[bi];
    const outer = b.outer;
    if (!outer || outer.length < 3) continue;

    const obb = computePolygonOBB(outer);
    const { cx, cz } = obb;
    const name = b.name || '';
    const bType = b.bType || 'yes';

    // Skip raw OSM footprints right on top of handcrafted hero landmarks (we sculpt bespoke hero clusters!)
    if (name.includes('向井酒造')) continue;
    if (name.includes('伊根漁港') || Math.hypot(cx - anchors.fishingPort.x, cz - anchors.fishingPort.z) < 4.5) continue;
    if (name.includes('舟屋の里伊根') && Math.hypot(cx - anchors.observatory.x, cz - anchors.observatory.z) < 4.5) continue;

    const coast = queryBayCoast(cx, cz);
    const gy = getGroundHeight(cx, cz);
    const isTemple = bType === 'temple' || name.includes('寺') || name.includes('神社');

    // Classify Waterfront Funaya Boathouses (~220-235 shoreline buildings) vs Hillside Omoya/Storehouses
    const isNearBay = coast.dist <= 14.5 && gy < SEA_WATER_Y + 5.0 && cx > -165 && cx < 145 && cz > -62 && cz < 96;
    const isFunaya = !isTemple && (isNearBay || (FUNAYA_RE.test(name) && coast.dist < 22));

    if (isTemple) {
      templeCount++;
      const len = THREE.MathUtils.clamp(obb.len, 2.4, 5.2);
      const wid = THREE.MathUtils.clamp(obb.wid, 2.0, 4.2);
      const yaw = -obb.angle;
      const baseY = Math.max(SEA_WATER_Y + 0.35, gy);

      // Stone temple terrace plinth
      buckets.stoneQuay.push(makeLocalBox(len + 0.55, 1.4, wid + 0.55, 0, -0.35, 0, cx, baseY, cz, yaw));
      // Cedar pillars + warm white plaster walls
      buckets.whitePlaster.push(makeLocalBox(len * 0.92, 1.55, wid * 0.90, 0, 1.12, 0, cx, baseY, cz, yaw));
      buckets.darkCedar.push(makeLocalBox(len * 0.98, 0.55, wid * 0.96, 0, 0.62, 0, cx, baseY, cz, yaw));
      // Grand Irimoya temple roof
      buildIrimoyaRoof(len, wid, 0.72, 0.78, baseY + 1.88, cx, cz, yaw, buckets.tileRoofDark, buckets.ridgePlaster, buckets.whitePlaster);
      // Warm shoji temple doors
      pushWindow(0, 1.05, wid * 0.465, len * 0.38, 0.62, cx, baseY, cz, yaw, 0);
      pushWindow(0, 1.05, -wid * 0.465, len * 0.38, 0.62, cx, baseY, cz, yaw, Math.PI);
      continue;
    }

    if (isFunaya) {
      funayaCount++;
      // Align local +X (gable front!) directly toward the bay water vector (coast.dirX, coast.dirZ)!
      const ax0x = Math.cos(obb.angle), ax0z = Math.sin(obb.angle);
      const ax1x = -Math.sin(obb.angle), ax1z = Math.cos(obb.angle);
      const dot0 = ax0x * coast.dirX + ax0z * coast.dirZ;
      const dot1 = ax1x * coast.dirX + ax1z * coast.dirZ;

      let bayAngle, depthLen, gableWid;
      if (Math.abs(dot0) >= Math.abs(dot1)) {
        bayAngle = dot0 >= 0 ? obb.angle : obb.angle + Math.PI;
        depthLen = THREE.MathUtils.clamp(obb.len, 1.35, 3.35);
        gableWid = THREE.MathUtils.clamp(obb.wid, 1.05, 2.35);
      } else {
        bayAngle = dot1 >= 0 ? obb.angle + Math.PI * 0.5 : obb.angle - Math.PI * 0.5;
        depthLen = THREE.MathUtils.clamp(obb.wid, 1.35, 3.35);
        gableWid = THREE.MathUtils.clamp(obb.len, 1.05, 2.35);
      }
      // Three.js rotateY(yaw) maps +X to (cos(yaw), 0, -sin(yaw)), so yaw = -bayAngle puts +X straight into the bay!
      const yaw = -bayAngle;

      // Seat waterfront Funaya cleanly so stone quay kisses Ine Bay waterline without flooding or floating!
      const quayTopY = coast.dist < 5.5
        ? Math.max(SEA_WATER_Y + 0.16, Math.min(gy + 0.08, SEA_WATER_Y + 0.55))
        : Math.max(SEA_WATER_Y + 0.20, gy);
      const plinthDepth = (quayTopY - (SEA_WATER_Y - 1.45));

      const f1H = 0.78 + rand() * 0.14; // 1st Floor Boat Garage height
      const f2H = 0.72 + rand() * 0.16; // 2nd Floor Residential loft height
      const roofH = gableWid * (0.42 + rand() * 0.08); // 4/10 to 5/10 Japanese Kirizuma pitch!

      // 1. Stone Quay Foundation Plinth extending deep into seabed + projecting stone slipway!
      buckets.stoneQuay.push(makeLocalBox(depthLen + 0.24, plinthDepth, gableWid + 0.22, 0, -plinthDepth * 0.5, 0, cx, quayTopY, cz, yaw));
      // Projecting stone boat slipway apron toward +X (the bay!)
      buckets.stoneQuay.push(makeLocalBox(0.58, 0.36, gableWid * 0.78, depthLen * 0.5 + 0.26, -0.14, 0, cx, quayTopY, cz, yaw));

      // Pick cedar tone bucket for authentic organic weathered-timber variety
      const cedarPick = rand();
      const wallBucket = cedarPick < 0.42 ? buckets.darkCedar : cedarPick < 0.78 ? buckets.midCedar : buckets.warmCedar;
      const roofBucket = rand() < 0.62 ? buckets.tileRoofDark : buckets.tileRoofSilver;

      // 2. 1st Floor Boat Garage (舟倉) — Open recessed bay portal facing +X (the water)!
      const pillarW = Math.max(0.18, gableWid * 0.17);
      const backDepth = depthLen * 0.32;
      // Back section & left/right side timber walls enclosing the boat garage
      wallBucket.push(makeLocalBox(backDepth, f1H, gableWid, -depthLen * 0.5 + backDepth * 0.5, f1H * 0.5, 0, cx, quayTopY, cz, yaw));
      wallBucket.push(makeLocalBox(depthLen * 0.72, f1H, pillarW, depthLen * 0.14, f1H * 0.5, -gableWid * 0.5 + pillarW * 0.5, cx, quayTopY, cz, yaw));
      wallBucket.push(makeLocalBox(depthLen * 0.72, f1H, pillarW, depthLen * 0.14, f1H * 0.5, gableWid * 0.5 - pillarW * 0.5, cx, quayTopY, cz, yaw));
      // Timber lintel beam across top of the open boat bay
      buckets.darkCedar.push(makeLocalBox(0.22, 0.18, gableWid + 0.04, depthLen * 0.5 - 0.11, f1H - 0.09, 0, cx, quayTopY, cz, yaw));
      // Recessed dark shadowed boat-bay void interior (reads unmistakably as a boathouse garage!)
      buckets.boatBayVoid.push(makeLocalBox(depthLen * 0.58, f1H - 0.14, gableWid - pillarW * 1.9, depthLen * 0.10, (f1H - 0.14) * 0.5, 0, cx, quayTopY, cz, yaw));

      // 3. Projecting mid-floor wooden rain-eave (hisashi 庇) over the boat bay
      buckets.tileRoofDark.push(makeLocalBox(0.32, 0.08, gableWid + 0.16, depthLen * 0.5 + 0.12, f1H + 0.02, 0, cx, quayTopY, cz, yaw));

      // 4. 2nd Floor Residential Loft (dark smoked sugi clapboard + crisp white plaster gable infill!)
      wallBucket.push(makeLocalBox(depthLen + 0.04, f2H, gableWid + 0.04, 0, f1H + f2H * 0.5, 0, cx, quayTopY, cz, yaw));

      // 5. Kirizuma-zukuri Gabled Ibushi-gawara Roof + White Ridge + Projecting Bargeboards
      const gableBucket = rand() < 0.72 ? buckets.whitePlaster : wallBucket;
      buildKirizumaRoofParts(
        depthLen + 0.04,
        gableWid + 0.04,
        roofH,
        quayTopY + f1H + f2H,
        cx,
        cz,
        yaw,
        roofBucket,
        buckets.ridgePlaster,
        gableBucket,
        buckets.darkCedar
      );

      // 6. Warm Glowing Shoji / Wooden Lattice Windows on 2nd floor facing bay (+X) and road (-X)
      const winW = Math.min(gableWid * 0.56, 0.74);
      const winH = Math.min(f2H * 0.52, 0.38);
      // Bay-facing 2nd-floor shoji window (normal along +X -> faceYawOffset = Math.PI/2)
      pushWindow(depthLen * 0.5 + 0.045, f1H + f2H * 0.52, 0, winW, winH, cx, quayTopY, cz, yaw, Math.PI / 2);
      // Street-facing 2nd-floor shoji window (normal along -X -> faceYawOffset = -Math.PI/2)
      if (rand() < 0.85) {
        pushWindow(-depthLen * 0.5 - 0.045, f1H + f2H * 0.52, 0, winW * 0.85, winH, cx, quayTopY, cz, yaw, -Math.PI / 2);
      }

      // Record dock point right in front of the boat bay for mooring wooden fishing skiffs!
      if (coast.dist < 6.8) {
        const dirX = Math.cos(bayAngle), dirZ = Math.sin(bayAngle);
        funayaDocks.push({
          x: cx + dirX * (depthLen * 0.5 + 1.05),
          z: cz + dirZ * (depthLen * 0.5 + 1.05),
          dirX,
          dirZ,
          bayAngle,
          wid: gableWid,
        });
      }
    } else {
      // Hillside Main Houses (Omoya 母屋) & Traditional White-Plaster Storehouses (Dozō 土蔵)
      omoyaCount++;
      const len = THREE.MathUtils.clamp(obb.len, 1.3, 4.2);
      const wid = THREE.MathUtils.clamp(obb.wid, 1.1, 3.2);
      const yaw = -obb.angle;
      const baseY = Math.max(SEA_WATER_Y + 0.25, gy);

      const isKura = rand() < 0.26; // Classic white-plaster dozō storehouse
      const f1H = 0.72 + rand() * 0.18;
      const f2H = (b.levels >= 2 || rand() < 0.74) ? (0.62 + rand() * 0.16) : 0;
      const totalWallH = f1H + f2H;
      const roofH = wid * (0.38 + rand() * 0.08);

      // Stone foundation plinth extending well below hillside slope so zero floating
      buckets.stoneQuay.push(makeLocalBox(len + 0.22, 1.6, wid + 0.22, 0, -0.75, 0, cx, baseY, cz, yaw));

      const cedarBucket = rand() < 0.55 ? buckets.darkCedar : buckets.midCedar;
      const roofBucket = rand() < 0.58 ? buckets.tileRoofDark : buckets.tileRoofSilver;

      if (isKura) {
        // White shikkui upper plaster + dark cedar koshikabe wainscot
        cedarBucket.push(makeLocalBox(len, f1H * 0.65, wid, 0, f1H * 0.325, 0, cx, baseY, cz, yaw));
        buckets.whitePlaster.push(makeLocalBox(len * 0.99, totalWallH - f1H * 0.62, wid * 0.99, 0, f1H * 0.62 + (totalWallH - f1H * 0.62) * 0.5, 0, cx, baseY, cz, yaw));
      } else {
        // Traditional Machiya / Omoya townhouse: cedar 1st floor + white plaster or warm cedar 2nd floor + overhanging hisashi eave
        cedarBucket.push(makeLocalBox(len, f1H, wid, 0, f1H * 0.5, 0, cx, baseY, cz, yaw));
        if (f2H > 0) {
          const upperBucket = rand() < 0.55 ? buckets.whitePlaster : buckets.warmCedar;
          upperBucket.push(makeLocalBox(len * 0.97, f2H, wid * 0.97, 0, f1H + f2H * 0.5, 0, cx, baseY, cz, yaw));
          // Overhanging mid-floor hisashi eave along eave sides (+Z / -Z)
          buckets.tileRoofDark.push(makeLocalBox(len + 0.14, 0.07, wid + 0.34, 0, f1H + 0.02, 0, cx, baseY, cz, yaw));
        }
      }

      // Hirairi (eave-facing) Kirizuma roof along long axis
      buildKirizumaRoofParts(
        len,
        wid,
        roofH,
        baseY + totalWallH,
        cx,
        cz,
        yaw,
        roofBucket,
        buckets.ridgePlaster,
        buckets.whitePlaster,
        buckets.darkCedar
      );

      // Cozy shoji windows along eave faces (+Z and -Z)
      const nWin = len > 2.6 ? 2 : 1;
      for (let wi = 0; wi < nWin; wi++) {
        const ox = nWin === 1 ? 0 : (wi - 0.5) * (len * 0.44);
        const wy = f2H > 0 ? f1H + f2H * 0.5 : f1H * 0.55;
        pushWindow(ox, wy, wid * 0.5 + 0.03, 0.52, 0.34, cx, baseY, cz, yaw, 0);
        if (rand() < 0.7) {
          pushWindow(ox, wy, -wid * 0.5 - 0.03, 0.52, 0.34, cx, baseY, cz, yaw, Math.PI);
        }
      }
    }
  }

  // =========================================================================
  // BESPOKE HANDCRAFTED HERO LANDMARKS (AT EXACT SURVEYED GIS COORDINATES)
  // =========================================================================

  // 1. 舟屋群展望所 & 道の駅 舟屋の里伊根 (Funaya no Sato Observatory Pavilion & Viewing Deck) at (68.08, -26.6)
  {
    const { x: ox, z: oz } = anchors.observatory;
    const baseY = getGroundHeight(ox, oz);
    const yaw = 0.55; // Facing SW directly over the crescent horseshoe Ine Bay!

    // Terraced stone retaining foundation
    buckets.stoneQuay.push(makeLocalBox(7.2, 3.8, 5.4, 0, -1.7, 0, ox, baseY, oz, yaw));
    // Cantilevered wooden viewing deck extending bayward
    buckets.woodDeck.push(makeLocalBox(7.6, 0.24, 3.4, 0, 0.26, 2.2, ox, baseY, oz, yaw));
    // Wooden deck perimeter safety railings
    buckets.warmCedar.push(makeLocalBox(7.6, 0.34, 0.10, 0, 0.55, 3.85, ox, baseY, oz, yaw));
    buckets.warmCedar.push(makeLocalBox(0.10, 0.34, 3.4, -3.75, 0.55, 2.2, ox, baseY, oz, yaw));
    buckets.warmCedar.push(makeLocalBox(0.10, 0.34, 3.4, 3.75, 0.55, 2.2, ox, baseY, oz, yaw));
    // Observatory main wooden pavilion & white-plaster upper gallery
    buckets.darkCedar.push(makeLocalBox(5.6, 1.05, 3.2, 0, 0.72, -0.5, ox, baseY, oz, yaw));
    buckets.whitePlaster.push(makeLocalBox(5.4, 0.95, 3.0, 0, 1.70, -0.5, ox, baseY, oz, yaw));
    // Sweeping Japanese Irimoya Observatory roof
    buildIrimoyaRoof(5.8, 3.4, 0.72, 0.82, baseY + 2.15, ox, oz, yaw, buckets.tileRoofDark, buckets.ridgePlaster, buckets.whitePlaster);
    // Secondary souvenir tea-house pavilion wing right beside it
    buckets.darkCedar.push(makeLocalBox(3.2, 0.9, 2.4, 4.4, 0.55, -1.4, ox, baseY, oz, yaw));
    buckets.whitePlaster.push(makeLocalBox(3.1, 0.75, 2.3, 4.4, 1.35, -1.4, ox, baseY, oz, yaw));
    buildKirizumaRoofParts(3.2, 2.4, 0.95, baseY + 1.72, ox + Math.cos(yaw) * 4.4 - Math.sin(yaw) * (-1.4), oz - Math.sin(yaw) * 4.4 + Math.cos(yaw) * (-1.4), yaw, buckets.tileRoofSilver, buckets.ridgePlaster, buckets.whitePlaster, buckets.darkCedar);
    // Warm viewing gallery windows
    for (let k = -1.6; k <= 1.61; k += 1.6) {
      pushWindow(k, 1.65, 1.04, 1.05, 0.52, ox, baseY, oz, yaw, 0);
      pushWindow(k, 0.80, 1.14, 0.95, 0.45, ox, baseY, oz, yaw, 0);
    }
  }

  // 2. 伊根漁港 (Ine Fishing Port Pier, Auction Shed & White Coastal Breakwater Lighthouse)
  let lighthouseBeaconMat = null;
  {
    const { x: px, z: pz } = anchors.fishingPort;
    const quayY = SEA_WATER_Y + 0.44;
    const yaw = 0.28;

    // Broad stone masonry fishing harbor quay extending into the eastern bay
    buckets.stoneQuay.push(makeLocalBox(12.5, 2.1, 8.2, 0, -0.95, 0, px, quayY, pz, yaw));
    // Covered timber fish-auction shed (open-sided harbor pavilion)
    buckets.darkCedar.push(makeLocalBox(6.8, 1.25, 3.6, 1.2, 0.65, -0.8, px, quayY, pz, yaw));
    buckets.whitePlaster.push(makeLocalBox(6.6, 0.48, 3.4, 1.2, 1.48, -0.8, px, quayY, pz, yaw));
    buildKirizumaRoofParts(7.0, 3.9, 1.35, quayY + 1.72, px + Math.cos(yaw) * 1.2 + Math.sin(yaw) * (-0.8), pz - Math.sin(yaw) * 1.2 + Math.cos(yaw) * (-0.8), yaw, buckets.tileRoofSilver, buckets.ridgePlaster, buckets.whitePlaster, buckets.darkCedar);
    pushWindow(1.2, 0.85, 1.04, 2.4, 0.45, px, quayY, pz, yaw, 0);

    // Stone breakwater mole arm reaching SW to the white coastal lighthouse at (66.2, -10.8)
    const lx = anchors.lighthouse.x, lz = anchors.lighthouse.z;
    const bx = (px - 5.2 + lx) * 0.5, bz = (pz + 2.8 + lz) * 0.5;
    const moleLen = Math.hypot(lx - (px - 5.2), lz - (pz + 2.8)) + 1.2;
    const moleYaw = -Math.atan2(lz - (pz + 2.8), lx - (px - 5.2));
    buckets.stoneQuay.push(makeLocalBox(moleLen, 2.0, 2.2, 0, -0.9, 0, bx, quayY, bz, moleYaw));
    // Round breakwater pierhead under lighthouse
    const lhPad = new THREE.CylinderGeometry(1.45, 1.65, 2.1, 10);
    lhPad.translate(lx, quayY - 0.9, lz);
    buckets.stoneQuay.push(lhPad);

    // Iconic Japanese White Coastal Breakwater Lighthouse (白灯台) with vermilion warning band!
    const lhBody = new THREE.CylinderGeometry(0.46, 0.64, 2.65, 10);
    lhBody.translate(lx, quayY + 1.45, lz);
    buckets.lighthouseWhite.push(lhBody);
    const lhBand = new THREE.CylinderGeometry(0.49, 0.52, 0.34, 10);
    lhBand.translate(lx, quayY + 2.28, lz);
    buckets.vermilion.push(lhBand);
    const lhGallery = new THREE.CylinderGeometry(0.62, 0.52, 0.16, 10);
    lhGallery.translate(lx, quayY + 2.78, lz);
    buckets.lighthouseWhite.push(lhGallery);
    const lhCap = new THREE.ConeGeometry(0.48, 0.45, 10);
    lhCap.translate(lx, quayY + 3.42, lz);
    buckets.vermilion.push(lhCap);

    // Gently pulsing lighthouse beacon lantern (1 dedicated mesh)
    lighthouseBeaconMat = applyBoundaryFade(
      new THREE.MeshStandardMaterial({
        color: '#fff6d8',
        emissive: '#ffcf6e',
        emissiveIntensity: 0.6,
        roughness: 0.25,
      })
    );
    const beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.38, 8), lighthouseBeaconMat);
    beaconMesh.position.set(lx, quayY + 3.04, lz);
    group.add(beaconMesh);
  }

  // 3. 向井酒造 (Mukai Sake Brewery) at (-1.6, -32.4) — Historic White Kura + Sugidama + Indigo Noren!
  {
    const { x: mx, z: mz } = anchors.mukaiBrewery;
    const baseY = Math.max(SEA_WATER_Y + 0.35, getGroundHeight(mx, mz));
    const yaw = -0.25; // Facing east-southeast toward the inner bay & coastal road

    // Stone brewery base
    buckets.stoneQuay.push(makeLocalBox(5.2, 2.0, 3.8, 0, -0.95, 0, mx, baseY, mz, yaw));
    // Dark charred cedar & namako lower wainscot
    buckets.darkCedar.push(makeLocalBox(4.8, 1.05, 3.4, 0, 0.52, 0, mx, baseY, mz, yaw));
    // Crisp historic white-plaster shikkui upper kura sake storehouse walls
    buckets.whitePlaster.push(makeLocalBox(4.74, 1.15, 3.34, 0, 1.60, 0, mx, baseY, mz, yaw));
    // Overhanging mid-story shopfront eave (hisashi)
    buckets.tileRoofDark.push(makeLocalBox(5.1, 0.10, 0.72, 0, 1.08, 1.92, mx, baseY, mz, yaw));
    // Grand ibushi-gawara Kirizuma brewery roof
    buildKirizumaRoofParts(4.9, 3.5, 1.38, baseY + 2.18, mx, mz, yaw, buckets.tileRoofDark, buckets.ridgePlaster, buckets.whitePlaster, buckets.darkCedar);
    // Iconic Indigo-Blue Noren (暖簾) hanging shop curtains under the front eave!
    for (let k = -0.8; k <= 0.81; k += 0.54) {
      buckets.indigoNoren.push(makeLocalBox(0.44, 0.42, 0.06, k, 0.82, 2.06, mx, baseY, mz, yaw));
    }
    // Iconic hanging cedar Sugidama (杉玉) sake ball right beside the brewery entrance!
    const sugi = new THREE.IcosahedronGeometry(0.24, 1);
    sugi.translate(1.55, 0.82, 2.02);
    sugi.rotateY(yaw);
    sugi.translate(mx, baseY, mz);
    buckets.sugidamaGreen.push(sugi);
    // Warm brewery windows
    pushWindow(-1.1, 1.62, 1.70, 0.72, 0.40, mx, baseY, mz, yaw, 0);
    pushWindow(1.1, 1.62, 1.70, 0.72, 0.40, mx, baseY, mz, yaw, 0);
  }

  // 4. 伊根浦公園 & 遊覧船乗り場 (Sightseeing Boat Pier & Floating Wooden Jetty)
  {
    const { x: sx, z: sz } = anchors.sightseeingPier;
    const quayY = SEA_WATER_Y + 0.36;
    const yaw = 0.78; // Pointing SW out into Ine Bay

    // Stone embarkation quay + covered waiting shelter
    buckets.stoneQuay.push(makeLocalBox(5.2, 1.9, 4.2, 0, -0.9, 0, sx, quayY, sz, yaw));
    buckets.warmCedar.push(makeLocalBox(3.4, 1.1, 2.2, 0, 0.58, -0.4, sx, quayY, sz, yaw));
    buildKirizumaRoofParts(3.7, 2.5, 0.85, quayY + 1.15, sx, sz, yaw, buckets.tileRoofDark, buckets.ridgePlaster, buckets.whitePlaster, buckets.darkCedar);
    pushWindow(0, 0.65, 0.75, 1.4, 0.42, sx, quayY, sz, yaw, 0);

    // Floating wooden pontoon jetty extending out into open Ine Bay water for sightseeing cruisers!
    buckets.woodDeck.push(makeLocalBox(1.85, 0.22, 13.8, 0, 0.06, 8.2, sx, quayY, sz, yaw));
    // Timber mooring bollards along the floating jetty
    for (let zOff = 2.4; zOff <= 14.6; zOff += 1.8) {
      for (const side of [-0.78, 0.78]) {
        const p = new THREE.CylinderGeometry(0.08, 0.09, 0.65, 6);
        p.translate(side, 0.26, zOff);
        p.rotateY(yaw);
        p.translate(sx, quayY, sz);
        buckets.darkCedar.push(p);
      }
    }

    // Secondary wooden promenade deck at Ineura Park (伊根浦公園 near (14, -50))
    const px2 = 16.5, pz2 = -45.5;
    buckets.stoneQuay.push(makeLocalBox(5.8, 1.8, 2.8, 0, -0.85, 0, px2, quayY, pz2, -0.15));
    buckets.woodDeck.push(makeLocalBox(5.4, 0.16, 2.4, 0, 0.12, 0, px2, quayY, pz2, -0.15));
  }

  // 5. 青島 蛭子神社小鸟居 (Aoshima Island Coastal Vermilion Torii Shrine Gate)
  {
    const { x: tx, z: tz } = anchors.aoshimaTorii;
    const baseY = Math.max(SEA_WATER_Y + 0.35, getGroundHeight(tx, tz));
    const yaw = 0.25; // Facing north across Ine Bay toward the Funaya village!
    buckets.stoneQuay.push(makeLocalBox(2.4, 1.2, 2.0, 0, -0.5, 0, tx, baseY, tz, yaw));
    // Twin vermilion pillars
    for (const side of [-0.62, 0.62]) {
      const col = new THREE.CylinderGeometry(0.09, 0.11, 1.75, 7);
      col.translate(side, 0.92, 0);
      col.rotateY(yaw);
      col.translate(tx, baseY, tz);
      buckets.vermilion.push(col);
    }
    // Kasagi top lintel & Nuki tie beam
    buckets.vermilion.push(makeLocalBox(2.15, 0.16, 0.22, 0, 1.84, 0, tx, baseY, tz, yaw));
    buckets.vermilion.push(makeLocalBox(1.78, 0.11, 0.14, 0, 1.48, 0, tx, baseY, tz, yaw));
    buckets.tileRoofDark.push(makeLocalBox(2.26, 0.08, 0.26, 0, 1.94, 0, tx, baseY, tz, yaw));
  }

  // =========================================================================
  // CREATE MATERIALS & MERGE BUCKETS (~14 STATIC DRAW CALLS TOTAL!)
  // =========================================================================
  const matStone = applySnowCoating(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#787b7e', roughness: 0.92 }), 'ine-stone-v1'),
    { pattern: 'pavement', coverage: 0.65, threshold: 0.55 }
  );
  const matDarkCedar = applyBoundaryFade(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#4d392d', roughness: 0.90 }), 'ine-cedar-d-v1')
  );
  const matMidCedar = applyBoundaryFade(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#614838', roughness: 0.89 }), 'ine-cedar-m-v1')
  );
  const matWarmCedar = applyBoundaryFade(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#785a44', roughness: 0.88 }), 'ine-cedar-w-v1')
  );
  const matWhitePlaster = applyBoundaryFade(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#eee7d8', roughness: 0.86 }), 'ine-plaster-v1')
  );
  const matRoofDark = applySnowCoating(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#48505a', roughness: 0.82 }), 'ine-roof-d-v1'),
    { pattern: 'roof', coverage: 0.92, threshold: 0.36 }
  );
  const matRoofSilver = applySnowCoating(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#5b646f', roughness: 0.80 }), 'ine-roof-s-v1'),
    { pattern: 'roof', coverage: 0.92, threshold: 0.36 }
  );
  const matRidgePlaster = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#e6dfd1', roughness: 0.84 }),
    { pattern: 'roof', coverage: 0.85, threshold: 0.4 }
  );
  const matBoatBayVoid = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.96, metalness: 0.0 })
  );
  const matVermilion = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#c84232', roughness: 0.72 })
  );
  const matIndigo = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#2b4770', roughness: 0.88 })
  );
  const matLighthouse = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#f4f0e8', roughness: 0.78 })
  );
  const matSugidama = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#5c7c48', roughness: 0.92 })
  );
  const matWoodDeck = applySnowCoating(
    applyWoodAndPlasterVariation(new THREE.MeshStandardMaterial({ color: '#9c7c5a', roughness: 0.88 }), 'ine-deck-v1'),
    { pattern: 'pavement', coverage: 0.78, threshold: 0.5 }
  );

  const layerDefs = [
    [buckets.stoneQuay, matStone, true, true],
    [buckets.darkCedar, matDarkCedar, true, true],
    [buckets.midCedar, matMidCedar, true, true],
    [buckets.warmCedar, matWarmCedar, true, true],
    [buckets.whitePlaster, matWhitePlaster, true, true],
    [buckets.tileRoofDark, matRoofDark, true, true],
    [buckets.tileRoofSilver, matRoofSilver, true, true],
    [buckets.ridgePlaster, matRidgePlaster, true, true],
    [buckets.boatBayVoid, matBoatBayVoid, false, true],
    [buckets.vermilion, matVermilion, true, true],
    [buckets.indigoNoren, matIndigo, true, true],
    [buckets.lighthouseWhite, matLighthouse, true, true],
    [buckets.sugidamaGreen, matSugidama, true, true],
    [buckets.woodDeck, matWoodDeck, true, true],
  ];

  let mergedMeshes = 0;
  for (const [bkt, mat, cs, rs] of layerDefs) {
    const m = addMergedBucket(bkt, mat, cs, rs);
    if (m) {
      group.add(m);
      mergedMeshes++;
    }
  }

  // Warm Japanese Shoji Window Glow InstancedMesh (1 draw call for all 341 buildings!)
  const winMat = createAiryNightWindowMaterial(
    new THREE.Color('#3b322b'),
    new THREE.Color('#ffbe64')
  );
  if (windowMatrices.length > 0) {
    const winGeo = new THREE.PlaneGeometry(1, 1);
    const winInst = new THREE.InstancedMesh(winGeo, winMat, windowMatrices.length);
    for (let i = 0; i < windowMatrices.length; i++) {
      winInst.setMatrixAt(i, windowMatrices[i]);
    }
    winInst.instanceMatrix.needsUpdate = true;
    winInst.castShadow = false;
    winInst.receiveShadow = false;
    group.add(winInst);
  }

  scene.add(group);

  let beaconClock = 0;

  return {
    group,
    anchors,
    funayaDocks,
    stats: {
      totalBuildings: (gisData.buildings || []).length,
      funayaCount,
      omoyaCount,
      templeCount,
      windowCount: windowMatrices.length,
      mergedArchMeshes: mergedMeshes,
    },
    update(dt, state) {
      const night = state.nightFactor;
      // Cozy amber shoji windows light up warmly from late dusk (17:30) through deep night!
      winMat.emissiveIntensity = 0.06 + Math.pow(night, 1.1) * 1.48;
      if (lighthouseBeaconMat) {
        beaconClock += dt;
        const pulse = 0.5 + 0.5 * Math.sin(beaconClock * 2.4);
        lighthouseBeaconMat.emissiveIntensity = 0.25 + night * (1.2 + pulse * 1.6);
      }
    },
  };
}
