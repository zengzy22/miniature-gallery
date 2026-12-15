import * as THREE from 'three';

/**
 * Baoshan Stone City, Yunnan 3-Axis Atmosphere Controller:
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine
 *   2. Season     : spring | summer | autumn (golden Naxi terraces!) | winter (Jade Dragon highland snow!)
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) with Jinsha River canyon sunlight & lantern night
 */

export const STYLE_META = {
  pastel: {
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'BAOSHAN STONE CITY · YUNNAN',
    enSub: '柔彩峡谷石城 · 云南丽江宝山石头城 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'BAOSHAN MAQUETTE',
    enSub: '暖木白模展台 · 云南丽江宝山石头城 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘峡谷',
    enTitle: 'BAOSHAN STONE CITY · YUNNAN',
    enSub: '金沙江与蘑菇巨石古寨 · 宝山石头城 1:1 微缩',
    swatch: '#5fa4bd',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'BAOSHAN · JINSHA GORGE',
    enSub: '滇西北暖金明信片 · 宝山石头城 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'BAOSHAN · WATERCOLOR',
    enSub: '低饱和柔雾水彩 · 宝山石头城 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'BAOSHAN · STORYBOOK',
    enSub: '明快暖阳绘本 · 宝山石头城 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'BAOSHAN STONE CITY · YUNNAN',
    enSub: '细腻手绘绘本 · 云南丽江宝山石头城 1:1 微缩',
    swatch: '#76cc68',
    bodyClass: 'style-storybook-fine',
  },
};

export const SEASON_META = {
  spring: { name: '春', dotColor: '#8ec89e', weights: [1, 0, 0, 0] },
  summer: { name: '夏', dotColor: '#69c275', weights: [0, 1, 0, 0] },
  autumn: { name: '秋', dotColor: '#dfa046', weights: [0, 0, 1, 0] },
  winter: { name: '冬', dotColor: '#9ed2f7', weights: [0, 0, 0, 1] },
};

const C = (hex) => new THREE.Color(hex);

function cloneStyleConfig(base, overrides = {}) {
  const seasons = {};
  for (const sKey of ['spring', 'summer', 'autumn', 'winter']) {
    const src = base.seasons[sKey];
    const ov = overrides.seasons?.[sKey] || {};
    seasons[sKey] = {
      skyBg: (ov.skyBg || src.skyBg).clone(),
      grassLight: (ov.grassLight || src.grassLight).clone(),
      grassMid: (ov.grassMid || src.grassMid).clone(),
      grassDark: (ov.grassDark || src.grassDark).clone(),
      pathColor: (ov.pathColor || src.pathColor).clone(),
      waterShore: (ov.waterShore || src.waterShore).clone(),
      waterShallow: (ov.waterShallow || src.waterShallow).clone(),
      waterDeep: (ov.waterDeep || src.waterDeep).clone(),
      waterFoam: (ov.waterFoam || src.waterFoam).clone(),
      particleColor: (ov.particleColor || src.particleColor).clone(),
      particleAlpha: ov.particleAlpha ?? src.particleAlpha,
    };
  }
  return {
    ...base,
    ...overrides,
    cliffDark: (overrides.cliffDark || base.cliffDark).clone(),
    cliffMid: (overrides.cliffMid || base.cliffMid).clone(),
    cliffRidge: (overrides.cliffRidge || base.cliffRidge).clone(),
    buildingWall: (overrides.buildingWall || base.buildingWall).clone(),
    buildingRoof: (overrides.buildingRoof || base.buildingRoof).clone(),
    buildingAccent: (overrides.buildingAccent || base.buildingAccent).clone(),
    curbColor: (overrides.curbColor || base.curbColor).clone(),
    roadColor: (overrides.roadColor || base.roadColor).clone(),
    bridgeDeck: (overrides.bridgeDeck || base.bridgeDeck).clone(),
    trunkColor: (overrides.trunkColor || base.trunkColor).clone(),
    snowTint: (overrides.snowTint || base.snowTint).clone(),
    daySkyTint: (overrides.daySkyTint || base.daySkyTint).clone(),
    seasons,
    trees: overrides.trees || base.trees,
  };
}

const PAINTERLY_BASE = {
  gouacheStrength: 0.0,
  chromaBoost: 1.0,
  brushAmp: 0.0,
  edgeShift: 0.0,
  edgeFreq: 1.0,
  exposureMul: 1.05,
  cliffDark: C('#5c5854'),
  cliffMid: C('#7a7268'),
  cliffRidge: C('#9a9082'),
  buildingWall: C('#d8c4a8'),
  buildingRoof: C('#4a525a'),
  buildingAccent: C('#b86842'),
  curbColor: C('#d4cab8'),
  roadColor: C('#847c72'),
  bridgeDeck: C('#cfc6b8'),
  trunkColor: C('#6e5848'),
  snowTint: C('#f6fbff'),
  daySkyTint: C('#cce4f2'),
  trees: {
    birch: {
      spring: ['#74a45e', '#86b46c', '#e89ab0', '#92be76', '#669452'],
      summer: ['#5c924e', '#6ea25c', '#508444', '#7ab066', '#48783e'],
      autumn: ['#e6a83c', '#d87634', '#f0c24e', '#c86430', '#c4943e'],
      winter: ['#cfdce6', '#dde8f0', '#bfcedb', '#e8f1f7', '#b2c3d2'],
    },
    heather: {
      spring: ['#6a8e58', '#789c64', '#5c804c', '#84a870'],
      summer: ['#5a824c', '#689058', '#4e7442', '#749c64'],
      autumn: ['#c8823c', '#b46238', '#d89c46', '#9e683e'],
      winter: ['#d8e2ec', '#e5edf4', '#cad6e2', '#eef4f8'],
    },
    evergreen: {
      spring: ['#3b664c', '#487458', '#325a42'],
      summer: ['#345e46', '#406c52', '#2b523c'],
      autumn: ['#3e5e4a', '#4a6a56', '#355240'],
      winter: ['#4e7278', '#5c8086', '#42646a'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#c8e2f0'),
      grassLight: C('#82a666'),
      grassMid: C('#709456'),
      grassDark: C('#5e8248'),
      pathColor: C('#d8cfc0'),
      waterShore: C('#8ed4c4'),
      waterShallow: C('#3ca28e'),
      waterDeep: C('#1c685c'),
      waterFoam: C('#f2fbf8'),
      particleColor: C('#f4d8e2'),
      particleAlpha: 0.42,
    },
    summer: {
      skyBg: C('#bee0f0'),
      grassLight: C('#729e5a'),
      grassMid: C('#628c4c'),
      grassDark: C('#527a3e'),
      pathColor: C('#dcd3c4'),
      waterShore: C('#86d8c6'),
      waterShallow: C('#34a08c'),
      waterDeep: C('#186458'),
      waterFoam: C('#f5fcf9'),
      particleColor: C('#fff6d6'),
      particleAlpha: 0.24,
    },
    autumn: {
      skyBg: C('#dce0d4'),
      grassLight: C('#8ea05a'),
      grassMid: C('#74884a'),
      grassDark: C('#5a6e3e'),
      pathColor: C('#d6cbb8'),
      waterShore: C('#88c4b8'),
      waterShallow: C('#3c8e80'),
      waterDeep: C('#1c5a52'),
      waterFoam: C('#f2f4ee'),
      particleColor: C('#eda246'),
      particleAlpha: 0.72,
    },
    winter: {
      skyBg: C('#c8dced'),
      grassLight: C('#f4f8fc'),
      grassMid: C('#e6eef6'),
      grassDark: C('#d4e0ec'),
      pathColor: C('#e8eef4'),
      waterShore: C('#a0d0d4'),
      waterShallow: C('#4c929c'),
      waterDeep: C('#225866'),
      waterFoam: C('#ffffff'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.94,
    },
  },
};

export const STYLE_CONFIGS = {
  pastel: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.0,
    chromaBoost: 0.94,
    cliffDark: C('#6e6a78'),
    cliffMid: C('#868290'),
    cliffRidge: C('#a4a0ae'),
  }),
  maquette: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.0,
    chromaBoost: 0.82,
    cliffDark: C('#8d867a'),
    cliffMid: C('#a69e90'),
    cliffRidge: C('#bfb7a8'),
    buildingWall: C('#ebe2d2'),
    buildingRoof: C('#7e7568'),
  }),
  painterly: PAINTERLY_BASE,
  postcard: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.0,
    chromaBoost: 1.04,
    cliffDark: C('#5a544e'),
    cliffMid: C('#766e64'),
    cliffRidge: C('#968c7e'),
  }),
  storybook_soft: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 0.88,
    brushAmp: 0.72,
    edgeShift: 0.65,
    edgeFreq: 1.0,
  }),
  storybook: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.06,
    brushAmp: 0.78,
    edgeShift: 0.72,
    edgeFreq: 1.15,
  }),
  storybook_fine: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
  }),
};

const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#142848'), sunColor: C('#a8d0ff'), sunInt: 0.78, hemiSky: C('#4a7bb5'), hemiGnd: C('#203958'), hemiInt: 0.86, ambCol: C('#345d94'), ambInt: 0.34, night: 1.0,  surfaceMul: 0.76 },
  { h: 4.5,  skyTint: C('#1a335a'), sunColor: C('#b4d8ff'), sunInt: 0.82, hemiSky: C('#5486c2'), hemiGnd: C('#254264'), hemiInt: 0.88, ambCol: C('#3c68a2'), ambInt: 0.35, night: 0.92, surfaceMul: 0.79 },
  { h: 6.4,  skyTint: C('#f0c8be'), sunColor: C('#ffc490'), sunInt: 1.98, hemiSky: C('#e5d2dc'), hemiGnd: C('#6b7e76'), hemiInt: 1.15, ambCol: C('#d8cad4'), ambInt: 0.32, night: 0.24, surfaceMul: 0.94 },
  { h: 8.8,  skyTint: C('#cce6f4'), sunColor: C('#fff3d8'), sunInt: 2.52, hemiSky: C('#e8f5ff'), hemiGnd: C('#748d7e'), hemiInt: 1.28, ambCol: C('#d4e8f4'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#cee6f5'), sunColor: C('#fff6de'), sunInt: 2.66, hemiSky: C('#eef7ff'), hemiGnd: C('#789082'), hemiInt: 1.32, ambCol: C('#d8eaf5'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.04 },
  { h: 15.6, skyTint: C('#e4e2d6'), sunColor: C('#ffe3b2'), sunInt: 2.52, hemiSky: C('#f2ebd8'), hemiGnd: C('#848c76'), hemiInt: 1.26, ambCol: C('#e4dfd0'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.02 },
  { h: 17.9, skyTint: C('#e8b49e'), sunColor: C('#ff9e60'), sunInt: 2.08, hemiSky: C('#dfb8c6'), hemiGnd: C('#666872'), hemiInt: 1.10, ambCol: C('#d4b0be'), ambInt: 0.34, night: 0.36, surfaceMul: 0.91 },
  { h: 19.3, skyTint: C('#2b4f82'), sunColor: C('#c2cbe4'), sunInt: 1.02, hemiSky: C('#5e88c2'), hemiGnd: C('#2e486a'), hemiInt: 0.92, ambCol: C('#4a72aa'), ambInt: 0.36, night: 0.85, surfaceMul: 0.81 },
  { h: 21.1, skyTint: C('#162c4e'), sunColor: C('#acd2ff'), sunInt: 0.80, hemiSky: C('#4d7fb8'), hemiGnd: C('#223c5c'), hemiInt: 0.86, ambCol: C('#366098'), ambInt: 0.34, night: 1.0,  surfaceMul: 0.76 },
  { h: 24.0, skyTint: C('#142848'), sunColor: C('#a8d0ff'), sunInt: 0.78, hemiSky: C('#4a7bb5'), hemiGnd: C('#203958'), hemiInt: 0.86, ambCol: C('#345d94'), ambInt: 0.34, night: 1.0,  surfaceMul: 0.76 },
];

export function formatClock(hourFloat) {
  const wrapped = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createAtmosphereController(
  initialStyle = 'storybook_fine',
  initialSeason = 'spring',
  initialHour = 10.6
) {
  let activeStyleKey = STYLE_CONFIGS[initialStyle] ? initialStyle : 'storybook_fine';
  let activeSeasonKey = SEASON_META[initialSeason] ? initialSeason : 'spring';

  const weights = [...SEASON_META[activeSeasonKey].weights];
  let targetWeights = [...SEASON_META[activeSeasonKey].weights];

  let fromStyleKey = activeStyleKey;
  let toStyleKey = activeStyleKey;
  let styleT = 1.0;

  let currentHour = initialHour;
  let targetHour = initialHour;

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const blended = {
    styleKey: activeStyleKey,
    fromStyleKey: activeStyleKey,
    toStyleKey: activeStyleKey,
    styleT: 1.0,
    weights,
    hour: initialHour,
    nightFactor: 0.0,
    isDarkUI: false,
    skyBg: new THREE.Color(),
    fogColor: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunIntensity: 2.45,
    sunPos: new THREE.Vector3(),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1.25,
    ambientColor: new THREE.Color(),
    ambientIntensity: 0.34,
    exposure: 1.05,
    grassLight: new THREE.Color(),
    grassMid: new THREE.Color(),
    grassDark: new THREE.Color(),
    pathColor: new THREE.Color(),
    waterShore: new THREE.Color(),
    waterShallow: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterFoam: new THREE.Color(),
    particleColor: new THREE.Color(),
    particleAlpha: 0.4,
    cliffDark: new THREE.Color(),
    cliffMid: new THREE.Color(),
    cliffRidge: new THREE.Color(),
    buildingWall: new THREE.Color(),
    buildingRoof: new THREE.Color(),
    buildingAccent: new THREE.Color(),
    curbColor: new THREE.Color(),
    roadColor: new THREE.Color(),
    bridgeDeck: new THREE.Color(),
    trunkColor: new THREE.Color(),
    snowTint: new THREE.Color(),
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
  };

  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const timeSky = new THREE.Color();
  const nightWaterDark = new THREE.Color('#143838');
  const nightGrassTint = new THREE.Color('#234154');

  function sampleSeasonColor(styleCfg, key, out) {
    const s0 = styleCfg.seasons.spring[key];
    const s1 = styleCfg.seasons.summer[key];
    const s2 = styleCfg.seasons.autumn[key];
    const s3 = styleCfg.seasons.winter[key];
    out.setRGB(
      s0.r * weights[0] + s1.r * weights[1] + s2.r * weights[2] + s3.r * weights[3],
      s0.g * weights[0] + s1.g * weights[1] + s2.g * weights[2] + s3.g * weights[3],
      s0.b * weights[0] + s1.b * weights[1] + s2.b * weights[2] + s3.b * weights[3]
    );
  }

  function sampleSeasonNum(styleCfg, key) {
    return (
      styleCfg.seasons.spring[key] * weights[0] +
      styleCfg.seasons.summer[key] * weights[1] +
      styleCfg.seasons.autumn[key] * weights[2] +
      styleCfg.seasons.winter[key] * weights[3]
    );
  }

  function sampleTimeKeyframes(h) {
    const wrapped = ((h % 24) + 24) % 24;
    let k0 = TIME_KEYFRAMES[0];
    let k1 = TIME_KEYFRAMES[TIME_KEYFRAMES.length - 1];
    for (let i = 0; i < TIME_KEYFRAMES.length - 1; i++) {
      if (wrapped >= TIME_KEYFRAMES[i].h && wrapped <= TIME_KEYFRAMES[i + 1].h) {
        k0 = TIME_KEYFRAMES[i];
        k1 = TIME_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.h - k0.h);
    const rawT = (wrapped - k0.h) / span;
    const t = rawT * rawT * (3 - 2 * rawT);
    return { k0, k1, t, wrapped };
  }

  function recompute() {
    const cfgA = STYLE_CONFIGS[fromStyleKey];
    const cfgB = STYLE_CONFIGS[toStyleKey];
    const st = styleT;

    const seasonColorKeys = [
      'skyBg', 'grassLight', 'grassMid', 'grassDark', 'pathColor',
      'waterShore', 'waterShallow', 'waterDeep', 'waterFoam', 'particleColor',
    ];
    for (const k of seasonColorKeys) {
      sampleSeasonColor(cfgA, k, tmpA);
      sampleSeasonColor(cfgB, k, tmpB);
      blended[k].copy(tmpA).lerp(tmpB, st);
    }

    const styleColorKeys = [
      'cliffDark', 'cliffMid', 'cliffRidge',
      'buildingWall', 'buildingRoof', 'buildingAccent',
      'curbColor', 'roadColor', 'bridgeDeck', 'trunkColor', 'snowTint',
    ];
    for (const k of styleColorKeys) {
      blended[k].copy(cfgA[k]).lerp(cfgB[k], st);
    }

    blended.gouacheStrength = THREE.MathUtils.lerp(cfgA.gouacheStrength ?? 0.0, cfgB.gouacheStrength ?? 0.0, st);
    blended.chromaBoost = THREE.MathUtils.lerp(cfgA.chromaBoost ?? 1.0, cfgB.chromaBoost ?? 1.0, st);
    blended.brushAmp = THREE.MathUtils.lerp(cfgA.brushAmp ?? 1.0, cfgB.brushAmp ?? 1.0, st);
    blended.edgeShift = THREE.MathUtils.lerp(cfgA.edgeShift ?? 1.0, cfgB.edgeShift ?? 1.0, st);
    blended.edgeFreq = THREE.MathUtils.lerp(cfgA.edgeFreq ?? 1.0, cfgB.edgeFreq ?? 1.0, st);
    blended.particleAlpha = THREE.MathUtils.lerp(
      sampleSeasonNum(cfgA, 'particleAlpha'),
      sampleSeasonNum(cfgB, 'particleAlpha'),
      st
    );

    const { k0, k1, t, wrapped } = sampleTimeKeyframes(currentHour);
    const night = THREE.MathUtils.lerp(k0.night, k1.night, t);
    const surfMul = THREE.MathUtils.lerp(k0.surfaceMul, k1.surfaceMul, t);

    timeSky.copy(k0.skyTint).lerp(k1.skyTint, t);
    blended.sunColor.copy(k0.sunColor).lerp(k1.sunColor, t);
    blended.hemiSky.copy(k0.hemiSky).lerp(k1.hemiSky, t);
    blended.hemiGround.copy(k0.hemiGnd).lerp(k1.hemiGnd, t);
    blended.ambientColor.copy(k0.ambCol).lerp(k1.ambCol, t);

    blended.sunIntensity = THREE.MathUtils.lerp(k0.sunInt, k1.sunInt, t);
    blended.hemiIntensity = THREE.MathUtils.lerp(k0.hemiInt, k1.hemiInt, t);
    blended.ambientIntensity = THREE.MathUtils.lerp(k0.ambInt, k1.ambInt, t);
    blended.nightFactor = night;
    blended.isDarkUI = night > 0.55;
    blended.hour = wrapped;

    const winter = weights[3];
    if (winter > 0.01) {
      blended.sunIntensity *= 1 - winter * 0.12;
      blended.hemiIntensity += winter * 0.12;
    }

    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6);
      const azimuth = Math.PI * dayFrac;
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 195;
      const sx = Math.cos(azimuth) * dist * (0.68 + 0.32 * (1 - elev));
      const sy = 34 + elev * 135;
      const sz = 54 + Math.sin(azimuth) * 86;
      blended.sunPos.set(sx, sy, sz);
    } else {
      blended.sunPos.set(-88, 118, 76);
    }

    const duskOrNightBlend = Math.min(
      1,
      night * 0.94 +
        (wrapped > 16.8 && wrapped < 19.3 ? 0.42 : 0) +
        (wrapped > 5.5 && wrapped < 7.2 ? 0.34 : 0)
    );
    blended.skyBg.lerp(timeSky, duskOrNightBlend);
    blended.fogColor.copy(blended.skyBg).lerp(timeSky, 0.35);

    if (night > 0.01) {
      blended.grassLight.lerp(nightGrassTint, night * (0.48 - winter * 0.18));
      blended.grassMid.lerp(nightGrassTint, night * (0.50 - winter * 0.18));
      blended.grassDark.lerp(nightGrassTint, night * (0.52 - winter * 0.18));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#6f829e'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.50);
      blended.waterShallow.lerp(nightWaterDark, night * 0.56);
      blended.waterDeep.lerp(new THREE.Color('#0c2426'), night * 0.60);
      blended.snowTint.lerp(new THREE.Color('#a9c4e6'), night * 0.34);
    }

    blended.exposure = THREE.MathUtils.lerp(cfgA.exposureMul, cfgB.exposureMul, st) * (1 - night * 0.04);
    blended.styleKey = activeStyleKey;
    blended.fromStyleKey = fromStyleKey;
    blended.toStyleKey = toStyleKey;
    blended.styleT = styleT;
  }

  recompute();

  return {
    get activeSeason() { return activeSeasonKey; },
    get activeStyle() { return activeStyleKey; },
    get hour() { return currentHour; },
    state: blended,
    setSeason(key) {
      if (!SEASON_META[key]) return false;
      activeSeasonKey = key;
      targetWeights = SEASON_META[key].weights;
      if (reducedMotion) {
        for (let i = 0; i < 4; i++) weights[i] = targetWeights[i];
        recompute();
      }
      return true;
    },
    setStyle(key) {
      if (!STYLE_CONFIGS[key]) return false;
      if (key === activeStyleKey) return false;
      fromStyleKey = toStyleKey;
      toStyleKey = key;
      activeStyleKey = key;
      styleT = reducedMotion ? 1.0 : 0.0;
      if (reducedMotion) recompute();
      return true;
    },
    setHour(h, instant = false) {
      const clamped = ((h % 24) + 24) % 24;
      targetHour = clamped;
      if (instant || reducedMotion) {
        currentHour = clamped;
        recompute();
      }
    },
    cycleSeason() {
      const order = ['spring', 'summer', 'autumn', 'winter'];
      const next = order[(order.indexOf(activeSeasonKey) + 1) % order.length];
      this.setSeason(next);
      return next;
    },
    update(dt) {
      let dirty = false;
      const alpha = reducedMotion ? 1 : 1 - Math.exp(-4.2 * Math.min(Math.max(dt, 0), 0.05));

      for (let i = 0; i < 4; i++) {
        const diff = targetWeights[i] - weights[i];
        if (Math.abs(diff) > 0.0005) {
          weights[i] += diff * alpha;
          dirty = true;
        } else if (weights[i] !== targetWeights[i]) {
          weights[i] = targetWeights[i];
          dirty = true;
        }
      }

      if (styleT < 1.0) {
        styleT = Math.min(1.0, styleT + (1.0 - styleT) * alpha * 1.15 + 0.002);
        if (styleT > 0.998) styleT = 1.0;
        dirty = true;
      }

      let dh = targetHour - currentHour;
      if (dh > 12) dh -= 24;
      if (dh < -12) dh += 24;
      if (Math.abs(dh) > 0.004) {
        currentHour = (((currentHour + dh * alpha * 1.6) % 24) + 24) % 24;
        dirty = true;
      } else if (currentHour !== targetHour) {
        currentHour = targetHour;
        dirty = true;
      }

      if (dirty) recompute();
      return dirty;
    },
  };
}
