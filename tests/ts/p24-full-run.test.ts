// Full test runs are counted: src/full-run.ts behind `gsdt-worktree-guard --global --full-run`
// (docs/plan-full-runs.md). Made-up session records and throwaway repos; the real ~/.claude is never read.
// Run: node --test tests/ts/p24-full-run.test.ts
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ownerYes } from '../../src/full-run.ts';
import { tmp } from './helpers.ts';

// ── the owner's yes, told by its source ─────────────────────────────────────

const T0 = Date.parse('2026-01-05T10:00:00.000Z');
const at = (min: number): string => new Date(T0 + min * 60000).toISOString();
type Line = Record<string, unknown>;
const said = (min: number, text: unknown, more: Line): Line => ({ type: 'user', isSidechain: false, uuid: `u${min}`, timestamp: at(min), message: { role: 'user', content: text }, ...more });
const queued = (min: number, prompt: unknown, origin: string, more: Line = {}): Line => ({
  type: 'attachment', isSidechain: false, uuid: `q${min}`, timestamp: at(min),
  attachment: { type: 'queued_command', prompt, commandMode: 'prompt', origin: { kind: origin }, timestamp: at(min), ...more },
});
const record = (...lines: (Line | string)[]): string => {
  const f = path.join(tmp(), 'session.jsonl');
  writeFileSync(f, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  return f;
};
const human = { kind: 'human' };
const yes = (...lines: (Line | string)[]): boolean => ownerYes(record(...lines), T0) !== '';

test('a yes: typed, queued, or typed while the agent worked', () => {
  assert.ok(yes(said(1, 'full run ok', { origin: human, promptSource: 'typed' })));
  assert.ok(yes(said(1, 'full run ok', { origin: human, promptSource: 'queued' })));
  assert.ok(yes(said(1, [{ type: 'text', text: 'full run ok' }], { origin: human, promptSource: 'typed' })));
  assert.ok(yes(queued(1, 'full run ok', 'human')));
  assert.ok(yes('not json, full run ok', said(1, ' full run ok\n', { origin: human, promptSource: 'typed' })), 'a broken line is passed over');
});

test('no yes: the same words from anybody else', () => {
  const w = 'full run ok';
  for (const [why, line] of [
    ['another session', said(1, w, { origin: { kind: 'peer' }, promptSource: 'system', isMeta: true })],
    ['another session, with a false promptSource', said(1, w, { origin: { kind: 'peer' }, promptSource: 'typed' })],
    ['the news of a task', said(1, w, { origin: { kind: 'task-notification' }, promptSource: 'system' })],
    ['a program', said(1, w, { promptSource: 'sdk' })],
    ['a program that says human', said(1, w, { origin: human, promptSource: 'sdk' })],
    ['human without a promptSource: a first prompt given by a program', said(1, w, { origin: human })],
    ['an accepted suggestion', said(1, w, { origin: human, promptSource: 'suggestion_accepted' })],
    ['no source at all', said(1, w, {})],
    ['the coordinator of a helper', said(1, w, { origin: { kind: 'coordinator' }, isSidechain: true, isMeta: true })],
    ['a helper\'s own record', said(1, w, { origin: human, promptSource: 'typed', isSidechain: true })],
    ['queued by another session', queued(1, w, 'peer', { isMeta: true })],
    ['queued news of a task', queued(1, w, 'task-notification', { commandMode: 'task-notification' })],
    ['queued, source not known', queued(1, w, 'unclassified')],
    ['the agent itself', { type: 'assistant', timestamp: at(1), uuid: 'a', origin: human, promptSource: 'typed', message: { role: 'assistant', content: [{ type: 'text', text: w }] } }],
    ['the output of a command', said(1, [{ type: 'tool_result', tool_use_id: 't', content: w }], {})],
    ['the output of a command, marked as a person\'s', said(1, [{ type: 'tool_result', tool_use_id: 't', content: w }], { origin: human, promptSource: 'typed' })],
  ] as [string, Line][]) assert.ok(!yes(line), why);
});

test('no yes: other words, too early, or a record that cannot be read', () => {
  const typed = { origin: human, promptSource: 'typed' };
  for (const t of ['full run ok?', 'is a full run ok', 'full run ok but later', 'no full run ok', 'ok', '"full run ok"']) assert.ok(!yes(said(1, t, typed)), t);
  assert.ok(!yes(said(1, [{ type: 'text', text: 'full run ok' }, { type: 'text', text: 'not yet' }], typed)));
  assert.ok(!yes(said(-1, 'full run ok', typed)), 'before the refusal');
  assert.ok(!yes(said(0, 'full run ok', typed)), 'not later than the refusal');
  assert.ok(!yes({ ...said(1, 'full run ok', typed), timestamp: undefined }), 'no time');
  assert.equal(ownerYes(path.join(tmp(), 'none.jsonl'), T0), '');
  assert.equal(ownerYes(tmp(), T0), '', 'a folder');
  assert.equal(ownerYes('', T0), '');
});
