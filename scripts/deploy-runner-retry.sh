#!/usr/bin/env bash
# deploy-runner-retry.sh — exponential-backoff wrapper for Oracle A1 capacity.
#
# Oracle Always Free A1 instances are high-demand; `LaunchInstance` often
# returns `500-InternalError, Out of host capacity.` Capacity opens
# intermittently. This loop re-runs deploy-runner.sh until success OR a
# non-capacity error OR max attempts.
#
# Usage:
#   bw unlock --raw | { read -r tok; export BW_SESSION="$tok"; }
#   ./scripts/deploy-runner-retry.sh
#
#   # or in background via nohup:
#   nohup ./scripts/deploy-runner-retry.sh > deploy.log 2>&1 &
#
# Env vars (all optional, sensible defaults):
#   MAX_ATTEMPTS         max retries before giving up (default: 24)
#   BACKOFF_INITIAL      seconds before first retry (default: 900 = 15min)
#   BACKOFF_MULTIPLIER   multiplier per attempt (default: 1.5; e.g. 15→22→33min)
#   BACKOFF_MAX          cap seconds (default: 3600 = 1h)
#
# Exit codes:
#   0 — deploy succeeded
#   1 — max attempts reached without success
#   2 — non-capacity error encountered (loop aborted to avoid wasting attempts)

set -uo pipefail   # NOT -e: we handle non-zero exits explicitly via loop logic

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEPLOY="$ROOT/scripts/deploy-runner.sh"

if [ ! -x "$DEPLOY" ]; then
  echo "fatal: $DEPLOY not found or not executable" >&2
  exit 2
fi

# colors (TTY only)
if [ -t 1 ]; then
  C_OK="\033[0;32m"; C_WARN="\033[0;33m"; C_ERR="\033[0;31m"; C_DIM="\033[2m"; C_BOLD="\033[1m"; C_OFF="\033[0m"
else
  C_OK=""; C_WARN=""; C_ERR=""; C_DIM=""; C_BOLD=""; C_OFF=""
fi

MAX_ATTEMPTS="${MAX_ATTEMPTS:-24}"
BACKOFF_INITIAL="${BACKOFF_INITIAL:-900}"      # 15 min
BACKOFF_MULTIPLIER="${BACKOFF_MULTIPLIER:-1.5}"
BACKOFF_MAX="${BACKOFF_MAX:-3600}"             # 1 h cap

LOG_DIR="${LOG_DIR:-$ROOT/runs}"
mkdir -p "$LOG_DIR" 2>/dev/null || LOG_DIR="/tmp"
LOG="$LOG_DIR/deploy-retry-$(date +%Y%m%d-%H%M%S).log"

# Pretty timestamp for log entries.
ts() { date '+%Y-%m-%d %H:%M:%S %Z'; }

# Compute next delay using awk (bash floats are messy).
next_delay() {
  local current="$1"
  local mult="$BACKOFF_MULTIPLIER"
  local cap="$BACKOFF_MAX"
  awk -v c="$current" -v m="$mult" -v cap="$cap" \
      'BEGIN { n = c * m; if (n > cap) n = cap; printf "%d", n }'
}

# Pretty-print a duration in human form ("12s", "5m23s", "1h7m").
human_duration() {
  local sec="$1"
  if [ "$sec" -lt 60 ]; then
    echo "${sec}s"
  elif [ "$sec" -lt 3600 ]; then
    printf "%dm%02ds" $((sec/60)) $((sec%60))
  else
    printf "%dh%02dm" $((sec/3600)) $(((sec%3600)/60))
  fi
}

printf "${C_BOLD}konsensu deploy-runner-retry${C_OFF}\n"
echo "  log:                 $LOG"
echo "  max attempts:        $MAX_ATTEMPTS"
echo "  initial backoff:     $(human_duration "$BACKOFF_INITIAL")"
echo "  backoff multiplier:  ${BACKOFF_MULTIPLIER}x (cap $(human_duration "$BACKOFF_MAX"))"
echo

INFRA="$ROOT/infra"
attempt=1
delay="$BACKOFF_INITIAL"
# When true, next attempt skips the prep steps (preflight, BW load, config
# set) and goes straight to `pulumi up`. Set after a capacity failure: if
# Pulumi got far enough to call LaunchInstance, everything before it
# (auth, config, network state) is healthy and re-running it costs ~30s
# of redundant work per attempt.
fast_retry=0

run_attempt() {
  if [ "$fast_retry" = "1" ]; then
    printf "${C_DIM}fast retry: skipping prep steps, calling pulumi up --yes directly${C_OFF}\n" | tee -a "$LOG"
    (cd "$INFRA" && pulumi up --yes) 2>&1 | tee -a "$LOG"
    return "${PIPESTATUS[0]}"
  else
    "$DEPLOY" --yes 2>&1 | tee -a "$LOG"
    return "${PIPESTATUS[0]}"
  fi
}

while [ "$attempt" -le "$MAX_ATTEMPTS" ]; do
  printf "\n${C_BOLD}=== Attempt $attempt/$MAX_ATTEMPTS at $(ts) ===${C_OFF}\n" | tee -a "$LOG"

  if run_attempt; then
    printf "\n${C_OK}✓ deploy succeeded on attempt $attempt${C_OFF}\n" | tee -a "$LOG"
    exit 0
  fi

  # Classify the failure (look at recent log tail).
  if tail -200 "$LOG" | grep -q "Out of host capacity"; then
    if [ "$attempt" -lt "$MAX_ATTEMPTS" ]; then
      printf "${C_WARN}✗ attempt $attempt failed: Out of host capacity${C_OFF}\n" | tee -a "$LOG"
      printf "  ${C_DIM}sleeping $(human_duration "$delay") before attempt $((attempt+1))${C_OFF}\n" | tee -a "$LOG"
      # Capacity failure happens AT `pulumi up`, which means all prep passed.
      # Next attempt can go straight to pulumi up.
      fast_retry=1
      sleep "$delay"
      delay="$(next_delay "$delay")"
      attempt=$((attempt + 1))
    else
      printf "\n${C_ERR}✗ max attempts ($MAX_ATTEMPTS) reached without capacity${C_OFF}\n" | tee -a "$LOG"
      exit 1
    fi
  elif tail -200 "$LOG" | grep -q -E "Session has expired|NotAuthenticated|auth failed|session token|session.*expired|401-Not"; then
    # ↑ Match every OCI/Pulumi auth-error wording we've observed:
    #   - "Session has expired"          (oci session validate)
    #   - "NotAuthenticated"             (Pulumi-OCI provider)
    #   - "auth failed"                  (scripts/preflight-oracle.sh [2/9])
    #   - "session token"                (preflight hint mentions reauth path)
    #   - "session ... expired"          (catch-all variation)
    #   - "401-NotAuthenticated"         (live Pulumi error)
    if [ "$attempt" -lt "$MAX_ATTEMPTS" ]; then
      printf "${C_WARN}✗ attempt $attempt failed: auth (session expired or 401)${C_OFF}\n" | tee -a "$LOG"
      printf "  ${C_DIM}HINT: in another terminal, run: oci session authenticate --region <home-region>${C_OFF}\n" | tee -a "$LOG"
      printf "  ${C_DIM}sleeping $(human_duration "$delay") before attempt $((attempt+1))${C_OFF}\n" | tee -a "$LOG"
      # Auth failure may surface in preflight [3/7] or pulumi up itself.
      # Either way, next attempt should re-validate everything, not skip prep.
      fast_retry=0
      sleep "$delay"
      delay="$(next_delay "$delay")"
      attempt=$((attempt + 1))
    else
      printf "\n${C_ERR}✗ max attempts ($MAX_ATTEMPTS) reached; auth never recovered${C_OFF}\n" | tee -a "$LOG"
      exit 1
    fi
  else
    printf "\n${C_ERR}✗ deploy failed with non-capacity, non-auth error — not retrying${C_OFF}\n" | tee -a "$LOG"
    printf "  ${C_DIM}see $LOG for details${C_OFF}\n" | tee -a "$LOG"
    exit 2
  fi
done
