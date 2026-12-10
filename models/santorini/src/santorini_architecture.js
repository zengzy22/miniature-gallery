import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import {
  create3DWindowBayGeometry,
  createAiryNightWindowMaterial,
} from './building_templates.js';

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

function addMergedBucket(bucket, mat, castShadow = true, receiveShadow = true) {
  if (!bucket || bucket.length === 0) return null;
  const normalized = [];
  for (let i = 0; i < bucket.length; i++) {
    const src = bucket[i];
    if (!src || !src.attributes?.position) continue;
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    normalized.push(g);
  }
  if (normalized.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) return null;
  merged.computeVertexNormals();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function applyArchGroundAOShader(material, cacheKey = 'santorini-arch-ao-v1') {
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
           float blk = _ah(floor(vArchPos.xz * 0.14)) - 0.5;
           vec3 varTint = vec3(1.0 + blk * 0.055, 1.0 + blk * 0.045, 1.0 + blk * 0.025);
           float wallWeight = 1.0 - smoothstep(0.65, 0.92, abs(vArchNorm.y));
           float microAO = 0.91 + 0.09 * smoothstep(-0.3, 0.7, sin(vArchPos.y * 1.8));
           diffuseColor.rgb *= varTint * mix(1.0, microAO, wallWeight * 0.75);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

function computePolygonOBB(ring) {
  let pts = ring.slice();
  if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05) {
    pts.pop();
  }
  let bestAngle = 0;
  let maxLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > maxLen) {
      maxLen = len;
      bestAngle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  const cosA = Math.cos(bestAngle), sinA = Math.sin(bestAngle);
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const [x, z] of pts) {
    const u = x * cosA + z * sinA;
    const v = -x * sinA + z * cosA;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  const uMid = (uMin + uMax) * 0.5;
  const vMid = (vMin + vMax) * 0.5;
  const cx = uMid * cosA - vMid * sinA;
  const cz = uMid * sinA + vMid * cosA;
  return {
    cx,
    cz,
    len: Math.max(0.8, uMax - uMin),
    wid: Math.max(0.8, vMax - vMin),
    angle: bestAngle,
  };
}

/**
 * Builds a traditional Cycladic half-cylinder barrel vault roof (Υπόσκαφα / cave house vault)
 * aligned along local X (length = len) and local Z (span = wid), base at y = 0.
 */
function createBarrelVaultGeometry(len, wid, vaultH) {
  const g = new THREE.CylinderGeometry(wid * 0.5, wid * 0.5, len, 10, 1, false, 0, Math.PI);
  // Default CylinderGeometry has axis along +Y; rotate Z by PI/2 so axis runs along X,
  // and theta=0..PI arches upward in +Y!
  g.rotateZ(Math.PI / 2);
  g.scale(1.0, vaultH / Math.max(0.1, wid * 0.5), 1.0);
  return g;
}

export function resolveSantoriniAnchors(gisData) {
  return {
    blueDomes: { x: -38.8, z: -2.8 },
    anastasis: { x: -37.9, z: -5.6 },
    spyridonas: { x: -41.9, z: 0.2 },
    thirdBlueDome: { x: -33.6, z: -1.4 },
    platsani: { x: -35.3, z: -17.7 },
    castle: { x: -78.5, z: 18.7 },
    londsaCastle: { x: -83.6, z: 21.8 },
    windmills: [
      { x: -92.3, z: -7.8, yaw: 2.35, scale: 1.08 },
      { x: -91.7, z: -5.2, yaw: 2.25, scale: 0.96 },
      { x: -97.4, z: -9.6, yaw: 2.45, scale: 1.02 },
    ],
    navalMuseum: { x: -68.9, z: -7.2 },
    ammoudiBay: { x: -119.5, z: 12.0 },
    ammoudiPier: { x: -131.4, z: 10.2 },
    agiosGeorgios: { x: 74.5, z: -13.6 },
    assumptionChurch: { x: 67.8, z: -12.3 },
    isletChapel: { x: -90.7, z: 65.1 },
    finikia: { x: 138.0, z: -12.0 },
    armeniPier: { x: 33.5, z: 17.8 },
    profitisIlias: { x: 281.0, z: 15.5 },
    clearZones: [
      { x: -37.9, z: -5.6, r: 5.5 },
      { x: -41.9, z: 0.2, r: 5.2 },
      { x: -35.3, z: -17.7, r: 6.2 },
      { x: -78.5, z: 18.7, r: 7.5 },
      { x: -92.3, z: -7.8, r: 4.8 },
      { x: -97.4, z: -9.6, r: 4.8 },
      { x: 74.5, z: -13.6, r: 5.2 },
    ],
  };
}

export function buildSantoriniArchitecture(scene, gisData, spatialMask, anchors = resolveSantoriniAnchors(gisData)) {
  const group = new THREE.Group();
  group.name = 'SantoriniCycladicArchitecture';
  const rand = mulberry32(20260815);
  const bnds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };

  // =========================================================================
  // 1. MATTE CYCLADIC ARCHITECTURAL PALETTE (Zero plastic glare! roughness 0.88-0.93)
  // =========================================================================
  const makePlasterMat = (hex, snowMode = 'roof', cov = 0.88, thresh = 0.44) =>
    applySnowCoating(
      applyArchGroundAOShader(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.91,
          metalness: 0.0,
          flatShading: true,
        }),
        `santorini-plaster-${hex}`
      ),
      { pattern: snowMode, coverage: cov, threshold: thresh }
    );

  // Authentic Santorini whitewashed lime plaster (白灰泥) with warm sunlit glow & readable recessed roof decks
  const matWhiteIvory = makePlasterMat('#f2ece0');
  const matWarmCream = makePlasterMat('#e7dfd0');
  const matLimestone = makePlasterMat('#d8cebc');
  const matRoofDeck = makePlasterMat('#c7baa4', 'roof', 0.94, 0.36);

  // Subtle Venetian terracotta / ochre / volcanic stone retaining plinth accents
  const matTerracotta = makePlasterMat('#c88868');
  const matVenetianOchre = makePlasterMat('#d6ae7e');
  const matStonePlinth = makePlasterMat('#a08469', 'pavement', 0.75, 0.52);
  const matCastleStone = makePlasterMat('#a6886a', 'roof', 0.80, 0.48);

  // Deep Matte Aegean / Klein Cobalt Blue (strictly for iconic church domes & delicate shutters/doors!)
  const matCobaltDome = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: '#1f5692',
      roughness: 0.87,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.78, threshold: 0.55 }
  );
  const matCobaltTrim = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#255e9c',
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const matWoodDark = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#7a5438',
      roughness: 0.90,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const matCrossWhite = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#f2eee6',
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
    })
  );

  // Buckets for merged static geometry (keeps entire scene under ~12 architectural draw calls!)
  const bucketWhiteIvory = [];
  const bucketWarmCream = [];
  const bucketLimestone = [];
  const bucketRoofDeck = [];
  const bucketTerracotta = [];
  const bucketVenetianOchre = [];
  const bucketStonePlinth = [];
  const bucketCastleStone = [];
  const bucketCobaltDome = [];
  const bucketCobaltTrim = [];
  const bucketWoodDark = [];
  const bucketCrossWhite = [];

  const windowFrames = [];
  const windowPanes = [];

  function pushBox(bucket, w, h, d, x, y, z, yaw = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y, z);
    bucket.push(g);
  }

  function pushParapetRing(ring, topY, height, thick, bucket) {
    let twiceArea = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      twiceArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    const inward = Math.sign(twiceArea);
    for (let i = 0; i < ring.length - 1; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.12) continue;
      const inset = thick * 0.42 * inward;
      const mx = (ax + bx) * 0.5 - (bz - az) / len * inset;
      const mz = (az + bz) * 0.5 + (bx - ax) / len * inset;
      const yaw = -Math.atan2(bz - az, bx - ax);
      pushBox(bucket, len + thick * 0.28, height, thick, mx, topY + height * 0.5, mz, yaw);
      const capHeight = height * 0.21;
      pushBox(bucketWhiteIvory, len + thick * 0.4, capHeight, thick * 1.11,
        mx, topY + height + capHeight * 0.5, mz, yaw);
    }
  }

  // =========================================================================
  // 2. EXTRUDE ALL 937 REAL OSM + CYCLADIC CLIFFSIDE TERRACED BUILDINGS
  // =========================================================================
  const heroSkipList = [
    anchors.anastasis,
    anchors.spyridonas,
    anchors.platsani,
    anchors.agiosGeorgios,
    anchors.assumptionChurch,
    ...anchors.windmills,
  ];

  let buildingCount = 0;
  let vaultedCount = 0;

  for (const b of gisData.buildings || []) {
    const ring = b.outer;
    if (!ring || ring.length < 4) continue;

    // Skip footprints replaced by custom multi-part hero churches/windmills
    let nearHero = false;
    for (const hPt of heroSkipList) {
      if (Math.hypot(b.cx - hPt.x, b.cz - hPt.z) < 4.2) {
        nearHero = true;
        break;
      }
    }
    if (nearHero) continue;

    // Skip lone tiny stray cliff-face shack clinging halfway down the sheer red caldera drop
    if (b.area < 3.5 && b.cz > 20 && b.cx > -75 && b.cx < 20) continue;

    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length - 1; i++) {
      const gy = getGroundHeight(ring[i][0], ring[i][1]);
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
    }
    if (!Number.isFinite(minY)) continue;

    const h = Math.max(1.15, b.h || 1.55);
    const floorY = minY - 1.1; // Deep foundation prevents any floating on steep Caldera cliffs!
    // Step buildings into the slope to avoid tall rectangular foundations on the downhill side.
    const plinthTopY = maxY - Math.min((maxY - minY) * 0.48, h * 0.42);
    const plinthH = plinthTopY - floorY;
    const roofTopY = plinthTopY + h;

    const shape = new THREE.Shape();
    shape.moveTo(ring[0][0], -ring[0][1]);
    for (let i = 1; i < ring.length; i++) shape.lineTo(ring[i][0], -ring[i][1]);
    shape.closePath();

    try {
      // A. Sloped Volcanic Stone / Plastered Retaining Plinth (from floorY up to plinthTopY)
      if (plinthH > 0.35) {
        const plinthGeo = new THREE.ExtrudeGeometry(shape, { depth: plinthH, bevelEnabled: false, curveSegments: 1 });
        plinthGeo.rotateX(-Math.PI / 2);
        plinthGeo.translate(0, floorY, 0);
        // Use darker retaining stone wherever a foundation is exposed on a slope
        if (maxY - minY > 0.65) {
          bucketStonePlinth.push(plinthGeo);
        } else {
          bucketWarmCream.push(plinthGeo);
        }
      }

      // B. Main Cycladic House Volume (from plinthTopY to roofTopY)
      const shaftGeo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
      shaftGeo.rotateX(-Math.PI / 2);
      shaftGeo.translate(0, plinthTopY, 0);

      // Share the prevailing plaster tone across neighboring buildings, with individual variation
      const localTone = Math.sin(b.cx * 0.18 + b.cz * 0.11) * Math.cos(b.cz * 0.23 - b.cx * 0.04);
      const roll = THREE.MathUtils.clamp(rand() * 0.72 + (localTone + 1) * 0.14, 0, 1);
      const isFinikiaOrTaverna = b.kind === 'ammoudi-taverna' || (b.cx > 110 && b.cx < 180);
      let wallBucket = bucketWhiteIvory;
      if (b.kind === 'ammoudi-taverna') {
        wallBucket = roll < 0.38 ? bucketTerracotta : roll < 0.68 ? bucketVenetianOchre : bucketWarmCream;
      } else if (isFinikiaOrTaverna && roll < 0.20) {
        wallBucket = roll < 0.10 ? bucketTerracotta : bucketVenetianOchre;
      } else if (roll < 0.032) {
        wallBucket = bucketTerracotta;
      } else if (roll < 0.068) {
        wallBucket = bucketVenetianOchre;
      } else if (roll < 0.17) {
        wallBucket = bucketLimestone;
      } else if (roll < 0.43) {
        wallBucket = bucketWarmCream;
      }
      wallBucket.push(shaftGeo);

      // C. Flat Recessed Roof Deck + Low Parapet OR Traditional Barrel-Vaulted Cave Roof (Υπόσκαφα)
      const deckGeo = new THREE.ShapeGeometry(shape, 1);
      deckGeo.rotateX(-Math.PI / 2);
      deckGeo.translate(0, roofTopY + 0.02, 0);
      bucketRoofDeck.push(deckGeo);

      const obb = computePolygonOBB(ring);
      const yaw = -obb.angle;

      if (b.vaulted && obb.len >= 1.6 && obb.wid >= 1.4 && obb.len <= 8.5 && obb.wid <= 6.5) {
        const vaultH = Math.min(0.82, obb.wid * 0.28);
        const vGeo = createBarrelVaultGeometry(obb.len * 0.92, obb.wid * 0.88, vaultH);
        vGeo.rotateY(yaw);
        vGeo.translate(obb.cx, roofTopY + 0.02, obb.cz);
        wallBucket.push(vGeo);
        vaultedCount++;
      } else {
        const parapetThickness = THREE.MathUtils.clamp(obb.wid * 0.16, 0.14, 0.45);
        const parapetHeight = THREE.MathUtils.clamp(obb.wid * 0.14, 0.20, 0.38);
        pushParapetRing(ring, roofTopY, parapetHeight, parapetThickness, wallBucket);
        // Occasional stepped upper Cycladic cube room or small arched chimney
        if (b.area > 18 && rand() < 0.34) {
          const upL = Math.min(3.2, obb.len * 0.52);
          const upW = Math.min(2.6, obb.wid * 0.54);
          const upH = 0.95 + rand() * 0.35;
          pushBox(wallBucket, upL, upH, upW, obb.cx, roofTopY + upH * 0.5, obb.cz, yaw);
        }
      }

      // D. Cliffside Whitewashed Courtyard Terrace & Cobalt-Blue Shutter/Door Accents
      if (maxY - minY > 0.45 && b.cz > -25 && b.cz < 26 && rand() < 0.55) {
        // Project a small sun-terrace toward the Caldera sea (+Z or -X)
        const dirX = b.cx < -70 ? -0.7 : 0.0;
        const dirZ = b.cx < -70 ? 0.7 : 1.0;
        const tx = obb.cx + dirX * (obb.wid * 0.55 + 0.85);
        const tz = obb.cz + dirZ * (obb.wid * 0.55 + 0.85);
        const ty = plinthTopY;
        const tGround = getGroundHeight(tx, tz);
        const tDepth = Math.max(0.5, ty - tGround + 0.6);
        pushBox(tDepth > 0.85 ? bucketStonePlinth : wallBucket, Math.min(3.4, obb.len * 0.78), tDepth, 1.45, tx, ty - tDepth * 0.5, tz, yaw);
        // Low whitewashed terrace balustrade
        pushBox(bucketWhiteIvory, Math.min(3.4, obb.len * 0.78), 0.34, 0.30, tx, ty + 0.17, tz + 0.62 * dirZ, yaw);
      }

      // E. 3D Punched Windows & Warm Night-Glowing Cave Windows along exterior walls
      let sArea = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        sArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      }
      const sign = sArea >= 0 ? 1 : -1;
      const floors = Math.max(1, Math.min(2, Math.round(h / 1.15)));

      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1.75) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const nx = sign * dz, nz = -sign * dx;
        const faceYaw = Math.atan2(nx, nz);
        const cols = Math.min(3, Math.max(1, Math.floor(len / 1.85)));

        for (let f = 0; f < floors; f++) {
          const wy = plinthTopY + 0.58 + f * 1.05;
          if (wy > roofTopY - 0.32) continue;
          for (let c = 0; c < cols; c++) {
            if (windowPanes.length >= 14000) break;
            const t = (c + 0.5) / cols;
            const wx = ax + (bx - ax) * t;
            const wz = az + (bz - az) * t;
            const isBlueShutter = rand() < 0.24;
            if (getGroundHeight(wx + nx * 0.10, wz + nz * 0.10) > wy - 0.38) continue;
            windowFrames.push({
              x: wx + nx * 0.045,
              y: wy,
              z: wz + nz * 0.045,
              yaw: faceYaw,
              w: 0.62,
              h: 0.78,
              blue: isBlueShutter,
            });
            windowPanes.push({
              x: wx + nx * 0.062,
              y: wy,
              z: wz + nz * 0.062,
              yaw: faceYaw,
              w: 0.52,
              h: 0.68,
              litProb: 0.52 + rand() * 0.48, // Abundant warm glowing cliffside windows at sunset & night!
              warmth: rand(),
            });
          }
        }
      }

      buildingCount++;
    } catch {
      // skip malformed polygon
    }
  }

  // =========================================================================
  // 3. HAND-CRAFTED 1:1 HERO CYCLADIC LANDMARKS AT EXACT OSM COORDINATES
  // =========================================================================

  /**
   * Helper: Builds an authentic Cycladic Blue-Domed Orthodox Church
   * (cruciform barrel-vaulted halls + octagonal drum + deep matte cobalt dome + cross + arched bell tower!)
   */
  function buildCycladicBlueDomeChurch({
    x,
    z,
    yaw = 0.12,
    scale = 1.0,
    bellTowerType = 'three-bell-arch', // 'terracotta-tiered' | 'three-bell-arch' | 'pyramidal-six-bell'
    hasPortico = false,
  }) {
    const gy = getGroundHeight(x, z);
    const floorY = gy - 1.4;
    const baseH = 1.65;
    const deckY = gy + 0.25;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const toWorld = (lx, lz) => [x + lx * cosY - lz * sinY, z + lx * sinY + lz * cosY];

    // Stepped whitewashed stone plinth
    const pW = 6.2 * scale, pD = 7.6 * scale;
    pushBox(bucketWarmCream, pW, baseH, pD, x, floorY + baseH * 0.5 + 0.25, z, yaw);
    pushBox(bucketWhiteIvory, pW * 0.96, 0.28, pD * 0.96, x, deckY + 0.14, z, yaw);

    // Main nave & transept (cruciform Cycladic mass)
    const naveW = 4.2 * scale, naveH = 2.65 * scale, naveD = 6.0 * scale;
    const transW = 5.6 * scale, transH = 2.45 * scale, transD = 3.2 * scale;
    const roofY = deckY + naveH;
    pushBox(bucketWhiteIvory, naveW, naveH, naveD, x, deckY + naveH * 0.5, z, yaw);
    pushBox(bucketWhiteIvory, transW, transH, transD, x, deckY + transH * 0.5, z, yaw);

    // Barrel vaults along nave & transept
    const vNave = createBarrelVaultGeometry(naveD * 0.94, naveW * 0.88, 0.85 * scale);
    vNave.rotateY(yaw + Math.PI / 2);
    vNave.translate(x, roofY, z);
    bucketWhiteIvory.push(vNave);

    const vTrans = createBarrelVaultGeometry(transW * 0.92, transD * 0.86, 0.72 * scale);
    vTrans.rotateY(yaw);
    vTrans.translate(x, deckY + transH, z);
    bucketWhiteIvory.push(vTrans);

    // Raised cylindrical/octagonal whitewashed drum + Deep Matte Cobalt-Blue Dome + White Cross
    const drumR = 1.55 * scale, drumH = 1.05 * scale;
    const drumY = roofY + 0.35 * scale;
    const drumGeo = new THREE.CylinderGeometry(drumR, drumR * 1.04, drumH, 12);
    drumGeo.translate(x, drumY + drumH * 0.5, z);
    bucketWhiteIvory.push(drumGeo);

    // Ribbed cornice rim on drum
    const rimGeo = new THREE.CylinderGeometry(drumR * 1.08, drumR * 1.08, 0.16 * scale, 12);
    rimGeo.translate(x, drumY + drumH, z);
    bucketWhiteIvory.push(rimGeo);

    // Iconic Cobalt-Blue Hemispherical Dome
    const domeR = drumR * 0.98;
    const domeGeo = new THREE.SphereGeometry(domeR, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    domeGeo.scale(1, 0.92, 1);
    domeGeo.translate(x, drumY + drumH + 0.04, z);
    bucketCobaltDome.push(domeGeo);

    // White finial & Orthodox Cross atop the blue dome
    const crossBaseY = drumY + drumH + domeR * 0.92;
    pushBox(bucketCrossWhite, 0.14 * scale, 0.78 * scale, 0.14 * scale, x, crossBaseY + 0.35 * scale, z, yaw);
    pushBox(bucketCrossWhite, 0.52 * scale, 0.13 * scale, 0.13 * scale, x, crossBaseY + 0.52 * scale, z, yaw);

    // Optional front arched colonnade portico (for Panagia Platsani)
    if (hasPortico) {
      const [px, pz] = toWorld(0, naveD * 0.56);
      pushBox(bucketWhiteIvory, naveW * 0.95, naveH * 0.78, 1.2 * scale, px, deckY + naveH * 0.39, pz, yaw);
    }

    // Distinct Cycladic Bell Tower (Campanile / 钟楼)
    const [bx, bz] = toWorld(naveW * 0.52, naveD * 0.46);
    if (bellTowerType === 'terracotta-tiered') {
      // Anastasis Church's signature warm terracotta-ochre 3-tier arched bell tower!
      pushBox(bucketTerracotta, 1.35 * scale, 3.2 * scale, 1.15 * scale, bx, deckY + 1.6 * scale, bz, yaw);
      pushBox(bucketTerracotta, 1.05 * scale, 1.45 * scale, 0.85 * scale, bx, deckY + 3.8 * scale, bz, yaw);
      pushBox(bucketTerracotta, 0.72 * scale, 0.95 * scale, 0.65 * scale, bx, deckY + 4.9 * scale, bz, yaw);
      const miniDome = new THREE.SphereGeometry(0.42 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
      miniDome.translate(bx, deckY + 5.38 * scale, bz);
      bucketCobaltDome.push(miniDome);
      pushBox(bucketCrossWhite, 0.10 * scale, 0.55 * scale, 0.10 * scale, bx, deckY + 5.95 * scale, bz, yaw);
    } else if (bellTowerType === 'pyramidal-six-bell') {
      // Panagia Platsani's iconic stepped whitewashed 6-bell pyramidal belfry wall!
      const [fx, fz] = toWorld(0, naveD * 0.58);
      pushBox(bucketWhiteIvory, 2.8 * scale, 1.6 * scale, 0.42 * scale, fx, roofY + 0.8 * scale, fz, yaw);
      pushBox(bucketWhiteIvory, 1.9 * scale, 1.2 * scale, 0.38 * scale, fx, roofY + 2.1 * scale, fz, yaw);
      pushBox(bucketWhiteIvory, 1.05 * scale, 0.95 * scale, 0.34 * scale, fx, roofY + 3.1 * scale, fz, yaw);
      pushBox(bucketCrossWhite, 0.12 * scale, 0.65 * scale, 0.12 * scale, fx, roofY + 3.85 * scale, fz, yaw);
      pushBox(bucketCrossWhite, 0.44 * scale, 0.12 * scale, 0.12 * scale, fx, roofY + 3.98 * scale, fz, yaw);
    } else {
      // Agios Spyridonas's tall whitewashed 3-bell perforated arch belfry!
      pushBox(bucketWhiteIvory, 1.65 * scale, 2.8 * scale, 0.48 * scale, bx, roofY + 1.1 * scale, bz, yaw);
      pushBox(bucketWhiteIvory, 1.12 * scale, 1.35 * scale, 0.42 * scale, bx, roofY + 3.0 * scale, bz, yaw);
      pushBox(bucketCobaltTrim, 1.75 * scale, 0.16 * scale, 0.54 * scale, bx, roofY + 2.48 * scale, bz, yaw);
      pushBox(bucketCrossWhite, 0.11 * scale, 0.58 * scale, 0.11 * scale, bx, roofY + 3.92 * scale, bz, yaw);
    }

    // Warm night-lit church windows around the nave
    for (const sgn of [-1, 1]) {
      const [wx, wz] = toWorld(sgn * (naveW * 0.5 + 0.04), 0);
      windowPanes.push({
        x: wx,
        y: deckY + naveH * 0.55,
        z: wz,
        yaw: yaw + (sgn > 0 ? Math.PI / 2 : -Math.PI / 2),
        w: 0.52 * scale,
        h: 0.85 * scale,
        litProb: 0.95,
        warmth: 0.85,
      });
    }
  }

  // Hero 1: Anastasis Blue Dome Church (复活蓝顶教堂, [-37.9, -5.6])
  buildCycladicBlueDomeChurch({
    x: anchors.anastasis.x,
    z: anchors.anastasis.z,
    yaw: 0.15,
    scale: 1.18,
    bellTowerType: 'terracotta-tiered',
  });

  // Hero 2: Agios Spyridonas Blue Dome Church (圣斯皮里宗蓝顶教堂, [-41.9, 0.2])
  buildCycladicBlueDomeChurch({
    x: anchors.spyridonas.x,
    z: anchors.spyridonas.z,
    yaw: 0.22,
    scale: 1.12,
    bellTowerType: 'three-bell-arch',
  });

  // Companion 3rd Blue Dome Chapel completing the Three Blue Domes postcard view ([-33.6, -1.4])
  buildCycladicBlueDomeChurch({
    x: anchors.thirdBlueDome.x,
    z: anchors.thirdBlueDome.z,
    yaw: 0.08,
    scale: 0.78,
    bellTowerType: 'three-bell-arch',
  });

  // Hero 3: Church of Panagia Platsani (帕纳吉亚普拉萨尼大教堂, [-35.3, -17.7])
  buildCycladicBlueDomeChurch({
    x: anchors.platsani.x,
    z: anchors.platsani.z,
    yaw: 0.05,
    scale: 1.28,
    bellTowerType: 'pyramidal-six-bell',
    hasPortico: true,
  });

  // Hero 4: Saint George Church (圣乔治蓝顶教堂, [74.5, -13.6]) & Assumption Church ([67.8, -12.3])
  buildCycladicBlueDomeChurch({
    x: anchors.agiosGeorgios.x,
    z: anchors.agiosGeorgios.z,
    yaw: -0.08,
    scale: 1.14,
    bellTowerType: 'three-bell-arch',
  });
  buildCycladicBlueDomeChurch({
    x: anchors.assumptionChurch.x,
    z: anchors.assumptionChurch.z,
    yaw: 0.04,
    scale: 0.92,
    bellTowerType: 'terracotta-tiered',
  });

  // Hero 5: Agios Nikolaos Sea-Stack Islet Chapel ([-90.7, 65.1]) & Profitis Ilias Ridge Chapel ([281.0, 15.5])
  buildCycladicBlueDomeChurch({
    x: anchors.isletChapel.x,
    z: anchors.isletChapel.z,
    yaw: 0.45,
    scale: 0.68,
    bellTowerType: 'three-bell-arch',
  });
  buildCycladicBlueDomeChurch({
    x: anchors.profitisIlias.x,
    z: anchors.profitisIlias.z,
    yaw: -0.2,
    scale: 0.88,
    bellTowerType: 'three-bell-arch',
  });

  // =========================================================================
  // 4. HERO 6: OIA BYZANTINE CASTLE RUINS (Καστέλι Οίας / Goulas, [-78.5, 18.7])
  // =========================================================================
  {
    const cx = anchors.castle.x, cz = anchors.castle.z;
    const cGy = getGroundHeight(cx, cz);
    const yaw = 0.32;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const toW = (lx, lz) => [cx + lx * cosY + lz * sinY, cz - lx * sinY + lz * cosY];

    // Stepped volcanic-rubble cliff bastion base + weathered warm limestone sunset viewing terrace
    pushBox(bucketStonePlinth, 11.4, 4.4, 10.0, cx, cGy - 0.8, cz, yaw);
    pushBox(bucketCastleStone, 9.4, 2.3, 8.2, cx, cGy + 2.0, cz, yaw);
    // Sunlit limestone courtyard paving & stepped parapet overlook
    pushBox(bucketLimestone, 8.2, 0.35, 7.0, cx, cGy + 3.22, cz, yaw);

    // Sculpted ruined Venetian Goulas watchtower (hollowed open-top keep with broken stone corner piers!)
    const [kx, kz] = toW(-1.3, 0.6);
    pushBox(bucketCastleStone, 4.4, 1.8, 3.8, kx, cGy + 4.1, kz, yaw);
    // Ruined keep corner walls & crenellations (authentic open-air ruined silhouette instead of solid cube)
    const wallPts = [
      [-1.3, -1.1, 4.2, 1.5, 0.55],
      [-3.2, 0.6, 0.6, 2.2, 3.6],
      [0.6, 0.6, 0.6, 1.6, 3.6],
      [-1.3, 2.2, 4.2, 1.1, 0.55],
    ];
    for (const [lx, lz, w, h, d] of wallPts) {
      const [wx, wz] = toW(lx, lz);
      pushBox(bucketCastleStone, w, h, d, wx, cGy + 4.9 + h * 0.5, wz, yaw);
    }

    // Venetian ochre arched annex & whitewashed lookout staircase landing
    const [ax, az] = toW(2.1, -1.0);
    pushBox(bucketVenetianOchre, 3.4, 2.3, 3.0, ax, cGy + 4.2, az, yaw);
    pushBox(bucketWhiteIvory, 3.6, 0.32, 3.2, ax, cGy + 5.45, az, yaw);

    // Warm arched stone battlements & merlons around the sunset terrace edge
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + yaw;
      const px = cx + Math.cos(a) * 4.2;
      const pz = cz + Math.sin(a) * 3.6;
      pushBox(i % 3 === 0 ? bucketLimestone : bucketCastleStone, 1.15, 0.55 + (i % 2) * 0.25, 0.44, px, cGy + 3.55, pz, -a);
    }

    // Warm night-lit castle archway & terrace lantern windows
    for (const [lx, lz, wYaw] of [[-1.3, 2.52, yaw], [2.1, 0.55, yaw], [3.85, -1.0, yaw + Math.PI / 2]]) {
      const [wx, wz] = toW(lx, lz);
      windowPanes.push({
        x: wx, y: cGy + 4.35, z: wz, yaw: wYaw, w: 0.72, h: 0.92, litProb: 0.96, warmth: 0.88,
      });
    }

    // Londsa Castle adjacent cliff terrace ruin ([-83.6, 21.8])
    const lx = anchors.londsaCastle.x, lz = anchors.londsaCastle.z;
    const lGy = getGroundHeight(lx, lz);
    pushBox(bucketStonePlinth, 6.4, 3.6, 5.6, lx, lGy + 0.3, lz, 0.48);
    pushBox(bucketCastleStone, 5.2, 1.4, 4.4, lx, lGy + 2.4, lz, 0.48);
    pushBox(bucketWarmCream, 3.8, 0.85, 3.2, lx, lGy + 3.3, lz, 0.48);
  }

  // =========================================================================
  // 5. HERO 7: TRADITIONAL CYCLADIC WINDMILLS OF OIA (伊亚海崖风车群, Animated Sails!)
  // =========================================================================
  const windmillSails = [];
  const sailClothMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#f5efe2',
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
      flatShading: true,
    })
  );
  const sailWoodMat = matWoodDark;

  for (const wm of anchors.windmills) {
    const wy = getGroundHeight(wm.x, wm.z);
    const sc = wm.scale || 1.0;
    const towerR = 1.65 * sc;
    const towerH = 3.85 * sc;

    // Stone circular plinth
    const plinth = new THREE.CylinderGeometry(towerR * 1.28, towerR * 1.38, 1.8, 14);
    plinth.translate(wm.x, wy + 0.1, wm.z);
    bucketWarmCream.push(plinth);

    // Whitewashed cylindrical windmill tower
    const cyl = new THREE.CylinderGeometry(towerR * 0.88, towerR * 1.05, towerH, 14);
    cyl.translate(wm.x, wy + 0.8 + towerH * 0.5, wm.z);
    bucketWhiteIvory.push(cyl);

    // Conical thatched / wood-shingle cap
    const capH = 1.45 * sc;
    const cap = new THREE.ConeGeometry(towerR * 0.96, capH, 14);
    cap.translate(wm.x, wy + 0.8 + towerH + capH * 0.5, wm.z);
    bucketWoodDark.push(cap);

    // Rotating 12-spoke wooden wheel + triangular white canvas sails facing the Aegean sea breeze!
    const hubGroup = new THREE.Group();
    const hubY = wy + 0.8 + towerH + capH * 0.22;
    const outDist = towerR * 1.08;
    hubGroup.position.set(
      wm.x + Math.sin(wm.yaw) * outDist,
      hubY,
      wm.z + Math.cos(wm.yaw) * outDist
    );
    hubGroup.rotation.y = wm.yaw;

    const wheelGroup = new THREE.Group();
    hubGroup.add(wheelGroup);

    const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * sc, 0.10 * sc, 1.3 * sc, 6), sailWoodMat);
    bowsprit.rotation.x = Math.PI / 2;
    wheelGroup.add(bowsprit);

    const numSpokes = 8;
    const spokeLen = 2.65 * sc;
    for (let s = 0; s < numSpokes; s++) {
      const ang = (s / numSpokes) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * sc, 0.045 * sc, spokeLen, 5), sailWoodMat);
      spoke.position.set(Math.cos(ang) * spokeLen * 0.5, Math.sin(ang) * spokeLen * 0.5, 0.18 * sc);
      spoke.rotation.z = ang - Math.PI / 2;
      wheelGroup.add(spoke);

      // Triangular Cycladic canvas sail on each spoke
      const sShape = new THREE.Shape();
      sShape.moveTo(0.28 * sc, 0);
      sShape.lineTo(spokeLen * 0.94, 0);
      sShape.lineTo(spokeLen * 0.62, 0.62 * sc);
      sShape.closePath();
      const sGeo = new THREE.ShapeGeometry(sShape);
      const sMesh = new THREE.Mesh(sGeo, sailClothMat);
      sMesh.rotation.z = ang;
      sMesh.rotation.y = 0.14;
      sMesh.position.z = 0.20 * sc;
      wheelGroup.add(sMesh);
    }

    group.add(hubGroup);
    windmillSails.push({ wheel: wheelGroup, speed: 0.38 + rand() * 0.14 });
  }

  // =========================================================================
  // 6. HERO 8: AMMOUDI BAY PIER, ARMENI BAY PIERS & ZIGZAG RED-CLIFF STEPS
  // =========================================================================
  {
    // Ammoudi Bay Waterfront Stone Quay & Timber Boat Jetty ([-131.4, 10.2])
    const ax = anchors.ammoudiPier.x, az = anchors.ammoudiPier.z;
    pushBox(bucketStonePlinth, 14.0, 0.85, 3.8, ax + 6.0, SEA_WATER_Y + 0.18, az + 1.2, 0.28);
    pushBox(bucketWoodDark, 7.5, 0.42, 1.65, ax - 1.8, SEA_WATER_Y + 0.26, az - 0.8, 0.42);
    // Timber mooring bollards along Ammoudi pier
    for (let i = 0; i < 5; i++) {
      pushBox(bucketWoodDark, 0.22, 0.65, 0.22, ax + i * 2.4, SEA_WATER_Y + 0.68, az + i * 0.5 - 0.4, 0);
    }

    // Armeni Bay Pier ([33.5, 17.8])
    const arx = anchors.armeniPier.x, arz = anchors.armeniPier.z;
    pushBox(bucketStonePlinth, 8.5, 0.82, 2.8, arx, SEA_WATER_Y + 0.18, arz, -0.15);
    pushBox(bucketWoodDark, 5.2, 0.38, 1.4, arx + 1.2, SEA_WATER_Y + 0.24, arz + 2.6, 1.42);

    // 3D Stepped Zigzag Staircase (Karavolades Steps) with low whitewashed walls from Oia Castle down to Ammoudi Bay
    const stepPts = gisData.ammoudiSteps || [];
    for (let i = 0; i < stepPts.length - 1; i++) {
      const [x0, z0] = stepPts[i];
      const [x1, z1] = stepPts[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const yaw = -Math.atan2(z1 - z0, x1 - x0);
      const nSteps = Math.max(2, Math.floor(segLen / 1.1));
      for (let s = 0; s < nSteps; s++) {
        const t = (s + 0.5) / nSteps;
        const sx = x0 + (x1 - x0) * t;
        const sz = z0 + (z1 - z0) * t;
        const sy = getGroundHeight(sx, sz);
        pushBox(bucketStonePlinth, 1.15, 0.55, 1.12, sx, sy + 0.12, sz, yaw);
        pushBox(bucketLimestone, 1.15, 0.30, 0.16, sx, sy + 0.42, sz + 0.48, yaw);
      }
    }
  }

  // =========================================================================
  // 7. MERGE STATIC ARCHITECTURE BUCKETS & INSTANCE WINDOWS (Low Draw Calls!)
  // =========================================================================
  const mergedMeshes = [
    addMergedBucket(bucketWhiteIvory, matWhiteIvory, true, true),
    addMergedBucket(bucketWarmCream, matWarmCream, true, true),
    addMergedBucket(bucketLimestone, matLimestone, true, true),
    addMergedBucket(bucketRoofDeck, matRoofDeck, false, true),
    addMergedBucket(bucketTerracotta, matTerracotta, true, true),
    addMergedBucket(bucketVenetianOchre, matVenetianOchre, true, true),
    addMergedBucket(bucketStonePlinth, matStonePlinth, true, true),
    addMergedBucket(bucketCastleStone, matCastleStone, true, true),
    addMergedBucket(bucketCobaltDome, matCobaltDome, true, true),
    addMergedBucket(bucketCobaltTrim, matCobaltTrim, false, true),
    addMergedBucket(bucketWoodDark, matWoodDark, true, true),
    addMergedBucket(bucketCrossWhite, matCrossWhite, true, false),
  ];
  for (const m of mergedMeshes) {
    if (m) group.add(m);
  }

  // Instanced 3D Punched Window Bays (Cobalt-Blue Shutters vs Warm Whitewashed Frames)
  const bayGeo = create3DWindowBayGeometry();
  const frameMatWhite = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#e8e2d6', roughness: 0.90, metalness: 0.0, flatShading: true })
  );
  const frameInst = new THREE.InstancedMesh(bayGeo, frameMatWhite, Math.max(1, windowFrames.length));
  frameInst.castShadow = false;
  frameInst.receiveShadow = false;

  const dummy = new THREE.Object3D();
  const cWhiteFrame = new THREE.Color('#eae4d8');
  const cBlueShutter = new THREE.Color('#2762a0');
  for (let i = 0; i < windowFrames.length; i++) {
    const wf = windowFrames[i];
    dummy.position.set(wf.x, wf.y, wf.z);
    dummy.rotation.set(0, wf.yaw, 0);
    dummy.scale.set(wf.w, wf.h, 1.0);
    dummy.updateMatrix();
    frameInst.setMatrixAt(i, dummy.matrix);
    frameInst.setColorAt(i, wf.blue ? cBlueShutter : cWhiteFrame);
  }
  frameInst.instanceMatrix.needsUpdate = true;
  if (frameInst.instanceColor) frameInst.instanceColor.needsUpdate = true;
  group.add(frameInst);

  // Instanced Airy Daytime Glass + Warm Golden Sunset/Night Glowing Cave-House Windows
  const winUniforms = {
    uNightGlow: { value: 0 },
    uDuskTint: { value: 0 },
  };
  const paneGeo = new THREE.PlaneGeometry(1, 1);
  const paneMat = applyBoundaryFade(
    createAiryNightWindowMaterial(winUniforms.uNightGlow, winUniforms.uDuskTint, 'santorini-windows-v1')
  );
  const paneInst = new THREE.InstancedMesh(paneGeo, paneMat, Math.max(1, windowPanes.length));
  paneInst.castShadow = false;
  paneInst.receiveShadow = false;

  const roomData = new Float32Array(Math.max(1, windowPanes.length) * 2);
  for (let i = 0; i < windowPanes.length; i++) {
    const wp = windowPanes[i];
    dummy.position.set(wp.x, wp.y, wp.z);
    dummy.rotation.set(0, wp.yaw, 0);
    dummy.scale.set(wp.w, wp.h, 1.0);
    dummy.updateMatrix();
    paneInst.setMatrixAt(i, dummy.matrix);
    roomData[i * 2] = wp.litProb;
    roomData[i * 2 + 1] = wp.warmth;
  }
  paneGeo.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(roomData, 2));
  paneInst.instanceMatrix.needsUpdate = true;
  group.add(paneInst);

  scene.add(group);

  const plasterMats = [
    { mat: matWhiteIvory, base: new THREE.Color('#f2ece0') },
    { mat: matWarmCream, base: new THREE.Color('#e7dfd0') },
    { mat: matLimestone, base: new THREE.Color('#d8cebc') },
    { mat: matRoofDeck, base: new THREE.Color('#c7baa4') },
    { mat: matTerracotta, base: new THREE.Color('#c88868') },
    { mat: matVenetianOchre, base: new THREE.Color('#d6ae7e') },
  ];

  return {
    group,
    stats: {
      buildings: buildingCount,
      vaultedCaveHouses: vaultedCount,
      windows: windowPanes.length,
      windmills: windmillSails.length,
    },
    update(dt, state) {
      const night = state.nightFactor;
      const sunsetGlow = Math.max(0, 1 - Math.abs(state.hour - 18.3) / 1.6);
      // Warm cave-house windows already shimmer softly during Santorini's golden sunset (18:00) & blaze warmly at night!
      winUniforms.uNightGlow.value = Math.min(1.0, Math.max(night * 1.22, sunsetGlow * 0.55));
      winUniforms.uDuskTint.value = Math.max(night, sunsetGlow * 0.72);

      // Sync cobalt dome & plaster colors with active style
      matCobaltDome.color.copy(state.blueDome);
      matTerracotta.color.copy(state.terracottaWall);
      matVenetianOchre.color.copy(state.ochreWall);

      // Restrained daytime facade bounce so bright whitewashed plaster keeps crisp warm-sun / cool-shadow modeling
      const facadeSoftLift = 0.072 * (1 - night * 0.85);
      for (const { mat, base } of plasterMats) {
        mat.emissive.copy(base).multiplyScalar(facadeSoftLift);
      }

      // Gently spin the traditional Oia windmill sails in the Aegean breeze
      for (const wm of windmillSails) {
        wm.wheel.rotation.z += dt * wm.speed;
      }
    },
  };
}
