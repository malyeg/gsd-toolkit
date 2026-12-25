// env-names.ts — which env files there are and which a worktree may have, by name alone. No imports of ours: the walls of
// gsdt-foreman (src/foreman-limits.ts) read the list while they load, so nothing here may lead back to them.
import path from 'node:path';

/** the env names a worktree gets: `.env` and `.env.<part>[.<part>…]` whose parts are all in this list */
export const ENV_SAFE_PARTS = ['local', 'dev', 'develop', 'development', 'e2e', 'test'];
/** templates hold no secrets (and are usually committed anyway) */
const ENV_TEMPLATE_PARTS = ['example', 'sample', 'template', 'dist'];

/** `.env`-style file name: `.env` or `.env.<something>` */
export function isEnvName(rel: string): boolean {
  return /^\.env(\..+)?$/i.test(path.posix.basename(rel));
}

/** an env file safe for a worktree: `.env`, `.env.local`, `.env.test`, `.env.development.local`, … — never prod, staging, … */
export function envSafe(rel: string): boolean {
  const b = path.posix.basename(rel);
  if (!isEnvName(b)) return false;
  const parts = b.toLowerCase().split('.').slice(2);
  return parts.every((p) => ENV_SAFE_PARTS.includes(p) || ENV_TEMPLATE_PARTS.includes(p));
}
