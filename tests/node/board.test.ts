// board.test.ts — gsdt-board: the repos it reads (registry + folders), --json, and the local
// server (the page, /api/status, the Host check). Throwaway HOME and XDG_CONFIG_HOME throughout.
// Run: node --test tests/node/board.test.ts
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { LAUNCH, envWith, gitOk, gsdt, tmp, write } from './g2-helpers.ts';
import type { Env } from './g2-helpers.ts';

const WORK = tmp('gsd-board-');
const HOME = path.join(WORK, 'home');
const CONF = path.join(HOME, '.config');
mkdirSync(path.join(CONF, 'gsd'), { recursive: true });
const env: Env = { HOME, USERPROFILE: HOME, XDG_CONFIG_HOME: CONF, GSD_NO_UPDATE_CHECK: '1' };

const mkrepo = (dir: string, roadmap: string | null): void => {
  gitOk(WORK, ['init', '-q', '-b', 'main', dir]);
  if (roadmap !== null) write(path.join(dir, '.planning', 'ROADMAP.md'), roadmap);
  write(path.join(dir, '.gsd.conf'), 'base = main\n');
  gitOk(dir, ['add', '-A']);
  gitOk(dir, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']);
};
const SHOP = path.join(WORK, 'shop');
mkrepo(SHOP, '# Roadmap\n\n- [x] **Phase 1: Catalog**\n- [ ] **Phase 2: Cart tk-abc123**\n\n### Phase 1: Catalog\n\n### Phase 2: Cart tk-abc123\n');
write(path.join(SHOP, '.planning', 'phases', '02-cart', '02-01-PLAN.md'), 'p\n');
gitOk(SHOP, ['branch', 'phase-2-cart']);
gitOk(SHOP, ['worktree', 'add', '-q', path.join(WORK, 'shop-wt'), 'phase-2-cart']);
const EMPTY = path.join(WORK, 'scan', 'noplan');
mkrepo(EMPTY, null);
write(path.join(CONF, 'gsd', 'repos'), `${SHOP}\n${path.join(WORK, 'gone')}\n`);

type Row = { repo: string; path: string; error?: string; phases?: { n: string; title: string; stage: string; branch: string | null; worktree: string | null; plans: { done: number; total: number } }[] };

describe('gsdt-board --json', () => {
  it('reads the registry, skips a repo that is gone, adds a folder\'s repos, reports a broken one', () => {
    const r = gsdt('board', ['--json', path.join(WORK, 'scan')], { env });
    assert.equal(r.status, 0, r.out);
    const rows = JSON.parse(r.stdout) as Row[];
    assert.deepEqual(rows.map((x) => x.repo), ['shop', 'noplan']);
    const shop = rows[0] as Row;
    assert.equal(shop.error, undefined);
    assert.deepEqual(shop.phases?.map((p) => [p.n, p.stage, p.branch]), [['1', 'done', null], ['2', 'plan', 'phase-2-cart']]);
    assert.equal(shop.phases?.[1]?.title, 'Cart tk-abc123', 'the title is as in the ROADMAP; the page hides the tag');
    assert.ok(shop.phases?.[1]?.worktree?.endsWith('shop-wt'), 'the attached worktree');
    assert.deepEqual(shop.phases?.[1]?.plans, { done: 0, total: 1 });
    assert.match((rows[1] as Row).error ?? '', /ROADMAP\.md not found/);
  });
  it('bad options', () => {
    assert.equal(gsdt('board', ['--port', 'x'], { env }).status, 2);
    assert.equal(gsdt('board', ['--bogus'], { env }).status, 2);
    assert.equal(gsdt('board', ['--help'], { env }).status, 0);
  });
});

describe('gsdt-board server', () => {
  const child = spawn(process.execPath, [LAUNCH, 'board', '--port', '0', '--no-open'], { env: envWith(env), stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise<number | null>((res) => child.on('exit', (c) => res(c)));
  const url = new Promise<string>((res, rej) => {
    let buf = '';
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const m = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(buf);
      if (m) res(`http://127.0.0.1:${m[1]}`);
    });
    child.on('exit', () => rej(new Error(`the board exited: ${buf}`)));
  });
  after(() => {
    if (child.exitCode === null) child.kill('SIGKILL');
  });

  it('serves the page on 127.0.0.1', async () => {
    const r = await fetch(`${await url}/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<title>GSD board<\/title>/);
  });
  it('/api/status is the --json array', async () => {
    const rows = (await (await fetch(`${await url}/api/status`)).json()) as Row[];
    assert.deepEqual(rows.map((x) => x.repo), ['shop']);
  });
  it('answers only to its own address, only GET, nothing else', async () => {
    const u = await url;
    const port = new URL(u).port;
    const http = await import('node:http');
    const status = (headers: Record<string, string>, method = 'GET', p = '/api/status'): Promise<number> =>
      new Promise((res, rej) => http.request({ host: '127.0.0.1', port, path: p, method, headers }, (r) => { r.resume(); res(r.statusCode ?? 0); }).on('error', rej).end());
    assert.equal(await status({ host: `evil.example:${port}` }), 403, 'another host name (DNS rebinding) is refused');
    assert.equal(await status({ host: `localhost:${port}` }), 200, 'localhost is fine');
    assert.equal(await status({ host: `127.0.0.1:${port}` }, 'POST', '/'), 405);
    assert.equal(await status({ host: `127.0.0.1:${port}` }, 'GET', '/nope'), 404);
  });
  it('stops on SIGTERM with exit 0', { skip: process.platform === 'win32' && 'no SIGTERM on Windows' }, async () => {
    await url;
    child.kill('SIGTERM');
    assert.equal(await exited, 0);
  });
});
