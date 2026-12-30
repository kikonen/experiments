# Checkpoint flags & the lap line

How the flag pairs in `track2.json` are placed, and why the lap line is
the goal gate.

## What a flag is

- A `props` entry with `tile: 16` — `flag`, a 2.6 m pole plus pennant
  (`tiledefs.js:33`, `props.js:59-60`).
- **Not solid.** `PROP_RADIUS` (`tilemap.js:5-9`) has no entry for 16 and
  the tile def carries no `solid`, so cars drive straight through.
- **Pairing is implicit and positional**: `cp = Math.floor(flags.length / 2)`
  (`props.js:188`) — pair *k* belongs to checkpoint *k*. Array order must
  match cp order; there is no data link between a pair and its cp.
- A registered cp flashes its pair for 0.9 s (`CP_FLASH` in `game.js`)
  through `sceneryUpdate(t, hiddenCps)`.

## Placement rules

1. **Base = `topAt(x, z)`** — the surface the render actually draws: the
   cell's flat level on a box cell, the sloped wedge quad on a ramp cell.
   Two wrong answers lived here before. `elevAt` is a bilinear blend that
   bled a neighbour's height across the cell boundary and buried the deck
   poles; `cellElev` is flat everywhere, which left the ramp poles hanging
   up to 1.5 m over the wedge they stand on.
2. **On the ground**, stand the pair on the bisector of the arrival and
   departure directions, offset `min(run, 1) + m` from the cp with
   `m ≈ 0.3` tiles, sliding tangentially when the bisector lands on-road.
3. **Off-road and off-solid** — except on the deck, where every road is
   two tiles wide and has no shoulder. Deck poles hug the edge: world
   x 185 / 199 (tile 23.125 / 24.875), 1 m inside the 184-200 deck and
   clear of the guardrail standing on the edge itself. Mid-tile
   (188 / 196) leaves the pole in the middle of the driving lane.
4. Keep ≥ 1.2 m clearance from other props (a fence counts as a ±4 m
   segment) and the pair midpoint within 0.5 tiles of its cp.

## The lap line

- The lap fires at the **last** checkpoint, so the last cp *is* the goal
  gate: cp29 at tile (9.5, 30.5), whose posts stand at world
  z 236.5 / 251.5. Its flag pair straddles the road at z 238.4 / 257.6.
- `path.progress(x, z)` returns arc metres **from that line**. `project()`
  's `s` counts from cp0 and inverts ranking just after the gate, which
  is what made the old gap rule name the leader as the slower car.
- Consecutive cps must stay further apart than 2 × `CP_RADIUS` (16 m) or
  one capture skips the next.

## Gotchas

- `track2.json` has **mixed line endings** (33 CRLF lines among LF).
  Never normalise the whole file — a patch tool will silently rewrite
  every ending, so check `git diff --stat` after touching it.
- A pole standing on the road surface is correct, not a bug: flags are
  scenery.
- Data edits are worth checking with a placement script before commit;
  `tmp/r12-place.mjs` (gitignored) re-derives every pair and reports the
  worst `|base - cellElev|` and the road-edge distances.
