#!/usr/bin/env bash
# extract-deliberator-record.sh — emit one M4 corpus record per (run, side) pair.
#
# Per docs/specs/2026-05-11-m4-deliberator-efficiency-design.md §2.1, this
# script reads a comparison-run directory (the output of
# scripts/run-verdict-comparison.sh) and emits JSONL records compliant with
# the v1 deliberator-record schema. One record per side (v1, v2), one line
# per record.
#
# Idempotency:
#   For each (run-label, side) pair, the output file is OVERWRITTEN on
#   re-run. Never appended. The script is safe to re-run any number of times
#   on the same input dirs — no duplicate records accumulate.
#
# Missing arbiter-verdict.json:
#   ADR 005 + ADR 021: V1 runs that halt with unresolved P0/P1 emit no
#   arbiter-verdict.json (gate not opened). V2 runs that haven't completed
#   yet (mid-batch) also lack it. In both cases the record is STILL emitted,
#   with `deliberator_output: []`. The input + final-state context is
#   useful training data even without the verdict — and the empty array
#   signals "no verdict produced" unambiguously.
#
# Schema reference: docs/specs/2026-05-11-m4-deliberator-efficiency-design.md §2.1
#
# Usage:
#   scripts/extract-deliberator-record.sh <comparison-run-dir>
#   scripts/extract-deliberator-record.sh --all
#
# Examples:
#   scripts/extract-deliberator-record.sh runs/comparison-smoke-pr-31
#   scripts/extract-deliberator-record.sh --all     # loop over runs/comparison-*/
#
# Dependencies:
#   - jq (used for JSON manipulation; already required elsewhere in repo)
#   - bash 4+
#
# Output layout (matches spec §2.3):
#   corpus/deliberator-records/v1/seed/<run-label>-v1.jsonl       (bootstrap subset)
#   corpus/deliberator-records/v1/seed/<run-label>-v2.jsonl
#   corpus/deliberator-records/v1/continuous/<run-label>-v1.jsonl (M4-γ ongoing)
#   corpus/deliberator-records/v1/continuous/<run-label>-v2.jsonl
#
# Seed-vs-continuous heuristic:
#   Records land in seed/ when the source run dir's label starts with
#     - "comparison-smoke-"  (bootstrap smoke runs)
#     - "comparison-batch-"  (initial batch runs)
#   Otherwise they land in continuous/. This matches §2.3's intent: seed is the
#   one-shot constructed bootstrap subset, continuous is everything else
#   produced by the M4-γ post-final-state hook.
#
# Exit codes:
#   0  success (records written for all (run, side) pairs that had any side dir)
#   1  bad usage
#   2  jq not on PATH
#   3  partial extraction (some sides skipped due to missing required files;
#      printed to stderr but other sides still wrote successfully)

set -euo pipefail

# ── helpers ────────────────────────────────────────────────────────────────────
log() {
  printf '[extract] %s\n' "$*" >&2
}

usage() {
  grep -E '^# ' "$0" | sed -e 's/^# \?//' >&2
  exit 1
}

require_jq() {
  if ! command -v jq >/dev/null 2>&1; then
    log "FAIL: jq not found on PATH. Install jq before re-running."
    exit 2
  fi
}

# The script operates relative to the CALLER's cwd. It does NOT auto-cd into
# a project root — the caller chooses where corpus/ lives. This matches the
# pattern in scripts/wait-for-pr-checks.sh and lets tests run against
# synthetic fixtures in $TMPDIR. The convenience-script for production use
# (scripts/extract-all-deliberator-records.sh) sets cwd before invoking.

# extract_record: emit ONE JSONL record to stdout for one (run-side-dir, label, side, side-label).
#
# Arguments:
#   $1 — run-side-dir: e.g., runs/comparison-smoke-pr-31/v2/092e3355-.../
#   $2 — run-label:    e.g., smoke-pr-31 (the bit after "comparison-")
#   $3 — side:         "v1" or "v2"
#
# Reads from run-side-dir:
#   - metadata.json (required; bail if missing)
#   - input-diff.patch (presence checked; not inlined)
#   - {round-N}/aggregated.jsonl (LAST round; clustered_findings inlined)
#   - arbiter-verdict.json (optional; absent → deliberator_output: [])
#   - final-state.json (optional; used for gate_status when present)
#   - preflight.json (optional; not currently used by record schema)
#
# Returns: 0 on success (record on stdout); 1 if metadata.json missing.
extract_record() {
  local side_dir="$1"
  local label="$2"
  local side="$3"
  local meta_path="${side_dir}/metadata.json"
  local diff_path="${side_dir}/input-diff.patch"
  local verdict_path="${side_dir}/arbiter-verdict.json"
  local final_state_path="${side_dir}/final-state.json"

  if [[ ! -f "$meta_path" ]]; then
    log "SKIP: $side_dir missing metadata.json (incomplete run?)"
    return 1
  fi

  # Locate the LAST round's aggregated.jsonl. Round dirs are named round-1,
  # round-2, ..., round-N. Sort numerically descending.
  #
  # last_round_n tracking: bash arithmetic can't carry "null" — use 0 as the
  # internal "no rounds found yet" sentinel during the loop, then convert to
  # JSON null at emit time. round_n=0 must NEVER reach the output record
  # because schema §2.1 doesn't document 0 as valid ("no rounds yet" = null).
  local last_round_agg=""
  local last_round_n=0
  if [[ -d "$side_dir" ]]; then
    # Use a sort key that handles round-1..round-9..round-10 correctly.
    while IFS= read -r round_dir; do
      [[ -z "$round_dir" ]] && continue
      local n
      n="$(basename "$round_dir" | sed -E 's/^round-//')"
      [[ "$n" =~ ^[0-9]+$ ]] || continue
      if (( n > last_round_n )); then
        local agg="${round_dir}/aggregated.jsonl"
        if [[ -f "$agg" ]]; then
          last_round_n="$n"
          last_round_agg="$agg"
        fi
      fi
    done < <(find "$side_dir" -maxdepth 1 -type d -name 'round-*' 2>/dev/null)
  fi

  # Convert internal 0-sentinel → JSON null for emission (see §2.1: round_n
  # is null when no rounds were detected; integer N otherwise).
  local round_n_json
  if (( last_round_n == 0 )); then
    round_n_json="null"
  else
    round_n_json="$last_round_n"
  fi

  # Build clustered_findings array. If no aggregated.jsonl, emit empty array.
  local clustered_findings_json="[]"
  if [[ -n "$last_round_agg" ]]; then
    # `jq -s` slurps JSONL lines into a single array.
    clustered_findings_json="$(jq -cs '.' "$last_round_agg")"
  fi

  # Pull metadata fields. Use jq -r for strings, jq -c for nested arrays.
  local diff_sha preset providers_active_json run_id started_at
  diff_sha="$(jq -r '.pr_diff_sha256 // ""' "$meta_path")"
  preset="$(jq -r '.preset_used // "unknown"' "$meta_path")"
  # `// empty` guards against missing `.providers` array (older metadata.json
  # variants); without it `.providers[]` raises on null and aborts extraction.
  providers_active_json="$(jq -c '[.providers // empty | .[] | select(.status == "succeeded") | .provider]' "$meta_path")"
  run_id="$(jq -r '.run_id' "$meta_path")"
  started_at="$(jq -r '.started_at // ""' "$meta_path")"

  # gate_status: prefer final-state.decision; otherwise mark "in_progress".
  local gate_status="in_progress"
  if [[ -f "$final_state_path" ]]; then
    gate_status="$(jq -r '.decision // .reason // "unknown"' "$final_state_path")"
  fi

  # Build deliberator_output array. If arbiter-verdict.json absent, empty.
  local deliberator_output_json="[]"
  if [[ -f "$verdict_path" ]]; then
    local verdict_prompt_version
    # Log BEFORE jq runs so a malformed file is attributable in postmortem
    # (jq's own stderr names the offending path but not why extraction was
    # touching it). If jq fails, set -e propagates and the caller drops a
    # SKIP for this side.
    if ! verdict_prompt_version="$(jq -r '.prompt_version // "arbiter-unknown"' "$verdict_path" 2>&1)"; then
      log "FAIL: malformed arbiter-verdict.json at $verdict_path"
      return 1
    fi
    # Model id is known statically: ADR 021 says Opus 4.7 is the V2 deliberator
    # (and ADR 005 said the same for V1). Hard-code per side until lib/arbiter
    # plumbing exposes the model id directly in arbiter-verdict.json (separate
    # work item; not blocking M4 corpus extraction).
    local provider_id="anthropic/claude-opus-4.7"
    if ! deliberator_output_json="$(jq -c \
      --arg provider_id "$provider_id" \
      '[{
        provider_id: $provider_id,
        verdict: (.verdict // null),
        reasoning: (.reasoning // ""),
        blocking_findings: (.blocking_findings // []),
        advisory_findings: (.advisory_findings // []),
        confidence: (.confidence // null),
        tokens_in: null,
        tokens_out: null,
        latency_ms: null,
        prompt_version: (.prompt_version // "arbiter-unknown")
      }]' "$verdict_path" 2>&1)"; then
      log "FAIL: malformed arbiter-verdict.json at $verdict_path"
      return 1
    fi
  fi

  # Source run dir, relative to project root, for portability.
  # side_dir is already a relative path when called via the entrypoint.
  local source_run_dir="$side_dir"
  # Normalize Windows path separators if any leaked through (msys/git-bash).
  source_run_dir="${source_run_dir//\\//}"

  # Captured-at: current ISO8601 UTC timestamp.
  local captured_at
  captured_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

  # Assemble the final record via jq. Large JSON fragments (clustered_findings,
  # deliberator_output, providers_active) are written to temp files and loaded
  # with --slurpfile to avoid exceeding Windows ARG_MAX (~32KB) when payloads
  # like round-2/aggregated.jsonl are 27KB+.
  # TODO(m4-gamma): prior_verdicts is always hardcoded to [] in v1 records.
  # Spec §2.1 / §4.1 reserve the field for multi-round trajectories — when the
  # M4-γ continuous-extraction hook fires after final-state.json, it has
  # access to per-round arbiter-verdict.json blobs and can populate this with
  # the sequence of verdicts that preceded the final one. Deferred to that
  # follow-up PR; v1 records ship with []. Multi-round trajectory shape is
  # a v2 schema concern (round_context becomes per-round-indexed).
  local tmp_cf tmp_do tmp_pa
  tmp_cf="$(mktemp)"
  tmp_do="$(mktemp)"
  tmp_pa="$(mktemp)"
  # shellcheck disable=SC2064
  trap "rm -f '$tmp_cf' '$tmp_do' '$tmp_pa'" RETURN

  printf '%s' "$clustered_findings_json"  > "$tmp_cf"
  printf '%s' "$deliberator_output_json"  > "$tmp_do"
  printf '%s' "$providers_active_json"    > "$tmp_pa"

  jq -cn \
    --arg diff_sha "$diff_sha" \
    --arg diff_path "$diff_path" \
    --slurpfile clustered_findings "$tmp_cf" \
    --argjson round_n "$round_n_json" \
    --arg gate_status "$gate_status" \
    --arg preset "$preset" \
    --slurpfile providers_active "$tmp_pa" \
    --slurpfile deliberator_output "$tmp_do" \
    --arg run_id "$run_id" \
    --arg captured_at "$captured_at" \
    --arg source_run_dir "$source_run_dir" \
    '{
      input: {
        diff_sha: $diff_sha,
        diff_path: $diff_path,
        clustered_findings: $clustered_findings[0],
        round_context: {
          round_n: $round_n,
          gate_status: $gate_status,
          prior_verdicts: []
        },
        metadata: {
          preset: $preset,
          providers_active: $providers_active[0]
        }
      },
      deliberator_output: $deliberator_output[0],
      label: {
        was_correct: null,
        correction_target: null,
        label_source: null
      },
      meta: {
        run_id: $run_id,
        captured_at: $captured_at,
        source_run_dir: $source_run_dir,
        extraction_version: "v1"
      }
    }'
}

# extract_one_run: handle a single comparison-run dir; emit records to
# corpus/deliberator-records/v1/<run-label>-{v1,v2}.jsonl.
#
# Returns 0 on success; 3 if at least one side was skipped.
extract_one_run() {
  local run_dir="$1"
  local run_dir_basename
  run_dir_basename="$(basename "$run_dir")"
  local run_label
  run_label="$(printf '%s' "$run_dir_basename" | sed -E 's/^comparison-//')"

  # Seed-vs-continuous routing per script header heuristic + spec §2.3.
  # comparison-smoke-* and comparison-batch-* are the bootstrap runs that
  # populate the seed subset; everything else is continuous (M4-γ hook input).
  local subdir="continuous"
  case "$run_dir_basename" in
    comparison-smoke-*|comparison-batch-*) subdir="seed" ;;
  esac

  local corpus_root="corpus/deliberator-records/v1/${subdir}"
  mkdir -p "$corpus_root"

  local any_written=0
  local any_skipped=0

  for side in v1 v2; do
    local side_root="${run_dir}/${side}"
    if [[ ! -d "$side_root" ]]; then
      # Side simply wasn't run (e.g., --skip-v1 used). Not an error;
      # don't flag as partial.
      log "skip: $run_label/$side (side dir absent — likely --skip flag was used)"
      continue
    fi

    # consensus-review.ts creates exactly one UUID subdir per --out. Find it.
    # Multiple UUID dirs would indicate the same --out was reused across
    # distinct runs (rare; usually a misuse). Pick the first and warn loudly
    # so postmortem can identify the discarded ones.
    local uuid_dirs_count
    uuid_dirs_count="$(find "$side_root" -maxdepth 1 -mindepth 1 -type d 2>/dev/null | wc -l | tr -d ' ')"
    local uuid_subdir
    uuid_subdir="$(find "$side_root" -maxdepth 1 -mindepth 1 -type d 2>/dev/null | head -1)"
    if [[ -z "$uuid_subdir" ]]; then
      # Side dir exists but is empty — partial run that died before any UUID
      # subdir was created. Flag as skipped + partial.
      log "SKIP: $run_label/$side (no UUID subdir found — early-abort run?)"
      any_skipped=1
      continue
    fi
    if (( uuid_dirs_count > 1 )); then
      log "WARN: $run_label/$side has ${uuid_dirs_count} UUID subdirs; picking $(basename "$uuid_subdir") and ignoring the rest"
    fi

    local out_path="${corpus_root}/${run_label}-${side}.jsonl"
    # Idempotent overwrite: write to a temp file, then atomic move.
    local tmp_out
    tmp_out="$(mktemp)"
    # On bash error within extract_record, leave temp file alone; cleanup in trap.
    if record_json="$(extract_record "$uuid_subdir" "$run_label" "$side")"; then
      printf '%s\n' "$record_json" > "$tmp_out"
      mv -f "$tmp_out" "$out_path"
      log "WROTE: $out_path"
      any_written=1
    else
      rm -f "$tmp_out"
      any_skipped=1
    fi
  done

  if (( any_written == 0 )); then
    log "FAIL: no records written for $run_label"
    return 3
  fi
  if (( any_skipped )); then
    return 3
  fi
  return 0
}

# ── main ───────────────────────────────────────────────────────────────────────
require_jq

if [[ $# -lt 1 ]]; then
  usage
fi

partial=0

if [[ "$1" == "--all" ]]; then
  shift
  found_any=0
  while IFS= read -r d; do
    [[ -z "$d" ]] && continue
    found_any=1
    extract_one_run "$d" || partial=1
  done < <(find runs -maxdepth 1 -type d -name 'comparison-*' 2>/dev/null | sort)

  if (( found_any == 0 )); then
    log "no runs/comparison-* directories found"
    exit 0
  fi
elif [[ "$1" == "-h" || "$1" == "--help" ]]; then
  usage
else
  run_dir="$1"
  if [[ ! -d "$run_dir" ]]; then
    log "FAIL: not a directory: $run_dir"
    exit 1
  fi
  extract_one_run "$run_dir" || partial=1
fi

if (( partial )); then
  log "extraction completed with partial-skip warnings (exit 3)"
  exit 3
fi

log "extraction complete"
exit 0
