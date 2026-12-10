import * as THREE from 'three';

/**
 * Decoupled 3-axis Atmosphere Controller for Xingping Ancient Town · Li River (兴坪古镇 · 桂林漓江):
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine (default!)
 *   2. Season     : spring | summer | autumn | winter
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) driving solar arc, moonlight, twilight tint,
 *                   warm red old-street lanterns, and cormorant fishing boat fires independently of season!
 */

export const STYLE_META = {
  pastel: {
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'XINGPING · LI RIVER',
    enSub: '桂林山水柔彩画卷 · 兴坪古镇 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'XINGPING MAQUETTE',
    enSub: '暖木白模展台 · 兴坪古镇 1:1 微缩',
    swatch: '#d8c8ae',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘山水',
    enTitle: 'XINGPING · LI RIVER',
    enSub: '青绿漓江峰林 · 兴坪古镇 1:1 微缩',
    swatch: '#67c253',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'XINGPING · GUILIN',
    enSub: '黄金时刻明信片 · 兴坪古镇 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'XINGPING · WATERCOLOR',
    enSub: '烟雨漓江柔雾水彩 · 兴坪古镇 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'XINGPING · STORYBOOK',
    enSub: '明快暖阳水粉绘本 · 兴坪古镇 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'XINGPING · LI RIVER',
    enSub: '桂林漓江细笔绘本 · 兴坪古镇 1:1 微缩',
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

function cloneStyle(base, overrides) {
  const out = {
    ...base,
    ...overrides,
    seasons: {
      spring: { ...base.seasons.spring, ...(overrides.seasons?.spring || {}) },
      summer: { ...base.seasons.summer, ...(overrides.seasons?.summer || {}) },
      autumn: { ...base.seasons.autumn, ...(overrides.seasons?.autumn || {}) },
      winter: { ...base.seasons.winter, ...(overrides.seasons?.winter || {}) },
    },
    trees: overrides.trees || base.trees,
  };
  return out;
}

const PAINTERLY_BASE = {
  gouacheStrength: 0.0,
  chromaBoost: 1.0,
  brushAmp: 1.0,
  edgeShift: 1.0,
  edgeFreq: 1.0,
  exposureMul: 1.04,
  marbleLower: C('#f2eadb'),
  marbleUpper: C('#e3d9c6'),
  marbleCap: C('#fbf7ee'),
  buildingWall: C('#e8e0cf'),
  buildingRoof: C('#6e7c8a'),
  buildingAccent: C('#7d858c'),
  bronzeCorona: C('#c77a4a'),
  curbColor: C('#e7decb'),
  roadColor: C('#8d9398'),
  bridgeWood: C('#b88964'),
  trunkColor: C('#786048'),
  bankSand: C('#e5d9bf'),
  limestoneRock: C('#cfc9bc'),
  snowTint: C('#f7fbff'),
  daySkyTint: C('#cfece6'),
  trees: {
    deciduous: {
      // Subtropical Guilin jade-emerald karst canopy
      spring: ['#68b862', '#7ec66d', '#55a658', '#90d178', '#4a9852'],
      summer: ['#56a858', '#6cb862', '#47964d', '#7dc46c', '#3d8846'],
      autumn: ['#d8a94e', '#c97e4a', '#e6c360', '#a89f52', '#759f58', '#d48d48'],
      winter: ['#a9c2b8', '#bed2c9', '#94b0a8', '#d2e0da', '#82a09a'],
    },
    bamboo: {
      // Iconic Li River Phoenix-Tail Bamboo (凤尾竹林!)
      spring: ['#8cd46e', '#9ee07a', '#76c260', '#a8e686', '#6ab558'],
      summer: ['#78c662', '#8cd46e', '#65b454', '#98dc78', '#58a64c'],
      autumn: ['#a4be66', '#b8ca70', '#8eae5c', '#c6d27a', '#7da054'],
      winter: ['#8fb892', '#a4c8a4', '#7ea882', '#b6d4b6'],
    },
    cherry: {
      // Spring Guilin peach & osmanthus blossom accents around old town
      spring: ['#f8a4b8', '#ffbccc', '#f08ea6', '#ffd4de', '#f698ae'],
      summer: ['#7ec264', '#92ce70', '#6cb258', '#88c86a'],
      autumn: ['#f2c252', '#e8a846', '#fad86c', '#dc9040'], // Golden Guilin Osmanthus (桂花!)
      winter: ['#e4eef5', '#f0f6fa', '#d8e6f0', '#f7fbfe'],
    },
    evergreen: {
      spring: ['#3d8a68', '#4b9875', '#337a5b'],
      summer: ['#358060', '#438f6d', '#2c7054'],
      autumn: ['#427c62', '#4f8a6e', '#386e56'],
      winter: ['#4c7e7c', '#5b8e8a', '#406f6e'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#c2e8df'),
      grassLight: C('#8aca68'),
      grassMid: C('#74ba5c'),
      grassDark: C('#5ea852'),
      pathColor: C('#dfd6c4'),
      // Celadon-emerald Li River jade water!
      waterShore: C('#bce8dc'),
      waterShallow: C('#7fd2c6'),
      waterDeep: C('#53aeb0'),
      waterFoam: C('#f7fffb'),
      particleColor: C('#ffd2dc'),
      particleAlpha: 0.78,
    },
    summer: {
      skyBg: C('#b8e4de'),
      grassLight: C('#78be5e'),
      grassMid: C('#63ac52'),
      grassDark: C('#4f9a48'),
      pathColor: C('#e4dcc9'),
      waterShore: C('#b0e6d8'),
      waterShallow: C('#70cbbd'),
      waterDeep: C('#46a2a8'),
      waterFoam: C('#f9fffc'),
      particleColor: C('#fff3a6'),
      particleAlpha: 0.45,
    },
    autumn: {
      skyBg: C('#e8dcb8'),
      grassLight: C('#c8b664'),
      grassMid: C('#b0a056'),
      grassDark: C('#968a4c'),
      pathColor: C('#e7dcc4'),
      waterShore: C('#c2e2d8'),
      waterShallow: C('#84c4bf'),
      waterDeep: C('#5ea0a8'),
      waterFoam: C('#faf7ee'),
      particleColor: C('#f4bc58'), // Autumn Osmanthus petals!
      particleAlpha: 0.80,
    },
    winter: {
      skyBg: C('#cadfea'),
      grassLight: C('#e9f2f5'),
      grassMid: C('#dce8ee'),
      grassDark: C('#cbdbe4'),
      pathColor: C('#e8eff2'),
      waterShore: C('#cfe8ec'),
      waterShallow: C('#96c9d2'),
      waterDeep: C('#6ca6bc'),
      waterFoam: C('#ffffff'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.92,
    },
  },
};

// Base daylight surface & foliage palettes per ALL 7 Styles × 4 Seasons!
export const STYLE_CONFIGS = {
  pastel: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    exposureMul: 1.04,
    marbleLower: C('#f5efe4'),
    marbleUpper: C('#e7dfd2'),
    marbleCap: C('#faf6ef'),
    buildingWall: C('#dfd6d8'),
    buildingRoof: C('#9499a8'),
    buildingAccent: C('#a89eb0'),
    bronzeCorona: C('#c48c78'),
    curbColor: C('#e7e0d4'),
    roadColor: C('#868a96'),
    bridgeWood: C('#d79c84'),
    trunkColor: C('#86706b'),
    bankSand: C('#e2d8c5'),
    limestoneRock: C('#dcd7d2'),
    snowTint: C('#f4f6fc'),
    daySkyTint: C('#d6e5e8'),
    trees: {
      deciduous: {
        spring: ['#82b890', '#94c69e', '#72a882', '#a2cfa8', '#689e7a'],
        summer: ['#72aa84', '#84ba92', '#649a78', '#90c39a', '#5a8f6e'],
        autumn: ['#dfa15a', '#d6825c', '#e6bd68', '#c67358', '#ba945a'],
        winter: ['#c5cedb', '#d4dce6', '#b7c1d1', '#dce3ed', '#aeb9ca'],
      },
      bamboo: {
        spring: ['#96c99a', '#a6d6a6', '#84b88c', '#b2deb2'],
        summer: ['#84bc8c', '#96ca9a', '#74ac80', '#a2d2a4'],
        autumn: ['#bcc488', '#cbd096', '#aab47c'],
        winter: ['#b8ccc6', '#c8d8d4', '#a8beb8'],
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
        skyBg: C('#b8d9ce'),
        grassLight: C('#74a882'),
        grassMid: C('#689c78'),
        grassDark: C('#5c8f6e'),
        pathColor: C('#ede6da'),
        waterShore: C('#bee4dc'),
        waterShallow: C('#8ac4c6'),
        waterDeep: C('#629ab0'),
        waterFoam: C('#f4faf9'),
        particleColor: C('#fad0dc'),
        particleAlpha: 0.82,
      },
      summer: {
        skyBg: C('#a8d0c4'),
        grassLight: C('#669b78'),
        grassMid: C('#5b8f6e'),
        grassDark: C('#508264'),
        pathColor: C('#f2ece0'),
        waterShore: C('#b5e2d8'),
        waterShallow: C('#7abec0'),
        waterDeep: C('#5490a8'),
        waterFoam: C('#f2f9f8'),
        particleColor: C('#fff6d6'),
        particleAlpha: 0.35,
      },
      autumn: {
        skyBg: C('#d7caa8'),
        grassLight: C('#b7a068'),
        grassMid: C('#ad945e'),
        grassDark: C('#9f8652'),
        pathColor: C('#ede2cf'),
        waterShore: C('#b0ccc8'),
        waterShallow: C('#82aab5'),
        waterDeep: C('#5a8296'),
        waterFoam: C('#f5f0e6'),
        particleColor: C('#e39c4f'),
        particleAlpha: 0.80,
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
        particleAlpha: 0.94,
      },
    },
  },

  maquette: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    exposureMul: 1.02,
    marbleLower: C('#faf8f3'),
    marbleUpper: C('#eee9df'),
    marbleCap: C('#ffffff'),
    buildingWall: C('#dfd4c2'),
    buildingRoof: C('#c7bca9'),
    buildingAccent: C('#bfa98a'),
    bronzeCorona: C('#b38b67'),
    curbColor: C('#e4dac8'),
    roadColor: C('#a19a8e'),
    bridgeWood: C('#c79f72'),
    trunkColor: C('#9c8468'),
    bankSand: C('#e6dcc9'),
    limestoneRock: C('#dcd5c8'),
    snowTint: C('#f8f9fb'),
    daySkyTint: C('#e8e5dd'),
    trees: {
      deciduous: {
        spring: ['#92a882', '#a2b790', '#829974', '#aebf9a', '#768d6a'],
        summer: ['#809972', '#90a880', '#708a64', '#9cb28a', '#667f5c'],
        autumn: ['#d3a664', '#c5875a', '#dfbe74', '#b68e5e', '#9c8a5e'],
        winter: ['#d8dad6', '#e4e5e0', '#cbcec9', '#ebece8', '#bfc3be'],
      },
      bamboo: {
        spring: ['#a2b68c', '#b0c298', '#92a87e'],
        summer: ['#92a87e', '#a2b68c', '#829970'],
        autumn: ['#b8b27c', '#c6be88', '#a8a270'],
        winter: ['#c6ccc4', '#d4dad2', '#b8beb6'],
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
        skyBg: C('#dad5c7'),
        grassLight: C('#869978'),
        grassMid: C('#7c8e6e'),
        grassDark: C('#708264'),
        pathColor: C('#ece2d0'),
        waterShore: C('#d2e4de'),
        waterShallow: C('#a2c8c0'),
        waterDeep: C('#79a6a6'),
        waterFoam: C('#f7f5f0'),
        particleColor: C('#f3ddd8'),
        particleAlpha: 0.55,
      },
      summer: {
        skyBg: C('#d1cec2'),
        grassLight: C('#788c6a'),
        grassMid: C('#6e8260'),
        grassDark: C('#647657'),
        pathColor: C('#f0e7d6'),
        waterShore: C('#cbe1dc'),
        waterShallow: C('#94bfb9'),
        waterDeep: C('#6a9a9e'),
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

  painterly: PAINTERLY_BASE,

  postcard: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 1.0,
    edgeShift: 1.0,
    edgeFreq: 1.0,
    exposureMul: 1.05,
    marbleLower: C('#f5e8cf'),
    marbleUpper: C('#e6d5b8'),
    marbleCap: C('#fbf1de'),
    buildingWall: C('#dfc7a8'),
    buildingRoof: C('#7a736b'),
    buildingAccent: C('#9c745c'),
    bronzeCorona: C('#a85e43'),
    curbColor: C('#e2d2b5'),
    roadColor: C('#867c72'),
    bridgeWood: C('#c9764f'),
    trunkColor: C('#6e4c3a'),
    bankSand: C('#e4cfab'),
    limestoneRock: C('#d8ccb5'),
    snowTint: C('#fbf7f0'),
    daySkyTint: C('#f3e3c6'),
    trees: {
      deciduous: {
        spring: ['#7ca458', '#90b464', '#6b924e', '#a0be6e', '#5d8246'],
        summer: ['#6c964e', '#80a85a', '#5c8444', '#8eb464', '#50743d'],
        autumn: ['#df8d3b', '#cc583a', '#eab949', '#b8683a', '#a68242'],
        winter: ['#dad5cc', '#e5e0d7', '#ccc6bc', '#ede9e1', '#bfb8ae'],
      },
      bamboo: {
        spring: ['#9ab464', '#acc270', '#86a258'],
        summer: ['#86a658', '#98b464', '#74944c'],
        autumn: ['#c8ae58', '#d6bc64', '#b49c4c'],
        winter: ['#c2c4b4', '#d0d2c2', '#b2b4a4'],
      },
      cherry: {
        spring: ['#ef9c88', '#f5b5a2', '#e28471', '#f8cab9', '#ea927d'],
        summer: ['#95ad5e', '#a4b96a', '#849c52', '#9db364'],
        autumn: ['#e89643', '#d4633e', '#f0c052', '#c6553b'],
        winter: ['#ede6de', '#f5efe8', '#e2dad1', '#faf6f0'],
      },
      evergreen: {
        spring: ['#467459', '#528064', '#3b664d'],
        summer: ['#3d6b52', '#48775c', '#345e48'],
        autumn: ['#486655', '#547360', '#3d5749'],
        winter: ['#5d7873', '#6a8580', '#516b66'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d5d1a8'),
        grassLight: C('#749254'),
        grassMid: C('#68864a'),
        grassDark: C('#5c7840'),
        pathColor: C('#efe0c3'),
        waterShore: C('#a8d8ca'),
        waterShallow: C('#64b0a6'),
        waterDeep: C('#3a7c7e'),
        waterFoam: C('#f8f2e4'),
        particleColor: C('#f7c3b2'),
        particleAlpha: 0.78,
      },
      summer: {
        skyBg: C('#cbd0a0'),
        grassLight: C('#668448'),
        grassMid: C('#5c7840'),
        grassDark: C('#506c38'),
        pathColor: C('#f2e3c6'),
        waterShore: C('#9cd4c4'),
        waterShallow: C('#54a89e'),
        waterDeep: C('#2e7276'),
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
        particleAlpha: 0.84,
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
        particleAlpha: 0.94,
      },
    },
  },

  // 5. Misty Watercolor Storybook (柔雾绘本 — poetic misty ink-wash Guilin!)
  storybook_soft: cloneStyle(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 0.86,
    brushAmp: 0.72,
    edgeShift: 0.65,
    edgeFreq: 1.25,
    exposureMul: 1.04,
    limestoneRock: C('#d4d0c5'),
    seasons: {
      spring: {
        skyBg: C('#cde6e0'),
        grassLight: C('#95c47c'),
        grassMid: C('#82b470'),
        grassDark: C('#6fa264'),
        waterShore: C('#c8ebe2'),
        waterShallow: C('#92d2ca'),
        waterDeep: C('#6cb4b8'),
      },
      summer: {
        skyBg: C('#c4e2de'),
        grassLight: C('#84b872'),
        grassMid: C('#72a866'),
        grassDark: C('#60985c'),
      },
    },
  }),

  // 6. Warm Sun Storybook (暖阳绘本 — lively vivid gouache!)
  storybook: cloneStyle(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.06,
    brushAmp: 0.88,
    edgeShift: 0.85,
    edgeFreq: 1.05,
    exposureMul: 1.05,
  }),

  // 7. Fine Brush Storybook (细笔绘本 — DEFAULT! Crisp restrained gouache brushwork!)
  storybook_fine: cloneStyle(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.04,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
    exposureMul: 1.05,
  }),
};

// ============================================================================
// CONTINUOUS 24-HOUR SOLAR & TWILIGHT KEYFRAMES (0.0 .. 24.0)
// Warm-Key / Cool-Shadow ("暖光冷影") Soft Low-Poly Miniature Diorama Calibration!
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#2a548a'), sunColor: C('#b6d6ff'), sunInt: 0.90, hemiSky: C('#6494d0'), hemiGnd: C('#2d4d74'), hemiInt: 0.96, ambCol: C('#4874b2'), ambInt: 0.38, night: 1.0,  surfaceMul: 0.80 },
  { h: 4.5,  skyTint: C('#315d94'), sunColor: C('#bddbff'), sunInt: 0.92, hemiSky: C('#6a9ad6'), hemiGnd: C('#31537a'), hemiInt: 0.98, ambCol: C('#4d7ab8'), ambInt: 0.38, night: 0.94, surfaceMul: 0.82 },
  { h: 6.2,  skyTint: C('#f5d0ba'), sunColor: C('#ffc996'), sunInt: 2.02, hemiSky: C('#ebd6da'), hemiGnd: C('#768e76'), hemiInt: 1.18, ambCol: C('#dfd0d6'), ambInt: 0.32, night: 0.25, surfaceMul: 0.95 },
  { h: 8.5,  skyTint: C('#d6eef0'), sunColor: C('#fff2d2'), sunInt: 2.52, hemiSky: C('#eef9fa'), hemiGnd: C('#80a678'), hemiInt: 1.32, ambCol: C('#dcecf0'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.02 },
  { h: 12.5, skyTint: C('#d6edf0'), sunColor: C('#fff4d8'), sunInt: 2.64, hemiSky: C('#f4fafc'), hemiGnd: C('#84aa7c'), hemiInt: 1.34, ambCol: C('#e0eef2'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.04 },
  { h: 15.5, skyTint: C('#ebe8d8'), sunColor: C('#ffe6b6'), sunInt: 2.56, hemiSky: C('#f7efd8'), hemiGnd: C('#90a674'), hemiInt: 1.30, ambCol: C('#ebe4d0'), ambInt: 0.34, night: 0.0,  surfaceMul: 1.03 },
  { h: 17.8, skyTint: C('#f2bfa2'), sunColor: C('#ffaa6a'), sunInt: 2.15, hemiSky: C('#e8c0c8'), hemiGnd: C('#76726a'), hemiInt: 1.14, ambCol: C('#deb8c0'), ambInt: 0.34, night: 0.35, surfaceMul: 0.93 },
  { h: 19.2, skyTint: C('#426ba2'), sunColor: C('#d4d2e4'), sunInt: 1.12, hemiSky: C('#769ed4'), hemiGnd: C('#3c5678'), hemiInt: 0.98, ambCol: C('#5f86be'), ambInt: 0.38, night: 0.84, surfaceMul: 0.84 },
  { h: 21.0, skyTint: C('#2e5990'), sunColor: C('#b8d8ff'), sunInt: 0.92, hemiSky: C('#6898d4'), hemiGnd: C('#2f4f76'), hemiInt: 0.96, ambCol: C('#4a76b4'), ambInt: 0.38, night: 1.0,  surfaceMul: 0.80 },
  { h: 24.0, skyTint: C('#2a548a'), sunColor: C('#b6d6ff'), sunInt: 0.90, hemiSky: C('#6494d0'), hemiGnd: C('#2d4d74'), hemiInt: 0.96, ambCol: C('#4874b2'), ambInt: 0.38, night: 1.0,  surfaceMul: 0.80 },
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
    weights, // [spring, summer, autumn, winter]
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
    grassLight: new THREE.Color(),
    grassMid: new THREE.Color(),
    grassDark: new THREE.Color(),
    pathColor: new THREE.Color(),
    waterShore: new THREE.Color(),
    waterShallow: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterFoam: new THREE.Color(),
    particleColor: new THREE.Color(),
    particleAlpha: 0.80,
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
    limestoneRock: new THREE.Color(),
    snowTint: new THREE.Color(),
    gouacheStrength: 1.0,
    chromaBoost: 1.04,
    brushAmp: 0.44,
    edgeShift: 0.42,
    edgeFreq: 1.55,
  };

  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const timeSky = new THREE.Color();
  const nightWaterDark = new THREE.Color('#25537d');
  const nightGrassTint = new THREE.Color('#2f5978');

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
      'marbleLower', 'marbleUpper', 'marbleCap',
      'buildingWall', 'buildingRoof', 'buildingAccent',
      'bronzeCorona', 'curbColor', 'roadColor', 'bridgeWood',
      'trunkColor', 'bankSand', 'limestoneRock', 'snowTint',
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
      const dist = 185;
      const sx = Math.cos(azimuth) * dist * (0.65 + 0.35 * (1 - elev));
      const sy = 32 + elev * 135;
      const sz = 44 + Math.sin(azimuth) * 85 - (activeStyleKey === 'postcard' ? 0 : 10);
      blended.sunPos.set(sx, sy, sz);
    } else {
      blended.sunPos.set(-95, 125, 72);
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
      blended.grassLight.lerp(nightGrassTint, night * (0.45 - winter * 0.16));
      blended.grassMid.lerp(nightGrassTint, night * (0.48 - winter * 0.16));
      blended.grassDark.lerp(nightGrassTint, night * (0.50 - winter * 0.16));
      blended.pathColor.multiplyScalar(0.65 + 0.35 * surfMul).lerp(new THREE.Color('#7f8da6'), night * 0.25);
      blended.waterShore.lerp(nightWaterDark, night * 0.42);
      blended.waterShallow.lerp(nightWaterDark, night * 0.48);
      blended.waterDeep.lerp(new THREE.Color('#18304a'), night * 0.52);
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
