import { TILE, TILE_DEFS } from './tiles.js';

// Collision radii (m) for solid props; point props use these in solidPropAt.
const PROP_RADIUS = {
    6: 1.4, 7: 1.6, 9: 1.1,
    10: 4.4, 11: 4.4, 12: 4.4, 13: 1.2, 14: 0.9, 15: 0.5,
};

function bad(msg) {
    throw new Error(`Invalid track data: ${msg}`);
}

function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
}

export function loadTrack(json) {
    if (!json || typeof json !== 'object') bad('track is not an object');
    const { cols, rows, tiles, tileSize } = json;
    if (!isNum(tileSize) || tileSize <= 0) bad('tileSize must be > 0');
    if (!Number.isInteger(cols) || cols <= 0) bad('cols must be a positive integer');
    if (!Number.isInteger(rows) || rows <= 0) bad('rows must be a positive integer');
    if (!Array.isArray(tiles) || tiles.length !== cols * rows) {
        bad(`tiles.length must be cols*rows (${cols * rows})`);
    }
    for (let i = 0; i < tiles.length; i++) {
        const id = tiles[i];
        if (!Number.isInteger(id) || !(id in TILE_DEFS)) {
            bad(`tiles[${i}] = ${id} is not a known tile id`);
        }
    }
    const start = json.start;
    if (!start || !isNum(start.x) || !isNum(start.y) || !isNum(start.heading)) {
        bad('start needs numeric x, y and heading');
    }
    const cps = json.checkpoints;
    if (!Array.isArray(cps) || cps.length < 3) bad('need at least 3 checkpoints');
    for (let i = 0; i < cps.length; i++) {
        if (!cps[i] || !isNum(cps[i].x) || !isNum(cps[i].y)) {
            bad(`checkpoints[${i}] needs numeric x and y`);
        }
    }
    let props = json.props || [];
    if (!Array.isArray(props)) bad('props must be an array');
    props = props.map((p, i) => {
        if (!p || !(p.tile in TILE_DEFS) || !TILE_DEFS[p.tile].prop) {
            bad(`props[${i}].tile = ${p && p.tile} is not a known prop tile id`);
        }
        if (!isNum(p.x) || !isNum(p.y)) bad(`props[${i}] needs numeric x and y`);
        return { tile: p.tile, x: p.x, y: p.y, rot: isNum(p.rot) ? p.rot : 0 };
    });
    const laps = json.laps === undefined ? 3 : json.laps;
    if (!Number.isInteger(laps) || laps < 1) bad('laps must be a positive integer');
    return {
        name: json.name || 'unnamed',
        tileSize, cols, rows,
        tiles: tiles.slice(),
        props,
        start: { x: start.x, y: start.y, heading: start.heading },
        checkpoints: cps.map((c) => ({ x: c.x, y: c.y })),
        laps,
    };
}

export function tileAt(track, wx, wz) {
    const col = Math.floor(wx / track.tileSize);
    const row = Math.floor(wz / track.tileSize);
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) return TILE.ROCK;
    return track.tiles[row * track.cols + col];
}

export function solidAt(track, wx, wz) {
    return TILE_DEFS[tileAt(track, wx, wz)].solid === true;
}

export function gripAt(track, wx, wz) {
    return TILE_DEFS[tileAt(track, wx, wz)].grip;
}

// Extra helper (beyond contract): circle-vs-prop test for the solid props
// listed in track.props, so game.js can collide trees/boulders/tires.
export function solidPropAt(track, wx, wz) {
    for (const p of track.props) {
        const r = PROP_RADIUS[p.tile];
        if (r === undefined) continue;
        const px = p.x * track.tileSize;
        const py = p.y * track.tileSize;
        const dx = wx - px;
        const dz = wz - py;
        if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
}