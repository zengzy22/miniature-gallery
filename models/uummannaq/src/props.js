import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y, isSeaPoint } from './terrain.js';
import { applyBoundaryFade } from './snow.js';
import { createRandomMascotFleet } from './mascot.js';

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
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 224, 156, 0.56)');
  grad.addColorStop(0.22, 'rgba(255, 192, 108, 0.36)');
  grad.addColorStop(0.48, 'rgba(248, 154, 68, 0.16)');
  grad.addColorStop(0.76, 'rgba(232, 118, 42, 0.05)');
  grad.addColorStop(1.0, 'rgba(225, 104, 32, 0.0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedurally sculpts an authentic faceted Greenlandic iceberg mass (ZERO sharp pointy cones!):
 * Builds an irregular multi-ring polyhedron with wave-cut waterline notch, sheared vertical
 * glacial-blue ice cliff faces, and a broad gently-sloped / terraced snow-dusted plateau top.
 */
function buildSculptedIceMass({
  rx = 5.4,
  rz = 4.0,
  height = 3.8,
  sides = 10,
  slopeX = 0.0,
  slopeZ = 0.0,
  topScale = 0.86,
  notchScale = 0.90,
  cragAmp = 0.18,
  topBump = 0.35,
  saddleDepth = 0.0,
  rand,
}) {
  const angles = [];
  const rads = [];
  const phase1 = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (rand() - 0.5) * (0.28 / sides) * Math.PI * 2;
    const lobe = 1.0 + cragAmp * Math.cos(a * 2.0 + phase1) + (cragAmp * 0.65) * Math.sin(a * 3.0 + phase2);
    const jitter = 0.90 + rand() * 0.22;
    angles.push(a);
    rads.push(lobe * jitter);
  }

  // 4 vertical rings from below waterline -> wave-notched waterline -> sheared cliff shoulder -> plateau rim
  const rings = [
    { yFrac: -0.22, s: 1.06, isTop: false, colHex: '#7ac6e2' }, // submerged aqua ice foot
    { yFrac: 0.08,  s: notchScale, isTop: false, colHex: '#a5dcf2' }, // wave-cut glacial blue notch
    { yFrac: 0.56,  s: THREE.MathUtils.lerp(notchScale, topScale, 0.45) * 1.03, isTop: false, colHex: '#d3eefb' }, // sheared vertical ice cliff
    { yFrac: 1.00,  s: topScale, isTop: true, colHex: '#f5fbff' }, // crisp snow-white plateau rim
  ];

  const positions = [];
  const colors = [];
  const indices = [];
  const tmpC = new THREE.Color();

  const evalTopY = (px, pz) => {
    const nx = px / Math.max(1.0, rx);
    const nz = pz / Math.max(1.0, rz);
    const tilt = nx * slopeX + nz * slopeZ;
    // Broad saddle dip in center if saddleDepth > 0
    const saddle = saddleDepth > 0 ? -saddleDepth * Math.exp(-(nx * nx) * 2.8) * (1.0 - Math.min(1.0, nz * nz * 0.5)) : 0.0;
    const wave = Math.sin(nx * 2.6 + phase1) * Math.cos(nz * 2.3 + phase2) * topBump;
    return Math.max(0.55, height + tilt + saddle + wave);
  };

  for (let r = 0; r < rings.length; r++) {
    const rg = rings[r];
    for (let i = 0; i < sides; i++) {
      const ca = Math.cos(angles[i]), sa = Math.sin(angles[i]);
      const px = ca * rx * rads[i] * rg.s;
      const pz = sa * rz * rads[i] * rg.s;
      const topY = evalTopY(px, pz);
      const py = rg.yFrac < 0 ? rg.yFrac * 2.4 : topY * rg.yFrac;
      positions.push(px, py, pz);
      tmpC.set(rg.colHex);
      const facetVar = rg.isTop ? 0.98 + rand() * 0.03 : 0.90 + rand() * 0.14;
      tmpC.multiplyScalar(facetVar);
      colors.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }

  // Side walls between rings (outward CCW winding for x=cos(a), z=sin(a))
  for (let r = 0; r < rings.length - 1; r++) {
    const baseA = r * sides;
    const baseB = (r + 1) * sides;
    for (let i = 0; i < sides; i++) {
      const ni = (i + 1) % sides;
      const a = baseA + i, b = baseA + ni;
      const c = baseB + ni, d = baseB + i;
      indices.push(a, d, c, a, c, b);
    }
  }

  // Gently undulating broad snow-covered top plateau cap (outward +Y normals)
  const innerRingStart = positions.length / 3;
  const topRimStart = (rings.length - 1) * sides;
  for (let i = 0; i < sides; i++) {
    const ca = Math.cos(angles[i]), sa = Math.sin(angles[i]);
    const px = ca * rx * rads[i] * topScale * 0.48;
    const pz = sa * rz * rads[i] * topScale * 0.48;
    const py = evalTopY(px, pz) + 0.16 + (rand() - 0.5) * 0.16;
    positions.push(px, py, pz);
    tmpC.set('#f8fcff');
    colors.push(tmpC.r, tmpC.g, tmpC.b);
  }
  const centerIdx = positions.length / 3;
  const centerY = evalTopY(0, 0) + (saddleDepth > 0 ? -0.15 : 0.22);
  positions.push(0, centerY, 0);
  tmpC.set('#ffffff');
  colors.push(tmpC.r, tmpC.g, tmpC.b);

  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    const rimA = topRimStart + i, rimB = topRimStart + ni;
    const inA = innerRingStart + i, inB = innerRingStart + ni;
    indices.push(rimA, inA, inB, rimA, inB, rimB);
    indices.push(inA, centerIdx, inB);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an irregular translucent turquoise underwater glacial ice shelf below the waterline.
 */
function buildUnderwaterIceShelf(rx, rz, sides, rand) {
  const shape = new THREE.Shape();
  const phase = rand() * Math.PI * 2;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const rMod = 1.0 + 0.18 * Math.cos(a * 2.0 + phase) + 0.10 * Math.sin(a * 3.0 - phase) + (rand() - 0.5) * 0.10;
    const x = Math.cos(a) * rx * rMod;
    const y = Math.sin(a) * rz * rMod;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.75, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return geo;
}

/**
 * Creates a realistic Greenlandic Fjord Iceberg (Tabular, Blocky-Terraced, Sloped Wedge, or Saddle)
 * with glowing turquoise submerged ice shelves, vertical calved glacial-blue cliffs, broad snow
 * plateaus, and accompanying floating brash-ice chunks (ZERO sharp conical spikes!).
 */
function createFjordIceberg({ type = 'tabular', scale = 1.0, iceSculptMat, iceSubMat, rand }) {
  const berg = new THREE.Group();

  const addMass = (opts, ox = 0, oy = 0, oz = 0, ry = 0) => {
    const m = new THREE.Mesh(buildSculptedIceMass({ ...opts, rand }), iceSculptMat);
    m.position.set(ox, oy, oz);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    berg.add(m);
  };

  if (type === 'tabular') {
    // Classic flat-topped Greenlandic tabular berg: broad gently-tilted plateau & crisp vertical ice walls
    const rx = 6.2 + rand() * 1.4, rz = 4.2 + rand() * 1.1;
    const sub = new THREE.Mesh(buildUnderwaterIceShelf(rx * 1.24, rz * 1.24, 10, rand), iceSubMat);
    sub.position.y = -0.18;
    berg.add(sub);

    addMass({
      rx, rz, height: 3.1 + rand() * 0.8, sides: 11,
      slopeX: (rand() - 0.5) * 0.65, slopeZ: (rand() - 0.5) * 0.45,
      topScale: 0.90, notchScale: 0.93, cragAmp: 0.16, topBump: 0.24,
    });
    addMass({
      rx: rx * 0.46, rz: rz * 0.52, height: 1.55 + rand() * 0.45, sides: 8,
      slopeX: 0.35, slopeZ: 0.12, topScale: 0.88, notchScale: 0.94, cragAmp: 0.14, topBump: 0.14,
    }, rx * 0.62, 0, rz * 0.18, rand() * Math.PI);
  } else if (type === 'wedge') {
    // Iconic asymmetrical wedge iceberg: sheer high blunted cliff on one side, smooth ramp sliding into sea
    const rx = 5.8 + rand() * 1.1, rz = 3.9 + rand() * 0.9;
    const sub = new THREE.Mesh(buildUnderwaterIceShelf(rx * 1.28, rz * 1.22, 10, rand), iceSubMat);
    sub.position.y = -0.18;
    berg.add(sub);

    addMass({
      rx, rz, height: 3.4 + rand() * 0.7, sides: 10,
      slopeX: 2.25 + rand() * 0.6, slopeZ: (rand() - 0.5) * 0.55,
      topScale: 0.82, notchScale: 0.91, cragAmp: 0.18, topBump: 0.32,
    });
    addMass({
      rx: rx * 0.42, rz: rz * 0.58, height: 2.3 + rand() * 0.5, sides: 8,
      slopeX: -0.5, slopeZ: 0.4, topScale: 0.84, notchScale: 0.92, cragAmp: 0.16, topBump: 0.20,
    }, -rx * 0.38, 0, rz * 0.25, 0.4);
  } else if (type === 'saddle') {
    // Broad twin-shouldered saddle / dry-dock iceberg with carved snow valley between flat/sloped shoulders
    const rx = 6.0 + rand() * 1.0, rz = 3.8 + rand() * 0.8;
    const sub = new THREE.Mesh(buildUnderwaterIceShelf(rx * 1.24, rz * 1.24, 10, rand), iceSubMat);
    sub.position.y = -0.18;
    berg.add(sub);

    addMass({
      rx, rz, height: 4.5 + rand() * 0.8, sides: 11,
      slopeX: (rand() - 0.5) * 0.8, slopeZ: (rand() - 0.5) * 0.4,
      topScale: 0.80, notchScale: 0.91, cragAmp: 0.17, topBump: 0.36,
      saddleDepth: 2.15 + rand() * 0.45,
    });
  } else {
    // Blocky multi-tiered Greenlandic glacier castle (broad stepped flat blocks — never narrow cones!)
    const rx = 5.4 + rand() * 1.0, rz = 4.4 + rand() * 0.9;
    const sub = new THREE.Mesh(buildUnderwaterIceShelf(rx * 1.26, rz * 1.26, 10, rand), iceSubMat);
    sub.position.y = -0.18;
    berg.add(sub);

    addMass({
      rx, rz, height: 2.4 + rand() * 0.5, sides: 10,
      slopeX: 0.4, slopeZ: -0.3, topScale: 0.88, notchScale: 0.93, cragAmp: 0.18, topBump: 0.22,
    });
    addMass({
      rx: rx * 0.56, rz: rz * 0.54, height: 5.2 + rand() * 1.1, sides: 8,
      slopeX: 1.05, slopeZ: -0.45, topScale: 0.78, notchScale: 0.90, cragAmp: 0.16, topBump: 0.28,
    }, -rx * 0.18, 0, -rz * 0.10, rand() * 0.8);
    addMass({
      rx: rx * 0.44, rz: rz * 0.46, height: 3.4 + rand() * 0.6, sides: 7,
      slopeX: -0.75, slopeZ: 0.35, topScale: 0.82, notchScale: 0.92, cragAmp: 0.15, topBump: 0.20,
    }, rx * 0.34, 0, rz * 0.20, rand() * 1.2);
  }

  // 1-2 natural small calved bergy-bit ice chunks floating right off the main berg
  const bitCount = 1 + (rand() > 0.45 ? 1 : 0);
  for (let b = 0; b < bitCount; b++) {
    const ba = rand() * Math.PI * 2;
    const bd = 7.4 + rand() * 2.4;
    addMass({
      rx: 1.3 + rand() * 0.7, rz: 1.0 + rand() * 0.5, height: 0.75 + rand() * 0.45, sides: 7,
      slopeX: (rand() - 0.5) * 0.4, slopeZ: (rand() - 0.5) * 0.3,
      topScale: 0.84, notchScale: 0.94, cragAmp: 0.18, topBump: 0.10,
    }, Math.cos(ba) * bd, 0, Math.sin(ba) * bd, rand() * Math.PI);
  }

  berg.scale.setScalar(scale);
  return berg;
}

/**
 * Creates a Greenlandic Halibut Trawler, Red Royal Arctic Supply Vessel, or Small Fjord Boat.
 */
function createArcticBoat({ hullColor = '#c23b32', cabinColor = '#f5efe6', scale = 1.0, isTrawler = true }) {
  const boat = new THREE.Group();

  const hullMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.72, metalness: 0.05, flatShading: true })
  );
  const deckMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#c8b496', roughness: 0.88, metalness: 0.0, flatShading: true })
  );
  const cabinMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: cabinColor, roughness: 0.82, metalness: 0.0, flatShading: true })
  );
  const trimMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#345e85', roughness: 0.80, metalness: 0.0 })
  );

  const hullLen = isTrawler ? 3.4 : 2.0;
  const hullWid = isTrawler ? 1.2 : 0.78;
  const hullH = isTrawler ? 0.58 : 0.35;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(hullWid, hullH, hullLen * 0.72), hullMat);
  hull.position.y = hullH * 0.32;
  hull.castShadow = true;
  boat.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(hullWid * 0.64, hullLen * 0.44, 4), hullMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.rotation.y = Math.PI * 0.25;
  bow.scale.set(1.0, 1.0, hullH / (hullWid * 0.9));
  bow.position.set(0, hullH * 0.36, hullLen * 0.52);
  boat.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.88, 0.08, hullLen * 0.68), deckMat);
  deck.position.y = hullH * 0.62;
  boat.add(deck);

  let lanternMat = null;
  if (isTrawler) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.78, 0.88, 1.12), cabinMat);
    cabin.position.set(0, hullH * 0.65 + 0.44, 0.28);
    cabin.castShadow = true;
    boat.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.86, 0.11, 1.24), trimMat);
    roof.position.set(0, hullH * 0.65 + 0.90, 0.28);
    boat.add(roof);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6), deckMat);
    mast.position.set(0, hullH * 0.65 + 1.15, -0.55);
    boat.add(mast);

    lanternMat = new THREE.MeshBasicMaterial({ color: '#ffd984', transparent: true, opacity: 0.0 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanternMat);
    lamp.position.set(0, hullH * 0.65 + 2.25, -0.55);
    boat.add(lamp);

    const win = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.82, 0.28, 0.74), lanternMat);
    win.position.set(0, hullH * 0.65 + 0.58, 0.34);
    boat.add(win);
  }

  boat.scale.setScalar(scale);
  return { root: boat, lanternMat };
}

/**
 * Builds Traditional Greenlandic Wooden Dog Sleds (Qamutiik) & Sled-Dog Teams (Qimmit)
 */
function buildSledDogTeams(parentGroup, anchors, rand) {
  const sledMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#8a6d4b', roughness: 0.90, metalness: 0.0, flatShading: true })
  );
  const dogFurMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.92, metalness: 0.0, flatShading: true })
  );
  const dogDarkMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#4d4642', roughness: 0.92, metalness: 0.0, flatShading: true })
  );

  const spots = [
    { x: anchors.sledDogPlace.x, z: anchors.sledDogPlace.z, yaw: 0.45 },
    { x: anchors.sledDogPlace.x - 5.5, z: anchors.sledDogPlace.z + 4.2, yaw: -0.25 },
    { x: -21.0, z: 148.0, yaw: 0.18 },
    { x: -85.0, z: -236.0, yaw: 0.65 }, // Near Santa's Castle
  ];

  for (const sp of spots) {
    const gy = getGroundHeight(sp.x, sp.z);
    if (gy < SEA_WATER_Y + 0.3) continue;

    const unit = new THREE.Group();
    unit.position.set(sp.x, gy + 0.05, sp.z);
    unit.rotation.y = sp.yaw;

    // Wooden Qamutiik sled runners & crossbars + upstanders (napariaq)
    for (const sx of [-0.36, 0.36]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.85), sledMat);
      runner.position.set(sx, 0.08, 0);
      unit.add(runner);

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), sledMat);
      post.position.set(sx, 0.42, -0.78);
      post.rotation.x = -0.18;
      unit.add(post);
    }
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 1.55), sledMat);
    bed.position.set(0, 0.16, 0.05);
    unit.add(bed);

    // Fan-hitched Greenlandic sled dogs (Qimmit) resting/alert near the sled
    for (let d = 0; d < 4; d++) {
      const dog = new THREE.Group();
      const mat = d % 2 === 0 ? dogFurMat : dogDarkMat;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.48), mat);
      body.position.y = 0.24;
      dog.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.20, 0.22), mat);
      head.position.set(0, 0.36, 0.24);
      dog.add(head);

      const fanAngle = (d - 1.5) * 0.38;
      const dist = 1.65 + (d % 2) * 0.45;
      dog.position.set(Math.sin(fanAngle) * dist, 0, 0.85 + Math.cos(fanAngle) * dist);
      dog.rotation.y = fanAngle + (rand() - 0.5) * 0.3;
      unit.add(dog);
    }

    parentGroup.add(unit);
  }
}

/**
 * Builds Uummannaq Fjord Sculpted Icebergs, Active & Moored Arctic Boats, Sled-Dog Teams,
 * Warm Town Lanterns, and the Free-Roaming Pikachu + 10 Usagi Mascot Fleet!
 */
export function buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20267069);
  const group = new THREE.Group();
  group.name = 'UummannaqIcebergsBoatsAndMascots';
  const bnds = gisData.meta?.bounds || { minX: -550, maxX: 550, minZ: -533.33, maxZ: 533.33 };

  // =========================================================================
  // 1. MONUMENTAL SCULPTED UUMMANNAQ FJORD ICEBERGS & FLOATING ICE FLOES!
  // =========================================================================
  const iceWhiteMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#f4fbff',
      roughness: 0.72,
      metalness: 0.02,
      flatShading: true,
    })
  );
  const iceSculptMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.03,
      flatShading: true,
    })
  );
  const iceSubMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: '#56c6db',
      roughness: 0.42,
      metalness: 0.04,
      transparent: true,
      opacity: 0.74,
      flatShading: true,
    })
  );

  // Curated realistic Greenlandic fjord icebergs (tabular, blocky, wedge, saddle — ZERO sharp cones!)
  const icebergSpecs = [
    // Hero South Fjord Icebergs right off Uummannaq Harbor & Church headland
    { x: -34.0, z: 276.0, type: 'blocky', scale: 1.38, yaw: 0.42 },
    { x: 18.0, z: 284.0, type: 'tabular', scale: 1.48, yaw: -0.28 },
    { x: 76.0, z: 268.0, type: 'wedge', scale: 1.32, yaw: 0.85 },
    { x: -80.0, z: 262.0, type: 'saddle', scale: 1.24, yaw: 1.15 },
    { x: -8.0, z: 332.0, type: 'tabular', scale: 1.62, yaw: -0.62 },
    { x: 64.0, z: 336.0, type: 'blocky', scale: 1.38, yaw: 0.34 },
    { x: -70.0, z: 344.0, type: 'wedge', scale: 1.45, yaw: 1.92 },
    // East Fjord Iceberg Highway (drifting from Qarajaq Glacier!)
    { x: 120.0, z: 215.0, type: 'tabular', scale: 1.52, yaw: -0.45 },
    { x: 134.0, z: 145.0, type: 'saddle', scale: 1.36, yaw: 0.72 },
    { x: 126.0, z: 65.0, type: 'wedge', scale: 1.40, yaw: 1.35 },
    { x: 148.0, z: -25.0, type: 'blocky', scale: 1.58, yaw: -1.10 },
    { x: 186.0, z: 185.0, type: 'tabular', scale: 1.72, yaw: 0.25 },
    { x: 196.0, z: 85.0, type: 'wedge', scale: 1.54, yaw: 0.88 },
    // West Fjord & Spraglebugten Bay (off Santa's Castle & Heart Mountain!)
    { x: -162.0, z: 205.0, type: 'wedge', scale: 1.34, yaw: 0.54 },
    { x: -214.0, z: 105.0, type: 'tabular', scale: 1.38, yaw: -0.78 },
    { x: -206.0, z: -185.0, type: 'saddle', scale: 1.44, yaw: 0.35 },
    { x: -218.0, z: -265.0, type: 'blocky', scale: 1.52, yaw: -0.42 },
    { x: -208.0, z: -30.0, type: 'tabular', scale: 1.46, yaw: 1.20 },
  ];

  const icebergs = [];
  for (const spec of icebergSpecs) {
    if (!isSeaPoint(spec.x, spec.z)) continue;
    // Keep giant icebergs clear of the rocky granite shoreline (10u safety buffer)
    if (!isSeaPoint(spec.x + 10, spec.z) || !isSeaPoint(spec.x - 10, spec.z) || !isSeaPoint(spec.x, spec.z + 10) || !isSeaPoint(spec.x, spec.z - 10)) continue;
    const berg = createFjordIceberg({
      type: spec.type,
      scale: spec.scale,
      iceSculptMat,
      iceSubMat,
      rand,
    });
    berg.position.set(spec.x, SEA_WATER_Y, spec.z);
    berg.rotation.y = spec.yaw;
    group.add(berg);
    icebergs.push({
      root: berg,
      baseX: spec.x,
      baseZ: spec.z,
      baseYaw: spec.yaw,
      phase: rand() * Math.PI * 2,
    });
  }

  // Smaller floating brash-ice floes & growlers scattered in the fjord
  const floeGeo = new THREE.CylinderGeometry(1.4, 1.7, 0.32, 6);
  const floeSpots = [];
  for (let tries = 0; tries < 500 && floeSpots.length < 48; tries++) {
    const fx = -240 + rand() * 480;
    const fz = -260 + rand() * 640;
    if (!isSeaPoint(fx, fz)) continue;
    if (icebergs.some((b) => Math.hypot(b.baseX - fx, b.baseZ - fz) < 12.0)) continue;
    floeSpots.push({ x: fx, z: fz, s: 0.65 + rand() * 1.35, yaw: rand() * Math.PI * 2 });
  }
  const floeInst = new THREE.InstancedMesh(floeGeo, iceWhiteMat, Math.max(1, floeSpots.length));
  const dummy = new THREE.Object3D();
  for (let i = 0; i < floeSpots.length; i++) {
    const f = floeSpots[i];
    dummy.position.set(f.x, SEA_WATER_Y + 0.04, f.z);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.set(f.s * 1.15, 1.0, f.s * 0.88);
    dummy.updateMatrix();
    floeInst.setMatrixAt(i, dummy.matrix);
  }
  floeInst.instanceMatrix.needsUpdate = true;
  group.add(floeInst);

  // =========================================================================
  // 2. CRUISING GREENLANDIC HALIBUT TRAWLERS & HARBOR BOATS
  // =========================================================================
  const trawlerLoops = [
    {
      pts: [[72, 275], [118, 262], [136, 224], [128, 178], [108, 228]],
      speed: 0.018, hull: '#c23b32', scale: 1.12,
    },
    {
      pts: [[-64, 286], [-18, 294], [24, 288], [8, 274], [-42, 276]],
      speed: 0.020, hull: '#2b547e', scale: 1.02,
    },
    {
      pts: [[-198, 185], [-215, 138], [-208, 82], [-188, 112], [-185, 158]],
      speed: 0.016, hull: '#386b68', scale: 1.05,
    },
  ];

  const wakeMat = new THREE.MeshBasicMaterial({
    color: '#e8f6fc',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const wakeGeo = new THREE.ConeGeometry(0.9, 5.2, 4);
  wakeGeo.rotateX(-Math.PI * 0.5);
  wakeGeo.scale(1, 0.05, 1);

  const activeBoats = [];
  for (const spec of trawlerLoops) {
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.06, z)),
      true,
      'centripetal'
    );
    const { root, lanternMat } = createArcticBoat({
      hullColor: spec.hull,
      cabinColor: '#f5efe6',
      scale: spec.scale,
      isTrawler: true,
    });
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.04, -3.6);
    root.add(wake);
    group.add(root);
    activeBoats.push({ root, lanternMat, curve, speed: spec.speed, phase: rand() });
  }

  // Moored boats at Royal Greenland Harbor & Southern Fjord Bay (only on genuine sea pixels)
  const mooredSpecs = [
    { x: 52.0, z: 266.0, yaw: -0.20, hull: '#c23b32', isTrawler: true },
    { x: 32.0, z: 270.0, yaw: 0.15, hull: '#2b547e', isTrawler: true },
    { x: 14.0, z: 272.0, yaw: 0.35, hull: '#dfa83e', isTrawler: false },
    { x: -12.0, z: 270.0, yaw: -0.45, hull: '#3c78a8', isTrawler: false },
    { x: -34.0, z: 266.0, yaw: 0.28, hull: '#c23b32', isTrawler: false },
  ];
  const mooredBoats = [];
  for (const m of mooredSpecs) {
    if (!isSeaPoint(m.x, m.z)) continue;
    const { root, lanternMat } = createArcticBoat({
      hullColor: m.hull,
      cabinColor: '#f5efe6',
      scale: m.isTrawler ? 0.95 : 0.90,
      isTrawler: m.isTrawler,
    });
    root.position.set(m.x, SEA_WATER_Y + 0.05, m.z);
    root.rotation.y = m.yaw;
    group.add(root);
    mooredBoats.push({ root, lanternMat, baseYaw: m.yaw, phase: rand() * Math.PI * 2 });
  }

  // =========================================================================
  // 3. GREENLANDIC SLED-DOG TEAMS & WOODEN QAMUTIIK SLEDS
  // =========================================================================
  buildSledDogTeams(group, anchors, rand);

  // =========================================================================
  // 4. WARM ARCTIC STREET & HARBOR LANTERNS
  // =========================================================================
  const lampSpots = [];
  const pushLamp = (x, z) => {
    if (lampSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 7.2)) return;
    const gy = getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.25) return;
    lampSpots.push({ x, y: gy, z });
  };

  for (const r of gisData.roads || []) {
    const ring = r.outer;
    if (!ring || ring.length < 3) continue;
    const step = Math.max(2, Math.floor(ring.length / 4));
    for (let i = 0; i < ring.length && lampSpots.length < 86; i += step) {
      const [rx, rz] = ring[i];
      if (rx < -120 || rx > 85 || rz < 20 || rz > 246) continue;
      pushLamp(rx, rz);
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 1.95, 5);
  poleGeo.translate(0, 0.97, 0);
  const poleMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#3b424a', roughness: 0.78, metalness: 0.35 })
  );
  const bulbGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffda88' });
  const poolGeo = new THREE.PlaneGeometry(7.2, 7.2);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: createWarmGlowPoolTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, lampSpots.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampSpots.length));
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampSpots.length));

  for (let i = 0; i < lampSpots.length; i++) {
    const p = lampSpots[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 1.98, p.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 0.16, p.z);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, bulbInst, poolInst);

  // =========================================================================
  // 5. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES FLEET!
  // =========================================================================
  const walkableNodes = [];
  for (const list of [gisData.sidewalks || [], gisData.roads || []]) {
    for (const poly of list) {
      const ring = poly.outer;
      if (!ring || ring.length < 3) continue;
      for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 3))) {
        const [x, z] = ring[i];
        if (x < -95 || x > 75 || z < 55 || z > 242) continue;
        const gy = getGroundHeight(x, z);
        if (gy < SEA_WATER_Y + 0.35 || gy > 18.0) continue;
        const f = spatialMask.getFlags(x, z);
        if ((f & (1 | 8)) === 0) walkableNodes.push([x, z]);
      }
    }
  }

  // Start Hero Pikachu right on the scenic harbor road near Uummannaq Church & Museum!
  let heroStart = [-4.5, 216.0];
  if (walkableNodes.length > 0) {
    let bestD = Infinity;
    for (const pt of walkableNodes) {
      const d = Math.hypot(pt[0] - (-4.5), pt[1] - 216.0);
      if (d < bestD) { bestD = d; heroStart = pt; }
    }
  }

  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight,
    heroStart,
    usagiCount: 10,
    roamBounds: { minX: -95, maxX: 75, minZ: 55, maxZ: 242 },
    heroScale: 2.35,
    usagiScaleRange: [1.60, 1.95],
    seed: 20267069,
    yOffset: 0.08,
    includeHero: true,
  });

  scene.add(group);

  const bulbDayCol = new THREE.Color('#c8d4de');
  const bulbNightCol = new THREE.Color('#ffda82');
  const boatPos = new THREE.Vector3();
  const boatAhead = new THREE.Vector3();

  return {
    group,
    walkerPosition: mascotFleet.walkerPosition,
    lampCount: lampSpots.length,
    boatCount: activeBoats.length + mooredBoats.length,
    icebergCount: icebergs.length + floeSpots.length,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      // Gentle Arctic swell bobbing & slow glacial rotation on fjord icebergs
      for (const b of icebergs) {
        b.root.position.y = SEA_WATER_Y + Math.sin(elapsed * 0.85 + b.phase) * 0.08;
        b.root.rotation.z = Math.sin(elapsed * 0.62 + b.phase) * 0.018;
        b.root.rotation.y = b.baseYaw + Math.sin(elapsed * 0.22 + b.phase) * 0.04;
      }

      // Active trawlers along fjord loops
      for (const b of activeBoats) {
        const u = (b.phase + elapsed * b.speed) % 1;
        b.curve.getPointAt(u, boatPos);
        b.curve.getPointAt((u + 0.008) % 1, boatAhead);
        b.root.position.set(
          boatPos.x,
          SEA_WATER_Y + 0.06 + Math.sin(elapsed * 2.1 + b.phase * 10) * 0.06,
          boatPos.z
        );
        b.root.rotation.y = Math.atan2(boatAhead.x - boatPos.x, boatAhead.z - boatPos.z);
        b.root.rotation.z = Math.sin(elapsed * 1.7 + b.phase * 8) * 0.04;
        if (b.lanternMat) b.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.25, 0.72) * 0.95;
      }

      for (const m of mooredBoats) {
        m.root.position.y = SEA_WATER_Y + 0.05 + Math.sin(elapsed * 1.8 + m.phase) * 0.05;
        m.root.rotation.z = Math.sin(elapsed * 1.4 + m.phase) * 0.045;
        m.root.rotation.y = m.baseYaw + Math.sin(elapsed * 0.6 + m.phase) * 0.05;
        if (m.lanternMat) m.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.30, 0.75) * 0.85;
      }

      bulbMat.color.copy(bulbDayCol).lerp(bulbNightCol, THREE.MathUtils.clamp(night * 1.3, 0, 1));
      poolMat.opacity = THREE.MathUtils.smoothstep(night, 0.22, 0.75) * 0.82;
      wakeMat.opacity = 0.28 * (1 - night * 0.55);

      mascotFleet.update(dt, elapsed, night);
    },
  };
}
