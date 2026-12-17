# Lis v1.0: release checklist

What has to be true before `v1.0.0` is tagged (task [T16](tasks/T16-release.md), PRD §7). The automated part runs in
CI on every pull request; the rest needs the owner, a real iPad and the live site.

## 1. Automated (CI, every pull request)

`npm run test:all` runs all of these; the `ci` job runs the same steps.

| Check | Where |
|---|---|
| Art is generated, valid and deterministic | `npm run assets`, `npm run assets:check` |
| Types, unit tests | `npm run typecheck`, `npm test` |
| Every built file is precached and the first download is at most 10 MB | `npm run size` (part of `npm run build`), [tools/check-size.ts](../tools/check-size.ts) |
| A full day (5 tasks, the evening, the next day) with a fake DualSense | [tests/e2e/game.spec.ts](../tests/e2e/game.spec.ts) |
| A whole task by touch only, in iPad emulation | [tests/e2e/ipad.spec.ts](../tests/e2e/ipad.spec.ts) |
| Offline: after one visit the game launches and plays a full day with the server stopped | [tests/e2e/offline.spec.ts](../tests/e2e/offline.spec.ts) |
| Settings survive a reload | [tests/e2e/game.spec.ts](../tests/e2e/game.spec.ts) |
| No request to another origin, no CSP violation, no cookies, no links out | [tests/e2e/privacy.spec.ts](../tests/e2e/privacy.spec.ts) |
| Wake lock during play only, hidden tab pauses and mutes, pointer hides, fullscreen, Home Screen setup, reduce motion | [tests/e2e/platform.spec.ts](../tests/e2e/platform.spec.ts) |
| Frame rate in a busy chase (15 hens, fox, farmer, effects); report-only in CI | [tests/e2e/perf.spec.ts](../tests/e2e/perf.spec.ts) |

## 2. Before the release (owner, once)

- [ ] **Voice clips.** Follow [tools/voicegen/README.md](../tools/voicegen/README.md): the listening test (PRD §10),
  generate, pick every line in both languages, `uv run voicegen.py promote`, commit `chosen.json` and
  `public/assets/voice/`. Then `npm run build` and check the `first download:` line still says well under 10 MB
  (the voice adds about 0.6 MB).
- [ ] **Listen once in the game:** a task announced in Polish and in English, the farmer's count, "exactly", "too
  many", "too few", good morning and good night.

## 3. Hosting and the live site (owner, once)

`deploy.yml` builds and publishes `dist/` to GitHub Pages on every push to `main`; it is ready as is. The repository
uses SHA-256 object IDs, so both workflows check out with plain git.

- [ ] DNS at the `pieszy.dev` provider: `CNAME lis → rarugitu.github.io`. Check: `dig +short lis.pieszy.dev CNAME`.
- [ ] Repository settings → Pages → Build and deployment → Source: **GitHub Actions**.
- [ ] Repository settings → Pages → Custom domain: `lis.pieszy.dev`; wait for the DNS check to pass.
- [ ] Tick **Enforce HTTPS** once GitHub has issued the certificate.
- [ ] Repository settings → Environments → `github-pages`: deployment branch `main` (the default for Actions).
- [ ] After the merge, the **Deploy** workflow on `main` is green (or run it by hand: Actions → Deploy → Run
  workflow).
- [ ] `https://lis.pieszy.dev` opens the game over HTTPS; `http://` redirects to it; `/privacy.html` shows the
  privacy page.
- [ ] In Chrome's DevTools → Application: the service worker is activated, Cache storage has a `lis-…` cache, and
  the manifest shows no errors.

## 4. On the reference iPad (iPad 10th generation, Safari, D13)

Use the live site (a service worker needs HTTPS). Turn on Settings → Apps → Safari → Advanced → Web Inspector if
you want to look at it from a Mac.

**Install and offline**

- [ ] Safari → lis.pieszy.dev → wait for the farm to appear → Share → **Add to Home Screen**. The icon and the name
  "Lis" look right.
- [ ] Open Lis from the icon: it fills the screen, no Safari bars, landscape.
- [ ] Close it (swipe it away in the app switcher), turn on **Airplane Mode** (Wi-Fi off too), open it from the icon:
  the title appears, a tap starts the day.
- [ ] Still offline: play a **full day** (5 tasks, the evening, the next day). Pictures, music, effects and the
  farmer's voice all work.
- [ ] Turn the network back on.

**Screen and touch**

- [ ] Nothing important is under the status bar (clock, battery) or the home indicator: the wheel, the three
  buttons and the pause button are all fully visible and easy to reach. Note anything else (egg totals, the menus'
  back arrow) that sits too close to the edges.
- [ ] Rounded corners cut nothing important.
- [ ] Dragging anywhere, with one or two fingers, never scrolls, bounces (rubber-band), zooms or selects text. A long
  press opens no menu or magnifier; a double tap doesn't zoom.
- [ ] Turn the iPad around (landscape both ways): the picture fills the screen again and the controls move with it.
- [ ] The screen doesn't dim during a long play with the controller only (wake lock); in pause it may dim as usual.
- [ ] Press the Home gesture during play and come back: the game is paused and silent until resumed.

**60 fps (D13)**

- [ ] Connect the iPad to a Mac, open Safari → Develop → *iPad* → Lis → Timelines, record **Rendering Frames** for
  30 s of a busy chase: many hens running in view, the fox pouncing, the sack full, a delivery with hearts and
  sparkles.
- [ ] Frames stay at 16.7 ms (60 fps) with no regular long frames. Write the numbers into the pull request or the
  release note. If Timelines isn't at hand: no visible stutter in the chase is the minimum.
- [ ] Repeat the chase with a DualSense connected.

**Updates**

- [ ] After the next deploy: open Lis, play, close it, open it again. The new version is there on the second launch
  (the parent corner's About page shows the version), and nothing reloaded or asked anything while playing.

## 5. On a desktop

- [ ] Chrome or Edge on macOS: install from the address bar's install icon; the installed app works with the
  network off.
- [ ] Safari on macOS: File → Add to Dock; plays with a DualSense.
- [ ] Firefox on macOS: plays with a DualSense and the keyboard.
- [ ] Settings → Fullscreen enters and leaves full screen; the mouse pointer hides after 2 s.
- [ ] A busy chase at 60 fps on the Mac.

## 6. Tag

- [ ] After the release pull request is merged and everything above is ticked: `git tag -a v1.0.0 -m "Lis 1.0.0"`
  on the merge commit, `git push origin v1.0.0`, and a GitHub release with the text of
  [release-notes/v1.0.0.md](release-notes/v1.0.0.md).

## Appendix: audits done for T16

### Every important event is seen and heard (PRD §1 pillar 3, §6)

The sound side is a unit test (`tests/unit/audio-director.test.ts`: every world event has a sound). The picture side:

| Event | Seen | Heard |
|---|---|---|
| A new task | The farmer's board: digit, dots (levels 1–2) | Task sound, then "N hens!" |
| A new day / the first task of a day | The day's egg row in the HUD starts empty | Day sound, "Good morning, little fox!" |
| Pounce, landing | The leap and its shadow, dust (not in reduce motion) | Pounce, landing |
| Miss | The fox shakes its head | Head-shake sound |
| A hen notices the fox | "!" over the hen | Alert |
| A hen hides | The bush or the wheat rustles; only the head shows | Rustle |
| A hen wanders in | It appears (an edge badge if off screen) | A faint cluck by distance |
| Catch | The hen goes, feathers, the sack appears or grows; the level 1 ten-frame fills | Catch sound |
| The sack is full | Feathers, the hen bounces off | Full-sack sound |
| Release | The hen hops out, feathers | Release sound |
| Look in the sack | The sack view; levels 1–2 light the hens one by one | Open and close sounds, the count aloud |
| Give | The fox sits, the sack moves to the farmer | Give sound |
| The farmer counts | A hen moves onto each slot, the running number | A rising tick per hen and the number aloud |
| Exactly | The farmer cheers, hearts, sparkles (one still heart in reduce motion) | Fanfare, "Exactly!" |
| Too many / too few | Extra hens glow / empty slots blink (levels 1–2), the arrow (level 3), his gesture | Bounce / "hm?" sound, the phrase |
| The sack comes back | The sack hops onto the fox | Sack-back sound |
| An egg, a golden egg | The egg fills its place in the HUD's row, sparkles | Egg / golden-egg sound |
| The evening | The evening scene, the eggs counted one by one | Evening theme, a tick per egg, the total, "Good night" |

### Nothing flashes more than 3 times per second

Checked in code; numbers are unit-tested where they are constants (`tests/unit/release.test.ts`,
`tests/unit/characters.test.ts`).

| What | Rate |
|---|---|
| Sparkles | at most one every 350 ms (under 3 a second) |
| "Too few" empty slots blink | 250 ms on, 250 ms off: 2 flashes a second |
| Looping effect sheets (the heart's beat) | each cycle at least 333 ms |
| Glows (the gate spot, extra hens, the tap marker, the menu focus) | smooth sine pulses of about 1 per second, no on/off |
| The title's "press a button" picture | 450 ms per step: about 1 a second |
| The fox's head shake | moves 1 pixel side to side (motion, not a change of brightness) |
