import { CanvasTexture, SRGBColorSpace } from 'three';
import topology from './land-110m.json';

// Natural Earth 1:110m land outlines, distributed by world-atlas as delta-encoded TopoJSON.
function landPath(width, height) {
  const { scale, translate } = topology.transform;
  const arcs = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [(x * scale[0] + translate[0] + 180) / 360 * width,
        (90 - (y * scale[1] + translate[1])) / 180 * height];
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
            const x = previousX === undefined ? rawX
              : rawX + Math.round((previousX - rawX) / width) * width;
            points.push([x, y]);
            previousX = x;
          }
        }
        if (points.length < 3) continue;
        const [firstX, firstY] = points[0];
        const [lastX] = points.at(-1);
        const crossesPole = Math.abs(lastX - firstX) >= width * .9;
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
        // Draw both copies of any outline that straddles the date line.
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
const blend = (a, b, t) => a.map((channel, i) => mix(channel, b[i], t));
const getCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

function hash(x, y, z) {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

// Sample continuous noise on the sphere to keep relief and shading seamless at the date line.
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const smooth = t => t * t * (3 - 2 * t);
  const u = smooth(x - i), v = smooth(y - j), w = smooth(z - k);
  const layer = (n) => mix(
    mix(hash(i, j, n), hash(i + 1, j, n), u),
    mix(hash(i, j + 1, n), hash(i + 1, j + 1, n), u), v);
  return mix(layer(k), layer(k + 1), w);
}

const oceanLight = [45, 135, 146];
const oceanDark = [33, 102, 124];
const forest = [78, 127, 76];
const grass = [154, 184, 101];
const sand = [214, 188, 126];
const stone = [176, 159, 115];
const ice = [222, 235, 229];

function terrain(x, y, z) {
  const hills = noise(x * 8, y * 8, z * 8);
  const folds = noise(x * 22, y * 22, z * 22);
  const detail = noise(x * 70, y * 70, z * 70);
  return Math.max(0, hills * .67 + folds * .24 + detail * .09 - .36);
}

export function makeEarthTextures() {
  const width = 1536;
  const height = width / 2;
  const colors = getCanvas(width, height);
  const elevation = getCanvas(width, height);
  const ctx = colors.getContext('2d');
  const bumpCtx = elevation.getContext('2d');
  const masks = getCanvas(width, height);
  const mask = masks.getContext('2d');
  const { land, coastline } = landPath(width, height);

  mask.strokeStyle = '#428b86';
  mask.lineJoin = 'round';
  mask.lineWidth = 13;
  mask.stroke(coastline);
  mask.strokeStyle = '#78c0ac';
  mask.lineWidth = 6;
  mask.stroke(coastline);
  mask.fillStyle = 'white';
  mask.fill(land, 'evenodd');
  const coast = mask.getImageData(0, 0, width, height).data;

  const rgb = ctx.createImageData(width, height);
  const bump = bumpCtx.createImageData(width, height);
  const longitude = Array.from({ length: width }, (_, i) => {
    const lon = (i / width - .5) * Math.PI * 2;
    return [Math.cos(lon), Math.sin(lon), lon];
  });

  for (let j = 0; j < height; j++) {
    const lat = (.5 - j / height) * Math.PI;
    const y = Math.sin(lat);
    const cosLat = Math.cos(lat);
    for (let i = 0; i < width; i++) {
      const p = (j * width + i) * 4;
      const [cosLon, sinLon, lon] = longitude[i];
      const x = cosLon * cosLat;
      const z = sinLon * cosLat;
      const grain = hash(i, j, 4) - .5;
      const alpha = coast[p + 3] / 255;
      let surface;
      let rise = 0;
      if (coast[p] > 200) {
        const relief = terrain(x, y, z);
        const moisture = noise(x * 5 + 32, y * 5, z * 5);
        const dryBand = Math.exp(-((Math.abs(lat) - .46) ** 2) / .040);
        const sahara = Math.exp(-((lat - .42) ** 2) / .029 - ((lon - .35) ** 2) / .41);
        const dry = clamp(dryBand * (1 - moisture) * 1.45 + sahara * .65 - .19);
        surface = blend(blend(forest, grass, moisture), sand, dry);
        surface = blend(surface, stone, clamp((relief - .22) * 2.1));
        const frost = clamp((Math.abs(lat) - 1.04 + relief * .35) * 4);
        surface = blend(surface, ice, frost);
        rise = Math.floor(relief * 82) / 82 * .76 + .12;
        const shade = (terrain(x + .012, y + .018, z) - relief) * 220;
        surface = surface.map(channel => channel + shade);
      } else {
        surface = blend(oceanDark, oceanLight, .32 + noise(x * 6, y * 6, z * 6) * .48);
        surface = blend(surface, [coast[p], coast[p + 1], coast[p + 2]], alpha * .86);
      }

      for (let channel = 0; channel < 3; channel++) {
        rgb.data[p + channel] = surface[channel] + grain * (rise > 0 ? 16 : 5);
        bump.data[p + channel] = rise * 255;
      }
      rgb.data[p + 3] = bump.data[p + 3] = 255;
    }
  }

  ctx.putImageData(rgb, 0, 0);
  bumpCtx.putImageData(bump, 0, 0);
  const map = new CanvasTexture(colors);
  map.colorSpace = SRGBColorSpace;
  return { map, bumpMap: new CanvasTexture(elevation), colors };
}
