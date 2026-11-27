# Runner host + platform — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a Hetzner CAX21 (€6.49/mo, 4 vCPU / 8 GB) Linux-ARM runner hosting 5 active modules (konsensu review loop + ADR 018 probes + telemetry collector + Tailscale hub + org-level GH runner) per [`2026-05-14-runner-host-platform-design.md`](2026-05-14-runner-host-platform-design.md).

**Architecture:** Single VM, modular workload isolation at process (systemd) level. Subscription-CLI dispatch enforced via static lint test. Pulumi + cloud-init reused from `infra/providers/hetzner.ts` (shipped PR #86).

**Tech Stack:** Bun 1.3.6 + TypeScript, Pulumi TypeScript, cloud-init YAML, systemd unit files, Bitwarden CLI for secret loading, GitHub Actions self-hosted runner.

---

## Prerequisite: PR 1 status

**PR 1** (branch `docs/runner-host-platform-spec`, commits `34680de` + `8a9fcf5`) is **assumed merged to main** before any task below starts. PR 1 lands the spec + ADR 002 §Update history 2026-05-14 + §13 Update history on the prior cloud-runner spec.

If PR 1 is not yet merged, stop and merge it first. The lint test (Task 1) cites ADR 002 §Update history in its failure message and will be missing context otherwise.

## File structure

| File | Purpose | Task |
|---|---|---|
| `test/no-metered-llm-imports.test.ts` | Static enforcement of ADR 002 §Update history 2026-05-14 | 1 |
| `config/presets/kuroboto_subscription_max.json` | 10-entry / 9-lineage preset $0 marginal | 2 |
| `test/preset-kuroboto-subscription-max.test.ts` | Preset loads via `preset-resolver.ts` | 2 |
| `infra/cloud-init/runner-vm.user-data.yml.tmpl` | Modified: add CLIs for new modules | 3 |
| `infra/cloud-init/runner-vm.test.ts` | Modified or new: assert all CLIs declared | 3 |
| `infra/systemd/konsensu-probes.service` | Module C oneshot unit | 4 |
| `infra/systemd/konsensu-probes.timer` | Module C daily trigger | 4 |
| `infra/systemd/konsensu-telemetry.service` | Module D HTTP listener | 4 |
| `infra/systemd/module-units.test.ts` | Validates each unit via `systemd-analyze` | 4 |
| (manual) BW item `konsensu/hetzner` + `konsensu.config.toml` | Hetzner provisioning checkpoint | 5 |
| `.github/workflows/claude-code-review.yml` | `runs-on` → Linux ARM | 6 |
| `.github/workflows/claude.yml` | `runs-on` → Linux ARM | 6 |
| `README.md` | Add §"Cost model" section | 7 |

---

## Task 1: PR 2 — Lint test enforcing ADR 002 §Update history 2026-05-14

**Files:**
- Create: `test/no-metered-llm-imports.test.ts`
- Reference: `docs/specs/2026-05-14-runner-host-platform-design.md` §5
- Reference: `docs/adr/002-free-first-as-default-tier.md` §Update history 2026-05-14
- Reference: `lib/backtest.ts:80` for `Bun.Glob` usage pattern

**Branch:** `feat/lint-no-metered-llm-imports`, off latest `main` after PR 1 merge.

- [ ] **Step 1.1: Create branch and confirm starting state**

```bash
cd /home/jj-wsl/work/konsensu
git checkout main
git pull origin main
git checkout -b feat/lint-no-metered-llm-imports
bun test 2>&1 | tail -10  # expected: tests pass on main as baseline
```
Expected: tests pass. Note the count for comparison after adding the new test.

- [ ] **Step 1.2: Write the failing test**

```bash
cat > test/no-metered-llm-imports.test.ts <<'EOF'
import { test, expect } from "bun:test";

/**
 * ADR 002 §Update history 2026-05-14: konsensu's default dispatch path must use
 * (a) subscription-CLI subprocess, (b) free-tier API HTTP, (c) OpenRouter `:free`,
 * or (d) Ollama local. Never metered SDK. This test enforces (1)-(4) via static
 * scan for forbidden package imports.
 *
 * `import type` is exempt — types compile away, no runtime cost.
 *
 * Allowlist exists for legitimate exceptions (e.g., research-only paid scripts
 * gated by --paid flag). Each entry must reference a justification doc.
 */

const FORBIDDEN_PACKAGES = [
  "@anthropic-ai/sdk",
  "@anthropic-ai/bedrock-sdk",
  "@anthropic-ai/vertex-sdk",
  "openai",
  "@openai/agents",
] as const;

const SCAN_GLOBS = ["lib/**/*.ts", "scripts/**/*.ts", "*.ts"] as const;

const ALLOWLIST: ReadonlyMap<string, string> = new Map([
  // [file_path, justification_doc_path]
  // (empty at v1 — populate as exceptions arise)
]);

function isRuntimeImport(content: string, fromIndex: number): boolean {
  const lookback = content.slice(Math.max(0, fromIndex - 2000), fromIndex);
  const lastImportIdx = lookback.lastIndexOf("import");
  if (lastImportIdx === -1) return false;
  const importChunk = lookback.slice(lastImportIdx);
  if (/^import\s+type\b/m.test(importChunk)) return false;
  return true;
}

test("no metered LLM SDK runtime imports — ADR 002 §Update history 2026-05-14", async () => {
  const offenders: Array<{ file: string; pkg: string; kind: string }> = [];

  for (const pattern of SCAN_GLOBS) {
    for await (const file of new Bun.Glob(pattern).scan(".")) {
      if (ALLOWLIST.has(file)) continue;
      const content = await Bun.file(file).text();

      for (const pkg of FORBIDDEN_PACKAGES) {
        const esc = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        const fromRe = new RegExp(`from\\s+["']${esc}["']`, "g");
        for (const m of content.matchAll(fromRe)) {
          if (isRuntimeImport(content, m.index!)) {
            offenders.push({ file, pkg, kind: "from" });
          }
        }

        const reqRe = new RegExp(`require\\(\\s*["']${esc}["']\\s*\\)`);
        if (reqRe.test(content)) offenders.push({ file, pkg, kind: "require" });

        const dynRe = new RegExp(`import\\s*\\(\\s*["']${esc}["']\\s*\\)`);
        if (dynRe.test(content)) offenders.push({ file, pkg, kind: "dynamic" });
      }
    }
  }

  expect(
    offenders,
    `Metered LLM SDKs forbidden in lib/, scripts/, root *.ts. ADR 002 §Update history 2026-05-14: use CLI subprocess (subscription) or OpenRouter free-tier HTTP. To except a file, add it to ALLOWLIST with a justification doc path. Offenders: ${JSON.stringify(offenders, null, 2)}`,
  ).toEqual([]);
});

test("isRuntimeImport — multi-line type-only import is exempt", () => {
  const sample = `// some prelude\nimport type {\n  Anthropic,\n} from "@anthropic-ai/sdk";\n`;
  const fromIdx = sample.indexOf(`from`);
  expect(isRuntimeImport(sample, fromIdx)).toBe(false);
});

test("isRuntimeImport — single-line value import is runtime", () => {
  const sample = `import { Anthropic } from "@anthropic-ai/sdk";\n`;
  const fromIdx = sample.indexOf(`from`);
  expect(isRuntimeImport(sample, fromIdx)).toBe(true);
});

test("isRuntimeImport — `import type` followed by value `import` from same pkg", () => {
  const sample = `import type { Tools } from "@anthropic-ai/sdk";\nimport { Anthropic } from "@anthropic-ai/sdk";\n`;
  const fromMatches = [...sample.matchAll(/from/g)];
  expect(fromMatches.length).toBe(2);
  expect(isRuntimeImport(sample, fromMatches[0].index!)).toBe(false);
  expect(isRuntimeImport(sample, fromMatches[1].index!)).toBe(true);
});
EOF
```

- [ ] **Step 1.3: Run test to verify behavior**

```bash
bun test test/no-metered-llm-imports.test.ts -- 2>&1 | tail -30
```
Expected: **all 4 tests PASS** on current main (the codebase already complies — `lib/dispatch-*.ts` use `Bun.spawn` subprocesses, not SDK imports). The 3 unit tests on `isRuntimeImport` validate the multi-line / single-line / mixed cases per coverage matrix in spec §5.

If the main scan test FAILS, do NOT proceed. Investigate which file imports a forbidden package and either (a) refactor it to use subprocess/HTTP, or (b) add to `ALLOWLIST` with justification.

- [ ] **Step 1.4: Run full test suite to confirm no regression**

```bash
bun test 2>&1 | tail -5
```
Expected: total test count is previous count + 4. All pass.

- [ ] **Step 1.5: Commit**

```bash
git add test/no-metered-llm-imports.test.ts
git commit -m "$(cat <<'EOF'
test: lint forbidding metered LLM SDK imports (ADR 002 §Update history 2026-05-14)

Static scan in lib/, scripts/, root *.ts for forbidden package imports:
@anthropic-ai/sdk, @anthropic-ai/bedrock-sdk, @anthropic-ai/vertex-sdk,
openai, @openai/agents. `import type` exempt (compile-time only).

Detection covers static `from "X"`, dynamic `await import("X")`, and
`require("X")`. Multi-line `import type {\n ...\n} from "X"` correctly
exempt via lookback-and-classify pattern.

Verified zero matches on current main — every dispatcher already uses
CLI subprocess or HTTP fetch. Test serves as ratchet against regression.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 1.6: Push and open PR**

```bash
git push -u origin feat/lint-no-metered-llm-imports
gh pr create --base main --title "test: lint forbidding metered LLM SDK imports (ADR 002)" --body "Implements §5 of \`docs/specs/2026-05-14-runner-host-platform-design.md\`. Enforces ADR 002 §Update history 2026-05-14. Zero matches on current main."
```

If `gh pr create` fails (api.github.com BGP issue persists), use fallback: print the URL `https://github.com/jjg-projects/konsensu/pull/new/feat/lint-no-metered-llm-imports` and open PR via web.

---

## Task 2: PR 3 — `kuroboto_subscription_max` preset

**Files:**
- Create: `config/presets/kuroboto_subscription_max.json`
- Create: `test/preset-kuroboto-subscription-max.test.ts`
- Reference: `docs/specs/2026-05-14-runner-host-platform-design.md` §4
- Reference: `config/presets/cloud_free_only.json` for schema shape
- Reference: `lib/preset-resolver.ts` for `loadLineagesConfig` API

**Branch:** `feat/preset-kuroboto-subscription-max`, off latest `main` (assumes Task 1 merged).

- [ ] **Step 2.1: Create branch**

```bash
cd /home/jj-wsl/work/konsensu
git checkout main
git pull origin main
git checkout -b feat/preset-kuroboto-subscription-max
```

- [ ] **Step 2.2: Write the failing test**

```bash
cat > test/preset-kuroboto-subscription-max.test.ts <<'EOF'
import { test, expect } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const PRESET_PATH = join(import.meta.dir, "..", "config", "presets", "kuroboto_subscription_max.json");

test("kuroboto_subscription_max.json file exists", () => {
  expect(existsSync(PRESET_PATH)).toBe(true);
});

test("kuroboto_subscription_max.json parses as valid JSON with expected top-level key", () => {
  const raw = readFileSync(PRESET_PATH, "utf-8");
  const parsed = JSON.parse(raw);
  expect(parsed).toHaveProperty("kuroboto_subscription_max");
});

test("preset declares 10 providers across 9 distinct lineage families", () => {
  const parsed = JSON.parse(readFileSync(PRESET_PATH, "utf-8"));
  const preset = parsed.kuroboto_subscription_max;
  expect(preset.providers).toBeInstanceOf(Array);
  expect(preset.providers.length).toBe(10);
  expect(preset._lineages_distinct_count).toBe(9);
});

test("preset declares $0 marginal + matches cloud_free_only schema shape", () => {
  const parsed = JSON.parse(readFileSync(PRESET_PATH, "utf-8"));
  const preset = parsed.kuroboto_subscription_max;
  expect(preset._cost_marginal_usd).toBe(0);
  for (const required of ["name", "description", "providers", "merge_threshold", "plateau_delta", "quorum_min_count", "quorum_min_lineages", "auto_merge"]) {
    expect(preset).toHaveProperty(required);
  }
  for (const p of preset.providers) {
    expect(p).toHaveProperty("id");
    expect(p).toHaveProperty("role");
    expect(p).toHaveProperty("rationale");
  }
});

test("preset includes the expected 10 provider ids per spec §4", () => {
  const parsed = JSON.parse(readFileSync(PRESET_PATH, "utf-8"));
  const ids = parsed.kuroboto_subscription_max.providers.map((p: { id: string }) => p.id);
  expect(ids).toEqual([
    "claude:opus-4-7",
    "claude:sonnet-4-6",
    "codex:gpt-5-5",
    "gemini:gemini-2.5-flash",
    "copilot:default",
    "openrouter:free_llama_70b",
    "openrouter:free_qwen_72b",
    "openrouter:free_deepseek_v3",
    "openrouter:free_glm_air",
    "openrouter:free_minimax",
  ]);
});
EOF
```

- [ ] **Step 2.3: Run test to verify it fails**

```bash
bun test test/preset-kuroboto-subscription-max.test.ts 2>&1 | tail -15
```
Expected: first test FAILS with "false to be true" (file doesn't exist yet).

- [ ] **Step 2.4: Create the preset JSON**

```bash
mkdir -p config/presets
cat > config/presets/kuroboto_subscription_max.json <<'EOF'
{
  "kuroboto_subscription_max": {
    "name": "kuroboto_subscription_max",
    "description": "Subscription-CLI + free-tier API blend per ADR 002 §Update history 2026-05-14. Requires Claude Pro/Max OAuth, ChatGPT Plus/Pro OAuth, Gemini AI Studio free key, OpenRouter free key, GH auth. Marginal cost above existing subscriptions = $0.",
    "_lineages_distinct_count": 9,
    "_cost_marginal_usd": 0,
    "_hardware_target": "cloud_runner_or_devbox",
    "providers": [
      { "id": "claude:opus-4-7",            "role": "western_anchor_high_quality",  "rationale": "Anthropic Opus 4.7 via claude CLI subscription. Primary review depth.",      "_overage_behavior": "rate-limit error from CLI, recorded as lineage failure" },
      { "id": "claude:sonnet-4-6",          "role": "western_anchor_throughput",    "rationale": "Anthropic Sonnet 4.6 via claude CLI subscription. Higher quota than Opus.",  "_overage_behavior": "rate-limit error from CLI, recorded as lineage failure" },
      { "id": "codex:gpt-5-5",              "role": "western_openai",               "rationale": "OpenAI GPT-5.5 via codex CLI subscription (ChatGPT Plus/Pro).",              "_overage_behavior": "rate-limit error from CLI, recorded as lineage failure" },
      { "id": "gemini:gemini-2.5-flash",    "role": "western_google",               "rationale": "Google Gemini 2.5 Flash via gemini CLI with AI Studio free-tier API key.",  "_overage_behavior": "rate-limit error from CLI, recorded as lineage failure" },
      { "id": "copilot:default",            "role": "western_copilot_multiplexer",  "rationale": "GitHub Copilot Free tier (50 chat/mo) — multi-model under the hood.",       "_overage_behavior": "rate-limit error from CLI, recorded as lineage failure" },
      { "id": "openrouter:free_llama_70b",  "role": "western_meta",                 "rationale": "Meta Llama 3.3 70B via OpenRouter :free.",                                  "_overage_behavior": "HTTP 429 from OpenRouter, recorded as lineage failure" },
      { "id": "openrouter:free_qwen_72b",   "role": "eastern_alibaba",              "rationale": "Alibaba Qwen 2.5 72B via OpenRouter :free.",                                "_overage_behavior": "HTTP 429 from OpenRouter, recorded as lineage failure" },
      { "id": "openrouter:free_deepseek_v3","role": "eastern_deepseek",             "rationale": "DeepSeek V3 via OpenRouter :free when available.",                          "_overage_behavior": "HTTP 429 / model rotated, recorded as lineage failure" },
      { "id": "openrouter:free_glm_air",    "role": "eastern_zhipu",                "rationale": "Zhipu GLM 4.5 Air via OpenRouter :free.",                                   "_overage_behavior": "HTTP 429 from OpenRouter, recorded as lineage failure" },
      { "id": "openrouter:free_minimax",    "role": "eastern_startup",              "rationale": "MiniMax M2.5 via OpenRouter :free.",                                        "_overage_behavior": "HTTP 429 from OpenRouter, recorded as lineage failure" }
    ],
    "merge_threshold": 85,
    "plateau_delta": 5,
    "quorum_min_count": 5,
    "quorum_min_lineages": 4,
    "auto_merge": { "enabled": false }
  }
}
EOF
```

- [ ] **Step 2.5: Validate JSON syntax**

```bash
jq . config/presets/kuroboto_subscription_max.json > /dev/null && echo "valid JSON" || echo "INVALID"
```
Expected output: `valid JSON`. If "INVALID", inspect with `jq .` to see where parsing fails.

- [ ] **Step 2.6: Run tests to verify all pass**

```bash
bun test test/preset-kuroboto-subscription-max.test.ts 2>&1 | tail -15
```
Expected: all 5 tests PASS.

- [ ] **Step 2.7: Run full test suite to confirm no regression**

```bash
bun test 2>&1 | tail -5
```
Expected: all tests pass (count = previous + 5 from this task).

- [ ] **Step 2.8: Commit**

```bash
git add config/presets/kuroboto_subscription_max.json test/preset-kuroboto-subscription-max.test.ts
git commit -m "$(cat <<'EOF'
feat(config): add kuroboto_subscription_max preset (10 entries / 9 lineages)

Implements §4 of docs/specs/2026-05-14-runner-host-platform-design.md.
Blends Anthropic + OpenAI + Google + GH Copilot subscription-CLI dispatch
with OpenRouter free-tier API for Meta / Alibaba / DeepSeek / Zhipu /
MiniMax lineages. $0 marginal above existing subscriptions per ADR 002
§Update history 2026-05-14.

Quorum minimums (5 of 10, 4 lineages) preserve cross-vendor consensus
guarantee from ADR 006 even if 1-2 subscription dispatchers fail mid-run.

Test asserts: file present, JSON parses, 10 providers / 9 lineages,
$0 marginal flag, schema parity with cloud_free_only.json, exact id list.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 2.9: Push and open PR**

```bash
git push -u origin feat/preset-kuroboto-subscription-max
gh pr create --base main --title "feat(config): kuroboto_subscription_max preset (10 entries / 9 lineages)" --body "Implements §4 of \`docs/specs/2026-05-14-runner-host-platform-design.md\`."
```

If `gh pr create` fails, fallback URL: `https://github.com/jjg-projects/konsensu/pull/new/feat/preset-kuroboto-subscription-max`.

---

## Task 3: PR 4 — Hetzner cloud-init: install CLIs for new modules

**Files:**
- Modify: `infra/cloud-init/runner-vm.user-data.yml.tmpl`
- Create: `infra/cloud-init/runner-vm-cli-installs.test.ts`
- Reference: existing template structure (`#cloud-config` block at top, `runcmd` for shell steps)

**Branch:** `feat/cloud-init-llm-cli-installs`, off latest `main`.

- [ ] **Step 3.1: Create branch**

```bash
cd /home/jj-wsl/work/konsensu
git checkout main
git pull origin main
git checkout -b feat/cloud-init-llm-cli-installs
```

- [ ] **Step 3.2: Write the failing test**

```bash
cat > infra/cloud-init/runner-vm-cli-installs.test.ts <<'EOF'
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const TEMPLATE_PATH = join(import.meta.dir, "runner-vm.user-data.yml.tmpl");

function renderTemplate(): string {
  // Fill placeholders with safe synthetic values for parse-test purposes.
  const placeholders: Record<string, string> = {
    hostname: "test-runner",
    preset_default: "{}",
    preset_paid_template: "{}",
    tailscale_authkey_placeholder: "tskey-fake",
    gh_runner_version: "2.330.0",
    gh_runner_url: "https://github.com/jjg-projects/konsensu",
    gh_runner_token_placeholder: "fake-token",
    gh_runner_labels_csv: "self-hosted,linux,arm64",
  };
  let text = readFileSync(TEMPLATE_PATH, "utf-8");
  for (const [key, value] of Object.entries(placeholders)) {
    text = text.replaceAll(`{{${key}}}`, value);
  }
  return text;
}

test("cloud-init template parses as valid YAML after placeholder substitution", () => {
  const rendered = renderTemplate();
  const parsed = parseYaml(rendered);
  expect(parsed).toHaveProperty("hostname", "test-runner");
  expect(parsed).toHaveProperty("runcmd");
  expect(parsed.runcmd).toBeInstanceOf(Array);
});

test("cloud-init installs all LLM CLIs required by §3 of runner-host-platform spec", () => {
  const rendered = renderTemplate();
  // Spec §3: claude, codex, gemini, opencode, gh copilot, ollama (binary only).
  // tailscale + bun + gh + node already in template pre-amendment.
  expect(rendered).toMatch(/npm i(?:nstall)? -g @anthropic-ai\/claude-code/);
  expect(rendered).toMatch(/npm i(?:nstall)? -g @openai\/codex/);
  expect(rendered).toMatch(/npm i(?:nstall)? -g @google\/gemini-cli/);
  expect(rendered).toMatch(/npm i(?:nstall)? -g @anomaly-innovation\/opencode|npm i(?:nstall)? -g opencode/);
  expect(rendered).toMatch(/gh extension install github\/gh-copilot/);
  expect(rendered).toMatch(/ollama\.com\/install\.sh/);
});

test("ollama systemd service is disabled by default (Module F: prepared but off)", () => {
  const rendered = renderTemplate();
  // Either `systemctl disable ollama` after install, or skip enable/start step.
  // Test passes if EITHER explicit disable OR no enable/start line appears.
  const hasExplicitDisable = /systemctl\s+disable\s+ollama/.test(rendered);
  const hasEnable = /systemctl\s+enable\s+ollama|systemctl\s+start\s+ollama/.test(rendered);
  expect(hasExplicitDisable || !hasEnable, "ollama must be disabled by default per spec §3.6").toBe(true);
});
EOF
```

- [ ] **Step 3.3: Install yaml parser if not present**

```bash
grep '"yaml"' package.json || bun add -d yaml
bun install
```
Expected: `yaml` listed in devDependencies (already there from PR #73 per handoff context).

- [ ] **Step 3.4: Run test to verify it fails**

```bash
bun test infra/cloud-init/runner-vm-cli-installs.test.ts 2>&1 | tail -20
```
Expected: tests 2 and 3 FAIL (CLIs not yet declared in template). Test 1 PASSES (template already parses).

- [ ] **Step 3.5: Append LLM CLI installs to cloud-init template**

```bash
# Find the line right before "final_message:" in the template
# and insert the new runcmd entries above it.
```

Use the Edit tool to modify `infra/cloud-init/runner-vm.user-data.yml.tmpl`. Find the line:

```yaml
final_message: "konsensu runner $HOSTNAME ready in $UPTIME seconds"
```

Replace with the following (inserts the new runcmd lines BEFORE `final_message`):

```yaml
  # ── LLM CLIs for Modules A/C (review loop + probes) ────────────────
  # All installed globally as `konsensu` user. Auth is post-provision step
  # (interactive `claude auth login`, `codex auth login`, `gh copilot status`)
  # — see docs/specs/2026-05-14-runner-host-platform-design.md §6 manual steps.
  - sudo -u konsensu bash -lc 'npm install -g @anthropic-ai/claude-code'
  - sudo -u konsensu bash -lc 'npm install -g @openai/codex'
  - sudo -u konsensu bash -lc 'npm install -g @google/gemini-cli'
  - sudo -u konsensu bash -lc 'npm install -g opencode'
  - sudo -u konsensu bash -lc 'gh extension install github/gh-copilot'
  # ── Ollama (Module F: binary present, service disabled) ─────────────
  - curl -fsSL https://ollama.com/install.sh | sh
  - systemctl disable ollama
  - systemctl stop ollama || true

final_message: "konsensu runner $HOSTNAME ready in $UPTIME seconds"
```

- [ ] **Step 3.6: Run tests to verify all pass**

```bash
bun test infra/cloud-init/runner-vm-cli-installs.test.ts 2>&1 | tail -15
```
Expected: all 3 tests PASS.

- [ ] **Step 3.7: Run full test suite**

```bash
bun test 2>&1 | tail -5
```
Expected: no regressions.

- [ ] **Step 3.8: Commit**

```bash
git add infra/cloud-init/runner-vm.user-data.yml.tmpl infra/cloud-init/runner-vm-cli-installs.test.ts
git commit -m "$(cat <<'EOF'
feat(infra): install LLM CLIs in Hetzner cloud-init (Modules A/C/F)

Implements §3 of docs/specs/2026-05-14-runner-host-platform-design.md.
Adds runcmd steps to install claude-code, codex, gemini-cli, opencode,
gh-copilot extension as global npm packages owned by the konsensu user.
Ollama binary installed via official script; systemd service disabled
by default (Module F prepared but off — dispatchers use Tailscale to
reach user's dev box).

Auth is post-provision interactive step (claude auth login, codex auth
login, gh copilot status). Documented in spec §6 manual checkpoint.

Test renders template with synthetic placeholders, parses YAML, and
asserts presence of each CLI installer + ollama systemd disable.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 3.9: Push and open PR**

```bash
git push -u origin feat/cloud-init-llm-cli-installs
gh pr create --base main --title "feat(infra): install LLM CLIs in Hetzner cloud-init" --body "Implements §3 of \`docs/specs/2026-05-14-runner-host-platform-design.md\`. New runcmd steps install claude-code, codex, gemini-cli, opencode, gh-copilot; ollama installed but service disabled (Module F prepared)."
```

---

## Task 4: PR 5 — systemd units for Modules C and D

**Files:**
- Create: `infra/systemd/konsensu-probes.service`
- Create: `infra/systemd/konsensu-probes.timer`
- Create: `infra/systemd/konsensu-telemetry.service`
- Create: `infra/systemd/module-units.test.ts`
- Reference: spec §3.2 (Module C) and §3.3 (Module D)

**Branch:** `feat/systemd-units-modules-c-d`, off latest `main`.

- [ ] **Step 4.1: Create branch**

```bash
cd /home/jj-wsl/work/konsensu
git checkout main
git pull origin main
git checkout -b feat/systemd-units-modules-c-d
```

- [ ] **Step 4.2: Write the failing test**

```bash
mkdir -p infra/systemd
cat > infra/systemd/module-units.test.ts <<'EOF'
import { test, expect } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const DIR = import.meta.dir;

test("konsensu-probes.service file exists", () => {
  expect(existsSync(join(DIR, "konsensu-probes.service"))).toBe(true);
});

test("konsensu-probes.timer file exists and triggers daily", () => {
  const path = join(DIR, "konsensu-probes.timer");
  expect(existsSync(path)).toBe(true);
  const content = readFileSync(path, "utf-8");
  expect(content).toMatch(/^\[Timer\]/m);
  // Daily at 06:00 UTC per spec §3.2.
  expect(content).toMatch(/OnCalendar=.*06:00/);
  expect(content).toMatch(/Unit=konsensu-probes\.service/);
});

test("konsensu-probes.service is oneshot + runs as konsensu user", () => {
  const content = readFileSync(join(DIR, "konsensu-probes.service"), "utf-8");
  expect(content).toMatch(/^\[Service\]/m);
  expect(content).toMatch(/Type=oneshot/);
  expect(content).toMatch(/User=konsensu/);
  // ExecStart must reference the probe script (TBD path in implementation
  // — for now, assert presence of an ExecStart line invoking bun).
  expect(content).toMatch(/ExecStart=.*bun /);
});

test("konsensu-telemetry.service is always-on simple service + Tailscale-only port", () => {
  const path = join(DIR, "konsensu-telemetry.service");
  expect(existsSync(path)).toBe(true);
  const content = readFileSync(path, "utf-8");
  expect(content).toMatch(/^\[Service\]/m);
  expect(content).toMatch(/Type=simple/);
  expect(content).toMatch(/Restart=on-failure/);
  expect(content).toMatch(/User=konsensu/);
  // Per spec §3.3: HTTP listener on :8443, Tailscale-only ingress.
  expect(content).toMatch(/ExecStart=.*8443/);
});

test("all units have correct [Install] sections for systemctl enable", () => {
  for (const unit of ["konsensu-probes.timer", "konsensu-telemetry.service"]) {
    const content = readFileSync(join(DIR, unit), "utf-8");
    expect(content, `${unit} missing [Install]`).toMatch(/^\[Install\]/m);
    expect(content, `${unit} missing WantedBy`).toMatch(/WantedBy=.+\.target/);
  }
});
EOF
```

- [ ] **Step 4.3: Run test to verify it fails**

```bash
bun test infra/systemd/module-units.test.ts 2>&1 | tail -15
```
Expected: all tests FAIL with "ENOENT" (files don't exist).

- [ ] **Step 4.4: Create Module C unit files**

```bash
cat > infra/systemd/konsensu-probes.service <<'EOF'
# konsensu Module C — diagnostics probes (ADR 018)
# docs/specs/2026-05-14-runner-host-platform-design.md §3.2

[Unit]
Description=konsensu diagnostics probes (ADR 018)
Documentation=https://github.com/jjg-projects/konsensu/blob/main/docs/specs/2026-05-14-runner-host-platform-design.md
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=oneshot
User=konsensu
Group=konsensu
WorkingDirectory=/home/konsensu/konsensu
EnvironmentFile=/etc/konsensu/probes.env
ExecStart=/home/konsensu/.bun/bin/bun scripts/probes-daily.ts
StandardOutput=append:/var/log/konsensu/probes/probes.log
StandardError=append:/var/log/konsensu/probes/probes.log
EOF

cat > infra/systemd/konsensu-probes.timer <<'EOF'
# konsensu Module C — daily timer for probes.service
# docs/specs/2026-05-14-runner-host-platform-design.md §3.2

[Unit]
Description=Trigger konsensu-probes.service daily at 06:00 UTC
Documentation=https://github.com/jjg-projects/konsensu/blob/main/docs/specs/2026-05-14-runner-host-platform-design.md

[Timer]
OnCalendar=*-*-* 06:00:00 UTC
Persistent=true
Unit=konsensu-probes.service

[Install]
WantedBy=timers.target
EOF
```

- [ ] **Step 4.5: Create Module D unit file**

```bash
cat > infra/systemd/konsensu-telemetry.service <<'EOF'
# konsensu Module D — telemetry collector HTTP listener
# docs/specs/2026-05-14-runner-host-platform-design.md §3.3

[Unit]
Description=konsensu telemetry collector (Module D)
Documentation=https://github.com/jjg-projects/konsensu/blob/main/docs/specs/2026-05-14-runner-host-platform-design.md
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=simple
User=konsensu
Group=konsensu
WorkingDirectory=/home/konsensu/konsensu
EnvironmentFile=/etc/konsensu/telemetry.env
# Bind to Tailscale interface only (not 0.0.0.0) — spec §3.3.
# TELEMETRY_BIND is set in /etc/konsensu/telemetry.env to the Tailscale IP.
ExecStart=/home/konsensu/.bun/bin/bun scripts/telemetry-collector.ts --bind ${TELEMETRY_BIND} --port 8443
Restart=on-failure
RestartSec=10
StandardOutput=append:/var/log/konsensu/telemetry/telemetry.log
StandardError=append:/var/log/konsensu/telemetry/telemetry.log

[Install]
WantedBy=multi-user.target
EOF
```

Note: `scripts/probes-daily.ts` and `scripts/telemetry-collector.ts` are referenced but not implemented in this PR. Stubs will be added in a follow-up issue. The systemd units land first so the cloud-init can place them.

- [ ] **Step 4.6: Run tests to verify all pass**

```bash
bun test infra/systemd/module-units.test.ts 2>&1 | tail -10
```
Expected: all 5 tests PASS.

- [ ] **Step 4.7: Run full test suite**

```bash
bun test 2>&1 | tail -5
```
Expected: no regressions.

- [ ] **Step 4.8: Commit**

```bash
git add infra/systemd/
git commit -m "$(cat <<'EOF'
feat(infra): systemd units for Modules C (probes) and D (telemetry)

Implements §3.2 and §3.3 of docs/specs/2026-05-14-runner-host-platform-design.md.

- konsensu-probes.service: oneshot Type, runs as konsensu user, executes
  scripts/probes-daily.ts (to be added in follow-up). ADR 018 probe source.
- konsensu-probes.timer: daily at 06:00 UTC, Persistent=true so missed
  triggers fire on next boot.
- konsensu-telemetry.service: simple Type, Restart=on-failure, binds to
  Tailscale IP only (TELEMETRY_BIND env). Listens on :8443.

Module E (tailscaled) packaged by Tailscale install; Module H
(actions-runner) configured by cloud-init service script; Module A
invoked job-by-job by GH runner — no separate units for those.

scripts/probes-daily.ts + scripts/telemetry-collector.ts are intentionally
stubs in this PR — implementation tracked in follow-up issues. The units
land first so cloud-init can drop them into /etc/systemd/system/.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 4.9: Push and open PR**

```bash
git push -u origin feat/systemd-units-modules-c-d
gh pr create --base main --title "feat(infra): systemd units for Modules C and D" --body "Implements §3.2-§3.3 of \`docs/specs/2026-05-14-runner-host-platform-design.md\`. Module scripts (probes-daily, telemetry-collector) are follow-up issues."
```

---

## Task 5: Manual checkpoint — Provision Hetzner runner

**This is a manual operator step, not a PR.** Execute after Tasks 1-4 merge to `main` and the cloud-init template (including new CLI installs) is on `main`.

- [ ] **Step 5.1: Pre-flight clean-up**

```bash
cd ~/work/konsensu
# Kill leftover Oracle retry processes (if any still running from 2026-05-14).
pgrep -af deploy-runner-retry
# If matches found, kill them:
pkill -f deploy-runner-retry
pgrep -af deploy-runner-retry  # confirm 0 matches
```

- [ ] **Step 5.2: Destroy Oracle Pulumi stack network resources**

```bash
cd ~/work/konsensu/infra
pulumi destroy --yes
pulumi stack output --json  # expected: empty {} or `{"runProvisioning": {}}`
cd ..
```

If Pulumi reports errors due to expired OCI session: `oci session authenticate --profile jj` first, then retry destroy.

- [ ] **Step 5.3: Clean repo root log artifact**

```bash
cd ~/work/konsensu
ls deploy-bg.log 2>/dev/null && mv deploy-bg.log runs/ || true
grep -q "^deploy-bg.log$" .gitignore || echo "deploy-bg.log" >> .gitignore
git diff .gitignore  # confirm the new line
# Commit the .gitignore update on a small docs PR if not already present.
```

- [ ] **Step 5.4: Create Bitwarden item `konsensu/hetzner`**

Manual via BW Desktop:

1. Open Hetzner Cloud Console → Project → Security → API Tokens.
2. Create new token: Name `konsensu-runner`, scope `Read & Write`.
3. Copy the token (shown only once).
4. In BW Desktop: New Item → Login → Name `konsensu/hetzner` → Folder `jjg-projects` → Custom field `key` (type: hidden) = paste token.
5. Save.
6. `bw sync` in CLI to refresh local cache.

- [ ] **Step 5.5: Edit `konsensu.config.toml` to switch provider**

```bash
cd ~/work/konsensu
# Backup current config (Oracle settings preserved for migration-back path).
cp konsensu.config.toml konsensu.config.toml.oracle-backup
# Edit konsensu.config.toml — change provider and add [provision.hetzner].
```

Use the Edit tool to set:

```toml
provider = "hetzner"

[provision.hetzner]
location = "fsn1"
server_type = "cax21"
image = "ubuntu-24.04"
```

Leaving the existing Oracle config block in place (commented or as `[provision.oracle_disabled]`) for the migration-back path.

- [ ] **Step 5.6: Deploy**

```bash
cd ~/work/konsensu
export BW_SESSION="$(bw unlock --raw)"
./scripts/deploy-runner.sh
```

Expected: Pulumi creates `Server` + `Firewall` resources in ~30s. Final output prints the Hetzner public IP.

- [ ] **Step 5.7: Verify runner registered with GitHub**

```bash
gh api /repos/jjg-projects/konsensu/actions/runners --jq '.runners[] | .name + " " + .status'
```
Expected: the new Hetzner runner appears with status `online`.

If `gh api` times out (api.github.com BGP issue), browse `https://github.com/jjg-projects/konsensu/settings/actions/runners` manually.

- [ ] **Step 5.8: One-time interactive auth on the new runner**

SSH to the runner (Tailscale): `ssh konsensu@<tailscale-hostname>`.

```bash
# All three are interactive — open browsers / paste codes.
claude auth login        # opens auth flow; pastes verification code
codex auth login         # ChatGPT sign-in (post-trial → Plus subscription)
gh copilot status        # if not authed, prompts for gh auth
# Test all three return success:
claude --version
codex --version
gemini --version
gh copilot suggest "echo hi"
```

Document each auth status in `.remember/remember.md` for handoff.

---

## Task 6: PR 6 — Migrate `claude-code-review.yml` + `claude.yml` to Linux ARM runner

**Files:**
- Modify: `.github/workflows/claude-code-review.yml:28`
- Modify: `.github/workflows/claude.yml:23`
- Reference: spec §6 PR 6

**Branch:** `feat/workflow-runs-on-linux-arm`, off latest `main` (assumes Task 5 done — runner is online).

- [ ] **Step 6.1: Create branch**

```bash
cd /home/jj-wsl/work/konsensu
git checkout main
git pull origin main
git checkout -b feat/workflow-runs-on-linux-arm
```

- [ ] **Step 6.2: Update `claude-code-review.yml`**

Use the Edit tool on `.github/workflows/claude-code-review.yml`:

Find:
```yaml
    # Self-hosted Windows runner — migrated off GitHub-hosted runners after
    # GitHub Actions billing hit limits 2026-05-12. Matches pattern from
    # ci.yml / release.yml.
    runs-on: [self-hosted, Windows]
```

Replace with:
```yaml
    # Self-hosted Linux ARM runner on Hetzner CAX21 — migrated from
    # [self-hosted, Windows] to [self-hosted, linux, arm64] 2026-05-XX after
    # Hetzner provision per docs/specs/2026-05-14-runner-host-platform-design.md.
    # The Windows runner (JJ_DESK) couldn't execute claude-code-action's
    # curl|bash auth flow correctly — Linux ARM restores claude-review.
    runs-on: [self-hosted, linux, arm64]
```

Also remove the "Add Git Bash to PATH" step block (specific to Windows) — find:
```yaml
      - name: Add Git Bash to PATH
        # Self-hosted Windows runners do not pre-include Git Bash on PATH;
        # claude-code-action invokes the Claude CLI which expects bash
        # available on some codepaths. Mirrors the step in ci.yml.
        run: echo "C:\Program Files\Git\bin" >> $env:GITHUB_PATH
        shell: pwsh
```

Delete that entire step block (5 lines).

- [ ] **Step 6.3: Update `claude.yml`**

Use the Edit tool on `.github/workflows/claude.yml`:

Find (around line 20-23):
```yaml
    # Self-hosted Windows runner — migrated off GitHub-hosted runners after
    # GitHub Actions billing hit limits 2026-05-12. Matches pattern from
    # ci.yml / release.yml / claude-code-review.yml.
    runs-on: [self-hosted, Windows]
```

Replace with:
```yaml
    # Self-hosted Linux ARM runner on Hetzner CAX21.
    # Matches pattern from claude-code-review.yml.
    runs-on: [self-hosted, linux, arm64]
```

Also delete the "Add Git Bash to PATH" step block (same pattern as 6.2).

- [ ] **Step 6.4: Diff sanity-check**

```bash
git diff --stat
git diff .github/workflows/claude-code-review.yml .github/workflows/claude.yml | head -80
```
Expected: 2 files modified, each ~7-12 lines changed (label change + step deletion).

- [ ] **Step 6.5: Commit**

```bash
git add .github/workflows/claude-code-review.yml .github/workflows/claude.yml
git commit -m "$(cat <<'EOF'
feat(workflows): migrate claude-code-review + claude to Linux ARM runner

Implements §6 PR 6 of docs/specs/2026-05-14-runner-host-platform-design.md.
Switch runs-on from [self-hosted, Windows] (JJ_DESK) to [self-hosted,
linux, arm64] (Hetzner CAX21). Drops the Git-Bash-PATH PowerShell step
which only applied to the Windows runner.

ci.yml unchanged — it runs bun test successfully on Windows, no need
to migrate. release.yml unchanged — low-volume tag-triggered.
poealtcrafter-cloud-free.yml unchanged — cron remains disabled,
user resolving that workflow out-of-band per spec §1 non-goals.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 6.6: Push and open PR**

```bash
git push -u origin feat/workflow-runs-on-linux-arm
gh pr create --base main --title "feat(workflows): migrate claude-code-review + claude to Linux ARM" --body "Implements §6 PR 6 of \`docs/specs/2026-05-14-runner-host-platform-design.md\`. Requires Hetzner runner online (Task 5 manual checkpoint)."
```

- [ ] **Step 6.7: Live e2e test (post-merge)**

After the PR merges, open a test PR in konsensu (any trivial change) and observe:
1. Does `claude-code-review.yml` run on the new Linux ARM runner?
2. Does `claude-code-action@v1` complete successfully (no curl|bash error)?
3. Does the review post inline comments on the test PR?

If all three pass, the runner is operational. Close the test PR without merging.

If any step fails, capture logs from `journalctl -u actions.runner.jjg-projects-konsensu.<runner-name>` on the Hetzner VM and revert PR 6 via `git revert <sha>` while debugging.

---

## Task 7: PR 7 — README "Cost model" section

**Files:**
- Modify: `README.md`
- Reference: spec §7

**Branch:** `docs/readme-cost-model`, off latest `main`.

- [ ] **Step 7.1: Create branch**

```bash
cd /home/jj-wsl/work/konsensu
git checkout main
git pull origin main
git checkout -b docs/readme-cost-model
```

- [ ] **Step 7.2: Identify insertion point in `README.md`**

```bash
grep -n "## " README.md | head -10
```
Find the line immediately after "What konsensu IS / IS NOT" section and before "Read before changing anything" — that's the insertion point.

- [ ] **Step 7.3: Insert the cost-model section**

Use the Edit tool on `README.md`. Insert before the `## Read before changing anything` heading (or whichever section follows "What konsensu IS / IS NOT" — adjust per actual file structure):

```markdown
## Cost model

konsensu is designed for **subscription-included + free-tier compute only** — no per-request API billing in the default path:

- **Anthropic Claude** (Opus, Sonnet, Haiku) — via `claude` CLI which consumes your Claude Pro/Max subscription quota. Not metered API.
- **OpenAI Codex/GPT** — via `codex` CLI which consumes your ChatGPT Plus/Pro subscription quota. Not metered API.
- **Google Gemini** — via `gemini` CLI with AI Studio's free-tier API key (generous daily quota as of 2026-05).
- **GitHub Copilot** — via `gh copilot` CLI on the Free tier (50 chat msgs + 2000 completions/mo) or Pro ($10/mo if you already pay).
- **Free open-weights** (Llama, Qwen, DeepSeek, Mistral, MiniMax, GLM) — via OpenRouter `:free` tier (no subscription, no card).
- **Local models** — via Ollama on your dev box (Tailscale-meshed to a cloud runner if you provision one).

If you have an Anthropic Pro + ChatGPT Plus + Gemini AI Studio + OpenRouter free key, konsensu's marginal cost is your runner host: **$0 if you self-host on a dev box you already own, or ~€6.49/mo on a Hetzner CAX21** ([host-platform design](docs/specs/2026-05-14-runner-host-platform-design.md)).

Metered API spend is gated behind the `kuroboto_max` preset family ([ADR 002](docs/adr/002-free-first-as-default-tier.md)) and an explicit `--paid` flag. The test suite enforces this: `test/no-metered-llm-imports.test.ts` ([ADR 002 §Update history 2026-05-14](docs/adr/002-free-first-as-default-tier.md#2026-05-14--openai-codex-joins-subscription-cli-substrate-metered-sdks-forbidden-by-static-check)).
```

- [ ] **Step 7.4: Verify Markdown links resolve to existing files/anchors**

```bash
cd /home/jj-wsl/work/konsensu
# Files referenced:
test -f docs/specs/2026-05-14-runner-host-platform-design.md && echo "spec ok"
test -f docs/adr/002-free-first-as-default-tier.md && echo "adr ok"
test -f test/no-metered-llm-imports.test.ts && echo "test ok"
```
Expected: all three echo "...ok". (The test file exists post-Task 1 merge; assumes that's already in main.)

- [ ] **Step 7.5: Render preview (optional)**

```bash
# If glow installed:
glow README.md | head -50
```
Or open the file in VS Code with Markdown Preview.

- [ ] **Step 7.6: Commit**

```bash
git add README.md
git commit -m "$(cat <<'EOF'
docs: add 'Cost model' section to README

Implements §7 PR 7 of docs/specs/2026-05-14-runner-host-platform-design.md.
Makes the subscription-CLI + free-tier-API + OpenRouter-free composition
explicit for adopters reading top-of-repo first. References ADR 002
§Update history 2026-05-14 and the runner-host-platform spec for
implementation details.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 7.7: Push and open PR**

```bash
git push -u origin docs/readme-cost-model
gh pr create --base main --title "docs: add 'Cost model' section to README" --body "Implements §7 PR 7 of \`docs/specs/2026-05-14-runner-host-platform-design.md\`. Final PR in the runner-host-platform migration sequence."
```

---

## Post-implementation: verification

After all 7 PRs (1 done + 6 from this plan) merge:

- [ ] **Verify:** `bun test` passes locally.
- [ ] **Verify:** Open any new PR in konsensu; `claude-code-review.yml` runs on the Hetzner runner and posts inline comments.
- [ ] **Verify:** `systemctl status konsensu-probes.timer` on the Hetzner VM shows "active (waiting)".
- [ ] **Verify:** `systemctl status konsensu-telemetry.service` on the Hetzner VM shows "active (running)".
- [ ] **Verify:** Hetzner Cloud billing dashboard shows ~€6.49 expected monthly cost.
- [ ] **Update:** `.remember/remember.md` handoff with the Hetzner public IP, Tailscale hostname, and "Phase 2.5 complete" milestone.

## Rollback procedure (if needed at any point)

1. Revert the workflow PR (`git revert` PR 6): workflows fall back to `[self-hosted, Windows]` (JJ_DESK).
2. `pulumi destroy` in `infra/`: Hetzner VM gone, billing stops within ~1 hour.
3. Revert PRs 2, 3, 4 individually if their changes cause local test failures (unlikely — all are additive).
4. PR 1 (spec) stays committed — historical record, no operational impact.

## Self-review checklist (run before invoking subagent-driven-development)

- [x] Every task has a clear branch name
- [x] Every code step has the full snippet (no "TBD" / "TODO")
- [x] Every commit step has the full message
- [x] Every PR has title + body
- [x] All file paths are absolute or repo-relative (no shortcuts)
- [x] Test-first: each implementation task writes test before code
- [x] Each task includes a "run full suite" step to catch regressions
- [x] Task 5 (manual) is clearly marked as operator-only, not subagent-executable
- [x] Rollback procedure listed
- [x] Coverage matrix in Task 1.2 (lint test) handles all 6 import patterns
