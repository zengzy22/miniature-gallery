import * as THREE from 'three';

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
 * Ethereal High-Transparency Sculpted Mist Clouds drifting gently over West Lake!
 * - Soft feathered Fresnel edges + warm-sunlit crest / cool-mist underside (no solid cotton-ball look!)
 * - High transparency (~0.30-0.38 daytime) & NO harsh opaque black cloud shadows stamped onto the lake!
 */
export function buildDriftingClouds(scene, bounds = null, baseAlt = 88) {
  const b = bounds || { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };
  const safeMinX = b.minX + 90;
  const safeMaxX = b.maxX - 90;
  const safeMinZ = b.minZ + 80;
  const safeMaxZ = b.maxZ - 80;
  const group = new THREE.Group();
  group.userData.skipBoundaryFade = true;
  group.name = 'DriftingClouds';

  const rand = mulberry32(19840704);

  const cloudUniforms = {
    uTopColor: { value: new THREE.Color('#fffdf7') },
    uUnderColor: { value: new THREE.Color('#d2e3ed') },
    uOpacity: { value: 0.34 },
  };

  const cloudMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 1.0,
    metalness: 0.0,
    flatShading: false,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  // Soft volumetric mist shader: edge-feathered Fresnel alpha + warm sunlit top / cool misty belly!
  cloudMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCloudTop = cloudUniforms.uTopColor;
    shader.uniforms.uCloudUnder = cloudUniforms.uUnderColor;
    shader.uniforms.uCloudOp = cloudUniforms.uOpacity;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCloudWorldN;\nvarying vec3 vCloudViewN;\nvarying vec3 vCloudViewDir;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCloudWorldN = normalize(mat3(modelMatrix) * objectNormal);
         vCloudViewN = normalize(normalMatrix * objectNormal);
         vec4 mvP = modelViewMatrix * vec4(transformed, 1.0);
         vCloudViewDir = normalize(-mvP.xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uCloudTop;
         uniform vec3 uCloudUnder;
         uniform float uCloudOp;
         varying vec3 vCloudWorldN;
         varying vec3 vCloudViewN;
         varying vec3 vCloudViewDir;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float upT = smoothstep(-0.35, 0.72, vCloudWorldN.y);
           diffuseColor.rgb = mix(uCloudUnder, uCloudTop, upT);
           // Soft edge feathering so clouds feel like translucent silk mist rather than plastic blobs!
           float ndv = abs(dot(normalize(vCloudViewN), normalize(vCloudViewDir)));
           float edgeSoft = smoothstep(0.08, 0.78, ndv);
           diffuseColor.a = uCloudOp * (0.28 + 0.72 * edgeSoft);
         }`
      );
  };
  cloudMat.customProgramCacheKey = () => 'westlake-ethereal-clouds-v2';

  // Smooth, gently sculpted wisp geometry (no blocky icosahedron spikes!)
  const puffGeo = new THREE.SphereGeometry(1.0, 14, 10);
  const clouds = [];
  const CLOUD_COUNT = 14;

  for (let i = 0; i < CLOUD_COUNT; i++) {
    const cg = new THREE.Group();
    const puffCount = 5 + Math.floor(rand() * 4);
    const scaleBase = 3.8 + rand() * 4.4;

    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      const offsetFrac = p / Math.max(1, puffCount - 1) - 0.5;
      const r = (1 - Math.abs(offsetFrac) * 0.58) * (0.82 + rand() * 0.36);
      puff.position.set(
        offsetFrac * scaleBase * 1.85,
        (rand() - 0.35) * scaleBase * 0.16,
        (rand() - 0.5) * scaleBase * 0.85
      );
      // Flat, graceful layered Jiangnan mist-cloud proportions!
      puff.scale.set(r * scaleBase * 0.92, r * scaleBase * 0.28, r * scaleBase * 0.68);
      puff.rotation.set(0, rand() * Math.PI, 0);
      puff.castShadow = false; // Zero harsh opaque black shadow blobs on West Lake!
      puff.renderOrder = 6;
      cg.add(puff);
    }

    let x = safeMinX + rand() * (safeMaxX - safeMinX);
    let z = safeMinZ + rand() * (safeMaxZ - safeMinZ);
    // Keep hero Oia Caldera cliff band clear so clouds frame the outer sea & sky instead of parking on the red cliff!
    if (z > -28 && z < 75 && x > -145 && x < 45) {
      z = rand() < 0.55 ? 85 + rand() * 145 : -170 + rand() * 120;
    }
    const y = baseAlt + rand() * 18;
    cg.position.set(x, y, z);
    cg.rotation.y = (rand() - 0.5) * 0.55;
    group.add(cg);

    clouds.push({
      mesh: cg,
      baseY: y,
      speed: 1.2 + rand() * 1.3,
      phase: rand() * Math.PI * 2,
    });
  }

  scene.add(group);

  const dayTop = new THREE.Color('#fffdf8');
  const dayUnder = new THREE.Color('#cfe1ec');
  const sunsetTop = new THREE.Color('#ffe2cc');
  const sunsetUnder = new THREE.Color('#cfaeb8');
  const nightTop = new THREE.Color('#7489b0');
  const nightUnder = new THREE.Color('#3b4c6e');

  return {
    group,
    update(dt, elapsed, state) {
      const h = state.hour;
      const night = state.nightFactor;
      const winter = state.weights[3];

      const sunriseWarmth = Math.max(0, 1 - Math.abs(h - 6.3) / 1.8);
      const sunsetWarmth = Math.max(0, 1 - Math.abs(h - 18.0) / 1.8);
      const golden = Math.max(sunriseWarmth, sunsetWarmth);

      cloudUniforms.uTopColor.value
        .copy(dayTop)
        .lerp(sunsetTop, golden * 0.82)
        .lerp(nightTop, night * 0.88);
      cloudUniforms.uUnderColor.value
        .copy(dayUnder)
        .lerp(sunsetUnder, golden * 0.78)
        .lerp(nightUnder, night * 0.90);

      // High-transparency silky Aegean sea mist wisps!
      cloudUniforms.uOpacity.value = Math.max(0.12, 0.25 + winter * 0.08 - night * 0.12);
      cloudMat.opacity = cloudUniforms.uOpacity.value;

      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt;
        c.mesh.position.y = c.baseY + Math.sin(elapsed * 0.55 + c.phase) * 0.45;
        if (c.mesh.position.x > safeMaxX) {
          c.mesh.position.x = safeMinX;
        }
        const dIn = Math.min(c.mesh.position.x - safeMinX, safeMaxX - c.mesh.position.x);
        const sFade = THREE.MathUtils.smoothstep(dIn, 0, 60);
        c.mesh.scale.setScalar(Math.max(0.001, sFade));
        c.mesh.visible = sFade > 0.02;
      }
    },
  };
}
