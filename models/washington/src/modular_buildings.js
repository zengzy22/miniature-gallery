import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight } from './terrain.js';
import { applySnowCoating } from './snow.js';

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
 * Builds ONE reusable 3D punched-window architectural bay module (unit 1 x 1, facing +Z).
 * True 3D recessed opening:
 * - Left & right stone piers
 * - Top lintel / spandrel header
 * - Slightly projecting bottom window sill (catches sunlight, shadows, AND winter snow!)
 * - Slender central mullion
 */
function createPunchedWindowBayGeometry() {
  const parts = [];

  // Left pier
  const leftPier = new THREE.BoxGeometry(0.22, 1.0, 0.24);
  leftPier.translate(-0.39, 0, 0);
  parts.push(leftPier);

  // Right pier
  const rightPier = new THREE.BoxGeometry(0.22, 1.0, 0.24);
  rightPier.translate(0.39, 0, 0);
  parts.push(rightPier);

  // Top lintel / spandrel
  const topLintel = new THREE.BoxGeometry(0.58, 0.22, 0.24);
  topLintel.translate(0, 0.39, 0);
  parts.push(topLintel);

  // Bottom sill + spandrel (projects slightly forward +Z for crisp architectural shadow & snow ledge)
  const botSpandrel = new THREE.BoxGeometry(0.58, 0.16, 0.24);
  botSpandrel.translate(0, -0.42, 0);
  parts.push(botSpandrel);

  const sill = new THREE.BoxGeometry(0.96, 0.08, 0.3);
  sill.translate(0, -0.34, 0.04);
  parts.push(sill);

  // Slender center vertical mullion recessed slightly inside opening
  const mullion = new THREE.BoxGeometry(0.055, 0.64, 0.1);
  mullion.translate(0, 0.02, -0.04);
  parts.push(mullion);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Modular Washington D.C. Architectural Builder
 * Collects reusable structural wings, 3D punched window bays, glowing recessed interiors,
 * cornices, base plinths, classical columns, penthouses, and winter snow caps,
 * then bakes them into ultra-efficient InstancedMeshes (~10 draw calls for the entire city!).
 */
export function createModularCityBuilder(seed = 1791) {
  const rand = mulberry32(seed);

  const cores = [];
  const plinths = [];
  const cornices = [];
  const penthouses = [];
  const columns = [];
  const snowCaps = [];
  const windowBays = []; // { x, y, z, w, h, rotY, toneIdx }
  const windowPanes = []; // { x, y, z, w, h, rotY, lit, warmth }

  // Tone indices (mapped dynamically per art style & season!)
  // 0: Limestone Cream (Federal Triangle / Classical)
  // 1: Warm Sandstone / Buff (Downtown D.C.)
  // 2: Cool Slate Granite (Modernist Federal / Downtown Office)
  // 3: Historic Red Brick / Terracotta (Smithsonian / Georgetown / D.C. Row)
  // 4: Pure White Marble (White House / Capitol / Museums)

  /**
   * Adds one modular architectural wing with real 3D punched windows on requested faces.
   */
  function addWing({
    x,
    z,
    w,
    d,
    h,
    floors = Math.max(2, Math.round(h / 1.5)),
    rotY = 0,
    tone = 0,
    litBias = 0.62,
    faces = { n: true, s: true, e: true, w: true },
    hasPenthouse = true,
    hasCornice = true,
    columnFace = null, // 'n' | 's' | 'e' | 'w'
    baseY = null,
  }) {
    if (w < 2.2 || d < 2.2 || h < 2.0) return;
    const y0 = baseY !== null ? baseY : getGroundHeight(x, z);
    if (y0 < -0.2) return;

    const plinthH = Math.min(1.05, h * 0.22);
    const bodyH = h - plinthH;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);

    const toWorld = (lx, lz) => [
      x + lx * cosR + lz * sinR,
      z - lx * sinR + lz * cosR,
    ];

    // 1. Ground rusticated plinth (sits flush to streetwall!)
    plinths.push({ x, y: y0 + plinthH * 0.5, z, w: w + 0.16, h: plinthH, d: d + 0.16, rotY, tone });

    // 2. Inner recessed solid structural core (inset slightly so 3D punched bays sit crisply outside!)
    const inset = 0.26;
    cores.push({
      x,
      y: y0 + plinthH + bodyH * 0.5,
      z,
      w: Math.max(1.2, w - inset),
      h: bodyH,
      d: Math.max(1.2, d - inset),
      rotY,
      tone,
    });

    // 3. Projecting classic D.C. roof cornice + parapet rim
    const corniceH = 0.34;
    if (hasCornice) {
      cornices.push({
        x,
        y: y0 + h + corniceH * 0.5,
        z,
        w: w + 0.34,
        h: corniceH,
        d: d + 0.34,
        rotY,
        tone,
      });
    }

    // 4. Physical thin 3D snow-cap blanket resting cleanly atop the roof!
    const roofTopY = y0 + h + (hasCornice ? corniceH : 0);
    snowCaps.push({
      x,
      y: roofTopY,
      z,
      w: w + (hasCornice ? 0.26 : 0),
      d: d + (hasCornice ? 0.26 : 0),
      rotY,
    });

    // 5. Mechanical rooftop penthouse (classic Washington aerial silhouette!)
    if (hasPenthouse && w > 5.0 && d > 5.0 && rand() < 0.78) {
      const pw = Math.min(w * 0.45, 5.2);
      const pd = Math.min(d * 0.45, 5.2);
      const ph = 0.65 + rand() * 0.55;
      const [px, pz] = toWorld((rand() - 0.5) * w * 0.16, (rand() - 0.5) * d * 0.16);
      penthouses.push({ x: px, y: roofTopY + ph * 0.5, z: pz, w: pw, h: ph, d: pd, rotY, tone });
      snowCaps.push({ x: px, y: roofTopY + ph, z: pz, w: pw * 0.98, d: pd * 0.98, rotY });
    }

    // 6. Tile modular 3D punched window bays + glowing recessed interiors along each enabled elevation!
    const floorH = bodyH / floors;
    const targetBayW = 1.65;

    function populateElevation(faceLength, localOffsetZ, localAngle) {
      const margin = 0.35;
      const usable = faceLength - margin * 2;
      if (usable < 1.1) return;
      const bayCount = Math.max(1, Math.round(usable / targetBayW));
      const bayW = usable / bayCount;
      const faceYaw = rotY + localAngle;

      // Corner closure strips handled cleanly by inner core + piers
      const fCos = Math.cos(localAngle);
      const fSin = Math.sin(localAngle);

      for (let f = 0; f < floors; f++) {
        const fy = y0 + plinthH + (f + 0.5) * floorH;
        // Deterministic per-floor lighting tendency (middle/lower office floors busier at dusk)
        const floorLitProb = litBias * (f === floors - 1 ? 0.75 : 1.0);

        for (let b = 0; b < bayCount; b++) {
          const along = -faceLength * 0.5 + margin + (b + 0.5) * bayW;
          // Local coordinates on building before rotY
          const lx = along * fCos + localOffsetZ * fSin;
          const lz = -along * fSin + localOffsetZ * fCos;
          const [wx, wz] = toWorld(lx, lz);

          windowBays.push({
            x: wx,
            y: fy,
            z: wz,
            w: bayW,
            h: floorH,
            rotY: faceYaw,
            tone,
          });

          // Recessed interior room backing slightly inward from bay center
          const inOffset = localOffsetZ - 0.06;
          const ilx = along * fCos + inOffset * fSin;
          const ilz = -along * fSin + inOffset * fCos;
          const [iwx, iwz] = toWorld(ilx, ilz);

          // Deterministic varied interior occupancy (some dark, some cozy amber, some bright ivory!)
          const r = rand();
          let lit = 0.0;
          if (r < floorLitProb * 0.32) lit = 1.0; // bright warm room
          else if (r < floorLitProb * 0.72) lit = 0.68; // medium warm lamp
          else if (r < floorLitProb) lit = 0.34; // soft dim interior
          const warmth = rand();

          windowPanes.push({
            x: iwx,
            y: fy + 0.02 * floorH,
            z: iwz,
            w: bayW * 0.62,
            h: floorH * 0.64,
            rotY: faceYaw,
            lit,
            warmth,
          });
        }
      }
    }

    const halfD = d * 0.5 - 0.02;
    const halfW = w * 0.5 - 0.02;
    if (faces.s) populateElevation(w, halfD, 0);
    if (faces.n) populateElevation(w, halfD, Math.PI);
    if (faces.e) populateElevation(d, halfW, Math.PI / 2);
    if (faces.w) populateElevation(d, halfW, -Math.PI / 2);

    // 7. Optional classical colonnade portico on grand federal buildings
    if (columnFace) {
      const colH = bodyH * 0.86;
      const isNS = columnFace === 'n' || columnFace === 's';
      const span = Math.min((isNS ? w : d) * 0.55, 11.5);
      const colCount = Math.max(4, Math.round(span / 1.55));
      for (let i = 0; i < colCount; i++) {
        const along = -span * 0.5 + (i / (colCount - 1)) * span;
        let lx = 0;
        let lz = 0;
        if (columnFace === 's') {
          lx = along;
          lz = d * 0.5 + 0.55;
        } else if (columnFace === 'n') {
          lx = along;
          lz = -d * 0.5 - 0.55;
        } else if (columnFace === 'e') {
          lx = w * 0.5 + 0.55;
          lz = along;
        } else {
          lx = -w * 0.5 - 0.55;
          lz = along;
        }
        const [cx, cz] = toWorld(lx, lz);
        columns.push({ x: cx, y: y0 + plinthH + colH * 0.5, z: cz, h: colH, r: 0.24, tone });
      }
    }
  }

  /**
   * Builds a dense street-hugging Washington D.C. perimeter courtyard block (O-shape or multi-courtyard!)
   * Outer walls snap tightly to [x0..x1, z0..z1] right along the sidewalks, with open interior light-courts!
   */
  function addCourtyardBlock({
    x0,
    x1,
    z0,
    z1,
    h,
    floors = Math.max(3, Math.round(h / 1.5)),
    wingDepth = 4.6,
    tone = 0,
    crossBarsX = 0, // e.g. 2 for Commerce's multi-court spine or USDA comb!
    crossBarsZ = 0,
    litBias = 0.65,
    columnFace = null,
  }) {
    const totalW = x1 - x0;
    const totalD = z1 - z0;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    // If block is too compact for an interior court, build as a crisp single street-hugging mass
    if (totalW < wingDepth * 2.4 || totalD < wingDepth * 2.4) {
      addWing({ x: cx, z: cz, w: totalW, d: totalD, h, floors, tone, litBias, columnFace });
      return;
    }

    const wd = Math.min(wingDepth, totalW * 0.32, totalD * 0.32);

    // North & South perimeter streetwall bars (full width!)
    addWing({
      x: cx,
      z: z0 + wd * 0.5,
      w: totalW,
      d: wd,
      h,
      floors,
      tone,
      litBias,
      hasPenthouse: true,
      columnFace: columnFace === 'n' ? 'n' : null,
    });
    addWing({
      x: cx,
      z: z1 - wd * 0.5,
      w: totalW,
      d: wd,
      h,
      floors,
      tone,
      litBias,
      hasPenthouse: true,
      columnFace: columnFace === 's' ? 's' : null,
    });

    // West & East perimeter streetwall bars (fitted neatly between N & S bars)
    const sideD = totalD - wd * 2 + 0.3;
    if (sideD > 2.2) {
      addWing({
        x: x0 + wd * 0.5,
        z: cz,
        w: wd,
        d: sideD,
        h,
        floors,
        tone,
        litBias,
        faces: { n: false, s: false, e: true, w: true },
        hasPenthouse: false,
        columnFace: columnFace === 'w' ? 'w' : null,
      });
      addWing({
        x: x1 - wd * 0.5,
        z: cz,
        w: wd,
        d: sideD,
        h,
        floors,
        tone,
        litBias,
        faces: { n: false, s: false, e: true, w: true },
        hasPenthouse: false,
        columnFace: columnFace === 'e' ? 'e' : null,
      });
    }

    // Optional interior courtyard divider wings (creates authentic Commerce 6-court / IRS 4-court / USDA comb plans!)
    if (crossBarsX > 0 && sideD > 2.2) {
      for (let i = 1; i <= crossBarsX; i++) {
        const bx = x0 + (totalW * i) / (crossBarsX + 1);
        addWing({
          x: bx,
          z: cz,
          w: wd * 0.78,
          d: sideD,
          h: h * 0.96,
          floors,
          tone,
          litBias: litBias * 0.85,
          faces: { n: false, s: false, e: true, w: true },
          hasPenthouse: false,
        });
      }
    }

    if (crossBarsZ > 0 && totalW - wd * 2 > 2.2) {
      const innerW = totalW - wd * 2 + 0.3;
      for (let i = 1; i <= crossBarsZ; i++) {
        const bz = z0 + (totalD * i) / (crossBarsZ + 1);
        addWing({
          x: cx,
          z: bz,
          w: innerW,
          d: wd * 0.78,
          h: h * 0.96,
          floors,
          tone,
          litBias: litBias * 0.85,
          faces: { n: true, s: true, e: false, w: false },
          hasPenthouse: false,
        });
      }
    }
  }

  /**
   * Builds all batched InstancedMeshes with snow-coating and night interior glow shaders!
   */
  function build(parentGroup) {
    // Shared materials (instanced colors drive per-building limestone / sandstone / slate / brick / marble!)
    const facadeMat = applySnowCoating(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.88,
        metalness: 0.0,
        flatShading: true,
      }),
      { pattern: 'roof', coverage: 0.94, threshold: 0.44 }
    );

    const corniceMat = applySnowCoating(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.85,
        metalness: 0.0,
        flatShading: true,
      }),
      { pattern: 'roof', coverage: 0.96, threshold: 0.4 }
    );

    const plinthMat = applySnowCoating(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.9,
        metalness: 0.0,
        flatShading: true,
      }),
      { pattern: 'roof', coverage: 0.9, threshold: 0.5 }
    );

    // Custom Recessed Interior Window Material with per-room deterministic warm night glow!
    const nightGlowUniform = { value: 0.0 };
    const duskTintUniform = { value: 0.0 };

    const paneMat = new THREE.MeshStandardMaterial({
      color: '#2c3a4c',
      roughness: 0.25,
      metalness: 0.15,
      emissive: '#000000',
    });

    paneMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNightGlow = nightGlowUniform;
      shader.uniforms.uDuskTint = duskTintUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute vec2 aRoomData;
           varying vec2 vRoomData;
           varying vec2 vPaneUv;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vRoomData = aRoomData;
           vPaneUv = uv;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uNightGlow;
           uniform float uDuskTint;
           varying vec2 vRoomData;
           varying vec2 vPaneUv;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           float litAmt = vRoomData.x * uNightGlow;
           if (litAmt > 0.01) {
             // Warm varied interior room color (warm amber -> soft ivory -> golden ceiling glow)
             vec3 warmGold = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.89, 0.66), vRoomData.y);
             // Slight interior room vertical gradient (brighter ceiling fixture + softer lower sill)
             float roomGrad = 0.78 + 0.38 * smoothstep(0.15, 0.92, vPaneUv.y);
             totalEmissiveRadiance += warmGold * litAmt * roomGrad * 1.95;
           }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Darken unlit glass slightly at twilight so glowing windows pop crisply!
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.11, 0.18), uDuskTint * 0.65);`
        );
    };
    paneMat.customProgramCacheKey = () => 'modular-lit-window-panes-v1';

    const snowCapMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f5f9ff'),
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
    });

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const bayGeo = createPunchedWindowBayGeometry();
    const paneGeo = new THREE.PlaneGeometry(1, 1);
    const colGeo = new THREE.CylinderGeometry(1, 1.08, 1, 8);
    const dummy = new THREE.Object3D();

    function makeInst(geo, mat, list, castShadow = true, receiveShadow = true) {
      if (list.length === 0) return null;
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.rotY || 0, 0);
        if (it.r !== undefined) {
          dummy.scale.set(it.r, it.h, it.r);
        } else {
          dummy.scale.set(it.w, it.h, it.d !== undefined ? it.d : 1);
        }
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      parentGroup.add(inst);
      return inst;
    }

    const coreInst = makeInst(boxGeo, facadeMat, cores, true, true);
    const plinthInst = makeInst(boxGeo, plinthMat, plinths, true, true);
    const corniceInst = makeInst(boxGeo, corniceMat, cornices, true, true);
    const pentInst = makeInst(boxGeo, corniceMat, penthouses, true, true);
    const colInst = makeInst(colGeo, corniceMat, columns, true, true);
    const bayInst = makeInst(bayGeo, facadeMat, windowBays, false, true);

    // Recessed glowing interior window panes with per-instance `aRoomData = vec2(lit, warmth)`
    let paneInst = null;
    if (windowPanes.length > 0) {
      const roomAttr = new Float32Array(windowPanes.length * 2);
      const pGeoInst = paneGeo.clone();
      for (let i = 0; i < windowPanes.length; i++) {
        roomAttr[i * 2] = windowPanes[i].lit;
        roomAttr[i * 2 + 1] = windowPanes[i].warmth;
      }
      pGeoInst.setAttribute('aRoomData', new THREE.InstancedBufferAttribute(roomAttr, 2));
      paneInst = new THREE.InstancedMesh(pGeoInst, paneMat, windowPanes.length);
      for (let i = 0; i < windowPanes.length; i++) {
        const p = windowPanes[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.w, p.h, 1);
        dummy.updateMatrix();
        paneInst.setMatrixAt(i, dummy.matrix);
      }
      paneInst.instanceMatrix.needsUpdate = true;
      parentGroup.add(paneInst);
    }

    // Physical thin 3D snow-cap slabs on every roof
    const snowCapInst = new THREE.InstancedMesh(boxGeo, snowCapMat, Math.max(1, snowCaps.length));
    snowCapInst.receiveShadow = true;
    snowCapInst.visible = false;
    parentGroup.add(snowCapInst);

    // Precomputed style-responsive tone table (updated smoothly on style/season blend!)
    const toneColors = [
      new THREE.Color(),
      new THREE.Color(),
      new THREE.Color(),
      new THREE.Color(),
      new THREE.Color(),
    ];
    const plinthTone = new THREE.Color();
    const corniceTone = new THREE.Color();
    const duskBlue = new THREE.Color('#667085');

    function applyToneColors(inst, list, shadeMul = 1.0) {
      if (!inst) return;
      for (let i = 0; i < list.length; i++) {
        corniceTone.copy(toneColors[list[i].tone]).multiplyScalar(shadeMul);
        inst.setColorAt(i, corniceTone);
      }
      inst.instanceColor.needsUpdate = true;
    }

    let lastSnowThickness = -1;
    let lastColorHash = '';

    return {
      stats: {
        wings: cores.length,
        windowBays: windowBays.length,
        roofSnowCaps: snowCaps.length,
      },
      update(seasonState) {
        const dusk = seasonState.weights[2];
        const winter = seasonState.weights[3];

        // Nighttime glowing interiors (strong in Autumn Dusk, cozy glow in Winter Snow!)
        nightGlowUniform.value = Math.min(1.0, dusk * 1.15 + winter * 0.42);
        duskTintUniform.value = dusk;

        // Re-tint modular stone/brick/marble tones when style or dusk changes
        const hash = `${seasonState.fromStyleKey}|${seasonState.toStyleKey}|${Math.round(seasonState.styleT * 40)}|${Math.round(dusk * 40)}`;
        if (hash !== lastColorHash) {
          lastColorHash = hash;
          toneColors[0].copy(seasonState.buildingRoof).lerp(duskBlue, dusk * 0.5); // Limestone
          toneColors[1].copy(seasonState.curbColor).lerp(duskBlue, dusk * 0.5); // Warm Sandstone
          toneColors[2].copy(seasonState.buildingWall).lerp(duskBlue, dusk * 0.52); // Slate Granite
          toneColors[3].copy(seasonState.bronzeCorona).lerp(new THREE.Color('#5f4a4c'), dusk * 0.48); // Red Brick
          toneColors[4].copy(seasonState.marbleCap).lerp(new THREE.Color('#bfc6d6'), dusk * 0.44); // Marble

          applyToneColors(coreInst, cores, 0.96);
          applyToneColors(bayInst, windowBays, 1.0);
          applyToneColors(corniceInst, cornices, 1.05);
          applyToneColors(pentInst, penthouses, 0.92);
          applyToneColors(colInst, columns, 1.04);

          if (plinthInst) {
            for (let i = 0; i < plinths.length; i++) {
              plinthTone.copy(toneColors[plinths[i].tone]).multiplyScalar(0.86);
              plinthInst.setColorAt(i, plinthTone);
            }
            plinthInst.instanceColor.needsUpdate = true;
          }
        }

        // Physical thin white roof snow blankets in Winter!
        snowCapMat.color.copy(seasonState.snowTint);
        const thickness = winter * 0.24;
        if (thickness < 0.005) {
          snowCapInst.visible = false;
          lastSnowThickness = 0;
        } else {
          snowCapInst.visible = true;
          if (Math.abs(thickness - lastSnowThickness) > 0.004) {
            lastSnowThickness = thickness;
            for (let i = 0; i < snowCaps.length; i++) {
              const s = snowCaps[i];
              dummy.position.set(s.x, s.y + thickness * 0.5, s.z);
              dummy.rotation.set(0, s.rotY || 0, 0);
              dummy.scale.set(s.w, thickness, s.d);
              dummy.updateMatrix();
              snowCapInst.setMatrixAt(i, dummy.matrix);
            }
            snowCapInst.instanceMatrix.needsUpdate = true;
          }
        }
      },
    };
  }

  return {
    addWing,
    addCourtyardBlock,
    build,
  };
}
