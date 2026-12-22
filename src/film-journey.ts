// src/film-journey.ts — journeys (docs/plan-film.md §6): one video joined from filmed scenes of
// several phases, told as one story. The file `.planning/FILM-JOURNEYS.md` (written by the agent,
// approved by nobody) is parsed only here (`journeysParse`) and linted only here
// (`journeyProblems`). gsdt-film journey checks that every scene is filmed and hands the rest to
// the runner (`runJourneys`, src/film-run.ts), which joins the scenes' composed takes with a new
// opening card. Nothing gates on a journey: no result file is written.
import path from 'node:path';
import { filmSafeName, filmVersionTag } from './film.ts';
import { stripComments } from './personas.ts';

export const JOURNEYS_FILE = '.planning/FILM-JOURNEYS.md';

export type JourneyScene = { phase: string; id: string; line: number };
/** `title[<version>]:` / `story[<version>]:` — a version's own name (card and file) and story */
export type JourneyTagged = { key: 'title' | 'story'; version: string; text: string; line: number };
export type Journey = { name: string; story: string; scenes: JourneyScene[]; line: number; tagged: JourneyTagged[] };
export type JourneyProblem = { line: number; msg: string };
export type Journeys = { journeys: Journey[]; problems: JourneyProblem[] };

/** THE parser of FILM-JOURNEYS.md: `## Journey: <name>`, `story:`, `title[<version>]:`, `story[<version>]:`, then `- <phase>: <scene id>` lines */
export function journeysParse(text: string): Journeys {
  const d: Journeys = { journeys: [], problems: [] };
  let cur: Journey | null = null;
  let fence = false;
  const ls = stripComments(text);
  for (let i = 0; i < ls.length; i++) {
    const l = (ls[i] as string).replace(/[ \t]+$/, '');
    const ln = i + 1;
    if (/^[ \t]*(```|~~~)/.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence || l.trim() === '') continue;
    const h2 = /^##[ \t]+(.*)$/.exec(l);
    if (h2) {
      cur = null;
      const j = /^journey\b[ \t]*:?[ \t]*(.*)$/i.exec((h2[1] as string).trim());
      if (!j) continue;
      const name = (j[1] as string).trim();
      if (name === '') {
        d.problems.push({ line: ln, msg: 'a journey heading names it: ## Journey: <name>' });
        continue;
      }
      cur = { name, story: '', scenes: [], line: ln, tagged: [] };
      d.journeys.push(cur);
      continue;
    }
    if (cur === null) continue;
    const tg = /^(title|story)\[([^\]]*)\][ \t]*:[ \t]*(.*)$/i.exec(l);
    if (tg) {
      const text = (tg[3] as string).trim();
      if (text !== '') cur.tagged.push({ key: (tg[1] as string).toLowerCase() as 'title' | 'story', version: (tg[2] as string).trim(), text, line: ln });
      continue;
    }
    const st = /^story:[ \t]*(.*)$/i.exec(l);
    if (st) {
      cur.story = (st[1] as string).trim();
      continue;
    }
    const sc = /^[-*][ \t]+([0-9]+(?:\.[0-9]+)?)[ \t]*:[ \t]*(\S+)$/.exec(l);
    if (sc) {
      cur.scenes.push({ phase: sc[1] as string, id: sc[2] as string, line: ln });
      continue;
    }
    if (/^[-*][ \t]/.test(l)) d.problems.push({ line: ln, msg: `not a scene line (- <phase>: <scene id>): ${l.replace(/^[-*][ \t]+/, '')}` });
  }
  return d;
}

/** '' when `name` can be the video's file name as it is; else why not */
export function journeyNameProblem(name: string): string {
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) return `"${name}" cannot be a file name (no < > : " / \\ | ? *)`;
  if (filmSafeName(name) !== name || /^\./.test(name)) return `"${name}" cannot be a file name (no dot or space at either end, no double space)`;
  if (Buffer.byteLength(name) > 200) return `"${name.slice(0, 40)}…" is too long for a file name`;
  return '';
}

/** the journey's name in version `version` (its card and its file): `title[<version>]:`, else the name */
export function journeyTitle(j: Journey, version: string): string {
  return (version !== '' ? j.tagged.findLast((t) => t.key === 'title' && t.version === version)?.text : undefined) ?? j.name;
}

/** its story in version `version`: `story[<version>]:`, else `story:` */
export function journeyStory(j: Journey, version: string): string {
  return (version !== '' ? j.tagged.findLast((t) => t.key === 'story' && t.version === version)?.text : undefined) ?? j.story;
}

/**
 * THE lint of the journeys file: the parser's problems, a `title[x]:`/`story[x]:` for a version that
 * PERSONAS.md does not declare (`declared`), a `title[x]:` that cannot be a file name, two journeys with one name (any case), a name
 * that cannot be a file name, a journey with no scene, a phase with no folder or no film file, a
 * scene id that phase's film does not have. `lookup(phase)` answers with the phase's scene ids (null
 * = no folder; `ids` null = no film file). Sorted by line.
 */
export function journeyProblems(d: Journeys, lookup: (phase: string) => { ids: string[] | null; p: string } | null, declared: string[]): JourneyProblem[] {
  const out = [...d.problems];
  for (const t of d.journeys.flatMap((j) => j.tagged)) {
    if (!declared.includes(t.version)) out.push({ line: t.line, msg: `${t.key}[${t.version}]: — ${t.version} is not a version of .planning/PERSONAS.md ## Film (versions: ${declared.join(', ') || 'none'})` });
    else if (t.key === 'title' && journeyNameProblem(t.text) !== '') out.push({ line: t.line, msg: journeyNameProblem(t.text) });
  }
  const seen = new Map<string, number>();
  for (const j of d.journeys) {
    const k = j.name.toLowerCase();
    if (seen.has(k)) out.push({ line: j.line, msg: `two journeys are called "${j.name}" (lines ${seen.get(k)} and ${j.line})` });
    else seen.set(k, j.line);
    const bad = journeyNameProblem(j.name);
    if (bad !== '') out.push({ line: j.line, msg: bad });
    if (j.scenes.length === 0) out.push({ line: j.line, msg: `the journey "${j.name}" has no scene (- <phase>: <scene id>)` });
    for (const s of j.scenes) {
      const ph = lookup(s.phase);
      if (ph === null) out.push({ line: s.line, msg: `phase ${s.phase} has no folder in .planning/phases/` });
      else if (ph.ids === null) out.push({ line: s.line, msg: `phase ${s.phase} has no film file (${ph.p}-FILM.md): gsdt-film init ${s.phase}` });
      else if (!ph.ids.includes(s.id)) out.push({ line: s.line, msg: `phase ${s.phase}'s film has no scene ${s.id} (scenes: ${ph.ids.join(', ') || 'none'})` });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

/** the journey's video: `<name>.mp4`, or `<name> (AR).mp4` for a version */
export function journeyVideoName(name: string, version = ''): string {
  return `${name}${filmVersionTag(version)}.mp4`;
}

/** its tile sheet: `<film dir>/.raw/journeys/<name>[ (AR)]-sheet.png` */
export function journeySheet(filmDir: string, name: string, version = ''): string {
  return path.join(filmDir, '.raw', 'journeys', `${name}${filmVersionTag(version)}-sheet.png`);
}
