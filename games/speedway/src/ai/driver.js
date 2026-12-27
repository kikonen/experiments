// AI racing driver: pure-pursuit waypoints, difficulty wobble, corner-aware
// speed control, rival rubber-banding and avoidance. Pure module — no
// three.js, no DOM.
import { CONFIG } from '../config.js';

const TOP_SPEED = 34;        // m/s target ceiling (car terminal is ~39)
const WP_RADIUS = 8;         // m, checkpoint capture radius
const LOOK_MIN = 5;          // lookahead blend bounds, m
const LOOK_MAX = 16;
const WOBBLE_M = 10;         // lateral wobble at error = 1.0, m
const STEER_GAIN = 2.2;
const AVOID_RANGE = 10;      // m, forward rival detection range
const AVOID_SHIFT = 2.5;     // m, lateral aim shift away from a rival
const AVOID_LAT = 6;         // m, rival lateral band that counts as ahead
const BRAKE_A = 6;           // m/s^2 assumed braking decel for corners
const CORNER_MIN = 0.3;      // slowest corner factor
const RUBBER_SPAN = 150;     // m of route gap that saturates rubber-banding

function clamp(x, lo, hi) {
    return Math.min(Math.max(x, lo), hi);
}

function wrapAngle(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
}

// Smooth pseudo-noise in -1..1; sin hash of time and seed, never RNG.
function noise(t, seed) {
    return 0.55 * Math.sin(t * 1.7 + seed * 12.9)
        + 0.45 * Math.sin(t * 0.63 + seed * 7.7 + 1.9);
}

export function createAIDriver(track, opts = {}) {
    const level = clamp(opts.difficulty | 0, 0, CONFIG.ai.length - 1);
    const diff = CONFIG.ai[level];
    const ts = track.tileSize;
    const cps = track.checkpoints.map((c) => ({ x: c.x * ts, z: c.y * ts }));
    const n = cps.length;
    let wp = 0;      // index of the checkpoint being pursued
    let t = 0;       // internal clock feeding the wobble noise

    // Route progress for rubber-banding: waypoint index dominates,
    // distance-to-checkpoint breaks ties within a segment.
    function routeScore(x, z, idx) {
        const d = Math.hypot(cps[idx].x - x, cps[idx].z - z);
        return idx * 10000 - d;
    }

    function nearestIndex(x, z) {
        let best = 0;
        let bd = Infinity;
        for (let i = 0; i < n; i++) {
            const d = Math.hypot(cps[i].x - x, cps[i].z - z);
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }

    function rubber(rivals, v) {
        if (diff.rubber <= 0 || !rivals || rivals.length === 0) return 1;
        let sum = 0;
        for (const r of rivals) {
            sum += routeScore(r.x, r.z, nearestIndex(r.x, r.z));
        }
        const gap = (sum / rivals.length) - routeScore(v.x, v.z, wp);
        const d = clamp(gap / RUBBER_SPAN, -1, 1);
        return 1 + diff.rubber * (d > 0 ? d : d * 0.5);
    }

    function ctrlFor(v, dt, rivals) {
        t += dt;
        let a = cps[wp];
        const b = cps[(wp + 1) % n];
        const ex = b.x - a.x;
        const ez = b.z - a.z;
        const el = Math.hypot(ex, ez) || 1;
        // Aim at the current waypoint, extended toward the next.
        const look = clamp(v.speed * 0.55, LOOK_MIN, Math.min(LOOK_MAX, el));
        let ax = a.x + (ex / el) * look;
        let az = a.z + (ez / el) * look;

        // Lateral wobble: easy drifts wide, hard stays near the line.
        const wob = noise(t, level + 1) * diff.error * WOBBLE_M;
        let dx = ax - v.x;
        let dz = az - v.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl;
        dz /= dl;
        ax += -dz * wob;
        az += dx * wob;

        // Steer around a rival just ahead: shift the aim point sideways.
        const sinH = Math.sin(v.heading);
        const cosH = Math.cos(v.heading);
        for (const r of rivals || []) {
            const rx = r.x - v.x;
            const rz = r.z - v.z;
            const fwd = rx * cosH + rz * sinH;
            const lat = rx * -sinH + rz * cosH;
            if (fwd > 0 && fwd < AVOID_RANGE && Math.abs(lat) < AVOID_LAT) {
                const side = lat > 0 ? -1 : 1;
                ax += -sinH * side * AVOID_SHIFT;
                az += cosH * side * AVOID_SHIFT;
            }
        }

        // Pure pursuit: steer from the angle error to the aim point.
        const aimAng = Math.atan2(az - v.z, ax - v.x);
        const steer = clamp(wrapAngle(aimAng - v.heading) * STEER_GAIN, -1, 1);

        // Corner factor from the turn angle at the waypoint where the two
        // lookahead segments meet, relaxed by braking distance to it.
        const c = cps[(wp + 2) % n];
        const dir1 = Math.atan2(ez, ex);
        const dir2 = Math.atan2(c.z - b.z, c.x - b.x);
        const turn = Math.abs(wrapAngle(dir2 - dir1));
        const cornerSpd = TOP_SPEED * diff.speed
            * clamp(1.05 - turn * 0.75, CORNER_MIN, 1);
        const dCorner = Math.max(0, Math.hypot(b.x - v.x, b.z - v.z) - WP_RADIUS);
        const reach = Math.sqrt(cornerSpd * cornerSpd + 2 * BRAKE_A * dCorner);
        const full = TOP_SPEED * diff.speed * rubber(rivals, v);
        const target = Math.min(full, reach);

        const err = target - v.speed;
        const throttle = clamp(0.55 + err * 0.18, 0, 1);
        const brake = err < 0 ? clamp(-err * 0.25, 0, 1) : 0;

        // Checkpoint capture; a fast car may swallow several at once.
        while (Math.hypot(a.x - v.x, a.z - v.z) < WP_RADIUS) {
            wp = (wp + 1) % n;
            a = cps[wp];
        }
        return { steer, throttle, brake, handbrake: false };
    }

    function reset() {
        wp = 0;
        t = 0;
    }

    return { ctrlFor, reset };
}