import * as THREE from 'three';

/**
 * Ine Funaya (伊根舟屋 · 日本京都) 3-Axis Atmosphere Controller:
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine
 *   2. Season     : spring (sakura & fresh cedar) | summer (lush emerald & turquoise bay) |
 *                   autumn (crimson Japanese maples) | winter (tranquil Kyoto snowfall)
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) driving solar arc, golden sunset,
 *                   moonlight, warm shoji windows & coastal paper-lantern reflections!
 */

export const STYLE_META = {
  pastel: {
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'INE FUNAYA · KYOTO',
    enSub: '京都海湾柔彩画卷 · 伊根舟屋 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'INE FUNAYA MAQUETTE',
    enSub: '暖木白模展台 · 伊根舟屋 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘海湾',
    enTitle: 'INE FUNAYA · KYOTO',
    enSub: '海上京都舟屋画卷 · 伊根湾 1:1 微缩',
    swatch: '#5ca68c',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'INE BAY · TANGO',
    enSub: '黄金时刻昭和明信片 · 伊根舟屋 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'INE FUNAYA · WATERCOLOR',
    enSub: '低饱和柔雾水彩 · 伊根舟屋 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'INE FUNAYA · STORYBOOK',
    enSub: '明快暖阳绘本 · 伊根舟屋 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'INE FUNAYA · KYOTO',
    enSub: '细腻收敛手绘绘本 · 伊根舟屋 1:1 微缩',
    swatch: '#76cc68',
    bodyClass: 'style-storybook-fine',
  },
};

export const SEASON_META = {
  spring: { name: '春', dotColor: '#f4a2b8', weights: [1, 0, 0, 0] },
  summer: { name: '夏', dotColor: '#5db874', weights: [0, 1, 0, 0] },
  autumn: { name: '秋', dotColor: '#de6b42', weights: [0, 0, 1, 0] },
  winter: { name: '冬', dotColor: '#9ed2f7', weights: [0, 0, 0, 1] },
};

const C = (hex) => new THREE.Color(hex);

function cloneStyleConfig(base, overrides = {}) {
  return {
    ...base,
    ...overrides,
  };
}

const PAINTERLY_BASE = {
  gouacheStrength: 0.0,
  chromaBoost: 1.0,
  brushAmp: 0.0,
  edgeShift: 0.0,
  edgeFreq: 1.0,
  exposureMul: 1.05,
  roadColor: C('#73787d'),
  pathColor: C('#cec3b0'),
  trunkColor: C('#6e513e'),
  bankRock: C('#7e7a72'),
  snowTint: C('#f8fcff'),
  daySkyTint: C('#cbece8'),
  trees: {
    cedar: {
      // Deep lush Kyoto Tango Peninsula Japanese cedar (Sugi) & coastal pine
      spring: ['#3d7e58', '#4a8d63', '#336f4d', '#549a6d', '#2d6344'],
      summer: ['#2f704c', '#3b7e56', '#266141', '#468a60', '#22563a'],
      autumn: ['#38694d', '#447657', '#2f5d43', '#4d7f5e', '#28523b'],
      winter: ['#4c7079', '#5a7e88', '#3f626c', '#688c96', '#385862'],
    },
    maple: {
      // Japanese maple (Momiji): fresh lime-emerald spring, lush summer, blazing Kyoto crimson-vermilion autumn!
      spring: ['#6fb658', '#83c564', '#5ea64c', '#93cf72', '#529844'],
      summer: ['#56a04c', '#69b058', '#499041', '#78bc64', '#3f8239'],
      autumn: ['#d94a38', '#e8683a', '#c43b30', '#f08e3e', '#b5342d', '#e4a644'],
      winter: ['#cad7e4', '#dbe5ef', '#bccad9', '#e6eef6', '#aec0d2'],
    },
    sakura: {
      // Coastal Yoshino cherry blossoms along Route 622 & Kaizo-ji / Observatory
      spring: ['#fab4c6', '#ffc9d6', '#f29eb4', '#ffe0e8', '#f6a8bc'],
      summer: ['#6eb358', '#7ec164', '#5fa44d', '#88c96e'],
      autumn: ['#eb9448', '#de6d3e', '#f2b856', '#d25838'],
      winter: ['#e8eff6', '#f2f7fb', '#dce6f0', '#f7fafd'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#c2e8e2'),
      grassLight: C('#79b462'),
      grassMid: C('#63a054'),
      grassDark: C('#4b8646'),
      pathColor: C('#dfd4c1'),
      // Calm, luminous celadon-turquoise Ine Bay
      waterShore: C('#b8ede3'),
      waterShallow: C('#7cd4d8'),
      waterDeep: C('#53aec4'),
      waterFoam: C('#fbfffc'),
      particleColor: C('#ffc8d8'),
      particleAlpha: 0.86,
    },
    summer: {
      skyBg: C('#b6e2e4'),
      grassLight: C('#64a456'),
      grassMid: C('#4f8f48'),
      grassDark: C('#3c783c'),
      pathColor: C('#e3d8c6'),
      waterShore: C('#aae9df'),
      waterShallow: C('#68cbd4'),
      waterDeep: C('#3f9bb8'),
      waterFoam: C('#fdfffa'),
      particleColor: C('#fff09a'),
      particleAlpha: 0.42,
    },
    autumn: {
      skyBg: C('#ebd8b6'),
      grassLight: C('#b59858'),
      grassMid: C('#9a834c'),
      grassDark: C('#746940'),
      pathColor: C('#e5d5bc'),
      waterShore: C('#bde2de'),
      waterShallow: C('#80c2cc'),
      waterDeep: C('#5394ae'),
      waterFoam: C('#fcf7ec'),
      particleColor: C('#e85d3c'),
      particleAlpha: 0.88,
    },
    winter: {
      skyBg: C('#c8dff0'),
      grassLight: C('#f6fbff'),
      grassMid: C('#e8f2f9'),
      grassDark: C('#d6e5f2'),
      pathColor: C('#eef5fa'),
      waterShore: C('#cde8f6'),
      waterShallow: C('#92c7e4'),
      waterDeep: C('#629bc4'),
      waterFoam: C('#ffffff'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.96,
    },
  },
};

export const STYLE_CONFIGS = {
  pastel: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 0.0,
    edgeShift: 0.0,
    edgeFreq: 1.0,
    exposureMul: 1.04,
    roadColor: C('#7a7d8a'),
    pathColor: C('#e5dccf'),
    trunkColor: C('#7b6661'),
    bankRock: C('#8c888c'),
    snowTint: C('#f4f6fc'),
    daySkyTint: C('#d6dff0'),
    trees: {
      cedar: {
        spring: ['#558478', '#629184', '#4a776c', '#6c9c8e', '#416b61'],
        summer: ['#4b7a70', '#58887d', '#406d64', '#639388', '#386159'],
        autumn: ['#527268', '#5e7e73', '#47655c', '#68877c', '#3f5a52'],
        winter: ['#68848c', '#759199', '#5c7780', '#809ba2', '#526c75'],
      },
      maple: {
        spring: ['#89b689', '#99c497', '#78a67b', '#a5ce9f', '#6e9b73'],
        summer: ['#74a67d', '#84b48a', '#659671', '#90be93', '#5c8b68'],
        autumn: ['#df8860', '#d66e5c', '#e6b268', '#c66458', '#ba8a5c'],
        winter: ['#c6d0de', '#d5dee8', '#b8c3d3', '#dde5ef', '#afbacb'],
      },
      sakura: {
        spring: ['#f4b5c6', '#f8cad6', '#ea9eb3', '#fae0e6', '#f0acc0'],
        summer: ['#8cb88d', '#9ac499', '#7ea980', '#94be94'],
        autumn: ['#e59d63', '#db785f', '#eebf72', '#cf6b5c'],
        winter: ['#dfe0ea', '#eaeaf4', '#d3d5e2', '#f0f0f8'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#b6d6cc'),
        grassLight: C('#74a07e'),
        grassMid: C('#669272'),
        grassDark: C('#578265'),
        pathColor: C('#eee6da'),
        waterShore: C('#bce2dd'),
        waterShallow: C('#88c0cb'),
        waterDeep: C('#5c8fb3'),
        waterFoam: C('#f4f9fa'),
        particleColor: C('#fad0dc'),
        particleAlpha: 0.85,
      },
      summer: {
        skyBg: C('#a8ccd0'),
        grassLight: C('#659472'),
        grassMid: C('#588667'),
        grassDark: C('#4b785b'),
        pathColor: C('#f1e9dd'),
        waterShore: C('#b4e0da'),
        waterShallow: C('#78b9c5'),
        waterDeep: C('#4e85ac'),
        waterFoam: C('#f2f8fa'),
        particleColor: C('#fff6d6'),
        particleAlpha: 0.32,
      },
      autumn: {
        skyBg: C('#d8cab0'),
        grassLight: C('#b4996a'),
        grassMid: C('#a48a5e'),
        grassDark: C('#927951'),
        pathColor: C('#ece0cd'),
        waterShore: C('#aec8ce'),
        waterShallow: C('#7da2b6'),
        waterDeep: C('#537997'),
        waterFoam: C('#f5f0e6'),
        particleColor: C('#df7c56'),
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
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 0.0,
    edgeShift: 0.0,
    edgeFreq: 1.0,
    exposureMul: 1.02,
    roadColor: C('#999286'),
    pathColor: C('#e7decb'),
    trunkColor: C('#947d64'),
    bankRock: C('#a8a095'),
    snowTint: C('#f8f9fb'),
    daySkyTint: C('#e8e5dd'),
    trees: {
      cedar: {
        spring: ['#677d6a', '#738976', '#5c715f', '#7d9380', '#526655'],
        summer: ['#5e7563', '#69806e', '#536958', '#748a78', '#4a5f4f'],
        autumn: ['#627264', '#6d7d6e', '#576759', '#778677', '#4e5d50'],
        winter: ['#7f8f89', '#8b9b95', '#72827c', '#95a49f', '#687872'],
      },
      maple: {
        spring: ['#93a680', '#a3b48e', '#849773', '#aebd99', '#798c69'],
        summer: ['#809770', '#8fa57e', '#728964', '#9baf88', '#687e5b'],
        autumn: ['#cb8b5e', '#bd7454', '#d8ae6e', '#b17c58', '#98815c'],
        winter: ['#d8dad6', '#e4e5e0', '#cbcec9', '#ebece8', '#bfc3be'],
      },
      sakura: {
        spring: ['#ebd1cf', '#f3e0dc', '#dfc0be', '#f7ebe7', '#e5c8c6'],
        summer: ['#99ab87', '#a6b693', '#8b9e7a', '#a0b08d'],
        autumn: ['#d8a268', '#c6825b', '#e2bc7c', '#b97556'],
        winter: ['#e8e5e2', '#f2efec', '#dedbd7', '#f6f4f1'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#dad4c6'),
        grassLight: C('#849576'),
        grassMid: C('#798a6c'),
        grassDark: C('#6d7e61'),
        pathColor: C('#ebe1cf'),
        waterShore: C('#d0e3dd'),
        waterShallow: C('#a1c7c2'),
        waterDeep: C('#78a5aa'),
        waterFoam: C('#f7f5f0'),
        particleColor: C('#f3ddd8'),
        particleAlpha: 0.55,
      },
      summer: {
        skyBg: C('#d2cdc2'),
        grassLight: C('#768968'),
        grassMid: C('#6c7e5f'),
        grassDark: C('#617355'),
        pathColor: C('#efe6d5'),
        waterShore: C('#c9e0db'),
        waterShallow: C('#93bfbc'),
        waterDeep: C('#689aa1'),
        waterFoam: C('#f7f6f1'),
        particleColor: C('#f8f1dc'),
        particleAlpha: 0.25,
      },
      autumn: {
        skyBg: C('#dfd4be'),
        grassLight: C('#b2a07a'),
        grassMid: C('#a6946e'),
        grassDark: C('#968562'),
        pathColor: C('#eae0cc'),
        waterShore: C('#c4d3d5'),
        waterShallow: C('#94b0ba'),
        waterDeep: C('#6b8d9e'),
        waterFoam: C('#f6f1e8'),
        particleColor: C('#d68b54'),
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

  painterly: PAINTERLY_BASE,

  postcard: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 0.0,
    edgeShift: 0.0,
    edgeFreq: 1.0,
    exposureMul: 1.05,
    roadColor: C('#7a726a'),
    pathColor: C('#e4d2b4'),
    trunkColor: C('#694937'),
    bankRock: C('#867968'),
    snowTint: C('#fbf7f0'),
    daySkyTint: C('#f3e3c6'),
    trees: {
      cedar: {
        spring: ['#436e54', '#4f7a5f', '#386048', '#588468', '#30543f'],
        summer: ['#3a654d', '#467157', '#315742', '#4f7a60', '#294c39'],
        autumn: ['#436150', '#4f6d5a', '#385445', '#587662', '#30493c'],
        winter: ['#5a7571', '#67827d', '#4e6864', '#728d88', '#455e5a'],
      },
      maple: {
        spring: ['#89a456', '#9cb261', '#75904b', '#abbc6b', '#668042'],
        summer: ['#76944c', '#88a557', '#668242', '#96b162', '#58733b'],
        autumn: ['#d86538', '#c64632', '#e89d42', '#b84f34', '#df7d3a'],
        winter: ['#dad5cc', '#e5e0d7', '#ccc6bc', '#ede9e1', '#bfb8ae'],
      },
      sakura: {
        spring: ['#ef9c88', '#f5b5a2', '#e28471', '#f8cab9', '#ea927d'],
        summer: ['#8fa85b', '#9fb467', '#7f974f', '#98ae61'],
        autumn: ['#e5843e', '#d05436', '#eeb64e', '#c24832'],
        winter: ['#ede6de', '#f5efe8', '#e2dad1', '#faf6f0'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d6cea6'),
        grassLight: C('#768c4d'),
        grassMid: C('#6a8044'),
        grassDark: C('#5c723b'),
        pathColor: C('#efe0c3'),
        waterShore: C('#a8d6ca'),
        waterShallow: C('#65b0aa'),
        waterDeep: C('#38777e'),
        waterFoam: C('#f8f2e4'),
        particleColor: C('#f7c3b2'),
        particleAlpha: 0.8,
      },
      summer: {
        skyBg: C('#cbce9c'),
        grassLight: C('#687f42'),
        grassMid: C('#5d743a'),
        grassDark: C('#516732'),
        pathColor: C('#f2e3c6'),
        waterShore: C('#9cd3c5'),
        waterShallow: C('#55a9a2'),
        waterDeep: C('#2d6e77'),
        waterFoam: C('#faf3e3'),
        particleColor: C('#ffe6b0'),
        particleAlpha: 0.38,
      },
      autumn: {
        skyBg: C('#dec79b'),
        grassLight: C('#b0904f'),
        grassMid: C('#a08144'),
        grassDark: C('#8d7038'),
        pathColor: C('#ede0c3'),
        waterShore: C('#a4cac3'),
        waterShallow: C('#649ba0'),
        waterDeep: C('#3a6c7a'),
        waterFoam: C('#f9f2e3'),
        particleColor: C('#e66b3c'),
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

  // 3 Non-Destructive Storybook Gouache Presets (all sharing crisp Japanese watercolor cohesion!)
  storybook_soft: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 0.87,
    brushAmp: 0.78,
    edgeShift: 0.72,
    edgeFreq: 1.15,
    exposureMul: 1.04,
  }),

  storybook: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.08,
    brushAmp: 0.88,
    edgeShift: 0.85,
    edgeFreq: 1.0,
    exposureMul: 1.05,
  }),

  storybook_fine: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
    exposureMul: 1.05,
  }),
};

// ============================================================================
// CONTINUOUS 24-HOUR SOLAR & TWILIGHT KEYFRAMES (0.0 .. 24.0)
// Warm-Key / Cool-Shadow ("暖光冷影") Japanese Coastal Bay Calibration
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#264c82'), sunColor: C('#b2d2ff'), sunInt: 0.86, hemiSky: C('#5f8ec9'), hemiGnd: C('#274368'), hemiInt: 0.92, ambCol: C('#436ca8'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.78 },
  { h: 4.5,  skyTint: C('#2d568d'), sunColor: C('#bad8ff'), sunInt: 0.88, hemiSky: C('#6696d1'), hemiGnd: C('#2c4b72'), hemiInt: 0.94, ambCol: C('#4974b2'), ambInt: 0.36, night: 0.94, surfaceMul: 0.80 },
  { h: 6.3,  skyTint: C('#f4cab4'), sunColor: C('#ffc48e'), sunInt: 2.04, hemiSky: C('#ead2d8'), hemiGnd: C('#6f876f'), hemiInt: 1.16, ambCol: C('#dccdd3'), ambInt: 0.31, night: 0.24, surfaceMul: 0.94 },
  { h: 8.5,  skyTint: C('#d2edf0'), sunColor: C('#fff1cf'), sunInt: 2.54, hemiSky: C('#ebf6ff'), hemiGnd: C('#789c70'), hemiInt: 1.30, ambCol: C('#d8e9f0'), ambInt: 0.32, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#d2ecf2'), sunColor: C('#fff4d8'), sunInt: 2.66, hemiSky: C('#f2f8ff'), hemiGnd: C('#7ca274'), hemiInt: 1.32, ambCol: C('#dcecf2'), ambInt: 0.32, night: 0.0,  surfaceMul: 1.04 },
  { h: 15.5, skyTint: C('#eae5d4'), sunColor: C('#ffe3ae'), sunInt: 2.58, hemiSky: C('#f4ecd6'), hemiGnd: C('#899b6c'), hemiInt: 1.28, ambCol: C('#e8e0cc'), ambInt: 0.32, night: 0.0,  surfaceMul: 1.03 },
  { h: 17.8, skyTint: C('#efb798'), sunColor: C('#ffa362'), sunInt: 2.16, hemiSky: C('#e4bac2'), hemiGnd: C('#6d6964'), hemiInt: 1.12, ambCol: C('#dab3bc'), ambInt: 0.33, night: 0.38, surfaceMul: 0.92 },
  { h: 19.2, skyTint: C('#3f689e'), sunColor: C('#cfcce0'), sunInt: 1.08, hemiSky: C('#7098ce'), hemiGnd: C('#375172'), hemiInt: 0.95, ambCol: C('#5a80b8'), ambInt: 0.36, night: 0.85, surfaceMul: 0.83 },
  { h: 21.0, skyTint: C('#2b558c'), sunColor: C('#b4d4ff'), sunInt: 0.88, hemiSky: C('#6292ce'), hemiGnd: C('#2a486e'), hemiInt: 0.92, ambCol: C('#4670ae'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.78 },
  { h: 24.0, skyTint: C('#264c82'), sunColor: C('#b2d2ff'), sunInt: 0.86, hemiSky: C('#5f8ec9'), hemiGnd: C('#274368'), hemiInt: 0.92, ambCol: C('#436ca8'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.78 },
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
    sunIntensity: 2.5,
    sunPos: new THREE.Vector3(),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1.25,
    ambientColor: new THREE.Color(),
    ambientIntensity: 0.32,
    exposure: 1.05,
    grassLight: new THREE.Color(),
    grassMid: new THREE.Color(),
    grassDark: new THREE.Color(),
    pathColor: new THREE.Color(),
    roadColor: new THREE.Color(),
    trunkColor: new THREE.Color(),
    bankRock: new THREE.Color(),
    waterShore: new THREE.Color(),
    waterShallow: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterFoam: new THREE.Color(),
    particleColor: new THREE.Color(),
    particleAlpha: 0.85,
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
  const nightWaterDark = new THREE.Color('#224878');
  const nightGrassTint = new THREE.Color('#2b4f74');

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

    const styleColorKeys = ['roadColor', 'trunkColor', 'bankRock', 'snowTint'];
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

    // 24-hour Solar Arc illuminating Ine's South-facing horseshoe Funaya bay!
    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6);
      const azimuth = Math.PI * dayFrac; // East (+X) -> South (+Z) -> West (-X)
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 185;
      const sx = Math.cos(azimuth) * dist * (0.68 + 0.32 * (1 - elev));
      const sy = 28 + elev * 136;
      const sz = 52 + Math.sin(azimuth) * 86;
      blended.sunPos.set(sx, sy, sz);
    } else {
      blended.sunPos.set(-92, 120, 76);
    }

    const duskOrNightBlend = Math.min(
      1,
      night * 0.92 +
        (wrapped > 16.6 && wrapped < 19.3 ? 0.40 : 0) +
        (wrapped > 5.4 && wrapped < 7.2 ? 0.32 : 0)
    );
    blended.skyBg.lerp(timeSky, duskOrNightBlend);
    blended.fogColor.copy(blended.skyBg).lerp(timeSky, 0.35);

    if (night > 0.01) {
      blended.grassLight.lerp(nightGrassTint, night * (0.45 - winter * 0.16));
      blended.grassMid.lerp(nightGrassTint, night * (0.48 - winter * 0.16));
      blended.grassDark.lerp(nightGrassTint, night * (0.50 - winter * 0.16));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#7f8da6'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.42);
      blended.waterShallow.lerp(nightWaterDark, night * 0.48);
      blended.waterDeep.lerp(new THREE.Color('#162844'), night * 0.54);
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
