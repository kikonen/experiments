// AI racing driver: pure-pursuit waypoints, difficulty wobble, corner-aware
// speed control, rival rubber-banding and avoidance. Pure module — no
// three.js, no DOM.
import { CONFIG } from '../config.js';
import { solidAt, solidPropAt, elevAt } from '../track/tilemap.js';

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
const PROBE_DISTS = [1.5, 4, 9]; // m, forward solidity probes
const DETOUR_T = 1.0;        // s, committed dodge time after a block
const DETOUR_REACH = 10;     // m, aim distance during a dodge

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

// The level a car rides; a car built without h reads the topmost surface.
function carLevel(track, v) {
    return Number.isFinite(v.h) ? v.h : elevAt(track, v.x, v.z);
}

export function createAIDriver(track, opts = {}) {
    const level = clamp(opts.difficulty | 0, 0, CONFIG.ai.length - 1);
    const diff = CONFIG.ai[level];
    const ts = track.tileSize;
    const cps = track.checkpoints.map((c) => ({
        x: c.x * ts, z: c.y * ts, h: c.h || 0,
    }));
    const n = cps.length;
    let wp = 0;      // index of the checkpoint being pursued
    let t = 0;       // internal clock feeding the wobble noise
    let detour = 0;  // s left of the committed obstacle dodge
    let avx = 0;     // last dodge direction (unit), kept once set
    let avz = 0;

    function dist(p, x, z) {
        return Math.hypot(p.x - x, p.z - z);
    }

    // Max speed at which the car can still brake down to the corner speed
    // at waypoint `at` (turn between segments inP->at and at->outP) by then.
    function cornerReach(at, inP, outP, v) {
        const turn = Math.abs(wrapAngle(
            Math.atan2(outP.z - at.z, outP.x - at.x)
            - Math.atan2(at.z - inP.z, at.x - inP.x)));
        const cornerSpd = TOP_SPEED * diff.speed
            * clamp(1.05 - turn * 0.75, CORNER_MIN, 1);
        const d = Math.max(0, dist(at, v.x, v.z) - WP_RADIUS);
        return Math.sqrt(cornerSpd * cornerSpd + 2 * BRAKE_A * d);
    }

    // Route progress for rubber-banding: waypoint index dominates,
    // distance-to-checkpoint breaks ties within a segment.
    function routeScore(x, z, idx) {
        return idx * 10000 - dist(cps[idx], x, z);
    }

    function nearestIndex(x, z) {
        let best = 0;
        let bd = Infinity;
        for (let i = 0; i < n; i++) {
            const d = dist(cps[i], x, z);
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }

    function rubber(rivals, v) {
        if (diff.rubber <= 0 || !rivals || rivals.length === 0) return 1;
        let sum = 0;
        for (const r of rivals || []) {
            sum += routeScore(r.x, r.z, nearestIndex(r.x, r.z));
        }
        const gap = (sum / rivals.length) - routeScore(v.x, v.z, wp);
        const d = clamp(gap / RUBBER_SPAN, -1, 1);
        return 1 + diff.rubber * (d > 0 ? d : d * 0.5);
    }

    function solidNear(x, z) {
        return solidAt(track, x, z) || solidPropAt(track, x, z);
    }

    function ctrlFor(v, dt, rivals) {
        t += dt;
        const prev = cps[(wp - 1 + n) % n];
        let a = cps[wp];
        const b = cps[(wp + 1) % n];
        const c = cps[(wp + 2) % n];
        const el = dist(a, b.x, b.z) || 1;
        // Aim at the current waypoint, extended toward the next; the
        // extension shrinks near the waypoint so the aim converges onto
        // it instead of orbiting past it.
        const look = clamp(v.speed * 0.55, LOOK_MIN,
            Math.min(LOOK_MAX, el, 0.7 * dist(a, v.x, v.z)));
        let ax = a.x + ((b.x - a.x) / el) * look;
        let az = a.z + ((b.z - a.z) / el) * look;

        // Lateral wobble: easy drifts wide, hard stays near the line.
        let wob = noise(t, level + 1) * diff.error * WOBBLE_M;
        // On elevated cells clamp the wobble so the visual car cannot be
        // dragged off the deck edge (brief: keep wobble within half width).
        if (carLevel(track, v) > 0) {
            wob = clamp(wob, -ts / 2, ts / 2);
        }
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

        // Obstacle dodge: probe straight ahead; when solid ground or a
        // prop blocks the way, commit to a short arc away from the solid
        // mass (weighted centroid of nearby solid samples).
        let blocked = false;
        for (const pd of PROBE_DISTS) {
            if (solidNear(v.x + cosH * pd, v.z + sinH * pd)) {
                blocked = true;
                break;
            }
        }
        if (blocked) {
            detour = DETOUR_T;
            let sx = 0;
            let sz = 0;
            for (let k = 0; k < 7; k++) {
                const ang = v.heading - Math.PI / 2 + (k / 6) * Math.PI;
                for (const pd of [2, 4]) {
                    if (solidNear(v.x + Math.cos(ang) * pd,
                            v.z + Math.sin(ang) * pd)) {
                        const w = 6 - pd;
                        sx += Math.cos(ang) * w;
                        sz += Math.sin(ang) * w;
                    }
                }
            }
            const sl = Math.hypot(sx, sz);
            if (sl > 1e-6) {
                avx = -sx / sl;
                avz = -sz / sl;
            }
        } else if (detour > 0) {
            detour -= dt;
        }
        if (detour > 0) {
            // Aim ahead along a blend of heading and the dodge direction
            // so the car keeps moving forward while arcing around.
            let mx = cosH * 0.6 + avx;
            let mz = sinH * 0.6 + avz;
            const ml = Math.hypot(mx, mz) || 1;
            ax = v.x + (mx / ml) * DETOUR_REACH;
            az = v.z + (mz / ml) * DETOUR_REACH;
        }

        // Pure pursuit: steer from the angle error to the aim point.
        const aimAng = Math.atan2(az - v.z, ax - v.x);
        const steer = clamp(wrapAngle(aimAng - v.heading) * STEER_GAIN, -1, 1);

        // Corner speed at the waypoints ahead, relaxed by the braking
        // distance remaining to each.
        const full = TOP_SPEED * diff.speed * rubber(rivals, v);
        const target = Math.min(full,
            cornerReach(a, prev, b, v), cornerReach(b, a, c, v));

        const err = target - v.speed;
        const throttle = clamp(0.55 + err * 0.18, 0, 1);
        const brake = err < 0 ? clamp(-err * 0.25, 0, 1) : 0;

        // Checkpoint capture; a fast car may swallow several at once.
        // Layer-gated on the car's own ridden level.
        const carY = carLevel(track, v);
        while (dist(a, v.x, v.z) < WP_RADIUS
                && Math.abs(carY - a.h) < 3) {
            wp = (wp + 1) % n;
            a = cps[wp];
        }
        return {
            steer,
            throttle: blocked ? Math.min(throttle, 0.4) : throttle,
            brake,
            handbrake: false,
        };
    }

    function reset() {
        wp = 0;
        t = 0;
        detour = 0;
        avx = 0;
        avz = 0;
    }

    // After a teleport (respawn reset): retarget the pursued waypoint to the
    // nearest checkpoint that is not well behind the current heading.
    // `h` is the car's ridden level; without it the topmost surface is used.
    function syncTo(x, z, heading, h) {
        const hx = Math.cos(heading);
        const hz = Math.sin(heading);
        const carY = Number.isFinite(h) ? h : elevAt(track, x, z);
        let best = 0;
        let bs = Infinity;
        for (let i = 0; i < n; i++) {
            const dx = cps[i].x - x;
            const dz = cps[i].z - z;
            const d = Math.hypot(dx, dz) || 1;
            const ahead = (dx * hx + dz * hz) / d;
            const mis = Math.abs(carY - cps[i].h) >= 3 ? 100000 : 0;
            const score = (ahead < -0.2 ? d + 10000 : d) + mis;
            if (score < bs) {
                bs = score;
                best = i;
            }
        }
        wp = best;
        detour = 0;
    }

    return { ctrlFor, reset, syncTo };
}
