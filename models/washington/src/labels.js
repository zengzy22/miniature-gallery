import * as THREE from 'three';
import { getGroundHeight } from './gis_terrain.js';

/**
 * Pure Typography + Minimal SVG Icon 3D-Projected Landmark Labels (NO box containers!)
 * - Covers ALL major famous Washington D.C. landmarks & museums at their exact 1:1 GIS coordinates
 * - Dynamically adapts ink color (crisp white vs deep charcoal ink) per label as camera angle,
 *   altitude, season, style, or 24h lighting changes so EVERY label stays clearly legible!
 * - Priority-based 2D bounding-box anti-overlap keeps zoomed-out views clean & uncrowded.
 */

const ICONS = {
  obelisk: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"><polygon points="8,1.2 10.6,4.8 11.4,14.8 4.6,14.8 5.4,4.8"/><line x1="8" y1="1.6" x2="8" y2="14.6" opacity="0.6" stroke-width="1"/></svg>`,
  dome: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 1.5v2"/><path d="M4.2 8.5a3.8 3.8 0 0 1 7.6 0"/><path d="M2.5 8.5h11v4.8h-11z"/><path d="M1.5 13.5h13"/></svg>`,
  portico: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><polygon points="8,2.2 14,6 2,6"/><path d="M4 6v6.5M6.7 6v6.5M9.3 6v6.5M12 6v6.5M2 12.8h12"/></svg>`,
  temple: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"><path d="M2 4.2h12M3 6.2v5.8M6.3 6.2v5.8M9.7 6.2v5.8M13 6.2v5.8M1.5 12.6h13M2.5 14.2h11"/></svg>`,
  arch: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 13.5V4h11v9.5"/><path d="M5.5 13.5V9a2.5 2.5 0 0 1 5 0v4.5"/><path d="M1.5 4h13"/></svg>`,
  museum: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><polygon points="8,2.5 13.8,6.2 2.2,6.2"/><path d="M4.2 6.2v6M8 6.2v6M11.8 6.2v6M2 12.6h12"/></svg>`,
  castle: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><path d="M3 13.5V6l1.6-3 1.6 3v7.5M9.8 13.5V5.2l1.6-3 1.6 3v8.3M6.2 9.5h3.6M2 13.5h12"/></svg>`,
  tower: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><polygon points="8,1.2 10.8,5.2 5.2,5.2"/><rect x="5.4" y="5.2" width="5.2" height="9.2"/><circle cx="8" cy="8.2" r="1.1" fill="currentColor" stroke="none"/></svg>`,
  corona: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><polygon points="3,4 13,4 12,7 4,7"/><polygon points="2.5,7.2 13.5,7.2 12.4,10.2 3.6,10.2"/><polygon points="2,10.4 14,10.4 12.8,13.5 3.2,13.5"/></svg>`,
  aero: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 2.5L2.5 7.4l4.3 1.8 1.8 4.3 4.9-11z"/></svg>`,
  gov: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45"><rect x="2.5" y="4.2" width="11" height="9.2" rx="0.8"/><path d="M2 4.2h12M5.5 7.2v3.5M8 7.2v3.5M10.5 7.2v3.5"/></svg>`,
  water: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 7.2c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 3.5-0.6"/><path d="M2 11.2c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 3.5-0.6"/></svg>`,
};

const LANDMARK_SPECS = [
  // Tier 1: Iconic Hero Landmarks (always highest priority)
  { name: '华盛顿纪念碑', x: 0, z: 0, h: 30.2, icon: 'obelisk', priority: 100, hero: true },
  { name: '美国国会大厦', x: 378.1, z: -7.7, h: 21.8, icon: 'dome', priority: 96, hero: true },
  { name: '白宫', x: -17.6, z: -152.0, h: 8.6, icon: 'portico', priority: 95, hero: true },
  { name: '林肯纪念堂', x: -215.5, z: 3.4, h: 9.8, icon: 'temple', priority: 94, hero: true },
  { name: '杰斐逊纪念堂', x: -17.6, z: 149.6, h: 11.4, icon: 'dome', priority: 92, hero: true },
  { name: '五角大楼', x: -302.0, z: 342.0, h: 9.0, icon: 'gov', priority: 91, hero: true },

  // Tier 2: Renowned National Mall Monuments, Museums, Capitol Hill & Expanded Landmarks
  { name: '美国最高法院', x: 446.0, z: -8.0, h: 10.2, icon: 'temple', priority: 86 },
  { name: '国会图书馆', x: 446.0, z: 24.0, h: 10.6, icon: 'dome', priority: 85 },
  { name: '联合车站', x: 416.0, z: -140.0, h: 10.5, icon: 'arch', priority: 85 },
  { name: '肯尼迪艺术中心', x: -295.0, z: -115.0, h: 9.8, icon: 'museum', priority: 85 },
  { name: '二战纪念碑', x: -75.4, z: 1.6, h: 5.5, icon: 'arch', priority: 84 },
  { name: '国家自然历史博物馆', x: 133.8, z: -34.8, h: 12.2, icon: 'museum', priority: 83 },
  { name: '国家美术馆', x: 221.5, z: -33.8, h: 10.6, icon: 'museum', priority: 82 },
  { name: '国家航空航天博物馆', x: 221.3, z: 26.4, h: 8.8, icon: 'aero', priority: 81 },
  { name: '史密森尼城堡', x: 134.6, z: 12.9, h: 12.8, icon: 'castle', priority: 80 },
  { name: '老邮局钟楼', x: 112.3, z: -81.7, h: 21.6, icon: 'tower', priority: 79 },
  { name: '非裔美国人历史博物馆', x: 37.0, z: -26.2, h: 9.2, icon: 'corona', priority: 78 },
  { name: '阿灵顿国家公墓', x: -450.0, z: 80.0, h: 6.5, icon: 'temple', priority: 77 },
  { name: '国家美国历史博物馆', x: 71.4, z: -32.5, h: 8.8, icon: 'museum', priority: 76 },
  { name: '杜邦圆环', x: -120.0, z: -372.0, h: 6.5, icon: 'arch', priority: 75 },
  { name: '乔治城', x: -410.0, z: -285.0, h: 8.0, icon: 'gov', priority: 74 },
  { name: '海军造船厂', x: 465.0, z: 255.0, h: 8.5, icon: 'water', priority: 74 },
  { name: '罗斯林', x: -505.0, z: -125.0, h: 16.5, icon: 'tower', priority: 74 },

  // Tier 3: Famous Federal Triangle, White House Precinct, Museums & Scenic Waters
  { name: '国家档案馆', x: 178.2, z: -62.3, h: 9.0, icon: 'gov', priority: 72 },
  { name: '美国财政部', x: 12.1, z: -149.8, h: 9.2, icon: 'gov', priority: 71 },
  { name: '艾森豪威尔行政楼', x: -49.9, z: -149.7, h: 9.4, icon: 'gov', priority: 70 },
  { name: '美国商务部', x: 32.3, z: -79.1, h: 9.6, icon: 'gov', priority: 68 },
  { name: '美国司法部', x: 147.1, z: -61.8, h: 9.6, icon: 'gov', priority: 67 },
  { name: '美国农业部', x: 86.6, z: 41.3, h: 9.6, icon: 'gov', priority: 66 },
  { name: '赫希洪博物馆', x: 177.9, z: 23.4, h: 8.2, icon: 'museum', priority: 65 },
  { name: '印第安人博物馆', x: 269.2, z: 21.6, h: 8.2, icon: 'museum', priority: 64 },
  { name: '东波托马克公园', x: 115.0, z: 255.0, h: 4.0, icon: 'water', priority: 63 },
  { name: '林肯倒影池', x: -145.0, z: 2.0, h: 1.8, icon: 'water', priority: 62 },
  { name: '潮汐湖', x: -40.0, z: 86.0, h: 1.8, icon: 'water', priority: 61 },
];

export function createLandmarkLabels(containerEl, spatialMask, bounds = null) {
  const bnds = bounds || { minX: -590, maxX: 750, minZ: -400, maxZ: 380 };
  const items = LANDMARK_SPECS.map((spec) => {
    const el = document.createElement('div');
    el.className = `map-label ${spec.hero ? 'map-label-hero' : ''} ink-light`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="lbl-icon">${ICONS[spec.icon] || ICONS.gov}</span><span class="lbl-text">${spec.name}</span>`;
    containerEl.appendChild(el);

    const gy = getGroundHeight(spec.x, spec.z);
    return {
      ...spec,
      el,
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
    const night = state.nightFactor;
    const winter = state.weights[3];

    // Deep night is always dark backdrop -> crisp bright text!
    if (night > 0.62) return 0.14;

    ndc2D.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc2D, camera);
    const ro = raycaster.ray.origin;
    const rd = raycaster.ray.direction;

    // 1. Check if camera view behind this label sees sky (horizon or outside map bounds)
    let hitSky = rd.y >= -0.02;
    let gx = 0;
    let gz = 0;
    if (!hitSky) {
      const t = -ro.y / rd.y;
      if (t < -500 || t > 1800) {
        hitSky = true;
      } else {
        gx = ro.x + rd.x * t;
        gz = ro.z + rd.z * t;
        if (gx < bnds.minX || gx > bnds.maxX || gz < bnds.minZ || gz > bnds.maxZ) {
          hitSky = true;
        }
      }
    }

    if (hitSky) {
      sampleCol.copy(state.skyBg);
    } else {
      // Sample what lies on the map directly behind the label's screen position
      const f = spatialMask.getFlags(gx, gz);
      if ((f & 1) !== 0) {
        // Building roof / marble / limestone (brightest ground-projected material)
        sampleCol.copy(state.buildingRoof).lerp(whiteCol, winter * 0.65);
      } else if ((f & 8) !== 0) {
        // Water surface
        sampleCol.copy(state.waterShallow).lerp(state.waterDeep, 0.45);
      } else if ((f & 2) !== 0) {
        // Asphalt roadway
        sampleCol.copy(state.roadColor).lerp(state.snowTint, winter * 0.72);
      } else if ((f & 4) !== 0) {
        // Pale stone sidewalk / plaza
        sampleCol.copy(state.pathColor).lerp(state.snowTint, winter * 0.85);
      } else {
        // Park lawn / trees (deepest green in spring/summer, snowy white in winter)
        sampleCol.copy(state.grassMid).lerp(state.snowTint, winter * 0.88);
      }
      // Account for daytime sun + dusk dimming on ground surfaces
      const lightMul = 0.25 + 0.88 * (1 - night * 0.78);
      sampleCol.multiplyScalar(lightMul);
    }

    // Perceptual sRGB luminance (gamma approx)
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

        // Keep clear of top header (y < 96) and bottom dock (y > h - 106) and edges
        if (sx < 54 || sx > w - 54 || sy < 94 || sy > h - 108) {
          it.el.style.opacity = '0';
          continue;
        }

        const camDist = camera.isOrthographicCamera
          ? 155 / Math.max(camera.zoom, 0.2)
          : camera.position.distanceTo(it.anchor);
        // Secondary tier labels hide gently when zoomed far out so overview stays crisp
        if (!it.hero && it.priority < 73 && camDist > 320) {
          it.el.style.opacity = '0';
          continue;
        }

        candidates.push({
          it,
          sx,
          sy,
          ndcX: projVec.x,
          ndcY: projVec.y,
          score: it.priority * 10 - camDist * 0.08,
        });
      }

      // Sort by priority & proximity so hero landmarks always claim space cleanly
      candidates.sort((a, b) => b.score - a.score);

      const placedBoxes = [];
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const hw = c.it.estWidth * 0.52 + 8;
        const hh = c.it.estHeight * 0.55 + 5;
        const x0 = c.sx - hw;
        const x1 = c.sx + hw;
        const y0 = c.sy - c.it.estHeight - 4;
        const y1 = c.sy + 4;

        let overlaps = false;
        for (let j = 0; j < placedBoxes.length; j++) {
          const b = placedBoxes[j];
          if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) {
            overlaps = true;
            break;
          }
        }

        if (overlaps) {
          c.it.el.style.opacity = '0';
          continue;
        }

        placedBoxes.push({ x0, x1, y0, y1 });
        c.it.el.style.transform = `translate(${c.sx.toFixed(1)}px, ${c.sy.toFixed(1)}px) translate(-50%, -100%)`;
        c.it.el.style.opacity = '1';

        // Dynamically adapt font & icon ink color based on real-time backdrop behind this label!
        const lum = estimateBackdropLuminance(c.ndcX, c.ndcY, camera, state);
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
