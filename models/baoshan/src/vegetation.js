import * as THREE from 'three';
import { getGroundHeight, getGroundSlope, SEA_WATER_Y, getMushroomRockNormDist, isNearLevelRoad } from './terrain.js';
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

function createJitteredCanopy(radius, detail, seed, sy = 0.88) {
  const rand = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const vMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    if (!vMap.has(k)) vMap.set(k, 0.84 + rand() * 0.30);
    const s = vMap.get(k);
    pos.setXYZ(i, x * s, y * s * sy, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

function createYunnanFoliageMat(windUniforms) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.94,
    metalness: 0.0,
    flatShading: true,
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
         float gust = 0.55 + 0.55 * sin(uWindTime * 0.82 + instW.x * 0.024 + instW.z * 0.019);
         float tipW = smoothstep(-0.85, 0.85, position.y);
         float sw = (sin(uWindTime * 1.85 + instW.x * 0.08 + instW.z * 0.06)
                  + cos(uWindTime * 3.1 + instW.x * 0.14 - instW.z * 0.11) * 0.25)
                  * uWindStrength * gust * tipW;
         transformed.x += sw;
         transformed.z += sw * 0.55;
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
           float dab = _fgn(vCanopyWPos.xz * 1.2 + vec2(vCanopyWPos.y * 0.85, 2.3));
           float stepCrown = smoothstep(-0.28, 0.26, vCanopyY + (dab - 0.5) * 0.42);
           vec3 gouacheShade = mix(vec3(0.78, 0.88, 0.88), vec3(1.06, 1.05, 0.96), stepCrown);
           diffuseColor.rgb *= gouacheShade;
         }`
      );
  };
  baseMat.customProgramCacheKey = () => 'baoshan-yunnan-foliage-v1';

  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.86, threshold: 0.28 });
}

function createPetalTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.5, 'rgba(242,249,255,0.55)');
  g.addColorStop(1, 'rgba(240,248,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Builds Yunnan Pine (Pinus yunnanensis), Naxi Courtyard Fruit Trees (Walnut/Peach/Pomegranate),
 * and Terrace Bund Hedgerows across the Jinsha River Canyon & Baoshan Terraces!
 */
export function buildVegetation(scene, gisData, spatialMask) {
  const rand = mulberry32(27471004);
  const group = new THREE.Group();
  group.name = 'BaoshanYunnanVegetation';
  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.18 } };
  const foliageMat = createYunnanFoliageMat(windUniforms);
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#786250', roughness: 0.92, metalness: 0.0, flatShading: true })
  );

  const treeSpots = [];
  const pineSpots = [];
  const shrubSpots = [];

  for (let tries = 0; tries < 24000 && treeSpots.length < 780; tries++) {
    const x = -280 + rand() * 520;
    const z = -260 + rand() * 520;
    if (getMushroomRockNormDist(x, z) < 1.22) continue;
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
    if (isNearLevelRoad(x, z, 1.5)) continue;

    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 1.5 || gy > 46.0) continue;
    const slope = getGroundSlope(x, z);
    if (slope > 0.44) continue;

    const r = rand();
    if (r < 0.45) {
      treeSpots.push({ x, y: gy, z, scale: 0.68 + rand() * 0.55, yaw: rand() * Math.PI * 2, shade: rand() });
    } else if (r < 0.72 && pineSpots.length < 480) {
      pineSpots.push({ x, y: gy, z, scale: 0.75 + rand() * 0.58, yaw: rand() * Math.PI * 2, shade: rand() });
    } else if (shrubSpots.length < 1100) {
      shrubSpots.push({ x, y: gy, z, scale: 0.50 + rand() * 0.55, yaw: rand() * Math.PI * 2, shade: rand() });
    }
  }

  // Add a few curated Naxi courtyard fruit/blossom trees along the alleys on the Mushroom Rock
  const courtyardTrees = [
    [-16.5, 9.2], [-6.5, 14.5], [3.5, 16.5], [-10.5, -14.0], [4.5, -12.0], [-14.0, -2.5], [7.5, 2.5],
  ];
  for (const [cx, cz] of courtyardTrees) {
    const gy = getGroundHeight(cx, cz);
    treeSpots.push({ x: cx, y: gy, z: cz, scale: 0.72, yaw: rand() * Math.PI * 2, shade: rand() });
  }

  const dummy = new THREE.Object3D();

  // Trunks
  const trunkGeo = new THREE.CylinderGeometry(0.06, 0.11, 1.40, 5);
  trunkGeo.translate(0, 0.70, 0);
  const totalTrunks = treeSpots.length + pineSpots.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, totalTrunks));
  let tIdx = 0;
  for (const sp of [...treeSpots, ...pineSpots]) {
    dummy.position.set(sp.x, sp.y - 0.10, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale, sp.scale, sp.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx++, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst);

  // Broadleaf Walnut/Peach/Pomegranate Canopies
  const crownGeo = createJitteredCanopy(0.92, 1, 711, 0.82);
  const treeInst = new THREE.InstancedMesh(crownGeo, foliageMat, Math.max(1, treeSpots.length));
  treeInst.castShadow = true;
  treeInst.receiveShadow = true;
  for (let i = 0; i < treeSpots.length; i++) {
    const sp = treeSpots[i];
    dummy.position.set(sp.x, sp.y + 1.22 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.08, sp.scale * 0.90, sp.scale * 1.05);
    dummy.updateMatrix();
    treeInst.setMatrixAt(i, dummy.matrix);
  }
  treeInst.instanceMatrix.needsUpdate = true;
  group.add(treeInst);

  // Yunnan Pines
  const coneGeo = new THREE.ConeGeometry(0.82, 2.45, 6);
  coneGeo.translate(0, 1.22, 0);
  const pineInst = new THREE.InstancedMesh(coneGeo, foliageMat, Math.max(1, pineSpots.length));
  pineInst.castShadow = true;
  pineInst.receiveShadow = true;
  for (let i = 0; i < pineSpots.length; i++) {
    const sp = pineSpots[i];
    dummy.position.set(sp.x, sp.y + 0.38 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 0.95, sp.scale * 1.08, sp.scale * 0.95);
    dummy.updateMatrix();
    pineInst.setMatrixAt(i, dummy.matrix);
  }
  pineInst.instanceMatrix.needsUpdate = true;
  group.add(pineInst);

  // Terrace Bund Shrubs
  const shrubGeo = createJitteredCanopy(0.66, 1, 813, 0.54);
  const shrubInst = new THREE.InstancedMesh(shrubGeo, foliageMat, Math.max(1, shrubSpots.length));
  shrubInst.castShadow = false;
  shrubInst.receiveShadow = true;
  for (let i = 0; i < shrubSpots.length; i++) {
    const sp = shrubSpots[i];
    dummy.position.set(sp.x, sp.y + 0.24 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.22, sp.scale * 0.65, sp.scale * 1.15);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  group.add(shrubInst);

  // Seasonal Particles
  const PARTICLE_COUNT = 440;
  const pPos = new Float32Array(PARTICLE_COUNT * 3);
  const pVel = new Float32Array(PARTICLE_COUNT * 3);
  const pPhase = new Float32Array(PARTICLE_COUNT);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    pPos[i * 3] = bnds.minX + rand() * (bnds.maxX - bnds.minX);
    pPos[i * 3 + 1] = 2 + rand() * 82;
    pPos[i * 3 + 2] = bnds.minZ + rand() * (bnds.maxZ - bnds.minZ);
    pVel[i * 3] = 1.4 + rand() * 2.0;
    pVel[i * 3 + 1] = -(1.4 + rand() * 2.2);
    pVel[i * 3 + 2] = (rand() - 0.5) * 1.5;
    pPhase[i] = rand() * Math.PI * 2;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: createPetalTexture(),
    color: '#ffffff',
    size: 1.45,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);

  scene.add(group);

  const tmpA = new THREE.Color(), tmpB = new THREE.Color(), tmpFinal = new THREE.Color();
  const sKeys = ['spring', 'summer', 'autumn', 'winter'];

  function updateInstancePalette(inst, spots, treeGroupKey, state) {
    const cfgA = STYLE_CONFIGS[state.fromStyleKey] || STYLE_CONFIGS.storybook_fine;
    const cfgB = STYLE_CONFIGS[state.toStyleKey] || STYLE_CONFIGS.storybook_fine;
    const st = state.styleT;
    const w = state.weights;

    for (let i = 0; i < spots.length; i++) {
      const idxSeed = Math.floor(spots[i].shade * 997);
      tmpA.setRGB(0, 0, 0);
      tmpB.setRGB(0, 0, 0);
      for (let s = 0; s < 4; s++) {
        if (w[s] < 0.001) continue;
        const palA = cfgA.trees[treeGroupKey][sKeys[s]];
        const palB = cfgB.trees[treeGroupKey][sKeys[s]];
        const cA = new THREE.Color(palA[idxSeed % palA.length]);
        const cB = new THREE.Color(palB[idxSeed % palB.length]);
        tmpA.r += cA.r * w[s]; tmpA.g += cA.g * w[s]; tmpA.b += cA.b * w[s];
        tmpB.r += cB.r * w[s]; tmpB.g += cB.g * w[s]; tmpB.b += cB.b * w[s];
      }
      tmpFinal.copy(tmpA).lerp(tmpB, st);
      inst.setColorAt(i, tmpFinal);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  function updateSeason(state) {
    trunkMat.color.copy(state.trunkColor);
    pMat.color.copy(state.particleColor);
    pMat.opacity = state.particleAlpha * (1 - state.nightFactor * 0.25);
    pMat.size = state.weights[3] > 0.35 ? 1.80 : 1.35;

    updateInstancePalette(treeInst, treeSpots, 'birch', state);
    updateInstancePalette(pineInst, pineSpots, 'evergreen', state);
    updateInstancePalette(shrubInst, shrubSpots, 'heather', state);
  }

  return {
    group,
    treeCount: treeSpots.length + pineSpots.length,
    shrubCount: shrubSpots.length,
    updateSeason,
    updateParticles(dt, elapsed, winterWeight) {
      windUniforms.time.value = elapsed;

      const speedMul = 0.55 + winterWeight * 0.95;
      const arr = pGeo.attributes.position.array;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        arr[i3] += (pVel[i3] + Math.sin(elapsed * 1.1 + pPhase[i]) * 0.9) * dt * speedMul;
        arr[i3 + 1] += pVel[i3 + 1] * dt * speedMul;
        arr[i3 + 2] += (pVel[i3 + 2] + Math.cos(elapsed * 0.9 + pPhase[i]) * 0.7) * dt * speedMul;

        if (arr[i3 + 1] < SEA_WATER_Y + 0.5) {
          arr[i3 + 1] = 78 + (i % 14);
          arr[i3] = bnds.minX + ((arr[i3] - bnds.minX + 1000) % (bnds.maxX - bnds.minX));
        }
        if (arr[i3] > bnds.maxX) arr[i3] = bnds.minX;
        if (arr[i3] < bnds.minX) arr[i3] = bnds.maxX;
        if (arr[i3 + 2] > bnds.maxZ) arr[i3 + 2] = bnds.minZ;
        if (arr[i3 + 2] < bnds.minZ) arr[i3 + 2] = bnds.maxZ;
      }
      pGeo.attributes.position.needsUpdate = true;
    },
  };
}
