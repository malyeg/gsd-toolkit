// src/stack.ts — the tech stack is the owner's choice (docs/plan-stack-choice.md): the parser of
// .planning/STACK-CHOICE.md, every state, the hash, the words, when the Foundation phase's
// `stack` step is open (each condition flipped), and the rules paragraph that tells the planning
// session. Run: node --test tests/ts/p17-stack.test.ts
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { rulesFor } from '../../src/commands/rules.ts';
import { reservedRules, rulesText } from '../../src/provider.ts';
import { roadmapFoundationPhase } from '../../src/reserved.ts';
import { RULES_STACK } from '../../src/rules-text.ts';
import { STACK_FILE, STACK_STUB_TEXT, stackCarry, stackContextLine, stackHash, stackParse, stackPartLine, stackState, stackStep, stackWhat } from '../../src/stack.ts';
import type { StackState } from '../../src/stack.ts';
import { repo, tmp, write } from './helpers.ts';

const PARTS = `- web app: Next.js (React) — the team knows React (options: Next.js (React) | SvelteKit)
- database: Postgres — SQL the team knows (options: Postgres | Firestore | SQLite)
`;
const filled = (parts = PARTS, top = 'approved:\nhash:\n'): string => `# Tech stack — the owner's choice\n\n${top}\n## Parts\n${parts}\n## Open\n- offline sync: a 1-day spike; fallback: online only\n`;
const approvedText = (parts = PARTS): string => {
  const d = stackParse(filled(parts));
  return filled(parts, `approved: 2026-12-07 the owner\nhash: ${d.partsHash}\n`);
};

// ── the parser ──────────────────────────────────────────────────────────────

test('a part line: part, choice, why, options', () => {
  assert.deepEqual(stackPartLine('web app: Next.js (React) — the team knows React (options: Next.js (React) | SvelteKit)'), {
    part: 'web app',
    choice: 'Next.js (React)',
    why: 'the team knows React',
    options: ['Next.js (React)', 'SvelteKit'],
  });
  assert.deepEqual(stackPartLine('hosting: Fly.io'), { part: 'hosting', choice: 'Fly.io', why: '', options: [] }, 'why and options may be left out');
  assert.deepEqual(stackPartLine('ci: GitHub Actions — free for us'), { part: 'ci', choice: 'GitHub Actions', why: 'free for us', options: [] });
  for (const bad of ['no colon here', ': Postgres', 'database:', 'database: TBD', 'database: tbd — later', 'database: ?', 'database: <choice> — x', '<part>: Postgres', 'database:   — why only']) {
    assert.equal(stackPartLine(bad), null, bad);
  }
});

test('the parser: approved, hash, parts, bad lines, open, comments, the stub marker', () => {
  const d = stackParse(filled(`${PARTS}- not a part\n`));
  assert.equal(d.stub, false);
  assert.equal(d.approved, '');
  assert.equal(d.hash, '');
  assert.deepEqual(d.parts.map((p) => `${p.part}=${p.choice}`), ['web app=Next.js (React)', 'database=Postgres']);
  assert.deepEqual(d.bad, ['- not a part']);
  assert.deepEqual(d.open, ['offline sync: a 1-day spike; fallback: online only']);

  const stub = stackParse(STACK_STUB_TEXT);
  assert.equal(stub.stub, true);
  assert.deepEqual(stub.parts, [], 'the example part line inside the comment is not a part');
  assert.deepEqual(stub.bad, []);
  assert.equal(stub.approved, '');

  const crlf = stackParse(approvedText().replace(/\n/g, '\r\n'));
  assert.equal(crlf.parts.length, 2, 'CRLF reads the same');
  assert.equal(crlf.hash, crlf.partsHash);
  // approved:/hash: count only above the first ## heading
  assert.equal(stackParse(filled(`${PARTS}approved: 2026-01-01 x\n`)).approved, '');
});

// ── the states ──────────────────────────────────────────────────────────────

test('stackState: missing → stub → unapproved → changed → ok', () => {
  const r = repo(path.join(tmp(), 'states'));
  const f = path.join(r, STACK_FILE);
  const is = (want: StackState, text: string | null, why: string): void => {
    if (text === null) rmSync(f, { force: true });
    else write(f, text);
    assert.equal(stackState(r), want, why);
  };
  is('missing', null, 'no file');
  is('stub', STACK_STUB_TEXT, 'the stub as written');
  is('stub', STACK_STUB_TEXT.replace('## Parts\n', `## Parts\n${PARTS}`), 'parts, but the stub line is still there');
  is('stub', filled(''), 'no part line');
  is('stub', filled('- database: TBD\n'), 'no valid part line');
  is('unapproved', filled(), 'parts, no approval');
  is('unapproved', filled(`${PARTS}- broken\n`), 'a bad line next to good ones: still unapproved (approve refuses it)');
  is('ok', approvedText(), 'approved, the hash matches');
  is('changed', approvedText().replace('Postgres — SQL', 'MySQL — SQL'), 'a changed choice');
  is('changed', approvedText().replace('## Open', '- hosting: Fly.io\n\n## Open'), 'a part added');
  is('changed', filled(PARTS, 'approved: 2026-12-07 x\nhash:\n'), 'approved by hand, no hash');
  is('stub', approvedText().replace('# Tech stack — the owner\'s choice\n', `# Tech stack — the owner's choice\n${STACK_STUB_TEXT.split('\n')[2]}\n`), 'the stub line back: stub wins');
});

test('the hash: whitespace does not change it, a choice does', () => {
  const lines = PARTS.trim().split('\n');
  const h = stackHash(lines);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(stackHash(lines.map((l) => `  ${l.replace(/ /g, '   ')}\t`)), h, 'spaces and tabs inside and around');
  assert.equal(stackHash(['', ...lines, '', '']), h, 'empty lines');
  assert.notEqual(stackHash(lines.map((l) => l.replace('Postgres —', 'MySQL —'))), h, 'a changed choice');
  assert.notEqual(stackHash([...lines].reverse()), h, 'the order counts');
  // the file: blank lines and spacing in ## Parts keep it ok; a comment is not a part
  const r = repo(path.join(tmp(), 'hash'));
  write(path.join(r, STACK_FILE), approvedText().replace('## Parts\n', '## Parts\n\n<!-- a note -->\n').replace('- database: Postgres', '-   database:  Postgres'));
  assert.equal(stackState(r), 'ok');
});

test('stackWhat: words for every state', () => {
  const all: StackState[] = ['missing', 'stub', 'unapproved', 'changed', 'ok'];
  const words = all.map(stackWhat);
  assert.equal(new Set(words).size, all.length);
  assert.equal(stackWhat('ok'), 'approved by the owner');
  assert.match(stackWhat('changed'), /changed after the owner approved it/);
  assert.match(stackWhat('unapproved'), /not said yes/);
});

// ── the step ────────────────────────────────────────────────────────────────

const ROADMAP = (...titles: string[]): string =>
  `# Roadmap\n\n## Phases\n\n${titles.map((t, i) => `- [ ] **Phase ${i + 1}: ${t}**`).join('\n')}\n\n## Phase Details\n\n${titles.map((t, i) => `### Phase ${i + 1}: ${t}\n**Goal:** g\n`).join('\n')}`;

test('stackStep: open only for Foundation, no code, not ok, nothing executed — each flipped', () => {
  const main = repo(path.join(tmp(), 'step'));
  write(path.join(main, '.planning/ROADMAP.md'), ROADMAP('Foundation', 'Catalog'));
  const pd = path.join(main, '.planning/phases/01-foundation');
  write(path.join(pd, '01-CONTEXT.md'), '');
  const open = (n = '1', p = pd): boolean => stackStep(main, p, n, main).open;
  assert.equal(open(), true, 'all four hold (a CONTEXT.md does not close it)');
  assert.equal(stackStep(main, pd, '1', main).state, 'missing');
  assert.equal(open('01'), true, 'a padded phase number');
  assert.equal(stackStep(main, '', '1', main).open, true, 'no phase folder yet');
  // 1. not a Foundation title
  assert.equal(open('2', path.join(main, '.planning/phases/02-catalog')), false, 'another phase');
  assert.equal(open('3'), false, 'a phase not on the roadmap');
  // 2. the main checkout has code
  write(path.join(main, 'package.json'), '{}\n');
  assert.equal(open(), false, 'a repo with code');
  rmSync(path.join(main, 'package.json'));
  // 3. the stack is ok (only ok closes it)
  for (const [text, want] of [
    [STACK_STUB_TEXT, true],
    [filled(), true],
    [approvedText().replace('Postgres — SQL', 'MySQL — SQL'), true],
    [approvedText(), false],
  ] as const) {
    write(path.join(main, STACK_FILE), text);
    assert.equal(open(), want, `${stackState(main)}`);
  }
  rmSync(path.join(main, STACK_FILE));
  // 4. something ran
  write(path.join(pd, '01-01-SUMMARY.md'), '');
  assert.equal(open(), false, 'a SUMMARY: nothing to ask any more');
  rmSync(path.join(pd, '01-01-SUMMARY.md'));
  assert.equal(open(), true);
  // a title that names the phase counts; a roadmap without one has no step
  write(path.join(main, '.planning/ROADMAP.md'), ROADMAP('Project foundations', 'Catalog'));
  assert.equal(open(), true, '"Project foundations"');
  write(path.join(main, '.planning/ROADMAP.md'), ROADMAP('Setup', 'Catalog'));
  assert.equal(open(), false, 'no Foundation phase');
  rmSync(path.join(main, '.planning/ROADMAP.md'));
  assert.equal(open(), false, 'no roadmap');
});

test('stackCarry: the approved stack reaches CONTEXT.md before the plan — each condition flipped', () => {
  const main = repo(path.join(tmp(), 'carry'));
  write(path.join(main, '.planning/ROADMAP.md'), ROADMAP('Foundation', 'Catalog'));
  const pd = path.join(main, '.planning/phases/01-foundation');
  write(path.join(main, STACK_FILE), approvedText());
  const hash = stackParse(approvedText()).partsHash;
  const line = `Stack: ${STACK_FILE} @ ${hash.slice(0, 12)}`;
  assert.equal(stackContextLine(hash), line, 'the line: the file and the first 12 characters of hash:');
  const none = { applies: false, open: false, why: '', line: '' };
  const quiet = { applies: true, open: false, why: '', line };
  const c = (n = '1', p = pd, P = '01'): ReturnType<typeof stackCarry> => stackCarry(main, p, n, P, main);
  assert.deepEqual(c(), quiet, 'no CONTEXT.md yet: discuss names the file, no step');
  write(path.join(pd, '01-CONTEXT.md'), '# Context\n\n## Decisions\n\n- D-1: a decision\n');
  assert.equal(c().open, true, 'a CONTEXT.md that does not name the choice file');
  assert.equal(c().why, `01-CONTEXT.md does not name ${STACK_FILE}: the owner's approved stack is not in its locked decisions`);
  assert.equal(c('01').open, true, 'a padded phase number');
  // the stack is not ok: the stack step's own business (stackStep), never this one
  write(path.join(main, STACK_FILE), filled());
  assert.deepEqual(c(), none, 'not approved');
  write(path.join(main, STACK_FILE), approvedText());
  // not a Foundation phase
  assert.equal(c('2', path.join(main, '.planning/phases/02-catalog'), '02').applies, false, 'another phase');
  // a repo with code
  write(path.join(main, 'package.json'), '{}\n');
  assert.deepEqual(c(), none, 'a repo with code');
  rmSync(path.join(main, 'package.json'));
  // CONTEXT.md names the file but not the approval: open
  write(path.join(pd, '01-CONTEXT.md'), `# Context\n\n## Decisions\n\n- D-1: the stack is ${STACK_FILE} (locked)\n`);
  assert.equal(c().open, true, 'named, no hash: open');
  assert.equal(c().why, `01-CONTEXT.md names ${STACK_FILE} but not the approval it was written from (no "${line}" line)`);
  // the current hash (12 characters, or more): closed
  write(path.join(pd, '01-CONTEXT.md'), `# Context\n\n- D-1: ${line}\n`);
  assert.deepEqual(c(), quiet, 'the current hash: closed');
  write(path.join(pd, '01-CONTEXT.md'), `# Context\n\n- D-1: Stack: ${STACK_FILE} @ ${hash}\n`);
  assert.deepEqual(c(), quiet, 'the full hash: closed');
  write(path.join(pd, '01-CONTEXT.md'), `# Context\n\n- D-1: Stack: ${STACK_FILE} @ ${hash.slice(0, 11)}\n`);
  assert.equal(c().open, true, 'fewer than 12 characters: not the approval');
  write(path.join(pd, '01-CONTEXT.md'), `# Context\n\n- D-1: Stack: ${STACK_FILE}\n\n${hash}\n`);
  assert.equal(c().open, true, 'the hash on another line than the file: not the approval');
  // an older approval: open
  write(path.join(pd, '01-CONTEXT.md'), `# Context\n\n- D-1: Stack: ${STACK_FILE} @ ${'0'.repeat(12)}\n`);
  assert.equal(c().open, true, 'an older hash: open');
  assert.equal(c().why, `01-CONTEXT.md names an older approval of ${STACK_FILE}: the owner approved the stack again after it was written`);
  write(path.join(pd, '01-CONTEXT.md'), '# Context\n');
  assert.equal(c().open, true);
  // a plan exists: never opened
  write(path.join(pd, '01-01-PLAN.md'), '# plan\n');
  assert.deepEqual(c(), quiet, 'a plan: never');
});

test('roadmapFoundationPhase: the unticked Foundation phase', () => {
  assert.equal(roadmapFoundationPhase(ROADMAP('Foundation', 'Catalog')), '1');
  assert.equal(roadmapFoundationPhase(ROADMAP('Foundation', 'Catalog').replace('- [ ] **Phase 1', '- [x] **Phase 1')), '');
  assert.equal(roadmapFoundationPhase(ROADMAP('Catalog')), '');
});

// ── the rules paragraph ─────────────────────────────────────────────────────

test('the rules: the stack paragraph only with Foundation reserved, before a roadmap; the sizes', () => {
  assert.ok(reservedRules(['Foundation']).includes(RULES_STACK));
  assert.ok(reservedRules(['Foundation', 'Design system']).endsWith(RULES_STACK), 'after the reserved-phases paragraph');
  assert.ok(!reservedRules(['Design system']).includes('Tech stack:'), 'a repo with code: no Foundation, no paragraph');
  assert.ok(!rulesText('on').includes('Tech stack:'));
  for (const w of ['`gsdt-stack init`', '`.planning/STACK-CHOICE.md`', '`gsdt-stack approve`', "owner's yes", 'Key Decisions', 'never\nthe decision']) assert.ok(RULES_STACK.includes(w), w);
  assert.ok(Buffer.byteLength(RULES_STACK) < 600, `${Buffer.byteLength(RULES_STACK)} bytes: keep it short`);

  const r = repo(path.join(tmp(), 'rules'), 'providers = claude\n');
  assert.ok(rulesFor(r, true).text.includes('\nTech stack: the research'), 'an empty repo, no roadmap: the paragraph');
  const longest = Buffer.byteLength(rulesFor(r, true).text);
  assert.ok(longest < 8000, `the longest hook output: ${longest} bytes`);
  write(path.join(r, '.planning/ROADMAP.md'), ROADMAP('Foundation'));
  assert.ok(!rulesFor(r, true).text.includes('Tech stack:'), 'with a roadmap the paragraph is gone');
  const code = repo(path.join(tmp(), 'rules-code'), 'providers = claude\n');
  write(path.join(code, 'package.json'), '{}\n');
  assert.ok(!rulesFor(code, true).text.includes('Tech stack:'), 'a repo with code: no paragraph');
});
