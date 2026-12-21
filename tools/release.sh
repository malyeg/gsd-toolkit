#!/usr/bin/env bash
#
# tools/release.sh — cut a release (maintainers only; not installed).
#
#   tools/release.sh <X.Y.Z> [--push]
#
# A helper: changing VERSION by hand in a commit on main does the same. Run it
# from a worktree (any branch, or detached) or the primary checkout.
#
# 1. Checks: clean, HEAD level with origin/main, X.Y.Z newer than VERSION,
#    and CHANGELOG.md has a "## X.Y.Z" section (write it first — it becomes the
#    release notes).
# 2. Writes VERSION, package.json and package-lock.json (the npm package's
#    version: release.yml refuses a release where they differ) and commits
#    "release vX.Y.Z".
# 3. With --push: lands the commit on main with tools/land.sh (push HEAD:main,
#    fast-forward only; it also brings the primary checkout up to date).
#    GitHub Actions (release.yml) sees VERSION change, runs every test suite,
#    tags the commit and publishes the release; install.sh / gsdt-update pick it
#    up from there. Without --push it prints the land command.
set -euo pipefail
die() { printf 'release: %s\n' "$*" >&2; exit 1; }
cd "$(dirname "$0")/.."
V=${1:-}; PUSH=0; [ "${2:-}" != --push ] || PUSH=1
printf '%s' "$V" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$' || die "usage: tools/release.sh X.Y.Z [--push]"
version_gt() {  # $1 > $2 ? (X.Y.Z, a leading v is fine; anything else -> false)
  local a=${1#v} b=${2#v} i x y
  printf '%s\n%s\n' "$a" "$b" | grep -qvE '^[0-9]+(\.[0-9]+){0,2}$' && return 1
  for i in 1 2 3; do
    x=$(printf '%s' "$a" | cut -d. -f"$i"); y=$(printf '%s' "$b" | cut -d. -f"$i")
    x=$((10#${x:-0})); y=$((10#${y:-0}))
    [ "$x" -gt "$y" ] && return 0
    [ "$x" -lt "$y" ] && return 1
  done
  return 1
}
CUR=$(head -1 VERSION | tr -d '[:space:]')
[ -z "$(git status --porcelain)" ] || die "uncommitted changes — commit or stash first"
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "HEAD is not level with origin/main — integrate origin/main (or land your work) first"
[ -z "$(git ls-remote --tags origin "v$V")" ] || die "tag v$V already exists"
[ "$V" != "$CUR" ] || die "VERSION is already $V: its push started the release (to retry: gh workflow run release.yml)"
version_gt "$V" "$CUR" || die "$V is older than VERSION ($CUR)"
grep -qE "^## \[?$V\]?" CHANGELOG.md || die "CHANGELOG.md has no '## $V' section — write the release notes first"

printf '%s\n' "$V" > VERSION
# package.json (+ its lock) carry the same version; npm rewrites both
npm version "$V" --no-git-tag-version --allow-same-version >/dev/null
git add VERSION package.json
[ ! -f package-lock.json ] || git add package-lock.json
git commit -qm "release v$V"
echo "✔ committed release v$V"
if [ "$PUSH" = 1 ]; then
  tools/land.sh
  echo "✔ pushed — watch: gh run list --workflow release.yml"
else
  echo "next: tools/land.sh"
fi
