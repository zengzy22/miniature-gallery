import * as THREE from 'three';
import { getGroundHeight, LAKE_WATER_Y } from './terrain.js';

const ICONS = {
  church: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M8 1.5v3M6.5 3h3"/><polygon points="8,4.5 11.5,8 4.5,8"/><path d="M4.5 8v5.5h7V8M7 13.5v-2.5h2v2.5"/></svg>`,
  plaza: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><circle cx="8" cy="4.2" r="1.5"/><path d="M8 5.7v6.3M5 12h6M3 13.5h10"/></svg>`,
  peak: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="2,13 7,4 10.5,9.5 12.2,7.2 14.5,13"/></svg>`,
  lake: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M2 8.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 2.5-1 3.2-.4"/><path d="M2 11.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 2.5-1 3.2-.4"/></svg>`,
  castle: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M3 13.5V6h2V4h2v2h2V4h2v2h2v7.5H3z"/><path d="M6.8 13.5v-3h2.4v3"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -217, maxX: 217, minZ: -183, maxZ: 183 };

  const curated = [
    { name: '新教教堂 · 尖顶地标', x: anchors.christuskirche.spireX, z: anchors.christuskirche.spireZ, h: 17.5, icon: 'church', priority: 100, hero: true },
    { name: '集市广场 · Marktplatz', x: anchors.marktplatz.x, z: anchors.marktplatz.z, h: 6.0, icon: 'plaza', priority: 98, hero: true },
    { name: '圣母升天教堂 · 人骨堂', x: anchors.pfarrkirche.x, z: anchors.pfarrkirche.z, h: 10.5, icon: 'church', priority: 96, hero: true },
    { name: '世界遗产天空步道', x: anchors.welterbeblick.x + 5.5, z: anchors.welterbeblick.z, h: 7.0, icon: 'peak', priority: 97, hero: true },
    { name: '鲁道夫塔', x: anchors.rudolfsturm.x, z: anchors.rudolfsturm.z, h: 9.0, icon: 'castle', priority: 91, hero: false },
    { name: '萨尔茨堡盐矿缆车', x: anchors.salzbergbahn.x, z: anchors.salzbergbahn.z, h: 7.0, icon: 'peak', priority: 93, hero: true },
    { name: '哈尔施塔特湖', x: 58.0, z: 12.0, h: 4.5, icon: 'lake', priority: 95, hero: true },
    { name: '经典明信片机位', x: anchors.classicView.x, z: anchors.classicView.z, h: 5.5, icon: 'plaza', priority: 92, hero: true },
    { name: '湖心浴岛 · Badeinsel', x: anchors.badeinsel.x, z: anchors.badeinsel.z, h: 5.0, icon: 'lake', priority: 90, hero: false },
    { name: '格鲁布城堡', x: anchors.schlossGrub.x, z: anchors.schlossGrub.z, h: 9.0, icon: 'castle', priority: 86, hero: false },
  ];

  const items = curated.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.plaza}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = Math.max(LAKE_WATER_Y, getGroundHeight(spec.x, spec.z));
    return {
      ...spec,
      el,
      anchor: new THREE.Vector3(spec.x, gy + spec.h, spec.z),
      isDarkInk: false,
      estWidth: spec.name.length * (spec.hero ? 13.0 : 11.5) + 24,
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
      if ((f & 1) !== 0 || (f & 16) !== 0) sampleCol.copy(state.plasterTint).lerp(whiteCol, winter * 0.65);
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
        const camDist = camera.isOrthographicCamera ? 140 / Math.max(camera.zoom, 0.2) : camera.position.distanceTo(it.anchor);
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
