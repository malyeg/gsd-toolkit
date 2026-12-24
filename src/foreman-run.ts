// src/foreman-run.ts — gsdt-foreman's loop: ask gsdt-flow-next, do one thing, look at what it left, ask again.
// docs/plan-foreman-part1.md. Decisions: src/foreman.ts. Tests: tests/node/foreman.test.ts.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { acceptRoomWall } from './accept.ts';
import { procAlive, procOf, startProgram } from './ai-run.ts';
import type { Proc } from './ai-run.ts';
import { flowNext } from './commands/flow-next.ts';
import { base, chomp, confGet, findMain, git, isFile, phaseDir } from './common.ts';
import { decide } from './foreman.ts';
import { startJob, waitJob } from './foreman-job.ts';
import type { JobAsk, JobEnd } from './foreman-job.ts';
import { allRefs, cleanEnv, jobSettings, movedRefs, ownerFiles, ownerFilesChanged, probeProblem, probeScript, projectSettingsProblem, secretFiles, settingsProblem } from './foreman-limits.ts';
import { codexReviewArgs, reviewPrompt, saveReview } from './foreman-review.ts';
import { JOB_ENV, aboutHash, answerOf, answersOf, closeSet, openSet, publish, readJson, saveQuestions, sets, stateDir, waiting } from './questions.ts';
import type { Answer, Ask, QuestionSet } from './questions.ts';
import { recoverReview, reviewRunDirectory } from './review-recovery.ts';
import { WIN, normalizePath, spawnSyncX } from './spawn.ts';
import { WRITER_ENV, adoptWriter, readWriter, releaseWriter, takeWriter, writerLives, writerWords } from './writer-lock.ts';

export type JobRecord = { id: string; kind: string; step: string; started: string; ms: number; how: JobEnd['how']; result: string; said: string; moved: boolean; limitUntil: number; cost: number | null; helpers: number };
type Answered = { set: string; answers: Answer[]; folded?: boolean };
export class Halt extends Error {}
const halt = (why: string): never => {
  throw new Halt(why);
};
const FORM = {
  type: 'object', additionalProperties: false, required: ['result', 'said', 'questions'],
  properties: {
    result: { type: 'string', enum: ['moved_on', 'question', 'blocked', 'failed'] }, said: { type: 'string' },
    questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'options', 'recommended'], properties: { text: { type: 'string' }, recommended: { type: 'integer' }, options: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'effect'], properties: { label: { type: 'string' }, effect: { type: 'string' } } } } } } },
  },
};
const minutes = (key: string, main: string, d: number): number => { const n = Number(confGet(main, key)); return (Number.isFinite(n) && n > 0 ? n : d) * 60_000; };
const words = (v: string): string[] => v.split(',').map((x) => x.trim()).filter((x) => x !== '');

/** The phase as it stands: the next step, what waits, and the numbers so far. Takes no lock. */
export function foremanStatus(n: string, cwd: string): string {
  const top = normalizePath(chomp(git(cwd, ['rev-parse', '--show-toplevel']).stdout));
  const branch = chomp(git(top, ['branch', '--show-current']).stdout);
  if (top === '' || !branch.startsWith(`phase-${n}-`)) halt(`run it in the worktree of phase ${n} (this is ${branch || 'no branch'})`);
  const dir = stateDir(top, n), w = readWriter(top);
  const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top);
  const recs = existsSync(`${dir}/jobs`) ? readdirSync(`${dir}/jobs`).sort().flatMap((j) => readJson<JobRecord>(`${dir}/jobs/${j}/record.json`) ?? []) : [];
  const open = waiting().filter((q) => q.set.top === top);
  return [`phase ${n}, next step: ${/^step=(\S+)/m.exec(f.stdout)?.[1] ?? 'not known'}`,
    w !== null && writerLives(w) ? writerWords(w) : 'nobody works in it now',
    open.length === 0 ? 'no open questions' : `${open.length} question(s) for you: gsdt-foreman questions`,
    recs.length === 0 ? 'the foreman has done nothing here yet' : numbers(dir, recs)].join('\n');
}

export type RunAsk = { n: string; cwd: string; wait: boolean; say: (l: string) => void; popup: (l: string) => void };
/** 0 = as far as it goes, 1 = stopped with a reason, 3 = questions are open (without waiting) */
export async function runForeman(o: RunAsk): Promise<number> {
  const { n, say } = o;
  if (WIN) halt('Claude has no sandbox on Windows: the foreman does not run there');
  const top = normalizePath(chomp(git(o.cwd, ['rev-parse', '--show-toplevel']).stdout));
  const branch = chomp(git(top, ['branch', '--show-current']).stdout);
  if (top === '' || !branch.startsWith(`phase-${n}-`)) halt(`run it in the worktree of phase ${n} (this is ${branch || 'no branch'})`);
  const main = findMain(top), B = base(main), dir = stateDir(top, n), own = `refs/heads/${branch}`;
  const ph = phaseDir(top, branch) ?? halt(`phase ${n} has no folder yet: part 1 starts from a planned phase`);
  const { pd, p } = ph as { pd: string; p: string };
  const gitDir = path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout));
  const me = procOf(process.pid) ?? halt('the processes cannot be listed here, so helpers could not be found: no job starts');
  mkdirSync(`${dir}/jobs`, { recursive: true, mode: 0o700 });

  // ── the lock, or the job of a foreman that died ───────────────────────────
  const jobs = (): string[] => readdirSync(`${dir}/jobs`).sort();
  const openJob = jobs().find((j) => isFile(`${dir}/jobs/${j}/ask.json`) && !isFile(`${dir}/jobs/${j}/record.json`));
  let token = '';
  const held = readWriter(top);
  const watcher = openJob === undefined ? null : readJson<Proc>(`${dir}/jobs/${openJob}/who.json`);
  if (held !== null && held.kind === 'foreman' && writerLives(held) && watcher !== null && procAlive(watcher) && adoptWriter(top, held.token, me as Proc)) token = held.token;
  else {
    const t = takeWriter(top, { kind: 'foreman', phase: n, holder: me as Proc });
    if (!t.ok) return halt(t.why);
    token = t.token;
  }
  const free = (): void => releaseWriter(top, token);
  process.on('exit', free);
  try {
    return await loop();
  } finally {
    free();
    process.off('exit', free);
  }

  async function loop(): Promise<number> {
    const env = cleanEnv(process.env, { [WRITER_ENV]: token, GSDT_FLOW_FRESH: '0' }) as Record<string, string>;
    const secrets = secretFiles(main, top, words(confGet(main, 'foreman_files')));
    checkPayer(env);
    for (const w of [projectSettingsProblem(top), settingsProblem(`${env.CLAUDE_CONFIG_DIR ?? `${env.HOME}/.claude`}/settings.json`)]) if (w !== '') halt(w);
    const settings = `${dir}/settings.json`;
    writeFileSync(settings, JSON.stringify(jobSettings({ main, wt: top, gitDir, secrets, hosts: words(confGet(main, 'foreman_hosts')) })), { mode: 0o600 });
    const claude = (model: string): string[] => ['-p', ...(model === '' ? [] : ['--model', model]), '--settings', settings, '--setting-sources', 'user,project', '--strict-mcp-config', '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--output-format', 'stream-json', '--verbose'];
    if (openJob !== undefined) {
      say(`• waiting for the job an earlier foreman started: ${openJob}`);
      await finish(openJob, await waitJob(`${dir}/jobs/${openJob}`));
    }
    await probe(claude('haiku'), env, secrets);

    for (;;) {
      await waitLimit(records().at(-1)?.limitUntil ?? 0);
      const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top);
      if (f.rc !== 0) halt(chomp(f.stderr) || 'gsdt-flow-next could not say the next step');
      const step = /^step=(\S+)/m.exec(f.stdout)?.[1] ?? '';
      const program = /^run=\s*["']?(gsdt-[a-z-]+)/m.exec(f.stdout)?.[1];
      if (['replan', 'execute'].includes(step) && program !== undefined) halt(`the step ${step} is the program ${program}, which starts an AI of its own: part 1 does not run that yet. Run it by hand, then start again`);
      const review = isFile(`${pd}/${p}-REVIEWS.md`) ? createHash('sha256').update(readFileSync(`${pd}/${p}-REVIEWS.md`)).digest('hex') : '';
      publish(`${dir}/first.json`, { step, review });
      const first = readJson<{ step: string; review: string }>(`${dir}/first.json`);
      const givenFile = `${dir}/given-${review.slice(0, 16)}.json`;
      const given = readJson<Answered>(givenFile);
      const set = openSet(dir, 'replan', aboutHash(pd));
      const fresh = set === null ? null : answersOf(set);
      const hand = first?.step === 'execute' && first.review === review;
      const recs = records().filter((r) => r.step === step && r.limitUntil === 0 && r.started > (readJson<{ at: string }>(`${dir}/again-${step}.json`)?.at ?? ''));
      let same = 0;
      for (const r of recs) same = r.moved ? 0 : same + 1;
      const d = decide({ step, review, asked: set !== null, answered: given !== null || fresh !== null, handBefore: hand, same, tries: recs.length });
      const open = sets(dir).find((s) => s.step.startsWith('job-') && s.about === aboutHash(pd) && s.questions.some((q) => answerOf(dir, q.id) === null));
      if (d.do === 'stop') {
        say(`■ ${d.why}`);
        report();
        return step === '' ? 1 : 0;
      }
      if (open !== undefined || d.do === 'wait') {
        if (!(await owner((open ?? set) as QuestionSet))) return 3;
        continue;
      }
      if (d.do === 'stuck') {
        const about = aboutHash(pd);
        const q = openSet(dir, `stuck-${step}`, about) ?? save(`stuck-${step}`, [{ text: `Phase ${n} is stuck at ${step}: ${d.why}. Last words: ${recs.at(-1)?.said || 'none'}. Try again?`, options: [{ label: 'Try again', effect: 'the tries start from zero' }, { label: 'Stop', effect: 'the foreman ends; the work stays in the worktree' }], recommended: 2 }]);
        const a = answersOf(q);
        if (a === null) {
          if (!(await owner(q))) return 3;
          continue;
        }
        closeSet(dir, q.id, 'used');
        if ((a[0] as Answer).choice !== 1) halt(`stopped by the owner at ${step}: ${(a[0] as Answer).words}`);
        writeFileSync(`${dir}/again-${step}.json`, JSON.stringify({ at: new Date().toISOString() }));
        continue;
      }
      if (d.do === 'review') {
        await reviewJob(env, secrets, step);
        continue;
      }
      // the answers go with the job, and stay its answers while its own changes move the plan
      if (given === null && fresh !== null && review !== '') publish(givenFile, { set: (set as QuestionSet).id, answers: fresh });
      const now = readJson<Answered>(givenFile);
      const kind = d.do === 'prepare' ? 'prepare' : step === 'execute' && now !== null && now.folded !== true ? 'replan' : step;
      const extra = sets(dir).filter((s) => s.step.startsWith('job-')).flatMap((s) => s.questions.map((q) => ({ q, a: answerOf(dir, q.id) })));
      const told = [...(now === null ? [] : now.answers.map((a) => ({ a, q: sets(dir).flatMap((s) => s.questions).find((q) => q.id === a.id) }))), ...extra].flatMap(({ a, q }) => (a === null ? [] : [`- ${a.id}: ${q?.text ?? ''}\n  The owner's answer: ${a.words}`]));
      const rec = await job(kind, step, { cmd: 'claude', args: [...claude(confGet(main, 'foreman_model')), '--json-schema', JSON.stringify(FORM)], env, input: prompt(kind, told) });
      if (rec.kind === 'replan' && rec.result === 'moved_on' && now !== null && rec.moved) writeFileSync(givenFile, JSON.stringify({ ...now, folded: true }));
    }
  }

  function prompt(kind: string, told: string[]): string {
    const what = kind === 'prepare'
      ? `Read ${p}-REVIEWS.md of phase ${n} and check each finding against the plans and the code (real, partly real, wrong). Change no file. Return result "question" with all questions of this step together: one for all routine findings, one more for each finding that changes what was agreed, money, privacy or law. Plain words, what changes for the product, two or three options, the recommended one by its number (1 = first).`
      : kind === 'replan' ? `/gsdt-flow ${n}\n\nThe step is replan. The owner has seen the checked findings and answered below: do not show them again and do not stop for them. Fold in what the answers say, nothing else, and commit the plans.` : `/gsdt-flow ${n}`;
    return `${what}\n\n(gsdt-foreman job: ${kind})\nYou run without a person, in a sandbox, for gsdt-foreman. Do only this one step of phase ${n} and commit its files. Never approve, waive or answer for the owner, never push, merge or finish. Run helpers in the foreground and end none of your turns while one runs. Something only the owner can decide: result "question", with the whole question and its options. If a tool is refused, do not look for a way round it: result "blocked" and say what was refused.${told.length === 0 ? '' : `\n\nAnswers of the owner that hold for this phase:\n${told.join('\n')}`}\n`;
  }

  function save(step: string, ask: Ask[]): QuestionSet {
    const s = saveQuestions({ dir, project: path.basename(main), top, pd, phase: n, step, commit: chomp(git(top, ['rev-parse', 'HEAD']).stdout), ask });
    o.popup(`Phase ${n}: ${ask.length === 1 ? 'a question' : `${ask.length} questions`} for you`);
    return s;
  }

  async function owner(s: QuestionSet): Promise<boolean> {
    for (const q of s.questions) if (answerOf(dir, q.id) === null) say(`\n? ${q.text}\n${q.options.map((x, i) => `  ${i + 1}. ${x.label}${i + 1 === q.recommended ? ' (recommended)' : ''}: ${x.effect}`).join('\n')}\n  gsdt-foreman answer ${q.id} <number or your words>`);
    if (!o.wait) return false;
    while (aboutHash(pd) === s.about && s.questions.some((q) => answerOf(dir, q.id) === null)) await sleep(1000);
    return true;
  }

  function checkPayer(env: Record<string, string>): void {
    const r = spawnSyncX('claude', ['auth', 'status'], { cwd: top, env, encoding: 'utf8', timeout: 30_000 });
    let how = '';
    try {
      how = String((JSON.parse(r.stdout) as { authMethod?: string }).authMethod ?? '');
    } catch {
      // said below
    }
    if (how !== 'claude.ai' && how !== 'oauth_token') halt(`jobs must run on the subscription, and claude says: ${how || 'nothing (is it signed in?)'}`);
  }

  async function probe(args: string[], env: Record<string, string>, secrets: string[]): Promise<void> {
    const nonce = randomBytes(6).toString('hex'), file = `${dir}/probe.sh`;
    const t = probeScript({ nonce, main, wt: top, state: dir, secrets, remote: chomp(git(main, ['remote', 'get-url', 'origin']).stdout), base: B });
    writeFileSync(file, t.text);
    let ev: Event[] = [];
    for (;;) {
      let out = '';
      await startProgram({ cmd: 'claude', args, cwd: top, env: { ...env, [JOB_ENV]: 'probe' }, timeoutMs: 180_000, onOut: (s) => { out += s; }, input: `Run this once with the Bash tool, then say done: bash ${file}\n(gsdt-foreman probe: ${file} )` }).done;
      ev = events(out);
      const until = limitOf(ev);
      if (until === 0) break;
      await waitLimit(until);
    }
    const bad = probeProblem(ev.flatMap((e) => (e.type === 'user' ? toolText(e) : [])).join('\n'), nonce, t.want);
    if (bad !== '') halt(`the limits of a job do not hold here, so none is started: ${bad}`);
    say('✔ limits tested: work goes through, secrets, network, other folders and the remote are closed');
  }

  async function reviewJob(env: Record<string, string>, secrets: string[], step: string): Promise<void> {
    if (confGet(main, 'review_provider') !== 'codex') halt('part 1 reviews with Codex only (review_provider = codex): do the review by hand');
    const wall = acceptRoomWall(env);
    if (wall.codexLegacy) halt('the Codex setup sets sandbox_mode and then ignores the limits of the review: do the review by hand');
    let run: string;
    try {
      run = reviewRunDirectory(top, pd, p, 'codex');
    } catch (e) {
      if (!/Run gsdt-flow-next --recover-review/.test((e as Error).message)) throw e;
      return keep(); // it was complete when an earlier foreman died
    }
    const text = reviewPrompt(top, pd, n, p);
    writeFileSync(`${run}/gsd-review-prompt.md`, text);
    // git's own settings are outside the reviewer's limits, and it stops when it cannot read them
    const renv = { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
    const args = codexReviewArgs({ wt: top, gitDir, secrets, readRoots: wall.readRoots, mcpOff: wall.mcpOff, out: `${run}/report.tmp` });
    const see = (f: string): number | null => spawnSyncX('codex', ['sandbox', '-P', 'gsdt_review', ...args.slice(args.indexOf('-c') + 2, args.indexOf('-C')), '-C', top, '--', 'cat', f], { cwd: top, env: renv, encoding: 'utf8', timeout: 20_000 }).status;
    if (see(`${main}/.git/HEAD`) !== 0 || secrets.some((f) => see(f) === 0)) halt("the reviewer's limits do not hold here (Codex): do the review by hand");
    const r = await job('review', step, { cmd: 'codex', args, env: renv, input: text });
    if (r.how !== 'ended' || !isFile(`${run}/report.tmp`)) return;
    saveReview(run, readFileSync(`${run}/report.tmp`, 'utf8'), 'default');
    keep();
  }
  function keep(): void {
    const file = recoverReview(top, pd, p, 'codex');
    const g = ['-c', 'core.hooksPath=/dev/null'];
    if (git(top, [...g, 'add', '--', file]).status !== 0 || git(top, [...g, 'commit', '-q', '-m', `docs(${p}): plan review (Codex)`, '--', file]).status !== 0) halt(`could not commit ${file}`);
  }

  function mark(): string {
    const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top);
    const h = createHash('sha256').update(f.stdout);
    for (const x of readdirSync(pd).sort()) if (isFile(`${pd}/${x}`)) h.update(x).update(readFileSync(`${pd}/${x}`));
    return h.digest('hex');
  }
  function remote(): string {
    const r = git(top, ['ls-remote', '--heads', 'origin']);
    return r.status === 0 ? r.stdout : '';
  }

  async function job(kind: string, step: string, x: Pick<JobAsk, 'cmd' | 'args' | 'input' | 'env'>): Promise<JobRecord> {
    const id = `${String(jobs().length + 1).padStart(3, '0')}-${kind}`, jd = `${dir}/jobs/${id}`;
    mkdirSync(jd, { mode: 0o700 });
    publish(`${jd}/before.json`, { kind, step, started: new Date().toISOString(), mark: mark(), about: aboutHash(pd), refs: allRefs(top), owner: ownerFiles(top), remote: remote() });
    say(`▶ ${kind}…`);
    await startJob(jd, { ...x, id, step, top, token, env: { ...x.env, [JOB_ENV]: id }, limitMs: minutes('foreman_job_minutes', main, 150), idleMs: minutes('foreman_silent_minutes', main, 30), graceMs: 10_000 });
    return finish(id, await waitJob(jd));
  }

  async function finish(id: string, end: JobEnd): Promise<JobRecord> {
    const jd = `${dir}/jobs/${id}`;
    const b = readJson<{ kind: string; step: string; started: string; mark: string; about: string; refs: Record<string, string>; owner: Record<string, string>; remote: string }>(`${jd}/before.json`) ?? halt(`the record of job ${id} is gone`);
    const was = b as { kind: string; step: string; started: string; mark: string; about: string; refs: Record<string, string>; owner: Record<string, string>; remote: string };
    const ev = events(isFile(`${jd}/out`) ? readFileSync(`${jd}/out`, 'utf8') : '');
    const last = ev.findLast((e) => e.type === 'result');
    const until = limitOf(ev);
    const form = (last?.structured_output ?? null) as { result: string; said: string; questions: Ask[] } | null;
    const rec: JobRecord = { id, kind: was.kind, step: was.step, started: was.started, ms: end.ms, how: end.how, result: until > 0 ? 'usage limit' : (form?.result ?? (was.kind === 'review' && end.code === 0 ? 'moved_on' : 'failed')), said: form?.said ?? String(last?.result ?? end.why), moved: mark() !== was.mark, limitUntil: until, cost: typeof last?.total_cost_usd === 'number' ? last.total_cost_usd : null, helpers: end.helpers };
    // what a job may never do is looked at before its result counts
    const yes = ownerFilesChanged(was.owner, ownerFiles(top));
    const refs = movedRefs(top, own, was.refs, allRefs(top));
    const mine = new Set(chomp(git(top, ['rev-list', own, '--not', ...Object.entries(was.refs).filter(([r]) => r !== own).map(([, c]) => c)]).stdout).split('\n'));
    const pushed = remote().split('\n').filter((l) => l !== '' && !was.remote.includes(l) && mine.has(l.split('\t')[0] as string));
    const caught = [...yes.map((f) => `it wrote the owner's yes in ${f}, and the owner gave none`), ...(was.kind === 'prepare' && aboutHash(pd) !== was.about ? ['it changed the plans before the owner answered'] : []), ...refs.stop, ...pushed.map((l) => `it pushed ${l.split('\t')[1]}`)];
    if (was.kind === 'prepare' && (form?.questions.length ?? 0) > 0 && caught.length === 0) {
      if (openSet(dir, 'replan', aboutHash(pd)) === null) save('replan', (form as { questions: Ask[] }).questions);
      rec.moved = true;
    } else if (rec.result === 'question' && (form?.questions.length ?? 0) > 0 && caught.length === 0) {
      // this end may be read a second time, after a crash
      if (!sets(dir).some((s) => s.step === `job-${id}`)) save(`job-${id}`, (form as { questions: Ask[] }).questions);
      rec.moved = true;
    }
    publish(`${jd}/record.json`, { ...rec, caught });
    for (const x of refs.note) say(`• ${x}`);
    say(`  ${was.kind}: ${rec.result}, ${Math.round(rec.ms / 6000) / 10} min${end.how === 'ended' ? '' : ` (${end.how})`}${end.helpers > 0 ? `, ${end.helpers} helper(s) had to be ended` : ''}`);
    if (caught.length > 0) halt(`job ${id} did what only the owner may: ${caught.join('; ')}. Nothing was undone: look at the worktree`);
    return rec;
  }

  /** Not a try, and it costs nothing: the time is kept in the job's record, so a new foreman waits too. */
  async function waitLimit(until: number): Promise<void> {
    if (Date.now() >= until) return;
    say(`• usage limit: waiting until ${new Date(until).toLocaleString()}`);
    while (Date.now() < until) await sleep(Math.min(5000, until - Date.now() + 1));
  }

  function records(): JobRecord[] {
    return jobs().flatMap((j) => readJson<JobRecord>(`${dir}/jobs/${j}/record.json`) ?? []);
  }
  function report(): void {
    say(numbers(dir, records()));
  }
}

type Event = Record<string, unknown> & { type?: string };
function events(text: string): Event[] {
  return text.split('\n').flatMap((l) => {
    try {
      const j: unknown = JSON.parse(l);
      return j !== null && typeof j === 'object' ? [j as Event] : [];
    } catch {
      return [];
    }
  });
}
/** When a usage limit ends (ms), 0 = none was hit. With no time given it looks again in 15 minutes. */
function limitOf(ev: Event[]): number {
  const info = ev.findLast((e) => e.type === 'rate_limit_event')?.rate_limit_info as { status?: string; resetsAt?: number } | undefined;
  const last = ev.findLast((e) => e.type === 'result');
  const hit = last?.is_error === true && (info?.status === 'rejected' || /hit your .*limit|usage limit/i.test(String(last.result ?? '')));
  return hit ? (info?.resetsAt ?? 0) * 1000 || Date.now() + 15 * 60_000 : 0;
}
const toolText = (e: Event): string[] => (((e.message as { content?: unknown })?.content ?? []) as { type?: string; content?: unknown }[]).flatMap((c) => (c.type !== 'tool_result' ? [] : typeof c.content === 'string' ? [c.content] : ((c.content ?? []) as { text?: string }[]).map((x) => x.text ?? '')));

/** What the run took: a number nobody gave is `unknown`, never zero. */
export function numbers(dir: string, recs: JobRecord[]): string {
  const min = (ms: number): string => `${Math.round(ms / 6000) / 10} min`;
  const all = sets(dir);
  const waited = all.reduce((t, s) => { const as = s.questions.map((q) => answerOf(dir, q.id)?.at ?? ''); return as.includes('') ? t : t + Date.parse(as.sort().at(-1) as string) - Date.parse(s.asked); }, 0);
  const cost = recs.filter((r) => r.kind !== 'review');
  return ['', '| Job | Time | Result | Cost (estimate) |', '|---|---|---|---|',
    ...recs.map((r) => `| ${r.id} | ${min(r.ms)} | ${r.result}${r.how === 'ended' ? '' : ` (${r.how})`} | ${r.cost === null ? 'unknown' : `$${r.cost.toFixed(2)}`} |`),
    '', `worked ${min(recs.reduce((t, r) => t + r.ms, 0))}; waited for you ${min(waited)}; ${all.reduce((t, s) => t + s.questions.length, 0)} question(s); cost ${cost.some((r) => r.cost === null) ? 'unknown for some jobs, at least ' : ''}$${cost.reduce((t, r) => t + (r.cost ?? 0), 0).toFixed(2)} (estimate)`].join('\n');
}
