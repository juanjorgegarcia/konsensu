# ADR 013: OpenRouter prototype preset for early pipeline viability

**Status:** Accepted
**Partially supersedes:** ADR 007 §Decision (active preset pointer; the preset taxonomy and free-first default remain)
**Date:** 2026-05-02

## Context

konsensu's v0 implementation still needs rapid iteration on the mechanics that are independent of provider diversity:

- dispatch result handling
- JSONL parsing and repair
- aggregation and dedupe
- scoring and loop control
- replay mode
- validate-fix oracles
- BugsInPy mini-baseline harness

The default `zero_cost` / `konsensu_zero_cost_cli` path deliberately exercises heterogeneous runtimes: OAuth CLIs, OpenRouter free models, and Ollama local models. That is the right product thesis target, but it is noisy during early implementation. Failures from CLI auth expiry, local GPU contention, model availability, provider-specific output drift, and shell quoting can block work on pipeline semantics.

The project owner added OpenRouter credits. Per OpenRouter's documented limits, accounts with at least $10 purchased credits get a higher daily quota for `:free` model requests. That makes an OpenRouter-only prototype fleet viable for early development while keeping costs bounded.

## Decision

Add and temporarily activate a user-level Octopus preset:

```json
"active": "konsensu_openrouter_proto"
```

The preset uses only `openrouter:*` provider aliases that konsensu already dispatches directly. It intentionally centralizes inference behind one API surface so the team can harden the konsensu pipeline before returning to heterogeneous runtime validation.

For the free prototype preset, prefer the template provider:

```json
"providers": ["openrouter:auto_free"]
```

At runtime, `openrouter:auto_free` queries OpenRouter's `/api/v1/models`, filters model IDs ending in `:free`, excludes non-text modalities, infers lineage locally, caps selections per lineage, and expands to ephemeral providers like:

```text
openrouter:auto_free:qwen%2Fqwen3-coder%3Afree
```

This keeps the preset thin and resilient to OpenRouter's free model churn without making konsensu a model-ranking product. The local policy only does discovery, coarse filtering, lineage classification, and quorum enforcement.

Also add two non-active comparison presets/aliases:

- `konsensu_zero_cost_cli` — clearer alias for the existing `zero_cost` preset. The old name remains for historical continuity and compatibility.
- `konsensu_openrouter_paid_proto` — paid OpenRouter ablation preset with low/medium-cost models plus two explicit deep-reasoning tiebreakers:
  - Western: `openrouter:paid_reasoning_west` -> `anthropic/claude-opus-4.7`
  - Eastern: `openrouter:paid_reasoning_east` -> `deepseek/deepseek-v3.2-speciale`

The deep-reasoning aliases use OpenRouter's unified `reasoning` parameter with high effort and reasoning output excluded from returned text, so the JSONL parser still receives only the final answer content.

## Boundary

`konsensu_openrouter_proto` is an engineering accelerator, not validation of the product thesis.

Claims that depend on free-first multi-runtime viability must use `konsensu_zero_cost_cli` / `zero_cost`, not the OpenRouter prototype preset. The OpenRouter preset can produce useful detection data, but it collapses operational diversity into one gateway and therefore cannot prove that the heterogeneous zero-cost stack is reliable.

## Comparison Plan

Run identical fixtures and mini-baselines against both presets:

| Dimension | `konsensu_openrouter_proto` | `konsensu_zero_cost_cli` |
|---|---|---|
| Purpose | Fast pipeline prototyping | Product thesis baseline |
| Runtime shape | One API gateway | OAuth CLI + OpenRouter + Ollama |
| Operational noise | Lower | Higher, but realistic |
| Validates free-first multi-runtime claim | No | Yes |

Paid ablation:

| Preset | Purpose |
|---|---|
| `konsensu_openrouter_paid_proto` | Measures whether paying OpenRouter for stronger/costlier models materially improves detection, convergence, or fix validation over `konsensu_openrouter_proto` and `konsensu_zero_cost_cli`. |

Metrics:

- completion rate
- quorum failures
- provider/model failure taxonomy
- latency per round
- raw findings and aggregated clusters
- unique P0/P1 clusters
- overlap between presets
- cross-cultural clusters
- cost / credits used
- validate-fix pass/fail rate

The first useful result document should compare `openrouter_proto` vs `zero_cost_cli` on the same BugsInPy subset before treating either preset as the default for public claims.

## Consequences

Positive:

- Faster iteration on core pipeline code.
- Fewer unrelated runtime failures during early development.
- Easier replay and baseline generation because every provider shares one request/response family.
- Clear A/B path against the real free-first CLI baseline.

Negative:

- Gateway centralization can hide the operational problems that konsensu ultimately needs to survive.
- Model availability and free-tier routing may still change under us.
- Cross-lineage signal remains useful, but gateway-level correlation is higher than in the CLI/local fleet.
- `openrouter:auto_free` selection is heuristic. It discovers viable candidates, but it does not prove model quality; BugsInPy and later M4 calibration remain the evidence path.

## Operational Notes

The preset was added to:

```text
~/.claude-octopus/config/lineages.json
```

A timestamped backup was written next to it before modification.

To switch back manually, set:

```json
"active": "konsensu_zero_cost_cli"
```

or:

```json
"active": "zero_cost"
```

To run the paid OpenRouter ablation manually, set:

```json
"active": "konsensu_openrouter_paid_proto"
```

Switch back after the run unless the task explicitly requires paid models.

## Provenance

Prompted by the 2026-05-02 devil's-advocate review: the main implementation risk is not the consensus thesis itself, but entangling early pipeline correctness work with heterogeneous provider/runtime failures. This ADR accepts a pragmatic prototype preset while preserving the free-first thesis as the baseline that must eventually win empirical comparison.
