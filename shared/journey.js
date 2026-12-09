import './journey.css';

const storageKey = 'miniature-atlas-arrival';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let veil;
let arrivalTimer;
let navigationPending = false;

export function mountJourney() {
  veil = document.createElement('div');
  veil.className = 'journey-veil';
  veil.setAttribute('aria-hidden', 'true');
  document.body.append(veil);
  try {
    const arrival = JSON.parse(sessionStorage.getItem(storageKey));
    sessionStorage.removeItem(storageKey);
    if (!reduceMotion.matches && arrival?.path === location.pathname && Date.now() - arrival.time < 15000) {
      veil.dataset.phase = 'arrival';
      arrivalTimer = setTimeout(revealJourney, 8000);
    }
  } catch {
    // The links still work when session storage is unavailable.
  }
}

export function revealJourney() {
  clearTimeout(arrivalTimer);
  if (veil?.dataset.phase !== 'arrival') return;
  veil.dataset.phase = 'reveal';
  setTimeout(() => { if (veil.dataset.phase === 'reveal') delete veil.dataset.phase; }, 540);
}

export function travel(event, url, { source = event.currentTarget, beforeLeave } = {}) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  event.preventDefault();
  if (navigationPending) return;
  if (reduceMotion.matches || !veil) {
    location.assign(url);
    return;
  }

  navigationPending = true;
  beforeLeave?.();
  const { left, top, width, height } = source.getBoundingClientRect();
  veil.style.setProperty('--journey-x', `${Math.max(0, Math.min(innerWidth, left + width / 2))}px`);
  veil.style.setProperty('--journey-y', `${Math.max(0, Math.min(innerHeight, top + height / 2))}px`);
  setTimeout(() => {
    veil.dataset.phase = 'depart';
    setTimeout(() => {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify({ path: new URL(url, location.href).pathname, time: Date.now() }));
      } catch {
        // Storage availability never prevents navigation.
      }
      location.assign(url);
    }, 340);
  }, beforeLeave ? 230 : 0);
}

window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  navigationPending = false;
  if (veil) delete veil.dataset.phase;
});
