// Pure per-cell block geometry for the elevated track (docs/block-tiles.md).
// No three import: plain vertex/index/uv arrays grouped by material key, so
// build.js wraps them into BufferGeometry and node tests run the generator
// without the render layer.
//
// Material groups returned by buildTrackBlocks:
//   { material: 'side', positions, normals, uvs, indices }
//       every vertical/underside face of every block, merged into one group.
//   { material: 'top', col, row, positions, normals, uvs, indices }
//       ONE group per block cell (not one global 'top' group), carrying the
//       cell's col/row so the integrator can assign the masked-surface
//       texture per tile id without guessing vertex ranges.
// The side group comes first; top groups follow in row-major order. Empty
// groups are omitted; no blocks -> [].
//
// Everything geometric is injected via h so unit tests can feed fixtures:
//   h.cornerHeights(track, col, row) -> [nw, ne, se, sw] | null
//   h.rampAxis(track, col, row)      -> 'ns' | 'ew' | null
//   h.blockKind(track, col, row)     -> 'box' | 'wedge' | 'tunnel' | null
//   h.CORRIDOR_H                     -> number, metres (tunnel ceiling)
//   h.corridorAxis? (track, col, row) -> 'ns' | 'ew'   (optional)
// cornerHeights values are used VERBATIM (never re-derived or offset) so
// adjacent blocks share bit-identical corner coordinates. A cell whose
// cornerHeights is null stays plain ground and gets no block.

const UP = [0, 1, 0];
const DOWN = [0, -1, 0];

// Corner order NW, NE, SE, SW; world x = col*ts, z = row*ts (north = -Z),
// so a cell spans [col*ts, (col+1)*ts] x [row*ts, (row+1)*ts].

// Accumulates one mesh's arrays; quads are two CCW triangles (seen from
// front), normals supplied per face so they stay axis-aligned constants.
class Mesh {
    constructor() {
        this.positions = [];
        this.normals = [];
        this.uvs = [];
        this.indices = [];
    }

    quad(p0, p1, p2, p3, normal, uv0, uv1, uv2, uv3) {
        const base = this.positions.length / 3;
        const pts = [p0, p1, p2, p3];
        const uvs = [uv0, uv1, uv2, uv3];
        for (let i = 0; i < 4; i++) {
            this.positions.push(pts[i][0], pts[i][1], pts[i][2]);
            this.normals.push(normal[0], normal[1], normal[2]);
            this.uvs.push(uvs[i][0], uvs[i][1]);
        }
        this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    get empty() {
        return this.indices.length === 0;
    }
}

// Top face at the cell's own corner heights, +Y, cell mapped to uv 0..1.
function topQuad(m, x0, x1, z0, z1, hs) {
    // Winding NW, SW, SE, NE faces +Y.
    m.quad([x0, hs[0], z0], [x0, hs[3], z1], [x1, hs[2], z1], [x1, hs[1], z0],
        UP, [0, 0], [0, 1], [1, 1], [1, 0]);
}

// Box: four sides y 0 -> corner heights. u runs 0..1 along the face,
// v 0 at y=0 to 1 at the top edge.
function boxSides(m, x0, x1, z0, z1, hs) {
    const [hNw, hNe, hSe, hSw] = hs;
    // North (z0, outward -Z).
    m.quad([x0, hNw, z0], [x1, hNe, z0], [x1, 0, z0], [x0, 0, z0],
        [0, 0, -1], [0, 1], [1, 1], [1, 0], [0, 0]);
    // East (x1, outward +X).
    m.quad([x1, hNe, z0], [x1, hSe, z1], [x1, 0, z1], [x1, 0, z0],
        [1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
    // South (z1, outward +Z).
    m.quad([x1, hSe, z1], [x0, hSw, z1], [x0, 0, z1], [x1, 0, z1],
        [0, 0, 1], [0, 1], [1, 1], [1, 0], [0, 0]);
    // West (x0, outward -X).
    m.quad([x0, hNw, z0], [x0, 0, z0], [x0, 0, z1], [x0, hSw, z1],
        [-1, 0, 0], [0, 1], [0, 0], [1, 0], [1, 1]);
}

// A wedge omits the two faces ALONG its ramp axis. That is sound only while
// cornerHeights drops the foot to the neighbour's height and the head meets
// another block at a shared top edge; against bare ground the head is a
// hole. Each cap closes one omitted face from the neighbour's edge up to
// this cell's, and stays silent when the seam is already closed, so a track
// whose wedges all butt into blocks gains no geometry at all.
const CAP_EPS = 0.01;

// nb is the neighbour's own cornerHeights on the shared edge, or null for
// ground. Bottoms clamp to the cell's own height so a cap can never invert.
function capN(m, x0, x1, z, hA, hB, nb) {
    const bA = nb ? Math.min(nb[3], hA) : 0;
    const bB = nb ? Math.min(nb[2], hB) : 0;
    if (hA - bA <= CAP_EPS && hB - bB <= CAP_EPS) return;
    m.quad([x0, hA, z], [x1, hB, z], [x1, bB, z], [x0, bA, z],
        [0, 0, -1], [0, 1], [1, 1], [1, 0], [0, 0]);
}

function capS(m, x0, x1, z, hA, hB, nb) {
    const bA = nb ? Math.min(nb[1], hA) : 0;
    const bB = nb ? Math.min(nb[0], hB) : 0;
    if (hA - bA <= CAP_EPS && hB - bB <= CAP_EPS) return;
    m.quad([x1, hA, z], [x0, hB, z], [x0, bB, z], [x1, bA, z],
        [0, 0, 1], [0, 1], [1, 1], [1, 0], [0, 0]);
}

function capE(m, x, z0, z1, hA, hB, nb) {
    const bA = nb ? Math.min(nb[0], hA) : 0;
    const bB = nb ? Math.min(nb[3], hB) : 0;
    if (hA - bA <= CAP_EPS && hB - bB <= CAP_EPS) return;
    m.quad([x, hA, z0], [x, hB, z1], [x, bB, z1], [x, bA, z0],
        [1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
}

function capW(m, x, z0, z1, hA, hB, nb) {
    const bA = nb ? Math.min(nb[1], hA) : 0;
    const bB = nb ? Math.min(nb[2], hB) : 0;
    if (hA - bA <= CAP_EPS && hB - bB <= CAP_EPS) return;
    m.quad([x, hA, z0], [x, bA, z0], [x, bB, z1], [x, hB, z1],
        [-1, 0, 0], [0, 1], [0, 0], [1, 0], [1, 1]);
}

// Wedge: top quad carries the ramp heights verbatim (no rigid-plane
// rotation); the two faces PERPENDICULAR to the ramp axis taper from the
// top edges down to y=0; a bottom face keeps the block watertight from
// below. The two faces along the axis are capped only where the neighbour
// does not already close the seam (see capN..capW).
function wedgeSides(m, x0, x1, z0, z1, hs, axis, nb) {
    const [hNw, hNe, hSe, hSw] = hs;
    if (axis === 'ns') {
        // East + west trapezoids.
        m.quad([x1, hNe, z0], [x1, hSe, z1], [x1, 0, z1], [x1, 0, z0],
            [1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
        m.quad([x0, hNw, z0], [x0, 0, z0], [x0, 0, z1], [x0, hSw, z1],
            [-1, 0, 0], [0, 1], [0, 0], [1, 0], [1, 1]);
        capN(m, x0, x1, z0, hNw, hNe, nb && nb.n);
        capS(m, x0, x1, z1, hSe, hSw, nb && nb.s);
    } else {
        // North + south trapezoids.
        m.quad([x0, hNw, z0], [x1, hNe, z0], [x1, 0, z0], [x0, 0, z0],
            [0, 0, -1], [0, 1], [1, 1], [1, 0], [0, 0]);
        m.quad([x1, hSe, z1], [x0, hSw, z1], [x0, 0, z1], [x1, 0, z1],
            [0, 0, 1], [0, 1], [1, 1], [1, 0], [0, 0]);
        capE(m, x1, z0, z1, hNe, hSe, nb && nb.e);
        capW(m, x0, z0, z1, hNw, hSw, nb && nb.w);
    }
    // Bottom at y=0, facing down (winding NW, NE, SE faces -Y).
    m.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], DOWN,
        [0, 0], [1, 0], [1, 1], [0, 1]);
}

// Tunnel: deck top at the cell elev, corridor cut along the road axis at
// FULL cell width (the tunnel cell is one road cell of the lower road),
// ceiling at CORRIDOR_H, floor left open (the kept ground quad is the
// corridor floor). Faces:
//   - ceiling quad at CORRIDOR_H facing down;
//   - two corridor wall quads y 0 -> CORRIDOR_H on the faces perpendicular
//     to the corridor axis, normals facing INTO the corridor;
//   - outer sides y 0 -> elev on those same faces, normals outward (the
//     0 -> CORRIDOR_H band is back-to-back with the wall; backface culling
//     shows exactly one of the two from any viewpoint);
//   - the two faces where the corridor exits (along the road axis) carry
//     no wall or outer side - the mouths stay open - except a lintel band
//     closing the slab from CORRIDOR_H up to the corner heights, so the
//     deck edge reads as solid at the opening;
//   - nb = neighbour block kinds { n, s, e, w }: 'tunnel' | 'box' | null.
//     A wall/outer-side pair is SKIPPED when the neighbour across that
//     flank is another tunnel cell - the corridor continues through it and
//     a face there would stand in the middle of the passage. A lintel is
//     skipped when the neighbour across the mouth is a tunnel (interior of
//     the complex) or a box (its own side already closes that plane).
function tunnelSides(m, x0, x1, z0, z1, hs, axis, ch, nb) {
    const [hNw, hNe, hSe, hSw] = hs;
    // Ceiling (deck underside), facing down.
    m.quad([x0, ch, z0], [x1, ch, z0], [x1, ch, z1], [x0, ch, z1], DOWN,
        [0, 0], [1, 0], [1, 1], [0, 1]);
    if (axis === 'ew') {
        // Corridor runs east-west; walls on the north/south faces.
        if (nb.n !== 'tunnel') {
            // North wall, normal +Z (into the corridor).
            m.quad([x0, 0, z0], [x1, 0, z0], [x1, ch, z0], [x0, ch, z0],
                [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, 1]);
            // Outer side on the same face, y 0 -> elev, outward.
            m.quad([x0, hNw, z0], [x1, hNe, z0], [x1, 0, z0], [x0, 0, z0],
                [0, 0, -1], [0, 1], [1, 1], [1, 0], [0, 0]);
        }
        if (nb.s !== 'tunnel') {
            // South wall, normal -Z (into the corridor).
            m.quad([x1, 0, z1], [x0, 0, z1], [x0, ch, z1], [x1, ch, z1],
                [0, 0, -1], [1, 0], [0, 0], [0, 1], [1, 1]);
            // Outer side on the same face, y 0 -> elev, outward.
            m.quad([x1, hSe, z1], [x0, hSw, z1], [x0, 0, z1], [x1, 0, z1],
                [0, 0, 1], [0, 1], [1, 1], [1, 0], [0, 0]);
        }
        // East + west faces: the corridor mouths, open below CORRIDOR_H.
        // The lintel closes the slab band above each open mouth.
        if (nb.e !== 'tunnel' && nb.e !== 'box' && Math.max(hNe, hSe) > ch) {
            m.quad([x1, hNe, z0], [x1, hSe, z1], [x1, ch, z1], [x1, ch, z0],
                [1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
        }
        if (nb.w !== 'tunnel' && nb.w !== 'box' && Math.max(hNw, hSw) > ch) {
            m.quad([x0, hNw, z0], [x0, ch, z0], [x0, ch, z1], [x0, hSw, z1],
                [-1, 0, 0], [0, 1], [0, 0], [1, 0], [1, 1]);
        }
    } else {
        // Corridor runs north-south; walls on the east/west faces.
        if (nb.e !== 'tunnel') {
            // East wall, normal -X (into the corridor).
            m.quad([x1, 0, z0], [x1, 0, z1], [x1, ch, z1], [x1, ch, z0],
                [-1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
            // Outer side on the same face, y 0 -> elev, outward.
            m.quad([x1, hNe, z0], [x1, hSe, z1], [x1, 0, z1], [x1, 0, z0],
                [1, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
        }
        if (nb.w !== 'tunnel') {
            // West wall, normal +X (into the corridor).
            m.quad([x0, 0, z1], [x0, 0, z0], [x0, ch, z0], [x0, ch, z1],
                [1, 0, 0], [1, 0], [0, 0], [0, 1], [1, 1]);
            // Outer side on the same face, y 0 -> elev, outward.
            m.quad([x0, hNw, z0], [x0, 0, z0], [x0, 0, z1], [x0, hSw, z1],
                [-1, 0, 0], [0, 1], [0, 0], [1, 0], [1, 1]);
        }
        // North + south faces: the corridor mouths, open below CORRIDOR_H.
        if (nb.n !== 'tunnel' && nb.n !== 'box' && Math.max(hNw, hNe) > ch) {
            m.quad([x0, hNw, z0], [x1, hNe, z0], [x1, ch, z0], [x0, ch, z0],
                [0, 0, -1], [0, 1], [1, 1], [1, 0], [0, 0]);
        }
        if (nb.s !== 'tunnel' && nb.s !== 'box' && Math.max(hSe, hSw) > ch) {
            m.quad([x1, hSe, z1], [x0, hSw, z1], [x0, ch, z1], [x1, ch, z1],
                [0, 0, 1], [0, 1], [1, 1], [1, 0], [0, 0]);
        }
    }
}

// Fallback corridor axis when the integrator injects none: the road
// passing beneath runs along the LONGER side of its under-region, so the
// corridor follows the longer axis of the connected same-level under-region
// containing this cell. Ties and missing under data default to 'ew'.
function deriveCorridorAxis(track, col, row) {
    const index = track.underIndex;
    if (!index || typeof index.get !== 'function') return 'ew';
    const levels = index.get(row * track.cols + col);
    if (!levels || !levels.length) return 'ew';
    const target = Math.min.apply(null, levels);
    const near = (c, r) => {
        if (c < 0 || r < 0 || c >= track.cols || r >= track.rows) return false;
        const ls = index.get(r * track.cols + c);
        if (!ls) return false;
        return ls.some((uh) => Math.abs(uh - target) < 0.01);
    };
    const seen = new Set([row * track.cols + col]);
    const stack = [[col, row]];
    let c0 = col;
    let c1 = col;
    let r0 = row;
    let r1 = row;
    while (stack.length) {
        const [c, r] = stack.pop();
        const nbs = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]];
        for (const [nc, nr] of nbs) {
            if (!near(nc, nr)) continue;
            const key = nr * track.cols + nc;
            if (seen.has(key)) continue;
            seen.add(key);
            stack.push([nc, nr]);
            if (nc < c0) c0 = nc;
            if (nc > c1) c1 = nc;
            if (nr < r0) r0 = nr;
            if (nr > r1) r1 = nr;
        }
    }
    return (c1 - c0) >= (r1 - r0) ? 'ew' : 'ns';
}

function inject(h, name, type) {
    const v = h ? h[name] : undefined;
    if (typeof v !== type) {
        throw new TypeError(`buildTrackBlocks: h.${name} must be a ${type}`);
    }
    return v;
}

// One material group per input mesh; top groups keep col/row for texture
// assignment. Callers must not mutate the returned arrays in place if they
// share them with three BufferGeometry attributes.
export function buildTrackBlocks(track, h) {
    const cornerHeights = inject(h, 'cornerHeights', 'function');
    const rampAxis = inject(h, 'rampAxis', 'function');
    const blockKind = inject(h, 'blockKind', 'function');
    const corridorAxis = h.corridorAxis === undefined
        ? null : inject(h, 'corridorAxis', 'function');
    const ch = inject(h, 'CORRIDOR_H', 'number');
    if (!(ch > 0) || !Number.isFinite(ch)) {
        throw new TypeError('buildTrackBlocks: h.CORRIDOR_H must be > 0');
    }
    const ts = track.tileSize;
    const side = new Mesh();
    const tops = [];
    for (let row = 0; row < track.rows; row++) {
        for (let col = 0; col < track.cols; col++) {
            const kind = blockKind(track, col, row);
            if (!kind) continue;
            const hs = cornerHeights(track, col, row);
            if (!hs) continue; // plain ground cell
            const x0 = col * ts;
            const x1 = (col + 1) * ts;
            const z0 = row * ts;
            const z1 = (row + 1) * ts;
            const top = new Mesh();
            topQuad(top, x0, x1, z0, z1, hs);
            tops.push({ col, row, mesh: top });
            if (kind === 'wedge') {
                // A wedge without an axis is a data error; fall back to ns
                // so the face count stays deterministic.
                // Neighbour heights close the two faces the wedge omits;
                // null means bare ground, which a cap must span.
                const nbHs = (c, r) => (c < 0 || r < 0
                    || c >= track.cols || r >= track.rows)
                    ? null : cornerHeights(track, c, r);
                wedgeSides(side, x0, x1, z0, z1, hs,
                    rampAxis(track, col, row) || 'ns', {
                        n: nbHs(col, row - 1),
                        s: nbHs(col, row + 1),
                        e: nbHs(col + 1, row),
                        w: nbHs(col - 1, row),
                    });
            } else if (kind === 'tunnel') {
                const axis = corridorAxis
                    ? corridorAxis(track, col, row)
                    : deriveCorridorAxis(track, col, row);
                const nbKind = (c, r) => {
                    if (c < 0 || r < 0 || c >= track.cols
                            || r >= track.rows) {
                        return null;
                    }
                    return blockKind(track, c, r);
                };
                tunnelSides(side, x0, x1, z0, z1, hs, axis, ch, {
                    n: nbKind(col, row - 1),
                    s: nbKind(col, row + 1),
                    e: nbKind(col + 1, row),
                    w: nbKind(col - 1, row),
                });
            } else {
                // 'box' (and any unknown kind) draws as a flat box.
                boxSides(side, x0, x1, z0, z1, hs);
            }
        }
    }
    const groups = [];
    if (!side.empty) {
        groups.push({
            material: 'side',
            positions: side.positions,
            normals: side.normals,
            uvs: side.uvs,
            indices: side.indices,
        });
    }
    for (const t of tops) {
        groups.push({
            material: 'top',
            col: t.col,
            row: t.row,
            positions: t.mesh.positions,
            normals: t.mesh.normals,
            uvs: t.mesh.uvs,
            indices: t.mesh.indices,
        });
    }
    return groups;
}
