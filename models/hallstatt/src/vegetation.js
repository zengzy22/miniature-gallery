import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight, getGroundSlope, isNearLevelRoad, LAKE_WATER_Y } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { createWindFoliageMat, createContactShadowTexture } from './surface_shaders.js';
import { STYLE_CONFIGS } from './seasons.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Multi-tiered Conical Alpine Spruce / Larch Geometry (narrow fairytale Austrian conifer silhouette!)
 */
function createAlpineConiferGeometry(seed, tiers = 3) {
  const rand = mulberry32(seed);
  const parts = [];
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers;
    const rad = (0.95 - frac * 0.44) * (0.92 + rand() * 0.16);
    const h = (1.35 - frac * 0.24) * (0.92 + rand() * 0.16);
    const g = new THREE.ConeGeometry(rad, h, 7, 1).toNonIndexed();
    // Subtle organic branch jitter so conifers look hand-sculpted rather than mechanical!
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      if (vy < 0) {
        const ang = Math.atan2(vz, vx);
        const jit = 0.88 + 0.24 * Math.sin(ang * 3.0 + t * 1.7 + seed);
        pos.setXYZ(i, vx * jit, vy, vz * jit);
      }
    }
    g.rotateY(t * 0.52 + rand() * 0.4);
    g.translate(0, 0.55 + t * 0.68, 0);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Chunky faceted lakeside deciduous canopy (birch, maple, spring Alpine apple-blossom!)
 */
function createDeciduousCanopyGeometry(radius, seed) {
  const rand = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  const vMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    if (!vMap.has(k)) vMap.set(k, 0.86 + rand() * 0.26);
    const s = vMap.get(k);
    pos.setXYZ(i, x * s, y * s * 1.04, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSnowflakeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.5, 'rgba(244,250,255,0.58)');
  g.addColorStop(1, 'rgba(240,248,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Builds Hallstatt's Alpine Spruce & Golden Larch Forests + Lakeside Deciduous Trees + Seasonal Particles!
 */
export function buildVegetation(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(47560921);
  const group = new THREE.Group();
  group.name = 'HallstattAlpineVegetation';
  const bnds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };

  const windUniforms = { time: { value: 0 }, strength: { value: 0.20 } };
  const foliageMat = createWindFoliageMat(windUniforms, applySnowCoating);
  const trunkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#6b4d38', roughness: 0.93, metalness: 0.0, flatShading: true })
  );

  // Exclude trees directly along the Salzbergbahn funicular corridor!
  const nearFunicular = (x, z) => {
    const ax = anchors.salzbergbahn.x, az = anchors.salzbergbahn.z;
    const bx = anchors.rudolfsturm.x + 3.2, bz = anchors.rudolfsturm.z + 2.4;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
    return Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < 4.5;
  };

  const spruces = [];    // evergreen Alpine spruces
  const larches = [];    // deciduous Alpine larches (vivid golden-yellow in Autumn!)
  const deciduous = [];  // lakeside deciduous / spring blossom trees

  // 1. Dense Alpine Mountain Conifer Forest (West Salzberg slopes + East Obertraun hills)
  const gridStep = 6.2;
  for (let z = bnds.minZ + 8; z <= bnds.maxZ - 8; z += gridStep) {
    for (let x = bnds.minX + 8; x <= bnds.maxX - 8; x += gridStep) {
      const px = x + (rand() - 0.5) * gridStep * 0.85;
      const pz = z + (rand() - 0.5) * gridStep * 0.85;
      const f = spatialMask.getFlags(px, pz);
      if ((f & (1 | 2 | 4 | 8 | 16)) !== 0 || isNearLevelRoad(px, pz, 1.45)) continue;
      if (nearFunicular(px, pz)) continue;

      const gy = getGroundHeight(px, pz);
      const elev = gy - LAKE_WATER_Y;
      // Stay below high rocky alpine treeline (~50u) and skip vertical limestone cliff faces!
      if (elev < 0.35 || elev > 50.5) continue;
      const slope = getGroundSlope(px, pz);
      if (slope > 1.25) continue;

      // Natural density thinning near treeline and on steep rock ribs
      const treelineFade = elev > 36 ? 1 - (elev - 36) / 16 : 1;
      const slopeFade = slope > 0.72 ? 1 - (slope - 0.72) / 0.60 : 1;
      const groveNoise = 0.55 + 0.45 * Math.sin(px * 0.045 + pz * 0.032) * Math.cos(pz * 0.051 - px * 0.028);
      if (rand() > 0.78 * treelineFade * slopeFade * (0.65 + 0.45 * groveNoise)) continue;

      const scale = (0.72 + rand() * 0.62) * (0.78 + 0.25 * treelineFade);
      const item = {
        x: px,
        y: gy - 0.12,
        z: pz,
        scale,
        rot: rand() * Math.PI * 2,
        cIdx: Math.floor(rand() * 12),
      };

      // Lower lakeside/Lahn gardens get charming deciduous & blossom trees; slopes get spruces + golden larches!
      if (elev < 3.8 && rand() < 0.48) {
        deciduous.push(item);
      } else if (rand() < 0.30 + (elev > 14 && elev < 36 ? 0.14 : 0)) {
        larches.push(item);
      } else {
        spruces.push(item);
      }
    }
  }

  // 2. Curated Lakeside Park, Badeinsel & Village Edge Deciduous / Blossom Trees
  const curatedLakeside = [
    [anchors.badeinsel.x - 1.5, anchors.badeinsel.z + 1.2, 0.92],
    [anchors.badeinsel.x + 1.4, anchors.badeinsel.z + 0.8, 0.85],
    [anchors.badeinsel.x - 0.2, anchors.badeinsel.z - 4.2, 0.88],
    [-16.5, 138.0, 1.05], [-21.0, 144.0, 0.98], [-12.5, 131.5, 0.95],
    [-28.0, 118.0, 1.02], [-34.0, 108.0, 0.96], [-44.0, 84.0, 1.08],
    [-48.0, 78.0, 1.02], [-38.0, 62.0, 0.94], [-18.5, 1.8, 0.90],
    [-23.5, 2.2, 0.92], [-15.2, -37.5, 0.95], [-10.0, -42.0, 0.88],
    [164.0, -24.0, 1.15], [168.0, -16.0, 1.08], [160.0, -44.0, 1.12],
  ];
  for (const [cx, cz, sc] of curatedLakeside) {
    const f = spatialMask.getFlags(cx, cz);
    if ((f & (1 | 8)) !== 0) continue;
    deciduous.push({
      x: cx,
      y: getGroundHeight(cx, cz) - 0.08,
      z: cz,
      scale: sc,
      rot: rand() * Math.PI * 2,
      cIdx: Math.floor(rand() * 12),
    });
  }

  // Build InstancedMeshes (Spruce crowns + Larch crowns + Deciduous crowns + Trunks + Contact AO discs)
  const spruceGeo = createAlpineConiferGeometry(101, 3);
  const larchGeo = createAlpineConiferGeometry(209, 3);
  const decidGeo = createDeciduousCanopyGeometry(0.95, 317);
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.17, 1.25, 5);
  trunkGeo.translate(0, 0.62, 0);

  const spruceMesh = new THREE.InstancedMesh(spruceGeo, foliageMat, Math.max(1, spruces.length));
  const larchMesh = new THREE.InstancedMesh(larchGeo, foliageMat, Math.max(1, larches.length));
  const decidMesh = new THREE.InstancedMesh(decidGeo, foliageMat, Math.max(1, deciduous.length));
  const totalTrees = spruces.length + larches.length + deciduous.length;
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, totalTrees));

  spruceMesh.castShadow = true; spruceMesh.receiveShadow = true;
  larchMesh.castShadow = true; larchMesh.receiveShadow = true;
  decidMesh.castShadow = true; decidMesh.receiveShadow = true;
  trunkMesh.castShadow = false; trunkMesh.receiveShadow = true;

  // Ground Contact Shadow AO Discs beneath trees (1 draw call!)
  const aoGeo = new THREE.PlaneGeometry(2.6, 2.6);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = applyBoundaryFade(
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const aoMesh = new THREE.InstancedMesh(aoGeo, aoMat, Math.max(1, totalTrees));

  const dummy = new THREE.Object3D();
  let tIdx = 0;

  const populateList = (list, crownMesh, isConifer) => {
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      // Crown
      dummy.position.set(it.x, it.y + (isConifer ? 0.25 * it.scale : 1.22 * it.scale), it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.set(it.scale, it.scale * (isConifer ? 1.18 : 0.96), it.scale);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);

      // Trunk
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.set(it.scale * 0.9, it.scale * (isConifer ? 0.95 : 1.05), it.scale * 0.9);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(tIdx, dummy.matrix);

      // Contact AO disc
      dummy.position.set(it.x, it.y + 0.16, it.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(it.scale * 0.95, 1, it.scale * 0.95);
      dummy.updateMatrix();
      aoMesh.setMatrixAt(tIdx, dummy.matrix);

      tIdx++;
    }
    crownMesh.instanceMatrix.needsUpdate = true;
  };

  populateList(spruces, spruceMesh, true);
  populateList(larches, larchMesh, true);
  populateList(deciduous, decidMesh, false);
  trunkMesh.instanceMatrix.needsUpdate = true;
  aoMesh.instanceMatrix.needsUpdate = true;

  if (spruces.length) group.add(spruceMesh);
  if (larches.length) group.add(larchMesh);
  if (deciduous.length) group.add(decidMesh);
  if (totalTrees) group.add(trunkMesh, aoMesh);

  // =========================================================================
  // SEASONAL ATMOSPHERIC PARTICLES (Spring blossoms / Autumn larch needles / Winter snow!)
  // =========================================================================
  const PARTICLE_COUNT = 520;
  const pPos = new Float32Array(PARTICLE_COUNT * 3);
  const pVel = new Float32Array(PARTICLE_COUNT * 3);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    pPos[i * 3] = (rand() - 0.5) * 260;
    pPos[i * 3 + 1] = LAKE_WATER_Y + 4 + rand() * 72;
    pPos[i * 3 + 2] = (rand() - 0.5) * 240;
    pVel[i * 3] = (rand() - 0.35) * 2.2;
    pVel[i * 3 + 1] = -(2.4 + rand() * 2.8);
    pVel[i * 3 + 2] = (rand() - 0.5) * 1.8;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: createSnowflakeTexture(),
    color: '#ffffff',
    size: 1.55,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);

  scene.add(group);

  // Smooth seasonal color blending across all 3 alpine tree families
  const tmpC = new THREE.Color();
  const c0 = new THREE.Color(), c1 = new THREE.Color(), c2 = new THREE.Color(), c3 = new THREE.Color();

  function blendFamily(list, mesh, familyKey, styleTrees, weights) {
    if (!list.length) return;
    const fam = styleTrees[familyKey];
    for (let i = 0; i < list.length; i++) {
      const idx = list[i].cIdx;
      c0.set(fam.spring[idx % fam.spring.length]);
      c1.set(fam.summer[idx % fam.summer.length]);
      c2.set(fam.autumn[idx % fam.autumn.length]);
      c3.set(fam.winter[idx % fam.winter.length]);
      tmpC.setRGB(
        c0.r * weights[0] + c1.r * weights[1] + c2.r * weights[2] + c3.r * weights[3],
        c0.g * weights[0] + c1.g * weights[1] + c2.g * weights[2] + c3.g * weights[3],
        c0.b * weights[0] + c1.b * weights[1] + c2.b * weights[2] + c3.b * weights[3]
      );
      mesh.setColorAt(i, tmpC);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function updateSeason(state) {
    trunkMat.color.copy(state.trunkColor);
    const cfg = STYLE_CONFIGS[state.toStyleKey] || STYLE_CONFIGS.storybook_fine;
    blendFamily(spruces, spruceMesh, 'spruce', cfg.trees, state.weights);
    blendFamily(larches, larchMesh, 'larch', cfg.trees, state.weights);
    blendFamily(deciduous, decidMesh, 'deciduous', cfg.trees, state.weights);

    pMat.color.copy(state.particleColor);
    pMat.opacity = state.particleAlpha * (1 - state.nightFactor * 0.25);
    pMat.size = THREE.MathUtils.lerp(1.25, 2.05, state.weights[3]);
    aoMat.opacity = THREE.MathUtils.lerp(0.72, 0.35, state.weights[3]);
  }

  return {
    group,
    treeCount: totalTrees,
    spruceCount: spruces.length,
    larchCount: larches.length,
    deciduousCount: deciduous.length,
    updateSeason,
    updateParticles(dt, elapsed, winterWeight, camTarget) {
      windUniforms.time.value = elapsed * 1.45;
      windUniforms.strength.value = THREE.MathUtils.lerp(0.22, 0.14, winterWeight);

      const posAttr = pGeo.attributes.position;
      const cx = camTarget ? camTarget.x : 0;
      const cz = camTarget ? camTarget.z : 0;
      const fallMul = THREE.MathUtils.lerp(0.78, 1.38, winterWeight);
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        let px = posAttr.getX(i) + (pVel[i * 3] + Math.sin(elapsed * 0.9 + i) * 0.85) * dt;
        let py = posAttr.getY(i) + pVel[i * 3 + 1] * fallMul * dt;
        let pz = posAttr.getZ(i) + (pVel[i * 3 + 2] + Math.cos(elapsed * 0.75 + i) * 0.65) * dt;
        if (py < LAKE_WATER_Y + 0.5 || Math.abs(px - cx) > 165 || Math.abs(pz - cz) > 155) {
          px = cx + (rand() - 0.5) * 240;
          py = LAKE_WATER_Y + 46 + rand() * 34;
          pz = cz + (rand() - 0.5) * 220;
        }
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;
    },
  };
}
