/**
 * Loading the art (D75). This scene runs first, without drawing anything, and loads every sheet. It starts the farm
 * - as soon as everything is there, so on a fast connection the farm opens in its real art; or
 * - once `SCENERY_WAIT_MS` have passed since the page was opened, with placeholder boxes for the scenery. This scene
 *   keeps loading in the background, and the farm swaps the real art in when it is all there (src/render/farm.ts).
 * The characters and the UI have no placeholders (D50, D55), so the farm always waits for those; they load first.
 *
 * Phaser retries a dropped connection by itself, but not a server error or a picture that fails to decode, so what is
 * still missing after a round is loaded again until it arrives.
 */
import Phaser from 'phaser';
import { preloadScenery, sceneryLoaded } from './scenery.ts';
import { charactersLoaded, preloadCharacters } from './sheets.ts';
import { preloadUi, uiFilesLoaded } from './ui-art.ts';

/** How long after the page was opened the farm stops waiting for the scenery and starts with the boxes, ms. */
export const SCENERY_WAIT_MS = 2000;
/** The wait before try number `n` (from 0) to load missing art again, ms: 0.5 s, doubling up to 5 s. */
const retryDelay = (n: number) => Math.min(5000, 500 * 2 ** n);
/** Fired on the game's events once every sheet is loaded. */
export const ART_LOADED = 'art-loaded';

export class LoadScene extends Phaser.Scene {
  private tries = 0;
  private started = false;

  constructor() { super('load'); }

  create() {
    this.load.on(Phaser.Loader.Events.COMPLETE, () => this.again());
    this.queue();
    this.load.start();
  }

  /** Queue what isn't loaded yet (the preload functions skip the rest), what the farm can't start without first. */
  private queue() { preloadCharacters(this); preloadUi(this); preloadScenery(this); }

  /** After a round: load what is still missing again, after a while. */
  private again() {
    this.queue();
    if (this.load.list.size === 0) return;
    console.warn('art missing, trying again (in development: npm run assets)', [...this.load.list].map((f) => f.key));
    this.time.delayedCall(retryDelay(this.tries++), () => this.load.start());
  }

  update() {
    if (!charactersLoaded(this) || !uiFilesLoaded(this)) return;
    const all = sceneryLoaded(this);
    // performance.now() counts from when the page was opened, so the download of the game itself is included.
    if (!this.started && (all || performance.now() >= SCENERY_WAIT_MS)) { this.started = true; this.scene.launch('farm'); }
    if (all) { this.game.events.emit(ART_LOADED); this.scene.stop(); }
  }
}
