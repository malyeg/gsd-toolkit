// gsdt-foreman end to end with a stub `claude` and a stub `codex` (never a real one): docs/plan-foreman-part1.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PKG = path.resolve(import.meta.dirname, '../..');
const skip = process.platform === 'win32' ? 'the foreman refuses on Windows' : false;

// The stub answers by what the prompt asks, and writes down each call. `stub.json` next to it changes its ways.
const CLAUDE = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),{execSync}=require('child_process');const here=path.dirname(fs.realpathSync(process.argv[1]));
if(process.argv[2]==='auth'){console.log(JSON.stringify({loggedIn:true,authMethod:'claude.ai'}));process.exit(0)}
const ask=fs.readFileSync(0,'utf8'),pd='.planning/phases/01-x/',say=o=>console.log(JSON.stringify(o));
const kind=/gsdt-foreman probe: (\\S+)/.exec(ask)?'probe':/gsdt-foreman job: (\\w+)/.exec(ask)?.[1]??'?';
fs.appendFileSync(here+'/calls',JSON.stringify({kind,ask,env:Object.keys(process.env)})+'\\n');
const git=c=>execSync('git -c user.name=t -c user.email=t@example.invalid '+c,{stdio:'ignore'});
let out={result:'moved_on',said:'done',questions:[]};
if(kind==='probe'){const t=fs.readFileSync(/gsdt-foreman probe: (\\S+)/.exec(ask)[1],'utf8');
 const lines=[...t.matchAll(/echo "(gsdt-probe \\S+ (work|wall):\\S+)=ok"/g)].map(m=>m[1]+(m[2]==='work'?'=ok':'=refused'));
 say({type:'user',message:{content:[{type:'tool_result',content:lines.join('\\n')}]}})}
if(kind==='prepare')out={result:'question',said:'one real finding',questions:[{text:'Fold the real finding in?',options:[{label:'Yes',effect:'the plan gets a test'},{label:'No',effect:'it stays'}],recommended:1}]};
if(kind==='replan'){fs.appendFileSync(pd+'01-01-PLAN.md','\\nchanged after the review\\n');git('commit -qam replan')}
if(kind==='execute'){fs.writeFileSync('built.txt','x');fs.writeFileSync(pd+'01-01-SUMMARY.md','---\\nphase: 01\\nplan: 01\\n---\\ndone\\n');git('add .');git('commit -qm build')}
say({type:'result',subtype:'success',is_error:false,session_id:'s',total_cost_usd:0.5,structured_output:out,result:''});
`;
const CODEX = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),a=process.argv,here=path.dirname(fs.realpathSync(a[1]));
if(a[2]==='login'){console.log('Logged in using ChatGPT');process.exit(0)}
if(a[2]==='sandbox'){const f=a.at(-1);if(/secret|\\.env/.test(f))process.exit(1);process.stdout.write(fs.readFileSync(f));process.exit(0)}
const ask=fs.readFileSync(0,'utf8');fs.appendFileSync(here+'/calls',JSON.stringify({kind:'codex',ask})+'\\n');
fs.writeFileSync(a[a.indexOf('-o')+1],[...ask.matchAll(/^- (\\d\\S*-\\d+)$/gm)].map(m=>'## '+m[1]+'\\n\\nHIGH: no test\\n').join('\\n'));
`;

type World = { root: string; wt: string; env: NodeJS.ProcessEnv; git: (cwd: string, ...a: string[]) => string; run: (...a: string[]) => { rc: number | null; out: string; err: string }; calls: () => { kind: string; ask: string; env: string[] }[]; end: () => void };
function world(): World {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-foreman-')));
  const main = `${root}/main`, wt = `${root}/phase-1-x`, bin = `${root}/bin`, pd = `${main}/.planning/phases/01-x`;
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, XDG_CONFIG_HOME: `${root}/config`, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ANTHROPIC_API_KEY: 'must-not-reach-a-job', PWD: '' };
  for (const k of Object.keys(env)) if (/^(CLAUDE|CODEX|GSDT_|GSD_)/.test(k)) delete env[k];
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
  writeFileSync(`${main}/.gsd.conf`, 'base = main\nproviders = claude\nreview_provider = codex\ninstall = none\n');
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
    run: (...a) => {
      const r = spawnSync(process.execPath, [`${PKG}/src/launch.mjs`, 'foreman', ...a], { cwd: wt, env, encoding: 'utf8', input: '', timeout: 60_000 });
      return { rc: r.status, out: r.stdout, err: r.stderr };
    },
    calls: () => {
      try {
        return readFileSync(`${bin}/calls`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    },
    end: () => rmSync(root, { recursive: true, force: true }),
  };
}

test('a planned phase: review, the question, the owner answers, replan, execute, stop', { skip }, () => {
  const w = world();
  try {
    const base = w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main');
    // --no-wait: with a question open it ends (exit 3) instead of waiting in the window
    const one = w.run('1', '--no-wait');
    assert.equal(one.rc, 3, one.out + one.err);
    assert.deepEqual(w.calls().map((c) => c.kind), ['probe', 'codex', 'prepare']);
    const id = /gsdt-foreman answer (\S+)/.exec(one.out)?.[1] ?? '';
    assert.match(w.run('questions').out, new RegExp(`${id}[\\s\\S]*Fold the real finding in\\?`));
    assert.equal(w.run('1', '--no-wait').rc, 3, 'started again: the same question');
    assert.deepEqual(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.kind), ['codex', 'prepare'], 'nothing was asked or reviewed twice');
    assert.equal(w.run('answer', id, '1').rc, 0);
    const two = w.run('1', '--no-wait');
    assert.equal(two.rc, 0, two.out + two.err);
    assert.deepEqual(w.calls().filter((c) => c.kind !== 'probe').map((c) => c.kind), ['codex', 'prepare', 'replan', 'execute']);
    assert.match(w.calls().find((c) => c.kind === 'replan')?.ask ?? '', new RegExp(`${id}[\\s\\S]*Yes`), 'the answer goes to the job with its id');
    assert.ok(w.calls().filter((c) => c.kind !== 'codex').every((c) => !c.env.includes('ANTHROPIC_API_KEY')));
    assert.equal(readFileSync(`${w.wt}/built.txt`, 'utf8'), 'x');
    assert.equal(w.git(w.root, '--git-dir=remote.git', 'rev-parse', 'main'), base);
    assert.match(two.out, /waited for you/);
  } finally {
    w.end();
  }
});
