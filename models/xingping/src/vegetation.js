import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, getGroundSlope, isNearLevelRoad, RIVER_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { STYLE_CONFIGS } from './seasons.js';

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

function createJitteredCanopy(radius, detail, seed, sy = 1.04) {
  const rand = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const vMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    if (!vMap.has(k)) vMap.set(k, 0.86 + rand() * 0.26);
    const s = vMap.get(k);
    pos.setXYZ(i, x * s, y * s * sy, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bespoke Guilin Phoenix-Tail Bamboo Culm Cluster (凤尾竹竿丛 — 5 slender gracefully arching culms!).
 */
function createBambooCulmClusterGeo() {
  const parts = [];
  const specs = [
    { x: 0.0, z: 0.0, h: 2.35, leanX: 0.06, leanZ: 0.04 },
    { x: 0.16, z: 0.08, h: 2.05, leanX: 0.22, leanZ: 0.12 },
    { x: -0.15, z: 0.10, h: 2.15, leanX: -0.20, leanZ: 0.14 },
    { x: 0.06, z: -0.16, h: 1.92, leanX: 0.10, leanZ: -0.22 },
    { x: -0.12, z: -0.13, h: 1.78, leanX: -0.16, leanZ: -0.18 },
  ];
  for (const s of specs) {
    const segs = 3;
    const cyl = new THREE.CylinderGeometry(0.022, 0.042, s.h, 5, segs);
    cyl.translate(0, s.h * 0.5, 0);
    const p = cyl.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const t = y / s.h;
      const arch = t * t;
      p.setX(i, p.getX(i) + s.x + s.leanX * arch * s.h * 0.45);
      p.setZ(i, p.getZ(i) + s.z + s.leanZ * arch * s.h * 0.45);
    }
    const g = cyl.toNonIndexed();
    cyl.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Bespoke Feathery Layered Bamboo Leaf Spray Canopy (凤尾竹轻盈羽状竹叶簇 — distinct from round tree blobs!).
 */
function createBambooFeatheryTuftGeo() {
  const parts = [];
  const tiers = [
    { y: 1.32, r: 0.48, count: 5, droop: 0.22, scale: 0.85 },
    { y: 1.78, r: 0.58, count: 6, droop: 0.28, scale: 1.0 },
    { y: 2.22, r: 0.42, count: 5, droop: 0.18, scale: 0.82 },
  ];
  for (let ti = 0; ti < tiers.length; ti++) {
    const tr = tiers[ti];
    for (let k = 0; k < tr.count; k++) {
      const a = (k / tr.count) * Math.PI * 2 + ti * 0.65;
      // Tapered feathery diamond frond arching gently outward like real Li River phoenix-tail bamboo!
      const frond = new THREE.ConeGeometry(0.24 * tr.scale, 0.82 * tr.scale, 4);
      frond.scale(1.1, 1.0, 0.34);
      frond.rotateX(Math.PI * 0.5 + tr.droop);
      frond.rotateY(a);
      frond.translate(
        Math.cos(a) * tr.r * 0.72,
        tr.y,
        Math.sin(a) * tr.r * 0.72
      );
      const g = frond.toNonIndexed();
      frond.dispose();
      for (const key of Object.keys(g.attributes)) if (key !== 'position') g.deleteAttribute(key);
      g.computeVertexNormals();
      parts.push(g);
    }
  }
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

function createWindFoliageMat(windUniforms, cacheKey, windMul = 1.0) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.93, metalness: 0.0, flatShading: true,
  });
  baseMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.time;
    shader.uniforms.uWindStrength = windUniforms.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;\nvarying float vCanopyY;\nvarying vec3 vCanopyWPos;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyY = position.y;
         vec4 _cwp = vec4(transformed, 1.0);
         vec3 instW = vec3(0.0);
         #ifdef USE_INSTANCING
           _cwp = instanceMatrix * _cwp;
           instW = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         vCanopyWPos = (modelMatrix * _cwp).xyz;
         float gust = 0.55 + 0.55 * sin(uWindTime * 0.76 + instW.x * 0.024 + instW.z * 0.020);
         float tipW = smoothstep(-0.6, 1.4, position.y);
         float primary = sin(uWindTime * 1.72 + instW.x * 0.075 + instW.z * 0.06);
         float rustle  = cos(uWindTime * 3.1 + instW.x * 0.14 - instW.z * 0.12) * 0.30;
         float sw = (primary + rustle) * uWindStrength * ${windMul.toFixed(2)} * gust * tipW;
         transformed.x += sw;
         transformed.z += sw * 0.62;
         transformed.y -= abs(sw) * 0.14;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vCanopyY;
         varying vec3 vCanopyWPos;
         float _fgh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _fgn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_fgh(i), _fgh(i + vec2(1.0, 0.0)), f.x),
                      mix(_fgh(i + vec2(0.0, 1.0)), _fgh(i + vec2(1.0, 1.0)), f.x), f.y);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float dab = _fgn(vCanopyWPos.xz * 1.15 + vec2(vCanopyWPos.y * 0.9, 2.3));
           float bristle = _fgn(vec2(vCanopyWPos.x * 2.8 + vCanopyWPos.z * 1.4, vCanopyWPos.y * 3.2));
           float tooth = (dab * 0.55 + bristle * 0.45 - 0.5) * 0.44;
           float stepCrown = smoothstep(-0.22, 0.45, vCanopyY + tooth);
           float hiCap = smoothstep(0.45, 1.35, vCanopyY + tooth * 0.72);
           vec3 gouacheShade = mix(vec3(0.76, 0.89, 0.86), vec3(1.06, 1.05, 0.94), stepCrown);
           gouacheShade = mix(gouacheShade, vec3(1.16, 1.14, 0.95), hiCap * 0.38);
           diffuseColor.rgb *= gouacheShade;
         }`
      );
  };
  baseMat.customProgramCacheKey = () => cacheKey;
  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.84, threshold: 0.28 });
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(48, 82, 70, 0.32)');
  g.addColorStop(0.48, 'rgba(54, 88, 76, 0.17)');
  g.addColorStop(0.82, 'rgba(60, 94, 80, 0.05)');
  g.addColorStop(1.0, 'rgba(60, 94, 80, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createSnowflakeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.5, 'rgba(244,250,255,0.55)');
  g.addColorStop(1, 'rgba(240,248,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Xingping & Li River Subtropical Vegetation:
 *  - Feathery Phoenix-Tail Bamboo Groves (凤尾竹林) lining the Li River banks & sandbars!
 *  - Lush Subtropical Karst Slope Forest (leaving steep pale limestone cliffs visible!)
 *  - Spring Peach & Autumn Golden Osmanthus (桂林桂花) Accents around Ancient Town & 20-RMB Viewpoint
 *  - Contact AO discs + GPU breeze sway + winter snowfall particles
 */
export function buildVegetation(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20260722);
  const group = new THREE.Group();
  group.name = 'XingpingBambooAndKarstVegetation';
  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -400, maxZ: 400 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.24 } };
  const foliageMat = createWindFoliageMat(windUniforms, 'xingping-karst-foliage-v1', 1.0);
  const bambooLeafMat = createWindFoliageMat(windUniforms, 'xingping-bamboo-leaf-v1', 1.45);
  const bambooCulmMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#8ab868', roughness: 0.88, metalness: 0.0, flatShading: true })
  );
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#6b5342', roughness: 0.93, metalness: 0.0, flatShading: true })
  );

  // Check if a land point is near the Li River (ideal for riverside Phoenix-Tail Bamboo Groves!)
  const isNearRiver = (x, z, radius = 11) => {
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      if ((spatialMask.getFlags(x + Math.cos(ang) * radius, z + Math.sin(ang) * radius) & 8) !== 0) {
        return true;
      }
    }
    return false;
  };

  // Poetic blossom / osmanthus accent zones (兴坪古镇 / 20元观景台 / 兴坪古桥 / 码头)
  const accentCenters = [
    [anchors.oldtown.x, anchors.oldtown.z, 34],
    [anchors.rmb20.x, anchors.rmb20.z, 26],
    [anchors.bridgeMain.x, anchors.bridgeMain.z, 24],
    [anchors.bridgeTown.x, anchors.bridgeTown.z, 20],
    [anchors.pier.x + 10, anchors.pier.z + 4, 20],
  ];
  const isAccentPatch = (x, z) => {
    const wob = Math.sin(x * 0.08) * 2.5 + Math.cos(z * 0.08) * 2.5;
    for (const [bx, bz, r] of accentCenters) {
      if (Math.hypot(x - bx, z - bz) < r + wob) return true;
    }
    return false;
  };

  const cell = 1.6;
  const grid = new Map();
  const canPlace = (x, z, minD) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    const rC = Math.ceil(minD / cell);
    for (let dz = -rC; dz <= rC; dz++) {
      for (let dx = -rC; dx <= rC; dx++) {
        const list = grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [px, pz] of list) if ((px - x) * (px - x) + (pz - z) * (pz - z) < minD * minD) return false;
      }
    }
    return true;
  };
  const register = (x, z) => {
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push([x, z]);
  };

  // Layer 1: Iconic Riverside Phoenix-Tail Bamboo Groves (漓江两岸凤尾竹林!)
  const bambooClumps = [];
  for (let tries = 0; tries < 56000 && bambooClumps.length < 2800; tries++) {
    const x = bnds.minX + 12 + rand() * (bnds.maxX - bnds.minX - 24);
    const z = bnds.minZ + 12 + rand() * (bnds.maxZ - bnds.minZ - 24);
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(x, z, 1.55)) continue;
    const h = getGroundHeight(x, z);
    if (h > RIVER_WATER_Y + 4.8) continue;
    if (getGroundSlope(x, z, 1.5) > 0.45) continue;
    if (!isNearRiver(x, z, 8) && !isNearRiver(x, z, 15)) continue;
    // Organic clumps along the bank (leave scenic openings to admire the river!)
    const groveWave = Math.sin(x * 0.065 + z * 0.045) * Math.cos(z * 0.055 - x * 0.04);
    if (groveWave < -0.22 && rand() < 0.7) continue;
    if (!canPlace(x, z, 1.75)) continue;
    register(x, z);
    bambooClumps.push({
      x, z, y: h,
      scale: 0.92 + rand() * 0.68,
      rotY: rand() * Math.PI * 2,
      seed: rand(),
    });
  }

  // Layer 2: Street & Town Lane Trees (兴坪古镇街巷老榕树 & 桂花树!)
  const streetTrees = [];
  for (const r of [...(gisData.roads || []), ...(gisData.sidewalks || [])]) {
    if (streetTrees.length >= 950) break;
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && streetTrees.length < 950; i += 2) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 2.2) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      const t = 0.5;
      const bxP = ax + (bx - ax) * t, bzP = az + (bz - az) * t;
      for (const sgn of [-1, 1]) {
        const x = bxP + nx * 1.45 * sgn, z = bzP + nz * 1.45 * sgn;
        if (x < bnds.minX + 14 || x > bnds.maxX - 14 || z < bnds.minZ + 14 || z > bnds.maxZ - 14) continue;
        const f = spatialMask.getFlags(x, z);
        if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(x, z, 1.55)) continue;
        if (getGroundSlope(x, z, 1.5) > 0.55) continue;
        if (!canPlace(x, z, 2.8)) continue;
        register(x, z);
        streetTrees.push({
          x, z, y: getGroundHeight(x, z),
          scale: 0.82 + rand() * 0.42,
          rotY: rand() * Math.PI * 2,
          seed: rand(),
          isAccent: isAccentPatch(x, z) && rand() < 0.42,
        });
      }
    }
  }

  // Layer 3: Lush Subtropical Karst Peak Forest (skipping ultra-steep pale limestone cliffs!)
  const karstTrees = [];
  for (let tries = 0; tries < 145000 && karstTrees.length < 14500; tries++) {
    const x = bnds.minX + 10 + rand() * (bnds.maxX - bnds.minX - 20);
    const z = bnds.minZ + 10 + rand() * (bnds.maxZ - bnds.minZ - 20);
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(x, z, 1.55)) continue;
    const h = getGroundHeight(x, z);
    const slope = getGroundSlope(x, z, 1.8);
    // Leave dramatic steep Guilin limestone cliff walls exposed so pale rock strata read clearly!
    if (slope > 0.80) continue;
    if (slope > 0.58 && rand() < 0.62) continue;
    const isKarstHill = h > RIVER_WATER_Y + 3.2;
    const clusterWave = Math.sin(x * 0.042 + z * 0.028) * Math.cos(z * 0.038 - x * 0.024);
    if (!isKarstHill && clusterWave < -0.25 && rand() < 0.72) continue;
    const minD = isKarstHill ? 2.15 : 2.55;
    if (!canPlace(x, z, minD)) continue;
    register(x, z);
    const inPatch = isAccentPatch(x, z);
    const kind = inPatch
      ? (rand() < 0.62 ? 'accent' : 'green')
      : isKarstHill
        ? (rand() < 0.42 ? 'evergreen' : 'green')
        : (rand() < 0.22 ? 'evergreen' : 'green');
    karstTrees.push({
      x, z, y: h,
      scale: (isKarstHill ? 1.05 : 0.90) + rand() * 0.85,
      rotY: rand() * Math.PI * 2,
      variant: rand() < 0.55 ? 0 : 1,
      kind,
      seed: rand(),
    });
  }

  const dummy = new THREE.Object3D();

  // Build Instanced Feathery Bamboo Groves (Culms + Feathery Leaf Sprays!)
  const bambooCulmGeo = createBambooCulmClusterGeo();
  const bambooTuftGeo = createBambooFeatheryTuftGeo();
  const bambooCulmInst = new THREE.InstancedMesh(bambooCulmGeo, bambooCulmMat, Math.max(1, bambooClumps.length));
  const bambooTuftInst = new THREE.InstancedMesh(bambooTuftGeo, bambooLeafMat, Math.max(1, bambooClumps.length));
  bambooCulmInst.castShadow = true;
  bambooTuftInst.castShadow = true;
  bambooTuftInst.receiveShadow = true;
  for (let i = 0; i < bambooClumps.length; i++) {
    const b = bambooClumps[i];
    dummy.position.set(b.x, b.y - 0.06, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(b.scale, b.scale * (0.95 + b.seed * 0.35), b.scale);
    dummy.updateMatrix();
    bambooCulmInst.setMatrixAt(i, dummy.matrix);
    bambooTuftInst.setMatrixAt(i, dummy.matrix);
  }
  bambooCulmInst.instanceMatrix.needsUpdate = true;
  bambooTuftInst.instanceMatrix.needsUpdate = true;

  // Build Instanced Street Trees & Karst Forest Canopies
  const streetGeo = createJitteredCanopy(0.86, 0, 209, 1.05);
  const parkGeoA = createJitteredCanopy(1.15, 0, 301, 1.06);
  const parkGeoB = createJitteredCanopy(1.04, 1, 402, 1.12);
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.14, 1.05, 5);
  trunkGeo.translate(0, 0.52, 0);

  const streetInst = new THREE.InstancedMesh(streetGeo, foliageMat, Math.max(1, streetTrees.length));
  streetInst.castShadow = true; streetInst.receiveShadow = true;
  const streetTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, streetTrees.length));
  for (let i = 0; i < streetTrees.length; i++) {
    const t = streetTrees[i];
    const s = t.scale * 1.08;
    dummy.position.set(t.x, t.y + 0.85 * s, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
    streetInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(t.x, t.y - 0.08, t.z); dummy.updateMatrix();
    streetTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  streetInst.instanceMatrix.needsUpdate = true; streetTrunkInst.instanceMatrix.needsUpdate = true;

  const parkA = karstTrees.filter((t) => t.variant === 0);
  const parkB = karstTrees.filter((t) => t.variant === 1);
  const parkInstA = new THREE.InstancedMesh(parkGeoA, foliageMat, Math.max(1, parkA.length));
  parkInstA.castShadow = true; parkInstA.receiveShadow = true;
  const parkInstB = new THREE.InstancedMesh(parkGeoB, foliageMat, Math.max(1, parkB.length));
  parkInstB.castShadow = true; parkInstB.receiveShadow = true;
  const parkTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, karstTrees.length));

  for (let i = 0; i < parkA.length; i++) {
    const t = parkA[i];
    dummy.position.set(t.x, t.y + 0.92 * t.scale, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(t.scale); dummy.updateMatrix();
    parkInstA.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < parkB.length; i++) {
    const t = parkB[i];
    dummy.position.set(t.x, t.y + 0.94 * t.scale, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(t.scale); dummy.updateMatrix();
    parkInstB.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < karstTrees.length; i++) {
    const t = karstTrees[i];
    dummy.position.set(t.x, t.y - 0.14, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(t.scale); dummy.updateMatrix();
    parkTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  parkInstA.instanceMatrix.needsUpdate = true; parkInstB.instanceMatrix.needsUpdate = true; parkTrunkInst.instanceMatrix.needsUpdate = true;

  // Instanced Ground Contact Shadow AO Discs under lowland trees & bamboo groves!
  const flatGroundFlora = [...bambooClumps, ...streetTrees, ...karstTrees.filter((t) => t.y < RIVER_WATER_Y + 6.5)];
  const aoDiscGeo = new THREE.PlaneGeometry(2.4, 2.4);
  aoDiscGeo.rotateX(-Math.PI / 2);
  const aoDiscMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const aoDiscInst = new THREE.InstancedMesh(aoDiscGeo, aoDiscMat, Math.max(1, flatGroundFlora.length));
  aoDiscInst.renderOrder = 2;
  for (let i = 0; i < flatGroundFlora.length; i++) {
    const t = flatGroundFlora[i];
    const r = t.scale * 1.1;
    dummy.position.set(t.x, t.y + 0.09, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, 1, r);
    dummy.updateMatrix();
    aoDiscInst.setMatrixAt(i, dummy.matrix);
  }
  aoDiscInst.instanceMatrix.needsUpdate = true;

  group.add(
    aoDiscInst,
    bambooCulmInst, bambooTuftInst,
    streetInst, streetTrunkInst,
    parkInstA, parkInstB, parkTrunkInst
  );

  // Winter Snowfall Particle Field
  const snowCount = 900;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount * 2);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 360;
    snowPos[i * 3 + 1] = 2 + rand() * 72;
    snowPos[i * 3 + 2] = (rand() - 0.5) * 320;
    snowVel[i * 2] = 2.6 + rand() * 2.2;
    snowVel[i * 2 + 1] = rand() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: createSnowflakeTexture(), color: '#ffffff', size: 1.5, transparent: true, opacity: 0, depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  group.add(snowPoints);

  scene.add(group);

  const tmpCol = new THREE.Color();
  const cSp = new THREE.Color(), cSu = new THREE.Color(), cAu = new THREE.Color(), cWi = new THREE.Color();

  function sampleTreePalette(treeSet, seed, weights, out) {
    const [wSp, wSu, wAu, wWi] = weights;
    cSp.set(treeSet.spring[Math.floor(seed * treeSet.spring.length) % treeSet.spring.length]);
    cSu.set(treeSet.summer[Math.floor(seed * treeSet.summer.length) % treeSet.summer.length]);
    cAu.set(treeSet.autumn[Math.floor(seed * treeSet.autumn.length) % treeSet.autumn.length]);
    cWi.set(treeSet.winter[Math.floor(seed * treeSet.winter.length) % treeSet.winter.length]);
    out.setRGB(
      cSp.r * wSp + cSu.r * wSu + cAu.r * wAu + cWi.r * wWi,
      cSp.g * wSp + cSu.g * wSu + cAu.g * wAu + cWi.g * wWi,
      cSp.b * wSp + cSu.b * wSu + cAu.b * wAu + cWi.b * wWi
    );
  }

  function updateSeason(state) {
    trunkMat.color.copy(state.trunkColor);
    const [, , , wWi] = state.weights;
    const styleTrees = (STYLE_CONFIGS[state.toStyleKey] || STYLE_CONFIGS.storybook_fine).trees;
    const bambooSet = styleTrees.bamboo || styleTrees.deciduous;

    // Color Feathery Bamboo Groves (fresh pale-jade culms & feathery leaf sprays!)
    for (let i = 0; i < bambooClumps.length; i++) {
      const b = bambooClumps[i];
      sampleTreePalette(bambooSet, b.seed, state.weights, tmpCol);
      tmpCol.offsetHSL((b.seed - 0.5) * 0.015, 0.02, (b.seed - 0.5) * 0.04);
      bambooTuftInst.setColorAt(i, tmpCol);
    }
    if (bambooTuftInst.instanceColor) bambooTuftInst.instanceColor.needsUpdate = true;

    for (let i = 0; i < streetTrees.length; i++) {
      const t = streetTrees[i];
      const set = t.isAccent ? styleTrees.cherry : styleTrees.deciduous;
      sampleTreePalette(set, t.seed, state.weights, tmpCol);
      tmpCol.offsetHSL((t.seed - 0.5) * 0.012, 0, (t.seed - 0.5) * 0.035);
      streetInst.setColorAt(i, tmpCol);
    }
    if (streetInst.instanceColor) streetInst.instanceColor.needsUpdate = true;

    const colorParkList = (list, inst) => {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const treeSet = t.kind === 'accent' ? styleTrees.cherry : t.kind === 'evergreen' ? styleTrees.evergreen : styleTrees.deciduous;
        sampleTreePalette(treeSet, t.seed, state.weights, tmpCol);
        tmpCol.offsetHSL((t.seed - 0.5) * 0.014, (t.seed - 0.5) * 0.04, (t.seed - 0.5) * 0.045);
        inst.setColorAt(i, tmpCol);
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    };
    colorParkList(parkA, parkInstA);
    colorParkList(parkB, parkInstB);

    aoDiscMat.opacity = Math.max(0.20, 0.68 * (1 - wWi * 0.45) * (1 - state.nightFactor * 0.55));
  }

  return {
    group,
    treeCount: karstTrees.length,
    bambooCount: bambooClumps.length,
    streetTreeCount: streetTrees.length,
    updateSeason,
    updateParticles(dt, elapsed, winterW, target) {
      windUniforms.time.value = elapsed * 1.45;
      snowMat.opacity = winterW * 0.78;
      snowPoints.visible = winterW > 0.04;
      if (snowPoints.visible) {
        snowPoints.position.set(target.x, 0, target.z);
        const p = snowGeo.attributes.position.array;
        for (let i = 0; i < snowCount; i++) {
          p[i * 3 + 1] -= snowVel[i * 2] * dt;
          p[i * 3] += Math.sin(elapsed * 1.1 + snowVel[i * 2 + 1]) * dt * 1.4;
          if (p[i * 3 + 1] < 1.5) p[i * 3 + 1] = 74;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
