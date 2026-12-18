import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applyBoundaryFade } from './snow.js';

/**
 * ============================================================================
 * 3-TIER ARCHITECTURAL BUILDING DETAIL TEMPLATES (building_templates.js)
 * ============================================================================
 * Switchable per-scene OR per-district/per-building so ANY agent can smoothly
 * refine ("建筑细致一点") or simplify ("建筑简洁/白模化") buildings on demand
 * without reinventing geometry or breaking matte aesthetics / draw-call budgets!
 *
 * Tiers:
 *   - 'simplified' : Clean minimalist maquette blocks + recessed roof deck + light flat windows
 *   - 'standard'   : + 3D perimeter parapet walls + projecting cornice + simple rooftop penthouses
 *   - 'detailed'   : + 3D punched window bays (piers/lintel/sill/mullion) + multi-floor horizontal
 *                    balcony/belt-courses + stepped crowns + glass skylights + HVAC + roof dormers
 */

export const DETAIL_PRESETS = {
  simplified: {
    name: 'simplified',
    parapets: false,
    cornices: false,
    floorBelts: false,
    rooftopSuperstructures: false,
    skylights: false,
    hvac: false,
    dormers: false,
    window3DBays: false,
    windowSpacingMul: 1.55,
    maxWindows: 12000,
  },
  standard: {
    name: 'standard',
    parapets: true,
    cornices: true,
    floorBelts: false,
    rooftopSuperstructures: true,
    skylights: false,
    hvac: false,
    dormers: false,
    window3DBays: false,
    windowSpacingMul: 1.15,
    maxWindows: 22000,
  },
  detailed: {
    name: 'detailed',
    parapets: true,
    cornices: true,
    floorBelts: true,
    rooftopSuperstructures: true,
    skylights: true,
    hvac: true,
    dormers: true,
    window3DBays: true,
    windowSpacingMul: 0.92,
    maxWindows: 36000,
  },
};

export function normalizeAndMerge(bucket) {
  if (!bucket || bucket.length === 0) return null;
  const norm = [];
  for (let i = 0; i < bucket.length; i++) {
    const src = bucket[i];
    if (!src || !src.attributes || !src.attributes.position) continue;
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    norm.push(g);
  }
  if (norm.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!merged) return null;
  merged.computeVertexNormals();
  return merged;
}

/**
 * 1. Reusable 3D Punched Window Bay Geometry (1 InstancedMesh for ALL detailed facades!)
 * Left/right jamb piers + top lintel + projecting stone sill + center mullion.
 * IMPORTANT: Always set `bayInst.castShadow = false; bayInst.receiveShadow = false;`!
 */
export function create3DWindowBayGeometry() {
  const parts = [];
  const d = 0.09;
  const addBox = (w, h, depth, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, depth);
    g.translate(x, y, z);
    parts.push(g);
  };
  addBox(0.11, 1.0, d, -0.45, 0, d * 0.5);
  addBox(0.11, 1.0, d, 0.45, 0, d * 0.5);
  addBox(1.04, 0.13, d * 1.15, 0, 0.46, d * 0.55);
  addBox(1.10, 0.12, d * 1.45, 0, -0.47, d * 0.7);
  addBox(0.055, 0.86, d * 0.6, 0, 0, d * 0.35);

  const merged = normalizeAndMerge(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * 2. Symmetric 4-Sided Hipped / Mansard Roof Frustum (Zero shark-fin triangles!)
 */
export function createHippedRoofGeometry(len, width, height) {
  const hw = width * 0.5, hl = len * 0.5;
  const topHW = hw * 0.22;
  const topHL = Math.max(0.25, hl - hw * 0.58);
  const v = [
    [-hl, 0, -hw], [hl, 0, -hw], [hl, 0, hw], [-hl, 0, hw],
    [-topHL, height, -topHW], [topHL, height, -topHW], [topHL, height, topHW], [-topHL, height, topHW],
  ];
  const pos = [];
  const q = (a, b, c, d) => pos.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
  q(4, 7, 6, 5); q(0, 4, 5, 1); q(1, 5, 6, 2); q(2, 6, 7, 3); q(3, 7, 4, 0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3. Pushes 3D Perimeter Parapet Wall (女儿墙), Projecting Eave Cornice (挑檐),
 *    and Optional Multi-Floor Horizontal Belt-Courses / Balcony Slabs (腰线/挑台)!
 */
export function pushPerimeterParapetAndCornice(ring, topY, parapetBucket, corniceBucket, opts = {}) {
  if (!ring || ring.length < 4) return;
  const preset = typeof opts.preset === 'string' ? DETAIL_PRESETS[opts.preset] || DETAIL_PRESETS.standard : opts.preset || DETAIL_PRESETS.detailed;
  const pThick = opts.pThick ?? 0.30;
  const pH = opts.pH ?? 0.38;
  const cThick = opts.cThick ?? 0.48;
  const cH = opts.cH ?? 0.20;
  const beltYs = preset.floorBelts ? (opts.beltYs || []) : [];

  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.8) continue;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const yaw = -Math.atan2(bz - az, bx - ax);

    if (preset.parapets && parapetBucket) {
      const pGeo = new THREE.BoxGeometry(len + pThick * 0.8, pH, pThick);
      pGeo.rotateY(yaw);
      pGeo.translate(mx, topY + pH * 0.5, mz);
      parapetBucket.push(pGeo);
    }
    if (preset.cornices && corniceBucket) {
      const cGeo = new THREE.BoxGeometry(len + cThick * 0.7, cH, cThick);
      cGeo.rotateY(yaw);
      cGeo.translate(mx, topY - 0.04, mz);
      corniceBucket.push(cGeo);
    }
    if (corniceBucket) {
      for (const by of beltYs) {
        const bGeo = new THREE.BoxGeometry(len + 0.36, 0.16, 0.36);
        bGeo.rotateY(yaw);
        bGeo.translate(mx, by, mz);
        corniceBucket.push(bGeo);
      }
    }
  }
}

/**
 * 4. Pushes Rooftop Superstructures (Penthouses, Elevator Bulkheads, Glass Atrium Skylights, HVAC)!
 */
export function pushRooftopSuperstructures(obb, topY, h, buckets, opts = {}) {
  const preset = typeof opts.preset === 'string' ? DETAIL_PRESETS[opts.preset] || DETAIL_PRESETS.standard : opts.preset || DETAIL_PRESETS.detailed;
  if (!preset.rooftopSuperstructures || !obb || obb.len < 3.2 || obb.width < 2.2) return;

  const { penthouseBucket, corniceBucket, skylightBucket, hvacBucket } = buckets;
  const wantSkylight = preset.skylights && opts.hasSkylight;

  if (wantSkylight && skylightBucket) {
    const sk = new THREE.CylinderGeometry(0.08, Math.min(2.6, obb.width * 0.32), 1.15, 4);
    sk.rotateY(Math.PI / 4 + obb.yaw);
    sk.translate(obb.cx, topY + 0.58, obb.cz);
    skylightBucket.push(sk);
  } else if (penthouseBucket) {
    const phCnt = opts.twinPenthouse && obb.len > 11 ? 2 : 1;
    const phH = h >= 10 ? 1.45 : 0.92;
    for (let p = 0; p < phCnt; p++) {
      const u = phCnt === 2 ? (p === 0 ? -obb.len * 0.24 : obb.len * 0.24) : 0;
      const phW = Math.min(3.8, obb.len * (phCnt === 2 ? 0.24 : 0.34));
      const phD = Math.min(3.0, obb.width * 0.45);
      const ph = new THREE.BoxGeometry(phW, phH, phD);
      ph.translate(u, phH * 0.5, 0);
      ph.rotateY(obb.yaw);
      ph.translate(obb.cx, topY, obb.cz);
      penthouseBucket.push(ph);

      if (corniceBucket) {
        const cap = new THREE.BoxGeometry(phW + 0.24, 0.16, phD + 0.24);
        cap.translate(u, phH + 0.06, 0);
        cap.rotateY(obb.yaw);
        cap.translate(obb.cx, topY, obb.cz);
        corniceBucket.push(cap);
      }
    }
  }

  if (preset.hvac && hvacBucket && obb.len > 6.0 && (opts.seed ?? 0.5) < 0.72) {
    const hvac = new THREE.BoxGeometry(1.1, 0.52, 0.85);
    hvac.translate(obb.len * 0.26, 0.26, obb.width * 0.16);
    hvac.rotateY(obb.yaw);
    hvac.translate(obb.cx, topY, obb.cz);
    hvacBucket.push(hvac);
  }
}

/**
 * 5. Pushes Classic Roof Dormer Windows (老虎窗) onto pitched historic halls!
 */
export function pushHistoricDormers(obb, topY, roofH, dormerBucket, count = 3) {
  if (!obb || !dormerBucket) return;
  for (let d = 0; d < count; d++) {
    const u = ((d + 0.5) / count - 0.5) * obb.len * 0.72;
    for (const sgn of [-1, 1]) {
      const dm = new THREE.BoxGeometry(0.85, 0.72, 0.85);
      dm.translate(u, roofH * 0.42, sgn * (obb.width * 0.32));
      dm.rotateY(obb.yaw);
      dm.translate(obb.cx, topY, obb.cz);
      dormerBucket.push(dm);
    }
  }
}

/**
 * 6. Airy Matte Daytime Glass + Per-Room Warm Night Glow Window Material!
 */
export function createAiryNightWindowMaterial(nightGlowUniform, duskTintUniform, cacheKey = 'diorama-windows-v1') {
  const winMat = new THREE.MeshStandardMaterial({ color: '#1b2d3c', roughness: 0.22, metalness: 0.14, emissive: '#000000' });
  winMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightGlow = nightGlowUniform;
    shader.uniforms.uDuskTint = duskTintUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aRoomData;\nvarying vec2 vRoomData;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoomData = aRoomData;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNightGlow;\nuniform float uDuskTint;\nvarying vec2 vRoomData;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vec3(0.016, 0.022, 0.027) * (1.0 - uDuskTint);
         float litAmt = vRoomData.x * uNightGlow;
         if (litAmt > 0.01) {
           vec3 warmGold = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.66, 0.22), vRoomData.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, warmGold, clamp(litAmt * 0.92, 0.0, 1.0));
           totalEmissiveRadiance += warmGold * litAmt * 1.95;
         }`
      );
  };
  winMat.customProgramCacheKey = () => cacheKey;
  return applyBoundaryFade(winMat);
}

/**
 * 7. Real-Height-First Resolver with Verified Landmark & District Overrides!
 * Priority:
 *   1. Explicit AI-verified landmark/district `overrides` (e.g. from web search / municipal GIS when OSM lacked tags!)
 *   2. Real measured GIS height (`b.hSource === 'osm-height' || 'osm-levels' || 'arcgis' || 'overture'`)
 *   3. District-aware fallback height (never blindly squashing outer-ring residential/dorm high-rises!)
 */
export function resolveSmartBuildingHeight(b, { overrides = [], districtZones = [], minH = 2.4, maxH = 42.0, rand = Math.random } = {}) {
  const nm = b.name || '';
  for (const ov of overrides) {
    if (ov.match && ov.match.test(nm)) {
      return typeof ov.height === 'function' ? ov.height(b) : ov.height;
    }
  }
  if (b.hSource && b.hSource !== 'inferred' && b.h > 1.0) {
    // Convert real meters/floors gently for miniature readability while preserving true relative skyline!
    return Math.max(minH, Math.min(maxH, b.h * 1.18));
  }
  for (const dz of districtZones) {
    if (b.cx >= dz.minX && b.cx <= dz.maxX && b.cz >= dz.minZ && b.cz <= dz.maxZ) {
      const h = typeof dz.height === 'function' ? dz.height(b, rand) : dz.height;
      if (h > 0) return Math.max(minH, Math.min(maxH, h));
    }
  }
  const area = b.area || 20;
  let h = (b.h || 3.2) * 1.25;
  if (area > 90) h = Math.max(h, 6.8 + rand() * 2.6);
  else if (area > 40) h = Math.max(h, 4.8 + rand() * 1.8);
  return Math.max(minH, Math.min(maxH, h));
}
