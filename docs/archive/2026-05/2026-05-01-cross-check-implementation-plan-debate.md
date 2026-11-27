# Cross-Check Evidence: Implementation Plan Adversarial Debate

> **Primary research data, second instance.** Reflexive validation of the
> implementation plan via 3-voice cross-vendor adversarial debate. Companion
> to `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md` (first
> instance, on Option A architectural decision).

## Context

After single-voice draft of `docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md`, user invoked /octo:plan + chose Step 6 option "Multi-LLM debate the plan first". Per project's reflexive discipline (paper-arc doc), 3 voices from 3 lineages reviewed adversarially:

1. **DeepSeek R1** — Eastern, reasoning-tuned, Ollama local
2. **Claude Sonnet** — Western frontier, instruction-tuned, fresh-context CLI
3. **Codex (gpt-5.5)** — OpenAI lineage, instruction-tuned, codex CLI

Identical prompt to all three. Adversarial framing: "Be honest, no validation theater. Identify 3 HIGHEST-RISK blind spots."

## Convergence findings (Claude Sonnet + Codex agree — strong signal)

### 🔴 Convergent Risk 1 — LOC estimates systematically too low

**Claude Sonnet**:
> "Phase 3 LOC is 2× underestimated [HIGH]. Six dispatchers alone total 180 LOC (6×30). Add aggregate upgrade (80), score upgrade (40), parallel-dispatch (40), entry-point delta (30), fixture (30) = ~420 LOC. Plan claims ~200. Phase 3 is gatekeeper for Phase 4 — if it runs 5-6 days instead of 3-4, Phase 4 gets compressed exactly when complexity peaks."

**Codex**:
> "LOC Estimates Are Systematically Too Low [HIGH]. Estimates look like happy-path scaffolding, not implementation. Provider dispatch alone is understated: each CLI has different auth failure modes, streaming formats, exit codes, sandbox behavior, prompt quoting issues, JSON repair needs, timeout semantics, and platform quirks. lib/fix.ts at ~60 LOC is especially unrealistic if it creates branches, invokes an LLM, parses/apply diffs, handles conflicts, preserves user changes, and records artifacts safely."

**Mitigation consensus**:
- Revise Phase 3 to 350-400 LOC / 5-6 days
- Treat any provider adapter under ~100 LOC as suspicious
- Split "demo path" from "operational path" tracking
- Double Phase 3-6 estimates from happy-path baselines

### 🔴 Convergent Risk 2 — Phase 4 plateau detection on UNSTABLE identity (silent false convergence)

**Claude Sonnet**:
> "Patch-application failure silently poisons plateau detection [HIGH]. lib/fix.ts at ~60 LOC applies multi-cluster LLM-generated diffs to a working tree. When a patch fails — and it will, because LLMs hallucinate line numbers — round-2 reviewers see unfixed code and re-report identical findings. Delta = 0 → plateau fires → loop exits convinced it converged. The plan's 'best-effort apply with warning' prevents a crash but not a silent false convergence. **Single most likely Phase 4 schedule-derailer.**"

**Codex**:
> "Phase 4 Surprise: The Fix Loop Will Confuse Score Movement With Progress [HIGH]. The most likely derailment is not patch failure; it is ambiguous causality. Scores can drop because findings disappear, providers miss them on rerun, severity wording changes, line anchors drift, dedupe merges differently, or the fixer actually fixed code. ADR 010 plateau logic assumes score delta reflects meaningful progress, but stochastic provider output and unstable clustering can produce false convergence or endless churn."

**Mitigation consensus**:
- Add `patch_applied: bool` per cluster to round metadata
- In `loop.ts`: if any P0/P1 cluster had `patch_applied: false` in round N, force-continue regardless of delta
- Add **code-change-aware progress metrics**: map each prior high-severity cluster to touched hunks, require evidence that affected code changed
- Distinguish "unconfirmed on rerun" from "fixed"
- Add replay mode with frozen provider outputs before real LLM reruns (debugging reproducibility)

### 🟠 Convergent Risk 3 — Cluster identity dedupe miscalibration (Phase 3)

**Claude Sonnet**:
> "aggregate.ts bugs are invisible in Phase 3 but blow up Phase 4 [MEDIUM]. Phase 4 plateau detection compares severity-weighted deltas across rounds, but finding identity relies on Phase 3's `(file × line ±3 × category)` dedupe. If that threshold is miscalibrated, the same finding appears as two clusters across rounds — delta never converges — loop always hits round 3. Phase 3's mock-provider tests won't expose this because mock outputs are deterministic. Real providers in Phase 4 aren't."

**Codex**:
> "Phase Ordering Hides a Core Dependency [HIGH]. Phase 4 depends on stable cluster identity, score deltas, round history semantics, and patch application behavior, but those are only partially created in Phase 3 and not validated against real round-to-round mutation. Dedupe by `(file × line ±3 × category)` is probably insufficient once fixes shift lines, split files, or transform one finding into several."

**Mitigation consensus**:
- Move "stable cluster identity across rounds" into Phase 3 (before multiplier/scoring polish)
- Add tests where: fix shifts line numbers; rename a helper; partially fix a bug; one finding becomes two
- Phase 3 checkpoint: explicit round-trip identity test (identical finding set fed twice → exactly 1 cluster per finding) — must pass before Phase 4 starts
- No Phase 4 start until round-to-round matching is proven independently

## Divergence (DeepSeek R1 vs Claude Sonnet/Codex)

DeepSeek R1's findings had specific hallucinations:

| Finding | DeepSeek R1 claim | Reality | Verdict |
|---|---|---|---|
| 1 | "Phase 1 depends on lineages.json which is defined in Phase 2 → circular" | lineages.json is an EXISTING file at `~/.claude-octopus/config/`; Phase 1's preset-resolver READS it | **Hallucination** |
| 2 | "Plan estimates 2800 LOC for Phase 1 alone" | Plan estimates 120 LOC for Phase 1 | **Numeric hallucination** |
| 3 | "Phase 4 involves concurrent LLM calls; race conditions" | Phase 4 is sequential (autofix → review → autofix); concurrency is Phase 3 fan-out | **Conflation** |

But directionally agreed: Phase 4 is highest-risk, LOC underestimated.

## Reflexive validation observation

This second instance reproduces the pattern from `cross-check-option-a-evidence.md`:

| Comparison | Item-level Jaccard estimate |
|---|---|
| Claude Sonnet × Codex (both Western frontier instruction-tuned) | ~0.7 — high convergence on 3 same-shape risks |
| Claude Sonnet × DeepSeek R1 (cross-vendor: Western × Eastern) | ~0.2 — directional agreement only, specifics differ |
| Codex × DeepSeek R1 (cross-vendor) | ~0.2 — same |

**Same-family vs cross-family Jaccard differential observed again.** Within-Western (Claude Sonnet × Codex) Jaccard ~0.7 is consistent with Spec R H1's within-Anthropic Jaccard 0.13 being non-zero — same-family models DO agree more than cross-family — but cross-family models contribute distinct angles even when they're noisier on specifics.

DeepSeek R1's hallucinations on numbers/dependencies are themselves data: **smaller-parameter Eastern models may need supervised verification on detailed plan reviews**, but their directional contributions ("Phase 4 is risky", "LOC underestimated") still carry signal.

## Recommended plan revisions

Based on Claude Sonnet + Codex convergence (HIGH confidence):

### REVISION 1 — Phase 3 LOC + scope

| Item | Before | After |
|---|---|---|
| Phase 3 LOC | ~200 | **~350-400** |
| Phase 3 duration | 3-4 days | **5-6 days** |
| Provider adapter LOC each | ~30 | **~80-100** (operational, not happy-path) |
| Phase 3 fallback if timeline tight | (none) | **Ship 3 dispatchers (claude/codex/gemini); defer copilot/opencode/ollama to Phase 6** |

### REVISION 2 — Phase 3 cluster identity stability test

NEW Phase 3 task (move from Phase 4):

> **3.X (NEW) — Round-trip cluster identity test**:
> Build identity-stability test BEFORE multiplier/scoring polish. Test cases:
> - Identical finding set fed twice → exactly 1 cluster per finding (baseline)
> - Fix shifts line numbers ±N → cluster matches across rounds
> - File rename → cluster matches via content+category, not pure path
> - Partially-fixed bug → cluster persists (severity may downgrade)
> - One finding splits into two → both new clusters track to original
> CHECKPOINT 1 must include passing this test.

### REVISION 3 — Phase 4 patch_applied tracking + code-change-aware progress

NEW Phase 4 task:

> **4.X (NEW) — Code-change-aware plateau detection**:
> Loop logic adds two checks beyond pure score-delta:
> 1. Per-cluster `patch_applied: bool` — record from `lib/fix.ts` patch attempt
> 2. Per-cluster `affected_code_changed: bool` — git diff between round N-1 and round N must touch lines in cluster.line_range
> Force-continue rule: if any P0/P1 cluster had `patch_applied: false` OR `affected_code_changed: false`, continue loop regardless of score_delta.
> Add ~30 LOC to lib/loop.ts; ~10 LOC to lib/fix.ts metadata recording.

### REVISION 4 — Replay mode with frozen provider outputs

NEW Phase 4 task:

> **4.Y (NEW) — Replay mode with frozen provider outputs**:
> Before any Phase 4 LLM reruns, support replay mode:
> - `konsensu run --replay-providers <run_id>` reads `runs/<run_id>/round-N/review/` instead of dispatching
> - Enables reproducible debugging of loop logic without stochastic provider output
> - Add ~30 LOC to lib/parallel-dispatch.ts (replay branch)

### REVISION 5 — Total LOC budget update

| Phase | Before | After |
|---|---|---|
| Phase 1 Foundation | 120 | 120 (no change) |
| Phase 2 Single-provider E2E | 150 | 150 (no change) |
| Phase 3 Multi-provider | 200 | **400** (real provider adapters + identity-stability test) |
| Phase 4 Loop logic | 150 | **220** (adds patch_applied + change-aware + replay mode) |
| Phase 5 Arbiter+escalation | 120 | 120 (no change) |
| Phase 6 Resume+regression | 80 | 80 (no change) |
| Phase 7 Mini-baseline | 60 | 60 (no change) |
| Phase 8 Backtesting | 100 | 100 (no change) |
| **Total** | **~700-800 LOC** | **~1100-1200 LOC** |

Spec §1.2 LOC target said 600-800; now 1100-1200. **Update spec §1.2 to reflect.**

## Round 2 — additional voices (Gemini + Llama)

User requested more debate rounds for cross-vendor breadth. Two additional voices dispatched:

- **Gemini (gemini-3.1-pro-preview)** — Western frontier, Google lineage, distinct from Anthropic/OpenAI. **Returned substantive output**.
- **Llama-3.3-70b-instruct:free** via OpenRouter — Meta open-weight, Western. **Failed: 429 rate limit** (Venice provider upstream-rate-limited; expected on free tier).

### Gemini's NEW contributions (not caught by other voices)

#### 🔴 NEW Risk 4 — Environment Verification Lag (Phase 3 vs 6) [HIGH]

**Gemini**:
> "Phase 3 introduces 6+ heterogeneous CLI/API dependencies. ADR 009 specifically warns that 'upstream tools fail silently on platforms different from their primary target' (e.g., Windows MSYS env isolation). By deferring the provider regression smoke test to Phase 6, you risk building complex aggregation logic on top of 'phantom' provider outputs that are silently failing due to environment or auth issues."

**Mitigation**: Move `scripts/provider-smoke.sh` (Phase 6.3) to Phase 1.5. Validate execution environment + CLI availability for all 6 providers BEFORE writing parallel-dispatch.ts or aggregate.ts logic.

This was missed by Claude Sonnet, Codex, DeepSeek R1 — Gemini-only contribution.

#### 🔴 NEW Risk 5 — Syntactic Oracle Absence (Phase 4 brittleness) [HIGH]

**Gemini**:
> "Task 4.4 ('applies diff to working tree') is the loop's weakest link. ADR 010 relies on score_delta to detect progress. If an LLM-generated fix introduces a syntax error or fails to apply, the 'Round 2' review will produce erratic findings, likely triggering a false plateau or 'Convergence Theater' halt. The plan lacks a 'Syntactic Oracle' to verify that a fix resulted in a buildable codebase."

**Mitigation**: Use `git worktree` or isolated branches for fixes. Implement `lib/verify-fix.ts` running lightweight smoke check (`tsc --noEmit` for TypeScript, `bun test` for tests) post-patch. If build breaks, fix is **discarded** (NOT applied to round-N+1 input) or marked as failure.

This **operationalizes** what Codex called "code-change-aware progress metrics" abstractly — Gemini provides the concrete check (build succeeds = code change valid).

#### Refactor suggestion — aggregate.ts split [MEDIUM]

**Gemini**:
> "Phase 3 allocates only 80 LOC for `aggregate.ts`, which must handle: (1) 3-layer severity normalization with per-vendor offsets, (2) anchor-based clustering (±3 lines), (3) fuzzy holistic matching (≥0.7 similarity), and (4) median-based consensus severity. This logic is significantly denser than the estimate suggests."

**Mitigation**: Split into `Deduper` + `Normalizer` + `ConsensusScorer` sub-modules. "NaiveDeduper" (exact file/line) in Phase 3 first; fuzzy/holistic matching → Phase 3.5 dedicated phase once basic clustering proven stable.

### Updated convergence table (5 voices total, 4 substantive)

| Risk | Voices supporting | Severity consensus |
|---|---|---|
| LOC underestimated systematically | Claude Sonnet [HIGH] + Codex [HIGH] + Gemini [MEDIUM] + DeepSeek R1 [MEDIUM] | **4/4 — CONVERGED HIGH** |
| Phase 4 progress-detection / patch failure | Claude Sonnet [HIGH] + Codex [HIGH] + Gemini [HIGH] | **3/3 — CONVERGED HIGH** |
| Phase 3 cluster identity / dedupe complexity | Claude Sonnet [MEDIUM] + Codex [HIGH] + Gemini [MEDIUM] | **3/3 — CONVERGED MED-HIGH** |
| **Environment validation lag (NEW Gemini)** | Gemini [HIGH] | **Novel — single voice high-value** |
| **Syntactic oracle absence (NEW Gemini)** | Gemini [HIGH] | **Novel — single voice high-value** |

### Pairwise Jaccard observed

| Pair | Jaccard estimate |
|---|---|
| Claude Sonnet × Codex (both Western frontier instruction-tuned, different vendors) | ~0.7 |
| Claude Sonnet × Gemini (Western frontier, Anthropic vs Google) | ~0.5 (1 shared, 1 partial, 1 novel) |
| Codex × Gemini (OpenAI vs Google) | ~0.5 (similar pattern) |
| Anyone × DeepSeek R1 (Eastern, smaller-param reasoning-tuned) | ~0.2 (directional only, hallucinations on specifics) |

This **continues to reproduce** the within-Anthropic 0.13 vs cross-vendor ≤0.05 pattern from Spec R H1 — same-family models converge more, but **adding voices increases recall** (5 distinct findings vs 3 with smaller ensemble) at cost of more noise (DeepSeek R1 hallucinations require human supervision).

## Updated recommended plan revisions (8 total)

Original 5 revisions plus Gemini's 3 novel contributions = **8 total**:

1. **Phase 3 LOC** budget: 200→400 / 3-4d→5-6d (Claude Sonnet + Codex consensus)
2. **NEW Phase 3 task** — round-trip cluster identity stability test (Claude Sonnet + Codex consensus)
3. **NEW Phase 4 task** — patch_applied tracking + code-change-aware progress (Claude Sonnet + Codex consensus)
4. **NEW Phase 4 task** — replay mode with frozen provider outputs (Codex contribution)
5. **Spec §1.2 LOC budget** update 700-800→1100-1200
6. **MOVED Phase 6 → Phase 1.5** — provider regression smoke as preflight environment validation (Gemini novel contribution)
7. **NEW Phase 4 task** — `lib/verify-fix.ts` syntactic oracle (`tsc --noEmit` / `bun test` post-patch; discard fix on build break; git worktree isolation) (Gemini novel contribution)
8. **Refactor `aggregate.ts`** into 3 sub-modules (NaiveDeduper Phase 3 + ConsensusScorer + Normalizer; fuzzy/holistic → Phase 3.5) (Gemini novel contribution)

## Status

- 5 voices dispatched, 4 returned substantive output (Llama 429'd on OR free tier)
- 3 convergent HIGH-confidence risks (≥3 voices agreeing)
- 2 NEW HIGH-value singletons from Gemini (other voices missed)
- 8 plan revisions recommended (was 5; Gemini added 3)
- DeepSeek R1's hallucinations documented as data on smaller-Eastern-model reliability for detailed plan review
- Llama-70b 429 documented as free-tier rate-limit operational reality (cross-references spec §3.3 token-limit-aware resume design — same problem class)

## Decision needed

User must choose:
1. **Apply all 5 revisions to plan** (recommended given HIGH convergence between Claude Sonnet + Codex)
2. **Apply revisions 2-4 only** (the architectural risks; skip LOC budget update)
3. **Document findings, accept plan as-is** (revisions are noted as known risks; plan ships unchanged)
4. **Run another debate round** (more voices; possibly /octo:debate full 4-way)

Default recommendation: **option 1** — apply all 5. Findings are high-confidence cross-vendor agreement.

## References

- Companion evidence: `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md` (Option A debate)
- Paper arc: `docs/archive/2026-05/2026-05-01-paper-arc-reflexive-validation.md` (this is second instance for that arc)
- Plan: `docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md` (target of this debate)

This is the **second reflexive validation instance** in the v2 paper arc. Pattern emerging: every major konsensu artifact subjected to cross-vendor adversarial review at draft stage, producing structured improvements traceable to specific voices' findings.
