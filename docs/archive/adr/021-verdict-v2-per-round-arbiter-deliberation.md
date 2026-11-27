# ADR 021: Verdict V2 — per-round arbiter deliberation (partially supersedes ADR 005)

**Status:** Accepted; partially supersedes [ADR 005](005-three-round-cap-manual-escalation.md) §"Final Opus 4.7 arbiter step" semantics. ADR 005's other claims (3-round cap, GitHub-native escalation, severity criterion) are preserved.

**Date:** 2026-05-10

**Scope qualification:** This ADR governs arbiter timing semantics within the konsensu review→fix loop. It does NOT change loop-cap semantics, escalation surface (sticky comment + label), or severity classification (P0/P1 = `critical|serious`). It declares **when** the arbiter fires and **what shape** its output takes, replacing ADR 005's "single Opus call on `arbiter_eligible`" pattern.

## Context

ADR 005 (2026-05-01) specified the arbiter as a single Opus 4.7 step running ONCE after the 3-round loop converged (zero P0/P1 remaining). The 2026-05-10 spec PR #40 (`docs/specs/2026-05-10-arbiter-deliberation-redesign.md`) identified three structural problems with this pattern, all empirically demonstrated by the 2026-05-10 PoeAltCrafter cross-repo runs:

1. **Arbiter rewards clean PRs and stays silent on hard ones** (spec §2.1). The `unresolved_p0_p1_count === 0` convergence gate means PRs with persistent findings never get an arbiter verdict. The PRs most needing a top-level "merge/don't merge" judgment are exactly the ones excluded.

2. **Arbiter rubber-stamps Sonnet's fix work** (spec §2.2). After Sonnet's fix step removes P0/P1, the arbiter approves the patched state — adding no independent judgment of whether the fix is good vs whether the original finding was false-positive. The information value of that call is low.

3. **Arbiter never fires on cross-repo runs** (spec §2.3 — the empirical killer gap). For konsensu reviewing a PR in a different repo (the dogfooding shape demonstrated by `scripts/auto-review-poealtcrafter.sh`), the fix step's apply target is konsensu's own working directory; cross-repo patches cannot apply; loop force-continues until `rounds_exhausted`; `halt` is not `arbiter_eligible`; arbiter never fires. Cross-repo dogfooding gets findings but no verdict.

The 2026-05-10 cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) provides independent operational support for moving the arbiter to a per-round deliberator pattern:

- **R-H1** (verifier-not-coder) NUANCED 10/11: the verifier-led product wedge with opt-in patch handoff. The arbiter's role shifts from gate-keeping at convergence to per-round verification.
- **R-H4** (root-cause clustering) NUANCED-leaning-VALIDATED (4 VALIDATED + 7 NUANCED, 0 FALSIFIED — strongest direction-supporting verdict): cluster-and-propose semantics work BETWEEN review and disposition, not as a post-convergence step.

Per ADR 011, the synthesis is operational evidence; it confirms the direction but does not constitute validation. Falsifiers below pre-commit the test conditions.

## Decision

konsensu's arbiter operates as a **per-round deliberator**, with the timing semantics replaced per the table below.

### What this supersedes from ADR 005

| ADR 005 claim (superseded 2026-05-10) | ADR 021 replacement |
|---|---|
| Arbiter runs ONCE post-loop-convergence | Arbiter (renamed `deliberator`) runs at the end of the **final round** of any run (whether convergence, halt, or round-N cap) |
| Gate: `unresolved_p0_p1_count === 0` only | Gate: `!isMockMode && !args.reviewOnly`. The `arbiter_eligible` gate is removed. |
| Single verdict `approve` \| `decline` | Verdict V2 shape: `merge` \| `merge_with_followup` \| `block_pending_fixes` \| `decline` |
| Skips on halt | Verdict V2 fires on halt cases — exactly the cases that most need a structured top-level judgment |

### What this preserves from ADR 005

- **3-round cap** on the review→fix loop. Loop semantics unchanged.
- **GitHub-native escalation** via sticky comment + label. Verdict V2 outputs feed the existing sticky-comment renderer with new header semantics.
- **Severity criterion**: P0/P1 = `critical|serious`. Verdict V2's `blocking_findings` field uses the same classification.
- **Manual escalation** on automation halt with full finding context. Now augmented with deliberator verdict on halt cases.
- **Default cap of 3 rounds**, configurable via `konsensu.config.json maxRounds`.

### Implementation reference

Per spec PR #40 (merged 2026-05-10) §3.1 (Option A — preferred), §4 (Recommendation), and §4 implementation phases. Code implementation tracked separately (~11h impl + ~3h validation per spec's own estimate). ADR 021 unblocks that work — implementation commits cite ADR 021 (not ADR 005) for arbiter semantics.

### Why land ADR 021 before implementation

Per CLAUDE.md ADR convention ("ADRs supersede via new ADR, append-only; supersedes via new ADR"), any code commit that implements per-round deliberation would otherwise either (a) contradict ADR 005 silently or (b) require post-hoc ADR amendment. Landing ADR 021 first makes the policy decision explicit; spec PR #40's recommendation to "amend ADR 005" is fulfilled here via the proper supersession mechanism (new ADR + cross-reference from ADR 005's Status line).

## ADR 015 self-classification

This ADR is **[hybrid]**:

- **The decision to move arbiter to per-round deliberator** is **[value]** — a methodological/architectural choice about *when* the arbiter operates and *what shape* its output takes. Reversibility: moderate (config + revert spec PR #40 + this ADR; code rollback feasible but disturbing once shipped).
- **The claim that per-round deliberation produces higher trust signal than ADR 005's single-final-arbiter** is **[hypothesis]** — testable via M4+ telemetry comparing reviewer-cost per merged PR under both arbiter shapes.

### Falsification criteria (for the hypothesis component)

**Action-signal falsifier:** if at M4+ telemetry, per-round verdicts on `halt` cases (the §2.1 problem this fixes) are NOT cited in human reviewer's merge/decline decisions at ≥30% rate, the per-round shape adds noise without action signal. Revert to ADR 005's single-final-arbiter on halt cases too (effectively spec §3.2 Option B fallback).

**Cost falsifier:** if per-round arbiter inflates per-PR LLM costs by >2× vs ADR 005's pattern without proportional reviewer-cost reduction (per ADR 006's dual-axis trust metric), the cost is not justified. Either revert OR add cost-gated mode (per-round only on halt; single-final on convergence — Option B re-emerges as cost optimization).

**Combined falsifier:** if BOTH falsifiers fire, the per-round shape was wrong on both axes. Full revert to ADR 005 semantics.

### Evidence pointers

- M4+ telemetry (TBW): comparison runs under `--use-verdict-v2` flag (per spec §4 phase 6 migration plan).
- Empirical comparison runs on N PRs per spec §4 phase 7 (~3h validation budget post-implementation).
- Tied to `runs/<run-id>/verdicts/round-N.json` audit artifacts per ADR 017 audit-trail primitive.

## Consequences

**Positive:**

- Halt cases (`rounds_exhausted`, `plateau_detected`) get structured verdict — the cases that most need it.
- Arbiter independence from Sonnet's fix work: per-round deliberator sees Sonnet's patch as input to deliberation, not as a fait accompli to rubber-stamp (closes spec §2.2).
- Cross-repo runs finally get verdicts (closes spec §2.3 killer gap — the empirically demonstrated PoeAltCrafter case).
- Per-round verdicts compose with R-H4 cluster-and-propose (per ADR 016 §Update 2026-05-10): each round can deliberate on cluster-level merges.
- Implementation work (PR #40 spec → code) proceeds with ADR-grounded semantics rather than post-hoc supersession.

**Negative:**

- LLM cost per PR rises (one Opus call per final round across run shapes). Mitigation per spec §3.1: only fire on the **final** round of any run (whether convergence, halt, or round-N cap) — not on intermediate rounds. Per-PR cost increase bounded by 0 (intermediate rounds skipped) but cross-repo + halt cases newly pay the cost.
- `ArbiterVerdict` type becomes `VerdictV2`: breaking change for downstream consumers (sticky-comment, telemetry, postmortem tooling). Migration via `prompt_version` discriminant per spec §4 phase 4.
- Spec PR #40 is the design source; implementation gap (~11h + 3h) remains until Track 4 implementation completes.

**Neutral:**

- ADR 005's other claims (3-round cap, GitHub-native escalation, severity criterion, default config) survive unchanged. This is partial supersession of arbiter timing/shape semantics, not full ADR 005 replacement.
- Reversibility cost is moderate — config flag (`--use-verdict-v2`) per spec §4 phase 6 enables A/B comparison before flipping default; falsifiers above pre-commit revert conditions.

## Empirical citation

- 2026-05-10 — Spec PR #40 (`docs/specs/2026-05-10-arbiter-deliberation-redesign.md`) §1-§3: literal trace of current ADR 005 arbiter behavior + three structural problems + four redesign options + recommended Option A. The spec's recommendation drives this ADR's supersession.
- 2026-05-10 — Cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) — R-H1 (10/11 NUANCED) + R-H4 (4 VALIDATED + 7 NUANCED, 0 FALSIFIED) verdicts support the per-round shape from independent multi-vendor evidence (operational, NOT validation per ADR 011).
- 2026-05-10 — PoeAltCrafter cross-repo dogfooding runs at main HEAD `d8771fe` (PR #75, #77, #76, #74): empirical demonstration of spec §2.3 cross-repo arbiter gap.

## Relationship to other ADRs

- **ADR 005** (3-round cap with manual escalation): **partially superseded**. Arbiter timing/shape semantics replaced; loop-cap / escalation / severity preserved. ADR 005's Status line updated with cross-reference to this ADR.
- **ADR 009** (konsensu owns CLI invocation): preserved. Per-round arbiter still uses direct CLI dispatch (no `orchestrate.sh probe-single`).
- **ADR 011** (self-validation prohibition): preserved + reinforced. Per-round deliberator on Sonnet-patched diffs uses a *different* lineage from Sonnet (Opus vs Sonnet) — preserves cross-lineage validation. Also closes the spec §2.2 rubber-stamp gap which was a quiet self-validation pattern.
- **ADR 014** (Octopus context engine / konsensu evidence trust gate): preserved. Per-round verdicts ARE the evidence trust gate's per-round audit artifact.
- **ADR 015** (decisions reviewed for testability): self-applied above.
- **ADR 016** (disposition policy v1 / C+ shape): aligned. Per-round verdicts feed disposition contracts via the `blocking_findings` / `advisory_findings` fields; the cluster-and-propose direction from ADR 016 §Update 2026-05-10 is the disposition-side companion to this ADR's deliberation-side change.
- **ADR 017** (accountability primitives first-class): preserved + reinforced. Per-round verdicts add round-level audit trail (`runs/<run-id>/verdicts/round-N.json`) consistent with ADR 017 §1 audit trail primitive. The audit surface grows with per-round artifacts.

## Provenance attribution

- The per-round deliberator design originates from konsensu-side analysis (spec PR #40, merged 2026-05-10) of three structural problems with ADR 005's single-final-arbiter pattern, with the §2.3 cross-repo gap empirically demonstrated by 2026-05-10 PoeAltCrafter runs.
- The 2026-05-10 cross-vendor synthesis verdicts (R-H1 NUANCED + R-H4 NUANCED-leaning-VALIDATED) are operational evidence supporting the design direction (per ADR 011, not validation), arrived at independently of spec PR #40's authorship.
- an external reviewer's Stage 1 input (per PR #22 / ADR 016/017) did not specifically address arbiter timing semantics; this supersession is konsensu-side architectural work consequent to PR #40's spec.

## Update history

(Initial revision — 2026-05-10. Future updates pending M4+ telemetry on the falsification criteria.)

### 2026-05-12 — Deliberator independence + per-round firing

**Trigger:** User feedback 2026-05-12 (late session, post-Spec C PR #67 opened). Two coupled problems surfaced: (1) the autofix gate on the deliberator makes iterating the deliberator prompt expensive — every test cycle must engage `--enable-autofix`, which runs N providers × M rounds before the deliberator fires; (2) the single-final-round timing means the deliberator never sees per-round convergence dynamics in autofix mode, losing the per-round signal that ADR 021's per-round architecture was intended to produce.

**Pre-update state:** The deliberator gate at `consensus-review.ts:793-796` reads `!isMockMode && !effectiveReviewOnly && (args.useVerdictV2 || ...)`. The `!effectiveReviewOnly` condition (line 795) blocks the deliberator in review-only mode and in any run where `--enable-autofix` was not passed. Additionally, ADR 021 §Decision table row 1 described the replacement as: `deliberator runs at the end of the **final round** of any run (whether convergence, halt, or round-N cap)` — i.e., once, at the end. No per-round firing was specified.

**Change scope (two sub-decisions):**

(a) **Decouple from autofix.** The deliberator gate is amended to fire whenever `--use-verdict-v2` is passed and `!isMockMode`, regardless of whether `--enable-autofix` is set. `effectiveReviewOnly` is removed from the V2 gate path. In review-only mode, the deliberator fires once on the single-round aggregate — there is no further loop, so "per-round" collapses to "once" naturally. Code change pending in a separate follow-up PR (post-merge of PR #67); the `!effectiveReviewOnly` condition at `consensus-review.ts:795` is the exact line to remove from the V2 branch of the gate.

(b) **Per-round firing in autofix mode.** In autofix mode (`--enable-autofix`), the deliberator now fires PER-ROUND — after each round's aggregate and before next-round dispatch — rather than once at the final round only. The ADR 021 §Decision table (row 1 replacement) is amended accordingly: "deliberator runs after each round's aggregate in autofix mode; fires once on the single-round aggregate in review-only / non-autofix mode." In review-only mode there is only one round, so the semantics are identical.

**Why amendment, not supersede:** ADR 021's core architectural decision — the per-round *shape* of deliberator input (deliberator sees full round history as context) — is preserved. This amendment refines two semantics that were implicitly coupled but not explicitly pinned in the original ADR: (i) the gate's coupling to the autofix flag, and (ii) the firing frequency within a multi-round autofix run. The verdict shape (V2: `merge | merge_with_followup | block_pending_fixes | decline`), the artifact path scheme (`runs/<id>/verdicts/round-N.json`), and the relationship to ADR 005's 3-round cap are all unchanged.

**ADR 015 classification [hybrid]:**
- The autofix decoupling is **[value]** — methodological. Testability of the deliberator prompt should not be gated on the cost of running autofix. This is an unconditional improvement to the development workflow; no falsifier is needed.
- The per-round firing in autofix mode is **[hypothesis]** — testable via the existing cost falsifier in §Falsification criteria: ">2× cost inflation" vs ADR 005's single-final pattern. Back-of-envelope for the 3-round case: deliberator input is bounded (each round's aggregate is fixed-size), so 3 deliberator calls vs 1 ≈ +2-3 Opus calls per PR. Against the background of N providers × 3 review rounds, estimated total cost impact is ~1.2-1.3×, well within the falsifier threshold. The falsifier at M4+ telemetry comparing single-final-round vs per-round runs remains the pre-committed test condition (see §Falsification criteria §Cost falsifier, line 66 of the original ADR text).

**Consequence of non-amendment:** Without the decoupling (Decision A), deliberator iteration stays coupled to autofix cost — each prompt-iteration cycle requires a full multi-provider multi-round run. Without per-round firing (Decision B), the deliberator never observes intermediate convergence dynamics in autofix mode; the per-round architecture produces no per-round signal, undermining the rationale for the per-round artifact path scheme (`round-N.json`).

**Consequence for Spec B (devil-advocate timing — Decision C):** The Spec B devil-advocate round's timing default is updated to per-round in autofix mode (mirroring Decision B). The boolean `--enable-devil-advocate` flag is superseded by a tri-state `--devil-advocate-timing=<per-round|final-only|off>` flag (default `off`); `--enable-devil-advocate` is silently translated to `--devil-advocate-timing=per-round` for one release cycle. See `docs/specs/2026-05-12-devil-advocate-round-design.md` §0.1 Amendment for full Spec B implications.

**Implementation note:** Code change (removing `!effectiveReviewOnly` from `consensus-review.ts:795`'s V2 gate and adding per-round deliberator dispatch in the autofix loop body) is tracked as a TODO for a follow-up PR post-merge of PR #67. Spec B implementation plan (`docs/superpowers/plans/2026-05-12-devil-advocate-round.md`) must be re-checked against this amendment before dispatch — the per-round dispatch loop wiring for devil-advocate likely needs a new Task added.
