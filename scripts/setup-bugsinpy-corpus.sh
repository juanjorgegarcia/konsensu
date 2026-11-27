#!/usr/bin/env bash
# scripts/setup-bugsinpy-corpus.sh — clone BugsInPy, extract 10 stratified bugs,
# save diffs + metadata to test/fixtures/bugsinpy/.
#
# Stratification: 3 pandas, 3 requests, 2 youtube-dl, 2 tqdm
# Each bug yields:
#   test/fixtures/bugsinpy/<project>-<id>/pr-diff.patch   (the fix patch = "PR under review")
#   test/fixtures/bugsinpy/<project>-<id>/bug-meta.json   (file, line, category metadata)
#   test/fixtures/bugsinpy/manifest.json                  (index of all 10 bugs)
#
# Category inference is fuzzy — override bug-meta.json manually if wrong.
#
# Usage:
#   bash scripts/setup-bugsinpy-corpus.sh [--keep-clone]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FIXTURE_DIR="$REPO_ROOT/test/fixtures/bugsinpy"
BUGSINPY_URL="https://github.com/soarsmu/BugsInPy"
KEEP_CLONE=false

for arg in "$@"; do
  [[ "$arg" == "--keep-clone" ]] && KEEP_CLONE=true
done

TMP_DIR="$(mktemp -d)"
cleanup() { [[ "$KEEP_CLONE" == false ]] && rm -rf "$TMP_DIR"; }
trap cleanup EXIT

echo "[setup-bugsinpy] Cloning BugsInPy (shallow)..."
git clone --depth=1 --quiet "$BUGSINPY_URL" "$TMP_DIR/BugsInPy"
BUGSINPY="$TMP_DIR/BugsInPy"

mkdir -p "$FIXTURE_DIR"

# 10 stratified bugs — project and bug_id
declare -a BUGS=(
  "pandas:1"
  "pandas:2"
  "pandas:3"
  "requests:1"
  "requests:2"
  "requests:3"
  "youtube-dl:1"
  "youtube-dl:2"
  "tqdm:1"
  "tqdm:2"
)

MANIFEST_ENTRIES=()

for entry in "${BUGS[@]}"; do
  project="${entry%%:*}"
  bug_num="${entry##*:}"
  bug_id="${project}-${bug_num}"
  src="$BUGSINPY/projects/$project/bugs/$bug_num"

  if [[ ! -d "$src" ]]; then
    echo "[setup-bugsinpy] WARN: $src not found — skipping $bug_id"
    continue
  fi

  dest="$FIXTURE_DIR/$bug_id"
  mkdir -p "$dest"

  cp "$src/bug_patch.txt" "$dest/pr-diff.patch"
  [[ -f "$src/test_patch.txt" ]] && cp "$src/test_patch.txt" "$dest/test-patch.txt" || true

  # Parse bug_data.json with python3 (required by BugsInPy env anyway)
  bug_data="$src/bug_data.json"
  buggy_commit=""
  fixed_commit=""
  if command -v python3 &>/dev/null && [[ -f "$bug_data" ]]; then
    buggy_commit=$(python3 -c "
import json, sys
d = json.load(open('$bug_data'))
print(d.get('buggy_commit_id', ''))
" 2>/dev/null || echo "")
    fixed_commit=$(python3 -c "
import json, sys
d = json.load(open('$bug_data'))
print(d.get('fixed_commit_id', ''))
" 2>/dev/null || echo "")
  fi

  # Extract affected file from first --- line (strip a/ prefix)
  affected_file=$(grep '^--- ' "$dest/pr-diff.patch" | head -1 | sed 's|^--- a/||' | sed 's|^--- ||' || echo "")
  # Extract line number from first @@ hunk header
  affected_line=$(grep '^@@' "$dest/pr-diff.patch" | head -1 | \
    sed -n 's/^@@ -\([0-9]*\).*/\1/p' || echo "0")
  affected_line="${affected_line:-0}"

  # Fuzzy category inference from patch content
  patch_text=$(cat "$dest/pr-diff.patch")
  category="logic_error"
  if echo "$patch_text" | grep -qiE '\bNone\b|\.isna\(\)|NaN|is None|not None'; then
    category="null_reference"
  elif echo "$patch_text" | grep -qiE '\bIndexError\b|\bKeyError\b|\.iloc\[|\.loc\[|\bslice\b'; then
    category="index_error"
  elif echo "$patch_text" | grep -qiE '\bTypeError\b|isinstance\(|int\(|float\(|str\(|bytes\('; then
    category="type_error"
  elif echo "$patch_text" | grep -qiE '\bValueError\b|invalid|assert |raise '; then
    category="value_error"
  fi

  cat > "$dest/bug-meta.json" <<METAEOF
{
  "bug_id": "$bug_id",
  "project": "$project",
  "bug_number": $bug_num,
  "affected_file": "$affected_file",
  "affected_line": $affected_line,
  "category": "$category",
  "buggy_commit": "$buggy_commit",
  "fixed_commit": "$fixed_commit"
}
METAEOF

  MANIFEST_ENTRIES+=("{\"bug_id\":\"$bug_id\",\"affected_file\":\"$affected_file\",\"affected_line\":$affected_line,\"category\":\"$category\"}")
  echo "[setup-bugsinpy] Prepared $bug_id  file=$affected_file line=$affected_line cat=$category"
done

# Write manifest.json
{
  printf '[\n'
  last_idx=$(( ${#MANIFEST_ENTRIES[@]} - 1 ))
  for i in "${!MANIFEST_ENTRIES[@]}"; do
    if [[ $i -lt $last_idx ]]; then
      printf '  %s,\n' "${MANIFEST_ENTRIES[$i]}"
    else
      printf '  %s\n' "${MANIFEST_ENTRIES[$i]}"
    fi
  done
  printf ']\n'
} > "$FIXTURE_DIR/manifest.json"

echo ""
echo "[setup-bugsinpy] Done — ${#MANIFEST_ENTRIES[@]} bugs written to $FIXTURE_DIR"
echo "  manifest: $FIXTURE_DIR/manifest.json"
echo "  Next: bash scripts/run-mini-baseline.sh"
