import topology from './countries-110m.json';

const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)');
const MAP_W = 4096;
const MAP_H = 2048;

function decodeArcs(topo) {
  const { scale, translate } = topo.transform;
  return topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });
}

function ringPoints(arcs, indexes, width, height) {
  const points = [];
  let previousX;
  for (const index of indexes) {
    const arc = index < 0 ? arcs[~index].slice().reverse() : arcs[index];
    const start = points.length ? 1 : 0;
    for (let i = start; i < arc.length; i++) {
      const lon = arc[i][0];
      const lat = arc[i][1];
      const rawX = ((lon + 180) / 360) * width;
      const y = ((90 - lat) / 180) * height;
      const x = previousX === undefined ? rawX : rawX + Math.round((previousX - rawX) / width) * width;
      points.push([x, y]);
      previousX = x;
    }
  }
  return points;
}

function addRing(path, fillPath, points, width, height) {
  if (points.length < 3) return;
  const [firstX, firstY] = points[0];
  const [lastX] = points.at(-1);
  const crossesPole = Math.abs(lastX - firstX) >= width * 0.9;
  const pole = firstY > height / 2 ? height : 0;
  const outline = new Path2D();
  outline.moveTo(firstX, firstY);
  for (const [x, y] of points.slice(1)) outline.lineTo(x, y);
  if (!crossesPole) outline.closePath();

  const interior = new Path2D(outline);
  if (crossesPole) {
    interior.lineTo(lastX, pole);
    interior.lineTo(firstX, pole);
    interior.closePath();
  }

  for (const offset of [-width, 0, width]) {
    const shift = new DOMMatrix().translate(offset, 0);
    path.addPath(outline, shift);
    fillPath.addPath(interior, shift);
  }
}

function collectGeometry(geometry, arcs, width, height, stroke, fill) {
  const polygons = geometry.type === 'MultiPolygon' ? geometry.arcs : [geometry.arcs];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      addRing(stroke, fill, ringPoints(arcs, ring, width, height), width, height);
    }
  }
}

function buildAtlasPaths(width, height) {
  const arcs = decodeArcs(topology);
  const landFill = new Path2D();
  const landStroke = new Path2D();
  const countryStroke = new Path2D();
  const countryFill = new Path2D();

  for (const geometry of topology.objects.land.geometries) {
    collectGeometry(geometry, arcs, width, height, landStroke, landFill);
  }
  const countries = topology.objects.countries;
  const list = countries.type === 'GeometryCollection' ? countries.geometries : [countries];
  for (const geometry of list) {
    collectGeometry(geometry, arcs, width, height, countryStroke, countryFill);
  }
  return { landFill, landStroke, countryStroke };
}

function paintAtlasTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_W;
  canvas.height = MAP_H;
  const ctx = canvas.getContext('2d');
  const { landFill, landStroke, countryStroke } = buildAtlasPaths(MAP_W, MAP_H);

  ctx.fillStyle = '#ddd8cb';
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  ctx.save();
  ctx.strokeStyle = 'rgba(90, 96, 78, 0.07)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 14]);
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * MAP_W;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, MAP_H);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * MAP_H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(MAP_W, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#f3eee3';
  ctx.fill(landFill, 'evenodd');

  ctx.save();
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 1400; i++) {
    const x = ((i * 97) % MAP_W);
    const y = ((i * 53) % MAP_H);
    ctx.fillStyle = i % 2 ? '#8b8a78' : '#fbf8f1';
    ctx.fillRect(x, y, 1.2, 1.2);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(74, 78, 66, 0.12)';
  ctx.lineWidth = 0.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(countryStroke);

  ctx.strokeStyle = 'rgba(74, 78, 66, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke(landStroke);

  return canvas;
}

function wrapLon(lon) {
  let value = lon;
  while (value < -180) value += 360;
  while (value > 180) value -= 360;
  return value;
}

function shortestLonDelta(from, to) {
  let delta = wrapLon(to) - wrapLon(from);
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

export function createFlatMap(canvas, { onViewChange, onDragStart } = {}) {
  const ctx = canvas.getContext('2d');
  const texture = paintAtlasTexture();

  let width = 1;
  let height = 1;
  let dpr = 1;
  let centerLon = 20;
  let centerLat = 18;
  let scale = 3.2;
  let minScale = 1.4;
  let maxScale = 28;
  let motion = null;
  let dragging = false;
  let pointers = new Map();
  let pinchStart = null;
  let lastTap = 0;

  function worldSize() {
    return { worldW: 360 * scale, worldH: 180 * scale };
  }

  function clampView() {
    const { worldH } = worldSize();
    const maxLat = Math.max(8, 90 - (height * 0.42) / scale);
    centerLat = Math.max(-maxLat, Math.min(maxLat, centerLat));
    centerLon = wrapLon(centerLon);
    if (worldH < height) {
      centerLat = 12;
    }
  }

  function project(lat, lon) {
    const { worldW, worldH } = worldSize();
    let dx = shortestLonDelta(centerLon, lon);
    const x = width / 2 + (dx / 360) * worldW;
    const y = height / 2 - ((lat - centerLat) / 180) * worldH;
    return { x, y };
  }

  function unproject(x, y) {
    const { worldW, worldH } = worldSize();
    const lon = wrapLon(centerLon + ((x - width / 2) / worldW) * 360);
    const lat = centerLat - ((y - height / 2) / worldH) * 180;
    return { lat, lon };
  }

  function fitScale() {
    const padX = 24;
    const padY = 36;
    const sx = (width - padX) / 360;
    const sy = (height - padY) / 180;
    minScale = Math.max(1.15, Math.min(sx, sy) * 0.92);
    maxScale = Math.max(minScale * 8, width < 720 ? 22 : 26);
    scale = Math.min(maxScale, Math.max(minScale, scale));
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitScale();
    clampView();
    draw();
    onViewChange?.();
  }

  function drawRoute(from, to) {
    if (!from || !to) return;
    const a = project(from.lat, from.lon);
    const b = project(to.lat, to.lon);
    if (Math.hypot(a.x - b.x, a.y - b.y) < 18) return;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2 - Math.min(90, Math.hypot(a.x - b.x, a.y - b.y) * 0.22);
    ctx.save();
    ctx.strokeStyle = 'rgba(93, 104, 72, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 7]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  let route = null;

  function draw() {
    const { worldW, worldH } = worldSize();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ddd8cb';
    ctx.fillRect(0, 0, width, height);

    const originX = width / 2 - ((centerLon + 180) / 360) * worldW;
    const originY = height / 2 - ((90 - centerLat) / 180) * worldH;
    const start = Math.floor((-originX) / worldW) - 1;
    const end = Math.ceil((width - originX) / worldW) + 1;
    for (let i = start; i <= end; i++) {
      ctx.drawImage(texture, originX + i * worldW, originY, worldW, worldH);
    }

    if (route) drawRoute(route.from, route.to);
  }

  function animateTo(next, duration = 720) {
    if (REDUCED_MOTION.matches || duration <= 0) {
      motion = null;
      centerLon = wrapLon(next.lon);
      centerLat = next.lat;
      scale = next.scale ?? scale;
      clampView();
      draw();
      onViewChange?.();
      return;
    }
    motion = {
      fromLon: centerLon,
      fromLat: centerLat,
      fromScale: scale,
      toLon: wrapLon(next.lon),
      toLat: next.lat,
      toScale: next.scale ?? scale,
      start: performance.now(),
      duration,
    };
  }

  function tick(now) {
    if (motion) {
      const t = Math.min(1, (now - motion.start) / motion.duration);
      const e = easeOutCubic(t);
      centerLon = wrapLon(motion.fromLon + shortestLonDelta(motion.fromLon, motion.toLon) * e);
      centerLat = motion.fromLat + (motion.toLat - motion.fromLat) * e;
      scale = motion.fromScale + (motion.toScale - motion.fromScale) * e;
      clampView();
      draw();
      onViewChange?.();
      if (t >= 1) motion = null;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  function focusLat(location, nextScale) {
    const targetScale = nextScale ?? Math.min(maxScale, Math.max(scale, width < 720 ? 7.4 : 6.2));
    const pinY = height * (width < 720 ? 0.33 : 0.38);
    const lat = location.lat - ((height / 2 - pinY) / ((180 * targetScale) / 180));
    return { lon: location.lon, lat, scale: targetScale };
  }

  function onPointerDown(event) {
    try {
      (event.currentTarget || canvas).setPointerCapture?.(event.pointerId);
    } catch {
      canvas.setPointerCapture?.(event.pointerId);
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      dragging = true;
      motion = null;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        scale,
        mid: unproject((a.x + b.x) / 2 - canvas.getBoundingClientRect().left, (a.y + b.y) / 2 - canvas.getBoundingClientRect().top),
      };
    }
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return;
    const prev = pointers.get(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2 && pinchStart) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const next = Math.min(maxScale, Math.max(minScale, pinchStart.scale * (dist / Math.max(12, pinchStart.dist))));
      scale = next;
      centerLon = pinchStart.mid.lon;
      centerLat = pinchStart.mid.lat;
      clampView();
      draw();
      onViewChange?.();
      onDragStart?.();
      return;
    }
    if (!dragging || pointers.size !== 1) return;
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    if (Math.hypot(dx, dy) < 0.4) return;
    const { worldW, worldH } = worldSize();
    centerLon = wrapLon(centerLon - (dx / worldW) * 360);
    centerLat -= (dy / worldH) * 180;
    clampView();
    draw();
    onViewChange?.();
    onDragStart?.();
  }

  function endPointer(event) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (pointers.size === 0) dragging = false;
  }

  function onWheel(event) {
    event.preventDefault();
    motion = null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const before = unproject(x, y);
    const factor = Math.exp(-event.deltaY * 0.0014);
    scale = Math.min(maxScale, Math.max(minScale, scale * factor));
    const after = unproject(x, y);
    centerLon = wrapLon(centerLon + shortestLonDelta(after.lon, before.lon));
    centerLat += before.lat - after.lat;
    clampView();
    draw();
    onViewChange?.();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  canvas.addEventListener('dblclick', (event) => {
    const now = Date.now();
    if (now - lastTap < 280) return;
    lastTap = now;
    const rect = canvas.getBoundingClientRect();
    const point = unproject(event.clientX - rect.left, event.clientY - rect.top);
    animateTo({ lon: point.lon, lat: point.lat, scale: Math.min(maxScale, scale * 1.55) }, 420);
  });

  new ResizeObserver(resize).observe(canvas);
  resize();

  return {
    project,
    getSize() {
      return { width, height };
    },
    setRoute(from, to) {
      route = from && to ? { from, to } : null;
      draw();
    },
    focus(location, instant = false) {
      const next = focusLat(location, Math.min(maxScale, Math.max(minScale * 2.4, width < 720 ? 7.6 : 6.4)));
      animateTo(next, instant ? 0 : 760);
    },
    reset() {
      animateTo({ lon: 18, lat: 16, scale: minScale * 1.04 }, 720);
    },
    departZoom(location) {
      const next = focusLat(location, Math.min(maxScale, scale * 1.85));
      animateTo(next, 520);
    },
    redraw() {
      draw();
      onViewChange?.();
    },
    pointerDown: onPointerDown,
    pointerMove: onPointerMove,
    pointerUp: endPointer,
    wheel: onWheel,
    getView() {
      return { lon: centerLon, lat: centerLat, scale };
    },
  };
}
