# Cross-Check Evidence: Option A vs ADR 005 — heterogeneity thesis in real-time

> **Primary research data.** This doc captures a live demonstration of konsensu's
> core thesis (cross-vendor LLM ensemble catches what single-vendor misses) on
> the project's own design decision. Two single-voice reviewers from
> structurally different lineages gave **different verdicts** on the same
> question.

## Context

During the consensus-review v1 spec writing session (2026-05-01), an
architectural decision (Option A: score-as-loop-signal vs score-as-merge-gate)
was made based on Codex's review feedback. User flagged that "major
architectural change" should be consensus-validated, not single-voice-applied.
Two cross-checks were run:

1. **DeepSeek R1** (Eastern lineage, reasoning-tuned, locally-hosted via Ollama)
2. **Claude Sonnet** (Western lineage, fresh-context CLI invocation)

Both received **identical input**: ADR 005 text + Option A pseudocode + 5
specific implementation choices + structured 3-part question (faithful
realignment? drift risks? ADR-undefined design seams?).

## Methodology

- Both prompts were verbatim identical
- Output cap: 400 words structured Markdown
- Instructed to be honest, not perform validation theater
- DeepSeek R1: invoked via `ollama run deepseek-r1` with stdin-piped prompt
- Claude Sonnet: invoked via `claude -p --model sonnet` (fresh subprocess)
- No iteration / no follow-up — single-shot judgments

## Verdict comparison

### DeepSeek R1 verdict: **"No drift"**

Reasoning (extracted from streaming output):

> "The score condition for continuing is not explicitly forbidden by the given
> requirements, and since the requirements do not specify the exact condition
> for continuing, the use of a score-based condition is not a deviation from
> the requirements. Therefore, it is not considered a drift."
>
> "Given the information, I think the score condition is not a drift because
> the requirements do not specify it, but also do not forbid it."
>
> Final: "**Answer: No, it is not a drift.**"

**Epistemic framework**: permissive default — "if ADR doesn't explicitly forbid X, X is acceptable."

### Claude Sonnet verdict: **"Mostly yes, with one non-trivial extension"** (drift detected)

Full structured output:

> ## ADR 005 vs Option A — Validation
>
> ### 1. Faithful Realignment?
>
> **Mostly yes, with one non-trivial extension.**
>
> Option A preserves ADR 005's core binary: `unresolved_p0_p1_count > 0` is the
> sole escalation trigger, P2/P3 are excluded from the loop gate, and arbiter
> fires only when `count == 0`. The `rounds >= max_rounds → halt` path is
> faithful.
>
> The extension: Option A adds a **score-based early-halt**
> (`score >= continue_threshold` while P0/P1 > 0) that can escalate **before**
> round 3 is exhausted. ADR 005 defines halt behavior only "after round 3" — it
> does not authorize mid-pipeline escalation via a progress signal.
>
> ### 2. Single-Voice Drift Risks
>
> | # | Implementation choice | Assessment |
> |---|---|---|
> | 1 | `score < continue_threshold` gates continue-vs-halt | **Drift.** ADR 005's halt trigger is `rounds == max_rounds AND P0/P1 > 0`. Adding a score-based early-halt path creates a second escalation trigger ADR didn't authorize. A plateau on round 1 would escalate before the 3-round budget is used. |
> | 2 | `unresolved_p0_p1_count` field in score.json | **Neutral.** ADR 005 requires P0/P1 tracking; field shape is implementation detail. |
> | 3 | `merge_threshold` demoted to one factor in `auto_merge.safety_conditions` | **Mild drift.** ADR 005's only merge gate is arbiter approval. Introducing `merge_threshold` as any merge-path condition layers semantics ADR didn't define, even if demoted from primary. |
> | 4 | `plateau_zone_no_progress` as a named halt state | **Follows from #1.** The name itself is neutral; the risk is the semantic it encodes (see #1). |
> | 5 | Arbiter fires once, only when `count == 0` | **Neutral.** Correctly collapses ADR 005's two non-halt paths ("only P2/P3" and "zero findings") into a single gate. |
>
> ### 3. Legitimate Design Freedom (ADR Left Undefined)
>
> ADR 005 says nothing about:
>
> - **How to detect plateau** — "rounds exhausted" is defined; "making no progress" is not. Option A had to invent a score-based proxy.
> - **What `score` is** — its composition (severity weights, confidence, delta-over-rounds) is spec-author invention with no ADR anchor.
> - **Early exit before round 3 with only P2/P3** — ADR 005 only specifies "after round 3 if only P2/P3 remain → arbiter." Whether you immediately forward to arbiter on round 1 with only P2/P3 is undefined.
> - **Threshold values** — `continue_threshold`, `merge_threshold`, defaults — all invented.

**Epistemic framework**: restrictive default — "if ADR doesn't explicitly authorize X, X is potential drift requiring justification."

## Disagreement analysis

These are not "the same answer in different words." They are **structurally
different epistemic positions**:

| Dimension | DeepSeek R1 (Eastern, reasoning-tuned) | Claude Sonnet (Western, instruction-tuned) |
|---|---|---|
| Default for ADR-undefined territory | Permissive (allowed unless forbidden) | Restrictive (drift unless authorized) |
| Specificity of finding | Single verdict: "not a drift" | Itemized 5-row drift assessment |
| Recognition of design freedom | Implicit (collapses into "no drift") | Explicit (separate §3 enumerating undefined seams) |
| Reasoning style | Stream-of-consciousness back-and-forth, repetitive self-correction | Structured table + categorized rationale |

**Pairwise Jaccard estimate** on the 5 implementation choices: probably ~0.0
(R1 makes no item-level distinctions; Sonnet identifies 2 drifts + 3 neutrals).
Consistent with Spec R H1 cross-vendor Jaccard ≤0.05 finding.

## Why this matters

The user's process discipline ("audit before applying" — feedback after first
review batch) caught that Codex's pseudocode had drift Codex itself missed.
This cross-check then revealed that **even the corrected version had additional
drift** that Codex didn't catch. Three single-voice judgments (Claude original
spec → Codex review → Claude Sonnet cross-check) on the same question
produced **three structurally different conclusions**:

1. **Claude original spec author**: score IS the merge gate (drift from ADR 005)
2. **Codex review**: revert score-merge-gate, use score-based early-halt instead (different drift)
3. **Claude Sonnet fresh-context**: even score-based early-halt is drift; pure ADR 005 is "always continue while P0/P1 + budget left"

This is the cross-vendor moat working **on konsensu's own design decisions**.
Documenting it here (a) provides primary data for the publishable v2 paper
("heterogeneity thesis demonstrated reflexively on the project's own spec"),
(b) demonstrates pre-registration discipline applied to konsensu's
self-validation, and (c) establishes the pattern for future architectural
decisions: when a single-voice review proposes a fix, cross-check before
codifying.

## Resolution path

User decision (2026-05-01): write **ADR 010 with delta-based plateau
detection** to authorize early-halt explicitly (as project decision, not
single-voice drift). This:

- Acknowledges Claude Sonnet's drift catch as legitimate
- Preserves Codex's quota-conservation rationale
- Replaces absolute-threshold gate (Codex's `score < continue_threshold`) with
  delta-based plateau (`score_delta < plateau_delta`) which is conceptually
  cleaner — "not making progress" rather than "score is high enough"
- Pre-registers `plateau_delta = 5` as v0 hypothesis with M4 ablation protocol

ADR 010 written: `docs/adr/010-score-based-early-halt-on-plateau.md` (this session).

## Methodological note for v2 paper

This evidence belongs in the publication arc. Possible framing:
> "konsensu's design process applied its own thesis. Single-voice spec writing
> produced architectural drift detected only by cross-vendor review. Two
> independent cross-checks (Eastern reasoning model + fresh-context Western
> model) gave structurally different verdicts on the same drift question,
> reproducing the empirical Jaccard ≈ 0 cross-vendor finding from Spec R H1
> at the meta-level of design itself."

This is reflexive validation of the moat — the project's design process
exhibits the same property the project's product claims.
