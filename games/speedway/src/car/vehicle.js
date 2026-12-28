// Pure vehicle kinematics — NO three.js, NO DOM. Damage lives in damage.js.
import { CONFIG } from '../config.js';

const P = CONFIG.physics;
const WHEELBASE = 3.0;      // m, bicycle model
const ROLL_RES = 20;        // mild rolling resistance, N per m/s
const MAX_DT = 0.1;         // physics spike guard (game.js clamps too)
const RPM_SPEED_REF = 45;   // m/s at which speed alone nearly maxes rpm

function clamp(x, lo, hi) {
    return Math.min(Math.max(x, lo), hi);
}

function approach(cur, tgt, maxStep) {
    if (cur < tgt) return Math.min(tgt, cur + maxStep);
    if (cur > tgt) return Math.max(tgt, cur - maxStep);
    return tgt;
}

export function createVehicle(x = 0, z = 0, heading = 0) {
    return {
        x, z,
        h: 0,                   // metres: the surface level the car rides
        vx: 0, vz: 0,
        heading,
        steer: 0,               // eased steering ANGLE in radians (not -1..1)
        throttle: 0,
        brake: 0,
        handbrake: false,
        speed: 0,               // |velocity|, m/s
        slip: 0,                // |lateral| relative to forward, 0..1
        rpm: 0,                 // 0..1
        damage: 0,              // mirror of damage.js state
    };
}

export function stepVehicle(v, ctrl, dt, grip = 1) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, MAX_DT);
    const throttle = clamp(ctrl.throttle || 0, 0, 1);
    const brake = clamp(ctrl.brake || 0, 0, 1);
    const gripC = clamp(grip, 0, 1);
    // Surface factor: off-road cuts engine power (surf) and adds drag.
    const surf = P.offRoad.min + (1 - P.offRoad.min) * gripC;
    const steerTarget = clamp(ctrl.steer || 0, 0 - 1, 1) * P.maxSteer;
    const rate = Math.abs(steerTarget) > Math.abs(v.steer)
        ? P.steerSpeed : P.steerReturn;
    v.steer = approach(v.steer, steerTarget, rate * dt);

    // Forces along heading + opposing velocity (drag, rolling, brake).
    const fx = Math.cos(v.heading);
    const fz = Math.sin(v.heading);
    let Fx = fx * P.engineForce * throttle * surf;
    let Fz = fz * P.engineForce * throttle * surf;
    const sp = Math.hypot(v.vx, v.vz);
    if (sp > 1e-4) {
        const drag = P.dragK * (1 + P.offRoad.drag * (1 - gripC)) * sp * sp
            + ROLL_RES * sp;
        Fx -= (v.vx / sp) * drag;
        Fz -= (v.vz / sp) * drag;
        // Brake cannot reverse the car within one step.
        const brakeMag = Math.min(P.brakeForce * brake, (sp * P.mass) / dt);
        const bfx = -(v.vx / sp) * brakeMag;
        const bfz = -(v.vz / sp) * brakeMag;
        Fx += bfx;
        Fz += bfz;
    }
    const ax = Fx / P.mass;
    const az = Fz / P.mass;
    v.vx += ax * dt;
    v.vz += az * dt;

    // Bicycle-model yaw from the pre-step forward speed (signed, so
    // reversing steers the right way).
    const fwd0 = v.vx * fx + v.vz * fz;
    v.heading += (fwd0 / WHEELBASE * Math.tan(v.steer)) * dt;

    // Lateral friction in the car frame: damp lateral velocity so the
    // handbrake (handbrakeGrip) drifts and high-grip road grips cleanly.
    const nx = Math.cos(v.heading);
    const nz = Math.sin(v.heading);
    const fwd = v.vx * nx + v.vz * nz;
    let lat = -v.vx * nz + v.vz * nx;
    const latRate = P.latGrip * gripC
        * ((ctrl.handbrake || v.handbrake) ? P.handbrakeGrip : 1);
    lat *= Math.max(0, 1 - latRate * dt);
    v.vx = nx * fwd - nz * lat;
    v.vz = nz * fwd + nx * lat;

    v.x += v.vx * dt;
    v.z += v.vz * dt;

    v.speed = Math.hypot(v.vx, v.vz);
    v.slip = Math.min(1, Math.abs(lat) / (Math.abs(fwd) + 0.5));
    v.rpm = clamp(0.12 + 0.55 * (v.speed / RPM_SPEED_REF) + 0.33 * throttle,
        0, 1);
    v.damage = clamp(v.damage || 0, 0, 1);

    // NaN / Infinity guard.
    if (![v.x, v.z, v.vx, v.vz, v.heading, v.speed].every(Number.isFinite)) {
        v.x = 0; v.z = 0; v.vx = 0; v.vz = 0; v.heading = 0;
        v.speed = 0; v.slip = 0; v.rpm = 0; v.steer = 0;
    }
}

export function wallHit(v, nx, nz, impactSpeed = 0) {
    const len = Math.hypot(nx, nz);
    if (len < 1e-6) return;
    const inv = 1 / len;
    nx *= inv;
    nz *= inv;
    const vn = v.vx * nx + v.vz * nz;
    // Kill/reflect the normal component (only if moving into the wall),
    // damp the tangential component (scrape).
    const vnOut = vn < 0 ? -vn * P.wallBounce : vn;
    const sev = Math.max(0, impactSpeed || 0) / P.wallDamageSpeed;
    const scrape = Math.max(0.5, 0.9 - 0.15 * sev);
    const tx = (v.vx - vn * nx) * scrape;
    const tz = (v.vz - vn * nz) * scrape;
    v.vx = tx + nx * vnOut;
    v.vz = tz + nz * vnOut;
    v.speed = Math.hypot(v.vx, v.vz);
}