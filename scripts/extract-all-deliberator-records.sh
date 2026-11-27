#!/usr/bin/env bash
# extract-all-deliberator-records.sh — thin convenience wrapper around
# scripts/extract-deliberator-record.sh --all
#
# Runs extraction over every runs/comparison-*/ directory currently on disk.
# Idempotent: existing records overwrite cleanly (see main script header).
#
# Usage:
#   scripts/extract-all-deliberator-records.sh
#
# Exit codes (inherited from extract-deliberator-record.sh):
#   0 — success on all sides
#   3 — partial success (some sides skipped, e.g., in-flight runs)
#   1/2 — usage or jq missing

set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_root="$(cd "${script_dir}/.." && pwd)"
cd "$project_root"
exec bash "${script_dir}/extract-deliberator-record.sh" --all
