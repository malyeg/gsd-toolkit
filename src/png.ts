// Reads the pictures the browser takes, for one question: is the difference between two of them only drawing noise?
import { inflateSync } from 'node:zlib';

/** the largest difference in one colour of one dot that counts as drawing noise (docs/plan-late-screens.md, piece 1) */
export const NOISE = 2;
export interface Picture { width: number; height: number; /** bytes for one dot: 3 or 4 */ dot: number; data: Buffer }

/** An 8-bit RGB or RGBA picture that is not interlaced, as Chromium writes it; null = any other file. */
export function readPng(b: Buffer): Picture | null {
  try {
    if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47 || b.toString('latin1', 12, 16) !== 'IHDR') return null;
    const width = b.readUInt32BE(16), height = b.readUInt32BE(20), dot = b[25] === 2 ? 3 : b[25] === 6 ? 4 : 0;
    if (b[24] !== 8 || dot === 0 || b[28] !== 0 || width === 0 || height === 0) return null;
    const parts: Buffer[] = [];
    let end = false;
    for (let at = 8; at + 12 <= b.length && !end;) {
      const len = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8);
      if (type === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + len));
      if (type === 'tRNS') return null;
      end = type === 'IEND';
      at += 12 + len;
    }
    const raw = inflateSync(Buffer.concat(parts)), row = width * dot;
    if (!end || raw.length !== (row + 1) * height) return null;
    const data = Buffer.alloc(row * height);
    for (let y = 0; y < height; y++) {
      const f = raw[y * (row + 1)]!, from = y * (row + 1) + 1, to = y * row;
      if (f > 4) return null;
      for (let i = 0; i < row; i++) {
        const a = i >= dot ? data[to + i - dot]! : 0, up = y > 0 ? data[to + i - row]! : 0, c = i >= dot && y > 0 ? data[to + i - row - dot]! : 0;
        let add = 0;
        if (f === 1) add = a;
        else if (f === 2) add = up;
        else if (f === 3) add = (a + up) >> 1;
        else if (f === 4) {
          const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
          add = pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
        }
        data[to + i] = (raw[from + i]! + add) & 255;
      }
    }
    return { width, height, dot, data };
  } catch {
    return null;
  }
}

/** The same size, and no colour of any dot differs by more than NOISE. Two files that cannot be read are the same only byte for byte. */
export function onlyNoise(a: Buffer, b: Buffer): boolean {
  if (a.equals(b)) return true;
  const x = readPng(a), y = readPng(b);
  if (x === null || y === null || x.width !== y.width || x.height !== y.height || x.dot !== y.dot) return false;
  for (let i = 0; i < x.data.length; i++) if (Math.abs(x.data[i]! - y.data[i]!) > NOISE) return false;
  return true;
}
