/**
 * Draws the app's icons into ./public (ADR-0026): the guitar of the built-in profile pictures,
 * white on the app's ink colour. Run it again only when the drawing or the sizes change:
 *   npm run icons
 * The PNG files are written by this script with Node's own zlib: no image library, nothing
 * downloaded. They are committed, so building and running the app never needs this script.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { AVATARS } from '../src/lib/avatars';

const INK = [0x18, 0x18, 0x1b] as const; // --foreground of the light theme
const PAPER = [0xff, 0xff, 0xff] as const;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/** A square PNG, 8 bits per channel, no transparency: every platform shows it the same. */
function png(size: number, pixel: (x: number, y: number) => readonly [number, number, number]) {
  const row = 1 + size * 3;
  const raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * row] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = pixel(x, y);
      raw.set([r, g, b], y * row + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // bit depth 8, colour type 2 (RGB)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The drawing, centred, each of its squares `cell` pixels wide. For the home-screen sizes the
 * cell is small enough that the whole drawing stays inside the circle a phone may crop the icon
 * to (a "maskable" icon keeps what matters within the middle 80 %).
 */
function icon(size: number, cell: number): Buffer {
  const drawing = AVATARS.find((a) => a.key === 'guitar');
  if (!drawing) throw new Error('the guitar drawing is missing');
  const inked: [number, number][] = [];
  drawing.rows.forEach((line, y) => {
    [...line].forEach((mark, x) => {
      if (mark === '#') inked.push([x, y]);
    });
  });
  const xs = inked.map(([x]) => x);
  const ys = inked.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = (Math.max(...xs) - left + 1) * cell;
  const height = (Math.max(...ys) - top + 1) * cell;
  const offsetX = Math.floor((size - width) / 2);
  const offsetY = Math.floor((size - height) / 2);
  const on = new Set(inked.map(([x, y]) => `${x - left},${y - top}`));
  return png(size, (x, y) => {
    const cx = Math.floor((x - offsetX) / cell);
    const cy = Math.floor((y - offsetY) / cell);
    return x >= offsetX && y >= offsetY && on.has(`${cx},${cy}`) ? PAPER : INK;
  });
}

const out = path.join(process.cwd(), 'public');
fs.mkdirSync(out, { recursive: true });
const files: [name: string, size: number, cell: number][] = [
  ['icon-32.png', 32, 2], // browser tab
  ['apple-touch-icon.png', 180, 7], // iPhone and iPad home screen
  ['icon-192.png', 192, 7], // Android home screen
  ['icon-512.png', 512, 20], // Android splash screen and app list
];
for (const [name, size, cell] of files) {
  fs.writeFileSync(path.join(out, name), icon(size, cell));
  console.log(`public/${name}  ${size}x${size}`);
}
