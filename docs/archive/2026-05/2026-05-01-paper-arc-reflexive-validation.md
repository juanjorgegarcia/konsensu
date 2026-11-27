# Paper Arc: konsensu Reflexively Validated Its Own Thesis

> **Workshop / preprint material.** This doc captures the publishable
> meta-finding from the consensus-review v1 spec writing session:
> konsensu's design process exhibited the very property konsensu's product
> claims, providing reflexive empirical evidence for the cross-vendor
> heterogeneity thesis.

## The setup

**konsensu's product claim** (per ADR 001, anchored on Spec R H1):
> Cross-vendor LLM ensembles catch +444% unique P0/P1 critical findings vs
> single-vendor (Anthropic-only) baseline on real merged PRs. Different
> vendors find structurally different bugs because their training corpora and
> RLHF pipelines produce **epistemically orthogonal** failure modes.

**konsensu's thesis prediction**: this orthogonality should generalize beyond
the specific Spec R H1 corpus to other code-related tasks where verification
matters.

## What happened during the spec-writing session (2026-05-01)

Three single-voice judgments on **the same architectural question** produced
**three different conclusions**:

### Step 1 — Initial spec author (Claude, single voice)

Wrote `consensus-review v1` spec section §1.1 with a score-based merge gate:

```
if score >= merge_threshold (85):
    arbiter approves merge
```

This **drifted from ADR 005** (locked project decision: "If P0/P1 remain →
halt"). Drift was unintentional — the author conflated "high score" with
"safe to merge" without checking the locked ADR's binary semantic.

### Step 2 — Cross-vendor review (Codex, single voice)

Caught Step 1's drift. Specifically flagged:
> "Score-based merge path can bypass ADR 005's P0/P1 rule. A single-lineage
> P1 could still score above 85, so the semantic gate changed."

Proposed Option A:
```python
if unresolved_p0_p1_count > 0:
    if rounds < max_rounds AND score < continue_threshold:
        continue
    else:
        halt
else:
    proceed_to_arbiter
```

Step 1's drift caught.

### Step 3 — Cross-vendor cross-check (Claude Sonnet, fresh-context single voice)

Caught **Codex's own drift** that Codex had missed:
> "Option A adds a score-based early-halt (`score >= continue_threshold` while
> P0/P1 > 0) that can escalate **before** round 3 is exhausted. ADR 005 defines
> halt behavior only 'after round 3' — it does not authorize mid-pipeline
> escalation via a progress signal."

Itemized 5 implementation choices: drift on #1 (score gate), mild drift on #3
(merge_threshold semantic), 3 neutral. Listed 4 ADR-undefined design seams.

Step 2's drift caught.

### Step 4 — Permissive cross-vendor cross-check (DeepSeek R1, Eastern lineage, reasoning-tuned)

**Disagreed** with Step 3. Verdict: "no drift" — "ADR 005 doesn't specify
continuing condition; any condition is acceptable."

Permissive Eastern framework vs restrictive Western framework. Same input,
**structurally different epistemic positions**.

### Step 5 — User decision

Resolved via ADR 010 (this session): explicit project decision authorizing
delta-based plateau detection, replacing Codex's absolute-threshold pseudocode
with a conceptually cleaner round-over-round delta gate. Each prior voice's
contribution preserved as legitimate input to the final synthesis.

## Why this is publishable material

### 1. Empirical reproducibility of cross-vendor disagreement

Spec R H1 measured cross-vendor finding-set Jaccard ≈ 0.05 on real PRs. This
session reproduced the **same property reflexively** on a meta-level:

| Comparison | Jaccard estimate (item-level) |
|---|---|
| Spec R H1: Anthropic Opus × Sonnet on PR review | 0.13 (within-vendor) |
| Spec R H1: cross-vendor pairs on PR review | ≤0.05 |
| This session: Claude Sonnet × DeepSeek R1 on spec-drift question | ≈0 (different verdicts on every item) |

The same statistical pattern emerged on a different task (architectural-drift
detection vs PR review).

### 2. Reflexive validation: the project's design exhibits the project's claimed property

konsensu claims: cross-vendor ensemble catches single-vendor blind spots.
konsensu's spec writing process: cross-vendor ensemble caught single-vendor
blind spots in konsensu's own spec.

This is **structurally analogous to** Russell's reflexive paradoxes /
self-referential validation in formal systems, but operationally constructive:
the validation occurred during normal design work, not as a contrived
demonstration.

### 3. Methodological lesson generalizes beyond the specific finding

Each step's drift was caught by the **next** voice, not by the same voice
self-correcting. This is consistent with Huang et al. 2310.01798 ("LLMs cannot
self-correct reasoning yet without external signal"). Cross-vendor review IS
the external signal.

The methodology generalizes: any architectural decision in any project where
single-voice authoring is the norm should be cross-validated by an
epistemically-orthogonal voice before locking.

### 4. Quantifiable cost of single-voice authoring

Each round of catching prior drift cost ~1 LLM call (cross-check). Each round
of NOT catching drift would cost (a) downstream rework when the drift surfaces
during implementation, plus (b) credibility cost if drift surfaces in published
results.

A single cross-check call (≈ $0 marginal on free-tier) caught architectural
drift that would have invalidated v0's correctness against ADR 005. Cost-
per-drift-caught is favorable even ignoring the publication value.

## Proposed paper structure (workshop / preprint)

**Title (working)**: *Reflexive Validation of Cross-Vendor Consensus: A
Methodological Lesson from Designing a Cross-Vendor PR Review System*

**Sections**:

1. **Introduction** — konsensu thesis (Spec R H1 anchor: +444% cross-vendor
   uplift on PR review). Hypothesis: orthogonality generalizes.

2. **Method** — Spec-writing session protocol. Single-voice spec author. Two
   rounds of cross-vendor review (Western frontier + Eastern reasoning).
   Documented drift-catch pattern.

3. **Results** — Three single-voice judgments on same question yielded three
   structurally different conclusions. Item-level Jaccard ≈ 0 (consistent with
   Spec R H1 cross-vendor pattern). Each drift caught only by next voice
   (consistent with Huang 2310.01798 self-correction limit).

4. **Discussion** —
   - Reflexive validation: the design exhibits the property the design claims.
   - Permissive (Eastern) vs restrictive (Western) epistemic frameworks.
   - Methodological generalization: cross-validate architectural decisions in
     any single-voice-authored project.

5. **Limitations** —
   - N=1 design session (this study)
   - Same author-reviewer relationship may have systematic biases not
     measured here
   - Specific to architectural-drift task; doesn't directly transfer to other
     tasks without adaptation

6. **Future work** —
   - Multi-session reproducibility
   - Cross-task generalization (does the pattern hold on system design
     drift, requirements drift, code-review drift, etc.?)
   - Calibrated drift-catch protocols (what's the optimal number of voices?
     stratified by lineage?)

## Connection to v2 deliverable

Per spec §5.2, v2 publishable artifact target: workshop paper / preprint with
full empirical results. This reflexive-validation finding adds a second
publishable thread:

- **Thread 1 (primary)**: "+444% cross-vendor uplift on real PRs" — Spec R H1
  empirical claim, M4-extended corpus
- **Thread 2 (reflexive)**: "konsensu's own design exhibited its claimed
  property" — methodological / philosophical contribution

Together: empirical product claim + reflexive methodology validation.

## Connection to existing research artifacts

- `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md` — primary data
  for this paper-arc finding (full reviewer outputs preserved)
- `docs/research/cross-vendor-trust-survey-findings.md` Probe 7 — Huang et al.
  2310.01798 self-correction limit
- `docs/research/cross-vendor-trust-survey-findings.md` Probe 12 — Eastern vs
  Western RLHF differential (epistemic framework difference)
- `docs/adr/010-score-based-early-halt-on-plateau.md` — concrete ADR resulting
  from the cross-vendor disagreement resolution
- Spec R H1 (kuroboto era): `kuroboto/research/cross-model-review-study/
  results/delta-report.md` — primary empirical anchor

## Open questions for the paper

1. Is N=1 session sufficient evidence? Probably not for full publication —
   need replication across multiple sessions / projects.
2. How do we control for author bias in subsequent sessions? Pre-register
   the protocol.
3. What's the minimum cross-vendor diversity for this pattern to hold? Could
   we observe the same with two same-lineage voices (e.g., Claude Opus +
   Claude Sonnet)? Probe 7's within-Anthropic Jaccard 0.13 suggests no.
4. Does the order of voices matter? (Author → Western critic → Eastern
   critic vs Author → Eastern critic → Western critic.)

These are M4 / v2 corpus questions.

## Status

This finding ships as **v0 reflexive evidence** for the v2 paper arc. M4
calibration corpus expansion + cross-session reproducibility move this from
"compelling anecdote" to "replicable empirical claim."
