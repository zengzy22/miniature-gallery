import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';

let activeDEM = null;

export function setDEMData(dem) {
  activeDEM = dem || null;
}

/**
 * Smooth 3D ground height (1 unit = 6 real meters).
 * Uses real AWS Terrarium DEM while gently leveling Tsinghua's historic water gardens & campus plains
 * so lotus ponds, Grand Lawn, and classical halls sit cleanly without tilt!
 */
export function getGroundHeight(x, z) {
  if (!activeDEM || !activeDEM.heights || !activeDEM.cols) return 0;
  const { minX, maxX, minZ, maxZ, cols, rows, heights, minElev, verticalScale = 1.15 } = activeDEM;
  const u = THREE.MathUtils.clamp((x - minX) / Math.max(1e-5, maxX - minX), 0, 1);
  const v = THREE.MathUtils.clamp((z - minZ) / Math.max(1e-5, maxZ - minZ), 0, 1);
  const fx = u * (cols - 1);
  const fz = v * (rows - 1);
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(cols - 1, x0 + 1), z1 = Math.min(rows - 1, z0 + 1);
  const tx = fx - x0, tz = fz - z0;
  const h00 = heights[z0 * cols + x0];
  const h10 = heights[z0 * cols + x1];
  const h01 = heights[z1 * cols + x0];
  const h11 = heights[z1 * cols + x1];
  const elev = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  const rawY = ((elev - minElev) / 6.0) * (verticalScale * 0.22);

  // Smoothly level central Tsinghua campus core so lotus ponds & athletic tracks sit pristine!
  const dx = Math.max(0, Math.abs(x) - 145) / 80;
  const dz = Math.max(0, Math.abs(z) - 115) / 70;
  const blend = THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 1);
  return THREE.MathUtils.lerp(0.65, Math.max(0.35, rawY), blend);
}

export function smoothCurvedRing(ring, bounds, passes = 2) {
  if (!ring || ring.length < 4) return ring;
  let pts = ring.slice();
  const closed =
    pts.length > 2 &&
    Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05;
  if (closed) pts.pop();
  if (pts.length < 3) return ring;

  const nearEdge = (p) =>
    bounds &&
    (Math.abs(p[0] - bounds.minX) < 0.65 ||
      Math.abs(p[0] - bounds.maxX) < 0.65 ||
      Math.abs(p[1] - bounds.minZ) < 0.65 ||
      Math.abs(p[1] - bounds.maxZ) < 0.65);

  for (let pass = 0; pass < passes; pass++) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const d1 = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
      const d2 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
      if (d1 < 0.25 || d2 < 0.25 || nearEdge(curr)) {
        out.push(curr);
        continue;
      }
      const ux = (curr[0] - prev[0]) / d1, uz = (curr[1] - prev[1]) / d1;
      const vx = (next[0] - curr[0]) / d2, vz = (next[1] - curr[1]) / d2;
      const cosA = ux * vx + uz * vz;
      if (cosA <= -0.15 || cosA >= 0.996) {
        out.push(curr);
        continue;
      }
      const f1 = Math.min(0.24, 1.05 / d1);
      const f2 = Math.min(0.24, 1.05 / d2);
      out.push([curr[0] - (curr[0] - prev[0]) * f1, curr[1] - (curr[1] - prev[1]) * f1]);
      out.push([curr[0] + (next[0] - curr[0]) * f2, curr[1] + (next[1] - curr[1]) * f2]);
    }
    pts = out;
  }
  if (closed) pts.push(pts[0]);
  return pts;
}

export function gisPolyToShape(outer, holes = [], bounds = null, smoothPasses = 0) {
  if (!outer || outer.length < 3) return null;
  const ring = smoothPasses > 0 ? smoothCurvedRing(outer, bounds, smoothPasses) : outer;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) shape.lineTo(ring[i][0], -ring[i][1]);
  shape.closePath();

  for (const h of holes || []) {
    if (!h || h.length < 3) continue;
    const hr = smoothPasses > 0 ? smoothCurvedRing(h, bounds, smoothPasses) : h;
    const path = new THREE.Path();
    path.moveTo(hr[0][0], -hr[0][1]);
    for (let i = 1; i < hr.length; i++) path.lineTo(hr[i][0], -hr[i][1]);
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function drapePolygonList(list, yOffset, bounds, smoothPasses = 1) {
  const bucket = [];
  for (const p of list || []) {
    const shape = gisPolyToShape(p.outer, p.holes, bounds, smoothPasses);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        pos.setY(i, getGroundHeight(vx, vz) + yOffset);
      }
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      g.computeVertexNormals();
      bucket.push(g);
    } catch {
      // skip degenerate polygon
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

function buildWaterGeometryWithShoreDist(waters, bounds) {
  const bucket = [];
  for (const w of waters || []) {
    const ring = smoothCurvedRing(w.outer, bounds, 2);
    const shape = gisPolyToShape(ring, w.holes, bounds, 0);
    if (!shape) continue;
    try {
      const g = new THREE.ShapeGeometry(shape, 1).toNonIndexed();
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      const shoreDist = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        pos.setY(i, getGroundHeight(vx, vz) + 0.08);
        let minD = 999;
        for (let k = 0; k < ring.length - 1; k++) {
          const [ax, az] = ring[k], [bx, bz] = ring[k + 1];
          const dx = bx - ax, dz = bz - az;
          const l2 = dx * dx + dz * dz;
          const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((vx - ax) * dx + (vz - az) * dz) / l2)) : 0;
          const d = Math.hypot(vx - (ax + dx * t), vz - (az + dz * t));
          if (d < minD) minD = d;
        }
        shoreDist[i] = minD;
      }
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      g.setAttribute('aShoreDist', new THREE.BufferAttribute(shoreDist, 1));
      g.computeVertexNormals();
      bucket.push(g);
    } catch {
      // skip
    }
  }
  if (bucket.length === 0) return null;
  const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  return merged;
}

export function buildSpatialMask(gisData, clearZones = []) {
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };
  const minX = Math.floor(bnds.minX), maxX = Math.ceil(bnds.maxX);
  const minZ = Math.floor(bnds.minZ), maxZ = Math.ceil(bnds.maxZ);
  const w = maxX - minX + 1, h = maxZ - minZ + 1;
  const grid = new Uint8Array(w * h);

  const stampPoly = (outer, bit, pad = 0) => {
    if (!outer || outer.length < 3) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of outer) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const ix0 = Math.max(0, Math.floor(x0 - pad) - minX);
    const ix1 = Math.min(w - 1, Math.ceil(x1 + pad) - minX);
    const iz0 = Math.max(0, Math.floor(z0 - pad) - minZ);
    const iz1 = Math.min(h - 1, Math.ceil(z1 + pad) - minZ);

    for (let iz = iz0; iz <= iz1; iz++) {
      const pz = minZ + iz + 0.5;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + ix + 0.5;
        let inside = false;
        for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
          const xi = outer[i][0], zi = outer[i][1];
          const xj = outer[j][0], zj = outer[j][1];
          if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi) inside = !inside;
        }
        if (inside) grid[iz * w + ix] |= bit;
      }
    }
  };

  for (const b of gisData.buildings || []) stampPoly(b.outer, 1, 0.35);
  for (const r of gisData.roads || []) stampPoly(r.outer, 2, 0);
  for (const s of gisData.sidewalks || []) stampPoly(s.outer, 4, 0);
  for (const wt of gisData.waters || []) stampPoly(wt.outer, 8, 0.6);

  for (const cz of clearZones) {
    if (cz.rect) {
      const [rx0, rz0, rx1, rz1] = cz.rect;
      for (let z = Math.floor(rz0); z <= Math.ceil(rz1); z++) {
        for (let x = Math.floor(rx0); x <= Math.ceil(rx1); x++) {
          const ix = x - minX, iz = z - minZ;
          if (ix >= 0 && ix < w && iz >= 0 && iz < h) grid[iz * w + ix] |= 16;
        }
      }
    } else if (cz.r) {
      const r2 = cz.r * cz.r;
      for (let z = Math.floor(cz.z - cz.r); z <= Math.ceil(cz.z + cz.r); z++) {
        for (let x = Math.floor(cz.x - cz.r); x <= Math.ceil(cz.x + cz.r); x++) {
          if ((x - cz.x) * (x - cz.x) + (z - cz.z) * (z - cz.z) <= r2) {
            const ix = x - minX, iz = z - minZ;
            if (ix >= 0 && ix < w && iz >= 0 && iz < h) grid[iz * w + ix] |= 16;
          }
        }
      }
    }
  }

  return {
    getFlags(x, z) {
      const ix = Math.floor(x) - minX, iz = Math.floor(z) - minZ;
      if (ix < 0 || ix >= w || iz < 0 || iz >= h) return 0;
      return grid[iz * w + ix];
    },
  };
}

export function buildTsinghuaTerrainAndWater(scene, gisData) {
  setDEMData(gisData.dem);
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };
  const mapW = bnds.maxX - bnds.minX;
  const mapD = bnds.maxZ - bnds.minZ;
  const centerX = (bnds.minX + bnds.maxX) * 0.5;
  const centerZ = (bnds.minZ + bnds.maxZ) * 0.5;

  const group = new THREE.Group();
  group.name = 'TsinghuaTerrainAndWater';

  const groundGeo = new THREE.PlaneGeometry(mapW, mapD, 240, 200);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(centerX, 0, centerZ);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, getGroundHeight(pos.getX(i), pos.getZ(i)));
  }
  const nonIdxGround = groundGeo.toNonIndexed();
  groundGeo.dispose();
  nonIdxGround.computeVertexNormals();

  const vCount = nonIdxGround.attributes.position.count;
  const gColors = new Float32Array(vCount * 3);
  nonIdxGround.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  const groundMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.92, threshold: 0.44 }
  );
  const groundMesh = new THREE.Mesh(nonIdxGround, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Roads & Campus Walkways (strictly velvety matte!)
  const roadMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#6b727a', roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'road', coverage: 0.72, threshold: 0.45 }
  );
  const pathMat = applySnowCoating(
    new THREE.MeshStandardMaterial({ color: '#ddd3be', roughness: 0.92, metalness: 0.0, flatShading: true }),
    { pattern: 'pavement', coverage: 0.9, threshold: 0.45 }
  );
  const roadGeo = drapePolygonList(gisData.roads, 0.12, bnds, 2);
  if (roadGeo) {
    const m = new THREE.Mesh(roadGeo, roadMat); m.receiveShadow = true; group.add(m);
  }
  const pathGeo = drapePolygonList(gisData.sidewalks, 0.06, bnds, 1);
  if (pathGeo) {
    const m = new THREE.Mesh(pathGeo, pathMat); m.receiveShadow = true; group.add(m);
  }

  // Smooth Optical Water Shader (水木清华荷塘 / 近春园荷塘月色 / 校河万泉河!)
  const waterUniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color('#6dbac4') },
    uDeep: { value: new THREE.Color('#2c6b86') },
    uFoam: { value: new THREE.Color('#e8f6f8') },
    uNight: { value: 0 },
  };
  const waterGeo = buildWaterGeometryWithShoreDist(gisData.waters, bnds);
  if (waterGeo) {
    const waterMat = applyBoundaryFade(
      new THREE.MeshStandardMaterial({ color: '#4c98ad', roughness: 0.24, metalness: 0.06, flatShading: false })
    );
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = waterUniforms.uTime;
      shader.uniforms.uShallow = waterUniforms.uShallow;
      shader.uniforms.uDeep = waterUniforms.uDeep;
      shader.uniforms.uFoam = waterUniforms.uFoam;
      shader.uniforms.uWaterNight = waterUniforms.uNight;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aShoreDist;\nvarying float vShoreDist;\nvarying vec2 vWaterXZ;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvShoreDist = aShoreDist;\nvWaterXZ = position.xz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uWaterTime;\nuniform vec3 uShallow;\nuniform vec3 uDeep;\nuniform vec3 uFoam;\nuniform float uWaterNight;\nvarying float vShoreDist;\nvarying vec2 vWaterXZ;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float depthT = smoothstep(0.0, 5.5, vShoreDist);
           vec3 wCol = mix(uShallow, uDeep, depthT);
           float rip = sin(vWaterXZ.x * 1.1 + uWaterTime * 1.35) * cos(vWaterXZ.y * 0.9 - uWaterTime * 1.05);
           wCol += vec3(0.032, 0.045, 0.052) * rip * (1.0 - uWaterNight * 0.65);
           float foam = smoothstep(0.75, 0.0, vShoreDist);
           wCol = mix(wCol, uFoam, foam * 0.42 * (1.0 - uWaterNight * 0.6));
           diffuseColor.rgb = wCol;`
        );
    };
    waterMat.customProgramCacheKey = () => 'tsinghua-water-v1';
    const wMesh = new THREE.Mesh(waterGeo, waterMat);
    wMesh.receiveShadow = true;
    group.add(wMesh);
  }

  scene.add(group);

  const gPos = nonIdxGround.attributes.position;
  const gColAttr = nonIdxGround.attributes.color;
  const tmpColor = new THREE.Color();

  function updateSeason(state) {
    roadMat.color.copy(state.roadColor);
    pathMat.color.copy(state.pathColor);
    waterUniforms.uShallow.value.copy(state.waterShallow);
    waterUniforms.uDeep.value.copy(state.waterDeep);
    waterUniforms.uFoam.value.copy(state.waterFoam);

    // Smooth uniform Tsinghua campus lawn + gentle subtle urban fringe transition
    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i), vz = gPos.getZ(i);
      const n = Math.sin(vx * 0.035) * Math.cos(vz * 0.038) * 0.14;
      const t = THREE.MathUtils.clamp(0.5 + n, 0, 1);
      tmpColor.copy(state.grassDark).lerp(state.grassMid, t);
      gColAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    gColAttr.needsUpdate = true;
  }

  return {
    group,
    updateSeason,
    updateWater(elapsed, state) {
      waterUniforms.uTime.value = elapsed;
      waterUniforms.uNight.value = state.nightFactor;
    },
  };
}
