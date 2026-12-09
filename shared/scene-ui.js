import { mountJourney, travel } from './journey.js';
import { scenes } from './scenes.js';
import './scene-ui.css';

const icons = {
  back: '<path d="m14 6-6 6 6 6"/>',
  options: '<path d="M4 7h9m4 0h3M4 12h3m4 0h9M4 17h11m4 0h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  enter: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  exit: '<path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>',
  play: '<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 6v12m6-12v12" stroke-width="3"/>',
};

const icon = (name) => `<svg class="ui-icon icon-${name}" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

const seasons = [['spring', '春', '#e68ca4'], ['summer', '夏', '#70ba83'], ['autumn', '秋', '#f5a950'], ['winter', '冬', '#88c5ff']];
const styles = [['pastel', '柔彩'], ['maquette', '白模'], ['painterly', '手绘'], ['postcard', '明信片']];
const button = (label, attrs, classes = '') =>
  `<button type="button" class="chip ${classes}" ${attrs}>${label}</button>`;
const section = (label, body) =>
  `<fieldset class="settings-group"><legend>${label}</legend>${body}</fieldset>`;
const segment = (label, body) =>
  `<div class="segment glass" role="group" aria-label="${label}">${body}</div>`;

// Two cubic segments per quadrant. The ends meet the straight sides with zero curvature.
function capsulePath(width, height) {
  const r = height / 2 - 0.5;
  const left = r + 0.5;
  const right = width - left;
  const middle = height / 2;
  const path = [`M ${left} .5 H ${right}`];
  const curve = (center, sx, sy, points) =>
    path.push('C ' + points.map(([x, y]) => `${center + sx * r * x} ${middle + sy * r * y}`).join(' '));
  const fromFlat = [[.40, 1], [.68, 1], [.86, .68]];
  const toTip = [[.95, .52], [1, .28], [1, 0]];
  const fromTip = [[1, .28], [.95, .52], [.86, .68]];
  const toFlat = [[.68, 1], [.40, 1], [0, 1]];
  curve(right, 1, -1, fromFlat);
  curve(right, 1, -1, toTip);
  curve(right, 1, 1, fromTip);
  curve(right, 1, 1, toFlat);
  path.push(`H ${left}`);
  curve(left, -1, 1, fromFlat);
  curve(left, -1, 1, toTip);
  curve(left, -1, -1, fromTip);
  curve(left, -1, -1, toFlat);
  return path.join(' ') + ' Z';
}

function shapeGlass(root) {
  const paths = new Map();
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const { width, height } = target.getBoundingClientRect();
      if (width < height + 2 || height < 2) continue;
      const d = capsulePath(width, height);
      target.style.setProperty('--glass-path', `path('${d}')`);
      paths.get(target)?.setAttribute('d', d);
    }
  });
  for (const chip of root.querySelectorAll('.segment .chip')) {
    observer.observe(chip);
  }
  for (const surface of root.querySelectorAll('.glass:not(.circle)')) {
    const rim = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    rim.classList.add('glass-rim');
    rim.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(rim.namespaceURI, 'path');
    rim.append(path);
    surface.prepend(rim);
    paths.set(surface, path);
    observer.observe(surface);
  }
}

export function mountSceneUI() {
  const slug = document.body.dataset.scene;
  const scene = scenes[slug];
  mountJourney();
  const root = document.createElement('main');
  root.className = 'scene-ui';
  root.innerHTML = `
    <div id="canvas-wrap"></div>
    <div id="landmark-layer" class="landmark-layer" aria-hidden="true"></div>
    <div class="scene-layout">
      <header class="scene-header">
        <a href="/?scene=${slug}" class="glass circle gallery-link" aria-label="返回微缩景观主页" title="返回主页">${icon('back')}</a>
        <div class="scene-heading">
          <h1>${scene.name}</h1>
          <p id="hero-title">${scene.title}</p>
        </div>
        <div class="header-actions">
          <button id="btn-menu" class="glass circle" type="button" aria-label="场景选项" title="场景选项"
            aria-expanded="false" aria-controls="settings-dropdown">${icon('options')}</button>
          <button id="btn-immersive" class="glass circle" type="button" aria-label="沉浸模式" title="沉浸模式 (H)"
            aria-pressed="false">${icon('enter')}${icon('exit')}</button>
        </div>
      </header>
      <div class="scene-middle">
        <aside id="settings-dropdown" class="settings" aria-label="场景选项" hidden>
          ${section('快捷视角', `<div class="camera-list">${Object.entries(scene.cameras).map(([key, label]) =>
            button(label, `data-cam="${key}" aria-pressed="${key === 'overview'}"`, 'glass')).join('')}</div>`)}
          <div class="scene-effects">
            ${section('艺术风格', segment('艺术风格', styles.map(([key, label]) =>
              button(label, `data-style="${key}" aria-pressed="${key === 'painterly'}"`)).join('')))}
            ${section('快捷时段', segment('快捷时段', scene.times.map(([hour, label]) =>
              button(label, `data-hour="${hour}" aria-pressed="${hour === 10}"`, 'time-chip')).join('')))}
            ${section('画面效果', segment('画面效果',
              button('移轴景深', 'id="btn-tiltshift" aria-pressed="true"') +
              button('地标标签', 'id="btn-labels" aria-pressed="true"')))}
          </div>
        </aside>
      </div>
      <footer class="scene-footer">
        <div class="scene-dock">
          ${segment('四季', seasons.map(([key, label, color]) =>
            button(`<span class="swatch" style="--swatch:${color}"></span>${label}`,
              `data-season="${key}" aria-pressed="${key === 'spring'}"`)).join(''))}
          <div class="time-control glass" role="group" aria-label="昼夜时间">
            <button id="btn-play-time" class="circle play-time" type="button" aria-label="自动播放昼夜" aria-pressed="false">${icon('play')}${icon('pause')}</button>
            <output id="slider-time-readout" for="time-slider">10:00</output>
            <input id="time-slider" type="range" min="0" max="23.95" step="0.05" value="10" aria-label="场景时间" aria-valuetext="10:00" />
          </div>
        </div>
        <p class="scene-hint">
          <span class="mouse-hint">拖动旋转 · 滚轮缩放 · 右键拖动平移</span>
          <span class="touch-hint">单指旋转 · 双指缩放或平移</span>
        </p>
      </footer>
    </div>`;
  document.body.append(root);
  shapeGlass(root);
  const backLink = root.querySelector('.gallery-link');
  backLink.addEventListener('click', (event) => travel(event, backLink.href));
  return scene;
}

export function bindSceneUI(scene, {
  atmosphere, styleMeta, formatClock, setCameraMode, applyAtmosphereState, landmarkLabels, tiltPasses,
}) {
  const find = (id) => document.getElementById(id);
  const menu = find('settings-dropdown');
  const menuButton = find('btn-menu');
  const immersiveButton = find('btn-immersive');
  const playButton = find('btn-play-time');
  const slider = find('time-slider');
  const clock = find('slider-time-readout');
  const tiltButton = find('btn-tiltshift');
  const labelButton = find('btn-labels');
  const timeChips = [...menu.querySelectorAll('[data-hour]')];
  let autoCycleTime = false;
  let immersive = false;
  const isPressed = (el) => el.getAttribute('aria-pressed') === 'true';
  const press = (el, active) => {
    if (isPressed(el) !== active) el.setAttribute('aria-pressed', String(active));
  };

  function openMenu(open) {
    menu.hidden = !open;
    menuButton.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('settings-open', open);
  }

  function setImmersiveMode(enabled) {
    immersive = enabled;
    document.body.classList.toggle('immersive-mode', enabled);
    press(immersiveButton, enabled);
    immersiveButton.setAttribute('aria-label', enabled ? '退出沉浸模式' : '沉浸模式');
    immersiveButton.title = enabled ? '退出沉浸模式 (H / Esc)' : '沉浸模式 (H)';
    if (enabled) openMenu(false);
  }

  function togglePlayback(playing) {
    autoCycleTime = playing;
    press(playButton, playing);
    playButton.setAttribute('aria-label', playing ? '暂停昼夜播放' : '自动播放昼夜');
  }

  function syncTimeDisplay() {
    const hour = atmosphere.state.hour;
    const time = formatClock(hour);
    if (clock.value !== time) {
      clock.value = time;
      slider.setAttribute('aria-valuetext', time);
    }
    const sliderValue = hour.toFixed(2);
    if (slider.value !== sliderValue) slider.value = sliderValue;
    document.body.classList.toggle('theme-dusk', atmosphere.state.isDarkUI);
    const morningEnd = scene.times[0][0] === 6.8 ? 9.2 : 9.5;
    const active = hour < 5.2 || hour >= 19.6 ? 3 : hour < morningEnd ? 0 : hour < 16.5 ? 1 : 2;
    timeChips.forEach((chip, index) => press(chip, index === active));
  }

  const selectStyle = (style) => {
    if (!atmosphere.setStyle(style)) return;
    find('hero-title').textContent = styleMeta[style].enTitle;
    document.querySelectorAll('[data-style]').forEach((el) => press(el, el.dataset.style === style));
  };
  const selectSeason = (season) => {
    if (!atmosphere.setSeason(season)) return;
    document.querySelectorAll('[data-season]').forEach((el) => press(el, el.dataset.season === season));
    syncTimeDisplay();
  };

  menuButton.addEventListener('click', () => openMenu(menu.hidden));
  immersiveButton.addEventListener('click', () => setImmersiveMode(!immersive));
  document.addEventListener('click', ({ target }) => {
    if (!menu.hidden && !menu.contains(target) && !menuButton.contains(target)) openMenu(false);
  });
  document.querySelectorAll('[data-style]').forEach((el) =>
    el.addEventListener('click', () => selectStyle(el.dataset.style)));
  document.querySelectorAll('[data-season]').forEach((el) =>
    el.addEventListener('click', () => selectSeason(el.dataset.season)));
  menu.querySelectorAll('[data-cam]').forEach((el) => el.addEventListener('click', () => {
    setCameraMode(el.dataset.cam);
    openMenu(false);
    menuButton.focus({ preventScroll: true });
  }));
  timeChips.forEach((el) => el.addEventListener('click', () => {
    togglePlayback(false);
    atmosphere.setHour(Number(el.dataset.hour), false);
    syncTimeDisplay();
  }));
  slider.addEventListener('input', () => {
    togglePlayback(false);
    atmosphere.setHour(Number(slider.value), true);
    applyAtmosphereState(atmosphere.state);
    syncTimeDisplay();
  });
  playButton.addEventListener('click', () => togglePlayback(!autoCycleTime));
  tiltButton.addEventListener('click', () => {
    const enabled = !isPressed(tiltButton);
    press(tiltButton, enabled);
    tiltPasses.forEach((pass) => { pass.uniforms.uEnabled.value = Number(enabled); });
  });
  labelButton.addEventListener('click', () => {
    const enabled = !isPressed(labelButton);
    press(labelButton, enabled);
    landmarkLabels.setVisible(enabled);
  });

  const shortcuts = {
    1: () => selectSeason('spring'), 2: () => selectSeason('summer'),
    3: () => selectSeason('autumn'), 4: () => selectSeason('winter'),
    a: () => selectStyle('pastel'), b: () => selectStyle('maquette'),
    c: () => selectStyle('painterly'), d: () => selectStyle('postcard'),
    t: () => tiltButton.click(), l: () => labelButton.click(),
    h: () => setImmersiveMode(!immersive),
    escape: () => {
      if (immersive) setImmersiveMode(false);
      else if (!menu.hidden) {
        openMenu(false);
        menuButton.focus();
      }
    },
  };
  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    shortcuts[event.key.toLowerCase()]?.();
  });

  syncTimeDisplay();
  return { get autoCycleTime() { return autoCycleTime; }, selectStyle, selectSeason, syncTimeDisplay, setImmersiveMode };
}
