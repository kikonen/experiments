# Speedway — plan

Rally 2D: C64-style top-down rally racing, playable in the browser.
Spec: `docs/spec.md` · contracts: `docs/architecture.md` · tracking: GitHub
issues, label `speedway`.

Posture: iterative, not one-shot — get a playable v1, then polish in
follow-up loops. Every step gets a proof: `node --test` for pure modules,
headless smoke test for the assembled page. Commit savepoints as we go.

## Milestones

- **M0 scaffold** — layout, config, contracts, placeholder `game.js`.
  done 2026-12-27
- **M1 parallel build (wave 1)** — DONE 2026-12-27: app shell + screens
  (W1 #6) · track system (W2 #7) · car physics + mesh (W3 #8) · audio (W4
  #9).
- **M2 integration (wave 2)** — DONE 2026-12-27: `game.js` wiring + race
  logic + HUD (#10) · AI driver (#11) · particles (#12) · headless smoke
  harness passing (countdown→racing, AI driving, zero console errors).
- **M3 content + polish** — track tuning, car mesh polish, corner-understeer
  tuning (W3 note), index card, independent style-judge pass (SHIP/FIX
  before commit)
- **M4 PR** — pr-review skill, open PR, user tests, rebase merge

## Proofs (current)

- `node --test games/speedway/test/` — 218 passing (vehicle physics, damage,
  tilemap + track1/2/3 validation, two-level surfaces, deck-render
  buckets and ramp quads, wedge head caps, under-deck quads, race state
  machine, AI track-driving, road variants, props flags + placement,
  car mesh, isolated-summit rejection).
- `node games/speedway/test/smoke-headless.mjs` (server on :8123 first) —
  boots headless Chrome via CDP, auto-starts the race, asserts racing phase
  + crash chain + checkpoint events + pause/resume/quit-to-title flow
  + no page errors + AI movement; saves tmp/sp-smoke.jpg.
- Virtual-time caveat: Chrome's `--virtual-time-budget` starves RAF — the
  CDP harness runs in real time instead.

## Division

Writers own their module group (file map in `docs/architecture.md`); the main
session owns `config.js`, `game.js`, integration, commits, PR and merges.
One owner per file.

## Decisions

- No Svelte — repo convention is buildless static pages; the spec allows it
  only "if needed", and a game loop does not need it.
- three.js 0.169 from CDN importmap, same as `simulations/dance3d`.
- Physics: custom force-based vehicle model (slip, drift, handbrake) instead
  of a rigid-body engine — deterministic, tunable, C64 spirit.
- Track = JSON tilemap, data separate from rendering → level-editor ready.
- Car mesh: sculpted procedural BufferGeometry first; optional Blender GLTF
  upgrade later with a single owner (the Blender instance is shared).
- Audio: procedural Web Audio with a lookahead scheduler
  (precedent: `simulations/dance3d/music3d.js`).
- Tests: node's built-in runner (`node --test`), zero dependencies; pure
  modules stay node-testable (three-importing ones use a test resolve-hook
  stub), the assembled page gets the CDP smoke harness.

## Status log

- 2026-12-27 — M0 done: worktree `.worktrees/speedway` (branch `speedway`),
  spec + plan + architecture + `config.js` + placeholder `game.js` committed;
  wave 1 writers launched; issues created.
- 2026-12-27 — W3 car done (#8) and W4 audio done (#9). Car step proven by
  `test/vehicle.test.js` + `test/damage.test.js`. Audio is syntax-verified
  only — sound needs human ears at playtest. Follow-up parked: corner
  understeer tuning (latGrip ~14 or maxSteer ~0.45) into #14.
- 2026-12-27 — M1 COMPLETE: W1 shell (#6) + W2 track (#7) done; tilemap
  tests added. Wave 2 launched (AI #16, FX #17 peers).
- 2026-12-27 — M2 COMPLETE: integration (game.js + race + HUD), AI driver
  (sim-proven: 100% ground, laps at all difficulties), FX particles
  (stale-source leak fixed), smoke harness passing with screenshot proof.
  30 unit tests green. Next: M3 polish + user playtest, then M4 PR.
- 2026-12-27 — User crash fix: particles `makeState` lacked position/color
  (pool-owned), crashed on first smoke emit. Fixed + regression tests
  (`test/fx.test.js` with functional three-stub) + `?autopilot=1` seam so
  the smoke exercises emit paths. Proof: 33/33 unit, CDP smoke zero errors.
  Next: user playtest, then M3 polish (#13 mesh, #14 tuning) + M4 PR.
- 2026-12-27 — Gameplay batch (user C64 concepts, issues #17-#19): side-by-side
  start grid; crash = spin-out + burn (burst, fire, charred steady embers) then
  penalty stun + BOTH cars reset onto the road before the crash site; off-screen
  gap rule penalises the slower car with a big on-screen disclaimer and resets
  both next to each other. New: track/path.js (+12 tests), screens setNotice,
  particles burst(), AI driver syncTo(), config start/crash/rubber, ?crash=1
  smoke seam. Proof: 45/45 unit tests; smoke proves seam-crash -> crash ->
  crash-reset chain in-browser with zero errors.
- 2026-12-27 — Crash/gap iteration (user feedback): equal start after crash
  (stun handicap removed — it left the crashed player behind and fed the
  gap-rule spiral); camera frames BOTH cars (midpoint aim, pull-back with
  separation, capped at camera.maxSpan=140) so the AI never escapes the
  screen; rubber gap retuned to a 160 m / 3 s backstop beyond the camera's
  reach. Crash visuals: dedicated big fire pool (3.2 m additive sprites) +
  explode() fireball dome (90 particles) + wider smoke ring — big flames
  and explosion instead of a flashing car. Smoke harness captures a
  deterministic flame frame (tmp/sp-crash.jpg, 0.6 s into the crash).
  Proof: 45/45 unit, smoke chain + flame frame, zero errors.
- 2026-12-27 — Camera band fix (user: bottom car left the screen in Y):
  a tilted camera's ground band is asymmetric around the aim point, so the
  aim now carries a band-centering bias (verified numerically for 0..165 m
  separations), maxSpan 165 covers the rubber backstop, fog scales with
  zoom. Graphics batch started (#20 road edge blends — writer; #21 houses/
  fence/bush/sign scenery — writer; main wires TILE_DEFS/radii/track1.json).
  2-player multiplayer parked per user — iterate with the AI first.
- 2026-12-27 — Graphics batch done (#20/#21, commit 80088cb): per-mask road
  edge blends, props.js scenery (houses/fence/bush/sign), 36 placements.
  Proof: 51/51 unit, smoke green, user playtested.
- 2026-12-27 — Playtest bug batch (user: AI short-cut laps; resets aimed
  off-track into scenery; AI never crashed/exploded). Root cause: the
  8-checkpoint polyline cut across the grass infield, so the AI legally
  short-cut between checkpoints and resets followed the off-road line.
  Fixes: 26 dense on-road checkpoints (test-enforced: no cp on grass) +
  52 flag posts flanking them; off-road surface penalty (engine x grip
  factor + extra drag — grass ~0.82x, sand ~0.68x terminal, road unchanged)
  so cutting is never the fast line; reset slots solid-checked (safeSlot
  road-snaps any slot landing on scenery); AI now takes wall damage and
  crashes/explodes with an AI-only reset (player crash keeps the both-car
  reset per user spec). Proof: 51/51 unit, smoke proves crash + ai-crash
  chains (both reset events) in-browser, zero errors; screenshot shows
  flags flanking the road.
- 2026-12-27 — Round-4 batch (user feedback): corner rounding was inverted
  — the grass disc was centred ON the tile corner and bulged onto the
  asphalt; now grass fills the corner quadrant OUTSIDE an arc centred on
  the tile centre, so the asphalt inner corner stays rounded (per-mask
  tests pin centre/radius/angles; in-world screenshot + style judge SHIP).
  Pause/quit flow: Esc opens a PAUSED panel (resume / quit to menu), Esc
  resumes; `game.pause()`/`resume()` freeze the loop and silence the
  engine; smoke proves open -> resume -> quit-to-title. Peer batches:
  per-mask road textures with computed corner masks + seamless ribbon
  (#23); cp events + flag pennant flash + pennant wave / bush sway / water
  drift / tree sway (#25); car mesh detail — stripes, scoop, bumper,
  lights, hubcaps, helmet (#26); track data: 30 arced checkpoints, 60
  flags marched to road edges, 25 tire stacks, houses/fences/sign moved
  off the road (#27). Proof: 70/70 unit, smoke green (crash chain + cp
  events + pause flow, zero errors). Parked: start-straight zigzag notches
  (layout, not rendering) per style-judge note.
- 2026-12-27 — Round-5 batch: penalty-spin runaway fixed — the rubber
  donut is now one smoothstep turn over the notice window, applied as an
  offset after setPose resets rotation (the old `ang += 9*dt` double-
  integrated into a quadratic spin). Race stats: per-car lapTimes feed
  the finish panel (best lap, position); the lap event drives a flag
  popup with a FINAL LAP checkered variant; the podium chip stands on the
  winner's block; win confetti (skipped under reduced-motion). Renderer:
  surfaceMaskAt generalised — dirt and water get the same per-mask
  buckets (rounded corners + seam fades) as asphalt; water turned opaque
  (translucency over the void read as a hole) after the style judge
  flagged it; water UV drift removed (per-mask textures are not
  wrap-seamless); tree sway gets a two-frequency gust. Props instanced:
  ~300-470 meshes -> 20 InstancedMeshes behind `update(t, hiddenCps)`
  (the pennant blink now hides instances); track1 props 150 -> 273
  placements. Judge flow: first pass FIX x5 — four items disproved by a
  DOM probe (tmp/ui-probe.mjs: no edge glyphs, both podium chips present,
  no stray stats node), the water item was real and got the opacity fix;
  re-judge SHIP on the corner and water frames. An autopilot win is a
  coin flip, so the confetti win panel is proven via a second
  mountScreens instance (tmp/confetti-shot.mjs). Proof: 103/103 unit,
  smoke green, shots in tmp/ (gitignored): title, lap popup, corner,
  water, finish loss, finish win + confetti.
- 2026-12-28 — Round-6 batch: second track + selector. Concept B
  "Overpass Eight" (`src/track/track2.json`, 48x36, elev layer max 6 m)
  crosses itself once with the 2D-layer fudge from `docs/track-design.md`;
  track1 "Sandpit Ring" stays as the regression baseline and the
  zero-elev control. Renderer: bilinear `elevAt` + elev validation in
  tilemap.js; build.js `nbE` rule — same-id neighbours 4 m or more apart
  are not surface-continuous (the crossing first rendered as a tilted
  ramp because the under-deck trunk counted as continuation), while
  `surfaceMaskAt` fades texture at any same-id elev step (ramp quads
  keep the pure-id mask by design);
  tilted ramp quads + chevrons, auto rails, shadow quads, masked-bucket
  lift, plain-ground buckets lift by cell height; props, car, camera and
  particles honour Y; `cp.h` gates capture per layer (race, driver,
  syncTo, roadSnap). `src/track/tiledefs.js` keeps race/path/tilemap
  three-free so node tests still load them. Options panel gains a track
  row (default Overpass Eight); `game.loadWorld` disposes the old track
  and reloads on change; startRace reloads when `opts.track` differs.
  Tests: +27 — deck-render (flat plateau over the trunk, ramp quads,
  chevrons, lifted shoulder) and track2 (geometry, elev bilinear + edge
  clamp, per-layer CP capture, props clearance, AI 3 laps): 130/130.
  Proof: CDP selector probe (tmp/selector-shot.mjs, gitignored) —
  default boot fetches track2.json, the options row toggles and
  persists track1, restart fetches track1.json, zero console errors;
  shots in tmp/ (gitignored): track2 race, options row, track1 race.
  Splash: ComfyUI dreamshaper_8 needed four judge rounds — the SD1.5
  rally prior kept painting race numbers/decals onto every take, and
  the stylised top-down figure-eight never held its topology; the user
  approved take A v7 as-is, shipped as `speedway-preview.jpg` + the
  root index card. B (infinity key art) parked: retry via img2img/
  ControlNet from a game frame, or an SDXL/Flux checkpoint.
  Follow-up (user ask): the same photo is now the title screen's big
  splash — 640px panel, 40vh-capped 16:9 hero, logo + tagline on a
  bottom gradient, SVG fallback on load error; judge SHIP 8.5 after
  two fixes (15px overflow scrollbar, blink floor 0.15 -> 0.65).

- 2026-12-28 — Round-7 batch (user: a car on the road under the bridge was
  drawn on top of it): one cell can now carry two levels. `track2.json`
  gains a sparse `under` list (cols 22-25 x rows 26-27 at h 0; the extra
  columns beat the bilinear bleed a cell before the deck edge). tilemap.js
  adds `surfacesAt` / `surfaceNearest` (`elevAt` stays the topmost);
  `vehicle.h` is the ridden level, resynced every substep by game.js and
  read by the car mesh, the camera aim and every fx call; resets carry the
  crash site's own level (`teleport` / `placePair`); and the three level
  gates — race cp capture, driver waypoint + `syncTo`, path `layerOK` —
  read the car's level instead of the terrain under it, so a grounded car
  is no longer pushed out from under a deck. Renderer: build.js adds a
  ground quad per marked cell only where the topmost sits >0.5 m above it,
  and `surfaceMaskAt` counts a neighbour as the same surface when it offers
  this cell's height, so the road reads continuous beneath the deck.
  Physics stays 2D — no fall or airtime, and the deck's sides remain
  climbable slopes; jumps and gaps are a later round. Tests +21: 156/156
  (surfaces API on a synthetic bridge, under-deck render buckets, two-level
  driving and the layer gate on track2). Proof: CDP probe
  (tmp/round7-probe.mjs, gitignored) — autopilot lap, every marked-crossing
  sample grounded at h 0 while the topmost read 6, the deck pass still at
  6, zero page errors; smoke-headless green through the crash/reset chain;
  side-view harness (tmp/crossing.html) puts one car per level at the
  crossing. Docs: docs/two-levels.md.

- 2026-12-29 — Round-8 batch (racing-line regression): riding went flat.
  The round-7 bilinear resync lifted a car up the invisible slope the
  topmost bleeds beside the deck; the AI's line met walls it could not
  see. tilemap.js adds `rideHeight` — a flat cell gives its own level
  plus marked lower levels, only ramp cells glide via `surfaceNearest` —
  with `cellTilt`/`LEVEL_JOIN` shared so render and physics agree on
  where a ramp is; `build.js` now takes the ramp tilt from there.
  game.js collide gained the level wall: a cell offering no level within
  4 m of the car's own is refused (the deck's side face), and the new
  embankment skirts make those walls visible — vertical faces on every
  elevated down-step, ramp mouths left open. track2 gained a checkpoint
  and two flags at the south ramp mouth (23.5, 30.5, h 3) where the
  racing line enters the deck; tiledefs marks the surface tiles.
  Tests +5: 161/161 — rideHeight flat/ramp/corridor on the synthetic
  bridge, the track2 bleed cell stays grounded while the plateau is a
  wall, the AI 3-lap harness now rides `rideHeight` under the wall rule,
  and 26 frozen skirts close the deck faces with open mouths. Proof:
  smoke-headless green (crash chain, pause flow, zero page errors);
  crossing-harness shots (tmp/round8-skirt-*.jpg) for the skirts.
  Docs: docs/two-levels.md round-8 section.

- 2026-12-29 — Round-9 batch (debug camera): F3 free-fly inspection tools
  for the "something odd with the bridge" hunt. New src/debug/: pure
  flycam math (yaw 0 = -Z, pitch clamped +/-1.48 rad so lookAt never
  degenerates), presets derived from the elev grid (deck bbox ->
  crossing / deck ends / top / under deck / both ramp mouths — track
  edits move them), a DOM panel (right-centre; the HUD owns the corners)
  and an input orchestrator (drag look, WASD + Q/E, Shift boost).
  game.js freezes the substep loop while active (frozen time is dropped,
  not banked) and overrides the chase camera + fog in render(); Esc
  hides the panel behind the pause overlay, quit disarms. Seam ?debug=1
  exposes window.__speedwayDebug. Tests +15: 176/176 (flycam
  conventions/clamps/lookAt round-trips, deck bbox, preset sanity).
  Proof: smoke-headless green; tmp/dbg-shots.mjs (gitignored) proves
  seam + freeze + F3 toggle + every preset, shots tmp/dbg-*.jpg.
  Docs: docs/debug-camera.md.
  Bonus find while verifying: the east-west road's underpass was sealed
  by the west/east face skirts (rows 21-25 and 28-29 covered the
  driveable rows 26-27) — cars drove through a visible wall. tilemap
  now exports underLevels(); build() leaves a face open when an under
  level continues into a driveable neighbour. deck-render.test.js:
  22 skirts, mouths open. Suite stays 176/176.

- 2026-12-30 — Round-12 batch (user: flags adrift / clustered mid-bridge /
  one sunk; the lap fired 47.6 m before the goal post; "YOU WERE TOO
  SLOW" while leading). Diagnosed first (tmp/r12-*.mjs, gitignored):
  flags are explicit props (tile 16) paired POSITIONALLY
  (cp = floor(i/2)), their bases ride bilinear elevAt, and the last cp
  stood short of the gate. track2.json: 58 flag lines re-placed into 60
  (the 10 deck poles moved onto tile 23.5/24.5 so each base meets the
  deck exactly — worst |base - cellElev| 0.0000) and cp29 added at the
  gate (9.5, 30.5), so the lap line IS the goal post; the cp28 gate
  narrowed from 40.6 m to 20.8 m. Logic: `path.progress()` measures arc
  metres from the last cp (the gate); the rubber rule became a CATCH-UP
  — the trailer alone (ranked by laps, then progress) is teleported
  `rubber.catchup` (15 m) behind the leader, with no disclaimer and no
  stun. `rubber.stun` / `rubber.notice` are gone from config; `ack: 3.0`
  drives the donut. Tests +4: 209/209 (flag gates hug their cp and stand
  on their surface; the lap line sits at the gate; progress values;
  progress ranking against the raw-`s` inversion). Proof: smoke-headless
  green (crash chain, pause flow, zero page errors); tmp/r12-shots.mjs
  shots tmp/r12-after-*.jpg; fresh-eyes review SHIP on all 8 shots.
  Docs: docs/checkpoint-flags.md.
- 2026-12-30 — Round-12 follow-up (user: the rubber donut read as "the
  car is spinning on the road"; they wanted a HUD indicator, not a
  spin). The donut was not buggy — round 5 applies the smoothstep yaw
  AFTER setPose() zeroes the rotation — but it was misread, so it is
  gone. `penaltySpin` removed from game.js; `rubber.spinTurns` /
  `rubber.ack` replaced by `rubber.mark` (2.5 s). The catch-up now
  raises a top-centre HUD mark: a side-view car glyph tinted with the
  moved car's colour (the player's `options.carColor`, the AI
  `#3c7ad2`) beside the word "behind", hidden on any screen change and
  on dispose. Suite 211/211; smoke-headless green.

  First capture came back with the glyph INVISIBLE and the first judge
  correctly called it: a viewBox-only `<svg>` has no intrinsic size and
  collapsed to zero width inside the shrink-to-fit flex row (the mark
  measured 76 px wide, the text alone). Fixed with explicit width/height
  on the svg plus `flex: 0 0 auto` and a size in style.css; the wheels
  also gained a light outline, since #0c0f12 on the dark panel would not
  have read. Mark now measures 125x31 with a 34x17 glyph.

  tmp/r12-mark.mjs leaves the player idle so the AI outruns the 160 m
  limit and the rule trips for real: mark up in AI colour at top-centre,
  shot tmp/r12-mark-hud.jpg plus a 3x crop tmp/r12-mark-crop.jpg, hidden
  again once the window elapsed, no page errors. Fresh-eyes SHIP.

  FOUND WHILE PROVING, reported and NOT fixed: the catch-up ranks the
  wrong car on the first lap. track2's grid sits 11.1 m BEFORE the gate
  (tmp/r12-rank.mjs: progress 961.3 m of a 972.3 m lap, cp29 = the lap
  line = 0), so a car parked on the grid holds nearly the maximum
  progress and any car that has left the grid without completing a lap
  ranks BELOW it. The live run confirmed it — the AI was 160 m ahead and
  was teleported back as the "trailer", inverting the rule's own "the
  leading car is never punished" intent. A fix needs a race-position
  measure that survives the grid-before-gate offset: `laps * lapLen +
  progress`, provided the lap counter agrees on the gate.

- 2026-12-31 — Round-13 (user: a hilly gravel circuit to probe new engine
  aspects; refined to "modest hills first, iterate later", then redirected
  mid-task to fix a renderer artifact before shipping). track3 "Gravel
  Ridge" is in: a 206-cell connected ribbon, 802 m lap, generated by
  tools/make-track3.mjs (deterministic — re-running reproduces the json
  byte-identically) and selectable in Options. It drives better than both
  shipped tracks: 0.00% solid, 4.19% off-road against track1's 6.03% and
  track2's 17.57%, two laps in 90 s, no stuck frames.

  Two engine fixes fell out of building it.

  `isolatedPeaks` (tilemap.js) now rejects at load a surface cell that is
  elevated and strictly higher than every same-tile neighbour within
  LEVEL_JOIN. Such a cell has no gradient, so `rampAxis` bails,
  `blockKind` says box, and it renders flat at its own height while the
  wedges either side only reach the neighbours' heights — a cliff on each
  side and a ride-height step. The error names the cell and says to widen
  the summit to two cells.

  The visible artifact was the wedge HEAD. `wedgeSides` omitted the two
  faces ALONG the ramp axis, reasoning that the head always meets another
  block at a shared top edge; but `cornerHeights` drops the FOOT and
  keeps the head at full elevation, so a head facing bare ground was an
  open hole — the user's "end is missing plane closing end of wedge".
  tmp/t3-openfaces.mjs measured it: track1 0 wedges, track2 10 wedges /
  0 open, track3 52 wedges / 7 open (gaps to 3 m, all facing ground).
  `capN/capS/capE/capW` (blocks.js) close an omitted face from the
  neighbour's edge up to this cell's, and the `Math.min` clamp means a
  side emits only when it is the higher one — at most one cap per seam,
  so nothing doubles or z-fights. track2 is a perfect no-op (0 caps);
  track3 gains 24 (7 against ground, 17 small 0.25-0.5 m block steps).

  Two tests had encoded the bug and were updated: a lone 1x1 wedge now
  legitimately earns a head cap (36 -> 48 positions; the `ew` normal set
  gains 1,0,0), plus a regression test that a head against an EQUAL block
  is not capped. Suite 218/218; smoke-headless green; tmp/t3-render.mjs
  raced track3 headless to `finished` — 3 laps, max h 3.00 m, zero page
  errors.

  The judge's pre-fix "black slivers" were disproved, not the bug: the
  red/white rails are buildRails() and the dark rectangles buildShadow(),
  both intentional and both on shipped track2, and the slivers persisted
  with `gravel: []`. Docs: docs/block-tiles.md (Head cap).

- 2026-12-31 — Round-13 follow-up (user: "debug camera is not working for
  some reason, cannot check without it"; then "f3 triggers only in track2
  with bridge"). Not a track3 regression — the debug camera was never
  deck-independent. `LEVEL_JOIN` is 4 and track3 tops out at 3 m, so
  `deckBounds` returned null, `bridgePresets` came back empty, and
  `enable()` bailed at `if (!presets.length) return false`: no panel, no
  free-fly, and `?debug=1` never published `window.__speedwayDebug`.
  track1 was dead the same way; track2 was the only track that worked.

  `overviewPreset(track)` frames the whole grid from cols/rows/elev and is
  appended on every track, so a deck-less track still gets a starting
  viewpoint. Activation no longer depends on presets at all — free-fly
  needs none — and presets plus the parked camera are rebuilt when the
  track object changes, which also fixes stale viewpoints surviving a
  track switch.

  Suite 221/221 (+3 overview tests), smoke green, tmp/dbg-check.mjs arms
  the camera on all three tracks (track2 keeps 'crossing' as its default
  and gains an overview button; track1/track3 get overview only).
  tmp/dbg-capshot.mjs aims it at cell (37,28)'s capped 3 m head for
  low-angle proof; fresh-eyes SHIP on all three — no hole, no sliver, no
  z-fighting, clean base contact. Docs: docs/debug-camera.md.
