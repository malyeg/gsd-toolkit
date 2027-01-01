// Spots that change by themselves (src/spots.ts) and the noise of a drawing (src/png.ts): what may be put out of the comparison, and what never.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { onlyNoise, readPng } from '../../src/png.ts';
import { readSpot, spotHit, spotOnPage } from '../../src/spots.ts';
import type { Spot } from '../../src/spots.ts';

const spot = (what: string, page = '*', sel = '.v'): Spot => { const s = readSpot(`${page} | ${sel} | ${what}`); if (typeof s === 'string') throw new Error(s); return s; };
/** the text with the value put out, or null */
const out = (what: string, own: string, t: { before?: string; after?: string; lang?: string } = {}): string | null => {
  const h = spotHit(spot(what), { own, before: '', after: '', lang: 'en', ...t });
  return h === null ? null : own.slice(0, h.from) + h.put + own.slice(h.to);
};

test('a bare number: only its digits go, and only with its words and its count of digits', () => {
  const what = '4 digits after "Order:" or "الطلب:"';
  assert.equal(out(what, 'Order: 4711'), 'Order: 0000');
  assert.equal(out(what, 'Order: 4711'), out(what, 'Order: 4712'));
  assert.equal(out(what, 'الطلب: ٤٧١١', { lang: 'ar' }), 'الطلب: 0000');
  assert.equal(out(what, '4711', { before: 'Order:' }), '0000');
  for (const t of ['Order: 471', 'Order: 47110', 'Older: 4711', 'Reorder: 4711', 'Order 4711', '4711', 'Order: 4711.50', 'Order: 4711,5', 'Order: 4711 %', 'Order: 4711 €', 'Order: $4711', 'Order: 4711 EGP', 'Order: 4711 kg', 'Order: 4711x']) assert.equal(out(what, t), null, t);
  assert.equal(out(what, '4711', { before: 'Order:', after: '.50' }), null);
  assert.equal(out(what, '4711', { before: 'Order:', after: 'EGP' }), null);
  assert.equal(out('4 digits after "order"', 'Reorder 4711'), null, 'the end of another word');
  assert.equal(out('4 digits after "Order"', 'Order 4711, sent by Ann'), 'Order 0000, sent by Ann');
});

test('a price, an amount, a count or a word is refused when the line is read', () => {
  for (const what of ['4 digits', '4 digits after "Total:"', '2 digits after "Guests"', '4 digits after "Number of orders"', '4 digits after "Number of rooms"', '4 digits after "Room $"', '4 digits after "Room %"', '4 digits after "المجموع:"', '4 digits after "Price $"', 'number', 'text', 'date', 'date and time', 'time after ""',
    'date after "Sent" also "Paid"', 'date after "Sent" also "Paid now"', 'date after "Sent" also "5 minutes ago"', '4 digits after "Order" also "just now"', '4 digits after Order']) {
    assert.equal(typeof readSpot(`/ | .v | ${what}`), 'string', what);
  }
  for (const l of ['/ | .v', 'shop | .v | record number', '/a b | .v | record number', '/ |  | record number']) assert.equal(typeof readSpot(l), 'string', l);
});

test('a number with a sign of its own', () => {
  const w = 'record number';
  assert.equal(out(w, 'Sent as #4711'), 'Sent as #0000');
  assert.equal(out(w, 'AB-0042'), 'AB-0000');
  assert.equal(out(w, 'a9x3k2'), out(w, 'q1z8bb7'));
  for (const t of ['4711', 'EUR-1500', 'EUR1500', '1500kg', 'abcdef', 'Order 4711', '#47.50', 'A4', '#12 and #13']) assert.equal(out(w, t), null, t);
});

test('a date or a time needs its words; its form stays', () => {
  const w = 'date and time after "Sent" or "أُرسل"';
  assert.equal(out(w, '30 December 2026 18:43', { before: 'Sent' }), out(w, '1 May 2027 9:05', { before: 'Sent' }));
  assert.notEqual(out(w, '30 December 2026 18:43', { before: 'Sent' }), null);
  assert.notEqual(out(w, '٣٠ ديسمبر ٢٠٢٦ ١٨:٤٣', { before: 'أُرسل', lang: 'ar' }), null);
  assert.equal(out(w, '30 December 2026 18:43', { before: 'Due' }), null);
  assert.equal(out(w, '30 December 2026', { before: 'Sent' }), null);
  assert.equal(out(w, '30 Paid 2026 18:43', { before: 'Sent' }), null);
  assert.equal(out(w, '30 December 2026 18:43 to 1 May 2027 19:00', { before: 'Sent' }), '00 ### 0000 00:00 to 1 May 2027 19:00', 'the second one has no words before it');
  assert.equal(out(w, 'Sent 1 May 2027 9:05, Sent 2 May 2027 9:05'), null, 'two of them: nobody knows which');
  const t = 'time after "Updated"';
  assert.equal(out(t, 'Updated 10:42'), 'Updated 00:00');
  assert.notEqual(out(t, 'Updated 10:42'), out(t, 'Updated 10:42 PM'));
  for (const x of ['Updated 10.42', 'Updated 25:10', 'Updated 10:75', 'Updated soon']) assert.equal(out(t, x), null, x);
  assert.equal(out(t, `${'Updated '.repeat(20)}10:42`), null, 'a row or a card is no spot');
  assert.equal(out('date after "Sent"', '10.00', { before: 'Sent' }), null);
  for (const d of ['2026-12-30', '30/12/2026', '30.12.2026', 'Dec 30, 2026', 'Wed, 30 Dec 2026']) assert.notEqual(out('date after "Sent"', d, { before: 'Sent' }), null, d);
});

test('the relative form in the words of the app, and the date it becomes later, are one', () => {
  const w = 'date and time after "Sent" also "just now" or "{n} minutes ago"';
  const now = out(w, 'Sent just now');
  assert.equal(now, 'Sent 00:00');
  assert.equal(out(w, 'Sent 5 minutes ago'), now);
  assert.equal(out(w, 'Sent 30 December 2026 18:43'), now);
  assert.equal(out(w, 'Sent never'), null);
  assert.equal(out(w, 'Lost just now'), null);
  assert.notEqual(out('time after "أُرسل" also "الآن" or "منذ {n} دقائق"', 'أُرسل منذ ٥ دقائق', { lang: 'ar' }), null);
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
