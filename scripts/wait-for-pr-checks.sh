#!/usr/bin/env bash
# wait-for-pr-checks.sh — wait until all GitHub PR checks complete, then exit.
# ZERO Claude/Anthropic API calls. Pure bash + gh CLI polling.
#
# Why this script exists:
#   Pollers should be infrastructure, not LLM invocations. The /loop or
#   /schedule Claude slash commands re-invoke the model per fire and pay
#   per-fire token cost on the entire conversation history. With cache TTL
#   ~5min, intervals longer than 5min pay expensive cache writes every fire.
#   One reported incident: /loop 30m on Opus over 26h = ~$6000.
#
#   Bash background polling avoids that entirely — zero model calls during
#   the wait; one notification turn at exit when invoked via Claude Code's
#   Bash tool with run_in_background=true.
#
# Hard iteration cap:
#   MAX_ITERS × SLEEP_SEC = 15 min max wall time by default. Caller decides
#   whether to re-invoke if checks take longer. Defense in depth against any
#   unexpected hang condition (e.g. gh CLI hanging, network glitch).
#
# Usage:
#   bash scripts/wait-for-pr-checks.sh <PR_NUMBER>
#   bash scripts/wait-for-pr-checks.sh 29

set -euo pipefail

PR="${1:?usage: $0 <PR_NUMBER>}"
MAX_ITERS="${MAX_ITERS:-30}"
SLEEP_SEC="${SLEEP_SEC:-30}"

for i in $(seq 1 "$MAX_ITERS"); do
  PENDING=$(gh pr view "$PR" --json statusCheckRollup -q \
    '[.statusCheckRollup[] | select(.status != "COMPLETED")] | length' \
    2>/dev/null || echo "?")
  if [ "$PENDING" = "0" ]; then
    echo "=== ALL CHECKS COMPLETE (after $i iter) ==="
    gh pr view "$PR" --json mergeable,reviewDecision,statusCheckRollup
    exit 0
  fi
  echo "[iter $i/$MAX_ITERS @ $(date +%H:%M:%S)] $PENDING check(s) pending — sleep ${SLEEP_SEC}s"
  sleep "$SLEEP_SEC"
done

echo "TIMEOUT after $MAX_ITERS iter (~$((MAX_ITERS * SLEEP_SEC / 60))min wall). Check PR #$PR manually."
exit 1
