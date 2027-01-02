// src/builder-count.ts — what one builder read, from the saved record of its session: for the test of docs/thin-builder-test.md only.
// It says by itself when a build was not THIN, so that no other builder's work is counted as ours. Started by tools/builder-count.ts. Tests: tests/ts/p28-count.test.ts.
type Obj = Record<string, unknown>;
export type Count = {
  /** our builder built it, with a short order and from the sheet */ thin: boolean; why: string;
  /** letters */ order: number; before: number; /** of the papers that the sheet stands in for, as gsdt-sheet said; null = no sheet */ papers: number | null; papersAfter: number; rulesAfter: number;
  /** more than half of those papers opened after the sheet */ half: boolean; opened: { path: string; letters: number }[];
  /** how often the session was cut down; before its first file */ cut: number; cutBefore: number; minutesToFirst: number | null; minutes: number;
  /** tokens weighted by their price: new 1, from the cache 0.1, into it 1.25 (2 for an hour), written 5 */ weighted: number };
/** letters: our builder's order without gsd-core's files has under 15,000, with them over 100,000 */
const LONG_ORDER = 30_000;
const num = (x: unknown): number => (typeof x === 'number' ? x : 0);
const textOf = (c: unknown): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof (x as Obj).text === 'string' ? (x as Obj).text as string : '')).join('') : '');
const base = (f: string): string => f.slice(f.lastIndexOf('/') + 1);

/** does this shell command write a file of the project? Its own notes (.planning, .gsd, .git, a temporary folder, a name in a variable) are none */
function writes(command: string): boolean {
  const to = [...command.matchAll(/(?:^|[\n;&|({])[ \t]*(?:cat|echo|printf)\b[^\n;|]*?>{1,2}[ \t]*["']?([^\s"'&;|<>]+)/g), ...command.matchAll(/\btee[ \t]+(?:-a[ \t]+)?["']?([^\s"'&;|<>]+)/g)].map((m) => m[1] as string);
  return to.some((f) => !/^(\$|\/dev\/|\/tmp\/|\/private\/|\/var\/)|(^|\/)\.(planning|gsd|git)\//.test(f)) || /\bsed[ \t]+-i|\bperl[ \t]+-\w*i/.test(command);
}
export function countBuild(events: object[], type: string): Count {
  const r: Count = { thin: false, why: '', order: 0, before: 0, papers: null, papersAfter: 0, rulesAfter: 0, half: false, opened: [], cut: 0, cutBefore: 0, minutesToFirst: null, minutes: 0, weighted: 0 };
  const uses = new Map<string, { name: string; about: string }>(), price = new Map<string, number>(), opened = new Map<string, number>();
  const done = new Set<string>();
  let first = false, sheet = false, begun = false, t0 = NaN, t1 = NaN;
  for (const e of events as Obj[]) {
    const t = Date.parse(String(e.timestamp)), m = (e.message ?? {}) as Obj;
    if (!Number.isNaN(t)) { if (Number.isNaN(t0)) t0 = t; t1 = t; }
    if (e.subtype === 'compact_boundary') { r.cut++; if (!first) r.cutBefore++; }
    if (e.type === 'user' && !begun) { begun = true; r.order = textOf(m.content).length; continue; }
    const u = m.usage as Obj | undefined;
    if (e.type === 'assistant' && u) {
      const hour = num((u.cache_creation as Obj | undefined)?.ephemeral_1h_input_tokens);
      price.set(String(m.id), num(u.input_tokens) + 0.1 * num(u.cache_read_input_tokens) + 1.25 * (num(u.cache_creation_input_tokens) - hour) + 2 * hour + 5 * num(u.output_tokens));
    }
    if (!Array.isArray(m.content)) continue;
    for (const c of m.content as Obj[]) {
      if (c.type === 'tool_use') {
        const i = (c.input ?? {}) as Obj, about = String(i.file_path ?? i.command ?? i.path ?? '');
        uses.set(String(c.id), { name: String(c.name), about });
        if (!first && (/^(Write|Edit|NotebookEdit)$/.test(String(c.name)) ? !/(^|\/)\.(planning|gsd)\//.test(about) : c.name === 'Bash' && writes(about))) { first = true; r.minutesToFirst = Math.round((t - t0) / 6000) / 10; }
      } else if (c.type === 'tool_result') {
        const use = uses.get(String(c.tool_use_id)), out = textOf(c.content), n = out.length;
        // the record may hold a row twice, also later on
        if (done.has(String(c.tool_use_id))) continue;
        done.add(String(c.tool_use_id));
        if (use === undefined || /^(Write|Edit|NotebookEdit)$/.test(use.name)) continue;
        if (!first) r.before += n;
        const of = /in place of (\d+) letters of papers/.exec(out);
        if (of && /gsdt-sheet\b/.test(use.about)) r.papers = Number(of[1]);
        if (/gsdt-sheets\//.test(use.about) && n > 0) { if (!first) sheet = true; continue; }
        if (!sheet) continue;
        const paper = /[^\s"']*\.planning\/[^\s"']*\.md/.exec(use.about)?.[0], rule = /[^\s"']*(?:gsd-core\/(?!bin\/)[^\s"']*|gsd-executor)\.md/.exec(use.about)?.[0];
        if (paper !== undefined && !/-\d+-(PLAN|SUMMARY)\.md$|deferred-items\.md$|-BUILD-NOTES\.md$/.test(paper)) { r.papersAfter += n; opened.set(base(paper), (opened.get(base(paper)) ?? 0) + n); }
        else if (rule !== undefined) { r.rulesAfter += n; opened.set(base(rule), (opened.get(base(rule)) ?? 0) + n); }
      }
    }
  }
  r.opened = [...opened].map(([path, letters]) => ({ path, letters }));
  r.half = r.papers !== null && r.papersAfter > r.papers / 2;
  r.minutes = Number.isNaN(t0) ? 0 : Math.round((t1 - t0) / 6000) / 10;
  r.weighted = Math.round([...price.values()].reduce((a, x) => a + x, 0));
  r.why = type !== 'gsdt-builder' ? `${type || 'nobody known'} built it` : !first ? 'it wrote no file' : !sheet ? 'it never read the sheet before its first file' : r.order > LONG_ORDER ? `its order has ${r.order} letters: gsd-core's files were pasted in` : '';
  r.thin = r.why === '';
  return r;
}
