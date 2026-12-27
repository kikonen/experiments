import { CONFIG } from '../config.js';

export function createSfx() {
    let ctx = null;
    let audioFailed = false;
    let master = null;
    let volume = CONFIG.audio.sfx;
    let noiseBuf = null;

    let eng = null; // persistent engine chain
    let skidCh = null; // persistent skid-noise channel

    function initAudio() {
        if (ctx || audioFailed) return;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            ctx = new AC();

            master = ctx.createGain();
            master.gain.value = volume;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -12;
            comp.knee.value = 18;
            comp.ratio.value = 5;
            comp.attack.value = 0.003;
            comp.release.value = 0.15;
            master.connect(comp);
            comp.connect(ctx.destination);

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

    function ensure() {
        initAudio();
        if (!ctx) return null;
        if (ctx.state !== 'running') resumeCtx();
        return ctx;
    }

    function env(t, attack, decay, peak) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
        return g;
    }

    function noiseSrc(t, stopAt) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        src.start(t, Math.random());
        src.stop(stopAt);
        return src;
    }

    function oneShot(src, nodes) {
        src.onended = () => {
            nodes.forEach((n) => n.disconnect());
        };
    }

    // --- engine: persistent chain, params smoothed with setTargetAtTime ---

    function buildEngine(t) {
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 2;
        lp.frequency.value = 300;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 55;
        const sub = ctx.createOscillator();
        sub.type = 'square';
        sub.frequency.value = 27.5;
        const subG = ctx.createGain();
        subG.gain.value = 0.5;
        osc.connect(lp);
        sub.connect(subG);
        subG.connect(lp);
        lp.connect(gain);
        gain.connect(master);
        osc.start(t);
        sub.start(t);
        return { osc, sub, subG, lp, gain };
    }

    function engine(rpm01, throttle) {
        if (!ensure()) return;
        const t = ctx.currentTime;
        rpm01 = Math.min(1, Math.max(0, rpm01 || 0));
        throttle = Math.min(1, Math.max(0, throttle || 0));
        if (!eng) eng = buildEngine(t);
        const pitch = 55 + rpm01 * 170;
        eng.osc.frequency.setTargetAtTime(pitch, t, 0.05);
        eng.sub.frequency.setTargetAtTime(pitch / 2, t, 0.05);
        eng.lp.frequency.setTargetAtTime(250 + rpm01 * 2600, t, 0.06);
        eng.gain.gain.setTargetAtTime(0.05 + throttle * 0.12, t, 0.08);
    }

    function engineOff() {
        if (!ctx || !eng) return;
        const t = ctx.currentTime;
        const e = eng;
        eng = null;
        e.gain.gain.cancelScheduledValues(t);
        e.gain.gain.setValueAtTime(e.gain.gain.value, t);
        e.gain.gain.linearRampToValueAtTime(0.0001, t + 0.3);
        setTimeout(() => {
            e.osc.stop();
            e.sub.stop();
            [e.osc, e.sub, e.subG, e.lp, e.gain].forEach((n) => n.disconnect());
        }, 400);
    }

    // --- skid: persistent bandpass noise, gain follows amount (per frame) ---

    function buildSkid(t) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 900;
        bp.Q.value = 1.2;
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(bp);
        bp.connect(gain);
        gain.connect(master);
        src.start(t);
        return { src, bp, gain };
    }

    function skid(amount) {
        if (!ensure()) return;
        const t = ctx.currentTime;
        if (!skidCh) skidCh = buildSkid(t);
        const a = Math.min(1, Math.max(0, amount || 0));
        skidCh.gain.gain.setTargetAtTime(a * 0.3, t, 0.05);
        skidCh.bp.frequency.setTargetAtTime(700 + a * 900, t, 0.08);
    }

    // --- one-shots ---

    function impact(severity) {
        if (!ensure()) return;
        const t = ctx.currentTime;
        const sev = Math.min(1, Math.max(0, severity || 0));
        if (sev <= 0) return;

        const noise = noiseSrc(t, t + 0.3);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        const ng = env(t, 0.002, 0.22, 0.6 * sev);
        noise.connect(lp);
        lp.connect(ng);
        ng.connect(master);

        const thud = ctx.createOscillator();
        thud.type = 'sine';
        thud.frequency.setValueAtTime(110, t);
        thud.frequency.exponentialRampToValueAtTime(38, t + 0.18);
        const tg = env(t, 0.002, 0.25, 0.8 * sev);
        thud.connect(tg);
        tg.connect(master);
        thud.start(t);
        thud.stop(t + 0.3);

        oneShot(thud, [noise, lp, ng, thud, tg]);
    }

    function burn() {
        if (!ensure()) return;
        const t = ctx.currentTime;
        const pops = [];
        const srcs = [];
        for (let i = 0; i < 6; i++) {
            const pt = t + i * 0.06 + Math.random() * 0.04;
            const src = noiseSrc(pt, pt + 0.05);
            const bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 2000 + Math.random() * 2500;
            bp.Q.value = 1.5;
            const g = env(pt, 0.001, 0.04, 0.12 + Math.random() * 0.1);
            src.connect(bp);
            bp.connect(g);
            g.connect(master);
            pops.push(src, bp, g);
            srcs.push(src);
        }
        oneShot(srcs[srcs.length - 1], pops);
    }

    function blip(freq, dur, type = 'square', peak = 0.25, when = 0) {
        if (!ensure()) return;
        const t = ctx.currentTime + when;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        const g = env(t, 0.008, dur, peak);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.05);
        osc.onended = () => { osc.disconnect(); g.disconnect(); };
    }

    function beep(freq, dur) {
        blip(freq || 440, dur || 0.1);
    }

    function countdown(n) {
        if (n > 0) blip(440, 0.12, 'square', 0.3);
        else {
            blip(880, 0.5, 'square', 0.3);
            blip(880, 0.5, 'triangle', 0.2);
        }
    }

    function finish(won) {
        if (won) {
            blip(523.25, 0.18, 'square', 0.25, 0);
            blip(659.25, 0.18, 'square', 0.25, 0.15);
            blip(783.99, 0.45, 'square', 0.28, 0.3);
        } else {
            blip(392.0, 0.22, 'square', 0.25, 0);
            blip(261.63, 0.5, 'square', 0.25, 0.2);
        }
    }

    function resume() {
        ensure();
    }

    function setVolume(v) {
        volume = Math.max(0.0001, v);
        if (!ctx || !master) return;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(volume, t + 0.08);
    }

    return {
        resume, setVolume,
        engine, engineOff, skid, impact, burn,
        beep, countdown, finish,
    };
}
