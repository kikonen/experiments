import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// tilemap.js is pure (tiledefs only), so no three stub is needed here.
const { loadTrack, cellElev, cornerHeights, rampAxis, blockKind,
    CORRIDOR_H } = await import('../src/track/tilemap.js');

const json = JSON.parse(readFileSync(
    new URL('../src/track/track2.json', import.meta.url), 'utf8'));
const track = loadTrack(json);

const maxElev = track.elev.reduce((m, v) => Math.max(m, v), 0);

// Corner order NW, NE, SE, SW; north = -Z. Edge views in shared-seam order:
// south edge reads [se, sw] so it lines up with the next cell's [nw, ne].
const N = (h) => [h[0], h[1]];
const S = (h) => [h[3], h[2]];
const W = (h) => [h[0], h[3]];
const E = (h) => [h[1], h[2]];

// ------------------------------------------------------------- constants --

test('CORRIDOR_H is the 4 m contract value', () => {
    assert.equal(CORRIDOR_H, 4);
});

// -------------------------------------------------------- plain vs deck --

test('cornerHeights is null on plain ground cells', () => {
    const ground = [
        [0, 0], [10, 10],          // open field
        [22, 21], [25, 25],        // grass beside the deck (cliff, not ramp)
        [23, 18], [24, 18],        // ground road at the north foot
        [22, 30],                  // ground road west of the south ramp
        [23, 31],                  // ground road south of the ramp foot
        [22, 26],                  // under-marked ground outside the deck
    ];
    for (const [c, r] of ground) {
        assert.equal(cornerHeights(track, c, r), null, `${c},${r}`);
    }
});

test('cornerHeights on flat deck cells is [e, e, e, e]', () => {
    const deck = [[23, 22], [24, 22], [23, 25], [24, 28]];
    for (const [c, r] of deck) {
        const e = cellElev(track, c, r);
        assert.deepEqual(cornerHeights(track, c, r), [e, e, e, e],
            `${c},${r}`);
    }
    // tunnel deck keeps its full top; the generator carves the corridor
    const tunnel = [[23, 26], [24, 26], [23, 27], [24, 27]];
    for (const [c, r] of tunnel) {
        const e = cellElev(track, c, r);
        assert.deepEqual(cornerHeights(track, c, r), [e, e, e, e],
            `${c},${r}`);
    }
});

// ------------------------------------------------------ north continuity --

test('north ramp foot lands on the ground neighbour', () => {
    for (const c of [23, 24]) {
        const foot = cornerHeights(track, c, 19);
        const ground = cellElev(track, c, 18);
        assert.equal(ground, 0);
        assert.deepEqual(N(foot), [ground, ground], `col ${c} foot`);
    }
});

test('adjacent ramp cells share exact edge heights', () => {
    for (const c of [23, 24]) {
        // ramp-to-ramp: rows 19 -> 20 -> 21
        assert.deepEqual(S(cornerHeights(track, c, 19)),
            N(cornerHeights(track, c, 20)), `ramp ramp ${c} 19/20`);
        assert.deepEqual(S(cornerHeights(track, c, 20)),
            N(cornerHeights(track, c, 21)), `ramp ramp ${c} 20/21`);
        // ramp-to-deck: row 21 -> 22
        assert.deepEqual(S(cornerHeights(track, c, 21)),
            N(cornerHeights(track, c, 22)), `ramp deck ${c} 21/22`);
        // side-by-side seam between the two ramp columns
        assert.deepEqual(E(cornerHeights(track, c, 20)),
            W(cornerHeights(track, c === 23 ? 24 : 23, 20)),
            `side seam row 20 ${c}`);
    }
});

test('south ramp cells share edges down to the deck and the foot', () => {
    for (const c of [23, 24]) {
        // deck 28 -> ramp 29 -> ramp 30 -> ground
        assert.deepEqual(S(cornerHeights(track, c, 28)),
            N(cornerHeights(track, c, 29)), `col ${c} 28/29`);
        assert.deepEqual(S(cornerHeights(track, c, 29)),
            N(cornerHeights(track, c, 30)), `col ${c} 29/30`);
        // the foot lands on the ground-level neighbour
        assert.deepEqual(S(cornerHeights(track, c, 30)), [0, 0],
            `col ${c} foot`);
        // side-by-side seam between the two ramp columns
        assert.deepEqual(E(cornerHeights(track, c, 29)),
            W(cornerHeights(track, c === 23 ? 24 : 23, 29)),
            `side seam row 29 ${c}`);
        assert.deepEqual(E(cornerHeights(track, c, 30)),
            W(cornerHeights(track, c === 23 ? 24 : 23, 30)),
            `side seam row 30 ${c}`);
    }
});

// ------------------------------------------------------------- rampAxis --

test('rampAxis is ns on the north and south ramp cells', () => {
    const ramps = [[23, 19], [24, 19], [23, 20], [24, 20], [23, 21],
        [24, 21], [23, 29], [24, 29], [23, 30], [24, 30]];
    for (const [c, r] of ramps) {
        assert.equal(rampAxis(track, c, r), 'ns', `${c},${r}`);
    }
});

test('rampAxis is null on flat deck, ground and non-surface cells', () => {
    const flat = [[23, 22], [24, 25], [23, 28],
        [22, 21], [23, 18], [22, 30]];
    for (const [c, r] of flat) {
        assert.equal(rampAxis(track, c, r), null, `${c},${r}`);
    }
});

// ------------------------------------------------------------ blockKind --

test('blockKind is wedge on ramp cells', () => {
    const wedges = [[23, 19], [24, 19], [23, 20], [24, 20], [23, 21],
        [24, 21], [23, 29], [24, 29], [23, 30], [24, 30]];
    for (const [c, r] of wedges) {
        assert.equal(blockKind(track, c, r), 'wedge', `${c},${r}`);
    }
});

test('blockKind is tunnel on the deck over the underpass', () => {
    for (const [c, r] of [[23, 26], [24, 26], [23, 27], [24, 27]]) {
        assert.equal(blockKind(track, c, r), 'tunnel', `${c},${r}`);
    }
});

test('blockKind is box on the rest of the deck', () => {
    const boxes = [[23, 22], [24, 22], [23, 23], [24, 24], [23, 25],
        [24, 25], [23, 28], [24, 28]];
    for (const [c, r] of boxes) {
        assert.equal(blockKind(track, c, r), 'box', `${c},${r}`);
    }
});

test('blockKind is null on plain ground', () => {
    const ground = [[0, 0], [10, 10], [22, 21], [23, 18], [22, 30],
        [23, 31], [22, 26], [25, 27]];
    for (const [c, r] of ground) {
        assert.equal(blockKind(track, c, r), null, `${c},${r}`);
    }
});

// ------------------------------------------------------- out of bounds ---

test('out-of-bounds cells answer null everywhere', () => {
    assert.equal(cornerHeights(track, -1, 5), null);
    assert.equal(cornerHeights(track, track.cols, 5), null);
    assert.equal(cornerHeights(track, 5, -1), null);
    assert.equal(rampAxis(track, -1, 0), null);
    assert.equal(rampAxis(track, 0, track.rows), null);
    assert.equal(blockKind(track, -1, -1), null);
    assert.equal(blockKind(track, track.cols, track.rows), null);
});

// ------------------------------------------------------- whole-grid scan --

test('whole grid: no NaN, heights in range, kinds consistent', () => {
    for (let r = 0; r < track.rows; r++) {
        for (let c = 0; c < track.cols; c++) {
            const at = `${c},${r}`;
            const h = cornerHeights(track, c, r);
            if (h !== null) {
                assert.equal(h.length, 4, at);
                for (const v of h) {
                    assert.ok(Number.isFinite(v), `NaN at ${at}`);
                    assert.ok(v >= 0 && v <= maxElev,
                        `${v} out of [0, ${maxElev}] at ${at}`);
                }
            }
            const axis = rampAxis(track, c, r);
            assert.ok(axis === null || axis === 'ns' || axis === 'ew',
                `bad axis ${axis} at ${at}`);
            const kind = blockKind(track, c, r);
            assert.ok(kind === null
                || kind === 'box' || kind === 'wedge' || kind === 'tunnel',
                `bad kind ${kind} at ${at}`);
            assert.equal(kind === 'wedge', axis !== null,
                `wedge/axis mismatch at ${at}`);
            if (kind !== null) {
                assert.ok(h !== null, `kind without heights at ${at}`);
            }
        }
    }
});
