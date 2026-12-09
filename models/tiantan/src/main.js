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
import { buildTiantanTerrainAndWater, buildSpatialMask, getGroundHeight } from './terrain.js';
import { resolveTiantanAnchors, buildTiantanArchitecture } from './tiantan_architecture.js';
import { buildVegetation } from './vegetation.js';
import { buildPropsAndDanbiWalker } from './props.js';
import { buildDriftingClouds } from './clouds.js';
import { createLandmarkLabels } from './labels.js';
import { createTiltShiftShader } from './tiltshift.js';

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
scene.fog = null;

// True Isometric-Default Free-Tilt Orthographic Camera
const ISO_FRUSTUM_HALF_H = 54;
const ISO_DIST = 620;
const ISO_OFFSET = new THREE.Vector3(1, 1, 1).normalize().multiplyScalar(ISO_DIST);

const camera = new THREE.OrthographicCamera(
  -ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  ISO_FRUSTUM_HALF_H,
  -ISO_FRUSTUM_HALF_H,
  -500,
  2200
);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minZoom = 0.34;
controls.maxZoom = 4.6;
controls.minPolarAngle = 0.14;
controls.maxPolarAngle = Math.PI * 0.46;
controls.screenSpacePanning = false;

// 4096px Crisp Architectural Lighting Rig
const sunLight = new THREE.DirectionalLight('#fff5e0', 2.8);
sunLight.position.set(140, 185, 95);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 820;
const shadowBound = 240;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.bias = -0.00045;
sunLight.shadow.normalBias = 0.06;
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
  const res = await fetch(`${import.meta.env.BASE_URL}tiantan_gis.json`);
  const gisData = await res.json();

  const mapBounds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };
  BOUNDARY_UNIFORMS.uMapBounds.value.set(mapBounds.minX, mapBounds.maxX, mapBounds.minZ, mapBounds.maxZ);
  BOUNDARY_UNIFORMS.uEdgeFadeWidth.value = 115.0;

  const terrain = buildTiantanTerrainAndWater(scene, gisData);
  const anchors = resolveTiantanAnchors(gisData);
  const spatialMask = buildSpatialMask(gisData, anchors.clearZones);
  const architecture = buildTiantanArchitecture(scene, gisData, spatialMask, anchors);
  const vegetation = buildVegetation(scene, gisData, spatialMask);
  const props = buildPropsAndDanbiWalker(scene, gisData, spatialMask, anchors);
  const clouds = buildDriftingClouds(scene, mapBounds, 34);
  const landmarkLayerEl = document.getElementById('landmark-layer');
  const landmarkLabels = createLandmarkLabels(landmarkLayerEl, spatialMask, gisData, anchors);

  const makeIsoPreset = (tx, ty, tz, zoom) => {
    const target = new THREE.Vector3(tx, ty, tz);
    return { target, pos: target.clone().add(ISO_OFFSET), zoom };
  };

  const CAMERA_PRESETS = {
    overview: makeIsoPreset(anchors.axisX, 3.5, anchors.qinian.z + 32, 0.96),
    panorama: makeIsoPreset(-102, 2.0, 32, 0.44),
    qinian: makeIsoPreset(anchors.qinian.x, 4.8, anchors.qinian.z, 3.15),
    huanqiu: makeIsoPreset(anchors.huanqiu.x, 2.6, (anchors.huangqiong.z + anchors.huanqiu.z) * 0.5 + 4, 2.25),
    zhaigong: makeIsoPreset(anchors.zhaigong.x + 5, 3.2, anchors.zhaigong.z - 4, 2.65),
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

  let activeCamMode = 'overview';
  let camTransition = null;
  const prevWalkerPos = new THREE.Vector3();
  let hasPrevWalker = false;

  function setCameraMode(mode, instant = false) {
    activeCamMode = mode;
    document.querySelectorAll('[data-cam]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.cam === mode)));

    if (mode === 'walker') {
      hasPrevWalker = false;
      const endTarget = props.walkerPosition.clone().add(new THREE.Vector3(0, 2.4, 0));
      const endPos = endTarget.clone().add(ISO_OFFSET);
      const endZoom = 2.4;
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

    architecture.update(dt, atmosphere.state);
    terrain.updateWater(elapsed, atmosphere.state);
    vegetation.updateParticles(dt, elapsed, atmosphere.state.weights[3], controls.target);
    props.update(dt, elapsed, atmosphere.state);
    clouds.update(dt, elapsed, atmosphere.state);

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt * 1.5);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      if (activeCamMode === 'walker') {
        camTransition.endTarget.copy(props.walkerPosition).add(new THREE.Vector3(0, 2.4, 0));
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

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, mapBounds.minX + 85, mapBounds.maxX - 85);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, mapBounds.minZ + 75, mapBounds.maxZ - 75);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.2, 20);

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

  window.__TIANTAN_DIORAMA__ = {
    selectStyle, selectSeason, setCameraMode,
    stats: { ...architecture.stats, trees: vegetation.treeCount, streetTrees: vegetation.streetTreeCount, lamps: props.lampCount },
  };
}

initWorld().catch((err) => console.error('Failed to initialize Temple of Heaven scene:', err));
