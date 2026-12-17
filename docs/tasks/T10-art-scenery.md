# T10: Art templates, generator and scenery

**Milestone:** M2 · **Depends on:** T03 · **PRD:** §4, §7 (art and sound)

## Goal

Lis's own art pipeline, as in Żaba: asset templates written down first, then a deterministic generator that draws
every asset by code. This task covers the templates, the generator and all scenery; characters follow in T11 and UI
in T12.

## Scope

- **Templates in the PRD:** add a PRD appendix "Asset specification" with Lis's asset rules, modelled on Żaba PRD
  §7.3 (AT-01…AT-10) and Appendix B, adapted to isometric:
  - 2:1 isometric ground tiles of 32×16 px; picture at least 480×270 (§4).
  - The anchor is where an object touches the ground; depth follows the anchor's position (T03's depth key).
  - **8 facings** for characters: draw 5 (S, SE, E, NE, N) and mirror the other 3 at runtime.
  - One palette for everything, in a new appendix (bright, soft farm colours; light from the top-left; 1 px dark
    outline on characters, none on scenery). Fully opaque or transparent pixels, plus one shadow tone.
  - Frame sizes, anchors and animations for every asset, including the character sizes T11 will draw (proposal: fox
    in a 32×32 frame, hen 16×16, farmer 24×40; adjust and record).
- `src/assets/spec.ts`: the same templates as data, shared by the generator, the validator and the game.
- **Generator** (`tools/artgen/`, `npm run assets`, `npm run assets:check`): ported from Żaba's `lib/` (pixel
  drawing, palette, gallery, validation, override, template export). Output to `public/assets/gen/` (not committed;
  CI generates it). Deterministic: the same input gives identical files.
- **Scenery:**
  - Ground tiles with transitions: grass, path, farm yard, field soil, water edge.
  - Props: farmhouse, coop with its yard fence and gate, fence segments, orchard trees, forest edge trees, bushes
    (hen hiding cover, with a "hen head showing" variant), wheat clumps (tall, fox half hidden), pond, rocks, flowers.
- **Game:** `FarmScene` draws the generated scenery instead of T03's placeholders. Props that can hide the fox
  support T08's outline.
- **Preview gallery:** every asset at ×4 on grass, path and yard, plus a colour-blindness view, for the owner's
  review.

## Reuse from Żaba

`tools/artgen/` (lib, main, gallery, peek), `src/assets/spec.ts` structure, `art/palette.json` handling,
`tests/unit/artgen.test.ts`, the `assets` and `assets:check` scripts and their CI steps.

## Acceptance criteria

- [ ] The PRD appendix and `src/assets/spec.ts` agree (a test checks the generated sheets against the spec).
- [ ] `npm run assets` twice gives byte-identical files; `npm run assets:check` passes in CI.
- [ ] Every scenery pixel is a palette colour; validation fails the build otherwise.
- [ ] The farm map from T03 is drawn entirely from generated art, with correct depth around every prop.
- [ ] The gallery page shows every scenery asset; PR includes a screenshot of the farm.

## Tests

`tests/unit/artgen.test.ts` (determinism, palette, frames vs spec), plus the CI `assets:check` step.
