# Cloud-runner provisioning — `konsensu init` Phase 2 design

*Date: 2026-05-14. Status: draft, pending implementation.*

> Extends [`2026-05-09-self-hosted-runner-init-design.md`](2026-05-09-self-hosted-runner-init-design.md)
> (Phase 1 / Phase 1b shipped via PRs #54 + #57 on 2026-05-12). Phase 2 introduces
> cloud-runner provisioning via Pulumi TypeScript + cloud-init, addressing
> STATE.md Open Gap #4 and the runner-uptime problem surfaced by JJ_DESK going
> offline mid-session on 2026-05-14 with PR #69 + PR #60 stuck in QUEUED.

## 1. Problem

The current konsensu CI relies on a single self-hosted Windows runner
(`JJ_DESK`, registered org-level in `jjg-projects`). When that desktop is off,
the entire pipeline halts — confirmed during this session: PR #69 and PR #60
both held checks in `QUEUED` for 15+ minutes against an offline runner. This
contradicts the operational expectation set by the migration to self-hosted
runners (PRs `a67ef57`, `3057362`, `d25b205`, `c6a4d7e`, merged 2026-05-11/12),
which traded GitHub-hosted credits for self-hosted control but did not address
uptime.

Three operational needs surfaced during the 2026-05-14 brainstorm:

1. **Runner uptime independent of the dev machine.** CI must execute regardless
   of whether the user's desktop or laptop is powered on.
2. **Mobile/remote dev workflow.** The user wants to develop konsensu (and
   adjacent repos) from a phone or laptop without depending on a specific
   physical machine being on.
3. **`claude-review` GHA control parity restored.** The official Anthropic
   `claude-code-action` workflow is the empirical-validity control for
   konsensu's multi-vendor review. It currently FAILS on every PR because the
   self-hosted migration left `ANTHROPIC_API_KEY` empty (STATE.md Open Gap
   #13). A reliable runner with secrets wired restores the experiment.

A fourth, longer-horizon need was also captured but is **out of scope for this
spec**: konsensu as a product feature ("Track B") — letting any user
bootstrap their own konsensu CI infrastructure with OAuth-inherited
subscriptions to reduce adoption cost. This spec leaves an explicit slot for
that follow-up (§7).

## 2. Locked decisions (from 2026-05-14 brainstorm)

The brainstorming session reached these conclusions before writing this spec
(participants: user + Opus 4.7). Decisions are locked unless this spec is
superseded by a new ADR / spec revision.

1. **Two-VM topology on Oracle Cloud ARM free tier.** One VM is the GitHub
   Actions runner (`jjg-runner-arm-1`); the other is a developer-accessible
   "dev box" (`jjg-devbox-arm-1`) running Claude Code + repo clones, reachable
   via Tailscale + Claude Code Remote Control from the user's phone or laptop.
   Both VMs are Ampere A1 instances (2 OCPU / 12 GB RAM each), summing to the
   4 OCPU / 24 GB RAM Oracle free tier ceiling.
2. **IaC stack: Pulumi (TypeScript) + cloud-init.** Pulumi creates the VMs via
   cloud-specific APIs; cloud-init configures them post-boot (universal
   Linux). Apache-2.0 SDK; state backend is local file or Oracle Object Storage
   bucket (free tier ~10 GB), never Pulumi Cloud SaaS unless the user
   explicitly opts in.
3. **State model: declarative intent + Pulumi reality.**
   `konsensu.config.toml` is the versioned input (provider, region, VM specs,
   secret manifest by name); Pulumi state is the source-of-truth for what
   exists. Drift between the two surfaces in `pulumi preview` and shows in
   diff output during `konsensu init provision plan`.
4. **Auth split: API-key on VM1, OAuth on VM2.**
   - VM1 (runner) holds zero personal credentials; all auth happens via GH
     Actions secrets injected per-job (`ANTHROPIC_API_KEY` for GHA control,
     `OPENROUTER_API_KEY` for konsensu provider dispatch, etc.). Compromise =
     rotatable key abuse, no subscription bleed.
   - VM2 (dev box) holds OAuth tokens for the user's personal Claude Pro,
     Codex (dedicated runner GitHub account, 1-month Copilot free trial), and
     Gemini (dedicated account, free-tier Google AI Studio key). Compromise =
     rate-limit consumption + potential chat history exposure; mitigated by
     Tailscale-only ingress, `ufw` default-deny, `chmod 600` on token files,
     `unattended-upgrades` enabled. No per-device $$ cap exists on subscription
     OAuth — the brainstorm verified this and accepted the rate-limit risk
     class explicitly.
5. **Pluggable provider abstraction; Oracle first.** `infra/providers/`
   directory has one TypeScript module per cloud (`oracle.ts` shipped in v1;
   `hetzner.ts` is a documented stub for the next adopter to fill). YAGNI on
   day-0 multi-cloud — the abstraction earns its keep when the second
   provider lands.
6. **HCL exporter deferred to follow-up issue (Track B).**
   `konsensu init export --to=hcl` will emit OpenTofu-compatible HCL from the
   Pulumi program for adopters who prefer HCL. The follow-up issue is a
   candidate for konsensu's own meta-dogfood (autofix dispatch / remote jury /
   sleep-mode merge) — see §8.
7. **TDD throughout.** Tests written before implementation, every section.
   The implementation plan (downstream artifact, produced by
   `superpowers:writing-plans` skill) enforces red-green-refactor cadence per
   task.

## 3. Topology

```
                          ┌─────────────────┐
                          │  GitHub Actions │
                          │  Job Queue      │
                          └────────┬────────┘
                                   │ poll
                  ┌────────────────┴───────────────┐
                  │                                │
            ┌─────▼──────┐                   ┌─────▼─────┐
            │    VM1     │                   │    VM2    │
            │  Runner    │                   │  Dev box  │
            │ jjg-runner │                   │ jjg-devbox│
            │ -arm-1     │                   │ -arm-1    │
            │ Ampere A1  │                   │ Ampere A1 │
            │ 2 OCPU     │                   │ 2 OCPU    │
            │ 12GB RAM   │                   │ 12GB RAM  │
            │            │                   │           │
            │ Tools:     │                   │ Tools:    │
            │ - actions  │                   │ - claude  │
            │   -runner  │                   │   CLI*    │
            │ - bun      │                   │ - codex   │
            │ - node 22  │                   │   CLI*    │
            │ - gh CLI   │                   │ - gemini  │
            │ - jq       │                   │   CLI*    │
            │ - ufw      │                   │ - Claude  │
            │            │                   │   Code +  │
            │ Secrets:   │                   │   Remote  │
            │ GH org-    │                   │   Control │
            │ level via  │                   │ - repo    │
            │ env per    │                   │   clones  │
            │ workflow   │                   │           │
            │            │                   │ OAuth ✓   │
            │ No OAuth   │                   │ (locked   │
            │            │                   │  down)    │
            └─────┬──────┘                   └─────┬─────┘
                  │                                │
                  └───────── Tailscale mesh ───────┘
                            (ingress: VPN only)
                                   │
                              ┌────▼─────┐
                              │  Phone / │
                              │  Laptop  │
                              │ (user)   │
                              │ Tailscale│
                              │ client   │
                              └──────────┘

  * via OAuth `/login` — dedicated runner accounts for codex/gemini,
    user's personal Claude Pro for claude
```

### 3.1 Auth matrix

|                  | VM1 (runner)                              | VM2 (dev box)                                      |
|------------------|-------------------------------------------|----------------------------------------------------|
| claude           | ❌ — workflows use `ANTHROPIC_API_KEY` GH secret (rotatable, capped) | ✅ OAuth, user's personal Claude Pro              |
| codex            | ❌                                        | ✅ OAuth, dedicated `konsensu-runner` GitHub account (Copilot 1-mo free trial) |
| gemini           | ❌                                        | ✅ OAuth, dedicated Google account (Gemini free tier API key + gcloud auth) |
| OpenRouter       | ✅ GH org secret, account credit-capped   | ✅ same key, opt-in                                |
| Actions runner   | ✅ registered org-level (`jjg-projects`)  | n/a                                                |
| Tailscale        | ✅ ingress :22 only via tailnet           | ✅ ingress :22 + Claude Code Remote via tailnet    |

### 3.2 Free → paid preset flipping on VM1 (v0 requirement)

VM1 ships with **both** preset templates installed and ready, even though the
default workflow path uses only the free-tier preset:

- **Default preset** — `kuroboto_zero_cost` (or whatever the konsensu
  zero-cost preset is named at provision time). Free OpenRouter aliases
  (Eastern lineages + Gemini-Flash-free where available). $0 marginal per
  run. Used by every default workflow trigger.
- **Paid preset template** — provisioned in the same `lineages.json` /
  preset config layer; activated by changing the `active` preset value or by
  passing `--preset=<paid_name>` to `consensus-review.ts` from a workflow.
  Uses the same `OPENROUTER_API_KEY` GH secret already wired for the free
  preset; the distinction is model selection (paid claude/gpt/gemini IDs
  reachable via OpenRouter).

**Why this is v0, not v1**: three use cases need the paid template
*accessible without re-provisioning*:

1. **High-stakes PR review** — manual workflow_dispatch with `preset=paid`
   input on PRs where the user wants Western frontier participation, not
   just Eastern free.
2. **Verdict V2 default-flip replication** (STATE.md Open Gap #2) — N>1
   replication study needs paid Western lineages to cover the comparison
   matrix without bouncing between local-dev and cloud-runner.
3. **Future fine-tuned arbiter ("model IP") comparison runs** — when the H2
   model exists, baseline runs against paid Opus 4.7 + Gemini 1.5 Pro + GPT-4
   need to be reproducible from the same runner.

Implementation expectation (informs the plan, not gating this spec):

- `infra/cloud-init/runner-vm.user-data.yml.tmpl` installs both preset
  configurations under `~/.konsensu/presets/` on VM1 (or wherever konsensu
  reads them — implementation detail).
- Workflow YAML examples in `infra/workflows-examples/` show both: default
  (free preset, every PR) and `paid-comparison.yml` (workflow_dispatch,
  paid preset, manual trigger). The "easy access" requirement = changing
  preset is one workflow input, never a re-provision.
- `konsensu.config.toml` `[provision.presets]` block declares both names
  (see §5.1) so provisioning audit is explicit.
- Cost guardrail: `OPENROUTER_API_KEY` has a hard credit cap set in the
  OpenRouter dashboard before the paid preset is ever exercised. Default
  cap recommendation in `infra/secrets/README.md`: $5 / month, raisable.

### 3.3 Security posture

VM1 hardening:
- SSH key auth only; password auth disabled.
- `ufw` default-deny inbound, allow outbound 443 (cloud APIs) + 22 from tailnet IP range.
- `unattended-upgrades` enabled for security patches.
- `fail2ban` on SSH (cheap insurance).
- No public services; no `:443` ingress; no public DNS A record for VM IP.
- Runner secrets land in process env only; no `~/.bashrc` exports; no
  persistent credential files except actions-runner's `.credentials` (managed
  by GH).

VM2 hardening (more permissive — must support OAuth):
- Same as VM1, plus:
- OAuth token files (`~/.config/claude/`, `~/.config/codex/`, `~/.config/gcloud/`)
  owned by a single non-root user, `chmod 600`.
- Claude Code Remote Control listener bound to tailnet interface only (not
  `0.0.0.0`).
- Periodic credential rotation reminder: user re-runs `claude /login` etc.
  every 90 days (manual; document in `infra/secrets/README.md`).

## 4. CLI surface

The provisioning lives under `konsensu init provision`, extending the Phase 1
CLI structure (PR #54 + PR #57).

```
konsensu init provision <action> [--flags]
```

### 4.1 Actions

| Action      | Description                                                   |
|-------------|---------------------------------------------------------------|
| `plan`      | `pulumi preview` — show diff against current Pulumi state.    |
| `apply`     | `pulumi up` — create or update resources to match config.     |
| `destroy`   | `pulumi destroy` — tear down all provisioned resources.       |
| `status`    | Print summary of current state (VMs, IPs, runner registration). |
| `export`    | `--to=hcl` (deferred) — emit equivalent OpenTofu HCL.         |

### 4.2 Flags

- `--config=<path>` — default `./konsensu.config.toml`.
- `--provider=<name>` — override config (e.g., `--provider=oracle`).
- `--vm-count=<n>` — override config (1 minimal | 2 split).
- `--interactive` — prompt-driven flow even when config exists.
- `--secrets-from=<env|file|interactive>` — default `interactive` for `apply`,
  `env` for CI re-runs.
- `--rollback-on-error` — auto-`pulumi destroy --target=<failed-resource>` on
  partial apply failure.
- `--yes` — non-interactive confirmation skip (for CI / automation).

### 4.3 Interactive flow (`konsensu init provision` with no action)

If `konsensu.config.toml` does not exist, prompt:

1. **Provider** (`oracle` default; `hetzner` listed as stub-only).
2. **Region** — default per provider (`us-ashburn-1` for Oracle = always-free
   tier region).
3. **VM count** — `1` (minimal: runner only) or `2` (split: runner + dev box).
   Recommend `2`.
4. **Runner labels** — default `["self-hosted","linux","arm64","konsensu","runner"]`.
5. **Tailscale required?** — default `true`. If `true`, prompt for tailnet
   name + reusable auth-key (paste from `login.tailscale.com/admin/settings/keys`).
6. **Secrets manifest** — prompt for which named secrets are required vs
   optional. Defaults:
   - Required: `TAILSCALE_AUTHKEY`, `GH_RUNNER_TOKEN`, `OPENROUTER_API_KEY`.
   - Optional: `ANTHROPIC_API_KEY` (enables claude-review GHA control on the
     runner).
7. **Write `konsensu.config.toml`** — show pretty-printed file, ask to confirm.
8. **Prompt for secret values** (never written to config.toml; passed to
   Pulumi via env or `pulumi config set --secret`).
9. **`pulumi up`** via Automation API.
10. **Print summary**: VM IPs, Tailscale node names, runner registration
    status, secret manifest applied.

If `konsensu.config.toml` exists, default action is `plan` (show diff). Apply
requires explicit `provision apply`.

## 5. File layout

```
konsensu/
├── konsensu.config.toml             # USER INTENT — versioned (no secrets)
├── infra/
│   ├── package.json                  # Pulumi TS deps (@pulumi/pulumi, @pulumi/oci, etc.)
│   ├── tsconfig.json
│   ├── Pulumi.yaml                   # Pulumi project metadata
│   ├── index.ts                      # entry: reads config.toml, dispatches to provider
│   ├── providers/
│   │   ├── oracle.ts                 # Phase 2.0 — Ampere A1 + Tailscale + ufw
│   │   ├── hetzner.ts                # stub (throws "not implemented" with adopter pointer)
│   │   └── shared.ts                 # cloud-agnostic helpers (cloud-init render, label merge)
│   ├── cloud-init/
│   │   ├── runner-vm.user-data.yml.tmpl     # VM1 post-boot config
│   │   └── devbox-vm.user-data.yml.tmpl     # VM2 post-boot config
│   └── secrets/
│       └── README.md                 # secret manifest convention; names only, never values
├── lib/
│   └── cli/
│       └── provision.ts              # CLI command dispatch (`konsensu init provision`)
└── test/
    └── infra/
        ├── oracle.test.ts            # unit tests via @pulumi/pulumi/runtime/mocks
        ├── cli-provision.test.ts     # CLI surface tests
        └── cloud-init.test.ts        # template render tests (idempotent, lint-checked)
```

### 5.1 `konsensu.config.toml` schema

```toml
[provision]
provider = "oracle"            # "oracle" | "hetzner" (stub) | ...
region = "us-ashburn-1"        # provider-specific

[provision.vms.runner]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted", "linux", "arm64", "konsensu", "runner"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"  # provider image OCID/label

[provision.vms.devbox]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted", "linux", "arm64", "konsensu", "devbox"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"
claude_code_remote = true                     # enables CC Remote Control listener

[provision.networking]
tailscale_required = true
ufw_default_deny = true
ssh_only_from_tailnet = true

[provision.secrets]
# Names only — actual values prompted at apply time or read from env.
required = ["TAILSCALE_AUTHKEY", "GH_RUNNER_TOKEN", "OPENROUTER_API_KEY"]
optional = ["ANTHROPIC_API_KEY"]

[provision.presets]
# Both presets installed on VM1 at cloud-init time; flipping between them is
# a workflow input change, not a re-provision (see §3.2).
default = "kuroboto_zero_cost"        # free-only; every default workflow run
paid_template = "cloud_paid_v1"       # paid OpenRouter models; opt-in via
                                      # workflow_dispatch or --preset flag
# Hard credit cap recommended on OPENROUTER_API_KEY before paid is exercised;
# default $5/month, raisable. Documented in infra/secrets/README.md.
```

Schema validation via Zod at CLI parse time. Errors print which field is
malformed and why.

## 6. Bootstrap flow and error handling

### 6.1 Happy path

1. **Preflight** (`konsensu init provision plan` or `apply`):
   - `pulumi --version` succeeds (else suggest `curl -fsSL https://get.pulumi.com | sh`).
   - `bun --version` matches `engines.bun` in `infra/package.json`.
   - `tailscale --version` if `tailscale_required = true`.
   - `oci --version` (Oracle CLI) if `provider = "oracle"` — used for image
     OCID lookup.
2. **Parse + validate** `konsensu.config.toml` via Zod. Print field-level
   errors on failure; exit non-zero.
3. **Resolve secrets**:
   - `--secrets-from=interactive` (default for human use): prompt for each
     required secret; mask input; never write to file.
   - `--secrets-from=env`: read from `$KONSENSU_TAILSCALE_AUTHKEY`,
     `$KONSENSU_GH_RUNNER_TOKEN`, etc. Missing required secret = exit
     non-zero before any cloud call.
   - `--secrets-from=file`: read from `~/.konsensu/secrets.json` (chmod 600
     enforced).
4. **Pulumi Automation API**: programmatic invocation of `up` / `preview` /
   `destroy` from `lib/cli/provision.ts`. Output streams to stdout via Pulumi's
   event handler; CLI converts events into a human summary.
5. **Post-apply**: print summary block (VMs created/updated/unchanged, public
   + Tailscale IPs, runner registration confirmation via `gh api`, secret
   manifest applied, **preset templates installed on VM1** — list both
   `default` and `paid_template` paths so the user knows the paid flip is
   reachable without re-provision).

### 6.2 Error handling

- **Preflight failure**: print remediation hint + exit `1`.
- **Schema validation failure**: print Zod error path + value + expected; exit
  `2`.
- **Cloud API failure during apply** (rate limit, auth, quota): print Pulumi's
  error verbatim + suggested fix; exit `3`. If `--rollback-on-error`, call
  `pulumi destroy --target=<failed-urn>` for any partially-created resources.
- **Runner registration failure** (GH PAT scope insufficient): exit `4`, print
  the exact scopes the PAT needs (`admin:org`, `repo`).
- **Re-run safety**: idempotent. `pulumi up` recognises existing resources via
  state; only the diff applies.

### 6.3 State drift

If a resource is mutated outside Pulumi (manual SSH edit, Oracle Console
change), `pulumi preview` shows the drift. `konsensu init provision plan`
surfaces it before the user re-applies. No automated drift correction —
explicit `provision apply` is always required.

## 7. Out of scope (Track B placeholder)

This spec scopes Track A only: provisioning **konsensu's own** runner +
dev-box infrastructure. The following are noted and deferred:

1. **`konsensu init export --to=hcl`** — emit OpenTofu HCL from Pulumi program
   so adopters who prefer HCL aren't locked out. Tracked as a follow-up issue
   (§8). Candidate for autofix-jury-sleep meta-dogfood test.
2. **Subscription-inheritance bootstrap for adopters** — `konsensu init` flag
   that walks a *user's own* runner through `claude /login`, `codex auth`,
   `gemini auth gcloud` on their cloud VM, with documented security tradeoff.
   This is the "leverages your Claude Pro / Copilot / Gemini Adv subscriptions
   you already pay for" adoption hook surfaced during the 2026-05-14
   brainstorm. Requires its own ADR on the OAuth-on-cloud security model.
3. **Multi-tenant runner pool for the `jjg-projects` org** — per
   `project_org_wide_ci_konsensu_track`, gated on falsifier validation
   independently of this spec.
4. **Future fine-tuned arbiter ("model IP") inference host** — when the H2
   proprietary fine-tuned arbiter materialises (ADR 002 Temporal scope reserves
   this for v2+), it needs a GPU host. Oracle ARM free tier is CPU-only;
   options are paid GPU VPS, Replicate, RunPod, etc. Out of scope until the
   fine-tuned model exists.

## 8. Implementation phasing

This spec produces an implementation plan via the `superpowers:writing-plans`
skill. Anticipated phasing:

| Phase  | Surface                                                            | Estimated effort |
|--------|--------------------------------------------------------------------|------------------|
| 2.0.1  | Spec doc + this file committed                                     | Done with this commit |
| 2.0.2  | `infra/` scaffolding (Pulumi project, package.json, tsconfig)      | Small |
| 2.0.3  | `oracle.ts` provider — VM1 only (runner), Tailscale, ufw            | Medium |
| 2.0.4  | `cloud-init/runner-vm.user-data.yml.tmpl` — actions-runner registration + both preset templates installed (§3.2) + `infra/workflows-examples/paid-comparison.yml` | Medium |
| 2.0.5  | `lib/cli/provision.ts` — `plan` + `apply` actions                  | Medium |
| 2.0.6  | Tests (TDD: write first per task)                                  | Throughout phases |
| 2.0.7  | First real provision: VM1 only, JJ_DESK can stay registered too    | Small wallclock, validates loop |
| 2.0.8  | Decommission JJ_DESK from org runner list once VM1 is stable       | Small |
| 2.0.9  | `oracle.ts` extended — VM2 (dev box), Claude Code Remote, OAuth   | Medium-large |
| 2.0.10 | `cloud-init/devbox-vm.user-data.yml.tmpl`                          | Medium |
| 2.0.11 | First real dev-box provision: SSH via Tailscale, run `claude /login` manually | Small wallclock |
| 2.0.12 | `status` + `destroy` actions                                       | Small |
| 2.0.13 | STATE.md update (Open Gap #4 partially resolved); ADR if needed   | Small |

## 9. Testing strategy (TDD mandate)

Per the 2026-05-14 brainstorm conclusion, every implementation task in the
downstream plan writes its test first and fails it before writing
implementation. This applies to:

- **Pulumi program logic** — `@pulumi/pulumi/runtime/mocks` for unit tests on
  resource shapes, label propagation, secret references. Fast (in-memory),
  zero cloud calls.
- **CLI surface** — `bun test` invocations of `provision plan` / `apply`
  against mocked Pulumi runtime; assert stdout schema + exit codes.
- **Cloud-init templates** — render with synthetic inputs, validate against
  cloud-init's `cloud-init schema` linter via subprocess; assert idempotency
  (re-render with same inputs = byte-identical output).
- **End-to-end** (manual gate, `KONSENSU_PROVISION_E2E=1`) — actually creates
  real Oracle resources, asserts via Oracle SDK that resources exist with
  expected shape, then destroys. Costs $0 on free tier but takes ~5 minutes
  and pollutes the Oracle account. Run before each release that touches
  `infra/`.

Lint hooks:
- `tsc --noEmit` on `infra/`.
- `bunx pulumi preview --diff` in CI on every PR that touches `infra/`
  (informational; does not gate merge).

## 10. Observability

Per ADR 018 (diagnostics-as-IP) the provisioning surface emits telemetry:

- `runs/provision-<timestamp>/telemetry.jsonl` — OTel-shaped spans per
  Pulumi operation (parse-config, preflight, pulumi-preview, pulumi-up,
  runner-register, summary). Spans include cloud, region, vm_count,
  duration_ms, outcome.
- `runs/provision-<timestamp>/pulumi-events.jsonl` — raw Pulumi event stream
  for postmortem.
- `runs/provision-<timestamp>/cloud-init-render.yml` — rendered cloud-init
  (sanitised: secrets replaced with placeholder names) for audit.

## 11. Open questions (to be resolved during implementation, not gating this spec)

1. **State backend for Pulumi state**: local file (default) or Oracle Object
   Storage bucket? Recommendation: start local file (zero setup); move to
   Oracle bucket when a second user / runner pool requires shared state.
2. **`gh` PAT scope**: minimum scopes needed for runner registration in
   `jjg-projects` org. To be confirmed against GitHub's docs during 2.0.4
   implementation.
3. **Oracle image OCID stability**: Oracle rotates image OCIDs per region.
   Provider module should fetch the latest Ubuntu 24.04 aarch64 image OCID at
   plan time, not hardcode. Implementation detail.
4. **Tailscale ACL** for the new tailnet nodes — should the user's existing
   tailnet be reused or a new one created? Recommendation: reuse existing,
   add ACL tag `tag:konsensu-runner` and `tag:konsensu-devbox` to differentiate.
5. **Decommission window for JJ_DESK** — overlap period where both JJ_DESK
   and VM1 are registered, vs cutover at apply. Recommendation: overlap for
   one week to confirm VM1 picks up jobs reliably.

## 12. Related docs

- [`2026-05-09-self-hosted-runner-init-design.md`](2026-05-09-self-hosted-runner-init-design.md) — parent spec; Phase 1 / 1b shipped.
- ADR 002 — free-first default; this spec's $0 marginal cost commitment.
- ADR 004 + ADR 014 — compose-don't-compete; konsensu owns runner provisioning IP, doesn't reimplement Octopus.
- ADR 018 — diagnostics-as-IP; telemetry requirements above.
- STATE.md Open Gap #4 — partially resolved by this spec's Phase 2.0 surface;
  fully resolved when 2.0.13 lands.
- STATE.md Open Gap #13 — addressed by 2.0.6 wiring `ANTHROPIC_API_KEY` GH
  secret into the runner, restoring claude-review control.

## 13. Update history

### 2026-05-14 (late afternoon) — Host pivot to Hetzner CAX21; two-VM Oracle topology suspended

**Trigger:** §2.1 ("Two-VM topology on Oracle Cloud ARM free tier") executed via PRs #71–88 reached `pulumi up` 2026-05-14 evening. Oracle A1 capacity in `sa-saopaulo-1` returned `500-Out-of-host-capacity` on every attempt (24-attempt retry loop with exponential backoff, 0 successes). The 5 OCI network resources were created and live in Pulumi state; the Instance creation was structurally impossible from outside.

**Refinement scope (host choice only; rest of spec authoritative):**

- §2.1 (two-VM Oracle topology) → **suspended for v1**. Reactivated whenever Oracle GRU A1 capacity is detected as available.
- §2.2 (Pulumi + cloud-init IaC) → **unchanged**. The Hetzner pivot reuses the same IaC pattern via `infra/providers/hetzner.ts` (shipped PR #86 same day).
- §2.3 (declarative intent + Pulumi reality state model) → **unchanged**.
- §2.4 (auth split: API-key on VM1, OAuth on VM2) → **collapsed for v1**. Single VM hosts all modules; OAuth and API-key both load via Bitwarden on the same machine. Risk class accepted: subscription-quota bleed is rate-limited rather than dollar-billed. v2 may re-split if telemetry justifies it.
- §2.5 (pluggable provider abstraction) → **vindicated**. `infra/providers/hetzner.ts` slot was the day-0 stub mentioned in this §; the pivot proved the abstraction pays off when a second provider lands sooner than expected.
- Track B framework (HCL exporter, §7) → **unchanged**. The exporter is provider-agnostic.

**Replacement spec:** `docs/specs/2026-05-14-runner-host-platform-design.md` (filed same date, late afternoon BRT). Captures (a) Hetzner CAX21 €6.49/mo as v1 host (4 vCPU / 8 GB — sized for the 5-module workload), (b) module-based platform architecture (5 active + 1 prepared) replacing the two-VM split, (c) cost-model policy delegated to ADR 002 §Update history 2026-05-14 rather than a new ADR.

**Why this is suspension, not supersession:** the spec's IaC pattern, Pulumi-state-as-source-of-truth, provider abstraction, two-VM future option (if workload contention emerges), and Track B exporter all remain authoritative. Only the **host choice** for v1 is rolled. Migration back to Oracle is a single `pulumi destroy --target=hetzner` + provider swap when capacity returns.

**Reversibility cost:** low. Hetzner bills hourly. `pulumi destroy` stops billing within the next hour. konsensu code is unaffected (the host pivot is infra-level only).
