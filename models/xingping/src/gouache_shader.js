import * as THREE from 'three';

function createNeutralAOTexture() {
  const data = new Uint8Array([255, 0, 0, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean, Crisp, Warm Healing Storybook 3D Gouache Material Shader + Real Building-to-Ground Contact AO:
 * - ZERO extra polygons, ZERO extra draw calls, ZERO SSAO screen-space shimmering!
 * - Uses a 768x768 Building-Footprint Chamfer SDF + Local DEM Elevation texture (R = bldgDist 0..8u, G = groundY)
 *   so BOTH ground/roads/plazas around buildings AND lower building walls (even on steep hills & cliffs!)
 *   receive razor-crisp, velvety Contact Ambient Occlusion that scales live with `uShadowDepth`!
 */
export const GOUACHE_UNIFORMS = {
  uShadowTint: { value: new THREE.Color('#6688b4') },     // Rich periwinkle-indigo watercolor shadow
  uHighlightTint: { value: new THREE.Color('#fff6e0') },  // Warm buttercream sunlit paint lift
  uEdgeInkTint: { value: new THREE.Color('#7a5b48') },
  uEdgeNightInk: { value: new THREE.Color('#2c4870') },
  uGouacheStrength: { value: 1.0 },
  uChroma: { value: 1.06 },
  uBrushAmp: { value: 1.0 },
  uNightFactor: { value: 0.0 },
  uShadowDepth: { value: 0.62 },                          // Live user-adjustable shadow & Contact AO depth
  uBldgAOTex: { value: createNeutralAOTexture() },
  uBldgAOBounds: { value: new THREE.Vector4(-450, -400, 900, 800) }, // minX, minZ, spanX, spanZ
  uBldgAOElev: { value: new THREE.Vector2(0, 1) },        // minY, spanY
  uBldgAOEnabled: { value: 0.0 },
};

/**
 * Builds a crisp 768x768 Building-Footprint & Wall Contact-AO SDF + Local Terrain Elevation texture
 * directly from GIS footprints (buildings + Great Wall/park wallSegments + watchtowers).
 * Call right after terrain DEM initialization (`build*Terrain*`) so `getGroundHeightFn` is ready!
 */
export function buildBuildingContactAO(gisData, getGroundHeightFn) {
  if (!gisData) return null;
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };
  const N = 768;
  const minX = bnds.minX;
  const minZ = bnds.minZ;
  const spanX = Math.max(1e-4, bnds.maxX - bnds.minX);
  const spanZ = Math.max(1e-4, bnds.maxZ - bnds.minZ);
  const cellW = spanX / N;
  const cellD = spanZ / N;
  const diag = Math.hypot(cellW, cellD);

  const bldgDist = new Float32Array(N * N);
  bldgDist.fill(9999);

  const pointInRing = (px, pz, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1];
      const xj = ring[j][0], zj = ring[j][1];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
    }
    return inside;
  };

  // 1. Stamp exact GIS building footprints (zero padding so Contact AO starts razor-tight at wall base!)
  for (const b of gisData.buildings || []) {
    const outer = b.outer;
    if (!outer || outer.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < outer.length; i++) {
      const x = outer[i][0], z = outer[i][1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const ix0 = Math.max(0, Math.floor(((x0 - minX) / spanX) * N));
    const ix1 = Math.min(N - 1, Math.ceil(((x1 - minX) / spanX) * N));
    const iz0 = Math.max(0, Math.floor(((z0 - minZ) / spanZ) * N));
    const iz1 = Math.min(N - 1, Math.ceil(((z1 - minZ) / spanZ) * N));
    const holes = b.holes || [];
    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + ((iz + 0.5) / N) * spanZ;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ((ix + 0.5) / N) * spanX;
        if (!pointInRing(px, pz, outer)) continue;
        let inHole = false;
        for (let h = 0; h < holes.length; h++) {
          if (holes[h] && holes[h].length >= 3 && pointInRing(px, pz, holes[h])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) bldgDist[iz * N + ix] = 0;
      }
    }
  }

  // 2. Stamp Great Wall / heritage wall segments & watchtowers (Badaling, Tiantan, West Lake walls)
  const stampCircle = (cx, cz, r) => {
    const ix0 = Math.max(0, Math.floor(((cx - r - minX) / spanX) * N));
    const ix1 = Math.min(N - 1, Math.ceil(((cx + r - minX) / spanX) * N));
    const iz0 = Math.max(0, Math.floor(((cz - r - minZ) / spanZ) * N));
    const iz1 = Math.min(N - 1, Math.ceil(((cz + r - minZ) / spanZ) * N));
    const r2 = r * r;
    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + ((iz + 0.5) / N) * spanZ;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ((ix + 0.5) / N) * spanX;
        const dx = px - cx, dz = pz - cz;
        if (dx * dx + dz * dz <= r2) bldgDist[iz * N + ix] = 0;
      }
    }
  };

  for (const seg of gisData.wallSegments || []) {
    const pts = seg.pts || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 1.2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        stampCircle(ax + (bx - ax) * t, az + (bz - az) * t, 1.35);
      }
    }
  }
  for (const tw of gisData.watchtowers || []) {
    if (Number.isFinite(tw.x) && Number.isFinite(tw.z)) {
      stampCircle(tw.x, tw.z, tw.major ? 2.8 : 2.1);
    }
  }

  // 3. Fast 2-pass Euclidean Chamfer distance transform
  for (let z = 0; z < N; z++) {
    const row = z * N;
    for (let x = 0; x < N; x++) {
      const i = row + x;
      let v = bldgDist[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, bldgDist[i - 1] + cellW);
      if (z > 0) v = Math.min(v, bldgDist[i - N] + cellD);
      if (x > 0 && z > 0) v = Math.min(v, bldgDist[i - N - 1] + diag);
      if (x < N - 1 && z > 0) v = Math.min(v, bldgDist[i - N + 1] + diag);
      bldgDist[i] = v;
    }
  }
  for (let z = N - 1; z >= 0; z--) {
    const row = z * N;
    for (let x = N - 1; x >= 0; x--) {
      const i = row + x;
      let v = bldgDist[i];
      if (v === 0) continue;
      if (x < N - 1) v = Math.min(v, bldgDist[i + 1] + cellW);
      if (z < N - 1) v = Math.min(v, bldgDist[i + N] + cellD);
      if (x < N - 1 && z < N - 1) v = Math.min(v, bldgDist[i + N + 1] + diag);
      if (x > 0 && z < N - 1) v = Math.min(v, bldgDist[i + N - 1] + diag);
      bldgDist[i] = v;
    }
  }

  // 4. Sample local DEM ground elevation into G channel so Contact AO works cleanly on hills AND never hits roofs!
  const heights = new Float32Array(N * N);
  let minY = Infinity;
  let maxY = -Infinity;
  const hasH = typeof getGroundHeightFn === 'function';
  for (let iz = 0; iz < N; iz++) {
    const wz = minZ + ((iz + 0.5) / N) * spanZ;
    const row = iz * N;
    for (let ix = 0; ix < N; ix++) {
      const wx = minX + ((ix + 0.5) / N) * spanX;
      const hy = hasH ? getGroundHeightFn(wx, wz) : 0;
      const safeY = Number.isFinite(hy) ? hy : 0;
      heights[row + ix] = safeY;
      if (safeY < minY) minY = safeY;
      if (safeY > maxY) maxY = safeY;
    }
  }
  if (!Number.isFinite(minY)) { minY = 0; maxY = 1; }
  const spanY = Math.max(0.5, maxY - minY);

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const dNorm = Math.min(1, bldgDist[i] / 8.0);
    const hNorm = Math.min(1, Math.max(0, (heights[i] - minY) / spanY));
    rgba[i * 4] = Math.round(dNorm * 255);
    rgba[i * 4 + 1] = Math.round(hNorm * 255);
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = 255;
  }

  const prevTex = GOUACHE_UNIFORMS.uBldgAOTex.value;
  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  GOUACHE_UNIFORMS.uBldgAOTex.value = tex;
  GOUACHE_UNIFORMS.uBldgAOBounds.value.set(minX, minZ, spanX, spanZ);
  GOUACHE_UNIFORMS.uBldgAOElev.value.set(minY, spanY);
  GOUACHE_UNIFORMS.uBldgAOEnabled.value = 1.0;
  if (prevTex && prevTex !== tex) prevTex.dispose();
  return tex;
}

export const GOUACHE_GLSL_HELPERS = `
uniform vec3 uGShadowTint;
uniform vec3 uGHighlightTint;
uniform vec3 uGEdgeInkTint;
uniform vec3 uGEdgeNightInk;
uniform float uGStrength;
uniform float uGChroma;
uniform float uGBrushAmp;
uniform float uGNightFactor;
uniform float uGShadowDepth;
uniform sampler2D uGBldgAOTex;
uniform vec4 uGBldgBounds;
uniform vec2 uGBldgElev;
uniform float uGBldgAOEnabled;

float _ghash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float _gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_ghash(i), _ghash(i + vec2(1.0, 0.0)), u.x),
    mix(_ghash(i + vec2(0.0, 1.0)), _ghash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec3 _applyGouachePaint(vec3 col, vec3 wPos) {
  // 1. Hardware face normal + world-space pixel footprint (prevents distant speckled aliasing!)
  vec3 dpx = dFdx(wPos);
  vec3 dpy = dFdy(wPos);
  vec3 rawCross = cross(dpx, dpy);
  float crossLen = length(rawCross);
  vec3 gNorm = crossLen > 1e-6 ? (rawCross / crossLen) : vec3(0.0, 1.0, 0.0);

  vec3 painted = col;
  if (uGStrength > 0.004) {
    float pixelFootprint = length(dpx) + length(dpy);
    float fineFade = 1.0 - smoothstep(0.32, 1.35, pixelFootprint);

    // 2. Clean 3D Triplanar Broad/Fine Gouache Brushstrokes (uGBrushAmp scales coarse -> fine sable brush!)
    float uvFreq = mix(1.48, 1.0, clamp(uGBrushAmp, 0.0, 1.0));
    vec3 an = abs(gNorm);
    vec2 faceUV;
    if (an.y >= an.x && an.y >= an.z) {
      faceUV = vec2(wPos.x * 0.78 + wPos.z * 0.62, -wPos.x * 0.62 + wPos.z * 0.78) * (0.36 * uvFreq);
    } else if (an.x >= an.z) {
      faceUV = vec2(wPos.z * 0.55, wPos.y * 0.92 - wPos.z * 0.05) * (0.48 * uvFreq);
    } else {
      faceUV = vec2(wPos.x * 0.55, wPos.y * 0.92 - wPos.x * 0.05) * (0.48 * uvFreq);
    }

    float broadWash = (_gnoise(vec2(faceUV.x * 0.35, faceUV.y * 0.85)) - 0.5) * mix(0.50, 1.0, uGBrushAmp);
    float fineStreak = (_gnoise(vec2(faceUV.x * 0.85, faceUV.y * 3.2)) - 0.5) * fineFade * mix(0.45, 1.0, uGBrushAmp);
    float brush = broadWash * 0.68 + fineStreak * 0.32;

    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 chroma = col / max(lum, 0.003);

    // 3. Soft, Harmonious Storybook Gouache Value Stepping
    float bandInput = clamp(lum + brush * 0.048, 0.0, 2.0);
    float bands = mix(4.6, 3.8, uGBrushAmp);
    float scaled = bandInput * bands;
    float bandIdx = floor(scaled);
    float frac = fract(scaled);
    float stepped = (bandIdx + smoothstep(0.24, 0.76, frac)) / bands;
    float shadowFloor = mix(0.95, 0.72, uGShadowDepth);
    float targetLum = mix(lum, max(stepped, lum * shadowFloor), mix(0.20, 0.34, uGBrushAmp) * uGStrength);
    painted = chroma * targetLum;

    // 4. Clean Warm-to-Cool Gouache Pigment Wash + Per-Style Chroma (soft pastel vs bright cheerful!)
    vec3 warmWash = painted * vec3(1.035, 1.015, 0.962);
    vec3 coolWash = painted * vec3(0.968, 0.996, 1.036);
    painted = mix(painted, mix(coolWash, warmWash, clamp(0.5 + broadWash * 0.95, 0.0, 1.0)), uGStrength * mix(0.55, 1.0, uGBrushAmp));
    painted *= 1.0 + brush * (0.046 * mix(0.45, 1.0, uGBrushAmp)) * uGStrength;
    float pLum = dot(painted, vec3(0.2126, 0.7152, 0.0722));
    float targetChroma = mix(1.0, mix(uGChroma, mix(1.0, uGChroma, 0.55), uGNightFactor), uGStrength);
    painted = max(vec3(0.0), mix(vec3(pLum), painted, targetChroma));

    // 5. Harmonious Watercolor Shadow Depth + Gentle Warm Cream Highlight Lift
    float shadowThreshHi = mix(0.34, 0.48, uGShadowDepth);
    float shadowMask = 1.0 - smoothstep(0.06, shadowThreshHi, lum + brush * 0.04);
    float shadowDarken = mix(1.00, 0.68, uGShadowDepth);
    vec3 shadowCol = mix(painted * shadowDarken, uGShadowTint * (mix(0.80, 0.46, uGShadowDepth) + lum * 0.82), 0.38);
    float shadowAmt = mix(0.16, 0.50, uGShadowDepth) * (1.0 + 0.12 * uGNightFactor);
    painted = mix(painted, shadowCol, shadowMask * shadowAmt * uGStrength);

    float hiMask = smoothstep(0.46, 1.02, lum + brush * 0.03);
    painted = mix(painted, painted * uGHighlightTint, hiMask * 0.16 * (1.0 - uGNightFactor * 0.65) * uGStrength);

    // 7. Delicate Sunlit Dry-Brush Rim Highlight on upward roof ridges & eaves
    vec3 viewDir = normalize(cameraPosition - wPos);
    float grazing = 1.0 - abs(dot(gNorm, viewDir));
    float rimMask = smoothstep(0.64, 0.94, grazing) * smoothstep(0.28, 0.78, gNorm.y) * smoothstep(0.32, 0.78, lum);
    float chalkBreak = smoothstep(0.34, 0.74, _gnoise(faceUV * 2.4 + vec2(3.1, 7.4)));
    painted = mix(painted, mix(painted * 1.08, uGHighlightTint, 0.28), rimMask * chalkBreak * 0.26 * (1.0 - uGNightFactor * 0.75) * uGStrength);
  }

  // 6. SOFT, GROUNDED BUILDING-TO-GROUND CONTACT AO (applies cleanly to ALL styles & scales with Shadow Depth!)
  if (uGBldgAOEnabled > 0.5) {
    vec2 aoUv = (wPos.xz - uGBldgBounds.xy) / uGBldgBounds.zw;
    if (aoUv.x >= 0.0 && aoUv.x <= 1.0 && aoUv.y >= 0.0 && aoUv.y <= 1.0) {
      vec2 aoData = texture2D(uGBldgAOTex, aoUv).rg;
      float bDist = aoData.r * 8.0;
      float gndY = uGBldgElev.x + aoData.g * uGBldgElev.y;
      float hAbove = wPos.y - gndY;

      float isGroundSurf = smoothstep(0.42, 0.72, gNorm.y) * (1.0 - smoothstep(0.55, 1.35, hAbove)) * smoothstep(-1.4, -0.2, hAbove);
      float tightCrease = 1.0 - smoothstep(0.0, 1.65, bDist);
      float wideBounce  = 1.0 - smoothstep(0.0, 4.40, bDist);
      float groundOcc   = clamp(tightCrease * 0.66 + wideBounce * 0.38, 0.0, 1.0) * isGroundSurf;

      float isWallSurf = 1.0 - smoothstep(0.35, 0.70, abs(gNorm.y));
      float nearFoot   = 1.0 - smoothstep(0.0, 1.35, max(0.0, hAbove));
      float lowerWall  = 1.0 - smoothstep(0.0, 3.40, max(0.0, hAbove));
      float nearBldg   = 1.0 - smoothstep(0.4, 2.4, bDist);
      float wallOcc    = clamp(nearFoot * 0.62 + lowerWall * 0.34, 0.0, 1.0) * isWallSurf * nearBldg * smoothstep(-1.2, -0.1, hAbove);

      float totalAO = clamp(max(groundOcc, wallOcc * 0.80), 0.0, 1.0);
      float aoStrength = mix(0.16, 0.48, uGShadowDepth) * (1.0 - uGNightFactor * 0.25);
      vec3 aoTint = mix(vec3(0.56, 0.60, 0.63), vec3(0.42, 0.48, 0.56), uGShadowDepth);
      painted = painted * mix(vec3(1.0), aoTint, totalAO * aoStrength);
    }
  }

  return painted;
}
`;
