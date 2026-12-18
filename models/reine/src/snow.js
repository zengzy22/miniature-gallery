import { simple } from './edition.js';
import * as THREE from 'three';
import { GOUACHE_UNIFORMS, GOUACHE_GLSL_HELPERS } from './gouache_shader.js';

/**
 * Shared global uniforms driving the thin settled snow layer across
 * all buildings, roofs, plazas, roads, bridges, and upper foliage.
 */
export const SNOW_UNIFORMS = {
  uSnowAmount: { value: 0.0 },
  uSnowColor: { value: new THREE.Color('#f4f8fc') },
};

/**
 * Shared global uniforms for silky rounded-corner world-space edge dissolve:
 * seamlessly melts the outer ~120 units of the map into scene.background with ZERO hard border!
 */
export const BOUNDARY_UNIFORMS = {
  uMapBounds: { value: new THREE.Vector4(-590, 750, -400, 380) }, // minX, maxX, minZ, maxZ
  uEdgeColor: { value: new THREE.Color('#93ce86') },
  uEdgeFadeWidth: { value: 165.0 },
};

/**
 * Injects a silky rounded-corner boundary dissolve onto any MeshStandardMaterial / MeshBasicMaterial
 * (works on both Mesh and InstancedMesh, safely chains on top of other onBeforeCompile hooks).
 */
export function applyBoundaryFade(material) {
  if (!material || material.userData?.hasBoundaryFade) return material;
  material.userData = { ...(material.userData || {}), hasBoundaryFade: true };

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  const isAdditive = material.blending === THREE.AdditiveBlending;
  const isTransparent = !!material.transparent;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);

    shader.uniforms.uMapBounds = BOUNDARY_UNIFORMS.uMapBounds;
    shader.uniforms.uEdgeColor = BOUNDARY_UNIFORMS.uEdgeColor;
    shader.uniforms.uEdgeFadeWidth = BOUNDARY_UNIFORMS.uEdgeFadeWidth;
    shader.uniforms.uGShadowTint = GOUACHE_UNIFORMS.uShadowTint;
    shader.uniforms.uGHighlightTint = GOUACHE_UNIFORMS.uHighlightTint;
    shader.uniforms.uGEdgeInkTint = GOUACHE_UNIFORMS.uEdgeInkTint;
    shader.uniforms.uGEdgeNightInk = GOUACHE_UNIFORMS.uEdgeNightInk;
    shader.uniforms.uGStrength = GOUACHE_UNIFORMS.uGouacheStrength;
    shader.uniforms.uGChroma = GOUACHE_UNIFORMS.uChroma;
    shader.uniforms.uGBrushAmp = GOUACHE_UNIFORMS.uBrushAmp;
    shader.uniforms.uGNightFactor = GOUACHE_UNIFORMS.uNightFactor;
    shader.uniforms.uGShadowDepth = GOUACHE_UNIFORMS.uShadowDepth;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vEdgeWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 _edgeWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           _edgeWp = instanceMatrix * _edgeWp;
         #endif
         _edgeWp = modelMatrix * _edgeWp;
         vEdgeWorldPos = _edgeWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec4 uMapBounds;
         uniform vec3 uEdgeColor;
         uniform float uEdgeFadeWidth;
         varying vec3 vEdgeWorldPos;
         ${GOUACHE_GLSL_HELPERS}`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
           gl_FragColor.rgb = _applyGouachePaint(gl_FragColor.rgb, vEdgeWorldPos);
           float _rawDx = min(vEdgeWorldPos.x - uMapBounds.x, uMapBounds.y - vEdgeWorldPos.x);
           float _rawDz = min(vEdgeWorldPos.z - uMapBounds.z, uMapBounds.w - vEdgeWorldPos.z);
           float _rawEdge = min(_rawDx, _rawDz);
           float _wobAmp = smoothstep(4.0, max(12.0, uEdgeFadeWidth * 0.72), _rawEdge);
           float _wob = (sin(vEdgeWorldPos.x * 0.015 + vEdgeWorldPos.z * 0.011) * 7.5
                       + cos(vEdgeWorldPos.z * 0.021 - vEdgeWorldPos.x * 0.010) * 5.0) * _wobAmp;
           float _dx = _rawDx + _wob;
           float _dz = _rawDz - _wob * 0.7;
           float _cx = max(0.0, uEdgeFadeWidth - _dx);
           float _cz = max(0.0, uEdgeFadeWidth - _dz);
           float _edgeT = clamp(length(vec2(_cx, _cz)) / max(1.0, uEdgeFadeWidth), 0.0, 1.0);
           float _sFade = _edgeT * _edgeT * (3.0 - 2.0 * _edgeT);
           float _safetyEdge = 1.0 - smoothstep(1.0, 9.0, _rawEdge);
           float _fade = max(_safetyEdge, clamp(pow(_sFade, 1.32), 0.0, 1.0));
           ${isAdditive
             ? 'gl_FragColor.rgb *= (1.0 - _fade); gl_FragColor.a *= (1.0 - _fade);'
             : (isTransparent
               ? 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uEdgeColor, _fade); gl_FragColor.a *= (1.0 - _fade);'
               : 'if (!gl_FrontFacing) { gl_FragColor = vec4(uEdgeColor, 1.0); } else { gl_FragColor.rgb = mix(gl_FragColor.rgb, uEdgeColor, _fade); }')}
         }
         #include <dithering_fragment>`
      );
  };

  material.customProgramCacheKey = () => `${prevKey}|gouache_edgefade_v9_${isAdditive ? 'add' : isTransparent ? 'tr' : 'op'}`;
  material.needsUpdate = true;
  return material;
}

/**
 * Injects a physically-coherent thin white snow coating onto any MeshStandardMaterial
 * (works on standard Mesh and InstancedMesh alike!).
 *
 * Options:
 * - coverage: 0..1 max snow opacity on flat upward-facing surfaces (default 0.92)
 * - threshold: minimum worldNormal.y to catch snow (default 0.42; lower catches steeper roofs/domes)
 * - pattern: 'roof' | 'pavement' | 'road' | 'foliage' | 'ground'
 *   - 'roof': crisp even white snow blanket with soft organic drift edge
 *   - 'pavement': thin snow dusting where warm stone subtly peeks through footprints/paths
 *   - 'road': thin snow on curbs/shoulders & light powdery dusting across asphalt lanes so the street grid remains legible!
 *   - 'foliage': fluffy snow caps resting on upper facets of trees
 */
export function applySnowCoating(material, options = {}) {
  const {
    coverage = 0.9,
    threshold = 0.42,
    pattern = 'roof',
  } = options;

  const patternId =
    pattern === 'road' ? 1.0 : pattern === 'pavement' ? 2.0 : pattern === 'foliage' ? 3.0 : 0.0;

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey() : '';

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);

    shader.uniforms.uSnowAmount = SNOW_UNIFORMS.uSnowAmount;
    shader.uniforms.uSnowColor = SNOW_UNIFORMS.uSnowColor;
    shader.uniforms.uSnowCoverage = { value: coverage };
    shader.uniforms.uSnowThreshold = { value: threshold };
    shader.uniforms.uSnowPattern = { value: patternId };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vSnowWorldPos;
         varying vec3 vSnowWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 _snowWp = vec4(transformed, 1.0);
         vec3 _snowWn = objectNormal;
         #ifdef USE_INSTANCING
           _snowWp = instanceMatrix * _snowWp;
           _snowWn = mat3(instanceMatrix) * _snowWn;
         #endif
         _snowWp = modelMatrix * _snowWp;
         vSnowWorldPos = _snowWp.xyz;
         vSnowWorldNormal = normalize(mat3(modelMatrix) * _snowWn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uSnowAmount;
         uniform vec3 uSnowColor;
         uniform float uSnowCoverage;
         uniform float uSnowThreshold;
         uniform float uSnowPattern;
         varying vec3 vSnowWorldPos;
         varying vec3 vSnowWorldNormal;

         float _snowHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float _snowNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(_snowHash(i), _snowHash(i + vec2(1.0, 0.0)), u.x),
             mix(_snowHash(i + vec2(0.0, 1.0)), _snowHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         if (uSnowAmount > 0.002) {
           float upMask = smoothstep(uSnowThreshold, uSnowThreshold + 0.34, vSnowWorldNormal.y);
           float drift = ${simple ? '0.5' : '_snowNoise(vSnowWorldPos.xz * 0.19) * 0.55 + _snowNoise(vSnowWorldPos.xz * 0.62) * 0.45'};

           float snowMask = upMask * uSnowCoverage;

           if (uSnowPattern > 0.5 && uSnowPattern < 1.5) {
             // Road: thin powdery snow with softer tire-cleared subtle variation so D.C. grid stays crisp
             snowMask *= (0.48 + 0.42 * drift);
           } else if (uSnowPattern > 1.5 && uSnowPattern < 2.5) {
             // Pavement / plaza: crisp thin blanket with delicate natural drifts
             snowMask *= (0.72 + 0.28 * drift);
           } else if (uSnowPattern > 2.5) {
             // Foliage crowns: snowy white frosted cap sitting on top facets
             snowMask = smoothstep(0.28, 0.72, vSnowWorldNormal.y + (drift - 0.5) * 0.26) * uSnowCoverage;
           } else {
             // Roofs & architectural ledges: clean even thin snow layer
             snowMask *= (0.86 + 0.14 * drift);
           }

           float finalSnow = clamp(snowMask * uSnowAmount, 0.0, 0.96);
           // Subtle cool crystalline brightness lift on sunlit snow
           vec3 snowCol = uSnowColor * (0.96 + 0.05 * drift);
           diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, finalSnow);
         }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         if (uSnowAmount > 0.002) {
           float _sUp = smoothstep(uSnowThreshold, uSnowThreshold + 0.34, vSnowWorldNormal.y);
           roughnessFactor = mix(roughnessFactor, 0.9, clamp(_sUp * uSnowAmount * uSnowCoverage, 0.0, 1.0));
         }`
      );
  };

  material.customProgramCacheKey = () => `${prevKey}|snow_${pattern}_${coverage}_${threshold}`;
  material.needsUpdate = true;
  return applyBoundaryFade(material);
}

/**
 * Builds a watertight vertical mist-curtain skirt around all 4 perimeter edges of a displaced
 * PlaneGeometry terrain mesh, dropping down to y = -150 in pure uEdgeColor (depthWrite: true).
 * Combined with DoubleSide + !gl_FrontFacing mist masking, this makes it geometrically impossible
 * to ever peek underneath a mountain or see a terrain backface/cutout edge from any camera angle!
 */
export function attachTerrainMistSkirt(terrainMesh, bottomY = -150) {
  if (!terrainMesh || !terrainMesh.geometry || terrainMesh.userData?.hasMistSkirt) return null;
  const geo = terrainMesh.geometry;
  if(geo.index && geo.attributes.site){
    const p=geo.attributes.position, index=geo.index.array, edges=[];
    for(let k=0;k<index.length;k+=3)for(let j=0;j<3;j++){
      const a=index[k+j],b=index[k+(j+1)%3];
      const x=p.getX(a),u=p.getX(b),z=p.getZ(a),v=p.getZ(b);
      if(!((x===u&&Math.abs(x)===566)||(z===v&&(z===466||z===-560))))continue;
      edges.push(x,p.getY(a),z,u,p.getY(b),v,x,-1,z, u,p.getY(b),v,u,-1,v,x,-1,z);
    }
    const sides=new THREE.BufferGeometry();
    sides.setAttribute('position',new THREE.Float32BufferAttribute(edges,3));
    const mat=new THREE.MeshBasicMaterial({color:BOUNDARY_UNIFORMS.uEdgeColor.value,side:THREE.DoubleSide});
    mat.color=BOUNDARY_UNIFORMS.uEdgeColor.value;
    const base=new THREE.Mesh(sides,mat);
    base.userData.skipBoundaryFade=terrainMesh.userData.hasMistSkirt=true;
    terrainMesh.add(base);
    return base;
  }
  const params = geo.parameters;
  if (!params || !params.widthSegments || !params.heightSegments) return null;
  const segX = params.widthSegments;
  const segZ = params.heightSegments;
  const cols = segX + 1;
  const rows = segZ + 1;
  const pos = geo.attributes.position;
  if (!pos || pos.count !== cols * rows) return null;

  terrainMesh.userData.hasMistSkirt = true;
  const verts = [];
  const pushEdge = (indices) => {
    for (let i = 0; i < indices.length - 1; i++) {
      const a = indices[i], b = indices[i + 1];
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      // Two triangles forming vertical curtain quad down to bottomY
      verts.push(ax, ay, az,  bx, by, bz,  ax, bottomY, az);
      verts.push(bx, by, bz,  bx, bottomY, bz,  ax, bottomY, az);
    }
  };
  const topRow = [], botRow = [], leftCol = [], rightCol = [];
  for (let x = 0; x < cols; x++) {
    topRow.push(x);
    botRow.push((rows - 1) * cols + x);
  }
  for (let z = 0; z < rows; z++) {
    leftCol.push(z * cols);
    rightCol.push(z * cols + (cols - 1));
  }
  pushEdge(topRow);
  pushEdge(botRow);
  pushEdge(leftCol);
  pushEdge(rightCol);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const skirtMat = new THREE.ShaderMaterial({
    uniforms: { uEdgeColor: BOUNDARY_UNIFORMS.uEdgeColor },
    vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uEdgeColor; void main() { gl_FragColor = vec4(uEdgeColor, 1.0); }`,
    side: THREE.DoubleSide,
    depthWrite: true,
    depthTest: true,
    fog: false,
  });
  skirtMat.userData.skipBoundaryFade = true;
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'TerrainPerimeterMistSkirt';
  skirtMesh.userData.skipBoundaryFade = true;
  skirtMesh.castShadow = false;
  skirtMesh.receiveShadow = false;
  skirtMesh.frustumCulled = false;
  terrainMesh.add(skirtMesh);
  return skirtMesh;
}

/**
 * Safety sweep:
 * 1) Guarantees EVERY mesh material (windows, shutters, frames, piers, lanterns, boats, props)
 *    shares the exact same radial boundary dissolve so NO element can ever float in the mist.
 * 2) Automatically seals terrain ground meshes with DoubleSide backface mist masking +
 *    a watertight 4-wall vertical mist curtain so terrain backsides can never show through.
 */
export function ensureSceneBoundaryFade(root) {
  if (!root || typeof root.traverse !== 'function') return;
  const seen = new Set();
  const terrainCandidates = [];
  root.traverse((obj) => {
    if (!obj) return;
    if (obj.userData?.skipBoundaryFade) return;
    if (obj.name === 'DioramaSilkyPikachu' || obj.name === 'DioramaWhiteUsagi') return;
    let p = obj.parent;
    while (p) {
      if (p.userData?.skipBoundaryFade || p.name === 'DioramaSilkyPikachu' || p.name === 'DioramaWhiteUsagi') return;
      p = p.parent;
    }
    if (!obj.isMesh && !obj.isInstancedMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (mat.isShaderMaterial || mat.userData?.skipBoundaryFade) continue;
      if (!mat.userData?.hasBoundaryFade) {
        applyBoundaryFade(mat);
      }
    }
    // Detect high-res PlaneGeometry terrain sheet and seal its underside & perimeter!
    const gp = obj.geometry?.parameters;
    if (obj.geometry?.attributes?.site || (obj.isMesh && !obj.isInstancedMesh && gp && gp.widthSegments >= 90 && gp.heightSegments >= 70 && (gp.width >= 250 || gp.height >= 250))) {
      terrainCandidates.push(obj);
    }
  });
  for (const tMesh of terrainCandidates) {
    const mats = Array.isArray(tMesh.material) ? tMesh.material : [tMesh.material];
    for (const mat of mats) {
      if (mat && !mat.transparent) {
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
      }
    }
    attachTerrainMistSkirt(tMesh, -150);
  }
}
