// src/reserved.ts — the phases a new project's roadmap starts with: which ones are reserved
// (an empty repo, screens, a filled DESIGN.md), the roadmap check, and the rules paragraph that
// tells the planning session. Run: node --test tests/ts/p15-reserved.test.ts
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { rulesFor } from '../../src/commands/rules.ts';
import { reservedRules, rulesText } from '../../src/provider.ts';
import { RULES_SOURCES } from '../../src/rules-text.ts';
import { repoHasCode, reservedList, reservedPhases, reservedProblems, roadmapPhaseTitles } from '../../src/reserved.ts';
import { repo, tmp, write } from './helpers.ts';

const fresh = (name: string, conf = 'providers = claude\n'): string => repo(path.join(tmp(), name), conf);

test('an empty repo with screens: Foundation, then Design system', () => {
  const r = fresh('empty');
  write(path.join(r, 'README.md'), '# x\n');
  write(path.join(r, 'scripts/gsdt-finish.sh'), '#!/bin/sh\n'); // the toolkit's own shims are not code
  assert.equal(repoHasCode(r), false);
  assert.deepEqual(reservedPhases(r), ['Foundation', 'Design system']);
  assert.equal(reservedList(reservedPhases(r)), 'phase 1 "Foundation" and phase 2 "Design system"');
});

test('a repo that already has a project gets no Foundation', () => {
  const pkg = fresh('pkg');
  write(path.join(pkg, 'package.json'), '{}\n');
  assert.equal(repoHasCode(pkg), true);
  assert.deepEqual(reservedPhases(pkg), ['Design system']);

  const code = fresh('code');
  write(path.join(code, 'src/app/main.py'), 'print(1)\n');
  assert.deepEqual(reservedPhases(code), ['Design system']);

  // generated and vendored folders are not the project's code, and neither is anything too deep
  const skipped = fresh('skipped');
  write(path.join(skipped, 'node_modules/x/index.js'), '\n');
  write(path.join(skipped, '.claude/hooks/h.js'), '\n');
  write(path.join(skipped, 'a/b/c/d/deep.ts'), '\n');
  assert.equal(repoHasCode(skipped), false);
});

test('no screens, or a filled design system: no Design system phase', () => {
  assert.deepEqual(reservedPhases(fresh('noui', 'providers = claude\nui_gates = off\n')), ['Foundation']);

  const filled = fresh('filled');
  write(path.join(filled, 'package.json'), '{}\n');
  write(path.join(filled, '.planning/design/DESIGN.md'), '# Design system\n\n## Tokens\n\nfilled\n');
  assert.deepEqual(reservedPhases(filled), []);

  const stub = fresh('stub');
  write(path.join(stub, '.planning/design/DESIGN.md'), '# Design system\n\n<!-- gsd:design-stub — delete this line -->\n');
  assert.deepEqual(reservedPhases(stub), ['Foundation', 'Design system']);
});

const ROADMAP = (...titles: string[]): string => `# Roadmap\n\n## Phases\n\n${titles.map((t, i) => `- [ ] **Phase ${i + 1}: ${t}**`).join('\n')}\n\n## Phase Details\n\n${titles.map((t, i) => `### Phase ${i + 1}: ${t}\n**Goal:** g\n`).join('\n')}\n## Backlog\n\n### Phase 999.1: an idea\n`;

test('the roadmap check: each reserved phase in its place', () => {
  const both = ['Foundation', 'Design system'];
  assert.deepEqual(roadmapPhaseTitles(ROADMAP('Foundation', 'Catalog')), [
    { n: '1', title: 'Foundation' },
    { n: '2', title: 'Catalog' },
  ]);
  assert.deepEqual(reservedProblems(ROADMAP('Foundation', 'Design system', 'Catalog'), both), []);
  assert.deepEqual(reservedProblems(ROADMAP('Project Foundation', 'Design System & Tokens', 'Catalog'), both), [], 'a longer title that names the phase counts');
  assert.deepEqual(reservedProblems(ROADMAP('Catalog', 'Cart'), both), ['phase 1 should be "Foundation" — it is "Catalog"', 'phase 2 should be "Design system" — it is "Cart"']);
  assert.deepEqual(reservedProblems(ROADMAP('Design system', 'Foundation'), both), ['phase 1 should be "Foundation" — it is "Design system"', 'phase 2 should be "Design system" — it is "Foundation"'], 'the order counts');
  assert.deepEqual(reservedProblems(ROADMAP('Foundation'), both), ['phase 2 should be "Design system" — the roadmap has no such phase'], 'a backlog phase is not phase 2');
  assert.deepEqual(reservedProblems(ROADMAP('Design system', 'Catalog'), ['Design system']), []);
  assert.deepEqual(reservedProblems(ROADMAP('Catalog'), []), [], 'nothing reserved, nothing to check');
});

test('the rules paragraph: only for the reserved phases, and only before a roadmap exists', () => {
  assert.equal(reservedRules([]), '');
  assert.equal(rulesText('on', false, []), rulesText('on'));
  const both = reservedRules(['Foundation', 'Design system']);
  assert.ok(both.includes('the roadmap starts with phase 1 "Foundation" and phase 2 "Design system"'));
  assert.ok(both.includes('"Foundation" = ') && both.includes('"Design system" ('));
  const design = reservedRules(['Design system']);
  assert.ok(design.includes('the roadmap starts with phase 1 "Design system"') && !design.includes('"Foundation" = '));
  assert.ok(rulesText('on', false, ['Foundation']).includes(reservedRules(['Foundation'])));

  const r = fresh('rules');
  assert.ok(rulesFor(r, true).text.includes('New project: the roadmap starts with phase 1 "Foundation" and phase 2 "Design system"'));
  write(path.join(r, '.planning/ROADMAP.md'), ROADMAP('Catalog'));
  assert.ok(!rulesFor(r, true).text.includes('New project:'), 'with a roadmap the paragraph is gone');
  // Claude Code cuts a hook output over ~10 KB to a file: the longest form must stay well under it
  assert.ok(Buffer.byteLength(rulesFor(fresh('size'), true).text) < 8000);
});

test('the source-documents paragraph: only before a roadmap exists, with or without reserved phases', () => {
  assert.ok(rulesText('on', false, [], true).includes(RULES_SOURCES));
  assert.ok(!rulesText('on', false, []).includes('Source documents'));
  assert.ok(!rulesText('on').includes('Source documents'));

  const r = fresh('sources');
  const text = rulesFor(r, true).text;
  assert.ok(text.includes('Source documents (') && text.includes('`docs/BRIEF.md`'));
  write(path.join(r, '.planning/ROADMAP.md'), ROADMAP('Catalog'));
  assert.ok(!rulesFor(r, true).text.includes('Source documents'), 'with a roadmap the paragraph is gone');

  // code (no Foundation) and no screens (no Design system): no reserved phase, still the paragraph
  const none = fresh('sources-none', 'providers = claude\nui_gates = off\n');
  write(path.join(none, 'package.json'), '{}\n');
  assert.deepEqual(reservedPhases(none), []);
  const t = rulesFor(none, true).text;
  assert.ok(t.includes('Source documents (') && !t.includes('New project:'));
});
