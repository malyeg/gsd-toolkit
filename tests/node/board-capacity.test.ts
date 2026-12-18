import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { it } from 'node:test';
import { normalizePath } from '../../src/spawn.ts';
import { boardStatus } from '../../src/commands/board.ts';
import { gitOk, tmp, write } from './g2-helpers.ts';

it('reuses four readers for ten repos, preserves registry order and isolates failed reads', async (t) => {
  const work = tmp('board-capacity-');
  const config = path.join(work, 'config');
  const priorConfig = process.env.XDG_CONFIG_HOME;
  const repos = Array.from({ length: 10 }, (_, i) => normalizePath(path.join(work, `repo-${i}`)));
  for (const [i, repo] of repos.entries()) {
    gitOk(work, ['init', '-q', '-b', 'main', repo]);
    if (i !== 2) write(path.join(repo, '.planning/ROADMAP.md'), '### Phase 1: Project ' + i + '\n');
  }
  write(path.join(config, 'gsd', 'repos'), repos.join('\n'));
  process.env.XDG_CONFIG_HOME = config;
  t.after(() => {
    if (priorConfig === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = priorConfig;
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const fork = t.mock.method(childProcess, 'fork');
  const exec = t.mock.method(childProcess, 'execFile');
  syncBuiltinESMExports();

  const rows = await boardStatus([]);
  assert.deepEqual(rows.map(row => row.path), repos);
  assert.equal(rows.filter(row => 'error' in row).length, 1);
  const failed = rows[2]!, last = rows[9]!;
  assert.ok('error' in failed && /ROADMAP.md not found/.test(failed.error));
  assert.ok('phases' in last && last.phases[0]?.title === 'Project 9');
  assert.equal(fork.mock.callCount() + exec.mock.callCount(), 4, 'no new process for each subsequent repo');
});
