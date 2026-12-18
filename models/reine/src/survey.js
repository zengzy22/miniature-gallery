import { simple } from './edition.js';
import * as THREE from 'three';

// Surface ids are constant on each triangle. Positions along material boundaries
// are coincident. Both picking and prop placement use the rendered triangles.
export const survey = {};
async function inflate(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Cannot load ' + path);
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// Quantised grid in x,z plus distance to the triangulated shoreline.
// Both editions share the harbour contours and the shelter field.
function decodeSea(data) {
  const [count, triangles] = new Uint32Array(data, 0, 2);
  const source = new Int16Array(data, 8, 3 * count);
  const pos = new Float32Array(3 * count),
    dist = new Float32Array(count);
  const up = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    pos[3 * i] = source[3 * i] * 0.5;
    pos[3 * i + 2] = source[3 * i + 1] * 0.5;
    up[3 * i + 1] = 1;
    dist[i] = source[3 * i + 2] / 128;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geo.setAttribute('coast', new THREE.BufferAttribute(dist, 1));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(data.slice(8 + 6 * count), 0, triangles * 3), 1));
  return geo;
}
export async function loadSurvey() {
  const base = import.meta.env.BASE_URL;
  const [relief, data, routes, sea] = await Promise.all([
    new THREE.TextureLoader().loadAsync(base + 'shore.png'),
    inflate(base + (simple ? 'ground-simple.bin' : 'ground.bin')),
    fetch(base + 'routes.json').then((r) => r.json()),
    inflate(base + 'sea.bin').then(decodeSea),
  ]);
  relief.flipY = false;
  const [count, triangles] = new Uint32Array(data, 0, 2);
  const xyz = new Float32Array(data, 8, count * 3);
  const attributes = new Uint8Array(data, 8 + 12 * count, 4 * count);
  const indices = new Uint32Array(data, 8 + 16 * count, 3 * triangles);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  geo.setAttribute('site', new THREE.BufferAttribute(attributes, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  // A compact cell index supports exact interpolation even on narrow shoulders.
  const buckets = new Map();
  const cell = (x, z) => Math.floor(x / 3) + Math.floor(z / 3) * 1024;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const x0 = Math.floor(Math.min(xyz[a], xyz[b], xyz[c]) / 3),
      x1 = Math.floor(Math.max(xyz[a], xyz[b], xyz[c]) / 3);
    const z0 = Math.floor(Math.min(xyz[a + 2], xyz[b + 2], xyz[c + 2]) / 3),
      z1 = Math.floor(Math.max(xyz[a + 2], xyz[b + 2], xyz[c + 2]) / 3);
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const key = x + z * 1024;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(i);
      }
  }
  function sample(x, z, material = false) {
    const list = buckets.get(cell(x, z));
    if (list)
      for (const i of list) {
        const a = indices[i] * 3,
          b = indices[i + 1] * 3,
          c = indices[i + 2] * 3;
        const bx = xyz[b] - xyz[a],
          bz = xyz[b + 2] - xyz[a + 2],
          cx = xyz[c] - xyz[a],
          cz = xyz[c + 2] - xyz[a + 2];
        const dx = x - xyz[a],
          dz = z - xyz[a + 2],
          det = bx * cz - bz * cx;
        const u = (dx * cz - dz * cx) / det,
          v = (dz * bx - dx * bz) / det;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) {
          if (material) return attributes[4 * indices[i]];
          return (1 - u - v) * xyz[a + 1] + u * xyz[b + 1] + v * xyz[c + 1];
        }
      }
    return material ? 0 : -1;
  }

  // Vertex occlusion stays attached to the real ground even across seams.
  function occlude(x, z, r) {
    const key = cell(x, z);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const list = buckets.get(key + u + 1024 * v);
        if (!list) continue;
        for (const base of list)
          for (let j = base; j < base + 3; j++) {
            const i = indices[j],
              dx = x - xyz[3 * i],
              dz = z - xyz[3 * i + 2];
            const shade = 1 - (dx * dx + dz * dz) / (r * r);
            if (shade > 0) attributes[4 * i + 1] = Math.max(attributes[4 * i + 1], 212 * shade * shade);
          }
      }
  }
  // Direct vertex irradiance from houses and lamp posts. No projected light planes.
  const lights = new Map();
  function illuminate(x, z, r, power) {
    const key = cell(x, z);
    if (!lights.has(key)) lights.set(key, []);
    lights.get(key).push([x, z, r * 0.5, power]);
  }
  function bakeLights() {
    for (let i = 0; i < count; i++) {
      const x = xyz[3 * i],
        z = xyz[3 * i + 2],
        key = cell(x, z);
      let amount = 0;
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) {
          const list = lights.get(key + u + v * 1024);
          if (list)
            for (const [a, b, r, p] of list)
              amount += p * Math.max(0, 1 - ((x - a) ** 2 + (z - b) ** 2) / (r * r)) ** 3;
        }
      attributes[4 * i + 3] = Math.min(255, amount);
    }
    geo.attributes.site.needsUpdate = true;
    lights.clear();
  }
  const canvas = document.createElement('canvas');
  canvas.width = relief.image.width;
  canvas.height = relief.image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(relief.image, 0, 0);
  const raw = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  // Narrow common landing between the Sakrisøy sheds, with a return
  // towards the end of the footpath. These links are modelled infill.
  const landings = [
    [
      [102.8, -89.84],
      [107, -91.67],
      [110.24, -93.09],
      [113.97, -95.15],
      [117.3, -97.35],
    ],
    [
      [113.92, -95.16],
      [112.78, -96.74],
    ],
  ];
  const timberPiers = [...routes.piers, ...landings];
  const deckSegments = timberPiers.flatMap((line) =>
    line.slice(1).map(([u, v], i) => {
      const [x, z] = line[i],
        dx = u - x,
        dz = v - z;
      return { x, z, dx, dz, lengthSq: dx * dx + dz * dz };
    }),
  );
  function underPier(px, pz, radius) {
    const limit = (radius + 0.32) ** 2;
    for (const { x, z, dx, dz, lengthSq } of deckSegments) {
      const u = px - x,
        v = pz - z;
      const t = THREE.MathUtils.clamp((u * dx + v * dz) / (lengthSq || 1), 0, 1);
      if ((u - t * dx) ** 2 + (v - t * dz) ** 2 <= limit) return true;
    }
    return false;
  }
  // Shelter the water immediately beneath the cabins and piers. Compute
  // once per load on the nearshore vertices, without a sampled mask.
  {
    const index = new Map();
    const key = (x, z) => Math.floor(x / 8) + Math.floor(z / 8) * 1024;
    for (const [x, z, l, w, yaw] of routes.blocks) {
      const radius = Math.hypot(l, w) * 0.5 + 3;
      const block = { x, z, l, w, c: Math.cos(yaw), s: Math.sin(yaw) };
      for (let ix = Math.floor((x - radius) / 8); ix <= Math.floor((x + radius) / 8); ix++)
        for (let iz = Math.floor((z - radius) / 8); iz <= Math.floor((z + radius) / 8); iz++) {
          const cell = ix + iz * 1024;
          if (!index.has(cell)) index.set(cell, []);
          index.get(cell).push(block);
        }
    }
    const { position, coast } = sea.attributes;
    const open = new Uint8Array(coast.count).fill(255);
    for (let i = 0; i < open.length; i++) {
      if (coast.getX(i) > 3) continue;
      const px = position.getX(i),
        pz = position.getZ(i);
      if (underPier(px, pz, 0.26)) open[i] = 24;
      const near = index.get(key(px, pz));
      if (!near) continue;
      for (const { x, z, l, w, c, s } of near) {
        const dx = px - x,
          dz = pz - z;
        const gap = Math.max(Math.abs(dx * c + dz * s) - l / 2, Math.abs(dz * c - dx * s) - w / 2);
        open[i] = Math.min(open[i], 255 * THREE.MathUtils.smoothstep(gap, 0.15, 2.75));
      }
    }
    sea.setAttribute('openness', new THREE.BufferAttribute(open, 1, true));
  }
  Object.assign(survey, routes, {
    rackBeds: [],
    timberPiers,
    underPier,
    relief,
    sea,
    occlude,
    illuminate,
    bakeLights,
    ground: sample,
    geometry: geo,
    distance: (x, z) =>
      (raw[(Math.round((z - routes.bounds.minZ) * 2) * canvas.width + Math.round((x + 566) * 2)) * 4] - 128) / 4,
    developed: (x, z) => sample(x, z, true) > 0,
  });
  for (const br of routes.bridges) {
    const line = new THREE.CatmullRomCurve3(br.line.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    br.length = line.getLength();
    const y0 = survey.ground(...br.line[0]),
      y1 = survey.ground(...br.line.at(-1));
    br.point = (t) => {
      const pt = line.getPointAt(t);
      pt.y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) ** 2 * br.rise - 0.076;
      return pt;
    };
    br.samples = Array.from({ length: Math.ceil(br.length) + 1 }, (_, i) => br.point(i / Math.ceil(br.length)));
  }
}
export function deckHeight(x, z, radius = 1.06) {
  for (const { samples } of survey.bridges)
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1],
        b = samples[i],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      if ((a.x + t * dx - x) ** 2 + (a.z + t * dz - z) ** 2 < radius * radius) return a.y + t * (b.y - a.y) + 0.09;
    }
  return null;
}
