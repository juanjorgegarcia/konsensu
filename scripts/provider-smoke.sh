#!/usr/bin/env bash
# scripts/provider-smoke.sh — preflight provider regression smoke test
#
# Per Phase 1 task 1.7 (Gemini debate novel finding G1: environment validation
# lag) + G2 (secret validation: binary presence ≠ auth validity). Validates
# all 7 providers before konsensu builds aggregate logic on potentially
# silent-failing CLIs (per ADR 009).
#
# Usage:
#   bash scripts/provider-smoke.sh          # smoke active preset's providers
#   bash scripts/provider-smoke.sh --json   # output JSON for CI/programmatic use
#   bash scripts/provider-smoke.sh --strict # exit non-zero on any failure

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_PATH="${REPO_ROOT}/.konsensu/expected-providers.json"

JSON_OUTPUT=false
STRICT=false
for arg in "$@"; do
  case "$arg" in
    --json) JSON_OUTPUT=true ;;
    --strict) STRICT=true ;;
  esac
done

if [[ ! -f "$CONFIG_PATH" ]]; then
  echo "ERROR: $CONFIG_PATH not found" >&2
  exit 2
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq required for parsing $CONFIG_PATH" >&2
  exit 2
fi

# ── Per-provider check ───────────────────────────────────────────────────────

PASS_COUNT=0
FAIL_COUNT=0
declare -a RESULTS=()

record_result() {
  local name="$1" status="$2" detail="$3"
  if [[ "$status" == "ok" ]]; then
    PASS_COUNT=$((PASS_COUNT + 1))
    RESULTS+=("$name|$status|")
  else
    FAIL_COUNT=$((FAIL_COUNT + 1))
    RESULTS+=("$name|$status|$detail")
  fi
}

check_provider() {
  local name="$1"
  local kind cmd smoke_command auth_env_var smoke_model
  kind=$(jq -r ".providers.\"$name\".kind // \"cli\"" "$CONFIG_PATH" | tr -d '\r')
  cmd=$(jq -r ".providers.\"$name\".command // \"$name\"" "$CONFIG_PATH" | tr -d '\r')
  smoke_command=$(jq -r ".providers.\"$name\".smoke_command // \"_no_smoke\"" "$CONFIG_PATH" | tr -d '\r')
  auth_env_var=$(jq -r ".providers.\"$name\".auth_env_var // \"\"" "$CONFIG_PATH" | tr -d '\r')
  smoke_model=$(jq -r ".providers.\"$name\".smoke_model // \"\"" "$CONFIG_PATH" | tr -d '\r')

  # Binary check (skip for http_api kind)
  if [[ "$kind" != "http_api" ]]; then
    if ! command -v "$cmd" >/dev/null 2>&1; then
      record_result "$name" "cli_missing" "binary '$cmd' not in PATH"
      return
    fi
  fi

  # Auth env var check (when applicable)
  if [[ -n "$auth_env_var" ]]; then
    if [[ -z "${!auth_env_var:-}" ]]; then
      # Try fetching from Windows user env on MSYS
      if command -v powershell.exe >/dev/null 2>&1; then
        local env_value
        env_value=$(powershell.exe -Command "[Environment]::GetEnvironmentVariable('$auth_env_var', 'User')" 2>/dev/null | tr -d '\r')
        if [[ -z "$env_value" ]]; then
          record_result "$name" "auth_invalid" "env var $auth_env_var not set"
          return
        fi
        export "$auth_env_var=$env_value"
      else
        record_result "$name" "auth_invalid" "env var $auth_env_var not set"
        return
      fi
    fi
  fi

  # Smoke command — short timeout (15s)
  if [[ "$kind" == "http_api" ]]; then
    local response
    response=$(curl -s --max-time 15 -X POST "https://openrouter.ai/api/v1/chat/completions" \
      -H "Authorization: Bearer ${!auth_env_var}" \
      -H "Content-Type: application/json" \
      -d "{\"model\":\"$smoke_model\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with exactly: ok\"}],\"max_tokens\":10}" 2>&1)
    if echo "$response" | grep -q "\"choices\""; then
      record_result "$name" "ok" ""
    elif echo "$response" | grep -q "429"; then
      record_result "$name" "rate_limited" "OR free-tier 429 (model=$smoke_model)"
    else
      record_result "$name" "auth_or_model_invalid" "response: $(echo "$response" | head -c 100)"
    fi
    return
  fi

  if [[ "$smoke_command" == "_no_smoke" ]]; then
    record_result "$name" "ok" "binary present (no smoke command configured)"
    return
  fi

  local out
  out=$(timeout 15s bash -c "$smoke_command" 2>&1 | tail -200)
  local rc=$?
  if [[ $rc -eq 124 ]]; then
    record_result "$name" "timeout" "15s smoke timeout"
  elif [[ $rc -ne 0 ]]; then
    record_result "$name" "tool_crash" "exit=$rc"
  elif echo "$out" | grep -qi "ok"; then
    record_result "$name" "ok" ""
  else
    record_result "$name" "malformed_output" "no 'ok' in response"
  fi
}

# ── Run all providers ────────────────────────────────────────────────────────

# Strip CR (Windows line endings) from jq output to avoid $'name\r' bug
PROVIDERS=$(jq -r '.providers | keys[]' "$CONFIG_PATH" | tr -d '\r')
for p in $PROVIDERS; do
  check_provider "$p"
done

MIN_PASS_COUNT=$(jq -r '.policy.min_pass_count // 4' "$CONFIG_PATH")
FAIL_MODE=$(jq -r '.policy.fail_mode // "soft_warn"' "$CONFIG_PATH")

# ── Output ───────────────────────────────────────────────────────────────────

if [[ "$JSON_OUTPUT" == "true" ]]; then
  printf '{"pass_count": %d, "fail_count": %d, "min_pass_count": %d, "results": [' "$PASS_COUNT" "$FAIL_COUNT" "$MIN_PASS_COUNT"
  first=true
  for r in "${RESULTS[@]}"; do
    IFS='|' read -r name status detail <<< "$r"
    [[ "$first" == "true" ]] && first=false || printf ","
    printf '{"provider":"%s","status":"%s","detail":"%s"}' "$name" "$status" "$(echo "$detail" | sed 's/"/\\"/g')"
  done
  printf ']}\n'
else
  echo ""
  echo "🐙 konsensu provider preflight smoke test"
  echo "─────────────────────────────────────────────"
  for r in "${RESULTS[@]}"; do
    IFS='|' read -r name status detail <<< "$r"
    if [[ "$status" == "ok" ]]; then
      printf "  ✓ %-12s OK\n" "$name"
    else
      printf "  ✗ %-12s %s — %s\n" "$name" "$status" "$detail"
    fi
  done
  echo "─────────────────────────────────────────────"
  echo "  $PASS_COUNT/$((PASS_COUNT + FAIL_COUNT)) providers passed (min required: $MIN_PASS_COUNT)"
fi

# ── Exit policy ──────────────────────────────────────────────────────────────

if [[ "$PASS_COUNT" -lt "$MIN_PASS_COUNT" ]]; then
  echo "BLOCKING: pass_count=$PASS_COUNT below min_pass_count=$MIN_PASS_COUNT" >&2
  exit 1
fi

if [[ "$STRICT" == "true" && "$FAIL_COUNT" -gt 0 ]]; then
  echo "STRICT: $FAIL_COUNT providers failed (--strict mode)" >&2
  exit 1
fi

if [[ "$FAIL_MODE" == "hard_fail" && "$FAIL_COUNT" -gt 0 ]]; then
  echo "HARD-FAIL: $FAIL_COUNT providers failed (policy.fail_mode=hard_fail)" >&2
  exit 1
fi

# soft_warn — exit 0 even with failures, as long as min_pass_count met
exit 0
