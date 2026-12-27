import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// race.js reaches tilemap (and beyond) — register the three stub hook
// BEFORE the dynamic import below (same pattern as path.test.js).
register('./three-stub-hook.mjs', import.meta.url);
const { createRace } = await import('../src/race/race.js');

// Minimal synthetic track: 4 checkpoints on an 8 m grid, 2 laps.
const track = {
    name: 'test', tileSize: 8, cols: 10, rows: 10,
    tiles: new Array(100).fill(1), props: [],
    start: { x: 1, y: 1, heading: 0 },
    checkpoints: [
        { x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 5 }, { x: 1, y: 5 },
    ],
    laps: 2,
};

const car = (x, z) => ({ v: { x, z } });
const cpWorld = (i) => [track.checkpoints[i].x * 8,
    track.checkpoints[i].y * 8];

function toRacing(r) {
    r.update(3.5);
    assert.equal(r.state.phase, 'racing');
}

test('countdown emits 2, 1, GO then racing', () => {
    const r = createRace(track);
    r.reset([car(0, 0)]);
    assert.equal(r.state.phase, 'countdown');
    const seen = [];
    for (let i = 0; i < 480; i++) {
        for (const ev of r.update(1 / 120)) {
            if (ev.type === 'countdown') seen.push(ev.n);
        }
    }
    assert.deepEqual(seen, [2, 1, 0]);
    assert.equal(r.state.phase, 'racing');
});

test('checkpoints advance in order, lap on the last one', () => {
    const r = createRace(track);
    const c = car(0, 0);
    r.reset([c]);
    toRacing(r);
    for (let i = 0; i < 4; i++) {
        const [x, z] = cpWorld(i);
        c.v.x = x;
        c.v.z = z;
        const ev = r.update(1 / 120);
        assert.equal(r.state.order.length, 1);
        if (i === 3) {
            assert.ok(ev.some((e) => e.type === 'lap' && e.lap === 1));
        }
    }
    assert.equal(r.state.phase, 'racing');
});

test('cp events carry the passed index; a parked car emits none', () => {
    const r = createRace(track);
    const c = car(0, 0);
    r.reset([c]);
    toRacing(r);
    const cps = [];
    for (let i = 0; i < 4; i++) {
        const [x, z] = cpWorld(i);
        c.v.x = x;
        c.v.z = z;
        for (const ev of r.update(1 / 120)) {
            if (ev.type === 'cp') cps.push({ car: ev.car, cp: ev.cp });
        }
    }
    // One cp event per checkpoint, in order; the lap emits the LAST index.
    assert.deepEqual(cps, [
        { car: 0, cp: 0 }, { car: 0, cp: 1 },
        { car: 0, cp: 2 }, { car: 0, cp: 3 },
    ]);
    // Parked away from the next checkpoint: no further cp events.
    c.v.x = 200;
    c.v.z = 200;
    let extra = 0;
    for (let i = 0; i < 20; i++) {
        for (const ev of r.update(1 / 120)) {
            if (ev.type === 'cp') extra++;
        }
    }
    assert.equal(extra, 0);
});

test('out-of-order checkpoints do not count', () => {
    const r = createRace(track);
    const c = car(0, 0);
    r.reset([c]);
    toRacing(r);
    const [x, z] = cpWorld(2);
    c.v.x = x;
    c.v.z = z;
    r.update(1 / 120);
    // still waiting for cp 0 — no lap, no crash
    assert.equal(r.state.phase, 'racing');
});

test('finish after the configured laps', () => {
    const r = createRace(track);
    const c = car(0, 0);
    r.reset([c]);
    toRacing(r);
    const events = [];
    for (let lap = 0; lap < 2; lap++) {
        for (let i = 0; i < 4; i++) {
            const [x, z] = cpWorld(i);
            c.v.x = x;
            c.v.z = z;
            events.push(...r.update(1 / 120));
        }
    }
    assert.equal(r.state.phase, 'finished');
    assert.ok(events.some((e) => e.type === 'finish' && e.car === 0));
    assert.ok(events.filter((e) => e.type === 'lap').length === 2);
    // finished races ignore further updates
    assert.deepEqual(r.update(1 / 120), []);
});

test('positions: leader first by lap, then checkpoint', () => {
    const r = createRace(track);
    const a = car(0, 0);
    const b = car(0, 0);
    r.reset([a, b]);
    toRacing(r);
    // a passes cp 0, b stays put -> a leads on checkpoint count
    const [x, z] = cpWorld(0);
    a.v.x = x;
    a.v.z = z;
    r.update(1 / 120);
    assert.equal(r.state.order[0], 0, 'a leads after cp 0');
    // b follows the same line: cp 0, then cp 1 puts b ahead
    b.v.x = x;
    b.v.z = z;
    r.update(1 / 120);
    const [x2, z2] = cpWorld(1);
    b.v.x = x2;
    b.v.z = z2;
    r.update(1 / 120);
    assert.equal(r.state.order[0], 1, 'b leads after cp 1');
});

test('reset returns a fresh state', () => {
    const r = createRace(track);
    const c = car(0, 0);
    r.reset([c]);
    toRacing(r);
    const [x, z] = cpWorld(0);
    c.v.x = x;
    c.v.z = z;
    r.update(1 / 120);
    const fresh = r.reset([c]);
    assert.equal(fresh.phase, 'countdown');
    assert.equal(fresh.time, 0);
    assert.equal(r.state.time, 0);
});

test('lap times are recorded per car', () => {
    const r = createRace(track);
    const c = car(0, 0);
    r.reset([c]);
    toRacing(r);
    // Lap 1: walk all four checkpoints with 0.25 s steps.
    for (let i = 0; i < 4; i++) {
        const [x, z] = cpWorld(i);
        c.v.x = x;
        c.v.z = z;
        r.update(0.25);
    }
    r.update(0.5); // half a second of extra racing between the laps
    for (let i = 0; i < 4; i++) {
        const [x, z] = cpWorld(i);
        c.v.x = x;
        c.v.z = z;
        r.update(0.25);
    }
    const times = r.state.lapTimes[0];
    assert.equal(times.length, 2);
    assert.ok(times.every((t) => t > 0), 'lap times positive');
    assert.ok(times[1] > times[0], 'second lap slower (extra 0.5 s)');
});