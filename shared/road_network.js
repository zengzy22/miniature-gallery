import * as THREE from 'three';

/**
 * Spline-Fitted & Slope-Adaptive Hybrid 3D Road Network Engine
 *
 * Key capabilities:
 *   1. Deduplicates overlapping OSM road ways & strips coincident road-curb polygons from `sidewalks`
 *      so inner footpath layers never poke through vehicular roads.
 *   2. Stitches split OSM road ways across gaps and tucks T-junction endpoints cleanly into main roads.
 *   3. Fits a smooth Centripetal Catmull-Rom spline with endpoint-preserving B-spline fairing and
 *      uniform arc-length resampling (`ds = 0.9u`), building a single continuous shared-vertex ribbon
 *      (4 transverse strips across width, ZERO circular vertex discs or end collars).
 *   4. Slope-adaptive hybrid projection:
 *      - Flat ground & gentle slopes (slope <= 0.22): pure terrain surface projection (面的投影)
 *        conforming directly to the exact terrain triangle mesh (`sampleGroundMeshY + lift`).
 *      - Steep mountain slopes (slope >= 0.38): horizontal cross-section roadbed (`left.y === right.y`),
 *        with smooth Shepard-weighted uphill cut grading (zero spikes between switchbacks) and
 *        downhill stone retaining walls (`retainingGeo`).
 */

const ROAD_HALF_WIDTH_BY_CLS = {
  motorway: 1.68,
  trunk: 1.52,
  primary: 1.44,
  secondary: 1.28,
  tertiary: 1.12,
  residential: 0.94,
  unclassified: 0.90,
  service: 0.74,
  living_street: 0.82,
  pedestrian: 0.70,
  footway: 0.54,
  path: 0.50,
  track: 0.62,
};

const ROAD_CLS_PRIORITY = {
  motorway: 10,
  trunk: 9,
  primary: 8,
  secondary: 7,
  tertiary: 6,
  residential: 5,
  unclassified: 4,
  living_street: 3,
  pedestrian: 2,
  service: 1,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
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

  // Deduplicate micro-steps (< 0.45u) to avoid noisy medial axis zig-zags
  const clean = [finalPts[0]];
  for (let i = 1; i < finalPts.length; i++) {
    const prev = clean[clean.length - 1];
    const isLast = i === finalPts.length - 1;
    const d = Math.hypot(finalPts[i][0] - prev[0], finalPts[i][1] - prev[1]);
    if (d >= 0.45 || (isLast && d >= 0.15)) {
      clean.push(finalPts[i]);
    }
  }
  if (clean.length < 2) return null;

  finalWidths.sort((a, b) => a - b);
  const medW = finalWidths.length ? finalWidths[Math.floor(finalWidths.length * 0.5)] : (isSidewalk ? 0.56 : 0.96);
  const cls = poly.cls || (isSidewalk ? 'footway' : 'residential');
  const targetW = ROAD_HALF_WIDTH_BY_CLS[cls] ?? (isSidewalk ? 0.56 : 0.94);
  const halfW = isSidewalk
    ? clamp(medW * 0.40 + targetW * 0.60, 0.42, 0.78)
    : clamp(medW * 0.40 + targetW * 0.60, 0.70, 1.75);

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
 * Removes duplicate/overlapping road ways (e.g. from tiled Overpass merges or parallel split stubs)
 * and strips out coincident road-curb polygons from `sidewalks`.
 */
function deduplicateAndCleanChains(rawRoads, rawPaths) {
  // Sort roads so major & longer roads take priority
  const sortedRoads = rawRoads
    .map((r) => ({ ...r, len: polylineLength(r.pts), prio: ROAD_CLS_PRIORITY[r.cls] || 2 }))
    .filter((r) => r.len >= 1.6)
    .sort((a, b) => (b.prio !== a.prio ? b.prio - a.prio : b.len - a.len));

  const CELL = 4.0;
  const roadSegGrid = new Map();
  const roadSegs = [];
  const gKey = (cx, cz) => `${cx},${cz}`;

  const indexRoadChain = (ch) => {
    const pts = ch.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const idx = roadSegs.length;
      roadSegs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], dx, dz, lenSq: len * len, tx: dx / len, tz: dz / len, halfW: ch.halfW });
      const pad = ch.halfW + 2.2;
      const x0 = Math.floor((Math.min(a[0], b[0]) - pad) / CELL);
      const x1 = Math.floor((Math.max(a[0], b[0]) + pad) / CELL);
      const z0 = Math.floor((Math.min(a[1], b[1]) - pad) / CELL);
      const z1 = Math.floor((Math.max(a[1], b[1]) + pad) / CELL);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          const k = gKey(cx, cz);
          if (!roadSegGrid.has(k)) roadSegGrid.set(k, []);
          roadSegGrid.get(k).push(idx);
        }
      }
    }
  };

  const queryNearestIndexedRoad = (x, z, tx = 0, tz = 0) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const bucket = roadSegGrid.get(gKey(cx, cz));
    if (!bucket) return null;
    let bestD = Infinity, bestDot = 0, bestHalfW = 1.0;
    for (let i = 0; i < bucket.length; i++) {
      const s = roadSegs[bucket[i]];
      const t = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq, 0, 1);
      const d = Math.hypot(x - (s.ax + s.dx * t), z - (s.az + s.dz * t));
      if (d < bestD) {
        bestD = d;
        bestDot = Math.abs(tx * s.tx + tz * s.tz);
        bestHalfW = s.halfW;
      }
    }
    return bestD < Infinity ? { dist: bestD, absDot: bestDot, halfW: bestHalfW } : null;
  };

  const acceptedRoads = [];
  for (const r of sortedRoads) {
    // Subdivide long segments slightly before overlap check so midpoints are tested accurately
    const testPts = [r.pts[0]];
    for (let i = 1; i < r.pts.length; i++) {
      const a = testPts[testPts.length - 1], b = r.pts[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > 3.0) {
        const steps = Math.ceil(d / 2.5);
        for (let s = 1; s <= steps; s++) {
          testPts.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
        }
      } else {
        testPts.push(b);
      }
    }

    // Split out any interior sub-spans that run inside an already accepted road
    let cur = [];
    const pieces = [];
    for (let i = 0; i < testPts.length; i++) {
      const p = testPts[i];
      const prev = testPts[Math.max(0, i - 1)];
      const next = testPts[Math.min(testPts.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const dl = Math.hypot(dx, dz) || 1;
      const hit = queryNearestIndexedRoad(p[0], p[1], dx / dl, dz / dl);
      const isRedundant =
        hit &&
        ((hit.dist < Math.max(hit.halfW, r.halfW) * 1.15 && hit.absDot > 0.68) ||
          hit.dist < hit.halfW * 0.72);
      if (isRedundant) {
        if (cur.length >= 2 && polylineLength(cur) >= 3.2) {
          pieces.push({ ...r, pts: cur });
        }
        cur = [];
      } else {
        cur.push(p);
      }
    }
    if (cur.length >= 2 && polylineLength(cur) >= (r.cls === 'service' ? 3.8 : 2.4)) {
      pieces.push({ ...r, pts: cur });
    }

    for (const pc of pieces) {
      acceptedRoads.push(pc);
      indexRoadChain(pc);
    }
  }

  // Filter `rawPaths` (sidewalks): strip out all points that lie inside or along a vehicular road curb!
  const acceptedPaths = [];
  for (const sw of rawPaths) {
    const testPts = [sw.pts[0]];
    for (let i = 1; i < sw.pts.length; i++) {
      const a = testPts[testPts.length - 1], b = sw.pts[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > 2.5) {
        const steps = Math.ceil(d / 2.0);
        for (let s = 1; s <= steps; s++) {
          testPts.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
        }
      } else {
        testPts.push(b);
      }
    }

    let cur = [];
    for (let i = 0; i < testPts.length; i++) {
      const p = testPts[i];
      const prev = testPts[Math.max(0, i - 1)];
      const next = testPts[Math.min(testPts.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const dl = Math.hypot(dx, dz) || 1;
      const hit = queryNearestIndexedRoad(p[0], p[1], dx / dl, dz / dl);
      // Coincident road-curb sidewalks run parallel within road.halfW + 0.85
      const onRoad =
        hit &&
        (hit.dist < hit.halfW + 0.45 || (hit.dist < hit.halfW + 1.15 && hit.absDot > 0.62));
      if (onRoad) {
        if (cur.length >= 2 && polylineLength(cur) >= 3.0) {
          acceptedPaths.push({ ...sw, pts: cur });
        }
        cur = [];
      } else {
        cur.push(p);
      }
    }
    if (cur.length >= 2 && polylineLength(cur) >= 3.0) {
      acceptedPaths.push({ ...sw, pts: cur });
    }
  }

  return { acceptedRoads, acceptedPaths };
}

/**
 * Stitches split OSM polylines into long continuous chains across gaps up to `snapDist`.
 */
function stitchPolylines(polylines, snapDist = 5.2) {
  if (polylines.length <= 1) return polylines;
  const active = polylines.map((pl) => ({
    pts: pl.pts.map((p) => [p[0], p[1]]),
    halfW: pl.halfW,
    isSidewalk: pl.isSidewalk,
    cls: pl.cls,
    merged: false,
  }));

  // Use a slightly deeper lookback (up to 2 vertices) for stable tangent estimation at split ends
  const endDir = (pts, atEnd) => {
    const n = pts.length;
    if (n < 2) return [1, 0];
    const k = Math.min(n - 1, 2);
    const a = atEnd ? pts[n - 1 - k] : pts[k];
    const b = atEnd ? pts[n - 1] : pts[0];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len];
  };

  let changed = true;
  let passes = 0;
  while (changed && passes < 8) {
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
          if (Math.abs(A.halfW - B.halfW) > 0.55) continue;

          for (const bAtEnd of [false, true]) {
            const bPt = bAtEnd ? B.pts[B.pts.length - 1] : B.pts[0];
            const dist = Math.hypot(aPt[0] - bPt[0], aPt[1] - bPt[1]);
            if (dist > snapDist) continue;
            const [bdx, bdz] = endDir(B.pts, bAtEnd);
            const dot = adx * (-bdx) + adz * (-bdz);
            // Allow wider angle when endpoints practically touch (< 1.2u), stricter across larger gaps
            const minDot = dist < 1.2 ? -0.15 : dist < 2.8 ? 0.15 : 0.45;
            if (dot < minDot) continue;

            // Also ensure the gap vector aligns with the road tangent when bridging > 1.0u
            if (dist > 1.0) {
              const gx = (bPt[0] - aPt[0]) / dist, gz = (bPt[1] - aPt[1]) / dist;
              if (adx * gx + adz * gz < 0.25) continue;
            }

            const score = dist - dot * 0.9;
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
          const jointD = Math.hypot(
            (aAtEnd ? A.pts[A.pts.length - 1][0] : A.pts[0][0]) - bPts[0][0],
            (aAtEnd ? A.pts[A.pts.length - 1][1] : A.pts[0][1]) - bPts[0][1]
          );
          if (aAtEnd) {
            if (jointD < 1.2) {
              const last = A.pts[A.pts.length - 1], first = bPts[0];
              A.pts[A.pts.length - 1] = [(last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5];
              for (let k = 1; k < bPts.length; k++) A.pts.push(bPts[k]);
            } else {
              for (let k = 0; k < bPts.length; k++) A.pts.push(bPts[k]);
            }
          } else {
            const rev = bPts.reverse();
            if (jointD < 1.2) {
              const last = rev[rev.length - 1], first = A.pts[0];
              rev[rev.length - 1] = [(last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5];
              A.pts = rev.concat(A.pts.slice(1));
            } else {
              A.pts = rev.concat(A.pts);
            }
          }
          const lenA = A.pts.length, lenB = B.pts.length;
          A.halfW = (A.halfW * lenA + B.halfW * lenB) / (lenA + lenB);
          B.merged = true;
          changed = true;
        }
      }
    }
  }

  return active.filter((pl) => !pl.merged && pl.pts.length >= 2);
}

/**
 * Snaps open T-junction endpoints onto nearby road centerlines so branches tuck seamlessly into main roads.
 */
function snapTJunctions(allChains, snapRadius = 3.5) {
  const cellSz = 4.5;
  const segGrid = new Map();
  const key = (cx, cz) => `${cx},${cz}`;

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
        if (d2 > 0.02 && d2 < bestD2) {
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
 * Evaluates a Centripetal Catmull-Rom spline segment between P1 and P2 given control points P0, P1, P2, P3.
 */
function evalCatmullRomSegment(p0, p1, p2, p3, u) {
  const knotDelta = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-3;
  const t0 = 0;
  const t1 = t0 + knotDelta(p0, p1);
  const t2 = t1 + knotDelta(p1, p2);
  const t3 = t2 + knotDelta(p2, p3);
  const t = t1 + (t2 - t1) * clamp(u, 0, 1);

  const lerpPt = (a, b, ta, tb) => {
    const denom = tb - ta;
    if (Math.abs(denom) < 1e-6) return [a[0], a[1]];
    const w = (t - ta) / denom;
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };

  const A1 = lerpPt(p0, p1, t0, t1);
  const A2 = lerpPt(p1, p2, t1, t2);
  const A3 = lerpPt(p2, p3, t2, t3);
  const B1 = lerpPt(A1, A2, t0, t2);
  const B2 = lerpPt(A2, A3, t1, t3);
  return lerpPt(B1, B2, t1, t2);
}

/**
 * Fits a smooth curve to a stitched road polyline and resamples it at uniform arc-length intervals `targetStep`.
 * Eliminates all polygon medial-axis zig-zags, split-line kinks, and irregular vertex spacing.
 */
function fitAndResampleSpline(rawPts, targetStep = 0.90) {
  if (!rawPts || rawPts.length < 2) return rawPts;

  // 1. Pre-decimate uneven micro-steps (< 1.25u) while preserving endpoints & genuine sharp bends
  const decimated = [rawPts[0]];
  for (let i = 1; i < rawPts.length - 1; i++) {
    const prev = decimated[decimated.length - 1];
    const curr = rawPts[i];
    const next = rawPts[i + 1];
    const dPrev = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    const dNext = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
    if (dPrev >= 1.35) {
      decimated.push(curr);
    } else if (dPrev >= 0.55 && dNext >= 0.55) {
      const ux = (curr[0] - prev[0]) / dPrev, uz = (curr[1] - prev[1]) / dPrev;
      const vx = (next[0] - curr[0]) / dNext, vz = (next[1] - curr[1]) / dNext;
      // Keep vertex if it represents a significant turn (> ~38 deg)
      if (ux * vx + uz * vz < 0.78) {
        decimated.push(curr);
      }
    }
  }
  decimated.push(rawPts[rawPts.length - 1]);

  // Also subdivide overly long straight spans (> 6.0u) before B-spline fairing so curves stay local
  const ctrl = [decimated[0]];
  for (let i = 1; i < decimated.length; i++) {
    const a = ctrl[ctrl.length - 1];
    const b = decimated[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d > 5.5) {
      const nSub = Math.ceil(d / 3.8);
      for (let s = 1; s <= nSub; s++) {
        ctrl.push([a[0] + ((b[0] - a[0]) * s) / nSub, a[1] + ((b[1] - a[1]) * s) / nSub]);
      }
    } else if (d >= 0.25 || i === decimated.length - 1) {
      ctrl.push(b);
    }
  }
  if (ctrl.length < 2) return rawPts;

  // 2. Endpoint-preserving B-spline / Gaussian fairing (3 passes) to iron out split-line kinks
  let faired = ctrl.map((p) => [p[0], p[1]]);
  for (let pass = 0; pass < 3; pass++) {
    if (faired.length < 3) break;
    const next = [faired[0]];
    for (let i = 1; i < faired.length - 1; i++) {
      next.push([
        faired[i - 1][0] * 0.23 + faired[i][0] * 0.54 + faired[i + 1][0] * 0.23,
        faired[i - 1][1] * 0.23 + faired[i][1] * 0.54 + faired[i + 1][1] * 0.23,
      ]);
    }
    next.push(faired[faired.length - 1]);
    faired = next;
  }

  // 3. Evaluate dense Centripetal Catmull-Rom curve
  const dense = [faired[0]];
  const n = faired.length;
  for (let i = 0; i < n - 1; i++) {
    const p1 = faired[i];
    const p2 = faired[i + 1];
    const segD = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (segD < 1e-4) continue;
    const p0 = i > 0 ? faired[i - 1] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    const p3 = i + 2 < n ? faired[i + 2] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const steps = Math.max(2, Math.min(24, Math.ceil(segD / 0.45)));
    for (let s = 1; s <= steps; s++) {
      dense.push(evalCatmullRomSegment(p0, p1, p2, p3, s / steps));
    }
  }

  // 4. Uniform arc-length resampling at `targetStep`
  const cumLen = new Float64Array(dense.length);
  for (let i = 1; i < dense.length; i++) {
    cumLen[i] = cumLen[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
  }
  const totalLen = cumLen[dense.length - 1];
  if (totalLen <= targetStep * 0.8) {
    return [dense[0], dense[dense.length - 1]];
  }

  const numSteps = Math.max(2, Math.round(totalLen / targetStep));
  const resampled = [dense[0]];
  let cursor = 0;
  for (let k = 1; k < numSteps; k++) {
    const targetS = (k / numSteps) * totalLen;
    while (cursor < dense.length - 2 && cumLen[cursor + 1] < targetS) {
      cursor++;
    }
    const segLen = cumLen[cursor + 1] - cumLen[cursor];
    const t = segLen > 1e-6 ? (targetS - cumLen[cursor]) / segLen : 0;
    const a = dense[cursor], b = dense[cursor + 1];
    resampled.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  resampled.push(dense[dense.length - 1]);
  return resampled;
}

/**
 * Prepares the spline-fitted, resampled, and slope-adaptive hybrid road network for a scene.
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
  const rawRoads = [];
  for (const r of gisData?.roads || []) {
    const cl = extractCenterlineFromRibbon(r, false);
    if (!cl) continue;
    for (const piece of filterAndSplitPolyline(cl, skipRoadPredicate, bnds)) {
      rawRoads.push(piece);
    }
  }
  const rawPaths = [];
  for (const s of gisData?.sidewalks || []) {
    const cl = extractCenterlineFromRibbon(s, true);
    if (!cl) continue;
    for (const piece of filterAndSplitPolyline(cl, skipSidewalkPredicate, bnds)) {
      rawPaths.push(piece);
    }
  }

  // 2. Deduplicate overlapping roads & strip coincident road-curb polygons from sidewalks
  const { acceptedRoads, acceptedPaths } = deduplicateAndCleanChains(rawRoads, rawPaths);

  // 3. Stitch split OSM road segments into continuous smooth chains
  const roadChains = stitchPolylines(acceptedRoads, 5.5);
  const pathChains = stitchPolylines(acceptedPaths, 4.0);

  // 4. Snap T-junctions across the combined road+path network so intersections meet seamlessly
  const allChains = [...roadChains, ...pathChains];
  snapTJunctions(allChains, 3.4);

  // 5. Spline-fit & uniformly resample every chain (eliminates kinks & uneven points!)
  for (const ch of allChains) {
    ch.pts = fitAndResampleSpline(ch.pts, ch.isSidewalk ? 0.95 : 0.90);
  }

  // 6. Compute smooth vertex tangents, miter normals, longitudinal level elevations, and steep-slope weights (`alphas`)
  const floorY = Math.max(minFloorY, waterLevel > -500 ? waterLevel + 0.24 : -999);

  for (const ch of allChains) {
    const pts = ch.pts;
    const n = pts.length;
    const ys = new Float32Array(n);
    const slopes = new Float32Array(n);
    const normals = new Array(n);

    for (let i = 0; i < n; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      normals[i] = [nx, nz];

      const x = pts[i][0], z = pts[i][1];
      const hC = Math.max(floorY, getRawGroundHeight(x, z));
      ys[i] = hC;

      // Measure local transverse cross-slope + terrain gradient magnitude
      const hw = ch.halfW;
      const hL = getRawGroundHeight(x + nx * hw, z + nz * hw);
      const hR = getRawGroundHeight(x - nx * hw, z - nz * hw);
      const crossSlope = Math.abs(hL - hR) / (2 * hw);

      const eps = 1.6;
      const gx = (getRawGroundHeight(x + eps, z) - getRawGroundHeight(x - eps, z)) / (2 * eps);
      const gz = (getRawGroundHeight(x, z + eps) - getRawGroundHeight(x, z - eps)) / (2 * eps);
      const gradMag = Math.hypot(gx, gz);

      slopes[i] = Math.max(crossSlope, gradMag * 0.82);
    }

    // Smooth longitudinal roadbed elevation (6 passes of Laplacian smoothing for steep mountain sections)
    for (let pass = 0; pass < 6; pass++) {
      const nextY = ys.slice();
      for (let i = 1; i < n - 1; i++) {
        nextY[i] = Math.max(floorY, ys[i - 1] * 0.25 + ys[i] * 0.50 + ys[i + 1] * 0.25);
      }
      ys.set(nextY);
    }

    // Smooth slope profile along the road (8 passes) so transitions between surface-projected (alpha=0)
    // and level mountain roadbed (alpha=1) happen gradually over ~10-15 units!
    for (let pass = 0; pass < 8; pass++) {
      const nextS = slopes.slice();
      for (let i = 1; i < n - 1; i++) {
        nextS[i] = slopes[i - 1] * 0.25 + slopes[i] * 0.50 + slopes[i + 1] * 0.25;
      }
      slopes.set(nextS);
    }

    const alphas = new Float32Array(n);
    const sLow = ch.isSidewalk ? 0.30 : 0.22;
    const sHigh = ch.isSidewalk ? 0.48 : 0.38;
    for (let i = 0; i < n; i++) {
      alphas[i] = smoothstep(sLow, sHigh, slopes[i]);
    }

    ch.ys = ys;
    ch.alphas = alphas;
    ch.normals = normals;
  }

  // Fuse shared junction elevations so crossing/meeting roads share identical Y at junctions
  const jCell = 2.4;
  const jMap = new Map();
  for (const ch of allChains) {
    for (const idx of [0, ch.pts.length - 1]) {
      const [x, z] = ch.pts[idx];
      const k = `${Math.round(x / jCell)},${Math.round(z / jCell)}`;
      if (!jMap.has(k)) jMap.set(k, { sumY: 0, sumA: 0, cnt: 0, refs: [] });
      const entry = jMap.get(k);
      const w = ch.isSidewalk ? 1 : 3;
      entry.sumY += ch.ys[idx] * w;
      entry.sumA += ch.alphas[idx] * w;
      entry.cnt += w;
      entry.refs.push([ch, idx]);
    }
  }
  for (const entry of jMap.values()) {
    if (entry.refs.length < 2) continue;
    const avgY = entry.sumY / entry.cnt;
    const avgA = entry.sumA / entry.cnt;
    for (const [ch, idx] of entry.refs) {
      ch.ys[idx] = avgY;
      ch.alphas[idx] = avgA;
      const span = Math.min(4, ch.ys.length - 1);
      for (let s = 1; s <= span; s++) {
        const w = 1 - s / (span + 1);
        const k = idx === 0 ? s : idx - s;
        ch.ys[k] = ch.ys[k] * (1 - w * 0.55) + avgY * (w * 0.55);
        ch.alphas[k] = ch.alphas[k] * (1 - w * 0.55) + avgA * (w * 0.55);
      }
    }
  }

  // 7. Build spatial hash of all road/sidewalk segments
  const GRID_CELL = 8.0;
  const segList = [];
  const segGrid = new Map();
  const gKey = (cx, cz) => `${cx},${cz}`;

  for (const ch of allChains) {
    const lift = ch.isSidewalk ? sidewalkLift : roadLift;
    const shoulder = ch.isSidewalk ? 1.6 : 2.6;
    const priority = ch.isSidewalk ? 0 : 1;
    for (let i = 0; i < ch.pts.length - 1; i++) {
      const ax = ch.pts[i][0], az = ch.pts[i][1], ay = ch.ys[i], aa = ch.alphas[i];
      const bx = ch.pts[i + 1][0], bz = ch.pts[i + 1][1], by = ch.ys[i + 1], ba = ch.alphas[i + 1];
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-5) continue;
      const segIdx = segList.length;
      const pad = ch.halfW + shoulder + 0.6;
      segList.push({
        ax, az, ay, aa,
        bx, bz, by, ba,
        dx, dz, lenSq,
        halfW: ch.halfW,
        shoulder,
        lift,
        priority,
      });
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

  let cachedMeshSampler = null;

  /**
   * Queries nearest road/sidewalk segment at (x, z).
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
      const normD = d / Math.max(0.4, s.halfW);
      const score = normD - s.priority * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestHit = {
          dist: d,
          halfW: s.halfW,
          shoulder: s.shoulder,
          roadY: s.ay + (s.by - s.ay) * t,
          alpha: s.aa + (s.ba - s.aa) * t,
          lift: s.lift,
          priority: s.priority,
        };
      }
    }
    return bestHit;
  }

  /**
   * Safe Uphill-Cut Terrain Grading for Steep Mountain Roads:
   * - Flat / gentle roads (`alpha <= 0.05`): ZERO terrain modification!
   * - Steep mountain roads (`alpha > 0.05`): Smoothly recesses uphill terrain vertices (`rawY > targetBenchY`)
   *   using Shepard distance weighting across all nearby steep segments so the mountain never pokes through
   *   the horizontal road deck, while NEVER pulling downhill terrain upward into spikes between switchbacks!
   */
  function getGradedTerrainY(x, z, rawY) {
    if (waterLevel > -500 && rawY < waterLevel - 0.15) return rawY;
    const cx = Math.floor(x / GRID_CELL);
    const cz = Math.floor(z / GRID_CELL);
    const bucket = segGrid.get(gKey(cx, cz));
    if (!bucket) return rawY;

    let sumW = 0;
    let sumTargetY = 0;
    let maxInfluence = 0;

    for (let i = 0; i < bucket.length; i++) {
      const s = segList[bucket[i]];
      const t = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq, 0, 1);
      const alpha = s.aa + (s.ba - s.aa) * t;
      if (alpha <= 0.05) continue;

      const px = s.ax + s.dx * t;
      const pz = s.az + s.dz * t;
      const d = Math.hypot(x - px, z - pz);
      const maxR = s.halfW + s.shoulder;
      if (d >= maxR) continue;

      const roadY = s.ay + (s.by - s.ay) * t;
      const benchY = roadY - 0.12;

      // Inside road deck (`d <= halfW + 0.25`), allow gentle bench leveling;
      // outside road deck (`d > halfW + 0.25`), ONLY cut uphill slope (`rawY > benchY`), NEVER pull downhill slope up!
      let desiredY = rawY;
      if (d <= s.halfW + 0.25) {
        desiredY = benchY;
      } else if (rawY > benchY) {
        desiredY = benchY;
      } else {
        continue;
      }

      const falloff = 1 - smoothstep(s.halfW + 0.15, maxR, d);
      const inf = falloff * alpha;
      if (inf <= 1e-4) continue;

      const w = inf * inf * (s.priority ? 2.5 : 1.0);
      sumW += w;
      sumTargetY += desiredY * w;
      if (inf > maxInfluence) maxInfluence = inf;
    }

    if (sumW <= 1e-5) return rawY;
    const blendedBenchY = sumTargetY / sumW;
    return rawY + (blendedBenchY - rawY) * maxInfluence;
  }

  /**
   * Returns the true walkable/rendered elevation at (x, z) for mascots, buildings, and props.
   * Uses `getGradedTerrainY` outside roads so carved river/lake beds on `groundGeo` never
   * depress `getGroundHeight(x, z)` queries used by sloped river/stream water draping!
   */
  function getSurfaceHeight(x, z, fallbackY) {
    const gradedY = getGradedTerrainY(x, z, fallbackY);
    const hit = queryRoadCorridor(x, z);
    if (hit && hit.dist <= hit.halfW + 0.18) {
      const baseMeshY = cachedMeshSampler ? Math.max(gradedY, cachedMeshSampler(x, z)) : gradedY;
      const projY = Math.max(floorY, baseMeshY) + hit.lift;
      const levelY = hit.roadY + hit.lift;
      return projY + (levelY - projY) * hit.alpha;
    }
    return gradedY;
  }

  /**
   * Grades an existing terrain PlaneGeometry's vertex Y values in-place for steep mountain road cuts,
   * and caches an exact barycentric triangle height sampler on `groundGeo` so surface-projected roads
   * conform 100% flush to the terrain triangles!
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

    // Cache exact barycentric PlaneGeometry triangle sampler for `buildGeometries()`
    const cols = groundGeo.parameters?.widthSegments;
    const rows = groundGeo.parameters?.heightSegments;
    if (cols && rows && pos.count === (cols + 1) * (rows + 1)) {
      const minX = pos.getX(0);
      const minZ = pos.getZ(0);
      const maxX = pos.getX(pos.count - 1);
      const maxZ = pos.getZ(pos.count - 1);
      const spanX = Math.max(1e-5, maxX - minX);
      const spanZ = Math.max(1e-5, maxZ - minZ);
      cachedMeshSampler = (x, z) => {
        const gx = clamp(((x - minX) / spanX) * cols, 0, cols);
        const gz = clamp(((z - minZ) / spanZ) * rows, 0, rows);
        const ix = Math.min(Math.floor(gx), cols - 1);
        const iz = Math.min(Math.floor(gz), rows - 1);
        const tx = gx - ix, tz = gz - iz;
        const a = iz * (cols + 1) + ix;
        const b = a + cols + 1;
        const topRight = pos.getY(a + 1), bottomLeft = pos.getY(b);
        if (tx + tz <= 1) return pos.getY(a) * (1 - tx - tz) + topRight * tx + bottomLeft * tz;
        return pos.getY(b + 1) * (tx + tz - 1) + topRight * (1 - tz) + bottomLeft * (1 - tx);
      };
    }
  }

  /**
   * Builds 3 continuous, smooth BufferGeometries:
   *   - `roadGeo`      : Continuous shared-vertex 4-lane ribbon (surface-projected on flat/gentle slopes,
   *                      horizontal cross-section on steep mountain slopes, ZERO circular discs!)
   *   - `pathGeo`      : Continuous shared-vertex ribbon for genuine footpaths/alleys/trails
   *   - `retainingGeo` : Battered 3D stone retaining walls emitted ONLY along steep mountain road sections
   */
  function buildGeometries(customSurfaceSampler = null) {
    const sampleTerrainY =
      customSurfaceSampler ||
      cachedMeshSampler ||
      ((x, z) => getGradedTerrainY(x, z, getRawGroundHeight(x, z)));

    const roadPos = [];
    const pathPos = [];
    const wallPos = [], wallNorm = [];

    const pushTri = (posArr, ax, ay, az, bx, by, bz, cx, cy, cz) => {
      posArr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    };

    const pushWallTri = (ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz) => {
      wallPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      wallNorm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    };

    const pushRetainingQuad = (t0, t1, b0, b1, outNx, outNz) => {
      const v1x = t1[0] - t0[0], v1y = t1[1] - t0[1], v1z = t1[2] - t0[2];
      const v2x = b0[0] - t0[0], v2y = b0[1] - t0[1], v2z = b0[2] - t0[2];
      let nx = v1y * v2z - v1z * v2y;
      let ny = v1z * v2x - v1x * v2z;
      let nz = v1x * v2y - v1y * v2x;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;
      if (nx * outNx + nz * outNz < 0) {
        nx = -nx; ny = -ny; nz = -nz;
        pushWallTri(t0[0], t0[1], t0[2], b0[0], b0[1], b0[2], t1[0], t1[1], t1[2], nx, ny, nz);
        pushWallTri(t1[0], t1[1], t1[2], b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], nx, ny, nz);
      } else {
        pushWallTri(t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], b0[0], b0[1], b0[2], nx, ny, nz);
        pushWallTri(t1[0], t1[1], t1[2], b1[0], b1[1], b1[2], b0[0], b0[1], b0[2], nx, ny, nz);
      }
    };

    // 5 transverse stations across road width: u in [-1, -0.5, 0, +0.5, +1]
    const U_STEPS = [1.0, 0.5, 0.0, -0.5, -1.0];
    const NUM_U = U_STEPS.length;

    for (const ch of allChains) {
      const pts = ch.pts;
      const ys = ch.ys;
      const alphas = ch.alphas;
      const normals = ch.normals;
      const n = pts.length;
      if (n < 2) continue;

      const posArr = ch.isSidewalk ? pathPos : roadPos;
      const lift = ch.isSidewalk ? sidewalkLift : roadLift;
      const hw = ch.halfW;
      const batter = ch.isSidewalk ? 0.18 : 0.30;

      // Precompute shared 5-vertex cross-section row at every station `i`
      const rows = new Array(n);
      const groundEdges = new Array(n);

      for (let i = 0; i < n; i++) {
        const cx = pts[i][0], cz = pts[i][1];
        const [nx, nz] = normals[i];
        const alpha = alphas[i];

        // On steep mountain sections (`alpha > 0`), ensure the horizontal deck height `levelY`
        // clears the highest graded terrain point across the cross-section so the uphill bank never clips through!
        let maxMeshAcross = -Infinity;
        const meshH = new Float32Array(NUM_U);
        const wxArr = new Float32Array(NUM_U);
        const wzArr = new Float32Array(NUM_U);

        for (let k = 0; k < NUM_U; k++) {
          const u = U_STEPS[k];
          const wx = cx + nx * (hw * u);
          const wz = cz + nz * (hw * u);
          wxArr[k] = wx;
          wzArr[k] = wz;
          const mh = sampleTerrainY(wx, wz);
          meshH[k] = mh;
          if (mh > maxMeshAcross) maxMeshAcross = mh;
        }

        const levelY = Math.max(ys[i] + lift, maxMeshAcross + lift * 0.85);
        const row = new Array(NUM_U);
        for (let k = 0; k < NUM_U; k++) {
          const projY = Math.max(floorY, meshH[k]) + lift;
          // Blend smoothly between pure terrain surface projection (alpha=0) and horizontal mountain road (alpha=1)
          const vy = projY + (levelY - projY) * alpha;
          row[k] = [wxArr[k], vy, wzArr[k]];
        }
        rows[i] = row;
        groundEdges[i] = [meshH[0], meshH[NUM_U - 1]];
      }

      // Smooth longitudinal vertex heights slightly on steep sections so `maxMeshAcross` never causes micro-ripples
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < n - 1; i++) {
          if (alphas[i] < 0.15) continue;
          const w = alphas[i] * 0.22;
          for (let k = 0; k < NUM_U; k++) {
            const avgY = rows[i - 1][k][1] * 0.5 + rows[i + 1][k][1] * 0.5;
            const minSafeY = sampleTerrainY(rows[i][k][0], rows[i][k][2]) + lift * 0.75;
            rows[i][k][1] = Math.max(minSafeY, rows[i][k][1] * (1 - w * 2) + avgY * (w * 2));
          }
        }
      }

      // Emit continuous shared-vertex triangle strip across all `NUM_U - 1` transverse lanes
      for (let i = 0; i < n - 1; i++) {
        const r0 = rows[i];
        const r1 = rows[i + 1];
        for (let k = 0; k < NUM_U - 1; k++) {
          const a0 = r0[k], b0 = r0[k + 1];
          const a1 = r1[k], b1 = r1[k + 1];
          // Winding so cross(a1 - a0, b0 - a0) points +Y
          pushTri(posArr, a0[0], a0[1], a0[2], a1[0], a1[1], a1[2], b0[0], b0[1], b0[2]);
          pushTri(posArr, b0[0], b0[1], b0[2], a1[0], a1[1], a1[2], b1[0], b1[1], b1[2]);
        }

        // Emit stone retaining wall ONLY on steep mountain road segments (`segAlpha > 0.12`)
        // where the horizontal road edge sits above the mountain slope!
        const segAlpha = Math.max(alphas[i], alphas[i + 1]);
        if (segAlpha > 0.12) {
          const [nx0, nz0] = normals[i];
          const [nx1, nz1] = normals[i + 1];
          const maxDrop = (ch.isSidewalk ? 3.2 : 6.2) * segAlpha;

          // Left edge (k = 0)
          const l0 = r0[0], l1 = r1[0];
          const lg0 = groundEdges[i][0], lg1 = groundEdges[i + 1][0];
          if (l0[1] - lg0 > 0.16 || l1[1] - lg1 > 0.16) {
            const lb0y = Math.max(l0[1] - maxDrop, lg0 - 0.35);
            const lb1y = Math.max(l1[1] - maxDrop, lg1 - 0.35);
            const lb0 = [l0[0] + nx0 * batter, lb0y, l0[2] + nz0 * batter];
            const lb1 = [l1[0] + nx1 * batter, lb1y, l1[2] + nz1 * batter];
            pushRetainingQuad(l0, l1, lb0, lb1, (nx0 + nx1) * 0.5, (nz0 + nz1) * 0.5);
          }

          // Right edge (k = NUM_U - 1)
          const rt0 = r0[NUM_U - 1], rt1 = r1[NUM_U - 1];
          const rg0 = groundEdges[i][1], rg1 = groundEdges[i + 1][1];
          if (rt0[1] - rg0 > 0.16 || rt1[1] - rg1 > 0.16) {
            const rb0y = Math.max(rt0[1] - maxDrop, rg0 - 0.35);
            const rb1y = Math.max(rt1[1] - maxDrop, rg1 - 0.35);
            const rb0 = [rt0[0] - nx0 * batter, rb0y, rt0[2] - nz0 * batter];
            const rb1 = [rt1[0] - nx1 * batter, rb1y, rt1[2] - nz1 * batter];
            pushRetainingQuad(rt0, rt1, rb0, rb1, -(nx0 + nx1) * 0.5, -(nz0 + nz1) * 0.5);
          }
        }
      }
    }

    const toSmoothGeo = (p) => {
      if (!p.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.computeVertexNormals();
      return g;
    };

    const toWallGeo = (p, n) => {
      if (!p.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      return g;
    };

    return {
      roadGeo: toSmoothGeo(roadPos),
      pathGeo: toSmoothGeo(pathPos),
      retainingGeo: toWallGeo(wallPos, wallNorm),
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
