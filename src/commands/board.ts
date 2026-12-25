// gsdt-board — a local page that shows every GSD repo's phases and what waits on you.
// Read-only. Up to four child processes share the gsdt-list status reader so
// slow filesystem and Git calls stay off the HTTP thread.
import { fork, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { recordOf } from '../foreman.ts';
import { answerQuestion, shownLines, waiting } from '../questions.ts';
import { attention, renderAttention, type StatusRow } from '../attention.ts';
import { BOARD_PAGE } from '../board-page.ts';
import { commandOnPath } from '../common.ts';
import { readRepos, scanFolder } from '../repos.ts';
import { spawnX, WIN } from '../spawn.ts';
import { err, out } from '../stdio.ts';

const HELP = `gsdt-board — a page in your browser with every GSD repo's phases.

Usage:
  gsdt-board [<folder>...] [--port <n>] [--no-open]
  gsdt-board [<folder>...] --json
  gsdt-board [<folder>...] --attention [--json]

Find a repo, phase or agent session. The oldest open question comes first,
followed by work that needs review or can be resumed. Copy a path or a
resume command, then check for an open agent before starting another.
The board is read-only and refreshes every 15 seconds while visible.

Reads ~/.config/gsd/repos and scans any supplied folders. gsdt-init,
gsdt-bootstrap-repo, gsdt-start and gsdt-finish register repos.

Options:
  --port <n>   the port on 127.0.0.1 (default 4870, or the next free one;
               0 = any free port)
  --no-open    do not open the browser (it opens only from a terminal)
  --attention  print follow-ups in priority order and exit
  --json       print a repo array, or an action array with --attention, and exit
  -h, --help   show this help

The page is served on 127.0.0.1 only and answers only to that address or
localhost. Stop it with Ctrl-C. Questions of gsdt-foreman are answered on it, but
only in the page opened with the printed link: it holds a secret of this start.
`;

const DEFAULT_PORT = 4870;
const FRESH_MS = 10_000; // a request within this of the last read reuses it

export type BoardRow = StatusRow;

/** The repos the board shows: the registry, then each folder's set-up repos. */
export function boardRepos(folders: string[]): string[] {
  const paths: string[] = [];
  for (const p of readRepos()) if (existsSync(p) && !paths.includes(p)) paths.push(p);
  for (const f of folders) if (existsSync(f)) for (const p of scanFolder(f)) if (!paths.includes(p)) paths.push(p);
  return paths;
}

// Run the same status read as gsdt-list --json. Each reader handles one
// checkout at a time and lives for just this refresh. Keep the timeout per
// repo, replacing a failed reader without losing the rest of its queue.
const readerFile = new URL('../board-reader' + path.extname(import.meta.filename), import.meta.url);

function readOne(child: ChildProcess, repo: string): Promise<BoardRow> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => fail(new Error('Repository scan timed out')), 60_000);
    function cleanup(): void {
      clearTimeout(timeout);
      child.off('message', done);
      child.off('error', fail);
      child.off('exit', exited);
    }
    function done(row: BoardRow): void {
      cleanup();
      resolve(row);
    }
    function fail(error: Error): void {
      cleanup();
      reject(error);
    }
    function exited(): void {
      fail(new Error('Repository reader exited unexpectedly'));
    }
    child.once('message', done);
    child.once('error', fail);
    child.once('exit', exited);
    child.send(repo, (error) => { if (error) fail(error); });
  });
}

export async function boardStatus(folders: string[]): Promise<BoardRow[]> {
  const repos = boardRepos(folders);
  const rows: BoardRow[] = [];
  let next = 0;
  const scan = async (): Promise<void> => {
    let child: ChildProcess | undefined;
    while (next < repos.length) {
      const i = next++;
      const repo = repos[i]!;
      try {
        child ??= fork(readerFile, [], {
          execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
          env: { ...process.env, GSD_NO_UPDATE_CHECK: '1' },
        });
        rows[i] = await readOne(child, repo);
      } catch (error) {
        child?.kill();
        child = undefined;
        rows[i] = { repo: path.basename(repo), path: repo, error: error instanceof Error ? error.message : String(error) };
      }
    }
    if (child?.connected) child.disconnect();
  };
  await Promise.all(Array.from({ length: Math.min(4, repos.length) }, scan));
  return rows;
}

/** the open questions of gsdt-foreman, never from the cache */
const asked = (): object[] => waiting().map((q) => ({
  id: q.id, project: q.set.project, phase: q.set.phase, step: q.set.step, asked: q.set.asked, text: [q.text, ...shownLines(q)].join('\n'), recommended: q.recommended,
  about: (q.findings ?? []).map((f) => `${f}${q.names?.[f] === undefined ? '' : `: ${q.names[f]}`}`),
  options: q.options.map((o) => ({ label: o.label, effect: o.effect, out: o.leaves_out ?? [], writes: recordOf(o.records)?.says ?? '' })),
}));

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
  let focused = false;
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
    else if (a === '--attention') focused = true;
    else if (a === '--json') json = true;
    else if (a.startsWith('-')) {
      err(`✖ unknown option: ${a} (see gsdt-board --help)\n`);
      return 2;
    } else folders.push(a);
  }
  for (const f of folders) if (!existsSync(f)) err(`  note: ${f} does not exist — skipped\n`);

  if (focused || json) {
    return boardStatus(folders).then((rows) => {
      if (focused) {
        const items = attention(rows);
        out(json ? JSON.stringify(items) + '\n' : renderAttention(items));
      } else out(JSON.stringify(rows) + '\n');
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

  // New at each start, and only in the link this command prints and opens: the page itself is given to every program
  // on this computer that asks, an AI job too, and only the owner may answer.
  const key = randomBytes(32).toString('hex');
  const same = (a: string): boolean => /^[0-9a-f]{64}$/.test(a) && timingSafeEqual(Buffer.from(a), Buffer.from(key));
  const answer = (req: IncomingMessage, res: ServerResponse): void => {
    const end = (code: number, body: object): void => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', connection: 'close' }).end(JSON.stringify(body)); };
    const given = req.headers['x-gsdt-key'];
    if (req.headers.origin !== `http://${req.headers.host}` || (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() !== 'application/json' || typeof given !== 'string' || !same(given)) {
      req.resume();
      return end(403, { why: 'only the board opened with the link that gsdt-board printed may answer' });
    }
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size <= 32_000) parts.push(d);
    });
    req.on('end', () => {
      if (size > 32_000) return end(413, { why: 'the answer is too long' });
      let a: { id?: unknown; answer?: unknown } | null = null;
      try {
        a = JSON.parse(Buffer.concat(parts).toString('utf8')) as { id?: unknown; answer?: unknown } | null;
      } catch {
        // said below
      }
      if (typeof a?.id !== 'string' || typeof a.answer !== 'string') return end(400, { why: 'not understood' });
      const r = answerQuestion(a.id, a.answer, 'board');
      return r.ok ? end(200, { words: r.answer.words }) : end(409, { why: r.why });
    });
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
      if (req.method === 'POST' && url === '/api/answer') answer(req, res);
      else if (req.method !== 'GET') {
        res.writeHead(405, { 'content-type': 'text/plain', allow: 'GET' }).end('method not allowed\n');
      } else if (url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(BOARD_PAGE);
      } else if (url === '/api/status' || url === '/api/overview') {
        status().then(
          (rows) => res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(
            JSON.stringify(url === '/api/status' ? rows : { repos: rows, attention: attention(rows), questions: asked() }),
          ),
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
      const url = `http://127.0.0.1:${bound}/#key=${key}`;
      out(`GSD board: ${url}  (Ctrl-C stops it)\nThis link can answer questions for you: do not pass it on.\n`);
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
