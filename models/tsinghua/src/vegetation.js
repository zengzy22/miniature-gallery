import * as THREE from 'three';
import { getGroundHeight } from './terrain.js';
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
  const mat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.90, metalness: 0.0, flatShading: true }),
    { pattern: 'foliage', coverage: 0.85, threshold: 0.28 }
  );
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    prevCompile(shader);
    shader.uniforms.uWindTime = windUniforms.time;
    shader.uniforms.uWindStrength = windUniforms.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec3 instW = vec3(0.0);
         #ifdef USE_INSTANCING
           instW = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float tipW = smoothstep(-0.7, 0.9, position.y);
         float sw = sin(uWindTime * 1.65 + instW.x * 0.085 + instW.z * 0.065) * uWindStrength * tipW;
         transformed.x += sw;
         transformed.z += sw * 0.58;`
      );
  };
  mat.customProgramCacheKey = () => 'tsinghua-wind-foliage-v1';
  return mat;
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
 * Builds Tsinghua University's Iconic 2-Layer Campus Vegetation (5 Draw Calls!)
 * Strictly enforces the Golden Color Depth Law:
 *   Grass Lawn (deepest) > Campus Park Woods (medium) > 20-Face Street Trees (lightest)
 * Features Spring Begonia/Cherry Bouquets around Shuimu Tsinghua & Grand Lawn +
 * Golden Autumn Ginkgo Avenues (清华银杏大道) + Summer Pink Lotus Blossoms on Lotus Ponds!
 */
export function buildVegetation(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(19110429);
  const group = new THREE.Group();
  group.name = 'TsinghuaVegetation';
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.055 } };
  const foliageMat = createWindFoliageMat(windUniforms);
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#6b5342', roughness: 0.93, metalness: 0.0, flatShading: true })
  );

  // Spatial Blossom / Autumn Ginkgo Bouquet Centers around 水木清华, 荷塘月色, 二校门, 大礼堂, 主楼!
  const accentCenters = [
    [anchors.shuimu.x, anchors.shuimu.z, 26],
    [anchors.jinchun.x, anchors.jinchun.z, 28],
    [anchors.oldGate.x, anchors.oldGate.z, 22],
    [anchors.auditorium.x, anchors.auditorium.z + 18, 20],
    [anchors.mainBldg.x - 16, anchors.mainBldg.z, 24],
    [anchors.oldGate.x + 28, anchors.oldGate.z + 22, 24],
  ];
  const isAccentPatch = (x, z) => {
    const wob = Math.sin(x * 0.09) * 2.3 + Math.cos(z * 0.09) * 2.3;
    for (const [bx, bz, r] of accentCenters) {
      if (Math.hypot(x - bx, z - bz) < r + wob) return true;
    }
    return false;
  };

  // Spatial collision hash
  const cell = 1.1;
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

  // Layer A: Crisp 20-Face Low-Poly Street Trees (行道树 — 清华银杏大道!)
  const streetTrees = [];
  const roadsSorted = (gisData.roads || []).slice().sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz));
  for (const r of roadsSorted) {
    if (streetTrees.length >= 13500) break;
    const ring = r.outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1 && streetTrees.length < 13500; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.5) continue;
      const nx = (bz - az) / len, nz = -(bx - ax) / len;
      const dist = Math.hypot((ax + bx) * 0.5, (az + bz) * 0.5);
      const sp = dist < 130 ? 1.55 : dist < 210 ? 2.15 : 2.85;
      const cnt = Math.max(1, Math.floor(len / sp));
      for (let k = 0; k < cnt && streetTrees.length < 13500; k++) {
        const t = (k + 0.5) / cnt;
        const bxP = ax + (bx - ax) * t, bzP = az + (bz - az) * t;
        for (const sgn of [-1, 1]) {
          const x = bxP + nx * 1.05 * sgn, z = bzP + nz * 1.05 * sgn;
          if (x < bnds.minX + 12 || x > bnds.maxX - 12 || z < bnds.minZ + 12 || z > bnds.maxZ - 12) continue;
          const f = spatialMask.getFlags(x, z);
          if ((f & (1 | 2 | 8 | 16)) !== 0) continue;
          if ((spatialMask.getFlags(x + 0.5, z) & 1) !== 0 || (spatialMask.getFlags(x - 0.5, z) & 1) !== 0) continue;
          if (!canPlace(x, z, dist < 130 ? 1.3 : 1.9)) continue;
          register(x, z);
          streetTrees.push({
            x, z, y: getGroundHeight(x, z),
            scale: 0.78 + rand() * 0.34,
            rotY: rand() * Math.PI * 2,
            isGinkgo: true, // Tsinghua boulevards turn iconic golden ginkgo in Autumn!
            seed: rand(),
          });
        }
      }
    }
  }

  // Layer B: Dense Lush Campus Park Groves & Waterside Willows (公园组团林)
  const parkTrees = [];
  const targetPark = 19500;
  for (let tries = 0; tries < 95000 && parkTrees.length < targetPark; tries++) {
    const x = bnds.minX + 10 + rand() * (bnds.maxX - bnds.minX - 20);
    const z = bnds.minZ + 10 + rand() * (bnds.maxZ - bnds.minZ - 20);
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
    const dist = Math.hypot(x, z);
    const minD = dist < 135 ? 1.12 : 1.65;
    if (!canPlace(x, z, minD)) continue;
    register(x, z);
    const inPatch = isAccentPatch(x, z);
    const kind = inPatch ? (rand() < 0.88 ? 'accent' : 'green') : (rand() < 0.02 ? 'accent' : rand() < 0.16 ? 'evergreen' : 'green');
    parkTrees.push({
      x, z, y: getGroundHeight(x, z),
      scale: 0.68 + rand() * 0.54,
      rotY: rand() * Math.PI * 2,
      variant: rand() < 0.5 ? 0 : 1,
      kind,
      seed: rand(),
    });
  }

  // Build 5 InstancedMeshes!
  const dummy = new THREE.Object3D();
  const streetGeo = new THREE.IcosahedronGeometry(0.71, 0);
  streetGeo.scale(1.0, 1.08, 1.0);
  const parkGeoA = createJitteredCanopy(0.86, 1, 101, 1.06);
  const parkGeoB = createJitteredCanopy(0.78, 1, 202, 1.12);
  const trunkGeo = new THREE.CylinderGeometry(0.06, 0.10, 0.85, 5);
  trunkGeo.translate(0, 0.42, 0);

  const streetInst = new THREE.InstancedMesh(streetGeo, foliageMat, Math.max(1, streetTrees.length));
  streetInst.castShadow = true; streetInst.receiveShadow = true;
  const streetTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, streetTrees.length));

  for (let i = 0; i < streetTrees.length; i++) {
    const t = streetTrees[i];
    dummy.position.set(t.x, t.y + 0.72 * t.scale, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    streetInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(t.x, t.y, t.z);
    dummy.updateMatrix();
    streetTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  streetInst.instanceMatrix.needsUpdate = true;
  streetTrunkInst.instanceMatrix.needsUpdate = true;

  const parkA = parkTrees.filter((t) => t.variant === 0);
  const parkB = parkTrees.filter((t) => t.variant === 1);
  const parkInstA = new THREE.InstancedMesh(parkGeoA, foliageMat, Math.max(1, parkA.length));
  parkInstA.castShadow = true; parkInstA.receiveShadow = true;
  const parkInstB = new THREE.InstancedMesh(parkGeoB, foliageMat, Math.max(1, parkB.length));
  parkInstB.castShadow = true; parkInstB.receiveShadow = true;
  const parkTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, parkTrees.length));

  for (let i = 0; i < parkA.length; i++) {
    const t = parkA[i];
    dummy.position.set(t.x, t.y + 0.76 * t.scale, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    parkInstA.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < parkB.length; i++) {
    const t = parkB[i];
    dummy.position.set(t.x, t.y + 0.78 * t.scale, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    parkInstB.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < parkTrees.length; i++) {
    const t = parkTrees[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    parkTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  parkInstA.instanceMatrix.needsUpdate = true;
  parkInstB.instanceMatrix.needsUpdate = true;
  parkTrunkInst.instanceMatrix.needsUpdate = true;

  group.add(streetInst, streetTrunkInst, parkInstA, parkInstB, parkTrunkInst);

  // Subtle Floating Summer Lotus Pads & Pink Blossoms on Shuimu & Jinchun Lotus Ponds (荷塘月色!)
  const lotusSpots = [];
  for (const wt of gisData.waters || []) {
    if (!wt.outer || wt.outer.length < 4) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of wt.outer) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    for (let k = 0; k < 28 && lotusSpots.length < 220; k++) {
      const lx = x0 + rand() * (x1 - x0);
      const lz = z0 + rand() * (z1 - z0);
      if ((spatialMask.getFlags(lx, lz) & 8) !== 0) {
        lotusSpots.push({ x: lx, z: lz, y: getGroundHeight(lx, lz) + 0.14, hasFlower: rand() < 0.38, s: 0.55 + rand() * 0.45 });
      }
    }
  }
  let lotusPadInst = null, lotusFlowerInst = null;
  if (lotusSpots.length > 0) {
    const padGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.04, 8);
    const padMat = new THREE.MeshStandardMaterial({ color: '#4d8f58', roughness: 0.90, metalness: 0.0 });
    const flwGeo = new THREE.ConeGeometry(0.16, 0.22, 6);
    flwGeo.rotateX(Math.PI);
    const flwMat = new THREE.MeshStandardMaterial({ color: '#f59eb8', roughness: 0.88, metalness: 0.0 });
    lotusPadInst = new THREE.InstancedMesh(padGeo, padMat, lotusSpots.length);
    const flowers = lotusSpots.filter((l) => l.hasFlower);
    lotusFlowerInst = new THREE.InstancedMesh(flwGeo, flwMat, Math.max(1, flowers.length));
    for (let i = 0; i < lotusSpots.length; i++) {
      const l = lotusSpots[i];
      dummy.position.set(l.x, l.y, l.z); dummy.rotation.set(0, rand() * 6, 0); dummy.scale.setScalar(l.s); dummy.updateMatrix();
      lotusPadInst.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < flowers.length; i++) {
      const l = flowers[i];
      dummy.position.set(l.x, l.y + 0.14, l.z); dummy.rotation.set(0, rand() * 6, 0); dummy.scale.setScalar(l.s); dummy.updateMatrix();
      lotusFlowerInst.setMatrixAt(i, dummy.matrix);
    }
    lotusPadInst.instanceMatrix.needsUpdate = true;
    lotusFlowerInst.instanceMatrix.needsUpdate = true;
    group.add(lotusPadInst, lotusFlowerInst);
  }

  // Winter Snowfall Particle Field
  const snowCount = 900;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount * 2);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 320;
    snowPos[i * 3 + 1] = 2 + rand() * 52;
    snowPos[i * 3 + 2] = (rand() - 0.5) * 320;
    snowVel[i * 2] = 2.6 + rand() * 2.4;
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
  const cGinkgo = new THREE.Color('#f0c23c');
  const cGinkgoWarm = new THREE.Color('#e69d2c');
  const cStreetSpring = new THREE.Color('#97cf73');
  const cStreetSummer = new THREE.Color('#8bc96b');
  const cStreetWinter = new THREE.Color('#dce5f0');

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

    // Golden Color Depth Law: Grass Lawn (deepest) > Park Trees (medium) > Street Trees (lightest)!
    for (let i = 0; i < streetTrees.length; i++) {
      const t = streetTrees[i];
      const ginkgoPick = t.seed > 0.5 ? cGinkgo : cGinkgoWarm;
      tmpCol.setRGB(
        cStreetSpring.r * wSp + cStreetSummer.r * wSu + ginkgoPick.r * wAu + cStreetWinter.r * wWi,
        cStreetSpring.g * wSp + cStreetSummer.g * wSu + ginkgoPick.g * wAu + cStreetWinter.g * wWi,
        cStreetSpring.b * wSp + cStreetSummer.b * wSu + ginkgoPick.b * wAu + cStreetWinter.b * wWi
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

    // Show pink lotus blossoms in Summer & late Spring, hide in Winter!
    if (lotusPadInst && lotusFlowerInst) {
      lotusPadInst.visible = wSu + wSp > 0.2;
      lotusFlowerInst.visible = wSu > 0.35;
    }
  }

  return {
    group,
    treeCount: parkTrees.length,
    streetTreeCount: streetTrees.length,
    updateSeason,
    updateParticles(dt, elapsed, winterW, target) {
      windUniforms.time.value = elapsed;
      snowMat.opacity = winterW * 0.78;
      snowPoints.visible = winterW > 0.04;
      if (snowPoints.visible) {
        snowPoints.position.set(target.x, 0, target.z);
        const p = snowGeo.attributes.position.array;
        for (let i = 0; i < snowCount; i++) {
          p[i * 3 + 1] -= snowVel[i * 2] * dt;
          p[i * 3] += Math.sin(elapsed * 1.1 + snowVel[i * 2 + 1]) * dt * 1.4;
          if (p[i * 3 + 1] < 0.5) p[i * 3 + 1] = 54;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
