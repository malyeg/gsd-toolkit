// tests/test-ui-browser.sh → node:test. The REAL runner behind `gsdt-ui check` (src/ui-check.ts) in a real browser,
// against the pages in tests/fixtures/ui/: one page per check (C1–C8), the questions, waivers, the capture id, the sheet,
// and how the runner finds the project's Playwright.
//
// Needs a folder with Playwright and its Chromium installed:
//   mkdir pw && cd pw && npm init -y && npm i -D playwright && npx playwright install chromium
//   GSD_PLAYWRIGHT_ROOT=$PWD node --test tests/node/ui-browser.test.ts
// Without GSD_PLAYWRIGHT_ROOT it SKIPS, exit 0. CI sets it. GSD_TEST_REQUIRE_BROWSER=1 turns the skip into a failure.
import { existsSync, mkdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  HOST_PLAYWRIGHT_ROOT, PKG, WIN, add, baseEnv, fileHas, fileHasnt, files, fmv as fmvOf, gitOk, gitOut, gsdt, has, hasnt, initRepo, is, lf, mkWork, ok, pathWith, read, startServer, STUB_SANDBOX_JS, stubSh, w,
} from './g4-env.ts';
import type { Env, Server } from './g4-env.ts';

// ── the bash suite's skip rules ──
const PWROOT = HOST_PLAYWRIGHT_ROOT;
const NO_BROWSER: string | false =
  PWROOT === '' ? 'GSD_PLAYWRIGHT_ROOT is not set (a folder with playwright installed)'
    : !existsSync(path.join(PWROOT, 'node_modules/playwright/package.json')) && !existsSync(path.join(PWROOT, 'node_modules/@playwright/test/package.json')) ? `no playwright in ${PWROOT}/node_modules`
      : false;
if (NO_BROWSER !== false && process.env.GSD_TEST_REQUIRE_BROWSER === '1') throw new Error(`SKIP is a failure (GSD_TEST_REQUIRE_BROWSER=1): ${NO_BROWSER}`);
if (NO_BROWSER !== false) process.stdout.write(`SKIP: ${NO_BROWSER}\n`);

// Chromium is found where the host's own Playwright keeps it, although HOME here is a throwaway.
const BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH
  ?? (process.platform === 'darwin' ? path.join(homedir(), 'Library', 'Caches', 'ms-playwright')
    : WIN ? path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), 'AppData', 'Local'), 'ms-playwright')
      : path.join(process.env.XDG_CACHE_HOME ?? path.join(homedir(), '.cache'), 'ms-playwright'));

const W = mkWork('g4uib-');
const ENV: Env = baseEnv(W, { GSD_UI_BUDGET_MS: '4000', GSD_NPM_GLOBAL_ROOT: path.join(W, 'global', 'node_modules'), PLAYWRIGHT_BROWSERS_PATH: BROWSERS });
ENV.PATH = pathWith(...(process.env.PATH ?? '').split(path.delimiter).filter((d) => d !== ''));
const git = (cwd: string, ...args: string[]): void => { gitOk(ENV, cwd, args); };
const g = (args: string[], env: Env = {}) => gsdt(ENV, 'gsdt-ui', args, { cwd: R, env });

const R = path.join(W, 'app');
const PD = path.join(R, '.planning/phases/07-blog');
const CHECK = path.join(PD, '07-UI-CHECK.md');
const conf = (text = ''): void => w(path.join(R, '.gsd.conf'), `base = develop\ninstall = none\n${text}`);
let PORT = 0;
let OUT = '';
const servers: Server[] = [];

// layout <line>… — write the phase LAYOUT: the address, then the lines given
const layout = (...ls: string[]): void => w(path.join(PD, '07-LAYOUT.md'), `sketch: skip a test\nurl: http://127.0.0.1:${PORT}\n${ls.map((l) => `${l}\n`).join('')}`);
const check = (): number => { const r = g(['check', '7'], { GSD_PLAYWRIGHT_ROOT: PWROOT }); OUT = r.out; return r.status; };
const nocheck = (): number => { const r = g(['check', '7'], { GSD_PLAYWRIGHT_ROOT: undefined }); OUT = r.out; return r.status; };
/** the value of key in the report's front matter (sed -n '/^---$/,/^---$/p' | sed -n "s/^key: //p") */
function fmv(key: string): string {
  const out: string[] = [];
  let on = false;
  for (const l of lf(read(CHECK)).split('\n')) {
    if (!on && l === '---') on = true;
    else if (on) {
      if (l === '---') on = false;
      else if (l.startsWith(`${key}: `)) out.push(l.slice(key.length + 2));
    }
  }
  return out.join('\n');
}
/** grep BRE → JS: | ( ) { } + ? are plain characters in a basic regex */
const bre = (p: string): RegExp => new RegExp(p.replace(/[|(){}+?]/g, '\\$&'));
/** finds <section> <start of a line> — how many lines of that report section start so (grep -c "^- <start>") */
function finds(section: string, start: string): number {
  const re = bre(`^- ${start}`);
  let on = false, n = 0;
  for (const l of lf(read(CHECK)).split('\n')) {
    if (l.startsWith('## ')) on = l === `## ${section}`;
    else if (on && re.test(l)) n++;
  }
  return n;
}
let cap1 = '';

test('setup: the pages are served, the repo is on phase-7-blog', { skip: NO_BROWSER }, async () => {
  const s = await startServer(path.join(PKG, 'tests/fixtures/ui'));
  servers.push(s); PORT = s.port;
  initRepo(ENV, R);
  mkdirSync(PD, { recursive: true });
  conf();
  git(R, 'add', '-A'); git(R, 'commit', '-qm', 'init');
  git(R, 'checkout', '-q', '-b', 'phase-7-blog');
});

test('a clean page passes', { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: Get started', 'expect: /good.html = Welcome home');
  const rc = check();
  is('exit 0', rc, 0);
  is('status: passed, nothing open', `${fmv('status')}/${fmv('failures')}/${fmv('unchecked')}/${fmv('questions')}`, 'passed/0/0/0');
  is('counts each executed check once per width', fmv('page_checks_executed'), '24');
  is('reports the executed checks for each page width', finds('Page checks executed', '/good.html | [0-9]* | C6, C8, C1, C2, C4, C5, C3, C7$'), 3);
  is('three pictures are listed', finds('Shots', '/good.html | '), 3);
  is('…and are on disk, with the sheet', `${files(path.join(PD, '07-SHOTS')).filter((f) => /^good-html-.*\.png$/.test(f)).length}/${existsSync(path.join(PD, '07-SHOTS/index.html')) ? 'sheet' : ''}`, '3/sheet');
  fileHas('the report names the runner and its version', CHECK, /^runner: [@a-z/]* [0-9]/m);
  fileHas('…and the pinned axe-core', CHECK, new RegExp(`^axe: ${read(path.join(PKG, 'lib/vendor/axe-core/VERSION')).trim().replace(/\./g, '\\.')}$`, 'm'));
  is('pictures are not staged by git add -A', gitOut(ENV, R, ['add', '-A', '-n']).split('\n').filter((l) => l.includes('SHOTS')).length, 0);
  cap1 = fmv('capture');
  check();
  is('the same pages give the same capture id', fmv('capture'), cap1);
});

test('one page per check', { skip: NO_BROWSER }, () => {
  layout('pages: /wide.html, /contrast.html, /small.html, /image.html, /error.html, /covered.html, /low.html, /twice.html, /clip.html, /redirect.html, /nope.html, /good.html',
    'main_button: /covered.html = Buy now', 'main_button: /low.html = Buy now', 'main_button: /twice.html = Buy now',
    'main_button: /good.html = css=button', 'main_button: /wide.html = none',
    'expect: /error.html = Text that is not on the page');
  const rc = check();
  is('exit 1', rc, 1);
  is('status: failed', fmv('status'), 'failed');
  ok('other pages give another capture id', fmv('capture') !== cap1);
  is('C1 the page scrolls sideways, at each width', finds('Failures', 'C1 | /wide.html | [0-9]* | div.too-wide | '), 3);
  is('C3 low contrast', finds('Failures', 'C3 | /contrast.html | 375 | .faint | contrast 2.32:1 (needs 4.5:1)'), 1);
  is('C3 text over a picture is a question, not a pass', finds('Questions', 'Q[0-9]* | /contrast.html | 375 | C3 | contrast could not be measured for 1 element'), 1);
  is('C4 small text', finds('Failures', 'C4 | /small.html | 375 | span.tiny | text at 10px (minimum 12px)'), 1);
  is('C4 text hidden from screen readers only is still seen', finds('Failures', 'C4 | /small.html | 375 | span.decor | '), 1);
  is('C4 text shrunk by a transform', finds('Failures', 'C4 | /small.html | 375 | div.shrunk | text at 8px'), 1);
  is('C4 a fractional box width (49.6px, offsetWidth 50) is rounding, not a shrink', finds('Failures', 'C4 | /small.html | 375 | span.frac'), 0);
  is('C4 text for screen readers (a 1px box) is not counted', finds('Failures', 'C4 | /small.html | 375 | span.reader-only'), 0);
  is('C5 a lazy image far down the page', finds('Failures', 'C5 | /image.html | 375 | img.late | image did not load'), 1);
  is('C6 an uncaught error fails', finds('Failures', 'C6 | /error.html | 375 | page error | boom in the page'), 1);
  is('C6 a console error is only listed', `${finds('Listed', 'C6 | /error.html | 375 | console error: listed only')}/${finds('Failures', 'C6 | /error.html | 375 | .*listed only')}`, '1/0');
  is('C7 the button is covered', finds('Failures', 'C7 | /covered.html | 375 | Buy now | the main button is covered by div.banner'), 1);
  is('C7 the button is below the first screen', finds('Failures', 'C7 | /low.html | 375 | Buy now | the main button is not on the first screen'), 1);
  is('C7 two matches', finds('Failures', 'C7 | /twice.html | 375 | Buy now | the main button is 2 matches'), 1);
  is('C7 css=<selector> finds the button', finds('Failures', 'C7 | /good.html'), 0);
  is('C7 a page without main_button: is not checked', finds('Not checked', 'C7 | /clip.html | [*] | main_button: is not set'), 1);
  is('C7 main_button: none is not reported', finds('Not checked', 'C7 | /wide.html'), 0);
  is('C8 the expected text is missing', finds('Failures', 'C8 | /error.html | 375 | expect | the text "Text that is not on the page" is not visible'), 1);
  is('C8 the page is another page (a redirect)', finds('Failures', 'C8 | /redirect.html | 375 | load | '), 1);
  is('a 404 records only the checks that ran', finds('Page checks executed', '/nope.html | [0-9]* | C6, C8$'), 3);
  is('C8 HTTP 404', finds('Failures', 'C8 | /nope.html | 375 | load | HTTP 404'), 1);
  is('C2 clipped text is a question', finds('Questions', 'Q[0-9]* | /clip.html | 375 | C2 | possible clipped text in 1 element(s): div.box'), 1);
  is('C2 text cut with dots on purpose is not asked about', finds('Questions', '.*div.dots'), 0);
  is('the clean page has no failure', finds('Failures', '[A-Z0-9]* | /good.html'), 0);
  has('the output lists the findings', OUT, 'C1 | /wide.html | 375');
  fileHas('the sheet shows a page path', path.join(PD, '07-SHOTS/index.html'), '<h2>/wide.html</h2>');
});

// C11: the style page is the measure of the colors and fonts of every other page
const DESIGN = path.join(R, '.planning/design/DESIGN.md');
test('C11: colors and fonts are held against the style page', { skip: NO_BROWSER }, () => {
  w(DESIGN, '# Design system\n\nstyle: existing a test\nstyle_page: /style.html\n');
  layout('pages: /good.html, /drift.html', 'main_button: none');
  is('exit 1', check(), 1);
  is('a color that is not on the style page, at each width', finds('Failures', 'C11 | /drift.html | [0-9]* | #c2185b · p.off | the color #c2185b is not on the style page /style.html — 1 element uses it here'), 3);
  is('a font that is not on the style page', finds('Failures', 'C11 | /drift.html | 375 | courier new · p.code | the font "courier new" is not on the style page'), 1);
  is('nothing else on that page: another syntax, a see-through color and a hidden element are not drift', finds('Failures', 'C11 | /drift.html | 375 | '), 2);
  is('a page inside the design system has no finding', finds('Failures', 'C11 | /good.html'), 0);
  is('…and no other check fails', `${fmv('failures')}`, '6');

  layout('pages: /good.html, /drift.html', 'main_button: none', 'waive: C11 | /drift.html | * | #c2185b | the brand pink, agreed', 'waive: C11 | /drift.html | * | courier new | code samples');
  is('waived by its color or font, with a reason → exit 0', check(), 0);
  is('…and listed as waived', `${fmv('status')}/${fmv('failures')}/${fmv('waived')}`, 'passed/0/6');

  // the style page itself is not held against itself
  layout('pages: /style.html', 'main_button: none');
  is('the style page is its own measure', `${check()}/${fmv('failures')}/${fmv('unchecked')}`, '0/0/0');

  // not checked is said, never passed over
  layout('pages: /drift.html', 'main_button: none');
  w(DESIGN, '# Design system\n\nstyle_page:\n');
  is('an empty style_page: → exit 0 without strict', check(), 0);
  is('…but C11 is "not checked"', finds('Not checked', 'C11 | [*] | [*] | style_page: in .planning/design/DESIGN.md is empty'), 1);
  conf('ui_gates = strict\n');
  is('…and with ui_gates = strict the check fails', `${check()}/${fmv('status')}`, '1/failed');
  conf();
  w(DESIGN, '# Design system\n\nstyle_page: /nope.html\n');
  check();
  is('a style page that does not open is "not checked"', finds('Not checked', 'C11 | [*] | [*] | the style page /nope.html could not be read: HTTP 404'), 1);
  is('…and no page is held against it', finds('Failures', 'C11'), 0);
  w(DESIGN, '# Design system\n\nNo style page line: a file from before the check.\n');
  check();
  is('a DESIGN.md with no style_page: line: C11 is listed as not run, and is not "not checked"', `${finds('Listed', 'C11 | [*] | [*] | not run')}/${fmv('unchecked')}`, '1/0');
  rmSync(DESIGN);
});

// C11 in a walked job: a step can show a color the page did not have when it opened
test('C11 at every step of a walked job, one finding per value per walk', { skip: NO_BROWSER }, () => {
  w(DESIGN, '# Design system\n\nstyle: existing a test\nstyle_page: /style.html\n');
  const job = ['', '## Tasks', '', '### T1: See the alert', 'start: /reveal.html', 'budget: 2', '- click: Show alert', '- click: Load more', '- see: Four orders.'];
  layout('pages: /reveal.html', 'main_button: Show alert', ...job);
  is('exit 1', check(), 1);
  is('the page as it opens is inside the design system', finds('Failures', 'C11 | /reveal.html'), 0);
  is('the color the first step shows is a finding of the job, at each width, with its step', `${finds('Failures', 'C11 | T1 | 375 | #c2185b · p.alert (step 1) | the color #c2185b is not on the style page /style.html')}/${finds('Failures', 'C11 | T1 | 1440 | #c2185b · p.alert (step 1) | ')}`, '1/1');
  is('…once per walk, although the next step still shows it', finds('Failures', 'C11 | T1 | '), 2);
  is('…and nothing else fails', `${fmv('failures')}/${fmv('walks')}`, '2/2');
  layout('pages: /reveal.html', 'main_button: Show alert', 'waive: C11 | * | * | #c2185b | the error red, agreed with the user', ...job);
  is('waived by its color → exit 0', `${check()}/${fmv('waived')}`, '0/2');
  rmSync(DESIGN);
});

test('waivers, strict, the minimum font', { skip: NO_BROWSER }, () => {
  layout('pages: /contrast.html, /small.html', 'main_button: none',
    'waive: C3 | /contrast.html | * | .faint | the brand grey, agreed with the user',
    'waive: C4 | * | 375 | span.tiny | legal line',
    'waive: C1 | * | * | * | matches nothing');
  check();
  is('a waived finding is listed, not counted', `${finds('Waived', 'C3 | /contrast.html | 375 | .faint | .* — waived: the brand grey')}/${finds('Failures', 'C3 | ')}`, '1/0');
  is('a waiver for one width leaves the others', `${finds('Waived', 'C4 | /small.html | 375 | span.tiny')}/${finds('Failures', 'C4 | /small.html | 768 | span.tiny')}`, '1/1');
  is('a waiver that matched nothing is listed', finds('Listed', 'waive | [*] | [*] | matched nothing: C1'), 1);
  is('waived: counts them', fmv('waived'), 4);
  layout('pages: /good.html');
  let rc = check();
  is('warn: a page without main_button: passes, counted as not checked', `${rc}/${fmv('status')}/${fmv('unchecked')}`, '0/passed/1');
  conf('ui_gates = strict\nui_min_font = 20\n');
  rc = check();
  is('strict: not checked is a failure', `${rc}/${fmv('status')}`, '1/failed');
  is('ui_min_font = 20 → the 16px text fails', finds('Failures', 'C4 | /good.html | 375 | .* | text at 16px (minimum 20px)'), 2);
  conf();
});

test('bad LAYOUT lines stop the run', { skip: NO_BROWSER }, () => {
  const refuses = (label: string, reason: string): void => {
    const rc = check();
    ok(label, rc === 2 && OUT.includes(reason) && fmv('status') === 'error', `exit ${rc}: ${OUT.split('\n').slice(-4).join('\n')}`);
  };
  layout('pages: /good.html', 'waive: C3 | /good.html | 375 | .x');
  refuses('a waiver without a reason', 'waive: needs 5 fields');
  layout('pages: /good.html', 'waive: C8 | * | * | * | we like 404');
  refuses('a waiver for a check that cannot be waived', 'C8 is not a check that can be waived');
  layout('pages: /good.html', 'waive: C3 | /other.html | * | * | reason');
  refuses('a waiver for a page that is not in pages:', 'which is not in pages:');
  layout('pages: /good.html', 'main_button: /other.html = Go');
  refuses('main_button: for a page that is not in pages:', 'main_button: names /other.html');
  layout('pages: /good.html', 'main_button: /good.html = Go', 'main_button: /good.html = Stop');
  refuses('two main_button: lines for one page', 'main_button: has two lines for /good.html');
  is('no pictures stay after a run that could not finish', files(path.join(PD, '07-SHOTS'), ['.gitignore']).length, 0);
});

test('a missing Chromium binary records the failed launch', { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: Get started');
  const r = g(['check', '7'], { GSD_PLAYWRIGHT_ROOT: PWROOT, PLAYWRIGHT_BROWSERS_PATH: path.join(W, 'no-browsers') });
  is('the command reports an unexecuted check', r.status, 2);
  is('the report records an error', fmv('status'), 'error');
  fileHas('the report names the failed browser launch', CHECK, /has no browser yet/);
  is('a failed launch carries no capture', fmv('capture'), '');
});

test("finding the project's Playwright", { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: Get started');
  // a folder that resolves `playwright` but is not the real one (never loaded: the runner stops at "several installs" before it loads anything)
  const fake = (d: string): void => {
    w(path.join(R, d, 'node_modules/playwright/package.json'), '{"name":"playwright","version":"0.0.1","main":"index.js"}\n');
    w(path.join(R, d, 'node_modules/playwright/index.js'), 'module.exports = {};\n');
    w(path.join(R, d, 'package.json'), '{"name":"x"}\n');
  };
  w(path.join(R, '.gitignore'), 'node_modules/\n');
  let rc = nocheck();
  is('no Playwright anywhere → exit 2', rc, 2);
  has('…says how to install it once per machine', OUT, 'npm i -g playwright');
  mkdirSync(path.join(W, 'global'), { recursive: true });
  symlinkSync(path.join(PWROOT, 'node_modules'), path.join(W, 'global', 'node_modules'), 'junction');
  rc = nocheck();
  is('no Playwright in the project → the global one', `${rc}/${fmv('status')}`, '0/passed');
  fileHas('…and the report says so', CHECK, /^runner: .* \(global\)$/m);
  fake('apps/web'); fake('apps/admin');
  rc = nocheck();
  // (the global install is still there: a project with its own installs never falls back to it)
  is('two installs, no app: → exit 2', rc, 2);
  has('…asks for app: and names both', OUT, 'several Playwright installs (apps/admin, apps/web)');
  rmSync(path.join(R, 'apps/admin'), { recursive: true, force: true });
  rmSync(path.join(R, 'apps/web'), { recursive: true, force: true });
  rmSync(path.join(W, 'global'), { recursive: true, force: true });
  w(path.join(R, 'apps/web/package.json'), '{"name":"web"}\n');
  symlinkSync(path.join(PWROOT, 'node_modules'), path.join(R, 'apps/web/node_modules'), 'junction');
  rc = nocheck();
  is('one install in apps/* is found', `${rc}/${fmv('status')}`, '0/passed');
  fileHas('…and recorded with its folder', CHECK, /^runner: .* \(apps\/web\)$/m);
  fake('apps/admin');
  add(path.join(PD, '07-LAYOUT.md'), 'app: apps/web\n');
  rc = nocheck();
  is('app: picks one of several', `${rc}/${fmv('status')}`, '0/passed');
  const L = path.join(PD, '07-LAYOUT.md');
  w(L, read(L).replace(/^app:.*$/m, 'app: apps/none'));
  rc = nocheck();
  is('app: without Playwright → exit 2', rc, 2);
  has('…names the folder', OUT, 'no Playwright in apps/none (app: in 07-LAYOUT.md)');
  rmSync(path.join(R, 'apps'), { recursive: true, force: true });
});

test('the sheet escapes what it shows', { skip: NO_BROWSER }, async () => {
  mkdirSync(path.join(W, 'site2'), { recursive: true });
  w(path.join(W, 'site2/x.html'),
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title></head><body style="font:16px sans-serif">\n' +
    '<h1>Inject</h1><span class="a&quot;><script>alert(1)</script>" style="font-size:9px">tiny &lt;img src=x onerror=alert(2)&gt; text</span>\n' +
    '</body></html>\n');
  const s2 = await startServer(path.join(W, 'site2'));
  servers.push(s2);
  w(path.join(PD, '07-LAYOUT.md'), `sketch: skip a test\nurl: http://127.0.0.1:${s2.port}\npages: /x.html\nmain_button: none\n`);
  check();
  is('the finding is reported', finds('Failures', 'C4 | /x.html | 375 | '), 1);
  const sheet = path.join(PD, '07-SHOTS/index.html');
  fileHasnt('no tag from the page reaches the sheet', sheet, /<script>alert|<img src=x/);
  fileHas('…it is shown as text', sheet, '&lt;img src=x onerror=alert(2)&gt;');
});

// ── the jobs: `## Tasks` walked step by step (docs/plan-ux.md) ──────────────────
const SHOTS = path.join(PD, '07-SHOTS');
const SHEET = path.join(SHOTS, 'index.html');
const checkWith = (env: Env): number => { const r = g(['check', '7'], { GSD_PLAYWRIGHT_ROOT: PWROOT, ...env }); OUT = r.out; return r.status; };
const pictures = (re: RegExp): number => files(SHOTS).filter((f) => re.test(f)).length;

test('a job is walked: a picture after each step, a strip on the sheet, ease lines in the look', { skip: NO_BROWSER }, () => {
  layout('user: a receptionist on a phone, 30 times a day', 'pages: /flow.html', 'main_button: New visit', '', '## Tasks', '',
    '### T1: Book a visit', 'start: /flow.html', 'budget: 4',
    '- click: New visit', '- fill: Patient = Ada Lovelace', '- select: Kind = Follow-up', '- click: "Save"', '- see: Visit booked: Follow-up');
  const rc = check();
  is('exit 0', rc, 0);
  is('status: passed, nothing open, two walks (375 and 1440)', `${fmv('status')}/${fmv('failures')}/${fmv('unchecked')}/${fmv('questions')}/${fmv('walks')}`, 'passed/0/0/0/2');
  is('the walk is recorded with its actions and budget', finds('Walks', 'T1 | 375 | Book a visit | 4 | 4 | done'), 1);
  is('…at the wide width too', finds('Walks', 'T1 | 1440 | Book a visit | 4 | 4 | done'), 1);
  is('a picture of the start and one after each action (see: adds none when nothing changed)', finds('Walk shots', 'T1 | 375 | '), 5);
  is('…named by its step', finds('Walk shots', 'T1 | 375 | 2 | fill: Patient = Ada Lovelace | task-t1-375-2.png'), 1);
  is('…and on disk', `${pictures(/^task-t1-375-[0-9]\.png$/)}/${pictures(/^task-t1-1440-[0-9]\.png$/)}`, '5/5');
  is('the pages are still pictured', finds('Shots', '/flow.html | '), 3);
  fileHas('the sheet shows the job first', SHEET, '<h2>T1 — Book a visit</h2>');
  fileHas('…with its count against the budget', SHEET, '4 actions (agreed 4)');
  fileHas('…a link to try it', SHEET, `<a href="http://127.0.0.1:${PORT}/flow.html">try it yourself</a>`);
  fileHas('…each step labelled', SHEET, '<figcaption>4 · click: &quot;Save&quot;</figcaption>');
  fileHas('…and who it is for', SHEET, 'For: a receptionist on a phone, 30 times a day');
  ok('the jobs come before the pages', read(SHEET).indexOf('<h2>T1 — Book a visit</h2>') < read(SHEET).indexOf('<h2>/flow.html</h2>'));
  const cap = fmv('capture');
  check();
  is('the same walk gives the same capture id', fmv('capture'), cap);
  const r = g(['look', '7']);
  is('look: exit 0', r.status, 0);
  const LOOK = path.join(PD, '07-UI-LOOK.md');
  fileHas('the look has a block per walk', LOOK, /^## T1 at 375px\n\njob: Book a visit — 4 action\(s\), agreed 4\nuser: a receptionist on a phone, 30 times a day\nseen: [0-9a-f]{16}\npictures, in order:\n {2}0\. start \/flow\.html — 07-SHOTS\/task-t1-375-0\.png$/m);
  is('…with one line per ease rule and walk', lf(read(LOOK)).split('\n').filter((l) => /^- E[1-5]: $/.test(l)).length, 10);
  is('…beside the layout lines of the pages', lf(read(LOOK)).split('\n').filter((l) => /^- R[0-9]+: $/.test(l)).length, 30);
  has('status: the ease lines are open', g(['status', '7']).out, 'open        ui-look');
});

test('C12 C13 C14: layout evidence is advisory and distinguishes inline or modal editors', { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: none', '', '## Tasks', '',
    '### T1: Distant editor', 'start: /ease.html', 'budget: 2', 'at: 1440',
    '- click: Ouvrir', '- see: Nom',
    '### T2: Inline editor', 'start: /ease.html?mode=inline', 'budget: 1', 'at: 1440',
    '- click: Ouvrir',
    '### T3: Dialog editor', 'start: /ease.html?mode=dialog', 'budget: 1', 'at: 1440',
    '- click: Ouvrir',
    '### T4: Long options', 'start: /ease.html?mode=grid', 'budget: 1', 'at: 1440',
    '- click: Ouvrir', '- see: Choix',
    '### T5: Overlay', 'start: /ease.html?mode=overlay', 'budget: 1', 'at: 1440',
    '- click: Ouvrir');
  is('diagnostics do not fail the check', check(), 0);
  is('C12 detects the distant short editor once', finds('Questions', 'Q[0-9]* | T1 | 1440 | C12 | step 1'), 1);
  is('C12 excludes inline and dialog editors', finds('Questions', 'Q[0-9]* | T[23] | 1440 | C12'), 0);
  is('C13 detects the long option grid once', finds('Questions', 'Q[0-9]* | T4 | 1440 | C13 | step 1'), 1);
  is('C13 counts the 30 choices without their hidden form proxies', finds('Questions', 'Q[0-9]* | T4 | 1440 | C13 | step 1: 30 options'), 1);
  is('C14 detects a newly covering overlay', finds('Questions', 'Q[0-9]* | T5 | 1440 | C14 | step 1'), 1);
  fileHasnt('diagnostics contain no form values', CHECK, 'private-sample');
});

test('a step that cannot be done, a job over its budget, and the questions', { skip: NO_BROWSER }, () => {
  const jobs = ['', '## Tasks', '',
    '### T1: Broken', 'start: /flow.html', 'budget: 3', 'at: 375', '- click: New visit', '- click: Submit now', '- see: never',
    '### T2: Too long', 'start: /flow.html', 'budget: 1', 'at: 1440', '- click: Remind me', '- click: Export', '- see: Exported',
    '### T3: Gone', 'start: /nope.html', 'budget: 1', 'at: 375', '- click: X',
    '### T4: Name missing', 'start: /flow.html', 'budget: 2', 'at: 375', '- click: New visit', '- click: Save', "- see: Enter the patient's name",
    '### T5: Never shows', 'start: /flow.html', 'budget: 1', 'at: 375', '- click: New visit', '- see: Text that never comes',
    '### T6: Print', 'start: /flow.html', 'budget: 1', 'at: 375', '- click: Print list', '- see: Printed'];
  layout('user: a receptionist', 'pages: /flow.html', 'main_button: none', ...jobs);
  const rc = check();
  is('exit 1', rc, 1);
  is('C9 nothing on the screen has that name', finds('Failures', 'C9 | T1 | 375 | step 2 click: Submit now | nothing on the screen is called "Submit now"'), 1);
  is('…the walk stops there', finds('Walks', 'T1 | 375 | Broken | 2 | 3 | stopped at step 2'), 1);
  is('…with a picture of where', finds('Walk shots', 'T1 | 375 | 2 | stopped: click: Submit now | task-t1-375-2.png'), 1);
  is('at: 375 walks one width only', finds('Walks', 'T1 | '), 1);
  is('C10 more actions than the budget', finds('Failures', 'C10 | T2 | 1440 | budget | the job takes 2 actions; the agreed budget is 1'), 1);
  is('a click that changes nothing is a question', finds('Questions', 'Q[0-9]* | T2 | 1440 | C9 | step 1 (click: Remind me): nothing changed on the page after it'), 1);
  is('…a click that changes something is not', finds('Questions', 'Q[0-9]* | T2 | 1440 | C9 | step 2 (click: Export): nothing changed'), 0);
  is('two things with one name is a question', finds('Questions', 'Q[0-9]* | T2 | 1440 | C9 | step 2 (click: Export): 2 things on this screen are called "Export"; the first one was used'), 1);
  is('a slow answer is a question', finds('Questions', 'Q[0-9]* | T6 | 375 | C9 | step 1 (click: Print list): the page took [12].[0-9] s to answer'), 1);
  is('…the walk waited for it', finds('Walks', 'T6 | 375 | Print | 1 | 1 | done'), 1);
  is('…a quick answer is not', finds('Questions', 'Q[0-9]* | T[1-5] | [0-9]* | C9 | step [0-9] (.*): the page took'), 0);
  is('C9 the start page did not open', finds('Failures', 'C9 | T3 | 375 | start | /nope.html did not open: HTTP 404'), 1);
  is('the error path of a job is a job too', `${finds('Failures', 'C[0-9]* | T4 | ')}/${finds('Walks', 'T4 | 375 | Name missing | 2 | 2 | done')}`, '0/1');
  is('C9 the expected text never showed', finds('Failures', 'C9 | T5 | 375 | step 2 see: Text that never comes | the text "Text that never comes" did not show'), 1);
  has('the output lists the findings', OUT, 'C9 | T1 | 375 | step 2 click: Submit now');
  fileHas('the sheet marks a stopped walk', SHEET, '<span class="stop">stopped</span>');
  has('look after a failed walk is refused', g(['look', '7']).out, 'the check failed');
  layout('user: a receptionist', 'pages: /flow.html', 'main_button: none', 'waive: C9 | * | * | * | we know', ...jobs);
  is('a broken step cannot be waived → exit 2', check(), 2);
  has('…says so', OUT, 'C9 is not a check that can be waived');
});

test('## Sign in: pages and jobs behind a login, and the secret stays out of the report', { skip: NO_BROWSER }, () => {
  const page = ['user: a nurse', 'pages: /private.html', 'main_button: Add note', 'expect: /private.html = Signed in.'];
  const job = ['', '## Tasks', '', '### T1: Add a note', 'start: /private.html', 'budget: 1', 'at: 375', '- click: Add note', '- see: Note added'];
  const signin = ['', '## Sign in', '', 'start: /login.html', '- fill: Email = nurse@example.test', '- fill: Password = {env:UI_PASSWORD}', '- click: Sign in', '- see: Today'];
  layout(...page, ...job);
  is('without sign-in the page is another page → exit 1', check(), 1);
  is('…C8 on the page', finds('Failures', 'C8 | /private.html | 375 | load | landed on /login.html'), 1);
  is('…C9 on the job', finds('Failures', 'C9 | T1 | 375 | start | /private.html did not open: landed on /login.html'), 1);
  layout(...page, ...signin, ...job);
  is('{env:NAME} not set → exit 2', checkWith({ UI_PASSWORD: undefined }), 2);
  has('…names the variable', OUT, 'Sign in needs the environment variable UI_PASSWORD');
  is('…recorded as an error, never a pass', fmv('status'), 'error');
  is('a wrong password → exit 2', checkWith({ UI_PASSWORD: 'wrong-pass-123' }), 2);
  has('…names the step that stopped', OUT, 'Sign in stopped at step 4 (see: Today): the text "Today" did not show — nothing was checked');
  ok('…the typed value is not in the output or the record', !OUT.includes('wrong-pass-123') && !read(CHECK).includes('wrong-pass-123'));
  is('signed in → exit 0', checkWith({ UI_PASSWORD: 's3cret-pass' }), 0);
  is('status: passed, the page and the job were reached', `${fmv('status')}/${fmv('failures')}/${finds('Walks', 'T1 | 375 | Add a note | 1 | 1 | done')}`, 'passed/0/1');
  ok('the secret is in no file of the run', !read(CHECK).includes('s3cret-pass') && !read(SHEET).includes('s3cret-pass') && !OUT.includes('s3cret-pass'));
});

test('no job in the LAYOUT is "not checked", never a silent pass', { skip: NO_BROWSER }, () => {
  const L = path.join(PD, '07-LAYOUT.md');
  w(L, `user: a reader\nurl: http://127.0.0.1:${PORT}\npages: /good.html\nmain_button: Get started\n`);
  is('warn: exit 0', check(), 0);
  is('…listed under Not checked', finds('Not checked', 'C9 | [*] | [*] | no job was walked: 07-LAYOUT.md has no ## Tasks'), 1);
  conf('ui_gates = strict\n');
  is('strict: exit 1', check(), 1);
  add(L, 'tasks: none a page to read\n');
  is('tasks: none <reason> settles it', `${check()}/${fmv('unchecked')}`, '0/0');
  fileHas('…and the report says why', CHECK, /^## Walks\n\nNone: a page to read$/m);
  conf();
});

test('gsdt-ui walk: the jobs of a file, with no phase and nothing written to the repo', { skip: NO_BROWSER }, () => {
  const audit = path.join(W, 'visits.md');
  const outDir = path.join(W, 'walk-out');
  w(audit, `user: a receptionist\nurl: http://127.0.0.1:${PORT}\n\n## Tasks\n\n### T1: Book a visit\nstart: /flow.html\nbudget: 2\n- click: New visit\n- fill: Patient = Ada\n- click: Save\n- see: Visit booked\n`);
  const before = gitOut(ENV, R, ['status', '--porcelain']);
  const r = g(['walk', audit, '--out', outDir], { GSD_PLAYWRIGHT_ROOT: PWROOT });
  is('over the budget → exit 1', r.status, 1);
  has('…the gap is the finding', r.out, 'C10 | T1 | 375 | budget | the job takes 3 actions; the agreed budget is 2');
  has('…it says where the sheet is', r.out, `sheet:  ${outDir}/index.html`);
  const REPORT = path.join(outDir, 'UX-WALK.md');
  fileHas('the report is a walk, not a phase check', REPORT, '# UX walk: visits');
  is('pictures, the sheet and the report are in --out', `${files(outDir).filter((f) => /^task-t1-(375|1440)-[0-9]\.png$/.test(f)).length}/${existsSync(path.join(outDir, 'index.html')) ? 'sheet' : ''}`, '8/sheet');
  is('the repo is untouched', gitOut(ENV, R, ['status', '--porcelain']), before);
  w(audit, read(audit).replace('budget: 2', 'budget: 3'));
  is('within the budget → exit 0', g(['walk', audit, '--out', outDir], { GSD_PLAYWRIGHT_ROOT: PWROOT }).status, 0);
});

// ── gsdt-accept: the owner test with a STUB reviewer and the REAL walk (docs/plan-acceptance.md §3, §8) ──
// The reviewer stands in for codex: it answers the scenarios from a file, and judges what the room's
// WALK.md shows — a pass with the last picture of a walk that ended, a fail with the picture of where
// a walk stopped, unclear for a "cannot test" line. Each call is logged with the room's files and text.
const ACC = path.join(W, 'acc');
const ACC_STUBS = path.join(ACC, 'stubs');
w(path.join(ACC_STUBS, 'codex.js'), `${STUB_SANDBOX_JS}
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const input = fs.readFileSync(0, 'utf8');
const D = process.env.ACC_DIR;
const list = (d, pre) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const files = list(process.cwd(), '');
const text = files.filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(process.cwd(), f), 'utf8')).join('\\n');
const stage = input.includes('Write the test scenarios') ? 'tests' : 'judge';
let answer;
if (stage === 'tests') answer = fs.readFileSync(path.join(D, 'scenarios.md'), 'utf8');
else if (process.env.ACC_MODE === 'limit') answer = "You've hit your usage limit. Try again at 3:00 PM.";
else {
  const res = [];
  for (const sec of fs.readFileSync('WALK.md', 'utf8').split(/^## /m).slice(1)) {
    const id = sec.split('\\n')[0].trim();
    const pics = [...sec.matchAll(/^- walk\\/(\\S+\\.png)/gm)].map((m) => m[1]);
    const last = pics[pics.length - 1] || '-';
    const stopped = /^Stopped: (.*)$/m.exec(sec);
    res.push(stopped ? '- ' + id + ' | fail | the walk stopped: ' + stopped[1].replace(/\\|/g, '/') + ' | ' + last : '- ' + id + ' | pass | walked to the end; the last picture shows it | ' + last);
  }
  for (const m of fs.readFileSync('SCENARIOS.md', 'utf8').matchAll(/^- (A[0-9]+): /gm)) res.push('- ' + m[1] + ' | unclear | no screen shows it | -');
  answer = '## Results\\n\\n' + res.join('\\n') + '\\n\\n## Retry\\n\\nNone.\\n';
}
fs.appendFileSync(path.join(D, 'log.jsonl'), JSON.stringify({ stage, cwd: process.cwd(), files, text, input, answer, secret: process.env.UAT_PASSWORD || '' }) + '\\n');
fs.writeFileSync(a[a.indexOf('-o') + 1], answer);
`);
stubSh(ACC_STUBS, 'codex', `#!/bin/sh\nexec "${process.execPath.replace(/\\/g, '/')}" "${path.join(ACC_STUBS, 'codex.js').replace(/\\/g, '/')}" "$@"\n`);
const ACC_PATH = pathWith(ACC_STUBS, ...(process.env.PATH ?? '').split(path.delimiter).filter((d) => d !== ''));
const SECRET = 's3cret-pass';
// the reviewer's scenarios: one walks to the end, one names a button that is not there, one only
// looks, one is behind the sign-in; and a line no screen shows. req: on each, no budget:.
const SCENARIOS = [
  '## Scenarios', '',
  '### A1: A visit is booked for a known patient', 'req: R1 "The receptionist books a follow-up visit"', 'start: /flow.html',
  '- click: New visit', '- fill: Patient = UAT Ada Lovelace', '- select: Kind = Follow-up', '- click: Save', '- see: Visit booked: Follow-up', '',
  '### A2: A visit can be cancelled', 'req: R2 "A booked visit can be cancelled"', 'start: /flow.html',
  '- click: New visit', '- click: Cancel visit', '- see: Visit cancelled', '',
  '### A3: The list of visits shows', 'req: R1 "The receptionist sees the visits"', 'start: /flow.html', '- see: Visits', '',
  '### A4: A note is added', 'req: R3 "A signed-in nurse adds a note"', 'start: /private.html', '- click: Add note', '- see: Note added', '',
  '## Cannot test on a screen', '', '- R4 "The patient gets a text message" — nothing on a screen shows it', '',
].join('\n');
type AccCall = { stage: string; cwd: string; files: string[]; text: string; input: string; answer: string; secret: string };
const accCalls = (dir: string): AccCall[] => (existsSync(path.join(dir, 'log.jsonl')) ? lf(read(path.join(dir, 'log.jsonl'))).split('\n').filter(Boolean).map((l) => JSON.parse(l) as AccCall) : []);
const SIGNIN = ['', '## Sign in', '', 'start: /login.html', '- fill: Email = nurse@example.test', '- fill: Password = {env:UAT_PASSWORD}', '- click: Sign in', '- see: Today'];
const JOB = ['', '## Tasks', '', '### T1: Book a visit', 'start: /flow.html', 'budget: 4', 'at: 375', '- click: New visit', '- fill: Patient = Ada', '- click: Save', '- see: Visit booked'];
/** every text file under a folder (pictures left out) */
const textsOf = (d: string): { f: string; text: string }[] => files(d).filter((f) => !f.endsWith('.png')).map((f) => ({ f, text: read(path.join(d, f)) }));

const AR = path.join(ACC, 'app');
const APD = path.join(AR, '.planning/phases/07-visits');
const AIN = path.join(ACC, 'in');
const acc = (args: string[], env: Env = {}, cwd = AR) =>
  gsdt(ENV, 'gsdt-accept', args, { cwd, env: { PATH: ACC_PATH, GSD_PLAYWRIGHT_ROOT: PWROOT, ACC_DIR: AIN, UAT_PASSWORD: SECRET, ...env } });

test('gsdt-accept run: the real walk of the scenarios, a stub reviewer judges the pictures', { skip: NO_BROWSER }, () => {
  initRepo(ENV, AR);
  w(path.join(AR, '.gsd.conf'), 'base = develop\ninstall = none\n');
  w(path.join(AR, 'README.md'), 'app\n');
  git(AR, 'add', '-A'); git(AR, 'commit', '-qm', 'init');
  git(AR, 'checkout', '-q', '-b', 'phase-7-visits');
  w(path.join(APD, '07-SPEC.md'), '# Phase 7 requirements\n\n1. The receptionist books a follow-up visit.\n2. A booked visit can be cancelled.\n3. A signed-in nurse adds a note.\n4. The patient gets a text message.\n');
  w(path.join(APD, '07-LAYOUT.md'), [`sketch: skip a test`, `url: http://127.0.0.1:${PORT}`, 'user: a receptionist', 'pages: /flow.html', 'main_button: New visit', ...SIGNIN, ...JOB, ''].join('\n'));
  w(path.join(AIN, 'scenarios.md'), SCENARIOS);
  const ck = gsdt(ENV, 'gsdt-ui', ['check', '7'], { cwd: AR, env: { GSD_PLAYWRIGHT_ROOT: PWROOT, UAT_PASSWORD: SECRET } });
  is('the UI check passes first', ck.status, 0);
  const capture = fmvOf(path.join(APD, '07-UI-CHECK.md'), 'capture');
  git(AR, 'add', '-A'); git(AR, 'commit', '-qm', 'spec, layout, check');

  // run 1: the judging hits a usage limit — the walk is done and kept
  const r1 = acc(['run', '7'], { ACC_MODE: 'limit' });
  is('the judging hit the usage limit: exit 3', r1.status, 3);
  has('…reason=usage-limit', r1.stderr, 'reason=usage-limit');
  const SH = path.join(APD, '07-SHOTS', 'accept');
  const WALK = path.join(SH, 'WALK.md');
  ok('the walk was recorded', existsSync(WALK), r1.out);
  const walk1 = read(WALK);
  is('WALK.md: the capture of the check', fmvOf(WALK, 'capture'), capture);
  is('WALK.md: one width, the first job\'s', fmvOf(WALK, 'width'), '375');
  has('A1 walked to the end: the start and five steps', walk1, /^- A1 \| [0-9a-f]{12} \| done \| 6 picture\(s\)$/m);
  for (const n of [0, 1, 2, 3, 4, 5]) ok(`a1-${n}.png: a picture of the start and after each step`, existsSync(path.join(SH, `a1-${n}.png`)));
  has('…the see: step too, so the judge sees it was found', walk1, /^- A1 \| 5 \| see: Visit booked: Follow-up \| a1-5\.png \| [0-9a-f]{64}$/m);
  has('A2 stopped where the button is not there', walk1, /^- A2 \| [0-9a-f]{12} \| stopped \| step 2 click: Cancel visit: nothing on the screen is called "Cancel visit"$/m);
  ok('…with a picture of where it stopped', existsSync(path.join(SH, 'a2-2.png')) && !existsSync(path.join(SH, 'a2-3.png')));
  has('…listed', walk1, /^- A2 \| 2 \| stopped: click: Cancel visit \| a2-2\.png \| [0-9a-f]{64}$/m);
  has('A3, a see-only scenario, walked to the end', walk1, /^- A3 \| [0-9a-f]{12} \| done \| 2 picture\(s\)$/m);
  ok('…the start and its see: (a see that changes nothing still has its picture here)', existsSync(path.join(SH, 'a3-0.png')) && existsSync(path.join(SH, 'a3-1.png')));
  has('A4 behind the sign-in walked to the end: ## Sign in ran first', walk1, /^- A4 \| [0-9a-f]{12} \| done \|/m);
  hasnt('no picture of the cannot-test line', walk1, /^- A5 /m);
  ok('the pictures are git-ignored', gitOut(ENV, AR, ['status', '--porcelain', '--untracked-files=all']).split('\n').every((l) => !l.includes('07-SHOTS')));
  const mtimes = (): string => files(SH).filter((f) => f.endsWith('.png')).map((f) => `${f}:${statSync(path.join(SH, f)).mtimeMs}`).join(' ');
  const before = mtimes();

  // run 2: the same capture — the unchanged scenarios are not walked again; only the judging
  const r2 = acc(['run', '7']);
  is('a fail → exit 1', r2.status, 1);
  is('WALK.md is unchanged: nothing walked again', read(WALK), walk1);
  is('…nor any picture taken again', mtimes(), before);
  is('the reviewer: scenarios, the judging cut short, the judging', accCalls(AIN).map((c) => c.stage).join(','), 'tests,judge,judge');
  const [t, , j] = accCalls(AIN) as [AccCall, AccCall, AccCall];
  has('run 1 saw the pictures of the passed check', t.files.join(' '), /pictures\/flow-html-375-[0-9a-f]{6}\.png/);
  has('…and of its walked job', t.files.join(' '), 'pictures/task-t1-375-1.png');
  has('the judging got the walk\'s pictures', j.files.join(' '), 'walk/a1-5.png');
  has('…each with the step it follows', j.text, '- walk/a1-5.png — after step 5: see: Visit booked: Follow-up');
  has('…the stopped scenario with its picture', j.files.join(' '), 'walk/a2-2.png');
  has('…and where it stopped', j.text, 'Stopped: step 2 click: Cancel visit');
  for (const c of accCalls(AIN)) {
    ok(`${c.stage}: the room is outside the repo, and removed after`, path.basename(c.cwd).startsWith('gsdt-room-') && !c.cwd.startsWith(AR) && !existsSync(c.cwd), c.cwd);
    hasnt(`${c.stage}: no sign-in in the room`, c.text, /## Sign in|nurse@example\.test|UAT_PASSWORD/);
    hasnt(`${c.stage}: no secret in the room or the brief`, c.text + c.input, SECRET);
    is(`${c.stage}: the secret is not in the reviewer's env`, c.secret, '');
  }
  const ACCF = path.join(APD, '07-ACCEPTANCE.md');
  const TESTS = path.join(APD, '07-ACCEPTANCE-TESTS.md');
  const a = read(ACCF);
  has('ACCEPTANCE: failed', a, /^status: failed$/m);
  has('…the capture of the check', a, new RegExp(`^capture: ${capture}$`, 'm'));
  has('…A1 pass, with a picture the walk took', a, /^- A1 \| pass \| A visit is booked for a known patient \| .* \(a1-5\.png\)$/m);
  has('…A2 fail, with the picture of where it stopped', a, /^- A2 \| fail \| A visit can be cancelled \| the walk stopped: step 2 click: Cancel visit: .* \(a2-2\.png\)$/m);
  has('…A3 pass, the see-only scenario', a, /^- A3 \| pass \| .* \(a3-1\.png\)$/m);
  has('…A4 pass, behind the sign-in', a, /^- A4 \| pass \| /m);
  has('…A5 unclear, the line no screen shows', a, /^- A5 \| unclear \| /m);
  has('the output names the fail', r2.stdout, 'A2 A visit can be cancelled');
  const tt = read(TESTS);
  is('TESTS: a req: line per scenario', lf(tt).split('\n').filter((l) => l.startsWith('req: ')).length, 4);
  hasnt('TESTS: no budget:', tt, 'budget:');
  has('TESTS: the see-only scenario as written', tt, '### A3: The list of visits shows\nreq: R1 "The receptionist sees the visits"\nstart: /flow.html\n- see: Visits');

  // run 3: done for this capture — refused (a fail with no owner line), nothing walked, no reviewer run
  const r3 = acc(['run', '7']);
  is('again: exit 1 (the fail waits for a fix or the owner)', r3.status, 1);
  is('…no walk', `${read(WALK) === walk1}/${mtimes() === before}`, 'true/true');
  is('…no reviewer run', accCalls(AIN).length, 3);

  // run 4: the code changed and the check ran again, the screens did not change — a real browser
  // takes the same pictures byte for byte, so the verdicts stand and the reviewer is not asked
  w(path.join(AR, 'README.md'), 'app, with a change no screen shows\n');
  git(AR, 'add', '-A'); git(AR, 'commit', '-qm', 'a change no screen shows');
  const ck2 = gsdt(ENV, 'gsdt-ui', ['check', '7'], { cwd: AR, env: { GSD_PLAYWRIGHT_ROOT: PWROOT, UAT_PASSWORD: SECRET } });
  is('the UI check passes again', ck2.status, 0);
  const code1 = fmvOf(ACCF, 'code');
  const code2 = fmvOf(path.join(APD, '07-UI-CHECK.md'), 'code');
  ok('…for other code than the one judged', code1 !== '' && code2 !== code1, `${code1} / ${code2}`);
  const r4 = acc(['run', '7']);
  is('the kept fail still waits: exit 1', r4.status, 1);
  has('…the verdicts stand', r4.stdout, 'the verdicts stand');
  is('…no reviewer run: real pictures of unchanged screens are the same bytes', accCalls(AIN).length, 3);
  is('…walked again, for the new code', fmvOf(WALK, 'code'), code2);
  const a4 = read(ACCF);
  is('ACCEPTANCE: the new code', fmvOf(ACCF, 'code'), code2);
  has('…the kept lines as they were', a4, /^- A2 \| fail \| A visit can be cancelled \| the walk stopped: step 2 click: Cancel visit: .* \(a2-2\.png\)$/m);

  // the {env:NAME} value is in no file of the run and in no output
  for (const x of [...textsOf(APD), ...textsOf(SH).map((y) => ({ ...y, f: `accept/${y.f}` }))]) hasnt(`no secret in ${x.f}`, x.text, SECRET);
  hasnt('no secret in the output', r1.out + r2.out + r3.out + r4.out, SECRET);
});

test('gsdt-accept audit: real pictures, a real walk, the files in --out, nothing in the repo', { skip: NO_BROWSER }, () => {
  const AD = path.join(ACC, 'audit');
  const pages = path.join(AD, 'visits.md');
  const reqs = path.join(AD, 'reqs.md');
  const out = path.join(AD, 'out');
  const ain = path.join(AD, 'in');
  w(pages, [`url: http://127.0.0.1:${PORT}`, 'user: a receptionist', 'pages: /flow.html', 'main_button: New visit', ...SIGNIN, ...JOB, ''].join('\n'));
  w(reqs, '# What the clinic needs\n\n1. The receptionist books a follow-up visit.\n2. A booked visit can be cancelled.\n3. A signed-in nurse adds a note.\n4. The patient gets a text message.\n');
  w(path.join(ain, 'scenarios.md'), SCENARIOS);
  const st0 = gitOut(ENV, AR, ['status', '--porcelain', '--untracked-files=all']);
  const r = acc(['audit', pages, '--reqs', reqs, '--out', out], { ACC_DIR: ain });
  is('it ran: exit 0, also with a fail', r.status, 0);
  is('nothing written into the repo', gitOut(ENV, AR, ['status', '--porcelain', '--untracked-files=all']), st0);
  // the fresh pictures: the page and the walked job, by the real runner
  const PIC = path.join(out, 'pictures');
  is('the page pictured at three widths', files(PIC).filter((f) => /^flow-html-[0-9]+-[0-9a-f]{6}\.png$/.test(f)).length, 3);
  ok('…the job walked', files(PIC).some((f) => /^task-t1-375-[0-9]\.png$/.test(f)));
  ok('…the report and the sheet', existsSync(path.join(PIC, 'SHOTS.md')) && existsSync(path.join(PIC, 'index.html')));
  const cs = accCalls(ain);
  is('two reviewer runs', cs.map((c) => c.stage).join(','), 'tests,judge');
  has('run 1: the fresh pictures in the room', (cs[0] as AccCall).files.join(' '), /pictures\/flow-html-375-[0-9a-f]{6}\.png/);
  has('run 1: the requirements of --reqs', (cs[0] as AccCall).text, 'A booked visit can be cancelled.');
  // the walk
  const WK = path.join(out, 'walk', 'WALK.md');
  is('WALK.md: capture audit', fmvOf(WK, 'capture'), 'audit');
  has('A1 done', read(WK), /^- A1 \| [0-9a-f]{12} \| done \|/m);
  has('A2 stopped', read(WK), /^- A2 \| [0-9a-f]{12} \| stopped \| step 2 click: Cancel visit/m);
  has('A4 done: the sign-in ran first', read(WK), /^- A4 \| [0-9a-f]{12} \| done \|/m);
  ok('the walk\'s pictures', existsSync(path.join(out, 'walk', 'a1-1.png')) && existsSync(path.join(out, 'walk', 'a2-2.png')) && existsSync(path.join(out, 'walk', 'a3-1.png')));
  // the files
  const a = read(path.join(out, 'ACCEPTANCE.md'));
  has('ACCEPTANCE.md: capture audit', a, /^capture: audit$/m);
  has('…failed', a, /^status: failed$/m);
  has('…A2 fail with its picture', a, /^- A2 \| fail \| .* \(a2-2\.png\)$/m);
  hasnt('…no owner section', a, '## Owner');
  has('ACCEPTANCE-TESTS.md', read(path.join(out, 'ACCEPTANCE-TESTS.md')), '### A1: A visit is booked for a known patient');
  const fx = read(path.join(out, 'FIXES.md'));
  has('FIXES.md: one item for the fail', fx, /^- A2 A visit can be cancelled — requirement R2: "A booked visit can be cancelled" — seen: the walk stopped: .* — picture: walk\/a2-2\.png$/m);
  is('…and only that one', lf(fx).split('\n').filter((l) => /^- A[0-9]+ /.test(l)).length, 1);
  has('the output names the fixes', r.stdout, 'gsdt-batch --file');
  // the {env:NAME} value: in no file of the audit, no output, never with the reviewer
  for (const x of textsOf(out)) hasnt(`no secret in ${x.f}`, x.text, SECRET);
  hasnt('no secret in the output', r.out, SECRET);
  for (const c of cs) {
    hasnt(`${c.stage}: no secret in the room or the brief`, c.text + c.input, SECRET);
    is(`${c.stage}: …nor in the reviewer's env`, c.secret, '');
  }
});

test.after(() => { for (const s of servers) s.stop(); });

test('C18 checks keyboard focus on short screens and leaves unobscured focus alone', { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: none', '## Tasks',
    '### T1: Short phone', 'start: /responsive.html?cover', 'at: 375', 'height: 667', 'budget: 1', '- press: Tab',
    '### T2: Regular phone', 'start: /responsive.html?cover', 'at: 375', 'budget: 1', '- press: Tab',
    '### T3: Small unobstructed', 'start: /responsive.html', 'at: 375', 'height: 667', 'budget: 1', '- press: Tab');
  is('advisories leave the check green', check(), 0);
  is('only the short covered view needs inspection', finds('Questions', 'Q[0-9]* | T1 | 375 | C18 | step 1'), 1);
  is('regular and unobstructed views are quiet', finds('Questions', 'Q[0-9]* | T[23] | 375 | C18'), 0);
  fileHas('short height is visible in the report', CHECK, '375×667');
});

test('C19 asks about an RTL language rendered left to right at tablet width', { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: none', '## Tasks',
    '### T1: Wrong direction', 'start: /responsive.html?wrong', 'at: 768', 'budget: 1', '- press: Tab',
    '### T2: Correct direction', 'start: /responsive.html', 'at: 768', 'budget: 1', '- press: Tab');
  is('direction is advisory', check(), 0);
  is('one question per affected walk', finds('Questions', 'Q[0-9]* | T1 | 768 | C19'), 1);
  is('correct direction is quiet', finds('Questions', 'Q[0-9]* | T2 | 768 | C19'), 0);
});

test('C15–C17 bind state questions to the correct walk and step', { skip: NO_BROWSER }, () => {
  layout('pages: /good.html', 'main_button: none', '## Tasks',
    '### T1: Resume work', 'start: /state.html?lost', 'at: 768', 'budget: 5',
    '- fill: Rechercher = product', '- click: Ouvrir', '- fill: Note = sample', '- click: Retour', '- click: Ouvrir');
  is('advisory only', check(), 0);
  for (const [code, step] of [['C15', 5], ['C16', 4], ['C17', 0]]) {
    is('one question from ' + code, finds('Questions', 'Q[0-9]* | T1 | 768 | ' + code + ' | step ' + step), 1);
  }
});
