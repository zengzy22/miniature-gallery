import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Fetches 100% real open-source 3D Mountain DEM (AWS Terrarium z=13, ~19m/px!) +
 * 1:1 OpenStreetMap Badaling Great Wall vectors (wall polylines, watchtowers, cableways,
 * roads, walkways, buildings, water, named landmarks) centered at Badaling Guancheng & North/South Wall.
 *
 * Local Three.js scale: 1 unit = 6 real meters (+X = East, +Z = South, +Y = Up).
 * Symmetrical bounds: X[-320..+320] (3,840m E-W), Z[-250..+250] (3,000m N-S).
 */

const ORIGIN_LAT = 40.3558;
const ORIGIN_LON = 116.0075;
const M_PER_LAT = 111045.0;
const M_PER_LON = 111320.0 * Math.cos((ORIGIN_LAT * Math.PI) / 180);
const SCALE = 1 / 6.0; // 1 unit = 6 real meters

const MIN_X = -320;
const MAX_X = 320;
const MIN_Z = -250;
const MAX_Z = 250;

const dLon = ((MAX_X - MIN_X) * 0.52 / SCALE) / M_PER_LON;
const dLat = ((MAX_Z - MIN_Z) * 0.52 / SCALE) / M_PER_LAT;
const S = ORIGIN_LAT - dLat;
const N = ORIGIN_LAT + dLat;
const W = ORIGIN_LON - dLon;
const E = ORIGIN_LON + dLon;

function project(lon, lat) {
  const x = (lon - ORIGIN_LON) * M_PER_LON * SCALE;
  const z = -(lat - ORIGIN_LAT) * M_PER_LAT * SCALE;
  return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
}

function unproject(x, z) {
  const lon = ORIGIN_LON + (x / SCALE) / M_PER_LON;
  const lat = ORIGIN_LAT - (z / SCALE) / M_PER_LAT;
  return [lon, lat];
}

/**
 * Pure zero-dependency PNG decoder (supports standard 8-bit RGB/RGBA non-interlaced Terrarium DEM tiles!)
 */
function decodePngRgb(buf) {
  let pos = 8; // skip 8-byte PNG signature
  let width = 0, height = 0, colorType = 2;
  const idatChunks = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const out = new Uint8Array(width * height * bpp);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  let inOff = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[inOff++];
    const rowOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[inOff++];
      const a = x >= bpp ? out[rowOff + x - bpp] : 0;
      const b = y > 0 ? out[rowOff - stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[rowOff - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 255;
      else if (filter === 2) recon = (val + b) & 255;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 255;
      out[rowOff + x] = recon;
    }
  }
  return { width, height, bpp, data: out };
}

function lonLatToTilePixel(lon, lat, z) {
  const n = 1 << z;
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tx = Math.floor(xFloat);
  const ty = Math.floor(yFloat);
  const px = Math.min(255, Math.max(0, Math.floor((xFloat - tx) * 256)));
  const py = Math.min(255, Math.max(0, Math.floor((yFloat - ty) * 256)));
  return { tx, ty, px, py };
}

async function fetchTerrariumDem(cols = 128, rows = 100, zoom = 13) {
  console.log(`Downloading AWS Terrarium 3D DEM tiles (z=${zoom}) for Badaling mountains...`);
  const tl = lonLatToTilePixel(W, N, zoom);
  const br = lonLatToTilePixel(E, S, zoom);
  const tiles = new Map();

  for (let ty = tl.ty; ty <= br.ty; ty++) {
    for (let tx = tl.tx; tx <= br.tx; tx++) {
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${tx}/${ty}.png`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Terrarium HTTP ${res.status} on ${url}`);
      const ab = await res.arrayBuffer();
      const png = decodePngRgb(Buffer.from(ab));
      tiles.set(`${tx},${ty}`, png);
      console.log(`  Tile ${zoom}/${tx}/${ty} decoded (${png.width}x${png.height})`);
    }
  }

  const grid = new Array(cols * rows).fill(0);
  let minElevM = Infinity;
  let maxElevM = -Infinity;

  for (let r = 0; r < rows; r++) {
    const z = MIN_Z + (r / (rows - 1)) * (MAX_Z - MIN_Z);
    for (let c = 0; c < cols; c++) {
      const x = MIN_X + (c / (cols - 1)) * (MAX_X - MIN_X);
      const [lon, lat] = unproject(x, z);
      const tp = lonLatToTilePixel(lon, lat, zoom);
      const png = tiles.get(`${tp.tx},${tp.ty}`);
      let elevM = 600;
      if (png) {
        const idx = (tp.py * png.width + tp.px) * png.bpp;
        const R = png.data[idx];
        const G = png.data[idx + 1];
        const B = png.data[idx + 2];
        elevM = R * 256 + G + B / 256 - 32768;
      }
      elevM = Math.round(elevM * 10) / 10;
      grid[r * cols + c] = elevM;
      if (elevM < minElevM) minElevM = elevM;
      if (elevM > maxElevM) maxElevM = elevM;
    }
  }

  // Light 1-pass Gaussian smoothing to remove tiny 30m staircase artifacts while keeping sharp mountain ridges!
  const smooth = grid.slice();
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const i = r * cols + c;
      const val =
        grid[i] * 0.44 +
        (grid[i - 1] + grid[i + 1] + grid[i - cols] + grid[i + cols]) * 0.1 +
        (grid[i - cols - 1] + grid[i - cols + 1] + grid[i + cols - 1] + grid[i + cols + 1]) * 0.04;
      smooth[i] = Math.round(val * 10) / 10;
    }
  }

  console.log(`  DEM ready (${cols}x${rows}): min=${minElevM}m, max=${maxElevM}m, vertical relief=${(maxElevM - minElevM).toFixed(1)}m!`);
  return {
    cols,
    rows,
    minElevM,
    maxElevM,
    verticalScale: 1.0, // True 1:1 mountainous relief (Badaling already has ~350m dramatic relief!)
    grid: smooth,
  };
}

async function queryOverpassSingle(ql, label) {
  const mirrors = [
    'https://overpass.openstreetmap.fr/api/interpreter',
    'https://overpass-api.de/api/interpreter',
  ];
  for (const url of mirrors) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 30000);
      try {
        console.log(`Querying OSM [${label}] (${new URL(url).hostname}, try ${attempt + 1})...`);
        const res = await fetch(url, {
          method: 'POST',
          body: `data=${encodeURIComponent(ql)}`,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            Accept: 'application/json, */*',
            'User-Agent': 'BadalingDiorama/1.0',
          },
          signal: ctrl.signal,
        });
        clearTimeout(tid);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text.trim().startsWith('{')) throw new Error('Non-JSON response');
        const data = JSON.parse(text);
        if (data && Array.isArray(data.elements)) {
          console.log(`  OSM [${label}] OK: ${data.elements.length} elements`);
          return data.elements;
        }
      } catch (e) {
        clearTimeout(tid);
        console.warn(`  OSM [${label}] warn (${new URL(url).hostname}): ${e.message}`);
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
  }
  return [];
}

async function fetchOsmBadaling() {
  // Split into 2 compact fast queries so Overpass responds in seconds without timeout!
  const qWall = `[out:json][timeout:25];
(
  way["historic"](${S},${W},${N},${E});
  way["barrier"="city_wall"](${S},${W},${N},${E});
  way["barrier"="wall"](${S},${W},${N},${E});
  way["man_made"="fortification"](${S},${W},${N},${E});
  way["aerialway"](${S},${W},${N},${E});
  node["historic"](${S},${W},${N},${E});
  node["man_made"="tower"](${S},${W},${N},${E});
  node["tourism"]["name"](${S},${W},${N},${E});
);
out body; >; out skel qt;`;

  const qInfra = `[out:json][timeout:25];
(
  way["building"](${S},${W},${N},${E});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|pedestrian|footway)$"](${S},${W},${N},${E});
  way["natural"="water"](${S},${W},${N},${E});
);
out body; >; out skel qt;`;

  const elA = await queryOverpassSingle(qWall, 'GreatWall+Towers+Cableways');
  const elB = await queryOverpassSingle(qInfra, 'Roads+Buildings+Water');
  if (elA.length === 0 && elB.length === 0) throw new Error('Both split Overpass queries returned empty');
  return elA.concat(elB);
}

function ringArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return Math.abs(a * 0.5);
}

function clipPolygonToBox(ring) {
  if (!ring || ring.length < 3) return [];
  let poly = ring.slice();
  if (poly.length > 1 && Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 1e-3) {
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
  poly = clipEdge(poly, (p) => p[0] >= MIN_X, (a, b) => [MIN_X, a[1] + ((b[1] - a[1]) * (MIN_X - a[0])) / (b[0] - a[0] + 1e-9)]);
  poly = clipEdge(poly, (p) => p[0] <= MAX_X, (a, b) => [MAX_X, a[1] + ((b[1] - a[1]) * (MAX_X - a[0])) / (b[0] - a[0] + 1e-9)]);
  poly = clipEdge(poly, (p) => p[1] >= MIN_Z, (a, b) => [a[0] + ((b[0] - a[0]) * (MIN_Z - a[1])) / (b[1] - a[1] + 1e-9), MIN_Z]);
  poly = clipEdge(poly, (p) => p[1] <= MAX_Z, (a, b) => [a[0] + ((b[0] - a[0]) * (MAX_Z - a[1])) / (b[1] - a[1] + 1e-9), MAX_Z]);
  if (poly.length < 3) return [];
  const res = poly.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
  res.push(res[0]);
  return res;
}

function bufferPolyline(pts, halfW) {
  if (!pts || pts.length < 2 || halfW <= 0) return [];
  const left = [];
  const right = [];
  for (let i = 0; i < pts.length; i++) {
    const pPrev = pts[Math.max(0, i - 1)];
    const pCur = pts[i];
    const pNext = pts[Math.min(pts.length - 1, i + 1)];
    const dx = pNext[0] - pPrev[0];
    const dz = pNext[1] - pPrev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    left.push([pCur[0] + nx * halfW, pCur[1] + nz * halfW]);
    right.push([pCur[0] - nx * halfW, pCur[1] - nz * halfW]);
  }
  const ring = left.concat(right.reverse());
  ring.push(ring[0]);
  return clipPolygonToBox(ring);
}

function clipPolyline(pts) {
  const out = [];
  for (const [x, z] of pts) {
    if (x >= MIN_X - 8 && x <= MAX_X + 8 && z >= MIN_Z - 8 && z <= MAX_Z + 8) {
      out.push([
        Math.round(Math.max(MIN_X, Math.min(MAX_X, x)) * 100) / 100,
        Math.round(Math.max(MIN_Z, Math.min(MAX_Z, z)) * 100) / 100,
      ]);
    }
  }
  return out;
}

const ROAD_WIDTHS = {
  motorway: [1.9, 0.0],
  trunk: [1.65, 0.0],
  primary: [1.35, 0.45],
  secondary: [1.05, 0.4],
  tertiary: [0.85, 0.35],
  unclassified: [0.72, 0.3],
  residential: [0.68, 0.3],
  service: [0.58, 0.25],
  pedestrian: [0.0, 0.55],
  footway: [0.0, 0.36],
  steps: [0.0, 0.34],
  path: [0.0, 0.3],
};

async function main() {
  const [elevation, elements] = await Promise.all([fetchTerrariumDem(128, 100, 13), fetchOsmBadaling()]);

  const nodes = new Map();
  for (const el of elements) {
    if (el.type === 'node') nodes.set(el.id, el);
  }

  const wallSegments = [];
  const watchtowers = [];
  const cableways = [];
  const buildings = [];
  const roads = [];
  const sidewalks = [];
  const waters = [];
  const landmarks = [];
  const seenTowerKeys = new Set();
  const seenNames = new Set();

  // Extract watchtower & landmark nodes first
  for (const el of elements) {
    if (el.type !== 'node') continue;
    const tags = el.tags || {};
    const name = tags['name:zh'] || tags.name || '';
    const [x, z] = project(el.lon, el.lat);
    if (x < MIN_X + 6 || x > MAX_X - 6 || z < MIN_Z + 6 || z > MAX_Z - 6) continue;

    const isTower =
      tags.man_made === 'tower' ||
      tags.historic === 'tower' ||
      tags.historic === 'castle' ||
      tags.historic === 'fort' ||
      /[南北][一二三四五六七八九十0-9]+楼|敌楼|烽火台|好汉坡|关城|望京/.test(name);

    if (isTower) {
      const k = `${Math.round(x / 3)},${Math.round(z / 3)}`;
      if (!seenTowerKeys.has(k)) {
        seenTowerKeys.add(k);
        const major = /北八|北四|北一|南四|南一|关城|好汉/.test(name);
        watchtowers.push({ x, z, name, major });
      }
    }

    if (name && (tags.tourism || tags.historic || isTower) && !seenNames.has(name)) {
      seenNames.add(name);
      landmarks.push({
        name,
        x,
        z,
        h: isTower ? 7.0 : 5.5,
        icon: isTower ? 'tower' : tags.tourism === 'museum' ? 'museum' : 'arch',
        priority: /北八|好汉|关城|北四|南四|北一|博物馆/.test(name) ? 92 : 76,
        hero: /北八|好汉|关城|北四|南四/.test(name),
      });
    }
  }

  // Extract ways: Great Wall polylines, cableways, buildings, roads, sidewalks, water
  for (const el of elements) {
    if (el.type !== 'way') continue;
    const tags = el.tags || {};
    const name = tags['name:zh'] || tags.name || '';
    const pts = [];
    for (const nid of el.nodes || []) {
      const n = nodes.get(nid);
      if (n) pts.push(project(n.lon, n.lat));
    }
    if (pts.length < 2) continue;

    const isGreatWall =
      tags.barrier === 'city_wall' ||
      tags.historic === 'citywalls' ||
      tags.historic === 'fortification' ||
      tags.man_made === 'fortification' ||
      (/长城|Great Wall/.test(name) && !tags.building && !tags.aerialway && tags.highway !== 'motorway' && tags.highway !== 'primary' && tags.highway !== 'secondary');

    if (isGreatWall) {
      const clipped = clipPolyline(pts);
      if (clipped.length >= 2) {
        wallSegments.push({ name, pts: clipped, isMain: /八达岭|长城|Great Wall/.test(name) || tags.barrier === 'city_wall' || tags.historic === 'citywalls' });
      }
      continue;
    }

    if (tags.aerialway) {
      const clipped = clipPolyline(pts);
      if (clipped.length >= 2) cableways.push({ name, kind: tags.aerialway, pts: clipped });
      continue;
    }

    if (tags.building && pts.length >= 4) {
      const outer = clipPolygonToBox(pts);
      const area = outer.length >= 4 ? ringArea(outer) : 0;
      if (area < 0.8) continue;
      let cx = 0, cz = 0;
      for (let i = 0; i < outer.length - 1; i++) { cx += outer[i][0]; cz += outer[i][1]; }
      cx = Math.round((cx / (outer.length - 1)) * 10) / 10;
      cz = Math.round((cz / (outer.length - 1)) * 10) / 10;

      // Check if building polygon is actually a Great Wall watchtower!
      if (/[南北][一二三四五六七八九十0-9]+楼|敌楼|烽火台|关城|箭楼/.test(name) || tags.historic === 'tower' || tags.man_made === 'tower') {
        const k = `${Math.round(cx / 3)},${Math.round(cz / 3)}`;
        if (!seenTowerKeys.has(k)) {
          seenTowerKeys.add(k);
          watchtowers.push({ x: cx, z: cz, name, major: /北八|北四|北一|南四|关城/.test(name) });
        }
        continue;
      }

      const lvls = parseFloat(tags['building:levels'] || '') || 0;
      const hM = lvls > 0 ? lvls * 3.8 : area > 60 ? 13 : area > 20 ? 10 : 7.5;
      buildings.push({
        cx, cz,
        area: Math.round(area * 10) / 10,
        h: Math.round(hM * SCALE * 100) / 100,
        name,
        outer,
        holes: [],
      });
      if (name && !seenNames.has(name) && area > 15) {
        seenNames.add(name);
        landmarks.push({ name, x: cx, z: cz, h: hM * SCALE + 3.2, icon: /博物/.test(name) ? 'museum' : 'gov', priority: /博物|缆车|索道/.test(name) ? 84 : 70 });
      }
      continue;
    }

    if (tags.highway && ROAD_WIDTHS[tags.highway]) {
      // Footways that ARE on top of the Great Wall often have name containing 长城 or footway overlapping wall -> still keep scenic trails!
      const [roadHW, walkExtra] = ROAD_WIDTHS[tags.highway];
      if (roadHW > 0) {
        const rp = bufferPolyline(pts, roadHW);
        if (rp.length >= 4 && ringArea(rp) > 0.7) roads.push({ outer: rp, holes: [], cls: tags.highway });
        if (walkExtra > 0) {
          const sp = bufferPolyline(pts, roadHW + walkExtra);
          if (sp.length >= 4 && ringArea(sp) > 0.8) sidewalks.push({ outer: sp, holes: [] });
        }
      } else if (walkExtra > 0 && !/长城|Great Wall/.test(name)) {
        const sp = bufferPolyline(pts, walkExtra);
        if (sp.length >= 4 && ringArea(sp) > 0.5) sidewalks.push({ outer: sp, holes: [] });
      }
      continue;
    }

    if (tags.natural === 'water' && pts.length >= 4) {
      const outer = clipPolygonToBox(pts);
      if (outer.length >= 4 && ringArea(outer) > 0.8) waters.push({ outer, holes: [] });
    }
  }

  const payload = {
    meta: {
      city: 'Badaling Great Wall',
      originLat: ORIGIN_LAT,
      originLon: ORIGIN_LON,
      metersPerUnit: 6.0,
      bounds: { minX: MIN_X, maxX: MAX_X, minZ: MIN_Z, maxZ: MAX_Z },
      elevation,
    },
    wallSegments,
    watchtowers,
    cableways,
    buildings,
    roads,
    sidewalks,
    waters,
    landmarks,
  };

  const outPath = path.resolve('/Users/z.ai/Documents/antigravity/3d/badaling/public/badaling_gis.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(
    `\nSUCCESS! Saved ${outPath} (${kb} KB):\n` +
    `  wallSegments: ${wallSegments.length}, watchtowers: ${watchtowers.length}, cableways: ${cableways.length}\n` +
    `  buildings: ${buildings.length}, roads: ${roads.length}, sidewalks: ${sidewalks.length}, waters: ${waters.length}, landmarks: ${landmarks.length}`
  );
  console.log('Sample watchtowers:', watchtowers.slice(0, 15).map((t) => `${t.name || 'tower'}(${t.x.toFixed(0)},${t.z.toFixed(0)})`).join(', '));
  console.log('Sample landmarks:', landmarks.slice(0, 15).map((l) => `${l.name}(${l.x.toFixed(0)},${l.z.toFixed(0)})`).join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
