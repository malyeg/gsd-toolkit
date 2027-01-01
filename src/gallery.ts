// Capture-local evidence is ignored by Git. Keep the sheet handed to the owner
// in the shared Git directory so removing a linked checkout cannot remove it.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { acceptSheetApply, acceptSheetBlock } from './accept.ts';
import { captureDigest, COMPARE, comparedFile } from './capture.ts';
import { chomp, findMain, git } from './common.ts';
import { uiFm, uiCheckList } from './ui.ts';

function commonDir(repo: string): string {
  const r = git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (r.status !== 0) throw new Error('could not locate the shared Git directory');
  return chomp(r.stdout);
}

function archiveRoot(p: string, cap: string): string {
  if (!/^\d+(?:\.\d+)?$/.test(p) || !/^[a-z0-9][a-z0-9._-]*$/i.test(cap)) throw new Error('invalid phase or capture in the gallery record');
  return `gsdt-galleries/${p}/${cap}`;
}

// Only the published pictures, sheet and acceptance walk belong to the archive.
// Ignore runner scratch directories and the acceptance helper's local metadata.
function galleryFiles(dir: string): string[] {
  if (!lstatSync(dir).isDirectory()) throw new Error(`expected a gallery directory at ${dir}`);
  const files: string[] = [];
  for (const sub of ['', 'accept/', `${COMPARE}/`, `accept/${COMPARE}/`]) {
    const folder = path.join(dir, sub);
    if (sub && !existsSync(folder)) continue;
    if (!lstatSync(folder).isDirectory()) throw new Error(`expected a directory at ${folder}`);
    for (const f of readdirSync(folder, { withFileTypes: true })) {
      if (!f.name.endsWith('.png') && f.name !== 'index.html' && !(sub === 'accept/' && f.name === 'WALK.md')) continue;
      if (!f.isFile()) throw new Error(`expected a regular file at ${path.join(folder, f.name)}`);
      files.push(sub + f.name);
    }
  }
  if (!files.includes('index.html')) throw new Error(`missing gallery sheet in ${dir}`);
  return files.sort();
}

function fingerprint(dir: string): string {
  const files = galleryFiles(dir);
  for (const [, url] of readFileSync(path.join(dir, 'index.html'), 'utf8').matchAll(/(?:src|href)=["']([^"']+\.png)["']/gi)) {
    if (!files.includes(decodeURIComponent(url!))) throw new Error(`missing gallery picture ${url} in ${dir}`);
  }
  return captureDigest(dir, files);
}

export function savedGallery(repo: string, p: string, cap: string, record: string): string {
  const root = archiveRoot(p, cap);
  const parts = record.split('/');
  const digest = parts.at(-2) ?? '';
  if (!/^[0-9a-f]{64}$/.test(digest) || record !== `${root}/${digest}/index.html`) throw new Error('invalid saved gallery path');
  const sheet = path.join(commonDir(repo), record);
  if (fingerprint(path.dirname(sheet)) !== digest) throw new Error(`saved gallery has changed at ${sheet}`);
  return sheet;
}

function relocateSketch(html: string, repo: string, source: string, archiveDir: string): string {
  return html.replace(/(<p>Chosen sketch: <a href=")([^"]+)(")/, (link, before: string, url: string, after: string) => {
    const sketch = path.relative(repo, path.resolve(source, url));
    if (!sketch.startsWith('.planning' + path.sep)) return link;
    const target = path.join(findMain(repo), sketch);
    return before + path.relative(archiveDir, target).split(path.sep).join('/') + '/' + after;
  });
}

// Verify the archived bytes and compare the evidence that would be shown today.
// A checkout without local pictures can still validate the tracked acceptance text.
export function galleryIsCurrent(pd: string, p: string, cap: string, record: string): boolean {
  const repo = path.resolve(pd, '../../..');
  const archive = path.dirname(savedGallery(repo, p, cap, record));
  const source = path.join(pd, p + '-SHOTS');
  const live = existsSync(source) && readdirSync(source).some(name => name !== '.gitignore');
  const dir = live ? source : archive;
  const sheet = readFileSync(path.join(dir, 'index.html'), 'utf8');
  const current = acceptSheetApply(sheet, acceptSheetBlock(pd, p, path.join(dir, 'accept')));
  if (!live) return current === sheet;
  const html = relocateSketch(current, repo, source, archive);
  return captureDigest(source, galleryFiles(source), html) === path.basename(archive);
}

/**
 * Not one picture changed since the owner saw the saved sheet: the ones here are those, none more and none less, byte for
 * byte as they are compared (without the spots that change by themselves, each of them a point on the sheet). And the owner test on the sheet says what it said then: that is no review a yes may outlive.
 */
export function galleryPicturesSame(pd: string, p: string, cap: string, record: string): boolean {
  const repo = path.resolve(pd, '../../..');
  const archive = path.dirname(savedGallery(repo, p, cap, record));
  const source = path.join(pd, p + '-SHOTS');
  if (!existsSync(path.join(source, 'index.html'))) return false; // no pictures here: nothing says they are the same
  const pictures = (dir: string): string[] => galleryFiles(dir).filter((f) => f.endsWith('.png') && path.basename(path.dirname(f)) !== COMPARE);
  const now = pictures(source), then = pictures(archive);
  const sheet = readFileSync(path.join(archive, 'index.html'), 'utf8');
  return now.join() === then.join() && now.every((f) => readFileSync(comparedFile(source, f)).equals(readFileSync(comparedFile(archive, f))))
    && acceptSheetApply(sheet, acceptSheetBlock(pd, p, path.join(source, 'accept'))) === sheet;
}

/** The folder with the pictures the owner said yes to, as they were kept; '' = no yes, or they are not there as they were. */
export function approvedPictures(repo: string, pd: string, p: string): string {
  const f = path.join(pd, p + '-UI-APPROVAL.md'), record = uiFm(f, 'gallery');
  if (uiFm(f, 'status') !== 'approved' || !record) return '';
  try {
    return path.dirname(savedGallery(repo, p, uiFm(f, 'capture'), record));
  } catch {
    return '';
  }
}

export function saveGallery(repo: string, pd: string, p: string, cap: string): { sheet: string; record: string } {
  const source = path.join(pd, p + '-SHOTS');
  const shared = commonDir(repo);
  const root = path.join(shared, archiveRoot(p, cap));
  mkdirSync(root, { recursive: true });
  const stage = mkdtempSync(path.join(root, '.saving-'));
  try {
    const files = galleryFiles(source);
    for (const f of files) {
      const dest = path.join(stage, f);
      mkdirSync(path.dirname(dest), { recursive: true });
      copyFileSync(path.join(source, f), dest);
    }
    const check = path.join(pd, p + '-UI-CHECK.md');
    if (/^[0-9a-f]{12}$/.test(cap) && uiFm(check, 'runner')) {
      const names = [...uiCheckList(check, 'Shots'), ...uiCheckList(check, 'Walk shots')].map(line => line.split(' | ').at(-1) ?? '');
      if (names.some(name => !files.includes(name)) || captureDigest(stage, names, undefined, true).slice(0, 12) !== cap) {
        throw new Error(`the gallery pictures do not match capture ${cap}`);
      }
    }
    // The generated sheet links to the tracked sketch relative to SHOTS/.
    // Resolve it from the landed checkout when the archive moves into .git.
    const index = path.join(stage, 'index.html');
    const html = readFileSync(index, 'utf8');
    const relocated = relocateSketch(html, repo, source, stage);
    if (relocated !== html) writeFileSync(index, relocated);
    const digest = fingerprint(stage);
    const dest = path.join(root, digest);
    try {
      renameSync(stage, dest);
    } catch (e) {
      if (!existsSync(dest) || fingerprint(dest) !== digest) throw e;
    }
    return { sheet: path.join(dest, 'index.html'), record: `${archiveRoot(p, cap)}/${digest}/index.html` };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

export function preserveApproval(repo: string, pd: string, p: string): string {
  const approval = path.join(pd, p + '-UI-APPROVAL.md');
  if (uiFm(approval, 'status') !== 'approved') return '';
  const cap = uiFm(approval, 'capture');
  const record = uiFm(approval, 'gallery');
  if (record) return savedGallery(repo, p, cap, record);
  if (cap !== uiFm(path.join(pd, p + '-UI-CHECK.md'), 'capture')) throw new Error('the available pictures belong to a different capture');
  const root = path.join(commonDir(repo), archiveRoot(p, cap));
  // Older approvals have no gallery field. Index their exact record locally
  // so the merged checkout can reopen them without modifying project history.
  const key = createHash('sha256').update(readFileSync(approval)).digest('hex');
  const marker = path.join(root, 'approval-' + key);
  if (existsSync(marker)) return savedGallery(repo, p, cap, readFileSync(marker, 'utf8').trim());
  const gallery = saveGallery(repo, pd, p, cap);
  const stage = mkdtempSync(path.join(root, '.index-'));
  try {
    const tmp = path.join(stage, 'record');
    writeFileSync(tmp, gallery.record);
    renameSync(tmp, marker);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  return gallery.sheet;
}
