# T05: Hens

**Milestone:** M1 · **Depends on:** T04 · **PRD:** §3.3 (including its diagram), §3.7

## Goal

Free hens that peck, notice the fox, flee, tire, hide, and always end up catchable.

## Scope

- Hen entity in `src/sim/` with the states from the §3.3 diagram: `peck`, `alert`, `flee`, `tired`, `hide`, plus
  `released` (flees for 2 s, then pecks). Being caught is handled in T06.
- **Peck:** wanders slowly between nearby walkable tiles and pecks.
- **Alert:** the fox comes within `hen_alert_radius` (4 tiles): the hen freezes briefly with a "!" (event for the
  renderer).
- **Flee:** runs away from the fox in a zigzag at `hen_flee_speed` (80% of the fox's empty-sack speed), avoiding
  blocking tiles and not running into corners when another way is open. After `hen_flee_time` (3 s) it tires.
- **Tired:** sits and pants for `hen_tired_time` (3 s), then pecks again. A tired hen does not flee.
- **Hide:** a fleeing hen that passes within a short distance of a cover tile (bush, wheat) may duck in. It stays
  until the fox is beyond the alert radius for a moment, then pecks. A hidden hen can still be caught (T06).
- **Population:** keep at least `hens_free` (15) free hens on the map. New hens wander in from a hen entry edge tile
  far from the fox (at least 12 tiles, so out of view).
- Hens never overlap each other or the fox, and never leave walkable ground.
- **Render:** placeholder hens (small white shapes with a "!" above when alert, a different look when tired or
  hiding), depth-sorted with everything else. Pounce assist from T04 now gets the real hen list.

## Reuse from Żaba

Critter wandering and fleeing patterns in `src/sim/world.ts` (bugs, hedgehog), `src/sim/rng.ts`.

## Acceptance criteria

- [ ] Every flee ends in `tired` within `hen_flee_time` plus one second; no hen flees forever.
- [ ] A hen never moves faster than 80% of the fox's empty-sack speed.
- [ ] A hen in `tired` stays put for `hen_tired_time`.
- [ ] Hidden hens come out after the fox leaves; they are drawn with only the head showing (placeholder).
- [ ] The free-hen count is back to 15 within 10 s after hens are removed.
- [ ] Same seed, same inputs → same hen positions (determinism test).

## Tests

`tests/unit/hens.test.ts`: each transition in the §3.3 diagram, speed cap, flee ends, hiding, population top-up,
determinism.
