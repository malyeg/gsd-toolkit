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
export interface Spot { page: string; sel: string; kind: SpotKind; n: number; after: string[]; also: string[]; /** the line as it was written, for the sheet */ text: string }
/** one element as the page shows it */
export interface SpotText { own: string; /** the text before it in the same block or right beside it on the line */ before: string; /** without such a text: the whole label above it */ above: string; /** the text right after it on the line */ after: string; lang: string }

const LANGS = ['en', 'ar', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'tr', 'fa', 'he', 'ur', 'pl', 'ru', 'uk', 'sv', 'da', 'nb', 'fi', 'cs', 'el', 'hi', 'id', 'ja', 'ko', 'zh'];
const BIDI = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
const flat = (s: string): string => s.replace(BIDI, '').replace(/\s+/gu, ' ').trim();
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

/** the words that name ONE record, and the small words that may stand beside them. A plural is none: "Orders 4711" is a count. */
const RECORD = new Set(('order booking reservation invoice receipt ticket reference ref request case number no nr code id '
  + 'bestellung buchung rechnung beleg vorgang referenz anfrage auftrag nummer bestellnummer buchungsnummer rechnungsnummer auftragsnummer '
  + 'commande réservation facture référence réf demande dossier numéro '
  + 'pedido reserva factura recibo referencia solicitud número núm código '
  + 'الطلب طلب الحجز حجز الفاتورة فاتورة التذكرة تذكرة المرجع مرجع مرجعي المرجعي رقم الرقم كود رمز').split(' '));
const BESIDE = new Set('your our the ihre ihr deine der die das votre la le de du tu su el del'.split(' '));
const record = (label: string): boolean => { const w = words(label); return w.some((x) => RECORD.has(x)) && w.every((x) => RECORD.has(x) || BESIDE.has(x)) && !/[\p{Nd}\p{Sc}%]/u.test(label); };
let money: Set<string> | null = null;
const isMoney = (w: string): boolean => (money ??= new Set([...Intl.supportedValuesOf('currency'), 'LE', 'EGP', 'RM', 'KR', 'RS', 'SFR', 'ZL', 'KC', 'TL', 'DH', 'DHS', 'SR', 'KD', 'BD', 'QR', 'JD', 'ج', 'جم', 'جنيه', 'ريال', 'درهم', 'دينار'])).has(w.toUpperCase());

const NOW = new Set(['just now', 'now', 'a moment ago', 'moments ago', 'a few seconds ago', 'الآن', 'للتو', 'منذ لحظات', 'gerade eben', 'soeben', 'à l’instant', "à l'instant", 'ahora mismo', 'ahora']);
let past: { units: Set<string>; ago: Set<string>; whole: Set<string> } | null = null;
/** "just now", "{n} minutes ago": what was, in words that a clock has. "in {n} days" and "{n} hours" are none. */
function isPast(phrase: string): boolean {
  if (past === null) {
    past = { units: new Set(), ago: new Set(['منذ']), whole: new Set(NOW) };
    for (const l of LANGS) {
      const all: Set<string>[] = [];
      for (const unit of ['second', 'minute', 'hour', 'day'] as const) for (const v of [-2, -3, -5, -11]) for (const style of ['long', 'short'] as const) {
        const t = new Intl.RelativeTimeFormat(l, { numeric: 'always', style }).formatToParts(v, unit).map((p) => (p.type === 'literal' ? p.value : '{n}')).join('');
        if (!t.includes('{n}')) continue;
        past.whole.add(flat(t).toLowerCase());
        const w = new Set(words(t.replace('{n}', ' ')));
        for (const x of w) past.units.add(x);
        all.push(w);
      }
      for (const x of all[0] ?? []) if (all.every((w) => w.has(x))) past.ago.add(x); // the word that every unit has: "ago", "vor", "hace"
    }
  }
  const t = phrase.toLowerCase();
  if (past.whole.has(t)) return true;
  const w = words(t.replace('{n}', ' '));
  return t.split('{n}').length === 2 && !/[\p{Nd}{}]/u.test(t.replace('{n}', '')) && w.some((x) => past!.ago.has(x)) && w.every((x) => past!.units.has(x) || past!.ago.has(x));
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
    if (other !== undefined) return `moves: "${other}" is no name of a record that gsdt knows (order, invoice, ticket, reference, number, code, id … in English, Arabic, German, French or Spanish), so what stands after it is compared as it is. Take it out of the mark: ${line}`;
  }
  const odd = also.find((x) => !isPast(x));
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

const HOUR = 3_600_000;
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

export interface SpotHit { from: number; to: number; put: string }
/** Where the value of this mark stands in the element, and what is put there; null = nothing that fits, so it is compared as it is. */
export function spotHit(s: Spot, t: SpotText, now = new Date()): SpotHit | null {
  const own = t.own;
  if (own.trim() === '' || Array.from(flat(own)).length > 120) return null; // a row, a card or a table is no spot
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
    for (const x of s.also) add(new RegExp(`(?<![\\p{L}\\p{N}])${x.split('{n}').map(reEsc).join(`${D}{1,3}`).replace(/ /g, '\\s')}(?![\\p{L}\\p{N}])`, 'giu'), () => '00:00');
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
  const near = flat(`${t.before} ${t.own.slice(0, h.from)}`), label = near !== '' ? near : flat(t.above);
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
  const block = (n: any): any => { let e = n.parentElement; while (e && e !== document.body && getComputedStyle(e).display === 'inline') e = e.parentElement; return e; };
  const box = (n: any, last: boolean): any => { const r = document.createRange(); r.selectNodeContents(n); const l = [...r.getClientRects()]; return last ? l[l.length - 1] : l[0]; };
  /** how far apart two texts are on one line; Infinity = not on one line */
  const gap = (a: any, b: any): number => {
    const x = box(a, true), y = box(b, false);
    if (!x || !y || Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) < Math.min(x.height, y.height) / 2) return Infinity;
    return Math.max(x.left, y.left) - Math.min(x.right, y.right);
  };
  // one label: the texts of one block, also when it wraps, and what stands close beside it on the line
  const together = (a: any, b: any): boolean => block(a) === block(b) || gap(a, b) <= 24;
  const all = els.length > 0 && document.body ? texts(document.body).filter((n: any) => /\S/.test(n.nodeValue) && shown(n)) : [];
  w.__gsdtRead = els.slice(0, 200).map((el) => texts(el));
  return els.slice(0, 200).map((el, i) => {
    const mine = w.__gsdtRead[i].filter((n: any) => all.includes(n)), at = all.indexOf(mine[0]), end = all.indexOf(mine[mine.length - 1]);
    const back = (i0: number): string => { const out: string[] = []; for (let k = i0; k > 0 && together(all[k - 1], all[k]); k--) out.unshift(all[k - 1].nodeValue, gap(all[k - 1], all[k]) > 2 ? ' ' : ''); return out.join(''); };
    const before = at > 0 ? back(at) : '', next = end >= 0 ? all[end + 1] : undefined;
    return {
      own: w.__gsdtRead[i].map((n: any) => n.nodeValue).join(''), before, above: at > 0 && !/\S/.test(before) ? back(at - 1) + all[at - 1].nodeValue : '',
      after: next && (block(next) === block(all[end]) || gap(all[end], next) <= 12) ? (gap(all[end], next) > 2 ? ' ' : '') + next.nodeValue : '', lang: el.closest('[lang]')?.getAttribute('lang') ?? '',
    };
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
