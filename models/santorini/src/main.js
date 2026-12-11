import { mountJourney, revealJourney, travel } from '../../../shared/journey.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { STYLE_META, createAtmosphereController, formatClock } from './seasons.js';
import { SNOW_UNIFORMS, BOUNDARY_UNIFORMS, ensureSceneBoundaryFade } from './snow.js';
import { buildSantoriniTerrainAndWater, buildSpatialMask, getGroundHeight, SEA_WATER_Y } from './terrain.js';
import { buildSantoriniArchitecture } from './santorini_architecture.js';
import { buildSantoriniVegetation } from './vegetation.js';
import { buildSantoriniProps } from './props.js';
import { buildDriftingClouds } from './clouds.js';
import { createLandmarkLabels } from './labels.js';
import { createTiltShiftShader } from './tiltshift.js';
import { createGouachePostShader } from './gouache_pass.js';
import { GOUACHE_UNIFORMS, buildBuildingContactAO } from './gouache_shader.js';
import { setupMobileUX } from './mobile_ux.js';
import { createDioramaSoundscape } from './soundscape.js';

// ============================================================================
// 1. JOURNEY TRANSITION, RENDERER & SEA-FACING CALDERA ISOMETRIC CAMERA
// ============================================================================
mountJourney();
const backLink = document.getElementById('back-to-atlas');
if (backLink) {
  backLink.addEventListener('click', (event) => travel(event, backLink.href));
}

const container = document.getElementById('canvas-wrap');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9ac2de');
scene.fog = null; // Zero milky fog — optical Tilt-Shift + world-space organic boundary dissolve!

const ISO_FRUSTUM_HALF_H = 62;
const ISO_DIST = 780;
// Classic Santorini Caldera vantage from South-Southwest over the Aegean Sea looking right up
// at Oia's stratified volcanic cliff, cascading whitewashed village, Blue Domes, Castle, Windmills & Ammoudi Bay!
const ISO_OFFSET = new THREE.Vector3(-0.46, 0.74, 1.08).normalize().multiplyScalar(ISO_DIST);

const initAspect = window.innerWidth / Math.max(1, window.innerHeight);
const camera = new THREE.OrthographicCamera(
  -ISO_FRUSTUM_HALF_H * initAspect,
  ISO_FRUSTUM_HALF_H * initAspect,
  ISO_FRUSTUM_HALF_H,
  -ISO_FRUSTUM_HALF_H,
  -750,
  2800
);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minZoom = 0.28;
controls.maxZoom = 4.6;
controls.minPolarAngle = 0.14;
controls.maxPolarAngle = Math.PI * 0.42;
controls.screenSpacePanning = false;

// ============================================================================
// 2. WARM-KEY / COOL-SHADOW 4096px AEGEAN LIGHTING RIG
// ============================================================================
const sunLight = new THREE.DirectionalLight('#fff2da', 2.8);
sunLight.position.set(160, 220, 140);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 1150;
const shadowBound = 210;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
sunLight.shadow.bias = -0.00022;
sunLight.shadow.normalBias = 0.022;
sunLight.shadow.radius = 1.05;
scene.add(sunLight);
scene.add(sunLight.target);

const hemiLight = new THREE.HemisphereLight('#c4e0f9', '#8a7c69', 0.9);
scene.add(hemiLight);

const ambientLight = new THREE.AmbientLight('#c2dbf4', 0.25);
scene.add(ambientLight);

// ============================================================================
// 3. POST-PROCESSING: 2-PASS ELLIPTICAL OPTICAL TILT-SHIFT
// ============================================================================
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

// ============================================================================
// 4. ASYNC BOOTSTRAP WITH REAL 1:1 SANTORINI OIA 3D DEM + OSM DATA
// ============================================================================
const atmosphere = createAtmosphereController('storybook_fine', 'summer', 10.0);
const soundscape = createDioramaSoundscape('santorini');
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

// Unlock audio gracefully on first user gesture
const unlockAudioOnce = () => {
  soundscape.unlock();
  window.removeEventListener('pointerdown', unlockAudioOnce);
  window.removeEventListener('keydown', unlockAudioOnce);
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
window.addEventListener('keydown', unlockAudioOnce, { passive: true });

async function initWorld() {
  const res = await fetch(`${import.meta.env.BASE_URL}santorini_gis.json`);
  const gisData = await res.json();

  const mapBounds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };
  BOUNDARY_UNIFORMS.uMapBounds.value.set(mapBounds.minX, mapBounds.maxX, mapBounds.minZ, mapBounds.maxZ);
  BOUNDARY_UNIFORMS.uEdgeFadeWidth.value = 128.0;

  const spatialMask = buildSpatialMask(gisData);
  const terrain = buildSantoriniTerrainAndWater(scene, gisData, spatialMask);
  buildBuildingContactAO(gisData, getGroundHeight);
  const architecture = buildSantoriniArchitecture(scene, gisData);
  const vegetation = buildSantoriniVegetation(scene, gisData, spatialMask);
  const props = buildSantoriniProps(scene, gisData, spatialMask);

  const elevReliefUnits = gisData.meta?.elevation
    ? (gisData.meta.elevation.maxElevM - gisData.meta.elevation.minElevM) / 6.0
    : 55;
  const clouds = buildDriftingClouds(scene, mapBounds, elevReliefUnits + 18);
  ensureSceneBoundaryFade(scene);
  const landmarkLayerEl = document.getElementById('landmark-layer');
  const landmarkLabels = createLandmarkLabels(landmarkLayerEl, spatialMask, gisData);

  // Curated Sea-Facing Caldera Camera Presets
  const makeIsoPreset = (x, z, zoom, yExtra = 2.0, customOffset = ISO_OFFSET) => {
    const gy = Math.max(SEA_WATER_Y, getGroundHeight(x, z));
    const target = new THREE.Vector3(x, gy + yExtra, z);
    return {
      target,
      pos: target.clone().add(customOffset),
      zoom,
    };
  };

  const CASTLE_OFFSET = new THREE.Vector3(-0.82, 0.62, 0.88).normalize().multiplyScalar(ISO_DIST);
  const BLUEDOME_OFFSET = new THREE.Vector3(-0.22, 0.64, 1.15).normalize().multiplyScalar(ISO_DIST);

  const CAMERA_PRESETS = {
    overview: makeIsoPreset(-52, 8, 0.72, -4.0),
    panorama: makeIsoPreset(-18, 12, 0.38, -4.0),
    bluedomes: makeIsoPreset(-41, -3, 2.05, 2.2, BLUEDOME_OFFSET),
    castle: makeIsoPreset(-84, 8, 1.55, 2.5, CASTLE_OFFSET),
    ammoudi: makeIsoPreset(-118, 16, 1.85, 1.5, CASTLE_OFFSET),
  };

  // Start immediately on the iconic sea-facing Oia Caldera overview!
  controls.target.copy(CAMERA_PRESETS.overview.target);
  camera.position.copy(CAMERA_PRESETS.overview.pos);
  camera.zoom = CAMERA_PRESETS.overview.zoom;
  camera.updateProjectionMatrix();
  controls.update();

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
    if (themeColorMeta) themeColorMeta.setAttribute('content', `#${state.skyBg.getHexString()}`);

    const fillScale = THREE.MathUtils.lerp(1.14, 0.46, shadowDepth);
    const sunBoost = THREE.MathUtils.lerp(0.90, 1.16, shadowDepth);
    sunLight.color.copy(state.sunColor);
    sunLight.intensity = state.sunIntensity * sunBoost;
    sunLight.position.copy(state.sunPos).multiplyScalar(1.4).add(sunLight.target.position);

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

    document.body.classList.toggle('theme-dusk', state.nightFactor > 0.36);
    document.body.classList.toggle('theme-winter', state.weights[3] > 0.5);

    terrain.updateSeason(state);
    vegetation.updateSeason(state);
  }
  applyAtmosphereState(atmosphere.state);

  // =========================================================================
  // 5. CAMERA PRESETS, STICKY PIKACHU FOLLOW & MOBILE MULTI-TOUCH UX
  // =========================================================================
  let activeCamMode = 'overview';
  let followPikachu = false;
  let camTransition = null;
  const prevWalkerPos = new THREE.Vector3();
  let hasPrevWalker = false;

  function syncCamButtons() {
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      const m = btn.dataset.cam;
      const on = m === 'walker' ? followPikachu : !followPikachu && activeCamMode === m;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  function setCameraMode(mode, instant = false) {
    if (mode === 'walker') {
      // Toggle sticky Pikachu follow when clicked again from UI (non-instant)
      if (!instant && followPikachu) {
        followPikachu = false;
        controls.enablePan = true;
        activeCamMode = 'free';
        syncCamButtons();
        return;
      }
      followPikachu = true;
      activeCamMode = 'walker';
      controls.enablePan = false;
      hasPrevWalker = false;
      const endTarget = props.walkerPosition.clone().add(new THREE.Vector3(0, 2.0, 0));
      const endPos = endTarget.clone().add(ISO_OFFSET);
      const endZoom = 1.32; // Spacious wide follow zoom per latest skill spec!
      syncCamButtons();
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
      return;
    }

    followPikachu = false;
    controls.enablePan = true;
    activeCamMode = mode;
    syncCamButtons();

    if (CAMERA_PRESETS[mode]) {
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

  // Immersive Mode + Browser Fullscreen sync
  let isImmersive = false;
  const btnImmersive = document.getElementById('btn-immersive');
  function applyImmersiveState(on) {
    isImmersive = Boolean(on);
    document.body.classList.toggle('immersive-mode', isImmersive);
    if (btnImmersive) {
      btnImmersive.classList.toggle('active', isImmersive);
      btnImmersive.setAttribute('aria-pressed', String(isImmersive));
    }
    if (isImmersive) closeDropdown();
  }

  let mobileUX = null;
  function toggleImmersive() {
    if (mobileUX?.toggleBrowserFullscreen) {
      mobileUX.toggleBrowserFullscreen(!isImmersive);
    } else {
      applyImmersiveState(!isImmersive);
    }
  }

  mobileUX = setupMobileUX({
    renderer,
    composer,
    camera,
    controls,
    baseFrustumHalfH: ISO_FRUSTUM_HALF_H,
    syncPostResolution,
    getMapBounds: () => mapBounds,
    onFocusPoint(pt) {
      followPikachu = false;
      controls.enablePan = true;
      activeCamMode = 'free';
      syncCamButtons();
      const target = new THREE.Vector3(pt.x, getGroundHeight(pt.x, pt.z) + 1.5, pt.z);
      const offset = camera.position.clone().sub(controls.target);
      const nextZoom = camera.zoom >= 2.25 ? CAMERA_PRESETS.overview.zoom : Math.min(3.2, camera.zoom * 1.48);
      camTransition = {
        startPos: camera.position.clone(),
        startTarget: controls.target.clone(),
        startZoom: camera.zoom,
        endPos: target.clone().add(offset),
        endTarget: target,
        endZoom: nextZoom,
        t: 0,
      };
    },
    onResetOverview: () => setCameraMode('overview'),
    onToggleImmersive: toggleImmersive,
    onSyncImmersiveState: applyImmersiveState,
  });

  // =========================================================================
  // 6. UNIFIED BORDERLESS LIQUID GLASS UI & STUDIO SOUNDSCAPE CONTROLS
  // =========================================================================
  const btnMenu = document.getElementById('btn-menu');
  const dropdown = document.getElementById('settings-dropdown');
  const menuRoot = document.getElementById('menu-root');
  const titleWrap = document.getElementById('title-wrap');
  const timeSlider = document.getElementById('time-slider');
  const timeReadout = document.getElementById('slider-time-readout');
  const btnPlayTime = document.getElementById('btn-play-time');
  const btnTilt = document.getElementById('btn-tiltshift');
  const btnLabels = document.getElementById('btn-labels');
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

  let autoCycleTime = false;
  let tiltEnabled = false;
  btnTilt?.classList.remove('active');
  let labelsEnabled = true;

  function closeDropdown() {
    dropdown?.classList.remove('open');
    btnMenu?.setAttribute('aria-expanded', 'false');
  }
  btnMenu?.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = !dropdown.classList.contains('open');
    dropdown.classList.toggle('open', next);
    btnMenu.setAttribute('aria-expanded', String(next));
  });
  document.addEventListener('click', (e) => {
    if (menuRoot && !menuRoot.contains(e.target)) closeDropdown();
  });
  btnImmersive?.addEventListener('click', toggleImmersive);

  // Auto-hide bottom English title after 3 seconds of idle
  let titleTimer = null;
  function pokeTitle() {
    if (!titleWrap) return;
    titleWrap.classList.remove('idle-hidden');
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => titleWrap.classList.add('idle-hidden'), 3000);
  }
  pokeTitle();
  for (const ev of ['pointerdown', 'wheel', 'keydown']) {
    window.addEventListener(ev, pokeTitle, { passive: true });
  }

  function selectStyle(styleKey) {
    if (!STYLE_META[styleKey]) return;
    atmosphere.setStyle(styleKey);
    document.body.classList.remove('style-pastel', 'style-maquette', 'style-painterly', 'style-postcard', 'style-storybook-soft', 'style-storybook', 'style-storybook-fine');
    document.body.classList.add(`style-${styleKey}`);
    document.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('active', b.dataset.style === styleKey));
    pokeTitle();
  }

  function selectSeason(seasonKey) {
    atmosphere.setSeason(seasonKey);
    document.querySelectorAll('[data-season]').forEach((b) => b.classList.toggle('active', b.dataset.season === seasonKey));
    pokeTitle();
  }

  function syncTimeDisplay() {
    const h = atmosphere.hour;
    if (timeReadout) timeReadout.textContent = formatClock(h);
    if (timeSlider && document.activeElement !== timeSlider) {
      timeSlider.value = h.toFixed(2);
    }
    document.querySelectorAll('.time-chip').forEach((chip) => {
      const targetH = parseFloat(chip.dataset.hour);
      chip.classList.toggle('active', Math.abs(h - targetH) < 0.75);
    });
  }
  syncTimeDisplay();

  document.querySelectorAll('[data-style]').forEach((btn) =>
    btn.addEventListener('click', () => selectStyle(btn.dataset.style))
  );
  document.querySelectorAll('[data-season]').forEach((btn) =>
    btn.addEventListener('click', () => selectSeason(btn.dataset.season))
  );
  document.querySelectorAll('[data-cam]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setCameraMode(btn.dataset.cam);
      closeDropdown();
    })
  );
  document.querySelectorAll('.time-chip').forEach((chip) =>
    chip.addEventListener('click', () => {
      autoCycleTime = false;
      if (btnPlayTime) btnPlayTime.textContent = '▶';
      atmosphere.setHour(parseFloat(chip.dataset.hour), false);
      syncTimeDisplay();
    })
  );
  timeSlider?.addEventListener('input', () => {
    autoCycleTime = false;
    if (btnPlayTime) btnPlayTime.textContent = '▶';
    atmosphere.setHour(parseFloat(timeSlider.value), true);
    applyAtmosphereState(atmosphere.state);
    syncTimeDisplay();
  });
  btnPlayTime?.addEventListener('click', () => {
    autoCycleTime = !autoCycleTime;
    btnPlayTime.textContent = autoCycleTime ? '❚❚' : '▶';
  });

  btnTilt?.addEventListener('click', () => {
    tiltEnabled = !tiltEnabled;
    tiltShiftH.enabled = tiltEnabled;
    tiltShiftV.enabled = tiltEnabled;
    tiltShiftH.uniforms.uEnabled.value = tiltEnabled ? 1.0 : 0.0;
    tiltShiftV.uniforms.uEnabled.value = tiltEnabled ? 1.0 : 0.0;
    btnTilt.classList.toggle('active', tiltEnabled);
  });
  btnLabels?.addEventListener('click', () => {
    labelsEnabled = !labelsEnabled;
    landmarkLabels.setVisible(labelsEnabled);
    btnLabels.classList.toggle('active', labelsEnabled);
  });

  // Studio Soundscape buttons
  function syncAudioUI() {
    if (btnSound) {
      btnSound.classList.toggle('muted', !soundscape.enabled);
      btnSound.setAttribute('aria-pressed', String(soundscape.enabled));
    }
    btnBgm?.classList.toggle('active', soundscape.bgmEnabled);
    btnAmbience?.classList.toggle('active', soundscape.ambienceEnabled);
  }
  btnSound?.addEventListener('click', () => {
    soundscape.setEnabled(!soundscape.enabled);
    syncAudioUI();
  });
  btnBgm?.addEventListener('click', () => {
    soundscape.setBgmEnabled(!soundscape.bgmEnabled);
    syncAudioUI();
  });
  btnAmbience?.addEventListener('click', () => {
    soundscape.setAmbienceEnabled(!soundscape.ambienceEnabled);
    syncAudioUI();
  });
  syncAudioUI();

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'h' || (e.key === 'Escape' && isImmersive)) toggleImmersive();
    else if (e.key === 'Escape') closeDropdown();
    else if (k === 't') btnTilt?.click();
    else if (k === 'l') btnLabels?.click();
    else if (k === 'm') btnSound?.click();
  });

  // =========================================================================
  // 7. ANIMATION LOOP
  // =========================================================================
  const timer = new THREE.Timer();
  timer.connect(document);
  const walkerDelta = new THREE.Vector3();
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

    terrain.updateWater(elapsed, atmosphere.state);
    architecture.update(dt, atmosphere.state);
    vegetation.updateParticles(dt, elapsed, atmosphere.state.weights[3], controls.target);
    props.update(dt, elapsed, atmosphere.state);
    clouds.update(dt, elapsed, atmosphere.state);
    soundscape.update(elapsed, atmosphere.state);

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt * 1.5);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      if (followPikachu) {
        camTransition.endTarget.copy(props.walkerPosition).add(new THREE.Vector3(0, 2.0, 0));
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
    } else if (followPikachu) {
      if (hasPrevWalker) {
        walkerDelta.subVectors(props.walkerPosition, prevWalkerPos);
        camera.position.add(walkerDelta);
        controls.target.add(walkerDelta);
      }
      prevWalkerPos.copy(props.walkerPosition);
      hasPrevWalker = true;
    }

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, mapBounds.minX + 95, mapBounds.maxX - 95);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, mapBounds.minZ + 80, mapBounds.maxZ - 80);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0, elevReliefUnits + 14);

    // Dynamic texel-snapped 4096px volcanic cliff shadow frustum
    const snapX = Math.round(controls.target.x / 6) * 6;
    const snapZ = Math.round(controls.target.z / 6) * 6;
    const snapY = Math.round(controls.target.y / 6) * 6;
    if (
      sunLight.target.position.x !== snapX ||
      sunLight.target.position.z !== snapZ ||
      sunLight.target.position.y !== snapY
    ) {
      sunLight.target.position.set(snapX, snapY, snapZ);
      sunLight.position.copy(atmosphere.state.sunPos).multiplyScalar(1.4).add(sunLight.target.position);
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
  requestAnimationFrame(() => requestAnimationFrame(revealJourney));

  window.__SANTORINI_DIORAMA__ = {
    selectStyle,
    selectSeason,
    setHour: (h) => {
      atmosphere.setHour(h, true);
      applyAtmosphereState(atmosphere.state);
      syncTimeDisplay();
    },
    setCameraMode,
    setView: (x, z, zoom = 2.0, offsetDir = [-0.46, 0.74, 1.08], yExtra = 1.5) => {
      followPikachu = false;
      controls.enablePan = true;
      camTransition = null;
      const gy = Math.max(SEA_WATER_Y, getGroundHeight(x, z));
      const target = new THREE.Vector3(x, gy + yExtra, z);
      const off = new THREE.Vector3(offsetDir[0], offsetDir[1], offsetDir[2]).normalize().multiplyScalar(ISO_DIST);
      controls.target.copy(target);
      camera.position.copy(target).add(off);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      controls.update();
    },
    getDrawCalls: () => renderer.info.render.calls,
    getStats: () => ({
      ...architecture.stats,
      ...vegetation.stats,
      lamps: props.lampCount,
      boats: props.boatCount,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
  };
}

initWorld().catch((err) => {
  console.error('Failed to bootstrap Santorini 3D miniature:', err);
});
