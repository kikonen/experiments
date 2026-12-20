const TICK_MS = 25;
const LOOKAHEAD = 0.12;

const CHORDS = [
  [220.0, 261.63, 329.63], // Am
  [174.61, 220.0, 261.63], // F
];
const BASS_ROOT = [110.0, 87.31]; // A2, F2
const LEAD_NOTES = { 6: 440.0, 14: 659.25, 22: 523.25, 30: 440.0 };

export function createMusic({ bpm = 100 } = {}) {
  let baseBpm = bpm;
  let speed = 1;
  let playing = true;
  let anchorBeat = 0;
  let anchorTime = performance.now() / 1000;

  let ctx = null;
  let audioFailed = false;
  let timer = null;
  let master = null;
  let delay = null;
  let noiseBuf = null;

  let nextNoteTime = 0;
  let nextStep = 0;

  const perfNow = () => performance.now() / 1000;
  const spb = () => 60 / (baseBpm * speed);
  const sps = () => spb() / 4;

  function getBeat() {
    if (!playing) return anchorBeat;
    return anchorBeat + (perfNow() - anchorTime) * (baseBpm / 60) * speed;
  }

  function reanchor() {
    anchorBeat = getBeat();
    anchorTime = perfNow();
  }

  function initAudio() {
    if (ctx || audioFailed) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();

      master = ctx.createGain();
      master.gain.value = 0.45;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 20;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      master.connect(comp);
      comp.connect(ctx.destination);

      delay = ctx.createDelay(2.0);
      delay.delayTime.value = spb() * 0.75;
      const fb = ctx.createGain();
      fb.gain.value = 0.32;
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(master);

      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) {
      audioFailed = true;
      ctx = null;
    }
  }

  function env(t, attack, decay, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  function kick(t, vel) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = env(t, 0.002, 0.28, 1.0 * vel);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.35);

    const click = ctx.createBufferSource();
    click.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1500;
    const cg = env(t, 0.001, 0.02, 0.3 * vel);
    click.connect(hp);
    hp.connect(cg);
    cg.connect(master);
    click.start(t, Math.random());
    click.stop(t + 0.05);

    osc.onended = () => {
      osc.disconnect(); g.disconnect();
      click.disconnect(); hp.disconnect(); cg.disconnect();
    };
  }

  function hat(t, vel, decay = 0.035) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7500;
    const g = env(t, 0.001, decay, 0.22 * vel);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t, Math.random());
    src.stop(t + decay + 0.06);
    src.onended = () => { src.disconnect(); hp.disconnect(); g.disconnect(); };
  }

  function snare(t, vel) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.8;
    const g = env(t, 0.001, 0.18, 0.5 * vel);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t, Math.random());
    src.stop(t + 0.26);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 190;
    const og = env(t, 0.001, 0.08, 0.3 * vel);
    osc.connect(og);
    og.connect(master);
    osc.start(t);
    osc.stop(t + 0.13);

    src.onended = () => {
      src.disconnect(); bp.disconnect(); g.disconnect();
      osc.disconnect(); og.disconnect();
    };
  }

  function bass(t, freq, dur, vel) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + dur);
    const g = env(t, 0.006, dur, 0.5 * vel);
    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.1);
    osc.onended = () => { osc.disconnect(); lp.disconnect(); g.disconnect(); };
  }

  function stab(t, freqs, vel) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1300;
    const g = env(t, 0.004, 0.16, 0.16 * vel);
    lp.connect(g);
    g.connect(master);
    const oscs = freqs.map((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      o.start(t);
      o.stop(t + 0.25);
      return o;
    });
    oscs[0].onended = () => {
      oscs.forEach((o) => o.disconnect());
      lp.disconnect();
      g.disconnect();
    };
  }

  function lead(t, freq, vel) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const g = env(t, 0.005, 0.22, 0.12 * vel);
    osc.connect(g);
    g.connect(master);
    g.connect(delay);
    osc.start(t);
    osc.stop(t + 0.32);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  function scheduleStep(absStep, t) {
    const s = ((absStep % 32) + 32) % 32;
    const bar = s < 16 ? 0 : 1;
    if (s % 4 === 0) kick(t, 0.9 + Math.random() * 0.1);
    if (s % 4 === 2) hat(t, 0.8 + Math.random() * 0.2);
    else if (s % 2 === 1 && Math.random() < 0.25) hat(t, 0.22, 0.02);
    if (s % 8 === 4) snare(t, 0.85 + Math.random() * 0.1);
    if (s % 2 === 0) bass(t, BASS_ROOT[bar], sps() * 1.6, 0.85 + Math.random() * 0.1);
    if ((s === 0 && bar === 0) || (s === 22 && bar === 1)) stab(t, CHORDS[bar], 0.9);
    const ln = LEAD_NOTES[s];
    if (ln !== undefined) lead(t, ln, 0.8 + Math.random() * 0.2);
  }

  function syncScheduler() {
    if (!ctx) return;
    const pos = getBeat() * 4;
    const idx = Math.floor(pos) + 1;
    nextStep = idx;
    nextNoteTime = ctx.currentTime + Math.max(0.02, (idx - pos) * sps());
  }

  function tickScheduler() {
    if (!ctx || !playing) return;
    if (ctx.state !== 'running') {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
      return;
    }
    if (nextNoteTime < ctx.currentTime) syncScheduler();
    while (nextNoteTime < ctx.currentTime + LOOKAHEAD) {
      if (ctx.state === 'running') scheduleStep(nextStep, nextNoteTime);
      nextNoteTime += sps();
      nextStep++;
    }
  }

  function runScheduler() {
    if (timer === null) timer = setInterval(tickScheduler, TICK_MS);
  }

  function start() {
    initAudio();
    if (!ctx) return;
    const p = ctx.resume();
    if (p && p.catch) p.catch(() => {});
    if (playing) {
      syncScheduler();
      runScheduler();
    }
  }

  function stop() {
    reanchor();
    playing = false;
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    if (ctx && ctx.state === 'running') ctx.suspend();
  }

  function setPlaying(on) {
    on = !!on;
    if (on === playing) return;
    if (on) {
      playing = true;
      anchorTime = perfNow();
      if (ctx) {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
        syncScheduler();
        runScheduler();
      }
    } else {
      reanchor();
      playing = false;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      if (ctx && ctx.state === 'running') ctx.suspend();
    }
  }

  function setSpeed(s) {
    s = Math.min(3, Math.max(0.25, Number(s) || 1));
    reanchor();
    speed = s;
    anchorTime = perfNow();
    if (ctx && delay) {
      delay.delayTime.setTargetAtTime(spb() * 0.75, ctx.currentTime, 0.1);
    }
  }

  function restart() {
    anchorBeat = 0;
    anchorTime = perfNow();
    if (ctx) syncScheduler();
  }

  return { start, stop, setPlaying, setSpeed, restart, getBeat };
}