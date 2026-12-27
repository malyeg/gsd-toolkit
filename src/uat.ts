import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { chomp, cli, git, isFile, run } from './common.ts';

type DeferredCheck = {
  title: string;
  resultLine: number;
  until: 'review-fix' | 'external' | 'unspecified';
};

export function deferredUatChecks(pd: string, p: string): { name: string; file: string; checks: DeferredCheck[] }[] {
  let names: string[];
  try {
    names = readdirSync(pd).sort();
  } catch {
    return [];
  }
  return names.filter((name) => name.startsWith(p + '-') && name.endsWith('UAT.md')).flatMap((name) => {
    const file = path.join(pd, name);
    if (!isFile(file)) return [];
    let report: string;
    try {
      report = readFileSync(file, 'utf8');
    } catch {
      return [];
    }
    const lines = report.split(/\r?\n/);
    const start = lines.findIndex((line) => /^##[ \t]+Tests[ \t]*$/i.test(line));
    if (start === -1) return [];
    const end = lines.findIndex((line, index) => index > start && /^##[ \t]+/.test(line));
    const tests = lines.slice(start + 1, end === -1 ? lines.length : end);
    const headings = tests.flatMap((line, index) => /^###[ \t]+/.test(line) ? [index] : []);
    const checks = new Map<string, DeferredCheck>();
    const reviewFix = /\/gsd-code-review\b.*\s--fix\b|\bcode-review\/fix step\b/i;
    for (const [index, headingLine] of headings.entries()) {
      const title = tests[headingLine]?.replace(/^###[ \t]+(?:\d+\.[ \t]+)?/, '').trim();
      const fields = tests.slice(headingLine + 1, headings[index + 1]).map((line) => line.trim());
      const field = (key: string): string =>
        fields.find((line) => line.toLowerCase().startsWith(key + ':'))?.slice(key.length + 1).trim() ?? '';
      if (!title || !/^(?:skipped|deferred)$/i.test(field('result'))) continue;
      const until = field('deferred_until').toLowerCase();
      const waitsForFix = until === 'review-fix' || (!until && reviewFix.test(field('reason')));
      const resultOffset = fields.findIndex((line) => /^result:/i.test(line));
      checks.set(title, {
        title,
        resultLine: start + headingLine + resultOffset + 3,
        until: waitsForFix ? 'review-fix' : until === 'external' ? 'external' : 'unspecified',
      });
    }
    return checks.size > 0 ? [{ name, file, checks: [...checks.values()] }] : [];
  });
}

/** Every check of the phase's UAT files with its result, as written, lower case ('' = none yet). */
export function uatResults(pd: string, p: string): { title: string; result: string }[] {
  const out: { title: string; result: string }[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(pd).filter((x) => x.startsWith(p + '-') && x.endsWith('UAT.md')).sort();
  } catch {
    return out;
  }
  for (const name of names) {
    let on = false;
    let text: string;
    try {
      text = readFileSync(path.join(pd, name), 'utf8');
    } catch {
      out.push({ title: name, result: 'unreadable' });
      continue;
    }
    for (const l of text.split(/\r?\n/)) {
      if (/^##\s/.test(l)) on = /^##\s+Tests\s*$/i.test(l);
      else if (on && /^###\s/.test(l)) out.push({ title: l.replace(/^###\s+(?:\d+\.\s+)?/, '').trim(), result: '' });
      const last = out[out.length - 1];
      const m = /^\s*result\s*:\s*\[?\s*([a-z]+)/i.exec(l);
      if (on && m && last && last.result === '') last.result = (m[1] as string).toLowerCase();
    }
  }
  return out;
}

export function uatChecksAfterReviewFix(checkout: string, pd: string, p: string): string[] {
  const fix = path.join(pd, p + '-REVIEW-FIX.md');
  if (!isFile(fix)) return [];
  const candidates = deferredUatChecks(pd, p).filter(({ checks }) => checks.some((check) => check.until === 'review-fix'));
  if (candidates.length === 0) return [];
  const lastCommit = (file: string): string => chomp(git(checkout, ['log', '-1', '--format=%H', '--', file]).stdout);
  const fixedAt = lastCommit(fix);
  if (!fixedAt) return [];
  return candidates.flatMap(({ name, file, checks }) => {
    // A commit that updates another case in this report leaves this result's
    // provenance unchanged. Attribute each recorded result to its own commit.
    return checks.filter((check) => {
      if (check.until !== 'review-fix') return false;
      const blame = git(checkout, ['blame', '--line-porcelain', '-L', `${check.resultLine},${check.resultLine}`, '--', file]);
      const recordedAt = /^([a-f0-9]+) /m.exec(blame.stdout)?.[1];
      return Boolean(recordedAt && !/^0+$/.test(recordedAt) && recordedAt !== fixedAt &&
        git(checkout, ['merge-base', '--is-ancestor', recordedAt, fixedAt]).status === 0);
    }).map((check) => name + ' — ' + check.title);
  });
}

/** Use the same schema and fallback as the GSD Core UAT classifier. */
export function summaryCoverageProblems(checkout: string, summaries: string[]): string[] {
  const candidates = summaries.filter((file) => {
    try {
      return /^coverage[ \t]*:/m.test(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?$/m.exec(readFileSync(file, 'utf8'))?.[1] ?? '');
    } catch {
      return false;
    }
  });
  if (candidates.length === 0) return [];
  const gsd = cli();
  if (gsd === null) return [];
  return candidates.flatMap((file) => {
    const result = run(gsd, ['query', 'uat.classify-coverage', '--summary', file], { cwd: checkout });
    if (result.status !== 0) return [];
    try {
      const output = result.stdout.trim();
      const text = output.startsWith('@file:') ? readFileSync(output.slice(6).trim(), 'utf8') : output;
      const parsed = JSON.parse(text) as { errors?: { index?: number; message?: string }[] };
      if (!Array.isArray(parsed.errors) || parsed.errors.length === 0) return [];
      const first = parsed.errors[0];
      const message = typeof first?.message === 'string' ? first.message.replace(/\s+/g, ' ').trim() : 'invalid coverage';
      return [path.basename(file) + ' (' + message + ')'];
    } catch {
      return [];
    }
  });
}

type HandCheck = { title: string; result: string; /** what to do: expected, and why nobody did */ how: string; later: boolean };
const unquoted = (v: string): string => v.trim().replace(/^(["'])(.*)\1$/, '$2');
/** the checks of one UAT text, with what a person has to do for each */
export function uatHow(text: string): HandCheck[] {
  const tests = /^##\s+Tests\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(text.replace(/\r\n/g, '\n'))?.[1] ?? '';
  return tests.split(/^###\s+/m).slice(1).map((b) => {
    const field = (k: string): string => unquoted(new RegExp(`^${k}:[ \\t]*(.*)$`, 'im').exec(b)?.[1] ?? '');
    return {
      title: (b.split('\n')[0] ?? '').replace(/^\d+\.\s+/, '').trim(), result: (/^\[?\s*([a-z]+)/i.exec(field('result'))?.[1] ?? '').toLowerCase(),
      how: [field('expected'), field('reason').replace(/^deferred follow-?up:\s*/i, '')].filter((x) => x !== '').join(' — '), later: field('deferred_until').toLowerCase() === 'external',
    };
  });
}
/** the checks that the verifier left to a person (`human_verification:` of <P>-VERIFICATION.md) */
const forPerson = (text: string): HandCheck[] => ((/^---\n([\s\S]*?)\n---/.exec(text.replace(/\r\n/g, '\n'))?.[1] ?? '').split(/^human_verification:[ \t]*$/m)[1] ?? '').split(/^(?=\S)/m)[0]!
  .split(/^\s*-\s+(?=test:)/m).slice(1).map((b) => ({ title: unquoted(/^test:(.*)$/m.exec(b)?.[1] ?? ''), result: '', how: unquoted(/^\s+expected:(.*)$/m.exec(b)?.[1] ?? ''), later: true }));
/**
 * The walk writes what only a person can check as open, by itself. So code holds what was listed for a person, in any
 * state of the two files, against what stands there now: one that is gone, or that says passed, is said to the owner.
 */
export function handChecksChanged(verifications: string[], uats: string[], now: string): string[] {
  const same = (x: string): string => x.toLowerCase().replace(/\s+/g, ' ').trim();
  const listed = new Map([...verifications.flatMap(forPerson), ...uats.flatMap(uatHow).filter((x) => x.later)].reverse().map((x) => [same(x.title), x]));
  const today = new Map(uatHow(now).map((x) => [same(x.title), x.result]));
  return [...listed.values()].reverse().flatMap((x) => {
    const r = today.get(same(x.title));
    const why = r === undefined ? 'was listed for a person and is gone from the list of checks' : /^pass(ed)?$/.test(r) ? 'was listed for a person and now says passed' : '';
    return why === '' ? [] : [`${x.title}: ${why}${x.how === '' ? '' : `. To check: ${x.how}`}`];
  });
}
