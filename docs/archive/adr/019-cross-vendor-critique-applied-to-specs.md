# ADR 019: Cross-vendor critique applied to specs as a konsensu-internal practice

**Status:** Accepted
**Date:** 2026-05-07
**Shape:** value-shaped (per ADR 015) with measurable abandonment criteria

## Context

**The practice.** When a spec has non-trivial structural surface (behavioral
decision trees, acceptance criteria, schema constraints, cross-section interactions),
dispatch 3-voice cross-vendor critique against it before locking — the same panel
pattern as the konsensu *product* but applied to a design document, not a code diff.
These are distinct: this ADR covers the **methodology** (critique during spec
authoring); ADR 004 and the implementation plan cover the **product** (critique of
PR diffs at review time).

**Five-round trajectory.** Operationalized 2026-05-06 across input-quality-hardening
spec versions v1.1–v1.3.2. Rounds 3–5 used a controlled stable lineup to isolate
vendor-identity confounds. Source: spec §9 revision log,
`docs/specs/2026-05-06-consensus-review-input-quality-hardening.md`.

| Round | 3-of-3 | 2-of-3 | Notes |
|---|---|---|---|
| 1 (v1.1 → v1.2) | 2 | 5 | Architectural blockers: Rule A overbroad, default-unknown silent failure |
| 2 (v1.2 → v1.3) | 1 | 2 | 3-of-3 blocker introduced by v1.2's own fix (prefer-content data loss) |
| 3 (v1.3 → v1.3.1) | 0 | 4 | Gemini 2.5-pro → 3-pro-preview vendor swap |
| 4 (v1.3.1 → v1.3.2) | 0 | 6 | Controlled lineup (same as round-3); v1.3.1 patches introduced new breaks |
| 5 (v1.3.2 → errata) | 0 | 5 | Same lineup; marginal drop; practical stop rule fires |

**Lock event.** Round-5 produced 2-of-3 = 5 > 0 for the third consecutive
same-lineup round, triggering the round-4 Path B recommendation: lock at v1.3.2
with three errata patches (v1.3.2.1) and defer remaining residuals to v1.4.
Spec §8 (~line 533) named ADR 019 as the canonicalization artifact once round-5
outcome was known.

## Decision

For specs with non-trivial structural surface:

1. Dispatch 3 voices (claude-sonnet, codex, gemini) in parallel, fresh context, full
   spec verbatim, 600-word cap, "be honest not polite" constraint. Use direct CLI
   dispatch (`gemini -p` / `codex exec` / `claude -p`), not `/octo:debate` — per
   `reference_orchestrate_grapple_round2_codex_bug.md`.
2. Synthesize at PLAN level (3-of-3 first, then 2-of-3, then justified single-vendor
   strong). Revise the spec.
3. Re-dispatch with the same lineup if any 3-of-3 item was found.
4. Lock when the practical stop rule fires: 3-of-3 == 0 holds AND a second
   consecutive same-lineup round still produces 2-of-3 > 0. Document residuals; do
   not iterate past this point.

**Recommended bounds.** Run rounds until 3-of-3 == 0, then assess 2-of-3. The
strict zero-zero stop criterion (3-of-3 == 0 AND 2-of-3 == 0 across two consecutive
same-lineup rounds) is the ideal. It did not occur in 5 rounds; per the round-3–5
evidence, iterating to 2-of-3 == 0 has bounded VOI. Lock with documented residuals
rather than continuing past the practical stop.

## Empirical patterns observed

The following patterns are reproduced across the 5-round record — not confirmed as
general laws, reproduced as empirical regularities across this spec cycle.

**Convergence trajectory — 3-of-3 column.** Monotone-stable at 0 across rounds 3,
4, 5 (full trajectory: 2 → 1 → 0 → 0 → 0). Architectural surface stabilized and
did not regress. This is the strongest signal the methodology produced.

**Convergence trajectory — 2-of-3 column.** Non-monotonic: 5 → 2 → 4 → 6 → 5.
No monotone descent. The round-3–5 trajectory with stable lineup (4 → 6 → 5)
is consistent with an asymptotic floor near 5, not a path to zero.

**Density-vs-verdict gap (Sonnet).** Across all 5 rounds, sonnet was the densest
voice in actionable findings while voting "minor revisions" in rounds 2–5. One
instance: round-4 sonnet emitted 11 distinct findings and voted "minor"; codex
emitted 9 and voted "major"; both identified the same two implementation blockers.
Verdict letter is a poor proxy for finding density across 5 rounds, 4 spec versions,
identical model, fresh context. This should inform arbiter design.

**Fixes-introduce-new-breaks pattern.** Reproduced in rounds 2, 4, 5. Round-4
example: v1.3.1's §4 patch introduced two contradictory dedupe-key specifications
in the same document; the §5 `clean` diagnostic flag was documented as unreachable
by the schema's own rules yet remained as a live counter. Round-5 example: v1.3.2's
two-metric cot_leak patch left the §5 acceptance criterion still citing the old
single-metric trigger — a literal acceptance test a correct implementation would
fail. Inherent to iterative patching of dense specs; re-dispatching after each patch
batch is the mitigation.

**Lineup-stability hypothesis falsified (round-4 controlled).** Stable lineup
round-3 → 4 produced 4 → 6 (rose, did not fall). Same lineup round-4 → 5 produced
6 → 5 (slight drop, not zero). Vendor identity contributes less convergent signal
than spec-text quality. The round-3 increase (coinciding with the gemini swap) was
not caused by the swap; round-4 with controlled lineup demonstrated that
spec-introduced breaks were the dominant factor.

**Strict stop criterion structurally unreachable for non-trivial specs.** The
criterion `3-of-3 == 0 AND 2-of-3 == 0 across two consecutive same-lineup rounds`
did not occur in 5 rounds despite 3 consecutive rounds of stable architectural
surface. The 2-of-3 floor near 5 across rounds 3–5 implies residuals are real but
small, and surfacing them via a further round has diminishing returns against locking
and trial-running the spec.

## Values protected

- **Diagnostic-first culture** (ADR 018, §Decision: *"where a design fork exists
  between minimum complexity and richer instrumentation, default to richer when the
  diagnostic data is plausibly useful"*). Applied to specs: single-voice authorship
  does not generate evidence about contested claims; 3-voice dispatch does.
- **Evidence-over-confidence** (ADR 011). The 5-round record is kept intact; the
  asymptotic-floor observation is reported as a hypothesis, not a fact. Per ADR 011,
  this is operational evidence, not formal validation.
- **Human arbitration of LLM outputs** (ADR 011: *"should be triaged manually and
  not auto-applied ... without human judgment on tradeoffs"*). The methodology
  produces convergent findings; the author decides what to address, defer, and when
  to lock.

## Reversibility cost

**Dropping:** loss of the pre-implementation signal that caught 3-of-3 architectural
blockers in rounds 1 and 2 before any implementation cost was sunk. Post-implementation
rediscovery costs approximately one failed trial + diagnosis + re-design time.

**Keeping:** ~6–10 min wall time + 3 LLM API calls per round. Practical stop rule
bounds cycles to 2–4 rounds per spec. Author-time for synthesis and revision is
the dominant variable (~1–2 hours/round for a dense spec, less for scoped notes).

## Revisit if

**(a) Density-vs-verdict gap closes.** Sonnet's finding density per converged verdict
matches codex's within ±20% across 3 consecutive rounds. The current 5-round pattern
would be falsified; the verdict-weight recommendation needs re-evaluation.

**(b) Lineup-stability becomes dominant.** A controlled vendor-swap experiment (same
spec, same version, swap one voice) produces ≥3 convergent item shift attributable
to vendor identity, not spec content. Round-4 produced the opposite; re-test if
systematic lineup rotation is introduced.

**(c) A methodology supersedes.** A proprietary arbiter outperforms the 3-voice panel
on the same task by a measurable bar (to be defined at arbiter design time, not
pre-specified here).

**(d) Maintenance exceeds 20% of spec-cycle time.** If the loop exceeds 20% of
total spec-cycle calendar time across 3+ spec cycles, simplify the workflow (fewer
rounds, narrower scope, or single-round-only) rather than abandoning it.

## Consequences

**Positive:** names the practice; provides a documented stop rule honest about the
asymptotic-floor observation; separates the methodology from the product; confirms
density-vs-verdict gap as a canonicalization-grade arbiter-design observation.

**Negative:** dominant cost is author synthesis time, which scales with spec
complexity. The asymptotic-floor observation risks rationalizing premature lock before
3-of-3 has actually stabilized if misread.

**Neutral:** dispatch mechanics (direct CLI, shared tempfile, fresh context via
`/tmp`) are operational detail. Current vendor lineup is a current-state choice;
complete lineup replacement would require re-establishing baseline convergence.

## This ADR's own self-application (per ADR 015)

- **Could empirical data change this decision?** Partially. Triggers (a)–(d) are
  measurable. Reversing the core value claim (cross-vendor critique surfaces real
  structural errors before implementation) would require a body of spec cycles where
  no 3-of-3 blockers appeared in round-1 critique of non-trivial specs.
- **Reversibility cost:** low — a counter-ADR narrowing or removing the practice can
  be authored without backfilling existing work.
- **Revisit if:** triggers (a)–(d) above.

## Provenance

- Round-1 synthesis (`docs/research/2026-05-06-spec-critique-cross-vendor.md`,
  §Recommended next steps item 4): first suggestion to canonicalize the pattern.
- Round-2 synthesis (`docs/archive/2026-05/2026-05-06-spec-critique-round2-cross-vendor.md`,
  §Recommended next steps item 5): *"Two rounds of meaningful signal warrants explicit
  canonicalization."*
- Round-3 synthesis (`docs/archive/2026-05/2026-05-06-spec-critique-round3-cross-vendor.md`,
  §Capture as konsensu pattern): named ADR 019 as candidate.
- Round-4 synthesis (`docs/archive/2026-05/2026-05-06-spec-critique-round4-cross-vendor.md`,
  §Recommended next steps): conditioned ADR 019 authoring on round-5 outcome.
- Round-5 synthesis (`docs/archive/2026-05/2026-05-06-spec-critique-round5-cross-vendor.md`,
  §Author recommendation): round-5 produced 2-of-3 = 5 > 0; Path B fires; author ADR
  019 now with rounds 1–5 as empirical basis.
- Spec §8 ~line 533 (`docs/specs/2026-05-06-consensus-review-input-quality-hardening.md`):
  canonical forward-reference to ADR 019 as the lock artifact.
- v1.3.2.1 errata (lock event): patched three textual issues from round-5 —
  §5 acceptance criterion still referencing the old single-metric cot_leak trigger;
  §3 canonical marker set including `// TODO:` which is simultaneously the spec's
  canonical acknowledgment-only example; §4 dedupe key lacking `finding_kind`
  normalization (synonym-variation false-non-collisions per round-5 codex
  single-vendor strong).
