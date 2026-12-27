import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// tilemap.js reaches tiles.js, which imports three — register the stub
// hook BEFORE the dynamic imports below.
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack } = await import('../src/track/tilemap.js');

const json = JSON.parse(
    readFileSync(new URL('../src/track/track1.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const ts = track.tileSize;

// Tile ids: 0 grass, 1 road, 2 dirt, 3 sand, 4 water (solid), 5 rock (solid).
const HOUSES = new Set([10, 11, 12]);
const SMALL = new Set([9, 13, 14, 15]);

function tileAtTileCoords(x, y) {
    const col = Math.floor(x);
    const row = Math.floor(y);
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return 5;
    }
    return track.tiles[row * track.cols + col];
}

// Metres from a point (tile coords) to the nearest cell of a tile with an id
// in ids; Infinity when no such tile is near.
function nearestTileDist(px, py, ids) {
    let best = Infinity;
    const fx = Math.floor(px);
    const fy = Math.floor(py);
    for (let ty = fy - 2; ty <= fy + 2; ty++) {
        for (let tx = fx - 2; tx <= fx + 2; tx++) {
            if (tx < 0 || ty < 0 || tx >= track.cols || ty >= track.rows) {
                continue;
            }
            if (!ids.has(track.tiles[ty * track.cols + tx])) continue;
            const dx = Math.max(tx - px, 0, px - (tx + 1));
            const dy = Math.max(ty - py, 0, py - (ty + 1));
            best = Math.min(best, Math.hypot(dx, dy) * ts);
        }
    }
    return best;
}

test('checkpoints sit on drivable non-grass tile', () => {
    for (let i = 0; i < track.checkpoints.length; i++) {
        const c = track.checkpoints[i];
        const t = tileAtTileCoords(c.x, c.y);
        assert.ok([1, 2, 3].includes(t),
            `checkpoint ${i} (${c.x}, ${c.y}) on tile ${t}`);
    }
});

test('checkpoint segments never cross water or rock', () => {
    const cps = track.checkpoints;
    const bad = new Set([4, 5]);
    for (let i = 0; i < cps.length; i++) {
        const a = cps[i];
        const b = cps[(i + 1) % cps.length];
        for (const f of [0.2, 0.4, 0.6, 0.8]) {
            const x = a.x + (b.x - a.x) * f;
            const y = a.y + (b.y - a.y) * f;
            const t = tileAtTileCoords(x, y);
            assert.ok(!bad.has(t),
                `segment ${i}->${(i + 1) % cps.length} at ${f} hits `
                + `tile ${t} at (${x.toFixed(2)}, ${y.toFixed(2)})`);
        }
    }
});

test('houses keep clear of road, water and rock', () => {
    const road = new Set([1]);
    const hazard = new Set([4, 5]);
    for (const p of track.props) {
        if (!HOUSES.has(p.tile)) continue;
        assert.ok(nearestTileDist(p.x, p.y, road) > 7.0,
            `house (${p.x}, ${p.y}) too close to road`);
        assert.ok(nearestTileDist(p.x, p.y, hazard) > 7.5,
            `house (${p.x}, ${p.y}) too close to water/rock`);
    }
});

test('fences, bushes, signs and tires stay off the road', () => {
    const road = new Set([1]);
    for (const p of track.props) {
        if (!SMALL.has(p.tile)) continue;
        assert.ok(nearestTileDist(p.x, p.y, road) > 1.6,
            `prop tile ${p.tile} (${p.x}, ${p.y}) on the road`);
    }
});

test('flags flank the track: two per checkpoint', () => {
    const flags = track.props.filter((p) => p.tile === 16);
    assert.equal(flags.length, 2 * track.checkpoints.length);
});

test('all props are inside the map', () => {
    for (const p of track.props) {
        assert.ok(p.x >= 0 && p.x <= track.cols,
            `prop (${p.x}, ${p.y}) outside map in x`);
        assert.ok(p.y >= 0 && p.y <= track.rows,
            `prop (${p.x}, ${p.y}) outside map in y`);
    }
});

test('trees and boulders keep clear of the road', () => {
    const road = new Set([1]);
    // Collision radii (tilemap.js PROP_RADIUS): tree 1.4 m, boulder 1.6 m.
    // Tree canopies are ~2.7 m wide, so trunks stay >= 2.5 m and boulders
    // >= 2 m from any road tile.
    for (const p of track.props) {
        if (p.tile === 6) {
            assert.ok(nearestTileDist(p.x, p.y, road) > 2.5,
                `tree (${p.x}, ${p.y}) too close to road`);
        } else if (p.tile === 7) {
            assert.ok(nearestTileDist(p.x, p.y, road) > 2.0,
                `boulder (${p.x}, ${p.y}) too close to road`);
        }
    }
});

test('roadside density: plenty of scenery along the track', () => {
    const count = (tile) => track.props.filter((p) => p.tile === tile).length;
    assert.ok(count(6) >= 60, `trees ${count(6)} < 60`);
    assert.ok(count(14) >= 30, `bushes ${count(14)} < 30`);
    assert.ok(count(15) >= 12, `signs ${count(15)} < 12`);
    assert.ok(count(13) >= 24, `fences ${count(13)} < 24`);
    assert.ok(count(9) >= 40, `tires ${count(9)} < 40`);
    const houses = track.props.filter((p) => HOUSES.has(p.tile)).length;
    assert.ok(houses <= 12, `houses ${houses} > 12`);
    assert.ok(track.props.length >= 260,
        `total props ${track.props.length} < 260`);
});