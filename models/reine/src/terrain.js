import { fjordWater, waveNormal, glintGLSL } from './fjord.js';
import { simple, plainLand, plainWater } from './edition.js';
import { paintMaterial } from './pigment.js';
import { buildHarbour } from './harbour.js';
import { buildCoast } from './coast.js';
import * as THREE from 'three';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { survey } from './survey.js';

export const SEA_WATER_Y = 0;
export const WATER_THRESHOLD_M = 0;
export const getGroundHeight = (x, z) => survey.ground(x, z);
export const sampleRawElevationM = (x, z) => survey.ground(x, z) * 6;

export function getGroundSlope(x, z) {
  const eps = 2.0;
  const hx = (getGroundHeight(x + eps, z) - getGroundHeight(x - eps, z)) / (2 * eps);
  const hz = (getGroundHeight(x, z + eps) - getGroundHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
}

export function isSeaPoint(x, z) {
  return sampleRawElevationM(x, z) <= WATER_THRESHOLD_M;
}

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      zi = ring[i][1];
    const xj = ring[j][0],
      zj = ring[j][1];
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

export function buildSpatialMask(gisData, clearZones = []) {
  const bnds = gisData.meta?.bounds || { minX: -566, maxX: 566, minZ: -466, maxZ: 466 };
  const minX = Math.floor(bnds.minX),
    maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ),
    maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1,
    h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

  const stampPoly = (outer, holes, bit, pad = 0) => {
    if (!outer || outer.length < 3) return;
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const ix0 = Math.max(0, Math.floor(x0 - pad) - minX);
    const ix1 = Math.min(w - 1, Math.ceil(x1 + pad) - minX);
    const iz0 = Math.max(0, Math.floor(z0 - pad) - minZ);
    const iz1 = Math.min(h - 1, Math.ceil(z1 + pad) - minZ);

    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + iz + 0.5;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ix + 0.5;
        if (!pointInRing(px, pz, outer)) continue;
        let inHole = false;
        for (const hl of holes || []) {
          if (hl && hl.length >= 3 && pointInRing(px, pz, hl)) {
            inHole = true;
            break;
          }
        }
        if (!inHole) grid[iz * w + ix] |= bit;
      }
    }
  };

  for (const wt of gisData.waters || []) stampPoly(wt.outer, wt.holes, 8, 0.2);
  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.35);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0.15);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0.1);

  for (const cz of clearZones) {
    if (cz.r) {
      const r2 = cz.r * cz.r;
      for (let z = Math.floor(cz.z - cz.r); z <= Math.ceil(cz.z + cz.r); z++) {
        for (let x = Math.floor(cz.x - cz.r); x <= Math.ceil(cz.x + cz.r); x++) {
          if ((x - cz.x) * (x - cz.x) + (z - cz.z) * (z - cz.z) <= r2) {
            const ix = x - minX,
              iz = z - minZ;
            if (ix >= 0 && ix < w && iz >= 0 && iz < h) grid[iz * w + ix] |= 16;
          }
        }
      }
    }
  }

  return {
    getFlags(x, z) {
      const ix = Math.floor(x) - minX,
        iz = Math.floor(z) - minZ;
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix] | (survey.distance(x, z) < 0 ? 8 : 0);
    },
  };
}

/**
 * Builds the 1:1 Reine, Lofoten Fjord Granite Mountains, Rocky Islets, Draped E10/Village Roads,
 * Alpine Tarns, and Reinefjorden/Vestfjorden Arctic Sea.
 */
export function buildReineTerrainAndWater(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'ReineFjordTerrainAndWater';

  const groundGeo = survey.geometry;
  const surfaceHeight = survey.ground;

  const groundUniforms = {
    uNight: { value: 0 },
    uWinter: { value: 0 },
    meadow: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    road: { value: new THREE.Color() },
    path: { value: new THREE.Color() },
    uCliffDark: { value: new THREE.Color('#45505c') },
    uCliffMid: { value: new THREE.Color('#5c6976') },
    uSnowTint: { value: new THREE.Color('#f6fbff') },
  };

  const baseGroundMat = new THREE.MeshStandardMaterial({
    roughness: 0.93,
    metalness: 0.0,
    flatShading: false,
  });

  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMeadow = groundUniforms.meadow;
    shader.uniforms.uRoad = groundUniforms.road;
    shader.uniforms.uPath = groundUniforms.path;

    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGWinter = groundUniforms.uWinter;
    shader.uniforms.uGCliffDark = groundUniforms.uCliffDark;
    shader.uniforms.uGCliffMid = groundUniforms.uCliffMid;
    shader.uniforms.uGSnowTint = groundUniforms.uSnowTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute vec4 site; varying vec4 vSite; varying vec3 vTerrainPos;\nvarying vec3 vTerrainNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vSite = site;
         vTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vTerrainNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec4 vSite;
         uniform vec3 uRoad,uPath,uMeadow[3];

         uniform float uGNight;
         uniform float uGWinter;
         uniform vec3 uGCliffDark;
         uniform vec3 uGCliffMid;
         uniform vec3 uGSnowTint;
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNorm;
         float _lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _ln(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_lh(i), _lh(i + vec2(1.0, 0.0)), f.x),
                      mix(_lh(i + vec2(0.0, 1.0)), _lh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
`,
      )
      .replace(
        '#include <color_fragment>',
        simple
          ? plainLand
          : `#include <color_fragment>
         {
           vec2 xz = vTerrainPos.xz;
           float elev = max(0.0, vTerrainPos.y);
           vec3 nrm = normalize(vTerrainNorm);
           float steepness = 1.0 - nrm.y;

           // The DEM supplies the fold directions. Broken north faces and
           // glacial hollows stay blue, broad sunlit facets catch lichen.
           vec2 siteXZ=xz*.034;
           float patchTone=_ln(siteXZ+vec2(.88,-.41)*_ln(siteXZ*2.3));
           float inland=max(0.,(vSite.z-128.)*.25);
           float aspect=dot(nrm.xz,vec2(.45,.22));
           float shelter=smoothstep(0.,11.,inland);
           float biome=smoothstep(.16,.85,.58*patchTone+.23*_ln(xz*.087)+.19*shelter+aspect);
           diffuseColor.rgb=mix(mix(uMeadow[0],uMeadow[1],min(1.,biome*2.)),uMeadow[2],max(0.,biome*2.-1.));
           diffuseColor.rgb*=mix(vec3(.92,.96,.88),vec3(1.),uGWinter);
           float rock=smoothstep(.085,.245,steepness+(.48-patchTone)*.12+.14*smoothstep(28.,75.,elev));
           float ledge=smoothstep(.33,.94,nrm.y*.37+.28*nrm.z+.41*patchTone+nrm.x*.24+.12);
           float seam=_ln(xz*.134+vec2(-.107,.066)*elev);
           ledge=mix(ledge,smoothstep(.39,.72,seam),.21);
           vec3 stone=mix(uGCliffDark*.62,uGCliffMid*1.04,ledge);
           float outcrop=1.-smoothstep(.18,1.58+.8*patchTone,inland);
           stone*=mix(vec3(.52,.58,.64),vec3(1.),smoothstep(0.,1.72,inland));
           diffuseColor.rgb=mix(diffuseColor.rgb,stone,max(rock,outcrop));
           float snowLine=smoothstep(78.,105.,elev+14.*(patchTone-.5)+.037*vSite.y);
           float ledgeSnow=smoothstep(.52,.78,nrm.y+(patchTone-.5)*.26);
           diffuseColor.rgb=mix(diffuseColor.rgb,uGSnowTint,snowLine*ledgeSnow*.93);

           // Road, path, shoulder and yard are separate faces. Use clean
           // matte colours so the contact shadows carry all the modelling.
           int surface=int(vSite.x+.5);
           if(surface==1)diffuseColor.rgb=uRoad*.88;
           if(surface==2)diffuseColor.rgb=mix(uPath*.82,uRoad,.18);
           if(surface==3){
             vec3 paving=mix(uPath*.84,uRoad,.26);
             vec3 quayTint=mix(vec3(.72,.78,.82),vec3(1.06,1.00,.90),smoothstep(.15,6.,inland));
             diffuseColor.rgb=paving*quayTint*(.90+.18*patchTone);
           }
           if(surface==4)diffuseColor.rgb=uRoad*.88;
           if(surface==5)diffuseColor.rgb=vec3(.022,.11,.16);
           float ao=vSite.y/255.*mix(.45,.96,uGShadowDepth);
           diffuseColor.rgb*=1.-vec3(1.,.96,.88)*ao;
         }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        `
      #include <normal_fragment_begin>
      vec3 faceNormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      normal=normalize(mix(normal,faceNormal,${simple ? '.48' : '.62'}*smoothstep(2.0,11.,vTerrainPos.y)));
    `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(.38,.147,.032)*vSite.w/255.*uGNight*uGNight;
    `,
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'reine-lofoten-granite-v1';

  const groundMat = simple
    ? applyBoundaryFade(baseGroundMat)
    : applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.88, threshold: 0.48 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  groundMat.side = THREE.DoubleSide;
  groundMat.shadowSide = THREE.BackSide;
  group.add(groundMesh);
  buildCoast(group);

  // =========================================================================
  // REINEFJORDEN & VESTFJORDEN ARCTIC SEA WATER SHADER (SEA_WATER_Y = 0.0)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#2e8599') },
    uShallow: { value: new THREE.Color('#206284') },
    uDeep: { value: new THREE.Color('#153d61') },
    uFoam: { value: new THREE.Color('#d8eef5') },
    uNight: { value: 0 },
  };

  const seaGeo = survey.sea;

  const rawWaterMat = new THREE.MeshStandardMaterial({
    color: '#206284',
    roughness: 0.28,
    metalness: 0.08,
    flatShading: false,
  });

  rawWaterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterUniforms.uTime;
    shader.uniforms.uShoreCol = waterUniforms.uShore;
    shader.uniforms.uShallow = waterUniforms.uShallow;
    shader.uniforms.uDeep = waterUniforms.uDeep;
    shader.uniforms.uFoam = waterUniforms.uFoam;
    shader.uniforms.uWaterNight = waterUniforms.uNight;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec2 vWaterXZ;
attribute float coast, openness; varying float vCoast, vOpenness;
${simple ? '' : 'attribute float waveDistance; varying float vWaveDistance;'}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
vCoast=coast; vOpenness=openness;
${simple ? '' : 'vWaveDistance=waveDistance;'}`,
      );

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
         varying float vCoast, vOpenness;
         varying vec2 vWaterXZ;
         ${simple ? '' : glintGLSL}`,
      )
      .replace('#include <color_fragment>', simple ? plainWater : fjordWater);
    if (!simple)
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', waveNormal);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += fjordAuroraGlow;`)
      .replace(
        '#include <opaque_fragment>',
        `
      outgoingLight-=reflectedLight.directSpecular*.38;
      #include <opaque_fragment>`,
      );
  };
  rawWaterMat.customProgramCacheKey = () => 'reine-fjord-water-v1';
  const waterMat = applyBoundaryFade(rawWaterMat);
  const seaMesh = new THREE.Mesh(seaGeo, waterMat);
  seaMesh.name = 'ReineWater';
  seaMesh.receiveShadow = true;
  group.add(seaMesh);

  buildHarbour(group);
  paintMaterial(groundMat, 0);
  paintMaterial(waterMat, 3);
  scene.add(group);

  function updateSeason(state) {
    groundUniforms.uWinter.value = state.weights[3];
    groundUniforms.uCliffDark.value.copy(state.cliffDark);
    groundUniforms.uCliffMid.value.copy(state.cliffMid);
    groundUniforms.uSnowTint.value.copy(state.snowTint);

    groundUniforms.road.value.copy(state.roadColor);
    groundUniforms.path.value.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);

    const [dark, mid, light] = groundUniforms.meadow.value;
    dark.copy(state.grassDark);
    mid.copy(state.grassMid);

    light.copy(state.grassLight);
  }

  return {
    group,
    surfaceHeight,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed;
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
