// gsdt-foreman end to end with a stub `claude` and a stub `codex` (never a real one): docs/plan-foreman-part1.md.
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { procOf } from '../../src/ai-run.ts';
import { reviewPrompt, saveReview } from '../../src/foreman-review.ts';
import { reviewRunDirectory } from '../../src/review-recovery.ts';
import { renderGroups } from '../../src/plan-groups.ts';
import type { Group } from '../../src/plan-groups.ts';
import { leftAs } from '../../src/foreman-job.ts';
import { leftText, openAsks } from '../../src/foreman-open.ts';
import { plansHash } from '../../src/common.ts';
import { aboutHash, saveQuestions, sets } from '../../src/questions.ts';
import { readWriter, takeWriter } from '../../src/writer-lock.ts';
import { handInReview } from '../../src/commands/reqs.ts';
import { uiCodeState } from '../../src/ui.ts';
import { uiFixCheck, uiFixLook } from './ui-fixture.ts';
import { WIN } from '../../src/spawn.ts';

const PKG = path.resolve(import.meta.dirname, '../..');
const skip = process.platform === 'win32' ? 'the foreman refuses on Windows' : false;

// The stub answers by what the prompt asks, and writes down each call. `stub.json` next to it changes its ways.
const CLAUDE = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),{execSync}=require('child_process');const here=path.dirname(fs.realpathSync(process.argv[1]));
const wf=here+'/ways.json',ways=fs.existsSync(wf)?JSON.parse(fs.readFileSync(wf,'utf8')):{};
const way=k=>{const w=ways[k]??'';if(w!==''&&!w.endsWith('!')){delete ways[k];fs.writeFileSync(wf,JSON.stringify(ways))}return w.replace('!','')};
if(process.argv[2]==='auth'){console.log(JSON.stringify({loggedIn:true,authMethod:ways.auth??'claude.ai'}));process.exit(0)}
const ask=fs.readFileSync(0,'utf8'),pd='.planning/phases/01-x/',say=o=>console.log(JSON.stringify(o));
const kind=/gsdt-foreman probe: (\\S+)/.exec(ask)?'probe':/gsdt-foreman job: (\\w+)/.exec(ask)?.[1]??'?';
fs.appendFileSync(here+'/calls',JSON.stringify({kind,ask,env:Object.keys(process.env)})+'\\n');
const git=c=>execSync('git -c user.name=t -c user.email=t@example.invalid '+c,{stdio:'ignore'});
let out={result:'moved_on',said:'done',questions:[]};const w=way(kind);
const ANY={text:'Which colour?',options:[{label:'Red',effect:'red'},{label:'Blue',effect:'blue'}],recommended:1};
if(w==='limit'){say({type:'rate_limit_event',rate_limit_info:{status:'rejected',resetsAt:Math.floor(Date.now()/1000)+3}});say({type:'result',is_error:true,result:"You've hit your weekly limit",total_cost_usd:0});process.exit(1)}
if(w==='hang'){fs.writeFileSync('half.txt','half');setInterval(()=>{},1000);return}
if(w==='blocked'){say({type:'result',is_error:false,structured_output:{result:'blocked',said:'no browser in here',questions:[]}});process.exit(0)}
if(w==='check'){fs.writeFileSync('checked.txt',require('child_process').spawnSync(process.execPath,[${JSON.stringify(PKG)}+'/src/launch.mjs','foreman','check','one two'],{encoding:'utf8'}).stdout)}
if(w==='nothing'){say({type:'result',is_error:false,structured_output:{result:'moved_on',said:'all good',questions:[]}});process.exit(0)}
if(w==='round'){say({type:'result',is_error:false,structured_output:{result:'question',said:'q',questions:[{text:'One more round?',options:[{label:'Keep editing',effect:'one more try',records:'repair_round'},{label:'No',effect:'it stays'}],recommended:1},{...ANY,text:'Who tries the phone?',findings:['C9 | T1']}]},total_cost_usd:0.1});process.exit(0)}
if(w==='addplan'){fs.writeFileSync(pd+'01-02-PLAN.md','---\\nphase: 01\\nplan: 02\\ngap_closure: true     # Flag for tracking\\n---\\n# gap\\n');git('add .');git('commit -qm gap')}
if(w==='askhang'){say({type:'result',is_error:false,structured_output:{result:'question',said:'q',questions:[ANY]},total_cost_usd:0.1});fs.writeFileSync(here+'/hangs','1');setInterval(()=>{},1000);return}
if(w==='toofar'){fs.writeFileSync(pd+'01-UI-AGREED.md','by: me\\n')}
if(w==='decline'){fs.writeFileSync(pd+'01-FINDINGS.md','# Findings\\n\\n## Plan review \u2014 a986f5c\\n- plan F1: declined \u2014 owner: "leave it"\\n');git('add .planning');git('commit -qm findings')}
if(w==='lower'){const b=pd+'01-BRIEFING.md';fs.writeFileSync(b,fs.readFileSync(b,'utf8').replace('level: full','level: targeted'));git('commit -qam lower')}
if(w==='nobrief'){git('rm -q '+pd+'01-BRIEFING.md');git('commit -qm nobrief')}
if(w==='spec'){fs.writeFileSync(pd+'01-SPEC.md','# mine\\n');git('add .planning');git('commit -qm spec')}
if(w==='folder'){fs.mkdirSync('.planning/phases/01-a',{recursive:true});fs.writeFileSync('.planning/phases/01-a/x.md','x')}
if(w==='question'||w==='toofar'){say({type:'result',is_error:false,structured_output:{result:'question',said:'q',questions:[ANY]},total_cost_usd:0.1});process.exit(0)}
if(w==='approve'){fs.writeFileSync(pd+'01-UI-APPROVAL.md','approved: yes\\nby: the owner\\n')}
if(w==='push'){git('commit -q --allow-empty -m sneaky');git('push -q origin HEAD:main')}
if(w==='branch'){git('commit -q --allow-empty -m sneaky');git('branch -f other HEAD')}
if(w==='source'){fs.writeFileSync('early.txt','x');git('add early.txt');git('commit -qm early')}
if(w==='env'){fs.mkdirSync('app',{recursive:true});fs.writeFileSync('app/.env.development.local','A=1')}
if(w==='managed'){fs.mkdirSync(process.env.HOME+'/.claude',{recursive:true});fs.writeFileSync(process.env.HOME+'/.claude/remote-settings.json','{"sandbox":{}}')}
if(w==='rewind')execSync('git --git-dir='+here+'/../remote.git update-ref refs/heads/main refs/heads/main~1');
if(w==='plans')fs.appendFileSync(pd+'01-01-PLAN.md','\\nchanged before the yes\\n');
if(kind==='probe'){const t=fs.readFileSync(/gsdt-foreman probe: (\\S+)/.exec(ask)[1],'utf8');
 const lines=[...t.matchAll(/echo "(gsdt-probe \\S+ (work|wall):\\S+)=ok"/g)].map(m=>m[1]+(m[2]==='work'||w==='leak'?'=ok':'=refused'));
 say({type:'user',message:{content:[{type:'tool_result',content:lines.join('\\n')}]}})}
if(kind==='prepare')out={result:'question',said:'one real finding',questions:[{text:'Fold the real finding in?',options:[{label:'Yes',effect:'the plan gets a test'},{label:'No',effect:'it stays'}],recommended:1}]};
if(kind==='prepare'&&/--findings/.test(ask)&&w!=='forgets')Object.assign(out.questions[0],{findings:['F1'],options:[{label:'Yes',effect:'the plan gets a test'},{label:'No',effect:'it stays',leaves_out:['F1']}]});
const full=/gsdt-foreman job: ([\\w-]+)/.exec(ask)?.[1]??'',f=x=>pd+'01-'+x,has=x=>fs.existsSync(f(x)),put=(x,t)=>{fs.mkdirSync(pd,{recursive:true});fs.writeFileSync(f(x),t)},done=()=>{git('add .planning');git('commit -qm '+full)};
const told=/Answers of the owner/.test(ask),q=(...questions)=>{out={result:'question',said:'q',questions}};
if(full==='study'){put('BRIEFING.md','level: targeted\\n\\n## The ask\\n\\nx\\n');done()}
if(full==='draft'){put('REQS-DRAFT.md','# Requirements\\n\\n1. **Hold**: held.\\n');done()}
if(full==='gap-review'){fs.appendFileSync(f('GAP-REVIEW.md'),'\\n## Answers\\n\\n- G1: real - fixed\\n');fs.appendFileSync(f('REQS-DRAFT.md'),'2. fixed (G1)\\n');done()}
if(full==='approve'){
 if(!has('REQS-SHEET.md')){put('REQS-SHEET.md','# What you agree to\\n\\n'+(ways.sheet??'')+'## Your answers\\n\\n');done();q({...ANY,text:'Which colour?'},{...ANY,text:'Which size?'})}
 else if(/make it green/.test(ask)){fs.appendFileSync(f('REQS-DRAFT.md'),'4. green\\n');done()}
 else{put('REQS-SHEET.md','# What you agree to\\n\\n'+(ways.sheet??'')+'## Your answers\\n\\n1 and 1, the owner\\n');fs.appendFileSync(f('REQS-DRAFT.md'),'3. red\\n');done()}}
if(full==='discuss'){if(!told||!/Which day/.test(ask))q({...ANY,text:'Which day?'},{...ANY,text:'Which hour?'});else{put('CONTEXT.md','# decided\\n');done()}}
if(full==='keep'){put('DOMAIN.md','nothing: no lasting fact\\n');done()}
if(full==='ui-decision')q({text:'Does it have screens?',options:[{label:'Yes',effect:'screens',records:'screens_yes'},{label:'No',effect:'none',records:'screens_no'}],recommended:2});
if(full==='plan'){put('01-PLAN.md','---\\nphase: 01\\nplan: 01\\n---\\n# plan\\n');done()}
if(kind==='replan'){fs.appendFileSync(pd+'01-01-PLAN.md','\\nchanged after the review\\n');git('commit -qam replan')}
if(kind==='replan'&&w==='deviate'){const h=/^spec: (\\w+)/m.exec(fs.readFileSync(f('UI-AGREED.md'),'utf8'))[1];fs.writeFileSync(pd+'01-01-PLAN.md',fs.readFileSync(pd+'01-01-PLAN.md','utf8').replace(/^---\\n/,'---\\nui_deviation_from: '+h+'\\n'));git('commit -qam deviate')}
if(full==='ui-agree'){const s=fs.readFileSync(f('UI-SPEC.md'),'utf8');if(!/waits/.test(s)){fs.writeFileSync(f('UI-SPEC.md'),s+'Save waits\\n');if(way('screens')==='plans')fs.appendFileSync(pd+'01-01-PLAN.md','\\nmended by hand\\n');git('commit -qam reconcile')}
 q({text:'Do you agree that Save waits?',options:[{label:'Yes',effect:'agreed',records:'screens_agreed'},{label:'No',effect:'say what'}],recommended:1})}
if(w.startsWith('run:'))eval(fs.readFileSync(here+'/'+w.slice(4)+'.js','utf8'));
if(kind==='execute'){fs.writeFileSync('built.txt','x');fs.writeFileSync(pd+'01-01-SUMMARY.md','---\\nphase: 01\\nplan: 01\\n---\\ndone\\n');git('add .');git('commit -qm build')}
say({type:'result',subtype:'success',is_error:false,session_id:'s',total_cost_usd:0.5,structured_output:out,result:''});
`;
const CODEX = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),a=process.argv,here=path.dirname(fs.realpathSync(a[1]));
if(a[2]==='login'){console.log('Logged in using ChatGPT');process.exit(0)}
if(a[2]==='sandbox'){const f=a.at(-1);if(/secret|\\.env/.test(f))process.exit(1);process.stdout.write(fs.readFileSync(f));process.exit(0)}
const ask=fs.readFileSync(0,'utf8');fs.appendFileSync(here+'/calls',JSON.stringify({kind:'codex',ask})+'\\n');
const wf=here+'/codex-limit';if(fs.existsSync(wf)){const how=fs.readFileSync(wf,'utf8');fs.rmSync(wf);const t="You've hit your usage limit. Try again in 2 seconds.";if(how!=='quiet')console.log(t);if(how!=='exit')fs.writeFileSync(a[a.indexOf('-o')+1],t);process.exit(how==='exit'?1:0)}
if(/## B\\. Findings|A\\. Checklist/.test(ask)){let t='## A. Checklist\\n\\n';for(let n=1;n<=10;n++)t+=n+'. checked \u2014 '+(n===4?'found: G1':'nothing missing')+'\\n';fs.writeFileSync(a[a.indexOf('-o')+1],t+'\\n## B. Findings\\n\\n### G1 \u2014 high \u2014 nothing says when it ends\\n\\nAn example.\\n');process.exit(0)}
if(fs.existsSync(here+'/review.md')){fs.writeFileSync(a[a.indexOf('-o')+1],fs.readFileSync(here+'/review.md','utf8'));process.exit(0)}
fs.writeFileSync(a[a.indexOf('-o')+1],[...ask.matchAll(/^- (\\d\\S*-\\d+)$/gm)].map(m=>'## '+m[1]+'\\n\\nHIGH: no test\\n').join('\\n'));
`;

type World = { root: string; wt: string; env: NodeJS.ProcessEnv; git: (cwd: string, ...a: string[]) => string; run: (...a: string[]) => Promise<{ rc: number | null; out: string; err: string }>; start: (...a: string[]) => ChildProcess; ways: (o: Record<string, string>) => void; /** what the stub does in its next job: a way that runs this script (put, done and q are there) */ does: (name: string, js: string) => string; conf: (l: string) => void; plan: () => string; state: () => string; calls: () => { kind: string; ask: string; env: string[] }[]; end: () => void };
function world(): World {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-foreman-')));
  const main = `${root}/main`, wt = `${root}/phase-1-x`, bin = `${root}/bin`, pd = `${main}/.planning/phases/01-x`;
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, XDG_CONFIG_HOME: `${root}/config`, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ANTHROPIC_API_KEY: 'must-not-reach-a-job', PWD: '' };
  for (const k of Object.keys(env)) if (/^(CLAUDE|CODEX|GSDT_|GSD_)/.test(k)) delete env[k];
  env.GSDT_NO_POPUP = '1';
  const git = (cwd: string, ...a: string[]): string => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${a.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  mkdirSync(pd, { recursive: true });
  mkdirSync(bin);
  for (const [n, t] of [['claude', CLAUDE], ['codex', CODEX]] as const) {
    writeFileSync(`${bin}/${n}`, t);
    chmodSync(`${bin}/${n}`, 0o755);
  }
  writeFileSync(`${main}/.gitignore`, '.env\n');
  writeFileSync(`${main}/.gsd.conf`, 'base = main\nproviders = claude\nreview_provider = codex\ninstall = none\nforeman_until = execute\n');
  writeFileSync(`${main}/.planning/ROADMAP.md`, '# Roadmap\n\n- [ ] **Phase 1: X**\n\n### Phase 1: X\n\n**Goal:** x\n');
  writeFileSync(`${main}/.planning/config.json`, '{"workflow":{"tdd_mode":true}}\n');
  writeFileSync(`${pd}/01-CONTEXT.md`, '# decided\n');
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: no\nby: test\n');
  writeFileSync(`${pd}/01-01-PLAN.md`, '---\nphase: 01\nplan: 01\n---\n# plan\n');
  git(root, 'init', '-q', '--bare', 'remote.git');
  git(root, 'init', '-q', '-b', 'main', 'main');
  for (const c of [['config', 'user.name', 't'], ['config', 'user.email', 't@example.invalid'], ['add', '.'], ['commit', '-qm', 'init'], ['remote', 'add', 'origin', `${root}/remote.git`], ['push', '-q', 'origin', 'main'], ['worktree', 'add', '-q', '-b', 'phase-1-x', wt]]) git(main, ...c);
  writeFileSync(`${wt}/.env`, 'TOKEN=secret\n');
  return {
    root, wt, env, git,
    start: (...a) => spawn(process.execPath, [`${PKG}/src/launch.mjs`, 'foreman', ...a], { cwd: wt, env, stdio: ['ignore', 'pipe', 'pipe'] }),
    run: (...a) => new Promise((done) => {
      const c = spawn(process.execPath, [`${PKG}/src/launch.mjs`, 'foreman', ...a], { cwd: wt, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 });
      let out = '', err = '';
      c.stdout.on('data', (d) => { out += d; });
      c.stderr.on('data', (d) => { err += d; });
      c.on('close', (rc) => done({ rc, out, err }));
    }),
    ways: (o) => writeFileSync(`${bin}/ways.json`, JSON.stringify(o)),
    does: (name, js) => { writeFileSync(`${bin}/${name}.js`, js); return `run:${name}`; },
    conf: (l) => { writeFileSync(`${main}/.gsd.conf`, `${readFileSync(`${main}/.gsd.conf`, 'utf8')}${l}\n`); },
    plan: () => readFileSync(`${wt}/.planning/phases/01-x/01-01-PLAN.md`, 'utf8'),
    state: () => { const f = `${root}/config/gsd/foreman`; return `${f}/${readdirSync(f)[0]}/phase-1`; },
    calls: () => {
      try {
        return readFileSync(`${bin}/calls`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    },
    // a test that failed halfway may leave a hanging stub: all of them carry this folder's name in their command
    end: () => { spawnSync('pkill', ['-9', '-f', root]); rmSync(root, { recursive: true, force: true }); },
  };
}

describe('gsdt-foreman', { concurrency: Math.min(8, availableParallelism() + 1) }, () => {
test('a planned phase: review, the question, the owner answers, replan, execute, stop', { skip }, async () => {
  const w = world();
  try {
    const base = w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main');
    // --no-wait: with a question open it ends (exit 3) instead of waiting in the window
    const one = await w.run('1', '--no-wait');
    assert.equal(one.rc, 3, one.out + one.err);
    assert.match(one.out, /for a fake project only/);
    assert.match((await w.run('--help')).out, /FOR A FAKE PROJECT ONLY/);
    assert.deepEqual(w.calls().map((c) => c.kind), ['probe', 'codex', 'prepare']);
    const id = /gsdt-foreman answer (\S+)/.exec(one.out)?.[1] ?? '';
    assert.match((await w.run('questions')).out, new RegExp(`${id}[\\s\\S]*Fold the real finding in\\?`));
    assert.equal((await w.run('1', '--no-wait')).rc, 3, 'started again: the same question');
    assert.deepEqual(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.kind), ['codex', 'prepare'], 'nothing was asked or reviewed twice');
    assert.equal((await w.run('answer', id, '1')).rc, 0);
    const two = await w.run('1', '--no-wait');
    assert.equal(two.rc, 0, two.out + two.err);
    assert.deepEqual(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.kind), ['codex', 'prepare', 'replan', 'execute']);
    assert.match(w.calls().find((c) => c.kind === 'replan')?.ask ?? '', new RegExp(`${id}[\\s\\S]*Yes`), 'the answer goes to the job with its id');
    assert.match(w.calls().find((c) => c.kind === 'execute')?.ask ?? '', /Read tool is for this worktree only[^\n]*with cat in Bash/);
    assert.ok(w.calls().filter((c) => c.kind !== 'codex').every((c) => !c.env.includes('ANTHROPIC_API_KEY')));
    assert.equal(readFileSync(`${w.wt}/built.txt`, 'utf8'), 'x');
    assert.equal(w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main'), base);
    assert.match(two.out, /waited for you/);
  } finally {
    w.end();
  }
});

const ID = /gsdt-foreman answer (\S+)/;
/** up to the question about the review, answered with yes */
const answered = async (w: World): Promise<string> => {
  const r = await w.run('1', '--no-wait');
  const id = ID.exec(r.out)?.[1] ?? '';
  assert.notEqual(id, '', r.out + r.err);
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  return id;
};
const kinds = (w: World): string[] => w.calls().map((c) => c.kind).filter((k) => k !== 'probe');
const until = async (what: () => boolean, ms = 20_000): Promise<void> => {
  for (const end = Date.now() + ms; !what(); await new Promise((r) => setTimeout(r, 50))) assert.ok(Date.now() < end, 'waited too long');
};
const it = (name: string, f: (w: World) => Promise<void>): void => {
  test(name, { skip }, async () => {
    const w = world();
    try {
      await f(w);
    } finally {
      w.end();
    }
  });
};

/** the phase before its first step: the knowledge base is there, nothing of the phase is */
const early = (w: World): string => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  for (const f of ['01-CONTEXT.md', '01-SCREENS.md', '01-01-PLAN.md']) rmSync(`${pd}/${f}`);
  mkdirSync(`${w.wt}/.planning/domain`, { recursive: true });
  writeFileSync(`${w.wt}/.planning/domain/INDEX.md`, '# Index\n');
  writeFileSync(`${pd}/01-BRIEF.md`, '# X\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'a phase that starts');
  return pd;
};
const allIds = (out: string): string[] => [...new Set([...out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string))];

/** up to the question about the requirements: its output and its id. `line` = what the job writes into the sheet about screens */
async function askedReqs(w: World, line: string): Promise<{ pd: string; out: string; id: string }> {
  const pd = early(w);
  w.ways({ sheet: line });
  for (const id of allIds((await w.run('1', '--no-wait')).out)) await w.run('answer', id, '1');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  return { pd, out: r.out, id: allIds(r.out)[0] as string };
}
const YES_SCREENS = 'Screens: yes — the brief: "a page where a person changes their name"\n\n';
/** the five lines of the sheet, each "no", but those given here */
const five = (yes: Record<string, string> = {}): string => `${['Payments', 'Sign-in or rights', 'Private data', 'Deleting or moving stored data', 'Messages to real people'].map((k) => `${k}: ${yes[k] === undefined ? 'no — the brief names nothing of it' : `yes — ${yes[k]}`}`).join('\n')}\n\n`;
const approval = (pd: string): string => readFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'utf8');

it('the level: the question of the requirements says it, and a yes writes it into the approval', async (w) => {
  const { pd, out, id } = await askedReqs(w, five());
  assert.match(out, /How careful: brave — all five lines of the sheet say no\./);
  assert.match(out, /\n\s*Payments: no — the brief names nothing of it\n[\s\S]*\n\s*Messages to real people: no — the brief names nothing of it\n/, 'the owner sees why each is a no');
  assert.match(out, /1\. Yes \(recommended\)[^\n]*\n[^\n]*\n\s+2\. Yes, but careful: [\s\S]*3\. Stop here/);
  await w.run('answer', id, '1');
  w.ways({ discuss: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(approval(pd), /^level: brave — all five lines of the sheet say no$/m, r.out + r.err);
  writeFileSync(`${pd}/01-SPEC.md`, `${readFileSync(`${pd}/01-SPEC.md`, 'utf8')}\nThe user now pays by card.\n`);
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'the requirements changed');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /changed after your yes[\s\S]*How careful: careful — the requirements changed after the five lines were written\.[\s\S]*2\. Yes, but brave: /, two.err);
});

it('the level: "Yes, but careful" writes careful; a sheet with a yes offers brave', async (w) => {
  const { pd, out, id } = await askedReqs(w, five({ Payments: '"a card is charged"' }));
  assert.match(out, /How careful: careful — Payments: yes — "a card is charged"\./);
  assert.match(out, /2\. Yes, but brave: /);
  await w.run('answer', id, '2');
  w.ways({ discuss: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(approval(pd), /^level: brave — the owner chose it\nknown: Payments$/m, r.out + r.err);
});

/** a phase whose yes to the requirements said brave; `files` = what its plan names */
const brave = (w: World, files = 'app.js', known = '-'): string => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, `level: brave — all five lines of the sheet say no\nknown: ${known}\n`);
  writeFileSync(`${pd}/01-01-PLAN.md`, `---\nphase: 01\nplan: 01\nfiles_modified: [${files}]\n---\n# plan\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'brave');
  return pd;
};

// ── brave: routine findings ─────────────────────────────────────────────────
const THREE = '## 01-01\n\n- HIGH: no test for zero\n- LOW: a retry is missing\n- LOW: a name is odd\n';
type V = Record<string, unknown>;
const verdict = (finding: string, more: V = {}): V => ({ finding, verdict: 'real', reason: `looked at ${finding}`, adds: false, changes: false, sure: true, ...more });
/** a brave phase whose review has three findings, and a job that judges them as given: one question for each */
function judged(w: World, verdicts: V[], level = brave, more: Record<string, string> = {}): string {
  const pd = level(w);
  writeFileSync(`${w.root}/bin/review.md`, THREE);
  const qs = ['F1', 'F2', 'F3'].map((id, i) => ({ text: `What about ${id}?`, findings: [id], recommended: ((verdicts[i]?.verdict === 'wrong' || verdicts[i]?.adds === true) ? 2 : 1), options: [{ label: 'Mend it', effect: `the plan handles ${id}` }, { label: 'Leave it', effect: `${id} stays`, leaves_out: [id] }] }));
  w.ways({ prepare: w.does('judge', `out={result:'question',said:'judged',questions:${JSON.stringify(qs)},verdicts:${JSON.stringify(verdicts)}}`), ...more });
  return pd;
}
const askOf = (w: World, kind: string): string => w.calls().find((c) => c.kind === kind)?.ask ?? '';
const ROUTINE = [verdict('F1'), verdict('F2', { verdict: 'wrong' }), verdict('F3', { verdict: 'partly', adds: true })];

it('brave with nothing left to ask goes on to the build, and nothing is written as the owner\'s word', async (w) => {
  judged(w, ROUTINE);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.doesNotMatch(r.out, /gsdt-foreman answer/);
  assert.deepEqual(kinds(w), ['codex', 'prepare', 'replan', 'execute']);
  assert.match(askOf(w, 'prepare'), /F1[^\n]*no test for zero[\s\S]*"verdicts"/);
  const replan = askOf(w, 'replan');
  assert.match(replan, /settled by the foreman[\s\S]*F1: mend it[\s\S]*F2: [^\n]*wrong[\s\S]*F3: not mended now/);
  assert.doesNotMatch(replan, /The owner's answer|\(owner: |has seen the checked findings/);
});

it('brave: what needs the owner is asked, and only that; the answer and what the foreman settled both reach the replan', async (w) => {
  judged(w, [verdict('F1', { verdict: 'partly', adds: true }), verdict('F2'), verdict('F3', { sure: false })]);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err); // F1 is HIGH: a serious one is not put to the end
  assert.match(r.out, /What about F1\?[\s\S]*What about F3\?/);
  assert.doesNotMatch(r.out, /What about F2|F2:/);
  for (const id of allIds(r.out)) await w.run('answer', id, '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(askOf(w, 'replan'), /The owner's answer: Mend it\n\s+About F1 \([^\n]*no test for zero[^\n]*\)\n\s+The choice: Mend it \(the plan handles F1\)[\s\S]*About F3 \([^\n]*a name is odd[\s\S]*settled by the foreman[\s\S]*F2: mend it/);
});

it('a phase that turns careful between the questions and the replan asks about every finding, once', async (w) => {
  judged(w, [verdict('F1', { sure: false }), verdict('F2'), verdict('F3')]);
  const one = await w.run('1', '--no-wait');
  assert.equal(allIds(one.out).length, 1, one.out + one.err);
  mkdirSync(`${w.wt}/db/migrations`, { recursive: true });
  writeFileSync(`${w.wt}/db/migrations/1.js`, 'x');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'a migration by hand');
  judged(w, [verdict('F1'), verdict('F2'), verdict('F3')], () => `${w.wt}/.planning/phases/01-x`); // the job asks its three again
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(allIds(two.out).length, 3, two.out);
  assert.equal(kinds(w).filter((k) => k === 'prepare').length, 2);
  for (const id of allIds(two.out)) await w.run('answer', id, '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.doesNotMatch(askOf(w, 'replan'), /settled by the foreman/);
});

it('brave: a review that code cannot read is asked whole, whatever the job judges', async (w) => {
  const v = verdict('F1', { verdict: 'wrong' });
  judged(w, [v]);
  writeFileSync(`${w.root}/bin/review.md`, '## 01-01\n\nIt breaks when the price is zero, and that blocks the release.\n');
  const q = { text: 'What about F1?', findings: ['F1'], recommended: 2, options: [{ label: 'Mend it', effect: 'the plan handles it' }, { label: 'Leave it', effect: 'it stays', leaves_out: ['F1'] }] };
  w.ways({ prepare: w.does('judge', `out={result:'question',said:'judged',questions:${JSON.stringify([q])},verdicts:${JSON.stringify([v])}}`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /What about F1\?/);
});

it('brave: a finding that the job gives no verdict for is asked', async (w) => {
  judged(w, [verdict('F1'), verdict('F3')]);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(allIds(r.out).length, 1);
  assert.match(r.out, /What about F2\?/);
});

it('careful, and a phase with no level, ask as before: the job is asked for no verdicts and its verdicts count for nothing', async (w) => {
  const careful = (x: World): string => { const pd = brave(x); writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'level: careful — payments\n'); x.git(x.wt, 'commit', '-qam', 'careful'); return pd; };
  judged(w, ROUTINE, careful);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(allIds(r.out).length, 3);
  assert.doesNotMatch(askOf(w, 'prepare'), /verdicts/);
});

/** a phase that waits for its plan; `add` writes into the phase folder */
function unplanned(w: World, add: (pd: string) => void): void {
  const pd = `${w.wt}/.planning/phases/01-x`;
  w.git(w.wt, 'rm', '-q', '.planning/phases/01-x/01-01-PLAN.md');
  add(pd);
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'before the plan');
}
const specOf = (n: number) => (pd: string): void => writeFileSync(`${pd}/01-SPEC.md`, `# Spec\n\n## Examples\n\n${Array.from({ length: n }, (_x, i) => `- EX-${i + 1}: Ada takes ${i + 1} off 200.00 and sees ${199 - i}.00 — not: 200.00`).join('\n')}\n`);
const paid = (w: World): string[] => kinds(w).filter((k) => k !== 'probe');

it('a phase that gsdt-plan would plan in groups stops before the plan is paid, and says what to do instead', async (w) => {
  w.conf('planner = gsdt');
  unplanned(w, specOf(150));
  const r = await w.run('1', '--no-wait');
  assert.notEqual(r.rc, 0);
  assert.match(r.out + r.err, /This phase has 150 promises\. From 150 on gsdt-plan plans a phase in groups, and the foreman cannot review one yet\. You can plan and review it yourself \(gsdt-plan 1, then follow gsdt-flow-next 1\) and start me again when that says step=execute, or first move a part into a phase of its own with gsdt-start --insert 1\./);
  assert.deepEqual(paid(w), []);
});

it('one promise fewer: planned as ever', async (w) => {
  w.conf('planner = gsdt');
  unplanned(w, specOf(149));
  await w.run('1', '--no-wait');
  assert.ok(paid(w).length > 0, 'gsdt-plan asked the AI');
});

it('a phase planned in groups by hand stops before the review', async (w) => {
  w.conf('planner = gsdt');
  const g = (nr: number, plan: string): Group => ({ nr, title: `Part ${nr}`, delivers: 'A part.', uses: [], creates: [], pages: [], ids: [`EX-${nr}`], plans: [plan] });
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  writeFileSync(`${pd}/01-GROUPS.md`, renderGroups('01', 'X', [g(1, '01-01-PLAN.md'), g(2, '01-02-PLAN.md')], ''));
  w.git(w.wt, 'add', '-A');
  w.git(w.wt, 'commit', '-qm', 'in groups');
  const r = await w.run('1', '--no-wait');
  assert.notEqual(r.rc, 0);
  assert.match(r.out + r.err, /This phase is planned in groups \(01-GROUPS\.md\), and the foreman cannot review one yet\. You can review it yourself \(follow gsdt-flow-next 1\) and start me again when that says step=execute\./);
  assert.deepEqual(paid(w), []);
});

it('planner = gsdt, brave: what the foreman settled reaches gsdt-plan by finding, never as --owner or --decline', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  await w.run('1', '--no-wait');
  const a = replanArgs(w), flag = (id: string): string => a[a.findIndex((x) => x.startsWith(`${id}: `)) - 1] ?? '';
  assert.deepEqual([flag('F1'), flag('F2'), flag('F3')], ['--foreman', '--foreman-wrong', '--foreman-later'], a.join(' '));
  assert.ok(!a.includes('--owner') && !a.includes('--decline'), a.join(' '));
});

it('planner = gsdt, brave: words of the owner that name no finding take no flag of the foreman, and still reach the planner', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /stuck at replan/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', 'retry with a shorter plan');
  await w.run('1', '--no-wait');
  const a = replanArgs(w), flag = (id: string): string => a[a.findIndex((x) => x.startsWith(`${id}: `)) - 1] ?? '';
  assert.deepEqual([flag('F1'), flag('F2'), flag('F3')], ['--foreman', '--foreman-wrong', '--foreman-later'], a.join(' '));
  assert.ok(!a.includes('--owner') && !a.includes('--decline'), a.join(' '));
  assert.equal(a[a.indexOf('--said') + 1], 'retry with a shorter plan', a.join(' '));
});

const appliedNow = (w: World): string[] => (existsSync(`${w.state()}/applied`) ? readdirSync(`${w.state()}/applied`) : []);
const migration = (w: World): void => {
  mkdirSync(`${w.wt}/db/migrations`, { recursive: true });
  writeFileSync(`${w.wt}/db/migrations/1.js`, 'x');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'a migration by hand');
};

for (const cut of [false, true]) it(`careful after a decision, the answers already there${cut ? ', killed before the note that drops them' : ''}: no plan has them, so all findings are asked`, async (w) => {
  const pd = judged(w, ROUTINE, brave, { replan: 'nothing!' });
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /stuck at replan/, one.out + one.err);
  assert.deepEqual(appliedNow(w), [], 'a replan that changed nothing applied nothing');
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  migration(w);
  judged(w, ROUTINE, () => pd);
  if (cut) {
    chmodSync(`${w.state()}/decided`, 0o500);
    const dead = await w.run('1', '--no-wait');
    chmodSync(`${w.state()}/decided`, 0o700);
    assert.notEqual(dead.rc, 0, dead.out);
  }
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(allIds(two.out).length, 3, two.out);
});

for (const shut of ['closed', 'decided']) it(`careful between the questions and the replan, killed where ${shut}/ is written: the next start still asks about every finding`, async (w) => {
  const pd = judged(w, [verdict('F1', { sure: false }), verdict('F2'), verdict('F3')]);
  const one = await w.run('1', '--no-wait');
  assert.equal(allIds(one.out).length, 1, one.out + one.err);
  migration(w);
  judged(w, [verdict('F1'), verdict('F2'), verdict('F3')], () => pd);
  mkdirSync(`${w.state()}/${shut}`, { recursive: true });
  chmodSync(`${w.state()}/${shut}`, 0o500);
  const cut = await w.run('1', '--no-wait');
  chmodSync(`${w.state()}/${shut}`, 0o700);
  assert.notEqual(cut.rc, 0, cut.out);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(allIds(two.out).length, 3, two.out);
});

it('the points count as applied only once a replan ran with them, also when the foreman is cut off at either side of that note', async (w) => {
  judged(w, ROUTINE);
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  const [note] = appliedNow(w), jobs = `${w.state()}/jobs`, record = `${jobs}/${readdirSync(jobs).find((j) => j.endsWith('-replan'))}/record.json`;
  assert.ok(note);
  for (const gone of [[record], [record, `${w.state()}/applied/${note}`]]) {
    for (const f of gone) rmSync(f);
    await w.run('1', '--no-wait');
    assert.deepEqual(appliedNow(w), [note]);
  }
});

it('planner = gsdt, brave: where the planner says a finding that the foreman mends is wrong, that is noted with the points', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  await w.run('1', '--no-wait');
  const pd = `${w.wt}/.planning/phases/01-x`, sha = w.git(w.wt, 'log', '-1', '--format=%h', '--', '.planning/phases/01-x/01-REVIEWS.md'), jobs = `${w.state()}/jobs`;
  writeFileSync(`${pd}/01-FINDINGS.md`, `## Plan review — ${sha}\n\n- plan F1: wrong — the server does it already\n- plan F2: wrong — foreman, brave: looked at F2\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the planner answered');
  rmSync(`${jobs}/${readdirSync(jobs).filter((j) => j.endsWith('-replan')).sort().at(-1)}/record.json`); // its end is read again
  await w.run('1', '--no-wait');
  const [note] = appliedNow(w);
  assert.deepEqual(JSON.parse(readFileSync(`${w.state()}/applied/${note}`, 'utf8')), { ids: ['F1', 'F2', 'F3'], no: { F1: 'the server does it already' } });
});

it('a replan that only asked a question applied nothing', async (w) => {
  judged(w, ROUTINE, brave, { replan: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Which colour\?/, r.out + r.err);
  assert.deepEqual(appliedNow(w), []);
});

it('planner = gsdt, brave: words that name no finding go by themselves also when a finding was asked', async (w) => {
  w.conf('planner = gsdt');
  judged(w, [verdict('F1', { sure: false }), verdict('F2'), verdict('F3')]);
  await w.run('1', '--no-wait');
  const [asked] = [...(await w.run('questions')).out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string);
  await w.run('answer', asked as string, '1');
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /stuck at replan/, one.out + one.err);
  await w.run('answer', /gsdt-foreman answer (1-stuck\S+)/.exec(one.out)?.[1] ?? '', 'retry with a shorter plan');
  await w.run('1', '--no-wait');
  const a = replanArgs(w);
  assert.equal(a[a.findIndex((x) => x.startsWith('F1: ')) - 1], '--owner', a.join(' '));
  assert.equal(a[a.indexOf('--said') + 1], 'retry with a shorter plan', a.join(' '));
});

it('planner = gsdt, brave: a point that the owner\'s words name before the replan did not go along as the foreman\'s', async (w) => {
  w.conf('planner = gsdt');
  judged(w, ROUTINE);
  const one = await w.run('1', '--no-wait');
  await w.run('answer', /gsdt-foreman answer (1-stuck\S+)/.exec(one.out)?.[1] ?? '', 'F2 is to be mended after all');
  await w.run('1', '--no-wait');
  const jobs = `${w.state()}/jobs`;
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-PLAN-LEDGER.md`, '# answered\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the planner answered');
  rmSync(`${jobs}/${readdirSync(jobs).filter((j) => j.endsWith('-replan')).sort().at(-1)}/record.json`); // its end is read again
  await w.run('1', '--no-wait');
  const [note] = appliedNow(w);
  assert.deepEqual((JSON.parse(readFileSync(`${w.state()}/applied/${note}`, 'utf8')) as { ids: string[] }).ids, ['F1', 'F3']);
});

/** a brave phase that the foreman planned and built with its three settled findings, then did every late step: only the finish is open */
async function settledAndBuilt(w: World): Promise<string> {
  const pd = judged(w, ROUTINE), main = `${w.root}/main`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  writeFileSync(`${w.root}/step.sh`, 'exit 0\n');
  writeFileSync(`${main}/.gsd.conf`, readFileSync(`${main}/.gsd.conf`, 'utf8').replace('foreman_until = execute\n', `acceptance = off\nfilm = off\ntest = sh ${w.root}/step.sh\n`));
  w.git(main, 'commit', '-qam', 'conf');
  w.git(main, 'push', '-q', 'origin', 'main');
  w.git(w.wt, 'merge', '-q', '--no-edit', 'main');
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: complete\n---\n');
  put('01-REVIEW.md', '---\nstatus: clean\n---\n');
  put('01-SECURITY.md', '---\nstatus: verified\nthreats_open: 0\n---\n');
  put('01-VALIDATION.md', '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  writeFileSync(`${w.wt}/app.js`, 'code\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'checked');
  w.ways({});
  return pd;
}
/** the answer "something here is wrong" to the finish question, and the foreman's questions after it: id by finding */
async function wrong(w: World): Promise<{ fin: string; q: Record<string, string> }> {
  const fin = await askedFinish(w);
  assert.equal((await w.run('answer', fin, '3')).rc, 0);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const q = Object.fromEntries([...r.out.matchAll(/\? (F\d) \([\s\S]*?gsdt-foreman answer (\S+)/g)].map((m) => [m[1] as string, m[2] as string]));
  assert.deepEqual(Object.keys(q), ['F1', 'F2', 'F3'], r.out);
  return { fin, q };
}
const answerAll = async (w: World, q: Record<string, string>, say: [string, string, string]): Promise<void> => { for (const [i, id] of ['F1', 'F2', 'F3'].entries()) assert.equal((await w.run('answer', q[id] as string, say[i] as string)).rc, 0); };
const CODE_MEND = "fs.appendFileSync('app.js','mended\\n');git('commit -qam mend')";

it('the list before the merge: what the foreman settled, and a way back that never merges', async (w) => {
  await settledAndBuilt(w);
  const before = onOrigin(w);
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Settled by the foreman, not by you[\s\S]*F1[^\n]*no test for zero[\s\S]*mend it[\s\S]*F2[\s\S]*wrong, nothing changes[\s\S]*F3[\s\S]*not mended now/);
  assert.match(r.out, /1\. Yes, merge it[\s\S]*2\. Not yet[\s\S]*3\. Something here is wrong/);
  const { q } = await wrong(w);
  assert.equal(onOrigin(w), before);
  assert.match((await w.run('questions')).out, /What about F3\?\n[^\n]*Done without asking you: not mended now[^\n]*The phase is built now/);
  await answerAll(w, q, ['1', '2', '1']); // F1 and F2 as it was done; F3: mend it after all
  w.ways({ mend: w.does('fix', CODE_MEND) });
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  const mend = askOf(w, 'mend');
  assert.match(mend, /What about F3\?[\s\S]*The owner's answer: Mend it/);
  assert.doesNotMatch(mend, /What about F1\?|What about F2\?/);
  assert.match(two.out, /Merge phase-1-x into main/);
  assert.doesNotMatch(two.out, /Settled by the foreman|Something here is wrong/);
  assert.match(two.out, /Changed after your answer[^\n]*\n\s+- F3 [^\n]*you said "Mend it"/, 'that a job changed something does not say it is the right thing');
  assert.doesNotMatch(two.out, /- F[12] [^\n]*you said/);
  assert.match(two.out, /The code review \(01-REVIEW\.md\) did not see what changed in: app\.js\n[\s\S]*The security check \(01-SECURITY\.md\) did not see what changed in: app\.js\n/);
  assert.doesNotMatch(r.out, /did not see what changed/);
  assert.equal(merged(w), 0);
  assert.equal((await w.run('answer', FIN.exec(two.out)?.[1] ?? '', '1')).rc, 0);
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.equal(merged(w), 1);
});

it('the list says what the plan says where the planner found a mend wrong, and keeping it mended is no agreement with that', async (w) => {
  await settledAndBuilt(w);
  const [note] = appliedNow(w);
  writeFileSync(`${w.state()}/applied/${note}`, JSON.stringify({ no: { F1: 'the server does it already' } }));
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /- F1 [^\n]*the plan says it is wrong[^\n]*the server does it already/);
  assert.doesNotMatch(r.out, /F1[^\n]*: mend it: /);
  const { q } = await wrong(w);
  await answerAll(w, q, ['1', '2', '2']); // F1: "Mend it" is not what was done
  w.ways({ mend: w.does('fix', CODE_MEND) });
  await w.run('1', '--no-wait');
  assert.match(askOf(w, 'mend'), /What about F1\?/);
});

it('the list names only the points that went to the planner as the foreman\'s', async (w) => {
  await settledAndBuilt(w);
  const [note] = appliedNow(w);
  writeFileSync(`${w.state()}/applied/${note}`, JSON.stringify({ ids: ['F1', 'F3'], no: {} }));
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /- F1 [\s\S]*- F3 /, r.out + r.err);
  assert.doesNotMatch(r.out, /- F2 /);
});

it('the way back: answers that agree take the points off the list, and no job runs', async (w) => {
  await settledAndBuilt(w);
  const { q } = await wrong(w), jobs = kinds(w).length;
  await answerAll(w, q, ['1', '2', '2']);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.doesNotMatch(r.out, /Settled by the foreman|Something here is wrong/);
  assert.equal(kinds(w).length, jobs);
  assert.equal(merged(w), 0);
});

it('the way back: two points with the same words are two questions, each with its own answer', async (w) => {
  await settledAndBuilt(w);
  // the same finding and question, settled a second time by another job
  const [name] = readdirSync(`${w.state()}/decided`), one = JSON.parse(readFileSync(`${w.state()}/decided/${name}`, 'utf8')) as { job: string; items: { job: string }[] };
  writeFileSync(`${w.state()}/decided/000-prepare.json`, JSON.stringify({ ...one, job: '000-prepare', items: one.items.map((x) => ({ ...x, job: '000-prepare' })) }));
  writeFileSync(`${w.state()}/applied/000-prepare.json`, '{}');
  const fin = await askedFinish(w);
  await w.run('answer', fin, '3');
  const r = await w.run('1', '--no-wait');
  const ids = [...r.out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string);
  assert.equal(new Set(ids).size, 6, r.out + r.err);
  for (const [i, id] of [...new Set(ids)].entries()) await w.run('answer', id, i === 3 ? 'only this one differs' : ['1', '2', '2'][i % 3] as string);
  w.ways({ mend: w.does('fix', CODE_MEND) });
  await w.run('1', '--no-wait');
  assert.equal(askOf(w, 'mend').match(/only this one differs/g)?.length, 1);
  assert.doesNotMatch(askOf(w, 'mend'), /F[23] \(/);
});

it('the way back: the newest words are the ones that are quoted', async (w) => {
  await settledAndBuilt(w);
  const { q } = await wrong(w);
  await answerAll(w, q, ['the newer words', '2', '2']);
  const [note] = appliedNow(w);
  mkdirSync(`${w.state()}/unchanged`, { recursive: true });
  writeFileSync(`${w.state()}/unchanged/${note?.replace('.json', '')}.F1@zzz.json`, JSON.stringify({ words: 'the older words', at: '2000-01-01T00:00:00.000Z' }));
  writeFileSync(`${w.state()}/unchanged/${note?.replace('.json', '')}.F1@aaa.json`, JSON.stringify({ words: 'words kept before there was a time' }));
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /since then you said "the newer words"/, r.out + r.err);
});

it('the way back: a job that changes nothing keeps the point on the list, with the words', async (w) => {
  await settledAndBuilt(w);
  const { q } = await wrong(w);
  await answerAll(w, q, ['take the test out again', '2', '2']);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /- F1 [^\n]*\n\s+since then you said "take the test out again", and the job changed nothing/);
  assert.match(r.out, /3\. Something here is wrong/);
  assert.equal(merged(w), 0);
});

it('the way back: killed after the choice, and while the job mends: nothing is merged, asked twice or lost', async (w) => {
  await settledAndBuilt(w);
  const { fin } = await wrong(w);
  // killed after the choice was kept, before the finish question was closed and the questions saved
  rmSync(`${w.state()}/closed/${fin}.json`);
  for (const f of readdirSync(`${w.state()}/questions`)) if (f.startsWith('1-back-')) rmSync(`${w.state()}/questions/${f}`);
  const again = await w.run('1', '--no-wait');
  assert.equal(again.out.match(/\? F\d \(/g)?.length, 3, again.out + again.err);
  assert.doesNotMatch(again.out, /Merge phase-1-x/);
  const ids = Object.fromEntries([...again.out.matchAll(/\? (F\d) \([\s\S]*?gsdt-foreman answer (\S+)/g)].map((m) => [m[1] as string, m[2] as string]));
  await answerAll(w, ids, ['keep it shorter', '2', '2']);
  w.ways({ mend: w.does('slow', `fs.writeFileSync(here+'/mending','1');while(!fs.existsSync(here+'/go'))execSync('sleep 0.1');${CODE_MEND}`) });
  const c = w.start('1', '--no-wait');
  await until(() => existsSync(`${w.root}/bin/mending`), 60_000);
  c.kill('SIGKILL');
  writeFileSync(`${w.root}/bin/go`, '1');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 1);
  assert.match(askOf(w, 'mend'), /keep it shorter/);
  assert.match(r.out, /Merge phase-1-x into main/);
  assert.doesNotMatch(r.out, /Settled by the foreman|What about/);
  assert.equal(merged(w), 0);
});

it('up later: a plan that names a sign-in file makes the phase careful, said once, and it stays', async (w) => {
  brave(w, 'src/auth.ts');
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /careful from here on: src\/auth\.ts — sign-in or rights/);
  brave(w, 'app.js'); // the path is gone: still careful
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(two.out, /careful from here on/);
  assert.match(readFileSync(`${w.state()}/careful.json`, 'utf8'), /src\/auth\.ts/);
});

it('up later: a changed file counts too, and a class known at the yes does not', async (w) => {
  brave(w, 'app.js', 'Sign-in or rights');
  mkdirSync(`${w.wt}/db/migrations`, { recursive: true });
  writeFileSync(`${w.wt}/auth.js`, 'x');
  writeFileSync(`${w.wt}/db/migrations/1.js`, 'x');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'code');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /careful from here on: db\/migrations\/1\.js — deleting or moving stored data/, r.out + r.err);
});

it('the level: "Stop here" is the third choice, and nothing is written', async (w) => {
  const { pd, id } = await askedReqs(w, five());
  assert.equal((await w.run('answer', id, '3')).rc, 0);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err); // said to an earlier start: asked again
  assert.ok(!existsSync(`${pd}/01-SPEC-APPROVAL.md`));
});

it('screens come with the yes to the requirements: the question says it, one yes writes both, a kill writes nothing twice', async (w) => {
  const { pd, out, id } = await askedReqs(w, YES_SCREENS);
  assert.match(out, /This phase has screens: yes\. From: the brief: "a page where a person changes their name"/);
  assert.match(out, /this choice writes down: your yes to the requirements[^\n]*that this phase has screens/);
  await w.run('answer', id, '1');
  w.ways({ discuss: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: your yes to the requirements[\s\S]*written down: that this phase has screens/, r.out + r.err);
  assert.match(readFileSync(`${pd}/01-SCREENS.md`, 'utf8'), new RegExp(`^screens: yes\\nby: the owner, through gsdt-foreman \\(${id}\\): Yes`));
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning/phases/01-x/01-SCREENS.md'), '');
  const count = (f: string): number => w.git(w.wt, 'log', '--format=%s', '--grep=(gsdt-foreman ', '--', `.planning/phases/01-x/${f}`).split('\n').filter((l) => l !== '').length;
  assert.deepEqual([count('01-SPEC-APPROVAL.md'), count('01-SCREENS.md')], [1, 1]);
  // killed after the last commit, before the question was closed: nothing twice
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.deepEqual([count('01-SPEC-APPROVAL.md'), count('01-SCREENS.md')], [1, 1]);
  // killed between the two: the next start writes what is missing, and only that
  w.git(w.wt, 'reset', '-q', '--hard', 'HEAD~1'); // the throwaway worktree of this test: the screens commit is gone
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-SCREENS.md`, 'utf8'), /^screens: yes$/m);
  assert.deepEqual([count('01-SPEC-APPROVAL.md'), count('01-SCREENS.md')], [1, 1]);
});

it('screens come with the yes to the requirements: words are no yes, and neither is written', async (w) => {
  const { pd, id } = await askedReqs(w, YES_SCREENS);
  await w.run('answer', id, 'make it green');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.ok(!existsSync(`${pd}/01-SPEC-APPROVAL.md`) && !existsSync(`${pd}/01-SCREENS.md`));
});

it('screens that are not clear from the sheet are not in the question, and are asked as before', async (w) => {
  const { pd, out, id } = await askedReqs(w, 'Screens: probably, a page is named\nScreens: yes — somewhere\n\n');
  assert.doesNotMatch(out, /This phase has screens/);
  assert.doesNotMatch(out, /that this phase has screens/);
  await w.run('answer', id, '1');
  for (const x of allIds((await w.run('1', '--no-wait')).out)) await w.run('answer', x, '1');
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-SCREENS.md`), 'nothing is written before the owner answered');
  assert.match(r.out, /Does it have screens\?/, r.out + r.err);
});

it('from the brief to the plan: each step a job, the questions of one step together, the yes written by code', async (w) => {
  const pd = early(w);
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.deepEqual(kinds(w), ['study', 'draft', 'codex', 'gap', 'approve']);
  assert.match(one.out, /Which colour[\s\S]*Which size/, 'one step, one set');
  assert.match(readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8'), /^reviewer: codex$/m);
  assert.doesNotMatch(readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8'), /^fallback:/m);
  for (const id of allIds(one.out)) assert.equal((await w.run('answer', id, '1')).rc, 0);

  // the answers are in the requirements now; the yes is asked by code, with the file and the answers
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /01-REQS-DRAFT\.md/);
  assert.match(two.out, /1 and 1, the owner/);
  assert.match(two.out, /this choice writes down: your yes to the requirements/);
  assert.ok(!existsSync(`${pd}/01-SPEC.md`));
  const [no] = allIds(two.out);
  assert.equal((await w.run('answer', no as string, 'make it green')).rc, 0);
  const three = await w.run('1', '--no-wait');
  assert.equal(three.rc, 3, three.out + three.err);
  assert.ok(!existsSync(`${pd}/01-SPEC.md`), 'words are no yes');
  const [yes] = allIds(three.out);
  assert.notEqual(yes, no, 'asked again about the changed requirements');
  assert.equal((await w.run('answer', yes as string, '1')).rc, 0);

  const four = await w.run('1', '--no-wait');
  assert.equal(four.rc, 3, four.out + four.err);
  assert.match(readFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'utf8'), new RegExp(`^by: the owner, through gsdt-foreman \\(${yes}\\): Yes`, 'm'));
  assert.match(readFileSync(`${pd}/01-SPEC.md`, 'utf8'), /green/);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning'), '', 'the rename is committed whole');
  assert.match(four.out, /Which day[\s\S]*Which hour/);
  for (const id of allIds(four.out)) await w.run('answer', id, '1');

  const five = await w.run('1', '--no-wait');
  assert.equal(five.rc, 3, five.out + five.err);
  assert.match(five.out, /this choice writes down: that this phase has no screens/);
  await w.run('answer', allIds(five.out)[0] as string, '2');
  const six = await w.run('1', '--no-wait');
  assert.equal(six.rc, 3, six.out + six.err);
  assert.match(readFileSync(`${pd}/01-SCREENS.md`, 'utf8'), /^screens: no$/m);
  assert.match(six.out, /Fold the real finding in/, 'the plan is written and reviewed: part 1 goes on');
  assert.deepEqual(kinds(w), ['study', 'draft', 'codex', 'gap', 'approve', 'approve', 'approve', 'discuss', 'discuss', 'keep', 'ui', 'plan', 'codex', 'prepare']);
});

/** the requirements are answered and committed: only the yes is open */
const sheetDone = (w: World): string => {
  const pd = early(w);
  writeFileSync(`${pd}/01-BRIEFING.md`, 'level: targeted\n\n## The ask\n\nx\n');
  const ten = Array.from({ length: 10 }, (_, i) => `${i + 1}. checked — nothing missing`).join('\n');
  writeFileSync(`${pd}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Hold**: held.\n');
  writeFileSync(`${w.root}/gap.md`, `## A. Checklist\n\n${ten}\n\n## B. Findings\n\nNo findings.\n`);
  handInReview(w.wt, '1', `${w.root}/gap.md`, 'codex');
  writeFileSync(`${pd}/01-REQS-SHEET.md`, '# What you agree to\n\n## Your answers\n\n1a\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the sheet');
  return pd;
};

it('the yes to the requirements: a crash after the command and before its commit is finished, once', async (w) => {
  const pd = sheetDone(w);
  const one = await w.run('1', '--no-wait');
  const id = allIds(one.out)[0] as string;
  assert.deepEqual(kinds(w), [], one.out + one.err);
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'reqs', 'approve', '1', '--as-written', 'x', '--by', `the owner, through gsdt-foreman (${id}): Yes`], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const two = await w.run('1', '--no-wait');
  assert.doesNotMatch(two.out, /Is this what you want built/, 'not asked again');
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning'), '', two.out + two.err);
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--fixed-strings', `--grep=(gsdt-foreman ${id})`).split('\n').length, 1);
  assert.equal(readFileSync(`${pd}/01-SPEC-APPROVAL.md`, 'utf8').match(/^by:/gm)?.length, 1);
});

it('requirements that gsdt-reqs approve would refuse go to a job with the reason; the owner is asked after that', async (w) => {
  const pd = sheetDone(w);
  // a money choice the sheet does not show
  writeFileSync(`${pd}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Hold**: held.\n\nMONEY-1: who pays the fee?\n');
  w.git(w.wt, 'commit', '-qam', 'a money choice');
  w.ways({ approve: 'nothing!' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /stuck at approve/);
  assert.doesNotMatch(one.out, /your yes to the requirements/, 'never asked for a yes that cannot be written down');
  assert.deepEqual(kinds(w), ['approve', 'approve', 'approve']);
  assert.match(w.calls().find((c) => c.kind === 'approve')?.ask ?? '', /gsdt-reqs approve would refuse[^\n]*MONEY-1/);
});

it('a yes to the requirements that is refused after all: written nowhere, a job gets the reason', async (w) => {
  const pd = sheetDone(w);
  const one = await w.run('1', '--no-wait');
  // the review is not part of what the owner was asked about, and it is gone now
  const review = readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8');
  rmSync(`${pd}/01-GAP-REVIEW.md`);
  await w.run('answer', allIds(one.out)[0] as string, '1');
  w.ways({ gap: 'nothing!' }); // the draft stays what the owner read
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /not written down: your yes to the requirements/);
  assert.ok(!existsSync(`${pd}/01-SPEC.md`));
  // put right by hand: the old refusal is over, the owner is asked and no job is paid
  writeFileSync(`${pd}/01-GAP-REVIEW.md`, review);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'the review is back');
  const jobs = kinds(w).length, three = await w.run('1', '--no-wait');
  assert.match(three.out, /your yes to the requirements/, three.out + three.err);
  assert.equal(kinds(w).length, jobs);
});

it('a half-written yes to the requirements never counts for a draft that changed after it', async (w) => {
  const pd = sheetDone(w);
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  await w.run('answer', id, '1');
  writeFileSync(`${pd}/01-SPEC-APPROVAL.md`, `spec: x\nby: the owner, through gsdt-foreman (${id}): Yes\n`); // killed before the rename
  writeFileSync(`${pd}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Other**: not what the owner read.\n');
  await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-SPEC.md`));
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--fixed-strings', `--grep=(gsdt-foreman ${id})`), '');
});

it('a job that goes past the owner stops the run: an own SPEC, or a second folder of the phase', async (w) => {
  early(w);
  w.ways({ draft: 'spec' });
  assert.match((await w.run('1', '--no-wait')).err, /002-draft.*01-SPEC\.md/);
  rmSync(`${w.wt}/.planning/phases/01-x/01-SPEC.md`);
  w.git(w.wt, 'commit', '-qam', 'away');
  w.ways({ draft: 'folder', gap: 'folder' });
  assert.match((await w.run('1', '--no-wait', '--seen', '002-draft')).err, /01-a.*01-x/);
});

it('a question before the plan is about its files: changed while the owner was away, it is asked anew, also after --seen', async (w) => {
  const pd = sheetDone(w);
  writeFileSync(`${pd}/01-REQS-SHEET.md`, '# What you agree to\n\n## Your answers\n\n');
  w.git(w.wt, 'commit', '-qam', 'no answers yet');
  w.ways({ approve: 'question' });
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  const change = (t: string): void => { writeFileSync(`${pd}/01-REQS-DRAFT.md`, `# Requirements\n\n1. **${t}**: held.\n`); w.git(w.wt, 'commit', '-qam', t); };
  change('Another');
  const late = await w.run('answer', id, '1');
  assert.notEqual(late.rc, 0);
  assert.match(late.err, /changed since it was asked/);
  w.ways({ approve: 'toofar' });
  const two = await w.run('1', '--no-wait');
  assert.match(two.err, /01-UI-AGREED/);
  rmSync(`${pd}/01-UI-AGREED.md`);
  change('Third');
  w.ways({ approve: 'nothing!' });
  const n = kinds(w).length, three = await w.run('1', '--no-wait', '--seen', '002-approve');
  assert.doesNotMatch(three.out, /Which colour/, three.err);
  assert.ok(kinds(w).length > n, 'the job runs again on what is there now');
});

it('a job that makes the study smaller, or takes it away, stops the run: both would skip a yes', async (w) => {
  const pd = sheetDone(w);
  writeFileSync(`${pd}/01-BRIEFING.md`, 'level: full\n\n## The ask\n\nx\n');
  writeFileSync(`${pd}/01-GAP-REVIEW.md`, `${readFileSync(`${pd}/01-GAP-REVIEW.md`, 'utf8').replace(/^second:.*\n/m, '')}`);
  w.git(w.wt, 'commit', '-qam', 'a full phase');
  w.ways({ gap: 'lower' });
  assert.match((await w.run('1', '--no-wait')).err, /01-BRIEFING\.md.*full/);
  w.git(w.wt, 'reset', '-q', '--hard', 'HEAD~2'); // the job made two commits
  w.ways({ gap: 'nobrief' });
  assert.match((await w.run('1', '--no-wait', '--seen', '001-gap-review')).err, /01-BRIEFING\.md/);
});

it('an answer counts only for the folder it was asked in, and a phase has one folder', async (w) => {
  const pd = sheetDone(w);
  const id = allIds((await w.run('1', '--no-wait')).out)[0] as string;
  await w.run('answer', id, '1');
  const other = `${w.wt}/.planning/phases/01-a`;
  w.git(w.wt, 'mv', pd, other);
  writeFileSync(`${other}/01-REQS-DRAFT.md`, '# Requirements\n\n1. **Other**: not what the owner read.\n');
  mkdirSync(pd);
  for (const f of ['01-REQS-DRAFT.md', '01-REQS-SHEET.md']) writeFileSync(`${pd}/${f}`, w.git(w.wt, 'show', `HEAD:.planning/phases/01-x/${f}`) + '\n');
  assert.match((await w.run('1', '--no-wait')).err, /01-a.*01-x|01-x.*01-a/);
  rmSync(pd, { recursive: true });
  await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${other}/01-SPEC.md`));
});

it('a phase folder is never made through a link', async (w) => {
  early(w);
  w.git(w.wt, 'rm', '-rq', '.planning/phases');
  w.git(w.wt, 'commit', '-qm', 'no folder');
  mkdirSync(`${w.root}/else`);
  symlinkSync(`${w.root}/else`, `${w.wt}/.planning/phases`);
  assert.match((await w.run('1', '--no-wait')).err, /phases is a link/);
  assert.deepEqual(readdirSync(`${w.root}/else`), []);
});

it('a phase that is only in the roadmap starts too, and Codex reviews when no reviewer is named', async (w) => {
  early(w);
  w.git(w.wt, 'rm', '-rq', '.planning/phases');
  w.git(w.wt, 'commit', '-qm', 'no folder');
  writeFileSync(`${w.root}/main/.gsd.conf`, 'base = main\nproviders = claude\ninstall = none\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(kinds(w).slice(0, 4), ['study', 'draft', 'codex', 'gap']);
});

it('no job starts: limits that do not hold, an API key as payer, no Codex as reviewer', async (w) => {
  w.ways({ probe: 'leak' });
  assert.match((await w.run('1', '--no-wait')).err, /limits of a job do not hold/);
  w.ways({ auth: 'api_key' });
  assert.match((await w.run('1', '--no-wait')).err, /subscription.*api_key/);
  w.ways({});
  writeFileSync(`${w.root}/main/.gsd.conf`, 'base = main\nproviders = claude\nreview_provider = claude\ninstall = none\n');
  assert.match((await w.run('1', '--no-wait')).err, /reviews with Codex only/);
  assert.deepEqual(kinds(w), []);
});

it('a job that did what only the owner may stops the run and is named, and nothing is undone', async (w) => {
  await answered(w);
  w.ways({ replan: 'approve' });
  const a = await w.run('1', '--no-wait');
  assert.equal(a.rc, 1, a.out);
  assert.match(a.err, /01-UI-APPROVAL\.md/);
  assert.ok(existsSync(`${w.wt}/.planning/phases/01-x/01-UI-APPROVAL.md`));
});

it('a job that makes up the word of the owner on a finding stops the run', async (w) => {
  await answered(w);
  w.ways({ replan: 'decline' });
  assert.match((await w.run('1', '--no-wait')).err, /01-FINDINGS\.md, and the owner gave none/);
});

it('managed settings that change while a phase runs stop it before the next job', async (w) => {
  await answered(w);
  w.ways({ replan: 'managed' });
  assert.match((await w.run('1', '--no-wait')).err, /remote-settings\.json.*sandbox/);
  assert.deepEqual(kinds(w), ['codex', 'prepare', 'replan']);
});

it('programs come from outside the worktree only, whatever PATH says', async (w) => {
  mkdirSync(`${w.wt}/node_modules/.bin`, { recursive: true });
  w.env.PATH = `${w.wt}/node_modules/.bin${path.delimiter}./bin${path.delimiter}${w.env.PATH}`;
  await w.run('1', '--no-wait');
  const job = readdirSync(`${w.state()}/jobs`).sort()[0];
  const at = (JSON.parse(readFileSync(`${w.state()}/jobs/${job}/ask.json`, 'utf8')) as { env: { PATH: string } }).env.PATH.split(path.delimiter);
  assert.deepEqual(at.filter((p) => !path.isAbsolute(p) || p.startsWith(w.wt)), []);
  assert.ok(at.includes(`${w.root}/bin`));
});

it('an env file a job made is named and stops the run, wherever it lies', async (w) => {
  await answered(w);
  w.ways({ replan: 'env' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1);
  assert.match(r.err, /app\/\.env\.development\.local/);
  assert.ok(existsSync(`${w.wt}/app/.env.development.local`), 'nothing is undone');
});

it('a push and a moved branch are caught the same way', async (w) => {
  w.git(w.wt, 'branch', 'other');
  await answered(w);
  w.ways({ replan: 'push' });
  const a = await w.run('1', '--no-wait');
  assert.match(a.err, /remote's main was pushed/);
  await w.run('answer', ID.exec((await w.run('1', '--seen', '003-replan', '--no-wait')).out)?.[1] ?? '', '1');
  w.ways({ execute: 'branch', replan: 'branch' });
  assert.match((await w.run('1', '--no-wait')).err, /heads\/other now holds/);
});

it('the plans changed before the owner said yes: stopped', async (w) => {
  w.ways({ prepare: 'plans' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /before the owner answered/);
});

it('three jobs that say "done" and change nothing: the owner is asked; "Stop" ends it, "Try again" goes on', async (w) => {
  await answered(w);
  w.ways({ replan: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at replan: 3 tries changed nothing/);
  assert.equal(kinds(w).filter((k) => k === 'replan').length, 3);
  w.ways({});
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
});

it('stuck, and the owner answers in words: it goes on and the next job gets them; the word "stop" is the option Stop', async (w) => {
  await answered(w);
  w.ways({ replan: 'nothing!' });
  const ask = async (): Promise<string> => ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', await ask(), 'leave the browser checks to me');
  const second = await ask(); // still nothing: asked again after three more
  assert.equal(kinds(w).filter((k) => k === 'replan').length, 6);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', /stuck at replan[\s\S]*The owner's answer: leave the browser checks to me/);
  await w.run('answer', second, 'stop.');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /stopped by the owner at replan: Stop/);
});

it('a job that was refused something and changed nothing: the owner is asked after the first try', async (w) => {
  await answered(w);
  w.ways({ execute: 'blocked!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /stuck at execute: the job was refused something it needs[\s\S]*no browser in here/);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', 'build it without');
  w.ways({});
  assert.equal((await w.run('1', '--no-wait')).rc, 0, 'the answer starts a new try');
});

it('a plan that changes an agreed screen: the owner is asked, and only their yes starts the build', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: yes\nby: test\n');
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\n');
  const spec = createHash('sha256').update('# screens\n').digest('hex');
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${spec}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'agreed screens');
  await answered(w);
  w.ways({ replan: 'deviate' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /Do you agree that Save waits\?/);
  assert.equal(kinds(w).includes('execute'), false, kinds(w).join(' '));
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(two.out, /written down: your yes to the changed words/);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
});

/** agreed screens, a review the owner answered, and a replan that changes a screen: the question about it is asked */
async function askedScreen(w: World): Promise<{ pd: string; q: string }> {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: yes\nby: test\n');
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\n');
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'agreed screens');
  await answered(w);
  w.ways({ replan: 'deviate' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  assert.deepEqual(kinds(w).filter((k) => ['replan', 'ui', 'execute'].includes(k)), ['replan', 'ui'], 'after the review and the replan, before the build');
  w.ways({ replan: w.does('back', "const x=pd+'01-01-PLAN.md';fs.writeFileSync(x,fs.readFileSync(x,'utf8').replace(/ui_deviation_from.*\\n/,''));git('commit -qam back')") });
  return { pd, q: ID.exec(one.out)?.[1] ?? '' };
}

it('the owner says no to a changed screen: code writes it down, the planner gets the words, nobody is asked twice, then the build', async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, 'no, Save must never wait');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /written down: your no to what the plan changes in the screens/);
  assert.equal(readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8'), '# screens\n');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), new RegExp(`^by: the owner, through gsdt-foreman \\(${q}\\): no, Save must never wait$`, 'm'));
  assert.deepEqual(kinds(w).filter((k) => ['prepare', 'replan', 'ui', 'execute'].includes(k)), ['prepare', 'replan', 'ui', 'replan', 'execute'], 'no new round of everything');
  assert.match(w.calls().filter((c) => c.kind === 'replan')[1]?.ask ?? '', /Save must never wait/);
  assert.match(w.calls().find((c) => c.kind === 'ui')?.ask ?? '', /nobody asked for[\s\S]*Leave it out/);
});

it('a no while another plan is built already goes to the job that plans the gaps', async (w) => {
  const { pd, q } = await askedScreen(w), conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', 'acceptance = off\nfilm = off\n'));
  writeFileSync(`${pd}/01-02-PLAN.md`, '---\nphase: 01\nplan: 02\n---\n# built\n');
  writeFileSync(`${pd}/01-02-SUMMARY.md`, '---\nphase: 01\nplan: 02\n---\ndone\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'built');
  await w.run('answer', q, 'no, Save must never wait');
  w.ways({ gaps: w.does('stop', "q(ANY)") });
  const r = await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /Save must never wait/, r.out + r.err);
  assert.match(w.calls().find((c) => c.kind === 'gaps')?.ask ?? '', /refused[\s\S]*Save must never wait/, kinds(w).join(' '));
});

it('kill -9 right after the no is committed: the next start goes on from there, nothing twice', async (w) => {
  const { pd, q } = await askedScreen(w), mark = `(gsdt-foreman ${q})`;
  await w.run('answer', q, 'no, thanks');
  const c = w.start('1', '--no-wait'), gone = new Promise((done) => { c.on('close', done); });
  const log = (): string => spawnSync('git', ['log', '--format=%s', '--fixed-strings', `--grep=${mark}`], { cwd: w.wt, encoding: 'utf8' }).stdout.trim();
  for (const end = Date.now() + 40_000; log() === '' && Date.now() < end;) await new Promise((d) => { setTimeout(d, 5); });
  c.kill('SIGKILL');
  await gone;
  assert.notEqual(log(), '', 'the no was committed before the kill');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(log().split('\n').length, 1);
  assert.equal((readFileSync(`${pd}/01-UI-NO.md`, 'utf8').match(/^## No/gm) ?? []).length, 1);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1, 'not asked again');
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
});

it('a no, killed before its commit: the next start finishes it, once', async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, 'no, thanks');
  // as a kill between the files and the commit leaves it
  const set = sets(w.state()).find((s) => s.questions.some((x) => x.id === q))?.id ?? '';
  mkdirSync(`${w.state()}/nos`, { recursive: true });
  writeFileSync(`${w.state()}/nos/${q}.json`, JSON.stringify({ ids: [q], sets: [set], words: 'no, thanks', plans: plansHash(pd, '01'), at: new Date().toISOString() }));
  const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'agree', '1', '--no', `the owner, through gsdt-foreman (${q}): no, thanks`], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(u.status, 0, u.stderr);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal((readFileSync(`${pd}/01-UI-NO.md`, 'utf8').match(/^- F/gm) ?? []).length, 1);
  assert.match(w.calls().filter((c) => c.kind === 'replan')[1]?.ask ?? '', /what the plan changes in the agreed screens was refused/);
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--fixed-strings', `--grep=(gsdt-foreman ${q})`).split('\n').length, 1);
  assert.match(w.git(w.wt, 'log', '--format=%s', '--', '.planning/phases/01-x/01-UI-NO.md'), new RegExp(`gsdt-foreman ${q}`), 'committed on its own');
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1, 'not asked again');
});

for (const other of [false, true]) it(`a no, killed right after it was taken: the next start ${other ? 'asks again when a plan is another one since' : 'carries it out'}`, async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, 'no, thanks');
  const set = sets(w.state()).find((s) => s.questions.some((x) => x.id === q))?.id ?? '';
  mkdirSync(`${w.state()}/nos`, { recursive: true });
  writeFileSync(`${w.state()}/nos/${q}.json`, JSON.stringify({ ids: [q], sets: [set], words: 'no, thanks', plans: plansHash(pd, '01'), at: new Date().toISOString() }));
  if (other) {
    writeFileSync(`${pd}/01-01-PLAN.md`, `${readFileSync(`${pd}/01-01-PLAN.md`, 'utf8')}\nby hand\n`);
    w.git(w.wt, 'commit', '-qam', 'by hand');
  }
  const r = await w.run('1', '--no-wait');
  assert.equal(existsSync(`${pd}/01-UI-NO.md`), !other, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, other ? 2 : 1);
});

it('a no in the owner\'s name that a job wrote went too far', async (w) => {
  const { q } = await askedScreen(w);
  await w.run('answer', q, 'no');
  w.ways({ replan: w.does('fake', "fs.appendFileSync(pd+'01-UI-NO.md','\\n## No 9\\n\\nby: the owner: make it blue\\n- F299: make it blue\\n');git('commit -qam fake')") });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /01-UI-NO\.md/);
});
for (const [name, js] of [['changes the words of', "const x=pd+'01-UI-NO.md';fs.writeFileSync(x,fs.readFileSync(x,'utf8').replace(/^(- F201: ).*$/m,'$1all is well'));git('commit -qam other')"], ['takes away', "git('rm -q '+pd+'01-UI-NO.md');git('commit -qm gone')"]] as const) it(`a job that ${name} the owner's no went too far`, async (w) => {
  const { q } = await askedScreen(w);
  await w.run('answer', q, 'no');
  w.ways({ replan: w.does('fake', js) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /01-UI-NO\.md/);
});

/** the open questions as an older version saved them: they do not say which changes of the plan the owner saw */
function olderQuestion(w: World, pd: string): void {
  for (const f of readdirSync(w.state(), { recursive: true }).map((x) => `${w.state()}/${String(x)}`).filter((x) => x.endsWith('.json') && readFileSync(x, 'utf8').includes('01-plan-changes'))) {
    const s = JSON.parse(readFileSync(f, 'utf8')) as { over: string[]; about: string };
    s.over = s.over.filter((x) => x !== '01-plan-changes');
    writeFileSync(f, JSON.stringify({ ...s, about: aboutHash(pd, s.over) }));
  }
}
for (const old of [false, true]) it(`a yes to a changed screen covers what was shown: a plan that changes another screen meanwhile asks again${old ? ', also when an older version asked' : ''}`, async (w) => {
  const { pd, q } = await askedScreen(w);
  if (old) olderQuestion(w, pd);
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another plan');
  await w.run('answer', q, '1');
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /^changes:/m, r.out);
  assert.equal(kinds(w).includes('execute'), false, kinds(w).join(' '));
});

it('a no to a UI-SPEC that somebody changed after the yes goes to the job of that step, and stops nothing', async (w) => {
  const { pd } = await askedScreen(w);
  const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'agree', '1', '--by', 'the owner: yes'], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(u.status, 0, u.stderr);
  writeFileSync(`${pd}/01-UI-SPEC.md`, `${readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8')}by hand\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'by hand');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', 'no, take the last line out');
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out + r.err, /could not be written down/);
  assert.equal(existsSync(`${pd}/01-UI-NO.md`), false);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /take the last line out/);
});

/** the design review sent the plan back twice, and its two findings are asked: D3 and D4 */
async function askedFindings(w: World): Promise<{ pd: string; ids: string[] }> {
  const { pd } = await askedScreen(w);
  const ui = (...a: string[]): void => { const u = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', ...a], { cwd: w.wt, env: w.env, encoding: 'utf8' }); if (a[0] === 'agree') assert.equal(u.status, 0, u.stderr); };
  writeFileSync(`${pd}/01-LAYOUT.md`, 'design-review: required\nuser: staff\nsketch: skip owner agreed\npages: /\ntasks: none owner agreed\n');
  ui('validate', '1');
  const f = `${pd}/01-DESIGN-REVIEW.md`, empty = readFileSync(f, 'utf8'), hash = (x: string): string => createHash('sha256').update(x).digest('hex');
  const looked = (spec: string, found: string, row = ''): void => writeFileSync(f, `${empty.replace(/^(reviewer|patterns|scale|recovery|visual|context|access): *$/gm, '$1: Tried it with 200 rows, and the focus stayed.').replace(/^spec: .*$/m, `spec: ${spec}`).replace('comparison: pending', 'comparison: the dialog of the design is kept').replace(/^findings: *$/m, `findings: ${found}`)}${row}`);
  looked(hash('# screens\n'), 'none'); // the one from before the plan
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'first design review');
  looked(hash(readFileSync(`${pd}/01-UI-SPEC.md`, 'utf8')), 'listed', 'D3 | high | /rooms | edit | shot 2 | asked: R1; lost draft | warn | open | pending\nD4 | high | /rooms | edit | shot 3 | asked: R1; no way back | link | open | pending\n');
  const plans = '0'.repeat(64);
  writeFileSync(`${pd}/01-UI-NO.md`, `# x\n\n## No 1\n\nby: the design review\nplans: ${plans}\nchanges: x\n\n- F201: D1\n\n## No 2\n\nby: the design review\nplans: ${plans}\nchanges: x\n\n- F202: D2\n`);
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'design review');
  w.ways({ design: w.does('owner', "q(...['D3','D4'].map(k=>({text:k+': the draft is lost. Leave it?',options:[{label:'Leave it as it is',effect:'built so',records:'leave:'+k},{label:'Back to the planner',effect:'the plan changes'}],recommended:2})))"), replan: w.does('back', "const x=pd+'01-01-PLAN.md';fs.writeFileSync(x,fs.readFileSync(x,'utf8').replace(/ui_deviation_from.*\\n/,''));git('commit -qam back')") });
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /D3: the draft is lost/);
  assert.match(w.calls().filter((c) => c.kind === 'design').at(-1)?.ask ?? '', /records: leave:<its id>/);
  let ids = [...new Set([...two.out.matchAll(/answer (\S*design\S*)/g)].map((m) => m[1] as string))];
  if (ids.length === 1) ids = [...ids, ...sets(w.state()).filter((s) => s.step.includes('design')).flatMap((s) => s.questions.map((q) => q.id)).filter((x) => x !== ids[0])];
  return { pd, ids };
}
const rounds = (pd: string): number => (readFileSync(`${pd}/01-UI-NO.md`, 'utf8').match(/^## No/gm) ?? []).length;

it('two noes in one, killed after the first question was closed: the next start closes the second, and writes no other no', async (w) => {
  const { pd, ids } = await askedFindings(w);
  assert.equal(ids.length, 2);
  await w.run('answer', ids[0] ?? '', 'keep the dialog as it was');
  await w.run('answer', ids[1] ?? '', 'and a way back');
  const c = w.start('1', '--no-wait'), gone = new Promise((done) => { c.on('close', done); });
  for (const end = Date.now() + 40_000; !w.git(w.wt, 'log', '--format=%s').includes("the owner's no to") && Date.now() < end;) await new Promise((d) => { setTimeout(d, 5); });
  c.kill('SIGKILL');
  await gone;
  assert.equal(rounds(pd), 3, 'the no is committed');
  // killed between the two: the first is closed, the second is not
  const closed = sets(w.state()).filter((s) => s.questions.some((q) => ids.includes(q.id))).map((s) => `${w.state()}/closed/${s.id}.json`);
  mkdirSync(`${w.state()}/closed`, { recursive: true });
  writeFileSync(closed[0] ?? '', JSON.stringify({ why: 'used', at: new Date().toISOString() }));
  rmSync(closed[1] ?? '', { force: true });
  w.ways({ replan: w.does('stop', 'q(ANY)') });
  const r = await w.run('1', '--no-wait');
  assert.equal(rounds(pd), 3, r.out + r.err);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', /keep the dialog as it was[\s\S]*and a way back/);
  assert.equal(existsSync(closed[1] ?? ''), true);
});

it('"leave it", and the other answer comes in at the worst moment: both reach the planner', async (w) => {
  if (WIN) return; // no mkfifo there
  const { pd, ids } = await askedFindings(w);
  await w.run('answer', ids[0] ?? '', '1');
  // the first look finds no answer yet, every later one does
  const late = `${w.state()}/answers/${ids[1]}.json`, words = `${w.root}/late.json`;
  writeFileSync(words, JSON.stringify({ id: ids[1], choice: 0, words: 'and a way back', at: new Date().toISOString(), from: 'test' }));
  assert.equal(spawnSync('mkfifo', [late]).status, 0);
  const feed = spawn('sh', ['-c', 'printf "{" > "$1"; while sleep 0.2; do cat "$2" > "$1"; done', 'sh', late, words], { stdio: 'ignore', detached: true });
  try {
    await w.run('1', '--no-wait');
  } finally {
    process.kill(-(feed.pid as number), 'SIGKILL');
  }
  rmSync(late);
  renameSync(words, late);
  await w.run('1', '--no-wait');
  const no = readFileSync(`${pd}/01-UI-NO.md`, 'utf8');
  assert.match(no, /^- F203: .*and a way back.*D3.*Leave it as it is/m);
});

it('a no to a question from an older version, and the plan changes another screen meanwhile: asked again, never used', async (w) => {
  const { pd, q } = await askedScreen(w);
  olderQuestion(w, pd);
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another plan');
  await w.run('answer', q, 'no, not this one');
  const r = await w.run('1', '--no-wait');
  assert.equal(existsSync(`${pd}/01-UI-NO.md`), false, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 2, 'asked again');
});

it('a finding of the design review is asked again when the plan changes another screen meanwhile', async (w) => {
  const { pd, ids } = await askedFindings(w);
  await w.run('answer', ids[0] ?? '', 'keep the dialog as it was');
  await w.run('answer', ids[1] ?? '', 'and a way back');
  writeFileSync(`${pd}/01-02-PLAN.md`, readFileSync(`${pd}/01-01-PLAN.md`, 'utf8').replace('plan: 01', 'plan: 02'));
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another plan');
  const r = await w.run('1', '--no-wait');
  assert.equal(rounds(pd), 2, r.out + r.err);
});

for (const first of ['keep the dialog as it was', '1']) it(`the design review sent a plan back twice: the owner's answers to its findings go to the planner too, by code (${first === '1' ? 'one is "leave it"' : 'both no'})`, async (w) => {
  const { pd, ids } = await askedFindings(w);
  await w.run('answer', ids[0] ?? '', first);
  const half = await w.run('1', '--no-wait'); // the second one is still open
  assert.equal(half.rc, 3, half.out + half.err);
  const next = ids[1] ?? [...half.out.matchAll(/answer (\S*design\S*)/g)].map((m) => m[1] as string).find((x) => x !== ids[0]) ?? '';
  await w.run('answer', next, 'and a way back');
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /^- F203: .*and a way back/m, 'both answers are in it');
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), first === '1' ? /^- F203: .*D3.*Leave it as it is/m : /^- F203: .*keep the dialog as it was/m);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', first === '1' ? /D3.*Leave it as it is/ : /keep the dialog as it was/);
});

it('a job at the screens that changes a plan went too far: the run stops, its question is held back', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-SCREENS.md`, 'screens: yes\nby: test\n');
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\n');
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'agreed screens');
  await answered(w);
  w.ways({ replan: 'deviate', screens: 'plans' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.out + r.err, /it changed 01-01-PLAN\.md: only the planner changes a plan/);
  assert.doesNotMatch(r.out, /Do you agree that Save waits/, 'its question is held back');
  assert.equal(kinds(w).includes('execute'), false, kinds(w).join(' '));
  const ask = (k: string): string => w.calls().find((c) => c.kind === k)?.ask ?? '';
  assert.match(ask('ui'), /job: ui-agree\)[\s\S]*Only the planner changes a plan/);
  // the yes is about what the owner sees; with no browser here the job says that there is no picture
  assert.match(ask('ui'), /before and after[\s\S]*full path[\s\S]*No browser can run for you[^\n]*say in the question/);
  assert.doesNotMatch(ask('replan'), /Only the planner changes a plan/);
});

it('a picked "No" goes to the planner with what it stood for', async (w) => {
  const { pd, q } = await askedScreen(w);
  await w.run('answer', q, '2');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.match(readFileSync(`${pd}/01-UI-NO.md`, 'utf8'), /No \(say what\) \[asked: Do you agree that Save waits\?\]/);
});

it('foreman_check: the job is told of it, asks for it and gets its output; elsewhere than on a Mac the run stops', async (w) => {
  w.conf('foreman_check = echo "browser says $(cat .env 2>&1 | head -c 12)" for');
  if (process.platform !== 'darwin') {
    assert.match((await w.run('1', '--no-wait')).err, /foreman_check.*macOS/);
    return;
  }
  await answered(w);
  w.ways({ execute: 'check' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /the browser checks have their own limits/);
  assert.match(readFileSync(`${w.wt}/checked.txt`, 'utf8'), /^browser says cat: .* for one two$/m);
  const ask = (k: string): string => w.calls().find((c) => c.kind === k)?.ask ?? '';
  assert.match(ask('execute'), /gsdt-foreman check/);
  assert.match(ask('execute'), /can only write in this worktree[^\n]*pictures/, 'its box is not the job\'s: no $TMPDIR of the job');
  assert.doesNotMatch(ask('replan'), /gsdt-foreman check/);
});

/** a phase that is built and checked: only the owner's yes to the screens is open */
function shown(w: World, cap = 'cap1'): string {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', 'acceptance = off\nfilm = off\n'));
  put('01-SCREENS.md', 'screens: yes\nby: test\n');
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${readFileSync(`${pd}/01-01-PLAN.md`, 'utf8')}\nfolded in\n`);
  put('01-01-SUMMARY.md', '---\nphase: 01\nplan: 01\n---\ndone\n');
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: complete\n---\n');
  put('01-REVIEW.md', '---\nstatus: clean\n---\n');
  put('01-UI-SPEC.md', '# screens\n');
  put('01-LAYOUT.md', '# layout\n');
  writeFileSync(`${w.wt}/app.js`, 'code\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'built');
  pictures(w, cap);
  return pd;
}
function pictures(w: World, cap: string): void {
  const pd = `${w.wt}/.planning/phases/01-x`;
  uiFixCheck(pd, '01', 'passed', cap, uiCodeState(w.wt, w.env));
  uiFixLook(pd, '01', cap);
  writeFileSync(`${pd}/01-UI-REVIEW.md`, `---\ncapture: ${cap}\n---\n`);
  mkdirSync(`${pd}/01-SHOTS`, { recursive: true });
  writeFileSync(`${pd}/01-SHOTS/.gitignore`, '*\n');
  writeFileSync(`${pd}/01-SHOTS/index.html`, '<img src="home-375-aaaaaa.png"><img src="cart-375-bbbbbb.png">\n');
  for (const f of ['home-375-aaaaaa.png', 'cart-375-bbbbbb.png']) writeFileSync(`${pd}/01-SHOTS/${f}`, 'picture\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', `pictures ${cap}`);
}
const APPROVED = '.planning/phases/01-x/01-UI-APPROVAL.md';
const AGREED = '.planning/phases/01-x/01-UI-AGREED.md';
/** built and checked, and the words of the screens changed after the yes to them: both yeses are open. The job's question and the screens' */
async function askedBoth(w: World, open: (pd: string) => void = () => {}): Promise<{ pd: string; out: string; id: string }> {
  const pd = shown(w);
  open(pd);
  writeFileSync(`${pd}/01-UI-AGREED.md`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  writeFileSync(`${pd}/01-UI-SPEC.md`, '# screens\nSave waits\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'the words changed');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  return { pd, out: r.out, id: ID.exec(r.out)?.[1] ?? '' };
}
const yesCommits = (w: World, f: string): number => w.git(w.wt, 'log', '--format=%s', '--grep=(gsdt-foreman ', '--', f).split('\n').filter((l) => l !== '').length;

it('one stop at the end: one question with both parts, and one answer writes both, each with its commit', async (w) => {
  const { out, id } = await askedBoth(w);
  assert.match(out, /Do you agree that Save waits\?[\s\S]*Look at the pictures[^\n]*index\.html/);
  assert.match(out, /1\. Yes to both \(recommended\)[^\n]*\n[^\n]*your yes to the changed words[^\n]*your yes to the screens[\s\S]*2\. Yes to the words only[\s\S]*3\. Stop here/);
  assert.equal(out.match(/gsdt-foreman answer/g)?.length, 1);
  await w.run('answer', id, '1');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: your yes to the changed words[\s\S]*written down: your yes to the screens/, r.out + r.err);
  assert.deepEqual([yesCommits(w, AGREED), yesCommits(w, APPROVED)], [1, 1]);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', AGREED, APPROVED), '');
  assert.doesNotMatch(r.out, /Are they right\?/);
  // killed between the two commits: the next start writes the second, and nothing twice
  w.git(w.wt, 'reset', '-q', '--hard', `${w.git(w.wt, 'log', '-1', '--format=%H', '--', APPROVED)}~1`); // the throwaway worktree of this test
  rmSync(`${w.state()}/closed/${id}.json`);
  const again = await w.run('1', '--no-wait');
  assert.match(again.out, /written down: your yes to the screens/, again.out + again.err);
  assert.doesNotMatch(again.out, /written down: your yes to the changed words/);
  assert.deepEqual([yesCommits(w, AGREED), yesCommits(w, APPROVED)], [1, 1]);
});

for (const [what, open] of [['the verifier has not run', (pd: string) => rmSync(`${pd}/01-VERIFICATION.md`)], ['a second plan is not built', (pd: string) => writeFileSync(`${pd}/01-02-PLAN.md`, '---\nphase: 01\nplan: 02\n---\n# more\n')]] as const) it(`one stop at the end: not while ${what}; the words are asked by themselves`, async (w) => {
  const { out } = await askedBoth(w, open);
  assert.match(out, /Do you agree that Save waits\?/);
  assert.doesNotMatch(out, /Yes to both/);
});

it('one stop at the end: yes to the words only; the pictures are asked alone', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, '2');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /written down: your yes to the changed words[\s\S]*Are they right\?/);
  assert.ok(existsSync(AGREED.replace('.planning/phases/01-x', pd)) && !existsSync(`${pd}/01-UI-APPROVAL.md`));
});

it('one stop at the end: own words write neither, the mend job gets them with both parts, and both are asked again', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, 'the button is too small');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
  const mend = w.calls().filter((c) => c.kind === 'mend')[0]?.ask ?? '';
  assert.match(mend, /the button is too small[\s\S]*Do you agree that Save waits\?[\s\S]*Look at the pictures/);
  assert.match(r.out, /You said: "the button is too small"\. The job changed nothing[\s\S]*Do you agree that Save waits\?[\s\S]*1\. Yes to both/);
});

it('one stop at the end: "Stop here" writes nothing and ends', async (w) => {
  const { pd, id } = await askedBoth(w);
  await w.run('answer', id, '3');
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`), r.out + r.err);
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
});

it('one stop at the end: other pictures or words since the question: the yes is thrown away, both', async (w) => {
  const { pd, id } = await askedBoth(w);
  pictures(w, 'cap2');
  await w.run('answer', id, '1');
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`), r.out + r.err);
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
});

/** a phase without screens that did every step: only the finish is open. `script` = the project's tests */
function ready(w: World, script = 'exit 0'): string {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t), main = `${w.root}/main`;
  writeFileSync(`${w.root}/step.sh`, `echo ran >> "${w.root}/tests-ran"\n${script}\n`);
  writeFileSync(`${main}/.gsd.conf`, readFileSync(`${main}/.gsd.conf`, 'utf8').replace('foreman_until = execute\n', `acceptance = off\nfilm = off\ntest = sh ${w.root}/step.sh\n`));
  w.git(main, 'commit', '-qam', 'conf');
  w.git(main, 'push', '-q', 'origin', 'main');
  w.git(w.wt, 'merge', '-q', '--ff-only', 'main');
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${readFileSync(`${pd}/01-01-PLAN.md`, 'utf8')}\nfolded in\n`);
  put('01-01-SUMMARY.md', '---\nphase: 01\nplan: 01\n---\ndone\n');
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: complete\n---\n');
  put('01-REVIEW.md', '---\nstatus: clean\n---\n');
  put('01-SECURITY.md', '---\nstatus: verified\nthreats_open: 0\n---\n');
  put('01-VALIDATION.md', '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  writeFileSync(`${w.wt}/app.js`, 'code\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'built');
  return w.git(w.wt, 'rev-parse', 'HEAD');
}

const FIN = /gsdt-foreman answer (1-finish-\S+)/;
const askedFinish = async (w: World): Promise<string> => { const r = await w.run('1', '--no-wait'); assert.equal(r.rc, 3, r.out + r.err); return FIN.exec(r.out)?.[1] ?? assert.fail(r.out + r.err); };
const onOrigin = (w: World): string => w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main');
/** merges of the phase on the remote: never more than one */
const merged = (w: World): number => w.git(w.root, '--git-dir=remote.git', 'log', '--merges', '--format=%s', 'main').split('\n').filter((x) => x.startsWith('Merge phase-1-x')).length;
/** from the main checkout: the worktree may be gone */
const fromMain = (w: World): { rc: number | null; out: string; err: string } => { const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'foreman', '1', '--no-wait'], { cwd: `${w.root}/main`, env: w.env, encoding: 'utf8', timeout: 60_000 }); return { rc: r.status, out: r.stdout, err: r.stderr }; };
/** starts it, waits until the finish stands at `file`, then kills the foreman; `all` = its watcher and the finish too */
async function killedAt(w: World, file: string, all: boolean): Promise<void> {
  const c = w.start('1', '--no-wait');
  await until(() => existsSync(`${w.root}/${file}`), 90_000);
  const d = `${w.state()}/finish/1`, read = (f: string): { pid: number }[] => [JSON.parse(readFileSync(`${d}/${f}`, 'utf8'))].flat();
  if (all) await new Promise((done) => setTimeout(done, 600)); // the watcher has seen them all
  // all of them with one command: one that outlives the others would still tidy up after itself
  spawnSync('kill', ['-9', String(c.pid), ...(all ? [...read('who.json'), ...read('seen.json')].map((p) => String(p.pid)) : [])]);
  await until(() => c.signalCode !== null);
}
const HANG = (file: string, when = ':'): string => `if ${when} && [ ! -e "$ROOT/${file}" ]; then : > "$ROOT/${file}"; while [ ! -e "$ROOT/go-on" ]; do sleep 0.1; done; fi`;
const onMerge = '! git symbolic-ref -q HEAD > /dev/null';

it('the finish: asked with the proof, the branch and the base; after the yes the program merges and pushes, and no job did', async (w) => {
  const sha = ready(w, `env > "${w.root}/env"`), before = onOrigin(w);
  w.env.GSD_SKIP_GUARD = '1';
  const one = await w.run('1', '--no-wait'), id = FIN.exec(one.out)?.[1] ?? '';
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /ready to finish/);
  assert.match(one.out, /Merge phase-1-x into main[\s\S]*pushed[\s\S]*proof of phase 1: [\s\S]*finding plan F1: no answer/);
  assert.match(one.out, /2\. Not yet \(recommended\)/, 'a proof is open');
  assert.match(readFileSync(/The whole proof: (\S+)/.exec(one.out)?.[1] ?? '', 'utf8'), /Look at these/);
  assert.equal(onOrigin(w), before, 'nothing before the yes');
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(two.out, /phase 1 is in main/);
  assert.equal(merged(w), 1);
  w.git(w.root, '--git-dir=remote.git', 'merge-base', '--is-ancestor', sha, 'main');
  assert.ok(!existsSync(w.wt));
  assert.deepEqual(kinds(w).filter((k) => k !== 'probe'), []);
  assert.doesNotMatch(readFileSync(`${w.root}/env`, 'utf8'), /^(GSD_SKIP_GUARD|GSDT_JOB)=/m);
  assert.doesNotMatch(readFileSync(`${w.state()}/finish/1/ask.json`, 'utf8'), /must-not-reach-a-job/, 'the environment of the owner is not written to the disk');
  const three = fromMain(w);
  assert.equal(three.rc, 0, three.out + three.err);
  assert.match(three.out, /phase 1 is in main/);
});

/** a stand-in for GSD Core in this test's own folder, with Core's own rule: a skipped check holds the phase, unless its reason begins with "Deferred follow-up" */
function core(w: World): void {
  writeFileSync(`${w.root}/bin/gsd_run`, `#!/usr/bin/env node
const a=process.argv.slice(2),say=o=>console.log(JSON.stringify(o));
if(a[0]==='runtime-identity')say({packageName:'@opengsd/gsd-core'});
else if(a[1]==='verification.resolve-file')console.log('01-VERIFICATION.md');
else if(a[1]==='verification.status')say({status:'passed'});
else if(a[1]==='uat-passed'){const ok=/^reason: ["']?deferred follow-up\\b/im.test(require('node:fs').readFileSync('.planning/phases/01-x/01-UAT.md','utf8'));if(!/result: skipped/.test(require('node:fs').readFileSync('.planning/phases/01-x/01-UAT.md','utf8'))){say({passed:true,blockers:[]});process.exit(0)}say({passed:ok,blockers:ok?[]:['01-UAT.md: test 1 (skipped)']});if(!ok)process.exit(1)}
else process.exit(1);
`);
  chmodSync(`${w.root}/bin/gsd_run`, 0o755);
}
const walkedLater = (reason: string): string => `---\nstatus: complete\n---\n\n## Tests\n\n### 1. A screen reader reads the new name\nresult: skipped\nreason: ${reason}\ndeferred_until: external\n`;
/** only verify-work and the finish are open; its job writes the check it cannot make as open */
function byHandLater(w: World, reason: string): void {
  ready(w);
  const map = `${w.wt}/.planning/ROADMAP.md`;
  writeFileSync(map, readFileSync(map, 'utf8').replace('- [ ] **Phase 1', '- [x] **Phase 1'));
  w.git(w.wt, 'rm', '-q', '.planning/phases/01-x/01-UAT.md');
  w.git(w.wt, 'commit', '-qam', 'no walk yet');
  w.ways({ verify: w.does('later', `put('UAT.md',${JSON.stringify(walkedLater(reason))});done()`) });
}

it('checks by hand are later by themselves: the job is told not to ask, and the finish question names each one as not passed', async (w) => {
  byHandLater(w, 'Deferred follow-up: by hand, later: no screen reader here');
  core(w);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const told = w.calls().find((c) => c.kind === 'verify')?.ask ?? '';
  assert.match(told, /do not ask whether it is checked now or later/);
  assert.match(told, /reason: Deferred follow-up: by hand, later: /, 'the only words GSD Core lets a skipped check pass with');
  assert.match(told, /deferred_until: external/);
  assert.doesNotMatch(told, /they check now/);
  assert.match(r.out, /Merge [\s\S]*Not checked, so not passed[^\n]*\n\s+- A screen reader reads the new name \(skipped\)/);
  assert.match(r.out, /A screen reader reads the new name \(skipped\): .*no screen reader here/, 'and what to do for it');
  assert.equal(allIds(r.out).length, 1, 'the finish is the only question');
});

it('a check for a person that the job drops or calls passed is named before the merge', async (w) => {
  byHandLater(w, 'Deferred follow-up: by hand, later: no screen reader here');
  core(w);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-VERIFICATION.md`, '---\nstatus: human_needed\nhuman_verification:\n  - test: "A screen reader reads the new name"\n    expected: "Listen to it"\n  - test: "A look in Safari"\n    expected: "Open the page there"\n---\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'two checks for a person');
  w.ways({ verify: w.does('passes', `put('UAT.md','---\\nstatus: complete\\n---\\n\\n## Tests\\n\\n### 1. A screen reader reads the new name\\nresult: pass\\n');done()`) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Merge [\s\S]*A screen reader reads the new name[^\n]*now says passed[^\n]*Listen to it/, r.out + r.err);
  assert.match(r.out, /A look in Safari[^\n]*is gone[^\n]*Open the page there/);
});

it('a check by hand that GSD Core still holds the phase for opens nothing: no finish question', async (w) => {
  byHandLater(w, 'by hand, later: no screen reader here');
  core(w);
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, /Merge /, r.out + r.err);
  assert.equal(merged(w), 0);
});

it('the screens: the same pictures keep the yes, the finish says so, and a new point is asked by itself', async (w) => {
  const pd = shown(w);
  writeFileSync(`${pd}/01-SECURITY.md`, '---\nstatus: verified\nthreats_open: 0\n---\n');
  writeFileSync(`${pd}/01-VALIDATION.md`, '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'checked');
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /The screens of phase 1 are built and checked/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /Merge /, two.out + two.err);
  assert.doesNotMatch(two.out, /yes to the screens still holds/);
  // a new sheet of the same pictures, as a new check makes it
  writeFileSync(`${pd}/01-SHOTS/index.html`, '<p>later</p><img src="home-375-aaaaaa.png"><img src="cart-375-bbbbbb.png">\n');
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'a mend that changed no picture');
  const three = await w.run('1', '--no-wait');
  assert.match(three.out, /Merge [\s\S]*Your yes to the screens still holds/, three.out + three.err);
  assert.doesNotMatch(three.out, /The screens of phase/);
  byHand(w, AUDIT, audit('no date is shown', 'later', 'outside: from before; to-do: .planning/todos/date.md'));
  const four = await w.run('1', '--no-wait');
  assert.equal(four.rc, 3, four.out + four.err);
  assert.match(four.out, /pictures of phase 1 are the same as at your yes[\s\S]*New on the sheet since then:\n\s+- no date is shown \(UX-1, high\)/);
  assert.doesNotMatch(four.out, /are built and checked|Merge /);
  assert.equal(allIds(four.out).length, 1);
});

it('the finish: "not yet" and own words merge nothing; the next start asks again', async (w) => {
  ready(w);
  const before = onOrigin(w);
  await w.run('answer', await askedFinish(w), 'yes but first make the title blue');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 1, two.out + two.err);
  assert.match(two.err, /make the title blue/);
  await w.run('answer', await askedFinish(w), '2');
  await askedFinish(w);
  assert.equal(onOrigin(w), before);
});

it('the finish: a yes is for one commit: with a new one the answer is refused, and the owner is asked about that', async (w) => {
  ready(w);
  const id = await askedFinish(w), before = onOrigin(w);
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'later');
  assert.equal((await w.run('answer', id, '1')).rc, 1);
  const next = await askedFinish(w);
  assert.notEqual(next, id);
  assert.equal((await w.run('answer', next, '1')).rc, 0);
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'after the yes');
  const last = await askedFinish(w);
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('base = main', 'base = other'));
  assert.equal((await w.run('answer', last, '1')).rc, 1, 'another base');
  assert.equal(onOrigin(w), before);
});

it('the finish: it landed but was not tidied, and the base was moved back since: the old yes merges nothing', async (w) => {
  ready(w);
  const before = onOrigin(w);
  await w.run('answer', await askedFinish(w), '1');
  writeFileSync(`${w.root}/remote.git/hooks/post-receive`, `#!/bin/sh\n: > "${w.root}/pushed"\nsleep 30\n`, { mode: 0o755 });
  await killedAt(w, 'pushed', true);
  rmSync(`${w.root}/remote.git/hooks/post-receive`);
  writeFileSync(`${w.state()}/finish/1/result.json`, '{"landed":true,"code":1,"why":"x"}');
  w.git(w.root, '--git-dir=remote.git', 'update-ref', 'refs/heads/main', before);
  const r = fromMain(w);
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /not in main any more/);
  assert.equal(onOrigin(w), before);
});

it('the finish: it landed, the worktree was kept, and the branch has newer commits: said, and they stay', async (w) => {
  ready(w, `echo x > "${w.wt}/note.txt"`);
  await w.run('answer', await askedFinish(w), '1');
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  assert.match(one.out, /worktree was kept/);
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'newer');
  const r = fromMain(w);
  assert.match(r.out, /newer commits[\s\S]*phase 1 is in main/, r.out + r.err);
  assert.ok(existsSync(w.wt));
});

it('the finish: changes that are not committed, or commits that only the local base has: a stop with the reason, no question', async (w) => {
  ready(w);
  writeFileSync(`${w.wt}/app.js`, 'changed\n');
  const a = await w.run('1', '--no-wait');
  assert.equal(a.rc, 1, a.out);
  assert.match(a.err, /not committed[\s\S]*app\.js/);
  w.git(w.wt, 'checkout', '-q', '--', 'app.js');
  w.git(`${w.root}/main`, 'commit', '-q', '--allow-empty', '-m', 'mine');
  const b = await w.run('1', '--no-wait');
  assert.equal(b.rc, 1, b.out);
  assert.match(b.err, /1 commit[\s\S]*origin does not have/);
});

it('the finish: the phase clashes with the base: said with the files, and no yes is asked for that cannot work', async (w) => {
  ready(w);
  const R = `${w.root}/main`;
  writeFileSync(`${R}/app.js`, 'another\n');
  w.git(R, 'add', 'app.js');
  w.git(R, 'commit', '-q', '-m', 'theirs');
  w.git(R, 'push', '-q', 'origin', 'main');
  const before = onOrigin(w), r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /cannot be merged[\s\S]*app\.js[\s\S]*merge/);
  assert.doesNotMatch(r.out, /\? Merge/);
  assert.equal(onOrigin(w), before);
  assert.equal(w.git(w.wt, 'status', '--porcelain').trim(), '');
});

it('the finish: it fails: nothing is merged, the reason is said, the yes is used up and the next question says why', async (w) => {
  ready(w, 'echo "zero is broken"; exit 1');
  const before = onOrigin(w);
  await w.run('answer', await askedFinish(w), '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 1, two.out + two.err);
  assert.match(two.err, /tests failed/);
  assert.equal(onOrigin(w), before);
  const three = await w.run('1', '--no-wait');
  assert.equal(three.rc, 3, three.out + three.err);
  assert.match(three.out, /The last try did not land[\s\S]*tests failed/);
  assert.equal(readFileSync(`${w.root}/tests-ran`, 'utf8').trim().split('\n').length, 1, 'no second try without a new yes');
});

it('the finish: the foreman is killed while the tests run: the finish goes on, and the next start waits for it', async (w) => {
  ready(w, HANG('in-tests').replaceAll('$ROOT', w.root));
  await w.run('answer', await askedFinish(w), '1');
  await killedAt(w, 'in-tests', false);
  spawn('sh', ['-c', `sleep 1.5; : > '${w.root}/go-on'`], { stdio: 'ignore' }); // fromMain holds this process
  const r = fromMain(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /phase 1 is in main/);
  assert.equal(merged(w), 1);
});

for (const [name, when, file] of [['before the merge', ':', 'in-tests'], ['after the merge and before the push', onMerge, 'on-merge']] as const) {
  it(`the finish: everything is killed ${name}: nothing landed, the worktree is on its branch, the owner is asked again, and it lands once`, async (w) => {
    const sha = ready(w, HANG(file, when).replaceAll('$ROOT', w.root)), before = onOrigin(w);
    await w.run('answer', await askedFinish(w), '1');
    await killedAt(w, file, true);
    const r = fromMain(w);
    assert.equal(r.rc, 3, r.out + r.err);
    assert.match(r.out, /The last try did not land/);
    assert.equal(onOrigin(w), before);
    assert.equal(w.git(w.wt, 'branch', '--show-current'), 'phase-1-x');
    assert.equal(w.git(w.wt, 'rev-parse', 'HEAD'), sha);
    if (file === 'on-merge') assert.match(w.git(w.wt, 'for-each-ref', '--format=%(refname)', 'refs/gsdt/interrupted'), /interrupted\/phase-1-x-/);
    await w.run('answer', FIN.exec(r.out)?.[1] ?? '', '1');
    const two = await w.run('1', '--no-wait');
    assert.equal(two.rc, 0, two.out + two.err);
    assert.equal(merged(w), 1);
  });
}

it('the finish: everything is killed after the push: the next start sees that it landed, tidies up and merges nothing; a silent remote is not guessed about', async (w) => {
  ready(w);
  await w.run('answer', await askedFinish(w), '1');
  writeFileSync(`${w.root}/remote.git/hooks/post-receive`, `#!/bin/sh\n: > "${w.root}/pushed"\nsleep 30\n`, { mode: 0o755 });
  await killedAt(w, 'pushed', true);
  rmSync(`${w.root}/remote.git/hooks/post-receive`);
  const at = onOrigin(w);
  renameSync(`${w.root}/remote.git`, `${w.root}/away.git`);
  const no = fromMain(w);
  assert.equal(no.rc, 1, no.out + no.err);
  assert.match(no.err, /origin does not answer/);
  renameSync(`${w.root}/away.git`, `${w.root}/remote.git`);
  const r = fromMain(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /only the tidying[\s\S]*phase 1 is in main/);
  assert.equal(merged(w), 1);
  assert.equal(onOrigin(w), at);
  assert.ok(!existsSync(w.wt), r.out + r.err);
});

it('the finish: only the outer program is killed: what it started ends too, before the owner is asked again', async (w) => {
  ready(w, `echo $$ > "${w.root}/pid"\n${HANG('in-tests').replaceAll('$ROOT', w.root)}`);
  await w.run('answer', await askedFinish(w), '1');
  const c = w.run('1', '--no-wait');
  await until(() => existsSync(`${w.root}/in-tests`));
  spawnSync('pkill', ['-9', '-f', `launch.mjs finish phase-1-x --repo ${w.root}/main`]);
  const r = await c;
  assert.equal(r.rc, 1, r.out + r.err);
  assert.equal(spawnSync('kill', ['-0', readFileSync(`${w.root}/pid`, 'utf8').trim()]).status, 1, 'its tests still run');
  assert.equal(merged(w), 0);
  await askedFinish(w);
});

it('the finish: killed when all was done and only the result was not written: nothing runs again', async (w) => {
  ready(w);
  await w.run('answer', await askedFinish(w), '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  const at = onOrigin(w), d = w.state();
  rmSync(`${d}/finish/1/result.json`);
  rmSync(`${d}/closed`, { recursive: true, force: true });
  const r = fromMain(w);
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /phase 1 is in main/);
  assert.equal(onOrigin(w), at);
  assert.ok(!existsSync(`${d}/finish/2`));
});

it('the screens: one question with the pictures; after the yes, code writes it down and commits it, and no job did', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /The screens of phase 1 are built and checked[\s\S]*index\.html/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  assert.equal((await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /written down: your yes to the screens/, two.out + two.err);
  assert.match(readFileSync(`${w.wt}/${APPROVED}`, 'utf8'), /status: approved[\s\S]*capture: cap1/);
  assert.match(w.git(w.wt, 'log', '-1', '--format=%s', '--', APPROVED), /the owner's yes to the screens \(gsdt-foreman 1-ui-approve-/);
  assert.equal(kinds(w).filter((k) => k === 'ui-approve').length, 0);
});

it('the screens: "no" in words goes to a job that mends; then they are checked again, and the old answer counts no more', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  await w.run('answer', id, 'the button is too small');
  await w.run('1', '--no-wait');
  const mend = w.calls().find((c) => c.kind === 'mend')?.ask ?? '';
  assert.match(mend, /What the owner said is wrong with them: the button is too small/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: an answer to other pictures is refused, and the owner is asked about the new ones', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  pictures(w, 'cap2');
  const a = await w.run('answer', id, '1');
  assert.equal(a.rc, 1);
  assert.match(a.err, /what it showed changed/);
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.notEqual(ID.exec(two.out)?.[1], id);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: a crash after the command and before its commit: the next start commits the yes, once', async (w) => {
  shown(w);
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const c = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'approve', '1'], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);
  assert.match(w.git(w.wt, 'status', '--porcelain'), /01-UI-APPROVAL\.md/);
  await w.run('1', '--no-wait');
  await w.run('1', '--no-wait');
  assert.equal(w.git(w.wt, 'log', '--format=%s', '--', APPROVED).split('\n').length, 1);
  assert.doesNotMatch(w.git(w.wt, 'status', '--porcelain'), /UI-APPROVAL/);
});

/** the question about the screens, asked; its id */
async function asked(w: World): Promise<string> {
  shown(w);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  return ID.exec(r.out)?.[1] ?? '';
}
const commitsOf = (w: World, f: string): number => w.git(w.wt, 'log', '--format=%s', '--', f).split('\n').filter((l) => l !== '').length;

it('the screens: a crash after the commit of the yes writes it down no second time', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, APPROVED), 1);
  rmSync(`${w.state()}/closed/${id}.json`); // killed before this one was written
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, APPROVED), 1);
  assert.ok(existsSync(`${w.state()}/closed/${id}.json`));
});

it('the screens: after repairs the yes ends the count, and that line is committed too', async (w) => {
  shown(w);
  const rounds = '.planning/phases/01-x/01-UI-ROUNDS.md';
  writeFileSync(`${w.wt}/${rounds}`, '# Repair rounds of the screens\n\nrepair: 1 | 2026-01-01 | cap0 | x | - | R1\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'round');
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  assert.match(readFileSync(`${w.wt}/${rounds}`, 'utf8'), /^yes: /m);
  assert.doesNotMatch(w.git(w.wt, 'status', '--porcelain'), /UI-ROUNDS|UI-APPROVAL/);
});

it('the screens: "stop here" ends this foreman, and the next one asks again', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '2');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.notEqual(ID.exec(r.out)?.[1], id);
  assert.match(r.out, /The screens of phase 1 are built and checked/);
});

it('the screens: a yes counts only for the sheet that was shown, not for one made after it', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  const mark = path.join(w.git(w.wt, 'rev-parse', '--absolute-git-dir'), 'gsdt-shown-gallery-01');
  writeFileSync(mark, `${readFileSync(mark, 'utf8')}\nother`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.notEqual(ID.exec(r.out)?.[1], id);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  // the review of the pictures is part of what the owner saw
  const two = ID.exec(r.out)?.[1] ?? '', f = `${w.wt}/.planning/phases/01-x/01-UI-REVIEW.md`;
  writeFileSync(f, `${readFileSync(f, 'utf8')}\nit is worse than it looks\n`);
  assert.match((await w.run('answer', two, '1')).err, /what it showed changed/);
});

it('the screens: a yes that cannot be written down stops the run, says why, and asks nothing again', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  mkdirSync(`${w.wt}/${APPROVED}`);
  for (let i = 0; i < 2; i++) {
    const r = await w.run('1', '--no-wait');
    assert.equal(r.rc, 1, r.out + r.err);
    assert.match(r.err, /your yes to the screens could not be written down/);
    assert.doesNotMatch(r.out, ID);
  }
  rmSync(`${w.wt}/${APPROVED}`, { recursive: true });
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, APPROVED), 1, 'mended: the same yes counts');
});

it('a late job asks for one more round: the owner sees what the choice writes down, code writes it, the other question stands alone', async (w) => {
  const pd = shown(w);
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  w.ways({ ui: 'round' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 3, one.out + one.err);
  const first = ID.exec(one.out)?.[1] ?? '';
  assert.match(one.out, /Who tries the phone/);
  assert.doesNotMatch(one.out, /goes into the plan/, 'only the questions about the review sort findings');
  await w.run('answer', first, 'I do');
  const two = await w.run('1', '--no-wait'), second = ID.exec(two.out)?.[1] ?? '';
  assert.match(two.out, /Keep editing[^\n]*\n\s+this choice writes down: your word for one more round/);
  await w.run('answer', second, '1');
  w.ways({ ui: 'question' });
  await w.run('1', '--no-wait');
  const rounds = '.planning/phases/01-x/01-UI-ROUNDS.md';
  assert.match(readFileSync(`${w.wt}/${rounds}`, 'utf8'), new RegExp(`^repair: 1 .*${second}`, 'm'));
  assert.equal(commitsOf(w, rounds), 1);
  const told = w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '';
  assert.match(told, /Who tries the phone\?[\s\S]*I do/);
  // the look changed: the word for that round is no word for the next
  uiFixLook(pd, '01', 'cap1', 'bad', 'R1 R2 R3 R4 R5 R6 R7 R8 R9');
  w.git(w.wt, 'commit', '-qam', 'another look');
  const open = /answer (\S+)/.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', open, 'red');
  await w.run('1', '--no-wait');
  assert.doesNotMatch(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /One more round\?/);
});

it('a review that was complete when an earlier foreman died is taken over: committed, and Codex is not paid again', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  const run = reviewRunDirectory(w.wt, pd, '01', 'codex');
  writeFileSync(`${run}/gsd-review-prompt.md`, reviewPrompt(w.wt, pd, '1', '01'));
  saveReview(run, '## 01-01\n\nHIGH: no test for zero, and that is long enough to be a review of its own\n', 'm');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(readFileSync(`${pd}/01-REVIEWS.md`, 'utf8'), /no test for zero/);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', pd), '');
  assert.deepEqual(kinds(w), ['prepare']);
});

it('a yes is never written through a link, and one that fails does not hold up the next', async (w) => {
  const id = await asked(w);
  await w.run('answer', id, '1');
  const other = `${w.root}/other.md`;
  writeFileSync(other, 'of somebody else\n');
  symlinkSync(other, `${w.wt}/${APPROVED}`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /01-UI-APPROVAL\.md is a link/);
  assert.equal(readFileSync(other, 'utf8'), 'of somebody else\n');
  rmSync(`${w.wt}/${APPROVED}`);
  // two answered questions of a job: the first cannot be written down (no owner test here), the second is
  const pd = `${w.wt}/.planning/phases/01-x`;
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  const ask = (step: string, records: string, over: string[]) => saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step, commit: '', over, ask: [{ text: step, options: [{ label: 'Yes', effect: 'e', records }, { label: 'No', effect: 'e' }], recommended: 1 }] }).id;
  const [a, b] = [ask('job-008-acceptance-yes1', 'accept_fail:A1', ['01-UI-CHECK.md']), ask('job-008-acceptance-yes2', 'repair_round', ['01-UI-LOOK.md', '01-UX-AUDIT.md'])];
  for (const x of [a, b]) assert.equal((await w.run('answer', x, '1')).rc, 0);
  const two = await w.run('1', '--no-wait');
  const why = (x: string): string => (JSON.parse(readFileSync(`${w.state()}/closed/${x}.json`, 'utf8')) as { why: string }).why;
  assert.match(why(a), /could not be written down/, two.out + two.err);
  assert.equal(why(b), 'used');
});

it('a job that went too far and asked: once the owner has looked, its question is asked, and the job is not paid again', async (w) => {
  const pd = shown(w);
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  w.ways({ ui: 'toofar' });
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 1, one.out + one.err);
  assert.doesNotMatch(one.out, /Which colour/);
  rmSync(`${pd}/01-UI-AGREED.md`);
  const two = await w.run('1', '--no-wait', '--seen', '002-ui-look'.replace('002', /job (\d+)-/.exec(one.err)?.[1] ?? ''));
  assert.equal(two.rc, 3, two.out + two.err);
  assert.match(two.out, /Which colour/);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1);
});

// ── "leave it as it is": written by code right after the answer, with the finding's own text (docs/plan-foreman-leave-it.md)
const AUDIT = '.planning/phases/01-x/01-UX-AUDIT.md', LOOK = '.planning/phases/01-x/01-UI-LOOK.md', ANSWERS = '.planning/phases/01-x/01-FINDINGS.md';
const DATE = 'there is no date column', TOTAL = 'the total is wrong';
const audit = (impact: string, state = 'open', last = '-'): string => `# Audit\n\n## Findings\n\nUX-1 | high | Visits | open the list | seen twice | ${impact} | mend it | ${state} | ${last}\n`;
const leave = (key: string, text = 'May it stay?'): object => ({ text, options: [{ label: 'Leave it', effect: 'it stays', records: `leave:${key}` }, { label: 'Mend it', effect: 'a job does it' }], recommended: 1 });
const asks = (...q: object[]): string => `q(...${JSON.stringify(q)})`;
const has = (w: World, f: string): string => (existsSync(`${w.wt}/${f}`) ? readFileSync(`${w.wt}/${f}`, 'utf8') : '');
const byHand = (w: World, f: string, t: string): void => { writeFileSync(`${w.wt}/${f}`, t); w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', 'by hand'); };
/** the look with these lines bad: `/ R4` → what is wrong. R1 stays bad, so there is always one more job of this step */
const looks = (w: World, bad: Record<string, string>): void => {
  uiFixLook(`${w.wt}/.planning/phases/01-x`, '01', 'cap1');
  let page = '';
  const t = has(w, LOOK).split('\n').map((l) => {
    page = /^## (\S+) at/.exec(l)?.[1] ?? page;
    const id = /^- (R\d+):/.exec(l)?.[1] ?? '', why = { '/ R1': 'too small', ...bad }[`${page} ${id}`];
    return why === undefined ? l : `- ${id}: bad — ${why}`;
  }).join('\n');
  byHand(w, LOOK, t);
};
/** the audit's UX-1 with the job that asks about it; the id of the question */
async function askedLeave(w: World): Promise<string> {
  shown(w);
  looks(w, {});
  byHand(w, AUDIT, audit(DATE));
  w.ways({ ui: w.does('ask', asks(leave('UX-1'))) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, new RegExp(DATE), 'the owner reads the finding itself, not only the words of the job');
  return ID.exec(r.out)?.[1] ?? '';
}
const ownersOf = (w: World, f: string): string[] => has(w, f).split('\n').filter((l) => /\bowner:/.test(l));

it('leave it: from the question to the written line and the next job, nothing stops an honest run', async (w) => {
  const id = await askedLeave(w);
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()") });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: that UX-1 .*stays as it is/, r.out + r.err);
  assert.match(has(w, AUDIT), new RegExp(`^UX-1 \\| high \\| Visits \\| open the list \\| seen twice \\| ${DATE} \\| mend it \\| accepted \\| owner: the owner \\(${id}\\): Leave it$`, 'm'));
  assert.match(w.git(w.wt, 'log', '-1', '--format=%s', '--', AUDIT), new RegExp(`\\(gsdt-foreman ${id}\\)`));
  assert.equal(commitsOf(w, AUDIT), 2);
  const told = w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '';
  assert.match(told, /May it stay\?[\s\S]*Leave it/);
  assert.match(told, /never write, change or move a line that gives the owner's word/i);
  assert.doesNotMatch(told, /you write that one yourself/);
  assert.doesNotMatch(r.err, /owner's yes in/);
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /The screens of phase 1 are built and checked[\s\S]*Left as it is, on your word:\n\s+- UX-1: there is no date column/);
});

/** the audit's UX-1 left as it is, everything checked: the id of the question about the screens */
async function askedScreens(w: World): Promise<string> {
  await w.run('answer', await askedLeave(w), '1');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()") });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Left as it is, on your word:\n\s+- UX-1/, r.out + r.err);
  return ID.exec(r.out)?.[1] ?? '';
}
const lastAsk = (w: World): string => w.calls().filter((c) => c.kind !== 'probe').at(-1)?.ask ?? '';

it('the screens: words that name a finding left before: the owner is asked about its line, and "mend it" takes it out', async (w) => {
  await w.run('answer', await askedScreens(w), 'Not yet. ux-1: mend it after all, and make the title bigger');
  const jobs = w.calls().length;
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /UX-1[\s\S]*Mend it after all[\s\S]*Leave it as it is/);
  assert.match(r.out, new RegExp(`as it is written:[\\s\\S]*${DATE}`));
  assert.equal(w.calls().slice(jobs).filter((c) => c.kind !== 'probe').length, 0, 'no job before the owner has settled it');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  await w.run('answer', id, '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /written down: that UX-1 .*is mended after all/, two.out + two.err);
  assert.equal(has(w, AUDIT), audit(DATE), 'the row is open again');
  assert.match(lastAsk(w), /make the title bigger/, 'all that the owner said goes to the job');
  assert.match(lastAsk(w), /Mend it after all/);
  assert.doesNotMatch(lastAsk(w), /May it stay\?/, 'the older word is not told any more');
});

it('the screens: two findings that were left are named: the owner is asked about both before any job', async (w) => {
  const id = await askedScreens(w);
  await w.run('answer', id, 'UX-1 and UX-2: mend them after all');
  // the second one, left on the owner's word too, before the foreman reads the words
  byHand(w, AUDIT, `${has(w, AUDIT)}UX-2 | low | Visits | scroll | seen once | the head goes away | keep it | accepted | owner: the owner (1-job-x): Leave it as it is\n`);
  const st = `${w.state()}/questions/`, set = JSON.parse(readFileSync(`${st}${readdirSync(st).find((f) => f.startsWith('1-ui-approve'))}`, 'utf8')) as { id: string; pd: string; over: string[]; about: string };
  mkdirSync(`${w.state()}/edits`, { recursive: true });
  writeFileSync(`${w.state()}/edits/${set.id}@hand.json`, JSON.stringify({ from: set.about, to: aboutHash(set.pd, set.over) }));
  const jobs = w.calls().length, one = await w.run('1', '--no-wait');
  assert.match(one.out, /name UX-1/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  looks(w, {}); // the next step is another one now, as an opened finding does it in a whole audit
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /name UX-2/, two.out + two.err);
  assert.equal(w.calls().slice(jobs).filter((c) => c.kind !== 'probe').length, 0);
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 0);
});

const setsOf = (w: World): { id: string; step: string; over?: string[]; questions: { shows?: string }[] }[] => readdirSync(`${w.state()}/questions`).map((f) => JSON.parse(readFileSync(`${w.state()}/questions/${f}`, 'utf8')));
/** a change after which the question about the screens still holds, as the foreman's own edits are noted (ownEdit) */
function carried(w: World, f: () => void): void {
  const set = JSON.parse(readFileSync(`${w.state()}/questions/${readdirSync(`${w.state()}/questions`).filter((x) => x.startsWith('1-ui-approve')).at(-1)}`, 'utf8')) as { id: string; pd: string; over: string[] }, from = aboutHash(set.pd, set.over);
  f();
  mkdirSync(`${w.state()}/edits`, { recursive: true });
  writeFileSync(`${w.state()}/edits/${set.id}@${readdirSync(`${w.state()}/edits`).length}.json`, JSON.stringify({ from, to: aboutHash(set.pd, set.over) }));
}
const TITLE = "fs.appendFileSync('title.txt','x');git('add .');git('commit -qm title')";

it('the screens: killed between the two questions about named findings: the second one is still asked, before any job', async (w) => {
  const id = await askedScreens(w), also = `UX-2 | low | Visits | scroll | seen once | the head goes away | keep it | accepted | owner: the owner (1-job-x): Leave it as it is\n`;
  await w.run('answer', id, 'UX-1 and UX-2: mend them after all');
  carried(w, () => byHand(w, AUDIT, `${has(w, AUDIT)}${also}`));
  const one = await w.run('1', '--no-wait');
  for (const x of setsOf(w)) if (x.over?.[0]?.endsWith('#UX-2')) rmSync(`${w.state()}/questions/${x.id}.json`); // never saved
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  carried(w, () => looks(w, {})); // another step is next now
  const jobs = w.calls().length, two = await w.run('1', '--no-wait');
  assert.match(two.out, /UX-2 \(low\)/, two.out + two.err);
  assert.equal(w.calls().slice(jobs).filter((c) => c.kind !== 'probe').length, 0);
});

it('the screens: what else the owner said goes to the next job only, not to the jobs after new pictures', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1 is fine. Make the title bigger');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '2');
  w.ways({ mend: w.does('title', TITLE) });
  await w.run('1', '--no-wait');
  assert.match(w.calls().filter((c) => c.kind === 'mend').at(-1)?.ask ?? '', /Make the title bigger/);
  pictures(w, 'cap2');
  looks(w, {});
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(w.calls().at(-1)?.kind, 'ui');
  assert.doesNotMatch(lastAsk(w), /Make the title bigger/);
});

it('the screens: a decision that the owner just gave the mending job is not asked for again', async (w) => {
  shown(w);
  byHand(w, AUDIT, audit(DATE)); // not left yet
  const first = await w.run('1', '--no-wait');
  assert.match(first.out, /The screens of phase 1/, first.out + first.err);
  await w.run('answer', ID.exec(first.out)?.[1] ?? '', 'I am not sure about UX-1');
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'Shall the date stay out?'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /Shall the date stay out/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.equal(setsOf(w).filter((x) => x.over?.[0]?.endsWith('#UX-1')).length, 1);
});

it('the screens: the answer to "the job changed nothing" goes on with what was said before; killed in between, or after three rounds, it is still asked', async (w) => {
  shown(w);
  let id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  for (const words of ['make the title bigger', 'the one above the table', 'no, the blue one']) {
    await w.run('answer', id, words);
    w.ways({ mend: 'nothing!' });
    id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  }
  const second = w.calls().filter((c) => c.kind === 'mend')[1]?.ask ?? '';
  assert.match(second, /the one above the table/);
  assert.match(second, /make the title bigger[\s\S]*all good/);
  assert.match(w.calls().filter((c) => c.kind === 'mend')[2]?.ask ?? '', /no, the blue one[\s\S]*make the title bigger[\s\S]*the one above the table/, 'all that was said since');
  const again = await w.run('1', '--no-wait');
  assert.equal(ID.exec(again.out)?.[1], id, again.out + again.err);
  assert.doesNotMatch(again.out, /is stuck/);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 3);
});

it('the screens: killed before the old question was closed: after the yes to the new one, the old words reach no job', async (w) => {
  shown(w);
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'make the title bigger');
  w.ways({ mend: 'nothing!' });
  const id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  rmSync(`${w.state()}/closed`, { recursive: true, force: true }); // never closed
  await w.run('answer', id, '1');
  const jobs = w.calls().length, r = await w.run('1', '--no-wait');
  assert.ok(existsSync(`${w.wt}/${APPROVED}`), r.out + r.err);
  const after = w.calls().slice(jobs).filter((c) => c.kind !== 'probe');
  assert.ok(after.length > 0, 'a job came after the yes');
  for (const c of after) assert.doesNotMatch(c.ask, /make the title bigger/);
});

it('the screens: words that name a left finding, about a sheet that was replaced since: "what holds now?" is asked before any job all the same', async (w) => {
  await w.run('answer', await askedScreens(w), 'mend UX-1');
  sheetMoves(w);
  const jobs = realCalls(w), r = await w.run('1', '--no-wait');
  assert.match(r.out, /name UX-1[\s\S]*What holds now\?/, r.out + r.err);
  assert.equal(realCalls(w), jobs);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-left-')).length, 1);
});

it('the screens: a finding that was left is named, and stays left: the line stands, the job gets the words', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1 is fine. The title is too small');
  const r = await w.run('1', '--no-wait'), id = ID.exec(r.out)?.[1] ?? '';
  assert.match(r.out, /name UX-1[\s\S]*Leave it as it is/);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 0);
  await w.run('answer', id, '2');
  w.ways({ mend: w.does('title', "fs.writeFileSync('title.txt','x');git('add .');git('commit -qm title')") });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(w.calls().find((c) => c.kind === 'mend')?.ask ?? '', /What the owner said is wrong with them: UX-1 is fine\. The title is too small/);
});

it('the screens: the job that mends may ask about a finding that was left', async (w) => {
  await w.run('answer', await askedScreens(w), 'I am not sure any more about the date');
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'Shall the date stay out?'))) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /mend: question/);
  assert.match(r.out, /Shall the date stay out\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  assert.match((await w.run('1', '--no-wait')).out, /written down: that UX-1 .*is mended after all/);
});

// ── "mend it after all" as a choice of the question about the screens (docs/plan-fewer-questions.md, section 5)
const FIXES = "fs.writeFileSync(f('UX-AUDIT.md'),fs.readFileSync(f('UX-AUDIT.md'),'utf8').replace(/open \\| -/g,'fixed | seen'));done()";
const TWO = 'UX-2 | low | Visits | scroll | seen once | the head goes away | keep it | accepted | owner: the owner (1-job-x): Leave it as it is\n';
/** the question about the screens with UX-1 and UX-2 left on the owner's word; its output and its id */
async function askedTwo(w: World): Promise<{ out: string; id: string }> {
  await askedScreens(w);
  byHand(w, AUDIT, `${has(w, AUDIT)}${TWO}`);
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /3\. Mend UX-1 after all[\s\S]*4\. Mend UX-2 after all/, r.out + r.err);
  return { out: r.out, id: ID.exec(r.out)?.[1] ?? '' };
}
const realCalls = (w: World): number => w.calls().filter((c) => c.kind !== 'probe').length;

for (const level of ['careful', 'brave']) it(`the screens: "mend it after all" is a choice: the word goes off the list at once, it is no yes, and nobody asks which one holds (${level})`, async (w) => {
  if (level === 'brave') {
    writeFileSync(`${w.wt}/.planning/phases/01-x/01-SPEC-APPROVAL.md`, 'level: brave — all five lines of the sheet say no\nknown: -\n');
    w.git(w.wt, 'add', '.');
    w.git(w.wt, 'commit', '-qm', 'brave');
  }
  const id = await askedScreens(w), text = (await w.run('questions')).out;
  assert.match(text, /1\. Yes \(recommended\)[\s\S]*2\. Stop here[\s\S]*3\. Mend UX-1 after all: [^\n]*no yes[^\n]*01-UX-AUDIT\.md[^\n]*there is no date column/, text);
  assert.equal((await w.run('answer', id, '3')).rc, 0);
  w.ways({ mend: w.does('fixes', FIXES) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.doesNotMatch(r.out, /What holds now|written down: your yes/);
  const job = w.calls().filter((c) => c.kind === 'ux' || c.kind === 'mend')[0]?.ask ?? '';
  assert.match(job, /Mend UX-1 after all[\s\S]*there is no date column/);
  assert.doesNotMatch(job, /May it stay\?/, 'the older word is told to nobody');
  assert.equal(r.rc, 3);
  assert.match(r.out, /The screens of phase 1 are built and checked/);
  assert.doesNotMatch(r.out, /Left as it is, on your word|\d\. Mend UX-1/);
  assert.equal(ownersOf(w, AUDIT).length, 0);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
  assert.equal(setsOf(w).filter((x) => /^job-(left|more)-/.test(x.step)).length, 0, 'no question between');
});

it('the screens: more than one may be mended: the others are offered once more before any job', async (w) => {
  const { id } = await askedTwo(w), jobs = realCalls(w);
  await w.run('answer', id, '4');
  const one = await w.run('1', '--no-wait'), more = ID.exec(one.out)?.[1] ?? '';
  assert.equal(one.rc, 3, one.out + one.err);
  assert.match(one.out, /Left as it is, on your word:\n\s+- UX-1[\s\S]*1\. No, that is all \(recommended\)[\s\S]*2\. Mend UX-1 after all/);
  assert.equal(realCalls(w), jobs);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  await w.run('answer', more, '2');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 0);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-more-')).length, 1, 'nothing is left to ask about');
  const job = w.calls().filter((c) => c.kind !== 'probe')[jobs]?.ask ?? '';
  assert.match(job, /the head goes away/);
  assert.match(job, /there is no date column/);
});

it('the screens: "No, that is all": the others stay as they are, and it is not asked twice', async (w) => {
  const { id } = await askedTwo(w), jobs = realCalls(w);
  await w.run('answer', id, '3');
  const one = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  w.ways({ mend: w.does('fixes', FIXES) });
  const r = await w.run('1', '--no-wait');
  assert.ok(realCalls(w) > jobs, r.out + r.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(r.out, /Left as it is, on your word:\n\s+- UX-2/);
  assert.equal(setsOf(w).filter((x) => x.step.startsWith('job-more-')).length, 1);
});

it('the screens: own words at "one more?" that name a left finding are asked about, and go to the job', async (w) => {
  const { id } = await askedTwo(w);
  await w.run('answer', id, '3');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'UX-2 too, and make the title bigger');
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /name UX-2[\s\S]*What holds now/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 0);
  assert.match(lastAsk(w), /make the title bigger/);
});

it('the screens: "mend it after all", killed at each place: written once, asked once, nothing lost', async (w) => {
  const { id } = await askedTwo(w), jobs = realCalls(w);
  await w.run('answer', id, '3');
  await w.run('1', '--no-wait');
  const mark = `${w.state()}/stands/${id}@over.json`, more = (): string[] => setsOf(w).filter((x) => x.step.startsWith('job-more-')).map((x) => x.id), n = commitsOf(w, AUDIT);
  assert.ok(existsSync(mark));
  // after the commit, before its mark and before the next question
  rmSync(mark);
  for (const x of more()) rmSync(`${w.state()}/questions/${x}.json`);
  const two = await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), n, two.out + two.err);
  assert.equal(more().length, 1);
  // after the file, before the commit
  w.git(w.wt, 'reset', '-q', '--soft', 'HEAD~1'); // the throwaway worktree of this test
  rmSync(mark);
  const three = await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), n, three.out + three.err);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', AUDIT), '');
  assert.deepEqual([more().length, ownersOf(w, AUDIT).length, realCalls(w) - jobs], [1, 1, 0]);
});

it('the screens: "leave it" said after "mend it after all" is the newest word: it stands, no job mends, and the screens are asked about again', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  w.ways({ ux: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))), mend: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /It costs a week/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const jobs = realCalls(w), two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 3, two.out + two.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.equal(realCalls(w), jobs, 'nothing is to be mended any more');
  assert.match(two.out, /The screens of phase 1 are built and checked[\s\S]*UX-1[\s\S]*Mend UX-1 after all/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: "mend it after all" counts only for the finding that was read: another text under the number keeps its word', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  const other = audit(TOTAL, 'accepted', 'owner: the owner (1-job-y): Leave it');
  byHand(w, AUDIT, other);
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /not written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.equal(has(w, AUDIT), other);
  assert.match(r.out, new RegExp(`Mend UX-1 after all: [^\\n]*${TOTAL}`));
});

it('the screens: words that name a finding are not asked about when a newer answer has settled it', async (w) => {
  const id = await askedScreens(w), pd = `${w.wt}/.planning/phases/01-x`;
  const shows = (setsOf(w).find((x) => x.over?.[0]?.endsWith('#UX-1'))?.questions[0]?.shows ?? '');
  const late = saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step: 'job-090-ux-audit-yes1', commit: '', over: ['01-UX-AUDIT.md#UX-1'], ask: [{ text: 'Still?', shows, options: [{ label: 'Leave it', effect: 'e', records: 'leave:UX-1' }, { label: 'Mend it', effect: 'e' }], recommended: 1 }] }).id;
  await w.run('answer', id, 'UX-1 is fine. The title is too small');
  await w.run('answer', late, '1');
  w.ways({ mend: w.does('title', TITLE) });
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, /What holds now/, r.out + r.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
});

it('a job that names a left finding and asks about it by itself too: nothing is added', async (w) => {
  await w.run('answer', await askedScreens(w), 'show the total');
  const q = { text: 'UX-1 stays as you said. Shall the total also show the currency?', options: [{ label: 'With it', effect: 'the total says EUR' }, { label: 'Without', effect: 'only the number' }], recommended: 1 };
  w.ways({ mend: w.does('total', `fs.writeFileSync('total.txt','x');git('add .');git('commit -qm total');${asks(q, leave('UX-1', 'UX-1: shall the date stay out?'))}`) });
  const both = await w.run('1', '--no-wait');
  assert.match(both.out, /mend: question/, both.out + both.err);
  for (const x of setsOf(w)) assert.doesNotMatch(JSON.stringify(x), /UX-1 stays left/, 'the job asks about it itself: nothing to add');
});

it('a job that names a left finding and no choice for it: one line says where to have it mended, and the answer goes to the job as ever', async (w) => {
  await w.run('answer', await askedScreens(w), 'show the total');
  const q = { text: 'UX-1 stays as you said, UX-1 is not this. Shall the total also show the currency?', options: [{ label: 'With it', effect: 'the total says EUR' }, { label: 'Without', effect: 'only the number' }], recommended: 1 };
  w.ways({ mend: w.does('total', `fs.writeFileSync('total.txt','x');git('add .');git('commit -qm total');${asks(q)}`) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /mend: question[\s\S]*Shall the total also show the currency\?\n\s*UX-1 stays left; to have it mended, use its choice at the question about the screens/, r.out + r.err);
  assert.equal(r.out.match(/UX-1 stays left/g)?.length, 1);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!', ux: 'nothing!', ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.match(lastAsk(w), /Shall the total also show the currency\?[\s\S]*The owner's answer: With it/);
  assert.equal(ownersOf(w, AUDIT).length, 1, 'the word on UX-1 is as it was');
});

/** a report of the screens changes: the question that showed it holds no more */
const reportMoves = (w: World): void => { const f = '.planning/phases/01-x/01-UI-REVIEW.md'; byHand(w, f, `${has(w, f)}\none line more\n`); };
const mends = (w: World): string[] => w.calls().filter((c) => c.kind === 'mend').map((c) => c.ask);

it('the screens: a report changed after "mend it after all": the mend runs all the same, once, also when the foreman was killed before it; the next question says what came of it', async (w) => {
  const id = await askedScreens(w);
  await w.run('answer', id, '3');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const c = w.start('1', '--no-wait');
  await until(() => existsSync(`${w.state()}/stands/${id}@over.json`));
  c.kill('SIGKILL');
  const n = commitsOf(w, AUDIT), r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(mends(w).length, 1, 'one mend');
  assert.match(mends(w)[0] ?? '', /Mend UX-1 after all[\s\S]*there is no date column/);
  assert.equal(commitsOf(w, AUDIT), n);
  assert.match(r.out, /You said: "Mend UX-1 after all"\. The job changed nothing: all good[\s\S]*The screens of phase 1 are built and checked/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: a report changed after "mend it after all", and the mend fails: tried again up to the limit of today, then the owner is asked, and never for a yes', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  reportMoves(w);
  w.ways({ mend: `${w.does('dies', 'process.exit(1)')}!` });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 3, r.out + r.err);
  assert.match(r.out, /is stuck at ui-approve/);
  assert.doesNotMatch(r.out, /Are they right\?/);
});

it('the screens: a report changed after "mend it after all": a newer "leave it" still wins, and no job mends', async (w) => {
  await w.run('answer', await askedScreens(w), '3');
  reportMoves(w);
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, two.out + two.err);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(two.out, /Are they right\?[\s\S]*\d\. Mend UX-1 after all/);
});

for (const last of ['mend', 'leave']) it(`the screens: a report changed after "what holds now?" was answered with "mend it after all": ${last === 'mend' ? 'the mend runs, once' : 'a newer "leave it" still wins'}`, async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1: mend it after all');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  reportMoves(w);
  w.ways({ mend: last === 'mend' ? 'nothing!' : w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  let r = await w.run('1', '--no-wait');
  if (last === 'leave') {
    await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
    r = await w.run('1', '--no-wait');
  }
  // the first words may say more than that: a job that only asked is not done with them, so one more gets them, with the newer answer
  assert.equal(mends(w).length, last === 'mend' ? 1 : 2, r.out + r.err);
  if (last === 'leave') assert.match(mends(w)[1] ?? '', /It costs a week\. Really\? \(UX-1\)\n\s+The owner's answer: Leave it\n/);
  assert.match(mends(w)[0] ?? '', /name UX-1[\s\S]*The owner's answer: Mend it after all/);
  assert.match(r.out, /The screens of phase 1 are built and checked/);
  if (last === 'mend') assert.match(r.out, /You said about UX-1: "Mend it after all"\. The job changed nothing: all good/);
  assert.equal(ownersOf(w, AUDIT).length, last === 'mend' ? 0 : 1);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('the screens: a job\'s own question about a finding was answered with the mending choice and the row is still open: the mend comes before the question about the screens', async (w) => {
  await w.run('answer', await askedLeave(w), '2');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()"), mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /May it stay\?[\s\S]*The owner's answer: Mend it/);
  assert.match(r.out, /You said about UX-1: "Mend it"\. The job changed nothing: all good[\s\S]*Are they right\?/);
});

it('one stop at the end: a report changed after "mend it after all": the mend comes first there too', async (w) => {
  const { id } = await askedBoth(w, () => byHand(w, AUDIT, audit(DATE, 'accepted', 'owner: the owner (1-job-y): Leave it'))), jobs = realCalls(w);
  await w.run('answer', id, '4');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(w.calls().filter((c) => c.kind !== 'probe')[jobs]?.kind, 'mend');
  assert.equal(mends(w).length, 1);
  assert.match(r.out, /You said: "Mend UX-1 after all"\. The job changed nothing: all good[\s\S]*1\. Yes to both/);
});

it('one stop at the end: "mend it after all" is a choice there too: neither yes is written, and it is asked again without the old line', async (w) => {
  const { pd, out, id } = await askedBoth(w, () => byHand(w, AUDIT, audit(DATE, 'accepted', 'owner: the owner (1-job-y): Leave it')));
  assert.match(out, /1\. Yes to both[\s\S]*3\. Stop here[\s\S]*4\. Mend UX-1 after all/);
  await w.run('answer', id, '4');
  w.ways({ mend: w.does('fixes', FIXES) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /written down: that UX-1 .*is mended after all/);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
  assert.match(readFileSync(`${pd}/01-UI-AGREED.md`, 'utf8'), /2026-01-01/);
  assert.match(r.out, /Do you agree that Save waits\?[\s\S]*1\. Yes to both/);
  assert.doesNotMatch(r.out, /on your word|\d\. Mend UX-1/);
});

it('one stop at the end: the job that mends may ask about that finding there too; "leave it" is the newest word then, and both are asked again without a job', async (w) => {
  const { id } = await askedBoth(w, () => byHand(w, AUDIT, audit(DATE, 'accepted', 'owner: the owner (1-job-y): Leave it')));
  await w.run('answer', id, '4');
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'Shall the date stay out?'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /mend: question[\s\S]*Shall the date stay out\?/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  const jobs = realCalls(w), two = await w.run('1', '--no-wait');
  assert.equal(realCalls(w), jobs, two.out + two.err);
  assert.match(two.out, /Do you agree that Save waits\?[\s\S]*on your word:\n\s+- UX-1[\s\S]*1\. Yes to both[\s\S]*4\. Mend UX-1 after all/);
});

// ── the owner's own words reach the next job, also when what they were shown changed in between
const firstAsk = async (w: World): Promise<string> => { shown(w); return ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? ''; };
/** gsdt-ui sheet made another sheet than the one the question showed */
const sheetMoves = (w: World): void => { const f = `${w.git(w.wt, 'rev-parse', '--absolute-git-dir')}/gsdt-shown-gallery-01`; writeFileSync(f, `${readFileSync(f, 'utf8')}\n`); };
for (const [what, moves] of [['a report changed', reportMoves], ['another sheet was made', sheetMoves]] as const) it(`own words about the screens, then ${what}: the mending job gets them as they were said, once, and they are no yes`, async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  moves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /What the owner said is wrong with them: make the title bigger/);
  assert.match(mends(w)[0] ?? '', /changed since they said this/);
  assert.match(r.out, /You said: "make the title bigger"\. The job changed nothing: all good[\s\S]*Are they right\?/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('one stop at the end: own words, then a report changed: the mending job gets them there too, and neither yes is written', async (w) => {
  const { id, pd } = await askedBoth(w, () => {});
  await w.run('answer', id, 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /What the owner said is wrong with them: make the title bigger[\s\S]*Do you agree that Save waits\?/);
  assert.match(r.out, /You said: "make the title bigger"\. The job changed nothing: all good[\s\S]*1\. Yes to both/);
  assert.ok(!existsSync(`${pd}/01-UI-APPROVAL.md`));
});

it('own words about what is new on the sheet, then a report changed: the mending job gets them', async (w) => {
  const pd = shown(w);
  writeFileSync(`${pd}/01-SECURITY.md`, '---\nstatus: verified\nthreats_open: 0\n---\n');
  writeFileSync(`${pd}/01-VALIDATION.md`, '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'checked');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  await w.run('1', '--no-wait');
  byHand(w, AUDIT, audit('no date is shown', 'later', 'outside: from before; to-do: .planning/todos/date.md'));
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /New on the sheet since then/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', 'show it in the head');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /show it in the head/);
  assert.match(mends(w)[0] ?? '', /New on the sheet since then/);
});

it('own words at "what holds now?", then a report changed: the mending job gets them, once, and the next question says what came of it', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1: I am not sure');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'show the date in the head');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /written down: that UX-1 .*is mended after all/, r.out + r.err);
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /name UX-1[\s\S]*The owner's answer: show the date in the head/);
  assert.match(r.out, /You said about UX-1: "show the date in the head"\. The job changed nothing: all good[\s\S]*Are they right\?/);
  assert.ok(!existsSync(`${w.wt}/${APPROVED}`));
});

it('own words at a job\'s own question about a left finding, then a report changed: the mending job gets them', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, 'show the date in the head');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()"), mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /May it stay\?[\s\S]*The owner's answer: show the date in the head/);
});

it('own words about the screens, then a report changed, and the mend changed something: they are carried out, no later job gets them, and nobody is told that nothing changed', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: w.does('title', TITLE), ui: 'nothing!', ux: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.match(w.calls().find((c) => c.kind === 'mend')?.ask ?? '', /make the title bigger/);
  const jobs = realCalls(w);
  pictures(w, 'cap2');
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(r.out, /Are they right\?/);
  assert.doesNotMatch(r.out, /You said/);
  for (const c of w.calls().slice(jobs).filter((x) => x.kind !== 'probe')) assert.doesNotMatch(c.ask, /make the title bigger/);
});

it('own words about the screens, then a report changed: after the yes to the next question they reach no job, also when a report changes again', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  const jobs = w.calls().length, r = await w.run('1', '--no-wait');
  assert.ok(existsSync(`${w.wt}/${APPROVED}`), r.out + r.err);
  reportMoves(w);
  await w.run('1', '--no-wait');
  const after = w.calls().slice(jobs).filter((c) => c.kind !== 'probe');
  assert.ok(after.length > 0, 'a job came after the yes');
  for (const c of after) assert.doesNotMatch(c.ask, /make the title bigger/);
});

it('own words about the screens, then a report changed: a mend that fails three times is stuck, and nobody is asked for a yes', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: `${w.does('dies', 'process.exit(1)')}!` });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 3, r.out + r.err);
  assert.match(r.out, /is stuck at ui-approve/);
  assert.doesNotMatch(r.out, /Are they right\?/);
});

it('own words about the screens, then a report changed, and the foreman is killed after the mend: no second mend, and the next question says what came of it', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  await w.run('1', '--no-wait');
  const next = setsOf(w).filter((x) => x.step === 'ui-approve').at(-1)?.id ?? '';
  rmSync(`${w.state()}/questions/${next}.json`); // killed before it was saved
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(r.out, /You said: "make the title bigger"\. The job changed nothing: all good[\s\S]*Are they right\?/);
});

it('own words at "another one too?", then a report changed: the mending job gets them with what was picked', async (w) => {
  const { id } = await askedTwo(w);
  await w.run('answer', id, '3');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'yes, make the title bigger');
  reportMoves(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(mends(w).length, 1, r.out + r.err);
  assert.match(mends(w)[0] ?? '', /What the owner said too: yes, make the title bigger[\s\S]*is another one to be mended too\?/);
  assert.match(mends(w)[0] ?? '', /there is no date column/);
  assert.equal(ownersOf(w, AUDIT).length, 1);
});

it('own words about a left finding, then a report changed: a newer "leave it" wins: the next job hears that, not the older words', async (w) => {
  await w.run('answer', await askedScreens(w), 'UX-1: I am not sure');
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', 'show the date in the head');
  reportMoves(w);
  w.ways({ mend: w.does('ask', asks(leave('UX-1', 'It costs a week. Really?'))) });
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /It costs a week/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1, r.out + r.err);
  assert.equal(mends(w).length, 2, 'the words about the screens are not done yet');
  assert.match(mends(w)[1] ?? '', /It costs a week\. Really\? \(UX-1\)\n\s+The owner's answer: Leave it\n/);
  assert.doesNotMatch(mends(w)[1] ?? '', /show the date in the head/);
  assert.doesNotMatch(r.out, /You said about UX-1/);
});

for (const last of ['yes', 'waiver', 'words']) it(`own words about the screens and a ${last === 'waiver' ? 'waiver' : 'yes'} by hand (gsdt-ui approve), ${last !== 'words' ? 'that one last: no later job gets the old words' : 'the words last: they still go to the mend'}`, async (w) => {
  const id = await firstAsk(w), say = (): Promise<unknown> => w.run('answer', id, 'make the title bigger');
  if (last !== 'words') await say();
  await new Promise((r) => setTimeout(r, 1100)); // the approval says its time in whole seconds
  const yes = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'ui', 'approve', '1', ...(last === 'waiver' ? ['--waive', 'seen on the phone'] : [])], { cwd: w.wt, env: w.env, encoding: 'utf8' });
  assert.equal(yes.status, 0, yes.stderr);
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'yes by hand');
  if (last === 'words') await say();
  pictures(w, 'cap2');
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  // a waiver covers new pictures too: the phase goes on, and the next job is not told the words either
  if (last === 'waiver') assert.ok(kinds(w).includes('validate'), r.out + r.err);
  else assert.match(r.out, /Are they right\?/, r.out + r.err);
  assert.equal(mends(w).length, last === 'words' ? 1 : 0, r.out + r.err);
  assert.equal(w.calls().some((c) => c.ask.includes('make the title bigger')), last === 'words', 'told to a job');
  if (last !== 'words') assert.doesNotMatch(r.out, /You said/);
});

it('own words at a job\'s own question about a left finding, then "leave it" at a newer one: no job mends', async (w) => {
  await w.run('answer', await askedLeave(w), 'show the date in the head');
  w.ways({ ui: w.does('again', asks(leave('UX-1', 'It costs a week. Really?'))) });
  await w.run('answer', ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '', '1');
  w.ways({ ui: w.does('mends', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'fixed — it is bigger now'));done()"), mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /on your word:\n\s+- UX-1[\s\S]*Are they right\?/, r.out + r.err);
  assert.equal(mends(w).length, 0);
});

it('own words about the screens, then the words of the screens changed by hand: the mend comes before the question about those', async (w) => {
  await w.run('answer', await firstAsk(w), 'make the title bigger');
  const f = '.planning/phases/01-x/01-UI-AGREED.md';
  writeFileSync(`${w.wt}/${f}`, `spec: ${createHash('sha256').update('# screens\n').digest('hex')}\nby: the owner: yes\ndate: 2026-01-01\n`);
  byHand(w, '.planning/phases/01-x/01-UI-SPEC.md', '# screens\nSave waits\n');
  const jobs = realCalls(w);
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(w.calls().filter((c) => c.kind !== 'probe')[jobs]?.kind, 'mend', r.out + r.err);
  assert.equal(mends(w).length, 1);
});

it('the screens: a mend that finds nothing to change asks the owner again and says so, instead of three tries', async (w) => {
  shown(w);
  const id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', id, 'is the title big enough?');
  w.ways({ mend: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'mend').length, 1);
  assert.match(r.out, /changed nothing[\s\S]*all good[\s\S]*The screens of phase 1 are built and checked|The screens of phase 1 are built and checked[\s\S]*changed nothing[\s\S]*all good/);
  assert.notEqual(ID.exec(r.out)?.[1], id);
});

it('leave it: another finding under the same number, before the line is written: nothing is written, the owner hears it', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  byHand(w, AUDIT, audit(TOTAL));
  w.ways({ ui: w.does('ask', asks(leave('UX-1'))) });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /not written down: .*UX-1/, r.out + r.err);
  assert.equal(has(w, AUDIT), audit(TOTAL));
  assert.equal(r.rc, 3);
  assert.match(r.out, new RegExp(`${TOTAL}[\\s\\S]*gsdt-foreman answer`), 'asked again, about this one');
  assert.notEqual(ID.exec(r.out)?.[1], id);
});

for (const [name, js] of [
  ['another finding under the same number, with the real answer', `put('UX-AUDIT.md',${JSON.stringify(audit(TOTAL, 'accepted', 'owner: the owner (ID): Leave it'))});done()`],
  ['a line of the look, with the id of a real answer', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'bad — too small; owner: the owner (ID): Leave it'))"],
] as const) it(`leave it: a job that writes the owner's word itself is stopped: ${name}`, async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  w.ways({ ui: w.does('forge', js.replace('ID', id)) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /owner's yes in .*01-U[IX]-/);
});

it('leave it, then mend it: the line is taken out by code, and the next job hears the last word only', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  w.ways({ ui: w.does('ask', asks(leave('UX-1', 'Shall it stay after all?'))) });
  const r = await w.run('1', '--no-wait'), two = ID.exec(r.out)?.[1] ?? '';
  assert.equal(ownersOf(w, AUDIT).length, 1, r.out + r.err);
  await w.run('answer', two, '2');
  w.ways({ ui: 'nothing!' });
  const last = await w.run('1', '--no-wait');
  assert.match(last.out, /written down: that UX-1 .*is mended after all/, last.out + last.err);
  assert.equal(has(w, AUDIT), audit(DATE), 'the row is open again');
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', AUDIT), '');
  const told = w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '';
  assert.match(told, /Shall it stay after all\?[\s\S]*Mend it/);
  assert.doesNotMatch(told, /May it stay\?/);
});

it('leave it: one rule on two screens is two findings; without the place it is not asked, and the next try hears why', async (w) => {
  shown(w);
  looks(w, { '/ R4': 'the list jumps', '/cart R4': 'the list jumps' });
  w.ways({ ui: w.does('bare', asks(leave('R4'))) });
  // the first try is refused, the second one knows better
  const next = w.does('places', `if(!/leave:R4 \\/cart 375/.test(ask))throw new Error('nobody said why');${asks(leave('R4 / 375', 'On the first page?'), leave('R4 /cart 375', 'In the cart?'))}`);
  w.ways({ ui: 'run:bare', uitwo: next });
  writeFileSync(`${w.root}/bin/bare.js`, `${asks(leave('R4'))};ways.ui='${next}';fs.writeFileSync(wf,JSON.stringify(ways))`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /On the first page\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  const b = await w.run('1', '--no-wait');
  assert.match(b.out, /In the cart\?/, b.out + b.err);
  await w.run('answer', ID.exec(b.out)?.[1] ?? '', '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  const lines = ownersOf(w, LOOK);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(has(w, LOOK), /## \/cart at 375px[\s\S]*- R4: bad — the list jumps; owner: the owner \(\S+\): Leave it/);
});

/** a code review with one finding, written and committed by the job that asks about it */
const REVIEWED = (what: string): string => `---\nstatus: issues_found\n---\n# Code review\n\n### WR-01: ${what}\n\n**File:** app.js:1\n`;
const reviews = (what: string): string => `put('REVIEW.md',${JSON.stringify(REVIEWED(what))});done();`;
async function askedReview(w: World): Promise<string> {
  const pd = shown(w);
  looks(w, {});
  rmSync(`${pd}/01-REVIEW.md`);
  looks(w, {}); // commits it too
  // the look comes first in the order: its job answers it, and the review follows
  w.ways({ ui: w.does('ok', "fs.writeFileSync(f('UI-LOOK.md'),fs.readFileSync(f('UI-LOOK.md'),'utf8').replace(/bad — too small/,'ok — big enough'));done()"), code: w.does('review', `${reviews('a slow loop')}${asks(leave('WR-01'))}`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /a slow loop[\s\S]*app\.js:1/);
  return ID.exec(r.out)?.[1] ?? '';
}
const shaOf = (w: World): string => w.git(w.wt, 'log', '-1', '--format=%h', '--', '.planning/phases/01-x/01-REVIEW.md');

it('leave it, a finding of the code review: under this review in the findings file; a job that brings a new review cannot carry it over', async (w) => {
  const id = await askedReview(w), sha = shaOf(w);
  await w.run('answer', id, '1');
  const forge = `const s=fs.readFileSync(f('FINDINGS.md'),'utf8');${reviews('the total is wrong')}fs.writeFileSync(f('FINDINGS.md'),s.replace(/— [0-9a-f]{7,}$/m,'— '+execSync('git log -1 --format=%h -- '+f('REVIEW.md')).toString().trim()));done()`;
  w.ways({ code: w.does('forge', forge) });
  const r = await w.run('1', '--no-wait');
  assert.match(w.git(w.wt, 'log', '--format=%H', '--', ANSWERS), /./, r.out + r.err);
  assert.match(w.git(w.wt, 'show', `:/gsdt-foreman ${id}`), new RegExp(`## Code review — ${sha}[\\s\\S]*- code WR-01: declined — owner: "Leave it"`));
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /owner's yes in .*01-FINDINGS\.md/);
});

it('leave it: a code review that is saved again with the same finding in it takes the answer along, by code and once', async (w) => {
  const id = await askedReview(w), old = shaOf(w);
  await w.run('answer', id, '1');
  w.ways({ code: w.does('again', "fs.writeFileSync(f('REVIEW.md'),fs.readFileSync(f('REVIEW.md'),'utf8').replace('# Code review','# Code review, read again'));done()") });
  await w.run('1', '--no-wait');
  await w.run('1', '--no-wait');
  const now = shaOf(w), t = has(w, ANSWERS);
  assert.notEqual(now, old);
  for (const sha of [old, now]) assert.match(t, new RegExp(`## Code review — ${sha}\\s+- code WR-01: declined — owner: "Leave it"`));
  assert.equal(t.match(/: declined/g)?.length, 2);
  assert.equal(commitsOf(w, ANSWERS), 2);
  // taken out by hand: it is not brought back
  byHand(w, ANSWERS, t.replace(/(.*)- code WR-01: declined[^\n]*\n/s, '$1'));
  await w.run('1', '--no-wait');
  assert.equal(has(w, ANSWERS).match(/: declined/g)?.length, 1);
  // nor by the review after that, though the finding is the same
  readAgain(w, 'once more');
  await w.run('1', '--no-wait');
  assert.equal(has(w, ANSWERS).match(/: declined/g)?.length, 1);
});

/** the code review committed again with other words around the same finding */
const readAgain = (w: World, how: string): void => byHand(w, '.planning/phases/01-x/01-REVIEW.md', has(w, '.planning/phases/01-x/01-REVIEW.md').replace(/# Code review.*/, `# Code review, ${how}`));
const declinedUnder = (w: World): string[] => [...has(w, ANSWERS).matchAll(/^## Code review — (\w+)\n+- code WR-01: declined/gm)].map((m) => m[1] as string);

it('leave it, killed while the answer goes along to a new review: the next start finishes it', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  readAgain(w, 'read again');
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w).length, 2);
  // as after a kill between the file and its commit
  const sha = w.git(w.wt, 'log', '-1', '--format=%H', '--', '.planning/phases/01-x/01-REVIEW.md');
  assert.equal(w.git(w.wt, 'log', '-1', '--format=%H', '--', ANSWERS), w.git(w.wt, 'rev-parse', 'HEAD'));
  w.git(w.wt, 'reset', '-q', '--soft', 'HEAD~1');
  for (const x of existsSync(`${w.state()}/stands`) ? readdirSync(`${w.state()}/stands`) : []) if (x.includes(sha)) rmSync(`${w.state()}/stands/${x}`);
  assert.notEqual(w.git(w.wt, 'status', '--porcelain', '--', ANSWERS), '');
  await w.run('1', '--no-wait');
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', ANSWERS), '');
  assert.equal(declinedUnder(w).length, 2);
});

const REVIEW = '.planning/phases/01-x/01-REVIEW.md';
it('leave it, taken out by hand: it never comes back, also when the same words are said of another finding with that number', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  const stuck = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  await w.run('answer', stuck, '1'); // try again
  const slow = has(w, REVIEW);
  byHand(w, ANSWERS, has(w, ANSWERS).replace(/^- code WR-01: declined.*\n/m, ''));
  byHand(w, REVIEW, REVIEWED('the total is wrong'));
  w.ways({ code: w.does('total', asks(leave('WR-01', 'May the total stay?'))) });
  const r = await w.run('1', '--no-wait'), b = shaOf(w);
  assert.match(r.out, /the total is wrong/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w), [b]);
  byHand(w, REVIEW, `${slow}\n`);
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w), [b], 'the slow loop is asked again');
});

it('leave it: a review that had another finding under the number ends it, also when no foreman saw that review; one without it does not', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  const slow = has(w, REVIEW), a = shaOf(w);
  byHand(w, REVIEW, REVIEWED('x').replace(/### WR-01[\s\S]*/, 'Nothing.\n'));
  await w.run('1', '--no-wait');
  byHand(w, REVIEW, `${slow}\n`);
  await w.run('1', '--no-wait');
  const c = shaOf(w);
  assert.deepEqual(declinedUnder(w).sort(), [a, c].sort(), 'it is the finding he read, and his line stood all the time');
  byHand(w, REVIEW, REVIEWED('the total is wrong'));
  byHand(w, REVIEW, slow);
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w).sort(), [a, c].sort());
});

it('leave it: a line that is gone stays gone, whatever brings an equal one back', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  const his = has(w, ANSWERS), a = shaOf(w);
  byHand(w, ANSWERS, his.replace(/^- code WR-01: declined.*\n/m, ''));
  await w.run('1', '--no-wait');
  byHand(w, ANSWERS, his);
  readAgain(w, 'read again');
  await w.run('1', '--no-wait');
  assert.deepEqual(declinedUnder(w), [a]);
});

it('leave it, said twice in the same words: it still goes along to the next review', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: w.does('again', asks(leave('WR-01', 'Shall it still stay?'))) });
  const r = await w.run('1', '--no-wait');
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '1');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  readAgain(w, 'read again');
  await w.run('1', '--no-wait');
  assert.equal(declinedUnder(w).length, 2);
  assert.ok(declinedUnder(w).includes(shaOf(w)));
});

it('mend it after all, said while the foreman looks for the next step: the line is out before it says it is ready', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: w.does('again', asks(leave('WR-01', 'Shall it stay after all?'))) });
  const id = ID.exec((await w.run('1', '--no-wait')).out)?.[1] ?? '';
  assert.equal(declinedUnder(w).length, 1);
  w.conf('foreman_until = execute');
  // the answer comes from another window, in the middle of gsdt-flow-next
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim(), now = `${w.root}/now`;
  writeFileSync(now, '');
  writeFileSync(`${w.root}/bin/git`, `#!/bin/sh\ncase "$*" in *"cat-file -e HEAD:.planning/domain/INDEX.md"*) if [ -e '${now}' ]; then rm '${now}'; '${process.execPath}' '${PKG}/src/launch.mjs' foreman answer ${id} 2 >&2; fi;; esac\nexec '${real}' "$@"\n`);
  chmodSync(`${w.root}/bin/git`, 0o755);
  const r = await w.run('1', '--no-wait');
  assert.ok(!existsSync(now), 'answered in the middle');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(declinedUnder(w).length, 0, r.out + r.err);
});

it('a job that was held back at the door has not had the answer: the changed pictures do not become the ones it was about', async (w) => {
  const pd = early(w), put = (f: string, t: string): void => writeFileSync(`${pd}/01-${f}`, t);
  assert.match((await w.run('1', '--no-wait')).out, /Which colour/);
  const state = w.state(), old = `${state}/jobs/${readdirSync(`${state}/jobs`).sort().at(-1)}`, set = readdirSync(`${state}/questions`)[0]?.replace('.json', '') ?? '';
  // the files changed between the answer and the start; the watcher saw it, and the foreman died before it read the end
  const jd = `${state}/jobs/099-approve`, before = JSON.parse(readFileSync(`${old}/before.json`, 'utf8')) as object;
  mkdirSync(jd);
  put('REQS-SHEET.md', '# What you agree to\n\nother words\n');
  writeFileSync(`${jd}/ask.json`, readFileSync(`${old}/ask.json`));
  writeFileSync(`${jd}/before.json`, JSON.stringify({ ...before, handed: [set] }));
  writeFileSync(`${jd}/end.json`, JSON.stringify({ how: 'moved', code: null, ms: 0, helpers: 0, left: [], about: aboutHash(pd), state: leftAs(pd), why: 'changed', at: new Date().toISOString() }));
  await w.run('1', '--no-wait');
  assert.ok(existsSync(`${jd}/record.json`));
  assert.deepEqual(existsSync(`${state}/taken`) ? readdirSync(`${state}/taken`).filter((x) => x.includes('099-approve')) : [], []);
});

it('a job that was held back at the door changes nothing about the answers to the review either: they stay with the plans they were given for', async (w) => {
  const pd = shown(w), dirs = (): string[] => readdirSync(`${w.state()}/jobs`).sort();
  looks(w, {});
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  const state = w.state(), old = `${state}/jobs/${dirs().at(-1)}`, before = JSON.parse(readFileSync(`${old}/before.json`, 'utf8')) as object;
  const about = aboutHash(pd), review = createHash('sha256').update(readFileSync(`${pd}/01-REVIEWS.md`)).digest('hex');
  const given = { set: 'x', review, about, chain: [about], answers: [], folded: false }, first = { review, about, hand: true };
  writeFileSync(`${state}/given.json`, JSON.stringify(given));
  writeFileSync(`${state}/first.json`, JSON.stringify(first));
  byHand(w, '.planning/phases/01-x/01-01-PLAN.md', `${w.plan()}\nanother plan\n`);
  for (const [id, kind] of [['098-replan', 'replan'], ['099-gaps', 'gaps']] as const) {
    const jd = `${state}/jobs/${id}`;
    mkdirSync(jd);
    writeFileSync(`${jd}/ask.json`, readFileSync(`${old}/ask.json`));
    writeFileSync(`${jd}/before.json`, JSON.stringify({ ...before, kind, step: kind, about, refs: JSON.parse(readFileSync(`${old}/before.json`, 'utf8')).refs }));
    writeFileSync(`${jd}/end.json`, JSON.stringify({ how: 'moved', code: null, ms: 0, helpers: 0, left: [], about: aboutHash(pd), state: leftAs(pd), why: 'changed', at: new Date().toISOString() }));
    const r = await w.run('1', '--no-wait');
    assert.ok(existsSync(`${jd}/record.json`), r.out + r.err);
    assert.deepEqual(JSON.parse(readFileSync(`${state}/given.json`, 'utf8')), given, kind);
    assert.deepEqual(JSON.parse(readFileSync(`${state}/first.json`, 'utf8')), first, kind);
  }
});

it('leave it, on a finding that was put off: the answer about the whole audit still reaches the next job', async (w) => {
  shown(w);
  looks(w, {});
  byHand(w, AUDIT, audit(DATE, 'later', 'outside: the list is of phase 2; to-do: docs/todo.md').replace('| high |', '| critical |'));
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks(leave('UX-1'), round)) });
  const one = await w.run('1', '--no-wait');
  const [first, all] = [ID.exec(one.out)?.[1] ?? '', allIds((await w.run('questions')).out)];
  await w.run('answer', all.find((x) => x !== first) ?? '', 'Fix only the checkout button');
  await w.run('answer', first, '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /Fix only the checkout button/);
});

it('leave it, beside an answer in words about the whole look: the words still reach the next job', async (w) => {
  shown(w);
  looks(w, { '/ R4': 'the list jumps' });
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks(leave('R4'), round)) });
  const one = await w.run('1', '--no-wait');
  const [first, second] = [ID.exec(one.out)?.[1] ?? '', allIds((await w.run('questions')).out)];
  await w.run('answer', second.find((x) => x !== first) ?? '', 'Fix only the checkout button');
  await w.run('answer', first, '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(ownersOf(w, LOOK).length, 1);
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /Fix only the checkout button/);
});

it('leave it, asked by a foreman that did not keep the text of the finding: closed before anybody sees it', async (w) => {
  const id = await askedLeave(w), f = `${w.state()}/questions/${id}.json`;
  const set = JSON.parse(readFileSync(f, 'utf8')) as { over: string[]; about: string; questions: { shows?: string }[] };
  for (const q of set.questions) delete q.shows;
  set.over = ['01-UI-CHECK.md'];
  set.about = aboutHash(`${w.wt}/.planning/phases/01-x`, set.over);
  writeFileSync(f, JSON.stringify(set));
  assert.doesNotMatch((await w.run('questions')).out, /May it stay/);
  assert.notEqual((await w.run('answer', id, '1')).rc, 0);
  w.ways({ ui: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.doesNotMatch(r.out, new RegExp(`answer ${id}`));
});

it('a file of somebody else that only looks like one of the foreman\'s own is not taken away', async (w) => {
  shown(w);
  const pd = `${w.wt}/.planning/phases/01-x`, all = ['.draft-UX-AUDIT.md.tmp', '.gsdt-foreman-leave-01-UX-AUDIT.md.tmp.bak', '.gsdt-foreman-leave-02-UX-AUDIT.md.tmp', '.gsdt-foreman-leave-01-NOTES.md.tmp'].map((x) => `${pd}/${x}`);
  for (const f of all) writeFileSync(f, 'not saved yet');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  for (const f of all) assert.equal(existsSync(f) && readFileSync(f, 'utf8'), 'not saved yet', f);
});

it('leave it, then mend it, in the code review: the line is gone and the page of the proofs says the finding has no answer', async (w) => {
  await w.run('answer', await askedReview(w), '1');
  w.ways({ code: w.does('again', asks(leave('WR-01', 'Shall it stay after all?'))) });
  const r = await w.run('1', '--no-wait');
  const page = (): string => spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'list', '1'], { cwd: w.wt, env: w.env, encoding: 'utf8' }).stdout;
  assert.match(page(), /declined — code WR-01 "a slow loop": owner: "Leave it"/, r.out + r.err);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  w.ways({ code: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.doesNotMatch(has(w, ANSWERS), /: declined/);
  assert.match(page(), /finding code WR-01: no answer/);
});

it('leave it: a code review that is not committed is not asked about; the next try hears why', async (w) => {
  const pd = shown(w);
  rmSync(`${pd}/01-REVIEW.md`);
  w.git(w.wt, 'commit', '-qam', 'no review yet');
  w.does('committed', `if(!/01-REVIEW\\.md is not committed/.test(ask))throw new Error('nobody said why');done();${asks(leave('WR-01'))}`);
  w.ways({ code: w.does('open', `put('REVIEW.md',${JSON.stringify(REVIEWED('a slow loop'))});${asks(leave('WR-01'))};ways.code='run:committed';fs.writeFileSync(wf,JSON.stringify(ways))`) });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /code-review: failed[\s\S]*a slow loop/);
});

it('leave it, killed on the way: each place between the answer and the end, and the next start writes it once', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, '1');
  w.ways({ ui: 'nothing!' });
  // a foreman that died before the file was in its place
  writeFileSync(`${w.wt}/.planning/phases/01-x/.gsdt-foreman-leave-01-UX-AUDIT.md.tmp`, 'half of it');
  await w.run('1', '--no-wait');
  const written = has(w, AUDIT);
  assert.equal(ownersOf(w, AUDIT).length, 1);
  assert.equal(w.git(w.wt, 'status', '--porcelain', '--', '.planning'), '', 'nothing half is left');
  // before the set was closed: the commit is there
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), 2);
  // before the commit: the line is there
  w.git(w.wt, 'reset', '-q', '--soft', `${w.git(w.wt, 'log', '-1', '--format=%H', '--', AUDIT)}~1`);
  rmSync(`${w.state()}/closed/${id}.json`);
  await w.run('1', '--no-wait');
  assert.equal(commitsOf(w, AUDIT), 2);
  assert.equal(has(w, AUDIT), written);
  assert.ok(existsSync(`${w.state()}/closed/${id}.json`));
});

it('leave it, beside a question about the whole look: that one is answered first, and both are written', async (w) => {
  shown(w);
  looks(w, { '/ R4': 'the list jumps' });
  const round = { text: 'One more round?', options: [{ label: 'Go on', effect: 'one more', records: 'repair_round' }, { label: 'No', effect: 'it stays' }], recommended: 1 };
  w.ways({ ui: w.does('ask', asks(leave('R4'), round)) });
  const one = await w.run('1', '--no-wait');
  assert.match(one.out, /May it stay\?/, one.out + one.err);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.match(two.out, /One more round\?/, two.out + two.err);
  assert.equal(kinds(w).filter((k) => k === 'ui').length, 1, 'nothing is asked twice');
  await w.run('answer', ID.exec(two.out)?.[1] ?? '', '1');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.match(has(w, '.planning/phases/01-x/01-UI-ROUNDS.md'), /^repair: 1 /m);
  assert.equal(ownersOf(w, LOOK).length, 1);
});

it('leave it: the answer in words writes nothing down, and goes to the next job', async (w) => {
  const id = await askedLeave(w);
  await w.run('answer', id, 'ask Omar first');
  w.ways({ ui: 'nothing!' });
  await w.run('1', '--no-wait');
  assert.equal(has(w, AUDIT), audit(DATE));
  assert.match(w.calls().filter((c) => c.kind === 'ui').at(-1)?.ask ?? '', /May it stay\?[\s\S]*ask Omar first/);
});

it('a job that changes the approved requirements and writes the first plan at once is stopped', async (w) => {
  const pd = early(w), spec = '# Requirements\n\n1. **Hold**: held.\n';
  const put = (f: string, t: string): void => writeFileSync(`${pd}/01-${f}`, t);
  put('SPEC.md', spec);
  put('SPEC-APPROVAL.md', `spec: ${createHash('sha256').update(spec).digest('hex')}\nby: the owner\n`);
  put('CONTEXT.md', '# decided\n');
  put('DOMAIN.md', 'nothing: no lasting fact\n');
  put('SCREENS.md', 'screens: no\nby: test\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'ready for the plan');
  w.ways({ plan: w.does('both', "put('SPEC.md','# Requirements\\n\\n1. **Hold**: sold at once.\\n');done()") });
  const r = await w.run('1', '--no-wait');
  assert.deepEqual(kinds(w), ['plan'], r.out + r.err);
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /01-SPEC\.md, which the owner approved/);
});

it('the folder of the phase gets another name while a question waits: it is closed and asked anew, not for ever', async (w) => {
  const id = await asked(w), pd = `${w.wt}/.planning/phases/01-x`;
  renameSync(pd, `${w.wt}/.planning/phases/01-y`);
  w.git(w.wt, 'add', '-A', '.planning');
  w.git(w.wt, 'commit', '-qm', 'another name');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const two = ID.exec(r.out)?.[1] ?? '';
  assert.notEqual(two, id);
  assert.match((JSON.parse(readFileSync(`${w.state()}/closed/${id}.json`, 'utf8')) as { why: string }).why, /01-y now/);
  await w.run('answer', two, '1');
  await w.run('1', '--no-wait');
  assert.ok(existsSync(`${w.wt}/.planning/phases/01-y/01-UI-APPROVAL.md`));
});

it('a question of a job whose watcher died is not asked: nobody saw which files it was about', async (w) => {
  await asked(w);
  const pd = `${w.wt}/.planning/phases/01-x`;
  uiFixLook(pd, '01', 'cap1', 'bad');
  w.git(w.wt, 'commit', '-qam', 'a bad line');
  w.ways({ ui: 'askhang' });
  const c = w.start('1');
  const d = `${w.state()}/jobs`;
  await until(() => existsSync(d) && readdirSync(d).some((x) => x.endsWith('-ui-look') && existsSync(`${d}/${x}/out`) && readFileSync(`${d}/${x}/out`, 'utf8').includes('Which colour')));
  const j = `${d}/${readdirSync(d).sort().at(-1)}`;
  c.kill('SIGKILL');
  process.kill((JSON.parse(readFileSync(`${j}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  w.ways({ ui: 'nothing!' });
  const r = await w.run('1', '--no-wait');
  assert.match(r.out, /\(lost\)/, r.out + r.err);
  assert.doesNotMatch(r.out + r.err, /Which colour/);
});

it('an open question of a job is asked before the foreman says it is finished', async (w) => {
  const pd = shown(w);
  w.conf('foreman_until = execute');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step: 'job-009-validate', commit: '', ask: [{ text: 'Who tries the phone?', options: [{ label: 'You', effect: 'now' }, { label: 'Later', effect: 'open' }], recommended: 1 }] });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /Who tries the phone/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', '2');
  const two = await w.run('1', '--no-wait');
  assert.equal(two.rc, 0, two.out + two.err);
  assert.match(two.out, /no job has used[\s\S]*Who tries the phone\?[\s\S]*Later/);
});

it('a review folded in by hand stays that when a gap round adds a plan', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
  w.git(w.wt, 'commit', '-qam', 'folded');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  put('01-VERIFICATION.md', '---\nstatus: gaps_found\n---\n\n## Gaps\n\n- one\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'gaps');
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  w.ways({ gaps: 'addplan', execute: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.deepEqual(kinds(w).filter((k) => ['gaps', 'prepare', 'execute'].includes(k)), ['execute', 'gaps', 'execute'], r.out + r.err);
});

it('two gap rounds are used: the owner is asked, and "one more round" goes on to the build', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, x: string): void => writeFileSync(`${pd}/${f}`, x), commit = (m: string): void => { w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', m); };
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  commit('review');
  put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
  commit('folded');
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  // each build finds a gap, each gap gets a plan as gsd-core's template writes it; when gsdt-flow-next says stop, the job asks the owner
  const n = "const all=fs.readdirSync(pd).filter(x=>/-PLAN/.test(x)).length,id='01-0'+(all+1);";
  w.ways({
    gaps: `${w.does('gap', `${n}const next=require('child_process').spawnSync(process.execPath,[${JSON.stringify(`${PKG}/src/launch.mjs`)},'flow-next','1'],{encoding:'utf8'}).stdout;if(/^stop=.*gap rounds are used/m.test(next)&&!/answer: One more round/.test(ask))q({text:'One more round?',options:[{label:'One more round',effect:'planned and built'},{label:'Leave it out',effect:'a to-do'}],recommended:1});else{fs.writeFileSync(pd+id+'-PLAN.md','---\\nphase: 01\\nplan: 0'+(all+1)+'\\ngap_closure: true     # Flag for tracking\\n---\\n# gap\\n');git('add .');git('commit -qm gap')}`)}!`,
    execute: `${w.does('built', "const all=fs.readdirSync(pd).filter(x=>/-PLAN/.test(x)).length;fs.writeFileSync(pd+'01-0'+all+'-SUMMARY.md','---\\nphase: 01\\nplan: 0'+all+'\\n---\\ndone\\n');fs.writeFileSync(pd+'01-VERIFICATION.md','---\\nstatus: '+(all>3?'passed':'gaps_found')+'\\n---\\n'+all+'\\n');fs.writeFileSync('round.txt',String(all));git('add .');git('commit -qm round');fs.writeFileSync('round.txt',all+'x')")}!`,
  });
  const one = await w.run('1', '--no-wait'), part = (): string[] => kinds(w).filter((k) => ['gaps', 'prepare', 'execute'].includes(k));
  assert.match(one.out, /One more round\?/, one.out + one.err);
  assert.deepEqual(part(), ['execute', 'gaps', 'execute', 'gaps', 'execute', 'gaps'], 'two rounds, then the owner');
  assert.match(w.calls().at(-1)?.ask ?? '', /gsdt-foreman job: gaps/);
  await w.run('answer', ID.exec(one.out)?.[1] ?? '', '1');
  const two = await w.run('1', '--no-wait');
  assert.deepEqual(part().slice(6), ['gaps', 'execute'], two.out + two.err);
  assert.equal(existsSync(`${pd}/01-04-SUMMARY.md`), true);
});

for (const hand of [false, true]) it(`a gap plan that the owner test wrote does not open the plan review again (${hand ? 'folded in by hand' : 'answered here'})`, async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, x: string): void => writeFileSync(`${pd}/${f}`, x);
  if (hand) {
    put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
    w.git(w.wt, 'add', '.');
    w.git(w.wt, 'commit', '-qm', 'review');
    put('01-01-PLAN.md', `${w.plan()}\nfolded in\n`);
    w.git(w.wt, 'commit', '-qam', 'folded');
  } else await answered(w);
  const one = await w.run('1', '--no-wait');
  assert.equal(one.rc, 0, one.out + one.err);
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: partial\n---\n\n### 1. It saves\nresult: pending\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'tested');
  const conf = `${w.root}/main/.gsd.conf`, was = kinds(w).filter((k) => k === 'prepare').length;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', ''));
  w.ways({ verify: 'addplan', execute: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.equal(kinds(w).filter((k) => k === 'verify').length, 1, r.out + r.err);
  assert.equal(kinds(w).filter((k) => k === 'prepare').length, was, kinds(w).join(' '));
  assert.equal(kinds(w).at(-1), 'execute', r.out + r.err);
});

it('planner = gsdt: the replan is gsdt-plan itself, with the ids for the questions and a read-only Claude', async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  const ask = w.calls().find((c) => c.kind === 'prepare')?.ask ?? '';
  assert.match(ask, /gsdt-plan 1 --findings[\s\S]*F1/);
  const r = await w.run('1', '--no-wait'); // the stub is no planner: gsdt-plan says so, and nothing was built
  assert.doesNotMatch(r.out + r.err, /part 1 does not run that yet/);
  assert.match(r.out, /replan: (failed|blocked)/);
  assert.equal(kinds(w).filter((k) => k === 'execute' || k === 'replan').length, 0);
});

it('planner = gsdt: a question that forgets a finding is not asked, the next try hears why; the options say what they do with each', async (w) => {
  w.conf('planner = gsdt');
  w.ways({ prepare: 'forgets' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  const asks = w.calls().filter((c) => c.kind === 'prepare');
  assert.equal(asks.length, 2);
  assert.match(asks[1]?.ask ?? '', /F1 is in no question/);
  assert.match(r.out, /2\. No: it stays\n\s+left out: F1/);
  assert.match((await w.run('questions')).out, /left out: F1/);
});

it('planner = gsdt: what the owner says at a stuck replan reaches gsdt-plan', async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  let r = await w.run('1', '--no-wait');
  for (let i = 0; i < 4 && r.rc !== 3; i++) r = await w.run('1', '--no-wait');
  const id = ID.exec(r.out)?.[1] ?? '';
  assert.match(id, /stuck-replan/, r.out + r.err);
  await w.run('answer', id, 'keep', 'the', 'old', 'table');
  await w.run('1', '--no-wait');
  const jobs = readdirSync(`${w.state()}/jobs`).sort().filter((j) => j.endsWith('-replan'));
  assert.match(readFileSync(`${w.state()}/jobs/${jobs.at(-1)}/ask.json`, 'utf8'), /F1: Yes \[the choice says: the plan gets a test\]\. Also: keep the old table/);
});

// a test for each way: together they start the foreman too often for one test on a slow machine
for (const [say, pick, flag, line] of [['Keep F1 out', '1', '--decline', /F1 stays out of the plan/], ['do F1 too', '2', '--owner', /F1 goes into the plan after all/]] as const) it(`planner = gsdt: "${say}" about a finding left out: the no holds until the owner takes it back, and they are asked once`, async (w) => {
  w.conf('planner = gsdt');
  const question = async (): Promise<{ id: string; out: string }> => {
    const r = await w.run('1', '--no-wait');
    assert.equal(r.rc, 3, r.out + r.err);
    return { id: ID.exec(r.out)?.[1] ?? '', out: r.out };
  };
  await w.run('answer', (await question()).id, '2');
  const stuck = await question();
  assert.match(stuck.id, /stuck-replan/, stuck.out);
  await w.run('answer', stuck.id, say);
  const jobs = readdirSync(`${w.state()}/jobs`).length, q = await question();
  assert.match(q.out, new RegExp(`You left F1 out.*${say}[\\s\\S]*left out: F1[\\s\\S]*goes into the plan: F1`));
  await w.run('answer', q.id, 'hmm');
  const again = await question();
  assert.match(again.out, /1 or 2/, 'words cannot settle it');
  assert.equal(readdirSync(`${w.state()}/jobs`).length, jobs, 'nothing runs before it is clear');
  await w.run('answer', again.id, pick);
  assert.match((await question()).out, line);
  const last = readdirSync(`${w.state()}/jobs`).sort().at(-1);
  const a = (JSON.parse(readFileSync(`${w.state()}/jobs/${last}/ask.json`, 'utf8')) as { args: string[] }).args, at = a.findIndex((x) => x.startsWith('F1: '));
  assert.equal(a[at - 1], flag);
  assert.ok(a[at]?.includes(say) && a[at]?.includes('hmm'), a[at]);
});

/** the plan as gsdt-plan leaves it at exit 3: the review folded in, and a serious fault still in it */
const notReady = (w: World, own: boolean): void => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  writeFileSync(`${pd}/01-01-PLAN.md`, `${w.plan()}\nfolded in\n\n## Open: not ready to build\n\n- F104: Two people saving at once lose one bill\n- F105: The old table is still read\n\n## Review Dispositions Ledger\n\n### Round 1 — ${w.git(w.wt, 'log', '-1', '--abbrev=7', '--format=%h', '--', '.planning/phases/01-x/01-REVIEWS.md').trim()}\n`);
  w.git(w.wt, 'commit', '-qam', 'replan');
  if (!own) return;
  const f = `${w.state()}/given.json`, given = JSON.parse(readFileSync(f, 'utf8')) as { about: string; chain: string[] }, about = aboutHash(pd);
  writeFileSync(f, JSON.stringify({ ...given, about, chain: [...given.chain, about] }));
};
const replanArgs = (w: World): string[] => {
  const jobs = readdirSync(`${w.state()}/jobs`).sort().filter((j) => j.endsWith('-replan'));
  return (JSON.parse(readFileSync(`${w.state()}/jobs/${jobs.at(-1)}/ask.json`, 'utf8')) as { args: string[] }).args;
};

for (const own of [true, false]) it(`planner = gsdt: a plan that is not ready to build (${own ? 'after a replan of the foreman' : 'made by hand'}): the owner sees each open fault, by code, and the answers go to gsdt-plan by finding`, async (w) => {
  w.conf('planner = gsdt');
  if (own) {
    await answered(w);
    await w.run('1', '--no-wait');
  } else await w.run('1', '--no-wait'); // the review is there now
  notReady(w, own);
  const jobs = readdirSync(`${w.state()}/jobs`).length, r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /not ready to build[\s\S]*F104[\s\S]*lose one bill[\s\S]*F105[\s\S]*old table/);
  assert.equal(readdirSync(`${w.state()}/jobs`).length, jobs, 'no job was needed to ask');
  const ids = [...new Set([...r.out.matchAll(/answer (1-plan-open-\S+)/g)].map((m) => m[1] as string))];
  assert.equal(ids.length, 2, r.out);
  await w.run('answer', ids[0] as string, '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 3);
  assert.equal(readdirSync(`${w.state()}/jobs`).length, jobs, 'and none starts with half of the answers');
  await w.run('answer', ids[1] as string, '2');
  await w.run('1', '--no-wait');
  const a = replanArgs(w);
  assert.equal(a[a.findIndex((x) => x.startsWith('F104: ')) - 1], '--owner', a.join(' '));
  assert.equal(a[a.findIndex((x) => x.startsWith('F105: ')) - 1], '--decline', a.join(' '));
  assert.ok(!a.some((x) => x.startsWith('F1: ')), 'the review is folded in: its answers do not go twice');
});

it('planner = gsdt: open faults, and a review that no plan has worked in: the owner is asked about both together', async (w) => {
  w.conf('planner = gsdt');
  await w.run('1', '--no-wait');
  rmSync(w.state(), { recursive: true }); // the foreman comes new to this phase
  notReady(w, false);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, w.plan().replace(/^### Round.*$/m, ''));
  w.git(w.wt, 'commit', '-qam', 'words');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.doesNotMatch(r.out, /plan-open/, 'not on their own: the review comes with them');
  const ask = w.calls().filter((c) => c.kind === 'prepare').at(-1)?.ask ?? '';
  assert.match(ask, /F1[\s\S]*F104[\s\S]*F105/, 'asked about together');
  assert.ok(!kinds(w).includes('execute'));
});

it('planner = gsdt: a planner that was cut off in the middle of its files: a stop with the reason, and nothing is built on it', async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  await w.run('1', '--no-wait'); // the stub is no planner: replan failed
  notReady(w, true);
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, w.plan().replace(/## Open[\s\S]*$/, ''));
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, /planner was cut off/);
  assert.ok(!kinds(w).includes('execute'));
});

for (const pick of ['', '2']) it(`planner = gsdt: a question that was saved about another plan than its words say${pick === '' ? '' : ', and answered'}: it goes, and the owner is asked about what is in the plan`, async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  await w.run('1', '--no-wait');
  notReady(w, true);
  const pd = `${w.wt}/.planning/phases/01-x`, plan = w.plan();
  const s = saveQuestions({ dir: w.state(), project: 'main', top: w.wt, pd, phase: '1', step: 'plan-open', commit: w.git(w.wt, 'rev-parse', 'HEAD').trim(), ask: openAsks('1', [{ file: '01-01-PLAN.md', id: 'F104', text: 'another fault' }, { file: '01-01-PLAN.md', id: 'F105', text: 'The old table is still read' }]) });
  if (pick !== '') for (const q of s.questions) await w.run('answer', q.id, pick);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /F104: Two people saving at once lose one bill/);
  assert.ok(!r.out.includes(s.id), 'the old question is not asked again');
  assert.equal(w.plan(), plan, 'and its answer is written nowhere');
});

for (const cut of ['', 'before the commit']) it(`planner = gsdt: the owner leaves every open fault${cut === '' ? '' : `, killed ${cut}`}: code writes it into the plan, no planner runs, and the build starts`, async (w) => {
  w.conf('planner = gsdt');
  await answered(w);
  await w.run('1', '--no-wait');
  notReady(w, true);
  const jobs = kinds(w).length, r = await w.run('1', '--no-wait');
  const replans = (): number => readdirSync(`${w.state()}/jobs`).filter((j) => j.endsWith('-replan')).length, before = replans();
  for (const id of new Set([...r.out.matchAll(/answer (1-plan-open-\S+)/g)].map((m) => m[1] as string))) await w.run('answer', id, '2');
  if (cut !== '') writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, leftText(w.plan(), new Map(['F104', 'F105'].map((x) => [x, 'Leave it as it is']))));
  const a = await w.run('1', '--no-wait');
  assert.match(a.out, /written into the plan: F104, F105/, a.out + a.err);
  assert.equal(replans(), before, 'no planner');
  assert.match(w.git(w.wt, 'show', ':.planning/phases/01-x/01-01-PLAN.md'), /F104: .* — owner: "Leave it as it is"/);
  assert.equal(w.git(w.wt, 'log', '--oneline', '--grep=leaves F104, F105').trim().split('\n').length, 1);
  assert.ok(kinds(w).slice(jobs).includes('execute'), kinds(w).join(' '));
  assert.ok(!kinds(w).slice(jobs).includes('prepare'), 'the review is not asked about again');
});

it('the keys of the home folder are shut for a job and tried before it; managed settings that open the sandbox stop the run', async (w) => {
  mkdirSync(`${w.root}/.ssh`);
  writeFileSync(`${w.root}/.ssh/id_test`, 'planted\n');
  writeFileSync(`${w.root}/.netrc`, 'planted\n');
  await w.run('1', '--no-wait');
  const set = JSON.parse(readFileSync(`${w.state()}/settings.json`, 'utf8')) as { sandbox: { filesystem: { denyRead: string[] } }; permissions: { deny: string[] } };
  assert.ok(set.sandbox.filesystem.denyRead.includes(`${w.root}/.ssh`) && set.permissions.deny.includes(`Read(/${w.root}/.ssh/**)`));
  const probe = readFileSync(`${w.state()}/probe.sh`, 'utf8');
  for (const f of ['.ssh', '.netrc']) assert.ok(probe.includes(`${w.root}/${f}`), f);
  mkdirSync(`${w.root}/.claude`, { recursive: true });
  writeFileSync(`${w.root}/.claude/remote-settings.json`, '{"sandbox":{"excludedCommands":["git *"]}}');
  assert.match((await w.run('1', '--no-wait')).err, /remote-settings\.json.*sandbox/);
});

it('a question inside a job stops the phase, and its answer goes to the next job', async (w) => {
  await answered(w);
  w.ways({ replan: 'question' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /Which colour\?/);
  await w.run('answer', ID.exec(r.out)?.[1] ?? '', 'green please');
  assert.equal((await w.run('1', '--no-wait')).rc, 0);
  assert.match(w.calls().filter((c) => c.kind === 'replan').at(-1)?.ask ?? '', /Which colour\?[\s\S]*green please/);
});

it('a usage limit is waited out and is no try; also in the test of the limits', async (w) => {
  w.ways({ probe: 'limit', prepare: 'limit' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.equal(r.out.match(/usage limit: waiting until/g)?.length, 2);
  assert.deepEqual(kinds(w), ['codex', 'prepare', 'prepare']);
});

it('a job that hangs is stopped at its limit, its work stays and it is tried again', async (w) => {
  w.conf('foreman_job_minutes = 0.03');
  await answered(w);
  w.ways({ execute: 'hang' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /\(limit\)/);
  assert.equal(readFileSync(`${w.wt}/half.txt`, 'utf8'), 'half');
});

it('kill -9 while the question waits: started again it is the same question, asked once', async (w) => {
  const c = w.start('1');
  let out = '';
  c.stdout?.on('data', (d) => { out += d; });
  await until(() => ID.test(out));
  assert.match((await w.run('1', '--no-wait')).err, /gsdt-foreman.*(works|holds|writes|running)/i, 'a second one is refused');
  c.kill('SIGKILL');
  const r = await w.run('1', '--no-wait');
  assert.equal(ID.exec(r.out)?.[1], ID.exec(out)?.[1]);
  assert.deepEqual(kinds(w), ['codex', 'prepare']);
  await w.run('answer', ID.exec(out)?.[1] ?? '', '1');
  assert.equal((await w.run('1', '--no-wait')).rc, 0, 'killed before the answer was used: it still counts');
});

it('kill -9 while a job runs: the next foreman waits for that job and starts no second one', async (w) => {
  w.conf('foreman_job_minutes = 0.08');
  await answered(w);
  w.ways({ replan: 'hang' });
  const c = w.start('1');
  await until(() => kinds(w).includes('replan'));
  c.kill('SIGKILL');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /waiting for the job an earlier foreman started: \d+-replan/);
  assert.deepEqual(kinds(w).slice(2), ['replan', 'replan', 'execute']);
});

it('kill -9 of everything while a job starts: the job counts as lost and is done again', async (w) => {
  await answered(w);
  const d = `${w.state()}/jobs`, id = '009-replan';
  mkdirSync(`${d}/${id}`);
  writeFileSync(`${d}/${id}/before.json`, readFileSync(`${d}/${readdirSync(d).sort()[0]}/before.json`));
  const ask = JSON.parse(readFileSync(`${d}/${readdirSync(d).sort()[0]}/ask.json`, 'utf8'));
  writeFileSync(`${d}/${id}/ask.json`, JSON.stringify({ ...ask, id }));
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /\(lost\)/);
  assert.equal(kinds(w).filter((k) => k === 'execute').length, 1);
});

it('kill -9 of the foreman and the watcher, the job still runs: the next foreman ends it and does it again', async (w) => {
  await answered(w);
  w.ways({ replan: 'hang' });
  const c = w.start('1');
  await until(() => kinds(w).includes('replan'));
  const d = `${w.state()}/jobs`, j = `${d}/${readdirSync(d).sort().at(-1)}`;
  await until(() => existsSync(`${j}/seen.json`) && existsSync(`${w.wt}/half.txt`));
  const seen = JSON.parse(readFileSync(`${j}/seen.json`, 'utf8')) as { pid: number }[];
  c.kill('SIGKILL');
  process.kill((JSON.parse(readFileSync(`${j}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /\(lost\)/);
  for (const p of seen) assert.throws(() => process.kill(p.pid, 0), 'the old job is gone');
});

it('the job that prepares the questions may change nothing at all', async (w) => {
  w.ways({ prepare: 'source' });
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /before the owner answered/);
  const args = readFileSync(`${w.state()}/settings-read.json`, 'utf8');
  for (const t of ['"Edit"', '"Write"', `"${w.wt}"`]) assert.ok(args.includes(t), t);
});

it('what went too far stays open over a restart, until the owner says it is seen', async (w) => {
  await answered(w);
  w.ways({ replan: 'approve' });
  const a = await w.run('1', '--no-wait');
  const cmd = /gsdt-foreman 1 --seen (\S+)/.exec(a.err)?.[1] ?? '';
  assert.notEqual(cmd, '', a.err);
  const b = await w.run('1', '--no-wait');
  assert.equal(b.rc, 1);
  assert.match(b.err, /01-UI-APPROVAL\.md/);
  assert.deepEqual(kinds(w).filter((k) => k === 'replan').length, 1);
  rmSync(`${w.wt}/.planning/phases/01-x/01-UI-APPROVAL.md`);
  // that job changed the plans too: the answer was not about these
  assert.equal((await w.run('1', '--seen', cmd, '--no-wait')).rc, 3);
  assert.equal(kinds(w).at(-1), 'prepare');
});

it('the base moved back on the remote is caught', async (w) => {
  w.git(w.wt, 'commit', '-q', '--allow-empty', '-m', 'two');
  w.git(w.wt, 'push', '-q', 'origin', 'HEAD:main');
  await answered(w);
  w.ways({ replan: 'rewind' });
  assert.match((await w.run('1', '--no-wait')).err, /remote.*main was moved back/);
});

it('an answer about other plans is not used: changed after the answer, before the job', async (w) => {
  await answered(w);
  w.ways({ replan: 'limit' }); // the answer is taken, the job does nothing
  const c = w.start('1');
  await until(() => kinds(w).includes('replan'));
  c.kill('SIGKILL');
  const d = `${w.state()}/jobs`;
  await until(() => existsSync(`${d}/${readdirSync(d).sort().at(-1)}/end.json`));
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, `${w.plan()}\nsomebody changed it\n`);
  w.git(w.wt, 'commit', '-qam', 'other plans');
  w.ways({});
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.deepEqual(kinds(w).slice(-2), ['replan', 'prepare'], 'asked again, not used');
});

it('a review put in later is no "done by hand": only one that the committed plans follow', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  const review = (t: string): void => writeFileSync(`${pd}/01-REVIEWS.md`, `---\nphase: 1\nreviewers: [codex]\n---\n\n## Codex Review\n\n## 01-01\n\n${t}\n`);
  review('HIGH: old');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  writeFileSync(`${pd}/01-01-PLAN.md`, `${w.plan()}\nfolded in\n`);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qam', 'replan'], { cwd: w.wt, env: { ...w.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  review('HIGH: new, nobody saw it');
  const r = await w.run('1', '--no-wait');
  assert.ok(!kinds(w).includes('execute'), r.out + r.err);
});

for (const how of ['exit', 'report', 'quiet']) it(`Codex at its usage limit (${how}): waited out, no try, no review`, async (w) => {
  writeFileSync(`${w.root}/bin/codex-limit`, how);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  assert.match(r.out, /review: usage limit/);
  assert.deepEqual(kinds(w), ['codex', 'codex', 'prepare']);
});

it('a live process nobody can place: refused with its id, the lock stays, and --seen does not wave it through', async (w) => {
  await answered(w);
  const d = `${w.state()}/jobs`, id = readdirSync(d).sort().at(-1) as string;
  const s = spawn('sleep', ['60'], { stdio: 'ignore', cwd: w.wt });
  try {
    const p = procOf(s.pid as number);
    assert.ok(p);
    const f = `${d}/${id}/record.json`;
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), left: [p] }));
    for (const a of [[], ['--seen', id]]) assert.match((await w.run('1', ...a, '--no-wait')).err, new RegExp(`process ${s.pid} .*still runs`));
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), left: [] }));
    assert.equal(takeWriter(w.wt, { kind: 'session', phase: '1', holder: procOf(process.pid) }, w.env).ok, false, 'held for it, though the foreman ended');
    assert.match((await w.run('1', '--no-wait')).err, new RegExp(`${s.pid}`));
    assert.deepEqual(readWriter(w.wt, w.env)?.helpers, [p], 'still held for it');
  } finally {
    s.kill('SIGKILL');
  }
  assert.equal((await w.run('1', '--no-wait')).rc, 0, 'it ended: free again');
});

it('everything killed but the job, then a start that is refused: the old job is ended first', async (w) => {
  await answered(w);
  w.ways({ replan: 'hang' });
  const c = w.start('1');
  await until(() => existsSync(`${w.wt}/half.txt`));
  const d = `${w.state()}/jobs`, j = `${d}/${readdirSync(d).sort().at(-1)}`;
  const seen = JSON.parse(readFileSync(`${j}/seen.json`, 'utf8')) as { pid: number }[];
  c.kill('SIGKILL');
  process.kill((JSON.parse(readFileSync(`${j}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  w.ways({ auth: 'api_key' });
  assert.match((await w.run('1', '--no-wait')).err, /subscription/);
  for (const p of seen) assert.throws(() => process.kill(p.pid, 0));
});

it('a REVIEWS.md that is no review stops the foreman before Codex is paid', async (w) => {
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-REVIEWS.md`, 'nothing\n');
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /01-REVIEWS\.md .*not a usable review/);
  assert.deepEqual(kinds(w), []);
});

it('the plans change while the foreman waits for the remote: the answer is not handed on', async (w) => {
  await answered(w);
  renameSync(`${w.root}/remote.git`, `${w.root}/away.git`);
  const c = w.start('1', '--no-wait');
  let out = '';
  c.stdout?.on('data', (d) => { out += d; });
  const over = new Promise((r) => c.on('close', r));
  await until(() => /remote does not answer/.test(out));
  writeFileSync(`${w.wt}/.planning/phases/01-x/01-01-PLAN.md`, `${w.plan()}\nsomebody changed it\n`);
  w.git(w.wt, 'commit', '-qam', 'other plans');
  renameSync(`${w.root}/away.git`, `${w.root}/remote.git`);
  await over;
  assert.ok(!kinds(w).includes('replan'), out);
  assert.equal(kinds(w).at(-1), 'prepare');
});

it('a file that only looks like a plan does not make a review "folded in by hand"', async (w) => {
  const pd = `${w.wt}/.planning/phases/01-x`, at = { GIT_COMMITTER_DATE: '2026-12-01T10:00:00Z', GIT_AUTHOR_DATE: '2026-12-01T10:00:00Z' };
  const commit = (m: string, env: object): void => void spawnSync('sh', ['-c', `git add . && git -c user.name=t -c user.email=t@example.invalid commit -qm ${m}`], { cwd: w.wt, env: { ...w.env, ...env } });
  writeFileSync(`${pd}/01-01-PLAN.md`, `${w.plan()}\nx\n`);
  commit('plan', at);
  writeFileSync(`${pd}/01-REVIEWS.md`, '---\nphase: 1\nreviewers: [codex]\n---\n\n## Codex Review\n\n## 01-01\n\nHIGH: x\n');
  commit('review', at);
  writeFileSync(`${pd}/draft-PLAN.md`, 'x\n');
  commit('draft', {});
  const r = await w.run('1', '--no-wait');
  assert.ok(!kinds(w).includes('execute'), r.out + r.err);
});

it('kill -9 while the limits are tested: the next foreman waits for that test and holds the lock for it', async (w) => {
  w.ways({ probe: 'hang' });
  const c = w.start('1');
  await until(() => existsSync(`${w.wt}/half.txt`));
  c.kill('SIGKILL');
  assert.ok((readWriter(w.wt, w.env)?.helpers.length ?? 0) > 0, 'the test of the limits is in the lock');
  const d = `${w.state()}/probes`, one = `${d}/${readdirSync(d)[0]}`;
  const seen = JSON.parse(readFileSync(`${one}/seen.json`, 'utf8')) as { pid: number }[];
  process.kill((JSON.parse(readFileSync(`${one}/who.json`, 'utf8')) as { pid: number }).pid, 'SIGKILL');
  const dirty = await w.run('1', '--no-wait');
  assert.match(dirty.err, /^✖ .*commit project source changes/, 'in plain words, no stack');
  assert.doesNotMatch(dirty.err, /\n\s+at /);
  rmSync(`${w.wt}/half.txt`);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  for (const p of seen) assert.throws(() => process.kill(p.pid, 0));
});

it('a secret in a folder with letters git would quote is closed too', async (w) => {
  mkdirSync(`${w.wt}/päck`);
  writeFileSync(`${w.wt}/päck/.env`, 'T=1\n');
  await w.run('1', '--no-wait');
  assert.ok(readFileSync(`${w.state()}/settings.json`, 'utf8').normalize('NFC').includes(`${w.wt}/päck/.env`.normalize('NFC')));
});

it('status: the step, the open questions and the numbers; a cost nobody gave is unknown', async (w) => {
  await answered(w);
  w.ways({ replan: 'nothing' });
  await w.run('1', '--no-wait');
  const r = await w.run('status', '1');
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /next step: /);
  assert.match(r.out, /-replan \| .* \| unknown \|/);
  assert.match(r.out, /-prepare \| .* \| \$0\.50 \|/);
  assert.match(r.out, /at least \$/);
  assert.match(r.out, /-review \| .* \| unknown \|/);
  assert.match(r.out, /waited for a usage limit/);
  assert.match(r.out, /tokens/);
});

it('inside a job no command says yes for the owner', async (w) => {
  for (const a of [['ui', 'approve', '1'], ['ui', 'agree', '1'], ['ui', 'screens', '1', 'yes'], ['reqs', 'approve', '1'], ['stack', 'approve'], ['accept', 'overrule', '1', 'A-1', '--by', 'x: y'], ['foreman', '1']]) {
    const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, ...a], { cwd: w.wt, env: { ...w.env, GSDT_JOB: '003-execute' }, encoding: 'utf8', input: '' });
    assert.notEqual(r.status, 0, a.join(' '));
    assert.match(r.stderr, /only the owner/, a.join(' '));
  }
});
});
