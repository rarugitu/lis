/**
 * mus-farm-b: the farm theme's variation (task T13, D37). C major, 100 BPM, 36 bars (~1:26 loop). Playful.
 * The same tune in new clothes, plus a new middle section, so a 10-minute day doesn't loop tiresomely.
 *
 *   bars  0–1   Intro   ukulele stabs
 *   bars  2–9   A       flute plays theme A over finger-picking (gentle)
 *   bars 10–17  A'      marimba theme A with the higher ending; stabs, bouncy bass, shaker
 *   bars 18–25  D       a new marimba tune over a sparse strum
 *   bars 26–33  A''     marimba theme A, the ukulele plucks the tune an octave down
 *   bars 34–35  Turn    marimba run back to the top
 */
import { bass, fingerpick, humanize, mel, prog, score, shake, skank, strum, STRUM_SPARSE } from './dsl.ts';
import { FARM_A_END1, FARM_A_END2, FARM_A_HEAD, FARM_PA, FARM_TURN } from './farm.ts';
import type { Track } from './types.ts';

const BAR = 4;
const PD = prog('C:4 G:4 Am:4 Em:4 F:4 C:4 Dm:4 G:4');
const THEME_D =
  'G5:1 E5:1 G5:1 C6:1 | D6:1 C6:.5 D6:.5 G5:2 | A5:1 G5:.5 A5:.5 C6:1 A5:1 | G5:1.5 E5:.5 G5:2 |' +
  'A5:.5 G5:.5 A5:.5 C6:.5 A5:1 G5:1 | E5:1 G5:1 C5:2 | D5:1 E5:.5 D5:.5 A4:1 D5:1 | G4:1 A4:1 D5:1 _:1';

export function farmB(): Track {
  const s = score(100);
  let t = 0;
  skank(s, t, prog('C:4 G:4'), 0.45);
  bass(s, t, prog('C:4 G:4'), 'bounce', 0.6);
  t += 2 * BAR;
  // A: gentle
  mel(s, 'flute', t, `${FARM_A_HEAD} | ${FARM_A_END1}`, { vel: 0.75, legato: 0.85 });
  fingerpick(s, t, FARM_PA, 0.45);
  bass(s, t, FARM_PA, 'whole', 0.55);
  t += 8 * BAR;
  // A': bouncy
  mel(s, 'marimba', t, `${FARM_A_HEAD} | ${FARM_A_END2}`, { vel: 0.8 });
  skank(s, t, FARM_PA, 0.5);
  bass(s, t, FARM_PA, 'bounce', 0.7);
  shake(s, t, 8, 0.4);
  t += 8 * BAR;
  // D: new tune
  mel(s, 'marimba', t, THEME_D, { vel: 0.8 });
  strum(s, t, PD, STRUM_SPARSE, 0.45);
  bass(s, t, PD, 'roots', 0.7);
  shake(s, t, 8, 0.35);
  t += 8 * BAR;
  // A'': marimba and pizzicato in octaves
  mel(s, 'marimba', t, `${FARM_A_HEAD} | ${FARM_A_END1}`, { vel: 0.8 });
  mel(s, 'pizz', t, `${FARM_A_HEAD} | ${FARM_A_END1}`, { vel: 0.5, octave: -1 });
  skank(s, t, FARM_PA, 0.45);
  bass(s, t, FARM_PA, 'bounce', 0.7);
  shake(s, t, 8, 0.45, true);
  t += 8 * BAR;
  mel(s, 'marimba', t, FARM_TURN, { vel: 0.75 });
  skank(s, t, prog('F:4 G:4'), 0.45);
  bass(s, t, prog('F:4 G:4'), 'roots', 0.65);
  t += 2 * BAR;

  humanize(s.events, 'mus-farm-b', 0.005, 0.07, s.bpm);
  return {
    id: 'mus-farm-b', bpm: s.bpm, beats: t, loop: true, events: s.events, level: 0.88,
    mix: {
      marimba: { gain: 0.55, pan: 0.15 },
      flute: { gain: 0.24, pan: 0.05 },
      pizz: { gain: 0.45, pan: -0.3 },
      pluck: { gain: 0.5, pan: -0.25 },
      bass: { gain: 0.42, pan: 0 },
      shaker: { gain: 0.45, pan: 0.35 },
    },
  };
}
