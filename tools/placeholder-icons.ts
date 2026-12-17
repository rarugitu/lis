/**
 * Placeholder app icons (task T01): a pixel fox face on green, written to public/icons/.
 * The final icons come from the art generator with the UI art (task T12). Run: node tools/placeholder-icons.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// 16×16 design. o orange, w white, k dark, . background.
const FACE = [
  '................',
  '................',
  '..k..........k..',
  '..ok........ko..',
  '..ook......koo..',
  '..oooooooooooo..',
  '.oooooooooooooo.',
  '.ooookooookoooo.',
  '.oooooooooooooo.',
  '.wwooooooooooww.',
  '..wwwoooooowww..',
  '...wwwwkkwwww...',
  '....wwwwwwww....',
  '......wwww......',
  '................',
  '................',
].map((r) => r.padEnd(16, '.'));

const COLORS: Record<string, [number, number, number]> = {
  '.': [0x2f, 0x5a, 0x2a], o: [0xe8, 0x7a, 0x2c], w: [0xfb, 0xf7, 0xef], k: [0x1f, 0x24, 0x33],
};

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b: Buffer) => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** A size×size PNG with the face scaled to `inner` pixels (whole multiples, centred). */
function png(size: number, inner = size): Buffer {
  const cell = Math.max(1, Math.floor(inner / 16));
  const off = Math.floor((size - cell * 16) / 2);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - off) / cell), gy = Math.floor((y - off) / cell);
      const ch = gx >= 0 && gy >= 0 && gx < 16 && gy < 16 ? FACE[gy][gx] : '.';
      raw.set(COLORS[ch], y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const files: [string, number, number?][] = [
  ['icon-192.png', 192], ['icon-512.png', 512],
  // Maskable: keep the face inside the middle 80 % safe zone.
  ['icon-maskable-512.png', 512, 384],
  ['apple-touch-icon.png', 180], ['favicon-32.png', 32], ['favicon-16.png', 16],
];
for (const [name, size, inner] of files) writeFileSync(new URL(name, out), png(size, inner));
console.log(`wrote ${files.length} icons to public/icons/`);
