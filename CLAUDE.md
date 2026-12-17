# Lis: guide for coding agents

Lis is an isometric pixel-art counting game for children aged about 4–7: a fox catches runaway hens and must bring
the farmer exactly the number asked for. Browser game, PS5 DualSense or iPad touch, installable PWA, works offline.

- **What to build:** [docs/PRD.md](docs/PRD.md). Cite its sections and decisions (`§3.5`, `D9`) in code comments,
  commits and PRs.
- **What to build next:** [docs/tasks/](docs/tasks/README.md). One task = one branch = one pull request.
- **Reference implementation:** Żaba, the sibling game, public at https://github.com/rarugitu/zaba (same author,
  MIT). Clone it next to this repository (`../zaba`) and copy and adapt its code instead of rewriting: build setup,
  input layer, touch controls, platform glue, service worker, art and sound generators, tests. Its
  `docs/PRD.md` explains why things are the way they are.

## Stack and layout

Phaser 4 + TypeScript (strict), Vite 8, vite-plugin-pwa (injectManifest), Vitest, Playwright, Node 24. No React.
Layout follows Żaba:

| Path | What lives there | Rule |
|---|---|---|
| `src/sim/` | The game simulation: fox, hens, sack, farmer, tasks | Plain TypeScript. No Phaser, no DOM. Deterministic (seeded RNG), fixed 60 Hz ticks. Unit-tested. |
| `src/sim/tuning.ts` | Every gameplay number (PRD §3.7 names) | The only place for tuning values |
| `src/input/` | Controllers, keyboard, touch → one `PlayerInput` per tick | No Phaser |
| `src/app/` | `App`: owns sim, input, audio, settings, platform | No Phaser |
| `src/render/` | Phaser scenes that draw the sim and the UI | Reads state; never changes game rules |
| `src/audio/` | Synthesized music and effects, voice clip playback | |
| `src/assets/spec.ts` | Asset templates shared by generator, validator and game | |
| `tools/` | Art, sound and voice generators | |
| `tests/unit/`, `tests/e2e/` | Vitest and Playwright | |

- **Units:** the sim works on the flat ground grid: positions in tiles (floats), height `z` in tiles, time in ticks
  (`s(seconds)` converts). Only the renderer knows about the 2:1 isometric projection (§4, §7).
- **Kids never read.** Anything shown during play is pictures, digits and dots. Text exists only in parent screens,
  in Polish and English, from translation files.
- **Describe the camera only as "isometric".** Don't compare Lis to other commercial games in code, docs or PRs.
- **Privacy:** no analytics, accounts, ads, third-party scripts, fonts or CDNs. Nothing leaves the device.

## Commands (after task T01)

```bash
npm install
npm run dev          # http://localhost:5173 (?test exposes window.__lis, ?debug shows tiles, ?touch forces touch controls,
                     #   ?seed=N fixes the random seed, ?level=1|2|3 overrides the counting level setting)
npm run typecheck
npm test             # unit tests
npm run build        # also checks the first download: everything precached, at most 10 MB (npm run size)
npm run test:e2e     # Playwright against the production build
npm run test:all     # everything above; run it before opening a PR
```

## Git and pull requests

- `main` is protected: a pull request, a passing `ci` check and an approval from the code owner (`@pieszynski`) are
  required. Never push to `main`.
- Branch per task: `task/T05-hens`. PR title: `T05: Hens`. Squash merge only.
- After opening the PR, enable auto-merge: `gh pr merge <n> --auto --squash --delete-branch`.
- PR description: what changed, the PRD sections and task it implements, how it was tested, and a screenshot or
  short clip for anything visible. Tick the task's acceptance criteria in the task file in the same PR.
- Never put links to agent or chat sessions in commits, PRs or code.
- The repository uses SHA-256 object IDs: `actions/checkout` can't fetch it, so workflows check out with plain git
  (see `.github/workflows/ci.yml`).

## When the PRD doesn't say

Pick the simplest option that fits the design pillars (PRD §1), record it in PRD §8 as the next decision (`D15`, …)
in the same PR, and point it out in the PR description. Don't widen a task's scope: note follow-ups in the PR instead.
