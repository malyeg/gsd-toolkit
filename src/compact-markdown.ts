// Advisory line scanner. Confirm candidates in the source before editing.
export type MarkdownAnalysis = {
  protectedLines: string[];
  paragraphs: { line: number; text: string }[];
  links: { line: number; target: string }[];
  unused: { line: number; label: string }[];
};

const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export function analyzeMarkdown(text: string): MarkdownAnalysis {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const start = lines[0]?.trim() === '---' ? lines.findIndex((s, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(s)) + 1 : 0;
  const defs = new Map<string, { line: number; label: string; target: string }>();
  const paragraphs: MarkdownAnalysis['paragraphs'] = [];
  const links: MarkdownAnalysis['links'] = [];
  const prose = new Map<number, string>();
  const protectedLines = lines.slice(0, start);
  let managed = false;
  let fence = '';
  let paragraph: string[] = [];
  let first = 0;
  let list = false;
  function flush() {
    if (paragraph.length) paragraphs.push({ line: first, text: paragraph.join(' ') });
    paragraph = [];
  }

  for (let i = start; i < lines.length; i++) {
    const line = i + 1;
    const s = lines[i]!;
    if (fence) {
      protectedLines.push(s);
      if (/^ {0,3}(?:`+|~+)\s*$/.test(s) && s.trim().startsWith(fence)) fence = '';
      continue;
    }
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(s)?.[1] ?? '';
    if (/<!--\s*gsd[\w:-]*[-:]start\b/i.test(s)) managed = true;
    if (fence || managed || /<!--|-->|^ {0,3}#{1,6}\s|^\s*[-*] \[[ xX]\]|^(?:status|result|phase|approved|hash):/i.test(s)) {
      protectedLines.push(s);
    }
    if (managed) {
      if (/<!--\s*gsd[\w:-]*[-:]end\b/i.test(s)) managed = false;
      flush();
      continue;
    }
    if (fence || !s.trim()) { flush(); continue; }
    // Rules live mostly in bullets. An item is prose, with its wrapped lines.
    const item = /^(\s*)(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(s);
    const deep = /^(?: {4}|\t)/.test(s);
    if (item && (list || !deep)) {
      flush();
      list = true;
      prose.set(line, s);
      first = line;
      paragraph.push(item[2]!.trim());
      continue;
    }
    if (/^\S/.test(s) && !paragraph.length) list = false;
    if (deep && !(list && paragraph.length)) { flush(); continue; }
    const def = /^ {0,3}\[(?!\^)([^\]]+)\]:\s*(?:<([^>]+)>|(\S+))/.exec(s);
    if (def) {
      const label = def[1]!;
      const key = normalize(label);
      if (!defs.has(key)) defs.set(key, { line, label, target: def[2] ?? def[3]! });
      flush();
      continue;
    }
    prose.set(line, s);
    if (/^\s*\|/.test(s)) {
      flush();
      for (const cell of s.trim().split(/(?<!\\)\|/)) {
        const text = cell.trim();
        if (text && !/^:?-+:?$/.test(text)) paragraphs.push({ line, text });
      }
      continue;
    }
    if (/^ {0,3}(?:[#><]|\[\^|[-=*]{3})/.test(s)) { flush(); list = false; continue; }
    if (!paragraph.length) first = line;
    paragraph.push(s.trim());
  }
  flush();

  const used = new Set<string>();
  for (const [line, s] of prose) {
    const clean = s.replace(/\\.|(`+)[^`]*\1/g, ' ');
    // Match the entire inline link before trying reference or shortcut syntax.
    const link = /!?\[([^\]]*)\](?:\(\s*(?:<([^>]+)>|((?:[^\s()]|\([^()]*\))+))(?:\s+[^)]*)?\)|\[([^\]]*)\])?/g;
    for (const m of clean.matchAll(link)) {
      const target = m[2] ?? m[3];
      if (target) {
        links.push({ line, target });
      } else {
        const key = normalize(m[4] || m[1]!);
        const def = defs.get(key);
        if (def) { used.add(key); links.push({ line, target: def.target }); }
      }
    }
  }
  const unused = [...defs].filter(([key]) => !used.has(key)).map(([, { line, label }]) => ({ line, label }));
  return { paragraphs, links, unused, protectedLines };
}
