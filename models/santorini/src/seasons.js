import * as THREE from 'three';

/**
 * Santorini · Oia 3-Axis Atmosphere Controller:
 *   1. Art Style  : pastel | maquette | painterly | postcard
 *   2. Season     : spring | summer | autumn | winter
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) with special calibration for
 *                   Santorini's iconic Aegean Golden Sunset (18:00) & warm cliffside night!
 */

export const STYLE_META = {
  pastel: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'SANTORINI · OIA',
    enSub: '爱琴海柔彩画卷 · 圣托里尼 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'SANTORINI MAQUETTE',
    enSub: '基克拉泽斯白模 · 圣托里尼 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'painterly',
    name: '清透手绘海岛',
    enTitle: 'SANTORINI · OIA',
    enSub: '爱琴海悬崖白屋 · 圣托里尼 1:1 微缩',
    swatch: '#4d8aa8',
    bodyClass: 'style-painterly',
  },

  storybook_soft: {
    gouacheStrength: 1.0,
    chromaBoost: 0.87,
    id: 'painterly',
    name: '清透手绘海岛',
    enTitle: 'SANTORINI · OIA',
    enSub: '爱琴海悬崖白屋 · 圣托里尼 1:1 微缩',
    swatch: '#4d8aa8',
    bodyClass: 'style-painterly',
  },

  storybook: {
    gouacheStrength: 1.0,
    chromaBoost: 1.05,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
    id: 'painterly',
    name: '清透手绘海岛',
    enTitle: 'SANTORINI · OIA',
    enSub: '爱琴海悬崖白屋 · 圣托里尼 1:1 微缩',
    swatch: '#4d8aa8',
    bodyClass: 'style-painterly',
  },
  postcard: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'OIA · CYCLADES',
    enSub: '落日黄金明信片 · 圣托里尼 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'SANTORINI · WATERCOLOR',
    enSub: '低饱和柔雾海岛 · 圣托里尼 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'SANTORINI · STORYBOOK',
    enSub: '明快暖阳绘本 · 圣托里尼 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'SANTORINI · FINE BRUSH',
    enSub: '细腻收敛手绘绘本 · 圣托里尼 1:1 微缩',
    swatch: '#76cc68',
    bodyClass: 'style-storybook-fine',
  },
};

export const SEASON_META = {
  spring: { name: '春', dotColor: '#e68ca4', weights: [1, 0, 0, 0] },
  summer: { name: '夏', dotColor: '#70ba83', weights: [0, 1, 0, 0] },
  autumn: { name: '秋', dotColor: '#f5a950', weights: [0, 0, 1, 0] },
  winter: { name: '冬', dotColor: '#88c5ff', weights: [0, 0, 0, 1] },
};

const C = (hex) => new THREE.Color(hex);

export const STYLE_CONFIGS = {
  pastel: {
    exposureMul: 1.03,
    marbleLower: C('#ede7dc'),
    marbleUpper: C('#e4ddd0'),
    marbleCap: C('#f2ede4'),
    buildingWall: C('#ebe5da'),
    buildingRoof: C('#e5dfd3'),
    buildingAccent: C('#d49e8a'),
    blueDome: C('#31659e'),
    terracottaWall: C('#d8a089'),
    ochreWall: C('#dfc09a'),
    cliffBasalt: C('#9a7d5c'),
    cliffScoria: C('#ad8c68'),
    cliffOchre: C('#c2a179'),
    cliffPumice: C('#d4b88e'),
    curbColor: C('#ccb088'),
    roadColor: C('#91704d'),
    bridgeWood: C('#b88962'),
    trunkColor: C('#7e6045'),
    bankSand: C('#d6b98d'),
    snowTint: C('#f4f6fc'),
    daySkyTint: C('#d4e3f2'),
    trees: {
      deciduous: {
        spring: ['#6d9452', '#7ca35d', '#5c8244', '#8ab068', '#4f733b'],
        summer: ['#5f8846', '#6e9752', '#4f763a', '#7da55e', '#436731'],
        autumn: ['#b89254', '#ad7d4c', '#c6a462', '#9e6f45', '#8f844c'],
        winter: ['#c2cbd6', '#cfd7e0', '#b4becb', '#d8dfe8', '#a8b2c0'],
      },
      cherry: {
        spring: ['#d4728c', '#de859d', '#c6607b', '#e69ab0', '#cf6a85'],
        summer: ['#cf6884', '#da7b95', '#bf5874', '#e28fa6'],
        autumn: ['#c47864', '#b86452', '#cf8a72', '#aa5848'],
        winter: ['#d8d4e0', '#e4e0ec', '#ccc8d6', '#ece8f2'],
      },
      evergreen: {
        spring: ['#4a7043', '#567d4d', '#3e6138'],
        summer: ['#42683c', '#4e7546', '#375932'],
        autumn: ['#48683f', '#547549', '#3d5a36'],
        winter: ['#647a78', '#708684', '#586d6b'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#b8cde0'),
        grassLight: C('#84a95e'),
        grassMid: C('#6c934c'),
        grassDark: C('#547a3b'),
        pathColor: C('#987652'),
        waterShore: C('#6c869e'),
        waterShallow: C('#5a7590'),
        waterDeep: C('#46617c'),
        waterFoam: C('#a8bfd0'),
        particleColor: C('#f5d0dc'),
        particleAlpha: 0.42,
      },
      summer: {
        skyBg: C('#b2c7db'),
        grassLight: C('#7ca355'),
        grassMid: C('#638b43'),
        grassDark: C('#4d7335'),
        pathColor: C('#9b7954'),
        waterShore: C('#658099'),
        waterShallow: C('#54708a'),
        waterDeep: C('#415c78'),
        waterFoam: C('#a2b9cc'),
        particleColor: C('#fff6d6'),
        particleAlpha: 0.22,
      },
      autumn: {
        skyBg: C('#d4c5ae'),
        grassLight: C('#a49d56'),
        grassMid: C('#8c8846'),
        grassDark: C('#737039'),
        pathColor: C('#95724e'),
        waterShore: C('#6c8499'),
        waterShallow: C('#59738a'),
        waterDeep: C('#455e76'),
        waterFoam: C('#b6c2cc'),
        particleColor: C('#e39c4f'),
        particleAlpha: 0.48,
      },
      winter: {
        skyBg: C('#cedae8'),
        grassLight: C('#e8edf4'),
        grassMid: C('#dce3ed'),
        grassDark: C('#cbd4e2'),
        pathColor: C('#e6ebf2'),
        waterShore: C('#bfd4e3'),
        waterShallow: C('#84a6c0'),
        waterDeep: C('#567999'),
        waterFoam: C('#f6f9fc'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.90,
      },
    },
  },

  maquette: {
    exposureMul: 1.02,
    marbleLower: C('#f2eee6'),
    marbleUpper: C('#e8e2d6'),
    marbleCap: C('#f6f3ec'),
    buildingWall: C('#ece7dd'),
    buildingRoof: C('#e4ded2'),
    buildingAccent: C('#c7b69e'),
    blueDome: C('#426b96'),
    terracottaWall: C('#cfb097'),
    ochreWall: C('#d8c4a8'),
    cliffBasalt: C('#6e655c'),
    cliffScoria: C('#8a7262'),
    cliffOchre: C('#a8937e'),
    cliffPumice: C('#c9bfb0'),
    curbColor: C('#e4dac8'),
    roadColor: C('#a18461'),
    bridgeWood: C('#bfa07a'),
    trunkColor: C('#8c7862'),
    bankSand: C('#dfd5c3'),
    snowTint: C('#f6f7f9'),
    daySkyTint: C('#e6e2d8'),
    trees: {
      deciduous: {
        spring: ['#8e9c7c', '#9aa888', '#808e6f', '#a4b192', '#758265'],
        summer: ['#839172', '#8f9d7e', '#768466', '#98a687', '#6c795d'],
        autumn: ['#bba070', '#ad8c62', '#c7ae7c', '#9e7d58', '#917f5c'],
        winter: ['#d2d4d0', '#dedfd9', '#c5c8c3', '#e6e7e2', '#b9bcb7'],
      },
      cherry: {
        spring: ['#d4a6a4', '#dfb4b2', '#c79694', '#e8c2c0', '#ce9e9c'],
        summer: ['#92a082', '#9ea98e', '#849275', '#98a588'],
        autumn: ['#c9a46e', '#ba8a5e', '#d4b47c', '#ad7c54'],
        winter: ['#e2dfdc', '#ece9e6', '#d6d3cf', '#f2f0ed'],
      },
      evergreen: {
        spring: ['#677866', '#728371', '#5b6b5a'],
        summer: ['#5f705f', '#6a7b69', '#546454'],
        autumn: ['#627060', '#6d7b6b', '#576456'],
        winter: ['#788680', '#84928c', '#6c7a74'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d4cfc2'),
        grassLight: C('#b8ae98'),
        grassMid: C('#a69b85'),
        grassDark: C('#918771'),
        pathColor: C('#baa17a'),
        waterShore: C('#bed4d2'),
        waterShallow: C('#8cb0b2'),
        waterDeep: C('#628891'),
        waterFoam: C('#f4f2ed'),
        particleColor: C('#f0ded8'),
        particleAlpha: 0.45,
      },
      summer: {
        skyBg: C('#ccc7ba'),
        grassLight: C('#b4a992'),
        grassMid: C('#a29780'),
        grassDark: C('#8d826c'),
        pathColor: C('#bda37c'),
        waterShore: C('#b8d0ce'),
        waterShallow: C('#84a8ab'),
        waterDeep: C('#5a808a'),
        waterFoam: C('#f4f3ee'),
        particleColor: C('#f6efe0'),
        particleAlpha: 0.22,
      },
      autumn: {
        skyBg: C('#d8ceba'),
        grassLight: C('#bda984'),
        grassMid: C('#ab9773'),
        grassDark: C('#968360'),
        pathColor: C('#b69a70'),
        waterShore: C('#b6c8ca'),
        waterShallow: C('#88a2ac'),
        waterDeep: C('#607e8c'),
        waterFoam: C('#f3eee6'),
        particleColor: C('#d9a05b'),
        particleAlpha: 0.55,
      },
      winter: {
        skyBg: C('#dfe2e5'),
        grassLight: C('#eeeeed'),
        grassMid: C('#e4e6e4'),
        grassDark: C('#d6d9d8'),
        pathColor: C('#eae9e5'),
        waterShore: C('#d2dfe4'),
        waterShallow: C('#a4bec8'),
        waterDeep: C('#7896a6'),
        waterFoam: C('#f8f9fa'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.88,
      },
    },
  },

  painterly: {
    exposureMul: 1.03,
    // Unified warm Mediterranean travertine & sunlit sand-plaster palette (zero harsh cool-white/grey clash!)
    marbleLower: C('#e3d5be'),
    marbleUpper: C('#dac9ae'),
    marbleCap: C('#eadec8'),
    buildingWall: C('#e4d6bf'),
    buildingRoof: C('#d4c0a0'),
    buildingAccent: C('#b6926c'),
    // Restrained Aegean cobalt blue for iconic church domes & subtle accents
    blueDome: C('#2b5d8f'),
    terracottaWall: C('#c99470'),
    ochreWall: C('#d6b282'),
    // Cohesive warm sandstone/earth slope tones (smooth, never harsh red/black zebra stripes!)
    cliffBasalt: C('#9c7d58'),
    cliffScoria: C('#ae8c64'),
    cliffOchre: C('#c19e72'),
    cliffPumice: C('#d3b486'),
    curbColor: C('#c8a97e'),
    // Warm earth-toned roads & dirt tracks slightly darker than adjacent bare soil
    roadColor: C('#906f4c'),
    bridgeWood: C('#b48158'),
    trunkColor: C('#78583e'),
    bankSand: C('#d5b788'),
    snowTint: C('#eef3fa'),
    daySkyTint: C('#c2dced'),
    trees: {
      deciduous: {
        // Rich, lush sunlit Mediterranean olive, emerald & warm sage greens
        spring: ['#618e42', '#73a04e', '#4e7936', '#84ad58', '#3f682d'],
        summer: ['#53813a', '#649245', '#436e30', '#75a04e', '#385e28'],
        autumn: ['#b58a48', '#a66d42', '#c49d54', '#8f7d3f', '#9a683b'],
        winter: ['#bcc8d4', '#cad4df', '#aebac8', '#d4dde7', '#a2aebd'],
      },
      cherry: {
        // Bougainvillea warm magenta-rose accents along courtyard walls
        spring: ['#cc5d7b', '#d86f8b', '#ba4e6d', '#e0809b', '#c25574'],
        summer: ['#c65675', '#d26885', '#b54866', '#dc7894'],
        autumn: ['#c27154', '#b05c44', '#ce8362', '#a1503c'],
        winter: ['#dce2eb', '#e6ebf2', '#cfd6e0', '#eef2f7'],
      },
      evergreen: {
        spring: ['#3d6536', '#4a7440', '#31542c'],
        summer: ['#365d30', '#426b39', '#2b4d26'],
        autumn: ['#3d5c34', '#496a3e', '#324e2b'],
        winter: ['#506b68', '#5b7774', '#465e5c'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#bce2ee'),
        grassLight: C('#96cc66'),
        grassMid: C('#84be5a'),
        grassDark: C('#72ae50'),
        pathColor: C('#b89a74'),
        // Bright, light, joyful Aegean turquoise-sky sea (clean & vivid, close brightness to shore!)
        waterShore: C('#bcecf0'),
        waterShallow: C('#8ed6e8'),
        waterDeep: C('#70c0dc'),
        waterFoam: C('#f8fcfe'),
        particleColor: C('#fcc8d8'),
        particleAlpha: 0.36,
      },
      summer: {
        skyBg: C('#b8e0ec'),
        grassLight: C('#8cc45e'),
        grassMid: C('#7ab652'),
        grassDark: C('#68a648'),
        pathColor: C('#ba9c76'),
        waterShore: C('#b4eaf0'),
        waterShallow: C('#84d2e6'),
        waterDeep: C('#66bad8'),
        waterFoam: C('#f6fbfe'),
        particleColor: C('#fff09a'),
        particleAlpha: 0.20,
      },
      autumn: {
        skyBg: C('#e6d6b4'),
        grassLight: C('#d4c268'),
        grassMid: C('#c2b05a'),
        grassDark: C('#ac9a4c'),
        pathColor: C('#b08e68'),
        waterShore: C('#c6e6ee'),
        waterShallow: C('#92cce0'),
        waterDeep: C('#74b4d0'),
        waterFoam: C('#f6f8fa'),
        particleColor: C('#f0aa50'),
        particleAlpha: 0.45,
      },
      winter: {
        skyBg: C('#cce2f2'),
        grassLight: C('#f0f5fa'),
        grassMid: C('#e4ecf4'),
        grassDark: C('#d4e0ec'),
        pathColor: C('#e8eef6'),
        waterShore: C('#d4ecf8'),
        waterShallow: C('#a2d2ec'),
        waterDeep: C('#80b8dc'),
        waterFoam: C('#ffffff'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.92,
      },
    },
  },

  postcard: {
    exposureMul: 1.04,
    marbleLower: C('#efe4cf'),
    marbleUpper: C('#e3d4ba'),
    marbleCap: C('#f5ebd8'),
    buildingWall: C('#ede2ce'),
    buildingRoof: C('#e4d6be'),
    buildingAccent: C('#a87c62'),
    blueDome: C('#265587'),
    terracottaWall: C('#cc8262'),
    ochreWall: C('#d9ac76'),
    cliffBasalt: C('#54413a'),
    cliffScoria: C('#854a39'),
    cliffOchre: C('#a87652'),
    cliffPumice: C('#bfa992'),
    curbColor: C('#e0d0b4'),
    roadColor: C('#866544'),
    bridgeWood: C('#bf744e'),
    trunkColor: C('#6b4a38'),
    bankSand: C('#dec9a8'),
    snowTint: C('#faf6ee'),
    daySkyTint: C('#f0dfc2'),
    trees: {
      deciduous: {
        spring: ['#7c8e52', '#899b5d', '#6e7f48', '#95a667', '#61713f'],
        summer: ['#708248', '#7d8f52', '#63743f', '#889a5c', '#576737'],
        autumn: ['#c9863e', '#b85c3a', '#d6a24c', '#a65236', '#987640'],
        winter: ['#d4cfc6', '#dfdAD1', '#c6c0b6', '#e8e4dc', '#b8b2a8'],
      },
      cherry: {
        spring: ['#d6786e', '#e08b82', '#c7665c', '#e89e96', '#cf7066'],
        summer: ['#849656', '#91a362', '#76884c', '#8b9d5c'],
        autumn: ['#d48842', '#c25e3c', '#dfa652', '#b45236'],
        winter: ['#e6dfd6', '#efe8e0', '#dad2c8', '#f5f0e8'],
      },
      evergreen: {
        spring: ['#48664e', '#537259', '#3e5943'],
        summer: ['#405e47', '#4a6951', '#37523d'],
        autumn: ['#465e4d', '#516a58', '#3c5142'],
        winter: ['#5a726d', '#667e79', '#4f6560'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d2c5a0'),
        grassLight: C('#b29c72'),
        grassMid: C('#9e8860'),
        grassDark: C('#86724e'),
        pathColor: C('#916e4b'),
        waterShore: C('#9cc8be'),
        waterShallow: C('#589899'),
        waterDeep: C('#2f6470'),
        waterFoam: C('#f5efe2'),
        particleColor: C('#f5c2b2'),
        particleAlpha: 0.55,
      },
      summer: {
        skyBg: C('#c9be96'),
        grassLight: C('#ad966b'),
        grassMid: C('#998259'),
        grassDark: C('#816c48'),
        pathColor: C('#94714d'),
        waterShore: C('#94c2b8'),
        waterShallow: C('#509092'),
        waterDeep: C('#285c69'),
        waterFoam: C('#f6efe0'),
        particleColor: C('#ffe4b0'),
        particleAlpha: 0.30,
      },
      autumn: {
        skyBg: C('#d9c298'),
        grassLight: C('#b8965c'),
        grassMid: C('#a4834b'),
        grassDark: C('#8c6e3c'),
        pathColor: C('#8e6b48'),
        waterShore: C('#9abeb8'),
        waterShallow: C('#5c8e94'),
        waterDeep: C('#345e6c'),
        waterFoam: C('#f5eee0'),
        particleColor: C('#ec9642'),
        particleAlpha: 0.65,
      },
      winter: {
        skyBg: C('#dfd9d0'),
        grassLight: C('#f2eee6'),
        grassMid: C('#e7e3db'),
        grassDark: C('#d9d5cd'),
        pathColor: C('#eee8df'),
        waterShore: C('#cad8d5'),
        waterShallow: C('#8caeb0'),
        waterDeep: C('#567c86'),
        waterFoam: C('#faf7f0'),
        particleColor: C('#fffdf8'),
        particleAlpha: 0.90,
      },
    },
  },
};

// ============================================================================
// CONTINUOUS 24-HOUR SOLAR & SANTORINI GOLDEN SUNSET KEYFRAMES (0.0 .. 24.0)
// Warm-Key / Cool-Shadow ("暖光冷影") Calibration
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#192338'), sunColor: C('#7c98cc'), sunInt: 0.48, hemiSky: C('#384e78'), hemiGnd: C('#192232'), hemiInt: 0.60, ambCol: C('#32456b'), ambInt: 0.28, night: 1.0,  surfaceMul: 0.56 },
  { h: 4.5,  skyTint: C('#1f2940'), sunColor: C('#869fd0'), sunInt: 0.50, hemiSky: C('#3f5582'), hemiGnd: C('#1c2536'), hemiInt: 0.62, ambCol: C('#374972'), ambInt: 0.28, night: 0.96, surfaceMul: 0.58 },
  { h: 6.8,  skyTint: C('#e0b39e'), sunColor: C('#ffbe88'), sunInt: 1.85, hemiSky: C('#c8b6c6'), hemiGnd: C('#52584d'), hemiInt: 0.92, ambCol: C('#b8a6b2'), ambInt: 0.24, night: 0.28, surfaceMul: 0.88 },
  { h: 8.5,  skyTint: C('#bad6e8'), sunColor: C('#ffeed2'), sunInt: 2.48, hemiSky: C('#a4cee8'), hemiGnd: C('#546652'), hemiInt: 1.04, ambCol: C('#a2c4da'), ambInt: 0.22, night: 0.0,  surfaceMul: 0.98 },
  { h: 12.5, skyTint: C('#b4d4ea'), sunColor: C('#fff1d8'), sunInt: 2.66, hemiSky: C('#a8d2ee'), hemiGnd: C('#526450'), hemiInt: 1.06, ambCol: C('#a6c8de'), ambInt: 0.21, night: 0.0,  surfaceMul: 1.00 },
  { h: 15.6, skyTint: C('#d2d8d6'), sunColor: C('#ffdfa8'), sunInt: 2.66, hemiSky: C('#acc6de'), hemiGnd: C('#6e624c'), hemiInt: 0.98, ambCol: C('#afc2d2'), ambInt: 0.22, night: 0.0,  surfaceMul: 0.99 },
  // 18.0: Iconic Oia Aegean Golden Hour Sunset — warm amber-coral sun + violet-slate cool caldera shadows + early glowing windows!
  { h: 18.0, skyTint: C('#d99b7e'), sunColor: C('#ff9654'), sunInt: 2.08, hemiSky: C('#b88fa4'), hemiGnd: C('#4b4648'), hemiInt: 0.88, ambCol: C('#ab8898'), ambInt: 0.25, night: 0.46, surfaceMul: 0.86 },
  { h: 19.3, skyTint: C('#394768'), sunColor: C('#be988a'), sunInt: 0.82, hemiSky: C('#586f9e'), hemiGnd: C('#293142'), hemiInt: 0.72, ambCol: C('#4a5f88'), ambInt: 0.29, night: 0.88, surfaceMul: 0.66 },
  { h: 21.2, skyTint: C('#1d2740'), sunColor: C('#849ed0'), sunInt: 0.52, hemiSky: C('#3d527f'), hemiGnd: C('#1b2434'), hemiInt: 0.62, ambCol: C('#354870'), ambInt: 0.29, night: 1.0,  surfaceMul: 0.58 },
  { h: 24.0, skyTint: C('#192338'), sunColor: C('#7c98cc'), sunInt: 0.48, hemiSky: C('#384e78'), hemiGnd: C('#192232'), hemiInt: 0.60, ambCol: C('#32456b'), ambInt: 0.28, night: 1.0,  surfaceMul: 0.56 },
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
    hemiIntensity: 1.05,
    ambientColor: new THREE.Color(),
    ambientIntensity: 0.25,
    exposure: 1.03,
    grassLight: new THREE.Color(),
    grassMid: new THREE.Color(),
    grassDark: new THREE.Color(),
    pathColor: new THREE.Color(),
    waterShore: new THREE.Color(),
    waterShallow: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterFoam: new THREE.Color(),
    particleColor: new THREE.Color(),
    particleAlpha: 0.5,
    marbleLower: new THREE.Color(),
    marbleUpper: new THREE.Color(),
    marbleCap: new THREE.Color(),
    buildingWall: new THREE.Color(),
    buildingRoof: new THREE.Color(),
    buildingAccent: new THREE.Color(),
    blueDome: new THREE.Color(),
    terracottaWall: new THREE.Color(),
    ochreWall: new THREE.Color(),
    cliffBasalt: new THREE.Color(),
    cliffScoria: new THREE.Color(),
    cliffOchre: new THREE.Color(),
    cliffPumice: new THREE.Color(),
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
  const nightWaterDark = new THREE.Color('#1d314d');
  const nightGrassTint = new THREE.Color('#323d52');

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
    const cfgA = STYLE_CONFIGS[fromStyleKey] || STYLE_CONFIGS.storybook || STYLE_CONFIGS.pastel;
    const cfgB = STYLE_CONFIGS[toStyleKey] || STYLE_CONFIGS.storybook || STYLE_CONFIGS.pastel;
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

    const styleColorKeys = [
      'marbleLower',
      'marbleUpper',
      'marbleCap',
      'buildingWall',
      'buildingRoof',
      'buildingAccent',
      'blueDome',
      'terracottaWall',
      'ochreWall',
      'cliffBasalt',
      'cliffScoria',
      'cliffOchre',
      'cliffPumice',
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

    // 24-hour Solar Arc across the Southern Aegean Caldera:
    // Rises East (+X, +Z), arcs high over the South Caldera (+Z), sets in the West-Southwest (-X, +Z)
    // right in front of Oia Castle & the Windmills at 18:00!
    if (wrapped >= 5.6 && wrapped <= 19.0) {
      const dayFrac = (wrapped - 5.6) / (19.0 - 5.6);
      const azimuth = Math.PI * dayFrac; // 0 = East (+X), PI/2 = South (+Z), PI = West (-X)
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 195;
      const sx = Math.cos(azimuth) * dist * (0.72 + 0.28 * (1 - elev));
      const sy = 28 + elev * 138;
      const sz = 68 + Math.sin(azimuth) * 95;
      blended.sunPos.set(sx, sy, sz);
    } else {
      blended.sunPos.set(-105, 125, 95);
    }

    const duskOrNightBlend = Math.min(
      1,
      night * 0.92 +
        (wrapped > 16.5 && wrapped < 19.4 ? 0.44 : 0) +
        (wrapped > 5.5 && wrapped < 7.4 ? 0.34 : 0)
    );
    blended.skyBg.lerp(timeSky, duskOrNightBlend);
    blended.fogColor.copy(blended.skyBg).lerp(timeSky, 0.35);

    if (night > 0.01) {
      blended.grassLight.lerp(nightGrassTint, night * (0.45 - winter * 0.16));
      blended.grassMid.lerp(nightGrassTint, night * (0.48 - winter * 0.16));
      blended.grassDark.lerp(nightGrassTint, night * (0.5 - winter * 0.16));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#7f8da6'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.42);
      blended.waterShallow.lerp(nightWaterDark, night * 0.48);
      blended.waterDeep.lerp(new THREE.Color('#15243d'), night * 0.54);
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
