import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// tilemap.js pulls TILE_DEFS from tiles.js, which imports three — register
// the stub hook BEFORE the dynamic imports below.
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, tileAt, solidAt, gripAt, solidPropAt } =
    await import('../src/track/tilemap.js');
const { TILE_DEFS } = await import('../src/track/tiles.js');

const json = JSON.parse(
    readFileSync(new URL('../src/track/track1.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const ts = track.tileSize;

// world-space centre of a tile given its row-major index
function centre(index) {
    const col = index % track.cols;
    const row = Math.floor(index / track.cols);
    return [(col + 0.5) * ts, (row + 0.5) * ts];
}

test('track1 loads and validates', () => {
    assert.equal(track.cols * track.rows, 1728);
    assert.equal(track.tiles.length, 1728);
    assert.ok(track.checkpoints.length >= 3);
    assert.ok(track.laps >= 1);
    assert.equal(track.name, 'Sandpit Ring');
});

test('loadTrack rejects bad data', () => {
    assert.throws(() => loadTrack({ ...json, tiles: json.tiles.slice(1) }),
        /Invalid track data/);
    assert.throws(() => loadTrack({ ...json, tileSize: 0 }),
        /Invalid track data/);
    assert.throws(() => loadTrack({ ...json, checkpoints: [] }),
        /Invalid track data/);
    assert.throws(() => loadTrack({ ...json, start: null }),
        /Invalid track data/);
    assert.throws(() => loadTrack({
        ...json, tiles: json.tiles.map(() => 42) }), /Invalid track data/);
});

test('tileAt maps world meters to tile ids', () => {
    for (const index of [0, 500, 1000, 1727]) {
        const [wx, wz] = centre(index);
        assert.equal(tileAt(track, wx, wz), track.tiles[index],
            `tile ${index}`);
    }
});

test('start sits on the road', () => {
    const col = Math.floor(track.start.x);
    const row = Math.floor(track.start.y);
    assert.equal(json.tiles[row * track.cols + col], 1, 'start tile is road');
    assert.equal(tileAt(track, track.start.x * ts, track.start.y * ts), 1);
});

test('out of bounds is solid rock', () => {
    assert.equal(tileAt(track, -8, -8), 5);
    assert.equal(tileAt(track, 99999, 99999), 5);
    assert.ok(solidAt(track, -8, -8));
});

test('solidAt: water solid, road not', () => {
    const water = json.tiles.indexOf(4);
    const road = json.tiles.indexOf(1);
    assert.ok(water > 0 && road > 0, 'track should contain water and road');
    const [wx, wz] = centre(water);
    const [rx, rz] = centre(road);
    assert.ok(solidAt(track, wx, wz), 'water must be solid');
    assert.ok(!solidAt(track, rx, rz), 'road must be drivable');
});

test('gripAt matches TILE_DEFS for every surface id', () => {
    for (const id of [0, 1, 2, 3]) {
        const index = json.tiles.indexOf(id);
        if (index < 0) continue;
        const [wx, wz] = centre(index);
        assert.equal(gripAt(track, wx, wz), TILE_DEFS[id].grip,
            `grip on id ${id}`);
    }
});

test('solidPropAt hits solid props, misses open ground', () => {
    const tree = track.props.find((p) => TILE_DEFS[p.tile].solid
        && p.tile !== 8);
    assert.ok(tree, 'track should have a solid prop');
    assert.ok(solidPropAt(track, tree.x * ts, tree.y * ts), 'prop centre');
    assert.ok(!solidPropAt(track, track.start.x * ts, track.start.y * ts),
        'start line is clear of solid props');
});

test('every checkpoint is on a drivable (non-solid) tile', () => {
    for (const c of track.checkpoints) {
        const wx = c.x * ts;
        const wz = c.y * ts;
        assert.ok(!solidAt(track, wx, wz),
            `checkpoint (${c.x}, ${c.y}) sits on solid ground`);
        // the cp ring must hug the road, never cut across the grass
        // infield (playtest bug: AI short-cut laps).
        const name = TILE_DEFS[tileAt(track, wx, wz)].name;
        assert.notEqual(name, 'grass',
            `checkpoint (${c.x}, ${c.y}) is on grass, not road/dirt/sand`);
    }
});