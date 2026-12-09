import './atlas.css';
import { createGlobe } from './globe.js';
import { locations, formatCoordinates } from './locations.js';
import { mountJourney, revealJourney, travel } from '../../shared/journey.js';

mountJourney();
const list = document.getElementById('location-list');
const markerLayer = document.getElementById('world-markers');
const view = document.getElementById('world-view');
const enter = document.getElementById('enter-scene');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
document.getElementById('location-count').textContent = locations.length;
const controls = [];
let active;
let globe;

for (const location of locations) {
  const item = document.createElement('li');
  const listButton = document.createElement('button');
  listButton.type = 'button';
  listButton.className = 'location-option';
  listButton.dataset.location = location.slug;
  listButton.setAttribute('aria-pressed', 'false');
  listButton.innerHTML = `
    <img src="/previews/${location.slug}.webp" width="74" height="52" alt="" decoding="async" />
    <span class="location-info"><strong>${location.name}</strong><span>${location.city}</span></span>
    <span class="option-arrow">${arrow}</span>`;
  item.append(listButton);
  list.append(item);

  const element = document.createElement('div');
  element.className = 'world-marker';
  element.style.setProperty('--pin', location.color);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'marker-label';
  button.dataset.marker = location.slug;
  button.textContent = location.name;
  button.setAttribute('aria-pressed', 'false');
  button.tabIndex = -1;
  element.innerHTML = '<i class="marker-line"></i><i class="marker-dot"></i>';
  element.append(button);
  markerLayer.append(element);

  controls.push({ ...location, element, button, listButton });
  button.addEventListener('click', () => select(location));
  listButton.addEventListener('click', () => {
    select(location);
    if (enter.getBoundingClientRect().top < 0 || enter.getBoundingClientRect().bottom > innerHeight) {
      enter.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
    }
  });
}

function select(location, instant = false) {
  active = location;
  for (const item of controls) {
    const selected = item.slug === location.slug;
    item.listButton.setAttribute('aria-pressed', String(selected));
    item.button.setAttribute('aria-pressed', String(selected));
    item.element.classList.toggle('selected', selected);
  }
  enter.hidden = false;
  enter.href = `/${location.slug}/`;
  enter.innerHTML = `<span class="enter-details">
    <strong>进入${location.name}</strong><span>${formatCoordinates(location)}</span>
  </span>${arrow}`;
  const url = new URL(window.location.href);
  if (url.searchParams.get('scene') !== location.slug) {
    url.searchParams.set('scene', location.slug);
    history.replaceState(history.state, '', url);
  }
  globe?.focus(location, instant);
}

enter.addEventListener('click', (event) => {
  if (!active) return;
  const marker = controls.find(item => item.slug === active.slug);
  travel(event, enter.href, {
    source: marker.element.classList.contains('visible') ? marker.button : enter,
    beforeLeave: () => {
      globe?.focus(active);
      view.classList.add('world-departing');
    },
  });
});

window.addEventListener('pageshow', () => view.classList.remove('world-departing'));
document.getElementById('reset-globe').addEventListener('click', () => globe?.reset());

const slug = new URLSearchParams(location.search).get('scene');
const initial = locations.find(item => item.slug === slug);
if (initial) select(initial, true);

// Let the place list paint before generating the Earth textures.
requestAnimationFrame(() => setTimeout(() => {
  try {
    globe = createGlobe(document.getElementById('globe-canvas'), controls);
    if (active) globe.focus(active, true);
  } finally {
    requestAnimationFrame(revealJourney);
  }
}));
