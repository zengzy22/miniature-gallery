import * as THREE from 'three';

/**
 * True Optical Tilt-Shift Miniature Lens Shader ("中间实、周围虚", zero milky fog!):
 * - Elliptical center-sharp focal zone + creamy optical periphery blur (strongest at top/bottom & corners)
 * - 13-tap smooth bokeh kernel per separable pass
 * - Subtle optical miniature vibrancy & clarity preservation
 */
const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export function createTiltShiftShader(isVertical) {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uFocusCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uFocusRadius: { value: 0.18 },
      uBlurStrength: { value: 6.4 },
      uEnabled: { value: 1.0 },
      uDirection: { value: isVertical ? new THREE.Vector2(0, 1) : new THREE.Vector2(1, 0) },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform vec2 uFocusCenter;
      uniform float uFocusRadius;
      uniform float uBlurStrength;
      uniform float uEnabled;
      uniform vec2 uDirection;

      varying vec2 vUv;

      void main() {
        if (uEnabled < 0.5) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }

        // Elliptical optical tilt-shift mask: razor-sharp in the middle, smoothly blurred around edges & corners!
        // Weighted stronger vertically (classic tilt-shift lens plane) + gentle horizontal periphery falloff
        vec2 delta = (vUv - uFocusCenter) * vec2(0.62, 1.08);
        float radial = length(delta);
        float vert = abs(vUv.y - uFocusCenter.y);
        float metric = mix(vert, radial, 0.55);

        float dist = max(0.0, metric - uFocusRadius);
        float blurAmt = smoothstep(0.0, 0.36, dist);
        blurAmt = pow(blurAmt, 1.45) * uBlurStrength;

        if (blurAmt < 0.08) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }

        vec2 texel = uDirection / uResolution;
        vec2 stepVec = texel * blurAmt;

        // 13-tap creamy optical bokeh kernel
        vec4 sum = vec4(0.0);
        sum += texture2D(tDiffuse, vUv - stepVec * 6.0) * 0.025;
        sum += texture2D(tDiffuse, vUv - stepVec * 5.0) * 0.044;
        sum += texture2D(tDiffuse, vUv - stepVec * 4.0) * 0.068;
        sum += texture2D(tDiffuse, vUv - stepVec * 3.0) * 0.094;
        sum += texture2D(tDiffuse, vUv - stepVec * 2.0) * 0.118;
        sum += texture2D(tDiffuse, vUv - stepVec * 1.0) * 0.136;
        sum += texture2D(tDiffuse, vUv)                  * 0.144;
        sum += texture2D(tDiffuse, vUv + stepVec * 1.0) * 0.136;
        sum += texture2D(tDiffuse, vUv + stepVec * 2.0) * 0.118;
        sum += texture2D(tDiffuse, vUv + stepVec * 3.0) * 0.094;
        sum += texture2D(tDiffuse, vUv + stepVec * 4.0) * 0.068;
        sum += texture2D(tDiffuse, vUv + stepVec * 5.0) * 0.044;
        sum += texture2D(tDiffuse, vUv + stepVec * 6.0) * 0.025;
        sum /= 1.114;

        gl_FragColor = sum;
      }
    `,
  };
}
