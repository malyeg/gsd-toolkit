#!/usr/bin/env node
// What each builder of a build read, and whether it was a THIN build at all: docs/thin-builder-test.md.
// node tools/builder-count.ts <folder of the session under ~/.claude/projects, or one agent-*.jsonl> [--json]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { countBuild } from '../src/builder-count.ts';

const json = process.argv.includes('--json'), at = process.argv.slice(2).find((a) => a !== '--json');
if (at === undefined || !existsSync(at)) { process.stderr.write('usage: node tools/builder-count.ts <session folder or agent-*.jsonl> [--json]\n'); process.exit(64); }
const files = statSync(at).isDirectory() ? (readdirSync(at, { recursive: true }) as string[]).filter((f) => /(^|[\\/])agent-[^\\/]*\.jsonl$/.test(f)).map((f) => path.join(at, f)) : [at];
const rows = files.flatMap((f) => {
  const meta = f.replace(/\.jsonl$/, '.meta.json'), m = existsSync(meta) ? JSON.parse(readFileSync(meta, 'utf8')) as { agentType?: string; description?: string; model?: string } : {};
  // the readers and checkers of a build are no builders
  if (!/^(gsdt-builder|gsd-executor)$/.test(m.agentType ?? '') && files.length > 1) return [];
  const events = readFileSync(f, 'utf8').split('\n').flatMap((l) => { try { const x = JSON.parse(l) as unknown; return x !== null && typeof x === 'object' ? [x] : []; } catch { return []; } });
  return [{ file: path.basename(f), what: m.description ?? '', type: m.agentType ?? '', asked: m.model ?? '', ...countBuild(events, m.agentType ?? '') }];
});
if (json) process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
else for (const r of rows) {
  process.stdout.write([`${r.what || r.file} (${r.type || 'type not known'}, ${[r.asked, r.model].filter((x) => x !== '').join(' = ') || 'model not known'}): ${r.thin ? 'THIN' : `not THIN: ${r.why}`}`,
    ...(r.pasted ? ['  PASTED ORDER: this build is void, FULL or THIN'] : []),
    `  its order ${r.order} letters${r.brief > 0 ? ` (${r.brief} in a file that it points to)` : ''}; read before its first file ${r.before}; first file after ${r.minutesToFirst ?? '-'} of ${r.minutes} minutes`,
    `  cut down ${r.cut} times, ${r.cutBefore} of them before its first file; weighted tokens ${r.weighted}`,
    `  opened in the whole session: papers ${r.papersRead}${r.papers === null ? '' : ` of ${r.papers}`} letters${r.half ? ' — MORE THAN HALF' : ''}${r.others > 0 ? `, papers that the plan does not list ${r.others}` : ''}, rules of gsd-core ${r.rulesRead}: ${r.opened.map((x) => `${x.path} ${x.letters}`).join(', ') || 'none'}`, ''].join('\n'));
}
if (rows.length === 0) { process.stderr.write('no builder found there\n'); process.exit(1); }
