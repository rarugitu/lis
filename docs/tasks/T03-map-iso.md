# T03: Farm map and isometric renderer

**Milestone:** M0 · **Depends on:** T01 · **PRD:** §4, §7 (isometric model)

## Goal

The farm map as data, drawn in 2:1 isometric with placeholder shapes, with a camera that can follow a point.

## Scope

- **Map format** (`src/sim/map.ts`, `src/data/farm.ts`): a text layout, one character per tile, about 48×48, as in
  Żaba's `src/data/meadow.ts`. A legend comment at the top. Tile kinds cover the §4 zones: grass, path, farm yard,
  wheat (tall cover), bush (cover), orchard tree, forest edge (blocks), pond water (blocks), fence (blocks), fence
  gap, farmhouse and coop (block), the coop gate spot, the farmer's spot, the fox's start, flowers and rocks.
- `parseMap()` returns ground, a collision grid, cover tiles (where hens hide), and named spots (gate, farmer, start,
  hen entry edges). `validateMap()` checks: closed border, every walkable tile reachable from the start (flood
  fill), the gate reachable, at least 15 hen spawn tiles out of sight of the farm.
- **Projection** (`src/render/iso.ts`): ground tile (x, y) → screen pixel for 32×16 diamonds, the inverse
  (screen → ground, needed by tap-to-move in T09), and a depth key so things further down the screen draw in front.
  Height `z` lifts sprites up the screen.
- **Camera:** follows a target smoothly, looks a little ahead in the direction of travel, and never shows past the map
  edge. Works with any picture size from T01's scaling.
- **Placeholder renderer** (`FarmScene`): a coloured diamond per ground tile, simple boxes for blocking props with
  correct depth order, and a debug overlay with `?debug` (tile coordinates, collision, cover, spots).
- Until the fox exists (T04), the arrow keys pan the camera in `?debug`.

## Reuse from Żaba

`src/sim/map.ts` (parser and validation pattern), `src/data/meadow.ts` (layout style), `tests/unit/map.test.ts`.

## Acceptance criteria

- [x] The farm layout passes `validateMap()`, and a unit test runs it.
- [x] Ground → screen → ground round-trips within 0.01 tiles across the map.
- [x] Depth order is correct for a box in front of and behind another (unit test on the depth key).
- [x] The camera clamps at all four map edges at 480×270 and at the iPad's 4:3 picture.
- [x] `?debug` shows the overlay; without it, nothing debug is drawn.

## Tests

`tests/unit/map.test.ts` (parse, validate, reachability), `tests/unit/iso.test.ts` (projection, inverse, depth,
camera clamping).
