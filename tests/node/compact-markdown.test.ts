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

test('excludes headings, lists, markers and code, resumes after a longer closing fence', () => {
  const text = '# Heading\n- unique rule\n<!-- managed -->\n~~~txt\nsecret\n~~~~\nBody\n\n`[foo](code.md)` [bar](file.md)';
  const data = analyzeMarkdown(text);
  assert.equal(data.paragraphs[0]?.text, 'Body');
  assert.deepEqual(data.links, [{line: 9, target: 'file.md'}]);
});

test('footnotes are not links and an inline link label does not consume a reference', () => {
  const data = analyzeMarkdown('[doc](live.md) [^1]\n\n[doc]: other.md\n[^1]: See evidence');
  assert.deepEqual(data.unused, [{line: 3, label: 'doc'}]);
  assert.deepEqual(data.links, [{line: 1, target: 'live.md'}]);
});
