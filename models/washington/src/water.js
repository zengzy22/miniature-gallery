import * as THREE from 'three';
import { WATER_LEVEL, getGroundHeight } from './terrain.js';

/**
 * Natural Depth-Blended Stylized Water Shader (ZERO harsh Voronoi wireframe!)
 * - Uses true analytical shore depth (`aDepth = WATER_LEVEL - groundHeight(x, z)`)
 *   so every curved shoreline, island, cove, and pool wall gets:
 *   1. Silky feathered transparency right along the wet shore (letting warm sandy shoals peek through)
 *   2. Smooth 3-tier color transition: shore aqua -> translucent shallows -> deep calm water
 *   3. Delicate, low-contrast breathing shore foam ripples hugging the exact contour
 *   4. Soft organic dappled light caustics & gentle monument reflections
 */
const WATER_VERTEX_SHADER = /* glsl */ `
  attribute float aDepth;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vDepth;

  void main() {
    vUv = uv;
    vDepth = aDepth;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShoreColor;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform float uDusk;
  uniform float uWinter;
  uniform float uIsPool;

  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vDepth;

  // Smooth value noise for organic painterly water movement
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.04 + vec2(17.1, 9.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Discard pixels firmly inland above water edge
    if (vDepth < -0.06) discard;

    vec2 wp = vWorldPos.xz;
    float t = uTime * 0.42;

    // Gentle organic flow noise
    float flow1 = fbm(wp * 0.14 + vec2(t * 0.45, -t * 0.28));
    float flow2 = fbm(wp * 0.27 - vec2(t * 0.32, t * 0.38));
    float softWave = (flow1 + flow2) * 0.5;

    // Normalize true water depth (0 = shore edge, 1 = deep center)
    float effectiveDepth = max(0.0, vDepth + (softWave - 0.5) * 0.09);
    float shallowT = smoothstep(0.02, 0.48, effectiveDepth);
    float deepT = smoothstep(0.32, 1.12, effectiveDepth);

    // 3-tier smooth natural water depth palette
    vec3 col = mix(uShoreColor, uShallowColor, shallowT);
    col = mix(col, uDeepColor, deepT);

    // Very soft painterly dappled water movement (subtle, zero hard polygon edges!)
    float dapple = smoothstep(0.38, 0.72, flow1 * 0.65 + flow2 * 0.45);
    col += (dapple - 0.5) * 0.055 * (1.0 - uDusk * 0.45);

    // Delicate breathing shore-contour ripple foam hugging coves, islands, and pool edges
    float shoreBand = smoothstep(0.01, 0.07, effectiveDepth) * (1.0 - smoothstep(0.09, 0.34, effectiveDepth));
    float ripplePhase = sin(effectiveDepth * 26.0 - uTime * 1.9 + flow1 * 4.2);
    float rippleMask = smoothstep(0.35, 0.88, ripplePhase) * shoreBand;

    // Soft continuous wet-edge foam highlight (turns into a frosty icy-white rim in Winter!)
    float edgeLip = smoothstep(-0.01, 0.045, effectiveDepth) * (1.0 - smoothstep(0.045, 0.14 + uWinter * 0.12, effectiveDepth));
    float totalFoam = clamp(edgeLip * (0.34 + uWinter * 0.42) + rippleMask * (0.28 - uWinter * 0.12), 0.0, 0.72) * (1.0 - uDusk * 0.42);
    col = mix(col, uFoamColor, totalFoam);

    // Subtle frosted winter ice sheen on calm pools & shores
    if (uWinter > 0.01) {
      float icePatch = smoothstep(0.32, 0.74, flow1 * 0.7 + (1.0 - shallowT) * 0.45);
      col = mix(col, uFoamColor, icePatch * uWinter * 0.24);
    }

    // Delicate sunlit micro-shimmer glints (fine, soft, natural water sparkle)
    float gl1 = fbm(wp * 0.72 + vec2(uTime * 0.55, -uTime * 0.25));
    float gl2 = fbm(wp * 1.35 - vec2(uTime * 0.38, uTime * 0.42));
    float shimmer = smoothstep(0.68, 0.86, gl1 * gl2 * 1.65) * smoothstep(0.16, 0.58, effectiveDepth);
    vec3 shimmerCol = mix(uFoamColor, vec3(0.95, 0.9, 0.82), uDusk);
    col = mix(col, shimmerCol, shimmer * (0.13 + uDusk * 0.24));

    // Soft twilight reflection glow across water center at dusk
    if (uDusk > 0.01) {
      float duskGlow = smoothstep(58.0, 6.0, length(wp - vec2(-16.0, 44.0))) * 0.11 * uDusk;
      col += vec3(0.28, 0.36, 0.55) * duskGlow;
    }

    // Gentle mirrored reflection of the Washington Monument in the Reflecting Pool!
    if (uIsPool > 0.5 && wp.x > -78.0) {
      float zCenter = 1.0 - smoothstep(0.0, 1.55, abs(wp.y) + (flow2 - 0.5) * 0.55);
      float xFade = smoothstep(-78.0, -37.0, wp.x);
      vec3 reflCol = mix(vec3(0.96, 0.94, 0.88), vec3(0.96, 0.78, 0.56), uDusk);
      col = mix(col, reflCol, zCenter * xFade * (0.2 + uDusk * 0.14));
    }

    // Feathered shore transparency: crystal-clear shallow rim blending softly into sandy bank!
    float alpha = mix(0.0, 0.92, smoothstep(-0.02, 0.36, vDepth));
    if (uIsPool > 0.5) {
      alpha = mix(0.62, 0.94, smoothstep(0.0, 0.45, vDepth));
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Computes an exact `aDepth` vertex attribute on a plane mesh placed at (cx, WATER_LEVEL, cz)
 */
function createDepthWaterGeometry(width, height, segX, segY, cx, cz, waterY, poolSpec = null) {
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const depths = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + cx;
    const wz = pos.getZ(i) + cz;

    if (poolSpec && poolSpec.type === 'rect') {
      // Smooth distance from inner rectangular granite basin walls
      const dx = Math.min(wx - poolSpec.minX, poolSpec.maxX - wx);
      const dz = Math.min(wz - poolSpec.minZ, poolSpec.maxZ - wz);
      const wallDist = Math.max(0, Math.min(dx, dz));
      depths[i] = Math.min(1.15, wallDist * 0.38);
    } else if (poolSpec && poolSpec.type === 'oval') {
      const nx = (wx - poolSpec.cx) / poolSpec.rx;
      const nz = (wz - poolSpec.cz) / poolSpec.rz;
      const r = Math.hypot(nx, nz);
      depths[i] = Math.max(0, (1.0 - r) * 1.15);
    } else {
      // Exact analytical water depth against real curved Tidal Basin terrain & islands!
      const gy = getGroundHeight(wx, wz);
      depths[i] = waterY - gy;
    }
  }

  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
  return geo;
}

export function buildWaterFeatures(scene) {
  const group = new THREE.Group();
  group.name = 'WaterFeatures';

  const makeWaterMat = (isPool) =>
    new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uShoreColor: { value: new THREE.Color('#8fe0d8') },
        uShallowColor: { value: new THREE.Color('#46b3cb') },
        uDeepColor: { value: new THREE.Color('#2276a6') },
        uFoamColor: { value: new THREE.Color('#f3fbff') },
        uDusk: { value: 0 },
        uWinter: { value: 0 },
        uIsPool: { value: isPool ? 1.0 : 0.0 },
      },
    });

  const materials = [];

  // 1. Lincoln Memorial Reflecting Pool (smooth rim-to-center depth + monument reflection)
  const poolMat = makeWaterMat(true);
  materials.push(poolMat);
  const poolGeo = createDepthWaterGeometry(61.4, 9.5, 64, 14, -65.5, 0, WATER_LEVEL + 0.14, {
    type: 'rect',
    minX: -96.2,
    maxX: -34.8,
    minZ: -4.75,
    maxZ: 4.75,
  });
  const reflectingPool = new THREE.Mesh(poolGeo, poolMat);
  reflectingPool.position.set(-65.5, WATER_LEVEL + 0.14, 0);
  reflectingPool.renderOrder = 2;
  group.add(reflectingPool);

  // 2. WWII Memorial Oval Fountain Basin
  const wwiiWaterMat = makeWaterMat(true);
  materials.push(wwiiWaterMat);
  const wwiiGeo = createDepthWaterGeometry(11.6, 9.2, 24, 24, -25, 0, WATER_LEVEL + 0.14, {
    type: 'oval',
    cx: -25,
    cz: 0,
    rx: 5.7,
    rz: 4.45,
  });
  // Clip oval cleanly via circle geometry with exact radial depth
  wwiiGeo.dispose();
  const ovalGeo = new THREE.CircleGeometry(5.65, 36);
  ovalGeo.rotateX(-Math.PI / 2);
  ovalGeo.scale(1.02, 1, 0.8);
  const oPos = ovalGeo.attributes.position;
  const oDepth = new Float32Array(oPos.count);
  for (let i = 0; i < oPos.count; i++) {
    const r = Math.hypot(oPos.getX(i) / 5.76, oPos.getZ(i) / 4.52);
    oDepth[i] = Math.max(0.05, (1.0 - r) * 1.15);
  }
  ovalGeo.setAttribute('aDepth', new THREE.BufferAttribute(oDepth, 1));
  const wwiiPool = new THREE.Mesh(ovalGeo, wwiiWaterMat);
  wwiiPool.position.set(-25, WATER_LEVEL + 0.14, 0);
  wwiiPool.renderOrder = 2;
  group.add(wwiiPool);

  // 3. Tidal Basin wide southern water sheet (finely subdivided for exact organic shore feathering!)
  const tidalMat = makeWaterMat(false);
  materials.push(tidalMat);
  const tidalGeo = createDepthWaterGeometry(220, 130, 148, 86, -32, 82, WATER_LEVEL);
  const tidalPlane = new THREE.Mesh(tidalGeo, tidalMat);
  tidalPlane.position.set(-32, WATER_LEVEL, 82);
  tidalPlane.renderOrder = 2;
  group.add(tidalPlane);

  // 3b. Capitol Reflecting Pool (x: 143..156, z: -7.0..7.0)
  const capPoolMat = makeWaterMat(true);
  materials.push(capPoolMat);
  const capPoolGeo = createDepthWaterGeometry(13.0, 14.0, 20, 20, 149.5, 0, WATER_LEVEL + 0.14, {
    type: 'rect',
    minX: 143.0,
    maxX: 156.0,
    minZ: -7.0,
    maxZ: 7.0,
  });
  const capPool = new THREE.Mesh(capPoolGeo, capPoolMat);
  capPool.position.set(149.5, WATER_LEVEL + 0.14, 0);
  capPool.renderOrder = 2;
  group.add(capPool);

  // 3c. Potomac River along the far western edge behind Lincoln Memorial
  const potomacMat = makeWaterMat(false);
  materials.push(potomacMat);
  const potomacGeo = createDepthWaterGeometry(120, 390, 64, 120, -172, 0, WATER_LEVEL);
  const potomac = new THREE.Mesh(potomacGeo, potomacMat);
  potomac.position.set(-172, WATER_LEVEL, 0);
  potomac.renderOrder = 2;
  group.add(potomac);

  // 4. Stylized Soft Fountain Water Puffs (WWII Memorial + Tidal Basin)
  const sprayMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f4f9fc'),
    emissive: new THREE.Color('#b8dcff'),
    emissiveIntensity: 0.12,
    roughness: 0.55,
    flatShading: true,
    transparent: true,
    opacity: 0.86,
  });

  const fountainPuffs = [];
  const puffLocations = [
    { x: -25, y: 0.1, z: 0, count: 6, r: 1.5, h: 1.32 },
    { x: -14, y: -0.15, z: 54, count: 4, r: 0.88, h: 1.1 },
    { x: -32, y: -0.15, z: 62, count: 3, r: 0.68, h: 0.88 },
  ];

  const puffGeo = new THREE.IcosahedronGeometry(0.4, 0);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#e6f5fa'),
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rippleRings = [];

  for (const f of puffLocations) {
    const centerPuff = new THREE.Mesh(puffGeo, sprayMat);
    centerPuff.position.set(f.x, f.y + f.h * 0.65, f.z);
    group.add(centerPuff);
    fountainPuffs.push({
      mesh: centerPuff,
      baseY: f.y + f.h * 0.55,
      amp: 0.22,
      phase: f.x * 0.3,
      baseScale: 1.0,
    });

    for (let i = 0; i < f.count; i++) {
      const a = (i / f.count) * Math.PI * 2;
      const p = new THREE.Mesh(puffGeo, sprayMat);
      p.position.set(f.x + Math.cos(a) * f.r, f.y + f.h * 0.32, f.z + Math.sin(a) * f.r);
      group.add(p);
      fountainPuffs.push({
        mesh: p,
        baseY: f.y + f.h * 0.28,
        amp: 0.14,
        phase: a + f.z * 0.2,
        baseScale: 0.58,
      });
    }

    const ring = new THREE.Mesh(new THREE.RingGeometry(f.r * 0.88, f.r * 1.06, 20), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(f.x, WATER_LEVEL + 0.17, f.z);
    ring.renderOrder = 3;
    group.add(ring);
    rippleRings.push({ mesh: ring, phase: f.x * 0.17 });
  }

  scene.add(group);

  return {
    group,
    update(elapsed, state) {
      const dusk = state.weights[2];
      const winter = state.weights[3];
      for (const m of materials) {
        m.uniforms.uTime.value = elapsed;
        m.uniforms.uShoreColor.value.copy(state.waterShore);
        m.uniforms.uShallowColor.value.copy(state.waterShallow);
        m.uniforms.uDeepColor.value.copy(state.waterDeep);
        m.uniforms.uFoamColor.value.copy(state.waterFoam);
        m.uniforms.uDusk.value = dusk;
        m.uniforms.uWinter.value = winter;
      }

      for (const fp of fountainPuffs) {
        const wave = Math.sin(elapsed * 4.0 + fp.phase);
        fp.mesh.position.y = fp.baseY + wave * fp.amp;
        const s = fp.baseScale * (0.92 + wave * 0.14);
        fp.mesh.scale.set(s, s * 1.22, s);
        fp.mesh.rotation.y = elapsed * 0.7 + fp.phase;
      }

      for (const rr of rippleRings) {
        const pulse = 0.88 + 0.2 * Math.sin(elapsed * 2.2 + rr.phase);
        rr.mesh.scale.set(pulse, pulse, 1);
      }

      ringMat.color.copy(state.waterFoam);
      ringMat.opacity = 0.34 - dusk * 0.16;
      sprayMat.emissiveIntensity = 0.12 + dusk * 0.36;
    },
  };
}
