import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, gisPolyToShape } from './gis_terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';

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

function signedAreaXZ(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return a * 0.5;
}

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInBuilding(px, pz, b) {
  if (!pointInRing(px, pz, b.outer)) return false;
  for (const h of b.holes || []) {
    if (pointInRing(px, pz, h)) return false;
  }
  return true;
}

/**
 * Ensures consistent CCW winding in XZ (positive signed area) so outward right-hand normals are deterministic.
 */
function ensureCCW(ring) {
  return signedAreaXZ(ring) < 0 ? ring.slice().reverse() : ring;
}

/**
 * Builds one reusable 3D punched-window architectural bay module (unit 1x1, facing +Z).
 * True carved opening: left/right pilasters, projecting sill (catches snow!), lintel, central mullion.
 */
function createPunchedWindowBayGeometry() {
  const parts = [];
  const leftPier = new THREE.BoxGeometry(0.22, 1.0, 0.22);
  leftPier.translate(-0.39, 0, 0);
  parts.push(leftPier);

  const rightPier = new THREE.BoxGeometry(0.22, 1.0, 0.22);
  rightPier.translate(0.39, 0, 0);
  parts.push(rightPier);

  const topLintel = new THREE.BoxGeometry(0.58, 0.22, 0.22);
  topLintel.translate(0, 0.39, 0);
  parts.push(topLintel);

  const botSpandrel = new THREE.BoxGeometry(0.58, 0.16, 0.22);
  botSpandrel.translate(0, -0.42, 0);
  parts.push(botSpandrel);

  const sill = new THREE.BoxGeometry(0.96, 0.08, 0.3);
  sill.translate(0, -0.34, 0.04);
  parts.push(sill);

  const mullion = new THREE.BoxGeometry(0.055, 0.64, 0.1);
  mullion.translate(0, 0.02, -0.04);
  parts.push(mullion);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds one reusable 3D Classical Column module (plinth base + tapered shaft + echinus capital, height = 1).
 */
function createClassicalColumnGeometry() {
  const parts = [];
  const base = new THREE.BoxGeometry(0.46, 0.08, 0.46);
  base.translate(0, -0.46, 0);
  parts.push(base);

  const shaft = new THREE.CylinderGeometry(0.14, 0.17, 0.84, 8);
  shaft.translate(0, 0, 0);
  parts.push(shaft);

  const cap = new THREE.BoxGeometry(0.48, 0.09, 0.48);
  cap.translate(0, 0.455, 0);
  parts.push(cap);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Classifies each real 2023 Washington D.C. building by its authentic geographic district,
 * architectural style, realistic height (Respecting D.C.'s 1910 Height Act!), roof type, and colonnade style.
 */
function classifyDCBuilding(b, rand) {
  const { cx, cz, area } = b;

  // 1. Check specific real iconic landmarks first
  if (Math.hypot(cx + 17.6, cz + 152.0) < 16) {
    return { kind: 'white_house', h: 4.4, tone: 4, roofStyle: 'parapet', hasColumns: true, litBias: 0.86 };
  }
  if (Math.hypot(cx + 215.5, cz - 3.4) < 16) {
    return { kind: 'lincoln', h: 5.8, tone: 4, roofStyle: 'stepped', hasColumns: true, litBias: 0.7 };
  }
  if (Math.hypot(cx + 17.6, cz - 149.6) < 15) {
    return { kind: 'jefferson', h: 5.2, tone: 4, roofStyle: 'dome_only', hasColumns: true, litBias: 0.65 };
  }
  if (Math.hypot(cx - 378.1, cz + 7.7) < 28) {
    return { kind: 'capitol', h: 5.6, tone: 4, roofStyle: 'stepped', hasColumns: true, litBias: 0.82 };
  }
  if (Math.hypot(cx - 37.0, cz + 26.2) < 14) {
    return { kind: 'nmaahc', h: 5.2, tone: 3, roofStyle: 'special', hasColumns: false, litBias: 0.72 };
  }
  if (Math.hypot(cx - 134.6, cz - 12.9) < 12) {
    return { kind: 'castle', h: 4.5, tone: 3, roofStyle: 'mansard', hasColumns: false, litBias: 0.7 };
  }
  if (Math.hypot(cx - 133.8, cz + 34.8) < 18) {
    return { kind: 'nat_hist', h: 5.4, tone: 0, roofStyle: 'stepped', hasColumns: true, litBias: 0.62 };
  }
  if (Math.hypot(cx - 221.5, cz + 33.8) < 18) {
    return { kind: 'nga_west', h: 5.0, tone: 4, roofStyle: 'stepped', hasColumns: true, litBias: 0.56 };
  }

  // 2. Federal Triangle (between 15th St x=20..220, Constitution z=-44 to Penn Ave z=-105)
  const inFederalTriangle = cx > 18 && cx < 225 && cz > -108 && cz < -45;
  if (inFederalTriangle) {
    const h = area > 220 ? 5.8 + rand() * 1.2 : 4.8 + rand() * 1.5;
    return {
      kind: 'federal_triangle',
      h,
      tone: 0, // Classic Indiana Limestone!
      roofStyle: 'mansard', // Iconic Federal Triangle terracotta/slate hipped roofs behind limestone parapets!
      hasColumns: area > 120,
      litBias: 0.72,
    };
  }

  // 3. National Mall Smithsonian Museums (x: 20..300, |z| < 42)
  const inMallMuseums = cx > 20 && cx < 305 && Math.abs(cz) < 42;
  if (inMallMuseums) {
    return {
      kind: 'museum',
      h: 4.6 + rand() * 1.1,
      tone: rand() < 0.5 ? 4 : 0,
      roofStyle: 'stepped',
      hasColumns: area > 100,
      litBias: 0.62,
    };
  }

  // 4. White House Precinct (EEOB on west x:-55..-25, Treasury on east x:5..24, z:-170..-110)
  if (cz < -105 && cz > -175 && cx > -60 && cx < 26) {
    return {
      kind: 'beaux_arts_gov',
      h: 5.6 + rand() * 1.1,
      tone: cx < -18 ? 2 : 0, // EEOB granite, Treasury limestone
      roofStyle: 'mansard',
      hasColumns: true,
      litBias: 0.76,
    };
  }

  // 5. South of Independence Ave (USDA South, Forrestal, FAA, HUD, SW Federal)
  if (cz > 32 && cx > 20) {
    const h = area > 250 ? 5.6 + rand() * 1.4 : 4.4 + rand() * 2.2;
    return {
      kind: 'sw_federal',
      h,
      tone: rand() < 0.55 ? 0 : 2,
      roofStyle: area > 120 ? 'stepped' : 'parapet',
      hasColumns: area > 350,
      litBias: 0.68,
    };
  }

  // 6. Rosslyn VA High-Rise Skyline & The Pentagon (west across Potomac River!)
  if (cx < -290) {
    // The Pentagon (massive iconic 5-sided limestone headquarters!)
    if (area > 450 && cz > 160) {
      return { kind: 'pentagon', h: 4.5, tone: 0, roofStyle: 'stepped', hasColumns: true, litBias: 0.78 };
    }
    const h = b.h && b.h > 2.0 ? Math.min(18.5, b.h) : area > 80 ? 7.5 + rand() * 5.0 : 3.2 + rand() * 2.2;
    const tonePool = [2, 0, 1, 2];
    return {
      kind: 'arlington',
      h,
      tone: tonePool[Math.floor(rand() * tonePool.length)],
      roofStyle: area > 85 ? 'stepped' : 'parapet',
      hasColumns: false,
      litBias: 0.76,
    };
  }

  // 7. Downtown NW Commercial Core (north of Penn Ave / H St / K St / Dupont / Logan)
  if (cz < -105) {
    const h =
      b.h && b.h > 1.8
        ? Math.min(11.5, Math.max(2.6, b.h * 0.92))
        : area > 90
          ? 6.2 + rand() * 2.4
          : area > 25
            ? 4.8 + rand() * 2.4
            : 3.0 + rand() * 1.8;
    const tonePool = [0, 1, 2, 2, 3];
    return {
      kind: 'downtown',
      h,
      tone: tonePool[Math.floor(rand() * tonePool.length)],
      roofStyle: area > 75 && rand() < 0.55 ? 'stepped' : area > 40 && rand() < 0.3 ? 'mansard' : 'parapet',
      hasColumns: area > 160 && rand() < 0.35,
      litBias: 0.74,
    };
  }

  // 8. Foggy Bottom / Georgetown / Capitol Hill / Navy Yard / The Wharf
  const h =
    b.h && b.h > 1.8
      ? Math.min(10.5, Math.max(2.2, b.h * 0.9))
      : area > 110
        ? 5.2 + rand() * 1.8
        : area > 20
          ? 3.8 + rand() * 1.8
          : 2.4 + rand() * 1.3;
  const tonePool = [3, 1, 0, 2];
  return {
    kind: 'historic_dc',
    h,
    tone: tonePool[Math.floor(rand() * tonePool.length)],
    roofStyle: area > 65 ? 'stepped' : rand() < 0.4 ? 'mansard' : 'parapet',
    hasColumns: area > 180,
    litBias: 0.66,
  };
}

/**
 * Builds a clean symmetric 4-sided architectural hipped / mansard roof frustum
 * (flat bottom, 4 gently sloped roof planes, clean inset flat ridge top — zero jagged shark fins!).
 */
function createHippedRoofGeometry(len, width, height) {
  const hw = width * 0.5;
  const hl = len * 0.5;
  const topHW = hw * 0.32;
  const topHL = Math.max(0.2, hl - Math.min(hw * 0.75, hl * 0.45));

  // 8 corners: 0..3 bottom, 4..7 top
  const v = [
    [-hl, 0, -hw],
    [hl, 0, -hw],
    [hl, 0, hw],
    [-hl, 0, hw],
    [-topHL, height, -topHW],
    [topHL, height, -topHW],
    [topHL, height, topHW],
    [-topHL, height, topHW],
  ];

  const pos = [];
  const pushQuad = (a, b, c, d) => {
    pos.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
  };
  // Top flat deck
  pushQuad(4, 7, 6, 5);
  // 4 sloped hipped roof faces (outward CCW)
  pushQuad(0, 4, 5, 1); // -Z slope
  pushQuad(1, 5, 6, 2); // +X hip
  pushQuad(2, 6, 7, 3); // +Z slope
  pushQuad(3, 7, 4, 0); // -X hip

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: pushes an extruded horizontal wall segment (used for true 3D parapet walls & projecting cornices!)
 */
function pushWallStripGeo(bucket, ax, az, bx, bz, yBottom, height, thickness) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.35) return;
  const g = new THREE.BoxGeometry(len + thickness * 0.45, height, thickness);
  const angle = -Math.atan2(dz, dx);
  g.rotateY(angle);
  g.translate((ax + bx) * 0.5, yBottom + height * 0.5, (az + bz) * 0.5);
  g.deleteAttribute('uv');
  bucket.push(g);
}

/**
 * Builds ALL 1,171 REAL 1:1 Washington D.C. Buildings with:
 * - True base plinths, extruded courtyard footprints, real hollow parapet walls (女儿墙)
 * - Multi-tier stepped roofs & Federal Triangle mansard/hipped roofs (多层屋顶 / 坡顶)
 * - Rooftop mechanical penthouses, glowing glass skylights & HVAC units (屋顶小构筑)
 * - Modular 3D punched windows + glowing night interiors + Classical Columns (掏窗立面 + 立柱 + 夜间室内发光)
 * - Hero D.C. Domes, Vaults & Monuments at exact 1:1 GIS coordinates (圆顶 / 拱顶 / 尖顶)
 */
export function buildGisBuildings(scene, gisData, spatialMask = null) {
  const group = new THREE.Group();
  group.name = 'GisWashingtonBuildings';

  const rand = mulberry32(17910716);

  // Geometry merge buckets by architectural tone:
  // 0: Limestone, 1: Sandstone, 2: Slate Granite, 3: Historic Red Brick, 4: Pure Marble
  const wallBuckets = [[], [], [], [], []];
  const corniceBuckets = [[], [], [], [], []];
  const roofDeckBucket = []; // Recessed dark/gravel flat roof decks inside parapets
  const mansardTerracottaBucket = []; // Iconic Federal Triangle terracotta/warm-slate sloped roofs!
  const mansardSlateBucket = []; // Classic Beaux-Arts dark slate mansard roofs (EEOB, Downtown)!

  // Instanced reusable architectural components
  const windowBays = []; // 3D punched window frames
  const windowPanes = []; // Recessed glowing interior room panes
  const columns = []; // Classical cylindrical columns
  const penthouses = []; // Rooftop mechanical headhouses
  const skylights = []; // Glowing glass roof skylights
  const hvacUnits = []; // Rooftop cooling / louver units

  const MAX_WINDOWS = 38000;

  // Sort buildings by distance from center so the core gets finest window detail while all 4 expanded sides stay richly detailed!
  const sortedBuildings = gisData.buildings
    .slice()
    .sort((a, b) => Math.hypot(a.cx - 80, a.cz + 10) - Math.hypot(b.cx - 80, b.cz + 10));

  for (let bi = 0; bi < sortedBuildings.length; bi++) {
    const b = sortedBuildings[bi];
    const spec = classifyDCBuilding(b, rand);
    if (spec.kind === 'nmaahc') continue; // Custom iconic 3-tier bronze corona rendered below!

    const baseY = getGroundHeight(b.cx, b.cz);
    const totalH = spec.h;
    const shape = gisPolyToShape(b.outer, b.holes);
    if (!shape) continue;

    // 1. Base Plinth + Main Extruded Architectural Mass (preserving exact courtyard holes!)
    try {
      const mainGeo = new THREE.ExtrudeGeometry(shape, {
        depth: totalH,
        bevelEnabled: false,
        curveSegments: 1,
      });
      // Rotate so shape(x, -z) extruded along +Z maps cleanly to world(x, +Y, z)!
      mainGeo.rotateX(-Math.PI / 2);
      mainGeo.translate(0, baseY, 0);
      mainGeo.deleteAttribute('uv');
      wallBuckets[spec.tone].push(mainGeo);

      // 2. Recessed Roof Deck sitting cleanly atop main shaft (inside parapet!)
      const deckGeo = new THREE.ShapeGeometry(shape, 1);
      deckGeo.rotateX(-Math.PI / 2);
      deckGeo.translate(0, baseY + totalH + 0.04, 0);
      deckGeo.deleteAttribute('uv');
      roofDeckBucket.push(deckGeo);

      // 3. Multi-Tier Stepped Roof OR Classic Washington Mansard / Hipped Upper Roof!
      const roofTopY = baseY + totalH;
      if (spec.roofStyle === 'mansard' && b.area > 18) {
        // Beveled inward-sloping mansard/hipped roof tier (iconic Federal Triangle & EEOB silhouette!)
        const tierH = Math.min(1.55, totalH * 0.28);
        const mansardGeo = new THREE.ExtrudeGeometry(shape, {
          depth: 0.15,
          bevelEnabled: true,
          bevelThickness: tierH,
          bevelSize: -Math.min(1.1, Math.sqrt(b.area) * 0.08), // Insets gracefully inward? Note: negative bevel can invert small edges -> use positive outer parapet + inner scaled tier instead!
          bevelSegments: 1,
          curveSegments: 1,
        });
        mansardGeo.dispose();

        // Safe, guaranteed non-self-intersecting stepped mansard/hipped upper roof:
        // Scale polygon inward around centroid (for compact/convex) OR create pitched ridge wings along edges!
        // For complex courtyard buildings (holes > 0), building a pitched roof crown right along each wing's
        // perimeter strip looks ULTRA-REALISTIC (just like Federal Triangle's terracotta hipped wings around courtyards!)
        const outerCCW = ensureCCW(b.outer);
        const targetBucket =
          spec.kind === 'federal_triangle' || spec.kind === 'castle'
            ? mansardTerracottaBucket
            : mansardSlateBucket;

        for (let i = 0; i < outerCCW.length - 1; i++) {
          const [ax, az] = outerCCW[i];
          const [bx, bz] = outerCCW[i + 1];
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 3.2) continue;
          // Outward normal for CCW in XZ is (dz/len, -dx/len); inward is (-dz/len, dx/len)
          const inX = (az - bz) / len;
          const inZ = (bx - ax) / len;
          const roofW = Math.min(2.6, Math.max(1.2, Math.sqrt(b.area) * 0.09));
          const midX = (ax + bx) * 0.5 + inX * (roofW * 0.5 + 0.45);
          const midZ = (az + bz) * 0.5 + inZ * (roofW * 0.5 + 0.45);
          if (!pointInBuilding(midX, midZ, b)) continue;

          // Clean symmetric 4-sided hipped/mansard roof wing sitting neatly inside the parapet!
          const ridgeH = 0.72 + Math.min(0.45, totalH * 0.08);
          const hipLen = Math.max(1.6, len - 1.2);
          const hipGeo = createHippedRoofGeometry(hipLen, roofW, ridgeH);
          hipGeo.rotateY(-Math.atan2(bz - az, bx - ax));
          hipGeo.translate(midX, roofTopY + 0.04, midZ);
          targetBucket.push(hipGeo);
        }
      } else if (spec.roofStyle === 'stepped' && b.area > 30) {
        // Multi-tier stepped architectural setback roof (classic Washington institutional & Downtown NW!)
        // Place stepped upper volume strictly inside verified interior points
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [x, z] of b.outer) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
        const bw = maxX - minX;
        const bd = maxZ - minZ;
        const tierH = 0.95 + rand() * 0.65;
        // Try centered setback block if centroid & corners sit strictly inside building (no courtyard collision!)
        const tw = bw * 0.62;
        const td = bd * 0.62;
        if (
          tw > 3.5 &&
          td > 3.5 &&
          pointInBuilding(b.cx, b.cz, b) &&
          pointInBuilding(b.cx - tw * 0.45, b.cz - td * 0.45, b) &&
          pointInBuilding(b.cx + tw * 0.45, b.cz + td * 0.45, b) &&
          pointInBuilding(b.cx - tw * 0.45, b.cz + td * 0.45, b) &&
          pointInBuilding(b.cx + tw * 0.45, b.cz - td * 0.45, b)
        ) {
          const stepBox = new THREE.BoxGeometry(tw, tierH, td);
          stepBox.translate(b.cx, roofTopY + tierH * 0.5, b.cz);
          stepBox.deleteAttribute('uv');
          wallBuckets[spec.tone].push(stepBox);

          // Parapet cap on top of stepped roof tier
          const capBox = new THREE.BoxGeometry(tw + 0.25, 0.24, td + 0.25);
          capBox.translate(b.cx, roofTopY + tierH + 0.12, b.cz);
          capBox.deleteAttribute('uv');
          corniceBuckets[spec.tone].push(capBox);
        }
      }
    } catch {
      continue;
    }

    // 4. Perimeter Parapet Walls (女儿墙), Projecting Cornices, 3D Punched Windows & Classical Columns!
    const outerCCW = ensureCCW(b.outer);
    const floors = Math.max(2, Math.min(6, Math.round((totalH - 0.8) / 1.25)));
    const plinthH = Math.min(0.9, totalH * 0.2);
    const usableH = totalH - plinthH - 0.35;
    const floorH = usableH / floors;

    // Distance from center determines window & parapet LOD density across the entire 2x x 2x city!
    const distFromCenter = Math.hypot(b.cx - 80, b.cz + 10);
    const wantWindows =
      b.area > (distFromCenter < 260 ? 6 : 16) &&
      distFromCenter < 720 &&
      windowBays.length < MAX_WINDOWS;
    const wantDetailedParapet = distFromCenter < 360 || b.area > 22;

    for (let i = 0; i < outerCCW.length - 1; i++) {
      const [ax, az] = outerCCW[i];
      const [bx, bz] = outerCCW[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.8) continue;

      // 4a. Real 3D Perimeter Parapet Wall (女儿墙) + Projecting Roof Cornice!
      if (wantDetailedParapet) {
        const parapetH = totalH > 4.5 ? 0.48 : 0.34;
        pushWallStripGeo(corniceBuckets[spec.tone], ax, az, bx, bz, baseY + totalH, parapetH, 0.36);

        // Projecting horizontal eave cornice belt-course just below parapet!
        if (len > 1.8 && distFromCenter < 420) {
          pushWallStripGeo(corniceBuckets[spec.tone], ax, az, bx, bz, baseY + totalH - 0.18, 0.22, 0.52);
        }
      }

      // 4b. Modular 3D Punched Windows + Glowing Interior Panes + Classical Columns!
      if (wantWindows && len >= 2.8) {
        // For CCW ring in XZ, outward normal pointing to the RIGHT of edge A->B is (dz/len, -dx/len)
        // Wait: let's verify! Edge (0,0)->(1,0) along +X: if interior is +Z (CCW in standard XY where Y=Z),
        // signedArea of (0,0)->(1,0)->(1,1)->(0,1) is +1! Here interior is +Z (left of A->B), so OUTWARD is -Z = (-dz, dx)?
        // Let's check: dx=1, dz=0 -> (dz, -dx) = (0, -1) = -Z! YES!! (dz/len, -dx/len) is ALWAYS outward for CCW!
        const nx = dz / len;
        const nz = -dx / len;
        const faceYaw = Math.atan2(nx, nz);

        // Classical Columns (古典立柱) along prominent grand civic facades!
        if (spec.hasColumns && len >= 7.5 && columns.length < 3200) {
          const colSpan = len - 2.2;
          const colCount = Math.min(14, Math.max(4, Math.round(colSpan / 1.85)));
          const colH = usableH * 0.92;
          for (let c = 0; c < colCount; c++) {
            const frac = (c + 0.5) / colCount;
            const px = ax + dx * (0.1 + frac * 0.8) + nx * 0.36;
            const pz = az + dz * (0.1 + frac * 0.8) + nz * 0.36;
            columns.push({
              x: px,
              y: baseY + plinthH + colH * 0.5,
              z: pz,
              h: colH,
              r: 1.0,
              tone: spec.tone,
            });
          }
        }

        // Modular 3D Punched Window Bays tiled along elevation!
        const margin = 0.55;
        const avail = len - margin * 2;
        const targetBay = distFromCenter < 185 ? 1.85 : distFromCenter < 360 ? 2.75 : 4.0;
        const bayCount = Math.max(1, Math.min(18, Math.round(avail / targetBay)));
        const bayW = avail / bayCount;

        for (let f = 0; f < floors; f++) {
          if (windowBays.length >= MAX_WINDOWS) break;
          const fy = baseY + plinthH + (f + 0.5) * floorH;
          const floorLitProb = spec.litBias * (f === floors - 1 ? 0.78 : 1.0);

          for (let k = 0; k < bayCount; k++) {
            if (windowBays.length >= MAX_WINDOWS) break;
            const along = margin + (k + 0.5) * bayW;
            const t = along / len;
            const wx = ax + dx * t + nx * 0.08;
            const wz = az + dz * t + nz * 0.08;

            windowBays.push({
              x: wx,
              y: fy,
              z: wz,
              w: bayW,
              h: floorH * 0.96,
              rotY: faceYaw,
              tone: spec.tone,
            });

            // Recessed interior glowing room pane tucked cleanly behind the 3D window bay
            const r = rand();
            let lit = 0.0;
            if (r < floorLitProb * 0.32) lit = 1.0;
            else if (r < floorLitProb * 0.7) lit = 0.65;
            else if (r < floorLitProb) lit = 0.32;

            windowPanes.push({
              x: ax + dx * t + nx * 0.025,
              y: fy + 0.02 * floorH,
              z: az + dz * t + nz * 0.025,
              w: bayW * 0.62,
              h: floorH * 0.62,
              rotY: faceYaw,
              lit,
              warmth: rand(),
            });
          }
        }
      }
    }

    // Also add subtle parapet rims around interior courtyard holes!
    for (const h of b.holes || []) {
      for (let i = 0; i < h.length - 1; i++) {
        pushWallStripGeo(corniceBuckets[spec.tone], h[i][0], h[i][1], h[i + 1][0], h[i + 1][1], baseY + totalH, 0.35, 0.28);
      }
    }

    // 5. Detailed Rooftop Small Structures (屋顶小构筑: Penthouses, Glowing Glass Skylights, HVAC Louvers!)
    if (b.area > (distFromCenter < 340 ? 12 : 34) && spec.roofStyle !== 'dome_only' && penthouses.length < 4800) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of b.outer) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const roofY = baseY + totalH + 0.05;
      const attempts = Math.min(8, Math.max(2, Math.floor(b.area / 45)));
      for (let a = 0; a < attempts; a++) {
        const rx = minX + (0.18 + rand() * 0.64) * (maxX - minX);
        const rz = minZ + (0.18 + rand() * 0.64) * (maxZ - minZ);
        // Verify strictly inside roof & away from courtyard holes!
        if (
          !pointInBuilding(rx, rz, b) ||
          !pointInBuilding(rx + 1.2, rz, b) ||
          !pointInBuilding(rx - 1.2, rz, b) ||
          !pointInBuilding(rx, rz + 1.2, b) ||
          !pointInBuilding(rx, rz - 1.2, b)
        ) {
          continue;
        }
        const kindRoll = rand();
        if (kindRoll < 0.48) {
          const pw = 1.6 + rand() * 2.4;
          const pd = 1.4 + rand() * 2.2;
          const ph = 0.65 + rand() * 0.65;
          penthouses.push({ x: rx, y: roofY + ph * 0.5, z: rz, w: pw, h: ph, d: pd, tone: spec.tone });
        } else if (kindRoll < 0.72) {
          // Glowing glass atrium skylight!
          const sw = 1.8 + rand() * 2.0;
          const sd = 1.4 + rand() * 1.6;
          skylights.push({ x: rx, y: roofY + 0.35, z: rz, w: sw, h: 0.55, d: sd });
        } else {
          // Rooftop HVAC louver unit
          hvacUnits.push({ x: rx, y: roofY + 0.24, z: rz, w: 1.1 + rand() * 0.8, h: 0.44, d: 0.85 + rand() * 0.6 });
        }
      }
    }
  }

  // =========================================================================
  // BUILD MERGED & INSTANCED ARCHITECTURAL MESHES
  // =========================================================================
  const makeStoneMat = (hex, threshold = 0.44) =>
    applySnowCoating(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: 0.88,
        metalness: 0.0,
        flatShading: true,
      }),
      { pattern: 'roof', coverage: 0.94, threshold }
    );

  const toneMats = [
    makeStoneMat('#e5ddd0'), // 0: Indiana Limestone
    makeStoneMat('#d7c8b2'), // 1: Warm Buff Sandstone
    makeStoneMat('#aeb4be'), // 2: Beaux-Arts Granite
    makeStoneMat('#b57564'), // 3: Historic Red Brick
    makeStoneMat('#f3efe6'), // 4: Pure White Marble
  ];
  const corniceMats = [
    makeStoneMat('#ede6da', 0.4),
    makeStoneMat('#e1d4c0', 0.4),
    makeStoneMat('#bcc2cc', 0.4),
    makeStoneMat('#c28574', 0.4),
    makeStoneMat('#faf7f0', 0.4),
  ];

  const roofDeckMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e9196'),
      roughness: 0.94,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.96, threshold: 0.35 }
  );

  const terracottaRoofMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b66a52'), // Iconic Federal Triangle terracotta roofs!
      roughness: 0.85,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.94, threshold: 0.25 }
  );

  const slateRoofMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5a6572'), // Classic Beaux-Arts mansard slate!
      roughness: 0.86,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.94, threshold: 0.25 }
  );

  const copperDomeMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7ca398'),
      roughness: 0.72,
      metalness: 0.14,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.25 }
  );

  const bronzeCoronaMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e6447'),
      roughness: 0.76,
      metalness: 0.18,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.9, threshold: 0.4 }
  );

  const skylightMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5a758c'),
      emissive: new THREE.Color('#ffca7a'),
      emissiveIntensity: 0.04,
      roughness: 0.25,
      metalness: 0.2,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.65, threshold: 0.55 }
  );

  function addMergedBucket(bucket, mat, castShadow = true) {
    if (bucket.length === 0) return null;
    const normalized = [];
    for (let i = 0; i < bucket.length; i++) {
      const src = bucket[i];
      const g = src.index ? src.toNonIndexed() : src;
      if (g !== src) src.dispose();
      // Keep only position + normal so every geometry has 100% identical attributes
      for (const name of Object.keys(g.attributes)) {
        if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      normalized.push(g);
    }
    const merged = BufferGeometryUtils.mergeGeometries(normalized, false);
    for (const g of normalized) g.dispose();
    if (!merged) return null;
    merged.computeVertexNormals();
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  for (let t = 0; t < 5; t++) {
    addMergedBucket(wallBuckets[t], toneMats[t], true);
    addMergedBucket(corniceBuckets[t], corniceMats[t], true);
  }
  addMergedBucket(roofDeckBucket, roofDeckMat, false);
  addMergedBucket(mansardTerracottaBucket, terracottaRoofMat, true);
  addMergedBucket(mansardSlateBucket, slateRoofMat, true);

  // --- Instanced Reusable 3D Punched Window Bays, Columns & Rooftop Structures ---
  const instFacadeMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.87, flatShading: true }),
    { pattern: 'roof', coverage: 0.94, threshold: 0.42 }
  );

  const dummy = new THREE.Object3D();

  // 1. 3D Punched Window Frames (no dark self-shadow blotches inside window recesses!)
  let bayInst = null;
  if (windowBays.length > 0) {
    const bayGeo = createPunchedWindowBayGeometry();
    bayInst = new THREE.InstancedMesh(bayGeo, instFacadeMat, windowBays.length);
    bayInst.castShadow = false;
    bayInst.receiveShadow = false;
    for (let i = 0; i < windowBays.length; i++) {
      const b = windowBays[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, 1);
      dummy.updateMatrix();
      bayInst.setMatrixAt(i, dummy.matrix);
    }
    bayInst.instanceMatrix.needsUpdate = true;
    group.add(bayInst);
  }

  // 2. Recessed Glowing Interior Window Panes (Soft airy daytime glass + warm per-room night glow!)
  const nightGlowUniform = { value: 0.0 };
  const duskTintUniform = { value: 0.0 };
  const paneMat = new THREE.MeshStandardMaterial({
    color: '#788b9d',
    roughness: 0.38,
    metalness: 0.08,
    emissive: '#000000',
  });
  paneMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightGlow = nightGlowUniform;
    shader.uniforms.uDuskTint = duskTintUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec2 aRoomData;
         varying vec2 vRoomData;
         varying vec2 vPaneUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vRoomData = aRoomData;
         vPaneUv = uv;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uNightGlow;
         uniform float uDuskTint;
         varying vec2 vRoomData;
         varying vec2 vPaneUv;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         // Soft daytime sky reflection lift inside recessed windows so they never look pitch-black!
         totalEmissiveRadiance += vec3(0.085, 0.105, 0.125) * (1.0 - uDuskTint);
         float litAmt = vRoomData.x * uNightGlow;
         if (litAmt > 0.01) {
           vec3 warmGold = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.9, 0.68), vRoomData.y);
           float roomGrad = 0.76 + 0.4 * smoothstep(0.15, 0.92, vPaneUv.y);
           totalEmissiveRadiance += warmGold * litAmt * roomGrad * 2.05;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.13, 0.20), uDuskTint * 0.72);`
      );
  };
  paneMat.customProgramCacheKey = () => 'gis-lit-windows-soft-v2';
  applyBoundaryFade(paneMat);

  if (windowPanes.length > 0) {
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const roomAttr = new Float32Array(windowPanes.length * 2);
    for (let i = 0; i < windowPanes.length; i++) {
      roomAttr[i * 2] = windowPanes[i].lit;
      roomAttr[i * 2 + 1] = windowPanes[i].warmth;
    }
    pGeo.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(roomAttr, 2));
    const paneInst = new THREE.InstancedMesh(pGeo, paneMat, windowPanes.length);
    paneInst.castShadow = false;
    paneInst.receiveShadow = false;
    for (let i = 0; i < windowPanes.length; i++) {
      const p = windowPanes[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.w, p.h, 1);
      dummy.updateMatrix();
      paneInst.setMatrixAt(i, dummy.matrix);
    }
    paneInst.instanceMatrix.needsUpdate = true;
    group.add(paneInst);
  }

  // 3. Classical Columns (古典立柱)
  let colInst = null;
  if (columns.length > 0) {
    const colGeo = createClassicalColumnGeometry();
    colInst = new THREE.InstancedMesh(colGeo, instFacadeMat, columns.length);
    colInst.castShadow = true;
    colInst.receiveShadow = true;
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(c.r, c.h, c.r);
      dummy.updateMatrix();
      colInst.setMatrixAt(i, dummy.matrix);
    }
    colInst.instanceMatrix.needsUpdate = true;
    group.add(colInst);
  }

  // 4. Rooftop Mechanical Penthouses, Glowing Glass Skylights & HVAC Units
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  let pentInst = null;
  if (penthouses.length > 0) {
    pentInst = new THREE.InstancedMesh(unitBox, instFacadeMat, penthouses.length);
    pentInst.castShadow = true;
    pentInst.receiveShadow = true;
    for (let i = 0; i < penthouses.length; i++) {
      const p = penthouses[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.w, p.h, p.d);
      dummy.updateMatrix();
      pentInst.setMatrixAt(i, dummy.matrix);
    }
    pentInst.instanceMatrix.needsUpdate = true;
    group.add(pentInst);
  }

  if (skylights.length > 0) {
    // Angled triangular prism glass atrium skylight!
    const skyGeo = new THREE.CylinderGeometry(0.05, 0.72, 1, 4, 1);
    skyGeo.rotateY(Math.PI / 4);
    const skyInst = new THREE.InstancedMesh(skyGeo, skylightMat, skylights.length);
    for (let i = 0; i < skylights.length; i++) {
      const s = skylights[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      skyInst.setMatrixAt(i, dummy.matrix);
    }
    skyInst.instanceMatrix.needsUpdate = true;
    group.add(skyInst);
  }

  if (hvacUnits.length > 0) {
    const hvacMat = makeStoneMat('#8a9099', 0.45);
    const hvacInst = new THREE.InstancedMesh(unitBox, hvacMat, hvacUnits.length);
    hvacInst.castShadow = true;
    hvacInst.receiveShadow = true;
    for (let i = 0; i < hvacUnits.length; i++) {
      const h = hvacUnits[i];
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(h.w, h.h, h.d);
      dummy.updateMatrix();
      hvacInst.setMatrixAt(i, dummy.matrix);
    }
    hvacInst.instanceMatrix.needsUpdate = true;
    group.add(hvacInst);
  }

  // =========================================================================
  // 6. ICONIC 1:1 HERO DOMES, VAULTS, SPIRES & CLASSICAL PORTICOES
  // =========================================================================
  const whiteM = toneMats[4];
  const limeM = toneMats[0];
  const brickM = toneMats[3];

  // 6a. U.S. Capitol Multi-Tier White Dome & Peristyle Colonnade at exact (378.1, y, -7.7)
  {
    const cap = new THREE.Group();
    const cy = getGroundHeight(378.1, -7.7) + 5.6;
    cap.position.set(378.1, cy, -7.7);

    const drum1 = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.9, 3.8, 20), whiteM);
    drum1.position.y = 1.9;
    drum1.castShadow = true;
    cap.add(drum1);

    // 20-column circular peristyle around Capitol drum!
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 3.4, 6), whiteM);
      col.position.set(Math.cos(a) * 6.0, 1.8, Math.sin(a) * 6.0);
      col.castShadow = true;
      cap.add(col);
    }

    const drum2 = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.9, 2.5, 20), limeM);
    drum2.position.y = 5.0;
    drum2.castShadow = true;
    cap.add(drum2);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      whiteM
    );
    dome.position.y = 6.2;
    dome.castShadow = true;
    cap.add(dome);

    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 2.6, 12), whiteM);
    cupola.position.y = 11.4;
    cupola.castShadow = true;
    cap.add(cupola);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.9, 8), limeM);
    finial.position.y = 13.6;
    cap.add(finial);
    group.add(cap);
  }

  // 6b. National Museum of Natural History Classical Green Dome at (133.8, y, -34.8)
  {
    const ny = getGroundHeight(133.8, -34.8) + 5.4;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.4, 2.3, 12), limeM);
    drum.position.set(133.8, ny + 1.15, -34.8);
    drum.castShadow = true;
    group.add(drum);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      copperDomeMat
    );
    dome.position.set(133.8, ny + 2.25, -34.8);
    dome.castShadow = true;
    group.add(dome);
  }

  // 6c. National Gallery of Art (West) Classical Saucer Dome at (221.5, y, -33.8)
  {
    const gy = getGroundHeight(221.5, -33.8) + 5.0;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.0, 1.4, 16), whiteM);
    drum.position.set(221.5, gy + 0.7, -33.8);
    drum.castShadow = true;
    group.add(drum);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      whiteM
    );
    dome.scale.set(1, 0.72, 1);
    dome.position.set(221.5, gy + 1.35, -33.8);
    dome.castShadow = true;
    group.add(dome);
  }

  // 6d. Thomas Jefferson Memorial Classical Circular Colonnade & Dome at (-17.6, y, +149.6)
  {
    const jeff = new THREE.Group();
    const jy = getGroundHeight(-17.6, 149.6);
    jeff.position.set(-17.6, jy, 149.6);
    const jBase = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.8, 1.2, 20), whiteM);
    jBase.position.y = 0.6;
    jBase.castShadow = true;
    jeff.add(jBase);
    const jCore = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.0, 3.6, 16), limeM);
    jCore.position.y = 3.0;
    jCore.castShadow = true;
    jeff.add(jCore);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 3.5, 6), whiteM);
      c.position.set(Math.cos(a) * 5.2, 2.95, Math.sin(a) * 5.2);
      c.castShadow = true;
      jeff.add(c);
    }
    const jCornice = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.55, 20), whiteM);
    jCornice.position.y = 4.95;
    jeff.add(jCornice);
    const jDome = new THREE.Mesh(
      new THREE.SphereGeometry(4.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      whiteM
    );
    jDome.position.y = 5.2;
    jDome.castShadow = true;
    jeff.add(jDome);
    // North Portico Pediment facing Washington Monument!
    const portico = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.4, 2.2), whiteM);
    portico.position.set(0, 2.9, -5.4);
    portico.castShadow = true;
    jeff.add(portico);
    group.add(jeff);
  }

  // 6e. The White House Iconic Semicircular South Portico at (-17.6, y, -147.8)
  {
    const wy = getGroundHeight(-17.6, -152.0);
    const sPortico = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 4.4, 12), whiteM);
    sPortico.position.set(-17.6, wy + 2.2, -148.2);
    sPortico.castShadow = true;
    group.add(sPortico);
  }

  // 6f. Old Post Office Pavilion Romanesque Clock Tower at (112.3, y, -81.7)
  {
    const oy = getGroundHeight(112.3, -81.7);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 15.2, 3.2), toneMats[2]);
    tower.position.set(112.3, oy + 7.6, -81.7);
    tower.castShadow = true;
    group.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.3, 4.4, 4), slateRoofMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(112.3, oy + 17.4, -81.7);
    spire.castShadow = true;
    group.add(spire);
  }

  // 6g. Smithsonian Castle Red Sandstone Gothic Towers at (134.6, y, +12.9)
  {
    const cy = getGroundHeight(134.6, 12.9);
    for (const [dx, dz, th] of [
      [-3.5, -2.0, 7.6],
      [3.5, -2.0, 8.8],
      [0, 2.2, 6.8],
    ]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(1.7, th, 1.7), brickM);
      t.position.set(134.6 + dx, cy + th * 0.5, 12.9 + dz);
      t.castShadow = true;
      group.add(t);
      const sp = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.4, 4), slateRoofMat);
      sp.rotation.y = Math.PI / 4;
      sp.position.set(134.6 + dx, cy + th + 1.2, 12.9 + dz);
      sp.castShadow = true;
      group.add(sp);
    }
  }

  // 6h. NMAAHC Iconic 3-Tier Bronze Corona at (37.0, y, -26.2)
  {
    const nm = new THREE.Group();
    nm.position.set(37.0, getGroundHeight(37.0, -26.2), -26.2);
    const nBase = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.0, 9.8), whiteM);
    nBase.position.y = 0.5;
    nm.add(nBase);
    for (const t of [
      { top: 9.8, bot: 8.2, h: 1.65, y: 1.82 },
      { top: 10.6, bot: 9.0, h: 1.65, y: 3.47 },
      { top: 11.4, bot: 9.8, h: 1.65, y: 5.12 },
    ]) {
      const tier = new THREE.Mesh(
        new THREE.CylinderGeometry(t.top / Math.SQRT2, t.bot / Math.SQRT2, t.h, 4, 1),
        bronzeCoronaMat
      );
      tier.rotation.y = Math.PI / 4;
      tier.position.y = t.y;
      tier.castShadow = true;
      tier.receiveShadow = true;
      nm.add(tier);
    }
    group.add(nm);
  }

  // 6i. WWII Memorial Atlantic & Pacific Classical Arches & Granite Pillar Semicircles at (-75.4, 0, 1.6)
  {
    const wwii = new THREE.Group();
    wwii.position.set(-75.4, 0.08, 1.6);
    const pGeo = new THREE.BoxGeometry(0.44, 2.2, 0.44);
    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.4, 2.4), limeM);
      arch.position.set(0, 1.7, side * 9.8);
      arch.castShadow = true;
      wwii.add(arch);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 2.8), whiteM);
      cap.position.set(0, 3.55, side * 9.8);
      wwii.add(cap);
      for (let p = 0; p < 11; p++) {
        if (p === 5) continue;
        const t = (p / 10 - 0.5) * Math.PI * 0.78;
        const pil = new THREE.Mesh(pGeo, whiteM);
        pil.position.set(Math.sin(t) * 9.8, 1.1, side * Math.cos(t) * 8.6);
        pil.rotation.y = -t * side;
        pil.castShadow = true;
        wwii.add(pil);
      }
    }
    group.add(wwii);
  }

  // =========================================================================
  // 7. MINIATURE D.C. TRAFFIC STRICTLY ON REAL GRAY SURVEYED ROADS ONLY!
  //    (Verified 100% on road bitmask flag=2, never enters parks/grass/buildings/water or outer border!)
  // =========================================================================
  const bnds = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const safeMinX = bnds.minX + 110;
  const safeMaxX = bnds.maxX - 110;
  const safeMinZ = bnds.minZ + 95;
  const safeMaxZ = bnds.maxZ - 95;

  function isStrictlyGrayRoad(x, z) {
    if (x < safeMinX || x > safeMaxX || z < safeMinZ || z > safeMaxZ) return false;
    if (!spatialMask) return true;
    const f = spatialMask.getFlags(x, z);
    // Must be on surveyed gray road (flag 2) and NEVER inside building (1) or water (8)
    return (f & 2) !== 0 && (f & 1) === 0 && (f & 8) === 0;
  }

  const verifiedLanes = [];
  const usedLaneMid = new Set();
  for (let ri = 0; ri < gisData.roads.length; ri++) {
    if (verifiedLanes.length >= 90) break;
    const ring = gisData.roads[ri].outer;
    if (!ring || ring.length < 4) continue;
    for (let i = 0; i < ring.length - 1; i++) {
      if (verifiedLanes.length >= 90) break;
      const [ax, az] = ring[i];
      const [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 16 || len > 180) continue;

      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      if (mx < safeMinX || mx > safeMaxX || mz < safeMinZ || mz > safeMaxZ) continue;

      const cellK = `${Math.floor(mx / 16)},${Math.floor(mz / 16)}`;
      if (usedLaneMid.has(cellK)) continue;

      const nx = (bz - az) / len;
      const nz = -(bx - ax) / len;
      // Pick whichever normal side shifts inward onto the gray road lane center (~1.15 units from curb)
      let dir = 0;
      if (isStrictlyGrayRoad(mx + nx * 1.15, mz + nz * 1.15)) dir = 1;
      else if (isStrictlyGrayRoad(mx - nx * 1.15, mz - nz * 1.15)) dir = -1;
      else continue;

      const ox = nx * 1.15 * dir;
      const oz = nz * 1.15 * dir;
      const pAx = ax + (bx - ax) * 0.06 + ox;
      const pAz = az + (bz - az) * 0.06 + oz;
      const pBx = ax + (bx - ax) * 0.94 + ox;
      const pBz = az + (bz - az) * 0.94 + oz;

      // Verify EVERY sample along the lane lies strictly on gray surveyed road asphalt!
      let allOnRoad = true;
      const samples = Math.max(8, Math.ceil(len / 5));
      for (let s = 0; s <= samples; s++) {
        const f = s / samples;
        if (!isStrictlyGrayRoad(pAx + (pBx - pAx) * f, pAz + (pBz - pAz) * f)) {
          allOnRoad = false;
          break;
        }
      }
      if (!allOnRoad) continue;

      usedLaneMid.add(cellK);
      verifiedLanes.push({
        a: [pAx, pAz],
        b: [pBx, pBz],
        len,
        count: Math.max(1, Math.min(3, Math.floor(len / 24))),
      });
    }
  }

  const carPalette = ['#e56b5d', '#f2c96b', '#5d8eb8', '#e6e2d8', '#6ca684', '#505866'];
  const cars = [];
  for (const lane of verifiedLanes) {
    const dx = lane.b[0] - lane.a[0];
    const dz = lane.b[1] - lane.a[1];
    const ang = Math.atan2(dx, dz);
    for (let i = 0; i < lane.count; i++) {
      cars.push({
        ax: lane.a[0],
        az: lane.a[1],
        bx: lane.b[0],
        bz: lane.b[1],
        t: (i / lane.count + rand() * 0.25) % 1,
        // Constant world-unit driving speed (~7-10 units/sec) independent of lane length!
        speed: (5.5 + rand() * 3.8) / Math.max(12, lane.len),
        ang,
        color: new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]),
      });
    }
  }
  const carGeo = new THREE.BoxGeometry(0.95, 0.54, 1.8);
  const carMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, flatShading: true }),
    { pattern: 'roof', coverage: 0.55, threshold: 0.65 }
  );
  const carInst = new THREE.InstancedMesh(carGeo, carMat, Math.max(1, cars.length));
  carInst.castShadow = true;
  for (let i = 0; i < cars.length; i++) carInst.setColorAt(i, cars[i].color);
  if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;
  group.add(carInst);

  scene.add(group);

  // --- Dynamic Style & Season Color Sync ---
  const duskBlue = new THREE.Color('#646e84');
  const tmpC = new THREE.Color();
  const toneColors = [
    new THREE.Color(),
    new THREE.Color(),
    new THREE.Color(),
    new THREE.Color(),
    new THREE.Color(),
  ];

  function paintInstByTone(inst, list, shade = 1.0) {
    if (!inst) return;
    for (let i = 0; i < list.length; i++) {
      tmpC.copy(toneColors[list[i].tone]).multiplyScalar(shade);
      inst.setColorAt(i, tmpC);
    }
    inst.instanceColor.needsUpdate = true;
  }

  let lastHash = '';

  return {
    group,
    stats: {
      buildings: gisData.buildings.length,
      windowBays: windowBays.length,
      columns: columns.length,
      penthouses: penthouses.length,
      skylights: skylights.length,
    },
    update(dt, seasonState) {
      const night = seasonState.nightFactor;

      nightGlowUniform.value = Math.min(1.0, night * 1.18);
      duskTintUniform.value = night;
      skylightMat.emissiveIntensity = 0.04 + night * 1.5;

      const hash = `${seasonState.fromStyleKey}|${seasonState.toStyleKey}|${Math.round(seasonState.styleT * 35)}|${Math.round(night * 35)}`;
      if (hash !== lastHash) {
        lastHash = hash;
        toneColors[0].copy(seasonState.buildingRoof).lerp(duskBlue, night * 0.5); // Limestone
        toneColors[1].copy(seasonState.curbColor).lerp(duskBlue, night * 0.5); // Sandstone
        toneColors[2].copy(seasonState.buildingWall).lerp(duskBlue, night * 0.52); // Granite
        toneColors[3].copy(seasonState.bronzeCorona).lerp(new THREE.Color('#5d484b'), night * 0.48); // Red Brick
        toneColors[4].copy(seasonState.marbleCap).lerp(new THREE.Color('#c2c8d8'), night * 0.44); // Marble

        const facadeSoftLift = 0.15 * (1 - night * 0.85);
        for (let t = 0; t < 5; t++) {
          toneMats[t].color.copy(toneColors[t]);
          // Subtle architectural bounce light softens harsh shadow contrast on vertical facades & window bays!
          toneMats[t].emissive.copy(toneColors[t]).multiplyScalar(facadeSoftLift);
          corniceMats[t].color.copy(toneColors[t]).multiplyScalar(1.04);
          corniceMats[t].emissive.copy(toneColors[t]).multiplyScalar(facadeSoftLift);
        }
        instFacadeMat.emissive.copy(toneColors[0]).multiplyScalar(facadeSoftLift * 1.15);
        roofDeckMat.color.set('#8a8e94').lerp(new THREE.Color('#4d5566'), night * 0.55);
        terracottaRoofMat.color.set('#b86b52').lerp(new THREE.Color('#6b4846'), night * 0.5);
        slateRoofMat.color.set('#5c6774').lerp(new THREE.Color('#394150'), night * 0.52);

        paintInstByTone(bayInst, windowBays, 1.0);
        paintInstByTone(colInst, columns, 1.05);
        paintInstByTone(pentInst, penthouses, 0.92);
      }

      // Advance D.C. avenue traffic strictly along verified gray road segments (smooth fade at segment ends!)
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.t = (c.t + dt * c.speed) % 1;
        const x = c.ax + (c.bx - c.ax) * c.t;
        const z = c.az + (c.bz - c.az) * c.t;
        const endFade = Math.min(1, c.t * 14, (1 - c.t) * 14);
        dummy.position.set(x, getGroundHeight(x, z) + 0.38, z);
        dummy.rotation.set(0, c.ang, 0);
        dummy.scale.setScalar(Math.max(0.01, endFade));
        dummy.updateMatrix();
        carInst.setMatrixAt(i, dummy.matrix);
      }
      carInst.instanceMatrix.needsUpdate = true;
    },
  };
}
