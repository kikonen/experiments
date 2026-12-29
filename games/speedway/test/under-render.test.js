import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// Same DOM stub as deck-render.test.js: records fillStyle strings per canvas
// so meshes can be identified by their painted base colour.
const ROAD_BASE = '#4a4a52';
globalThis.document = {
    createElement: () => {
        const styles = [];
        let fillStyle = '';
        const ctx = {
            globalAlpha: 1,
            moveTo() { }, lineTo() { }, closePath() { }, fillRect() { },
            beginPath() { }, arc() { }, fill() { }, clip() { },
            save() { }, restore() { },
            createLinearGradient() { return { addColorStop() { } }; },
        };
        Object.defineProperty(ctx, 'fillStyle', {
            get: () => fillStyle,
            set: (v) => {
                fillStyle = v;
                if (typeof v === 'string') styles.push(v);
            },
        });
        return { width: 0, height: 0, styles, getContext: () => ctx };
    },
};

register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, surfacesAt, surfaceNearest, blockKind } =
    await import('../src/track/tilemap.js');
const { TILE, surfaceMaskAt } = await import('../src/track/tiles.js');
const { buildTrack } = await import('../src/track/build.js');

const json = JSON.parse(readFileSync(
    new URL('../src/track/track2.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const TS = track.tileSize;
const GROUND_Y = 0.02;
// The four crossing cells carry deck (6) AND ground (0); cols 22/25 flank
// them and are marked only so the bilinear topmost bleed keeps a ground car
// grounded before the crossing.
const UNDER_CELLS = [[23, 26], [24, 26], [23, 27], [24, 27]];
const FLANK_CELLS = [[22, 26], [25, 26], [22, 27], [25, 27]];

const colOf = (x) => Math.round(x / TS - 0.5);
const rowOf = (z) => Math.round(z / TS - 0.5);
const key = (c, r) => `${c},${r}`;

// --- data -----------------------------------------------------------------

test('track2 marks eight under cells: cols 22-25 x rows 26-27 at h 0', () => {
    assert.equal(track.under.length, 8);
    const got = track.under.map((u) => key(u.c, u.r)).sort();
    const want = [];
    for (const r of [26, 27]) {
        for (const c of [22, 23, 24, 25]) want.push(key(c, r));
    }
    assert.deepEqual(got, want.sort());
    for (const u of track.under) assert.equal(u.h, 0);
});

test('crossing cells offer deck and ground; flanks only the topmost', () => {
    const centre = (c, r) => [(c + 0.5) * TS, (r + 0.5) * TS];
    for (const [c, r] of UNDER_CELLS) {
        const [wx, wz] = centre(c, r);
        assert.deepEqual(surfacesAt(track, wx, wz), [6, 0],
            `surfaces at (${c},${r})`);
        assert.equal(surfaceNearest(track, wx, wz, 0), 0,
            `ground car stays grounded at (${c},${r})`);
    }
    for (const [c, r] of [...FLANK_CELLS, [1, 27]]) {
        const [wx, wz] = centre(c, r);
        assert.deepEqual(surfacesAt(track, wx, wz), [0],
            `single surface at (${c},${r})`);
    }
});

// --- render ---------------------------------------------------------------

const built = buildTrack(track);
function roadInstances() {
    const out = [];
    built.group.traverse((o) => {
        if (!o.isInstancedMesh || !o.material) return;
        const styles = o.material.map && o.material.map.canvas
            && o.material.map.canvas.styles;
        if (!styles || !styles.includes(ROAD_BASE)) return;
        for (const el of o.matrices) {
            if (el) out.push({ x: el[12], y: el[13], z: el[14] });
        }
    });
    return out;
}
const topMeshes = [];
built.group.traverse((o) => {
    if (o.name && o.name.startsWith('block-top-')) topMeshes.push(o);
});
const instances = roadInstances();
const cellsAt = (y) => {
    const m = new Map();
    for (const p of instances) {
        if (Math.abs(p.y - y) > 1e-9) continue;
        const k = key(colOf(p.x), rowOf(p.z));
        m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
};
const groundCells = cellsAt(GROUND_Y);

test('the crossing cells keep a ground quad under a tunnel block above', () => {
    for (const [c, r] of UNDER_CELLS) {
        assert.equal(groundCells.get(key(c, r)), 1,
            `one ground quad under the deck at (${c},${r})`);
        assert.equal(blockKind(track, c, r), 'tunnel',
            `(${c},${r}) is a tunnel block`);
        const top = topMeshes.find((m) => m.userData.col === c
            && m.userData.row === r);
        assert.ok(top, `deck block above (${c},${r})`);
        const p = top.geometry.attributes.position.array;
        for (let i = 1; i < p.length; i += 3) {
            assert.equal(p[i], 6, `deck block top (${c},${r})`);
        }
    }
});

test('flank cells 22/25 get no duplicate quad under the mark', () => {
    // topmost - h = 0 there, so the 0.5 m rule keeps their single ground
    // quad: a second one would z-fight at the same y.
    for (const [c, r] of FLANK_CELLS) {
        assert.equal(groundCells.get(key(c, r)), 1,
            `exactly one ground quad at (${c},${r})`);
    }
});

test('the road instances are the ground ribbon plus the four floors', () => {
    // The deck cells are block tops now, not instanced quads: ground road
    // cells minus the road cells the blocks own, plus the corridor floors.
    const roadCells = json.tiles.filter((v) => v === TILE.ROAD).length;
    let roadBlocks = 0;
    for (let r = 0; r < track.rows; r++) {
        for (let c = 0; c < track.cols; c++) {
            if (track.tiles[r * track.cols + c] === TILE.ROAD
                    && blockKind(track, c, r)) roadBlocks++;
        }
    }
    assert.equal(instances.length, roadCells - roadBlocks + UNDER_CELLS.length);
});

// --- masks ------------------------------------------------------------------

const mask = (c, r, ui) => surfaceMaskAt(
    json.tiles, json.cols, json.rows, c, r, TILE.ROAD, json.elev, ui);

test('the ground road mask stays continuous through the crossing', () => {
    // The ground ribbon keeps the bits facing the crossing: cell 22 flows
    // east into the under-quad and cell 25 west out of it, so no grass
    // fade bands grow where the road passes under the deck.
    for (const r of [26, 27]) {
        assert.ok(mask(22, r, track.underIndex) & 2,
            `(22,${r}) continues east under the deck`);
        assert.ok(mask(25, r, track.underIndex) & 8,
            `(25,${r}) continues west under the deck`);
    }
    // Without the under index the old mask faded at the deck: proves the
    // level-aware rule is what closes the gap.
    assert.ok(!(mask(22, 26, null) & 2));
    assert.ok(!(mask(22, 27, null) & 2));
    assert.ok(!(mask(25, 26, null) & 8));
});

test('the deck flanks keep their fade toward the ground road', () => {
    // The under index only ever adds a bit when the neighbour offers THIS
    // cell's height; a deck cell (own 6) next to a ground cell still fades,
    // so the deck sides read exactly as built.
    for (const [c, r] of UNDER_CELLS) {
        assert.equal(mask(c, r, track.underIndex), mask(c, r, null),
            `deck mask at (${c},${r}) unchanged`);
    }
    assert.ok(!(mask(23, 26, track.underIndex) & 8), 'no west ribbon on deck');
    assert.ok(!(mask(24, 26, track.underIndex) & 2), 'no east ribbon on deck');
});
