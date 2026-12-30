import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// tilemap.js pulls the tile defs through tiles.js, which imports three —
// register the stub hook BEFORE the dynamic imports below.
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, elevAt, surfacesAt, surfaceNearest, rideHeight,
    cellTilt, topAt } =
    await import('../src/track/tilemap.js');

const TS = 8;
const COLS = 8;
const ROWS = 8;

// Synthetic "bridge" track: a north-south deck on cols 3-4 with ramps at both
// ends (0, 2, 4, 6, 6, 4, 2, 0), and an east-west ground road crossing it on
// row 3. The crossing cells cols 2-5 on row 3 also carry the ground level.
const tiles = new Array(COLS * ROWS).fill(1);
const elev = [];
const DECK = [0, 2, 4, 6, 6, 4, 2, 0];
for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
        elev.push(col === 3 || col === 4 ? DECK[row] : 0);
    }
}
const under = [];
for (let col = 2; col <= 5; col++) under.push({ c: col, r: 3, h: 0 });

function makeTrack(extra = {}) {
    return loadTrack({
        name: 'bridge',
        tileSize: TS,
        cols: COLS,
        rows: ROWS,
        tiles: tiles.slice(),
        elev: elev.slice(),
        under,
        props: [],
        start: { x: 1, y: 1, heading: 0 },
        checkpoints: [{ x: 1, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 6 },
            { x: 1, y: 6 }],
        laps: 3,
        ...extra,
    });
}

const track = makeTrack();

// World point at the centre of a cell.
function at(col, row) {
    return [(col + 0.5) * TS, (row + 0.5) * TS];
}

test('a track without under stays single-level everywhere', () => {
    const flat = makeTrack({ under: undefined });
    assert.equal(flat.under, null);
    assert.equal(flat.underIndex, null);
    const [wx, wz] = at(3, 3);
    assert.deepEqual(surfacesAt(flat, wx, wz), [elevAt(flat, wx, wz)]);
    assert.equal(surfaceNearest(flat, wx, wz, 0), elevAt(flat, wx, wz));
    assert.equal(surfaceNearest(flat, wx, wz, null), elevAt(flat, wx, wz));
});

test('loadTrack rejects malformed under entries', () => {
    assert.throws(() => makeTrack({ under: 'nope' }), /Invalid track data/);
    assert.throws(() => makeTrack({ under: [{ c: 1, r: 1 }] }),
        /Invalid track data/);
    assert.throws(() => makeTrack({ under: [{ c: 1.5, r: 1, h: 0 }] }),
        /Invalid track data/);
    assert.throws(() => makeTrack({ under: [{ c: 99, r: 1, h: 0 }] }),
        /Invalid track data/);
    assert.throws(() => makeTrack({ under: [{ c: 1, r: -1, h: 0 }] }),
        /Invalid track data/);
    assert.throws(() => makeTrack({ under: [{ c: 1, r: 1, h: 'flat' }] }),
        /Invalid track data/);
});

test('under cells offer the topmost surface plus the lower level', () => {
    const [wx, wz] = at(3, 3);
    const list = surfacesAt(track, wx, wz);
    assert.equal(list[0], 6, 'topmost first');
    assert.equal(list.length, 2, 'deck and ground');
    assert.ok(list.includes(0), 'the ground level under the deck');
});

test('a cell without under offers exactly one surface', () => {
    const [wx, wz] = at(1, 1);
    assert.deepEqual(surfacesAt(track, wx, wz), [0]);
    const [dx, dz] = at(3, 1);
    assert.deepEqual(surfacesAt(track, dx, dz), [elevAt(track, dx, dz)]);
});

test('a lower level equal to the topmost is not listed twice', () => {
    const dup = makeTrack({ under: [...under, { c: 1, r: 1, h: 0 }] });
    const [wx, wz] = at(1, 1);
    assert.deepEqual(surfacesAt(dup, wx, wz), [0]);
});

test('one cell can carry several lower levels', () => {
    const multi = makeTrack({ under: [...under, { c: 3, r: 3, h: 3 }] });
    const [wx, wz] = at(3, 3);
    const list = surfacesAt(multi, wx, wz);
    assert.equal(list[0], 6, 'topmost stays first');
    assert.equal(list.length, 3);
    assert.ok(list.includes(0) && list.includes(3), 'both lower levels');
});

test('surfaceNearest keeps a ground car on the ground under the deck', () => {
    const [wx, wz] = at(3, 3);
    assert.equal(surfaceNearest(track, wx, wz, 0), 0, 'ground stays ground');
    assert.equal(surfaceNearest(track, wx, wz, 6), 6, 'deck stays deck');
    assert.equal(surfaceNearest(track, wx, wz, null), 6, 'no level yet');
});

test('surfaceNearest holds the ground through the deck approach bleed', () => {
    // Just inside cell (2, 3), the bilinear topmost already climbs towards
    // the deck; the marked ground level keeps a ground car at 0.
    const wx = 2.9 * TS;
    const wz = 3.5 * TS;
    assert.ok(elevAt(track, wx, wz) > 2, 'topmost bleeds up before the deck');
    assert.equal(surfaceNearest(track, wx, wz, 0), 0, 'ground car is not lifted');
    assert.equal(surfaceNearest(track, wx, wz, 6), elevAt(track, wx, wz),
        'a deck car follows the topmost');
});

test('a ramp offers one surface and glides instead of snapping', () => {
    const [wx, wz] = at(3, 1);
    assert.equal(elevAt(track, wx, wz), 2);
    assert.equal(surfaceNearest(track, wx, wz, 0), 2, 'glides up the ramp');
    assert.equal(surfaceNearest(track, wx, wz, 4), 2, 'and stays on the ramp');
});

test('points outside the grid fall back to the topmost surface', () => {
    for (const [wx, wz] of [[-100, -100], [1e4, 1e4]]) {
        const list = surfacesAt(track, wx, wz);
        assert.equal(list.length, 1, 'no lower level out of bounds');
        assert.equal(list[0], elevAt(track, wx, wz));
        assert.equal(surfaceNearest(track, wx, wz, 6), list[0]);
        assert.equal(rideHeight(track, wx, wz, 6), list[0]);
    }
});

test('rideHeight keeps a car beside the deck off the invisible slope', () => {
    // Cell (2, 2) carries no under mark: the deck one column over bleeds
    // into its bilinear, but the cell itself is flat ground. The nearest
    // sync rode that invisible slope; the flat cell level does not.
    const wx = 2.9 * TS;
    const wz = 2.5 * TS;
    assert.ok(elevAt(track, wx, wz) > 1, 'the topmost bleeds beside the deck');
    assert.equal(surfaceNearest(track, wx, wz, 0), elevAt(track, wx, wz),
        'the nearest sync rides the bleed');
    assert.equal(rideHeight(track, wx, wz, 0), 0, 'a ground car stays down');
    assert.equal(rideHeight(track, wx, wz, null), 0, 'first ride reads flat');
    assert.equal(cellTilt(track, 2, 2), null,
        'the cell beside the deck is not a ramp');
});

test('rideHeight rides the rendered wedge on ramp cells', () => {
    const [wx, wz] = at(3, 1);
    assert.ok(cellTilt(track, 3, 1), 'the ramp cell tilts');
    assert.equal(elevAt(track, wx, wz), 2, 'the cell level is the high side');
    // The block render draws this cell as a wedge: its north edge drops to
    // the foot, so the centre stands at the midpoint, not at the cell level.
    assert.equal(topAt(track, wx, wz), 1, 'the wedge top is the midpoint');
    assert.equal(rideHeight(track, wx, wz, 0), 1,
        'rides the wedge, not the cell top');
    assert.equal(rideHeight(track, wx, wz, 4), 1, 'stays on the wedge');
    assert.equal(rideHeight(track, wx, wz, null), 1, 'first ride reads it too');
    const [gx, gz] = [3.5 * TS, 1.25 * TS];
    assert.equal(rideHeight(track, gx, gz, 0), 0.5, 'glides from the foot');
});

test('rideHeight keeps the marked corridor and the deck level', () => {
    const cx = 2.9 * TS;
    const cz = 3.5 * TS;
    assert.equal(cellTilt(track, 2, 3), null, 'the corridor cell is flat');
    assert.equal(rideHeight(track, cx, cz, 0), 0, 'ground stays ground');
    assert.equal(rideHeight(track, cx, cz, null), 0, 'first ride reads flat');
    const [dx, dz] = at(3, 3);
    // Every elevated cell of this 2 m-per-row profile is a wedge: its north
    // neighbour sits under LEVEL_JOIN, so the deck centre rides the wedge.
    assert.equal(topAt(track, dx, dz), 5, 'the deck cell is a wedge here');
    assert.equal(rideHeight(track, dx, dz, 6), 5, 'the deck car stays up');
    assert.equal(rideHeight(track, dx, dz, 0), 0, 'a ground car stays down');
});
