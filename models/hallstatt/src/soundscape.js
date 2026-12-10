/**
 * ============================================================================
 * SCENE-AWARE STUDIO BGM + SUBTLE NATURAL AMBIENCE ENGINE (soundscape.js)
 * ============================================================================
 * - Plays pre-rendered studio multi-instrument seamless-loop .m4a BGM assets
 *   stored in public/audio/ (rich Guzheng/Xiao/Strings, Felt Piano/Rhodes/Strings,
 *   or Panoramic Mountain Harp/Strings/Xiao — zero repetitive beep loops!)
 * - Layers gentle, softened (low-hiss) natural & urban environmental ambience
 *   continuously modulated by Scene Profile, 4 Seasons, and 24-Hour Clock:
 *   wind breeze, rustling trees ("稀稀拉拉"), lakeside water, airy birds (day),
 *   soft crickets (night), distant muffled traffic, and very rare faint horns.
 */

export const SCENE_AUDIO_PROFILES = {
  westlake: {
    name: 'West Lake',
    bgmUrl: `${import.meta.env.BASE_URL}audio/bgm_jiangnan_guqin.m4a`,
    levels: {
      bgm: 0.56,
      wind: 0.036,
      leaves: 0.044,
      water: 0.072,
      birds: 0.17,
      traffic: 0.016,
      horn: 0.006,
      hornInterval: [55, 110],
    },
  },
  dc: {
    name: 'Washington D.C.',
    bgmUrl: `${import.meta.env.BASE_URL}audio/bgm_urban_piano.m4a`,
    levels: {
      bgm: 0.56,
      wind: 0.030,
      leaves: 0.038,
      water: 0.026,
      birds: 0.14,
      traffic: 0.036,
      horn: 0.010,
      hornInterval: [35, 72],
    },
  },
  mountain: {
    name: 'Badaling Great Wall',
    bgmUrl: `${import.meta.env.BASE_URL}audio/bgm_mountain_epic.m4a`,
    levels: {
      bgm: 0.56,
      wind: 0.052,
      leaves: 0.046,
      water: 0.0,
      birds: 0.15,
      traffic: 0.008,
      horn: 0.0,
      hornInterval: [999, 999],
    },
  },
  temple: {
    name: 'Temple of Heaven',
    bgmUrl: `${import.meta.env.BASE_URL}audio/bgm_jiangnan_guqin.m4a`,
    levels: {
      bgm: 0.56,
      wind: 0.034,
      leaves: 0.048, // lush ancient cypress groves
      water: 0.0,
      birds: 0.18,
      traffic: 0.022,
      horn: 0.007,
      hornInterval: [50, 100],
    },
  },
  campus: {
    name: 'Tsinghua University',
    bgmUrl: `${import.meta.env.BASE_URL}audio/bgm_urban_piano.m4a`,
    levels: {
      bgm: 0.56,
      wind: 0.030,
      leaves: 0.044,
      water: 0.028, // Lotus Pond & Wanquan River
      birds: 0.17,
      traffic: 0.024,
      horn: 0.007,
      hornInterval: [52, 98],
    },
  },
  hallstatt: {
    name: 'Hallstatt',
    bgmUrl: `${import.meta.env.BASE_URL}audio/bgm_urban_piano.m4a`,
    levels: {
      bgm: 0.56,
      wind: 0.044,   // crisp Alpine valley breeze
      leaves: 0.038, // spruce & larch rustle
      water: 0.068,  // gentle Hallstätter See lapping shore
      birds: 0.16,   // Alpine songbirds
      traffic: 0.006,
      horn: 0.0,
      hornInterval: [999, 999],
    },
  },
};

function createPinkNoiseBuffer(ctx, seconds = 7) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.05;
      b6 = w * 0.115926;
    }
  }
  return buf;
}

function createBrownNoiseBuffer(ctx, seconds = 7) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      out[i] = last * 1.8;
    }
  }
  return buf;
}

function createSoftHallImpulse(ctx, duration = 2.8, decay = 2.4) {
  const len = Math.floor(ctx.sampleRate * duration);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, decay) * Math.min(1, i / (ctx.sampleRate * 0.035));
      data[i] = (Math.random() * 2 - 1) * env * 0.42;
    }
  }
  return buf;
}

export function createDioramaSoundscape(profileKey = 'westlake') {
  const profile = SCENE_AUDIO_PROFILES[profileKey] || SCENE_AUDIO_PROFILES.westlake;

  let ctx = null;
  let masterGain = null;
  let bgmBus = null;
  let bgmToneFilter = null;
  let ambienceBus = null;
  let reverbNode = null;

  let windGain = null, windFilter = null;
  let leavesGain = null, leavesFilter = null;
  let waterGain = null, waterFilter = null;
  let trafficGain = null;
  let cachedPinkBuf = null;
  let bgmStarted = false;

  let isReady = false;
  let isEnabled = true;
  let bgmEnabled = true;
  let ambienceEnabled = true;

  let nextBirdAt = 2.0;
  let nextCricketAt = 2.4;
  let nextCarPassAt = 5.5;
  let nextHornAt = 25 + Math.random() * 25;

  const currentEnv = { night: 0, spring: 1, summer: 0, autumn: 0, winter: 0 };

  function makeLoopedNoise(buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(0, Math.random() * 2.5);
    return src;
  }

  async function loadAndPlayBgm() {
    if (bgmStarted || !ctx || !bgmBus) return;
    bgmStarted = true;
    try {
      const resp = await fetch(profile.bgmUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const arrBuf = await resp.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrBuf);
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.loop = true;
      src.connect(bgmToneFilter);
      src.start(0);
    } catch (err) {
      console.warn('BGM asset load skipped:', profile.bgmUrl, err);
    }
  }

  function initAudioGraph() {
    if (isReady) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.knee.value = 18;
    comp.ratio.value = 2.8;
    comp.attack.value = 0.025;
    comp.release.value = 0.3;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(comp);
    comp.connect(ctx.destination);

    // Subtle airy distance reverb for birds & distant horns
    reverbNode = ctx.createConvolver();
    reverbNode.buffer = createSoftHallImpulse(ctx, 2.8, 2.4);
    const reverbLp = ctx.createBiquadFilter();
    reverbLp.type = 'lowpass';
    reverbLp.frequency.value = 3200;
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.42;
    reverbNode.connect(reverbLp);
    reverbLp.connect(reverbGain);
    reverbGain.connect(masterGain);

    // Studio BGM Bus (warm gentle lowpass warms softly at night!)
    bgmToneFilter = ctx.createBiquadFilter();
    bgmToneFilter.type = 'lowpass';
    bgmToneFilter.frequency.value = 12000;
    bgmBus = ctx.createGain();
    bgmBus.gain.value = bgmEnabled ? profile.levels.bgm : 0.0001;
    bgmToneFilter.connect(bgmBus);
    bgmBus.connect(masterGain);

    // Softened Low-Hiss Environmental Ambience Bus
    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = ambienceEnabled ? 1.0 : 0.0001;
    ambienceBus.connect(masterGain);

    const pinkBuf = createPinkNoiseBuffer(ctx, 7);
    cachedPinkBuf = pinkBuf;
    const brownBuf = createBrownNoiseBuffer(ctx, 7);

    // 1. Soft Breeze (weakened, warm muffled low-mid air — zero harsh hiss!)
    const windSrc = makeLoopedNoise(pinkBuf);
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 240;
    windFilter.Q.value = 1.0;
    windGain = ctx.createGain();
    windGain.gain.value = profile.levels.wind;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ambienceBus);

    // 2. Soft Tree Foliage Rustling ("稀稀拉拉" gentle intermittent breeze rustle)
    const leafSrc = makeLoopedNoise(pinkBuf);
    const leafLp = ctx.createBiquadFilter();
    leafLp.type = 'lowpass';
    leafLp.frequency.value = 3200; // trims piercing high hiss!
    leavesFilter = ctx.createBiquadFilter();
    leavesFilter.type = 'bandpass';
    leavesFilter.frequency.value = 1850;
    leavesFilter.Q.value = 1.6;
    leavesGain = ctx.createGain();
    leavesGain.gain.value = profile.levels.leaves * 0.3;
    leafSrc.connect(leafLp);
    leafLp.connect(leavesFilter);
    leavesFilter.connect(leavesGain);
    leavesGain.connect(ambienceBus);

    // 3. Soft Lapping Water (only where water > 0, warm low-passed swell!)
    const waterSrc = makeLoopedNoise(pinkBuf);
    waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 420;
    waterFilter.Q.value = 0.65;
    waterGain = ctx.createGain();
    waterGain.gain.value = profile.levels.water;
    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(ambienceBus);

    // 4. Ultra-Soft Distant Traffic Hum (muffled deep brown noise)
    const trafSrc = makeLoopedNoise(brownBuf);
    const trafFilter = ctx.createBiquadFilter();
    trafFilter.type = 'lowpass';
    trafFilter.frequency.value = 175;
    trafficGain = ctx.createGain();
    trafficGain.gain.value = profile.levels.traffic;
    trafSrc.connect(trafFilter);
    trafFilter.connect(trafficGain);
    trafficGain.connect(ambienceBus);

    isReady = true;
    const now = ctx.currentTime;
    nextBirdAt = now + 2.2;
    nextCricketAt = now + 2.8;
    nextCarPassAt = now + 7.0;
    nextHornAt = now + 24 + Math.random() * 24;

    if (isEnabled) {
      masterGain.gain.setTargetAtTime(0.92, now, 0.8);
    }
    loadAndPlayBgm();
  }

  function triggerBirdChirp(now) {
    if (!ambienceEnabled || !isEnabled || currentEnv.night > 0.62) return;
    const birdLvl = profile.levels.birds * (1 - currentEnv.night * 1.35) * (1 - currentEnv.winter * 0.55);
    if (birdLvl <= 0.01) return;

    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() - 0.5) * 1.4;
    const birdBus = ctx.createGain();
    birdBus.gain.value = birdLvl * (0.24 + Math.random() * 0.28);
    birdBus.connect(pan);
    pan.connect(ambienceBus);
    pan.connect(reverbNode);

    const style = Math.random();
    if (style < 0.25) {
      for (let s = 0; s < 2; s++) {
        const t0 = now + s * 0.34;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const f0 = 540 - s * 75 + Math.random() * 40;
        osc.frequency.setValueAtTime(f0 * 0.94, t0);
        osc.frequency.exponentialRampToValueAtTime(f0, t0 + 0.06);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.88, t0 + 0.24);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.24, t0 + 0.045);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
        osc.connect(g); g.connect(birdBus);
        osc.start(t0); osc.stop(t0 + 0.28);
      }
    } else {
      const syllables = 2 + Math.floor(Math.random() * 3);
      const baseF = 2450 + Math.random() * 1350;
      let t = now;
      for (let s = 0; s < syllables; s++) {
        const dur = 0.075 + Math.random() * 0.07;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const fStart = baseF * (0.88 + Math.random() * 0.22);
        const fPeak = fStart * (1.12 + Math.random() * 0.20);
        const fEnd = fStart * (0.92 + Math.random() * 0.14);
        osc.frequency.setValueAtTime(fStart, t);
        osc.frequency.exponentialRampToValueAtTime(fPeak, t + dur * 0.42);
        osc.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.16, t + dur * 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g); g.connect(birdBus);
        osc.start(t); osc.stop(t + dur + 0.02);
        t += dur + 0.05 + Math.random() * 0.06;
      }
    }
  }

  function triggerEveningCricket(now) {
    if (!ambienceEnabled || !isEnabled || currentEnv.night < 0.35 || currentEnv.winter > 0.45) return;
    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() - 0.5) * 1.3;
    const gBus = ctx.createGain();
    gBus.gain.value = 0.018 * currentEnv.night * (1 - currentEnv.winter);
    gBus.connect(pan);
    pan.connect(ambienceBus);

    const pulses = 3 + Math.floor(Math.random() * 3);
    const freq = 4050 + Math.random() * 420;
    for (let i = 0; i < pulses; i++) {
      const t0 = now + i * 0.062;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(1.0, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048);
      osc.connect(g); g.connect(gBus);
      osc.start(t0); osc.stop(t0 + 0.055);
    }
  }

  function triggerPassingCar(now) {
    if (!ambienceEnabled || !isEnabled || profile.levels.traffic < 0.015 || !cachedPinkBuf) return;
    const dur = 4.6 + Math.random() * 3.0;
    const src = ctx.createBufferSource();
    src.buffer = cachedPinkBuf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(210, now);
    filter.frequency.linearRampToValueAtTime(340, now + dur * 0.48);
    filter.frequency.linearRampToValueAtTime(180, now + dur);
    filter.Q.value = 1.25;

    const env = ctx.createGain();
    const peak = profile.levels.traffic * (0.28 - currentEnv.night * 0.12);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.002, peak), now + dur * 0.48);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const pan = ctx.createStereoPanner();
    const dir = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(-dir * 0.85, now);
    pan.pan.linearRampToValueAtTime(dir * 0.85, now + dur);

    src.connect(filter); filter.connect(env); env.connect(pan); pan.connect(ambienceBus);
    src.start(now); src.stop(now + dur + 0.1);
  }

  function triggerDistantHorn(now) {
    if (!ambienceEnabled || !isEnabled || currentEnv.night > 0.78 || profile.levels.horn <= 0.001) return;

    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() - 0.5) * 1.4;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 820;
    filter.Q.value = 0.8;

    const hornBus = ctx.createGain();
    hornBus.gain.value = profile.levels.horn * (0.75 + Math.random() * 0.45);
    filter.connect(hornBus);
    hornBus.connect(pan);
    pan.connect(ambienceBus);
    pan.connect(reverbNode);

    const roots = [370, 415, 440, 466];
    const f1 = roots[Math.floor(Math.random() * roots.length)];
    const f2 = f1 * 1.258;
    const taps = Math.random() < 0.35 ? 2 : 1;

    for (let t = 0; t < taps; t++) {
      const t0 = now + t * 0.24;
      const dur = taps === 2 ? 0.13 : 0.26;
      for (const freq of [f1, f2]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.28, t0 + 0.025);
        g.gain.setValueAtTime(0.24, t0 + dur - 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g); g.connect(filter);
        osc.start(t0); osc.stop(t0 + dur + 0.04);
      }
    }
  }

  function unlock() {
    if (!isReady) initAudioGraph();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function setEnabled(enabled) {
    isEnabled = enabled;
    if (enabled) unlock();
    if (isReady && masterGain) {
      masterGain.gain.setTargetAtTime(enabled ? 0.92 : 0.0001, ctx.currentTime, 0.22);
    }
  }

  function setBgmEnabled(enabled) {
    bgmEnabled = enabled;
    if (isReady && bgmBus) {
      bgmBus.gain.setTargetAtTime(enabled ? profile.levels.bgm : 0.0001, ctx.currentTime, 0.35);
    }
  }

  function setAmbienceEnabled(enabled) {
    ambienceEnabled = enabled;
    if (isReady && ambienceBus) {
      ambienceBus.gain.setTargetAtTime(enabled ? 1.0 : 0.0001, ctx.currentTime, 0.35);
    }
  }

  function update(elapsed, state) {
    if (!isReady || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    currentEnv.night = state.nightFactor ?? 0;
    currentEnv.spring = state.weights?.[0] ?? 1;
    currentEnv.summer = state.weights?.[1] ?? 0;
    currentEnv.autumn = state.weights?.[2] ?? 0;
    currentEnv.winter = state.weights?.[3] ?? 0;

    // Warm the BGM slightly at night for cozy evening mood
    bgmToneFilter.frequency.setTargetAtTime(12500 - currentEnv.night * 7200, now, 0.5);

    // Softened breeze
    const windSwell = 0.55 + 0.45 * Math.sin(elapsed * 0.24) + 0.14 * Math.cos(elapsed * 0.51);
    const winterBoost = 1 + currentEnv.winter * 0.24 + currentEnv.autumn * 0.10;
    windFilter.frequency.setTargetAtTime(200 + windSwell * 140, now, 0.25);
    windGain.gain.setTargetAtTime(profile.levels.wind * windSwell * winterBoost, now, 0.25);

    // Subtle intermittent tree leaves rustling ("稀稀拉拉" — stays quiet between gusts!)
    const gustA = Math.pow(Math.max(0, Math.sin(elapsed * 0.44 + 0.8)), 1.7);
    const gustB = Math.pow(Math.max(0, Math.sin(elapsed * 0.82 + 2.4)), 1.8) * 0.55;
    const leafSwell = 0.12 + (gustA * 0.72 + gustB) * (1 - currentEnv.winter * 0.48);
    leavesFilter.frequency.setTargetAtTime(1650 + gustA * 560, now, 0.18);
    leavesGain.gain.setTargetAtTime(profile.levels.leaves * leafSwell, now, 0.18);

    // Soft shoreline water swell (zero if scene has no major water)
    if (profile.levels.water > 0.001) {
      const wave1 = 0.5 + 0.5 * Math.sin(elapsed * 1.15);
      const wave2 = 0.5 + 0.5 * Math.sin(elapsed * 0.68 + 1.7);
      const waterSwell = 0.48 + 0.52 * (wave1 * 0.65 + wave2 * 0.35);
      const iceQuiet = 1 - currentEnv.winter * 0.45;
      waterFilter.frequency.setTargetAtTime(300 + waterSwell * 260, now, 0.16);
      waterGain.gain.setTargetAtTime(profile.levels.water * waterSwell * iceQuiet, now, 0.16);
    }

    // Soft distant traffic hum
    trafficGain.gain.setTargetAtTime(profile.levels.traffic * (1 - currentEnv.night * 0.45), now, 0.4);

    // Natural Birdsong (Day) & Soft Crickets (Night)
    if (now >= nextBirdAt) {
      triggerBirdChirp(now);
      nextBirdAt = now + 3.8 + Math.random() * 6.5;
    }
    if (now >= nextCricketAt) {
      triggerEveningCricket(now);
      nextCricketAt = now + 2.2 + Math.random() * 3.8;
    }

    // Occasional distant passing car & very rare soft horn
    if (now >= nextCarPassAt) {
      triggerPassingCar(now);
      nextCarPassAt = now + 9.0 + Math.random() * 11.0;
    }
    if (now >= nextHornAt) {
      triggerDistantHorn(now);
      const [hMin, hMax] = profile.levels.hornInterval;
      nextHornAt = now + hMin + Math.random() * (hMax - hMin);
    }
  }

  return {
    unlock,
    update,
    setEnabled,
    setBgmEnabled,
    setAmbienceEnabled,
    get enabled() { return isEnabled; },
    get bgmEnabled() { return bgmEnabled; },
    get ambienceEnabled() { return ambienceEnabled; },
    get ready() { return isReady && ctx && ctx.state === 'running'; },
  };
}
