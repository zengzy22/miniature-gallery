import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';

const ICONS = {
  peak: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,2 14,13 2,13"/><polyline points="5.5,7.8 8,9.5 10.5,7.6"/></svg>`,
  waterfall: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M3 3h4c2 0 3 1.5 3 4v6M6 3c1.5 0 2.5 1.5 2.5 4v6M4 13.5h8"/></svg>`,
  cabin: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><polygon points="8,2.5 14,7.2 2,7.2"/><rect x="3.5" y="7.2" width="9" height="6"/><rect x="6.7" y="9.4" width="2.6" height="3.8"/></svg>`,
  bridge: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><path d="M1.5 11.5Q8 5.2 14.5 11.5M3.5 11.5v2M12.5 11.5v2M1.5 13.2h13"/></svg>`,
  anchor: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><circle cx="8" cy="3.8" r="1.4"/><path d="M8 5.2v8.2M4.5 7.5h7M3 10.2a5 5 0 0 0 10 0"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData, anchors) {
  const bnds = gisData.meta?.bounds || { minX: -500, maxX: 500, minZ: -433.33, maxZ: 433.33 };

  const curated = [
    { name: '穆拉弗斯入海瀑布 · Múlafossur', x: anchors.mulafossur.x, z: anchors.mulafossur.z, h: 7.5, icon: 'waterfall', priority: 100, hero: true },
    { name: '加萨达鲁尔草皮屋村 · Gásadalur', x: anchors.villageCenter.x, z: anchors.villageCenter.z, h: 8.5, icon: 'cabin', priority: 99, hero: true },
    { name: '奥尔纳山 · Árnafjall 722m', x: anchors.arnafjall.x, z: anchors.arnafjall.z, h: 9.5, icon: 'peak', priority: 98, hero: true },
    { name: '廷德霍尔姆锯齿岛 · Tindhólmur', x: anchors.tindholmur.x, z: anchors.tindholmur.z, h: 8.0, icon: 'peak', priority: 97, hero: true },
    { name: '德兰加尼尔海上石拱门 · Drangarnir', x: anchors.drangarnir.x, z: anchors.drangarnir.z, h: 12.5, icon: 'anchor', priority: 96, hero: true },
    { name: '加萨达鲁尔庄园 · Gásadalsgarður', x: anchors.gasadalsgardur.x, z: anchors.gasadalsgardur.z, h: 7.2, icon: 'cabin', priority: 95, hero: true },
    { name: '穆拉弗斯悬崖观景台', x: anchors.mulafossurViewpoint.x, z: anchors.mulafossurViewpoint.z, h: 6.5, icon: 'waterfall', priority: 93, hero: false },
    { name: '达尔萨溪石桥 · Dalsá', x: anchors.streamBridge.x, z: anchors.streamBridge.z, h: 6.0, icon: 'bridge', priority: 91, hero: false },
    { name: '二战海崖石阶 (1940)', x: anchors.wwiiStairs.x, z: anchors.wwiiStairs.z, h: 6.2, icon: 'anchor', priority: 90, hero: false },
    { name: '加萨达鲁尔穿山隧道 · 2004', x: anchors.tunnelPortal.x, z: anchors.tunnelPortal.z, h: 7.0, icon: 'bridge', priority: 89, hero: false },
    { name: '穆拉弗斯草皮木屋 · Cottages', x: anchors.mulafossurCottages.x, z: anchors.mulafossurCottages.z, h: 6.8, icon: 'cabin', priority: 87, hero: false },
    { name: '埃斯图尔峰 · Eysturtindur 715m', x: anchors.eysturtindur.x, z: anchors.eysturtindur.z, h: 8.5, icon: 'peak', priority: 85, hero: false },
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
