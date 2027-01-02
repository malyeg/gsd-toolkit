// The rounds of mending a gap inside the jobs of step gaps: mend, check again, mend again. gapRounds (src/ui-loop.ts)
// counts the gap plans in git; a job that mends by itself makes none. The watcher of such a job writes each look down
// (<state>/jobs/<id>/looks/), and the foreman counts them over all gaps jobs since the owner's last word about the gap.
// What code cannot see: docs/plan-foreman-part2.md "Rounds of one gap". Tests: tests/node/gap-rounds.test.ts.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { git, isFile, lf } from './common.ts';
import { plainFile } from './code-changes.ts';
import { frontmatterValues } from './planning.ts';
import { publish, readJson } from './questions.ts';

export const GAP_LIMIT = 2;
/** What stood there at one moment: the report and the code. `code` = all but .planning, `app` = of it what is no test and no text */
export type Look = { at: string; report: string; status: string; code: string; app: string };

const hash = (t: string): string => createHash('sha256').update(t).digest('hex').slice(0, 16);
/** every file outside .planning with what is in it now, committed or not: a commit alone changes nothing here */
function filesNow(top: string): Map<string, string> {
  const out = new Map<string, string>(), list = (...a: string[]): string[] => git(top, ['ls-files', '-z', ...a, '--', '.', ':(exclude).planning']).stdout.split('\0').filter((x) => x !== '');
  for (const l of list('-s')) out.set(l.slice(l.indexOf('\t') + 1), l.split(' ')[1] ?? '');
  for (const f of new Set(list('-m', '-o', '--exclude-standard'))) {
    if (!isFile(`${top}/${f}`)) out.delete(f);
    else out.set(f, git(top, ['hash-object', '--', f]).stdout.trim());
  }
  return out;
}
/** The report and the code as they are; null = no report, or one that is being written. */
export function lookNow(top: string, pd: string, p: string): Look | null {
  const file = `${pd}/${p}-VERIFICATION.md`;
  if (!isFile(file)) return null;
  const t = lf(readFileSync(file, 'utf8')), status = /^---\n[\s\S]*?\n---(?:\n|$)/.test(t) ? (frontmatterValues(t.split('\n')).get('status') ?? '') : '';
  if (status === '') return null;
  const all = [...filesNow(top)].sort(([a], [b]) => (a < b ? -1 : 1)), of = (x: [string, string][]): string => hash(x.map((y) => y.join('\0')).join('\0'));
  return { at: new Date().toISOString(), report: hash(t), status, code: of(all), app: of(all.filter(([f]) => !plainFile(f))) };
}

/** `stop`: 'gap' = the check after the last round (`limit`) still finds a gap; 'mend' = it found none, and the app was changed once more after it. */
export function gapCount(looks: Look[], limit = GAP_LIMIT): { rounds: number; stop: '' | 'gap' | 'mend' } {
  let rounds = 0, at = looks[0], second: Look | undefined;
  for (const x of looks) {
    if (at === undefined || x.report === at.report) continue;
    if (x.code !== at.code) rounds++; // else written anew over the same code
    if (rounds >= limit && second === undefined) second = x;
    at = x;
  }
  const last = looks.at(-1);
  return { rounds, stop: second === undefined || last === undefined ? '' : last.status === 'gaps_found' ? 'gap' : last.app !== second.app ? 'mend' : '' };
}

/** the looks of one job, in their order */
export const looksOf = (job: string): Look[] => (existsSync(`${job}/looks`) ? readdirSync(`${job}/looks`) : []).filter((x) => /^\d+\.json$/.test(x)).sort().flatMap((x) => readJson<Look>(`${job}/looks/${x}`) ?? []);
/** What the watcher of a gaps job is told. `before`: the looks of the gaps jobs before it, since the owner's last word about the gap */
export type GapAsk = { p: string; before: Look[]; limit: number; /** to commit, or to name, what is half done */ graceMs: number; /** tests only */ everyMs?: number };
/** Looks at the worktree while the job runs, and writes down what is new. */
export class GapWatch {
  private readonly seen: Look[] = [];
  private last = 0;
  private stopAt = 0;
  private readonly x: { dir: string; top: string; pd: string; ask: GapAsk };
  constructor(x: { dir: string; top: string; pd: string; ask: GapAsk }) { this.x = x; }
  /** true = the rounds are used, and the time to end by itself is over. `now`: the last look, whatever the time */
  look(now = false): boolean {
    const { dir, top, pd, ask } = this.x;
    if (now || Date.now() - this.last >= (ask.everyMs ?? 3000)) {
      const x = lookNow(top, pd, ask.p), was = this.seen.at(-1);
      this.last = Date.now(); // after the look: a slow one is not followed by the next at once
      if (x !== null && (was === undefined || x.report !== was.report || x.code !== was.code)) {
        publish(`${dir}/looks/${String(this.seen.length).padStart(5, '0')}.json`, x);
        this.seen.push(x);
      }
      if (gapCount([...ask.before, ...this.seen], ask.limit).stop === '') this.stopAt = 0;
      else if (this.stopAt === 0) this.stopAt = Date.now();
    }
    return this.stopAt > 0 && Date.now() - this.stopAt >= ask.graceMs;
  }
}

/** What the report calls a gap, in its own words (`gaps:` of its frontmatter, as gsd-verifier writes it); [] = none that code can read. */
export function openGaps(report: string): string[] {
  const head = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(lf(report))?.[1] ?? '', part = /^gaps:[ \t]*\n((?:[ \t]+.*\n?|[ \t]*-.*\n?|\n)*)/m.exec(`${head}\n`)?.[1] ?? '';
  const say = (t: string, k: string): string => (new RegExp(`^\\s*(?:-\\s+)?${k}:[ \\t]*(.+)$`, 'm').exec(t)?.[1] ?? '').trim().replace(/^'(.*)'$/, (_m, x: string) => x.replace(/''/g, "'")).replace(/^"(.*)"$/, (_m, x: string) => x.replace(/\\(.)/g, '$1'));
  return part.split(/^(?=[ \t]*-[ \t]+truth:)/m).flatMap((x) => { const truth = say(x, 'truth'), why = say(x, 'reason'); return truth === '' ? [] : [why === '' ? truth : `${truth}: ${why}`]; });
}
