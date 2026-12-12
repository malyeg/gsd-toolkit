// gsdt-board — a local page that shows every GSD repo's phases and what waits on you.
// Read-only: each refresh runs `gsdt-list --json` in every repo (in parallel, as child
// processes, so the server stays responsive) and never writes anything.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { BOARD_PAGE } from '../board-page.ts';
import { commandOnPath } from '../common.ts';
import { readRepos, scanFolder } from '../repos.ts';
import { selfArgv, spawnX, WIN } from '../spawn.ts';
import { err, out } from '../stdio.ts';

const HELP = `gsdt-board — a page in your browser with every GSD repo's phases.

Usage:
  gsdt-board [<folder>...] [--port <n>] [--no-open]
  gsdt-board [<folder>...] --json

One card per repo: how many phases are done, the phases in work with their
next step (what gsdt-flow-next says in that worktree), phases that ran but
are not marked done, and on top what is waiting on you (Claude and Codex
sessions that stopped or ask you something), each session by its name. It is gsdt-list for
all repos at once. It refreshes itself every 15 seconds while its tab is in
view (a hidden tab reads nothing). Read-only.

Repos come from ~/.config/gsd/repos (gsdt-init, gsdt-bootstrap-repo,
gsdt-start and gsdt-finish add the repo they run in) plus each <folder>
scanned for set-up repos.

Options:
  --port <n>   the port on 127.0.0.1 (default 4870, or the next free one;
               0 = any free port)
  --no-open    do not open the browser (it opens only from a terminal)
  --json       print what the page shows once, as one JSON array, and exit
  -h, --help   show this help

The page is served on 127.0.0.1 only and answers only to that address or
localhost. Stop it with Ctrl-C.
`;

const DEFAULT_PORT = 4870;
const FRESH_MS = 10_000; // a request within this of the last read reuses it

export type BoardRow = Record<string, unknown> & { repo: string; path: string; error?: string };

/** The repos the board shows: the registry, then each folder's set-up repos. */
export function boardRepos(folders: string[]): string[] {
  const paths: string[] = [];
  for (const p of readRepos()) if (existsSync(p) && !paths.includes(p)) paths.push(p);
  for (const f of folders) if (existsSync(f)) for (const p of scanFolder(f)) if (!paths.includes(p)) paths.push(p);
  return paths;
}

/** `gsdt-list --json` in one repo, as a child process; a failure becomes { error }. */
function listJson(p: string): Promise<BoardRow> {
  const [cmd, args] = selfArgv('list', ['--json', '--repo', p]);
  return new Promise((resolve) => {
    execFile(cmd, args, { encoding: 'utf8', timeout: 60_000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GSD_NO_UPDATE_CHECK: '1' } }, (e, stdout, stderr) => {
      const line = (stdout ?? '').split('\n').filter((l) => l.startsWith('{')).pop();
      if (line !== undefined) {
        try {
          resolve(JSON.parse(line) as BoardRow);
          return;
        } catch {
          /* fall through */
        }
      }
      const why = ((stderr ?? '').trim().split('\n')[0] ?? '').replace(/^✖ /, '');
      resolve({ repo: path.basename(p), path: p, error: why !== '' ? why : e ? e.message.split('\n')[0] ?? 'failed' : 'gsdt-list gave no result' });
    });
  });
}

export function boardStatus(folders: string[]): Promise<BoardRow[]> {
  return Promise.all(boardRepos(folders).map(listJson));
}

function openBrowser(url: string): void {
  const opener = WIN ? 'explorer' : commandOnPath('open') ? 'open' : commandOnPath('xdg-open') ? 'xdg-open' : '';
  if (opener === '') return;
  try {
    spawnX(opener, [url], { stdio: 'ignore', detached: true }).unref();
  } catch {
    // the URL is printed; the user can open it
  }
}

export function main(argv: string[]): number | Promise<number> {
  let port = DEFAULT_PORT;
  let portGiven = false;
  let open = true;
  let json = false;
  const folders: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === '-h' || a === '--help') {
      out(HELP);
      return 0;
    } else if (a === '--port') {
      const v = argv[++i] ?? '';
      if (!/^[0-9]+$/.test(v) || Number.parseInt(v, 10) > 65535) {
        err('✖ --port needs a number from 0 to 65535\n');
        return 2;
      }
      port = Number.parseInt(v, 10);
      portGiven = true;
    } else if (a === '--no-open') open = false;
    else if (a === '--json') json = true;
    else if (a.startsWith('-')) {
      err(`✖ unknown option: ${a} (see gsdt-board --help)\n`);
      return 2;
    } else folders.push(a);
  }
  for (const f of folders) if (!existsSync(f)) err(`  note: ${f} does not exist — skipped\n`);

  if (json) {
    return boardStatus(folders).then((rows) => {
      out(`${JSON.stringify(rows)}\n`);
      return 0;
    });
  }

  let cache: { at: number; rows: BoardRow[] } | null = null;
  let pending: Promise<BoardRow[]> | null = null;
  const status = (): Promise<BoardRow[]> => {
    if (cache !== null && Date.now() - cache.at < FRESH_MS) return Promise.resolve(cache.rows);
    pending ??= boardStatus(folders)
      .then((rows) => {
        cache = { at: Date.now(), rows };
        return rows;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };

  return new Promise<number>((resolve) => {
    let bound = 0;
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      // only this machine, by its own name: a web page elsewhere cannot reach in by renaming a host
      const host = req.headers.host ?? '';
      if (host !== `127.0.0.1:${bound}` && host !== `localhost:${bound}`) {
        res.writeHead(403, { 'content-type': 'text/plain' }).end('forbidden\n');
        return;
      }
      const url = (req.url ?? '/').split('?')[0];
      if (req.method !== 'GET') {
        res.writeHead(405, { 'content-type': 'text/plain', allow: 'GET' }).end('method not allowed\n');
      } else if (url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(BOARD_PAGE);
      } else if (url === '/api/status') {
        status().then(
          (rows) => res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(rows)),
          (e: unknown) => res.writeHead(500, { 'content-type': 'text/plain' }).end(`${e instanceof Error ? e.message : String(e)}\n`),
        );
      } else {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('not found\n');
      }
    });
    let tries = 0;
    server.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'EADDRINUSE' && !portGiven && tries < 20) {
        tries++;
        server.listen(port + tries, '127.0.0.1');
        return;
      }
      err(`✖ cannot serve the board: ${e.message}\n`);
      resolve(1);
    });
    server.on('listening', () => {
      const a = server.address();
      bound = typeof a === 'object' && a !== null ? a.port : port;
      const url = `http://127.0.0.1:${bound}/`;
      out(`GSD board: ${url}  (Ctrl-C stops it)\n`);
      if (open && process.stdout.isTTY) openBrowser(url);
    });
    const stop = (): void => {
      server.close();
      server.closeAllConnections();
      resolve(0);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    server.listen(port, '127.0.0.1');
  });
}
