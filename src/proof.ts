// The proofs of a phase (docs/plan-proof-before-merge.md, part 2). `phaseProof` is THE answer to "what did this
// phase prove, and what not": `gsdt-list <N>` (proofView), the saved page <P>-PROOF.md (proofPage) and the finish's
// short form (proofShort) print it and never look for themselves. It only tells; nothing here stops a finish.
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { acceptParse, acceptFiles, acceptReqIdsIn, acceptReqs, acceptSpec, acceptStep, roadmapPhaseSection } from './accept.ts';
import { cleanLine } from './attention.ts';
import { base, chomp, codeLines, finishCheck, git, isFile, lf, phaseCompletionProblem, phaseFileNames, planningOnly, planReviewPast, reviewsProblem, run, uatVerdict, validationPast, validationProblem, verificationReport, workflowFlag, confGet } from './common.ts';
import type { PhaseDir, Skip } from './common.ts';
import { groupReview, roundsProblem, roundsRead } from './group-review.ts';
import { baseRefs, beside, changedAfter, plainFile } from './code-changes.ts';
import { exampleCoverage } from './domain.ts';
import { FINDINGS_SUFFIX, answerCommits, codeReviewRead, findingsAnswers, findingsCheck, findingsHead, savedBy, shortSha } from './findings.ts';
import type { ReviewKind, Verdict } from './findings.ts';
import { heldLate, lateWords } from './late.ts';
import { flat, reviewRead, tables } from './planner.ts';
import type { ReviewRead } from './planner.ts';
import { hasLastLook, lastLeft, lastLookSaid, unsureWords } from './last-look.ts';
import { planProgress, roadmapPhaseTitle } from './roadmap.ts';
import { relUnder } from './spawn.ts';
import { uatResults } from './uat.ts';
import { invisibleChanges } from './ui-changes.ts';
import { shortConfIn, uiAgree, uiApprovalState, uiCheckState, uiCodeState, uiEvidence, uiExempt, uiFm, uiGate, uiGates, uiPhaseScreens, uiStepCmd } from './ui.ts';

export const PROOF_SUFFIX = '-PROOF.md';
/** `later` = not due yet; `off` = the project switched it off, or the phase does not need it */
export type RowState = 'good' | 'missing' | 'old' | 'failed' | 'open' | 'unknown' | 'later' | 'off';
export type Row = { name: string; state: RowState; why: string; /** the code (or commit) it saw, short */ code: string; /** the command that makes it */ run: string };
export type Asked = { id: string; text: string; /** `unsure` = the verification says more than "satisfied", as that a person has to look */ state: 'proved' | 'unsure' | 'failed' | 'no proof'; by: string };
export type Changed = { files: number; added: number; removed: number; packages: string[]; database: string[]; list: string[] };
export type FoundFinding = { kind: ReviewKind; id: string; severity: string; text: string; verdict: Verdict | 'no answer'; words: string };
/** the tests of a finish: what ran on the joined code, or why nothing did */
export type Tested = { command: string; when: string; code: string; commit: string; why?: string };
export type PhaseProof = {
  n: string; p: string; title: string; landed: boolean; code: string;
  asked: Asked[]; changed: Changed | null; rows: Row[]; notTested: string[]; findings: FoundFinding[]; problems: string[];
  /** the heading a new block of answers needs, for each review with findings that have none */
  toAnswer: string[];
  /** findings of a code review that a newer one was written over, with no proper answer; `under`: its commit, short */
  earlier: (ReviewRead['findings'][number] & { under: string })[];
};

const read = (f: string): string => {
  try {
    return lf(readFileSync(f, 'utf8'));
  } catch {
    return '';
  }
};
const short = (hash: string): string => hash.split('+')[0]?.slice(0, 10) ?? '';
const lines = (s: string): string[] => s.split('\n').filter((l) => l !== '');
const OUTSIDE = ['--', '.', ':(exclude).planning'];

/** The hash of a commit's files outside .planning/, as `uiCodeState` gives it for a clean checkout ('' = unknown). */
export function commitCode(repo: string, commit: string): string {
  const objects = chomp(git(repo, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']).stdout);
  if (objects === '') return '';
  const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-proof-'));
  try {
    mkdirSync(`${tmp}/objects`);
    const env = { ...process.env, GIT_INDEX_FILE: `${tmp}/index`, GIT_OBJECT_DIRECTORY: `${tmp}/objects`, GIT_ALTERNATE_OBJECT_DIRECTORIES: objects };
    const g = (a: string[]) => run('git', ['-C', repo, ...a], { env });
    if (g(['read-tree', commit]).status !== 0 || g(['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ':(top).planning']).status !== 0) return '';
    shortConfIn(repo, env);
    const w = g(['write-tree']);
    return w.status === 0 ? chomp(w.stdout) : '';
  } catch {
    return '';
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export const TEST_FILE = /(^|\/)(tests?|specs?|__tests__|e2e|cypress)\/|(^|\/)test[_-][^/]*$|[._-](test|tests|spec)\.[^/]+$/i;
/** What needs no review: in a phase held to the late reviews (src/late.ts) their one short list; in any other one the wide list, as ever. */
export const noReviewFor = (main: string, checkout: string, pd: string, p: string): ((f: string) => boolean) => (heldLate(main, checkout, pd, p) ? plainFile : (f) => TEST_FILE.test(f));
/** null = git cannot tell. What changed after `from` and, in a phase held to the late reviews, what came in the commit of the report itself. */
const afterReport = (checkout: string, sha: string, from: string, bases: string[], known: string[], held: boolean): string[] | null => {
  const after = changedAfter(checkout, from, bases, known);
  return after === null ? null : [...new Set([...after, ...(!held || known.some((k) => sha.startsWith(k) || k.startsWith(sha)) ? [] : beside(checkout, sha))])].sort();
};
/**
 * The code that <P>-REVIEW.md did not see, as the row "code review" says it: `product` without the tests and the plain texts (noReviewFor),
 * `all` with them. Code in the review's own commit is such code too, unless an answer names that commit. The fixes
 * of its own findings are no such code: the commits an answer names and, with `fixed`, everything up to <P>-REVIEW-FIX.md.
 */
export function codeAfterReview(main: string, checkout: string, pd: string, p: string, fixed: boolean): { product: string[]; all: string[] } {
  const review = `${pd}/${p}-REVIEW.md`, fix = `${pd}/${p}-REVIEW-FIX.md`, sha = isFile(review) ? savedBy(checkout, review) : '';
  if (sha === '') return { product: [], all: [] };
  const inLine = (a: string, b: string): boolean => git(checkout, ['merge-base', '--is-ancestor', a, b]).status === 0;
  // the first fix list after the review: a line added to it later covers no code that came in between. A clean review has
  // no fixes: the list is one of an older review
  const till = fixed && isFile(fix) && !/^(?:clean|skipped)$/.test(uiFm(review, 'status')) ? git(checkout, ['log', '--reverse', '--format=%H', `${sha}..HEAD`, '--', fix]).stdout.split('\n')[0] ?? '' : '', from = till !== '' && inLine(sha, till) ? till : sha;
  const ledger = `${pd}/${p}${FINDINGS_SUFFIX}`, answers = findingsAnswers('code', sha, isFile(ledger) ? lf(readFileSync(ledger, 'utf8')) : '');
  const known = answers.flatMap((a) => answerCommits(a, (c) => inLine(c, 'HEAD')));
  const all = afterReport(checkout, sha, from, baseRefs(main, checkout), known, heldLate(main, checkout, pd, p)) ?? [], none = noReviewFor(main, checkout, pd, p);
  return { product: all.filter((x) => !none(x)), all };
}

const MANIFESTS = /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Cargo\.toml|go\.mod|Gemfile|composer\.json|pubspec\.yaml|Podfile|Package\.swift|[^/]+\.csproj|build\.gradle(\.kts)?|pom\.xml)$/;
const DATABASE = /(^|\/)(migrations?|migrate|prisma|drizzle|alembic)\/|\.sql$|(^|\/)schema\.(prisma|rb|ts)$/i;
// SQL that changes a database, in a line of code: a server that makes its tables itself has no migration file. Only with a
// name and what SQL puts after it: a button "Create table" is none. What is not seen here is "not checked" on the page.
// A name: x, shop.x, "public"."x", also behind a backslash (\x60 is the backtick); a quote that only ends the text is none of it.
const NAME = String.raw`((?:\\?["'\x60[][\w.$-]+\\?["'\x60\]]|[\w$-]+)(?:\.(?:\\?["'\x60[][\w.$-]+\\?["'\x60\]]|[\w$-]+))*)`;
const IF = String.raw`(?:\s+IF\s+(?:NOT\s+)?EXISTS)?\s+`;
const ENDS = String.raw`(?=\s*(?:\\?["'\x60;]|CASCADE\b|RESTRICT\b|$))`;
const SQL = [
  String.raw`(CREATE)\s+(?:(?:TEMP|TEMPORARY|UNLOGGED|VIRTUAL)\s+)?(TABLE)${IF}${NAME}(?=\s*\(|\s+(?:AS|USING)\b|\s*$)`,
  String.raw`(ALTER)\s+(TABLE)${IF}(?:ONLY\s+)?${NAME}(?=\s+(?:ADD|DROP|RENAME|ALTER|MODIFY|CHANGE|SET|ENABLE|DISABLE|OWNER)\b|\s*$)`,
  String.raw`(DROP|TRUNCATE)\s+(TABLE|INDEX|VIEW)${IF}${NAME}${ENDS}`,
  String.raw`(CREATE)\s+(?:UNIQUE\s+)?(INDEX)${IF}${NAME}(?=\s+ON\b)`,
  String.raw`(CREATE)\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+)?(VIEW)${IF}${NAME}(?=\s+AS\b|\s*$)`,
].map((x) => new RegExp(String.raw`\b${x}`, 'gi'));
// helpers of a library have names that a grid has too: they count only in a file that looks like database code
const DB_FILE = /(^|[/._-])(db|database|migrat\w*|schemas?|knex|drizzle|sequelize|sqlite|postgres|mysql|mongo\w*|indexeddb|idb)([/._-]|$)/i;
const DB_CALLS = /\b(createTable|dropTable|renameTable|alterTable|addColumn|removeColumn|dropColumn|renameColumn|createCollection|dropCollection|createObjectStore|deleteObjectStore|pgTable|sqliteTable|mysqlTable|create_table|drop_table|rename_table|add_column|remove_column|rename_column)\b\s*(?:\(\s*["'`:]|["'`:])([\w.$-]+)/g;
const NO_CODE = /\.(md|mdx|txt|rst|adoc|lock|snap)$|(^|\/)(tests?|__tests__|specs?|e2e|fixtures?)\/|[._-](test|spec)\.[^/]+$|(^|\/)test_[^/]+$/i;
const dbWords = (l: string, helpers: boolean): string[] => (/^[+-]\s*(\/\/|\/?\*|#|--|<!--)/.test(l) ? [] : [
  // "Drop table" is a label, SQL is all big or all small; at the end of a line only the big ones count ("drop table rows")
  ...SQL.flatMap((re) => [...l.matchAll(re)]).filter((m) => m[1] === m[1]!.toUpperCase() || (m[1] === m[1]!.toLowerCase() && l.slice(m.index + m[0].length).trim() !== ''))
    .map((m) => ({ at: m.index, w: `${m[1]!.toUpperCase()} ${m[2]!.toUpperCase()} ${m[3]!.replace(/[\\"'`[\]]/g, '')}` })),
  ...(helpers ? [...l.matchAll(DB_CALLS)] : []).map((m) => ({ at: m.index, w: `${m[1]} ${m[2]}` })),
].sort((a, b) => a.at - b.at).map((x) => x.w));

/** What the changed lines say about a database, for each file of `files` (the order of git's own list). */
function dbLines(repo: string, from: string, to: string, files: string[]): Map<string, string> {
  const out = new Map<string, string>();
  // each part starts with "diff --git"; a line of a file has a sign before it, so it never starts a part
  const parts = (where: string[]): string[] => {
    const d = git(repo, ['diff', '-U0', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', from, to, '--', ...where]);
    return d.status === 0 ? `\n${d.stdout}`.split('\ndiff --git ').slice(1) : [];
  };
  const code = files.filter((f) => !NO_CODE.test(f));
  // one read for all, in git's order. A link that became a file has two parts: then each file is read alone
  const all = parts(OUTSIDE.slice(1)), whole = all.length === files.length;
  const of = whole ? files.map((f, i): [string, string] => [f, all[i] as string]) : code.map((f): [string, string] => [f, parts([`:(literal,top)${f}`]).join('\n')]);
  for (const [f, part] of of) {
    if (NO_CODE.test(f)) continue;
    const body = part.split('\n'), at = body.findIndex((l) => l.startsWith('@@'));
    if (at < 0) continue;
    const said = (sign: string): string[] => [...new Set(body.slice(at).filter((l) => l.startsWith(sign)).flatMap((l) => dbWords(l, DB_FILE.test(f))))];
    const now = said('+'), words = [...now, ...said('-').filter((w) => !now.includes(w)).map((w) => `${w}, taken out`)];
    if (words.length > 0) out.set(f, `${words.slice(0, 4).join(', ')}${words.length > 4 ? ', …' : ''}`);
  }
  return out;
}

function changes(repo: string, from: string, to: string): Changed | null {
  const d = git(repo, ['diff', '--numstat', '--no-renames', '--no-ext-diff', '-z', from, to, ...OUTSIDE]);
  if (d.status !== 0) return null;
  const out: Changed = { files: 0, added: 0, removed: 0, packages: [], database: [], list: [] };
  const deps = (ref: string, f: string): string[] => {
    try {
      const j = JSON.parse(git(repo, ['show', `${ref}:${f}`]).stdout) as Record<string, Record<string, string> | undefined>;
      return ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap((k) => Object.keys(j[k] ?? {}));
    } catch {
      return [];
    }
  };
  for (const row of d.stdout.split('\0').filter((x) => x !== '')) {
    const [a = '', r = '', ...name] = row.split('\t'), f = name.join('\t'); // a name may hold a tab
    out.files++;
    out.added += Number(a) || 0;
    out.removed += Number(r) || 0;
    out.list.push(f);
    if (/(^|\/)package\.json$/.test(f)) {
      const had = new Set(deps(from, f));
      out.packages.push(...deps(to, f).filter((x) => !had.has(x)));
    } else if (MANIFESTS.test(f)) out.packages.push(`${f} changed`);
  }
  const words = dbLines(repo, from, to, out.list);
  // the sure ones first: the page shows only a few
  out.database = [...out.list.filter((f) => DATABASE.test(f)), ...out.list.filter((f) => !DATABASE.test(f) && words.has(f)).map((f) => `${f} (${words.get(f)})`)];
  return out;
}

/**
 * What the owner test could not see, without the lines the UAT cleared: every check that names the line passed, one of them is
 * about it (names it first), and none is about a part. `fresh` = the UAT is newer than the owner test and the code. In doubt
 * a line stays, with what the UAT says about it beside it.
 */
export function notTried(said: string[], uat: { title: string; result: string }[], fresh: boolean): string[] {
  return said.flatMap((l) => {
    const id = /^A\d+(?!\w|\.\d)/.exec(l)?.[0];
    const about = id === undefined ? [] : uat.filter((x) => [...x.title.matchAll(/\bA\d+(?!\w|\.\d)/g)].some((m) => m[0] === id));
    if (about.length === 0) return [l];
    const all = about.every((x) => /^pass(ed)?$/.test(x.result) && !/\bparts?\b/i.test(x.title));
    const first = about.some((x) => [...(/^A\d+(?:\s*(?:,|&|and)\s*A\d+)*(?!\w|\.\d)/.exec(x.title)?.[0] ?? '').matchAll(/A\d+/g)].some((m) => m[0] === id));
    if (fresh && all && first) return [];
    return [`${l} [UAT${fresh ? '' : ', maybe on older code'}: ${about.map((x) => `"${x.title}" ${x.result === '' ? 'no result' : x.result}`).join(', ')}]`];
  });
}

type Said = { state: 'proved' | 'unsure' | 'failed'; words: string; /** instead of `says "<words>"` */ how?: string };
/** The examples a table row is about: the ids its first cell starts with (`EX-1, EX-2`, `EX-3 to EX-5`, and `EX-1, 2, 3` when nothing else stands there), never one it only mentions. */
function exampleIds(cell: string): string[] {
  const bare = /^\W*(EX-\d+(?:\s*(?:,|;|&|\+|and|to|through|–|—|-)\s*(?:and\s+)?(?:EX-)?\d+)+)\W*$/i.exec(cell)?.[1]?.replace(/(?<![\w-])\d+/g, 'EX-$&');
  const list = bare ?? /^\W*(EX-\d+(?:(?:\s*(?:,|;|&|\+|\/|and|to|through|–|—|-|\.\.\.?|…)\s*)+EX-\d+)*)/i.exec(cell)?.[1] ?? '';
  const out: string[] = [];
  for (const m of list.matchAll(/EX-(\d+)(?:\s*(?:to|through|–|—|-|\.\.\.?|…)\s*EX-(\d+))?/gi)) {
    const from = Number(m[1]), to = Number(m[2] ?? m[1]);
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) continue; // too big to count: it would be another number, and + 1 the same one
    for (let i = from; i <= Math.min(to, from + 200); i++) out.push(`EX-${i}`);
  }
  return out;
}
/** `2. Which month` in a table of the requirements: R2 only when the words are R2's own title, or how it begins (two words at least). */
function byNumber(cell: string, reqs: { id: string; text: string }[]): { id: string; sure: boolean } | null {
  const m = /^\W*(\d+)[.)]\s+(.+)$/.exec(cell.replace(/[*_`]/g, '')), id = `R${Number(m?.[1] ?? 0)}`, req = reqs.find((x) => x.id === id);
  if (m === null || req === undefined) return null;
  const plain = (t: string): string[] => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const row = plain(m[2] as string), title = plain((req.text.split(':')[0] ?? '').replace(/[*_`]/g, ''));
  return { id, sure: row.length > 0 && row.every((w, i) => w === title[i]) && (row.length === title.length || row.length >= 2) };
}
/** What the verifier's tables say about each id. Only a status that is nothing but "satisfied" proves one: with more
 *  words ("SATISFIED in the file; save-again NEEDS HUMAN") those words are shown. Of two rows the worse one counts. */
function verified(report: string, ids: string[], reqs: { id: string; text: string }[]): Map<string, Said> {
  const out = new Map<string, Said>(), weak = new Map<string, Said>();
  const worse = { proved: 0, unsure: 1, failed: 2 };
  for (const t of tables(report)) {
    const at = t.head.findIndex((h) => /^\W*(status|result|verdict)\W*$/i.test(h));
    const proofs = t.head.flatMap((h, i) => (i > 0 && /\b(proofs?|evidence|tests?|walks?)\b/i.test(h) ? [i] : []));
    for (const r of t.rows) {
      const examples = exampleIds(r[0] ?? '');
      const cell = at > 0 ? r[at] ?? '' : r.slice(1).find((c) => /^\W*(satisfied|verified|pass(ed)?|blocked|fail(ed)?|not satisfied|unsatisfied)\W*$/i.test(c)) ?? '';
      const words = flat(cell.replace(/[*_`]/g, ''));
      if (!/\w/.test(words)) {
        // it names a test and never says that it passed: that proves nothing, and "nothing names it" would not be true
        if (proofs.some((i) => /\w/.test(r[i] ?? ''))) for (const id of examples) weak.set(id, { state: 'unsure', words: '', how: 'names a proof, but no result' });
        continue;
      }
      const state = /^\W*(satisfied|verified|pass(ed)?)\W*$/i.test(words) ? 'proved' : /^\W*(blocked|fail(ed)?|not satisfied|unsatisfied)\b/i.test(words) ? 'failed' : 'unsure';
      const numbered = /requirement/i.test(t.head[0] ?? '') ? byNumber(r[0] ?? '', reqs) : null;
      if (numbered !== null && !numbered.sure) weak.set(numbered.id, { state: 'unsure', words: '', how: `names a row "${clip(flat((r[0] ?? '').replace(/[*_`]/g, '')), 60)}", and it is not clear that it is ${numbered.id}` });
      for (const id of [...acceptReqIdsIn(r[0] ?? '', ids), ...(numbered?.sure ? [numbered.id] : []), ...examples]) if (worse[state] >= worse[out.get(id)?.state ?? 'proved']) out.set(id, { state, words });
    }
  }
  return new Map([...weak, ...out]); // what another row says plainly counts
}

/** What a roadmap asks of the phase, without what only tells how far it is. Code is asked for as it stands. */
function criteria(roadmap: string, p: string): string {
  const ls = roadmapPhaseSection(roadmap, p).split('\n').slice(1), { code, open } = codeLines(ls);
  return ls.flatMap((l, i) => (code[i] === true || (open >= 0 && i >= open) ? [l] : l.trim() === '' || /^\*{0,2}(status|completed)\*{0,2}:/i.test(l) ? [] : [l.trimEnd().replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[[xX]\](?=\s)/, '$1[ ]')])).join('\n');
}

export type ProofInput = {
  main: string;
  /** a checkout that has the phase's files: its worktree, or the main checkout for a phase that landed */
  checkout: string;
  phase: PhaseDir;
  /** the phase is on the base already: nothing is held against newer code */
  landed?: boolean;
  /** the finish: what ran on the joined code */
  tested?: Tested;
  /** the finish: the gates GSD_SKIP_GUARD=1 opened */
  skipped?: Skip[];
};

export const skipWords = (s: Skip): string => `a check was opened with GSD_SKIP_GUARD=1: ${s.gate} (${flat(s.why)})`;

export function phaseProof(o: ProofInput): PhaseProof {
  const { main, checkout, landed = false } = o;
  const { pd, p, n } = o.phase;
  const f = (s: string): string => `${pd}/${p}-${s}`;
  const rows: Row[] = [];
  const row = (name: string, state: RowState, why = '', code = '', runIt = ''): void => void rows.push({ name, state, why: flat(why), code, run: runIt });
  const notTested: string[] = [];
  const files = ((): string[] => {
    try {
      return phaseFileNames(pd);
    } catch {
      return [];
    }
  })();
  const b = base(main);
  const bases = baseRefs(main, checkout);
  // where the phase left the base: the later of the two, since the local base or origin's may be behind
  const start = landed ? '' : bases.map((r) => chomp(git(checkout, ['merge-base', r, 'HEAD']).stdout)).filter((x) => x !== '')
    .reduce((x, y) => (x === '' || git(checkout, ['merge-base', '--is-ancestor', x, y]).status === 0 ? y : x), '');
  const code = commitCode(checkout, 'HEAD');

  // tests: only the finish runs them, on the joined code
  if (o.tested) {
    if (o.tested.why) {
      row('tests', 'off', o.tested.why);
      notTested.push(`no tests ran: ${o.tested.why}`);
    } else row('tests', 'good', `${o.tested.command} passed on the joined code`, short(o.tested.code));
  } else if (landed) row('tests', 'unknown', 'the finish kept no record of them (it landed before proof pages)');
  else {
    const c = finishCheck(main, checkout, true, () => bases.length > 0 && planningOnly(checkout, bases[0] as string, 'HEAD'));
    if (c.kind === 'none') {
      row('tests', 'off', c.why);
      notTested.push(`no tests: ${c.why}`);
    } else if (c.kind === 'refuse') row('tests', 'missing', (lines(c.stderr)[0] ?? '').replace(/^✗ /, ''));
    else row('tests', 'later', `the finish runs ${c.kind === 'tests' ? c.cmd : c.name} on the joined code`);
  }

  // plans, verification, UAT
  const { done, total } = planProgress(files);
  row('plans', total === 0 ? 'missing' : done < total ? 'missing' : 'good', total === 0 ? 'the phase has no plan' : done < total ? `${total - done} of ${total} plans did not run` : `${total} ran`, '', total === 0 ? `/gsd-plan-phase ${n}` : `/gsd-execute-phase ${n}`);
  const reports = files.filter((x) => x === 'VERIFICATION.md' || x.endsWith('-VERIFICATION.md'));
  // the one that Core reads: an older report proves nothing
  const reportName = verificationReport(checkout, pd, reports);
  const report = reportName ? read(`${pd}/${reportName}`) : '';
  const verdict = (/^status:[ \t]*["']?([a-z_]+)/im.exec(/^---\n([\s\S]*?)\n---/.exec(report)?.[1] ?? '')?.[1] ?? /^\**status:?\**:?[ \t]*["']?([a-z_]+)/im.exec(report)?.[1] ?? '').toLowerCase();
  const digest = /^covered_digest:\s*["']?(?:v\d+:)?(?:sha256:)?([0-9a-f]+)/m.exec(report)?.[1] ?? '';
  const uat = uatResults(pd, p);
  const issue = landed ? null : phaseCompletionProblem(checkout, o.phase);
  const verifier = `/gsd-execute-phase ${n}`;
  const uatRun = `/gsd-verify-work ${n}`;
  if (reports.length === 0) row('verification', 'missing', `no ${p}-VERIFICATION.md`, '', verifier);
  else if (reportName === null) row('verification', 'unknown', `${reports.length} reports, and nobody can tell which one counts`, '', verifier);
  else if (issue?.stale) row('verification', 'old', issue.note, short(digest), issue.run);
  else if (issue?.step === 'gaps') row('verification', 'failed', issue.note, short(digest), issue.run);
  else if (verdict === 'gaps_found' || verdict === 'failed') row('verification', 'failed', `${reportName} says ${verdict}`, short(digest), `/gsd-plan-phase ${n} --gaps`);
  else if (issue?.step === 'unavailable') row('verification', 'unknown', issue.note, short(digest));
  else if (verdict === 'human_needed') row('verification', 'open', `a person still has to check something (${reportName} says human_needed)`, short(digest), uatRun);
  else if (!['passed', 'verified'].includes(verdict)) row('verification', 'unknown', `${reportName} says ${verdict === '' ? 'no result' : `"${verdict}"`}`, short(digest), verifier);
  else if (digest === '' && !landed) row('verification', 'old', 'it names no code, so nobody can tell which code it saw', '', verifier);
  else row('verification', 'good', issue?.unticked ? 'passed; the roadmap row is not ticked yet' : '', short(digest));
  const bad = uat.filter((x) => x.result === 'issue' || x.result === 'failed'), left = uat.filter((x) => x.result !== 'issue' && x.result !== 'failed' && x.result !== 'pass' && x.result !== 'passed');
  const core = uat.length > 0 ? uatVerdict(checkout, n) : null;
  if (uat.length === 0) row('UAT', files.some((x) => x.endsWith('UAT.md')) ? 'open' : 'missing', files.some((x) => x.endsWith('UAT.md')) ? 'its file has no result' : `no ${p}-UAT.md`, '', uatRun);
  else if (uat.some((x) => x.result === 'unreadable')) row('UAT', 'unknown', `${uat.filter((x) => x.result === 'unreadable').map((x) => x.title).join(', ')} cannot be read`);
  else if (issue?.step === 'verify-work' && bad.length === 0) row('UAT', 'open', left.length > 0 ? `${left.length} of ${uat.length} checks have no pass` : issue.note, '', issue.run);
  else if (core?.passed) row('UAT', 'good', `${uat.length - left.length - bad.length} of ${uat.length} checks passed${bad.length > 0 ? `, ${bad.length} failed first and a later plan resolved it` : ''}${left.length > 0 ? `, ${left.length} put off` : ''}`);
  else if (core ? core.failed.length > 0 : bad.length > 0) row('UAT', 'failed', (core?.failed ?? bad.map((x) => x.title)).join('; '), '', uatRun);
  else if (core || left.some((x) => x.result !== 'deferred')) row('UAT', 'open', left.length > 0 ? `${left.length} of ${uat.length} checks have no pass` : 'gsd-core does not count it as passed', '', uatRun);
  else row('UAT', 'good', `${uat.length - left.length} of ${uat.length} checks passed`);
  for (const x of left) notTested.push(`UAT: ${x.title} (${x.result === '' ? 'no result' : x.result})`);

  // the two reviews and their answers
  const text = read(f(FINDINGS_SUFFIX.slice(1)));
  const onBranch = (c: string): boolean => git(checkout, ['merge-base', '--is-ancestor', c, 'HEAD']).status === 0;
  const byGroup = groupReview(pd, p), planRead = byGroup === null ? reviewRead : roundsRead;
  const found: FoundFinding[] = [];
  const problems: string[] = [];
  const toAnswer: string[] = [];
  /** The reviews before this one, from git: a second review is written over the first, and its findings were part of the
   *  phase too. A finding that a newer one still has is counted there. Words only: it changes no state. */
  const earlier: PhaseProof['earlier'] = [];
  const before = (kind: ReviewKind, full: string, now: ReviewRead, whole: string): string => {
    const key = (x: { id: string; text: string }): string => `${x.id} ${x.text}`;
    const seen = new Set(now.findings.map(key)), said: string[] = [], unread: string[] = [];
    // one review that was edited later is still one: it keeps the time it was made. A day alone, or midnight, tells nothing
    const time = (t: string): string => {
      const v = (/^reviewed(?:_at)?:(.*)$/m.exec(/^---\n([\s\S]*?)\n---/.exec(t)?.[1] ?? '')?.[1] ?? '').trim().replace(/^["']|["']$/g, '');
      return /\d:\d\d/.test(v) && !/[T ]00:00(:00|$)/.test(v) ? v : '';
    };
    const times = new Set([time(read(full))]);
    const rel = path.relative(checkout, full).split(path.sep).join('/');
    const shas = lines(git(checkout, ['log', '--format=%H', '--diff-filter=d', '--', full]).stdout).filter((c) => c !== whole);
    const old: { sha: string; findings: ReviewRead['findings']; check: ReturnType<typeof findingsCheck> }[] = [];
    for (const c of shas.slice(0, 100)) {
      const file = git(checkout, ['show', `${c}:${rel}`]);
      const was = lf(file.stdout), when = time(was);
      if (file.status === 0 && when !== '' && times.has(when)) continue;
      times.add(when);
      const one = file.status === 0 ? (kind === 'plan' ? planRead : codeReviewRead)(was) : null;
      if (one === null || one.unread.length > 0 || one.state === 'unread') unread.push(`${shortSha(checkout, c)}${one !== null && one.state === 'findings' ? ' (only partly)' : ''}`);
      // held to what the newest review is held to: "fixed" with no commit is no answer
      if (one?.state === 'findings') old.push({ sha: c, findings: one.findings, check: findingsCheck(kind, one.findings, c, text, onBranch, one.parts) });
    }
    if (shas.length > 100) unread.push(`${shas.length - 100} older versions`);
    const answered = (v: (typeof old)[number], id: string): boolean => !v.check.problems.some((x) => x.startsWith(`${kind} ${id}:`) || x.startsWith(`${kind} ${id} `));
    for (const v of old) {
      const own = v.findings.filter((x) => !seen.has(key(x))), none: string[] = [];
      if (own.length === 0) continue;
      for (const x of own) {
        seen.add(key(x));
        // a review with no time that was edited: the answer may stand under another version of it
        const at = old.find((o) => o.findings.some((y) => key(y) === key(x)) && answered(o, x.id)) ?? v;
        const a = at.check.answers.find((y) => y.id === x.id);
        if (!answered(at, x.id)) {
          none.push(x.id);
          if (kind === 'code') earlier.push({ ...x, under: shortSha(checkout, v.sha) });
        }
        found.push({ kind, ...x, verdict: a?.verdict ?? 'no answer', words: a?.words ?? '' });
      }
      said.push(`${own.length} in ${shortSha(checkout, v.sha)}, ${none.length === 0 ? 'all answered' : `${none.length} with no proper answer: ${some(none)}`}`);
    }
    // no finding and not readable are never the same. Said to the owner, and no state hangs on it
    const lost = unread.length === 0 ? '' : `could not be read: ${some(unread)}`;
    if (lost !== '') notTested.push(`an earlier ${kind} review ${lost}`);
    return `${said.length === 0 ? '' : `; before it ${said.join('; ')}`}${lost === '' ? '' : `; an earlier review ${lost}`}`;
  };
  const reviewed = (kind: ReviewKind, file: string, r: ReviewRead, name: string, runIt: string): { sha: string; fixes: string[] } => {
    const full = f(file);
    const state = git(checkout, ['status', '--porcelain', '--', full]);
    const dirty = state.status !== 0 || state.stdout !== '';
    const whole = dirty ? '' : savedBy(checkout, full);
    const sha = whole === '' ? '' : shortSha(checkout, whole);
    const c = findingsCheck(kind, r.findings, whole, text, onBranch, r.parts);
    for (const x of r.findings) {
      const a = c.answers.find((y) => y.id === x.id);
      found.push({ kind, ...x, verdict: a?.verdict ?? 'no answer', words: a?.words ?? '' });
    }
    if (r.findings.length > 0 && c.answers.length === 0) problems.push(`${kind} ${r.findings.map((x) => x.id).join(', ')}: no answer`);
    else problems.push(...c.problems);
    if (c.problems.length > 0) toAnswer.push(sha === '' ? `commit ${p}-${file} first: the answers name its commit` : findingsHead(kind, sha));
    if (r.state === 'unread') row(name, 'unknown', `${p}-${file} cannot be read: no finding in it, and it does not say there is none`, sha, runIt);
    else if (r.state === 'skipped') row(name, 'missing', 'nothing was reviewed (status: skipped)', sha, runIt);
    else if (r.unread.length > 0) row(name, 'unknown', `a part cannot be read: ${r.unread.join(', ')}`, sha, runIt);
    else if (c.problems.length > 0) row(name, 'open', `${c.problems.length} of its findings ${c.problems.length === 1 ? 'has' : 'have'} no proper answer`, sha);
    else if (sha === '') row(name, 'unknown', `${p}-${file} is not committed as it is now, so nobody can tell which code it saw`);
    else row(name, 'good', r.findings.length === 0 ? 'it found nothing' : `${r.findings.length} finding${r.findings.length === 1 ? '' : 's'}, all answered`, sha);
    const last = rows[rows.length - 1] as Row;
    last.why += before(kind, full, r, whole);
    return { sha: whole, fixes: findingsAnswers(kind, whole, text).flatMap((a) => answerCommits(a, onBranch)) };
  };
  // of a phase in groups each round has to be there, also when a plan ran since: then nobody is sent back, but it is said
  const again = byGroup === null ? `/gsd-review --phase ${n}` : byGroup.begun ? '' : `gsdt-flow-next ${n}`;
  const unusable = byGroup !== null ? roundsProblem(byGroup) : reviewsProblem(f('REVIEWS.md'), confGet(main, 'review_provider'), planReviewPast(checkout, pd, p));
  if (!isFile(f('REVIEWS.md'))) row('plan review', 'missing', `no ${p}-REVIEWS.md`, '', again);
  else if (unusable !== null) row('plan review', byGroup?.rounds.every((x) => x.state === 'good' || x.state === 'old') && byGroup.odd.length === 0 ? 'old' : 'missing', `${p}-REVIEWS.md is no usable review: ${unusable}`, '', again);
  else reviewed('plan', 'REVIEWS.md', planRead(read(f('REVIEWS.md'))), 'plan review', again);
  if (hasLastLook(pd, p)) {
    const { look, unsure, old } = lastLookSaid(pd, p), { left, broken } = lastLeft(pd, p);
    const doubts = [...(old ? ['the plans changed since that look (by hand, or a new one came)'] : []), ...(unsure === '' ? [] : [unsureWords(unsure)])].join('; ');
    // a phase that is being built cannot make it any more
    const go = total > 0 && done === 0 ? `gsdt-plan ${n} --last-look` : '';
    // the build shows such a one with a test, or a person does: this page saw neither, so it never calls it proven
    if (left.length + broken.length > 0) row('last look', 'open', `found and not mended before the build: ${[...left.map((x) => `${x.id} (plan ${x.plan}) ${x.what}${x.screen !== undefined ? ` [a person loses: ${x.screen.lost}; the owner: ${x.screen.owner || 'not asked'}]` : x.test === '' ? '' : ` [a test has to show it: ${x.test}]`}`), ...broken.map((x) => `${x} cannot be read`), ...(doubts === '' ? [] : [doubts])].join('; ')}`);
    else if (look === 'done') row('last look', old ? 'old' : unsure === 'not looked at' ? 'missing' : unsure === 'not known' ? 'unknown' : 'good', doubts);
    else row('last look', 'missing', look === 'part' ? 'it was cut off' : 'nobody held all plans beside each other right before the build', '', go);
    for (const x of left) if (x.test === '') notTested.push(`last look ${x.id}: ${x.what}: a person checks it: ${x.screen === undefined ? x.hand : `what is lost is ${x.screen.lost}`}`);
  }
  if (!isFile(f('REVIEW.md'))) row('code review', 'missing', `no ${p}-REVIEW.md`, '', `/gsd-code-review ${n}`);
  else {
    const { sha, fixes } = reviewed('code', 'REVIEW.md', codeReviewRead(read(f('REVIEW.md'))), 'code review', `/gsd-code-review ${n}`);
    const r = rows[rows.length - 1] as Row;
    const late = sha === '' || landed ? [] : afterReport(checkout, sha, sha, bases, fixes, heldLate(main, checkout, pd, p));
    if (late === null) {
      if (r.state === 'good') Object.assign(r, { state: 'unknown', why: 'git cannot say what changed after it' });
    } else {
      const none = noReviewFor(main, checkout, pd, p), product = late.filter((x) => !none(x));
      if (r.state === 'good' && product.length > 0) Object.assign(r, { state: 'old', why: `changed after it or in its own commit, and no answer names that commit: ${some(product)}`, run: `/gsd-code-review ${n}` });
      else if (r.state === 'good' && late.length > 0) r.why += `; after it only tests or plain texts changed (${late.length} file${late.length === 1 ? '' : 's'})`;
    }
  }

  // the late reviews of a phase with screens (src/late.ts): what the owner let go is never good
  if (!landed) notTested.push(...lateWords(main, checkout, pd, p));

  // screens, the owner test, the owner's yes
  const screens = uiPhaseScreens(pd, p);
  const agree = screens && !landed ? uiAgree(checkout, pd, p, true) : null;
  // the verdict of the owner test is about this code, good or bad
  let ownerNow = false;
  for (const x of invisibleChanges(pd, p)) notTested.push(`changed after a yes to the screens and called invisible: ${x.file}: ${x.words} (${x.checked})`);
  if (agree?.open && uiGates(main) === 'off') row('screens', 'open', agree.why, '', `gsdt-flow-next ${n}`);
  else if (screens && uiGates(main) === 'off') {
    row('screens', 'off', 'ui_gates = off');
    notTested.push('the screens: ui_gates = off');
  } else if (screens && (landed || !uiExempt(checkout, pd, p))) {
    const saw = uiFm(f('UI-CHECK.md'), 'code');
    const [step = '', state = '', ...rest] = (agree?.open ? `agree|open|${agree.why}` : landed ? uiGate(checkout, pd, p, landed) : uiEvidence(checkout, pd, p)).split('|');
    const why = rest.join('|');
    const check = uiCheckState(checkout, pd, p, landed);
    if (step !== '' && step !== 'ui-approve') row('screens', state === 'stale' ? 'old' : state === 'failed' || state === 'bad' ? 'failed' : state === 'missing' ? 'missing' : 'open', why, short(saw), step === 'agree' ? `gsdt-flow-next ${n}` : uiStepCmd(step, n));
    else if (check === 'skipped') {
      row('screens', 'off', 'the check was skipped');
      notTested.push(`the screens: skipped, ${uiFm(f('UI-CHECK.md'), 'reason') || 'no reason given'}`);
    } else if (saw === '' && !landed) row('screens', 'old', 'the check names no code, so nobody can tell which code it saw', '', uiStepCmd('ui-check', n));
    else row('screens', 'good', '', short(saw));
    const as = acceptStep(checkout, pd, p, main, undefined, landed);
    const accept = acceptParse(read(acceptFiles(pd, p).acc));
    // it is compared with the check's code: when the check is old, so is the test
    const blind = !landed && uiCodeState(checkout) === '';
    const oldCode = !landed && (check === 'stale' || blind);
    if (blind && rows[rows.length - 1]?.state === 'good') Object.assign(rows[rows.length - 1] as Row, { state: 'unknown', why: 'git cannot tell the code of today' });
    ownerNow = !oldCode && !as.error && (as.state === 'ok' || as.state === 'failed');
    if (as.state === 'none') row('owner test', 'off', as.why);
    else if (as.state === 'ok' && oldCode) row('owner test', 'old', blind ? 'git cannot tell the code of today' : 'the code changed after it', short(accept.header.get('code') ?? ''), `gsdt-accept run ${n}`);
    else if (as.state === 'ok' && !(accept.header.get('code') ?? '') && !landed) row('owner test', 'old', 'it names no code, so nobody can tell which code it saw', '', `gsdt-accept run ${n}`);
    else row('owner test', as.state === 'ok' ? 'good' : as.state === 'stale' ? 'old' : as.state === 'failed' ? 'failed' : 'missing', as.why, short(accept.header.get('code') ?? ''), as.open ? `gsdt-accept run ${n}` : '');
    const unseen = [...as.unclear, ...(as.untested ?? [])];
    // a UAT that does not count proves none of them
    const inUat = rows.find((x) => x.name === 'UAT')?.state === 'good' ? uat : [];
    // is the UAT the last word? Its file came after the owner test, and no product code changed since
    const uatFile = f('UAT.md'), uatSha = savedBy(checkout, uatFile), testSha = savedBy(checkout, acceptFiles(pd, p).acc);
    const fresh = inUat.length > 0 && !landed && uatSha !== '' && testSha !== ''
      && git(checkout, ['status', '--porcelain', '--', uatFile, acceptFiles(pd, p).acc]).stdout === ''
      && git(checkout, ['merge-base', '--is-ancestor', testSha, uatSha]).status === 0
      && changedAfter(checkout, uatSha, bases, [])?.every((x) => TEST_FILE.test(x)) === true;
    const open = notTried(unseen, inUat, fresh);
    const tried = unseen.length - open.length, test = rows[rows.length - 1] as Row;
    if (tried > 0 && test.state === 'good') test.why = `${tried} line${tried === 1 ? '' : 's'} it could not see passed in the UAT`;
    for (const u of open) notTested.push(`owner test: ${u}`);
    const yes = uiApprovalState(pd, p);
    const oldYes = yes === 'stale' || (yes === 'ok' && oldCode);
    row("the owner's yes", oldYes ? 'old' : yes === 'ok' ? 'good' : yes === 'waived' ? 'off' : 'missing', oldYes ? `it was given for older ${yes === 'stale' ? 'pictures' : 'code'}` : yes === 'waived' ? 'the owner did not look' : '', '', (yes === 'ok' && !oldYes) || yes === 'waived' ? '' : uiStepCmd('ui-approve', n));
    if (yes === 'waived') notTested.push(`the owner did not look at the screens: ${uiFm(f('UI-APPROVAL.md'), 'reason')}`);
    for (const m of read(f('LAYOUT.md')).matchAll(/^waive:[ \t]*(\S.*)$/gm)) notTested.push(`a screen finding let go: ${m[1]}`);
  }

  // the test audit and security, when the project has them on
  if (workflowFlag(checkout, 'nyquist_validation') !== 'false') {
    const v = validationProblem(pd, p, checkout, landed || validationPast(pd, p));
    row('test audit', v === null ? 'good' : 'missing', v ?? '', '', v === null ? '' : `/gsd-validate-phase ${n}`);
  }
  if (workflowFlag(checkout, 'security_enforcement') !== 'false') {
    const has = isFile(f('SECURITY.md'));
    const front = /^---\n([\s\S]*?)\n---/.exec(read(f('SECURITY.md')))?.[1] ?? '';
    const threats = /^threats_open:[ \t]*["']?(\d+)["']?[ \t]*(?:#.*)?$/m.exec(front)?.[1];
    const status = (/^status:[ \t]*["']?([\w-]+)/m.exec(front)?.[1] ?? '').toLowerCase();
    const [state, why]: [RowState, string] = !has ? ['missing', `no ${p}-SECURITY.md`] : status === 'draft' ? ['missing', `${p}-SECURITY.md is still a draft`] : threats === undefined ? ['unknown', `${p}-SECURITY.md does not say how many threats are open`] : Number(threats) > 0 ? ['failed', `${threats} open threat(s)`] : /^(fail|open|block|escalat|error)/.test(status) ? ['failed', `${p}-SECURITY.md says ${status}`] : ['good', ''];
    row('security', state, why, '', state === 'good' ? '' : `/gsd-secure-phase ${n}`);
  }
  for (const s of o.skipped ?? []) notTested.push(skipWords(s));

  // what changed; a landed phase: its merge
  let changed: Changed | null = null;
  if (!landed && start !== '') changed = changes(checkout, start, 'HEAD');
  else if (landed) {
    const merge = lines(git(checkout, ['log', '--merges', '--format=%H %s', 'HEAD']).stdout).find((l) => new RegExp(`^\\S+ Merge phase-0*${n.replace(/\./g, '\\.')}-\\S+ into `).test(l))?.split(' ')[0];
    if (merge !== undefined) changed = changes(checkout, `${merge}^1`, merge);
  }

  // what was asked
  const spec = acceptSpec(checkout, pd, p), reqs = acceptReqs(spec.text);
  // only evidence whose own row is good: an old test says nothing about what is asked now
  const stateOf = (name: string): RowState | undefined => rows.find((x) => x.name === name)?.state;
  const byTest = new Map((ownerNow ? acceptParse(read(f('ACCEPTANCE.md'))).reqs : []).map((x) => [x.id, x]));
  // `R1 Bill entry (CALC-01)`: the verifier may know it by the id in its text
  const idsOf = (r: { id: string; text: string }): string[] => [r.id, ...(r.text.match(/\b[A-Z]{2,8}-\d+\b/g) ?? []).filter((x) => !x.startsWith('EX-'))];
  // a report from before the requirements changed says nothing about them, nor does one for other code
  const vRow = stateOf('verification');
  const saved = reportName ? savedBy(checkout, `${pd}/${reportName}`) : '';
  const asks = ['SPEC.md', 'BRIEF.md'].map(f).filter(isFile);
  const changedSince = (r: { status: number; stdout: string }): boolean => r.status !== 0 || r.stdout !== '';
  // with no SPEC the roadmap asks: its words at the check, not only its place in the list
  const then = (file: string): { status: number; stdout: string } => git(checkout, ['show', `${saved}:${file}`]);
  const roadmapLater = saved !== '' && spec.thin === true && (then(relUnder(checkout, f('SPEC.md'))).stdout.trim() !== '' || criteria(then('.planning/ROADMAP.md').stdout, p) !== criteria(read(`${checkout}/.planning/ROADMAP.md`), p));
  const askedLater = saved === '' || roadmapLater || (asks.length > 0 && (changedSince(git(checkout, ['log', '--format=%h', `${saved}..HEAD`, '--', ...asks])) || changedSince(git(checkout, ['status', '--porcelain', '--', ...asks]))));
  // `open` = human_needed: its other rows were checked all the same; a failed report only names what failed
  const counts = !askedLater && (vRow === 'good' || vRow === 'failed' || (vRow === 'open' && (digest !== '' || landed)));
  // the report passed and every hand check has a pass: what needed a person had one
  const handDone = vRow === 'good' && stateOf('UAT') === 'good' && left.length === 0 && bad.length === 0;
  const says = new Map([...(counts ? verified(report, reqs.flatMap(idsOf), reqs) : [])].filter(([, s]) => vRow !== 'failed' || s.state === 'failed')
    .map(([id, s]): [string, Said & { by: string }] => (s.state === 'unsure' && handDone && /\bhuman\b/i.test(s.words) ? [id, { state: 'proved', words: '', by: 'the verification and the UAT' }] : [id, { ...s, by: 'the verification' }])));
  /** the worst answer counts: a proof elsewhere never hides a failure or an open half */
  const answer = (x: { id: string; text: string }, ids: string[], by: string): Asked => {
    const all = ids.flatMap((id) => says.get(id) ?? []);
    const bad = all.find((s) => s.state === 'failed') ?? all.find((s) => s.state === 'unsure');
    if (bad) return { id: x.id, text: x.text, state: bad.state, by: bad.state === 'failed' ? bad.by : bad.how !== undefined ? `${bad.by} ${bad.how}` : `${bad.by} says "${clip(bad.words, 80)}"` };
    return { id: x.id, text: x.text, state: by !== '' || all.length > 0 ? 'proved' : 'no proof', by: by || (all[0]?.by ?? '') };
  };
  const asked: Asked[] = reqs.map((r) => {
    const t = byTest.get(r.id);
    const by = `owner test ${t?.by.join(', ') ?? ''}`.trim();
    return t?.state === 'failed' ? { ...r, state: 'failed', by } : answer(r, idsOf(r), t?.state === 'passed' ? by : '');
  });
  for (const e of exampleCoverage(checkout, pd, p).examples) {
    // the ids start again in every phase: this phase's own report, or a test this phase wrote or changed
    const own = e.tests.filter((x) => changed?.list.includes(x));
    asked.push(answer({ id: e.id, text: flat(e.text) }, [e.id], own.length > 0 ? some(own) : says.has(e.id) ? '' : e.byHand.replace(/^.*?:\s*/, '')));
  }
  const unsure = asked.filter((a) => a.state === 'unsure');
  for (const by of new Set(unsure.map((a) => a.by))) notTested.push(`${unsure.filter((a) => a.by === by).map((a) => a.id).join(', ')}: ${by}`);
  const bare = asked.filter((a) => a.state === 'no proof');
  if (bare.length > 0) notTested.push(`asked, and nothing names it as proved: ${bare.map((a) => a.id).join(', ')}`);

  return { n, p, title: roadmapPhaseTitle(read(`${checkout}/.planning/ROADMAP.md`), n) ?? path.basename(pd), landed, code, asked, changed, rows, notTested: [...new Set(notTested)], findings: found, problems, toAnswer, earlier };
}

const some = (xs: string[], max = 3): string => `${xs.slice(0, max).join(', ')}${xs.length > max ? ` and ${xs.length - max} more` : ''}`;
const BAD: RowState[] = ['missing', 'old', 'failed', 'open', 'unknown'];
/** what is not good; a review whose findings lack an answer is left to `problems`, which names them */
export const badRows = (r: PhaseProof): Row[] => r.rows.filter((x) => BAD.includes(x.state) && !(x.state === 'open' && x.name.endsWith(' review')));
const MARK: Record<RowState, string> = { good: '✔', missing: '✖', old: '✖', failed: '✖', open: '✖', unknown: '?', later: '·', off: '–' };
const rowWords = (x: Row): string => `${x.state === 'good' || x.state === 'off' || x.state === 'later' ? '' : `${x.state}${x.why === '' ? '' : ': '}`}${x.why}${x.code === '' ? '' : `${x.why === '' ? '' : ' '}[${x.name === 'plan review' || x.name === 'code review' ? 'commit' : 'code'} ${x.code}]`}`;
const clip = (s: string, w: number): string => (Array.from(s).length <= w ? s : `${Array.from(s).slice(0, w - 1).join('')}…`);
const changedWords = (c: Changed | null): string[] =>
  c === null ? ['not known'] : [`${c.files} file${c.files === 1 ? '' : 's'}, +${c.added} −${c.removed}`, `new packages: ${c.packages.length === 0 ? 'none' : c.packages.join(', ')}`, `database: ${c.database.length === 0 ? 'not checked: looking for SQL and migration files found none, others are possible' : `${some(c.database)}; found by looking for SQL and migration files, others are possible`}`];

type Part = { title: string; items: string[] };
/** The page's parts, for the terminal and the saved file. */
function parts(r: PhaseProof): Part[] {
  const wrong = r.findings.filter((x) => x.verdict === 'wrong');
  const look = [
    ...badRows(r).map((x) => `${x.name} — ${rowWords(x)}${x.run === '' ? '' : ` → ${x.run}`}`),
    ...r.problems.map((x) => `finding ${x}`),
    ...(r.toAnswer.length > 0 ? [`write the answers in ${r.p}${FINDINGS_SUFFIX}, under: ${r.toAnswer.join('  and  ')}`] : []),
    ...r.notTested.map((x) => `not tested — ${x}`),
    ...wrong.map((x) => `called wrong — ${x.kind} ${x.id} "${clip(x.text, 90)}": ${x.words}`),
  ];
  // a finding of the plan review is mended in the plan: that says nothing about the code
  const says = (x: FoundFinding): string => (x.kind === 'plan' && x.verdict === 'fixed' ? 'fixed in the plan' : x.verdict);
  const count = (v: string): number => r.findings.filter((x) => says(x) === v).length;
  const tally = ['fixed in the plan', 'fixed', 'wrong', 'declined', 'no answer'].filter((v) => count(v) > 0).map((v) => `${count(v)} ${v}`).join(' · ');
  const all: Part[] = [
    { title: 'Look at these', items: look.length > 0 ? look : ['nothing: every proof is there'] },
    { title: 'Asked', items: r.asked.length > 0 ? r.asked.map((a) => `${a.state === 'proved' ? '✔' : a.state === 'failed' ? '✖' : '–'} ${a.id} ${clip(a.text, 90)}${a.by === '' ? '' : ` (${a.by})`}`) : ['no requirement with a number was found'] },
    { title: 'Changed', items: changedWords(r.changed) },
    { title: 'Tested', items: r.rows.map((x) => `${MARK[x.state]} ${x.name}${rowWords(x) === '' ? '' : ` — ${rowWords(x)}`}`) },
    { title: 'Findings', items: r.findings.length === 0 ? ['none'] : [tally, ...r.findings.filter((x) => x.verdict !== 'wrong' && x.verdict !== 'no answer').map((x) => `${says(x)} — ${x.kind} ${x.id} "${clip(x.text, 70)}": ${x.words}`)] },
  ];
  // the words come from files: no control characters in a terminal or a page
  return all.map((s) => ({ ...s, items: s.items.map(cleanLine) }));
}

/** `gsdt-list <N>` */
export function proofView(r: PhaseProof): string {
  return `${cleanLine(`Phase ${r.n}: ${r.title}`)}${r.landed ? ' (landed before proof pages: the code is not compared)' : ''}\n${parts(r).map((s) => `\n  ${s.title}\n${s.items.map((i) => `    ${i}\n`).join('')}`).join('')}`;
}

/** The saved page. */
export function proofPage(r: PhaseProof, tested: Tested): string {
  const md = (s: string): string => s.replace(/</g, '&lt;');
  return `---\nphase: "${r.p}"\ntests: ${tested.why ? 'none' : 'passed'}\ncommand: ${JSON.stringify(tested.command)}\nwhen: ${tested.when}\ncode: ${tested.code}\ncommit: ${tested.commit}\nopen: ${badRows(r).length + r.problems.length}\n---\n\n# Phase ${r.n}: ${md(cleanLine(r.title))} — what it proved\n\nWritten by gsdt-finish, before the push. ${tested.why ? `No tests ran: ${md(cleanLine(tested.why))}. The phase joined with its base is` : 'The tests ran on'} commit ${tested.commit.slice(0, 10)}${tested.why ? '' : ', the phase joined with its base'}.\n${parts(r).map((s) => `\n## ${s.title}\n\n${s.items.map((i) => `- ${md(i)}\n`).join('')}`).join('')}`;
}

/** The finish's short form: the warnings by name, the rest counted. */
export function proofShort(r: PhaseProof): { head: string; warnings: string[]; notes: string[] } {
  const good = r.rows.filter((x) => x.state === 'good').length;
  const wrong = r.findings.filter((x) => x.verdict === 'wrong').length;
  return {
    head: `proof of phase ${r.n}: ${good} of ${r.rows.filter((x) => x.state !== 'off').length} good, ${r.findings.length} review finding${r.findings.length === 1 ? '' : 's'}`,
    warnings: [...badRows(r).map((x) => `${x.name}: ${clip(rowWords(x), 200)}${x.run === '' ? '' : ` → ${x.run}`}`), ...r.problems.map((x) => `finding ${x}`)].map(cleanLine),
    notes: [...(r.notTested.length > 0 ? [`${r.notTested.length} thing${r.notTested.length === 1 ? '' : 's'} not tested`] : []), ...(wrong > 0 ? [`${wrong} finding${wrong === 1 ? '' : 's'} called wrong`] : [])],
  };
}

/** The page a landed phase was saved with, without its header ('' = none). */
export const savedPage = (pd: string, p: string): string => read(`${pd}/${p}${PROOF_SUFFIX}`).replace(/^---\n[\s\S]*?\n---\n+/, '');
export const proofRel = (checkout: string, pd: string, p: string): string => `${relUnder(checkout, pd)}/${p}${PROOF_SUFFIX}`;

/** The command as a page may show it: a page goes into git, so a setting that is not in git itself stays out of it. */
export function shownCommand(main: string, command: string): string {
  const set = command !== '' && [confGet(main, 'test'), confGet(main, 'premerge')].includes(command);
  return !set || git(main, ['show', 'HEAD:.gsd.conf']).stdout.includes(command) ? command : 'the command set in .gsd.conf (not in git)';
}

/** Why this checkout's page may not be published ('' = it may): its words must be in the branch's commits. */
export function unpublished(checkout: string, pd: string): string {
  const s = git(checkout, ['status', '--porcelain', '--', '.planning']);
  if (s.status !== 0 || s.stdout !== '') return 'the worktree has uncommitted changes in .planning/';
  // a link would put what it leads to on the page: looked for on the disk, for git does not list one it ignores
  const rel = relUnder(checkout, pd);
  const isLink = (f: string): boolean => lstatSync(f, { throwIfNoEntry: false })?.isSymbolicLink() === true;
  const way = rel.split('/').map((_, i, all) => `${checkout}/${all.slice(0, i + 1).join('/')}`).find(isLink);
  if (way !== undefined) return `${relUnder(checkout, way)} is a symbolic link`;
  // by the names on the disk: on a Mac ROADMAP.MD is ROADMAP.md too, and 01-FINDINGS.MD is 01-FINDINGS.md
  const roadmap = readdirSync(`${checkout}/.planning`).filter((x) => /^roadmap\.md$/i.test(x)).map((x) => `.planning/${x}`);
  const linked = roadmap.find((x) => isLink(`${checkout}/${x}`));
  if (linked !== undefined) return `${linked} is a symbolic link`;
  const known = git(checkout, ['ls-files', '-s', '--', rel]);
  if (readdirSync(pd).some((x) => isLink(`${pd}/${x}`)) || /^120000 /m.test(known.stdout)) return 'a file of the phase folder is a symbolic link';
  // an ignored file is not in the status above, and the page would tell what it says. The two folders are asked for, never each file: a long list does not fit on a command line
  const own = new Set([...phaseFileNames(pd).filter((x) => /\.md$/i.test(x)).map((x) => `${rel}/${x}`), ...roadmap]);
  const ignored = git(checkout, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', ':(glob).planning/*', `:(glob)${rel}/*`]);
  if (known.status !== 0 || ignored.status !== 0) return 'git cannot tell what it ignores';
  if (ignored.stdout.split('\0').some((x) => own.has(x))) return 'git ignores a file that the page is made from';
  return git(checkout, ['ls-tree', '-r', '--name-only', 'HEAD', '--', relUnder(checkout, pd)]).stdout === '' ? 'the phase folder is not in git' : '';
}

/** What a saved page says about itself, and its text ('' = no page). */
export function savedProof(pd: string, p: string): { page: string; head: Record<string, string> } {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(read(`${pd}/${p}${PROOF_SUFFIX}`))?.[1] ?? '';
  return { page: savedPage(pd, p), head: Object.fromEntries([...front.matchAll(/^(tests|command|when|code|commit|open): (.*)$/gm)].map((m) => [m[1], m[1] === 'command' ? String(((): unknown => { try { return JSON.parse(m[2] as string); } catch { return m[2]; } })()) : m[2]])) as Record<string, string> };
}
