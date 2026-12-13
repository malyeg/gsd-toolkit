// board-page.ts — the one page gsdt-board serves. It reads /api/status (an array of
// `gsdt-list --json` objects, or { repo, path, error }) and draws one card per repo.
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
  header { display: flex; align-items: baseline; gap: 16px; padding: 18px 28px 6px; flex-wrap: wrap; }
  h1 { font-size: 20px; margin: 0; }
  .muted { color: var(--muted); }
  .small { font-size: 13px; }
  main { padding: 14px 28px 40px; }
  .banner { border-radius: 12px; padding: 12px 16px; margin-bottom: 18px; }
  .banner h2 { font-size: 15px; margin: 0; }
  .waiting { background: var(--you-bg); border: 1px solid color-mix(in srgb, var(--you) 35%, transparent); }
  .waiting h2 { color: var(--you); }
  .waiting.none { background: transparent; border: 1px dashed var(--line); }
  .waiting.none h2 { color: var(--muted); font-weight: 500; }
  .offline { background: var(--bad-bg); color: var(--bad); border: 1px solid color-mix(in srgb, var(--bad) 35%, transparent); }
  .wait-row { display: grid; grid-template-columns: minmax(200px, auto) 1fr auto; gap: 12px; padding: 6px 0; border-top: 1px solid color-mix(in srgb, var(--you) 18%, transparent); }
  .wait-row:first-of-type { border-top: 0; margin-top: 6px; }
  .said { font-style: italic; color: var(--muted); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 16px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .card h3 { margin: 0; font-size: 16px; display: flex; justify-content: space-between; gap: 8px; }
  .card.error { border-color: color-mix(in srgb, var(--bad) 45%, transparent); }
  .card.error .why { color: var(--bad); margin-top: 6px; }
  .bar { height: 6px; border-radius: 3px; background: var(--chip); overflow: hidden; margin: 8px 0 4px; display: flex; }
  .bar span { display: block; height: 100%; }
  .row { display: grid; grid-template-columns: 22px 44px 1fr auto; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--line); }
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
  .legend { display: flex; gap: 14px; align-items: center; font-size: 13px; color: var(--muted); }
  .legend span { display: inline-flex; gap: 6px; align-items: center; }
  @media (max-width: 700px) {
    header, main { padding-left: 14px; padding-right: 14px; }
    .wait-row { grid-template-columns: 1fr auto; } .wait-row .said { grid-column: 1 / -1; grid-row: 2; }
    .grid { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<header>
  <h1>GSD board</h1>
  <span class="muted small" id="when">loading…</span>
  <span class="legend"><span><i class="dot you"></i>your turn</span><span><i class="dot work"></i>working</span><span><i class="dot idle"></i>no activity confirmed</span></span>
</header>
<main>
  <div id="offline"></div>
  <section class="banner waiting none" id="waiting"><h2>Loading…</h2></section>
  <div class="grid" id="repos"></div>
</main>
<script>
const EVERY = 15000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const yours = (s) => s.state === 'waiting' || s.state === 'asking';
const dotOf = (ss) => ss.some(yours) ? 'you' : ss.some((s) => s.state === 'working' || s.state === 'background') ? 'work' : 'idle';
const STEP = { 'verify-work': 'test it', 'code-review': 'code review', 'ui-check': 'check pages', 'ui-look': 'look at pages', 'acceptance': 'owner test', 'ui-approve': 'your yes on pages', 'design-system': 'design system', 'ui-phase': 'screen spec', 'ui-decision': 'screens?', done: 'ready to land' };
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
let data = [];
let readAt = 0;

function drawWaiting() {
  const rows = [];
  for (const r of data) {
    if (r.error) continue;
    for (const p of r.phases) for (const s of p.sessions.filter(yours)) rows.push({ where: r.repo + ' · phase ' + p.n, s });
    for (const b of r.batches) for (const s of b.sessions.filter(yours)) rows.push({ where: r.repo + ' · ' + b.branch, s });
    for (const s of r.otherSessions.filter(yours)) rows.push({ where: r.repo + ' · ' + s.where, s });
  }
  const el = document.getElementById('waiting');
  el.className = 'banner waiting' + (rows.length ? '' : ' none');
  if (!rows.length) { el.innerHTML = '<h2>Nothing is waiting on you</h2>'; return; }
  el.innerHTML = '<h2>Waiting on you (' + rows.length + ')</h2>' + rows.map(({ where, s }) =>
    '<div class="wait-row"><b>' + esc(where) + ' <span class="who muted small">' + esc(nameOf(s)) + '</span></b><span class="said">' + esc(said(s)) + '</span><span class="muted small">' + ago(Date.now() - s.since) + '</span></div>').join('');
}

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
  const rows = live.map((p) => line(p, stepName(p.next ?? p.stage), '')).join('')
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
    + '<div class="bar"><span style="width:' + pct(done) + '%;background:var(--ok)"></span><span style="width:' + pct(live.length) + '%;background:var(--work)"></span></div>'
    + '<div class="muted small">' + facts.join(' · ') + '</div>'
    + (rows || '<div class="empty">Nothing in work.</div>')
    + (n ? '<details><summary>All ' + n + ' phases</summary><table>' + all + '</table></details>' : '')
    + '</article>';
}

function draw() {
  drawWaiting();
  const el = document.getElementById('repos');
  el.innerHTML = data.length ? data.map(card).join('') : '<div class="empty">No GSD repos known yet. gsdt-init, gsdt-start and gsdt-finish add the repo they run in; or start the board with a folder to look in: gsdt-board ~/projects</div>';
}

function tick() {
  document.getElementById('when').textContent = readAt ? 'updated ' + ago(Date.now() - readAt) + ' · refreshes every ' + EVERY / 1000 + ' s while this tab is in view' : 'loading…';
}

async function load() {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    data = await r.json();
    readAt = Date.now();
    document.getElementById('offline').innerHTML = '';
    draw();
  } catch (e) {
    document.getElementById('offline').innerHTML = '<div class="banner offline"><h2>The board stopped answering. Start it again in a terminal: gsdt-board</h2></div>';
  }
  tick();
}
load();
// a hidden tab asks for nothing: each refresh reads every repo
setInterval(() => { if (!document.hidden) load(); }, EVERY);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - readAt >= EVERY) load(); });
setInterval(tick, 5000);
</script>
</body>
</html>
`;
