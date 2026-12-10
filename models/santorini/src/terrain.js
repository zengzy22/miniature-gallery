import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';

let activeDEM = null;
let activeBounds = { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };
export const SEA_WATER_Y = 2.0;

export function setDEMData(dem, bounds) {
  activeDEM = dem || null;
  if (bounds) activeBounds = bounds;
}

/**
 * Bilinear interpolation of real 1:1 Santorini Oia 30m DEM elevation (1 unit = 6 real meters),
 * plus Agios Nikolaos sea-stack islet relief off Ammoudi Bay.
 */
export function getGroundHeight(x, z) {
  // Agios Nikolaos Islet (圣尼古拉海蚀小岛) off Ammoudi Bay at (-90.7, 65.1)
  const dIslet = Math.hypot(x - -90.7, z - 65.1);
  if (dIslet < 11.5) {
    const isletH = Math.max(0, 1 - Math.pow(dIslet / 10.5, 2)) * 2.8;
    if (!activeDEM || !activeDEM.grid) return SEA_WATER_Y + isletH;
  }

  if (!activeDEM || !activeDEM.grid || !activeDEM.cols) return SEA_WATER_Y + 0.15;
  const { cols, rows, grid, verticalScale = 1.26 } = activeDEM;
  const { minX, maxX, minZ, maxZ } = activeBounds;
  const u = THREE.MathUtils.clamp((x - minX) / Math.max(1e-5, maxX - minX), 0, 1);
  const v = THREE.MathUtils.clamp((z - minZ) / Math.max(1e-5, maxZ - minZ), 0, 1);
  const fx = u * (cols - 1);
  const fz = v * (rows - 1);
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(cols - 1, x0 + 1), z1 = Math.min(rows - 1, z0 + 1);
  const tx = fx - x0, tz = fz - z0;
  const h00 = grid[z0 * cols + x0];
  const h10 = grid[z0 * cols + x1];
  const h01 = grid[z1 * cols + x0];
  const h11 = grid[z1 * cols + x1];
  const elevM = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;

  if (dIslet < 10.5 && elevM < 8) {
    const isletH = Math.max(0, 1 - Math.pow(dIslet / 10.2, 1.8)) * 2.65;
    return SEA_WATER_Y + isletH;
  }

  const relM = Math.max(0, elevM);
  return SEA_WATER_Y + 0.14 + (relM / 6.0) * verticalScale;
}

export function getGroundSlope(x, z) {
  const eps = 2.0;
  const hx = (getGroundHeight(x + eps, z) - getGroundHeight(x - eps, z)) / (2 * eps);
  const hz = (getGroundHeight(x, z + eps) - getGroundHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
}

// =========================================================================
// ORGANIC PARCEL-BOUNDED GREEN PLOTS + CONNECTING DIRT TRAILS (Inland & Coastal)
// =========================================================================

// Narrow earthen trails bordering green parcels and hugging the southern/western coastline,
// all tying cleanly into existing OSM GIS roads and footpaths.
export const EXTRA_DIRT_PATH_SPECS = [
  // Coastal headland & caldera shoreline narrow dirt footpaths
  {
    name: 'headland_east',
    halfWidth: 0.56,
    coastal: true,
    pts: [[-96, 22], [-96, 30], [-93, 39], [-89, 47], [-95, 53], [-102, 55]],
  },
  {
    name: 'castle_link',
    halfWidth: 0.54,
    coastal: true,
    pts: [[-84, 24], [-90, 27], [-96, 30]],
  },
  {
    name: 'south_coast',
    halfWidth: 0.43,
    coastal: true,
    pts: [
      [-89, 47], [-83, 44], [-78, 38], [-74, 32], [-68, 29],
      [-60, 26.5], [-49, 27], [-38, 24.5], [-27, 21], [-16, 14.8],
      [-5, 13.5], [8, 15.8], [19, 15.4], [28, 13.2], [33, 12.6],
    ],
  },
  {
    name: 'east_coast',
    halfWidth: 0.46,
    coastal: true,
    pts: [
      [33, 12.6], [43, 12.8], [54, 15.0], [66, 16.5], [79, 16.2],
      [94, 14.4], [109, 15.4], [122, 19.5], [133, 29.0], [142, 41.0], [156, 46.0],
    ],
  },
  {
    name: 'east_spur',
    halfWidth: 0.54,
    coastal: true,
    pts: [[79, 16.2], [78, 8.0], [77, -1.0], [76, -10.0]],
  },
  {
    name: 'west_bluff',
    halfWidth: 0.58,
    coastal: true,
    pts: [[-134, -18], [-134, -36], [-137, -56], [-142, -76], [-146, -92], [-138, -108], [-126, -120], [-114, -124]],
  },
  // Parcel-edge connecting dirt tracks across the northern & eastern terraced hills
  {
    name: 'ne_parcel_mid',
    halfWidth: 0.62,
    coastal: false,
    pts: [[8, -106], [28, -103], [52, -96], [68, -82], [78, -68]],
  },
  {
    name: 'ne_parcel_north',
    halfWidth: 0.60,
    coastal: false,
    pts: [[52, -96], [58, -118], [72, -138], [98, -148]],
  },
  {
    name: 'east_parcel_loop',
    halfWidth: 0.60,
    coastal: false,
    pts: [[78, -68], [98, -64], [122, -56], [136, -42], [138, -26]],
  },
  {
    name: 'nc_cross',
    halfWidth: 0.58,
    coastal: false,
    pts: [[-52, -76], [-35, -73], [-18, -74], [-7, -75]],
  },
  {
    name: 'ne_lower_loop',
    halfWidth: 0.58,
    coastal: false,
    pts: [[26, -54], [46, -52], [66, -46], [76, -34]],
  },
  {
    name: 'nc_east_cross',
    halfWidth: 0.56,
    coastal: false,
    pts: [[-6, -82], [7, -81], [21, -78]],
  },
  {
    name: 'ne_far_east_track',
    halfWidth: 0.58,
    coastal: false,
    pts: [[98, -148], [124, -138], [140, -114], [142, -88], [138, -60]],
  },
  {
    name: 'nw_bluff_ext',
    halfWidth: 0.56,
    coastal: true,
    pts: [[-138, -108], [-148, -128], [-146, -152], [-132, -166]],
  },
];

// Expanded organic, clearly road-bounded olive/meadow parcels matching rich lush hillside coverage
// while keeping crisp natural parcel boundaries, dirt paths, white village courtyards & exposed caldera cliffs.
const RAW_GROVE_PARCELS = [
  // 1. West bluff coastal grove (extends cleanly from northwest bluff down toward Ammoudi approach)
  { tone: 0.35, ring: [[-147, -94], [-141, -68], [-136, -36], [-132, -16], [-124, -20], [-124, -46], [-122, -74], [-129, -102], [-138, -112]] },
  // 1b. Ammoudi upper coastal slope grove (above harbour road)
  { tone: 0.48, ring: [[-134, -15], [-124, -14], [-116, -2], [-123, 6], [-133, 3]] },
  // 2. Northwest upper grove (hugs bordering roads tightly)
  { tone: 0.62, ring: [[-130, -128], [-96, -128], [-92, -104], [-94, -84], [-122, -84], [-131, -104]] },
  // 3. Northwest mid-slope grove
  { tone: 0.25, ring: [[-124, -81], [-94, -81], [-90, -58], [-94, -46], [-120, -48], [-125, -66]] },
  // 3b. West village-edge garden terrace (buildings & roads carved cleanly out)
  { tone: 0.54, ring: [[-120, -45], [-92, -45], [-88, -26], [-108, -24], [-122, -34]] },
  // 4. North-center west ridge (frames OSM GIS parks & extends up to bordering roads)
  { tone: 0.72, ring: [[-92, -138], [-56, -135], [-52, -104], [-74, -99], [-93, -114]] },
  // 5. North-center mid-west terraced pocket
  { tone: 0.44, ring: [[-91, -82], [-60, -79], [-54, -48], [-74, -40], [-92, -58]] },
  // 6. North-center upper valley parcel (north of nc_cross, up to main spine road)
  { tone: 0.56, ring: [[-54, -126], [-8, -124], [-6, -77], [-34, -74], [-53, -78]] },
  // 7. North-center lower orchard (south of nc_cross, right down to village edge)
  { tone: 0.28, ring: [[-50, -73], [-8, -73], [-6, -42], [-30, -38], [-49, -46]] },
  // 7b. Central-north spine upper parcel (east of main road, north of nc_east_cross)
  { tone: 0.64, ring: [[-3, -126], [14, -124], [18, -81], [-4, -84]] },
  // 7c. Central-north spine lower parcel (south of nc_east_cross, down to village edge)
  { tone: 0.36, ring: [[-3, -80], [21, -76], [23, -46], [6, -42], [-4, -48]] },
  // 8. North-east upper-west parcel (east of central spine, north of ne_parcel_mid)
  { tone: 0.66, ring: [[8, -154], [55, -148], [58, -116], [52, -97], [26, -102], [7, -109]] },
  // 9. North-east mid parcel (between road loop, ne_parcel_mid, spur & ne_lower_loop)
  { tone: 0.38, ring: [[21, -100], [52, -94], [75, -75], [76, -47], [46, -51], [22, -55]] },
  // 9b. North-east lower orchard (south of ne_lower_loop, right down to village edge)
  { tone: 0.52, ring: [[24, -52], [46, -49], [74, -36], [74, -24], [38, -26], [22, -36]] },
  // 10. East-north terrace parcel (east of spur, north of east_parcel_loop)
  { tone: 0.74, ring: [[80, -108], [138, -100], [140, -60], [122, -56], [96, -64], [79, -70]] },
  // 10b. East lower olive plot (south of east_parcel_loop, north of Finikia)
  { tone: 0.40, ring: [[80, -66], [98, -61], [122, -54], [136, -40], [136, -24], [94, -26], [79, -36]] },
  // 11. Far north-east olive grove (bounded tightly by ne_parcel_north & ne_far_east_track)
  { tone: 0.48, ring: [[57, -160], [98, -147], [122, -136], [137, -114], [96, -104], [56, -118]] },
  // 12. Far north-west ridge (bounded by nw_bluff_ext & northern roads)
  { tone: 0.32, ring: [[-144, -164], [-80, -164], [-78, -134], [-126, -128], [-145, -144]] },
  // 13. East Finikia upper hill parcel
  { tone: 0.58, ring: [[143, -112], [212, -106], [214, -40], [143, -44]] },
  // 14b-14e. Far northern background hillside parcels (lush green horizon divided by paths!)
  { tone: 0.50, ring: [[-82, -242], [-4, -238], [-6, -142], [-78, -144]] },
  { tone: 0.36, ring: [[4, -244], [94, -238], [92, -154], [8, -154]] },
  { tone: 0.64, ring: [[98, -240], [206, -232], [204, -140], [136, -142], [98, -154]] },
  { tone: 0.44, ring: [[-176, -238], [-88, -234], [-90, -166], [-152, -166]] },
  // 15. Coastal headland west pocket (enclosed by Agios Nikolaos footpath & headland_east trail!)
  { tone: 0.30, ring: [[-112, 26], [-96, 28], [-93, 41], [-100, 49], [-112, 43]] },
  // 15b. Coastal headland east slope (tucked neatly between headland_east, castle_link & south_coast!)
  { tone: 0.50, ring: [[-94, 28], [-82, 26], [-76, 35], [-83, 43], [-89, 46], [-93, 38]] },
  // 15c. Mid-caldera sheltered cliff-bench scrub terrace (above south_coast, keeping lower cliff rock exposed)
  { tone: 0.42, ring: [[-64, 17], [-40, 17], [-42, 24], [-62, 25]] },
  // 15d. Central caldera terrace pocket (above south_coast)
  { tone: 0.56, ring: [[-26, 11], [-4, 10], [-6, 15], [-25, 19]] },
  // 16. Armeni cove coastal bench pocket (expanded cleanly along coastal path)
  { tone: 0.52, ring: [[14, 7], [44, 6.5], [46, 12.6], [16, 14.2]] },
  // 17. Eastern coastal terrace pocket (west of east_spur, hugging east_coast)
  { tone: 0.46, ring: [[50, 6.5], [76, 6.5], [77, 15.6], [52, 14.2]] },
  // 18. Far-east coastal terrace pocket (east of east_spur)
  { tone: 0.60, ring: [[82, 6.5], [122, 8.5], [120, 16.2], [82, 14.6]] },
  // 19. Southeast headland gentle coastal slope
  { tone: 0.38, ring: [[124, 18], [156, 26], [154, 44], [136, 40], [124, 26]] },
];

let compiledParcels = [];
let compiledExtraPaths = null;

function sampleSmoothCenterline(pts, stepDist = 1.6) {
  if (!pts || pts.length < 2) return pts || [];
  const vecs = pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.45);
  const totalLen = Math.max(2, curve.getLength());
  const segs = Math.max(4, Math.ceil(totalLen / stepDist));
  const out = [];
  for (let i = 0; i <= segs; i++) {
    const p = curve.getPoint(i / segs);
    out.push([p.x, p.z]);
  }
  return out;
}

function polylineToRibbonPolygon(pts, halfWidth) {
  const dense = sampleSmoothCenterline(pts, 1.5);
  if (dense.length < 2) return null;
  const left = [];
  const right = [];
  for (let i = 0; i < dense.length; i++) {
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    // Slight organic width breathing along dirt paths so they never look mechanically extruded
    const wVar = halfWidth * (0.90 + 0.18 * Math.sin(i * 0.72));
    left.push([dense[i][0] + nx * wVar, dense[i][1] + nz * wVar]);
    right.push([dense[i][0] - nx * wVar, dense[i][1] - nz * wVar]);
  }
  const outer = [...left, ...right.reverse(), left[0]];
  return { outer, holes: [] };
}

export function getExtraDirtPathPolygons() {
  if (!compiledExtraPaths) {
    compiledExtraPaths = EXTRA_DIRT_PATH_SPECS
      .map((spec) => polylineToRibbonPolygon(spec.pts, spec.halfWidth))
      .filter(Boolean);
  }
  return compiledExtraPaths;
}

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

function distToSegmentSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = THREE.MathUtils.clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
  const cx = ax + dx * t, cz = az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function compileParcels(gisParks = []) {
  const list = [];
  const addRing = (rawRing, tone) => {
    if (!rawRing || rawRing.length < 3) return;
    const smoothed = smoothCurvedRing(rawRing, null, 3);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of smoothed) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    list.push({ ring: smoothed, minX, maxX, minZ, maxZ, tone });
  };
  for (const p of RAW_GROVE_PARCELS) addRing(p.ring, p.tone);
  for (let i = 0; i < (gisParks || []).length; i++) {
    addRing(gisParks[i].outer, 0.35 + ((i * 37) % 100) / 220);
  }
  compiledParcels = list;
}

// Signed distance to nearest parcel boundary: positive inside, negative outside.
function evaluateParcelField(x, z) {
  if (compiledParcels.length === 0) compileParcels([]);
  // Subtle organic boundary wiggle (~1.1u) so curved plot rims read naturally without blurring
  const wx = x + 0.85 * Math.sin(z * 0.24 + x * 0.07) + 0.38 * Math.cos(z * 0.52 - x * 0.19);
  const wz = z + 0.85 * Math.cos(x * 0.22 - z * 0.08) + 0.38 * Math.sin(x * 0.49 + z * 0.17);
  let bestSigned = -999;
  let bestTone = 0.5;
  for (let i = 0; i < compiledParcels.length; i++) {
    const p = compiledParcels[i];
    if (wx < p.minX - 6 || wx > p.maxX + 6 || wz < p.minZ - 6 || wz > p.maxZ + 6) continue;
    const ring = p.ring;
    let minD2 = Infinity;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % ring.length];
      const d2 = distToSegmentSq(wx, wz, a[0], a[1], b[0], b[1]);
      if (d2 < minD2) minD2 = d2;
    }
    const inside = pointInRing(wx, wz, ring);
    const signed = inside ? Math.sqrt(minD2) : -Math.sqrt(minD2);
    if (signed > bestSigned) {
      bestSigned = signed;
      bestTone = p.tone;
    }
  }
  return { signed: bestSigned, tone: bestTone };
}

export function getGroveCover(x, z) {
  const { signed } = evaluateParcelField(x, z);
  // Crisp organic parcel edge (~2.1u transition) rather than a wide diffused blotch
  return THREE.MathUtils.smoothstep(signed, -0.75, 1.35);
}

export function smoothCurvedRing(ring, bounds, passes = 2) {
  if (!ring || ring.length < 4) return ring;
  let pts = ring.slice();
  const closed =
    pts.length > 2 &&
    Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05;
  if (closed) pts.pop();
  if (pts.length < 3) return ring;

  const nearEdge = (p) =>
    bounds &&
    (Math.abs(p[0] - bounds.minX) < 0.75 ||
      Math.abs(p[0] - bounds.maxX) < 0.75 ||
      Math.abs(p[1] - bounds.minZ) < 0.75 ||
      Math.abs(p[1] - bounds.maxZ) < 0.75);

  for (let pass = 0; pass < passes; pass++) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const d1 = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
      const d2 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
      if (d1 < 0.25 || d2 < 0.25 || nearEdge(curr)) {
        out.push(curr);
        continue;
      }
      const ux = (curr[0] - prev[0]) / d1, uz = (curr[1] - prev[1]) / d1;
      const vx = (next[0] - curr[0]) / d2, vz = (next[1] - curr[1]) / d2;
      const cosA = ux * vx + uz * vz;
      if (cosA <= -0.15 || cosA >= 0.996) {
        out.push(curr);
        continue;
      }
      const f1 = Math.min(0.24, 1.05 / d1);
      const f2 = Math.min(0.24, 1.05 / d2);
      out.push([curr[0] - (curr[0] - prev[0]) * f1, curr[1] - (curr[1] - prev[1]) * f1]);
      out.push([curr[0] + (next[0] - curr[0]) * f2, curr[1] + (next[1] - curr[1]) * f2]);
    }
    pts = out;
  }
  if (closed) pts.push(pts[0]);
  return pts;
}

export function gisPolyToShape(outer, holes = [], bounds = null, smoothPasses = 0) {
  if (!outer || outer.length < 3) return null;
  const ring = smoothPasses > 0 ? smoothCurvedRing(outer, bounds, smoothPasses) : outer;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) shape.lineTo(ring[i][0], -ring[i][1]);
  shape.closePath();

  for (const h of holes || []) {
    if (!h || h.length < 3) continue;
    const hr = smoothPasses > 0 ? smoothCurvedRing(h, bounds, smoothPasses) : h;
    const path = new THREE.Path();
    path.moveTo(hr[0][0], -hr[0][1]);
    for (let i = 1; i < hr.length; i++) path.lineTo(hr[i][0], -hr[i][1]);
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function subdivideAndDrape(rawGeo, yOffset, surfaceHeight, maxEdge = 2.1) {
  const srcPos = rawGeo.attributes.position;
  let tris = [];
  for (let i = 0; i < srcPos.count; i += 3) {
    tris.push([
      [srcPos.getX(i), srcPos.getZ(i)],
      [srcPos.getX(i + 1), srcPos.getZ(i + 1)],
      [srcPos.getX(i + 2), srcPos.getZ(i + 2)],
    ]);
  }
  // Subdivide long triangles before sampling the rendered ground on steep banks.
  for (let pass = 0; pass < 3; pass++) {
    const next = [];
    for (const [a, b, c] of tris) {
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
      if (Math.max(ab, bc, ca) > maxEdge) {
        const mAB = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
        const mBC = [(b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5];
        const mCA = [(c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5];
        next.push([a, mAB, mCA], [mAB, b, mBC], [mCA, mBC, c], [mAB, mBC, mCA]);
      } else {
        next.push([a, b, c]);
      }
    }
    tris = next;
  }
  const outArr = new Float32Array(tris.length * 9);
  let idx = 0;
  for (const [a, b, c] of tris) {
    for (const p of [a, b, c]) {
      outArr[idx++] = p[0];
      outArr[idx++] = surfaceHeight(p[0], p[1]) + yOffset;
      outArr[idx++] = p[1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outArr, 3));
  g.computeVertexNormals();
  return g;
}

function drapePolygonList(list, yOffset, bounds, surfaceHeight, smoothPasses = 1, maxEdge = 2.1) {
  const bucket = [];
  for (const p of list || []) {
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const draped = subdivideAndDrape(g, yOffset, surfaceHeight, maxEdge);
      g.dispose();
      bucket.push(draped);
    } catch {
      // skip
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

/**
 * 1024x1024 Sub-Texel Accurate Shoreline Distance & Crisp Parcel Mask Texture:
 *   R channel = EXACT distance into Aegean Sea from the actual visible terrain-water intersection (0..32u)
 *   G channel = EXACT distance onto Santorini land from the actual visible waterline (0..24u)
 *   B channel = Crisp organic green parcel cover (cleanly bounded by roads/paths/buildings)
 *   A channel = Per-parcel subtle tone variation
 */
function createShoreDistanceTexture(spatialMask, bnds, surfaceHeight, piers = []) {
  const N = 1024;
  const wSpan = bnds.maxX - bnds.minX;
  const dSpan = bnds.maxZ - bnds.minZ;
  const cellW = wSpan / N;
  const cellD = dSpan / N;
  const diag = Math.hypot(cellW, cellD);

  const heightGrid = new Float32Array(N * N);
  const isWaterGrid = new Uint8Array(N * N);
  const waterDist = new Float32Array(N * N);
  const landDist = new Float32Array(N * N);

  // Include Ammoudi & Armeni stone quays/piers as solid shore edges for crisp harbour contact shadows
  const isOnPier = (wx, wz) => {
    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      if (Math.abs(wx - p.cx) > 12 || Math.abs(wz - p.cz) > 12) continue;
      if (p.outer && p.outer.length >= 3 && pointInRing(wx, wz, p.outer)) return true;
    }
    // Ammoudi main quay box near (-125.4, 11.4)
    if (wx >= -133.5 && wx <= -118.5 && wz >= 9.2 && wz <= 13.6) return true;
    return false;
  };

  for (let iz = 0; iz < N; iz++) {
    const wz = bnds.minZ + ((iz + 0.5) / N) * dSpan;
    for (let ix = 0; ix < N; ix++) {
      const wx = bnds.minX + ((ix + 0.5) / N) * wSpan;
      const idx = iz * N + ix;
      let h = surfaceHeight(wx, wz);
      if (h < SEA_WATER_Y && isOnPier(wx, wz)) {
        h = SEA_WATER_Y + 0.35;
      }
      heightGrid[idx] = h;
      const isWater = h < SEA_WATER_Y ? 1 : 0;
      isWaterGrid[idx] = isWater;
      waterDist[idx] = isWater ? 9999 : 0;
      landDist[idx] = isWater ? 0 : 9999;
    }
  }

  // Sub-texel boundary initialization from the exact interpolated y == SEA_WATER_Y contour
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const idx = iz * N + ix;
      const h = heightGrid[idx];
      const w = isWaterGrid[idx];
      const checkNeighbor = (nx, nz, step) => {
        if (nx < 0 || nx >= N || nz < 0 || nz >= N) return;
        const nIdx = nz * N + nx;
        if (isWaterGrid[nIdx] === w) return;
        const hn = heightGrid[nIdx];
        const denom = Math.abs(hn - h);
        const frac = denom > 1e-4 ? THREE.MathUtils.clamp(Math.abs(SEA_WATER_Y - h) / denom, 0.02, 1.0) : 0.5;
        const d = frac * step;
        if (w) {
          if (d < waterDist[idx]) waterDist[idx] = d;
        } else {
          if (d < landDist[idx]) landDist[idx] = d;
        }
      };
      checkNeighbor(ix - 1, iz, cellW);
      checkNeighbor(ix + 1, iz, cellW);
      checkNeighbor(ix, iz - 1, cellD);
      checkNeighbor(ix, iz + 1, cellD);
    }
  }

  const runChamfer = (arr) => {
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x > 0) v = Math.min(v, arr[i - 1] + cellW);
        if (z > 0) v = Math.min(v, arr[i - N] + cellD);
        if (x > 0 && z > 0) v = Math.min(v, arr[i - N - 1] + diag);
        if (x < N - 1 && z > 0) v = Math.min(v, arr[i - N + 1] + diag);
        arr[i] = v;
      }
    }
    for (let z = N - 1; z >= 0; z--) {
      for (let x = N - 1; x >= 0; x--) {
        const i = z * N + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x < N - 1) v = Math.min(v, arr[i + 1] + cellW);
        if (z < N - 1) v = Math.min(v, arr[i + N] + cellD);
        if (x < N - 1 && z < N - 1) v = Math.min(v, arr[i + N + 1] + diag);
        if (x > 0 && z < N - 1) v = Math.min(v, arr[i + N - 1] + diag);
        arr[i] = v;
      }
    }
  };
  runChamfer(waterDist);
  runChamfer(landDist);

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const ix = i % N;
    const iz = (i - ix) / N;
    const wx = bnds.minX + (ix + 0.5) * cellW;
    const wz = bnds.minZ + (iz + 0.5) * cellD;

    rgba[i * 4] = Math.min(255, Math.round((Math.min(32, waterDist[i]) / 32) * 255));
    rgba[i * 4 + 1] = Math.min(255, Math.round((Math.min(24, landDist[i]) / 24) * 255));

    if (!isWaterGrid[i]) {
      const f = spatialMask.getFlags(wx, wz);
      // Roads(2), sidewalks/dirt paths(4), and buildings(1) carve crisp breaks between green parcels
      if ((f & (1 | 2 | 4)) !== 0) {
        rgba[i * 4 + 2] = 0;
        rgba[i * 4 + 3] = 128;
      } else {
        const pf = evaluateParcelField(wx, wz);
        const cov = THREE.MathUtils.smoothstep(pf.signed, -0.75, 1.35);
        rgba[i * 4 + 2] = Math.round(cov * 255);
        rgba[i * 4 + 3] = Math.round(THREE.MathUtils.clamp(pf.tone, 0, 1) * 255);
      }
    } else {
      rgba[i * 4 + 2] = 0;
      rgba[i * 4 + 3] = 128;
    }
  }

  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildWaterGeometry(bounds) {
  // Full sea-level plane beneath the entire diorama bounds: guarantees ZERO gaps along
  // Ammoudi Bay, Agios Nikolaos islet, or any cove, and 100% geometric alignment with surfaceHeight == SEA_WATER_Y.
  const mapW = bounds.maxX - bounds.minX;
  const mapD = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;
  const g = new THREE.PlaneGeometry(mapW, mapD, 64, 48);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, SEA_WATER_Y, cz);
  return g;
}

function applyEarthenRoadShader(material, cacheKey) {
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoadWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoadWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRoadWPos;
         float _rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _rn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_rh(i), _rh(i + vec2(1.0, 0.0)), f.x),
                      mix(_rh(i + vec2(0.0, 1.0)), _rh(i + vec2(1.0, 1.0)), f.x), f.y);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 rxz = vRoadWPos.xz;
           float macro = _rn(rxz * 0.14) * 0.65 + _rn(rxz * 0.42) * 0.35;
           float grain = (_rh(floor(rxz * 2.3)) - 0.5) * 0.09;
           float modVal = mix(0.89, 1.07, macro) + grain;
           diffuseColor.rgb *= vec3(modVal * 1.01, modVal * 0.99, modVal * 0.95);
         }`
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

export function buildSpatialMask(gisData, clearZones = []) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);
  compileParcels(gisData.parks || []);

  const bnds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };
  const minX = Math.floor(bnds.minX), maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ), maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1, h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

  const stampPoly = (outer, holes, bit, pad = 0) => {
    if (!outer || outer.length < 3) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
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
          if (hl && hl.length >= 3 && pointInRing(px, pz, hl)) { inHole = true; break; }
        }
        if (!inHole) grid[iz * w + ix] |= bit;
      }
    }
  };

  for (const wt of gisData.waters || []) stampPoly(wt.outer, wt.holes, 8, 0.0);
  for (const b of gisData.buildings || []) stampPoly(b.outer, b.holes, 1, 0.3);
  for (const r of gisData.roads || []) stampPoly(r.outer, r.holes, 2, 0);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, s.holes, 4, 0);
  for (const ep of getExtraDirtPathPolygons()) stampPoly(ep.outer, ep.holes, 4, 0.2);

  for (const cz of clearZones) {
    if (cz.r) {
      const r2 = cz.r * cz.r;
      for (let z = Math.floor(cz.z - cz.r); z <= Math.ceil(cz.z + cz.r); z++) {
        for (let x = Math.floor(cz.x - cz.r); x <= Math.ceil(cz.x + cz.r); x++) {
          if ((x - cz.x) * (x - cz.x) + (z - cz.z) * (z - cz.z) <= r2) {
            const ix = x - minX, iz = z - minZ;
            if (ix >= 0 && ix < w && iz >= 0 && iz < h) grid[iz * w + ix] |= 16;
          }
        }
      }
    }
  }

  return {
    getFlags(x, z) {
      const ix = Math.floor(x) - minX, iz = Math.floor(z) - minZ;
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
  };
}

/**
 * Builds the 3D Santorini Oia Volcanic Caldera Terrain, Draped Earthen Paths/Roads, and Aegean Sea Water.
 */
export function buildSantoriniTerrainAndWater(scene, gisData, spatialMask) {
  setDEMData(gisData.meta?.elevation, gisData.meta?.bounds);
  compileParcels(gisData.parks || []);

  const bnds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'SantoriniCalderaTerrainAndWater';

  // High-resolution 420x336 volcanic Caldera terrain mesh for smooth natural coastline curves in Ammoudi Bay
  const columns = 420, rows = 336;
  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, columns, rows);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  const sampleWaterBit = (sx, sz) => {
    const sf = spatialMask.getFlags(sx, sz);
    const dI = Math.hypot(sx - -90.7, sz - 65.1);
    return (sf & 8) !== 0 && (sf & (2 | 4)) === 0 && dI > 9.6 ? 1 : 0;
  };
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const cBit = sampleWaterBit(vx, vz);
    const h = getGroundHeight(vx, vz);
    // Smooth 9-tap coastline transition so steep Caldera cliffs plunge organically into the Aegean Sea
    // without boxy grid sawtooth steps along Ammoudi Bay or the shoreline!
    const r = 1.65;
    let wSum = cBit * 2.0;
    wSum += sampleWaterBit(vx + r, vz) + sampleWaterBit(vx - r, vz);
    wSum += sampleWaterBit(vx, vz + r) + sampleWaterBit(vx, vz - r);
    wSum += 0.65 * (
      sampleWaterBit(vx + r, vz + r) + sampleWaterBit(vx - r, vz + r) +
      sampleWaterBit(vx + r, vz - r) + sampleWaterBit(vx - r, vz - r)
    );
    const wFrac = wSum / 8.6;
    if (wFrac >= 0.98) {
      pos.setY(i, SEA_WATER_Y - 0.65);
    } else if (wFrac <= 0.02) {
      pos.setY(i, h);
    } else {
      const t = wFrac * wFrac * (3 - 2 * wFrac);
      pos.setY(i, THREE.MathUtils.lerp(h, SEA_WATER_Y - 0.65, t));
    }
  }
  groundGeo.computeVertexNormals();

  function surfaceHeight(x, z) {
    const gx = THREE.MathUtils.clamp((x - bnds.minX) / mapW * columns, 0, columns);
    const gz = THREE.MathUtils.clamp((z - bnds.minZ) / mapD * rows, 0, rows);
    const ix = Math.min(Math.floor(gx), columns - 1);
    const iz = Math.min(Math.floor(gz), rows - 1);
    const tx = gx - ix, tz = gz - iz;
    const a = iz * (columns + 1) + ix;
    const b = a + columns + 1;
    const topRight = pos.getY(a + 1), bottomLeft = pos.getY(b);
    if (tx + tz <= 1) return pos.getY(a) * (1 - tx - tz) + topRight * tx + bottomLeft * tz;
    return pos.getY(b + 1) * (tx + tz - 1) + topRight * (1 - tz) + bottomLeft * (1 - tx);
  }

  // Bake high-res shoreline distance from the ACTUAL visible surfaceHeight == SEA_WATER_Y contour!
  const shoreDistTex = createShoreDistanceTexture(spatialMask, bnds, surfaceHeight, gisData.piers || []);
  const shoreBoundsVec = new THREE.Vector4(bnds.minX, bnds.maxX - bnds.minX, bnds.minZ, bnds.maxZ - bnds.minZ);

  const vCount = groundGeo.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  // Stratified Volcanic Caldera Rock & Parcel-Bounded Mediterranean Earth Shader
  const groundUniforms = {
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
    uNight: { value: 0 },
    uGroveStrength: { value: 1 },
  };
  const baseGroundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    flatShading: false,
  });

  baseGroundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGShoreTex = groundUniforms.uShoreTex;
    shader.uniforms.uGShoreBounds = groundUniforms.uShoreBounds;
    shader.uniforms.uGNight = groundUniforms.uNight;
    shader.uniforms.uGroveStrength = groundUniforms.uGroveStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTerrainPos;\nvarying vec3 vTerrainNorm;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vTerrainNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGShoreTex;
         uniform vec4 uGShoreBounds;
         uniform float uGNight;
         uniform float uGroveStrength;
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNorm;
         float _mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _mn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(_mh(i), _mh(i + vec2(1.0, 0.0)), f.x),
                      mix(_mh(i + vec2(0.0, 1.0)), _mh(i + vec2(1.0, 1.0)), f.x), f.y);
         }
         float _mfbm(vec2 p) {
           float v = 0.0, a = 0.5;
           mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
           for (int i = 0; i < 4; i++) {
             v += a * _mn(p);
             p = rot * p * 2.04 + vec2(13.7, 7.9);
             a *= 0.5;
           }
           return v;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 xz = vTerrainPos.xz;
           float elev = max(0.0, vTerrainPos.y - 2.0);
           float slopeMask = 1.0 - smoothstep(0.67, 0.93, normalize(vTerrainNorm).y);

           // 1. Stratified Volcanic Bedding Layers on steep Caldera cliffs
           float bedWarp = _mfbm(xz * 0.045) * 2.6 + sin(xz.x * 0.024 - xz.y * 0.018) * 1.4;
           float strataY = elev * 1.65 + xz.x * 0.022 + bedWarp;
           float bandA = sin(strataY * 1.45);
           float bandB = cos(strataY * 3.2 + _mn(xz * 0.18) * 2.2);
           float bandC = _mn(vec2(xz.x * 0.08, strataY * 1.9));

           vec3 darkBasalt  = vec3(0.76, 0.70, 0.65);
           vec3 scoriaRed   = vec3(1.12, 0.80, 0.68);
           vec3 ochreTuff   = vec3(1.12, 0.98, 0.80);
           vec3 pumiceAsh   = vec3(1.16, 1.13, 1.04);

           vec3 strataMod = mix(darkBasalt, scoriaRed, smoothstep(-0.45, 0.35, bandA));
           strataMod = mix(strataMod, ochreTuff, smoothstep(0.25, 0.78, bandB) * 0.65);
           strataMod = mix(strataMod, pumiceAsh, smoothstep(0.62, 0.90, bandC) * 0.48);

           // 2. Arid Mediterranean Sun-Baked Earth & Subtle Texture Variation
           vec2 warp1 = vec2(_mfbm(xz * 0.048 + vec2(1.7, 9.2)), _mfbm(xz * 0.048 + vec2(8.3, 2.8))) - 0.5;
           float macroPatch = _mfbm(xz * 0.065 + warp1 * 1.65);
           float midBlotch  = _mfbm(xz * 0.18);
           float patchMask  = smoothstep(0.22, 0.80, macroPatch * 0.62 + midBlotch * 0.38);

           vec3 dryEarthShade = vec3(0.92, 0.91, 0.84);
           vec3 warmLimestone = vec3(1.12, 1.09, 0.97);
           vec3 aridMod = mix(dryEarthShade, warmLimestone, patchMask);

           float terraceLine = smoothstep(0.86, 0.98, sin(elev * 3.8 + _mn(xz * 0.12) * 1.2));
           aridMod = mix(aridMod, vec3(0.86, 0.81, 0.73), terraceLine * (1.0 - slopeMask) * 0.24);

           vec3 surfaceMod = mix(aridMod, strataMod, slopeMask * 0.46);

           // 3. Crisp Organic Parcel Boundaries vs Warm Sunlit Bare Soil
           vec2 suv = vec2((xz.x - uGShoreBounds.x) / uGShoreBounds.y, (xz.y - uGShoreBounds.z) / uGShoreBounds.w);
           vec4 landMask = texture2D(uGShoreTex, clamp(suv, 0.0, 1.0));
           float inlandD = landMask.g * 24.0;

           // Tight organic edge feathering around each parcel so boundaries stay crisp and legible
           float edgeNoise = (_mfbm(xz * 0.25) - 0.5) * 0.22;
           float cover = smoothstep(0.26, 0.66, landMask.b + edgeNoise);
           // Keep sheer vertical caldera cliffs & immediate coastal rock bare while allowing coastal terrace greenery
           cover *= (1.0 - smoothstep(0.46, 0.78, slopeMask)) * uGroveStrength;
           cover *= smoothstep(0.6, 2.2, inlandD);

           // Per-parcel tonal richness (distinct meadow/olive plot greens)
           float pTone = landMask.a;
           vec3 groveDeep = mix(vec3(0.062, 0.118, 0.036), vec3(0.088, 0.148, 0.044), pTone);
           vec3 groveSun  = mix(vec3(0.118, 0.188, 0.056), vec3(0.155, 0.215, 0.068), pTone);
           vec3 grove = mix(groveDeep, groveSun, patchMask);

           // Sunlit warm Mediterranean bare soil (clearly warmer & slightly lighter than darker packed-earth paths!)
           vec3 drySoil = mix(vec3(0.365, 0.258, 0.145), vec3(0.545, 0.412, 0.242), patchMask);
           float bareGround = (1.0 - cover) * (1.0 - 0.36 * slopeMask);
           diffuseColor.rgb = mix(diffuseColor.rgb, drySoil, bareGround * uGroveStrength * 0.94);
           diffuseColor.rgb = mix(diffuseColor.rgb, grove, cover * 0.92);

           // Subtle damp shoreline rock/sand trim right along the actual visible waterline
           float wetShore = 1.0 - smoothstep(0.0, 1.9, inlandD);
           surfaceMod *= mix(vec3(1.0), vec3(0.70, 0.66, 0.62), wetShore * 0.55);

           // 4. Tactile Paper / Film Grain
           float g1 = _mh(floor(xz * 1.9)) - 0.5;
           float g2 = _mh(floor(xz * 4.6) + vec2(37.1, 11.7)) - 0.5;
           float filmGrain = (g1 * 0.55 + g2 * 0.45) * 0.10;
           vec3 grainTint = vec3(1.0 + filmGrain * 1.04, 1.0 + filmGrain, 1.0 + filmGrain * 0.89);

           vec3 finalMod = surfaceMod * grainTint;
           diffuseColor.rgb *= mix(finalMod, vec3(1.0), uGNight * 0.45);
         }`
      );
  };
  baseGroundMat.customProgramCacheKey = () => 'santorini-volcanic-caldera-v3';

  const groundMat = applySnowCoating(baseGroundMat, { pattern: 'roof', coverage: 0.82, threshold: 0.56 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;
  group.add(groundMesh);

  // Draped Warm Earth Roads & Narrow Slightly-Darker Earthen Footpaths (GIS + Parcel-Edge + Coastal Trails)
  const roadMat = applySnowCoating(
    applyEarthenRoadShader(
      new THREE.MeshStandardMaterial({ color: '#8f6e4c', roughness: 0.94, metalness: 0.0, flatShading: false }),
      'santorini-road-earth-v3'
    ),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );
  const pathMat = applySnowCoating(
    applyEarthenRoadShader(
      new THREE.MeshStandardMaterial({ color: '#967450', roughness: 0.95, metalness: 0.0, flatShading: false }),
      'santorini-path-earth-v3'
    ),
    { pattern: 'pavement', coverage: 0.85, threshold: 0.48 }
  );
  const roadGeo = drapePolygonList(gisData.roads, 0.15, bnds, surfaceHeight, 2, 2.0);
  if (roadGeo) {
    const m = new THREE.Mesh(roadGeo, roadMat);
    m.receiveShadow = true;
    group.add(m);
  }
  const allPaths = [...(gisData.sidewalks || []), ...getExtraDirtPathPolygons()];
  const pathGeo = drapePolygonList(allPaths, 0.10, bnds, surfaceHeight, 1, 1.75);
  if (pathGeo) {
    const m = new THREE.Mesh(pathGeo, pathMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // =========================================================================
  // AEGEAN SEA WATER SHADER (Exact Visible-Shore Contact Shadow + Calm Ripples)
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uShore: { value: new THREE.Color('#5c7791') },
    uShallow: { value: new THREE.Color('#4a6581') },
    uDeep: { value: new THREE.Color('#39526e') },
    uFoam: { value: new THREE.Color('#96b0c4') },
    uNight: { value: 0 },
    uShoreTex: { value: shoreDistTex },
    uShoreBounds: { value: shoreBoundsVec },
  };
  const waterGeo = buildWaterGeometry(bnds);
  if (waterGeo) {
    const rawWaterMat = new THREE.MeshStandardMaterial({
      color: '#3d7294',
      roughness: 0.44,
      metalness: 0.02,
      flatShading: false,
    });
    rawWaterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = waterUniforms.uTime;
      shader.uniforms.uShoreCol = waterUniforms.uShore;
      shader.uniforms.uShallow = waterUniforms.uShallow;
      shader.uniforms.uDeep = waterUniforms.uDeep;
      shader.uniforms.uFoam = waterUniforms.uFoam;
      shader.uniforms.uWaterNight = waterUniforms.uNight;
      shader.uniforms.uWShoreTex = waterUniforms.uShoreTex;
      shader.uniforms.uWShoreBounds = waterUniforms.uShoreBounds;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vWaterXZ;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`);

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
           uniform sampler2D uWShoreTex;
           uniform vec4 uWShoreBounds;
           varying vec2 vWaterXZ;
           float _wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
           float _wn(vec2 p) {
             vec2 i = floor(p), f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             return mix(mix(_wh(i), _wh(i + vec2(1.0, 0.0)), f.x),
                        mix(_wh(i + vec2(0.0, 1.0)), _wh(i + vec2(1.0, 1.0)), f.x), f.y);
           }
           float _wfbm(vec2 p) {
             float v = 0.0, a = 0.5;
             mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
             for (int i = 0; i < 3; i++) {
               v += a * _wn(p);
               p = rot * p * 2.03 + vec2(9.1, 5.4);
               a *= 0.5;
             }
             return v;
           }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             vec2 wp = vWaterXZ;
             vec2 wuv = vec2((wp.x - uWShoreBounds.x) / uWShoreBounds.y, (wp.y - uWShoreBounds.z) / uWShoreBounds.w);
             // True distance from the exact visible terrain-water intersection (0..32u)
             float rawShore = texture2D(uWShoreTex, clamp(wuv, 0.0, 1.0)).r * 32.0;

             // 1. Calm Aegean coastal slate-blue -> deep Caldera indigo-blue
             float wobble = sin(wp.x * 0.08 + uWaterTime * 0.82) * 0.45
                          + cos(wp.y * 0.075 - uWaterTime * 0.74) * 0.45
                          + (_wn(wp * 0.10 + vec2(uWaterTime * 0.11, -uWaterTime * 0.08)) - 0.5) * 1.15;
             float animShore = max(0.0, rawShore + wobble);

             float tMid  = smoothstep(0.0, 7.5, animShore);
             float tDeep = smoothstep(5.5, 22.0, animShore);
             vec3 wCol = mix(uShoreCol, uShallow, tMid);
             wCol = mix(wCol, uDeep, tDeep);

             float wash = _wfbm(wp * 0.022 + vec2(uWaterTime * 0.015, -uWaterTime * 0.010));
             wCol *= mix(0.93, 1.06, smoothstep(0.25, 0.78, wash));

             // 2. Intermittent Hand-Sketched Aegean Sea Breeze Ripples (outside the shore contact zone)
             vec2 bUv = vec2(wp.x * 0.94 + wp.y * 0.34, -wp.x * 0.34 + wp.y * 0.94);
             float wWarp = (_wfbm(bUv * 0.055 + vec2(uWaterTime * 0.05, -uWaterTime * 0.03)) - 0.5) * 3.2;

             float envLight = smoothstep(0.27, 0.72,
               _wfbm(wp * 0.021 + vec2(uWaterTime * 0.032, -uWaterTime * 0.018))
               + sin(uWaterTime * 0.45 + wp.x * 0.014 - wp.y * 0.011) * 0.16);
             float envDark = smoothstep(0.24, 0.70,
               _wfbm(wp * 0.026 + vec2(-uWaterTime * 0.024, uWaterTime * 0.022) + vec2(17.3, 4.8))
               + cos(uWaterTime * 0.38 + wp.y * 0.016 + wp.x * 0.009) * 0.16);

             float tooth = 0.65 + 0.55 * _wn(bUv * vec2(0.85, 2.6) + vec2(uWaterTime * 0.12, 0.0));
             float openMask = smoothstep(2.6, 8.2, rawShore);

             vec2 sUv1 = vec2(bUv.x * 0.105 + uWaterTime * 0.065, bUv.y * 0.52 + wWarp);
             float dash1 = smoothstep(0.24, 0.68, _wn(vec2(sUv1.x * 0.85, floor(sUv1.y * 0.75) * 1.9 + sUv1.y * 0.25)));
             float stroke1 = smoothstep(0.68, 0.95, sin(sUv1.y * 3.14159 + _wn(sUv1 * 1.3) * 2.4)) * dash1;

             vec2 sUv2 = vec2(bUv.x * 0.16 - uWaterTime * 0.045, bUv.y * 0.78 - wWarp * 0.7);
             float dash2 = smoothstep(0.28, 0.74, _wn(sUv2 * vec2(0.9, 0.45) + vec2(5.2, 8.7)));
             float stroke2 = smoothstep(0.72, 0.96, cos(sUv2.y * 3.14159 + _wn(sUv2 * 1.5) * 2.0)) * dash2;

             vec2 sUvD = vec2(bUv.x * 0.092 + uWaterTime * 0.042 + 7.4, bUv.y * 0.46 + wWarp * 0.85 + 1.3);
             float dashD = smoothstep(0.24, 0.68, _wn(sUvD * vec2(0.75, 0.55)));
             float strokeDark = smoothstep(0.62, 0.94, sin(sUvD.y * 3.14159 + _wn(sUvD * 1.2) * 2.6)) * dashD;

             float lightAmt = clamp((stroke1 * 0.68 + stroke2 * 0.48) * envLight * tooth, 0.0, 1.0) * openMask;
             float darkAmt  = clamp(strokeDark * envDark * tooth, 0.0, 1.0) * openMask;

             vec3 deepInkCol = uDeep * vec3(0.66, 0.74, 0.84);
             wCol = mix(wCol, deepInkCol, darkAmt * 0.40 * (1.0 - uWaterNight * 0.35));
             wCol = mix(wCol, uFoam, lightAmt * 0.30 * (1.0 - uWaterNight * 0.58));

             // 3. Narrow, Prominent yet Softly Feathered Shoreline Contact Shadow Band
             // Hugs the EXACT visible waterline contour with organically varying width along coves & headlands
             float coastVar = _wfbm(wp * 0.068) * 0.62 + _wn(wp * 0.18) * 0.38;
             float contactWidth = mix(1.95, 4.75, smoothstep(0.14, 0.86, coastVar));
             float contactDist = max(0.0, rawShore + (_wn(wp * 0.32) - 0.5) * 0.34);
             float contactInner = 1.0 - smoothstep(0.0, contactWidth * 0.36, contactDist);
             float contactOuter = 1.0 - smoothstep(0.0, contactWidth, contactDist);
             float contactShadow = clamp(contactOuter * 0.62 + contactInner * 0.44, 0.0, 1.0);
             wCol *= mix(vec3(1.0), vec3(0.27, 0.35, 0.45), contactShadow * (0.94 - uWaterNight * 0.35));

             // 4. Restrained gentle lapping shore ripples outside the dark contact band
             float nFlow1 = _wn(wp * 0.38 + vec2(uWaterTime * 0.20, uWaterTime * 0.13));
             float lap = sin(animShore * 1.55 - uWaterTime * 1.85 + nFlow1 * 1.35);
             float lapBand = smoothstep(0.62, 0.96, lap)
                           * (1.0 - smoothstep(2.6, 13.0, animShore))
                           * smoothstep(1.8, 4.4, rawShore);
             float foamAlpha = clamp(lapBand * 0.068, 0.0, 0.32) * (1.0 - uWaterNight * 0.60);
             wCol = mix(wCol, uFoam, foamAlpha);

             diffuseColor.rgb = wCol;
           }`
        );
    };
    rawWaterMat.customProgramCacheKey = () => 'santorini-aegean-water-v3';
    const waterMat = applyBoundaryFade(rawWaterMat);
    const wMesh = new THREE.Mesh(waterGeo, waterMat);
    wMesh.receiveShadow = true;
    group.add(wMesh);
  }

  scene.add(group);

  const gPos = groundGeo.attributes.position;
  const gNorm = groundGeo.attributes.normal;
  const gColAttr = groundGeo.attributes.color;
  const tmpColor = new THREE.Color();
  const strataCol = new THREE.Color();

  function updateSeason(state) {
    const maquette = Number(state.fromStyleKey === 'maquette') * (1 - state.styleT)
      + Number(state.toStyleKey === 'maquette') * state.styleT;
    groundUniforms.uGroveStrength.value = (1 - state.weights[3] * 0.8) * (1 - maquette);
    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShore.value.copy(state.waterShore);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);

    // Vertex coloring combining arid Mediterranean dry earth on gentle slopes
    // with rich stratified volcanic basalt/scoria-red/ochre/pumice layers on the steep Caldera cliff!
    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vy = gPos.getY(i), vz = gPos.getZ(i);
      const nx = gNorm.getX(i), ny = gNorm.getY(i), nz = gNorm.getZ(i);
      const elev = Math.max(0, vy - SEA_WATER_Y);

      const n1 = Math.sin(vx * 0.022 + vz * 0.017) * Math.cos(vz * 0.025 - vx * 0.014);
      const n2 = Math.sin(vx * 0.062 - vz * 0.052) * 0.32;
      const aspect = THREE.MathUtils.clamp((nx * 0.45 + nz * 0.65) * 0.48, -0.32, 0.32);
      const t = THREE.MathUtils.clamp(0.48 + n1 * 0.25 + n2 * 0.15 + aspect, 0, 1);

      if (t < 0.5) tmpColor.copy(state.grassDark).lerp(state.grassMid, t * 2.0);
      else tmpColor.copy(state.grassMid).lerp(state.grassLight, (t - 0.5) * 2.0);

      const cliffWeight = 1 - THREE.MathUtils.smoothstep(ny, 0.63, 0.93);
      if (cliffWeight > 0.01) {
        const scoria = THREE.MathUtils.smoothstep(-vx + vz * 0.7, 26, 100);
        const band = 0.5 + 0.5 * Math.sin(elev * 0.44 + vx * 0.055 + n1);
        strataCol.copy(state.cliffOchre).lerp(state.cliffScoria, scoria * 0.56);
        strataCol.lerp(state.cliffPumice, band * 0.38);
        tmpColor.lerp(strataCol, cliffWeight * 0.84);
      }

      gColAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    gColAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed;
      waterUniforms.uNight.value = state.nightFactor;
      groundUniforms.uNight.value = state.nightFactor;
    },
  };
}
