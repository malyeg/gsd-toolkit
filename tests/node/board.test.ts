// board.test.ts — gsdt-board: the repos it reads (registry + folders), --json, and the local
// server (the page, /api/status, the Host check). Throwaway HOME and XDG_CONFIG_HOME throughout.
// Run: node --test tests/node/board.test.ts
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import vm from 'node:vm';
import { BOARD_PAGE } from '../../src/board-page.ts';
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

// The page's own script, run against a stand-in document: what it draws from /api/status.
describe('the board page', () => {
  const now = Date.now();
  const sess = (state: string, title: string, last = '', min = 5) => ({ state, title, last, since: now - min * 60_000 });
  const DATA = [
    {
      repo: 'shop',
      path: '/r/shop',
      phases: [
        { n: '1', title: 'Catalog', plans: { done: 1, total: 1 }, stage: 'done', branch: null, worktree: null, next: null, sessions: [] },
        { n: '2', title: 'Cart tk-abc123', plans: { done: 0, total: 1 }, stage: 'plan', branch: 'phase-2-cart', worktree: '/r/shop-wt', next: 'acceptance', sessions: [sess('working', 'shop-2-cart'), sess('asking', 'shop-2-<b>', 'One phase or two?')] },
      ],
      batches: [{ branch: 'batch-1-fixes', worktree: '/r/b', sessions: [sess('background', 'fixes')] }],
      otherSessions: [
        { ...sess('working', 'shop-planning', '', 130), where: 'main checkout' },
        { ...sess('waiting', '', 'Done. Shall I publish?'), where: 'poc' },
        { ...sess('idle', 'tests', 'Tests passed.'), where: 'test' },
        { ...sess('unknown', 'other', '', 60), where: 'other', provider: 'codex', updated: now - 60 * 60_000 },
      ],
      todos: { files: 2, boxes: 3 },
      at: now,
    },
    { repo: 'broken', path: '/r/broken', error: 'no ROADMAP' },
  ];
  type El = { innerHTML: string; textContent: string; className: string };
  const run = async (hidden: boolean): Promise<{ els: Record<string, El>; fetches: number; timers: (() => void)[]; events: Record<string, () => void>; doc: { hidden: boolean } }> => {
    const script = (/<script>([\s\S]*)<\/script>/.exec(BOARD_PAGE) ?? [])[1] as string;
    const els: Record<string, El> = {};
    const timers: (() => void)[] = [];
    const events: Record<string, () => void> = {};
    const st = { fetches: 0 };
    const doc = {
      hidden,
      getElementById: (id: string): El => (els[id] ??= { innerHTML: '', textContent: '', className: '' }),
      addEventListener: (name: string, fn: () => void): void => void (events[name] = fn),
    };
    const ctx = {
      document: doc,
      setInterval: (fn: () => void): number => timers.push(fn),
      fetch: async (): Promise<unknown> => {
        st.fetches++;
        return { ok: true, status: 200, json: async () => DATA };
      },
      Date,
      Math,
      String,
      Error,
    };
    vm.runInNewContext(script, ctx);
    await new Promise((r) => setTimeout(r, 20));
    return { els, timers, events, doc, get fetches() { return st.fetches; } };
  };

  it('names every session: on top the ones that wait, in the card the working ones and the ones outside a phase', async () => {
    const { els } = await run(false);
    const top = els.waiting?.innerHTML ?? '';
    assert.match(top, /Waiting on you \(2\)/);
    assert.match(top, /shop · phase 2 <span class="who muted small">shop-2-&lt;b&gt;<\/span>/, 'the name, escaped');
    assert.match(top, /shop · poc <span class="who muted small">a session with no name<\/span>.*Done\. Shall I publish\?/);
    assert.doesNotMatch(top, /shop-planning|shop-2-cart|Tests passed\.|activity unconfirmed/);
    const cards = els.repos?.innerHTML ?? '';
    assert.match(cards, /<b>shop-2-cart<\/b> · working · 5 min<\/span>/, 'a working session of a phase, by name');
    assert.match(cards, /<span class="said you"><b>shop-2-&lt;b&gt;<\/b> · asks you · 5 min — One phase or two\?<\/span>/);
    assert.match(cards, /batch-1-fixes.*<b>fixes<\/b> · background work reported · 5 min/);
    assert.match(cards, /<span class="title">main checkout<\/span><span><\/span><span class="said"><b>shop-planning<\/b> · working · 2 h<\/span>/, 'a working session outside a phase is on the card');
    assert.match(cards, /<b>tests<\/b> · idle · 5 min — Tests passed\./);
    assert.match(cards, /<b>other \(Codex\)<\/b> · activity unconfirmed · last activity 1 h ago/);
    assert.match(cards, /1 in work · 4 other sessions · 2 todos/);
    assert.match(cards, />Cart<\/span>/, 'the ticket tag is hidden');
    assert.match(cards, /Could not read it: no ROADMAP/);
    assert.match(cards, />owner test</, 'the acceptance step reads as the owner test');
  });
  it('a hidden tab reads nothing; it reads again when it is looked at', async () => {
    const r = await run(false);
    assert.equal(r.fetches, 1, 'the first load');
    r.doc.hidden = true;
    for (const t of r.timers) t();
    await new Promise((x) => setTimeout(x, 10));
    assert.equal(r.fetches, 1, 'hidden: the timer asks for nothing');
    r.doc.hidden = false;
    (r.timers[0] as () => void)();
    await new Promise((x) => setTimeout(x, 10));
    assert.equal(r.fetches, 2, 'in view: the timer reads');
    assert.equal(typeof r.events.visibilitychange, 'function');
    r.events.visibilitychange?.();
    await new Promise((x) => setTimeout(x, 10));
    assert.equal(r.fetches, 2, 'just read: coming back into view does not read twice');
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
