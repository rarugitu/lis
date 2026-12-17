/**
 * mus-farm: the daytime farm theme (task T13). C major, 96 BPM, 54 bars (~2:15 loop). Light and bouncy.
 * Marimba and flute lead, off-beat ukulele stabs, bouncy bass pluck, shaker.
 *
 *   bars  0–3   Intro   ukulele stabs, marimba motif
 *   bars  4–11  A1      marimba theme A
 *   bars 12–19  A2      flute theme A over a strummed ukulele, a whisper of kick
 *   bars 20–27  B1      marimba theme B, marimba arpeggios
 *   bars 28–35  A3      marimba theme A with a new, higher ending; the ukulele answers in the gaps
 *   bars 36–43  C       breakdown: finger-picking, flute theme C
 *   bars 44–51  B2      flute theme B, marimba arpeggios
 *   bars 52–53  Turn    marimba run that leads back to the intro
 */
import { arp, bass, fingerpick, humanize, kicks, mel, prog, score, shake, skank, strum, STRUM_CALM, STRUM_SPARSE } from './dsl.ts';
import type { Track } from './types.ts';

const BAR = 4;
export const FARM_PA = prog('C:4 Am:4 C:4 G:4 C:4 Am:4 G:4 C:4');
export const FARM_PB = prog('F:4 G:4 Em:4 Am:4 F:4 G:4 C:4 G:4');
const PC = prog('Am:4 F:4 C:4 G:4 Am:4 F:4 C:4 G:4');
const PI = prog('C:4 Am:4 F:4 G:4');

export const FARM_A_HEAD =
  'C5:.5 C5:.5 E5:.5 G5:.5 A5:1 G5:1 | E5:.5 G5:.5 E5:.5 D5:.5 C5:2 | D5:.5 D5:.5 E5:.5 G5:.5 A5:.5 G5:.5 E5:1 | D5:1 E5:.5 D5:.5 G4:2';
export const FARM_A_END1 = 'C5:.5 C5:.5 E5:.5 G5:.5 A5:1 C6:1 | D6:.5 C6:.5 A5:.5 G5:.5 E5:2 | G5:.5 A5:.5 G5:.5 E5:.5 D5:1 E5:.5 D5:.5 | C5:2 _:2';
export const FARM_A_END2 = 'E5:.5 G5:.5 A5:.5 C6:.5 D6:1 C6:1 | A5:.5 C6:.5 A5:.5 G5:.5 E5:1 _:1 | D5:.5 E5:.5 G5:.5 A5:.5 G5:1 D5:1 | C5:1 G4:.5 C5:.5 _:2';
const THEME_B =
  'A5:1 C6:.5 A5:.5 G5:1 E5:1 | D5:1 G5:1 D6:1.5 C6:.5 | E5:.5 G5:.5 E5:.5 D5:.5 E5:2 | A4:1 C5:1 E5:2 |' +
  'C6:1 A5:.5 C6:.5 A5:1 G5:1 | G5:.5 A5:.5 G5:.5 D5:.5 G5:2 | E5:1 G5:.5 E5:.5 C5:1 E5:1 | D5:2 G4:1 _:1';
const THEME_C = 'E5:2 A5:2 | C6:3 A5:1 | G5:2 E5:1 C5:1 | D5:4 | E5:1 A5:1 C6:1 E6:1 | D6:2 C6:1 A5:1 | G5:1.5 E5:.5 C5:1 E5:1 | D5:3 _:1';
const ANSWERS = '_:4 | _:3 G5:.5 A5:.5 | _:4 | _:4 | _:4 | _:3 C6:.5 A5:.5 | _:4 | _:2 E5:.5 G5:.5 A5:.5 C6:.5';
export const FARM_TURN = 'A4:.5 C5:.5 D5:.5 E5:.5 G5:.5 A5:.5 C6:1 | D6:1 _:.5 G5:.5 A5:.5 G5:.5 D5:1';

export function farm(): Track {
  const s = score(96);
  let t = 0;
  // Intro
  skank(s, t, PI, 0.45);
  bass(s, t, PI, 'bounce', 0.55);
  mel(s, 'marimba', t, '_:4 | _:4 | C5:.5 D5:.5 E5:.5 G5:.5 A5:1 G5:1 | E5:.5 D5:.5 C5:1 D5:2', { vel: 0.6 });
  t += 4 * BAR;
  // A1
  mel(s, 'marimba', t, `${FARM_A_HEAD} | ${FARM_A_END1}`, { vel: 0.8 });
  skank(s, t, FARM_PA, 0.5);
  bass(s, t, FARM_PA, 'bounce', 0.7);
  shake(s, t, 8, 0.4);
  t += 8 * BAR;
  // A2
  mel(s, 'flute', t, `${FARM_A_HEAD} | ${FARM_A_END1}`, { vel: 0.8, legato: 0.9 });
  strum(s, t, FARM_PA, STRUM_CALM, 0.5);
  bass(s, t, FARM_PA, 'roots', 0.7);
  shake(s, t, 8, 0.45);
  kicks(s, t, 8, [0, 2], 0.45);
  t += 8 * BAR;
  // B1
  mel(s, 'marimba', t, THEME_B, { vel: 0.8 });
  arp(s, t, FARM_PB, 0.25);
  strum(s, t, FARM_PB, STRUM_SPARSE, 0.5);
  bass(s, t, FARM_PB, 'roots', 0.7);
  shake(s, t, 8, 0.45, true);
  t += 8 * BAR;
  // A3
  mel(s, 'marimba', t, `${FARM_A_HEAD} | ${FARM_A_END2}`, { vel: 0.85 });
  mel(s, 'pizz', t, ANSWERS, { vel: 0.7 });
  skank(s, t, FARM_PA, 0.5);
  bass(s, t, FARM_PA, 'bounce', 0.7);
  shake(s, t, 8, 0.5, true);
  kicks(s, t, 8, [0], 0.45);
  t += 8 * BAR;
  // C (breakdown)
  mel(s, 'flute', t, THEME_C, { vel: 0.7 });
  fingerpick(s, t, PC, 0.45);
  bass(s, t, PC, 'whole', 0.55);
  shake(s, t + 4 * BAR, 4, 0.3);
  t += 8 * BAR;
  // B2
  mel(s, 'flute', t, THEME_B, { vel: 0.75, legato: 0.9 });
  arp(s, t, FARM_PB, 0.3);
  strum(s, t, FARM_PB, STRUM_CALM, 0.5);
  bass(s, t, FARM_PB, 'roots', 0.7);
  shake(s, t, 8, 0.5);
  t += 8 * BAR;
  // Turn
  mel(s, 'marimba', t, FARM_TURN, { vel: 0.75 });
  skank(s, t, prog('F:4 G:4'), 0.45);
  bass(s, t, prog('F:4 G:4'), 'roots', 0.65);
  t += 2 * BAR;

  humanize(s.events, 'mus-farm', 0.005, 0.07, s.bpm);
  return {
    id: 'mus-farm', bpm: s.bpm, beats: t, loop: true, events: s.events, level: 0.85,
    mix: {
      marimba: { gain: 0.55, pan: 0.15 },
      flute: { gain: 0.24, pan: 0.05 },
      pizz: { gain: 0.45, pan: -0.3 },
      pluck: { gain: 0.5, pan: -0.25 },
      bass: { gain: 0.45, pan: 0 },
      shaker: { gain: 0.45, pan: 0.35 },
      kick: { gain: 0.35, pan: 0 },
    },
  };
}
