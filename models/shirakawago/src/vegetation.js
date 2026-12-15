import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, getGroundSlope, isNearLevelRoad, isNearWaterOrStream } from './terrain.js';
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

function createJitteredCanopy(radius, detail, seed, sy = 1.05) {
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

/**
 * Sculptural 3-tiered Japanese Cedar (Sugi / 杉) low-poly evergreen crown!
 * Crisp faceted silhouettes that catch fairytale winter snow beautifully.
 */
function createJapaneseCedarCrown() {
  const parts = [];
  const tiers = [
    { r: 1.05, h: 1.35, y: 0.45 },
    { r: 0.82, h: 1.30, y: 1.28 },
    { r: 0.52, h: 1.15, y: 2.08 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const cone = new THREE.ConeGeometry(t.r, t.h, 6, 1).toNonIndexed();
    cone.rotateY(i * 0.52);
    cone.translate(0, t.y, 0);
    for (const k of Object.keys(cone.attributes)) {
      if (k !== 'position' && k !== 'normal') cone.deleteAttribute(k);
    }
    parts.push(cone);
  }
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createWindFoliageMat(windUniforms, cacheKey) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.94, metalness: 0.0, flatShading: true,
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
         float gust = 0.55 + 0.55 * sin(uWindTime * 0.68 + instW.x * 0.025 + instW.z * 0.020);
         float tipW = smoothstep(-0.6, 1.4, position.y);
         float primary = sin(uWindTime * 1.55 + instW.x * 0.075 + instW.z * 0.06);
         float rustle  = cos(uWindTime * 2.70 + instW.x * 0.14 - instW.z * 0.12) * 0.25;
         float sw = (primary + rustle) * uWindStrength * gust * tipW;
         transformed.x += sw;
         transformed.z += sw * 0.6;
         transformed.y -= abs(sw) * 0.12;`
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
           float stepCrown = smoothstep(-0.25, 0.45, vCanopyY + tooth);
           float hiCap = smoothstep(0.55, 1.45, vCanopyY + tooth * 0.7);
           vec3 gouacheShade = mix(vec3(0.76, 0.88, 0.86), vec3(1.06, 1.05, 0.94), stepCrown);
           gouacheShade = mix(gouacheShade, vec3(1.16, 1.14, 0.96), hiCap * 0.38);
           diffuseColor.rgb *= gouacheShade;
         }`
      );
  };
  baseMat.customProgramCacheKey = () => cacheKey;
  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.90, threshold: 0.22 });
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(48, 78, 68, 0.32)');
  g.addColorStop(0.50, 'rgba(54, 86, 74, 0.16)');
  g.addColorStop(0.84, 'rgba(60, 92, 80, 0.04)');
  g.addColorStop(1.0, 'rgba(60, 92, 80, 0.0)');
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
  g.addColorStop(0, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.5, 'rgba(244,250,255,0.58)');
  g.addColorStop(1, 'rgba(240,248,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Shirakawa-go Mountain Valley Forest:
 * - Dense Japanese Cedar (sugi) & Mountain Beech forests blanketing surrounding alpine hills
 * - Sacred cedar grove around Shirakawa Hachiman Shrine
 * - Famous weeping cherry tree (おおたザクラ) + village spring sakura & crimson autumn maples
 * - Keeps valley rice paddies open & legible!
 */
export function buildVegetation(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(19950923);
  const group = new THREE.Group();
  group.name = 'ShirakawagoVegetation';
  const bnds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.22 } };
  const foliageMat = createWindFoliageMat(windUniforms, 'shirakawago-wind-foliage-v1');
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#654b38', roughness: 0.93, metalness: 0.0, flatShading: true })
  );

  // Cohesive Spring Cherry / Autumn Crimson Maple focal zones across Ogimachi
  const accentCenters = [
    [anchors.otaSakura.x, anchors.otaSakura.z, 15],
    [anchors.wada.x, anchors.wada.z, 22],
    [anchors.myozenjiHall.x, anchors.myozenjiHall.z, 18],
    [anchors.deaiEast.x, anchors.deaiEast.z, 18],
    [anchors.deaiWest.x, anchors.deaiWest.z, 18],
    [anchors.shiroyama.x, anchors.shiroyama.z, 24],
    [anchors.kanda.x, anchors.kanda.z, 16],
  ];
  const isAccentPatch = (x, z) => {
    const wob = Math.sin(x * 0.08) * 2.8 + Math.cos(z * 0.08) * 2.8;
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
        for (const [px, pz] of list) {
          if ((px - x) * (px - x) + (pz - z) * (pz - z) < minD * minD) return false;
        }
      }
    }
    return true;
  };
  const register = (x, z) => {
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push([x, z]);
  };

  const cedarTrees = [];
  const beechTrees = [];
  const cherryTrees = [];

  // 1. Hero Weeping Cherry Tree (岐阜県天然記念物 おおたザクラ) at (-1.66, 19.07) + companion blossoms
  const ota = anchors.otaSakura;
  const otaH = getGroundHeight(ota.x, ota.z);
  register(ota.x, ota.z);
  cherryTrees.push({ x: ota.x, z: ota.z, y: otaH, scale: 1.65, rotY: 0.4, seed: 0.25, kind: 'accent' });
  for (const [ox, oz, sc] of [[-1.3, 0.9, 1.1], [1.2, -0.8, 1.05], [0.5, 1.3, 0.95]]) {
    const tx = ota.x + ox, tz = ota.z + oz;
    if ((spatialMask.getFlags(tx, tz) & (1 | 2 | 8)) === 0) {
      register(tx, tz);
      cherryTrees.push({ x: tx, z: tz, y: getGroundHeight(tx, tz), scale: sc, rotY: rand() * 6, seed: rand(), kind: 'accent' });
    }
  }

  // 2. Sacred Tall Japanese Cedar Grove surrounding Shirakawa Hachiman Shrine (-2.8, 52.9)
  for (let k = 0; k < 42; k++) {
    const a = rand() * Math.PI * 2;
    const r = 4.6 + rand() * 11.5;
    const x = anchors.hachiman.x + Math.cos(a) * r;
    const z = anchors.hachiman.z + Math.sin(a) * r;
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(x, z, 1.55)) continue;
    if (!canPlace(x, z, 2.2)) continue;
    register(x, z);
    cedarTrees.push({ x, z, y: getGroundHeight(x, z), scale: 1.15 + rand() * 0.55, rotY: rand() * 6.28, seed: rand(), kind: 'evergreen' });
  }

  // 3. Village Road & Riverbank Accent Trees (Sakura & Japanese Maples along Sho River & village lanes)
  const streetTrees = [];
  for (const r of gisData.roads || []) {
    if (streetTrees.length >= 1600) break;
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && streetTrees.length < 1600; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 2.2) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      const cnt = Math.max(1, Math.floor(len / 5.2));
      for (let k = 0; k < cnt && streetTrees.length < 1600; k++) {
        const t = (k + 0.5) / cnt;
        const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        for (const sgn of [-1, 1]) {
          const x = px + nx * 1.45 * sgn, z = pz + nz * 1.45 * sgn;
          if (x < bnds.minX + 12 || x > bnds.maxX - 12 || z < bnds.minZ + 12 || z > bnds.maxZ - 12) continue;
          const f = spatialMask.getFlags(x, z);
          if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(x, z, 1.55) || isNearWaterOrStream(x, z, 3.2)) continue;
          // Leave open rice-paddy vistas in the flat village floor!
          const h = getGroundHeight(x, z);
          const slope = getGroundSlope(x, z);
          if (h < 9.5 && slope < 0.13 && Math.abs(x - 18) < 42 && Math.abs(z - 10) < 65 && rand() < 0.62) continue;
          if (!canPlace(x, z, 2.8)) continue;
          register(x, z);
          const inAcc = isAccentPatch(x, z);
          streetTrees.push({
            x, z, y: h,
            scale: 0.72 + rand() * 0.36,
            rotY: rand() * Math.PI * 2,
            seed: rand(),
            kind: inAcc ? 'accent' : rand() < 0.30 ? 'accent' : 'green',
          });
        }
      }
    }
  }

  // 4. Dense Mountain Valley Cedar (Sugi) & Mountain Beech Forests blanketing all surrounding hills!
  const targetForest = 16500;
  for (let tries = 0; tries < 165000 && cedarTrees.length + beechTrees.length + cherryTrees.length < targetForest; tries++) {
    const x = bnds.minX + 8 + rand() * (bnds.maxX - bnds.minX - 16);
    const z = bnds.minZ + 8 + rand() * (bnds.maxZ - bnds.minZ - 16);
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(x, z, 1.55) || isNearWaterOrStream(x, z, 3.6)) continue;

    const h = getGroundHeight(x, z);
    const nearBank = isNearWaterOrStream(x, z, 7.2);
    const slope = nearBank ? 0.04 : getGroundSlope(x, z);
    const inValleyFloor = x > -64 && x < 64 && z > -125 && z < 112 && h < 9.8 && slope < 0.145;
    // Keep terraced rice paddies & riverbanks open & sunlit; scatter only a few garden groves inside the valley!
    if (inValleyFloor && rand() < 0.92) continue;

    const isHill = !nearBank && (h >= 10.5 || slope >= 0.15);
    const minD = isHill ? 2.55 : 3.2;
    if (!canPlace(x, z, minD)) continue;
    register(x, z);

    const inAcc = isAccentPatch(x, z);
    const treeObj = {
      x, z, y: h,
      scale: (isHill ? 1.05 : 0.85) + rand() * 0.72,
      rotY: rand() * Math.PI * 2,
      seed: rand(),
      kind: 'green',
    };

    if (inAcc && rand() < 0.64) {
      treeObj.kind = 'accent';
      cherryTrees.push(treeObj);
    } else if (isHill && rand() < 0.56) {
      // Rich Japanese cedar (sugi) pine blanket on alpine slopes!
      treeObj.kind = 'evergreen';
      cedarTrees.push(treeObj);
    } else if (!isHill && rand() < 0.25) {
      treeObj.kind = 'evergreen';
      cedarTrees.push(treeObj);
    } else {
      treeObj.kind = 'green';
      beechTrees.push(treeObj);
    }
  }

  // Merge cherry/accent + street deciduous trees cleanly
  const allDeciduous = [...beechTrees, ...cherryTrees, ...streetTrees];
  const allTrees = [...cedarTrees, ...allDeciduous];

  const dummy = new THREE.Object3D();
  const cedarGeo = createJapaneseCedarCrown();
  const beechGeo = createJitteredCanopy(1.12, 0, 711, 1.08);
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.14, 1.05, 5);
  trunkGeo.translate(0, 0.52, 0);

  const cedarInst = new THREE.InstancedMesh(cedarGeo, foliageMat, Math.max(1, cedarTrees.length));
  cedarInst.castShadow = true; cedarInst.receiveShadow = true;
  const beechInst = new THREE.InstancedMesh(beechGeo, foliageMat, Math.max(1, allDeciduous.length));
  beechInst.castShadow = true; beechInst.receiveShadow = true;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, allTrees.length));

  for (let i = 0; i < cedarTrees.length; i++) {
    const t = cedarTrees[i];
    dummy.position.set(t.x, t.y + 0.36 * t.scale, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.scale, t.scale * 1.15, t.scale);
    dummy.updateMatrix();
    cedarInst.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < allDeciduous.length; i++) {
    const t = allDeciduous[i];
    dummy.position.set(t.x, t.y + 0.94 * t.scale, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    beechInst.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < allTrees.length; i++) {
    const t = allTrees[i];
    dummy.position.set(t.x, t.y - 0.12, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
  }
  cedarInst.instanceMatrix.needsUpdate = true;
  beechInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;

  // Instanced Ground Contact Shadow AO Discs under every tree
  const aoDiscGeo = new THREE.PlaneGeometry(2.5, 2.5);
  aoDiscGeo.rotateX(-Math.PI / 2);
  const aoDiscMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.70,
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
    const r = t.scale * 1.12;
    dummy.position.set(t.x, t.y + 0.08, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, 1, r);
    dummy.updateMatrix();
    aoDiscInst.setMatrixAt(i, dummy.matrix);
  }
  aoDiscInst.instanceMatrix.needsUpdate = true;

  group.add(aoDiscInst, cedarInst, beechInst, trunkInst);

  // Heavy Fairytale Winter Snowfall + Spring Sakura Petal Drift Particle Field!
  const particleCount = 1100;
  const snowPos = new Float32Array(particleCount * 3);
  const snowVel = new Float32Array(particleCount * 2);
  for (let i = 0; i < particleCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 280;
    snowPos[i * 3 + 1] = 2 + rand() * 72;
    snowPos[i * 3 + 2] = (rand() - 0.5) * 260;
    snowVel[i * 2] = 2.4 + rand() * 2.5;
    snowVel[i * 2 + 1] = rand() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: createSnowflakeTexture(), color: '#ffffff', size: 1.55, transparent: true, opacity: 0, depthWrite: false,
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
    const styleTrees = (STYLE_CONFIGS[state.toStyleKey] || STYLE_CONFIGS.storybook_fine).trees;

    for (let i = 0; i < cedarTrees.length; i++) {
      const t = cedarTrees[i];
      sampleTreePalette(styleTrees.evergreen, t.seed, state.weights, tmpCol);
      tmpCol.offsetHSL((t.seed - 0.5) * 0.012, (t.seed - 0.5) * 0.04, (t.seed - 0.5) * 0.045);
      cedarInst.setColorAt(i, tmpCol);
    }
    if (cedarInst.instanceColor) cedarInst.instanceColor.needsUpdate = true;

    for (let i = 0; i < allDeciduous.length; i++) {
      const t = allDeciduous[i];
      const treeSet = t.kind === 'accent' ? styleTrees.cherry : styleTrees.deciduous;
      sampleTreePalette(treeSet, t.seed, state.weights, tmpCol);
      tmpCol.offsetHSL((t.seed - 0.5) * 0.015, (t.seed - 0.5) * 0.04, (t.seed - 0.5) * 0.045);
      beechInst.setColorAt(i, tmpCol);
    }
    if (beechInst.instanceColor) beechInst.instanceColor.needsUpdate = true;

    snowMat.color.copy(state.particleColor);
    aoDiscMat.opacity = Math.max(0.20, 0.70 * (1 - state.weights[3] * 0.48) * (1 - state.nightFactor * 0.55));
  }

  return {
    group,
    treeCount: cedarTrees.length + beechTrees.length + cherryTrees.length,
    streetTreeCount: streetTrees.length,
    updateSeason,
    updateParticles(dt, elapsed, state, target) {
      windUniforms.time.value = elapsed * 1.45;
      const winterW = state.weights[3];
      const springW = state.weights[0];
      const autumnW = state.weights[2];
      const activeAlpha = Math.max(winterW * 0.88, springW * 0.36, autumnW * 0.38);
      snowMat.opacity = activeAlpha;
      snowMat.size = winterW > 0.3 ? 1.65 : 1.15;
      snowPoints.visible = activeAlpha > 0.04;
      if (snowPoints.visible) {
        snowPoints.position.set(target.x, 0, target.z);
        const p = snowGeo.attributes.position.array;
        const fallScale = winterW > 0.3 ? 1.0 : 0.52;
        for (let i = 0; i < particleCount; i++) {
          p[i * 3 + 1] -= snowVel[i * 2] * fallScale * dt;
          p[i * 3] += Math.sin(elapsed * 1.15 + snowVel[i * 2 + 1]) * dt * 1.5;
          if (p[i * 3 + 1] < 2.0) p[i * 3 + 1] = 74;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
