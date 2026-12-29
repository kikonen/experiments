# Two levels in one cell — the road under the bridge

Round 7. track2's ground road passes beneath the overpass deck; a car on
that road used to be drawn on top of the deck. A cell can now offer more
than one driveable height, and the driving chain follows the level the car
is really on.

## Track data

`under` (optional, sparse): `[{ "c": 23, "r": 26, "h": 0 }, ...]` — extra
levels a cell offers BENEATH its topmost one. Absent = one level per cell.
track2 marks the crossing: cols 22-25 x rows 26-27 at h 0. The two extra
columns beyond the deck defeat the bilinear bleed, so a ground car is not
lifted a cell before the deck edge.

## Surface API (`track/tilemap.js`)

- `elevAt` — unchanged: the topmost surface, bilinear.
- `surfacesAt(track, x, z)` — every available height, topmost first, then
  the marked lower levels of that cell.
- `surfaceNearest(track, x, z, h)` — the available height nearest `h`; a
  non-finite `h` (fresh car, reset) gives the topmost, i.e. `elevAt`.
  It is the ramp glide: only ramp cells ask it.
- `rideHeight(track, x, z, h)` — the height a body rides: a flat cell
  gives its own level plus any marked lower levels, a ramp cell glides
  via `surfaceNearest`.

Lower levels are flat nearest-cell values: a level under a deck has no ramp
of its own, it is reached from the road, not climbed.

## Driving chain

`vehicle.h` is the level the car rides. `game.js` resyncs it every physics
substep (`rideHeight` at the car's position), after collisions and
after every reset (`teleport` takes the layer to reset onto). Everything
that places a car vertically reads `v.h`: the car mesh, the camera aim,
smoke, sparks and fire.

A cell that offers no level within `LEVEL_JOIN` (4 m) of the car's own is
a wall: the collide gate refuses it — the deck's side face, or ground a
long way beneath the deck — so levels connect only through ramps.

Level gates read the car's level, not the terrain beneath it:

- `race.js` checkpoint capture: `|v.h - cp.h| < 3`.
- `ai/driver.js` waypoint capture and `syncTo`: the same, via `carLevel`.
- `path.js` `layerOK` (respawn snapping): a cell counts when it OFFERS the
  preferred level, so a grounded car is no longer pushed out from under a
  deck.

A non-finite `h` reads the first level (`rideHeight`) or the topmost.

## Rendering

`build.js` adds a ground quad per marked cell, but only where the topmost
sits more than 0.5 m above it — a marked cell whose topmost already equals
the lower height keeps its single quad instead of a z-fighting duplicate.
`tiles.js` `surfaceMaskAt` takes the cell's under list: a neighbour counts
as the same surface when it offers this cell's height, so the road reads
continuous beneath the deck instead of fading out.
`build.js` takes the ramp tilt from `tilemap.cellTilt`, so render and
physics cannot disagree about where a ramp is, and adds an embankment
skirt — a vertical face on every elevated down-step, ramp mouths left
open — so the wall the physics refuses is the wall you can see.

## Round 8 — flat ride, level walls, embankments

The bilinear resync lifted a car up the invisible slope the topmost
bleeds beside the deck — the AI's racing line met walls it could not see.
Riding is now flat: every cell gives the level the render draws there
(its own elevation, plus marked lower levels); only ramp cells glide.
track2 gained a checkpoint and its two flags at the south ramp mouth,
(23.5, 30.5) at h 3, where the racing line enters the deck.

## Not modelled (deliberately)

Physics stays 2D: no falling, no airtime. Levels connect only through
ramps; a step of `LEVEL_JOIN` or more is a wall, so the deck's sides are
embankments, not climbable slopes. Jumps and gaps are a later round.
