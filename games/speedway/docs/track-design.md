# Track-design brief — "making the square memorable"

Source: director agent pass (R6), 2026-12-27, answering the user brief:
"this test track is pretty is just square and thus a bit boring. Tracks
could also go over track, to make driving a bit more interesting."

Status: design input — concept decision pending (director recommends B).
Build target: a post-round-5 batch, data + ~180 lines of renderer work.

## 0. The current track, rendered

road `#`, dirt `.`, sand `:`, water `~`, rock `R`, grass ` ` (48x36):

```
RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR
R                                              R
R                                              R
R                                              R
R                                              R
R                                              R
R     ::..................................     R
R     ::..................................     R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::            :::::::            ##      R
R     ::            :::::::            ##      R
R     ::            :::::::            ##      R
R     ::            :::::::            ##      R
R     ::            :::::::            ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##      R
R     ::                               ##~~~~~~R
R     ::                               ##~~~~~~R
R     ::                               ##~~~~~~R
R     ::       ####                    ##~~~~~~R
R     ################    ###############~~~~~~R
R     #########    ######################~~~~~~R
R                     ####               ~~~~~~R
R                                        ~~~~~~R
R                                        ~~~~~~R
R                                              R
RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR
```

Diagnosis: a rounded rectangle. Every corner is the same 90°, dirt run
along the top, sand island floats unused in the infield, water is a dead
rectangle, and the start straight is a zigzag notch. No elevation, no
landmarks, no risk/reward decisions. The user is right.

## 1. Three concepts

### A — "Kettle" (data-only upgrade, no renderer change — the safe floor)

Half-scale sketch (`#` road, `~` water, `:` sand):

```
      #######
     ##     ###
    ##         ##
   ##    ~~     ##
   #    ~~~~    ##
   #    ~~~~     #
   ##         #  #
    ##       #   #
     ###   ##    #
       #####  #  #
           #     #
       #####      #
      ##    #######
      #
      ####
```

Grammar: one long start straight → left kicker → double-apex esses →
4-tile-radius sweeper → short left hairpin → back straight with a 1-cell
pinch → right-hander home. Staircase diagonals (earlier pass option (a))
replace 90° corners; the per-mask grass-bite system already rounds them
for free. Hazard: water lake pulled into the chicane apex so the fast
line brushes it. Fun: rhythm changes every 2 s; the pinch is a deliberate
"lift or grip" moment. No elevation — a weekend of data work, but it
still reads as "a loop".

### B — "Overpass Eight" (∞-loop, one track-over-track crossing — RECOMMENDED)

```
   ##
  #  ####              H H
  #       #             H H  ###########
  #       #             H H #         ###
  #       #      (lake) H H #          ##
  #       #########     H H##          ##
  #                #    ####           ##
  ##               #       #           ##
   ##              #       #    ####   ##
     ###############       #   #  #####
                     ~~~~~~#  ##
     ######################XXXX#   <- deck over trunk at cols 23-24
     #  start straight       XX#  ##
     #                      #X###
     #########################
```

One continuous ribbon in the shape of ∞: left lobe, right lobe, and the
two trunks cross at exactly one plan-view point, resolved by the
north–south deck passing **over** the east–west trunk at h = 6 m.
Grammar: long right sweeper feeding straight into the flyover ramp, two
180° hairpins (one per lobe), one left kicker, two 1-cell pinches,
straights of three different lengths. Elevation moment: the entire lap's
centerpiece — ramp, bridge, drop. Landmarks: the bridge itself, a lake
in the left infield you look DOWN onto from the deck, tyre-wall hairpin
bowls. Fun: under the bridge the rival is physically beneath you (or
above); the ramp is a commitment (no braking mid-deck); hairpins punish
the greedy line the bridge rewards. Passing zones: the two pinches and
hairpin exits.

### C — "Twin Trunks" (flyover racing a ground route, side by side)

The return straight exists twice: a ground road hugging the south edge
and a 6 m deck one cell inboard, merging at both ends. The deck is the
blind fast line (rails hide the merge, camera shadow betrays you); the
ground road is the safe visible line. Corner grammar same as A. Cheapest
elevation win and **zero** plan-view overlap (no checkpoint ambiguity
at all), but it never literally goes *over* track and the two ribbons
eat map width. Good second track; weaker first impression than B.

## 2. Recommended: "Overpass Eight" in tile coordinates

48×36 grid, tile = 8 m, road bands 2 cells (16 m) wide unless noted.
Deck height h = 6 m. Tile coords (col, row), row 0 top. One lap,
clockwise-ish:

| # | segment | tiles | notes |
|---|---------|-------|-------|
| 1 | start straight | rows 30–31, cols 7–18 | start (8, 30.5) hdg 0; gate prop col 9 |
| 2 | T1 long right sweeper | cols 18–24, rows 25–31 | +x → north; sand trap cols 20–23, rows 23–25 outside |
| 3 | south ramp | cols 23–24, rows 29–31 | h 0→6, chevron texture; sweeper flows straight into it |
| 4 | deck plateau (THE crossing) | cols 23–24, rows 22–28, h 6 | passes over the lower trunk at rows 26–27 |
| 5 | north ramp | cols 23–24, rows 18–21 | h 6→0 |
| 6 | T2 right 90° kicker | cols 22–26, rows 14–18 | kerbed inside |
| 7 | top straight | rows 14–15, cols 25–36 | full-throttle, houses on the far side |
| 8 | T3 right 90° | cols 35–38, rows 14–18 | |
| 9 | right-lobe straight | cols 36–37, rows 18–24 | |
| 10 | T4 hairpin 180° right | cols 33–39, rows 24–29 | tyre-wall bowl inside (cols 34–36, rows 26–27), sand run-off exit |
| 11 | return trunk, LOWER deck | rows 26–27, cols 13–36 | −x; **under the plateau at cols 23–24**; 1-cell pinch cols 17–18 (row 27 only) |
| 12 | T5 right 90° | cols 11–14, rows 22–27 | |
| 13 | left-lobe north straight | cols 11–12, rows 12–22 | |
| 14 | T6 left 90° kicker | cols 9–12, rows 8–13 | |
| 15 | top-left straight | rows 8–9, cols 5–11 | |
| 16 | T7 hairpin 180° left | cols 2–7, rows 8–13 | tightest corner on the track; tyre wall + sand |
| 17 | west straight | cols 3–4, rows 14–24 | 1-cell wide (col 3 only) at rows 18–20 |
| 18 | T8 left home | cols 3–8, rows 24–29 | lands on the start straight |

Water: lake cols 15–20, rows 18–23 (infield, visible from the deck — a
look-down landmark; seals the T5/T6 cut zone). Checkpoints: ~28 dense
on-road CPs; the 4 on the deck and ramps (rows 19–28 on cols 23–24)
carry `"h": 6`, everything else defaults 0.

Visual language for the two levels (top-down readable, C64-bold):

- Deck cells: same road texture, instanced at y = h; ramp cells as
  tilted quads with yellow chevron strips pointing uphill.
- Deck edge rails: auto-derived from the elevation boundary (elev > 0
  next to elev = 0) — instanced red/white boxes. Not a new prop id;
  JSON stays clean.
- Shadow: one translucent dark quad (opacity ~0.35) at y ≈ 0.05 under
  the plateau footprint, offset ~1 m along the sun direction (sun at
  (60,120,40)). This single cue sells height more than anything else
  from a tilted top-down camera.
- Camera: add carY to the aim point (game.js camera block) so climbing
  the ramp visibly pitches the world down; the two-car midpoint framing
  already exists.
- Flags/gate/props sample their cell height so pennants on the deck
  wave at 6 m.

## 3. Elevation approach, ranked

**(i) 2D layer fudge — RECOMMEND.** Physics, collision and AI stay
exactly 2D; only rendering, car-mesh Y, camera Y, and checkpoint
disambiguation learn about a height lookup.

- Schema: optional `"elev": number[rows*cols]` in the track JSON (metres;
  0 = ground), validated in `loadTrack`; helper `elevAt(track, wx, wz)`
  in tilemap.js (bilinear so the car rides ramps smoothly). Absent array
  = all zeros = every existing track untouched.
- Render touch points (build.js/tiles.js): road masked-buckets lift by
  elev; `surfaceMaskAt` must treat a neighbour at a different elev as
  NOT same-id (deck seam against ramp); ramp cells get tilt via one
  instanced mesh per orientation (here only N–S ramps → 2 meshes);
  rails + shadow quads as above; `propMatrices` in build.js and props.js
  take y = elevAt.
- Physics/AI: `gripAt`, `solidAt`, `wallHit`, `stepVehicle` — untouched.
  Car visual Y is one line in game.js; particles emit at wheel Y.
- Checkpoint disambiguation at the crossing: driver.js's capture loop
  plus race.js's player CP logic and `syncTo` get a layer gate: capture
  only if `|elevAt(car) − (cp.h || 0)| < 3`. Sequential rings already do
  90% of this job; the gate kills the residual plan-view overlap.
  `path.js` `pair()`/`roadSnap` take optional h to prefer a
  matching-level respawn slot.
- Cost: ~150 lines in build.js, ~30 spread across tilemap/driver/race/
  path. Limits: flat decks only (no crests/jumps), one crossing per
  track is comfortable.

**(ii) Real per-cell Y everywhere.** Ascending cells with the car
following tile slopes gives crests, jumps and a real heightmap story.
Needs tilted quads as a first-class citizen, per-cell edge collision
becomes weird (car visually drives off a raised lip with no physics
event), and AI `cornerReach` still ignores slope. ~2–3× cost of (i) for
marginal lap-feel gain on this physics model. Revisit only if we ever
add jumps.

**(iii) Ribbon mesh with elevation.** Continuous spline road with
per-vertex Y. Breaks the per-mask instancing economy AND the "track =
JSON tilemap, editor-ready" contract in docs/plan.md. Revisit when the
level editor lands with free-form splines, or when the game graduates
from tile loops to arcade 3D circuits. Parked, correctly.

## 4. Compatibility + migration

- **CPs/flags on a crossing:** solved by the optional `cp.h` layer gate
  above; flag props need the same y source as the deck (one `elevAt`
  call site in props.js/build.js).
- **AI pure pursuit:** the ring is unchanged and 2D, but two real
  hazards: (a) wobble (up to 10 m × difficulty error) can push the AI's
  *visual* car off the deck edge — keep the plateau visually 3 cells
  wide or clamp wobble to deck half-width on elev > 0 cells; (b) the
  dodge system's `solidNear` probes are 2D — a tree under the plateau
  reads as a blocker to a car ON the deck. Simplest fix is the placement
  rule below (no props under decks), not a y-aware probe.
- **Props under elevated road:** rule — a prop's y = elevAt(its cell);
  props are FORBIDDEN under the plateau footprint, and forbidden within
  `PROP_RADIUS + 2 m` of a road cell on a different level. One new
  assertion in props-placement.test.js kills the whole failure class.
- **Respawns:** `roadSnap` under the deck lands on the lower trunk
  (h = 0) — acceptable default; `pair()` h-preference makes deck crashes
  reset on the deck.
- **New/updated tests:** tilemap (elev validation + elevAt),
  road-variants (mask seam across differing elev), a deck-render case
  under the three-stub (instance y == h), props-placement (under-deck +
  cross-level clearance), path (h-preferred snap), race/ai (CP h-gate:
  a car on the trunk within 8 m plan-view of a deck CP is NOT captured;
  full AI lap on the new track).
- **Expected pain:** 2–3 rounds of "prop landed on the new road" —
  flags marching to the wrong deck at the crossing, a house clipping the
  ramp, a tree trunk poking through the plateau — then the clearance
  test ends it.

## 5. Verdict

Build concept B, "Overpass Eight", on approach (i): a ∞-loop with one
bridge crossing, two hairpins, a sweeper-fed flyover and two 1-cell
pinches. It answers the brief literally — the track genuinely goes over
itself at the one place players will brake-test their nerve — while
every lap feature (hairpin bowls, lake look-down, ramp chevrons, shadow
gap) is a memory hook the square lacks. The 2D-layer-fudge keeps
physics, AI and the JSON contract untouched for ~180 lines of mostly-
renderer work, so iteration speed survives intact. Concept A remains the
zero-risk fallback and C the cheap follow-up second track. The optional
`elev` array is the only schema change, defaults to all-zeros, and every
existing track and test keeps passing on day one.