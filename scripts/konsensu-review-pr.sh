#!/usr/bin/env bash
# konsensu-review-pr.sh — run konsensu against an open GitHub PR.
#
# Wraps consensus-review.ts so it can be triggered locally after a PR is
# opened. Defaults to --review-only (halt after review/aggregate/score; no
# consolidate/fix/arbiter), which matches the design intent of PR #14's flag:
# inline / wrapper-style use that's safe inside a Claude Code session.
#
# Usage:
#   scripts/konsensu-review-pr.sh <pr-number>
#
# Env overrides:
#   KONSENSU_FULL=1            run the full 3-round loop (default: --review-only)
#   KONSENSU_QUORUM_MIN=<n>    pass --quorum-min <n>
#   KONSENSU_DIFF_DIR=<path>   where to keep saved PR diffs (default: runs/diffs)
#
# Exit codes:
#   0       review completed (sticky comment + label posted via konsensu)
#   1       bad args
#   2       gh / diff failure
#   other   propagated from consensus-review.ts

set -uo pipefail

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <pr-number>" >&2
  exit 1
fi

pr_num="$1"
if ! [[ "$pr_num" =~ ^[0-9]+$ ]]; then
  echo "error: PR number must be a positive integer (got: $pr_num)" >&2
  exit 1
fi

# Resolve PR URL via gh; fail loudly rather than silently producing the wrong URL
pr_url=$(gh pr view "$pr_num" --json url --jq .url 2>/dev/null) || {
  echo "error: PR #$pr_num not found or gh not authenticated" >&2
  exit 2
}

# Save diff so a future replay can reproduce the exact input that was reviewed.
#
# Containment: KONSENSU_DIFF_DIR is honored but must resolve inside the project
# root. Without this guard, a value like "../../etc" or an absolute path would
# let the wrapper write the diff (and any failure debris from `gh pr diff`)
# outside the repo, which is unexpected for a tool meant to operate on its own
# runs/ tree only.
project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
diff_dir="${KONSENSU_DIFF_DIR:-runs/diffs}"

# Fast-path reject: catch absolute paths and upward traversal at the string
# level BEFORE mkdir runs, so a bad value can't even create a stray directory
# outside the repo as a side-effect. The realpath check below still runs to
# catch symlink-based escapes the string check would miss.
if [[ "$diff_dir" == /* ]] || [[ "$diff_dir" == *..* ]]; then
  echo "error: KONSENSU_DIFF_DIR must be a relative path without .. (got: $diff_dir)" >&2
  exit 1
fi

mkdir -p "$diff_dir"
diff_dir_abs=$(cd "$diff_dir" && pwd)
case "$diff_dir_abs" in
  "$project_root"|"$project_root"/*) ;;
  *)
    echo "error: KONSENSU_DIFF_DIR must resolve inside $project_root (got: $diff_dir_abs)" >&2
    exit 1
    ;;
esac
diff_path="$diff_dir/pr-${pr_num}-$(date -u +%Y%m%dT%H%M%SZ).diff"

if ! gh pr diff "$pr_num" > "$diff_path"; then
  echo "error: failed to fetch diff for PR #$pr_num" >&2
  rm -f "$diff_path"
  exit 2
fi

if [[ ! -s "$diff_path" ]]; then
  echo "error: diff for PR #$pr_num is empty (nothing to review)" >&2
  rm -f "$diff_path"
  exit 2
fi

args=("$diff_path" "--pr-url" "$pr_url")
mode_label="review-only"
if [[ "${KONSENSU_FULL:-0}" == "1" ]]; then
  mode_label="full 3-round loop"
else
  args+=("--review-only")
fi
if [[ -n "${KONSENSU_QUORUM_MIN:-}" ]]; then
  if ! [[ "$KONSENSU_QUORUM_MIN" =~ ^[0-9]+$ ]]; then
    echo "error: KONSENSU_QUORUM_MIN must be a non-negative integer (got: $KONSENSU_QUORUM_MIN)" >&2
    exit 1
  fi
  args+=("--quorum-min" "$KONSENSU_QUORUM_MIN")
fi

echo "[konsensu-review-pr] PR #$pr_num — $pr_url"
echo "[konsensu-review-pr] diff: $diff_path"
echo "[konsensu-review-pr] mode: $mode_label"
echo "[konsensu-review-pr] running: bun consensus-review.ts ${args[*]}"
echo

exec bun consensus-review.ts "${args[@]}"
