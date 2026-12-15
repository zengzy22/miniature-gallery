import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';

const ICONS = {
  castle: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M3 13V4h2v1.5h2V4h2v1.5h2V4h2v9H3z"/></svg>`,
  cabin: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><rect x="3" y="4.5" width="10" height="8.5"/><path d="M3 7h10M6.5 9.5h3v3.5h-3z"/></svg>`,
  palm: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M8 13.5V6M8 6C5.5 4 3.5 4.8 2.5 6.5M8 6c2.5-2 4.5-1.2 5.5.5M8 6c-1.5-2.5-3.5-3-5-2M8 6c1.5-2.5 3.5-3 5-2"/></svg>`,
  water: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M2 6.5c2-1.5 4 1.5 6 0s4 1.5 6 0M2 10.5c2-1.5 4 1.5 6 0s4 1.5 6 0"/></svg>`,
  peak: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,2 14,13 2,13"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -483.33, maxX: 483.33, minZ: -416.67, maxZ: 416.67 };

  const curated = [
    { name: '米斯法特古村 · Old Misfah', x: anchors.oldMisfah.x, z: anchors.oldMisfah.z, h: 8.5, icon: 'cabin', priority: 100, hero: true },
    { name: '米斯法特古堡 · Hissen Al-Misfah', x: anchors.roganCastle.x, z: anchors.roganCastle.z, h: 11.2, icon: 'castle', priority: 99, hero: true },
    { name: '法拉吉灌溉水渠与石池 · Falaj Al-Misfah', x: anchors.falajBasin.x, z: anchors.falajBasin.z, h: 6.8, icon: 'water', priority: 98, hero: true },
    { name: '阶梯椰枣绿洲 · W9 步道花园', x: anchors.oasisTerraces.x, z: anchors.oasisTerraces.z, h: 7.8, icon: 'palm', priority: 97, hero: true },
    { name: '萨克干谷大峡谷 · Wadi Al-Saq', x: anchors.wadiCanyon.x, z: anchors.wadiCanyon.z, h: 8.5, icon: 'peak', priority: 95, hero: true },
    { name: '罗甘屋顶咖啡馆 · Rogan Cafe', x: anchors.roganCafe.x, z: anchors.roganCafe.z, h: 7.4, icon: 'cabin', priority: 93, hero: false },
    { name: '泥砖老屋民宿 · Pension Misfah Old House', x: anchors.pensionOldHouse.x, z: anchors.pensionOldHouse.z, h: 7.2, icon: 'cabin', priority: 91, hero: false },
    { name: '米斯法特古村拱门 · Bab Al-Misfah', x: anchors.babAlMisfah.x, z: anchors.babAlMisfah.z, h: 6.8, icon: 'castle', priority: 89, hero: false },
    { name: '南岸绿洲全景凉亭 · Viewpoint', x: anchors.viewpoint.x, z: anchors.viewpoint.z, h: 7.0, icon: 'palm', priority: 87, hero: false },
  ];

  const items = curated.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.cabin}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = Math.max(SEA_WATER_Y, getGroundHeight(spec.x, spec.z));
    return {
      ...spec,
      el,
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
    if (night > 0.56) return 0.14;
    ndc2D.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc2D, camera);
    const ro = raycaster.ray.origin, rd = raycaster.ray.direction;
    let hitSky = rd.y >= -0.02, gx = 0, gz = 0;
    if (!hitSky) {
      const t = (SEA_WATER_Y - ro.y) / rd.y;
      if (t < -800 || t > 2600) hitSky = true;
      else {
        gx = ro.x + rd.x * t; gz = ro.z + rd.z * t;
        if (gx < bnds.minX || gx > bnds.maxX || gz < bnds.minZ || gz > bnds.maxZ) hitSky = true;
      }
    }
    if (hitSky) sampleCol.copy(state.skyBg);
    else {
      const f = spatialMask.getFlags(gx, gz);
      if ((f & 8) !== 0) sampleCol.copy(state.waterShallow);
      else if ((f & 1) !== 0) sampleCol.copy(state.buildingWall).lerp(whiteCol, winter * 0.55);
      else sampleCol.copy(state.grassMid).lerp(state.snowTint, winter * 0.85);
      sampleCol.multiplyScalar(0.28 + 0.86 * (1 - night * 0.78));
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
