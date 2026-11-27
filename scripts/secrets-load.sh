#!/usr/bin/env bash
# secrets-load.sh — load konsensu/* BW items → export KONSENSU_* env vars.
#
# Usage:
#   source scripts/secrets-load.sh       # then run scripts/deploy-runner.sh
#
# Requires:
#   - `bw` CLI installed and authenticated
#   - BW vault unlocked: `export BW_SESSION="$(bw unlock --raw)"`
#   - `jq` available (used by inline fallback if dotfiles helpers absent)
#
# Schema (BW Secure Notes, named `konsensu/<service>`, each with custom fields):
#   konsensu/oci-compartment         field "key" = ocid1.tenancy.oc1..…
#   konsensu/tailscale               field "key" = tskey-…
#   konsensu/openrouter              field "key" = sk-or-…
#   konsensu/pulumi-stack-prod       field "key" = passphrase string
#   konsensu/anthropic     (optional) field "key" = sk-ant-…
#   konsensu/gemini        (optional) field "key" = api key, field "project" = GCP project
#
# Source-once safe: re-sourcing exports the same vars (idempotent).
#
# Designed for a forthcoming `bw-*` helper suite in jjg-projects/dotfiles
# (tracked as dotfiles#1). Inline fallbacks below mean this script works
# today; remove the fallbacks once dotfiles ships the helpers.

set -euo pipefail

# ── inline fallback helpers (replace with dotfiles bw-* once they land) ────
if ! command -v bw-ensure-unlocked >/dev/null 2>&1; then
  bw-ensure-unlocked() {
    if ! bw status 2>/dev/null | jq -e '.status == "unlocked"' >/dev/null; then
      echo "fatal: BW locked. Run: export BW_SESSION=\"\$(bw unlock --raw)\"" >&2
      return 1
    fi
  }
fi

if ! command -v bw-get-key >/dev/null 2>&1; then
  bw-get-key() {
    local name="$1"
    local val
    val=$(bw get item "$name" --session "${BW_SESSION:-}" 2>/dev/null \
          | jq -r '.fields[] | select(.name=="key") | .value' 2>/dev/null)
    if [ -z "$val" ] || [ "$val" = "null" ]; then
      echo "fatal: BW item '$name' missing 'key' field (or item not found)" >&2
      return 1
    fi
    echo "$val"
  }
fi

if ! command -v bw-get-field >/dev/null 2>&1; then
  bw-get-field() {
    local name="$1" field="$2"
    bw get item "$name" --session "${BW_SESSION:-}" 2>/dev/null \
      | jq -r --arg f "$field" '.fields[] | select(.name==$f) | .value // empty' 2>/dev/null
  }
fi

# ── prerequisites ──────────────────────────────────────────────────────────
if ! command -v jq >/dev/null 2>&1; then
  echo "fatal: jq not on PATH (apt install jq, or via dotfiles bootstrap)" >&2
  return 1 2>/dev/null || exit 1
fi

if ! command -v bw >/dev/null 2>&1; then
  echo "fatal: bw CLI not on PATH (install via dotfiles bootstrap or npm i -g @bitwarden/cli)" >&2
  return 1 2>/dev/null || exit 1
fi

bw-ensure-unlocked || { return 1 2>/dev/null || exit 1; }

# ── required secrets ───────────────────────────────────────────────────────
# Fail fast if any required item is missing — better than silent partial load
# that hits a wall mid `pulumi up`.

export KONSENSU_OCI_COMPARTMENT_ID="$(bw-get-key 'konsensu/oci-compartment')"
export KONSENSU_TAILSCALE_AUTHKEY="$(bw-get-key 'konsensu/tailscale')"
export KONSENSU_OPENROUTER_API_KEY="$(bw-get-key 'konsensu/openrouter')"
export PULUMI_CONFIG_PASSPHRASE="$(bw-get-key 'konsensu/pulumi-stack-prod')"

# ── optional secrets ───────────────────────────────────────────────────────
# `|| true` keeps the script from aborting if these items aren't in BW.
# Caller / Pulumi gracefully handles missing optional secrets.

ANTHROPIC_KEY=$(bw-get-key 'konsensu/anthropic' 2>/dev/null || true)
[ -n "${ANTHROPIC_KEY:-}" ] && export KONSENSU_ANTHROPIC_API_KEY="$ANTHROPIC_KEY"

GEMINI_KEY=$(bw-get-key 'konsensu/gemini' 2>/dev/null || true)
GEMINI_PROJECT=$(bw-get-field 'konsensu/gemini' 'project' 2>/dev/null || true)
[ -n "${GEMINI_KEY:-}" ] && export KONSENSU_GEMINI_API_KEY="$GEMINI_KEY"
[ -n "${GEMINI_PROJECT:-}" ] && export KONSENSU_GEMINI_PROJECT="$GEMINI_PROJECT"

# Hetzner Cloud API token (only used when provider="hetzner" in konsensu.config.toml).
# Pulumi @pulumi/hcloud reads HCLOUD_TOKEN env or pulumi config hcloud:token.
HETZNER_TOKEN=$(bw-get-key 'konsensu/hetzner' 2>/dev/null || true)
[ -n "${HETZNER_TOKEN:-}" ] && export KONSENSU_HETZNER_TOKEN="$HETZNER_TOKEN"

# Optional override for ociSubnetId (BYO subnet; otherwise Pulumi auto-creates per PR #75)
OCI_SUBNET=$(bw-get-field 'konsensu/oci-compartment' 'subnet_id' 2>/dev/null || true)
[ -n "${OCI_SUBNET:-}" ] && export KONSENSU_OCI_SUBNET_ID="$OCI_SUBNET"

# ── SSH key backup detection (info-only; no env export needed) ─────────────
# pulumi only consumes the .pub file from disk (~/.ssh/konsensu-runner.pub by
# default). The private key + passphrase are stored in BW for disaster recovery
# only. To restore on a new machine:
#   bw-get-key 'konsensu/ssh-runner' > ~/.ssh/konsensu-runner
#   chmod 600 ~/.ssh/konsensu-runner
#   ssh-keygen -y -f ~/.ssh/konsensu-runner -P "$(bw-get-field 'konsensu/ssh-runner' passphrase)" > ~/.ssh/konsensu-runner.pub
# This script does NOT auto-restore — file overwrite is an operator decision.
SSH_BACKUP_STATUS="(not in BW)"
if bw-get-field 'konsensu/ssh-runner' 'key' 2>/dev/null | grep -q .; then
  SSH_BACKUP_STATUS="backed up ✓ (see header for restore steps)"
fi

echo "✓ konsensu secrets loaded from BW:"
echo "    required:    OCI_COMPARTMENT_ID, TAILSCALE_AUTHKEY, OPENROUTER_API_KEY, PULUMI_CONFIG_PASSPHRASE"
# Optional secrets — listed only when present; HETZNER_TOKEN now first-class
# since Hetzner is the primary provider (per ADR 002 §Update history 2026-05-14).
OPTIONAL_LOADED=""
[ -n "${HETZNER_TOKEN:-}" ]   && OPTIONAL_LOADED+="HETZNER_TOKEN(${#HETZNER_TOKEN}c) "
[ -n "${ANTHROPIC_KEY:-}" ]   && OPTIONAL_LOADED+="ANTHROPIC_API_KEY "
[ -n "${GEMINI_KEY:-}" ]      && OPTIONAL_LOADED+="GEMINI_API_KEY "
[ -n "${OCI_SUBNET:-}" ]      && OPTIONAL_LOADED+="OCI_SUBNET_ID "
echo "    optional:    ${OPTIONAL_LOADED:-(none)}"
echo "    ssh backup:  $SSH_BACKUP_STATUS"
