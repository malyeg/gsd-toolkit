// The runner behind `gsdt-ui check` (docs/plan-ui-check.md; was lib/ui-check.mjs).
//
//   node src/launch.mjs ui-check <job file>
//
// Opens every page of a phase at three widths in the PROJECT's Playwright,
// measures it (C1–C8), takes the pictures, then walks every job of the phase
// (`## Tasks` in the LAYOUT: C9, C10; docs/plan-ux.md) with a picture after
// each step, and writes into the job's `out` folder: the PNGs, index.html (the
// sheet) and UI-CHECK.md. bin/gsdt-ui publishes that folder only when this
// finished.
//
// Exit: 0 passed, 1 failed checks, 2 could not run (the reason is in
// <out>/error.txt and on stderr).
//
// Trust: this launches the project's own Playwright package, so it runs
// project code with the user's rights — like the project's test suite. It
// uses the library API only and never loads a Playwright config file.
//
// The job file is `key<TAB>value` lines; page, main_button, expect, waive and
// task may repeat (bin/gsdt-ui writes it from <P>-LAYOUT.md and .gsd.conf).
// `task` and `signin` hold one JSON object each (src/ui.ts TaskDef).
import { captureDigest, COMPARE, comparedFile } from './capture.ts';
import { onlyNoise } from './png.ts';
import { backSpots, FITTED_NOWHERE, putSpots, readSpot, readSpots, spotHit, spotOnPage, textOutside, wipeSpots } from './spots.ts';
import type { Spot, SpotText } from './spots.ts';
import { createStateObserver } from './ui-state-probes.ts';
import { inspectLayout, rememberAction } from './ui-probes.ts';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// The browser-side functions below run in the page, not in Node; there is no
// DOM lib in this project, so name the few globals they touch.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;
declare const window: any;
declare const getComputedStyle: any;
declare const CSS: any;
declare const axe: any;

export const SIZES: ReadonlyArray<readonly [number, number]> = [[375, 812], [768, 1024], [1440, 900]];
const BUDGET_MS = 30000; // per page and width: load, fonts, images, expect
const CUT = 200; // longest message in the committed report
const MAX_PER_CHECK = 50; // findings of one check in one picture
const WAIVABLE = ['C1', 'C3', 'C4', 'C5', 'C6', 'C7', 'C11'];
const STEP_MS = 8000; // one step of a walked job: finding its target, doing it
const QUIET_MS = 3000; // after an action: the longest wait for the page to come to rest
const SLOW_MS = 1000; // an action the page answers later than this is a question: did the user see it working?

// The few Playwright members used (no playwright dependency; the film runner, src/film-run.ts, extends them).
export interface PwLocator {
  or(o: PwLocator): PwLocator;
  all(): Promise<PwHandle[]>;
  first(): PwLocator;
  waitFor(o: { state: string; timeout: number }): Promise<void>;
}
export interface PwHandle {
  isVisible(): Promise<boolean>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
  evaluate(fn: (node: any) => unknown): Promise<unknown>;
  click(o: { timeout: number }): Promise<void>;
  fill(value: string, o: { timeout: number }): Promise<void>;
  selectOption(value: { label: string }, o: { timeout: number }): Promise<unknown>;
}
export interface PwRequest { resourceType(): string }
export interface PwResponse { request(): PwRequest; status(): number; url(): string }
export interface PwPage {
  on(ev: string, fn: (a: any) => void): void;
  goto(url: string, o: { waitUntil: string; timeout: number }): Promise<PwResponse | null>;
  url(): string;
  addStyleTag(o: { content: string }): Promise<unknown>;
  evaluate(fn: any, arg?: any): Promise<any>;
  getByText(t: string): PwLocator;
  getByRole(role: string, o: { name: string; exact: boolean }): PwLocator;
  getByLabel(t: string, o: { exact: boolean }): PwLocator;
  getByPlaceholder(t: string, o: { exact: boolean }): PwLocator;
  locator(sel: string): PwLocator;
  screenshot(o: { path: string; fullPage: boolean; animations: string }): Promise<unknown>;
  waitForLoadState(state: string, o: { timeout: number }): Promise<void>;
  keyboard: { press(key: string): Promise<void> };
}
export interface PwContext { newPage(): Promise<PwPage>; close(): Promise<void>; storageState(): Promise<unknown> }
export interface PwBrowser {
  newContext(o: Record<string, unknown>): Promise<PwContext>;
  close(): Promise<void>;
}
export interface PwChromium { launch(o?: Record<string, unknown>): Promise<PwBrowser> }

export class CannotRun extends Error {}
const cannot = (msg: string): never => { throw new CannotRun(msg); };
export const errMsg = (e: unknown): string => String((e instanceof Error ? e.message : e) || e);
export const firstLine = (e: unknown): string => errMsg(e).split('\n')[0] ?? '';
export const cut = (s: unknown, n: number = CUT): string => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
// ` | ` separates the fields of a report line; a newline would end it
export const cell = (s: unknown, n: number = CUT): string => cut(s, n).replace(/\s\|\s/g, ' / ');
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => ESC[c] ?? c);
export const gitHash = (s: string): string =>
  createHash('sha1').update(`blob ${Buffer.byteLength(s)}\0${s}`).digest('hex');

export interface Job {
  repo: string; out: string; url: string; phase: string; prefix: string;
  page: string[]; main_button: string[]; expect: string[]; waive: string[];
  /** `moves:` lines: spots that change by themselves (src/spots.ts); `before`: the folder with the pictures of the yes */
  moves: string[]; before: string[];
  pages: string[]; minfont: number; budget: number; strict: boolean;
  publish?: string; layout?: string; shots?: string; code?: string; sketch?: string;
  globalroot?: string; approot?: string; approot_from?: string;
  axe?: string; axever?: string; axeSource?: string;
  /** the jobs to walk, the sign-in steps, who the screens are for, why there is no job */
  task: string[]; tasks: Task[]; signin?: string; signIn?: Task; user?: string; tasksnone?: string;
  /** `walk` = gsdt-ui walk: no phase, pages are optional. `accept` = the owner test's scenarios
   *  (gsdt-accept run, docs/plan-acceptance.md §3): no pages, one width, no budget, no C11, pictures `<id>-<n>.png` */
  mode?: string;
  /** `style_page:` of DESIGN.md — the page that shows the design system (C11). '' = the line is empty; undefined = no such line */
  stylepage?: string;
  /** why C11 did not run: `unchecked` counts as not checked, `listed` is a note (a DESIGN.md with no style_page: line) */
  c11?: { unchecked?: string; listed?: string };
}
export interface Step { verb: string; arg: string }
export interface Task { id: string; name: string; start: string; budget: number | null; at: number[]; height?: number; steps: Step[] }
export interface Waiver { check: string; page: string; size: string; target: string; reason: string; used?: boolean }
/** what a page paints: each color (#rrggbb) and each font (the first family asked for), with one element that uses it */
export interface Palette { colors: Record<string, { target: string; count: number }>; fonts: Record<string, { target: string; count: number }> }
export interface Conf { button: Record<string, string>; expect: Record<string, string>; waivers: Waiver[]; state?: unknown; secrets?: Array<[string, string]>; style?: Palette; spots?: Spot[] }
interface Finding { check: string; target: string; msg: string }
interface Note { check: string; msg: string }
export interface Shot { checks: string[]; page: string; width: number; file: string; found: Finding[]; asked: Note[]; listed: Note[]; unchecked: Note[] }
export interface WalkStep { n: number; label: string; file: string }
/** one job walked at one width */
export interface Walk { id: string; name: string; width: number; start: string; actions: number; budget: number | null; done: boolean; steps: WalkStep[]; found: Finding[]; asked: Note[]; listed: Note[] }
export interface Playwright {
  name: string; version: string; dir: string; root: string; global?: boolean;
  load: () => { chromium?: PwChromium };
}

export function readJob(file: string): Job {
  const j: Record<string, any> = { page: [], main_button: [], expect: [], waive: [], moves: [], before: [], task: [] };
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const i = line.indexOf('\t');
    if (i < 1) continue;
    const k = line.slice(0, i), v = line.slice(i + 1).trim();
    if (Array.isArray(j[k])) j[k].push(v); else j[k] = v;
  }
  for (const k of ['repo', 'out', 'url', 'phase', 'prefix']) if (!j[k]) cannot(`the job file has no ${k}`);
  const task = (text: string, what: string): Task => {
    let t: any;
    try { t = JSON.parse(text); } catch { return cannot(`the job file's ${what} is not JSON`); }
    if (!t || typeof t.id !== 'string' || typeof t.start !== 'string' || !Array.isArray(t.steps)) cannot(`the job file's ${what} has no id, start or steps`);
    return { id: t.id, name: String(t.name ?? ''), start: t.start, budget: typeof t.budget === 'number' ? t.budget : null, at: Array.isArray(t.at) ? t.at.map(Number) : [],
      ...(Number.isInteger(t.height) && t.height >= 320 && t.height <= 1600 ? { height: t.height } : {}), steps: t.steps.map((x: any) => ({ verb: String(x.verb), arg: String(x.arg) })) };
  };
  j.tasks = j.task.map((t: string) => task(t, 'task'));
  if (j.signin) j.signIn = task(j.signin, 'signin');
  if (!j.page.length && !((j.mode === 'walk' || j.mode === 'accept') && j.tasks.length)) cannot(j.mode === 'walk' ? 'the file has no task to walk and no page' : j.mode === 'accept' ? 'the job file lists no scenario' : 'the job file lists no page');
  j.pages = j.page.map((p: string) => (p.startsWith('/') ? p : '/' + p));
  j.minfont = Number(j.minfont || 12);
  j.budget = Number(j.budget) >= 1000 ? Number(j.budget) : BUDGET_MS;
  j.strict = j.strict === '1';
  return j as Job;
}

// `/page = value` lines → { page: value }; a line without `/page =` holds for every page
export function perPage(lines: string[], pages: string[], key: string): Record<string, string> {
  const map: Record<string, string> = {};
  let all: string | null = null;
  for (const line of lines) {
    const m = /^(\/\S*)\s+=\s+(.+)$/.exec(line);
    if (!m) { if (all !== null) cannot(`${key}: has two lines for every page`); all = line; continue; }
    const pg = m[1] as string;
    if (!pages.includes(pg)) cannot(`${key}: names ${pg}, which is not in pages:`);
    if (pg in map) cannot(`${key}: has two lines for ${pg}`);
    map[pg] = (m[2] as string).trim();
  }
  if (all !== null) for (const p of pages) if (!(p in map)) map[p] = all;
  return map;
}

export function readWaivers(lines: string[], pages: string[]): Waiver[] {
  return lines.map((line) => {
    const f = line.split('|').map((x) => x.trim());
    if (f.length < 5) cannot(`waive: needs 5 fields (<check> | <page> | <width> | <target> | <reason>): ${line}`);
    const [check = '', page = '', size = '', target = ''] = f;
    const reason = f.slice(4).join(' | ');
    if (!WAIVABLE.includes(check)) cannot(`waive: ${check} is not a check that can be waived (${WAIVABLE.join(', ')})`);
    if (page !== '*' && !pages.includes(page)) cannot(`waive: names ${page}, which is not in pages:`);
    if (size !== '*' && !SIZES.some(([w]) => String(w) === size)) cannot(`waive: ${size} is not a width (${SIZES.map(([w]) => w).join(', ')} or *)`);
    if (!target) cannot(`waive: has no target (a selector from the report, or *): ${line}`);
    if (!reason) cannot(`waive: has no reason: ${line}`);
    return { check, page, size, target, reason };
  });
}

// ── the project's Playwright ────────────────────────────────────────────────
// A script outside the project cannot `import` the project's packages, so
// resolve from a package root inside it.
function resolveAt(root: string): Playwright | null {
  if (!fs.existsSync(root)) return null;
  const req = createRequire(path.join(root, 'package.json'));
  for (const name of ['playwright', '@playwright/test']) {
    let entry: string;
    try { entry = req.resolve(name); } catch { continue; }
    let dir = path.dirname(entry), version = '?';
    for (let i = 0; i < 6; i++) {
      try {
        const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
        if (pj.name === name) { version = pj.version; break; }
      } catch { /* keep walking up */ }
      dir = path.dirname(dir);
    }
    return { name, version, dir: fs.realpathSync(dir), root, load: () => req(name) };
  }
  return null;
}

/** the PROJECT's Playwright: `approot` (GSD_PLAYWRIGHT_ROOT or `app:`), the repo, apps/* and packages/*, then the global npm root. The film runner shares it. */
export function findPlaywright(job: Pick<Job, 'repo' | 'approot' | 'approot_from' | 'globalroot' | 'layout'>): Playwright {
  const rel = (d: string) => (path.relative(job.repo, d) || '.').replace(/\\/g, '/');
  if (job.approot) {
    const root = path.resolve(job.repo, job.approot);
    return resolveAt(root) || cannot(`no Playwright in ${rel(root)} (${job.approot_from || 'app:'}). Install it there: npm i -D playwright && npx playwright install chromium`);
  }
  const atRoot = resolveAt(job.repo);
  if (atRoot) return atRoot;
  const found = new Map<string, Playwright>();
  for (const group of ['apps', 'packages']) {
    let names: string[] = [];
    try { names = fs.readdirSync(path.join(job.repo, group)).sort(); } catch { continue; }
    for (const n of names) {
      const hit = resolveAt(path.join(job.repo, group, n));
      if (hit && !found.has(hit.dir)) found.set(hit.dir, hit);
    }
  }
  const hits = [...found.values()];
  if (hits.length === 1) return hits[0] as Playwright;
  if (hits.length > 1) cannot(`several Playwright installs (${hits.map((h) => rel(h.root)).join(', ')}) — say which app this phase uses, in ${job.layout || 'LAYOUT.md'}:  app: <folder>`);
  // Last: the machine's global install (npm i -g playwright), shared by every
  // project that has none of its own. Resolving from the folder above the
  // global node_modules finds the packages inside it.
  if (job.globalroot && path.basename(job.globalroot) === 'node_modules') {
    const hit = resolveAt(path.dirname(job.globalroot));
    if (hit) return { ...hit, global: true };
  }
  return cannot('Playwright not found in this project or globally. Once per machine: npm i -g playwright && npx playwright install chromium  (or in the app: npm i -D playwright)');
}

// ── in the page ─────────────────────────────────────────────────────────────
const NO_MOTION = '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;caret-color:transparent!important}';

async function settle(page: PwPage, left: () => number): Promise<void> {
  // one pass down the page wakes lazy images; then fonts and images
  await page.evaluate(async (ms: number) => {
    const sleep = (t: number) => new Promise((r) => setTimeout(r, t));
    const step = Math.max(200, window.innerHeight);
    for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 60; y += step, i++) { window.scrollTo(0, y); await sleep(40); }
    window.scrollTo(0, 0);
    const until = Date.now() + ms;
    try { await Promise.race([document.fonts.ready, sleep(ms)]); } catch { /* no font API */ }
    while (Date.now() < until && [...document.images].some((im: any) => !im.complete)) await sleep(100);
    await sleep(50);
  }, Math.max(500, Math.min(left(), 10000)));
}

interface Measured {
  c1: { over: number; target: string; right: number } | null;
  c2: Array<{ target: string; text: string }>;
  c4: Array<{ target: string; px: number; text: string; count: number }>;
  c5: Array<{ target: string; src: string }>;
}

// Runs in the browser (serialized by page.evaluate: keep it self-contained).
// Returns plain data only.
function measure({ minfont, okImages }: { minfont: number; okImages: string[] }): Measured {
  const out: Measured = { c1: null, c2: [], c4: [], c5: [] };
  const de = document.documentElement;
  const name = (el: any): string => {
    const one = (e: any): string => {
      if (e.id) return '#' + CSS.escape(e.id);
      const cls = [...e.classList].slice(0, 2).map((c: any) => '.' + CSS.escape(c)).join('');
      return e.tagName.toLowerCase() + cls;
    };
    const parts = [one(el)];
    for (let e = el.parentElement, i = 0; e && e !== document.body && i < 2 && !(parts[0] as string).startsWith('#'); e = e.parentElement, i++) parts.unshift(one(e));
    return parts.join(' > ');
  };
  const ownText = (el: any): string => {
    let t = '';
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.nodeValue;
    return t.replace(/\s+/g, ' ').trim();
  };
  // Hidden = not painted for a sighted user. Measured on the rendered box:
  // an `aria-hidden` or `sr-only` label says nothing about what is painted.
  const hiddenBox = new WeakMap();
  const boxHidden = (el: any): boolean => {
    if (hiddenBox.has(el)) return hiddenBox.get(el);
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    let h = cs.display === 'none' || parseFloat(cs.opacity) < 0.05
      || (cs.overflow !== 'visible' && (r.width <= 1 || r.height <= 1))
      || /inset\(\s*(50|100)%/.test(cs.clipPath || '')
      || /rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)/.test(cs.clip || '');
    if (!h && el.parentElement) h = boxHidden(el.parentElement);
    hiddenBox.set(el, h);
    return h;
  };
  const painted = (el: any): boolean => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (cs.visibility !== 'visible' || r.width < 1 || r.height < 1) return false;
    if (r.right + window.scrollX <= 0 || r.bottom + window.scrollY <= 0) return false;
    return !boxHidden(el);
  };

  // C1 — the page scrolls sideways
  const over = de.scrollWidth - de.clientWidth;
  if (over > 1) {
    let widest: any = null, right = de.clientWidth;
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > right + 0.5 && painted(el)) { right = r.right; widest = el; }
    }
    out.c1 = { over: Math.round(over), target: widest ? name(widest) : 'html', right: Math.round(right) };
  }

  const smallSeen = new Map<string, { target: string; px: number; text: string; count: number }>();
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION'].includes(el.tagName)) continue;
    const text = ownText(el);
    if (text.length < 2 || !painted(el)) continue;
    const cs = getComputedStyle(el);
    // C4 — small text; a transform that shrinks the box shrinks the text too.
    // offsetWidth is rounded to whole pixels, so a gap of 1px or less is rounding, not a shrink
    const boxW = el.getBoundingClientRect().width;
    const scale = el.offsetWidth > 0 && el.offsetWidth - boxW > 1 ? boxW / el.offsetWidth : 1;
    const px = parseFloat(cs.fontSize) * (scale > 0 && scale < 1 ? scale : 1);
    if (px < minfont - 0.01) {
      const key = name(el) + '|' + px.toFixed(1);
      const seen = smallSeen.get(key);
      if (seen) seen.count++; else smallSeen.set(key, { target: name(el), px: Math.round(px * 10) / 10, text: text.slice(0, 40), count: 1 });
    }
    // C2 — text that may be cut off by its own box
    const cutX = cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
    const cutY = cs.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1;
    const meant = cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none')
      || ['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY);
    if ((cutX || cutY) && !meant) out.c2.push({ target: name(el), text: text.slice(0, 40) });
  }
  out.c4 = [...smallSeen.values()];

  // C5 — broken <img> (CSS backgrounds are out of scope)
  for (const im of document.images) {
    const src = im.currentSrc || im.getAttribute('src') || '';
    if (!src || !im.complete || im.naturalWidth > 0) continue;
    if (okImages.includes(im.currentSrc || im.src)) continue; // loaded, but has no size of its own (some SVGs)
    out.c5.push({ target: name(im), src: src.slice(0, 120) });
  }
  return out;
}

// ── C11: the colors and fonts of a page, held against the style page ─────────
// Runs in the browser (serialized by page.evaluate: keep it self-contained).
// A color is what the user sees painted: the text color of an element with its own text, a
// background that is not see-through, a border that has a width. Any CSS color syntax is turned
// into #rrggbb by a canvas, with the alpha left out (a see-through black is still the black of the
// design system). A font is the first family of the stack, as the page asks for it. Not looked at:
// pictures, SVG, gradients, shadows, ::before/::after, and states the page is not in (hover, focus).
function palette(): Palette {
  const out: Palette = { colors: {}, fonts: {} };
  const name = (el: any): string => {
    const one = (e: any): string => {
      if (e.id) return '#' + CSS.escape(e.id);
      const cls = [...e.classList].slice(0, 2).map((c: any) => '.' + CSS.escape(c)).join('');
      return e.tagName.toLowerCase() + cls;
    };
    const parts = [one(el)];
    for (let e = el.parentElement, i = 0; e && e !== document.body && i < 2 && !(parts[0] as string).startsWith('#'); e = e.parentElement, i++) parts.unshift(one(e));
    return parts.join(' > ');
  };
  const hiddenBox = new WeakMap();
  const boxHidden = (el: any): boolean => {
    if (hiddenBox.has(el)) return hiddenBox.get(el);
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    let h = cs.display === 'none' || parseFloat(cs.opacity) < 0.05
      || (cs.overflow !== 'visible' && (r.width <= 1 || r.height <= 1))
      || /inset\(\s*(50|100)%/.test(cs.clipPath || '')
      || /rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)/.test(cs.clip || '');
    if (!h && el.parentElement) h = boxHidden(el.parentElement);
    hiddenBox.set(el, h);
    return h;
  };
  const painted = (el: any): boolean => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (cs.visibility !== 'visible' || r.width < 1 || r.height < 1) return false;
    return !boxHidden(el);
  };
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const memo = new Map<string, string>();
  const alpha = (a: string): number => (a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a));
  // '' = see-through, or a value the browser cannot paint
  const hex = (color: string): string => {
    const known = memo.get(color);
    if (known !== undefined) return known;
    let c = String(color).trim(), a = 1, m;
    if ((m = /^(rgb|hsl)a\((.*),\s*([0-9.]+%?)\s*\)$/i.exec(c))) { a = alpha(m[3] as string); c = `${m[1]}(${m[2]})`; }
    else if ((m = /^(.*?)\s*\/\s*([0-9.]+%?)\s*\)$/.exec(c))) { a = alpha(m[2] as string); c = `${m[1]})`; }
    let h = '';
    if (ctx && a > 0.02) {
      ctx.fillStyle = '#010203';
      ctx.fillStyle = c;
      if (ctx.fillStyle !== '#010203' || /^#?010203$|^rgb\(1, 2, 3\)$/.test(c)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        h = '#' + [d[0], d[1], d[2]].map((n: number) => n.toString(16).padStart(2, '0')).join('');
      }
    }
    memo.set(color, h);
    return h;
  };
  const put = (map: Record<string, { target: string; count: number }>, key: string, el: any): void => {
    if (!key) return;
    const e = map[key];
    if (e) e.count++; else map[key] = { target: name(el), count: 1 };
  };
  const ownText = (el: any): boolean => {
    for (const n of el.childNodes) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true;
    return false;
  };
  for (const el of [document.body, ...document.body.querySelectorAll('*')]) {
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue; // SVG, MathML
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION', 'HEAD', 'BR'].includes(el.tagName)) continue;
    if (!painted(el)) continue;
    const cs = getComputedStyle(el);
    if (ownText(el)) {
      put(out.colors, hex(cs.color), el);
      put(out.fonts, (String(cs.fontFamily).split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '').toLowerCase(), el);
    }
    put(out.colors, hex(cs.backgroundColor), el);
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const st = cs[`border${side}Style`];
      if (parseFloat(cs[`border${side}Width`]) > 0 && st !== 'none' && st !== 'hidden') put(out.colors, hex(cs[`border${side}Color`]), el);
    }
  }
  return out;
}

/** The address of the style page: `style_page:` is a path of the app, or a whole URL. */
const styleUrl = (job: Job): string => (/^https?:\/\//.test(job.stylepage ?? '') ? (job.stylepage as string) : job.url.replace(/\/$/, '') + '/' + (job.stylepage ?? '').replace(/^\//, ''));
const samePage = (job: Job, pagePath: string): boolean => {
  try { return new URL(styleUrl(job)).pathname.replace(/\/+$/, '') === new URL(job.url.replace(/\/$/, '') + pagePath).pathname.replace(/\/+$/, ''); } catch { return false; }
};

/** What the style page paints, at every width: the colors and fonts the design system allows. Throws when it cannot be read. */
async function stylePalette(browser: PwBrowser, job: Job, conf: Conf): Promise<Palette> {
  const all: Palette = { colors: {}, fonts: {} };
  const url = new URL(styleUrl(job));
  for (const [width, height] of SIZES) {
    const context = await browser.newContext(contextOptions(conf, width, height));
    try {
      const page = await context.newPage();
      const started = Date.now();
      const res = await page.goto(url.href, { waitUntil: 'load', timeout: job.budget });
      if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
      const now = new URL(page.url());
      if (now.origin !== url.origin || now.pathname.replace(/\/+$/, '') !== url.pathname.replace(/\/+$/, '')) throw new Error(`landed on ${now.pathname} (another page — a login or a redirect?)`);
      await page.addStyleTag({ content: NO_MOTION }).catch(() => {});
      await settle(page, () => Math.max(1000, job.budget - (Date.now() - started))).catch(() => {});
      const p: Palette = await page.evaluate(palette);
      for (const k of ['colors', 'fonts'] as const) for (const [v, e] of Object.entries(p[k])) if (!(v in all[k])) all[k][v] = e;
    } finally { await context.close(); }
  }
  if (Object.keys(all.colors).length === 0) throw new Error('it shows no color (an empty page?)');
  return all;
}

/** C11 findings: what this page paints that the style page does not. `seen` keeps one finding per value. */
export function drift(page: Palette, style: Palette, where: string, seen: Set<string> = new Set()): Finding[] {
  const out: Finding[] = [];
  const many = (n: number): string => (n === 1 ? '1 element uses it' : `${n} elements use it`);
  for (const [c, e] of Object.entries(page.colors)) {
    if (c in style.colors || seen.has(c)) continue;
    seen.add(c);
    out.push({ check: 'C11', target: `${c} · ${e.target}`, msg: `the color ${c} is not on the style page ${where} — ${many(e.count)} here. Use a color of the design system, or add this one to it (DESIGN.md and the style page) with the user's yes` });
  }
  for (const [f, e] of Object.entries(page.fonts)) {
    if (f in style.fonts || seen.has(`font ${f}`)) continue;
    seen.add(`font ${f}`);
    out.push({ check: 'C11', target: `${f} · ${e.target}`, msg: `the font "${f}" is not on the style page ${where} — ${many(e.count)} here. Use a font of the design system, or add this one to it with the user's yes` });
  }
  return out;
}

interface AxeNode { target: string; ratio?: number; need?: string | number; fg?: string; bg?: string }

async function contrast(page: PwPage, axeSource: string): Promise<{ violations: AxeNode[]; incomplete: AxeNode[] }> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations', 'incomplete'] });
    const nodes = (list: any[]) => list.flatMap((rule: any) => rule.nodes.map((n: any) => {
      const d = (n.any.find((c: any) => c.data && c.data.contrastRatio) || {}).data || {};
      return { target: n.target.flat().join(' '), ratio: d.contrastRatio, need: d.expectedContrastRatio, fg: d.fgColor, bg: d.bgColor };
    }));
    return { violations: nodes(r.violations), incomplete: nodes(r.incomplete) };
  });
}

async function mainButton(page: PwPage, want: string, width: number, height: number): Promise<string> {
  const loc = want.startsWith('css=')
    ? page.locator(want.slice(4))
    : page.getByRole('button', { name: want, exact: true }).or(page.getByRole('link', { name: want, exact: true }));
  const seen: PwHandle[] = [];
  for (const h of await loc.all()) if (await h.isVisible()) seen.push(h);
  const one = seen[0];
  if (!one) return 'not found on the page';
  if (seen.length > 1) return `${seen.length} matches — name exactly one (css=<selector>)`;
  const box = await one.boundingBox();
  if (!box) return 'has no box';
  if (box.y < 0 || box.x < 0 || box.y + box.height > height + 0.5 || box.x + box.width > width + 0.5) {
    return `not on the first screen (top ${Math.round(box.y)}px, screen ${height}px)`;
  }
  const covered = await one.evaluate((node: any) => {
    const r = node.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as number[][]) {
      const hit = document.elementFromPoint(r.left + r.width * (fx as number), r.top + r.height * (fy as number));
      if (!hit || (hit !== node && !node.contains(hit))) {
        if (!hit) return 'nothing';
        const cls = [...hit.classList].slice(0, 2).map((c: any) => '.' + c).join('');
        return hit.id ? '#' + hit.id : hit.tagName.toLowerCase() + cls;
      }
    }
    return '';
  });
  return covered ? `covered by ${covered}` : '';
}

// ── one picture ─────────────────────────────────────────────────────────────
/**
 * Take the picture. With marks (`moves:`) also the one for comparing: the same page with a fixed text in the spots that change by themselves, put
 * back at once. It is written only when it differs. An error, a spot that is not there or looks otherwise: there is none, and the real one is compared.
 */
async function snap(page: PwPage, job: Job, conf: Conf, file: string, fullPage: boolean): Promise<void> {
  const real = path.join(job.out, file), twin = path.join(job.out, COMPARE, file);
  const sels = (conf.spots ?? []).map((s) => s.sel), text = async (): Promise<string | null> => (sels.length === 0 ? '' : page.evaluate(textOutside, sels).catch(() => null));
  const then = await text();
  await page.screenshot({ path: real, fullPage, animations: 'disabled' });
  fs.rmSync(twin, { force: true });
  for (let round = 0; conf.spots?.length && round < 3; round++) {
    let n = 0, held = false;
    try {
      const at = new URL(page.url()).pathname;
      for (const s of conf.spots.filter((x) => spotOnPage(x, at))) {
        s.seen = true;
        const texts: SpotText[] | null = await page.evaluate(readSpots, s.sel);
        const hits = (texts ?? []).map((t) => { const h = spotHit(s, t); return h === null ? null : { ...h, own: t.own }; });
        hits.forEach((h, i) => { if (h !== null) ((s.did ??= new Map()).set(`${at}|${i}`, [...new Set([...(s.did.get(`${at}|${i}`) ?? []), h.own.slice(h.from, h.to)])])); });
        if (hits.some((h) => h !== null)) n += await page.evaluate(putSpots, hits);
      }
      if (n > 0) {
        await page.evaluate(wipeSpots);
        fs.mkdirSync(path.dirname(twin), { recursive: true });
        await page.screenshot({ path: twin, fullPage, animations: 'disabled' });
      }
    } catch { n = -1; } finally { held = await page.evaluate(backSpots).catch(() => false); }
    await page.evaluate(wipeSpots).catch(() => {}); // and the next real picture holds nothing of the fixed text
    if (n === 0) break;
    if (n > 0 && held) {
      if (then === null || await text() !== then) fs.rmSync(twin, { force: true }); // a message came or went between the two pictures: the real one is compared
      break;
    }
    fs.rmSync(twin, { force: true }); // the page changed a spot meanwhile (a clock that ticks): once more
  }
  // only drawing noise away from the picture of the yes: that one is compared, so small steps never add up. Not there, or not readable: byte for byte
  const now = fs.readFileSync(comparedFile(job.out, file));
  for (const dir of job.before) {
    const was = comparedFile(dir, file);
    if (!fs.existsSync(was)) continue;
    const old = fs.readFileSync(was);
    if (old.equals(now)) break;
    if (!onlyNoise(old, now)) continue;
    fs.mkdirSync(path.dirname(twin), { recursive: true });
    fs.writeFileSync(twin, old);
    break;
  }
}

function contextOptions(conf: Conf, width: number, height: number): Record<string, unknown> {
  const o: Record<string, unknown> = { viewport: { width, height }, deviceScaleFactor: 1, bypassCSP: true, reducedMotion: 'reduce' };
  if (conf.state !== undefined) o.storageState = conf.state; // signed in (## Sign in)
  return o;
}

async function shoot(browser: PwBrowser, job: Job, conf: Conf, pagePath: string, [width, height]: readonly [number, number], file: string): Promise<Shot> {
  const checks = ['C6', 'C8']; // page errors and navigation are observed even when loading fails
  const found: Finding[] = [];
  const asked: Note[] = [];
  const listed: Note[] = [];
  const unchecked: Note[] = [];
  const add = (check: string, target: string, msg: string) => {
    if (found.filter((f) => f.check === check).length < MAX_PER_CHECK) found.push({ check, target: cell(target), msg: cell(msg) });
  };

  const context = await browser.newContext(contextOptions(conf, width, height));
  const page = await context.newPage();
  const okImages: string[] = [];
  page.on('pageerror', (e) => add('C6', 'page error', e && e.message ? e.message : String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && listed.length < 20) listed.push({ check: 'C6', msg: cell('console error: ' + m.text()) }); });
  page.on('response', (r: PwResponse) => { if (r.request().resourceType() === 'image' && r.status() < 400) okImages.push(r.url()); });

  const started = Date.now();
  const left = () => Math.max(1000, job.budget - (Date.now() - started));
  const target = new URL(job.url.replace(/\/$/, '') + pagePath);
  let loaded = false;
  try {
    const res = await page.goto(target.href, { waitUntil: 'load', timeout: job.budget });
    const same = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');
    const now = new URL(page.url());
    if (res && res.status() >= 400) add('C8', 'load', `HTTP ${res.status()}`);
    else if (now.origin !== target.origin || !same(now.pathname, target.pathname)) add('C8', 'load', `landed on ${now.pathname} (another page — a login or a redirect?)`);
    else loaded = true;
  } catch (e) {
    add('C8', 'load', `could not open the page: ${firstLine(e)}`);
  }

  if (loaded) {
    await page.addStyleTag({ content: NO_MOTION }).catch(() => {});
    await settle(page, left).catch(() => {});
    const expect = conf.expect[pagePath];
    if (expect) {
      try { await page.getByText(expect).first().waitFor({ state: 'visible', timeout: left() }); }
      catch { add('C8', 'expect', `the text "${expect}" is not visible`); loaded = false; }
    }
  }

  if (loaded) {
    const m: Measured = await page.evaluate(measure, { minfont: job.minfont, okImages });
    checks.push('C1', 'C2', 'C4', 'C5');
    if (m.c1) add('C1', m.c1.target, `the page scrolls sideways by ${m.c1.over}px; the widest element ends at ${m.c1.right}px`);
    for (const s of m.c4) add('C4', s.target, `text at ${s.px}px (minimum ${job.minfont}px): "${s.text}"${s.count > 1 ? ` — ${s.count} elements` : ''}`);
    for (const b of m.c5) add('C5', b.target, `image did not load: ${b.src}`);
    if (m.c2.length) {
      asked.push({ check: 'C2', msg: cell(`possible clipped text in ${m.c2.length} element(s): ${m.c2.slice(0, 5).map((c) => `${c.target} "${c.text}"`).join('; ')}`, 400) });
    }
    if (job.axeSource) {
      try {
        const c = await contrast(page, job.axeSource);
        checks.push('C3');
        for (const v of c.violations) add('C3', v.target, `contrast ${v.ratio ?? '?'}:1 (needs ${String(v.need ?? '4.5').replace(/:1$/, '')}:1), ${v.fg ?? '?'} on ${v.bg ?? '?'}`);
        if (c.incomplete.length) {
          asked.push({ check: 'C3', msg: cell(`contrast could not be measured for ${c.incomplete.length} element(s) (text over a picture or a gradient?): ${c.incomplete.slice(0, 5).map((n) => n.target).join('; ')}`) });
        }
      } catch (e) {
        unchecked.push({ check: 'C3', msg: cell(`the contrast check failed to run: ${firstLine(e)}`) });
      }
    } else unchecked.push({ check: 'C3', msg: 'axe-core is missing from the toolkit (lib/vendor/axe-core)' });

    const want = conf.button[pagePath];
    if (want && want !== 'none') {
      try {
        const wrong = await mainButton(page, want, width, height);
        checks.push('C7');
        if (wrong) add('C7', want, `the main button is ${wrong}`);
      } catch (e) {
        add('C7', want, `the main button could not be tested: ${firstLine(e)}`);
      }
    }
    // C11 — colors and fonts that are not in the design system (the style page itself is the measure)
    if (conf.style && !samePage(job, pagePath)) {
      try {
        for (const f of drift(await page.evaluate(palette), conf.style, job.stylepage ?? '')) add(f.check, f.target, f.msg);
        checks.push('C11');
      } catch (e) {
        unchecked.push({ check: 'C11', msg: cell(`the colors and fonts could not be read: ${firstLine(e)}`) });
      }
    }
  }

  let shot = false;
  try {
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
    await snap(page, job, conf, file, true);
    shot = true;
  } catch (e) {
    add('C8', 'picture', `no picture: ${firstLine(e)}`);
  }
  await context.close();
  return { checks, page: pagePath, width, file: shot ? file : '', found, asked, listed, unchecked };
}

// ── a walked job (docs/plan-ux.md) ──────────────────────────────────────────
// A task is the steps a user takes to get one job done. The walk does them in
// the real page and takes a picture of the screen after each one.
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const unq = (s: string): string => s.trim().replace(/^(["'“”‘’])(.*)(["'“”‘’])$/, '$2').trim();
class StepFail extends Error {}
const stepFail = (msg: string): never => { throw new StepFail(msg); };
export const stepLabel = (s: Step): string => `${s.verb}: ${s.arg}`;

/** `<field> = <value>` → [field, value]; the first ` = ` splits */
export function fieldValue(arg: string): [string, string] {
  const m = /^(.*?[^ \t])[ \t]+=[ \t]*(.*)$/.exec(arg);
  return m ? [unq(m[1] as string), unq(m[2] as string)] : [unq(arg), ''];
}

/** the `{env:NAME}` slots of every step: the values to type, and what to hide in a report */
export function envSecrets(tasks: Task[], env: NodeJS.ProcessEnv = process.env): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const t of tasks) for (const s of t.steps) for (const m of s.arg.matchAll(/\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
    const name = m[1] as string;
    const v = env[name];
    if (v === undefined || v === '') cannot(`${t.id === 'sign-in' ? 'Sign in' : t.id} needs the environment variable ${name} ({env:${name}} in "${stepLabel(s)}") — set it, then run again`);
    if (!out.some(([n]) => n === name)) out.push([name, v as string]);
  }
  return out;
}
export const withEnv = (s: string, secrets: Array<[string, string]>): string => s.replace(/\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (all, n) => (secrets.find(([k]) => k === n) ?? ['', all])[1]);
/** a typed secret never reaches a report */
export const redact = (s: string, secrets: Array<[string, string]>): string =>
  // the longest first: a secret that contains another one must not leave its tail behind
  [...secrets].sort((a, b) => b[1].length - a[1].length).reduce((t, [n, v]) => (v.length >= 3 ? t.split(v).join(`{env:${n}}`) : t), s);

// Runs in the browser: count what changes in the document from now on.
export function watch(): void {
  const w = window;
  w.__gsdtM = 0;
  if (w.__gsdtO) w.__gsdtO.disconnect();
  w.__gsdtO = new w.MutationObserver((l: any[]) => { w.__gsdtM += l.length; });
  w.__gsdtO.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
}

/** wait until the page is at rest; the number of changes since `watch`, or null when it is another document now.
 *  `mark.last` moves to the time of the last thing the user could see: a later change, or another document loaded. */
export async function quiet(page: PwPage, live: Set<unknown>, maxMs: number, mark?: { last: number; nav?: boolean }): Promise<number | null> {
  const until = Date.now() + maxMs;
  let last: number | null | undefined, since = Date.now();
  for (;;) {
    let n: number | null;
    try { n = await page.evaluate(() => (typeof window.__gsdtM === 'number' ? window.__gsdtM : null)); }
    catch {
      n = null;
      await page.waitForLoadState('load', { timeout: Math.max(500, until - Date.now()) }).catch(() => {});
      if (mark && !mark.nav) { mark.nav = true; mark.last = Date.now(); }
    }
    if (n !== last) { if (mark && last !== undefined) mark.last = Date.now(); last = n; since = Date.now(); }
    if ((Date.now() - since >= 300 && live.size === 0) || Date.now() >= until) return n;
    await sleep(75);
  }
}

export async function visibleOnes(loc: PwLocator, ms: number): Promise<PwHandle[]> {
  const until = Date.now() + ms;
  for (;;) {
    const seen: PwHandle[] = [];
    for (const h of await loc.all().catch(() => [] as PwHandle[])) if (await h.isVisible().catch(() => false)) seen.push(h);
    if (seen.length || Date.now() >= until) return seen;
    await sleep(100);
  }
}

const CLICK_ROLES = ['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio', 'switch', 'option'];
export function clickTarget(page: PwPage, name: string): PwLocator {
  if (name.startsWith('css=')) return page.locator(name.slice(4));
  let loc = page.getByRole(CLICK_ROLES[0] as string, { name, exact: true });
  for (const r of CLICK_ROLES.slice(1)) loc = loc.or(page.getByRole(r, { name, exact: true }));
  return loc;
}
export function fieldTarget(page: PwPage, name: string): PwLocator {
  if (name.startsWith('css=')) return page.locator(name.slice(4));
  return page.getByLabel(name, { exact: true }).or(page.getByPlaceholder(name, { exact: true }))
    .or(page.getByRole('textbox', { name, exact: true })).or(page.getByRole('combobox', { name, exact: true }));
}

/** do one step; throws StepFail with the reason in the user's words. Returns notes for the look, and whether "nothing changed" may be asked. */
async function doStep(page: PwPage, step: Step, secrets: Array<[string, string]>, ms: number, probe = false): Promise<{ notes: string[]; plain: boolean }> {
  const notes: string[] = [];
  const one = async (loc: PwLocator, name: string, what: string): Promise<PwHandle> => {
    const seen = await visibleOnes(loc, ms);
    if (!seen.length) stepFail(name.startsWith('css=') ? `nothing on the screen matches ${name}` : `nothing on the screen is ${what} "${name}"`);
    if (seen.length > 1) notes.push(`${seen.length} things on this screen are ${what} "${name}"; the first one was used`);
    return seen[0] as PwHandle;
  };
  const tried = async (act: Promise<unknown>, how: string, hint = ''): Promise<void> => {
    try { await act; } catch (e) { stepFail(`${how}: ${redact(firstLine(e), secrets)}${hint}`); }
  };
  switch (step.verb) {
    case 'click': {
      const name = unq(step.arg);
      const h = await one(clickTarget(page, name), name, 'called');
      if (probe) await h.evaluate(rememberAction).catch(() => {});
      const tag = String(await h.evaluate((n: any) => n.tagName).catch(() => ''));
      await tried(h.click({ timeout: ms }), 'it could not be clicked (covered, or disabled?)');
      // a native checkbox, radio or option changes no markup: never ask "nothing changed" for it
      return { notes, plain: !['INPUT', 'LABEL', 'SELECT', 'OPTION'].includes(tag) };
    }
    case 'fill': {
      const [field, value] = fieldValue(step.arg);
      const h = await one(fieldTarget(page, field), field, 'a field called');
      if (probe) await h.evaluate(rememberAction).catch(() => {});
      await tried(h.fill(withEnv(value, secrets), { timeout: ms }), 'it could not be typed into');
      return { notes, plain: false };
    }
    case 'select': {
      const [field, value] = fieldValue(step.arg);
      const h = await one(fieldTarget(page, field), field, 'a field called');
      if (probe) await h.evaluate(rememberAction).catch(() => {});
      await tried(h.selectOption({ label: withEnv(value, secrets) }, { timeout: ms }), `"${value}" could not be chosen`, ' (a drop-down that is not a <select>: use two click: steps)');
      return { notes, plain: false };
    }
    case 'press':
      await tried(page.keyboard.press(unq(step.arg)), 'the key could not be pressed');
      return { notes, plain: true };
    case 'see': {
      const text = unq(step.arg);
      if (!(await visibleOnes(page.getByText(text), ms)).length) stepFail(`the text "${text}" did not show`);
      return { notes, plain: false };
    }
    default:
      return stepFail(`"${step.verb}" is not a step`);
  }
}

/** open a task's start page in a new context; '' = loaded, else why not */
async function openStart(page: PwPage, job: Job, start: string): Promise<string> {
  try {
    const target = new URL(job.url.replace(/\/$/, '') + start);
    const res = await page.goto(target.href, { waitUntil: 'load', timeout: job.budget });
    const now = new URL(page.url());
    if (res && res.status() >= 400) return `HTTP ${res.status()}`;
    if (now.origin !== target.origin || now.pathname.replace(/\/+$/, '') !== target.pathname.replace(/\/+$/, '')) return `landed on ${now.pathname} (another page — a login or a redirect?)`;
  } catch (e) {
    return `could not open the page: ${firstLine(e)}`;
  }
  return '';
}

export function trackRequests(page: PwPage): Set<unknown> {
  const live = new Set<unknown>();
  page.on('request', (r: PwRequest) => { if (['xhr', 'fetch', 'document'].includes(r.resourceType())) live.add(r); });
  page.on('requestfinished', (r) => { live.delete(r); });
  page.on('requestfailed', (r) => { live.delete(r); });
  return live;
}

/** `## Sign in`: do the steps once and return the browser state every later context starts from */
async function signIn(browser: PwBrowser, job: Job, conf: Conf, t: Task): Promise<unknown> {
  const secrets = conf.secrets ?? [];
  const ms = Math.min(STEP_MS, job.budget);
  const context = await browser.newContext(contextOptions(conf, 1440, 900));
  try {
    const page = await context.newPage();
    const live = trackRequests(page);
    const bad = await openStart(page, job, t.start);
    if (bad) cannot(`Sign in: ${t.start} did not open: ${bad}`);
    for (const [i, s] of t.steps.entries()) {
      await page.evaluate(watch).catch(() => {});
      try { await doStep(page, s, secrets, ms); } catch (e) {
        if (e instanceof StepFail) cannot(`Sign in stopped at step ${i + 1} (${cell(stepLabel(s))}): ${e.message} — nothing was checked`);
        throw e;
      }
      if (s.verb !== 'see') await quiet(page, live, Math.min(QUIET_MS, job.budget));
    }
    return await context.storageState();
  } finally { await context.close(); }
}

async function walk(browser: PwBrowser, job: Job, conf: Conf, t: Task, [width, height]: readonly [number, number]): Promise<Walk> {
  const secrets = conf.secrets ?? [];
  const w: Walk = { id: t.id, name: t.name, width, start: t.start, actions: t.steps.filter((s) => s.verb !== 'see').length, budget: t.budget, done: false, steps: [], found: [], asked: [], listed: [] };
  const add = (check: string, target: string, msg: string) => {
    if (w.found.filter((f) => f.check === check).length < MAX_PER_CHECK) w.found.push({ check, target: cell(target), msg: cell(redact(msg, secrets)) });
  };
  const ms = Math.min(STEP_MS, job.budget);
  const rest = Math.min(QUIET_MS, job.budget);
  const context = await browser.newContext(contextOptions(conf, width, height));
  const page = await context.newPage();
  const live = trackRequests(page);
  let at = 'start';
  page.on('pageerror', (e) => add('C6', at, e && e.message ? e.message : String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && w.listed.length < 20) w.listed.push({ check: 'C6', msg: cell(redact(`console error at ${at}: ${m.text()}`, secrets)) }); });
  let last: Buffer | null = null;
  const drifted = new Set<string>();
  const observeState = createStateObserver();
  const diagnose = async (n: number, action = 'start'): Promise<void> => {
    if (job.mode === 'accept') return;
    const [layout, state] = await Promise.all([
      page.evaluate(inspectLayout, action).catch(() => []),
      observeState(page, action).catch(() => []),
    ]);
    for (const q of [...layout, ...state]) {
      w.asked.push({ check: q.check, msg: cell(`step ${n}: ${q.msg}`) });
    }
  };
  const picture = async (n: number, label: string, dropSame: boolean): Promise<void> => {
    const file = job.mode === 'accept' ? `${t.id.toLowerCase()}-${n}.png` : `task-${t.id.toLowerCase()}-${width}-${n}.png`;
    try {
      await page.addStyleTag({ content: NO_MOTION }).catch(() => {});
      await snap(page, job, conf, file, false);
      // a step that changed only drawing noise changed nothing: its picture may not come and go from check to check
      const now = fs.readFileSync(comparedFile(job.out, file));
      if (dropSame && last !== null && onlyNoise(last, now)) { for (const x of [file, `${COMPARE}/${file}`]) fs.rmSync(path.join(job.out, x), { force: true }); return; }
      last = now;
      w.steps.push({ n, label: cell(label), file });
      // C11 at every step: a popup, an error or a result shows colors the page did not have when it opened
      if (conf.style) {
        try { for (const f of drift(await page.evaluate(palette), conf.style, job.stylepage ?? '', drifted)) add(f.check, `${f.target} (step ${n})`, f.msg); } catch { /* the page is navigating: the next step reads it */ }
      }
    } catch (e) {
      w.listed.push({ check: 'C9', msg: cell(`no picture of step ${n}: ${firstLine(e)}`) });
    }
  };
  try {
    const bad = await openStart(page, job, t.start);
    if (bad) {
      add('C9', 'start', `${t.start} did not open: ${bad}`);
      await picture(0, `stopped: start ${t.start}`, false);
      return w;
    }
    await page.addStyleTag({ content: NO_MOTION }).catch(() => {});
    await page.evaluate(watch).catch(() => {});
    await quiet(page, live, rest);
    await diagnose(0);
    await picture(0, `start ${t.start}${t.height ? ' (' + width + '×' + height + ')' : ''}`, false);
    for (const [i, s] of t.steps.entries()) {
      const n = i + 1;
      at = `step ${n} ${stepLabel(s)}`;
      const urlBefore = page.url();
      await page.evaluate(watch).catch(() => {});
      let r: { notes: string[]; plain: boolean };
      try { r = await doStep(page, s, secrets, ms, job.mode !== 'accept'); } catch (e) {
        if (!(e instanceof StepFail)) throw e;
        add('C9', at, e.message);
        await picture(n, `stopped: ${stepLabel(s)}`, false);
        return w;
      }
      for (const note of r.notes) w.asked.push({ check: 'C9', msg: cell(`step ${n} (${stepLabel(s)}): ${note}`) });
      if (s.verb !== 'see') {
        const acted = Date.now(), mark = { last: acted };
        const changes = await quiet(page, live, rest, mark);
        if (changes === null) await page.evaluate(watch).catch(() => {}); // another document: let it come to rest too
        if (changes === null) await quiet(page, live, rest, mark);
        const took = mark.last - acted;
        if (took >= SLOW_MS) w.asked.push({ check: 'C9', msg: cell(`step ${n} (${stepLabel(s)}): the page took ${(took / 1000).toFixed(1)} s to answer — does the user see that it is working?`) });
        if (r.plain && changes === 0 && page.url() === urlBefore) w.asked.push({ check: 'C9', msg: cell(`step ${n} (${stepLabel(s)}): nothing changed on the page after it — does the user see a result?`) });
      }
      await diagnose(n, s.verb);
      // a see: that changed nothing adds no picture to a check; the owner test keeps one per step, so the
      // judge sees each see: that was found (its brief promises a picture after each step)
      await picture(n, stepLabel(s), s.verb === 'see' && job.mode !== 'accept');
    }
    w.done = true;
    if (w.budget !== null && w.actions > w.budget) add('C10', 'budget', `the job takes ${w.actions} actions; the agreed budget is ${w.budget} — fewer steps, or a new budget: with the user's yes`);
    return w;
  } finally { await context.close(); }
}

// ── the report ──────────────────────────────────────────────────────────────
export interface Report { status: string; capture: string; failures: string[]; waived: string[]; questions: string[]; unchecked: string[] }

export function report(job: Job, conf: Conf, pw: Playwright, shots: Shot[], walks: Walk[] = []): Report {
  const failures: string[] = [], waived: string[] = [], questions: string[] = [], unchecked: string[] = [], listed: string[] = [], lines: string[] = [];
  const walkLines: string[] = [], walkShots: string[] = [];
  for (const s of shots) {
    for (const f of s.found) {
      const w = conf.waivers.find((x) => x.check === f.check && (x.page === '*' || x.page === s.page)
        && (x.size === '*' || x.size === String(s.width)) && (x.target === '*' || f.target.includes(x.target)));
      const line = `${f.check} | ${s.page} | ${s.width} | ${f.target} | ${f.msg}`;
      if (w) { w.used = true; waived.push(`${line} — waived: ${cell(w.reason)}`); } else failures.push(line);
    }
    for (const q of s.asked) questions.push(`Q${questions.length + 1} | ${s.page} | ${s.width} | ${q.check} | ${q.msg}`);
    for (const u of s.unchecked) unchecked.push(`${u.check} | ${s.page} | ${s.width} | ${u.msg}`);
    for (const l of s.listed) listed.push(`${l.check} | ${s.page} | ${s.width} | ${l.msg}`);
    if (s.file) lines.push(`${s.page} | ${s.width} | ${s.file}`);
  }
  // the walked jobs: a broken step (C9) or a job over its budget (C10) is never waived
  for (const w of walks) {
    for (const f of w.found) {
      const wv = f.check === 'C9' || f.check === 'C10' ? undefined : conf.waivers.find((x) => x.check === f.check && x.page === '*'
        && (x.size === '*' || x.size === String(w.width)) && (x.target === '*' || f.target.includes(x.target)));
      const line = `${f.check} | ${w.id} | ${w.width} | ${f.target} | ${f.msg}`;
      if (wv) { wv.used = true; waived.push(`${line} — waived: ${cell(wv.reason)}`); } else failures.push(line);
    }
    for (const q of w.asked) questions.push(`Q${questions.length + 1} | ${w.id} | ${w.width} | ${q.check} | ${q.msg}`);
    for (const l of w.listed) listed.push(`${l.check} | ${w.id} | ${w.width} | ${l.msg}`);
    const last = w.steps[w.steps.length - 1];
    walkLines.push(`${w.id} | ${w.width} | ${cell(w.name)} | ${w.actions} | ${w.budget ?? '-'} | ${w.done ? 'done' : `stopped at step ${last ? last.n : 0}`}`);
    for (const st of w.steps) walkShots.push(`${w.id} | ${w.width} | ${st.n} | ${st.label} | ${st.file}`);
  }
  const tasks = job.tasks ?? [];
  const accept = job.mode === 'accept';
  for (const t of tasks) if (t.budget === null && !accept) unchecked.push(`C10 | ${t.id} | * | budget: is not set for this job in ${job.layout || 'LAYOUT.md'} (the number of actions the user agreed to)`);
  if (!tasks.length && !job.tasksnone && !accept) unchecked.push(`C9 | * | * | no job was walked: ${job.layout || 'LAYOUT.md'} has no ## Tasks (the jobs the user comes to do, or tasks: none <reason>)`);
  for (const p of job.pages) if (!conf.button[p]) unchecked.push(`C7 | ${p} | * | main_button: is not set for this page in ${job.layout || 'LAYOUT.md'} (a text, css=<selector>, or none)`);
  if (job.c11?.unchecked) unchecked.push(`C11 | * | * | ${cell(job.c11.unchecked, 400)}`);
  if (job.c11?.listed) listed.push(`C11 | * | * | ${cell(job.c11.listed, 400)}`);
  for (const w of conf.waivers) if (!w.used) listed.push(`waive | ${w.page} | ${w.size} | matched nothing: ${w.check} ${cell(w.target)}`);

  const pictured = [...shots.filter((x) => x.file).map((x) => x.file), ...walks.flatMap((w) => w.steps.map((st) => st.file))];
  const capture = captureDigest(job.out, pictured, undefined, true).slice(0, 12);
  // what each mark did, with the real values: the owner sees what is not compared
  const moves = (conf.spots ?? []).filter((s) => s.did || !s.seen).map((s) => { if (!s.did) return `${s.text} — its page was not opened in this check`; const v = [...new Set([...s.did.values()].flat())]; return `${s.text} — ${s.did.size} place${s.did.size === 1 ? '' : 's'}: ${v.slice(0, 5).map((x) => cell(x, 40)).join(', ')}${v.length > 5 ? ` and ${v.length - 5} more` : ''}`; });
  const nowhere = (conf.spots ?? []).filter((s) => s.seen && !s.did).map((s) => s.text);
  const failed = failures.length > 0 || (job.strict && unchecked.length > 0);
  const status = failed ? 'failed' : 'passed';
  const taken = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const runner = `${pw.name} ${pw.version} (${pw.global ? 'global' : (path.relative(job.repo, pw.root) || '.').replace(/\\/g, '/')})`;
  const section = (title: string, list: string[], empty: string) => `## ${title}\n\n${list.length ? list.map((l) => '- ' + l).join('\n') : empty}\n`;

  const md = [
    '---',
    `status: ${status}`, `capture: ${capture}`, `taken: ${taken}`, `code: ${job.code || ''}`,
    `url: ${job.url}`, `runner: ${runner}`, `axe: ${job.axever || 'none'}`,
    `page_checks_executed: ${shots.reduce((total, s) => total + s.checks.length, 0)}`,
    `failures: ${failures.length}`, `waived: ${waived.length}`, `questions: ${questions.length}`, `unchecked: ${unchecked.length}`, `walks: ${walks.length}`,
    '---', '',
    job.mode === 'walk' ? `# UX walk: ${job.phase}` : accept ? `# Phase ${job.phase} owner test walk` : `# Phase ${job.phase} UI check`, '',
    job.mode === 'walk' || accept ? `Written by \`${accept ? `gsdt-accept run ${job.phase}` : 'gsdt-ui walk'}\`. The pictures and the sheet (index.html) are beside this file.`
      : `Written by \`gsdt-ui check ${job.phase}\` — do not edit. The pictures and the sheet are in`,
    job.mode === 'walk' || accept ? 'Fields: check | page or job | width | target | what.'
      : `\`${job.shots || 'SHOTS'}/\` (local, not committed). Fields: check | page or job | width | target | what.`, '',
    ...(job.user ? [`For: ${cut(job.user)}`, ''] : []),
    section('Page checks executed', shots.map(s => `${s.page} | ${s.width} | ${s.checks.join(', ')}`), 'No page checks ran.'),
    section('Failures', failures, 'None.'),
    section('Waived', waived, 'None.'),
    section('Questions', questions, 'None.'),
    section('Not checked', unchecked, 'None.'),
    section('Listed', listed, 'None.'),
    section('Shots', lines, 'None.'),
    section('Walks', walkLines, job.tasksnone ? `None: ${cut(job.tasksnone)}` : 'None.'),
    section('Walk shots', walkShots, 'None.'),
    // one for each picture: gsdt-ui look judges again only those that changed
    section('Picture hashes', pictured.map((f) => `${f} | ${createHash('sha256').update(fs.readFileSync(comparedFile(job.out, f))).digest('hex').slice(0, 16)}`), 'None.'),
    // no section without a mark: the report of a phase that has none is as it always was
    ...(moves.length > 0 ? [section('Not compared', moves, 'None.')] : []),
    ...(nowhere.length > 0 ? [section(FITTED_NOWHERE, nowhere, 'None.')] : []),
  ].join('\n');
  fs.writeFileSync(path.join(job.out, 'UI-CHECK.md'), md);

  const group = (p: string) => shots.filter((s) => s.page === p);
  const sketch = job.sketch && !/^skip/.test(job.sketch)
    ? `<p>Chosen sketch: <a href="${esc(path.relative(job.publish || job.out, path.resolve(job.repo, job.sketch)))}/">${esc(job.sketch)}</a></p>` : '';
  const pic = (file: string, alt: string) => `<a href="${encodeURIComponent(file)}"><img loading="lazy" src="${encodeURIComponent(file)}" alt="${esc(alt)}"></a>`;
  const jobs = tasks.map((t) => {
    const mine = walks.filter((w) => w.id === t.id);
    return `<h2>${esc(t.id)} — ${esc(t.name)}</h2>` + mine.map((w) => `<h3>${w.width}px · ${w.actions} action${w.actions === 1 ? '' : 's'}${w.budget !== null ? ` (agreed ${w.budget})` : ''}${w.done ? '' : ' · <span class="stop">stopped</span>'}`
      + ` · <a href="${esc(job.url.replace(/\/$/, '') + t.start)}">try it yourself</a></h3>`
      + `<div class="row">${w.steps.map((st) => `<figure class="s${w.width}"><figcaption>${st.n} · ${esc(st.label)}</figcaption>${pic(st.file, `${t.id} step ${st.n} at ${w.width}px`)}</figure>`).join('')}</div>`).join('');
  }).join('\n');
  const ul = (title: string, list: string[]) => (list.length ? `<h3>${esc(title)} (${list.length})</h3><ul>${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${job.mode === 'walk' ? esc(job.phase) : `Phase ${esc(job.phase)}`} — pictures</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:0;padding:24px;background:#f4f4f5;color:#18181b}
h1{margin:0 0 4px}h2{margin:40px 0 12px;padding-top:16px;border-top:1px solid #d4d4d8}h3{margin:16px 0 4px;font-size:15px}
.status{display:inline-block;padding:2px 10px;border-radius:999px;color:#fff;background:${failed ? '#b91c1c' : '#15803d'}}
.meta{color:#52525b}.row{display:flex;gap:16px;align-items:flex-start;overflow-x:auto;padding-bottom:12px}
figure{margin:0;flex:none}figcaption{font-weight:600;margin-bottom:4px}
img{display:block;border:1px solid #d4d4d8;background:#fff;max-height:1400px;width:auto}
.w375 img{max-width:280px}.w768 img{max-width:420px}.w1440 img{max-width:760px}
.s375 img{max-width:220px}.s768 img{max-width:320px}.s1440 img{max-width:560px}
.s375 figcaption,.s768 figcaption,.s1440 figcaption{font-weight:500;max-width:560px}.s375 figcaption{max-width:220px}.s768 figcaption{max-width:320px}
.stop{color:#b91c1c;font-weight:600}.part{margin:48px 0 0;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#52525b}
ul{margin:0;padding-left:20px}li{word-break:break-word}
</style></head><body>
<h1>${job.mode === 'walk' ? esc(job.phase) : `Phase ${esc(job.phase)}`} — pictures</h1>
<p><span class="status">${esc(status)}</span> <span class="meta">capture ${esc(capture)} · ${esc(taken)} · ${esc(job.url)}</span></p>
${job.user ? `<p>For: ${esc(job.user)}</p>` : ''}
${sketch}
${ul('Failures', failures)}${ul('Questions for the look', questions)}${ul('Not checked', unchecked)}${ul('Waived', waived)}${ul('Not compared, because it changes by itself', moves)}${ul('Marked as changing by itself, but it fitted nowhere, so it is compared', nowhere)}
${jobs ? `<p class="part">The jobs, step by step</p>\n${jobs}` : ''}
${jobs && job.pages.length ? '<p class="part">The pages, as they open</p>' : ''}
${job.pages.map((p) => `<h2>${esc(p)}</h2><div class="row">${group(p).map((s) => (s.file
    ? `<figure class="w${s.width}"><figcaption>${s.width}px</figcaption>${pic(s.file, `${p} at ${s.width}px`)}</figure>`
    : `<figure><figcaption>${s.width}px</figcaption><p>no picture</p></figure>`)).join('')}</div>`).join('\n')}
</body></html>
`;
  fs.writeFileSync(path.join(job.out, 'index.html'), html);
  return { status, capture, failures, waived, questions, unchecked };
}

// ── run ─────────────────────────────────────────────────────────────────────
// Exit code: 0 passed, 1 failed checks, 2 could not run.
export async function runJob(jobFile: string): Promise<number> {
  let job: Partial<Job> & { out: string } = { out: path.dirname(jobFile) };
  try {
    const j = readJob(jobFile);
    job = j;
    const conf: Conf = {
      button: perPage(j.main_button, j.pages, 'main_button'),
      expect: perPage(j.expect, j.pages, 'expect'),
      waivers: readWaivers(j.waive, j.pages),
      spots: j.moves.map((l) => { const s = readSpot(l); return typeof s === 'string' ? cannot(s) : s; }),
    };
    if (j.axe && fs.existsSync(j.axe)) j.axeSource = fs.readFileSync(j.axe, 'utf8');
    // every {env:NAME} must be set before a browser starts
    conf.secrets = envSecrets([...(j.signIn ? [j.signIn] : []), ...j.tasks]);
    const pw = findPlaywright(j);
    const { chromium } = pw.load();
    if (!chromium) return cannot(`${pw.name} in ${pw.root} has no chromium export`);
    let browser: PwBrowser;
    try { browser = await chromium.launch(); } catch (e) {
      cannot(/Executable doesn't exist|playwright install/i.test(errMsg(e))
        ? `Playwright ${pw.version} has no browser yet. Run in ${pw.root}:  npx playwright install chromium`
        : `the browser did not start: ${firstLine(e)}`);
      return 2;
    }
    const shots: Shot[] = [];
    const walks: Walk[] = [];
    try {
      if (j.signIn) conf.state = await signIn(browser, j, conf, j.signIn);
      // C11: the style page is the measure. Not read is said in the report, never passed over.
      if (j.mode === 'accept') { /* the owner test judges what was agreed, not the colors: no C11 */ }
      else if (j.stylepage === undefined) j.c11 = { listed: 'not run: .planning/design/DESIGN.md has no style_page: line (the page that shows the design system)' };
      else if (j.stylepage === '') j.c11 = { unchecked: 'style_page: in .planning/design/DESIGN.md is empty — name the page that shows the design system (every color, the fonts, each base component); the colors and fonts of these pages were held against nothing' };
      else {
        try { conf.style = await stylePalette(browser, j, conf); } catch (e) {
          j.c11 = { unchecked: `the style page ${j.stylepage} could not be read: ${firstLine(e)} — the colors and fonts of these pages were held against nothing` };
        }
      }
      for (const p of j.pages) {
        const slug = p.replace(/^\//, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/-$/, '') || 'home';
        for (const size of SIZES) shots.push(await shoot(browser, j, conf, p, size, `${slug}-${size[0]}-${gitHash(p).slice(0, 6)}.png`));
      }
      // the jobs come after the pages: a walk changes the app's data
      for (const t of j.tasks) {
        for (const size of SIZES) {
          if (!(t.at.length ? t.at : [375, 1440]).includes(size[0])) continue;
          const height = j.mode === 'accept' ? size[1] : t.height ?? size[1];
          walks.push(await walk(browser, j, conf, t, [size[0], height]));
        }
      }
    } finally { await browser.close(); }
    if (!shots.some((s) => s.file) && !walks.some((w) => w.steps.length)) cannot('no picture could be taken');
    const r = report(j, conf, pw, shots, walks);
    process.stdout.write(`status=${r.status}\ncapture=${r.capture}\nfailures=${r.failures.length}\nwaived=${r.waived.length}\nquestions=${r.questions.length}\nunchecked=${r.unchecked.length}\nwalks=${walks.length}\n`);
    return r.status === 'passed' ? 0 : 1;
  } catch (e) {
    const msg = e instanceof CannotRun ? e.message : `the runner crashed: ${String((e instanceof Error && e.stack) || e).split('\n').slice(0, 3).join(' ')}`;
    try { fs.writeFileSync(path.join(job.out, 'error.txt'), cut(msg, 400) + '\n'); } catch { /* the folder is gone */ }
    process.stderr.write(msg + '\n');
    return 2;
  }
}
