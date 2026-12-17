# T01: Project scaffold, CI and deploy

**Milestone:** M0 · **Depends on:** — · **PRD:** §7, D12

## Goal

An empty Lis that builds, tests, installs as a PWA and deploys to `https://lis.pieszy.dev` on every merge to `main`.

## Scope

- `package.json` (`name: "lis"`, version `0.1.0`, `private`, `type: module`, MIT) with Żaba's scripts: `dev`, `build`,
  `preview`, `typecheck`, `test`, `test:e2e`, `test:all`. Same dependency versions as Żaba (Phaser 4, TypeScript,
  Vite 8, vite-plugin-pwa, Vitest, Playwright); pin Phaser exactly.
- `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`: copied from Żaba and
  renamed. Manifest: name and short name "Lis", a one-line English description, `display: standalone`,
  `orientation: landscape`, categories games and kids, placeholder icons (final icons come in T12).
- `index.html`: full-screen canvas, `lang`, iPad-friendly viewport (no zoom), `apple-mobile-web-app-capable`,
  `touch-action: none`, no text selection or callouts.
- `src/main.ts`, `src/app/app.ts` (empty `App`), `src/app/platform.ts` from Żaba with whole-number scaling of a
  picture of at least **480×270** (§4), and one `FarmScene` that fills the picture with a placeholder colour and a
  small "Lis" label.
- Service worker: `src/sw.ts` and `src/app/sw.ts` from Żaba (precache everything; update on the next launch, never
  mid-play).
- `?test` exposes `window.__lis = { app, game }` for end-to-end tests.
- `LICENSE-ASSETS` (CC0, as in Żaba), `README.md` modelled on Żaba's (what Lis is, how to run, scripts, licences),
  `public/privacy.html` ("Lis collects nothing").
- `.github/workflows/ci.yml`: extend the placeholder job named `ci` (the ruleset requires that name) to run
  `npm ci`, typecheck, unit tests, build, Playwright install and e2e, like Żaba's. Keep the SHA-256 checkout step.
- `.github/workflows/deploy.yml`: Żaba's GitHub Pages deploy, for `lis.pieszy.dev`.

## Reuse from Żaba

`package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`,
`index.html`, `src/main.ts`, `src/app/platform.ts`, `src/app/sw.ts`, `src/sw.ts`, `.github/workflows/*.yml`,
`tests/e2e/offline.spec.ts`, `public/privacy.html`, `LICENSE-ASSETS`.

## Acceptance criteria

- [ ] `npm run test:all` passes locally and the `ci` check passes on the PR.
- [ ] `npm run build` produces `dist/` with `sw.js` and `manifest.webmanifest`.
- [ ] The picture stays crisp at whole-number scales (480×270 → ×4 on 1920×1080) and fills a 4:3 iPad screen
      without black bars.
- [ ] E2E: the page loads with no console errors; after one online visit it launches offline (`offline.spec.ts`).
- [ ] The README lists the owner's one-time setup: DNS `CNAME lis → rarugitu.github.io`, Pages source "GitHub
      Actions", custom domain `lis.pieszy.dev`, HTTPS enforced.

## Tests

`tests/e2e/smoke.spec.ts` (loads, canvas present, no errors), `tests/e2e/offline.spec.ts`, and a unit test for
`computeScale` at 1920×1080, 2560×1440 and 2360×1640 (iPad 10th gen).
