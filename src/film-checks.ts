// src/film-checks.ts — the bad-take checks of the film runner (docs/plan-film.md §3, F1–F7) as pure
// functions, with no browser: the runner (src/film-run.ts) reads the page's TEXT and EVENTS after
// every step and asks these. Never by looking at a picture. Also the pace of a take (how long a
// caption is held, how fast the pointer and the keys go) and the blank-frame finder the composer
// uses (`blankRuns`). F8 (a never-say word in a caption) is the lint's, in src/film.ts.

/** one thing found on screen: what matched, and the text around it */
export type Hit = { what: string; near: string };

/** the words that look like test data (F2), lower case; `null` is handled apart (only as a whole cell) */
export const FILM_TEST_WORDS = ['test', 'foo', 'bar', 'lorem', 'asdf', 'example.com', 'todo', 'undefined', 'nan', '[object object]'];
/** the longest run of blank frames the composer drops (a page change), and what "blank" is (YMIN of the frame) */
export const FILM_BLANK_MAX = 10;
export const FILM_BLANK_WHITE = 235;
/** F6: the longest a spinner may stay after a step (ms) */
export const FILM_SPINNER_MS = 4000;
/** the step timeout (F1) when GSDT_FILM_STEP_MS does not say */
export const FILM_STEP_MS = 15000;
/** a `why` in the result file is cut to this */
export const FILM_WHY_MAX = 160;

const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fold = (s: string): string => s.replace(/\s+/g, ' ').trim();
const cutTo = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** the text around index i (one line, ~30 characters each side) */
function near(text: string, i: number, len: number): string {
  const a = Math.max(0, i - 30);
  const b = Math.min(text.length, i + len + 30);
  return `${a > 0 ? '…' : ''}${fold(text.slice(a, b))}${b < text.length ? '…' : ''}`;
}

/** the text with every `allow:` text taken out (any case): what is real here is never refused */
export function liftAllow(text: string, allow: string[]): string {
  let t = text;
  for (const a of allow) if (a.trim() !== '') t = t.replace(new RegExp(reEsc(a.trim()), 'giu'), ' ');
  return t;
}

/** F2: text that looks like test data — the words as whole words, any case; `null` only as a whole line or cell */
export function testDataHits(text: string, allow: string[] = []): Hit[] {
  const t = liftAllow(text, allow);
  const out: Hit[] = [];
  for (const w of FILM_TEST_WORDS) {
    const m = new RegExp(`(?<![\\p{L}\\p{N}_])${reEsc(w)}(?![\\p{L}\\p{N}_])`, 'iu').exec(t);
    if (m) out.push({ what: w, near: near(t, m.index, m[0].length) });
  }
  const cells = t.split(/[\n\t]/);
  const nul = cells.findIndex((c) => c.trim().toLowerCase() === 'null');
  if (nul >= 0) out.push({ what: 'null', near: fold(cells.slice(Math.max(0, nul - 2), nul + 3).join(' | ')) });
  return out;
}

/** F3: a raw id on screen — a UUID, or 24 or more hex characters in one word */
export function rawIdHits(text: string, allow: string[] = []): Hit[] {
  const t = liftAllow(text, allow);
  const out: Hit[] = [];
  const re = /(?<![0-9A-Za-z])(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,})(?![0-9A-Za-z])/gi;
  for (const m of t.matchAll(re)) out.push({ what: m[0], near: near(t, m.index ?? 0, m[0].length) });
  return out;
}

/** F4: a placeholder on screen — `{{…}}`, `${…}`, a bare `%s` */
export function placeholderHits(text: string, allow: string[] = []): Hit[] {
  const t = liftAllow(text, allow);
  const out: Hit[] = [];
  const re = /\{\{[^{}\n]*\}\}|\$\{[^{}\n]*\}|(?<![\p{L}\p{N}_%])%s(?![\p{L}\p{N}_])/gu;
  for (const m of t.matchAll(re)) out.push({ what: m[0], near: near(t, m.index ?? 0, m[0].length) });
  return out;
}

/** F2–F4 on what a screen shows: the first problem (a placeholder, then a raw id, then test data), or null */
export function textCheck(text: string, allow: string[]): { code: 'F2' | 'F3' | 'F4'; what: string } | null {
  const p = placeholderHits(text, allow)[0];
  if (p) return { code: 'F4', what: `a placeholder is on screen: "${p.what}" in "${p.near}"` };
  const r = rawIdHits(text, allow)[0];
  if (r) return { code: 'F3', what: `a raw id is on screen: "${r.what}" in "${r.near}"` };
  const d = testDataHits(text, allow)[0];
  if (d) return { code: 'F2', what: `visible text looks like test data: "${d.what}" in "${d.near}"` };
  return null;
}

const ERROR_WORDS = /\berrors?\b|\bfailed\b|went wrong/i;

/**
 * F5: an error surfaced — a page error, a response of 500 or more, or a visible alert whose text has
 * `error`, `failed` or `went wrong`, unless one of `named` (the scene's `see:` texts that excuse it:
 * an "other case" shows a refusal on purpose) is in that alert's text. A page error or a 5xx is never
 * excused. '' = none; else what surfaced, in words.
 */
export function errorHit(alerts: string[], pageErrors: string[], badResponses: string[], named: string[]): string {
  const pe = pageErrors[0];
  if (pe !== undefined) return `a page error: ${fold(pe.split('\n')[0] ?? pe)}`;
  const br = badResponses[0];
  if (br !== undefined) return `the server answered ${fold(br)}`;
  const ns = named.map((n) => fold(n).toLowerCase()).filter((n) => n !== '');
  for (const a of alerts) {
    const t = fold(a);
    if (!ERROR_WORDS.test(t)) continue;
    if (ns.some((n) => t.toLowerCase().includes(n))) continue;
    return `an error alert: "${t}"`;
  }
  return '';
}

/** F7: the texts a caption quotes ("…" or “…”) */
export function captionQuotes(caption: string): string[] {
  const out: string[] = [];
  for (const m of caption.matchAll(/"([^"]*)"|“([^”]*)”/g)) {
    const q = fold(m[1] ?? m[2] ?? '');
    if (q !== '') out.push(q);
  }
  return out;
}

/** F7: the quotes that were never on screen while the caption showed (any case, spaces folded) */
export function quotesUnseen(quotes: string[], seen: string[]): string[] {
  const s = seen.map((x) => fold(x).toLowerCase());
  return quotes.filter((q) => !s.some((t) => t.includes(fold(q).toLowerCase())));
}

/** the `why` of a refused scene: the step line, the step, what was seen; one line, cut */
export function filmWhy(line: number, label: string, what: string): string {
  return cutTo(fold(`line ${line}${label !== '' ? ` (${label})` : ''}: ${what}`), FILM_WHY_MAX);
}

// ── the pace ────────────────────────────────────────────────────────────────

/** how fast a take goes: human by default; GSDT_FILM_PACE=fast for tests */
export type FilmPace = {
  /** a caption's hold is multiplied by this */
  caption: number;
  /** the pointer's glide: moves, and the pause once it is there (ms) */
  glideSteps: number;
  glideMs: number;
  /** between two typed keys (ms) */
  keyMs: number;
  /** after a click, a fill, a select, a key (ms) */
  afterMs: number;
  /** how long a found `see:` text stays in view (ms) */
  seeMs: number;
  /** held after the last step (ms) */
  endMs: number;
};

export function filmPace(env: NodeJS.ProcessEnv): FilmPace {
  if ((env.GSDT_FILM_PACE ?? '') === 'fast') return { caption: 0.1, glideSteps: 3, glideMs: 40, keyMs: 5, afterMs: 100, seeMs: 100, endMs: 300 };
  return { caption: 1, glideSteps: 14, glideMs: 260, keyMs: 45, afterMs: 700, seeMs: 900, endMs: 1500 };
}

/** F1's timeout of one step: GSDT_FILM_STEP_MS (100 or more), else 15 s */
export function filmStepMs(env: NodeJS.ProcessEnv): number {
  const v = Number(env.GSDT_FILM_STEP_MS ?? '');
  return /^[0-9]+$/.test(env.GSDT_FILM_STEP_MS ?? '') && v >= 100 ? v : FILM_STEP_MS;
}

/** how long a caption is held: max(1800, 55 × its length) ms, times the pace */
export function captionHoldMs(text: string, scale = 1): number {
  return Math.round(Math.max(1800, 55 * text.length) * scale);
}

// ── blank frames ────────────────────────────────────────────────────────────

/** one frame's darkest luma (YMIN of `signalstats`) */
export type FrameStat = { n: number; ymin: number };

/** the frames of ffmpeg's `metadata=print:key=lavfi.signalstats.YMIN` output */
export function parseFrameStats(text: string): FrameStat[] {
  const out: FrameStat[] = [];
  let n = -1;
  for (const l of text.split(/\r?\n/)) {
    const f = /\bframe:\s*([0-9]+)/.exec(l);
    if (f) {
      n = Number(f[1]);
      continue;
    }
    const y = /lavfi\.signalstats\.YMIN=([0-9.]+)/.exec(l);
    if (y && n >= 0) out.push({ n, ymin: Number(y[1]) });
  }
  return out;
}

/**
 * The runs of at most `maxRun` near-white frames (YMIN ≥ `white`) that sit between two frames that
 * are not: a page change's flash. [first n, last n] each. A run at the start or the end, or a longer
 * one, is a real blank page and is left alone.
 */
export function blankRuns(stats: FrameStat[], maxRun = FILM_BLANK_MAX, white = FILM_BLANK_WHITE): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (maxRun < 1) return out;
  let i = 0;
  while (i < stats.length) {
    if ((stats[i] as FrameStat).ymin < white) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < stats.length && (stats[j + 1] as FrameStat).ymin >= white) j++;
    if (i > 0 && j < stats.length - 1 && j - i + 1 <= maxRun) out.push([(stats[i] as FrameStat).n, (stats[j] as FrameStat).n]);
    i = j + 1;
  }
  return out;
}
