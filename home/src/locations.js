import { scenes } from '../../shared/scenes.js';

export const locations = [
  { slug: 'westlake', lat: 30.246, lon: 120.139, city: '杭州 · 中国', color: '#187f68' },
  { slug: 'badaling', lat: 40.359, lon: 116.020, city: '北京 · 中国', color: '#a66a30' },
  { slug: 'tiantan', lat: 39.883, lon: 116.407, city: '北京 · 中国', color: '#2b699e' },
  { slug: 'tsinghua', lat: 40.003, lon: 116.326, city: '北京 · 中国', color: '#80628a' },
  { slug: 'washington', lat: 38.889, lon: -77.035, city: '华盛顿特区 · 美国', color: '#906440' },
].map(location => ({ ...location, ...scenes[location.slug] }));

export function formatCoordinates({ lat, lon }) {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
}
