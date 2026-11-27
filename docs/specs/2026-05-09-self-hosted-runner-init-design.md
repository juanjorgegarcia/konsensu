---
spec: self-hosted-runner-init-design
version: v1.0
status: design (no implementation yet)
date: 2026-05-09
references:
  - docs/adr/003-no-daemon-thin-cli.md
  - docs/adr/004-octopus-as-runtime.md
  - docs/adr/005-three-round-cap-manual-escalation.md
  - docs/adr/009-konsensu-owns-cli-invocation.md
  - docs/adr/020-fleet-preflight-and-structural-quorum.md
  - docs/specs/2026-05-09-fleet-preflight-design.md
empirical_sources:
  - none — this spec is forward-looking, not retroactive. Validation phase 4
    (live e2e on a private repo) generates the empirical exhibit.
---

# konsensu init — self-hosted runner adoption (v1.0)

## §0 Goal

`konsensu init` is one command that turns any Git repo into a host for
self-hosted multi-vendor consensus reviews on every PR, at zero per-call cost
to the adopter. It generates `.github/workflows/konsensu.yml`, a runner
registration setup script (bash + PowerShell), and an adoption README snippet.
The runner registers on the adopter's own machine and inherits the locally
authenticated CLI subscriptions (`claude`, `codex`, `gemini`, `ollama`) so each
PR triggers a full multi-vendor review without GitHub-hosted runner minutes
and without per-token API spend. Audience: solo devs and small teams with
existing OAuth CLI subscriptions who want konsensu's trust signal on every PR
without paying twice.

## §1 Non-goals

- **Multi-machine runner pool.** v1 ships single-machine. The label design
  (`[self-hosted, konsensu]`) does not preclude a v2 pool.
- **Runner version auto-update.** v1 pins a known-good version and warns at
  init time if a newer release exists. Background auto-update is out of scope.
- **GH App alternative to PAT.** v1 uses the user's `gh` CLI scope (or a PAT)
  for cross-repo posting. A first-class GH App is deferred to v2.
- **Hosted-runner fallback.** v1 generates self-hosted-only workflows. If the
  runner is offline, jobs queue. There is no GitHub-hosted shadow path.
- **Cross-platform runner provisioning automation.** Setup scripts are emitted
  for Linux/macOS (bash) and Windows (PowerShell); the user runs them. v1
  does not orchestrate VM/container provisioning.
- **Workflow auto-upgrade across konsensu releases.** Re-running `konsensu init`
  overwrites; there is no semver-aware migration in v1.

## §2 ADR compliance

### ADR 003 — no daemon, thin CLI

> "konsensu **has no daemon**. Implementation is: One thin entry script
> (bash or TypeScript-via-Bun) — argv parsing, dispatch routing, ~100 lines"
> — `docs/adr/003-no-daemon-thin-cli.md`

`konsensu init` is a one-shot generator. It writes files and exits. No
listener, no socket, no resident process started by konsensu itself. The
GitHub Actions self-hosted runner is a separately-managed long-running
process owned by the adopter via standard OS service tooling (systemd /
launchd / Windows Service or interactive `run.sh`). Registration is the
runner's own `config.sh` / `config.cmd`, not a konsensu daemon.

### ADR 004 — Octopus as runtime, konsensu composes

> "konsensu **does not reimplement what Octopus provides.** If a need
> arises that overlaps with existing Octopus functionality, the answer is
> one of: (a) call Octopus, (b) contribute upstream to Octopus, (c)
> document a specific gap that motivates extending Octopus rather than
> working around it." — `docs/adr/004-octopus-as-runtime.md`

`konsensu init` does not invent a new orchestration runtime. The generated
workflow shells out to `bun run consensus-review.ts` which is the same
entrypoint used locally; the runner is just the execution venue. Lineages
config remains read from the adopter's local `~/.claude-octopus/config/`
where present (composition preserved per ADR 004). The "specific gap" being
filled here is purely *adoption* — the cost-and-onboarding gap between
"clone konsensu" and "konsensu reviews every PR with my subscriptions."

### ADR 005 — three-round review→fix cap with manual escalation

> "The pipeline runs **at most 3 rounds** of (review → auto-fix). After
> round 3: **If P0/P1 findings remain:** halt automation. Post sticky
> comment to PR with full finding context. Tag PR with
> `konsensu-needs-review` label." — `docs/adr/005-three-round-cap-manual-escalation.md`

`--enable-full-loop` is the flag that activates this loop in the generated
workflow. The placeholder `${LOOP_MODE_FLAGS}` (see §4) expands literally to
`--enable-autofix --max-rounds 3` — the round cap is hard-coded into the
template, not a user knob exposed via `konsensu init`. Adopters who want
a different cap edit the generated YAML directly and own the deviation;
the init-time generator embeds ADR 005's default. The escalation path on
non-convergence is GitHub-native: the sticky comment + fallback issue
post-step in §4 carries the same finding payload the local CLI does, and
the `konsensu-needs-review` label flow is unchanged from local runs.

### ADR 009 — konsensu owns CLI invocation

> "konsensu **owns CLI invocation directly**, while preserving ADR 004's
> compose-over-construct principle for everything else"
> — `docs/adr/009-konsensu-owns-cli-invocation.md`

The generated workflow invokes `bun run consensus-review.ts` directly; the
runner's environment is the adopter's interactive shell environment (so
`claude`, `codex`, `gemini`, `ollama` are on `PATH` and are invoked through
konsensu's own `lib/dispatch-{provider}.ts` modules). The workflow does
**not** shell to `orchestrate.sh probe-single` and does **not** introduce
any indirection that re-exposes the four silent-failure modes documented in
`docs/octopus-patches/2026-05-01-openrouter-free-defaults.md`.

### ADR 020 — fleet preflight and structural quorum

> "A `--skip-preflight` flag bypasses the gate for emergency manual runs.
> It exists for diagnostic runs and must not be used in automated CI
> workflows." — `docs/adr/020-fleet-preflight-and-structural-quorum.md`

The generated workflow YAML never emits `--skip-preflight`. Preflight is
the first thing that runs after checkout. If preflight fails, the workflow
job fails fast (exit 1) and the failure surfaces as a normal GitHub
Actions check on the PR. There is no init flag, env var, or hidden mode
that suppresses preflight in CI.

## §3 CLI surface

### `konsensu init` flags

| Flag | Default | Effect |
|---|---|---|
| `--preset <name>` | `zero_cost` | Sets `${PRESET}` in workflow env. |
| `--runner-label <label>` | `konsensu` | Adds to `runs-on: [self-hosted, ${RUNNER_LABEL}]`. |
| `--runner-version <ver>` | pinned (e.g. `2.317.0`) | Pins runner version in setup scripts. |
| `--enable-full-loop` | off (review-only) | Generates the 3-round review→fix loop workflow. Requires `contents: write` and a token with push access — flagged as security escalation in YAML comments. |
| `--concurrency {queue\|cancel}` | `queue` | Maps to `cancel-in-progress: false` (`queue`) or `true` (`cancel`). |
| `--label-gate <label>` | (none) | Adds `if: contains(github.event.pull_request.labels.*.name, '<label>')` job guard. Documented as noise control, NOT security. |
| `--i-understand-public-repo-risk` | off | Required to proceed on a public repo. See §6. |
| `--out <dir>` | `.` (repo root) | Output root for generated files. |

### Interactive prompts

When invoked without all flags, `konsensu init` prompts in order: (1) confirm
detected repo and public/private status (abort path in §6 if public without
opt-in); (2) preset; (3) runner label; (4) loop mode (default review-only);
(5) concurrency (default queue); (6) optional label gate; (7) confirm runner
version (warn on drift per §5). Final step: print one-line plan, ask
`proceed? [y/N]`, write files. No state persisted; re-running overwrites.

### Output files

```
.github/workflows/konsensu.yml          ← §4
scripts/konsensu/setup-runner.sh        ← §5 (bash, Linux/macOS)
scripts/konsensu/setup-runner.ps1       ← §5 (PowerShell, Windows)
docs/konsensu-adoption.md               ← README snippet (paste-into-README form)
```

## §4 Generated workflow YAML

Template (placeholders in `${...}`):

```yaml
# Generated by konsensu init at ${ISO_TIMESTAMP}. Re-run init to regenerate.
# Loop=${LOOP_MODE}  Preset=${PRESET}  Runner=[self-hosted, ${RUNNER_LABEL}]
# SECURITY (full-loop only): contents:write + push to PR branch — audit runner host.

name: konsensu
on:
  pull_request:
    types: [opened, synchronize, reopened]
concurrency:
  group: konsensu-${{ github.event.pull_request.number }}
  cancel-in-progress: ${CANCEL_IN_PROGRESS}    # false=queue, true=cancel
permissions:
  contents: ${CONTENTS_PERMISSION}              # read | write (full-loop only)
  pull-requests: write
  issues: write                                 # for post-merge fallback
jobs:
  consensus-review:
    runs-on: [self-hosted, ${RUNNER_LABEL}]
    ${LABEL_GATE_IF_BLOCK}                      # omitted when --label-gate unset
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v4
        with: { ref: '${{ github.event.pull_request.head.sha }}', fetch-depth: 0 }
      - name: konsensu consensus-review
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          bun install --frozen-lockfile
          bun run consensus-review.ts \
            --pr ${{ github.event.pull_request.number }} \
            --preset ${PRESET} ${LOOP_MODE_FLAGS}
      - name: Post findings or fallback issue
        if: always()
        env: { GH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }
        run: |
          state=$(gh pr view ${{ github.event.pull_request.number }} --json state --jq .state)
          if [ "$state" = "OPEN" ]; then
            bun run scripts/post-sticky-comment.ts --pr ${{ github.event.pull_request.number }}
          else
            bun run scripts/post-fallback-issue.ts --pr ${{ github.event.pull_request.number }} \
              --title "konsensu post-merge findings for PR #${{ github.event.pull_request.number }}"
          fi
```

Placeholder rules:

| Placeholder | Source |
|---|---|
| `${ISO_TIMESTAMP}` | `new Date().toISOString()` at init. |
| `${LOOP_MODE}` | `review-only` or `full-3-round-loop`. |
| `${PRESET}` | `--preset` value. |
| `${RUNNER_LABEL}` | `--runner-label` value. |
| `${CANCEL_IN_PROGRESS}` | `false` if `--concurrency queue`, `true` if `--concurrency cancel`. |
| `${CONTENTS_PERMISSION}` | `read` (default) or `write` (`--enable-full-loop`). |
| `${LABEL_GATE_IF_BLOCK}` | empty by default; when `--label-gate <name>` set, expands to `if: contains(github.event.pull_request.labels.*.name, '<name>')`. |
| `${LOOP_MODE_FLAGS}` | empty for review-only; `--enable-autofix --max-rounds 3` for full loop. |

Reserved CLI flag mapping to keep the YAML stable across konsensu versions:
the workflow always passes `--pr` and `--preset`; everything else is a
function of `${LOOP_MODE_FLAGS}` so future preset/loop changes don't churn
the workflow text.

## §5 Runner setup scripts

Two scripts — bash (`setup-runner.sh`) and PowerShell (`setup-runner.ps1`) —
do the same six things:

1. Verify `gh auth status` and detect repo slug.
2. Fetch a registration token via `gh api /repos/${SLUG}/actions/runners/
   registration-token --jq .token`. Fallback if `gh` lacks the scope: print
   the URL `https://github.com/${SLUG}/settings/actions/runners/new` and
   prompt for paste.
3. Download the GitHub Actions runner tarball/zip pinned to
   `${RUNNER_VERSION}` (default `2.317.0`, override via `--runner-version`).
4. At init time, query `https://api.github.com/repos/actions/runner/releases/
   latest` and warn if `tag_name` differs from `${RUNNER_VERSION}`. The user
   can override with `--runner-version <ver>` to silence the warning.
5. Run `./config.sh --url https://github.com/${SLUG} --token ${TOKEN}
   --labels ${RUNNER_LABEL} --unattended --replace`.
6. Prompt: install as service (`./svc.sh install` on Linux/macOS, `New-Service`
   on Windows) — recommended — or run interactively with `./run.sh` /
   `.\run.cmd`.

### Bash skeleton (Linux/macOS) — `setup-runner.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail
RUNNER_VERSION="${RUNNER_VERSION:-2.317.0}"
RUNNER_LABEL="${RUNNER_LABEL:-konsensu}"
SLUG=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

# (1+2) registration token, with browser-paste fallback when gh lacks scope
TOKEN=$(gh api -X POST "/repos/${SLUG}/actions/runners/registration-token" \
          --jq .token 2>/dev/null) || {
  echo "gh CLI lacks 'admin:repo' scope. Visit:"
  echo "  https://github.com/${SLUG}/settings/actions/runners/new"
  read -rp "Paste token: " TOKEN
}

# (3) download runner — asset depends on uname -s / -m (inline detection;
#     no second generated file needed)
mkdir -p "$HOME/actions-runner" && cd "$HOME/actions-runner"
OS=$(uname -s | tr '[:upper:]' '[:lower:]' | sed 's/darwin/osx/')
ARCH=$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')
ASSET="actions-runner-${OS}-${ARCH}-${RUNNER_VERSION}.tar.gz"
curl -fsSLO "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/${ASSET}"
tar xzf "${ASSET}"

# (4) version drift warn (non-blocking)
LATEST=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest \
           | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p')
[ -n "$LATEST" ] && [ "$LATEST" != "$RUNNER_VERSION" ] && \
  echo "WARN: pinned $RUNNER_VERSION; latest is $LATEST"

# (5) register
./config.sh --url "https://github.com/${SLUG}" --token "$TOKEN" \
  --labels "${RUNNER_LABEL}" --unattended --replace

# (6) service vs interactive (prompt; default service)
read -rp "Install as service? [Y/n] " ans
[[ "${ans:-Y}" =~ ^[Yy]$ ]] && sudo ./svc.sh install && sudo ./svc.sh start \
  || echo "Run interactively: cd ~/actions-runner && ./run.sh"
```

### PowerShell skeleton (Windows) — `setup-runner.ps1`

```powershell
$ErrorActionPreference = 'Stop'
$RunnerVersion = $env:RUNNER_VERSION ?? '2.317.0'
$RunnerLabel   = $env:RUNNER_LABEL   ?? 'konsensu'
$Slug = (gh repo view --json nameWithOwner --jq .nameWithOwner).Trim()

# (1+2) token with paste fallback
try { $Token = (gh api -X POST "/repos/$Slug/actions/runners/registration-token" --jq .token).Trim() }
catch {
  Write-Host "gh lacks 'admin:repo' scope. Visit https://github.com/$Slug/settings/actions/runners/new"
  $Token = Read-Host "Paste token"
}

# (3) download + extract
$Root = Join-Path $env:USERPROFILE 'actions-runner'
New-Item -ItemType Directory -Force -Path $Root | Out-Null
Set-Location $Root
Invoke-WebRequest -Uri "https://github.com/actions/runner/releases/download/v$RunnerVersion/actions-runner-win-x64-$RunnerVersion.zip" -OutFile runner.zip
Expand-Archive -Force runner.zip -DestinationPath .

# (4) drift warn
$Latest = (Invoke-RestMethod 'https://api.github.com/repos/actions/runner/releases/latest').tag_name -replace '^v',''
if ($Latest -and $Latest -ne $RunnerVersion) { Write-Warning "pinned $RunnerVersion; latest is $Latest" }

# (5) register
.\config.cmd --url "https://github.com/$Slug" --token $Token --labels $RunnerLabel --unattended --replace

# (6) service vs interactive
$ans = Read-Host 'Install as service? [Y/n]'
if ($ans -eq '' -or $ans -match '^[Yy]$') { .\svc.cmd install; .\svc.cmd start } else { Write-Host "Run: .\run.cmd" }
```

## §6 Security model

### Public-repo gate (Q1)

Detection: `gh repo view --json visibility,nameWithOwner,owner,name,isPrivate`
(JSON parsed in-process — no `--jq` filter because more than one field is
needed: `isPrivate` for the gate decision, `nameWithOwner` for the prompt
display and abort message, `visibility` as a fallback if `isPrivate` is
missing). If the repo is public, abort unless
`--i-understand-public-repo-risk` is passed. Abort message includes the
exact opt-in command and a one-line rationale: any GitHub user can open a
PR on a public repo and trigger code execution on the registered runner.
Mirrors GitHub's official guidance.

### Loop mode escalation (Q2)

`--enable-full-loop` upgrades `permissions.contents` from `read` to
`write` and emits the `SECURITY` comment block in the YAML header. The
mitigation set (dedicated VM, short-lived tokens, ephemeral runners) is
captured in §3 of the adoption README snippet.

### Concurrency on new push (Q3)

Default `queue` (`cancel-in-progress: false`). A konsensu run consumes
real LLM tokens; cancelling mid-run wastes that work. Users can opt into
`cancel` if their PR cadence makes queue depth intolerable.

### PR-merged-mid-review fallback (Q3.5)

When the post-step sees `pr.state` ≠ `OPEN`, it opens a new issue
titled `konsensu post-merge findings for PR #N` with the findings body
and a link to the merged PR. Workflow declares `issues: write` for this.
Without the fallback, findings on closed PRs are silently lost.

### Label gating (Q4)

`--label-gate <name>` adds a job-level `if:` guard. **Noise control, not
security** — any PR author can attach a label to their own PR. For
public-repo security, see Q1.

### `--skip-preflight` never generated (ADR 020)

The generated command line is fixed: `bun run consensus-review.ts --pr
<N> --preset <name> ${LOOP_MODE_FLAGS}`. `${LOOP_MODE_FLAGS}` is empty
or `--enable-autofix --max-rounds 3`; nothing in the placeholder set
expands to `--skip-preflight`. Structural enforcement of ADR 020.

### Token handling (Q5) and version pinning (Q6)

Registration tokens are short-lived (~1h), held in shell variables, never
written to disk. Fallback path documented for GHE / restricted-PAT
adopters where `gh api` returns 403. Runner version pinned to konsensu-CI
validated default; init-time GitHub Releases API check warns on drift but
does not block. Override via `--runner-version` or `RUNNER_VERSION` env.

## §7 Implementation phases

| Phase | Estimate | Scope |
|---|---|---|
| 1. CLI scaffolding | 4–6h | `konsensu init` argv parsing, prompt loop, repo detection (`gh repo view`), abort path for public repo, output-dir resolution. Unit tests for flag parsing and prompt defaulting. |
| 1b. Extend `consensus-review.ts` CLI | 2–3h | Add the four flags the generated workflow calls but `consensus-review.ts` does not yet accept: `--pr <number>` (CI-friendly alternative to the existing `--pr-url <full-url>`; `--pr-url` retained for back-compat and synthesizes the URL from `${{ github.repository }}` when only `--pr` is supplied), `--preset <name>` (overrides `getActivePreset()` for CI determinism), `--enable-autofix` (gates the auto-fix loop), `--max-rounds <n>` (per-invocation override of the ADR 005 default 3-round cap). Without this phase the §4 YAML throws `unknown flag: --pr` on every run, blocking phase 4 e2e validation. |
| 2. Workflow + setup scripts | 3–4h | Template `.github/workflows/konsensu.yml` (§4) and the two runner setup scripts (§5 bash + PowerShell). Snapshot tests of generated YAML for each flag combination. Fallback-token UX tested against a stubbed `gh` returning 403. |
| 3. Security hardening + adoption doc | 2–3h | Public-repo gate end-to-end; full-loop comment block; `--label-gate` template branch; post-merge fallback script (`scripts/post-fallback-issue.ts`); sticky-comment entry-point script (`scripts/post-sticky-comment.ts` — thin wrapper over the existing `lib/sticky-comment.ts`, called by the §4 `if: always()` post-step); README adoption snippet. |
| 4. Live e2e validation | 2–3h | Requires user-side runner registration on a real private repo; cannot be agent-automated. Verify: PR opens → runner picks up → preflight runs → review-only mode posts sticky comment → close PR mid-run → fallback issue opens. |

Total: 13–19h. Phase 4 must be human-driven because it requires the user
to register a real runner against a real repo with real OAuth-authenticated
CLIs on the runner host.

## §8 Open questions deferred to v2

1. **Multi-machine runner pool.** Today: single machine, single label. v2
   could add `--runner-label-pool <names>` and emit `runs-on:
   [self-hosted, konsensu, "${{ matrix.runner }}"]` with a strategy matrix.
   The label set is forward-compatible.
2. **Runner version auto-update.** Today: pin + drift warning at init. v2
   could ship a scheduled workflow that bumps the pin and runs preflight
   smoke against the new version before promoting. Risky to automate;
   warrants its own ADR.
3. **GH App alternative to PAT for cross-repo posting.** Today: workflow
   uses `secrets.GITHUB_TOKEN` plus the user's `gh` CLI scope at init time
   for runner registration. v2 could ship a konsensu GH App with installation
   token minting; eliminates the PAT footgun but adds onboarding friction
   (App install flow). Decide once adoption shows whether cross-repo
   findings posting is a real need.

## §9 Methodology note

This spec is forward-looking; no implementation exists yet. ADR compliance
quotes are literal extracts from the five cited ADRs (003 §Decision, 004
§Decision boundary statement, 005 §Decision opening, 009 §Decision
opening, 020 §Consequences trade-offs). The design decisions in §3–§6
are pre-resolved per the Q&A that produced this spec; the spec records
the answers verbatim and does not re-litigate.

The single empirical-validity hook is phase 4 (live e2e). Until phase 4
runs against a real repo with a real registered runner, no claim of
"konsensu init works" is testable. Per ADR 015, this spec marks itself
hypothesis-shaped on that dimension: the design is committed, the
operational claim is not yet evidenced.

## §10 Revision log

| Version | Date | Changes |
|---|---|---|
| v1.0 | 2026-05-09 | Initial design — pre-implementation. Records the seven Q&A decisions (Q1 public-repo gate, Q2 default review-only, Q3 queue concurrency, Q3.5 post-merge fallback issue, Q4 label-gate noise-only, Q5 token fetch + paste fallback, Q6 version pinning + drift warn) and the four ADR quote alignments (003 / 004 / 009 / 020). |
| v1.0.1 | 2026-05-10 | PR #36 Claude-review fixes: (1) added phase 1b to extend `consensus-review.ts` with `--pr / --preset / --enable-autofix / --max-rounds` so the §4 workflow doesn't throw `unknown flag` on every run; (2) replaced the missing `./detect-platform.sh` call in §5 bash skeleton with inline `uname -s/-m` detection (no second generated file); (3) added `scripts/post-sticky-comment.ts` (thin wrapper over `lib/sticky-comment.ts`) to phase 3 deliverables alongside `scripts/post-fallback-issue.ts`; (4) added ADR 005 (3-round cap + manual escalation) to frontmatter `references:` and to §2 ADR compliance section, since `--enable-full-loop` directly activates the round cap ADR 005 defines. Total estimate updated 11–16h → 13–19h. |
| v1.0.2 | 2026-05-10 | PR #36 second-review Issue 5: corrected platform detection in §5 bash skeleton to handle macOS (`darwin` → `osx`) and ARM Linux (`aarch64` → `arm64`). Substitution table now maps all 4 GitHub Actions runner release targets (linux-x64, linux-arm64, osx-x64, osx-arm64); previous form 404'd on macOS and ARM Linux because the asset filename did not match the published release naming. |
| v1.0.3 | 2026-05-11 | PR #54 Claude-review doc-rot fix: §6 detection command updated from `gh repo view --json isPrivate --jq .isPrivate` (1 field) to `gh repo view --json visibility,nameWithOwner,owner,name,isPrivate` (5 fields, parsed in-process). Reason: the abort message and prompt display need `nameWithOwner`; `visibility` is a fallback when `isPrivate` is absent. Code in `konsensu-init.ts:67-73` already had it right — the spec was stale. |
