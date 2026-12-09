import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import topology from './land-110m.json';

/**
 * Generates high-precision cartographic & sculptural relief data for the
 * Handcrafted Low-Poly Miniature Diorama Globe:
 *  - `landMap`: 2048×1024 painterly matte clay/paper biome albedo + contour terraces + film grain
 *  - `oceanShelfMap`: smooth coastal distance / shallow-water shelf mask for custom ocean GLSL shader
 *  - `nightLightsMap`: warm golden amber urban clusters across major populated continents (for Night Observatory mood)
 *  - `heightGrid` (`Float32Array` 512×256) + `sampleElevation(latRad, lonRad)` & `sampleBiome(latRad, lonRad)`:
 *      used to physically displace 3D continent vertices AND scatter 950+ instanced miniature low-poly trees!
 */

function landPath(width, height) {
  const { scale, translate } = topology.transform;
  const arcs = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [
        ((x * scale[0] + translate[0] + 180) / 360) * width,
        ((90 - (y * scale[1] + translate[1])) / 180) * height,
      ];
    });
  });

  const land = new Path2D();
  const coastline = new Path2D();
  for (const { type, arcs: indices } of topology.objects.land.geometries) {
    for (const polygon of type === 'MultiPolygon' ? indices : [indices]) {
      for (const ring of polygon) {
        const points = [];
        let previousX;
        for (const index of ring) {
          const arc = index < 0 ? arcs[~index].slice().reverse() : arcs[index];
          for (const [rawX, y] of arc) {
            const x =
              previousX === undefined
                ? rawX
                : rawX + Math.round((previousX - rawX) / width) * width;
            points.push([x, y]);
            previousX = x;
          }
        }
        if (points.length < 3) continue;
        const [firstX, firstY] = points[0];
        const [lastX] = points.at(-1);
        const crossesPole = Math.abs(lastX - firstX) >= width * 0.9;
        const pole = firstY > height / 2 ? height : 0;
        const outline = new Path2D();
        outline.moveTo(firstX, firstY);
        for (const [x, y] of points.slice(1)) outline.lineTo(x, y);
        if (!crossesPole) outline.closePath();

        const interior = new Path2D(outline);
        if (crossesPole) {
          interior.lineTo(lastX, pole);
          interior.lineTo(firstX, pole);
          interior.closePath();
        }
        for (const offset of [-width, 0, width]) {
          const shift = new DOMMatrix().translate(offset, 0);
          coastline.addPath(outline, shift);
          land.addPath(interior, shift);
        }
      }
    }
  }
  return { land, coastline };
}

const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function hash3(x, y, z) {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function noise3(x, y, z) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const fx = x - i;
  const fy = y - j;
  const fz = z - k;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const layer = (n) =>
    mix(
      mix(hash3(i, j, n), hash3(i + 1, j, n), u),
      mix(hash3(i, j + 1, n), hash3(i + 1, j + 1, n), u),
      v
    );
  return mix(layer(k), layer(k + 1), w);
}

function fbm3(x, y, z) {
  let v = 0;
  let amp = 0.55;
  let freq = 1;
  for (let o = 0; o < 4; o++) {
    v += noise3(x * freq, y * freq, z * freq) * amp;
    freq *= 2.15;
    amp *= 0.48;
  }
  return v;
}

// Major real-world mountain belts (latDeg, lonDeg, latSigma, lonSigma, heightBoost)
const MOUNTAIN_BELTS = [
  // Himalayas & Tibetan Plateau
  [31, 88, 7.5, 16, 0.92],
  [36, 98, 6.5, 11, 0.55],
  [39, 74, 5.5, 8, 0.62],
  // Andes
  [-18, -69, 14, 4.5, 0.80],
  [-36, -70, 12, 3.8, 0.68],
  [2, -76, 8, 4.0, 0.52],
  // Rockies & Sierra Nevada
  [44, -110, 11, 7.5, 0.64],
  [56, -124, 9, 8.0, 0.56],
  // Alps & Caucasus
  [46.5, 10, 3.5, 7.0, 0.62],
  [42.5, 44, 3.0, 6.0, 0.56],
  // East African Highlands & Ethiopian Plateau
  [8, 38, 7.5, 6.0, 0.50],
  [-6, 35, 8.0, 5.0, 0.42],
  // Japanese Alps & Eastern China Hills
  [36, 138, 3.5, 3.0, 0.44],
  [28, 114, 7.0, 8.5, 0.28],
  [40, 115, 4.0, 6.0, 0.34],
  // Greenland & Antarctica domes
  [73, -42, 8.0, 14.0, 0.46],
  [-82, 45, 9.0, 90.0, 0.50],
];

// Major glowing city clusters for Night Observatory mood (latDeg, lonDeg, spreadDeg, intensity)
const CITY_CLUSTERS = [
  [31.2, 121.4, 5.5, 1.0], // Yangtze Delta / Hangzhou / Shanghai
  [39.9, 116.4, 5.2, 1.0], // Beijing / Tianjin
  [23.1, 113.3, 4.8, 0.92], // Pearl River Delta
  [35.7, 139.7, 4.5, 0.95], // Tokyo / Osaka
  [37.5, 127.0, 3.5, 0.82], // Seoul
  [28.6, 77.2, 6.0, 0.78], // Northern India
  [19.1, 72.9, 4.5, 0.65], // Mumbai
  [48.8, 2.3, 6.5, 0.92], // Western Europe
  [51.5, -0.1, 4.5, 0.88], // UK
  [45.5, 9.2, 5.0, 0.80], // Italy / Central Europe
  [55.7, 37.6, 5.0, 0.72], // Moscow
  [40.7, -74.0, 6.0, 1.0], // US East Coast / DC / NYC
  [34.0, -118.2, 5.2, 0.88], // California
  [41.8, -87.6, 5.0, 0.78], // Midwest
  [19.4, -99.1, 4.0, 0.68], // Mexico City
  [-23.5, -46.6, 5.0, 0.74], // Sao Paulo / Rio
  [30.0, 31.2, 3.8, 0.72], // Cairo / Nile
  [-33.8, 151.2, 4.0, 0.65], // Sydney / Melbourne
];

function mountainWeight(latDeg, lonDeg) {
  let boost = 0;
  for (let i = 0; i < MOUNTAIN_BELTS.length; i++) {
    const [la, lo, sLa, sLo, h] = MOUNTAIN_BELTS[i];
    const dLat = (latDeg - la) / sLa;
    let dLon = lonDeg - lo;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    dLon /= sLo;
    const d2 = dLat * dLat + dLon * dLon;
    if (d2 < 7.5) boost += Math.exp(-d2) * h;
  }
  return clamp(boost, 0, 1.15);
}

function cityGlowWeight(latDeg, lonDeg) {
  let glow = 0;
  for (let i = 0; i < CITY_CLUSTERS.length; i++) {
    const [la, lo, sp, w] = CITY_CLUSTERS[i];
    const dLat = (latDeg - la) / sp;
    let dLon = lonDeg - lo;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    dLon /= sp;
    const d2 = dLat * dLat + dLon * dLon;
    if (d2 < 6.0) glow += Math.exp(-d2 * 1.45) * w;
  }
  return clamp(glow, 0, 1.2);
}

// Cohesive Soft Low-Poly Miniature Diorama Palette (matching our 5 scenes!)
const C_DEEP_FOREST = [86, 126, 82];
const C_MEADOW_GREEN = [132, 166, 102];
const C_SUN_SAGE = [166, 186, 118];
const C_WARM_SAND = [216, 194, 144];
const C_TERRACOTTA = [194, 156, 118];
const C_ALPINE_STONE = [174, 169, 158];
const C_SNOW_CAP = [242, 246, 249];
const C_COAST_BEACH = [226, 214, 182];

export function buildMiniatureGlobeData() {
  const W = 2048;
  const H = 1024;

  // 1. Rasterize crisp land silhouette + multi-ring coastal shelf mask
  const maskCanvas = makeCanvas(W, H);
  const maskCtx = maskCanvas.getContext('2d');
  const { land, coastline } = landPath(W, H);

  // Outer shallow shelf glow (soft blurred turquoise halo around every coastline!)
  maskCtx.clearRect(0, 0, W, H);
  maskCtx.save();
  maskCtx.filter = 'blur(14px)';
  maskCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  maskCtx.lineWidth = 22;
  maskCtx.lineJoin = 'round';
  maskCtx.stroke(coastline);
  maskCtx.restore();

  maskCtx.save();
  maskCtx.filter = 'blur(4px)';
  maskCtx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  maskCtx.lineWidth = 8;
  maskCtx.lineJoin = 'round';
  maskCtx.stroke(coastline);
  maskCtx.restore();

  const shelfRaw = maskCtx.getImageData(0, 0, W, H).data;

  // Crisp exact land mask + soft interior distance (for coastal beach edge + inland taper)
  const landMaskCanvas = makeCanvas(W, H);
  const lmCtx = landMaskCanvas.getContext('2d');
  lmCtx.fillStyle = '#000000';
  lmCtx.fillRect(0, 0, W, H);
  lmCtx.fillStyle = '#ffffff';
  lmCtx.fill(land, 'evenodd');
  const landRaw = lmCtx.getImageData(0, 0, W, H).data;

  // Slightly blurred land mask for smooth 3D coastal ledge bevel (no jagged stair-stepped mesh edges!)
  const bevelCanvas = makeCanvas(W, H);
  const bvCtx = bevelCanvas.getContext('2d');
  bvCtx.fillStyle = '#000000';
  bvCtx.fillRect(0, 0, W, H);
  bvCtx.filter = 'blur(3.2px)';
  bvCtx.fillStyle = '#ffffff';
  bvCtx.fill(land, 'evenodd');
  const bevelRaw = bvCtx.getImageData(0, 0, W, H).data;

  // Output textures
  const albedoCanvas = makeCanvas(W, H);
  const albedoCtx = albedoCanvas.getContext('2d');
  const albedoImg = albedoCtx.createImageData(W, H);

  const oceanMaskCanvas = makeCanvas(W, H);
  const oceanMaskCtx = oceanMaskCanvas.getContext('2d');
  const oceanMaskImg = oceanMaskCtx.createImageData(W, H);

  const nightCanvas = makeCanvas(W, H);
  const nightCtx = nightCanvas.getContext('2d');
  const nightImg = nightCtx.createImageData(W, H);

  // Compact 512×256 grids for fast 3D vertex displacement & tree placement
  const GW = 512;
  const GH = 256;
  const heightGrid = new Float32Array(GW * GH);
  const forestGrid = new Float32Array(GW * GH);

  const lonTable = new Float32Array(W * 3);
  for (let i = 0; i < W; i++) {
    const lonRad = (i / W - 0.5) * Math.PI * 2;
    lonTable[i * 3] = Math.cos(lonRad);
    lonTable[i * 3 + 1] = Math.sin(lonRad);
    lonTable[i * 3 + 2] = (lonRad * 180) / Math.PI;
  }

  for (let j = 0; j < H; j++) {
    const latRad = (0.5 - j / H) * Math.PI;
    const latDeg = (latRad * 180) / Math.PI;
    const sy = Math.sin(latRad);
    const cosLat = Math.cos(latRad);
    const gj = Math.min(GH - 1, Math.floor((j / H) * GH));
    const recordRow = j % 4 === 0;

    for (let i = 0; i < W; i++) {
      const p = (j * W + i) * 4;
      const cosLon = lonTable[i * 3];
      const sinLon = lonTable[i * 3 + 1];
      const lonDeg = lonTable[i * 3 + 2];
      const sx = cosLon * cosLat;
      const sz = sinLon * cosLat;

      const isLand = landRaw[p] > 128;
      const landBevel = bevelRaw[p] / 255;
      const shelfGlow = shelfRaw[p + 3] / 255;

      // Pack ocean shelf data: R = smooth shelf glow, G = crisp shore trim, B = land mask
      oceanMaskImg.data[p] = Math.round(clamp(shelfGlow, 0, 1) * 255);
      oceanMaskImg.data[p + 1] = Math.round(smoothstep(0.35, 0.92, shelfGlow) * (isLand ? 0 : 1) * 255);
      oceanMaskImg.data[p + 2] = isLand ? 255 : 0;
      oceanMaskImg.data[p + 3] = 255;

      const nBase = fbm3(sx * 4.5 + 3.1, sy * 4.5 - 1.7, sz * 4.5 + 2.4);
      const nFine = noise3(sx * 24.0, sy * 24.0, sz * 24.0);
      const grain = (hash3(i, j, 7.3) - 0.5) * 11.0;

      if (landBevel > 0.04) {
        const mBoost = mountainWeight(latDeg, lonDeg);
        // Ridged multi-octave mountain noise so Himalayas/Andes/Rockies sculpt into crisp mountain ranges (not smooth pillows!)
        const r1 = 1.0 - Math.abs(noise3(sx * 14.0 + 2.1, sy * 14.0 - 1.3, sz * 14.0 + 4.7) * 2.0 - 1.0);
        const r2 = 1.0 - Math.abs(noise3(sx * 32.0 - 5.2, sy * 32.0 + 3.4, sz * 32.0 - 2.1) * 2.0 - 1.0);
        const ridge = Math.pow(r1 * 0.68 + r2 * 0.32, 1.55);
        const mountainRelief = mBoost * (0.28 + ridge * 1.12);
        const rawElev = clamp((nBase - 0.28) * 0.42 + mountainRelief * 0.92 + (nFine - 0.5) * 0.12, 0, 1.35);

        // Subtle miniature diorama terraced contour steps (like stacked laser-cut matte paper/clay!)
        const terraced = Math.floor(rawElev * 10.0) / 10.0 * 0.30 + rawElev * 0.70;
        const elev = clamp(terraced, 0, 1.2);

        const moisture = clamp(fbm3(sx * 3.8 + 19.2, sy * 3.8 + 5.1, sz * 3.8 - 8.4), 0, 1);
        const subtropicBelt = Math.exp(-Math.pow((Math.abs(latDeg) - 24) / 11, 2));
        const sahara = Math.exp(
          -Math.pow((latDeg - 23) / 10.5, 2) - Math.pow((lonDeg - 17) / 28, 2)
        );
        const arabia = Math.exp(
          -Math.pow((latDeg - 24) / 8, 2) - Math.pow((lonDeg - 47) / 12, 2)
        );
        const australia = Math.exp(
          -Math.pow((latDeg + 25) / 8, 2) - Math.pow((lonDeg - 134) / 15, 2)
        );
        const gobi = Math.exp(
          -Math.pow((latDeg - 42) / 6.5, 2) - Math.pow((lonDeg - 97) / 15, 2)
        );
        const aridity = clamp(
          subtropicBelt * (1 - moisture) * 1.15 + sahara * 0.92 + arabia * 0.85 + australia * 0.72 + gobi * 0.62 - 0.24,
          0,
          1
        );

        // Base meadow & forest blend (warm sunlit sage + deep botanical pine)
        let col = blend(C_DEEP_FOREST, C_MEADOW_GREEN, smoothstep(0.24, 0.76, moisture));
        col = blend(col, C_SUN_SAGE, smoothstep(0.52, 0.88, nFine) * 0.42);

        // Warm sand / terracotta arid basins & plateau foothills
        const desertCol = blend(C_WARM_SAND, C_TERRACOTTA, smoothstep(0.28, 0.76, elev + (1 - moisture) * 0.24));
        col = blend(col, desertCol, clamp(aridity + mBoost * 0.25 * (1 - ridge), 0, 1));

        // High mountain stone & crisp snow-dusted ridge crests (only sharp peaks turn snowy!)
        const rockMask = smoothstep(0.46, 0.78, elev);
        col = blend(col, C_ALPINE_STONE, rockMask * 0.78);

        const polarIce = smoothstep(65, 78, Math.abs(latDeg) + (nBase - 0.5) * 8);
        const alpineSnow = smoothstep(0.68, 0.94, elev + ridge * 0.14);
        const snowMask = clamp(Math.max(polarIce, alpineSnow), 0, 1);
        col = blend(col, C_SNOW_CAP, snowMask);

        // Subtle warm parchment shoreline edge right along the coast bevel
        const coastRim = smoothstep(0.95, 0.32, landBevel) * (1 - polarIce);
        col = blend(col, C_COAST_BEACH, coastRim * 0.52);

        // Delicate hypsometric contour shadow lines for handcrafted diorama look
        const contourPhase = (rawElev * 10.0) % 1;
        const contourInk = smoothstep(0.0, 0.07, contourPhase) * (1 - smoothstep(0.07, 0.16, contourPhase));
        const contourShade = 1.0 - contourInk * 0.065 * (1 - polarIce * 0.6);

        albedoImg.data[p] = clamp(col[0] * contourShade + grain, 0, 255);
        albedoImg.data[p + 1] = clamp(col[1] * contourShade + grain, 0, 255);
        albedoImg.data[p + 2] = clamp(col[2] * contourShade + grain, 0, 255);
        albedoImg.data[p + 3] = 255;

        // Warm golden urban lights for Night Observatory mode
        if (isLand && snowMask < 0.4) {
          const cWeight = cityGlowWeight(latDeg, lonDeg);
          const sparkle = smoothstep(0.54, 0.92, hash3(i * 0.45, j * 0.45, 11.2) * 0.55 + nFine * 0.65);
          const lit = clamp(cWeight * sparkle * 1.45, 0, 1);
          nightImg.data[p] = Math.round(255 * lit);
          nightImg.data[p + 1] = Math.round(205 * lit);
          nightImg.data[p + 2] = Math.round(122 * lit);
          nightImg.data[p + 3] = 255;
        } else {
          nightImg.data[p + 3] = 255;
        }

        if (recordRow && i % 4 === 0) {
          const gi = Math.min(GW - 1, Math.floor((i / W) * GW));
          const idx = gj * GW + gi;
          // Raised continent terrace (0.022 base step + up to 0.056 ridged mountain peaks!)
          heightGrid[idx] = landBevel * (0.022 + elev * 0.054);
          // Forest suitability for instanced 3D miniature low-poly groves!
          const grovePatch = smoothstep(0.32, 0.72, fbm3(sx * 9.5 + 7.2, sy * 9.5 - 3.1, sz * 9.5 + 5.4));
          const suitable =
            isLand &&
            landBevel > 0.84 &&
            Math.abs(latDeg) < 62 &&
            aridity < 0.40 &&
            snowMask < 0.22 &&
            elev < 0.55
              ? clamp((1.0 - aridity * 1.7) * grovePatch, 0, 1) * (0.45 + moisture * 0.55)
              : 0;
          forestGrid[idx] = suitable;
        }
      } else {
        // Subtle ocean floor color baked underneath land mesh (hidden by water sphere)
        albedoImg.data[p] = 88;
        albedoImg.data[p + 1] = 136;
        albedoImg.data[p + 2] = 158;
        albedoImg.data[p + 3] = 255;
        nightImg.data[p + 3] = 255;
      }
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  oceanMaskCtx.putImageData(oceanMaskImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);

  const landMap = new CanvasTexture(albedoCanvas);
  landMap.colorSpace = SRGBColorSpace;
  landMap.minFilter = LinearMipmapLinearFilter;
  landMap.magFilter = LinearFilter;

  const oceanShelfMap = new CanvasTexture(oceanMaskCanvas);
  oceanShelfMap.minFilter = LinearMipmapLinearFilter;
  oceanShelfMap.magFilter = LinearFilter;

  const nightLightsMap = new CanvasTexture(nightCanvas);
  nightLightsMap.colorSpace = SRGBColorSpace;

  function sampleGrid(grid, latRad, lonRad) {
    let u = lonRad / (Math.PI * 2) + 0.5;
    u = ((u % 1) + 1) % 1;
    const v = clamp(0.5 - latRad / Math.PI, 0, 0.9999);
    const fx = u * (GW - 1);
    const fy = v * (GH - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = (x0 + 1) % GW;
    const y1 = Math.min(GH - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = mix(grid[y0 * GW + x0], grid[y0 * GW + x1], tx);
    const b = mix(grid[y1 * GW + x0], grid[y1 * GW + x1], tx);
    return mix(a, b, ty);
  }

  return {
    landMap,
    oceanShelfMap,
    nightLightsMap,
    sampleElevation(latRad, lonRad) {
      return sampleGrid(heightGrid, latRad, lonRad);
    },
    sampleForest(latRad, lonRad) {
      return sampleGrid(forestGrid, latRad, lonRad);
    },
  };
}
