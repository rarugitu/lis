/**
 * Character animation choice (T11, PRD §3.2–§3.6, Appendix B.5): every state of the fox, the hens and the farmer
 * maps to an animation that exists in the templates, in every one of the 8 facings (NW, W and SW mirrored, D31);
 * the sack has three sizes (§3.4.2); no effect flashes more than 3 times per second.
 */
import { describe, expect, it } from 'vitest';
import { ASSETS, getSpec, type Facing8 } from '../../src/assets/spec.ts';
import { newFox, sackStage } from '../../src/sim/fox.ts';
import { newHen } from '../../src/sim/hens.ts';
import { outcomeOf, type Delivery } from '../../src/sim/delivery.ts';
import { T } from '../../src/sim/tuning.ts';
import { FOX_STATES, HEN_STATES, deliverySackHens, farmerAnim, foxAnim, foxShadow, henAnim, sackVariant, type AnimPick } from '../../src/render/anims.ts';
import { facingFor, pickFrame } from '../../src/render/sheets.ts';
import { SPARKLE_GAP_MS } from '../../src/render/fx.ts';

const ALL8: Facing8[] = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];

/** The animation exists, and a frame can be found for it in every facing. */
function playable(id: string, pick: AnimPick) {
  const spec = getSpec(id);
  expect(spec.anims.map((a) => a.name), `${id} has no ${pick.anim}`).toContain(pick.anim);
  for (const f of ALL8) {
    const fr = pickFrame(id, pick.anim, pick.ms, f, null, pick.frame);
    const a = spec.anims.find((x) => x.name === pick.anim)!;
    expect(fr.frame).toBeGreaterThanOrEqual(0);
    expect(fr.frame).toBeLessThan(a.frames);
  }
}

const delivery = (phase: Delivery['phase'], hens: number, n: number, counted = 0): Delivery =>
  ({ task: { n, deliveries: 1 }, hens, outcome: outcomeOf(hens, n), first: true, phase, t: 100, phaseT: 10, counted, reward: null });

describe('every sim state maps to an animation (T11)', () => {
  it('the fox, in every state, with and without a delivery, the sack view open or not', () => {
    for (const state of FOX_STATES) {
      const f = newFox(5, 5);
      f.state = state;
      for (const t of [0, 3, 10, 40]) {
        f.stateT = t;
        f.pounce = state === 'pounce' ? { fromX: 5, fromY: 5, toX: 6, toY: 6, t, henId: null } : null;
        for (const d of [null, delivery('count', 4, 4), delivery('verdict', 4, 4), delivery('verdict', 5, 4), delivery('verdict', 3, 4), delivery('back', 5, 4), delivery('celebrate', 4, 4)]) {
          for (const sackT of [null, 20]) {
            playable('fox', foxAnim(f, { now: 1234 + t * 17, delivery: d, sackT, evening: false, oneShot: null }));
          }
        }
        playable('fox', foxAnim(f, { now: 50, delivery: null, sackT: null, evening: false, oneShot: { anim: 'release', at: 0 } }));
      }
    }
  });

  it('the pounce: crouch, then the air frames follow the arc', () => {
    const f = newFox(5, 5);
    f.state = 'pounce';
    const at = (t: number) => { f.pounce = { fromX: 5, fromY: 5, toX: 6, toY: 6, t, henId: null }; return foxAnim(f, { now: 0, delivery: null, sackT: null, evening: false, oneShot: null }); };
    expect(at(1).anim).toBe('pounce-crouch');
    expect(at(8)).toMatchObject({ anim: 'pounce-air', frame: 0 });
    expect(at(T.pounceTicks - 1)).toMatchObject({ anim: 'pounce-air', frame: 1 });
  });

  it('the fox looks happy for exactly N and sheepish for a wrong count (§3.5.3)', () => {
    const f = newFox(5, 5);
    f.state = 'give';
    const c = (d: Delivery) => foxAnim(f, { now: 0, delivery: d, sackT: null, evening: false, oneShot: null }).anim;
    expect(c(delivery('count', 4, 4))).toBe('give');
    expect(c(delivery('verdict', 4, 4))).toBe('happy');
    expect(c(delivery('verdict', 6, 4))).toBe('oops');
    expect(c(delivery('verdict', 2, 4))).toBe('oops');
  });

  it('a hen, in every state, walking or standing', () => {
    for (const state of HEN_STATES) {
      const h = newHen(7, 3, 3, state);
      for (const t of [0, 10, 100]) {
        h.stateT = t;
        for (const goal of [null, { x: 4, y: 4 }]) {
          h.goal = goal;
          for (const now of [0, 333, 1000, 5000]) playable('hen', henAnim(h, now));
        }
      }
    }
    const hide = newHen(1, 3, 3, 'hide');
    expect(henAnim(hide, 0).anim).toBe('hide');
    expect(henAnim(newHen(1, 3, 3, 'tired'), 0).anim).toBe('sit');
    expect(henAnim(newHen(1, 3, 3, 'flee'), 0).anim).toBe('run');
  });

  it('the farmer, in every delivery phase and outcome, and in the evening (§3.5, §3.6.3)', () => {
    const at = (d: Delivery | null, evening = false, countAt: number | null = null) => farmerAnim({ now: 900, delivery: d, evening, countAt });
    for (const d of [null, delivery('count', 4, 4, 2), delivery('verdict', 4, 4), delivery('verdict', 6, 4), delivery('verdict', 2, 4), delivery('back', 6, 4), delivery('celebrate', 4, 4)]) {
      for (const countAt of [null, 700]) playable('farmer', at(d, false, countAt));
    }
    playable('farmer', at(null, true));
    expect(at(null).anim).toBe('idle');
    expect(at(delivery('count', 4, 4, 1), false, 800).anim).toBe('count');
    expect(at(delivery('verdict', 4, 4)).anim).toBe('cheer');
    expect(at(delivery('verdict', 6, 4)).anim).toBe('point');
    expect(at(delivery('verdict', 2, 4)).anim).toBe('shrug');
    expect(at(delivery('back', 2, 4)).anim).toBe('give-back');
    expect(at(null, true).anim).toBe('wave');
  });
});

describe('facings (AT-04, D31)', () => {
  it('NW, W and SW are NE, E and SE mirrored; S-and-SE-only animations pick the nearest, mirrored as needed', () => {
    const fox = getSpec('fox');
    expect(facingFor(fox, 'run', 'W')).toEqual({ facing: 'E', flip: true });
    expect(facingFor(fox, 'run', 'NW')).toEqual({ facing: 'NE', flip: true });
    expect(facingFor(fox, 'run', 'SW')).toEqual({ facing: 'SE', flip: true });
    expect(facingFor(fox, 'run', 'N')).toEqual({ facing: 'N', flip: false });
    expect(facingFor(fox, 'give', 'SW')).toEqual({ facing: 'SE', flip: true });
    expect(facingFor(fox, 'give', 'E')).toEqual({ facing: 'SE', flip: false });
    expect(facingFor(fox, 'give', 'W')).toEqual({ facing: 'SE', flip: true });
    expect(facingFor(fox, 'happy', 'NE').facing).toBe('S');
    expect(facingFor(getSpec('fx-heart'), 'beat', 'E')).toEqual({ facing: null, flip: false });
  });
});

describe('the sack and the shadows (§3.4.2, AT-02)', () => {
  it('the sack grows at 5 and 9 hens', () => {
    const v = (n: number) => sackVariant(sackStage(n));
    expect([0, 1, 4, 5, 8, 9, 12].map(v)).toEqual([null, 'few', 'few', 'many', 'many', 'full', 'full']);
    for (const s of ['few', 'many', 'full', 'empty']) expect(getSpec('fox-sack').variants).toContain(s);
  });

  it("at the farmer's feet the sack empties as he counts, and fills again when the hens go back (D4)", () => {
    expect(deliverySackHens(delivery('count', 6, 4, 2))).toBe(4);
    expect(deliverySackHens(delivery('verdict', 6, 4, 6))).toBe(0);
    expect(deliverySackHens(delivery('back', 6, 4, 6))).toBe(6);
    expect(deliverySackHens(delivery('celebrate', 4, 4, 4))).toBeNull();
  });

  it("the fox's shadow shrinks as it rises", () => {
    expect([0, T.pounceHeight * 0.5, T.pounceHeight].map(foxShadow)).toEqual(['l', 'm', 's']);
    expect(getSpec('shadow-fox').variants).toEqual(['l', 'm', 's']);
  });
});

describe('no flashing (T11)', () => {
  it('no looping effect or character animation cycles more than 3 times per second; sparkles are spaced', () => {
    for (const spec of ASSETS.filter((a) => a.group === 'fx')) {
      for (const a of spec.anims) if (a.loop === true && a.frames > 1) expect(a.frames * a.ms, `${spec.id}:${a.name}`).toBeGreaterThanOrEqual(1000 / 3);
    }
    expect(SPARKLE_GAP_MS).toBeGreaterThanOrEqual(1000 / 3);
  });
});
