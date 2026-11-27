#!/usr/bin/env bash
# scripts/run-mini-baseline.sh — run konsensu against each BugsInPy bug,
# compare findings vs bug record per spec §4.4 match tolerance:
#   file: exact  |  line: ±10  |  category: fuzzy (word overlap)
#
# Outputs:
#   runs/bugsinpy-baseline/<bug_id>/        konsensu run artifacts
#   runs/bugsinpy-baseline/results.json     detection summary + per-bug detail
#
# Usage:
#   bash scripts/run-mini-baseline.sh              # real LLM calls (zero_cost preset)
#   DRY_RUN=1 bash scripts/run-mini-baseline.sh   # skip LLM calls, report structure only
#
# NOTE: 10 bugs × ~96 calls = ~960 LLM calls. Distribute over 3 days to stay
# under free-tier quota. The script is idempotent: if a run dir exists and
# has a final-state.json, it skips that bug.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FIXTURE_DIR="$REPO_ROOT/test/fixtures/bugsinpy"
BASELINE_DIR="$REPO_ROOT/runs/bugsinpy-baseline"
DRY_RUN="${DRY_RUN:-0}"

# On Windows/Git Bash, python3 needs Windows-native paths (C:\...) not POSIX (/c/...).
# cygpath -w converts if available; otherwise pass through unchanged.
py_path() { command -v cygpath &>/dev/null && cygpath -w "$1" || echo "$1"; }

if [[ ! -f "$FIXTURE_DIR/manifest.json" ]]; then
  echo "ERROR: $FIXTURE_DIR/manifest.json not found." >&2
  echo "       Run: bash scripts/setup-bugsinpy-corpus.sh" >&2
  exit 1
fi

mkdir -p "$BASELINE_DIR"

DETECTED=0
TOTAL=0
SKIPPED=0
RESULTS_JSON_ENTRIES=()

# ── Match helper (inline python3) ──────────────────────────────────────────────
match_finding() {
  local agg_file="$1"
  local exp_file="$2"
  local exp_line="$3"
  local exp_cat="$4"

  python3 - <<PYEOF
import json, sys

agg_path  = r"""$agg_file"""
exp_file  = r"""$exp_file"""
exp_line  = int("""$exp_line""") if """$exp_line""".isdigit() else 0
exp_cat   = r"""$exp_cat"""

_CAT_BRIDGE = {
    "null_reference": "logic",  # NullPointerException/None-deref is a logic error
    "type_error":     "logic",  # Type coercion/mismatch is a logic error
    "logic_error":    "logic",
    "runtime_error":  "logic",
    "assertion_error":"logic",
    "memory_error":   "perf",
    "performance":    "perf",
    "injection":      "security",
    "auth":           "security",
    "xss":            "security",
}

def cat_fuzzy(a, b):
    """Any word from a appears in b, or vice versa (after splitting on _ and space).
    Also bridges bugsinpy taxonomy (null_reference, type_error) to konsensu taxonomy."""
    # normalize via bridge table first
    a_norm = _CAT_BRIDGE.get(a.lower().replace(" ","_"), a)
    b_norm = _CAT_BRIDGE.get(b.lower().replace(" ","_"), b)
    words_a = set(a_norm.lower().replace("_"," ").split()) | set(a.lower().replace("_"," ").split())
    words_b = set(b_norm.lower().replace("_"," ").split()) | set(b.lower().replace("_"," ").split())
    return bool(words_a & words_b)

try:
    clusters = []
    with open(agg_path) as f:
        for raw in f:
            raw = raw.strip()
            if raw:
                clusters.append(json.loads(raw))
except Exception as e:
    print(f"no_findings_file:{e}", file=sys.stderr)
    print("no_match")
    sys.exit(0)

for c in clusters:
    cfile = c.get("file_path") or ""
    # file: exact match or suffix match (relative vs absolute path variants)
    file_ok = (cfile == exp_file
               or cfile.endswith("/" + exp_file)
               or (bool(cfile) and exp_file.endswith("/" + cfile)))
    if not file_ok:
        continue
    # line: ±10 tolerance
    cline = int(c.get("line_start") or c.get("line") or 0)
    line_ok = exp_line == 0 or abs(cline - exp_line) <= 10
    if not line_ok:
        continue
    # category: fuzzy word overlap
    ccat = c.get("category", "")
    cat_ok = cat_fuzzy(ccat, exp_cat)
    if not cat_ok:
        continue
    print("match")
    sys.exit(0)

print("no_match")
PYEOF
}

# ── Process each manifest entry ────────────────────────────────────────────────
while IFS= read -r raw_entry; do
  bug_id=$(python3 -c "import json,sys; print(json.loads(sys.argv[1])['bug_id'])" "$raw_entry")
  exp_file=$(python3 -c "import json,sys; print(json.loads(sys.argv[1])['affected_file'])" "$raw_entry")
  exp_line=$(python3 -c "import json,sys; print(json.loads(sys.argv[1])['affected_line'])" "$raw_entry")
  exp_cat=$(python3 -c "import json,sys; print(json.loads(sys.argv[1])['category'])" "$raw_entry")

  diff_path="$FIXTURE_DIR/$bug_id/pr-diff.patch"
  run_dir="$BASELINE_DIR/$bug_id"

  echo ""
  echo "── $bug_id ──────────────────────────────────────────"

  if [[ ! -f "$diff_path" ]]; then
    echo "  SKIP — no pr-diff.patch (run setup-bugsinpy-corpus.sh first)"
    SKIPPED=$((SKIPPED + 1))
    RESULTS_JSON_ENTRIES+=("{\"bug_id\":\"$bug_id\",\"status\":\"skip\",\"reason\":\"no_diff\"}")
    continue
  fi

  TOTAL=$((TOTAL + 1))
  mkdir -p "$run_dir"

  # consensus-review.ts writes to $run_dir/<UUID>/ (ADR 003 stateless UUID runs).
  # Idempotency: skip if any UUID sub-run already has a final-state.json.
  existing_final=$(find "$run_dir" -maxdepth 2 -name "final-state.json" | head -1)

  if [[ -n "$existing_final" && "$DRY_RUN" == "0" ]]; then
    echo "  Already completed — reading prior result"
  else
    if [[ "$DRY_RUN" == "1" ]]; then
      echo "  DRY_RUN — skipping konsensu dispatch"
      # Write a minimal aggregated.jsonl so match logic has something to test.
      # Use a stable sub-path so re-runs don't accumulate stubs.
      mkdir -p "$run_dir/dry-run/round-1"
      echo '{"cluster_id":"dry-run","file_path":"","line_start":0,"category":"","severity_consensus":"P2","multiplier_value":1.0}' \
        > "$run_dir/dry-run/round-1/aggregated.jsonl"
    else
      echo "  Running konsensu (real LLM calls)..."
      # --enable-autofix preserves pre-Phase-1b default behavior. Per the
      # consensus-review.ts §7 phase 1b spec change, no autofix flag means
      # review-only mode; the BugsInPy baseline needs the full loop to assess
      # convergence behavior on real bugs.
      bun "$REPO_ROOT/consensus-review.ts" \
        "$diff_path" \
        --enable-autofix \
        --out "$run_dir" \
        2>&1 | tail -10 || {
          echo "  WARN: konsensu exited non-zero for $bug_id (continuing)"
        }
    fi
  fi

  # consensus-review.ts writes aggregated.jsonl at <UUID>/round-1/aggregated.jsonl
  # (3 levels deep: $run_dir/<UUID>/round-1/).  Use mindepth 3 to skip any flat
  # $run_dir/round-1/ stub left by DRY_RUN.  Pick the most-recently-modified.
  agg_file=$(find "$run_dir" -mindepth 3 -maxdepth 3 -name "aggregated.jsonl" \
               -path "*/round-1/*" ! -path "*/review/*" 2>/dev/null \
             | xargs -r ls -t 2>/dev/null | head -1)
  if [[ -z "$agg_file" ]]; then
    echo "  MISSED — no aggregated.jsonl produced"
    RESULTS_JSON_ENTRIES+=("{\"bug_id\":\"$bug_id\",\"detected\":false,\"reason\":\"no_findings_file\"}")
    continue
  fi

  result=$(match_finding "$(py_path "$agg_file")" "$exp_file" "$exp_line" "$exp_cat" 2>/dev/null || echo "no_match")
  if [[ "$result" == "match" ]]; then
    DETECTED=$((DETECTED + 1))
    echo "  DETECTED ✓  (file=$exp_file line=$exp_line cat=$exp_cat)"
    RESULTS_JSON_ENTRIES+=("{\"bug_id\":\"$bug_id\",\"detected\":true,\"expected_file\":\"$exp_file\",\"expected_line\":$exp_line,\"expected_cat\":\"$exp_cat\"}")
  else
    echo "  MISSED    (expected file=$exp_file line=$exp_line cat=$exp_cat)"
    RESULTS_JSON_ENTRIES+=("{\"bug_id\":\"$bug_id\",\"detected\":false,\"reason\":\"no_cluster_match\",\"expected_file\":\"$exp_file\",\"expected_line\":$exp_line,\"expected_cat\":\"$exp_cat\"}")
  fi

done < <(python3 -c "
import json
with open(r'$(py_path "$FIXTURE_DIR/manifest.json")') as f:
    for entry in json.load(f):
        import sys; print(json.dumps(entry))
")

# ── Summary ────────────────────────────────────────────────────────────────────
PASS_THRESHOLD=50
detection_rate=0
pass_status="false"
if [[ $TOTAL -gt 0 ]]; then
  detection_rate=$(python3 -c "print(round($DETECTED / $TOTAL * 100, 1))")
  pass_status=$(python3 -c "print('true' if $DETECTED / $TOTAL * 100 >= $PASS_THRESHOLD else 'false')")
fi

echo ""
echo "═══════════════════════════════════════════════"
echo "  Mini-baseline results"
echo "  Detected : $DETECTED / $TOTAL bugs (${detection_rate}%)"
echo "  Skipped  : $SKIPPED (missing fixtures)"
echo "  Pass (≥${PASS_THRESHOLD}%): $pass_status"
echo "═══════════════════════════════════════════════"

# Write results.json
{
  printf '{\n'
  printf '  "detected": %s,\n' "$DETECTED"
  printf '  "total": %s,\n' "$TOTAL"
  printf '  "skipped": %s,\n' "$SKIPPED"
  printf '  "detection_rate_pct": %s,\n' "$detection_rate"
  printf '  "pass_threshold_pct": %s,\n' "$PASS_THRESHOLD"
  printf '  "pass": %s,\n' "$pass_status"
  printf '  "dry_run": %s,\n' "$( [[ "$DRY_RUN" == "1" ]] && echo "true" || echo "false" )"
  printf '  "entries": [\n'
  last_idx=$(( ${#RESULTS_JSON_ENTRIES[@]} - 1 ))
  for i in "${!RESULTS_JSON_ENTRIES[@]}"; do
    if [[ $i -lt $last_idx ]]; then
      printf '    %s,\n' "${RESULTS_JSON_ENTRIES[$i]}"
    else
      printf '    %s\n' "${RESULTS_JSON_ENTRIES[$i]}"
    fi
  done
  printf '  ]\n'
  printf '}\n'
} > "$BASELINE_DIR/results.json"

echo ""
echo "Results → $BASELINE_DIR/results.json"
echo "Next    → docs/specs/2026-05-01-consensus-review-v1-design.md §4.4 (Layer 3b)"
echo "          (template at docs/archive/2026-05/2026-05-01-v0-mini-baseline-bugsinpy.md was archived 2026-05-16, never populated)"
