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
const THREE = await import('three');
const { loadTrack, elevAt, cornerHeights, blockKind, CORRIDOR_H } =
    await import('../src/track/tilemap.js');
const { TILE } = await import('../src/track/tiles.js');
const { buildTrack } = await import('../src/track/build.js');

const json = JSON.parse(readFileSync(
    new URL('../src/track/track2.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const TS = track.tileSize;
const GROUND_Y = 0.02; // TILE_Y[ROAD]
const CLIFF_COLOR = 0x6e6e76;
const built = buildTrack(track);

// The block inventory, derived from the same functions the render uses -
// no magic numbers: every elevated cell is a closed block (box/wedge/
// tunnel), every plain-ground cell stays a quad (docs/block-tiles.md).
const wedges = [];
const boxes = [];
const tunnels = [];
for (let r = 0; r < track.rows; r++) {
    for (let c = 0; c < track.cols; c++) {
        const kind = blockKind(track, c, r);
        if (kind === 'wedge') wedges.push([c, r]);
        else if (kind === 'box') boxes.push([c, r]);
        else if (kind === 'tunnel') tunnels.push([c, r]);
    }
}
const blockCells = wedges.length + boxes.length + tunnels.length;

const sides = [];
const topMeshes = [];
built.group.traverse((o) => {
    if (o.name === 'block-sides') sides.push(o);
    else if (o.name && o.name.startsWith('block-top-')) topMeshes.push(o);
});

// Road meshes = instanced meshes whose texture canvas painted the road base.
// Only plain-ground road quads and the corridor floors remain - the deck
// and the ramps are block tops now.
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
        if (el) instances.push({ x: el[12], y: el[13], z: el[14], m: el });
    }
}
const colOf = (x) => Math.round(x / TS - 0.5);
const rowOf = (z) => Math.round(z / TS - 0.5);

const roadCells = json.tiles.filter((v) => v === TILE.ROAD).length;
const roadBlockCells = (() => {
    let n = 0;
    for (let r = 0; r < track.rows; r++) {
        for (let c = 0; c < track.cols; c++) {
            if (track.tiles[r * track.cols + c] === TILE.ROAD
                    && blockKind(track, c, r)) n++;
        }
    }
    return n;
})();
// The corridor floors: marked under cells whose topmost sits meaningfully
// above them (buildUnderQuads rule).
const floorCells = track.under.filter((u) => elevAt(
    track, (u.c + 0.5) * TS, (u.r + 0.5) * TS) - u.h > 0.5);

test('the remaining road instances are flat ground quads and floors', () => {
    // Ground road + corridor floors; the deck/ramp cells are block tops.
    assert.equal(instances.length,
        roadCells - roadBlockCells + floorCells.length);
    for (const p of instances) {
        const c = colOf(p.x);
        const r = rowOf(p.z);
        assert.ok(Math.abs(p.x - (c + 0.5) * TS) < 1e-9, `x of (${c},${r})`);
        assert.ok(Math.abs(p.z - (r + 0.5) * TS) < 1e-9, `z of (${c},${r})`);
        assert.ok(json.tiles[r * json.cols + c] === TILE.ROAD,
            `(${c},${r}) is road`);
        assert.ok(Math.abs(p.y - GROUND_Y) < 1e-9, `y of (${c},${r})`);
        // Identity rotation: the tilted ramp-plane path is gone, so no
        // instanced quad can lean (the old warped-ramp defect).
        // === (not strict-equal): the stub matrix yields -0 for some slots.
        assert.ok(p.m[1] === 0 && p.m[2] === 0 && p.m[4] === 0
            && p.m[6] === 0 && p.m[8] === 0 && p.m[9] === 0,
            `no tilt on (${c},${r})`);
    }
    // The corridor floors sit under the crossing cells.
    for (const u of floorCells) {
        assert.ok(instances.some((p) => colOf(p.x) === u.c
            && rowOf(p.z) === u.r), `floor under (${u.c},${u.r})`);
    }
});

test('the block sides merge into one single-sided cliff-coloured mesh', () => {
    assert.equal(sides.length, 1, 'one merged side mesh');
    const side = sides[0];
    assert.ok(!side.isInstancedMesh, 'merged geometry, not instances');
    assert.equal(side.material.color, CLIFF_COLOR);
    assert.notEqual(side.material.side, THREE.DoubleSide,
        'outward normals + culling replace the double-sided skirts');
});

test('side vertices match the block inventory', () => {
    // Per cell: wedge = 2 trapezoids + bottom, box = 4 sides, tunnel =
    // ceiling + 1 flank wall pair + 1 mouth lintel (the 2x2 complex skips
    // its interior faces); 4 vertices per quad.
    const pos = sides[0].geometry.attributes.position.array;
    assert.equal(pos.length / 3,
        wedges.length * 12 + boxes.length * 16 + tunnels.length * 16);
});

test('every block cell gets one top mesh at its corner heights', () => {
    assert.equal(topMeshes.length, blockCells);
    for (const mesh of topMeshes) {
        const { col, row } = mesh.userData;
        const hs = cornerHeights(track, col, row);
        assert.ok(hs, `${mesh.name}: block cell has heights`);
        const p = mesh.geometry.attributes.position.array;
        assert.equal(p.length / 3, 4, `${mesh.name}: one quad`);
        for (let i = 0; i < p.length; i += 3) {
            const west = p[i] === col * TS;
            const east = p[i] === (col + 1) * TS;
            const north = p[i + 2] === row * TS;
            const south = p[i + 2] === (row + 1) * TS;
            const h = west && north ? hs[0] : east && north ? hs[1]
                : east && south ? hs[2] : west && south ? hs[3] : null;
            assert.notEqual(h, null, `${mesh.name}: vertex on a cell corner`);
            assert.equal(p[i + 1], h, `${mesh.name}: corner y`);
        }
    }
});

test('neighbouring block tops share bit-identical seam corners', () => {
    // The seam-hole fix: adjacent blocks meet at exact shared corners, so
    // the merged field has no gaps between ramp, deck and shoulder. Only
    // corners where BOTH cells agree on the height are seams; where they
    // differ the step is a block side, covered by the side mesh, not a
    // shared top corner.
    const vertsOf = (mesh) => {
        const p = mesh.geometry.attributes.position.array;
        const set = new Set();
        for (let i = 0; i < p.length; i += 3) {
            set.add(`${p[i]}|${p[i + 1]}|${p[i + 2]}`);
        }
        return set;
    };
    const meshAt = (c, r) => topMeshes.find((m) => m.userData.col === c
        && m.userData.row === r);
    let checked = 0;
    for (const mesh of topMeshes) {
        const { col: c, row: r } = mesh.userData;
        const mine = vertsOf(mesh);
        const hs = cornerHeights(track, c, r);
        // East neighbour: shared corners are my NE/SE vs their NW/SW.
        const east = meshAt(c + 1, r);
        if (east) {
            const theirs = vertsOf(east);
            const ehs = cornerHeights(track, c + 1, r);
            for (const [my, their, k] of [
                [hs[1], ehs[0], `${(c + 1) * TS}|${hs[1]}|${r * TS}`],
                [hs[2], ehs[3], `${(c + 1) * TS}|${hs[2]}|${(r + 1) * TS}`],
            ]) {
                if (my !== their) continue;
                assert.ok(mine.has(k), `(${c},${r}) east seam ${k}`);
                assert.ok(theirs.has(k), `(${c + 1},${r}) east seam ${k}`);
                checked++;
            }
        }
        // South neighbour: shared corners are my SW/SE vs their NW/NE.
        const south = meshAt(c, r + 1);
        if (south) {
            const theirs = vertsOf(south);
            const shs = cornerHeights(track, c, r + 1);
            for (const [my, their, k] of [
                [hs[3], shs[0], `${c * TS}|${hs[3]}|${(r + 1) * TS}`],
                [hs[2], shs[1], `${(c + 1) * TS}|${hs[2]}|${(r + 1) * TS}`],
            ]) {
                if (my !== their) continue;
                assert.ok(mine.has(k), `(${c},${r}) south seam ${k}`);
                assert.ok(theirs.has(k), `(${c},${r + 1}) south seam ${k}`);
                checked++;
            }
        }
    }
    assert.ok(checked > 40, `the block field has seams to test (${checked})`);
});

test('the deck plateau blocks sit flat at the deck elevation', () => {
    const DECK_E = track.elev.reduce((m, v) => Math.max(m, v), 0);
    let deck = 0;
    for (const mesh of topMeshes) {
        const { col, row } = mesh.userData;
        if (track.tiles[row * track.cols + col] !== TILE.ROAD) continue;
        if (blockKind(track, col, row) === 'wedge') continue;
        deck++;
        const p = mesh.geometry.attributes.position.array;
        for (let i = 1; i < p.length; i += 3) {
            assert.equal(p[i], DECK_E, `deck (${col},${row})`);
        }
    }
    // rows 22-28 x cols 23-24: the crossing stays flat.
    assert.equal(deck, 14);
});

test('chevron arms mark every road wedge', () => {
    const chevrons = [];
    built.group.traverse((o) => {
        if (o.isInstancedMesh && o.material
                && o.material.color === 0xf2c230) {
            chevrons.push(...o.matrices.filter(Boolean));
        }
    });
    const wedgeRoads = new Set(wedges.filter(([c, r]) => track.tiles
        [r * track.cols + c] === TILE.ROAD).map(([c, r]) => `${c},${r}`));
    assert.equal(chevrons.length, 2 * wedgeRoads.size);
    for (const el of chevrons) {
        assert.ok(wedgeRoads.has(`${colOf(el[12])},${rowOf(el[14])}`),
            'arms stay on their wedge cell');
    }
});

test('the south ramp foot cell tapers to the ground, not a plateau', () => {
    const foot = topMeshes.find((m) => m.userData.col === 24
        && m.userData.row === 30);
    assert.ok(foot, '(24,30) is a block now');
    const styles = foot.material.map.canvas.styles;
    assert.ok(styles.includes(ROAD_BASE), 'road texture on the top');
    const p = foot.geometry.attributes.position.array;
    // The foot edge (south, z = 31*TS) sits at y=0: the ramp meets the
    // ground-level road instead of stalling as a lifted plateau.
    let footY = 0;
    for (let i = 1; i < p.length; i += 3) {
        if (p[i + 2] === 31 * TS) footY += p[i];
    }
    assert.equal(footY, 0, 'south edge on the ground');
    // No instanced grass lifts off the ground plane any more.
    for (const m of texturedMeshes(GRASS_BASE, OTHER_BASES)) {
        for (const el of m.matrices.filter(Boolean)) {
            assert.equal(el[13], 0, 'grass stays at y = 0');
        }
    }
});

test('the tunnel blocks carry ceilings and the skirt meshes are gone', () => {
    const pos = sides[0].geometry.attributes.position.array;
    const nor = sides[0].geometry.attributes.normal.array;
    let ceilings = 0;
    for (let i = 0; i < pos.length; i += 3) {
        if (nor[i + 1] === -1 && pos[i + 1] === CORRIDOR_H) ceilings++;
    }
    assert.equal(ceilings, tunnels.length * 4, 'one ceiling quad per tunnel');
    // The old instanced embankment skirts are replaced by the side mesh.
    let skirts = 0;
    built.group.traverse((o) => {
        if (o.isInstancedMesh && o.material
                && o.material.color === CLIFF_COLOR) {
            skirts++;
        }
    });
    assert.equal(skirts, 0, 'no instanced cliffs left');
});
