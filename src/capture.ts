import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The runner's capture ID is the first 12 hex digits of this digest. */
export function captureDigest(dir: string, names: string[]): string {
  const hash = createHash('sha256');
  for (const name of [...names].sort()) {
    const content = createHash('sha256').update(readFileSync(path.join(dir, name))).digest('hex');
    hash.update(name + '\0' + content + '\n');
  }
  return hash.digest('hex');
}
