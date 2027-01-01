// Spots that change by themselves (docs/plan-late-screens.md, piece 1): `moves:` lines of <P>-LAYOUT.md.
//
//   moves: <page> | <css selector> | <what>
//     page  /orders, /orders/* or * (any page; also the pages that only the owner test visits)
//     what  4 digits after "Order:" or "Bestellung:"        a bare number: the words right before it, one for each language
//           record number                                   one with a sign of its own: #4711, AB-0042, a9x3k2
//           date and time after "Sent" [also "just now" or "{n} minutes ago"]      (or: date, time)
//
// The runner takes the real picture first. Then it puts a fixed text into these spots, takes a second picture, and puts
// the page back. Only the second one is compared; whoever judges sees the real one. Only the value goes: the words, the
// colon and all around it stay compared. What does not fit word for word is compared as it is.
// A price, an amount, a count or a word is never a spot: this file refuses them.

export type SpotKind = 'digits' | 'record' | 'time' | 'date' | 'date and time';
export interface Spot { page: string; sel: string; kind: SpotKind; n: number; after: string[]; also: string[]; /** the line as it was written, for the sheet */ text: string }
/** one element as the page shows it */
export interface SpotText { own: string; /** the nearest text before the element, and the one right after it on the same line */ before: string; after: string; lang: string }

const LANGS = ['en', 'ar', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'tr', 'fa', 'he', 'ur', 'pl', 'ru', 'uk', 'sv', 'da', 'nb', 'fi', 'cs', 'el', 'hi', 'id', 'ja', 'ko', 'zh'];
const BIDI = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
const flat = (s: string): string => s.replace(BIDI, '').replace(/\s+/gu, ' ').trim();
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

const AMOUNT = new Set(('total totals subtotal sum price prices amount amounts cost costs fee fees tax vat discount balance due paid pay qty quantity count counts number-of item items pcs pieces guest guests people person '
  + 'seat seats stock left points point percent rate hours minutes days orders rows results '
  + 'gesamt summe preis betrag anzahl menge prix montant somme quantité nombre precio importe cantidad suma '
  + 'المجموع مجموع الإجمالي إجمالي الاجمالي اجمالي السعر سعر المبلغ مبلغ العدد عدد الكمية كمية الضريبة ضريبة الخصم خصم الرصيد رصيد التكلفة تكلفة المتبقي الضيوف ضيوف الطلبات').split(' '));
const COUNTS = /\b(?:number|no\.?|nr\.?|count)\s+of\b/i;
let money: Set<string> | null = null;
const isMoney = (w: string): boolean => (money ??= new Set([...Intl.supportedValuesOf('currency'), 'LE', 'EGP', 'RM', 'KR', 'RS', 'SFR', 'ZL', 'KC', 'TL', 'DH', 'DHS', 'SR', 'KD', 'BD', 'QR', 'JD', 'ج', 'جم', 'جنيه', 'ريال', 'درهم', 'دينار'])).has(w.toUpperCase());

let clock: Set<string> | null = null;
/** every word a relative time may have ("just now", "{n} minutes ago"): a status such as "Paid" is none */
const isClockWord = (w: string): boolean => {
  if (clock === null) {
    clock = new Set('just a an ago few moment moments less than about one now since للتو منذ قبل لحظات لحظة قليلة الآن vor gerade eben il y a hace ahora'.split(' '));
    for (const l of LANGS) for (const unit of ['second', 'minute', 'hour', 'day'] as const) for (const v of [0, -1, -2, -3, -5, -11]) for (const numeric of ['auto', 'always'] as const) {
      for (const p of new Intl.RelativeTimeFormat(l, { numeric }).formatToParts(v, unit)) for (const x of words(p.value)) clock.add(x);
    }
  }
  return clock.has(w);
};

const QUOTED = /"([^"]*)"|“([^”]*)”|«([^»]*)»/;
/** `"a" or "b"` → [a, b]; null = something else stands there */
function quotedList(s: string): string[] | null {
  const out: string[] = [];
  let rest = s.trim();
  for (;;) {
    const m = new RegExp(`^(?:${QUOTED.source})`).exec(rest);
    const v = flat(m?.[1] ?? m?.[2] ?? m?.[3] ?? '');
    if (m === null || v === '') return null;
    out.push(v);
    rest = rest.slice(m[0].length).trim();
    if (rest === '') return out;
    if (!/^or\s/.test(rest)) return null;
    rest = rest.slice(3).trim();
  }
}

/** One `moves:` line, or what is wrong with it. */
export function readSpot(line: string): Spot | string {
  const f = line.split('|').map((x) => x.trim());
  const [page = '', sel = ''] = f;
  const what = f.slice(2).join('|').replace(/\s+/g, ' ').trim();
  if (f.length < 3 || sel === '' || what === '') return `moves: needs 3 fields (<page> | <css selector> | <what>): ${line}`;
  if (page !== '*' && !/^\/[^\s*]*\*?$/.test(page)) return `moves: ${page} is not a page (/path, /path/* or *): ${line}`;
  const m = /^(?:([0-9]{1,2}) digits|(record number)|(date and time|date|time))(?: after (.*?))?(?: also (.*))?$/.exec(what);
  if (m === null) return `moves: cannot read "${what}" (<n> digits after "<words>", record number, date, time, or date and time after "<words>"): ${line}`;
  const kind: SpotKind = m[1] !== undefined ? 'digits' : m[2] !== undefined ? 'record' : (m[3] as SpotKind);
  const after = m[4] === undefined ? [] : quotedList(m[4]);
  const also = m[5] === undefined ? [] : quotedList(m[5]);
  if (after === null || also === null) return `moves: the words stand in quotes, with "or" between two of them: ${line}`;
  if (kind !== 'record' && after.length === 0) return `moves: name the words right before it, after "<words>", so that a price, a count or a date with a meaning is never meant: ${line}`;
  if (after.some((x) => words(x).length === 0)) return `moves: after "<words>" needs a word: ${line}`;
  if (kind === 'digits' && Number(m[1]) < 1) return `moves: 0 digits is no number: ${line}`;
  if (kind === 'digits' || kind === 'record') {
    if (also.length > 0) return `moves: also "<words>" goes with a date or a time: ${line}`;
    const sum = after.find((x) => COUNTS.test(x) || words(x).some((w) => AMOUNT.has(w) || isMoney(w)) || /\p{Sc}|%/u.test(x));
    if (sum !== undefined) return `moves: "${sum}" names a price, an amount or a count: those are always compared: ${line}`;
  }
  for (const x of also) {
    const w = words(x.replace(/\{n\}/g, ' '));
    if (w.length === 0 || !w.every(isClockWord) || /[\p{Nd}{}]/u.test(x.replace(/\{n\}/g, ''))) return `moves: also "${x}" is no relative time ("just now", "{n} minutes ago"): other words are always compared: ${line}`;
  }
  return { page, sel, kind, n: Number(m[1] ?? 0), after, also, text: `${page} | ${sel} | ${what}` };
}

export const spotOnPage = (s: Spot, pathname: string): boolean => {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (s.page === '*') return true;
  return s.page.endsWith('*') ? p.startsWith(s.page.slice(0, -1).replace(/\/$/, '') + '/') || (!s.page.endsWith('/*') && p.startsWith(s.page.slice(0, -1))) : p === (s.page.replace(/\/+$/, '') || '/');
};

// ── what a value looks like ─────────────────────────────────────────────────
const D = '\\p{Nd}';
const B = '[\\u200e\\u200f\\u061c]*'; // direction marks that an Arabic date holds
/** month and weekday names of a language, and the one that is put in their place (as long or as short) */
function names(lang: string): { months: string[]; days: string[] } {
  const months = new Set<string>(), days = new Set<string>();
  for (const l of [...new Set(['en', ...(lang === '' ? [] : [lang])])]) {
    for (const style of ['long', 'short'] as const) {
      try {
        for (let i = 0; i < 12; i++) {
          const at = new Date(Date.UTC(2024, i, 1 + (i % 7)));
          months.add(new Intl.DateTimeFormat(l, { month: style, timeZone: 'UTC', calendar: 'gregory' }).format(at).replace(/\.$/, ''));
          // in a date some languages bend the name
          const bent = new Intl.DateTimeFormat(l, { month: style, day: 'numeric', timeZone: 'UTC', calendar: 'gregory' }).formatToParts(at).find((p) => p.type === 'month')?.value;
          if (bent !== undefined) months.add(bent.replace(/\.$/, ''));
        }
        for (let i = 1; i <= 7; i++) days.add(new Intl.DateTimeFormat(l, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, i))).replace(/\.$/, ''));
      } catch { /* not a language: the English names only */ }
    }
  }
  const sorted = (s: Set<string>): string[] => [...s].filter((x) => /\p{L}/u.test(x)).sort((a, b) => b.length - a.length);
  return { months: sorted(months), days: sorted(days) };
}
function valueRe(kind: SpotKind, lang: string): RegExp {
  const HM = `(?:[01]?${D}|${D}{2}):${D}{2}(?::${D}{2}(?:[.,]${D}{1,6})?)?(?:\\s?(?:[AaPp]\\.?[Mm]\\.?|[صم])(?![\\p{L}\\p{N}]))?(?:\\s?(?:Z|UTC|GMT|[+-]${D}{2}:?${D}{2})(?![\\p{L}\\p{N}]))?`;
  const n = names(lang), MON = `(?:${n.months.map(reEsc).join('|')})\\.?`, DAY = `(?:(?:${n.days.map(reEsc).join('|')})\\.?[,،]?\\s)?`;
  const DATE = `(?:${D}{4}-${D}{2}-${D}{2}|${D}{1,2}${B}([./-])${B}${D}{1,2}${B}\\1${B}(?:${D}{4}|${D}{2})|${D}{4}([./])${D}{1,2}\\2${D}{1,2}|${DAY}${D}{1,2}\\.?\\s(?:de\\s)?${MON}[,،]?(?:\\s(?:de\\s)?${D}{4})?|${DAY}${MON}\\s${D}{1,2}[,،]?(?:\\s${D}{4})?)`;
  const one = kind === 'time' ? HM : kind === 'date' ? DATE : `${DATE}(?:[,،]?\\s(?:at\\s)?|T)${HM}`;
  return new RegExp(`(?<![\\p{L}\\p{N}.,:/-])${one}(?![\\p{L}\\p{N}:/-]|[.,]${D})`, 'giu');
}
const num = (s: string): number => Number([...s].map((c) => { for (let z = 0; z < 10; z++) if (!/\p{Nd}/u.test(String.fromCodePoint(c.codePointAt(0)! - z - 1))) return z; return 9; }).join(''));
/** a fixed value of the same form: 9:05 and 18:43 become one, "18:43" and "6:43 PM" do not */
function still(v: string, lang: string): string {
  const zero = (c: string): string => String.fromCodePoint(c.codePointAt(0)! - num(c));
  const n = names(lang);
  const known = new Set([...n.months, ...n.days].flatMap(words)); // "May" is a long and a short name: both are one
  return v.replace(/[\p{L}\p{M}]+/gu, (w) => (/^(?:am|pm|[صم])$/i.test(w) ? '##' : known.has(w.toLowerCase()) ? '###' : w))
    .replace(/\p{Nd}+/gu, (d) => zero([...d][0]!).repeat([...d].length <= 2 ? 2 : [...d].length));
}

export interface SpotHit { from: number; to: number; put: string }
/** Where the value of this mark stands in the element, and what is put there; null = nothing that fits, so it is compared as it is. */
export function spotHit(s: Spot, t: SpotText): SpotHit | null {
  const own = t.own;
  if (own.trim() === '' || Array.from(flat(own)).length > 120) return null; // a row, a card or a table is no spot
  const lang = t.lang;
  let hits: { from: number; to: number; put: string }[] = [];
  const add = (re: RegExp, put: (v: string) => string | null): void => {
    for (const m of own.matchAll(re)) { const p = put(m[0]); if (p !== null) hits.push({ from: m.index, to: m.index + m[0].length, put: p }); }
  };
  if (s.kind === 'digits') add(/\p{Nd}+/gu, (v) => ([...v].length === s.n ? '0'.repeat(s.n) : null));
  else if (s.kind === 'record') {
    add(/(?<![\p{L}\p{N}])(?:#|№)\s?\p{Nd}+(?![\p{L}\p{N}]|[.,]\p{Nd})/gu, (v) => v.replace(/\p{Nd}+/gu, '0000'));
    add(/(?<![\p{L}\p{N}#/_-])[A-Z]{1,8}(?:[-/_](?:[A-Z]{1,8}|\p{Nd}+))*[-/_]\p{Nd}{2,}(?![\p{L}\p{N}/_-]|[.,]\p{Nd})/gu, (v) => (v.match(/[A-Z]+/g)!.some(isMoney) ? null : v.replace(/\p{Nd}+/gu, '0000')));
    // letters and digits mixed, as a random id has them: "1500kg" and "EUR1500" change only once from one to the other
    add(/(?<![\p{L}\p{N}#/_-])#?[A-Za-z0-9]{6,}(?:-[A-Za-z0-9]{4,})*(?![\p{L}\p{N}/_-]|[.,]\p{Nd})/gu, (v) => ((v.match(/[A-Za-z](?=[0-9])|[0-9](?=[A-Za-z])/g) ?? []).length >= 2 ? 'xxxxxxxx' : null));
  } else {
    // with relative words beside it both forms are one: "just now" becomes a date later
    add(valueRe(s.kind, lang), (v) => {
      const hm = /(\p{Nd}{1,2}):(\p{Nd}{2})/u.exec(v);
      if (hm !== null && (num(hm[1]!) > 23 || num(hm[2]!) > 59)) return null;
      return s.also.length > 0 ? '00:00' : still(v, lang);
    });
    for (const x of s.also) add(new RegExp(`(?<![\\p{L}\\p{N}])${x.split('{n}').map(reEsc).join(`${D}{1,3}`).replace(/ /g, '\\s')}(?![\\p{L}\\p{N}])`, 'giu'), () => '00:00');
  }
  const inner = (a: { from: number; to: number }, b: { from: number; to: number }): boolean => a !== b && a.from >= b.from && a.to <= b.to && (a.to - a.from) < (b.to - b.from);
  hits = hits.filter((a, i) => !hits.some((b) => inner(a, b)) && hits.findIndex((b) => b.from === a.from && b.to === a.to) === i);
  const fits = hits.filter((h) => labelled(s, t, h) && !besideMoney(t, h));
  if (fits.length !== 1) return null; // none, or nobody knows which
  return fits[0]!;
}
/** the words of the mark stand right before the value: in its own text, or as the last text before the element */
function labelled(s: Spot, t: SpotText, h: { from: number }): boolean {
  if (s.after.length === 0) return true;
  const own = flat(t.own.slice(0, h.from)), before = own !== '' ? own : flat(t.before);
  return s.after.some((l) => {
    for (const x of /[:：]$/.test(l) ? [l] : [l, `${l}:`, `${l} :`, `${l}：`]) if (before.endsWith(x) && !/[\p{L}\p{N}]$/u.test(before.slice(0, -x.length))) return true;
    return false;
  });
}
/** a currency, a decimal part, a percent or a unit right beside the value: then it is an amount */
function besideMoney(t: SpotText, h: { from: number; to: number }): boolean {
  const right = (t.own.slice(h.to) + (t.own.slice(h.to).trim() === '' ? t.after : '')).replace(BIDI, ''), left = flat(t.own.slice(0, h.from));
  if (/^(?:[.,٫٬'’]?\p{Nd}|\s?[%‰٪]|\s?\p{Sc}|[\p{L}\p{N}])/u.test(right) || /\p{Sc}$|[\p{Nd}][.,٫٬'’]?$/u.test(left)) return true;
  const next = /^\s*([\p{L}.]{1,6})(?![\p{L}])/u.exec(right)?.[1]?.replace(/\./g, '') ?? '', prev = /([\p{L}]+)$/u.exec(left)?.[1] ?? '';
  return (next !== '' && (isMoney(next) || /^(?:kg|g|mg|km|m|cm|mm|l|ml|pcs|x|st|h|min)$/i.test(next))) || (prev !== '' && isMoney(prev));
}

// ── in the page (serialized by page.evaluate: each function stands alone) ───
declare const document: any;
declare const window: any;
declare const getComputedStyle: any;

/** The elements of one mark: their text, what stands before and after. Their text nodes wait in the page for `putSpots`. */
export function readSpots(sel: string): SpotText[] | null {
  const w = window;
  let els: any[];
  try { els = [...document.querySelectorAll(sel)]; } catch { return null; }
  const texts = (root: any): any[] => {
    const out: any[] = [], walker = document.createTreeWalker(root, 4);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(n.parentElement?.tagName)) out.push(n);
    return out;
  };
  const shown = (n: any): boolean => { const e = n.parentElement, r = e?.getBoundingClientRect(); return !!r && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility === 'visible'; };
  // the next text counts only on the same line: a block below it is not beside it
  const beside = (a: any, b: any): string => {
    const box = (n: any, last: boolean): any => { const r = document.createRange(); r.selectNodeContents(n); const l = [...r.getClientRects()]; return last ? l[l.length - 1] : l[0]; };
    const x = box(a, true), y = box(b, false);
    if (!x || !y || Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) < Math.min(x.height, y.height) / 2) return '';
    return (Math.max(x.left, y.left) - Math.min(x.right, y.right) > 2 ? ' ' : '') + b.nodeValue;
  };
  const all = els.length > 0 && document.body ? texts(document.body).filter((n: any) => /\S/.test(n.nodeValue) && shown(n)) : [];
  w.__gsdtRead = els.slice(0, 200).map((el) => texts(el));
  return els.slice(0, 200).map((el, i) => {
    const mine = w.__gsdtRead[i].filter((n: any) => all.includes(n)), at = all.indexOf(mine[0]), end = all.indexOf(mine[mine.length - 1]);
    return { own: w.__gsdtRead[i].map((n: any) => n.nodeValue).join(''), before: at > 0 ? all[at - 1].nodeValue : '', after: end >= 0 && all[end + 1] ? beside(all[end], all[end + 1]) : '', lang: el.closest('[lang]')?.getAttribute('lang') ?? '' };
  });
}
/** Put the fixed texts in: into the first text node of the value, the rest of the value goes. Returns how many elements were changed. */
export function putSpots(hits: ({ own: string; from: number; to: number; put: string } | null)[]): number {
  const w = window;
  w.__gsdtPut = w.__gsdtPut ?? [];
  let n = 0;
  hits.forEach((h, i) => {
    const nodes = (w.__gsdtRead ?? [])[i];
    if (!h || !nodes || nodes.map((x: any) => x.nodeValue).join('') !== h.own) return; // the page changed it meanwhile
    let at = 0, put = false;
    for (const x of nodes) {
      const was = x.nodeValue, a = Math.max(h.from - at, 0), b = Math.min(h.to - at, was.length);
      at += was.length;
      if (a >= b) continue;
      const now = was.slice(0, a) + (put ? '' : h.put) + was.slice(b);
      put = true;
      if (now !== was) x.nodeValue = now;
      w.__gsdtPut.push({ x, was, now });
    }
    n++;
  });
  return n;
}
/**
 * Draw the surroundings of the changed texts anew. The edge of a letter may lie one dot outside its box (seen on Linux): the browser does not wipe that dot
 * when the text changes, and a leftover of the old value would stand in the picture for comparing. A wide outline for one frame makes it wipe there; it moves nothing.
 */
export async function wipeSpots(): Promise<void> {
  const w = window, els: any[] = [...new Set((w.__gsdtPut ?? w.__gsdtWipe ?? []).map((p: any) => p.x.parentElement).filter(Boolean))];
  delete w.__gsdtWipe;
  if (els.length === 0) return;
  const frame = (): Promise<void> => new Promise((r) => { const late = setTimeout(r, 500); w.requestAnimationFrame(() => w.requestAnimationFrame(() => { clearTimeout(late); r(); })); });
  const was = els.map((e) => e.getAttribute('style'));
  for (const e of els) e.style.setProperty('outline', '12px solid rgba(127,127,127,.5)', 'important');
  await frame();
  els.forEach((e, i) => { if (was[i] === null) e.removeAttribute('style'); else e.setAttribute('style', was[i]); });
  await frame();
}
/** Put the page back. true = every spot still held its fixed text, so the picture shows it. */
export function backSpots(): boolean {
  const list = window.__gsdtPut ?? [];
  let held = true;
  for (const { x, was, now } of [...list].reverse()) {
    if (x.nodeValue !== now || !x.isConnected) { held = false; continue; }
    if (now !== was) x.nodeValue = was;
  }
  window.__gsdtWipe = window.__gsdtPut;
  delete window.__gsdtPut;
  delete window.__gsdtRead;
  return held;
}
