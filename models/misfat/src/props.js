import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight } from './terrain.js';
import { applySnowCoating, applyBoundaryFade } from './snow.js';
import { createRandomMascotFleet } from './mascot.js';

function createWarmGlowPoolTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 214, 146, 0.56)');
  grad.addColorStop(0.22, 'rgba(255, 178, 96, 0.36)');
  grad.addColorStop(0.48, 'rgba(248, 134, 58, 0.16)');
  grad.addColorStop(0.76, 'rgba(232, 98, 38, 0.05)');
  grad.addColorStop(1.0, 'rgba(225, 84, 28, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildPropsBoatsAndWalker(scene, gisData, spatialMask) {
  const group = new THREE.Group();
  group.name = 'MisfatPropsAndMascots';

  // 1. Traditional Arabian Brass & Stone Alley Lanterns (فوانيس المسفاة)
  const lanternPostMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: 0x4a3424,
      roughness: 0.86,
      metalness: 0.1,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.25, threshold: 0.62 }
  );
  const lanternGlowMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({
      color: 0xffcf70,
      emissive: new THREE.Color(0xff9e32),
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.0,
    })
  );
  const poolMat = new THREE.MeshBasicMaterial({
    map: createWarmGlowPoolTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const lanternSpots = [
    [18.5, -39.5], // Bab Al-Misfah Entrance Gate
    [26.0, -40.5],
    [34.5, -40.8],
    [42.5, -40.2],
    [42.8, -46.6], // Hissen Al-Misfah / Rogan Castle
    [49.5, -38.5],
    [52.0, -37.0], // Falaj Al-Misfah stone basin
    [22.0, -33.5],
    [31.5, -34.0],
    [41.5, -34.2], // Rogan Cafe alley
    [50.0, -32.5],
    [36.5, -26.8],
    [50.8, -25.7], // Pension Misfah Old House
    [38.0, -10.5],
    [31.0, -6.5],  // Oasis cistern
    [24.0, 5.0],
    [20.5, 20.0],
    [27.2, 43.6],  // Southern Viewpoint Pavilion
    [-18.8, -17.3], // Albustan House
    [-34.0, -4.0], // Approach road
  ];

  const postGeos = [];
  const glowGeos = [];
  const poolGeo = new THREE.PlaneGeometry(6.8, 6.8);
  poolGeo.rotateX(-Math.PI * 0.5);
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lanternSpots.length);
  const dummy = new THREE.Object3D();

  lanternSpots.forEach(([lx, lz], idx) => {
    const ly = getGroundHeight(lx, lz);
    const post = new THREE.CylinderGeometry(0.08, 0.11, 1.55, 6);
    post.translate(lx, ly + 0.75, lz);
    postGeos.push(post);

    const cap = new THREE.ConeGeometry(0.24, 0.22, 6);
    cap.translate(lx, ly + 1.82, lz);
    postGeos.push(cap);

    const lamp = new THREE.OctahedronGeometry(0.22, 0);
    lamp.scale(0.85, 1.25, 0.85);
    lamp.translate(lx, ly + 1.58, lz);
    glowGeos.push(lamp);

    dummy.position.set(lx, ly + 0.16, lz);
    dummy.updateMatrix();
    poolInst.setMatrixAt(idx, dummy.matrix);
  });
  poolInst.instanceMatrix.needsUpdate = true;

  const postMesh = new THREE.Mesh(
    BufferGeometryUtils.mergeGeometries(postGeos, false),
    lanternPostMat
  );
  postMesh.castShadow = true;
  group.add(postMesh);

  const glowMesh = new THREE.Mesh(
    BufferGeometryUtils.mergeGeometries(glowGeos, false),
    lanternGlowMat
  );
  group.add(glowMesh, poolInst);

  // 2. Pikachu + 10 Usagi roaming strictly along the real rendered Old Misfah alleys,
  //    approach road, and W9c Date-Palm Oasis Garden Loop!
  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight,
    heroStart: [34.5, -40.8],
    usagiCount: 10,
    roamBounds: { minX: -48, maxX: 56, minZ: -50, maxZ: 46 },
    heroScale: 2.25,
    usagiScaleRange: [1.55, 1.88],
    seed: 20262314,
    yOffset: 0.14,
    includeHero: true,
  });

  scene.add(group);

  return {
    group,
    walkerPosition: mascotFleet.walkerPosition,
    lampCount: lanternSpots.length,
    boatCount: 0,
    update(dt, elapsed, state) {
      const night = state.nightFactor;
      lanternGlowMat.emissiveIntensity = 0.25 + night * 2.4;
      poolMat.opacity = THREE.MathUtils.smoothstep(night, 0.22, 0.75) * 0.84;
      mascotFleet.update(dt, elapsed, night);
    },
  };
}
