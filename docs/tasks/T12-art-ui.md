# T12: UI art, font and app icons

**Milestone:** M2 · **Depends on:** T10, T08 · **PRD:** §3.1, §3.4, §5, §6, D8

## Goal

Every picture the child reads instead of text: digits, dots, ten-frames, icons, prompts and touch buttons, plus the
pixel font for parent screens and the app icons.

## Scope

- **Pixel font** with Polish letters (ą ć ę ł ń ó ś ź ż and capitals), readable on a TV from 3 m, ported from Żaba's
  generated font. Large digits 0–12 for the task board.
- **Task board** (big at the gate, small in the corner), **ten-frame** slots (empty, filled, extra), dots, hen icons,
  difference badges (minus and plus with hen icons), "too many" and "too few" marks.
- **Sack view** frame (tidy and jumble layouts from T08).
- **Never-lost icons:** edge arrows with a hen, the house arrow.
- **Touch controls:** the direction wheel, pounce (big), release one hen, look in sack, pause, each as a picture.
- **Controller prompts** by family (PlayStation shapes, Xbox letters, Nintendo letters, neutral), with no console
  logos.
- **Give prompt** at the gate.
- **Logo** "Lis" and **app icons** (192, 512, maskable 512), plus wide screenshots for the manifest.
- The game uses all of these in place of T08's and T09's placeholders.

## Reuse from Żaba

`tools/artgen/assets/ui*.ts` (font, icons, gamepad prompts, touch buttons, app icon, logo), `src/render/text.ts`.

## Acceptance criteria

- [x] Every UI element from T08 and T09 is drawn with generated art.
- [x] The font renders every Polish letter; a test renders the full alphabet in both cases.
- [x] Prompts match the connected controller family.
- [x] The manifest uses the new icons; the maskable icon keeps the fox inside the safe zone.

## Tests

Spec validation in `npm run assets:check`; Żaba's font test pattern for the Polish letters.
