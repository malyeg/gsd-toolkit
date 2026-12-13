#!/usr/bin/env bash
set -euo pipefail

if [[ "$#" -ne 1 ]]; then
  echo "Usage: bash tests/fixtures/fake-ab/replay-calculator.sh /path/to/fake-ab/codex" >&2
  exit 2
fi

revision=a1a9481f6d97aa5336f84974cd44cbc21118e14a
fixture=$(mktemp -d "${TMPDIR:-/tmp}/fake-ab-calculator.XXXXXXXX")
trap 'rm -rf -- "$fixture"' EXIT

git -C "$1" archive "$revision" | tar -x -C "$fixture"
cd "$fixture"

export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$(npm root -g)/playwright}"
unset CALCULATOR_CAPTURE_DIR
npm ci --offline --no-audit --no-fund
node scripts/check-calculator.mjs --all
