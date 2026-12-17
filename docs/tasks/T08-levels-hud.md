# T08: Counting levels and HUD

**Milestone:** M1 · **Depends on:** T07 · **PRD:** §3.1, §3.4, §4 (never lost), §6, D9

## Goal

The three counting levels change what the child sees, and the HUD makes sure the child is never lost. Placeholder
visuals; T12 draws the real ones.

## Scope

- **Corner task board:** always visible during the hunt. Levels 1 and 2: digit and N dots in a ten-frame. Level 3:
  digit only.
- **Level 1 live ten-frame:** N slots in the corner fill with each catch; hens beyond N appear beside it.
- **Sack view** (T06) by level: levels 1 and 2 show the hens in a tidy ten-frame (rows of five, a third row for
  11–12) and fire `count` events one by one when opened (voice hook for T14); level 3 shows them in a jumble with no
  count.
- **Wrong delivery feedback** by level: levels 1 and 2 show the difference as hen icons with a minus or plus sign;
  level 3 only marks "too many" or "too few".
- **Level-up suggestion:** after 3 exact first-try deliveries in a row, raise a flag the parent screen can show
  (T15). Never change the level automatically.
- **Never lost** (§4): small icons at the screen edge pointing to the nearest 3 free hens off screen; a house icon
  pointing to the farm while the sack holds any hen; an outline for the fox, and for hens near it, when something
  hides them.
- Put the level rules in pure functions in `src/sim/` (what to show for a level and state) so they are unit-tested
  without Phaser.

## Acceptance criteria

- [ ] Each row of the §6 counting-levels table is visible on screen at its level.
- [ ] The level-up flag rises after exactly 3 exact first-try deliveries in a row and resets on a miss.
- [ ] Edge icons point at the 3 nearest off-screen free hens and disappear when the hen is on screen.
- [ ] The house icon shows only while the sack is not empty and the farm is off screen.
- [ ] The fox is always visible: behind a tree or the farmhouse it shows as an outline.

## Tests

`tests/unit/levels.test.ts` (per-level rules, level-up streak), `tests/unit/hud.test.ts` (edge icon selection and
placement). Screenshots of all three levels in the PR.
