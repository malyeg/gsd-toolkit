// Late fixes do not reopen the screens for nothing (docs/plan-late-screens.md, pieces 1 and 3), in a REAL browser with a
// stub reviewer: a clock, a record number and a random id change, the yes stays; a price, a word or a color does not pass.
// Runs as tests/node/ui-browser.test.ts does (GSD_PLAYWRIGHT_ROOT) and skips without it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { acceptSheetApply, acceptSheetBlock, acceptStep } from '../../src/accept.ts';
import { comparedFile } from '../../src/capture.ts';
import { approvedPictures } from '../../src/gallery.ts';
import { readPng } from '../../src/png.ts';
import { readSpot, readSpots, spotHit, type Spot } from '../../src/spots.ts';
import { uiApprovalState, uiCheckState, uiFm, uiLookState, uiNewSinceYes } from '../../src/ui.ts';
import { baseEnv, gitOk, gsdt, initRepo, mkWork, pathWith, read, STUB_SANDBOX_JS, stubSh, w } from './g4-env.ts';

const PWROOT = process.env.GSD_PLAYWRIGHT_ROOT ?? '';
if (PWROOT === '' && process.env.GSD_TEST_REQUIRE_BROWSER === '1') throw new Error('GSD_PLAYWRIGHT_ROOT is not set');
const skip = PWROOT === '' ? 'GSD_PLAYWRIGHT_ROOT is not set (a folder with playwright installed)' : false;
const W = mkWork('spots-');
const BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH
  || path.join(homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : process.platform === 'win32' ? 'AppData/Local/ms-playwright' : '.cache/ms-playwright');
const STUBS = path.join(W, 'stubs'), IN = path.join(W, 'in'), MODE = path.join(W, 'mode.json');
const ENV = baseEnv(W, { GSD_UI_BUDGET_MS: '8000', GSD_NPM_GLOBAL_ROOT: path.join(W, 'global'), PLAYWRIGHT_BROWSERS_PATH: BROWSERS, GSD_PLAYWRIGHT_ROOT: PWROOT });
const R = path.join(W, 'app'), PD = path.join(R, '.planning/phases/07-shop');
const f = (n: string): string => path.join(PD, `07-${n}.md`);
const git = (...a: string[]): void => void gitOk(ENV, R, a);
const commit = (m: string): void => { git('add', '-A'); git('commit', '-qm', m, '--allow-empty'); };
/** a time of the server, this many minutes ago */
const ago = (min: number, l = 'en-GB'): string => { const d = new Date(Date.now() - min * 60_000), p = (o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(l, { ...o, timeZone: 'UTC' }).format(d); return `${p({ day: 'numeric' })} ${p({ month: 'long' })} ${p({ year: 'numeric' })} ${p({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`; };
let mode: Record<string, string> = { no: '4711', when: ago(600), id: 'a9x3k2', price: '10.00', sum: '1200', word: 'Buy now', color: '#1a7f37' };
const set = (o: Record<string, string>): void => { mode = { ...mode, ...o }; writeFileSync(MODE, JSON.stringify(mode)); };
let n = 0;
/** another number, time and id, as each visit makes them */
const later = (): void => { n++; set({ no: String(4711 + n), when: ago(300 - n * 20), id: `q${n}z8b7${n}` }); };

const SERVER = `
const http = require('node:http'), fs = require('node:fs'), f = process.argv[2];
http.createServer((q, r) => {
  const m = JSON.parse(fs.readFileSync(f, 'utf8')), p = new URL(q.url, 'http://x').pathname;
  const head = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Shop</title><style>body{font:16px sans-serif;margin:20px;color:#111;background:#fff}button{font:16px sans-serif;padding:12px;color:#fff;background:' + m.color + '}</style>';
  r.setHeader('content-type', 'text/html');
  if (p === '/shop') r.end(head + '<h1>Shop</h1><p class="no">Order: ' + m.no + '</p><dl><dt>Sent</dt><dd class="when">' + m.when + '</dd></dl><p><span>Summe</span> <span>Bestellung:</span> <b class="sum">' + m.sum + '</b></p><p>Price ' + m.price + '</p>' + (m.toast ? '<p class="toast">Saved</p><script>new MutationObserver(() => { document.querySelector(".toast").textContent = ""; }).observe(document.querySelector(".no"), { subtree: true, characterData: true })</script>' : '') + '<button onclick="o.textContent=\\'Bought\\'">' + m.word + '</button><p id="o"></p>');
  else if (p === '/ar') r.end(head.replace('lang="en"', 'lang="ar" dir="rtl"') + '<h1>المتجر</h1><p class="no">الطلب: ' + m.arNo + '</p><dl><dt>أُرسل</dt><dd class="when">' + m.arWhen + '</dd></dl><p>السعر ' + m.arPrice + '</p>');
  else if (p === '/orders') r.end(head + '<h1>Orders</h1><p class="ref">Ref ' + m.id + '</p>');
  else { r.statusCode = p === '/favicon.ico' ? 204 : 404; r.end(); }
}).listen(0, '127.0.0.1', function () { console.log(this.address().port); });`;
const MARKS = ['moves: /shop | .no | 4 digits after "Order:" or "Bestellung:"', 'moves: * | .when | date and time after "Sent" also "just now"', 'moves: /orders | .ref | record number after "Ref"', 'moves: /shop | .sum | 4 digits after "Bestellung:"'];
let PORT = '', kill = (): void => {};
after(() => kill());
const layout = (marks: string[] = MARKS): void => w(f('LAYOUT'), ['sketch: skip a test', `url: http://127.0.0.1:${PORT}`, 'user: a buyer', 'pages: /shop', 'main_button: none', ...marks, '', '## Tasks', '', '### T1: Buy', 'start: /shop', 'budget: 4', 'at: 375', `- click: ${mode.word}`, '- see: Bought', ''].join('\n'));
const cmd = (c: string, ...a: string[]): string => { const r = gsdt(ENV, c, a, { cwd: R }); assert.equal(r.status, 0, `${c} ${a.join(' ')}\n${r.out}`); return r.out; };
const judged = (): number => (existsSync(path.join(IN, 'log')) ? read(path.join(IN, 'log')).trim().split('\n').filter((x) => x === 'judge').length : 0);
const look = (): string => { const o = cmd('gsdt-ui', 'look', '7'); writeFileSync(f('UI-LOOK'), read(f('UI-LOOK')).replace(/^- ([REQ]\d+): $/gm, (_, x: string) => `- ${x}: ok — ${x} seen ${Math.random()}`)); return o; };
const review = (): void => w(f('UI-REVIEW'), `---\ncapture: ${uiFm(f('UI-CHECK'), 'capture')}\n---\nfine\n`);
const yes = (): void => { cmd('gsdt-ui', 'sheet', '7'); cmd('gsdt-ui', 'approve', '7'); };
const all = (): void => { cmd('gsdt-ui', 'check', '7'); look(); cmd('gsdt-accept', 'run', '7'); review(); yes(); commit('evidence'); };
const again = (): void => { cmd('gsdt-ui', 'check', '7'); if (uiLookState(R, PD, '07') !== 'complete') look(); cmd('gsdt-accept', 'run', '7'); };
/** for a red test: which pictures are others than those of the yes, and where */
const differs = (): string => {
  const was = approvedPictures(R, PD, '07'), now = path.join(PD, '07-SHOTS');
  if (was === '') return 'the pictures of the yes are not there';
  const html = read(path.join(was, 'index.html')), block = acceptSheetBlock(PD, '07', path.join(now, 'accept'));
  const other = [`capture of the yes ${uiFm(f('UI-APPROVAL'), 'capture')}, of the check ${uiFm(f('UI-CHECK'), 'capture')}`, `new points: ${uiNewSinceYes(PD, '07').join('; ')}`, acceptSheetApply(html, block) === html ? 'the owner test says the same' : `the owner test was ${html.split('<ul>')[1]?.split('</ul>')[0]}\nand is ${block.split('<ul>')[1]?.split('</ul>')[0]}`];
  const names = (d: string): string => readdirSync(d, { recursive: true }).map(String).filter((x) => x.endsWith('.png')).sort().join(' ');
  if (names(was) !== names(now)) other.push(`files were ${names(was)}\nand are ${names(now)}`);
  return [...other, ...readdirSync(now, { recursive: true }).map(String).filter((x) => x.endsWith('.png') && !x.includes('compare')).map((x) => {
    const [a, b] = [was, now].map((d) => (existsSync(path.join(d, x)) ? readPng(readFileSync(comparedFile(d, x))) : null));
    if (!a || !b) return `${x}: not in both`;
    if (a.width !== b.width || a.height !== b.height) return `${x}: ${a.width}x${a.height} → ${b.width}x${b.height}`;
    let n = 0, max = 0, x0 = a.width, x1 = 0, y0 = a.height, y1 = 0;
    for (let i = 0; i < a.data.length; i++) { const d = Math.abs(a.data[i]! - b.data[i]!); if (d === 0) continue; const at = Math.floor(i / a.dot), cx = at % a.width, cy = Math.floor(at / a.width); n++; max = Math.max(max, d); x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy); }
    return n === 0 ? '' : `${x}: ${n} values, at most ${max}, x ${x0}-${x1}, y ${y0}-${y1}, twin ${existsSync(path.join(was, path.dirname(x), 'compare', path.basename(x)))} ${existsSync(path.join(now, path.dirname(x), 'compare', path.basename(x)))}`;
  }).filter(Boolean)].join('\n');
};
const states = (): string => [uiCheckState(R, PD, '07'), uiLookState(R, PD, '07'), acceptStep(R, PD, '07').state, uiApprovalState(PD, '07')].join(' ');
const holds = (why = ''): void => { const now = states(); if (now !== 'passed complete ok ok') assert.fail(`${why}: ${now}\n${differs()}`); };

const LABEL = '4 digits after "Order" or "order" or "Order:" or "رقم الطلب" or "الطلب" or "Bestellung"';
/** 1200 is an amount or a count here: the words of the mark are only a piece of its label, or belong to another value */
const COMPARED: [string, string, string?][] = [
  ['a dt of two blocks', '<dl><dt><div>Price per</div><div>order</div></dt><dd class=v>1200</dd></dl>'],
  ['a small line over the heading', '<small style=display:block>Total of the</small><h4>Order</h4><p class=v>1200</p>'],
  ['two lines over the value', '<div>Price per<br>order</div><div class=v>1200</div>'],
  ['a card whose label stands under the value', '<div style="display:flex;gap:40px"><div><div>4711</div><div>Order</div></div><div><div class=v>1200</div><div>Seats left</div></div></div>'],
  ['the same cards, one over the other', '<div><div>4711</div><div>Order</div></div><div><div class=v>1200</div><div>Seats left</div></div>'],
  ['German in two blocks', '<div>Summe der</div><div>Bestellung</div><div class=v>1200</div>'],
  ['Arabic in two blocks', '<div dir=rtl><div>سعر</div><div>الطلب</div><div class=v>١٢٠٠</div></div>', 'ar'],
  ['inline-blocks that wrap', '<div style=width:90px><span style=display:inline-block>Price per</span> <span style=display:inline-block>order</span> <b class=v>1200</b></div>'],
  ['a row that wraps', '<div style="display:flex;flex-wrap:wrap;gap:8px;width:110px"><span>Price per</span><span>order</span><b class=v>1200</b></div>'],
  ['a line close over the line', '<div>Price per</div><div class=v>order 1200</div>'],
  ['pieces far apart', '<div style="display:flex;gap:28px"><span>Seats per</span><span>order</span></div><div style=margin-left:95px class=v>1200</div>'],
  ['a list in two columns', '<dl style="display:grid;grid-template-columns:1fr 1fr"><dt>Seats left</dt><dt>Order</dt><dd class=v>1200</dd><dd>4711</dd></dl>'],
  ['a table whose last heading is Order', '<table style=width:100%><tr><th>Seats</th><th>Room</th><th>Order</th></tr><tr><td class=v>1200</td><td>A</td><td>4711</td></tr></table>'],
  ['a cell beside, a price over it', '<table><tr><th>Kind</th><th>Price</th></tr><tr><td>Order</td><td class=v>1200</td></tr></table>'],
  ['the same with no headings', '<table><tr><td>Kind</td><td>Price</td></tr><tr><td>Order</td><td class=v>1200</td></tr></table>'],
  ['the same with no table', '<div style="display:grid;grid-template-columns:60px 60px;row-gap:16px"><b>Kind</b><b>Price</b><span>Order</span><span class=v>1200</span></div>'],
  ['two headings over one column', '<table><tr><th colspan=2>Price</th></tr><tr><th>Order</th><th>Room</th></tr><tr><td class=v>1200</td><td>300</td></tr></table>'],
  ['a table whose caption says the rest', '<table><caption>Price per</caption><tr><th>Order</th><td class=v>1200</td></tr></table>'],
  ['lines far apart in one block', '<div style=width:90px;line-height:3><span style=display:inline-block>Price per</span> <span style=display:inline-block>order</span> <b class=v>1200</b></div>'],
  ['two lines far apart over the value', '<div style=line-height:3>Price per<br>order</div><div class=v>1200</div>'],
  ['a label over it, but at the side', '<div style=margin-left:150px>Order</div><div class=v>1200</div>'],
  ['a label far over it', '<div style=margin-bottom:60px>Order</div><div class=v>1200</div>'],
  ['a text just as close under it', '<div>Order</div><div class=v>1200</div><div>Seats left</div>'],
  ['a heading over the value only', '<div style="display:grid;grid-template-columns:60px 60px"><span></span><b>Price</b><span>Order</span><span class=v>1200</span></div>'],
  ['headings with a colon', '<div style="display:grid;grid-template-columns:60px 60px"><b>Kind:</b><b>Price:</b><span>Order:</span><span class=v>1200</span></div>'],
  ['two dt', '<dl><dt>Price per</dt><dt>Order</dt><dd class=v>1200</dd></dl>'],
  ['a row of three cells', '<table style=width:100%><tr><th>Order</th><td>4711</td><td class=v>1200</td></tr></table>'],
  ['headings on both sides', '<table><tr><th></th><th>Order</th></tr><tr><th>Price</th><td class=v>1200</td></tr></table>'],
  ['a heading over the whole width', '<table style=width:100%><tr><th>Order</th><th>Room</th></tr><tr><th colspan=2>Prices</th></tr><tr><td class=v>1200</td><td>A</td></tr></table>'],
  ['a cell with a colon beside, a heading over it', '<table><tr><th>Kind</th><th>Price</th></tr><tr><td>Order:</td><td class=v>1200</td></tr></table>'],
  ['a piece that the style puts first', '<div style="display:flex;gap:6px"><span>order</span><b class=v>1200</b><span style=order:-1>Price per</span></div>'],
  ['a far label beside a card', '<div style="display:flex;gap:60px"><span>Order:</span><div><div class=v>1200</div><div>Seats left</div></div></div>'],
  ['edge to edge without a colon', '<div style="display:flex;justify-content:space-between;margin-bottom:30px"><b>Kind</b><b>Price</b></div><div style="display:flex;justify-content:space-between"><span>Order</span><span class=v>1200</span></div>'],
  ['a currency drawn by the style', '<style>.v::after{content:" €"}</style><p>Order: <b class=v>1200</b></p>'],
  ['a currency drawn by the block around it', '<style>.m::after{content:" €"}</style><p>Order:</p><div class=m><div class=v>1200</div></div>'],
  ['a word drawn by the style', '<style>.q::before{content:"Total "}</style><p><span class=q>Order</span> <b class=v>1200</b></p>'],
  ['a word drawn over the value', '<style>.q::before{content:"Total "}</style><div class=q>Order</div><div class=v style=margin-left:45px>1200</div>'],
  ['a cell with its heading drawn', '<style>td{display:block}td::before{content:attr(data-l) " "}</style><table><tr><td data-l=Kind>Order</td><td class=v data-l=Price>1200</td></tr></table>'],
  ['an empty sign between', '<style>.e::before{content:"€"}</style><div style="display:flex;gap:4px"><span>Order:</span><i class=e></i><b class=v>1200</b></div>'],
  ['a sign drawn as a picture of the style', '<style>.e::before{content:"";background:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=);display:inline-block;width:9px;height:9px}</style><p>Order: <i class=e></i><b class=v>1200</b></p>'],
  ['a drawn sign before it', '<p>Order <svg width=12 height=12><rect width=12 height=12 /></svg> <b class=v>1200</b></p>'],
  ['the currency alone on the line under it', '<p>Order: <b class=v>1200</b></p><div>EUR</div>'],
  ['the currency under it in the same block', '<p>Order <b class=v>1200</b><br>€</p>'],
  ['the currency in Arabic under it', '<div>Order</div><div class=v>1200</div><div>جنيه</div>'],
  ['an edge row with a third text', '<div style="display:flex;justify-content:space-between"><span>Order</span><b class=v>1200</b><span>left</span></div>'],
  ['an edge row, its label in two texts', '<div style="display:flex;justify-content:space-between"><span><i>Price per</i> Order</span><b class=v>1200</b></div>'],
  ['an edge row with more of its label over it', '<div>Price per</div><div style="display:flex;justify-content:space-between"><span>Order</span><b class=v>1200</b></div>'],
  ['a picture after it', '<p>Order: <b class=v>1200</b> <img width=12 height=12 src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></p>'],
  ['a choice of the currency after it', '<p>Order: <b class=v>1200</b> <select><option>EUR</select></p>'],
];
/** 4711 is a number of a record: its whole label is known */
const MASKED: [string, string, string?][] = [
  ['in one text', '<h1>Shop</h1><p class=v>Order: 4711</p>'],
  ['in one line', '<h1>Shop</h1><p>Order: <b class=v>4711</b></p><p>Seats: 30</p>'],
  ['a list', '<dl><dt>State</dt><dd>open</dd><dt>Order</dt><dd class=v>4711</dd><dt>Seats</dt><dd>30</dd></dl>'],
  ['a list with a short label', '<dl><dt>طلب</dt><dd>1</dd><dt style=font-size:9px>Order</dt><dd class=v>4711</dd></dl>'],
  ['a list in rows', '<dl style="display:grid;grid-template-columns:1fr 1fr"><dt>State</dt><dd>open</dd><dt>Order</dt><dd class=v>4711</dd><dt>Seats</dt><dd>30</dd></dl>'],
  ['a column', '<table style=width:100%><tr><th>Seats</th><th>Order</th></tr><tr><td>30</td><td>4700</td></tr><tr><td>31</td><td class=v>4711</td></tr></table>'],
  ['a row with its heading', '<table style=width:100%><tr><th>State</th><td>open</td></tr><tr><th>Order</th><td class=v>4711</td></tr></table>'],
  ['a heading over it', '<div>Order</div><div class=v>4711</div><p>Seats: 30</p>'],
  ['a row from edge to edge', '<div style="display:flex;justify-content:space-between"><span>State:</span><span>open</span></div><div style="display:flex;justify-content:space-between"><span>Order:</span><span class=v>4711</span></div>'],
  ['a row from edge to edge, its label in two pieces', '<div style="display:flex;justify-content:space-between"><span><i>Ord</i>er:</span><b class=v>4711</b></div>'],
  ['a row from edge to edge without a colon', '<p style=margin-bottom:40px>Shop</p><div style="display:flex;justify-content:space-between"><span>Order</span><b class=v>4711</b></div><p style=margin-top:40px>Seats: 30</p>'],
  ['close rows', '<div>State: open</div><div class=v>Order: 4711</div><div>Seats: 30</div>'],
  ['a value on the next line', '<p style=width:60px;line-height:3>Order <b class=v>4711</b></p>'],
  ['label elements', '<style>label{display:block}</style><label>Order</label><div class=v>4711</div><label>Seats</label><div>30</div>'],
  ['a picture at the other edge', '<div style="display:flex;justify-content:space-between"><span>Order: <b class=v>4711</b></span><svg width=20 height=20></svg></div>'],
  ['Arabic', '<p dir=rtl><span>رقم</span> <span>الطلب</span> <b class=v>٤٧١١</b></p>', 'ar'],
  ['a clearfix draws nothing', '<style>.c::after{content:" ";display:table;clear:both}</style><p class=c>Order: <b class=v>4711</b></p>'],
];
test('the place on the screen says what the label of a value is; in doubt there is none', { skip }, async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = BROWSERS;
  const browser = await createRequire(path.join(PWROOT, 'x.js'))('playwright').chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 800 } }), spot = readSpot(`* | .v | ${LABEL}`) as Spot, wrong: string[] = [];
    assert.equal(typeof spot, 'object', String(spot));
    for (const [list, good] of [[COMPARED, false], [MASKED, true]] as const) for (const [name, html, lang] of list) {
      await page.setContent(`<!doctype html><html lang="${lang ?? 'en'}"><style>body{font:16px sans-serif;margin:20px}*{box-sizing:border-box}</style>${html}`);
      const got = (await page.evaluate(readSpots, '.v'))!;
      assert.equal(got.length, 1, name);
      if ((spotHit(spot, got[0]!) !== null) !== good) wrong.push(`${good ? 'asks for nothing' : 'hides a change'}: ${name} ${JSON.stringify(got[0])}`);
    }
    assert.deepEqual(wrong, []);
  } finally { await browser.close(); }
});

test('setup: the shop, the phase, the first yes', { skip }, async () => {
  stubSh(STUBS, 'codex', `#!/bin/sh\nexec "${process.execPath}" "${STUBS}/codex.js" "$@"\n`);
  w(path.join(STUBS, 'codex.js'), `${STUB_SANDBOX_JS}
const fs = require('fs'), a = process.argv.slice(2), input = fs.readFileSync(0, 'utf8');
const stage = input.includes('Write the test scenarios') ? 'tests' : 'judge';
let ans;
if (stage === 'tests') ans = fs.readFileSync(${JSON.stringify(path.join(IN, 'scen.md'))}, 'utf8');
else ans = '## Results\\n\\n' + fs.readFileSync('WALK.md', 'utf8').split(/^## /m).slice(1).map((s) => '- ' + s.split('\\n')[0].trim() + ' | pass | seen | ' + [...s.matchAll(/^- walk\\/(\\S+\\.png)/gm)].pop()[1]).join('\\n') + '\\n\\n## Retry\\n\\nNone.\\n';
fs.appendFileSync(${JSON.stringify(path.join(IN, 'log'))}, stage + '\\n');
fs.writeFileSync(a[a.indexOf('-o') + 1], ans);
`);
  ENV.PATH = pathWith(STUBS, ...(process.env.PATH ?? '').split(path.delimiter));
  set({});
  w(path.join(W, 'server.cjs'), SERVER);
  const srv = spawn(process.execPath, [path.join(W, 'server.cjs'), MODE], { stdio: ['ignore', 'pipe', 'inherit'] });
  kill = () => void srv.kill();
  PORT = await new Promise((r) => srv.stdout.once('data', (d) => r(String(d).trim())));
  initRepo(ENV, R);
  w(path.join(R, '.gsd.conf'), `base = develop\ninstall = none\nui_gates = strict\nreview_provider = codex\nui_reset = echo 1 >> ${path.join(W, 'resets')}\n`);
  w(path.join(R, 'src/app.js'), '1\n');
  w(path.join(R, 'tests/a.test.js'), '1\n');
  commit('init');
  git('checkout', '-q', '-b', 'phase-7-shop');
  w(f('SPEC'), '# R\n\n1. A buyer buys.\n2. A buyer sees orders.\n');
  w(path.join(IN, 'scen.md'), '## Scenarios\n\n### A1: Buys\nreq: R1 "A buyer buys"\nstart: /shop\n- click: Buy now\n- see: Bought\n\n### A2: Orders\nreq: R2 "sees orders"\nstart: /orders\n- see: Orders\n');
  layout();
  all();
  assert.equal(read(path.join(W, 'resets')).trim().split('\n').length, 2, 'the data is set back before the check and before the walk of the owner test');
  holds();
});

test('each mark is a point on the sheet, and the pictures shown are the real ones', { skip }, () => {
  const check = read(f('UI-CHECK'));
  assert.match(check, /^## Not compared$/m);
  for (const m of MARKS) assert.ok(check.includes(`- ${m.slice(7)}`), m);
  assert.match(check, /^- .* — \d+ places?: .*\d/m, 'with what it held');
  assert.match(check, /^- \/orders .* — its page was not opened in this check$/m);
  assert.match(check, /^## Marked, but fitted nowhere\n\n- \/shop \| \.sum \| 4 digits after "Bestellung:"$/m, `the price under a mark is compared, and the sheet says so\n${check.slice(check.indexOf('## Not compared'))}`);
  const sheet = read(path.join(PD, '07-SHOTS/index.html'));
  assert.match(sheet, /Not compared, because it changes by itself \(3\)/);
  assert.match(sheet, /it fitted nowhere, so it is compared \(1\)/);
  assert.ok(!sheet.includes('compare/'), 'the sheet links the real pictures');
  assert.ok(existsSync(path.join(PD, '07-SHOTS/compare')) && existsSync(path.join(PD, '07-SHOTS/accept/compare')));
  for (const d of ['07-SHOTS', '07-SHOTS/accept']) for (const x of readdirSync(path.join(PD, d, 'compare'))) assert.ok(!readFileSync(path.join(PD, d, x)).equals(readFileSync(path.join(PD, d, 'compare', x))), `${d}/${x}: the real value is back before the next picture`);
});

test('a new time, number and id: nothing is judged again and the yes stays', { skip }, () => {
  const cap = uiFm(f('UI-CHECK'), 'capture'), calls = judged();
  const hashes = (): string => read(f('UI-CHECK')).split('## Picture hashes')[1]!.split('\n## ')[0]!, seen = hashes();
  const real = readFileSync(path.join(PD, '07-SHOTS/accept/a2-0.png'));
  for (let i = 0; i < 2; i++) { later(); w(path.join(R, 'tests/a.test.js'), `${i + 2}\n`); commit('t'); again(); holds(); }
  assert.equal(uiFm(f('UI-CHECK'), 'capture'), cap);
  assert.equal(hashes(), seen, 'the look has nothing new to answer');
  assert.equal(judged(), calls, 'the reviewer was not asked again');
  assert.ok(!real.equals(readFileSync(path.join(PD, '07-SHOTS/accept/a2-0.png'))), 'the real picture is the new one');
  set({ when: 'just now' });
  again();
  holds('the relative form is the same spot');
});

test('a price, a word, a color or another shape makes the yes old', { skip }, () => {
  const good = { ...mode };
  for (const [o, why] of [[{ price: '10.01' }, 'price'], [{ sum: '9900' }, 'a sum: the mark knows only the end of its label'], [{ word: 'Buy  n0w' }, 'word'], [{ color: '#1a7f3f' }, 'color'], [{ no: '471' }, 'three digits'], [{ when: 'tomorrow' }, 'another word'], [{ when: ago(-3000) }, 'a date to come']] as [Record<string, string>, string][]) {
    set(o);
    if (o.word === undefined) cmd('gsdt-ui', 'check', '7');
    else gsdt(ENV, 'gsdt-ui', ['check', '7'], { cwd: R }); // the job does not find its button: failed, and its pictures are others
    assert.equal(uiApprovalState(PD, '07'), 'stale', why);
    set(good);
    again();
    holds(`back after: ${why}`);
  }
});

test('a dot that differs by 2 of 255 is drawing noise, by more it is not', { skip }, () => {
  set({ color: '#1a7f39' });
  again();
  holds();
  set({ color: '#1a7f3b' }); // two steps of 2: held against the picture of the yes, not against the last one
  cmd('gsdt-ui', 'check', '7');
  assert.equal(uiApprovalState(PD, '07'), 'stale');
  set({ color: '#1a7f37' });
  again();
});

test('a new mark asks the owner; a mark that cannot be read stops the check; with no mark all is compared', { skip }, () => {
  layout([...MARKS, 'moves: /shop | .no | record number']);
  again();
  assert.equal(uiApprovalState(PD, '07'), 'stale');
  assert.deepEqual(uiNewSinceYes(PD, '07'), ['marked as changing by itself, but it fitted nowhere, so it is compared: /shop | .no | record number']);
  layout([...MARKS, 'moves: /shop | .no | 4 digits']);
  const r = gsdt(ENV, 'gsdt-ui', ['check', '7'], { cwd: R });
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /name the words right before it/);
  assert.equal(uiCheckState(R, PD, '07'), 'error');
  layout([]);
  all();
  assert.ok(!existsSync(path.join(PD, '07-SHOTS/compare')) && !read(f('UI-CHECK')).includes('## Not compared'));
  set({ color: '#1a7f39' });
  again();
  holds('noise is none without a mark too');
  set({ color: '#1a7f37' });
  later();
  cmd('gsdt-ui', 'check', '7');
  assert.equal(uiApprovalState(PD, '07'), 'stale');
});

test('a message that goes away between the two pictures: the second one is not used', { skip }, () => {
  const twins = (): number => readdirSync(path.join(PD, '07-SHOTS/compare')).filter((x) => x.startsWith('shop')).length;
  layout();
  cmd('gsdt-ui', 'check', '7');
  assert.ok(twins() > 0);
  set({ toast: '1' });
  cmd('gsdt-ui', 'check', '7');
  const shop = existsSync(path.join(PD, '07-SHOTS/compare')) ? twins() : 0;
  assert.equal(shop, 0);
  set({ toast: '' });
  layout([]);
});

test('a right-to-left page with Arabic digits', { skip }, () => {
  const ar = ['moves: /ar | .no | 4 digits after "Order:" or "الطلب:"', 'moves: /ar | .when | date and time after "أُرسل" also "الآن" or "منذ {n} دقائق"'];
  w(f('LAYOUT'), read(f('LAYOUT')).replace('pages: /shop', `pages: /ar\n${ar.join('\n')}`));
  set({ arNo: '٤٧١١', arWhen: ago(200, 'ar-EG'), arPrice: '١٠٫٠٠' });
  all();
  set({ arNo: '٤٧١٢', arWhen: 'منذ ٥ دقائق' });
  again();
  holds();
  set({ arPrice: '١٠٫٠١' });
  cmd('gsdt-ui', 'check', '7');
  assert.equal(uiApprovalState(PD, '07'), 'stale');
});
