// Free-fly debug camera math. Pure — no three, no DOM — so node tests
// cover the movement and look-at conventions directly.
// Convention: yaw 0 looks down -Z and grows to the right (+X);
// pitch 0 is level, positive looks up.
export const PITCH_LIMIT = 1.48;   // rad (~85deg): keeps lookAt off the up axis
export const FLY_SPEED = 16;       // m/s base fly speed
export const FLY_BOOST = 2.6;      // multiplier while shift is held
export const DT_MAX = 0.1;         // s — same clamp philosophy as controls.js

export function createFlyCam(x, y, z, yaw = 0, pitch = 0) {
    return { pos: { x, y, z }, yaw, pitch };
}

export function clampPitch(p) {
    return Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, p));
}

// Unit look direction for the cam's yaw/pitch.
export function flycamDir(cam) {
    const cp = Math.cos(cam.pitch);
    return {
        x: Math.sin(cam.yaw) * cp,
        y: Math.sin(cam.pitch),
        z: -Math.cos(cam.yaw) * cp,
    };
}

export function turnFlyCam(cam, dYaw, dPitch) {
    cam.yaw += dYaw;
    cam.pitch = clampPitch(cam.pitch + dPitch);
    return cam;
}

// Face a world target. Straight up/down has no yaw: the current yaw is
// kept and the pitch clamps to the limit.
export function flycamLookAt(cam, tx, ty, tz) {
    const dx = tx - cam.pos.x;
    const dy = ty - cam.pos.y;
    const dz = tz - cam.pos.z;
    const flat = Math.hypot(dx, dz);
    if (flat > 1e-9) cam.yaw = Math.atan2(dx, -dz);
    cam.pitch = clampPitch(Math.atan2(dy, flat));
    return cam;
}

function unit(v) {
    return Math.min(1, Math.max(-1, v || 0));
}

// W/S flies along the look direction, A/D along the horizontal right
// vector, E/Q the world up axis. dt is clamped like controls.js.
export function stepFlyCam(cam, move, dt, boost = 1) {
    const t = Math.min(Math.max(dt, 0), DT_MAX);
    if (t <= 0) return cam;
    const s = FLY_SPEED * boost * t;
    const d = flycamDir(cam);
    const rx = Math.cos(cam.yaw);
    const rz = Math.sin(cam.yaw);
    const fwd = unit(move.fwd);
    const strafe = unit(move.strafe);
    const up = unit(move.up);
    cam.pos.x += (d.x * fwd + rx * strafe) * s;
    cam.pos.y += (d.y * fwd + up) * s;
    cam.pos.z += (d.z * fwd + rz * strafe) * s;
    return cam;
}