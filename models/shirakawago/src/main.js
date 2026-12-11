import { mountJourney, revealJourney, travel } from '../../../shared/journey.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { setDEMData, buildShirakawagoTerrainAndWater, buildSpatialMask, getGroundHeight } from './terrain.js';
import {
  resolveShirakawagoAnchors,
  populateSouthernOgimachiHouses,
  buildShirakawagoArchitecture,
} from './shirakawago_architecture.js';
import { buildVegetation } from './vegetation.js';
import { buildShirakawagoPropsAndMascots } from './props.js';
import { buildDriftingClouds } from './clouds.js';
import { createLandmarkLabels } from './labels.js';
import { createTiltShiftShader } from './tiltshift.js';
import { createGouachePostShader } from './gouache_pass.js';
import { GOUACHE_UNIFORMS, buildBuildingContactAO } from './gouache_shader.js';
import { createDioramaSoundscape } from './soundscape.js';
import { setupMobileUX } from './mobile_ux.js';
import { createAtmosphereController, STYLE_META, SEASON_META, formatClock } from './seasons.js';
import { SNOW_UNIFORMS, BOUNDARY_UNIFORMS, ensureSceneBoundaryFade } from './snow.js';

const container = document.getElementById('canvas-wrap');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#c5e7e2');
scene.fog = null;

// Isometric-Default Free-Tilt Orthographic Camera (sized for 2.6km x 2.2km Shogawa River Valley!)
const ISO_FRUSTUM_HALF_H = 52;
const ISO_DIST = 920;
const ISO_DIR = new THREE.Vector3(1, 0.94, 1).normalize();
const ISO_OFFSET = ISO_DIR.clone().multiplyScalar(ISO_DIST);

const initAspect = window.innerWidth / window.innerHeight;
const camera = new THREE.OrthographicCamera(
  -ISO_FRUSTUM_HALF_H * initAspect,
  ISO_FRUSTUM_HALF_H * initAspect,
  ISO_FRUSTUM_HALF_H,
  -ISO_FRUSTUM_HALF_H,
  -1400,
  3600
);
camera.position.copy(ISO_OFFSET);
camera.zoom = 0.72;
camera.updateProjectionMatrix();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minZoom = 0.18;
controls.maxZoom = 5.2;
controls.minPolarAngle = 0.14;
controls.maxPolarAngle = Math.PI * 0.42;
controls.screenSpacePanning = false;

// Texel-Snapped Architectural Lighting Rig
const sunLight = new THREE.DirectionalLight('#fff5e0', 2.8);
sunLight.position.set(140, 195, 100);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 1400;
const shadowBound = 225;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.bias = -0.00022;
sunLight.shadow.normalBias = 0.022;
sunLight.shadow.radius = 1.05;
scene.add(sunLight);
scene.add(sunLight.target);

const hemiLight = new THREE.HemisphereLight('#c2dff9', '#627b52', 0.94);
scene.add(hemiLight);
const ambientLight = new THREE.AmbientLight('#c6ddf5', 0.26);
scene.add(ambientLight);

// 4x MSAA Composer + Gouache Edge Pass + Optional 2-Pass Elliptical Tilt-Shift
const initDpr = Math.min(window.devicePixelRatio, 2);
const composerRT = new THREE.WebGLRenderTarget(
  Math.max(1, Math.round(window.innerWidth * initDpr)),
  Math.max(1, Math.round(window.innerHeight * initDpr)),
  { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 ? 4 : 0 }
);
const composer = new EffectComposer(renderer, composerRT);
composer.setPixelRatio(initDpr);
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
const outputPass = new OutputPass();
const gouachePass = new ShaderPass(createGouachePostShader());
const tiltShiftH = new ShaderPass(createTiltShiftShader(false));
const tiltShiftV = new ShaderPass(createTiltShiftShader(true));
tiltShiftH.enabled = false;
tiltShiftV.enabled = false;
tiltShiftH.uniforms.uEnabled.value = 0.0;
tiltShiftV.uniforms.uEnabled.value = 0.0;

function syncPostResolution(w = window.innerWidth, h = window.innerHeight) {
  const dpr = renderer.getPixelRatio();
  gouachePass.uniforms.uResolution.value.set(w * dpr, h * dpr);
  gouachePass.uniforms.uCssRes.value.set(w, h);
  tiltShiftH.uniforms.uResolution.value.set(w * dpr, h * dpr);
  tiltShiftV.uniforms.uResolution.value.set(w * dpr, h * dpr);
}
syncPostResolution();

composer.addPass(renderPass);
composer.addPass(outputPass);
composer.addPass(gouachePass);
composer.addPass(tiltShiftH);
composer.addPass(tiltShiftV);

const atmosphere = createAtmosphereController('storybook_fine', 'spring', 10.0);

async function initWorld() {
  const res = await fetch(`${import.meta.env.BASE_URL}shirakawago_gis.json`);
  const gisData = await res.json();

  const mapBounds = gisData.meta?.bounds || { minX: -434, maxX: 434, minZ: -366, maxZ: 366 };
  BOUNDARY_UNIFORMS.uMapBounds.value.set(mapBounds.minX, mapBounds.maxX, mapBounds.minZ, mapBounds.maxZ);
  BOUNDARY_UNIFORMS.uEdgeFadeWidth.value = 48.0;

  // Initialize DEM early so southern village synthesis & Contact AO use exact 3D valley heights!
  setDEMData(gisData);
  const anchors = resolveShirakawagoAnchors(gisData);
  const synthesizedSouthCount = populateSouthernOgimachiHouses(gisData, anchors);
  const spatialMask = buildSpatialMask(gisData, anchors.clearZones);
  const terrain = buildShirakawagoTerrainAndWater(scene, gisData, spatialMask);
  buildBuildingContactAO(gisData, getGroundHeight);
  const architecture = buildShirakawagoArchitecture(scene, gisData, spatialMask, anchors);
  const vegetation = buildVegetation(scene, gisData, spatialMask, anchors);
  const props = buildShirakawagoPropsAndMascots(scene, gisData, spatialMask, anchors);
  const clouds = buildDriftingClouds(scene, mapBounds, 44);
  ensureSceneBoundaryFade(scene);
  // Keep clouds drifting cleanly high above Shirakawa-go's 62u alpine ridges!
  clouds.group.position.y = 58;
  const landmarkLayerEl = document.getElementById('landmark-layer');
  const landmarkLabels = createLandmarkLabels(landmarkLayerEl, spatialMask, gisData, anchors);

  const makeIsoPreset = (tx, ty, tz, zoom) => {
    const target = new THREE.Vector3(tx, ty, tz);
    return { target, pos: target.clone().add(ISO_OFFSET), zoom };
  };

  // Authentic Shiroyama Viewpoint postcard framing looking South over all aligned Gassho-zukuri gables!
  const shiroyamaTarget = new THREE.Vector3(16.0, 7.2, -4.0);
  const shiroyamaOffset = new THREE.Vector3(0.32, 0.56, -0.76).normalize().multiplyScalar(ISO_DIST);

  const CAMERA_PRESETS = {
    overview: makeIsoPreset(10.0, 8.0, 2.0, 0.58),
    shiroyama: { target: shiroyamaTarget, pos: shiroyamaTarget.clone().add(shiroyamaOffset), zoom: 1.04 },
    wada: makeIsoPreset(anchors.wada.x, getGroundHeight(anchors.wada.x, anchors.wada.z) + 2.5, anchors.wada.z + 4.0, 1.58),
    deai: makeIsoPreset(anchors.deaiMid.x + 2.0, getGroundHeight(anchors.deaiMid.x, anchors.deaiMid.z) + 1.8, anchors.deaiMid.z, 1.65),
  };

  controls.target.copy(CAMERA_PRESETS.overview.target);
  camera.position.copy(CAMERA_PRESETS.overview.pos);
  camera.zoom = CAMERA_PRESETS.overview.zoom;
  camera.updateProjectionMatrix();
  controls.update();

  let mobileUX = null;
  let shadowDepth = (() => {
    try {
      const saved = parseFloat(localStorage.getItem('miniature_shadow_depth'));
      if (Number.isFinite(saved)) return THREE.MathUtils.clamp(saved, 0, 1);
    } catch {}
    return 0.62;
  })();

  function applyAtmosphereState(state) {
    scene.background.copy(state.skyBg);
    BOUNDARY_UNIFORMS.uEdgeColor.value.copy(state.skyBg);
    mobileUX?.syncThemeColor(state.skyBg);

    sunLight.color.copy(state.sunColor);
    const fillScale = THREE.MathUtils.lerp(1.14, 0.46, shadowDepth);
    const sunBoost = THREE.MathUtils.lerp(0.90, 1.16, shadowDepth);
    sunLight.intensity = state.sunIntensity * sunBoost;
    sunLight.position.copy(state.sunPos).multiplyScalar(1.45).add(sunLight.target.position);

    hemiLight.color.copy(state.hemiSky);
    hemiLight.groundColor.copy(state.hemiGround);
    hemiLight.intensity = state.hemiIntensity * fillScale;

    ambientLight.color.copy(state.ambientColor);
    ambientLight.intensity = state.ambientIntensity * fillScale;
    renderer.toneMappingExposure = state.exposure;

    SNOW_UNIFORMS.uSnowAmount.value = state.weights[3];
    SNOW_UNIFORMS.uSnowColor.value.copy(state.snowTint);
    GOUACHE_UNIFORMS.uNightFactor.value = state.nightFactor;
    GOUACHE_UNIFORMS.uShadowDepth.value = shadowDepth;
    const gStr = state.gouacheStrength ?? 1.0;
    GOUACHE_UNIFORMS.uGouacheStrength.value = gStr;
    GOUACHE_UNIFORMS.uChroma.value = state.chromaBoost ?? 1.05;
    GOUACHE_UNIFORMS.uBrushAmp.value = state.brushAmp ?? 1.0;
    gouachePass.uniforms.uEdgeShift.value = state.edgeShift ?? 1.0;
    gouachePass.uniforms.uEdgeFreq.value = state.edgeFreq ?? 1.0;
    gouachePass.enabled = gStr > 0.02;
    gouachePass.uniforms.uEnabled.value = gStr > 0.02 ? 1.0 : 0.0;
    gouachePass.uniforms.uNight.value = state.nightFactor;

    terrain.updateSeason(state);
    vegetation.updateSeason(state);
  }
  applyAtmosphereState(atmosphere.state);

  let activeCamMode = 'walker';
  let camTransition = null;
  const prevWalkerPos = new THREE.Vector3();
  let hasPrevWalker = false;

  function setCameraMode(mode, instant = false) {
    activeCamMode = mode;
    controls.enablePan = mode !== 'walker';
    document.querySelectorAll('[data-cam]').forEach((btn) => btn.classList.toggle('active', btn.dataset.cam === mode));

    if (mode === 'walker') {
      hasPrevWalker = false;
      const endTarget = props.walkerPosition.clone().add(new THREE.Vector3(0, 2.2, 0));
      const endPos = endTarget.clone().add(ISO_OFFSET);
      const endZoom = 1.48;
      if (instant) {
        camera.position.copy(endPos); controls.target.copy(endTarget); camera.zoom = endZoom; camera.updateProjectionMatrix(); controls.update(); camTransition = null; return;
      }
      camTransition = { startPos: camera.position.clone(), startTarget: controls.target.clone(), startZoom: camera.zoom, endPos, endTarget, endZoom, t: 0 };
    } else if (CAMERA_PRESETS[mode]) {
      const preset = CAMERA_PRESETS[mode];
      if (instant) {
        camera.position.copy(preset.pos); controls.target.copy(preset.target); camera.zoom = preset.zoom; camera.updateProjectionMatrix(); controls.update(); camTransition = null; return;
      }
      camTransition = { startPos: camera.position.clone(), startTarget: controls.target.clone(), startZoom: camera.zoom, endPos: preset.pos.clone(), endTarget: preset.target.clone(), endZoom: preset.zoom, t: 0 };
    }
  }
  setCameraMode('walker', true);
  controls.addEventListener('start', () => { camTransition = null; });

  // UI Bindings
  const topOverlayEl = document.getElementById('title-wrap') || document.querySelector('.dock-title');
  const heroTitleEl = document.getElementById('hero-title');
  const btnImmersive = document.getElementById('btn-immersive');
  const btnSound = document.getElementById('btn-sound');
  const shadowControlEl = document.getElementById('shadow-control');
  const shadowSliderEl = document.getElementById('shadow-slider');
  const shadowReadoutEl = document.getElementById('shadow-readout');
  if (shadowControlEl) {
    shadowControlEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    shadowControlEl.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  }
  const syncShadowUI = () => {
    if (shadowSliderEl && document.activeElement !== shadowSliderEl) shadowSliderEl.value = shadowDepth.toFixed(2);
    if (shadowReadoutEl) shadowReadoutEl.textContent = `${Math.round(shadowDepth * 100)}%`;
  };
  syncShadowUI();
  if (shadowSliderEl) {
    shadowSliderEl.addEventListener('input', () => {
      shadowDepth = THREE.MathUtils.clamp(parseFloat(shadowSliderEl.value) || 0, 0, 1);
      try { localStorage.setItem('miniature_shadow_depth', shadowDepth.toFixed(2)); } catch {}
      syncShadowUI();
      applyAtmosphereState(atmosphere.state);
    });
  }
  const btnBgm = document.getElementById('btn-bgm');
  const btnAmbience = document.getElementById('btn-ambience');
  const btnTiltShift = document.getElementById('btn-tiltshift');
  const btnLabels = document.getElementById('btn-labels');
  const btnMenu = document.getElementById('btn-menu');
  const dropdownEl = document.getElementById('settings-dropdown');
  const menuRootEl = document.getElementById('menu-root');
  const timeSliderEl = document.getElementById('time-slider');
  const sliderReadoutEl = document.getElementById('slider-time-readout');
  const btnPlayTime = document.getElementById('btn-play-time');

  // Serene pastoral acoustic + gentle Sho River stream & valley breeze soundscape
  const soundscape = createDioramaSoundscape('westlake');
  const unlockOnce = () => {
    soundscape.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });

  if (btnSound) {
    btnSound.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !soundscape.enabled;
      soundscape.setEnabled(next);
      btnSound.classList.toggle('muted', !next);
      btnSound.setAttribute('aria-pressed', String(next));
      btnSound.title = next ? '静音 (M)' : '开启声音 (M)';
    });
  }
  if (btnBgm) {
    btnBgm.addEventListener('click', () => {
      soundscape.unlock();
      const next = !soundscape.bgmEnabled;
      soundscape.setBgmEnabled(next);
      btnBgm.classList.toggle('active', next);
    });
  }
  if (btnAmbience) {
    btnAmbience.addEventListener('click', () => {
      soundscape.unlock();
      const next = !soundscape.ambienceEnabled;
      soundscape.setAmbienceEnabled(next);
      btnAmbience.classList.toggle('active', next);
    });
  }

  let showLabels = true, tiltShiftEnabled = false, autoCycleTime = false, immersiveMode = false;
  const setMenuOpen = (open) => { dropdownEl.classList.toggle('open', open); btnMenu.setAttribute('aria-expanded', String(open)); };
  btnMenu.addEventListener('click', (e) => { e.stopPropagation(); setMenuOpen(!dropdownEl.classList.contains('open')); });
  document.addEventListener('click', (e) => { if (!menuRootEl.contains(e.target)) setMenuOpen(false); });

  let titleIdleTimer = null;
  function revealTopTitle() {
    if (!topOverlayEl) return;
    if (!immersiveMode) topOverlayEl.classList.remove('idle-hidden');
    if (titleIdleTimer) clearTimeout(titleIdleTimer);
    titleIdleTimer = setTimeout(() => { if (topOverlayEl) topOverlayEl.classList.add('idle-hidden'); }, 3000);
  }
  let lastMovePing = 0;
  window.addEventListener('pointermove', () => {
    const now = performance.now();
    if (now - lastMovePing > 120) { lastMovePing = now; revealTopTitle(); }
  }, { passive: true });
  window.addEventListener('pointerdown', revealTopTitle, { passive: true });
  window.addEventListener('wheel', revealTopTitle, { passive: true });
  revealTopTitle();

  function setImmersiveMode(enabled, syncFullscreen = true) {
    immersiveMode = enabled;
    document.body.classList.toggle('immersive-mode', enabled);
    if (btnImmersive) {
      btnImmersive.setAttribute('aria-pressed', String(enabled));
      btnImmersive.title = enabled ? '退出沉浸全屏 (H / Esc)' : '沉浸全屏 (H / Esc)';
    }
    if (enabled) {
      setMenuOpen(false);
      if (syncFullscreen && mobileUX) mobileUX.enterBrowserFullscreen();
    } else {
      revealTopTitle();
      if (syncFullscreen && mobileUX) mobileUX.exitBrowserFullscreen();
    }
  }
  if (btnImmersive) {
    btnImmersive.addEventListener('click', (e) => { e.stopPropagation(); setImmersiveMode(!immersiveMode); });
  }

  mobileUX = setupMobileUX({
    renderer,
    composer,
    camera,
    controls,
    baseFrustumHalfH: ISO_FRUSTUM_HALF_H,
    syncPostResolution,
    getMapBounds: () => mapBounds,
    onFocusPoint: (pt, nextZoom) => {
      if (activeCamMode === 'walker') {
        camTransition = {
          startPos: camera.position.clone(),
          startTarget: controls.target.clone(),
          startZoom: camera.zoom,
          endPos: camera.position.clone(),
          endTarget: controls.target.clone(),
          endZoom: nextZoom,
          t: 0,
        };
        return;
      }
      setCameraMode('free');
      const offset = camera.position.clone().sub(controls.target);
      camTransition = {
        startPos: camera.position.clone(),
        startTarget: controls.target.clone(),
        startZoom: camera.zoom,
        endPos: pt.clone().add(offset),
        endTarget: pt.clone(),
        endZoom: nextZoom,
        t: 0,
      };
    },
    onResetOverview: () => setCameraMode('overview'),
    onToggleImmersive: () => setImmersiveMode(!immersiveMode),
    onSyncImmersiveState: (enabled) => setImmersiveMode(enabled, false),
  });
  mobileUX.syncThemeColor(atmosphere.state.skyBg);

  function syncTimeDisplay() {
    const clockStr = formatClock(atmosphere.state.hour);
    sliderReadoutEl.textContent = clockStr;
    if (document.activeElement !== timeSliderEl) timeSliderEl.value = atmosphere.state.hour.toFixed(2);
    document.body.classList.toggle('theme-dusk', atmosphere.state.isDarkUI);
    document.body.classList.toggle('theme-winter', atmosphere.activeSeason === 'winter' && !atmosphere.state.isDarkUI);
    const h = atmosphere.state.hour;
    document.querySelectorAll('.time-chip').forEach((chip) => {
      const ch = parseFloat(chip.dataset.hour);
      const active =
        (ch === 7.0 && h >= 5.2 && h < 9.5) ||
        (ch === 10.0 && h >= 9.5 && h < 16.5) ||
        (ch === 18.1 && h >= 16.5 && h < 19.6) ||
        (ch === 21.2 && (h >= 19.6 || h < 5.2));
      chip.classList.toggle('active', active);
    });
  }

  function updateStyleUI(styleKey) {
    const meta = STYLE_META[styleKey];
    if (!meta) return;
    heroTitleEl.textContent = meta.enTitle;
    for (const k of Object.keys(STYLE_META)) document.body.classList.toggle(STYLE_META[k].bodyClass, k === styleKey);
    document.querySelectorAll('[data-style]').forEach((btn) => btn.classList.toggle('active', btn.dataset.style === styleKey));
  }
  function updateSeasonUI(seasonKey) {
    if (!SEASON_META[seasonKey]) return;
    document.querySelectorAll('[data-season]').forEach((btn) => btn.classList.toggle('active', btn.dataset.season === seasonKey));
    syncTimeDisplay();
  }
  const selectStyle = (k) => { if (atmosphere.setStyle(k)) updateStyleUI(k); };
  const selectSeason = (k) => { if (atmosphere.setSeason(k)) updateSeasonUI(k); };
  const setTimeHour = (h, instant = false) => { atmosphere.setHour(h, instant); syncTimeDisplay(); };

  document.querySelectorAll('[data-style]').forEach((btn) => btn.addEventListener('click', () => selectStyle(btn.dataset.style)));
  document.querySelectorAll('[data-season]').forEach((btn) => btn.addEventListener('click', () => selectSeason(btn.dataset.season)));
  document.querySelectorAll('[data-cam]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const m = btn.dataset.cam;
      setCameraMode(m === 'walker' && activeCamMode === 'walker' ? 'free' : m);
      setMenuOpen(false);
    })
  );

  timeSliderEl.addEventListener('input', () => {
    autoCycleTime = false; btnPlayTime.classList.remove('playing'); btnPlayTime.textContent = '▶';
    setTimeHour(parseFloat(timeSliderEl.value), true);
    applyAtmosphereState(atmosphere.state);
  });
  document.querySelectorAll('.time-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      autoCycleTime = false; btnPlayTime.classList.remove('playing'); btnPlayTime.textContent = '▶';
      setTimeHour(parseFloat(chip.dataset.hour), false);
    });
  });
  btnPlayTime.addEventListener('click', () => {
    autoCycleTime = !autoCycleTime; btnPlayTime.classList.toggle('playing', autoCycleTime); btnPlayTime.textContent = autoCycleTime ? '⏸' : '▶';
  });
  btnTiltShift.addEventListener('click', () => {
    tiltShiftEnabled = !tiltShiftEnabled; btnTiltShift.classList.toggle('active', tiltShiftEnabled);
    tiltShiftH.enabled = tiltShiftEnabled;
    tiltShiftV.enabled = tiltShiftEnabled;
    tiltShiftH.uniforms.uEnabled.value = tiltShiftEnabled ? 1.0 : 0.0;
    tiltShiftV.uniforms.uEnabled.value = tiltShiftEnabled ? 1.0 : 0.0;
  });
  btnLabels.addEventListener('click', () => {
    showLabels = !showLabels; btnLabels.classList.toggle('active', showLabels); landmarkLabels.setVisible(showLabels);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === '1') selectSeason('spring');
    else if (e.key === '2') selectSeason('summer');
    else if (e.key === '3') selectSeason('autumn');
    else if (e.key === '4') selectSeason('winter');
    else if (e.key.toLowerCase() === 't') btnTiltShift.click();
    else if (e.key.toLowerCase() === 'l') btnLabels.click();
    else if (e.key.toLowerCase() === 'm' && btnSound) btnSound.click();
    else if (e.key.toLowerCase() === 'h') setImmersiveMode(!immersiveMode);
    else if (e.key === 'Escape' && immersiveMode) setImmersiveMode(false);
  });

  updateStyleUI('storybook_fine');
  updateSeasonUI('spring');

  const timer = new THREE.Timer();
  timer.connect(document);
  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _camFwd = new THREE.Vector3();

  function animate() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const elapsed = timer.getElapsed();

    if (autoCycleTime) {
      atmosphere.setHour(atmosphere.hour + dt * 1.1, true);
      applyAtmosphereState(atmosphere.state);
      syncTimeDisplay();
    } else if (atmosphere.update(dt)) {
      applyAtmosphereState(atmosphere.state);
      syncTimeDisplay();
    }

    architecture.update(dt, atmosphere.state);
    terrain.updateWater(elapsed, atmosphere.state);
    vegetation.updateParticles(dt, elapsed, atmosphere.state, controls.target);
    props.update(dt, elapsed, atmosphere.state);
    clouds.update(dt, elapsed, atmosphere.state);
    soundscape.update(elapsed, atmosphere.state);

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt * 1.5);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      if (activeCamMode === 'walker') {
        camTransition.endTarget.copy(props.walkerPosition).add(new THREE.Vector3(0, 2.2, 0));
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
      const desiredX = THREE.MathUtils.clamp(props.walkerPosition.x, mapBounds.minX + 44, mapBounds.maxX - 44);
      const desiredZ = THREE.MathUtils.clamp(props.walkerPosition.z, mapBounds.minZ + 40, mapBounds.maxZ - 40);
      const desiredY = THREE.MathUtils.clamp(props.walkerPosition.y + 2.2, 2.0, 48);
      const smooth = Math.min(1, dt * 7.5);
      const dx = (desiredX - controls.target.x) * smooth;
      const dy = (desiredY - controls.target.y) * smooth;
      const dz = (desiredZ - controls.target.z) * smooth;
      controls.target.x += dx; controls.target.y += dy; controls.target.z += dz;
      camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
      prevWalkerPos.copy(props.walkerPosition); hasPrevWalker = true;
    }

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, mapBounds.minX + 44, mapBounds.maxX - 44);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, mapBounds.minZ + 40, mapBounds.maxZ - 40);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 2.0, 48);

    const snapX = Math.round(controls.target.x / 5) * 5;
    const snapZ = Math.round(controls.target.z / 5) * 5;
    if (sunLight.target.position.x !== snapX || sunLight.target.position.z !== snapZ) {
      sunLight.target.position.set(snapX, 0, snapZ);
      sunLight.position.copy(atmosphere.state.sunPos).multiplyScalar(1.45).add(sunLight.target.position);
    }

    controls.update();
    camera.matrixWorld.extractBasis(_camRight, _camUp, _camFwd);
    const _pxPerWorld = (window.innerHeight * camera.zoom) / (2 * ISO_FRUSTUM_HALF_H);
    gouachePass.uniforms.uPanOffset.value.set(
      controls.target.dot(_camRight) * _pxPerWorld,
      controls.target.dot(_camUp) * _pxPerWorld
    );
    landmarkLabels.update(camera, atmosphere.state);
    composer.render();
  }

  renderer.setAnimationLoop(animate);

  window.__SHIRAKAWAGO_DIORAMA__ = {
    selectStyle, selectSeason, setCameraMode, setImmersiveMode,
    stats: {
      ...architecture.stats,
      synthesizedSouthHouses: synthesizedSouthCount,
      trees: vegetation.treeCount,
      streetTrees: vegetation.streetTreeCount,
      lamps: props.lampCount,
      waterwheels: props.waterwheelCount,
    },
  };
}

initWorld().catch((err) => console.error('Failed to initialize Shirakawa-go scene:', err));

mountJourney();
const atlasLink = document.getElementById('back-to-atlas');
atlasLink.addEventListener('click', (event) => travel(event, atlasLink.href));
requestAnimationFrame(() => requestAnimationFrame(revealJourney));
