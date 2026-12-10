import * as THREE from 'three';

/**
 * Clean, Crisp, Warm Healing Storybook 3D Gouache Material Shader:
 * - ZERO muddy noise, ZERO speckled aliasing from afar (distance/footprint-filtered via fwidth!)
 * - Clean opaque flat-gouache color blocks with broad, calm directional brush washes ON 3D faces
 * - Crisp 3-tone warm-sunlit / airy-pastel-shadow cel-gouache separation (just like picture-book art!)
 * - Subtle crisp dry-brush highlight lift along sunlit roof ridges & grazing edges
 */
export const GOUACHE_UNIFORMS = {
  uShadowTint: { value: new THREE.Color('#86a6cc') },     // Clean airy sky-periwinkle watercolor shadow
  uHighlightTint: { value: new THREE.Color('#fff6e0') },  // Warm buttercream sunlit paint lift
  uEdgeInkTint: { value: new THREE.Color('#7a5b48') },    // Soft warm umber (unused for muddy outlines)
  uEdgeNightInk: { value: new THREE.Color('#2c4870') },
  uGouacheStrength: { value: 1.0 },
  uNightFactor: { value: 0.0 },
};

export const GOUACHE_GLSL_HELPERS = `
uniform vec3 uGShadowTint;
uniform vec3 uGHighlightTint;
uniform vec3 uGEdgeInkTint;
uniform vec3 uGEdgeNightInk;
uniform float uGStrength;
uniform float uGNightFactor;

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

  float pixelFootprint = length(dpx) + length(dpy);
  float fineFade = 1.0 - smoothstep(0.32, 1.35, pixelFootprint);

  // 2. Clean 3D Triplanar Broad Gouache Brushstrokes (locked to walls & roofs, NEVER noisy static!)
  vec3 an = abs(gNorm);
  vec2 faceUV;
  if (an.y >= an.x && an.y >= an.z) {
    // Roofs, terraces & hills: calm broad diagonal flat-brush sweep
    faceUV = vec2(wPos.x * 0.78 + wPos.z * 0.62, -wPos.x * 0.62 + wPos.z * 0.78) * 0.36;
  } else if (an.x >= an.z) {
    // Vertical building walls: clean horizontal flat-brush plaster strokes
    faceUV = vec2(wPos.z * 0.55, wPos.y * 0.92 - wPos.z * 0.05) * 0.48;
  } else {
    faceUV = vec2(wPos.x * 0.55, wPos.y * 0.92 - wPos.x * 0.05) * 0.48;
  }

  // Broad calm paint wash (always clean!) + crisp directional hog-bristle streaks (only when close!)
  float broadWash = _gnoise(vec2(faceUV.x * 0.35, faceUV.y * 0.85)) - 0.5;
  float fineStreak = (_gnoise(vec2(faceUV.x * 0.85, faceUV.y * 3.2)) - 0.5) * fineFade;
  float brush = broadWash * 0.68 + fineStreak * 0.32; // clean, silky -0.5 .. +0.5

  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 chroma = col / max(lum, 0.003);

  // 3. Clean, Luminous 3-Tone Storybook Gouache Value Stepping (crisp & healing, zero dark crush!)
  float bandInput = clamp(lum + brush * 0.065, 0.0, 2.0);
  float bands = 3.5;
  float scaled = bandInput * bands;
  float bandIdx = floor(scaled);
  float frac = fract(scaled);
  float stepped = (bandIdx + smoothstep(0.28, 0.72, frac)) / bands;
  float targetLum = mix(lum, max(stepped, lum * 0.92), 0.42 * uGStrength);
  vec3 painted = chroma * targetLum;

  // 4. Clean Warm-to-Cool Gouache Pigment Wash on 3D walls & roofs (calm painterly richness!)
  vec3 warmWash = painted * vec3(1.045, 1.015, 0.955);
  vec3 coolWash = painted * vec3(0.96, 0.995, 1.045);
  painted = mix(coolWash, warmWash, clamp(0.5 + broadWash * 1.15, 0.0, 1.0));
  painted *= 1.0 + brush * 0.068 * uGStrength;

  // 5. Airy Luminous Watercolor Shadows + Warm Sunlit Buttercream Lift
  float shadowMask = 1.0 - smoothstep(0.10, 0.42, lum + brush * 0.05);
  vec3 airyShadow = mix(painted * 0.96, uGShadowTint * (0.68 + lum * 0.86), 0.34);
  painted = mix(painted, airyShadow, shadowMask * (0.26 + 0.16 * uGNightFactor) * uGStrength);

  float hiMask = smoothstep(0.40, 0.96, lum + brush * 0.04);
  painted = mix(painted, painted * uGHighlightTint, hiMask * 0.24 * (1.0 - uGNightFactor * 0.65) * uGStrength);

  // 6. Crisp Sunlit Dry-Brush Rim Highlight on upward roof ridges & eaves (ZERO dark/muddy outline!)
  vec3 viewDir = normalize(cameraPosition - wPos);
  float grazing = 1.0 - abs(dot(gNorm, viewDir));
  float rimMask = smoothstep(0.62, 0.92, grazing) * smoothstep(0.25, 0.75, gNorm.y) * smoothstep(0.28, 0.75, lum);
  float chalkBreak = smoothstep(0.32, 0.72, _gnoise(faceUV * 2.4 + vec2(3.1, 7.4)));
  painted = mix(painted, mix(painted * 1.12, uGHighlightTint, 0.36), rimMask * chalkBreak * 0.38 * (1.0 - uGNightFactor * 0.75) * uGStrength);

  return painted;
}
`;
