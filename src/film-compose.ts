// src/film-compose.ts — how the film runner puts a video together (docs/plan-film.md §3, steps 5–6),
// as pure functions: the frame's layout (one pane, or two side by side), the ffmpeg argument arrays
// (a scene, the opening card, the join, the tile sheet, the blank-frame pass), where the raw takes
// and the sheets go, and the result of a run merged with the earlier one (a `--scene` retake).
// src/film-run.ts runs them; nothing here starts a process.
import path from 'node:path';
import type { FilmPartKey, FilmResult, FilmSceneResult, FilmVideoResult } from './film.ts';
import { esc } from './ui-check.ts';

/** the video: 1920x1080, 25 fps, the caption bar at the bottom */
export const FILM_W = 1920;
export const FILM_H = 1080;
export const FILM_CAP_H = 120;
export const FILM_FPS = 25;
/** the opening card's length (s) */
export const FILM_CARD_S = 4;
/** every scene and every card is encoded with exactly these, so the join can copy and a reader of the joined video never starts over at a join: the chroma location (the browser recordings carry another one), the color range, matrix, primaries and transfer (left unset, an older ffmpeg tags the card and the scenes differently), and the H.264 profile, level and keyframe spacing */
export const FILM_ENCODE = ['-r', String(FILM_FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-profile:v', 'high', '-level:v', '4.0', '-g', String(FILM_FPS * 2), '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-chroma_sample_location', 'left', '-movflags', '+faststart', '-an'];
/** the last stage of every card's and scene's filter graph: a real conversion to BT.709 limited range, then the same tags on each frame (`setparams` keeps these option names from ffmpeg 4.4 on) and a square pixel */
export const FILM_FINISH = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709';
const QUIET = ['-hide_banner', '-loglevel', 'error', '-y'];

export type Box = { x: number; y: number; w: number; h: number };
export type Layout = { view: { width: number; height: number }; panes: Box[] };

const even = (x: number): number => Math.round(x / 2) * 2;
const sec = (x: number): string => x.toFixed(2);

/** one pane's viewport width by default: recorded at this width and scaled UP to the pane, so the app shows ~22% larger */
export const FILM_VIEW_W = 1280;
/** the most an `at:` width is scaled up to fit the pane */
export const FILM_SCALE_MAX = 1.5;

/**
 * Where the panes go in the frame. One pane: the slot is 1560x890 at (180, 70); the browser is
 * 1280 wide with the slot's aspect ratio (1280x730), scaled up to the slot. `at:` sets the width: it
 * is scaled to fit the slot (down for a wide one, up to 1.5x); a narrower one (a phone) is not
 * stretched across the slot — it keeps the default height and the default's scale, centred. Two:
 * 1180x1000 browsers shown at 940x796, side by side from y 118 (the names go above them); a narrower
 * `at:` is scaled like the others and centred in its slot, a wider one scaled down into it.
 */
export function paneLayout(n: number, at: number | null): Layout {
  if (n < 2) {
    const slot: Box = { x: 180, y: 70, w: 1560, h: 890 };
    const width = at ?? FILM_VIEW_W;
    if (slot.w / width <= FILM_SCALE_MAX) return { view: { width, height: even((width * slot.h) / slot.w) }, panes: [slot] };
    const height = even((FILM_VIEW_W * slot.h) / slot.w);
    const w = Math.min(slot.w, even((width * slot.h) / height));
    return { view: { width, height }, panes: [{ x: slot.x + Math.round((slot.w - w) / 2), y: slot.y, w, h: slot.h }] };
  }
  const slots: Box[] = [{ x: 14, y: 118, w: 940, h: 796 }, { x: 966, y: 118, w: 940, h: 796 }];
  const base = { width: 1180, height: 1000 };
  if (at === null || at === base.width) return { view: base, panes: slots };
  if (at > base.width) {
    return { view: { width: at, height: even((at * base.height) / base.width) }, panes: slots };
  }
  const scale = (slots[0] as Box).h / base.height;
  const w = even(at * scale);
  return { view: { width: at, height: base.height }, panes: slots.map((s) => ({ x: s.x + Math.round((s.w - w) / 2), y: s.y, w, h: s.h })) };
}

/** the major version from `ffmpeg -version` (a build from master, `N-…`, counts as new; unknown = 0) */
export function ffmpegMajor(versionText: string): number {
  const m = /ffmpeg version n?([0-9]+)\./.exec(versionText);
  if (m) return Number(m[1]);
  return /ffmpeg version N-/.test(versionText) ? 99 : 0;
}

/** the option that reads a filter graph from a file: `-/filter_complex` on ffmpeg 7 and later */
export function filterScriptOpt(major: number): string {
  return major >= 7 ? '-/filter_complex' : '-filter_complex_script';
}

/** one recorded browser: where it goes, its raw file, how much of its start to cut, the frames to drop */
export type ComposePane = Box & { file: string; skip: number; drop: Array<[number, number]> };
/** one caption picture, when it shows, and the pane of who it belongs to */
export type ComposeCaption = { png: string; start: number; end: number; pane: number };
export type SceneCompose = {
  /** the background: the dark frame, the title, the persona names */
  bg: string;
  panes: ComposePane[];
  captions: ComposeCaption[];
  /** the outline put around the pane of whoever the caption belongs to (two panes only); null = none */
  outline: string | null;
  /** the scene's length (s) */
  total: number;
  out: string;
  /** the file the graph is written to (the caller writes `graph` there) */
  filterFile: string;
  /** ffmpeg's major version (`ffmpegMajor`) */
  major: number;
};

const between = (a: number, b: number): string => `between(t,${sec(a)},${sec(b)})`;

/** a scene: the argument array and the filter graph (passed through `filterFile`) */
export function sceneArgs(o: SceneCompose): { args: string[]; graph: string } {
  const T = sec(o.total);
  const args = [...QUIET, '-loop', '1', '-t', T, '-i', o.bg];
  for (const p of o.panes) args.push('-ss', sec(p.skip), '-i', p.file);
  for (const c of o.captions) args.push('-loop', '1', '-t', T, '-i', c.png);
  const g: string[] = [];
  let cur = '[0:v]';
  o.panes.forEach((p, i) => {
    const drop = p.drop.length > 0 ? `select='not(${p.drop.map(([a, b]) => `between(n,${a},${b})`).join('+')})',fps=${FILM_FPS},` : '';
    g.push(`[${i + 1}:v]setpts=PTS-STARTPTS,fps=${FILM_FPS},${drop}scale=${p.w}:${p.h}:flags=lanczos[p${i}]`);
    g.push(`${cur}[p${i}]overlay=${p.x}:${p.y}:eof_action=repeat[s${i}]`);
    cur = `[s${i}]`;
  });
  if (o.outline !== null && o.panes.length > 1) {
    const by = new Map<number, string[]>();
    for (const c of o.captions) {
      if (c.pane < 0 || c.pane >= o.panes.length) continue;
      by.set(c.pane, [...(by.get(c.pane) ?? []), between(c.start, c.end)]);
    }
    const ids = [...by.keys()].sort((a, b) => a - b);
    if (ids.length > 0) {
      const idx = 1 + o.panes.length + o.captions.length;
      args.push('-loop', '1', '-t', T, '-i', o.outline);
      g.push(`[${idx}:v]split=${ids.length}${ids.map((_, k) => `[fr${k}]`).join('')}`);
      ids.forEach((pi, k) => {
        const p = o.panes[pi] as ComposePane;
        g.push(`${cur}[fr${k}]overlay=${p.x - 6}:${p.y - 6}:enable='${(by.get(pi) as string[]).join('+')}'[h${k}]`);
        cur = `[h${k}]`;
      });
    }
  }
  o.captions.forEach((c, i) => {
    g.push(`${cur}[${1 + o.panes.length + i}:v]overlay=0:${FILM_H - FILM_CAP_H}:enable='${between(c.start, c.end)}'[c${i}]`);
    cur = `[c${i}]`;
  });
  g.push(`${cur}${FILM_FINISH}[out]`); // as the card's: a mismatch makes a reader of the joined video start over at the join
  args.push(filterScriptOpt(o.major), o.filterFile, '-map', '[out]', '-t', T, ...FILM_ENCODE, o.out);
  return { args, graph: g.join(';') };
}

/** the blank-frame pass of one raw pane: the same cut and frame rate as `sceneArgs`, each frame's YMIN on stderr */
export function statsArgs(file: string, skip: number): string[] {
  return ['-hide_banner', '-nostats', '-ss', sec(skip), '-i', file, '-vf', `setpts=PTS-STARTPTS,fps=${FILM_FPS},scale=32:18:flags=area,signalstats,metadata=print:key=lavfi.signalstats.YMIN`, '-f', 'null', '-'];
}

/** the opening card: one picture for `seconds`, encoded as the scenes are */
export function cardArgs(png: string, seconds: number, out: string): string[] {
  return [...QUIET, '-loop', '1', '-t', sec(seconds), '-i', png, '-vf', `fps=${FILM_FPS},${FILM_FINISH}`, '-t', sec(seconds), ...FILM_ENCODE, out];
}

/** the concat demuxer's list */
export function concatList(files: string[]): string {
  return files.map((f) => `file '${f.replace(/'/g, "'\\''")}'\n`).join('');
}

/** the join: the card and the scenes, copied (they share every encoding parameter) */
export function concatArgs(list: string, out: string): string[] {
  return [...QUIET, '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', out];
}

/**
 * A journey: the opening card (a picture, `seconds` long), then the scenes' composed takes, joined
 * WITH a re-encode through the same pinned settings — a take filmed by an older toolkit may carry
 * other parameters, so a stream copy could make a reader start over at a join. Each input is brought
 * to the frame (25 fps, 1920x1080, letterboxed when its shape differs) and through FILM_FINISH, then
 * the concat filter.
 */
export function journeyArgs(cardPng: string, seconds: number, takes: string[], out: string): string[] {
  const args = [...QUIET, '-loop', '1', '-t', sec(seconds), '-i', cardPng];
  for (const t of takes) args.push('-i', t);
  const n = takes.length + 1;
  const norm = Array.from({ length: n }, (_, i) => `[${i}:v]setpts=PTS-STARTPTS,fps=${FILM_FPS},scale=${FILM_W}:${FILM_H}:force_original_aspect_ratio=decrease,pad=${FILM_W}:${FILM_H}:(ow-iw)/2:(oh-ih)/2:color=0x0b1220,${FILM_FINISH}[v${i}]`);
  const graph = `${norm.join(';')};${Array.from({ length: n }, (_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[out]`;
  args.push('-filter_complex', graph, '-map', '[out]', ...FILM_ENCODE, '-f', 'mp4', out);
  return args;
}

/** the tile sheet: a frame every 5 s (more apart for a long video: at most 24 tiles), 6 across */
export function sheetPlan(seconds: number): { every: number; n: number; cols: number; rows: number } {
  const every = Math.max(5, Math.ceil(seconds / 24));
  const n = Math.min(24, Math.max(1, Math.ceil(seconds / every)));
  const cols = Math.min(6, n);
  return { every, n, cols, rows: Math.ceil(n / cols) };
}

export function sheetArgs(video: string, out: string, seconds: number): string[] {
  const p = sheetPlan(seconds);
  // the first frame, then one every `every` s (the card is in it; fps=1/N would start mid-way)
  return [...QUIET, '-i', video, '-vf', `select='isnan(prev_selected_t)+gte(t-prev_selected_t,${p.every})',scale=480:-2,tile=${p.cols}x${p.rows}`, '-frames:v', '1', out];
}

// ── places ──────────────────────────────────────────────────────────────────

/** the raw folder's name of phase P's version `v`: `<P>`, or `<P>.<v>` ('' = the base) */
export function filmRawKey(p: string, v: string): string {
  return v === '' ? p : `${p}.${v}`;
}
/** the raw takes and the sheets of phase P (`filmRawKey` for a version): `<film dir>/.raw/<P>[.<v>]/` */
export function filmRawDir(filmDir: string, p: string): string {
  return path.join(filmDir, '.raw', p);
}
/** one scene's composed take, kept for a retake's join (and for journeys later) */
export function filmRawScene(filmDir: string, p: string, id: string): string {
  return path.join(filmRawDir(filmDir, p), `${id}.mp4`);
}
/** a video's tile sheet */
export function filmSheet(filmDir: string, p: string, part: FilmPartKey): string {
  return path.join(filmRawDir(filmDir, p), `${part}-sheet.png`);
}

// ── the result ──────────────────────────────────────────────────────────────

/** what one run did: the scenes it played (or joined from earlier takes), the videos it made, the parts it ran */
export type FilmRunOutcome = { scenes: FilmSceneResult[]; videos: FilmVideoResult[]; parts: FilmPartKey[] };

/**
 * The result of a run merged with the earlier one: each scene of the film (in its order) from this
 * run, else from the earlier result (a scene no longer in the film is dropped); the videos of the
 * parts this run ran (none when it made none), the earlier ones for the other parts. `clean` only
 * when every scene of the film has a `filmed` line.
 */
export function filmResultMerge(old: FilmResult | null, run: FilmRunOutcome, scenes: Array<{ id: string; part: FilmPartKey }>): Pick<FilmResult, 'status' | 'scenes' | 'videos'> {
  const out: FilmSceneResult[] = [];
  for (const s of scenes) {
    const r = run.scenes.find((x) => x.id === s.id && x.part === s.part) ?? old?.scenes.find((x) => x.id === s.id && x.part === s.part);
    if (r) out.push(r);
  }
  const videos: FilmVideoResult[] = [];
  for (const k of ['main', 'other'] as const) {
    if (run.parts.includes(k)) videos.push(...run.videos.filter((v) => v.part === k));
    else videos.push(...(old?.videos.filter((v) => v.part === k) ?? []));
  }
  const clean = scenes.every((s) => out.some((r) => r.id === s.id && r.part === s.part && r.filmed));
  return { status: clean ? 'clean' : 'incomplete', scenes: out, videos };
}

// ── the pictures the browser renders (everything HTML-escaped) ──────────────

// single quotes only: this goes inside a style="…" attribute
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const ACCENT = '#facc15';

/**
 * The direction a text is read in: its first strong character decides (Hebrew, Arabic, Syriac,
 * Thaana, NKo and the Arabic presentation forms → `rtl`; any other letter, or none → `ltr`). Each
 * piece the runner draws (the caption bar, the top bar, the card) is laid out by it.
 */
export function textDir(s: string): 'ltr' | 'rtl' {
  for (const ch of s) {
    if (/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(ch)) {
      if (/[\p{L}]/u.test(ch)) return 'rtl';
      continue;
    }
    if (/\p{L}/u.test(ch)) return 'ltr';
  }
  return 'ltr';
}

/** the scene's background: the dark frame, the title (and the scene's), each pane's frame and, for two, the persona over it; the top bar runs in the title's direction (in `rtl` the title is on the right, the scene after it) */
export function bgHtml(title: string, scene: string, labels: string[], lay: Layout): string {
  const frames = lay.panes.map((p) => `<div style="position:absolute;left:${p.x - 2}px;top:${p.y - 2}px;width:${p.w + 4}px;height:${p.h + 4}px;border-radius:8px;background:#1e293b"></div>`).join('');
  const names = lay.panes.length > 1
    ? lay.panes.map((p, i) => `<div dir="${textDir(labels[i] ?? '')}" style="position:absolute;left:${p.x}px;top:${p.y - 42}px;width:${p.w}px;text-align:center;color:#cbd5e1;font-size:24px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(labels[i] ?? '')}</div>`).join('')
    : '';
  const d = textDir(title !== '' ? title : scene);
  return `<!doctype html><meta charset="utf-8"><body style="margin:0;width:${FILM_W}px;height:${FILM_H}px;background:#0b1220;${FONT};position:relative;overflow:hidden">`
    + `<div class="top" dir="${d}" style="position:absolute;left:24px;top:14px;right:24px;display:flex;gap:14px;align-items:baseline;color:#fff;font-size:30px;font-weight:700;white-space:nowrap;overflow:hidden">`
    + `<span dir="${textDir(title)}" style="flex:0 1 auto;overflow:hidden;text-overflow:ellipsis">${esc(title)}</span>`
    + (scene !== '' ? `<span style="color:#94a3b8;font-weight:400">·</span><span dir="${textDir(scene)}" style="flex:0 1 auto;color:#94a3b8;font-weight:400;overflow:hidden;text-overflow:ellipsis">${esc(scene)}</span>` : '')
    + '</div>'
    + `${names}${frames}</body>`;
}

/**
 * A caption: who (the name tag, in the accent color), then the text; a transparent 1920x120 picture.
 * The bar runs in the text's direction (`textDir`): in `rtl` the name tag comes first on the right
 * and the text after it, to its left (a flex row under `dir="rtl"`; nothing is reversed by hand).
 */
export function captionHtml(who: string, text: string): string {
  const d = textDir(text);
  return `<!doctype html><meta charset="utf-8"><body style="margin:0;background:transparent;${FONT}">`
    + `<div style="width:${FILM_W}px;height:${FILM_CAP_H}px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:0 48px">`
    + `<div class="bar" dir="${d}" style="display:flex;align-items:baseline;gap:16px;max-width:100%;color:#fff;font-size:32px;line-height:1.28">`
    + (who !== '' ? `<span class="who" dir="${textDir(who)}" style="flex:none;color:${ACCENT};font-weight:700;white-space:nowrap">${esc(who)}</span>` : '')
    + `<span class="cap" dir="${d}">${esc(text)}</span></div></div></body>`;
}

/** the outline around the pane of whoever speaks (w x h = the pane) */
export function outlineHtml(w: number, h: number): string {
  return `<!doctype html><body style="margin:0;background:transparent"><div style="width:${w + 12}px;height:${h + 12}px;box-sizing:border-box;border:5px solid ${ACCENT};border-radius:10px"></div></body>`;
}

/** the opening card: the title, "Other cases" (or the film's `other:`) for the second video, the story; each line in its own direction */
export function cardHtml(title: string, kicker: string, story: string): string {
  return `<!doctype html><meta charset="utf-8"><body dir="${textDir(title)}" style="margin:0;width:${FILM_W}px;height:${FILM_H}px;background:#0b1220;${FONT};display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">`
    + `<div dir="${textDir(title)}" style="color:#fff;font-size:64px;font-weight:700;max-width:1600px">${esc(title)}</div>`
    + (kicker !== '' ? `<div dir="${textDir(kicker)}" style="color:${ACCENT};font-size:36px;font-weight:600;margin-top:20px">${esc(kicker)}</div>` : '')
    + (story !== '' ? `<div dir="${textDir(story)}" style="color:#cbd5e1;font-size:34px;line-height:1.35;margin-top:36px;max-width:1400px">${esc(story)}</div>` : '')
    + '</body>';
}
