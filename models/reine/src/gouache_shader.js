import * as THREE from 'three';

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
};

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

  return painted;
}
`;
