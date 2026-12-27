// P5 (src/context.ts): every function against saved goldens in tests/golden/p5-context/.
// Regenerate with UPDATE_GOLDEN=1 (from the new code only); review a regenerated golden by diff.
// Run: node --test tests/ts/p5-context.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { golden, test } from './golden.ts';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  agentHome,
  coreClusters,
  coreGroupsFor,
  coreHideable,
  coreMissingSkills,
  coreRequiredSkills,
  coreSkillDir,
  listingSize,
  phaseSizes,
  planWordsMost,
  sizeLines,
  tokensFmt,
} from '../../src/context.ts';
import { repo, tmp, withEnv, write } from './helpers.ts';

// the temp dir spelled one way (macOS: /var/folders vs /private/var/folders), so goldenNorm sees it
const fix = (t: string): string => t.split(realpathSync(tmpdir())).join(tmpdir());
const gold = (text: string): void => golden(fix(text));

test('gsd_core_required_skills: ui_gates on and off', () => {
  for (const conf of ['base = develop\n', 'base = develop\nui_gates = off\n', 'ui_gates = strict\n']) {
    const r = repo(undefined, conf);
    gold(`# ${JSON.stringify(conf)}\n${coreRequiredSkills(r).join('\n')}\n`);
  }
});

test('gsd_agent_home / gsd_core_skill_dir', () => {
  const h = tmp();
  const cases: Array<Record<string, string | undefined>> = [
    { HOME: h },
    { HOME: h, CLAUDE_CONFIG_DIR: `${h}/cc`, CODEX_HOME: `${h}/cx` },
    { HOME: h, GSD_CLAUDE_SKILL_DIR: `${h}/sk` },
  ];
  mkdirSync(`${h}/.claude/skills/gsd-x`, { recursive: true });
  mkdirSync(`${h}/cc/skills/gsd-y`, { recursive: true });
  mkdirSync(`${h}/sk/other`, { recursive: true });
  mkdirSync(`${h}/.agents/skills/nogsd`, { recursive: true });
  for (const env of cases) {
    for (const a of ['claude', 'codex', 'other']) {
      const lbl = `# ${a} env=${Object.keys(env).join(',')}`;
      withEnv(env, () => {
        const t = agentHome(a);
        const td = coreSkillDir(a);
        gold(`${lbl}\nhome=${JSON.stringify(t)}\nskilldir=${JSON.stringify(td)}\nrc=${td === null ? 1 : 0}`);
      });
    }
  }
});

test('gsd_listing_size + gsd_tokens_fmt', () => {
  const d = tmp();
  const f = (n: string, c: string): string => write(path.join(d, n), c);
  const files = [
    f('a.md', '---\nname: gsd-a\ndescription: "a ünïcode — dash"\nwhen_to_use: x\n  continued\n\tmore\nother: y\n  not counted\n---\nbody\ndescription: not counted\n'),
    f('b.md', 'no front matter\nname: x\n'),
    f('c.md', '----\nname: four dashes\n---\n'),
    f('d.toml', 'name = "x"\ndescription = "d"\nother = 1\n  name = "indented not counted"\n'),
    f('e.md', ''),
    f('f.md', '---\nname: no end marker\ndescription: still counted\n'),
    f('g.md', '---\nname: crlf\r\ndescription: x\r\n---\r\n'),
    f('h.md', '---\nname: nonl\n---'),
    f('i.md', '---\n---\nname: after\n'),
  ];
  for (const set of [[], files, files.slice(0, 1), files.slice(3, 5)]) {
    const [n, c] = listingSize(set);
    const lbl = `# ${JSON.stringify(set.map((x) => path.basename(x)))}`;
    gold(`${lbl}\n${n} ${c}\n`);
  }
  const nw: string[] = [];
  for (const n of [0, 1, 3, 4, 3999, 4000, 4099, 12345, 123456, 99999999]) {
    nw.push(`${n} => ${tokensFmt(n)}`);
  }
  gold(nw.join('\n'));
});

function makeCore(h: string): void {
  const sk = `${h}/.claude/skills`;
  const names = 'new-project ingest-docs discuss-phase plan-phase review execute-phase code-review verify-work validate-phase secure-phase ui-phase ui-review sketch new-milestone thread stats docs-update audit-uat health'.split(' ');
  for (const s of names) write(`${sk}/gsd-${s}/SKILL.md`, `---\nname: gsd-${s}\ndescription: "the ${s} step"\n---\nbody\n`);
  write(
    `${h}/.claude/gsd-core/bin/lib/clusters.cjs`,
    `exports.CLUSTERS = Object.freeze({\n  core_loop: ['plan-phase', 'execute-phase', 'help'],\n  audit_review: ['validate-phase', 'audit-uat'],\n  milestone: ['new-milestone', 'health'],\n  workspace_state: ['thread'],\n  docs: ['ingest-docs', 'docs-update'],\n  empty_one: ['not-installed'],\n  stats_group: ['stats'],\n});\n`,
  );
}

test('clusters, hideable, missing skills, groups for', () => {
  const h = tmp();
  makeCore(h);
  const r = repo(undefined, 'base = develop\n');
  const env = { HOME: h };
  for (const surface of [null, '{"baseProfile":"full","disabledClusters":["stats_group","audit_review"]}', 'not json']) {
    if (surface !== null) write(`${h}/.claude/.gsd-surface.json`, `${surface}\n`);
    const home = `${h}/.claude`;
    const tc = coreClusters(home).map((c) => `${c.group} ${c.on ? 'on' : 'off'} ${c.skills.join(' ')}\n`).join('');
    gold(`# clusters ${surface}\n${tc}`);
    withEnv(env, () => {
      const th = coreHideable(r, 'claude').map(([g, n, c]) => `${g} ${n} ${c}\n`).join('');
      gold(`# hideable ${surface}\n${th}`);
      const miss = coreMissingSkills(r, `${h}/.claude/skills`);
      gold(`# missing ${surface}\n${miss.join('\n')}${miss.length ? '\n' : ''}`);
      for (const missing of ['gsd-validate-phase', 'gsd-validate-phase gsd-stats', 'gsd-nothing', 'gsd-validate-phase gsd-nothing', '']) {
        gold(`# groups for ${JSON.stringify(missing)} ${surface}\n${coreGroupsFor(home, missing)}`);
      }
    });
  }
  // no clusters file, no node group list
  const h2 = tmp();
  withEnv({ HOME: h2 }, () => assert.deepEqual(coreClusters(`${h2}/.claude`), []));
});

test('gsd_core_missing_skills with some skills gone, ui_gates off', () => {
  const h = tmp();
  makeCore(h);
  const r = repo(undefined, 'base = develop\nui_gates = off\n');
  const dir = `${h}/.claude/skills`;
  const t = `${coreMissingSkills(r, dir).map((s) => `${s}\n`).join('')}---\n${coreMissingSkills(r, '/nonexistent').map((s) => `${s}\n`).join('')}`;
  gold(t);
});

const NO_WINDOW = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: undefined, GSD_COMPACT_AT: undefined };
test('planWordsMost: the size rule of the flow, but no refusal where splitting cannot meet it', () => withEnv(NO_WINDOW, () => {
  const most = (conf: string): number => planWordsMost(repo(undefined, `base = develop\n${conf}`));
  assert.equal(most(''), 8000);
  assert.equal(most('compact_at = 260000\n'), 6000);
  for (const conf of ['compact_at = 259000\n', 'compact_at = 200000\n', 'compact_at = default\n', 'providers = codex\n']) assert.equal(most(conf), 0, conf);
}));
test('phaseSizes: a heading with thousands of spaces takes no time, and a closing # is not part of its name', () => withEnv(NO_WINDOW, () => {
  const r = repo(undefined, 'base = develop\n');
  const pd = `${r}/.planning/phases/03-shop`;
  const gap = ' '.repeat(20000), body = 'w'.repeat(40 * 1024);
  write(`${pd}/03-RESEARCH.md`, `## a${gap}b\n${body}\n##  C# and F#  ##  \n${body}\n##${gap}#${gap}x\n### three\n##none\n`);
  const t0 = Date.now();
  const [one] = phaseSizes(r, pd);
  assert.ok(Date.now() - t0 < 1000, `${Date.now() - t0} ms`);
  assert.match(one!.line, /biggest parts: a +59, C# and F# 40\./);
}));

test('phaseSizes: a file of the phase over the limit, a plan by its words', () => withEnv(NO_WINDOW, () => {
  const r = repo(undefined, 'base = develop\n');
  const pd = `${r}/.planning/phases/03-shop`;
  const names = (): string[] => phaseSizes(r, pd).map((s) => s.rel.split('/').pop() as string);
  const K = 64 * 1024;
  mkdirSync(pd, { recursive: true });
  assert.deepEqual(phaseSizes(r, ''), [], 'no phase folder, no DESIGN.md: nothing');
  write(`${pd}/03-RESEARCH.md`, 'x'.repeat(K - 1));
  write(`${pd}/03-UI-SPEC.md`, 'x'.repeat(K));
  assert.deepEqual(names(), [], 'one byte under and at the limit: nothing');
  write(`${pd}/03-UI-SPEC.md`, `# Spec\n\n## Color\n${'c'.repeat(9000)}\n\n## Words\n\`\`\`\n## not a heading\n${'w'.repeat(K)}\n\`\`\`\n## Layout\n${'l'.repeat(20000)}\n`);
  let [one] = phaseSizes(r, pd);
  assert.equal(one!.rel, '.planning/phases/03-shop/03-UI-SPEC.md');
  assert.equal(one!.size, Math.floor(readFileSync(`${pd}/03-UI-SPEC.md`).length / 1024));
  assert.match(one!.line, /^03-UI-SPEC\.md is 92 KiB \(limit 64\); biggest parts: Words 64, Layout 19\. Read it by heading/);
  assert.doesNotMatch(one!.line, /move|shorten|cut/, 'the owner agreed it: nobody is told to change it');
  write(`${pd}/03-UI-SPEC.md`, 'small');
  write(`${pd}/03-RESEARCH.md`, 'x'.repeat(K + 1));
  [one] = phaseSizes(r, pd);
  assert.match(one!.line, /^03-RESEARCH\.md is 64 KiB \(limit 64\)\. .*word for word/, 'no headings: none named');
  write(`${pd}/03-RESEARCH.md`, 'small');
  write(`${r}/.planning/design/DESIGN.md`, 'x'.repeat(K + 1));
  assert.match(phaseSizes(r, '')[0]!.line, /^DESIGN\.md is 64 KiB.*gsdt-compact/);
  write(`${r}/.planning/design/DESIGN.md`, 'small');

  // 300,000 - 140,000 = 160,000 / 20
  const words = (n: number): string => 'a '.repeat(n);
  write(`${pd}/03-01-PLAN.md`, words(8000));
  assert.deepEqual(names(), [], 'a plan at the limit');
  write(`${pd}/03-01-PLAN.md`, words(8001));
  write(`${pd}/03-02-PLAN.md`, words(9000));
  assert.deepEqual(names(), ['03-02-PLAN.md', '03-01-PLAN.md'], 'the biggest first');
  assert.equal(phaseSizes(r, pd)[1]!.size, 8001);
  assert.equal(phaseSizes(r, pd)[1]!.limit, 8000);
  write(`${pd}/03-02-SUMMARY.md`, 'built');
  assert.deepEqual(names(), ['03-01-PLAN.md'], 'a plan that is built is not named any more');
  write(`${pd}/03-01-summary.md`, 'built');
  assert.deepEqual(names(), [], 'as the flow reads it: the case of the letters does not matter');
  rmSync(`${pd}/03-01-summary.md`);
  mkdirSync(`${pd}/03-01-SUMMARY.md`);
  assert.deepEqual(names(), ['03-01-PLAN.md'], 'a folder of that name is no summary');
  rmSync(`${pd}/03-01-SUMMARY.md`, { recursive: true });
  write(`${pd}/built.txt`, 'built');
  symlinkSync(`${pd}/built.txt`, `${pd}/03-01-SUMMARY.md`);
  assert.deepEqual(names(), [], 'a link to a summary is one, as in the flow');
  rmSync(`${pd}/03-01-SUMMARY.md`);
  write(`${pd}/notes-plan.md`, words(9000));
  assert.deepEqual(names(), ['03-01-PLAN.md'], 'a note is no plan of the phase');
  rmSync(`${pd}/notes-plan.md`);
  write(`${pd}/03-01-PLAN.md`, words(4000));
  withEnv({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }, () => {
    assert.deepEqual(names(), ['03-01-PLAN.md'], 'the point this session really has goes first');
    assert.match(sizeLines(r, phaseSizes(r, pd))[0]!, /over 3,000 words.*compact point of 200,000/);
  });
  write(`${pd}/03-01-PLAN.md`, words(3001));
  write(`${r}/.gsd.conf`, 'compact_at = 200000\n');
  assert.deepEqual(names(), ['03-01-PLAN.md'], 'a lower compact point: 3,000 words');
  // no compact point is known, or no Claude builds here: the words rule was measured on neither
  for (const conf of ['compact_at = default\n', 'providers = codex\n']) {
    write(`${r}/.gsd.conf`, conf);
    write(`${pd}/03-01-PLAN.md`, words(20000));
    assert.deepEqual(names(), [], conf);
    write(`${pd}/03-01-PLAN.md`, words(40000));
    assert.match(phaseSizes(r, pd)[0]!.line, /^03-01-PLAN\.md is 78 KiB/, conf);
    write(`${pd}/03-01-SUMMARY.md`, 'built');
    assert.deepEqual(names(), [], `built: ${conf}`);
    rmSync(`${pd}/03-01-SUMMARY.md`);
  }
  write(`${r}/.gsd.conf`, 'planning_size = off\n');
  assert.deepEqual(names(), [], 'off is silent');
  write(`${r}/.gsd.conf`, 'planning_max_kib = 100\nproviders = codex\n');
  assert.deepEqual(names(), [], 'planning_max_kib moves the limit');
}));
