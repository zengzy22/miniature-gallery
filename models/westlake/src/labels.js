import * as THREE from 'three';
import { getGroundHeight, LAKE_WATER_Y } from './terrain.js';

const ICONS = {
  pagoda: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,1.5 11.5,4.8 4.5,4.8"/><polygon points="8,4.2 12.6,7.8 3.4,7.8"/><polygon points="8,7.2 13.6,11 2.4,11"/><path d="M5.5 11v2.8h5V11"/></svg>`,
  bridge: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M1.5 11.5Q8 5.2 14.5 11.5M3.5 11.5v2M12.5 11.5v2M1.5 13.2h13"/></svg>`,
  pavilion: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,2 14,6.4 2,6.4"/><path d="M4.5 6.4v6.6M11.5 6.4v6.6M2.2 13h11.6"/></svg>`,
  city: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><rect x="2.5" y="5" width="5" height="8"/><rect x="8.5" y="3" width="5" height="10"/><path d="M1.5 13h13"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -450, maxX: 450, minZ: -400, maxZ: 400 };

  const curated = [
    { name: '雷峰塔', x: anchors.leifeng.x, z: anchors.leifeng.z, h: 19.5, icon: 'pagoda', priority: 100, hero: true },
    { name: '保俶塔', x: anchors.baochu.x, z: anchors.baochu.z, h: 17.5, icon: 'pagoda', priority: 99, hero: true },
    { name: '城隍阁', x: anchors.chenghuang.x, z: anchors.chenghuang.z, h: 18.0, icon: 'pagoda', priority: 98, hero: true },
    { name: '三潭印月', x: anchors.santan.x, z: anchors.santan.z + 24, h: 6.5, icon: 'pagoda', priority: 99, hero: true },
    { name: '断桥残雪', x: anchors.duanqiao.x, z: anchors.duanqiao.z, h: 5.5, icon: 'bridge', priority: 97, hero: true },
    { name: '苏堤春晓', x: anchors.sudiMid.x, z: anchors.sudiMid.z, h: 5.5, icon: 'bridge', priority: 96, hero: true },
    { name: '平湖秋月', x: anchors.pinghu.x, z: anchors.pinghu.z, h: 5.5, icon: 'pavilion', priority: 93, hero: true },
    { name: '孤山·西泠印社', x: anchors.xiling.x, z: anchors.xiling.z, h: 7.5, icon: 'pavilion', priority: 92, hero: true },
    { name: '湖心亭', x: anchors.huxinting.x, z: anchors.huxinting.z, h: 7.5, icon: 'pavilion', priority: 91, hero: false },
    { name: '集贤亭', x: anchors.jixian.x - 9, z: anchors.jixian.z, h: 6.5, icon: 'pavilion', priority: 90, hero: false },
    { name: '花港观鱼', x: anchors.huagang.x, z: anchors.huagang.z, h: 6.0, icon: 'pavilion', priority: 90, hero: true },
    { name: '曲院风荷', x: anchors.quyuan.x, z: anchors.quyuan.z, h: 6.0, icon: 'pavilion', priority: 89, hero: true },
    { name: '柳浪闻莺', x: anchors.liulang.x, z: anchors.liulang.z, h: 6.0, icon: 'pavilion', priority: 89, hero: false },
    { name: '净慈寺·南屏晚钟', x: anchors.jingci.x, z: anchors.jingci.z, h: 9.0, icon: 'pavilion', priority: 88, hero: false },
    { name: '岳王庙', x: anchors.yuewang.x, z: anchors.yuewang.z, h: 8.5, icon: 'pavilion', priority: 86, hero: false },
    { name: '长桥', x: anchors.changqiao.x, z: anchors.changqiao.z, h: 5.2, icon: 'bridge', priority: 83, hero: false },
    { name: '郭庄', x: anchors.guozhuang.x, z: anchors.guozhuang.z, h: 6.0, icon: 'pavilion', priority: 82, hero: false },
    { name: '湖滨银泰 in77', x: 215.0, z: -195.0, h: 9.5, icon: 'city', priority: 88, hero: false },
    { name: '西湖音乐喷泉', x: 164.1, z: -214.9, h: 5.0, icon: 'pavilion', priority: 84, hero: false },
    { name: '吴山广场', x: 189.4, z: 46.7, h: 11.5, icon: 'city', priority: 84, hero: false },
    { name: '浙江省博物馆', x: -107.7, z: -167.6, h: 8.0, icon: 'city', priority: 82, hero: false },
    { name: '太子湾公园', x: -130.5, z: 290.0, h: 6.0, icon: 'pavilion', priority: 82, hero: false },
  ];

  const items = curated.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.pavilion}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = Math.max(LAKE_WATER_Y, getGroundHeight(spec.x, spec.z));
    return {
      ...spec, el,
      anchor: new THREE.Vector3(spec.x, gy + spec.h, spec.z),
      isDarkInk: false,
      estWidth: spec.name.length * (spec.hero ? 13.5 : 12) + 24,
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
      const t = (LAKE_WATER_Y - ro.y) / rd.y;
      if (t < -800 || t > 2600) hitSky = true;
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
        candidates.push({ it, sx, sy, ndcX: projVec.x, ndcY: projVec.y, score: it.priority * 10 - camDist * 0.05 });
      }
      candidates.sort((a, b) => b.score - a.score);

      const placed = [];
      for (const c of candidates) {
        const hw = c.it.estWidth * 0.52 + 8;
        const x0 = c.sx - hw, x1 = c.sx + hw, y0 = c.sy - c.it.estHeight - 4, y1 = c.sy + 4;
        let overlap = false;
        for (const box of placed) {
          if (x0 < box.x1 && x1 > box.x0 && y0 < box.y1 && y1 > box.y0) { overlap = true; break; }
        }
        if (overlap) { c.it.el.style.opacity = '0'; continue; }
        placed.push({ x0, x1, y0, y1 });
        const lum = estimateBackdropLuminance(c.ndcX, c.ndcY, camera, state);
        if (!c.it.isDarkInk && lum > 0.62) { c.it.isDarkInk = true; c.it.el.classList.remove('ink-light'); c.it.el.classList.add('ink-dark'); }
        else if (c.it.isDarkInk && lum < 0.53) { c.it.isDarkInk = false; c.it.el.classList.remove('ink-dark'); c.it.el.classList.add('ink-light'); }
        c.it.el.style.transform = `translate3d(${c.sx.toFixed(1)}px, ${c.sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        c.it.el.style.opacity = '1';
      }
    },
  };
}
