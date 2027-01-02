// Spots that change by themselves (src/spots.ts) and the noise of a drawing (src/png.ts): what may be put out of the comparison, and what never.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { onlyNoise, readPng } from '../../src/png.ts';
import { readSpot, spotHit, spotOnPage } from '../../src/spots.ts';
import type { Spot } from '../../src/spots.ts';

const spot = (what: string, page = '*', sel = '.v'): Spot => { const s = readSpot(`${page} | ${sel} | ${what}`); if (typeof s === 'string') throw new Error(s); return s; };
const NOW = new Date('2026-12-30T20:00:00Z');
type Around = { before?: string; above?: string; after?: string; lang?: string };
/** the text with the value put out, or null = compared as it is */
const out = (what: string, own: string, t: Around = {}, now = NOW): string | null => {
  const h = spotHit(spot(what), { own, before: '', over: '', above: '', after: '', odd: false, lang: 'en', ...t }, now);
  return h === null ? null : own.slice(0, h.from) + h.put + own.slice(h.to);
};
const refused = (what: string): void => assert.equal(typeof readSpot(`/ | .v | ${what}`), 'string', what);

test('a bare number: only its digits go, and only with its words and its count of digits', () => {
  const what = '4 digits after "Order:" or "الطلب:"';
  assert.equal(out(what, 'Order: 4711'), 'Order: 0000');
  assert.equal(out(what, 'الطلب: ٤٧١١', { lang: 'ar' }), 'الطلب: 0000');
  assert.equal(out(what, '4711', { before: 'Order:' }), '0000');
  assert.equal(out(what, '4711', { above: 'Order:' }), '0000');
  for (const t of ['Order: 471', 'Order: 47110', 'Older: 4711', 'order: 4711', 'Order 4711', '4711', 'Order: -4711', 'Order: $4711', 'Order: 4711-1']) assert.equal(out(what, t), null, t);
  assert.equal(out('4 digits after "Order"', 'Order 4711, sent by Ann'), 'Order 0000, sent by Ann');
  assert.equal(out('4 digits after "Order"', 'Order 4711. Thank you'), 'Order 0000. Thank you');
});

test('the words of the mark are the whole label, not its end', () => {
  const what = '4 digits after "Bestellung:" or "order:" or "order" or "Order:"';
  for (const t of ['Summe Bestellung: 1200', 'Total for this order: 1200', 'Price per order: 1200', 'Min. order: 1500', 'Average order: 1500', 'Reorder: 4711', 'Total | Order: 1200']) assert.equal(out(what, t), null, t);
  assert.equal(out(what, 'order: 1200', { before: 'Total for this' }), null);
  assert.equal(out(what, '1200', { before: 'Summe Bestellung:' }), null);
  assert.equal(out(what, '1200', { above: 'Price per order' }), null);
  assert.equal(out(what, 'Bestellung: 1200', { above: 'Summe' }), 'Bestellung: 0000', 'a heading further above says nothing about a value that has its own label');
  assert.equal(out(what, 'Bestellung: 1200', { over: 'Summe' }), null, 'one close over it may be a piece of the label');
  assert.equal(out(what, 'Order: 1200', { odd: true }), null, 'a sign that is no text may be a currency');
  assert.equal(out('date after "Sent"', '30 December 2026', { before: 'To be sent' }), null);
  assert.equal(out('time after "Updated"', 'Price 12 Updated 19:42'), null);
});

test('a number ends where it ends: no currency, unit or other word beside it, in any language', () => {
  const what = '4 digits after "Order:"';
  for (const t of ['.50', ',5', ' %', '٪', ' €', ' EUR', ' ر.س', ' د.إ', ' Stück', ' kg', ' 000', "'000", ' zł', ' 円', 'x500', ' failed']) {
    assert.equal(out(what, `Order: 4711${t}`), null, t);
    assert.equal(out(what, '4711', { before: 'Order:', after: t }), null, `${t} in the next element`);
  }
});

test('a label is good only when it names a record: a price, a count, or a word nobody knows here is refused when the line is read', () => {
  for (const l of ['Order', 'Your order:', 'Order number', 'Booking no.', 'Invoice Nr.', 'Ticket ID', 'Reference code', 'Ihre Bestellung:', 'Rechnungsnummer', 'Votre commande', 'Número de pedido', 'رقم الطلب']) assert.equal(typeof readSpot(`/ | .v | 4 digits after "${l}"`), 'object', l);
  for (const l of ['Total:', 'Guests', 'Number of orders', 'Orders', 'Tickets sold', 'Revenue:', 'Salary:', 'Kosten:', 'Saldo:', 'Users:', 'Sales:', 'Deposit', 'Budget:', 'Shipping:', 'Gesamtbetrag:', 'Umsatz:', 'In cart:', 'Order total', 'Price $', 'Room %',
    'المجموع:', 'Заказ:', 'Beställning:', 'Order 1', 'Paid', 'Code', 'Code:', 'Your code', 'كود']) { refused(`4 digits after "${l}"`); refused(`record number after "${l}"`); }
  refused('4 digits after "Your:"'); // small words alone name nothing
  refused('4 digits after "Order:" or "Total:"');
  assert.match(String(readSpot('/ | .v | 4 digits after "Kosten:"')), /"Kosten:" is no name of a record that gsdt knows .* compared as it is/);
  for (const what of ['4 digits', 'number', 'text', 'date', 'date and time', '0 digits after "Order"', '4 digits after "Order" also "just now"', '4 digits after Order']) refused(what);
  for (const l of ['/ | .v', 'shop | .v | record number', '/a b | .v | record number', '/ |  | record number']) assert.equal(typeof readSpot(l), 'string', l);
});

test('a record number: with a # it needs no words, without one it does', () => {
  const w = 'record number', r = 'record number after "Ref"';
  assert.equal(out(w, 'Sent as #4711'), 'Sent as #0000');
  assert.equal(out(w, '#4711; #4712'), null, 'two of them: nobody knows which');
  assert.equal(out(r, 'Ref AB-0042'), 'Ref AB-0000');
  assert.equal(typeof readSpot('/ | .v | record number after "Order code"'), 'object');
  assert.equal(out(r, 'Ref a9x3k2'), out(r, 'Ref q1z8bb7'));
  assert.equal(out(r, 'a9x3k2', { above: 'Ref' }), 'xxxxxxxx');
  for (const t of ['AB-0042', 'a9x3k2', '4711', '#47.50', '#1', '#3 of 8', '#12 and #13', '#1500 EUR', '€#1500', '#1500 €', 'COVID-1900', 'ERROR-404']) assert.equal(out(w, t), null, t);
  for (const t of ['EUR-1500', 'EUR1500', '1500kg', 'abcdef', '4711', 'A4', '12x500g', '10x20x30cm', '1h30m15s', '3d12h05m', 'ERROR-404', 'HTTP-404', 'TOTAL-1500', 'PRICE-1500']) assert.equal(out(r, `Ref ${t}`), null, t);
});

test('a date or a time is a clock only when it lies close before the check, in this zone or in UTC', () => {
  const w = 'date and time after "Sent" or "أُرسل"', at = (own: string, lang = 'en'): string | null => out(w, own, { above: lang === 'ar' ? 'أُرسل' : 'Sent', lang });
  assert.equal(at('30 December 2026 18:43'), '00 ### 0000 00:00');
  assert.equal(at('30 December 2026 18:43'), at('29 Dec 2026 9:05'));
  assert.notEqual(at('٣٠ ديسمبر ٢٠٢٦ ١٨:٤٣', 'ar'), null);
  for (const t of ['30 December 2025 18:43', '28 December 2026 18:43', '2 January 2027 18:43', '31 December 2026 23:59', '30 December 2026', '30 Paid 2026 18:43', '30 Фев 2026 18:43']) assert.equal(at(t), null, t);
  assert.equal(out(w, 'Sent 30 December 2026 18:43, Sent 30 December 2026 18:44'), 'Sent 00 ### 0000 00:00, Sent 30 December 2026 18:44', 'the second one has another label: all that stands before it');
  const d = 'date after "Sent" or "Due" or "Delivery on"';
  for (const t of ['2026-12-30', '30/12/2026', '12/30/2026', '30.12.2026', '30.12.26', 'Dec 30, 2026', 'Wed, 30 Dec 2026', '30 December', '29 December 2026']) assert.notEqual(out(d, `Sent ${t}`), null, t);
  for (const t of ['2027-01-15', '15/01/2027', '30 January', '31 February 2026', '28.12.2026', '10.00', 'soon']) assert.equal(out(d, `Due ${t}`), null, t);
  assert.equal(out(d, 'Delivery on 30 December 2026', {}, new Date('2026-12-27T12:00:00Z')), null, 'a day to come');
  const t = 'time after "Updated" or "Opens at" or "Duration"';
  assert.equal(out(t, 'Updated 19:42'), 'Updated 00:00');
  assert.equal(out(t, 'Updated 7:42 PM'), 'Updated 00:00 ##');
  for (const x of ['Updated 7:42 AM', 'Updated 20:30', 'Updated 19.42', 'Updated 25:10', 'Updated 19:75', 'Updated 18:75', 'Updated soon', 'Opens at 08:15', 'Duration 01:25']) assert.equal(out(t, x), null, x);
  assert.equal(out('time after "Updated"', 'Updated 23:50', {}, new Date('2026-12-31T00:10:00Z')), 'Updated 00:00', 'over midnight');
  assert.equal(out(d, 'Sent 31 February 2027', {}, new Date('2027-03-03T12:00:00Z')), null, 'no such day');
  assert.equal(out(t, `Updated 19:42 ${'and more '.repeat(14)}`), null, 'a row or a card is no spot');
});

test('the relative form in the words of the app, and the date it becomes later, are one', () => {
  const w = 'date and time after "Sent" also "just now" or "{n} minutes ago"', now = out(w, 'Sent just now');
  assert.equal(now, 'Sent 00:00');
  assert.equal(out(w, 'Sent 5 minutes ago'), now);
  assert.equal(out(w, 'Sent 30 December 2026 18:43'), now);
  assert.equal(out(w, 'Sent 30 January 2027 18:43'), null);
  const days = 'date after "Sent" also "{n} days ago" or "{n} hours ago"';
  assert.notEqual(out(days, 'Sent 1 days ago'), null);
  assert.notEqual(out(days, 'Sent 36 hours ago'), null);
  for (const t of ['Sent 3 days ago', 'Sent 90 days ago', 'Sent 37 hours ago']) assert.equal(out(days, t), null, t);
  for (const t of ['Sent never', 'Lost just now', 'Not sent just now']) assert.equal(out(w, t), null, t);
  assert.notEqual(out('time after "أُرسل" also "الآن" or "منذ {n} دقائق"', 'أُرسل منذ ٥ دقائق', { lang: 'ar' }), null);
  for (const a of ['vor {n} Minuten', 'il y a {n} minutes', 'hace {n} minutos', '{n} min. ago', 'gerade eben']) assert.equal(typeof readSpot(`/ | .v | date after "Sent" also "${a}"`), 'object', a);
  for (const a of ['{n} days', 'in {n} days', '{n} hours', '{n}', 'Paid', 'Paid now', '5 minutes ago', 'tomorrow', 'in {n} Tagen', '{n} EUR ago', 'for {n} days', 'a {n}', 'vor {n}', '{n} days for', '{n} ago', 'vor {n} days']) refused(`date after "Sent" also "${a}"`);
});

test('which page a mark is for', () => {
  const on = (page: string, at: string): boolean => spotOnPage(spot('record number', page), at);
  assert.ok(on('*', '/x') && on('/orders', '/orders/') && on('/orders/*', '/orders/4711') && on('/', '/'));
  assert.ok(!on('/orders', '/orders/4711') && !on('/orders/*', '/orders') && !on('/orders/*', '/orders-old/1') && !on('/', '/orders'));
});

/** a picture of one colour, with one dot changed by `off` */
function png(off = 0, w = 4, h = 3, type = 6): Buffer {
  const dot = type === 6 ? 4 : 3, raw = Buffer.alloc((w * dot + 1) * h, 100);
  for (let y = 0; y < h; y++) raw[y * (w * dot + 1)] = 0;
  raw[1 + dot] = 100 + off;
  const part = (t: string, d: Buffer): Buffer => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(t), d, Buffer.alloc(4)]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = type;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
test('drawing noise: at most 2 of 255 in each colour', () => {
  assert.equal(readPng(png())?.width, 4);
  assert.ok(onlyNoise(png(), png(2)) && onlyNoise(png(), png(-2)));
  assert.ok(!onlyNoise(png(), png(3)) && !onlyNoise(png(), png(-3)));
  assert.ok(!onlyNoise(png(), png(0, 4, 4)) && !onlyNoise(png(), png(0, 4, 3, 2)));
  assert.ok(!onlyNoise(png(), Buffer.from('no picture')) && !onlyNoise(Buffer.from('a'), Buffer.from('b')) && onlyNoise(Buffer.from('a'), Buffer.from('a')));
});
