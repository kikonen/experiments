import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// DOM stub for radialSprite()'s canvas (particles.js runs under node here).
globalThis.document = {
    createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
            createRadialGradient: () => ({ addColorStop() { } }),
            fillStyle: '',
            fillRect() { },
        }),
    }),
};

// particles.js imports bare 'three' - register the stub hook first.
register('./three-stub-hook.mjs', import.meta.url);
const { createParticles } = await import('../src/fx/particles.js');

function attrs(fx, which) {
    const pool = fx.group.children[which];
    return {
        pos: pool.geometry.attributes.position.array,
        col: pool.geometry.attributes.color.array,
    };
}

test('smoke emits, integrates and expires', () => {
    const fx = createParticles();
    fx.smoke(10, 20, 1);
    for (let i = 0; i < 30; i++) fx.update(1 / 60); // 0.5 s -> ~13 puffs
    const { pos, col } = attrs(fx, 0);
    assert.ok(pos.some((v) => Math.abs(v) > 1), 'positions were written');
    assert.ok(col.some((v, i) => i % 4 === 3 && v > 0), 'live alpha > 0');
    // outlive maxLife (1.0-1.4 s): everything must die and fade to 0
    for (let i = 0; i < 200; i++) fx.update(1 / 60);
    assert.ok(col.every((v, i) => i % 4 !== 3 || v === 0),
        'all smoke faded to zero alpha');
    fx.dispose();
});

test('sparks and fire integrate without throwing', () => {
    const fx = createParticles();
    fx.sparks(5, 5, 8);
    fx.fire(5, 5, true);
    for (let i = 0; i < 90; i++) fx.update(1 / 60);
    const { pos, col } = attrs(fx, 1);
    assert.ok(pos.some((v) => Math.abs(v) > 1), 'glow positions written');
    assert.ok(col.some((v, i) => i % 4 === 3 && v > 0), 'glow alpha > 0');
    fx.fire(5, 5, false);
    for (let i = 0; i < 120; i++) fx.update(1 / 60);
    assert.ok(col.every((v, i) => i % 4 !== 3 || v === 0),
        'sparks/fire expired');
    fx.dispose();
});

test('stale smoke sources stop emitting (leak regression)', () => {
    const fx = createParticles();
    fx.smoke(0, 0, 1);
    for (let i = 0; i < 30; i++) fx.update(1 / 60); // puffs emitted here
    // stop calling smoke() for this cell; after SMOKE_STALE it must drain
    for (let i = 0; i < 300; i++) fx.update(1 / 60);
    const { col } = attrs(fx, 0);
    assert.ok(col.every((v, i) => i % 4 !== 3 || v === 0),
        'no emitter left puffing at the old cell');
    fx.dispose();
});