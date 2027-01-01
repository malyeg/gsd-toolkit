import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** the folder beside the pictures that holds the ones for comparing: with a fixed text in the spots that change by themselves (src/spots.ts) */
export const COMPARE = 'compare';
/** The file that stands for a picture when it is compared: its twin, or the picture itself when there is none. Who looks at it takes the picture. */
export function comparedFile(dir: string, name: string): string {
  const full = path.join(dir, name), twin = path.join(path.dirname(full), COMPARE, path.basename(full));
  return existsSync(twin) ? twin : full;
}

/** The runner's capture ID is the first 12 hex digits of this digest; `compared` = of the pictures for comparing. */
export function captureDigest(dir: string, names: string[], sheetHtml?: string, compared = false): string {
  const hash = createHash('sha256');
  for (const name of [...names].sort()) {
    const bytes = name === 'index.html' && sheetHtml !== undefined ? sheetHtml : readFileSync(compared ? comparedFile(dir, name) : path.join(dir, name));
    const content = createHash('sha256').update(bytes).digest('hex');
    hash.update(name + '\0' + content + '\n');
  }
  return hash.digest('hex');
}
