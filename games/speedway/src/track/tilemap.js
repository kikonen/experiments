// Pure imports only (tiledefs, not tiles): tilemap stays three-free so
// race/path/driver consumers never pull the render layer into node tests.
import { TILE, TILE_DEFS } from './tiledefs.js';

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

// Lower surfaces: a cell can carry a second level underneath the topmost one
// (a road passing beneath a bridge deck). Sparse and optional; absent means
// every cell has a single level.
function loadUnder(json, cols, rows) {
    if (json.under === undefined || json.under === null) return null;
    if (!Array.isArray(json.under)) bad('under must be an array');
    const cells = json.under.map((u, i) => {
        if (!u || !Number.isInteger(u.c) || !Number.isInteger(u.r)
            || u.c < 0 || u.c >= cols || u.r < 0 || u.r >= rows) {
            bad(`under[${i}] needs integer c and r inside the grid`);
        }
        if (!isNum(u.h)) bad(`under[${i}].h = ${u.h} is not a finite number`);
        return { c: u.c, r: u.r, h: u.h };
    });
    return cells.sort((a, b) => (a.r * cols + a.c) - (b.r * cols + b.c));
}

// Cell index -> lower heights, built once at load so lookups stay O(1).
function indexUnder(cells, cols) {
    if (!cells) return null;
    const map = new Map();
    for (const u of cells) {
        const key = u.r * cols + u.c;
        const list = map.get(key);
        if (list) list.push(u.h);
        else map.set(key, [u.h]);
    }
    return map;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// An ISOLATED PEAK: an elevated surface cell strictly higher than every
// same-tile neighbour within LEVEL_JOIN. Its two gradients cancel, so
// rampAxis bails, blockKind says 'box', and the cell renders flat at its own
// height while the wedges either side only reach the neighbours' heights -
// a cliff on each side, and rideHeight steps by the difference. A dip is
// fine: a descending wedge drops its foot onto the neighbour the box already
// sits on. Widen a summit to two cells and the problem disappears.
function isolatedPeaks(tiles, elev, cols, rows) {
    const found = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const h = elev[r * cols + c];
            if (h <= 0) continue;
            const id = tiles[r * cols + c];
            if (!TILE_DEFS[id].surface) continue;
            let near = 0;
            let highest = true;
            for (const [dc, dr] of NEIGHBOURS) {
                const nc = c + dc;
                const nr = r + dr;
                if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
                const ni = nr * cols + nc;
                if (tiles[ni] !== id) continue;
                if (Math.abs(elev[ni] - h) >= LEVEL_JOIN) continue;
                near++;
                if (elev[ni] >= h) highest = false;
            }
            if (near && highest) found.push([c, r, h]);
        }
    }
    return found;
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
    // Optional elevation layer: metres per cell, 0 = ground. Absent = all-zero.
    let elev = null;
    if (json.elev !== undefined && json.elev !== null) {
        if (!Array.isArray(json.elev) || json.elev.length !== cols * rows) {
            bad(`elev.length must be cols*rows (${cols * rows})`);
        }
        for (let i = 0; i < json.elev.length; i++) {
            if (!isNum(json.elev[i])) {
                bad(`elev[${i}] = ${json.elev[i]} is not a finite number`);
            }
        }
        elev = json.elev.slice();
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
        if (cps[i].h !== undefined && !isNum(cps[i].h)) {
            bad(`checkpoints[${i}].h must be a finite number`);
        }
    }
    if (elev) {
        const peaks = isolatedPeaks(tiles, elev, cols, rows);
        if (peaks.length) {
            const [c, r, h] = peaks[0];
            bad(`isolated peak at (${c}, ${r}) = ${h} m: a surface cell higher `
                + 'than every same-tile neighbour has no gradient, so it '
                + 'renders as a flat box and steps the ride height. Widen the '
                + `summit to two cells (${peaks.length} found)`);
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
    const under = loadUnder(json, cols, rows);
    return {
        name: json.name || 'unnamed',
        tileSize, cols, rows,
        tiles: tiles.slice(),
        elev,
        under,
        underIndex: indexUnder(under, cols),
        props,
        start: { x: start.x, y: start.y, heading: start.heading },
        checkpoints: cps.map((c) => ({
            x: c.x, y: c.y, h: isNum(c.h) ? c.h : 0,
        })),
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

// Surface height in metres at a world point: bilinear across cell centres,
// clamped at the map edge; 0 when the track carries no elev layer.
export function elevAt(track, wx, wz) {
    const e = track.elev;
    if (!e) return 0;
    const ts = track.tileSize;
    const fx = Math.min(track.cols - 1, Math.max(0, wx / ts - 0.5));
    const fz = Math.min(track.rows - 1, Math.max(0, wz / ts - 0.5));
    const c0 = Math.floor(fx);
    const r0 = Math.floor(fz);
    const c1 = Math.min(track.cols - 1, c0 + 1);
    const r1 = Math.min(track.rows - 1, r0 + 1);
    const tx = fx - c0;
    const tz = fz - r0;
    const at = (c, r) => e[r * track.cols + c];
    const n = at(c0, r0) * (1 - tx) + at(c1, r0) * tx;
    const s = at(c0, r1) * (1 - tx) + at(c1, r1) * tx;
    return n * (1 - tz) + s * tz;
}

// Every surface height available at a world point: the topmost one first
// (bilinear, exactly elevAt), then the marked lower levels of that cell.
// Lower levels are flat nearest-cell values: a level beneath a deck has no
// ramp of its own to interpolate.
export function surfacesAt(track, wx, wz) {
    const list = [elevAt(track, wx, wz)];
    const index = track.underIndex;
    if (index) {
        const col = Math.floor(wx / track.tileSize);
        const row = Math.floor(wz / track.tileSize);
        if (col >= 0 && row >= 0 && col < track.cols && row < track.rows) {
            const levels = index.get(row * track.cols + col);
            if (levels) {
                for (const h of levels) if (!list.includes(h)) list.push(h);
            }
        }
    }
    return list;
}

// The surface a body rides: the available height nearest its current one, so
// a car under the deck keeps the ground level and a car on the deck keeps the
// deck; a ramp offers one surface and glides. h is not a number (fresh car,
// reset) -> the topmost, which is the old elevAt behaviour.
export function surfaceNearest(track, wx, wz, h) {
    const list = surfacesAt(track, wx, wz);
    if (!isNum(h)) return list[0];
    let best = list[0];
    let bestD = Math.abs(best - h);
    for (let i = 1; i < list.length; i++) {
        const d = Math.abs(list[i] - h);
        if (d < bestD) {
            best = list[i];
            bestD = d;
        }
    }
    return best;
}

// A step of at least this many metres between same-surface neighbours is
// another level (a deck over the road), not a ramp. build.js asks the same
// question when it decides which quads to tilt.
export const LEVEL_JOIN = 4;

function cellIndex(track, col, row) {
    return row * track.cols + col;
}

// Flat elevation of one cell: the value the render draws that cell at.
export function cellElev(track, col, row) {
    if (!track.elev) return 0;
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) return 0;
    return track.elev[cellIndex(track, col, row)];
}

function nbElev(track, id, col, row, e) {
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) return e;
    if (track.tiles[cellIndex(track, col, row)] !== id) return e;
    const ne = cellElev(track, col, row);
    return Math.abs(ne - e) >= LEVEL_JOIN ? e : ne;
}

// Tilt of one cell's quad, or null when the render draws it flat. Shared so
// the ride height and the render cannot disagree about where a ramp is.
export function cellTilt(track, col, row) {
    const id = track.tiles[cellIndex(track, col, row)];
    if (!TILE_DEFS[id].surface) return null;
    const e = cellElev(track, col, row);
    if (e <= 0) return null;
    const ts = track.tileSize;
    const hN = nbElev(track, id, col, row - 1, e);
    const hS = nbElev(track, id, col, row + 1, e);
    const hW = nbElev(track, id, col - 1, row, e);
    const hE = nbElev(track, id, col + 1, row, e);
    const sz = (hS - hN) / (2 * ts);
    const sx = (hE - hW) / (2 * ts);
    if (Math.abs(sz) < 0.01 && Math.abs(sx) < 0.01) return null;
    return { sz, sx, y: e + (hN + hS + hW + hE - 4 * e) / 4 };
}

// The lower levels marked beneath one cell (a road under a deck), flat.
export function underLevels(track, col, row) {
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return [];
    }
    const list = track.underIndex
        && track.underIndex.get(cellIndex(track, col, row));
    return list || [];
}

// The height a body rides: the rendered top surface at that point - flat on
// a box cell, the sloped wedge on a ramp - or the nearest level beneath it,
// so a car under the deck keeps the ground and one on the deck keeps the deck.
export function rideHeight(track, wx, wz, h) {
    const col = Math.floor(wx / track.tileSize);
    const row = Math.floor(wz / track.tileSize);
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return elevAt(track, wx, wz);
    }
    const list = [topAt(track, wx, wz)];
    for (const u of underLevels(track, col, row)) {
        if (!list.includes(u)) list.push(u);
    }
    if (!isNum(h)) return list[0];
    let best = list[0];
    let bestD = Math.abs(best - h);
    for (let i = 1; i < list.length; i++) {
        const d = Math.abs(list[i] - h);
        if (d < bestD) {
            best = list[i];
            bestD = d;
        }
    }
    return best;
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

// --- round-10 block model: per-cell closed blocks --------------------------
// Pure additions for the merged block generator. rideHeight above now rides
// the same surfaces (topAt); cellTilt / surfaceNearest are legacy exports.

export const CORRIDOR_H = 4;

// Per-metre gradient above which an elevated surface cell counts as a ramp.
const RAMP_EPS = 0.01;

// Dominant neighbour-gradient axis of a ramp cell: 'ns', 'ew' or null.
// Ramps use cellTilt's neighbour rule (same tile, under LEVEL_JOIN); a
// two-gradient cell reports its dominant axis, ties go 'ns' - the data is
// normalised separately.
export function rampAxis(track, col, row) {
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return null;
    }
    const id = track.tiles[cellIndex(track, col, row)];
    if (!TILE_DEFS[id].surface) return null;
    const e = cellElev(track, col, row);
    if (e <= 0) return null;
    const ts = track.tileSize;
    const sz = (nbElev(track, id, col, row + 1, e)
        - nbElev(track, id, col, row - 1, e)) / (2 * ts);
    const sx = (nbElev(track, id, col + 1, row, e)
        - nbElev(track, id, col - 1, row, e)) / (2 * ts);
    if (Math.abs(sz) < RAMP_EPS && Math.abs(sx) < RAMP_EPS) return null;
    return Math.abs(sz) >= Math.abs(sx) ? 'ns' : 'ew';
}

// 'wedge' | 'tunnel' | 'box' | null: wedge when the cell ramps, tunnel when
// elevated with a level beneath, box for other elevated cells, null on the
// plain ground plane.
export function blockKind(track, col, row) {
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return null;
    }
    if (rampAxis(track, col, row)) return 'wedge';
    const e = cellElev(track, col, row);
    if (e <= 0) return null;
    return underLevels(track, col, row).length > 0 ? 'tunnel' : 'box';
}

// A ramp's foot edge meets the neighbour's height only when a same-tile
// road neighbour (within LEVEL_JOIN) continues the surface there; against
// any other neighbour it drops to the ground, so the foot never stalls as
// a flat plateau above a lower surface.
function footElev(track, id, col, row, e) {
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return 0;
    }
    if (track.tiles[cellIndex(track, col, row)] !== id) return 0;
    const ne = cellElev(track, col, row);
    return Math.abs(ne - e) >= LEVEL_JOIN ? 0 : ne;
}

// Corner heights [nw, ne, se, sw] in metres (north = -Z); null = plain
// ground. Ramp: the entry edge (facing the lower neighbour) drops to that
// neighbour's height only when a same-tile road neighbour continues the
// surface, otherwise to the ground; the exit and cross edges keep the
// cell's own elev. Under levels never carve corners - the generator cuts
// the tunnel corridor itself.
export function cornerHeights(track, col, row) {
    if (col < 0 || row < 0 || col >= track.cols || row >= track.rows) {
        return null;
    }
    const e = cellElev(track, col, row);
    if (e <= 0) return null;
    const axis = rampAxis(track, col, row);
    if (!axis) return [e, e, e, e];
    const id = track.tiles[cellIndex(track, col, row)];
    if (axis === 'ns') {
        const hN = nbElev(track, id, col, row - 1, e);
        const hS = nbElev(track, id, col, row + 1, e);
        if (hS < hN) {
            const f = footElev(track, id, col, row + 1, e);
            return [e, e, f, f];
        }
        const f = footElev(track, id, col, row - 1, e);
        return [f, f, e, e];
    }
    const hW = nbElev(track, id, col - 1, row, e);
    const hE = nbElev(track, id, col + 1, row, e);
    if (hE < hW) {
        const f = footElev(track, id, col + 1, row, e);
        return [e, f, f, e];
    }
    const f = footElev(track, id, col - 1, row, e);
    return [f, e, e, f];
}

// Height of the RENDERED top surface at a world point: the cell's flat
// level on box/tunnel cells, the sloped wedge quad on ramp cells. Scenery
// stands on this and rideHeight rides it, so props and cars agree.
export function topAt(track, wx, wz) {
    const ts = track.tileSize;
    const col = Math.floor(wx / ts);
    const row = Math.floor(wz / ts);
    const corners = cornerHeights(track, col, row);
    if (!corners) return 0;
    const fx = wx / ts - col;
    const fz = wz / ts - row;
    const n = corners[0] + (corners[1] - corners[0]) * fx;
    const s = corners[3] + (corners[2] - corners[3]) * fx;
    return n + (s - n) * fz;
}
