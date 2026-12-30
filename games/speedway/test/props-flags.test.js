import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// props.js imports bare 'three' - register the stub hook BEFORE the import.
register('./three-stub-hook.mjs', import.meta.url);
const THREE = await import('three');
const { buildScenery } = await import('../src/track/props.js');

const TAU = Math.PI * 2;

// Minimal synthetic tracks: only the fields buildScenery reads
// (tileSize, props[].tile/x/y/rot). Two flags per checkpoint.
function mixedTrack() {
    return {
        tileSize: 8,
        props: [
            { tile: 10, x: 2, y: 3, rot: 0.3 }, // houseA
            { tile: 11, x: 5, y: 2, rot: 0 }, // houseB
            { tile: 12, x: 8, y: 6, rot: 1.2 }, // houseC
            { tile: 13, x: 3, y: 8, rot: 0 }, // fence
            { tile: 14, x: 4, y: 5, rot: 0 }, // bush
            { tile: 14, x: 6, y: 9, rot: 0.5 }, // bush
            { tile: 15, x: 7, y: 4, rot: 0 }, // sign
            { tile: 16, x: 2, y: 3, rot: 0 },
            { tile: 16, x: 6, y: 1, rot: 0 },
            { tile: 16, x: 9, y: 4, rot: 0 },
            { tile: 16, x: 12, y: 7, rot: 0 },
        ],
    };
}

function flagTrack60() {
    const props = [];
    for (let i = 0; i < 60; i++) props.push({ tile: 16, x: i % 20, y: i, rot: 0 });
    return { tileSize: 8, props };
}

// One wedge cell: the road climbs north to 4 m, so cell (3,3) at 2 m is a
// ramp and renders as a wedge from 2 m down to its 0 m southern neighbour.
function rampTrack() {
    const cols = 8;
    const rows = 8;
    const tiles = new Array(cols * rows).fill(1); // road
    const elev = new Array(cols * rows).fill(0);
    elev[2 * cols + 3] = 4;
    elev[3 * cols + 3] = 2;
    return {
        tileSize: 8, cols, rows, tiles, elev,
        props: [{ tile: 16, x: 3.5, y: 3.5, rot: 0 }],
    };
}

const byName = (scenery) =>
    Object.fromEntries(scenery.group.children.map((m) => [m.name, m]));

// Record matrices passed to setMatrixAt after build.
function record(mesh) {
    const calls = [];
    mesh.setMatrixAt = (i, m) => calls.push({ i, e: m.elements.slice() });
    return calls;
}

const finite = (e) => e.every(Number.isFinite);
const zeroed = (e) => e[0] === 0 && e[5] === 0 && e[10] === 0;

// Pennant orbits the POLE: lift to flap height, swing about Y, then reach
// out from the axis (propM * lift * rot * offset).
function expectedPennant(p, t, phase, ts) {
    const out = new THREE.Matrix4();
    out.makeTranslation(p.x * ts, 0, p.y * ts);
    out.multiply(new THREE.Matrix4().makeTranslation(0, 2.3, 0));
    out.multiply(
        new THREE.Matrix4().makeRotationY(Math.sin(t * 6 + phase) * 0.28));
    out.multiply(new THREE.Matrix4().makeTranslation(0.71, 0, 0));
    return out.elements;
}

test('scenery is a handful of InstancedMeshes, one per part pair', () => {
    const scenery = buildScenery(mixedTrack());
    const meshes = scenery.group.children;
    assert.ok(meshes.length > 0);
    assert.ok(meshes.length <= 24,
        `expected <= 24 instanced meshes, got ${meshes.length}`);
    for (const m of meshes) {
        assert.ok(m.isInstancedMesh, `${m.name} is instanced`);
        assert.ok(m.count > 0, `${m.name} has instances`);
    }
    scenery.dispose();
});

test('flags metadata: 60 flags, cp = floor(ordinal/2), phases present', () => {
    const scenery = buildScenery(flagTrack60());
    assert.equal(scenery.flags.length, 60);
    scenery.flags.forEach((f, i) => {
        assert.equal(f.cp, Math.floor(i / 2));
        assert.equal(typeof f.phase, 'number');
        assert.ok(f.phase >= 0 && f.phase < TAU);
        assert.deepEqual(Object.keys(f).sort(), ['cp', 'phase'],
            'no mesh references in flag metadata');
    });
    scenery.dispose();
});

test('update rewrites pennant and bush instance matrices', () => {
    const scenery = buildScenery(mixedTrack());
    const meshes = byName(scenery);
    const pennant = record(meshes.pennant);
    const blobA = record(meshes.blobA);
    const blobB = record(meshes.blobB);
    scenery.update(0);
    scenery.update(1.25);
    assert.equal(pennant.length, 8, 'two updates, one matrix per flag');
    assert.equal(blobA.length, 4, 'two updates, one blobA per bush');
    assert.equal(blobB.length, 8, 'two updates, two blobB per bush');
    for (const c of [...pennant, ...blobA, ...blobB]) {
        assert.ok(finite(c.e), 'matrix elements finite');
    }
    scenery.dispose();
});

test('a flag on a ramp cell stands on the wedge, not on the flat cell top', () => {
    const scenery = buildScenery(rampTrack());
    const pennant = record(byName(scenery).pennant);
    scenery.update(0);
    assert.equal(pennant.length, 1);
    // Wedge corners [2, 2, 0, 0]: at the cell centre the rendered surface
    // is 1 m, while the flat cell elevation says 2 - a pole left hanging a
    // metre in the air is the "flags standing in air" defect.
    const y = pennant[0].e[13];
    assert.ok(Math.abs(y - (1 + 2.3)) < 1e-6,
        `pennant pivot y ${y} is not the wedge surface (1) + 2.3`);
    scenery.dispose();
});

test('pennant flap matches sin(t*6+phase)*0.28 about its pivot', () => {
    const track = mixedTrack();
    const scenery = buildScenery(track);
    const pennant = record(byName(scenery).pennant);
    const flags = track.props.filter((p) => p.tile === 16);
    for (const t of [0, 0.37, 12.345]) {
        pennant.length = 0;
        scenery.update(t);
        flags.forEach((p, i) => {
            assert.equal(pennant[i].i, i, 'instances written in order');
            const want = expectedPennant(p, t, scenery.flags[i].phase,
                track.tileSize);
            const got = pennant[i].e;
            for (let k = 0; k < 16; k++) {
                assert.ok(Math.abs(got[k] - want[k]) < 1e-9,
                    `pennant ${i} element ${k} at t=${t}`);
            }
        });
    }
    scenery.dispose();
});

test('hiddenCps zeroes those pennants and leaves the rest drawn', () => {
    const scenery = buildScenery(mixedTrack());
    const pennant = record(byName(scenery).pennant);

    pennant.length = 0;
    scenery.update(0, [0]); // cp 0 hidden: instances 0 and 1
    assert.ok(zeroed(pennant[0].e) && zeroed(pennant[1].e));
    assert.ok(!zeroed(pennant[2].e) && !zeroed(pennant[3].e));

    pennant.length = 0;
    scenery.update(0, new Set([1])); // Set form works too
    assert.ok(!zeroed(pennant[0].e) && !zeroed(pennant[1].e));
    assert.ok(zeroed(pennant[2].e) && zeroed(pennant[3].e));

    pennant.length = 0;
    scenery.update(0.5); // no hiddenCps: everything drawn
    for (const c of pennant) assert.ok(!zeroed(c.e));
    scenery.dispose();
});

test('bush sway rotates blobs by at most 0.03 rad', () => {
    const scenery = buildScenery(mixedTrack());
    const blobA = record(byName(scenery).blobA);
    const blobB = record(byName(scenery).blobB);
    for (const t of [0, 0.9, 7.7]) {
        blobA.length = 0;
        blobB.length = 0;
        scenery.update(t);
        for (const c of [...blobA, ...blobB]) {
            // e[1] = sin(sway) * blob scale; scales are <= 0.85.
            assert.ok(Math.abs(c.e[1]) <= 0.03 + 1e-9, 'sway amplitude');
            assert.ok(finite(c.e));
        }
    }
    scenery.dispose();
});

test('bush sway and pennant flap actually move over time', () => {
    const scenery = buildScenery(mixedTrack());
    const meshes = byName(scenery);
    const pennant = record(meshes.pennant);
    const blobA = record(meshes.blobA);
    scenery.update(0.1);
    const a = pennant[0].e.slice();
    const ba = blobA[0].e.slice();
    scenery.update(0.6);
    assert.notDeepEqual(pennant[4].e, a, 'pennant flap animates');
    assert.notDeepEqual(blobA[2].e, ba, 'bush sway animates');
    scenery.dispose();
});

test('dispose disposes geometries and materials, clears the group', () => {
    const scenery = buildScenery(mixedTrack());
    let geos = 0;
    let mats = 0;
    for (const m of scenery.group.children) {
        m.geometry.dispose = () => { geos++; };
        m.material.dispose = () => { mats++; };
    }
    scenery.dispose();
    assert.ok(geos > 0, 'geometries disposed');
    assert.ok(mats > 0, 'materials disposed');
    assert.equal(scenery.group.children.length, 0);
});
