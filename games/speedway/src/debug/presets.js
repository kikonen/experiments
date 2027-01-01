// Viewpoint presets around the track's overpass, derived from the elev
// grid so they survive track edits. Pure — no three, no DOM.
import { LEVEL_JOIN } from '../track/tilemap.js';

// Bounding box of the elevated deck (cells at least LEVEL_JOIN above the
// ground), in world metres, or null when the track has no deck.
export function deckBounds(track) {
    if (!track.elev) return null;
    const TS = track.tileSize;
    let minC = Infinity;
    let maxC = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;
    let top = 0;
    for (let r = 0; r < track.rows; r++) {
        for (let c = 0; c < track.cols; c++) {
            const e = track.elev[r * track.cols + c];
            if (e < LEVEL_JOIN) continue;
            if (c < minC) minC = c;
            if (c > maxC) maxC = c;
            if (r < minR) minR = r;
            if (r > maxR) maxR = r;
            if (e > top) top = e;
        }
    }
    if (maxC < minC) return null;
    return {
        xMin: minC * TS,
        xMax: (maxC + 1) * TS,
        zMin: minR * TS,
        zMax: (maxR + 1) * TS,
        cx: (minC + maxC + 1) / 2 * TS,
        cz: (minR + maxR + 1) / 2 * TS,
        top,
    };
}

// Bounding box of the cells marked as passing under the deck, or null.
function underBounds(track) {
    if (!track.under || !track.under.length) return null;
    const TS = track.tileSize;
    let minC = Infinity;
    let maxC = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;
    for (const u of track.under) {
        if (u.c < minC) minC = u.c;
        if (u.c > maxC) maxC = u.c;
        if (u.r < minR) minR = u.r;
        if (u.r > maxR) maxR = u.r;
    }
    return {
        xMin: minC * TS,
        xMax: (maxC + 1) * TS,
        zMin: minR * TS,
        zMax: (maxR + 1) * TS,
        cx: (minC + maxC + 1) / 2 * TS,
        cz: (minR + maxR + 1) / 2 * TS,
    };
}

// Named inspection viewpoints for the debug camera: the whole crossing,
// both deck ends, the road beneath it, a top view and both ramp mouths.
// Every look target is deliberately off-axis so flycamLookAt never
// degenerates (a straight-down aim has no yaw).
export function bridgePresets(track) {
    const d = deckBounds(track);
    if (!d) return [];
    const p = (x, y, z) => ({ x, y, z });
    const list = [
        { name: 'crossing', pos: p(d.cx - 80, 26, d.cz),
          look: p(d.cx, d.top - 2, d.cz) },
        { name: 'deck north', pos: p(d.cx, d.top + 3, d.zMin + 5),
          look: p(d.cx, d.top - 0.5, d.zMax - 10) },
        { name: 'deck south', pos: p(d.cx, d.top + 3, d.zMax - 5),
          look: p(d.cx, d.top - 0.5, d.zMin + 10) },
        { name: 'top', pos: p(d.cx, d.top + 58, d.cz + 8),
          look: p(d.cx, d.top, d.cz) },
    ];
    const u = underBounds(track);
    if (u) {
        // stand at the underpass mouth, looking along the slot
        list.push({ name: 'under deck',
            pos: p(u.xMin + 2, 2.2, u.cz), look: p(u.xMax - 2, 2.6, u.cz) });
    }
    list.push(
        { name: 'ramp north', pos: p(d.cx, d.top - 2, d.zMin - 12),
          look: p(d.cx, d.top - 4, d.zMin + 4) },
        { name: 'ramp south', pos: p(d.cx + 6, 11, d.zMax + 20),
          look: p(d.cx - 2, 3.5, d.zMax - 8) },
    );
    return list;
}

// A viewpoint that frames the whole grid, for the tracks with no deck to
// build bridge presets from. Derived from cols/rows/elev rather than a
// named feature, so it exists on every track and survives edits.
export function overviewPreset(track) {
    const TS = track.tileSize;
    const w = track.cols * TS;
    const h = track.rows * TS;
    const cx = w / 2;
    const cz = h / 2;
    let top = 0;
    if (track.elev) {
        for (const e of track.elev) if (e > top) top = e;
    }
    const diag = Math.hypot(w, h);
    return {
        name: 'overview',
        pos: { x: cx - diag * 0.28, y: top + diag * 0.42, z: cz - diag * 0.35 },
        look: { x: cx, y: top * 0.5, z: cz },
    };
}