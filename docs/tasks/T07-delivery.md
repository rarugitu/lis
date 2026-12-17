# T07: Tasks, delivery and the day

**Milestone:** M1 · **Depends on:** T06 · **PRD:** §2, §3.1, §3.5, §3.6, D3, D4, D6, D7, D9

## Goal

The full core loop from §2: the farmer asks for N hens, the fox delivers the whole sack, the farmer counts, and only
exactly N ends the task. Five tasks make a day.

## Scope

- **Task:** N is random within the current counting level's `quota_range` (level 1: 3–5, level 2: 3–8, level 3:
  3–10), never the same N twice in a row. The counting level is a setting (default 1) until T15 adds the menu.
- **Give:** a gate spot at the coop. Standing on it with at least one hen shows a "give" prompt state; the pounce
  button then hands over the sack instead of pouncing. Walking past never delivers.
- **The farmer's count:** a sequence the renderer can play: one hen per `count_step` (0.6 s), each going onto the
  next of N board slots, with a `count` event carrying the number (voice and sound hook in later tasks). Extra hens
  go beside the board.
- **Outcomes** (§3.5 table): exactly N → hens go to the coop yard, reward, next task; more or fewer than N → every hen
  goes back into the sack (D4) with a `too-many` or `too-few` event and the difference.
- **Rewards:** an egg per exact delivery, a golden egg when it was the first delivery of that task (D6).
- **The day:** `tasks_per_day` (5) tasks, then an evening state that counts the day's eggs one by one, then a new day.
  Returned hens stay in the coop yard for the rest of the day (drawn later; keep the count).
- **Saving:** eggs (normal and golden totals), counting level and the day's progress, in local storage (Żaba's
  `src/app/storage.ts` pattern).
- **Render (placeholders):** the farmer as a box at his spot, the board with the digit and dots, the count playing
  hen by hen, and simple outcome markers. Real art arrives in T11 and T12.

## Reuse from Żaba

`src/app/storage.ts`, the event pattern of `src/sim/world.ts`.

## Acceptance criteria

- [x] Delivering exactly N completes the task; N ± 1 and N ± 3 return every hen to the sack.
- [x] A golden egg only for a task whose first delivery was exact.
- [x] 1,000 generated tasks per level stay within its range and never repeat N back to back.
- [x] After the fifth task the evening state starts and counts the day's eggs; then a new day begins.
- [x] Progress survives a reload.
- [x] The count takes `count_step` × hens and can't be skipped by mashing.

## Tests

`tests/unit/delivery.test.ts`: generation, give rules, all outcomes, rewards, day flow, save and load. One e2e test
with a fake pad (`?test` hooks) plays a task end to end with a scripted sack.
