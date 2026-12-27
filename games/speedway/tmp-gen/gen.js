// Throwaway deterministic generator for track1.json "Sandpit Ring".
const COLS = 48, ROWS = 36, TS = 8;
const GRASS = 0, ROAD = 1, DIRT = 2, SAND = 3, WATER = 4, ROCK = 5;

const g = Array.from({ length: ROWS }, () => Array(COLS).fill(GRASS));
const set = (c, r, id) => { g[r][c] = id; };
const band = (c0, c1, r0, r1, id) => {
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) set(c, r, id);
};

// Rock wall framing the outer edges.
band(0, COLS - 1, 0, 0, ROCK);
band(0, COLS - 1, ROWS - 1, ROWS - 1, ROCK);
band(0, 0, 0, ROWS - 1, ROCK);
band(COLS - 1, COLS - 1, 0, ROWS - 1, ROCK);

// Closed 2-tile-wide ring: bottom straight, right side, dirt top, sand left.
band(6, 38, 29, 30, ROAD);      // bottom straight (start/finish)
band(39, 40, 8, 30, ROAD);      // right side
band(6, 41, 6, 7, DIRT);        // top straight (dirt section)
band(6, 7, 6, 28, SAND);        // left side (sand section)

// Chicane on the bottom straight: one-tile kink up, then down.
band(15, 18, 28, 30, GRASS); band(15, 18, 28, 29, ROAD);
band(22, 25, 29, 31, GRASS); band(22, 25, 30, 31, ROAD);

// Water hazard hugging the outside of the bottom-right (hairpin) corner.
band(41, 46, 25, 33, WATER);

// Decorative sand pit in the infield.
band(20, 26, 16, 20, SAND);

const rot = (x, y) => +(((x * 7.3 + y * 3.1) % 6.2832)).toFixed(3);
const tree = (x, y) => ({ tile: 6, x, y, rot: rot(x, y) });
const rock = (x, y) => ({ tile: 7, x, y, rot: rot(x, y) });

const props = [
    // Tree clusters outside the corners.
    tree(2.5, 2.2), tree(4.2, 1.6), tree(1.6, 4.1), tree(3.4, 3.6),
    tree(5.0, 4.6), tree(2.0, 5.1),
    tree(42.5, 2.0), tree(44.3, 1.5), tree(45.8, 3.4), tree(43.0, 4.3),
    tree(45.0, 5.1),
    tree(2.2, 32.0), tree(4.0, 31.6), tree(1.5, 33.8), tree(3.5, 34.2),
    tree(5.2, 32.8),
    tree(13.0, 13.0), tree(15.0, 14.2), tree(12.2, 15.5),
    tree(30.0, 21.0), tree(32.0, 19.5),
    // Scattered boulders.
    rock(43.0, 24.0), rock(45.5, 23.6), rock(42.5, 34.3), rock(45.2, 34.4),
    rock(20.0, 3.0), rock(34.0, 4.2), rock(25.0, 10.5),
    // Start/finish gate across the bottom straight (rot 0 = spans z).
    { tile: 8, x: 12, y: 30, rot: 0 },
    // Tire stacks guarding the hairpin apex (infield side).
    { tile: 9, x: 37.6, y: 25.5, rot: 0 },
    { tile: 9, x: 37.6, y: 26.5, rot: 0.4 },
    { tile: 9, x: 37.6, y: 27.5, rot: 0.9 },
    { tile: 9, x: 37.6, y: 28.5, rot: 1.3 },
];

const start = { x: 10, y: 29.5, heading: 0 };
const checkpoints = [
    { x: 16.5, y: 29.0 },  // chicane kink up
    { x: 23.5, y: 31.0 },  // chicane kink down
    { x: 36.0, y: 30.0 },  // before hairpin
    { x: 40.0, y: 18.0 },  // right side
    { x: 30.0, y: 7.0 },   // dirt straight (westbound)
    { x: 12.0, y: 7.0 },   // top-left
    { x: 7.0, y: 20.0 },   // sand straight (southbound)
    { x: 12.0, y: 30.0 },  // finish line (gate)
];

const track = { name: 'Sandpit Ring', tileSize: TS, cols: COLS, rows: ROWS };
let tiles = '';
for (let r = 0; r < ROWS; r++) {
    tiles += '    ' + g[r].join(', ') + (r < ROWS - 1 ? ',\n' : '\n');
}
const propsJson = props.map((p) => `    ${JSON.stringify(p)}`).join(',\n');
const cpsJson = checkpoints.map((c) => `    ${JSON.stringify(c)}`).join(',\n');
const json = `{
  "name": "Sandpit Ring",
  "tileSize": ${TS},
  "cols": ${COLS},
  "rows": ${ROWS},
  "tiles": [
${tiles}  ],
  "props": [
${propsJson}
  ],
  "start": ${JSON.stringify(start)},
  "checkpoints": [
${cpsJson}
  ],
  "laps": 3
}
`;
JSON.parse(json); // must be valid JSON
const fs = require('fs');
const out = __dirname + '/../src/track/track1.json';
fs.writeFileSync(out, json);
console.log('wrote', out, json.length, 'bytes');

// --- sanity checks ---
const t = JSON.parse(json);
const at = (c, r) => t.tiles[r * COLS + c];
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.error('FAIL:', msg); } };
ok(t.tiles.length === COLS * ROWS, 'tiles length');
ok(t.tiles.every((id) => id >= 0 && id <= 5), 'tile ids known');
ok(at(10, 29) === ROAD, 'start on road');
checkpoints.forEach((cp, i) => {
    const id = at(Math.floor(cp.x), Math.floor(cp.y));
    ok(id === ROAD || id === DIRT || id === SAND, `cp ${i} on track`);
});
// Ring closure: every road/dirt/sand tile reachable from start (flood fill).
const seen = new Set();
const stack = [[10, 29]];
while (stack.length) {
    const [c, r] = stack.pop();
    const k = r * COLS + c;
    if (seen.has(k)) continue;
    seen.add(k);
    const id = t.tiles[k];
    if (id === WATER || id === ROCK) continue;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (nc >= 0 && nr >= 0 && nc < COLS && nr < ROWS) stack.push([nc, nr]);
    }
}
const trackTiles = t.tiles.filter((id) => id <= 3).length;
ok(seen.size >= trackTiles * 0.999, `loop connected (${seen.size}/${trackTiles})`);
console.log(fail === 0 ? 'ALL SANITY CHECKS PASSED' : `${fail} FAILURES`);
process.exit(fail === 0 ? 0 : 1);