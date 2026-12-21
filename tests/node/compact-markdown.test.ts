import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMarkdown } from '../../src/compact-markdown.ts';

test('reports prose paragraphs and markdown targets while ignoring code and frontmatter', () => {
  const result = analyzeMarkdown(['---', 'title: hi', '---', 'A paragraph with [site](https://x.test) and ![pic](img.png).', '', '```md', '[hidden](x)', '```', '    [indented](y)', ''].join('\n'));
  assert.deepEqual(result.paragraphs.map(x => x.text), ['A paragraph with [site](https://x.test) and ![pic](img.png).']);
  assert.deepEqual(result.links.map(x => x.target), ['https://x.test', 'img.png']);
});

test('tracks full, collapsed, shortcut, escaped references and reports only unused definitions', () => {
  const result = analyzeMarkdown(`Use [one][Label], [Label][], [Label], and \\[Label].\n\n[Label]: /a\n[Unused]: /b`);
  assert.deepEqual(result.unused.map(x => x.label), ['Unused']);
  assert.deepEqual(result.links.map(x => x.target), ['/a', '/a', '/a']);
});

test('paragraphs retain source line numbers and split on blank lines', () => {
  const result = analyzeMarkdown('First line\ncontinues\n\nSecond paragraph');
  assert.deepEqual(result.paragraphs, [{ line: 1, text: 'First line continues' }, { line: 4, text: 'Second paragraph' }]);
});

test('excludes headings, markers and code, resumes after a longer closing fence', () => {
  const text = '# Heading\n<!-- managed -->\n~~~txt\nsecret\n~~~~\nBody\n\n`[foo](code.md)` [bar](file.md)';
  const data = analyzeMarkdown(text);
  assert.equal(data.paragraphs[0]?.text, 'Body');
  assert.deepEqual(data.links, [{line: 8, target: 'file.md'}]);
});

test('footnotes are not links and an inline link label does not consume a reference', () => {
  const data = analyzeMarkdown('[doc](live.md) [^1]\n\n[doc]: other.md\n[^1]: See evidence');
  assert.deepEqual(data.unused, [{line: 3, label: 'doc'}]);
  assert.deepEqual(data.links, [{line: 1, target: 'live.md'}]);
});

test('list items count as prose with their continuation lines, without marker or checkbox', () => {
  const data = analyzeMarkdown('- First rule\n  goes on\n- [x] Second [rule](a.md)\n    1. Nested rule\n       wraps\n\n      code sample\n\nBody');
  assert.deepEqual(data.paragraphs, [
    {line: 1, text: 'First rule goes on'}, {line: 3, text: 'Second [rule](a.md)'},
    {line: 4, text: 'Nested rule wraps'}, {line: 9, text: 'Body'},
  ]);
  assert.deepEqual(analyzeMarkdown('Text\n\n    - code, not a list').paragraphs, [{line: 1, text: 'Text'}]);
});

test('table cells count as prose, delimiter rows do not and an escaped pipe stays in its cell', () => {
  const data = analyzeMarkdown('| Rule | Why |\n|:---|---:|\n| Use a \\| b | [Reason](a.md) |');
  assert.deepEqual(data.paragraphs.map(p => [p.line, p.text]), [[1, 'Rule'], [1, 'Why'], [3, 'Use a \\| b'], [3, '[Reason](a.md)']]);
  assert.deepEqual(data.links, [{line: 3, target: 'a.md'}]);
});
