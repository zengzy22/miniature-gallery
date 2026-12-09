import { revealJourney } from '../../../shared/journey.js';
import { mountSceneUI, bindSceneUI } from '../../../shared/scene-ui.js';
import { resizeScene } from '../../../shared/scene-viewport.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { STYLE_META, createAtmosphereController, formatClock } from './seasons.js';
import { SNOW_UNIFORMS, BOUNDARY_UNIFORMS } from './snow.js';
import { buildGisTerrainAndWater, buildSpatialMask } from './gis_terrain.js';
import { buildGisBuildings } from './gis_buildings.js';
import { buildHeroMonument } from './monument.js';
import { buildVegetation } from './vegetation.js';
import { buildPropsAndWalkers } from './props.js';
import { buildDriftingClouds } from './clouds.js';
import { createLandmarkLabels } from './labels.js';
import { createTiltShiftShader } from './tiltshift.js';

// ============================================================================
// 1. RENDERER, SCENE, TELEPHOTO MINIATURE CAMERA
// ============================================================================
const sceneConfig = mountSceneUI();
const container = document.getElementById('canvas-wrap');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#99d684');
// No scene.fog — keep distant miniature architecture crisp and rely on true optical tilt-shift bokeh!
scene.fog = null;

// True Isometric Orthographic Camera (exact 35.264° elevation, parallel architectural projection!)
const ISO_FRUSTUM_HALF_H = 54;
const ISO_DIST = 920;
const ISO_POLAR = Math.acos(1 / Math.sqrt(3)); // exact 54.7356° polar = 35.2644° isometric elevation
const ISO_OFFSET = new THREE.Vector3(1, 1, 1).normalize().multiplyScalar(ISO_DIST);

const camera = new THREE.OrthographicCamera(
  -ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  -ISO_FRUSTUM_HALF_H,
  -800,
  3000
);
const defaultTarget = new THREE.Vector3(10, 6.0, -8);
camera.position.copy(defaultTarget).add(ISO_OFFSET);
camera.zoom = 1.05;
camera.updateProjectionMatrix();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(defaultTarget);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minZoom = 0.22;
controls.maxZoom = 4.6;
// Default starts at true isometric 35.264° pitch, while allowing full user control of tilt & 360° orbit!
controls.minPolarAngle = 0.14;
controls.maxPolarAngle = Math.PI * 0.46;
controls.screenSpacePanning = false;
controls.update();

// ============================================================================
// 2. CRISP MINIATURE LIGHTING RIG (4096px Deep Architectural Shadows!)
// ============================================================================
const sunLight = new THREE.DirectionalLight('#fff5e0', 3.05);
sunLight.position.set(110, 145, 78);
sunLight.target.position.set(55, 0, -15);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 680;
const shadowBound = 320;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.camera.far = 920;
sunLight.shadow.bias = -0.00045;
sunLight.shadow.normalBias = 0.06;
sunLight.shadow.radius = 1.65;
scene.add(sunLight);
scene.add(sunLight.target);

const hemiLight = new THREE.HemisphereLight('#b6d6f5', '#4f6642', 0.74);
scene.add(hemiLight);

const ambientLight = new THREE.AmbientLight('#b8d2ec', 0.19);
scene.add(ambientLight);

// ============================================================================
// 3. POST-PROCESSING: SILKY 2-PASS TILT-SHIFT MINIATURE DOF
// ============================================================================
const composer = new EffectComposer(renderer);

const renderPass = new RenderPass(scene, camera);
const outputPass = new OutputPass();
const tiltShiftH = new ShaderPass(createTiltShiftShader(false));
const tiltShiftV = new ShaderPass(createTiltShiftShader(true));


composer.addPass(renderPass);
composer.addPass(outputPass);
composer.addPass(tiltShiftH);
composer.addPass(tiltShiftV);
resizeScene(container, camera, renderer, composer, ISO_FRUSTUM_HALF_H, [tiltShiftH, tiltShiftV]);

// ============================================================================
// 4. ASYNC BOOTSTRAP WITH OFFICIAL 1:1 2023 WASHINGTON D.C. GIS DATA
// ============================================================================
const atmosphere = createAtmosphereController('painterly', 'spring', 10.0);

async function initWorld() {
  const res = await fetch(`${import.meta.env.BASE_URL}dc_gis.json`);
  const gisData = await res.json();

  const mapBounds = gisData.meta?.bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  BOUNDARY_UNIFORMS.uMapBounds.value.set(mapBounds.minX, mapBounds.maxX, mapBounds.minZ, mapBounds.maxZ);

  const spatialMask = buildSpatialMask(gisData);
  const terrainWater = buildGisTerrainAndWater(scene, gisData);
  const cityBuildings = buildGisBuildings(scene, gisData, spatialMask);
  const monument = buildHeroMonument(scene);
  const vegetation = buildVegetation(scene, gisData, spatialMask);
  const props = buildPropsAndWalkers(scene, gisData, spatialMask);
  const clouds = buildDriftingClouds(scene, mapBounds);
  const landmarkLayerEl = document.getElementById('landmark-layer');
  const landmarkLabels = createLandmarkLabels(landmarkLayerEl, spatialMask, mapBounds);

  function applyAtmosphereState(state) {
    scene.background.copy(state.skyBg);
    BOUNDARY_UNIFORMS.uEdgeColor.value.copy(state.skyBg);

    sunLight.color.copy(state.sunColor);
    sunLight.intensity = state.sunIntensity;
    sunLight.position.copy(state.sunPos).multiplyScalar(1.35).add(sunLight.target.position);

    hemiLight.color.copy(state.hemiSky);
    hemiLight.groundColor.copy(state.hemiGround);
    hemiLight.intensity = state.hemiIntensity;

    ambientLight.color.copy(state.ambientColor);
    ambientLight.intensity = state.ambientIntensity;

    renderer.toneMappingExposure = state.exposure;

    SNOW_UNIFORMS.uSnowAmount.value = state.weights[3];
    SNOW_UNIFORMS.uSnowColor.value.copy(state.snowTint);

    terrainWater.updateSeason(state);
    vegetation.updateSeason(state);
  }

  applyAtmosphereState(atmosphere.state);

  // ==========================================================================
  // CAMERA PRESETS (All strictly consistent True Isometric Orthographic views!)
  // ==========================================================================
  const makeIsoPreset = (tx, ty, tz, zoom) => {
    const target = new THREE.Vector3(tx, ty, tz);
    return {
      target,
      pos: target.clone().add(ISO_OFFSET),
      zoom,
    };
  };

  const CAMERA_PRESETS = {
    overview: makeIsoPreset(10, 6.0, -8, 1.05),
    // Sweeping 1:1 isometric Washington D.C. urban grid framed softly inside the atmospheric edge dissolve!
    city: makeIsoPreset(80, 2.0, -10, 0.28),
    // Crisp isometric close-up of Federal Triangle, Old Post Office Tower & Natural History Dome!
    federal: makeIsoPreset(96, 4.0, -64, 1.85),
    // Scenic isometric view across Lincoln Memorial, Reflecting Pool & WWII Memorial!
    pool: makeIsoPreset(-126, 3.0, 2, 1.25),
  };

  let activeCamMode = 'overview';
  let camTransition = null;
  const prevWalkerPos = new THREE.Vector3();
  let hasPrevWalker = false;

  function setCameraMode(mode, instant = false) {
    activeCamMode = mode;
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.cam === mode));
    });

    if (mode === 'walker') {
      hasPrevWalker = false;
      const wp = props.walkerPosition.clone();
      const endTarget = wp.clone().add(new THREE.Vector3(0, 2.6, 0));
      const endPos = endTarget.clone().add(ISO_OFFSET);
      const endZoom = 2.25;
      if (instant) {
        camera.position.copy(endPos);
        controls.target.copy(endTarget);
        camera.zoom = endZoom;
        camera.updateProjectionMatrix();
        camTransition = null;
        return;
      }
      camTransition = {
        startPos: camera.position.clone(),
        startTarget: controls.target.clone(),
        startZoom: camera.zoom,
        endPos,
        endTarget,
        endZoom,
        t: 0,
      };
    } else if (CAMERA_PRESETS[mode]) {
      const preset = CAMERA_PRESETS[mode];
      if (instant) {
        camera.position.copy(preset.pos);
        controls.target.copy(preset.target);
        camera.zoom = preset.zoom;
        camera.updateProjectionMatrix();
        camTransition = null;
        return;
      }
      camTransition = {
        startPos: camera.position.clone(),
        startTarget: controls.target.clone(),
        startZoom: camera.zoom,
        endPos: preset.pos.clone(),
        endTarget: preset.target.clone(),
        endZoom: preset.zoom,
        t: 0,
      };
    }
  }

  controls.addEventListener('start', () => {
    camTransition = null;
  });

  // ==========================================================================
  const ui = bindSceneUI(sceneConfig, {
    atmosphere, styleMeta: STYLE_META, formatClock, setCameraMode, applyAtmosphereState,
    landmarkLabels, tiltPasses: [tiltShiftH, tiltShiftV],
  });
  const { selectStyle, selectSeason, syncTimeDisplay } = ui;

  const timer = new THREE.Timer();
  timer.connect(document);
  const walkerDelta = new THREE.Vector3();

  function animate() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const elapsed = timer.getElapsed();

    if (ui.autoCycleTime) {
      atmosphere.setHour(atmosphere.hour + dt * 1.1, true);
      applyAtmosphereState(atmosphere.state);
      syncTimeDisplay();
    } else if (atmosphere.update(dt)) {
      applyAtmosphereState(atmosphere.state);
      syncTimeDisplay();
    }

    monument.update(elapsed, atmosphere.state);
    cityBuildings.update(dt, atmosphere.state);
    terrainWater.updateWater(elapsed, atmosphere.state);
    vegetation.updateParticles(dt, elapsed, atmosphere.state.weights[3], controls.target);
    props.update(dt, elapsed, camera, atmosphere.state);
    clouds.update(dt, elapsed, atmosphere.state);

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt * 1.5);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      if (activeCamMode === 'walker') {
        camTransition.endTarget.copy(props.walkerPosition).add(new THREE.Vector3(0, 2.6, 0));
        camTransition.endPos.copy(camTransition.endTarget).add(ISO_OFFSET);
      }
      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
      camera.zoom = THREE.MathUtils.lerp(camTransition.startZoom, camTransition.endZoom, ease);
      camera.updateProjectionMatrix();
      if (camTransition.t >= 1) {
        camTransition = null;
        prevWalkerPos.copy(props.walkerPosition);
        hasPrevWalker = true;
      }
    } else if (activeCamMode === 'walker') {
      if (hasPrevWalker) {
        walkerDelta.subVectors(props.walkerPosition, prevWalkerPos);
        camera.position.add(walkerDelta);
        controls.target.add(walkerDelta);
      }
      prevWalkerPos.copy(props.walkerPosition);
      hasPrevWalker = true;
    }

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, mapBounds.minX + 125, mapBounds.maxX - 125);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, mapBounds.minZ + 115, mapBounds.maxZ - 115);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.5, 22);

    // Dynamically follow camera focus with texel-snapped shadow frustum so shadows stay crisp across all 8km x 4.7km!
    const snapX = Math.round(controls.target.x / 6) * 6;
    const snapZ = Math.round(controls.target.z / 6) * 6;
    if (sunLight.target.position.x !== snapX || sunLight.target.position.z !== snapZ) {
      sunLight.target.position.set(snapX, 0, snapZ);
      sunLight.position.copy(atmosphere.state.sunPos).multiplyScalar(1.35).add(sunLight.target.position);
    }

    controls.update();
    landmarkLabels.update(camera, atmosphere.state);
    composer.render();
  }

  renderer.setAnimationLoop(animate);
  requestAnimationFrame(() => requestAnimationFrame(revealJourney));

  window.__WASHINGTON_DIORAMA__ = {
    selectStyle,
    selectSeason,
    setCameraMode,
    stats: {
      ...cityBuildings.stats,
      trees: vegetation.treeCount,
      streetTrees: vegetation.streetTreeCount,
      lamps: props.lampCount,
      roads: gisData.roads.length,
      sidewalks: gisData.sidewalks.length,
      waters: gisData.waters.length,
    },
  };
}

initWorld().catch((err) => console.error('Failed to initialize 1:1 Washington D.C. scene:', err));
