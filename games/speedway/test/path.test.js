import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// path.js pulls tilemap.js -> tiles.js -> bare 'three'; register the stub
// hook BEFORE the dynamic imports below (same pattern as tilemap.test.js).
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, solidAt, solidPropAt, gripAt } =
    await import('../src/track/tilemap.js');
const { createPath } = await import('../src/track/path.js');

// Synthetic 24x24 track: 2-tile rock border, 2-tile road ring right inside
// the border, grass interior. Road ring hugging the border keeps a rock
// start within a couple of snap rings of road (grip >= 0.85).
const TS = 8;
const COLS = 24;
const ROWS = 24;
const tiles = [];
for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
        let id = 0;
        if (col < 2 || col >= 22 || row < 2 || row >= 22) id = 5;
        else if (col <= 3 || col >= 18 || row <= 3 || row >= 18) id = 1;
        tiles.push(id);
    }
}
const track = loadTrack({
    name: 'test ring',
    tileSize: TS,
    cols: COLS,
    rows: ROWS,
    tiles,
    props: [],
    start: { x: 7, y: 8, heading: 0 },
    checkpoints: [{ x: 7, y: 7 }, { x: 16, y: 7 }, { x: 16, y: 16 },
        { x: 7, y: 16 }],
    laps: 3,
});
const path = createPath(track);

// Checkpoint world coords: (56,56) (128,56) (128,128) (56,128); each side
// is 72 m, loopLen 288 m.
const LOOP_LEN = 288;
const EPS = 1e-6;

function assertVec(actual, expected, msg) {
    assert.ok(Math.abs(actual - expected) < EPS, `${msg}: ${actual} != ${expected}`);
}

test('project on a segment returns point, direction and arc distance', () => {
    const p = path.project(92, 56); // midway along cp0 -> cp1
    assertVec(p.x, 92, 'x');
    assertVec(p.z, 56, 'z');
    assertVec(p.dirX, 1, 'dirX');
    assertVec(p.dirZ, 0, 'dirZ');
    assertVec(p.s, 36, 's');
});

test('project wraps: point near cp0 on the last segment has s near loopLen', () => {
    const p = path.project(56, 60); // last segment cp3 -> cp0, 4 m before cp0
    assertVec(p.x, 56, 'x');
    assertVec(p.z, 60, 'z');
    assertVec(p.dirX, 0, 'dirX');
    assertVec(p.dirZ, -1, 'dirZ');
    assertVec(p.s, LOOP_LEN - 4, 's');
});

test('behind with 0 meters equals project', () => {
    const p = path.project(92, 56);
    const b = path.behind(92, 56, 0);
    assertVec(b.x, p.x, 'x');
    assertVec(b.z, p.z, 'z');
    assertVec(b.dirX, p.dirX, 'dirX');
    assertVec(b.dirZ, p.dirZ, 'dirZ');
});

test('behind walks back along a straight segment', () => {
    // Input sits 48 m along cp0 -> cp1; 5 m back is 43 m along.
    const b = path.behind(104, 56, 5);
    assertVec(b.x, 56 + 43, 'x');
    assertVec(b.z, 56, 'z');
    assertVec(b.dirX, 1, 'dirX');
    assertVec(b.dirZ, 0, 'dirZ');
});

test('behind wraps around the loop and crosses segment boundaries', () => {
    const a = path.behind(92, 56, LOOP_LEN + 3);
    const b = path.behind(92, 56, 3);
    assertVec(a.x, b.x, 'x');
    assertVec(a.z, b.z, 'z');
    assertVec(a.dirX, b.dirX, 'dirX');
    assertVec(a.dirZ, b.dirZ, 'dirZ');
    // 80 m back from s=36 lands on the last segment: s = 244, d = 28 from cp3.
    const c = path.behind(92, 56, 80);
    assertVec(c.x, 56, 'x');
    assertVec(c.z, 128 - 28, 'z');
    assertVec(c.dirX, 0, 'dirX');
    assertVec(c.dirZ, -1, 'dirZ');
});

test('progress measures arc metres from the gate, the last checkpoint', () => {
    assertVec(path.progress(56, 128), 0, 'standing on the gate');
    assertVec(path.progress(56, 60), 68, '4 m short of the gate');
    assertVec(path.progress(61, 56), 77, '5 m past cp0, 77 m past the gate');
});

test('progress ranks a car far along the lap ahead of one just past the gate', () => {
    // Raw `s` inverts this pair (68 vs 217) because s counts from cp0, not
    // from the gate — the ranking bug the catch-up rule must not repeat.
    const far = path.progress(124, 56);
    const fresh = path.progress(56, 127);
    assert.ok(far > fresh, `far ${far} must lead fresh ${fresh}`);
});

test('roadSnap escapes a rock border tile onto high-grip ground', () => {
    const r = path.roadSnap(4, 4); // centre of the border tile (0, 0)
    assert.ok(!solidAt(track, r.x, r.z), 'snapped point is not solid');
    assert.ok(!solidPropAt(track, r.x, r.z), 'snapped point is clear of props');
    assert.ok(gripAt(track, r.x, r.z) >= 0.85, 'snapped surface has high grip');
    const dist = Math.hypot(r.x - 4, r.z - 4);
    assert.ok(dist <= 10 * TS, `snapped within 10 tiles (${dist} m)`);
});

test('roadSnap returns an already-valid point unchanged', () => {
    const r = path.roadSnap(24, 96); // road ring centreline
    assert.equal(r.x, 24);
    assert.equal(r.z, 96);
});

test('roadSnap with minGrip climbs from grass onto the road ring', () => {
    // (40, 96) is interior grass; the road band starts within 3 snap rings.
    const r = path.roadSnap(40, 96, 0.85);
    assert.ok(!solidAt(track, r.x, r.z), 'snapped point is not solid');
    assert.ok(gripAt(track, r.x, r.z) >= 0.99, 'landed on road, not grass');
    const dist = Math.hypot(r.x - 40, r.z - 96);
    assert.ok(dist <= 10 * TS, `within 10 tiles (${dist} m)`);
});

test('roadSnap with minGrip falls back to free ground when no road nearby', () => {
    // Map centre is grass with the road ring beyond the 10-ring reach.
    const r = path.roadSnap(96, 96, 0.85);
    assert.ok(Number.isFinite(r.x) && Number.isFinite(r.z), 'finite point');
    assert.ok(!solidAt(track, r.x, r.z), 'fallback point is not solid');
});

test('pair places slots 2*lat apart around the midpoint', () => {
    const [a, b] = path.pair(50, 60, 1, 0, 3);
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) - 6 < EPS, 'slots 2*lat apart');
    assertVec((a.x + b.x) / 2, 50, 'midpoint x');
    assertVec((a.z + b.z) / 2, 60, 'midpoint z');
    assertVec(a.heading, Math.atan2(0, 1), 'slot 0 heading');
    assertVec(b.heading, Math.atan2(0, 1), 'slot 1 heading');
    assert.ok(a.z < b.z, 'slot 0 is left of travel (-z for heading 0)');
});

test('pair with car-width lat stays on the road ring', () => {
    // dir (0, 1) along the left road band centreline x = 24.
    const [a, b] = path.pair(24, 96, 0, 1, 2.6);
    assert.ok(!solidAt(track, a.x, a.z), 'slot 0 on drivable ground');
    assert.ok(!solidAt(track, b.x, b.z), 'slot 1 on drivable ground');
});

test('far-outside inputs stay finite and do not throw', () => {
    const p = path.project(1e4, 1e4);
    const b = path.behind(1e4, 0, 10);
    const r = path.roadSnap(1e4, 0);
    const [a, c] = path.pair(1e4, 0, 1, 0, 2);
    for (const v of [p.x, p.z, p.dirX, p.dirZ, p.s, b.x, b.z, b.dirX, b.dirZ,
        r.x, r.z, a.x, a.z, a.heading, c.x, c.z, c.heading]) {
        assert.ok(Number.isFinite(v), `finite value, got ${v}`);
    }
});