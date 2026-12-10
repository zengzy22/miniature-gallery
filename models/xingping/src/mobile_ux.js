import * as THREE from 'three';

/**
 * Unified Mobile Touch, Viewport Adaptation & Browser Fullscreen Controller
 * Designed for 1:1 3D Low-Poly Miniature Dioramas across iOS Safari, Android Chrome & Desktop:
 *
 * 1. Smooth Multi-Touch Gestures:
 *    - 1-finger drag: Orbit rotate (tuned sensitivity for touchscreens)
 *    - 2-finger pinch + drag: Simultaneous pinch-to-zoom AND ground-plane pan (DOLLY_PAN)
 *    - 2-finger lift-off anti-snap guard: Prevents sudden camera flick when one finger lifts 30-80ms early
 *    - Double-tap canvas: Smoothly glide & zoom into tapped landmark (or zoom back to overview if already close)
 *    - Two-finger tap: Smoothly reset to overview panorama
 *    - Three-finger tap: Toggle immersive fullscreen mode
 *    - Blocks iOS Safari pinch-to-zoom on page chrome (gesturestart/change) & prevents slider-to-canvas bleed
 *
 * 2. Portrait & Dynamic Mobile Viewport (`100dvh` + `visualViewport` + `orientationchange`):
 *    - Expands orthographic half-height smoothly in portrait aspect so narrow phone screens don't crop the scene
 *    - Caps mobile pixelRatio at 1.75 for crisp Retina rendering at silky 60fps without overheating
 *
 * 3. Browser-Level Immersive Fullscreen:
 *    - Android Chrome/Edge/Firefox/Desktop: Calls `requestFullscreen({ navigationUI: 'hide' })` to hide
 *      browser address bar & toolbars completely when entering immersive mode, and syncs on `fullscreenchange`.
 *    - iOS Safari: Gracefully degrades to page-level immersive mode without errors, paired with PWA
 *      `apple-mobile-web-app-capable` + `manifest.webmanifest` (`display: fullscreen`) for true fullscreen
 *      when added to Home Screen, plus dynamic `<meta name="theme-color">` sky blending!
 */
export function setupMobileUX({
  renderer,
  composer,
  camera,
  controls,
  baseFrustumHalfH,
  syncPostResolution,
  getMapBounds = null,
  onFocusPoint = null,
  onResetOverview = null,
  onToggleImmersive = null,
  onSyncImmersiveState = null,
}) {
  const dom = renderer.domElement;
  const isTouch =
    (typeof window !== 'undefined' &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        navigator.maxTouchPoints > 0)) ||
    false;

  // 1. Explicitly configure OrbitControls for natural mobile finger ergonomics
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.screenSpacePanning = false;
  controls.enableDamping = true;
  if (isTouch) {
    // Snappy, responsive 1:1 fingertip feel on narrow portrait mobile viewports!
    controls.rotateSpeed = 1.38;
    controls.panSpeed = 1.65;
    controls.zoomSpeed = 1.68;
    controls.dampingFactor = 0.095;
  }

  // Ensure crisp Retina quality while preventing thermal throttling on 3x mobile GPUs
  const applyPixelRatio = () => {
    const cap = isTouch ? 1.75 : 2.0;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    renderer.setPixelRatio(dpr);
    if (composer) composer.setPixelRatio(dpr);
  };
  applyPixelRatio();

  // 2. Portrait-Adaptive Orthographic Frustum + Dynamic Mobile visualViewport Resize
  function getViewportSize() {
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
    const h = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
    return { w, h };
  }

  function updateViewport() {
    const { w, h } = getViewportSize();
    const aspect = w / h;
    // On tall portrait mobile screens (aspect < 1), gently expand vertical frustum so horizontal field stays spacious
    const effectiveHalfH =
      aspect < 1.0 ? baseFrustumHalfH / Math.pow(Math.max(aspect, 0.44), 0.56) : baseFrustumHalfH;

    camera.left = -effectiveHalfH * aspect;
    camera.right = effectiveHalfH * aspect;
    camera.top = effectiveHalfH;
    camera.bottom = -effectiveHalfH;
    camera.updateProjectionMatrix();

    applyPixelRatio();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (syncPostResolution) syncPostResolution(w, h);
  }

  updateViewport();
  window.addEventListener('resize', updateViewport, { passive: true });
  window.addEventListener(
    'orientationchange',
    () => {
      setTimeout(updateViewport, 80);
      setTimeout(updateViewport, 280);
    },
    { passive: true }
  );
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateViewport, { passive: true });
  }

  // 3. Prevent iOS Safari non-standard pinch-zoom on HTML chrome (keep pinch strictly inside 3D canvas!)
  const preventGesture = (e) => e.preventDefault();
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });

  // Prevent touch drag on interactive UI controls (NEVER on invisible container wrappers!) from leaking to canvas
  for (const sel of ['.season-pill', '.time-pill', '.dropdown-panel', '.corner-bar']) {
    const el = document.querySelector(sel);
    if (!el) continue;
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    el.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });
  }

  // 4. Multi-Touch Gesture Enhancer:
  //    (a) 2-finger lift-off anti-snap cooldown
  //    (b) Double-tap to focus/zoom on tapped 3D location (or zoom out to overview)
  //    (c) Two-finger quick tap -> reset overview
  //    (d) Three-finger quick tap -> toggle immersive fullscreen
  let hadMultiTouch = false;
  let rotateGuardTimer = null;
  let tapStartTime = 0;
  let tapMaxFingers = 0;
  let tapStartPts = [];
  let tapMoved = false;
  let lastSingleTapTime = 0;
  let lastSingleTapX = 0;
  let lastSingleTapY = 0;

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hitPt = new THREE.Vector3();

  function raycastToTargetPlane(clientX, clientY) {
    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    groundPlane.constant = -controls.target.y;
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(groundPlane, hitPt)) return null;
    const bnds = getMapBounds ? getMapBounds() : null;
    if (bnds) {
      hitPt.x = THREE.MathUtils.clamp(hitPt.x, bnds.minX + 125, bnds.maxX - 125);
      hitPt.z = THREE.MathUtils.clamp(hitPt.z, bnds.minZ + 115, bnds.maxZ - 115);
    }
    return hitPt.clone();
  }

  dom.addEventListener(
    'touchstart',
    (e) => {
      const n = e.touches.length;
      if (n >= 2) {
        hadMultiTouch = true;
        if (rotateGuardTimer) {
          clearTimeout(rotateGuardTimer);
          rotateGuardTimer = null;
        }
        controls.enableRotate = true;
      }
      if (n === 1 && tapMaxFingers === 0) {
        tapStartTime = performance.now();
        tapMoved = false;
      }
      if (n > tapMaxFingers) {
        tapMaxFingers = n;
        tapStartPts = Array.from(e.touches).map((t) => ({ x: t.clientX, y: t.clientY }));
      }
    },
    { passive: true }
  );

  dom.addEventListener(
    'touchmove',
    (e) => {
      if (tapMoved || tapStartPts.length === 0) return;
      for (let i = 0; i < Math.min(e.touches.length, tapStartPts.length); i++) {
        const dx = e.touches[i].clientX - tapStartPts[i].x;
        const dy = e.touches[i].clientY - tapStartPts[i].y;
        if (Math.hypot(dx, dy) > 16) {
          tapMoved = true;
          break;
        }
      }
    },
    { passive: true }
  );

  dom.addEventListener(
    'touchend',
    (e) => {
      const remaining = e.touches.length;
      // 2 -> 1 finger drop: suppress accidental 1-finger snap rotation for 150ms!
      if (hadMultiTouch && remaining === 1) {
        controls.enableRotate = false;
        if (rotateGuardTimer) clearTimeout(rotateGuardTimer);
        rotateGuardTimer = setTimeout(() => {
          controls.enableRotate = true;
          rotateGuardTimer = null;
        }, 150);
      }

      if (remaining === 0) {
        const elapsedMs = performance.now() - tapStartTime;
        const fingers = tapMaxFingers;
        const moved = tapMoved;

        if (rotateGuardTimer) {
          clearTimeout(rotateGuardTimer);
          rotateGuardTimer = null;
        }
        controls.enableRotate = true;
        hadMultiTouch = false;
        tapMaxFingers = 0;
        tapStartPts = [];
        tapMoved = false;

        if (!moved && elapsedMs < 260) {
          if (fingers === 3) {
            // Three-finger tap -> toggle immersive fullscreen
            if (onToggleImmersive) onToggleImmersive();
          } else if (fingers === 2) {
            // Two-finger tap -> reset to overview panorama
            if (onResetOverview) onResetOverview();
          } else if (fingers === 1 && e.changedTouches.length === 1) {
            const ct = e.changedTouches[0];
            const now = performance.now();
            if (
              now - lastSingleTapTime < 290 &&
              Math.hypot(ct.clientX - lastSingleTapX, ct.clientY - lastSingleTapY) < 28
            ) {
              lastSingleTapTime = 0;
              if (camera.zoom >= 2.25) {
                if (onResetOverview) onResetOverview();
              } else if (onFocusPoint) {
                const worldPt = raycastToTargetPlane(ct.clientX, ct.clientY);
                if (worldPt) onFocusPoint(worldPt, Math.min(camera.zoom * 1.48, 2.85));
              }
            } else {
              lastSingleTapTime = now;
              lastSingleTapX = ct.clientX;
              lastSingleTapY = ct.clientY;
            }
          }
        }
      }
    },
    { passive: true }
  );

  dom.addEventListener(
    'touchcancel',
    () => {
      if (rotateGuardTimer) {
        clearTimeout(rotateGuardTimer);
        rotateGuardTimer = null;
      }
      controls.enableRotate = true;
      hadMultiTouch = false;
      tapMaxFingers = 0;
      tapStartPts = [];
      tapMoved = false;
    },
    { passive: true }
  );

  // 5. True Browser Fullscreen API (Android Chrome/Edge/Firefox/Desktop) + Clean iOS Safari Fallback
  const rootEl = document.documentElement;
  const supportsFullscreen = Boolean(
    rootEl.requestFullscreen || rootEl.webkitRequestFullscreen || rootEl.mozRequestFullScreen
  );

  function isBrowserFullscreen() {
    return Boolean(
      document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement
    );
  }

  async function enterBrowserFullscreen() {
    if (!supportsFullscreen || isBrowserFullscreen()) return false;
    try {
      if (rootEl.requestFullscreen) {
        await rootEl.requestFullscreen({ navigationUI: 'hide' });
      } else if (rootEl.webkitRequestFullscreen) {
        await rootEl.webkitRequestFullscreen();
      } else if (rootEl.mozRequestFullScreen) {
        await rootEl.mozRequestFullScreen();
      }
      return true;
    } catch {
      // iOS Safari & restricted webviews reject requestFullscreen — stay cleanly in page immersive mode
      return false;
    }
  }

  async function exitBrowserFullscreen() {
    if (!isBrowserFullscreen()) return;
    try {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      else if (document.mozCancelFullScreen) await document.mozCancelFullScreen();
    } catch {
      // Ignore user-already-exited race
    }
  }

  const handleFullscreenChange = () => {
    const fsActive = isBrowserFullscreen();
    document.body.classList.toggle('browser-fullscreen', fsActive);
    // If user exited browser fullscreen via system swipe/Esc, also exit immersive mode so UI returns cleanly
    if (!fsActive && document.body.classList.contains('immersive-mode') && onSyncImmersiveState) {
      onSyncImmersiveState(false);
    }
    setTimeout(updateViewport, 60);
  };
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

  // 6. Dynamic `<meta name="theme-color">` sync so mobile browser top bar blends smoothly with sky!
  let themeMeta = document.querySelector('meta[name="theme-color"]');
  if (!themeMeta) {
    themeMeta = document.createElement('meta');
    themeMeta.name = 'theme-color';
    document.head.appendChild(themeMeta);
  }
  let lastThemeHex = '';
  function syncThemeColor(threeColor) {
    if (!threeColor || !themeMeta) return;
    const hex = '#' + threeColor.getHexString();
    if (hex !== lastThemeHex) {
      lastThemeHex = hex;
      themeMeta.setAttribute('content', hex);
    }
  }

  return {
    isTouch,
    supportsFullscreen,
    isBrowserFullscreen,
    enterBrowserFullscreen,
    exitBrowserFullscreen,
    updateViewport,
    syncThemeColor,
  };
}
