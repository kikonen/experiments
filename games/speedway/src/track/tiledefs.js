// Pure tile constants — no three.js — so race/path/tilemap consumers stay
// node-testable without the three resolve-hook stub. tiles.js re-exports.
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
// `surface` marks the ground types the render lays as tiltable quads, so the
// physics ride height can ask the same question the renderer does.
export const TILE_DEFS = {
    0: { name: 'grass', grip: 0.75 },
    1: { name: 'road', grip: 1.0, surface: true },
    2: { name: 'dirt', grip: 0.85, surface: true },
    3: { name: 'sand', grip: 0.5 },
    4: { name: 'water', grip: 0.0, solid: true, surface: true },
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
