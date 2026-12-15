import * as THREE from 'three';

/**
 * Misfat Al Abriyeen, Oman 3-Axis Atmosphere Controller:
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine
 *   2. Season     : spring | summer | autumn | winter
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) with Western Hajar sunlight & lantern night
 */

export const STYLE_META = {
  pastel: {
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'MISFAT AL ABRIYEEN · OMAN',
    enSub: '柔彩荒漠绿洲 · 阿曼米斯法特古村 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'MISFAT MAQUETTE',
    enSub: '暖木白模展台 · 阿曼米斯法特古村 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘绿洲',
    enTitle: 'MISFAT AL ABRIYEEN · OMAN',
    enSub: '悬崖泥砖与法拉吉椰林 · 米斯法特 1:1 微缩',
    swatch: '#5fa4bd',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'MISFAT · JEBEL SHAMS',
    enSub: '阿拉伯暖金明信片 · 米斯法特 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'MISFAT · WATERCOLOR',
    enSub: '低饱和柔雾水彩 · 米斯法特 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'MISFAT · STORYBOOK',
    enSub: '明快暖阳绘本 · 米斯法特 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'MISFAT AL ABRIYEEN · OMAN',
    enSub: '细腻手绘绘本 · 阿曼米斯法特古村 1:1 微缩',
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
  cliffDark: C('#744a34'),
  cliffMid: C('#a46c48'),
  cliffRidge: C('#c89668'),
  buildingWall: C('#d69e72'),
  buildingRoof: C('#b8845a'),
  buildingAccent: C('#c68252'),
  curbColor: C('#d8c4a8'),
  roadColor: C('#8a7a6a'),
  bridgeDeck: C('#c8b092'),
  trunkColor: C('#6e523b'),
  snowTint: C('#f8f6f0'),
  daySkyTint: C('#e8d8c0'),
  trees: {
    birch: {
      spring: ['#4a8e42', '#5aa04c', '#3e8038', '#68ae56', '#367432'],
      summer: ['#3e7c38', '#4c8e42', '#346e30', '#589c4c', '#2e622a'],
      autumn: ['#52863a', '#649442', '#447832', '#74a24c', '#3c6a2c'],
      winter: ['#3e7438', '#4a8240', '#346630', '#568e4a', '#2e5a2a'],
    },
    heather: {
      spring: ['#6a8e4c', '#789c56', '#5c8042', '#84a862'],
      summer: ['#5c8244', '#6a904e', '#4e743a', '#769c58'],
      autumn: ['#828644', '#92944e', '#72783c', '#9ea058'],
      winter: ['#687846', '#748450', '#5c6c3e', '#80905a'],
    },
    evergreen: {
      spring: ['#387638', '#448442', '#2e682e'],
      summer: ['#326e32', '#3e7c3c', '#286028'],
      autumn: ['#3a7234', '#46803e', '#30642c'],
      winter: ['#346834', '#40763e', '#2a5a2c'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#e8dfd0'),
      grassLight: C('#66a24c'),
      grassMid: C('#54903e'),
      grassDark: C('#427c32'),
      pathColor: C('#d8c4a6'),
      waterShore: C('#7ed6c8'),
      waterShallow: C('#2ea89a'),
      waterDeep: C('#166862'),
      waterFoam: C('#e6faf6'),
      particleColor: C('#f6e8d4'),
      particleAlpha: 0.25,
    },
    summer: {
      skyBg: C('#ecdec6'),
      grassLight: C('#589442'),
      grassMid: C('#468236'),
      grassDark: C('#36702a'),
      pathColor: C('#dcc8aa'),
      waterShore: C('#84dcd0'),
      waterShallow: C('#32b2a2'),
      waterDeep: C('#186e66'),
      waterFoam: C('#eafcf8'),
      particleColor: C('#fff2d4'),
      particleAlpha: 0.20,
    },
    autumn: {
      skyBg: C('#e6d4bc'),
      grassLight: C('#6e9644'),
      grassMid: C('#5c8438'),
      grassDark: C('#4a702c'),
      pathColor: C('#d6c0a0'),
      waterShore: C('#78ccc0'),
      waterShallow: C('#289c8e'),
      waterDeep: C('#14605a'),
      waterFoam: C('#e4f5f0'),
      particleColor: C('#ecc284'),
      particleAlpha: 0.35,
    },
    winter: {
      skyBg: C('#dce2e6'),
      grassLight: C('#5c8c4a'),
      grassMid: C('#4a7a3c'),
      grassDark: C('#3a682e'),
      pathColor: C('#d4cab8'),
      waterShore: C('#74c2bc'),
      waterShallow: C('#248c84'),
      waterDeep: C('#125452'),
      waterFoam: C('#dcf0ee'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.45,
    },
  },
};

export const STYLE_CONFIGS = {
  pastel: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.0,
    chromaBoost: 0.94,
  }),
  maquette: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.0,
    chromaBoost: 0.82,
    buildingWall: C('#ebe2d2'),
    buildingRoof: C('#c8bca8'),
  }),
  painterly: PAINTERLY_BASE,
  postcard: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.0,
    chromaBoost: 1.04,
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
  { h: 0.0,  skyTint: C('#14243c'), sunColor: C('#a8d0ff'), sunInt: 0.78, hemiSky: C('#4a7bb5'), hemiGnd: C('#283448'), hemiInt: 0.86, ambCol: C('#345d94'), ambInt: 0.34, night: 1.0,  surfaceMul: 0.76 },
  { h: 4.5,  skyTint: C('#1c3050'), sunColor: C('#b4d8ff'), sunInt: 0.82, hemiSky: C('#5486c2'), hemiGnd: C('#2e3c54'), hemiInt: 0.88, ambCol: C('#3c68a2'), ambInt: 0.35, night: 0.92, surfaceMul: 0.79 },
  { h: 6.4,  skyTint: C('#f0c4ae'), sunColor: C('#ffc088'), sunInt: 2.05, hemiSky: C('#ecd2c8'), hemiGnd: C('#7a6c5e'), hemiInt: 1.16, ambCol: C('#dec8be'), ambInt: 0.32, night: 0.22, surfaceMul: 0.94 },
  { h: 8.8,  skyTint: C('#e8dfd0'), sunColor: C('#fff2d6'), sunInt: 2.58, hemiSky: C('#f6efe2'), hemiGnd: C('#88745e'), hemiInt: 1.28, ambCol: C('#e6dccb'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#ecdec6'), sunColor: C('#fff4dc'), sunInt: 2.74, hemiSky: C('#f8f0e2'), hemiGnd: C('#8e7860'), hemiInt: 1.32, ambCol: C('#eae0ce'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.04 },
  { h: 16.2, skyTint: C('#e6d4bc'), sunColor: C('#ffda9e'), sunInt: 2.58, hemiSky: C('#f4e6d0'), hemiGnd: C('#866e56'), hemiInt: 1.26, ambCol: C('#e4d6c0'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.02 },
  { h: 18.0, skyTint: C('#e6a888'), sunColor: C('#ff9654'), sunInt: 2.08, hemiSky: C('#e2b6a8'), hemiGnd: C('#6e5c56'), hemiInt: 1.10, ambCol: C('#d6aca0'), ambInt: 0.34, night: 0.36, surfaceMul: 0.91 },
  { h: 19.3, skyTint: C('#2a4876'), sunColor: C('#c2cbe4'), sunInt: 1.02, hemiSky: C('#5e88c2'), hemiGnd: C('#2e4462'), hemiInt: 0.92, ambCol: C('#4a72aa'), ambInt: 0.36, night: 0.85, surfaceMul: 0.81 },
  { h: 21.1, skyTint: C('#162844'), sunColor: C('#acd2ff'), sunInt: 0.80, hemiSky: C('#4d7fb8'), hemiGnd: C('#243852'), hemiInt: 0.86, ambCol: C('#366098'), ambInt: 0.34, night: 1.0,  surfaceMul: 0.76 },
  { h: 24.0, skyTint: C('#14243c'), sunColor: C('#a8d0ff'), sunInt: 0.78, hemiSky: C('#4a7bb5'), hemiGnd: C('#283448'), hemiInt: 0.86, ambCol: C('#345d94'), ambInt: 0.34, night: 1.0,  surfaceMul: 0.76 },
];

export function formatClock(hourFloat) {
  const wrapped = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createAtmosphereController(
  initialStyle = 'storybook_fine',
  initialSeason = 'autumn',
  initialHour = 16.2
) {
  let activeStyleKey = STYLE_CONFIGS[initialStyle] ? initialStyle : 'storybook_fine';
  let activeSeasonKey = SEASON_META[initialSeason] ? initialSeason : 'autumn';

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
    sunIntensity: 2.55,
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
    particleAlpha: 0.3,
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
  const nightWaterDark = new THREE.Color('#123a3a');
  const nightGrassTint = new THREE.Color('#1e3a42');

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
      blended.sunIntensity *= 1 - winter * 0.10;
      blended.hemiIntensity += winter * 0.10;
    }

    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6);
      const azimuth = Math.PI * dayFrac;
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 195;
      const sx = Math.cos(azimuth) * dist * (0.68 + 0.32 * (1 - elev));
      const sy = 36 + elev * 138;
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
      blended.grassLight.lerp(nightGrassTint, night * 0.45);
      blended.grassMid.lerp(nightGrassTint, night * 0.48);
      blended.grassDark.lerp(nightGrassTint, night * 0.50);
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul);
      blended.waterShore.lerp(nightWaterDark, night * 0.50);
      blended.waterShallow.lerp(nightWaterDark, night * 0.56);
      blended.waterDeep.lerp(new THREE.Color('#0a2224'), night * 0.60);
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
