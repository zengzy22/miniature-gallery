import fs from 'node:fs';
import path from 'node:path';

/**
 * Fetches 100% official 1:1 Washington D.C. (DC OCTO 2023) + Arlington County VA GIS survey data
 * across a SYMMETRICALLY 2x width x 2x length (4x total area!) expanded metropolitan bounding box:
 *   World bounds: x in [-590 .. +750] (1,340 units = 8.04 km E-W), z in [-400 .. +380] (780 units = 4.68 km N-S)
 *   Centered identically at (80, -10) -> expanded equally in North, South, East, and West!
 *
 * Projected to local Three.js units centered at Washington Monument (38.889484 N, -77.035279 W):
 *   +X = East, +Z = South, +Y = Up, 1 unit = 6 meters.
 */

const ORIGIN_LAT = 38.889484;
const ORIGIN_LON = -77.035279;
const M_PER_LAT = 111015.0;
const M_PER_LON = 111320.0 * Math.cos((ORIGIN_LAT * Math.PI) / 180);
const SCALE = 1 / 6.0; // 1 Three.js world unit = 6 real meters

// Symmetrical 2x W x 2x L envelope around (80, -10) with small margin before exact box clip:
//   x=-590..750  -> lon -77.0772 .. -76.9822
//   z=-400..380  -> lat  38.8682 ..  38.9118
const XMIN = -77.0772;
const YMIN = 38.8682;
const XMAX = -76.9822;
const YMAX = 38.9118;

function project(lon, lat) {
  const x = (lon - ORIGIN_LON) * M_PER_LON * SCALE;
  const z = -(lat - ORIGIN_LAT) * M_PER_LAT * SCALE;
  return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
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

function simplifyRing(pts, eps) {
  if (pts.length <= 4) return pts;
  const closed =
    Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-4 &&
    Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-4;
  const open = closed ? pts.slice(0, -1) : pts.slice();

  function rdp(arr) {
    if (arr.length <= 2) return arr;
    let maxD = 0;
    let idx = 0;
    const [x1, y1] = arr[0];
    const [x2, y2] = arr[arr.length - 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    for (let i = 1; i < arr.length - 1; i++) {
      const [px, py] = arr[i];
      let d;
      if (lenSq < 1e-9) d = Math.hypot(px - x1, py - y1);
      else {
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      }
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > eps) {
      const l = rdp(arr.slice(0, idx + 1));
      const r = rdp(arr.slice(idx));
      return l.slice(0, -1).concat(r);
    }
    return [arr[0], arr[arr.length - 1]];
  }

  let farIdx = 0;
  let farD = -1;
  for (let i = 1; i < open.length; i++) {
    const d = Math.hypot(open[i][0] - open[0][0], open[i][1] - open[0][1]);
    if (d > farD) {
      farD = d;
      farIdx = i;
    }
  }
  const half1 = rdp(open.slice(0, farIdx + 1));
  const half2 = rdp(open.slice(farIdx).concat([open[0]]));
  const res = half1.slice(0, -1).concat(half2);
  return res.length >= 4 ? res : pts;
}

function parseEsriRings(esriGeom, eps, minArea = 0.5) {
  if (!esriGeom || !esriGeom.rings || esriGeom.rings.length === 0) return [];
  const rings = [];
  for (const rawRing of esriGeom.rings) {
    if (!rawRing || rawRing.length < 4) continue;
    const proj = simplifyRing(
      rawRing.map(([lon, lat]) => project(lon, lat)),
      eps
    );
    const area = Math.abs(signedArea(proj));
    if (proj.length < 4 || area < minArea * 0.45) continue;
    let cx = 0, cz = 0;
    for (let i = 0; i < proj.length - 1; i++) {
      cx += proj[i][0];
      cz += proj[i][1];
    }
    cx /= proj.length - 1;
    cz /= proj.length - 1;
    rings.push({ pts: proj, area, cx, cz });
  }

  rings.sort((a, b) => b.area - a.area);
  const outers = [];
  const usedAsHole = new Set();

  for (let i = 0; i < rings.length; i++) {
    if (usedAsHole.has(i)) continue;
    const r = rings[i];
    if (r.area < minArea) continue;
    const holes = [];
    for (let j = i + 1; j < rings.length; j++) {
      if (usedAsHole.has(j)) continue;
      const testPt = rings[j].pts[0];
      if (pointInRing(testPt[0], testPt[1], r.pts)) {
        holes.push(rings[j].pts);
        usedAsHole.add(j);
      }
    }
    outers.push({ outer: r.pts, holes, area: r.area, cx: r.cx, cz: r.cz });
  }

  return outers;
}

async function fetchLayerBox(baseUrl, box, outFields, maxFeatures = 12000, maxAllowableOffset = 0, pageSize = 1000) {
  const all = [];
  let offset = 0;
  const label = baseUrl.split('/').slice(-3).join('/');

  while (all.length < maxFeatures) {
    const params = new URLSearchParams({
      where: '1=1',
      geometry: `${box[0]},${box[1]},${box[2]},${box[3]}`,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields,
      outSR: '4326',
      f: 'json',
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
    });
    if (maxAllowableOffset > 0) {
      params.set('maxAllowableOffset', String(maxAllowableOffset));
    }

    const url = `${baseUrl}/query?${params.toString()}`;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 35000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(tid);
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${baseUrl}`);
    const data = await res.json();
    if (data.error) throw new Error(`ArcGIS error on ${label}: ${data.error.message}`);
    const feats = data.features || [];
    all.push(...feats);
    console.log(`  ${label} +${feats.length} (total ${all.length})`);
    if (!data.exceededTransferLimit || feats.length === 0) break;
    offset += feats.length;
  }
  return all;
}

async function fetchLayerTiled(baseUrl, outFields, maxPerTile, maxAllowableOffset, nx = 2, ny = 2, pageSize = 1000) {
  const seen = new Set();
  const merged = [];
  const dx = (XMAX - XMIN) / nx;
  const dy = (YMAX - YMIN) / ny;

  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const box = [
        XMIN + ix * dx,
        YMIN + iy * dy,
        XMIN + (ix + 1) * dx,
        YMIN + (iy + 1) * dy,
      ];
      const feats = await fetchLayerBox(baseUrl, box, outFields, maxPerTile, maxAllowableOffset, pageSize);
      for (const f of feats) {
        const oid = f.attributes?.OBJECTID ?? f.attributes?.FID ?? null;
        if (oid !== null) {
          if (seen.has(oid)) continue;
          seen.add(oid);
        }
        merged.push(f);
      }
    }
  }
  return merged;
}

async function main() {
  console.log('Downloading SYMMETRIC 2x W x 2x L (4x area!) 1:1 Washington D.C. + Arlington VA GIS survey...');

  const fullBox = [XMIN, YMIN, XMAX, YMAX];
  // Arlington VA sits cleanly on the West/SW side of the Potomac River (lon < -77.032)
  const arlBox = [XMIN, YMIN, -77.030, YMAX];

  // 1. DC OCTO 2023 Layers (tiled 2x2 so we get complete coverage across ALL 4 directions!)
  const [dcBldgFeats, dcRoofFeats, dcRoadFeats, dcWalkFeats, dcWaterFeats] = await Promise.all([
    fetchLayerTiled(
      'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Planimetrics_2023/MapServer/1',
      'OBJECTID,DESCRIPTION,FEATURECODE',
      6000,
      0.000012,
      2,
      2,
      1000
    ),
    fetchLayerTiled(
      'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Facility_and_Structure_WebMercator/MapServer/13',
      'OBJECTID,HOUSE_HEIGHT,SLOPE_MEAN',
      4500,
      0.00002,
      2,
      2,
      1000
    ),
    fetchLayerTiled(
      'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Planimetrics_2023/MapServer/10',
      'OBJECTID,DESCRIPTION',
      4500,
      0.000016,
      2,
      2,
      1000
    ),
    fetchLayerTiled(
      'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Planimetrics_2023/MapServer/11',
      'OBJECTID,DESCRIPTION',
      4500,
      0.000022,
      2,
      2,
      1000
    ),
    fetchLayerBox(
      'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Planimetrics_2023/MapServer/14',
      fullBox,
      'OBJECTID,DESCRIPTION',
      2000,
      0.00002,
      1000
    ),
  ]);

  // 2. Arlington County VA Official GIS Layers (Pentagon, Rosslyn, Arlington Cemetery, Potomac Bridges!)
  console.log('Downloading Arlington County VA GIS layers (Pentagon / Rosslyn / Arlington)...');
  const [arlHeightFeats, arlRoadFeats, arlBridgeFeats] = await Promise.all([
    fetchLayerBox(
      'https://arlgis.arlingtonva.us/arcgis/rest/services/Open_Data/od_Building_Height_Polygons/MapServer/0',
      arlBox,
      'OBJECTID,Est_Building_Height_ft,TYPE',
      8000,
      0.000016,
      1500
    ).catch((e) => {
      console.warn('Arlington heights warn:', e.message);
      return [];
    }),
    fetchLayerBox(
      'https://arlgis.arlingtonva.us/arcgis/rest/services/Open_Data/od_Road_Polygons/MapServer/0',
      arlBox,
      'OBJECTID',
      5000,
      0.00002,
      1500
    ).catch((e) => {
      console.warn('Arlington roads warn:', e.message);
      return [];
    }),
    fetchLayerBox(
      'https://arlgis.arlingtonva.us/arcgis/rest/services/Open_Data/od_Bridges_Polygons/MapServer/0',
      arlBox,
      'OBJECTID,BridgeName',
      500,
      0.000016,
      500
    ).catch((e) => {
      console.warn('Arlington bridges warn:', e.message);
      return [];
    }),
  ]);

  // Build spatial grid lookup for DC 3D roof heights (fast O(1) lookup instead of O(N^2)!)
  const roofGrid = new Map();
  const rCell = 25;
  let roofCount = 0;
  for (const f of dcRoofFeats) {
    const a = f.attributes || {};
    const hM = Number(a.HOUSE_HEIGHT) || 0;
    const slopeMean = Number(a.SLOPE_MEAN) || 0;
    if (hM < 2.5 || hM > 110) continue;
    const polys = parseEsriRings(f.geometry, 0.28, 0.8);
    for (const p of polys) {
      const item = { cx: p.cx, cz: p.cz, hM, slopeMean, outer: p.outer };
      const k = `${Math.floor(p.cx / rCell)},${Math.floor(p.cz / rCell)}`;
      if (!roofGrid.has(k)) roofGrid.set(k, []);
      roofGrid.get(k).push(item);
      roofCount++;
    }
  }

  function lookupHeightAndSlope(cx, cz, outer) {
    const gx = Math.floor(cx / rCell);
    const gz = Math.floor(cz / rCell);
    let best = null;
    let bestDist = 9.0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = roofGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          const d = Math.hypot(r.cx - cx, r.cz - cz);
          if (d < bestDist) {
            bestDist = d;
            best = r;
          }
        }
      }
    }
    if (!best) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = roofGrid.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (Math.abs(r.cx - cx) < 28 && Math.abs(r.cz - cz) < 28 && pointInRing(r.cx, r.cz, outer)) {
              if (!best || r.hM > best.hM) best = r;
            }
          }
        }
      }
    }
    return best;
  }

  // Process DC Buildings
  const buildings = [];
  for (const f of dcBldgFeats) {
    const polys = parseEsriRings(f.geometry, 0.18, 0.8);
    for (const p of polys) {
      if (Math.hypot(p.cx, p.cz) < 7.0) continue; // Hero Washington Monument
      const inCore = p.cx > -265 && p.cx < 425 && p.cz > -215 && p.cz < 195;
      if (p.area < (inCore ? 1.1 : 2.2)) continue;

      const match = lookupHeightAndSlope(p.cx, p.cz, p.outer);
      let hM = match ? match.hM : p.area > 35 ? 26 : p.area > 12 ? 18 : 11;
      hM = Math.max(4.5, Math.min(82, hM));
      const slope = match ? Math.round(match.slopeMean * 10) / 10 : 0;

      buildings.push({
        cx: Math.round(p.cx * 10) / 10,
        cz: Math.round(p.cz * 10) / 10,
        area: Math.round(p.area * 10) / 10,
        h: Math.round(hM * SCALE * 100) / 100,
        slope,
        outer: p.outer,
        holes: p.holes,
      });
    }
  }

  // Process Arlington VA Buildings (with real measured heights from Est_Building_Height_ft!)
  let arlBldgCount = 0;
  for (const f of arlHeightFeats) {
    const a = f.attributes || {};
    const hFt = Number(a.Est_Building_Height_ft) || 0;
    const polys = parseEsriRings(f.geometry, 0.22, 1.8);
    for (const p of polys) {
      if (p.area < 2.2) continue;
      let hM = hFt > 8 ? hFt * 0.3048 : p.area > 40 ? 24 : 12;
      // Rosslyn has real high-rise towers (~85-115m); Pentagon is ~24m!
      hM = Math.max(5.0, Math.min(115, hM));
      buildings.push({
        cx: Math.round(p.cx * 10) / 10,
        cz: Math.round(p.cz * 10) / 10,
        area: Math.round(p.area * 10) / 10,
        h: Math.round(hM * SCALE * 100) / 100,
        slope: 0,
        outer: p.outer,
        holes: p.holes,
      });
      arlBldgCount++;
    }
  }

  // Process Roads (DC + Arlington Roads + Bridges!)
  const roads = [];
  for (const f of dcRoadFeats) {
    const polys = parseEsriRings(f.geometry, 0.2, 0.8);
    for (const p of polys) roads.push({ outer: p.outer, holes: p.holes });
  }
  for (const f of arlRoadFeats) {
    const polys = parseEsriRings(f.geometry, 0.24, 1.0);
    for (const p of polys) roads.push({ outer: p.outer, holes: p.holes });
  }
  for (const f of arlBridgeFeats) {
    const polys = parseEsriRings(f.geometry, 0.2, 0.8);
    for (const p of polys) roads.push({ outer: p.outer, holes: p.holes });
  }

  // Process Sidewalks
  const sidewalks = [];
  for (const f of dcWalkFeats) {
    const polys = parseEsriRings(f.geometry, 0.22, 0.8);
    for (const p of polys) sidewalks.push({ outer: p.outer, holes: p.holes });
  }

  // Process Waterbodies (Potomac River, Washington Channel, Tidal Basin, Reflecting Pool, Constitution Gardens!)
  const waters = [];
  for (const f of dcWaterFeats) {
    const polys = parseEsriRings(f.geometry, 0.24, 0.8);
    for (const p of polys) waters.push({ outer: p.outer, holes: p.holes });
  }

  const outDir = path.resolve('public');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'dc_gis.json');
  const payload = {
    meta: { originLat: ORIGIN_LAT, originLon: ORIGIN_LON, metersPerUnit: 6.0 },
    buildings,
    roads,
    sidewalks,
    waters,
  };
  fs.writeFileSync(outPath, JSON.stringify(payload));
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(
    `SUCCESS! Saved ${outPath} (${kb} KB): ${buildings.length} buildings (DC + ${arlBldgCount} Arlington, ${roofCount} DC 3D roofs), ${roads.length} roads, ${sidewalks.length} sidewalks, ${waters.length} waters.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
