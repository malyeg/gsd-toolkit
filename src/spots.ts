// Spots that change by themselves (docs/plan-late-screens.md, piece 1): `moves:` lines of <P>-LAYOUT.md.
//
//   moves: <page> | <css selector> | <what>
//     page  /orders, /orders/* or * (any page; also the pages that only the owner test visits)
//     what  4 digits after "Order:" or "Bestellung:"        a bare number: the words right before it, one for each language
//           record number [after "Ref"]                     #4711; with its words also AB-0042 and a9x3k2
//           date and time after "Sent" [also "just now" or "{n} minutes ago"]      (or: date, time)
//
// The runner takes the real picture first. Then it puts a fixed text into these spots, takes a second picture, and puts
// the page back. Only the second one is compared; whoever judges sees the real one. Only the value goes: the words, the
// colon and all around it stay compared. What does not fit word for word is compared as it is.
//
// Nothing here looks for bad words: a spot counts only when it is known to be good, all else is compared as it is. So a word that this
// file does not know costs one needless question, and never hides a price. Known to be good is: the words of the mark are the WHOLE
// label before the value; the label of a number is made of words that name a record; a date or a time lies close before the check.

export type SpotKind = 'digits' | 'record' | 'time' | 'date' | 'date and time';
/** what a mark did, behind it in `## Not compared`, and the list of those that did nothing (written by src/ui-check.ts) */
export const PLACES = / — (?:\d+ places?: .*|its page was not opened in this check)$/, FITTED_NOWHERE = 'Marked, but fitted nowhere';
export interface Spot { page: string; sel: string; kind: SpotKind; n: number; after: string[]; also: string[]; /** the line as it was written, for the sheet */ text: string; /** where it fitted in this run, with the real values */ did?: Map<string, string[]>; /** a picture of its page was taken */ seen?: boolean }
/** one element as the page shows it */
export interface SpotText { own: string; /** the label before it in the same block or right beside it on the line */ before: string; /** a text close over an element that holds its own label */ over: string; /** without a label before it: the whole one above it, or of its cell */ above: string; /** the text right after it on the line */ after: string; /** what stands alone on the line right under it */ under?: string; /** a sign that is no text stands beside it */ odd: boolean; lang: string }

const LANGS = ['en', 'ar', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'tr', 'fa', 'he', 'ur', 'pl', 'ru', 'uk', 'sv', 'da', 'nb', 'fi', 'cs', 'el', 'hi', 'id', 'ja', 'ko', 'zh'];
const BIDI = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
const flat = (s: string): string => s.replace(BIDI, '').replace(/\s+/gu, ' ').trim();
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

/** the words that name ONE record, and the small words that may stand beside them. A plural is none: "Orders 4711" is a count. */
const RECORD = new Set(('order booking reservation invoice receipt ticket reference ref request case number no nr id '
  + 'bestellung buchung rechnung beleg vorgang referenz anfrage auftrag nummer bestellnummer buchungsnummer rechnungsnummer auftragsnummer '
  + 'commande réservation facture référence réf demande dossier numéro '
  + 'pedido reserva factura recibo referencia solicitud número núm '
  + 'الطلب طلب الحجز حجز الفاتورة فاتورة التذكرة تذكرة المرجع مرجع مرجعي المرجعي رقم الرقم').split(' '));
const BESIDE = new Set('code código كود رمز your our the ihre ihr deine der die das votre la le de du tu su el del'.split(' '));
const record = (label: string): boolean => { const w = words(label); return w.some((x) => RECORD.has(x)) && w.every((x) => RECORD.has(x) || BESIDE.has(x)) && !/[\p{Nd}\p{Sc}%]/u.test(label); };
let money: Set<string> | null = null;
const isMoney = (w: string): boolean => (money ??= new Set([...Intl.supportedValuesOf('currency'), 'LE', 'EGP', 'RM', 'KR', 'RS', 'SFR', 'ZL', 'KC', 'TL', 'DH', 'DHS', 'SR', 'KD', 'BD', 'QR', 'JD', 'ج', 'جم', 'جنيه', 'ريال', 'درهم', 'دينار'])).has(w.toUpperCase());

const HOUR = 3_600_000;
const NOW = new Set(['just now', 'now', 'a moment ago', 'moments ago', 'a few seconds ago', 'الآن', 'للتو', 'منذ لحظات', 'gerade eben', 'soeben', 'à l’instant', "à l'instant", 'ahora mismo', 'ahora']);
let past: Map<string, number> | null = null;
/** How long ago one {n} of this phrase is ("{n} minutes ago"), 0 for "just now"; undefined = no such phrase. A phrase counts only whole, as ONE language says it: "for {n} days" and "in {n} days" are none. */
function pastUnit(phrase: string): number | undefined {
  if (past === null) {
    past = new Map([...NOW].map((x) => [x, 0]));
    for (const l of LANGS) for (const [unit, ms] of [['second', 1000], ['minute', 60_000], ['hour', HOUR], ['day', 24 * HOUR]] as const) for (const v of [-2, -3, -5, -11]) for (const style of ['long', 'short'] as const) {
      const t = flat(new Intl.RelativeTimeFormat(l, { numeric: 'always', style }).formatToParts(v, unit).map((p) => (p.type === 'literal' ? p.value : '{n}')).join('')).toLowerCase();
      if (t.split('{n}').length !== 2) continue;
      for (const x of [t, t.replace(/\./g, ''), t.replace('قبل', 'منذ')]) past.set(x, Math.max(ms, past.get(x) ?? 0));
    }
  }
  return past.get(phrase.toLowerCase());
}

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
    const other = after.find((x) => !record(x));
    if (other !== undefined) return `moves: "${other}" is no name of a record that gsdt knows (order, invoice, ticket, reference, number, id … in English, Arabic, German, French or Spanish), so what stands after it is compared as it is. Take it out of the mark: ${line}`;
  }
  const odd = also.find((x) => pastUnit(x) === undefined);
  if (odd !== undefined) return `moves: also "${odd}" is no time that was ("just now", "{n} minutes ago"): other words are always compared: ${line}`;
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
/** month names of a language with their number (0–11), and its weekday names */
function names(lang: string): { months: Map<string, number>; days: string[] } {
  const months = new Map<string, number>(), days = new Set<string>();
  for (const l of [...new Set(['en', ...(lang === '' ? [] : [lang])])]) for (const style of ['long', 'short'] as const) {
    try {
      const say = (o: Intl.DateTimeFormatOptions, d: Date): string => (new Intl.DateTimeFormat(l, { ...o, timeZone: 'UTC', calendar: 'gregory' }).formatToParts(d).find((p) => p.type === 'month' || p.type === 'weekday')?.value ?? '').replace(/\.$/, '').toLowerCase();
      for (let i = 0; i < 12; i++) for (const o of [{ month: style }, { month: style, day: 'numeric' }] as const) months.set(say(o, new Date(Date.UTC(2024, i, 1))), i); // in a date some languages bend the name
      for (let i = 1; i <= 7; i++) days.add(say({ weekday: style }, new Date(Date.UTC(2024, 0, i))));
    } catch { /* not a language: the English names only */ }
  }
  for (const k of [...months.keys()]) if (!/\p{L}/u.test(k)) months.delete(k);
  return { months, days: [...days].filter((x) => /\p{L}/u.test(x)) };
}
const longest = (x: Iterable<string>): string => [...x].sort((a, b) => b.length - a.length).map(reEsc).join('|');
function valueRe(kind: SpotKind, lang: string): RegExp {
  const HM = `(?:[01]?${D}|${D}{2}):${D}{2}(?::${D}{2}(?:[.,]${D}{1,6})?)?(?:\\s?(?:[AaPp]\\.?[Mm]\\.?|[صم])(?![\\p{L}\\p{N}]))?(?:\\s?(?:Z|UTC|GMT|[+-]${D}{2}:?${D}{2})(?![\\p{L}\\p{N}]))?`;
  const n = names(lang), MON = `(?:${longest(n.months.keys())})\\.?`, DAY = `(?:(?:${longest(n.days)})\\.?[,،]?\\s)?`;
  const DATE = `(?:${D}{4}-${D}{2}-${D}{2}|${D}{1,2}${B}([./-])${B}${D}{1,2}${B}\\1${B}(?:${D}{4}|${D}{2})|${D}{4}([./])${D}{1,2}\\2${D}{1,2}|${DAY}${D}{1,2}\\.?\\s(?:de\\s)?${MON}[,،]?(?:\\s(?:de\\s)?${D}{4})?|${DAY}${MON}\\s${D}{1,2}[,،]?(?:\\s${D}{4})?)`;
  const one = kind === 'time' ? HM : kind === 'date' ? DATE : `${DATE}(?:[,،]?\\s(?:at\\s)?|T)${HM}`;
  return new RegExp(`(?<![\\p{L}\\p{N}.,:/-])${one}(?![\\p{L}\\p{N}:/-]|[.,]${D})`, 'giu');
}
const num = (s: string): number => Number([...s].map((c) => { for (let z = 0; z < 10; z++) if (!/\p{Nd}/u.test(String.fromCodePoint(c.codePointAt(0)! - z - 1))) return z; return 9; }).join(''));
/** a fixed value of the same form: 9:05 and 18:43 become one, "18:43" and "6:43 PM" do not */
function still(v: string, lang: string): string {
  const zero = (c: string): string => String.fromCodePoint(c.codePointAt(0)! - num(c));
  const n = names(lang);
  const known = new Set([...n.months.keys(), ...n.days].flatMap(words)); // "May" is a long and a short name: both are one
  return v.replace(/[\p{L}\p{M}]+/gu, (w) => (/^(?:am|pm|[صم])$/i.test(w) ? '##' : known.has(w.toLowerCase()) ? '###' : w))
    .replace(/\p{Nd}+/gu, (d) => zero([...d][0]!).repeat([...d].length <= 2 ? 2 : [...d].length));
}

/** Could this value be the clock of the check? It can be read, and it lies close before `now`, in the zone of this computer or in UTC: a day and a half back, a time alone one hour. */
function justNow(v: string, kind: SpotKind, lang: string, now: Date): boolean {
  const t = v.replace(BIDI, '').toLowerCase(), hm = /(\p{Nd}{1,2}):(\p{Nd}{2})/u.exec(t);
  let h = hm === null ? 0 : num(hm[1]!), min = hm === null ? 0 : num(hm[2]!);
  if (h > 23 || min > 59) return false;
  const half = hm === null ? '' : /^(?::\p{Nd}{2}(?:[.,]\p{Nd}+)?)?\s?(a\.?m|p\.?m|ص|م)/u.exec(t.slice(hm.index + hm[0].length))?.[1] ?? '';
  if (half !== '') { if (h < 1 || h > 12) return false; h = (h % 12) + (/^(?:p|م)/.test(half) ? 12 : 0); }
  const zones = [...new Set([0, -now.getTimezoneOffset() * 60_000])], at = now.getTime(), clock = h * HOUR + min * 60_000;
  if (kind === 'time') return zones.some((z) => { const ago = (((at + z) % (24 * HOUR)) - clock + 24 * HOUR) % (24 * HOUR); return ago <= HOUR || ago >= 24 * HOUR - 120_000; });
  const day = hm === null ? t : t.slice(0, hm.index), n = (day.match(/\p{Nd}+/gu) ?? []).map(num);
  const name = [...names(lang).months].filter(([m]) => new RegExp(`(?<!\\p{L})${reEsc(m)}(?!\\p{L})`, 'u').test(day)).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  const full = (y: number): number => (y < 100 ? 2000 + y : y), here = new Date(at + zones.at(-1)!).getUTCFullYear();
  const can: [number, number, number][] = name !== undefined
    ? (n.length === 1 ? [[here, name, n[0]!], [here - 1, name, n[0]!]] : n.length === 2 ? [[full(n[1]!), name, n[0]!]] : [])
    : n.length !== 3 ? [] : n[0]! > 31 ? [[n[0]!, n[1]! - 1, n[2]!]] : [[full(n[2]!), n[1]! - 1, n[0]!], [full(n[2]!), n[0]! - 1, n[1]!]];
  return can.some(([y, m, d]) => {
    const t0 = Date.UTC(y, m, d), back = new Date(t0);
    if (back.getUTCMonth() !== m || back.getUTCDate() !== d) return false; // 31 February
    return zones.some((z) => (kind === 'date' ? t0 - z <= at && t0 - z + 24 * HOUR >= at - 36 * HOUR : t0 + clock - z <= at + 120_000 && t0 + clock - z >= at - 36 * HOUR));
  });
}

/** "EUR", "€", "kr": nothing but a currency; "All" and "Try" are words of a page */
const onlyMoney = (s: string): boolean => { const w = s.trim().replace(/[().]/g, ''); return /^\p{Sc}$/u.test(w) || (/^\p{L}+$/u.test(w) && (w === w.toUpperCase() || w.length <= 2) && isMoney(w)); };
export interface SpotHit { from: number; to: number; put: string }
/** Where the value of this mark stands in the element, and what is put there; null = nothing that fits, so it is compared as it is. */
export function spotHit(s: Spot, t: SpotText, now = new Date()): SpotHit | null {
  const own = t.own;
  if (t.odd || own.trim() === '' || Array.from(flat(own)).length > 120) return null; // a row, a card or a table is no spot
  if (onlyMoney(t.under ?? '')) return null; // the currency on a line of its own
  const lang = t.lang;
  let hits: { from: number; to: number; put: string }[] = [];
  const add = (re: RegExp, put: (v: string) => string | null): void => {
    for (const m of own.matchAll(re)) { const p = put(m[0]); if (p !== null) hits.push({ from: m.index, to: m.index + m[0].length, put: p }); }
  };
  if (s.kind === 'digits') add(/\p{Nd}+/gu, (v) => ([...v].length === s.n ? '0'.repeat(s.n) : null));
  else if (s.kind === 'record') {
    add(/(?<![\p{L}\p{N}])(?:#|№)\s?\p{Nd}{3,}(?![\p{L}\p{N}]|[.,]\p{Nd})/gu, (v) => v.replace(/\p{Nd}+/gu, '0000'));
    if (s.after.length > 0) { // one without a sign is known by its words only
      add(/(?<![\p{L}\p{N}#/_-])[A-Z]{1,8}(?:[-/_](?:[A-Z]{1,8}|\p{Nd}+))*[-/_]\p{Nd}{2,}(?![\p{L}\p{N}/_-]|[.,]\p{Nd})/gu, (v) => (v.match(/[A-Z]+/g)!.some((w) => isMoney(w) || w === 'HTTP' || w === 'ERR' || (w.length > 4 && !RECORD.has(w.toLowerCase()))) ? null : v.replace(/\p{Nd}+/gu, '0000')));
      // letters and digits mixed, as a random id has them; 12x500g and 1h30m15s are amounts
      add(/(?<![\p{L}\p{N}#/_-])#?[A-Za-z0-9]{6,}(?:-[A-Za-z0-9]{4,})*(?![\p{L}\p{N}/_-]|[.,]\p{Nd})/gu, (v) => ((v.match(/[A-Za-z](?=[0-9])|[0-9](?=[A-Za-z])/g) ?? []).length >= 2 && !v.match(/[A-Za-z]+/g)!.every((w) => UNIT.test(w)) ? 'xxxxxxxx' : null));
    }
  } else {
    // with relative words beside it both forms are one: "just now" becomes a date later
    add(valueRe(s.kind, lang), (v) => {
      if (!justNow(v, s.kind, lang, now)) return null; // a date with a meaning: due, delivered, open until
      return s.also.length > 0 ? '00:00' : still(v, lang);
    });
    for (const x of s.also) add(new RegExp(`(?<![\\p{L}\\p{N}])${x.split('{n}').map(reEsc).join(`${D}{1,3}`).replace(/ /g, '\\s')}(?![\\p{L}\\p{N}])`, 'giu'), (v) => (num(/\p{Nd}+/u.exec(v)?.[0] ?? '0') * (pastUnit(x) ?? Infinity) <= 36 * HOUR ? '00:00' : null));
  }
  const inner = (a: { from: number; to: number }, b: { from: number; to: number }): boolean => a !== b && a.from >= b.from && a.to <= b.to && (a.to - a.from) < (b.to - b.from);
  hits = hits.filter((a, i) => !hits.some((b) => inner(a, b)) && hits.findIndex((b) => b.from === a.from && b.to === a.to) === i);
  const fits = hits.filter((h) => labelled(s, t, h) && nothingBeside(s, t, h));
  if (fits.length !== 1) return null; // none, or nobody knows which
  return fits[0]!;
}
/** The words of the mark are the whole label: all that stands before the value, in its own text and beside it, or the whole label above it. */
function labelled(s: Spot, t: SpotText, h: { from: number }): boolean {
  if (s.after.length === 0) return true;
  const near = flat(`${t.before} ${t.own.slice(0, h.from)}`), label = near !== '' ? flat(`${t.over} ${near}`) : flat(t.above);
  return s.after.some((l) => (/[:：]$/.test(l) ? [l] : [l, `${l}:`, `${l} :`, `${l}：`]).includes(label));
}
const UNIT = /^(?:x|h|m|s|d|g|kg|mg|l|ml|cl|cm|mm|km|w|k|q|min|sec|gb|mb|kb|tb)$/i;
/** A number ends where it ends: a currency, a unit, a percent or any other word right after it, in any language, makes it an amount. A date or a time: no digit or letter touches it. */
function nothingBeside(s: Spot, t: SpotText, h: { from: number; to: number }): boolean {
  const own = t.own.slice(h.to), right = (own + (own.trim() === '' ? t.after : '')).replace(BIDI, ''), left = flat(t.own.slice(0, h.from));
  if (s.kind === 'digits' || s.kind === 'record') return /^\s*(?:$|[,;)](?:\s|$)|\.(?:\s*$|\s+\p{Lu}))/u.test(right) && !/[\p{Sc}\p{Nd}+-][.,٫٬'’]?$/u.test(left);
  return !/^(?:[.,٫٬'’]?\p{Nd}|[\p{L}\p{N}])/u.test(right);
}

// ── in the page (serialized by page.evaluate: each function stands alone) ───
declare const document: any;
declare const window: any;
declare const getComputedStyle: any;

/**
 * The elements of one mark: their text, and the label and the rest that stand around it. Where things stand on the SCREEN decides, never their order in the code.
 * Any further text close to a label belongs to it, so the label is another one and the spot is compared. Their text nodes wait in the page for `putSpots`.
 */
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
  const blocks = new Map<any, any>(), rects = new Map<any, any[]>();
  const block = (n: any): any => {
    let e = blocks.get(n);
    if (e === undefined) { e = n.parentElement; while (e && e !== document.body && /^(?:inline|contents)/.test(getComputedStyle(e).display)) e = e.parentElement; blocks.set(n, e); }
    return e;
  };
  /** the lines of a text, or the box of an element */
  const lines = (n: any): any[] => {
    let l = rects.get(n);
    if (l === undefined) { if (n.nodeType === 1) l = [n.getBoundingClientRect()]; else { const r = document.createRange(); r.selectNodeContents(n); l = [...r.getClientRects()]; } l = l!.filter((x: any) => x.width > 0 && x.height > 0); rects.set(n, l); }
    return l;
  };
  const least = (a: any, b: any, far: (x: any, y: any) => number): number => Math.min(Infinity, ...lines(a).flatMap((x) => lines(b).map((y) => far(x, y))));
  /** how far apart two things are on one line; Infinity = not on one line */
  const gap = (a: any, b: any): number => least(a, b, (x, y) => (Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) < Math.min(x.height, y.height) / 2 ? Infinity : Math.max(x.left, y.left) - Math.min(x.right, y.right)));
  /** how far `a` stands directly over `b`; Infinity = it does not */
  const over = (a: any, b: any): number => least(a, b, (x, y) => (Math.min(x.right, y.right) - Math.max(x.left, y.left) <= 0 || y.top - x.bottom <= -Math.min(x.height, y.height) / 2 ? Infinity : Math.max(0, y.top - x.bottom)));
  const all = els.length > 0 && document.body ? texts(document.body).filter((n: any) => /\S/.test(n.nodeValue) && shown(n)) : [];
  const said = (ns: any[]): string => ns.sort((a, b) => all.indexOf(a) - all.indexOf(b)).map((n, i) => (i > 0 && gap(ns[i - 1], n) > 2 ? ' ' : '') + n.nodeValue).join('');
  const row = (n: any): any => n.parentElement.closest('dt,dd,tr,li');
  const apart = (a: any, b: any): boolean => row(a) !== null && row(b) !== null && row(a) !== row(b);
  /** a row of its own, "State: open": it is no piece of the label under it */
  const ownRow = (t: any): boolean => { const around = block(t)?.parentElement, l = said(all.filter((x) => block(x) === block(t) || (around?.contains(x) && gap(x, t) < Infinity))); return /[:：]\s*\S/.test(l) && !/[:：]\s*$/.test(l); };
  /** the label with all that belongs to it: its blocks, what stands close beside it and what stands close over it (or over the value, `v`) */
  const whole = (first: any[], from: any[], side: number, up: number, v: any[]): any[] => {
    const got = new Set(first);
    for (const p of got) for (const t of from) { // a Set walks what is added meanwhile too
      if (got.has(t)) continue;
      const named = p.parentElement.closest('dt,th,label,legend');
      if (block(t) === block(p) || named?.contains(t) || gap(t, p) <= side || (Math.min(over(t, p), ...v.map((x) => over(t, x))) <= up && !apart(t, p) && !ownRow(t))) got.add(t);
    }
    return [...got];
  };
  /** the label of a cell or a dd, as the page itself says it */
  const cellLabel = (cell: any, v: any): any[] => {
    const inside = (e: any): any[] => all.filter((n) => e.contains(n));
    if (cell.tagName === 'DD') {
      const dt = cell.previousElementSibling, l = dt?.tagName === 'DT' && dt.previousElementSibling?.tagName !== 'DT' ? inside(dt) : [];
      return l.length > 0 && (gap(dt, v) < Infinity || over(dt, v) <= 24) ? l : [];
    }
    const tr = cell.parentElement, table = cell.closest('table'), first = tr?.children[0];
    if (!table || cell.tagName !== 'TD') return [];
    const heads = [...table.querySelectorAll('th')].filter((h: any) => h.parentElement !== tr);
    const up = heads.filter((h: any) => { const a = h.getBoundingClientRect(), b = cell.getBoundingClientRect(); return h.parentElement.children.length > 1 && a.width > 1 && a.bottom <= b.top + 2 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2; });
    const beside = tr.children.length === 2 && first !== cell && (first.tagName === 'TH' || /[:：]\s*$/.test(first.textContent)) ? inside(first) : [];
    const column = tr.querySelector('th') === null && !heads.some((h: any) => h.parentElement.children.length === 1) ? up.flatMap(inside) : []; // a heading over the whole width may say more
    const l = up.length === 0 ? beside : column, caption = table.querySelector('caption');
    return l.length > 0 && caption ? [...inside(caption), ...l] : l;
  };
  /** a sign that is no text: drawn by the style, or a picture, close to the value or its label */
  const PICTURES = 'img,svg,canvas,picture,video,object,embed,iframe,input,select,textarea';
  const pictures = all.length > 0 ? [...document.querySelectorAll(PICTURES)].filter((e: any) => !['checkbox', 'radio', 'hidden'].includes(e.type)) : [];
  const drawn = (ns: any[]): boolean => {
    const high = 3 * Math.max(0, ...ns.flatMap(lines).map((r) => r.height));
    const tops = new Set<any>(ns.map((n) => {
      let e = n.parentElement;
      while (!/^(?:TD|TH|DT|DD|LI|BODY)$/.test(e.tagName) && e.parentElement && e.parentElement !== document.body && (e !== block(n) && !e.contains(block(n)) || e.parentElement.getBoundingClientRect().height <= high)) e = e.parentElement;
      return e;
    }));
    const byStyle = (e: any): boolean => ['::before', '::after'].some((x) => { const c = getComputedStyle(e, x); return !/^(?:none|normal|)$/.test(c.content) && (!/^(["'])\s*\1$/.test(c.content) || /url\(/.test(`${c.backgroundImage} ${c.maskImage}`)); });
    if ([...tops].some((e) => [e, ...e.querySelectorAll('*')].some(byStyle))) return true;
    return pictures.some((e: any) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.height <= 2 * high && ns.some((n) => gap(e, n) <= 24); });
  };
  w.__gsdtRead = els.slice(0, 200).map((el) => texts(el));
  return els.slice(0, 200).map((el, i) => {
    const own: any[] = w.__gsdtRead[i], mine = own.filter((n: any) => all.includes(n)), v = mine[0], last = mine[mine.length - 1];
    const t: SpotText = { own: own.map((n: any) => n.nodeValue).join(''), before: '', over: '', above: '', after: '', odd: false, lang: el.closest('[lang]')?.getAttribute('lang') ?? '' };
    if (!v) return t;
    const at = all.indexOf(v), cell = el.closest('dd,td,th'), from = all.filter((n) => !mine.includes(n) && (!cell || cell.contains(n)));
    const rtl = getComputedStyle(block(v)).direction === 'rtl', earlier = (n: any): boolean => all.indexOf(n) < at;
    const ahead = (n: any): boolean => { const a = lines(n)[0], b = lines(v)[0]; return !!a && !!b && (rtl ? a.left >= b.right - 2 : a.right <= b.left + 2); };
    let first = from.filter((n) => earlier(n) && (block(n) === block(v) || gap(n, v) <= 24));
    if (first.length === 0 && !cell) { // a label at the other edge of a row that holds nothing else
      const l = all[at - 1];
      const colon = l && /[:：]\s*$/.test(l.nodeValue);
      // without one a text anywhere over the value may be the heading of its column ("Price")
      if (l && gap(l, v) < Infinity && ahead(l) && (colon || from.every((n) => over(n, v) === Infinity))) {
        let r = v.parentElement;
        while (!r.contains(l)) r = r.parentElement;
        if (all.every((n) => !r.contains(n) || mine.includes(n) || block(n) === block(l))) first = [l];
      }
    }
    let label: any[] = [];
    if (first.length > 0) { label = whole(first, from.filter((n) => earlier(n) || over(n, v) < Infinity || (gap(n, v) < Infinity && ahead(n))), 24, first.every((n) => block(n) === block(v)) ? 12 : 24, mine); t.before = said(label); }
    else {
      const near = from.filter((n) => over(n, v) <= 12 && !apart(n, v) && !ownRow(n)); // counts when the label stands in the text of the element itself
      if (near.length > 0) t.over = said(whole(near, from, 24, 12, []));
      if (cell && !from.some(earlier)) label = cellLabel(cell, v);
      else {
        const top = from.reduce((a, n) => (over(n, v) < (a ? over(a, v) : Infinity) ? n : a), null), d = top ? over(top, v) : Infinity;
        const below = Math.min(Infinity, ...from.map((n) => over(last, n)));
        if (d <= 24 && !apart(top, v) && (below > d + 1 || top.parentElement.closest('label,legend'))) label = whole([top], from, 40, 24, [v]);
      }
      t.above = said(label);
    }
    const under = (n: any): boolean => { const a = lines(last).at(-1), b = lines(n)[0]; return !!a && !!b && b.top - a.bottom > -Math.min(a.height, b.height) / 2 && b.top - a.bottom <= 24; };
    const low = all.filter((n) => !mine.includes(n) && under(n) && all.every((x) => x === n || gap(x, n) === Infinity));
    t.under = low.length === 1 ? low[0].nodeValue : '';
    t.odd = drawn([...mine, ...label]);
    const next = all[all.indexOf(last) + 1];
    if (next && (block(next) === block(last) || gap(last, next) <= 12)) t.after = (gap(last, next) > 2 ? ' ' : '') + next.nodeValue;
    return t;
  });
}
/** All the text that is seen, without what the marks name. Another one after the second picture: a message came or went meanwhile, so that picture is not used. */
export function textOutside(sels: string[]): string {
  const out: string[] = [], walker = document.createTreeWalker(document.body ?? document.documentElement, 4);
  const marked = (e: any): boolean => sels.some((s) => { try { return e.closest(s) !== null; } catch { return false; } });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!e || !/\S/.test(n.nodeValue) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(e.tagName) || marked(e)) continue;
    if (e.checkVisibility ? e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : e.getClientRects().length > 0) out.push(n.nodeValue);
  }
  return out.join('\n');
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
