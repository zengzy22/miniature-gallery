import './atlas.css';
import { createGlobe } from './globe.js';
import { locations, formatCoordinates, groupLocationsByRegion } from './locations.js';
import { mountJourney, revealJourney, travel } from '../../shared/journey.js';

mountJourney();

// Beijing time widget (always Asia/Shanghai, regardless of the visitor's timezone)
const bjTimeEl = document.getElementById('bj-clock-time');
const bjDateEl = document.getElementById('bj-clock-date');
if (bjTimeEl && bjDateEl) {
  const bjFmt = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const tickBeijingClock = () => {
    const now = new Date();
    const p = Object.fromEntries(bjFmt.formatToParts(now).map((x) => [x.type, x.value]));
    bjTimeEl.firstChild.nodeValue = `${p.hour}:${p.minute}`;
    bjTimeEl.lastElementChild.textContent = `:${p.second}`;
    bjTimeEl.dateTime = now.toISOString();
    bjDateEl.textContent = `${p.month}月${p.day}日 ${p.weekday}`;
    setTimeout(tickBeijingClock, 1000 - (now.getTime() % 1000) + 5);
  };
  tickBeijingClock();
}

const quickListEl = document.getElementById('location-list');
const countryTabsEl = document.getElementById('country-tabs');
const dirEl = document.getElementById('atlas-directory');
const dirBarEl = document.getElementById('dir-bar');
const dirExpandBtn = document.getElementById('dir-expand-btn');
const dirDrawerEl = document.getElementById('dir-drawer');
const dirGroupsEl = document.getElementById('dir-groups');
const markerLayerEl = document.getElementById('world-markers');
const worldViewEl = document.getElementById('world-view');
const enterEl = document.getElementById('enter-scene');
const spotNameEl = document.getElementById('spot-name');
const spotRegionEl = document.getElementById('spot-region');
const spotCoordsEl = document.getElementById('spot-coords');
const spotDescEl = document.getElementById('spot-desc');
const btnMood = document.getElementById('toggle-mood');
const btnReset = document.getElementById('reset-globe');
const btnFullscreen = document.getElementById('toggle-fullscreen');
const themeMeta = document.querySelector('meta[name="theme-color"]');

const controls = [];
let active = null;
let globe = null;
let isNightMood = false;
let activeCountry = '全部';
let dirExpanded = false;

// Restore saved exhibition mood (default Daylight Porcelain Studio)
try {
  isNightMood = localStorage.getItem('miniature-atlas-mood') === 'night';
} catch {
  isNightMood = false;
}

function applyMood(night) {
  isNightMood = night;
  document.body.classList.toggle('mood-night', night);
  if (btnMood) btnMood.setAttribute('aria-pressed', String(night));
  if (themeMeta) themeMeta.setAttribute('content', night ? '#0a1724' : '#dce9f0');
  globe?.setNightMode(night);
  try {
    localStorage.setItem('miniature-atlas-mood', night ? 'night' : 'day');
  } catch {
    // Ignore storage unavailability
  }
}
applyMood(isNightMood);

// Build Pure Coordinate Pins (ZERO leader lines, ZERO always-on name clutter on globe!)
for (const location of locations) {
  const markerEl = document.createElement('div');
  markerEl.className = 'world-marker';
  markerEl.style.setProperty('--pin', location.color);

  const pinBtn = document.createElement('button');
  pinBtn.type = 'button';
  pinBtn.className = 'coord-pin';
  pinBtn.dataset.marker = location.slug;
  pinBtn.title = location.name;
  pinBtn.setAttribute('aria-label', location.name);
  pinBtn.setAttribute('aria-pressed', 'false');
  pinBtn.tabIndex = -1;
  pinBtn.innerHTML = location.iconSvg || '';
  markerEl.append(pinBtn);
  markerLayerEl.append(markerEl);

  const entry = { ...location, element: markerEl, button: pinBtn };
  controls.push(entry);

  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeClusterPopover();
    setDirectoryExpanded(false);
    select(location);
  });
}

// Scalable Country Filter Tabs + Province/City Grouped Directory Rendering
const countryNames = ['全部', ...Array.from(new Set(locations.map((l) => l.country)))];

function getFilteredLocations() {
  return activeCountry === '全部'
    ? locations
    : locations.filter((l) => l.country === activeCountry);
}

function renderCountryTabs() {
  countryTabsEl.innerHTML = '';
  for (const name of countryNames) {
    const count = name === '全部' ? locations.length : locations.filter((l) => l.country === name).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'country-tab';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(name === activeCountry));
    btn.innerHTML = `<span>${name}</span><span class="country-count">${count}</span>`;
    btn.addEventListener('click', () => {
      activeCountry = name;
      renderCountryTabs();
      renderDirectoryItems();
    });
    countryTabsEl.append(btn);
  }
}

function renderDirectoryItems() {
  const filtered = getFilteredLocations();

  // 1. Compact quick horizontal strip
  quickListEl.innerHTML = '';
  for (const loc of filtered) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quick-btn';
    btn.dataset.location = loc.slug;
    btn.setAttribute('aria-pressed', String(active?.slug === loc.slug));
    btn.innerHTML = `
      <img class="quick-thumb" src="/previews/${loc.slug}.webp" width="28" height="28" alt="" decoding="async" />
      <span>${loc.shortName || loc.name}</span>
    `;
    btn.addEventListener('click', () => {
      closeClusterPopover();
      select(loc);
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    li.append(btn);
    quickListEl.append(li);
  }

  // 2. Scrollable Country -> Province/City Grouped Cards
  dirGroupsEl.innerHTML = '';
  const groups = groupLocationsByRegion(filtered);
  for (const group of groups) {
    const section = document.createElement('section');
    section.className = 'region-group';
    section.innerHTML = `
      <div class="region-group-head">
        <span class="region-group-title">${group.label}</span>
        <span class="region-group-count">${group.items.length}</span>
      </div>
    `;
    const grid = document.createElement('div');
    grid.className = 'region-grid';
    for (const loc of group.items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'dir-card';
      card.dataset.location = loc.slug;
      card.setAttribute('aria-pressed', String(active?.slug === loc.slug));
      card.innerHTML = `
        <img class="dir-card-thumb" src="/previews/${loc.slug}.webp" width="44" height="36" alt="" decoding="async" />
        <span class="dir-card-copy">
          <span class="dir-card-name">${loc.name}</span>
          <span class="dir-card-tag">${loc.tagline || loc.city}</span>
        </span>
      `;
      card.addEventListener('click', () => {
        closeClusterPopover();
        select(loc);
        setDirectoryExpanded(false);
      });
      grid.append(card);
    }
    section.append(grid);
    dirGroupsEl.append(section);
  }
}

function syncDirectorySelection() {
  for (const el of dirEl.querySelectorAll('[data-location]')) {
    el.setAttribute('aria-pressed', String(el.dataset.location === active?.slug));
  }
}

function setDirectoryExpanded(expanded) {
  dirExpanded = expanded;
  dirEl.dataset.expanded = String(expanded);
  dirExpandBtn.setAttribute('aria-expanded', String(expanded));
  dirDrawerEl.setAttribute('aria-hidden', String(!expanded));
  const labelEl = dirExpandBtn.querySelector('.dir-expand-label');
  if (labelEl) labelEl.textContent = expanded ? '收起目录' : '展开目录';
}

dirExpandBtn.addEventListener('click', () => setDirectoryExpanded(!dirExpanded));

// Mobile swipe-up to expand / swipe-down to collapse the directory bar
let barTouchY = 0;
dirBarEl.addEventListener('touchstart', (e) => { barTouchY = e.touches[0].clientY; }, { passive: true });
dirBarEl.addEventListener('touchend', (e) => {
  const dy = e.changedTouches[0].clientY - barTouchY;
  if (dy < -24 && !dirExpanded) setDirectoryExpanded(true);
  else if (dy > 24 && dirExpanded) setDirectoryExpanded(false);
}, { passive: true });

renderCountryTabs();
renderDirectoryItems();

// Expandable Multi-Site Coordinate Cluster UI (single clean orb with count -> click to expand!)
const clusterPool = [];
const clusterPopoverEl = document.createElement('div');
clusterPopoverEl.className = 'cluster-popover';
clusterPopoverEl.setAttribute('role', 'menu');
clusterPopoverEl.setAttribute('aria-label', '选择聚集地点');
markerLayerEl.append(clusterPopoverEl);

let openClusterKey = null;
let latestClusters = [];

function closeClusterPopover() {
  openClusterKey = null;
  clusterPopoverEl.classList.remove('open');
  for (const orb of clusterPool) orb.setAttribute('aria-expanded', 'false');
}

function openClusterPopover(cluster, width, height) {
  openClusterKey = cluster.key;
  clusterPopoverEl.innerHTML = '';
  for (const item of cluster.items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cluster-item';
    btn.setAttribute('aria-pressed', String(active?.slug === item.slug));
    btn.innerHTML = `<span class="cluster-item-icon" style="color:var(--marker-red)">${item.iconSvg || ''}</span><span>${item.name}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeClusterPopover();
      select(item);
    });
    clusterPopoverEl.append(btn);
  }
  positionClusterPopover(cluster.x, cluster.y, width, height);
  clusterPopoverEl.classList.add('open');
}

function positionClusterPopover(cx, cy, width, height) {
  const pw = clusterPopoverEl.offsetWidth || 152;
  const ph = clusterPopoverEl.offsetHeight || 118;
  let left = cx + 22;
  if (left + pw > width - 16) left = cx - pw - 22;
  left = Math.max(14, Math.min(width - pw - 14, left));

  let top = cy - ph * 0.5;
  top = Math.max(66, Math.min(height - ph - 190, top));
  clusterPopoverEl.style.left = `${left.toFixed(1)}px`;
  clusterPopoverEl.style.top = `${top.toFixed(1)}px`;
}

const clusterUI = {
  render(multiClusters, width, height) {
    latestClusters = multiClusters;
    while (clusterPool.length < multiClusters.length) {
      const orb = document.createElement('button');
      orb.type = 'button';
      orb.className = 'cluster-orb';
      orb.setAttribute('aria-expanded', 'false');
      orb.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = orb.dataset.clusterKey;
        const found = latestClusters.find((c) => c.key === key);
        if (!found) return;
        if (openClusterKey === key) {
          closeClusterPopover();
        } else {
          openClusterPopover(found, markerLayerEl.clientWidth, markerLayerEl.clientHeight);
          orb.setAttribute('aria-expanded', 'true');
        }
      });
      markerLayerEl.append(orb);
      clusterPool.push(orb);
    }

    let openStillVisible = null;
    for (let i = 0; i < clusterPool.length; i++) {
      const orb = clusterPool[i];
      const c = multiClusters[i];
      if (!c) {
        orb.classList.remove('visible', 'has-selected');
        orb.tabIndex = -1;
        continue;
      }
      orb.dataset.clusterKey = c.key;
      orb.textContent = String(c.items.length);
      orb.setAttribute('aria-label', `${c.items.length} 处景点，点击展开`);
      orb.classList.add('visible');
      orb.classList.toggle('has-selected', c.hasSelected);
      orb.setAttribute('aria-expanded', String(openClusterKey === c.key));
      orb.tabIndex = 0;
      orb.style.transform = `translate3d(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px,0) translate(-50%,-50%)`;
      if (openClusterKey === c.key) openStillVisible = c;
    }

    if (openClusterKey) {
      if (openStillVisible) {
        positionClusterPopover(openStillVisible.x, openStillVisible.y, width, height);
      } else {
        closeClusterPopover();
      }
    }
  },
  tryOpenForSlug(slug) {
    const found = latestClusters.find((c) => c.items.some((it) => it.slug === slug));
    if (!found) return false;
    openClusterPopover(found, markerLayerEl.clientWidth, markerLayerEl.clientHeight);
    return true;
  },
  close: closeClusterPopover,
};

document.addEventListener('click', (e) => {
  if (!clusterPopoverEl.contains(e.target) && !e.target.closest?.('.cluster-orb')) {
    closeClusterPopover();
  }
  if (dirExpanded && !dirEl.contains(e.target)) {
    setDirectoryExpanded(false);
  }
});

function select(location, instant = false) {
  active = location;
  for (const item of controls) {
    const selected = item.slug === location.slug;
    item.button.setAttribute('aria-pressed', String(selected));
    item.element.classList.toggle('selected', selected);
  }
  syncDirectorySelection();

  spotNameEl.textContent = location.name;
  spotRegionEl.textContent = `${location.country} · ${location.province}`;
  spotCoordsEl.textContent = formatCoordinates(location);
  spotDescEl.textContent = location.desc || location.tagline || '';
  enterEl.href = `/${location.slug}/`;

  const url = new URL(window.location.href);
  if (url.searchParams.get('scene') !== location.slug) {
    url.searchParams.set('scene', location.slug);
    history.replaceState(history.state, '', url);
  }
  globe?.focus(location, instant);
}

enterEl.addEventListener('click', (event) => {
  if (!active) return;
  closeClusterPopover();
  setDirectoryExpanded(false);
  travel(event, enterEl.href, {
    direction: 'dive',
    label: active.name,
    sublabel: active.title || active.province,
    night: isNightMood,
    beforeLeave: () => {
      document.body.classList.add('shuttle-departing');
      worldViewEl.classList.add('world-departing');
      globe?.departZoom(active);
    },
  });
});

btnMood?.addEventListener('click', () => applyMood(!isNightMood));
btnReset?.addEventListener('click', () => globe?.reset());

// Browser Fullscreen toggle (Android Chrome / Desktop true fullscreen, clean fallback on iOS Safari)
const rootEl = document.documentElement;
const isFs = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
btnFullscreen?.addEventListener('click', async () => {
  try {
    if (!isFs()) {
      if (rootEl.requestFullscreen) await rootEl.requestFullscreen({ navigationUI: 'hide' });
      else if (rootEl.webkitRequestFullscreen) await rootEl.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    }
  } catch {
    // iOS Safari gracefully skips browser fullscreen
  }
});
const syncFs = () => {
  const activeFs = isFs();
  document.body.classList.toggle('browser-fullscreen', activeFs);
  btnFullscreen?.setAttribute('aria-pressed', String(activeFs));
};
document.addEventListener('fullscreenchange', syncFs);
document.addEventListener('webkitfullscreenchange', syncFs);

for (const evt of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
}

window.addEventListener('pageshow', () => {
  document.body.classList.remove('shuttle-departing');
  worldViewEl.classList.remove('world-departing');
});

// Restore returning scene (?scene=<slug>) or default cleanly to West Lake
const slugParam = new URLSearchParams(location.search).get('scene');
const initialLoc = locations.find((item) => item.slug === slugParam) || locations[0];
select(initialLoc, true);

// Mount the 3D Sculpted Miniature Globe cleanly after first paint
requestAnimationFrame(() =>
  setTimeout(() => {
    try {
      globe = createGlobe(document.getElementById('globe-canvas'), controls, {
        onSelect: (loc) => select(loc),
        onDragStart: () => {
          closeClusterPopover();
          if (dirExpanded) setDirectoryExpanded(false);
        },
        clusterUI,
        initialNight: isNightMood,
      });
      if (active) globe.focus(active, true);
    } finally {
      requestAnimationFrame(revealJourney);
    }
  })
);
