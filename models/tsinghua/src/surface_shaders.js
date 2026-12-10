import * as THREE from 'three';

/**
 * ============================================================================
 * UNIFIED SOFT LOW-POLY MINIATURE DIORAMA SHADER & TEXTURE TOOLKIT
 * (surface_shaders.js — Guarantees 100% consistent anti-plastic visual craft!)
 * ============================================================================
 * Provides:
 *   1. createShoreDistanceTexture()  — 512x512 2-pass Chamfer SDF (R=water->shore, G=land->water)
 *   2. applyOrganicMeadowShader()    — Full-coverage 2-stage domain-warped FBM + DEM banding + film grain
 *   3. applySketchWaterShader()      — Misty slate-blue + 1.5x shore waves + 1.5x intermittent dry-brush sketch ripples
 *   4. applyArchGroundAOShader()     — Subtle per-building plaster tint jitter + wall-foot contact AO
 *   5. createWindFoliageMat()        — Vertical canopy bounce AO + visible 1.5x rolling-gust wind sway
 *   6. createContactShadowTexture()  — 64x64 soft radial cool-olive tree contact AO disc
 */

export function createShoreDistanceTexture(spatialMask, bnds) {
  const N = 512;
  const wSpan = Math.max(1e-4, bnds.maxX - bnds.minX);
  const dSpan = Math.max(1e-4, bnds.maxZ - bnds.minZ);
  const cellW = wSpan / N;
  const cellD = dSpan / N;
  const diag = Math.hypot(cellW, cellD);

  const waterDist = new Float32Array(N * N);
  const landDist = new Float32Array(N * N);

  for (let iz = 0; iz < N; iz++) {
    const wz = bnds.minZ + ((iz + 0.5) / N) * dSpan;
    for (let ix = 0; ix < N; ix++) {
      const wx = bnds.minX + ((ix + 0.5) / N) * wSpan;
      const f = spatialMask ? spatialMask.getFlags(wx, wz) : 0;
      const isWater = (f & 8) !== 0 && (f & (2 | 4)) === 0;
      const idx = iz * N + ix;
      waterDist[idx] = isWater ? 9999 : 0;
      landDist[idx] = isWater ? 0 : 9999;
    }
  }

  const runChamfer = (arr) => {
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x > 0) v = Math.min(v, arr[i - 1] + cellW);
        if (z > 0) v = Math.min(v, arr[i - N] + cellD);
        if (x > 0 && z > 0) v = Math.min(v, arr[i - N - 1] + diag);
        if (x < N - 1 && z > 0) v = Math.min(v, arr[i - N + 1] + diag);
        arr[i] = v;
      }
    }
    for (let z = N - 1; z >= 0; z--) {
      for (let x = N - 1; x >= 0; x--) {
        const i = z * N + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x < N - 1) v = Math.min(v, arr[i + 1] + cellW);
        if (z < N - 1) v = Math.min(v, arr[i + N] + cellD);
        if (x < N - 1 && z < N - 1) v = Math.min(v, arr[i + N + 1] + diag);
        if (x > 0 && z < N - 1) v = Math.min(v, arr[i + N - 1] + diag);
        arr[i] = v;
      }
    }
  };
  runChamfer(waterDist);
  runChamfer(landDist);

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    rgba[i * 4] = Math.min(255, Math.round((Math.min(48, waterDist[i]) / 48) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(24, landDist[i]) / 24) * 255));
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Full-coverage 2-stage domain-warped FBM organic meadow texture + DEM elevation banding
 * + grounded lakeside moss rim + tactile vintage paper/film grain.
 * MUST be chained BEFORE applySnowCoating() / applyBoundaryFade()!
 */
export function applyOrganicMeadowShader(material, groundUniforms, opts = {}) {
  const baseElev = opts.baseElev ?? 0.0;
  const maxElev = opts.maxElev ?? 25.0;
  const hasShoreTex = Boolean(groundUniforms.uShoreTex?.value);
  const cacheKey = opts.cacheKey || 'diorama-organic-meadow-v5';

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    if (hasShoreTex) {
      shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
      shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    }
    shader.uniforms.uGNight = groundUniforms.uNight;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMeadowPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvMeadowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         ${hasShoreTex ? 'uniform sampler2D uGShoreTex;\nuniform vec4 uGShoreBounds;' : ''}
         uniform float uGNight;
         varying vec3 vMeadowPos;
         float _mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _mn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_mh(i), _mh(i + vec2(1.0, 0.0)), f.x),
                      mix(_mh(i + vec2(0.0, 1.0)), _mh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _mfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 4; i++) {
             v += a * _mn(p);
             p = rot * p * 2.04 + vec2(13.7, 7.9);
             a *= 0.5;
           }
           return v;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 xz = vMeadowPos.xz;
           float elev = max(0.0, vMeadowPos.y - ${baseElev.toFixed(2)});

           // 1. Full-coverage Domain-Warped Irregular Cloud-Like Meadow Texture!
           vec2 warp1 = vec2(_mfbm(xz * 0.048 + vec2(1.7, 9.2)), _mfbm(xz * 0.048 + vec2(8.3, 2.8))) - 0.5;
           float macroPatch = _mfbm(xz * 0.068 + warp1 * 1.95);
           vec2 warp2 = vec2(_mn(xz * 0.14), _mn(xz * 0.14 + vec2(5.1, 3.4))) - 0.5;
           float midBlotch = _mfbm(xz * 0.165 + warp2 * 1.35);

           float patchMask = smoothstep(0.24, 0.78, macroPatch * 0.65 + midBlotch * 0.35);
           vec3 coolMoss   = vec3(0.88, 0.94, 0.91);
           vec3 warmSunlit = vec3(1.07, 1.06, 0.94);
           vec3 meadowTex  = mix(coolMoss, warmSunlit, patchMask);
           float lightWisp = smoothstep(0.58, 0.86, midBlotch);
           meadowTex = mix(meadowTex, vec3(1.10, 1.09, 0.96), lightWisp * 0.26);

           // 2. Soft Airy DEM Elevation Color Layering
           float eLow  = smoothstep(0.2, ${(maxElev * 0.28).toFixed(2)}, elev);
           float eHigh = smoothstep(${(maxElev * 0.30).toFixed(2)}, ${maxElev.toFixed(2)}, elev);
           vec3 demTint = mix(vec3(1.03, 1.02, 0.97), vec3(0.95, 0.98, 0.95), eLow);
           demTint = mix(demTint, vec3(0.86, 0.93, 0.97), eHigh);

           // 3. Charming Hand-Drawn Diagonal Grass Hatch Strokes (echoing storybook /// dashes!)
           vec2 hatchUv = vec2(xz.x * 0.82 + xz.y * 0.57, -xz.x * 0.57 + xz.y * 0.82);
           vec2 hCell = floor(hatchUv * vec2(0.75, 0.24));
           vec2 hLoc  = fract(hatchUv * vec2(0.75, 0.24));
           float hRnd = _mh(hCell);
           float hCluster = smoothstep(0.56, 0.80, _mn(xz * 0.095 + vec2(3.1, 7.4)));
           float dashLine = smoothstep(0.14, 0.02, abs(hLoc.x - 0.5 - (hLoc.y - 0.5) * 0.25))
                          * smoothstep(0.08, 0.22, hLoc.y) * smoothstep(0.92, 0.72, hLoc.y)
                          * step(0.54, hRnd) * hCluster;
           vec3 hatchCol = mix(vec3(0.58, 0.80, 0.84), vec3(0.76, 0.88, 0.94), uGNight);

           // 4. Grounded Lakeside Moss & Embankment Edge
           vec3 shoreTint = vec3(1.0);
           ${
             hasShoreTex
               ? `vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
                  float inlandD = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0)).g * 24.0;
                  float bankRim = pow(1.0 - smoothstep(0.0, 10.0, inlandD), 1.45);
                  float shoreLush = 1.0 - smoothstep(0.0, 17.5, inlandD);
                  shoreTint = mix(vec3(1.0), vec3(0.92, 0.97, 0.95), shoreLush * 0.30);
                  shoreTint *= mix(vec3(1.0), vec3(0.83, 0.89, 0.87), bankRim * 0.44);`
               : ''
           }

           // 5. Clean silky gouache meadow wash (removed blocky pixel-grid grain!)
           vec3 finalMod = meadowTex * demTint * shoreTint;
           diffuseColor.rgb *= mix(finalMod, vec3(1.0), uGNight * 0.48);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * hatchCol, dashLine * 0.42);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Misty Low-Saturation Hand-Sketched Water Shader (ZERO Voronoi polygons!):
 * - Soft shoreline depth glow + crisp pale bank trim (2.15u) + 1.5x wider fading shore micro-waves (14.25u)
 * - Intermittent drifting dry-brush / pencil light & dark strokes (1.5x broader coverage, 1.5x brisk speed!)
 * MUST be chained BEFORE applyBoundaryFade()!
 */
export function applySketchWaterShader(material, waterUniforms, opts = {}) {
  const cacheKey = opts.cacheKey || 'diorama-sketch-water-v5';
  const prevCompile = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uWaterTime = waterUniforms.uTime;
    shader.uniforms.uShoreCol = waterUniforms.uShore;
    shader.uniforms.uShallow = waterUniforms.uShallow;
    shader.uniforms.uDeep = waterUniforms.uDeep;
    shader.uniforms.uFoam = waterUniforms.uFoam;
    shader.uniforms.uWaterNight = waterUniforms.uNight;
    shader.uniforms.uWShoreTex = waterUniforms.uShoreTex;
    shader.uniforms.uWShoreBounds = waterUniforms.uShoreBounds;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vWaterXZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         uniform vec3 uShoreCol;
         uniform vec3 uShallow;
         uniform vec3 uDeep;
         uniform vec3 uFoam;
         uniform float uWaterNight;
         uniform sampler2D uWShoreTex;
         uniform vec4 uWShoreBounds;
         varying vec2 vWaterXZ;
         float _wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _wn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_wh(i), _wh(i + vec2(1.0, 0.0)), f.x),
                      mix(_wh(i + vec2(0.0, 1.0)), _wh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _wfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 3; i++) {
             v += a * _wn(p);
             p = rot * p * 2.03 + vec2(9.1, 5.4);
             a *= 0.5;
           }
           return v;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 wp = vWaterXZ;
           vec2 wuv = vec2((wp.x - uWShoreBounds.x) / uWShoreBounds.y, (wp.y - uWShoreBounds.z) / uWShoreBounds.w);
           float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 48.0;

           // 1. Soft breathing shoreline depth gradient halo + serene low-saturation misty slate-blue water
           float wobble = sin(wp.x * 0.08 + uWaterTime * 0.82) * 0.52
                        + cos(wp.y * 0.075 - uWaterTime * 0.74) * 0.52
                        + (_wn(wp * 0.10 + vec2(uWaterTime * 0.11, -uWaterTime * 0.08)) - 0.5) * 1.35;
           float animShore = max(0.0, rawShore + wobble);

           float tMid  = smoothstep(0.0, 15.0, animShore);
           float tDeep = smoothstep(10.0, 34.0, animShore);
           vec3 wCol = mix(uShoreCol, uShallow, tMid);
           wCol = mix(wCol, uDeep, tDeep);

           // Wide, smooth feathered near-shore embankment shadow fading gently over 0..11u into pale water!
           float bankWaterShade = pow(1.0 - smoothstep(0.0, 11.0, rawShore + wobble * 0.45), 1.55);
           vec3 bankShadowTint = mix(uDeep * vec3(0.82, 0.90, 0.90), uShallow * vec3(0.84, 0.91, 0.90), 0.5);
           wCol = mix(wCol, bankShadowTint, bankWaterShade * 0.34 * (1.0 - uWaterNight * 0.45));

           float wash = _wfbm(wp * 0.022 + vec2(uWaterTime * 0.015, -uWaterTime * 0.010));
           wCol *= mix(0.95, 1.04, smoothstep(0.25, 0.78, wash));

           // 2. Intermittent Hand-Sketched Dry-Brush / Pencil Water Ripples (ZERO Voronoi!)
           vec2 bUv = vec2(wp.x * 0.96 + wp.y * 0.28, -wp.x * 0.28 + wp.y * 0.96);
           float wWarp = (_wfbm(bUv * 0.055 + vec2(uWaterTime * 0.05, -uWaterTime * 0.03)) - 0.5) * 3.2;

           float envLight = smoothstep(0.27, 0.72,
             _wfbm(wp * 0.021 + vec2(uWaterTime * 0.032, -uWaterTime * 0.018))
             + sin(uWaterTime * 0.45 + wp.x * 0.014 - wp.y * 0.011) * 0.16);
           float envDark = smoothstep(0.24, 0.70,
             _wfbm(wp * 0.026 + vec2(-uWaterTime * 0.024, uWaterTime * 0.022) + vec2(17.3, 4.8))
             + cos(uWaterTime * 0.38 + wp.y * 0.016 + wp.x * 0.009) * 0.16);

           float tooth = 0.65 + 0.55 * _wn(bUv * vec2(0.85, 2.6) + vec2(uWaterTime * 0.12, 0.0));
           float openMask = smoothstep(1.8, 7.5, rawShore);

           vec2 sUv1 = vec2(bUv.x * 0.105 + uWaterTime * 0.065, bUv.y * 0.52 + wWarp);
           float dash1 = smoothstep(0.24, 0.68, _wn(vec2(sUv1.x * 0.85, floor(sUv1.y * 0.75) * 1.9 + sUv1.y * 0.25)));
           float stroke1 = smoothstep(0.68, 0.95, sin(sUv1.y * 3.14159 + _wn(sUv1 * 1.3) * 2.4)) * dash1;

           vec2 sUv2 = vec2(bUv.x * 0.16 - uWaterTime * 0.045, bUv.y * 0.78 - wWarp * 0.7);
           float dash2 = smoothstep(0.28, 0.74, _wn(sUv2 * vec2(0.9, 0.45) + vec2(5.2, 8.7)));
           float stroke2 = smoothstep(0.72, 0.96, cos(sUv2.y * 3.14159 + _wn(sUv2 * 1.5) * 2.0)) * dash2;

           vec2 sUvD = vec2(bUv.x * 0.092 + uWaterTime * 0.042 + 7.4, bUv.y * 0.46 + wWarp * 0.85 + 1.3);
           float dashD = smoothstep(0.24, 0.68, _wn(sUvD * vec2(0.75, 0.55)));
           float strokeDark = smoothstep(0.62, 0.94, sin(sUvD.y * 3.14159 + _wn(sUvD * 1.2) * 2.6)) * dashD;

           float lightAmt = clamp((stroke1 * 0.68 + stroke2 * 0.48) * envLight * tooth, 0.0, 1.0) * openMask;
           float darkAmt  = clamp(strokeDark * envDark * tooth, 0.0, 1.0) * openMask;

           vec3 deepInkCol = uDeep * vec3(0.86, 0.91, 0.96);
           wCol = mix(wCol, deepInkCol, darkAmt * 0.22 * (1.0 - uWaterNight * 0.35));
           wCol = mix(wCol, uFoam, lightAmt * 0.28 * (1.0 - uWaterNight * 0.58));

           // 3. Soft feathered shoreline whisper + gentle fading shore micro-waves
           float nFlow1 = _wn(wp * 0.38 + vec2(uWaterTime * 0.20, uWaterTime * 0.13));
           float nFlow2 = _wn(wp * 0.68 + vec2(-uWaterTime * 0.15, uWaterTime * 0.22));
           float crispBankRim = smoothstep(3.8, 0.0, rawShore + (nFlow2 - 0.5) * 0.9);

           float lap = sin(animShore * 1.60 - uWaterTime * 1.9 + nFlow1 * 1.4);
           float lapBand = smoothstep(0.60, 0.95, lap) * (1.0 - smoothstep(1.5, 16.5, animShore)) * smoothstep(0.45, 1.8, animShore);

           float foamAlpha = clamp(crispBankRim * 0.26 + lapBand * 0.20, 0.0, 0.40) * (1.0 - uWaterNight * 0.60);
           wCol = mix(wCol, uFoam, foamAlpha);

           diffuseColor.rgb = wCol;
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Zero-cost Architectural Contact-AO & Subtle Handmade Plaster Variation Shader.
 * Chain BEFORE applySnowCoating()!
 */
export function applyArchGroundAOShader(material, opts = {}) {
  const baseY = opts.baseY ?? 0.0;
  const heightSpan = opts.heightSpan ?? 2.4;
  const cacheKey = opts.cacheKey || 'diorama-arch-ao-v1';
  const prevCompile = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vArchPos;\nvarying vec3 vArchNorm;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 _aWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           _aWp = instanceMatrix * _aWp;
         #endif
         vArchPos = (modelMatrix * _aWp).xyz;
         vArchNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vArchPos;
         varying vec3 vArchNorm;
         float _ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float blk = _ah(floor(vArchPos.xz * 0.085)) - 0.5;
           float blk2 = _ah(floor(vArchPos.xz * 0.085) + vec2(17.3, 9.1)) - 0.5;
           vec3 varTint = vec3(1.0 + blk * 0.10 + blk2 * 0.04, 1.0 + blk * 0.07 - blk2 * 0.02, 1.0 + blk * 0.03 - blk2 * 0.05);
           float baseAO = mix(0.90, 1.0, smoothstep(${baseY.toFixed(2)}, ${(baseY + heightSpan).toFixed(2)}, vArchPos.y));
           float wallWeight = 1.0 - smoothstep(0.65, 0.92, abs(vArchNorm.y));
           diffuseColor.rgb *= varTint * mix(1.0, baseAO, wallWeight * 0.80);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

/**
 * Chunky Faceted Tree Foliage Material:
 * - Zero-cost vertical canopy bounce AO (cool shaded moss bottom -> warm sunlit paper-matte top)
 * - Lively visible rolling-gust GPU wind sway (pass uWindTime = elapsed * 1.5, uWindStrength = 0.24!)
 */
export function createWindFoliageMat(windUniforms, applySnowCoatingFn) {
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.94, metalness: 0.0, flatShading: true,
  });
  baseMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.time;
    shader.uniforms.uWindStrength = windUniforms.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;\nvarying float vCanopyY;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyY = position.y;
         vec3 instW = vec3(0.0);
         #ifdef USE_INSTANCING
           instW = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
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
      .replace('#include <common>', `#include <common>\nvarying float vCanopyY;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float aoT = smoothstep(-1.05, 0.95, vCanopyY);
           vec3 canopyAO = mix(vec3(0.76, 0.89, 0.86), vec3(1.08, 1.06, 0.94), aoT);
           diffuseColor.rgb *= canopyAO;
         }`
      );
  };
  baseMat.customProgramCacheKey = () => 'diorama-ao-wind-foliage-v3';
  return typeof applySnowCoatingFn === 'function'
    ? applySnowCoatingFn(baseMat, { pattern: 'foliage', coverage: 0.85, threshold: 0.28 })
    : baseMat;
}

/**
 * 64x64 soft radial cool-olive alpha disc texture for 1-draw-call Instanced Tree Ground Contact Shadow AO!
 */
export function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(54, 86, 74, 0.30)');
  g.addColorStop(0.48, 'rgba(58, 92, 78, 0.16)');
  g.addColorStop(0.82, 'rgba(64, 96, 82, 0.05)');
  g.addColorStop(1.0, 'rgba(64, 96, 82, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}
