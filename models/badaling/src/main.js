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
import { buildBadalingTerrain, buildSpatialMask, getGroundHeight } from './terrain.js';
import { buildGreatWallAndBuildings } from './great_wall.js';
import { buildVegetation } from './vegetation.js';
import { buildPropsAndGreatWallWalker } from './props.js';
import { buildDriftingClouds } from './clouds.js';
import { createLandmarkLabels } from './labels.js';
import { createTiltShiftShader } from './tiltshift.js';

// ============================================================================
// 1. RENDERER, SCENE, ISOMETRIC-DEFAULT FREE-TILT ORTHOGRAPHIC CAMERA
// ============================================================================
const sceneConfig = mountSceneUI();
const container = document.getElementById('canvas-wrap');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#93ce86');
scene.fog = null; // Zero milky fog — optical Tilt-Shift + world-space organic boundary dissolve!

const ISO_FRUSTUM_HALF_H = 58;
const ISO_DIST = 680;
const ISO_OFFSET = new THREE.Vector3(1, 1, 1).normalize().multiplyScalar(ISO_DIST);

const camera = new THREE.OrthographicCamera(
  -ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  -ISO_FRUSTUM_HALF_H,
  -600,
  2400
);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minZoom = 0.34;
controls.maxZoom = 4.6;
// Default starts at true mathematical isometric pitch (35.264°), while pitch & 360° orbit are fully controllable!
controls.minPolarAngle = 0.14;
controls.maxPolarAngle = Math.PI * 0.46;
controls.screenSpacePanning = false;

// ============================================================================
// 2. CRISP 4096px MOUNTAIN LIGHTING RIG
// ============================================================================
const sunLight = new THREE.DirectionalLight('#fff5e0', 2.8);
sunLight.position.set(160, 220, 110);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 960;
const shadowBound = 260;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.bias = -0.00045;
sunLight.shadow.normalBias = 0.07;
sunLight.shadow.radius = 1.65;
scene.add(sunLight);
scene.add(sunLight.target);

const hemiLight = new THREE.HemisphereLight('#c2dff9', '#627b52', 0.94);
scene.add(hemiLight);

const ambientLight = new THREE.AmbientLight('#c6ddf5', 0.26);
scene.add(ambientLight);

// ============================================================================
// 3. POST-PROCESSING: 2-PASS ELLIPTICAL OPTICAL TILT-SHIFT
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
// 4. ASYNC BOOTSTRAP WITH REAL 1:1 BADALING 3D DEM + OSM DATA
// ============================================================================
const atmosphere = createAtmosphereController('painterly', 'spring', 10.0);

async function initWorld() {
  const res = await fetch(`${import.meta.env.BASE_URL}badaling_gis.json`);
  const gisData = await res.json();

  const mapBounds = gisData.meta?.bounds || { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };
  BOUNDARY_UNIFORMS.uMapBounds.value.set(mapBounds.minX, mapBounds.maxX, mapBounds.minZ, mapBounds.maxZ);
  BOUNDARY_UNIFORMS.uEdgeFadeWidth.value = 110.0;

  const terrain = buildBadalingTerrain(scene, gisData);
  const spatialMask = buildSpatialMask(gisData);
  const greatWall = buildGreatWallAndBuildings(scene, gisData, spatialMask);
  const vegetation = buildVegetation(scene, gisData, spatialMask);
  const props = buildPropsAndGreatWallWalker(scene, gisData, spatialMask, greatWall.heroWalkPoints);

  const elevReliefUnits = gisData.meta?.elevation
    ? (gisData.meta.elevation.maxElevM - gisData.meta.elevation.minElevM) / 6.0
    : 75;
  const clouds = buildDriftingClouds(scene, mapBounds, elevReliefUnits + 14);
  const landmarkLayerEl = document.getElementById('landmark-layer');
  const landmarkLabels = createLandmarkLabels(landmarkLayerEl, spatialMask, gisData);

  // Compute meaningful initial camera targets from real Badaling watchtower / wall coordinates!
  const findLandmark = (pattern, fallbackX, fallbackZ) => {
    const m = (gisData.watchtowers || []).find((t) => pattern.test(t.name || ''))
      || (gisData.landmarks || []).find((l) => pattern.test(l.name || ''));
    const x = m ? m.x : fallbackX;
    const z = m ? m.z : fallbackZ;
    return new THREE.Vector3(x, getGroundHeight(x, z) + 2.5, z);
  };

  const ptOverview = new THREE.Vector3(36, getGroundHeight(36, -16) + 4, -16);
  const ptNorth8 = findLandmark(/^北八楼|北七楼/, 118, -93);
  const ptSouth = findLandmark(/^南四楼|好汉坡/, -54, 95);

  const makeIsoPreset = (vec, zoom) => ({
    target: vec.clone(),
    pos: vec.clone().add(ISO_OFFSET),
    zoom,
  });

  const CAMERA_PRESETS = {
    overview: makeIsoPreset(ptOverview, 0.88),
    panorama: makeIsoPreset(new THREE.Vector3(10, getGroundHeight(10, 0) + 10, 0), 0.44),
    north8: makeIsoPreset(ptNorth8, 1.55),
    south: makeIsoPreset(ptSouth, 1.45),
  };

  // Start immediately on Overview
  controls.target.copy(CAMERA_PRESETS.overview.target);
  camera.position.copy(CAMERA_PRESETS.overview.pos);
  camera.zoom = CAMERA_PRESETS.overview.zoom;
  camera.updateProjectionMatrix();
  controls.update();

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

    terrain.updateSeason(state);
    vegetation.updateSeason(state);
  }
  applyAtmosphereState(atmosphere.state);

  // Camera transitions & walker follow
  let activeCamMode = 'overview';
  let camTransition = null;
  const prevWalkerPos = new THREE.Vector3();
  let hasPrevWalker = false;

  function setCameraMode(mode, instant = false) {
    activeCamMode = mode;
    document.querySelectorAll('[data-cam]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.cam === mode)));

    if (mode === 'walker') {
      hasPrevWalker = false;
      const endTarget = props.walkerPosition.clone().add(new THREE.Vector3(0, 2.5, 0));
      const endPos = endTarget.clone().add(ISO_OFFSET);
      const endZoom = 2.4;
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
        endPos, endTarget, endZoom, t: 0,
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
  controls.addEventListener('start', () => { camTransition = null; });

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

    greatWall.update(dt, elapsed, atmosphere.state);
    vegetation.updateParticles(dt, elapsed, atmosphere.state.weights[3], controls.target);
    props.update(dt, elapsed, atmosphere.state);
    clouds.update(dt, elapsed, atmosphere.state);

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt * 1.5);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      if (activeCamMode === 'walker') {
        camTransition.endTarget.copy(props.walkerPosition).add(new THREE.Vector3(0, 2.5, 0));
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

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, mapBounds.minX + 85, mapBounds.maxX - 85);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, mapBounds.minZ + 75, mapBounds.maxZ - 75);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0, elevReliefUnits + 12);

    // Dynamic texel-snapped 4096px mountain shadow frustum
    const snapX = Math.round(controls.target.x / 6) * 6;
    const snapZ = Math.round(controls.target.z / 6) * 6;
    const snapY = Math.round(controls.target.y / 6) * 6;
    if (
      sunLight.target.position.x !== snapX ||
      sunLight.target.position.z !== snapZ ||
      sunLight.target.position.y !== snapY
    ) {
      sunLight.target.position.set(snapX, snapY, snapZ);
      sunLight.position.copy(atmosphere.state.sunPos).multiplyScalar(1.35).add(sunLight.target.position);
    }

    controls.update();
    landmarkLabels.update(camera, atmosphere.state);
    composer.render();
  }

  renderer.setAnimationLoop(animate);
  requestAnimationFrame(() => requestAnimationFrame(revealJourney));

  window.__BADALING_DIORAMA__ = {
    selectStyle,
    selectSeason,
    setCameraMode,
    stats: {
      ...greatWall.stats,
      trees: vegetation.treeCount,
      streetTrees: vegetation.streetTreeCount,
      lamps: props.lampCount,
      heroRoutePts: greatWall.heroWalkPoints.length,
    },
  };
}

initWorld().catch((err) => console.error('Failed to initialize Badaling Great Wall scene:', err));
