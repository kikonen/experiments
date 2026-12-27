import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// props.js imports bare 'three' - register the stub hook BEFORE the import.
register('./three-stub-hook.mjs', import.meta.url);
const { buildScenery } = await import('../src/track/props.js');

// Minimal synthetic track: only the fields buildScenery reads
// (tileSize, props[].tile/x/y/rot). Two flags per checkpoint.
const track = {
    tileSize: 8,
    props: [
        { tile: 16, x: 2, y: 3, rot: 0 },
        { tile: 16, x: 6, y: 1, rot: 0 },
        { tile: 16, x: 9, y: 4, rot: 0 },
        { tile: 16, x: 12, y: 7, rot: 0 },
        { tile: 14, x: 4, y: 5, rot: 0 }, // a bush: not a flag
    ],
};

test('buildScenery collects flag pennants with checkpoint indices', () => {
    const scenery = buildScenery(track);
    assert.equal(scenery.flags.length, 4);
    assert.deepEqual(scenery.flags.map((f) => f.cp), [0, 0, 1, 1]);
    for (const f of scenery.flags) {
        assert.ok(f.group, 'flag entry has a group');
        assert.ok(f.pennant, 'flag entry has a pennant mesh');
        f.pennant.visible = false; // visible must be settable
        assert.equal(f.pennant.visible, false);
        f.pennant.visible = true;
    }
    scenery.dispose();
});

test('update animates pennants and bushes under the stub', () => {
    const scenery = buildScenery(track);
    scenery.update(0);
    for (const f of scenery.flags) {
        assert.equal(typeof f.pennant.rotation.y, 'number');
        assert.ok(Number.isFinite(f.pennant.rotation.y));
    }
    scenery.update(1.0);
    for (const f of scenery.flags) {
        assert.equal(typeof f.pennant.rotation.y, 'number');
        assert.ok(Number.isFinite(f.pennant.rotation.y));
        assert.ok(Math.abs(f.pennant.rotation.y) <= 0.28 + 1e-9);
    }
    scenery.update(12.345); // any monotonic t must be safe
    scenery.dispose();
});