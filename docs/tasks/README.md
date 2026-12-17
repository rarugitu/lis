# Lis: implementation tasks

Sixteen tasks take Lis from an empty repository to v1.0. Each is sized for one coding agent and lands as one pull
request. Read [CLAUDE.md](../../CLAUDE.md) first; it has the stack, layout and git rules every task follows.

## Milestones

| Milestone | Goal | Tasks |
|---|---|---|
| M0 Foundation | The project builds, deploys and draws an isometric farm the fox can't move on yet | T01–T03 |
| M1 Playable core loop | The whole game with placeholder shapes: catch, count, deliver, levels, touch | T04–T09 |
| M2 Art and sound | Generated pixel art, music, effects and voice replace the placeholders | T10–T14 |
| M3 v1.0 | Menus, parent corner, offline polish, release checks | T15–T16 |

M1 deliberately ships with placeholder shapes (coloured diamonds, circles, boxes) so the rules can be play-tested
before any art exists.

## Tasks

| Task | Title | Milestone | Depends on |
|---|---|---|---|
| [T01](T01-scaffold.md) | Project scaffold, CI and deploy | M0 | — |
| [T02](T02-input.md) | Input layer: controller and keyboard | M0 | T01 |
| [T03](T03-map-iso.md) | Farm map and isometric renderer | M0 | T01 |
| [T04](T04-fox.md) | Fox movement and pounce | M1 | T02, T03 |
| [T05](T05-hens.md) | Hens | M1 | T04 |
| [T06](T06-sack.md) | Catching and the sack | M1 | T05 |
| [T07](T07-delivery.md) | Tasks, delivery and the day | M1 | T06 |
| [T08](T08-levels-hud.md) | Counting levels and HUD | M1 | T07 |
| [T09](T09-touch.md) | iPad touch controls and tap-to-move | M1 | T07 |
| [T10](T10-art-scenery.md) | Art templates, generator and scenery | M2 | T03 |
| [T11](T11-art-characters.md) | Character art: fox, hens, farmer | M2 | T10, T07 |
| [T12](T12-art-ui.md) | UI art, font and app icons | M2 | T10, T08 |
| [T13](T13-audio.md) | Music and sound effects | M2 | T07 |
| [T14](T14-voice.md) | Voice clips | M2 | T07 |
| [T15](T15-menus.md) | Menus, settings and parent corner | M3 | T08, T09, T12, T13 |
| [T16](T16-release.md) | Offline, platform polish and release checks | M3 | all |

```mermaid
flowchart LR
    T01 --> T02 & T03
    T02 & T03 --> T04 --> T05 --> T06 --> T07
    T07 --> T08 & T09 & T13 & T14
    T03 --> T10 --> T11 & T12
    T07 --> T11
    T08 --> T12
    T08 & T09 & T12 & T13 --> T15 --> T16
    T14 --> T16
```

After T07, five tasks can run in parallel: T08, T09, T13, T14, and T10 (already open since T03).

## How an agent works a task

1. Pick a task whose dependencies are merged. Read it, then the PRD sections it cites.
2. Branch from the latest `main`: `task/TNN-short-name`.
3. Build it. Copy from Żaba where the task says so, and keep Żaba's structure.
4. Add the tests the task asks for. Run `npm run test:all` (or what exists so far).
5. Tick the acceptance criteria in the task file, open the PR (`TNN: Title`), and enable auto-merge
   (`gh pr merge <n> --auto --squash --delete-branch`).
6. A task too big for one PR may be split into consecutive PRs (`T11 (1/2): Fox`), each green on its own.

Every task file has the same parts: goal, PRD references, scope, what to reuse from Żaba, acceptance criteria, tests.
