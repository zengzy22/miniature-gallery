import * as THREE from 'three';
import { getGroundHeight } from './terrain.js';

const ICONS = {
  tower: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M2.5 5h11M4 5V3h2v2M10 5V3h2v2"/><rect x="3.5" y="5" width="9" height="8.5"/><path d="M6.5 13.5v-3a1.5 1.5 0 0 1 3 0v3"/></svg>`,
  arch: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 13.5V4h11v9.5"/><path d="M5.5 13.5V9a2.5 2.5 0 0 1 5 0v4.5"/><path d="M1.5 4h13"/></svg>`,
  museum: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><polygon points="8,2.5 13.8,6.2 2.2,6.2"/><path d="M4.2 6.2v6M8 6.2v6M11.8 6.2v6M2 12.6h12"/></svg>`,
  gov: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45"><rect x="2.5" y="4.2" width="11" height="9.2" rx="0.8"/><path d="M2 4.2h12M5.5 7.2v3.5M8 7.2v3.5M10.5 7.2v3.5"/></svg>`,
};

export function createLandmarkLabels(containerEl, spatialMask, gisData) {
  const bnds = gisData.meta?.bounds || { minX: -320, maxX: 320, minZ: -250, maxZ: 250 };
  const rawSpecs = (gisData.landmarks || []).slice();

  // Keep iconic scenic Badaling landmarks & filter out verbose/auxiliary OSM survey codes
  const specs = [];
  const seen = new Set();
  for (const s of rawSpecs) {
    if (!s.name || seen.has(s.name)) continue;
    if (/延庆县|马面|护城墩|角台|日军|地堡|假烽火台|防火|厕所|售票|检票|停车|匾额|文保碑/.test(s.name)) continue;
    if (s.x < bnds.minX + 55 || s.x > bnds.maxX - 55 || s.z < bnds.minZ + 50 || s.z > bnds.maxZ - 50) continue;
    seen.add(s.name);
    const isHero = /^北八楼|^北四楼|^北一楼|^南四楼|^好汉坡|^北门锁钥|^居庸外镇/.test(s.name);
    specs.push({
      ...s,
      hero: isHero || s.hero,
      priority: isHero ? 96 : /北[二三五六七九十]|南[一二三五六七]|望京|博物|索道|缆车|詹天佑/.test(s.name) ? 84 : 72,
    });
  }
  // Ensure iconic Guancheng & Chadao labels are always crisp
  if (!seen.has('八达岭关城')) {
    specs.push({ name: '八达岭关城', x: -7, z: 28, h: 7.5, icon: 'arch', priority: 98, hero: true });
  }
  if (!seen.has('岔道古城')) {
    specs.push({ name: '岔道古城', x: -245, z: -145, h: 7.0, icon: 'gov', priority: 82, hero: false });
  }

  const items = specs.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.tower}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);
    const gy = getGroundHeight(spec.x, spec.z);
    return {
      ...spec,
      el,
      anchor: new THREE.Vector3(spec.x, gy + (spec.h || 7.0), spec.z),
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

  function estimateBackdropLuminance(ndcX, ndcY, anchorY, camera, state) {
    const night = state.nightFactor;
    const winter = state.weights[3];
    if (night > 0.62) return 0.14;

    ndc2D.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc2D, camera);
    const ro = raycaster.ray.origin;
    const rd = raycaster.ray.direction;

    let hitSky = rd.y >= -0.02;
    let gx = 0, gz = 0;
    if (!hitSky) {
      const t = (anchorY - ro.y) / rd.y;
      if (t < -600 || t > 1800) hitSky = true;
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
      if ((f & 1) !== 0 || (f & 16) !== 0) sampleCol.copy(state.buildingRoof).lerp(whiteCol, winter * 0.65);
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
    setVisible(v) {
      visible = v;
      containerEl.classList.toggle('hidden', !v);
    },
    update(camera, state) {
      if (!visible) return;
      const w = window.innerWidth, h = window.innerHeight;
      const candidates = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        projVec.copy(it.anchor).project(camera);
        if (projVec.z > 1 || projVec.z < -1) { it.el.style.opacity = '0'; continue; }
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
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

        const lum = estimateBackdropLuminance(c.ndcX, c.ndcY, c.it.anchor.y, camera, state);
        if (!c.it.isDarkInk && lum > 0.6) {
          c.it.isDarkInk = true;
          c.it.el.classList.remove('ink-light');
          c.it.el.classList.add('ink-dark');
        } else if (c.it.isDarkInk && lum < 0.51) {
          c.it.isDarkInk = false;
          c.it.el.classList.remove('ink-dark');
          c.it.el.classList.add('ink-light');
        }
      }
    },
  };
}
