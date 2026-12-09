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
