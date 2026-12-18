import { simple } from './edition.js';
import * as THREE from 'three';
import { survey } from './survey.js';
import { applySnowCoating } from './snow.js';

// One scene unit is six metres. Quay equipment and
// parking are interpretations, the playing field corners are OSM surveyed.
export function buildHarbour(group) {
  const parts = [],
    obj = new THREE.Object3D();
  const block = (x, y, z, l, h, w, yaw, c) => {
    obj.position.set(x, y, z);
    obj.rotation.set(0, yaw, 0);
    obj.scale.set(l, h, w);
    obj.updateMatrix();
    parts.push([obj.matrix.clone(), c]);
  };
  function local(x, z, a, y) {
    return (u, v, l, w, h, c, lift = 0) => {
      const px = x + u * Math.cos(a) + v * Math.sin(a),
        pz = z - u * Math.sin(a) + v * Math.cos(a);
      block(px, (y ?? survey.ground(px, pz)) + lift + h / 2, pz, l, h, w, a, c);
    };
  }
  const white = '#e3dbc4',
    steel = '#465259',
    oak = '#927459';
  // The playing field sits between the school and the tidal rocks.
  if (!simple) {
    const field = local(-17.69, 56.55, 1.014, survey.ground(-17.69, 56.55));
    field(0, 0, 16.54, 9.98, 0.04, '#52835d');
    for (let i = -4; i <= 4; i++) field(i * 1.78, 0, 1.78, 9.42, 0.016, i % 2 ? '#618f5f' : '#59895e', 0.04);
    for (const s of [-1, 1]) {
      field(7.96 * s, 0, 0.065, 9.4, 0.02, white, 0.057);
      field(0, s * 4.68, 16, 0.068, 0.02, white, 0.057);
      field(5.7 * s, 0, 0.064, 5.46, 0.02, white, 0.057);
      for (const j of [-1, 1]) {
        field(6.84 * s, j * 2.7, 2.3, 0.065, 0.02, white, 0.057);
        field(7.98 * s, j * 0.61, 0.075, 0.075, 0.53, white, 0.06);
      }
      field(7.98 * s, 0, 0.062, 1.28, 0.064, white, 0.58);
      for (let i = -5; i <= 5; i++) field(8.32 * s, i * 0.96, 0.038, 0.038, 0.85, steel);
      field(8.32 * s, 0, 0.045, 9.64, 0.034, steel, 0.79);
    }
    field(0, 0, 0.07, 9.34, 0.018, white, 0.06);
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      block(
        -17.69 + 1.4 * Math.sin(a),
        survey.ground(-17.69, 56.55) + 0.073,
        56.55 + 1.4 * Math.cos(a),
        0.29,
        0.014,
        0.063,
        a,
        white,
      );
    }
  }
  // West harbour landing, boardwalk, concrete cap, piles and red handrail.
  const quay = local(-58.9, 15.3, -1.01, 0.55);
  quay(0, 0, 13.4, 1.28, 0.16, oak);
  quay(0, 0.57, 13.45, 0.11, 0.1, '#bdad8c', 0.16);
  for (let i = -6; i <= 6; i++) {
    quay(i, 0.46, 0.14, 0.15, 1.57, steel, -1.33);
    if (Math.abs(i) < 2 || i > 5) continue;
    quay(i, 0.5, 0.055, 0.055, 0.36, steel, 0.16);
    quay(i + 0.45, 0.5, 1, 0.055, 0.055, '#9d3b2b', 0.5);
  }
  const slip = local(-67.2, 34.4, -0.92, 0.38);
  slip(1.35, 0, 4.8, 0.62, 0.15, oak);
  for (let i = 0; i < 4; i++) slip(i, 0, 0.12, 0.42, 1.3, steel, -1.12);
  // Stone retaining face along the reclaimed eastern quay.
  for (const [x, z, u, v] of [
    [-19, 11, -5, 4.2],
    [-5, 4.2, 7, 5.1],
    [7, 5.1, 16, 0.35],
    [0, 27.4, 44.4, -12.6],
  ]) {
    const n = Math.ceil(Math.hypot(u - x, v - z) / 0.94),
      yaw = Math.atan2(z - v, u - x);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        px = x + t * (u - x),
        pz = z + t * (v - z);
      const y = Math.max(0.49, survey.ground(px, pz));
      if (!simple) survey.occlude(px, pz, 1.03);
      block(px, y - 0.54, pz, 1.04, 1.14, 0.54, yaw, i % 3 ? '#767675' : '#868782');
      block(px, y + 0.055, pz, 1.04, 0.09, 0.6, yaw, '#b2aa99');
      if (i % 4 === 0) block(px, y + 0.17, pz, 0.21, 0.21, 0.19, yaw, steel);
    }
  }
  if (!simple) {
    // Individually marked bays and equipment in the sheltered service yard.
    const lot = local(3, 11.4, 0.015, 0.69);
    for (let i = -6; i <= 7; i++) {
      lot(i * 0.7, 0, 0.032, 0.99, 0.025, white);
      if (![-5, -4, -1, 2, 3, 6].includes(i)) continue;
      const c = ['#f0e6d6', '#963d2d', '#415668', '#ceb67a'][(i + 5) % 4];
      lot(i * 0.7 + 0.35, 0, 0.36, 0.84, 0.17, c, 0.04);
      lot(i * 0.7 + 0.35, -0.025, 0.32, 0.54, 0.14, '#374452', 0.21);
      lot(i * 0.7 + 0.35, -0.025, 0.34, 0.34, 0.03, c, 0.352);
    }
    lot(0.3, -0.5, 9.1, 0.043, 0.031, white);
    const depot = local(2.7, 14.5, 0.08, 0.69);
    for (let i = 0; i < 5; i++) {
      const c = ['#935042', '#47636d', '#c59759', '#52616b', '#994f41'][i];
      const offset = -2 + i * 1.24;
      for (const v of [-0.8, 0, 0.8]) {
        survey.occlude(
          2.7 + offset * Math.cos(0.08) + v * Math.sin(0.08),
          14.5 - offset * Math.sin(0.08) + v * Math.cos(0.08),
          1.42,
        );
      }
      depot(offset, 0, 1, 2.25, 0.8, c);
      for (let j = -3; j <= 3; j++) depot(-2 + i * 1.24 + j * 0.12, 0, 0.036, 2.25, 0.027, c, 0.8);
    }
    // Ranks of timber drying frames on the former track beds east of the school.
    for (const [x, z, yaw, n] of [
      [-18, 19, 0.05, 5],
      [-17, 35.4, 0.06, 4],
      [-11.4, 41.1, -0.67, 2],
    ]) {
      for (let i = 0; i < n; i++) {
        survey.rackBeds.push([x, z + i * 0.98, 3.32, 0.36, -yaw]);
        const line = local(x, z + i * 0.98, yaw);
        for (let j = -3; j <= 3; j++) line(j * 0.92, 0, 0.078, 0.088, 0.94, oak, -0.13);
        for (const side of [-1, 1]) {
          for (let j = -3; j <= 3; j++) line(j * 0.92, side * 0.27, 1, 0.056, 0.071, oak, 0.79);
        }
      }
    }
  } else {
    const depot = local(2.7, 14.5, 0.08, 0.69);
    depot(-1.3, 0, 2.1, 2.15, 0.68, '#a95640');
    depot(0.93, 0, 1.9, 2.15, 0.68, '#626e70');
  }
  const mat = applySnowCoating(new THREE.MeshStandardMaterial({ roughness: 0.92 }), {
    pattern: 'pavement',
    coverage: 0.72,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, parts.length);
  parts.forEach(([m, c], i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, new THREE.Color(c));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
}
