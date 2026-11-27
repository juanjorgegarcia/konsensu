# M4 — Deliberator Efficiency Catalog (design)

**Status:** Draft v0.1 (2026-05-11). Spec only — phases M4-α/β/γ/δ scoped here; M4-ε deferred to H2 trigger.

**ADR 011 framing:** This document is **forward-looking infrastructure**, not validation evidence. Records produced under this spec are training-corpus / observational data per ADR 011 §"observational use" carve-out. Empirical claims derived from this corpus require external blind-benchmark provenance (see §8 below).

**Cross-refs (verified by reading before citing — per repo discipline):**

- [ADR 002 §Temporal scope + §Trigger to revisit](../adr/002-free-first-as-default-tier.md) — "publication of M4 calibration ablation table at `docs/research/2026-XX-XX-m4-calibration-results.md` showing fine-tuned OSS arbiter F1-score approaching Opus 4.7 within ε on tractable N". This spec is the **infrastructure half** of that trigger surface; the OSS fine-tune itself remains deferred.
- [ADR 011](../adr/011-self-validation-prohibition.md) — "Operational dogfood (A) is permitted from day 1. Validation/calibration use (B) is prohibited in any published claim." §8 self-classifies each corpus subset accordingly.
- [ADR 021 §ADR 015 self-classification + §Falsification criteria](../adr/021-verdict-v2-per-round-arbiter-deliberation.md) — names the **action-signal falsifier** ("per-round verdicts on `halt` cases NOT cited in human reviewer's merge/decline decisions at ≥30% rate") and **cost falsifier** (">2× cost without proportional reviewer-cost reduction"). M4 telemetry is the instrumentation that lets those falsifiers fire.
- [Verdict V2 comparison framework (2026-05-10)](../research/2026-05-10-verdict-v2-comparison-framework.md) — pre-existing observational template for V1↔V2 verdict comparison. M4 catalog **extends** that comparison framework by adding labels + cost + a future-OSS-deliberator dimension; it does not replace it. §6 Pareto curves consume the comparison-matrix output as one of its data sources.

## §0 Goal

Continuous, low-friction cataloging of **deliberator efficiency** — the F1×cost×latency surface of the model that produces the Verdict V2 per-round deliberation (ADR 021). Today the deliberator is **Opus 4.7 via the Claude subscription** (effective $0 marginal within quota; flagship F1; opaque IP). Tomorrow, per ADR 002's H2 trigger, it plausibly becomes a **konsensu-owned OSS fine-tune** (Llama or Qwen base) calibrated on the very corpus this spec produces. The catalog must operate identically across both — same input keys, same evaluation harness, swap the candidate model.

Two concrete deliverables driven by this goal:

1. Every Verdict V2 production run leaves a **training-corpus record** behind. Inputs (clustered findings + round context) and outputs (verdict + reasoning + confidence) are captured in a stable JSONL schema. When the OSS fine-tune materializes, the same input keys re-run produce A/B comparison records, **on the same dataset**.
2. A periodically-published **Pareto catalog** (`docs/research/2026-XX-XX-deliberator-efficiency-catalog.md`) tracking F1 vs $ vs latency per candidate deliberator across the input categories the corpus stratifies. The catalog is the trigger surface for the ADR 002 §Trigger to revisit decision and the empirical handle for the ADR 021 action-signal and cost falsifiers.

Scope qualifier: "deliberator" means the **arbiter model that produces the per-round verdict** (ADR 021's renamed `deliberator`). M4 does **not** evaluate the cross-vendor review fleet's individual providers (claude/codex/gemini/etc) — those are an earlier loop stage with their own cataloging surface (per-PR aggregated.jsonl + structural-quorum telemetry, ADR 020). M4's unit of evaluation is the verdict, not the finding.

## §1 Non-goals

**Explicit non-goals to prevent scope drift:**

- **Not validation of the cross-vendor consensus core.** That work (Spec R H1 +444% claim, action-signal falsifier per ADR 021) requires external blind-benchmark data per ADR 011; the M4 corpus contributes **infrastructure** but does not by itself produce validation evidence. Self-validation prohibition applies in full to the in-house subset of the seed corpus and to the entire continuous corpus.
- **Not real-time A/B routing.** This spec produces records and a periodic catalog. Any future routing decision ("use OSS fine-tune for PRs of category X if it Pareto-dominates Opus 4.7 on category X") is a downstream consumer of the catalog, not a part of M4 itself. Adding live routing would require a separate ADR amending the deliberator-selection contract.
- **Not OSS base model selection.** Which OSS base (Llama 3.3, Qwen 2.5, DeepSeek V3, etc) gets fine-tuned, what training hyperparameters, what reward shape — all deferred to a future H2-trigger spec when ADR 002's revisit condition fires. M4 only guarantees the corpus schema is **stable enough** that whatever H2 chooses can consume it.
- **Not static-analysis ground truth.** The labels attached in §4 are post-hoc git evidence (hotfix/revert frequency, issue citations) and injection records (for synthetic PRs). They are not ASTs of "is bug X really a bug in line Y." A future calibration spec may add static-analysis labels as an orthogonal dimension; M4 does not block on it.
- **Not the auto-extraction hook** in `consensus-review.ts`. That's phase M4-γ, scoped here but implemented in a follow-up PR. This PR ships the extraction script + spec only.

## §2 Architecture

The corpus has two complementary subsets and one stable schema across both.

**Subset A — Seed corpus** (~70 records, one-shot construction; §3). Bootstrap data so the catalog has something to publish on day one before continuous extraction fills in real-world records. Stratified across categories (security/perf/logic/refactor/API/test-coverage) with mixed provenance (SWE-Bench Verified externally-labeled + in-house git-evidence-labeled + synthetic injection-labeled).

**Subset B — Continuous corpus** (unbounded, append-only). Every Verdict V2 production run auto-extracts a record. Initially label-less (the run happens, the record is captured, ground truth attaches later via §4). The continuous corpus grows linearly with PR review volume; at meaningful volume it surpasses the seed corpus in evidence weight, which is the goal.

### §2.1 Record schema (v1)

One JSON object per line in JSONL files. Field-level annotations explain nullable / optional fields.

```jsonc
{
  "input": {
    "diff_sha": "sha256:...",                  // From run metadata.pr_diff_sha256
    "diff_path": "runs/.../input-diff.patch",  // Reference; not duplicated inline
    "clustered_findings": [                    // Last-round aggregated.jsonl content as nested array
      // ...one object per cluster row from aggregated.jsonl (see §2.2 for fields)
    ],
    "round_context": {
      "round_n": 1,                            // Integer N (round-N produced this verdict) OR null when no rounds detected yet (e.g. early-abort run that never reached round-1). Never 0.
      "gate_status": "arbiter_eligible",       // From final-state.decision OR "halt:<reason>"
      "prior_verdicts": []                     // For multi-round trajectories; v1 records always emit []; multi-round population deferred to M4-γ hook (see §4.1)
    },
    "metadata": {
      "preset": "zero_cost",                   // From metadata.preset_used
      "providers_active": ["claude", "..."]    // From metadata.providers (subset that succeeded)
    }
  },
  "deliberator_output": [                      // ARRAY: N candidate models per same input
    {
      "provider_id": "anthropic/claude-opus-4.7",
      "verdict": "merge_with_followup",        // VerdictV2 enum
      "reasoning": "...",                      // Free text from arbiter-verdict.json
      "blocking_findings": [],                 // Array of cluster_ids
      "advisory_findings": ["r1-c0", "..."],   // Array of cluster_ids
      "confidence": 0.72,
      "tokens_in": null,                       // May be null in v1; pipeline doesn't capture yet
      "tokens_out": null,                      // May be null in v1
      "latency_ms": null,                      // May be null in v1
      "prompt_version": "arbiter-v2.0"         // From arbiter-verdict.json
    }
    // Future: { "provider_id": "konsensu/llama-3.3-70b-deliberator-v1", ... }
  ],
  "label": {
    "was_correct": null,                       // null until labeled; bool when labeled
    "correction_target": null,                 // string|null: "merge"|"merge_with_followup"|...
    "label_source": null                       // null|"swe_bench"|"git_evidence_v1"|"synthetic_injection"|"manual_spot_check"
  },
  "meta": {
    "run_id": "092e3355-...",                  // From metadata.run_id
    "captured_at": "2026-05-11T03:14:00Z",
    "source_run_dir": "runs/comparison-smoke-pr-31/v2/092e3355-.../",
    "extraction_version": "v1"                 // Bumped on breaking schema changes
  }
}
```

### §2.2 Rationale for nesting `aggregated.jsonl` inline

Two alternatives considered:

- **Reference-only** (`clustered_findings: { path: "runs/.../aggregated.jsonl" }`). Smaller records, but break the moment the runs/ directory is rotated or the corpus is moved off-machine for training. Couples corpus longevity to runs/ retention.
- **Inline nested** (current choice). Self-contained record; the corpus is portable. Cost: ~5-20KB extra per record. At 100 records/week that's ~1MB/week corpus growth — trivial. Worth the portability.

Schema versioning: `meta.extraction_version` discriminates record shapes. v1 is what this spec defines. Any field-level breaking change requires bumping to v2 and (per §9 open question) likely co-locating v1 and v2 records in distinct directories rather than mixing. ADR 015 testability rule: schema-version-stability is a [value] choice (we commit to v1 for ≥30 days post-merge to allow downstream tooling to stabilize before any breaking change).

### §2.3 Storage layout

```
corpus/
  deliberator-records/
    v1/
      seed/                                    # §3 bootstrap subset (one-time construction)
        swe-bench-001-{v1,v2}.jsonl            # one file per (PR, V-side) pair
        ...
        in-house-konsensu-pr-31-{v1,v2}.jsonl
        ...
        synthetic-security-001-{v1,v2}.jsonl
        ...
      continuous/                              # §4 ongoing extraction (auto-populated)
        {run-label}-{v1,v2}.jsonl
        ...
      _catalog/                                # §6 published Pareto catalogs (generated)
        2026-XX-XX-summary.md (when M4-δ ships)
```

Records committed to git per CLAUDE.md convention (small structured artifacts; not raw `runs/` content which stays gitignored). Per §9, embedding-index files for semantic match operations are NOT committed (regenerable; can grow large).

## §3 Seed corpus (M4-α, 70 records target)

Stratified mix across **6 categories × 3 provenance bands**. Categories chosen to match the finding-category enum already used in `lib/types.ts` (`logic | perf | security | spec | other` plus a synthesized `test-coverage` band that maps to test-only changes).

| Provenance | Count | Categories × N | Labeling method |
|---|---|---|---|
| SWE-Bench Verified | 30 | 5 PRs × 6 cats | External: SWE-Bench's published bug-fix labels are ground truth |
| In-house (konsensu + PoeAltCrafter) | 10 | flexible spread | Post-hoc git evidence: `was_buggy = ∃ hotfix-or-revert ≤30d OR ∃ issue citing PR ≤60d` |
| Synthetic | 30 | 5 PRs × 6 cats | Injection record: hand-crafted bug patterns with known severity + category |

**Why this mix:**

- **SWE-Bench Verified** is the externally-validated anchor — labels are the SWE-Bench-team's review of bug fixes, not the konsensu author's. Satisfies ADR 011's "external blind-benchmark provenance" requirement for any future validation claim.
- **In-house** is included **specifically as observational data** (ADR 011 §"observational use of self-PRs"). Disagreement signals (e.g., "Opus advisory r1-c5 was actually a P1 — three-day-later hotfix"), not accuracy claims. Self-validation prohibition holds: numbers derived from this subset cannot appear in published precision/recall claims; only as descriptive cross-vendor disagreement signal.
- **Synthetic** is **author-labeled** (we wrote the bug, we know it's a bug). Useful as a controlled-injection sanity check — if the deliberator misses a known-injected P0, that's a falsification signal. But author-labeled data per ADR 011 §3 cannot ground validation claims either; it's calibration material.

ADR 011 self-classification: this entire seed corpus is **operational / calibration**, not validation. Published F1 claims must cite SWE-Bench Verified alone (the externally-labeled subset).

### §3.1 Seed assembly procedure

1. **SWE-Bench Verified pulls (5h):** select 30 PRs from SWE-Bench Verified that have both (a) a single-commit fix and (b) one of the 6 categories. Generate the input-diff for each. Run V1 + V2 deliberators against each.
2. **In-house pulls (1h):** identify 10 PRs across konsensu and PoeAltCrafter — pick PRs that span the merge/decline outcome dimension. For each, query git for hotfix-or-revert evidence in the 30-day window after merge and issue-citation evidence in the 60-day window. Encode as `label_source: "git_evidence_v1"`.
3. **Synthetic construction (2h):** start from `test/fixtures/smoke-pr-synthetic/` patterns. Hand-craft 30 minimal diffs with one injected bug each, stratified 5 per category. Record injection as `label_source: "synthetic_injection"` with `correction_target` = the verdict-shape that should fire.

Total wall: 4-8h. Cost: §3.1.1 OpenRouter spend estimate.

### §3.1.1 Cost estimate

Per ADR 002 §Empirical citation, the V1↔V2 comparison framework's §4.3 cost expectation is **$1-2 OpenRouter spend across 20 runs**. Seed corpus is ~70 PRs × 2 sides = 140 runs. Linear scaling: **$7-14 OpenRouter spend**. Subscription marginal: $0 (Opus 4.7 via Claude Pro CLI). Local Ollama: $0. Estimate confidence: low (free-tier rate limits may force paid OpenRouter substitution more often than the 20-run reference; budget cap recommended via `OPENROUTER_BUDGET_USD=30` env var per script).

## §4 Continuous corpus + labeling (M4-γ + label attachment)

### §4.1 Continuous extraction (M4-γ)

Every V2 production run triggers `scripts/extract-deliberator-record.sh` against the just-completed run dir. The hook lives inside `consensus-review.ts` and fires after `final-state.json` is persisted. Implementation deferred to a follow-up PR (this PR ships the extraction script standalone; the hook is the next phase).

Records land in `corpus/deliberator-records/v1/continuous/{run-label}-{v1,v2}.jsonl` (seed-vs-continuous routing per §2.3: source-label prefix `comparison-smoke-` or `comparison-batch-` routes to `seed/`; everything else, including the M4-γ hook's productive runs, routes to `continuous/`). Labels are absent at extraction time (`label.was_correct: null`); they attach via §4.2.

**`prior_verdicts` population deferred to M4-γ.** Per §2.1's schema, `round_context.prior_verdicts` is reserved for multi-round trajectories — the ordered sequence of per-round verdicts that preceded the final one. In v1 records (this PR), the field is **always `[]`**: the extraction script reads only the final-round arbiter-verdict.json blob and does not walk the per-round intermediate verdicts. The M4-γ hook, which fires post-final-state and has full access to round-1..round-N intermediate state, is the natural site for populating this field. Multi-round trajectory shape (whether prior_verdicts is a flat array or per-round-indexed map) is a v2 schema concern; until then, downstream consumers should treat `prior_verdicts: []` as "not yet populated", not as ground truth that no prior rounds existed.

### §4.2 Label attachment

Two cadences, both running off the same record set:

- **Auto-batch (weekly):** scan all continuous records older than 30 days; for in-house PRs with merged-and-deployed status, query git for hotfix-or-revert evidence in the merge+30d window. Encode the verdict-vs-evidence judgment as `label.was_correct` and set `label_source: "git_evidence_v1"`. Records older than 60 days without auto-batch resolution stay null (manual spot-check fills them later or they remain unlabeled — that's fine; unlabeled records still feed verdict-shape distribution analysis and §6 cost curves which don't require labels).
- **Manual spot-check:** when the V1↔V2 comparison framework's matrix (`runs/verdict-v2-comparison-matrix.json`) flags high-divergence pairs (V1 `approve` vs V2 `block_pending_fixes`, etc), the divergent records are surfaced as a spot-check queue. A human reviewer (initially: konsensu author; later: external reviewer if/when ADR 011's external-benchmark threshold is crossed) decides ground truth and writes the label as `label_source: "manual_spot_check"`.

ADR 011 self-classification of these label paths:
- `swe_bench`: external. Validation-eligible.
- `git_evidence_v1`: operational (author-adjacent codebase, but the evidence — hotfixes / reverts — is post-PR and behaviorally observed). Borderline; can be used as observational signal but NOT to back published precision/recall numbers without per-PR escalation review.
- `synthetic_injection`: author-labeled. Calibration use only.
- `manual_spot_check`: author-labeled. Calibration use only until external reviewer involvement.

## §5 Metrics tracked per candidate

For each candidate deliberator (currently {Opus 4.7}; future {Opus 4.7, OSS-fine-tune-v1, ...}), the catalog tracks:

| Metric | Definition | Data source | Label-dependent? |
|---|---|---|---|
| **Verdict precision (per category)** | (deliberator-verdict-X correct) / (deliberator-verdict-X total) | `label.was_correct` × `deliberator_output.verdict` | Yes |
| **Verdict recall (per category)** | (deliberator-verdict-X correct) / (ground-truth-verdict-X total) | Same | Yes |
| **F1 (per category)** | Harmonic mean of above | Same | Yes |
| **Action-signal rate** | % runs where the deliberator's verdict was cited in the human reviewer's merge/decline decision | Field telemetry (separate spec; not in M4 scope yet — see §9) | Yes, but distinct label type |
| **Cost: $ per verdict** | OpenRouter spend OR API tokens × rate; subscription = $0 marginal | `tokens_in/out` × pricing; or 0 if subscription | No |
| **Cost: latency_ms** | Time from arbiter-prompt-issued to verdict-returned | `latency_ms` field | No |
| **A/B agreement (when ≥2 candidates)** | (candidates agree on verdict) / total | `deliberator_output[]` comparisons | No |
| **Finding overlap Jaccard (when ≥2 candidates)** | Per-record intersection-over-union of `{blocking_findings ∪ advisory_findings}` cluster sets | `deliberator_output[]` | No |
| **Cost ratio (when ≥2 candidates)** | Candidate-B cost / Candidate-A cost; primary H2 trigger metric | Cost fields | No |
| **F1 delta (when ≥2 candidates)** | Candidate-B F1 minus Candidate-A F1, per category | Per-cat F1 above | Yes |

**Important: action-signal rate is the ADR 021 falsifier metric.** "If at M4+ telemetry, per-round verdicts on `halt` cases ... are NOT cited in human reviewer's merge/decline decisions at ≥30% rate, the per-round shape adds noise without action signal" (ADR 021 §Falsification criteria). M4 catalogs the data point; the falsifier itself fires per ADR 021's contract.

**Tokens/latency may be null in v1 records.** The current consensus-review.ts pipeline does not capture per-call tokens or latency. This is fine — the schema accommodates null (the §6 Pareto curves degrade gracefully: candidates without latency data are excluded from latency-axis but included on F1 axis). Capturing these is a separate dispatcher-instrumentation work item, deliberately out of M4 scope.

## §6 Pareto curves

Three primary visualizations published in the catalog markdown (regenerated per M4-δ):

1. **F1 vs $ per run, per category.** Each candidate is a point cloud (one point per record where it has F1 + $ both non-null). Pareto frontier highlighted. Primary plot for the H2 trigger ("does fine-tune approach Opus 4.7 within ε at lower $?").
2. **F1 vs latency.** Same shape; substitute $ axis for latency_ms. Useful when cost is $0 (both candidates subscription / local) and the differentiator is wall-clock.
3. **Per-category breakdowns.** Categories where the candidate ranking shifts get a callout. E.g., if OSS-v1 Pareto-dominates Opus 4.7 on `perf` but loses on `security`, the catalog surfaces both rather than averaging into a single number.

Catalog publishing cadence: initially manual on user request; later (per M4-δ) auto-regenerated weekly via `scripts/generate-catalog.ts` (script not in this PR; M4-δ phase).

## §7 Phases

| Phase | In this PR? | Effort | Deliverable |
|---|---|---|---|
| **M4-α** seed assembly + extraction script | partially (script: yes; seed: no — needs separate cost-authorized session) | 4-8h for full seed | `scripts/extract-deliberator-record.sh` + `corpus/deliberator-records/v1/seed/` (seed deferred) |
| **M4-β** V1↔V2 runs on seed | NO (depends on M4-α seed) | 6-12h | seed `corpus/deliberator-records/v1/seed/*.jsonl` populated with V1+V2 records |
| **M4-γ** continuous-extraction hook in consensus-review.ts | NO (separate follow-up PR — explicit non-goal per task prompt) | 1-2h | hook fires post-final-state.json; records land in `corpus/.../continuous/` |
| **M4-δ** Pareto catalog generator | NO (separate follow-up PR) | 2-4h | `scripts/generate-catalog.ts` → `docs/research/2026-XX-XX-deliberator-efficiency-catalog.md` |
| **M4-ε** OSS A/B (depends on H2 fine-tune existing) | NO (ADR 002 §Trigger to revisit precondition) | depends | OSS deliberator records appended to same JSONL files |

**This PR delivers:** the spec (this doc) + extraction script + one-time extraction over `runs/comparison-*` artifacts that exist today. Everything else is staged for follow-up PRs. The split keeps each PR reviewable.

## §8 ADR 011 framing per corpus subset

| Subset | Labeling | ADR 011 classification | Can ground published F1 claims? |
|---|---|---|---|
| Seed §3 — SWE-Bench Verified (30 records) | External | Validation-eligible | YES (the canonical anchor) |
| Seed §3 — In-house konsensu+PoeAltCrafter (10 records) | Self-author + git evidence | Observational | NO. Cross-vendor disagreement signal only. |
| Seed §3 — Synthetic (30 records) | Author-injection | Calibration | NO. Author-labeled = excluded per ADR 011. |
| Continuous §4 — pre-label | n/a | n/a (no claims possible) | NO until labels attach |
| Continuous §4 — post `git_evidence_v1` label | Self-author + behavioral evidence | Observational | NO (same as in-house seed) |
| Continuous §4 — post `manual_spot_check` label | Author or external reviewer | Depends on reviewer | If external reviewer: yes. If author: no. |
| Action-signal rate (§5 metric) | Field telemetry | Validation-eligible | YES (per ADR 021's falsification surface) |

**Net:** the canonical claim-grounding subset is **SWE-Bench Verified (30 records) + action-signal field telemetry**. Everything else is operational / calibration per ADR 011.

## §9 Open questions

- **Schema versioning policy.** v1 is fixed for ≥30 days post-merge (per §2.2). What's the trigger and review process for v2? Proposal: bump on first breaking-change PR with rationale section in this spec's revision log; v1 records get migrated via one-shot script that fills new required fields with `null` or computed defaults.
- **OSS base model selection.** Deferred to H2 trigger per ADR 002 §Temporal scope. M4 specifies the corpus the H2 spec will consume; H2 specifies the candidate.
- **Embedding model for semantic matching.** Some §6 analyses (e.g., "find records similar to this new record" for case-based lookup) want vector embeddings. Default proposal: `text-embedding-3-small` (OpenAI), $0.00002 per 1K tokens, indexes built lazily via `scripts/build-embedding-index.ts` (not in this PR). Alternative: locally-hosted `nomic-embed-text` via Ollama for $0 marginal — preferred per ADR 002 free-first, but adds local infra step. Decision deferred until §6 Pareto generator (M4-δ) lands.
- **Label-attachment cadence.** Weekly auto-batch is a starting point. What's the SLA for divergent records reaching manual spot-check? Proposal: ≤72h from divergence detection to label or explicit "leave unlabeled" decision. To be revisited once the volume of divergent records is observed.
- **Field telemetry for action-signal rate.** §5's action-signal metric requires capturing "did the human reviewer cite this verdict in their merge decision?" That's a separate instrumentation surface (PR-comment / commit-message scanning, or explicit telemetry hook). Deferred to a follow-up spec. M4 reserves the metric column; the data feed is TBW.

## §10 Revision log

- **v0.1 (2026-05-11)** — initial spec from brainstorm with user. Scope: M4-α script + spec only in this PR; M4-β/γ/δ/ε deferred. Cross-refs ADRs 002, 011, 021 + 2026-05-10 V2 comparison framework. Self-classified ADR 015 mixed: schema choice [value], deliberator-efficiency-curve trends [hypothesis] (testable against OSS fine-tune at H2 trigger time).
