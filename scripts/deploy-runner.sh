#!/usr/bin/env bash
# deploy-runner.sh — orchestrate Oracle ARM runner provisioning end-to-end.
#
# Idempotent wrapper around `pulumi up`. Each step is re-runnable: skipping
# what's already set, prompting only for what's missing. Designed so a fresh
# `pulumi up` invocation can recover from any partial state.
#
# Source of truth for the Pulumi configuration shape:
#   infra/index.ts  +  konsensu.config.toml [provision.secrets]
#
# Inputs (env vars; the script reads, never writes):
#   STACK                     — Pulumi stack name (default: prod)
#   OCI_CLI_PROFILE           — OCI session profile (default: jj — see PR #71 handoff)
#   KONSENSU_OCI_COMPARTMENT_ID  — tenancy/compartment OCID (plain pulumi config)
#   KONSENSU_OCI_SUBNET_ID    — optional BYO subnet OCID (plain pulumi config)
#   KONSENSU_SSH_PUB_KEY_FILE — path to ssh pub key (default: ~/.ssh/konsensu-runner.pub)
#   KONSENSU_TAILSCALE_AUTHKEY   — tskey-… (pulumi --secret)
#   KONSENSU_OPENROUTER_API_KEY  — sk-or-… (pulumi --secret)
#   KONSENSU_ANTHROPIC_API_KEY   — optional, sk-ant-… (pulumi --secret)
#   GH_RUNNER_TOKEN           — auto-fetched via `gh api` if not set
#   PULUMI_CONFIG_PASSPHRASE  — required for first --secret set (encrypts state)
#
# Flags:
#   --dry-run                 — print what would happen; touch nothing
#   --skip-preflight          — skip scripts/preflight-oracle.sh (NOT RECOMMENDED)
#   -h, --help                — this message
#
# Exit codes:
#   0 — runner provisioned successfully (or already up-to-date)
#   1 — fatal error; resolve and re-run

set -euo pipefail

# ── colors (TTY only) ───────────────────────────────────────────────────────
if [ -t 1 ]; then
  C_OK="\033[0;32m"; C_WARN="\033[0;33m"; C_ERR="\033[0;31m"; C_DIM="\033[2m"; C_BOLD="\033[1m"; C_OFF="\033[0m"
else
  C_OK=""; C_WARN=""; C_ERR=""; C_DIM=""; C_BOLD=""; C_OFF=""
fi
ok()    { printf "  ${C_OK}✓${C_OFF} %s\n" "$1"; }
warn()  { printf "  ${C_WARN}!${C_OFF} %s\n" "$1"; }
fail()  { printf "  ${C_ERR}✗${C_OFF} %s\n" "$1" >&2; exit 1; }
skip()  { printf "  ${C_DIM}·${C_OFF} ${C_DIM}skip: %s${C_OFF}\n" "$1"; }
# step() prints the header for a new step. If a previous step was active,
# prints its elapsed time first — gives operator visibility into where the
# wallclock is going (cloud-init, pulumi up, BW unlock can all be 10s+).
step() {
  if [ -n "${_STEP_START:-}" ]; then
    printf "  ${C_DIM}└── completed in %ds${C_OFF}\n" "$((SECONDS - _STEP_START))"
  fi
  _STEP_START=$SECONDS
  printf "\n${C_BOLD}[$1]${C_OFF} %s\n" "$2"
}

# ── parse args ──────────────────────────────────────────────────────────────
DRY_RUN=0
SKIP_PREFLIGHT=0
YES=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --skip-preflight) SKIP_PREFLIGHT=1 ;;
    --yes|-y) YES=1 ;;
    -h|--help)
      sed -n '2,/^set -euo/p' "$0" | sed 's/^# \?//' | head -40
      exit 0
      ;;
    *) fail "unknown arg: $arg (try --help)" ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
INFRA="$ROOT/infra"
STACK="${STACK:-prod}"

# Wrapper that honors --dry-run.  Print + skip when dry; execute otherwise.
run() {
  if [ "$DRY_RUN" = "1" ]; then
    printf "  ${C_DIM}dry-run: %s${C_OFF}\n" "$*"
  else
    "$@"
  fi
}

# toml_get_in_section <section> <key> <file>
#
# Returns the value of <key> from the TOML [<section>] block. Strips
# surrounding quotes/whitespace and trailing comments.
#
# WHY this exists: the obvious awk range `/^\[section\]/,/^\[/` collapses
# to a SINGLE line because the section header `[section]` matches both the
# start AND end patterns (any line beginning with `[` ends the range).
# Result: every key inside the section is missed; PROVIDER falls back to
# the default ("oracle"), masking provider="hetzner" config silently.
# State-machine pattern (in_section flag) sidesteps the trap.
toml_get_in_section() {
  local section="$1" key="$2" file="$3"
  awk -v section="[$section]" -v key="$key" '
    $0 == section { in_section = 1; next }
    /^\[/ && in_section { in_section = 0 }
    in_section {
      # Match `<key>[ \t]*=[ \t]*<value>`. Capture index of first `=` so values
      # that contain `=` (base64 OCIDs, URL queries, passphrases) survive intact.
      eq = index($0, "=")
      if (eq == 0) next
      lhs = substr($0, 1, eq - 1)
      rhs = substr($0, eq + 1)
      # Trim whitespace from key portion before comparing.
      sub(/^[ \t]+/, "", lhs); sub(/[ \t]+$/, "", lhs)
      if (lhs != key) next
      # Strip trailing comment first (so a `#` inside a quoted value would survive),
      # then strip surrounding whitespace and matched outer quotes.
      sub(/[ \t]*#.*$/, "", rhs)
      sub(/^[ \t]+/, "", rhs); sub(/[ \t]+$/, "", rhs)
      if (rhs ~ /^".*"$/) rhs = substr(rhs, 2, length(rhs) - 2)
      print rhs
      exit
    }
  ' "$file"
}

# spin_wait MESSAGE TIMEOUT_SEC CHECK_CMD
#
# Polls CHECK_CMD every second; renders an animated spinner + elapsed time
# until success (exit 0) or timeout (returns 1). CHECK_CMD is eval'd so it
# can be a function name or a full command line.
#
# Spinner output for TTY: braille-frame animation overwriting itself on \r.
# Non-TTY: heartbeat line every 10s (cleaner in CI logs, no \r garbage).
#
# Use this for long polling waits where the script would otherwise look stuck
# (cloud-init can take 60-90s; mesh joins 30s; etc.). Operator visibility into
# "script is alive + here's how long it's been waiting" beats a frozen prompt.
spin_wait() {
  local msg="$1" timeout="$2" check="$3"
  local frames=("⠋" "⠙" "⠹" "⠸" "⠼" "⠴" "⠦" "⠧" "⠇" "⠏")
  # i starts at 1 so the non-TTY heartbeat (every 10 ticks) fires at t=10s,
  # not at t=0s (which would read "(0s / 150s)" — odd in CI logs).
  local start=$SECONDS i=1 tty=0
  [ -t 1 ] && tty=1
  while [ $((SECONDS - start)) -lt "$timeout" ]; do
    if eval "$check"; then
      if [ "$tty" = "1" ]; then
        printf "\r\033[K  ${C_OK}✓${C_OFF} %s ${C_DIM}(took %ds)${C_OFF}\n" "$msg" "$((SECONDS - start))"
      else
        printf "  ✓ %s (took %ds)\n" "$msg" "$((SECONDS - start))"
      fi
      return 0
    fi
    if [ "$tty" = "1" ]; then
      printf "\r  ${frames[i % 10]} ${C_DIM}%s... (%ds / %ds)${C_OFF}" "$msg" "$((SECONDS - start))" "$timeout"
    elif [ $((i % 10)) = 0 ]; then
      # Non-TTY (CI logs): heartbeat every 10s to confirm liveness without spam.
      printf "  · %s... (%ds / %ds)\n" "$msg" "$((SECONDS - start))" "$timeout"
    fi
    i=$((i + 1))
    sleep 1
  done
  if [ "$tty" = "1" ]; then
    printf "\r\033[K  ${C_WARN}!${C_OFF} %s ${C_DIM}— timeout after %ds${C_OFF}\n" "$msg" "$timeout"
  else
    printf "  ! %s — timeout after %ds\n" "$msg" "$timeout"
  fi
  return 1
}

# Detect configured provider — drives provider-specific branches below.
PROVIDER="$(toml_get_in_section "provision" "provider" "$ROOT/konsensu.config.toml" 2>/dev/null)"
PROVIDER="${PROVIDER:-oracle}"

echo
printf "${C_BOLD}konsensu deploy-runner — %s runner provisioning${C_OFF}\n" "$PROVIDER"
echo  "  stack:    $STACK"
echo  "  provider: $PROVIDER"
echo  "  infra:    $INFRA"
[ "$DRY_RUN" = "1" ] && printf "  ${C_WARN}mode:     dry-run (no changes)${C_OFF}\n"

# ── [0/7] auto-load secrets from BW if env vars missing ────────────────────
# Pre-set env vars override BW (useful for one-off testing / rotation dry runs).
# If KONSENSU_TAILSCALE_AUTHKEY is absent, assume nothing is set and source the
# loader. The loader fails clean with a helpful message if BW is locked.
if [ -z "${KONSENSU_TAILSCALE_AUTHKEY:-}" ] && [ -f "$ROOT/scripts/secrets-load.sh" ]; then
  step "0/7" "Load secrets from Bitwarden (auto)"
  # shellcheck source=./secrets-load.sh
  source "$ROOT/scripts/secrets-load.sh"
fi

# ── [1/7] preflight gate ────────────────────────────────────────────────────
step "1/7" "Live preflight (auth, region, capacity, billing)"
if [ "$SKIP_PREFLIGHT" = "1" ]; then
  warn "preflight skipped via --skip-preflight (NOT RECOMMENDED for first apply)"
elif [ "$PROVIDER" != "oracle" ]; then
  skip "preflight is OCI-specific; provider='$PROVIDER' skips it"
else
  if [ ! -x "$ROOT/scripts/preflight-oracle.sh" ]; then
    fail "preflight script missing: $ROOT/scripts/preflight-oracle.sh"
  fi
  # Run preflight; on FATAL it exits non-zero and propagates here (set -e).
  if ! "$ROOT/scripts/preflight-oracle.sh" --skip-pulumi; then
    fail "preflight failed — resolve issues above before continuing"
  fi
fi

# ── [2/7] pulumi CLI presence ──────────────────────────────────────────────
step "2/7" "Pulumi CLI presence"
if ! command -v pulumi >/dev/null 2>&1; then
  fail "pulumi not in PATH — install: https://www.pulumi.com/docs/iac/download-install/  (or run dotfiles bootstrap)"
fi
ok "pulumi $(pulumi version) installed"

# ── [3/7] OCI session validity (oracle only) ───────────────────────────────
# Preflight already verified [2/9] auth, but sessions expire fast (sa-saopaulo-1
# session lifetime ~1h). If preflight ran long ago, this catches it before
# pulumi up reaches mid-apply. Hetzner uses a long-lived API token, no
# session-expiry concern.
step "3/7" "Provider auth re-validation"
if [ "$PROVIDER" = "oracle" ]; then
  if oci session validate --local >/dev/null 2>&1; then
    ok "OCI session still valid"
  else
    fail "OCI session expired — run: oci session authenticate --region <home-region>"
  fi
else
  if [ -z "${KONSENSU_HETZNER_TOKEN:-}" ]; then
    fail "KONSENSU_HETZNER_TOKEN empty — add field 'key' to BW item 'konsensu/hetzner' (Hetzner Cloud API token, read+write)"
  fi
  ok "Hetzner API token present (length=${#KONSENSU_HETZNER_TOKEN})"
fi

# ── [4/7] pulumi stack init/select ─────────────────────────────────────────
step "4/7" "Pulumi stack: $STACK"
cd "$INFRA"
if pulumi stack ls --json 2>/dev/null | grep -q "\"name\":[[:space:]]*\"$STACK\""; then
  run pulumi stack select "$STACK"
  ok "stack '$STACK' exists, selected"
else
  if [ "$DRY_RUN" = "0" ]; then
    if [ -z "${PULUMI_CONFIG_PASSPHRASE:-}" ]; then
      warn "PULUMI_CONFIG_PASSPHRASE not set — pulumi stack init will prompt interactively (TTY required)"
    fi
    pulumi stack init "$STACK"
    ok "stack '$STACK' initialized"
  else
    skip "would create stack '$STACK'"
  fi
fi

# ── [5/7] plain config (non-sensitive) ─────────────────────────────────────
step "5/7" "Plain config (non-sensitive)"

# Helper: set a plain config key if not already set. Idempotent.
set_plain_if_missing() {
  local key="$1" value="$2" label="$3"
  if pulumi config get "$key" >/dev/null 2>&1; then
    skip "$label already set"
  else
    if [ -z "$value" ]; then
      warn "$label not provided (env empty); pulumi config will not be set — will fail at apply"
      return
    fi
    run pulumi config set "$key" "$value"
    ok "$label set"
  fi
}

# ociCompartmentId: required; from env (preferred) or konsensu.config.toml
COMP_ID="${KONSENSU_OCI_COMPARTMENT_ID:-}"
if [ -z "$COMP_ID" ]; then
  # Fallback: read from ~/.oci/config tenancy= (root compartment = tenancy OCID)
  COMP_ID="$(grep -E '^tenancy=' "$HOME/.oci/config" 2>/dev/null | head -1 | cut -d= -f2 || true)"
  [ -n "$COMP_ID" ] && warn "KONSENSU_OCI_COMPARTMENT_ID empty; using tenancy root from ~/.oci/config"
fi
set_plain_if_missing "ociCompartmentId" "$COMP_ID" "ociCompartmentId"

# ociSubnetId: optional (BYO; otherwise Pulumi auto-creates per PR #75)
SUBNET_ID="${KONSENSU_OCI_SUBNET_ID:-}"
if [ -n "$SUBNET_ID" ]; then
  set_plain_if_missing "ociSubnetId" "$SUBNET_ID" "ociSubnetId (BYO)"
else
  skip "ociSubnetId not set — Pulumi auto-creates VCN+Subnet"
fi

# sshPublicKey: required; from env (file path) or default ~/.ssh/konsensu-runner.pub
SSH_PUB_FILE="${KONSENSU_SSH_PUB_KEY_FILE:-$HOME/.ssh/konsensu-runner.pub}"
if [ -r "$SSH_PUB_FILE" ]; then
  SSH_PUB="$(cat "$SSH_PUB_FILE")"
  set_plain_if_missing "sshPublicKey" "$SSH_PUB" "sshPublicKey ($SSH_PUB_FILE)"
else
  warn "$SSH_PUB_FILE not readable — sshPublicKey will not be set; pulumi up will fail"
fi

# ── Provider configuration (dispatch on $PROVIDER) ─────────────────────────
if [ "$PROVIDER" = "oracle" ]; then
  # Pulumi @pulumi/oci has its own auth (does NOT read OCI_CLI_* env). Default
  # is ApiKey (needs private-key file + fingerprint). We use SecurityToken auth
  # + configFileProfile so Pulumi reuses ~/.oci/sessions/<profile>/token.
  OCI_PROFILE_NAME="${OCI_CLI_PROFILE:-DEFAULT}"
  OCI_REGION="$(toml_get_in_section "provision" "region" "$ROOT/konsensu.config.toml" 2>/dev/null)"
  # Fallback: read region from the relevant ~/.oci/config profile section.
  # ~/.oci/config sections use `[<profile>]` not `[<section.subsection>]`, but
  # the same range-collapse bug would apply if we used a naive awk range.
  [ -z "$OCI_REGION" ] && OCI_REGION="$(awk -F'=' -v profile="[$OCI_PROFILE_NAME]" '$0 == profile { in_p=1; next } /^\[/ { in_p=0 } in_p && $1 ~ /^region/ { gsub(/[ "]/,"",$2); print $2; exit }' "$HOME/.oci/config" 2>/dev/null)"
  set_plain_if_missing "oci:auth" "SecurityToken" "oci:auth (SecurityToken — uses ~/.oci/sessions/$OCI_PROFILE_NAME/token)"
  set_plain_if_missing "oci:configFileProfile" "$OCI_PROFILE_NAME" "oci:configFileProfile ($OCI_PROFILE_NAME)"
  set_plain_if_missing "oci:tenancyOcid" "$COMP_ID" "oci:tenancyOcid (same value as ociCompartmentId for root compartment use)"
  [ -n "$OCI_REGION" ] && set_plain_if_missing "oci:region" "$OCI_REGION" "oci:region ($OCI_REGION)"
elif [ "$PROVIDER" = "hetzner" ]; then
  # Pulumi @pulumi/hcloud reads the API token from `hcloud:token` config.
  # The config is SET in step [6/7] as --secret (encrypted with
  # PULUMI_CONFIG_PASSPHRASE) — unlike oci:auth which is just an auth-mode
  # string ("SecurityToken"), hcloud:token is the actual API credential and
  # MUST NOT land in Pulumi.prod.yaml plaintext.
  #
  # Here we only validate the token is present + well-formed BEFORE the
  # wallclock cost of pulumi up + Hetzner API call. Permits underscore/dash
  # defensively in case Hetzner expands the alphabet (currently 64-char
  # mixed-case alphanumeric).
  if [ -z "${KONSENSU_HETZNER_TOKEN:-}" ]; then
    fail "KONSENSU_HETZNER_TOKEN empty — add 'key' field to BW item 'konsensu/hetzner'"
  fi
  if ! [[ "$KONSENSU_HETZNER_TOKEN" =~ ^[A-Za-z0-9_-]{32,128}$ ]]; then
    fail "KONSENSU_HETZNER_TOKEN malformed (len=${#KONSENSU_HETZNER_TOKEN}, expected 64 alphanumeric) — re-copy token from console.hetzner.cloud → Security → API Tokens"
  fi
  ok "Hetzner token validated (will be set as encrypted secret in step [6/7])"
else
  fail "unknown provider '$PROVIDER' — supported: oracle, hetzner"
fi

# ── [6/7] secret config (encrypted) ─────────────────────────────────────────
step "6/7" "Secret config (encrypted in stack state)"

# Helper: set a --secret config key if not already set. Skip-if-present (idempotent).
# Rotation: user runs `pulumi config set --secret <key> <newvalue>` manually.
set_secret_if_missing() {
  local key="$1" value="$2" label="$3" required="$4"
  if pulumi config get --secret "$key" >/dev/null 2>&1; then
    skip "$label already set (use 'pulumi config set --secret $key …' to rotate)"
  elif [ -z "$value" ]; then
    if [ "$required" = "1" ]; then
      fail "$label required but env empty (export KONSENSU_$(echo "$key" | tr 'a-z' 'A-Z')=…)"
    else
      skip "$label optional + env empty"
    fi
  else
    run pulumi config set --secret "$key" "$value"
    ok "$label set (encrypted)"
  fi
}

set_secret_if_missing "tailscaleAuthkey"    "${KONSENSU_TAILSCALE_AUTHKEY:-}"     "tailscaleAuthkey"    1
set_secret_if_missing "openrouterApiKey"    "${KONSENSU_OPENROUTER_API_KEY:-}"    "openrouterApiKey"    1
set_secret_if_missing "anthropicApiKey"     "${KONSENSU_ANTHROPIC_API_KEY:-}"     "anthropicApiKey"     0

# Provider-specific secrets (only set when applicable)
if [ "$PROVIDER" = "hetzner" ]; then
  set_secret_if_missing "hcloud:token"      "${KONSENSU_HETZNER_TOKEN:-}"         "hcloud:token (Hetzner Cloud API)" 1
fi

# ── [7/7] pulumi up ─────────────────────────────────────────────────────────
step "7/7" "Pulumi up — provision the runner"

# GH_RUNNER_TOKEN is env-only per ENV_ONLY_SECRETS in index.ts (1h TTL).
# Auto-fetch via gh api if not already set; user can override by exporting.
if [ -z "${GH_RUNNER_TOKEN:-}" ]; then
  if command -v gh >/dev/null 2>&1; then
    # Hardcoded for konsensu v1. Earlier version tried to grep github.com URL
    # from infra/index.ts but the regex (`[^/]+`) included quotes/semicolons
    # from the source string literal, yielding `jjg-projects";` as the owner.
    #
    # CRITICAL: GH runner URL + token must match level (org vs repo). The
    # cloud-init template uses ORG URL `https://github.com/jjg-projects` via
    # `DEFAULT_GH_RUNNER_URL` in infra/index.ts, so the token MUST come from
    # `orgs/<org>/actions/runners/registration-token`, NOT `repos/<org>/<repo>/...`.
    # Repo-token + org-URL → config.sh fails with "Invalid registration token",
    # cloud-init dies at the runner-register step, runner never appears in
    # `gh api .../actions/runners`. Requires `admin:org` scope on the gh token
    # (`gh auth status` should show it). PRE-#94 used repo-token which silently
    # mis-registered every Hetzner deploy.
    GH_OWNER="jjg-projects"
    echo "  fetching GH_RUNNER_TOKEN via gh api (org: $GH_OWNER)…"
    if [ "$DRY_RUN" = "0" ]; then
      GH_RUNNER_TOKEN="$(gh api -X POST "orgs/$GH_OWNER/actions/runners/registration-token" --jq .token 2>/dev/null || true)"
      if [ -z "$GH_RUNNER_TOKEN" ]; then
        fail "could not fetch GH_RUNNER_TOKEN — gh auth login + 'admin:org' scope required (check 'gh auth status'), or export GH_RUNNER_TOKEN manually"
      fi
      export GH_RUNNER_TOKEN
      ok "GH_RUNNER_TOKEN fetched (org-level, expires in ~1h)"
    else
      skip "would fetch GH_RUNNER_TOKEN"
    fi
  else
    fail "GH_RUNNER_TOKEN not set + gh CLI not installed — export it manually before running this script"
  fi
fi

# ── Pre-pulumi-up preview (spec §4.3 step 7) ────────────────────────────────
# Surfaces the about-to-create resources + secret manifest + GH runner state
# BEFORE we invoke pulumi. The pulumi diff that follows is per-resource and
# operator-focused; this block is the higher-level operator summary so they
# know "what's about to change" without parsing Pulumi's verbose output.
echo
printf "${C_BOLD}╭─ About to provision ─────────────────────────────────────────╮${C_OFF}\n"
if [ "$PROVIDER" = "hetzner" ]; then
  HETZNER_SHAPE_PREVIEW="$(toml_get_in_section "provision.hetzner" "server_type" "$ROOT/konsensu.config.toml" 2>/dev/null)"
  HETZNER_LOC_PREVIEW="$(toml_get_in_section "provision.hetzner" "location" "$ROOT/konsensu.config.toml" 2>/dev/null)"
  HETZNER_IMG_PREVIEW="$(toml_get_in_section "provision.hetzner" "image" "$ROOT/konsensu.config.toml" 2>/dev/null)"
  printf "  ${C_BOLD}Provider:${C_OFF}    hetzner Cloud\n"
  printf "  ${C_BOLD}Shape:${C_OFF}       %s in %s\n" "${HETZNER_SHAPE_PREVIEW:-?}" "${HETZNER_LOC_PREVIEW:-?}"
  printf "  ${C_BOLD}Image:${C_OFF}       %s\n" "${HETZNER_IMG_PREVIEW:-?}"
  printf "  ${C_BOLD}Resources:${C_OFF}   1× Server + 1× Firewall (ingress-deny + egress-all)\n"
elif [ "$PROVIDER" = "oracle" ]; then
  printf "  ${C_BOLD}Provider:${C_OFF}    Oracle Cloud Infrastructure\n"
  printf "  ${C_BOLD}Shape:${C_OFF}       VM.Standard.A1.Flex (2 OCPU / 12 GB)\n"
  printf "  ${C_BOLD}Resources:${C_OFF}   1× Instance + VCN + Subnet + Security List\n"
fi
printf "  ${C_BOLD}Stack:${C_OFF}       %s\n" "$STACK"
# Secret manifest preview — what's about to be encrypted into stack state.
SECRETS_PREVIEW="tailscaleAuthkey, openrouterApiKey"
[ -n "${KONSENSU_ANTHROPIC_API_KEY:-}" ] && SECRETS_PREVIEW+=", anthropicApiKey"
[ "$PROVIDER" = "hetzner" ] && SECRETS_PREVIEW+=", hcloud:token"
printf "  ${C_BOLD}Secrets:${C_OFF}     %s\n" "$SECRETS_PREVIEW"
printf "  ${C_BOLD}GH runner:${C_OFF}   token fetched ${C_DIM}(registers post-boot via cloud-init)${C_OFF}\n"
printf "${C_BOLD}╰──────────────────────────────────────────────────────────────╯${C_OFF}\n"

if [ "$DRY_RUN" = "1" ]; then
  skip "would run: pulumi up (yes-prompt interactive)"
  echo
  ok "DRY RUN COMPLETE — re-run without --dry-run to apply"
  exit 0
fi

# pulumi up — interactive by default; --yes/-y for non-interactive (retry loops, CI).
# Pulumi shows its own per-resource diff and prompts for confirmation; our
# higher-level preview block above frames it. --yes skips pulumi's prompt.
echo
printf "${C_DIM}Pulumi will display a per-resource diff next and request confirmation.${C_OFF}\n"
if [ "$YES" = "1" ]; then
  printf "${C_BOLD}Pulumi up (non-interactive, --yes).${C_OFF}\n"
  echo
  pulumi up --yes
else
  printf "${C_BOLD}Pulumi will now show the resource diff and prompt for confirmation.${C_OFF}\n"
  echo
  pulumi up
fi

# Flush [7/7] step elapsed time. step() prints it lazily on the NEXT step
# header, but [7/7] is the last step — pulumi up is also the longest single
# operation (~2-5min) so this is the bit operators most want to see.
if [ -n "${_STEP_START:-}" ]; then
  printf "  ${C_DIM}└── pulumi up completed in %ds${C_OFF}\n" "$((SECONDS - _STEP_START))"
  _STEP_START=""
fi

# ── Post-deploy verification (spec §6.1 step 5) ────────────────────────────
# `pulumi up` returning success means resources are CREATED, but cloud-init
# on the VM hasn't necessarily finished registering the GH runner or joining
# Tailscale yet (~60-90s typical). Poll until those complete, with animated
# elapsed-time feedback so the operator knows the script is alive.
#
# Failures here are NON-FATAL — resources are provisioned; operator can
# diagnose cloud-init separately (e.g. SSH in and check /var/log/cloud-init-output.log).

# Read hostname for verification; extracted from stack outputs (unsecret-marked
# in infra/index.ts as of 2026-05-15 so we get the literal value, not [secret]).
_VERIFY_OUTPUTS="$(pulumi stack output --json 2>/dev/null || echo '{}')"
_VERIFY_HOST="$(echo "$_VERIFY_OUTPUTS" | jq -r '.runnerHostname // empty' 2>/dev/null)"

if [ -n "$_VERIFY_HOST" ]; then
  echo

  # GH runner registration: cloud-init's actions-runner setup curls the
  # registration token, runs ./config.sh, then ./run.sh. The runner shows
  # up in `gh api .../actions/runners` once `./config.sh` completes.
  #
  # ORG endpoint (not repo) — registration is ORG-level per DEFAULT_GH_RUNNER_URL
  # in infra/index.ts. Org-registered runners appear at orgs/<org>/actions/runners,
  # NOT at repos/<org>/<repo>/actions/runners. Token endpoint already fetched
  # from orgs/... per the fix above.
  #
  # Hostname passed via `--arg` so values containing `"`, `\`, or `$` can't
  # break the jq filter (defensive — current hostname is hardcoded safe but
  # the source is the stack output, which COULD change in the future).
  check_gh_runner_online() {
    [ "$(gh api "orgs/jjg-projects/actions/runners" \
         --jq --arg h "$_VERIFY_HOST" '.runners[]? | select(.name == $h) | .status' \
         2>/dev/null || true)" = "online" ]
  }
  if command -v gh >/dev/null 2>&1; then
    spin_wait "GitHub Actions runner registration" 150 check_gh_runner_online || \
      warn "If still offline after several minutes, SSH in (via Hetzner Console) and check /var/log/cloud-init-output.log"
  else
    skip "gh CLI not available — manual: gh api orgs/jjg-projects/actions/runners"
  fi

  # Tailscale mesh join: cloud-init runs `tailscale up --authkey=...`. The
  # node shows up as a peer in `tailscale status --json` once it's connected.
  # Same `--arg` pattern for hostname safety.
  check_tailscale_node_joined() {
    tailscale status --json 2>/dev/null \
      | jq -e --arg h "$_VERIFY_HOST" '.Peer? // {} | to_entries[] | select(.value.HostName == $h)' \
      >/dev/null 2>&1
  }
  if command -v tailscale >/dev/null 2>&1; then
    spin_wait "Tailscale mesh join" 90 check_tailscale_node_joined || \
      warn "Verify with 'tailscale status' or check Tailscale admin console (login.tailscale.com)"
  else
    skip "tailscale CLI not installed locally — manual verification via admin console"
  fi
fi

# ── final: print summary block (spec §6.1 step 5 / §4.3 step 10) ──────────
# Reads `pulumi stack output --json` (populated from index.ts module-level
# exports `runnerPublicIp` / `runnerHostname`) and renders human-readable.
# Falls back to the raw JSON dump if stack-output parsing fails (defensive —
# stack output requires the exports to be reachable, which depends on infra/
# code being aligned with this script's expectations).
echo
printf "${C_BOLD}${C_OK}╔════════════════════════════════════════════════════════════════╗${C_OFF}\n"
printf "${C_BOLD}${C_OK}║  konsensu runner provisioned                                   ║${C_OFF}\n"
printf "${C_BOLD}${C_OK}╚════════════════════════════════════════════════════════════════╝${C_OFF}\n"
echo

OUTPUTS_JSON="$(pulumi stack output --json 2>/dev/null || echo '{}')"
RUNNER_IP="$(echo "$OUTPUTS_JSON" | jq -r '.runnerPublicIp // empty' 2>/dev/null)"
RUNNER_HOST="$(echo "$OUTPUTS_JSON" | jq -r '.runnerHostname // empty' 2>/dev/null)"

# Provider + shape banner — read from konsensu.config.toml (already parsed
# upstream into $PROVIDER; shape/location read inline here since they're only
# used for this summary block).
if [ "$PROVIDER" = "hetzner" ]; then
  HETZNER_SHAPE="$(toml_get_in_section "provision.hetzner" "server_type" "$ROOT/konsensu.config.toml" 2>/dev/null)"
  HETZNER_LOC="$(toml_get_in_section "provision.hetzner" "location" "$ROOT/konsensu.config.toml" 2>/dev/null)"
  # Shape uppercased for display ("cax21" → "CAX21"). Spec details (vCPU/RAM)
  # vary by shape — keep them in konsensu.config.example.toml's shape table
  # rather than hardcoding here, which would drift if the user picks a
  # different shape (cax11 fallback for light load, cax31 for more RAM).
  printf "  ${C_BOLD}Provider:${C_OFF}     hetzner (%s)\n" "$(echo "${HETZNER_SHAPE:-?}" | tr 'a-z' 'A-Z')"
  printf "  ${C_BOLD}Region:${C_OFF}       %s\n" "${HETZNER_LOC:-?}"
  printf "  ${C_BOLD}Shape:${C_OFF}        %s ${C_DIM}(see konsensu.config.example.toml for spec/price table)${C_OFF}\n" "${HETZNER_SHAPE:-?}"
  printf "  ${C_BOLD}Cost:${C_OFF}         billing starts now, prorated ${C_DIM}(per-shape price in shape table)${C_OFF}\n"
elif [ "$PROVIDER" = "oracle" ]; then
  printf "  ${C_BOLD}Provider:${C_OFF}     oracle (A1 ARM Always Free)\n"
  printf "  ${C_BOLD}Cost:${C_OFF}         \$0/mo (Always Free tier)\n"
fi
printf "  ${C_BOLD}Stack:${C_OFF}        %s\n" "$STACK"
echo

# Resource block
printf "${C_BOLD}Resources:${C_OFF}\n"
if [ -n "$RUNNER_IP" ]; then
  printf "  ${C_OK}✓${C_OFF} Public IP:   ${C_BOLD}%s${C_OFF}\n" "$RUNNER_IP"
else
  printf "  ${C_WARN}!${C_OFF} Public IP:   (stack output empty — check Hetzner console)\n"
fi
if [ -n "$RUNNER_HOST" ]; then
  printf "  ${C_OK}✓${C_OFF} Hostname:    %s\n" "$RUNNER_HOST"
fi
echo

# Secret manifest summary (which secrets landed in Pulumi config).
#
# `pulumi config get --secret <key>` requires PULUMI_CONFIG_PASSPHRASE to
# DECRYPT and exits non-zero without it. Operator running the summary
# doesn't need the values — only existence. `pulumi config --json` lists all
# keys without decrypting; key presence in the JSON is the existence check.
#
# Pulumi qualifies project-scoped keys with the PROJECT name (e.g. stored as
# `konsensu-cloud-runner:tailscaleAuthkey`, not bare `tailscaleAuthkey`).
# We read the project name from `Pulumi.yaml` and use it to build qualified
# keys for the `has` lookup, while displaying the un-qualified form for
# readability. Provider-namespaced keys (e.g. `hcloud:token`) are stored
# as-is — no prefix.
#
# WHY Pulumi.yaml not `pulumi stack --show-name`: `--show-name` returns the
# STACK name (e.g. `prod`), NOT the PROJECT name. Reading Pulumi.yaml's
# top-level `name:` field is the authoritative source for the project name
# Pulumi uses to qualify config keys. Verified live: PR #94 used the wrong
# source so PULUMI_PROJECT resolved to "prod" instead of "konsensu-cloud-runner",
# making every project-scoped key fail the `has` check.
PULUMI_CFG_JSON="$(pulumi config --json 2>/dev/null || echo '{}')"
PULUMI_PROJECT="$(awk '/^name:/ { print $2; exit }' "$INFRA/Pulumi.yaml" 2>/dev/null | tr -d '"' || true)"
PULUMI_PROJECT="${PULUMI_PROJECT:-konsensu-cloud-runner}"
printf "${C_BOLD}Secret manifest applied:${C_OFF}\n"
for k in tailscaleAuthkey openrouterApiKey anthropicApiKey hcloud:token; do
  # Provider-namespaced keys (contain `:`) are stored as-is; project-scoped
  # keys get the `<project>:` prefix before the JSON lookup.
  if [[ "$k" == *:* ]]; then
    qkey="$k"
  else
    qkey="${PULUMI_PROJECT}:${k}"
  fi
  if echo "$PULUMI_CFG_JSON" | jq -e --arg k "$qkey" 'has($k)' >/dev/null 2>&1; then
    printf "  ${C_OK}✓${C_OFF} %s (encrypted in stack state)\n" "$k"
  else
    printf "  ${C_DIM}·${C_OFF} ${C_DIM}%s — not set${C_OFF}\n" "$k"
  fi
done
echo

# Preset paths from konsensu.config.toml [provision.presets]
PRESET_DEFAULT="$(toml_get_in_section "provision.presets" "default" "$ROOT/konsensu.config.toml" 2>/dev/null)"
PRESET_PAID="$(toml_get_in_section "provision.presets" "paid_template" "$ROOT/konsensu.config.toml" 2>/dev/null)"
printf "${C_BOLD}Presets installed on VM:${C_OFF}\n"
printf "  ${C_OK}✓${C_OFF} default:      %s (free-only, every workflow run)\n" "${PRESET_DEFAULT:-?}"
printf "  ${C_OK}✓${C_OFF} paid_template: %s (opt-in via --preset / workflow_dispatch)\n" "${PRESET_PAID:-?}"
echo

# Next steps (operator hints)
printf "${C_BOLD}Next steps:${C_OFF}\n"
if [ -n "$RUNNER_IP" ]; then
  printf "  • ${C_DIM}SSH:${C_OFF}                 ssh -i ~/.ssh/konsensu-runner root@%s\n" "$RUNNER_IP"
fi
printf "  • ${C_DIM}Via Tailscale:${C_OFF}       ssh root@%s   ${C_DIM}(after tailscale up on your dev box)${C_OFF}\n" "${RUNNER_HOST:-jjg-runner-arm-1}"
printf "  • ${C_DIM}Runner registered?${C_OFF}    gh api /orgs/jjg-projects/actions/runners --jq '.runners[] | .name + \" \" + .status'\n"
if [ "$PROVIDER" = "hetzner" ]; then
  printf "  • ${C_DIM}Console:${C_OFF}             https://console.hetzner.cloud/projects (verify Server + Firewall)\n"
  printf "  • ${C_DIM}Destroy:${C_OFF}             cd infra && pulumi destroy --yes   ${C_DIM}(stops billing within ~1h)${C_OFF}\n"
fi
echo
printf "${C_OK}deploy-runner: success${C_OFF}\n"
