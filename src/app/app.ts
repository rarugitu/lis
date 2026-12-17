/**
 * The application: owns the simulation, input, audio, settings and platform (CLAUDE.md layout).
 * Phaser scenes read from it; nothing here depends on Phaser. Later tasks fill it in.
 */
import { Platform } from './platform.ts';

export class App {
  readonly platform = new Platform();
  readonly version: string;
  readonly dev: boolean;
  hidden = false;

  constructor(opts: { version: string; dev: boolean }) {
    this.version = opts.version;
    this.dev = opts.dev;
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
  }
}
