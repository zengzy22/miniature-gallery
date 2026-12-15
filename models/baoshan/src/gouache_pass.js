import * as THREE from 'three';

/**
 * Razor-Sharp, Zero-Blur "Dry-Chalk / Hand-Painted Gouache Edge" Pass!
 *
 * - 100% ZERO fullscreen paper overlay & ZERO blur/averaging (every pixel is a single crisp sample!)
 * - 100% ZERO muddy black/brown outlines (just like clean storybook flat-gouache illustration!)
 * - Tight 1.0 CSS-px edge detector ONLY fires right along real silhouette & architectural face edges
 *   so tiny 4–8px pagoda eaves, windows, and bridges stay 100% sharp and legible!
 * - Strictly on those 1-px face/silhouette edges, applies a crisp, pan-tracked ±0.9–1.25 CSS-px
 *   chalk-tooth edge nick perpendicular to the edge — breaking ruler-straight CGI diagonals into
 *   authentic, crisp hand-painted brush edges with ZERO blur and ZERO extra polygons!
 */
export function createGouachePostShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uCssRes: { value: new THREE.Vector2(1440, 900) },
      uPanOffset: { value: new THREE.Vector2(0, 0) },
      uTime: { value: 0 },
      uNight: { value: 0 },
      uInkColor: { value: new THREE.Color('#7a5b48') },
      uNightInk: { value: new THREE.Color('#2c4973') },
      uEdgeShift: { value: 1.0 }, // 1.0 = standard storybook, 0.42 = fine restrained brush edge
      uEdgeFreq: { value: 1.0 },  // 1.0 = standard tooth, 1.55 = finer delicate tooth
      uEnabled: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform vec2 uCssRes;
      uniform vec2 uPanOffset;
      uniform float uTime;
      uniform float uNight;
      uniform vec3 uInkColor;
      uniform vec3 uNightInk;
      uniform float uEdgeShift;
      uniform float uEdgeFreq;
      uniform float uEnabled;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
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

      float luma(vec3 c) {
        return dot(c, vec3(0.2126, 0.7152, 0.0722));
      }

      void main() {
        vec4 center = texture2D(tDiffuse, vUv);
        if (uEnabled < 0.5) {
          gl_FragColor = center;
          return;
        }

        // Work in crisp CSS logical pixels (Retina 2x keeps every edge razor-sharp!)
        vec2 cssTexel = 1.0 / max(uCssRes, vec2(1.0));
        vec2 scenePx = vUv * uCssRes + uPanOffset;

        // 1. Ultra-tight 4-tap edge detection at +-0.95 CSS px (NEVER swallows small buildings/windows!)
        vec2 d = cssTexel * 0.95;
        vec3 cL = texture2D(tDiffuse, vUv + vec2(-d.x, 0.0)).rgb;
        vec3 cR = texture2D(tDiffuse, vUv + vec2( d.x, 0.0)).rgb;
        vec3 cU = texture2D(tDiffuse, vUv + vec2(0.0,  d.y)).rgb;
        vec3 cD = texture2D(tDiffuse, vUv + vec2(0.0, -d.y)).rgb;

        float lumL = luma(cL), lumR = luma(cR), lumU = luma(cU), lumD = luma(cD);
        vec2 gradVec = vec2(lumR - lumL, lumU - lumD);
        float gradCol = length(cR - cL) + length(cU - cD);
        float gradLum = abs(gradVec.x) + abs(gradVec.y);
        float rawEdge = max(gradCol * 0.78, gradLum * 1.35);
        float edgeMask = smoothstep(0.085, 0.28, rawEdge);

        // Flat interiors pass straight through untouched (100% crisp, ZERO screen texture!)
        if (edgeMask < 0.01) {
          gl_FragColor = center;
          return;
        }

        // 2. Razor-Sharp Dry-Chalk / Gouache Edge Tooth (ONLY +-0.95..1.25 CSS px perpendicular to edge!)
        //    NO neighbor blurring, NO wide 3.5px smearing, NO muddy dark outlines!
        float gLen = length(gradVec);
        vec2 edgeN = gLen > 0.002 ? (gradVec / gLen) : vec2(0.707, 0.707);
        vec2 edgeT = vec2(-edgeN.y, edgeN.x);

        float along = dot(scenePx, edgeT);
        float across = dot(scenePx, edgeN);

        // Crisp Procreate dry-gouache chalk-tooth variation along the edge boundary (scales smoothly per style!)
        float handDrift  = (vnoise(scenePx * (0.14 * uEdgeFreq) + vec2(2.7, 5.1)) - 0.5) * 2.0;
        float chalkTooth = (smoothstep(0.22, 0.78, vnoise(vec2(along * (0.58 * uEdgeFreq), across * (0.25 * uEdgeFreq)) + vec2(11.3, 4.7))) - 0.5) * 2.0;

        float shiftPx = (handDrift * 0.42 + chalkTooth * 0.85) * edgeMask * uEdgeShift;
        vec2 sampleUv = clamp(vUv + edgeN * (shiftPx * cssTexel), cssTexel, 1.0 - cssTexel);

        // Single sharp texture fetch — preserves 100% Retina clarity!
        gl_FragColor = texture2D(tDiffuse, sampleUv);
      }
    `,
  };
}
