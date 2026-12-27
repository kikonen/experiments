import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

// DOM stub that RECORDS 2d ops per canvas so tests can verify drawn shapes.
const canvasLog = [];
globalThis.document = {
    createElement: () => {
        const ops = [];
        const canvas = {
            width: 0,
            height: 0,
            ops,
            getContext: () => ({
                fillStyle: '',
                globalAlpha: 1,
                moveTo(...args) { ops.push({ op: 'moveTo', args }); },
                lineTo(...args) { ops.push({ op: 'lineTo', args }); },
                closePath() { ops.push({ op: 'closePath', args: [] }); },
                fillRect(...args) { ops.push({ op: 'fillRect', args }); },
                beginPath() { ops.push({ op: 'beginPath', args: [] }); },
                arc(...args) { ops.push({ op: 'arc', args }); },
                fill() { ops.push({ op: 'fill', args: [] }); },
                clip() { ops.push({ op: 'clip', args: [] }); },
                save() { ops.push({ op: 'save', args: [] }); },
                restore() { ops.push({ op: 'restore', args: [] }); },
                createLinearGradient(...args) {
                    ops.push({ op: 'gradient', args });
                    return { addColorStop() { } };
                },
            }),
        };
        canvasLog.push(canvas);
        return canvas;
    },
};

// tiles.js imports bare 'three' - register the stub hook BEFORE the import.
register('./three-stub-hook.mjs', import.meta.url);
const { roadMaskAt, createRoadTextures, surfaceMaskAt, createSurfaceTextures, TILE } =
    await import('../src/track/tiles.js');

const SIZE = 128;
const BITE_R = SIZE * 0.5;
const HALF = SIZE / 2;
const PI = Math.PI;

// Textures are generated in mask order 0..15, so canvas N is mask N.
function roadTextureOps(mask) {
    canvasLog.length = 0;
    createRoadTextures();
    return canvasLog[mask].ops;
}

const grads = (ops) => ops.filter((o) => o.op === 'gradient');
// Corner-bite arcs have radius SIZE/2; speckle arcs are far smaller.
const biteArcs = (ops) =>
    ops.filter((o) => o.op === 'arc' && o.args[2] === BITE_R);

// Corner masks -> [cornerX, cornerY, startAngle, endAngle, ccw]: the
// grass-corner arc is centred on the tile centre (HALF, HALF) with radius
// SIZE/2, tangent to both edges at their midpoints, so the asphalt corner
// stays rounded and no grass is painted onto the road.
const CORNER_ARC = {
    3: [0, SIZE, PI, PI / 2, true],
    6: [0, 0, PI, -PI / 2, false],
    12: [SIZE, 0, 0, -PI / 2, true],
    9: [SIZE, SIZE, 0, PI / 2, false],
};

function assertCornerArc(ops, mask) {
    const [cornerX, cornerY, a1, a2, ccw] = CORNER_ARC[mask];
    const arcs = biteArcs(ops);
    assert.equal(arcs.length, 1);
    const [x, y, r, s, e, anti] = arcs[0].args;
    assert.equal(x, HALF, 'arc centred on tile centre x');
    assert.equal(y, HALF, 'arc centred on tile centre y');
    assert.equal(r, BITE_R);
    assert.ok(Math.abs(s - a1) < 1e-12, 'arc start angle');
    assert.ok(Math.abs(e - a2) < 1e-12, 'arc end angle');
    assert.equal(anti, ccw);
    const moves = ops.filter((o) => o.op === 'moveTo');
    assert.ok(moves.some((o) => o.args[0] === cornerX
        && o.args[1] === cornerY), 'grass path starts at the tile corner');
}

function surfaceTextureOps(id, mask) {
    canvasLog.length = 0;
    createSurfaceTextures(id);
    return canvasLog[mask].ops;
}

// Number of set bits per mask 0..15; fade count = 4 - popcount(mask).
const POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

const SURFACES = [
    ['road', TILE.ROAD],
    ['dirt', TILE.DIRT],
    ['water', TILE.WATER],
];

test('surfaceMaskAt: bits set only for same-id neighbours', () => {
    const tiles = [0, 2, 0, 4, 2, 2, 0, 2, 0]; // 3x3
    // dirt cell (1,1): dirt N/E/S, water W -> 0b0111
    assert.equal(surfaceMaskAt(tiles, 3, 3, 1, 1, TILE.DIRT), 7);
    // water cell (1,0): no water neighbours -> 0
    assert.equal(surfaceMaskAt(tiles, 3, 3, 1, 0, TILE.WATER), 0);
    // road mask ignores dirt and water neighbours
    assert.equal(roadMaskAt(tiles, 3, 3, 1, 1), 0);
});

test('surfaceMaskAt: out-of-bounds neighbours never set bits', () => {
    const tiles = [2, 2, 0, 2, 0, 0, 0, 0, 0]; // 3x3 dirt L-shape
    assert.equal(surfaceMaskAt(tiles, 3, 3, 0, 0, TILE.DIRT), 6); // E + S
    assert.equal(surfaceMaskAt(tiles, 3, 3, 2, 2, TILE.DIRT), 0);
});

test('surfaceMaskAt matches roadMaskAt for the road id', () => {
    const tiles = [0, 1, 0, 1, 1, 1, 0, 1, 0];
    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
            assert.equal(surfaceMaskAt(tiles, 3, 3, c, r, TILE.ROAD),
                roadMaskAt(tiles, 3, 3, c, r));
        }
    }
});

test('roadMaskAt: interior cell with road north+east -> 0b0011', () => {
    const tiles = [0, 1, 0, 0, 1, 1, 0, 0, 0]; // 3x3
    assert.equal(roadMaskAt(tiles, 3, 3, 1, 1), 3);
});

test('roadMaskAt: isolated road cell -> 0', () => {
    const tiles = [0, 0, 0, 0, 1, 0, 0, 0, 0];
    assert.equal(roadMaskAt(tiles, 3, 3, 1, 1), 0);
});

test('roadMaskAt: corner cell, out-of-bounds neighbours not set', () => {
    const tiles = [1, 1, 0, 1, 0, 0, 0, 0, 0]; // 3x3, road L-shape
    assert.equal(roadMaskAt(tiles, 3, 3, 0, 0), 6); // east + south only
    assert.equal(roadMaskAt(tiles, 3, 3, 1, 0), 8); // west only
    assert.equal(roadMaskAt(tiles, 3, 3, 0, 1), 1); // north only
});

test('roadMaskAt: cross pattern -> full mask 15', () => {
    const tiles = [0, 1, 0, 1, 1, 1, 0, 1, 0];
    assert.equal(roadMaskAt(tiles, 3, 3, 1, 1), 15);
});

test('createRoadTextures: 16 distinct canvas textures', () => {
    const texs = createRoadTextures();
    assert.equal(texs.length, 16);
    assert.equal(new Set(texs).size, 16, 'one texture per mask');
    for (const tex of texs) {
        assert.equal(typeof tex, 'object');
        assert.ok(tex.canvas, 'texture wraps a canvas');
        assert.equal(tex.colorSpace, 'srgb');
    }
});

test('road texture mask 0: four edge gradients, no bite arc', () => {
    const ops = roadTextureOps(0);
    assert.equal(grads(ops).length, 4);
    assert.equal(biteArcs(ops).length, 0);
});

test('road texture mask 15: no gradients, no bite arc', () => {
    const ops = roadTextureOps(15);
    assert.equal(grads(ops).length, 0);
    assert.equal(biteArcs(ops).length, 0);
});

test('road texture mask 3: S+W fades, SW grass corner rounded off centre', () => {
    const ops = roadTextureOps(3);
    const g = grads(ops);
    assert.equal(g.length, 2);
    assert.ok(g.some((x) => x.args[1] === SIZE), 'south edge gradient');
    assert.ok(g.some((x) => x.args[0] === 0 && x.args[2] > 0
        && x.args[3] === 0), 'west edge gradient');
    assertCornerArc(ops, 3);
});

test('road texture mask 6: two fades, NW grass corner rounded off centre', () => {
    const ops = roadTextureOps(6);
    assert.equal(grads(ops).length, 2);
    assertCornerArc(ops, 6);
});

test('road texture mask 12: two fades, NE grass corner rounded off centre', () => {
    const ops = roadTextureOps(12);
    assert.equal(grads(ops).length, 2);
    assertCornerArc(ops, 12);
});

test('road texture mask 9: two fades, SE grass corner rounded off centre', () => {
    const ops = roadTextureOps(9);
    assert.equal(grads(ops).length, 2);
    assertCornerArc(ops, 9);
});

// Dirt and water get the same mask machinery as road: per-mask fades on
// non-same edges plus the same off-centre corner bite at masks 3/6/9/12.
for (const [name, id] of SURFACES) {
    test(`${name}: createSurfaceTextures gives 16 distinct textures`, () => {
        const texs = createSurfaceTextures(id);
        assert.equal(texs.length, 16);
        assert.equal(new Set(texs).size, 16, 'one texture per mask');
        for (const tex of texs) {
            assert.equal(typeof tex, 'object');
            assert.ok(tex.canvas, 'texture wraps a canvas');
            assert.equal(tex.colorSpace, 'srgb');
        }
    });
    test(`${name} mask 0: four edge gradients, no bite arc`, () => {
        const ops = surfaceTextureOps(id, 0);
        assert.equal(grads(ops).length, 4);
        assert.equal(biteArcs(ops).length, 0);
    });
    test(`${name} mask 15: no gradients, no bite arc`, () => {
        const ops = surfaceTextureOps(id, 15);
        assert.equal(grads(ops).length, 0);
        assert.equal(biteArcs(ops).length, 0);
    });
    for (const mask of [3, 6, 9, 12]) {
        test(`${name} mask ${mask}: fades on all non-${name} edges, corner bite`, () => {
            const ops = surfaceTextureOps(id, mask);
            assert.equal(grads(ops).length, 4 - POPCOUNT[mask]);
            assertCornerArc(ops, mask);
        });
    }
}

test('build.js passes node --check', () => {
    const path = fileURLToPath(
        new URL('../src/track/build.js', import.meta.url));
    execFileSync(process.execPath, ['--check', path]);
});
