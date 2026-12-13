// The fixture files for the checks of the rendered pages (ported from the old ui-fixture.sh): written as gsdt-ui would write them, no browser.
//   uiFixCheck(dir, P, status, capture, code)   <P>-UI-CHECK.md for / and /cart at 375px. An empty code = "not compared".
//   uiFixLook(dir, P, capture, verdict, rules)  <P>-UI-LOOK.md answering every rule for both pictures
//   uiFixApproval(dir, P, capture)
//   uiFixAll(dir, P)                            a passed check, a complete look, an approval and its gallery
//   uiFixAccept(repo, dir, P, …)                <P>-ACCEPTANCE.md (the owner test) for a capture and the requirements as they are now
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { acceptSpec, acceptStatusOf, acceptText } from '../../src/accept.ts';
import type { AcceptOwner, AcceptReqLine, AcceptResult } from '../../src/accept.ts';

const RULES = 'R1 R2 R3 R4 R5 R6 R7 R8 R9 R10';

export function uiFixCheck(dir: string, P: string, status = '', capture = '', code = ''): void {
  const st = status || 'passed';
  const t =
    `---\nstatus: ${st}\ncapture: ${capture || 'cap1'}\ntaken: 2026-01-01T00:00:00Z\ncode: ${code}\n` +
    `url: http://localhost:3005\nfailures: ${st === 'failed' ? 2 : 0}\nwaived: 0\nquestions: 1\nunchecked: 0\n---\n\n` +
    '## Failures\n\nNone.\n\n## Questions\n\n- Q1 | /cart | 375 | C2 | possible clipped text in 1 element(s): div.box "long"\n\n' +
    '## Shots\n\n- / | 375 | home-375-aaaaaa.png\n- /cart | 375 | cart-375-bbbbbb.png\n';
  writeFileSync(path.join(dir, `${P}-UI-CHECK.md`), t);
}

export function uiFixLook(dir: string, P: string, capture = '', verdict = '', rules = ''): void {
  const rs = (rules || RULES).split(/\s+/).filter((x) => x !== '');
  let t = `---\ncapture: ${capture || 'cap1'}\n---\n\n# look\n\n## / at 375px\n\n`;
  for (const r of rs) t += `- ${r}: ${verdict || 'ok'} — ${r} seen in the picture\n`;
  t += '\n## /cart at 375px\n\n';
  for (const r of rs) t += `- ${r}: ok — ${r} seen in the picture\n`;
  t += '- Q1: n/a — the box scrolls\n';
  writeFileSync(path.join(dir, `${P}-UI-LOOK.md`), t);
}

export function uiFixApproval(dir: string, P: string, capture = ''): void {
  writeFileSync(path.join(dir, `${P}-UI-APPROVAL.md`), `---\nstatus: approved\ncapture: ${capture || 'cap1'}\nby: t\napproved: 2026-01-01T00:00:00Z\n---\n`);
}

export function uiFixAll(dir: string, P: string): void {
  uiFixCheck(dir, P);
  uiFixLook(dir, P);
  uiFixApproval(dir, P);
  const gallery = path.join(dir, `${P}-SHOTS`);
  mkdirSync(gallery, { recursive: true });
  writeFileSync(path.join(gallery, '.gitignore'), '*\n');
  writeFileSync(path.join(gallery, 'index.html'), '<img src="home-375-aaaaaa.png"><img src="cart-375-bbbbbb.png">\n');
  writeFileSync(path.join(gallery, 'home-375-aaaaaa.png'), 'home screenshot\n');
  writeFileSync(path.join(gallery, 'cart-375-bbbbbb.png'), 'cart screenshot\n');
}

/** the owner test's result lines: one pass, one unclear (verify-work asks the user that one) */
export const ACCEPT_LINES: AcceptResult[] = [
  { id: 'A1', verdict: 'pass', name: 'A thing is bought', saw: '"Bought" shows', picture: 'a1-2.png' },
  { id: 'A2', verdict: 'unclear', name: 'The buyer gets an email', saw: 'not on a screen', picture: '' },
];

/**
 * <P>-ACCEPTANCE.md as gsdt-accept run writes it, for `capture` and the requirements as they are now
 * (acceptSpec: <P>-SPEC.md, else the roadmap's section — the caller makes one). `spec` overrides the hash;
 * `error` writes a run that could not run; `code` = the check's code: it ran against (unset = no line).
 */
export function uiFixAccept(repo: string, dir: string, P: string, o: { capture?: string; code?: string; results?: AcceptResult[]; owner?: AcceptOwner[]; spec?: string; error?: string; reqs?: AcceptReqLine[] } = {}): void {
  const results = o.results ?? ACCEPT_LINES;
  const n = String(parseInt(P, 10));
  const base = { n, p: P, reviewer: 'codex', date: '2026-12-08', owner: o.owner ?? [] };
  const t = o.error !== undefined
    ? acceptText({ ...base, status: 'error', reason: 'walk', error: o.error, results: [] })
    : acceptText({ ...base, status: acceptStatusOf(results), capture: o.capture || 'cap1', code: o.code, spec: o.spec ?? acceptSpec(repo, dir, P).hash, read: `${P}-SPEC.md`, results, reqs: o.reqs });
  writeFileSync(path.join(dir, `${P}-ACCEPTANCE.md`), t);
}
