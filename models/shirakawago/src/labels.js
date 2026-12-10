import * as THREE from 'three';
import { getGroundHeight, VALLEY_BASE_Y } from './terrain.js';

const ICONS = {
  gassho: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,1.8 14,10.5 2,10.5"/><path d="M4.2 10.5v3.2h7.6v-3.2"/><path d="M6.4 7.4h3.2"/></svg>`,
  bridge: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M1.5 11.5h13M4 4.2v7.3M12 4.2v7.3M1.5 11.2Q4 5 4 4.5Q8 9.2 12 4.5Q12 5 14.5 11.2"/></svg>`,
  temple: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M2 4.2h12M3.2 6.6h9.6M5 4.2v9.5M11 4.2v9.5"/></svg>`,
  viewpoint: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M1.8 11.8L6 5.2l3 4.2 2.2-2.6 3 5H1.8z"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -217, maxX: 217, minZ: -183, maxZ: 183 };

  const curated = [
    { name: '和田家住宅', x: anchors.wada.x, z: anchors.wada.z, h: 7.2, icon: 'gassho', priority: 100, hero: true },
    { name: '城山展望台', x: anchors.shiroyama.x, z: anchors.shiroyama.z, h: 5.5, icon: 'viewpoint', priority: 99, hero: true },
    { name: '相遇桥 · であい橋', x: anchors.deaiMid.x, z: anchors.deaiMid.z, h: 6.4, icon: 'bridge', priority: 98, hero: true },
    { name: '明善寺本堂 · 钟楼门', x: anchors.myozenjiHall.x, z: anchors.myozenjiHall.z - 2.0, h: 6.8, icon: 'temple', priority: 97, hero: true },
    { name: '神田家', x: anchors.kanda.x, z: anchors.kanda.z, h: 6.2, icon: 'gassho', priority: 96, hero: true },
    { name: '长濑家', x: anchors.nagase.x, z: anchors.nagase.z, h: 6.0, icon: 'gassho', priority: 95, hero: true },
    { name: '荻町合掌造村落', x: anchors.villageCore.x, z: anchors.villageCore.z, h: 5.2, icon: 'gassho', priority: 92, hero: true },
    { name: '白川八幡神社', x: anchors.hachiman.x, z: anchors.hachiman.z, h: 5.4, icon: 'temple', priority: 90, hero: false },
    { name: '大田樱', x: anchors.otaSakura.x, z: anchors.otaSakura.z, h: 4.8, icon: 'viewpoint', priority: 87, hero: false },
    { name: '白川乡之汤', x: anchors.onsen.x, z: anchors.onsen.z, h: 5.0, icon: 'gassho', priority: 85, hero: false },
    { name: '天守阁展望台', x: anchors.tenshukaku.x, z: anchors.tenshukaku.z, h: 5.0, icon: 'viewpoint', priority: 84, hero: false },
    { name: '白川乡观光案内所', x: anchors.touristInfo.x, z: anchors.touristInfo.z, h: 4.8, icon: 'gassho', priority: 82, hero: false },
    { name: '庄川', x: -22.5, z: -12.0, h: 3.5, icon: 'bridge', priority: 80, hero: false },
  ];

  const items = curated.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.gassho}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = Math.max(VALLEY_BASE_Y, getGroundHeight(spec.x, spec.z));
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
      const t = (5.5 - ro.y) / rd.y;
      if (t < -600 || t > 2200) hitSky = true;
      else {
        gx = ro.x + rd.x * t; gz = ro.z + rd.z * t;
        if (gx < bnds.minX || gx > bnds.maxX || gz < bnds.minZ || gz > bnds.maxZ) hitSky = true;
      }
    }
    if (hitSky) sampleCol.copy(state.skyBg);
    else {
      const f = spatialMask.getFlags(gx, gz);
      if ((f & 1) !== 0 || (f & 16) !== 0) sampleCol.copy(state.buildingRoof).lerp(whiteCol, winter * 0.78);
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
        const camDist = camera.isOrthographicCamera ? 130 / Math.max(camera.zoom, 0.2) : camera.position.distanceTo(it.anchor);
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
