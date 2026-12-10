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
  },
].map((location) => ({ ...location, ...scenes[location.slug] }));

export function formatCoordinates({ lat, lon }) {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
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
