---
spec: arbiter-deliberation-redesign
version: v0.1
status: design (no implementation yet)
date: 2026-05-10
references:
  - lib/arbiter.ts
  - lib/loop.ts
  - lib/fix.ts
  - consensus-review.ts
  - docs/specs/2026-05-01-consensus-review-v1-design.md
  - docs/specs/2026-05-09-self-hosted-runner-init-design.md
empirical_sources:
  - 2026-05-10 PoeAltCrafter cross-repo runs (PR #75/#77/#76/#74) on `main`
    at d8771fe — review-only mode produced findings + sticky comments but no
    arbiter verdict; full mode would have produced none either, because the
    fix step cannot apply cross-repo patches and the loop never reaches
    `arbiter_eligible`.
---

# Arbiter deliberation redesign (v0.1 design proposal)

## §0 Goal

Surface a structural gap in konsensu's arbiter step and propose a redesign
that turns the arbiter from a narrow post-fix verification gate into a
per-finding-batch deliberator that runs on every consensus review,
regardless of whether a fix loop converged.

This spec does not implement the redesign. It captures the design question
while it is fresh and decides on a target shape so that downstream work
(konsensu init workflows, sticky-comment UX, marketplace adoption) can plan
around the eventual change.

## §1 Current arbiter design (literal from code)

### §1.1 What runs

`lib/arbiter.ts:1-9`:

> Arbiter — final quality gate. Runs Claude Opus 4.7 with the patched diff
> + round history + final clusters and gets back a JSON verdict. Only
> invoked when zero P0/P1 clusters remain (ADR 005 binary gate). Per
> ADR 009 we dispatch the CLI directly (not via orchestrate.sh
> probe-single).

Inputs (from `ArbiterOpts`, `lib/arbiter.ts:22-30`):
- `clusters` — final aggregated clusters
- `roundHistory` — per-round score / decision trace
- `fixDiffPath` — the unified-diff patch produced by the most recent fix
  step (REQUIRED — there is no path that calls the arbiter without one)
- `runDir`, `promptDir`, optional mock fixture, optional timeout

Output (`ArbiterVerdict`):
- `verdict`: `"approve"` | `"decline"`
- `confidence`: number ∈ [0, 1]
- `reasoning`: string
- `adjustment`: number ∈ [-20, 20] (= `confidence × 20 × sign(verdict)`)
- `flagged_concerns`: string[]
- `prompt_version`: string

### §1.2 When it runs

Three gates, all required:

1. **Not mock mode** (`consensus-review.ts:548`): `!isMockMode`
2. **Not `--review-only`** (`consensus-review.ts:548`): `!args.reviewOnly`
3. **Loop returned `arbiter_eligible`** (`lib/loop.ts:57-65`):
   ```ts
   if (unresolved_p0_p1_count === 0) {
     return { action: "arbiter_eligible", reason: "converged", ... };
   }
   ```

The third gate is the binding constraint. `unresolved_p0_p1_count === 0`
is only reached when either (a) round-1 review found no P0/P1 (rare), or
(b) the fix step removed all P0/P1 in some prior round. Any other loop
exit (`halt` for rounds_exhausted, plateau_detected, no_change, etc.)
skips the arbiter entirely.

## §2 Three concrete problems with the current design

### §2.1 The arbiter rewards clean PRs and stays silent on hard ones

PRs that do NOT converge get no verdict. The loop hits `halt` and the
sticky comment posts only the findings table. Per `lib/loop.ts:128-132`,
`halt` reasons include `rounds_exhausted` and `plateau_detected` —
neither triggers arbiter.

This is backwards from a UX standpoint. The PRs that most need a
top-level "merge / don't merge" judgment are the ones with persistent
findings, not the ones that konsensu cleanly fixed. The clean cases
have no P0/P1 left and the verdict is essentially redundant
("approve, you fixed it"). The hard cases have unresolved findings and
the human reviewer is left to decide blocking-vs-noise on their own.

### §2.2 The arbiter rubber-stamps Sonnet's fix work

`lib/fix.ts:22` invokes `claude-sonnet-4-6`. After Sonnet's patch
removes all P0/P1 findings from the next review round, the cluster
state is by-construction `unresolved_p0_p1_count === 0`. The arbiter
(`claude-opus-4-7`, `lib/arbiter.ts:17`) then asks "given this fixed
state, approve or decline?"

The information value of that call is low. A capable LLM looking at a
state where every flagged issue is already addressed will, with very
high probability, return `approve`. There is no real adversarial
deliberation; Opus is being asked to verify Sonnet, which is
expensive and not the design intent of cross-vendor consensus.

### §2.3 The arbiter never fires on cross-repo runs (the killer gap)

This is the case empirically demonstrated by the 2026-05-10 PoeAltCrafter
runs. For konsensu reviewing a PR in a different repo:

1. `consensus-review.ts:210` literal: `const repoRoot = process.cwd();`
   — the fix step's apply target is konsensu's own working directory.
2. `lib/fix.ts:7-9` literal: `"Spec §4.4 best-effort apply: a failed
   git apply does NOT abort the run; it surfaces as patch_applied=false
   on every cluster"`. The cross-repo patch (e.g., a PoeAltCrafter
   diff) cannot apply against konsensu's working tree because the files
   do not exist there.
3. `lib/loop.ts:94-102` force-continue rule: if any P0/P1 cluster has
   `patch_applied === false`, the loop continues regardless of plateau.
4. The loop continues until `current_round >= max_rounds`
   (`lib/loop.ts:68-76`), then halts with `rounds_exhausted`.
5. `halt` is not `arbiter_eligible`. Arbiter never fires.

This means the entire cross-repo dogfooding pattern (one konsensu repo
auto-reviewing another author's repo via `gh pr diff` + sticky-comment
post-back, exactly the shape of `scripts/auto-review-poealtcrafter.sh`)
gets findings but never gets a verdict. The user is left synthesizing
findings into a merge decision manually for every PR.

## §3 Redesign options

### §3.1 Option A — Per-round deliberator (preferred)

The arbiter (renamed `deliberator` or `verdict-step`) runs at the end of
EVERY round, not only on `arbiter_eligible`. The fix loop becomes
optional context, not a precondition.

Inputs:
- Aggregated clusters (any state, any P0/P1 count)
- Round score
- Round history (including any fix attempts that did or did not run)
- The diff being reviewed (always present; the fix-applied patch becomes
  optional)

Output `Verdict v2`:
- `verdict`: `"merge"` | `"merge_with_followup"` | `"block_pending_fixes"`
  | `"decline"`
- `confidence`: number ∈ [0, 1]
- `reasoning`: string
- `blocking_findings`: cluster_id[] — findings the deliberator considers
  must-fix-before-merge
- `advisory_findings`: cluster_id[] — findings flagged but not blocking
- `adjustment`: kept for back-compat with score
- `prompt_version`: string

**Trigger**: end of the **final** round of any run (whether the final is
convergence, halt, or the round-N cap), gated only by `!isMockMode &&
!args.reviewOnly` (the `arbiter_eligible` gate is removed).

**Pros**:
- Works on every PR (in-repo + cross-repo).
- Provides decision support always, not just on easy cases.
- Separates "deliberation" from "verification" cleanly.
- Cross-repo runs finally get verdicts (closes §2.3).
- The verdict can recommend `merge_with_followup` when findings are
  noise — a category the binary `approve`/`decline` model cannot
  express.

**Cons**:
- Heavier per-round cost (one Opus call per round, not just at the
  end). Mitigation: only fire on the FINAL round of any run (whether
  that final is convergence, halt, or the round-N cap), not every
  intermediate round.
- Prompt template needs full redesign (`prompts/arbiter-v2.0.md`).
- `ArbiterVerdict` type is breaking-change for downstream consumers
  (sticky-comment, telemetry, postmortem tooling).
- ADR 005's "binary gate at zero P0/P1" no longer holds — needs an
  explicit ADR amendment.

### §3.2 Option B — Halt-also-arbiter

Keep the current `arbiter_eligible` trigger AND add a halt-time arbiter
call on `rounds_exhausted` / `plateau_detected` / other halt reasons.

**Pros**: minimal code change. Preserves existing converged-state
semantics. No type change.

**Cons**: B leaves §2.2 unsolved — the convergence-path arbiter still
rubber-stamps Sonnet. Cross-repo is also only partially addressed: a
halt-time arbiter would fire on `rounds_exhausted`, but `fixDiffPath`
is still typed as required and the prompt template still expects a
fix-applied state to verify, so the rubber-stamp framing carries over
to the cross-repo case unless the arbiter's contract is also widened
(at which point B has converged toward A in everything but the
trigger-point detail).

### §3.3 Option C — Cross-repo special path

Detect cross-repo runs (heuristic: every file in the diff fails to exist
under `repoRoot`) and dispatch a dedicated cross-repo arbiter prompt
that does not expect a fix loop.

**Pros**: targeted at the §2.3 gap without disturbing in-repo behavior.

**Cons**: bifurcates the model into in-repo vs cross-repo flows; adds
branch logic in consensus-review.ts; does nothing for §2.1 or §2.2;
heuristic-based detection has corner cases (partial overlap, vendored
copies, monorepo subdirs).

### §3.4 Option D — No separate arbiter; verdict by review-provider consensus

Have the multi-vendor review providers themselves include verdict
signals in their output schema (per-finding `is_blocking: boolean` plus
an overall per-provider `recommendation: merge|hold|decline`). Aggregate
those into a verdict-by-consensus alongside the per-finding aggregation.

**Pros**: no separate Opus call. Cheaper per run. Naturally cross-vendor.
Aligns with konsensu's "trust signal = cross-vendor agreement" thesis.

**Cons**: free-tier providers may not produce reliable verdict signals
(silent-failure taxonomy already shows schema drift on simpler outputs).
Loses the "single judge" simplicity. Schema change to the review-provider
contract is a much larger blast radius than changing arbiter alone.

## §4 Recommendation

**Option A** (per-round deliberator) is the right design.

It is the only option that addresses all three problems in §2. Options
B and C are partial fixes that leave at least one of (§2.1, §2.2, §2.3)
unsolved. Option D is a deeper architectural rebuild that affects the
provider contract — too large a change for a single redesign pass.

Implementation phases (rough estimates):

1. **Spec amendment** in `docs/specs/2026-05-01-consensus-review-v1-design.md`
   §3.4 (loop control flow) and a new §3.6 defining `Verdict v2`. Plus
   ADR amendment to ADR 005 ("binary gate at zero P0/P1" → "deliberator
   fires at every final round"). ~2h.
2. **New prompt template** `prompts/arbiter-v2.0.md` covering the
   `merge`/`merge_with_followup`/`block_pending_fixes`/`decline`
   verdict shape with examples. ~2h.
3. **Code change** in `consensus-review.ts`: remove the
   `arbiter_eligible`-only gate around the arbiter call site
   (line 548 area). Call arbiter on every final round. ~1h.
4. **Type update** for `ArbiterVerdict` → `VerdictV2` in `lib/types.ts`,
   with both shapes coexisting via `prompt_version` discriminant.
   `ArbiterOpts.fixDiffPath` becomes optional (was required) — handle
   absence gracefully when the deliberator runs without a fix loop
   having executed (cross-repo / `--review-only` / round-1-clean
   cases). ~1h.
5. **Sticky-comment update** in `lib/sticky-comment.ts` to render the
   new verdict header (was `Arbiter: approve`, becomes
   `Verdict: merge_with_followup (2 advisory)`). ~1h.
6. **Migration flag** `--use-verdict-v2` (default false initially) to
   allow A/B comparison runs before flipping the default. ~1h.
7. **Empirical comparison runs** on N PRs (in-repo + cross-repo) to
   measure verdict agreement, false-positive rates, and per-PR cost
   delta vs current arbiter. ~3h once code lands.

Total: ~11h impl + ~3h validation. Higher than the current arbiter's
maintenance burden, but the redesign permanently unblocks cross-repo
verdicts and the marketplace path.

## §5 Impact on related work

### §5.1 konsensu init self-hosted runner spec (PR #36)

`docs/specs/2026-05-09-self-hosted-runner-init-design.md` §3.5 describes
the post-merge-issue-fallback step that opens an issue when a PR is
merged mid-review. That step currently consumes the `ArbiterVerdict`
type and posts the verdict + reasoning into the issue body. After
Verdict v2 lands, the post-merge step's body template needs the new
fields (`blocking_findings`, `advisory_findings`). One-line forward
reference to this redesign should be added to that spec's "open
questions deferred to v2" section.

### §5.2 sticky-comment.ts

Top-of-comment verdict header changes:
- Before: `**Arbiter:** approve (confidence 0.92)`
- After:  `**Verdict:** merge_with_followup (confidence 0.85, 2 advisory)`

Layout impact is small — single header line. The findings table below
gains an `Advisory?` column or marks advisory-flagged rows visually.

### §5.3 Cloud-free PoeAltCrafter workflow (`konsensu-cloud-free` worktree)

The workflow currently invokes `bun consensus-review.ts --review-only`,
which suppresses any verdict regardless of design. Under option (a)
semantics (recommended in §6), `--review-only` will still invoke the
deliberator. The workflow does **not** need to drop `--review-only`;
it only needs to be updated to handle the new `block_pending_fixes` /
`decline` verdict output fields (e.g., set GitHub PR check status
accordingly). Dropping `--review-only` would be actively harmful here:
it would re-enable the fix loop against the wrong `repoRoot`,
recreating the §2.3 cross-repo gap exactly. Out of scope for the
current cloud-free workflow PR; flag in that PR's description as a
follow-up.

### §5.4 Convergence-downgrade rule (PR #34, on `main`)

The convergence-downgrade rule (`lib/convergence-downgrade.ts`) created
a new path to `arbiter_eligible`: when all remaining P0/P1 clusters are
single-lineage, the downgrade can drive `unresolved_p0_p1_count` to 0
without any fix attempt. Under Verdict v2 this distinction collapses
(deliberator fires regardless), but the convergence-downgrade
preservation of `severity_consensus_pre_convergence` becomes an input
the deliberator should use ("this finding was downgraded for low
cross-vendor signal — weight as advisory unless evidence is strong").

## §6 Open questions / non-goals

- **Should Verdict v2 deliberate in mock mode?** Probably no — keep
  mock as scoring-only for test fixtures. Mock results should be
  deterministic, and deliberation introduces LLM call dependency.
- **Should `--review-only` suppress Verdict v2?** Two interpretations:
  (a) `--review-only` means "no fix loop, but still deliberate" — keep
  Verdict v2 on; (b) `--review-only` means "skip everything downstream
  of review including verdict" — keep current behavior. Recommend (a)
  for usefulness; flag the user-facing meaning change.
- **Multi-vendor deliberation?** Could the deliberator itself be
  multi-vendor (e.g., Opus + a free-tier alternate) rather than a
  single Claude call? Aligns with konsensu's thesis but adds latency.
  Defer to v2.1 — keep v2 as single-Opus.
- **Verdict v2 vs ADR 011 (anti-self-validation)?** Verdict v2 outputs
  are operational signals, not validation evidence. Preserve ADR 011
  framing in the v1.3.x spec amendment. Should be a one-line note,
  not a wholesale ADR rewrite.
- **Evidence preservation for downgrade rule:** Verdict v2 should be
  fed `severity_consensus_pre_convergence` (when present) so the
  deliberator can weight cross-vendor signal explicitly in its
  reasoning.

## §7 Migration strategy

Phase 1 (~1 week): ship Verdict v2 alongside the current arbiter via
`--use-verdict-v2` flag (default OFF). Both code paths coexist behind
the `prompt_version` discriminant on the verdict object. Sticky-comment
renders either shape based on `prompt_version`.

Phase 2 (~2-4 weeks): empirical comparison runs on N PRs (target N ≥
10) covering both in-repo and cross-repo cases. Capture per-PR verdict
agreement, false-positive rate, and cost delta. Frame all comparison
data as observational per ADR 011 — not validation evidence.

Phase 3 (1 release cycle): flip default to `--use-verdict-v2`.
Deprecate the legacy arbiter via `--legacy-arbiter` opt-in flag.

Phase 4 (1 minor version after default flip): remove the legacy
arbiter code path and its prompt template. Migrate any remaining
external consumers of the `ArbiterVerdict` type.

## §8 ADR implications

The redesign changes the arbiter's semantic role: from "post-fix
verification gate fired only when zero P0/P1 remain" to "per-final-round
deliberator that fires regardless of fix outcome." That is sufficient
semantic shift to warrant an ADR amendment.

Targets for amendment:
- **ADR 005** ("3-round cap, arbiter binary gate at zero P0/P1"): the
  binary-gate sentence becomes false under Verdict v2. A new ADR
  (e.g. ADR 021) should supersede ADR 005 with the updated arbiter-gate
  language. The same new ADR should reference the ADR 010 amendment.
  In-place edits to locked ADRs are not the project pattern.
- **ADR 010** ("Score-based early-halt on plateau detection"): the
  Neutral-section clause "Arbiter remains gated on
  `unresolved_p0_p1_count == 0`" becomes false under Verdict v2.
  ADR 010 explicitly extends ADR 005's arbiter gate, so it carries the
  same stale framing and must be amended in lockstep via the new
  superseding ADR.
- **ADR 014** (cross-vendor convergence as trust signal): no change
  required — Verdict v2 still consumes the same convergence signal,
  just from a different gate position. Optional clarifying note.

All amendments should land in the same PR as the spec amendment in §4.

## §9 Methodology note

This spec is forward-looking and does not generate empirical claims.
The implementation phases (§4 step 7) and migration phases (§7 phase 2)
will produce empirical exhibits, but until those land any statement
about "Verdict v2 produces N% agreement with current arbiter" should
be framed as observational per ADR 011 and labeled as such. The current
spec contains zero accuracy claims and the design alone is not validated
evidence.

## §10 Revision log

- v0.1 (2026-05-10): initial design draft. Captures the gap surfaced
  by the 2026-05-10 PoeAltCrafter cross-repo dogfooding run on `main`
  at d8771fe; no implementation yet.
