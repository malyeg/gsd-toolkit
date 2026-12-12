// The style options and the style page (docs/plan-style-options.md): the design system's states
// (src/ui.ts uiDesignState: three built style options and a winner before DESIGN.md is filled),
// the sketch's variants, the DESIGN.md keys, the job file's stylepage line, and check C11 in the
// runner (src/ui-check.ts: drift, the report's "Not checked" and "Listed" lines).
// Run: node --test tests/ts/p16-style.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { jobText } from '../../src/commands/ui.ts';
import { drift, readJob, report } from '../../src/ui-check.ts';
import type { Conf, Job, Palette, Playwright } from '../../src/ui-check.ts';
import {
  UI_STUB, UI_STYLE_OPTIONS, uiDesignKey, uiDesignState, uiDesignWhat, uiHasScreens, uiProjectScreens, uiScaffoldDesign, uiSketchVariants, uiStack, uiWinner,
} from '../../src/ui.ts';
import type { DesignState } from '../../src/ui.ts';
import { repo, tmp, write } from './helpers.ts';

const designFile = (r: string): string => path.join(r, '.planning/design/DESIGN.md');
const design = (r: string, text: string): string => write(designFile(r), text);
/** a /gsd-sketch README: `n` variants under ## Variants, and a winner (null = none yet) */
const sketch = (r: string, dir: string, n: number, winner: string | null): void => {
  const v = ['A: Calm', 'B: Bold', 'C: Dense', 'D: Soft'].slice(0, n).map((x) => `- **${x}** — one look`).join('\n');
  write(path.join(r, dir, 'README.md'), `---\nsketch: 1\nwinner: ${winner ?? 'null'}\n---\n\n# Style\n\n## Variants\n\n${v}\n\n## Notes\n\n- **Not a variant** — a note\n`);
};

test('UI_STYLE_OPTIONS: the user chooses from three', () => {
  assert.equal(UI_STYLE_OPTIONS, 3);
});

test('uiDesignState: one state per step, in order', () => {
  const r = tmp();
  const seen: DesignState[] = [];
  const at = (want: DesignState, why: string): void => {
    assert.equal(uiDesignState(r), want, why);
    seen.push(want);
  };
  at('missing', 'no DESIGN.md');
  uiScaffoldDesign(r);
  at('nostyle', 'the new stub has an empty style: line');
  assert.ok(readFileSync(designFile(r), 'utf8').includes(UI_STUB), 'the stub still carries its marker');
  const STUB = readFileSync(designFile(r), 'utf8');
  const withStyle = (v: string): string => STUB.replace(/^style:$/m, `style: ${v}`);
  design(r, withStyle('.planning/sketches/001-style'));
  at('badstyle', 'style: names a folder that is not there');
  sketch(r, '.planning/sketches/001-style', 2, null);
  at('fewstyles', 'two options are not enough');
  sketch(r, '.planning/sketches/001-style', 3, null);
  at('nowinner', 'three options, no winner yet');
  sketch(r, '.planning/sketches/001-style', 3, '"B"');
  at('stub', 'a winner: now DESIGN.md is filled from it');
  design(r, withStyle('.planning/sketches/001-style').split('\n').filter((l) => !l.includes(UI_STUB)).join('\n'));
  at('ok', 'filled, the stub line gone');
  assert.deepEqual(seen, ['missing', 'nostyle', 'badstyle', 'fewstyles', 'nowinner', 'stub', 'ok']);

  // more than three is fine; the style states come before the stub, whatever order the file is filled in
  sketch(r, '.planning/sketches/001-style', 4, 'A');
  assert.equal(uiDesignState(r), 'ok', 'four options and a winner');
  sketch(r, '.planning/sketches/001-style', 3, 'null');
  assert.equal(uiDesignState(r), 'nowinner', 'a filled file whose style has no winner is not ok');
  design(r, '# Design system\n\nstyle:\n\n## Tokens\n\nfilled\n');
  assert.equal(uiDesignState(r), 'nostyle', 'filled, no stub line, but no style chosen');
  design(r, '# Design system\n\nstyle:   \t\n\n## Tokens\n\nfilled\n');
  assert.equal(uiDesignState(r), 'nostyle', 'blanks after style: are empty');
});

test('uiDesignState: style: existing <where> skips the options', () => {
  const r = tmp();
  design(r, `# Design system\n\nstyle: existing the brand book in docs/brand.pdf\n${UI_STUB}\n`);
  assert.equal(uiDesignState(r), 'stub', 'an existing look, still to be written down');
  design(r, '# Design system\n\nstyle: existing the screens in src/app\n');
  assert.equal(uiDesignState(r), 'ok');
  design(r, '# Design system\n\nstyle: existing\n');
  assert.equal(uiDesignState(r), 'ok', 'the bare word');
  design(r, '# Design system\n\nstyle: existingish\n');
  assert.equal(uiDesignState(r), 'badstyle', 'a folder name that only starts with the word');
});

test('uiDesignState: a DESIGN.md from before 0.18.0 (no style: line) is judged as before', () => {
  const r = tmp();
  design(r, `# Design system\n\n${UI_STUB}\n\n## Tokens\n`);
  assert.equal(uiDesignState(r), 'stub');
  design(r, '# Design system\n\n## Tokens\n\nfilled long ago\n');
  assert.equal(uiDesignState(r), 'ok', 'an old, filled file never fails');
  design(r, '# Design system\n\n## Style\n\nThe style: was agreed in a meeting.\n');
  assert.equal(uiDesignState(r), 'ok', 'style: inside a sentence is not the line');
});

test('uiSketchVariants: the options under ## Variants', () => {
  const r = tmp();
  const d = path.join(r, 'sk');
  assert.equal(uiSketchVariants(d), 0, 'no folder');
  mkdirSync(d, { recursive: true });
  assert.equal(uiSketchVariants(d), 0, 'no README');
  write(path.join(d, 'README.md'), '# Style\n\n- **A: Calm** — not under ## Variants\n');
  assert.equal(uiSketchVariants(d), 0, 'no ## Variants');
  for (const n of [0, 2, 3]) {
    sketch(r, 'sk', n, null);
    assert.equal(uiSketchVariants(d), n, `${n} variants`);
  }
  write(path.join(d, 'README.md'), '## variants\n\n* **A** — star bullet\n  - **B: indented** — x\n- plain line, no bold\n## Other\n- **C** — after the section\n');
  assert.equal(uiSketchVariants(d), 2, 'any case, * or -, indented; a line without bold and the next section do not count');
});

test('uiSketchVariants / uiWinner: a tried: block under a variant changes nothing', () => {
  const r = tmp();
  const d = path.join(r, 'sk');
  mkdirSync(d, { recursive: true });
  const body = '## Variants\n\n- **A: In the list** — 3 actions\n- **B: Own page** — 4 actions\n';
  write(path.join(d, 'README.md'), `---\nwinner: B\n---\n${body}`);
  const before = [uiSketchVariants(d), uiWinner(d)];
  const tried = '## Variants\n\n- **A: In the list** — 3 actions\n  tried: finished without help: no\n  tried: wrong turn: opened the filter instead of New visit\n  tried: recovered: yes, with Undo\n- **B: Own page** — 4 actions\n  tried: finished without help: yes\n';
  write(path.join(d, 'README.md'), `---\nwinner: B\n---\n${tried}`);
  assert.deepEqual([uiSketchVariants(d), uiWinner(d)], before);
  assert.equal(uiSketchVariants(d), 2);
});

test('uiDesignKey: the first key: line of DESIGN.md', () => {
  const r = tmp();
  assert.equal(uiDesignKey(r, 'style_page'), null, 'no file');
  design(r, '# Design system\n');
  assert.equal(uiDesignKey(r, 'style_page'), null, 'no line');
  design(r, 'style_page:\n');
  assert.equal(uiDesignKey(r, 'style_page'), '', 'an empty line');
  design(r, 'style_page:   \n');
  assert.equal(uiDesignKey(r, 'style_page'), '', 'blanks only');
  design(r, 'style_page: /style  \nstyle_page: /second\n');
  assert.equal(uiDesignKey(r, 'style_page'), '/style', 'the first one, trailing blanks dropped');
  design(r, 'style_page: /style\n');
  assert.equal(uiDesignKey(r, 'style'), null, 'style: is not style_page:');
  const s = tmp();
  uiScaffoldDesign(s);
  assert.equal(uiDesignKey(s, 'style'), '', 'the stub: style: is empty');
  assert.equal(uiDesignKey(s, 'style_page'), '', 'the stub: style_page: is empty');
});

test('uiDesignWhat: what is open, in words', () => {
  assert.match(uiDesignWhat('nostyle'), /without a chosen style .* 3 built style options/);
  assert.match(uiDesignWhat('badstyle'), /style sketch that is not there/);
  assert.match(uiDesignWhat('fewstyles'), /short of 3 style options/);
  assert.match(uiDesignWhat('nowinner'), /waiting for the user to pick/);
  for (const s of ['missing', 'ok'] as const) assert.equal(uiDesignWhat(s), s, 'these states keep their word');
  assert.equal(uiDesignWhat('stub'), 'not filled yet (still the stub)');
});

const JOB = {
  repo: '/r', run: '/r/run', shotsDir: '/r/05-SHOTS', n: '5', p: '05', url: 'http://localhost:3005', layout: '/r/05-LAYOUT.md',
  minFont: 12, strict: false, code: 'abc', sketch: 'skip', budget: '', globalRoot: '', approot: '', approotFrom: '', axe: '', axeVer: '',
  pages: ['/'], mainButton: ['none'], expect: [], waive: [],
};

test('jobText: the stylepage line, and the runner reads it back', () => {
  const d = tmp();
  const back = (t: string): string | undefined => readJob(write(path.join(d, 'job'), t)).stylepage;
  const has = jobText({ ...JOB, stylePage: '/style' });
  assert.ok(has.includes('stylepage\t/style\n'));
  assert.equal(back(has), '/style');
  const empty = jobText({ ...JOB, stylePage: '' });
  assert.ok(empty.includes('stylepage\t\n'), 'an empty line is written: C11 is then not checked');
  assert.equal(back(empty), '');
  for (const none of [null, undefined]) {
    const t = jobText({ ...JOB, stylePage: none });
    assert.ok(!t.includes('stylepage'), `${none}: no line`);
    assert.equal(back(t), undefined, 'no line: C11 is listed as not run');
  }
  assert.ok(jobText({ ...JOB, stylePage: 'http://x/style\twith a tab' }).includes('stylepage\thttp://x/style with a tab\n'), 'one line, no tab');
});

const pal = (colors: Record<string, number>, fonts: Record<string, number> = {}): Palette => ({
  colors: Object.fromEntries(Object.entries(colors).map(([k, n]) => [k, { target: `p.${k.slice(1)}`, count: n }])),
  fonts: Object.fromEntries(Object.entries(fonts).map(([k, n]) => [k, { target: `code.${k.replace(/\s/g, '-')}`, count: n }])),
});

test('drift: what the page paints that the style page does not', () => {
  const style = pal({ '#111111': 4, '#ffffff': 2, '#00bb55': 1 }, { inter: 9 });
  assert.deepEqual(drift(pal({ '#111111': 3, '#00bb55': 1 }, { inter: 3 }), style, '/style'), [], 'all in the palette');
  const f = drift(pal({ '#111111': 1, '#c2185b': 1, '#123456': 3 }, { inter: 1, 'courier new': 2 }), style, '/style');
  assert.deepEqual(f.map((x) => `${x.check} ${x.target}`), ['C11 #c2185b · p.c2185b', 'C11 #123456 · p.123456', 'C11 courier new · code.courier-new']);
  assert.match(f[0]?.msg ?? '', /^the color #c2185b is not on the style page \/style — 1 element uses it here\. .*with the user's yes$/);
  assert.match(f[1]?.msg ?? '', /— 3 elements use it here\./);
  assert.match(f[2]?.msg ?? '', /^the font "courier new" is not on the style page \/style — 2 elements use it here\. .*with the user's yes$/);

  // one finding per value: a walk reads the page at every step with one `seen` set
  const seen = new Set<string>();
  assert.equal(drift(pal({ '#c2185b': 1 }, { mono: 1 }), style, '/style', seen).length, 2);
  assert.equal(drift(pal({ '#c2185b': 5 }, { mono: 1 }), style, '/style', seen).length, 0, 'the same values again: no new finding');
  assert.deepEqual(drift(pal({ '#c2185b': 1, '#abcdef': 1 }), style, '/style', seen).map((x) => x.target), ['#abcdef · p.abcdef'], 'only the new one');
  assert.equal(drift(pal({}, { '#abcdef': 1 }), style, '/style', seen).length, 1, 'a font and a color of the same name are told apart');
});

const PW: Playwright = { name: 'playwright', version: '1.0.0', dir: '/pw', root: '/r', load: () => ({}) };
const conf = (): Conf => ({ button: { '/': 'none' }, expect: {}, waivers: [] });
function runReport(c11: Job['c11'], strict: boolean): { status: string; unchecked: string[]; md: string } {
  const out = tmp();
  const job = { repo: out, out, url: 'http://localhost:3005', phase: '5', prefix: '05', page: ['/'], main_button: [], expect: [], waive: [],
    pages: ['/'], minfont: 12, budget: 30000, strict, task: [], tasks: [], tasksnone: 'no job here', c11 } as Job;
  const r = report(job, conf(), PW, []);
  const md = readFileSync(path.join(out, 'UI-CHECK.md'), 'utf8');
  rmSync(out, { recursive: true, force: true });
  return { status: r.status, unchecked: r.unchecked, md };
}
const section = (md: string, title: string): string => (md.split(`## ${title}\n\n`)[1] ?? '').split('\n## ')[0] ?? '';

test('report: C11 that could not run is "Not checked"; a file from before it is "Listed"', () => {
  const none = runReport(undefined, true);
  assert.equal(none.status, 'passed', 'C11 ran (or the job file had a style page): nothing to say');
  assert.ok(!none.md.includes('C11'));

  const un = runReport({ unchecked: 'style_page: in .planning/design/DESIGN.md is empty' }, false);
  assert.deepEqual(un.unchecked, ['C11 | * | * | style_page: in .planning/design/DESIGN.md is empty']);
  assert.ok(section(un.md, 'Not checked').includes('- C11 | * | * | style_page: in'), 'in the Not checked section');
  assert.ok(!section(un.md, 'Listed').includes('C11'));
  assert.equal(un.status, 'passed', 'not checked is not a failure without strict');
  assert.match(un.md, /^unchecked: 1$/m);
  assert.equal(runReport({ unchecked: 'the style page /nope could not be read' }, true).status, 'failed', '…and fails with ui_gates = strict');

  const ls = runReport({ listed: 'not run: .planning/design/DESIGN.md has no style_page: line' }, true);
  assert.equal(ls.status, 'passed', 'a note never fails, not even with strict');
  assert.deepEqual(ls.unchecked, []);
  assert.ok(section(ls.md, 'Listed').includes('- C11 | * | * | not run: .planning/design/DESIGN.md has no style_page: line'));
  assert.ok(!section(ls.md, 'Not checked').includes('C11'));
});

test('uiProjectScreens: why the project has screens, first match wins', () => {
  const r = repo();
  assert.equal(uiProjectScreens(r), '', 'an empty repo');
  write(path.join(r, 'package.json'), '{"name":"api","dependencies":{"express":"4","react-query-like":"1"},"description":"no \\"react\\" here"}\n');
  assert.equal(uiProjectScreens(r), '', 'a backend: only dependency keys count, not text');
  write(path.join(r, 'package.json'), '{not json');
  assert.equal(uiProjectScreens(r), '', 'a package.json that does not parse is skipped');
  write(path.join(r, 'package.json'), '{"dependencies":{"express":"4"},"devDependencies":{"react":"19"}}\n');
  assert.equal(uiProjectScreens(r), 'the code has a UI (react)', 'a dev dependency counts');
  assert.equal(uiStack(r), 'react', 'uiStack is not changed');
  write(path.join(r, 'package.json'), '{}\n');
  for (const [dir, dep] of [['apps/web', '@angular/core'], ['packages/ui', 'svelte']]) {
    write(path.join(r, dir, 'package.json'), `{"dependencies":{"${dep}":"1"}}\n`);
    assert.equal(uiProjectScreens(r), `the code has a UI (${dep})`, `${dir}/package.json`);
    rmSync(path.join(r, dir), { recursive: true });
  }
  write(path.join(r, 'pubspec.yaml'), 'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n');
  assert.equal(uiProjectScreens(r), 'the code has a UI (flutter)');
  rmSync(path.join(r, 'pubspec.yaml'));

  for (const [gates, why] of [['warn', 'ui_gates is set'], ['strict', 'ui_gates is set'], ['off', ''], ['', '']]) {
    write(path.join(r, '.gsd.conf'), gates === '' ? 'providers = claude\n' : `ui_gates = ${gates}\n`);
    assert.equal(uiProjectScreens(r), why, `ui_gates = ${gates || '(unset)'}`);
  }
  write(path.join(r, '.gsd.conf'), 'ui_gates = warn\n');
  write(path.join(r, 'package.json'), '{"dependencies":{"vue":"3"}}\n');
  assert.equal(uiProjectScreens(r), 'ui_gates is set', 'the key comes before the code');
  write(path.join(r, '.planning/phases/03-x/03-LAYOUT.md'), 'user: x\n');
  assert.equal(uiHasScreens(r), true);
  assert.equal(uiProjectScreens(r), 'phases have screens', 'a phase with screens comes first');
});
