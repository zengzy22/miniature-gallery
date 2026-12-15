import * as THREE from 'three';

/**
 * Decoupled 3-axis Atmosphere Controller for Shirakawa-go Ogimachi Village (白川乡 · 日本岐阜合掌村):
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine
 *   2. Season     : spring (sakura & flooded rice paddies) | summer (lush emerald valley)
 *                 | autumn (golden harvest & crimson maples) | winter (heavy snow & fairytale light-up!)
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) driving solar arc, moonlight, twilight tint,
 *                   shoji window illumination, and golden winter light-up glow pools!
 */

export const STYLE_META = {
  pastel: {
    id: 'pastel',
    name: '柔彩',
    enTitle: 'SHIRAKAWA-GO · GIFU',
    enSub: '柔彩合掌村 · 白川乡 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '白模',
    enTitle: 'SHIRAKAWA-GO MAQUETTE',
    enSub: '暖木白模展台 · 白川乡 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘',
    enTitle: 'SHIRAKAWA-GO · GIFU',
    enSub: '庄川谷清透手绘 · 白川乡 1:1 微缩',
    swatch: '#6ec458',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '明信片',
    enTitle: 'SHIRAKAWA-GO · 1995',
    enSub: '世界遗产明信片 · 白川乡 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'SHIRAKAWA-GO · WATERCOLOR',
    enSub: '低饱和柔雾水彩 · 白川乡 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'SHIRAKAWA-GO · STORYBOOK',
    enSub: '明快暖阳绘本 · 白川乡 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'SHIRAKAWA-GO · OGIMACHI',
    enSub: '细腻手绘童话村 · 白川乡 1:1 微缩',
    swatch: '#76cc68',
    bodyClass: 'style-storybook-fine',
  },
};

export const SEASON_META = {
  spring: { name: '春', dotColor: '#f29cb5', weights: [1, 0, 0, 0] },
  summer: { name: '夏', dotColor: '#69c255', weights: [0, 1, 0, 0] },
  autumn: { name: '秋', dotColor: '#dfa046', weights: [0, 0, 1, 0] },
  winter: { name: '冬', dotColor: '#9ed2f7', weights: [0, 0, 0, 1] },
};

const C = (hex) => new THREE.Color(hex);

function cloneStyleConfig(base, overrides) {
  return {
    ...base,
    ...overrides,
    trees: overrides.trees || base.trees,
    seasons: overrides.seasons || base.seasons,
  };
}

const PAINTERLY_BASE = {
  exposureMul: 1.05,
  gouacheStrength: 0.0,
  chromaBoost: 1.0,
  brushAmp: 1.0,
  edgeShift: 1.0,
  edgeFreq: 1.0,
  marbleLower: C('#f4ecd9'),
  marbleUpper: C('#e7dcc4'),
  marbleCap: C('#fbf6ea'),
  buildingWall: C('#efe6d4'),
  buildingRoof: C('#6a503c'),
  buildingAccent: C('#513b2b'),
  bronzeCorona: C('#c78d52'),
  curbColor: C('#e5dac6'),
  roadColor: C('#8d8980'),
  bridgeWood: C('#c59164'),
  trunkColor: C('#694f3c'),
  bankSand: C('#d8cfbe'),
  snowTint: C('#f9fcff'),
  daySkyTint: C('#cfeaf2'),
  trees: {
    deciduous: {
      spring: ['#7cc05b', '#91cc67', '#68b251', '#a2d874', '#5ba247'],
      summer: ['#5fa84d', '#74b95a', '#4f9943', '#84c465', '#468c3c'],
      autumn: ['#eb9b3c', '#d8553b', '#f5c74e', '#c84232', '#df7634', '#f0af42'],
      winter: ['#d8e5f0', '#e7f0f8', '#c8d9e8', '#f1f7fc', '#b9cee0'],
    },
    cherry: {
      spring: ['#fb9db4', '#ffb9ca', '#f287a3', '#ffd5df', '#f892ac'],
      summer: ['#7ec05a', '#92cb68', '#6cb250', '#87c462'],
      autumn: ['#ef9e44', '#da5a3f', '#f7ca56', '#cc4936'],
      winter: ['#eef4fa', '#f6fafe', '#e2ecf5', '#fbfdff'],
    },
    evergreen: {
      spring: ['#3d7d5e', '#498b6a', '#326d51', '#428363'],
      summer: ['#347456', '#408262', '#2b654a', '#3a7b5c'],
      autumn: ['#3b6f59', '#487d65', '#31604d', '#42765f'],
      winter: ['#4c7a92', '#5b8aa2', '#406c84', '#6393aa'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#c5e7e2'),
      grassLight: C('#99cf68'),
      grassMid: C('#86c05b'),
      grassDark: C('#72ae50'),
      pathColor: C('#ebe2cf'),
      waterShore: C('#8ee0dc'),
      waterShallow: C('#46bcd0'),
      waterDeep: C('#2388ac'),
      waterFoam: C('#f9fffd'),
      particleColor: C('#ffc9d8'),
      particleAlpha: 0.86,
    },
    summer: {
      skyBg: C('#bce4e4'),
      grassLight: C('#83c258'),
      grassMid: C('#70b24d'),
      grassDark: C('#5d9f43'),
      pathColor: C('#efe6d5'),
      waterShore: C('#86ded8'),
      waterShallow: C('#3eb5ca'),
      waterDeep: C('#1d80a4'),
      waterFoam: C('#fbfffe'),
      particleColor: C('#fff3a6'),
      particleAlpha: 0.42,
    },
    autumn: {
      skyBg: C('#edd9b4'),
      grassLight: C('#dfb95a'),
      grassMid: C('#cea44c'),
      grassDark: C('#b88d40'),
      pathColor: C('#efe2ca'),
      waterShore: C('#94d4d4'),
      waterShallow: C('#4faec2'),
      waterDeep: C('#287fa0'),
      waterFoam: C('#fbf7ed'),
      particleColor: C('#f08c3e'),
      particleAlpha: 0.88,
    },
    winter: {
      skyBg: C('#c6e0f2'),
      grassLight: C('#f8fcff'),
      grassMid: C('#ebf3fa'),
      grassDark: C('#dbe8f3'),
      pathColor: C('#f1f7fc'),
      waterShore: C('#d0eaf8'),
      waterShallow: C('#90cae8'),
      waterDeep: C('#64a6d4'),
      waterFoam: C('#ffffff'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.96,
    },
  },
};

// Base daylight surface & foliage palettes per Style × Season
export const STYLE_CONFIGS = {
  pastel: {
    exposureMul: 1.04,
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    marbleLower: C('#f5efe4'),
    marbleUpper: C('#e7dfd2'),
    marbleCap: C('#faf6ef'),
    buildingWall: C('#eee5d8'),
    buildingRoof: C('#7a6258'),
    buildingAccent: C('#634f49'),
    bronzeCorona: C('#c48c78'),
    curbColor: C('#e7e0d4'),
    roadColor: C('#84848e'),
    bridgeWood: C('#cfa088'),
    trunkColor: C('#826a62'),
    bankSand: C('#e0d6c4'),
    snowTint: C('#f4f7fc'),
    daySkyTint: C('#d6dff0'),
    trees: {
      deciduous: {
        spring: ['#8cb88a', '#9dc699', '#7ba87d', '#a9cfa2', '#739f79'],
        summer: ['#78aa80', '#89ba8d', '#699974', '#94c395', '#618f6d'],
        autumn: ['#dfa15a', '#d67458', '#e6bd68', '#c66652', '#ba945a'],
        winter: ['#c5cedb', '#d4dce6', '#b7c1d1', '#dce3ed', '#aeb9ca'],
      },
      cherry: {
        spring: ['#f4b5c6', '#f8cad6', '#ea9eb3', '#fae0e6', '#f0acc0'],
        summer: ['#95c192', '#a3cc9f', '#85b385', '#9cc698'],
        autumn: ['#e5ad63', '#db7d5a', '#eed078', '#cf7056'],
        winter: ['#dfdce8', '#eae7f2', '#d3d0df', '#f0edf6'],
      },
      evergreen: {
        spring: ['#568274', '#638f81', '#4c7669'],
        summer: ['#4d786b', '#5a8679', '#436b60'],
        autumn: ['#526f64', '#5f7c70', '#486359'],
        winter: ['#638088', '#708d95', '#58747c'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#b4d3c0'),
        grassLight: C('#78a47c'),
        grassMid: C('#6e9a73'),
        grassDark: C('#638e69'),
        pathColor: C('#f0e8dc'),
        waterShore: C('#bce0dc'),
        waterShallow: C('#84bcc8'),
        waterDeep: C('#5c8cb0'),
        waterFoam: C('#f4f9fa'),
        particleColor: C('#fad0dc'),
        particleAlpha: 0.85,
      },
      summer: {
        skyBg: C('#a4c9b6'),
        grassLight: C('#699870'),
        grassMid: C('#5f8e67'),
        grassDark: C('#55825e'),
        pathColor: C('#f3ede1'),
        waterShore: C('#b4dfd9'),
        waterShallow: C('#76b7c3'),
        waterDeep: C('#4f84aa'),
        waterFoam: C('#f2f8fa'),
        particleColor: C('#fff6d6'),
        particleAlpha: 0.3,
      },
      autumn: {
        skyBg: C('#d8caa9'),
        grassLight: C('#b99f68'),
        grassMid: C('#ae945e'),
        grassDark: C('#9f8552'),
        pathColor: C('#ece1ce'),
        waterShore: C('#adc7cc'),
        waterShallow: C('#7ca1b4'),
        waterDeep: C('#537794'),
        waterFoam: C('#f5f0e6'),
        particleColor: C('#e39c4f'),
        particleAlpha: 0.82,
      },
      winter: {
        skyBg: C('#d6e0ee'),
        grassLight: C('#edf2f8'),
        grassMid: C('#e2e8f2'),
        grassDark: C('#d4dce9'),
        pathColor: C('#e8ecf4'),
        waterShore: C('#d5e6f2'),
        waterShallow: C('#9bbcd5'),
        waterDeep: C('#6d91b3'),
        waterFoam: C('#f8fbff'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.96,
      },
    },
  },

  maquette: {
    exposureMul: 1.02,
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    marbleLower: C('#faf8f3'),
    marbleUpper: C('#eee9df'),
    marbleCap: C('#ffffff'),
    buildingWall: C('#ebe2d2'),
    buildingRoof: C('#8d7b66'),
    buildingAccent: C('#75624e'),
    bronzeCorona: C('#b38b67'),
    curbColor: C('#e4dac8'),
    roadColor: C('#9c9589'),
    bridgeWood: C('#c49d72'),
    trunkColor: C('#8f785e'),
    bankSand: C('#e4dac7'),
    snowTint: C('#f8f9fb'),
    daySkyTint: C('#e8e5dd'),
    trees: {
      deciduous: {
        spring: ['#96a980', '#a6b78f', '#869a74', '#b1c09a', '#7a8e6a'],
        summer: ['#829970', '#92a87e', '#738a64', '#9eb289', '#697f5c'],
        autumn: ['#d3a462', '#c37d52', '#dfbe74', '#b6895a', '#9c865b'],
        winter: ['#d8dad6', '#e4e5e0', '#cbcec9', '#ebece8', '#bfc3be'],
      },
      cherry: {
        spring: ['#ebd1cf', '#f3e0dc', '#dfc0be', '#f7ebe7', '#e5c8c6'],
        summer: ['#9cb088', '#a9b894', '#8da07b', '#a3b38f'],
        autumn: ['#dfb46d', '#cc895d', '#e8c982', '#be7c56'],
        winter: ['#e8e5e2', '#f2efec', '#dedbd7', '#f6f4f1'],
      },
      evergreen: {
        spring: ['#677c68', '#738874', '#5c705d'],
        summer: ['#5d7360', '#697f6c', '#536756'],
        autumn: ['#607061', '#6c7c6c', '#566557'],
        winter: ['#7a8a84', '#869690', '#6e7e78'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#dad3c4'),
        grassLight: C('#869676'),
        grassMid: C('#7d8d6e'),
        grassDark: C('#728264'),
        pathColor: C('#ece2d0'),
        waterShore: C('#d2e4de'),
        waterShallow: C('#a1c7c1'),
        waterDeep: C('#78a6a9'),
        waterFoam: C('#f7f5f0'),
        particleColor: C('#f3ddd8'),
        particleAlpha: 0.55,
      },
      summer: {
        skyBg: C('#d1ccc0'),
        grassLight: C('#788a68'),
        grassMid: C('#6f8160'),
        grassDark: C('#657657'),
        pathColor: C('#f0e7d6'),
        waterShore: C('#cbe1dc'),
        waterShallow: C('#93bfbb'),
        waterDeep: C('#699aa0'),
        waterFoam: C('#f7f6f1'),
        particleColor: C('#f8f1dc'),
        particleAlpha: 0.25,
      },
      autumn: {
        skyBg: C('#dfd4be'),
        grassLight: C('#b5a37b'),
        grassMid: C('#aa9870'),
        grassDark: C('#9c8a64'),
        pathColor: C('#ebe0cc'),
        waterShore: C('#c5d4d6'),
        waterShallow: C('#94b0ba'),
        waterDeep: C('#6b8d9e'),
        waterFoam: C('#f6f1e8'),
        particleColor: C('#dfa35b'),
        particleAlpha: 0.72,
      },
      winter: {
        skyBg: C('#e4e6e8'),
        grassLight: C('#f2f3f2'),
        grassMid: C('#e9ebe9'),
        grassDark: C('#dcdfde'),
        pathColor: C('#eeede9'),
        waterShore: C('#dde7eb'),
        waterShallow: C('#b0c9d2'),
        waterDeep: C('#82a2b1'),
        waterFoam: C('#fafbfc'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.94,
      },
    },
  },

  painterly: PAINTERLY_BASE,

  postcard: {
    exposureMul: 1.05,
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    marbleLower: C('#f5e8cf'),
    marbleUpper: C('#e6d5b8'),
    marbleCap: C('#fbf1de'),
    buildingWall: C('#efe1c8'),
    buildingRoof: C('#6b4d37'),
    buildingAccent: C('#4d3525'),
    bronzeCorona: C('#a85e43'),
    curbColor: C('#e2d2b5'),
    roadColor: C('#7f756d'),
    bridgeWood: C('#c47c50'),
    trunkColor: C('#664634'),
    bankSand: C('#e0cba7'),
    snowTint: C('#fbf7f0'),
    daySkyTint: C('#f3e3c6'),
    trees: {
      deciduous: {
        spring: ['#8ea858', '#a1b663', '#7a944d', '#b0bf6d', '#6b8445'],
        summer: ['#7c9a4e', '#8eab59', '#6b8744', '#9cb664', '#5d783d'],
        autumn: ['#df8836', '#c84f34', '#eab949', '#b86234', '#a67f3e'],
        winter: ['#dad5cc', '#e5e0d7', '#ccc6bc', '#ede9e1', '#bfb8ae'],
      },
      cherry: {
        spring: ['#ef9c88', '#f5b5a2', '#e28471', '#f8cab9', '#ea927d'],
        summer: ['#95ad5e', '#a4b96a', '#849c52', '#9db364'],
        autumn: ['#e8923e', '#d05836', '#f0c052', '#c24d34'],
        winter: ['#ede6de', '#f5efe8', '#e2dad1', '#faf6f0'],
      },
      evergreen: {
        spring: ['#446d54', '#507a60', '#3a6049'],
        summer: ['#3c654d', '#477158', '#335843'],
        autumn: ['#446050', '#506d5b', '#395244'],
        winter: ['#59746f', '#66817c', '#4e6762'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d5cda2'),
        grassLight: C('#7a8e4f'),
        grassMid: C('#708446'),
        grassDark: C('#64773e'),
        pathColor: C('#f1e2c5'),
        waterShore: C('#a9d7ca'),
        waterShallow: C('#65b0a8'),
        waterDeep: C('#38767b'),
        waterFoam: C('#f8f2e4'),
        particleColor: C('#f7c3b2'),
        particleAlpha: 0.8,
      },
      summer: {
        skyBg: C('#cbce9a'),
        grassLight: C('#6c8144'),
        grassMid: C('#62773c'),
        grassDark: C('#576b34'),
        pathColor: C('#f4e5c8'),
        waterShore: C('#9ed4c6'),
        waterShallow: C('#55a9a1'),
        waterDeep: C('#2d6d75'),
        waterFoam: C('#faf3e3'),
        particleColor: C('#ffe6b0'),
        particleAlpha: 0.38,
      },
      autumn: {
        skyBg: C('#dec89b'),
        grassLight: C('#b39552'),
        grassMid: C('#a68846'),
        grassDark: C('#96793b'),
        pathColor: C('#efe0c4'),
        waterShore: C('#a5cbc4'),
        waterShallow: C('#649a9f'),
        waterDeep: C('#3a6b78'),
        waterFoam: C('#f9f2e3'),
        particleColor: C('#ec9642'),
        particleAlpha: 0.86,
      },
      winter: {
        skyBg: C('#e3ded6'),
        grassLight: C('#f6f2ea'),
        grassMid: C('#ebe7df'),
        grassDark: C('#ddd9d2'),
        pathColor: C('#f2ece3'),
        waterShore: C('#d5e3df'),
        waterShallow: C('#94b6b5'),
        waterDeep: C('#5d858d'),
        waterFoam: C('#fdfaf4'),
        particleColor: C('#fffdf8'),
        particleAlpha: 0.96,
      },
    },
  },

  storybook_soft: cloneStyleConfig(PAINTERLY_BASE, {
    exposureMul: 1.04,
    gouacheStrength: 1.0,
    chromaBoost: 0.87,
    brushAmp: 0.84,
    edgeShift: 0.82,
    edgeFreq: 1.15,
  }),

  storybook: cloneStyleConfig(PAINTERLY_BASE, {
    exposureMul: 1.05,
    gouacheStrength: 1.0,
    chromaBoost: 1.06,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
  }),

  storybook_fine: cloneStyleConfig(PAINTERLY_BASE, {
    exposureMul: 1.05,
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
  }),
};

// ============================================================================
// CONTINUOUS 24-HOUR SOLAR & TWILIGHT KEYFRAMES (0.0 .. 24.0)
// Warm-Key / Cool-Shadow ("暖光冷影") Alpine Village Fairytale Calibration!
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#254a7e'), sunColor: C('#b4d4ff'), sunInt: 0.88, hemiSky: C('#5d8ec9'), hemiGnd: C('#29456b'), hemiInt: 0.94, ambCol: C('#416aa6'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.80 },
  { h: 4.5,  skyTint: C('#2b548a'), sunColor: C('#bcd9ff'), sunInt: 0.90, hemiSky: C('#6494d0'), hemiGnd: C('#2d4b72'), hemiInt: 0.96, ambCol: C('#4772ae'), ambInt: 0.36, night: 0.94, surfaceMul: 0.82 },
  { h: 6.2,  skyTint: C('#f5ccb6'), sunColor: C('#ffc892'), sunInt: 2.02, hemiSky: C('#ebd3d8'), hemiGnd: C('#748a70'), hemiInt: 1.18, ambCol: C('#dfcfd5'), ambInt: 0.32, night: 0.26, surfaceMul: 0.95 },
  { h: 8.5,  skyTint: C('#d5ecf4'), sunColor: C('#fff2d2'), sunInt: 2.54, hemiSky: C('#eef7ff'), hemiGnd: C('#80a270'), hemiInt: 1.32, ambCol: C('#dceaf2'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#d6ecf4'), sunColor: C('#fff5da'), sunInt: 2.66, hemiSky: C('#f4f9ff'), hemiGnd: C('#84a674'), hemiInt: 1.34, ambCol: C('#e0edf4'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.04 },
  { h: 15.5, skyTint: C('#eae6d5'), sunColor: C('#ffe5b4'), sunInt: 2.56, hemiSky: C('#f7efd8'), hemiGnd: C('#90a26e'), hemiInt: 1.30, ambCol: C('#ebe4d0'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.03 },
  { h: 17.8, skyTint: C('#f0ba9c'), sunColor: C('#ffa664'), sunInt: 2.12, hemiSky: C('#e6bcc6'), hemiGnd: C('#706c66'), hemiInt: 1.12, ambCol: C('#dcb4be'), ambInt: 0.34, night: 0.38, surfaceMul: 0.92 },
  { h: 19.2, skyTint: C('#3c649c'), sunColor: C('#cfd0e6'), sunInt: 1.08, hemiSky: C('#7098d0'), hemiGnd: C('#365072'), hemiInt: 0.96, ambCol: C('#577eb8'), ambInt: 0.38, night: 0.86, surfaceMul: 0.83 },
  { h: 21.0, skyTint: C('#285088'), sunColor: C('#b6d6ff'), sunInt: 0.88, hemiSky: C('#6292ce'), hemiGnd: C('#2b486e'), hemiInt: 0.94, ambCol: C('#436ca8'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.80 },
  { h: 24.0, skyTint: C('#254a7e'), sunColor: C('#b4d4ff'), sunInt: 0.88, hemiSky: C('#5d8ec9'), hemiGnd: C('#29456b'), hemiInt: 0.94, ambCol: C('#416aa6'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.80 },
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
  initialHour = 10.0
) {
  const safeInitStyle = STYLE_CONFIGS[initialStyle] ? initialStyle : 'storybook_fine';
  let activeStyleKey = safeInitStyle;
  let activeSeasonKey = SEASON_META[initialSeason] ? initialSeason : 'spring';

  const weights = [...SEASON_META[activeSeasonKey].weights];
  let targetWeights = [...SEASON_META[activeSeasonKey].weights];

  let fromStyleKey = safeInitStyle;
  let toStyleKey = safeInitStyle;
  let styleT = 1.0;

  let currentHour = initialHour;
  let targetHour = initialHour;

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const blended = {
    styleKey: safeInitStyle,
    fromStyleKey: safeInitStyle,
    toStyleKey: safeInitStyle,
    styleT: 1.0,
    weights,
    hour: initialHour,
    nightFactor: 0.0,
    isDarkUI: false,
    skyBg: new THREE.Color(),
    fogColor: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunIntensity: 2.35,
    sunPos: new THREE.Vector3(),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1.25,
    ambientColor: new THREE.Color(),
    ambientIntensity: 0.35,
    exposure: 1.05,
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
    grassLight: new THREE.Color(),
    grassMid: new THREE.Color(),
    grassDark: new THREE.Color(),
    pathColor: new THREE.Color(),
    waterShore: new THREE.Color(),
    waterShallow: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterFoam: new THREE.Color(),
    particleColor: new THREE.Color(),
    particleAlpha: 0.85,
    marbleLower: new THREE.Color(),
    marbleUpper: new THREE.Color(),
    marbleCap: new THREE.Color(),
    buildingWall: new THREE.Color(),
    buildingRoof: new THREE.Color(),
    buildingAccent: new THREE.Color(),
    bronzeCorona: new THREE.Color(),
    curbColor: new THREE.Color(),
    roadColor: new THREE.Color(),
    bridgeWood: new THREE.Color(),
    trunkColor: new THREE.Color(),
    bankSand: new THREE.Color(),
    snowTint: new THREE.Color(),
  };

  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const timeSky = new THREE.Color();
  const nightWaterDark = new THREE.Color('#28548c');
  const nightGrassTint = new THREE.Color('#305882');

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
    const cfgA = STYLE_CONFIGS[fromStyleKey] || STYLE_CONFIGS.storybook_fine;
    const cfgB = STYLE_CONFIGS[toStyleKey] || STYLE_CONFIGS.storybook_fine;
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
      'marbleLower', 'marbleUpper', 'marbleCap', 'buildingWall', 'buildingRoof',
      'buildingAccent', 'bronzeCorona', 'curbColor', 'roadColor', 'bridgeWood',
      'trunkColor', 'bankSand', 'snowTint',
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
      blended.hemiIntensity += winter * 0.1;
    }

    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6);
      const azimuth = Math.PI * dayFrac;
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 165;
      const sx = Math.cos(azimuth) * dist * (0.65 + 0.35 * (1 - elev));
      const sy = 32 + elev * 135;
      const sz = 44 + Math.sin(azimuth) * 82 - (activeStyleKey === 'postcard' ? 0 : 10);
      blended.sunPos.set(sx, sy, sz);
    } else {
      blended.sunPos.set(-88, 122, 68);
    }

    const duskOrNightBlend = Math.min(
      1,
      night * 0.92 +
        (wrapped > 16.8 && wrapped < 19.2 ? 0.38 : 0) +
        (wrapped > 5.5 && wrapped < 7.2 ? 0.32 : 0)
    );
    blended.skyBg.lerp(timeSky, duskOrNightBlend);
    blended.fogColor.copy(blended.skyBg).lerp(timeSky, 0.35);

    if (night > 0.01) {
      blended.grassLight.lerp(nightGrassTint, night * (0.45 - winter * 0.18));
      blended.grassMid.lerp(nightGrassTint, night * (0.48 - winter * 0.18));
      blended.grassDark.lerp(nightGrassTint, night * (0.50 - winter * 0.18));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#7f8da6'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.42);
      blended.waterShallow.lerp(nightWaterDark, night * 0.48);
      blended.waterDeep.lerp(new THREE.Color('#192a46'), night * 0.52);
      blended.snowTint.lerp(new THREE.Color('#c2d4ec'), night * 0.28);
    }

    blended.exposure = THREE.MathUtils.lerp(cfgA.exposureMul, cfgB.exposureMul, st) * (1 - night * 0.03);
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
