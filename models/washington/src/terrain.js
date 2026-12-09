import * as THREE from 'three';
import { applySnowCoating } from './snow.js';

/**
 * Authentic Washington D.C. Satellite-Matched L'Enfant Plan Terrain & Road Grid (480 x 420)
 *
 * Real D.C. spatial mapping centered on Washington Monument (0, 0):
 * - (-26, 0)         : 17th St NW — west edge of Monument Grounds & White House/Ellipse
 * - (+22, 0)         : 15th St NW / 14th St SW — east edge of Monument Grounds & west leg of Federal Triangle
 * - z = -24          : Constitution Ave NW — south base of Federal Triangle & north border of Mall
 * - z = +24          : Independence Ave SW — south border of Mall & north face of USDA / SW Federal
 * - Penn Ave NW      : Diagonal from Treasury (22, -76) to Capitol Apex (156, -24) — hypotenuse of Federal Triangle!
 * - (0, -50)         : The White House Ellipse (oval park lawn)
 * - (0, -86)         : The White House + Lafayette Square (0, -108)
 * - (-96..-35, 0)    : Lincoln Reflecting Pool -> Lincoln Memorial (-108, 0) -> Potomac River
 * - (+24..+152, 0)   : National Mall Great Lawn flanked by Smithsonian Museums -> U.S. Capitol (+174, 0)
 * - z > 34 (x < 36)  : Tidal Basin Cherry Blossom Cove & Jefferson Memorial (14, 67)
 */

export const WATER_LEVEL = -0.35;
export const HILL_TOP_Y = 3.0;

// Real Washington D.C. orthogonal + Baroque diagonal road network
export const GRID_ROADS = [
  // --- East-West Major Boulevards ---
  { id: 'const', pts: [[-150, -24], [208, -24]], hw: 2.35 }, // Constitution Ave NW
  { id: 'indep_e', pts: [[22, 24], [208, 24]], hw: 2.25 }, // Independence Ave SW (East)
  { id: 'indep_w', pts: [[-150, 24], [-34, 24]], hw: 2.1 }, // Independence Ave SW (West)
  { id: 'est_w', pts: [[-150, -64], [-26, -64]], hw: 1.85 }, // E St NW (West of White House)
  { id: 'est_e', pts: [[22, -64], [52, -64]], hw: 1.8 }, // E St NW (North of Hoover Commerce)
  { id: 'fst_w', pts: [[-150, -90], [-48, -90]], hw: 1.8 }, // F/G St NW (West)
  { id: 'fst_e', pts: [[46, -90], [208, -90]], hw: 1.85 }, // F/G St NW (Downtown Penn Quarter)
  { id: 'hst', pts: [[-150, -114], [208, -114]], hw: 1.95 }, // H St NW (North of Lafayette Sq)
  { id: 'kst', pts: [[-150, -140], [208, -140]], hw: 2.15 }, // K St NW (Downtown Business Corridor)
  { id: 'mst_n', pts: [[-150, -166], [208, -166]], hw: 1.9 }, // M St NW
  { id: 'cst_s', pts: [[22, 54], [208, 54]], hw: 1.85 }, // C St SW (South of USDA / Forrestal)
  { id: 'dst_s', pts: [[46, 80], [208, 80]], hw: 1.9 }, // D/E St SW (L'Enfant Plaza / HUD)
  { id: 'gst_s', pts: [[46, 108], [208, 108]], hw: 1.85 }, // G St SW
  { id: 'mst_s', pts: [[46, 136], [208, 136]], hw: 1.9 }, // M St SW

  // --- North-South Numbered Streets (Real D.C. Rhythm!) ---
  { id: 'st21', pts: [[-104, -175], [-104, -24]], hw: 1.85 }, // 21st St NW
  { id: 'st19', pts: [[-76, -175], [-76, -24]], hw: 1.85 }, // 19th St NW
  { id: 'st18', pts: [[-50, -175], [-50, -24]], hw: 1.85 }, // 18th St NW (west of EEOB)
  { id: 'st17_n', pts: [[-26, -175], [-26, -12]], hw: 2.05 }, // 17th St NW (White House / Monument west)
  { id: 'st17_s', pts: [[-26, 12], [-26, 33]], hw: 1.9 }, // 17th St SW
  { id: 'st15', pts: [[22, -175], [22, 54]], hw: 2.1 }, // 15th St NW / 14th St SW (Monument east / Federal Triangle west)
  { id: 'st14', pts: [[46, -175], [46, 146]], hw: 2.0 }, // 14th St NW (Commerce / Reagan divide)
  { id: 'st12', pts: [[72, -175], [72, 146]], hw: 1.95 }, // 12th St NW/SW (EPA / Old Post Office / IRS)
  { id: 'st10', pts: [[96, -175], [96, 146]], hw: 1.95 }, // 10th St NW/SW (IRS / Justice / L'Enfant)
  { id: 'st9', pts: [[118, -175], [118, 146]], hw: 1.9 }, // 9th St NW/SW (Justice / National Archives)
  { id: 'st7', pts: [[140, -175], [140, 146]], hw: 2.0 }, // 7th St NW/SW (Archives / FTC Apex / Capitol West)
  { id: 'st3_n', pts: [[158, -175], [158, -24]], hw: 1.9 }, // 3rd St NW
  { id: 'st3_s', pts: [[158, 24], [158, 146]], hw: 1.9 }, // 3rd St SW
  { id: 'st1', pts: [[194, -175], [194, 146]], hw: 2.0 }, // 1st St NE/SE (East of Capitol)

  // --- Signature L'Enfant Baroque Diagonal Avenues ---
  { id: 'penn_nw', pts: [[22, -76], [158, -24]], hw: 2.35 }, // Pennsylvania Ave NW (Federal Triangle Hypotenuse!)
  { id: 'conn_nw', pts: [[-10, -114], [-86, -175]], hw: 1.95 }, // Connecticut Ave NW
  { id: 'verm_nw', pts: [[10, -114], [92, -175]], hw: 1.95 }, // Vermont Ave NW
  { id: 'virg_nw', pts: [[-26, -24], [-134, -112]], hw: 1.9 }, // Virginia Ave NW
  { id: 'mary_sw', pts: [[158, 24], [64, 96]], hw: 1.95 }, // Maryland Ave SW
  { id: 'mass_nw', pts: [[-148, -160], [186, -112]], hw: 1.85 }, // Massachusetts Ave NW sweep!
];

// Iconic D.C. Landscaped Traffic Circles & Diagonal Plazas
export const TRAFFIC_CIRCLES = [
  { x: 72, z: -57, r: 5.2 }, // Pennsylvania Ave & 12th St Plaza
  { x: -50, z: -140, r: 6.2 }, // Farragut / Dupont-style Circle
  { x: 46, z: -140, r: 6.2 }, // McPherson / Franklin-style Circle
  { x: 118, z: -124, r: 5.6 }, // Mount Vernon / Mass Ave Circle
  { x: -104, z: -88, r: 5.6 }, // Washington Circle (Foggy Bottom)
  { x: 96, z: 72, r: 5.4 }, // L'Enfant SW Plaza Circle
];

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the Z coordinate of Pennsylvania Ave NW at any given X in [22, 158]
 * (Essential so Federal Triangle wedge buildings hug Pennsylvania Ave cleanly!)
 */
export function getPennAveZ(x) {
  const t = (x - 22) / (158 - 22);
  return -76 + t * (-24 - -76);
}

export function getTidalShoreZ(x) {
  const mainCurve = 34.5 + 0.0058 * (x + 12) * (x + 12);
  const organic =
    Math.sin(x * 0.085 + 0.4) * 3.2 +
    Math.cos(x * 0.17 - 0.9) * 1.6 +
    Math.sin(x * 0.04) * 2.0;
  return mainCurve + organic;
}

export function getTidalBasinDepthMask(x, z) {
  const eastWall = 1 - smoothstep(30, 44, x);
  if (eastWall <= 0.001) return 0;

  const shoreZ = getTidalShoreZ(x);
  const inZ = z - shoreZ;
  const southLimit = 1 - smoothstep(106, 128, z);

  const islandDist = Math.hypot((x - 16) * 0.95, (z - 67) * 1.15);
  const islandLift = 1 - smoothstep(7.5, 13.5, islandDist);

  const westPenDist = Math.hypot((x + 54) * 0.85, (z - 46) * 1.1);
  const westPenLift = 1 - smoothstep(8, 15, westPenDist);

  const rawWater = smoothstep(-2.6, 5.6, inZ) * eastWall * southLimit;
  return Math.max(0, rawWater - islandLift - westPenLift * 0.85);
}

export function isInReflectingPool(x, z, margin = 0) {
  return x >= -96 - margin && x <= -35 + margin && Math.abs(z) <= 4.6 + margin;
}

export function isInCapitolPool(x, z, margin = 0) {
  return x >= 143 - margin && x <= 156 + margin && Math.abs(z) <= 7.0 + margin;
}

export function isInWWIIPool(x, z, margin = 0) {
  const dx = (x + 25) / (5.6 + margin);
  const dz = z / (4.3 + margin);
  return dx * dx + dz * dz <= 1.0;
}

export function isInPotomac(x, z, margin = 0) {
  const riverEdge = -132 + Math.sin(z * 0.03) * 8 - margin;
  return x < riverEdge;
}

export function isWaterAt(x, z, margin = 1.6) {
  if (isInReflectingPool(x, z, margin)) return true;
  if (isInCapitolPool(x, z, margin)) return true;
  if (isInWWIIPool(x, z, margin + 2.8)) return true;
  if (isInPotomac(x, z, -margin)) return true;
  if (getTidalBasinDepthMask(x, z) > 0.08) return true;
  if (x < 44 && z > getTidalShoreZ(x) - margin && getTidalBasinDepthMask(x, z + margin) > 0.12) {
    return true;
  }
  return false;
}

export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export function isNearGridRoad(x, z, extraMargin = 1.6) {
  for (let i = 0; i < GRID_ROADS.length; i++) {
    const r = GRID_ROADS[i];
    const threshold = r.hw + extraMargin;
    for (let j = 0; j < r.pts.length - 1; j++) {
      const a = r.pts[j];
      const b = r.pts[j + 1];
      if (distToSegment(x, z, a[0], a[1], b[0], b[1]) < threshold) return true;
    }
  }
  for (let i = 0; i < TRAFFIC_CIRCLES.length; i++) {
    const c = TRAFFIC_CIRCLES[i];
    if (Math.hypot(x - c.x, z - c.z) < c.r + extraMargin + 1.2) return true;
  }
  return false;
}

/**
 * Checks proximity ONLY to diagonal avenues & traffic circles (used so orthogonal city blocks
 * can hug the orthogonal street edge tightly while cleanly respecting diagonals!)
 */
export function isNearDiagonalOrCircle(x, z, extraMargin = 1.4) {
  // Diagonal roads start at id 'penn_nw'
  for (let i = 0; i < GRID_ROADS.length; i++) {
    const r = GRID_ROADS[i];
    if (
      r.id !== 'penn_nw' &&
      r.id !== 'conn_nw' &&
      r.id !== 'verm_nw' &&
      r.id !== 'virg_nw' &&
      r.id !== 'mary_sw' &&
      r.id !== 'mass_nw'
    ) {
      continue;
    }
    const threshold = r.hw + extraMargin;
    for (let j = 0; j < r.pts.length - 1; j++) {
      const a = r.pts[j];
      const b = r.pts[j + 1];
      if (distToSegment(x, z, a[0], a[1], b[0], b[1]) < threshold) return true;
    }
  }
  for (let i = 0; i < TRAFFIC_CIRCLES.length; i++) {
    const c = TRAFFIC_CIRCLES[i];
    if (Math.hypot(x - c.x, z - c.z) < c.r + extraMargin + 1.5) return true;
  }
  return false;
}

export function getGroundHeight(x, z) {
  // 1. Monument Hill: flat plateau y = 3.0
  const rMon = Math.hypot(x, z);
  const hillMask = 1 - smoothstep(13.6, 25.0, rMon);
  let y = hillMask * HILL_TOP_Y;

  // 2. Capitol Hill on the eastern axis (x = 174, z = 0)
  const rCap = Math.hypot((x - 174) * 0.85, z * 0.72);
  y = Math.max(y, (1 - smoothstep(16, 28, rCap)) * 2.1);

  // 3. Lincoln Memorial western platform
  const rLincoln = Math.hypot((x + 109) * 0.9, z * 0.85);
  y = Math.max(y, (1 - smoothstep(10, 20, rLincoln)) * 2.4);

  // 4. White House subtle manicured rise
  const rWH = Math.hypot(x * 0.85, (z + 86) * 0.9);
  y = Math.max(y, (1 - smoothstep(12, 20, rWH)) * 0.5);

  // 5. Carve Reflecting Pool
  const poolMaskX = smoothstep(-97.5, -95.2, x) * (1 - smoothstep(-35.8, -33.5, x));
  const poolMaskZ = 1 - smoothstep(4.2, 5.9, Math.abs(z));
  const poolCarve = poolMaskX * poolMaskZ;
  if (poolCarve > 0.001) y = THREE.MathUtils.lerp(y, -1.25, poolCarve);

  // 6. Carve Capitol Reflecting Pool (x: 143..156, z: -7.0..7.0)
  const capPoolX = smoothstep(141.8, 143.5, x) * (1 - smoothstep(155.4, 157.2, x));
  const capPoolZ = 1 - smoothstep(6.4, 8.0, Math.abs(z));
  const capCarve = capPoolX * capPoolZ;
  if (capCarve > 0.001) y = THREE.MathUtils.lerp(y, -1.1, capCarve);

  // 7. Carve WWII Memorial oval basin
  const wwiiR = Math.hypot((x + 25) / 5.7, z / 4.4);
  const wwiiCarve = 1 - smoothstep(0.84, 1.08, wwiiR);
  if (wwiiCarve > 0.001) y = THREE.MathUtils.lerp(y, -1.1, wwiiCarve);

  // 8. Carve Tidal Basin cove
  const tidalMask = getTidalBasinDepthMask(x, z);
  if (tidalMask > 0.001) y = THREE.MathUtils.lerp(y, -1.45, tidalMask);

  // 9. Carve Potomac River along far western edge
  const riverEdge = -132 + Math.sin(z * 0.03) * 8;
  const riverCarve = smoothstep(riverEdge + 4.5, riverEdge - 5.5, x);
  if (riverCarve > 0.001) y = THREE.MathUtils.lerp(y, -1.6, riverCarve);

  // 10. Jefferson Memorial island plateau
  const islandDist = Math.hypot((x - 16) * 0.95, (z - 67) * 1.15);
  const islandTop = 1 - smoothstep(6.2, 10.5, islandDist);
  if (islandTop > 0.01) y = Math.max(y, islandTop * 0.85);

  return y;
}

/**
 * Excludes random park trees from dense street-hugging urban zones, roads, plazas, and monuments.
 */
export function isOnPathOrStructure(x, z) {
  const rMon = Math.hypot(x, z);
  if (rMon < 14.8) return true;
  if (isNearGridRoad(x, z, 2.0)) return true;

  // Cardinal park avenues
  if (Math.abs(z) < 2.6 && x > -34 && x < 26) return true;
  if (Math.abs(x) < 2.9 && z > -75 && z < 44) return true;

  // Monument diagonal paths
  const d1 = Math.abs(x - z) / Math.SQRT2;
  const d2 = Math.abs(x + z) / Math.SQRT2;
  if (rMon < 28 && (d1 < 2.1 || d2 < 2.1)) return true;

  // Reflecting Pool & WWII Memorial
  if (x > -104 && x < -31 && Math.abs(z) < 10.2) return true;
  if (Math.hypot(x + 25, z) < 11.8) return true;

  // National Mall Great Lawn & Smithsonian Museums flanking the Mall (between Const & Indep!)
  if (x > 20 && x < 195 && Math.abs(z) < 24.5) return true;
  if (Math.hypot(x - 174, z) < 26) return true;

  // White House Grounds & Ellipse
  const ellipseR = Math.hypot(x / 18.5, (z + 48) / 14.5);
  if (ellipseR < 1.18) return true;
  if (Math.abs(x) < 22 && z > -114 && z < -62) return true;

  // Tidal Basin lakeside promenade
  if (x > -62 && x < 42) {
    const shoreZ = getTidalShoreZ(x);
    if (Math.abs(z - (shoreZ - 3.6)) < 2.7) return true;
  }

  // Dense street-hugging urban fabric (North of Constitution Ave outside White House/Ellipse/Lafayette,
  // and South of Independence Ave east of Tidal Basin!)
  if (z < -25 && !(Math.abs(x) < 20 && z > -112)) return true;
  if (z > 25 && x > 22) return true;

  // Lincoln Memorial & Jefferson Island
  if (x < -96 && Math.abs(z) < 18) return true;
  if (Math.hypot(x - 16, z - 67) < 11) return true;

  return false;
}

function createDrapedRibbon(points2D, halfWidth, yOffset = 0.085, subdivisions = 2) {
  const dense = [];
  for (let i = 0; i < points2D.length - 1; i++) {
    const a = points2D[i];
    const b = points2D[i + 1];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil((dist / 3.8) * subdivisions));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      dense.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  dense.push(points2D[points2D.length - 1]);

  const positions = [];
  const indices = [];

  for (let i = 0; i < dense.length; i++) {
    const p = dense[i];
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz;
    const nz = tx;

    const lx = p[0] + nx * halfWidth;
    const lz = p[1] + nz * halfWidth;
    const rx = p[0] - nx * halfWidth;
    const rz = p[1] - nz * halfWidth;

    const ly = getGroundHeight(lx, lz) + yOffset;
    const ry = getGroundHeight(rx, rz) + yOffset;

    positions.push(lx, ly, lz);
    positions.push(rx, ry, rz);

    if (i < dense.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createEllipticalRingRibbon(cx, cz, rx, rz, halfWidth, yOffset = 0.09, segs = 48) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  return createDrapedRibbon(pts, halfWidth, yOffset, 1);
}

export function buildTerrainAndPaths(scene) {
  const group = new THREE.Group();
  group.name = 'TerrainAndPaths';

  // 1. Expanded low-poly terrain mesh (480 x 420)
  const width = 480;
  const depth = 420;
  const segX = 192;
  const segZ = 168;
  const terrainGeo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getGroundHeight(x, z));
  }

  const facetedGeo = terrainGeo.toNonIndexed();
  terrainGeo.dispose();
  facetedGeo.computeVertexNormals();

  const fPos = facetedGeo.attributes.position;
  const fCount = fPos.count;
  const faceShade = new Float32Array(fCount);
  const faceBank = new Float32Array(fCount);
  const faceUrban = new Float32Array(fCount);
  const colors = new Float32Array(fCount * 3);

  for (let i = 0; i < fCount; i++) {
    const vx = fPos.getX(i);
    const vy = fPos.getY(i);
    const vz = fPos.getZ(i);

    const rMon = Math.hypot(vx, vz);
    const hillBright = 1 - smoothstep(10, 32, rMon);
    const mallStripes =
      vx > 18 && vx < 152 && Math.abs(vz) < 12.5
        ? Math.sin(vz * 1.15) * 0.16
        : Math.sin(vx * 0.085) * Math.cos(vz * 0.095) * 0.2;

    faceShade[i] = THREE.MathUtils.clamp(0.45 - hillBright * 0.3 + mallStripes, 0, 1);
    faceBank[i] = vy < 0.28 ? smoothstep(0.28, -0.55, vy) : 0;

    // Crisp urban paved block base in dense city districts (while keeping Ellipse, Lafayette Sq, Mall & Tidal Basin lush green!)
    const inWhiteHousePark = Math.abs(vx) < 22 && vz > -114 && vz < -24;
    const inNorthCity = vz < -25 && !inWhiteHousePark;
    const inSouthCity = vz > 25 && vx > 22 && !isWaterAt(vx, vz, 3.0);
    faceUrban[i] = inNorthCity || inSouthCity ? 0.72 : 0.0;
  }

  facetedGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });

  const terrainMesh = new THREE.Mesh(facetedGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  const tmpC1 = new THREE.Color();
  const bankColorDusk = new THREE.Color('#5a6270');
  const bankColor = new THREE.Color();
  const urbanBase = new THREE.Color();

  function updateTerrainColors(seasonState) {
    const colAttr = facetedGeo.attributes.color;
    const arr = colAttr.array;
    const dusk = seasonState.weights[2];
    const winter = seasonState.weights[3];
    bankColor.copy(seasonState.bankSand).lerp(bankColorDusk, dusk * 0.72);
    bankColor.lerp(seasonState.snowTint, winter * 0.65);

    urbanBase.copy(seasonState.pathColor).multiplyScalar(0.88);
    urbanBase.lerp(seasonState.snowTint, winter * 0.75);

    for (let i = 0; i < fCount; i++) {
      const s = faceShade[i];
      if (s < 0.5) {
        tmpC1.copy(seasonState.grassLight).lerp(seasonState.grassMid, s * 2);
      } else {
        tmpC1.copy(seasonState.grassMid).lerp(seasonState.grassDark, (s - 0.5) * 2);
      }
      if (faceUrban[i] > 0.01) {
        tmpC1.lerp(urbanBase, faceUrban[i]);
      }
      const b = faceBank[i];
      if (b > 0.001) {
        tmpC1.lerp(bankColor, b * 0.92);
      }
      arr[i * 3] = tmpC1.r;
      arr[i * 3 + 1] = tmpC1.g;
      arr[i * 3 + 2] = tmpC1.b;
    }
    colAttr.needsUpdate = true;
  }

  // 2. Snow-coated Pavement, Sidewalk, Curb & Asphalt Road Materials
  const pathMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#efe8d3'),
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'pavement', coverage: 0.86, threshold: 0.45 }
  );

  const sidewalkMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e2dbca'),
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'pavement', coverage: 0.9, threshold: 0.45 }
  );

  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6b727d'),
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    }),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );

  const laneMarkMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e7e2d4'),
      roughness: 0.85,
      flatShading: true,
    }),
    { pattern: 'road', coverage: 0.65, threshold: 0.45 }
  );

  const stoneCurbMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dcd6c7'),
      roughness: 0.85,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.45 }
  );

  // 3. Washington D.C. Street Grid (Sidewalks + Asphalt + Center Dashes + Traffic Circles)
  for (const r of GRID_ROADS) {
    const swGeo = createDrapedRibbon(r.pts, r.hw + 1.0, 0.055, 1);
    const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
    swMesh.receiveShadow = true;
    group.add(swMesh);

    const rdGeo = createDrapedRibbon(r.pts, r.hw, 0.095, 1);
    const rdMesh = new THREE.Mesh(rdGeo, roadMat);
    rdMesh.receiveShadow = true;
    group.add(rdMesh);
  }

  // Centerline lane dashes
  const dashCoords = [];
  for (const r of GRID_ROADS) {
    const [a, b] = r.pts;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const dist = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    for (let d = 3.5; d < dist - 3.5; d += 6.2) {
      const t = d / dist;
      const mx = a[0] + dx * t;
      const mz = a[1] + dz * t;
      let inCircle = false;
      for (const c of TRAFFIC_CIRCLES) {
        if (Math.hypot(mx - c.x, mz - c.z) < c.r + 1.5) inCircle = true;
      }
      if (!inCircle) dashCoords.push([mx, mz, angle]);
    }
  }
  const dashGeo = new THREE.PlaneGeometry(2.2, 0.22);
  dashGeo.rotateX(-Math.PI / 2);
  const dashInst = new THREE.InstancedMesh(dashGeo, laneMarkMat, dashCoords.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCoords.length; i++) {
    const [dx, dz, ang] = dashCoords[i];
    dummy.position.set(dx, getGroundHeight(dx, dz) + 0.115, dz);
    dummy.rotation.set(0, -ang, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  group.add(dashInst);

  // Landscaped Traffic Circles
  const circleLawnMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#80c24c'),
    roughness: 0.92,
    flatShading: true,
  });

  for (const c of TRAFFIC_CIRCLES) {
    const cy = getGroundHeight(c.x, c.z);
    const roadRing = new THREE.Mesh(new THREE.CylinderGeometry(c.r + 2.3, c.r + 2.4, 0.14, 28), roadMat);
    roadRing.position.set(c.x, cy + 0.04, c.z);
    roadRing.receiveShadow = true;
    group.add(roadRing);

    const curbRing = new THREE.Mesh(new THREE.CylinderGeometry(c.r - 0.1, c.r, 0.26, 24), stoneCurbMat);
    curbRing.position.set(c.x, cy + 0.1, c.z);
    curbRing.castShadow = true;
    curbRing.receiveShadow = true;
    group.add(curbRing);

    const grassIsland = new THREE.Mesh(new THREE.CylinderGeometry(c.r - 0.65, c.r - 0.65, 0.3, 24), circleLawnMat);
    grassIsland.position.set(c.x, cy + 0.12, c.z);
    grassIsland.receiveShadow = true;
    group.add(grassIsland);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 1.35, 8), stoneCurbMat);
    ped.position.set(c.x, cy + 0.85, c.z);
    ped.castShadow = true;
    group.add(ped);
  }

  // White House Ellipse oval road (centered at 0, -48)
  const ellipseRoad = new THREE.Mesh(
    createEllipticalRingRibbon(0, -48, 16.5, 13.0, 1.35, 0.095, 48),
    roadMat
  );
  ellipseRoad.receiveShadow = true;
  group.add(ellipseRoad);

  const ellipseWalk = new THREE.Mesh(
    createEllipticalRingRibbon(0, -48, 14.3, 10.9, 0.8, 0.08, 48),
    pathMat
  );
  ellipseWalk.receiveShadow = true;
  group.add(ellipseWalk);

  // Arlington Memorial Bridge across far western Potomac
  const arlBridge = new THREE.Mesh(new THREE.BoxGeometry(46, 0.65, 4.6), stoneCurbMat);
  arlBridge.position.set(-148, 0.72, 0);
  arlBridge.castShadow = true;
  arlBridge.receiveShadow = true;
  group.add(arlBridge);
  const arlDeck = new THREE.Mesh(new THREE.BoxGeometry(46, 0.14, 3.4), roadMat);
  arlDeck.position.set(-148, 1.08, 0);
  arlDeck.receiveShadow = true;
  group.add(arlDeck);

  // 4. Monument Hill Circular Plaza & National Mall Walkways
  const plazaDisc = new THREE.Mesh(new THREE.CylinderGeometry(12.8, 13.0, 0.22, 48), pathMat);
  plazaDisc.position.set(0, HILL_TOP_Y - 0.01, 0);
  plazaDisc.receiveShadow = true;
  group.add(plazaDisc);

  const innerLawnMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8ac452'),
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  const innerRingLawn = new THREE.Mesh(new THREE.RingGeometry(5.8, 10.1, 40), innerLawnMat);
  innerRingLawn.rotation.x = -Math.PI / 2;
  innerRingLawn.position.set(0, HILL_TOP_Y + 0.115, 0);
  innerRingLawn.receiveShadow = true;
  group.add(innerRingLawn);

  const innerApron = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.0, 0.16, 8), stoneCurbMat);
  innerApron.position.set(0, HILL_TOP_Y + 0.06, 0);
  innerApron.rotation.y = Math.PI / 8;
  innerApron.receiveShadow = true;
  innerApron.castShadow = true;
  group.add(innerApron);

  const wallSegments = 16;
  const wallRadius = 13.4;
  for (let i = 0; i < wallSegments; i++) {
    if (i % 4 === 0) continue;
    const a0 = (i / wallSegments) * Math.PI * 2 - Math.PI / wallSegments;
    const a1 = ((i + 1) / wallSegments) * Math.PI * 2 - Math.PI / wallSegments;
    const aMid = (a0 + a1) * 0.5;
    const segLen = wallRadius * (a1 - a0) * 0.88;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.42, 0.28), stoneCurbMat);
    wall.position.set(Math.cos(aMid) * wallRadius, HILL_TOP_Y + 0.18, Math.sin(aMid) * wallRadius);
    wall.rotation.y = -aMid + Math.PI / 2;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  // Park cream footpaths (Madison Dr & Jefferson Dr flanking the real Mall lawn!)
  const ribbons = [
    { pts: [[0, 12.2], [0, 32.5]], hw: 1.9 },
    { pts: [[0, -12.2], [0, -34.5]], hw: 1.75 },
    { pts: [[-12.2, 0], [-21, 0]], hw: 2.0 },
    { pts: [[12.2, 0], [24, 0]], hw: 1.9 },
    // Madison Dr NW & Jefferson Dr SW framing the Mall lawn & Smithsonian Museums!
    { pts: [[22, 0], [28, -9.8], [142, -9.8]], hw: 1.6 },
    { pts: [[22, 0], [28, 9.8], [142, 9.8]], hw: 1.6 },
    // Cross-mall footpaths
    { pts: [[46, -24], [46, 24]], hw: 1.1 },
    { pts: [[72, -24], [72, 24]], hw: 1.1 },
    { pts: [[96, -24], [96, 24]], hw: 1.1 },
    { pts: [[118, -24], [118, 24]], hw: 1.1 },
    // Reflecting Pool promenades
    { pts: [[-31, -7.2], [-102, -7.2]], hw: 1.85 },
    { pts: [[-31, 7.2], [-102, 7.2]], hw: 1.85 },
    // Diagonal Monument Hill paths
    { pts: [[9.2, -9.2], [22, -22]], hw: 1.15 },
    { pts: [[-9.2, -9.2], [-22, -22]], hw: 1.15 },
    { pts: [[9.2, 9.2], [22, 22]], hw: 1.15 },
    { pts: [[-9.2, 9.2], [-22, 22], [-26, 30]], hw: 1.15 },
    // Lafayette Square cross paths
    { pts: [[-16, -106], [16, -106]], hw: 1.0 },
    { pts: [[0, -98], [0, -114]], hw: 1.1 },
  ];

  const lakeWalkPts = [];
  for (let x = -58; x <= 38; x += 4) {
    lakeWalkPts.push([x, getTidalShoreZ(x) - 3.6]);
  }
  ribbons.push({ pts: lakeWalkPts, hw: 1.5 });
  ribbons.push({
    pts: [[-52, 7.2], [-52, 24], [-58, getTidalShoreZ(-58) - 3.6]],
    hw: 1.2,
  });

  for (const r of ribbons) {
    const geo = createDrapedRibbon(r.pts, r.hw, 0.085, 2);
    const mesh = new THREE.Mesh(geo, pathMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Granite coping curbs framing Lincoln Reflecting Pool
  const curbH = 0.42;
  const curbW = 0.72;
  const poolLen = 61.8;
  const poolHalfW = 4.95;

  const northCurb = new THREE.Mesh(new THREE.BoxGeometry(poolLen, curbH, curbW), stoneCurbMat);
  northCurb.position.set(-65.5, 0.05, -poolHalfW);
  northCurb.castShadow = true;
  northCurb.receiveShadow = true;
  group.add(northCurb);

  const southCurb = northCurb.clone();
  southCurb.position.z = poolHalfW;
  group.add(southCurb);

  const westCurb = new THREE.Mesh(
    new THREE.BoxGeometry(curbW, curbH, poolHalfW * 2 + curbW),
    stoneCurbMat
  );
  westCurb.position.set(-96.4, 0.05, 0);
  westCurb.castShadow = true;
  westCurb.receiveShadow = true;
  group.add(westCurb);

  const eastCurb = westCurb.clone();
  eastCurb.position.x = -34.6;
  group.add(eastCurb);

  // Capitol Reflecting Pool curbs (x: 143..156, z: -7.0..7.0)
  const capN = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.36, 0.6), stoneCurbMat);
  capN.position.set(149.5, 0.05, -7.25);
  capN.castShadow = true;
  capN.receiveShadow = true;
  group.add(capN);
  const capS = capN.clone();
  capS.position.z = 7.25;
  group.add(capS);
  const capW = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.36, 15.1), stoneCurbMat);
  capW.position.set(142.7, 0.05, 0);
  capW.castShadow = true;
  capW.receiveShadow = true;
  group.add(capW);
  const capE = capW.clone();
  capE.position.x = 156.3;
  group.add(capE);

  // WWII Memorial circular plaza surround
  const wwiiPlaza = new THREE.Mesh(new THREE.RingGeometry(5.5, 10.6, 36), pathMat);
  wwiiPlaza.rotation.x = -Math.PI / 2;
  wwiiPlaza.position.set(-25, 0.09, 0);
  wwiiPlaza.receiveShadow = true;
  group.add(wwiiPlaza);

  const wwiiRim = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.34, 6, 36), stoneCurbMat);
  wwiiRim.rotation.x = Math.PI / 2;
  wwiiRim.position.set(-25, 0.04, 0);
  wwiiRim.scale.set(1.02, 0.8, 1);
  wwiiRim.castShadow = true;
  wwiiRim.receiveShadow = true;
  group.add(wwiiRim);

  // Organic shore pebbles tucked along Tidal Basin
  const pebbleGeo = new THREE.DodecahedronGeometry(0.45, 0);
  for (let x = -48; x <= 30; x += 7.4) {
    if (Math.abs(x) < 4) continue;
    const sz = getTidalShoreZ(x) - 1.25;
    const pebble = new THREE.Mesh(pebbleGeo, stoneCurbMat);
    pebble.position.set(x, getGroundHeight(x, sz) + 0.02, sz);
    pebble.scale.set(1.4, 0.45, 1.0);
    pebble.rotation.y = x * 0.7;
    pebble.receiveShadow = true;
    group.add(pebble);
  }

  // Zig-zag lakeside wooden footbridge to Jefferson Island
  const bridgeWoodMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cf885e'),
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
    }),
    { pattern: 'pavement', coverage: 0.88, threshold: 0.45 }
  );
  const bridgePiersMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6b5244'),
    roughness: 0.9,
    flatShading: true,
  });

  const bridgePts = [
    [-2, getTidalShoreZ(-2) - 1.5],
    [1, 46.5],
    [6.5, 49.0],
    [9.5, 55.5],
    [13.0, 59.5],
  ];

  for (let i = 0; i < bridgePts.length - 1; i++) {
    const [x0, z0] = bridgePts[i];
    const [x1, z1] = bridgePts[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len + 0.35, 0.22, 1.35), bridgeWoodMat);
    deck.position.set((x0 + x1) * 0.5, 0.28, (z0 + z1) * 0.5);
    deck.rotation.y = -ang;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    for (const side of [-0.6, 0.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.22, 0.08), bridgePiersMat);
      rail.position.set(
        (x0 + x1) * 0.5 - Math.sin(ang) * side,
        0.52,
        (z0 + z1) * 0.5 + Math.cos(ang) * side
      );
      rail.rotation.y = -ang;
      rail.castShadow = true;
      group.add(rail);
    }

    const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.4, 6), bridgePiersMat);
    pier.position.set(x1, -0.35, z1);
    group.add(pier);
  }

  scene.add(group);

  return {
    group,
    updateSeason(seasonState) {
      updateTerrainColors(seasonState);
      pathMat.color.copy(seasonState.pathColor);
      sidewalkMat.color.copy(seasonState.pathColor).multiplyScalar(0.95);
      innerLawnMat.color.copy(seasonState.grassLight);
      circleLawnMat.color.copy(seasonState.grassLight);

      const dusk = seasonState.weights[2];
      roadMat.color.copy(seasonState.roadColor).lerp(new THREE.Color('#3b4252'), dusk * 0.55);
      stoneCurbMat.color.copy(seasonState.curbColor).lerp(new THREE.Color('#7f8899'), dusk * 0.62);
      bridgeWoodMat.color.copy(seasonState.bridgeWood).lerp(new THREE.Color('#8e6456'), dusk * 0.45);
    },
  };
}
