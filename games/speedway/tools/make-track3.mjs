// Emits src/track/track3.json from a readable spec, so the hill height is a
// number to turn rather than 1728 hand-typed tiles. Run from the repo root:
//
//   node games/speedway/tools/make-track3.mjs
//
// The centreline is a closed polyline through tile-coordinate waypoints; the
// road is every cell whose centre lies within half a width of it. Elevation
// is a function of arc length along that centreline, given as [metres,
// height] stations joined by straight runs - a flat top is two stations at
// the same height, which is what keeps a summit from becoming an isolated
// peak (loadTrack rejects those; see test/summit.test.js).
import { writeFileSync } from 'node:fs';
import { register } from 'node:module';

const GAME = new URL('..', import.meta.url);
register(new URL('test/three-stub-hook.mjs', GAME).href,
    import.meta.url);
const { loadTrack } = await import(new URL('src/track/tilemap.js',
    GAME).href);

const TILE = { GRASS: 0, ROAD: 1, DIRT: 2, SAND: 3 };

const SPEC = {
    name: 'Gravel Ridge',
    cols: 48,
    rows: 36,
    tileSize: 8,
    laps: 3,
    width: 2,                 // road cells across
    // Closed centreline, tile coordinates (col, row).
    path: [
        [8, 30], [20, 30], [31, 30], [39, 27], [43, 21],
        [42, 14], [35, 9], [25, 7], [15, 8], [8, 13],
        [5, 20], [6, 26],
    ],
    // [arc metres, height]. Straight runs between; the last station wraps
    // back to the first, so the loop closes at ground level.
    hills: [
        [0, 0], [150, 0], [205, 3], [232, 3], [290, 0],
        [430, 0], [470, 2], [492, 2], [540, 0], [700, 0],
    ],
    // [arc start, arc end] metres laid with gravel (dirt) instead of road.
    gravel: [[170, 300], [440, 560]],
    // Cells to run past the lap line before the grid. progress() is measured
    // FROM the lap line, so a grid placed before it ranks a parked car ahead
    // of the whole field - the catch-up then punishes the leader.
    startGapCells: 2,
    checkpointEvery: 34,      // metres of arc between checkpoints
};

// --- centreline ---------------------------------------------------------

// Dense samples of the closed polyline, each with its arc length.
function resample(path, tileSize, step) {
    const pts = [];
    const n = path.length;
    for (let i = 0; i < n; i++) {
        const a = path[i];
        const b = path[(i + 1) % n];
        const steps = Math.max(1, Math.ceil(
            Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            pts.push({
                x: (a[0] + (b[0] - a[0]) * t) * tileSize,
                z: (a[1] + (b[1] - a[1]) * t) * tileSize,
                arc: 0,
            });
        }
    }
    let arc = 0;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        p.arc = arc;
        arc += Math.hypot(q.x - p.x, q.z - p.z);
    }
    return { pts, segs: segments(pts), length: arc };
}

function segments(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, arc: a.arc });
    }
    return out;
}

function distToSeg(px, pz, s) {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((px - s.ax) * dx + (pz - s.az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (s.ax + dx * t), pz - (s.az + dz * t));
}

// Nearest point on the centreline to a world position.
function nearestOn(line, px, pz) {
    let best = null;
    for (const s of line.segs) {
        const d = distToSeg(px, pz, s);
        if (!best || d < best.d) best = { d, arc: s.arc };
    }
    return best;
}

// Height at an arc length: straight runs between stations, wrapping closed.
function heightAt(stations, arc, loopLength) {
    const n = stations.length;
    for (let i = 0; i < n; i++) {
        const a = stations[i];
        const b = stations[(i + 1) % n];
        const aArc = a[0];
        const bArc = i + 1 === n ? stations[0][0] + loopLength : b[0];
        if (arc >= aArc && arc < bArc) {
            const t = (arc - aArc) / (bArc - aArc || 1);
            return a[1] + (b[1] - a[1]) * t;
        }
    }
    return stations[0][1];
}

// --- ribbon -------------------------------------------------------------

function ribbonCells(spec, line) {
    const half = (spec.width / 2) * spec.tileSize;
    const cells = [];
    for (let r = 0; r < spec.rows; r++) {
        for (let c = 0; c < spec.cols; c++) {
            const hit = nearestOn(line, (c + 0.5) * spec.tileSize,
                (r + 0.5) * spec.tileSize);
            if (hit.d <= half) cells.push({ c, r, arc: hit.arc });
        }
    }
    return cells;
}

// Point on the centreline at a given arc length.
function pointAtArc(line, arc) {
    let best = line.pts[0];
    for (const p of line.pts) {
        if (Math.abs(p.arc - arc) < Math.abs(best.arc - arc)) best = p;
    }
    return best;
}

// --- build --------------------------------------------------------------

const line = resample(SPEC.path, SPEC.tileSize, 0.5);
const cells = ribbonCells(SPEC, line);
const idx = (c, r) => r * SPEC.cols + c;

const tiles = new Array(SPEC.cols * SPEC.rows).fill(TILE.GRASS);
const elev = new Array(SPEC.cols * SPEC.rows).fill(0);
for (const cell of cells) {
    const gravel = SPEC.gravel.some(([a, b]) => cell.arc >= a && cell.arc < b);
    tiles[idx(cell.c, cell.r)] = gravel ? TILE.DIRT : TILE.ROAD;
    elev[idx(cell.c, cell.r)] = Math.round(
        heightAt(SPEC.hills, cell.arc, line.length) * 4) / 4;
}

// A curve gives the two rows of a ribbon different arc lengths, so a cell can
// come out higher than all four neighbours even on a gentle climb - an
// isolated peak, which loadTrack rejects. Widen it by taking the height from
// the highest same-tile neighbour; on a smooth profile that drop is a few
// centimetres, and a large one is worth a warning because it means the
// profile is fighting the geometry rather than the hill being real.
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function neighbourHeights(tiles, elev, c, r) {
    const out = [];
    for (const [dc, dr] of NEIGHBOURS) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= SPEC.cols || nr >= SPEC.rows) continue;
        const ni = idx(nc, nr);
        if (tiles[ni] !== tiles[idx(c, r)]) continue;
        out.push(elev[ni]);
    }
    return out;
}

function repairPeaks() {
    let fixed = 0;
    for (let pass = 0; pass < 8; pass++) {
        const peaks = [];
        for (let r = 0; r < SPEC.rows; r++) {
            for (let c = 0; c < SPEC.cols; c++) {
                const i = idx(c, r);
                if (elev[i] <= 0) continue;
                const nb = neighbourHeights(tiles, elev, c, r);
                if (nb.length && nb.every((v) => elev[i] > v)) peaks.push(i);
            }
        }
        if (!peaks.length) return fixed;
        for (const i of peaks) {
            const hi = Math.max(...neighbourHeights(tiles, elev,
                i % SPEC.cols, Math.floor(i / SPEC.cols)));
            if (elev[i] - hi > 0.5) {
                console.warn('peak at ' + (i % SPEC.cols) + ','
                    + Math.floor(i / SPEC.cols) + ' dropped '
                    + (elev[i] - hi).toFixed(2) + ' m');
            }
            elev[i] = hi;
            fixed++;
        }
    }
    return fixed;
}

const repaired = repairPeaks();

// Checkpoints every N metres; the last one is the lap line.
const checkpoints = [];
for (let arc = 0; arc < line.length; arc += SPEC.checkpointEvery) {
    const p = pointAtArc(line, arc);
    checkpoints.push({
        x: round1(p.x / SPEC.tileSize),
        y: round1(p.z / SPEC.tileSize),
    });
}

// The grid runs a couple of cells past the lap line, on the road.
const gate = pointAtArc(line, checkpoints.length
    * SPEC.checkpointEvery - SPEC.checkpointEvery);
const gapArc = gate.arc + SPEC.startGapCells * SPEC.tileSize;
const start = pointAtArc(line, gapArc % line.length);
const next = pointAtArc(line, (gapArc + SPEC.tileSize) % line.length);

const json = {
    name: SPEC.name,
    tileSize: SPEC.tileSize,
    cols: SPEC.cols,
    rows: SPEC.rows,
    tiles,
    elev,
    start: {
        x: round1(start.x / SPEC.tileSize),
        y: round1(start.z / SPEC.tileSize),
        heading: round1(Math.atan2(next.z - start.z, next.x - start.x)
            * 100) / 100,
    },
    checkpoints,
    laps: SPEC.laps,
};

function round1(v) {
    return Math.round(v * 10) / 10;
}

// loadTrack is the safety net: it rejects an isolated summit, so a bad
// profile fails here rather than as a 1 m cliff in the game.
loadTrack(json);

const out = new URL('src/track/track3.json', GAME);
writeFileSync(out, JSON.stringify(json, null, 1) + '\n');

// --- report -------------------------------------------------------------
const road = elev.filter((v, i) => tiles[i] !== TILE.GRASS);
console.log(SPEC.name + ': ' + cells.length + ' road cells, lap '
    + line.length.toFixed(0) + ' m, ' + checkpoints.length + ' checkpoints');
console.log('elevation 0..' + Math.max(...road) + ' m, gravel '
    + tiles.filter((t) => t === TILE.DIRT).length + ' cells');
console.log('start (' + json.start.x + ', ' + json.start.y + ') heading '
    + json.start.heading);
console.log('summits widened by the repair pass: ' + repaired);

const CH = { 0: ' ', 1: '#', 2: '.', 3: ':' };
const rowsOut = [];
for (let r = 0; r < SPEC.rows; r++) {
    let row = '';
    for (let c = 0; c < SPEC.cols; c++) {
        const i = idx(c, r);
        const h = elev[i];
        row += tiles[i] === TILE.GRASS && h === 0 ? '  '
            : CH[tiles[i]] + (h > 0 ? String(Math.round(h)) : ' ');
    }
    rowsOut.push(row);
}
console.log('\n' + rowsOut.join('\n'));
console.log('# road  . gravel  digit = elevation in metres');