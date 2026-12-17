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
- [ ] 60 fps on the reference iPad during a busy chase (owner confirms on hardware; numbers in the PR).
- [ ] The full e2e suite passes in CI.
- [ ] No request to any other origin (e2e network log check).
- [ ] `https://lis.pieszy.dev` serves the release over HTTPS.

## Tests

The e2e suite above plus a network-log test that fails on any request to another origin.
