// Fit a useful horizontal span on portrait screens while preserving square world units.
export function resizeScene(container, camera, renderer, composer, halfHeight, tiltPasses) {
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const vertical = halfHeight * Math.max(1, 0.85 / aspect);
    camera.left = -vertical * aspect;
    camera.right = vertical * aspect;
    camera.top = vertical;
    camera.bottom = -vertical;
    camera.updateProjectionMatrix();

    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    for (const pass of tiltPasses) {
      pass.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
    }
  };

  new ResizeObserver(resize).observe(container);
  window.addEventListener('resize', resize);
  resize();
}

export function trackLabelLayout(container, items) {
  const guide = document.querySelector('.scene-middle');
  const layout = { width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 };
  const measure = () => {
    const viewport = container.getBoundingClientRect();
    const space = guide.getBoundingClientRect();
    Object.assign(layout, {
      width: viewport.width, height: viewport.height,
      left: space.left - viewport.left, right: space.right - viewport.left,
      top: space.top - viewport.top, bottom: space.bottom - viewport.top,
    });
    for (const item of items) {
      item.width = item.el.offsetWidth;
      item.height = item.el.offsetHeight;
    }
  };
  const observer = new ResizeObserver(measure);
  observer.observe(guide);
  observer.observe(container);
  for (const item of items) observer.observe(item.el);
  measure();
  return layout;
}

export function labelBox({ it, sx, sy }) {
  const pad = 5;
  return { x0: sx - it.width / 2 - pad, x1: sx + it.width / 2 + pad,
    y0: sy - it.height - pad, y1: sy + pad };
}

export function fitsLabelLayout({ x0, x1, y0, y1 }, layout) {
  return x0 >= layout.left && x1 <= layout.right && y0 >= layout.top && y1 <= layout.bottom;
}
