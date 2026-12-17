import { describe, expect, it, vi } from 'vitest';
import { decodeHat, familyOf, modelKey, parseIds, profileFor, STANDARD_PROFILE } from '../../src/input/profiles.ts';
import { InputManager, KEYBOARD_KEY } from '../../src/input/input.ts';

describe('controller identification (PRD §5)', () => {
  it('parses vendor/product from Chrome and Firefox id strings', () => {
    expect(parseIds('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toEqual({ vendor: '054c', product: '0ce6' });
    expect(parseIds('54c-ce6-DualSense Wireless Controller')).toEqual({ vendor: '054c', product: '0ce6' });
    expect(parseIds('DualSense Wireless Controller')).toEqual({ vendor: null, product: null });
  });
  it('detects families by vendor first, then by name (Safari gives only the name)', () => {
    expect(familyOf('X (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps');
    expect(familyOf('045e-0b13-Xbox Wireless Controller')).toBe('xbox');
    expect(familyOf('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(familyOf('DualSense Wireless Controller')).toBe('ps');
    expect(familyOf('Some HID Gamepad')).toBe('generic');
  });
  it('uses the standard layout when the browser reports it, built-in profiles otherwise', () => {
    expect(profileFor({ id: 'x (Vendor: 054c Product: 0ce6)', mapping: 'standard' }, {})).toBe(STANDARD_PROFILE);
    expect(profileFor({ id: 'DualSense (Vendor: 054c Product: 0ce6)', mapping: '' }, {}).hatAxis).toBe(9);
    expect(profileFor({ id: 'Some HID pad (Vendor: 1234 Product: 5678)', mapping: '' }, {})).toBe(STANDARD_PROFILE);
    const saved = { [modelKey('Pad (Vendor: 1234 Product: 5678)')]: { buttons: { south: 7 }, axes: { lx: 0, ly: 1, rx: 2, ry: 3 } } };
    expect(profileFor({ id: 'Pad (Vendor: 1234 Product: 5678)', mapping: 'standard' }, saved).buttons.south).toBe(7);
  });
  it('decodes D-pad hat axes', () => {
    expect(decodeHat(-1)).toMatchObject({ up: true, right: false });
    expect(decodeHat(-1 + 2 / 7 * 2)).toMatchObject({ right: true, up: false });
    expect(decodeHat(1.2857)).toEqual({ up: false, down: false, left: false, right: false });
    expect(decodeHat(0)).toEqual({ up: false, down: false, left: false, right: false });
  });
});

const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
/** W3C standard gamepad button indices. */
const B = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, home: 16, touchpad: 17 } as const;

function fakePad(index: number, pressed: number[] = [], axes = [0, 0, 0, 0], id = DUALSENSE) {
  return {
    id, index, connected: true, mapping: 'standard',
    buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0, touched: false })),
    axes, timestamp: 0, hapticActuators: [], vibrationActuator: null,
  } as unknown as Gamepad;
}

/** An InputManager reading a list of fake pads that the test can swap. */
function rig(initial: (Gamepad | null)[] = [fakePad(0)]) {
  const r = { pads: initial, t: 0, im: null as unknown as InputManager };
  r.im = new InputManager({ getGamepads: () => r.pads });
  return {
    im: r.im,
    /** Set the pads and poll one rendered frame. */
    frame(pads?: (Gamepad | null)[]) { if (pads) r.pads = pads; r.t += 16; r.im.poll(r.t); },
    /** Press a button on pad 0 (one frame down), take the tick's input, release it. */
    press(button: number) {
      this.frame([fakePad(0, [button])]);
      const inp = r.im.takePlayerInput();
      this.frame([fakePad(0)]);
      r.im.takePlayerInput();
      return inp;
    },
  };
}

describe('the DualSense button map (PRD §5)', () => {
  it('✕ and every shoulder button and trigger pounce', () => {
    const r = rig();
    r.frame();
    for (const b of [B.south, B.l1, B.r1, B.l2, B.r2]) expect(r.press(b)).toMatchObject({ pounce: true, release: false, sack: false, any: true });
  });
  it('□ releases a hen, △ opens the sack, ○ is back, Options pauses', () => {
    const r = rig();
    r.frame();
    expect(r.press(B.west)).toMatchObject({ release: true, pounce: false, sack: false, back: false, pause: false });
    expect(r.press(B.north)).toMatchObject({ sack: true, pounce: false, release: false });
    expect(r.press(B.east)).toMatchObject({ back: true, pounce: false });
    expect(r.press(B.start)).toMatchObject({ pause: true, pounce: false });
  });
  it('the Home/PS button is never needed and never counts', () => {
    const r = rig();
    r.frame();
    expect(r.press(B.home)).toMatchObject({ pounce: false, release: false, sack: false, back: false, pause: false, any: false });
    expect(r.im.active).toBeNull();
  });
  it('buttons fire on the press edge only', () => {
    const r = rig();
    r.frame();
    r.frame([fakePad(0, [B.south, B.west])]);
    expect(r.im.takePlayerInput()).toMatchObject({ pounce: true, release: true, any: true });
    r.frame(); // still held: no new edges
    expect(r.im.takePlayerInput()).toMatchObject({ pounce: false, release: false, any: false });
  });
  it('a light pull of a trigger is not a pounce', () => {
    const r = rig();
    r.frame();
    const pad = fakePad(0, [B.r2]);
    (pad.buttons as unknown as { pressed: boolean; value: number }[])[B.r2].value = 0.3;
    r.frame([pad]);
    expect(r.im.takePlayerInput().pounce).toBe(false);
  });
});

describe('movement (PRD §3.2, §5)', () => {
  it('the left stick, the right stick and the D-pad all move', () => {
    const r = rig();
    r.frame([fakePad(0, [], [-1, 0, 0, 0])]);
    expect(r.im.takePlayerInput()).toMatchObject({ mx: -1, my: 0 });
    r.frame([fakePad(0, [], [0, 0, 0, 0])]);
    r.frame([fakePad(0, [], [0, 0, 0, 1])]);
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: 1 });
    r.frame([fakePad(0, [B.up])]);
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: -1 });
  });
  it('holding any direction gives a unit-length vector, in any of 16 directions on both sticks', () => {
    for (const stick of [0, 2]) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const axes = [0, 0, 0, 0];
        axes[stick] = 0.9 * Math.cos(a); axes[stick + 1] = 0.9 * Math.sin(a);
        const r = rig([fakePad(0)]);
        r.frame();
        r.frame([fakePad(0, [], axes)]);
        const m = r.im.takePlayerInput();
        expect(Math.hypot(m.mx, m.my)).toBeCloseTo(1, 6);
        expect(Math.atan2(m.my, m.mx)).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)), 6);
      }
    }
  });
  it('the D-pad gives 8 unit-length directions', () => {
    const dirs = [[B.up], [B.up, B.right], [B.right], [B.down, B.right], [B.down], [B.down, B.left], [B.left], [B.up, B.left]];
    const seen = new Set<string>();
    for (const d of dirs) {
      const r = rig([fakePad(0, d)]);
      r.frame();
      const m = r.im.takePlayerInput();
      expect(Math.hypot(m.mx, m.my)).toBeCloseTo(1, 9);
      seen.add(`${m.mx.toFixed(3)},${m.my.toFixed(3)}`);
    }
    expect(seen.size).toBe(8);
  });
  it('stick drift under the dead zone never moves the fox and never counts as "any"', () => {
    const r = rig([fakePad(0, [], [0.24, -0.2, 0.2, 0.24])]);
    for (let i = 0; i < 60; i++) {
      r.frame([fakePad(0, [], [0.24 * Math.cos(i), 0.24 * Math.sin(i), 0.2, -0.2])]);
      expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: 0, any: false });
    }
    expect(r.im.active).toBeNull();
  });
  it('a stick resting off-centre after a push stops the fox (hysteresis)', () => {
    const r = rig([fakePad(0, [], [-1, 0, 0, 0])]);
    r.frame();
    expect(r.im.takePlayerInput().mx).toBe(-1);
    r.frame([fakePad(0, [], [-0.3, 0.05, 0, 0])]); // worn stick: doesn't return to the centre
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: 0 });
    r.frame([fakePad(0, [], [-0.45, 0, 0, 0])]); // below the start threshold: still no movement
    expect(r.im.takePlayerInput().mx).toBe(0);
  });
  it('the keyboard: WASD or arrows, diagonals unit length', () => {
    const im = new InputManager({ getGamepads: () => [] });
    im.keyDown('KeyD'); im.keyDown('KeyW'); im.poll(0);
    const m = im.takePlayerInput();
    expect(m.mx).toBeCloseTo(Math.SQRT1_2); expect(m.my).toBeCloseTo(-Math.SQRT1_2);
    im.keyUp('KeyD'); im.keyUp('KeyW');
    im.keyDown('ArrowLeft'); im.poll(16);
    expect(im.takePlayerInput()).toMatchObject({ mx: -1, my: 0 });
    im.keyUp('ArrowLeft'); im.poll(32);
    expect(im.takePlayerInput()).toMatchObject({ mx: 0, my: 0 });
  });
});

describe('the keyboard (PRD §5)', () => {
  const tap = (im: InputManager, code: string, t: number) => { im.keyDown(code); im.keyUp(code); im.poll(t); return im.takePlayerInput(); };
  it('Space pounces, E releases, Q opens the sack, Esc pauses', () => {
    const im = new InputManager({ getGamepads: () => [] });
    expect(tap(im, 'Space', 0)).toMatchObject({ pounce: true, release: false, sack: false, pause: false, any: true });
    expect(tap(im, 'KeyE', 16)).toMatchObject({ release: true, pounce: false });
    expect(tap(im, 'KeyQ', 32)).toMatchObject({ sack: true, release: false });
    expect(tap(im, 'Escape', 48)).toMatchObject({ pause: true, sack: false });
    expect(tap(im, 'KeyZ', 64)).toMatchObject({ pounce: false, any: false });
  });
});

describe('buffering (nothing lost on 120 Hz screens)', () => {
  it('a key pressed and released within one rendered frame reaches the next tick', () => {
    const im = new InputManager({ getGamepads: () => [] });
    im.keyDown('Space'); im.keyUp('Space');
    im.poll(0);
    expect(im.takePlayerInput().pounce).toBe(true);
  });
  it('a press stays until a simulation tick takes it, across frames without a tick, and is taken once', () => {
    const r = rig();
    r.frame();
    r.frame([fakePad(0, [B.south])]); // 120 Hz: pressed in one frame...
    r.frame([fakePad(0)]); // ...released in the next, and no tick ran in between
    expect(r.im.takePlayerInput().pounce).toBe(true);
    expect(r.im.takePlayerInput().pounce).toBe(false);
  });
});

describe('one fox, whoever presses (task T02)', () => {
  it('the first device that presses drives the fox; another can take over any time', () => {
    const r = rig([fakePad(0), fakePad(1, [], [0, 0, 0, 0], 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')]);
    r.frame();
    expect(r.im.active).toBeNull();
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, pounce: false });
    // Pad 1 presses: it drives the fox.
    r.frame([fakePad(0), fakePad(1, [B.south], [0, 0, 0, 0], 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')]);
    expect(r.im.active).toContain('pad:1:');
    expect(r.im.family).toBe('xbox');
    expect(r.im.takePlayerInput().pounce).toBe(true);
    // Pad 0's held D-pad doesn't move the fox until pad 0 presses something new... which a D-pad press is.
    r.frame([fakePad(0, [B.left]), fakePad(1, [], [0, 0, 0, 0], 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')]);
    expect(r.im.active).toContain('pad:0:');
    expect(r.im.takePlayerInput()).toMatchObject({ mx: -1, my: 0 });
    // The keyboard takes over.
    r.im.keyDown('KeyD');
    r.frame([fakePad(0, [B.left]), fakePad(1, [], [0, 0, 0, 0], 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')]);
    expect(r.im.active).toBe(KEYBOARD_KEY);
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 1, my: 0 });
  });
  it('a stick push past the dead zone also picks the controller, but is not "any" (D15)', () => {
    const r = rig([fakePad(0), fakePad(1)]);
    r.frame();
    r.frame([fakePad(0), fakePad(1, [], [0.9, 0, 0, 0])]);
    expect(r.im.active).toContain('pad:1:');
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 1, any: false });
  });
  it('presses on other devices never fire later', () => {
    const r = rig([fakePad(0), fakePad(1)]);
    r.frame([fakePad(0, [B.south]), fakePad(1)]);
    expect(r.im.takePlayerInput().pounce).toBe(true);
    r.frame([fakePad(0), fakePad(1, [B.west])]);
    expect(r.im.takePlayerInput()).toMatchObject({ release: true, pounce: false });
  });
  it('a disconnected controller stops driving the fox', () => {
    const lost: string[] = [];
    const r = rig([fakePad(0)]);
    r.im.onDisconnect = (c) => lost.push(c.key);
    r.frame([fakePad(0, [], [1, 0, 0, 0])]);
    expect(r.im.active).not.toBeNull();
    r.frame([]);
    expect(lost).toHaveLength(1);
    expect(r.im.active).toBeNull();
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: 0 });
  });
  it('ignores Steam/vJoy/ViGEm virtual pads', () => {
    const r = rig([fakePad(0), fakePad(1, [], [0, 0, 0, 0], 'Steam Virtual Gamepad (Vendor: 28de Product: 11ff)')]);
    r.frame();
    expect(r.im.controllers.size).toBe(1);
  });
});

describe('stick calibration (sticks that rest off-centre, trigger axes on non-standard pads)', () => {
  it('axes resting near ±1 (triggers/hats) are never read as a stick', () => {
    const hid = (axes: number[]) => ({ ...fakePad(0, [], axes), mapping: '' }) as unknown as Gamepad;
    const r = rig([hid([0, 0, 0, -1])]); // non-standard pad: "right stick Y" is really a trigger at rest
    r.frame();
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: 0 });
    r.frame([hid([-1, 0, 0, -1])]);
    expect(r.im.takePlayerInput().mx).toBe(-1);
    r.frame([hid([0, 0, 0, -1])]);
    expect(r.im.takePlayerInput()).toMatchObject({ mx: 0, my: 0 });
  });
  it('a stick that keeps resting off-centre becomes the new centre', () => {
    const pads: (Gamepad | null)[] = [fakePad(0, [], [0, 0, 0, 0])];
    let cur = pads;
    const im = new InputManager({ getGamepads: () => cur });
    im.poll(0);
    cur = [fakePad(0, [], [0.4, 0, 0, 0])];
    for (let t = 16; t < 1000; t += 16) im.poll(t);
    im.takePlayerInput();
    // A gentle push from the new rest position isn't a move; a real push is.
    cur = [fakePad(0, [], [0.6, 0, 0, 0])]; im.poll(1016);
    expect(im.takePlayerInput().mx).toBe(0);
    cur = [fakePad(0, [], [-0.7, 0, 0, 0])]; im.poll(1032);
    expect(im.takePlayerInput().mx).toBeLessThan(-0.5);
  });
});

describe('menu input (task T02)', () => {
  it('stick or D-pad to move, South to confirm, East to go back', () => {
    const r = rig();
    r.frame();
    r.frame([fakePad(0, [B.down])]);
    expect(r.im.takeMenuInput()).toMatchObject({ down: true, up: false, confirm: false });
    r.frame([fakePad(0, [], [0.9, 0, 0, 0])]);
    expect(r.im.takeMenuInput()).toMatchObject({ right: true });
    r.frame([fakePad(0, [B.south])]);
    const m = r.im.takeMenuInput();
    expect(m).toMatchObject({ confirm: true, back: false });
    expect(m.from).toContain('pad:0:');
    r.frame([fakePad(0, [B.east])]);
    expect(r.im.takeMenuInput()).toMatchObject({ back: true, confirm: false });
  });
  it('holding a direction repeats after a delay', () => {
    const r = rig();
    r.frame([fakePad(0, [B.down])]);
    expect(r.im.takeMenuInput().down).toBe(true);
    r.frame();
    expect(r.im.takeMenuInput().down).toBe(false);
    let repeats = 0;
    for (let i = 0; i < 60; i++) { r.frame(); if (r.im.takeMenuInput().down) repeats++; }
    expect(repeats).toBeGreaterThan(2);
  });
  it('arrows, Enter and Esc on the keyboard', () => {
    const im = new InputManager({ getGamepads: () => [] });
    const key = (code: string, t: number) => { im.keyDown(code); im.keyUp(code); im.poll(t); return im.takeMenuInput(); };
    expect(key('ArrowUp', 0)).toMatchObject({ up: true, from: KEYBOARD_KEY });
    expect(key('ArrowRight', 16)).toMatchObject({ right: true, up: false });
    expect(key('Enter', 32)).toMatchObject({ confirm: true });
    expect(key('Escape', 48)).toMatchObject({ back: true, confirm: false });
  });
  it('menu input consumes the presses, so they never reach the fox', () => {
    const r = rig();
    r.frame([fakePad(0, [B.south])]);
    r.im.takeMenuInput();
    expect(r.im.takePlayerInput().pounce).toBe(false);
  });
});

describe('rumble (PRD §5)', () => {
  it('plays a soft effect on the active controller, and not when switched off', () => {
    const playEffect = vi.fn(() => Promise.resolve());
    const pad = { ...fakePad(0, [B.south]), vibrationActuator: { playEffect } } as unknown as Gamepad;
    const im = new InputManager({ getGamepads: () => [pad] });
    im.poll(0);
    im.rumble('catch');
    expect(playEffect).toHaveBeenCalledTimes(1);
    expect(playEffect.mock.calls[0]).toMatchObject(['dual-rumble', { duration: expect.any(Number) }]);
    im.rumbleEnabled = false;
    im.rumble('catch');
    expect(playEffect).toHaveBeenCalledTimes(1);
  });
  it('does nothing where the browser has no rumble', () => {
    const im = new InputManager({ getGamepads: () => [fakePad(0, [B.south])] });
    im.poll(0);
    expect(() => im.rumble('catch')).not.toThrow();
  });
});
