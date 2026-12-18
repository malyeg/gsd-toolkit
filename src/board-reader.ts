// Private child of gsdt-board. Keep synchronous Git and filesystem calls off
// the HTTP thread, sharing the exact status code used by gsdt-list --json.
import path from 'node:path';
import { gather, listRoot, repoStatus } from './commands/list.ts';
import type { StatusRow } from './attention.ts';

function read(repo: string): StatusRow {
  try {
    const main = listRoot(repo);
    return repoStatus(main, gather(main));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { repo: path.basename(repo), path: repo, error: message.split('\n')[0] || 'Repository scan failed' };
  }
}

if (process.send) {
  process.on('message', (repo: string) => {
    const result = read(repo);
    if (process.connected) process.send!(result);
  });
}
