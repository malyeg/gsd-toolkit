// gsdt-update — update gsd-toolkit, and GSD itself (gsd-core) to its latest version.
// The TypeScript port of bin/gsdt-update (the bash one is tests/fixtures/p11-old-bins/gsdt-update).
//
// Three ways a copy of the toolkit got here (installMode, src/version.ts):
//   checkout  a git checkout: updates nothing (pull with git; install.sh / gsdt-setup)
//   release   a GitHub-release runtime (0.10.x): hands over to its install.sh, as before
//   npm       the npm package: the release's gsd-toolkit-X.Y.Z.tgz from GitHub (checked
//             against SHA256SUMS), `npm install -g` on it, then gsdt-setup. The npm
//             registry is never asked.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { terminal, type Terminal } from '../terminal.ts';
import { spawnX } from '../spawn.ts';
import { gsdPkg } from '../common.ts';
import { coreSync, coreVersion } from '../core.ts';
import { err, inherit, out } from '../stdio.ts';
import {
  gsdFetch,
  gsdVersion,
  installMode,
  latestFetch,
  readManifest,
  setupManifestPath,
  updateRepo,
  versionGt,
} from '../version.ts';

const HELP = `
gsdt-update — update gsd-toolkit to the latest GitHub release, and GSD
itself (gsd-core) to its latest version.

Usage:
  gsdt-update                   install the latest release, if it is newer;
                               then gsd-core for each installed agent
  gsdt-update --check           print the installed and latest versions only
  gsdt-update --version <X.Y.Z> install that release (also to go back)
  gsdt-update --no-core         leave gsd-core as it is
  gsdt-update --verbose         include the install path and release source
  gsdt-update --color           show the colored report even through a pipe
  gsdt-update --no-color        show the report without colors

gsd-core is updated for each agent the install chose (claude, codex), with
the full skill profile; an agent without it gets it.

Commands and skills are replaced in place; the agents you installed for are
kept (install manifest). The release you had before stays on disk, so
going back is \`gsdt-update --version <old>\`.

Run from a git checkout, it updates nothing: the checkout is pulled with
git, and ./install.sh installs the release.

Other commands (gsdt-start, gsdt-list) print one line when a newer release is
out, at most one GitHub call a day; gsdt-doctor reports it too.
Env: GSD_NO_UPDATE_CHECK=1 turns those checks off; GSD_UPDATE_REPO=owner/name;
     GSD_NO_CORE=1 same as --no-core (tests).
`;

// Installed as the npm package: the same text, plus how that differs.
const HELP_NPM = `${HELP}
Installed as the npm package: the latest version comes from the GitHub release;
the update downloads that release's gsd-toolkit-X.Y.Z.tgz, checks it against the
release's SHA256SUMS, runs \`npm install -g\` on it, then the new version's
\`gsdt-setup --no-core\` so skills and hooks match it (--version works the same
way, also to go back). The npm registry is not used.
`;

class Die extends Error {}
const die = (m: string): never => {
  throw new Die(m);
};

/** Write the latest version to its cache file (best effort, like the bash). */
function cacheWrite(file: string, v: string): void {
  if (v === '') return;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${v}\n`);
  } catch {
    // best effort
  }
}
const cacheDir = (): string => `${process.env.XDG_CACHE_HOME || `${(process.env.HOME ?? process.env.USERPROFILE ?? '')}/.cache`}/gsd-toolkit`;

type Component = { name: string; installed: string; latest: string };
const available = (r: Component): boolean => !!r.latest && (!r.installed || versionGt(r.latest, r.installed));

function versions(ui: Terminal, rows: Component[]): void {
  const nameWidth = Math.max(22, ...rows.map(r => r.name.length + 2));
  const haveWidth = Math.max(11, ...rows.map(r => (r.installed || 'not installed').length + 2));
  const latestWidth = Math.max(11, ...rows.map(r => r.latest.length + 2));
  const narrow = nameWidth + haveWidth + latestWidth + 12 > ui.width;
  if (!narrow) out(ui.dim(`  ${'Component'.padEnd(nameWidth)}${'Installed'.padEnd(haveWidth)}${'Latest'.padEnd(latestWidth)}Status\n`));
  for (const r of rows) {
    const have = r.installed || 'not installed';
    const latest = r.latest || 'unknown';
    const unknown = !r.latest || have === 'unknown';
    const state = unknown ? ui.yellow('! Unverified') : available(r) ? ui.yellow('↑ Available')
      : versionGt(have, latest) ? ui.green('✓ Ahead') : ui.green('✓ Current');
    const target = unknown || available(r) ? ui.yellow(latest) : latest;
    if (narrow) out(`  ${r.name}\n    ${have} → ${target}  ${state}\n`);
    else out(`  ${r.name.padEnd(nameWidth)}${have.padEnd(haveWidth)}${target}${' '.repeat(latestWidth - latest.length)}${state}\n`);
  }
  out(ui.rule);
}

export async function main(argv: string[]): Promise<number> {
  // the launcher passes the dir a symlinked bin/gsdt-update sits in (the bash used `$0`)
  const linkDir = process.env.GSD_UPDATE_LINK_DIR ?? '';
  delete process.env.GSD_UPDATE_LINK_DIR;
  const ui = terminal(argv.findLast(a => a === '--color' || a === '--no-color'));
  try {
    return await run(argv, linkDir, ui);
  } catch (e) {
    if (!(e instanceof Die)) throw e;
    err(ui.report ? `  ${ui.red('✗')} ${e.message}\n` : `gsdt-update: ${e.message}\n`);
    return 1;
  }
}

async function run(argv: string[], linkDir: string, ui: Terminal): Promise<number> {
  let verbose = false;
  let check = false;
  let want = '';
  let core = (process.env.GSD_NO_CORE ?? '') === '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === '--check' || a === '-n') check = true;
    else if (a === '--color' || a === '--no-color') continue;
    else if (a === '--verbose' || a === '-v') verbose = true;
    else if (a === '--version') {
      if (i + 1 >= argv.length) die('--version needs X.Y.Z');
      want = (argv[++i] as string).replace(/^v/, '');
    } else if (a === '--no-core') core = false;
    else if (a === '-h' || a === '--help') {
      out(installMode() === 'npm' ? HELP_NPM : HELP);
      return 0;
    } else die(`unknown option: ${a} (see gsdt-update --help)`);
  }

  const pkg = gsdPkg();
  const mode = installMode(pkg);
  const home = (process.env.HOME ?? process.env.USERPROFILE ?? '');
  const installBin = linkDir !== '' ? linkDir : process.env.GSD_BIN_DIR || `${home}/.local/bin`;

  if (ui.report) {
    out(ui.heading('Update'));
    if (verbose) out(`  ${ui.dim(pkg)}\n  ${ui.dim(updateRepo())}\n\n`);
    if (ui.animate) out(`  ${ui.cyan('…')} Checking versions…`);
  }
  const cur = gsdVersion();
  const latest = latestFetch();
  const cacheFile = `${cacheDir()}/latest-version`;
  cacheWrite(cacheFile, latest);
  const rows: Component[] = [{ name: 'gsd-toolkit', installed: cur, latest }];
  if (!ui.report) out(`installed : ${cur}  (${pkg})\n`);
  if (!ui.report) out(`latest    : ${latest !== '' ? latest : 'unknown (GitHub not reachable)'}  (${updateRepo()})\n`);

  if (mode === 'checkout') {
    if (ui.report) {
      if (ui.animate) out('\r\x1b[2K');
      versions(ui, rows);
      if (!latest) out(ui.yellow('  ! Check incomplete — GitHub is unreachable.\n'));
      out(`  This is a git checkout. Update it with ${ui.cyan('git pull')}.\n  Install a release with ${ui.cyan(`${pkg}/install.sh`)}\n`);
    } else out(`• this is a git checkout, not a release — pull it with git; install the release with: ${pkg}/install.sh\n`);
    return 0;
  }

  // gsd-core: the agents this install chose (its manifest), and npm's latest
  const manifest = readManifest(mode === 'npm' ? setupManifestPath() : `${installBin}/.gsd-install-manifest`);
  const agents = (manifest.providers || 'claude').split(',');
  let coreLatest = '';
  if (core) {
    coreLatest = gsdFetch();
    cacheWrite(`${cacheDir()}/latest-gsd-core-version`, coreLatest);
    for (const a of agents) {
      const have = coreVersion(a);
      const label = a === 'claude' ? 'Claude' : a === 'codex' ? 'Codex' : a;
      rows.push({ name: `gsd-core · ${label}`, installed: have, latest: coreLatest });
      if (!ui.report) out(`gsd-core  : ${a} ${have !== '' ? have : 'not installed'}, latest ${coreLatest !== '' ? coreLatest : 'unknown (npm not reachable)'}\n`);
    }
  }

  const toolkitNew = latest !== '' && versionGt(latest, cur);
  const count = rows.filter(available).length;
  const missing = [!latest && 'GitHub', core && !coreLatest && 'npm'].filter(Boolean).join(' and ');
  const incomplete = !!missing || cur === 'unknown';
  if (ui.report) {
    if (ui.animate) out('\r\x1b[2K');
    versions(ui, rows);
    if (incomplete) out(ui.yellow(`  ! Check incomplete — ${missing ? missing + ' unreachable' : 'installed version unknown'}.\n`));
    if (check && count) out(`  ${ui.yellow(`↑ ${count} update${count === 1 ? '' : 's'} available`)}    Run ${ui.cyan('gsdt-update')}\n`);
    if (!count && !incomplete && (check || !want)) out(ui.green('  ✓ All components are up to date\n'));
  }
  if (check) {
    if (!ui.report) out(count ? '▶ update available: gsdt-update\n' : incomplete ? '⚠ check incomplete\n' : '✔ up to date\n');
    return 0;
  }
  if (want === '') {
    if (toolkitNew) want = latest;
    else if (latest !== '') {
      if (!ui.report) out('✔ gsd-toolkit is up to date\n');
    }
    else if (!core) die(mode === 'npm' ? 'cannot find the latest version — try again online, or pass --version X.Y.Z' : 'cannot find the latest release — try again online, or pass --version X.Y.Z');
    else if (!ui.report) out(`• gsd-toolkit not checked (GitHub not reachable)\n`);
  }
  let rc = 0;
  if (want !== '') {
    if (mode === 'npm') {
      rc = await npmInstall(want, ui);
      if (rc === 2) return 1; // the install itself failed: leave gsd-core alone, like a failed release download
    }
    else {
      if (!existsSync(`${pkg}/install.sh`)) die(`${pkg} has no install.sh — reinstall once with the curl line in the README`);
      // Keep this install's places: its bin dir, and (for a release runtime) its
      // releases dir. Anything else (an old --copy runtime) moves to the default.
      const relDir = path.basename(path.dirname(pkg)) === 'releases' ? path.dirname(pkg) : '';
      const r = inherit('bash', [`${pkg}/install.sh`, '--version', want, '--reuse-install-config'], {
        env: { ...process.env, GSD_BIN_DIR: installBin, GSD_RELEASES_DIR: relDir !== '' ? relDir : (process.env.GSD_RELEASES_DIR ?? '') },
      });
      if (r !== 0) {
        if (ui.report) err(ui.red(`  ✗ Installer failed (exit ${r})\n`));
        return r;
      }
    }
  }

  // After the toolkit, so a failed release download leaves gsd-core alone.
  const changes: string[] = [];
  if (want) changes.push(`    gsd-toolkit           ${cur} → ${ui.green(want)}`);
  let complete = rc === 0 && (!!want || (!!latest && cur !== 'unknown'));
  if (core) for (const [i, a] of agents.entries()) {
    const row = rows[i + 1]!;
    const ok = coreSync(a, 'update', coreLatest, ui.report ? ui : undefined);
    if (!ok) complete = false;
    else if (ui.report) {
      const installed = coreVersion(a);
      if (installed !== row.installed) changes.push(`    ${row.name.padEnd(22)}${row.installed || 'not installed'} → ${ui.green(installed)}`);
    }
  }
  if (ui.report && (want || changes.length || !complete)) {
    out(ui.rule);
    out(complete ? ui.green('  ✓ Update complete\n') : ui.yellow('  ! Update incomplete\n'));
    for (const line of changes) out(line + '\n');
  }
  return rc;
}

/** Download `url` to `file` with curl (retrying a GitHub blip). */
async function download(url: string, file: string, maxTime: number, ui: Terminal): Promise<void> {
  const child = spawnX('curl', ['-fsSL', '--retry', '3', '--retry-delay', '2', '--max-time', String(maxTime), url, '-o', file], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let detail = '';
  child.stderr.setEncoding('utf8').on('data', (s: string) => { detail = (detail + s).slice(-4096); });
  const label = `Downloading ${path.basename(file)}`;
  const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  let i = 0;
  const draw = () => out(`\r  ${ui.cyan(frames.charAt(i++ % frames.length))} ${label}`);
  const timer = ui.animate && label.length + 4 <= ui.width ? setInterval(draw, 80) : undefined;
  if (timer) draw();
  let error = '';
  const status = await new Promise<number | null>((resolve) => {
    child.on('error', e => { error = e.message; });
    child.on('close', resolve);
  });
  if (timer) {
    clearInterval(timer);
    out('\r\x1b[2K');
  }
  if (status === 0 && existsSync(file)) return;
  const why = [error, status ? `curl exit ${status}` : '', detail.trim().split('\n').pop()].filter(Boolean).join('; ');
  if (why) err(`  (${why})\n`);
  die(`download failed: ${url}`);
}

/** npm mode: install that release's .tgz globally, then run the NEW package's setup. 0 = fine, 1 = setup failed, 2 = the install failed. */
async function npmInstall(version: string, ui: Terminal): Promise<number> {
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) die('--version needs X.Y.Z');
  const name = `gsd-toolkit-${version}.tgz`;
  const base = `https://github.com/${updateRepo()}/releases/download/v${version}`;
  const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-update-'));
  try {
    if (ui.report && !ui.animate) out(`  ${ui.cyan('→')} Downloading gsd-toolkit ${version}…\n`);
    if (!ui.report) out(`▶ downloading gsd-toolkit ${version}…\n`);
    await download(`${base}/SHA256SUMS`, path.join(tmp, 'SHA256SUMS'), 30, ui);
    let want = '';
    for (const line of readFileSync(path.join(tmp, 'SHA256SUMS'), 'utf8').split('\n')) {
      const m = /^(\S+)\s+\*?(\S+)\s*$/.exec(line);
      if (m && m[2] === name) want = (m[1] as string).toLowerCase();
    }
    if (want === '') die(`${version} has no npm package; install it with its own installer: curl -fsSL https://raw.githubusercontent.com/${updateRepo()}/v${version}/install.sh | bash`);
    const tgz = path.join(tmp, name);
    await download(`${base}/${name}`, tgz, 120, ui);
    if (ui.animate) out(`  ${ui.green('✓')} Downloaded gsd-toolkit ${version}\n`);
    const have = createHash('sha256').update(readFileSync(tgz)).digest('hex');
    if (have !== want) die(`checksum mismatch for ${name} — not installed`);
    if (ui.report) out(`  ${ui.green('✓')} Verified checksum\n  ${ui.cyan('→')} Installing gsd-toolkit ${version}…\n`);
    else out(`▶ npm install -g ${name}\n`);
    const r = inherit('npm', ['install', '-g', '--no-audit', '--no-fund', tgz]);
    if (r !== 0) {
      err(`${ui.report ? ui.red('  ✗') : '⚠'} npm install failed (exit ${r}); the release's ${name} is at ${base}/${name}\n`);
      return 2;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  if (ui.report) out(`  ${ui.green('✓')} Installed gsd-toolkit ${version}\n  ${ui.cyan('→')} Refreshing skills and hooks…\n`);
  else out(`✔ gsd-toolkit ${version} installed\n`);
  // The new package's setup, so skills and hooks match the new version. It reuses
  // the agents gsdt-setup recorded. gsd-core is synced below, not there.
  const s = inherit(process.execPath, [`${gsdPkg()}/src/launch.mjs`, 'setup', '--no-core']);
  if (s !== 0) {
    err(`${ui.report ? ui.red('  ✗') : '⚠'} gsdt-setup failed (exit ${s}); run:  gsdt-setup --no-core\n`);
    return 1;
  }
  return 0;
}
