import * as THREE from 'three';
import { getGroundHeight, LAKE_WATER_Y } from './terrain.js';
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
    if (!vMap.has(k)) vMap.set(k, 0.87 + rand() * 0.25);
    const s = vMap.get(k);
    pos.setXYZ(i, x * s, y * s * sy, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

function createWindFoliageMat(windUniforms) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.94, metalness: 0.0, flatShading: true,
  });
  // Chain vertical canopy AO + warm sunlit crown / cool shaded base BEFORE applySnowCoating!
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
         // Rolling lakeside wind gusts + lively visible canopy sway (readable from overview & close-up!)
         float gust = 0.55 + 0.55 * sin(uWindTime * 0.72 + instW.x * 0.022 + instW.z * 0.018);
         float tipW = smoothstep(-0.95, 0.85, position.y);
         float primary = sin(uWindTime * 1.65 + instW.x * 0.07 + instW.z * 0.055);
         float rustle  = cos(uWindTime * 2.85 + instW.x * 0.13 - instW.z * 0.11) * 0.28;
         float sw = (primary + rustle) * uWindStrength * gust * tipW;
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
           // World-locked warm healing gouache canopy brushwork (ZERO screen-space overlay!)
           float dab = _fgn(vCanopyWPos.xz * 1.15 + vec2(vCanopyWPos.y * 0.9, 2.3));
           float bristle = _fgn(vec2(vCanopyWPos.x * 2.8 + vCanopyWPos.z * 1.4, vCanopyWPos.y * 3.2));
           float tooth = (dab * 0.55 + bristle * 0.45 - 0.5) * 0.48;
           float stepCrown = smoothstep(-0.28, 0.24, vCanopyY + tooth);
           float hiCap = smoothstep(0.38, 0.86, vCanopyY + tooth * 0.72);
           vec3 gouacheShade = mix(vec3(0.76, 0.89, 0.86), vec3(1.06, 1.05, 0.94), stepCrown);
           gouacheShade = mix(gouacheShade, vec3(1.18, 1.15, 0.95), hiCap * 0.42);
           diffuseColor.rgb *= gouacheShade;
         }`
      );
  };
  baseMat.customProgramCacheKey = () => 'westlake-gouache-wind-foliage-v1';

  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.85, threshold: 0.28 });
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(54, 86, 74, 0.32)');
  g.addColorStop(0.48, 'rgba(58, 92, 78, 0.17)');
  g.addColorStop(0.82, 'rgba(64, 96, 82, 0.05)');
  g.addColorStop(1.0, 'rgba(64, 96, 82, 0.0)');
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
 * West Lake "三面云山" Dense Forested Hills + "间株杨柳间株桃" Causeway Bouquets + 曲院风荷 Summer Lotus Beds!
 * Enforces Golden Color Depth Law: Grass Lawn (deepest) > Hill/Park Woods (medium) > Street Trees (lightest).
 */
export function buildVegetation(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(10890505);
  const group = new THREE.Group();
  group.name = 'WestLakeVegetation';
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.24 } };
  const foliageMat = createWindFoliageMat(windUniforms);
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#6b5342', roughness: 0.93, metalness: 0.0, flatShading: true })
  );

  // Cohesive Spring Peach-Blossom / Autumn Maple Bouquet Zones (苏堤/白堤/孤山/花港/太子湾/柳浪闻莺/宝石山)
  const accentCenters = [
    [anchors.sudiMid.x, anchors.sudiMid.z, 46],
    [anchors.duanqiao.x, anchors.duanqiao.z, 34],
    [anchors.gushan.x, anchors.gushan.z, 38],
    [anchors.huagang.x, anchors.huagang.z, 42],
    [anchors.leifeng.x, anchors.leifeng.z, 38],
    [anchors.baochu.x, anchors.baochu.z, 38],
    [anchors.liulang.x, anchors.liulang.z, 38],
    [anchors.quyuan.x, anchors.quyuan.z, 36],
  ];
  const isAccentPatch = (x, z) => {
    const wob = Math.sin(x * 0.07) * 3.5 + Math.cos(z * 0.07) * 3.5;
    for (const [bx, bz, r] of accentCenters) {
      if (Math.hypot(x - bx, z - bz) < r + wob) return true;
    }
    return false;
  };

  const cell = 1.4;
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

  // Layer A: Crisp 20-Face Low-Poly Street & Causeway Trees (北山街/南山路梧桐 + 湖滨行道树!)
  const streetTrees = [];
  const roadsSorted = (gisData.roads || []).slice().sort((a, b) => Math.hypot(a.cx || 0, a.cz || 0) - Math.hypot(b.cx || 0, b.cz || 0));
  for (const r of roadsSorted) {
    if (streetTrees.length >= 16000) break;
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && streetTrees.length < 16000; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.8) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      const dist = Math.hypot((ax + bx) * 0.5, (az + bz) * 0.5);
      const sp = dist < 210 ? 1.85 : dist < 310 ? 2.5 : 3.4;
      const cnt = Math.max(1, Math.floor(len / sp));
      for (let k = 0; k < cnt && streetTrees.length < 16000; k++) {
        const t = (k + 0.5) / cnt;
        const bxP = ax + (bx - ax) * t, bzP = az + (bz - az) * t;
        for (const sgn of [-1, 1]) {
          const x = bxP + nx * 1.15 * sgn, z = bzP + nz * 1.15 * sgn;
          if (x < bnds.minX + 16 || x > bnds.maxX - 16 || z < bnds.minZ + 16 || z > bnds.maxZ - 16) continue;
          const f = spatialMask.getFlags(x, z);
          if ((f & (1 | 2 | 8 | 16)) !== 0) continue;
          if (!canPlace(x, z, dist < 210 ? 1.55 : 2.3)) continue;
          register(x, z);
          streetTrees.push({ x, z, y: getGroundHeight(x, z), scale: 0.85 + rand() * 0.38, rotY: rand() * Math.PI * 2, seed: rand() });
        }
      }
    }
  }

  // Layer B: Chunky Faceted Organic Forested Hills & Lakeside Groves (留白疏密有致 + 杜绝细碎塑料颗粒感!)
  const parkTrees = [];
  const targetPark = 19500;
  for (let tries = 0; tries < 135000 && parkTrees.length < targetPark; tries++) {
    const x = bnds.minX + 12 + rand() * (bnds.maxX - bnds.minX - 24);
    const z = bnds.minZ + 12 + rand() * (bnds.maxZ - bnds.minZ - 24);
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
    const h = getGroundHeight(x, z);
    const isHill = h > LAKE_WATER_Y + 2.2;
    // Organic glade clustering: leave natural sunlit open meadow clearings on flat lakeside parks!
    const clusterWave = Math.sin(x * 0.036 + z * 0.022) * Math.cos(z * 0.033 - x * 0.019);
    if (!isHill && clusterWave < -0.26 && rand() < 0.76) continue;
    const minD = isHill ? 2.05 : 2.30;
    if (!canPlace(x, z, minD)) continue;
    register(x, z);
    const inPatch = isAccentPatch(x, z);
    const kind = inPatch
      ? (rand() < 0.78 ? 'accent' : 'green')
      : isHill
        ? (rand() < 0.34 ? 'evergreen' : 'green')
        : (rand() < 0.14 ? 'evergreen' : 'green');
    parkTrees.push({
      x, z, y: h,
      scale: (isHill ? 1.05 : 0.92) + rand() * 0.82,
      rotY: rand() * Math.PI * 2,
      variant: rand() < 0.55 ? 0 : 1,
      kind,
      seed: rand(),
    });
  }

  // Chunky, clearly faceted low-poly crowns (readable paper/clay triangular planes!) + Ground Contact AO Discs!
  const dummy = new THREE.Object3D();
  const streetGeo = createJitteredCanopy(0.88, 0, 209, 1.08);
  const parkGeoA = createJitteredCanopy(1.16, 0, 301, 1.06); // Crisp 20-face sculptural low-poly crown!
  const parkGeoB = createJitteredCanopy(1.06, 1, 402, 1.12); // Varied faceted woodland crown!
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.14, 1.05, 5);
  trunkGeo.translate(0, 0.52, 0);

  const streetInst = new THREE.InstancedMesh(streetGeo, foliageMat, Math.max(1, streetTrees.length));
  streetInst.castShadow = true; streetInst.receiveShadow = true;
  const streetTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, streetTrees.length));
  for (let i = 0; i < streetTrees.length; i++) {
    const t = streetTrees[i];
    const s = t.scale * 1.14;
    dummy.position.set(t.x, t.y + 0.88 * s, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
    streetInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(t.x, t.y, t.z); dummy.updateMatrix();
    streetTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  streetInst.instanceMatrix.needsUpdate = true; streetTrunkInst.instanceMatrix.needsUpdate = true;

  const parkA = parkTrees.filter((t) => t.variant === 0);
  const parkB = parkTrees.filter((t) => t.variant === 1);
  const parkInstA = new THREE.InstancedMesh(parkGeoA, foliageMat, Math.max(1, parkA.length));
  parkInstA.castShadow = true; parkInstA.receiveShadow = true;
  const parkInstB = new THREE.InstancedMesh(parkGeoB, foliageMat, Math.max(1, parkB.length));
  parkInstB.castShadow = true; parkInstB.receiveShadow = true;
  const parkTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, parkTrees.length));

  for (let i = 0; i < parkA.length; i++) {
    const t = parkA[i];
    dummy.position.set(t.x, t.y + 0.96 * t.scale, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(t.scale); dummy.updateMatrix();
    parkInstA.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < parkB.length; i++) {
    const t = parkB[i];
    dummy.position.set(t.x, t.y + 0.98 * t.scale, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(t.scale); dummy.updateMatrix();
    parkInstB.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < parkTrees.length; i++) {
    const t = parkTrees[i];
    dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.setScalar(t.scale); dummy.updateMatrix();
    parkTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  parkInstA.instanceMatrix.needsUpdate = true; parkInstB.instanceMatrix.needsUpdate = true; parkTrunkInst.instanceMatrix.needsUpdate = true;

  // Ultra-lightweight Instanced Ground Contact Shadow AO Discs under every tree (mobile 60fps friendly!)
  const allTrees = [...streetTrees, ...parkTrees];
  const aoDiscGeo = new THREE.PlaneGeometry(2.6, 2.6);
  aoDiscGeo.rotateX(-Math.PI / 2);
  const aoDiscMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const aoDiscInst = new THREE.InstancedMesh(aoDiscGeo, aoDiscMat, Math.max(1, allTrees.length));
  aoDiscInst.renderOrder = 2;
  for (let i = 0; i < allTrees.length; i++) {
    const t = allTrees[i];
    const r = t.scale * 1.15;
    dummy.position.set(t.x, t.y + 0.09, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, 1, r);
    dummy.updateMatrix();
    aoDiscInst.setMatrixAt(i, dummy.matrix);
  }
  aoDiscInst.instanceMatrix.needsUpdate = true;

  group.add(aoDiscInst, streetInst, streetTrunkInst, parkInstA, parkInstB, parkTrunkInst);

  // Summer Lotus Beds around 曲院风荷, 北里湖, and 三潭印月 (夏·曲院风荷!)
  const lotusZones = [
    [anchors.quyuan.x + 12, anchors.quyuan.z + 6, 26],
    [anchors.gushan.x - 18, anchors.gushan.z - 12, 24],
    [anchors.santan.x, anchors.santan.z, 30],
    [anchors.duanqiao.x - 16, anchors.duanqiao.z - 14, 22],
  ];
  const lotusSpots = [];
  for (const [lx0, lz0, rad] of lotusZones) {
    for (let k = 0; k < 110 && lotusSpots.length < 420; k++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * rad;
      const lx = lx0 + Math.cos(a) * r, lz = lz0 + Math.sin(a) * r;
      if ((spatialMask.getFlags(lx, lz) & 8) !== 0) {
        lotusSpots.push({ x: lx, z: lz, hasFlower: rand() < 0.36, s: 0.65 + rand() * 0.55 });
      }
    }
  }
  let lotusPadInst = null, lotusFlowerInst = null;
  if (lotusSpots.length > 0) {
    const padGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.04, 8);
    const padMat = new THREE.MeshStandardMaterial({ color: '#4c8e58', roughness: 0.90, metalness: 0.0 });
    const flwGeo = new THREE.ConeGeometry(0.19, 0.26, 6); flwGeo.rotateX(Math.PI);
    const flwMat = new THREE.MeshStandardMaterial({ color: '#f59ab6', roughness: 0.88, metalness: 0.0 });
    lotusPadInst = new THREE.InstancedMesh(padGeo, padMat, lotusSpots.length);
    const flowers = lotusSpots.filter((l) => l.hasFlower);
    lotusFlowerInst = new THREE.InstancedMesh(flwGeo, flwMat, Math.max(1, flowers.length));
    for (let i = 0; i < lotusSpots.length; i++) {
      const l = lotusSpots[i];
      dummy.position.set(l.x, LAKE_WATER_Y + 0.04, l.z); dummy.rotation.set(0, rand() * 6, 0); dummy.scale.setScalar(l.s); dummy.updateMatrix();
      lotusPadInst.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < flowers.length; i++) {
      const l = flowers[i];
      dummy.position.set(l.x, LAKE_WATER_Y + 0.19, l.z); dummy.rotation.set(0, rand() * 6, 0); dummy.scale.setScalar(l.s); dummy.updateMatrix();
      lotusFlowerInst.setMatrixAt(i, dummy.matrix);
    }
    lotusPadInst.instanceMatrix.needsUpdate = true; lotusFlowerInst.instanceMatrix.needsUpdate = true;
    group.add(lotusPadInst, lotusFlowerInst);
  }

  // Winter Snowfall Particle Field (冬·断桥残雪!)
  const snowCount = 1000;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount * 2);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 420;
    snowPos[i * 3 + 1] = 2 + rand() * 65;
    snowPos[i * 3 + 2] = (rand() - 0.5) * 420;
    snowVel[i * 2] = 2.6 + rand() * 2.4;
    snowVel[i * 2 + 1] = rand() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: createSnowflakeTexture(), color: '#ffffff', size: 1.6, transparent: true, opacity: 0, depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  group.add(snowPoints);

  scene.add(group);

  const tmpCol = new THREE.Color();
  const cSp = new THREE.Color(), cSu = new THREE.Color(), cAu = new THREE.Color(), cWi = new THREE.Color();
  const cPlatanusGold = new THREE.Color('#deb04c'); // 北山街/南山路秋日法桐金黄!
  const cPlatanusAmber = new THREE.Color('#cc7f42');
  const cStreetSpring = new THREE.Color('#8ec466');
  const cStreetSummer = new THREE.Color('#7db85a');
  const cStreetWinter = new THREE.Color('#d7e0eb');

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
    const [wSp, wSu, wAu, wWi] = state.weights;
    const styleTrees = (STYLE_CONFIGS[state.toStyleKey] || STYLE_CONFIGS.painterly).trees;

    for (let i = 0; i < streetTrees.length; i++) {
      const t = streetTrees[i];
      const auPick = t.seed > 0.45 ? cPlatanusGold : cPlatanusAmber;
      tmpCol.setRGB(
        cStreetSpring.r * wSp + cStreetSummer.r * wSu + auPick.r * wAu + cStreetWinter.r * wWi,
        cStreetSpring.g * wSp + cStreetSummer.g * wSu + auPick.g * wAu + cStreetWinter.g * wWi,
        cStreetSpring.b * wSp + cStreetSummer.b * wSu + auPick.b * wAu + cStreetWinter.b * wWi
      );
      tmpCol.offsetHSL((t.seed - 0.5) * 0.012, 0, (t.seed - 0.5) * 0.03);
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

    if (lotusPadInst && lotusFlowerInst) {
      lotusPadInst.visible = wSu + wSp > 0.2;
      lotusFlowerInst.visible = wSu > 0.35;
    }
    // Gently soften tree contact shadows during snow/night!
    aoDiscMat.opacity = Math.max(0.22, 0.72 * (1 - wWi * 0.45) * (1 - state.nightFactor * 0.55));
  }

  return {
    group,
    treeCount: parkTrees.length,
    streetTreeCount: streetTrees.length,
    updateSeason,
    updateParticles(dt, elapsed, winterW, target) {
      // 1.5x brisker organic wind sway across all trees!
      windUniforms.time.value = elapsed * 1.5;
      snowMat.opacity = winterW * 0.8;
      snowPoints.visible = winterW > 0.04;
      if (snowPoints.visible) {
        snowPoints.position.set(target.x, 0, target.z);
        const p = snowGeo.attributes.position.array;
        for (let i = 0; i < snowCount; i++) {
          p[i * 3 + 1] -= snowVel[i * 2] * dt;
          p[i * 3] += Math.sin(elapsed * 1.1 + snowVel[i * 2 + 1]) * dt * 1.4;
          if (p[i * 3 + 1] < 1.5) p[i * 3 + 1] = 66;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
