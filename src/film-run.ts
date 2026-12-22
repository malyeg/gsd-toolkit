// src/film-run.ts — the runner of `gsdt-film run` (docs/plan-film.md §3), a sibling of
// src/ui-check.ts: it plays the film file in the PROJECT's Playwright (found as the UI check finds
// it; library API only, headless Chromium only — never the user's own browser, never a window),
// records each scene, refuses a bad take by reading the page's text and events after every step
// (F1–F7, src/film-checks.ts), and puts the videos together with ffmpeg (src/film-compose.ts).
// gsdt-film run (src/commands/film.ts) has checked everything before it calls this: the lint
// passed, the app is on this machine, ffmpeg and ffprobe are on PATH.
//
// The one seam: `runFilm(job)` gets a `FilmJob` (src/film.ts) and returns the exit code — 0 every
// scene of the run filmed, 1 a scene was left out, 3 could not run (it prints `reason=<word>` on
// stderr as gsdt-film does: env, no-playwright, seed, ffmpeg, crash — and writes status: error with
// the reason). It writes `job.resultFile` with `filmResultWrite` or `filmResultError` only (every
// line redacted with the film's `{env:…}` secrets), the videos
// to `job.videos`, the raw takes and the sheets to `<film dir>/.raw/<P>/` (`<P>.<version>/` for a
// version: its locale, color scheme and off-camera `do:` steps are `job.look`), and nothing else
// outside its own temp folder (removed at the end, also on SIGINT/SIGTERM). `runJourneys(job)` joins
// filmed takes into a journey (docs/plan-film.md §6). Tests swap both with GSD_FILM_RUNNER.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FILM_BLANK_MAX, FILM_NAMES_N, FILM_SPINNER_MS, FILM_WHY_F1_MAX, blankRuns, captionHoldMs, captionQuotes, errorHit, filmPace, filmDoStepWhy, filmStepMs, filmWhy, nearestNames, parseFrameStats, quotesUnseen, textCheck } from './film-checks.ts';
import type { FilmPace } from './film-checks.ts';
import {
  FILM_CAP_H, FILM_CARD_S, FILM_H, FILM_W, bgHtml, captionHtml, cardArgs, cardHtml, concatArgs, concatList, ffmpegMajor, filmRawDir, filmRawKey, filmRawScene,
  filmResultMerge, filmSheet, journeyArgs, outlineHtml, paneLayout, sceneArgs, sheetArgs, statsArgs,
} from './film-compose.ts';
import type { ComposeCaption, ComposePane, Layout } from './film-compose.ts';
import { filmDirClaim, filmOtherLabel, filmResultError, filmResultParse, filmResultSummary, filmResultWrite, filmSceneStart, filmScenes, filmSecrets, filmTaken } from './film.ts';
import type { FilmJob, FilmPart, FilmPartKey, FilmResult, FilmScene, FilmSceneResult, FilmStep, FilmVideoResult, JourneyJob } from './film.ts';
import { personaFind, personaName } from './personas.ts';
import { SH, spawnSyncX, spawnX } from './spawn.ts';
import { err, out } from './stdio.ts';
import { uiGlobalRoot } from './ui.ts';
import { CannotRun, clickTarget, errMsg, fieldTarget, fieldValue, findPlaywright, firstLine, quiet, redact, sleep, trackRequests, unq, visibleOnes, watch, withEnv } from './ui-check.ts';
import type { PwBrowser, PwContext, PwHandle, PwPage } from './ui-check.ts';

// The browser-side functions below run in the page, not in Node.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;
declare const getComputedStyle: any;

// The few Playwright members the film uses beyond the UI check's.
interface FHandle extends PwHandle { scrollIntoViewIfNeeded(o?: { timeout?: number }): Promise<void> }
interface FPage extends PwPage {
  mouse: { move(x: number, y: number, o?: { steps?: number }): Promise<void> };
  keyboard: { press(key: string): Promise<void>; type(text: string, o?: { delay?: number }): Promise<void> };
  video(): { path(): Promise<string> } | null;
  setContent(html: string, o?: { waitUntil?: string }): Promise<void>;
  setDefaultTimeout(ms: number): void;
}
interface FContext extends PwContext { addInitScript(script: string): Promise<void>; newPage(): Promise<FPage> }
interface FBrowser extends PwBrowser { newContext(o: Record<string, unknown>): Promise<FContext> }

/** the run stops: exit 3, reason=<word> */
class FilmStop extends Error {
  reason: string;
  constructor(reason: string, detail: string) {
    super(detail);
    this.reason = reason;
  }
}
/** a scene is refused: its code and why */
class Refused extends Error {
  code: string;
  constructor(code: string, why: string) {
    super(why);
    this.code = code;
  }
}

/** the pointer and the click ring: a real pointer is not in a recording. The position survives a page change. */
const CURSOR = `(() => {
  const KEY = '__gsdtFilmCursor';
  const boot = () => {
    if (document.getElementById('gsdt-film-cursor')) return;
    const c = document.createElement('div');
    c.id = 'gsdt-film-cursor';
    c.style.cssText = 'position:fixed;left:0;top:0;width:18px;height:18px;border-radius:50%;background:rgba(17,24,39,.75);border:2px solid #fff;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px)';
    const put = (x, y) => { c.style.transform = 'translate(' + (x - 9) + 'px,' + (y - 9) + 'px)'; };
    try { const p = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (p) put(p.x, p.y); } catch (e) { /* no storage */ }
    document.documentElement.appendChild(c);
    window.addEventListener('mousemove', (e) => {
      put(e.clientX, e.clientY);
      try { sessionStorage.setItem(KEY, JSON.stringify({ x: e.clientX, y: e.clientY })); } catch (e2) { /* no storage */ }
    }, true);
    window.addEventListener('pointerdown', (e) => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:' + (e.clientX - 22) + 'px;top:' + (e.clientY - 22) + 'px;width:44px;height:44px;border-radius:50%;background:rgba(250,204,21,.55);border:3px solid rgba(17,24,39,.75);z-index:2147483646;pointer-events:none;transition:transform .5s ease-out,opacity .5s ease-out;transform:scale(.6);opacity:1';
      document.documentElement.appendChild(d);
      requestAnimationFrame(() => { d.style.transform = 'scale(1.3)'; d.style.opacity = '0'; });
      setTimeout(() => d.remove(), 700);
    }, true);
  };
  if (document.documentElement) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();`;

/** Runs in the page: what a viewer can read — the body's text, the alerts and toasts, and whether a spinner shows. */
function collect(): { text: string; alerts: string[]; spin: boolean } {
  const vis = (el: any): boolean => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0;
  };
  const text = document.body ? String(document.body.innerText || '') : '';
  const alertSel = '[role="alert"],[role="alertdialog"],[aria-live="assertive"],[class*="toast" i],[class*="snackbar" i],[class*="alert" i]';
  const alerts = [...document.querySelectorAll(alertSel)].filter(vis).map((e: any) => String(e.innerText || '').trim()).filter((t: string) => t !== '');
  // a progress bar that says how far it is (aria-valuenow) is not a spinner
  const spinSel = '[aria-busy="true"],[role="progressbar"]:not([aria-valuenow]),[class*="spinner" i],[class*="loading" i]';
  const spin = [...document.querySelectorAll(spinSel)].some(vis);
  return { text, alerts: [...new Set(alerts)] as string[], spin };
}

/** Runs in the page: the names a viewer sees for one kind of step — the buttons and links (`click`), or the fields' labels (`field`). */
function screenNames(kind: string): string[] {
  const vis = (el: any): boolean => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0;
  };
  const clean = (t: unknown): string => String(t ?? '').replace(/\s+/g, ' ').trim();
  const out: string[] = [];
  if (kind === 'click') {
    const sel = 'button,a[href],[role="button"],[role="link"],[role="tab"],[role="menuitem"],input[type="submit"],input[type="button"]';
    for (const el of [...document.querySelectorAll(sel)].filter(vis)) out.push(clean(el.getAttribute('aria-label') || el.innerText || el.value || el.title));
  } else {
    for (const el of [...document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]),select,textarea,[role="textbox"],[role="combobox"]')].filter(vis)) {
      const byFor = el.id ? document.querySelector(`label[for="${el.id.replace(/"/g, '\\"')}"]`) : null;
      const lab = el.getAttribute('aria-label') || (byFor ? byFor.innerText : '') || (el.closest('label') ? el.closest('label').innerText : '') || el.getAttribute('placeholder') || '';
      out.push(clean(lab));
    }
  }
  return out.filter((t: string) => t !== '');
}

/** Runs in the page, on one element: the place of the open dialog it is in, among the open dialogs (-1 = in none; the last one is on top). */
function dialogRank(el: any): number {
  const sel = 'dialog[open],[role="dialog"],[aria-modal="true"]';
  const d = el.closest(sel);
  if (!d) return -1;
  return [...document.querySelectorAll(sel)].indexOf(d);
}

type View = { text: string; alerts: string[]; spin: boolean };
type Pane = { name: string; ctx: FContext; page: FPage; created: number; live: Set<unknown>; pageErrors: string[]; bad: string[]; rolling: boolean };
type Caption = { who: string; pane: number; text: string; start: number; end: number; quotes: string[]; line: number; label: string; seen: string[] };
type Take = { panes: Array<{ file: string; skip: number }>; captions: Caption[]; total: number; layout: Layout };

const run = (cmd: string, args: string[], cwd?: string): { status: number; stdout: string; stderr: string } => {
  const r = spawnSyncX(cmd, args, { encoding: 'utf8', maxBuffer: 256 << 20, ...(cwd !== undefined ? { cwd } : {}) });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: `${r.stderr ?? ''}${r.error ? r.error.message : ''}` };
};
const lastLine = (s: string): string => s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '').pop() ?? '';
const secs = (x: number): string => `${Math.round(x * 10) / 10}s`;
const PART_NAME: Record<FilmPartKey, string> = { main: 'Main', other: 'Other cases' };

export async function runFilm(job: FilmJob): Promise<number> {
  const { secrets, missing } = filmSecrets(job.film, job.env);
  const say = (s: string): void => out(`${redact(s, secrets)}\n`);
  // could not film: exit 3, and a result with status: error and the reason (filmResultError keeps
  // the scenes and videos of an earlier result), so the flow's film step closes instead of looping
  const cannot = (reason: string, detail: string): number => {
    filmResultError(job.resultFile, { code: job.code, filmHash: job.filmHash, reason: `${reason}: ${detail}`, secrets });
    err(`${redact(`✖ gsdt-film run: the film could not run — reason=${reason}: ${detail}`, secrets)}\n`);
    return 3;
  };
  // ── pre-flight ──
  if (missing.length > 0) {
    return cannot('env', `${missing.length === 1 ? 'the environment variable' : 'the environment variables'} ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set ({env:NAME} in a sign-in fill:) — set ${missing.length === 1 ? 'it' : 'them'}, then run again`);
  }
  const fromEnv = job.env.GSD_PLAYWRIGHT_ROOT ?? '';
  let pw;
  try {
    pw = findPlaywright({
      repo: job.checkout,
      approot: fromEnv !== '' ? fromEnv : job.film.app !== '' ? job.film.app : undefined,
      approot_from: fromEnv !== '' ? 'GSD_PLAYWRIGHT_ROOT' : 'app: in the film file',
      globalroot: uiGlobalRoot(),
      layout: path.basename(job.filmFile),
    });
  } catch (e) {
    if (e instanceof CannotRun) return cannot('no-playwright', e.message);
    throw e;
  }
  const { chromium } = pw.load();
  if (!chromium) return cannot('no-playwright', `${pw.name} in ${pw.root} has no chromium export`);
  const major = ffmpegMajor(run('ffmpeg', ['-version']).stdout);

  const pace = filmPace(job.env);
  const stepMs = filmStepMs(job.env);
  const old: FilmResult | null = existsSync(job.resultFile) ? filmResultParse(readFileSync(job.resultFile, 'utf8')) : null;
  const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-film-'));
  let browser: FBrowser | null = null;
  const contexts = new Set<FContext>();
  const shutdown = async (): Promise<void> => {
    for (const c of contexts) await c.close().catch(() => {});
    contexts.clear();
    if (browser !== null) await browser.close().catch(() => {});
    browser = null;
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  };
  const onSignal = (sig: NodeJS.Signals): void => {
    void shutdown().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  const outcome: { scenes: FilmSceneResult[]; videos: FilmVideoResult[]; parts: FilmPartKey[] } = { scenes: [], videos: [], parts: [] };
  try {
    try {
      browser = (await chromium.launch({ headless: true })) as unknown as FBrowser;
    } catch (e) {
      return cannot('no-playwright', /Executable doesn't exist|playwright install/i.test(errMsg(e))
        ? `Playwright ${pw.version} has no browser yet. Run in ${pw.root}:  npx playwright install chromium`
        : `the browser did not start: ${firstLine(e)}`);
    }
    const B = browser;
    const render = await B.newContext({ viewport: { width: FILM_W, height: FILM_H }, deviceScaleFactor: 1 });
    contexts.add(render);
    const rp = await render.newPage();
    const png = async (html: string, file: string, clip: { width: number; height: number }, transparent: boolean): Promise<string> => {
      await rp.setContent(html, { waitUntil: 'load' });
      await (rp as any).screenshot({ path: file, omitBackground: transparent, clip: { x: 0, y: 0, ...clip } });
      return file;
    };
    const ffmpeg = (args: string[], what: string): void => {
      const r = run('ffmpeg', args);
      if (r.status !== 0) throw new FilmStop('ffmpeg', `${what}: ${lastLine(r.stderr) || `ffmpeg exited ${r.status}`}`);
    };
    const probe = (f: string): number => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.trim()) || 0;

    const seed = async (part: FilmPartKey, scene: string): Promise<void> => {
      if (job.seed === '') return;
      const env = { ...job.env, GSDT_FILM_URL: job.url, GSDT_FILM_PART: part, GSDT_FILM_SCENE: scene, GSDT_FILM_VERSION: job.version };
      const r = await new Promise<{ code: number; text: string }>((resolve) => {
        let text = '';
        const kid = spawnX(SH, ['-c', job.seed], { cwd: job.checkout, env, stdio: ['ignore', 'pipe', 'pipe'] });
        kid.stdout?.on('data', (d: Buffer) => { text += d.toString(); });
        kid.stderr?.on('data', (d: Buffer) => { text += d.toString(); });
        kid.on('error', (e) => resolve({ code: 127, text: `${text}\n${e.message}` }));
        kid.on('close', (code) => resolve({ code: code ?? 1, text }));
      });
      if (r.code !== 0) throw new FilmStop('seed', `the seed (${job.seed}) exited ${r.code} before ${scene !== '' ? `the scene ${scene}` : `the ${PART_NAME[part]} video`}: ${lastLine(r.text) || 'no output'}`);
    };

    // ── one scene ──
    const filmScene = async (scene: FilmScene): Promise<Take> => {
      const lay = paneLayout(scene.as.length, scene.at);
      const panes: Pane[] = [];
      let t0 = 0;
      const now = (): number => (Date.now() - t0) / 1000;
      const captions: Caption[] = [];
      const allow = job.film.allow;
      const named = scene.steps.filter((s) => s.verb === 'see').map((s) => unq(s.arg));
      const paneOf = (who: string): number => (who === '' ? 0 : Math.max(0, scene.as.findIndex((a) => a.toLowerCase() === who.toLowerCase())));
      const label = (s: FilmStep): string => `${s.who !== '' ? `[${s.who}] ` : ''}${s.verb}: ${s.arg}`;
      try {
        for (const [i, name] of scene.as.entries()) {
          const person = personaFind(job.personas, name);
          const lang = person?.language ?? '';
          const dir = path.join(tmp, scene.id, String(i));
          // a version's locale over the persona's language; its color scheme
          const locale = job.look.locale !== '' ? job.look.locale : /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(lang) ? lang : '';
          const ctx = await B.newContext({
            viewport: lay.view, deviceScaleFactor: 1, recordVideo: { dir, size: lay.view },
            ...(locale !== '' ? { locale } : {}),
            ...(job.look.scheme !== '' ? { colorScheme: job.look.scheme } : {}),
          });
          contexts.add(ctx);
          await ctx.addInitScript(CURSOR);
          const created = Date.now();
          const page = await ctx.newPage();
          page.setDefaultTimeout(stepMs);
          const pane: Pane = { name: person?.name ?? name, ctx, page, created, live: trackRequests(page), pageErrors: [], bad: [], rolling: false };
          page.on('pageerror', (e: any) => { if (pane.rolling) pane.pageErrors.push(String(e?.message ?? e)); });
          page.on('response', (r: any) => { if (pane.rolling && r.status() >= 500) pane.bad.push(`${r.status()} ${r.request().method?.() ?? ''} ${r.url()}`.replace(/\s+/g, ' ')); });
          panes.push(pane);
        }
        const open = async (p: Pane, where: string, line: number, what: string): Promise<void> => {
          try {
            await p.page.evaluate(watch).catch(() => {});
            const res = await p.page.goto(`${job.url}${where}`, { waitUntil: 'load', timeout: stepMs });
            if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
          } catch (e) {
            throw new Refused('F1', filmWhy(line, what, `${where} did not open: ${firstLine(e)}`));
          }
          await settleAfter(p);
        };
        const settleAfter = async (p: Pane): Promise<void> => {
          const n = await quiet(p.page, p.live, 3000);
          if (n === null) {
            await p.page.evaluate(watch).catch(() => {});
            await quiet(p.page, p.live, 3000);
          }
        };
        // the sign-in, off camera
        for (const p of panes) {
          const si = job.film.signins.find((s) => s.name.toLowerCase() === p.name.toLowerCase());
          if (!si) continue;
          await open(p, si.start, si.line, `Sign in: ${si.name}`);
          for (const s of si.steps) {
            try {
              await p.page.evaluate(watch).catch(() => {});
              await act(p.page, s, false);
            } catch (e) {
              throw new Refused('F1', filmWhy(s.line, `Sign in: ${si.name}, ${s.verb}: ${s.arg}`, redact(errMsg(e), secrets), FILM_WHY_F1_MAX));
            }
            if (s.verb !== 'see') await settleAfter(p);
          }
        }
        // the version's do: steps, off camera too, right after the sign-in (no sign-in: on the start page)
        if (job.look.steps.length > 0) {
          for (const [i, p] of panes.entries()) {
            const signed = job.film.signins.some((s) => s.name.toLowerCase() === p.name.toLowerCase());
            if (!signed) await open(p, filmSceneStart(scene, scene.as[i] as string), scene.line, `start: ${filmSceneStart(scene, scene.as[i] as string)}`);
            for (const s of job.look.steps) {
              try {
                await p.page.evaluate(watch).catch(() => {});
                await act(p.page, s, false);
              } catch (e) {
                throw new Refused('F1', filmDoStepWhy({ line: s.line, version: job.version, verb: s.verb, arg: s.arg, err: redact(errMsg(e), secrets) }));
              }
              if (s.verb !== 'see') await settleAfter(p);
            }
          }
        }
        // the start page, then the camera rolls: everything before is cut
        for (const [i, p] of panes.entries()) await open(p, filmSceneStart(scene, scene.as[i] as string), scene.line, `start: ${filmSceneStart(scene, scene.as[i] as string)}`);
        t0 = Date.now();
        for (const p of panes) {
          p.rolling = true;
          p.pageErrors.length = 0;
          p.bad.length = 0;
        }
        const look = async (p: Pane): Promise<View> => {
          for (let i = 0; i < 3; i++) {
            try {
              return (await p.page.evaluate(collect)) as View;
            } catch {
              await p.page.waitForLoadState('load', { timeout: 2000 }).catch(() => {});
            }
          }
          return { text: '', alerts: [], spin: false };
        };
        /** the checks after a step: F6 (a spinner), then F4/F3/F2 on the text, then F5 */
        const check = async (line: number, what: string): Promise<void> => {
          let views = await Promise.all(panes.map(look));
          const until = Date.now() + FILM_SPINNER_MS;
          while (views.some((v) => v.spin) && Date.now() < until) {
            await sleep(200);
            views = await Promise.all(panes.map(look));
          }
          const cur = captions[captions.length - 1];
          for (const v of views) cur?.seen.push(`${v.text}\n${v.alerts.join('\n')}`);
          for (const [i, v] of views.entries()) {
            const who = panes.length > 1 ? ` (${(panes[i] as Pane).name}'s screen)` : '';
            if (v.spin) throw new Refused('F6', filmWhy(line, what, `a spinner is still on screen ${FILM_SPINNER_MS / 1000} s after it${who}`));
            const t = textCheck(`${v.text}\n${v.alerts.join('\n')}`, allow);
            if (t) throw new Refused(t.code, filmWhy(line, what, `${t.what}${who}`));
            const p = panes[i] as Pane;
            const e = errorHit(v.alerts, p.pageErrors, p.bad, named);
            if (e !== '') throw new Refused('F5', filmWhy(line, what, `${e}${who}`));
          }
        };
        const endCaption = (): void => {
          const c = captions[captions.length - 1];
          if (!c) return;
          c.end = now();
          const miss = quotesUnseen(c.quotes, c.seen);
          if (miss.length > 0) throw new Refused('F7', filmWhy(c.line, c.label, `the caption quotes "${miss[0]}", which was not on screen while it showed`));
        };
        await check(scene.line, `start: ${scene.start || filmSceneStart(scene, scene.as[0] as string)}`);
        for (const s of scene.steps) {
          const p = panes[paneOf(s.who)] as Pane;
          if (s.verb === 'say') {
            endCaption();
            captions.push({ who: p.name, pane: paneOf(s.who), text: s.arg, start: now(), end: 0, quotes: captionQuotes(s.arg), line: s.line, label: label(s), seen: [] });
            await check(s.line, label(s));
            await sleep(captionHoldMs(s.arg, pace.caption));
          } else if (s.verb === 'hold') {
            await sleep(Number(s.arg));
          } else {
            try {
              await p.page.evaluate(watch).catch(() => {});
              await act(p.page, s, true);
            } catch (e) {
              throw new Refused('F1', filmWhy(s.line, label(s), redact(errMsg(e), secrets), FILM_WHY_F1_MAX));
            }
            if (s.verb !== 'see') await settleAfter(p);
          }
          await check(s.line, label(s));
        }
        await sleep(pace.endMs);
        endCaption();
        const total = now();
        // the recordings are written when their context closes
        const files: Array<{ file: string; skip: number }> = [];
        for (const p of panes) {
          await p.ctx.close();
          contexts.delete(p.ctx);
          files.push({ file: (await p.page.video()?.path()) ?? '', skip: Math.max(0, (t0 - p.created) / 1000) });
        }
        return { panes: files, captions, total, layout: lay };
      } finally {
        for (const p of panes) {
          if (contexts.has(p.ctx)) {
            await p.ctx.close().catch(() => {});
            contexts.delete(p.ctx);
          }
        }
      }
    };

    /** one step, at a human pace on camera (the pointer glides, keys are typed one by one); off camera, at once */
    const act = async (page: FPage, s: FilmStep, onCamera: boolean): Promise<void> => {
      const one = async (loc: ReturnType<typeof clickTarget>, name: string, what: string, kind: 'click' | 'field'): Promise<FHandle> => {
        const seen = await visibleOnes(loc, stepMs);
        if (seen.length === 0) {
          if (name.startsWith('css=')) throw new Error(`nothing on the screen matches ${name}`);
          // the names that ARE there, nearest first: the right one is usually one of them
          const there = nearestNames(name, ((await page.evaluate(screenNames, kind).catch(() => [])) as string[]), FILM_NAMES_N);
          throw new Error(`nothing on the screen is ${what} "${name}"${there.length > 0 ? ` — on screen: ${there.map((t) => `"${t}"`).join(', ')}` : ''}`);
        }
        if (seen.length === 1) return seen[0] as FHandle;
        // several: the one in the open dialog on top (a dialog's Save over the page's Save)
        let best = seen[0] as FHandle;
        let rank = -1;
        for (const h of seen) {
          const r = Number(await h.evaluate(dialogRank).catch(() => -1));
          if (r > rank) {
            rank = r;
            best = h as FHandle;
          }
        }
        return best;
      };
      const glide = async (h: FHandle): Promise<void> => {
        if (!onCamera) return;
        await h.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
        const b = await h.boundingBox();
        if (b) {
          await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: pace.glideSteps });
          await sleep(pace.glideMs);
        }
      };
      const after = async (): Promise<void> => {
        if (onCamera) await sleep(pace.afterMs);
      };
      switch (s.verb) {
        case 'click': {
          const name = unq(s.arg);
          const h = await one(clickTarget(page, name), name, 'called', 'click');
          await glide(h);
          await h.click({ timeout: stepMs });
          return after();
        }
        case 'fill': {
          const [field, value] = fieldValue(s.arg);
          const h = await one(fieldTarget(page, field), field, 'a field called', 'field');
          const v = withEnv(value, secrets);
          await glide(h);
          if (onCamera) {
            await h.click({ timeout: stepMs });
            await h.fill('', { timeout: stepMs });
            await page.keyboard.type(v, { delay: pace.keyMs });
          } else await h.fill(v, { timeout: stepMs });
          return after();
        }
        case 'select': {
          const [field, value] = fieldValue(s.arg);
          const h = await one(fieldTarget(page, field), field, 'a field called', 'field');
          await glide(h);
          try {
            await h.selectOption({ label: value }, { timeout: stepMs });
          } catch (e) {
            throw new Error(`"${value}" could not be chosen: ${firstLine(e)} (a drop-down that is not a <select>: use two click: steps)`);
          }
          return after();
        }
        case 'press':
          await page.keyboard.press(unq(s.arg));
          return after();
        case 'see': {
          const text = unq(s.arg);
          const seen = await visibleOnes(page.getByText(text), stepMs);
          if (seen.length === 0) throw new Error(`the text "${text}" did not show`);
          if (onCamera) {
            await (seen[0] as FHandle).scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
            await sleep(pace.seeMs);
          }
          return;
        }
        case 'go':
          await page.goto(`${job.url}${s.arg}`, { waitUntil: 'load', timeout: stepMs });
          return after();
        default:
          throw new Error(`"${s.verb}" is not a step`);
      }
    };

    // ── composing ──
    const rawKey = filmRawKey(job.p, job.version);
    const rawDir = filmRawDir(job.filmDir, rawKey);
    const vflag = job.version === '' ? '' : ` --version ${job.version}`;
    const compose = async (scene: FilmScene, take: Take): Promise<string> => {
      const d = path.join(tmp, scene.id);
      mkdirSync(d, { recursive: true });
      // a version's own name of each person (name[<version>]:) on screen; the steps keep the base name
      const shown = (n: string): string => {
        const p = personaFind(job.personas, n);
        return p ? personaName(p, job.version) : n;
      };
      const labels = scene.as.map((n) => {
        const p = personaFind(job.personas, n);
        return p ? `${shown(n)}${p.role !== '' ? ` · ${p.role}` : ''}` : n;
      });
      const bg = await png(bgHtml(job.title, scene.title, labels, take.layout), path.join(d, 'bg.png'), { width: FILM_W, height: FILM_H }, false);
      const caps: ComposeCaption[] = [];
      for (const [i, c] of take.captions.entries()) {
        caps.push({ png: await png(captionHtml(c.who !== '' ? shown(c.who) : '', c.text), path.join(d, `cap-${i}.png`), { width: FILM_W, height: FILM_CAP_H }, true), start: c.start, end: c.end, pane: c.pane });
      }
      const first = take.layout.panes[0] as { w: number; h: number };
      const outline = take.layout.panes.length > 1 ? await png(outlineHtml(first.w, first.h), path.join(d, 'outline.png'), { width: first.w + 12, height: first.h + 12 }, true) : null;
      const panes: ComposePane[] = take.panes.map((p, i) => {
        const st = run('ffmpeg', statsArgs(p.file, p.skip));
        const drop = st.status === 0 ? blankRuns(parseFrameStats(st.stderr), FILM_BLANK_MAX) : [];
        return { ...(take.layout.panes[i] as { x: number; y: number; w: number; h: number }), file: p.file, skip: p.skip, drop };
      });
      const filterFile = path.join(d, 'filter.txt');
      const tmpOut = path.join(d, 'scene.mp4');
      const { args, graph } = sceneArgs({ bg, panes, captions: caps, outline, total: take.total, out: tmpOut, filterFile, major });
      writeFileSync(filterFile, graph);
      ffmpeg(args, `the scene ${scene.id} could not be put together`);
      mkdirSync(rawDir, { recursive: true });
      const raw = filmRawScene(job.filmDir, rawKey, scene.id);
      renameOrCopy(tmpOut, raw);
      return raw;
    };
    const renameOrCopy = (from: string, to: string): void => {
      try {
        renameSync(from, to);
      } catch {
        // another volume: write next to it first, then rename, so a reader never sees half a file
        const near = `${to}.part-${process.pid}`;
        writeFileSync(near, readFileSync(from));
        renameSync(near, to);
      }
    };

    // ── the parts ──
    const claim = filmDirClaim(job.filmDir);
    if (claim !== '') say(claim);
    const parts = [job.film.main, job.film.other].filter((x): x is FilmPart => x !== null && x.scenes.length > 0 && (job.part === '' || x.key === job.part) && (job.scene === '' || x.scenes.some((s) => s.id === job.scene)));
    const sheets: string[] = [];
    /** the scenes this run filmed or tried: the exit code is about these only */
    const tried: FilmSceneResult[] = [];
    /** the scenes joined from their earlier takes (one line at the end) */
    const earlier: string[] = [];
    for (const part of parts) {
      outcome.parts.push(part.key);
      const toFilm = part.scenes.filter((s) => job.scene === '' || s.id === job.scene);
      await seed(part.key, '');
      const joined: Array<{ id: string; file: string }> = [];
      for (const scene of part.scenes) {
        if (!toFilm.includes(scene)) {
          // a retake: the other scenes come from their earlier takes, when there is one
          const was = old?.scenes.find((s) => s.id === scene.id && s.part === part.key);
          const raw = filmRawScene(job.filmDir, rawKey, scene.id);
          if (was?.filmed && existsSync(raw)) {
            joined.push({ id: scene.id, file: raw });
            outcome.scenes.push(was);
            earlier.push(scene.id);
          } else if (was?.filmed) {
            // not tried in this run: it shows up in the "still left out" line, not as a failure of this run
            outcome.scenes.push({ id: scene.id, part: part.key, filmed: false, seconds: 0, code: '', why: `its earlier take ${raw} is gone: film the part again (gsdt-film run ${job.n} --part ${part.key}${vflag})` });
          } else if (was) {
            outcome.scenes.push(was);
          }
          continue;
        }
        // fresh: yes runs the seed again, unless the part's seed has just run
        if (scene.fresh && toFilm.indexOf(scene) > 0) await seed(part.key, scene.id);
        let take: Take;
        try {
          take = await filmScene(scene);
        } catch (e) {
          if (!(e instanceof Refused)) throw e;
          const r: FilmSceneResult = { id: scene.id, part: part.key, filmed: false, seconds: 0, code: e.code, why: e.message };
          outcome.scenes.push(r);
          tried.push(r);
          say(`✖ ${scene.id} — ${e.code}: ${e.message}`);
          continue;
        }
        const raw = await compose(scene, take);
        const seconds = probe(raw);
        joined.push({ id: scene.id, file: raw });
        const r: FilmSceneResult = { id: scene.id, part: part.key, filmed: true, seconds, code: '', why: '' };
        outcome.scenes.push(r);
        tried.push(r);
        say(`✔ ${scene.id} ${secs(seconds)}`);
      }
      const final = part.key === 'main' ? job.videos.main : job.videos.other;
      if (joined.length === 0) {
        say(`  no ${PART_NAME[part.key]} video: no scene passed${existsSync(final) ? ` (the older ${final} is left in place)` : ''}`);
        continue;
      }
      // the opening card, then the scenes in the film's order
      const cardPng = await png(cardHtml(job.title, part.key === 'other' ? filmOtherLabel(job.film) : '', part.story), path.join(tmp, `${part.key}-card.png`), { width: FILM_W, height: FILM_H }, false);
      const card = path.join(tmp, `${part.key}-card.mp4`);
      ffmpeg(cardArgs(cardPng, FILM_CARD_S, card), 'the opening card could not be made');
      const list = path.join(tmp, `${part.key}-list.txt`);
      writeFileSync(list, concatList([card, ...joined.map((j) => j.file)]));
      mkdirSync(path.dirname(final), { recursive: true });
      const partial = path.join(path.dirname(final), `.${path.basename(final)}.part-${process.pid}`);
      try {
        ffmpeg(concatArgs(list, partial), `the ${PART_NAME[part.key]} video could not be joined`);
        renameSync(partial, final);
      } finally {
        rmSync(partial, { force: true });
      }
      const seconds = probe(final);
      outcome.videos.push({ part: part.key, path: final, seconds });
      const sheet = filmSheet(job.filmDir, rawKey, part.key);
      mkdirSync(path.dirname(sheet), { recursive: true });
      const sheetTmp = path.join(tmp, `${part.key}-sheet.png`);
      ffmpeg(sheetArgs(final, sheetTmp, seconds), 'the tile sheet could not be made');
      renameOrCopy(sheetTmp, sheet);
      sheets.push(sheet);
      say(`  video: ${final} (${secs(seconds)})`);
      say(`  sheet: ${sheet}`);
    }

    // ── the result ──
    const merged = filmResultMerge(old, outcome, filmScenes(job.film).map((s) => ({ id: s.id, part: s.part })));
    const res: FilmResult = { status: merged.status, code: job.code, film: job.filmHash, taken: filmTaken(), reason: '', scenes: merged.scenes, videos: merged.videos };
    // the same words as gsdt-film status: one answer, filmResultSummary
    const sum = filmResultSummary(job.film, res);
    res.status = sum.status === 'clean' ? 'clean' : 'incomplete';
    filmResultWrite(job, res);
    // the scenes this run did not film: one line per group, never a ✖ as if they had just failed
    const thisRun = new Set(tried.map((s) => `${s.part}:${s.id}`));
    const stillLeft = merged.scenes.filter((s) => !s.filmed && !thisRun.has(`${s.part}:${s.id}`));
    const notYet = filmScenes(job.film).filter((sc) => !merged.scenes.some((r) => r.id === sc.id && r.part === sc.part));
    if (earlier.length > 0) say(`from earlier takes: ${earlier.join(', ')}`);
    if (stillLeft.length > 0) say(`still left out from an earlier run: ${stillLeft.map((s) => `${s.id} (${s.code !== '' ? s.code : 'its take is gone'})`).join(', ')}`);
    if (notYet.length > 0) say(`not filmed yet: ${notYet.map((s) => s.id).join(', ')}`);
    const leftNow = tried.filter((s) => !s.filmed);
    const look = sheets.length > 0 ? ` — look at the ${sheets.length > 1 ? 'sheets' : 'sheet'} once: ${sheets.join(', ')}` : '';
    if (leftNow.length === 0) {
      const next = sum.status === 'clean' ? '' : stillLeft[0] !== undefined ? ` — next: gsdt-film run ${job.n} --scene ${stillLeft[0].id}${vflag}` : notYet[0] !== undefined ? ` — next: gsdt-film run ${job.n} --part ${notYet[0].part}${vflag}` : '';
      say(`${sum.words}${look}${next}`);
      return 0;
    }
    say(`${sum.words}: fix the film or the app, then: gsdt-film run ${job.n} --scene ${(leftNow[0] as FilmSceneResult).id}${vflag}`);
    return 1;
  } catch (e) {
    if (e instanceof FilmStop) return cannot(e.reason, e.message);
    const msg = `the runner crashed: ${String((e instanceof Error && e.stack) || e).split('\n').slice(0, 3).join(' ')}`;
    return cannot('crash', msg);
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    await shutdown();
  }
}

/**
 * `gsdt-film journey`: join each journey's scenes (their composed takes, every one checked to be
 * there by the command) after a new opening card (the journey's name and its `story:`), re-encoded
 * through the pinned settings (`journeyArgs`), to `job.journeys[].out`, and its tile sheet. No app,
 * no seed: the headless browser only draws the card (the same card as a phase video's). Writes the
 * videos and the sheets and nothing else (no result file: nothing gates on a journey). Returns 0, or
 * 3 when it could not run (reason=no-playwright | ffmpeg | crash on stderr).
 */
export async function runJourneys(job: JourneyJob): Promise<number> {
  const say = (s: string): void => out(`${s}\n`);
  const cannot = (reason: string, detail: string): number => {
    err(`✖ gsdt-film journey: the journeys could not run — reason=${reason}: ${detail}\n`);
    return 3;
  };
  const fromEnv = job.env.GSD_PLAYWRIGHT_ROOT ?? '';
  let pw;
  try {
    pw = findPlaywright({
      repo: job.checkout,
      approot: fromEnv !== '' ? fromEnv : job.app !== '' ? job.app : undefined,
      approot_from: fromEnv !== '' ? 'GSD_PLAYWRIGHT_ROOT' : 'app: in a film file',
      globalroot: uiGlobalRoot(),
      layout: 'FILM-JOURNEYS.md',
    });
  } catch (e) {
    if (e instanceof CannotRun) return cannot('no-playwright', e.message);
    throw e;
  }
  const { chromium } = pw.load();
  if (!chromium) return cannot('no-playwright', `${pw.name} in ${pw.root} has no chromium export`);
  const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-film-'));
  let browser: FBrowser | null = null;
  const shutdown = async (): Promise<void> => {
    if (browser !== null) await browser.close().catch(() => {});
    browser = null;
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  };
  const onSignal = (sig: NodeJS.Signals): void => {
    void shutdown().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    try {
      browser = (await chromium.launch({ headless: true })) as unknown as FBrowser;
    } catch (e) {
      return cannot('no-playwright', /Executable doesn't exist|playwright install/i.test(errMsg(e))
        ? `Playwright ${pw.version} has no browser yet. Run in ${pw.root}:  npx playwright install chromium`
        : `the browser did not start: ${firstLine(e)}`);
    }
    const ctx = await browser.newContext({ viewport: { width: FILM_W, height: FILM_H }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const [i, j] of job.journeys.entries()) {
      const png = path.join(tmp, `card-${i}.png`);
      await page.setContent(cardHtml(j.name, '', j.story), { waitUntil: 'load' });
      await (page as any).screenshot({ path: png, clip: { x: 0, y: 0, width: FILM_W, height: FILM_H } });
      mkdirSync(path.dirname(j.out), { recursive: true });
      const partial = path.join(path.dirname(j.out), `.${path.basename(j.out)}.part-${process.pid}`);
      try {
        const r = run('ffmpeg', journeyArgs(png, FILM_CARD_S, j.takes, partial));
        if (r.status !== 0) throw new FilmStop('ffmpeg', `the journey "${j.name}" could not be joined: ${lastLine(r.stderr) || `ffmpeg exited ${r.status}`}`);
        renameSync(partial, j.out);
      } finally {
        rmSync(partial, { force: true });
      }
      const seconds = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', j.out]).stdout.trim()) || 0;
      mkdirSync(path.dirname(j.sheet), { recursive: true });
      const sheetTmp = path.join(tmp, `sheet-${i}.png`);
      const sr = run('ffmpeg', sheetArgs(j.out, sheetTmp, seconds));
      if (sr.status !== 0) throw new FilmStop('ffmpeg', `the tile sheet of "${j.name}" could not be made: ${lastLine(sr.stderr)}`);
      try {
        renameSync(sheetTmp, j.sheet);
      } catch {
        writeFileSync(j.sheet, readFileSync(sheetTmp));
      }
      say(`✔ ${j.name}: ${j.out} (${secs(seconds)}) — ${j.takes.length} ${j.takes.length === 1 ? 'scene' : 'scenes'}; sheet: ${j.sheet}`);
    }
    await ctx.close().catch(() => {});
    if (job.journeys.length > 0) say(`look at the ${job.journeys.length > 1 ? 'sheets' : 'sheet'} once: ${job.journeys.map((j) => j.sheet).join(', ')}`);
    return 0;
  } catch (e) {
    if (e instanceof FilmStop) return cannot(e.reason, e.message);
    return cannot('crash', `the runner crashed: ${String((e instanceof Error && e.stack) || e).split('\n').slice(0, 3).join(' ')}`);
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    await shutdown();
  }
}
