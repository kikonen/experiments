import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

// DOM stub so createRoadTextures()'s canvas path runs under node
// (same pattern as fx.test.js, plus createLinearGradient for edge fades).
globalThis.document = {
    createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
            fillStyle: '',
            globalAlpha: 1,
            fillRect() { },
            beginPath() { },
            arc() { },
            fill() { },
            createLinearGradient: () => ({ addColorStop() { } }),
        }),
    }),
};

// tiles.js imports bare 'three' - register the stub hook BEFORE the import.
register('./three-stub-hook.mjs', import.meta.url);
const { roadMaskAt, createRoadTextures } =
    await import('../src/track/tiles.js');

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

test('build.js passes node --check', () => {
    const path = fileURLToPath(
        new URL('../src/track/build.js', import.meta.url));
    execFileSync(process.execPath, ['--check', path]);
});