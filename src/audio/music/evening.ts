/**
 * mus-evening: the calm evening theme while the fox and the farmer count the day's eggs (task T13, §3.6.3).
 * C major, 72 BPM, 18 bars (~1:00 loop). A lullaby: finger-picked ukulele, soft flute, marimba, chimes. No drums.
 *
 *   bars  0–1   Intro   finger-picking, a chime
 *   bars  2–9   A       flute lullaby
 *   bars 10–17  B       soft marimba tune, the flute holds long notes under it
 */
import { bass, fingerpick, humanize, mel, note, prog, score } from './dsl.ts';
import type { Track } from './types.ts';

const BAR = 4;
const PA = prog('C:4 Am:4 F:4 C:4 F:4 C:4 Dm:4 G:4');
const PB = prog('Am:4 F:4 C:4 G:4 Am:4 F:4 C:4 G:4');
const LULLABY = 'E5:2 G5:2 | A5:3 G5:1 | A5:2 C6:1 A5:1 | G5:4 | A5:1.5 G5:.5 E5:2 | G5:1 E5:1 C5:2 | D5:2 E5:1 D5:1 | D5:3 _:1';
const THEME_B = 'E5:1 A5:1 C6:1 A5:1 | C6:1 A5:1 G5:2 | E5:1 G5:1 C6:2 | D6:2 G5:2 | A5:1 C6:1 E6:1 C6:1 | A5:2 C6:2 | G5:1 E5:1 C5:2 | D5:2 G4:2';
const LONG_B = 'C5:4 | A4:4 | G4:4 | D5:4 | C5:4 | A4:4 | E5:4 | D5:4';

export function evening(): Track {
  const s = score(72);
  let t = 0;
  fingerpick(s, t, prog('C:4 C6:4'), 0.4);
  bass(s, t, prog('C:4 C6:4'), 'whole', 0.45);
  note(s, 'chime', t, 'G6', 2, 0.35);
  note(s, 'chime', t + BAR, 'E6', 2, 0.3);
  t += 2 * BAR;
  mel(s, 'flute', t, LULLABY, { vel: 0.7, legato: 0.95 });
  fingerpick(s, t, PA, 0.4);
  bass(s, t, PA, 'whole', 0.5);
  t += 8 * BAR;
  mel(s, 'marimba', t, THEME_B, { vel: 0.55 });
  mel(s, 'flute', t, LONG_B, { vel: 0.35 });
  fingerpick(s, t, PB, 0.38);
  bass(s, t, PB, 'whole', 0.5);
  note(s, 'chime', t + 4 * BAR, 'C7', 2, 0.25);
  t += 8 * BAR;

  humanize(s.events, 'mus-evening', 0.006, 0.05, s.bpm);
  return {
    id: 'mus-evening', bpm: s.bpm, beats: t, loop: true, events: s.events, level: 0.95,
    mix: {
      pluck: { gain: 0.55, pan: -0.2 },
      flute: { gain: 0.26, pan: 0.05 },
      marimba: { gain: 0.45, pan: 0.2 },
      chime: { gain: 0.2, pan: 0.1 },
      bass: { gain: 0.5, pan: 0 },
    },
  };
}
