---
spec: runner-host-platform-design
version: v1.0
status: design (no implementation yet)
date: 2026-05-14
references:
  - docs/adr/002-free-first-as-default-tier.md (extended via §Update history)
  - docs/adr/003-no-daemon-thin-cli.md
  - docs/adr/004-octopus-as-runtime.md
  - docs/adr/008-private-repo-fork-public-later.md
  - docs/adr/017-accountability-primitives-first-class.md
  - docs/adr/018-diagnostics-as-ip-instrumentation-first.md
  - docs/specs/2026-05-09-self-hosted-runner-init-design.md
  - docs/specs/2026-05-14-cloud-runner-provisioning-design.md
    (host choice superseded; rest authoritative)
empirical_sources:
  - Oracle A1 capacity GRU 2026-05-14: 24-attempt retry loop with exponential
    backoff in `sa-saopaulo-1`, 0 successes against `500-Out-of-host-capacity`.
    5 network resources created in Pulumi state; Instance creation impossible
    from outside.
  - https://developers.openai.com/codex/pricing fetched 2026-05-14 via
    WebFetch — confirms Codex CLI is included in ChatGPT Free / Go ($8) /
    Plus ($20) / Pro 5x ($100) / Pro 20x ($200) / Business / Enterprise
    plans. Plus tier: 15-80 GPT-5.5 msgs per 5h rolling window.
  - https://claude.com/pricing fetched 2026-05-14 via WebFetch — confirms
    Claude Code is included in Pro ($17-20/mo) and Max ($100+/mo) plans.
  - https://github.com/features/copilot/plans fetched 2026-05-14 via
    WebFetch — confirms Free tier (50 premium req + 2000 completions/mo),
    Pro $10/mo, Pro+ $39/mo.
  - https://ai.google.dev/pricing fetched 2026-05-14 via WebFetch —
    confirms AI Studio free tier; no Gemini subscription-CLI auth as of
    2026-05.
  - GH Actions free quota exhausted 2026-05-12 (workflow comments in
    `.github/workflows/ci.yml` line 11, `claude-code-review.yml` line 25,
    `claude.yml` line 20: "migrated off GitHub-hosted runners after GitHub
    Actions billing hit limits 2026-05-12").
---

# Runner host + platform design (v1.0)

## §0 Context

Host-decision rationale, retry-loop evidence, and "host choice rolled, IaC
pattern preserved" framing live in the parent spec's §13 Update history
(`2026-05-14-cloud-runner-provisioning-design.md`). Cost-model policy
lives in ADR 002 §Update history 2026-05-14. The selected host is
**Hetzner CAX21 (`fsn1`), ~€6.49/mo, Ubuntu 24.04 LTS aarch64** (4 vCPU
ARM / 8 GB / 80 GB NVMe — sized for the 5-module workload).

This spec is **not** the host decision doc — it scopes the platform-level
artifacts that ride on top:

- §3 Module architecture (5 active + 1 prepared)
- §4 `kuroboto_subscription_max` preset
- §5 `no-metered-llm-imports` lint test
- §6 7-PR migration plan
- §7 Test plan

### §0.1 Alternatives considered (host)

Recorded here because parent §13 only narrates the Oracle→Hetzner pivot,
not the full rejection set:

| Option | Why rejected for v1 |
|---|---|
| Wait for Oracle GRU A1 capacity | Indefinite. 24 attempts × ~15min = 0 successes. |
| Second Oracle tenancy in non-BR home region | Multi-account risk + duplicated BW + ADR rationalization burden. |
| GCP e2-micro free | Shared 0.25 vCPU + 1 GB. Cannot run 5-way fan-out. |
| AWS/Azure/GCP paid equivalent | 4-12× cost vs Hetzner for same shape. |
| Local Pi/dev hardware + Tailscale | $0 perpetual but ~2-3h setup. User declined. |
| GH Actions hosted ubuntu-latest | 2,000 min/mo cap exhausted 2026-05-12 (root cause of migration). |

Pre-deploy cleanup of the Oracle stack (`pulumi destroy` of 5 network
resources, kill leftover retry loops) is in the impl plan (Task 5), not
here.

## §3 Module architecture

Five active modules + one prepared-but-disabled. Each has its own systemd
unit (or cron entry), log directory, and secret namespace. Workloads are
isolated at the **process** level, not the **VM** level — v2 may split
across multiple VMs without code changes, only systemd unit relocation.

| Module | Purpose | Trigger | Output |
|---|---|---|---|
| **A** | konsensu review loop | GH workflow webhook | PR review comments, JSONL findings |
| **C** | ADR 018 diagnostics probes | systemd timer, daily 06:00 UTC | `/var/log/konsensu/probes/YYYY-MM-DD.jsonl` |
| **D** | telemetry collector | systemd service, HTTP `:8443` (Tailscale-only ingress) | append-only NDJSON to `/var/log/konsensu/telemetry/YYYY-MM.ndjson` |
| **E** | Tailscale mesh hub | `tailscaled` systemd unit | mesh node + optional exit-node |
| **H** | org-level GH Actions runner | `actions-runner/run.sh` systemd unit | processes `runs-on: [self-hosted, linux, arm64]` jobs from any `jjg-projects/*` repo |
| **F** | Ollama backend (prepared, disabled) | binary installed, unit disabled | `OLLAMA_ENDPOINT=tailscale` → dispatches to user's dev box |

**CLIs installed:** `claude`, `codex`, `gemini`, `opencode`, `gh-copilot`,
`bun`, `tailscale`, `oci`, `pulumi`, `gh`, `jq`, `ollama` (binary only).

**Secrets via Bitwarden** (existing items reused):
- `konsensu/anthropic-oauth` (Claude subscription)
- `konsensu/openai-codex` (ChatGPT Plus subscription, post-trial)
- `konsensu/gemini` (AI Studio free key)
- `konsensu/openrouter` (free-tier API)
- `konsensu/tailscale` (mesh authkey)
- `konsensu/ssh-runner` (SSH backup)
- `konsensu/hetzner` (API token — **new item to create**)

## §4 Preset: `kuroboto_subscription_max`

New file `config/presets/kuroboto_subscription_max.json`. 10 entries,
9 distinct lineage families (per ADR 006), $0 marginal cost above the
subscriptions the user already pays for IDE/CLI use personal.

| # | Entry | Lineage | Auth class |
|---|---|---|---|
| 1 | `claude:opus-4-7` | anthropic | subscription-CLI |
| 2 | `claude:sonnet-4-6` | anthropic | (same OAuth) |
| 3 | `codex:gpt-5-5` | openai | subscription-CLI |
| 4 | `gemini:gemini-2.5-flash` | google | free-tier API |
| 5 | `copilot:default` | github-copilot | subscription-CLI (Free tier) |
| 6 | `openrouter:free_llama_70b` | meta-llama | free-tier API |
| 7 | `openrouter:free_qwen_72b` | alibaba-qwen | free-tier API |
| 8 | `openrouter:free_deepseek_v3` | deepseek | free-tier API |
| 9 | `openrouter:free_glm_air` | zhipu-glm | free-tier API |
| 10 | `openrouter:free_minimax` | minimax | free-tier API |

Schema follows existing `cloud_free_only.json` shape:
`_lineages_distinct_count: 9`, each entry has `id`/`role`/`rationale`/
`_overage_behavior`. Loaded by existing `lib/preset-resolver.ts` —
no code changes needed.

## §5 Lint test: `no-metered-llm-imports`

New file `test/no-metered-llm-imports.test.ts`. Enforces the cost-model
policy from ADR 002 §Update history 2026-05-14: `@anthropic-ai/sdk` and
`openai` SDK imports are forbidden in `lib/`, `scripts/`, root `*.ts`.

Allowed paths for LLM calls:
- CLI subprocess (`Bun.spawn(["claude", ...])` etc.) — subscription
- HTTP fetch to OpenRouter / free-tier API endpoint
- `import type` from the SDKs (compile-time only, no runtime cost)

Implementation pattern (the trick is multi-line `import type {...} from "X"`
must NOT false-positive — the regex below walks backwards from each `from
"X"` match to find the enclosing `import` keyword and checks its `type`
modifier):

```ts
import { test, expect } from "bun:test";

const FORBIDDEN_PACKAGES = [
  "@anthropic-ai/sdk",
  "@anthropic-ai/bedrock-sdk",
  "@anthropic-ai/vertex-sdk",
  "openai",
  "@openai/agents",
] as const;

const SCAN_GLOBS = ["lib/**/*.ts", "scripts/**/*.ts", "*.ts"] as const;

function isRuntimeImport(content: string, fromIndex: number): boolean {
  // Walk backward from the `from "X"` match to find the enclosing `import`.
  // Limit lookback to 2000 chars (any well-formed import statement fits).
  const lookback = content.slice(Math.max(0, fromIndex - 2000), fromIndex);
  const lastImportIdx = lookback.lastIndexOf("import");
  if (lastImportIdx === -1) return false;
  const importChunk = lookback.slice(lastImportIdx);
  // If `import type` (with optional whitespace incl. newlines), it's a
  // type-only import — compiles away, no runtime cost.
  if (/^import\s+type\b/m.test(importChunk)) return false;
  return true;
}

test("no metered LLM SDK runtime imports", async () => {
  const offenders: Array<{ file: string; pkg: string; kind: string }> = [];
  for (const pattern of SCAN_GLOBS) {
    for await (const file of new Bun.Glob(pattern).scan(".")) {
      const content = await Bun.file(file).text();
      for (const pkg of FORBIDDEN_PACKAGES) {
        const esc = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // 1. Static `from "<pkg>"` — runtime unless preceded by `import type`
        const fromRe = new RegExp(`from\\s+["']${esc}["']`, "g");
        for (const m of content.matchAll(fromRe)) {
          if (isRuntimeImport(content, m.index!)) {
            offenders.push({ file, pkg, kind: "from" });
          }
        }
        // 2. `require("<pkg>")` — always runtime
        const reqRe = new RegExp(`require\\(\\s*["']${esc}["']\\s*\\)`);
        if (reqRe.test(content)) offenders.push({ file, pkg, kind: "require" });
        // 3. `await import("<pkg>")` / dynamic import — always runtime
        const dynRe = new RegExp(`import\\s*\\(\\s*["']${esc}["']\\s*\\)`);
        if (dynRe.test(content)) offenders.push({ file, pkg, kind: "dynamic" });
      }
    }
  }
  expect(
    offenders,
    `Metered LLM SDKs forbidden. Use CLI subprocess or OpenRouter HTTP. See ADR 002 §Update history 2026-05-14. Offenders: ${JSON.stringify(offenders, null, 2)}`,
  ).toEqual([]);
});
```

Coverage matrix verified by hand against test fixtures:

| Pattern | Detected? |
|---|:---:|
| `import { Anthropic } from "@anthropic-ai/sdk";` | ✅ yes |
| `import type { Anthropic } from "@anthropic-ai/sdk";` | ❌ no (correct — type-only) |
| `import type {\n  Anthropic,\n} from "@anthropic-ai/sdk";` (multi-line) | ❌ no (correct — type-only) |
| `const sdk = require("@anthropic-ai/sdk");` | ✅ yes |
| `const sdk = await import("@anthropic-ai/sdk");` | ✅ yes |
| `import "openai/shims/node";` (side-effect) | ❌ no (no `from` clause; side-effect imports of side packages unlikely in our use case; if needed, add a §Allowlist) |

Verified empirically: zero matches against current `main` (all dispatchers
already use CLI subprocess — see `lib/dispatch-claude.ts`, `lib/dispatch-codex.ts`,
`lib/dispatch-gemini.ts`).

## §6 Migration plan (7 PRs)

Each PR is independently review-able and revertable. PR 1 (this doc) is
intentionally narrow — the lint test was originally bundled but split out
to PR 2 so reviewers can evaluate the doc + ADR amendment without a code
diff in the same review.

1. **PR 1** — ADR 002 §Update history (cost-model policy) + this spec +
   §13 Update history on `2026-05-14-cloud-runner-provisioning-design.md`.
   *(Status: in this commit, branch `docs/runner-host-platform-spec`.)*
2. **PR 2** — `test/no-metered-llm-imports.test.ts` (enforcement layer for
   the policy added in PR 1). Verified zero-match against current main.
3. **PR 3** — `config/presets/kuroboto_subscription_max.json`.
4. **PR 4** — Hetzner cloud-init extensions: install `claude-code`,
   `codex`, `gemini-cli`, `opencode`, `gh copilot` extension, `ollama`
   binary (service disabled).
5. **PR 5** — systemd units for Modules C, D in `infra/systemd/` (Module E
   is handled by `tailscaled` package, Module H by `actions-runner` already
   in cloud-init, Module A invoked job-by-job).
6. **PR 6** — workflow `runs-on` migration: `claude-code-review.yml`,
   `claude.yml` → `[self-hosted, linux, arm64]`. `ci.yml` stays on Windows.
7. **PR 7** — README "Cost model" section linking to ADR 002 + this spec.

**Pre-deploy clean-up** (manual, ~10min before PR 3):
```bash
pkill -f deploy-runner-retry
cd ~/work/konsensu/infra && pulumi destroy --yes && cd ..
mv deploy-bg.log runs/ 2>/dev/null || rm -f deploy-bg.log
```

**Hetzner provision** (after PR 3 merges):
1. Create BW item `konsensu/hetzner` with field `key` = Hetzner API token.
2. Edit `konsensu.config.toml`: `provider = "hetzner"` + `[provision.hetzner]` block.
3. `export BW_SESSION="$(bw unlock --raw)" && ./scripts/deploy-runner.sh`.
4. Expected: `Server` + `Firewall` Pulumi resources in ~30s.

**Rollback** (if anything misbehaves):
- `pulumi destroy` in `infra/` — Hetzner bills hourly, stops within next hour.
- Revert workflow `runs-on` PRs — falls back to existing Windows JJ_DESK.

## §7 Test plan

| Test | Type | Asserts |
|---|---|---|
| `no-metered-llm-imports.test.ts` | static | Cost-model policy enforced |
| `preset-kuroboto-subscription-max.test.ts` | integration | Preset loads; providers map to dispatchers |
| `hetzner-cloud-init.test.ts` | unit | cloud-init YAML parses + declares all CLIs |
| `module-systemd-units.test.ts` | unit | Each `.service` valid syntax + correct deps |
| Live e2e (manual, post-PR5) | manual | Open test PR; verify `claude-code-review.yml` runs to completion on Hetzner runner |

## §8 Open follow-ups

- **OpenCode credit ($20)** routing — whether `dispatch-opencode.ts` should
  use the cloud endpoint when credit available. Separate issue.
- **Token refresh automation** — Anthropic OAuth + ChatGPT auth + GH
  Copilot auth all have TTLs. v1 expects manual refresh via cron-emitted
  alerts; v2 may automate.
- **Module D query interface** — v1 is append-only NDJSON. v2 likely adds
  SQLite + read API once data accrues.
- **Migration back to Oracle** if A1 capacity returns in GRU — IaC is
  provider-portable per `2026-05-14-cloud-runner-provisioning-design.md` §3.5.

---

## Update history

- 2026-05-14 (draft v1.0): captured after Oracle A1 GRU capacity exhaustion
  + GH Actions 2k min/mo cap exhausted. Supersedes the Oracle-only host
  choice from `2026-05-14-cloud-runner-provisioning-design.md`; rest of
  that spec (Pulumi + cloud-init pattern, two-VM future option, Track B
  framework) remains authoritative. Cost-model policy delegated to
  ADR 002 §Update history rather than a new ADR.
- 2026-05-14 (trim): collapsed §0 Goal + §1 Non-goals + §2 Host decision +
  §2.2 destroyed/suspended into a 12-line §0 Context that points to parent
  spec §13 for the pivot rationale. Kept the alternatives table as §0.1
  (parent §13 narrates the pivot but doesn't enumerate rejected options).
  §3-§8 unchanged. Reason: parent §13 already documents the Hetzner pivot
  in full; duplicating it here added ~48 lines of overlap. Section
  numbering preserved so impl-plan cross-refs (`§3.2`, `§4`, `§5`, `§6`)
  remain valid.
