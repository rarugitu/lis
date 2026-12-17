# T11: Character art: fox, hens, farmer

**Milestone:** M2 · **Depends on:** T10, T07 · **PRD:** §3.2–§3.6, the asset appendix from T10

## Goal

The fox, the hens and the farmer, drawn by the generator to the T10 templates and animated in the game in place of
the placeholders. Friendly and readable at ×1; nothing scary (§1).

## Scope

- **Fox** (5 drawn facings, 3 mirrored): idle, run, pounce (rise, fall), land shake, catch, give the sack. The sack
  on its back in three sizes (1–4, 5–8, 9–12 hens) with hen heads peeking out and a wiggle loop.
- **Hen:** walk, peck, alert with "!" (effect), flee run, tired sitting and panting, head poking out of a bush or
  wheat, pop into the sack, hop out when released.
- **Farmer:** idle, greet with the task board, take a hen out and place it on the board (count), cheer ("Exactly!"),
  "too many" gesture, "too few" gesture, evening wave.
- **Effects:** feather puff on a catch, dust on a landing, sparkle, egg and golden egg, small hearts or stars for the
  celebration. Nothing flashes more than 3 times per second.
- Shadows for everything that leaves the ground (the pounce).
- Characters stand out against grass, path, yard, wheat and bushes (check in the gallery).
- The game uses the sprites: facing from the sim's 8 directions, animation from sim state and events, the sack size
  stage from T06.

## Reuse from Żaba

`tools/artgen/assets/characters*.ts` (parametric characters, poses), `tools/artgen/assets/fx.ts`,
`src/render/sheets.ts` (frame lookup).

## Acceptance criteria

- [x] Every animation listed above exists, validates against its template, and plays in the gallery.
- [x] In game, the fox faces each of the 8 directions correctly (mirrored ones included).
- [x] The sack visibly grows at 5 and 9 hens.
- [ ] A 4-year-old can tell fox, hen and farmer apart at ×1 (owner check in the gallery; note it in the PR).
- [x] No effect flashes more than 3 times per second.

## Tests

Spec validation in `npm run assets:check`; a unit test that every sim state maps to an existing animation.
