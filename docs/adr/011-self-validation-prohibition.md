# ADR 011: Self-validation prohibition — operational dogfood ≠ validation evidence

**Status:** Accepted. Unconditional — this is a bias firewall, and a firewall with
an expiry date is not one. May be *extended* by a later decision; may not be relaxed.
**Date:** 2026-05-01

> **This document is a pre-registration artifact and its date is the point.** It was
> written on 2026-05-01, before Phase 3 dispatch, before any finding data existed —
> see §Provenance. A bias policy written before the data is evidence of method; the
> same policy written afterwards is evidence of nothing. Do not rewrite the decision;
> extend it in a successor if it needs to change.

## Context

konsensu's central claim — Spec R H1, +444% unique P0/P1 cross-lineage findings over an
Anthropic-only baseline — **is the claim under test, not an established result.** It
requires evidence sources that don't bake bias into the very measurement they claim to
validate. (Updated 2026-09-13: the original wording called this "konsensu's empirical
thesis" as though settled. It is the untested union leg, and testing it is the purpose
of the current research programme.)

Two ways konsensu could plausibly use konsensu PRs as data:

- **(A) Operational dogfood**: run konsensu locally on a konsensu PR before merge — sanity check, UX feedback, crash detection, score readability test.
- **(B) Validation evidence**: cite konsensu-on-konsensu finding rates in published claims, calibrate severity weights from konsensu-on-konsensu false-positive distributions, etc.

Use (A) is healthy industry practice (TypeScript compiles itself; Bun is built with Bun) and surfaces real bugs in real workflows. Use (B) is methodologically poisoned for konsensu specifically because of three compounding effects.

### Three biases that contaminate self-validation

1. **Single-author labeling bias** — already documented in `test/fixtures/smoke-pr-synthetic/README.md:33-34` as the reason we use synthetic PRs over personal PRs from `kuroboto` / `PoeAltCrafter`. Author-as-labeler conflict means the ground-truth bug set is whatever the author *thought* was a bug at PR time — selection bias by construction. Konsensu PRs inherit this in full.

2. **Adversarial training contamination** — once we know konsensu reviews konsensu PRs, we subconsciously avoid coding patterns we know it catches and underrepresent patterns we know it misses. This isn't dishonesty; it's normal optimization that invalidates the benchmark.

3. **Confirmation bias feedback loop** — when konsensu flags X in a konsensu PR and we disagree, the temptation is to "fix" konsensu's category/weight rather than accept the finding. This corrupts the categorization scheme to fit our codebase, eroding generalizability.

The +444% headline only holds if the dataset producing it is independent of the system under test. Self-validation can't satisfy that.

## Decision

**Operational dogfood (A) is permitted from day 1.** Run konsensu on konsensu PRs operationally — for dev workflow, UX surfacing, sanity check. No restriction.

**Validation/calibration use (B) is prohibited in any published claim.** Specifically:
- Severity weights (P0=40, P1=15, P2=5, P3=1, currently `[hypothesis]` in `lib/score.ts`) **MUST NOT** be calibrated against konsensu-on-konsensu finding distributions.
- The +444% number, accuracy claims, false-positive rates, precision/recall — all such empirical claims **MUST** cite external blind-benchmark provenance only.
- Phase 7 BugsInPy 20-PR baseline (per implementation plan) is the formal v0 benchmark. Future external benchmarks (OSS PRs from unrelated projects, third-party code-review datasets) extend it.

**There is one observational use of self-PRs that is not (B):** measuring *disagreement* between vendors on konsensu code (e.g., "P0 finding flagged only by Eastern lineages") is a descriptive observation, not an accuracy claim. This is permitted but must be framed and labeled as observational, not as validation. Reserved for nuance; default to forbidding self-data in published numbers.

## Why — product side

- **Day-1 usability**: we want konsensu on konsensu PRs as soon as Phase 4 ships (CHECKPOINT 2: full review→autofix loop). Banning operational dogfood would cripple the dev workflow and contradict ADR 008's "we'll go public when we've used it ourselves" implication.
- **Bug discovery yield**: real PRs are richer fixture data than synthetic ones. Operational runs surface CLI ergonomics issues, artifact format papercuts, and subprocess flakiness that synthetic fixtures miss by design.
- **Credibility signal**: "we use konsensu on konsensu" is meaningful — but only as a UX statement, not as a benchmark.

## Why — data side

- **Bias firewall before data exists**: deciding this *before* collecting data prevents post-hoc rationalization. The worst form of bias is choosing the methodology after seeing the result.
- **Generalizability is the whole point**: konsensu's value claim is that it catches bugs *other reviewers miss across many codebases*. Calibrating against one codebase (especially one written-by-Claude codebase) reduces it to "Claude reviews Claude code with help from other vendors" — a much weaker claim than the thesis.
- **Reproducibility for public release (ADR 008)**: when we go public, third parties must be able to run our benchmark methodology and get comparable numbers. External benchmarks satisfy this; self-validation does not.

## Consequences

**Operational implications (low cost):**
- Phase 4+ konsensu CLI usable on this repo's PRs from day 1
- A future `runs/` directory entry from a konsensu PR is fine — it's not a benchmark artifact
- `.gitignore` already excludes `runs/` so this is automatic

**Validation implications (low cost, high integrity):**
- Phase 7 BugsInPy work proceeds as planned per implementation plan
- Any future README/paper/blog claim citing accuracy MUST link to an external benchmark run
- Documentation discipline: when a Phase 7+ result table shows `+X% findings vs baseline`, the methodology section names the dataset and confirms it's external

**Documentation implications:**
- `README.md` in any public release MUST include a "Methodology" section noting this separation
- Future ADRs about validation methodology revise/extend this one explicitly per ADR conventions

## v0 → vN revisit

This decision is binding for v0. Possible revisit triggers at vN:
- We accumulate >100 external-benchmark runs and want to add observational self-PR signals as supplementary data (not primary) — would extend, not supersede.
- Industry practice on self-validation in code-review tools shifts (currently no clear standard exists; this ADR is opinionated).
~~- A specific stakeholder (Anthropic, academic reviewer, etc.) requests methodology
revisions for credibility.~~ **Struck 2026-09-13.** This was a loophole. A reviewer asking
for a *weaker* bias policy is not a scenario worth pre-authorising, and pre-authorising it
undermines the firewall's only job.

Until then: external blind benchmarks for claims, operational dogfood for everything else.

## Provenance

- Concern raised by user during Phase 3 kickoff (2026-05-01), before Phase 3 dispatch began — captured *before* dispatching subagents that might generate self-fixture data.
- Reinforces existing decision in `test/fixtures/smoke-pr-synthetic/README.md:33-34` (synthetic over personal PRs) and extends the same logic from fixture choice to validation-evidence policy.
- Does not contradict ADR 008 (public release deferred); refines what "telemetry + reference impl stabilize" means in practice.
