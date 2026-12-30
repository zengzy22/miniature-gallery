import './atlas.css';
import { createFlatMap } from './flat-map.js';
import { locations, formatCoordinates, distanceKm, formatDistance } from './locations.js';
import { mountJourney, revealJourney, travel } from '../../shared/journey.js';

mountJourney();

const markerLayerEl = document.getElementById('world-markers');
const worldViewEl = document.getElementById('world-view');
const pinCardEl = document.getElementById('pin-card');
const pinPhotoEl = document.getElementById('pin-photo');
const pinNameEl = document.getElementById('pin-name');
const pinRegionEl = document.getElementById('pin-region');
const pinDescEl = document.getElementById('pin-desc');
const enterEl = document.getElementById('enter-scene');
const fromNameEl = document.getElementById('ticket-from-name');
const fromPlaceEl = document.getElementById('ticket-from-place');
const toNameEl = document.getElementById('ticket-to-name');
const toPlaceEl = document.getElementById('ticket-to-place');
const distanceEl = document.getElementById('ticket-distance');
const coordsEl = document.getElementById('ticket-coords');
const regionEl = document.getElementById('ticket-region');
const indexEl = document.getElementById('ticket-index');
const ctaLabelEl = document.getElementById('ticket-cta-label');
const pagerEl = document.getElementById('ticket-pager');
const ticketPassEl = document.getElementById('ticket-pass');
const btnPrev = document.getElementById('ticket-prev');
const btnNext = document.getElementById('ticket-next');
const btnReset = document.getElementById('reset-map');
const btnFullscreen = document.getElementById('toggle-fullscreen');

const controls = [];
let atlasMap = null;
let active = null;
let previous = null;

function pad(n) {
  return String(n).padStart(2, '0');
}

function regionLine(location) {
  return `${location.country} · ${location.province}`;
}

for (const location of locations) {
  const markerEl = document.createElement('div');
  markerEl.className = 'world-marker';
  markerEl.dataset.slug = location.slug;

  const pinBtn = document.createElement('button');
  pinBtn.type = 'button';
  pinBtn.className = 'map-pin';
  pinBtn.dataset.marker = location.slug;
  pinBtn.title = location.name;
  pinBtn.setAttribute('aria-label', location.name);
  pinBtn.setAttribute('aria-pressed', 'false');
  pinBtn.innerHTML = `<span class="pin-label">${location.shortName || location.name}</span><span class="map-pin-mark" aria-hidden="true">${location.iconSvg || ''}</span>`;
  markerEl.append(pinBtn);
  markerLayerEl.append(markerEl);

  controls.push({ ...location, element: markerEl, button: pinBtn });
  pinBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    closeClusterPopover();
    select(location);
  });
}

for (const location of locations) {
  const dot = document.createElement('button');
  dot.type = 'button';
  dot.className = 'pager-dot';
  dot.dataset.location = location.slug;
  dot.setAttribute('role', 'tab');
  dot.setAttribute('aria-label', location.name);
  dot.setAttribute('aria-selected', 'false');
  dot.addEventListener('click', () => select(location));
  pagerEl.append(dot);
}

const clusterPool = [];
const clusterPopoverEl = document.createElement('div');
clusterPopoverEl.className = 'cluster-popover';
clusterPopoverEl.setAttribute('role', 'menu');
clusterPopoverEl.setAttribute('aria-label', '选择聚集地点');
worldViewEl.append(clusterPopoverEl);

let openClusterKey = null;
let latestClusters = [];

function closeClusterPopover() {
  openClusterKey = null;
  clusterPopoverEl.classList.remove('open');
}

function openClusterPopover(cluster) {
  openClusterKey = cluster.key;
  clusterPopoverEl.innerHTML = '';
  for (const item of cluster.items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cluster-item';
    btn.setAttribute('aria-pressed', String(active?.slug === item.slug));
    btn.textContent = item.name;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      closeClusterPopover();
      select(item);
    });
    clusterPopoverEl.append(btn);
  }
  positionClusterPopover(cluster);
  clusterPopoverEl.classList.add('open');
}

function positionClusterPopover(cluster) {
  const { width, height } = atlasMap?.getSize() || { width: window.innerWidth, height: window.innerHeight };
  const pw = clusterPopoverEl.offsetWidth || 152;
  const ph = clusterPopoverEl.offsetHeight || 118;
  const ticketTop = document.getElementById('ticket-dock')?.getBoundingClientRect().top ?? height - 260;
  const maxTop = Math.max(72, ticketTop - ph - 8);
  let left = cluster.x + 18;
  if (left + pw > width - 12) left = cluster.x - pw - 18;
  left = Math.max(12, Math.min(width - pw - 12, left));
  let top = cluster.y - ph * 0.5;
  top = Math.max(72, Math.min(maxTop, top));
  const cardConcealed = pinCardEl.hidden || pinCardEl.style.visibility === 'hidden';
  if (!cardConcealed) {
    const card = pinCardEl.getBoundingClientRect();
    const stage = worldViewEl.getBoundingClientRect();
    const cardLeft = card.left - stage.left;
    const cardTop = card.top - stage.top;
    const overlaps =
      left < cardLeft + card.width &&
      left + pw > cardLeft &&
      top < cardTop + card.height &&
      top + ph > cardTop;
    if (overlaps) {
      top = cardTop + card.height + 10;
      if (top + ph > ticketTop - 8) top = Math.max(72, cardTop - ph - 10);
    }
  }
  top = Math.max(72, Math.min(maxTop, top));
  clusterPopoverEl.style.left = `${left.toFixed(1)}px`;
  clusterPopoverEl.style.top = `${top.toFixed(1)}px`;
}

function clusterMarkers() {
  if (!atlasMap) return;
  const { width, height } = atlasMap.getSize();
  const projected = controls.map((item) => {
    const point = atlasMap.project(item.lat, item.lon);
    return { ...item, x: point.x, y: point.y };
  });

  const used = new Set();
  const clusters = [];
  const threshold = width < 720 ? 30 : 26;

  for (let i = 0; i < projected.length; i++) {
    if (used.has(projected[i].slug)) continue;
    const group = [projected[i]];
    used.add(projected[i].slug);
    for (let j = i + 1; j < projected.length; j++) {
      if (used.has(projected[j].slug)) continue;
      if (Math.hypot(projected[i].x - projected[j].x, projected[i].y - projected[j].y) <= threshold) {
        group.push(projected[j]);
        used.add(projected[j].slug);
      }
    }
    if (group.length > 1) {
      clusters.push({
        key: group.map((item) => item.slug).sort().join('|'),
        items: group,
        x: group.reduce((sum, item) => sum + item.x, 0) / group.length,
        y: group.reduce((sum, item) => sum + item.y, 0) / group.length,
        hasSelected: group.some((item) => item.slug === active?.slug),
      });
    }
  }

  latestClusters = clusters;
  const clustered = new Set(clusters.flatMap((cluster) => cluster.items.map((item) => item.slug)));

  for (const item of controls) {
    if (clustered.has(item.slug)) {
      item.element.style.visibility = 'hidden';
      continue;
    }
    const point = atlasMap.project(item.lat, item.lon);
    const onScreen = point.x > -48 && point.x < width + 48 && point.y > -48 && point.y < height + 48;
    item.element.style.visibility = onScreen ? 'visible' : 'hidden';
    item.element.style.transform = `translate3d(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px, 0)`;
    const label = item.button.querySelector('.pin-label');
    if (label) label.hidden = !(item.slug === active?.slug || width >= 860);
  }

  while (clusterPool.length < clusters.length) {
    const orb = document.createElement('button');
    orb.type = 'button';
    orb.className = 'cluster-orb';
    orb.addEventListener('click', (event) => {
      event.stopPropagation();
      const found = latestClusters.find((cluster) => cluster.key === orb.dataset.clusterKey);
      if (!found) return;
      if (openClusterKey === found.key) closeClusterPopover();
      else openClusterPopover(found);
    });
    markerLayerEl.append(orb);
    clusterPool.push(orb);
  }

  for (let i = 0; i < clusterPool.length; i++) {
    const orb = clusterPool[i];
    const cluster = clusters[i];
    if (!cluster) {
      orb.classList.remove('visible', 'has-selected');
      continue;
    }
    orb.dataset.clusterKey = cluster.key;
    orb.textContent = String(cluster.items.length);
    orb.setAttribute('aria-label', `${cluster.items.length} 处景点，点击展开`);
    orb.classList.add('visible');
    orb.classList.toggle('has-selected', cluster.hasSelected);
    orb.style.transform = `translate3d(${cluster.x.toFixed(1)}px, ${cluster.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
  }

  positionPinCard();

  if (openClusterKey) {
    const still = clusters.find((cluster) => cluster.key === openClusterKey);
    if (still) positionClusterPopover(still);
    else closeClusterPopover();
  }
}

function markerObstacles() {
  const points = [];
  for (const item of controls) {
    if (item.element.style.visibility === 'hidden') continue;
    if (item.slug === active?.slug) continue;
    const point = atlasMap.project(item.lat, item.lon);
    points.push(point);
  }
  for (const cluster of latestClusters) {
    points.push({ x: cluster.x, y: cluster.y });
  }
  if (active && !latestClusters.some((cluster) => cluster.items.some((item) => item.slug === active.slug))) {
    points.push(atlasMap.project(active.lat, active.lon));
  }
  return points;
}

function cardHitsMarker(left, top, cardW, cardH, points) {
  const pad = 16;
  return points.some((point) => (
    point.x >= left - pad &&
    point.x <= left + cardW + pad &&
    point.y >= top - pad &&
    point.y <= top + cardH + pad
  ));
}

function positionPinCard() {
  if (!active || !atlasMap || pinCardEl.hidden) return;
  const { width, height } = atlasMap.getSize();
  const clustered = latestClusters.find((cluster) => cluster.items.some((item) => item.slug === active.slug));
  const point = clustered ? { x: clustered.x, y: clustered.y } : atlasMap.project(active.lat, active.lon);
  const cardW = pinCardEl.offsetWidth || 248;
  const cardH = pinCardEl.offsetHeight || 180;
  const ticketTop = document.getElementById('ticket-dock')?.getBoundingClientRect().top ?? height - 260;
  const roomAboveTicket = ticketTop - 68;
  if (roomAboveTicket < cardH + 8) {
    pinCardEl.style.visibility = 'hidden';
    pinCardEl.style.pointerEvents = 'none';
    return;
  }
  pinCardEl.style.visibility = '';
  pinCardEl.style.pointerEvents = '';
  const maxTop = Math.max(68, ticketTop - cardH - 8);
  const clamp = (left, top) => ({
    left: Math.max(12, Math.min(width - cardW - 12, left)),
    top: Math.max(68, Math.min(maxTop, top)),
  });
  const candidates = [
    clamp(point.x + 22, point.y - cardH - 28),
    clamp(point.x - cardW - 22, point.y - cardH - 28),
    clamp(point.x + 22, point.y + 36),
    clamp(point.x - cardW - 22, point.y + 36),
  ];
  const obstacles = markerObstacles();
  const selectedPoint = clustered ? { x: clustered.x, y: clustered.y } : point;
  const chosen =
    candidates.find((candidate) => !cardHitsMarker(candidate.left, candidate.top, cardW, cardH, obstacles)) ||
    candidates.find((candidate) => !cardHitsMarker(candidate.left, candidate.top, cardW, cardH, [selectedPoint])) ||
    candidates[0];
  pinCardEl.style.left = `${chosen.left.toFixed(1)}px`;
  pinCardEl.style.top = `${chosen.top.toFixed(1)}px`;
}

function updateTicket(location) {
  const index = locations.findIndex((item) => item.slug === location.slug);
  fromNameEl.textContent = previous ? previous.shortName || previous.name : '图集';
  fromPlaceEl.textContent = previous ? regionLine(previous) : '启程';
  toNameEl.textContent = location.shortName || location.name;
  toPlaceEl.textContent = regionLine(location);
  distanceEl.textContent = previous ? formatDistance(distanceKm(previous, location)) : '—';
  coordsEl.textContent = formatCoordinates(location);
  regionEl.textContent = location.city || regionLine(location);
  indexEl.textContent = `${pad(index + 1)} / ${pad(locations.length)}`;
  ctaLabelEl.textContent = `前往${location.name}`;
  enterEl.href = `/${location.slug}/`;

  pinPhotoEl.src = `/previews/${location.slug}.webp`;
  pinPhotoEl.alt = location.name;
  pinNameEl.textContent = location.name;
  pinRegionEl.textContent = regionLine(location);
  pinDescEl.textContent = location.tagline || location.desc || '';
  pinCardEl.hidden = false;

  for (const dot of pagerEl.querySelectorAll('.pager-dot')) {
    dot.setAttribute('aria-selected', String(dot.dataset.location === location.slug));
  }
}

function select(location, instant = false) {
  if (active && active.slug !== location.slug) previous = active;
  active = location;
  for (const item of controls) {
    const selected = item.slug === location.slug;
    item.button.setAttribute('aria-pressed', String(selected));
    item.element.classList.toggle('selected', selected);
  }
  updateTicket(location);

  const url = new URL(window.location.href);
  if (url.searchParams.get('scene') !== location.slug) {
    url.searchParams.set('scene', location.slug);
    history.replaceState(history.state, '', url);
  }

  atlasMap?.setRoute(previous, location);
  atlasMap?.focus(location, instant);
  clusterMarkers();
}

function step(delta) {
  if (!active) return;
  const index = locations.findIndex((item) => item.slug === active.slug);
  select(locations[(index + delta + locations.length) % locations.length]);
}

enterEl.addEventListener('click', (event) => {
  if (!active) return;
  closeClusterPopover();
  travel(event, enterEl.href, {
    direction: 'dive',
    label: active.name,
    sublabel: active.title || active.province,
    night: false,
    beforeLeave: () => {
      document.body.classList.add('shuttle-departing');
      worldViewEl.classList.add('world-departing');
      atlasMap?.departZoom(active);
    },
  });
});

btnPrev?.addEventListener('click', () => step(-1));
btnNext?.addEventListener('click', () => step(1));
btnReset?.addEventListener('click', () => atlasMap?.reset());

const rootEl = document.documentElement;
const isFs = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
btnFullscreen?.addEventListener('click', async () => {
  try {
    if (!isFs()) {
      if (rootEl.requestFullscreen) await rootEl.requestFullscreen({ navigationUI: 'hide' });
      else if (rootEl.webkitRequestFullscreen) await rootEl.webkitRequestFullscreen();
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      await document.webkitExitFullscreen();
    }
  } catch {
    // iOS Safari skips browser fullscreen.
  }
});
const syncFs = () => {
  const activeFs = isFs();
  document.body.classList.toggle('browser-fullscreen', activeFs);
  btnFullscreen?.setAttribute('aria-pressed', String(activeFs));
};
document.addEventListener('fullscreenchange', syncFs);
document.addEventListener('webkitfullscreenchange', syncFs);

document.addEventListener('click', (event) => {
  if (!clusterPopoverEl.contains(event.target) && !event.target.closest?.('.cluster-orb')) {
    closeClusterPopover();
  }
});

pinCardEl.addEventListener('dragstart', (event) => {
  event.preventDefault();
});
pinCardEl.addEventListener('pointerdown', (event) => {
  atlasMap?.pointerDown(event);
});
pinCardEl.addEventListener('pointermove', (event) => {
  atlasMap?.pointerMove(event);
});
pinCardEl.addEventListener('pointerup', (event) => {
  atlasMap?.pointerUp(event);
});
pinCardEl.addEventListener('pointercancel', (event) => {
  atlasMap?.pointerUp(event);
});
pinCardEl.addEventListener(
  'wheel',
  (event) => {
    atlasMap?.wheel(event);
  },
  { passive: false }
);

let ticketTouchX = 0;
ticketPassEl.addEventListener('touchstart', (event) => {
  ticketTouchX = event.changedTouches[0].clientX;
}, { passive: true });
ticketPassEl.addEventListener('touchend', (event) => {
  if (event.target.closest('a, button')) return;
  const dx = event.changedTouches[0].clientX - ticketTouchX;
  if (Math.abs(dx) < 42) return;
  step(dx < 0 ? 1 : -1);
}, { passive: true });

window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight') step(1);
  if (event.key === 'ArrowLeft') step(-1);
});

for (const evt of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(evt, (event) => event.preventDefault(), { passive: false });
}

window.addEventListener('pageshow', () => {
  document.body.classList.remove('shuttle-departing');
  worldViewEl.classList.remove('world-departing');
});

const slugParam = new URLSearchParams(location.search).get('scene');
const initialLoc = locations.find((item) => item.slug === slugParam) || locations[0];

requestAnimationFrame(() => {
  atlasMap = createFlatMap(document.getElementById('atlas-map'), {
    onViewChange: clusterMarkers,
    onDragStart: closeClusterPopover,
  });
  select(initialLoc, true);
  requestAnimationFrame(revealJourney);
});
