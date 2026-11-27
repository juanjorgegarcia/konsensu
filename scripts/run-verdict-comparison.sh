#!/usr/bin/env bash
# scripts/run-verdict-comparison.sh
#
# Run konsensu twice on a single PR diff — once with V1 arbiter (default),
# once with V2 deliberator (--use-verdict-v2) — and emit a side-by-side
# comparison JSON + markdown.
#
# Per ADR 021 + redesign spec 2026-05-10 §7 phase 2, this script is the
# data-collection harness for the empirical V1↔V2 comparison. All output
# is observational per ADR 011 (NOT validation evidence) until M4
# calibration framework lands.
#
# Usage:
#   scripts/run-verdict-comparison.sh <diff-path> [--label <name>]
#
# Optional flags:
#   --label <name>      Tag for this comparison run (default: timestamp).
#                       Appended to runs/comparison-<label>/.
#   --pr-url <url>      Forward to consensus-review.ts --pr-url (for real PR
#                       runs; omit for local diff files).
#   --skip-v1           Skip the V1 run (useful when comparing V2 vs a
#                       previously-captured V1 result).
#   --skip-v2           Skip the V2 run.
#
# Output:
#   runs/comparison-<label>/v1/                — V1 run dir
#   runs/comparison-<label>/v2/                — V2 run dir
#   runs/comparison-<label>/comparison.json   — structured side-by-side
#   runs/comparison-<label>/comparison.md     — human-readable summary
#
# Cost note (per ADR 002): each run uses the zero_cost preset by default
# (subscription-amortized OAuth CLIs + free OpenRouter + local Ollama).
# Marginal cost per run is typically <$0.05 (paid OpenRouter substitution
# may fire if free providers are throttled). Two runs per comparison.
# Target N≥10 per redesign spec → estimate $1-2 total OpenRouter spend
# across 20 runs; subscription/local marginal $0.

set -euo pipefail

DIFF=""
LABEL=""
PR_URL=""
SKIP_V1=false
SKIP_V2=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --label) LABEL="$2"; shift 2 ;;
    --pr-url) PR_URL="$2"; shift 2 ;;
    --skip-v1) SKIP_V1=true; shift ;;
    --skip-v2) SKIP_V2=true; shift ;;
    -h|--help)
      grep -E '^#' "$0" | sed -e 's/^# \?//'
      exit 0
      ;;
    --*) echo "unknown flag: $1" >&2; exit 1 ;;
    *)
      if [[ -z "$DIFF" ]]; then DIFF="$1"; else
        echo "unexpected positional arg: $1" >&2; exit 1
      fi
      shift
      ;;
  esac
done

if [[ -z "$DIFF" ]]; then
  echo "usage: $0 <diff-path> [--label <name>] [--pr-url <url>] [--skip-v1] [--skip-v2]" >&2
  exit 1
fi

if [[ ! -f "$DIFF" ]]; then
  echo "diff not found: $DIFF" >&2
  exit 1
fi

if [[ -z "$LABEL" ]]; then
  LABEL=$(date -u +%Y%m%dT%H%M%SZ)
fi

OUT_BASE="runs/comparison-${LABEL}"
V1_DIR="${OUT_BASE}/v1"
V2_DIR="${OUT_BASE}/v2"
mkdir -p "$OUT_BASE"

PR_URL_FLAG=()
if [[ -n "$PR_URL" ]]; then
  PR_URL_FLAG=(--pr-url "$PR_URL")
fi

# ── V1 run ─────────────────────────────────────────────────────────────────
if [[ "$SKIP_V1" == "false" ]]; then
  echo ""
  echo "════════════ V1 RUN (legacy arbiter, prompt arbiter-v1.0) ════════════"
  echo ""
  # --enable-autofix preserves pre-Phase-1b default behavior so the V1↔V2
  # comparison is apples-to-apples (both runs exercise the arbiter step).
  bun consensus-review.ts "$DIFF" --enable-autofix --out "$V1_DIR" "${PR_URL_FLAG[@]}" || {
    echo "V1 run exited non-zero (continuing — partial run captured at $V1_DIR)" >&2
  }
else
  echo "(skipping V1 run per --skip-v1)"
fi

# ── V2 run ─────────────────────────────────────────────────────────────────
if [[ "$SKIP_V2" == "false" ]]; then
  echo ""
  echo "════════════ V2 RUN (per-round deliberator, prompt arbiter-v2.0) ═════"
  echo ""
  bun consensus-review.ts "$DIFF" --enable-autofix --use-verdict-v2 --out "$V2_DIR" "${PR_URL_FLAG[@]}" || {
    echo "V2 run exited non-zero (continuing — partial run captured at $V2_DIR)" >&2
  }
else
  echo "(skipping V2 run per --skip-v2)"
fi

# ── Locate verdict files ──────────────────────────────────────────────────
V1_VERDICT_FILE=""
V2_VERDICT_FILE=""
if [[ -d "$V1_DIR" ]]; then
  # consensus-review.ts puts arbiter-verdict.json inside the first (only)
  # subdirectory it creates under --out (named with the run UUID).
  V1_VERDICT_FILE=$(find "$V1_DIR" -name "arbiter-verdict.json" -type f 2>/dev/null | head -1 || true)
fi
if [[ -d "$V2_DIR" ]]; then
  V2_VERDICT_FILE=$(find "$V2_DIR" -name "arbiter-verdict.json" -type f 2>/dev/null | head -1 || true)
fi

# ── Build comparison.json ─────────────────────────────────────────────────
COMP_JSON="${OUT_BASE}/comparison.json"
COMP_MD="${OUT_BASE}/comparison.md"

# Use jq if available; fall back to literal strings otherwise.
read_verdict() {
  local file="$1"
  if [[ -z "$file" || ! -f "$file" ]]; then
    echo "null"
    return
  fi
  cat "$file"
}

V1_JSON=$(read_verdict "$V1_VERDICT_FILE")
V2_JSON=$(read_verdict "$V2_VERDICT_FILE")

cat > "$COMP_JSON" <<JSONEOF
{
  "label": "$LABEL",
  "diff_path": "$DIFF",
  "pr_url": "${PR_URL:-}",
  "captured_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "v1": {
    "run_dir": "$V1_DIR",
    "verdict_file": "$V1_VERDICT_FILE",
    "verdict": $V1_JSON
  },
  "v2": {
    "run_dir": "$V2_DIR",
    "verdict_file": "$V2_VERDICT_FILE",
    "verdict": $V2_JSON
  }
}
JSONEOF

# ── Build comparison.md (human-readable) ───────────────────────────────────
{
  echo "# Verdict V1↔V2 Comparison — $LABEL"
  echo ""
  echo "_Generated by \`scripts/run-verdict-comparison.sh\` on $(date -u +%Y-%m-%d). Observational per ADR 011._"
  echo ""
  echo "**Input diff:** \`$DIFF\`"
  if [[ -n "$PR_URL" ]]; then echo "**PR URL:** \`$PR_URL\`"; fi
  echo ""
  echo "## V1 (legacy ArbiterVerdict)"
  echo ""
  if [[ -n "$V1_VERDICT_FILE" && -f "$V1_VERDICT_FILE" ]]; then
    echo "Verdict file: \`$V1_VERDICT_FILE\`"
    echo ""
    echo "\`\`\`json"
    cat "$V1_VERDICT_FILE"
    echo ""
    echo "\`\`\`"
  else
    echo "_V1 verdict file not produced — likely because \`unresolved_p0_p1_count > 0\` at halt (ADR 005 binary gate)._"
  fi
  echo ""
  echo "## V2 (per-round deliberator, ADR 021)"
  echo ""
  if [[ -n "$V2_VERDICT_FILE" && -f "$V2_VERDICT_FILE" ]]; then
    echo "Verdict file: \`$V2_VERDICT_FILE\`"
    echo ""
    echo "\`\`\`json"
    cat "$V2_VERDICT_FILE"
    echo ""
    echo "\`\`\`"
  else
    echo "_V2 verdict file not produced — unexpected; V2 should fire on every final round. Check run logs at \`$V2_DIR\`._"
  fi
  echo ""
  echo "## Comparison notes (human review required)"
  echo ""
  echo "Manual fields to fill in after reviewing both verdicts side-by-side:"
  echo ""
  echo "- **Agreement**: do both verdicts point to the same merge/decline outcome?"
  echo "  - V1 \`approve\` ≈ V2 \`merge\` or \`merge_with_followup\`"
  echo "  - V1 \`decline\` ≈ V2 \`block_pending_fixes\` or \`decline\`"
  echo "- **Confidence delta**: V1 confidence vs V2 confidence."
  echo "- **Findings cited**: does V2's \`blocking_findings\` + \`advisory_findings\` capture findings V1's \`flagged_concerns\` missed?"
  echo "- **Halt case coverage**: did the run halt (rounds_exhausted / plateau_detected)? V1 should produce no verdict here; V2 should still produce one — this is the §2.3 cross-repo / hard-PR fix."
  echo "- **Cost delta**: per-PR cost (LLM calls × tokens × rate) — V2 is single Opus call same as V1 in the simple case; halt case is the new cost."
  echo ""
  echo "## Per-ADR 011"
  echo ""
  echo "This comparison is **operational evidence**, NOT validation evidence. The Verdict V2 design is a [value] choice; the per-round-vs-single-final adjudication is a [hypothesis] testable at M4+ calibration. Falsification criteria are pre-committed in ADR 021 §ADR 015 self-classification."
} > "$COMP_MD"

# ── Summary ────────────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════════════════════════════════════"
echo "  Comparison output: $OUT_BASE"
echo "  - comparison.json: $COMP_JSON"
echo "  - comparison.md:   $COMP_MD"
if [[ -n "$V1_VERDICT_FILE" ]]; then
  echo "  - V1 verdict:      $V1_VERDICT_FILE"
fi
if [[ -n "$V2_VERDICT_FILE" ]]; then
  echo "  - V2 verdict:      $V2_VERDICT_FILE"
fi
echo "════════════════════════════════════════════════════════════════════════"
