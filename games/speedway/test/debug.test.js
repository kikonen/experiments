// Debug camera: flycam math + bridge presets. Both modules are pure
// (no three, no DOM), so no stub hook is needed here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFlyCam, flycamDir, stepFlyCam, turnFlyCam, flycamLookAt,
    clampPitch, PITCH_LIMIT, FLY_SPEED, FLY_BOOST }
    from '../src/debug/flycam.js';
import { bridgePresets, deckBounds, overviewPreset }
    from '../src/debug/presets.js';
import { loadTrack } from '../src/track/tilemap.js';

const readJson = (name) => JSON.parse(readFileSync(
    new URL(`../src/track/${name}`, import.meta.url), 'utf8'));
const track2 = loadTrack(readJson('track2.json'));
const track1 = loadTrack(readJson('track1.json')); // zero-elev control
const track3 = loadTrack(readJson('track3.json')); // hills, still no deck

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps,
    `${a} !~= ${b}`);

// ------------------------------------------------------------- flycam --

test('flycam yaw 0 looks down -Z and yaw grows to the right', () => {
    const cam = createFlyCam(0, 0, 0);
    let d = flycamDir(cam);
    near(d.x, 0); near(d.y, 0); near(d.z, -1);
    cam.yaw = Math.PI / 2;
    d = flycamDir(cam);
    near(d.x, 1); near(d.z, 0);
});

test('forward flies along the look direction', () => {
    const cam = createFlyCam(0, 5, 0);
    stepFlyCam(cam, { fwd: 1 }, 0.1);
    near(cam.pos.z, -FLY_SPEED * 0.1);
    near(cam.pos.y, 5);
    cam.pitch = 0.5;
    const y0 = cam.pos.y;
    stepFlyCam(cam, { fwd: 1 }, 0.1);
    assert.ok(cam.pos.y > y0, 'pitched up climbs');
});

test('strafe right moves along the horizontal right vector', () => {
    const cam = createFlyCam(0, 0, 0);
    stepFlyCam(cam, { strafe: 1 }, 0.1);
    near(cam.pos.x, FLY_SPEED * 0.1);
    near(cam.pos.z, 0);
    cam.yaw = Math.PI / 2;       // facing +X: right is +Z
    stepFlyCam(cam, { strafe: 1 }, 0.1);
    near(cam.pos.z, FLY_SPEED * 0.1);
});

test('up/down flies the world Y axis', () => {
    const cam = createFlyCam(0, 5, 0);
    stepFlyCam(cam, { up: 1 }, 0.1);
    near(cam.pos.y, 5 + FLY_SPEED * 0.1);
    stepFlyCam(cam, { up: -1 }, 0.05);
    near(cam.pos.y, 5 + FLY_SPEED * 0.1 - FLY_SPEED * 0.05);
});

test('boost multiplies the distance', () => {
    const a = createFlyCam(0, 0, 0);
    const b = createFlyCam(0, 0, 0);
    stepFlyCam(a, { fwd: 1 }, 0.1, 1);
    stepFlyCam(b, { fwd: 1 }, 0.1, FLY_BOOST);
    near(Math.abs(b.pos.z), Math.abs(a.pos.z) * FLY_BOOST);
});

test('dt is clamped and negative dt never moves', () => {
    const cam = createFlyCam(0, 0, 0);
    stepFlyCam(cam, { fwd: 1 }, 999);
    near(cam.pos.z, -FLY_SPEED * 0.1);
    stepFlyCam(cam, { fwd: 1 }, -1);
    near(cam.pos.z, -FLY_SPEED * 0.1);
});

test('pitch clamps at the limit', () => {
    const cam = createFlyCam(0, 0, 0);
    turnFlyCam(cam, 0, 99);
    near(cam.pitch, PITCH_LIMIT);
    turnFlyCam(cam, 0, -999);
    near(cam.pitch, -PITCH_LIMIT);
    near(clampPitch(0.2), 0.2);
});

test('lookAt faces the target', () => {
    const cam = createFlyCam(0, 0, 0);
    flycamLookAt(cam, 10, 0, 0);          // east
    near(cam.yaw, Math.PI / 2); near(cam.pitch, 0);
    flycamLookAt(cam, 0, 0, -10);         // north (-Z)
    near(cam.yaw, 0);
    flycamLookAt(cam, 5, 5, 0);           // up-east: pitch +45deg
    near(cam.pitch, Math.PI / 4);
});

test('lookAt straight down keeps a finite yaw and clamps the pitch', () => {
    const cam = createFlyCam(0, 10, 0, 0.7);
    flycamLookAt(cam, 0, 0, 0);
    near(cam.yaw, 0.7);                   // undefined yaw kept
    near(cam.pitch, -PITCH_LIMIT);
    const d = flycamDir(cam);
    assert.ok(Number.isFinite(d.x + d.y + d.z));
    assert.ok(d.y < 0);
});

// ------------------------------------------------------------- presets --

test('deckBounds finds the overpass deck of track2', () => {
    const d = deckBounds(track2);
    assert.ok(d, 'track2 carries a deck');
    near(d.xMin, 184); near(d.xMax, 200);
    near(d.zMin, 160); near(d.zMax, 240);
    near(d.cx, 192); near(d.cz, 200);
    near(d.top, 6);
});

test('a track without a deck yields no bounds and no presets', () => {
    assert.equal(deckBounds(track1), null);
    assert.deepEqual(bridgePresets(track1), []);
});

test('track3 is hilly but deck-less, so bridge presets cannot serve it',
    () => {
        assert.equal(deckBounds(track3), null);
        assert.deepEqual(bridgePresets(track3), []);
    });

test('overviewPreset frames any track, deck or none', () => {
    for (const [name, t] of [['track1', track1], ['track3', track3]]) {
        const p = overviewPreset(t);
        assert.equal(p.name, 'overview');
        for (const v of [p.pos.x, p.pos.y, p.pos.z,
                p.look.x, p.look.y, p.look.z]) {
            assert.ok(Number.isFinite(v), name + ' has a non-finite value');
        }
        assert.ok(p.pos.y >= 1, name + ' overview sits too low');
    }
});

test('the overview aim round-trips and is never straight down', () => {
    for (const t of [track1, track2, track3]) {
        const p = overviewPreset(t);
        const cam = createFlyCam(p.pos.x, p.pos.y, p.pos.z);
        flycamLookAt(cam, p.look.x, p.look.y, p.look.z);
        const d = flycamDir(cam);
        const tx = p.look.x - p.pos.x;
        const ty = p.look.y - p.pos.y;
        const tz = p.look.z - p.pos.z;
        const len = Math.hypot(tx, ty, tz);
        near(d.x, tx / len);
        near(d.y, ty / len);
        near(d.z, tz / len);
        assert.ok(Math.abs(d.y) < 0.99, 'overview aims straight down');
    }
});

test('bridgePresets covers the bridge from every side', () => {
    const list = bridgePresets(track2);
    const names = list.map((p) => p.name);
    for (const want of ['crossing', 'deck north', 'deck south', 'top',
            'under deck', 'ramp north', 'ramp south']) {
        assert.ok(names.includes(want), 'missing preset: ' + want);
    }
    assert.equal(new Set(names).size, names.length);
});

test('every preset pose is finite and clear of the ground', () => {
    for (const p of bridgePresets(track2)) {
        for (const v of [p.pos.x, p.pos.y, p.pos.z,
                p.look.x, p.look.y, p.look.z]) {
            assert.ok(Number.isFinite(v), p.name + ' has a non-finite value');
        }
        assert.ok(p.pos.y >= 1, p.name + ' sits too low');
    }
});

test('every preset look direction round-trips through the flycam', () => {
    for (const p of bridgePresets(track2)) {
        const cam = createFlyCam(p.pos.x, p.pos.y, p.pos.z);
        flycamLookAt(cam, p.look.x, p.look.y, p.look.z);
        const d = flycamDir(cam);
        const tx = p.look.x - p.pos.x;
        const ty = p.look.y - p.pos.y;
        const tz = p.look.z - p.pos.z;
        const len = Math.hypot(tx, ty, tz);
        near(d.x, tx / len);
        near(d.y, ty / len);
        near(d.z, tz / len);
    }
});

test('the under-deck preset stands on the ground road beneath the deck',
    () => {
        const p = bridgePresets(track2)
            .find((q) => q.name === 'under deck');
        assert.ok(p, 'track2 marks under-deck cells');
        assert.ok(p.pos.y < 3, 'preset stays at ground level');
        const d = deckBounds(track2);
        assert.ok(p.pos.z > d.zMin && p.pos.z < d.zMax);
    });