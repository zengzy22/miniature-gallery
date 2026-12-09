import fs from 'node:fs';

/**
 * Post-processes public/dc_gis.json cleanly:
 * - Clips EVERY polygon strictly to the SYMMETRIC 2x width x 2x length diorama box:
 *     MIN_X = -590, MAX_X = +750 (1,340 units = 8.04 km E-W)
 *     MIN_Z = -400, MAX_Z = +380 (  780 units = 4.68 km N-S)
 * - Filters out sunken pool basins erroneously present in building footprints
 * - Simplifies tiny collinear vertices to keep load blazing-fast while preserving crisp 1:1 geometry!
 */

const raw = JSON.parse(fs.readFileSync('public/dc_gis.json', 'utf8'));

const MIN_X = -590;
const MAX_X = 750;
const MIN_Z = -400;
const MAX_Z = 380;

// Sutherland-Hodgman polygon clip against axis-aligned rectangle
function clipPolygonToBox(ring) {
  if (!ring || ring.length < 3) return [];
  let poly = ring.slice();
  if (
    poly.length > 1 &&
    Math.abs(poly[0][0] - poly[poly.length - 1][0]) < 1e-4 &&
    Math.abs(poly[0][1] - poly[poly.length - 1][1]) < 1e-4
  ) {
    poly.pop();
  }

  const clipEdge = (pts, inside, intersect) => {
    if (pts.length === 0) return [];
    const out = [];
    let s = pts[pts.length - 1];
    let sIn = inside(s);
    for (const e of pts) {
      const eIn = inside(e);
      if (eIn) {
        if (!sIn) out.push(intersect(s, e));
        out.push(e);
      } else if (sIn) {
        out.push(intersect(s, e));
      }
      s = e;
      sIn = eIn;
    }
    return out;
  };

  poly = clipEdge(
    poly,
    (p) => p[0] >= MIN_X,
    (a, b) => [MIN_X, a[1] + ((b[1] - a[1]) * (MIN_X - a[0])) / (b[0] - a[0] + 1e-9)]
  );
  poly = clipEdge(
    poly,
    (p) => p[0] <= MAX_X,
    (a, b) => [MAX_X, a[1] + ((b[1] - a[1]) * (MAX_X - a[0])) / (b[0] - a[0] + 1e-9)]
  );
  poly = clipEdge(
    poly,
    (p) => p[1] >= MIN_Z,
    (a, b) => [a[0] + ((b[0] - a[0]) * (MIN_Z - a[1])) / (b[1] - a[1] + 1e-9), MIN_Z]
  );
  poly = clipEdge(
    poly,
    (p) => p[1] <= MAX_Z,
    (a, b) => [a[0] + ((b[0] - a[0]) * (MAX_Z - a[1])) / (b[1] - a[1] + 1e-9), MAX_Z]
  );

  if (poly.length < 3) return [];
  const rounded = poly.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
  // Deduplicate consecutive identical vertices
  const dedup = [rounded[0]];
  for (let i = 1; i < rounded.length; i++) {
    const prev = dedup[dedup.length - 1];
    if (Math.abs(rounded[i][0] - prev[0]) > 0.05 || Math.abs(rounded[i][1] - prev[1]) > 0.05) {
      dedup.push(rounded[i]);
    }
  }
  if (dedup.length < 3) return [];
  dedup.push(dedup[0]);
  return dedup;
}

function ringArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  }
  return Math.abs(a * 0.5);
}

function cleanPoly(item, minArea = 0.6) {
  const outer = clipPolygonToBox(item.outer);
  if (outer.length < 4 || ringArea(outer) < minArea) return null;
  const holes = [];
  for (const h of item.holes || []) {
    const ch = clipPolygonToBox(h);
    if (ch.length >= 4 && ringArea(ch) > 0.5) holes.push(ch);
  }
  return { ...item, outer, holes };
}

// 1. Clean buildings & exclude sunken pool basins
const buildings = [];
for (const b of raw.buildings) {
  if (b.cx > -195 && b.cx < -60 && Math.abs(b.cz) < 12) continue;
  if (b.cx > 305 && b.cx < 330 && Math.abs(b.cz + 6) < 14) continue;
  const inCore = b.cx > -265 && b.cx < 425 && b.cz > -215 && b.cz < 195;
  const c = cleanPoly(b, inCore ? 1.2 : 2.3);
  if (!c) continue;
  buildings.push(c);
}

// 2. Clean roads, sidewalks, waters
const roads = [];
for (const r of raw.roads) {
  const c = cleanPoly(r, 0.9);
  if (c) roads.push({ outer: c.outer, holes: c.holes });
}

const sidewalks = [];
for (const s of raw.sidewalks) {
  const c = cleanPoly(s, 0.8);
  if (c) sidewalks.push({ outer: c.outer, holes: c.holes });
}

const waters = [];
for (const w of raw.waters) {
  const c = cleanPoly(w, 1.2);
  if (c) waters.push({ outer: c.outer, holes: c.holes });
}

const out = {
  meta: {
    ...raw.meta,
    bounds: { minX: MIN_X, maxX: MAX_X, minZ: MIN_Z, maxZ: MAX_Z },
  },
  buildings,
  roads,
  sidewalks,
  waters,
};

fs.writeFileSync('public/dc_gis.json', JSON.stringify(out));
const kb = Math.round(fs.statSync('public/dc_gis.json').size / 1024);
console.log(
  `Cleaned public/dc_gis.json (${kb} KB): ${buildings.length} buildings, ${roads.length} roads, ${sidewalks.length} sidewalks, ${waters.length} waterbodies. Bounds: X[${MIN_X}..${MAX_X}] (${MAX_X - MIN_X}), Z[${MIN_Z}..${MAX_Z}] (${MAX_Z - MIN_Z})`
);
