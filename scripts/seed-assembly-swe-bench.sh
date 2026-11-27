#!/usr/bin/env bash
# scripts/seed-assembly-swe-bench.sh — assemble the SWE-Bench Verified subset
# of the M4 seed corpus.
#
# Per M4 spec §3 (docs/specs/2026-05-11-m4-deliberator-efficiency-design.md):
#   - 30 PRs from SWE-Bench Verified
#   - Stratified 5 per category × 6 categories
#     (security / perf / logic / refactor / API / test-coverage)
#   - Categorized via keyword matching (NOT LLM — preserves ADR 011 framing)
#   - Sampled with seed=11052026 for reproducibility
#
# Output layout (per spec):
#   corpus/seed/swe-bench/<category>/<instance_id>/
#     diff.patch       — the SWE-Bench fix patch
#     metadata.json    — repo, base_commit, category + confidence, hashes
#     label.json       — was_buggy:true, bug_summary, fix_summary, FAIL_TO_PASS
#
# This script does NOT run V1/V2 against the corpus — that's phase M4-β, a
# separate effort. This script only assembles the static seed.
#
# Requirements:
#   - Python 3.11+ with `datasets` package installed (HuggingFace)
#   - ~50MB free disk for the categorization intermediate + corpus files
#
# Usage:
#   bash scripts/seed-assembly-swe-bench.sh [--categorize-only]
#
#   --categorize-only   Stop after producing the categorization JSONL;
#                        skip materialization. Useful for inspecting the
#                        category distribution before committing to sample.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CORPUS_DIR="$REPO_ROOT/corpus/seed/swe-bench"
CATEGORIZED_JSONL="$REPO_ROOT/corpus/seed/swe-bench/_categorization.jsonl"

CATEGORIZE_ONLY=false
for arg in "$@"; do
  case "$arg" in
    --categorize-only) CATEGORIZE_ONLY=true ;;
    *) echo "[seed-assembly] WARN: unknown arg: $arg" >&2; exit 1 ;;
  esac
done

# Locate a usable python interpreter with datasets installed.
# Prefers an explicit env var; falls back to common locations on Windows/Linux.
PYTHON="${PYTHON:-}"
if [[ -z "$PYTHON" ]]; then
  if [[ -x "/tmp/swe-bench-venv/Scripts/python" ]]; then
    PYTHON="/tmp/swe-bench-venv/Scripts/python"
  elif [[ -x "/tmp/swe-bench-venv/bin/python" ]]; then
    PYTHON="/tmp/swe-bench-venv/bin/python"
  elif command -v python3 >/dev/null 2>&1; then
    PYTHON="python3"
  elif command -v python >/dev/null 2>&1; then
    PYTHON="python"
  else
    echo "[seed-assembly] ERROR: no python interpreter found" >&2
    exit 1
  fi
fi

echo "[seed-assembly] Using python: $PYTHON"
if ! "$PYTHON" -c "import datasets" 2>/dev/null; then
  echo "[seed-assembly] ERROR: 'datasets' package not installed in $PYTHON" >&2
  echo "  Install: $PYTHON -m pip install datasets" >&2
  echo "  Or set PYTHON env var to a venv that has it." >&2
  exit 1
fi

mkdir -p "$(dirname "$CATEGORIZED_JSONL")"

echo ""
echo "[seed-assembly] Step 1/2 — categorize 500 SWE-Bench Verified PRs..."
"$PYTHON" "$SCRIPT_DIR/seed-assembly-categorize.py" "$CATEGORIZED_JSONL"

if [[ "$CATEGORIZE_ONLY" == true ]]; then
  echo ""
  echo "[seed-assembly] --categorize-only set; stopping after categorization."
  echo "  Output: $CATEGORIZED_JSONL"
  exit 0
fi

echo ""
echo "[seed-assembly] Step 2/2 — stratified sample (5/cat × 6 cats) + materialize..."
"$PYTHON" "$SCRIPT_DIR/seed-assembly-materialize.py" "$CATEGORIZED_JSONL" "$CORPUS_DIR"

echo ""
echo "[seed-assembly] Done. Per-category corpus written to:"
echo "  $CORPUS_DIR/<category>/<instance_id>/{diff.patch,metadata.json,label.json}"
