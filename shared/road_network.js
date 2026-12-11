import * as THREE from 'three';

/**
 * Civil-Engineered 3D Miniature Road & Hillside Cut-and-Fill Grading Engine
 *
 * Solves all 3 hillside/curved GIS road artifacts cleanly:
 *   1. Broken/cracked curves & downloaded OSM split-lines:
 *      Extracts true medial centerlines, stitches collinear & meeting split-line endpoints,
 *      gently Chaikin-smooths tight bends, and caps every bend/intersection with flush discs.
 *   2. Tilted slope-projected roads:
 *      Every cross-section is strictly HORIZONTAL (leftEdge.y === rightEdge.y === centerY),
 *      with smooth longitudinal grade profiling and junction elevation averaging.
 *   3. Terrain overlap / mountain poking through roads & floating downhill edges:
 *      Carves/fills a terraced cut-and-fill roadbed bench directly into the terrain PlaneGeometry
 *      and wraps every road edge with a battered 3D stone retaining wall / embankment skirt.
 */

const ROAD_HALF_WIDTH_BY_CLS = {
  motorway: 1.72,
  trunk: 1.56,
  primary: 1.48,
  secondary: 1.32,
  tertiary: 1.14,
  residential: 0.96,
  unclassified: 0.92,
  service: 0.76,
  living_street: 0.84,
  pedestrian: 0.72,
  footway: 0.56,
  path: 0.52,
  track: 0.64,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Extracts the medial centerline polyline + measured half-width from an OSM road/sidewalk ribbon polygon.
 */
function extractCenterlineFromRibbon(poly, isSidewalk = false) {
  const ring = poly?.outer;
  if (!ring || ring.length < 4) return null;

  let n = ring.length;
  const f = ring[0], l = ring[n - 1];
  if (n > 3 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 0.05) n--;
  if (n < 4) return null;

  const half = Math.floor(n / 2);
  const pts = [];
  const widths = [];

  for (let i = 0; i < half; i++) {
    const a = ring[i];
    const b = ring[n - 1 - i];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (d < 9.5) {
      pts.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
      widths.push(d * 0.5);
    }
  }

  // Fallback for clipped / asymmetric polygons
  let finalPts = pts;
  let finalWidths = widths;
  const avgW = widths.length ? widths.reduce((s, v) => s + v, 0) / widths.length : 99;
  if (pts.length < 2 || avgW > 4.6) {
    finalPts = [];
    finalWidths = [];
    for (let i = 0; i < half; i++) {
      const a = ring[i];
      let bestD = 8.5, bestB = null;
      for (let j = half; j < n; j++) {
        const b = ring[j];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (d < bestD) { bestD = d; bestB = b; }
      }
      if (bestB) {
        finalPts.push([(a[0] + bestB[0]) * 0.5, (a[1] + bestB[1]) * 0.5]);
        finalWidths.push(bestD * 0.5);
      }
    }
  }
  if (finalPts.length < 2) return null;

  // Deduplicate tiny steps (< 0.25u)
  const clean = [finalPts[0]];
  for (let i = 1; i < finalPts.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(finalPts[i][0] - prev[0], finalPts[i][1] - prev[1]) >= 0.25) {
      clean.push(finalPts[i]);
    }
  }
  if (clean.length < 2) return null;

  // Determine clean miniature half-width (prefers class preset blended with measured ribbon width)
  finalWidths.sort((a, b) => a - b);
  const medW = finalWidths.length ? finalWidths[Math.floor(finalWidths.length * 0.5)] : (isSidewalk ? 0.58 : 1.0);
  const cls = poly.cls || (isSidewalk ? 'footway' : 'residential');
  const targetW = ROAD_HALF_WIDTH_BY_CLS[cls] ?? (isSidewalk ? 0.58 : 0.96);
  const halfW = isSidewalk
    ? clamp(medW * 0.45 + targetW * 0.55, 0.44, 0.82)
    : clamp(medW * 0.45 + targetW * 0.55, 0.72, 1.85);

  return { pts: clean, halfW, isSidewalk, cls };
}

/**
 * Splits a polyline wherever consecutive points exceed maxGap or fail skipPredicate (e.g. bridges over water).
 */
function filterAndSplitPolyline(chain, skipPredicate, bounds) {
  const out = [];
  let cur = [];
  const inBounds = (p) =>
    !bounds ||
    (p[0] >= bounds.minX - 2 && p[0] <= bounds.maxX + 2 && p[1] >= bounds.minZ - 2 && p[1] <= bounds.maxZ + 2);

  for (let i = 0; i < chain.pts.length; i++) {
    const p = chain.pts[i];
    const skip = !inBounds(p) || (skipPredicate && skipPredicate(p[0], p[1], chain));
    if (skip) {
      if (cur.length >= 2) out.push({ ...chain, pts: cur });
      cur = [];
      continue;
    }
    if (cur.length > 0) {
      const prev = cur[cur.length - 1];
      const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      if (d > 26.0) {
        if (cur.length >= 2) out.push({ ...chain, pts: cur });
        cur = [p];
        continue;
      }
      // Also check midpoint for water/bridge crossing skips
      if (skipPredicate && d > 2.2) {
        const mx = (prev[0] + p[0]) * 0.5, mz = (prev[1] + p[1]) * 0.5;
        if (skipPredicate(mx, mz, chain)) {
          if (cur.length >= 2) out.push({ ...chain, pts: cur });
          cur = [p];
          continue;
        }
      }
    }
    cur.push(p);
  }
  if (cur.length >= 2) out.push({ ...chain, pts: cur });
  return out;
}

/**
 * Stitches downloaded OSM split-lines into continuous smooth curves whenever two polylines
 * meet at endpoints within snapDist and form a coherent forward continuation.
 */
function stitchPolylines(polylines, snapDist = 2.6) {
  if (polylines.length <= 1) return polylines;
  const active = polylines.map((pl) => ({
    pts: pl.pts.map((p) => [p[0], p[1]]),
    halfW: pl.halfW,
    isSidewalk: pl.isSidewalk,
    cls: pl.cls,
    merged: false,
  }));

  const endDir = (pts, atEnd) => {
    const n = pts.length;
    if (n < 2) return [1, 0];
    const a = atEnd ? pts[n - 2] : pts[1];
    const b = atEnd ? pts[n - 1] : pts[0];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len];
  };

  let changed = true;
  let passes = 0;
  while (changed && passes < 6) {
    changed = false;
    passes++;
    for (let i = 0; i < active.length; i++) {
      const A = active[i];
      if (A.merged || A.pts.length < 2) continue;

      for (const aAtEnd of [true, false]) {
        const aPt = aAtEnd ? A.pts[A.pts.length - 1] : A.pts[0];
        const [adx, adz] = endDir(A.pts, aAtEnd);

        let bestJ = -1, bestBAtEnd = false, bestScore = Infinity;
        for (let j = i + 1; j < active.length; j++) {
          const B = active[j];
          if (B.merged || B.pts.length < 2) continue;
          if (Math.abs(A.halfW - B.halfW) > 0.42) continue;

          for (const bAtEnd of [false, true]) {
            const bPt = bAtEnd ? B.pts[B.pts.length - 1] : B.pts[0];
            const dist = Math.hypot(aPt[0] - bPt[0], aPt[1] - bPt[1]);
            if (dist > snapDist) continue;
            // Continuation direction of B moving AWAY from the shared joint
            const [bdx, bdz] = endDir(B.pts, bAtEnd);
            // If A arrives moving along (adx, adz) and B leaves moving along (-bdx, -bdz), dot should be > 0.2
            const dot = adx * (-bdx) + adz * (-bdz);
            if (dot < 0.22) continue;
            const score = dist - dot * 0.65;
            if (score < bestScore) {
              bestScore = score;
              bestJ = j;
              bestBAtEnd = bAtEnd;
            }
          }
        }

        if (bestJ !== -1) {
          const B = active[bestJ];
          const bPts = bestBAtEnd ? B.pts.slice().reverse() : B.pts.slice();
          if (aAtEnd) {
            // Merge B onto end of A
            const last = A.pts[A.pts.length - 1];
            const first = bPts[0];
            A.pts[A.pts.length - 1] = [(last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5];
            for (let k = 1; k < bPts.length; k++) A.pts.push(bPts[k]);
          } else {
            // Prepend reversed B onto start of A
            const rev = bPts.reverse();
            const last = rev[rev.length - 1];
            const first = A.pts[0];
            rev[rev.length - 1] = [(last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5];
            A.pts = rev.concat(A.pts.slice(1));
          }
          A.halfW = (A.halfW + B.halfW) * 0.5;
          B.merged = true;
          changed = true;
        }
      }
    }
  }

  return active.filter((pl) => !pl.merged && pl.pts.length >= 2);
}

/**
 * Snaps remaining open T-junction endpoints cleanly onto nearby road vertices/segments
 * so split-lines and side-streets meet main roads seamlessly with ZERO gap.
 */
function snapTJunctions(allChains, snapRadius = 2.5) {
  const cellSz = 4.0;
  const segGrid = new Map();
  const key = (cx, cz) => `${cx},${cz}`;

  // Index all segments
  const allSegs = [];
  for (let ci = 0; ci < allChains.length; ci++) {
    const pts = allChains[ci].pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const segIdx = allSegs.length;
      allSegs.push({ ci, a, b });
      const minCx = Math.floor((Math.min(a[0], b[0]) - snapRadius) / cellSz);
      const maxCx = Math.floor((Math.max(a[0], b[0]) + snapRadius) / cellSz);
      const minCz = Math.floor((Math.min(a[1], b[1]) - snapRadius) / cellSz);
      const maxCz = Math.floor((Math.max(a[1], b[1]) + snapRadius) / cellSz);
      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const k = key(cx, cz);
          if (!segGrid.has(k)) segGrid.set(k, []);
          segGrid.get(k).push(segIdx);
        }
      }
    }
  }

  for (let ci = 0; ci < allChains.length; ci++) {
    const pts = allChains[ci].pts;
    if (pts.length < 2) continue;
    for (const endIdx of [0, pts.length - 1]) {
      const p = pts[endIdx];
      const cx = Math.floor(p[0] / cellSz), cz = Math.floor(p[1] / cellSz);
      const bucket = segGrid.get(key(cx, cz));
      if (!bucket) continue;
      let bestD2 = snapRadius * snapRadius;
      let bestProj = null;
      for (let bi = 0; bi < bucket.length; bi++) {
        const seg = allSegs[bucket[bi]];
        if (seg.ci === ci) continue;
        const dx = seg.b[0] - seg.a[0], dz = seg.b[1] - seg.a[1];
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = clamp(((p[0] - seg.a[0]) * dx + (p[1] - seg.a[1]) * dz) / l2, 0, 1);
        const px = seg.a[0] + dx * t, pz = seg.a[1] + dz * t;
        const d2 = (px - p[0]) * (px - p[0]) + (pz - p[1]) * (pz - p[1]);
        if (d2 > 0.04 && d2 < bestD2) {
          bestD2 = d2;
          bestProj = [px, pz];
        }
      }
      if (bestProj) {
        pts[endIdx] = bestProj;
      }
    }
  }
}

/**
 * Applies gentle Chaikin corner smoothing (preserving endpoints) + uniform arc-length resampling
 * so mountain switchbacks and tight curves have zero jagged kinks or broken triangles.
 */
function smoothAndResample(pts, maxStep = 2.4) {
  if (pts.length < 2) return pts;
  let cur = pts;

  // 2 gentle Chaikin corner-rounding passes on interior bends (preserves start/end exactly!)
  // Smooths razor-sharp mountain switchbacks & hairpins so inner corners never crease or pinch.
  for (let pass = 0; pass < 2; pass++) {
    if (cur.length < 3) break;
    const next = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i], b = cur[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (i > 0 && segLen > 0.45) {
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      }
      if (i < cur.length - 2 && segLen > 0.45) {
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }

  // Uniform arc-length subdivision so terrain grading & longitudinal elevation are silky smooth
  const out = [cur[0]];
  for (let i = 1; i < cur.length; i++) {
    const a = out[out.length - 1];
    const b = cur[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 0.45 && i < cur.length - 1) continue;
    if (d > maxStep) {
      const nSub = Math.min(18, Math.ceil(d / maxStep));
      for (let s = 1; s <= nSub; s++) {
        const t = s / nSub;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    } else if (d >= 0.15) {
      out.push(b);
    }
  }
  return out.length >= 2 ? out : cur;
}

/**
 * Prepares the complete stitched, smoothed, elevation-leveled road network for a scene.
 * Call BEFORE building `groundGeo` so `gradeTerrainGeometry(groundGeo)` can carve/fill
 * horizontal cut-and-fill benches straight into the 3D mountain terrain!
 */
export function prepareLevelRoadNetwork({
  gisData,
  getRawGroundHeight,
  bounds,
  waterLevel = -999,
  minFloorY = -999,
  skipRoadPredicate = null,
  skipSidewalkPredicate = null,
  roadLift = 0.16,
  sidewalkLift = 0.11,
}) {
  const bnds = bounds || gisData?.meta?.bounds || { minX: -450, maxX: 450, minZ: -380, maxZ: 380 };

  // 1. Extract centerlines for roads & sidewalks
  let rawRoads = [];
  for (const r of gisData?.roads || []) {
    const cl = extractCenterlineFromRibbon(r, false);
    if (!cl) continue;
    for (const piece of filterAndSplitPolyline(cl, skipRoadPredicate, bnds)) {
      rawRoads.push(piece);
    }
  }
  let rawPaths = [];
  for (const s of gisData?.sidewalks || []) {
    const cl = extractCenterlineFromRibbon(s, true);
    if (!cl) continue;
    for (const piece of filterAndSplitPolyline(cl, skipSidewalkPredicate, bnds)) {
      rawPaths.push(piece);
    }
  }

  // 2. Stitch downloaded split-lines within each class
  const roadChains = stitchPolylines(rawRoads, 2.8);
  const pathChains = stitchPolylines(rawPaths, 2.4);

  // 3. Snap T-junctions across the combined road+path network so intersections meet cleanly
  const allChains = [...roadChains, ...pathChains];
  snapTJunctions(allChains, 2.6);

  // 4. Smooth bends & resample uniformly
  for (const ch of allChains) {
    ch.pts = smoothAndResample(ch.pts, ch.isSidewalk ? 2.2 : 2.5);
  }

  // 5. Compute smooth longitudinal elevation per vertex + fuse junction heights
  const floorY = Math.max(minFloorY, waterLevel > -500 ? waterLevel + 0.24 : -999);
  for (const ch of allChains) {
    const ys = new Float32Array(ch.pts.length);
    for (let i = 0; i < ch.pts.length; i++) {
      const [x, z] = ch.pts[i];
      ys[i] = Math.max(floorY, getRawGroundHeight(x, z));
    }
    // 4 passes of longitudinal Laplacian smoothing (removes DEM stair-steps on hillsides!)
    for (let pass = 0; pass < 4; pass++) {
      const next = ys.slice();
      for (let i = 1; i < ys.length - 1; i++) {
        next[i] = Math.max(floorY, ys[i - 1] * 0.24 + ys[i] * 0.52 + ys[i + 1] * 0.24);
      }
      ys.set(next);
    }
    ch.ys = ys;
  }

  // Fuse shared junction elevations so crossing/meeting roads share the EXACT same Y (zero step!)
  const jCell = 2.6;
  const jMap = new Map();
  for (const ch of allChains) {
    for (const idx of [0, ch.pts.length - 1]) {
      const [x, z] = ch.pts[idx];
      const k = `${Math.round(x / jCell)},${Math.round(z / jCell)}`;
      if (!jMap.has(k)) jMap.set(k, { sum: 0, cnt: 0, refs: [] });
      const entry = jMap.get(k);
      // Weight main roads higher at road-sidewalk junctions
      const w = ch.isSidewalk ? 1 : 3;
      entry.sum += ch.ys[idx] * w;
      entry.cnt += w;
      entry.refs.push([ch, idx]);
    }
  }
  for (const entry of jMap.values()) {
    if (entry.refs.length < 2) continue;
    const avgY = entry.sum / entry.cnt;
    for (const [ch, idx] of entry.refs) {
      ch.ys[idx] = avgY;
      // Gently blend immediate neighbor so transition into junction is buttery smooth
      if (idx === 0 && ch.ys.length > 2) {
        ch.ys[1] = ch.ys[1] * 0.55 + avgY * 0.45;
      } else if (idx === ch.pts.length - 1 && ch.ys.length > 2) {
        ch.ys[idx - 1] = ch.ys[idx - 1] * 0.55 + avgY * 0.45;
      }
    }
  }

  // 6. Build spatial hash of all road/sidewalk segments for ultra-fast terrain grading & height queries
  const GRID_CELL = 8.0;
  const MAX_SHOULDER = 5.6;
  const segList = [];
  const segGrid = new Map();
  const gKey = (cx, cz) => `${cx},${cz}`;

  for (const ch of allChains) {
    const lift = ch.isSidewalk ? sidewalkLift : roadLift;
    const shoulder = ch.isSidewalk ? 3.2 : MAX_SHOULDER;
    const priority = ch.isSidewalk ? 0 : 1;
    for (let i = 0; i < ch.pts.length - 1; i++) {
      const ax = ch.pts[i][0], az = ch.pts[i][1], ay = ch.ys[i];
      const bx = ch.pts[i + 1][0], bz = ch.pts[i + 1][1], by = ch.ys[i + 1];
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-5) continue;
      const segIdx = segList.length;
      const pad = ch.halfW + shoulder + 1.0;
      segList.push({ ax, az, ay, bx, bz, by, dx, dz, lenSq, halfW: ch.halfW, shoulder, lift, priority });
      const x0 = Math.floor((Math.min(ax, bx) - pad) / GRID_CELL);
      const x1 = Math.floor((Math.max(ax, bx) + pad) / GRID_CELL);
      const z0 = Math.floor((Math.min(az, bz) - pad) / GRID_CELL);
      const z1 = Math.floor((Math.max(az, bz) + pad) / GRID_CELL);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          const k = gKey(cx, cz);
          if (!segGrid.has(k)) segGrid.set(k, []);
          segGrid.get(k).push(segIdx);
        }
      }
    }
  }

  /**
   * Queries roadbed influence at any world (x, z).
   * Returns null if outside all road/sidewalk cut-and-fill corridors.
   */
  function queryRoadCorridor(x, z) {
    const cx = Math.floor(x / GRID_CELL);
    const cz = Math.floor(z / GRID_CELL);
    const bucket = segGrid.get(gKey(cx, cz));
    if (!bucket) return null;

    let bestScore = Infinity;
    let bestHit = null;

    for (let i = 0; i < bucket.length; i++) {
      const s = segList[bucket[i]];
      const t = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq, 0, 1);
      const px = s.ax + s.dx * t;
      const pz = s.az + s.dz * t;
      const d = Math.hypot(x - px, z - pz);
      const maxR = s.halfW + s.shoulder;
      if (d > maxR) continue;
      // Prefer being directly inside a main road deck over a side footpath
      const normD = d / Math.max(0.4, s.halfW);
      const score = normD - s.priority * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestHit = {
          dist: d,
          halfW: s.halfW,
          shoulder: s.shoulder,
          roadY: s.ay + (s.by - s.ay) * t,
          lift: s.lift,
          priority: s.priority,
        };
      }
    }
    return bestHit;
  }

  /**
   * Returns the cut-and-fill graded terrain elevation at (x, z) given natural height `rawY`.
   * Under every road/path, terrain is recessed smoothly to `roadY - 0.16` (zero terrain overlap!),
   * then blended organically into the mountain slope over `shoulder` units.
   */
  function getGradedTerrainY(x, z, rawY) {
    // Never lift deep lake/sea floor vertices out of water!
    if (waterLevel > -500 && rawY < waterLevel - 0.15) return rawY;
    const hit = queryRoadCorridor(x, z);
    if (!hit) return rawY;
    const flatEdge = hit.halfW + 0.85;
    const targetBenchY = hit.roadY - 0.16;
    if (hit.dist <= flatEdge) {
      return targetBenchY;
    }
    const u = smoothstep(flatEdge, hit.halfW + hit.shoulder, hit.dist);
    return targetBenchY + (rawY - targetBenchY) * u;
  }

  /**
   * Returns the true walkable/rendered elevation at (x, z):
   * on top of a road/path deck it returns the exact horizontal deck elevation `roadY + lift`;
   * elsewhere it returns the graded terrain elevation!
   */
  function getSurfaceHeight(x, z, fallbackY) {
    const hit = queryRoadCorridor(x, z);
    if (hit && hit.dist <= hit.halfW + 0.18) {
      return hit.roadY + hit.lift;
    }
    return getGradedTerrainY(x, z, fallbackY);
  }

  /**
   * Grades an existing terrain PlaneGeometry's vertex Y values in-place to carve uphill cut benches
   * and raise downhill fill embankments cleanly beneath all roads & sidewalks.
   */
  function gradeTerrainGeometry(groundGeo, skipVertexFn = null) {
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (skipVertexFn && skipVertexFn(vx, vy, vz, i)) continue;
      const gy = getGradedTerrainY(vx, vz, vy);
      if (gy !== vy) pos.setY(i, gy);
    }
    pos.needsUpdate = true;
    groundGeo.computeVertexNormals();
  }

  /**
   * Builds 3 watertight BufferGeometries (1 draw call each!):
   *   - `roadGeo`      : Strictly horizontal top deck for vehicular/main roads + flush circular bend/junction caps
   *   - `pathGeo`      : Strictly horizontal top deck for sidewalks/alleys/trails + flush circular bend/junction caps
   *   - `retainingGeo` : Battered 3D stone retaining walls / embankment curbs anchoring both sides of every road into the slope!
   */
  function buildGeometries() {
    const roadPos = [], roadNorm = [];
    const pathPos = [], pathNorm = [];
    const wallPos = [], wallNorm = [];

    const pushTri = (posArr, normArr, ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz) => {
      posArr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      normArr.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    };

    const pushQuadFlatUp = (posArr, normArr, l0, r0, l1, r1) => {
      // Winding so cross(b-a, c-a) points +Y in Three.js right-handed coords
      pushTri(posArr, normArr, l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], r0[0], r0[1], r0[2], 0, 1, 0);
      pushTri(posArr, normArr, r0[0], r0[1], r0[2], l1[0], l1[1], l1[2], r1[0], r1[1], r1[2], 0, 1, 0);
    };

    const pushDiscUp = (posArr, normArr, cx, cy, cz, radius, segs = 10) => {
      for (let k = 0; k < segs; k++) {
        const a0 = (k / segs) * Math.PI * 2;
        const a1 = ((k + 1) / segs) * Math.PI * 2;
        const x0 = cx + Math.cos(a0) * radius, z0 = cz + Math.sin(a0) * radius;
        const x1 = cx + Math.cos(a1) * radius, z1 = cz + Math.sin(a1) * radius;
        // Counter-clockwise viewed from +Y => normal +Y
        pushTri(posArr, normArr, cx, cy, cz, x1, cy, z1, x0, cy, z0, 0, 1, 0);
      }
    };

    const pushRetainingQuad = (t0, t1, b0, b1, outNx, outNz) => {
      // Outward-facing sloped stone retaining wall quad
      const v1x = t1[0] - t0[0], v1y = t1[1] - t0[1], v1z = t1[2] - t0[2];
      const v2x = b0[0] - t0[0], v2y = b0[1] - t0[1], v2z = b0[2] - t0[2];
      let nx = v1y * v2z - v1z * v2y;
      let ny = v1z * v2x - v1x * v2z;
      let nz = v1x * v2y - v1y * v2x;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;
      // Ensure outward normal faces away from centerline
      if (nx * outNx + nz * outNz < 0) {
        nx = -nx; ny = -ny; nz = -nz;
        pushTri(wallPos, wallNorm, t0[0], t0[1], t0[2], b0[0], b0[1], b0[2], t1[0], t1[1], t1[2], nx, ny, nz);
        pushTri(wallPos, wallNorm, t1[0], t1[1], t1[2], b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], nx, ny, nz);
      } else {
        pushTri(wallPos, wallNorm, t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], b0[0], b0[1], b0[2], nx, ny, nz);
        pushTri(wallPos, wallNorm, t1[0], t1[1], t1[2], b1[0], b1[1], b1[2], b0[0], b0[1], b0[2], nx, ny, nz);
      }
    };

    for (const ch of allChains) {
      const pts = ch.pts;
      const ys = ch.ys;
      const n = pts.length;
      if (n < 2) continue;

      const posArr = ch.isSidewalk ? pathPos : roadPos;
      const normArr = ch.isSidewalk ? pathNorm : roadNorm;
      const lift = ch.isSidewalk ? sidewalkLift : roadLift;
      const hw = ch.halfW;
      const batter = ch.isSidewalk ? 0.22 : 0.36; // slight outward masonry batter on retaining walls

      // Build clean per-segment horizontal ribbons + circular bend/junction caps
      // Using independent segment quads + vertex caps mathematically guarantees ZERO miter fold/spike on any hairpin!
      for (let i = 0; i < n - 1; i++) {
        const ax = pts[i][0], az = pts[i][1], ay = ys[i] + lift;
        const bx = pts[i + 1][0], bz = pts[i + 1][1], by = ys[i + 1] + lift;
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        // Left perpendicular in XZ: (-dz, dx) / len
        const nx = -dz / len;
        const nz = dx / len;

        // Strictly horizontal left & right edges (l0.y === r0.y === ay, l1.y === r1.y === by!)
        const l0 = [ax + nx * hw, ay, az + nz * hw];
        const r0 = [ax - nx * hw, ay, az - nz * hw];
        const l1 = [bx + nx * hw, by, bz + nz * hw];
        const r1 = [bx - nx * hw, by, bz - nz * hw];

        pushQuadFlatUp(posArr, normArr, l0, r0, l1, r1);

        // Retaining wall / embankment skirts on both left & right edges dropping cleanly below local ground
        const l0g = getRawGroundHeight(l0[0], l0[2]);
        const l1g = getRawGroundHeight(l1[0], l1[2]);
        const r0g = getRawGroundHeight(r0[0], r0[2]);
        const r1g = getRawGroundHeight(r1[0], r1[2]);

        const minDrop = ch.isSidewalk ? 0.55 : 0.85;
        const maxDrop = ch.isSidewalk ? 4.5 : 8.5;

        const lb0y = Math.max(ay - maxDrop, Math.min(ay - minDrop, l0g - 0.75));
        const lb1y = Math.max(by - maxDrop, Math.min(by - minDrop, l1g - 0.75));
        const rb0y = Math.max(ay - maxDrop, Math.min(ay - minDrop, r0g - 0.75));
        const rb1y = Math.max(by - maxDrop, Math.min(by - minDrop, r1g - 0.75));

        const lb0 = [l0[0] + nx * batter, lb0y, l0[2] + nz * batter];
        const lb1 = [l1[0] + nx * batter, lb1y, l1[2] + nz * batter];
        const rb0 = [r0[0] - nx * batter, rb0y, r0[2] - nz * batter];
        const rb1 = [r1[0] - nx * batter, rb1y, r1[2] - nz * batter];

        pushRetainingQuad(l0, l1, lb0, lb1, nx, nz);
        pushRetainingQuad(r0, r1, rb0, rb1, -nx, -nz);
      }

      // Circular horizontal cap disc at EVERY vertex (seals all bends, hairpins, T-junctions & split-lines 100% watertight!)
      const capSegs = ch.isSidewalk ? 10 : 12;
      for (let i = 0; i < n; i++) {
        const cx = pts[i][0], cz = pts[i][1], cy = ys[i] + lift;
        pushDiscUp(posArr, normArr, cx, cy, cz, hw, capSegs);

        // Endpoint retaining cap collar so dead-ends & split-ends are also sealed solidly into the slope
        if (i === 0 || i === n - 1) {
          const cg = getRawGroundHeight(cx, cz);
          const by = Math.max(cy - 5.5, Math.min(cy - 0.7, cg - 0.75));
          for (let k = 0; k < capSegs; k++) {
            const a0 = (k / capSegs) * Math.PI * 2;
            const a1 = ((k + 1) / capSegs) * Math.PI * 2;
            const ca0 = Math.cos(a0), sa0 = Math.sin(a0);
            const ca1 = Math.cos(a1), sa1 = Math.sin(a1);
            const t0 = [cx + ca0 * hw, cy, cz + sa0 * hw];
            const t1 = [cx + ca1 * hw, cy, cz + sa1 * hw];
            const b0 = [cx + ca0 * (hw + batter), by, cz + sa0 * (hw + batter)];
            const b1 = [cx + ca1 * (hw + batter), by, cz + sa1 * (hw + batter)];
            pushRetainingQuad(t0, t1, b0, b1, (ca0 + ca1) * 0.5, (sa0 + sa1) * 0.5);
          }
        }
      }
    }

    const toGeo = (p, n) => {
      if (!p.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      return g;
    };

    return {
      roadGeo: toGeo(roadPos, roadNorm),
      pathGeo: toGeo(pathPos, pathNorm),
      retainingGeo: toGeo(wallPos, wallNorm),
      stats: {
        roadChains: roadChains.length,
        pathChains: pathChains.length,
        segments: segList.length,
      },
    };
  }

  function isNearRoad(x, z, extraMargin = 1.35) {
    const hit = queryRoadCorridor(x, z);
    return !!(hit && hit.dist <= hit.halfW + extraMargin);
  }

  return {
    roadChains,
    pathChains,
    queryRoadCorridor,
    isNearRoad,
    getGradedTerrainY,
    getSurfaceHeight,
    gradeTerrainGeometry,
    buildGeometries,
  };
}
