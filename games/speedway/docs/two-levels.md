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

Lower levels are flat nearest-cell values: a level under a deck has no ramp
of its own, it is reached from the road, not climbed.

## Driving chain

`vehicle.h` is the level the car rides. `game.js` resyncs it every physics
substep (`surfaceNearest` at the car's position), after collisions and
after every reset (`teleport` takes the layer to reset onto). Everything
that places a car vertically reads `v.h`: the car mesh, the camera aim,
smoke, sparks and fire.

Level gates read the car's level, not the terrain beneath it:

- `race.js` checkpoint capture: `|v.h - cp.h| < 3`.
- `ai/driver.js` waypoint capture and `syncTo`: the same, via `carLevel`.
- `path.js` `layerOK` (respawn snapping): a cell counts when it OFFERS the
  preferred level, so a grounded car is no longer pushed out from under a
  deck.

A car without `h` (node tests, older callers) falls back to `elevAt`.

## Rendering

`build.js` adds a ground quad per marked cell, but only where the topmost
sits more than 0.5 m above it — a marked cell whose topmost already equals
the lower height keeps its single quad instead of a z-fighting duplicate.
`tiles.js` `surfaceMaskAt` takes the cell's under list: a neighbour counts
as the same surface when it offers this cell's height, so the road reads
continuous beneath the deck instead of fading out.

## Not modelled (deliberately)

Physics stays 2D: no falling, no airtime, no ramp between levels. The
deck's sides remain bilinear slopes a car can climb, as before. Jumps and
gaps are a later round.
