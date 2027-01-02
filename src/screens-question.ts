// What the question about the screens says and hears beside its two parts (src/foreman-run.ts asks it): a clear yes to the
// words only, what the pictures do not show, and a gap that is still open. Tests: tests/node/screens-question.test.ts.

/** The one form that the question shows, and its twins. Nothing is added here for a word more: what is not known is asked again */
export const WORDS_YES = 'Yes to the words. Not yet to the screens: <what is wrong>';
const FORM = /^(?:yes to the (?:changed )?words|the (?:changed )?words are (?:right|fine|ok))[.,;]\s+(?:not yet|no) to the (?:built )?(?:screens|pictures):\s*(\S[\s\S]*)$/i;
/** it may be about the words after all: a word for words, a quoted text, the other part, or letters this cannot read */
const OF_WORDS = /\b(?:words?|wordings?|texts?|sentences?|labels?|phrases?|says?|said|saying|call(?:s|ed)?|names?|named|titles?|headings?|messages?|translations?|spell\w*|typos?|both)\b|\b(?:first|part|point) (?:one|part|point|1)\b|["“”„«»`]|(?:^|\s)['‘’]|[^\x00-\x7f‘’–—…]/i;
/** The owner agrees to the words and not to the screens, in a form that leaves no doubt: what they say of the screens. null = not so clear. */
export function wordsYes(answer: string): string | null {
  const rest = FORM.exec(answer.trim())?.[1]?.trim() ?? '';
  return rest === '' || OF_WORDS.test(rest) ? null : rest;
}

const line = (t: string): string => { const x = t.replace(/[\x00-\x1f\x7f]+\s*/g, ' ').replace(/ {2,}/g, ' ').trim(); return x.length > 240 ? `${x.slice(0, 239)}…` : x; };
/** What the reports say that no picture settles: at most five lines. '' = nothing. */
export function notSeen(from: { file: string; items: string[] }[]): string {
  const all = from.flatMap((x) => x.items.map((item) => ({ file: x.file, item }))), more = all.slice(5);
  return all.length === 0 ? '' : [`The pictures do not show this, so your yes does not cover it:`, ...all.slice(0, 5).map((x) => `  - ${line(x.item)}`), ...(more.length === 0 ? [] : [`  and ${more.length} more in ${[...new Set(more.map((x) => x.file))].join(' and ')}`])].join('\n');
}

const quoted = (t: string): string[] => [...t.matchAll(/"([^"\n]+)"|“([^”\n]+)”|„([^“”\n]+)[“”]|«([^»\n]+)»/g)].map((m) => (m.slice(1).find((x) => x !== undefined) ?? '').trim());
/** The gap that the last check left open, for a question about the words: code says "the same sentence" only when a quoted one stands in both. */
export function gapLine(gaps: string[], question: string, file: string): string {
  if (gaps.length === 0) return `The last check of the phase still has a gap open (${file}): these words may change again.`;
  const asked = quoted(question), same = gaps.flatMap(quoted).find((x) => /\S\s+\S/.test(x) && asked.includes(x));
  return `The last check of the phase still has a gap open: ${line(gaps[0] as string).replace(/\.$/, '')}${gaps.length > 1 ? ` (and ${gaps.length - 1} more in ${file})` : ''}.${same === undefined ? '' : ` It is about the same sentence, "${same}".`} These words may change again.`;
}
