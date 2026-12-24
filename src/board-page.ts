// board-page.ts — the one page gsdt-board serves. It reads the same status rows and
// attention queue as the CLI in a single request to /api/overview.
// Everything from the data is escaped before it goes into the page.

export const BOARD_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GSD board</title>
<style>
  :root {
    --bg: #f6f7f9; --card: #fff; --ink: #1d2330; --muted: #677085; --line: #e3e6ec;
    --you: #c2410c; --you-bg: #fff4ec; --work: #1d6fd6; --work-bg: #eaf2fd;
    --ok: #15803d; --idle: #9aa3b5; --chip: #eef0f4; --bad: #b91c1c; --bad-bg: #fdecec;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #14171d; --card: #1c2028; --ink: #e7eaf0; --muted: #9aa3b5; --line: #2c323d;
      --you: #fb923c; --you-bg: #2d1f14; --work: #60a5fa; --work-bg: #172436; --ok: #4ade80; --chip: #262b35;
      --bad: #f87171; --bad-bg: #2d1616; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--ink); }
  header, main { max-width: 1320px; margin: auto; padding-inline: clamp(16px,4vw,52px); }
  header, .section-head, .brand { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  header, .section-head { justify-content: space-between; }
  header { padding-block: 28px 18px; }
  .brand svg { color: var(--work); }
  #when { border-left: 1px solid var(--line); padding-left: 14px; }
  h2 { margin: 0; font-size: 16px; }
  .section-head { margin: 24px 0 12px; }
  #search, button { border: 1px solid var(--line); color: var(--ink); background: var(--card); font: inherit; border-radius: 7px; }
  #search { width: min(320px,100%); padding: 9px 14px; font-size: 14px; }
  button { font-size: 13px; padding: 6px 11px; cursor: pointer; white-space: nowrap; color: var(--work); font-weight: 500; }
  button:hover { background: var(--work-bg); }
  :focus-visible { outline: 2px solid var(--work); outline-offset: 2px; }
  .queue { border: 1px solid var(--line); border-radius: 12px; background: var(--card); }
  .task { display: grid; align-items: baseline; grid-template-columns: 130px minmax(150px,1fr) minmax(0,2fr); gap: 8px 16px; padding: 14px 18px; }
  .task + .task { border-top: 1px solid var(--line); }
  .task .label { font-size: 13px; color: var(--work); font-weight: 600; }
  .task .ready { color: var(--ok); }
  .task .error { color: var(--bad); }
  .task .disputed, .task .check { color: var(--you); }
  .action { grid-column: 2 / -1; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  code { font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; color: var(--muted); user-select: all; white-space: pre-wrap; }
  #followups details { padding: 0 18px 12px; }
  #followups summary { color: var(--work); }
  .task, .wait-row, .card, td { overflow-wrap: anywhere; min-width: 0; }
  h1 { font-size: 20px; margin: 0; }
  .muted { color: var(--muted); }
  .small { font-size: 13px; }
  main { padding-bottom: 40px; }
  .banner { border-radius: 12px; padding: 12px 16px; margin-bottom: 18px; }
  .banner h2 { font-size: 15px; margin: 0; }
  .waiting { background: var(--you-bg); border: 1px solid color-mix(in srgb, var(--you) 35%, transparent); }
  .waiting h2 { color: var(--you); }
  .waiting.none { background: transparent; border: 1px dashed var(--line); }
  .waiting.none h2 { color: var(--muted); font-weight: 500; }
  .offline { background: var(--bad-bg); color: var(--bad); border: 1px solid color-mix(in srgb, var(--bad) 35%, transparent); }
  .ask { background: var(--card); border: 1px solid color-mix(in srgb, var(--you) 45%, transparent); border-radius: 12px; padding: 16px 18px; margin-bottom: 14px; }
  .ask h3 { margin: 0 0 6px; font-size: 14px; color: var(--you); }
  .ask .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0 0 10px; }
  .ask legend { padding: 0; }
  .ask fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  .ask label.choice { display: grid; grid-template-columns: 20px minmax(0,1fr); gap: 8px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; margin-bottom: 8px; cursor: pointer; }
  .ask label.choice:has(input:checked) { border-color: var(--work); background: var(--work-bg); }
  .ask .rec { font-size: 12px; color: var(--ok); font-weight: 600; margin-left: 6px; }
  .ask .writes { color: var(--you); font-size: 13px; }
  .ask textarea { width: 100%; font: inherit; font-size: 14px; color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; min-height: 42px; resize: vertical; }
  .ask .foot { display: flex; align-items: center; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
  .ask .foot button { background: var(--work); border-color: var(--work); color: var(--card); padding: 8px 18px; }
  .ask .foot button:disabled { opacity: .5; cursor: default; }
  .ask .bad { color: var(--bad); }
  .wait-row { display: grid; grid-template-columns: minmax(200px, auto) 1fr auto; gap: 12px; padding: 6px 0; border-top: 1px solid color-mix(in srgb, var(--you) 18%, transparent); }
  .wait-row:first-of-type { border-top: 0; margin-top: 6px; }
  .said { font-style: italic; color: var(--muted); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%,370px), 1fr)); gap: 16px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .card h3 { margin: 0; font-size: 16px; display: flex; justify-content: space-between; gap: 8px; }
  .card.error { border-color: color-mix(in srgb, var(--bad) 45%, transparent); }
  .card.error .why { color: var(--bad); margin-top: 6px; }
  .bar { height: 6px; border-radius: 3px; background: var(--chip); overflow: hidden; margin: 8px 0 4px; display: flex; }
  .bar span { display: block; height: 100%; }
  .row { display: grid; grid-template-columns: 14px 44px minmax(0,1fr) auto; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--line); }
  .row .said { grid-column: 3 / -1; font-size: 13px; margin-top: -4px; }
  .said b { font-style: normal; font-weight: 600; color: var(--ink); }
  .said.you b { color: var(--you); }
  .who { font-weight: 400; }
  .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .dot.you { background: var(--you); } .dot.work { background: var(--work); } .dot.idle { border: 2px solid var(--idle); }
  .step { font-size: 12px; padding: 2px 8px; border-radius: 10px; background: var(--work-bg); color: var(--work); white-space: nowrap; }
  .step.verify { background: var(--you-bg); color: var(--you); }
  .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  details { margin-top: 8px; }
  summary { cursor: pointer; color: var(--muted); font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 6px; }
  td { padding: 3px 6px; border-top: 1px solid var(--line); vertical-align: top; }
  td.n { text-align: right; color: var(--muted); width: 40px; }
  .empty { color: var(--muted); font-size: 13px; padding: 8px 0; }
  .legend { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; font-size: 13px; color: var(--muted); }
  .legend span { display: inline-flex; gap: 6px; align-items: center; }
  @media (max-width: 700px) {
    header, main { padding-left: 14px; padding-right: 14px; }
    .wait-row { grid-template-columns: 1fr auto; } .wait-row .said { grid-column: 1 / -1; grid-row: 2; }
    .grid, .task { grid-template-columns: minmax(0,1fr); }
    .task { gap: 4px; padding: 14px; }
    .action { grid-column: 1; align-items: start; flex-direction: column; gap: 7px; margin-top: 5px; }
    #search { width: 100%; }
    .brand { gap: 8px; }
    #when { font-size: 12px; }
    .legend { gap: 8px; font-size: 12px; }
    .step { white-space: normal; max-width: 110px; }
    .title { white-space: normal; }
  }
</style>
</head>
<body>
<header>
  <div class="brand">
    <svg viewBox="0 0 32 32" width="30" height="30" fill="currentColor" aria-hidden="true"><rect x="1" y="3" width="8" height="26" rx="2"/><rect x="12" y="3" width="8" height="18" rx="2"/><rect x="23" y="3" width="8" height="11" rx="2"/></svg>
    <h1>GSD board</h1>
    <span class="muted small" id="when">loading…</span>
  </div>
  <input id="search" type="search" aria-label="Filter repositories by name, phase or session" placeholder="Find a repo, phase or session">
</header>
<main>
  <div id="offline" role="alert"></div>
  <section id="questions" aria-live="polite"></section>
  <section class="banner waiting none" id="waiting"><h2>Loading…</h2></section>
  <section id="followups"></section>
  <div class="section-head"><h2 id="count">Repositories</h2>
    <span class="legend"><span><i class="dot you"></i>your turn</span><span><i class="dot work"></i>working</span><span><i class="dot idle"></i>no activity confirmed</span></span>
  </div>
  <div class="grid" id="repos"></div>
</main>
<script>
const EVERY = 15000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const yours = (s) => s.state === 'waiting' || s.state === 'asking';
const dotOf = (ss) => ss.some(yours) ? 'you' : ss.some((s) => s.state === 'working' || s.state === 'background') ? 'work' : 'idle';
const STEP = { 'verify-work': 'test it', 'code-review': 'code review', 'ui-check': 'check pages', 'ui-look': 'look at pages', 'acceptance': 'owner test', 'ui-approve': 'your yes on pages', film: 'video', 'design-system': 'design system', 'ui-phase': 'screen spec', 'ui-decision': 'screens?', done: 'ready to land' };
const stepName = (s) => STEP[s] ?? s;
// the ticket tag (tk-<id>, from before 0.23.0) at the end of a title is not for reading
const clean = (t) => String(t ?? '').replace(/\\s+tk-[a-z0-9]+$/i, '');
const said = (s) => s.last || (s.state === 'asking' ? 'asks you something' : 'stopped');
const STATE = { waiting: 'your turn', asking: 'asks you', working: 'working', background: 'background work reported', idle: 'idle', unknown: 'activity unconfirmed' };
// how long a session has been in its state: "now", "5 min", "2 h", "3 d"
const dur = (ms) => { const m = Math.floor(Math.max(0, ms) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 2880 ? Math.floor(m / 60) + ' h' : Math.floor(m / 1440) + ' d'; };
// a Codex session says so (a Claude one, the default, does not)
const nameOf = (s) => (s.title || 'a session with no name') + (s.provider === 'codex' ? ' (Codex)' : '');
const sessLine = (s) => {
  const now = Date.now();
  const age = s.state === 'unknown' ? 'last activity ' + ago(now - s.updated) : dur(now - s.since);
  const recent = s.updated > s.since && s.state !== 'unknown' ? ' · last activity ' + ago(now - s.updated) : '';
  const summary = yours(s) || s.state === 'idle' && s.last ? ' — ' + esc(said(s)) : '';
  return '<span class="said' + (yours(s) ? ' you' : '') + '"><b>' + esc(nameOf(s)) + '</b> · ' + esc(STATE[s.state] ?? s.state) + ' · ' + age + recent + summary + '</span>';
};
const byId = (id) => document.getElementById(id);
let data = [], queue = [], asked = [], shownAsks = null;
// the secret of this start: only in the link that gsdt-board printed, never in what the server sends
let key = '';
try {
  key = (/^#key=([0-9a-f]{64})$/.exec(location.hash) ?? [])[1] ?? sessionStorage.getItem('gsdt-key') ?? '';
  if (key) sessionStorage.setItem('gsdt-key', key);
  if (location.hash) history.replaceState(null, '', location.pathname);
} catch { /* no storage: the key lives as long as the page */ }

// not elements.choice: with one option that is the button itself, and its value is there unpicked too
const picked = (f) => f.querySelector('input[name=choice]:checked')?.value ?? '';
function drawAsks() {
  const ids = asked.map((q) => q.id).join();
  if (ids === shownAsks) return; // drawn already: a refresh must not wipe what the owner is writing
  const kept = {};
  for (const f of document.querySelectorAll?.('form.ask') ?? []) kept[f.dataset.id] = { choice: picked(f), words: f.elements.words?.value ?? '' };
  shownAsks = ids;
  byId('questions').innerHTML = !asked.length ? '' : '<div class="section-head"><h2>Questions for you · ' + asked.length + '</h2></div>' + asked.map((q) => {
    const was = kept[q.id] ?? { choice: '', words: '' };
    return '<form class="ask" data-id="' + esc(q.id) + '"><h3>' + esc(q.project) + ' · phase ' + esc(q.phase) + ' · ' + ago(Date.now() - Date.parse(q.asked)) + '</h3>'
      + '<fieldset><legend class="text">' + esc(q.text) + (q.about.length ? '\\n' + q.about.map((a) => '• ' + esc(a)).join('\\n') : '') + '</legend>'
      + q.options.map((o, i) => '<label class="choice"><input type="radio" name="choice" value="' + (i + 1) + '"' + (was.choice === String(i + 1) ? ' checked' : '') + '><span><b>' + esc(o.label) + '</b>' + (i + 1 === q.recommended ? '<span class="rec">recommended</span>' : '')
        + '<br><span class="muted small">' + esc(o.effect) + (o.out.length ? ' · left out: ' + esc(o.out.join(', ')) : '') + '</span>' + (o.writes ? '<br><span class="writes">This writes down ' + esc(o.writes) + '</span>' : '') + '</span></label>').join('')
      + '<textarea name="words" rows="1" aria-label="Or answer in your own words" placeholder="Or answer in your own words">' + esc(was.words) + '</textarea></fieldset>'
      + '<div class="foot">' + (key ? '<button type="submit">Send answer</button><span class="small" role="status"></span>' : '<span class="small muted">To answer here, open the link that gsdt-board printed. Or in a terminal: <code>gsdt-foreman answer ' + esc(q.id) + ' 1</code></span>') + '</div></form>';
  }).join('');
}
document.addEventListener('submit', async (event) => {
  const f = event.target;
  if (!f.dataset.id) return;
  event.preventDefault();
  const say = f.querySelector('[role=status]'), button = f.querySelector('button'), words = f.elements.words.value.trim();
  const answer = words || picked(f);
  say.className = 'small bad';
  if (!answer) { say.textContent = 'Pick one, or write your answer.'; return; }
  if (words && picked(f)) { say.textContent = 'A choice and your own words: send only one. Empty the text, or say it all in the text.'; f.reset(); f.elements.words.value = words; return; }
  button.disabled = true;
  try {
    const r = await fetch('/api/answer', { method: 'POST', headers: { 'content-type': 'application/json', 'x-gsdt-key': key }, body: JSON.stringify({ id: f.dataset.id, answer }) });
    const got = await r.json();
    if (!r.ok) { say.textContent = got.why; button.disabled = r.status === 409; return; }
    say.className = 'small'; say.textContent = '✔ Saved: ' + got.words;
    asked = asked.filter((q) => q.id !== f.dataset.id);
    setTimeout(drawAsks, 1500);
  } catch { say.textContent = 'Not saved: the board does not answer. Try again.'; button.disabled = false; }
});
let readAt = 0, loading = false;
const expanded = new Set();

function drawWaiting(items) {
  const rows = items.filter(i => i.kind === 'question').map(i => ({ where: i.repo + ' · ' + i.where, s: i.session }));
  const el = document.getElementById('waiting');
  el.className = 'banner waiting' + (rows.length ? '' : ' none');
  if (!rows.length) { el.innerHTML = '<h2>' + (asked.length ? 'No session is waiting on you' : 'Nothing is waiting on you') + '</h2>'; return; }
  el.innerHTML = '<h2>Waiting on you (' + rows.length + ')</h2>' + rows.map(({ where, s }) =>
    '<div class="wait-row"><b>' + esc(where) + ' <span class="who muted small">' + esc(nameOf(s)) + '</span></b><span class="said">' + esc(said(s)) + '</span><span class="muted small">' + ago(Date.now() - s.since) + '</span></div>').join('');
}

function drawTasks(items) {
  const tasks = items.filter(i => i.kind !== 'question');
  const row = (i) => {
    const target = i.command || i.worktree || i.path;
    const type = i.command ? 'command' : 'path';
    const session = i.session ? ' · ' + nameOf(i.session) : '';
    return '<div class="task"><span class="label ' + esc(i.kind) + '">' + esc(i.label) + '</span>'
      + '<b>' + esc([i.repo, i.where].filter(Boolean).join(' · ')) + '</b><span>' + esc(i.detail + session) + '</span>'
      + '<div class="action"><code>' + esc(target) + '</code><button type="button" data-copy="' + type + '">Copy ' + type + '</button></div></div>';
  };
  const more = tasks.length > 4 ? '<details data-repo="more"' + (expanded.has('more') ? ' open' : '') + '><summary>Show ' + (tasks.length - 4) + ' more</summary>' + tasks.slice(4).map(row).join('') + '</details>' : '';
  byId('followups').innerHTML = tasks.length ? '<div class="section-head"><h2>Follow-ups · ' + tasks.length + '</h2></div><div class="queue">' + tasks.slice(0, 4).map(row).join('') + more + '</div>' : '';
}

document.addEventListener('click', async (event) => {
  const button = event.target;
  if (!button.dataset.copy) return;
  try {
    await navigator.clipboard.writeText(button.previousElementSibling.textContent);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Select text to copy';
  }
});
document.addEventListener('toggle', (event) => {
  const key = event.target.dataset.repo;
  if (key) event.target.open ? expanded.add(key) : expanded.delete(key);
}, true);

function card(r) {
  if (r.error) return '<article class="card error"><h3><span>' + esc(r.repo) + '</span></h3><div class="muted small">' + esc(r.path) + '</div><div class="why small">Could not read it: ' + esc(r.error) + '</div></article>';
  const n = r.phases.length, done = r.phases.filter((p) => p.stage === 'done').length;
  const live = r.phases.filter((p) => p.worktree);
  const verify = r.phases.filter((p) => p.stage === 'verify' && !p.worktree);
  const pct = (x) => n ? (100 * x / n).toFixed(1) : 0;
  const line = (p, step, cls) => {
    return '<div class="row"><i class="dot ' + dotOf(p.sessions) + '"></i><span class="muted">' + esc(p.n) + '</span><span class="title" title="' + esc(p.title) + '">' + esc(clean(p.title)) + '</span><span class="step ' + cls + '">' + esc(step) + '</span>'
      + p.sessions.map(sessLine).join('') + '</div>';
  };
  const rows = live.map((p) => line(p, p.next ? stepName(p.next) : p.stage === 'done' ? 'check worktree' : p.stage, '')).join('')
    + verify.map((p) => line(p, 'not marked done', 'verify')).join('')
    + r.batches.filter((b) => b.worktree).map((b) => '<div class="row"><i class="dot ' + dotOf(b.sessions) + '"></i><span class="muted">batch</span><span class="title">' + esc(b.branch) + '</span><span class="step">batch</span>' + b.sessions.map(sessLine).join('') + '</div>').join('')
    // the repo's sessions outside a phase or batch worktree (a planning session in the main checkout, side work): working ones too
    + r.otherSessions.map((s) => '<div class="row"><i class="dot ' + dotOf([s]) + '"></i><span class="muted">·</span><span class="title">' + esc(s.where) + '</span><span></span>' + sessLine(s) + '</div>').join('');
  const all = r.phases.map((p) => '<tr><td class="n">' + esc(p.n) + '</td><td>' + esc(clean(p.title)) + '</td><td>' + (p.plans.total ? p.plans.done + '/' + p.plans.total : '—') + '</td><td>' + esc(p.stage) + '</td></tr>').join('');
  const facts = [live.length + ' in work'];
  if (verify.length) facts.push(verify.length + ' not marked done');
  if (r.otherSessions.length) facts.push(r.otherSessions.length + (r.otherSessions.length === 1 ? ' other session' : ' other sessions'));
  if (r.todos.files) facts.push(r.todos.files + ' todos');
  return '<article class="card"><h3><span title="' + esc(r.path) + '">' + esc(r.repo) + (r.milestone ? ' <span class="muted small">' + esc(r.milestone) + '</span>' : '') + '</span><span class="muted small">' + done + '/' + n + ' done</span></h3>'
    + '<div class="bar"><span style="width:' + pct(done) + '%;background:var(--ok)"></span><span style="width:' + pct(live.filter(p => p.stage !== 'done').length) + '%;background:var(--work)"></span></div>'
    + '<div class="muted small">' + facts.join(' · ') + '</div>'
    + (rows || '<div class="empty">Nothing in work.</div>')
    + (n ? '<details data-repo="' + esc(r.path) + '"' + (expanded.has(r.path) ? ' open' : '') + '><summary>All ' + n + ' phases</summary><table>' + all + '</table></details>' : '')
    + '</article>';
}

function matches(r, query) {
  if (!query) return true;
  const hit = (s) => String(s ?? '').toLowerCase().includes(query);
  const session = (s) => [s.title, s.provider, s.where, s.last].some(hit);
  if ([r.repo, r.path, r.error].some(hit)) return true;
  if (r.error) return false;
  return [...r.phases, ...r.batches].some(p => [p.title, p.branch, p.worktree, p.next, p.n && 'phase ' + p.n].some(hit) || p.sessions.some(session))
    || r.otherSessions.some(session);
}
function draw() {
  const query = (byId('search').value || '').trim().toLowerCase();
  const visible = data.filter(r => matches(r, query));
  const paths = new Set(visible.map(r => r.path));
  const items = queue.filter(i => paths.has(i.path));
  drawWaiting(items);
  drawTasks(items);
  byId('count').textContent = 'Repositories · ' + visible.length + (query ? ' of ' + data.length : '');
  byId('repos').innerHTML = visible.length ? visible.map(card).join('')
    : '<div class="empty">' + (query ? 'No matching repositories. Try a different name.' : 'No GSD repos known yet. Run gsdt-init in a repo or try gsdt-board ~/projects.') + '</div>';
}
document.addEventListener('input', draw);

function tick() {
  document.getElementById('when').textContent = readAt ? 'updated ' + ago(Date.now() - readAt) + ' · auto-refresh 15s' : 'loading…';
}

async function load() {
  if (document.hidden || loading) return;
  loading = true;
  try {
    const r = await fetch('/api/overview', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const result = await r.json();
    data = result.repos;
    queue = result.attention;
    asked = result.questions ?? [];
    drawAsks();
    readAt = Date.now();
    document.getElementById('offline').innerHTML = '';
    draw();
  } catch (e) {
    document.getElementById('offline').innerHTML = '<div class="banner offline"><h2>The board stopped answering. Start it again in a terminal: gsdt-board</h2></div>';
  } finally {
    loading = false;
  }
  tick();
}
load();
// a hidden tab asks for nothing: each refresh reads every repo
setInterval(load, EVERY);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - readAt >= EVERY) load(); });
setInterval(tick, 5000);
</script>
</body>
</html>
`;
