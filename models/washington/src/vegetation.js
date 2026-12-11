import * as THREE from 'three';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { getGroundHeight } from './gis_terrain.js';
import { createWindFoliageMat, createContactShadowTexture } from './surface_shaders.js';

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

function createFacetedCanopyGeometry(radius, detail, seed, squashY = 0.9) {
  const rand = mulberry32(seed);
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  const pos = raw.attributes.position;

  const offsetMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    let scale = offsetMap.get(key);
    if (scale === undefined) {
      scale = 0.88 + rand() * 0.24;
      offsetMap.set(key, scale);
    }
    pos.setXYZ(i, x * scale, y * scale * squashY, z * scale);
  }

  const nonIndexed = raw.toNonIndexed();
  raw.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

// ============================================================================
// COLOR DEPTH GRADIENT:
//   Deepest: Lawn Grass (绿地最深) -> Medium: Park Groves (公园树居中) -> Lightest: Street Trees (行道树最浅!)
// ============================================================================
const STREET_TREE_COLORS = {
  pastel: {
    spring: new THREE.Color('#a4cfa6'),
    summer: new THREE.Color('#93c297'),
    autumn: new THREE.Color('#e6ba74'),
    winter: new THREE.Color('#e6eef6'),
  },
  maquette: {
    spring: new THREE.Color('#aec29e'),
    summer: new THREE.Color('#9eb58f'),
    autumn: new THREE.Color('#dcc084'),
    winter: new THREE.Color('#ecebe7'),
  },
  painterly: {
    spring: new THREE.Color('#96d66e'),
    summer: new THREE.Color('#84c75e'),
    autumn: new THREE.Color('#ebb85e'),
    winter: new THREE.Color('#e6f1fc'),
  },
  postcard: {
    spring: new THREE.Color('#acc478'),
    summer: new THREE.Color('#9cb86a'),
    autumn: new THREE.Color('#e8af5d'),
    winter: new THREE.Color('#f0ece3'),
  },
};

// Park interior trees: unified calm medium-fresh green (brighter than deep lawn, deeper than bright street trees!)
const PARK_TREE_PALETTES = {
  pastel: {
    green: {
      spring: ['#80b387', '#89bc8f', '#77aa7f'],
      summer: ['#72a67d', '#7baf85', '#699d75'],
      autumn: ['#d28e64', '#c57e5d', '#dda568'],
      winter: ['#d0dae6', '#dae3ee', '#c6d1de'],
    },
    accent: {
      spring: ['#f5adc3', '#fac2d4', '#ec9bb5'],
      summer: ['#ea94a8', '#f2a6b8', '#df849a'],
      autumn: ['#db6f5e', '#e68c5e', '#cd6056'],
      winter: ['#e4d9e4', '#ede3ed', '#dad0db'],
    },
  },
  maquette: {
    green: {
      spring: ['#90a881', '#98b088', '#879f79'],
      summer: ['#829c74', '#8aa47b', '#79936c'],
      autumn: ['#c89368', '#bb8560', '#d4a470'],
      winter: ['#dddcd7', '#e6e4df', '#d3d1cc'],
    },
    accent: {
      spring: ['#e8bab8', '#f0cac8', '#deaba9'],
      summer: ['#daa4a2', '#e4b2b1', '#ce9694'],
      autumn: ['#d28066', '#dc966e', '#c4725c'],
      winter: ['#e9e1de', '#f2ebe9', '#e0d8d5'],
    },
  },
  painterly: {
    green: {
      spring: ['#73af50', '#84bd5b', '#639d45'],
      summer: ['#5fa047', '#6faf50', '#508f3d'],
      autumn: ['#d49748', '#c46c44', '#dfb856'],
      winter: ['#c5d0dc', '#d3dce6', '#b7c3d1'],
    },
    accent: {
      spring: ['#dfa0b2', '#e7b5c3', '#d28da1'],
      summer: ['#db94a6', '#e4a6b5', '#cf8497'],
      autumn: ['#d46848', '#df834c', '#c25842'],
      winter: ['#e2e7ef', '#ecf0f6', '#d6dde8'],
    },
  },
  postcard: {
    green: {
      spring: ['#8aa65c', '#93af64', '#819d54'],
      summer: ['#7b9950', '#84a258', '#729049'],
      autumn: ['#d47e4c', '#c66d46', '#e0994f'],
      winter: ['#dcd6ce', '#e5dfd7', '#d2cbc3'],
    },
    accent: {
      spring: ['#ef9689', '#f7ada0', '#e48478'],
      summer: ['#e48177', '#ee958a', '#d77269'],
      autumn: ['#dc6049', '#ea814b', '#cb5341'],
      winter: ['#ebe1da', '#f3eae4', '#e2d7d0'],
    },
  },
};

const PARSED_PARK = {};
for (const sk of Object.keys(PARK_TREE_PALETTES)) {
  PARSED_PARK[sk] = {};
  for (const sp of ['green', 'accent']) {
    PARSED_PARK[sk][sp] = {
      spring: PARK_TREE_PALETTES[sk][sp].spring.map((h) => new THREE.Color(h)),
      summer: PARK_TREE_PALETTES[sk][sp].summer.map((h) => new THREE.Color(h)),
      autumn: PARK_TREE_PALETTES[sk][sp].autumn.map((h) => new THREE.Color(h)),
      winter: PARK_TREE_PALETTES[sk][sp].winter.map((h) => new THREE.Color(h)),
    };
  }
}

function injectWindSway(material, timeUniform, strength = 0.24) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.uniforms.uWindStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;\nvarying float vCanopyY;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyY = position.y;
         vec3 _instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           _instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float _gEnv = 0.55 + 0.55 * sin(uWindTime * 0.72 + _instPos.x * 0.022 + _instPos.z * 0.018);
         float _gust = sin(uWindTime * 1.65 + _instPos.x * 0.07 + _instPos.z * 0.055);
         float _flutter = cos(uWindTime * 2.85 + _instPos.x * 0.13 - _instPos.z * 0.11) * 0.28;
         float _swayH = smoothstep(-0.95, 0.85, position.y);
         float _sw = (_gust + _flutter) * uWindStrength * _gEnv * _swayH;
         transformed.x += _sw;
         transformed.z += _sw * 0.62;
         transformed.y -= abs(_sw) * 0.14;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vCanopyY;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           float aoT = smoothstep(-1.05, 0.95, vCanopyY);
           diffuseColor.rgb *= mix(vec3(0.76, 0.89, 0.86), vec3(1.06, 1.04, 0.94), aoT);
         }`
      );
  };
  material.customProgramCacheKey = () => `dc-ao-wind-sway-${strength}`;
  return material;
}

/**
 * Ultra-Dense Botanical Ecosystem (~34,000+ instanced trees in only 5 draw calls!):
 * 1. Pure-Sphere Deeper Street Trees (纯球体行道树, ~13,000 trees):
 *    - Smooth pure spheres (`SphereGeometry`) kissing tightly shoulder-to-shoulder (spacing ~1.12, diam ~1.44)!
 *    - Unified deeper architectural green along ALL major avenues, intersections, Mall & Ellipse!
 * 2. Ultra-Dense Deeper Park Groves (更深更密集的公园组团林, ~21,000+ trees):
 *    - Tightly packed overlapping botanical clusters (`minSpacing = 0.82`) filling Monument Grounds,
 *      Constitution Gardens, Tidal Basin, Ellipse flanks, Lafayette Sq & Capitol Hill!
 *    - Unified deeper forest-emerald green (darker than street trees!) + tasteful pink/red blossom clusters!
 */
export function buildVegetation(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'Vegetation';

  const rand = mulberry32(20260412);
  const parkTrees = [];
  const streetTrees = [];

  const cellSize = 1.1;
  const cellMap = new Map();
  const cellKey = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  function hasNearby(x, z, minD) {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    const minSq = minD * minD;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = cellMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const ddx = t.x - x;
          const ddz = t.z - z;
          if (ddx * ddx + ddz * ddz < minSq) return true;
        }
      }
    }
    return false;
  }

  function registerInHash(t) {
    const k = cellKey(t.x, t.z);
    let arr = cellMap.get(k);
    if (!arr) {
      arr = [];
      cellMap.set(k, arr);
    }
    arr.push(t);
  }

  // =========================================================================
  // PART A: TIGHT LOW-POLY STREET TREES ACROSS FULL 2x x 2x CITY BOUNDS
  // =========================================================================
  const bnds = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const MAX_STREET_TREES = 28000;

  function tryPushStreetTree(x, z, minSpacing = 1.12) {
    if (streetTrees.length >= MAX_STREET_TREES) return false;
    if (x < bnds.minX + 3 || x > bnds.maxX - 3 || z < bnds.minZ + 3 || z > bnds.maxZ - 3) return false;
    if (Math.hypot(x, z) < 13.5) return false;

    const f = spatialMask.getFlags(x, z);
    if ((f & 1) !== 0 || (f & 2) !== 0 || (f & 8) !== 0) return false;
    if (
      (spatialMask.getFlags(x + 0.5, z) & 1) !== 0 ||
      (spatialMask.getFlags(x - 0.5, z) & 1) !== 0 ||
      (spatialMask.getFlags(x, z + 0.5) & 1) !== 0 ||
      (spatialMask.getFlags(x, z - 0.5) & 1) !== 0
    ) {
      return false;
    }

    if (hasNearby(x, z, minSpacing)) return false;

    const st = { x, y: getGroundHeight(x, z), z, rotY: rand() * Math.PI * 2 };
    streetTrees.push(st);
    registerInHash(st);
    return true;
  }

  // 1. Formal double-row National Mall & Reflecting Pool pure-sphere boulevards
  for (let x = 20; x <= 322; x += 1.14) {
    tryPushStreetTree(x, -11.3, 1.08);
    tryPushStreetTree(x, -12.7, 1.08);
    tryPushStreetTree(x, 8.3, 1.08);
    tryPushStreetTree(x, 9.7, 1.08);
  }
  for (let x = -200; x <= -82; x += 1.15) {
    tryPushStreetTree(x, -7.7, 1.1);
    tryPushStreetTree(x, -9.1, 1.1);
    tryPushStreetTree(x, 10.7, 1.1);
    tryPushStreetTree(x, 12.1, 1.1);
  }

  // 2. Tight continuous street trees lining ALL 1:1 roads symmetrically across the entire 2x x 2x map!
  //    Sort roads by distance from center so the core gets tightest spacing while all 4 expanded sides stay evenly lined!
  const roadOrder = gisData.roads
    .map((r, idx) => {
      const p0 = r.outer && r.outer[0] ? r.outer[0] : [0, 0];
      return { idx, dist: Math.hypot(p0[0] - 80, p0[1] + 10) };
    })
    .sort((a, b) => a.dist - b.dist);

  for (let oi = 0; oi < roadOrder.length; oi++) {
    if (streetTrees.length >= MAX_STREET_TREES) break;
    const ri = roadOrder[oi].idx;
    const dist = roadOrder[oi].dist;
    const ring = gisData.roads[ri].outer;
    if (!ring || ring.length < 4) continue;

    const step = dist < 260 ? 1.18 : dist < 440 ? 1.95 : 2.8;
    const minSp = dist < 260 ? 1.12 : dist < 440 ? 1.8 : 2.5;

    for (let i = 0; i < ring.length - 1; i++) {
      if (streetTrees.length >= MAX_STREET_TREES) break;
      const [ax, az] = ring[i];
      const [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.5) continue;

      const nx = (bz - az) / len;
      const nz = -(bx - ax) / len;
      const count = Math.max(1, Math.floor(len / step));

      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const bx0 = ax + (bx - ax) * t;
        const bz0 = az + (bz - az) * t;
        if (!tryPushStreetTree(bx0 + nx * 1.02, bz0 + nz * 1.02, minSp)) {
          tryPushStreetTree(bx0 - nx * 1.02, bz0 - nz * 1.02, minSp);
        }
      }
    }
  }

  // =========================================================================
  // PART B: ULTRA-DENSE CLUSTERED PARK GROVES ACROSS ALL 4 EXPANDED SIDES!
  // =========================================================================
  const MAX_PARK_TREES = 56000;

  function tryPushParkTree(x, z, species, scaleMin, scaleMax, minSpacing = 0.82) {
    if (parkTrees.length >= MAX_PARK_TREES) return false;
    if (x < bnds.minX + 3 || x > bnds.maxX - 3 || z < bnds.minZ + 3 || z > bnds.maxZ - 3) return false;
    if (Math.hypot(x, z) < 14.0) return false;
    // Keep central National Mall open green vista lawn clean
    if (x > 20 && x < 312 && Math.abs(z + 1.5) < 8.4) return false;
    // Keep White House Ellipse central oval lawn open
    if (Math.hypot((x + 17.6) / 13.6, (z + 82) / 16.2) < 0.86) return false;

    const f = spatialMask.getFlags(x, z);
    if (f !== 0) return false;
    if (
      ((spatialMask.getFlags(x + 0.55, z) |
        spatialMask.getFlags(x - 0.55, z) |
        spatialMask.getFlags(x, z + 0.55) |
        spatialMask.getFlags(x, z - 0.55)) &
        11) !==
      0
    ) {
      return false;
    }

    if (hasNearby(x, z, minSpacing)) return false;

    const y = getGroundHeight(x, z);
    const scale = scaleMin + rand() * (scaleMax - scaleMin);
    const tree = {
      x,
      y,
      z,
      scale,
      rotY: rand() * Math.PI * 2,
      species, // 'green' | 'accent'
      variant: rand() < 0.55 ? 0 : 1,
      cSeed: rand(),
      // Subtle unified micro-jitter so greens stay calm, cohesive & unified!
      hueJitter: (rand() - 0.5) * 0.014,
      satJitter: (rand() - 0.5) * 0.05,
      litJitter: (rand() - 0.5) * 0.055,
    };
    parkTrees.push(tree);
    registerInHash(tree);
    return true;
  }

  // Cohesive spatial patch field so colorful blossom trees & green woodland trees
  // cluster into distinct sculptural bouquets instead of salt-and-pepper speckling!
  const BLOSSOM_CENTERS = [
    // Curated Tidal Basin cherry blossom bouquets
    [-64, 58, 22], [-34, 88, 24], [-18, 130, 22], [18, 102, 20], [-95, 76, 19],
    // East Potomac Park / Hains Point famous cherry blossom peninsula!
    [72, 215, 28], [135, 290, 30], [22, 185, 22],
    // Monument Grounds scenic blossom pockets (framing NW, NE, SE slopes)
    [-26, -24, 15], [32, -26, 14], [24, 28, 15], [-34, 24, 13],
    // Constitution Gardens & Reflecting Pool accents
    [-112, -28, 18], [-162, 22, 16],
    // White House South Lawn / Ellipse flanks & Lafayette Sq
    [-46, -80, 14], [14, -76, 14], [-16, -135, 13],
    // National Mall museum pockets & Capitol Hill
    [88, -28, 14], [164, 24, 15], [238, -26, 15], [328, -28, 18], [328, 34, 18],
    // Symmetrical outer expanded park blossom bouquets (Arlington, Roosevelt Island, Dupont, Capitol East, Navy Yard)
    [-385, -18, 30], [-455, 120, 32], [-360, -145, 24], [-140, -340, 24],
    [480, -35, 26], [620, 60, 28], [560, -240, 26], [310, 270, 26],
  ];

  function isAccentPatch(x, z) {
    for (let i = 0; i < BLOSSOM_CENTERS.length; i++) {
      const [bx, bz, br] = BLOSSOM_CENTERS[i];
      const d = Math.hypot(x - bx, z - bz);
      // Organic wavy bouquet silhouette
      const wobble = Math.sin(x * 0.14 + i * 1.7) * 2.4 + Math.cos(z * 0.14 - i * 1.3) * 2.4;
      if (d < br + wobble) return true;
    }
    return false;
  }

  function stampDenseGrove(gx, gz, radius, densityCount, forceSpecies = null) {
    const groveSpecies = forceSpecies || (isAccentPatch(gx, gz) ? 'accent' : 'green');
    for (let i = 0; i < densityCount; i++) {
      const ang = rand() * Math.PI * 2;
      const rNorm = Math.pow(rand(), 0.58);
      const dist = rNorm * radius;
      const x = gx + Math.cos(ang) * dist;
      const z = gz + Math.sin(ang) * dist;
      // Keep clusters strongly cohesive: evaluate spatial patch per tree so overlapping groves stay cleanly grouped!
      const sp = forceSpecies
        ? forceSpecies
        : isAccentPatch(x, z)
          ? (rand() < 0.94 ? 'accent' : 'green')
          : (rand() < 0.985 ? 'green' : 'accent');
      const centerBoost = 1.14 - rNorm * 0.34;
      tryPushParkTree(x, z, sp, 0.64 * centerBoost, 1.08 * centerBoost, 0.8);
    }
  }

  // 1. Thick billowing woodland groves framing Monument Grounds slopes (leaving neat radial paths!)
  for (let i = 0; i < 88; i++) {
    const ang = (i / 88) * Math.PI * 2 + (rand() - 0.5) * 0.12;
    const rad = 18 + rand() * 44;
    const gx = Math.cos(ang) * rad;
    const gz = Math.sin(ang) * rad;
    stampDenseGrove(gx, gz, 4.5 + rand() * 5.5, 48 + Math.floor(rand() * 45));
  }

  // 2. Ultra-lush Tidal Basin Cherry Blossom & Deep Woodland Belts (cohesive bouquets!)
  for (let i = 0; i < 110; i++) {
    const gx = -168 + rand() * 230;
    const gz = 34 + rand() * 140;
    if (!spatialMask.isNearWater(gx, gz, 11)) continue;
    stampDenseGrove(gx, gz, 5.5 + rand() * 6.5, 55 + Math.floor(rand() * 50));
  }

  // 3. Thick Dense Parkland Massing across ALL 4 expanded directions!
  //    3a. Core D.C. National Mall / Constitution Gardens / Ellipse / Capitol Hill (same ultra-dense lushness!)
  for (let i = 0; i < 780; i++) {
    if (parkTrees.length >= MAX_PARK_TREES) break;
    const gx = -245 + rand() * 645;
    const gz = -192 + rand() * 365;
    if (spatialMask.getFlags(gx, gz) !== 0) continue;

    stampDenseGrove(
      gx,
      gz,
      5.5 + rand() * 8.5,
      52 + Math.floor(rand() * 58)
    );
  }

  //    3b. Symmetrically expanded outer parks in ALL 4 directions (Arlington National Cemetery,
  //        Theodore Roosevelt Island, East Potomac Park / Hains Point, Rock Creek / Georgetown,
  //        Dupont/Logan Circles, Capitol Hill East & Southwest Waterfront!)
  const spanX = bnds.maxX - bnds.minX - 16;
  const spanZ = bnds.maxZ - bnds.minZ - 16;
  for (let i = 0; i < 2100; i++) {
    if (parkTrees.length >= MAX_PARK_TREES) break;
    const gx = bnds.minX + 8 + rand() * spanX;
    const gz = bnds.minZ + 8 + rand() * spanZ;
    if (spatialMask.getFlags(gx, gz) !== 0) continue;

    const rDist = Math.hypot(gx - 80, gz + 10);
    const minSp = rDist < 320 ? 0.85 : 1.35;
    const rad = 7.0 + rand() * 11.5;
    const cnt = 42 + Math.floor(rand() * 54);
    for (let k = 0; k < cnt; k++) {
      const ang = rand() * Math.PI * 2;
      const rNorm = Math.pow(rand(), 0.58);
      const x = gx + Math.cos(ang) * rNorm * rad;
      const z = gz + Math.sin(ang) * rNorm * rad;
      const sp = isAccentPatch(x, z)
        ? (rand() < 0.94 ? 'accent' : 'green')
        : (rand() < 0.985 ? 'green' : 'accent');
      const centerBoost = (1.16 - rNorm * 0.34) * (rDist < 320 ? 1.0 : 1.15);
      tryPushParkTree(x, z, sp, 0.66 * centerBoost, 1.12 * centerBoost, minSp);
    }
  }

  // 4. Dense continuous forested strips right behind the National Mall & Reflecting Pool avenues
  for (let x = 22; x <= 316; x += 6.5) {
    stampDenseGrove(x, -16.2, 4.2, 34);
    stampDenseGrove(x, 13.8, 4.2, 34);
  }
  for (let x = -195; x <= -85; x += 7.0) {
    stampDenseGrove(x, -14.2, 4.6, 38);
    stampDenseGrove(x, 16.8, 4.6, 38);
  }

  // =========================================================================
  // BUILD INSTANCED MESHES (5 draw calls for ~34,000 trees!)
  // =========================================================================
  const windTimeUniform = { value: 0 };

  const trunkGeo = new THREE.CylinderGeometry(0.085, 0.14, 0.86, 5);
  trunkGeo.translate(0, 0.43, 0);
  const trunkMat = applyBoundaryFade(
    injectWindSway(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#5a4332'),
        roughness: 0.94,
        flatShading: true,
      }),
      windTimeUniform,
      0.05
    )
  );

  // Deeper park canopy geometries
  const canopyGeoA = createFacetedCanopyGeometry(0.88, 1, 101, 0.88);
  const canopyGeoB = createFacetedCanopyGeometry(0.8, 1, 209, 0.96);

  const canopyMat = applySnowCoating(
    injectWindSway(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ffffff'),
        roughness: 0.93,
        flatShading: true,
      }),
      windTimeUniform,
      0.24
    ),
    { pattern: 'foliage', coverage: 0.85, threshold: 0.28 }
  );

  // Ultra-crisp Low-Poly Faceted Street Tree Geometry (only 20 triangles — classic lollipop silhouette!)
  const streetCanopyGeo = new THREE.IcosahedronGeometry(0.76, 0);
  streetCanopyGeo.scale(1.0, 1.08, 1.0);
  const streetTrunkGeo = new THREE.CylinderGeometry(0.06, 0.095, 0.78, 5);
  streetTrunkGeo.translate(0, 0.39, 0);

  const streetCanopyMat = applySnowCoating(
    injectWindSway(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#8fd168'),
        roughness: 0.92,
        flatShading: true, // Crisp low-poly architectural facets!
      }),
      windTimeUniform,
      0.19
    ),
    { pattern: 'foliage', coverage: 0.82, threshold: 0.32 }
  );

  const dummy = new THREE.Object3D();

  // --- Instantiate Ultra-Dense Park Groves ---
  const groupA = [];
  const groupB = [];
  for (let i = 0; i < parkTrees.length; i++) {
    if (parkTrees[i].variant === 0) groupA.push(parkTrees[i]);
    else groupB.push(parkTrees[i]);
  }

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, parkTrees.length);
  trunkInst.castShadow = false;
  trunkInst.receiveShadow = true;
  for (let i = 0; i < parkTrees.length; i++) {
    const t = parkTrees[i];
    dummy.position.set(t.x, t.y - 0.06, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.scale, t.scale * 0.95, t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;

  const canopyInstA = new THREE.InstancedMesh(canopyGeoA, canopyMat, groupA.length);
  canopyInstA.castShadow = true;
  canopyInstA.receiveShadow = true;

  const canopyInstB = new THREE.InstancedMesh(canopyGeoB, canopyMat, groupB.length);
  canopyInstB.castShadow = true;
  canopyInstB.receiveShadow = true;

  function setupCanopyGroup(inst, list) {
    const meta = list.map((t) => ({
      species: t.species,
      cSeed: t.cSeed,
      hueJitter: t.hueJitter,
      satJitter: t.satJitter,
      litJitter: t.litJitter,
    }));
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x, t.y + 1.02 * t.scale, t.z);
      dummy.rotation.set((t.cSeed - 0.5) * 0.16, t.rotY, Math.sin(t.x) * 0.07);
      dummy.scale.set(t.scale, t.scale * (0.94 + t.cSeed * 0.16), t.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, PARSED_PARK.painterly[t.species].spring[0]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    return meta;
  }

  const metaA = setupCanopyGroup(canopyInstA, groupA);
  const metaB = setupCanopyGroup(canopyInstB, groupB);
  group.add(trunkInst, canopyInstA, canopyInstB);

  // --- Instantiate Pure-Sphere Shoulder-to-Shoulder Street Trees ---
  const streetTrunkInst = new THREE.InstancedMesh(streetTrunkGeo, trunkMat, streetTrees.length);
  streetTrunkInst.castShadow = false;
  streetTrunkInst.receiveShadow = true;

  const streetCanopyInst = new THREE.InstancedMesh(streetCanopyGeo, streetCanopyMat, streetTrees.length);
  streetCanopyInst.castShadow = true;
  streetCanopyInst.receiveShadow = true;

  for (let i = 0; i < streetTrees.length; i++) {
    const s = streetTrees[i];
    dummy.position.set(s.x, s.y - 0.04, s.z);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    streetTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(s.x, s.y + 0.98, s.z);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    streetCanopyInst.setMatrixAt(i, dummy.matrix);
  }
  streetTrunkInst.instanceMatrix.needsUpdate = true;
  streetCanopyInst.instanceMatrix.needsUpdate = true;

  // Instanced Ground Contact Shadow AO Discs under every DC tree (zero mobile lag!)
  const aoDiscGeo = new THREE.PlaneGeometry(2.3, 2.3);
  aoDiscGeo.rotateX(-Math.PI / 2);
  const aoDiscMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const aoAllCount = streetTrees.length + parkTrees.length;
  const aoDiscInst = new THREE.InstancedMesh(aoDiscGeo, aoDiscMat, Math.max(1, aoAllCount));
  aoDiscInst.renderOrder = 2;
  let aIdx = 0;
  for (let i = 0; i < streetTrees.length; i++) {
    const s = streetTrees[i];
    dummy.position.set(s.x, s.y + 0.08, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1.0, 1, 1.0);
    dummy.updateMatrix();
    aoDiscInst.setMatrixAt(aIdx++, dummy.matrix);
  }
  for (let i = 0; i < parkTrees.length; i++) {
    const t = parkTrees[i];
    const r = t.scale * 1.1;
    dummy.position.set(t.x, t.y + 0.08, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, 1, r);
    dummy.updateMatrix();
    aoDiscInst.setMatrixAt(aIdx++, dummy.matrix);
  }
  aoDiscInst.instanceMatrix.needsUpdate = true;
  group.add(aoDiscInst, streetTrunkInst, streetCanopyInst);

  // =========================================================================
  // DRIFTING SEASONAL PARTICLES (Petals / Motes / Autumn Leaves / Winter Snow!)
  // =========================================================================
  const PARTICLE_COUNT = 640;
  const petalGeo = new THREE.IcosahedronGeometry(0.24, 0);
  const petalMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#f8bfd0'),
    transparent: true,
    opacity: 0.85,
  });
  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PARTICLE_COUNT);

  const particles = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push({
      x: -180 + rand() * 440,
      y: 2 + rand() * 48,
      z: -155 + rand() * 300,
      speedY: 1.1 + rand() * 1.15,
      driftX: 0.9 + rand() * 0.95,
      driftZ: 0.4 + rand() * 0.6,
      phase: rand() * Math.PI * 2,
      scale: 0.72 + rand() * 0.85,
    });
  }
  group.add(petalInst);
  scene.add(group);

  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();
  const hslTmp = { h: 0, s: 0, l: 0 };

  function sampleParkColor(palSet, m, weights, out) {
    const [wSp, wSu, wAu, wWi] = weights;
    const cSp = palSet.spring[Math.floor(m.cSeed * palSet.spring.length) % palSet.spring.length];
    const cSu = palSet.summer[Math.floor(m.cSeed * palSet.summer.length) % palSet.summer.length];
    const cAu = palSet.autumn[Math.floor(m.cSeed * palSet.autumn.length) % palSet.autumn.length];
    const cWi = palSet.winter[Math.floor(m.cSeed * palSet.winter.length) % palSet.winter.length];
    out.setRGB(
      cSp.r * wSp + cSu.r * wSu + cAu.r * wAu + cWi.r * wWi,
      cSp.g * wSp + cSu.g * wSu + cAu.g * wAu + cWi.g * wWi,
      cSp.b * wSp + cSu.b * wSu + cAu.b * wAu + cWi.b * wWi
    );
    out.getHSL(hslTmp);
    out.setHSL(
      (hslTmp.h + m.hueJitter + 1) % 1,
      THREE.MathUtils.clamp(hslTmp.s + m.satJitter * (1 - wWi * 0.6), 0.05, 0.9),
      THREE.MathUtils.clamp(hslTmp.l + m.litJitter, 0.12, 0.88)
    );
  }

  function sampleStreetColor(styleKey, weights, out) {
    const pal = STREET_TREE_COLORS[styleKey] || STREET_TREE_COLORS.storybook || STREET_TREE_COLORS.painterly;
    const [wSp, wSu, wAu, wWi] = weights;
    out.setRGB(
      pal.spring.r * wSp + pal.summer.r * wSu + pal.autumn.r * wAu + pal.winter.r * wWi,
      pal.spring.g * wSp + pal.summer.g * wSu + pal.autumn.g * wAu + pal.winter.g * wWi,
      pal.spring.b * wSp + pal.summer.b * wSu + pal.autumn.b * wAu + pal.winter.b * wWi
    );
  }

  function updateTreeColors(inst, metaList, state) {
    const palFrom = PARSED_PARK[state.fromStyleKey] || PARSED_PARK.storybook || PARSED_PARK.painterly;
    const palTo = PARSED_PARK[state.toStyleKey] || PARSED_PARK.storybook || PARSED_PARK.painterly;
    const st = state.styleT;

    for (let i = 0; i < metaList.length; i++) {
      const m = metaList[i];
      if (st >= 0.999) {
        sampleParkColor(palTo[m.species], m, state.weights, tmpColorA);
        inst.setColorAt(i, tmpColorA);
      } else {
        sampleParkColor(palFrom[m.species], m, state.weights, tmpColorA);
        sampleParkColor(palTo[m.species], m, state.weights, tmpColorB);
        tmpColorA.lerp(tmpColorB, st);
        inst.setColorAt(i, tmpColorA);
      }
    }
    inst.instanceColor.needsUpdate = true;
  }

  return {
    group,
    treeCount: parkTrees.length,
    streetTreeCount: streetTrees.length,
    updateSeason(seasonState) {
      updateTreeColors(canopyInstA, metaA, seasonState);
      updateTreeColors(canopyInstB, metaB, seasonState);

      sampleStreetColor(seasonState.fromStyleKey, seasonState.weights, tmpColorA);
      sampleStreetColor(seasonState.toStyleKey, seasonState.weights, tmpColorB);
      streetCanopyMat.color.copy(tmpColorA).lerp(tmpColorB, seasonState.styleT);

      petalMat.color.copy(seasonState.particleColor);
      petalMat.opacity = seasonState.particleAlpha;
      const night = seasonState.nightFactor;
      const winter = seasonState.weights[3];
      trunkMat.color
        .copy(seasonState.trunkColor)
        .lerp(new THREE.Color('#393c4a'), night * 0.52)
        .lerp(new THREE.Color('#666260'), winter * 0.35);
      aoDiscMat.opacity = Math.max(0.22, 0.68 * (1 - winter * 0.45) * (1 - night * 0.55));
    },
    updateParticles(dt, elapsed, winterWeight = 0, focusCenter = null) {
      windTimeUniform.value = elapsed * 1.5;

      const activeCount = Math.round(240 + winterWeight * (PARTICLE_COUNT - 240));
      const fallMul = 0.85 + winterWeight * 1.45;
      const sizeMul = 0.9 + winterWeight * 0.65;
      const cx = focusCenter ? focusCenter.x : 30;
      const cz = focusCenter ? focusCenter.z : -20;

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        if (i >= activeCount) {
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          petalInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const p = particles[i];
        p.x += (p.driftX * (1 - winterWeight * 0.35) + Math.sin(elapsed * 1.35 + p.phase) * 1.15) * dt;
        p.z += (p.driftZ + Math.cos(elapsed * 1.05 + p.phase) * 0.75) * dt;
        p.y -= p.speedY * fallMul * dt;

        if (
          p.y < 0.2 ||
          Math.abs(p.x - cx) > 135 ||
          Math.abs(p.z - cz) > 125 ||
          p.x < bnds.minX + 115 ||
          p.x > bnds.maxX - 115 ||
          p.z < bnds.minZ + 105 ||
          p.z > bnds.maxZ - 105
        ) {
          p.x = THREE.MathUtils.clamp(cx + (((i * 73.1) % 240) - 120), bnds.minX + 125, bnds.maxX - 125);
          p.z = THREE.MathUtils.clamp(cz + (((i * 97.7) % 220) - 110), bnds.minZ + 115, bnds.maxZ - 115);
          p.y = 26 + (i % 26);
        }

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(elapsed * 1.4 + p.phase, elapsed * 1.1 + p.phase, Math.sin(elapsed + p.phase));
        dummy.scale.set(p.scale * sizeMul, p.scale * sizeMul * (0.35 + winterWeight * 0.65), p.scale * sizeMul);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;
    },
  };
}
