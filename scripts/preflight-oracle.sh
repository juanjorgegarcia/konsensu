#!/usr/bin/env bash
# preflight-oracle.sh — verify Oracle provisioning will succeed BEFORE
# `pulumi up`. Catches cred / region / quota / capacity / image issues
# while they are cheap to fix.
#
# Why this script exists:
#   Task 12 (cloud-runner provisioning) creates real OCI resources. A
#   failed `pulumi up` mid-apply can leave orphaned resources that the
#   user has to clean up by hand, or worse — silently provision a paid
#   VM if the Always Free quota check is wrong. This script runs LIVE
#   OCI CLI probes against the user's tenancy to validate everything
#   the Pulumi plan will touch, then optionally invokes `pulumi preview`
#   for the end-to-end dry-run.
#
# Usage (graceful degradation — each step is independent):
#   bash scripts/preflight-oracle.sh                    # all checks
#   bash scripts/preflight-oracle.sh --skip-pulumi      # skip pulumi preview
#
# Required env vars (steps gated on their presence; absent → skipped + warn):
#   OCI_COMPARTMENT_ID  — compartment OCID where VM lives
#   OCI_SUBNET_ID       — subnet OCID for the VNIC
#   SSH_PUBLIC_KEY      — pub key content (NOT path); usually "$(cat ~/.ssh/konsensu-runner.pub)"
#   TAILSCALE_AUTHKEY   — for cloud-init render dry-run
#   GH_RUNNER_TOKEN     — for cloud-init render dry-run
#   OPENROUTER_API_KEY  — for cloud-init render dry-run
#
# Optional env vars:
#   OCI_BIN             — path to oci CLI binary (default: `oci` in PATH; falls back to ~/bin/oci)
#   KONSENSU_CONFIG     — path to konsensu.config.toml (default: ./konsensu.config.toml; fallback ./konsensu.config.example.toml)
#   OCI_CLI_AUTH        — auth mode (default: security_token if ~/.oci/sessions/DEFAULT/token exists, else api_key)
#
# Exit codes:
#   0 — all required checks passed (or skipped gracefully)
#   1 — fatal issue found (cred broken, quota insufficient, etc)

set -euo pipefail

# ── colors (only if TTY) ────────────────────────────────────────────────────
if [ -t 1 ]; then
  C_OK="\033[0;32m"; C_WARN="\033[0;33m"; C_ERR="\033[0;31m"; C_DIM="\033[2m"; C_OFF="\033[0m"
else
  C_OK=""; C_WARN=""; C_ERR=""; C_DIM=""; C_OFF=""
fi
ok()    { printf "  ${C_OK}✓${C_OFF} %s\n" "$1"; }
warn()  { printf "  ${C_WARN}!${C_OFF} %s\n" "$1"; }
fail()  { printf "  ${C_ERR}✗${C_OFF} %s\n" "$1"; FATAL=1; }
skip()  { printf "  ${C_DIM}·${C_OFF} ${C_DIM}skip: %s${C_OFF}\n" "$1"; }
step()  { printf "\n${C_DIM}[$1]${C_OFF} %s\n" "$2"; }

FATAL=0
SKIP_PULUMI=0
AUTH_OK=0  # set to 1 by [2/9] on success — downstream IAM steps gate on this
           # so an upstream auth failure can't cascade into JSON-parse explosions
           # mid-script (would defeat the purpose of being a billing-safety gate).
for arg in "$@"; do
  case "$arg" in
    --skip-pulumi) SKIP_PULUMI=1 ;;
    -h|--help) sed -n '2,/^set -euo/p' "$0" | head -40; exit 0 ;;
    *) echo "unknown arg: $arg"; exit 2 ;;
  esac
done

# ── resolve OCI CLI binary ─────────────────────────────────────────────────
OCI_BIN="${OCI_BIN:-}"
if [ -z "$OCI_BIN" ]; then
  if command -v oci >/dev/null 2>&1; then
    OCI_BIN="oci"
  elif [ -x "$HOME/bin/oci" ]; then
    OCI_BIN="$HOME/bin/oci"
  else
    echo "fatal: oci CLI not found on PATH or in ~/bin/oci. Set OCI_BIN=/path/to/oci." >&2
    exit 1
  fi
fi

# ── auth mode (session token if available) ─────────────────────────────────
if [ -z "${OCI_CLI_AUTH:-}" ]; then
  if [ -f "$HOME/.oci/sessions/DEFAULT/token" ]; then
    export OCI_CLI_AUTH=security_token
  fi
fi

# ── resolve config path ────────────────────────────────────────────────────
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CFG="${KONSENSU_CONFIG:-$ROOT/konsensu.config.toml}"
if [ ! -f "$CFG" ]; then
  CFG="$ROOT/konsensu.config.example.toml"
fi

# tiny TOML field extractor (only handles [section] and key = "value" or key = N)
# limitations: no array values, no nested keys, no escapes — fine for our shape
toml_get() {
  local section="$1" key="$2"
  awk -v sec="[$section]" -v k="$key" '
    BEGIN { in_sec = 0 }
    /^\[/ { in_sec = ($0 == sec) ? 1 : 0; next }
    in_sec && $1 == k {
      sub(/^[^=]*=[ \t]*/, "")
      sub(/[ \t]*(#.*)?$/, "")
      gsub(/"/, "")
      print
      exit
    }
  ' "$CFG"
}

CFG_REGION="$(toml_get provision region)"
CFG_SHAPE="$(toml_get provision.vms.runner shape)"
CFG_OCPUS="$(toml_get provision.vms.runner ocpus)"
CFG_MEMORY="$(toml_get provision.vms.runner memory_gb)"

echo
echo "konsensu Oracle preflight"
echo "  config:    $CFG"
echo "  oci CLI:   $OCI_BIN ($($OCI_BIN --version 2>/dev/null || echo '?'))"
echo "  auth:      ${OCI_CLI_AUTH:-api_key (default)}"
echo "  region:    ${CFG_REGION:-?}"
echo "  shape:     ${CFG_SHAPE:-?} × ${CFG_OCPUS:-?} OCPU / ${CFG_MEMORY:-?} GB"

# Two helpers because OCI services are not all region-scoped:
#   OCI_GLOBAL — IAM / region list / tenancy / compartment (no --region; CLI
#                routes through the global IAM endpoint).
#   OCI        — region-scoped resources (network, compute, limits) — passes
#                --region $CFG_REGION so we probe the target region, not
#                whatever ~/.oci/config defaults to.
# Both filter urllib3's FutureWarning that OCI CLI 3.82.0 emits.
OCI_GLOBAL() {
  "$OCI_BIN" "$@" 2> >(grep -v "FutureWarning\|warnings.warn" >&2)
}
OCI() {
  local args=()
  if [ -n "${CFG_REGION:-}" ]; then args+=(--region "$CFG_REGION"); fi
  args+=("$@")
  "$OCI_BIN" "${args[@]}" 2> >(grep -v "FutureWarning\|warnings.warn" >&2)
}

# Robust stdin → JSON field extractor (handles empty input gracefully).
extract_json_field() {
  local field="$1"
  local input
  input="$(cat)"
  if [ -z "$input" ]; then
    echo ""
    return
  fi
  echo "$input" | bun -e "
    const txt = await Bun.stdin.text();
    if (!txt.trim()) { console.log(''); process.exit(0); }
    try {
      const r = JSON.parse(txt);
      const path = '$field'.split('.');
      let v = r;
      for (const p of path) { v = v?.[p]; if (v === undefined) break; }
      console.log(v ?? '');
    } catch { console.log(''); }
  "
}

# ── [1/9] CLI version readable ─────────────────────────────────────────────
step "1/9" "OCI CLI binary"
if "$OCI_BIN" --version >/dev/null 2>&1; then
  ok "oci binary executes"
else
  fail "oci binary did not return a version"
fi

# ── [2/9] auth roundtrip ───────────────────────────────────────────────────
step "2/9" "Auth roundtrip (iam region list)"
if OCI_GLOBAL iam region list --output json >/dev/null 2>&1; then
  AUTH_OK=1
  ok "auth working (region list succeeded)"
else
  fail "auth failed — check ~/.oci/config and session token: run 'oci session validate' or 'oci session authenticate'"
fi

# ── [3/9] tenancy home region matches config ───────────────────────────────
# IAM is global, must use OCI_GLOBAL (no --region override) — otherwise tenancy
# get routes through a non-home region and the home-region-key field comes
# back empty / nil.
step "3/9" "Tenancy home region == config region (Always Free constraint)"
if [ "$AUTH_OK" != "1" ]; then
  skip "auth failed in [2/9] — cannot probe tenancy home region"
else
  TEN_ID="$(grep -E '^tenancy=' "$HOME/.oci/config" 2>/dev/null | cut -d= -f2 || true)"
  if [ -z "$TEN_ID" ]; then
    warn "could not read tenancy OCID from ~/.oci/config — skipping home-region check"
  else
    # All inline `bun -e` blocks defend against non-JSON stdin: an upstream
    # OCI call may print error text instead of JSON (e.g. auth/permissions
    # issue we didn't pre-check), and an unhandled SyntaxError here would
    # blow up the whole preflight mid-script instead of just failing this step.
    REGIONS_JSON="$(OCI_GLOBAL iam region list --output json 2>/dev/null | bun -e '
      const txt = await Bun.stdin.text();
      if (!txt.trim()) { console.log("[]"); process.exit(0); }
      try { console.log(JSON.stringify(JSON.parse(txt).data ?? [])); }
      catch { console.log("[]"); }
    ' 2>/dev/null || echo '[]')"
    HOME_KEY="$(OCI_GLOBAL iam tenancy get --tenancy-id "$TEN_ID" --query 'data."home-region-key"' --raw-output 2>/dev/null || echo '')"
    if [ -z "$HOME_KEY" ] || [ "$REGIONS_JSON" = "[]" ]; then
      fail "could not resolve tenancy home region — auth or permissions issue"
    else
      # `preflight-checks.ts home-region` exits 1 when ok=false (proper mismatch),
      # so we DON'T want `|| echo fallback` — it would clobber the real message.
      # Use `|| true` to ignore the non-zero exit and keep stdout intact.
      RESULT="$(bun "$ROOT/scripts/preflight-checks.ts" home-region "$HOME_KEY" "$CFG_REGION" "$REGIONS_JSON" 2>/dev/null || true)"
      [ -z "$RESULT" ] && RESULT='{"ok":false,"message":"home-region check produced no output"}'
      HOME_NAME="$(echo "$REGIONS_JSON" | bun -e "
        try {
          const r = JSON.parse(await Bun.stdin.text());
          console.log(Array.isArray(r) ? (r.find(x=>x.key==='$HOME_KEY')?.name ?? '?') : '?');
        } catch { console.log('?'); }
      " 2>/dev/null || echo '?')"
      echo "    tenancy home region: $HOME_KEY ($HOME_NAME)"
      if echo "$RESULT" | grep -q '"ok":true'; then
        ok "config region matches home region → Always Free eligible"
      else
        fail "$(echo "$RESULT" | grep -oE '"message":"[^"]*"' | sed 's/"message":"//;s/"$//')"
      fi
    fi
  fi
fi

# ── [4/9] compartment access ───────────────────────────────────────────────
# Compartments are tenancy-scoped (IAM-global), so OCI_GLOBAL — not OCI.
step "4/9" "Compartment access (\$OCI_COMPARTMENT_ID)"
if [ -z "${OCI_COMPARTMENT_ID:-}" ]; then
  skip "OCI_COMPARTMENT_ID not set — export it to validate"
else
  if OCI_GLOBAL iam compartment get --compartment-id "$OCI_COMPARTMENT_ID" --query 'data.{name:name, state:"lifecycle-state"}' --output json 2>/dev/null | grep -q '"state": "ACTIVE"'; then
    ok "compartment ACTIVE and accessible"
  else
    fail "cannot read compartment $OCI_COMPARTMENT_ID — check OCID + permissions"
  fi
fi

# ── [5/9] subnet access + region match ────────────────────────────────────
step "5/9" "Subnet access (\$OCI_SUBNET_ID)"
if [ -z "${OCI_SUBNET_ID:-}" ]; then
  skip "OCI_SUBNET_ID not set — export it to validate"
elif [ -z "${OCI_COMPARTMENT_ID:-}" ]; then
  skip "needs OCI_COMPARTMENT_ID for context"
else
  SUBNET_STATE="$(OCI network subnet get --subnet-id "$OCI_SUBNET_ID" --query 'data."lifecycle-state"' --raw-output 2>/dev/null || echo '?')"
  if [ "$SUBNET_STATE" = "AVAILABLE" ]; then
    ok "subnet AVAILABLE"
  else
    fail "subnet $OCI_SUBNET_ID state: $SUBNET_STATE (expected AVAILABLE)"
  fi
fi

# ── [6/9] AD listing (firstAvailabilityDomain check) ──────────────────────
# AD list is region-scoped (different ADs per region) → OCI not OCI_GLOBAL.
# JSON parsing delegated to scripts/preflight-checks.ts (`parse-ads`) — robust
# to both --query-flattened and raw shapes, and unit-tested in
# test/preflight-checks.test.ts so the line-counting bug we caught can't
# silently re-emerge.
step "6/9" "Availability domains visible in region"
if [ -z "${OCI_COMPARTMENT_ID:-}" ]; then
  skip "needs OCI_COMPARTMENT_ID"
else
  ADS_RAW="$(OCI iam availability-domain list --compartment-id "$OCI_COMPARTMENT_ID" --query 'data[*].name' --output json 2>/dev/null || echo '[]')"
  PARSE_OUT="$(echo "$ADS_RAW" | bun "$ROOT/scripts/preflight-checks.ts" parse-ads 2>/dev/null || echo '{}')"
  AD_COUNT="$(echo "$PARSE_OUT" | extract_json_field 'meta.count')"
  FIRST_AD="$(echo "$PARSE_OUT" | extract_json_field 'meta.first')"
  if [ "${AD_COUNT:-0}" -gt 0 ] 2>/dev/null && [ -n "$FIRST_AD" ]; then
    ok "$AD_COUNT AD(s) visible — firstAvailabilityDomain() will return: $FIRST_AD"
    export _FIRST_AD="$FIRST_AD"
  else
    fail "no availability domains visible — check compartment permissions"
  fi
fi

# ── [7/9] Ubuntu 24.04 aarch64 image discovery (latestUbuntuArm64Image) ──
# Pulls the full image list from OCI then delegates picking the newest entry
# to preflight-checks.ts (`ubuntu-image`) — unit-tested for time-created
# sorting, malformed input, and missing fields.
step "7/9" "Ubuntu 24.04 aarch64 image available"
if [ -z "${OCI_COMPARTMENT_ID:-}" ]; then
  skip "needs OCI_COMPARTMENT_ID"
else
  IMG_RAW="$(OCI compute image list \
      --compartment-id "$OCI_COMPARTMENT_ID" \
      --operating-system "Canonical Ubuntu" \
      --operating-system-version "24.04" \
      --shape "${CFG_SHAPE:-VM.Standard.A1.Flex}" \
      --output json 2>/dev/null || echo '{}')"
  IMG_OUT="$(echo "$IMG_RAW" | bun "$ROOT/scripts/preflight-checks.ts" ubuntu-image 2>/dev/null || echo '{}')"
  if echo "$IMG_OUT" | grep -q '"ok":true'; then
    IMG_NAME="$(echo "$IMG_OUT" | extract_json_field 'meta.name')"
    ok "image found — latestUbuntuArm64Image() will return: $IMG_NAME"
  else
    fail "no Canonical Ubuntu 24.04 ${CFG_SHAPE} image available in region $CFG_REGION"
  fi
fi

# ── [8/9] A1 capacity + Always Free band ───────────────────────────────────
# Capacity (per-AD) + Always-Free-band (account-wide) both delegated to
# preflight-checks.ts. The TS module has unit tests for: empty account,
# exact-cap edge, one-over-cap, nested shape-config parsing.
step "8/9" "A1 capacity available + Always Free band check"
if [ -z "${_FIRST_AD:-}" ] || [ -z "${OCI_COMPARTMENT_ID:-}" ] || [ -z "${TEN_ID:-}" ]; then
  skip "needs OCI_COMPARTMENT_ID + tenancy OCID + AD from step [6/9]"
else
  CORES_AVAIL="$(OCI limits resource-availability get \
      --compartment-id "$TEN_ID" --service-name compute \
      --limit-name standard-a1-core-count \
      --availability-domain "$_FIRST_AD" \
      --query 'data.available' --raw-output 2>/dev/null || echo '0')"
  MEM_AVAIL="$(OCI limits resource-availability get \
      --compartment-id "$TEN_ID" --service-name compute \
      --limit-name standard-a1-memory-count \
      --availability-domain "$_FIRST_AD" \
      --query 'data.available' --raw-output 2>/dev/null || echo '0')"
  USED_RAW="$(OCI compute instance list --compartment-id "$TEN_ID" \
      --lifecycle-state RUNNING \
      --query 'data[?shape==`VM.Standard.A1.Flex`].{ocpu:"shape-config.ocpus", mem:"shape-config.memory-in-g-bs"}' \
      --output json 2>/dev/null || echo '[]')"
  USED_OUT="$(echo "$USED_RAW" | bun "$ROOT/scripts/preflight-checks.ts" sum-a1-usage 2>/dev/null || echo '{}')"
  USED_OCPU="$(echo "$USED_OUT" | extract_json_field 'meta.ocpu')"
  USED_MEM="$(echo "$USED_OUT"  | extract_json_field 'meta.mem')"
  USED_OCPU="${USED_OCPU:-0}"; USED_MEM="${USED_MEM:-0}"

  # Reject empty CFG values explicitly. Defaulting to 0 would make both the
  # capacity check (0 ≤ anything) and the always-free band check (existing+0
  # ≤ cap) pass with `requested: 0 OCPU / 0 GB` — a silent false-green that
  # tells the user "Task 12 is safe to attempt" without knowing the actual
  # ask. ADR 017: a gate's failure paths cannot be silent.
  if [ -z "${CFG_OCPUS:-}" ] || [ -z "${CFG_MEMORY:-}" ]; then
    fail "could not read [provision.vms.runner] ocpus/memory_gb from $CFG — capacity & billing checks would be unreliable"
  else
    REQ_OCPU="$CFG_OCPUS"; REQ_MEM="$CFG_MEMORY"
    echo "    capacity in AD:  $CORES_AVAIL OCPU / $MEM_AVAIL GB"
    echo "    current A1 use:  $USED_OCPU OCPU / $USED_MEM GB"
    echo "    requested:       $REQ_OCPU OCPU / $REQ_MEM GB"

    CAP_OUT="$(bun "$ROOT/scripts/preflight-checks.ts" capacity "$CORES_AVAIL" "$MEM_AVAIL" "$REQ_OCPU" "$REQ_MEM" || echo '{"ok":false,"message":"capacity check failed to run"}')"
    if echo "$CAP_OUT" | grep -q '"ok":true'; then ok "capacity check passed"; else fail "$(echo "$CAP_OUT" | grep -oE '"message":"[^"]*"' | sed 's/"message":"//;s/"$//')"; fi

    # Band exceedance MUST `fail` not `warn`: the whole point of this script
    # (per its header) is to prevent silent paid-VM provisioning. A warning
    # leaves FATAL=0 and the script exits 0 — CI/automation downstream would
    # treat that as green-light to `pulumi up`.
    BAND_OUT="$(bun "$ROOT/scripts/preflight-checks.ts" always-free-band "$USED_OCPU" "$USED_MEM" "$REQ_OCPU" "$REQ_MEM" || echo '{"ok":false,"message":"band check failed to run"}')"
    BAND_MSG="$(echo "$BAND_OUT" | grep -oE '"message":"[^"]*"' | sed 's/"message":"//;s/"$//')"
    if echo "$BAND_OUT" | grep -q '"ok":true'; then ok "$BAND_MSG"; else fail "$BAND_MSG"; fi
  fi
fi

# ── [9/9] pulumi preview (end-to-end dry-run) ─────────────────────────────
step "9/9" "Pulumi preview (full provision dry-run)"
MISSING_SECRETS=()
for v in SSH_PUBLIC_KEY TAILSCALE_AUTHKEY GH_RUNNER_TOKEN OPENROUTER_API_KEY OCI_COMPARTMENT_ID OCI_SUBNET_ID; do
  [ -z "${!v:-}" ] && MISSING_SECRETS+=("$v")
done
if [ "$SKIP_PULUMI" = "1" ]; then
  skip "--skip-pulumi flag passed"
elif [ ${#MISSING_SECRETS[@]} -gt 0 ]; then
  skip "missing env vars: ${MISSING_SECRETS[*]} — set them to enable pulumi preview"
elif ! command -v pulumi >/dev/null 2>&1; then
  skip "pulumi CLI not in PATH — install from https://www.pulumi.com/docs/iac/download-install/"
else
  if (cd "$ROOT/infra" && pulumi preview --suppress-outputs --diff 2>&1 | tail -20); then
    ok "pulumi preview completed (review the diff above)"
  else
    fail "pulumi preview failed — see output above"
  fi
fi

# ── summary ────────────────────────────────────────────────────────────────
echo
if [ "$FATAL" = "0" ]; then
  echo -e "${C_OK}preflight OK${C_OFF} — Task 12 is safe to attempt"
  exit 0
else
  echo -e "${C_ERR}preflight FAILED${C_OFF} — resolve issues above before \`pulumi up\`"
  exit 1
fi
