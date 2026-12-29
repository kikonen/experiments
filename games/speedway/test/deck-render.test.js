import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// DOM stub that RECORDS fillStyle string sets per canvas, so meshes can be
// identified by their painted base colour (tiles.js PALETTES: road base
// '#4a4a52', grass base '#3f7d33'; no other palette uses either).
const ROAD_BASE = '#4a4a52';
const GRASS_BASE = '#3f7d33';
// Grass corner bites paint the grass base onto road/dirt/water textures.
const OTHER_BASES = ['#4a4a52', '#8a6a3f', '#2a63b8'];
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

// tiles.js/build.js reach bare 'three' - register the stub hook BEFORE the
// dynamic imports below.
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack } = await import('../src/track/tilemap.js');
const { TILE } = await import('../src/track/tiles.js');
const { buildTrack } = await import('../src/track/build.js');

const json = JSON.parse(readFileSync(
    new URL('../src/track/track2.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const TS = track.tileSize;
const built = buildTrack(track);

// Road meshes = instanced meshes whose texture canvas painted the road base.
// Masked flat buckets and ramp quads share those surface textures, so this
// covers ground road, deck plateau and ramps in one set.
function texturedMeshes(paints, avoids) {
    const out = [];
    built.group.traverse((o) => {
        if (!o.isInstancedMesh || !o.material) return;
        const styles = o.material.map && o.material.map.canvas
            && o.material.map.canvas.styles;
        if (!styles) return;
        if (styles.includes(paints) && !styles.some((s) => avoids.includes(s))) {
            out.push(o);
        }
    });
    return out;
}
const roadMeshes = texturedMeshes(ROAD_BASE, []);
const instances = [];
for (const m of roadMeshes) {
    for (const el of m.matrices) {
        if (el) instances.push({ x: el[12], y: el[13], z: el[14] });
    }
}
const colOf = (x) => Math.round(x / TS - 0.5);
const rowOf = (z) => Math.round(z / TS - 0.5);

// Frozen render contract for track2 (verified against the patched build.js,
// where a same-surface neighbour on a different level - |dElev| >= 4, the
// trunk under the deck - does not continue the ribbon):
// 245 road quads = 241 road cells + 4 extra ground-level under-deck quads
// (cols 23-24 x rows 26-27; placement in under-render.test.js)
// = 218 ground (y = TILE_Y[ROAD]) + 15 flat deck cells at
// y = 6 + 0.02 (rows 22-28 x cols 23-24, plus (24, 29)) + 8 ramp quads
// bridging ground and deck. Ramp y is the cell-average formula
// e + (hN + hS + hW + hE - 4e) / 4 + TILE_Y[ROAD], where a neighbour
// counts only on the same surface AND within 4 of e.
const GROUND_Y = 0.02;
const DECK_Y = 6.02;
const UNDER_CELLS = [[23, 26], [24, 26], [23, 27], [24, 27]];
const DECK_CELLS = [];
for (const r of [22, 23, 24, 25, 26, 27, 28]) {
    DECK_CELLS.push([23, r], [24, r]);
}
DECK_CELLS.push([24, 29]);
const RAMP_CELLS = new Map([
    ['23,19', 2.02], ['24,19', 2.02],
    ['23,20', 4.02], ['24,20', 4.02],
    ['23,21', 5.52], ['24,21', 5.52],
    ['23,29', 5.27], ['23,30', 3.02],
]);

test('road renders as instanced road-textured meshes', () => {
    assert.ok(roadMeshes.length >= 2, 'flat buckets + ramp buckets exist');
    assert.equal(instances.length,
        json.tiles.filter((v) => v === TILE.ROAD).length + UNDER_CELLS.length,
        'one instance per road cell plus the under-deck quads');
});

test('every road instance sits at its road cell centre', () => {
    for (const p of instances) {
        const c = colOf(p.x);
        const r = rowOf(p.z);
        assert.ok(Math.abs(p.x - (c + 0.5) * TS) < 1e-9, `x of (${c},${r})`);
        assert.ok(Math.abs(p.z - (r + 0.5) * TS) < 1e-9, `z of (${c},${r})`);
        assert.equal(json.tiles[r * json.cols + c], TILE.ROAD,
            `(${c},${r}) is road`);
    }
});

test('the deck plateau renders flat at h = 6 across the crossing', () => {
    const deck = instances.filter((p) => Math.abs(p.y - DECK_Y) < 1e-9);
    assert.equal(deck.length, 15);
    const cells = deck.map((p) => `${colOf(p.x)},${rowOf(p.z)}`).sort();
    assert.deepEqual(cells, DECK_CELLS.map(([c, r]) => `${c},${r}`).sort());
    // The crossing cells (rows 26-27) stay flat: the trunk below is a
    // different level, so the ribbon does not kink over it.
    for (const [c, r] of [[23, 26], [24, 26], [23, 27], [24, 27]]) {
        assert.ok(deck.some((p) => colOf(p.x) === c && rowOf(p.z) === r),
            `flat deck at (${c},${r})`);
    }
});

test('ramp quads bridge ground and deck at the cell-average height', () => {
    const ramps = instances.filter((p) => Math.abs(p.y - GROUND_Y) > 1e-9
        && Math.abs(p.y - DECK_Y) > 1e-9);
    assert.equal(ramps.length, 8);
    const seen = new Set();
    for (const p of ramps) {
        const key = `${colOf(p.x)},${rowOf(p.z)}`;
        assert.ok(RAMP_CELLS.has(key), `ramp cell ${key}`);
        assert.ok(Math.abs(p.y - RAMP_CELLS.get(key)) < 1e-9,
            `ramp ${key} y = ${p.y}, want ${RAMP_CELLS.get(key)}`);
        assert.ok(p.y > GROUND_Y && p.y < DECK_Y,
            `ramp ${key} between levels`);
        seen.add(key);
    }
    assert.equal(seen.size, RAMP_CELLS.size, 'every ramp cell rendered once');
});

test('ground road renders at the flat road offset', () => {
    const ground = instances.filter((p) => Math.abs(p.y - GROUND_Y) < 1e-9);
    assert.equal(ground.length, 218 + UNDER_CELLS.length,
        'ground road cells plus the under-deck quads');
    // The under-track cells (rows 26-27, cols 22/25) stay at ground level
    // beneath the deck.
    for (const [c, r] of [[22, 26], [25, 26], [22, 27], [25, 27]]) {
        const hit = ground.find((p) => colOf(p.x) === c && rowOf(p.z) === r);
        assert.ok(hit, `ground road under the deck at (${c},${r})`);
    }
});

test('chevron arms mark every road ramp', () => {
    const chevrons = [];
    built.group.traverse((o) => {
        if (o.isInstancedMesh && o.material
                && o.material.color === 0xf2c230) {
            chevrons.push(...o.matrices.filter(Boolean));
        }
    });
    // Two arms per ramp road cell.
    assert.equal(chevrons.length, 2 * RAMP_CELLS.size);
});

test('the plain grass shoulder lifts to its cell elevation', () => {
    // (24, 30) is grass with elev 3 (raised shoulder): plain ground
    // buckets lift by TILE_Y + cell height, matching prop elevAt.
    const grass = [];
    for (const m of texturedMeshes(GRASS_BASE, OTHER_BASES)) {
        grass.push(...m.matrices.filter(Boolean));
    }
    const shoulder = grass.filter((el) => Math.abs(el[13] - 3) < 1e-9);
    assert.equal(shoulder.length, 1, 'one lifted grass cell');
    assert.equal(colOf(shoulder[0][12]), 24);
    assert.equal(rowOf(shoulder[0][14]), 30);
    const flat = grass.filter((el) => Math.abs(el[13]) > 1e-9
        && Math.abs(el[13] - 3) > 1e-9);
    assert.equal(flat.length, 0, 'all other grass stays at y = 0');
});

// Embankment skirts: vertical faces on the elevated cells' down-steps, so
// the deck reads as solid ground and the wall the physics refuses is the
// wall you can see. A step smaller than a level change with a driveable
// surface on both sides is a ramp mouth and stays open; an under level
// continuing into a driveable neighbour is a corridor and stays open.
const CLIFF_COLOR = 0x6e6e76;

function cliffInstances() {
    const out = [];
    built.group.traverse((o) => {
        if (!o.isInstancedMesh || !o.material) return;
        if (o.material.color !== CLIFF_COLOR) return;
        for (const el of o.matrices.filter(Boolean)) {
            out.push({ x: el[12], y: el[13], z: el[14], sy: el[5] });
        }
    });
    return out;
}

test('embankment skirts close the deck faces, mouths + underpass open', () => {
    const skirts = cliffInstances();
    assert.equal(skirts.length, 22);
    const has = (x, y, z, sy) => skirts.some((s) =>
        Math.abs(s.x - x) < 1e-9 && Math.abs(s.y - y) < 1e-9
        && Math.abs(s.z - z) < 1e-9 && Math.abs(s.sy - sy) < 1e-9);
    // West and east faces of the plateau, rows 21-25 and 28-29.
    for (const r of [21, 22, 23, 24, 25, 28, 29]) {
        assert.ok(has(23 * TS, 3, (r + 0.5) * TS, 6.1), `west (${23},${r})`);
        assert.ok(has(25 * TS, 3, (r + 0.5) * TS, 6.1), `east (${24},${r})`);
    }
    // The underpass: rows 26-27 of both faces stay open — the ground
    // road drives beneath the deck there.
    for (const r of [26, 27]) {
        assert.ok(!skirts.some((s) => s.x === 23 * TS
            && s.z === (r + 0.5) * TS), `west underpass (${r}) open`);
        assert.ok(!skirts.some((s) => s.x === 25 * TS
            && s.z === (r + 0.5) * TS), `east underpass (${r}) open`);
    }
    // The 2 m and 4 m ramp steps down to the ground approaches.
    assert.ok(has(23 * TS, 1, 19.5 * TS, 2.1), 'west ramp (23,19)');
    assert.ok(has(25 * TS, 1, 19.5 * TS, 2.1), 'east ramp (24,19)');
    assert.ok(has(23 * TS, 2, 20.5 * TS, 4.1), 'west ramp (23,20)');
    assert.ok(has(25 * TS, 2, 20.5 * TS, 4.1), 'east ramp (24,20)');
    // The south end: the ramp cell and the raised shoulder skirt their
    // ground drops; the shoulder's own faces close too.
    assert.ok(has(23.5 * TS, 1.5, 31 * TS, 3.1), 'south of (23,30)');
    assert.ok(has(24.5 * TS, 4.5, 30 * TS, 3.1), 'south of (24,29)');
    assert.ok(has(25 * TS, 1.5, 30.5 * TS, 3.1), 'east of shoulder (24,30)');
    assert.ok(has(24.5 * TS, 1.5, 31 * TS, 3.1), 'south of (24,30)');
    // Open mouths: no skirt across the north ramp entrances, and the west
    // mouth of (23,30) stays open to the ground road.
    assert.ok(!skirts.some((s) => s.z === 19 * TS), 'north mouths open');
    assert.ok(!skirts.some((s) => s.x === 23 * TS && s.z === 30.5 * TS),
        'west mouth of (23,30) open');
});
