#!/usr/bin/env bash
# secrets-check.sh — load secrets from BW and verify each KONSENSU_* env var
# is present + non-empty. Read-only diagnostic; touches no state.
#
# Usage:
#   bw unlock --raw | { read -r tok; export BW_SESSION="$tok"; }
#   ./scripts/secrets-check.sh
#
# Exit codes:
#   0 — all required vars populated; ready for deploy-runner.sh
#   1 — one or more required vars missing or empty

set -euo pipefail

if [ -t 1 ]; then
  C_OK="\033[0;32m"; C_WARN="\033[0;33m"; C_ERR="\033[0;31m"; C_DIM="\033[2m"; C_BOLD="\033[1m"; C_OFF="\033[0m"
else
  C_OK=""; C_WARN=""; C_ERR=""; C_DIM=""; C_BOLD=""; C_OFF=""
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOADER="$ROOT/scripts/secrets-load.sh"

if [ ! -f "$LOADER" ]; then
  echo "fatal: $LOADER not found" >&2
  exit 1
fi

# Source the loader to populate env in THIS shell.  Suppress its own status
# output (we render ours below) but propagate fatal errors (set -e is shared).
# shellcheck source=./secrets-load.sh
source "$LOADER" >/dev/null

REQUIRED=(
  KONSENSU_OCI_COMPARTMENT_ID
  KONSENSU_TAILSCALE_AUTHKEY
  KONSENSU_OPENROUTER_API_KEY
  PULUMI_CONFIG_PASSPHRASE
)

OPTIONAL=(
  KONSENSU_ANTHROPIC_API_KEY
  KONSENSU_GEMINI_API_KEY
  KONSENSU_GEMINI_PROJECT
  KONSENSU_OCI_SUBNET_ID
)

# Show a short preview without leaking the full secret.  Format:
#   "ocid1.te…sbza  (len=89)"  or  "tskey-…  (len=64)"
preview() {
  local v="$1"
  local len=${#v}
  if [ "$len" -le 12 ]; then
    printf "%s  (len=%d)" "$(printf '%s' "$v" | head -c 4)…" "$len"
  else
    printf "%s…%s  (len=%d)" "$(printf '%s' "$v" | head -c 6)" "$(printf '%s' "$v" | tail -c 4)" "$len"
  fi
}

printf "\n${C_BOLD}secrets-check — verifying KONSENSU_* env vars${C_OFF}\n"
printf "  loader:  $LOADER\n\n"

PASS=0; FAIL=0
printf "${C_BOLD}Required:${C_OFF}\n"
for v in "${REQUIRED[@]}"; do
  if [ -n "${!v:-}" ]; then
    printf "  ${C_OK}✓${C_OFF} %-32s %s\n" "$v" "$(preview "${!v}")"
    PASS=$((PASS+1))
  else
    printf "  ${C_ERR}✗${C_OFF} %-32s ${C_ERR}MISSING${C_OFF}\n" "$v"
    FAIL=$((FAIL+1))
  fi
done

printf "\n${C_BOLD}Optional:${C_OFF}\n"
for v in "${OPTIONAL[@]}"; do
  if [ -n "${!v:-}" ]; then
    printf "  ${C_OK}✓${C_OFF} %-32s %s\n" "$v" "$(preview "${!v}")"
  else
    printf "  ${C_DIM}·${C_OFF} %-32s ${C_DIM}not set${C_OFF}\n" "$v"
  fi
done

printf "\n"
if [ "$FAIL" = "0" ]; then
  printf "${C_OK}✓ all %d required secrets present${C_OFF} — ready for ${C_BOLD}./scripts/deploy-runner.sh${C_OFF}\n" "$PASS"
  exit 0
else
  printf "${C_ERR}✗ %d required secret(s) missing${C_OFF} — fix BW (or pre-set env) before deploying\n" "$FAIL" >&2
  exit 1
fi
