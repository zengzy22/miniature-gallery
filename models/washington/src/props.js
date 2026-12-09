import * as THREE from 'three';
import { getGroundHeight } from './gis_terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';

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

function createWarmGlowPoolTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  // Silky soft Gaussian-like warm golden falloff (no harsh hot spot, wide gentle spill!)
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 226, 162, 0.50)');
  grad.addColorStop(0.18, 'rgba(255, 196, 112, 0.34)');
  grad.addColorStop(0.42, 'rgba(248, 158, 72, 0.16)');
  grad.addColorStop(0.72, 'rgba(235, 122, 44, 0.05)');
  grad.addColorStop(1.0, 'rgba(230, 108, 34, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingSpillTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  // Ultra-soft architectural ambient spill that gently washes adjacent sidewalks & dark asphalt roads
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 218, 154, 0.24)');
  grad.addColorStop(0.28, 'rgba(255, 190, 110, 0.16)');
  grad.addColorStop(0.6, 'rgba(240, 150, 74, 0.065)');
  grad.addColorStop(0.86, 'rgba(225, 122, 52, 0.015)');
  grad.addColorStop(1.0, 'rgba(220, 110, 40, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an ultra-high-detail, densely furry cute colorful red plushie character!
 * - Smooth high-resolution plush core + 1,840 individual fine tapered fur strands (1,600 body + 240 fuzzy ears!)
 * - Vibrant strawberry-red -> coral-pink -> rosy-peach velvet color gradient across strands
 * - Subtle GPU breeze/bounce fur-tip flutter
 * - Oversized glossy kawaii eyes with dual specular catchlights, rosy cheeks, tiny smile, yellow knit scarf & boots!
 */
function createDenseFurryRedPlushie(furTimeUniform) {
  const rand = mulberry32(20261208);
  const walker = new THREE.Group();
  walker.name = 'DenseFurryRedPlushie';

  const bodyRig = new THREE.Group();
  walker.add(bodyRig);

  // Cute rounded caramel-cream plush boots/paws
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#ffe3b3',
    roughness: 0.72,
    metalness: 0.04,
  });
  const bootSoleMat = new THREE.MeshStandardMaterial({
    color: '#c96f4a',
    roughness: 0.85,
  });

  function makeFoot(side) {
    const fg = new THREE.Group();
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), bootMat);
    shoe.scale.set(0.95, 0.72, 1.38);
    shoe.castShadow = true;
    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.05, 12), bootSoleMat);
    sole.position.y = -0.1;
    sole.scale.set(0.95, 1, 1.32);
    fg.add(shoe, sole);
    fg.position.set(side * 0.22, 0.14, 0.06);
    return fg;
  }

  const leftFoot = makeFoot(-1);
  const rightFoot = makeFoot(1);
  bodyRig.add(leftFoot, rightFoot);

  // Main squishy plush body group
  const fluffGroup = new THREE.Group();
  fluffGroup.position.y = 0.78;
  bodyRig.add(fluffGroup);

  // High-resolution plush inner velvet skin (vivid strawberry red)
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#d93243',
    roughness: 0.94,
    metalness: 0.0,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 28, 20), coreMat);
  core.scale.set(1.02, 0.96, 1.0);
  core.castShadow = true;
  core.receiveShadow = true;
  fluffGroup.add(core);

  // =========================================================================
  // 10,800 INDIVIDUAL ULTRA-DENSE VELVET PLUSH FUR STRANDS (1 InstancedMesh!)
  // =========================================================================
  const BODY_STRANDS = 9600;
  const EAR_STRANDS = 600; // per ear x 2 = 1,200 -> 10,800 total ultra-dense plush strands!
  const TOTAL_STRANDS = BODY_STRANDS + EAR_STRANDS * 2;

  // Fine silky tapered plush fur filament (lightweight 4-sided cone -> ultra-dense velvet coat at 60fps!)
  const strandGeo = new THREE.ConeGeometry(0.021, 0.25, 4, 1, false);
  strandGeo.translate(0, 0.1, 0);

  const furMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.94,
    metalness: 0.0,
  });

  // Gentle GPU fur-tip flutter so all 10,800 plush hairs softly ruffle in motion & breeze!
  furMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurTime = furTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uFurTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float tipMask = clamp((position.y + 0.025) / 0.25, 0.0, 1.0);
         float fPhase = float(gl_InstanceID) * 0.37 + uFurTime * 5.2;
         transformed.x += sin(fPhase) * 0.019 * tipMask * tipMask;
         transformed.z += cos(fPhase * 0.83) * 0.019 * tipMask * tipMask;`
      );
  };
  furMat.customProgramCacheKey = () => 'dense-plush-fur-10800-v2';

  const furInst = new THREE.InstancedMesh(strandGeo, furMat, TOTAL_STRANDS);
  furInst.castShadow = true;
  furInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qJitter = new THREE.Quaternion();
  const eulerJit = new THREE.Euler();

  // Lush strawberry-red -> cherry-coral -> rosy-pink -> cream-blush fur palette!
  const cDeepRed = new THREE.Color('#d62b3d');
  const cBrightRed = new THREE.Color('#f04155');
  const cCoralPink = new THREE.Color('#ff6e7f');
  const cPeachBelly = new THREE.Color('#ffadb6');
  const tmpCol = new THREE.Color();

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  let sIdx = 0;

  // 1a. 1,600 dense Fibonacci-lattice fur strands wrapping the entire plush body!
  for (let i = 0; i < BODY_STRANDS; i++) {
    const yNorm = 1 - ((i + 0.5) / BODY_STRANDS) * 2; // +1 (top) to -1 (bottom)
    const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const theta = goldenAngle * i;
    const nx = Math.cos(theta) * rRing;
    const ny = yNorm;
    const nz = Math.sin(theta) * rRing;

    // Surface point on slightly plump ellipsoid core
    const px = nx * 0.53;
    const py = ny * 0.50;
    const pz = nz * 0.52;

    // Keep a crisp soft face pocket on the front (+Z) so the glossy kawaii eyes & smile shine through the lush fur!
    const distFace = Math.hypot(px * 0.9, (py - 0.04) * 1.15, pz - 0.56);
    const nearFace = pz > 0.34 && distFace < 0.36;

    dirVec.set(nx, ny * 1.05 - 0.18, nz).normalize(); // natural slight fluffy gravity droop
    qAlign.setFromUnitVectors(upVec, dirVec);
    eulerJit.set((rand() - 0.5) * 0.42, rand() * Math.PI * 2, (rand() - 0.5) * 0.42);
    qJitter.setFromEuler(eulerJit);

    dummy.position.set(px, py, pz);
    dummy.quaternion.copy(qAlign).multiply(qJitter);

    const lenScale = nearFace ? 0.28 : 0.85 + rand() * 0.52 + (ny > 0.65 ? 0.25 : 0);
    const thickScale = nearFace ? 0.6 : 0.82 + rand() * 0.42;
    dummy.scale.set(thickScale, lenScale, thickScale);
    dummy.updateMatrix();
    furInst.setMatrixAt(sIdx, dummy.matrix);

    // Rich plush color gradient: cozy rosy-peach front belly, vibrant strawberry-coral mid, deep berry top/back
    const bellyMask = Math.max(0, nz) * Math.max(0, 1 - Math.abs(ny + 0.12) * 1.6) * (1 - Math.abs(nx) * 1.2);
    if (bellyMask > 0.35) {
      tmpCol.copy(cCoralPink).lerp(cPeachBelly, (bellyMask - 0.35) * 1.25);
    } else if (ny > 0.25) {
      tmpCol.copy(cDeepRed).lerp(cBrightRed, 0.35 + rand() * 0.45);
    } else {
      tmpCol.copy(cBrightRed).lerp(cCoralPink, rand() * 0.65);
    }
    // Subtle velvety per-hair luminance depth
    tmpCol.multiplyScalar(0.9 + rand() * 0.2);
    furInst.setColorAt(sIdx, tmpCol);
    sIdx++;
  }

  // 1b. Two adorable fuzzy plush mini-ears on top of head (120 strands each!)
  for (const side of [-1, 1]) {
    const earCx = side * 0.36;
    const earCy = 0.48;
    const earCz = 0.04;
    const earCore = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), coreMat);
    earCore.scale.set(0.9, 1.25, 0.85);
    earCore.position.set(earCx, earCy, earCz);
    earCore.rotation.z = -side * 0.32;
    earCore.castShadow = true;
    fluffGroup.add(earCore);

    for (let i = 0; i < EAR_STRANDS; i++) {
      const yN = 1 - ((i + 0.5) / EAR_STRANDS) * 2;
      const rR = Math.sqrt(Math.max(0, 1 - yN * yN));
      const th = goldenAngle * i;
      const ex = Math.cos(th) * rR;
      const ey = yN;
      const ez = Math.sin(th) * rR;

      dirVec.set(ex, ey, ez).normalize();
      qAlign.setFromUnitVectors(upVec, dirVec);
      dummy.position.set(earCx + ex * 0.13, earCy + ey * 0.18, earCz + ez * 0.13);
      dummy.quaternion.copy(qAlign);
      dummy.scale.set(0.75, 0.65 + rand() * 0.45, 0.75);
      dummy.updateMatrix();
      furInst.setMatrixAt(sIdx, dummy.matrix);

      tmpCol.copy(cBrightRed).lerp(cPeachBelly, ey > 0.3 ? 0.55 : 0.15);
      furInst.setColorAt(sIdx, tmpCol);
      sIdx++;
    }
  }

  furInst.instanceMatrix.needsUpdate = true;
  furInst.instanceColor.needsUpdate = true;
  fluffGroup.add(furInst);

  // Cute fuzzy stubby arms
  const armGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const armMat = new THREE.MeshStandardMaterial({ color: '#ef4558', roughness: 0.92 });
  const leftArm = new THREE.Mesh(armGeo, armMat);
  leftArm.position.set(-0.62, -0.06, 0.14);
  leftArm.scale.set(1.15, 0.85, 0.9);
  leftArm.castShadow = true;
  fluffGroup.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, armMat);
  rightArm.position.set(0.62, -0.06, 0.14);
  rightArm.scale.set(1.15, 0.85, 0.9);
  rightArm.castShadow = true;
  fluffGroup.add(rightArm);

  // =========================================================================
  // EXPRESSIVE KAWAII HIGH-PRECISION FACE (+Z front)
  // =========================================================================
  const eyeMat = new THREE.MeshStandardMaterial({
    color: '#1b1416',
    roughness: 0.08,
    metalness: 0.1,
  });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: '#ff96aa',
    roughness: 0.85,
  });

  const eyeGeo = new THREE.SphereGeometry(0.105, 18, 14);
  const catchBig = new THREE.SphereGeometry(0.036, 10, 8);
  const catchSmall = new THREE.SphereGeometry(0.017, 8, 6);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.2, 0.1, 0.6);
    eye.scale.set(0.95, 1.15, 0.78);
    fluffGroup.add(eye);

    // Dual anime/plushie catchlights for irresistible lively cuteness!
    const c1 = new THREE.Mesh(catchBig, catchMat);
    c1.position.set(side * 0.2 + 0.03, 0.148, 0.676);
    fluffGroup.add(c1);

    const c2 = new THREE.Mesh(catchSmall, catchMat);
    c2.position.set(side * 0.2 - 0.025, 0.068, 0.674);
    fluffGroup.add(c2);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), cheekMat);
    cheek.scale.set(1.3, 0.68, 0.45);
    cheek.position.set(side * 0.34, -0.02, 0.55);
    fluffGroup.add(cheek);
  }

  // Tiny cheerful smile mouth arc
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.02, 8, 16, Math.PI),
    eyeMat
  );
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.01, 0.635);
  fluffGroup.add(smile);

  // Sunny butter-yellow knitted scarf collar + fluttering tail (pops vividly against the red fur!)
  const scarfMat = new THREE.MeshStandardMaterial({
    color: '#ffd24c',
    roughness: 0.86,
  });
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.095, 10, 24), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.set(0, -0.37, 0.02);
  scarfRing.castShadow = true;
  fluffGroup.add(scarfRing);

  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.42), scarfMat);
  scarfTail.position.set(0.18, -0.38, -0.44);
  scarfTail.rotation.set(-0.22, -0.38, 0);
  scarfTail.castShadow = true;
  fluffGroup.add(scarfTail);

  // Warm dusk lantern glow halo beneath our plushie
  const walkerLanternMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffd380'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lanternHalo = new THREE.Mesh(new THREE.CircleGeometry(1.5, 18), walkerLanternMat);
  lanternHalo.rotation.x = -Math.PI / 2;
  lanternHalo.position.y = 0.06;
  walker.add(lanternHalo);

  // 2x larger adorable hero plushie scale!
  walker.scale.setScalar(2.96);

  return {
    root: walker,
    bodyRig,
    fluffGroup,
    leftFoot,
    rightFoot,
    leftArm,
    rightArm,
    scarfTail,
    walkerLanternMat,
  };
}

/**
 * Generates 2x denser petite streetlamp positions (~2,000 lamps!) lining ALL 1:1 GIS roads, sidewalks & parks!
 */
function collectDenseRoadsideLamps(gisData, spatialMask) {
  const b = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const lampCoords = [];
  const spacing = 4.6;
  const gridMap = new Map();
  const cellKey = (x, z) => `${Math.floor(x / spacing)},${Math.floor(z / spacing)}`;

  function tryAddLamp(x, z, minD = 4.0) {
    if (x < b.minX + 75 || x > b.maxX - 75 || z < b.minZ + 70 || z > b.maxZ - 70) return false;
    // Never place inside a building (1) or water (8)
    const f = spatialMask.getFlags(x, z);
    if ((f & 1) !== 0 || (f & 8) !== 0) return false;

    const cx = Math.floor(x / spacing);
    const cz = Math.floor(z / spacing);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = gridMap.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const [lx, lz] of list) {
          if ((lx - x) * (lx - x) + (lz - z) * (lz - z) < minD * minD) return false;
        }
      }
    }
    lampCoords.push([x, z]);
    const k = cellKey(x, z);
    if (!gridMap.has(k)) gridMap.set(k, []);
    gridMap.get(k).push([x, z]);
    return true;
  }

  // 1. Monument Circular Plaza ring of petite lamps
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + Math.PI / 28;
    tryAddLamp(Math.cos(a) * 11.9, Math.sin(a) * 11.9, 2.4);
  }

  // 2. Walk real 1:1 surveyed road & sidewalk edges across ALL 4 expanded quadrants!
  const MAX_LAMPS = 4600;
  function sampleEdges(polyList, stepLen, minDist, nudgeOut) {
    for (let pi = 0; pi < polyList.length; pi++) {
      if (lampCoords.length >= MAX_LAMPS) return;
      const ring = polyList[pi].outer;
      if (!ring || ring.length < 4) continue;
      for (let i = 0; i < ring.length - 1; i++) {
        if (lampCoords.length >= MAX_LAMPS) return;
        const [ax, az] = ring[i];
        const [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.2) continue;
        const nx = (bz - az) / len;
        const nz = -(bx - ax) / len;
        const count = Math.max(1, Math.floor(len / stepLen));
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count;
          const px = ax + (bx - ax) * t + nx * nudgeOut;
          const pz = az + (bz - az) * t + nz * nudgeOut;
          const distCenter = Math.hypot(px - 60, pz + 10);
          const dReq = distCenter < 180 ? minDist : distCenter < 360 ? minDist * 1.45 : minDist * 2.1;
          tryAddLamp(px, pz, dReq);
        }
      }
    }
  }

  sampleEdges(gisData.sidewalks, 4.8, 4.2, 0.24);
  sampleEdges(gisData.roads, 5.2, 4.8, 0.42);

  return lampCoords;
}

/**
 * Collects subtle building-perimeter ambient light spill positions onto adjacent sidewalks & roads!
 */
function collectBuildingRoadSpills(gisData, spatialMask) {
  const bnds = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const spills = [];
  const spacing = 8.4;
  const grid = new Map();
  const cellKey = (x, z) => `${Math.floor(x / spacing)},${Math.floor(z / spacing)}`;
  const MAX_SPILLS = 3400;

  function tryAddSpill(x, z, scale) {
    if (spills.length >= MAX_SPILLS) return false;
    if (x < bnds.minX + 75 || x > bnds.maxX - 75 || z < bnds.minZ + 70 || z > bnds.maxZ - 70) return false;
    const f = spatialMask.getFlags(x, z);
    // Must lie outside buildings (1) and water (8), and wash onto roads (2) or sidewalks/plazas (4)!
    if ((f & 1) !== 0 || (f & 8) !== 0 || (f & 6) === 0) return false;

    const cx = Math.floor(x / spacing);
    const cz = Math.floor(z / spacing);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const s of list) {
          if ((s.x - x) * (s.x - x) + (s.z - z) * (s.z - z) < 6.8 * 6.8) return false;
        }
      }
    }
    const item = { x, z, scale };
    spills.push(item);
    const k = cellKey(x, z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(item);
    return true;
  }

  for (let bi = 0; bi < gisData.buildings.length; bi++) {
    if (spills.length >= MAX_SPILLS) break;
    const b = gisData.buildings[bi];
    if (b.area < 16 || !b.outer || b.outer.length < 4) continue;
    const scale = Math.min(1.42, 0.86 + Math.sqrt(b.area) * 0.018);
    const ring = b.outer;
    for (let i = 0; i < ring.length - 1; i++) {
      if (spills.length >= MAX_SPILLS) break;
      const [ax, az] = ring[i];
      const [bx, bz] = ring[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 4.0) continue;
      const nx = (bz - az) / len;
      const nz = -(bx - ax) / len;
      const count = Math.max(1, Math.floor(len / 8.5));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const ex = ax + (bx - ax) * t;
        const ez = az + (bz - az) * t;
        // Project outward 3.2 units onto the adjacent street/sidewalk (check both normal signs so winding never fails)
        if (!tryAddSpill(ex + nx * 3.2, ez + nz * 3.2, scale)) {
          tryAddSpill(ex - nx * 3.2, ez - nz * 3.2, scale);
        }
      }
    }
  }
  return spills;
}

export function buildPropsAndWalkers(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'PropsAndWalkers';

  // =========================================================================
  // 1. DENSE PETITE STREETLAMPS LINING ALL 1:1 ROADS & PARKS (~900 lamps!)
  // =========================================================================
  const lampCoords = collectDenseRoadsideLamps(gisData, spatialMask);
  const totalLamps = lampCoords.length;

  // Delicate petite scale (height = 1.08, slender classic D.C. twin/globe iron lamppost)
  const postGeo = new THREE.CylinderGeometry(0.028, 0.044, 1.08, 5);
  postGeo.translate(0, 0.54, 0);
  const postMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2a2f36'),
      roughness: 0.72,
      flatShading: true,
    })
  );

  const bulbGeo = new THREE.IcosahedronGeometry(0.105, 0);
  const bulbMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f7efe0'),
      emissive: new THREE.Color('#ffbe62'),
      emissiveIntensity: 0.05,
      roughness: 0.35,
    })
  );

  const postInst = new THREE.InstancedMesh(postGeo, postMat, totalLamps);
  postInst.castShadow = false;
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, totalLamps);

  // Wider, silkier, softer radial warm light pools (radius 2x wider so overlapping avenue glow feels velvety!)
  const glowTex = createWarmGlowPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(7.8, 7.8);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, totalLamps);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < totalLamps; i++) {
    const [lx, lz] = lampCoords[i];
    const y = getGroundHeight(lx, lz) + 0.08;

    dummy.position.set(lx, y, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, y + 1.1, lz);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, y + 0.065, lz);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  group.add(postInst, bulbInst, poolInst);

  // =========================================================================
  // 1b. SOFT BUILDING-TO-ROAD AMBIENT LIGHT SPILL (建筑物灯光微微照亮周边道路!)
  // =========================================================================
  const spillCoords = collectBuildingRoadSpills(gisData, spatialMask);
  const spillTex = createBuildingSpillTexture();
  const spillGeo = new THREE.PlaneGeometry(14.2, 14.2);
  spillGeo.rotateX(-Math.PI / 2);
  const spillMat = new THREE.MeshBasicMaterial({
    map: spillTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spillInst = new THREE.InstancedMesh(spillGeo, spillMat, spillCoords.length);
  const spillRand = mulberry32(20269911);
  const spillC0 = new THREE.Color('#ffd99a');
  const spillC1 = new THREE.Color('#ffbd72');
  const spillTmp = new THREE.Color();
  for (let i = 0; i < spillCoords.length; i++) {
    const s = spillCoords[i];
    const sy = getGroundHeight(s.x, s.z) + 0.145;
    dummy.position.set(s.x, sy, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.scale, 1, s.scale);
    dummy.updateMatrix();
    spillInst.setMatrixAt(i, dummy.matrix);
    spillTmp.copy(spillC0).lerp(spillC1, spillRand());
    spillInst.setColorAt(i, spillTmp);
  }
  spillInst.instanceMatrix.needsUpdate = true;
  if (spillInst.instanceColor) spillInst.instanceColor.needsUpdate = true;
  group.add(spillInst);

  // =========================================================================
  // 2. MINIATURE PARK BENCHES (Snow-coated!)
  // =========================================================================
  const benchGeo = new THREE.BoxGeometry(1.1, 0.28, 0.42);
  const benchMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8c5f3e'),
      roughness: 0.88,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.9, threshold: 0.45 }
  );

  const benchSpecs = [
    [-2.5, 16.0, Math.PI / 2],
    [2.5, 20.5, Math.PI / 2],
    [-110, -7.8, 0],
    [-140, -7.8, 0],
    [-170, -7.8, 0],
    [-110, 11.0, 0],
    [-140, 11.0, 0],
    [-170, 11.0, 0],
    [55, -10.5, 0],
    [105, -10.5, 0],
    [155, -10.5, 0],
    [55, 7.5, 0],
    [105, 7.5, 0],
    [155, 7.5, 0],
  ];

  const benchInst = new THREE.InstancedMesh(benchGeo, benchMat, benchSpecs.length);
  benchInst.castShadow = true;
  benchInst.receiveShadow = true;
  for (let i = 0; i < benchSpecs.length; i++) {
    const [bx, bz, rot] = benchSpecs[i];
    dummy.position.set(bx, getGroundHeight(bx, bz) + 0.22, bz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchInst.setMatrixAt(i, dummy.matrix);
  }
  benchInst.instanceMatrix.needsUpdate = true;
  group.add(benchInst);

  // =========================================================================
  // 3. HERO 1,840-STRAND DENSE FURRY RED PLUSHIE CHARACTER!
  // =========================================================================
  const furTimeUniform = { value: 0 };
  const walker = createDenseFurryRedPlushie(furTimeUniform);
  group.add(walker.root);

  const route2D = [
    [0, 12.8],
    [8.2, 8.6],
    [11.3, 0.5],
    [8.0, -8.2],
    [0, -11.3],
    [-8.2, -8.0],
    [-11.5, 0],
    [-11.0, 7.4],
    [-6.5, 11.6],
  ];
  const route3D = route2D.map(([x, z]) => new THREE.Vector3(x, getGroundHeight(x, z) + 0.1, z));
  const walkCurve = new THREE.CatmullRomCurve3(route3D, true, 'centripetal', 0.35);

  let walkProgress = 0.02;
  const walkerPos = new THREE.Vector3();
  const walkerNext = new THREE.Vector3();

  // =========================================================================
  // 4. COLORFUL MINI-FURBALL PARK COMPANIONS
  // =========================================================================
  const visitorColors = ['#ff7486', '#ffd15c', '#58c9b9', '#b197fc', '#5bb8f5', '#ff9854'];
  const visitors = [];
  const visitorPaths = [
    [
      [-92, -6.5],
      [-188, -6.5],
      [-188, 9.8],
      [-92, 9.8],
    ],
    [
      [35, -9.8],
      [185, -9.8],
      [185, 6.8],
      [35, 6.8],
    ],
    [
      [-18, -16],
      [14, -16],
      [14, 18],
      [-18, 18],
    ],
  ];

  const miniCoreGeo = new THREE.SphereGeometry(0.32, 12, 10);
  const miniSpikeGeo = new THREE.ConeGeometry(0.055, 0.16, 4);
  miniSpikeGeo.translate(0, 0.06, 0);
  const miniEyeMat = new THREE.MeshStandardMaterial({ color: '#1b1416', roughness: 0.15 });
  const miniEyeGeo = new THREE.SphereGeometry(0.052, 8, 8);
  const upV = new THREE.Vector3(0, 1, 0);
  const tmpD = new THREE.Vector3();
  const qTmp = new THREE.Quaternion();

  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const vMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(visitorColors[i % visitorColors.length]),
      roughness: 0.92,
    });
    const ball = new THREE.Mesh(miniCoreGeo, vMat);
    ball.position.y = 0.38;
    ball.castShadow = true;
    g.add(ball);

    // 140 dense mini-fur tufts per companion!
    const miniFur = new THREE.InstancedMesh(miniSpikeGeo, vMat, 140);
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let k = 0; k < 140; k++) {
      const yN = 1 - ((k + 0.5) / 140) * 2;
      const rR = Math.sqrt(Math.max(0, 1 - yN * yN));
      const nx = Math.cos(ga * k) * rR;
      const nz = Math.sin(ga * k) * rR;
      tmpD.set(nx, yN, nz).normalize();
      qTmp.setFromUnitVectors(upV, tmpD);
      dummy.position.set(nx * 0.29, 0.38 + yN * 0.29, nz * 0.29);
      dummy.quaternion.copy(qTmp);
      dummy.scale.setScalar(0.9);
      dummy.updateMatrix();
      miniFur.setMatrixAt(k, dummy.matrix);
    }
    miniFur.instanceMatrix.needsUpdate = true;
    g.add(miniFur);

    const eL = new THREE.Mesh(miniEyeGeo, miniEyeMat);
    eL.position.set(-0.11, 0.42, 0.3);
    const eR = new THREE.Mesh(miniEyeGeo, miniEyeMat);
    eR.position.set(0.11, 0.42, 0.3);
    g.add(eL, eR);
    group.add(g);

    const pts = visitorPaths[i % visitorPaths.length].map(
      ([x, z]) => new THREE.Vector3(x, getGroundHeight(x, z) + 0.1, z)
    );
    visitors.push({
      mesh: g,
      curve: new THREE.CatmullRomCurve3(pts, true),
      t: (i * 0.19) % 1,
      speed: 0.0045 + (i % 3) * 0.0014,
      phase: i * 1.7,
    });
  }

  scene.add(group);

  return {
    group,
    lampCount: totalLamps,
    walkerPosition: walkerPos,
    update(dt, elapsed, camera, seasonState) {
      const night = seasonState.nightFactor;
      furTimeUniform.value = elapsed;

      // 1. Update 2x denser softer streetlamp bulbs, wider glow pools & building-to-road light spill!
      bulbMat.emissiveIntensity = 0.06 + night * 2.45;
      poolMat.opacity = night * 0.72;
      poolInst.visible = night > 0.02;
      spillMat.opacity = night * 0.62;
      spillInst.visible = night > 0.02;

      // 2. Animate hero 1,840-strand Red Furry Plushie with joyful elastic hop-waddle!
      walkProgress = (walkProgress + dt * 0.015) % 1;
      walkCurve.getPointAt(walkProgress, walkerPos);
      walkCurve.getPointAt((walkProgress + 0.006) % 1, walkerNext);

      walkerPos.y = getGroundHeight(walkerPos.x, walkerPos.z) + 0.09;
      walker.root.position.copy(walkerPos);

      const yaw = Math.atan2(walkerNext.x - walkerPos.x, walkerNext.z - walkerPos.z);
      walker.root.rotation.y = yaw;

      const hopPhase = elapsed * 7.8;
      const bounce = Math.abs(Math.sin(hopPhase));
      walker.bodyRig.position.y = bounce * 0.24;
      walker.bodyRig.rotation.z = Math.sin(hopPhase) * 0.085;

      const stretchY = 0.92 + bounce * 0.16;
      const squashXZ = 1.04 - bounce * 0.07;
      walker.fluffGroup.scale.set(squashXZ, stretchY, squashXZ);

      walker.leftFoot.position.z = 0.06 + Math.sin(hopPhase) * 0.2;
      walker.rightFoot.position.z = 0.06 - Math.sin(hopPhase) * 0.2;
      walker.leftArm.position.y = -0.06 + Math.sin(hopPhase) * 0.09;
      walker.rightArm.position.y = -0.06 - Math.sin(hopPhase) * 0.09;
      walker.scarfTail.rotation.x = -0.22 + Math.sin(elapsed * 9.5) * 0.15;
      walker.walkerLanternMat.opacity = night * 0.65;

      // 3. Animate secondary colorful mini-furballs
      for (const v of visitors) {
        v.t = (v.t + dt * v.speed) % 1;
        const p = v.curve.getPointAt(v.t);
        const pNext = v.curve.getPointAt((v.t + 0.005) % 1);
        p.y = getGroundHeight(p.x, p.z) + 0.09;
        v.mesh.position.copy(p);
        v.mesh.rotation.y = Math.atan2(pNext.x - p.x, pNext.z - p.z);
        const vb = Math.abs(Math.sin(elapsed * 6.8 + v.phase));
        v.mesh.position.y += vb * 0.15;
        v.mesh.scale.set(1.03 - vb * 0.05, 0.94 + vb * 0.12, 1.03 - vb * 0.05);
      }
    },
  };
}
