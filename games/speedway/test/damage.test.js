import test from 'node:test';
import assert from 'node:assert/strict';
import { createDamage } from '../src/car/damage.js';
import { CONFIG } from '../src/config.js';

test('starts clean', () => {
    const d = createDamage();
    assert.equal(d.state.value, 0);
    assert.equal(d.state.smoke, 0);
    assert.equal(d.state.burned, false);
});

test('hit accumulates and clamps at 1', () => {
    const d = createDamage();
    d.hit(0.5);
    d.hit(0.5);
    d.hit(0.9);
    assert.equal(d.state.value, 1);
    d.hit(-3);
    assert.equal(d.state.value, 1);
});

test('smoke stays 0 below smokeAt', () => {
    const d = createDamage();
    d.hit(CONFIG.damage.smokeAt - 0.1);
    for (let i = 0; i < 240; i++) d.step(1 / 60, null);
    assert.equal(d.state.smoke, 0);
});

test('smoke rises above smokeAt and mirrors v.damage', () => {
    const d = createDamage();
    const v = { damage: 0 };
    d.hit(1);
    for (let i = 0; i < 240; i++) d.step(1 / 60, v);
    assert.ok(d.state.smoke > 0.9, `smoke ${d.state.smoke}`);
    assert.equal(v.damage, 1);
    assert.equal(d.state.burned, true);
});

test('burned is sticky until reset', () => {
    const d = createDamage();
    d.hit(1);
    d.step(1 / 60, null);
    assert.equal(d.state.burned, true);
    d.reset();
    assert.equal(d.state.value, 0);
    assert.equal(d.state.smoke, 0);
    assert.equal(d.state.burned, false);
});