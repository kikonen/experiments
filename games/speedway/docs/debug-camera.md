# Debug camera

Free-fly inspection camera + panel for looking at the track from any
angle (round 9; motivated by the "something odd with the bridge" hunt).

## Operating

- **F3** (or `` ` ``) toggles the tools — only while a race is running.
  The panel's CLOSE button does the same.
- While active the **sim is frozen**: the race clock and physics do not
  advance and the engine audio is silenced; rendering and the fly camera
  keep running.
- **Drag** on the canvas to look; **WASD** moves (along the look
  direction), **Q/E** down/up, **Shift** = 2.6x speed.
- Preset buttons jump to named viewpoints; the active one is highlighted.
- Esc still pauses: the panel hides behind the pause overlay and returns
  on resume. Quitting the race disarms the tools completely.

## Presets (derived from the elev grid, not hardcoded)

`crossing` (from the west), `deck north` / `deck south` (deck ends),
`top`, `under deck` (the road beneath, placed from the `under` cells),
`ramp north` / `ramp south` (ramp mouths). `deckBounds(track)` is the
bbox of cells at least `LEVEL_JOIN` above ground; every preset is
computed from it, so track edits move the viewpoints with the deck.
Look targets are deliberately off-axis so `flycamLookAt` never
degenerates (a straight-down aim has no yaw).

## Code

- `src/debug/flycam.js` — pure math: `createFlyCam`, `flycamDir`,
  `turnFlyCam`, `flycamLookAt`, `stepFlyCam`. Convention: yaw 0 = -Z,
  yaw+ = right, pitch+ = up; pitch clamped to +/-1.48 rad so `lookAt`
  never lands on the up axis. dt clamped like controls.js.
- `src/debug/presets.js` — pure: `deckBounds`, `bridgePresets`.
- `src/debug/panel.js` — DOM panel (right-centre; the HUD owns the
  corners).
- `src/debug/tools.js` — input (keys, drag-look), preset state, and
  `applyTo` (duck-typed camera pose). game.js freezes the substep loop
  while active and overrides the chase camera + fog in `render()`.
- Seam: `?debug=1` opens the tools with the race and exposes
  `window.__speedwayDebug` for CDP scripts.

## Tests

`test/debug.test.js` — 15 pure tests: flycam conventions and clamps,
lookAt round-trips, the track2 deck bbox, no presets on a deck-less
track, preset sanity. Proof: `tmp/dbg-shots.mjs` (gitignored) verifies
seam, freeze, F3 toggle, presets and button marking, and captures
`tmp/dbg-*.jpg`.