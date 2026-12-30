# Speedway — architecture & module contracts

Static page, no build step: ES modules, three.js via importmap (0.169.0,
same as `simulations/dance3d`). Factory style `create*()`, 4-space indent,
single quotes, small functions. Every JS file must pass `node --check`.

## Coordinates & units

- World plane is x/z (three.js, y up). Tile (col, row) maps to world
  `(col * tileSize, 0, row * tileSize)`.
- Units: meters, seconds. `heading`: radians, 0 = +x, increases toward +z.
- Camera: top-down chase view, above and behind the car ("2D-ish viewpoint,
  3D graphics").

## File map & owners

| file | owner |
| --- | --- |
| `index.html`, `style.css` | W1 shell |
| `src/main.js`, `src/screens.js`, `src/options.js` | W1 shell |
| `src/config.js` | main session (read-only for writers) |
| `src/game.js` | main session (placeholder now, wired at integration) |
| `src/track/tilemap.js`, `tiles.js`, `tiledefs.js`, `build.js` | W2 track |
| `src/track/track1.json`, `track2.json` | W2 track |
| `src/track/path.js` | main session (gameplay resets) |
| `src/car/vehicle.js`, `controls.js`, `damage.js`, `mesh.js` | W3 car |
| `src/race/race.js`, `hud.js` | M2 (integration) |
| `src/ai/driver.js` | M2 (integration) |
| `src/audio/music.js`, `sfx.js` | W4 audio |
| `src/fx/particles.js` | M2 (integration) |
| `test/` | main session |

## Track data — `track/track1.json` / `track2.json`

```json
{
  "name": "Sandpit Ring",
  "tileSize": 8,
  "cols": 48,
  "rows": 36,
  "tiles": [0, 1, 1, 0],
  "props": [{ "tile": 7, "x": 12, "y": 30, "rot": 0.5 }],
  "start": { "x": 24, "y": 33, "heading": -1.5708 },
  "checkpoints": [{ "x": 24, "y": 30 }, { "x": 30, "y": 12 }],
  "laps": 3
}
```

- `tiles`: row-major tile ids, exactly `cols * rows` entries.
- `props` / `start` / `checkpoints` coordinates are in TILE units
  (may be fractional); world meters = tile * tileSize.
- `checkpoints`: ordered waypoints (~8 m radius), last one is the finish
  line; the car must pass them in order for a lap to count.
- `checkpoints[].h` (optional): the road layer the cp lives on; capture
  requires |car level − h| < 3 (track2's overpass crossing).
- `elev` (optional): metres per cell, `cols * rows` finite numbers;
  absent = all-zero ground. Physics stays 2D — elev drives rendering
  and capture gating (the 2D-layer fudge of docs/track-design.md).
- `under` (optional): sparse `[{ c, r, h }]` — extra levels a cell offers
  BENEATH its topmost one (track2's ground road under the deck). Absent =
  one level per cell; see docs/two-levels.md.
- Tile ids (see `tiles.js`): 0 grass, 1 road, 2 dirt, 3 sand, 4 water
  (solid), 5 rock (solid), 6+ reserved for props (tree, rock, gate, …).

## Contracts

### `track/tilemap.js` (W2)

```js
loadTrack(json) -> Track   // validate shape + optional elev/under, throws
tileAt(track, wx, wz) -> id       // world meters -> tile id (out of bounds = 5)
solidAt(track, wx, wz) -> bool
gripAt(track, wx, wz) -> number   // 0..1 surface grip
elevAt(track, wx, wz) -> number   // topmost bilinear height; 0 w/o elev layer
surfacesAt(track, wx, wz) -> number[]  // topmost first, then the marked
                                       // lower levels of that cell
surfaceNearest(track, wx, wz, h) -> number
// the available level nearest h; a non-finite h (fresh car, reset) gives
// the topmost, i.e. the elevAt answer
rideHeight(track, wx, wz, h) -> number
// the height a body rides: the rendered top surface at that point (topAt),
// or the nearest marked level beneath it
topAt(track, wx, wz) -> number
// the RENDERED top surface: flat on a box cell, the wedge on a ramp;
// scenery stands on it and rideHeight rides it
cellTilt(track, col, row) -> { sz, sx, y } | null  // legacy ramp quad tilt
LEVEL_JOIN = 4  // a same-surface step >= this is another level, not a ramp
underLevels(track, col, row) -> number[]  // levels marked beneath a cell
```

### `track/tiles.js` (W2)

```js
// tiledefs.js holds the pure constants (no three import — race/path/
// tilemap import from there so node tests stay three-free);
// tiles.js re-exports both.
TILE = { GRASS: 0, ROAD: 1, DIRT: 2, SAND: 3, WATER: 4, ROCK: 5 }
TILE_DEFS = { 0: { name, grip }, ... }
// solid: true for water/rock; surface: true for the ground types the
// render lays as (tiltable) quads — road, dirt, water
createTileTextures() -> { [id]: THREE.Texture }   // tiles.js
```

Textures: 128 px seamless (tileable) canvas-generated; draw with wrap-around
so edges match.

### `track/path.js` (main session) — pure, no three/DOM

```js
createPath(track) -> P
// P.project(x, z)  -> { x, z, dirX, dirZ, s }
//   nearest point on the closed checkpoint polyline; s = arc
//   distance from cp0 in [0, loopLen).
// P.progress(x, z) -> metres
//   arc distance from the LAP LINE (the last checkpoint, where the goal
//   gate stands); s rotated so ranking never inverts just after the gate.
// P.behind(x, z, meters) -> { x, z, dirX, dirZ }  walk back along loop
// P.roadSnap(x, z, minGrip = 0, h = null) -> { x, z }
//   nearest non-solid, prop-free point; minGrip > 0 prefers
//   high-grip ground (respawns land on road), falls back to free.
//   With h, a road point at elevation h is preferred (deck/ground
//   seams on elevated tracks).
// P.pair(x, z, dirX, dirZ, lat, h = null) -> [slot, slot]
//   two side-by-side placements, slot 0 left of travel.
```

Used by `game.js` for the start grid and the crash/rubber resets.

### `track/build.js` (W2)

```js
buildTrack(track) -> { group, dispose(), flags, update(t, hiddenCps) }
```

Instanced meshes per tile type + props; materials `MeshLambertMaterial`
(scene lighting belongs to `game.js`). No lights inside.

### `car/vehicle.js` (W3) — pure numbers, NO three.js import

```js
createVehicle() -> V
// V = { x, z, h, vx, vz, heading, steer, throttle, brake, handbrake,
//       speed, slip, rpm, damage: 0 }
// h = metres, the surface level the car rides; game.js resyncs it every
// substep via rideHeight (docs/two-levels.md).
stepVehicle(v, ctrl, dt, grip)
// ctrl = { steer: -1..1, throttle: 0..1, brake: 0..1, handbrake: bool }
// force-based bicycle model: engine along heading, lateral friction scaled
// by surface grip, drag, handbrake reduces lateral grip (drift). Mutates v.
wallHit(v, nx, nz, impactSpeed) -> void
// reflect + damp velocity about the collision normal (nx, nz); the caller
// reports severity to damage.js. vehicle.js owns kinematics only — the
// damage meter lives in damage.js (v.damage is a convenience mirror).
```

### `fx/particles.js` (main session)

```js
createParticles() -> { group, smoke(x, z, level, y), sparks(x, z, n, y),
    fire(x, z, on, y), burst(x, z, y), explode(x, z, y), update(dt),
    dispose() }   // y = world height (elevated decks); 0 on flat tracks
```

Three pools: smoke (NormalBlending), sparks (small additive), fire (big
3.2 m additive sprites — explosion fireball + burn column, readable from
the chase cam). `explode()` = one-shot fireball dome + burst cloud;
`fire(x, z, true)` sustains the burn column at a position.

### `car/controls.js` (W3)

```js
createControls() -> { ctrl, update(dt), dispose() }
// keyboard: arrows/WASD drive, space handbrake; ctrl is mutated in place
```

### `car/damage.js` (W3)

```js
createDamage() -> D
// D.state = { value: 0..1, smoke: 0..1, burned: bool }
// D.hit(severity)  — severity 0..1 (from impact speed / CONFIG.physics)
// D.step(dt, v)    — smoke rises with value; burned when value >= 1;
//                    keeps v.damage mirrored. burned cars get no engine
//                    power (game.js enforces via wiring).
```

### `car/mesh.js` (W3)

```js
createCarMesh(color) -> { group, setPose(v, dstate, dt), setBurn(level), dispose() }
```

Sculpted low-poly rally car from BufferGeometry (extruded/beveled body
profile, cabin, 4 wheels, spoiler, rally light bar) — not a stack of plain
primitives. `setPose` applies position/heading from `V`, wheel spin (uses
`dt`) + front-wheel steer, body roll/pitch from slip and acceleration.

### `audio/music.js` (W4)

```js
createMusic({ bpm }) -> { start(), stop(), setVolume(v), get playing() }
```

Lookahead scheduler like `simulations/dance3d/music3d.js`; upbeat rally
loop (~132 bpm), lazy AudioContext (starts only after a user gesture).

### `audio/sfx.js` (W4)

```js
createSfx() -> {
  resume(), setVolume(v),
  engine(rpm01, throttle), engineOff(), skid(amount), impact(severity),
  burn(), beep(freq, dur), countdown(n), finish(won)
}
```

All sounds lazy; `resume()` on first user gesture. Engine: looping
oscillator/noise whose pitch/gain follow rpm and throttle; `engineOff()`
fades it out. `skid(amount)` is called every frame while drifting and sets
the gain of a persistent noise channel (it does not trigger one-shot
bursts).

### `screens.js` / `options.js` / `main.js` / `index.html` (W1)

```js
// options.js
DEFAULTS = { laps: 3, difficulty: 1, track: 'track2', music: 0.7,
    sfx: 0.8, carColor: '#d23c2a' }
load() -> opts            // merged with DEFAULTS, localStorage 'speedway.opts'
save(opts)

// screens.js
mountScreens(hooks) -> api
// hooks: { onStart(opts), onRestart(), onQuit() }
// api: { show('title'|'options'|'race'|'finish'),
//        setHud({ lap, laps, speed, damage, pos, of }),
//        setCountdown(text|null), setNotice(text, seconds),
//        showFinish({ won, time }), options }

// main.js — boot + state machine title -> race -> finish. The RAF and
// fixed-step loop live in game.js; main.js only calls:
// createGame({ canvas, options }) -> { startRace(opts), stop(), dispose() }
// window.__speedwayBooted = true; boot-failure overlay fallback (dance3d)
```

`index.html`: importmap (three), canvas, overlay root, boot fallback timer,
`<script type="module" src="src/main.js">`.

### `src/game.js` (main session)

```js
createGame({ canvas, options }) -> { startRace(opts), stop(), dispose() }
```

Owns renderer/scene/lights/camera, the RAF + fixed-step update (1/120 s
substeps, frame dt clamped to 50 ms) and the wiring input -> vehicle/ai ->
race -> mesh -> fx -> hud -> audio. Also owns the C64-style crash/penalty
state machine: big hits or burned-out damage spin the player car out
(explode() fireball + burn column), then BOTH cars reset onto the road
before the crash site with an equal restart. The
camera frames both cars — midpoint aim, pull-back with separation, capped
at `camera.maxSpan` — so neither escapes the screen; a gap beyond
`rubber.gap` (backstop past the camera's reach) is a CATCH-UP, not a
penalty: the trailer alone (ranked by laps, then `path.progress`) is
teleported `rubber.catchup` metres behind the leader, and a HUD car mark
names the car that moved for `rubber.mark` seconds. Test seams:
?autopilot, ?autotest (state + `speedway:event` logs),
?crash (forces a crash shortly after GO).

### `debug/*` (round 9) — pure math + DOM panel; docs/debug-camera.md

```js
createFlyCam(x, y, z, yaw?, pitch?) -> { pos, yaw, pitch }
flycamDir(cam) -> { x, y, z }  // yaw 0 = -Z, yaw+ = right, pitch+ = up
turnFlyCam(cam, dYaw, dPitch)  // pitch clamped to +/- PITCH_LIMIT (1.48)
flycamLookAt(cam, tx, ty, tz)  // vertical target: keep yaw, clamp pitch
stepFlyCam(cam, { fwd, strafe, up }, dt, boost?)  // dt clamped to 0.1 s
FLY_SPEED = 16; FLY_BOOST = 2.6
deckBounds(track) -> { xMin, xMax, zMin, zMax, cx, cz, top } | null
// bbox of the cells at least LEVEL_JOIN above ground; null w/o a deck
bridgePresets(track) -> [{ name, pos, look }]  // [] when no deck
```

game.js freezes the physics substeps while the tools are active and
overrides the chase camera + fog in render(). Input: F3/` toggle, drag
look, WASD + Q/E, Shift boost. Seam: ?debug=1 (+ window.__speedwayDebug).

### `src/config.js` (main session, read-only)

Single source of tunables: physics, damage, AI difficulties, camera,
audio, and the gameplay batch: `start.lateral` (grid offset), `crash.*`
(trigger severity, spin-out, equal respawn) and `rubber.*`
(off-screen gap limit, hold time, catch-up distance, cooldown, mark).
Writers read it, never edit it; propose changes in the report instead.

## Tests

`games/speedway/test/` (owner: main session) — node's built-in runner, zero
dependencies:

    cd <worktree> && node --test games/speedway/test/

- `vehicle.test.js`, `damage.test.js` — pure car modules: physics
  invariants (terminal speed, braking, slip/drift, wall restitution, NaN
  guards) and the damage model (accumulate, smoke, sticky burn, reset).
- `debug.test.js` — flycam math + bridge presets (pure, no three/DOM).
- Planned: `tilemap.test.js` (validation + queries) once the track lands;
  headless Chrome smoke test at integration (boots, zero console errors,
  race flow runs). Audio and rendering are proven by the smoke test plus
  human play — they are not unit-testable in node.

Keep pure modules pure (no three.js/DOM imports) so they stay node-testable.

## Rules for writers

1. Touch only your own files. Never edit `config.js`, `game.js`, other
   owners' files, or the docs.
2. Implement the contract exactly; if it looks wrong, note it in the report
   instead of unilaterally changing it.
3. No npm, no build step, no network at runtime except the three.js CDN.
4. Verify with `node --check <file>` (bare `three` imports will not resolve
   in node — that is expected; syntax only).
5. Do not commit, do not run git write commands, do not touch the main
   checkout (work only under `.worktrees/speedway/`).
