import { scenes } from '../../shared/scenes.js';

export const locations = [
  {
    slug: 'westlake',
    lat: 30.246,
    lon: 120.139,
    country: '中国',
    province: '浙江 · 杭州',
    city: '浙江 · 杭州',
    shortName: '西湖',
    tagline: '烟波画舫，断桥苏堤与雷峰夕照',
    desc: '三面云山一面城，苏堤白堤分波而过，断桥、三潭印月与雷峰塔静立江南烟水之中。',
    color: '#2e9e84',
    // West Lake: Arched stone bridge (断桥) over gentle ripples
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15c2.2-4.6 5.4-7 9-7s6.8 2.4 9 7"/><path d="M6.5 15a5.5 5.5 0 0 1 11 0"/><path d="M2.5 18.5c2 0 2.6-1 4.5-1s2.5 1 5 1 3-1 5-1 2.5 1 4.5 1"/></svg>',
  },
  {
    slug: 'badaling',
    lat: 40.359,
    lon: 116.020,
    country: '中国',
    province: '北京',
    city: '北京 · 延庆',
    shortName: '八达岭',
    tagline: '层峦叠嶂，蜿蜒群峰间的雄关敌楼',
    desc: '燕山余脉之间的明代雄关，城墙随险峻山脊蜿蜒起伏，串联起南北敌楼与漫山四时。',
    color: '#c48342',
    // Badaling Great Wall: Crenellated watchtower & arched pass
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V7h3v3h3V7h4v3h3V7h3v12"/><path d="M2.5 19h19"/><path d="M9.5 19v-4.5a2.5 2.5 0 0 1 5 0V19"/></svg>',
  },
  {
    slug: 'tiantan',
    lat: 39.883,
    lon: 116.407,
    country: '中国',
    province: '北京',
    city: '北京 · 东城',
    shortName: '天坛',
    tagline: '丹陛长轴，古柏森然与三重琉璃金顶',
    desc: '明清祭天祈谷之所，丹陛桥贯通祈年殿、皇穹宇与圜丘坛，掩映在苍翠古柏林海里。',
    color: '#3f7fb8',
    // Temple of Heaven: Triple-tiered Qinian Hall conical roof + spire
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v2"/><path d="M8.5 9.5 12 5l3.5 4.5"/><path d="M6.5 13.5 12 9.5l5.5 4"/><path d="M4.5 17.5 12 13.5l7.5 4"/><path d="M7.5 17.5V20h9v-2.5"/><path d="M5 20h14"/></svg>',
  },
  {
    slug: 'tsinghua',
    lat: 40.003,
    lon: 116.326,
    country: '中国',
    province: '北京',
    city: '北京 · 海淀',
    shortName: '清华',
    tagline: '二校门下，大礼堂草坪与水木荷塘',
    desc: '百年学府静卧京西，二校门、大礼堂草坪与水木清华荷塘相映，书声与林荫随四季流转。',
    color: '#936ba3',
    // Tsinghua: Classic 3-bay marble Old Gate (二校门)
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6.5c1.2-1.2 6.8-1.2 8 0"/><path d="M4 9.5h16"/><path d="M5.5 9.5V19M9.5 9.5V19M14.5 9.5V19M18.5 9.5V19"/><path d="M9.5 14.5a2.5 2.5 0 0 1 5 0"/><path d="M3 19h18"/></svg>',
  },
  {
    slug: 'washington',
    lat: 38.889,
    lon: -77.035,
    country: '美国',
    province: '华盛顿特区',
    city: '美国 · 华盛顿特区',
    shortName: '华盛顿',
    tagline: '樱花掩映，倒影池畔的国家广场轴线',
    desc: '矗立于国家广场中轴的白色方尖碑，串联林肯倒影池、潮汐湖畔樱林与古典联邦建筑群。',
    color: '#c97a86',
    // Washington Monument: Slender obelisk + reflecting pool horizon
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.2 18.5 10.8 6.2 12 3.2l1.2 3 .6 12.3"/><path d="M5 18.5h14"/><path d="M7.5 21h9"/></svg>',
  },
  {
    slug: 'xingping',
    lat: 24.922,
    lon: 110.521,
    country: '中国',
    province: '广西 · 桂林',
    city: '广西 · 桂林阳朔',
    shortName: '兴坪古镇',
    tagline: '漓江九曲，喀斯特峰林与竹筏烟雨',
    desc: '青绿喀斯特群峰环抱漓江弯道，黄布倒影与二十元背景山水相映，明清青砖古街枕水而居。',
    color: '#3c9b7a',
    // Xingping: Twin Karst peaks over winding Li River
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16c1.5-5.5 3.2-9 5.2-9s3.4 3.6 4.6 9"/><path d="M11 16c1.4-6.5 3.1-11 5.2-11s3.4 4.5 4.8 11"/><path d="M2.5 19c2.2 0 2.8-1 4.8-1s2.6 1 4.7 1 2.8-1 4.7-1 2.6 1 4.8 1"/></svg>',
  },
  {
    slug: 'baoshan',
    lat: 27.474,
    lon: 100.431,
    country: '中国',
    province: '云南 · 丽江',
    city: '云南 · 玉龙宝山',
    shortName: '宝山石头城',
    tagline: '金沙江峡谷，巨石台地上的百户纳西古寨',
    desc: '百余户纳西族石木院落密布于突兀金沙江大峡谷的天然蘑菇状巨石台地之上，四周悬崖绝壁与千亩梯田层叠相依。',
    color: '#b8764a',
    // Baoshan Stone City: Mushroom rock monolith + Naxi roof & canyon river
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5 12 5l6 4.5"/><path d="M5 12h14l-2 4.5H7L5 12Z"/><path d="M8.5 16.5v2.5h7v-2.5"/><path d="M3 20.5c2.2 0 3-1 5-1s2.8 1 4 1 2.8-1 4-1 2.8 1 5 1"/></svg>',
  },
  {
    slug: 'ine',
    lat: 35.673,
    lon: 135.287,
    country: '日本',
    province: '京都府',
    city: '京都府 · 伊根町',
    shortName: '伊根舟屋',
    tagline: '枕海而居，弧形海湾里的两层木舟屋',
    desc: '两百余栋黑瓦褐木舟屋沿伊根湾水岸连绵排开，下层泊船、上层听涛，静守海湾慢时光。',
    color: '#467c8a',
    // Ine Funaya: Twin-gable boathouse right over bay water
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 8 7l5 4.5"/><path d="M11 11.5 16 7l5 4.5"/><path d="M4.5 11.5V17h15v-5.5"/><path d="M7 17v-3h3v3M14 17v-3h3v3"/><path d="M2.5 19.5c2 0 2.6-1 4.5-1s2.5 1 5 1 3-1 5-1 2.5 1 4.5 1"/></svg>',
  },
  {
    slug: 'shirakawago',
    lat: 36.258,
    lon: 136.906,
    country: '日本',
    province: '岐阜县',
    city: '岐阜县 · 白川村',
    shortName: '白川乡',
    tagline: '合掌茅草，庄川稻田与冬夜暖灯',
    desc: '隐于飞驒山谷的荻町合掌村，陡峭三角茅草屋沿南北轴整齐排布，春水插秧、冬雪点灯如童话。',
    color: '#8f6b47',
    // Shirakawa-go: Steep 60° triangular Gassho-zukuri thatched roof
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 4 17.5h16L12 3.5Z"/><path d="M9.5 17.5V20h5v-2.5"/><path d="M9.5 12h5"/><path d="M4 20h16"/></svg>',
  },
  {
    slug: 'hallstatt',
    lat: 47.562,
    lon: 13.650,
    country: '奥地利',
    province: '萨尔茨卡默古特',
    city: '上奥地利 · 哈尔施塔特',
    shortName: '哈尔施塔特',
    tagline: '雪山倒影，阿尔卑斯湖畔的尖顶木屋',
    desc: '依山临湖的阿尔卑斯童话小镇，新哥特尖顶教堂矗立碧蓝湖畔，暖棕木屋与鲜花阳台层叠上山。',
    color: '#4c8e7c',
    // Hallstatt: Slender Alpine church spire + lake & mountain
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3"/><path d="M10.2 10.5 12 6l1.8 4.5"/><path d="M10 10.5V18h4v-7.5"/><path d="M4 18l3.5-5 2.5 2.5M14 14.5l2.5-2.5L20 18"/><path d="M3 20c2.2 0 3-1 5-1s2.8 1 4 1 2.8-1 4-1 2.8 1 5 1"/></svg>',
  },
  {
    slug: 'reine',
    lat: 67.935,
    lon: 13.095,
    country: '挪威',
    province: '罗弗敦群岛',
    city: '诺尔兰 · 雷讷',
    shortName: '雷讷',
    tagline: '峡湾奇峰，红黄木屋与北极光之夜',
    desc: '北极圈内的罗弗敦渔村，跨岛拱桥串起红黄高脚渔屋与碎石孤岛，背后是直插云霄的锯齿雪峰。',
    color: '#b8483c',
    // Reine: Sharp Lofoten shark-fin peak + fjord bridge & cabin
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16 9.5 4.5 14 12.5 17 8.5 21 16"/><path d="M3 18.5c4-2.4 14-2.4 18 0"/><path d="M8 17.5V20M16 17.5V20"/></svg>',
  },
  {
    slug: 'santorini',
    lat: 36.462,
    lon: 25.375,
    country: '希腊',
    province: '圣托里尼岛',
    city: '基克拉泽斯群岛 · 伊亚',
    shortName: '圣托里尼',
    tagline: '白色村落、蓝顶教堂与爱琴海',
    desc: '伊亚的白色屋舍沿火山崖层叠而下，蓝顶教堂与风车俯瞰阿穆迪湾和爱琴海。',
    color: '#477b9c',
    // Santorini: Cycladic blue-domed chapel & cross
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v3M10.5 5.5h3"/><path d="M7 13a5 5 0 0 1 10 0"/><path d="M5.5 13h13v6.5h-13z"/><path d="M10.2 19.5V16a1.8 1.8 0 0 1 3.6 0v3.5"/></svg>',
  },
  {
    slug: 'uummannaq',
    lat: 70.686,
    lon: -52.127,
    country: '格陵兰',
    province: '阿万纳塔',
    city: '格陵兰 · 乌马纳克岛',
    shortName: '乌马纳克',
    tagline: '北极心形双峰、峡湾浮冰与彩色木屋',
    desc: '北极圈以北五百公里的花岗岩孤岛，海拔 1170 米的心形山双峰高耸入云，红黄蓝绿木屋与古老草皮屋俯瞰巨型峡湾冰山。',
    color: '#387ea8',
    // Uummannaq: Twin-peaked Heart Mountain + iceberg & cabin
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16 8.5 5.5 12 10l3.5-4.5L21 16"/><path d="M8 16v3.5h8V16"/><path d="M2.5 19.5h19"/></svg>',
  },
  {
    slug: 'gasadalur',
    lat: 62.110,
    lon: -7.433,
    country: '法罗群岛',
    province: '沃格岛',
    city: '沃格岛 · 加萨达鲁尔',
    shortName: '加萨达鲁尔',
    tagline: '玄武岩海崖、米拉入海瀑布与草皮屋顶',
    desc: '群山环抱的北大西洋海崖孤村，米拉瀑布自百米玄武岩峭壁直坠入海，黑木草皮顶小屋、羊群与海雾静守天涯。',
    color: '#3e8472',
    // Gásadalur: Sea cliff + Múlafossur plunging waterfall + turf-roof cottage
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h11v8"/><path d="M6 12 9 8.5 12 12"/><path d="M14 12c2.2 0 3.5 2.5 3.8 8"/><path d="M17.5 13.5c1.5 1 2.2 3 2.5 6.5"/><path d="M3 20h18"/></svg>',
  },
  {
    slug: 'misfat',
    lat: 23.139,
    lon: 57.310,
    country: '阿曼',
    province: '内地省 · 哈姆拉',
    city: '哈贾尔山脉 · 米斯法特',
    shortName: '米斯法特',
    tagline: '荒漠峡谷、悬崖石砌泥砖房与法拉吉椰枣绿洲',
    desc: '哈贾尔山脉赤褐峡谷峭壁上的三百年泥砖古村，清澈的法拉吉山泉水渠滋养着层层叠叠的阶梯椰枣、香蕉与石榴绿洲。',
    color: '#c68252',
    // Misfat Al Abriyeen: Crenellated Omani tower + date palm & falaj water
    iconSvg:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18V8h2v1.5h2V8h2v10"/><path d="M16 18V9"/><path d="M16 9c-2.5-2-4.5-1-5.5.5M16 9c2.5-2 4.5-1 5.5.5M16 9c0-3 2-4 3.5-3.5"/><path d="M3 20c2.2 0 3-1 5-1s2.8 1 4 1 2.8-1 4-1 2.8 1 5 1"/></svg>',
  },
].map((location) => ({ ...location, ...scenes[location.slug] }));

export function formatCoordinates({ lat, lon }) {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
}

export function distanceKm(from, to) {
  if (!from || !to) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLon = toRad(to.lon - from.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(km) {
  if (!Number.isFinite(km) || km < 1) return '—';
  return `${Math.round(km).toLocaleString('zh-CN')} km`;
}

/**
 * Group locations hierarchically by Country -> Province/City so the directory
 * scales gracefully to dozens or hundreds of miniature worlds in the future.
 */
export function groupLocationsByRegion(items) {
  const groups = [];
  const byKey = new Map();
  for (const loc of items) {
    const key = `${loc.country}__${loc.province}`;
    let g = byKey.get(key);
    if (!g) {
      g = {
        key,
        country: loc.country,
        province: loc.province,
        label: loc.country === loc.province ? loc.country : `${loc.country} · ${loc.province}`,
        items: [],
      };
      byKey.set(key, g);
      groups.push(g);
    }
    g.items.push(loc);
  }
  return groups;
}
