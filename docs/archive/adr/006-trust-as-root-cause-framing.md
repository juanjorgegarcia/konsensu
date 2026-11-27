# ADR 006: Frame trust as reviewer-cost reduction, not model accuracy

**Status:** Accepted — refined 2026-05-04 (dual-axis precision+recall framing added per H1; see §Update history)
**Date:** 2026-05-01 (initial); 2026-05-04 (recall axis refinement)

## Context

The autonomous code agent space (Devin, OpenHands, AutoGPT-derivatives, IDE-integrated agents) has high-capability published results that do not translate proportionally to adoption. Frontier scores on SWE-bench Verified climbed from ~13% (Mar 2024) to >70% (Q4 2025), yet GitHub Octoverse and Stack Overflow Developer Survey adoption telemetry show AI-suggested code acceptance plateaued well below benchmark accuracy. Capability improved faster than adoption did.

The dominant published framing measures *correctness* (pass-rate, exact-match, test-pass). What blocks adoption is upstream of correctness: the human reviewer cannot cheaply verify whether the agent did the right thing. A confidently-wrong agent output is worse for adoption than a confidently-uncertain one — even if accuracy is identical.

This is not just a semantic distinction. It changes what gets measured, what gets optimized, and what claims are made publicly:

| Framing | Default metric | Optimization target | Claim shape |
|---|---|---|---|
| Capability | Pass@k, exact-match | Get to higher SWE-bench Verified | "Our agent is N% accurate" |
| **Trust** | Reviewer-minutes per merged PR | Reduce verification cost at fixed accuracy | "Our pipeline reduces reviewer cost by N%" |

Devin postmortems (Answer.AI April 2024, others) and METR's "Measuring AI Ability to Complete Long Tasks" (50% time-horizon paper) converge on this framing: variance is enormous task-to-task, per-task verification is required, and the bottleneck is the verifier not the agent.

## Decision

konsensu **frames trust as reviewer-cost reduction, not model accuracy**:

> **Operational definition (working):** *Trust* = the marginal cost (in human reviewer-minutes) required to verify an autonomous-agent output to the same confidence the reviewer would have for a same-LOC patch from a known-good human collaborator. A trust-improving intervention reduces this marginal cost.

Telemetry, ADR justifications, public claims, and the eventual paper all use this framing. Capability metrics (SWE-bench, HumanEval) are reported as **context**, not as **headline**. The headline metric is reviewer-minutes-saved per PR or per finding-class.

### Trust is dual-axis, not precision-only (refined 2026-05-04)

The operational definition above frames *trust* as a joint function of **two** reviewer-cost components, not one:

1. **Precision axis** — reviewer-minutes spent triaging findings. A high-recall noisy ensemble inflates this (every false positive is triage time spent). Mitigation: per-finding precision matters.
2. **Recall axis** — reviewer-minutes spent **post-merge** investigating incidents whose root cause was a finding the ensemble missed. A low-recall clean ensemble inflates this (every escaped bug is incident-review time spent later). Mitigation: per-bug-class recall matters.

These axes are **jointly optimized**, not traded off as OR. A trust-improving intervention must reduce **total** reviewer-cost (precision-axis triage + recall-axis incident review), not just one component. Single-axis optimization can mask offsetting losses on the other axis — a system that drops noise to zero by also dropping real findings is not trust-improving.

The earlier framing in §"Concrete consequences for measurement" ("Precision matters more than recall") was a precision-axis-only reading of a dual-axis quantity. It is superseded by the dual-axis framing per **H1** (konsensu-side reformulation derived from the 2026-05-04 external review with an external reviewer — see §Update history and `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §3 H1).

### Concrete consequences for measurement

- "Cross-lineage uplift" is reported as **delta-findings × estimated triage cost**, not just count of extra findings
- **Precision and recall are joint optimization targets, not traded off as OR.** Per dual-axis framing above:
  - High-recall noisy ensemble → increased per-PR triage cost (precision-axis loss)
  - Low-recall clean ensemble → increased per-incident review cost (recall-axis loss)
  - Trust improvement = reduce **total** reviewer-cost across axes; either-axis-only optimization can mask offsetting loss on the other
- Cost proxies must cover both axes:
  - **Precision proxy:** findings-per-PR-acted-on rate (% of findings the reviewer agreed with vs dismissed)
  - **Recall proxy:** post-merge incident attribution rate (% of incidents traceable to a finding the ensemble could have caught but did not)
- Cost-per-trusted-merge becomes a primary metric, not just cost-per-call

## Consequences

**Positive:**
- Reframes debate from "which model is best" (a vendor-locked argument) to "which configuration delivers most trust per dollar" (a vendor-agnostic argument konsensu wins on)
- Aligns with adoption-blocking bottleneck per published evidence
- Differentiates from capability-focused competitors (Devin, Cursor) and capability-focused benchmarks (SWE-bench leaderboards)
- Justifies measurement effort that pure capability work skips (per-finding precision, triage time)

**Negative:**
- "Trust" is a contested word with overloaded meaning (alignment safety, factual reliability, calibration, etc.) — risk of definitional drift if not carefully scoped
- Measuring reviewer-minutes-saved requires either A/B testing with humans (expensive) or proxies (e.g., findings-per-PR-acted-on as a calibration target)
- Capability-focused communities may dismiss the framing as soft

**Neutral:**
- The Spec R primary data already supports this framing — the +444% extra findings only matter if they are actually true positives at acceptable triage cost. M3 did not measure precision; this gap is acknowledged and is the first item in Spec R v2 priorities.

## Empirical citation

- METR "Measuring AI Ability to Complete Long Tasks" 2025 — 50% time-horizon paper, variance argument
- Devin/Answer.AI postmortem April 2024 — recurring "agent confidently completes wrong task, human can't tell" pattern
- See [Probe 1 + Probe 6 in research findings](../research/cross-vendor-trust-survey-findings.md) — full citation thread including Kadavath et al. (LMs Mostly Know What They Know) on calibration degradation under agent settings
- Defendable counter (Probe 6): if capability ceiling is the actual bottleneck (not trust), cross-vendor consensus does not help. konsensu accepts this as a scenario where the product does not apply, not as a refutation of the core thesis.
- 2026-05-04 — an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`). the reviewer's provocation "qual é o grande problema? achar ou validar?" framed the question as OR; konsensu's reformulation in H1 (joint AND, not OR) drove the dual-axis refinement above. Attribution: the AND-not-OR formulation is konsensu-side, not the reviewer's literal claim. Stage 2 validation pending.

## Update history

### 2026-05-04 — Recall axis refinement

**Trigger:** an external reviewer external review (2026-05-04). the reviewer's question "qual é o grande problema? achar ou validar?" set up the choice as OR; konsensu (user) reformulated as **AND, not OR**, captured in `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §3 H1.

**Pre-refinement gap (the actual bug):** ADR 006's original "Concrete consequences for measurement" bullet — "Precision matters more than recall — a high-recall but high-noise ensemble *increases* reviewer cost" — was a single-axis reading. It treated precision-axis cost (per-finding triage time) as the only reviewer-cost dimension while ignoring recall-axis cost (post-merge incident review time when the ensemble misses real bugs). Empirically, both dimensions translate into reviewer-minutes; treating only one as load-bearing distorts the trust framework.

**Change scope:**
- §Decision: added subsection "Trust is dual-axis, not precision-only" articulating both axes and the joint-optimization rule.
- §Concrete consequences for measurement: replaced the precision-only bullet with a dual-axis bullet that names both losses and gives a proxy for each (findings-per-PR-acted-on for precision; post-merge incident attribution rate for recall).
- §Empirical citation: added an external reviewer 2026-05-04 reference with attribution honesty (AND-not-OR is konsensu-side reformulation, not the reviewer's literal claim).

**Why this is refinement, not supersede:** the operational definition of *trust* (marginal cost in human reviewer-minutes) is **preserved** unchanged. What changed is the sub-claim about which *dimension* of reviewer-cost dominates. The original headline framing — capability vs trust, reviewer-cost as headline metric — survives intact. Refinement only corrects a one-sided sub-claim within the trust definition.

**ADR 015 classification of the refinement:** [hybrid].
- The dual-axis framing itself is **[value]** — a methodological choice about *what* to measure (both axes, jointly).
- The relative weights of precision-axis vs recall-axis costs in any given product configuration are **[hypothesis]** — testable via M4+ calibration when reviewer-cost telemetry exists. Predicted observation: in the kuroboto_zero_cost preset on real-world PR distributions, recall-axis cost is non-trivial (>20% of total reviewer-minutes attributable to post-merge incident review). Falsification: if M4+ telemetry shows recall-axis cost <5% across N>30 production PRs, the dual-axis framing is over-engineered for konsensu's actual operating regime, and a precision-only readback is acceptable.
- Evidence pointer: M4+ telemetry (TBW), `runs/<run-id>/reviewer-cost.json` proxy schema (TBW).

**Provenance attribution:** the AND-not-OR formulation is **konsensu-side reformulation** of the reviewer's OR-framed question ("achar ou validar?"). It is **not** the reviewer's literal position. User intends to validate the reformulation in a Stage 2 follow-up conversation with the reviewer (tracked in `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §5 step 5). If Stage 2 reveals the reviewer disagrees with the AND framing, this update may itself need revision.

### 2026-05-10 — Reviewer-H1 AND-not-OR framing operationally validated by cross-vendor cohort

**Trigger:** 2026-05-10 cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) tested 6 hypotheses across 13 perspectives spanning 10 LLM lineages with active contra-evidence search. R-H1 (verifier-not-coder positioning) — 10/11 cohort NUANCED, supporting verifier-led with opt-in patch handoff. This operationally validates the AND-not-OR reformulation in §Trust is dual-axis (2026-05-04).

**Pre-update state:** §Trust is dual-axis (2026-05-04) articulated AND-not-OR as konsensu-side reformulation. Provenance noted: AND framing was not the reviewer's literal claim; Stage 2 validation pending.

**2026-05-10 evidence (operational, per ADR 011):**
The cross-vendor cohort independently converged on a verifier-led product wedge with optional patch-handoff (CodeRabbit pivot, Greptile demand, OpenHands data — cited in the synthesis). The AND framing is the architectural shape that realizes "find AND validate" without collapsing into either pure verifier (loses action) or pure auto-fix (loses independence). The dual-axis precision+recall framing maps directly:
- **Precision axis** (find side): cross-vendor consensus filters false positives that single-vendor verifier-only inflates.
- **Recall axis** (validate side): opt-in patch handoff is the verification-action surface that reduces post-merge incident review when ensemble misses are caught downstream.

**Verdict:** VALIDATED at the cross-vendor cohort level. Not validated empirically against reviewer-cost telemetry (M4 still pending); per ADR 011, cohort convergence is operational evidence, not validation evidence. The verdict's strength is that the cohort tested with active contra-evidence search and 10 of 11 still landed NUANCED toward AND.

**Refinement scope (none required — confirmation of Stage 1 framing):**
- The AND-not-OR framing in §Trust is dual-axis stands as written.
- §Empirical citation: appended 2026-05-10 synthesis reference.

**Stage 2 disposition:** the reviewer Stage 2 not held. User 2026-05-10: resolve solo. The cohort cross-validation surrogate is the empirical anchor; Stage 2 with the reviewer would have been one additional perspective on top of the 13-perspective cohort.

**ADR 015 classification preserved.** The dual-axis [value] component is confirmed by cohort convergence (not falsified). The [hypothesis] component (specific axis weights in real telemetry) remains open at M4+.

### 2026-05-12 — Convergence is signal, not action

Trigger: N=10 V1↔V2 batch (memory `project_v1_over_approval_pattern_2026_05_11`)
showed V1 over-approval — 9/9 PRs approved with confidence stuck at ~0.85 —
driven by the convergence-downgrade rule clearing the P0/P1 gate when
single-lineage findings were demoted to P2.

Pre-update state: convergence-downgrade rule (PR #34) ran as preprocessing
between aggregation and scoring, mutating severity.

Change scope: rule deleted. Replaced with `annotateConvergenceMetadata`
which attaches a `convergence_strength` band (high/medium/low) as evidence;
the arbiter weighs the band alongside reasoning content.

Why amendment, not supersede: ADR 006's dual-axis precision+recall framing
is preserved unchanged. What changed is one specific rule that violated the
joint-optimization discipline (precision gain at recall cost — exactly the
failure mode the §Trust-is-dual-axis section predicts). The principle itself
is reinforced.

Principle generalization: preprocessing layers between providers and arbiter
MUST produce evidence the arbiter consumes; they MUST NOT make verdict-
shaping decisions (severity mutation, finding suppression). This applies
forward to Spec B (devil-advocate round, brainstormed) and any future
preprocessing.

ADR 015 classification: [hybrid]. The principle is **[value]**
(methodological — verdict belongs at the arbiter). The expected recall
recovery is **[hypothesis]** (testable on the M4 corpus after implementation
— predicted: post-change PR halt rate on the N=10 set increases from 0/9 to
≥3/9; falsification if no recall recovery is measurable across N≥30 PRs).

Consequence of non-amendment: without this entry, the convergence-downgrade
rule remains in place, V1 continues to rubber-stamp, and the V2 default-flip
decision (STATE.md Open Gap #2) stays blocked on a noisy baseline.

Implementation: 2026-05-12 convergence-as-signal-design.md (spec) plus this
branch's implementation commits.
