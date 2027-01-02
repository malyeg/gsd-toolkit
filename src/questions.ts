// src/questions.ts — what gsdt-foreman asks the owner, and the answers. docs/plan-foreman-part1.md "Questions".
// Machine-local, outside the repo (a finish removes the worktree, and a sandboxed job cannot write here):
//   ${XDG_CONFIG_HOME:-~/.config}/gsd/foreman/<hash of the worktree>/phase-<N>/{questions,answers,closed,nos}/<id>.json
// Every record is written whole and then linked into place: a crash leaves all of it or nothing, and of two
// answers the first one counts. Tests: tests/ts/p22-foreman.test.ts.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sessionsDir } from './sessions.ts';
import { acceptParse } from './accept.ts';
import { isFile } from './common.ts';
import { recordOf } from './foreman.ts';
import { findingIn, leaveOf } from './foreman-leave.ts';
import type { Finding } from './foreman-leave.ts';
import { base, findMain, git } from './common.ts';
import { normalizePath } from './spawn.ts';
import { uiPlanChangesDigest } from './ui.ts';

export type Option = { label: string; effect: string; /** the findings (F1, …) this choice leaves out of the plan */ leaves_out?: string[]; /** choosing it is the owner's yes to this, and code writes it down (recordOf in src/foreman.ts) */ records?: string; /** the same choice says these too, written after `records` in this order; only the foreman's own questions have it */ also?: string[]; /** choosing it is "mend this one after all": the owner's "leave it" goes off this very finding, and it is no yes to anything; only the foreman's own questions have it */ mends?: Finding; /** what is done when it is chosen, '' = nothing is added or changed; and the guess of the job for it, 0 = it cannot say */ work?: string; minutes?: number; /** the minutes are those of the last time: by code */ took?: boolean; /** these two as the owner reads them: by code (src/offers.ts) */ size?: string[] };
export type Ask = { text: string; options: Option[]; /** 1 = the first */ recommended: number; /** the findings (F1, …) it is about; only gsdt-plan needs them */ findings?: string[]; /** what each of them says */ names?: Record<string, string>; /** the finding a choice would leave as it is, word for word from its file: by code, never by a job */ shows?: string; /** what may run again after each choice that adds work: by code (src/offers.ts) */ again?: string[] };
export type Question = Ask & { id: string };
/** the questions of one step, saved together: never half of them */
export type QuestionSet = { id: string; project: string; top: string; pd: string; phase: string; step: string; commit: string; /** what it is about when it is not the plans: these files of the phase folder */ over?: string[]; /** the sheet of the screens that was shown with it (its hash) */ shown?: string; /** aboutSet when asked */ about: string; /** the set of a job that was asked together with the screens: src/foreman-run.ts */ of?: string; asked: string; questions: Question[] };
/** choice 0 = in the owner's own words */
export type Answer = { id: string; choice: number; words: string; at: string; from: string };
export type Waiting = Question & { set: QuestionSet };

/** the finding itself, under the job's words about it */
export const shownLines = (q: Ask): string[] => (q.shows === undefined ? [] : ['The finding, as it is written:', ...q.shows.split('\n').map((l) => `  ${l}`)]);
/** A question as the owner sees it, with what each option does with each finding. */
export function questionText(q: Question): string {
  const f = q.findings ?? [];
  return [q.text, ...shownLines(q).map((l) => `  ${l}`), ...f.flatMap((id) => (q.names?.[id] === undefined ? [] : [`  ${id}: ${q.names[id]}`])), ...q.options.flatMap((o, i) => {
    const no = f.filter((id) => o.leaves_out?.includes(id) === true), yes = f.filter((id) => !no.includes(id));
    const says = [o.records, ...(o.also ?? [])].flatMap((k) => recordOf(k)?.says ?? []);
    return [`  ${i + 1}. ${o.label}${i + 1 === q.recommended ? ' (recommended)' : ''}: ${o.effect}`,
      // said by code: the label is a job's, and may call it something else
      ...(says.length === 0 ? [] : [`     this choice writes down: ${says.join(', and ')}`]),
      ...(o.size ?? []).map((x) => `     ${x}`),
      ...(f.length === 0 ? [] : [`     ${[yes.length === 0 ? '' : `goes into the plan: ${yes.join(', ')}`, no.length === 0 ? '' : `left out: ${no.join(', ')}`].filter((x) => x !== '').join('; ')}`])];
  }), ...(q.again ?? []).map((x) => `  ${x}`), `  gsdt-foreman answer ${q.id} <number or your words>`].join('\n');
}

/** the environment name every job of the foreman carries */
export const JOB_ENV = 'GSDT_JOB';
/** For a command that says the owner's yes: '' = go on, else the refusal. A job that drops the variable is caught
    after it ends (ownerFilesChanged in src/foreman-limits.ts). */
export const ownerOnly = (what: string, env: NodeJS.ProcessEnv = process.env): string =>
  (env[JOB_ENV] ?? '') === '' ? '' : `${what}: this is a job of the foreman, and only the owner says this. End the job with the question instead`;
const now = (): string => new Date().toISOString();
export const foremanRoot = (env: NodeJS.ProcessEnv = process.env): string => path.join(path.dirname(sessionsDir(env)), 'foreman');

export function stateDir(top: string, phase: string, env: NodeJS.ProcessEnv = process.env): string {
  let real = top;
  try {
    real = realpathSync(top);
  } catch {
    // the name as given
  }
  return path.join(foremanRoot(env), createHash('sha256').update(normalizePath(real)).digest('hex').slice(0, 16), `phase-${phase}`);
}

const PLAN_CHANGES = '-plan-changes';
/** What an answer is about: every plan of the phase and its review. Another plan file changes it too. `over`: these files instead (`dir:<path from the folder>` = all that is in there); `as`: that name now stands in this other file; `texts`: the text of <file>#<finding>, or of the file `dir:<path>/<file>`, instead of a look at it. */
export function aboutHash(pd: string, over?: string[], as: Record<string, string> = {}, texts: Record<string, string> = {}): string {
  const h = createHash('sha256');
  let names: string[] = [];
  try {
    // by the name a command would open: on a Mac 01-reqs-draft.md is that file too
    names = over !== undefined ? [...new Set([...over.filter((n) => !/^dir:|#/.test(n) && !Object.values(as).includes(n) && isFile(path.join(pd, n))), ...Object.keys(as)])].sort() : readdirSync(pd).filter((n) => /-PLAN\.md$|-REVIEWS\.md$/.test(n)).sort();
  } catch {
    // no folder: about nothing
  }
  // <file>#A3: that one result of the owner test, with what it was judged on; <file>#UX-1: that one finding, its own text
  for (const x of (over ?? []).filter((y) => y.includes('#'))) {
    const at = x.indexOf('#'), f = x.slice(0, at), id = x.slice(at + 1), file = path.join(pd, f);
    if (/-ACCEPTANCE\.md$/i.test(f)) {
      const d = isFile(file) ? acceptParse(readFileSync(file, 'utf8')) : null;
      h.update(`${f}#${id}\0${JSON.stringify([d?.results.find((r) => r.id === id) ?? null, d?.walks?.find((w) => w.id === id) ?? null])}`);
    } else {
      const found = texts[x] ?? findingIn(file, id);
      h.update(`${f}#${id}\0${typeof found !== 'string' ? found.text : texts[x] ?? ''}`);
    }
  }
  // <P>-plan-changes: no file, but what the plans change in the agreed screens
  for (const x of over ?? []) if (x.endsWith(PLAN_CHANGES)) h.update(`${x}\0${uiPlanChangesDigest(pd, x.slice(0, -PLAN_CHANGES.length))}`);
  for (const d of (over ?? []).filter((x) => x.startsWith('dir:'))) {
    const root = path.join(pd, d.slice(4));
    let files: string[] = [];
    try {
      files = readdirSync(root, { recursive: true, encoding: 'utf8' }).sort().filter((x) => isFile(path.join(root, x)));
    } catch {
      // not there yet
    }
    for (const f of files) h.update(`${f}\0`).update(createHash('sha256').update(texts[`${d}/${f}`] ?? readFileSync(path.join(root, f))).digest());
  }
  for (const n of names) {
    h.update(`${n}\0`).update(createHash('sha256').update(readFileSync(path.join(pd, as[n] ?? n))).digest());
  }
  return h.digest('hex');
}

export const aboutSet = (s: Pick<QuestionSet, 'pd' | 'over'>): string => aboutHash(s.pd, s.over);
/** the text of the finding a question is about, as the owner reads it: shown, compared and asked for again when it is written down */
export const textsOf = (over: string[] | undefined, ask: Ask[]): Record<string, string> => Object.fromEntries(ask.flatMap((q) => (q.shows === undefined || over?.[0] === undefined ? [] : [[over[0], q.shows]])));
/** "leave it" from before the text was kept with the question: nobody could say which finding was meant */
export const textless = (s: QuestionSet): boolean => s.questions.some((q) => leaveOf(q) !== '' && q.shows === undefined);
/** The foreman is about to write the owner's word into this file (src/foreman-leave.ts); `half` = the new text, beside it. A question
    about the whole file goes on holding: what it is about before and after is kept, so that nobody has to guess it from the text later. */
export function ownEdit(dir: string, file: string, half: string): void {
  for (const s of sets(dir)) {
    if (s.over?.includes(file) !== true) continue;
    const from = aboutSet(s), to = aboutHash(s.pd, s.over, { [file]: half });
    publish(`${dir}/edits/${s.id}@${from.slice(0, 16)}-${to.slice(0, 16)}.json`, { from, to });
  }
}
/** Is what this question is about still as it was at `was`, but for the foreman's own edits since? */
export function goesOn(dir: string, s: QuestionSet, was: string = s.about, now: string = aboutSet(s)): boolean {
  if (was === now) return true;
  const edits = list(`${dir}/edits`).filter((x) => x.startsWith(`${s.id}@`)).flatMap((x) => readJson<{ from: string; to: string }>(`${dir}/edits/${x}`) ?? []), seen = new Set([was]);
  for (const x of seen) for (const e of edits) if (e.from === x) seen.add(e.to); // a set takes in what is added on the way
  return seen.has(now);
}
/** the yes to a finish is about one commit */
const sameCommit = (s: QuestionSet): boolean => s.step !== 'finish' || (git(s.top, ['rev-parse', 'HEAD']).stdout.trim() === s.commit && s.shown === finishInto(s.top));
/** what a finish would merge into what, as it is now */
export const finishInto = (top: string): string => `${git(top, ['branch', '--show-current']).stdout.trim()} -> ${base(findMain(top))}`;
export const stands = (dir: string, s: QuestionSet): boolean => !textless(s) && goesOn(dir, s) && sameCommit(s);

/** Written whole, only when nobody was first. */
export function publish(file: string, data: unknown): boolean {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.tmp-${randomUUID()}`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 1)}\n`, { mode: 0o600 });
  try {
    linkSync(tmp, file);
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw e;
  } finally {
    rmSync(tmp, { force: true });
  }
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}
const list = (dir: string): string[] => {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
};

export function saveQuestions(o: { dir: string; project: string; top: string; pd: string; phase: string; step: string; commit: string; over?: string[]; shown?: string; of?: string; ask: Ask[]; /** the hash of what the asker read, when it was taken before */ about?: string }): QuestionSet {
  const id = `${o.phase}-${o.step}-${randomBytes(3).toString('hex')}`;
  const { dir, ask, ...rest } = o;
  const set: QuestionSet = { id, ...rest, about: o.about ?? aboutHash(o.pd, o.over, {}, textsOf(o.over, ask)), asked: now(), questions: ask.map((a, i) => ({ ...a, id: ask.length === 1 ? id : `${id}-${i + 1}` })) };
  publish(`${dir}/questions/${id}.json`, set);
  return set;
}

export function sets(dir: string): QuestionSet[] {
  return list(`${dir}/questions`).filter((n) => n.endsWith('.json')).flatMap((n) => readJson<QuestionSet>(`${dir}/questions/${n}`) ?? []).sort((a, b) => a.asked.localeCompare(b.asked));
}
const dirOf = (s: QuestionSet, env: NodeJS.ProcessEnv): string => stateDir(s.top, s.phase, env);
export const closedWhy = (dir: string, id: string): string | null => readJson<{ why: string }>(`${dir}/closed/${id}.json`)?.why ?? null;
export const closeSet = (dir: string, id: string, why: string): boolean => publish(`${dir}/closed/${id}.json`, { why, at: now() });
export const answerOf = (dir: string, id: string): Answer | null => readJson<Answer>(`${dir}/answers/${id}.json`);

/** the newest set of this step that is still about the same plans: asked once, never again */
export const openSet = (dir: string, step: string, about: string): QuestionSet | null => sets(dir).filter((s) => s.step === step && goesOn(dir, s, s.about, about) && closedWhy(dir, s.id) === null).at(-1) ?? null;

function* all(env: NodeJS.ProcessEnv): Generator<{ dir: string; set: QuestionSet }> {
  const root = foremanRoot(env);
  for (const r of list(root)) for (const p of list(`${root}/${r}`)) for (const set of sets(`${root}/${r}/${p}`)) yield { dir: `${root}/${r}/${p}`, set };
}

/** every question of every phase on this machine that still needs an answer */
export function waiting(env: NodeJS.ProcessEnv = process.env): Waiting[] {
  const out: Waiting[] = [];
  for (const { dir, set } of all(env)) {
    if (closedWhy(dir, set.id) !== null || !stands(dir, set)) continue;
    for (const q of set.questions) if (answerOf(dir, q.id) === null) out.push({ ...q, set });
  }
  return out;
}

/** The answers of a whole set, in order; null while one is open, or when the plans are no longer those asked about. */
export function answersOf(set: QuestionSet, env: NodeJS.ProcessEnv = process.env): Answer[] | null {
  const dir = dirOf(set, env);
  if (closedWhy(dir, set.id) !== null || !stands(dir, set)) return null;
  const as = set.questions.map((q) => answerOf(dir, q.id));
  return as.every((a) => a !== null) ? (as as Answer[]) : null;
}

export function answerQuestion(id: string, input: string, from: string, env: NodeJS.ProcessEnv = process.env): { ok: true; question: Question; answer: Answer } | { ok: false; why: string } {
  const no = (why: string): { ok: false; why: string } => ({ ok: false, why });
  if ((env[JOB_ENV] ?? '') !== '') return no('this is a job of the foreman: only the owner answers');
  const hit = [...all(env)].flatMap(({ dir, set }) => set.questions.filter((q) => q.id === id).map((q) => ({ dir, set, q })))[0];
  if (hit === undefined) return no(`there is no question ${id} (gsdt-foreman questions lists the open ones)`);
  const { dir, set, q } = hit;
  const words = input.trim();
  if (words === '') return no('the answer is empty');
  const first = answerOf(dir, id);
  if (first !== null) return no(`already answered ${first.at} (${first.from}): ${first.words}`);
  if (!stands(dir, set)) closeSet(dir, set.id, set.over === undefined ? 'the plans or the review changed since it was asked' : 'what it showed changed since it was asked');
  const closed = closedWhy(dir, set.id);
  if (closed !== null) return no(`question ${id} is closed: ${closed}. The foreman asks again when it still needs to know`);
  const plain = (t: string): string => t.toLowerCase().replace(/[.!]+$/, '');
  const n = /^\d+$/.test(words) ? Number(words) : q.options.findIndex((o) => plain(o.label) === plain(words)) + 1;
  if (/^\d+$/.test(words) && (n < 1 || n > q.options.length)) return no(`choose 1 to ${q.options.length}, or answer in words`);
  const answer: Answer = { id, choice: n, words: n > 0 ? (q.options[n - 1] as Option).label : words, at: now(), from };
  if (!publish(`${dir}/answers/${id}.json`, answer)) {
    const won = answerOf(dir, id);
    return no(`already answered${won === null ? '' : ` ${won.at} (${won.from}): ${won.words}`}`);
  }
  return { ok: true, question: q, answer };
}
