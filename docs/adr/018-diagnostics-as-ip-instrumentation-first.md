# ADR 018: Diagnostics-as-IP — instrumentation as standalone value, not just feature support

**Status:** Accepted
**Date:** 2026-05-06
**Shape:** value-shaped (per ADR 015) with measurable abandonment criteria

## Context

konsensu's first month of development shows a consistent pattern: when forced to choose between (a) the minimum complexity needed to support an automated behavior and (b) richer instrumentation that captures diagnostic data without immediate automated consumption, the project has consistently chosen (b). Examples:

- **PR #29 (persist-raw)** captured pre-parse provider stdout to `runs/<id>/round-N/raw/`. The pipeline did not need raw stdout to operate — the parser had been making decisions without it for weeks. Persist-raw was added because trial #4 hit a wall: the manual triagem found 0/6 P1s real, but the team could not diagnose **why** without the raw output. The feature exists to enable postmortem, not to gate runtime decisions.
- **Trial #4 and #5** were dispatched specifically to capture diagnostic data, not to "run consensus against a PR". Trial #5 paired specifically with the persist-raw artifact path to enable the silent-failure mechanism taxonomy.
- **The cross-vendor critique pattern** applied to a spec (not just to code) — used on the 2026-05-03 strategic briefing (yielding ADR 015) and on this v1.1 input-quality spec (yielding v1.2). The pattern is itself a diagnostic instrument applied to design choices.
- **Telemetry spans, lineage tagging, severity-numeric mapping, raw-output persistence, classifier_trace fields** all exist to leave evidence behind, not to drive runtime branches.

These decisions were defended ad-hoc each time. A specific design fork in the input-quality-hardening v1.1 → v1.2 spec made the pattern impossible to keep implicit: should the §5 provider-classification taxonomy be **binary** (`producing/non-producing`, sufficient for the only automated action — quarantine) or **5-way** (`producing/schema_blind/hallucinated/cot_leak/unclassified`, with no per-category fix paths automated in v1.2)?

The simpler-is-better argument said binary. The 5-way argument depended on a principle that had not been written down. This ADR writes it down.

## Decision

Where a design fork exists between (a) minimum complexity to support automated behavior and (b) richer instrumentation that captures diagnostic data without immediate automated use, **default to (b) when the diagnostic data is plausibly useful for future konsensu-proprietary decision-making** — calibration design, arbiter design, severity remapping, lineage weighting, vendor-trust modeling.

This is value-shaped per ADR 015: not falsifiable in isolation, but with measurable abandonment criteria (see "Revisit if" below).

The decision applies at design-fork time, not retroactively. Existing simpler instrumentation does not need to be expanded post-hoc.

## Values protected

- **Diagnostic-first culture.** Reading code does not generate evidence; running it with telemetry does. The project's empirical-first commitment (ADRs 011, 015, and the product-why-plus-data-why memory rule `feedback_adr_decisions_capture_both_whys`) requires capturing data when capture is cheap, not just when it's strictly required for the current feature.
- **Future IP optionality.** konsensu's strategic question is whether to build a proprietary arbiter / severity-remapper / lineage-weighter, or to delegate verdict to vendor-stated severity. The dataset that answers this question is `(raw_provider_output, taxonomy_label, ground_truth_post_human_triagem)` tuples. The taxonomy is the schema for that dataset. Deferring instrumentation defers the dataset, defers the strategic decision.
- **Asymmetric reversibility cost.** Instrumenting now costs maintenance of N enum values and decision-boundary code. Not instrumenting now costs re-running entire trial sets later (with model versions that may have shifted between months) and post-hoc labeling raw outputs whose temporal context is partially lost. The cost asymmetry is large and runs against intuitive simplicity bias.
- **Compounding evidence.** Each trial under richer instrumentation contributes to a growing corpus. Each trial under thinner instrumentation contributes less and is harder to retrofit. The principle protects compound returns on existing investment in dispatcher/telemetry infrastructure.

## Reversibility cost

- **Removing instrumentation later** (if it proves not useful): low. Delete enum values, simplify classifiers, drop telemetry fields. Backfill is forward-only — no archeology needed.
- **Adding instrumentation later** (if minimum-viable was chosen and proves insufficient): high. Re-run trials with updated dispatchers, re-label corpus from raw outputs (if persisted) or re-dispatch entirely. Some signal may be unrecoverable if model versions have drifted.

The asymmetry justifies the default toward instrumentation.

## Revisit if

This ADR is value-shaped but has measurable triggers for re-evaluation:

- **(a) Maintenance overflow**: schema and classifier maintenance for diagnostic taxonomies exceeds 25% of dev time on input-pipeline features for >3 sprints. (Sprint here = roughly one week of dev focus.) If this fires, the principle's cost basis has changed — simplification of specific taxonomies becomes warranted.
- **(b) Strategic resolution**: a proprietary arbiter / severity-remapper is shipped that uses diagnostic data. ADR is then updated to reflect that the strategic bet paid off (or, if the proprietary mechanism uses a different signal, that the bet was wrong). Either outcome retires the "future optionality" justification.
- **(c) Categorical noise**: trials show diagnostic taxonomy fields populated identically (>95%) for >100 runs, indicating the categories don't actually distinguish anything observable. Specific taxonomies that fail this test should be simplified; the principle is not invalidated, but its application to that taxonomy is.

  > **Trigger (c) has data, 2026-09-13 — measured over 1687 findings, 599 files.**
  > No field reaches the 95% bar, so the trigger has not formally fired. But the
  > distributions are degenerate enough to act on:
  > `code_path_type` is **54.2% "other"**; `specificity` is **72.3% "high"**;
  > `category` is **57.7% "logic"**, and 65% of those `logic` titles match none of ten
  > standard defect classes because the titles name project-specific symbols.
  > `scope` is the only field carrying real signal (function 64.9% / module 22.4% /
  > expression 10.9% / system 1.8%).
  >
  > Separately, 23 stored values are **outside their declared union** — `category:
  > "error_handler"` and `category: "test"` (both `code_path_type` members),
  > `code_path_type: "system"` (a `scope` member), `specificity: "medium"`. Models
  > cross-contaminate adjacent enums because the prompt lists them on adjacent lines.
  > Fixed 2026-09-13 in `lib/parse-severity-attrs.ts`, which validates instead of
  > casting and records every departure as `alias`, `fallback` or `missing`.
  >
  > This ADR wrote its own abandonment criterion in May and the data arrived in
  > September. That is the mechanism working, not failing.
- **(d) Backfill exhaustion**: if the team finds itself spending more time backfilling diagnostic schemas to old runs than capturing new data, the schema design has gone wrong — pause new instrumentation, fix the schema, then resume.

## Consequences

**Positive:**

- Names the principle that has been operating implicitly since persist-raw (PR #29).
- Provides defense for future "instrument vs simplify" forks without ad-hoc re-derivation. New design forks can cite this ADR by number rather than re-arguing the pattern.
- Aligns with ADR 015 (decisions reviewed for testability) by making this principle's value-shaped status explicit.
- Aligns with ADR 011 (self-validation prohibition) — captures evidence as it's produced, doesn't allow retroactive synthesis to fill gaps.
- Reduces decision-cost of design forks involving telemetry / classification / categorization choices: the default is clear.

**Negative:**

- Risk of instrumentation overhead bloating runtime / build time / dev attention. Mitigated by the (a) "Revisit if" trigger on maintenance %.
- Risk of becoming a rationalization for over-engineering ("we're capturing this for future IP!" when the data has no plausible future use). Mitigated by the **"plausibly useful for future konsensu-proprietary decision-making"** clause — not just "useful for some debug session". The plausibility test should be statable in terms of a specific question the data is positioned to answer.
- Some existing classification logic and telemetry schemas may not currently meet the "diagnostics-as-IP" bar — they may have been added for minimum-viable feature support. Backfill review is meta-work; per ADR 015's precedent, backfill is deferred and not allowed to block live code work.

## This ADR's own self-application (per ADR 015)

- **Could empirical data change this decision?** Indirectly — see "Revisit if" triggers. Mostly value-shaped with measurable abandonment criteria.
- **Values protected:** diagnostic-first culture, future IP optionality, asymmetric reversibility cost handling, compounding-evidence dynamics.
- **Reversibility cost:** low — could be superseded by a counter-ADR that proposes "instrumentation must be tied to a specific automated behavior in the same release" or similar tightening.
- **Revisit if:** triggers (a)-(d) above.

## Provenance

- 2026-05-06 design fork in input-quality-hardening v1.1 → v1.2 (Rev 9 from cross-vendor critique synthesis at `docs/research/2026-05-06-spec-critique-cross-vendor.md`). Sonnet's argument verbatim: *"Binary `producing / non-producing` is sufficient for v1.1 action (quarantine). The 4-way taxonomy adds maintenance without changing the decision. Defer taxonomy until per-category remediation paths exist."*
- User decision (this conversation, 2026-05-06) to keep 4-way (now 5-way with `unclassified`) explicitly grounded in: "we're building empirical foundation now, and diagnostics ARE the foundation; if the future goal is to build IP / proprietary arbiter, this helps; severity differs across companies, capturing the structural shape of provider failure modes is part of the corpus we'll need." Explicit instruction: canonicalize the principle so it doesn't need to be re-derived per fork.
- Operationalizes the latent pattern visible in PR #29 (persist-raw motivated by trial #4's diagnosis bottleneck), trial #4/#5 design (diagnostic data capture as primary purpose), and cross-vendor critique methodology (instrumenting design choices, not just code).
- Cross-references: ADR 011 (self-validation prohibition: evidence captured at production time, not retroactively), ADR 015 (decision-shape testability), ADR 010 (score-based plateau halt is the type of mechanism diagnostic-as-IP data positions konsensu to design proprietarily later).

## Backfill (deferred)

Existing classification, telemetry, and dispatcher logic should be reviewed for whether they serve diagnostics-as-IP or just minimum-viable feature support. Specific candidates flagged for backfill review:

- `lib/openrouter-catalog.ts` `reasoning_channel_semantics` field — should the catalog also record `observed_classification_history` for diagnostic continuity?
- `lib/telemetry.ts` per-provider span schema — does it record decision-boundary trace (which classifier heuristic fired) per ADR 018, or just the outcome?
- Trial replay artifacts (`runs/<UUID>/`) — schema currently fixed at trial-design time; should support post-hoc field additions for retroactive diagnostic enrichment.

Per ADR 015's precedent, backfill is **explicitly deferred** and not allowed to block live code or new spec work. Backfill PRs land after current spec-implementation cycles, not before.
