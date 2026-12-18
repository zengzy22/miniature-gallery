import { simple } from './edition.js';
import { paintMaterial } from './pigment.js';
import * as THREE from 'three';
import { survey } from './survey.js';
import { applySnowCoating } from './snow.js';

// The waterline follows the exposed side of the boulders. Limit the
// search to nearby rocks in the finely sampled coastal strip.
function shapeBreakers(sea, rocks) {
  const { position, coast } = sea.attributes;
  const bins = new Map();
  const cell = (x, z) => Math.floor(x / 3) + 1024 * Math.floor(z / 3);
  const m = rocks.instanceMatrix.array;
  for (let i = 0; i < rocks.count * 16; i += 16) {
    const x = m[i + 12],
      y = m[i + 13],
      z = m[i + 14];
    const r = Math.hypot(m[i], m[i + 1], m[i + 2]) * 0.74;
    if (y + r * 0.61 < 0 || y > r || r < 0.19) continue;
    const key = cell(x, z);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push({ x, z, r });
  }
  const d = coast.array;
  for (let i = 0; i < d.length; i++) {
    if (d[i] > 4) continue;
    const x = position.getX(i),
      z = position.getZ(i),
      k = cell(x, z);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const near = bins.get(k + u + 1024 * v);
        if (near)
          for (const b of near)
            d[i] = Math.min(d[i], Math.max(0, Math.sqrt((x - b.x) ** 2 + (z - b.z) ** 2) - b.r));
      }
  }

  // Use an isotropic average for wave travel: following the edges of
  // individual triangulation cells creates corners at convex headlands.
  // Retain the unsmoothed distance for the dark water next to the rocks.
  const byGrid = new Map(),
    wave = d.slice();
  const at = (x, z) => x + z * 4096;
  for (let i = 0; i < d.length; i++) if (d[i] < 5) byGrid.set(at(position.getX(i) * 2, position.getZ(i) * 2), i);
  const offsets = [];
  for (let x = -3; x <= 3; x++)
    for (let z = -3; z <= 3; z++) {
      const r = x * x + z * z;
      if (r <= 9) offsets.push([at(x, z), Math.exp(-r * 0.29)]);
    }
  for (const [key, i] of byGrid) {
    if (d[i] > 3.6) continue;
    let sum = 0,
      weight = 0;
    for (const [offset, w] of offsets) {
      const j = byGrid.get(key + offset);
      if (j === undefined) continue;
      const area = position.getX(j) % 1 === 0 && position.getZ(j) % 1 === 0 && d[j] > 2.15 ? 4 : 1;
      sum += d[j] * w * area;
      weight += w * area;
    }
    wave[i] = sum / weight;
  }
  sea.setAttribute('waveDistance', new THREE.BufferAttribute(wave, 1));
}

// Instanced granite talus. Keep ledges exposed along the straits, finer rubble inside the harbour.
export function buildCoast(group) {
  const rock = new THREE.IcosahedronGeometry(1, 0);
  const position = rock.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    position.setXYZ(i, position.getX(i) + 0.28 * y, Math.min(y, 0.64), position.getZ(i));
  }
  rock.computeVertexNormals();
  const mat = applySnowCoating(new THREE.MeshStandardMaterial({ roughness: 0.96, flatShading: true }), {
    pattern: 'roof',
    coverage: 0.72,
  });
  paintMaterial(mat, 5);
  const mesh = new THREE.InstancedMesh(rock, mat, 32000);
  const dummy = new THREE.Object3D(),
    color = new THREE.Color();
  let seed = 473,
    n = 0;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (let z = -260; z < 158; z += 0.5)
    for (let x = -160; x < 314; x += 0.5) {
      const d = survey.distance(x, z);
      if (d > 1.5 || d < -1.5 || n >= mesh.instanceMatrix.count) continue;
      const band = 0.35 + 0.29 * Math.sin(x * 0.73 + z * 0.6) + 0.21 * Math.sin(x * 0.3 - z * 0.18);
      if (Math.abs(d) > 0.6 + band || random() > band + 0.13 || survey.developed(x, z)) continue;
      const px = x + random() * 0.42,
        pz = z + random() * 0.42;
      const cut = x > -21 && x < 46 && z < 29 && z > -17;
      const r = (0.18 + random() ** 2 * 0.86) * (0.66 + 0.73 * band) * (cut ? 0.62 : 1);
      if (
        [
          [0, 0],
          [r, 0],
          [0, r],
          [-r, 0],
          [0, -r],
        ].some(([u, v]) => survey.developed(px + u, pz + v))
      )
        continue;
      if (simple && (r < 0.48 || random() < 0.36)) continue;
      dummy.position.set(px, Math.max(-r * 0.34, survey.ground(px, pz) - r * 0.14), pz);
      dummy.rotation.set(random() * 0.48, random() * 1.3 + Math.sin(x * 0.19), random() * 0.6 - 0.3);
      dummy.scale.set(r * 1.24, r * (0.67 + 0.41 * random()), r * 0.78);
      dummy.updateMatrix();
      if (survey.underPier(px, pz, r * 1.58)) {
        // Keep the highest transformed vertex below the timber soffit.
        const m = dummy.matrix.elements;
        let top = -Infinity;
        for (let i = 0; i < position.count; i++) {
          top = Math.max(top, m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13]);
        }
        m[13] -= Math.max(0, top - 0.25);
      }
      mesh.setMatrixAt(n, dummy.matrix);
      color
        .set(d < 0 ? '#243038' : '#575852')
        .multiplyScalar(simple ? 0.78 + random() * 0.44 : 0.65 + random() * 0.72);
      mesh.setColorAt(n++, color);
    }
  mesh.count = n;
  if (!simple) shapeBreakers(survey.sea, mesh);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
}
