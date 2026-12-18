import * as THREE from 'three';

/**
 * Reine, Lofoten (Norway) 3-Axis Atmosphere Controller:
 *   1. Art Style  : pastel | maquette | painterly | postcard | storybook_soft | storybook | storybook_fine
 *   2. Season     : spring | summer | autumn (golden Arctic tundra!) | winter (Arctic snow + aurora!)
 *   3. TimeOfDay  : continuous 24-hour clock (0.0 .. 24.0) with high-latitude Nordic twilight & Aurora night
 */

export const STYLE_META = {
  nordic: { id:'nordic', name:'峡湾水粉', enTitle:'REINE · GOUACHE', enSub:'峡湾水粉', swatch:'#677ea4', bodyClass:'style-nordic' },
  pastel: {
    id: 'pastel',
    name: '纪念碑谷柔彩',
    enTitle: 'REINE · LOFOTEN',
    enSub: '北欧柔彩峡湾 · 罗弗敦 1:1 微缩',
    swatch: '#e8a8bc',
    bodyClass: 'style-pastel',
  },
  maquette: {
    id: 'maquette',
    name: '建筑白模沙盘',
    enTitle: 'REINE MAQUETTE',
    enSub: '暖木白模展台 · 罗弗敦 1:1 微缩',
    swatch: '#d9cbb3',
    bodyClass: 'style-maquette',
  },
  painterly: {
    id: 'painterly',
    name: '清透手绘峡湾',
    enTitle: 'REINE · LOFOTEN',
    enSub: '极地花岗峰峦 · 罗弗敦 1:1 微缩',
    swatch: '#5fa4bd',
    bodyClass: 'style-painterly',
  },
  postcard: {
    id: 'postcard',
    name: '复古明信片',
    enTitle: 'REINE · NORDLAND',
    enSub: '北欧黄金明信片 · 罗弗敦 1:1 微缩',
    swatch: '#e39660',
    bodyClass: 'style-postcard',
  },
  storybook_soft: {
    id: 'storybook_soft',
    name: '柔雾绘本',
    enTitle: 'REINE · WATERCOLOR',
    enSub: '低饱和柔雾水彩 · 罗弗敦 1:1 微缩',
    swatch: '#9eb983',
    bodyClass: 'style-storybook-soft',
  },
  storybook: {
    id: 'storybook',
    name: '暖阳绘本',
    enTitle: 'REINE · STORYBOOK',
    enSub: '明快暖阳绘本 · 罗弗敦 1:1 微缩',
    swatch: '#8ec95e',
    bodyClass: 'style-storybook',
  },
  storybook_fine: {
    id: 'storybook_fine',
    name: '细笔绘本',
    enTitle: 'REINE · LOFOTEN',
    enSub: '细腻收敛手绘绘本 · 罗弗敦 1:1 微缩',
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
  exposureMul: 1.0,
  cliffDark: C('#2c3644'),
  cliffMid: C('#4b5766'),
  cliffRidge: C('#737e8a'),
  buildingWall: C('#e8decb'),
  buildingRoof: C('#252d38'),
  buildingAccent: C('#a62c22'),
  curbColor: C('#c7bba6'),
  roadColor: C('#4c535c'),
  bridgeDeck: C('#c8c1b4'),
  trunkColor: C('#57483c'),
  snowTint: C('#e9f2fb'),
  daySkyTint: C('#8ba8bd'),
  trees: {
    birch: {
      spring: ['#397536', '#4c883b', '#2b6130', '#60963f', '#23522c'],
      summer: ['#275c2e', '#366f35', '#1d4c27', '#487f3a', '#173f22'],
      autumn: ['#cf7620', '#b54122', '#dda02c', '#98331e', '#bd6422'],
      winter: ['#bdd0e2', '#d2e1ee', '#a9bfd4', '#e1ecf6', '#97b0c8'],
    },
    heather: {
      spring: ['#376736', '#49773b', '#2b5730', '#5a7339'],
      summer: ['#24562c', '#346834', '#1c4726', '#447638'],
      autumn: ['#a65928', '#8f3f26', '#c27b2c', '#7c4c2a'],
      winter: ['#c6d6e6', '#d9e5f0', '#b3c5d8', '#e6eff7'],
    },
    evergreen: {
      spring: ['#194635', '#235440', '#13372a'],
      summer: ['#143d2d', '#1e4b38', '#0f3023'],
      autumn: ['#244236', '#2f4e40', '#1b352b'],
      winter: ['#365669', '#426478', '#2a4758'],
    },
  },
  seasons: {
    spring: {
      skyBg: C('#8ba8bd'),
      grassLight: C('#6b883c'),
      grassMid: C('#3c6d39'),
      grassDark: C('#244b31'),
      pathColor: C('#b8aa90'),
      waterShore: C('#2e8599'),
      waterShallow: C('#206284'),
      waterDeep: C('#153d61'),
      waterFoam: C('#d8eef5'),
      particleColor: C('#dceaf4'),
      particleAlpha: 0.24,
    },
    summer: {
      skyBg: C('#7fa1ba'),
      grassLight: C('#577e38'),
      grassMid: C('#2f6133'),
      grassDark: C('#1d422b'),
      pathColor: C('#bfa989'),
      waterShore: C('#2b899e'),
      waterShallow: C('#1c648a'),
      waterDeep: C('#12395c'),
      waterFoam: C('#dcf0f6'),
      particleColor: C('#f7e8be'),
      particleAlpha: 0.16,
    },
    autumn: {
      skyBg: C('#a89e8e'),
      grassLight: C('#bc8136'),
      grassMid: C('#915c2b'),
      grassDark: C('#684224'),
      pathColor: C('#b3a28a'),
      waterShore: C('#3f7887'),
      waterShallow: C('#265573'),
      waterDeep: C('#163654'),
      waterFoam: C('#e4e0d8'),
      particleColor: C('#e08a2f'),
      particleAlpha: 0.65,
    },
    winter: {
      skyBg: C('#92a8be'),
      grassLight: C('#eaf2fa'),
      grassMid: C('#d3e0ed'),
      grassDark: C('#b4c6d9'),
      pathColor: C('#cfdbe7'),
      waterShore: C('#4b82a1'),
      waterShallow: C('#2a5a7f'),
      waterDeep: C('#153354'),
      waterFoam: C('#eef5fb'),
      particleColor: C('#ffffff'),
      particleAlpha: 0.94,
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
    cliffDark: C('#666c7e'),
    cliffMid: C('#7f8596'),
    cliffRidge: C('#9da3b2'),
    buildingWall: C('#f0e8e4'),
    buildingRoof: C('#646a7a'),
    buildingAccent: C('#d47d78'),
    curbColor: C('#e7e0d8'),
    roadColor: C('#868996'),
    bridgeDeck: C('#ece6de'),
    trunkColor: C('#887470'),
    snowTint: C('#f5f7fd'),
    daySkyTint: C('#d8e2f2'),
    trees: {
      birch: {
        spring: ['#8eb48d', '#9ec29b', '#7fa680', '#aacba5', '#749c79'],
        summer: ['#7ca884', '#8cb891', '#6e9a78', '#98c29b', '#659070'],
        autumn: ['#dfa264', '#d68564', '#e8be74', '#c77660', '#be9664'],
        winter: ['#cfd8e6', '#dde4f0', '#c0cadb', '#e6ecf5', '#b5c1d4'],
      },
      heather: {
        spring: ['#82a288', '#90af94', '#74947b', '#9cb99f'],
        summer: ['#73977c', '#82a689', '#668a70', '#8eb093'],
        autumn: ['#cd9470', '#c07e68', '#daa87c', '#b37e6a'],
        winter: ['#dce2ee', '#e8edf6', '#cfd6e4', '#eff3fa'],
      },
      evergreen: {
        spring: ['#618880', '#6d948c', '#567c74'],
        summer: ['#578079', '#638c85', '#4c746e'],
        autumn: ['#5d776f', '#69837a', '#526b64'],
        winter: ['#718c98', '#7e99a5', '#647f8b'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#c8dae8'),
        grassLight: C('#85a688'),
        grassMid: C('#77987c'),
        grassDark: C('#698a70'),
        pathColor: C('#ebe4da'),
        waterShore: C('#b8dde2'),
        waterShallow: C('#82b7cb'),
        waterDeep: C('#5887ad'),
        waterFoam: C('#f6fafe'),
        particleColor: C('#f4dce6'),
        particleAlpha: 0.42,
      },
      summer: {
        skyBg: C('#bdd6e6'),
        grassLight: C('#799e82'),
        grassMid: C('#6c9076'),
        grassDark: C('#5f826a'),
        pathColor: C('#eee7dd'),
        waterShore: C('#b0dcd8'),
        waterShallow: C('#74b2c5'),
        waterDeep: C('#4c7fa6'),
        waterFoam: C('#f4f9fc'),
        particleColor: C('#fff4dc'),
        particleAlpha: 0.25,
      },
      autumn: {
        skyBg: C('#dfd4c4'),
        grassLight: C('#c3a476'),
        grassMid: C('#b49568'),
        grassDark: C('#a1835a'),
        pathColor: C('#eae0d0'),
        waterShore: C('#b2ccd4'),
        waterShallow: C('#80a4ba'),
        waterDeep: C('#577a98'),
        waterFoam: C('#f6f2ea'),
        particleColor: C('#e49f5c'),
        particleAlpha: 0.68,
      },
      winter: {
        skyBg: C('#d6e1f0'),
        grassLight: C('#f0f4fa'),
        grassMid: C('#e4ebf5'),
        grassDark: C('#d6dfec'),
        pathColor: C('#e9eef6'),
        waterShore: C('#cfe2f2'),
        waterShallow: C('#95b7d4'),
        waterDeep: C('#688cb2'),
        waterFoam: C('#f9fcff'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.95,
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
    cliffDark: C('#8d867a'),
    cliffMid: C('#a69e90'),
    cliffRidge: C('#bfb7a8'),
    buildingWall: C('#ebe2d2'),
    buildingRoof: C('#7e7568'),
    buildingAccent: C('#b89a78'),
    curbColor: C('#e4dac8'),
    roadColor: C('#9e978b'),
    bridgeDeck: C('#ebe3d4'),
    trunkColor: C('#9c856b'),
    snowTint: C('#f8f9fb'),
    daySkyTint: C('#e8e4dc'),
    trees: {
      birch: {
        spring: ['#9aaa86', '#a8b894', '#8b9c79', '#b4c2a0', '#7f906f'],
        summer: ['#879b76', '#96aa84', '#798d6a', '#a2b490', '#6f8262'],
        autumn: ['#d4a86c', '#c68c60', '#e0be7c', '#b79064', '#9f8c64'],
        winter: ['#dcded9', '#e7e8e3', '#cfd2cd', '#eef0ec', '#c3c7c2'],
      },
      heather: {
        spring: ['#8e9d7e', '#9ba98a', '#808f72', '#a6b394'],
        summer: ['#809172', '#8d9e7f', '#738466', '#97a788'],
        autumn: ['#c29c6e', '#b38962', '#cea978', '#a38664'],
        winter: ['#e4e5e1', '#eeefe9', '#d8dad5', '#f4f5f1'],
      },
      evergreen: {
        spring: ['#6f8370', '#7b8f7b', '#637664'],
        summer: ['#657968', '#718573', '#5a6e5d'],
        autumn: ['#677768', '#728272', '#5c6c5e'],
        winter: ['#82918b', '#8e9d97', '#75847e'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#dcd6c8'),
        grassLight: C('#919e80'),
        grassMid: C('#849174'),
        grassDark: C('#768368'),
        pathColor: C('#ebe2d0'),
        waterShore: C('#cbe0dc'),
        waterShallow: C('#98c0be'),
        waterDeep: C('#6e99a2'),
        waterFoam: C('#f7f5f0'),
        particleColor: C('#f2ece0'),
        particleAlpha: 0.36,
      },
      summer: {
        skyBg: C('#d4cfc2'),
        grassLight: C('#839273'),
        grassMid: C('#768667'),
        grassDark: C('#69785c'),
        pathColor: C('#eee5d4'),
        waterShore: C('#c3dcd8'),
        waterShallow: C('#8cb7b6'),
        waterDeep: C('#628f99'),
        waterFoam: C('#f7f6f1'),
        particleColor: C('#f8f1dc'),
        particleAlpha: 0.24,
      },
      autumn: {
        skyBg: C('#e2d7c2'),
        grassLight: C('#baa780'),
        grassMid: C('#ae9b74'),
        grassDark: C('#9e8c67'),
        pathColor: C('#eae0cc'),
        waterShore: C('#c4d3d5'),
        waterShallow: C('#92aeb8'),
        waterDeep: C('#68899a'),
        waterFoam: C('#f6f1e8'),
        particleColor: C('#dfa35b'),
        particleAlpha: 0.65,
      },
      winter: {
        skyBg: C('#e4e7ea'),
        grassLight: C('#f3f4f3'),
        grassMid: C('#eaeceb'),
        grassDark: C('#dde0df'),
        pathColor: C('#efeee9'),
        waterShore: C('#dbe6ea'),
        waterShallow: C('#adc7d0'),
        waterDeep: C('#7f9fae'),
        waterFoam: C('#fafbfc'),
        particleColor: C('#ffffff'),
        particleAlpha: 0.94,
      },
    },
  },

  painterly: PAINTERLY_BASE,
  nordic: cloneStyleConfig(PAINTERLY_BASE,{
    gouacheStrength:0,edgeShift:0,cliffDark:C('#384259'),cliffMid:C('#7c8393'),
    roadColor:C('#868184'),pathColor:C('#d6c8b5'),
    seasons:{
      spring:{grassDark:C('#496554'),grassMid:C('#809956'),grassLight:C('#bec877'),waterDeep:C('#365479'),waterShallow:C('#6797ad'),waterShore:C('#b0c6da')},
      summer:{grassDark:C('#375944'),grassMid:C('#688748'),grassLight:C('#b7bb6b'),waterDeep:C('#334f76'),waterShallow:C('#7396b4'),waterShore:C('#adbed5')},
      autumn:{waterDeep:C('#3d5072'),waterShallow:C('#7b92a5')},
      winter:{waterDeep:C('#334769'),waterShallow:C('#8095b9')}
    }
  }),

  postcard: {
    gouacheStrength: 0.0,
    chromaBoost: 1.0,
    brushAmp: 0.0,
    edgeShift: 0.0,
    edgeFreq: 1.0,
    exposureMul: 1.05,
    cliffDark: C('#525254'),
    cliffMid: C('#6d6b66'),
    cliffRidge: C('#8c887d'),
    buildingWall: C('#f0e4cd'),
    buildingRoof: C('#484746'),
    buildingAccent: C('#b8523d'),
    curbColor: C('#e2d2b5'),
    roadColor: C('#7f776e'),
    bridgeDeck: C('#e6d9c2'),
    trunkColor: C('#6e4e3c'),
    snowTint: C('#fbf7f0'),
    daySkyTint: C('#eee0c6'),
    trees: {
      birch: {
        spring: ['#8ea65c', '#9fb468', '#7b9350', '#adbe72', '#6d8448'],
        summer: ['#7c9852', '#8da85d', '#6c8648', '#9bb468', '#5f7840'],
        autumn: ['#df8e3c', '#cc5c3c', '#eab94c', '#b9693c', '#a88344'],
        winter: ['#ddd8cf', '#e8e3da', '#cfc9bf', '#f0ece4', '#c2bbb0'],
      },
      heather: {
        spring: ['#7c9058', '#8b9e62', '#6e814e', '#96a86c'],
        summer: ['#6e844e', '#7c9258', '#607644', '#879d62'],
        autumn: ['#c97b3c', '#b85c3a', '#d99848', '#9e683e'],
        winter: ['#e6e0d8', '#f0eae2', '#dad3ca', '#f6f2eb'],
      },
      evergreen: {
        spring: ['#4a725a', '#567e66', '#3f644e'],
        summer: ['#416952', '#4c755d', '#385c48'],
        autumn: ['#496656', '#557362', '#3e584a'],
        winter: ['#5e7874', '#6b8581', '#526b67'],
      },
    },
    seasons: {
      spring: {
        skyBg: C('#d7d2b6'),
        grassLight: C('#839458'),
        grassMid: C('#76874e'),
        grassDark: C('#687944'),
        pathColor: C('#ede0c4'),
        waterShore: C('#9fd1c8'),
        waterShallow: C('#5ca3a4'),
        waterDeep: C('#336c7a'),
        waterFoam: C('#f8f2e4'),
        particleColor: C('#f5dfc6'),
        particleAlpha: 0.44,
      },
      summer: {
        skyBg: C('#cdd0b0'),
        grassLight: C('#74884c'),
        grassMid: C('#677b43'),
        grassDark: C('#5a6e3a'),
        pathColor: C('#f0e3c7'),
        waterShore: C('#95cec4'),
        waterShallow: C('#509c9e'),
        waterDeep: C('#2a6372'),
        waterFoam: C('#faf3e3'),
        particleColor: C('#ffe6b0'),
        particleAlpha: 0.28,
      },
      autumn: {
        skyBg: C('#dfc99e'),
        grassLight: C('#ba9a56'),
        grassMid: C('#ac8c4a'),
        grassDark: C('#9a7b3e'),
        pathColor: C('#ede0c4'),
        waterShore: C('#9ec6c0'),
        waterShallow: C('#5d939a'),
        waterDeep: C('#356372'),
        waterFoam: C('#f9f2e3'),
        particleColor: C('#ec9642'),
        particleAlpha: 0.78,
      },
      winter: {
        skyBg: C('#e2dfd8'),
        grassLight: C('#f7f3eb'),
        grassMid: C('#ece8e0'),
        grassDark: C('#dedad2'),
        pathColor: C('#f2ece3'),
        waterShore: C('#d1e0de'),
        waterShallow: C('#8cb0b4'),
        waterDeep: C('#557c88'),
        waterFoam: C('#fdfaf4'),
        particleColor: C('#fffdf8'),
        particleAlpha: 0.96,
      },
    },
  },

  storybook_soft: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 0.88,
    brushAmp: 0.72,
    edgeShift: 0.65,
    edgeFreq: 1.0,
    seasons: {
      spring: {
        waterShore: C('#a8d8dc'),
        waterShallow: C('#68aec2'),
        waterDeep: C('#3d7698'),
      },
      summer: {
        waterShore: C('#a2dad9'),
        waterShallow: C('#5eaac0'),
        waterDeep: C('#346f92'),
      },
    },
  }),

  storybook: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 1.0,
    chromaBoost: 1.06,
    brushAmp: 0.78,
    edgeShift: 0.72,
    edgeFreq: 1.15,
    seasons: {
      spring: {
        waterShore: C('#a6e4e6'),
        waterShallow: C('#5cb8cf'),
        waterDeep: C('#357aa4'),
      },
      summer: {
        waterShore: C('#9ee6e8'),
        waterShallow: C('#52b4ce'),
        waterDeep: C('#2d74a0'),
      },
    },
  }),

  storybook_fine: cloneStyleConfig(PAINTERLY_BASE, {
    gouacheStrength: 0.10,
    roadColor: C('#4c535c'),
    chromaBoost: 1.08,
    brushAmp: 0.36,
    edgeShift: 0.05,
    edgeFreq: 1.55,
    seasons: {
      spring: {
        skyBg: C('#8ba8bd'),
        waterShore: C('#2e8599'),
        waterShallow: C('#206284'),
        waterDeep: C('#153d61'),
      },
      summer: {
        skyBg: C('#7fa1ba'),
        waterShore: C('#2b899e'),
        waterShallow: C('#1c648a'),
        waterDeep: C('#12395c'),
      },
      autumn: {
        skyBg: C('#a89e8e'),
        waterShore: C('#3f7887'),
        waterShallow: C('#265573'),
        waterDeep: C('#163654'),
      },
      winter: {
        skyBg: C('#92a8be'),
        waterShore: C('#4b82a1'),
        waterShallow: C('#2a5a7f'),
        waterDeep: C('#153354'),
      },
    },
  }),
};

// High-latitude Nordic 24-hour Solar & Arctic Aurora Night Keyframes
const TIME_KEYFRAMES = [
  { h: 0.0,  skyTint: C('#081224'), sunColor: C('#82b4f2'), sunInt: 0.72, hemiSky: C('#2a5285'), hemiGnd: C('#122238'), hemiInt: 0.76, ambCol: C('#1d3a63'), ambInt: 0.28, night: 1.0,  surfaceMul: 0.72 },
  { h: 4.5,  skyTint: C('#0d1c36'), sunColor: C('#94c2f8'), sunInt: 0.76, hemiSky: C('#345e96'), hemiGnd: C('#162a42'), hemiInt: 0.80, ambCol: C('#254675'), ambInt: 0.30, night: 0.92, surfaceMul: 0.75 },
  { h: 6.4,  skyTint: C('#d8a696'), sunColor: C('#ffb274'), sunInt: 2.05, hemiSky: C('#bfa8ba'), hemiGnd: C('#495952'), hemiInt: 1.02, ambCol: C('#a898a8'), ambInt: 0.26, night: 0.24, surfaceMul: 0.94 },
  { h: 8.8,  skyTint: C('#9db8cc'), sunColor: C('#ffeed0'), sunInt: 2.55, hemiSky: C('#accce6'), hemiGnd: C('#3f5446'), hemiInt: 1.06, ambCol: C('#92b0c8'), ambInt: 0.24, night: 0.0,  surfaceMul: 1.00 },
  { h: 12.5, skyTint: C('#99b7ce'), sunColor: C('#fff1d6'), sunInt: 2.68, hemiSky: C('#b4d2ea'), hemiGnd: C('#425849'), hemiInt: 1.08, ambCol: C('#96b4cc'), ambInt: 0.24, night: 0.0,  surfaceMul: 1.02 },
  { h: 15.6, skyTint: C('#c7bba6'), sunColor: C('#ffd594'), sunInt: 2.52, hemiSky: C('#cfbea8'), hemiGnd: C('#4f5746'), hemiInt: 1.04, ambCol: C('#b5aa98'), ambInt: 0.24, night: 0.0,  surfaceMul: 1.00 },
  { h: 17.9, skyTint: C('#c2826c'), sunColor: C('#ff8844'), sunInt: 2.08, hemiSky: C('#a87e92'), hemiGnd: C('#3d424e'), hemiInt: 0.95, ambCol: C('#967386'), ambInt: 0.28, night: 0.38, surfaceMul: 0.90 },
  { h: 19.3, skyTint: C('#162b4f'), sunColor: C('#9ab0d6'), sunInt: 0.92, hemiSky: C('#3c6298'), hemiGnd: C('#1a2d48'), hemiInt: 0.82, ambCol: C('#2c4b7a'), ambInt: 0.30, night: 0.86, surfaceMul: 0.78 },
  { h: 21.1, skyTint: C('#0a162c'), sunColor: C('#86b8f5'), sunInt: 0.74, hemiSky: C('#2e588e'), hemiGnd: C('#14263e'), hemiInt: 0.78, ambCol: C('#203e6b'), ambInt: 0.28, night: 1.0,  surfaceMul: 0.72 },
  { h: 24.0, skyTint: C('#081224'), sunColor: C('#82b4f2'), sunInt: 0.72, hemiSky: C('#2a5285'), hemiGnd: C('#122238'), hemiInt: 0.76, ambCol: C('#1d3a63'), ambInt: 0.28, night: 1.0,  surfaceMul: 0.72 },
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
    roadColor: new THREE.Color('#4c535c'),
    bridgeDeck: new THREE.Color(),
    trunkColor: new THREE.Color(),
    snowTint: new THREE.Color(),
    gouacheStrength: 0.10,
    chromaBoost: 1.08,
    brushAmp: 0.36,
    edgeShift: 0.05,
    edgeFreq: 1.55,
  };

  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const timeSky = new THREE.Color();
  const nightWaterDark = new THREE.Color('#0c1e38');
  const nightGrassTint = new THREE.Color('#14293f');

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

    // High-latitude Lofoten solar arc: crisp low-to-medium sun casting dramatic granite peak relief!
    if (wrapped >= 5.6 && wrapped <= 18.8) {
      const dayFrac = (wrapped - 5.6) / (18.8 - 5.6);
      const azimuth = Math.PI * dayFrac;
      const elev = Math.sin(dayFrac * Math.PI);
      const dist = 195;
      const sx = Math.cos(azimuth) * dist * (0.68 + 0.32 * (1 - elev));
      const sy = 35 + elev * 108;
      const sz = 90 + Math.sin(azimuth) * 58;
      blended.sunPos.set(sx*.76+sz*.65, sy, sz*.76-sx*.65);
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
      blended.waterShore.lerp(nightWaterDark, night * 0.68);
      blended.waterShallow.lerp(nightWaterDark, night * 0.72);
      blended.waterDeep.lerp(new THREE.Color('#071226'), night * 0.76);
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
