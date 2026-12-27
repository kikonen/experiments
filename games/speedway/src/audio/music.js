import { CONFIG } from '../config.js';

const TICK_MS = 25;
const LOOKAHEAD = 0.12;
const STEPS_PER_BAR = 16;
const BARS = 4;
const LOOP_STEPS = STEPS_PER_BAR * BARS; // 64 sixteenths

// Am - F - C - G
const CHORDS = [
    [220.00, 261.63, 329.63], // Am
    [174.61, 220.00, 261.63], // F
    [196.00, 261.63, 329.63], // C (G-C-E voicing)
    [196.00, 246.94, 293.66], // G (G-B-D)
];
const BASS_ROOT = [110.00, 87.31, 130.81, 98.00]; // A2, F2, C3, G2
// Arpeggio pattern over chord tones, index into CHORDS[bar] (+1 = octave up)
const ARP = [0, 1, 2, 3, 2, 1, 2, 4];

export function createMusic({ bpm = CONFIG.audio.bpm } = {}) {
    const spb = () => 60 / bpm;
    const sps = () => spb() / 4;

    let ctx = null;
    let audioFailed = false;
    let timer = null;
    let master = null;
    let delay = null;
    let noiseBuf = null;
    let playing = false;
    let volume = CONFIG.audio.music;
    let nextNoteTime = 0;
    let nextStep = 0;

    function initAudio() {
        if (ctx || audioFailed) return;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            ctx = new AC();

            master = ctx.createGain();
            master.gain.value = volume;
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
            fb.gain.value = 0.3;
            const wet = ctx.createGain();
            wet.gain.value = 0.4;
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

    function resumeCtx() {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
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
        const g = env(t, 0.002, 0.26, 1.0 * vel);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.32);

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
        const g = env(t, 0.001, decay, 0.2 * vel);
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
        const g = env(t, 0.001, 0.16, 0.45 * vel);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start(t, Math.random());
        src.stop(t + 0.24);

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 190;
        const og = env(t, 0.001, 0.08, 0.28 * vel);
        osc.connect(og);
        og.connect(master);
        osc.start(t);
        osc.stop(t + 0.12);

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
        lp.Q.value = 5;
        lp.frequency.setValueAtTime(900, t);
        lp.frequency.exponentialRampToValueAtTime(180, t + dur);
        const g = env(t, 0.005, dur, 0.4 * vel);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.08);
        osc.onended = () => { osc.disconnect(); lp.disconnect(); g.disconnect(); };
    }

    function stab(t, freqs, vel) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1300;
        const g = env(t, 0.004, 0.14, 0.14 * vel);
        lp.connect(g);
        g.connect(master);
        const oscs = freqs.map((f) => {
            const o = ctx.createOscillator();
            o.type = 'sawtooth';
            o.frequency.value = f;
            o.connect(lp);
            o.start(t);
            o.stop(t + 0.22);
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
        osc.type = 'square';
        osc.frequency.value = freq;
        const g = env(t, 0.005, 0.16, 0.07 * vel);
        osc.connect(g);
        g.connect(master);
        g.connect(delay);
        osc.start(t);
        osc.stop(t + 0.26);
        osc.onended = () => { osc.disconnect(); g.disconnect(); };
    }

    function scheduleStep(absStep, t) {
        const s = ((absStep % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS;
        const bar = Math.floor(s / STEPS_PER_BAR);
        const inBar = s % STEPS_PER_BAR;

        if (inBar % 4 === 0) kick(t, 0.9 + Math.random() * 0.1);
        if (inBar % 4 === 2) hat(t, 0.75 + Math.random() * 0.2);
        else if (inBar % 2 === 1 && Math.random() < 0.3) hat(t, 0.2, 0.02);
        if (inBar === 4 || inBar === 12) snare(t, 0.85 + Math.random() * 0.1);

        // driving 16th bass, octave hop on off-beats
        const root = BASS_ROOT[bar];
        const up = inBar % 4 === 2 ? 2 : 1;
        bass(t, root * up, sps() * 1.4, 0.8 + Math.random() * 0.15);

        // offbeat chord stabs (the "and" of each beat)
        if (inBar % 4 === 2) stab(t, CHORDS[bar], 0.9);

        // arpeggiated lead on 8ths, into the feedback delay
        if (inBar % 2 === 0) {
            const idx = ARP[(s >> 1) % ARP.length];
            const chord = CHORDS[bar];
            const f = idx >= 3 ? chord[idx - 3] * 2 : chord[idx];
            lead(t, f, 0.8 + Math.random() * 0.2);
        }
    }

    function syncScheduler() {
        nextNoteTime = ctx.currentTime + 0.05;
    }

    function tickScheduler() {
        if (!ctx || !playing) return;
        if (ctx.state !== 'running') {
            resumeCtx();
            return;
        }
        if (nextNoteTime < ctx.currentTime) syncScheduler();
        while (nextNoteTime < ctx.currentTime + LOOKAHEAD) {
            scheduleStep(nextStep, nextNoteTime);
            nextNoteTime += sps();
            nextStep++;
        }
    }

    function start() {
        initAudio();
        if (!ctx || playing) return;
        resumeCtx();
        playing = true;
        nextStep = 0;
        syncScheduler();
        if (timer === null) timer = setInterval(tickScheduler, TICK_MS);
        // fade in click-free
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0.0001, ctx.currentTime);
        master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.15);
    }

    function stop() {
        if (!ctx || !playing) return;
        playing = false;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0.0001, t + 0.2);
        if (timer !== null) {
            clearInterval(timer);
            timer = null;
        }
        // suspend after the fade so the ramp is heard
        setTimeout(() => {
            if (!playing && ctx && ctx.state === 'running') {
                const p = ctx.suspend();
                if (p && p.catch) p.catch(() => {});
            }
        }, 250);
    }

    function setVolume(v) {
        volume = Math.max(0.0001, v);
        if (!ctx || !master || !playing) return;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(volume, t + 0.08);
    }

    return { start, stop, setVolume, get playing() { return playing; } };
}
