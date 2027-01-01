// The summit rule: an elevated surface cell strictly higher than every
// same-tile neighbour has no gradient, so rampAxis bails and it renders as a
// flat box with a cliff on each side. loadTrack rejects it; a two-cell top is
// smooth. A one-cell DIP is allowed - a descending wedge drops its foot onto
// the height the box already sits on, so it stays continuous.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, rideHeight } = await import('../src/track/tilemap.js');

const TS = 8;
const COLS = 12;
const ROWS = 7;

// All-road grid so a profile laid on one row has same-tile neighbours on
// every side; the rest of the grid stays at ground level.
function grid(rows) {
    const tiles = new Array(COLS * ROWS).fill(1);
    const elev = new Array(COLS * ROWS).fill(0);
    for (const [row, cells] of Object.entries(rows)) {
        for (const [col, h] of Object.entries(cells)) {
            elev[Number(row) * COLS + Number(col)] = h;
        }
    }
    return {
        name: 'summit probe', tileSize: TS, cols: COLS, rows: ROWS, tiles,
        elev, start: { x: 0.5, y: 1.5, heading: 0 },
        checkpoints: [{ x: 0.5, y: 1.5 }, { x: 6.5, y: 1.5 },
            { x: 6.5, y: 5.5 }],
    };
}

const crest1 = { 1: { 2: 1, 3: 2, 4: 3, 5: 2, 6: 1 } };
const crest2 = { 1: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 7: 1 } };
const dip1 = { 3: { 1: 3, 2: 3, 3: 2, 4: 1, 5: 2, 6: 3, 7: 3 } };

test('a one-cell summit is rejected, and names the cell', () => {
    assert.throws(() => loadTrack(grid(crest1)), /isolated peak at \(4, 1\)/);
});

test('the same crest with a two-cell top loads', () => {
    const t = loadTrack(grid(crest2));
    assert.equal(t.elev[1 * COLS + 4], 3);
    assert.equal(t.elev[1 * COLS + 5], 3);
});

test('a one-cell dip is allowed - the rule is about peaks', () => {
    const t = loadTrack(grid(dip1));
    assert.equal(t.elev[3 * COLS + 4], 1);
});

test('a two-cell crest rides smoothly, no launch at the top', () => {
    const t = loadTrack(grid(crest2));
    const wz = 1.5 * TS;
    let prev = null;
    let worst = 0;
    for (let wx = 1.5 * TS; wx <= 7.5 * TS; wx += 0.25) {
        const h = rideHeight(t, wx, wz, null);
        if (prev !== null) worst = Math.max(worst, Math.abs(h - prev));
        prev = h;
    }
    // A quarter-cell sample of a 1 m per cell grade moves 0.25 m; anything
    // near a full cell is the box cliff, not the wedge.
    assert.ok(worst < 0.4, 'ride height stepped ' + worst.toFixed(2) + ' m');
});

test('a one-cell dip rides continuously through the bottom', () => {
    const t = loadTrack(grid(dip1));
    const wz = 3.5 * TS;
    let prev = null;
    let worst = 0;
    for (let wx = 1.5 * TS; wx <= 7.5 * TS; wx += 0.25) {
        const h = rideHeight(t, wx, wz, null);
        if (prev !== null) worst = Math.max(worst, Math.abs(h - prev));
        prev = h;
    }
    assert.ok(worst < 0.5, 'ride height stepped ' + worst.toFixed(2) + ' m');
});

test('the shipped tracks carry no isolated peak', () => {
    for (const name of ['track1', 'track2']) {
        const json = JSON.parse(readFileSync(
            new URL('../src/track/' + name + '.json', import.meta.url),
            'utf8'));
        assert.doesNotThrow(() => loadTrack(json), name + ' trips the rule');
    }
});