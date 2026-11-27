# Track 1 VM preflight — design

> Status: draft (2026-05-18). PR opens the audit workflow; next session
> dispatches it and works the remediation list below.

## §1 Goal

Audit the Hetzner self-hosted runner (`jjg-runner-arm-1`,
`100.95.130.54`) for the state required to dispatch **Track 1**
workloads via GitHub Actions:

1. **BugsInPy baseline** — `scripts/run-mini-baseline.sh` against the
   10 stratified BugsInPy fixtures, comparing konsensu findings vs
   bug records per V1 spec §4.4 match tolerance.
2. **V1↔V2 N>1 replication** — `scripts/run-verdict-comparison.sh`
   over the same corpus N times, collecting paired V1/V2 verdicts per
   ADR 021 + redesign spec 2026-05-10 §7 phase 2. Observational only
   per ADR 011 until M4 calibration framework lands.
3. **M4 deliberator-record extraction** — `scripts/extract-all-deliberator-records.sh`
   over the resulting `runs/comparison-*/` dirs, per spec
   2026-05-11-m4-deliberator-efficiency-design.md.

This spec covers only the **gap-finding pass** + remediation matrix.
The Track 1 dispatch workflows themselves are out of scope and follow
in a subsequent PR.

## §2 Probes

The audit lives at `.github/workflows/track-1-preflight.yml`
(`workflow_dispatch` only). It emits one `[PROBE] <name>: <ok|gap>
<detail>` line per check. All probes are **non-fatal** — the workflow
always succeeds so a single run exposes every gap, instead of failing
on the first one and hiding the rest.

| Group | Probe | Pass condition |
|---|---|---|
| host | `hostname` / `arch` / `user` / `uptime` / `kernel` | informational |
| resources | `disk-root` / `disk-home` | ≥ 5 GB avail (BugsInPy clone ~600 MB + run artifacts) |
| resources | `mem` | ≥ 2 GB total (CAX21 ships ≥ 8 GB) |
| llm-clis | `cli-claude` / `cli-codex` / `cli-gemini` / `cli-opencode` / `cli-ollama` | path resolves |
| llm-clis-auth | `auth-claude` (etc.) | exits 0 OR known non-fatal banner |
| | (note: each probe issues a 1-token inference request — see §2.1 below for token-cost discussion) | |
| octopus | `octopus-lineages` | file present, preset count > 0 |
| octopus | `octopus-cli` | optional — only blocking if scripts shell out to it |
| system-tools | `tool-git` / `tool-bun` / `tool-jq` / `tool-curl` / `tool-python3` / `tool-gh` | path resolves + `--version` succeeds |
| secrets | `secret-PROBE_GH_TOKEN` | non-empty (auto-provisioned by GH Actions) |
| secrets | `secret-PROBE_OPENROUTER` | non-empty (required for OpenRouter free-tier lineages) |
| secrets | `secret-PROBE_CLAUDE_OAUTH` | non-empty (already set per `caveman-review.yml`) |
| track-1-corpus | `bugsinpy-manifest` | `test/fixtures/bugsinpy/manifest.json` exists in workspace |
| track-1-corpus | `fixture-pandas-1` (etc.) | dir present in workspace |

### §2.1 Auth-probe token cost

Each `auth-*` probe issues a 1-token inference request (e.g., `claude -p
'ok'`). Alternatives considered:

- `<cli> --version` — too weak: exits 0 unauthed (cycle-1 P1 fix
  surfaced this).
- `<cli> config get` / `<cli> auth status` — would be ideal, but the
  per-CLI surface varies and we don't yet know which subcommand each
  CLI exposes reliably on the version installed by PR #102. Using
  `--help` would require parsing free-form text.
- 1-token inference — costs ~$0 on free-tier (`kuroboto_zero_cost`
  preset, ADR 002) but does burn a real request on paid-plan lineages
  (claude-code OAuth, codex sub-paid). For a one-shot manual dispatch
  the cost is negligible (<1¢ total across all 4 CLIs); for a Track 1
  workload this would scale linearly with replication N, which is
  why this audit is single-shot — not run before every Track 1
  dispatch.

Decision: stay with inference-form for v1. If the audit becomes
hot-pathed in CI (it shouldn't), revisit per-CLI auth-status sub-commands.

### §2.2 Workspace probes

The audit workflow now runs `actions/checkout@v4` as its first step
so the Track 1 corpus probes (manifest + fixture dirs) are
meaningful. If a probe reports `gap MISSING` after this fix, the
file truly isn't on the branch — not a checkout omission.

## §3 Remediation matrix

Map each `[PROBE] ... gap ...` line surfaced by the audit run to one
of these actions. Bullet style: probe → cause → fix.

### 3.1 Octopus runtime gaps

**Resolved 2026-05-20** (ADR 004 §Update 2026-05-20). The probes
`octopus-lineages` and `octopus-cli` no longer indicate blockers:
konsensu now ships a bundled `config/lineages.zero-cost.json` and the
preset resolver defaults to it. `claude-octopus` CLI was never invoked at
runtime — `lib/preset-resolver.ts` was the only touchpoint, and it now
falls back to the bundled config when no env var is set.

The probes remain in the audit workflow as **informational signal** for
Path Y (Octopus roles integration) — they tell us whether a runner
*could* be flipped to the live Octopus config via
`KONSENSU_LINEAGES_PATH=~/.claude-octopus/config/lineages.json` if the
roles/personas/Double-Diamond integration becomes priority. Until then,
both `gap MISSING` probes are expected and harmless on the Hetzner
runner.

If a future runner needs Octopus presence (Path Y), the remediation is a
new workflow `.github/workflows/install-octopus.yml` mirroring
`install-llm-clis.yml` (PR #104) — but that is **not** a Track 1
blocker.

### 3.2 LLM CLI auth gaps

Each CLI has a different auth model. Map case-by-case:

- **claude (Claude Code OAuth)** — repo secret
  `CLAUDE_CODE_OAUTH_TOKEN` already set (verified by the secrets
  probe). The CLI itself reads from `~/.claude/credentials.json`
  per CLI conventions. Remediation: a one-time non-interactive
  setup that writes the token to the CLI's expected store — OR
  reshape the dispatch scripts to inject the token via env var
  per invocation. The latter is simpler and avoids per-runner
  config drift.

- **codex (OpenAI Codex CLI 2026 sub-paid plan)** — OpenAI now
  bundles Codex CLI in ChatGPT Plus/Pro plans (sub-paid, NOT
  metered API). Auth state lives in `~/.config/codex/` after
  `codex login`. No non-interactive equivalent today. Remediation: SSH into the VM
  via Tailscale (browser-auth gate per handoff), run `codex
  login`, persist. Or skip codex from V1↔V2 fleet for the first
  N>1 pass.

- **gemini (Google Gemini CLI)** — `GEMINI_API_KEY` env var. Add
  the key as repo secret + thread to workflow env. If unset, drop
  gemini from preset.

- **opencode (sst.dev opencode-ai)** — multi-provider router with
  its own config. May piggyback on OPENROUTER_API_KEY or have its
  own. Remediation: read its config docs once on the actual
  runner; defer until needed.

- **ollama** — daemon DISABLED per PR #102. Models pulled on
  first use. Remediation: `ollama pull <model>` for each lineage
  expected on the runner (e.g., `qwen2.5-coder:7b`). Per ADR 004
  the dispatch layer composes Ollama, doesn't initialize it.

### 3.3 Secret gaps

- **`secret-PROBE_OPENROUTER: gap EMPTY`** — set repo-level secret
  `OPENROUTER_API_KEY`. Free-tier router key per
  `kuroboto_zero_cost` preset (ADR 002 + 007).

- **`secret-PROBE_CLAUDE_OAUTH: gap EMPTY`** — unlikely (already
  set per `caveman-review.yml`); if surfaced, the secret was
  rotated or scoped to env. Re-add at repo level.

- **`secret-PROBE_GH_TOKEN: gap EMPTY`** — should never happen
  (GH Actions auto-provisions). If surfaced, the workflow's
  `permissions:` block is wrong. Diagnose at the workflow YAML
  level.

### 3.4 System-tool gaps

`tool-bun` should report ok (PR #107 installs via `setup-bun@v2`
on every workflow). `tool-jq` / `tool-git` / `tool-curl` /
`tool-python3` are stock on Hetzner Ubuntu images. `tool-gh`
might be missing — Hetzner cloud-init didn't pre-install. If
gap: extend cloud-init for next VM, or `apt-get install -y gh`
on this one.

### 3.5 Corpus gaps

- **`bugsinpy-manifest: gap MISSING`** — since the audit workflow
  checks out the repo (cycle-2 fix added `actions/checkout@v4`),
  this gap means the manifest is genuinely absent from the branch.
  Run `scripts/setup-bugsinpy-corpus.sh` locally and commit the
  resulting `test/fixtures/bugsinpy/` tree.

## §4 Out of scope

- **Dispatch workflow YAMLs** for the three Track 1 components.
  Those are subsequent PRs informed by this audit's results.
- **Octopus install workflow** itself. Mentioned as remediation;
  authored separately.
- **Secret rotation policy.** Existing secrets stay until rotated
  in a security pass.
- **Auth-flow ergonomics.** Some CLIs require interactive login
  today (codex sub-paid plan). Improving the auth UX is a separate
  upstream concern — Track 1 just needs *some* working auth.

## §5 Open questions

1. Does running `scripts/run-mini-baseline.sh` from a workflow on
   the self-hosted runner share `runs/` artifacts with subsequent
   workflow runs, or does each `actions/checkout@v4` start fresh?
   If fresh: capture artifacts via `actions/upload-artifact@v4`
   before the workflow ends.

2. Octopus install path: do we install at runner-build time
   (extend cloud-init / PR #102) or as a separate one-shot workflow
   like `install-llm-clis.yml` (PR #104)? The latter is decoupled
   and easier to re-run; the former is a single source of truth for
   new VMs. Prefer the workflow path for v1 — easier to iterate.

3. Does codex's 2026 sub-paid auth scheme accept any
   non-interactive auth (refresh-token-equivalent)? If not, the
   first V1↔V2 batches drop codex from the fleet and the comparison
   is "N-1 lineages" — acceptable for v1 observational data but
   should be flagged in any analysis.

## §6 Followups (not in this PR)

After dispatching this preflight workflow and reading the log:

- Write `.github/workflows/install-octopus.yml`.
- Write `.github/workflows/track-1-baseline.yml` (BugsInPy run).
- Write `.github/workflows/track-1-comparison.yml` (V1↔V2 N>1).
- Write `.github/workflows/track-1-extract.yml` (M4 records).
- Per Open Gap #2 in STATE.md, this whole flow is the path that
  unblocks "V2 default-flip" once N>1 telemetry exists.

## §Update history

- 2026-05-18: initial draft (this PR). Audit workflow + remediation
  matrix. No dispatch yet.
