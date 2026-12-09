import {
  AmbientLight, DirectionalLight, Group, HemisphereLight, IcosahedronGeometry,
  Mesh, MeshLambertMaterial, MeshPhongMaterial, PerspectiveCamera, Quaternion,
  Scene, SphereGeometry, Vector3, WebGLRenderer, MathUtils, SRGBColorSpace,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeEarthTextures } from './earth-texture.js';

const defaultView = { lat: 30, lon: 88 };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const radians = Math.PI / 180;

function pointOnEarth({ lat, lon }, radius = 1) {
  const latitude = lat * radians;
  const longitude = lon * radians;
  return new Vector3(
    Math.cos(longitude) * Math.cos(latitude),
    Math.sin(latitude),
    -Math.sin(longitude) * Math.cos(latitude),
  ).multiplyScalar(radius);
}

function addClouds(scene) {
  const geometry = new IcosahedronGeometry(1, 1);
  const material = new MeshLambertMaterial({ color: '#f3f7e9', flatShading: true, transparent: true, opacity: .92 });
  const clouds = [
    [17, 53, .057], [0, 103, .050], [24, 154, .054], [60, 83, .038], [36, 19, .043],
    [-22, 81, .061], [-40, 158, .056], [41, -42, .060], [10, -49, .041],
    [59, -127, .044], [-32, -113, .055], [-19, -25, .048], [66, 157, .035],
  ];
  const up = new Vector3(0, 1, 0);
  const puffs = [[-.65, -.01, .56], [0, .11, .76], [.68, .01, .49], [.23, -.27, .49]];
  for (const [lat, lon, size] of clouds) {
    const cluster = new Group();
    cluster.position.copy(pointOnEarth({ lat, lon }, 1.055));
    cluster.quaternion.setFromUnitVectors(up, cluster.position.clone().normalize());
    for (const [x, z, scale] of puffs) {
      const puff = new Mesh(geometry, material);
      puff.scale.set(size * scale, size * scale * .52, size * scale * .70);
      puff.position.set(x * size, 0, z * size);
      cluster.add(puff);
    }
    scene.add(cluster);
  }
}

const offsets = [
  [12, -18], [12, 18], [-12, -18], [-12, 18],
  [19, -53], [-19, -53], [19, 53], [-19, 53], [5, -89], [5, 89],
];

function placeMarkers(markers, camera, width, height, selected) {
  const viewNormal = camera.position.clone().normalize();
  const maxDepth = 1 / camera.position.length() + .035;
  const boxes = [];
  const bySelection = [...markers].sort((a, b) => Number(b.slug === selected) - Number(a.slug === selected));
  for (const marker of bySelection) {
    if (marker.point.dot(viewNormal) < maxDepth) {
      marker.element.classList.remove('visible');
      marker.button.tabIndex = -1;
      continue;
    }
    const projected = marker.point.clone().project(camera);
    const x = (projected.x + 1) * width / 2;
    const y = (1 - projected.y) * height / 2;
    const buttonWidth = marker.button.offsetWidth;
    const buttonHeight = marker.button.offsetHeight;
    const placement = offsets.map(([dx, dy]) => {
      const shift = dx + Math.sign(dx) * buttonWidth / 2;
      const centerX = MathUtils.clamp(x + shift, buttonWidth / 2 + 4, width - buttonWidth / 2 - 4);
      const centerY = MathUtils.clamp(y + dy, buttonHeight / 2 + 4, height - buttonHeight / 2 - 4);
      return {
        centerX, centerY,
        left: centerX - buttonWidth / 2, right: centerX + buttonWidth / 2,
        top: centerY - buttonHeight / 2, bottom: centerY + buttonHeight / 2,
      };
    }).find((box) => !boxes.some(other => (
      box.left < other.right + 5 && box.right > other.left - 5 &&
      box.top < other.bottom + 5 && box.bottom > other.top - 5
    )));

    marker.element.classList.toggle('visible', Boolean(placement));
    marker.button.tabIndex = placement ? 0 : -1;
    if (!placement) continue;

    boxes.push(placement);
    const dx = placement.centerX - x;
    const dy = placement.centerY - y;
    const style = marker.element.style;
    style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    style.setProperty('--dx', `${dx.toFixed(1)}px`);
    style.setProperty('--dy', `${dy.toFixed(1)}px`);
    style.setProperty('--line-rotation', `${Math.atan2(dy, dx)}rad`);
    style.setProperty('--line-length', `${Math.hypot(dx, dy).toFixed(1)}px`);
  }
}

function drawFallback(canvas, colors) {
  const size = 464;
  canvas.width = canvas.height = size;
  const painting = canvas.getContext('2d');
  const texture = colors.getContext('2d').getImageData(0, 0, colors.width, colors.height).data;
  const pixels = painting.createImageData(size, size);
  const front = pointOnEarth(defaultView);
  const right = new Vector3(0, 1, 0).cross(front).normalize();
  const up = front.clone().cross(right);
  const point = new Vector3();
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / (size / 2) - 1;
      const y = 1 - j / (size / 2);
      const d = x * x + y * y;
      if (d >= 1) continue;
      const z = Math.sqrt(1 - d);
      point.copy(front).multiplyScalar(z).addScaledVector(right, x).addScaledVector(up, y);
      const lon = Math.atan2(-point.z, point.x);
      const lat = Math.asin(MathUtils.clamp(point.y, -1, 1));
      const tx = Math.min(colors.width - 1, Math.floor((lon / (2 * Math.PI) + .5) * colors.width));
      const ty = Math.min(colors.height - 1, Math.floor((.5 - lat / Math.PI) * colors.height));
      const p = (j * size + i) * 4;
      const t = (ty * colors.width + tx) * 4;
      const shade = .71 + .28 * z - x * .10 + y * .13;
      for (let c = 0; c < 3; c++) pixels.data[p + c] = texture[t + c] * shade;
      pixels.data[p + 3] = MathUtils.clamp((1 - d) * size, 0, 1) * 255;
    }
  }
  painting.putImageData(pixels, 0, 0);
}

export function createGlobe(container, markers) {
  const { map, bumpMap, colors } = makeEarthTextures();
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    const canvas = document.createElement('canvas');
    canvas.className = 'globe-fallback';
    drawFallback(canvas, colors);
    container.append(canvas);
    container.closest('.world').classList.add('no-webgl');
    return { focus() {}, reset() {} };
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor('#e9f0e6', 0);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);
  map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

  const scene = new Scene();
  const phone = matchMedia('(max-width: 700px)');
  const camera = new PerspectiveCamera(37, 1, .1, 22);
  const material = new MeshPhongMaterial({
    map, bumpMap, bumpScale: .027, shininess: 14, specular: '#3f6062',
  });
  scene.add(new Mesh(new SphereGeometry(1, 144, 88), material));
  addClouds(scene);
  scene.add(new AmbientLight('#d9eee6', .37));
  scene.add(new HemisphereLight('#fff6d6', '#739b99', 1.15));
  const key = new DirectionalLight('#fff1d4', 2.20);
  const fill = new DirectionalLight('#c1e8ff', .54);
  camera.add(key, fill);
  key.position.set(-3, 4, 5);
  fill.position.set(3, -1, -2);
  scene.add(camera);

  camera.position.copy(pointOnEarth(defaultView, 3.7));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .08;
  controls.enablePan = false;
  controls.rotateSpeed = .6;
  controls.zoomSpeed = .55;
  controls.minPolarAngle = .025;
  controls.maxPolarAngle = Math.PI - .025;

  markers.forEach(marker => { marker.point = pointOnEarth(marker, 1.006); });
  let width = 0;
  let height = 0;
  let restingDistance = 3.7;
  let selected = null;
  let motion;
  let frame = 0;
  const lastCamera = new Vector3();
  let needsRender = true;

  function render(time) {
    frame = 0;
    if (motion) {
      const t = MathUtils.clamp((time - motion.start) / motion.duration, 0, 1);
      const ease = 1 - (1 - t) ** 3;
      const turn = new Quaternion().slerp(motion.rotation, ease);
      camera.position.copy(motion.from).applyQuaternion(turn)
        .multiplyScalar(MathUtils.lerp(motion.distance, motion.targetDistance, ease));
      if (t === 1) motion = null;
    }
    controls.update();
    const changed = camera.position.distanceToSquared(lastCamera) > 1e-10;
    if (changed || needsRender) {
      renderer.render(scene, camera);
      placeMarkers(markers, camera, width, height, selected);
      lastCamera.copy(camera.position);
      needsRender = false;
    }
    if (motion || changed) schedule();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function move(location, close, instant) {
    const from = camera.position.clone().normalize();
    const to = pointOnEarth(location, 1);
    const distance = close ? restingDistance * .94 : restingDistance;
    if (instant || reducedMotion.matches) {
      motion = null;
      camera.position.copy(to).multiplyScalar(distance);
      needsRender = true;
    } else {
      motion = {
        from, rotation: new Quaternion().setFromUnitVectors(from, to), targetDistance: distance,
        distance: camera.position.length(), start: performance.now(), duration: 790,
      };
    }
    schedule();
  }

  new ResizeObserver(([{ contentRect }]) => {
    width = contentRect.width;
    height = contentRect.height;
    if (!width || !height) return;
    const ratio = camera.position.length() / restingDistance;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    restingDistance = (phone.matches ? 3.7 : 3.86) / Math.min(1, camera.aspect);
    controls.minDistance = restingDistance * .91;
    controls.maxDistance = restingDistance * 1.64;
    camera.position.setLength(restingDistance * ratio);
    motion = null;
    renderer.setPixelRatio(Math.min(devicePixelRatio, phone.matches ? 1.6 : 2));
    renderer.setSize(width, height, false);
    needsRender = true;
    schedule();
  }).observe(container);

  controls.addEventListener('start', () => { motion = null; });
  for (const event of ['start', 'change', 'end']) controls.addEventListener(event, schedule);
  renderer.domElement.addEventListener('wheel', () => { motion = null; }, { passive: true });

  return {
    focus(location, instant = false) { selected = location.slug; move(location, true, instant); },
    reset() { move(defaultView, false, false); },
  };
}
