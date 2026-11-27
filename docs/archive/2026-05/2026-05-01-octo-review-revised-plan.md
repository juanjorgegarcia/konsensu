# octo:review — revised implementation plan (3-voice cross-check)

> **Third reflexive validation instance** in the v2 paper arc. Verifies the
> 8 plan revisions applied via Edit tool after the 5-voice debate. 3 voices
> from 3 lineages reviewed the diff (HEAD~1..HEAD).

## Context

After the 5-voice debate produced 8 revision recommendations, those revisions were applied via Edit tool to:
- `docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md`
- `docs/specs/2026-05-01-consensus-review-v1-design.md` (§1.2 LOC update)

Per user's process discipline, post-application review was dispatched: 3 voices on the resulting git diff, asking specifically whether the revisions were faithfully applied without introducing new inconsistencies.

## Voices reviewed

- **Claude Sonnet** (Western, Anthropic, fresh-context CLI)
- **Codex** (gpt-5.5, Western, OpenAI)
- **Gemini** (Western, Google, gemini-3.1-pro-preview)

(Eastern lineage Llama-70b also dispatched but 429'd on free tier — same operational constraint as round 2 debate.)

## CRITICAL CONVERGENT FINDING (Claude Sonnet + Codex agree, Gemini missed)

### 🔴 HIGH — Task 3.12 ↔ Task 3.8a logical contradiction

**Claude Sonnet**:
> "Task 3.12 case (b) requires fuzzy line-shift cluster matching (line ±N). Task 3.8a explicitly defers fuzzy/holistic dedupe to 'Phase 3.5 if time-constrained' in favour of exact-match NaiveDeduper. Case (b) will fail by design if 3.8a's deferral is exercised. CHECKPOINT 2 requirement (3.12 must pass) conflicts with 3.8a's escape hatch."

**Codex**:
> "3.8a explicitly ships NaiveDeduper with exact `file × line × category`, deferring fuzzy/holistic matching. But 3.12 requires ±N line tolerance, rename matching via content+category, partial-fix persistence, and split lineage. That test cannot pass with the proposed Phase 3 implementation."

**Resolution required.** Three options:
- **(a) Move 3.8a fuzzy capability into Phase 3** (no Phase 3.5 deferral) — adds ~30 LOC to Phase 3, but enables 3.12 to pass
- **(b) Move 3.12 case (b) down to Phase 3.5** — preserves 3.8a deferral but Phase 3 ships without round-over-round identity stability proven
- **(c) Introduce content-hash anchor** as the cluster identity (file × content_hash × category) — neither pure exact-line nor pure fuzzy; works for both Phase 3 and Phase 3.5 paths

**Recommendation**: option (a) — fuzzy matching is needed for the loop logic Phase 4 to function. Deferring it to Phase 3.5 was the wrong revision. CHECKPOINT 1's pass-gate requires 3.12 passing, so Phase 3 must implement what 3.12 tests.

This is a **logical contradiction I introduced applying the prior debate's revisions** — exactly the kind of single-voice drift that next-round cross-check is designed to catch. Reflexive validation continuing to work.

## Other convergent findings (≥2 voices agree)

### 🔴 HIGH — Phase 4 LOC header not updated (Claude Sonnet)

Three new tasks added (4.8 ~40 LOC, 4.9 ~30 LOC, 4.10 ~50 LOC = ~120 LOC). Phase 4 header still reads `~150 LOC`. Corrected Phase 4 ≈ 270 LOC → total budget exceeds stated 1100-1200 ceiling. **Budget math is wrong.**

### 🔴 HIGH — Spec §1.2 component table not updated (Claude Sonnet + Codex)

Debate revised dispatch adapters to ~80-100 LOC each and split aggregate.ts into three modules. The prose below the table was updated; the table itself still shows "~30 each" and "~80". Readers see contradicting numbers in same section.

### 🟡 MED — Provider count "6 vs 7" inconsistency (Claude Sonnet + Codex)

Plan repeatedly says "all 6 providers"; task 1.7 lists 7 (claude, codex, gemini, copilot, opencode, ollama, openrouter). Either OpenRouter is a router/preset or Phase 3/LOC estimates undercount.

### 🟡 MED — "4 new Phase 4 tasks" misclaim (Codex)

Phase 4 additions are 4.8, 4.9, 4.10 — three tasks, not four. 3.12 is Phase 3; 1.7 is Phase 1.

## Single-voice findings (novel contributions)

### Claude Sonnet alone

- 🟡 MED — Cluster schema §2.3 not updated for 4.8: `patch_applied: bool` and `affected_code_changed: bool` fields absent from §2.3 — no schema contract for implementers
- 🟡 MED — Phase 6 LOC not reduced (still ~80, but task 6.3 ~30 LOC moved to 1.7 — should be ~50)
- 🟡 MED — 4.10 multi-language oracle gap: `tsc --noEmit` / `bun test` apply only to TypeScript. Phase 7 runs against BugsInPy Python bugs. No fallback oracle specified
- 🟢 LOW — Dangling TODO reference: plan line 29 says "see TODO at end of this plan" but no TODO section exists at end

### Codex alone

- 🟡 MED — 4.8 underspecified: `affected_code_changed` based on git diff touching `cluster.line_range` is brittle after line shifts, renames, formatting, generated files, multi-file fixes. Needs stable anchor strategy tied to 3.12 (otherwise force-continue loops forever)
- 🟡 MED — 4.10 needs transaction semantics: "use git worktree isolation" is good, but task should specify merge/discard boundaries, dirty-tree handling, dependency install assumptions, timeout, pre-existing test failure handling
- 🟡 MED — Phase 3.5 referenced but not defined (task 3.8a says "defer to Phase 3.5" but no Phase 3.5 section exists)
- 🟡 MED — Provider capability matrix missing (auth, streaming, JSON mode, timeout, cancellation, stderr semantics — different per CLI)
- 🟡 MED — Schema/versioning for replayed provider outputs (replay mode 4.9 needs to handle schema evolution)
- 🟡 MED — Failure taxonomy missing (provider unavailable vs malformed output vs model refusal vs tool crash — different recovery paths)
- 🟡 MED — Rename/content matching likely requires captured context hashes (not just file/line/category)

### Gemini alone

- 🟡 MED — Concurrency governor missing: 6 providers fanned out simultaneously may trigger rate limits or local OS file descriptor exhaustion not covered in 1.7
- 🟡 MED — Worktree lifecycle: 4.10 introduces git worktree isolation but lacks cleanup/garbage collection. Repeated failures leave orphaned worktrees
- 🟢 LOW — Secret validation: 1.7 checks CLI binary availability but not credential validity/expiration
- 🟢 LOW — Cost guardrails missing: 6 providers across multiple rounds = geometric cost; no max-token-spend or max-dollar-spend circuit breakers

## Verdicts

| Voice | Verdict |
|---|---|
| Claude Sonnet | **Not complete.** Phase 4 LOC arithmetic + §1.2 table staleness are blockers — will cause immediate confusion at implementation start. Fix before locking. |
| Codex | "Revisions are valuable but **not complete**; main blocker is dedupe/identity contradiction." |
| Gemini | "**Faithful and well-formed.** Proceed with these 8 revisions." (less critical; missed 3.12/3.8a contradiction) |

**2 of 3 voices say NOT COMPLETE. 1 of 3 says proceed.**

## Reflexive observation #3

This is the **third instance** of the heterogeneity thesis demonstrated reflexively on konsensu's own design:

| Instance | Subject | Voices | Convergence pattern |
|---|---|---|---|
| 1 (Option A debate) | Original spec score-as-merge-gate vs ADR 005 binary | Claude Sonnet + DeepSeek R1 | Different epistemic frameworks (strict vs permissive) |
| 2 (Plan debate) | 5-voice on implementation plan | Claude Sonnet + Codex + Gemini + DeepSeek R1 + Llama (failed) | Converged on 3 risks; Gemini added 2 novel singletons |
| 3 (this review) | 3-voice on revised plan diff | Claude Sonnet + Codex + Gemini | Convergent contradiction (3.12 ↔ 3.8a) caught by 2/3; Gemini permissive verdict missed it |

Gemini's "permissive default" pattern from instance #1 (DeepSeek R1) reproduces here in instance #3 — Gemini said "proceed" while Claude Sonnet + Codex said "blockers." The pattern of **same-vendor-family agreement vs cross-cultural divergence** continues to manifest.

Within-Western-frontier Jaccard ~0.6-0.7; cross-cultural lower variance per voice but additive recall.

## Recommended next-action

**Apply consensus fixes** (HIGH-confidence multi-voice catches):

1. **Resolve 3.12 ↔ 3.8a contradiction** (option (a): move fuzzy matching into Phase 3, drop Phase 3.5 deferral)
2. **Update Phase 4 LOC header** from 150 to ~270
3. **Update spec §1.2 component table** to reflect ~80-100 each + 3-module aggregate split
4. **Update Phase 6 LOC** from 80 to ~50 (task 6.3 moved to 1.7)
5. **Resolve "4 new tasks"** misclaim → "3 new tasks in Phase 4"
6. **Pick provider count**: either say "7 with OpenRouter" consistently OR define OpenRouter as a router-not-provider in §1.2
7. **Add to spec §2.3 cluster schema**: `patch_applied: bool` and `affected_code_changed: bool` fields
8. **Define Phase 3.5 explicitly** OR remove "defer to Phase 3.5" and merge into Phase 3
9. **Remove "see TODO at end"** dangling reference

Then optionally: address Codex/Gemini singletons (concurrency governor, secret validation, worktree GC, cost guardrails, provider capability matrix, failure taxonomy, content-hash anchor) — these are MED/LOW severity expansions, not blockers.

User's call: apply all 9 consensus fixes (recommended) vs apply blockers only (1, 2, 3, 4) vs document and defer.

## Status

- 3-voice review delivered substantive output
- 1 critical convergent contradiction caught (3.12 ↔ 3.8a)
- 4 HIGH-MED convergent or near-convergent issues
- 14 single-voice MED/LOW expansions identified

Plan is **valuable but not yet locked** for implementation start. Resolution of contradictions recommended before Phase 1 begins.

## References

- Companion 5-voice debate: `docs/archive/2026-05/2026-05-01-cross-check-implementation-plan-debate.md`
- Companion Option A debate: `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md`
- Paper arc: `docs/archive/2026-05/2026-05-01-paper-arc-reflexive-validation.md`
- Plan being reviewed: `docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md`
- Spec under §1.2 update: `docs/specs/2026-05-01-consensus-review-v1-design.md`
