import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';

const ICONS = {
  arch: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><path d="M3 13.5V9a5 5 0 0 1 10 0v4.5"/><path d="M8 2v2M6.7 3h2.6"/><path d="M2 13.5h12"/></svg>`,
  tower: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><path d="M2.5 5.5h11M4 5.5V3.5h2v2M10 5.5V3.5h2v2"/><rect x="3.5" y="5.5" width="9" height="8"/><path d="M6.5 13.5v-3a1.5 1.5 0 0 1 3 0v3"/></svg>`,
  museum: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><polygon points="8,2.5 13.8,6.2 2.2,6.2"/><path d="M4.2 6.2v6M8 6.2v6M11.8 6.2v6M2 12.6h12"/></svg>`,
  gov: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2.5" y="4.5" width="11" height="8.8" rx="0.8"/><path d="M2 4.5h12M5.5 7.5v3.2M8 7.5v3.2M10.5 7.5v3.2"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData) {
  const bnds = gisData.meta?.bounds || { minX: -417, maxX: 417, minZ: -333, maxZ: 333 };
  const specs = (gisData.landmarks || []).slice();

  const items = specs.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.arch}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = Math.max(SEA_WATER_Y, getGroundHeight(spec.x, spec.z));
    return {
      ...spec,
      el,
      anchor: new THREE.Vector3(spec.x, gy + (spec.h || 6.0), spec.z),
      isDarkInk: false,
      estWidth: spec.name.length * (spec.hero ? 13.5 : 12) + 24,
      estHeight: spec.hero ? 22 : 19,
    };
  });

  const projVec = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const ndc2D = new THREE.Vector2();
  const sampleCol = new THREE.Color();
  const whiteCol = new THREE.Color('#ece7dd');

  function estimateBackdropLuminance(ndcX, ndcY, anchorY, camera, state) {
    const night = state.nightFactor;
    const winter = state.weights[3];
    if (night > 0.52) return 0.14;

    ndc2D.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc2D, camera);
    const ro = raycaster.ray.origin;
    const rd = raycaster.ray.direction;

    let hitSky = rd.y >= -0.02;
    let gx = 0, gz = 0;
    if (!hitSky) {
      const t = (anchorY - ro.y) / rd.y;
      if (t < -700 || t > 2200) hitSky = true;
      else {
        gx = ro.x + rd.x * t;
        gz = ro.z + rd.z * t;
        if (gx < bnds.minX || gx > bnds.maxX || gz < bnds.minZ || gz > bnds.maxZ) hitSky = true;
      }
    }

    if (hitSky) {
      sampleCol.copy(state.skyBg);
    } else {
      const f = spatialMask.getFlags(gx, gz);
      if ((f & 8) !== 0) sampleCol.copy(state.waterDeep);
      else if ((f & 1) !== 0) sampleCol.copy(whiteCol);
      else if ((f & 4) !== 0) sampleCol.copy(state.pathColor);
      else if ((f & 2) !== 0) sampleCol.copy(state.roadColor);
      else sampleCol.copy(state.grassMid).lerp(state.snowTint, winter * 0.65);
      sampleCol.multiplyScalar(0.28 + 0.85 * (1 - night * 0.78));
    }

    const r = Math.pow(THREE.MathUtils.clamp(sampleCol.r, 0, 1), 0.55);
    const g = Math.pow(THREE.MathUtils.clamp(sampleCol.g, 0, 1), 0.55);
    const b = Math.pow(THREE.MathUtils.clamp(sampleCol.b, 0, 1), 0.55);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  let visible = true;
  return {
    setVisible(v) {
      visible = v;
      containerEl.classList.toggle('hidden', !v);
    },
    update(camera, state) {
      if (!visible) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const isMobile = w <= 768;
      const padX = isMobile ? 68 : 66;
      const padTop = isMobile ? 64 : 78;
      const padBottom = isMobile ? 128 : 108;

      const candidates = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        projVec.copy(it.anchor).project(camera);
        if (projVec.z > 1 || projVec.z < -1) { it.el.style.opacity = '0'; continue; }
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
        if (sx < padX || sx > w - padX || sy < padTop || sy > h - padBottom) {
          it.el.style.opacity = '0';
          continue;
        }
        const camDist = camera.isOrthographicCamera ? 155 / Math.max(camera.zoom, 0.2) : camera.position.distanceTo(it.anchor);
        if (!it.hero && it.priority < 84 && camDist > 265) { it.el.style.opacity = '0'; continue; }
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

        const lum = estimateBackdropLuminance(c.ndcX, c.ndcY, c.it.anchor.y, camera, state);
        if (!c.it.isDarkInk && lum > 0.62) {
          c.it.isDarkInk = true;
          c.it.el.classList.remove('ink-light');
          c.it.el.classList.add('ink-dark');
        } else if (c.it.isDarkInk && lum < 0.53) {
          c.it.isDarkInk = false;
          c.it.el.classList.remove('ink-dark');
          c.it.el.classList.add('ink-light');
        }
      }
    },
  };
}
