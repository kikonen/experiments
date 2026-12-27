import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// driver.js reaches tilemap <- tiles <- three; register the stub hook first.
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, solidAt, solidPropAt } =
    await import('../src/track/tilemap.js');
const { createVehicle, stepVehicle } =
    await import('../src/car/vehicle.js');
const { createAIDriver } = await import('../src/ai/driver.js');

const json = JSON.parse(
    readFileSync(new URL('../src/track/track1.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const DT = 1 / 120;

function solid(wx, wz) {
    return solidAt(track, wx, wz) || solidPropAt(track, wx, wz);
}

// Drive one car for `seconds`; returns stats. Mirrors game.js collision
// handling (revert onto free ground) so the metric counts solid attempts.
// Travel is PATH LENGTH, not displacement — a car that completes a lap
// ends up back near the start.
function run(seconds, difficulty = 1) {
    const v = createVehicle(track.start.x * track.tileSize,
        track.start.y * track.tileSize, track.start.heading);
    const driver = createAIDriver(track, { difficulty });
    const n = Math.round(seconds / DT);
    let solidSteps = 0;
    let travel = 0;
    for (let i = 0; i < n; i++) {
        const px = v.x;
        const pz = v.z;
        const ctrl = driver.ctrlFor(v, DT, []);
        stepVehicle(v, ctrl, DT, 1);
        if (solid(v.x, v.z)) {
            solidSteps++;
            v.x = px;
            v.z = pz;
        }
        travel += Math.hypot(v.x - px, v.z - pz);
    }
    return {
        solidPct: solidSteps / n,
        travel,
        x: v.x,
        z: v.z,
        finite: Number.isFinite(v.x) && Number.isFinite(v.z),
    };
}

test('AI drives the track without leaving it', () => {
    const r = run(30);
    assert.ok(r.finite, 'state stayed finite');
    assert.ok(r.solidPct <= 0.10,
        `spent ${(r.solidPct * 100).toFixed(1)}% in solid ground`);
    assert.ok(r.travel > 300, `only drove ${r.travel.toFixed(0)} m in 30 s`);
});

test('AI runs are deterministic', () => {
    const a = run(20);
    const b = run(20);
    assert.equal(a.x, b.x);
    assert.equal(a.z, b.z);
    assert.equal(a.solidPct, b.solidPct);
});

test('every difficulty keeps driving (45 s path length)', () => {
    for (const difficulty of [0, 1, 2]) {
        const r = run(45, difficulty);
        assert.ok(r.travel > 400,
            `difficulty ${difficulty} only drove ${r.travel.toFixed(0)} m`);
        assert.ok(r.solidPct <= 0.15,
            `difficulty ${difficulty} in solid ${(r.solidPct * 100).toFixed(1)}%`);
    }
});