import './journey.css';

const storageKey = 'miniature-atlas-arrival';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let veil;
let labelEl;
let sublabelEl;
let arrivalTimer;
let navigationPending = false;

export function mountJourney() {
  veil = document.createElement('div');
  veil.className = 'journey-veil';
  veil.setAttribute('aria-hidden', 'true');
  veil.innerHTML = `
    <div class="jv-wash"></div>
    <div class="jv-streaks"></div>
    <div class="jv-clouds-far"></div>
    <div class="jv-clouds-near"></div>
    <div class="jv-caption">
      <span class="jv-sublabel"></span>
      <span class="jv-label"></span>
    </div>
  `;
  labelEl = veil.querySelector('.jv-label');
  sublabelEl = veil.querySelector('.jv-sublabel');
  document.body.append(veil);

  try {
    const arrival = JSON.parse(sessionStorage.getItem(storageKey));
    sessionStorage.removeItem(storageKey);
    if (!reduceMotion.matches && arrival?.path === location.pathname && Date.now() - arrival.time < 15000) {
      veil.dataset.dir = arrival.dir || 'dive';
      veil.dataset.night = String(Boolean(arrival.night));
      if (arrival.label) labelEl.textContent = arrival.label;
      if (arrival.sublabel) sublabelEl.textContent = arrival.sublabel;
      veil.dataset.phase = 'arrival';
      arrivalTimer = setTimeout(revealJourney, 8000);
    }
  } catch {
    // Links still work when sessionStorage is unavailable.
  }
}

export function revealJourney() {
  clearTimeout(arrivalTimer);
  if (veil?.dataset.phase !== 'arrival') return;
  document.body.classList.add('journey-landing');
  veil.dataset.phase = 'reveal';
  setTimeout(() => {
    document.body.classList.remove('journey-landing');
    if (veil?.dataset.phase === 'reveal') {
      delete veil.dataset.phase;
      delete veil.dataset.dir;
      delete veil.dataset.night;
    }
  }, 780);
}

export function travel(event, url, { beforeLeave, direction, label = '', sublabel = '', night = false } = {}) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  event.preventDefault();
  if (navigationPending) return;
  if (reduceMotion.matches || !veil) {
    location.assign(url);
    return;
  }

  navigationPending = true;
  const targetUrl = new URL(url, location.href);
  const dir = direction || (targetUrl.pathname === '/' ? 'ascend' : 'dive');

  veil.dataset.dir = dir;
  veil.dataset.night = String(Boolean(night));
  labelEl.textContent = label;
  sublabelEl.textContent = sublabel;

  beforeLeave?.();

  // Start the parallax cloud-shuttle smoothly while the 3D globe dives forward!
  const leadMs = dir === 'dive' && beforeLeave ? 140 : 0;
  const shuttleMs = dir === 'dive' ? 540 : 420;

  setTimeout(() => {
    veil.dataset.phase = 'depart';
    setTimeout(() => {
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            path: targetUrl.pathname,
            dir,
            label,
            sublabel,
            night: Boolean(night),
            time: Date.now(),
          })
        );
      } catch {
        // Storage availability never prevents navigation.
      }
      location.assign(url);
    }, shuttleMs);
  }, leadMs);
}

window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  navigationPending = false;
  document.body.classList.remove('journey-landing');
  if (veil) {
    delete veil.dataset.phase;
    delete veil.dataset.dir;
    delete veil.dataset.night;
  }
});
