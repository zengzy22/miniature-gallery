import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildMiniatureGlobeData } from './earth-texture.js';

const DEFAULT_VIEW = { lat: 33.5, lon: 108 };
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)');
const RAD = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

export function pointOnEarth({ lat, lon }, radius = 1) {
  const latR = lat * RAD;
  const lonR = lon * RAD;
  return new THREE.Vector3(
    Math.cos(lonR) * Math.cos(latR),
    Math.sin(latR),
    -Math.sin(lonR) * Math.cos(latR)
  ).multiplyScalar(radius);
}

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

/**
 * Custom GLSL Ocean Shader:
 * - Soft porcelain-cerulean daylight water <-> deep obsidian-sapphire night observatory water
 * - Coastal aqua shelf glow + crisp narrow pale shoreline foam hugging every raised continent
 * - Delicate engraved 15-degree cartographic graticule lines
 * - Animated intermittent hand-sketched dry-brush ocean shimmer ripples
 */
function createOceanMaterial(oceanShelfMap) {
  const uniforms = {
    uShelfMap: { value: oceanShelfMap },
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.65, 0.52).normalize() },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uShelfMap;
      uniform float uTime;
      uniform float uNight;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float NdotL = dot(N, uSunDir);
        float softLit = smoothstep(-0.42, 0.95, NdotL);

        vec3 shelf = texture2D(uShelfMap, vUv).rgb;
        float shelfGlow = shelf.r;
        float shoreTrim = shelf.g;

        // Subtle organic ocean depth variation
        float depthNoise = vnoise(vUv * vec2(26.0, 13.0) + vec2(0.4, 0.2));

        // Daylight porcelain-slate ocean vs Night deep-sea observatory ocean
        vec3 dayDeep = vec3(0.32, 0.56, 0.70);
        vec3 dayMid = vec3(0.45, 0.69, 0.79);
        vec3 dayShelf = vec3(0.62, 0.84, 0.87);
        vec3 dayFoam = vec3(0.90, 0.96, 0.97);

        vec3 nightDeep = vec3(0.045, 0.115, 0.185);
        vec3 nightMid = vec3(0.085, 0.195, 0.295);
        vec3 nightShelf = vec3(0.16, 0.42, 0.52);
        vec3 nightFoam = vec3(0.44, 0.76, 0.82);

        vec3 cDeep = mix(dayDeep, nightDeep, uNight);
        vec3 cMid = mix(dayMid, nightMid, uNight);
        vec3 cShelf = mix(dayShelf, nightShelf, uNight);
        vec3 cFoam = mix(dayFoam, nightFoam, uNight);

        vec3 col = mix(cDeep, cMid, 0.35 + depthNoise * 0.45);
        col = mix(col, cShelf, smoothstep(0.08, 0.82, shelfGlow) * 0.72);

        // Gentle animated coastal micro-wave pulse
        float wave = sin(shelfGlow * 18.0 - uTime * 2.1) * 0.5 + 0.5;
        float coastalRipple = smoothstep(0.18, 0.78, shelfGlow) * (1.0 - smoothstep(0.78, 0.96, shelfGlow)) * wave;
        col = mix(col, cFoam, coastalRipple * 0.22 + shoreTrim * 0.46);

        // Delicate engraved cartographic 15-deg graticule lines
        vec2 gridCoord = vUv * vec2(24.0, 12.0);
        vec2 gDist = abs(fract(gridCoord - 0.5) - 0.5) / max(fwidth(gridCoord), vec2(0.002));
        float gLine = 1.0 - smoothstep(0.55, 1.45, min(gDist.x, gDist.y));
        float polarFade = smoothstep(0.03, 0.12, vUv.y) * smoothstep(0.97, 0.88, vUv.y);
        vec3 gratCol = mix(vec3(0.84, 0.93, 0.96), vec3(0.32, 0.66, 0.78), uNight);
        col = mix(col, gratCol, gLine * polarFade * (1.0 - shelfGlow * 0.7) * mix(0.11, 0.14, uNight));

        // Intermittent hand-sketched dry-brush open-ocean shimmer strokes
        float strokeA = vnoise(vec2(vUv.x * 110.0 + uTime * 0.35, vUv.y * 220.0));
        float strokeMask = smoothstep(0.68, 0.92, vnoise(vUv * vec2(18.0, 9.0) + vec2(uTime * 0.06, -uTime * 0.04)));
        float shimmer = smoothstep(0.74, 0.92, strokeA) * strokeMask * (1.0 - shelfGlow * 0.85);
        col += mix(vec3(0.11, 0.15, 0.16), vec3(0.07, 0.16, 0.21), uNight) * shimmer;

        // Soft warm-key / cool-shadow spherical illumination + silky Fresnel atmospheric edge
        vec3 shadowTint = mix(vec3(0.68, 0.79, 0.88), vec3(0.38, 0.52, 0.68), uNight);
        vec3 litTint = mix(vec3(1.06, 1.03, 0.97), vec3(1.04, 1.08, 1.14), uNight);
        col *= mix(shadowTint, litTint, softLit);

        float fresnel = pow(1.0 - NdotV, 2.8);
        vec3 rimCol = mix(vec3(0.84, 0.94, 0.98), vec3(0.24, 0.64, 0.82), uNight);
        col = mix(col, rimCol, fresnel * mix(0.42, 0.52, uNight));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return { mat, uniforms };
}

/**
 * Outer Rayleigh Atmospheric Rim-Glow Halo Shell
 */
function createAtmosphereHalo() {
  const uniforms = {
    uNight: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uNight;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 V = normalize(cameraPosition - vPosW);
        // On BackSide sphere, dot(-N, V) is 0 at outer silhouette edge and peaks toward globe limb -> ZERO hard ring!
        float limb = clamp(dot(-normalize(vNormalW), V), 0.0, 1.0);
        float glow = pow(limb, 3.6);
        vec3 dayGlow = vec3(0.68, 0.87, 0.96);
        vec3 nightGlow = vec3(0.24, 0.68, 0.90);
        vec3 col = mix(dayGlow, nightGlow, uNight);
        gl_FragColor = vec4(col, glow * mix(0.32, 0.65, uNight));
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.18, 64, 40), mat);
  return { mesh, uniforms };
}

/**
 * Scatter ~950 Chunky Low-Poly Miniature Trees onto forest biomes of the raised continents!
 */
function buildMiniatureTrees(globeData, locations) {
  const rand = mulberry32(20261209);
  const SAMPLES = 7200;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const placed = [];

  for (let i = 0; i < SAMPLES && placed.length < 1550; i++) {
    const y = 1 - ((i + 0.5) / SAMPLES) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = goldenAngle * i + (rand() - 0.5) * 0.07;
    const nx = Math.cos(th) * r;
    const nz = Math.sin(th) * r;
    const latRad = Math.asin(THREE.MathUtils.clamp(y, -1, 1));
    const lonRad = Math.atan2(-nz, nx);

    const suit = globeData.sampleForest(latRad, lonRad);
    if (suit < 0.20 || rand() > suit * 0.95) continue;

    // Keep clear radius around the 5 hero architectural beacons
    const latDeg = (latRad * 180) / Math.PI;
    const lonDeg = (lonRad * 180) / Math.PI;
    let nearLandmark = false;
    for (const loc of locations) {
      if (Math.hypot(latDeg - loc.lat, lonDeg - loc.lon) < 3.4) {
        nearLandmark = true;
        break;
      }
    }
    if (nearLandmark) continue;

    const elev = globeData.sampleElevation(latRad, lonRad);
    if (elev < 0.018) continue;

    placed.push({
      dir: new THREE.Vector3(nx, y, nz).normalize(),
      radius: 0.992 + elev,
      scale: 0.0056 + rand() * 0.0046,
      isPine: Math.abs(latDeg) > 42 && rand() < 0.42,
      hueShift: rand(),
    });
  }

  const group = new THREE.Group();
  const pines = placed.filter((t) => t.isPine);
  const broads = placed.filter((t) => !t.isPine);

  const treeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.91,
    metalness: 0.0,
    flatShading: true,
  });

  const pineGeo = new THREE.ConeGeometry(0.76, 1.85, 5);
  pineGeo.translate(0, 0.86, 0);
  const broadGeo = new THREE.IcosahedronGeometry(0.92, 0);
  broadGeo.translate(0, 0.78, 0);

  const palette = [
    new THREE.Color('#5a8652'),
    new THREE.Color('#6f9b5e'),
    new THREE.Color('#86ae69'),
    new THREE.Color('#4c7549'),
    new THREE.Color('#97b56b'),
  ];

  const dummy = new THREE.Object3D();
  const qAlign = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();

  const populate = (items, geo) => {
    if (!items.length) return;
    const inst = new THREE.InstancedMesh(geo, treeMat, items.length);
    inst.castShadow = false;
    inst.receiveShadow = true;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.copy(it.dir).multiplyScalar(it.radius - 0.001);
      qAlign.setFromUnitVectors(UP, it.dir);
      qSpin.setFromAxisAngle(UP, it.hueShift * Math.PI * 2);
      dummy.quaternion.copy(qAlign).multiply(qSpin);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, palette[Math.floor(it.hueShift * palette.length) % palette.length]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
  };

  populate(pines, pineGeo);
  populate(broads, broadGeo);
  return group;
}

/**
 * Handcrafted 3D Miniature Architectural Beacons perched at each of the 5 real-world coordinates!
 */
function buildLandmarkBeacons(locations, globeData) {
  const group = new THREE.Group();
  const beaconMap = new Map();
  const hitTargets = [];

  for (const loc of locations) {
    const latR = loc.lat * RAD;
    const lonR = loc.lon * RAD;
    const dir = pointOnEarth(loc, 1).normalize();
    const elev = globeData.sampleElevation(latR, lonR);
    const surfR = 0.992 + Math.max(0.024, elev);

    const anchor = new THREE.Group();
    anchor.position.copy(dir).multiplyScalar(surfR);
    anchor.quaternion.setFromUnitVectors(UP, dir);

    const accent = new THREE.Color(loc.color);
    const pedMat = new THREE.MeshStandardMaterial({
      color: '#f4efe4',
      roughness: 0.85,
      metalness: 0.0,
      flatShading: true,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.35,
      roughness: 0.65,
      flatShading: true,
    });

    // Delicate miniature exhibition plinth disc
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.005, 12), pedMat);
    plinth.position.y = 0.002;
    anchor.add(plinth);

    // Animated expanding pulse ring hugging the globe
    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.019, 0.025, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.003;
    anchor.add(ring);

    // Recognizable tiny architectural sculpture unique to each destination!
    const model = new THREE.Group();
    model.position.y = 0.004;

    if (loc.slug === 'westlake') {
      // Miniature 3-tier golden-bronze Leifeng Pagoda
      const roofM = new THREE.MeshStandardMaterial({ color: '#9c6737', roughness: 0.86, flatShading: true });
      const bodyM = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.88, flatShading: true });
      for (let t = 0; t < 3; t++) {
        const s = 1 - t * 0.22;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.006 * s, 0.007 * s, 0.008, 6), bodyM);
        b.position.y = 0.004 + t * 0.010;
        const r = new THREE.Mesh(new THREE.ConeGeometry(0.012 * s, 0.006, 6), roofM);
        r.position.y = 0.009 + t * 0.010;
        model.add(b, r);
      }
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.0022, 0.010, 5), accentMat);
      finial.position.y = 0.036;
      model.add(finial);
    } else if (loc.slug === 'badaling') {
      // Miniature Great Wall beacon watchtower
      const stoneM = new THREE.MeshStandardMaterial({ color: '#cfc4b2', roughness: 0.90, flatShading: true });
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.022, 0.016), stoneM);
      tower.position.y = 0.011;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.005, 0.019), accentMat);
      cap.position.y = 0.024;
      model.add(tower, cap);
    } else if (loc.slug === 'tiantan') {
      // Miniature circular cobalt-blue Qinian Hall
      const blueM = new THREE.MeshStandardMaterial({ color: '#2b6199', roughness: 0.82, flatShading: true });
      const redM = new THREE.MeshStandardMaterial({ color: '#a83c34', roughness: 0.88, flatShading: true });
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.0085, 0.010, 10), redM);
      wall.position.y = 0.005;
      const r1 = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.008, 10), blueM);
      r1.position.y = 0.013;
      const r2 = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.009, 10), blueM);
      r2.position.y = 0.021;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), accentMat);
      tip.position.y = 0.028;
      model.add(wall, r1, r2, tip);
    } else if (loc.slug === 'tsinghua') {
      // Miniature Tsinghua Marble Old Gate (二校门)
      const marbM = new THREE.MeshStandardMaterial({ color: '#f0ece4', roughness: 0.88, flatShading: true });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, 0.0045), marbM);
      pL.position.set(-0.008, 0.009, 0);
      const pR = pL.clone();
      pR.position.x = 0.008;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.006, 0.0055), marbM);
      beam.position.y = 0.020;
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.005, 0.006), accentMat);
      crest.position.y = 0.025;
      model.add(pL, pR, beam, crest);
    } else if (loc.slug === 'uummannaq') {
      // Twin-lobed Heart Mountain + Greenlandic crimson cabin & ice spire
      const gneissM = new THREE.MeshStandardMaterial({ color: '#8a7a72', roughness: 0.90, flatShading: true });
      const iceM = new THREE.MeshStandardMaterial({ color: '#dff5ff', roughness: 0.80, flatShading: true });
      const redCabinM = new THREE.MeshStandardMaterial({ color: '#c43e32', roughness: 0.86, flatShading: true });
      const peakL = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.026, 5), gneissM);
      peakL.position.set(-0.0045, 0.013, -0.002);
      peakL.rotation.z = 0.14;
      const peakR = new THREE.Mesh(new THREE.ConeGeometry(0.0085, 0.024, 5), gneissM);
      peakR.position.set(0.0045, 0.012, -0.002);
      peakR.rotation.z = -0.14;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.006, 0.006), redCabinM);
      cabin.position.set(-0.003, 0.003, 0.006);
      const berg = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.014, 4), iceM);
      berg.position.set(0.006, 0.007, 0.006);
      model.add(peakL, peakR, cabin, berg);
    } else if (loc.slug === 'gasadalur') {
      // Basalt sea cliff block + turquoise plunging Múlafossur waterfall + turf-roof cottage
      const basaltM = new THREE.MeshStandardMaterial({ color: '#4c5258', roughness: 0.92, flatShading: true });
      const turfM = new THREE.MeshStandardMaterial({ color: '#5b8f47', roughness: 0.88, flatShading: true });
      const fallM = new THREE.MeshStandardMaterial({ color: '#b8f0f8', emissive: '#58b8d0', emissiveIntensity: 0.25, roughness: 0.75, flatShading: true });
      const cliff = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.014, 0.016), basaltM);
      cliff.position.y = 0.007;
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.003, 0.016), turfM);
      lawn.position.y = 0.015;
      const fall = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.015, 0.002), fallM);
      fall.position.set(0, 0.0075, 0.0085);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.006, 4), accentMat);
      roof.position.set(-0.004, 0.020, -0.002);
      roof.rotation.y = Math.PI / 4;
      model.add(cliff, lawn, fall, roof);
    } else if (loc.slug === 'baoshan') {
      // Giant Mushroom Rock Monolith + Naxi courtyard house crown
      const rockM = new THREE.MeshStandardMaterial({ color: '#8c7e70', roughness: 0.91, flatShading: true });
      const roofM = new THREE.MeshStandardMaterial({ color: '#4c545c', roughness: 0.88, flatShading: true });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.0085, 0.014, 7), rockM);
      stem.position.y = 0.007;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0125, 0.005, 8), rockM);
      cap.position.y = 0.016;
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.006, 0.009), accentMat);
      house.position.y = 0.021;
      const naxiRoof = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.006, 4), roofM);
      naxiRoof.position.y = 0.026;
      naxiRoof.rotation.y = Math.PI / 4;
      model.add(stem, cap, house, naxiRoof);
    } else if (loc.slug === 'misfat') {
      // Omani mudbrick watchtower (Hissen Al-Misfah) + emerald oasis date palm
      const saroojM = new THREE.MeshStandardMaterial({ color: '#c68252', roughness: 0.90, flatShading: true });
      const palmM = new THREE.MeshStandardMaterial({ color: '#3b7e3a', roughness: 0.86, flatShading: true });
      const trunkM = new THREE.MeshStandardMaterial({ color: '#6e523b', roughness: 0.92, flatShading: true });
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0075, 0.022, 8), saroojM);
      tower.position.set(-0.004, 0.011, 0);
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.013, 0.009), accentMat);
      house.position.set(0.003, 0.0065, -0.003);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0018, 0.016, 5), trunkM);
      trunk.position.set(0.006, 0.008, 0.005);
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.0055, 0), palmM);
      crown.scale.set(1.2, 0.65, 1.2);
      crown.position.set(0.006, 0.017, 0.005);
      model.add(tower, house, trunk, crown);
    } else {
      // Miniature slender ivory Washington Monument obelisk
      const ivM = new THREE.MeshStandardMaterial({ color: '#ede7dc', roughness: 0.88, flatShading: true });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0054, 0.036, 4), ivM);
      shaft.position.y = 0.018;
      shaft.rotation.y = Math.PI / 4;
      const pyra = new THREE.Mesh(new THREE.ConeGeometry(0.0029, 0.007, 4), accentMat);
      pyra.position.y = 0.039;
      pyra.rotation.y = Math.PI / 4;
      model.add(shaft, pyra);
    }

    anchor.add(model);

    // Invisible generous click/tap hit sphere so users can tap 3D beacons directly on the globe!
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 8, 6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitSphere.position.y = 0.022;
    hitSphere.userData = { slug: loc.slug };
    anchor.add(hitSphere);
    hitTargets.push(hitSphere);

    group.add(anchor);
    beaconMap.set(loc.slug, {
      anchor,
      model,
      ring,
      ringMat,
      accentMat,
      phase: Math.random() * Math.PI * 2,
      surfacePoint: dir.clone().multiplyScalar(surfR + 0.038),
    });
  }

  return { group, beaconMap, hitTargets };
}

/**
 * Delicate Glowing Great-Circle Voyage Arcs connecting the destinations + drifting luminous pearls!
 */
function buildVoyageArcs(locations, globeData) {
  const group = new THREE.Group();
  const bySlug = Object.fromEntries(locations.map((l) => [l.slug, l]));
  const pairs = [
    ['westlake', 'tiantan'],
    ['tiantan', 'washington'],
  ];

  const arcMats = [];
  const motes = [];
  const moteGeo = new THREE.SphereGeometry(0.0065, 10, 8);

  for (let idx = 0; idx < pairs.length; idx++) {
    const a = bySlug[pairs[idx][0]];
    const b = bySlug[pairs[idx][1]];
    if (!a || !b) continue;

    const va = pointOnEarth(a, 1).normalize();
    const vb = pointOnEarth(b, 1).normalize();
    const angle = va.angleTo(vb);
    const lift = Math.min(0.24, 0.06 + angle * 0.10);
    const steps = 64;
    const pts = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const p = new THREE.Vector3().copy(va).lerp(vb, t).normalize();
      const arcR = 1.026 + Math.sin(t * Math.PI) * lift;
      pts.push(p.multiplyScalar(arcR));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.0016, 6, false);
    const mat = new THREE.MeshBasicMaterial({
      color: '#fff4dc',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    arcMats.push(mat);
    group.add(new THREE.Mesh(tubeGeo, mat));

    const moteMat = new THREE.MeshBasicMaterial({
      color: '#fff9ea',
      transparent: true,
      opacity: 0.85,
    });
    const mote = new THREE.Mesh(moteGeo, moteMat);
    group.add(mote);
    motes.push({
      mesh: mote,
      mat: moteMat,
      curve,
      t: idx * 0.33,
      speed: 0.075 + idx * 0.015,
    });
  }

  return { group, arcMats, motes };
}

/**
 * 26 Sculpted Translucent Ethereal Mist Clouds drifting smoothly around the globe!
 */
function buildEtherealGlobeClouds() {
  const group = new THREE.Group();
  const rand = mulberry32(8842);

  const cloudUniforms = {
    uNight: { value: 0 },
  };
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vNormW;
      varying vec3 vPosW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uNight;
      varying vec3 vNormW;
      varying vec3 vPosW;
      void main() {
        vec3 N = normalize(vNormW);
        vec3 V = normalize(cameraPosition - vPosW);
        float edge = pow(clamp(dot(N, V), 0.0, 1.0), 0.65);
        vec3 dayC = vec3(0.97, 0.985, 0.995);
        vec3 nightC = vec3(0.42, 0.56, 0.68);
        vec3 col = mix(dayC, nightC, uNight);
        gl_FragColor = vec4(col, edge * mix(0.56, 0.34, uNight));
      }
    `,
  });

  const puffGeo = new THREE.SphereGeometry(1, 14, 10);
  const puffSpecs = [
    [-0.58, -0.02, 0.56],
    [0, 0.14, 0.78],
    [0.62, 0.0, 0.50],
    [0.18, -0.26, 0.48],
  ];

  const clusters = [];
  for (let i = 0; i < 26; i++) {
    const lat = (rand() - 0.5) * 130;
    const lon = -180 + (i / 26) * 360 + (rand() - 0.5) * 14;
    const size = 0.036 + rand() * 0.028;
    const alt = 1.088 + rand() * 0.026;

    const cluster = new THREE.Group();
    const pos = pointOnEarth({ lat, lon }, alt);
    cluster.position.copy(pos);
    cluster.quaternion.setFromUnitVectors(UP, pos.clone().normalize());

    for (const [px, pz, sc] of puffSpecs) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.scale.set(size * sc * 1.15, size * sc * 0.34, size * sc * 0.74);
      puff.position.set(px * size, 0, pz * size);
      cluster.add(puff);
    }
    group.add(cluster);
    clusters.push({ cluster, lat, lon, alt, drift: 0.45 + rand() * 0.55 });
  }

  return { group, clusters, cloudUniforms };
}

/**
 * Subtle 3D Twinkling Starfield (fades in smoothly in Night Observatory mood!)
 */
function buildStarfield() {
  const rand = mulberry32(4242);
  const COUNT = 520;
  const positions = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const r = 7.5 + rand() * 8.5;
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const sr = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = Math.cos(th) * sr * r;
    positions[i * 3 + 1] = u * r;
    positions[i * 3 + 2] = Math.sin(th) * sr * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: '#dceeff',
    size: 0.048,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  return { points, mat };
}

// Dynamic screen-space coordinate clustering (NO leader lines, NO always-on name clutter!)
function updateCoordinatePins(markers, camera, width, height, selectedSlug, clusterUI) {
  const viewNormal = camera.position.clone().normalize();
  const horizonDot = 1 / Math.max(1.2, camera.position.length()) + 0.04;

  // 1. Project all front-hemisphere coordinates
  const visible = [];
  for (const m of markers) {
    m.element.classList.remove('visible');
    m.button.tabIndex = -1;
    if (!m.point) continue;
    const facing = m.point.clone().normalize().dot(viewNormal);
    if (facing < horizonDot) continue;
    const proj = m.point.clone().project(camera);
    const x = (proj.x + 1) * width * 0.5;
    const y = (1 - proj.y) * height * 0.5;
    if (x < -20 || x > width + 20 || y < -20 || y > height + 20) continue;
    visible.push({ marker: m, x, y });
  }

  // 2. Group tightly spaced coordinates (e.g. Beijing's 3 spots) into a clean expandable cluster
  const CLUSTER_PX = 38;
  const visited = new Set();
  const clusters = [];
  for (let i = 0; i < visible.length; i++) {
    if (visited.has(i)) continue;
    const group = [visible[i]];
    visited.add(i);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (let j = 0; j < visible.length; j++) {
        if (visited.has(j)) continue;
        const near = group.some(
          (g) => Math.hypot(g.x - visible[j].x, g.y - visible[j].y) < CLUSTER_PX
        );
        if (near) {
          group.push(visible[j]);
          visited.add(j);
          expanded = true;
        }
      }
    }
    clusters.push(group);
  }

  // 3. Position single coordinate jewels & update multi-item cluster orb(s)
  const activeMultiClusters = [];
  for (const group of clusters) {
    if (group.length === 1) {
      const { marker, x, y } = group[0];
      marker.element.classList.add('visible');
      marker.button.tabIndex = 0;
      marker.element.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    } else {
      let sx = 0;
      let sy = 0;
      for (const g of group) {
        sx += g.x;
        sy += g.y;
      }
      const cx = sx / group.length;
      const cy = sy / group.length;
      const items = group.map((g) => g.marker);
      const hasSelected = items.some((it) => it.slug === selectedSlug);
      const key = items
        .map((it) => it.slug)
        .sort()
        .join(',');
      activeMultiClusters.push({ key, x: cx, y: cy, items, hasSelected });
    }
  }

  if (clusterUI) {
    clusterUI.render(activeMultiClusters, width, height);
  }
}

export function createGlobe(container, markers, { onSelect, onDragStart, clusterUI, initialNight = false } = {}) {
  const globeData = buildMiniatureGlobeData();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return {
      focus() {},
      reset() {},
      setNightMode() {},
      departZoom() {},
    };
  }

  const isTouch =
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    navigator.maxTouchPoints > 0;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);

  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  globeData.landMap.anisotropy = maxAniso;
  globeData.oceanShelfMap.anisotropy = maxAniso;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.copy(pointOnEarth(DEFAULT_VIEW, 3.85));

  // Warm-Key / Cool-Shadow Studio Diorama Lighting (attached to camera for balanced reading at every longitude!)
  const hemiLight = new THREE.HemisphereLight('#eef7ff', '#6c8b78', 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff2da', 2.45);
  keyLight.position.set(-3.2, 3.8, 4.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 14;
  keyLight.shadow.camera.left = -1.6;
  keyLight.shadow.camera.right = 1.6;
  keyLight.shadow.camera.top = 1.6;
  keyLight.shadow.camera.bottom = -1.6;
  keyLight.shadow.bias = -0.0008;
  keyLight.shadow.normalBias = 0.015;

  const rimFillLight = new THREE.DirectionalLight('#a8d8f6', 0.68);
  rimFillLight.position.set(3.4, -1.2, -2.5);

  camera.add(keyLight, rimFillLight);
  scene.add(camera);

  // Master Planetary Assembly
  const planetGroup = new THREE.Group();
  scene.add(planetGroup);

  // 1. Custom GLSL Porcelain/Deep-Sea Ocean Sphere (r = 1.000)
  const { mat: oceanMat, uniforms: oceanUniforms } = createOceanMaterial(globeData.oceanShelfMap);
  const oceanMesh = new THREE.Mesh(new THREE.SphereGeometry(1.0, 128, 64), oceanMat);
  oceanMesh.receiveShadow = true;
  planetGroup.add(oceanMesh);

  // 2. Real 3D Sculpted Continent Relief Mesh (physically displaced vertices casting shadows!)
  const landGeo = new THREE.SphereGeometry(1.0, 240, 120);
  const posAttr = landGeo.attributes.position;
  const vTmp = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    vTmp.fromBufferAttribute(posAttr, i).normalize();
    const latR = Math.asin(THREE.MathUtils.clamp(vTmp.y, -1, 1));
    const lonR = Math.atan2(-vTmp.z, vTmp.x);
    const elev = globeData.sampleElevation(latR, lonR);
    const r = 0.992 + elev;
    posAttr.setXYZ(i, vTmp.x * r, vTmp.y * r, vTmp.z * r);
  }
  posAttr.needsUpdate = true;
  landGeo.computeVertexNormals();

  const landMat = new THREE.MeshStandardMaterial({
    map: globeData.landMap,
    emissiveMap: globeData.nightLightsMap,
    emissive: new THREE.Color('#ffbe66'),
    emissiveIntensity: 0,
    roughness: 0.91,
    metalness: 0.0,
  });
  const landMesh = new THREE.Mesh(landGeo, landMat);
  landMesh.castShadow = true;
  landMesh.receiveShadow = true;
  planetGroup.add(landMesh);

  // 3. ~950 Instanced 3D Low-Poly Miniature Trees
  const treesGroup = buildMiniatureTrees(globeData, markers);
  planetGroup.add(treesGroup);

  // 4. 5 Handcrafted 3D Architectural Landmark Beacons
  const { group: beaconsGroup, beaconMap, hitTargets } = buildLandmarkBeacons(markers, globeData);
  planetGroup.add(beaconsGroup);

  for (const m of markers) {
    const b = beaconMap.get(m.slug);
    m.point = b ? b.surfacePoint.clone() : pointOnEarth(m, 1.045);
  }

  // 5. Delicate Great-Circle Voyage Arcs + Drifting Luminous Pearls
  const { group: arcsGroup, arcMats, motes } = buildVoyageArcs(markers, globeData);
  planetGroup.add(arcsGroup);

  // 6. 26 Ethereal Translucent Fresnel Mist Clouds
  const { group: cloudsGroup, clusters: cloudClusters, cloudUniforms } = buildEtherealGlobeClouds();
  planetGroup.add(cloudsGroup);

  // 7. Atmospheric Rayleigh Rim-Glow Halo + Subtle Night Starfield
  const { mesh: haloMesh, uniforms: haloUniforms } = createAtmosphereHalo();
  scene.add(haloMesh);

  const { points: starsPoints, mat: starsMat } = buildStarfield();
  scene.add(starsPoints);

  // Smooth Mobile-Ready OrbitControls
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = isTouch ? 0.085 : 0.065;
  controls.enablePan = false;
  controls.rotateSpeed = isTouch ? 1.12 : 0.56;
  controls.zoomSpeed = isTouch ? 1.45 : 0.68;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = Math.PI - 0.22;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_ROTATE,
  };

  // Prevent 2-finger -> 1-finger lift-off snap flick on mobile touchscreens
  let hadMulti = false;
  let guardTimer = null;
  const dom = renderer.domElement;
  dom.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length >= 2) {
        hadMulti = true;
        if (guardTimer) {
          clearTimeout(guardTimer);
          guardTimer = null;
        }
        controls.enableRotate = true;
      }
    },
    { passive: true }
  );
  dom.addEventListener(
    'touchend',
    (e) => {
      if (hadMulti && e.touches.length === 1) {
        controls.enableRotate = false;
        if (guardTimer) clearTimeout(guardTimer);
        guardTimer = setTimeout(() => {
          controls.enableRotate = true;
          guardTimer = null;
        }, 150);
      }
      if (e.touches.length === 0) {
        hadMulti = false;
        if (guardTimer) {
          clearTimeout(guardTimer);
          guardTimer = null;
        }
        controls.enableRotate = true;
      }
    },
    { passive: true }
  );

  // Direct click/tap raycast on 3D landmark beacons!
  const raycaster = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  dom.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  dom.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) return;
    const rect = dom.getBoundingClientRect();
    ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ptr, camera);
    const hits = raycaster.intersectObjects(hitTargets, false);
    if (hits.length > 0 && hits[0].object.userData?.slug) {
      const slug = hits[0].object.userData.slug;
      if (clusterUI?.tryOpenForSlug(slug)) return;
      if (onSelect) {
        const loc = markers.find((m) => m.slug === slug);
        if (loc) onSelect(loc);
      }
    }
  });

  let width = 0;
  let height = 0;
  let restingDistance = 3.85;
  let selectedSlug = null;
  let motion = null;
  let userInteracted = false;
  let nightTarget = initialNight ? 1 : 0;
  let nightCurrent = nightTarget;

  function applyAtmosphereMood(night) {
    oceanUniforms.uNight.value = night;
    haloUniforms.uNight.value = night;
    cloudUniforms.uNight.value = night;
    landMat.emissiveIntensity = night * 1.45;
    starsMat.opacity = night * 0.72;

    hemiLight.intensity = THREE.MathUtils.lerp(1.18, 0.56, night);
    keyLight.intensity = THREE.MathUtils.lerp(2.48, 1.55, night);
    keyLight.color.set('#fff2da').lerp(new THREE.Color('#c8e4ff'), night * 0.55);
    rimFillLight.intensity = THREE.MathUtils.lerp(0.68, 0.92, night);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(1.04, 1.08, night);

    for (const m of arcMats) {
      m.opacity = THREE.MathUtils.lerp(0.28, 0.44, night);
      m.color.set('#fff4dc').lerp(new THREE.Color('#8be2f6'), night * 0.45);
    }
  }
  applyAtmosphereMood(nightCurrent);

  function moveCameraTo(location, distanceScale = 0.96, instant = false, duration = 840, opts = {}) {
    const from = camera.position.clone().normalize();
    const to = pointOnEarth(location, 1).normalize();
    const targetDistance = opts.absoluteDist ?? restingDistance * distanceScale;
    const targetFov = opts.targetFov ?? 34;
    if (instant || REDUCED_MOTION.matches) {
      motion = null;
      camera.position.copy(to).multiplyScalar(targetDistance);
      if (camera.fov !== targetFov) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    } else {
      motion = {
        from,
        rotation: new THREE.Quaternion().setFromUnitVectors(from, to),
        startDist: camera.position.length(),
        targetDist: targetDistance,
        startFov: camera.fov,
        targetFov,
        diveEase: Boolean(opts.diveEase),
        start: performance.now(),
        duration,
      };
    }
  }

  function updateSize() {
    const rect = container.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    const aspect = width / height;
    const prevRest = restingDistance;
    const curRatio = camera.position.length() / Math.max(0.1, prevRest);

    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    // Frame the sculpted globe heroically with generous top & bottom museum breathing room!
    if (aspect < 0.85) {
      restingDistance = 4.35 / Math.max(0.56, aspect * 1.12);
    } else if (aspect < 1.2) {
      restingDistance = 4.55;
    } else {
      restingDistance = 4.35;
    }
    // Gently elevate the globe above the bottom Liquid Glass dock using optical lens shift!
    const yShift = Math.round(height * (aspect < 0.85 ? 0.045 : 0.055));
    camera.setViewOffset(width, height, 0, yShift, width, height);

    controls.minDistance = restingDistance * 0.62;
    controls.maxDistance = restingDistance * 1.55;
    camera.position.setLength(restingDistance * THREE.MathUtils.clamp(curRatio, 0.68, 1.45));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.75 : 2));
    renderer.setSize(width, height, false);
  }

  new ResizeObserver(updateSize).observe(container);
  updateSize();

  controls.addEventListener('start', () => {
    motion = null;
    userInteracted = true;
    onDragStart?.();
  });

  // Smooth continuous 60fps animation loop (drifting clouds, pulsing beacons, voyage pearls, ocean shimmer!)
  const timer = new THREE.Timer();
  timer.connect(document);
  const sunWorldDir = new THREE.Vector3();

  function animate(now) {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const elapsed = timer.getElapsed();

    // Smooth day/night exhibition mood cross-fade
    if (Math.abs(nightCurrent - nightTarget) > 0.001) {
      nightCurrent += (nightTarget - nightCurrent) * Math.min(1, dt * 4.5);
      applyAtmosphereMood(nightCurrent);
    }

    // Update ocean shimmer & sun direction in world space
    oceanUniforms.uTime.value = elapsed;
    sunWorldDir.copy(keyLight.position).applyQuaternion(camera.quaternion).normalize();
    oceanUniforms.uSunDir.value.copy(sunWorldDir);

    // Camera flight / atmospheric warp-dive interpolation
    if (motion) {
      const t = THREE.MathUtils.clamp((now - motion.start) / motion.duration, 0, 1);
      // Standard flights use smooth ease-out; shuttle dives accelerate smoothly (cinematic plunge!)
      const rotEase = 1 - Math.pow(1 - t, 3);
      const distEase = motion.diveEase ? t * t * (2.2 - 1.2 * t) : rotEase;
      const turn = new THREE.Quaternion().slerp(motion.rotation, rotEase);
      camera.position
        .copy(motion.from)
        .applyQuaternion(turn)
        .multiplyScalar(THREE.MathUtils.lerp(motion.startDist, motion.targetDist, distEase));
      if (motion.startFov !== motion.targetFov) {
        camera.fov = THREE.MathUtils.lerp(motion.startFov, motion.targetFov, distEase);
        camera.updateProjectionMatrix();
      }
      if (t >= 1) motion = null;
    } else if (!userInteracted && !REDUCED_MOTION.matches) {
      // Ultra-gentle contemplative breathing rotation before user grabs the globe
      camera.position.applyAxisAngle(UP, dt * 0.032);
    }

    // Gently orbit translucent mist clouds
    if (!REDUCED_MOTION.matches) {
      for (const c of cloudClusters) {
        c.lon += dt * c.drift;
        const p = pointOnEarth({ lat: c.lat, lon: c.lon }, c.alt);
        c.cluster.position.copy(p);
        c.cluster.quaternion.setFromUnitVectors(UP, p.clone().normalize());
      }
      starsPoints.rotation.y = elapsed * 0.008;
    }

    // Animate 5 architectural beacons + expanding ripple rings
    for (const [slug, b] of beaconMap.entries()) {
      const isSelected = slug === selectedSlug;
      const targetScale = isSelected ? 1.38 : 1.0;
      const s = THREE.MathUtils.lerp(b.model.scale.x, targetScale, Math.min(1, dt * 8));
      b.model.scale.setScalar(s);
      b.accentMat.emissiveIntensity = isSelected ? 0.95 + Math.sin(elapsed * 4.0) * 0.25 : 0.32;

      const cycle = ((elapsed * (isSelected ? 0.65 : 0.38) + b.phase) % 1);
      b.ring.scale.setScalar(0.85 + cycle * (isSelected ? 2.4 : 1.55));
      b.ringMat.opacity = (1 - cycle) * (isSelected ? 0.78 : 0.38);
    }

    // Animate luminous pearls gliding along great-circle voyage arcs
    for (const m of motes) {
      m.t = (m.t + dt * m.speed) % 1;
      m.curve.getPointAt(m.t, m.mesh.position);
      const edgeFade = Math.sin(m.t * Math.PI);
      m.mat.opacity = edgeFade * THREE.MathUtils.lerp(0.75, 0.95, nightCurrent);
      m.mesh.scale.setScalar(0.7 + edgeFade * 0.5);
    }

    controls.update();
    renderer.render(scene, camera);
    updateCoordinatePins(markers, camera, width, height, selectedSlug, clusterUI);
  }

  renderer.setAnimationLoop(animate);

  return {
    focus(location, instant = false) {
      selectedSlug = location.slug;
      userInteracted = true;
      moveCameraTo(location, 0.96, instant, 820);
    },
    departZoom(location) {
      selectedSlug = location.slug;
      userInteracted = true;
      // Accelerating 3D warp-dive right into the destination beacon + subtle FOV speed stretch!
      moveCameraTo(location, 0.3, false, 640, {
        absoluteDist: 1.14,
        targetFov: 62,
        diveEase: true,
      });
    },
    reset() {
      userInteracted = false;
      moveCameraTo(DEFAULT_VIEW, 1.0, false, 820, { targetFov: 34 });
    },
    setNightMode(isNight) {
      nightTarget = isNight ? 1 : 0;
    },
  };
}
