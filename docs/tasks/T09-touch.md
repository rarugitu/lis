# T09: iPad touch controls and tap-to-move

**Milestone:** M1 · **Depends on:** T07 · **PRD:** §5, D8, D13

## Goal

A child plays the whole game on an iPad with fingers only: a direction wheel, three buttons, and tap-to-move. No
virtual stick.

## Scope

- **Tablet detection and layout** from Żaba (`src/input/touch.ts`): iPad (Safari reports a Mac with touch) and
  tablets with a shorter side of at least 600 CSS px. `?touch` forces the controls on any device.
- **Direction wheel** (left thumb), ported from Żaba: four quarters with arrows; near a boundary both quarters light
  and the fox runs diagonally; sliding changes direction.
- **Buttons** (right thumb): a big pounce button (also "give" at the gate), smaller release-one-hen and look-in-sack
  buttons, and pause at the top right. Pictures only (placeholders until T12).
- **Tap-to-move:**
  - A tap on the ground (outside the controls) makes the fox run there along a path around obstacles: A* on the
    collision grid, 8 neighbours, no cutting corners past blocking tiles.
  - A tap on a hen (generous hit area) makes the fox chase it, re-planning every 0.25 s, and pounce by itself when the
    hen is in pounce range.
  - A tap on the coop gate takes the fox there; the give prompt then works as usual.
  - Touching the wheel cancels a tap-to-move run.
  - Taps go through the screen → ground inverse projection from T03.
- No system pop-ups on a long press, no double-tap zoom, no text selection (CSS and event handling as in Żaba).
- Touch input feeds the same `PlayerInput` as the controller; a controller press hides the touch controls' emphasis,
  as in Żaba.

## Reuse from Żaba

`src/input/touch.ts`, `src/render/touch.ts`, `tests/unit/touch.test.ts`, `tests/e2e/ipad.spec.ts`.

## Acceptance criteria

- [ ] On an iPad 10th gen (or Playwright's iPad emulation) a full task can be played by touch only.
- [ ] A tap anywhere reachable gets the fox there without getting stuck; an unreachable tap goes to the nearest
      reachable tile.
- [ ] A tapped hen is chased and caught without pressing pounce.
- [ ] Long press and double tap do nothing at the system level.

## Tests

Port `tests/unit/touch.test.ts` (wheel directions, layout), add `tests/unit/path.test.ts` (A*, corners, unreachable
targets), and port `tests/e2e/ipad.spec.ts` with a tap-to-move run and a tapped hen being caught.
