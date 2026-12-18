/**
 * Loading the art (D75). Phaser retries a dropped connection by itself, but not a server error or a picture that
 * fails to decode, so one bad answer used to leave a sheet missing until the next launch.
 *
 * The characters and the UI have no placeholders (D50, D55): this scene runs first and starts the farm once they are
 * all there. The scenery has placeholder boxes: the farm starts without it if need be, keeps trying, and swaps the
 * real art in when it arrives (src/render/farm.ts).
 */
import Phaser from 'phaser';
import { preloadScenery } from './scenery.ts';
import { preloadCharacters } from './sheets.ts';
import { preloadUi } from './ui-art.ts';

/** The wait before try number `n` (from 0) to load missing art again, ms: 0.5 s, doubling up to 5 s. */
export const retryDelay = (n: number) => Math.min(5000, 500 * 2 ** n);

export class LoadScene extends Phaser.Scene {
  private tries = 0;

  constructor() { super('load'); }

  preload() { preloadCharacters(this); preloadUi(this); preloadScenery(this); }

  create() { this.next(); }

  /** Start the farm, or queue what is still missing (the preload functions skip what is loaded) and try again. */
  private next() {
    preloadCharacters(this);
    preloadUi(this);
    if (this.load.list.size === 0) { this.scene.start('farm'); return; }
    console.warn('art missing, trying again (in development: npm run assets)', [...this.load.list].map((f) => f.key));
    preloadScenery(this);
    this.load.once(Phaser.Loader.Events.COMPLETE, () => this.next());
    this.time.delayedCall(retryDelay(this.tries++), () => this.load.start());
  }
}
