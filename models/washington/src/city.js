import * as THREE from 'three';
import {
  getGroundHeight,
  getPennAveZ,
  isNearDiagonalOrCircle,
  isWaterAt,
} from './terrain.js';
import { applySnowCoating } from './snow.js';
import { createModularCityBuilder } from './modular_buildings.js';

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
 * Satellite-Matched Washington D.C. Dense Urban Massing & Landmark Builder
 * Uses modular reusable 3D punched-window bays + glowing night interiors + roof snow caps!
 *
 * Authentic Street-Hugging Districts:
 * 1. White House Precinct: White House, Eisenhower Executive Office Bldg (17th St), U.S. Treasury (15th St)
 * 2. Real Federal Triangle Wedge (15th St -> 6th St, bounded by Constitution Ave & Pennsylvania Ave NW):
 *    - Herbert C. Hoover Commerce Bldg (6 interior courtyards!)
 *    - Ronald Reagan Bldg & Woodrow Wilson Plaza
 *    - EPA / Andrew W. Mellon Auditorium
 *    - Old Post Office Pavilion & Romanesque Clock Tower
 *    - IRS Bldg (4 interior courtyards!)
 *    - Robert F. Kennedy Dept. of Justice (Great Court!)
 *    - National Archives (Classical portico)
 *    - Federal Trade Commission (Apex Wedge!)
 * 3. National Mall Smithsonian Museum Row (hugging Constitution Ave & Independence Ave!):
 *    - NMAAHC (3-tier bronze corona), American History, Natural History (domed), National Gallery
 *    - Freer/Sackler, Smithsonian Castle (red-sandstone towers!), Hirshhorn (cylindrical ring), Air & Space
 * 4. South of Independence Ave: USDA South (multi-courtyard comb!), Forrestal (DOE), FAA, HUD & L'Enfant SW Grid
 * 5. U.S. Capitol Hill: Capitol Dome & Wings + Senate & House Office Courtyard Blocks
 * 6. Dense Street-Hugging Perimeter Courtyard Blocks across Downtown NW, Penn Quarter & Foggy Bottom
 */
export function buildCityGridAndLandmarks(scene) {
  const group = new THREE.Group();
  group.name = 'WashingtonCityGrid';

  const mb = createModularCityBuilder(17910716);
  const rand = mulberry32(18001101);

  // Shared hero specialty materials (for Capitol Dome, Natural History Dome, NMAAHC Corona, Hirshhorn)
  const whiteMarbleMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f4f0e6'),
      roughness: 0.82,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.28 }
  );
  const domeStoneMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eae5d8'),
      roughness: 0.8,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.25 }
  );
  const copperDomeMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7ca398'),
      roughness: 0.72,
      metalness: 0.14,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.28 }
  );
  const bronzeCoronaMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e6447'),
      roughness: 0.76,
      metalness: 0.18,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.9, threshold: 0.42 }
  );
  const castleBrickMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#a45a4a'),
      roughness: 0.86,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.92, threshold: 0.35 }
  );
  const hirshhornMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cec7b8'),
      roughness: 0.86,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.95, threshold: 0.42 }
  );

  // =========================================================================
  // 1. WHITE HOUSE PRECINCT (White House + EEOB + U.S. Treasury)
  // =========================================================================
  // 1a. The White House at (0, y, -86) with modular punched windows + iconic South Portico
  mb.addWing({ x: 0, z: -86, w: 14.4, d: 8.6, h: 4.9, floors: 3, tone: 4, litBias: 0.82, hasPenthouse: false });
  mb.addWing({ x: -13.4, z: -85.5, w: 6.4, d: 5.8, h: 3.1, floors: 2, tone: 4, litBias: 0.78, hasPenthouse: false }); // West Wing
  mb.addWing({ x: 13.4, z: -85.5, w: 6.4, d: 5.8, h: 3.1, floors: 2, tone: 4, litBias: 0.72, hasPenthouse: false }); // East Wing
  mb.addWing({ x: -8.6, z: -85.5, w: 3.6, d: 2.4, h: 2.3, floors: 1, tone: 4, litBias: 0.6, hasPenthouse: false });
  mb.addWing({ x: 8.6, z: -85.5, w: 3.6, d: 2.4, h: 2.3, floors: 1, tone: 4, litBias: 0.6, hasPenthouse: false });

  // White House Semicircular South Portico facing Washington Monument
  const whY = getGroundHeight(0, -86);
  const whPortico = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 4.6, 12), whiteMarbleMat);
  whPortico.position.set(0, whY + 2.3, -81.5);
  whPortico.castShadow = true;
  group.add(whPortico);

  // 1b. Eisenhower Executive Office Building (EEOB) — Massive French Second Empire block hugging 17th St!
  // x: -46.5 .. -29.2, z: -109 .. -67
  mb.addCourtyardBlock({
    x0: -46.8,
    x1: -29.2,
    z0: -109.5,
    z1: -67.5,
    h: 6.4,
    floors: 4,
    wingDepth: 4.5,
    tone: 2,
    crossBarsZ: 1,
    litBias: 0.72,
    columnFace: 'e',
  });

  // 1c. U.S. Treasury Building — Massive Greek Revival double-courtyard block hugging 15th St!
  // x: +25.2 .. +42.8, z: -109.5 .. -79.5 (north of Penn Ave start)
  mb.addCourtyardBlock({
    x0: 25.2,
    x1: 42.8,
    z0: -109.5,
    z1: -79.0,
    h: 6.0,
    floors: 4,
    wingDepth: 4.4,
    tone: 0,
    crossBarsZ: 1,
    litBias: 0.68,
    columnFace: 'w',
  });

  // =========================================================================
  // 2. REAL FEDERAL TRIANGLE WEDGE (15th St -> 6th St, Constitution -> Penn Ave NW!)
  // =========================================================================
  // 2a. Herbert C. Hoover Building (Dept. of Commerce): 15th St (22) to 14th St (46), Const (-24) to E St (-64)!
  // Massive iconic limestone complex with 6 interior courtyards!
  mb.addCourtyardBlock({
    x0: 25.2,
    x1: 42.8,
    z0: -60.8,
    z1: -27.4,
    h: 6.2,
    floors: 4,
    wingDepth: 4.3,
    tone: 0,
    crossBarsZ: 2,
    litBias: 0.68,
    columnFace: 'w',
  });

  // 2b. Ronald Reagan Building + EPA / Andrew W. Mellon Auditorium (14th St 46 -> 12th St 72)
  // South wing hugging Constitution Ave (Mellon Auditorium + EPA wings)
  mb.addCourtyardBlock({
    x0: 49.2,
    x1: 68.8,
    z0: -49.5,
    z1: -27.4,
    h: 6.1,
    floors: 4,
    wingDepth: 4.4,
    tone: 0,
    crossBarsX: 1,
    litBias: 0.74,
    columnFace: 's',
  });
  // Angled north wing hugging Pennsylvania Ave NW!
  const pennAngle = -Math.atan2(-24 - -76, 158 - 22);
  mb.addWing({
    x: 56.5,
    z: getPennAveZ(56.5) + 6.4,
    w: 14.0,
    d: 5.2,
    h: 6.0,
    floors: 4,
    rotY: pennAngle,
    tone: 0,
    litBias: 0.72,
  });

  // 2c. Old Post Office Pavilion & Iconic Tall Romanesque Clock Tower (at 12th & Penn!)
  mb.addCourtyardBlock({
    x0: 66.5,
    x1: 77.5,
    z0: -52.5,
    z1: -41.5,
    h: 5.8,
    floors: 4,
    wingDepth: 3.4,
    tone: 2,
    litBias: 0.85,
  });
  // Iconic Clock Tower rising proudly above Federal Triangle!
  mb.addWing({ x: 72.0, z: -47.0, w: 3.4, d: 3.4, h: 12.6, floors: 7, tone: 2, litBias: 0.9, hasPenthouse: false });
  const opoY = getGroundHeight(72.0, -47.0);
  const opoSpire = new THREE.Mesh(new THREE.ConeGeometry(2.35, 3.8, 4), domeStoneMat);
  opoSpire.rotation.y = Math.PI / 4;
  opoSpire.position.set(72.0, opoY + 14.8, -47.0);
  opoSpire.castShadow = true;
  group.add(opoSpire);

  // 2d. Internal Revenue Service (IRS) Building (12th St 72 -> 10th St 96, hugging Constitution Ave!)
  mb.addCourtyardBlock({
    x0: 75.2,
    x1: 92.8,
    z0: -46.8,
    z1: -27.4,
    h: 6.0,
    floors: 4,
    wingDepth: 4.2,
    tone: 0,
    crossBarsX: 1,
    crossBarsZ: 1,
    litBias: 0.65,
    columnFace: 's',
  });

  // 2e. Robert F. Kennedy Department of Justice (10th St 96 -> 9th St 118, Great Court!)
  mb.addCourtyardBlock({
    x0: 99.2,
    x1: 114.8,
    z0: -41.2,
    z1: -27.4,
    h: 6.1,
    floors: 4,
    wingDepth: 4.1,
    tone: 0,
    litBias: 0.7,
    columnFace: 's',
  });

  // 2f. National Archives Building (9th St 118 -> 7th St 140, solid neoclassical temple!)
  mb.addWing({
    x: 129.0,
    z: -31.8,
    w: 15.6,
    d: 8.6,
    h: 6.2,
    floors: 4,
    tone: 4,
    litBias: 0.6,
    columnFace: 's',
  });

  // 2g. Federal Trade Commission Apex Wedge (east of 7th St, pointing into Penn/Const apex!)
  mb.addWing({
    x: 146.5,
    z: -29.2,
    w: 9.2,
    d: 4.8,
    h: 5.4,
    floors: 3,
    rotY: pennAngle * 0.5,
    tone: 0,
    litBias: 0.65,
  });

  // =========================================================================
  // 3. REAL NATIONAL MALL SMITHSONIAN MUSEUM ROW (Hugging Const Ave & Indep Ave!)
  // =========================================================================
  // --- NORTH MALL ROW (between Constitution Ave z=-24 and Madison Dr z=-10) ---
  // 3a. NMAAHC (African American History & Culture) at x=31, z=-16.8 — Iconic 3-tier bronze corona!
  const nmaahc = new THREE.Group();
  const nmY = getGroundHeight(31, -16.8);
  nmaahc.position.set(31, nmY, -16.8);
  const nBase = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.0, 8.8), whiteMarbleMat);
  nBase.position.y = 0.5;
  nBase.castShadow = true;
  nmaahc.add(nBase);
  for (const t of [
    { top: 8.8, bot: 7.4, h: 1.55, y: 1.78 },
    { top: 9.6, bot: 8.1, h: 1.55, y: 3.33 },
    { top: 10.4, bot: 8.8, h: 1.55, y: 4.88 },
  ]) {
    const tier = new THREE.Mesh(
      new THREE.CylinderGeometry(t.top / Math.SQRT2, t.bot / Math.SQRT2, t.h, 4, 1),
      bronzeCoronaMat
    );
    tier.rotation.y = Math.PI / 4;
    tier.position.y = t.y;
    tier.castShadow = true;
    tier.receiveShadow = true;
    nmaahc.add(tier);
  }
  group.add(nmaahc);

  // 3b. National Museum of American History (x: 49..69, z: -20.6..-12.6)
  mb.addWing({ x: 59.0, z: -16.6, w: 19.6, d: 8.2, h: 5.1, floors: 3, tone: 4, litBias: 0.55 });

  // 3c. National Museum of Natural History (x: 75..93, z: -20.6..-12.6) — Iconic Green Dome!
  mb.addWing({ x: 84.0, z: -16.6, w: 18.2, d: 8.2, h: 5.2, floors: 3, tone: 0, litBias: 0.6, columnFace: 's', hasPenthouse: false });
  const nhY = getGroundHeight(84.0, -16.6);
  const nhDrum = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.3, 1.8, 12), domeStoneMat);
  nhDrum.position.set(84.0, nhY + 6.1, -16.6);
  nhDrum.castShadow = true;
  group.add(nhDrum);
  const nhDome = new THREE.Mesh(
    new THREE.SphereGeometry(3.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    copperDomeMat
  );
  nhDome.position.set(84.0, nhY + 6.95, -16.6);
  nhDome.castShadow = true;
  group.add(nhDome);

  // 3d. National Gallery of Art (West Classical + East Modernist Wing, x: 100..136)
  mb.addWing({ x: 112.0, z: -16.6, w: 22.0, d: 8.4, h: 5.0, floors: 3, tone: 4, litBias: 0.52, columnFace: 's', hasPenthouse: false });
  const ngY = getGroundHeight(112.0, -16.6);
  const ngDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2),
    domeStoneMat
  );
  ngDome.position.set(112.0, ngY + 5.3, -16.6);
  ngDome.castShadow = true;
  group.add(ngDome);
  mb.addWing({ x: 131.5, z: -16.6, w: 11.5, d: 7.6, h: 4.8, floors: 3, tone: 4, litBias: 0.58 });

  // --- SOUTH MALL ROW (between Jefferson Dr z=+10 and Independence Ave z=+24) ---
  // 3e. Freer Gallery & Smithsonian Castle (Red Sandstone Gothic Towers at x=60, z=+16.6!)
  mb.addWing({ x: 58.0, z: 16.6, w: 16.0, d: 6.4, h: 4.3, floors: 3, tone: 3, litBias: 0.65, hasPenthouse: false });
  const casY = getGroundHeight(58.0, 16.6);
  for (const [tx, tz, th] of [
    [54.5, 14.5, 7.6],
    [61.5, 14.5, 8.8],
    [58.0, 18.2, 6.8],
  ]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.8, th, 1.8), castleBrickMat);
    tower.position.set(tx, casY + th * 0.5, tz);
    tower.castShadow = true;
    group.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.2, 4), castleBrickMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(tx, casY + th + 1.1, tz);
    spire.castShadow = true;
    group.add(spire);
  }

  // 3f. Hirshhorn Museum (Iconic Hollow Cylinder at x=84, z=+16.6!)
  const hirshY = getGroundHeight(84, 16.6);
  const hirsh = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 4.4, 20), hirshhornMat);
  hirsh.position.set(84, hirshY + 2.5, 16.6);
  hirsh.castShadow = true;
  hirsh.receiveShadow = true;
  group.add(hirsh);

  // 3g. National Air & Space Museum (x: 100..124, z: +16.6)
  mb.addWing({ x: 112.0, z: 16.6, w: 23.0, d: 8.2, h: 4.9, floors: 3, tone: 0, litBias: 0.72 });

  // 3h. National Museum of the American Indian (x: 131.5, z: +16.6)
  mb.addWing({ x: 131.5, z: 16.6, w: 11.2, d: 7.8, h: 4.7, floors: 3, tone: 1, litBias: 0.62 });

  // =========================================================================
  // 4. U.S. CAPITOL BUILDING (East End at x = 174, z = 0) + CAPITOL OFFICE BLOCKS
  // =========================================================================
  const capitol = new THREE.Group();
  const capY = getGroundHeight(174, 0);
  capitol.position.set(174, capY, 0);

  const capTerrace = new THREE.Mesh(new THREE.BoxGeometry(20, 1.5, 38), domeStoneMat);
  capTerrace.position.y = 0.75;
  capTerrace.castShadow = true;
  capTerrace.receiveShadow = true;
  capitol.add(capTerrace);

  // Capitol Wings with modular punched windows!
  mb.addWing({ x: 174, z: 0, w: 13.5, d: 14.8, h: 5.4, floors: 3, tone: 4, litBias: 0.8, hasPenthouse: false, baseY: capY + 1.5 });
  mb.addWing({ x: 174.5, z: -14.8, w: 13.0, d: 9.6, h: 5.0, floors: 3, tone: 4, litBias: 0.78, hasPenthouse: false, baseY: capY + 1.5 });
  mb.addWing({ x: 174.5, z: 14.8, w: 13.0, d: 9.6, h: 5.0, floors: 3, tone: 4, litBias: 0.78, hasPenthouse: false, baseY: capY + 1.5 });
  mb.addWing({ x: 174, z: -9.5, w: 8.5, d: 5.8, h: 4.4, floors: 3, tone: 4, litBias: 0.7, hasPenthouse: false, baseY: capY + 1.5 });
  mb.addWing({ x: 174, z: 9.5, w: 8.5, d: 5.8, h: 4.4, floors: 3, tone: 4, litBias: 0.7, hasPenthouse: false, baseY: capY + 1.5 });

  // Multi-Tiered Capitol Dome!
  const drum1 = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.4, 3.4, 16), whiteMarbleMat);
  drum1.position.y = 8.4;
  drum1.castShadow = true;
  capitol.add(drum1);
  const drum2 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 2.2, 16), domeStoneMat);
  drum2.position.y = 11.1;
  drum2.castShadow = true;
  capitol.add(drum2);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4.25, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    whiteMarbleMat
  );
  dome.position.y = 12.1;
  dome.castShadow = true;
  capitol.add(dome);
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 2.3, 10), whiteMarbleMat);
  cupola.position.y = 17.0;
  cupola.castShadow = true;
  capitol.add(cupola);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.7, 8), domeStoneMat);
  spire.position.y = 18.95;
  capitol.add(spire);
  group.add(capitol);

  // =========================================================================
  // 5. SOUTH OF INDEPENDENCE AVE: USDA SOUTH COMB, FORRESTAL, FAA & SW FEDERAL GRID
  // =========================================================================
  // 5a. USDA South Building (14th to 12th St, Independence Ave z=24 to C St z=54) — Iconic 5-courtyard comb!
  mb.addCourtyardBlock({
    x0: 49.2,
    x1: 68.8,
    z0: 27.4,
    z1: 50.8,
    h: 5.8,
    floors: 4,
    wingDepth: 3.8,
    tone: 0,
    crossBarsX: 2,
    crossBarsZ: 1,
    litBias: 0.65,
    columnFace: 'n',
  });
  // Bureau of Engraving & USDA Whitten Bldg west of 14th St (x: 25.2..42.8, z: 27.4..48)
  mb.addCourtyardBlock({
    x0: 25.2,
    x1: 42.8,
    z0: 27.4,
    z1: 48.0,
    h: 5.4,
    floors: 4,
    wingDepth: 4.0,
    tone: 0,
    crossBarsZ: 1,
    litBias: 0.62,
  });
  // 5b. Forrestal Building (Dept of Energy, 12th to 10th St)
  mb.addCourtyardBlock({
    x0: 75.2,
    x1: 92.8,
    z0: 27.4,
    z1: 50.8,
    h: 6.2,
    floors: 4,
    wingDepth: 4.5,
    tone: 2,
    crossBarsX: 1,
    litBias: 0.72,
  });
  // 5c. FAA / Dept of Education / HHS Federal Courtyard Blocks (10th -> 3rd St, z: 27.4..50.8)
  mb.addCourtyardBlock({ x0: 99.2, x1: 114.8, z0: 27.4, z1: 50.8, h: 5.9, floors: 4, wingDepth: 4.2, tone: 0, litBias: 0.66 });
  mb.addCourtyardBlock({ x0: 121.2, x1: 136.8, z0: 27.4, z1: 50.8, h: 6.0, floors: 4, wingDepth: 4.2, tone: 2, litBias: 0.68 });
  mb.addCourtyardBlock({ x0: 143.2, x1: 154.8, z0: 27.4, z1: 50.8, h: 5.6, floors: 4, wingDepth: 3.8, tone: 1, litBias: 0.64 });

  // =========================================================================
  // 6. DENSE STREET-HUGGING D.C. URBAN GRID BLOCKS!
  //    Fills EVERY block tightly flush to the sidewalks (zero floating gaps!)
  //    covering Downtown NW, Penn Quarter, Foggy Bottom, Capitol Hill & SW Federal!
  // =========================================================================
  const xBlocks = [
    [-126, -107.2],
    [-100.8, -79.2],
    [-72.8, -53.2],
    [-46.8, -29.2],
    [-22.8, 18.8],
    [25.2, 42.8],
    [49.2, 68.8],
    [75.2, 92.8],
    [99.2, 114.8],
    [121.2, 136.8],
    [143.2, 154.8],
    [161.2, 190.8],
    [197.2, 218.0],
  ];

  const zBlocks = [
    [-190, -169.2],
    [-162.8, -143.2],
    [-136.8, -117.2],
    [-110.8, -93.2],
    [-86.8, -67.2],
    [-60.8, -27.4],
    [27.4, 50.8],
    [57.2, 76.8],
    [83.2, 104.8],
    [111.2, 132.8],
    [139.2, 164.0],
  ];

  for (const [x0, x1] of xBlocks) {
    for (const [z0, z1] of zBlocks) {
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;

      // Skip already hand-crafted landmarks & parks!
      // White House / Ellipse / Lafayette Square
      if (Math.abs(cx) < 22 && cz > -114 && cz < -24) continue;
      // EEOB & Treasury
      if (cz > -111 && cz < -65 && ((cx > -48 && cx < -28) || (cx > 24 && cx < 44))) continue;
      // Federal Triangle (custom hand-built above!)
      if (cz > -62 && cz < -26 && cx > 24 && cx < 156) continue;
      // South of Independence Row 1 (USDA / Forrestal / FAA hand-built above!)
      if (cz > 26 && cz < 52 && cx > 24 && cx < 156) continue;
      // West Potomac Park / Tidal Basin / Monument Grounds
      if (cz > 24 && cx < 46) continue;
      if (isWaterAt(cx, cz, 3.5)) continue;
      // Capitol Hill immediate plaza
      if (Math.hypot(cx - 174, cz) < 26) continue;

      const blockW = x1 - x0;
      const blockD = z1 - z0;

      // Check if a Baroque diagonal avenue or traffic circle slices through this block
      const diagHitsCenter = isNearDiagonalOrCircle(cx, cz, 3.5);

      if (!diagHitsCenter && !isNearDiagonalOrCircle(x0 + 2, z0 + 2, 1.5) && !isNearDiagonalOrCircle(x1 - 2, z1 - 2, 1.5)) {
        // FULL STREET-HUGGING PERIMETER COURTYARD BLOCK!
        // Washington D.C. real blocks are tight continuous perimeter streetwalls right on the sidewalk!
        const height = 5.4 + rand() * 3.2; // D.C. Height Act dense 4-6 story skyline!
        const floors = Math.max(3, Math.round(height / 1.45));
        const tonePool = cz < -114 ? [1, 2, 0, 3] : cz > 54 ? [0, 2, 1] : [0, 1, 2, 3];
        const tone = tonePool[Math.floor(rand() * tonePool.length)];
        const wingD = Math.min(4.6, blockW * 0.3, blockD * 0.3);

        // Sometimes split a very wide block into two tightly abutting side-by-side courtyard buildings
        if (blockW > 28) {
          const midX = (x0 + x1) * 0.5;
          mb.addCourtyardBlock({
            x0,
            x1: midX - 0.5,
            z0,
            z1,
            h: height,
            floors,
            wingDepth: wingD,
            tone,
            litBias: 0.68,
          });
          mb.addCourtyardBlock({
            x0: midX + 0.5,
            x1,
            z0,
            z1,
            h: 5.0 + rand() * 3.0,
            floors: Math.max(3, Math.round(height / 1.45)),
            wingDepth: wingD,
            tone: tonePool[(Math.floor(rand() * tonePool.length) + 1) % tonePool.length],
            litBias: 0.65,
          });
        } else {
          mb.addCourtyardBlock({
            x0,
            x1,
            z0,
            z1,
            h: height,
            floors,
            wingDepth: wingD,
            tone,
            crossBarsX: blockW > 20 && rand() < 0.35 ? 1 : 0,
            litBias: 0.68,
          });
        }
      } else {
        // DIAGONAL-SLICED BLOCK: Fill clean tight sub-parcels right up to the diagonal avenue & circles!
        const subX = 2;
        const subZ = 2;
        const sw = blockW / subX;
        const sd = blockD / subZ;
        for (let ix = 0; ix < subX; ix++) {
          for (let iz = 0; iz < subZ; iz++) {
            const px = x0 + (ix + 0.5) * sw;
            const pz = z0 + (iz + 0.5) * sd;
            if (isNearDiagonalOrCircle(px, pz, Math.min(sw, sd) * 0.44)) continue;
            if (isWaterAt(px, pz, 2.5)) continue;
            const bh = 4.8 + rand() * 3.4;
            const tone = Math.floor(rand() * 4);
            mb.addWing({
              x: px,
              z: pz,
              w: sw - 0.8,
              d: sd - 0.8,
              h: bh,
              floors: Math.max(3, Math.round(bh / 1.45)),
              tone,
              litBias: 0.7,
            });
          }
        }
      }
    }
  }

  // Bake all modular wings, 3D punched window bays, glowing interiors & roof snow caps into InstancedMeshes!
  const modularSystem = mb.build(group);

  // =========================================================================
  // 7. MINIATURE D.C. AVENUE TRAFFIC (Gliding smoothly along the street grid!)
  // =========================================================================
  const trafficLanes = [
    { a: [-140, -23.1], b: [196, -23.1], count: 7 }, // Constitution Ave EB
    { a: [196, -24.9], b: [-140, -24.9], count: 7 }, // Constitution Ave WB
    { a: [26, 23.1], b: [196, 23.1], count: 5 }, // Independence Ave EB
    { a: [196, 24.9], b: [26, 24.9], count: 5 }, // Independence Ave WB
    { a: [21.1, -165], b: [21.1, 48], count: 5 }, // 15th St SB
    { a: [22.9, 48], b: [22.9, -165], count: 5 }, // 15th St NB
    { a: [45.1, -165], b: [45.1, 130], count: 5 }, // 14th St SB
    { a: [24, -75.2], b: [154, -25.2], count: 5 }, // Pennsylvania Ave NW!
    { a: [-135, -139.1], b: [190, -139.1], count: 5 }, // K St NW
    { a: [190, -114.9], b: [-135, -114.9], count: 4 }, // H St NW
  ];

  const carPalette = ['#e56b5d', '#f2c96b', '#5d8eb8', '#e6e2d8', '#6ca684', '#505866'];
  const cars = [];
  for (const lane of trafficLanes) {
    const dx = lane.b[0] - lane.a[0];
    const dz = lane.b[1] - lane.a[1];
    const ang = Math.atan2(dx, dz);
    for (let i = 0; i < lane.count; i++) {
      cars.push({
        ax: lane.a[0],
        az: lane.a[1],
        bx: lane.b[0],
        bz: lane.b[1],
        t: (i / lane.count + rand() * 0.14) % 1,
        speed: 0.015 + rand() * 0.011,
        ang,
        color: new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]),
      });
    }
  }

  const carGeo = new THREE.BoxGeometry(0.95, 0.56, 1.85);
  const carMat = applySnowCoating(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.55,
      flatShading: true,
    }),
    { pattern: 'roof', coverage: 0.6, threshold: 0.65 }
  );
  const carInst = new THREE.InstancedMesh(carGeo, carMat, cars.length);
  carInst.castShadow = true;
  for (let i = 0; i < cars.length; i++) {
    carInst.setColorAt(i, cars[i].color);
  }
  carInst.instanceColor.needsUpdate = true;
  group.add(carInst);

  const dummy = new THREE.Object3D();
  scene.add(group);

  return {
    group,
    stats: modularSystem.stats,
    update(dt, seasonState) {
      const dusk = seasonState.weights[2];

      whiteMarbleMat.color.copy(seasonState.marbleCap).lerp(new THREE.Color('#c8cdd8'), dusk * 0.42);
      domeStoneMat.color.copy(seasonState.marbleLower).lerp(new THREE.Color('#b6bcc9'), dusk * 0.45);
      bronzeCoronaMat.color.copy(seasonState.bronzeCorona).lerp(new THREE.Color('#614b4a'), dusk * 0.48);
      hirshhornMat.color.copy(seasonState.curbColor).lerp(new THREE.Color('#7c8294'), dusk * 0.5);

      modularSystem.update(seasonState);

      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.t = (c.t + dt * c.speed) % 1;
        const x = c.ax + (c.bx - c.ax) * c.t;
        const z = c.az + (c.bz - c.az) * c.t;
        const y = getGroundHeight(x, z) + 0.36;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, c.ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        carInst.setMatrixAt(i, dummy.matrix);
      }
      carInst.instanceMatrix.needsUpdate = true;
    },
  };
}
