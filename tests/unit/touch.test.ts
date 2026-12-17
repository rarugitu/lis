import { describe, expect, it } from 'vitest';
import { isIPad, isTablet, touchLayout, touchRects, touchTarget, wheelDirs } from '../../src/input/touch.ts';
import { InputManager, KEYBOARD_KEY, TOUCH_KEY } from '../../src/input/input.ts';

const manager = () => new InputManager({ getGamepads: () => [] });

describe('which devices get the on-screen controls (§5, task T09)', () => {
  it('an iPad, also when Safari says it is a Mac', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
    expect(isIPad({ userAgent: mac, maxTouchPoints: 5 })).toBe(true);
    expect(isIPad({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', maxTouchPoints: 5 })).toBe(true);
    expect(isIPad({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    expect(isIPad({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', maxTouchPoints: 10 })).toBe(false);
    expect(isIPad({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 })).toBe(false);
  });
  it('tablets with a shorter side of at least 600 CSS px; not phones, not touch laptops', () => {
    const tab = 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
    const phone = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
    const env = (userAgent: string, fingerFirst: boolean, screenW: number, screenH: number, maxTouchPoints = 10) => ({ userAgent, maxTouchPoints, fingerFirst, screenW, screenH });
    expect(isTablet(env(mac, false, 1180, 820, 5))).toBe(true); // iPad 10th gen, whatever it reports
    expect(isTablet(env(mac, false, 820, 1180, 5))).toBe(true); // ... held upright
    expect(isTablet(env(tab, true, 1280, 800))).toBe(true);
    expect(isTablet(env(tab, true, 960, 600))).toBe(true); // right at the line
    expect(isTablet(env(phone, true, 915, 412))).toBe(false);
    expect(isTablet(env(mac, false, 390, 844, 5))).toBe(false); // an iPhone asking for the desktop site
    expect(isTablet(env('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142', false, 1440, 960))).toBe(false);
    expect(isTablet(env(mac, false, 1512, 982, 0))).toBe(false); // a Mac
  });
});

describe('the layout (§5)', () => {
  for (const [w, h] of [[480, 270], [590, 410], [640, 270]]) {
    it(`fits a ${w}×${h} picture with nothing overlapping`, () => {
      const l = touchLayout(w, h);
      const all = [l.wheel, l.pause, ...l.buttons];
      for (const c of all) {
        expect(c.x - c.r).toBeGreaterThanOrEqual(0); expect(c.x + c.r).toBeLessThanOrEqual(w);
        expect(c.y - c.r).toBeGreaterThanOrEqual(0); expect(c.y + c.r).toBeLessThanOrEqual(h);
      }
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r + 6)));
      // The wheel under the left thumb, the buttons under the right one; pounce is the big one.
      expect(l.wheel.x + l.wheel.r).toBeLessThan(w / 2 - 60);
      for (const b of l.buttons) { expect(b.x - b.r).toBeGreaterThan(w / 2 + 60); expect(touchTarget(l, b.x, b.y)).toBe(b.btn); }
      expect(l.buttons[0]).toMatchObject({ btn: 'south' });
      expect(l.buttons[0].r).toBeGreaterThan(l.buttons[1].r);
      expect(touchTarget(l, l.wheel.x, l.wheel.y)).toBe('wheel');
      expect(touchTarget(l, l.pause.x, l.pause.y)).toBe('pause');
      expect(touchTarget(l, w / 2, h / 2)).toBe(null); // the farm: tap-to-move
      expect(touchRects(l)).toHaveLength(5);
    });
  }
  it('a finger a little past a button still presses it', () => {
    const l = touchLayout(590, 410);
    const big = l.buttons[0];
    expect(touchTarget(l, big.x + big.r + 4, big.y)).toBe('south');
    expect(touchTarget(l, big.x + big.r + 12, big.y)).toBe(null);
  });
});

describe('the direction wheel (§5, from Żaba)', () => {
  it('a quarter is its arrow; near the line between two quarters both count', () => {
    const at = (deg: number, prev: Parameters<typeof wheelDirs>[2] = []) => wheelDirs(Math.cos((deg * Math.PI) / 180) * 20, Math.sin((deg * Math.PI) / 180) * 20, prev);
    expect([at(0), at(90), at(180), at(270)]).toEqual([['right'], ['down'], ['left'], ['up']]);
    expect([at(45), at(135), at(225), at(315)]).toEqual([['right', 'down'], ['down', 'left'], ['left', 'up'], ['up', 'right']]);
    expect([at(25), at(-25)]).toEqual([['right'], ['right']]);
    for (let a = 0; a < 360; a++) expect(at(a).length).toBeGreaterThan(0);
    // The hub has no direction of its own; wobbling over an edge keeps it, clearly crossing it changes it.
    expect(wheelDirs(1, 1, [])).toEqual([]);
    expect(at(30, ['right'])).toEqual(['right']);
    expect(at(36, ['right'])).toEqual(['right', 'down']);
    expect(at(180, ['right'])).toEqual(['left']);
  });
  it('runs diagonally with one thumb on the line or with two fingers', () => {
    for (const fingers of [[['up', 'right']], [['up'], ['right']]] as const) {
      const im = manager();
      im.touch.enabled = true;
      fingers.forEach((dirs, i) => im.touch.press(i, [...dirs]));
      im.poll(0);
      const p = im.takePlayerInput();
      expect(p.mx).toBeCloseTo(Math.SQRT1_2); expect(p.my).toBeCloseTo(-Math.SQRT1_2);
    }
  });
});

describe('the touch screen as a controller (§5)', () => {
  it('steer with one finger, pounce with another; the same PlayerInput as a controller', () => {
    const im = manager();
    im.touch.enabled = true;
    im.touch.press(1, ['left']);
    im.poll(0);
    expect(im.active).toBe(TOUCH_KEY);
    im.takePlayerInput();
    im.touch.press(2, ['south']);
    im.poll(16);
    expect(im.takePlayerInput()).toMatchObject({ mx: -1, my: 0, pounce: true, any: true });
    im.poll(32);
    expect(im.takePlayerInput()).toMatchObject({ mx: -1, pounce: false });
    im.touch.release(1);
    im.poll(48);
    expect(im.takePlayerInput()).toMatchObject({ mx: 0, my: 0 });
    im.touch.press(3, ['west']); im.poll(64);
    expect(im.takePlayerInput()).toMatchObject({ release: true });
    im.touch.press(4, ['north']); im.poll(80);
    expect(im.takePlayerInput()).toMatchObject({ sack: true });
    im.touch.press(5, ['start']); im.poll(96);
    expect(im.takePlayerInput()).toMatchObject({ pause: true });
  });
  it('a tap shorter than one frame counts once', () => {
    const im = manager();
    im.touch.enabled = true;
    im.touch.press(1, ['north']); im.touch.release(1);
    im.poll(0);
    expect(im.takePlayerInput().sack).toBe(true);
    im.poll(16);
    expect(im.takePlayerInput().sack).toBe(false);
  });
  it('the keyboard takes over from the touch screen and back (D15)', () => {
    const im = manager();
    im.touch.enabled = true;
    im.touch.press(1, ['south']); im.touch.release(1);
    im.poll(0);
    expect(im.active).toBe(TOUCH_KEY);
    im.keyDown('Space'); im.poll(16);
    expect(im.active).toBe(KEYBOARD_KEY);
    im.keyUp('Space');
    im.touchTakeOver();
    expect(im.active).toBe(TOUCH_KEY);
  });
  it('is not there without a touch screen', () => {
    const im = manager();
    im.poll(0);
    expect(im.controllers.has(TOUCH_KEY)).toBe(false);
  });
});
