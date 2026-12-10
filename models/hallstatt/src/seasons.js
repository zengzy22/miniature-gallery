import * as THREE from 'three';

/**
 * Decoupled 3-axis Atmosphere Controller for Hallstatt (哈尔施塔特 · 奥地利阿尔卑斯):
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine (default)
 *   2. Season     : spring | summer | autumn (golden Alpine larches!) | winter (fairytale Alpine snow!)
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) driving solar arc, moonlight, twilight tint,
 *                   cozy alpine chalet windows, and warm wrought-iron streetlamps!
 */

export const STYLE_META = {
  pastel: {
    id: 'pastel',
    name: '柔彩',
    enTitle: 'HALLSTATT · AUSTRIA',
    enSub: '阿尔卑斯柔彩童话 · 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '白模',
    enTitle: 'HALLSTATT MAQUETTE',
    enSub: '暖木白模沙盘 · 哈尔施塔特 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘',
    enTitle: 'HALLSTATT · SALZKAMMERGUT',
    enSub: '湖山童话小镇 · 哈尔施塔特 1:1 微缩',
    swatch: '#67c253',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '明信片',
    enTitle: 'HALLSTATT · 1928',
    enSub: '阿尔卑斯黄金明信片 · 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'HALLSTATT · WATERCOLOR',
    enSub: '柔雾水彩阿尔卑斯 · 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'HALLSTATT · STORYBOOK',
    enSub: '明快暖阳童话小镇 · 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'HALLSTATT · ALPS',
    enSub: '奥地利阿尔卑斯湖畔 · 1:1 微缩',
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

// Base Alpine Painterly palette (also used as foundation for storybook_soft / storybook / storybook_fine)
const PAINTERLY_BASE = {
  exposureMul: 1.05,
  gouacheStrength: 0.0,
  chromaBoost: 1.0,
  brushAmp: 1.0,
  edgeShift: 1.0,
  edgeFreq: 1.0,
  plasterTint: C('#f6efe0'),
  timberTint: C('#6e4b34'),
  roofTint: C('#6c5344'),
  slateTint: C('#4b5663'),
  stoneTint: C('#a8a39a'),
  cliffLight: C('#d7d3cb'),
  cliffDark: C('#868c94'),
  curbColor: C('#dfd6c5'),
  roadColor: C('#9b968c'),
  pathColorBase: C('#e3d8c4'),
  trunkColor: C('#6f4f38'),
  snowTint: C('#f7fbff'),
  daySkyTint: C('#c7e4f2'),
  trees: {
    spruce: {
      spring: ['#2f6e50', '#3a7c5c', '#265f44', '#428764', '#2c684b'],
      summer: ['#256346', '#307253', '#1f543b', '#3a7d5c', '#235c40'],
      autumn: ['#2e664b', '#387255', '#275a42', '#3f7859'],
      winter: ['#3e6c78', '#4c7c88', '#355f6b', '#568694'],
    },
    larch: {
      spring: ['#62a854', '#72b862', '#529848', '#7ec26a'],
      summer: ['#4d9646', '#5da554', '#40853a', '#68af5e'],
      // Blazing golden-yellow Austrian Alpine larches in Autumn!
      autumn: ['#f4be3a', '#eab02e', '#fbd052', '#df962c', '#f0a638'],
      winter: ['#cfdbe4', '#dce6ee', '#c1d0dc', '#e4ecf2'],
    },
    deciduous: {
      spring: ['#7cc45e', '#92d26e', '#6ab552', '#a4dc7c', '#f6aec0'],
      summer: ['#5ea84c', '#74bc5a', '#4f9942', '#82c664'],
      autumn: ['#f2a842', '#e47244', '#f8cc58', '#d65e3c', '#ea923e'],
      winter: ['#d8e5f0', '#e6eff6', '#cad9e6', '#eff5fa'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#b8dff0'),
      grassLight: C('#8ece62'),
      grassMid: C('#74ba54'),
      grassDark: C('#4f9446'),
      pathColor: C('#e7dcc8'),
      waterShore: C('#9fe0dc'),
      waterShallow: C('#5ab9c8'),
      waterDeep: C('#2e7ea1'),
      waterFoam: C('#f5fcfb'),
      particleColor: C('#ffd2de'),
      particleAlpha: 0.72,
    },
    summer: {
      skyBg: C('#add9ee'),
      grassLight: C('#7ac054'),
      grassMid: C('#62ab48'),
      grassDark: C('#42883e'),
      pathColor: C('#ebe0cc'),
      waterShore: C('#94dcd8'),
      waterShallow: C('#49b0c2'),
      waterDeep: C('#247296'),
      waterFoam: C('#f7fdfc'),
      particleColor: C('#fff3a6'),
      particleAlpha: 0.40,
    },
    autumn: {
      skyBg: C('#e8d4b0'),
      grassLight: C('#d8b45c'),
      grassMid: C('#c09648'),
      grassDark: C('#8d7442'),
      pathColor: C('#e8dac2'),
      waterShore: C('#9fc6c8'),
      waterShallow: C('#5f9eb2'),
      waterDeep: C('#336884'),
      waterFoam: C('#f8f3e8'),
      particleColor: C('#f5b43c'),
      particleAlpha: 0.84,
    },
    winter: {
      skyBg: C('#c7dff2'),
      grassLight: C('#f7fbff'),
      grassMid: C('#eaf2fa'),
      grassDark: C('#d5e3f0'),
      pathColor: C('#eff5fa'),
      waterShore: C('#b4d8e8'),
      waterShallow: C('#6ca6c8'),
      waterDeep: C('#3c6f96'),
      waterFoam: C('#ffffff'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.96,
    },
  },
};

export const STYLE_CONFIGS = {
  pastel: {
    exposureMul: 1.04,
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    plasterTint: C('#f5ede2'),
    timberTint: C('#8a6856'),
    roofTint: C('#8d7468'),
    slateTint: C('#707b8c'),
    stoneTint: C('#bfb9b2'),
    cliffLight: C('#dfd9d6'),
    cliffDark: C('#9ea4b2'),
    curbColor: C('#e6dfd4'),
    roadColor: C('#8d8f98'),
    pathColorBase: C('#eee6d9'),
    trunkColor: C('#846e68'),
    snowTint: C('#f4f6fc'),
    daySkyTint: C('#d6dff0'),
    trees: {
      spruce: {
        spring: ['#548578', '#629486', '#48766a', '#6d9e90'],
        summer: ['#4a7b70', '#588a7e', '#3f6c62', '#629488'],
        autumn: ['#527469', '#608276', '#46665c'],
        winter: ['#688894', '#7696a2', '#5b7a86'],
      },
      larch: {
        spring: ['#82b484', '#92c294', '#72a476'],
        summer: ['#72a678', '#82b686', '#64966c'],
        autumn: ['#e6b662', '#dca058', '#eec674', '#d28e54'],
        winter: ['#ced6e2', '#dce2ec', '#c0cad8'],
      },
      deciduous: {
        spring: ['#8eb88c', '#a0c89c', '#f4b5c6', '#f8cad6'],
        summer: ['#7aa880', '#8cb890', '#6c9874'],
        autumn: ['#dfa15a', '#d6825c', '#e6bd68', '#c67358'],
        winter: ['#cdd5e2', '#dbe2ec', '#bfc9d8'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#b8d4d8'),
        grassLight: C('#7ea87e'),
        grassMid: C('#6e9870'),
        grassDark: C('#5a8260'),
        pathColor: C('#efe8dc'),
        waterShore: C('#b4dcd8'),
        waterShallow: C('#7bb4c2'),
        waterDeep: C('#5182a4'),
        waterFoam: C('#f4f9fa'),
        particleColor: C('#fad0dc'),
        particleAlpha: 0.80,
      },
      summer: {
        skyBg: C('#aeced4'),
        grassLight: C('#6e9a72'),
        grassMid: C('#5f8c66'),
        grassDark: C('#4d7856'),
        pathColor: C('#f2ebe0'),
        waterShore: C('#aad8d4'),
        waterShallow: C('#6daec0'),
        waterDeep: C('#46799c'),
        waterFoam: C('#f2f8fa'),
        particleColor: C('#fff6d6'),
        particleAlpha: 0.32,
      },
      autumn: {
        skyBg: C('#d8cab0'),
        grassLight: C('#bca26c'),
        grassMid: C('#ab915c'),
        grassDark: C('#927b4e'),
        pathColor: C('#ede2cf'),
        waterShore: C('#acc6cc'),
        waterShallow: C('#789eb2'),
        waterDeep: C('#4f7390'),
        waterFoam: C('#f5f0e6'),
        particleColor: C('#e39c4f'),
        particleAlpha: 0.82,
      },
      winter: {
        skyBg: C('#d4dfee'),
        grassLight: C('#edf2f8'),
        grassMid: C('#e2e8f2'),
        grassDark: C('#d4dce9'),
        pathColor: C('#e8ecf4'),
        waterShore: C('#cfe2ef'),
        waterShallow: C('#95b7d0'),
        waterDeep: C('#6589ac'),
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
    plasterTint: C('#f4efe4'),
    timberTint: C('#a88f72'),
    roofTint: C('#c7b8a0'),
    slateTint: C('#9e9a92'),
    stoneTint: C('#d4cbbd'),
    cliffLight: C('#e6dfd4'),
    cliffDark: C('#b8b0a2'),
    curbColor: C('#e4dac8'),
    roadColor: C('#a49c90'),
    pathColorBase: C('#ece2d0'),
    trunkColor: C('#9c8468'),
    snowTint: C('#f8f9fb'),
    daySkyTint: C('#e8e5dd'),
    trees: {
      spruce: {
        spring: ['#667d6a', '#748a78', '#59705e'],
        summer: ['#5d7563', '#6a8270', '#516857'],
        autumn: ['#627264', '#6e7e70', '#556558'],
        winter: ['#7f8f88', '#8b9b94', '#72827c'],
      },
      larch: {
        spring: ['#8ea37e', '#9db08c', '#7f9571'],
        summer: ['#7e9570', '#8ca27d', '#708663'],
        autumn: ['#d6ac66', '#c9945a', '#e0c078'],
        winter: ['#d8dad6', '#e4e5e0', '#cbcec9'],
      },
      deciduous: {
        spring: ['#98ab82', '#a8b991', '#ebd1cf'],
        summer: ['#849b72', '#94aa80', '#758c66'],
        autumn: ['#d3a664', '#c5875a', '#dfbe74'],
        winter: ['#d8dad6', '#e4e5e0', '#cbcec9'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#dad3c4'),
        grassLight: C('#8a9a7a'),
        grassMid: C('#7d8d6e'),
        grassDark: C('#6e7e61'),
        pathColor: C('#ece2d0'),
        waterShore: C('#cbe0dc'),
        waterShallow: C('#96bfc0'),
        waterDeep: C('#6d99a2'),
        waterFoam: C('#f7f5f0'),
        particleColor: C('#f3ddd8'),
        particleAlpha: 0.50,
      },
      summer: {
        skyBg: C('#d1ccc0'),
        grassLight: C('#7c8e6c'),
        grassMid: C('#6f8160'),
        grassDark: C('#607254'),
        pathColor: C('#f0e7d6'),
        waterShore: C('#c3dcd8'),
        waterShallow: C('#89b8ba'),
        waterDeep: C('#5f8e98'),
        waterFoam: C('#f7f6f1'),
        particleColor: C('#f8f1dc'),
        particleAlpha: 0.25,
      },
      autumn: {
        skyBg: C('#dfd4be'),
        grassLight: C('#b8a67e'),
        grassMid: C('#aa9870'),
        grassDark: C('#968560'),
        pathColor: C('#ebe0cc'),
        waterShore: C('#c2d2d4'),
        waterShallow: C('#90aeb8'),
        waterDeep: C('#66889a'),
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
        waterShore: C('#d8e4e8'),
        waterShallow: C('#a8c4ce'),
        waterDeep: C('#7b9cac'),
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
    plasterTint: C('#f5e8cf'),
    timberTint: C('#69432d'),
    roofTint: C('#7a4b38'),
    slateTint: C('#4d5259'),
    stoneTint: C('#b4a48f'),
    cliffLight: C('#dfd2bd'),
    cliffDark: C('#8c7f70'),
    curbColor: C('#e2d2b5'),
    roadColor: C('#867b70'),
    pathColorBase: C('#eedec2'),
    trunkColor: C('#684632'),
    snowTint: C('#fbf7f0'),
    daySkyTint: C('#f3e3c6'),
    trees: {
      spruce: {
        spring: ['#3d684f', '#4a755b', '#325a43'],
        summer: ['#355e47', '#426c53', '#2b513c'],
        autumn: ['#3f5e4d', '#4c6c58', '#355042'],
        winter: ['#54726e', '#62807c', '#486562'],
      },
      larch: {
        spring: ['#82a052', '#94b05e', '#708e48'],
        summer: ['#709048', '#82a052', '#607e3e'],
        autumn: ['#e89c36', '#d87634', '#f2be46', '#cc6234'],
        winter: ['#dad5cc', '#e5e0d7', '#ccc6bc'],
      },
      deciduous: {
        spring: ['#8ea858', '#a1b663', '#ef9c88', '#f5b5a2'],
        summer: ['#7c9a4e', '#8eab59', '#6b8744'],
        autumn: ['#df8d3b', '#cc583a', '#eab949', '#b8683a'],
        winter: ['#dad5cc', '#e5e0d7', '#ccc6bc'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d5cda2'),
        grassLight: C('#7e9452'),
        grassMid: C('#6e8446'),
        grassDark: C('#5a703a'),
        pathColor: C('#f1e2c5'),
        waterShore: C('#9fd2c6'),
        waterShallow: C('#5ba8a2'),
        waterDeep: C('#316f78'),
        waterFoam: C('#f8f2e4'),
        particleColor: C('#f7c3b2'),
        particleAlpha: 0.78,
      },
      summer: {
        skyBg: C('#cbce9a'),
        grassLight: C('#6f8646'),
        grassMid: C('#60773c'),
        grassDark: C('#4e6432'),
        pathColor: C('#f4e5c8'),
        waterShore: C('#94cec0'),
        waterShallow: C('#4fa09a'),
        waterDeep: C('#286670'),
        waterFoam: C('#faf3e3'),
        particleColor: C('#ffe6b0'),
        particleAlpha: 0.36,
      },
      autumn: {
        skyBg: C('#dec89b'),
        grassLight: C('#b89854'),
        grassMid: C('#a48545'),
        grassDark: C('#8c7039'),
        pathColor: C('#efe0c4'),
        waterShore: C('#9fc6c0'),
        waterShallow: C('#5f969c'),
        waterDeep: C('#356674'),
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
        waterShore: C('#cee0dc'),
        waterShallow: C('#8db2b2'),
        waterDeep: C('#56808a'),
        waterFoam: C('#fdfaf4'),
        particleColor: C('#fffdf8'),
        particleAlpha: 0.96,
      },
    },
  },

  storybook_soft: {
    ...PAINTERLY_BASE,
    exposureMul: 1.04,
    gouacheStrength: 1.0,
    chromaBoost: 0.87,
    brushAmp: 0.78,
    edgeShift: 0.72,
    edgeFreq: 1.15,
  },

  storybook: {
    ...PAINTERLY_BASE,
    exposureMul: 1.05,
    gouacheStrength: 1.0,
    chromaBoost: 1.06,
    brushAmp: 0.86,
    edgeShift: 0.74,
    edgeFreq: 1.28,
  },

  storybook_fine: {
    ...PAINTERLY_BASE,
    exposureMul: 1.05,
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
  },
};

// ============================================================================
// CONTINUOUS 24-HOUR ALPINE SOLAR & TWILIGHT KEYFRAMES (0.0 .. 24.0)
// Warm Alpine Alpenglow / Crisp Daylight / Cozy Illuminated Village Night!
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#25497a'), sunColor: C('#b4d4ff'), sunInt: 0.86, hemiSky: C('#5d8cc8'), hemiGnd: C('#284468'), hemiInt: 0.92, ambCol: C('#426ca8'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.78 },
  { h: 4.5,  skyTint: C('#2c5286'), sunColor: C('#bcd9ff'), sunInt: 0.88, hemiSky: C('#6493cf'), hemiGnd: C('#2c496f'), hemiInt: 0.94, ambCol: C('#4772ae'), ambInt: 0.36, night: 0.94, surfaceMul: 0.80 },
  { h: 6.4,  skyTint: C('#f2c8b6'), sunColor: C('#ffc692'), sunInt: 2.04, hemiSky: C('#e8d0da'), hemiGnd: C('#6e8670'), hemiInt: 1.16, ambCol: C('#d8cad4'), ambInt: 0.31, night: 0.24, surfaceMul: 0.95 },
  { h: 8.8,  skyTint: C('#cfeaf5'), sunColor: C('#fff3d6'), sunInt: 2.54, hemiSky: C('#edf6ff'), hemiGnd: C('#7a9e70'), hemiInt: 1.30, ambCol: C('#d6e8f2'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#cce8f5'), sunColor: C('#fff5dc'), sunInt: 2.66, hemiSky: C('#f2f9ff'), hemiGnd: C('#80a474'), hemiInt: 1.32, ambCol: C('#daeBF4'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.04 },
  { h: 15.8, skyTint: C('#e8e6d8'), sunColor: C('#ffe5b4'), sunInt: 2.56, hemiSky: C('#f4ecd8'), hemiGnd: C('#8c9f6f'), hemiInt: 1.28, ambCol: C('#e6dfd0'), ambInt: 0.33, night: 0.0,  surfaceMul: 1.03 },
  // 18.0: Alpine Alpenglow Sunset casting warm amber-rose over Hallstatt's lakeside gables!
  { h: 18.0, skyTint: C('#f0b99e'), sunColor: C('#ffa466'), sunInt: 2.12, hemiSky: C('#e4bcc6'), hemiGnd: C('#6c6a66'), hemiInt: 1.12, ambCol: C('#dab4be'), ambInt: 0.34, night: 0.38, surfaceMul: 0.92 },
  { h: 19.3, skyTint: C('#3c649c'), sunColor: C('#cfcce2'), sunInt: 1.08, hemiSky: C('#7098ce'), hemiGnd: C('#365072'), hemiInt: 0.96, ambCol: C('#577eb8'), ambInt: 0.38, night: 0.86, surfaceMul: 0.82 },
  { h: 21.2, skyTint: C('#295086'), sunColor: C('#b6d6ff'), sunInt: 0.88, hemiSky: C('#6290cc'), hemiGnd: C('#2a486e'), hemiInt: 0.92, ambCol: C('#4470ae'), ambInt: 0.37, night: 1.0,  surfaceMul: 0.78 },
  { h: 24.0, skyTint: C('#25497a'), sunColor: C('#b4d4ff'), sunInt: 0.86, hemiSky: C('#5d8cc8'), hemiGnd: C('#284468'), hemiInt: 0.92, ambCol: C('#426ca8'), ambInt: 0.36, night: 1.0,  surfaceMul: 0.78 },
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
    fromStyleKey,
    toStyleKey,
    styleT: 1.0,
    weights,
    hour: initialHour,
    nightFactor: 0.0,
    isDarkUI: false,
    skyBg: new THREE.Color(),
    fogColor: new THREE.Color(),
    sunColor: new THREE.Color(),
    sunIntensity: 2.4,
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
    particleAlpha: 0.72,
    plasterTint: new THREE.Color(),
    timberTint: new THREE.Color(),
    roofTint: new THREE.Color(),
    slateTint: new THREE.Color(),
    stoneTint: new THREE.Color(),
    cliffLight: new THREE.Color(),
    cliffDark: new THREE.Color(),
    curbColor: new THREE.Color(),
    roadColor: new THREE.Color(),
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
  const nightWaterDark = new THREE.Color('#234c80');
  const nightGrassTint = new THREE.Color('#2e547d');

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
      'plasterTint', 'timberTint', 'roofTint', 'slateTint', 'stoneTint',
      'cliffLight', 'cliffDark', 'curbColor', 'roadColor', 'trunkColor', 'snowTint',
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
      blended.hemiIntensity += winter * 0.12;
    }

    // Alpine solar arc: morning sun rises over eastern Dachstein across Hallstätter See (+X),
    // illuminates the east-facing Hallstatt village facades richly, arcs high across South (+Z)!
    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6);
      const azimuth = Math.PI * dayFrac;
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 195;
      // Bias slightly east (+X) during midday so the steep western mountainside never plunges the village into shadow!
      const sx = Math.cos(azimuth) * dist * 0.72 + 42;
      const sy = 36 + elev * 142;
      const sz = 44 + Math.sin(azimuth) * 86;
      blended.sunPos.set(sx, sy, sz);
    } else {
      blended.sunPos.set(95, 130, -68);
    }

    const duskOrNightBlend = Math.min(
      1,
      night * 0.92 +
        (wrapped > 16.8 && wrapped < 19.3 ? 0.40 : 0) +
        (wrapped > 5.5 && wrapped < 7.2 ? 0.32 : 0)
    );
    blended.skyBg.lerp(timeSky, duskOrNightBlend);
    blended.fogColor.copy(blended.skyBg).lerp(timeSky, 0.35);

    if (night > 0.01) {
      blended.grassLight.lerp(nightGrassTint, night * (0.45 - winter * 0.16));
      blended.grassMid.lerp(nightGrassTint, night * (0.48 - winter * 0.16));
      blended.grassDark.lerp(nightGrassTint, night * (0.50 - winter * 0.16));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#7f8da6'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.44);
      blended.waterShallow.lerp(nightWaterDark, night * 0.50);
      blended.waterDeep.lerp(new THREE.Color('#142642'), night * 0.54);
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
