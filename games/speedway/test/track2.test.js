import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// track2 (Overpass Eight) carries the elevation layer. race/path/driver
// reach tiles.js -> bare 'three'; register the stub hook BEFORE imports.
register('./three-stub-hook.mjs', import.meta.url);
const { loadTrack, elevAt, solidAt, solidPropAt, gripAt, surfacesAt,
    rideHeight, topAt, blockKind, LEVEL_JOIN } =
    await import('../src/track/tilemap.js');
const { surfaceMaskAt, roadMaskAt, TILE } =
    await import('../src/track/tiles.js');
const { createPath } = await import('../src/track/path.js');
const { createRace } = await import('../src/race/race.js');
const { createVehicle, stepVehicle } =
    await import('../src/car/vehicle.js');
const { createAIDriver } = await import('../src/ai/driver.js');

const readJson = (name) => JSON.parse(readFileSync(
    new URL(`../src/track/${name}`, import.meta.url), 'utf8'));
const json2 = readJson('track2.json');
const json1 = readJson('track1.json');
const track2 = loadTrack(json2);
const track1 = loadTrack(json1); // zero-elev control
const TS = track2.tileSize;

// ------------------------------------------------------------- track data --

test('track2 loads as Overpass Eight with an elev layer', () => {
    assert.equal(track2.name, 'Overpass Eight');
    assert.equal(track2.cols * track2.rows, 1728);
    assert.equal(json2.elev.length, 1728);
    assert.ok(track2.elev, 'loaded track carries the elev layer');
    assert.equal(track2.checkpoints.length, 30);
    assert.equal(track2.checkpoints.filter((c) => c.h === 6).length, 4);
    assert.equal(track2.checkpoints.filter((c) => c.h === 3).length, 1);
});

test('loadTrack validates the elev layer', () => {
    assert.throws(() => loadTrack({ ...json2, elev: json2.elev.slice(1) }),
        /Invalid track data/);
    assert.throws(() => loadTrack({
        ...json2, elev: json2.elev.map((v, i) => (i === 100 ? 'x' : v)),
    }), /Invalid track data/);
    assert.equal(track1.elev, null, 'track1 (no elev key) loads as null');
    assert.equal(loadTrack({ ...json2, elev: undefined }).elev, null);
});

test('checkpoint h defaults to 0 and passes through', () => {
    for (const c of track2.checkpoints) {
        assert.ok(Number.isFinite(c.h), `cp (${c.x}, ${c.y}) h`);
    }
    assert.equal(track2.checkpoints.filter((c) => c.h === 0).length, 25);
});

// ------------------------------------------------------------------ elevAt --

test('elevAt reads 0 without an elev layer (track1 control)', () => {
    assert.equal(elevAt(track1, 100, 100), 0);
    assert.equal(elevAt(track1, 0, 0), 0);
    assert.equal(elevAt(track1, 9999, 9999), 0);
});

test('elevAt returns the cell value at cell centres', () => {
    // Plateau cell (23, 25) is deck at 6 m; (23, 30) is the 3 m ramp step;
    // open ground reads 0.
    assert.equal(elevAt(track2, 23.5 * TS, 25.5 * TS), 6);
    assert.equal(elevAt(track2, 24.5 * TS, 30.5 * TS), 3);
    assert.equal(elevAt(track2, 10.5 * TS, 10.5 * TS), 0);
});

test('elevAt interpolates bilinearly between cell centres', () => {
    // Midpoint of plateau (23, 25) at 6 and grass (22, 25) at 0 -> 3.
    assert.equal(elevAt(track2, 23 * TS, 25.5 * TS), 3);
    // Midpoint of (24, 29) at 6 and (24, 30) at 3 -> 4.5.
    assert.equal(elevAt(track2, 24.5 * TS, 30 * TS), 4.5);
});

test('elevAt clamps at the map edge', () => {
    const tiny = loadTrack({
        name: 'tiny', tileSize: TS, cols: 4, rows: 4,
        tiles: new Array(16).fill(0),
        elev: [6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        props: [],
        start: { x: 1, y: 1, heading: 0 },
        checkpoints: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }],
        laps: 1,
    });
    assert.equal(elevAt(tiny, -50, -50), 6, 'clamps to the corner cell');
    assert.equal(elevAt(tiny, 1e5, 1e5), 0, 'clamps to the far corner');
});

// ------------------------------------------------------ surface mask seams --

const PLUS = [0, 1, 0, 1, 1, 1, 0, 1, 0]; // 3x3 road plus

test('surfaceMaskAt: same-id neighbour at a different elev is not same', () => {
    // Without elev every plus arm counts: full mask.
    assert.equal(surfaceMaskAt(PLUS, 3, 3, 1, 1, TILE.ROAD), 15);
    assert.equal(roadMaskAt(PLUS, 3, 3, 1, 1), 15);
    // North arm lifted to 6: the seam against the ground cell must fade.
    const elev = [0, 6, 0, 0, 0, 0, 0, 0, 0];
    assert.equal(surfaceMaskAt(PLUS, 3, 3, 1, 1, TILE.ROAD, elev), 14);
    assert.equal(roadMaskAt(PLUS, 3, 3, 1, 1, elev), 14);
});

test('surfaceMaskAt: deck cells keep bits only among same-elev neighbours', () => {
    // North arm AND centre at 6: the centre sees one same-elev neighbour.
    const elev = [0, 6, 0, 0, 6, 0, 0, 0, 0];
    assert.equal(surfaceMaskAt(PLUS, 3, 3, 1, 1, TILE.ROAD, elev), 1);
    // The lifted arm sees only its same-elev south neighbour.
    assert.equal(surfaceMaskAt(PLUS, 3, 3, 1, 0, TILE.ROAD, elev), 4);
});

// ------------------------------------------------------ props placement ---

// Collision radii (tilemap.js PROP_RADIUS), duplicated here on purpose so
// the test fails loudly if src changes the map.
const RADIUS = {
    6: 1.4, 7: 1.6, 9: 1.1, 10: 4.4, 11: 4.4, 12: 4.4, 13: 1.2, 14: 0.9,
    15: 0.5,
};

function cellElev(p) {
    const c = Math.floor(p.x);
    const r = Math.floor(p.y);
    if (c < 0 || r < 0 || c >= track2.cols || r >= track2.rows) return 0;
    return json2.elev[r * track2.cols + c];
}

// Metres from a point (tile coords) to the nearest elevated road cell.
function distToElevRoad(x, y) {
    let best = Infinity;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    for (let r = fy - 3; r <= fy + 3; r++) {
        for (let c = fx - 3; c <= fx + 3; c++) {
            if (c < 0 || r < 0 || c >= track2.cols || r >= track2.rows) {
                continue;
            }
            const i = r * track2.cols + c;
            if (json2.tiles[i] !== TILE.ROAD || json2.elev[i] < 3) continue;
            const dx = Math.max(c - x, 0, x - (c + 1));
            const dy = Math.max(r - y, 0, y - (r + 1));
            best = Math.min(best, Math.hypot(dx, dy) * TS);
        }
    }
    return best;
}

// Tile units from a point to the nearest road cell (any level).
function distToRoad(x, y) {
    let best = Infinity;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    for (let r = fy - 3; r <= fy + 3; r++) {
        for (let c = fx - 3; c <= fx + 3; c++) {
            if (c < 0 || r < 0 || c >= track2.cols || r >= track2.rows) {
                continue;
            }
            if (json2.tiles[r * track2.cols + c] !== TILE.ROAD) continue;
            const dx = Math.max(c - x, 0, x - (c + 1));
            const dy = Math.max(r - y, 0, y - (r + 1));
            best = Math.min(best, Math.hypot(dx, dy));
        }
    }
    return best;
}

test('no props stand under the deck (only flags on the deck, gate)', () => {
    for (const p of track2.props) {
        const e = cellElev(p);
        if (e <= 0) continue;
        assert.ok(p.tile === 16 || p.tile === 8,
            `prop ${p.tile} (${p.x}, ${p.y}) stands on elevated cell `
            + `(elev ${e})`);
        if (p.tile === 16) {
            assert.ok(e >= 3, `deck flag at (${p.x}, ${p.y}) on elev ${e}`);
        }
    }
});

test('props keep cross-level clearance from elevated road', () => {
    for (const p of track2.props) {
        const radius = RADIUS[p.tile];
        if (radius === undefined) continue; // flags/gate span or ride
        const d = distToElevRoad(p.x, p.y);
        assert.ok(d >= radius + 2 - 1e-9,
            `prop ${p.tile} (${p.x}, ${p.y}) sits ${d.toFixed(2)} m from `
            + `elevated road, needs >= ${(radius + 2).toFixed(2)}`);
    }
});

test('track2 flags: two per checkpoint, deck flags stand on the deck', () => {
    const flags = track2.props.filter((p) => p.tile === 16);
    assert.equal(flags.length, 2 * track2.checkpoints.length);
    let onDeck = 0;
    for (const f of flags) {
        if (cellElev(f) > 0) {
            assert.ok(cellElev(f) >= 3,
                `flag (${f.x}, ${f.y}) on low elev ${cellElev(f)}`);
            onDeck++;
        }
    }
    assert.equal(onDeck, 10,
        'the 5 elevated checkpoints get 2 deck flags each');
});

test('track2 flag gates hug their checkpoint and stand on their surface', () => {
    const flags = track2.props.filter((p) => p.tile === 16);
    for (let k = 0; k < track2.checkpoints.length; k++) {
        const cp = track2.checkpoints[k];
        const a = flags[k * 2];
        const b = flags[k * 2 + 1];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const off = Math.hypot(mid.x - cp.x, mid.y - cp.y);
        assert.ok(off <= 0.6, `cp${k} gate midpoint ${off.toFixed(2)}t from `
            + `(${cp.x}, ${cp.y})`);
        for (const f of [a, b]) {
            const cellE = cellElev(f);
            // props.js stands a pole on its own cell's flat level, so a pole
            // can only float or sink if its cell is not the surface its
            // checkpoint sits on - the "flag sunk into the bridge" defect.
            assert.equal(cellE, cellElev(cp),
                `flag (${f.x}, ${f.y}) stands on elev ${cellE}, its `
                + `checkpoint on ${cellElev(cp)}`);
            if (cellE > 0) {
                // Elevated gates hug their cell edge: mid-tile would put the
                // pole in the middle of the driving lane.
                const fx = f.x - Math.floor(f.x);
                const edge = Math.min(fx, 1 - fx) * TS;
                assert.ok(edge <= 1.5, `elevated flag (${f.x}, ${f.y}) `
                    + `stands ${edge.toFixed(2)} m from its cell edge`);
                continue;
            }
            const cell = Math.floor(f.y) * track2.cols + Math.floor(f.x);
            assert.notEqual(json2.tiles[cell], TILE.ROAD,
                `ground flag (${f.x}, ${f.y}) stands on the road`);
            const d = distToRoad(f.x, f.y);
            assert.ok(d <= 0.75, `ground flag (${f.x}, ${f.y}) sits `
                + `${d.toFixed(2)}t off the road edge`);
        }
    }
});

test('track2 lap line sits at the goal gate', () => {
    // The lap fires on the LAST checkpoint, so it has to be the gate the
    // player sees - not a corner 47 m short of it.
    const gates = track2.props.filter((p) => p.tile === 8);
    assert.equal(gates.length, 1);
    const last = track2.checkpoints[track2.checkpoints.length - 1];
    const d = Math.hypot(last.x - gates[0].x, last.y - gates[0].y);
    assert.ok(d < 0.01, `last cp (${last.x}, ${last.y}) is ${d.toFixed(3)}t `
        + `from the gate (${gates[0].x}, ${gates[0].y})`);
});

test('every track2 checkpoint is capturable at its own layer', () => {
    for (const c of track2.checkpoints) {
        const e = elevAt(track2, c.x * TS, c.y * TS);
        assert.ok(Math.abs(e - (c.h || 0)) < 3,
            `cp (${c.x}, ${c.y}) h=${c.h || 0} reads elev ${e.toFixed(2)}`);
        if (c.h === 6) assert.ok(e >= 3, 'h=6 cp must sit on the deck');
    }
});

// --------------------------------------------- path h-preferred snap ------

// Synthetic 24x24 two-level track: rock border, ground road band rows 11-12
// cols 4-19, and a deck (cols 11-12, rows 4-19) at elev 6 crossing it.
function buildDeckTrack() {
    const tiles = [];
    const elev = [];
    for (let row = 0; row < 24; row++) {
        for (let col = 0; col < 24; col++) {
            const border = col < 2 || col >= 22 || row < 2 || row >= 22;
            const ground = row >= 11 && row <= 12 && col >= 4 && col <= 19;
            const deck = col >= 11 && col <= 12 && row >= 4 && row <= 19;
            tiles.push(border ? 5 : (ground || deck) ? 1 : 0);
            elev.push(deck ? 6 : 0);
        }
    }
    return loadTrack({
        name: 'two-level', tileSize: TS, cols: 24, rows: 24, tiles, elev,
        props: [],
        start: { x: 6, y: 11.5, heading: 0 },
        checkpoints: [
            { x: 5, y: 11.5 }, { x: 18, y: 11.5 },
            { x: 11.5, y: 6, h: 6 }, { x: 11.5, y: 17, h: 6 },
        ],
        laps: 3,
    });
}

const deckTrack = buildDeckTrack();
const deckPath = createPath(deckTrack);

test('roadSnap with h prefers the deck layer at a deck/ground seam', () => {
    // (104, 92) sits on the deck edge (bilinear elevAt 3, so h=6 does not
    // hold there); ring 1 offers deck cells west and ground road east, and
    // the layer bonus must pick the deck side.
    const r = deckPath.roadSnap(104, 92, 0.85, 6);
    assert.ok(!solidAt(deckTrack, r.x, r.z), 'snapped point is not solid');
    assert.ok(gripAt(deckTrack, r.x, r.z) >= 0.85, 'high-grip surface');
    assert.ok(r.x < 104, `landed deck-side, x=${r.x}`);
    assert.ok(elevAt(deckTrack, r.x, r.z) >= 3,
        `deck-side elevation, elevAt=${elevAt(deckTrack, r.x, r.z)}`);
    assert.ok(Math.hypot(r.x - 104, r.z - 92) > 1, 'actually moved');
});

test('roadSnap without h leaves an already-valid ground point unchanged', () => {
    const r = deckPath.roadSnap(108, 92, 0.85);
    assert.equal(r.x, 108);
    assert.equal(r.z, 92);
});

test('roadSnap with a matching h leaves the deck point unchanged', () => {
    const r = deckPath.roadSnap(100, 92, 0.85, 6);
    assert.equal(r.x, 100);
    assert.equal(r.z, 92);
});

test('roadSnap with h=0 prefers ground at a deck/ground seam', () => {
    const r = deckPath.roadSnap(104, 92, 0.85, 0);
    assert.ok(!solidAt(deckTrack, r.x, r.z), 'snapped point is not solid');
    assert.ok(gripAt(deckTrack, r.x, r.z) >= 0.85, 'high-grip surface');
    assert.ok(r.x > 104, `landed ground-side, x=${r.x}`);
    assert.ok(elevAt(deckTrack, r.x, r.z) < 3,
        `ground-side elevation, elevAt=${elevAt(deckTrack, r.x, r.z)}`);
});

test('roadSnap with h falls back to the nearest free ring when no '
    + 'same-layer point is in reach', () => {
    // Deep on the deck with h=0: the near rings are all deck (layer gate
    // fails everywhere), so the snap lands on the nearest free ring.
    const r = deckPath.roadSnap(100, 60, 0.85, 0);
    assert.ok(!solidAt(deckTrack, r.x, r.z), 'snapped point is not solid');
    assert.ok(gripAt(deckTrack, r.x, r.z) >= 0.85, 'high-grip surface');
    assert.ok(Math.hypot(r.x - 100, r.z - 60) > 1,
        'moved off the unmatched point');
});

// ------------------------------------------------------ race CP h gate -----

// Synthetic 12x12 all-road track with a 2x2 deck patch (cols/rows 5-6,
// elev 6) and checkpoints at ground (2.5, 2.5), deck (5.5, 5.5, h 6) and
// ground (4.5, 5.5) right beside the deck edge.
function buildGateTrack() {
    const elev = new Array(144).fill(0);
    for (const r of [5, 6]) {
        for (const c of [5, 6]) elev[r * 12 + c] = 6;
    }
    return loadTrack({
        name: 'gate', tileSize: TS, cols: 12, rows: 12,
        tiles: new Array(144).fill(1), elev,
        props: [],
        start: { x: 2.5, y: 2.5, heading: 0 },
        checkpoints: [
            { x: 2.5, y: 2.5 }, { x: 5.5, y: 5.5, h: 6 }, { x: 4.5, y: 5.5 },
        ],
        laps: 1,
    });
}

test('race: plan-view overlap with the wrong layer does not capture', () => {
    const track = buildGateTrack();
    const race = createRace(track);
    const car = { v: { x: 20, z: 20 } }; // cp0 (ground)
    race.reset([car]);
    race.update(3.5); // countdown out
    car.v.x = 20; car.v.z = 20;
    let ev = race.update(1 / 120);
    assert.ok(ev.some((e) => e.type === 'cp' && e.cp === 0), 'cp0 captured');
    // 7.5 m from the deck cp in plan view but standing on the ground
    // (elevAt ~0.4): the layer gate must refuse the capture.
    car.v.x = 36.5; car.v.z = 44;
    ev = race.update(1 / 120);
    assert.ok(!ev.some((e) => e.type === 'cp'), 'ground car skips deck cp');
    // On the deck itself: captured.
    car.v.x = 44; car.v.z = 44;
    ev = race.update(1 / 120);
    assert.ok(ev.some((e) => e.type === 'cp' && e.cp === 1), 'deck cp taken');
    // Reverse gate: the ground cp beside the deck is not taken by a car
    // still reading deck-level elevation 5 m away in plan view.
    car.v.x = 41; car.v.z = 44;
    ev = race.update(1 / 120);
    assert.ok(!ev.some((e) => e.type === 'cp'), 'deck car skips ground cp');
    car.v.x = 36; car.v.z = 44;
    ev = race.update(1 / 120);
    assert.ok(ev.some((e) => e.type === 'cp' && e.cp === 2), 'ground cp taken');
    assert.ok(ev.some((e) => e.type === 'lap'), 'lap completes');
});

// ------------------------------------------------------- full AI lap -------

// The substep game.js runs around the physics: sync the ridden level, then
// refuse cells that offer no level within LEVEL_JOIN — a deck side or a
// drop is a wall, not somewhere a body at its level can stand.
function syncH(track, v) {
    v.h = rideHeight(track, v.x, v.z, v.h);
}

function levelOK(track, x, z, h) {
    return Math.abs(rideHeight(track, x, z, h) - h) < LEVEL_JOIN;
}

test('AI completes 3 full laps on track2 through the h-gated race', () => {
    const race = createRace(track2, { laps: 99 });
    const v = createVehicle(track2.start.x * TS, track2.start.y * TS,
        track2.start.heading);
    syncH(track2, v);
    const driver = createAIDriver(track2, { difficulty: 1 });
    race.reset([{ v }]);
    const DT = 1 / 120;
    const steps = Math.round(260 / DT);
    let underDeck = 0;
    for (let i = 0; i < steps; i++) {
        const px = v.x;
        const pz = v.z;
        const ph = v.h;
        const ctrl = driver.ctrlFor(v, DT, []);
        stepVehicle(v, ctrl, DT, 1);
        syncH(track2, v);
        if (solidAt(track2, v.x, v.z) || solidPropAt(track2, v.x, v.z)
                || !levelOK(track2, v.x, v.z, ph)) {
            v.x = px;
            v.z = pz;
        }
        if (v.h === 0 && elevAt(track2, v.x, v.z) >= 5.9) underDeck++;
        race.update(DT);
        assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z),
            `finite position at step ${i}`);
    }
    assert.ok(race.state.lapsDone[0] >= 3,
        `AI completed ${race.state.lapsDone[0]} laps, needs 3`);
    assert.ok(underDeck > 0,
        'the lap crosses beneath the deck at ground level');
});

// ------------------------------------------- two levels at the crossing --

// Synthetic 12x12: a ground road on rows 5-6 crossed by a deck (cols 5-6,
// rows 3-8) at elev 6. The crossing cells carry the ground level as a lower
// surface, the way track2 marks the road beneath its bridge.
function buildCrossingTrack(cps) {
    const tiles = new Array(144).fill(1);
    const elev = new Array(144).fill(0);
    for (const r of [3, 4, 5, 6, 7, 8]) {
        for (const c of [5, 6]) elev[r * 12 + c] = 6;
    }
    const under = [];
    for (const r of [5, 6]) {
        for (const c of [4, 5, 6, 7]) under.push({ c, r, h: 0 });
    }
    return loadTrack({
        name: 'crossing', tileSize: TS, cols: 12, rows: 12, tiles, elev,
        under, props: [],
        start: { x: 2.5, y: 5.5, heading: 0 },
        checkpoints: cps,
        laps: 1,
    });
}

// Walk a car through the given points, one race update per point, and report
// the checkpoint indices it captured.
function capturesAt(track, h, points) {
    const race = createRace(track);
    const car = { v: { x: points[0][0], z: points[0][1], h } };
    race.reset([car]);
    race.update(3.5);
    const got = [];
    for (const [x, z] of points) {
        car.v.x = x;
        car.v.z = z;
        for (const e of race.update(1 / 120)) {
            if (e.type === 'cp') got.push(e.cp);
        }
    }
    return got;
}

test('track2 marks the ground road under the deck crossing', () => {
    assert.equal(track2.under.length, 8);
    for (const u of track2.under) {
        assert.equal(u.h, 0, 'the ground level');
        assert.ok(u.r === 26 || u.r === 27, `crossing row, got ${u.r}`);
        assert.ok(u.c >= 22 && u.c <= 25, `deck cols plus one, got ${u.c}`);
    }
    for (const c of [23, 24]) {
        for (const r of [26, 27]) {
            const wx = (c + 0.5) * TS;
            const wz = (r + 0.5) * TS;
            assert.equal(elevAt(track2, wx, wz), 6, 'deck overhead');
            assert.deepEqual(surfacesAt(track2, wx, wz), [6, 0], 'two levels');
        }
    }
});

test('rideHeight keeps a ground car beside the deck at ground level', () => {
    // Cell (22, 20) is one column west of the deck with no under mark:
    // the bilinear topmost already climbs towards the deck, but the cell
    // is flat ground — the render draws it flat, so the car rides it flat.
    const wx = 22.9 * TS;
    const wz = 20.5 * TS;
    assert.ok(elevAt(track2, wx, wz) > 0.5,
        'the topmost bleeds beside the deck');
    assert.equal(rideHeight(track2, wx, wz, 0), 0, 'no invisible-slope lift');
    // The flat deck plateau is a wall for a car one level below: it offers
    // no level within LEVEL_JOIN, which is what the collide gate refuses.
    assert.equal(rideHeight(track2, 23.5 * TS, 25.5 * TS, 0), 6,
        'the deck side offers no level near 0');
});

test('rideHeight rides the rendered top on every track2 cell', () => {
    let wedges = 0;
    let sunk = 0;
    for (let row = 0; row < track2.rows; row++) {
        for (let col = 0; col < track2.cols; col++) {
            const wx = (col + 0.5) * TS;
            const wz = (row + 0.5) * TS;
            const top = topAt(track2, wx, wz);
            assert.equal(rideHeight(track2, wx, wz, top), top,
                `cell ${col},${row} rides what the mesh draws`);
            if (blockKind(track2, col, row) !== 'wedge') continue;
            wedges++;
            // The old flat model rode the cell level here, above the wedge.
            if (top < cellElev({ x: col, y: row }) - 0.01) sunk++;
        }
    }
    assert.ok(wedges >= 10, `the track carries ramps, saw ${wedges}`);
    assert.equal(sunk, wedges,
        'every ramp cell rides the wedge, none floats at the cell level');
});

test('a car driven west along the ground road stays under the deck', () => {
    const v = createVehicle(26 * TS, 27.5 * TS, Math.PI);
    syncH(track2, v);
    const samples = [];
    const DT = 1 / 120;
    for (let i = 0; i < 480; i++) {
        stepVehicle(v,
            { steer: 0, throttle: 1, brake: 0, handbrake: false }, DT, 1);
        syncH(track2, v);
        if (v.x >= 176 && v.x < 208) {
            samples.push({ h: v.h, top: elevAt(track2, v.x, v.z) });
        }
    }
    assert.ok(samples.length > 20,
        `sampled the crossing, got ${samples.length}`);
    assert.equal(Math.max(...samples.map((s) => s.top)), 6, 'deck overhead');
    assert.ok(samples.every((s) => s.h === 0), 'rode the ground, not the deck');
    assert.ok(v.x < 176, `drove out the far side, x=${v.x}`);
});

test('race: the layer gate reads the car level, not the topmost surface', () => {
    const track = buildCrossingTrack([
        { x: 2.5, y: 5.5 }, { x: 5.5, y: 5.5 }, { x: 9.5, y: 5.5 },
    ]);
    const pts = [[2.5 * TS, 5.5 * TS], [5.5 * TS, 5.5 * TS],
        [9.5 * TS, 5.5 * TS]];
    assert.equal(elevAt(track, pts[1][0], pts[1][1]), 6, 'deck over cp1');
    assert.deepEqual(capturesAt(track, 0, pts), [0, 1, 2],
        'a ground car takes the cp beneath the deck');
    assert.deepEqual(capturesAt(track, 6, pts), [],
        'a deck-level car takes no ground cp');
});

test('path: roadSnap with h=0 keeps a car under the deck', () => {
    const track = buildCrossingTrack([
        { x: 2.5, y: 5.5 }, { x: 5.5, y: 5.5 }, { x: 9.5, y: 5.5 },
    ]);
    const path = createPath(track);
    const x = 5.5 * TS;
    const z = 5.5 * TS;
    assert.equal(elevAt(track, x, z), 6, 'deck overhead');
    const r = path.roadSnap(x, z, 0.85, 0);
    assert.equal(r.x, x, 'the ground level is offered here: stay put');
    assert.equal(r.z, z);
});
