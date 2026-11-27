# ADR 010: Score-based early-halt on plateau detection (extends ADR 005)

**Status:** Accepted (extends ADR 005's halt clause)
**Date:** 2026-05-01

## Context

ADR 005 (2026-05-01) established the 3-round review→autofix cap with this halt
clause:

> After round 3:
> - If P0/P1 findings remain: halt automation. Tag PR with `konsensu-needs-review`.
> - If only P2/P3 remain: proceed to Opus 4.7 final arbiter step.
> - If no findings remain: proceed to Opus 4.7 final arbiter directly.

The clause defines halt behavior **after round 3**. It does not explicitly
authorize halting before round 3 even when autofix is making no progress.

During the consensus-review v1 spec writing session, two cross-vendor review
voices produced different verdicts on whether mid-pipeline early-halt drifts
from ADR 005:

- **DeepSeek R1** (Eastern, reasoning-tuned): "ADR 005 does not specify the
  continuing condition; any condition is acceptable. Not a drift."
- **Claude Sonnet** (Western, fresh-context): "Adding a score-based early-halt
  path creates a second escalation trigger ADR didn't authorize. A plateau on
  round 1 would escalate before the 3-round budget is used. Drift."

Full cross-check evidence in `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md`.

The user's empirical concern: "wasting 16 providers × 2 extra rounds = 32 LLM
calls per stuck PR" against free-tier quota is a real cost, especially with
OpenRouter free-tier rate limits already observed this session. Quota
conservation has operational value even when ADR 005 is technically permissive.

The cleanest resolution is to **explicitly authorize plateau-based early-halt
as a project decision** rather than leave it as undocumented spec-author
freedom. This converts implicit drift into explicit decision with provenance.

A second issue: Codex's original Option A pseudocode used **absolute-threshold**
plateau detection (`score < continue_threshold` to continue, else halt). This
is conceptually mismatched — it conflates "score is below merge-threshold" with
"autofix is making progress." A score of 65 on round 1 would early-halt even if
round 2 might have brought it to 90. The semantically correct concept is
**delta-based plateau** — "round-over-round score is not improving" — which
this ADR adopts.

## Decision

konsensu **may halt before max_rounds** under the following condition:

```python
# After round N >= 2 completes
if rounds < max_rounds AND unresolved_p0_p1_count > 0:
    score_delta = round_N.base_score - round_(N-1).base_score
    if score_delta >= plateau_delta:
        continue          # autofix making progress (default plateau_delta = 5 points)
    else:
        halt              # plateau detected; further rounds unlikely to help
elif rounds == max_rounds AND unresolved_p0_p1_count > 0:
    halt                  # rounds exhausted (preserves ADR 005 base behavior)
elif unresolved_p0_p1_count == 0:
    proceed_to_arbiter
```

**Round 1 always proceeds to round 2** if P0/P1 remain — there is no prior
round to compute delta against, so plateau detection cannot trigger.

**Plateau delta is delta-based, not absolute-threshold**: it measures
round-over-round PROGRESS, not absolute score level. A PR with round 1 score 30
that improves to round 2 score 45 (delta=15) continues; a PR with round 1
score 80 that stays at round 2 score 81 (delta=1) halts on plateau.

`plateau_delta = 5` ships as v0 `[hypothesis]`. M4 ablates against {3, 5, 8, 10}
to find the F1-maximizing default.

This ADR **extends** ADR 005, it does not supersede. ADR 005's `rounds == max_rounds`
behavior is preserved; ADR 010 adds an additional halt path before max_rounds
based on plateau detection.

## Consequences

**Positive:**
- Quota conservation: stuck PRs halt early, saving ~32 LLM calls per PR (16 providers × 2 extra rounds avoided)
- Faster wall-clock for clearly-stuck PRs
- Score acquires real semantic role beyond informational telemetry
- Plateau definition is conceptually clean (delta-based, not absolute-threshold)
- Pre-registered hypothesis with M4 calibration path (Appendix C decision update rule)

**Negative:**
- Adds `plateau_delta` as new hypothesis parameter (v0 default = 5)
- False-plateau risk: round 2 PR that round 3 would have fixed gets halted prematurely
  - Mitigated by delta-based shape (a PR that's improving even modestly continues)
  - Mitigated by M4 calibration of `plateau_delta` against ground truth
- Slightly more complex halt logic (two halt triggers instead of one)
- Round 1 has no plateau detection (no prior delta) — by design, but means
  pathological round-1 PRs still consume rounds 2 and 3 budget

**Neutral:**
- Score formula unchanged; this ADR only affects the loop decision logic
- ADR 005's "P0/P1 remain → halt at max_rounds" path preserved
- Arbiter remains gated on `unresolved_p0_p1_count == 0`

## Empirical citation

- `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md` — primary data:
  three single-voice judgments produced three different conclusions on the same
  drift question, reproducing the cross-vendor moat empirically on the
  project's own design
- ADR 005 — base halt behavior preserved
- ADR 002 + Probe 13 — free-first quota conservation motivates plateau halting
- M4 calibration spec (TBW) will pre-register the plateau_delta ablation

## Pre-registered hypothesis (M4 protocol)

| Parameter | v0 value | M4 update rule |
|---|---|---|
| `plateau_delta` | 5 points | Ablate against {3, 5, 8, 10}; pick the value that maximizes F1 against human ground-truth verdict (merge / fix / escalate). If F1(M4 best) > F1(v0=5) by ≥ 0.05, update default. |

## Operational note

Plateau detection requires storing `round_N-1.base_score` for the round_N decision.
Already provided by spec §2 filesystem layout (each round has its own
`score.json`); resume protocol §3.3 walks all round-N directories. No additional
state required.

## Relationship to other ADRs

- **ADR 005**: extended (not superseded). Halt-at-max_rounds preserved as fallback.
- **ADR 002 + 007** (free-first preset): plateau halting reinforces quota economics.
- **ADR 003** (no daemon, stateless): preserved — plateau detection reads filesystem only.
- **ADR 006** (trust = reviewer-cost reduction): plateau halt reduces wasted reviewer compute on stuck cases.
- **ADR 009** (konsensu owns CLI invocation): preserved — halt logic lives in konsensu's loop, not Octopus.

## Methodological note (provenance trail)

This ADR is the FIRST konsensu architectural decision motivated explicitly by
cross-vendor disagreement on the project's own spec. The chain:

1. spec author (Claude, single voice) wrote score-based merge gate — drift from ADR 005
2. Codex review caught that drift, proposed Option A with absolute-threshold early-halt
3. user audited Codex's framing, chose Option A
4. user requested cross-check via DeepSeek R1 + fresh-context Claude
5. DeepSeek R1: "no drift" (permissive Eastern framework)
6. Claude Sonnet: "drift on early-halt" (strict Western framework)
7. user chose to write new ADR rather than revert OR accept drift
8. ADR 010 (this doc): delta-based plateau formalization

Each step is a different epistemic voice catching what the prior step missed.
The methodology generalizes: future konsensu architectural decisions should
follow the same audit-and-cross-check protocol before locking.
