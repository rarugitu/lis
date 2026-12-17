# voicegen: the farmer's voice clips

Generates every spoken line of the game (the numbers 1–12, the task announcements, the farmer's phrases) in Polish
and English with an open-source speech engine, lets you listen to the takes side by side and pick one per line, and
copies the picks into the game. Task T14; PRD §6, §7 (voice clips), D2, D14, D40–D44.

It runs by hand on your Mac, only when lines change. It is not part of `npm` or CI: it needs Python and a model
download of several GB.

| File | What it is |
|---|---|
| `lines.json` | Every line, its stable id (`num-1`…`num-12`, `task-3`…`task-10`, `exactly`, `too-many`, `too-few`, `hello`, `goodbye`), its Polish and English text, the voice description and the listening-test set |
| `voicegen.py` | The tool: `sample`, `generate`, `process`, `preview`, `promote` |
| `engines/voxcpm_engine.py` | VoxCPM2 (Apache-2.0), first choice: the voice is designed from a text description |
| `engines/chatterbox_engine.py` | Chatterbox Multilingual (MIT), fallback: its built-in default voice |
| `sample/` | The listening-test sample (committed) and its `preview.html` |
| `out/` | Your takes and `out/preview.html` (not committed) |
| `chosen.json` | Your picks, saved from the preview page (committed) |

No real person's voice is recorded or copied: VoxCPM2 makes up a voice from the description in `lines.json`, and
Chatterbox uses its own default voice. A "voice reference" (step 4) is always one of these generated takes.

## One-time setup (Mac)

```bash
brew install uv ffmpeg          # or: curl -LsSf https://astral.sh/uv/install.sh | sh
cd tools/voicegen
```

That's all. The first run of each engine creates its own Python environment (Python 3.12, PyTorch) and downloads
its model from Hugging Face into `~/.cache/huggingface` (several GB each; VoxCPM2 has 2B parameters). On Apple
Silicon both run on the GPU (MPS) automatically; add `--device cpu` if MPS gives you trouble.

## 1. Listening test (PRD §10)

```bash
uv run voicegen.py sample                    # both engines, 3 takes of each sample line -> sample/
uv run voicegen.py sample --engines voxcpm   # or one engine at a time
```

The sample is five Polish numbers, two Polish phrases and one English phrase (`"sample"` in `lines.json`). Open
`sample/preview.html` in Safari or Chrome and listen. Decide:

- **the engine** (VoxCPM2 or Chatterbox), and
- **the farmer's voice** for each language: VoxCPM2 makes a slightly different voice on every take, so mark the
  one you like with ★. You can also change the description in `lines.json` (`voice.description`) and run `sample`
  again with `--force` or a new `--seed`.

Then click **Download chosen.json**, save it as `tools/voicegen/chosen.json`, and tell the agent (or record it in
PRD §8 yourself) which engine and voice you chose.

## 2. Generate every line

```bash
uv run voicegen.py generate --engine voxcpm            # all 25 lines x 2 languages, 4 takes each -> out/
uv run voicegen.py generate --engine voxcpm --takes 6  # adds takes 05 and 06, keeps 01-04
uv run voicegen.py generate --lines task-5,too-few --lang pl --takes 8   # more takes of just these
```

If `chosen.json` has a ★ voice for a language, every take reuses that voice (VoxCPM2's `reference_wav_path`), so
all lines sound like the same farmer; those takes go to `out/voxcpm-voice/`. Without a ★ they go to `out/voxcpm/`
and each take may sound like a different person. `--no-voice-ref` ignores the ★; `--param cfg=2.5` or
`--param steps=16` tune VoxCPM2 (see `engines/voxcpm_engine.py`); `--engine chatterbox` uses the fallback.

Generation can be stopped and restarted: takes that exist are kept. Every take ends at its first pause of 0.4 s or more
(engines sometimes keep babbling after a short line; every line is one breath), is trimmed to 30 ms of silence
before and 80 ms after the voice, normalized to −16 LUFS (true peak at most −1.5 dBTP), and saved as mono AAC
(`.m4a`, 44.1 kHz, 64 kbit/s), which Safari, Chrome and Firefox all play (D41).

## 3. Pick

Open `out/preview.html`. Pick one take per line in both languages (the counter at the top shows what's left;
"only lines without a pick" hides the done ones). Hover over a take to see its seed, loudness and timing; takes
marked **clipped** or **long?** are probably bad (distorted, or the engine rambled). Picks are kept in the browser
until you download them: **Download chosen.json** and save it as `tools/voicegen/chosen.json`. **Load chosen.json**
brings earlier picks back.

## 4. Promote into the game

```bash
uv run voicegen.py promote          # refuses if a line has no pick in either language
uv run voicegen.py promote --partial
```

This copies each pick to `public/assets/voice/{pl,en}/<id>.m4a`, deletes clips that are no longer picked, writes
`public/assets/voice/manifest.json`, and checks the total stays under the 1.5 MB budget. Commit `chosen.json`,
`public/assets/voice/` and any change to `lines.json`.

## Other commands

```bash
uv run voicegen.py process --force  # re-trim and re-encode every take in out/ (after changing the settings)
uv run voicegen.py preview          # rebuild out/preview.html
uv run voicegen.py --help
```

## Changing a line

Edit its text in `lines.json` and regenerate it with `--force`: `generate --lines hello --force`. Keep the ids:
the game finds clips by id. A new line needs a new id, and the game code that plays it.
