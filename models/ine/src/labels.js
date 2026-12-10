import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';

const ICONS = {
  arch: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><path d="M2 5.5h12M3.5 5.5v8M12.5 5.5v8M2.5 3.5h11M6 5.5v2.5h4V5.5"/></svg>`,
  tower: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><path d="M8 2.2 13.6 6H2.4L8 2.2Z"/><path d="M4.2 6v7.2M11.8 6v7.2M2.5 13.2h11"/></svg>`,
  port: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="4.2" r="1.4"/><path d="M8 5.6v7.2M4.5 9.5c0 2.1 1.6 3.3 3.5 3.3s3.5-1.2 3.5-3.3M5.5 7.2h5"/></svg>`,
  island: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12.2c2-1.2 4-1.2 6 0s4 1.2 6 0"/><path d="M4 11.2 8 4.8l4 6.4"/></svg>`,
};

/**
 * 3D-tracked clean typography landmark labels for Ine Funaya (zero container boxes!).
 */
export function createLandmarkLabels(containerEl, spatialMask, gisData) {
  const bnds = gisData.meta?.bounds || { minX: -233, maxX: 233, minZ: -183, maxZ: 183 };

  // Curated bilingual-authentic Ine Funaya landmarks aligned with exact surveyed GIS coordinates!
  const specs = [
    { name: '伊根舟屋群', x: -16.0, z: -2.0, h: 6.2, icon: 'tower', priority: 98, hero: true },
    { name: '舟屋群展望所', x: 68.08, z: -26.6, h: 6.8, icon: 'tower', priority: 95, hero: true },
    { name: '伊根漁港', x: 79.8, z: -16.0, h: 6.5, icon: 'port', priority: 92, hero: true },
    { name: '向井酒造', x: -1.6, z: -32.4, h: 5.8, icon: 'arch', priority: 90, hero: false },
    { name: '伊根湾遊覧船乗り場', x: 60.8, z: -19.8, h: 5.5, icon: 'port', priority: 86, hero: false },
    { name: '伊根浦公園', x: 14.05, z: -54.36, h: 5.5, icon: 'arch', priority: 84, hero: false },
    { name: '青島', x: -30.0, z: 122.0, h: 8.5, icon: 'island', priority: 91, hero: true },
    { name: '平田山 海蔵寺', x: -6.3, z: -48.6, h: 6.0, icon: 'arch', priority: 78, hero: false },
  ];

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
  const woodCol = new THREE.Color('#665040');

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
      if ((f & 8) !== 0) sampleCol.copy(state.waterShallow);
      else if ((f & 1) !== 0) sampleCol.copy(woodCol);
      else if ((f & 4) !== 0) sampleCol.copy(state.pathColor);
      else if ((f & 2) !== 0) sampleCol.copy(state.roadColor);
      else sampleCol.copy(state.grassMid).lerp(state.snowTint, winter * 0.72);
      sampleCol.multiplyScalar(0.32 + 0.82 * (1 - night * 0.78));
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
      const padX = isMobile ? 64 : 66;
      const padTop = isMobile ? 64 : 78;
      const padBottom = isMobile ? 128 : 108;

      const candidates = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        projVec.copy(it.anchor).project(camera);
        if (projVec.z > 1 || projVec.z < -1) {
          it.el.style.opacity = '0';
          continue;
        }
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
        if (sx < padX || sx > w - padX || sy < padTop || sy > h - padBottom) {
          it.el.style.opacity = '0';
          continue;
        }
        const camDist = camera.isOrthographicCamera ? 155 / Math.max(camera.zoom, 0.2) : camera.position.distanceTo(it.anchor);
        if (!it.hero && it.priority < 84 && camDist > 265) {
          it.el.style.opacity = '0';
          continue;
        }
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
