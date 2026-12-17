# T06: Catching and the sack

**Milestone:** M1 · **Depends on:** T05 · **PRD:** §3.2, §3.4, §3.7

## Goal

The fox catches hens into a sack it carries, can let one hen out at a time, and can look inside.

## Scope

- **Catch:** a pounce that lands on or next to a free hen (including a hidden one) catches it: the hen leaves the map,
  the sack count goes up, and a `catch` event fires (cluck, feathers, rumble later).
- **Sack:** appears with the first hen and disappears when empty. It holds up to `sack_capacity` (12). The renderer
  gets a size stage: 1–4, 5–8, 9–12 hens.
- **Full sack:** a pounce still happens, but the hen bounces off and stays free; a `sack-full` event fires. Nothing
  is lost.
- **Release one hen:** the release button lets exactly one hen out next to the fox, at most one per
  `release_cooldown` (0.4 s). The hen starts in `released` (T05).
- **Look in the sack:** the sack button opens a sack view and freezes the world (no ticks for fox or hens). Any
  button closes it. The view's layout per counting level is T08's job; here, show hens as a placeholder row.
- The fox's speed now uses the real hen count (T04 slowdown).

## Reuse from Żaba

The frog's tongue catch with generous aim in `src/sim/world.ts` (AC-01, AC-02) as the model for "caught at least 9 of
10 times".

## Acceptance criteria

- [x] A hen inside the assist cone and range is caught in at least 9 of 10 pounces (randomized test, 1,000 tries).
- [x] The sack never holds more than 12; a pounce on a full sack leaves the hen free and fires `sack-full`.
- [x] Mashing release for 2 s lets out at most 5 hens (one per 0.4 s).
- [x] While the sack view is open, no hen or fox moves; closing it resumes exactly where it stopped.
- [x] The sack's size stage changes at 5 and 9 hens and it disappears at 0.

## Tests

`tests/unit/sack.test.ts`: catch rate, hidden-hen catch, capacity, cooldown, freeze, size stages, released hen state.
