# T13: Music and sound effects

**Milestone:** M2 · **Depends on:** T07 · **PRD:** §1 (pillars), §6 (feedback rules), §7

## Goal

Every sound effect and all music synthesized by Lis's own code, as in Żaba. Soft and friendly: no buzzers or sad
sounds (§6).

## Scope

- Port Żaba's audio engine and synthesizer (`src/audio/`): sfxr-style effects, note-data music with a small
  sequencer, master limiter, generation in the browser while loading.
- **Effects** (each tied to a sim event): cluck, alert "!", flee flutter, pounce, catch pop, sack full, release hop,
  give, count tick (one per counted hen, pitch rising with the number), exactly fanfare, gentle "too many" and "too
  few" cues, egg, golden egg, footsteps on grass and path, menu move and confirm.
- **Music:** a light daytime farm theme (with a variation so a 10-minute day doesn't loop tiresomely) and a calm
  evening theme for the egg count.
- Sound starts after the first user gesture (browser rule); pause and a hidden tab mute everything.
- Volumes for music and effects (settings UI comes in T15; store the values now).
- Preview page (`npm run sounds:preview`) listing every sound and track, as in Żaba.
- Everything CC0; no recorded or third-party audio.

## Reuse from Żaba

`src/audio/` (engine, synth, music DSL, sfx), `tools/soundgen/`, `tests/unit/audio-*.test.ts`.

## Acceptance criteria

- [x] Every sim event listed above plays its sound; no event is silent.
- [ ] Generation finishes within 1.5 s on the reference Mac and within 3 s on the iPad 10th gen (measure and report).
  Measured in the Linux development sandbox: 0.50 s in Node (cold), 0.46 s in headless Chromium. Still to measure on
  the reference Mac and the iPad 10th gen (open `/art/preview/sounds.html`, which shows the browser time).
- [x] No sound is harsh or loud; the limiter test from Żaba passes.
- [x] The preview page plays every effect and track.

## Tests

Port Żaba's audio unit tests (engine, budget, music, sfx) and adapt them to Lis's sound list.
