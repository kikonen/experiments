# Block tiles — solid per-cell geometry (round 10)

## Why

The elevated track is currently assembled from loose pieces: flat
planes (rotated per-instance for ramps), separate skirt planes for
drops, chevron/rail boxes, and under-quads for the tunnel. The
assembly leaks on every seam:

| reported defect | root cause |
| --- | --- |
| holes between ramp and neighbours | `cellTilt` puts a ramp edge at the *midpoint* between its centre and the flat neighbour's centre, while the neighbour draws its full tile at its own height (~1 m gap at the north foot, ~2.2 m at the south west mouth) |
| ramp tilted sideways | a two-gradient cell (e.g. (23,30): both sz and sx non-zero) is drawn as one rigid plane warped diagonally |
| ramp does not start at 0 | `cellTilt` returns null for elev 0, so the foot cell draws flat and the first tilted quad starts ~1 m up |
| slapped-on rectangles | chevrons tilt on one axis only and rails are axis-aligned boxes at cell-centre height — neither follows the tilted quad's second gradient; per-tile `TILE_Y` offsets add cm steps |
| terraces instead of ramps | `nbElev` refuses to continue a ribbon across \|Δelev\| >= LEVEL_JOIN, so both cells draw flat and a vertical skirt drops between them |
| tunnel has no side walls | only a flat ground quad exists under the deck; deck quads are +Y-only so the slab is invisible from below; no walls, no ceiling |

## Model — one height function, closed blocks per cell

`cornerHeights(track, col, row)` becomes the single source of truth
for physics and mesh. Each elevated cell becomes a closed prism:

- **box** — flat elevated cell: sides from y=0 to the cell elev, top
  at the cell elev.
- **wedge** — ramp cell: top is a plane from the entry-edge height to
  the exit-edge height along ONE axis (`rampAxis` = the dominant
  neighbour gradient); the cross edges stay at the cell's own elev;
  the foot edge sits at the ground (or a continuing same-tile
  neighbour's height, round 11). Vertices carry the heights — no rigid
  plane rotation, so no warping and no seam gaps.
- **tunnel** — deck cell with `under`: deck top at the cell elev, a
  corridor cut through it along the road axis (width = the road cell,
  ceiling at `CORRIDOR_H` = 4 m): two side walls y 0→CORRIDOR_H, a
  ceiling face, outer sides down to y=0 with the mouths left open
  (the round-9 underpass rule).

## Round 11 refinements

- **Tunnel interior skip** — a wall/outer-side pair is skipped when
  the neighbour across that flank is another tunnel cell: the corridor
  continues through it, and a face there stood in the middle of the
  passage (the phantom wall).
- **Mouth lintels** — the open mouth faces gain a lintel band from
  CORRIDOR_H up to the corner heights, so the deck slab reads solid at
  the opening instead of showing its unlit underside. A lintel is
  skipped where the neighbour across the mouth is a tunnel (complex
  interior) or a box (its own side already closes that plane).
- **Foot rule** — a wedge's foot edge drops to the neighbour's height
  only when a same-tile road neighbour within LEVEL_JOIN continues the
  surface (`footElev` in tilemap.js); against anything else it drops to
  the ground, so a foot never stalls as a flat plateau above a lower
  surface.
- **Head cap** — a wedge omits the two faces ALONG its ramp axis, which
  is watertight only while the head butts into a block; against bare
  ground that face is an open hole. `capN/capS/capE/capW` (blocks.js)
  close it from the neighbour's edge up to this cell's height, and stay
  silent when the seam is already closed — the `Math.min` clamp means a
  seam gains at most one cap, so nothing doubles or z-fights.
- **Data** — the south approach mirrors the north: (24,30) is a road
  wedge, not elevated grass; cols 23-24 share every seam.

Adjacent blocks share exact corner positions → watertight, no seam
holes. Plain ground cells (elev 0, no under) stay the existing ground
plane; blocks replace the skirt / deck-quad / ramp-quad / under-quad
pieces only.

## Interface (tilemap.js)

```js
// corner order NW, NE, SE, SW; world x = col*ts, z = row*ts (north = -Z)
cornerHeights(track, col, row) -> [nw, ne, se, sw] | null // m; null = plain ground
rampAxis(track, col, row)      -> 'ns' | 'ew' | null      // dominant gradient axis
blockKind(track, col, row)     -> 'box' | 'wedge' | 'tunnel' | null
CORRIDOR_H = 4
```

`rideHeight` rides `topAt`, the same corner heights the mesh draws from,
so the car and the mesh can never disagree. `cellTilt`'s midpoint edge
formula is legacy (kept as a tested export); `surfaceNearest` is
superseded by `rideHeight`.

## What it replaces

- `buildCliffs` skirts → block sides.
- tilted ramp-plane InstancedMesh → wedge tops (same masked-surface
  textures, per-vertex heights).
- `buildUnderQuads` → tunnel block (the floor quad is kept).
- chevrons lie on the wedge top with BOTH gradients; rails stay on
  flat deck edges only.

## Data (track2.json audit)

- Normalise the south approach to mirror the north: symmetric wedge
  ramps on cols 23-24, no grass shoulder terrace inside the ramp
  zone.
- Keep every ramp cell single-axis; derive `rampAxis` from the elev
  grid and reject/split two-gradient cells.

## Work + tests

- W1 tilemap: `cornerHeights`/`rampAxis`/`blockKind` + `rideHeight`
  sync + unit tests.
- W2 blocks.js: merged-geometry generator (box/wedge/tunnel, one
  BufferGeometry per material) + unit tests.
- Integration (main): build.js swaps the old paths out.
- Proof: suite green, smoke-headless, frozen deck-render /
  under-render assertions rewritten to the block model, CDP shots +
  style judge.
