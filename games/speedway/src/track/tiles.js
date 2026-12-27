import * as THREE from 'three';

export const TILE = {
    GRASS: 0,
    ROAD: 1,
    DIRT: 2,
    SAND: 3,
    WATER: 4,
    ROCK: 5,
};

// Prop tiles (6+) never appear in the tiles array; they are placed via the
// track JSON `props` array and rendered as instanced meshes by build.js.
export const TILE_DEFS = {
    0: { name: 'grass', grip: 0.75 },
    1: { name: 'road', grip: 1.0 },
    2: { name: 'dirt', grip: 0.85 },
    3: { name: 'sand', grip: 0.5 },
    4: { name: 'water', grip: 0.0, solid: true },
    5: { name: 'rock', grip: 0.0, solid: true },
    6: { name: 'tree', grip: 0.75, solid: true, prop: true },
    7: { name: 'boulder', grip: 0.6, solid: true, prop: true },
    8: { name: 'gate', grip: 1.0, prop: true },
    9: { name: 'tires', grip: 0.6, solid: true, prop: true },
};

const SIZE = 128;

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Every feature is stamped at all nine wrap offsets so the texture tiles
// seamlessly on both axes.
function speckle(ctx, rng, count, colors, rMin, rMax, alpha) {
    ctx.globalAlpha = alpha;
    for (let i = 0; i < count; i++) {
        const x = rng() * SIZE;
        const y = rng() * SIZE;
        const r = rMin + rng() * (rMax - rMin);
        ctx.fillStyle = colors[(rng() * colors.length) | 0];
        for (const dx of [-SIZE, 0, SIZE]) {
            for (const dy of [-SIZE, 0, SIZE]) {
                ctx.beginPath();
                ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    ctx.globalAlpha = 1;
}

const PALETTES = {
    0: { base: '#3f7d33', specks: ['#356b2b', '#4a8c3c', '#2f6126', '#57993f'] },
    1: { base: '#4a4a52', specks: ['#414149', '#55555e', '#3a3a41', '#5e5e66'] },
    2: { base: '#8a6a3f', specks: ['#7a5c35', '#99774a', '#6e5230', '#a5825a'] },
    3: { base: '#d8c07a', specks: ['#cbb26a', '#e3cf8e', '#bfa558', '#eeda9d'] },
    4: { base: '#2a63b8', specks: ['#3a76cc', '#245aa8', '#4a86d8', '#7fa8dd'] },
    5: { base: '#6e6e74', specks: ['#616167', '#7c7c83', '#545459', '#8a8a90'] },
};

function paintTile(ctx, id, rng) {
    const pal = PALETTES[id];
    ctx.fillStyle = pal.base;
    ctx.fillRect(0, 0, SIZE, SIZE);
    speckle(ctx, rng, 26, pal.specks, 4, 12, 0.5);
    speckle(ctx, rng, 90, pal.specks, 0.8, 2.4, 0.8);
    if (id === TILE.ROAD) {
        speckle(ctx, rng, 6, ['#2f2f35', '#63636b'], 6, 14, 0.25);
    }
    if (id === TILE.WATER) {
        speckle(ctx, rng, 10, ['#8fb6e6', '#a9c8ee'], 1.2, 3.0, 0.5);
    }
}

function makeTexture(id, seed) {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    paintTile(ctx, id, mulberry32(seed));
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
}

// Ground tile textures for ids 0..5; props (6+) are meshes, not textures.
export function createTileTextures() {
    const out = {};
    for (const key of Object.keys(PALETTES)) {
        out[Number(key)] = makeTexture(Number(key), 1337 + Number(key) * 101);
    }
    return out;
}