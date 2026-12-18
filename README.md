# Lis

An isometric pixel-art counting game for children aged about 4–7. The farmer's hens have escaped; a friendly fox
catches them, pops them gently into a sack and carries them home. The farmer accepts the sack only when it holds
exactly the number asked for, so the child has to count. No lives, no timers, nothing to lose. Plays in desktop
browsers with a PS5 DualSense controller or the keyboard, and on an iPad with touch. Installs as an app and works
offline.

> *Lis* is Polish for "fox".

**Play:** https://lis.pieszy.dev · version 1.0.0 ([release notes](docs/release-notes/v1.0.0.md))

- Product requirements: [docs/PRD.md](docs/PRD.md)
- Implementation tasks: [docs/tasks/](docs/tasks/README.md)
- Release checklist: [docs/release-checklist.md](docs/release-checklist.md)
- Guide for coding agents: [CLAUDE.md](CLAUDE.md)

## Screenshots

| | |
|---|---|
| ![Hunting near the farm: the farmer's board asks for 5 hens, the corner board fills with each catch](public/screenshots/farm-wide.png) | ![The sack view: the hens in a ten-frame, counted one by one](public/screenshots/sack-wide.png) |
| ![An iPad with the touch controls: the give bubble at the gate](docs/screenshots/ipad-touch.png) | ![The evening: the day's eggs, plain and golden](docs/screenshots/evening.png) |
| ![The settings for parents, in Polish](docs/screenshots/settings-pl.png) | |

## How to play

1. The farmer asks for a number of hens: a digit, dots and his voice.
2. Catch hens: run up to one and pounce. Each catch goes into the sack, which holds up to 12.
3. Bring the sack to the glowing straw mat at the coop gate and hand it over.
4. The farmer counts the hens onto his board. Exactly right: hearts and an egg (a golden one on the first try). Too
   many: let the extras out and try again. Too few: catch more.
5. After five tasks the evening counts the day's eggs. Any button starts the next day.

A grown-up holds ✕ (or Space, or a finger on the marked circle) for 3 seconds to open the settings and the parent
corner: counting level, language (Polish or English), volumes, rumble, reduce motion, fullscreen, how to pair a
controller and install the game.

## Controls

**DualSense** (or any standard controller): either stick or the D-pad moves, ✕ and every shoulder button and
trigger pounce, □ lets one hen out, △ looks in the sack, Options pauses, ○ goes back in the menus. On the gate spot
with hens in the sack, ✕ hands the sack over. The last device to press a button drives the fox.

**Keyboard:** WASD or the arrows move, Space pounces (and gives the sack), E lets a hen out, Q looks in the sack, Esc
pauses.

**iPad:** the direction wheel under the left thumb, the big pounce button under the right one with the release and
sack buttons beside it, pause at the top right. Tap a hen to chase it, tap the ground to run there, tap the gate to
go home.

## Setup

You need Node 24 and npm. For the end-to-end tests, Playwright's Chromium.

```bash
npm install
npx playwright install chromium   # once, for the end-to-end tests
npm run assets                    # draw the art into public/assets/gen/ (the game needs it)
npm run dev                       # http://localhost:5173
```

URL switches: `?test` exposes `window.__lis` for the end-to-end tests, `?debug` shows tiles, collision, cover,
spots and the circle in which the fox grabs a hen, `?padtest` shows what the browser reports for each controller and what Lis makes of it, `?touch` shows the
iPad controls on any screen, `?seed=N` fixes the random seed, and `?level=1|2|3` sets the counting level (saved).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173 (no service worker) |
| `npm run assets` | Draws every sprite sheet into `public/assets/gen/`, with the artist templates and a preview gallery |
| `npm run assets:check` | Draws them again in memory, validates them and fails if the files on disk differ |
| `npm run assets:watch` | Redraws on every change to the generator, the palette or the asset specs |
| `npm run sounds:preview` | Renders every sound and music track to `art/preview/sounds/` with a page to play them |
| `npm run build` | Art, then the production build with the offline service worker into `dist/`, then `npm run size` |
| `npm run size` | Checks that every built file is precached and that the first download is at most 10 MB |
| `npm run preview` | Serves `dist/` at http://localhost:4173 |
| `npm run typecheck` | TypeScript type check (strict) |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright) against the production build |
| `npm run test:all` | Type check, unit tests, build, end-to-end tests; run it before opening a pull request |

## How the assets are made

Nothing in Lis is drawn, recorded or downloaded by hand; everything is generated, and released as CC0.

- **Art** (PRD Appendix B, D30): every sprite sheet is drawn by code in [tools/artgen/](tools/artgen/main.ts) from
  the templates in [src/assets/spec.ts](src/assets/spec.ts) and the palette in
  [art/palette.json](art/palette.json). The characters are built from a few rounded solids, posed per frame and
  ray-cast into pixels (D50). `npm run assets` writes `public/assets/gen/`; it is not committed, and every build and
  CI run makes it again. An artist's sheet in `art/override/` replaces a generated one once it passes the same
  checks; `art/templates/` (after `npm run assets`) has a template for each.
- **Music and sound effects** (T13, D37–D39): synthesized in the browser while the game starts, from the code in
  [src/audio/](src/audio/), in the C major pentatonic scale so nothing clashes. Nothing is downloaded.
  `npm run sounds:preview` renders them to WAV files to listen to.
- **The farmer's voice** (D2, D14, D40–D48): the numbers 1–12 and his phrases in Polish and English are short `.m4a`
  clips in `public/assets/voice/`, made by an open-source speech engine (VoxCPM2, or Chatterbox Multilingual) from a
  written description of the voice, so no real person's voice is recorded or copied. The tool runs by hand on a Mac,
  not in npm or CI; see below. Until the clips are committed the game plays without a voice.

### The owner's steps for the voice clips

From [tools/voicegen/README.md](tools/voicegen/README.md), which has the details:

1. **Set up once:** `brew install uv ffmpeg`, then `cd tools/voicegen`. The first run of each engine downloads its
   model (several GB).
2. **Listening test** (PRD §10): `uv run voicegen.py sample`, open `sample/preview.html`, pick the engine and star
   the farmer's voice for each language, download `chosen.json` into `tools/voicegen/`.
3. **Generate every line:** `uv run voicegen.py generate --engine voxcpm` (25 lines × 2 languages, 4 takes each;
   takes reuse the starred voice). Stop and restart any time.
4. **Pick:** open `out/preview.html`, choose one take per line in both languages, download `chosen.json` again.
5. **Promote:** `uv run voicegen.py promote` copies the picks to `public/assets/voice/{pl,en}/` and writes the
   manifest (at most 1.5 MB in all).
6. **Commit** `tools/voicegen/chosen.json` and `public/assets/voice/`, run `npm run build` (the size check), and
   listen to a task in both languages.

## Offline and updates

The service worker ([src/sw.ts](src/sw.ts)) stores everything needed to play on the first visit: the program, the
generated art, the voice clips and the icons, about 2–3 MB. After that Lis plays with no network at all. A new
version downloads in the background and takes over the next time the game is opened; nobody is ever asked, and
nothing reloads during play. The game also asks the browser to keep its data so that Safari doesn't clear the eggs.

## How it's built

Phaser 4 + TypeScript, Vite 8, vite-plugin-pwa for install and offline, Vitest and Playwright. No React. The layout
follows the sibling game [Żaba](https://github.com/rarugitu/zaba); see [CLAUDE.md](CLAUDE.md) for what lives where.

## Hosting

GitHub Pages at `https://lis.pieszy.dev`, deployed by GitHub Actions (`.github/workflows/deploy.yml`) on every merge
to `main`. The security policy is a `<meta>` tag because GitHub Pages can't send headers.

One-time setup by the owner (also in the [release checklist](docs/release-checklist.md)):

1. DNS at the `pieszy.dev` provider: `CNAME lis → rarugitu.github.io`.
2. Repository settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Repository settings → Pages → Custom domain: `lis.pieszy.dev` (wait for the DNS check to pass).
4. Tick **Enforce HTTPS** once the certificate is issued.

## Privacy

Lis collects nothing: no accounts, ads, analytics, tracking or cookies, and no third-party scripts, fonts or
services. Progress and settings stay in your browser on that device. See the [privacy page](public/privacy.html).

## Licenses

- Code: [MIT](LICENSE)
- Art, sound, music, voice clips and font: [CC0](LICENSE-ASSETS)

Art, sound and the tools that make the voice are written with Claude (Anthropic).
