import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle, stepVehicle, wallHit } from '../src/car/vehicle.js';

const DT = 1 / 120;
const NEUTRAL = { steer: 0, throttle: 0, brake: 0, handbrake: false };

function sim(v, ctrl, seconds, grip = 1) {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) stepVehicle(v, ctrl, DT, grip);
    return v;
}

test('vehicle starts at rest', () => {
    const v = createVehicle();
    assert.equal(v.x, 0);
    assert.equal(v.z, 0);
    assert.equal(v.h, 0, 'rides the ground level');
    assert.equal(v.speed, 0);
    assert.equal(v.damage, 0);
});

test('full throttle approaches terminal speed', () => {
    const v = createVehicle();
    sim(v, { ...NEUTRAL, throttle: 1 }, 20);
    assert.ok(v.speed > 34 && v.speed < 42, `terminal ${v.speed}`);
    assert.ok(v.x > 300, `advanced ${v.x} along +x`);
    assert.ok(Number.isFinite(v.rpm));
});

test('brake decelerates strongly', () => {
    const v = createVehicle();
    sim(v, { ...NEUTRAL, throttle: 1 }, 8);
    const before = v.speed;
    sim(v, { ...NEUTRAL, brake: 1 }, 1);
    assert.ok(v.speed < before * 0.6, `${before} -> ${v.speed}`);
});

test('steering changes heading and raises slip', () => {
    const a = createVehicle();
    const b = createVehicle();
    sim(a, { ...NEUTRAL, throttle: 1 }, 5);
    sim(b, { ...NEUTRAL, throttle: 1 }, 5);
    sim(a, { ...NEUTRAL, throttle: 1, steer: 1 }, 1.5);
    sim(b, { ...NEUTRAL, throttle: 1 }, 1.5);
    assert.notEqual(a.heading, b.heading);
    assert.ok(a.slip > b.slip, `slip ${a.slip} vs ${b.slip}`);
});

test('handbrake drifts more than grip', () => {
    const run = (handbrake) => {
        const v = createVehicle();
        sim(v, { ...NEUTRAL, throttle: 1 }, 4);
        sim(v, { ...NEUTRAL, throttle: 0.5, steer: 0.8, handbrake }, 1);
        return v.slip;
    };
    assert.ok(run(true) > run(false), 'handbrake slip <= grip slip');
});

test('wallHit reflects with restitution', () => {
    const v = createVehicle();
    v.vx = -20;
    v.vz = 0;
    v.speed = 20;
    wallHit(v, 1, 0, 20);
    assert.ok(v.vx > 0, `vx ${v.vx}`);
    assert.ok(v.vx <= 20 * 0.35 + 0.5, `bounce too strong: ${v.vx}`);
});

test('giant dt step stays finite', () => {
    const v = createVehicle();
    stepVehicle(v, { ...NEUTRAL, throttle: 1, steer: 1 }, 10, 1);
    for (const k of ['x', 'z', 'vx', 'vz', 'heading', 'speed', 'slip', 'rpm']) {
        assert.ok(Number.isFinite(v[k]), `${k} = ${v[k]}`);
    }
});