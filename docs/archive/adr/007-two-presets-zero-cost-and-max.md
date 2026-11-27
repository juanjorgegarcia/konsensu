# ADR 007: Two presets — `zero_cost` (default) + `max` (opt-in)

**Status:** Accepted
**Date:** 2026-05-01

## Context

Octopus's `lineages.json` (schema v2) supports multiple presets per project, with auto-select by PR size and path overrides. As of 2026-05-01, the original preset family is:

- `frontier_only` (3 providers: claude, codex, gemini) — fastest
- `balanced_4` (+DeepSeek)
- `curated_6` (+GLM via opencode-go, +Mistral via Ollama)
- `expanded_8` (+Qwen, +Kimi)
- `max_10` (+Phi, +Nemotron-mini)
- `redundancy_devil_6` (with explicit roles incl. devil_advocate)

This family was designed for the kuroboto era. konsensu's free-first thesis ([ADR 002](002-free-first-as-default-tier.md)) and the expanded model inventory (OpenCode Zen ~40 models, OpenCode Go ~11 models, OpenRouter free tier with Poolside/Owl/Gemma/Nemotron/Tencent/inclusionAI/MiniMax-free, upgraded Ollama with qwen2.5-coder:14b/devstral:24b/mistral-small) demand a different shape:

- A **default preset** that exercises the free-first thesis honestly
- An **opt-in maximum preset** for high-stakes or empirical-comparison use, including paid Zen+Go tiers

## Decision

Two new presets are added to `~/.claude-octopus/config/lineages.json` alongside the v1 family (which is preserved for backward compatibility). The active preset is set to `zero_cost` *(updated to `konsensu_openrouter_proto` per ADR 013 for early engineering work; revert to this for product-thesis claims)*.

### `zero_cost` — default, ~16 providers, $0 marginal

Spans 13+ distinct lineages:

| Layer | Providers |
|---|---|
| Western frontier (OAuth subscription-amortized) | claude, codex, gemini, copilot |
| Eastern free Zen tier | opencode:ling-2.6-flash-free, trinity-large-preview-free, nemotron-3-super-free, minimax-m2.5-free, hy3-preview-free |
| OpenRouter free tier | poolside-laguna-m1-free, owl-alpha, gemma-4-31b-free |
| Ollama local | qwen2.5-coder:14b, deepseek-coder, deepseek-r1, mistral-small, devstral:24b |

All providers cost $0 marginally per call. Use case: every default invocation, including the empirical baseline against which paid tier upgrades are measured.

### `max` — opt-in, ~19 providers, $0–0.50/call

Adds 6 paid Eastern frontier providers on top of zero_cost subset (canonical aliases per `lib/parallel-dispatch.ts:DISPATCH_REGISTRY` and `lib/lineage-region-map.ts:PROVIDER_TO_LINEAGE`):

| Provider alias | Model | Lineage |
|---|---|---|
| `opencode:go_qwen` | `opencode-go/qwen3.6-plus` | Alibaba |
| `opencode:go_kimi` | `opencode-go/kimi-k2.6` | Moonshot |
| `opencode:go_glm` | `opencode-go/glm-5.1` | Zhipu |
| `opencode:go_minimax` | `opencode-go/minimax-m2.7` | MiniMax (paid frontier vs free m2.5) |
| `opencode:go_deepseek` | `opencode-go/deepseek-v4-pro` | DeepSeek |
| `opencode:go_mimo` | `opencode-go/mimo-v2.5-pro` | Xiaomi MiMo (distinct lineage) |

Use case: high-stakes pre-merge review on critical paths (auth, payment, security), or ablation studies measuring whether paid frontier adds findings beyond zero_cost.

### Naming

Preset names are bare `zero_cost` and `max` — no project-prefix. Earlier draft of this ADR carried `kuroboto_` prefix as legacy from the predecessor project. See §Update history below for rename rationale.

## Consequences

**Positive:**
- Zero-cost default lets every contributor and CI run exercise cross-vendor consensus without budget questions
- Max preset provides an empirical benchmark for the free-first hypothesis (does paid actually add value on this PR?)
- Path overrides in lineages.json (auth/payment/security force higher preset) compose naturally with the new presets — risk-sensitive paths get max regardless of size
- The two presets enable A/B testing as part of normal operation, not as separate research project

**Negative:**
- Active set in lineages.json is currently a hard pointer; konsensu's policy resolver (lineage size + path → preset) is needed to make this dynamic
- Two presets are not enough to express full role-based decisions (devil_advocate, tiebreaker) — `redundancy_devil_6` still needed for high-stakes; future expansion likely

**Neutral:**
- Preset auditability: each provider in each preset is documented inline with `_lineages_distinct_count`, `_cost_marginal_usd`, `_hardware_target`, `_thesis` comments. This is forward documentation for future konsensu users (and readers of the eventual paper).

## Empirical citation

- Spec R M3 fleet was structurally similar to zero_cost (subscription-amortized + Ollama); +444% uplift was achieved at this cost basis
- See [docs/research/cross-vendor-trust-survey-findings.md](../research/cross-vendor-trust-survey-findings.md) Probe 13 — full free-first hypothesis discussion

## Update history

### 2026-05-05 — drop `kuroboto_` prefix from preset names

- **Trigger:** naming hygiene noted during fleet refresh PR (#23, 2026-05-05). User flagged that mixing kuroboto-era identifiers with konsensu-era code creates ongoing legacy confusion.
- **Pre-refinement gap:** preset keys (`kuroboto_zero_cost`, `kuroboto_max`) carried predecessor-project prefix despite ADR 008 (private repo) and the kuroboto→konsensu pivot being complete. The `### Naming preserved` section in this ADR had explicitly deferred the rename as "follow-up if/when Octopus integrates the policy resolver upstream" — that condition didn't materialize, but the prefix friction did.
- **Change scope:** literal rename `kuroboto_zero_cost` → `zero_cost`, `kuroboto_max` → `max` across all konsensu code, ADRs, research/specs, fixtures. Octopus install (`~/.claude-octopus/config/lineages.json`) renamed simultaneously per atomic patch in `docs/octopus-patches/2026-05-05-rename-presets.md`. Architecture (two-preset shape, default vs opt-in, ~16 vs ~19 providers) **unchanged**.
- **Why-not-supersede:** the decision being captured (two presets, zero-cost default, max opt-in) is unaffected. Only the labels changed. Per ADR 015 classification, this is `[editorial]` not `[hypothesis]` or `[value]`. New ADR would imply the architecture changed; it didn't.
- **ADR 015 classification of this update:** `[editorial]` — naming hygiene, no decision content modified.
- **Provenance:** konsensu-side observation; juanjorgegarcia (project owner) requested the rename 2026-05-05. Pattern follows the 6-field §Update history convention emerging across ADRs 002/004/006 refinements.
