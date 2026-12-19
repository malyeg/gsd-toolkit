// One policy for the phase flow, strict guards and direct screen commands.
// A file captures evidence and reviewer attribution. It cannot prove independence.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { git, isFile } from './common.ts';
import { domainHash, domainHashFile, gitIgnored } from './domain.ts';
import { uiField, uiFm, uiProbeDigest } from './ui.ts';

export type ReviewKind = 'validate' | 'audit';
export interface Review {
  file: string;
  problem: string;
  rows: string[];
  template: string;
}

export function reviewRequired(dir: string, p: string): boolean {
  return uiField(`${dir}/${p}-LAYOUT.md`, 'design-review') === 'required'
    || isFile(`${dir}/${p}-DESIGN-REVIEW.md`);
}

const prompts = {
  reviewer: 'Name the independent reviewer and their role.',
  patterns: 'Compare the task with a simpler alternative. Include repeated edits.',
  scale: 'Name the data volume, empty state and longest labels tried.',
  recovery: 'Try an error, an interruption, cancel and return. What survived?',
  context: 'Change record or scope. Compare selection, draft and summary.',
  visual: 'Check hierarchy, density, spacing and overlays at relevant widths.',
  access: 'Check keyboard focus, touch, text size and supported languages.',
};
const meaningful = (s: string, min = 3): boolean => s.length >= min && !/^(?:todo|tbd|none|pending|unknown|n\/?a|yes|no|ok|pass(?:ed)?|done|\.\.\.|<.*>)$/i.test(s);

function findingsProblem(rows: string[], declared: string): string {
  if (declared === 'none' && !rows.length) return '';
  if (declared !== 'listed' || !rows.length) return 'set findings: none or findings: listed with one row per issue';
  const ids = new Set<string>();
  for (const row of rows) {
    const cells = row.split('|').map(s => s.trim());
    const [id = '', severity = '', , , , , , state = '', evidence = ''] = cells;
    if (cells.length !== 9 || !/^[A-Z]+-?\d+$/.test(id) || ids.has(id)
        || !['critical', 'high', 'medium', 'low', 'suggestion'].includes(severity)
        || !['open', 'fixed', 'accepted'].includes(state) || cells.slice(2, 7).some(s => !meaningful(s, 1))) {
      return 'malformed or duplicate finding in row ' + (ids.size + 1);
    }
    ids.add(id);
    if (state === 'open' && !['low', 'suggestion'].includes(severity)) return `${id} is open (${severity}). Fix and retest or record the owner’s explicit exception`;
    if (state === 'fixed' && !meaningful(evidence)) return `${id} needs retest evidence`;
    if (state === 'accepted') {
      const decision = /^owner: ([^:]+): (.+)$/i.exec(evidence);
      if (!decision || !meaningful(decision[1]!.trim(), 1) || !meaningful(decision[2]!.trim())) {
        return `${id} needs owner: name: decision and reason`;
      }
    }
  }
  return '';
}

export function inspectReview(repo: string, dir: string, p: string, kind: ReviewKind): Review {
  const pre = kind === 'validate';
  const prefix = path.join(dir, p + '-');
  const file = prefix + (pre ? 'DESIGN-REVIEW.md' : 'UX-AUDIT.md');
  const layout = prefix + 'LAYOUT.md';
  const sketch = uiField(layout, 'sketch');
  const spec = domainHashFile(prefix + 'UI-SPEC.md') || 'pending';
  const check = prefix + 'UI-CHECK.md';
  const capture = uiFm(check, 'capture');
  const probes = pre ? '' : uiProbeDigest(check);
  const sources = [layout, prefix + 'SPEC.md', path.join(repo, '.planning/design/DESIGN.md')];
  if (sketch && !/^skip\b/.test(sketch)) {
    // Include the actual prototype. A winner label can survive a redesign.
    const files = git(repo, ['--literal-pathspecs', 'ls-files', '-z', '-co', '--exclude-standard', '--', sketch]);
    if (files.status === 0) {
      for (const f of files.stdout.split('\0').filter(Boolean).sort()) {
        if (/\.(?:html?|jsx?|tsx?|css|md|json|svg)$/i.test(f)) sources.push(path.join(repo, f));
      }
    }
  }
  const files = sources.map(f => [path.relative(repo, f).split(path.sep).join('/'), domainHashFile(f)]);
  const live = pre ? [] : [capture, uiFm(check, 'code')];
  if (probes) live.push(probes);
  const inputs = domainHash(JSON.stringify([...files, ...live]));
  const template = [
    '# ' + (pre ? 'Independent design review' : 'Exploratory screen audit'),
    '', 'inputs: ' + inputs, 'spec: ' + spec, ...(pre ? [] : ['capture: ' + capture]), '',
    ...(pre ? ['After the UI specification is written, describe which decisions you compared and any corrections.', 'comparison: pending', '']
      : ['Describe an unscripted task you tried in the running app, the choices you made and the result.', 'exploration:', '']),
    'Record what happened, including mistakes. Use isolated test data.',
    'Explain any inapplicable check. Keep each answer on its own line.', '',
    ...Object.entries(prompts).flatMap(([key, prompt]) => [prompt, key + ':', '']),
    'Set findings to none or listed. Put one unbulleted row per issue below the heading.',
    'ID | severity | screen | steps | evidence | impact | remedy | state | retest or owner: name: reason',
    'Use critical, high, medium, low or suggestion. State is open, fixed or accepted.',
    'findings:', '', '## Findings', '',
  ].join('\n');
  const rows: string[] = [];
  const result = (problem: string): Review => ({ file, problem, rows, template });
  if (!isFile(file)) return result('missing ' + path.basename(file));
  if (gitIgnored(repo, file)) return result(path.basename(file) + ' is ignored by Git');
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const sections = text.split(/^## Findings[ \t]*$/m);
  if (sections.length !== 2) return result('expected exactly one ## Findings section');
  rows.push(...sections[1]!.split('\n').map(l => l.trim()).filter(Boolean));
  const field = (key: string): string => {
    const matches = sections[0]!.split('\n').filter(l => l.startsWith(key + ':'));
    return matches.length === 1 ? matches[0]!.slice(key.length + 1).trim() : '';
  };
  if (field('inputs') !== inputs || (!pre && (!capture || field('capture') !== capture))) {
    return result(`stale review. Retest changes before updating inputs: ${inputs}${pre ? '' : ' and capture: ' + capture}`);
  }
  if (field('spec') !== spec) return result('Check the UI specification against the reviewed design before updating spec: ' + spec);
  for (const key of Object.keys(prompts)) if (!meaningful(field(key))) return result('needs evidence for ' + key);
  if (pre && spec !== 'pending' && !meaningful(field('comparison'))) {
    return result('needs comparison of the UI specification with the reviewed design');
  }
  if (!pre && !meaningful(field('exploration'))) return result('needs evidence of unscripted exploration');
  return result(findingsProblem(rows, field('findings')));
}

/** Create only on explicit request. A changed input must never erase prior findings. */
export function prepareReview(repo: string, review: Review): void {
  if (!isFile(review.file)) {
    if (gitIgnored(repo, review.file)) throw new Error(path.basename(review.file) + ' is ignored by Git');
    writeFileSync(review.file, review.template, { flag: 'wx' });
  }
}
