import * as THREE from 'three';
import { getGroundHeight, getGroundSlope, SEA_WATER_Y } from './terrain.js';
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

function createSubArcticFoliageMat(windUniforms) {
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
  baseMat.customProgramCacheKey = () => 'reine-subarctic-foliage-v1';

  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.88, threshold: 0.24 });
}

function createSnowflakeTexture() {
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
 * Builds 4 Ethereal Rippling Aurora Borealis (Northern Lights / 极光) Curtain Ribbons
 * floating high above Olstinden, Reinebringen & Reinefjorden — completely invisible in daylight,
 * glowing emerald-mint -> arctic cyan -> faint violet at dusk/night (nightFactor > 0.30)!
 */
function buildAuroraBorealis(parentGroup) {
  const auroraGroup = new THREE.Group();
  auroraGroup.name = 'LofotenAuroraBorealis';
  auroraGroup.visible = false;

  const auroraUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  };

  function createRibbonGeometry(ctrlPts, height = 38, segsU = 72, segsV = 12) {
    const curve = new THREE.CatmullRomCurve3(ctrlPts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const p = curve.getPoint(u);
      // Slight gentle bow upward in the center of the curtain
      const archLift = Math.sin(u * Math.PI) * 5.5;
      for (let iv = 0; iv <= segsV; iv++) {
        const v = iv / segsV;
        positions.push(p.x, p.y + archLift + v * height, p.z);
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

  const makeAuroraMat = (phase, speed, opacityScale) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: auroraUniforms.uTime,
        uIntensity: auroraUniforms.uIntensity,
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
          // Graceful sweeping solar-wind curtain ripple along the ribbon
          float wave1 = sin(uv.x * 7.5 + t * 0.72) * 5.8;
          float wave2 = cos(uv.x * 14.0 - t * 0.54 + uv.y * 2.1) * 2.6;
          float sway = (wave1 + wave2) * (0.45 + 0.55 * uv.y);
          p.x += sway * 0.70;
          p.z += sway * 0.72;
          p.y += sin(uv.x * 5.0 + t * 0.45) * 2.4 * uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform float uPhase;
        uniform float uSpeed;
        uniform float uOpacityScale;
        varying vec2 vUv;

        float _ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float _an(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(_ah(i), _ah(i + vec2(1.0, 0.0)), f.x),
                     mix(_ah(i + vec2(0.0, 1.0)), _ah(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          float t = uTime * uSpeed + uPhase;

          // Smooth feathering on all 4 curtain edges (zero harsh edges!)
          float edgeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          // Intense crisp bottom hem fading gently upwards into ethereal sky wisps
          float hem = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.35);

          // Multi-frequency vertical curtain rays (classic geomagnetic aurora pillars!)
          float rayA = _an(vec2(vUv.x * 18.0 + t * 0.28, vUv.y * 1.4 - t * 0.12));
          float rayB = _an(vec2(vUv.x * 36.0 - t * 0.42, vUv.y * 2.2 + t * 0.16));
          float fold = 0.55 + 0.45 * sin(vUv.x * 11.0 + t * 0.65 + rayA * 2.4);
          float rays = smoothstep(0.18, 0.88, rayA * 0.60 + rayB * 0.40) * fold;

          // Authentic Aurora Borealis palette: Emerald-Mint -> Arctic Cyan -> Faint Violet upper wisps!
          vec3 emerald = vec3(0.30, 0.96, 0.64);   // #4cf5a4
          vec3 cyan    = vec3(0.28, 0.85, 0.94);   // #48d8f0
          vec3 violet  = vec3(0.61, 0.45, 0.95);   // #9b72f2

          vec3 col = mix(emerald, cyan, smoothstep(0.14, 0.56, vUv.y + (rayB - 0.5) * 0.18));
          col = mix(col, violet, smoothstep(0.52, 0.92, vUv.y));

          // Brighter luminous hem along bottom curtain rim
          float lowerRim = exp(-pow((vUv.y - 0.14) * 5.2, 2.0)) * 0.55;
          float alpha = (hem * (0.42 + rays * 0.95) + lowerRim * rays * 0.48) * edgeX * uIntensity * uOpacityScale;
          alpha = clamp(alpha, 0.0, 0.68);
          if (alpha < 0.004) discard;

          gl_FragColor = vec4(col * (1.05 + lowerRim * 0.55), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

  // 4 Graceful Sweeping Ribbons arching high over Olstinden, Reinefjorden, Sakrisøy & Hamnøy!
  const ribbonSpecs = [
    {
      pts: [[-245, 76, -155], [-135, 82, -185], [-10, 86, -170], [115, 84, -195], [235, 78, -225]],
      height: 44, phase: 0.0, speed: 0.62, opacity: 0.52,
    },
    {
      pts: [[-255, 84, -45], [-165, 88, -105], [-45, 90, -125], [75, 86, -145], [195, 82, -160]],
      height: 40, phase: 1.9, speed: 0.54, opacity: 0.44,
    },
    {
      pts: [[-235, 88, 75], [-155, 92, 15], [-65, 90, -45], [45, 88, -75], [145, 84, -105]],
      height: 36, phase: 3.7, speed: 0.68, opacity: 0.36,
    },
    {
      pts: [[-190, 94, 155], [-105, 96, 85], [-20, 92, 25], [85, 88, -25]],
      height: 34, phase: 5.1, speed: 0.48, opacity: 0.30,
    },
  ];

  for (const spec of ribbonSpecs) {
    const geo = createRibbonGeometry(spec.pts, spec.height);
    const mat = makeAuroraMat(spec.phase, spec.speed, spec.opacity);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 12;
    auroraGroup.add(mesh);
  }

  parentGroup.add(auroraGroup);
  return {
    group: auroraGroup,
    ribbonCount: ribbonSpecs.length,
    update(elapsed, nightFactor) {
      auroraUniforms.uTime.value = elapsed;
      const intensity = THREE.MathUtils.smoothstep(nightFactor, 0.30, 0.72);
      auroraUniforms.uIntensity.value = intensity;
      auroraGroup.visible = intensity > 0.005;
    },
  };
}

/**
 * Sparse Authentic Sub-Arctic Lofoten Flora (Arctic Birch, Mossy Heather Tufts, Dwarf Conifers)
 * + Winter Snowfall Particles + Nighttime Aurora Borealis Ribbons!
 */
export function buildVegetation(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(67932501);
  const group = new THREE.Group();
  group.name = 'ReineSubArcticVegetation';
  const bnds = gisData.meta?.bounds || { minX: -566, maxX: 566, minZ: -466, maxZ: 466 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.22 } };
  const foliageMat = createSubArcticFoliageMat(windUniforms);
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#8d8378', roughness: 0.92, metalness: 0.0, flatShading: true })
  );

  // Sample sparse windswept Arctic birch & mossy heather tufts in sheltered lower valleys/island benches ONLY!
  // Keeps Olstinden, Reinebringen & coastal granite cliffs dramatically bare & jagged!
  const birchSpots = [];
  const heatherSpots = [];
  const evergreenSpots = [];

  for (let tries = 0; tries < 24000 && birchSpots.length < 850; tries++) {
    const x = bnds.minX + 12 + rand() * (bnds.maxX - bnds.minX - 24);
    const z = bnds.minZ + 12 + rand() * (bnds.maxZ - bnds.minZ - 24);
    const f = spatialMask.getFlags(x, z);
    // Avoid buildings(1), roads(2), sidewalks(4), sea/tarns(8), clearZones(16)
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;

    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.95 || gy > 19.5) continue;
    const slope = getGroundSlope(x, z);
    if (slope > 0.42) continue;

    // Sparse natural clustering (sub-arctic coastal pockets!)
    const cluster = Math.sin(x * 0.045 + 1.2) * Math.cos(z * 0.042 - 0.7);
    if (cluster < -0.18 && rand() < 0.72) continue;

    const r = rand();
    if (r < 0.56) {
      birchSpots.push({ x, y: gy, z, scale: 0.62 + rand() * 0.55, yaw: rand() * Math.PI * 2, shade: rand() });
    } else if (r < 0.88 && heatherSpots.length < 1150) {
      heatherSpots.push({ x, y: gy, z, scale: 0.55 + rand() * 0.65, yaw: rand() * Math.PI * 2, shade: rand() });
    } else if (evergreenSpots.length < 240 && gy > 2.0 && gy < 15.0) {
      evergreenSpots.push({ x, y: gy, z, scale: 0.65 + rand() * 0.48, yaw: rand() * Math.PI * 2, shade: rand() });
    }
  }

  // Extra low heather & tundra moss shrubs on lower alpine benches up to 24u
  for (let tries = 0; tries < 11000 && heatherSpots.length < 1500; tries++) {
    const x = bnds.minX + 14 + rand() * (bnds.maxX - bnds.minX - 28);
    const z = bnds.minZ + 14 + rand() * (bnds.maxZ - bnds.minZ - 28);
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.65 || gy > 24.5) continue;
    if (getGroundSlope(x, z) > 0.50) continue;
    heatherSpots.push({ x, y: gy, z, scale: 0.48 + rand() * 0.58, yaw: rand() * Math.PI * 2, shade: rand() });
  }

  const dummy = new THREE.Object3D();

  // 1. Arctic Birch Trunks (pale silver-grey birch bark!) & Low Windswept Canopies
  const trunkGeo = new THREE.CylinderGeometry(0.06, 0.11, 1.35, 5);
  trunkGeo.translate(0, 0.67, 0);
  const totalTrunks = birchSpots.length + evergreenSpots.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, totalTrunks));
  trunkInst.castShadow = false;
  trunkInst.receiveShadow = true;

  let tIdx = 0;
  for (const sp of birchSpots) {
    dummy.position.set(sp.x, sp.y - 0.12, sp.z);
    dummy.rotation.set((rand() - 0.5) * 0.14, sp.yaw, (rand() - 0.5) * 0.14);
    dummy.scale.set(sp.scale, sp.scale * 0.92, sp.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx++, dummy.matrix);
  }
  for (const sp of evergreenSpots) {
    dummy.position.set(sp.x, sp.y - 0.12, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.05, sp.scale * 0.95, sp.scale * 1.05);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx++, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst);

  // Birch crowns (low multi-lobed windswept sub-arctic canopies)
  const birchGeo = createJitteredCanopy(0.88, 1, 701, 0.78);
  const birchInst = new THREE.InstancedMesh(birchGeo, foliageMat, Math.max(1, birchSpots.length));
  birchInst.castShadow = true;
  birchInst.receiveShadow = true;
  for (let i = 0; i < birchSpots.length; i++) {
    const sp = birchSpots[i];
    dummy.position.set(sp.x, sp.y + 1.15 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.08, sp.scale * 0.88, sp.scale * 1.02);
    dummy.updateMatrix();
    birchInst.setMatrixAt(i, dummy.matrix);
  }
  birchInst.instanceMatrix.needsUpdate = true;
  group.add(birchInst);

  // Mossy heather & dwarf alpine willow tufts (hug ground closely!)
  const heatherGeo = createJitteredCanopy(0.68, 1, 809, 0.52);
  const heatherInst = new THREE.InstancedMesh(heatherGeo, foliageMat, Math.max(1, heatherSpots.length));
  heatherInst.castShadow = false;
  heatherInst.receiveShadow = true;
  for (let i = 0; i < heatherSpots.length; i++) {
    const sp = heatherSpots[i];
    dummy.position.set(sp.x, sp.y + 0.24 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 1.25, sp.scale * 0.65, sp.scale * 1.15);
    dummy.updateMatrix();
    heatherInst.setMatrixAt(i, dummy.matrix);
  }
  heatherInst.instanceMatrix.needsUpdate = true;
  group.add(heatherInst);

  // Sparse wind-stunted Nordic spruce/juniper conifers
  const coneGeo = new THREE.ConeGeometry(0.75, 2.35, 6);
  coneGeo.translate(0, 1.18, 0);
  const evInst = new THREE.InstancedMesh(coneGeo, foliageMat, Math.max(1, evergreenSpots.length));
  evInst.castShadow = true;
  evInst.receiveShadow = true;
  for (let i = 0; i < evergreenSpots.length; i++) {
    const sp = evergreenSpots[i];
    dummy.position.set(sp.x, sp.y + 0.35 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(sp.scale * 0.92, sp.scale * 1.05, sp.scale * 0.92);
    dummy.updateMatrix();
    evInst.setMatrixAt(i, dummy.matrix);
  }
  evInst.instanceMatrix.needsUpdate = true;
  group.add(evInst);

  // =========================================================================
  // SEASONAL ARCTIC PARTICLES (Winter Snowfall / Autumn Birch Drift)
  // =========================================================================
  const PARTICLE_COUNT = 520;
  const pPos = new Float32Array(PARTICLE_COUNT * 3);
  const pVel = new Float32Array(PARTICLE_COUNT * 3);
  const pPhase = new Float32Array(PARTICLE_COUNT);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    pPos[i * 3] = bnds.minX + rand() * (bnds.maxX - bnds.minX);
    pPos[i * 3 + 1] = 2 + rand() * 88;
    pPos[i * 3 + 2] = bnds.minZ + rand() * (bnds.maxZ - bnds.minZ);
    pVel[i * 3] = 1.6 + rand() * 2.2;
    pVel[i * 3 + 1] = -(1.8 + rand() * 2.8);
    pVel[i * 3 + 2] = (rand() - 0.5) * 1.6;
    pPhase[i] = rand() * Math.PI * 2;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: createSnowflakeTexture(),
    color: '#ffffff',
    size: 1.55,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);

  // =========================================================================
  // MAGICAL NIGHTTIME AURORA BOREALIS RIBBONS!
  // =========================================================================
  const aurora = buildAuroraBorealis(group);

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
    pMat.size = state.weights[3] > 0.35 ? 1.85 : 1.35;

    updateInstancePalette(birchInst, birchSpots, 'birch', state);
    updateInstancePalette(heatherInst, heatherSpots, 'heather', state);
    updateInstancePalette(evInst, evergreenSpots, 'evergreen', state);
  }

  return {
    group,
    treeCount: birchSpots.length + evergreenSpots.length,
    shrubCount: heatherSpots.length,
    auroraRibbons: aurora.ribbonCount,
    updateSeason,
    updateParticles(dt, elapsed, winterWeight, nightFactor = 0) {
      windUniforms.time.value = elapsed;
      aurora.update(elapsed, nightFactor);

      const speedMul = 0.55 + winterWeight * 0.95;
      const arr = pGeo.attributes.position.array;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        arr[i3] += (pVel[i3] + Math.sin(elapsed * 1.1 + pPhase[i]) * 0.9) * dt * speedMul;
        arr[i3 + 1] += pVel[i3 + 1] * dt * speedMul;
        arr[i3 + 2] += (pVel[i3 + 2] + Math.cos(elapsed * 0.9 + pPhase[i]) * 0.7) * dt * speedMul;

        if (arr[i3 + 1] < SEA_WATER_Y + 0.5) {
          arr[i3 + 1] = 84 + (i % 14);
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
