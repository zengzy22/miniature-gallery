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
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'BADALING GREAT WALL',
    enSub: '柔彩山水插画 · 八达岭长城 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'BADALING MAQUETTE',
    enSub: '暖木白模展台 · 八达岭长城 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘园林',
    enTitle: 'BADALING GREAT WALL',
    enSub: '燕山晴岚 · 八达岭长城 1:1 微缩',
    swatch: '#6ec458',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'THE GREAT WALL · BADALING',
    enSub: '黄金时刻明信片 · 八达岭长城 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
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
    exposureMul: 1.06,
    marbleLower: C('#f2ecdc'),
    marbleUpper: C('#e1dac7'),
    marbleCap: C('#f8f4ea'),
    buildingWall: C('#a6adb4'),
    buildingRoof: C('#ded7c6'),
    buildingAccent: C('#848c95'),
    bronzeCorona: C('#96684a'),
    curbColor: C('#dcd6c7'),
    roadColor: C('#6b727d'),
    bridgeWood: C('#cf885e'),
    trunkColor: C('#6e513b'),
    bankSand: C('#dfd2b0'),
    snowTint: C('#f3f8ff'),
    daySkyTint: C('#c8e4ff'),
    trees: {
      deciduous: {
        spring: ['#6dc048', '#7fce55', '#5cad3e', '#8cd65f', '#4e9c37'],
        summer: ['#4da63b', '#5fb845', '#3e9234', '#70c44e', '#35822f'],
        // Vivid withered golden-yellow, burnt amber, rust & maple red autumn canopy!
        autumn: ['#de9a35', '#cc5d35', '#e8be43', '#b84632', '#b0843c', '#c97636'],
        winter: ['#c2d0de', '#d2dfeb', '#b2c2d2', '#dce7f2', '#a6b7c9'],
      },
      cherry: {
        spring: ['#f59fb9', '#f9bed0', '#ea83a4', '#fcd4df', '#f193b0'],
        summer: ['#6fbd4c', '#82cb5c', '#5fad42', '#78c454'],
        autumn: ['#e59d40', '#d1653c', '#ecc44d', '#c25238'],
        winter: ['#e4e9f2', '#eef2f9', '#d7dfec', '#f4f7fc'],
      },
      evergreen: {
        spring: ['#397c40', '#448a48', '#2f6d37'],
        summer: ['#2f7339', '#3b8142', '#266331'],
        autumn: ['#38644c', '#437054', '#2e5541'],
        winter: ['#47746d', '#54827a', '#3c655f'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#93ce86'),
        // Fresh uniform meadow green — slightly lighter, strictly preserving Lawn > Park Trees > Street Trees depth!
        grassLight: C('#5a9a46'),
        grassMid: C('#518f3f'),
        grassDark: C('#478237'),
        pathColor: C('#efe8d3'),
        waterShore: C('#8fe0d8'),
        waterShallow: C('#46b3cb'),
        waterDeep: C('#2276a6'),
        waterFoam: C('#f3fbff'),
        particleColor: C('#fbd0dd'),
        particleAlpha: 0.88,
      },
      summer: {
        skyBg: C('#80bf72'),
        grassLight: C('#4c8b3d'),
        grassMid: C('#438036'),
        grassDark: C('#3a732f'),
        pathColor: C('#f2ecda'),
        waterShore: C('#7ddad2'),
        waterShallow: C('#37acc8'),
        waterDeep: C('#1c6da0'),
        waterFoam: C('#effaff'),
        particleColor: C('#fff4c4'),
        particleAlpha: 0.35,
      },
      // Authentic dry withered yellow-ochre autumn park lawn (uniform & deeper than golden canopies!)
      autumn: {
        skyBg: C('#d8c496'),
        grassLight: C('#b09148'),
        grassMid: C('#a3843e'),
        grassDark: C('#927434'),
        pathColor: C('#ebe0c8'),
        waterShore: C('#9bc8cf'),
        waterShallow: C('#589bb8'),
        waterDeep: C('#306a94'),
        waterFoam: C('#f6f0e4'),
        particleColor: C('#e8943a'),
        particleAlpha: 0.86,
      },
      winter: {
        skyBg: C('#cfe0f2'),
        grassLight: C('#eff5fc'),
        grassMid: C('#e2ecf7'),
        grassDark: C('#d2e0f0'),
        pathColor: C('#eaf0f8'),
        waterShore: C('#c8e4f5'),
        waterShallow: C('#84b9d9'),
        waterDeep: C('#4c84b3'),
        waterFoam: C('#f7fbff'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.98,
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
// Balanced miniature lighting: crisp ground shadows softened ~15% for airy legibility!
// ============================================================================
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#1a233b'), sunColor: C('#7c98cc'), sunInt: 0.48, hemiSky: C('#374c78'), hemiGnd: C('#182030'), hemiInt: 0.56, ambCol: C('#33456b'), ambInt: 0.31, night: 1.0,  surfaceMul: 0.56 },
  { h: 4.5,  skyTint: C('#1f2842'), sunColor: C('#869fd0'), sunInt: 0.50, hemiSky: C('#3e5380'), hemiGnd: C('#1b2333'), hemiInt: 0.58, ambCol: C('#384a72'), ambInt: 0.32, night: 0.96, surfaceMul: 0.58 },
  { h: 6.2,  skyTint: C('#e8b19c'), sunColor: C('#ffb982'), sunInt: 1.78, hemiSky: C('#dab5bc'), hemiGnd: C('#5c564e'), hemiInt: 0.82, ambCol: C('#c7a8ae'), ambInt: 0.28, night: 0.35, surfaceMul: 0.86 },
  { h: 8.5,  skyTint: C('#d4e8f8'), sunColor: C('#fff3d9'), sunInt: 2.68, hemiSky: C('#c2dff9'), hemiGnd: C('#627b52'), hemiInt: 0.94, ambCol: C('#c6ddf5'), ambInt: 0.26, night: 0.0,  surfaceMul: 0.98 },
  { h: 12.5, skyTint: C('#d0e9ff'), sunColor: C('#fff7e8'), sunInt: 3.06, hemiSky: C('#c4e3fc'), hemiGnd: C('#5f794d'), hemiInt: 0.96, ambCol: C('#cae1f7'), ambInt: 0.24, night: 0.0,  surfaceMul: 1.00 },
  { h: 15.5, skyTint: C('#deead8'), sunColor: C('#ffedc7'), sunInt: 2.90, hemiSky: C('#c8dbf0'), hemiGnd: C('#65754d'), hemiInt: 0.92, ambCol: C('#cdd8e6'), ambInt: 0.24, night: 0.0,  surfaceMul: 0.99 },
  { h: 17.8, skyTint: C('#e3a782'), sunColor: C('#ff9e5c'), sunInt: 2.02, hemiSky: C('#ce9a9e'), hemiGnd: C('#564a42'), hemiInt: 0.80, ambCol: C('#ba8e96'), ambInt: 0.28, night: 0.42, surfaceMul: 0.84 },
  { h: 19.2, skyTint: C('#3b496b'), sunColor: C('#c29c8a'), sunInt: 0.82, hemiSky: C('#5c72a3'), hemiGnd: C('#2b3242'), hemiInt: 0.68, ambCol: C('#4d618a'), ambInt: 0.32, night: 0.88, surfaceMul: 0.66 },
  { h: 21.0, skyTint: C('#1f2942'), sunColor: C('#849ed0'), sunInt: 0.52, hemiSky: C('#3d527f'), hemiGnd: C('#1b2333'), hemiInt: 0.58, ambCol: C('#364870'), ambInt: 0.32, night: 1.0,  surfaceMul: 0.58 },
  { h: 24.0, skyTint: C('#1a233b'), sunColor: C('#7c98cc'), sunInt: 0.48, hemiSky: C('#374c78'), hemiGnd: C('#182030'), hemiInt: 0.56, ambCol: C('#33456b'), ambInt: 0.31, night: 1.0,  surfaceMul: 0.56 },
];

export function formatClock(hourFloat) {
  const wrapped = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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
  const nightWaterDark = new THREE.Color('#233857');
  const nightGrassTint = new THREE.Color('#324056');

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
    const cfgA = STYLE_CONFIGS[fromStyleKey];
    const cfgB = STYLE_CONFIGS[toStyleKey];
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
    const dist = 240;
    const sx = Math.cos(azimuth) * dist * (0.65 + 0.35 * (1 - elev));
    const sy = 55 + elev * 185;
    const sz = 52 + Math.sin(azimuth) * 95 - (activeStyleKey === 'postcard' ? 0 : 12);
    blended.sunPos.set(sx, sy, sz);
  } else {
    // High gentle moonlight arc above Badaling mountain ridges
    blended.sunPos.set(-125, 168, 92);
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
