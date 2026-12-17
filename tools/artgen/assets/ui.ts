/**
 * The UI art (T12, PRD Appendix B.6): menu panel and focus frame, prompts, touch controls, icons, logo, plus the
 * font and the app icons as extra outputs. The pictures the child reads during play are in ui-hud.ts.
 */
import { Pix } from '../lib/pixel.ts';
import type { FrameCtx, GeneratorModule } from '../lib/types.ts';
import { rrDist } from './ui-draw.ts';
import { buildFont } from './ui-font.ts';
import { hudGenerators } from './ui-hud.ts';
import { prompt } from './ui-prompt.ts';
import { touchPause, touchPounce, touchSmall, touchWheel } from './ui-touch.ts';
import { icon } from './ui-icons.ts';
import { logo } from './ui-logo.ts';
import { appIcons } from './ui-appicon.ts';
import { act, gateSpot, iconBig, keycap, logoBig, pip, press, pressSmall, promptBig, toggleSwitch, touchMini } from './ui-menu.ts';

/** ui-panel: a cream panel in a wooden frame (menus, T15); 9-slice with 8 px corners, edges even along their length. */
function panel(): Pix {
  const W = 24, H = 24, R = 7;
  const p = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rrDist(x, y, 0, 0, W, H, R);
    if (d <= 0.15) continue;
    const layer = Math.floor(d);
    const lit = Math.min(x, y) <= Math.min(W - 1 - x, H - 1 - y);
    let c: string;
    if (layer <= 0) c = 'ink';
    else if (layer === 1) c = lit ? 'wood-3' : 'wood-2';
    else if (layer === 2) c = lit ? 'wood-2' : 'wood-1';
    else if (layer === 3) c = 'wood-1';
    else if (layer === 4) c = 'wood-0';
    else if (layer === 5) c = lit ? 'sand-2' : 'cream';
    else c = 'cream';
    p.set(x, y, c);
  }
  return p;
}

/** ui-focus: a bright frame round the chosen item that pulses (2 frames); 9-slice, see-through middle. */
function focus(ctx: FrameCtx): Pix {
  const W = 24, H = 24;
  const p = new Pix(W, H);
  const inset = ctx.frame === 0 ? 0 : 1;
  const R = 6 - inset;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rrDist(x, y, inset, inset, W - inset * 2, H - inset * 2, R);
    if (d <= 0.15) continue;
    const layer = Math.floor(d);
    const lit = Math.min(x, y) <= Math.min(W - 1 - x, H - 1 - y);
    if (layer === 0) p.set(x, y, 'ink');
    else if (layer === 1) p.set(x, y, ctx.frame === 0 ? 'white' : lit ? 'white' : 'yellow');
    else if (layer === 2) p.set(x, y, 'yellow');
    else if (layer === 3) p.set(x, y, 'ink');
  }
  if (ctx.frame === 0) p.set(3, 1, 'white').set(1, 3, 'white');
  return p;
}

export const uiModule: GeneratorModule = {
  generators: {
    ...hudGenerators,
    'ui-prompt': (c) => prompt(c.variant ?? 'neutral', c.anim),
    'ui-panel': panel,
    'ui-focus': focus,
    'ui-touch-wheel': (c) => touchWheel(c.variant ?? 'none'),
    'ui-touch-pounce': (c) => touchPounce(c.variant ?? 'pounce', c.anim === 'pressed'),
    'ui-touch-small': (c) => touchSmall(c.variant ?? 'release', c.anim === 'pressed'),
    'ui-touch-pause': (c) => touchPause(c.anim === 'pressed'),
    'ui-icon': (c) => icon(c.variant ?? 'play'),
    'ui-icon-big': (c) => iconBig(c.variant ?? 'play'),
    'ui-prompt-big': (c) => promptBig(c.variant ?? 'neutral', c.anim),
    logo,
    'logo-big': logoBig,
    'ui-key': keycap,
    'ui-pip': (c) => pip(c.variant ?? 'on'),
    'ui-switch': (c) => toggleSwitch(c.variant ?? 'on'),
    'ui-press': (c) => press(c.variant ?? 'pad', c.anim === 'pressed'),
    'ui-press-small': (c) => pressSmall(c.variant ?? 'pad'),
    'ui-act': (c) => act(c.variant ?? 'move'),
    'ui-touch-mini': (c) => touchMini(c.variant ?? 'wheel'),
    'ui-gate-spot': gateSpot,
  },
  extras: { font: buildFont, appIcons },
};
