// The stub `claude` and `codex`, the throwaway project and the helpers of foreman.test.ts and foreman-2.test.ts.
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { uiCodeState } from '../../src/ui.ts';
import { uiFixCheck, uiFixLook } from './ui-fixture.ts';

export const PKG = path.resolve(import.meta.dirname, '../..');
export const skip = process.platform === 'win32' ? 'the foreman refuses on Windows' : false;

// The stub answers by what the prompt asks, and writes down each call. `stub.json` next to it changes its ways.
const CLAUDE = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),{execSync}=require('child_process');const here=path.dirname(fs.realpathSync(process.argv[1]));
const wf=here+'/ways.json',ways=fs.existsSync(wf)?JSON.parse(fs.readFileSync(wf,'utf8')):{};
const way=k=>{const w=ways[k]??'',two=/^(limit),(\\w+!?)$/.exec(w);if(two){ways[k]=two[2];fs.writeFileSync(wf,JSON.stringify(ways));return two[1]}if(w!==''&&!w.endsWith('!')){delete ways[k];fs.writeFileSync(wf,JSON.stringify(ways))}return w.replace('!','')};
if(process.argv[2]==='auth'){console.log(JSON.stringify({loggedIn:true,authMethod:ways.auth??'claude.ai'}));process.exit(0)}
const ask=fs.readFileSync(0,'utf8'),pd='.planning/phases/01-x/',say=o=>console.log(JSON.stringify(o));
const kind=/gsdt-foreman probe: (\\S+)/.exec(ask)?'probe':/gsdt-foreman job: (\\w+)/.exec(ask)?.[1]??'?';
fs.appendFileSync(here+'/calls',JSON.stringify({kind,ask,env:Object.keys(process.env),window:process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW,helpers:process.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS})+'\\n');
const git=c=>execSync('git -c user.name=t -c user.email=t@example.invalid '+c,{stdio:'ignore'});
let out={result:'moved_on',said:'done',questions:[]};const w=way(kind);
const ANY={text:'Which colour?',options:[{label:'Red',effect:'red'},{label:'Blue',effect:'blue'}],recommended:1};
if(w==='limit'){say({type:'rate_limit_event',rate_limit_info:{status:'rejected',resetsAt:Math.floor(Date.now()/1000)+3}});say({type:'result',is_error:true,result:"You've hit your weekly limit",total_cost_usd:0});process.exit(1)}
if(w==='hang'){fs.writeFileSync('half.txt','half');setInterval(()=>{},1000);return}
if(w==='refused'||w==='refusedwrote'){if(w==='refusedwrote'){fs.writeFileSync('half.txt','x');for(const c of [['add','half.txt'],['commit','-qm','half']])require('child_process').spawnSync('git',c)}const no=(tool_name,tool_input)=>({tool_name,tool_use_id:tool_name,tool_input}),why=(tool_use_id,content)=>say({type:'user',message:{content:[{type:'tool_result',tool_use_id,is_error:true,content}]}});
 why('Bash','Permission for this tool use was denied. It requires approval, and so on. What required approval: This Bash command contains multiple operations. The following part requires approval: cat a.md');why('Write',[{type:'text',text:'/far/b.md is outside the worktree; the setting blocks it. Ask the user to add the directory.'}]);
 say({type:'result',is_error:false,structured_output:{result:'blocked',said:'I could not go on',questions:[]},permission_denials:[no('Read',{file_path:'/far/a.md'}),no('Bash',{command:'cd x;\\n cat a.md'}),no('Write',{file_path:'/far/b.md',content:'long'}),no('WebFetch',{url:'https://example.invalid/'})]});process.exit(0)}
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
// a review with more than one finding: one question for all of them
const ids=[...ask.matchAll(/^(F\\d+)(?: \\(\\w+\\))?: /gm)].map(m=>m[1]);
if(kind==='prepare'&&ids.length>1&&w==='')Object.assign(out.questions[0],{findings:ids,options:[{label:'Yes',effect:'the plan gets a test'},{label:'No',effect:'it stays',leaves_out:ids}]});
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
if(full==='code-review'&&w===''&&!has('REVIEW.md')){put('REVIEW.md','---\\nstatus: clean\\n---\\n');done()}
if(kind==='replan'){fs.appendFileSync(pd+'01-01-PLAN.md','\\nchanged after the review\\n');git('commit -qam replan')}
if(kind==='replan'&&w==='deviate'){const h=/^spec: (\\w+)/m.exec(fs.readFileSync(f('UI-AGREED.md'),'utf8'))[1];fs.writeFileSync(pd+'01-01-PLAN.md',fs.readFileSync(pd+'01-01-PLAN.md','utf8').replace(/^---\\n/,'---\\nui_deviation_from: '+h+'\\n'));git('commit -qam deviate')}
if(full==='ui-agree'){const s=fs.readFileSync(f('UI-SPEC.md'),'utf8');if(!/waits/.test(s)){fs.writeFileSync(f('UI-SPEC.md'),s+'Save waits\\n');if(way('screens')==='plans')fs.appendFileSync(pd+'01-01-PLAN.md','\\nmended by hand\\n');git('commit -qam reconcile')}
 q({text:'Do you agree that Save waits?',options:[{label:'Yes',effect:'agreed',records:'screens_agreed'},{label:'No',effect:'say what'}],recommended:1})}
if(w.startsWith('run:'))eval(fs.readFileSync(here+'/'+w.slice(4)+'.js','utf8'));
if(kind==='execute'){fs.writeFileSync('built.txt','x');fs.writeFileSync(pd+'01-01-SUMMARY.md','---\\nphase: 01\\nplan: 01\\n---\\ndone\\n');git('add .');git('commit -qm build')}
say({type:'result',subtype:'success',is_error:false,session_id:'s',total_cost_usd:0.5,structured_output:out,result:''});
`;
export const CODEX = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),a=process.argv,here=path.dirname(fs.realpathSync(a[1]));
if(a[2]==='login'){console.log('Logged in using ChatGPT');process.exit(0)}
if(a[2]==='sandbox'){const f=a.at(-1),deep=[...(a.find(x=>x.includes('.filesystem='))??'').matchAll(/"([^"]+)"="(read|deny)"/g)].filter(m=>f===m[1]||f.startsWith(m[1]+'/')).sort((x,y)=>y[1].length-x[1].length)[0];
 fs.appendFileSync(here+'/tried',f+'\\n');const leak=fs.existsSync(here+'/codex-leak')?fs.readFileSync(here+'/codex-leak','utf8'):'';if((leak===''||!f.endsWith(leak))&&(deep?.[2]==='deny'||/secret|\\.env/.test(f)))process.exit(1);
 process.stdout.write(fs.statSync(f).isDirectory()?fs.readdirSync(f).join('\\n'):fs.readFileSync(f));process.exit(0)}
const ask=fs.readFileSync(0,'utf8');fs.appendFileSync(here+'/calls',JSON.stringify({kind:'codex',ask,args:a.slice(2)})+'\\n');
const wf=here+'/codex-limit';if(fs.existsSync(wf)){const how=fs.readFileSync(wf,'utf8');fs.rmSync(wf);const t="You've hit your usage limit. Try again in 2 seconds.";if(how!=='quiet')console.log(t);if(how!=='exit')fs.writeFileSync(a[a.indexOf('-o')+1],t);process.exit(how==='exit'?1:0)}
// a phase in groups: codex-ways says what its n-th call does ({"3":"limit"}), each call has words of its own
const out=a[a.indexOf('-o')+1],cw=here+'/codex-ways',nth=fs.readFileSync(here+'/calls','utf8').split('\\n').filter(l=>l.startsWith('{"kind":"codex"')).length,does=fs.existsSync(cw)?JSON.parse(fs.readFileSync(cw,'utf8'))[nth]??'':'';
if(does==='hang'){fs.writeFileSync(here+'/hangs','1');setInterval(()=>{},1000);return}
if(does==='limit'){fs.writeFileSync(out,"You've hit your usage limit. Try again in 2 seconds.");process.exit(0)}
if(does==='empty')process.exit(0);
if(does==='context')fs.appendFileSync('.planning/phases/01-x/01-CONTEXT.md','\\nmore\\n');
if(does==='plan')fs.appendFileSync('.planning/phases/01-x/01-01-PLAN.md','\\nby hand\\n');
const readOf=id=>does==='unread'?'':'Read in full: '+id+'-PLAN.md\\n\\n',readAll=()=>[...ask.matchAll(/^- .(Read in full: \\S+).$/gm)].map(m=>m[1]+'\\n').join('')+'\\n';
if(does.startsWith('praise')){const ids=/Only group/.test(ask)?[...ask.matchAll(/^- (\\d\\S*-\\d+)$/gm)].map(m=>'## '+m[1]+'\\n\\n'+readOf(m[1])):[readAll()];fs.writeFileSync(out,ids.map(h=>h+'### Summary\\n\\nSound: call '+nth+' read it all.'+(does==='praise'?'':' It fits.'.repeat(200))+'\\n\\n### Strengths\\n\\n- Good names.\\n\\n### Concerns\\n\\nNone.\\n').join('\\n'));process.exit(0)}
if(/Only where the groups meet/.test(ask)){fs.writeFileSync(out,does==='none'?'':(does==='unread'?'':readAll())+'No findings.\\n');process.exit(0)}
if(/Only group \\d+ is reviewed here/.test(ask)){fs.writeFileSync(out,[...ask.matchAll(/^- (\\d\\S*-\\d+)$/gm)].map(m=>'## '+m[1]+'\\n\\n'+readOf(m[1])+(does==='clean'?'No findings.\\n':does==='mute'?'### Summary\\n\\nThe plan begins with\\n':'- **HIGH**: no test for case '+nth+', '+m[1]+'-PLAN.md:3. Add one.\\n')).join('\\n')+(does==='short'||does==='clean'?'':'\\n'+('Call '+nth+' held the plans against the code, file by file. ').repeat(6)+'\\n'));process.exit(0)}
if(/## B\\. Findings|A\\. Checklist/.test(ask)){let t='## A. Checklist\\n\\n';for(let n=1;n<=10;n++)t+=n+'. checked \u2014 '+(n===4?'found: G1':'nothing missing')+'\\n';fs.writeFileSync(a[a.indexOf('-o')+1],t+'\\n## B. Findings\\n\\n### G1 \u2014 high \u2014 nothing says when it ends\\n\\nAn example.\\n');process.exit(0)}
if(fs.existsSync(here+'/review.md')){fs.writeFileSync(a[a.indexOf('-o')+1],fs.readFileSync(here+'/review.md','utf8'));process.exit(0)}
fs.writeFileSync(a[a.indexOf('-o')+1],[...ask.matchAll(/^- (\\d\\S*-\\d+)$/gm)].map(m=>'## '+m[1]+'\\n\\nHIGH: no test\\n').join('\\n'));
`;

export type World = { root: string; wt: string; env: NodeJS.ProcessEnv; git: (cwd: string, ...a: string[]) => string; run: (...a: string[]) => Promise<{ rc: number | null; out: string; err: string }>; start: (...a: string[]) => ChildProcess; ways: (o: Record<string, string>) => void; /** what the stub does in its next job: a way that runs this script (put, done and q are there) */ does: (name: string, js: string) => string; conf: (l: string) => void; plan: () => string; state: () => string; calls: () => { kind: string; ask: string; env: string[] }[]; end: () => void };
export function world(): World {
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

export const ID = /gsdt-foreman answer (\S+)/;
/** up to the question about the review, answered with yes */
export const answered = async (w: World): Promise<string> => {
  const r = await w.run('1', '--no-wait');
  const id = ID.exec(r.out)?.[1] ?? '';
  assert.notEqual(id, '', r.out + r.err);
  assert.equal((await w.run('answer', id, '1')).rc, 0);
  return id;
};
export const kinds = (w: World): string[] => w.calls().map((c) => c.kind).filter((k) => k !== 'probe');
export const until = async (what: () => boolean, ms = 20_000): Promise<void> => {
  for (const end = Date.now() + ms; !what(); await new Promise((r) => setTimeout(r, 50))) assert.ok(Date.now() < end, 'waited too long');
};
export const it = (name: string, f: (w: World) => Promise<void>): void => {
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
export const early = (w: World): string => {
  const pd = `${w.wt}/.planning/phases/01-x`;
  for (const f of ['01-CONTEXT.md', '01-SCREENS.md', '01-01-PLAN.md']) rmSync(`${pd}/${f}`);
  mkdirSync(`${w.wt}/.planning/domain`, { recursive: true });
  writeFileSync(`${w.wt}/.planning/domain/INDEX.md`, '# Index\n');
  writeFileSync(`${pd}/01-BRIEF.md`, '# X\n');
  w.git(w.wt, 'add', '.planning');
  w.git(w.wt, 'commit', '-qm', 'a phase that starts');
  return pd;
};
export const allIds = (out: string): string[] => [...new Set([...out.matchAll(/gsdt-foreman answer (\S+)/g)].map((m) => m[1] as string))];
/** a phase that is built and checked: only the owner's yes to the screens is open */
export function shown(w: World, cap = 'cap1'): string {
  const pd = `${w.wt}/.planning/phases/01-x`, put = (f: string, t: string): void => writeFileSync(`${pd}/${f}`, t);
  const conf = `${w.root}/main/.gsd.conf`;
  writeFileSync(conf, readFileSync(conf, 'utf8').replace('foreman_until = execute\n', 'acceptance = off\nfilm = off\n'));
  put('01-SCREENS.md', 'screens: yes\nby: test\n');
  put('01-REVIEWS.md', '# Review\n\n## Codex Review\n\n- HIGH: no test for zero, and that is long enough to be a review of its own\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'review');
  put('01-01-PLAN.md', `${readFileSync(`${pd}/01-01-PLAN.md`, 'utf8')}\nfolded in\n`);
  // the code first: what comes in the commit of a report was not seen by it
  writeFileSync(`${w.wt}/app.js`, 'code\n');
  w.git(w.wt, 'add', 'app.js');
  w.git(w.wt, 'commit', '-qm', 'the code');
  put('01-01-SUMMARY.md', '---\nphase: 01\nplan: 01\n---\ndone\n');
  put('01-VERIFICATION.md', '---\nstatus: passed\n---\n');
  put('01-UAT.md', '---\nstatus: complete\n---\n');
  put('01-REVIEW.md', '---\nstatus: clean\n---\n');
  put('01-VALIDATION.md', '---\nstatus: complete\nnyquist_compliant: true\n---\n');
  put('01-SECURITY.md', '---\nstatus: verified\nthreats_open: 0\n---\n');
  put('01-UI-SPEC.md', '# screens\n');
  put('01-LAYOUT.md', '# layout\n');
  w.git(w.wt, 'add', '.');
  w.git(w.wt, 'commit', '-qm', 'built');
  pictures(w, cap);
  return pd;
}
export function pictures(w: World, cap: string): void {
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
export const APPROVED = '.planning/phases/01-x/01-UI-APPROVAL.md';
/** built and checked, and the words of the screens changed after the yes to them: both yeses are open. The job's question and the screens' */
export async function askedBoth(w: World, open: (pd: string) => void = () => {}): Promise<{ pd: string; out: string; id: string }> {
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
/** the question about the screens, asked; its id */
export async function asked(w: World): Promise<string> {
  shown(w);
  const r = await w.run('1', '--no-wait');
  assert.equal(r.rc, 3, r.out + r.err);
  return ID.exec(r.out)?.[1] ?? '';
}
export const commitsOf = (w: World, f: string): number => w.git(w.wt, 'log', '--format=%s', '--', f).split('\n').filter((l) => l !== '').length;
export const AUDIT = '.planning/phases/01-x/01-UX-AUDIT.md', LOOK = '.planning/phases/01-x/01-UI-LOOK.md', ANSWERS = '.planning/phases/01-x/01-FINDINGS.md';
export const audit = (impact: string, state = 'open', last = '-'): string => `# Audit\n\n## Findings\n\nUX-1 | high | Visits | open the list | seen twice | ${impact} | mend it | ${state} | ${last}\n`;
export const byHand = (w: World, f: string, t: string): void => { writeFileSync(`${w.wt}/${f}`, t); w.git(w.wt, 'add', '.'); w.git(w.wt, 'commit', '-qm', 'by hand'); };
export const replanArgs = (w: World): string[] => {
  const jobs = readdirSync(`${w.state()}/jobs`).sort().filter((j) => j.endsWith('-replan'));
  return (JSON.parse(readFileSync(`${w.state()}/jobs/${jobs.at(-1)}/ask.json`, 'utf8')) as { args: string[] }).args;
};
