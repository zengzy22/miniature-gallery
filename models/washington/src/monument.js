import * as THREE from 'three';
import { HILL_TOP_Y } from './gis_terrain.js';
import { applySnowCoating } from './snow.js';

function createMiniFlagTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 40;
  const ctx = canvas.getContext('2d');

  const stripeCount = 7;
  const stripeH = canvas.height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d64e4b' : '#f4f0e6';
    ctx.fillRect(0, i * stripeH, canvas.width, stripeH + 0.5);
  }
  ctx.fillStyle = '#31548a';
  ctx.fillRect(0, 0, 26, stripeH * 4);
  ctx.fillStyle = '#f4f0e6';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillRect(3.5 + c * 6, 3.5 + r * 6.5, 2.2, 2.2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Hero 1:1 Scale Washington Monument (169.3m -> 28.2 units at 1:6 scale!) + 50 Animated American Flags
 * - Authentic two-tone Maryland marble shaft with historical 1854-1879 masonry seam
 * - Pyramidion apex + aluminum cap + 8 glowing observation windows + aviation beacons
 * - Winter snow coating on steps, ledges & sloped pyramidion faces
 */
export function buildHeroMonument(scene) {
  const group = new THREE.Group();
  group.name = 'HeroWashingtonMonument';

  const marbleLowerMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#efe8d6'),
      roughness: 0.84,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.9, threshold: 0.42 }
  );

  const marbleUpperMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ded6c3'),
      roughness: 0.86,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.9, threshold: 0.42 }
  );

  const marbleCapMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f3eee1'),
      roughness: 0.82,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.25 }
  );

  const seamMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c7bea8'),
    roughness: 0.9,
    flatShading: true,
  });

  const apexMetalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d8e0e6'),
    roughness: 0.28,
    metalness: 0.82,
    flatShading: true,
  });

  const plinthStoneMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e0d9c8'),
      roughness: 0.88,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.45 }
  );

  const darkPortalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b3c3f'),
    roughness: 0.78,
    flatShading: true,
  });

  const obsWindowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d343d'),
    emissive: new THREE.Color('#ffbe66'),
    emissiveIntensity: 0.08,
    roughness: 0.4,
  });

  const beaconMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cc4444'),
    emissive: new THREE.Color('#ff3b30'),
    emissiveIntensity: 0.1,
    roughness: 0.3,
  });

  const monument = new THREE.Group();
  monument.position.set(0, HILL_TOP_Y + 0.12, 0);

  // Two-step granite plinth
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 4.4), plinthStoneMat);
  step1.position.y = 0.16;
  step1.castShadow = true;
  step1.receiveShadow = true;
  monument.add(step1);

  const step2 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, 3.6), plinthStoneMat);
  step2.position.y = 0.47;
  step2.castShadow = true;
  step2.receiveShadow = true;
  monument.add(step2);

  // Exact 1:6 scale obelisk proportions (169.3m -> 28.2 units tall, 16.8m -> 2.85 base width!)
  const lowerH = 8.4;
  const upperH = 16.2;
  const pyrH = 3.2;
  const rBase = 2.88 / Math.SQRT2;
  const rMid = 2.52 / Math.SQRT2;
  const rTop = 1.84 / Math.SQRT2;

  const lowerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(rMid, rBase, lowerH, 4, 1),
    marbleLowerMat
  );
  lowerShaft.rotation.y = Math.PI / 4;
  lowerShaft.position.y = 0.62 + lowerH / 2;
  lowerShaft.castShadow = true;
  lowerShaft.receiveShadow = true;
  monument.add(lowerShaft);

  const seamBand = new THREE.Mesh(
    new THREE.CylinderGeometry(rMid * 1.006, rMid * 1.008, 0.12, 4, 1),
    seamMat
  );
  seamBand.rotation.y = Math.PI / 4;
  seamBand.position.y = 0.62 + lowerH;
  monument.add(seamBand);

  const upperShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rMid, upperH, 4, 1),
    marbleUpperMat
  );
  upperShaft.rotation.y = Math.PI / 4;
  upperShaft.position.y = 0.62 + lowerH + upperH / 2;
  upperShaft.castShadow = true;
  upperShaft.receiveShadow = true;
  monument.add(upperShaft);

  const pyramidion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, rTop, pyrH, 4, 1),
    marbleCapMat
  );
  pyramidion.rotation.y = Math.PI / 4;
  pyramidion.position.y = 0.62 + lowerH + upperH + pyrH / 2;
  pyramidion.castShadow = true;
  pyramidion.receiveShadow = true;
  monument.add(pyramidion);

  const apex = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 4), apexMetalMat);
  apex.rotation.y = Math.PI / 4;
  apex.position.y = 0.62 + lowerH + upperH + pyrH + 0.14;
  monument.add(apex);

  // 8 Observation Deck Windows + 4 Aviation Beacons
  const winY = 0.62 + lowerH + upperH - 0.52;
  const winGeo = new THREE.BoxGeometry(0.28, 0.2, 0.08);
  for (let side = 0; side < 4; side++) {
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = (side * Math.PI) / 2;
    for (const dx of [-0.36, 0.36]) {
      const w = new THREE.Mesh(winGeo, obsWindowMat);
      w.position.set(dx, winY, 0.94);
      faceGroup.add(w);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), beaconMat);
    beacon.position.set(0, winY + 1.48, 0.7);
    faceGroup.add(beacon);
    monument.add(faceGroup);
  }

  // East Entrance Portal
  const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 1.15), plinthStoneMat);
  portalFrame.position.set(1.5, 1.25, 0);
  portalFrame.castShadow = true;
  monument.add(portalFrame);

  const portalDoor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.96, 0.68), darkPortalMat);
  portalDoor.position.set(1.52, 1.1, 0);
  monument.add(portalDoor);

  // Architectural dusk uplights
  const uplightLights = [];
  const uplightGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffcb7d'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ux = Math.cos(a) * 3.8;
    const uz = Math.sin(a) * 3.8;
    if (i % 2 === 0) {
      const pl = new THREE.PointLight('#ffbe70', 0, 28, 1.5);
      pl.position.set(ux * 1.15, 2.8, uz * 1.15);
      monument.add(pl);
      uplightLights.push(pl);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.7, 16), uplightGlowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(ux * 0.72, 0.12, uz * 0.72);
    monument.add(disc);
  }
  const upperGlowLight = new THREE.PointLight('#ffce88', 0, 30, 1.4);
  upperGlowLight.position.set(3.2, 16.0, 3.2);
  monument.add(upperGlowLight);
  uplightLights.push(upperGlowLight);

  group.add(monument);

  // =========================================================================
  // RING OF 50 AMERICAN FLAGS AROUND MONUMENT PLAZA
  // =========================================================================
  const FLAG_COUNT = 50;
  const FLAG_RING_R = 10.6;
  const POLE_H = 2.85;

  const poleGeo = new THREE.CylinderGeometry(0.04, 0.055, POLE_H, 5);
  const poleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e6e2d8'),
    roughness: 0.55,
    metalness: 0.25,
    flatShading: true,
  });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, FLAG_COUNT);
  poleInst.castShadow = true;

  const finialGeo = new THREE.OctahedronGeometry(0.09, 0);
  const finialMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e3b84c'),
    roughness: 0.4,
    metalness: 0.5,
  });
  const finialInst = new THREE.InstancedMesh(finialGeo, finialMat, FLAG_COUNT);

  const flagTex = createMiniFlagTexture();
  const flagGeo = new THREE.PlaneGeometry(0.95, 0.58, 4, 1);
  flagGeo.translate(0.475, 0, 0);

  const flagMat = new THREE.MeshStandardMaterial({
    map: flagTex,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const flagTimeUniform = { value: 0 };
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = flagTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float flutterMask = clamp(position.x / 0.95, 0.0, 1.0);
         float phase = float(gl_InstanceID) * 0.55 + uTime * 3.6;
         transformed.z += sin(phase - position.x * 6.5) * 0.12 * flutterMask;
         transformed.y += cos(phase * 0.7 - position.x * 4.0) * 0.04 * flutterMask;`
      );
  };
  flagMat.customProgramCacheKey = () => 'waving-mini-flags-v1';

  const flagInst = new THREE.InstancedMesh(flagGeo, flagMat, FLAG_COUNT);
  flagInst.castShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < FLAG_COUNT; i++) {
    const angle = (i / FLAG_COUNT) * Math.PI * 2;
    const fx = Math.cos(angle) * FLAG_RING_R;
    const fz = Math.sin(angle) * FLAG_RING_R;

    dummy.position.set(fx, HILL_TOP_Y + 0.1 + POLE_H / 2, fz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(fx, HILL_TOP_Y + 0.1 + POLE_H + 0.06, fz);
    dummy.updateMatrix();
    finialInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(fx, HILL_TOP_Y + 0.1 + POLE_H - 0.34, fz);
    dummy.rotation.set(0, -0.45 + Math.sin(i * 1.7) * 0.14, 0);
    dummy.updateMatrix();
    flagInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  finialInst.instanceMatrix.needsUpdate = true;
  flagInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, finialInst, flagInst);

  scene.add(group);

  const landmarkAnchor = new THREE.Vector3(0, HILL_TOP_Y + 23.0, 0);

  return {
    group,
    landmarkAnchor,
    update(elapsed, seasonState) {
      flagTimeUniform.value = elapsed;
      const night = seasonState.nightFactor;

      marbleLowerMat.color.copy(seasonState.marbleLower).lerp(new THREE.Color('#c8cdd8'), night * 0.44);
      marbleUpperMat.color.copy(seasonState.marbleUpper).lerp(new THREE.Color('#b4bac8'), night * 0.48);
      marbleCapMat.color.copy(seasonState.marbleCap).lerp(new THREE.Color('#cfd5e0'), night * 0.42);
      plinthStoneMat.color.copy(seasonState.curbColor).lerp(new THREE.Color('#9ea6b6'), night * 0.5);

      obsWindowMat.emissiveIntensity = 0.06 + night * 2.4;
      beaconMat.emissiveIntensity = 0.15 + night * (2.0 + Math.sin(elapsed * 3.0) * 0.85);

      uplightGlowMat.opacity = night * 0.48;
      for (let i = 0; i < uplightLights.length; i++) {
        uplightLights[i].intensity = night * (i === 2 ? 28 : 42);
      }
    },
  };
}
