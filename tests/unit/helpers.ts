/** Shared helpers for the simulation tests (after Żaba's tests/unit/helpers.ts). */
import { World, type WorldOptions } from '../../src/sim/world.ts';
import { parseMap, type FarmMap } from '../../src/sim/map.ts';
import { NO_INPUT, type PlayerInput } from '../../src/sim/types.ts';

/** A tick's input; `any` is set when a button is. */
export const input = (p: Partial<PlayerInput> = {}): PlayerInput => {
  const i = { ...NO_INPUT, ...p };
  i.any ||= i.pounce || i.release || i.sack || i.back || i.pause;
  return i;
};

/** Run the world for n ticks with the same input every tick, or a function of the tick number. */
export function run(w: World, n: number, inp: Partial<PlayerInput> | ((i: number) => Partial<PlayerInput>) = {}) {
  for (let i = 0; i < n; i++) w.tick(input(typeof inp === 'function' ? inp(i) : inp));
}

/** Screen directions as stick input (unit length). */
const D = Math.SQRT1_2;
export const STICK = {
  up: { mx: 0, my: -1 }, down: { mx: 0, my: 1 }, left: { mx: -1, my: 0 }, right: { mx: 1, my: 0 },
  upRight: { mx: D, my: -D }, downRight: { mx: D, my: D }, downLeft: { mx: -D, my: D }, upLeft: { mx: -D, my: -D },
} as const;

/**
 * An open square room of `size` tiles inside a forest border, with the fox's start in the middle, the gate and
 * farmer at the top, and four hen spawns in the corners. `extra` draws on it: [x, y, char].
 */
export function room(size = 21, extra: [number, number, string][] = []): FarmMap {
  const rows: string[][] = [];
  for (let y = 0; y < size; y++) rows.push([...Array(size)].map((_, x) => (x === 0 || y === 0 || x === size - 1 || y === size - 1 ? '^' : ',')));
  const m = Math.floor(size / 2);
  rows[m][m] = '@';
  rows[1][m] = 'G';
  rows[1][m + 1] = 'F';
  for (const [x, y] of [[1, size - 2], [size - 2, size - 2], [size - 2, 1], [1, 1]]) rows[y][x] = 'h';
  for (const [x, y, ch] of extra) rows[y][x] = ch;
  return parseMap(rows.map((r) => r.join('')));
}

/** A world in a `room`, with no hens unless `opts.hensFree` asks for them. */
export function roomWorld(opts: WorldOptions = {}, size = 21, extra: [number, number, string][] = []): World {
  return new World({ seed: 7, map: room(size, extra), hensFree: 0, ...opts });
}
