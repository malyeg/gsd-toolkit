// Only tests or plain docs changed: what was judged on the same pictures holds (docs/plan-late-screens.md, piece 4; src/carry.ts).
// Run: node --test tests/node/carry.test.ts
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { acceptStep } from '../../src/accept.ts';
import { carried, carriedFiles, productState } from '../../src/carry.ts';
import { inspectReview } from '../../src/design-review.ts';
import { resetData } from '../../src/commands/ui.ts';
import { uiChanged } from '../../src/ui-changes.ts';
import { uiCheckState, uiFm } from '../../src/ui.ts';
import { git, gsdt, tmp, touch, WIN, write } from './g1-helpers.ts';
import { uiFixAccept, uiFixApproval, uiFixLook } from './ui-fixture.ts';

const served = tmp('served');
write(path.join(served, 'index.html'), '<h1>Shop</h1>');
const server = spawn(process.execPath, [path.join(import.meta.dirname, 'g4-static-server.ts'), served, '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const URL = `http://127.0.0.1:${await new Promise<string>((done) => server.stdout.once('data', (d) => done(/\d+/.exec(String(d))![0])))}`;
after(() => void server.kill());

const START: Record<string, string> = {
  'package.json': '{"scripts":{"test":"node --test"}}\n', 'src/app.js': 'start()\n', 'README.md': '# Shop\n', 'CHANGELOG.md': 'x\n', LICENSE: 'MIT\n', 'docs/how.md': 'how\n',
  'tests/buy.test.js': "import { enter } from './people.test.js';\n", 'tests/people.test.js': "import './deeper/door.test.js';\nexport const enter = 1;\n", 'tests/deeper/door.test.js': '1\n',
};
function project(more: Record<string, string> = {}, layout = ''): { repo: string; pd: string; put: (f: string, t: string) => void; now: () => string; apart: (...f: string[]) => string[] } {
  const repo = tmp('carry'), pd = path.join(repo, '.planning/phases/05-shop');
  git(repo, 'init', '-q', '-b', 'develop');
  for (const [f, t] of Object.entries({ ...START, ...more })) write(path.join(repo, f), t);
  write(`${pd}/05-LAYOUT.md`, `user: staff\nsketch: skip x\npages: /\ntasks: none owner agreed\n${layout}`);
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'a');
  return { repo, pd, put: (f, t) => void write(path.join(repo, f), t), now: () => productState(repo, pd, '05'), apart: (...f) => [...carriedFiles(repo, pd, '05', f)].sort() };
}

test('a test and a plain text change no product', () => {
  const p = project(), was = p.now(), files = ['README.md', 'LICENSE', 'CHANGELOG.md', 'tests/buy.test.js', 'tests/people.test.js', 'tests/deeper/door.test.js'];
  assert.match(was, /^[0-9a-f]{64}$/);
  for (const f of files) { p.put(f, 'other\n'); assert.equal(p.now(), was, f); }
  p.put('tests/new.test.js', '1\n'); rmSync(path.join(p.repo, 'README.md'));
  assert.equal(p.now(), was, 'one that is new, one that is gone');
  p.put('src/app.js', 'other()\n');
  assert.notEqual(p.now(), was);
});

test('what always counts as product', () => {
  const odd = ['docs/how.md', 'docs/README.md', 'tests/helper.js', 'app/tests/page.js', 'app/README.md', 'tests/fixtures/shop.js', 'tests/seedData.js', 'tests/mock-server.js', 'tests/global-setup.js', 'tests/shop.json', 'tests/look.css',
    'tests/Page.tsx', 'about.md', 'src/content/post.md', 'src/docs/post.md', 'contest/a.js', 'latest.js', 'docs/page.html'];
  const p = project(Object.fromEntries(odd.map((f) => [f, '1\n'])));
  assert.deepEqual(p.apart(...odd), []);
  for (const f of odd) { const was = p.now(); p.put(f, '2\n'); assert.notEqual(p.now(), was, f); }
});

test('a text counts only beside the manifest at the top', () => {
  const p = project({ 'apps/web/package.json': '{}\n', 'apps/web/src/door.test.js': '1\n', 'apps/web/README.md': 'x\n', 'apps/web/docs/a.md': 'x\n' });
  assert.deepEqual(p.apart('apps/web/src/door.test.js', 'apps/web/README.md', 'apps/web/docs/a.md', 'README.md'), ['README.md', 'apps/web/src/door.test.js']);
  rmSync(path.join(p.repo, 'package.json'));
  assert.deepEqual(p.apart('README.md', 'tests/buy.test.js'), ['tests/buy.test.js'], 'no manifest at the top');
});

test('a text that the app may show is product: each way to load texts without naming one', () => {
  const held = (more: Record<string, string>): string[] => project(more).apart('README.md', 'CHANGELOG.md');
  assert.deepEqual(held({ 'src/app.js': '// see the command of the admin\n' }), ['CHANGELOG.md', 'README.md']);
  assert.deepEqual(project({ 'package.json': '{"license": "MIT"}\n' }).apart('LICENSE'), ['LICENSE'], 'a key is no name of a file');
  const forms: Record<string, Record<string, string>> = {
    'glob {md,mdx}': { 'src/app.js': "import.meta.glob('../*.{md,mdx}', { eager: true })\n" },
    'glob {txt,md}': { 'src/app.js': "import.meta.glob('/**/*.{txt, md}')\n" },
    'regex (md|mdx)': { 'src/app.js': "require.context('../', true, /\\.(md|mdx)$/)\n" },
    'regex mdx?': { 'src/app.js': "require.context('../', true, /\\.mdx?$/)\n" },
    pageExtensions: { 'next.config.js': "module.exports = { pageExtensions: ['js', 'md'] }\n" },
    'glob of everything': { 'src/app.js': "import.meta.glob('../**/*', { query: '?raw' })\n" },
    'glob of all folders': { 'src/app.js': "glob('../**')\n" },
    'a name put together': { 'src/app.js': 'await import(`../${name}.md?raw`)\n' },
    'by slug': { 'src/app.js': "readFileSync(path.join(root, slug + '.md'))\n" },
    'its name alone': { 'src/app.js': "readFileSync(find('README')); readFileSync('../changelog')\n" },
    'glob of a name': { 'src/app.js': "import.meta.glob('../README.*'); import.meta.glob('../CHANGELOG.{md,txt}')\n" },
    'a script that copies them': { 'package.json': '{"scripts":{"build":"cp README* CHANGELOG* public/ && vite build"}}\n' },
    'a path without quotes': { 'content.yml': 'about: ../CHANGELOG\nhow: ../README\n' },
    jekyll: { '_config.yml': 'title: x\n' },
    mkdocs: { 'mkdocs.yml': 'site_name: Help\n' },
    mdbook: { 'book.toml': '[book]\n' },
    docusaurus: { 'docusaurus.config.js': 'module.exports = {}\n' },
    vitepress: { 'package.json': '{"scripts":{"dev":"vitepress dev ."}}\n' },
    'vitepress by its folder': { '.vitepress/config.mts': 'export default {}\n' },
    docsify: { 'index.html': "<script>window.$docsify = { name: 'Shop' }</script>\n" },
  };
  for (const [name, more] of Object.entries(forms)) assert.deepEqual(held(more), [], name);
});

test('a big project: the words of its files are read once, and what takes too long is product', () => {
  const p = project();
  for (let i = 0; i < 3000; i++) {
    write(path.join(p.repo, `src/m${i % 100}/f${i}.ts`), `import { a${i} } from './x${i}';\nexport const value${i} = compute(a${i}, 'some text here');\n`.repeat(60));
    if (i % 5 === 0) write(path.join(p.repo, `src/m${i % 100}/f${i}.test.ts`), `import './f${i}';\n`.repeat(40));
  }
  write(path.join(p.repo, 'src/data.js'), `${'a'.repeat(400_000)} test ${'testa'.repeat(80_000)}\n`); // one endless word
  const t = Date.now();
  assert.deepEqual(p.apart('README.md', 'src/m0/f0.test.ts'), ['README.md', 'src/m0/f0.test.ts']);
  const full = Date.now() - t;
  assert.ok(full < 5000, `${full} ms`); // about half a second here
  assert.deepEqual([...carriedFiles(p.repo, p.pd, '05', ['README.md'], 0)], [], 'no time left');
  assert.equal(productState(p.repo, p.pd, '05', 0), '');
});

test('a file that the product names is product, also through another one', () => {
  const all = ['tests/people.test.js', 'tests/deeper/door.test.js', 'tests/buy.test.js', 'README.md', 'CHANGELOG.md'];
  const gone = (more: Record<string, string>, layout = ''): string[] => { const p = project(more, layout), left = p.apart(...all); return all.filter((f) => !left.includes(f)); };
  assert.deepEqual(gone({}), []);
  assert.deepEqual(gone({ 'package.json': '{"scripts":{"seed":"node tests/people.test.js"}}\n' }), ['tests/people.test.js', 'tests/deeper/door.test.js'], 'a script, and what that one loads');
  assert.deepEqual(gone({ 'src/app.js': "import { enter } from '../tests/people.test';\n" }), ['tests/people.test.js', 'tests/deeper/door.test.js']);
  assert.deepEqual(gone({ 'src/app.py': 'import tests.people.test\n' }), ['tests/people.test.js', 'tests/deeper/door.test.js']);
  assert.deepEqual(gone({ 'src/app.js': 'start([\n  "../tests/people.test",\n])\n' }), ['tests/people.test.js', 'tests/deeper/door.test.js'], 'a path alone on its line');
  assert.deepEqual(gone({ 'src/app.js': '// the people who buy\n' }), [], 'a word in a sentence is no name of a file');
  assert.deepEqual(gone({ 'src/app.js': "import x from '../tests/buy.test.js';\n" }), ['tests/people.test.js', 'tests/deeper/door.test.js', 'tests/buy.test.js']);
  assert.deepEqual(gone({ 'src/app.js': "import text from '../README.md?raw';\n" }), ['README.md'], 'a page of a text');
  assert.deepEqual(gone({ 'src/app.js': "import.meta.glob('../*.md');\n" }), ['README.md', 'CHANGELOG.md']);
  assert.deepEqual(gone({ '_config.yml': 'title: x\n' }), ['README.md', 'CHANGELOG.md'], 'a site made of its texts');
  assert.deepEqual(gone({}, 'app: tests/people.test.js\n'), ['tests/people.test.js', 'tests/deeper/door.test.js'], 'the layout');
  assert.deepEqual(gone({ '.planning/design/DESIGN.md': 'style_page: README.md\n' }).includes('README.md'), true, 'the design');
  assert.deepEqual(gone({ '.prettierignore': '*.md\n' }), [], 'a list for a tool loads nothing');
  assert.deepEqual(gone({ 'tests/index.js': '1\n', 'src/app.js': "import '../tests';\n" }), []);
  assert.deepEqual(project({ 'tests/index.js': '1\n', 'src/app.js': "import '../tests';\n" }).apart('tests/index.js'), [], 'a folder by its index');
});

test("the film's own seed script runs after the screens are agreed: it is none of them", () => {
  const p = project({ 'scripts/gsdt-film-seed.sh': '1\n', 'scripts/people.sh': '1\n' });
  assert.deepEqual(p.apart('scripts/gsdt-film-seed.sh', 'scripts/people.sh'), ['scripts/gsdt-film-seed.sh']);
  write(`${p.pd}/05-FILM.md`, '# Film\n\nseed: scripts/people.sh --all\n');
  assert.deepEqual(p.apart('scripts/people.sh'), ['scripts/people.sh']);
  p.put('package.json', '{"scripts":{"dev":"scripts/people.sh && vite"}}\n');
  assert.deepEqual(p.apart('scripts/people.sh'), [], 'one that the app starts with');
});

test('a link, the run flag and the settings of other tools', { skip: WIN }, () => {
  const p = project({ 'real.js': '1\n' });
  symlinkSync('../real.js', path.join(p.repo, 'tests/linked.test.js'));
  assert.deepEqual(p.apart('tests/linked.test.js'), []);
  let was = p.now();
  chmodSync(path.join(p.repo, 'src/app.js'), 0o755);
  assert.notEqual(p.now(), was);
  p.put('.gsd.conf', 'base = develop\n'); was = p.now();
  p.put('.gsd.conf', 'base = develop\nforeman_model = x\n');
  assert.equal(p.now(), was, 'a setting that no screen depends on');
});

/** `gsdt-ui check` with a runner that writes the same pictures each time */
function phase(): ReturnType<typeof project> & { check: (cap?: string, status?: string) => void; f: (n: string) => string; code: () => string; audit: () => string; accept: () => string } {
  const p = project({ 'run.mjs': '' }), f = (n: string): string => `${p.pd}/05-${n}.md`, runner = path.join(tmp('runner'), 'run.mjs');
  write(f('LAYOUT'), `design-review: required\nuser: staff\nsketch: skip x\nurl: ${URL}\npages: /\ntasks: none owner agreed\n`);
  touch(f('UI-SPEC')); write(f('SPEC'), '# Requirements\n\n1. A thing can be bought.\n');
  write(runner, "#!/usr/bin/env node\nimport fs from 'node:fs'; const run = fs.statSync(process.argv[2]).isDirectory() ? process.argv[2] : process.argv[2].replace(/[\\\\/][^\\\\/]*$/, ''); const t = fs.readFileSync(run + '/job.tsv', 'utf8'); const code = /^code\\t(.*)$/m.exec(t)[1]; fs.writeFileSync(run + '/index.html', 'x'); fs.writeFileSync(run + '/UI-CHECK.md', `---\\nstatus: ${process.env.T_STATUS}\\ncapture: ${process.env.T_CAP}\\ncode: ${code}\\nfailures: 0\\n---\\n`); process.exit(process.env.T_STATUS === 'passed' ? 0 : 1);"); chmodSync(runner, 0o755);
  const check = (cap = 'cap1', status = 'passed'): void => { const r = gsdt('ui', ['check', '5', '--repo', p.repo], { env: { GSD_UI_RUNNER: runner, T_CAP: cap, T_STATUS: status } }); assert.equal(uiFm(f('UI-CHECK'), 'capture'), cap, r.out); };
  return { ...p, check, f, code: () => uiFm(f('UI-CHECK'), 'code'), audit: () => inspectReview(p.repo, p.pd, '05', 'audit').problem, accept: () => acceptStep(p.repo, p.pd, '05', p.repo).state };
}
/** an audit and an owner test of the check there is */
function judged(p: ReturnType<typeof phase>): void {
  uiFixLook(p.pd, '05', uiFm(p.f('UI-CHECK'), 'capture')); uiFixAccept(p.repo, p.pd, '05', { capture: uiFm(p.f('UI-CHECK'), 'capture'), code: p.code() });
  rmSync(p.f('UX-AUDIT'), { force: true }); gsdt('ui', ['audit', '5', '--repo', p.repo]);
  write(p.f('UX-AUDIT'), readFileSync(p.f('UX-AUDIT'), 'utf8').replace(/^(reviewer|patterns|scale|recovery|visual|context|access|exploration|findings): *$/gm, (_, k) => `${k}: ${k === 'findings' ? 'none' : `Tried the ${k} of the list twice and saw it hold at 375px.`}`));
  assert.equal(p.audit(), ''); assert.equal(p.accept(), 'ok');
}

test('only tests changed: the check runs again, the audit and the owner test hold', () => {
  const p = phase();
  p.check(); judged(p);
  const was = p.code();
  p.put('tests/people.test.js', 'export const enter = 2;\n');
  assert.equal(uiCheckState(p.repo, p.pd, '05'), 'stale', 'the machine check still runs');
  p.check();
  assert.deepEqual(carried(p.f('UI-CHECK')), [was]);
  assert.deepEqual([p.audit(), p.accept()], ['', 'ok']);
  p.put('README.md', 'more\n'); p.check();
  assert.equal(carried(p.f('UI-CHECK')).length, 2, 'also over two checks');
  assert.deepEqual([p.audit(), p.accept()], ['', 'ok']);
  p.put('src/app.js', 'other()\n'); p.check();
  assert.deepEqual(carried(p.f('UI-CHECK')), []);
  assert.match(p.audit(), /stale review \(changed: code/);
  assert.equal(p.accept(), 'stale');
});

test('what does not carry over: other pictures, another layout, a check from before', () => {
  const p = phase();
  p.check(); judged(p);
  p.put('tests/people.test.js', '2\n'); p.check('cap2');
  assert.match(p.audit(), /changed: capture/); assert.equal(p.accept(), 'stale');
  p.check('cap1'); assert.deepEqual([p.audit(), p.accept()], ['', 'ok']);
  const lay = readFileSync(p.f('LAYOUT'), 'utf8');
  p.put('tests/people.test.js', '3\n'); write(p.f('LAYOUT'), `${lay}main_button: none\n`); p.check();
  assert.deepEqual(carried(p.f('UI-CHECK')), []); assert.notEqual(p.audit(), '');
  write(p.f('LAYOUT'), lay); p.check(); judged(p);
  write(p.f('UI-CHECK'), readFileSync(p.f('UI-CHECK'), 'utf8').replace(/^product: .*\n/m, ''));
  p.put('tests/people.test.js', '4\n'); p.check();
  assert.deepEqual(carried(p.f('UI-CHECK')), [], 'an older check does not say what its product was'); assert.equal(p.accept(), 'stale');
});

test('ui_reset sets the test data back before the pictures; one that fails is "could not run", never a pass', () => {
  const p = phase(), log = path.join(served, 'resets'), conf = (c: string): void => p.put('.gsd.conf', `base = develop\nui_reset = ${c}\n`);
  conf(`pwd >> '${log}'`); p.check();
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 1, 'once, in the checkout');
  conf('echo no such table >&2; exit 3');
  const r = gsdt('ui', ['check', '5', '--repo', p.repo], { env: { GSD_UI_RUNNER: '/bin/false' } });
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /ui_reset .*exit 3.*no such table/);
  assert.equal(uiFm(p.f('UI-CHECK'), 'status'), 'error', 'the older pass is gone');
});

test('ui_reset may say much; one that takes too long ends with all that it started', { skip: WIN }, async () => {
  const p = phase(), late = path.join(served, 'late'), conf = (c: string): void => p.put('.gsd.conf', `base = develop\nui_reset = ${c}\n`);
  conf(`"${process.execPath}" -e "process.stdout.write('x'.repeat(3e6) + String.fromCharCode(10) + 'fine')"`);
  assert.equal(resetData(p.repo), '');
  conf(`(sleep 2; echo late > '${late}') & echo started; wait`);
  assert.match(resetData(p.repo, 400), /did not end within .*started/);
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(existsSync(late), false, 'its helper wrote on');
});

test('a check that is stopped by hand ends its ui_reset too', { skip: WIN }, async () => {
  const p = phase(), here = path.join(served, 'started'), late = path.join(served, 'after-stop');
  p.put('.gsd.conf', `base = develop\nui_reset = echo x > '${here}'; sleep 4; echo late > '${late}'\n`);
  const child = spawn(process.execPath, ['--input-type=module', '-e', `import { resetData } from ${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, '../../src/commands/ui.ts')).href)}; resetData(${JSON.stringify(p.repo)});`], { stdio: 'ignore' });
  for (let i = 0; i < 100 && !existsSync(here); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(existsSync(here), 'it runs');
  const ended = new Promise((r) => child.once('exit', r));
  child.kill('SIGKILL'); await ended;
  await new Promise((r) => setTimeout(r, 5500));
  assert.equal(existsSync(late), false, 'the old reset wrote on');
});

test('ui_reset counts only as the main checkout says it: a job in a worktree cannot name a command', () => {
  const p = phase(), log = path.join(served, 'never'), wt = `${p.repo}-wt`;
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-qm', 'b'); git(p.repo, 'worktree', 'add', '-q', '-b', 'phase-5-shop', wt);
  write(path.join(wt, '.gsd.conf'), `base = develop\nui_reset = touch '${log}'\n`);
  gsdt('ui', ['check', '5', '--repo', wt], { env: { GSD_UI_RUNNER: '/bin/false' } });
  assert.equal(existsSync(log), false);
});

test('a yes: a changed test and a README need no line of what a user sees', () => {
  const p = phase();
  p.check(); git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-qm', 'b');
  uiFixApproval(p.pd, '05', 'cap1');
  write(p.f('UI-APPROVAL'), readFileSync(p.f('UI-APPROVAL'), 'utf8').replace(/^status: .*$/m, `status: approved\nbuilt: ${git(p.repo, 'rev-parse', 'HEAD').stdout.trim()}\nloose: []`));
  git(p.repo, 'branch', 'base-there'); git(p.repo, 'checkout', '-q', '-b', 'phase-5-shop');
  p.put('tests/people.test.js', '2\n'); p.put('README.md', 'x\n'); p.put('src/app.js', 'x\n');
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-qm', 'c');
  assert.deepEqual(uiChanged(p.repo, p.pd, '05')?.map((x) => x.file), ['src/app.js']);
});
