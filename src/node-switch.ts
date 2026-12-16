// Node switching. npm installs global packages per Node version, so a toolkit that npm placed in a
// version manager's folder is gone after `nvm use <other>` or a new default Node.
// For nvm + zsh, gsdt-setup offers (and records) a marked block in ~/.zshrc that sources
// ${XDG_CONFIG_HOME:-~/.config}/gsd/nvm.zsh, which:
//   - warns when the default Node has no gsd-toolkit (a new 24.x), with the install line;
//   - when the Node in use has no gsdt-*, defines them as functions that run the newest Node
//     folder that has the toolkit (with that folder's own node, so an older Node in use is fine);
//   - checks again after `nvm install`, `nvm use` and `nvm alias`.
// The Claude hooks are not covered: they run `node` from the session's PATH.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** a Node version manager's folder in a package path; group 1 = the Node version */
export const VM_RE = /[\\/](?:\.nvm[\\/]versions[\\/]node|fnm[\\/]node-versions|\.volta[\\/]tools[\\/]image[\\/]node)[\\/]([^\\/]+)[\\/]/;
const NVM_RE = /[\\/]\.nvm[\\/]versions[\\/]node[\\/]([^\\/]+)[\\/]/;

/** The nvm Node version the package was installed for, else null. GSD_SETUP_NVM=<version> for tests. */
export function nvmNode(pkgReal: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.GSD_SETUP_NVM) return env.GSD_SETUP_NVM;
  return NVM_RE.exec(pkgReal)?.[1] ?? null;
}

const home = (env: NodeJS.ProcessEnv): string => env.HOME ?? env.USERPROFILE ?? '';
export const zshrcPath = (env: NodeJS.ProcessEnv = process.env): string => path.join(env.ZDOTDIR || home(env), '.zshrc');
export const nvmZshPath = (env: NodeJS.ProcessEnv = process.env): string =>
  path.join(env.XDG_CONFIG_HOME || path.join(home(env), '.config'), 'gsd', 'nvm.zsh');
/** the user's login shell is zsh */
export const shellIsZsh = (env: NodeJS.ProcessEnv = process.env): boolean => path.basename(env.SHELL ?? '') === 'zsh';

const START = '# >>> gsd-toolkit: Node switching >>>';
const END = '# <<< gsd-toolkit: Node switching <<<';

/** ~/.zshrc as a path to show */
export const zshrcShown = (env: NodeJS.ProcessEnv = process.env): string =>
  env.ZDOTDIR ? path.join(env.ZDOTDIR, '.zshrc') : '~/.zshrc';

export const NVM_ZSH = `# gsd-toolkit + nvm (written by gsdt-setup; gsdt-setup --no-shell removes it)
# Warns when your default Node has no gsd-toolkit, and keeps gsdt-* working after \`nvm use\`.
_gsdt_check() {
  local pkgs=($NVM_DIR/versions/node/v*/lib/node_modules/gsd-toolkit(N/n))
  (( \${#pkgs} )) || return 0
  local def=$(nvm version default 2>/dev/null)
  [[ -z $def || -d $NVM_DIR/versions/node/$def/lib/node_modules/gsd-toolkit ]] ||
    print -P "%F{yellow}gsd-toolkit is not installed for Node $def (your default).%f Install it: curl -fsSL https://raw.githubusercontent.com/malyeg/gsd-toolkit/main/install.sh | bash"
  # the Node in use has no gsdt-*: run them with the newest Node that has them
  # (and when it has them again, drop those functions)
  (( \${#_gsdt_fns} )) && unfunction \$_gsdt_fns 2>/dev/null
  typeset -ga _gsdt_fns=()
  if ! whence -p gsdt-list >/dev/null; then
    local pkg=\${pkgs[-1]} f n
    local node=\${pkg:h:h:h}/bin/node
    for f in \${pkg:h:h:h}/bin/gsdt-*(N); do
      n=\${f:t}
      eval "$n() { \${(q)node} \${(q)pkg}/src/launch.mjs \${n#gsdt-} \\"\\$@\\"; }"
      _gsdt_fns+=($n)
    done
  fi
}
_gsdt_check
if (( $+functions[nvm] )) && (( ! $+functions[_gsdt_nvm_orig] )); then
  functions[_gsdt_nvm_orig]=$functions[nvm]
  nvm() { _gsdt_nvm_orig "$@"; local rc=$?; [[ $1 == (install|use|alias) ]] && _gsdt_check; return $rc; }
fi
`;

const block = (file: string): string => `${START}\n[ -s "${file}" ] && source "${file}"\n${END}\n`;

/** the rc text without our block */
function withoutBlock(text: string): string {
  const re = new RegExp(`\\n?${START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n[\\s\\S]*?${END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`, 'g');
  // the blank line setup put before the block goes with it; a line the block followed keeps its newline
  return text.replace(re, (m: string, at: number) => (m.startsWith('\n') && at > 0 && text[at - 1] !== '\n' ? '\n' : ''));
}

export const shellHasBlock = (env: NodeJS.ProcessEnv = process.env): boolean => {
  const rc = zshrcPath(env);
  return existsSync(rc) && readFileSync(rc, 'utf8').includes(START);
};

/**
 * on: write nvm.zsh (always refreshed) and, when addBlock, the block at the end of ~/.zshrc (once).
 * off: remove the block (the rest of the file kept byte for byte) and nvm.zsh.
 */
export function shellApply(mode: 'on' | 'off', env: NodeJS.ProcessEnv = process.env, addBlock = true): void {
  const file = nvmZshPath(env);
  const rc = zshrcPath(env);
  const text = existsSync(rc) ? readFileSync(rc, 'utf8') : null;
  if (mode === 'on') {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, NVM_ZSH);
    if (addBlock && !(text ?? '').includes(START)) {
      const before = text === null || text === '' || text.endsWith('\n') ? (text ?? '') : `${text}\n`;
      writeFileSync(rc, `${before}${before === '' ? '' : '\n'}${block(file)}`);
    }
    return;
  }
  if (text !== null && text.includes(START)) writeFileSync(rc, withoutBlock(text));
  rmSync(file, { force: true });
}
