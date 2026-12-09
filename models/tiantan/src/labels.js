import * as THREE from 'three';
import { getGroundHeight } from './terrain.js';

const ICONS = {
  temple: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><polygon points="8,1.5 13,5.5 3,5.5"/><polygon points="8,4.2 13.8,8.4 2.2,8.4"/><path d="M4.5 8.4v4.6M8 8.4v4.6M11.5 8.4v4.6M2 13.2h12"/></svg>`,
  altar: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45"><ellipse cx="8" cy="11.5" rx="6" ry="2.2"/><ellipse cx="8" cy="8.2" rx="4.2" ry="1.6"/><ellipse cx="8" cy="5.2" rx="2.4" ry="1.0"/></svg>`,
  bridge: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"><path d="M2 10.5h12M3.5 10.5v2.5M12.5 10.5v2.5M2 7.5h12"/></svg>`,
  palace: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><polygon points="8,2.2 14,6.2 2,6.2"/><rect x="3.2" y="6.2" width="9.6" height="6.8"/><path d="M6.6 13v-3.2h2.8V13"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };

  const curated = [
    { name: '祈年殿', x: anchors.qinian.x, z: anchors.qinian.z, h: 10.8, icon: 'temple', priority: 100, hero: true },
    { name: '丹陛桥', x: anchors.axisX, z: (anchors.qinian.z + anchors.huangqiong.z) * 0.5, h: 3.4, icon: 'bridge', priority: 94, hero: true },
    { name: '皇穹宇·回音壁', x: anchors.huangqiong.x, z: anchors.huangqiong.z, h: 7.4, icon: 'temple', priority: 96, hero: true },
    { name: '圜丘坛', x: anchors.huanqiu.x, z: anchors.huanqiu.z, h: 4.8, icon: 'altar', priority: 95, hero: true },
    { name: '斋宫', x: anchors.zhaigong.x, z: anchors.zhaigong.z, h: 6.5, icon: 'palace', priority: 90, hero: true },
    { name: '皇乾殿', x: -84.2, z: -24.7, h: 6.0, icon: 'palace', priority: 84, hero: false },
    { name: '双环万寿亭', x: -169.0, z: -11.5, h: 5.5, icon: 'temple', priority: 84, hero: false },
    { name: '百花园', x: -154.0, z: 13.9, h: 4.5, icon: 'palace', priority: 82, hero: false },
    { name: '天坛北门', x: -86.9, z: -89.1, h: 5.5, icon: 'palace', priority: 80, hero: false },
    { name: '天坛东门', x: 15.8, z: -16.3, h: 5.5, icon: 'palace', priority: 80, hero: false },
    { name: '昭亨门', x: -76.7, z: 154.9, h: 5.5, icon: 'palace', priority: 80, hero: false },
    { name: '西天门', x: -187.7, z: 33.4, h: 5.5, icon: 'palace', priority: 80, hero: false },
    { name: '永定门', x: -255.0, z: 185.0, h: 7.0, icon: 'palace', priority: 78, hero: false },
  ];

  const seen = new Set(curated.map((c) => c.name));
  const specs = curated.slice();
  for (const s of gisData.landmarks || []) {
    if (!s.name || seen.has(s.name)) continue;
    // Filter out commercial hotels/restaurants/toilets so only authentic heritage & civic landmarks show cleanly!
    if (/祈年|皇穹|回音|圜丘|斋宫|皇乾|万寿|百花|天门|昭亨|永定门|酒店|宾馆|连锁|锦江|速8|如家|7天|汉庭|公寓|apartamento|buudal|Ji$|卫生间|厕所|售票|检票|停车|涮肉|味道|拾光|福宴|商店|医院|派出所/.test(s.name)) continue;
    if (s.x < bnds.minX + 55 || s.x > bnds.maxX - 55 || s.z < bnds.minZ + 50 || s.z > bnds.maxZ - 50) continue;
    seen.add(s.name);
    specs.push({
      name: s.name, x: s.x, z: s.z, h: s.h || 5.8,
      icon: /门|亭|殿|堂|署|坛|宫|廊/.test(s.name) ? 'palace' : 'temple',
      priority: /神乐署|长廊|七星石|红桥|龙潭|古稀门|花甲门/.test(s.name) ? 80 : 68,
      hero: false,
    });
  }

  const items = specs.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.palace}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = getGroundHeight(spec.x, spec.z);
    return {
      ...spec, el,
      anchor: new THREE.Vector3(spec.x, gy + spec.h, spec.z),
      isDarkInk: false,
      estWidth: spec.name.length * (spec.hero ? 12.5 : 11) + 24,
      estHeight: spec.hero ? 22 : 19,
    };
  });

  const projVec = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const ndc2D = new THREE.Vector2();
  const sampleCol = new THREE.Color();
  const whiteCol = new THREE.Color('#ffffff');

  function estimateBackdropLuminance(ndcX, ndcY, camera, state) {
    const night = state.nightFactor, winter = state.weights[3];
    if (night > 0.62) return 0.14;
    ndc2D.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc2D, camera);
    const ro = raycaster.ray.origin, rd = raycaster.ray.direction;
    let hitSky = rd.y >= -0.02, gx = 0, gz = 0;
    if (!hitSky) {
      const t = -ro.y / rd.y;
      if (t < -600 || t > 1800) hitSky = true;
      else {
        gx = ro.x + rd.x * t; gz = ro.z + rd.z * t;
        if (gx < bnds.minX || gx > bnds.maxX || gz < bnds.minZ || gz > bnds.maxZ) hitSky = true;
      }
    }
    if (hitSky) sampleCol.copy(state.skyBg);
    else {
      const f = spatialMask.getFlags(gx, gz);
      if ((f & 1) !== 0 || (f & 16) !== 0) sampleCol.copy(state.buildingRoof).lerp(whiteCol, winter * 0.65);
      else if ((f & 8) !== 0) sampleCol.copy(state.waterShallow);
      else if ((f & 2) !== 0) sampleCol.copy(state.roadColor).lerp(state.snowTint, winter * 0.72);
      else if ((f & 4) !== 0) sampleCol.copy(state.pathColor).lerp(state.snowTint, winter * 0.85);
      else sampleCol.copy(state.grassMid).lerp(state.snowTint, winter * 0.88);
      sampleCol.multiplyScalar(0.25 + 0.88 * (1 - night * 0.78));
    }
    const r = Math.pow(THREE.MathUtils.clamp(sampleCol.r, 0, 1), 0.55);
    const g = Math.pow(THREE.MathUtils.clamp(sampleCol.g, 0, 1), 0.55);
    const b = Math.pow(THREE.MathUtils.clamp(sampleCol.b, 0, 1), 0.55);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  let visible = true;
  return {
    setVisible(v) { visible = v; containerEl.classList.toggle('hidden', !v); },
    update(camera, state) {
      if (!visible) return;
      const w = window.innerWidth, h = window.innerHeight;
      const candidates = [];
      for (const it of items) {
        projVec.copy(it.anchor).project(camera);
        if (projVec.z > 1 || projVec.z < -1) { it.el.style.opacity = '0'; continue; }
        const sx = (projVec.x * 0.5 + 0.5) * w, sy = (-projVec.y * 0.5 + 0.5) * h;
        if (sx < 54 || sx > w - 54 || sy < 86 || sy > h - 88) { it.el.style.opacity = '0'; continue; }
        const camDist = camera.isOrthographicCamera ? 155 / Math.max(camera.zoom, 0.2) : camera.position.distanceTo(it.anchor);
        if (!it.hero && it.priority < 76 && camDist > 260) { it.el.style.opacity = '0'; continue; }
        candidates.push({ it, sx, sy, ndcX: projVec.x, ndcY: projVec.y, score: it.priority * 10 - camDist * 0.08 });
      }
      candidates.sort((a, b) => b.score - a.score);

      const placed = [];
      for (const c of candidates) {
        const hw = c.it.estWidth * 0.52 + 8;
        const x0 = c.sx - hw, x1 = c.sx + hw, y0 = c.sy - c.it.estHeight - 4, y1 = c.sy + 4;
        if (placed.some((b) => x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0)) {
          c.it.el.style.opacity = '0';
          continue;
        }
        placed.push({ x0, x1, y0, y1 });
        c.it.el.style.transform = `translate(${c.sx.toFixed(1)}px, ${c.sy.toFixed(1)}px) translate(-50%, -100%)`;
        c.it.el.style.opacity = '1';
        const lum = estimateBackdropLuminance(c.ndcX, c.ndcY, camera, state);
        if (!c.it.isDarkInk && lum > 0.6) {
          c.it.isDarkInk = true; c.it.el.classList.remove('ink-light'); c.it.el.classList.add('ink-dark');
        } else if (c.it.isDarkInk && lum < 0.51) {
          c.it.isDarkInk = false; c.it.el.classList.remove('ink-dark'); c.it.el.classList.add('ink-light');
        }
      }
    },
  };
}
