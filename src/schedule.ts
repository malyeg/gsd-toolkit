// Preview a dependency order, never a launch or authorization to run a step.
import type { PhaseRow } from './commands/list.ts';
import { phaseBranches, phaseKey } from './recovery.ts';

type Row = {
  n: string; title: string; dependsOn: string[];
  status: 'ready' | 'later' | 'blocked' | 'done';
  wave?: number; reason?: string;
};

/** Examples must not contribute headings, completed checkboxes or edges. */
export function scheduleRoadmap(text: string): string {
  let fence = '';
  return text.split('\n').filter(line => {
    if (fence) {
      if (line.trim().startsWith(fence) && /^`+$|^~+$/.test(line.trim())) fence = '';
      return false;
    }
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
    return !fence;
  }).join('\n');
}

function fields(text: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of text.split('\n')) {
    if (/^#{1,3}\s/.test(line)) {
      current = undefined;
      const id = /^### Phase (\d+(?:\.\d+)?):/.exec(line)?.[1];
      if (id) {
        current = [];
        found.set(phaseKey(id), current);
      }
    }
    const field = /^ {0,3}(?:[-*] +)?(?:\*\*)?Depends on(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/i.exec(line);
    if (field) current?.push(field[1]!.trim());
  }
  return found;
}

function dependencies(value: string): string[] | null {
  // Only explicit GSD syntax. A free-form condition can add prerequisites.
  const raw = value.replace(/\s*\((?:first phase|parallel with phase \d+(?:\.\d+)?)\)\s*$/i, '').trim();
  if (/^(?:nothing|none|n\/a)$/i.test(raw)) return [];
  const ids: string[] = [];
  for (const item of raw.split(/\s*(?:,\s*(?:and\s+)?|\band\b|\+|&)\s*/i)) {
    const id = /^(?:phases?\s+)?(\d+(?:\.\d+)?)$/i.exec(item)?.[1];
    if (!id) return null;
    ids.push(phaseKey(id));
  }
  return [...new Set(ids)];
}

export function schedule(text: string, phases: PhaseRow[], branches: string[], wt: Map<string, string>) {
  const inputs = fields(text);
  const index = new Map<string, Row>();
  const duplicates = new Set<string>();
  const rows: Row[] = phases.map(({ n, title }) => {
    const key = phaseKey(n);
    if (index.has(key)) duplicates.add(key);
    const row: Row = { n, title, dependsOn: [], status: 'blocked' };
    index.set(key, row);
    return row;
  });
  for (const [i, row] of rows.entries()) {
    const phase = phases[i]!;
    const id = phaseKey(row.n);
    const claims = phaseBranches(branches, id);
    const values = inputs.get(id) ?? [];
    const deps = dependencies(values[0] ?? '');
    if (deps) row.dependsOn = deps;
    if (duplicates.has(id)) row.reason = 'duplicate phase number';
    else if (claims.length) row.reason = claims.some(b => wt.has(b)) ? 'existing worktree' : 'existing phase branch';
    else if (phase.stage === 'done') row.status = 'done';
    else if (/^999(?:\.|$)/.test(id)) row.reason = 'backlog';
    else if (phase.stage === 'verify') row.reason = 'verification pending';
    else if (!values.length) row.reason = 'missing Depends on';
    else if (values.length !== 1) row.reason = 'multiple Depends on fields';
    else if (!deps) row.reason = 'unclear Depends on';
    else {
      const missing = deps.filter(d => !index.has(d));
      if (missing.length) row.reason = 'missing phase ' + missing.join(', ');
    }
  }

  // Resolve prerequisites first. Only the loop itself gets a cycle diagnostic.
  const stack = new Set<Row>();
  function visit(row: Row): void {
    if (row.reason || row.wave || row.status === 'done') return;
    if (stack.has(row)) {
      const path = [...stack];
      for (const member of path.slice(path.indexOf(row))) member.reason = 'dependency cycle';
      return;
    }
    stack.add(row);
    const needs = row.dependsOn.map(d => index.get(d)!);
    for (const dep of needs) visit(dep);
    stack.delete(row);
    if (row.reason) return;
    const blocked = needs.filter(d => d.reason);
    if (blocked.length) {
      row.reason = 'blocked by ' + blocked.map(d => d.n).join(', ');
      return;
    }
    row.wave = 1 + needs.reduce((max, d) => Math.max(max, d.wave ?? 0), 0);
    row.status = row.wave === 1 ? 'ready' : 'later';
  }
  const waves: string[][] = [];
  for (const row of rows) {
    visit(row);
    if (row.wave) (waves[row.wave - 1] ??= []).push(row.n);
  }
  return { waves, phases: rows };
}

export function renderSchedule(plan: ReturnType<typeof schedule>): string {
  const byId = new Map(plan.phases.map(p => [p.n, p]));
  const lines = ['Preview only. Check writers and file overlap before starting.'];
  if (!plan.waves.length) lines.push('No phases ready.');
  for (const [i, wave] of plan.waves.entries()) {
    lines.push(i ? 'Later · wave ' + (i + 1) + ' after prerequisites land' : 'Ready by dependency');
    for (const n of wave) lines.push('  ' + n + ' ' + byId.get(n)!.title);
  }
  const held = plan.phases.filter(p => p.reason);
  if (held.length) lines.push('Blocked');
  for (const p of held) lines.push('  ' + p.n + ' ' + p.title + ' · ' + p.reason);
  return lines.map(s => s.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/gu, ' ')).join('\n') + '\n';
}
