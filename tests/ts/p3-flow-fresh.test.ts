// A fresh Codex session for each new flow step (src/flow-fresh.ts): freshNeed with each condition
// flipped, the mod's numbers, the Codex log reads, the settings, and what gsdt-flow-next prints with
// and without a launch record (byte-identical without). The launcher itself: tests/ts/p6-start.test.ts.
// Every note and record lives in a throwaway XDG_CONFIG_HOME.
// Run: node --test tests/ts/p3-flow-fresh.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { register as registerClaudeMod } from '../../mods/gsdt-flow-fresh/hooks/register.ts';
import { flowNext } from '../../src/commands/flow-next.ts';
import { FRESH_MIN, KEEP_CONTEXT_STEPS, codexContext, freshNeed, freshRestart, freshSettings, lastFresh, readRecord, recordPath, removeRecord, worktreeNotes, writeRecord } from '../../src/flow-fresh.ts';
import type { FreshInput, LaunchRecord } from '../../src/flow-fresh.ts';
import type { SessionNote } from '../../src/sessions.ts';
import { sessionsDir } from '../../src/sessions.ts';
import { PKG, repo, sh, tmp, write } from './helpers.ts';

test('the mod and this file agree: the steps that keep the context, and the size', () => {
  const mod = readFileSync(path.join(PKG, 'mods/gsdt-flow-fresh/hooks/register.ts'), 'utf8');
  const set = /const KEEP_CONTEXT_STEPS = new Set\(\[([^\]]*)\]\)/.exec(mod)?.[1] ?? '';
  assert.deepEqual([...set.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(), [...KEEP_CONTEXT_STEPS].sort());
  const min = /const MIN_TOKENS = ([0-9_]+)/.exec(mod)?.[1] ?? '';
  assert.equal(Number(min.replace(/_/g, '')), FRESH_MIN);
});

test('the mod loads: a helper that takes $ is declared at the top of the file', () => {
  // Claude Code refuses the whole module when `$` is passed to a function that
  // is not a top-level declaration (a nested one does not count).
  const mod = readFileSync(path.join(PKG, 'mods/gsdt-flow-fresh/hooks/register.ts'), 'utf8');
  const nested = mod.split('\n').filter((l) => /^\s+(?:async\s+)?function\s+\w+\s*\(\s*\$/.test(l));
  assert.deepEqual(nested, []);
});

function claudeMod({ surfaces = ['terminal'], model = 'opus' } = {}) {
  const hooks = new Map();
  const commands: { command: string; args?: string }[] = [];
  const scheduled: (() => Promise<void>)[] = [];
  let id = 'first';
  let cwd = '/work/phase-one';
  registerClaudeMod((event, matcher, callback) => {
    hooks.set(callback ? `${event}:${matcher.tool}` : event, callback ?? matcher);
  });
  const $ = {
    session: {
      id: async () => id,
      cwd: async () => cwd,
      surfaces: async () => surfaces,
      model: async () => model,
      usage: async () => ({ context: { tokens: 150_000 } }),
    },
    vcs: {
      detect: async ({ path }: { path: string }) => {
        const root = /^\/work\/phase-(?:one|two)(?=\/|$)/.exec(path)?.[0];
        return root ? { root, mainRoot: '/work/main' } : null;
      },
    },
    env: { get: async () => undefined },
    clock: { after: (_delay: number, callback: () => Promise<void>) => scheduled.push(callback) },
    ui: { toast: () => {} },
    command: {
      run: async (command: { command: string; args?: string }) => {
        commands.push(command);
        if (command.command === 'clear') await end();
      },
    },
  };
  const pass = async (event: unknown) => event;
  async function end() {
    await hooks.get('session.end')($, { reason: 'clear', sessionId: id }, pass);
    id += '-cleared';
  }
  return {
    commands,
    scheduled,
    end,
    setSession: (nextId: string) => { id = nextId; },
    setCwd: (nextCwd: string) => { cwd = nextCwd; },
    prompt: (name = 'gsdt-flow', result = {}) =>
      hooks.get('prompt.submit')($, { command: { name } }, async () => result),
    skill: (result = {}, agentId?: string) =>
      hooks.get('tool.run:Skill')($, { skill: 'gsdt-flow', agentId }, async () => result),
    bash: (step: string, command = 'gsdt-flow-next 1 --auto', stdout = `step=${step}\n`) =>
      hooks.get('tool.run:Bash')($, { command }, async () => ({ result: { stdout } })),
    turn: () => hooks.get('turn.complete')($, { reason: 'answer' }, pass),
    agent: (fields = {}) =>
      hooks.get('agent.spawn')($, { tool_use_id: 'toolu_test', background: true, ...fields }, pass),
    remoteAgent: () =>
      hooks.get('tool.run:Agent')($, { tool_use_id: 'toolu_remote', isolation: 'remote' },
        () => hooks.get('agent.spawn')($, { tool_use_id: 'toolu_remote', background: true }, pass)),
  };
}

test('Claude mod: flow entry, per-session gating, and reset on actual session end', async () => {
  const mod = claudeMod();
  await mod.prompt('gsdt-flow', { drop: 'blocked' });
  await mod.skill({ deny: 'blocked' });
  await mod.skill({ isError: true });
  await mod.skill({}, 'helper');
  await mod.bash('discuss');
  assert.equal((await mod.bash('plan')).isEnd, undefined);

  await mod.prompt('toolkit:gsdt-flow');
  await mod.bash('discuss');
  mod.setSession('other');
  await mod.bash('discuss');
  assert.equal((await mod.bash('plan')).isEnd, undefined);
  mod.setSession('first');
  assert.equal((await mod.bash('plan')).isEnd, true);
  await mod.end();
  await mod.turn();
  assert.equal(mod.scheduled.length, 0);
  await mod.bash('discuss');
  assert.equal((await mod.bash('plan')).isEnd, undefined);

  await mod.skill();
  assert.equal((await mod.bash('plan')).isEnd, undefined);
  assert.equal((await mod.bash('execute')).isEnd, true);
});

test('Claude mod: only local flow commands restart, and redirects stay out of the skill arguments', async () => {
  const mod = claudeMod();
  await mod.prompt();
  const local = 'gsdt-flow-next 1.2 --no-ui --auto';
  await mod.bash('discuss', local);
  for (const check of [
    `cd /other && ${local}`,
    `${local} --repo /other`,
    `${local} --all`,
    `${local} --json`,
    `${local} --checkpoint`,
    `echo '${local}'`,
  ]) assert.equal((await mod.bash('plan', check)).isEnd, undefined, check);

  assert.equal((await mod.bash('plan', `${local} 2>/dev/null`)).isEnd, true);
  await mod.turn();
  assert.equal(mod.scheduled.length, 1);
  await mod.scheduled.shift()?.();
  assert.deepEqual(mod.commands, [
    { command: 'clear' },
    { command: 'gsdt-flow', args: '1.2 --no-ui --auto' },
  ]);

  // The plugin's own restart works even if its prompt hook is skipped.
  assert.equal((await mod.bash('plan', local)).isEnd, undefined);
  assert.equal((await mod.bash('execute', `${local} 2>&1`)).isEnd, true);
});

// Claude nearly always joins the lookup with other commands (109 of 110 real ones), so these shapes must count.
const JOINED = [
  'gsdt-flow-next 1 --auto; echo "=== RULES"; gsdt-rules step study',
  'gsdt-flow-next 1 --auto 2>/dev/null; echo done',
  'gsdt-flow-next 1 --auto 2>&1 | head -4 | cut -c1-400',
  'git status --short | head; gsdt-flow-next 1 --auto | cut -c1-700',
  'git log --oneline -1 && gsdt-flow-next 1 --auto',
  'git add a\ngit status --short\ngsdt-flow-next 1 --auto\nls',
  `git commit -qm "docs: it's done; next\n\nCo-Authored-By: X <x@example.com>" && gsdt-flow-next 1 --auto | cut -c1-700`,
  `python3 - <<'EOF'\ns = "it's one quote; (\nEOF\ngsdt-flow-next 1 --auto`,
  `git commit -m "$(cat <<'EOF'\nIt's a "text\nEOF\n)"; gsdt-flow-next 1 --auto`,
  `ls # don't stop\ngsdt-flow-next 1 --auto`,
  'cd /work/phase-one && gsdt-flow-next 1 --auto',
  'cd "/work/phase-one/src"; gsdt-flow-next 1 --auto',
];

test('Claude mod: a lookup joined with other commands still restarts the next step', async () => {
  for (const command of JOINED) {
    const mod = claudeMod();
    await mod.prompt();
    await mod.bash('study', command);
    assert.equal((await mod.bash('draft', command)).isEnd, true, command);
    await mod.turn();
    await mod.scheduled.shift()?.();
    assert.deepEqual(mod.commands, [{ command: 'clear' }, { command: 'gsdt-flow', args: '1 --auto' }], command);
  }
});

test('Claude mod: a joined command that is not a local lookup leaves the turn alone', async () => {
  for (const command of [
    'cd /work/phase-two && gsdt-flow-next 1 --auto',
    'cd "$OTHER"; gsdt-flow-next 1 --auto',
    'cd ../phase-two; gsdt-flow-next 1 --auto',
    'pushd /work/phase-two; gsdt-flow-next 1 --auto',
    'git status; gsdt-flow-next 1 --auto --repo /other | head',
    '(cd /other; gsdt-flow-next 1 --auto)',
    'X=$(true; gsdt-flow-next 1 --auto); echo "$X"',
    'echo "a; gsdt-flow-next 1 --auto; b"',
    `cat > notes <<'EOF'\ngsdt-flow-next 1 --auto\nEOF\necho ok`,
    'true # ; gsdt-flow-next 1 --auto',
    'gsdt-flow-next 1 --auto; echo "open',
    'gsdt-flow-next 1 --checkpoint; echo x',
  ]) {
    const mod = claudeMod();
    await mod.prompt();
    await mod.bash('study');
    assert.equal((await mod.bash('draft', command)).isEnd, undefined, command);
  }
});

test('Claude mod: with several lookups in one command the step is the --auto one', async () => {
  const mod = claudeMod();
  await mod.prompt();
  await mod.bash('study');
  // the checkpoint prints a step= line of its own; a file shown later may hold one too
  const both = 'gsdt-flow-next 1 --reviewer; gsdt-flow-next 1 --checkpoint; echo ---; gsdt-flow-next 1 --auto; cat notes';
  assert.equal((await mod.bash('', both, 'reviewer=x\nstep=draft\n---\nstep=study\nstep=plan\n')).isEnd, undefined);
  assert.equal((await mod.bash('', both, 'reviewer=x\nstep=study\n---\nstep=draft\nstep=study\n')).isEnd, true);
});

test('Claude mod: a bare lookup or queued restart cannot move to a different worktree', async () => {
  const mod = claudeMod();
  await mod.prompt();
  await mod.bash('discuss');

  mod.setCwd('/work/phase-two');
  assert.equal((await mod.bash('plan')).isEnd, undefined, 'even linked copies of the same repo differ');

  mod.setCwd('/work/phase-one/src');
  assert.equal((await mod.bash('plan')).isEnd, true, 'subfolders of the original worktree work');
  await mod.turn();
  assert.equal(mod.scheduled.length, 1);

  mod.setCwd('/work/phase-two');
  await mod.scheduled.shift()?.();
  assert.deepEqual(mod.commands, []);
});

test('Claude mod: manual lookups in a flow session never restart, including execute on Fable', async () => {
  const mod = claudeMod({ model: 'fable' });
  await mod.prompt();
  await mod.bash('discuss');
  assert.equal((await mod.bash('plan', 'gsdt-flow-next 1 --ui')).isEnd, undefined);
  assert.equal((await mod.bash('execute', 'gsdt-flow-next 1 --ui')).isEnd, undefined);
  await mod.turn();
  assert.deepEqual(mod.scheduled, []);
});

test('Claude mod: a headless flow continues the turn and foregrounds ordinary step helpers', async () => {
  const mod = claudeMod({ surfaces: [], model: 'fable' });
  assert.equal((await mod.agent()).background, true);
  await mod.prompt();
  assert.equal((await mod.agent()).background, true, 'no phase step yet');
  await mod.bash('plan');
  assert.equal((await mod.agent()).background, false);
  assert.equal((await mod.remoteAgent()).background, true);
  for (const unrelated of [
    { tool_use_id: '', fork: true },
    { isTeammate: true },
    { workflow: { runId: 'wf_x', agentIndex: 1 } },
    { resume: { agentId: 'helper' } },
  ]) assert.equal((await mod.agent(unrelated)).background, true);
  assert.equal((await mod.bash('execute')).isEnd, undefined);
  await mod.turn();
  assert.equal(mod.scheduled.length, 0);
  await mod.bash('done');
  assert.equal((await mod.agent()).background, true);

  const interactive = claudeMod();
  await interactive.prompt();
  await interactive.bash('plan');
  assert.equal((await interactive.agent()).background, true);
});

test('freshNeed: each condition flipped', () => {
  const base: FreshInput = { step: 'plan', startStep: 'discuss', tokens: 150_000, min: 100_000, off: false, execModel: '', model: 'gpt-a' };
  const f = (o: Partial<FreshInput>) => freshNeed({ ...base, ...o });
  assert.deepEqual(f({}), { fresh: true, model: 'gpt-a' }, 'a new step in a big context: the model it is on');
  assert.equal(f({ off: true }).fresh, false, 'off');
  assert.equal(f({ step: 'discuss' }).fresh, false, 'the step the session opened on');
  for (const s of KEEP_CONTEXT_STEPS) assert.equal(f({ step: s }).fresh, false, s);
  assert.equal(f({ tokens: 99_999 }).fresh, false, 'under the size');
  assert.equal(f({ tokens: 100_000 }).fresh, true, 'at the size');
  assert.equal(f({ step: '' }).fresh, false);
  // execute with an exec model: whatever the size, unless the session is on it already
  assert.deepEqual(f({ step: 'execute', tokens: 10, execModel: 'gpt-x' }), { fresh: true, model: 'gpt-x' });
  assert.deepEqual(f({ step: 'execute', tokens: 10, execModel: 'gpt-x', model: 'gpt-x' }), { fresh: false, model: 'gpt-x' });
  assert.deepEqual(f({ step: 'execute', execModel: 'gpt-x', model: 'gpt-x' }), { fresh: true, model: 'gpt-x' }, 'on it, but big');
  assert.deepEqual(f({ step: 'execute', tokens: 10 }), { fresh: false, model: 'gpt-a' }, 'no exec model: the size alone');
  assert.equal(f({ step: 'execute', tokens: 10, execModel: 'gpt-x', off: true }).fresh, false);
  assert.equal(f({ step: 'execute', startStep: 'execute', tokens: 10, execModel: 'gpt-x' }).fresh, false);
  // after execute the session stays on the model it is on (the exec model)
  assert.deepEqual(f({ step: 'verifier', execModel: 'gpt-x', model: 'gpt-x' }), { fresh: true, model: 'gpt-x' });
});

test('freshSettings: env wins over codex_exec_model; 0/off/default/bad = none', () => {
  const r = repo(undefined, 'base = develop\ncodex_exec_model = gpt-conf\n');
  assert.deepEqual(freshSettings(r, {}), { off: false, min: FRESH_MIN, execModel: 'gpt-conf' });
  assert.deepEqual(freshSettings(r, { GSDT_FLOW_FRESH: '0', GSDT_FLOW_FRESH_MIN: '5', GSD_CODEX_EXEC_MODEL: 'gpt-env' }), { off: true, min: 5, execModel: 'gpt-env' });
  assert.equal(freshSettings(r, { GSDT_FLOW_EXEC_MODEL: 'opus' }).execModel, 'gpt-conf', 'a model name there is the Claude mod\'s: never given to Codex');
  assert.equal(freshSettings(r, { GSD_CODEX_EXEC_MODEL: 'off' }).execModel, '');
  assert.equal(freshSettings(r, { GSDT_FLOW_EXEC_MODEL: '0' }).execModel, '');
  assert.equal(freshSettings(r, { GSDT_FLOW_EXEC_MODEL: 'off' }).execModel, '');
  assert.equal(freshSettings(r, { GSDT_FLOW_FRESH_MIN: 'lots' }).min, FRESH_MIN);
  for (const v of ['default', 'two words', '-m']) assert.equal(freshSettings(repo(undefined, `codex_exec_model = ${v}\n`), {}).execModel, '', v);
  assert.equal(freshSettings(repo(undefined, 'base = develop\n'), {}).execModel, '');
});

/** a Codex rollout log: a turn_context, a flow-next call + output, token counts */
function rollout(o: { tokens?: number; model?: string; flowOut?: string; typedAfter?: boolean; json?: boolean; pad?: number; real?: boolean; manual?: boolean; reviewerAfter?: boolean; after?: { cmd: string; out: string } } = {}): string {
  const L = (type: string, payload: unknown) => JSON.stringify({ timestamp: '2026-12-12T10:00:00Z', type, payload });
  const lines = [L('session_meta', { id: 's', cwd: '/x' }), L('turn_context', { model: o.model ?? 'gpt-a' })];
  lines.push(L('event_msg', { type: 'user_message', message: '$gsdt-flow 7' }));
  lines.push(L('event_msg', { type: 'token_count', info: null }));
  const command = o.manual ? 'gsdt-flow-next 7' : 'gsdt-flow-next 7 --auto';
  if (o.flowOut !== undefined && o.real) {
    // the shape a real codex-cli 0.177.3 log has: a custom tool call, the output in parts, one part JSON holding the text
    lines.push(L('response_item', { type: 'custom_tool_call', name: 'exec', call_id: 'c1', status: 'completed', input: `text(await tools.exec_command({cmd:"/usr/local/bin/${command}"}))\n` }));
    lines.push(L('response_item', { type: 'custom_tool_call_output', call_id: 'c1', output: [{ type: 'input_text', text: 'Script completed\nWall time 0.4 seconds\nOutput:\n' }, { type: 'input_text', text: JSON.stringify({ chunk_id: 'c41299', wall_time_seconds: 0.25, exit_code: 0, original_token_count: 20, output: o.flowOut }) }] }));
  } else if (o.flowOut !== undefined) {
    lines.push(L('response_item', { type: 'function_call', name: 'exec_command', call_id: 'c1', arguments: JSON.stringify({ cmd: command }) }));
    lines.push(L('response_item', { type: 'function_call_output', call_id: 'c1', output: o.flowOut }));
    // another command after it: not flow-next, does not count
    lines.push(L('response_item', { type: 'custom_tool_call', name: 'exec', call_id: 'c2', input: 'ls' }));
    lines.push(L('response_item', { type: 'custom_tool_call_output', call_id: 'c2', output: 'fresh=nope\n' }));
  }
  if (o.reviewerAfter) {
    // the reviewer diagnostic run after it (it never carries --auto): it must not hide the fresh= above
    lines.push(L('response_item', { type: 'function_call', name: 'exec_command', call_id: 'c3', arguments: JSON.stringify({ cmd: 'gsdt-flow-next 7 --reviewer' }) }));
    lines.push(L('response_item', { type: 'function_call_output', call_id: 'c3', output: 'reviewer=claude\nstate=ready\nwhy=signed in\n' }));
  }
  if (o.after) {
    lines.push(L('response_item', { type: 'function_call', name: 'exec_command', call_id: 'c4', arguments: JSON.stringify({ cmd: o.after.cmd }) }));
    lines.push(L('response_item', { type: 'function_call_output', call_id: 'c4', output: o.after.out }));
  }
  for (let i = 0; i < (o.pad ?? 0); i++) lines.push(L('response_item', { type: 'reasoning', text: 'x'.repeat(1000) }));
  lines.push(L('event_msg', { type: 'token_count', info: { total_token_usage: { input_tokens: 999_999 }, last_token_usage: { input_tokens: o.tokens ?? 19_403, cached_input_tokens: 0, output_tokens: 3 }, model_context_window: 258_400 } }));
  if (o.typedAfter) lines.push(L('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'wait, one more thing' }] }));
  // the context Codex adds itself is not the user typing
  lines.push(L('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>x</environment_context>' }] }));
  const f = `${tmp()}/rollout-1.jsonl`;
  writeFileSync(f, `${lines.join('\n')}\n`);
  return f;
}

test('the Codex log: the context size and model from its end; the last flow-next output and what was typed after it', () => {
  assert.deepEqual(codexContext(rollout({ tokens: 150_000, model: 'gpt-b' })), { tokens: 150_000, model: 'gpt-b' });
  assert.deepEqual(codexContext(rollout({ tokens: 7, pad: 1500 })), { tokens: 7, model: 'gpt-a' }, 'a turn_context more than a window up');
  assert.deepEqual(codexContext(`${tmp()}/none.jsonl`), { tokens: 0, model: '' });
  assert.equal(lastFresh(rollout({})), null, 'no flow-next in the log');
  assert.equal(lastFresh(rollout({ flowOut: 'step=plan\nrun=/gsd-plan-phase 7\n' })), null, 'no fresh= line');
  assert.equal(lastFresh(rollout({ flowOut: 'step=plan\nfresh=plan\n', manual: true })), null, 'manual output cannot hand off');
  assert.deepEqual(lastFresh(rollout({ flowOut: 'Output:\nstep=plan\nfresh=plan\nrun=x\n' })), { step: 'plan', model: '', typedAfter: false });
  assert.deepEqual(lastFresh(rollout({ flowOut: 'step=execute\nfresh=execute model=gpt-x\n' })), { step: 'execute', model: 'gpt-x', typedAfter: false });
  assert.deepEqual(lastFresh(rollout({ real: true, flowOut: 'step=plan\nfresh=plan model=gpt-x\nrun=/gsd-plan-phase 7\nstop=end your turn\n' })), { step: 'plan', model: 'gpt-x', typedAfter: false }, 'the shape of a real log: the model has no stray backslash');
  assert.equal(lastFresh(rollout({ real: true, flowOut: 'step=plan\nrun=/gsd-plan-phase 7\n' })), null, 'the real shape with no fresh= line');
  assert.deepEqual(lastFresh(rollout({ flowOut: 'step=plan\nfresh=plan\n', typedAfter: true }))?.typedAfter, true);
  assert.deepEqual(lastFresh(rollout({ flowOut: '{"phase":"7","step":"plan","fresh":"plan","fresh_model":"gpt-z"}\n' })), { step: 'plan', model: 'gpt-z', typedAfter: false });
  assert.deepEqual(lastFresh(rollout({ flowOut: 'step=plan\nfresh=plan\n', reviewerAfter: true })), { step: 'plan', model: '', typedAfter: false }, 'a --reviewer call after fresh= keeps the restart signal');
  assert.equal(lastFresh(rollout({ reviewerAfter: true })), null, 'a --reviewer call alone is no flow-next output');
  // the diagnostic is known by its answer, not by the words of the call
  assert.deepEqual(
    lastFresh(rollout({ flowOut: 'step=plan\nrun=x\n', after: { cmd: 'gsdt-flow-next 7 --auto  # after --reviewer', out: 'step=execute\nfresh=execute\nrun=/gsd-execute-phase 7\n' } })),
    { step: 'execute', model: '', typedAfter: false },
    'a next-step call whose text mentions --reviewer still counts',
  );
  assert.deepEqual(
    lastFresh(rollout({ flowOut: 'step=plan\nfresh=plan\n', after: { cmd: "gsdt-flow-next 7 '--reviewer'", out: 'reviewer=claude\nstate=not-ready\nwhy=signed out\n' } })),
    { step: 'plan', model: '', typedAfter: false },
    'a quoted --reviewer call never hides the fresh= before it',
  );
  // freshRestart: only stopped turns with a matching transcript marker
  const tr = rollout({ flowOut: 'step=plan\nfresh=plan\n' });
  const note = (state: SessionNote['state'], transcript = tr): SessionNote => ({ id: 'n', title: '', cwd: '/x', top: '/x', main: '/x', state, since: 1, updated: 1, last: '', transcript, pid: 0, provider: 'codex' });
  assert.deepEqual(freshRestart(note('idle')), { id: 'n', step: 'plan', model: '' });
  assert.deepEqual(freshRestart(note('waiting')), { id: 'n', step: 'plan', model: '' });
  assert.equal(freshRestart(note('working')), null);
  assert.equal(freshRestart(note('asking')), null);
  assert.equal(freshRestart(note('waiting', '')), null);
  assert.equal(freshRestart(note('waiting', rollout({ flowOut: 'step=plan\nfresh=plan\n', typedAfter: true }))), null);
});

test('the launch record: written, read, removed; the worktree notes', () => {
  const env: NodeJS.ProcessEnv = { XDG_CONFIG_HOME: `${tmp()}/config` };
  const wt = tmp();
  const rec: LaunchRecord = { worktree: wt, pid: process.pid, phase: '7', startStep: 'plan', min: 5, off: false, execModel: 'gpt-x', model: '', at: 1 };
  writeRecord(rec, env);
  assert.ok(recordPath(wt, env).startsWith(`${env.XDG_CONFIG_HOME}/gsd/flow-fresh/`));
  assert.deepEqual(readRecord(wt, env), rec);
  assert.deepEqual(readRecord(`${wt}/`, env), rec, 'the same worktree, written another way');
  removeRecord(wt, env);
  assert.equal(readRecord(wt, env), null);
  const dir = sessionsDir(env);
  mkdirSync(dir, { recursive: true });
  const put = (id: string, o: Partial<SessionNote>) => writeFileSync(`${dir}/${id}.json`, JSON.stringify({ id, title: '', cwd: wt, top: wt, main: wt, state: 'waiting', since: 10, updated: 10, last: '', transcript: '', pid: 0, provider: 'codex', ...o }));
  put('a', {});
  put('b', { updated: 5 });
  put('c', { provider: 'claude' });
  put('d', { cwd: tmp() });
  assert.deepEqual(worktreeNotes(wt, 10, env).map((n) => n.id), ['a']);
});

// ── gsdt-flow-next with a launch record ──────────────────────────────────────

const gitc = (cwd: string, ...a: string[]): string => sh(cwd, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a]);
function phase(files: Record<string, string>): string {
  const r = repo(undefined, 'base = develop\ninstall = none\n');
  gitc(r, 'checkout', '-q', '-b', 'phase-7-thing');
  write(path.join(r, '.planning/config.json'), '{"workflow":{"tdd_mode":true}}');
  for (const [f, c] of Object.entries(files)) write(path.join(r, '.planning/phases/07-thing', f), c);
  gitc(r, 'add', '-A');
  gitc(r, 'commit', '-q', '-m', 'c');
  return r;
}

test('gsdt-flow-next checks TDD on the current planning and execution commands', () => {
  const context = { '07-CONTEXT.md': '' };
  const plans = { ...context, '07-01-PLAN.md': '', '07-REVIEWS.md': '## Codex Review\n\nPassed\n' };
  for (const [step, files, command] of [
    ['plan', context, 'gsd-plan-phase'],
    ['execute', plans, 'gsd-execute-phase'],
  ] as const) {
    const r = phase(files);
    const config = path.join(r, '.planning/config.json');
    const args = ['7', '--repo', r, '--no-ui'];
    const env = { ...process.env, GSD_SKIP_GUARD: '' };
    write(config, '{"workflow":{"tdd_mode":false}}');
    for (const mode of [[], ['--auto']]) {
      const blocked = flowNext([...args, ...mode], env, r);
      assert.equal(blocked.rc, 2);
      assert.match(blocked.stderr, new RegExp(command + ' 7 requires workflow\\.tdd_mode: true'));
    }
    assert.equal(flowNext([...args, '--all'], env, r).rc, 0);
    write(config, '{"workflow":{"tdd_mode":true}}');
    const allowed = flowNext(args, env, r);
    assert.equal(allowed.rc, 0);
    assert.match(allowed.stdout, new RegExp(`^step=${step}\\n`));
  }
});

test('gsdt-flow-next: fresh= only with a live record, the caller\'s own note and a big context (or execute on another model); byte-identical otherwise', () => {
  const planR = phase({ '07-CONTEXT.md': '' });
  const execR = phase({ '07-CONTEXT.md': '', '07-01-PLAN.md': '', '07-REVIEWS.md': '## Claude Review\n\nok\n\n## Codex Review\n\nok\n' });
  const cfg = `${tmp()}/config`;
  const env: NodeJS.ProcessEnv = { XDG_CONFIG_HOME: cfg, CODEX_THREAD_ID: 'thread-1', PWD: undefined };
  const run = (r: string, more: string[] = [], auto = true) => flowNext(['7', '--repo', r, '--no-ui', ...(auto ? ['--auto'] : []), ...more], env, r);
  const note = (tr: string, id = 'thread-1') => {
    mkdirSync(sessionsDir(env), { recursive: true });
    writeFileSync(`${sessionsDir(env)}/${id}.json`, JSON.stringify({ id, title: '', cwd: '/x', top: '/x', main: '/x', state: 'working', since: 1, updated: 1, last: '', transcript: tr, pid: 0, provider: 'codex' }));
  };
  const record = (r: string, o: Partial<LaunchRecord> = {}) => writeRecord({ worktree: r, pid: process.pid, phase: '7', startStep: 'discuss', min: 100_000, off: false, execModel: '', model: '', at: 1, ...o }, env);

  const plain = run(planR);
  assert.match(plain.stdout, /^step=plan\n/);
  const same = (label: string, r = planR, more: string[] = []) => {
    const now = run(r, more);
    const before = (r === planR && more.length === 0) ? plain : null;
    if (before !== null) assert.deepEqual(now, before, label);
    assert.doesNotMatch(now.stdout, /fresh/, label);
  };
  // a big context, but no record yet
  note(rollout({ tokens: 150_000 }));
  same('no record');
  record(planR, { pid: 2147483646 });
  same('the launcher is gone');
  record(planR);
  const big = run(planR);
  assert.equal(big.rc, 0);
  const lines = big.stdout.split('\n');
  assert.deepEqual(lines.slice(0, 2), ['step=plan', 'fresh=plan model=gpt-a ui=no'], 'the model comes from the log and the UI choice from the invocation');
  assert.ok(lines.includes('stop=this step starts in a fresh session: end your turn now with one short line ("starting a fresh session for plan") and do nothing else — do not run run=; gsdt-start reopens Codex on this step'), big.stdout);
  assert.ok(lines.some((l) => l.startsWith('run=/gsd-plan-phase 7')), 'run= stays for the next session');
  // the rest is what it always was
  assert.equal(big.stdout.replace('fresh=plan model=gpt-a ui=no\n', '').replace(/^stop=.*\n/m, ''), plain.stdout.replace(/^stop=.*\n/m, ''));
  assert.equal(big.stderr, plain.stderr);
  const research = run(planR, ['--research']);
  assert.equal(research.rc, 0);
  assert.match(research.stdout, /^run=\/gsd-plan-phase 7 --research$/m);
  assert.doesNotMatch(research.stdout, /^fresh=/m, 'a new session would lose the explicit research request');
  // --json: the keys; --all: never
  const j = JSON.parse(run(planR, ['--json']).stdout) as Record<string, string>;
  assert.deepEqual([j.fresh, j.fresh_model, j.fresh_ui], ['plan', 'gpt-a', 'no']);
  assert.doesNotMatch(run(planR, ['--all']).stdout, /fresh/);
  assert.doesNotMatch(run(planR, ['--checkpoint']).stdout, /fresh/);
  assert.deepEqual(run(planR, [], false), plain, 'manual lookup inside a watched session');
  // a small context: as always
  note(rollout({ tokens: 50_000 }));
  same('small context');
  note(rollout({ tokens: 150_000 }));
  // the step it opened on; off
  record(planR, { startStep: 'plan' });
  same('the step the session opened on');
  record(planR, { off: true });
  same('off');
  record(planR);
  // a helper (another thread id, whose note is not there), not Codex at all
  assert.doesNotMatch(flowNext(['7', '--repo', planR, '--no-ui'], { ...env, CODEX_THREAD_ID: 'helper-9' }, planR).stdout, /fresh/);
  const claude = flowNext(['7', '--repo', planR, '--no-ui'], { ...env, GSD_SESSION_PROVIDER: 'claude' }, planR);
  assert.deepEqual(claude, flowNext(['7', '--repo', planR, '--no-ui'], { XDG_CONFIG_HOME: `${tmp()}/c2`, CODEX_THREAD_ID: 'thread-1', GSD_SESSION_PROVIDER: 'claude' }, planR));
  assert.doesNotMatch(claude.stdout, /fresh/);
  // a note whose log is gone: as always
  note(`${tmp()}/gone.jsonl`);
  same('no log');

  // execute: an exec model, a small context, the session on another model
  const ex0 = run(execR);
  assert.match(ex0.stdout, /^step=execute\n/, ex0.stdout + ex0.stderr);
  note(rollout({ tokens: 20_000, model: 'gpt-a' }));
  record(execR, { execModel: 'gpt-x', startStep: 'plan' });
  assert.match(run(execR).stdout, /^step=execute\nfresh=execute model=gpt-x ui=no\n/);
  note(rollout({ tokens: 20_000, model: 'gpt-x' }));
  assert.doesNotMatch(run(execR).stdout, /fresh/, 'already on the exec model');
  removeRecord(execR, env);
  removeRecord(planR, env);
  same('record removed');
});
