/** Lis entry point: creates the app and the Phaser game (480×270 or more, crisp pixels, whole-number scaling, PRD §4). */
import Phaser from 'phaser';
import { App } from './app/app.ts';
import { FarmScene } from './render/farm.ts';
import { ART_LOADED, LoadScene } from './render/load.ts';
import { UIScene } from './render/ui.ts';
import { T } from './sim/tuning.ts';
import { registerServiceWorker } from './app/sw.ts';
import { startPadTest } from './app/padtest.ts';

declare const __APP_VERSION__: string;

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : undefined;
// Counting level for development (the settings change it since T15): ?level=1|2|3, saved like the setting.
const lv = Number(params.get('level'));
const level = lv === 1 || lv === 2 || lv === 3 ? lv : undefined;
const app = new App({ version: __APP_VERSION__, dev: import.meta.env.DEV, seed, level });
// Generate every sound in small slices while the game starts (T13, D39); it plays after the first gesture.
// Then the farmer's voice clips of the current language (T14); the game never waits for them.
void app.audio.init().then(() => app.updateVoiceLanguage()).catch((e) => console.warn('audio init failed', e));

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: T.viewW,
  height: T.viewH,
  pixelArt: true,
  backgroundColor: '#2f5a2a',
  scale: { mode: Phaser.Scale.NONE, width: T.viewW, height: T.viewH },
  // We read controllers, keys and touches ourselves (src/input/), and play audio ourselves (src/audio/).
  input: { gamepad: false, keyboard: false, mouse: true, touch: false },
  audio: { noAudio: true },
  fps: { target: 60, smoothStep: true },
  banner: false,
  disableContextMenu: true,
  callbacks: {
    preBoot: (g) => { g.registry.set('app', app); },
    postBoot: (g) => {
      app.platform.onResize = (w, h) => { g.scale.resize(w, h); };
      app.platform.attach(g.canvas);
      app.platform.onVisibility = (hidden) => app.setHidden(hidden);
    },
  },
  // The art (D75), then the farm, and above it the title and the menus (task T15).
  scene: [LoadScene, FarmScene, UIScene],
});

// Test hook for the end-to-end tests (read-only use): /?test
if (params.has('test')) (window as unknown as { __lis: unknown }).__lis = { app, game };

if (params.has('padtest')) startPadTest(app);

// Storing the game for offline play downloads everything again: on a slow connection the art goes first (D75).
game.events.once(ART_LOADED, registerServiceWorker);
