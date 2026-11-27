# OpenRouter proto vs zero-cost CLI comparison plan

**Date:** 2026-05-02
**Status:** planned
**ADR:** [013](../adr/013-openrouter-proto-preset.md)

## Goal

Use `konsensu_openrouter_proto` to move faster on pipeline correctness, then compare it against `konsensu_zero_cost_cli` / `zero_cost` before making product or research claims.

## Presets

| Preset | Role |
|---|---|
| `konsensu_openrouter_proto` | Early engineering preset. OpenRouter-only, lower operational variance. |
| `konsensu_openrouter_paid_proto` | Paid OpenRouter ablation preset. Includes low/medium-cost paid models plus Western/Eastern deep-reasoning tiebreakers. |
| `konsensu_zero_cost_cli` | Product thesis baseline. OAuth CLIs + OpenRouter + Ollama. Alias for the existing `zero_cost`. |

`konsensu_openrouter_proto` should use `openrouter:auto_free` instead of hard-coded free aliases when possible. The app expands that template from OpenRouter's `/api/v1/models` catalog at runtime, selecting free text models with inferred lineages and per-lineage caps.

## Protocol

1. Run the synthetic smoke fixture with all three presets.
2. Run the BugsInPy mini-baseline subset with `konsensu_openrouter_proto`.
3. Re-run the same subset with `konsensu_openrouter_paid_proto`.
4. Re-run the same subset with `konsensu_zero_cost_cli`.
5. Compare artifacts by run, not by console output.
6. Record provider failures separately from finding quality.

## Paid Deep-Reasoning Tiebreakers

| Alias | Model | Role |
|---|---|---|
| `openrouter:paid_reasoning_west` | `anthropic/claude-opus-4.7` | Western deep-reasoning tiebreaker. |
| `openrouter:paid_reasoning_east` | `deepseek/deepseek-v3.2-speciale` | Eastern deep-reasoning tiebreaker. |

Both are costlier than the cheap paid fleet and should be used as part of `konsensu_openrouter_paid_proto`, not the always-on dev preset.

## Metrics

| Metric | Why |
|---|---|
| completion rate | Does the preset actually finish runs? |
| quorum failures | Is the ensemble operationally viable? |
| latency | Does proto materially improve dev loop speed? |
| raw finding count | Provider verbosity / noise signal. |
| aggregated cluster count | Dedupe pressure and useful issue count. |
| unique P0/P1 clusters | Core detection signal. |
| preset overlap | Whether OpenRouter proto approximates CLI baseline. |
| cross-cultural clusters | Whether East/West signal appears in each preset. |
| validate-fix outcomes | Whether fixes work under execution oracle. |
| OpenRouter credits used | Cost floor for proto iteration. |
| auto-free selected model IDs | Records which moving `:free` models were actually tested. |

## Decision Rule

Use `konsensu_openrouter_proto` as the default development preset while the bottleneck is pipeline mechanics.

Switch back to `konsensu_zero_cost_cli` for any claim about:

- free-first viability
- multi-runtime robustness
- subscription-amortized economics
- publishable cross-vendor results

If an OpenRouter preset catches bugs that the CLI baseline misses, treat that as gateway/premium-model ablation data, not as proof that the zero-cost thesis is wrong. If the CLI baseline catches bugs that OpenRouter misses, treat that as evidence that runtime/model diversity is carrying signal beyond convenience.

## First Result Table

| Bug/Fixture | Free proto completed | Paid proto completed | CLI completed | Free P0/P1 | Paid P0/P1 | CLI P0/P1 | Overlap | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| smoke-pr-synthetic | | | | | | | | |
| pandas-1 | | | | | | | | |
| pandas-2 | | | | | | | | |
| pandas-3 | | | | | | | | |
| youtube-dl-1 | | | | | | | | |
| tqdm-1 | | | | | | | | |
