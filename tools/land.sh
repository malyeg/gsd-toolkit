#!/usr/bin/env bash
#
# tools/land.sh — land this worktree's HEAD on main (maintainers only; not installed).
#
#   tools/land.sh
#
# Run it from the worktree whose HEAD should land. It acts on the repo of the
# current directory.
#
# 1. Checks: the worktree is clean, and HEAD already holds origin/main (after a
#    fetch). Otherwise it stops and pushes nothing: integrate origin/main in
#    your worktree (merge or rebase), retest, run it again.
# 2. Pushes HEAD to main (`git push origin HEAD:main`, fast-forward only, never
#    --force). HEAD already equal to origin/main: nothing to push.
# 3. Brings the primary checkout (the first entry of `git worktree list`) up to
#    date with `git merge --ff-only origin/main`, when it is on main. When its own
#    changes are in the way, or it is on another branch, it stays untouched and
#    a warning names the command to run later; the landing still exits 0.
#
# It never removes a worktree or a branch, runs tests, stashes or resets.
set -euo pipefail
die() { printf 'land: %s\n' "$*" >&2; exit 1; }
usage() { printf 'usage: tools/land.sh   (from the worktree to land; pushes HEAD to main, fast-forward only)\n'; }
if [ "$#" -gt 0 ]; then
  case "$1" in -h|--help) [ "$#" -gt 1 ] || { usage; exit 0; } ;; esac
  usage >&2; exit 64
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git worktree"
[ -z "$(git status --porcelain)" ] || die "uncommitted changes in this worktree — commit them first"
git fetch -q origin main || die "could not fetch origin main"
git merge-base --is-ancestor origin/main HEAD \
  || die "HEAD does not contain origin/main — integrate origin/main first (merge or rebase in your worktree, retest), then run this again"

HEAD_SHA=$(git rev-parse HEAD)
if [ "${HEAD_SHA}" = "$(git rev-parse origin/main)" ]; then
  echo "nothing to push: HEAD is origin/main"
else
  git push -q origin HEAD:main || die "push to origin main failed — the primary checkout is untouched"
  # keep the remote-tracking ref in step even when the push did not update it
  git fetch -q origin main || true
  echo "✔ pushed $(git rev-parse --short HEAD) to origin/main"
fi

# The primary checkout: the first "worktree" entry of the porcelain list.
PRIMARY=''; PBRANCH=''; PBARE=0; FIRST=1
while IFS= read -r line; do
  case "${line}" in
    'worktree '*) [ "${FIRST}" = 1 ] || break; FIRST=0; PRIMARY=${line#worktree } ;;
    'branch '*) PBRANCH=${line#branch refs/heads/} ;;
    bare) PBARE=1 ;;
    detached) PBRANCH='' ;;
  esac
done <<EOF
$(git worktree list --porcelain)
EOF
[ -n "${PRIMARY}" ] && [ "${PBARE}" = 0 ] || exit 0

CATCHUP="git -C \"${PRIMARY}\" merge --ff-only origin/main"
if [ "${PBRANCH}" != main ]; then
  printf '⚠ the primary checkout stays behind origin/main: it is on %s, not main. Later, on main: %s\n' \
    "${PBRANCH:-a detached HEAD}" "${CATCHUP}" >&2
  exit 0
fi
if [ "$(git -C "${PRIMARY}" rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then
  printf '✔ primary checkout is at %s\n' "$(git rev-parse --short origin/main)"
  exit 0
fi
if MSG=$(git -C "${PRIMARY}" merge --ff-only -q origin/main 2>&1); then
  printf '✔ primary checkout is at %s\n' "$(git -C "${PRIMARY}" rev-parse --short HEAD)"
else
  REASON=$(printf '%s\n' "${MSG}" | grep -v '^[[:space:]]' | head -1 | sed 's/^error: //' || true)
  printf '⚠ the primary checkout stays behind origin/main: %s\n  run later: %s\n' \
    "${REASON:-fast-forward not possible}" "${CATCHUP}" >&2
fi
exit 0
