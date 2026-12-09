import { revealJourney } from '../../../shared/journey.js';
import { mountSceneUI, bindSceneUI } from '../../../shared/scene-ui.js';
import { resizeScene } from '../../../shared/scene-viewport.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { buildWestLakeTerrainAndWater, buildSpatialMask } from './terrain.js';
import { resolveWestLakeAnchors, buildWestLakeArchitecture } from './westlake_architecture.js';
import { buildVegetation } from './vegetation.js';
import { buildPropsBoatsAndWalker } from './props.js';
import { buildDriftingClouds } from './clouds.js';
import { createLandmarkLabels } from './labels.js';
import { createTiltShiftShader } from './tiltshift.js';
import { createAtmosphereController, STYLE_META, formatClock } from './seasons.js';
import { SNOW_UNIFORMS, BOUNDARY_UNIFORMS } from './snow.js';

const sceneConfig = mountSceneUI();
const container = document.getElementById('canvas-wrap');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#c8e4f6');
scene.fog = null;

// Isometric-Default Free-Tilt Orthographic Camera (sized for 5.4km x 4.8km West Lake Panorama!)
const ISO_FRUSTUM_HALF_H = 68;
const ISO_DIST = 920;
const ISO_DIR = new THREE.Vector3(1, 1, 1).normalize();
const ISO_OFFSET = ISO_DIR.clone().multiplyScalar(ISO_DIST);

const camera = new THREE.OrthographicCamera(
  -ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  -ISO_FRUSTUM_HALF_H,
  -800,
  3200
);
camera.position.copy(ISO_OFFSET);
camera.zoom = 0.56;
camera.updateProjectionMatrix();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minZoom = 0.22;
controls.maxZoom = 4.6;
controls.minPolarAngle = 0.14;
controls.maxPolarAngle = Math.PI * 0.46;
controls.screenSpacePanning = false;

// 4096px Dynamic Texel-Snapped Architectural Lighting Rig
const sunLight = new THREE.DirectionalLight('#fff5e0', 2.8);
sunLight.position.set(160, 210, 110);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 1100;
const shadowBound = 340;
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

// 2-Pass Elliptical Optical Tilt-Shift Post-Processing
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

const atmosphere = createAtmosphereController('painterly', 'spring', 10.0);

async function initWorld() {
  const res = await fetch(`${import.meta.env.BASE_URL}westlake_gis.json`);
  const gisData = await res.json();

  const mapBounds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };
  BOUNDARY_UNIFORMS.uMapBounds.value.set(mapBounds.minX, mapBounds.maxX, mapBounds.minZ, mapBounds.maxZ);
  BOUNDARY_UNIFORMS.uEdgeFadeWidth.value = 155.0;

  const anchors = resolveWestLakeAnchors(gisData);
  const spatialMask = buildSpatialMask(gisData, anchors.clearZones);
  const terrain = buildWestLakeTerrainAndWater(scene, gisData, spatialMask);
  const architecture = buildWestLakeArchitecture(scene, gisData, spatialMask, anchors);
  const vegetation = buildVegetation(scene, gisData, spatialMask, anchors);
  const props = buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors);
  const clouds = buildDriftingClouds(scene, mapBounds, 40);
  // Keep clouds drifting cleanly high above West Lake's surrounding mountains!
  clouds.group.position.y = 32;
  const landmarkLayerEl = document.getElementById('landmark-layer');
  const landmarkLabels = createLandmarkLabels(landmarkLayerEl, spatialMask, gisData, anchors);

  const makeIsoPreset = (tx, ty, tz, zoom) => {
    const target = new THREE.Vector3(tx, ty, tz);
    return { target, pos: target.clone().add(ISO_OFFSET), zoom };
  };

  const CAMERA_PRESETS = {
    overview: makeIsoPreset(anchors.santan.x + 18, 4.0, anchors.santan.z - 22, 0.44),
    leifeng: makeIsoPreset((anchors.leifeng.x + anchors.santan.x) * 0.5, 6.0, (anchors.leifeng.z + anchors.santan.z) * 0.5 + 18, 1.35),
    baochu: makeIsoPreset((anchors.baochu.x + anchors.duanqiao.x) * 0.5, 7.0, (anchors.baochu.z + anchors.duanqiao.z) * 0.5, 1.35),
    chenghuang: makeIsoPreset(anchors.chenghuang.x - 16, 10.0, anchors.chenghuang.z - 12, 1.25),
    sudi: makeIsoPreset(anchors.sudiMid.x, 4.0, anchors.sudiMid.z, 1.15),
  };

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
    sunLight.position.copy(state.sunPos).multiplyScalar(1.45).add(sunLight.target.position);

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

  let activeCamMode = 'overview';
  let camTransition = null;
  const prevWalkerPos = new THREE.Vector3();
  let hasPrevWalker = false;

  function setCameraMode(mode, instant = false) {
    activeCamMode = mode;
    document.querySelectorAll('[data-cam]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.cam === mode)));

    if (mode === 'walker') {
      hasPrevWalker = false;
      const endTarget = props.walkerPosition.clone().add(new THREE.Vector3(0, 2.8, 0));
      const endPos = endTarget.clone().add(ISO_OFFSET);
      const endZoom = 2.65;
      if (instant) {
        camera.position.copy(endPos); controls.target.copy(endTarget); camera.zoom = endZoom; camera.updateProjectionMatrix(); camTransition = null; return;
      }
      camTransition = { startPos: camera.position.clone(), startTarget: controls.target.clone(), startZoom: camera.zoom, endPos, endTarget, endZoom, t: 0 };
    } else if (CAMERA_PRESETS[mode]) {
      const preset = CAMERA_PRESETS[mode];
      if (instant) {
        camera.position.copy(preset.pos); controls.target.copy(preset.target); camera.zoom = preset.zoom; camera.updateProjectionMatrix(); camTransition = null; return;
      }
      camTransition = { startPos: camera.position.clone(), startTarget: controls.target.clone(), startZoom: camera.zoom, endPos: preset.pos.clone(), endTarget: preset.target.clone(), endZoom: preset.zoom, t: 0 };
    }
  }
  controls.addEventListener('start', () => { camTransition = null; });

  const ui = bindSceneUI(sceneConfig, {
    atmosphere, styleMeta: STYLE_META, formatClock, setCameraMode, applyAtmosphereState,
    landmarkLabels, tiltPasses: [tiltShiftH, tiltShiftV],
  });
  const { selectStyle, selectSeason, syncTimeDisplay, setImmersiveMode } = ui;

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

    architecture.update(dt, atmosphere.state);
    terrain.updateWater(elapsed, atmosphere.state);
    vegetation.updateParticles(dt, elapsed, atmosphere.state.weights[3], controls.target);
    props.update(dt, elapsed, atmosphere.state);
    clouds.update(dt, elapsed, atmosphere.state);

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt * 1.5);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      if (activeCamMode === 'walker') {
        camTransition.endTarget.copy(props.walkerPosition).add(new THREE.Vector3(0, 2.8, 0));
        camTransition.endPos.copy(camTransition.endTarget).add(ISO_OFFSET);
      }
      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
      camera.zoom = THREE.MathUtils.lerp(camTransition.startZoom, camTransition.endZoom, ease);
      camera.updateProjectionMatrix();
      if (camTransition.t >= 1) {
        camTransition = null; prevWalkerPos.copy(props.walkerPosition); hasPrevWalker = true;
      }
    } else if (activeCamMode === 'walker') {
      if (hasPrevWalker) {
        walkerDelta.subVectors(props.walkerPosition, prevWalkerPos);
        camera.position.add(walkerDelta); controls.target.add(walkerDelta);
      }
      prevWalkerPos.copy(props.walkerPosition); hasPrevWalker = true;
    }

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, mapBounds.minX + 125, mapBounds.maxX - 125);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, mapBounds.minZ + 115, mapBounds.maxZ - 115);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 1.5, 42);

    const snapX = Math.round(controls.target.x / 6) * 6;
    const snapZ = Math.round(controls.target.z / 6) * 6;
    if (sunLight.target.position.x !== snapX || sunLight.target.position.z !== snapZ) {
      sunLight.target.position.set(snapX, 0, snapZ);
      sunLight.position.copy(atmosphere.state.sunPos).multiplyScalar(1.45).add(sunLight.target.position);
    }

    controls.update();
    landmarkLabels.update(camera, atmosphere.state);
    composer.render();
  }

  renderer.setAnimationLoop(animate);
  requestAnimationFrame(() => requestAnimationFrame(revealJourney));

  window.__WESTLAKE_DIORAMA__ = {
    selectStyle, selectSeason, setCameraMode, setImmersiveMode,
    stats: { ...architecture.stats, trees: vegetation.treeCount, streetTrees: vegetation.streetTreeCount, lamps: props.lampCount },
  };
}

initWorld().catch((err) => console.error('Failed to initialize West Lake scene:', err));
