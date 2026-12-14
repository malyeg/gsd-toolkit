import { randomUUID } from 'node:crypto';
import { chmodSync, linkSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const WORKFLOW_CONFIG = '.planning/config.json';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function inspectTddConfig(projectDir: string) {
  const file = path.join(projectDir, WORKFLOW_CONFIG);
  const dir = path.dirname(file);
  const dirStat = lstatSync(dir, { throwIfNoEntry: false });
  if (dirStat && !dirStat.isDirectory()) throw new Error('.planning is not a regular directory');
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error(`${WORKFLOW_CONFIG} is not a regular file`);
  const original = stat ? readFileSync(file, 'utf8') : null;
  let config: unknown = {};
  if (original !== null) {
    try {
      config = JSON.parse(original);
    } catch {
      throw new Error(`${WORKFLOW_CONFIG} contains invalid JSON`);
    }
  }
  if (!isObject(config)) throw new Error(`${WORKFLOW_CONFIG} must contain a JSON object`);
  const workflow = config.workflow === undefined ? {} : config.workflow;
  if (!isObject(workflow)) throw new Error(`${WORKFLOW_CONFIG} workflow must be a JSON object`);
  return { file, dir, dirStat, stat, original, config, workflow };
}

/** Check that the toolkit can safely update the config's structure. */
export function validateTddConfig(projectDir: string): void {
  inspectTddConfig(projectDir);
}

/** Set the toolkit's required TDD flag while preserving the other settings. */
export function ensureTddMode(projectDir: string): boolean {
  const { file, dir, dirStat, stat, original, config, workflow } = inspectTddConfig(projectDir);
  if (workflow.tdd_mode === true) return false;
  workflow.tdd_mode = true;
  config.workflow = workflow;

  if (!dirStat) mkdirSync(dir, { recursive: true });
  const temp = path.join(dir, `.config-${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: stat?.mode ?? 0o666 });
    if (stat) {
      chmodSync(temp, stat.mode & 0o777);
      const current = lstatSync(file, { throwIfNoEntry: false });
      if (!current?.isFile() || current.ino !== stat.ino || current.mode !== stat.mode || readFileSync(file, 'utf8') !== original) {
        throw new Error(`${WORKFLOW_CONFIG} changed while enabling TDD mode`);
      }
      renameSync(temp, file);
    } else {
      // Publish without overwriting a file another process just created.
      linkSync(temp, file);
    }
  } finally {
    if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
  }
  return true;
}
