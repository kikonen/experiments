// Unit tests for the pure block generator (docs/block-tiles.md).
// blocks.js imports no three, so these run without the stub hook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackBlocks } from '../src/track/blocks.js';

const TS = 8;
const CH = 4;

function fakeTrack(cols, rows, underIndex) {
    return {
        name: 'fixture',
        tileSize: TS,
        cols,
        rows,
        tiles: new Array(cols * rows).fill(1),
        elev: null,
        under: null,
        underIndex: underIndex || null,
    };
}

// kinds/heights/axes are fixture maps keyed 'col,row'.
function hooks(kinds, heights, opts) {
    const o = opts || {};
    const h = {
        cornerHeights: (t, c, r) => {
            const hs = heights[`${c},${r}`];
            return hs === undefined ? null : hs;
        },
        rampAxis: (t, c, r) => (o.rampAxes || {})[`${c},${r}`] || null,
        blockKind: (t, c, r) => kinds[`${c},${r}`] || null,
        CORRIDOR_H: o.CORRIDOR_H === undefined ? CH : o.CORRIDOR_H,
    };
    if (o.corridorAxis) h.corridorAxis = o.corridorAxis;
    return h;
}

function group(groups, material, col, row) {
    return groups.find((g) => g.material === material
        && (col === undefined || (g.col === col && g.row === row)));
}

// Vertices (xyz triples) whose normal equals the given constant.
function vertsWhere(g, normal) {
    const out = [];
    for (let i = 0; i < g.normals.length; i += 3) {
        if (g.normals[i] === normal[0] && g.normals[i + 1] === normal[1]
                && g.normals[i + 2] === normal[2]) {
            out.push([g.positions[i], g.positions[i + 1], g.positions[i + 2]]);
        }
    }
    return out;
}

function ysAt(g, y) {
    let n = 0;
    for (let i = 1; i < g.positions.length; i += 3) {
        if (g.positions[i] === y) n++;
    }
    return n;
}

function flat(groups) {
    const all = [];
    for (const g of groups) all.push(...g.positions, ...g.normals,
        ...g.uvs, ...g.indices);
    return all;
}

// A lone box at (0,0), elev 2.
const BOX_HS = [2, 2, 2, 2];

test('box cell emits 4 side quads and one top quad', () => {
    const track = fakeTrack(1, 1);
    const groups = buildTrackBlocks(track,
        hooks({ '0,0': 'box' }, { '0,0': BOX_HS }));
    assert.equal(groups.length, 2);
    assert.equal(groups[0].material, 'side');
    assert.equal(groups[1].material, 'top');
    const side = groups[0];
    const top = groups[1];
    // 4 side quads x 4 verts, 2 triangles each.
    assert.equal(side.positions.length, 48);
    assert.equal(side.indices.length, 24);
    assert.equal(top.positions.length, 12);
    assert.equal(top.indices.length, 6);
    assert.equal(top.col, 0);
    assert.equal(top.row, 0);
    const normals = new Set();
    for (let i = 0; i < side.normals.length; i += 3) {
        normals.add(side.normals.slice(i, i + 3).join(','));
    }
    assert.deepEqual([...normals].sort(),
        ['-1,0,0', '0,0,-1', '0,0,1', '1,0,0'].sort());
});

test('box top sits at the cell elev, sides reach y=0', () => {
    const track = fakeTrack(1, 1);
    const groups = buildTrackBlocks(track,
        hooks({ '0,0': 'box' }, { '0,0': BOX_HS }));
    const side = groups[0];
    const top = groups[1];
    // Top face: every vertex bit-identical to the fixture heights.
    for (let i = 1; i < top.positions.length; i += 3) {
        assert.equal(top.positions[i], 2);
    }
    for (let i = 0; i < top.normals.length; i += 3) {
        assert.deepEqual(top.normals.slice(i, i + 3), [0, 1, 0]);
    }
    // Sides: 8 verts on the ground, 8 at the elev, none below y=0.
    assert.equal(ysAt(side, 0), 8);
    assert.equal(ysAt(side, 2), 8);
    for (const y of side.positions.filter((_, i) => i % 3 === 1)) {
        assert.ok(y >= 0, 'no side vertex below ground');
    }
});

test('wedge (ns): foot edge at y=0, top edges match fixture exactly', () => {
    const track = fakeTrack(1, 1);
    // Foot at the north edge (height 0), head at the south (height 2).
    const hs = [0, 0, 2, 2];
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'wedge' }, { '0,0': hs },
        { rampAxes: { '0,0': 'ns' } }));
    const top = group(groups, 'top');
    // Corner order in the quad: NW, SW, SE, NE -> ys 0, 0, 2, 2.
    const ys = [];
    for (let i = 1; i < top.positions.length; i += 3) ys.push(top.positions[i]);
    assert.deepEqual(ys.sort((a, b) => a - b), [0, 0, 2, 2]);
    // Foot edge (north) sits exactly at y=0, head edge exactly at 2.
    const nw = vertsWhere(top, [0, 1, 0]).filter((p) => p[2] === 0);
    assert.equal(nw.length, 2);
    for (const p of nw) assert.equal(p[1], 0);
    const se = vertsWhere(top, [0, 1, 0]).filter((p) => p[2] === TS);
    for (const p of se) assert.equal(p[1], 2);
});

test('wedge: bottom face closes the block, no NaN anywhere', () => {
    const track = fakeTrack(1, 1);
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'wedge' }, { '0,0': [0, 0, 2, 2] },
        { rampAxes: { '0,0': 'ns' } }));
    const side = group(groups, 'side');
    // 2 trapezoids + bottom + the head cap: the head (south, 2 m) faces
    // the map edge, i.e. bare ground, so it must be closed.
    assert.equal(side.positions.length, 48);
    assert.equal(side.indices.length, 24);
    const bottom = vertsWhere(side, [0, -1, 0]);
    assert.equal(bottom.length, 4);
    for (const p of bottom) assert.equal(p[1], 0);
    // Head cap spans the south plane from y=0 up to the 2 m edge.
    const head = vertsWhere(side, [0, 0, 1]).filter((p) => p[2] === TS);
    assert.equal(head.length, 4);
    assert.ok(head.some((p) => p[1] === 2));
    assert.ok(head.some((p) => p[1] === 0));
    // Trapezoids taper from the top edges to y=0: east face tops at 2.
    const east = vertsWhere(side, [1, 0, 0]);
    assert.equal(east.length, 4);
    assert.ok(east.some((p) => p[1] === 2));
    assert.ok(east.some((p) => p[1] === 0));
    for (const v of flat(groups)) {
        assert.ok(Number.isFinite(v), 'no NaN / Infinity in any array');
    }
});

// The cap exists to close a head facing bare ground. A head that butts an
// equal-height block already has its seam closed, so it must add nothing —
// otherwise every ramp-to-ramp seam on a smooth hill would double up.
test('a wedge head against an equal block is not capped', () => {
    const track = fakeTrack(1, 2);
    const capped = buildTrackBlocks(track, hooks(
        { '0,0': 'wedge' }, { '0,0': [0, 0, 2, 2] },
        { rampAxes: { '0,0': 'ns' } }));
    const butted = buildTrackBlocks(track, hooks(
        { '0,0': 'wedge', '0,1': 'box' },
        { '0,0': [0, 0, 2, 2], '0,1': [2, 2, 2, 2] },
        { rampAxes: { '0,0': 'ns' } }));
    const onPlane = (groups) => vertsWhere(group(groups, 'side'), [0, 0, 1])
        .filter((p) => p[2] === TS).length;
    assert.equal(onPlane(capped), 4, 'head over ground is capped');
    assert.equal(onPlane(butted), 0, 'head against a block adds no quad');
});

test('wedge (ew): north and south faces taper, foot at the west', () => {
    const track = fakeTrack(1, 1);
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'wedge' }, { '0,0': [0, 2, 2, 0] },
        { rampAxes: { '0,0': 'ew' } }));
    const side = group(groups, 'side');
    const normals = new Set();
    for (let i = 0; i < side.normals.length; i += 3) {
        normals.add(side.normals.slice(i, i + 3).join(','));
    }
    // 1,0,0 is the east head cap: ne/se are 2 m and face bare ground.
    assert.deepEqual([...normals].sort(),
        ['0,0,-1', '0,0,1', '0,-1,0', '1,0,0'].sort());
    // West edge (foot) at y=0 on the top face.
    const top = group(groups, 'top');
    const west = vertsWhere(top, [0, 1, 0]).filter((p) => p[0] === 0);
    assert.equal(west.length, 2);
    for (const p of west) assert.equal(p[1], 0);
});

test('tunnel (ew): ceiling at CORRIDOR_H, mouths open below a lintel', () => {
    const track = fakeTrack(1, 1);
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'tunnel' }, { '0,0': [6, 6, 6, 6] },
        { corridorAxis: () => 'ew' }));
    const side = group(groups, 'side');
    // ceiling + 2 walls + 2 outer sides + 2 lintels = 7 quads.
    assert.equal(side.positions.length, 84);
    // Ceiling: 4 verts at y=CORRIDOR_H facing down.
    const ceiling = vertsWhere(side, [0, -1, 0]);
    assert.equal(ceiling.length, 4);
    for (const p of ceiling) assert.equal(p[1], CH);
    // Mouth faces (east/west) carry lintels only: no wall below CH.
    const east = vertsWhere(side, [1, 0, 0]);
    assert.equal(east.length, 4);
    for (const p of east) assert.ok(p[1] >= CH);
    const westM = vertsWhere(side, [-1, 0, 0]);
    assert.equal(westM.length, 4);
    for (const p of westM) assert.ok(p[1] >= CH);
    // Walls top out at CORRIDOR_H; outer sides reach the deck elev.
    // y=CH: 4 ceiling + 4 wall-top + 4 lintel-bottom verts.
    // y=6: 4 outer-side + 4 lintel-top verts.
    assert.equal(ysAt(side, CH), 12);
    assert.equal(ysAt(side, 6), 8);
    assert.equal(ysAt(side, 0), 8);
    // The -Z plane carries both the south wall (0..CH) and the north
    // outer side (0..elev): heights {0, CH, 6}.
    const minusZ = new Set(vertsWhere(side, [0, 0, -1]).map((p) => p[1]));
    assert.deepEqual([...minusZ].sort((a, b) => a - b), [0, CH, 6]);
    // Top at the deck elev.
    const top = group(groups, 'top');
    for (let i = 1; i < top.positions.length; i += 3) {
        assert.equal(top.positions[i], 6);
    }
});

test('tunnel (ns): north and south mouths open below lintels', () => {
    const track = fakeTrack(1, 1);
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'tunnel' }, { '0,0': [6, 6, 6, 6] },
        { corridorAxis: () => 'ns' }));
    const side = group(groups, 'side');
    // ceiling + 2 walls + 2 outer sides + 2 lintels = 7 quads.
    assert.equal(side.positions.length, 84);
    // North/south faces carry lintels only: no wall below CH.
    const south = vertsWhere(side, [0, 0, 1]);
    assert.equal(south.length, 4);
    for (const p of south) assert.ok(p[1] >= CH);
    const north = vertsWhere(side, [0, 0, -1]);
    assert.equal(north.length, 4);
    for (const p of north) assert.ok(p[1] >= CH);
    // Walls + outer sides on the east/west faces.
    assert.equal(vertsWhere(side, [1, 0, 0]).length, 8);
    assert.equal(vertsWhere(side, [-1, 0, 0]).length, 8);
    assert.equal(vertsWhere(side, [0, -1, 0]).length, 4);
    assert.equal(ysAt(side, CH), 12);
    assert.equal(ysAt(side, 6), 8);
});

test('adjacent tunnel cells: no wall on the shared plane, lintels at ends', () => {
    const track = fakeTrack(1, 2);
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'tunnel', '0,1': 'tunnel' },
        { '0,0': [6, 6, 6, 6], '0,1': [6, 6, 6, 6] },
        { corridorAxis: () => 'ew' }));
    const side = group(groups, 'side');
    // One ceiling per cell.
    assert.equal(vertsWhere(side, [0, -1, 0]).length, 8);
    // The shared plane z=TS carries no flank face: the corridor runs on.
    for (const n of [[0, 0, 1], [0, 0, -1]]) {
        for (const p of vertsWhere(side, n)) {
            assert.notEqual(p[2], TS, 'no wall on the shared plane');
        }
    }
    // Mouth lintels at both ends of the pair: 8 verts per side face.
    assert.equal(vertsWhere(side, [1, 0, 0]).length, 8);
    assert.equal(vertsWhere(side, [-1, 0, 0]).length, 8);
});

test('adjacent box blocks share bit-identical corner coordinates', () => {
    const track = fakeTrack(2, 1);
    const h = hooks({ '0,0': 'box', '1,0': 'box' },
        { '0,0': BOX_HS, '1,0': BOX_HS });
    const groups = buildTrackBlocks(track, h);
    const side = group(groups, 'side');
    // The shared plane x=TS carries 4 verts from each cell's facing sides.
    const shared = [];
    for (let i = 0; i < side.positions.length; i += 3) {
        if (side.positions[i] === TS) {
            shared.push([side.positions[i], side.positions[i + 1],
                side.positions[i + 2]]);
        }
    }
    // Per cell the plane takes its facing side quad (4 verts) plus the two
    // N/S quad corners on it; every shared corner lands exactly where the
    // neighbour's does - the two cells agree bit-for-bit.
    assert.ok(shared.length >= 8);
    const counts = new Map();
    for (const p of shared) {
        const k = p.join(',');
        counts.set(k, (counts.get(k) || 0) + 1);
    }
    // Only the four shared-corner coordinates appear on the plane, and
    // each corner comes from BOTH cells.
    assert.deepEqual([...counts.keys()].sort(), [
        `${TS},0,0`, `${TS},0,${TS}`, `${TS},2,0`, `${TS},2,${TS}`,
    ]);
    for (const n of counts.values()) {
        assert.ok(n >= 2, 'every shared corner comes from both cells');
    }
    // Bit-identity in the same build: cell (0,0)'s east-plane corners
    // equal cell (1,0)'s west-plane corners exactly (===, no tolerance).
    // On the shared plane, +X verts are cell 0's east quad and -X verts
    // are cell 1's west quad.
    const aEast = vertsWhere(side, [1, 0, 0])
        .filter((p) => p[0] === TS).map((p) => p.join(',')).sort();
    const bWest = vertsWhere(side, [-1, 0, 0])
        .filter((p) => p[0] === TS).map((p) => p.join(',')).sort();
    assert.equal(aEast.length, 4);
    assert.equal(bWest.length, 4);
    assert.deepEqual(aEast, bWest);
});

test('cells with null cornerHeights get no block', () => {
    const track = fakeTrack(2, 1);
    // blockKind claims both cells, but only (0,0) has heights.
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'box', '1,0': 'box' }, { '0,0': BOX_HS }));
    assert.equal(groups.length, 2);
    assert.equal(group(groups, 'side').positions.length, 48);
    assert.equal(group(groups, 'top').positions.length, 12);
});

test('corridor axis falls back to the under-region longer axis', () => {
    // 4x2 under-region (wider than tall) -> corridor runs east-west.
    const cols = 6;
    const rows = 2;
    const wide = new Map();
    for (let r = 0; r < 2; r++) {
        for (let c = 1; c <= 4; c++) wide.set(r * cols + c, [0]);
    }
    const groups = buildTrackBlocks(fakeTrack(cols, rows, wide), hooks(
        { '2,0': 'tunnel' }, { '2,0': [6, 6, 6, 6] }));
    const side = group(groups, 'side');
    // 'ew' mouths: lintel verts only on the east/west faces.
    assert.equal(vertsWhere(side, [1, 0, 0]).length, 4);
    assert.equal(vertsWhere(side, [-1, 0, 0]).length, 4);
    assert.equal(vertsWhere(side, [0, -1, 0]).length, 4);

    // 2x4 under-region (taller than wide) -> corridor runs north-south.
    const cols2 = 2;
    const rows2 = 4;
    const tall = new Map();
    for (let r = 1; r <= 3; r++) {
        for (let c = 0; c < 2; c++) tall.set(r * cols2 + c, [0]);
    }
    const groups2 = buildTrackBlocks(fakeTrack(cols2, rows2, tall), hooks(
        { '0,2': 'tunnel' }, { '0,2': [6, 6, 6, 6] }));
    const side2 = group(groups2, 'side');
    // 'ns' mouths: lintel verts only on the north/south faces.
    assert.equal(vertsWhere(side2, [0, 0, 1]).length, 4);
    assert.equal(vertsWhere(side2, [0, 0, -1]).length, 4);
    assert.equal(vertsWhere(side2, [1, 0, 0]).length, 8);
});

test('groups are well-formed: finite, index-safe, uv 0..1', () => {
    const track = fakeTrack(2, 1);
    const groups = buildTrackBlocks(track, hooks(
        { '0,0': 'box', '1,0': 'wedge' },
        { '0,0': BOX_HS, '1,0': [2, 2, 0, 0] },
        { rampAxes: { '1,0': 'ew' } }));
    for (const g of groups) {
        assert.ok(g.material === 'side' || g.material === 'top');
        const verts = g.positions.length / 3;
        assert.equal(g.normals.length, g.positions.length);
        assert.equal(g.uvs.length, verts * 2);
        assert.ok(g.indices.length > 0);
        for (const idx of g.indices) {
            assert.ok(Number.isInteger(idx) && idx >= 0 && idx < verts);
        }
        for (const v of [...g.positions, ...g.normals, ...g.uvs]) {
            assert.ok(Number.isFinite(v));
        }
        for (const uv of g.uvs) {
            assert.ok(uv >= 0 && uv <= 1, 'uv inside 0..1');
        }
    }
});

test('buildTrackBlocks validates its injected hooks', () => {
    const track = fakeTrack(1, 1);
    assert.throws(() => buildTrackBlocks(track, {}), TypeError);
    assert.throws(
        () => buildTrackBlocks(track, {
            cornerHeights: () => null, rampAxis: () => null,
            blockKind: () => null, CORRIDOR_H: 0,
        }), TypeError);
    assert.throws(
        () => buildTrackBlocks(track, {
            cornerHeights: () => null, rampAxis: () => null,
            blockKind: () => null, CORRIDOR_H: '4',
        }), TypeError);
});

test('a track with no blocks returns an empty array', () => {
    const groups = buildTrackBlocks(fakeTrack(3, 3), hooks({}, {}));
    assert.deepEqual(groups, []);
});
