import * as THREE from 'three';

/**
 * Decoupled 3-axis Atmosphere Controller:
 *   1. Art Style  : pastel | maquette | painterly | postcard
 *   2. Season     : spring | summer | autumn (withered golden-ochre!) | winter (snow + snowfall!)
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) driving solar arc, moonlight, twilight tint,
 *                   interior window illumination, and streetlamp glow pools independently of season!
 */

export const STYLE_META = {
  pastel: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'BADALING GREAT WALL',
    enSub: '柔彩山水插画 · 八达岭长城 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'BADALING MAQUETTE',
    enSub: '暖木白模展台 · 八达岭长城 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'painterly',
    name: '清透手绘园林',
    enTitle: 'WEST LAKE · HANGZHOU',
    enSub: '三面云山一面城 · 西湖 1:1 微缩',
    swatch: '#6ec458',
    bodyClass: 'style-painterly',
  },

  storybook_soft: {
    gouacheStrength: 1.0,
    chromaBoost: 0.87,
    id: 'painterly',
    name: '暖阳绘本',
    enTitle: 'WEST LAKE · STORYBOOK',
    enSub: '温暖治愈水粉绘本 · 西湖 1:1 微缩',
    swatch: '#96c96c',
    bodyClass: 'style-painterly',
  },

  storybook: {
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
    id: 'painterly',
    name: '暖阳绘本',
    enTitle: 'WEST LAKE · STORYBOOK',
    enSub: '温暖治愈水粉绘本 · 西湖 1:1 微缩',
    swatch: '#96c96c',
    bodyClass: 'style-painterly',
  },
  postcard: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'THE GREAT WALL · BADALING',
    enSub: '黄金时刻明信片 · 八达岭长城 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'BADALING · WATERCOLOR',
    enSub: '低饱和柔雾水彩 · 八达岭长城 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'BADALING · STORYBOOK',
    enSub: '明快暖阳绘本 · 八达岭长城 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'BADALING · FINE BRUSH',
    enSub: '细腻收敛手绘绘本 · 八达岭长城 1:1 微缩',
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

// Base daylight surface & foliage palettes per Style × Season (independent of time of day!)
export const STYLE_CONFIGS = {
  pastel: {
    exposureMul: 1.04,
    marbleLower: C('#f5efe4'),
    marbleUpper: C('#e7dfd2'),
    marbleCap: C('#faf6ef'),
    buildingWall: C('#c7bfc8'),
    buildingRoof: C('#ece5da'),
    buildingAccent: C('#a89eb0'),
    bronzeCorona: C('#c48c78'),
    curbColor: C('#e7e0d4'),
    roadColor: C('#7a7d8a'),
    bridgeWood: C('#d79c84'),
    trunkColor: C('#86706b'),
    bankSand: C('#e2d8c5'),
    snowTint: C('#f4f6fc'),
    daySkyTint: C('#d6dff0'),
    trees: {
      deciduous: {
        spring: ['#8cb88a', '#9dc699', '#7ba87d', '#a9cfa2', '#739f79'],
        summer: ['#78aa80', '#89ba8d', '#699974', '#94c395', '#618f6d'],
        autumn: ['#dfa15a', '#d6825c', '#e6bd68', '#c67358', '#ba945a'],
        winter: ['#c5cedb', '#d4dce6', '#b7c1d1', '#dce3ed', '#aeb9ca'],
      },
      cherry: {
        spring: ['#f4b5c6', '#f8cad6', '#ea9eb3', '#fae0e6', '#f0acc0'],
        summer: ['#95c192', '#a3cc9f', '#85b385', '#9cc698'],
        autumn: ['#e5ad63', '#db885f', '#eed078', '#cf7b5c'],
        winter: ['#dfdce8', '#eae7f2', '#d3d0df', '#f0edf6'],
      },
      evergreen: {
        spring: ['#5e897b', '#699587', '#537d70'],
        summer: ['#548074', '#608c80', '#4a7368'],
        autumn: ['#587467', '#648070', '#4d665c'],
        winter: ['#68848a', '#759196', '#5c777e'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#b0d0b8'),
        grassLight: C('#74a178'),
        grassMid: C('#6b9870'),
        grassDark: C('#618d67'),
        pathColor: C('#f2ebe0'),
        waterShore: C('#bce0dc'),
        waterShallow: C('#89bec9'),
        waterDeep: C('#5f8eb2'),
        waterFoam: C('#f4f9fa'),
        particleColor: C('#fad0dc'),
        particleAlpha: 0.85,
      },
      summer: {
        skyBg: C('#a1c6b0'),
        grassLight: C('#66956d'),
        grassMid: C('#5d8c65'),
        grassDark: C('#53805c'),
        pathColor: C('#f5efe3'),
        waterShore: C('#b5dfd9'),
        waterShallow: C('#7ab9c4'),
        waterDeep: C('#5286ab'),
        waterFoam: C('#f2f8fa'),
        particleColor: C('#fff6d6'),
        particleAlpha: 0.3,
      },
      // Crisp withered golden-ochre autumn turf & amber leaves!
      autumn: {
        skyBg: C('#d7caa8'),
        grassLight: C('#b79e67'),
        grassMid: C('#ad935d'),
        grassDark: C('#9f8652'),
        pathColor: C('#ede2cf'),
        waterShore: C('#adc7cc'),
        waterShallow: C('#7ea2b5'),
        waterDeep: C('#557996'),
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
        waterShallow: C('#9ebed6'),
        waterDeep: C('#7093b5'),
        waterFoam: C('#f8fbff'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.96,
      },
    },
  },

  maquette: {
    exposureMul: 1.02,
    marbleLower: C('#faf8f3'),
    marbleUpper: C('#eee9df'),
    marbleCap: C('#ffffff'),
    buildingWall: C('#d9ccb6'),
    buildingRoof: C('#ebe2d2'),
    buildingAccent: C('#bfa98a'),
    bronzeCorona: C('#b38b67'),
    curbColor: C('#e4dac8'),
    roadColor: C('#9c9589'),
    bridgeWood: C('#c79f72'),
    trunkColor: C('#9c8468'),
    bankSand: C('#e6dcc9'),
    snowTint: C('#f8f9fb'),
    daySkyTint: C('#e8e5dd'),
    trees: {
      deciduous: {
        spring: ['#98ab82', '#a8b991', '#889c76', '#b3c29c', '#7c906c'],
        summer: ['#849b72', '#94aa80', '#758c66', '#a0b48b', '#6b815e'],
        autumn: ['#d3a664', '#c5875a', '#dfbe74', '#b68e5e', '#9c8a5e'],
        winter: ['#d8dad6', '#e4e5e0', '#cbcec9', '#ebece8', '#bfc3be'],
      },
      cherry: {
        spring: ['#ebd1cf', '#f3e0dc', '#dfc0be', '#f7ebe7', '#e5c8c6'],
        summer: ['#9eb08a', '#abb996', '#8fa27d', '#a5b591'],
        autumn: ['#dfb66f', '#ce9363', '#e8c982', '#c0845d'],
        winter: ['#e8e5e2', '#f2efec', '#dedbd7', '#f6f4f1'],
      },
      evergreen: {
        spring: ['#6d826e', '#788d79', '#617562'],
        summer: ['#637966', '#6e8470', '#586c5b'],
        autumn: ['#657566', '#708070', '#5a6a5c'],
        winter: ['#7f8f88', '#8b9b94', '#72827c'],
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
        waterShallow: C('#a4c9c3'),
        waterDeep: C('#7ba8ab'),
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
        waterShallow: C('#96c1bd'),
        waterDeep: C('#6b9ca2'),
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
        waterShallow: C('#96b2bc'),
        waterDeep: C('#6d8fa0'),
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
        waterShallow: C('#b2cbd4'),
        waterDeep: C('#84a4b3'),
        waterFoam: C('#fafbfc'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.94,
      },
    },
  },

  painterly: {
    exposureMul: 1.05,
    marbleLower: C('#faf3e4'),
    marbleUpper: C('#eee4d2'),
    marbleCap: C('#fffcf4'),
    buildingWall: C('#d4c2ab'),
    buildingRoof: C('#ede2cf'),
    buildingAccent: C('#92a8ba'),
    bronzeCorona: C('#d48c54'),
    curbColor: C('#efe6d5'),
    roadColor: C('#9e9d96'),
    bridgeWood: C('#de9462'),
    trunkColor: C('#8a684e'),
    bankSand: C('#f0e2c6'),
    snowTint: C('#f9fcff'),
    daySkyTint: C('#d2eef2'),
    trees: {
      deciduous: {
        // Cheerful, pure, vivid picture-book emerald & willow greens (NOT dusty!)
        spring: ['#7ec458', '#94d164', '#6bb650', '#a6dc72', '#5ca848'],
        summer: ['#6cb852', '#82c75e', '#5aa848', '#92d16a', '#4e9a40'],
        autumn: ['#f2b44c', '#e67d4c', '#fad462', '#db6844', '#d4a252', '#ec9448'],
        winter: ['#dce8f2', '#eaf2f8', '#cedee9', '#f2f7fb', '#c0d2e2'],
      },
      cherry: {
        // Bright, joyful storybook peach-blossom pinks
        spring: ['#fa9eb4', '#ffb8c8', '#f288a2', '#ffd2dc', '#f794ac'],
        summer: ['#84c65e', '#98d16a', '#72b854', '#8ecc64'],
        autumn: ['#f6b850', '#e88050', '#fcd866', '#de6c48'],
        winter: ['#f0f5fa', '#f7fafd', '#e4edf5', '#fbfdff'],
      },
      evergreen: {
        // Pure vibrant jade-emerald pines
        spring: ['#469470', '#54a37d', '#3b8563'],
        summer: ['#3f8c68', '#4d9b75', '#357d5c'],
        autumn: ['#4c866d', '#5a947a', '#417860'],
        winter: ['#5688a2', '#6496b0', '#4a7a94'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#c8ebe0'),
        // Bright, clean, joyful spring green with LOW internal value contrast
        grassLight: C('#9fd468'),
        grassMid: C('#8ec95e'),
        grassDark: C('#7dbb56'),
        pathColor: C('#f4ecdc'),
        // Light, bright, pure aqua-turquoise lake — matched in brightness to grass so ground/water blend harmoniously!
        waterShore: C('#c4f0e4'),
        waterShallow: C('#92dce0'),
        waterDeep: C('#76cad8'),
        waterFoam: C('#fcfff9'),
        particleColor: C('#ffc8d6'),
        particleAlpha: 0.85,
      },
      summer: {
        skyBg: C('#bfe8e2'),
        grassLight: C('#8eca60'),
        grassMid: C('#7dbe56'),
        grassDark: C('#6cb04d'),
        pathColor: C('#f6eee0'),
        waterShore: C('#baf0e2'),
        waterShallow: C('#86d8de'),
        waterDeep: C('#68c2d4'),
        waterFoam: C('#fdfffa'),
        particleColor: C('#fff092'),
        particleAlpha: 0.50,
      },
      autumn: {
        skyBg: C('#f0dfb8'),
        grassLight: C('#e8c86c'),
        grassMid: C('#dcb85e'),
        grassDark: C('#cca450'),
        pathColor: C('#f6ebd4'),
        waterShore: C('#cdeae6'),
        waterShallow: C('#98d2dc'),
        waterDeep: C('#7cbcd0'),
        waterFoam: C('#fcf8ee'),
        particleColor: C('#f6ad4c'),
        particleAlpha: 0.85,
      },
      winter: {
        skyBg: C('#cbe4f4'),
        grassLight: C('#fafdff'),
        grassMid: C('#eef5fa'),
        grassDark: C('#dfebf4'),
        pathColor: C('#f4f9fc'),
        waterShore: C('#d8effa'),
        waterShallow: C('#a4d6f0'),
        waterDeep: C('#84c0e4'),
        waterFoam: C('#ffffff'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.96,
      },
    },
  },

  postcard: {
    exposureMul: 1.05,
    marbleLower: C('#f5e8cf'),
    marbleUpper: C('#e6d5b8'),
    marbleCap: C('#fbf1de'),
    buildingWall: C('#c79f84'),
    buildingRoof: C('#e7d8be'),
    buildingAccent: C('#9c745c'),
    bronzeCorona: C('#a85e43'),
    curbColor: C('#e2d2b5'),
    roadColor: C('#7f756d'),
    bridgeWood: C('#c9764f'),
    trunkColor: C('#6e4c3a'),
    bankSand: C('#e4cfab'),
    snowTint: C('#fbf7f0'),
    daySkyTint: C('#f3e3c6'),
    trees: {
      deciduous: {
        spring: ['#8ea858', '#a1b663', '#7a944d', '#b0bf6d', '#6b8445'],
        summer: ['#7c9a4e', '#8eab59', '#6b8744', '#9cb664', '#5d783d'],
        autumn: ['#df8d3b', '#cc583a', '#eab949', '#b8683a', '#a68242'],
        winter: ['#dad5cc', '#e5e0d7', '#ccc6bc', '#ede9e1', '#bfb8ae'],
      },
      cherry: {
        spring: ['#ef9c88', '#f5b5a2', '#e28471', '#f8cab9', '#ea927d'],
        summer: ['#95ad5e', '#a4b96a', '#849c52', '#9db364'],
        autumn: ['#e89643', '#d4633e', '#f0c052', '#c6553b'],
        winter: ['#ede6de', '#f5efe8', '#e2dad1', '#faf6f0'],
      },
      evergreen: {
        spring: ['#4a7459', '#568064', '#3f664d'],
        summer: ['#416b52', '#4c775c', '#385e48'],
        autumn: ['#486655', '#547360', '#3d5749'],
        winter: ['#5d7873', '#6a8580', '#516b66'],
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
        waterShallow: C('#67b2aa'),
        waterDeep: C('#39787d'),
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
        waterShallow: C('#57aba3'),
        waterDeep: C('#2e6f77'),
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
        waterShallow: C('#669ca1'),
        waterDeep: C('#3c6d7a'),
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
        waterShallow: C('#96b8b7'),
        waterDeep: C('#5f878f'),
        waterFoam: C('#fdfaf4'),
        particleColor: C('#fffdf8'),
        particleAlpha: 0.96,
      },
    },
  },
};

// ============================================================================
// CONTINUOUS 24-HOUR SOLAR & TWILIGHT KEYFRAMES (0.0 .. 24.0)
// Warm-Key / Cool-Shadow ("暖光冷影") Soft Low-Poly Miniature Diorama Calibration!
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#2d5891'), sunColor: C('#b6d6ff'), sunInt: 0.90, hemiSky: C('#6494d0'), hemiGnd: C('#2d4d74'), hemiInt: 0.96, ambCol: C('#4874b2'), ambInt: 0.38, night: 1.0,  surfaceMul: 0.80 },
  { h: 4.5,  skyTint: C('#336099'), sunColor: C('#bddbff'), sunInt: 0.92, hemiSky: C('#6a9ad6'), hemiGnd: C('#31537a'), hemiInt: 0.98, ambCol: C('#4d7ab8'), ambInt: 0.38, night: 0.94, surfaceMul: 0.82 },
  { h: 6.2,  skyTint: C('#f5cdb8'), sunColor: C('#ffc996'), sunInt: 2.02, hemiSky: C('#ebd4da'), hemiGnd: C('#788e74'), hemiInt: 1.18, ambCol: C('#dfd0d6'), ambInt: 0.32, night: 0.25, surfaceMul: 0.95 },
  { h: 8.5,  skyTint: C('#d8eef5'), sunColor: C('#fff2d2'), sunInt: 2.52, hemiSky: C('#eef7ff'), hemiGnd: C('#84a674'), hemiInt: 1.32, ambCol: C('#dceaf2'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#d8edf5'), sunColor: C('#fff4d8'), sunInt: 2.64, hemiSky: C('#f4f9ff'), hemiGnd: C('#88aa78'), hemiInt: 1.34, ambCol: C('#e0edf4'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.04 },
  { h: 15.5, skyTint: C('#ebe8d8'), sunColor: C('#ffe6b6'), sunInt: 2.56, hemiSky: C('#f7efd8'), hemiGnd: C('#94a672'), hemiInt: 1.30, ambCol: C('#ebe4d0'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.03 },
  { h: 17.8, skyTint: C('#f2bfa2'), sunColor: C('#ffaa6a'), sunInt: 2.15, hemiSky: C('#e8c0c8'), hemiGnd: C('#76726a'), hemiInt: 1.14, ambCol: C('#deb8c0'), ambInt: 0.34, night: 0.35, surfaceMul: 0.93 },
  { h: 19.2, skyTint: C('#446ea6'), sunColor: C('#d4d2e4'), sunInt: 1.12, hemiSky: C('#769ed4'), hemiGnd: C('#3c5678'), hemiInt: 0.98, ambCol: C('#5f86be'), ambInt: 0.38, night: 0.84, surfaceMul: 0.84 },
  { h: 21.0, skyTint: C('#315d96'), sunColor: C('#b8d8ff'), sunInt: 0.92, hemiSky: C('#6898d4'), hemiGnd: C('#2f4f76'), hemiInt: 0.96, ambCol: C('#4a76b4'), ambInt: 0.38, night: 1.0,  surfaceMul: 0.80 },
  { h: 24.0, skyTint: C('#2d5891'), sunColor: C('#b6d6ff'), sunInt: 0.90, hemiSky: C('#6494d0'), hemiGnd: C('#2d4d74'), hemiInt: 0.96, ambCol: C('#4874b2'), ambInt: 0.38, night: 1.0,  surfaceMul: 0.80 },
];

export function formatClock(hourFloat) {
  const wrapped = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}


if (typeof STYLE_CONFIGS !== 'undefined' && !STYLE_CONFIGS.storybook_fine) {
  const _baseStorybook = STYLE_CONFIGS.storybook || STYLE_CONFIGS.storybook_soft || STYLE_CONFIGS.pastel;
  if (_baseStorybook) {
    STYLE_CONFIGS.storybook_fine = {
      ..._baseStorybook,
      gouacheStrength: 1.0,
      chromaBoost: 1.05,
      brushAmp: 0.44,
      edgeShift: 0.42,
      edgeFreq: 1.55,
    };
  }
}

export function createAtmosphereController(
  initialStyle = 'painterly',
  initialSeason = 'spring',
  initialHour = 10.0
) {
  let activeStyleKey = initialStyle;
  let activeSeasonKey = initialSeason;

  const weights = [...SEASON_META[initialSeason].weights];
  let targetWeights = [...SEASON_META[initialSeason].weights];

  let fromStyleKey = initialStyle;
  let toStyleKey = initialStyle;
  let styleT = 1.0;

  let currentHour = initialHour;
  let targetHour = initialHour;

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const blended = {
    styleKey: initialStyle,
    fromStyleKey: initialStyle,
    toStyleKey: initialStyle,
    styleT: 1.0,
    weights, // [spring, summer, autumn, winter]
    hour: initialHour,
    nightFactor: 0.0, // 0 = bright day, 1 = deep night (independent of season!)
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
  const nightWaterDark = new THREE.Color('#2c5a94');
  const nightGrassTint = new THREE.Color('#345e8a');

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
    const t = rawT * rawT * (3 - 2 * rawT); // smoothstep easing between hours!
    return { k0, k1, t, wrapped };
  }

  function recompute() {
    const cfgA = STYLE_CONFIGS[fromStyleKey] || STYLE_CONFIGS.storybook || STYLE_CONFIGS.pastel;
    const cfgB = STYLE_CONFIGS[toStyleKey] || STYLE_CONFIGS.storybook || STYLE_CONFIGS.pastel;
    const st = styleT;

    // 1. Blend Style × Season base surface colors
    const seasonColorKeys = [
      'skyBg',
      'grassLight',
      'grassMid',
      'grassDark',
      'pathColor',
      'waterShore',
      'waterShallow',
      'waterDeep',
      'waterFoam',
      'particleColor',
    ];
    for (const k of seasonColorKeys) {
      sampleSeasonColor(cfgA, k, tmpA);
      sampleSeasonColor(cfgB, k, tmpB);
      blended[k].copy(tmpA).lerp(tmpB, st);
    }

    const styleColorKeys = [
      'marbleLower',
      'marbleUpper',
      'marbleCap',
      'buildingWall',
      'buildingRoof',
      'buildingAccent',
      'bronzeCorona',
      'curbColor',
      'roadColor',
      'bridgeWood',
      'trunkColor',
      'bankSand',
      'snowTint',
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

    // 2. Evaluate continuous 24-hour Time-of-Day lighting & solar trajectory!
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

    // Slight winter overcast softness + crisp snow shadow preservation
    const winter = weights[3];
    if (winter > 0.01) {
      blended.sunIntensity *= 1 - winter * 0.12;
      blended.hemiIntensity += winter * 0.1;
    }

    // True 24-hour Sun / Moon orbital position!
    // Daylight (6:00 -> 18:30): rises East (+X), arcs high across South (+Z), sets West (-X)
    // Night (19:00 -> 5:30): cool high moon from NW so nighttime shadows stay clean & architectural!
    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6); // 0 = sunrise E, 0.5 = noon S, 1 = sunset W
      const azimuth = Math.PI * dayFrac; // 0 -> +X, PI/2 -> +Z, PI -> -X
      const elev = Math.sin(dayFrac * Math.PI); // 0 -> 1 -> 0
      const dist = 185;
      const sx = Math.cos(azimuth) * dist * (0.65 + 0.35 * (1 - elev));
      const sy = 26 + elev * 135;
      const sz = 42 + Math.sin(azimuth) * 85 - (activeStyleKey === 'postcard' ? 0 : 12);
      blended.sunPos.set(sx, sy, sz);
    } else {
      // High gentle moonlight arc
      blended.sunPos.set(-95, 118, 72);
    }

    // 3. Modulate sky, fog & surfaces gracefully by time of day (zero drift!)
    const duskOrNightBlend = Math.min(1, night * 0.92 + (wrapped > 16.8 && wrapped < 19.2 ? 0.38 : 0) + (wrapped > 5.5 && wrapped < 7.2 ? 0.32 : 0));
    blended.skyBg.lerp(timeSky, duskOrNightBlend);
    blended.fogColor.copy(blended.skyBg).lerp(timeSky, 0.35);

    // Subtle twilight cooling of grass/paths/water when dark (while preserving golden autumn & white snow!)
    if (night > 0.01) {
      blended.grassLight.lerp(nightGrassTint, night * (0.45 - winter * 0.16));
      blended.grassMid.lerp(nightGrassTint, night * (0.48 - winter * 0.16));
      blended.grassDark.lerp(nightGrassTint, night * (0.5 - winter * 0.16));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#7f8da6'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.42);
      blended.waterShallow.lerp(nightWaterDark, night * 0.48);
      blended.waterDeep.lerp(new THREE.Color('#192a46'), night * 0.52);
      blended.snowTint.lerp(new THREE.Color('#b8cbe6'), night * 0.32);
    }

    blended.exposure = THREE.MathUtils.lerp(cfgA.exposureMul, cfgB.exposureMul, st) * (1 - night * 0.04);

    blended.styleKey = activeStyleKey;
    blended.fromStyleKey = fromStyleKey;
    blended.toStyleKey = toStyleKey;
    blended.styleT = styleT;
  }

  recompute();

  return {
    get activeSeason() {
      return activeSeasonKey;
    },
    get activeStyle() {
      return activeStyleKey;
    },
    get hour() {
      return currentHour;
    },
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

      // Smoothly interpolate 24h clock along shortest wrap-around path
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
