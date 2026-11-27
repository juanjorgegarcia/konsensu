---
spec: consensus-review-implementation-plan
version: v0
status: planned (not started; superseded by execution log when implementation begins)
date: 2026-05-01
parent_spec: docs/specs/2026-05-01-consensus-review-v1-design.md
references:
  - docs/specs/2026-05-01-consensus-review-v1-design.md
  - docs/archive/2026-05/2026-05-01-13-probes-parameter-evidence-extraction.md
  - docs/research/2026-05-01-cli-and-model-inventory.md
  - docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md
  - docs/archive/2026-05/2026-05-01-paper-arc-reflexive-validation.md
  - docs/octopus-patches/2026-05-01-openrouter-free-defaults.md
  - docs/adr/00[1-9]-*.md, docs/adr/010-*.md
---

# consensus-review v1 — implementation plan (v0 build)

## Plan provenance

This plan is **single-voice v0 draft** (Claude, Opus 4.7). Per project's reflexive cross-vendor discipline (`docs/archive/2026-05/2026-05-01-paper-arc-reflexive-validation.md`), substantial architectural decisions during implementation should be cross-checked by an epistemically-orthogonal voice (DeepSeek R1 local + Claude Sonnet fresh-context recommended) before locking. Pre-implementation debate via `/octo:debate` available at Step 6 of the parent `/octo:plan` flow.

## Phase ordering (8 phases, ~4-6 weeks total — revised post-debate)

> **LOC budget revision** — original spec §1.2 estimated `~600-800 LOC`; post-debate analysis (4 voices converged via `docs/archive/2026-05/2026-05-01-cross-check-implementation-plan-debate.md`) revises to **~1100-1200 LOC**.
>
> Increase driven by: realistic provider adapter LOC (~80-100 each, not ~30 happy-path) per Codex; aggregate.ts split into 3 sub-modules (~130 LOC vs 80, post-3-voice-review content-hash anchor adds another ~30) per Gemini + Claude Sonnet + Codex; lib/fix.ts production-grade implementation; **4 NEW tasks added** (one in Phase 3 — 3.12 cluster-identity test; three in Phase 4 — 4.8 code-change-aware progress, 4.9 replay mode, 4.10 syntactic oracle); Phase 6.3 moved to Phase 1.7 as preflight (~30 LOC absorbed by Phase 1, Phase 6 reduced to ~50 LOC).
>
> Spec §1.2 LOC narrative + component table both need updating to reflect this — see Appendix at end of this plan for the §1.2 update checklist.

```
Phase 1 (Foundation)        ──┐
                              │
Phase 2 (Single-provider E2E)─┴─→ FIRST CHECKPOINT (smoke synthetic PR works)
                              │
Phase 3 (Multi-provider)    ──┤
                              │
Phase 4 (Loop logic)        ──┴─→ SECOND CHECKPOINT (3-round loop converges on synthetic)
                              │
Phase 5 (Arbiter+escalation)──┤
                              │
Phase 6 (Resume+regression) ──┴─→ THIRD CHECKPOINT (full v0 pipeline + resume working)
                              │
Phase 7 (Mini-baseline)     ──┤
                              │
Phase 8 (Backtesting)       ──┴─→ V0 SHIP CHECKPOINT (mini-baseline doc + backtest cmd)
```

Each checkpoint = stop-and-decide point. Cross-vendor debate optional but recommended at checkpoints 2 and 3.

---

## Phase 1 — Foundation (`~150 LOC`, 1-2 days)

> **Post-debate revision**: Phase 1 LOC bumped from 120 to 150 to absorb new task 1.7 (provider regression smoke preflight) — moved here from original Phase 6.3 per Gemini novel finding. Rationale: building aggregate logic on top of phantom provider outputs that silently fail (per ADR 009) is invisible-bug risk; preflight catches it for ~30 LOC.

**Goal**: Bun project skeleton + types + lineages.json reader. No LLM calls.

### Tasks

- **1.1** `bun init` + tsconfig + package.json + .gitignore tweaks (~10 LOC)
- **1.2** `lib/types.ts` — TypeScript types matching spec §2.2-2.7 schemas verbatim (Finding, Cluster, ScoreJson, Metadata, RoundHistory, TelemetrySpan) (~80 LOC) `[ADR + DM]`
- **1.3** `lib/preset-resolver.ts` — reads `~/.claude-octopus/config/lineages.json`, applies path overrides per ADR 007, returns `Provider[]` (~50 LOC) `[ADR]`
- **1.4** `lib/lineage-region-map.ts` — static map provider → lineage → region (Western/Eastern), per spec Appendix A.c (~30 LOC) `[DM hypothesis]`
- **1.5** `lib/severity-numeric.ts` — explicit numeric mapping + calibrate() function with banker's rounding + clamp (per spec §2.5 + Codex review fix) (~25 LOC) `[DM]`
- **1.6** `bun:test` framework setup + `test/fixtures/` directory structure (~15 LOC + fixtures)
- **1.7 (NEW post-debate, MOVED from Phase 6.3) — Provider regression smoke preflight (~30 LOC bash + repo allowlist)**: validates execution environment + CLI availability for **all 7 dispatchers** (claude, codex, gemini, copilot, opencode, ollama, openrouter) BEFORE Phase 3 builds aggregate logic on potentially-phantom outputs. Per ADR 009 documenting silent-failure modes in upstream tools (4 patches needed mid-session for orchestrate.sh probe-single). Note: OpenRouter is the 7th — counted as a separate dispatcher because each free-tier model selection (gemma/qwen/nemotron/etc.) is a distinct invocation with its own auth (`OPENROUTER_API_KEY` env), rate limits, and failure modes; not a "router" abstraction.
  - `scripts/provider-smoke.sh` pings each: `claude`, `codex`, `gemini`, `copilot`, `opencode`, `ollama`, `openrouter` (curl)
  - `.konsensu/expected-providers.json` allowlist defines the active preset's provider set + acceptance criteria (response format check)
  - **Phase 1 cannot complete until this passes** for the active preset
  - **Secret validation (Gemini expansion G2)**: smoke test verifies binary CLI presence AND credential validity — sends a 1-token "ok" prompt to each provider; binary-present + auth-failed counts as `auth_invalid` distinct from `cli_missing`. `OPENROUTER_API_KEY` env var presence checked separately.
  - Driver: Gemini novel finding #1 — environment validation lag is real risk on heterogeneous CLI fleet

### Validation (Layer 1 unit tests)

- preset-resolver returns correct `Provider[]` for given lineages.json + path globs
- severity calibrate() round-trips and clamps correctly (P0 input -0.5 offset → P0 still per banker's rounding; P1 input +1.0 → P2)
- types.ts parses example JSON from spec §2.2 without error (use Bun.file + JSON.parse + zod-style validation)

### Risks (per spec §6 pre-mortem)

- **§6 item 5 (severity attrs complexity)**: f(category, code_path, scope, specificity) is hardest part of normalize. v0: ship with category-only as MVP; full attrs in Phase 3.

---

## Phase 2 — Single-provider end-to-end (`~150 LOC`, 2-3 days)

**Goal**: Pipeline plumbing works. Pick most-reliable provider (claude or copilot), run on synthetic PR fixture, get output.

### Tasks

- **2.1** `test/fixtures/smoke-pr-synthetic/` — crafted PR with 3 known bugs (1 SQL injection, 1 race condition, 1 missing test). Documented expected findings in fixture README. (~50 LOC + fixtures)
- **2.2** `lib/dispatch-claude.ts` — invokes `claude -p ...` subprocess, parses JSONL output to `Finding[]` schema. Includes `--mock <fixture>` flag for integration tests. (~30 LOC) `[EM + DM]`
- **2.3** `lib/aggregate.ts` — degenerate single-provider path: 1 cluster per finding, no dedupe (yet), no multiplier (~20 LOC stub) `[DM]`
- **2.4** `lib/score.ts` — base_score formula with multiplier=1 single-voice case + improvement_bonus=0 (round 1 only) (~30 LOC) `[DM hypothesis]`
- **2.5** `consensus-review.ts` (entry point) — argv parse, hardcoded single-provider call, write artifacts to `runs/<run_id>/`. Just plumbing. (~50 LOC) `[DM]`

### Validation (Layer 2 integration + Layer 3 smoke synthetic)

- Run `bun run consensus-review.ts test/fixtures/smoke-pr-synthetic` produces `runs/<id>/round-1/review/claude.jsonl` + `aggregated.jsonl` + `score.json`
- Score > 0 and includes severity_penalty for at least 1 detected bug
- No errors / no incomplete files

### Risks

- **§6 item 8 (direct CLI dispatch on Linux/macOS)**: this session validated on Windows MSYS only. Phase 2 should be tested on at least one other platform before locking direct-dispatch architecture. If team is Windows-only for v0, defer Linux/macOS validation to v0.5.
- Subprocess output parsing: `claude -p` may have different stdout format than expected. Validate against actual output before locking parser.

### CHECKPOINT 1 — minimum E2E demo

**Stop and verify before Phase 3:**
- ✅ Single-provider pipeline runs end-to-end on synthetic PR
- ✅ All artifacts produced in correct filesystem layout
- ✅ Detected ≥1 of 3 known bugs
- ❌ NOT SHIPPING: this is plumbing only; rest of pipeline still TODO

If checkpoint fails: deeper issue (subprocess, types, or filesystem layout) — do not proceed to Phase 3 until resolved.

---

## Phase 3 — Multi-provider fan-out + full aggregate (`~400 LOC`, 5-6 days)

> **Post-debate revision (cross-vendor consensus)**: Original estimate ~200 LOC / 3-4 days revised upward. Per Claude Sonnet + Codex convergent finding (`docs/archive/2026-05/2026-05-01-cross-check-implementation-plan-debate.md`), provider adapter LOC was happy-path estimate; operational-grade with auth/streaming/error handling needs ~80-100 LOC each. Plus aggregate.ts upgrade is denser than estimated (Gemini #3).

**Goal**: All 7 working dispatchers (claude, codex, gemini, copilot, opencode, ollama, openrouter) dispatched in parallel. Real dedupe + multiplier.

### Tasks

- **3.1** `lib/dispatch-codex.ts` — `codex exec --skip-git-repo-check --full-auto --model gpt-5.5 --sandbox workspace-write -` subprocess invocation (~30 LOC)
- **3.2** `lib/dispatch-gemini.ts` — `gemini -p "" -o text --approval-mode yolo` (~30 LOC)
- **3.3** `lib/dispatch-copilot.ts` — `copilot --no-ask-user` (~30 LOC)
- **3.4** `lib/dispatch-opencode.ts` — `opencode run -m google/gemini-2.5-flash` (~30 LOC)
- **3.5** `lib/dispatch-ollama.ts` — `ollama run qwen2.5-coder` with stdin prompt (~30 LOC)
- **3.6** `lib/dispatch-openrouter.ts` — direct curl to `api.openrouter.ai/v1/chat/completions` with model from preset (e.g. `google/gemma-4-31b-it:free`) (~50 LOC)
- **3.7** `lib/parallel-dispatch.ts` — `Promise.all` with timeout-per-provider, partial-failure handling per spec §3.1 (~50 LOC, was 40). **Concurrency governor (Gemini expansion G1)**: bounded parallelism via semaphore (`max_concurrent_dispatches: 4` default in lineages.json), prevents simultaneous 7-provider fan-out from triggering rate limits or FD exhaustion. Per-provider Retry-After respected; provider-specific delays (e.g., OpenRouter free tier strict) backoff exponentially.
- **3.8 (split per Gemini debate + content-hash anchor per 3-voice review)** — `lib/aggregate.ts` decomposed into 3 sub-modules (~130 LOC total, was 80):
  - **3.8a — `lib/dedupe.ts` (~70 LOC)**: cluster identity with **content-hash anchor strategy** — supports both exact `(file × line × category)` match AND fuzzy line-shift / file-rename detection via `(file × content_hash × category)` fallback when line anchor drifts. Phase 3.5 deferral REMOVED per 3-voice review (Claude Sonnet + Codex convergent finding): pure exact-match would fail task 3.12 case (b), creating a CHECKPOINT 1 contradiction. Fuzzy/content-hash matching is essential for round-over-round identity stability that Phase 4 plateau detection depends on.
  - **3.8b — `lib/normalizer.ts` (~30 LOC)**: 3-layer severity normalization (raw → normalized → calibrated with per-vendor offset; uses `lib/severity-numeric.ts` from Phase 1).
  - **3.8c — `lib/consensus-scorer.ts` (~30 LOC)**: cluster severity_consensus (median of members), cross-vendor multiplier with bonus/penalty per Appendix A.c.
  Driver: Gemini novel finding #3 (LOC density) + 3-voice review (Claude Sonnet + Codex convergent: contradiction with 3.12 if fuzzy deferred). Total ~130 LOC. `[RV + DM]`
- **3.9** `lib/score.ts` UPGRADE — per-cluster multiplier with cross-cultural bonus 1.3 + same-region penalty 0.9 per Appendix A.c. Per-vendor offset application during aggregation (~40 LOC) `[DM hypothesis]`
- **3.10** Update `consensus-review.ts` for full multi-provider flow (~30 LOC delta)
- **3.11** `test/fixtures/pr-many-providers-disagree/` — same diff, 16 mock providers with different finding sets (~30 LOC fixture)
- **3.12 (NEW post-debate) — Round-trip cluster identity stability test (~30 LOC)**: build identity-stability test BEFORE Phase 3 ships, BEFORE multiplier/scoring polish. Test cases:
  - (a) identical finding set fed twice → exactly 1 cluster per finding (baseline)
  - (b) fix shifts line numbers ±N → cluster matches across rounds (anchor-tolerance test)
  - (c) file rename → cluster matches via content+category, not pure path
  - (d) partially-fixed bug → cluster persists (severity may downgrade but cluster_id stable)
  - (e) one finding splits into two → both new clusters track to original via lineage refs
  CHECKPOINT 1 must include this passing. Driver: Claude Sonnet + Codex convergent risk #3, Gemini partial-supports. Without this test, Phase 4 plateau detection builds on unstable identifiers and fires false convergence/divergence.

### Validation

- Layer 2: integration test with 16 mock providers; verify dedupe collapses correctly, multiplier produces expected value for known cluster
- Layer 3: synthetic PR with all 6 real providers; verify ≥4 distinct lineages flag findings, cross-cultural multiplier triggers for at least 1 cluster

### Risks

- **§6 item 1 (CVSS-shape weights)**: weights `[9.5, 8, 5.5, 2]` are hypothesis. If Phase 3 produces wildly inflated scores on synthetic PR, may need adjustment before continuing. Telemetry per cluster makes this debuggable.
- **§6 item 2 (cross-cultural bonus 1.3)**: similar — if cross-cultural triggering disproportionately, dial back.
- **Provider rate limits during integration testing**: 16 mocks × N test runs can hit free-tier OR limits. Use mocks for CI; real-provider integration as separate manual step.

---

## Phase 4 — Loop logic (consolidator + autofix + delta-based plateau) (`~270 LOC`, 4-5 days)

> **Post-3-voice-review LOC update**: original ~150 LOC didn't account for the 3 NEW post-debate tasks (4.8 ~40 LOC, 4.9 ~30 LOC, 4.10 ~50 LOC = ~120 LOC additional). Corrected to ~270 LOC. Duration extended 3-4d→4-5d to absorb new task complexity.

**Goal**: 3-round review→fix loop with ADR 010 plateau detection.

### Tasks

- **4.1** `prompts/consolidate-v1.0.md` + `.frontmatter` — consolidation LLM prompt (synthesizes findings → conflict-resolved fix plan) (~50 LOC prompt) `[DU + DM]`
- **4.2** `lib/consolidate.ts` — invokes Claude Sonnet (cheap) with all findings as context, gets back fix-plan markdown (~40 LOC)
- **4.3** `prompts/fix-v1.0.md` + `.frontmatter` — fixer prompt with **suggested-fixes suppressed** (anti-anchoring per claude-sonnet d7 KEY-3) (~50 LOC prompt)
- **4.4** `lib/fix.ts` — invokes Claude Sonnet (cheap) with consolidated plan, applies diff to working tree on `konsensu/round-N-fix` branch (~60 LOC)
- **4.5** `lib/loop.ts` — loop check logic per ADR 010: round 1 always continues if P0/P1 remain; round 2+ uses delta-based plateau detection (~50 LOC) `[ADR 005 + ADR 010]`
- **4.6** `lib/round-history.ts` — serialize prior rounds for fixer prompt input (anti-pingpong directive per spec §2.6) (~40 LOC) `[RV claude-sonnet d7 KEY-3]`
- **4.7** `test/fixtures/pr-3-round-converge/` — synthetic PR forcing 3-round loop (~30 LOC fixture)
- **4.8 (NEW post-debate) — Code-change-aware plateau detection (~30 LOC + ~10 LOC patch metadata)**: `lib/loop.ts` adds two checks beyond pure score-delta:
  - (a) per-cluster `patch_applied: bool` — recorded by lib/fix.ts on patch attempt
  - (b) per-cluster `affected_code_changed: bool` — git diff between round N-1 and round N must touch lines in `cluster.line_range`
  **Force-continue rule**: if any P0/P1 cluster had `patch_applied: false` OR `affected_code_changed: false`, continue loop regardless of score_delta. Prevents silent false convergence — single most likely Phase 4 schedule-derailer per Claude Sonnet + Codex convergent risk #2.
- **4.9 (NEW post-debate) — Replay mode with frozen provider outputs (~40 LOC, was 30)**: support `konsensu run --replay-providers <run_id>` that reads existing `runs/<run_id>/round-N/review/<provider>.jsonl` files instead of dispatching. **Schema versioning (Codex expansion C3)**: replay reads `runs/<id>/metadata.json:konsensu_version` and `prompts_used`, refuses replay if schema mismatched OR warns + applies migration when schema is forward-compatible. `runs/<id>/.replay-compatibility.json` records which prompts/schema versions were used; replay validates against current binary's expected versions. Required for Phase 4 testing reliability. Driver: Codex risk #3 + C3 expansion.
- **4.10 (NEW post-debate, expanded) — Syntactic oracle: `lib/verify-fix.ts` (~80 LOC, was 50)**: post-patch build verification.
  - **Multi-language oracle (Sonnet expansion S3)**: language-agnostic via repo config. `.konsensu/verification.json` declares `oracle_command` per language (e.g., `tsc --noEmit` for TypeScript, `mypy . && pytest --collect-only` for Python BugsInPy, `cargo check` for Rust). Phase 7 BugsInPy testing uses Python oracle. Falls back to `git diff --check` (only checks for whitespace errors / merge markers) if no oracle defined.
  - **Transaction semantics (Codex expansion C6)**: explicit boundaries:
    - Apply patch on `git worktree add /tmp/konsensu-round-N <branch>`
    - Run `npm install` / `pip install -r requirements.txt` (whichever applies, configurable in `.konsensu/verification.json`)
    - Run oracle command with timeout (default 60s, configurable per language)
    - Build broken → DISCARD: remove worktree, mark `patch_applied: false`, force-continue per 4.8
    - Pre-existing test failures: oracle command compared against baseline-from-round-0 captured in `runs/<id>/.baseline-oracle.txt`; only NEW failures trigger discard
  - **Worktree GC (Gemini expansion G3)**: cleanup task in `lib/resume.ts` walks `/tmp/konsensu-round-*` on every run start, removes worktrees from completed/halted runs. Prevents disk space leak.
  - Driver: Gemini novel finding #2 + Sonnet S3 + Codex C6 + Gemini G3 expansions.

### Validation

- Layer 2: integration test with mock providers across 3 rounds; verify plateau detection halts when delta < 5; verify continue when delta ≥ 5
- Layer 3: synthetic PR forces 3-round loop with real Claude Sonnet (consolidator + fixer); verify final score, round history shape

### Risks

- **§6 item 6 (convergence theater detection)**: heuristic in spec — round 2+ severity downgrade without code change. Implementation needs to compare round N's findings against round N-1 with stable identifiers. **Effort: ~40 LOC just for this**, possibly Phase 5 instead.
- **Fixer applying patches reliably**: applying multi-cluster fixes to working tree without git conflicts is non-trivial. v0 ships **best-effort apply** with warning if patch fails (cluster-by-cluster, skip on conflict).
- Round-history serialization shape may need tweaking after observing real round-2 fixer output.

### CHECKPOINT 2 — full loop on synthetic

**Stop and verify before Phase 5:**
- ✅ 3-round loop works end-to-end on synthetic PR
- ✅ Plateau detection prevents wasted rounds
- ✅ Fixer applies patches; round history fed back correctly

If checkpoint fails: complexity may have outgrown v0 LOC budget. Decide: simplify (drop convergence theater detection to v0.5?) or extend timeline.

---

## Phase 5 — Arbiter + escalation (`~120 LOC`, 2-3 days)

**Goal**: Opus 4.7 arbiter step + GitHub-native escalation (label + sticky comment).

### Tasks

- **5.1** `prompts/arbiter-v1.0.md` + `.frontmatter` — arbiter prompt with substance-check directive per claude-sonnet d7 KEY-2 (~60 LOC prompt) `[RV + RC]`
- **5.2** `lib/arbiter.ts` — invokes Claude Opus (`claude -p --model opus`), parses verdict + confidence (~40 LOC)
- **5.3** `lib/sticky-comment.ts` — generates sticky comment markdown per spec §3.5; uses `gh pr comment --edit-last` for upsert (~50 LOC)
- **5.4** `lib/labels.ts` — applies labels via `gh pr edit --add-label` per state machine in spec §3.5 (~20 LOC)
- **5.5** `lib/halt.ts` — halt condition evaluator + final-state.json builder (~40 LOC)
- **5.6** `lib/auto-merge.ts` — scaffolding only, disabled-by-default per ADR (currently no-op; reads safety_conditions structure) (~30 LOC) `[DM hypothesis]`

### Validation

- Layer 2: integration test with mock arbiter approval/decline, verify correct labels applied
- Layer 3: synthetic PR converging to arbiter approve, verify sticky comment + label states

### Risks

- **§6 item 4 (same-lineage Opus arbiter inherits blind spots)**: documented in spec, no v0 mitigation needed. Eastern arbiter flag deferred to v1.
- **gh CLI auth**: konsensu run user may not have `gh auth login` complete. Pre-flight check needed.

---

## Phase 6 — Resume/pause + provider regression smoke scheduling (`~50 LOC`, 1-2 days)

> **Post-3-voice-review LOC update**: task 6.3 (~30 LOC) moved to Phase 1.7 as preflight; Phase 6 now retains only resume + pause + cron scheduling reference. Reduced from 80 LOC to ~50.

**Goal**: Operational robustness. Resume from interrupt; daily provider regression detection.

### Tasks

- **6.1** `lib/resume.ts` — filesystem walk per spec §3.3 with corrected timing (no arbiter_adjustment required mid-pipeline per Codex review fix) (~50 LOC) `[DM + EM]`
- **6.2** `lib/pause.ts` — SIGINT handler that finishes current in-flight provider call, writes pause state to metadata.json (~20 LOC)
- **6.3 (MOVED to 1.7 per debate finding)** — Provider regression smoke moved to preflight in Phase 1.7. Phase 6 retains responsibility for **scheduling** the smoke as daily cron once konsensu is operational, but the **initial implementation** lives in Phase 1.7 as preflight. Driver: Gemini novel finding #1 (environment validation lag).
- **6.4** Test: kill konsensu mid-fan-out, verify resume picks up correctly

### Validation

- Layer 2: simulate interrupt at each pipeline stage; verify resume detects and continues
- Layer 6 (regression): cron successfully detects when `claude` returns auth error vs success

### Risks

- **§6 item 4 (quorum 8/4 hypothesis)**: production ops feedback may revise these numbers. v0 ships defaults; lineages.json field is configurable.

### CHECKPOINT 3 — full v0 pipeline + resume working

**Stop and verify before Phase 7:**
- ✅ Full pipeline (review → consolidate → autofix → arbiter → escalate) on synthetic PR
- ✅ Resume from any pipeline stage works
- ✅ Provider regression smoke detects degraded providers

If checkpoint fails: pipeline may have correctness bugs invisible in unit tests. **Recommended**: cross-vendor code review of konsensu's own implementation at this point (reflexive validation, eat-own-dogfood).

---

## Phase 7 — Mini-baseline validation (BugsInPy 10) (`~60 LOC + research time`, 3-4 days)

**Goal**: First external-benchmark validation. Loose v0 pass criteria per spec §4.4.

### Tasks

- **7.1** `scripts/setup-bugsinpy-corpus.sh` — clones BugsInPy, picks 10 stratified bugs (3 pandas, 3 requests, 2 youtube-dl, 2 tqdm), preps each as "buggy PR" (~30 LOC bash)
- **7.2** `scripts/run-mini-baseline.sh` — runs konsensu against each bug, captures result_files, compares konsensu finding cluster against BugsInPy bug record per spec §4.4 match tolerance (file exact, line ±10, category fuzzy) (~30 LOC bash)
- **7.3** `docs/research/2026-XX-XX-v0-mini-baseline-bugsinpy.md` — writes results doc with detection rate per provider, per category, per cluster size (~research artifact, no LOC)

### Validation

- Layer 4: detection rate ≥ 50% (spec §4.4 loose pass criteria)
- ≥3 cross-cultural-confirmed findings (Western+Eastern lineages agreeing)
- No `quorum_not_met` halts (graceful degradation working)

### Risks

- **§6 item 3 (per-vendor offset Eastern -0.5)**: mini-baseline may show Eastern providers detect MORE bugs than Western at same severity_normalized — that would CONFIRM the offset hypothesis. If they detect FEWER, hypothesis is wrong direction.
- **Quota exhaustion**: 10 bugs × 96 calls = ~960 LLM calls. Distribute over 3 days under daily free-tier quota.

---

## Phase 8 — Backtesting framework (`~100 LOC`, 2-3 days)

**Goal**: Replay-only and re-fan-out modes per spec §2.8.

### Tasks

- **8.1** `lib/backtest.ts` — `konsensu backtest --against-runs <glob>` command (~50 LOC)
- **8.2** Replay-only modes: `--severity-weights <json>`, `--multiplier-shape <log|sqrt|linear>`, `--continue-threshold <N>` (no LLM calls) (~30 LOC)
- **8.3** Re-fan-out mode: `--prompt review-vN.M --allow-llm-calls` (gated for cost transparency) (~20 LOC)
- **8.4** Output: `runs/backtest-<id>/diff-summary.md` + `aggregate-stats.json` per spec §2.8

### Validation

- Take a real Phase 7 run (10 BugsInPy results), backtest with weights `[10, 8, 5, 1]` instead of CVSS shape; verify scores re-compute correctly without re-fan-out
- Backtest a single PR with new review prompt + `--allow-llm-calls`; verify findings differ vs original run

### V0 SHIP CHECKPOINT — ready for v0.5

**Stop and decide:**
- ✅ All 8 phases complete
- ✅ Mini-baseline doc published with detection rate
- ✅ Backtesting infra functional
- ✅ Full pipeline runs end-to-end on real (BugsInPy) bugs

**Not ready for v0.5 unless**: external review §7 of v1 spec also complete (paper credibility prerequisite).

---

## Test strategy alignment (per spec §4 6-layer pyramid)

| Layer | What ships | Phase | Coverage target |
|---|---|---|---|
| 1. Unit tests | Bun framework | Phase 1+ | All `lib/*.ts` modules tested |
| 2. Integration | Provider mocks | Phase 2-3 | All pipeline stages testable without LLM calls |
| 3. Smoke synthetic | `test/fixtures/smoke-pr-synthetic/` | Phase 2 | Pipeline E2E works |
| 3b. Mini-baseline | BugsInPy 10 bugs | Phase 7 | Detection rate ≥ 50% |
| 5. Backtesting | `konsensu backtest` cmd | Phase 8 | Replay-only + re-fan-out modes |
| 6. Provider regression | Daily cron | Phase 6 | All 6 providers smoke-tested daily |

(Layers 4 = full M4 calibration is v1, not v0.)

---

## Risk register (mapped to spec §6 pre-mortem items)

| Phase | Risk | Mitigation | Maps to §6 |
|---|---|---|---|
| 2-3 | Direct CLI dispatch may behave differently on Linux/macOS | Test on at least 1 other platform before v0.5 | item 8 |
| 3 | CVSS-shape weights produce unexpected score distribution | Telemetry per cluster makes debuggable; M4 calibrates magnitudes | item 1 |
| 3 | Cross-cultural bonus 1.3 over/under-fires | Same as above | item 2 |
| 4 | Convergence theater detection heuristic too strict/loose | Manual review of first 50 detections; M4 calibrates | item 6 |
| 4 | Fixer can't apply multi-cluster patches reliably | Best-effort apply; skip conflicts with warning | (new) |
| 5 | gh CLI not authenticated | Pre-flight check | (operational) |
| 6 | Quorum 8/4 too tight or loose | Production ops feedback in v0.5 | item 4 |
| 7 | Per-vendor offset Eastern direction wrong | Mini-baseline reveals; revise in v0.5 if so | item 3 |
| 8 | Backtesting consumes more LLM than expected | `--allow-llm-calls` flag gates cost surprises | (cost) |

---

## Recommended first session

**Goal: Phase 1 complete + start of Phase 2 in 1 day.**

1. Fork the konsensu repo into a worktree (`konsensu-impl-v0`) so spec doc work continues elsewhere if needed
2. `bun init` + tsconfig + package.json
3. Create `lib/types.ts` (mostly mechanical — copy schemas from spec §2.2-2.7)
4. Create `lib/preset-resolver.ts` (read existing `~/.claude-octopus/config/lineages.json`)
5. Create `lib/severity-numeric.ts` (per spec §2.5 explicit numeric model)
6. Create `bun:test` runner config + 3-4 unit tests for above
7. **Stop**. Verify all unit tests pass. **Decide**: continue to Phase 2 (single-provider) or pause for cross-vendor review of foundation.

After session 1: if want cross-vendor review of foundation:
- Run `/octo:debate "review konsensu Phase 1 implementation" --rounds 1 --debate-style adversarial --context-file lib/types.ts,lib/preset-resolver.ts`
- Apply findings, lock Phase 1, then proceed to Phase 2.

---

## Hypothesis annotations preserved from spec

Implementation MUST preserve `[hypothesis]` annotations on every magnitude:

| Magnitude | Where in code | Annotation source |
|---|---|---|
| `merge_threshold = 85` | lineages.json + `lib/auto-merge.ts` safety_conditions | spec Appendix A.a `[hypothesis]` |
| `plateau_delta = 5` | lineages.json + `lib/loop.ts` | ADR 010 + spec Appendix A.a `[hypothesis]` |
| Severity weights `[9.5, 8, 5.5, 2]` | `lib/score.ts` | spec Appendix A.b `[hypothesis]` |
| Per-vendor offsets | lineages.json + `lib/aggregate.ts` | spec Appendix A.b `[hypothesis]` |
| Cross-cultural bonus `1.3` | `lib/score.ts` | spec Appendix A.c `[hypothesis]` |
| Same-region penalty `0.9` | `lib/score.ts` | spec Appendix A.c `[hypothesis]` |
| Arbiter adjustment magnitude `±20` | `lib/score.ts` final-score | spec Appendix A.d `[hypothesis]` |
| Quorum `8/4` | lineages.json | spec §3.2 `[hypothesis]` |

Each magnitude in code MUST reference the hypothesis source via comment:

```typescript
// zero_cost.merge_threshold [hypothesis] — spec §A.a; M4 update rule §C
const MERGE_THRESHOLD_DEFAULT = 85;
```

This makes M4 calibration mechanically traceable: `grep '[hypothesis]'` finds every magnitude needing validation.

---

## Cross-vendor review recommendation

This plan is single-voice (Claude Opus 4.7). Per project's reflexive discipline (`docs/archive/2026-05/2026-05-01-paper-arc-reflexive-validation.md`):

**Recommended cross-checks before locking**:

1. **DeepSeek R1 (Eastern, reasoning-tuned, Ollama local)**: "Are the 8 phases ordered correctly? Any phase that should come earlier?"
2. **Codex (OpenAI lineage, via codex CLI)**: "Are LOC estimates realistic? Anything missing?"
3. **Claude Sonnet (Western, fresh-context)**: "Does this plan honor every ADR (especially 003, 005, 009, 010)?"

Each cross-check: ~1 LLM call, ~30s. Total: ~3 minutes. Cost: $0 marginal (subscription/local).

Drift caught at plan-stage cheaper than drift caught during implementation.

---

## Appendix B — Provider capability matrix (per Codex expansion C2)

Implementer reference. Each `lib/dispatch-{provider}.ts` MUST handle each row consistently. v0 hypothesis values; M4-or-ops calibrates exact behaviors.

| Provider | Auth source | Streaming | JSON mode | Default timeout | Cancellation | stderr semantics | Sandbox | Notes |
|---|---|---|---|---|---|---|---|---|
| `claude` | OAuth subscription (claude-code session) | Yes | No (uses --print) | 60s | SIGINT propagates | Diagnostic banner + warnings; ignored | None (parent context) | Use `claude -p --model sonnet` for review; `--model opus` for arbiter |
| `codex` | OAuth (ChatGPT Plus) | No (--full-auto) | No | 90s | SIGINT propagates | `codex_core::session` warnings logged but non-fatal | `--sandbox workspace-write` | Output between `--------` markers; awk-strip needed per spec §A.d existing logic |
| `gemini` | OAuth (Gemini Advanced) | No (-o text) | No | 60s | SIGINT propagates | Cleaner stderr | `--approval-mode yolo` | Stdin-fed via `-p ""`; subprocess spawned via `helpers/gemini-exec.sh` for 404 fallback |
| `copilot` | OAuth (Copilot Pro / GH Auth) | No (--no-stream) | No | 90s | SIGINT propagates | Sparse | Sandbox via GH | `copilot --no-ask-user` |
| `opencode` | Subscription / API key | No (default text) | No | 60s | SIGINT propagates | Verbose; ANSI-stripped by caller | None | `opencode run -m <model>` |
| `ollama` | None (local) | Yes (default) | Yes (`--format json`) | 120s (model load) | SIGTERM | Pull progress lines | None | `ollama run <model>` with stdin; first run loads model into VRAM (latency spike) |
| `openrouter` | API key (`OPENROUTER_API_KEY`) | Yes (configurable) | Yes (per model) | 60s | HTTP cancel | HTTP error codes | None (HTTP) | curl POST to `/api/v1/chat/completions`; per-model rate limits aggressive on free tier |

**Failure taxonomy** (Codex expansion C4 — minimal, expand in v0.5):

| Failure class | Detection signal | Recovery path |
|---|---|---|
| `cli_missing` | `command -v <cli>` returns non-zero in 1.7 preflight | Hard-fail; user installs CLI |
| `auth_invalid` | Smoke prompt returns auth error | Pre-flight; user re-auths |
| `rate_limited` | HTTP 429 OR provider-specific message | `Retry-After` respected; provider degrades to `quorum_minus` mode |
| `malformed_output` | Output JSON parse fails | Log raw to `.raw` file; cluster as `parse_error`; finding skipped |
| `model_refusal` | Output is "I cannot help with that" or similar pattern | Warning logged; finding skipped; counted toward quorum failure if happens >50% of time |
| `tool_crash` | Provider subprocess exits non-zero with no recoverable signal | Provider marked `unavailable` for run; quorum check |

---

## Appendix A — Spec §1.2 update checklist (post-revisions)

This plan's revisions affect spec §1.2 (`docs/specs/2026-05-01-consensus-review-v1-design.md`). Both have been updated in the same commit. Cross-check checklist:

- [x] Spec §1.2 LOC narrative: ~600-800 → ~1100-1200
- [x] Spec §1.2 component table: dispatcher LOC ~30 each → ~80-100 each
- [x] Spec §1.2 component table: 6 dispatchers → 7 (added `opencode`)
- [x] Spec §1.2 component table: `lib/aggregate.ts` ~80 → split into `lib/dedupe.ts` (~70) + `lib/normalizer.ts` (~30) + `lib/consensus-scorer.ts` (~30) = ~130 total
- [x] Spec §2.3 cluster schema: added `patch_applied: bool`, `affected_code_changed: bool`, `content_hash`, `prior_round_cluster_id` fields per task 4.8 + 3.8a content-hash anchor

---

## Revision history

| Date | Event | Voices | Outcome |
|---|---|---|---|
| 2026-05-01 | Initial single-voice draft via /octo:plan | Claude Opus 4.7 alone | 8-phase plan, ~700-800 LOC |
| 2026-05-01 | 5-voice debate cross-check | Claude Sonnet + Codex + DeepSeek R1 + Gemini + Llama (failed 429) | 8 revisions recommended |
| 2026-05-01 | 8 revisions applied via Edit | Claude Opus 4.7 + Sonnet (Write blocked → fallback to Edit) | Plan revised; LOC ~1100-1200 |
| 2026-05-01 | 3-voice octo:review on revision diff | Claude Sonnet + Codex + Gemini | 9 consensus fixes + 14 expansions found; 3.12 ↔ 3.8a contradiction caught |
| 2026-05-01 | 9 consensus fixes applied | Claude Opus 4.7 | Plan + spec consistent; content-hash anchor resolves 3.12/3.8a |

Each row in this history is a reflexive validation instance documented in
`docs/archive/2026-05/2026-05-01-paper-arc-reflexive-validation.md` v2-paper-arc.

---

*Plan generated 2026-05-01 via /octo:plan. Three rounds of cross-vendor review. Locked for Phase 1 start after final 9 consensus fixes applied.*
