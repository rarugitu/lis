# T16: Offline, platform polish and release checks

**Milestone:** M3 · **Depends on:** all other tasks · **PRD:** §1, §7, D12, D13

## Goal

Lis v1.0: installable, fully offline, smooth on the reference iPad, safe for kids, and live at `lis.pieszy.dev`.

## Scope

- **Offline:** the service worker precaches everything needed to play, including generated art and the voice clips.
  First download at most 10 MB. Updates download in the background and apply on the next launch; no prompts, no
  reloads mid-play. Ask for persistent storage where supported.
- **Platform:** Screen Wake Lock during play (released when paused or hidden); a hidden tab pauses and mutes; the
  mouse pointer hides after 2 s; fullscreen option on desktop. iPad: works added to the Home Screen (standalone),
  safe areas respected, no rubber-band scrolling.
- **Performance:** 60 fps on an iPad 10th gen (D13) and on desktop with 15 hens, the fox, the farmer and effects.
  Add a perf e2e test like Żaba's and an owner checklist for the real iPad.
- **Accessibility:** nothing flashes more than 3 times per second; reduce motion cuts particles; every important event
  can be both seen and heard.
- **Privacy and safety:** no network requests after loading other than update checks to `lis.pieszy.dev`; no
  analytics, ads, cookies or external links; a Content Security Policy `<meta>` tag allowing only the game's own
  origin; `privacy.html` up to date.
- **End-to-end suite:** a full day (5 tasks) with a fake pad; a task with touch only in iPad emulation; offline
  launch; settings persistence.
- **Release:** version `1.0.0`, README with screenshots and setup, a release note, tag `v1.0.0` after merge
  (owner).

## Reuse from Żaba

`src/sw.ts`, `src/app/sw.ts`, `src/app/platform.ts`, `tests/e2e/*.spec.ts` (offline, perf, game, ipad), the CSP
meta tag in Żaba's `index.html`.

## Acceptance criteria

- [ ] After one online visit, Lis installs and plays a full day with the network off (desktop and iPad).
  Desktop: done, `tests/e2e/offline.spec.ts` stops the server and plays a full day. iPad: the owner's check on the
  reference iPad ([release checklist](../release-checklist.md) §4).
- [ ] 60 fps on the reference iPad during a busy chase (owner confirms on hardware; numbers in the PR). Here:
  `tests/e2e/perf.spec.ts` (15 hens, fox, farmer, effects) ran at 59.4 fps in the software-rendered test browser.
- [ ] The full e2e suite passes in CI. It passes locally with the CI command (`npm run test:e2e`); tick when the
  pull request's `ci` check is green.
- [x] No request to any other origin (e2e network log check): `tests/e2e/privacy.spec.ts`.
- [ ] `https://lis.pieszy.dev` serves the release over HTTPS. `deploy.yml` is ready; the DNS and Pages settings are
  the owner's ([release checklist](../release-checklist.md) §3).

## Status (T16)

Done here: precache of every built file with a build-time size check (`npm run size`: first download 2.0 MB
before the voice clips, limit 10 MB), navigations to `privacy.html` offline, persistent storage (D65), reduce motion
in the farm (D66), the iPad's safe area for the touch controls (D67), a tighter CSP (D69), `privacy.html` brought up
to date, version 1.0.0, the README, [release notes](../release-notes/v1.0.0.md) and the owner's
[release checklist](../release-checklist.md). New end-to-end tests: `game.spec.ts` (a full day with a fake pad,
settings persistence), `offline.spec.ts` (a full day offline), `platform.spec.ts`, `privacy.spec.ts`,
`perf.spec.ts`; the touch-only task is `ipad.spec.ts` (T09).

Left for the owner: the voice clips (`tools/voicegen/README.md`), the DNS and Pages setup, the checks on the real
iPad (installed offline, safe area, 60 fps), and the `v1.0.0` tag after the merge.

Follow-ups after the UI art (T12) is merged: the HUD's egg totals and the menus' back arrow could also keep to
the safe area (`safeArea` in `src/input/touch.ts`); the screenshots in the README and the manifest.

## Tests

The e2e suite above plus a network-log test that fails on any request to another origin.
