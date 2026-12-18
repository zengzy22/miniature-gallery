import { simple } from './edition.js';
import { survey, deckHeight } from './survey.js';
import * as THREE from 'three';
import { getGroundHeight, SEA_WATER_Y } from './terrain.js';
import { applyBoundaryFade } from './snow.js';
import { createRandomMascotFleet } from './mascot.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates a classic Norwegian Lofoten 'Sjark' fishing trawler or small wooden rowboat!
 */
function createNordicFishingBoat({
  hullColor = '#284562',
  cabinColor = '#f4efe4',
  scale = 1.0,
  isTrawler = true,
}) {
  const boat = new THREE.Group();

  const hullMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.72, metalness: 0.05, flatShading: true }),
  );
  const deckMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#c8b496', roughness: 0.88, metalness: 0.0, flatShading: true }),
  );
  const cabinMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: cabinColor, roughness: 0.82, metalness: 0.0, flatShading: true }),
  );
  const trimMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#b84237', roughness: 0.8, metalness: 0.0 }),
  );

  // Tapered Nordic boat hull
  const hullLen = isTrawler ? 3.2 : 1.95;
  const hullWid = isTrawler ? 1.15 : 0.76;
  const hullH = isTrawler ? 0.56 : 0.34;
  const section = new THREE.Shape();
  const w = hullWid * 0.5,
    l = hullLen * 0.5;
  section.moveTo(-w, l * 0.88);
  section.lineTo(-w, -l * 0.36);
  section.quadraticCurveTo(-w, -l * 0.8, 0, -l * 1.15);
  section.quadraticCurveTo(w, -l * 0.8, w, -l * 0.36);
  section.lineTo(w, l * 0.88);
  section.closePath();
  const shell = new THREE.ExtrudeGeometry(section, {
    depth: hullH,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 1,
    curveSegments: 3,
  });
  shell.rotateX(-Math.PI / 2);
  const hull = new THREE.Mesh(shell, hullMat);
  hull.position.y = -hullH * 0.32;
  hull.castShadow = true;
  boat.add(hull);
  const deckGeo = new THREE.ShapeGeometry(section, 3);
  deckGeo.rotateX(-Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.scale.set(0.82, 1, 0.91);
  deck.position.y = hullH * 0.68 + 0.035;
  boat.add(deck);
  let lanternMat = null;
  if (isTrawler) {
    // Classic Sjark wheelhouse cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.76, 0.85, 1.08), cabinMat);
    cabin.position.set(0, hullH * 0.65 + 0.42, 0.28);
    cabin.castShadow = true;
    boat.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(hullWid * 0.84, 0.11, 1.22), trimMat);
    roof.position.set(0, hullH * 0.65 + 0.88, 0.28);
    boat.add(roof);

    // Fishing mast & derrick boom
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6), deckMat);
    mast.position.set(0, hullH * 0.65 + 1.15, -0.55);
    boat.add(mast);

    // Warm masthead & wheelhouse lantern for magical night fjord reflections!
    lanternMat = new THREE.MeshBasicMaterial({ color: '#ffd984', transparent: true, opacity: 0.0 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanternMat);
    lamp.position.set(0, hullH * 0.65 + 2.25, -0.55);
    boat.add(lamp);

    const win = new THREE.Mesh(
      new THREE.BoxGeometry(hullWid * 0.8, 0.28, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x364554 }),
    );
    win.position.set(0, hullH * 0.65 + 0.58, 0.34);
    boat.add(win);
  }

  boat.scale.setScalar(scale);
  return { root: boat, lanternMat };
}

/**
 * Builds Active Nordic Fishing Trawlers, Moored Harbor Boats, Coastal Pier & Bridge Lanterns,
 * and the Free-Roaming Silky Pikachu + 10 Usagi Mascot Fleet!
 */
export function buildPropsBoatsAndWalker(scene, gisData, spatialMask, anchors) {
  const rand = mulberry32(20266793);
  const group = new THREE.Group();
  group.name = 'ReinePropsBoatsAndMascots';
  const bnds = gisData.meta?.bounds || { minX: -283, maxX: 283, minZ: -233, maxZ: 233 };

  // =========================================================================
  // 1. CRUISING NORDIC 'SJARK' FISHING TRAWLERS ON OPEN FJORD LOOPS
  // =========================================================================
  const trawlerLoops = [
    {
      pts: [
        [-20, -36],
        [16, -56],
        [46, -60],
        [66, -34],
        [36, -24],
        [-4, -18],
      ],
      speed: 0.02,
      hull: '#264663',
      scale: 1.05,
    },
    {
      pts: [
        [18, 24],
        [46, 10],
        [74, 26],
        [58, 62],
        [24, 58],
        [10, 38],
      ],
      speed: 0.018,
      hull: '#b53f34',
      scale: 1.0,
    },
    {
      pts: [
        [105, 55],
        [165, 20],
        [210, -28],
        [218, 46],
        [158, 108],
        [92, 98],
      ],
      speed: 0.015,
      hull: '#2f525a',
      scale: 1.15,
    },
    {
      pts: [
        [4, -182],
        [86, -186],
        [136, -166],
        [104, -156],
        [36, -168],
        [-22, -172],
      ],
      speed: 0.017,
      hull: '#304a6e',
      scale: 1.05,
    },
  ];

  const wakeMat = simple
    ? new THREE.MeshBasicMaterial({
        color: '#e8f6fc',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    : new THREE.ShaderMaterial({
        uniforms: { clock: { value: 0 }, day: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `
      varying vec2 lane;
      void main(){
        lane=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
        fragmentShader: `
      uniform float clock,day;
      varying vec2 lane;
      void main(){
        float trail=lane.y;
        float along=trail*33.-clock*5.7;
        float x=lane.x-.5+.012*sin(1.26*along);
        float arm=abs(x)-(.082+.34*trail);
        float edge=1.-smoothstep(.0,.043+fwidth(x),abs(arm+.014*sin(along+x*15.)));
        float centre=exp(-abs(x)*13.)*(1.-trail);
        float foam=(.43*edge+.76*centre)*(.66+.34*sin(along+x*7.));
        gl_FragColor=vec4(.84,.95,1.,day*foam*(1.-smoothstep(.04,.99,trail)));
        #include <colorspace_fragment>
      }`,
      });
  const wakeGeo = simple ? new THREE.ConeGeometry(0.9, 5.2, 4) : new THREE.PlaneGeometry(2.54, 6.7);
  wakeGeo.rotateX(-Math.PI * 0.5);
  if (simple) wakeGeo.scale(1, 0.05, 1);

  const activeBoats = [];
  for (let i = 0; i < trawlerLoops.length; i++) {
    const spec = trawlerLoops[i];
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, SEA_WATER_Y + 0.06, z)),
      true,
      'centripetal',
    );
    // Reject a route if the swept hull leaves navigable water.
    if (curve.getSpacedPoints(320).some((p) => survey.distance(p.x, p.z) > -2.7)) continue;
    const { root, lanternMat } = createNordicFishingBoat({
      hullColor: spec.hull,
      cabinColor: '#f4efe4',
      scale: spec.scale,
      isTrawler: true,
    });
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.04, -3.6);
    if (simple) root.add(wake);
    else {
      // Keep foam level on the water even while the hull is rolling.
      wake.scale.setScalar(spec.scale);
      group.add(wake);
    }
    group.add(root);
    activeBoats.push({ root, wake, lanternMat, curve, speed: spec.speed, phase: rand() });
  }

  // =========================================================================
  // 2. MOORED HARBOR BOATS & WOODEN SKIFFS (Verified Open-Water Spots Near Piers!)
  // =========================================================================
  const harborHubs = [
    { x: -16, z: 14, r: 22, count: 5 }, // Reine Inner Harbor
    { x: -50, z: -8, r: 16, count: 3 }, // Reine North Rorbu Cove
    { x: 118, z: -86, r: 16, count: 4 }, // Sakrisøy Cove
    { x: 242, z: -188, r: 16, count: 3 }, // Hamnøy Bridge Cove
    { x: 64, z: -108, r: 16, count: 2 }, // Olenilsøya Cove
  ];

  const mooredBoats = [];
  for (const [[x, z], [u, v]] of survey.piers) {
    if (x < -61 || x > -55 || z < 14 || z > 22) continue;
    const yaw = Math.atan2(u - x, v - z);
    const berths =
      x < -57
        ? [
            [0.31, 1, false, '#ca5938'],
            [0.69, 1, true, '#f1dcaa'],
            [0.54, -1, true, '#892e27'],
          ]
        : [
            [0.37, -1, false, '#e3bb68'],
            [0.66, 1, true, '#f5efdc'],
            [0.77, -1, false, '#405c76'],
          ];
    for (const [t, side, isTrawler, hullColor] of berths) {
      const bx = x + (u - x) * t + Math.cos(yaw) * side * 0.97,
        bz = z + (v - z) * t - Math.sin(yaw) * side * 0.97;
      const { root, lanternMat } = createNordicFishingBoat({ hullColor, isTrawler, scale: 0.79 + rand() * 0.11 });
      root.position.set(bx, 0.05, bz);
      group.add(root);
      mooredBoats.push({
        root,
        lanternMat,
        x: bx,
        z: bz,
        baseYaw: yaw + (side > 0 ? 0 : Math.PI),
        phase: rand() * 6.28,
      });
    }
  }
  const hullPalettes = simple ? ['#b64636', '#ece1cf'] : ['#b84237', '#264663', '#f2ede2', '#d89f38', '#3c625e'];
  for (const hub of harborHubs) {
    let placed = 0;
    for (let tries = 0; tries < 180 && placed < hub.count; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 3.5 + rand() * hub.r;
      const bx = hub.x + Math.cos(a) * r;
      const bz = hub.z + Math.sin(a) * r;
      // Ensure strictly in open water (elev <= 0.06m) and not colliding with another moored boat
      if ((bx > 0 && bz > -10 && bz < 10) || survey.distance(bx, bz) > -3 || deckHeight(bx, bz, 4) !== null)
        continue;
      if (survey.piers.some((line) => line.some(([x, z]) => Math.hypot(x - bx, z - bz) < 2.35))) continue;
      if (mooredBoats.some((m) => Math.hypot(m.x - bx, m.z - bz) < 4.5)) continue;

      const isTrawler = rand() < 0.45;
      const { root, lanternMat } = createNordicFishingBoat({
        hullColor: hullPalettes[Math.floor(rand() * hullPalettes.length)],
        cabinColor: '#f5efe4',
        scale: isTrawler ? 0.88 + rand() * 0.2 : 0.92 + rand() * 0.25,
        isTrawler,
      });
      const baseYaw = rand() * Math.PI * 2;
      root.position.set(bx, SEA_WATER_Y + 0.05, bz);
      root.rotation.y = baseYaw;
      group.add(root);
      mooredBoats.push({ root, lanternMat, x: bx, z: bz, baseYaw, phase: rand() * Math.PI * 2 });
      placed++;
    }
  }

  // =========================================================================
  // 3. WARM COASTAL PIER, VILLAGE & BRIDGE LANTERNS
  // =========================================================================
  const lampSpots = [];
  const pushLamp = (x, z, yOverride = null) => {
    if (lampSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 7.5)) return;
    const gy = yOverride !== null ? yOverride : getGroundHeight(x, z);
    if (gy < SEA_WATER_Y + 0.15) return;
    lampSpots.push({ x, y: gy, z });
  };

  for (const [x, z] of [
    [-58.4, 15.19],
    [-53.94, 21.96],
    [-16.6, 11.85],
    [-4.3, 9.5],
    [8.1, 12.5],
    [15.2, 2.5],
  ])
    pushLamp(x, z);
  // Place warm lanterns along Reine village, Sakrisøy, Olenilsøya & Hamnøy roads
  for (const line of survey.walks) {
    for (let i = 1; i < line.length && lampSpots.length < 122; i += 3) {
      const [x, z] = line[i],
        dx = x - line[i - 1][0],
        dz = z - line[i - 1][1],
        l = Math.hypot(dx, dz);
      if (l < 0.1 || x < -150 || x > 300 || z < -250 || z > 130) continue;
      const px = x - (dz * 1.24) / l,
        pz = z + (dx * 1.24) / l;
      if (!survey.developed(px, pz) && getGroundHeight(px, pz) < 6) pushLamp(px, pz);
    }
  }
  for (const br of survey.bridges)
    if (br.length > 24) {
      for (const t of [0.22, 0.5, 0.78]) {
        const p = br.point(t),
          d = br.point(t + 0.01).sub(p);
        d.y = 0;
        d.normalize();
        pushLamp(p.x + d.z * 0.91, p.z - d.x * 0.91, p.y + 0.1);
      }
    }
  for (const [x, z] of survey.blocks) survey.illuminate(x, z, 6.6, 103);
  for (const p of lampSpots) survey.illuminate(p.x, p.z, 5, 194);

  const poleGeo = new THREE.CylinderGeometry(0.034, 0.045, 1.27, 5);
  poleGeo.translate(0, 0.63, 0);
  const poleMat = applyBoundaryFade(
    new THREE.MeshStandardMaterial({ color: '#3b424a', roughness: 0.78, metalness: 0.35 }),
  );
  const bulbGeo = new THREE.SphereGeometry(0.112, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffda88' });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, lampSpots.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampSpots.length));
  const dummy = new THREE.Object3D();

  for (let i = 0; i < lampSpots.length; i++) {
    const p = lampSpots[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 1.29, p.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, bulbInst);

  // =========================================================================
  // 4. HERO GOLDEN PIKACHU + 10 CREAM-WHITE USAGI BUNNIES FLEET!
  // =========================================================================
  // The navigation graph and bridge elevations use the rendered road survey.
  const heroStart = [-40.95, 27.51];

  // Bridge-aware walkable surface height so Pikachu & Usagi roam smoothly over ALL E10 fjord bridges & island roads!
  const getWalkHeight = (x, z) => deckHeight(x, z) ?? getGroundHeight(x, z);

  const mascotFleet = createRandomMascotFleet({
    group,
    gisData,
    spatialMask,
    getGroundHeight: getWalkHeight,
    heroStart,
    usagiCount: 12,
    heroScale: 1.06,
    usagiScaleRange: [0.88, 1.12],
    seed: 20266793,
    yOffset: 0.08,
    includeHero: true,
  });

  // Broken, warm reflections beneath moored and moving mast lights.
  // Small instanced planes limit shading to the patch of water under a boat.
  const lamps = [...activeBoats, ...mooredBoats].filter((b) => b.lanternMat);
  const glimmer = new THREE.ShaderMaterial({
    uniforms: { phase: { value: 0 }, night: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 local;
      void main(){
        local=uv-.5;
        gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 local;
      uniform float phase,night;
      void main(){
        vec2 p=local;
        p.x+=.11*sin(phase*1.2+p.y*39.)+.07*sin(phase*2.+p.y*26.);
        float fleck=smoothstep(.18,.93,sin(p.y*75.+phase*1.9+.7*sin(p.x*10.)));
        float falloff=max(0.,1.-dot(p,p)*4.);
        gl_FragColor=vec4(1.,.49,.11,night*falloff*falloff*(.05+.49*fleck));
      }`,
  });
  const reflections = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.42, 3.35).rotateX(-Math.PI / 2),
    glimmer,
    lamps.length,
  );
  reflections.frustumCulled = false;
  group.add(reflections);
  const transform = new THREE.Matrix4();
  scene.add(group);

  const bulbDayCol = new THREE.Color('#c8beaa');
  const bulbNightCol = new THREE.Color('#ffda82');
  const boatPos = new THREE.Vector3();
  const boatAhead = new THREE.Vector3();

  return {
    group,
    walkerPosition: mascotFleet.walkerPosition,
    lampCount: lampSpots.length,
    boatCount: activeBoats.length + mooredBoats.length,
    update(dt, elapsed, state) {
      const night = state.nightFactor;

      // Update active trawlers along fjord loops
      for (const b of activeBoats) {
        const u = (b.phase + elapsed * b.speed) % 1;
        b.curve.getPointAt(u, boatPos);
        b.curve.getPointAt((u + 0.008) % 1, boatAhead);
        b.root.position.set(
          boatPos.x,
          SEA_WATER_Y + 0.06 + Math.sin(elapsed * 2.1 + b.phase * 10) * 0.06,
          boatPos.z,
        );
        b.root.rotation.y = Math.atan2(boatAhead.x - boatPos.x, boatAhead.z - boatPos.z);
        b.root.rotation.z = Math.sin(elapsed * 1.7 + b.phase * 8) * 0.04;
        if (!simple) {
          const offset = 4.01 * b.root.scale.x;
          const yaw = b.root.rotation.y;
          b.wake.rotation.y = yaw;
          b.wake.position.set(
            boatPos.x - offset * Math.sin(yaw),
            SEA_WATER_Y + 0.016,
            boatPos.z - offset * Math.cos(yaw),
          );
        }
        if (b.lanternMat) b.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.25, 0.72) * 0.95;
      }

      // Gentle harbor swell bobbing on moored boats
      for (const m of mooredBoats) {
        m.root.position.y = SEA_WATER_Y + 0.05 + Math.sin(elapsed * 1.8 + m.phase) * 0.023;
        m.root.rotation.z = Math.sin(elapsed * 1.4 + m.phase) * 0.045;
        m.root.rotation.y = m.baseYaw + Math.sin(elapsed * 0.6 + m.phase) * 0.023;
        if (m.lanternMat) m.lanternMat.opacity = THREE.MathUtils.smoothstep(night, 0.3, 0.75) * 0.85;
      }

      reflections.visible = night > 0.18;
      if (reflections.visible) {
        glimmer.uniforms.phase.value = elapsed;
        glimmer.uniforms.night.value = THREE.MathUtils.smoothstep(night, 0.2, 0.85);
        lamps.forEach(({ root }, i) => {
          const p = root.position;
          reflections.setMatrixAt(
            i,
            transform.makeTranslation(
              p.x - 0.54 * Math.sin(root.rotation.y),
              0.018,
              p.z - 0.54 * Math.cos(root.rotation.y),
            ),
          );
        });
        reflections.instanceMatrix.needsUpdate = true;
      }
      // Coastal lantern glow & warm rorbuer cabin light pools at dusk & night
      bulbMat.color.copy(bulbDayCol).lerp(bulbNightCol, THREE.MathUtils.clamp(night * 1.3, 0, 1));
      if (simple) wakeMat.opacity = 0.28 * (1 - night * 0.55);
      else {
        wakeMat.uniforms.clock.value = elapsed;
        wakeMat.uniforms.day.value = 1 - night * 0.87;
      }

      // Update Hero Golden Pikachu & 10 Usagi companions
      mascotFleet.update(dt, elapsed, night);
    },
  };
}
