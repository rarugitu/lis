# T02: Input layer: controller and keyboard

**Milestone:** M0 · **Depends on:** T01 · **PRD:** §5

## Goal

One `PlayerInput` per simulation tick from a PS5 DualSense (or any standard controller) or the keyboard, plus menu
navigation. Touch comes in T09.

## Scope

- `src/sim/types.ts`: `PlayerInput { mx, my, pounce, release, sack, back, pause, any }`. Movement is analog and
  already dead-zoned (at least 0.25); button fields mean "pressed this tick".
- `src/input/profiles.ts` and `src/input/input.ts` ported from Żaba, cut down to **one player**:
  - Movement: left stick, right stick and D-pad (§5 "no dead buttons").
  - Pounce: South (✕) and every shoulder button and trigger (L1, R1, L2, R2).
  - Release one hen: West (□). Look in sack: North (△). Back: East (○). Pause: Start (Options).
  - Keyboard: WASD or arrows move, Space pounces, E releases, Q opens the sack, Esc pauses or goes back.
  - The first controller or key that presses a button becomes the player's input; a second device can take over at
    any time (one fox, whoever presses).
- Presses are buffered until the next simulation step consumes them, so nothing is lost on 120 Hz screens.
- Controller family detection (PlayStation, Xbox, Nintendo, generic) for button prompts later.
- Soft rumble helper (`rumble('catch')`) where the browser supports it, off when a setting says so.
- `?padtest` page from Żaba, for troubleshooting controllers.
- Menu input: stick or D-pad to move, South to confirm, East to go back; arrows, Enter, Esc on the keyboard.

## Reuse from Żaba

`src/input/profiles.ts`, `src/input/input.ts`, `src/app/padtest.ts`, `tests/unit/input.test.ts`,
`tests/e2e/fakepad.ts`. Drop multi-player slots, keyboard scheme 2 and the frog actions.

## Acceptance criteria

- [ ] With a DualSense over Bluetooth or USB, every button and stick in the §5 table maps as listed.
- [x] Holding a direction on any stick or the D-pad gives a unit-length move vector in 8+ directions.
- [x] A press shorter than one rendered frame is still seen by the next simulation tick.
- [x] Stick drift under the dead zone never moves the fox and never counts as `any`.
- [x] The Home/PS button is never needed.

## Tests

Port `tests/unit/input.test.ts` (dead zone, edges, buffering, profiles, families) and add tests for the Lis button
map and the keyboard scheme. Use Żaba's `fakepad.ts` in a small e2e test that a fake pad's South press reaches
`PlayerInput.pounce`.
