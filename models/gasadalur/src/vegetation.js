import * as THREE from 'three';
import { getGroundHeight, getGroundSlope, SEA_WATER_Y, isNearLevelRoad } from './terrain.js';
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

function createFaroeseTussockMat(windUniforms) {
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
         float gust = 0.55 + 0.55 * sin(uWindTime * 0.92 + instW.x * 0.024 + instW.z * 0.019);
         float tipW = smoothstep(-0.85, 0.85, position.y);
         float sw = (sin(uWindTime * 1.95 + instW.x * 0.08 + instW.z * 0.06)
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
  baseMat.customProgramCacheKey = () => 'gasadalur-tussock-foliage-v1';

  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.88, threshold: 0.24 });
}

function createMistDropTexture() {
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
 * Builds Low-Hugging Faroese Sea-Cliff & Valley Mist Ribbons (Mjørki)
 * drifting along the basalt cliffs, Múlafossur spray zone, and Árnafjall saddle!
 */
function buildFaroeseValleyMist(parentGroup) {
  const mistGroup = new THREE.Group();
  mistGroup.name = 'GasadalurValleyMist';

  const mistUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };

  function createMistBandGeo(ctrlPts, height = 10, segsU = 54, segsV = 8) {
    const curve = new THREE.CatmullRomCurve3(ctrlPts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const p = curve.getPoint(u);
      for (let iv = 0; iv <= segsV; iv++) {
        const v = iv / segsV;
        positions.push(p.x, p.y + v * height, p.z);
        uvs.push(u, v);
      }
    }
    const stride = segsV + 1;
    for (let iu = 0; iu < segsU; iu++) {
      for (let iv = 0; iv < segsV; iv++) {
        const a = iu * stride + iv;
        const b = (iu + 1) * stride + iv;
        const c = (iu + 1) * stride + (iv + 1);
        const d = iu * stride + (iv + 1);
        indices.push(a, b, c, a, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  const makeMistMat = (phase, speed, opacityScale) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: mistUniforms.uTime,
        uNight: mistUniforms.uNight,
        uPhase: { value: phase },
        uSpeed: { value: speed },
        uOpacityScale: { value: opacityScale },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPhase;
        uniform float uSpeed;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float t = uTime * uSpeed + uPhase;
          p.x += sin(uv.x * 6.0 + t * 0.65) * 3.5;
          p.z += cos(uv.x * 8.0 - t * 0.48) * 2.8;
          p.y += sin(uv.x * 5.0 + t * 0.4) * 1.2;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNight;
        uniform float uPhase;
        uniform float uSpeed;
        uniform float uOpacityScale;
        varying vec2 vUv;
        float _mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float _mn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(_mh(i), _mh(i + vec2(1.0, 0.0)), f.x),
                     mix(_mh(i + vec2(0.0, 1.0)), _mh(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float t = uTime * uSpeed + uPhase;
          float edgeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          float edgeY = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
          float wisp = _mn(vec2(vUv.x * 8.0 - t * 0.35, vUv.y * 2.5 + t * 0.15));
          float alpha = edgeX * edgeY * smoothstep(0.22, 0.85, wisp) * uOpacityScale;
          vec3 col = mix(vec3(0.94, 0.97, 0.99), vec3(0.28, 0.38, 0.50), uNight * 0.78);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const mistSpecs = [
    // Soft ocean-spray mist strictly seaward of the basalt cliff & Múlafossur waterfall (never slicing into land!)
    {
      pts: [[-95, 5, 62], [-56, 6, 70], [-28, 7, 74], [4, 6, 98], [38, 5, 148]],
      height: 8.5, phase: 0.0, speed: 0.52, opacity: 0.24,
    },
    // High ridge cloud veil safely above Árnafjall & Eysturtindur summits (never intersecting slopes!)
    {
      pts: [[-165, 64, -185], [-65, 68, -210], [55, 66, -180], [175, 65, -135]],
      height: 14, phase: 4.3, speed: 0.38, opacity: 0.22,
    },
  ];

  for (const spec of mistSpecs) {
    const geo = createMistBandGeo(spec.pts, spec.height);
    const mat = makeMistMat(spec.phase, spec.speed, spec.opacity);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 10;
    mistGroup.add(mesh);
  }

  parentGroup.add(mistGroup);
  return {
    group: mistGroup,
    count: mistSpecs.length,
    update(elapsed, nightFactor) {
      mistUniforms.uTime.value = elapsed;
      mistUniforms.uNight.value = nightFactor;
    },
  };
}

/**
 * Builds Authentic Faroese Grassland Flora (Mossy Tussocks, Heather Cushions, Garden Shrubs)
 * + Drifting Valley Mist Ribbons + Atlantic Sea-Spray / Winter Snow Particles!
 */
export function buildVegetation(scene, gisData, spatialMask) {
  const rand = mulberry32(62110743);
  const group = new THREE.Group();
  group.name = 'GasadalurFaroeseVegetation';
  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.20 } };
  const foliageMat = createFaroeseTussockMat(windUniforms);

  const shrubSpots = [];
  const tussockSpots = [];

  for (let tries = 0; tries < 24000 && tussockSpots.length < 1550; tries++) {
    const x = -220 + rand() * 440;
    const z = -220 + rand() * 340;
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
    if (isNearLevelRoad(x, z, 1.5)) continue;

    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 2.0 || gy > 34.0) continue;
    const slope = getGroundSlope(x, z);
    if (slope > 0.42) continue;

    // Small sheltered garden shrubs near the village houses (-68..28, -52..38)
    const inVillage = x > -68 && x < 28 && z > -52 && z < 38;
    if (inVillage && rand() < 0.35 && shrubSpots.length < 280) {
      shrubSpots.push({ x, y: gy, z, scale: 0.55 + rand() * 0.48, yaw: rand() * Math.PI * 2, shade: rand() });
    } else {
      tussockSpots.push({ x, y: gy, z, scale: 0.44 + rand() * 0.56, yaw: rand() * Math.PI * 2, shade: rand() });
    }
  }

  const dummy = new THREE.Object3D();

  // 1. Sheltered Faroese Village Garden Shrubs & Dwarf Rowan/Willow
  const shrubGeo = createJitteredCanopy(0.78, 1, 703, 0.68);
  const shrubInst = new THREE.InstancedMesh(shrubGeo, foliageMat, Math.max(1, shrubSpots.length));
  shrubInst.castShadow = true;
  shrubInst.receiveShadow = true;
  for (let i = 0; i < shrubSpots.length; i++) {
    const sp = shrubSpots[i];
    dummy.position.set(sp.x, sp.y + 0.38 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.12, sp.scale * 0.78, sp.scale * 1.08);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  group.add(shrubInst);

  // 2. Lush Faroese Mossy Tussocks & Heather Cushions across the Valley Bowl
  const tussockGeo = createJitteredCanopy(0.64, 1, 807, 0.48);
  const tussockInst = new THREE.InstancedMesh(tussockGeo, foliageMat, Math.max(1, tussockSpots.length));
  tussockInst.castShadow = false;
  tussockInst.receiveShadow = true;
  for (let i = 0; i < tussockSpots.length; i++) {
    const sp = tussockSpots[i];
    dummy.position.set(sp.x, sp.y + 0.20 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.28, sp.scale * 0.56, sp.scale * 1.20);
    dummy.updateMatrix();
    tussockInst.setMatrixAt(i, dummy.matrix);
  }
  tussockInst.instanceMatrix.needsUpdate = true;
  group.add(tussockInst);

  // =========================================================================
  // ATLANTIC SEA-MIST DRIFT & WINTER SNOW PARTICLES
  // =========================================================================
  const PARTICLE_COUNT = 480;
  const pPos = new Float32Array(PARTICLE_COUNT * 3);
  const pVel = new Float32Array(PARTICLE_COUNT * 3);
  const pPhase = new Float32Array(PARTICLE_COUNT);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    pPos[i * 3] = bnds.minX + rand() * (bnds.maxX - bnds.minX);
    pPos[i * 3 + 1] = 2 + rand() * 82;
    pPos[i * 3 + 2] = bnds.minZ + rand() * (bnds.maxZ - bnds.minZ);
    pVel[i * 3] = 1.8 + rand() * 2.4;
    pVel[i * 3 + 1] = -(1.5 + rand() * 2.4);
    pVel[i * 3 + 2] = (rand() - 0.5) * 1.8;
    pPhase[i] = rand() * Math.PI * 2;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: createMistDropTexture(),
    color: '#ffffff',
    size: 1.50,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);

  // Build Faroese Valley Mist Ribbons
  const valleyMist = buildFaroeseValleyMist(group);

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
    pMat.color.copy(state.particleColor);
    pMat.opacity = state.particleAlpha * (1 - state.nightFactor * 0.25);
    pMat.size = state.weights[3] > 0.35 ? 1.85 : 1.35;

    updateInstancePalette(shrubInst, shrubSpots, 'birch', state);
    updateInstancePalette(tussockInst, tussockSpots, 'heather', state);
  }

  return {
    group,
    treeCount: shrubSpots.length,
    shrubCount: tussockSpots.length,
    mistCount: valleyMist.count,
    updateSeason,
    updateParticles(dt, elapsed, winterWeight, nightFactor = 0) {
      windUniforms.time.value = elapsed;
      valleyMist.update(elapsed, nightFactor);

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
