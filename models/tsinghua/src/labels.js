import * as THREE from 'three';
import { getGroundHeight } from './terrain.js';

const ICONS = {
  gate: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M2 13h12M3.5 13V7.5a4.5 4.5 0 0 1 9 0V13M6.2 13V9.2a1.8 1.8 0 0 1 3.6 0V13M2 6h12M4.5 4h7"/></svg>`,
  dome: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M4 7.5a4 4 0 0 1 8 0"/><path d="M8 2.2v1.3M2.5 7.5h11M3.8 7.5v5.5M6.6 7.5v5.5M9.4 7.5v5.5M12.2 7.5v5.5M2 13h12"/></svg>`,
  pavilion: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,2 14,6.2 2,6.2"/><path d="M4.5 6.2v6.6M11.5 6.2v6.6M2.5 13h11"/></svg>`,
  building: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><rect x="3" y="4" width="10" height="9"/><path d="M6 7h1.5M8.5 7H10M6 10h1.5M8.5 10H10M1.5 13h13"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };

  const curated = [
    { name: '大礼堂', x: anchors.auditorium.x, z: anchors.auditorium.z, h: 10.6, icon: 'dome', priority: 100, hero: true },
    { name: '二校门', x: anchors.oldGate.x, z: anchors.oldGate.z, h: 6.4, icon: 'gate', priority: 98, hero: true },
    { name: '日晷', x: anchors.sundial.x, z: anchors.sundial.z, h: 3.6, icon: 'pavilion', priority: 92, hero: false },
    { name: '清华学堂', x: anchors.xuetang.x, z: anchors.xuetang.z, h: 8.2, icon: 'building', priority: 95, hero: true },
    { name: '水木清华', x: anchors.shuimu.x, z: anchors.shuimu.z, h: 5.5, icon: 'pavilion', priority: 96, hero: true },
    { name: '荷塘月色·近春园', x: anchors.jinchun.x, z: anchors.jinchun.z, h: 5.8, icon: 'pavilion', priority: 94, hero: true },
    { name: '工字厅', x: anchors.gongziting.x, z: anchors.gongziting.z, h: 5.8, icon: 'pavilion', priority: 86, hero: false },
    { name: '中央主楼', x: anchors.mainBldg.x, z: anchors.mainBldg.z, h: 20.5, icon: 'building', priority: 97, hero: true },
    { name: '科学馆', x: anchors.scienceHall.x, z: anchors.scienceHall.z, h: 7.8, icon: 'building', priority: 85, hero: false },
    { name: '古月堂', x: -155.8, z: 14.6, h: 6.2, icon: 'pavilion', priority: 82, hero: false },
    { name: '新清华学堂', x: -49.8, z: 31.5, h: 7.6, icon: 'building', priority: 88, hero: false },
    { name: '蒙民伟音乐厅', x: -63.7, z: 25.8, h: 7.6, icon: 'building', priority: 82, hero: false },
    { name: '清华大学艺术博物馆', x: anchors.artMuseum.x, z: anchors.artMuseum.z, h: 7.5, icon: 'building', priority: 88, hero: false },
    { name: '人文社科图书馆', x: -64.0, z: -17.0, h: 7.5, icon: 'building', priority: 84, hero: false },
    { name: '西体育馆', x: -165.5, z: -31.7, h: 7.2, icon: 'building', priority: 82, hero: false },
    { name: '综合体育馆', x: -7.4, z: -20.3, h: 7.2, icon: 'building', priority: 80, hero: false },
    { name: '紫荆学生公寓', x: -45.0, z: -154.0, h: 16.5, icon: 'building', priority: 86, hero: true },
  ];

  const seen = new Set(curated.map((c) => c.name));
  const specs = curated.slice();
  for (const s of gisData.landmarks || []) {
    if (!s.name || seen.has(s.name)) continue;
    // Keep only notable Tsinghua academic & cultural landmarks, filter noisy POIs/apartments/toilets
    if (!/图书馆|馆$|院$|楼$|堂$|亭$|碑$|广场$|榭$|门$|部$/.test(s.name)) continue;
    if (/大礼堂|二校门|日晷|清华学堂|水木|荷塘|近春|工字厅|主楼|科学馆|古月堂|蒙民伟|艺术博物馆|人文社科|体育馆|紫荆学生公寓|酒店|宾馆|餐厅|食堂|卫生间|厕所|超市|商店|银行|北林|地大|矿大|地质|林业|圆明园/.test(s.name)) continue;
    if (s.x < bnds.minX + 65 || s.x > bnds.maxX - 65 || s.z < bnds.minZ + 60 || s.z > bnds.maxZ - 60) continue;
    seen.add(s.name);
    specs.push({
      name: s.name, x: s.x, z: s.z, h: s.h || 6.4,
      icon: /亭|榭|堂|门|碑/.test(s.name) ? 'pavilion' : 'building',
      priority: /西南联大|同方部|自清亭|临漪榭|五四广场|王国维/.test(s.name) ? 80 : 66,
      hero: false,
    });
  }

  const items = specs.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.building}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = getGroundHeight(spec.x, spec.z);
    return {
      ...spec, el,
      anchor: new THREE.Vector3(spec.x, gy + spec.h, spec.z),
      isDarkInk: false,
      estWidth: spec.name.length * (spec.hero ? 13 : 11.5) + 24,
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
