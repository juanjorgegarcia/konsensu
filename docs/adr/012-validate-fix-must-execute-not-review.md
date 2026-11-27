# ADR 012: validate-fix step must execute, not just cross-review

**Status:** Accepted
**Date:** 2026-05-02

## Context

konsensu's loop today is: review → consolidate → fix → (next round). The "verification" of a fix happens implicitly in the next round's review — providers re-read the post-fix diff and decide whether the cluster persists. This is **static cross-lineage diff review** applied to the fix.

This protocol is sufficient for catching bugs that are visible in the diff (e.g., a duplicate dict assignment, a missing `xargs -r`, an inverted null check). It is **not** sufficient for catching fixes that *look right but don't work* — the failure mode where the fix is causally wrong relative to the bug it claims to address.

### Empirical observation (this session, 2026-05-02)

PR #6 claimed to fix a `consolidate` SIGTERM (exit 143) by bumping `DEFAULT_TIMEOUT_MS` from 120s → 300s. Reasoning: a 14.7K-char prompt takes ~127s standalone (verified independently), so 120s was too tight; 300s gives margin.

Trial-2 meta-konsensu (8 providers across 3 lineages) reviewed the diff. **All providers approved the fix** — the 300s value flagged only as P1 "bikeshedding" (false positive). Static review was unanimously favorable.

When Sonnet C **executed** the post-fix pipeline as a side-effect of running the konsensu loop on PR #6, exit 143 fired again — within seconds, not at the 300s boundary. The actual cause: an external SIGTERM source (likely Claude Code's harness killing nested `claude -p` subprocesses spawned from within a Claude-managed bun session). The fix was directionally wrong; the timeout bump was harmless but solved nothing.

**Static review missed it because every provider read the same surface evidence and reasoned identically about it.** Cross-lineage diversity helps when providers attend to *different* parts of the diff, but doesn't help when the failure is invisible without execution.

This is documented in issue #8 with full reproduction.

### What's missing

A validate-fix step that exercises the system in a way that distinguishes "fix looks plausible" from "fix actually resolves the bug." The C-bucket of verification techniques (oracles & verification, software engineering literature) is the design space:

- **Metamorphic Testing** — define metamorphic relations the system should satisfy (e.g., "if input X produces finding Y in round N, then after fix-Z, input X must not produce Y in round N+1, AND must not produce a regression Y' that was absent in N"). Detects regressions and fix-effectiveness without an external oracle.
- **Property-Based Testing** — auto-generated input distributions probe edge cases the human-written diff doesn't surface. Particularly valuable for shell scripts (empty input, whitespace, locale variation), parser code, and aggregation logic.
- **Symbolic Execution** — path-coverage analysis to prove (or disprove) that the fix is reached on the failure path. Heavyweight but the right tool when the bug is "branch X is never taken under condition Y."

None of these were available in the trial that approved PR #6. Adding any one would have caught the misdiagnosis.

## Decision

**The validate-fix step in `consensus-review.ts` (currently `lib/verify-fix.ts` plus implicit next-round review) MUST include at least one execution-based oracle, not exclusively static cross-vendor review.**

Specifically, before a round is considered "fix accepted":

1. **Mandatory**: the fix must be exercised against a reproduction artifact — a test case that fails before the fix and passes after. For pipeline-level bugs (consolidate, fix, loop) this means running the affected step end-to-end on a fixture, not just `bun test` mock-mode coverage.
2. **Encouraged**: at least one of {metamorphic relation, property-based test, symbolic-execution probe} per fix class, scaled to the bug severity.
3. **Forbidden**: closing a finding cluster solely because the post-fix diff "looks reasonable to N providers". Static cross-lineage agreement is necessary but not sufficient.

The v1 validate-fix protocol is critical-path for clause 1: the fix must reference a reproduction artifact plus a command or script that fails before the fix and passes after it. A follow-up spec defines the exact schema, storage, and fix-class registry; clauses 2-3 land iteratively.

## Why — product side

- **Trust failure mode**: konsensu's product promise is "you can autonomously trust an AI agent's PR because cross-lineage consensus catches its mistakes." If konsensu itself ships fixes that look reviewed but don't work, the trust claim collapses on the meta-level. The PR-#6 case is exactly the failure mode end-users would experience for any moderately-complex bug.
- **Issue #8 cost**: the time spent debugging "why is score still 0?" after PR #6 merged is what an end-user pays when validate-fix is purely static. They merge, the bug recurs, they re-investigate. Eliminating that re-investigation is the value prop.
- **Scope realism**: requiring execution-based validation for *every* finding is too expensive. The decision is gradient: scale verification depth to severity, with mandatory regression-replay at the floor.

## Why — data side

- **Empirical falsification, not theoretical**: this session falsified the hypothesis "cross-lineage static review is sufficient for fix validation" with N=1 production case (PR #6). The +444% Spec R H1 result measures *bug-finding* yield, not *fix-correctness* yield — these are different oracles, and we conflated them.
- **Cross-lineage diversity is bounded by shared evidence**: when all providers see the same diff, lineage diversity reduces to interpretation diversity over identical input. Genuinely independent signal requires *different evidence channels* — execution, property tests, symbolic paths. This is the orthogonality argument that makes the technique combination synergistic, not redundant.

  > **Note added 2026-09-13.** This paragraph, written 2026-05-02, is the strongest
  > idea in the surviving ADR set and it was buried in a sub-bullet for four months.
  > It anticipates what the 2026-09 literature review independently established: the
  > favourable evidence for cross-model work is all on the *adjudication* side
  > (execution, critique, verification against evidence the first model did not have),
  > and the unfavourable evidence is all on the *generation* side (many models reading
  > the same input and voting). Kim et al. (ICML 2025) measure the correlation that
  > makes shared-input voting weak. This ADR named the mechanism before we read any
  > of it. It is now the basis of RQ3 and RQ4 in the registered-report protocol.
- **Validation methodology consistency with ADR 011**: ADR 011 forbids self-validation as evidence. The validate-fix step is a different oracle entirely — it's an internal correctness check on a single fix, not a published accuracy claim. ADR 012 doesn't conflict; it adds a verification layer that ADR 011's external benchmarks alone cannot cover (external benchmarks measure detection, not fix-effectiveness inside the loop).

## Consequences

**Spec & implementation:**
- A future spec (`docs/specs/YYYY-MM-DD-validate-fix-oracle-design.md`) defines the v1 mandatory regression-replay protocol and the v2+ extension to metamorphic/property/symbolic methods.
- `lib/verify-fix.ts` extends to invoke a fix-class-specific replay; `lib/loop.ts` gates round transition on replay outcome.
- Oracle failure, crash, or absence is a failed validate-fix outcome, not an inconclusive success. It keeps the cluster unresolved, prevents arbiter eligibility, and composes with ADR 010 by forcing another round while rounds remain; if the round cap is exhausted, the run halts as unresolved rather than bypassing plateau detection.
- For pipeline bugs (consolidate/fix/loop), the replay is a small synthetic fixture that exercises the failing path. For domain bugs in user code under review, replay is the user's existing test suite when detectable. If no executable test suite or reproduction artifact is available, konsensu must surface the cluster as `unverifiable-fix` instead of silently falling back to static review as the sole gate.

**Empirical claims:**
- Phase 7 BugsInPy benchmark (per implementation plan) measures detection — unchanged.
- A future "fix-correctness rate" metric, if introduced, must use validate-fix oracle outcomes, not next-round review approval. This metric measures a different thing and must be labeled as such.

**Operational:**
- Issue #8 (consolidate SIGTERM real cause) is the proximate motivator and a useful test bed: the eventual fix for it should land *with* a regression test that would have caught PR #6's misdiagnosis. That test is the smallest concrete instance of this ADR.
- The validate-fix step adds latency and cost per round. The 3-round cap (ADR 005) bounds this; per-round budget profiling deferred to spec.

**Documentation:**
- `prompts/consolidate-v1.0.md` and `prompts/fix-v1.0.md` may need updates to instruct the LLM to *propose a regression test alongside the fix* rather than the fix alone — the prompt becomes the producer of the validate-fix input. Decision deferred to spec.
- `prompts/review-code-v1.0.md` (path corrected 2026-09-13; there is no `review-v1.0.md`) already encourages cross-lineage diversity; no immediate change.

## v0 → vN revisit

This ADR is binding now: static cross-lineage review alone is not an acceptable fix-correctness gate. Possible revisits:
- If empirical data shows static cross-lineage review catches >95% of fix-correctness failures across N>30 production cases, the mandatory clause may relax to "encouraged" — but only with that data.
- If symbolic execution proves prohibitively expensive on real codebases, that technique drops out of the design space; metamorphic + property remain.
- Industry standardization on "AI fix validation" methodology may inform revisions.

## Provenance

- Empirical hook: this session, 2026-05-02. PR #6 merged with a misdiagnosed consolidate fix that meta-konsensu trial 2 (Sonnet C) approved on diff but exposed via execution. Issue #8 documents the falsification with reproduction.
- Technique categorization (Metamorphic, Property-Based, Symbolic Execution) sourced from the user's research note on Engenharia de Software — Oráculos e Verificação.
- Builds on ADR 005 (3-round cap) which constrains validate-fix budget, ADR 009 (konsensu owns CLI invocation) which fixes the dispatch surface, and ADR 011 (self-validation prohibition) which defines the boundary between this internal oracle and external benchmark claims.
- Does not supersede any prior ADR; extends ADR 005 and ADR 009 with an execution discipline.
