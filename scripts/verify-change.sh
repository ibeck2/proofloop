#!/usr/bin/env bash
# Record the same suite before and after a change in the current worktree.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
phase=${1:-}
name=${2:-}
if ! [[ "$phase" =~ ^(before|after)$ && "$name" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ ]]; then
  echo 'Usage: bash scripts/verify-change.sh before|after <change-name>' >&2
  exit 2
fi
plan="docs/verification/$name.md"
for heading in '実装前の検証' '実装' '実装後の検証'; do
  grep -qx "## $heading" "$plan" || { echo "Missing $heading in $plan" >&2; exit 2; }
done
out="$(git rev-parse --git-path proofloop-checks)/$name"
mkdir -p "$out"
if [[ "$phase" == after ]]; then
  [[ -s "$out/before.ok" ]] && git merge-base --is-ancestor "$(cat "$out/before.ok")" HEAD ||
    { echo 'Run the before check on this branch first.' >&2; exit 2; }
else
  rm -f "$out/after.ok"
fi
rm -f "$out/$phase.ok"
unset CLUB_QA_PREBUILT
{
  git rev-parse HEAD
  git status --short
  git diff --check HEAD
  npm test -- --maxWorkers=3
  bash scripts/club-e2e/run.sh
} 2>&1 | tee "$out/$phase.log"
git rev-parse HEAD >"$out/$phase.ok"
echo "Checks completed. Record the outcome in $plan"
