import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, load, save } from '../src/options.js';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
};

test('defaults include the track2 selector default', () => {
    assert.equal(DEFAULTS.track, 'track2');
});

test('load falls back to defaults with empty storage', () => {
    const o = load();
    assert.equal(o.track, 'track2');
    assert.equal(o.laps, DEFAULTS.laps);
    assert.equal(o.difficulty, DEFAULTS.difficulty);
});

test('save/load round-trips the selected track', () => {
    save({ ...load(), track: 'track1' });
    assert.equal(load().track, 'track1');
    save({ ...load(), track: 'track2' });
    assert.equal(load().track, 'track2');
});

test('load ignores corrupted storage', () => {
    globalThis.localStorage.setItem('speedway.opts', '{oops');
    assert.equal(load().track, 'track2');
});

test('load survives a missing localStorage', () => {
    const saved = globalThis.localStorage;
    delete globalThis.localStorage;
    try {
        assert.equal(load().track, 'track2');
    } finally {
        globalThis.localStorage = saved;
    }
});