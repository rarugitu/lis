# T04: Fox movement and pounce

**Milestone:** M1 · **Depends on:** T02, T03 · **PRD:** §3.2, §3.7

## Goal

A fox that runs around the farm with the controller or keyboard, slides along obstacles and pounces, drawn as a
placeholder shape with a shadow.

## Scope

- `src/sim/tuning.ts`: every §3.7 parameter under its PRD name (`fox_speed`, `sack_slowdown`, `pounce_range`,
  `pounce_assist`, …), plus the tick helper `s()` from Żaba. Later tasks add their values here.
- `src/sim/world.ts`: a `World` with `tick(input: PlayerInput)` at a fixed 60 Hz, seeded RNG (`src/sim/rng.ts` from
  Żaba), and an event list for sound and effects (`WorldEvent`).
- **Movement:** screen-relative input. Stick up moves the fox up the screen, which on the ground grid is the (-1, -1)
  diagonal; convert in one function with a unit test. 8 facing directions. Speed `fox_speed` (4 tiles/s), reduced by
  `sack_slowdown` per hen carried (the hen count is 0 until T06; take it as a parameter).
- **Collision:** the fox is a small circle on the ground grid. It slides along blocking tiles instead of stopping
  dead (§3.2.5) and can never get stuck.
- **Pounce:** the pounce button starts a leap of `pounce_range` (1.5 tiles) in the facing direction with a height arc
  (`z`). Aim assist: if a free hen is within `pounce_assist` (±45°, 2 tiles), the leap bends toward the nearest one.
  The hen list is empty until T05; the assist takes it as input. A landing on nothing plays the 0.3 s head-shake
  (state `shake`), then control returns. A pounce pressed during a pounce or shake is remembered and starts on
  landing.
- **Render:** a placeholder fox (an orange shape with a facing mark and a ground shadow that shrinks with `z`), drawn
  with correct depth. The camera from T03 follows the fox.

## Reuse from Żaba

`src/sim/world.ts` structure (tick, events), `src/sim/rng.ts`, `src/sim/tuning.ts` style, `tests/unit/helpers.ts`,
the frog's leap arc and landing check in `src/sim/world.ts`.

## Acceptance criteria

- [x] The fox runs at 4 tiles/s empty and at 4 × (1 − 0.025n) tiles/s with n hens, never below 75%.
- [x] Pushing diagonally into a wall slides along it.
- [x] A 10,000-tick random-input fuzz test never leaves the fox inside a blocking tile or stuck in place.
- [x] Pounce assist picks the nearest hen inside the cone and ignores hens outside it (unit test).
- [x] Pounce and shake timings match tuning; a buffered press starts on landing.

## Tests

`tests/unit/fox.test.ts`: input conversion, speed and slowdown, sliding, fuzz, pounce arc, assist geometry, buffering.
