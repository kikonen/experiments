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
    10: { name: 'houseA', grip: 0.5, solid: true, prop: true },
    11: { name: 'houseB', grip: 0.5, solid: true, prop: true },
    12: { name: 'houseC', grip: 0.5, solid: true, prop: true },
    13: { name: 'fence', grip: 0.5, solid: true, prop: true },
    14: { name: 'bush', grip: 0.6, solid: true, prop: true },
    15: { name: 'sign', grip: 0.5, solid: true, prop: true },
    16: { name: 'flag', grip: 1.0, prop: true },
};

const SIZE = 128;

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14) >>> 0) / 4294967296);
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

function finishTexture(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
}

function makeTexture(id, seed) {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    paintTile(ctx, id, mulberry32(seed));
    return finishTexture(canvas);
}

// Ground tile textures for ids 0..5; props (6+) are meshes, not textures.
export function createTileTextures() {
    const out = {};
    for (const key of Object.keys(PALETTES)) {
        out[Number(key)] = makeTexture(Number(key), 1337 + Number(key) * 101);
    }
    return out;
}

// Bit i set when the neighbour in direction i holds the same id:
// 0 = north (row-1), 1 = east (col+1), 2 = south (row+1), 3 = west (col-1).
// Out-of-bounds neighbours count as NOT the same id.
export function surfaceMaskAt(tiles, cols, rows, col, row, id) {
    const isSame = (c, r) => c >= 0 && c < cols && r >= 0 && r < rows
        && tiles[r * cols + c] === id;
    let mask = 0;
    if (isSame(col, row - 1)) mask |= 1;
    if (isSame(col + 1, row)) mask |= 2;
    if (isSame(col, row + 1)) mask |= 4;
    if (isSame(col - 1, row)) mask |= 8;
    return mask;
}

// Road specialisation of surfaceMaskAt.
export function roadMaskAt(tiles, cols, rows, col, row) {
    return surfaceMaskAt(tiles, cols, rows, col, row, TILE.ROAD);
}

// Gradient axis per mask bit; the canvas top row maps to north because the
// plane UVs are Y-flipped by three's default flipY.
const EDGE_LINES = [
    [0, 0, 0, SIZE * 0.28],
    [SIZE, 0, SIZE * 0.72, 0],
    [0, SIZE, 0, SIZE * 0.72],
    [0, 0, SIZE * 0.28, 0],
];

const GRASS_EDGE = 'rgba(63,125,51,'; // #3f7d33, fading from ~0.85 alpha

// Corner masks (two orthogonal road bits): grass bite at the corner
// between the two NON-road edges, in canvas coords.
const GRASS_BITE_CORNER = {
    3: [0, SIZE],   // roads N|E, non-road S,W -> SW corner
    6: [0, 0],      // roads E|S, non-road N,W -> NW corner
    12: [SIZE, 0],  // roads S|W, non-road N,E -> NE corner
    9: [SIZE, SIZE], // roads W|N, non-road S,E -> SE corner
};

const GRASS = PALETTES[TILE.GRASS];

// Grass corner: the curved triangle between the tile corner and a quarter
// arc of radius SIZE/2 centred on the tile centre. The arc is the asphalt
// boundary, so the road corner stays rounded and no green lands on it.
function drawGrassBite(ctx, cx, cy, rng) {
    const ox = SIZE / 2;
    const oy = SIZE / 2;
    const r = SIZE / 2;
    // Tangent points where the arc meets the two edges at the corner.
    const a1 = Math.atan2(0, cx - ox);
    const a2 = Math.atan2(cy - oy, 0);
    const ac = Math.atan2(cy - oy, cx - ox); // corner direction from centre
    // Sweep the pi/2 way that passes through the corner direction.
    const ccw = ((ac - a1 + Math.PI * 2) % (Math.PI * 2)) > Math.PI;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, oy);
    ctx.arc(ox, oy, r, a1, a2, ccw);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = GRASS.base;
    ctx.fillRect(0, 0, SIZE, SIZE);
    speckle(ctx, rng, 14, GRASS.specks, 0.8, 2.4, 0.8);
    ctx.restore();
}

function makeSurfaceTexture(id, mask, seed) {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    const rng = mulberry32(seed);
    paintTile(ctx, id, rng);
    const corner = GRASS_BITE_CORNER[mask];
    if (corner) drawGrassBite(ctx, corner[0], corner[1], rng);
    // Grass fade only where the neighbour is NOT the same id: connected
    // edges stay full surface so the ribbon has no seams.
    for (let bit = 0; bit < 4; bit++) {
        if (mask & (1 << bit)) continue;
        const grad = ctx.createLinearGradient(...EDGE_LINES[bit]);
        grad.addColorStop(0, GRASS_EDGE + '0.85)');
        grad.addColorStop(1, GRASS_EDGE + '0)');
        ctx.fillStyle = grad;
        // Clamped gradient: opaque at the edge, transparent past the band.
        ctx.fillRect(0, 0, SIZE, SIZE);
    }
    return finishTexture(canvas);
}

// One texture per surfaceMaskAt mask (0..15) for a surface id: grass-fade
// strips on non-same edges plus rounded corner bites; same base seed as the
// plain tile texture so masked and unmasked tiles match.
export function createSurfaceTextures(id) {
    const out = [];
    for (let mask = 0; mask < 16; mask++) {
        out.push(makeSurfaceTexture(id, mask, 1337 + id * 101));
    }
    return out;
}

export function createRoadTextures() {
    return createSurfaceTextures(TILE.ROAD);
}
export function createDirtTextures() {
    return createSurfaceTextures(TILE.DIRT);
}
export function createWaterTextures() {
    return createSurfaceTextures(TILE.WATER);
}
