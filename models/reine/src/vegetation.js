import { simple } from './edition.js';
import { paintMaterial } from './pigment.js';
import { survey } from './survey.js';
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
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const k = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    if (!vMap.has(k)) vMap.set(k, 0.84 + rand() * 0.3);
    const s = vMap.get(k);
    pos.setXYZ(i, x * s, y * s * sy, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

// Shape one closed mass. Blend the facet normal with the ellipsoid's
// gradient so the broad sunlit shoulder reads even at village scale.
function crown(low) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const { position, normal } = geo.attributes;
  const v = new THREE.Vector3(),
    n = new THREE.Vector3();
  const rx = low ? 0.72 : 0.9,
    ry = low ? 0.38 : 0.89,
    rz = low ? 0.59 : 0.78;
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const radius =
      1 + 0.105 * Math.sin(6 * v.x + v.z) * Math.cos(4 * v.z - 2 * v.y) + 0.045 * Math.sin(v.z * 9 + v.y * 5);
    const waist = radius * (1 - 0.13 * v.y);
    position.setXYZ(i, rx * (v.x * waist + 0.14 * v.y), ry * v.y * radius, rz * v.z * waist);
  }
  geo.computeVertexNormals();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    v.set(v.x / (rx * rx), v.y / (ry * ry), v.z / (rz * rz)).normalize();
    n.fromBufferAttribute(normal, i).lerp(v, 0.14).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

function createSubArcticFoliageMat(windUniforms) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.9,
    metalness: 0.0,
    flatShading: true,
  });

  baseMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.time;
    shader.uniforms.uWindStrength = windUniforms.strength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;\nvarying float vCanopyY;\nvarying vec3 vCanopyWPos;`,
      )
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
         transformed.y -= abs(sw) * 0.12;`,
      );
    if (simple) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vCanopyY;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb*=mix(vec3(.48,.58,.58),vec3(1.06,1.03,.92),smoothstep(-.62,.55,vCanopyY));`,
        );
      return;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vCanopyY;
         varying vec3 vCanopyWPos;
         `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float lift=smoothstep(-.68,.62,vCanopyY);
           diffuseColor.rgb*=mix(vec3(.42,.55,.56),vec3(1.08,1.04,.92),lift);
         }`,
      );
  };
  baseMat.customProgramCacheKey = () => 'reine-subarctic-foliage-v1';

  return applySnowCoating(baseMat, { pattern: 'foliage', coverage: 0.88, threshold: 0.24 });
}

function createSnowflakeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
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
 * Builds Expansive, Dynamically Dancing Aurora Borealis (Northern Lights / 极光)
 * — 7 wide sweeping geomagnetic sky curtains across the entire Lofoten fjord + 1 overhead coronal aurora arc!
 * Completely invisible in daylight, coming alive at dusk/night with fluid undulating folds,
 * shimmering vertical proton/electron rays, travelling energy pulses, and emerald->cyan->violet/magenta glow!
 */
function buildAuroraBorealis(parentGroup) {
  const auroraGroup = new THREE.Group();
  auroraGroup.name = 'LofotenAuroraBorealis';
  auroraGroup.userData.skipBoundaryFade = true;
  auroraGroup.visible = false;

  const auroraUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  };

  function createRibbonGeometry(ctrlPts, height = 68, segsU = 68, segsV = 10) {
    const curve = new THREE.CatmullRomCurve3(ctrlPts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const p = curve.getPoint(u);
      const archLift = Math.sin(u * Math.PI) * 11.0;
      for (let iv = 0; iv <= segsV; iv++) {
        const v = iv / segsV;
        // Slight outward flare towards the top of the geomagnetic curtain
        const flare = v * v * 9.5;
        positions.push(p.x + flare * 0.25, p.y + archLift + v * height, p.z - flare * 0.45);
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

  const makeAuroraMat = (phase, speed, opacityScale, colorShift = 0.0) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: auroraUniforms.uTime,
        uIntensity: auroraUniforms.uIntensity,
        uPhase: { value: phase },
        uSpeed: { value: speed },
        uOpacityScale: { value: opacityScale },
        uColorShift: { value: colorShift },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPhase;
        uniform float uSpeed;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying float vFold;
        void main() {
          vUv = uv;
          vec3 p = position;
          float t = uTime * uSpeed + uPhase;
          // Multi-scale travelling geomagnetic curtain waves & sinuous folds!
          float w1 = sin(uv.x * 6.2 - t * 0.88) * 15.5;
          float w2 = cos(uv.x * 13.5 + t * 1.15 - uv.y * 1.8) * 6.8;
          float w3 = sin(uv.x * 23.0 - t * 1.65 + uv.y * 3.1) * 2.6;
          float heightAmp = 0.35 + 0.65 * pow(uv.y, 0.75);
          float sway = (w1 + w2 + w3) * heightAmp;
          p.x += sway * 0.68;
          p.z += sway * 0.82;
          p.y += (sin(uv.x * 4.5 + t * 0.62) * 5.2 + cos(uv.x * 10.0 - t * 0.95) * 2.2) * (0.3 + 0.7 * uv.y);
          vFold = 0.5 + 0.5 * sin(uv.x * 13.5 + t * 1.15);
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform float uPhase;
        uniform float uSpeed;
        uniform float uOpacityScale;
        uniform float uColorShift;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying float vFold;

        float _ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float _an(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(_ah(i), _ah(i + vec2(1.0, 0.0)), f.x),
                     mix(_ah(i + vec2(0.0, 1.0)), _ah(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          float t = uTime * uSpeed + uPhase;

          // Smooth feathering on ribbon ends + soft world horizon fade
          float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float worldFade = smoothstep(565.0, 440.0, abs(vWPos.x)) * smoothstep(515.0, 390.0, abs(vWPos.z));

          // Crisp luminous lower aurora border tapering gracefully into tall vertical wisps
          float hem = smoothstep(0.0, 0.10, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.18);

          // Dancing vertical geomagnetic pillar striations (multi-speed opposing drift = real shimmering curtains!)
          float rayA = _an(vec2(vUv.x * 24.0 - t * 0.72, vUv.y * 1.1 - t * 0.28));
          float rayB = _an(vec2(vUv.x * 54.0 + t * 1.12, vUv.y * 1.9 + t * 0.36));
          float rayC = _an(vec2(vUv.x * 96.0 - t * 1.75, vUv.y * 0.65 - t * 0.55));
          float shimmer = smoothstep(0.14, 0.88, rayA * 0.48 + rayB * 0.34 + rayC * 0.28);

          // Travelling bright solar-wind energy pulse sweeping horizontally along the curtain!
          float pulse = 0.58 + 0.42 * sin(vUv.x * 8.5 - t * 1.45 + rayA * 2.8);
          float surge = pow(max(0.0, sin(vUv.x * 4.2 + t * 0.82 + rayB * 1.9)), 2.0);
          float rays = shimmer * (0.65 + 0.55 * vFold) * (pulse + surge * 0.55);

          // Physical Aurora Borealis emission spectrum:
          // Lower edge: intense electric emerald + brief pink/crimson nitrogen rim on strong surges
          // Mid: luminous emerald -> arctic turquoise-cyan
          // Upper corona: violet-indigo -> soft rose-magenta tips
          vec3 emerald = vec3(0.18, 1.00, 0.58);
          vec3 cyan    = vec3(0.16, 0.84, 0.98);
          vec3 violet  = vec3(0.56, 0.32, 0.98);
          vec3 magenta = vec3(0.92, 0.28, 0.68);

          float altShift = clamp(vUv.y + (rayB - 0.5) * 0.16 + uColorShift * 0.12, 0.0, 1.0);
          vec3 col = mix(emerald, cyan, smoothstep(0.12, 0.48, altShift));
          col = mix(col, violet, smoothstep(0.42, 0.76, altShift));
          col = mix(col, magenta, smoothstep(0.70, 0.96, altShift) * 0.75);

          // Vivid lower curtain hem glow + subtle crimson/pink nitrogen flash on energetic surges
          float lowerRim = exp(-pow((vUv.y - 0.11) * 5.6, 2.0));
          col = mix(col, magenta, lowerRim * surge * 0.32 * smoothstep(0.45, 0.9, rayC));

          float alpha = (hem * (0.34 + rays * 0.92) + lowerRim * (0.35 + rays * 0.65)) * edgeX * worldFade * uIntensity * uOpacityScale;
          alpha = clamp(alpha, 0.0, 0.84);
          if (alpha < 0.004) discard;

          gl_FragColor = vec4(col * (1.12 + lowerRim * 0.68 + surge * 0.25), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

  // 7 Vast Sweeping Aurora Curtains covering the ENTIRE Lofoten map (visible in overview & village views!)
  const ribbonSpecs = [
    {
      pts: [
        [-490, 56, -340],
        [-280, 62, -310],
        [-50, 66, -260],
        [180, 64, -290],
        [450, 58, -330],
      ],
      height: 88,
      phase: 0.0,
      speed: 0.82,
      opacity: 0.68,
      shift: 0.0,
    },
    {
      pts: [
        [-500, 52, -195],
        [-275, 58, -165],
        [-45, 64, -140],
        [175, 60, -175],
        [465, 54, -210],
      ],
      height: 80,
      phase: 1.6,
      speed: 0.74,
      opacity: 0.64,
      shift: 0.2,
    },
    {
      pts: [
        [-480, 48, -60],
        [-255, 54, -85],
        [-35, 58, -45],
        [185, 56, -80],
        [455, 50, -110],
      ],
      height: 74,
      phase: 3.1,
      speed: 0.92,
      opacity: 0.58,
      shift: -0.15,
    },
    {
      pts: [
        [-450, 50, 65],
        [-220, 56, 25],
        [10, 60, 45],
        [230, 56, 5],
        [460, 52, -25],
      ],
      height: 70,
      phase: 4.5,
      speed: 0.78,
      opacity: 0.54,
      shift: 0.35,
    },
    {
      pts: [
        [-410, 54, 195],
        [-195, 60, 140],
        [35, 62, 165],
        [265, 58, 120],
        [445, 54, 85],
      ],
      height: 66,
      phase: 5.7,
      speed: 0.86,
      opacity: 0.48,
      shift: 0.1,
    },
    {
      pts: [
        [-380, 64, -280],
        [-170, 70, -165],
        [20, 74, -65],
        [210, 70, 35],
        [400, 64, 145],
      ],
      height: 76,
      phase: 2.4,
      speed: 0.68,
      opacity: 0.50,
      shift: 0.5,
    },
    {
      pts: [
        [-340, 66, 285],
        [-120, 72, 235],
        [110, 74, 260],
        [350, 68, 210],
      ],
      height: 64,
      phase: 0.9,
      speed: 0.76,
      opacity: 0.44,
      shift: 0.25,
    },
  ];

  for (const spec of ribbonSpecs) {
    const geo = createRibbonGeometry(spec.pts, spec.height);
    const mat = makeAuroraMat(spec.phase, spec.speed, spec.opacity, spec.shift);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 12;
    auroraGroup.add(mesh);
  }

  // Grand Sweeping Overhead Aurora Veil / Coronal Ring Arc (visible across the whole top-down view!)
  const canopyGeo = new THREE.PlaneGeometry(1020, 880, 1, 1);
  canopyGeo.rotateX(-Math.PI / 2);
  const canopyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: auroraUniforms.uTime,
      uIntensity: auroraUniforms.uIntensity,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vWPos;

      float _ch(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float _cn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(_ch(i), _ch(i + vec2(1.0, 0.0)), f.x),
                   mix(_ch(i + vec2(0.0, 1.0)), _ch(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        float t = uTime;
        vec2 p = vWPos.xz * 0.0046;
        float w1 = sin(p.x * 3.8 + p.y * 2.2 - t * 0.52) + 0.55 * cos(p.x * 7.2 - p.y * 4.8 + t * 0.44);
        float w2 = sin(p.y * 5.2 - p.x * 2.9 + t * 0.46 + w1 * 0.95);

        // Sweeping diagonal aurora ribbons + glowing coronal vortex ring over Reinefjorden
        float band1 = exp(-pow((p.y * 2.0 + p.x * 0.72 + 0.36 * w1 + 0.14 * sin(t * 0.35)) * 2.1, 2.0));
        float band2 = exp(-pow((p.y * 1.75 - p.x * 0.52 + 0.62 + 0.40 * w2) * 1.9, 2.0));
        float ringD = length((vWPos.xz - vec2(45.0, -45.0)) * vec2(0.0072, 0.0095) + vec2(0.14 * w1, 0.12 * w2));
        float coronaRing = exp(-pow((ringD - 0.84 - 0.06 * sin(t * 0.58)) * 4.4, 2.0));

        float rays = 0.55 + 0.45 * _cn(vec2(p.x * 16.0 - t * 0.85, p.y * 16.0 + t * 0.65) + w1 * 1.4);
        float shimmer = 0.62 + 0.38 * sin(p.x * 24.0 + p.y * 12.0 - t * 1.85 + w2 * 3.0);

        vec3 emerald = vec3(0.16, 0.98, 0.58);
        vec3 cyan    = vec3(0.16, 0.82, 0.98);
        vec3 violet  = vec3(0.58, 0.30, 0.96);

        vec3 col = mix(emerald, cyan, smoothstep(-0.3, 0.7, w2));
        col = mix(col, violet, smoothstep(0.3, 1.0, band2 * 0.75 + coronaRing * 0.45));
        col = mix(col, vec3(0.42, 1.0, 0.82), coronaRing * 0.55);

        float edgeFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                       * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        float strength = (band1 * 0.42 + band2 * 0.36) * rays * shimmer + coronaRing * 0.48 * shimmer;
        float alpha = clamp(strength * edgeFade * uIntensity * 0.52, 0.0, 0.55);
        if (alpha < 0.004) discard;

        gl_FragColor = vec4(col * 1.18, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.position.set(10, 108, -35);
  canopyMesh.renderOrder = 11;
  auroraGroup.add(canopyMesh);

  parentGroup.add(auroraGroup);
  return {
    group: auroraGroup,
    ribbonCount: ribbonSpecs.length + 1,
    update(elapsed, nightFactor) {
      auroraUniforms.uTime.value = elapsed;
      const intensity = THREE.MathUtils.smoothstep(nightFactor, 0.24, 0.68);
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
  const foliageMat = paintMaterial(createSubArcticFoliageMat(windUniforms), 2);
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#8d8378', roughness: 0.92, metalness: 0.0, flatShading: true }),
  );

  // Sample sparse windswept Arctic birch & mossy heather tufts in sheltered lower valleys/island benches ONLY!
  // Keeps Olstinden, Reinebringen & coastal granite cliffs dramatically bare & jagged!
  const birchSpots = [];
  const heatherSpots = [];
  const evergreenSpots = [];

  for (let tries = 0; tries < 24000 && birchSpots.length < 850; tries++) {
    const x = bnds.minX + 12 + rand() * (bnds.maxX - bnds.minX - 24);
    const z = bnds.minZ + 12 + rand() * (bnds.maxZ - bnds.minZ - 24);
    if (survey.developed(x, z)) continue;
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
    if (survey.developed(x, z)) continue;
    const f = spatialMask.getFlags(x, z);
    if ((f & (1 | 2 | 4 | 8 | 16)) !== 0) continue;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.65 || gy > 24.5) continue;
    if (getGroundSlope(x, z) > 0.5) continue;
    heatherSpots.push({ x, y: gy, z, scale: 0.48 + rand() * 0.58, yaw: rand() * Math.PI * 2, shade: rand() });
  }

  // Leeward pockets of downy birch and scrub, with open strips at the waterline.
  for (let i = 0; i < 3400; i++) {
    const cx = -153 + rand() * 455,
      cz = -240 + rand() * 365;
    if (survey.distance(cx, cz) < 1.5 || getGroundHeight(cx, cz) > 12) continue;
    const tall = rand() < 0.53;
    for (let k = 0; k < 9; k++) {
      const x = cx + (rand() - 0.5) * 5,
        z = cz + (rand() - 0.5) * 3.3;
      if (survey.developed(x, z) || survey.distance(x, z) < 1.35 || getGroundSlope(x, z) > 0.55) continue;
      if (spatialMask.getFlags(x, z) & 23) continue;
      const tree = tall && rand() < 0.62;
      const scale = tree ? 0.54 + rand() * 0.65 : 0.27 + rand() * 0.61;
      (tree ? birchSpots : heatherSpots).push({
        x,
        z,
        y: getGroundHeight(x, z),
        scale,
        yaw: rand() * 6.28,
        shade: rand(),
      });
    }
  }

  // Small, irregular garden edges in the lee of residences.
  for (const b of gisData.buildings) {
    if (b.area > 12 || survey.distance(b.cx, b.cz) < 3 || rand() > 0.75) continue;
    const a = rand() * Math.PI * 2;
    for (let i = 0; i < 8; i++) {
      const t = (i - 4) * 0.39,
        r = Math.sqrt(b.area) * 0.68 + 1.18 + rand() * 0.2;
      const x = b.cx + Math.cos(a) * r - Math.sin(a) * t,
        z = b.cz + Math.sin(a) * r + Math.cos(a) * t;
      if (survey.developed(x, z) || survey.distance(x, z) < 1.15 || getGroundSlope(x, z) > 0.42) continue;
      heatherSpots.push({
        x,
        y: getGroundHeight(x, z),
        z,
        scale: 0.32 + rand() * 0.26,
        yaw: rand() * 6,
        shade: rand(),
      });
    }
  }

  // Garden birches belong in sheltered pockets, away from hard edges.
  // Use the exact triangulated surface for the trunk and four clearance probes.
  const open = (x, z, r) =>
    survey.ground(x, z) > 0.55 &&
    survey.distance(x, z) > 1.5 &&
    ![
      [0, 0],
      [r, 0],
      [0, r],
      [-r, 0],
      [0, -r],
    ].some(([u, v]) => survey.developed(x + u, z + v));
  for (let i = 0; i < 670; i++) {
    const cx = -79 + rand() * 79,
      cz = 6 + rand() * 86;
    if (!open(cx, cz, 0.29) || getGroundSlope(cx, cz) > 0.37) continue;
    const tall = rand() < 0.63;
    for (let k = 0; k < 5; k++) {
      const x = cx + (rand() - 0.5) * 3.4,
        z = cz + (rand() - 0.5) * 2.6;
      if (!open(x, z, 0.28) || getGroundSlope(x, z) > 0.39) continue;
      const tree = tall && k < 2;
      const scale = tree ? 0.63 + rand() * 0.61 : 0.34 + rand() * 0.56;
      (tree ? birchSpots : heatherSpots).push({
        x,
        z,
        y: getGroundHeight(x, z),
        scale,
        yaw: rand() * 6,
        shade: rand(),
      });
    }
  }
  {
    // Leave clearance for eaves and keep the playing field open.
    const envelopes = survey.blocks.map(([x, z, l, w, a]) => ({
      x,
      z,
      u: l * 0.5,
      v: w * 0.5,
      c: Math.cos(a),
      s: Math.sin(a),
    }));
    for (const [x, z, u, v, a] of survey.rackBeds) envelopes.push({ x, z, u, v, c: Math.cos(a), s: Math.sin(a) });
    for (const spots of [birchSpots, heatherSpots, evergreenSpots]) {
      const clear = spots.filter(({ x, z, scale }) => {
        const r = spots === heatherSpots ? 0.3 : 0.71 * scale;
        if (Math.hypot(x + 49.7, z - 35.1) < 3.05) return false;
        // Test the crown against the actual fitted house, including eaves.
        for (const b of envelopes) {
          const u = x - b.x,
            v = z - b.z;
          if (Math.abs(u) > 7.6 || Math.abs(v) > 7.6) continue;
          if (Math.abs(b.c * u + b.s * v) < b.u + r && Math.abs(b.c * v - b.s * u) < b.v + r) return false;
        }
        const dx = x + 17.69,
          dz = z - 56.55;
        return (
          (Math.abs(0.528 * dx - 0.849 * dz) > 8.6 || Math.abs(0.849 * dx + 0.528 * dz) > 5.3) &&
          ![
            [0.4, 0],
            [0, 0.4],
            [-0.4, 0],
            [0, -0.4],
          ].some(([u, v]) => survey.developed(x + u, z + v))
        );
      });
      for (const spot of clear) spot.scale *= simple ? 0.88 : 1;
      spots.splice(0, spots.length, ...clear);
    }
    const keep = heatherSpots.filter((sp, i) => (simple ? i % 4 === 0 && sp.scale > 0.47 : sp.scale > 0.36));
    heatherSpots.splice(0, heatherSpots.length, ...keep);
  }
  for (const spots of [birchSpots, evergreenSpots, heatherSpots]) {
    for (const { x, z, scale } of spots) survey.occlude(x, z, scale * (spots === heatherSpots ? 0.95 : 1.42));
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

  // Birch crowns share a single silhouette, with individual tilt and proportions.
  const birchGeo = simple ? createJitteredCanopy(0.88, 1, 701, 0.78) : crown(false);
  const birchInst = new THREE.InstancedMesh(birchGeo, foliageMat, Math.max(1, birchSpots.length));
  birchInst.castShadow = true;
  birchInst.receiveShadow = true;
  for (let i = 0; i < birchSpots.length; i++) {
    const sp = birchSpots[i];
    dummy.position.set(sp.x, sp.y + 1.15 * sp.scale, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(
      sp.scale * 1.08,
      sp.scale * (simple ? 0.88 : 0.96 + 0.16 * Math.cos(sp.yaw * 7)),
      sp.scale * 1.02,
    );
    dummy.updateMatrix();
    birchInst.setMatrixAt(i, dummy.matrix);
  }
  birchInst.instanceMatrix.needsUpdate = true;
  group.add(birchInst);

  // Mossy heather & dwarf alpine willow tufts (hug ground closely!)
  const heatherGeo = simple ? createJitteredCanopy(0.68, 1, 809, 0.52) : crown(true);
  const heatherInst = new THREE.InstancedMesh(heatherGeo, foliageMat, Math.max(1, heatherSpots.length));
  heatherInst.castShadow = true;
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

  const tmpA = new THREE.Color(),
    tmpB = new THREE.Color(),
    tmpFinal = new THREE.Color();
  const sKeys = ['spring', 'summer', 'autumn', 'winter'];

  const paletteCache = new Map();
  function swatch(hex) {
    if (!paletteCache.has(hex)) paletteCache.set(hex, new THREE.Color(hex));
    return paletteCache.get(hex);
  }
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
        const cA = swatch(palA[idxSeed % palA.length]);
        const cB = swatch(palB[idxSeed % palB.length]);
        tmpA.r += cA.r * w[s];
        tmpA.g += cA.g * w[s];
        tmpA.b += cA.b * w[s];
        tmpB.r += cB.r * w[s];
        tmpB.g += cB.g * w[s];
        tmpB.b += cB.b * w[s];
      }
      tmpFinal
        .copy(tmpA)
        .lerp(tmpB, st)
        .multiplyScalar((0.62 + spots[i].shade * 0.42) * (1 + 0.16 * w[3]));
      if (simple) {
        // Repeatable hue and value per tree. Preserve the seasonal palette,
        // sharing some meadow colour so crowns belong to the same landscape.
        const sp = spots[i];
        const warmth = Math.sin(sp.x * 4.31 + sp.z * 3.57 + sp.yaw);
        tmpFinal.lerp(state.grassDark, 0.14);
        tmpFinal.r *= 0.88 + 0.15 * warmth;
        tmpFinal.g *= 0.94 + 0.06 * warmth;
        tmpFinal.b *= 0.96 - 0.10 * warmth;
      } else {
        const { x, z, yaw } = spots[i];
        // Adjacent crowns share a cool or warm bias, varied per specimen.
        const tone = 0.52 * Math.sin(0.27 * x + 0.18 * z) + 0.48 * Math.cos(3 * yaw);
        const leaf = (w[0] + w[1]) * (treeGroupKey === 'evergreen' ? 0.35 : 1);
        tmpFinal.r *= 1 + leaf * (-0.18 + 0.18 * tone);
        tmpFinal.g *= 1 + leaf * (-0.12 + 0.10 * tone);
        tmpFinal.b *= 1 + leaf * (0.02 - 0.14 * tone);
        tmpFinal.lerp(state.grassDark, 0.10 * leaf);
        // A few sheltered garden trees retain a soft copper bloom in spring.
        if (treeGroupKey === 'birch' && x > -79 && x < -13 && z > 19 && z < 85) {
          const garden = Math.sin(0.49 * x - 0.22 * z) + Math.cos(0.41 * z + 0.11 * x);
          const bloom = THREE.MathUtils.smoothstep(garden, 1.24, 1.88) * w[0];
          tmpFinal.lerp(swatch('#b8503c'), bloom * 0.65);
        }
      }
      inst.setColorAt(i, tmpFinal);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  let lastPalette;
  function updateSeason(state) {
    trunkMat.color.copy(state.trunkColor);
    pMat.color.copy(state.particleColor);
    pMat.opacity = (simple ? state.weights[3] : 1) * state.particleAlpha * (1 - state.nightFactor * 0.25);
    pMat.size = state.weights[3] > 0.35 ? 1.85 : 1.35;

    const key = [state.fromStyleKey, state.toStyleKey, state.styleT, ...state.weights].join('/');
    if (key === lastPalette) return;
    lastPalette = key;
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
