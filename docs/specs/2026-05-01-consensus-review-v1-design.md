---
spec: consensus-review
version: v1
status: v0 (pre-registered hypothesis; magnitudes ship for validation, not as truth claims)
date: 2026-05-01
supersedes: none (initial spec)
references:
  - docs/00-journey.md
  - docs/adr/001-cross-vendor-consensus-as-headline.md
  - docs/adr/002-free-first-as-default-tier.md
  - docs/adr/003-no-daemon-thin-cli.md
  - docs/adr/004-octopus-as-runtime.md
  - docs/adr/005-three-round-cap-manual-escalation.md
  - docs/adr/006-trust-as-root-cause-framing.md
  - docs/adr/007-two-presets-zero-cost-and-max.md
  - docs/adr/008-private-repo-fork-public-later.md
  - docs/adr/009-konsensu-owns-cli-invocation.md
  - docs/adr/010-score-based-early-halt-on-plateau.md
  - docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md
  - docs/research/cross-vendor-trust-survey-findings.md
  - docs/archive/2026-05/octo-research-13-probes-findings.md
  - docs/research/2026-05-01-consensus-review-v1-discover-synthesis.md
  - docs/archive/2026-05/2026-05-01-13-probes-parameter-evidence-extraction.md
  - docs/research/2026-05-01-cli-and-model-inventory.md
  - docs/octopus-patches/2026-05-01-openrouter-free-defaults.md
---

# consensus-review v1 design

> **Status banner (2026-05-16):** This spec is the foundation v1 design, **amended-in-parts**.
> For current authoritative state of the consensus-review pipeline (live amendments,
> impl status, supersession matrix), read [`docs/STATE.md`](../STATE.md) first.
> Spec amendments inline below; spec-supersession matrix in STATE.md §Define.

> **2026-05-12 amendment:** the convergence-downgrade rule referenced throughout
> this spec (PR #34) was **superseded** by
> [docs/specs/2026-05-12-convergence-as-signal-design.md](2026-05-12-convergence-as-signal-design.md).
> Severity is no longer mutated by preprocessing; convergence-as-signal is
> attached as evidence (`convergence_strength: high | medium | low`) for the
> arbiter to weigh. Subsection references below to "severity_consensus_pre_convergence"
> and "applyConvergenceDowngrade" are preserved for historical context but no
> longer reflect runtime behavior — see ADR 006 §Update 2026-05-12.

> **2026-05-12 amendment (modality routing):** the `prompts/review-v1.0.md` reference
> throughout this spec has been superseded by the per-modality prompt dispatch introduced in
> [docs/specs/2026-05-12-modality-routing-design.md](2026-05-12-modality-routing-design.md).
> `§1.1 step 2` ("Fan-out review") now loads `prompts/review-${modality}-v1.0.md` resolved
> via `lib/modality.ts`. `§1.2` components table has been extended with `lib/modality.ts`
> and the three per-modality prompts. References to `review-v1.0.md` below are preserved
> for historical context; runtime behavior uses `review-code-v1.0.md` (the renamed file).

## Provenance discipline preamble

This spec separates research-grounded decisions from design choices and hypotheses. Each non-trivial decision carries a label:

| Label | Meaning |
|---|---|
| `[RC]` | Research consensus — ≥2 probes/voices in research artifacts converge |
| `[RV]` | Research single voice — 1 probe or 1 discover-synthesis voice |
| `[ADR]` | Architectural Decision Record (`docs/adr/00*.md`) — project-level locked commitment |
| `[DM]` | Design choice (spec author) — hypothesis territory |
| `[DU]` | Design choice (project owner) — user decision |
| `[EM]` | Empirical mid-session — events from this spec-writing session (e.g. Octopus patches) |
| `[hypothesis]` | Numeric value or specific magnitude shipped for v0 validation, M4 calibrates |

**Five rules** that follow from this discipline:

1. Every magnitude (numeric value) shipped in v0 carries `[hypothesis]` and points to its M4 protocol that validates or revises it.
2. Single-voice claims (`[RV]`) are not promoted to consensus by repetition.
3. ADR decisions override `[RV]` but defer to `[RC]`. ADR-vs-`[RC]` conflict requires a new ADR superseding the old.
4. External review (§7) is committed before v1 ship — paper credibility depends on it.
5. No silent updates to v0 hypotheses. v0 → v1+ revisions documented with M4 evidence per Appendix C decision rules.

---

## §1 Architecture overview

### §1.1 Pipeline shape `[ADR + RC]`

konsensu is a **stateless shell pipeline** that turns Octopus's parallel-invocation primitive into a bounded, escalation-aware code-review pipeline. ADR 005 defines the loop shape; discover synthesis §7 (claude-sonnet + opencode + codex + copilot voices converging) confirms the same.

```
┌─────────────────────────────────────────────────────────────┐
│  /consensus-review  (slash command, ~300 LOC TypeScript-Bun)│
└─────────────────────────────────────────────────────────────┘
        │
        ▼
   ┌────────────────┐
   │ 1. Resolve     │  reads lineages.json (zero_cost preset),
   │    preset      │  applies path overrides for risk-sensitive paths
   │                │  (auth/payment/security force ≥curated_6 per ADR 007)
   └────────────────┘
        │ providers[] = 16 entries (claude, codex, gemini, copilot,
        │                            6 OpenRouter free, 6 Ollama local)
        ▼
   ┌────────────────┐
   │ 2. Fan-out     │  for each provider in providers[]:
   │    review      │    direct CLI dispatch (NOT orchestrate.sh probe-single)
   │    (parallel)  │    → JSONL finding stream per provider
   └────────────────┘     into runs/<id>/round-N/review/<provider>.jsonl
  *(2026-05-12: prompt loaded at this step is `prompts/review-${modality}-v1.0.md`, resolved
  per the modality-routing spec. Auto-router fires before this step; `--modality` flag overrides.)*
        │
        ▼
   ┌────────────────┐
   │ 3. Aggregate   │  union of all P0/P1 findings (recall > precision per
   │    + dedupe    │  ADR 006 trust framing).
   │    + normalize │  - Anchored findings: cluster by (file × line ±3 × category)
   │                │  - Holistic findings (is_holistic=true): cluster by
   │                │    (category × title_fuzzy_match ≥ 0.7) — prevents 16 dup
   │                │    "missing license header" findings from spamming
   │                │    consolidation step (Gemini d1 refinement)
   └────────────────┘
        │ runs/<id>/round-N/aggregated.jsonl
        ▼
   ┌────────────────┐
   │ 4. Consolidate │  single LLM call reads full finding set,
   │    fix plan    │  produces prioritized + conflict-resolved fix plan.
   │                │  Adapts LLM-Blender (Jiang ACL 2023) generative
   │                │  fusion pattern for fix-instructions vs answers.
   └────────────────┘
        │ runs/<id>/round-N/consolidated-fix-plan.md
        ▼
   ┌────────────────┐
   │ 5. Autofix     │  single LLM call applies fix-plan to working tree.
   │                │  Reviewer-suggested fixes SUPPRESSED from prompt
   │                │  (claude-sonnet d7 anti-anchoring).
   └────────────────┘
        │ runs/<id>/round-N/fix-diff.patch (committed to konsensu/round-N-fix branch)
        ▼
   ┌────────────────┐
   │ Loop check     │  Compute base_score (§2.5) + unresolved_p0_p1_count
   │ (ADR 005 +     │  + score_delta_from_prev_round (round 2+).
   │  ADR 010       │
   │  delta-based   │  Decision logic per ADR 005 (binary gate) +
   │  plateau)      │  ADR 010 (delta-based plateau early-halt):
   │                │
   │                │  if unresolved_p0_p1_count > 0:
   │                │     if rounds == max_rounds:
   │                │        goto step 7 (halt: rounds_exhausted)  # ADR 005
   │                │     elif rounds == 1:
   │                │        # No prior round to compute delta — always continue
   │                │        rounds++ ; goto step 2
   │                │     else:  # rounds >= 2 and rounds < max_rounds
   │                │        if score_delta >= plateau_delta:  # default 5
   │                │           rounds++ ; goto step 2  # making progress
   │                │        else:
   │                │           goto step 7 (halt: plateau_detected)  # ADR 010
   │                │  else:  # zero P0/P1
   │                │     goto step 6 (arbiter)
   │                │
   │                │  Score is RANKING/PROGRESS signal. Delta-based plateau
   │                │  measures round-over-round PROGRESS, not absolute level.
   │                │  Round 1 PR with score 80 still gets full 3-round budget
   │                │  if it keeps improving by ≥5 per round.
   └────────────────┘
        │
        ▼
   ┌────────────────┐
   │ 6. Arbiter     │  Opus 4.7 reviews patched diff + round history.
   │    (Opus 4.7)  │  Only reachable if zero P0/P1 remain.
   │                │  Prompt instructs: verify fix substance (KEY-2),
   │                │  flag downgrade-without-change.
   │                │  Output: verdict {approve|decline} + confidence ∈ [0,1]
   └────────────────┘
        │
        ├── approve + auto_merge.enabled + safety_conditions met
        │   ──→ konsensu performs merge; label `konsensu/v1-auto-merged`
        │       (v0 default: auto_merge.enabled=false → falls to label-only)
        │       (safety_conditions includes score_min as one factor among 8)
        │
        ├── approve, auto_merge disabled or any condition unmet
        │   ──→ label `konsensu/v1-arbiter-approved` + sticky audit comment
        │       human keeps merge decision
        │
        └── decline
            ──→ ┌──────────────────┐
                │ 7. Halt + escala │  post sticky comment to PR
                │  (GitHub-native) │  + label `konsensu-needs-review`
                │                  │  Notification UX = GitHub-native
                │                  │  (subscribe/email/mobile-app/Channels MCP)
                └──────────────────┘
```

### §1.2 Components

| Module | Lang | LOC est. | Purpose |
|---|---|---|---|
| `consensus-review.ts` | Bun TypeScript | ~150 | Argv parsing, stage orchestration, exit codes |
| `lib/preset-resolver.ts` | TS | ~50 | Reads lineages.json + path overrides → providers[] |
| `lib/dispatch-{claude,codex,gemini,copilot,openrouter,opencode,ollama}.ts` | TS | **~80-100 each** (was ~30 — happy-path; revised to operational per 5-voice debate) | Per-provider CLI invocation, output parsing to schema. **7 dispatchers** (was 6 — `opencode` added). Each handles auth failure modes, streaming formats, exit codes, sandbox behavior, prompt quoting, JSON repair, timeout semantics, platform quirks. |
| `lib/dedupe.ts` (was part of `lib/aggregate.ts`) | TS | **~70** | Cluster identity with content-hash anchor (file × content_hash × category) supporting both exact and fuzzy line-shift / file-rename matching. Required for round-over-round identity stability per task 3.12. |
| `lib/normalizer.ts` (split from aggregate.ts) | TS | **~30** | 3-layer severity normalization (raw → normalized → calibrated with per-vendor offset) |
| `lib/consensus-scorer.ts` (split from aggregate.ts) | TS | **~30** | Cluster `severity_consensus` (median of members), cross-vendor multiplier with bonus/penalty per Appendix A.c |
| `lib/score.ts` | TS | ~60 | severity_penalty + multiplier + base_score; arbiter adjustment |
| `lib/resume.ts` | TS | ~40 | Filesystem-walk-based resume detection |
| `lib/halt.ts` | TS | ~40 | Halt condition evaluation; final-state.json builder |
| `lib/modality.ts` | Modality auto-router — classifies PR file list into `code-review | spec-review | research-review`; pure, synchronous, idempotent. |
| `prompts/review-code-v1.0.md` | Code-review modality prompt (renamed from `review-v1.0.md`). |
| `prompts/review-spec-v1.0.md` | Spec-review modality prompt (placeholder; full prose is §8 follow-up). |
| `prompts/review-research-v1.0.md` | Research-review modality prompt (placeholder; full prose is §8 follow-up). |
| `prompts/{consolidate,fix}-vN.md` | Consolidation and autofix prompts (modality-blind in v1). |
| `runs/<run_id>/` | (output dir) | — | Per-run state (see §2.1) |

Total target: **~1100-1200 LOC** + prompts + tests (revised post-debate; original ~600-800 estimate was happy-path scaffolding per cross-vendor adversarial review documented in `docs/archive/2026-05/2026-05-01-cross-check-implementation-plan-debate.md`). Operational provider adapters need ~80-100 LOC each (not ~30); aggregate.ts split into 3 sub-modules (~100 LOC vs 80); 4 new Phase 4 tasks (code-change-aware progress, replay mode, syntactic oracle); preflight smoke moved to Phase 1. **Stateless** per ADR 003 — no daemon, no IPC, no shared in-memory state.

This LOC growth from the early ADR 003 target (~300 LOC) is driven primarily by ADR 009 (this session): konsensu owns CLI invocation directly rather than delegating to `orchestrate.sh probe-single`, adding ~180 LOC for 6 dispatcher modules. The trade-off is justified by the silent-failure modes in Octopus's invocation layer documented in `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md`.

### §1.3 Auto-merge scaffolding `[ADR + RV + DM]`

ADR 005 is permissive on merge in arbiter-approve case ("If arbiter approves, allow merge"). codex d2 voice in discover synthesis recommended cautious "AVOID auto-committing fixes without approval" for v1. Reconciliation: **v0 ships scaffolding disabled-by-default; enable conditional on M4 evidence**.

```jsonc
// lineages.json per preset
"zero_cost": {
  ...,
  "auto_merge": {
    "enabled": false,                // v0 default OFF [DM hypothesis]
    "_v0_status": "scaffolding only — enable after M4 calibration evidence",
    "_v1_target": "enable if M4 shows FP rate < 0.5% at this threshold combo",
    "safety_conditions": {
      "score_min": 85,
      "arbiter_verdict": "approve",
      "arbiter_confidence_min": 0.85,
      "mechanically_verifiable_all_pass": true,
      "ci_status_required_passed": true,    // GH check API: all "required" checks per branch protection rules pass
      "no_path_override_match": true,        // auth/payment/security NEVER auto-merge
      "diff_size_max_loc": 500,              // no auto-merge on huge refactors
      "no_holistic_findings_above_p2": true, // KEY-1 mitigation
      "konsensu_review_complete": true       // can't auto-merge if quorum_not_met
    }
  }
}
```

### §1 Decisions & provenance

| Decision | Provenance | Status |
|---|---|---|
| 7-stage pipeline shape | `[ADR + RC]` | Locked |
| Direct CLI dispatch (not probe-single) | `[EM + ADR]` 4 patches needed this session → ADR 009 supersedes ADR 004's invocation clause | Locked |
| Score-based loop decision | `[DU]` | Locked design |
| Stateless `runs/<id>/` filesystem | `[ADR + DM]` | Locked architecture |
| Auto-merge scaffolding disabled-default | `[ADR + RV + DM]` | `[hypothesis]` — enable on M4 evidence |
| Arbiter = Opus 4.7 | `[ADR]` ADR 005 | `[hypothesis]` for zero_cost preset; M4 may motivate Eastern variant |

---

## §2 Data flow & schema

### §2.1 Filesystem layout per run `[ADR + DM]`

```
runs/<run_id>/                       # run_id = ISO-8601 timestamp + PR ref hash
├── metadata.json                    # pr_url, preset, started_at, providers[], prompts_used[]
├── input-diff.patch                 # serialized PR diff input (verbatim, for replay)
│
├── round-1/
│   ├── review/                      # parallel-written, one JSONL per provider
│   │   ├── claude.jsonl
│   │   ├── codex.jsonl
│   │   ├── gemini.jsonl
│   │   ├── copilot.jsonl
│   │   ├── openrouter-free_qwen_coder.jsonl
│   │   ├── ollama-qwen.jsonl
│   │   └── ...                      # 16 files for zero_cost
│   ├── aggregated.jsonl             # post dedupe + 3-layer severity calibration
│   ├── consolidated-fix-plan.md     # output of consolidation LLM call
│   ├── fix-diff.patch               # output of fixer
│   └── score.json                   # base_score + components (§2.5)
│
├── round-2/                         # only exists if continue_threshold triggered
│   └── ... (same shape, plus prev_round cross-references in score.json)
│
├── round-3/
│   └── ...
│
├── arbiter-verdict.json             # Opus 4.7: {confidence, verdict, reasoning, adjustment}
├── final-state.json                 # {decision, final_score, label, sticky_comment_md}
└── telemetry.jsonl                  # OTel-compatible spans, one per logical operation
```

### §2.2 Finding schema (per JSONL line in `review/<provider>.jsonl`) `[RV + DM]`

```jsonc
{
  // ── Identity ──
  "finding_id": "uuid-v7",
  "run_id": "2026-05-01T17-23-04Z-pr34",
  "round": 1,
  "prompt_version": "review-v1.0",          // [DU] enables backtesting

  // ── Source ──
  "provider": "openrouter:free_qwen_coder",
  "lineage": "alibaba_qwen",                // mapped from provider via lineage table
  "lineage_region": "eastern",              // {western, eastern} [RC] cross-cultural multiplier input
  "model_id": "qwen/qwen3-coder:free",
  "invocation_params": {                    // [DU] deterministic-replay metadata
    "temperature": 0.0,
    "max_tokens": 4096,
    "seed": null
  },

  // ── Severity (3-layer per Appendix A.b) ──
  "severity_raw": "P0",                     // verbatim from provider
  "severity_normalized": "P0",              // structural attrs override (KEY-3)
  "severity_calibrated": "P1",              // after per-vendor offset (-0.5 for Qwen)
  "severity_attrs": {                       // claude-sonnet d7 KEY-3 [RV]
    "category": "security",                 // {security, logic, perf, style, spec, other}
    "code_path_type": "auth",               // {auth, payment, init, error_handler, hot_path, test, other}
    "scope": "function",                    // {expression, function, module, system}
    "specificity": "high"                   // {high, med, low} — has_concrete_repro?
  },

  // ── Location ──
  "is_holistic": false,                     // KEY-1 — true → no file:line anchor
  "file_path_hash": "sha256:abc...",        // codex d2 [RV] privacy
  "file_path": "src/auth/users.ts",         // raw path (NOT in telemetry; only run dir)
  "line": 42,
  "line_range": [42, 45],

  // ── Content ──
  "title": "Unsanitized user input in SQL query",
  "evidence": "user_id = req.params.id; db.query(`SELECT * FROM users WHERE id=${user_id}`)",
  "explanation": "Direct interpolation enables SQL injection...",
  "suggested_fix": "Use parameterized query: db.query('... WHERE id=?', [user_id])",
                                            // CAPTURED but suppressed from fixer prompt (KEY-3)
  "confidence": 0.95,                       // provider self-report (Kadavath 2207.05221: degrades under CoT)

  // ── Verification (Probe 7 + gemini d1 §10.2 Deterministic Grounding) ──
  // SECURITY: reviewer LLMs output verification_class (enum), NOT raw shell strings.
  // konsensu maps class → command via repo-configured allowlist (see §2.9).
  // Adversarial PR comments cannot inject `rm -rf /` because reviewers can only
  // emit enum members; konsensu rejects unknown classes during aggregation.
  "mechanically_verifiable": true,
  "verification_class": "lint_security",  // enum: see §2.9 verification class registry

  // ── Aggregation (set post-dedupe) ──
  "dedupe_cluster_id": "cluster-001",
  "is_cluster_representative": true
}
```

### §2.3 Aggregated cluster schema (per JSONL line in `aggregated.jsonl`)

```jsonc
{
  "cluster_id": "cluster-001",
  "round": 1,
  "member_finding_ids": ["uuid-1", "uuid-2", "uuid-7"],
  "member_count": 3,

  // ── Cross-vendor signals (multiplier inputs per Appendix A.c) ──
  "distinct_lineages": 3,
  "lineages_flagging": ["anthropic", "alibaba_qwen", "deepseek"],
  "has_western": true,
  "has_eastern": true,                      // → cross-cultural bonus 1.3x triggered
  "multiplier_value": 2.25,                 // sqrt(3) × 1.3

  // ── Consensus severity (median of calibrated) ──
  "severity_consensus": "P0",
  "severity_distribution": {"P0": 2, "P1": 1},
  // NOTE: `severity_consensus_pre_convergence` does NOT appear in this cluster — the convergence-downgrade rule in `lib/convergence-downgrade.ts` only fires when `distinct_lineages === 1`, and this cluster has 3. See the post-downgrade example block below for the field's actual shape.

  // ── Inherited from cluster representative ──
  "title": "Unsanitized user input in SQL query",
  "is_holistic": false,
  "file_path": "src/auth/users.ts",
  "line": 42,
  "category": "security",
  "code_path_type": "auth",
  "evidence": "...",
  "explanation_consensus": "...",
  "mechanically_verifiable": true,
  "verification_class": "lint_security",  // resolved to command via §2.9 registry

  // ── Round-over-round tracking (added per implementation plan task 4.8 + ADR 010 + 3-voice review) ──
  "patch_applied": false,                  // set by lib/fix.ts on patch attempt; false → force-continue per task 4.8
  "affected_code_changed": false,          // git diff between round N-1 and N must touch lines in cluster.line_range; false → force-continue
  "content_hash": "sha256:def...",         // content-hash anchor per task 3.8a — enables fuzzy matching across line shifts/renames (resolves 3.12 ↔ 3.8a contradiction caught in 3-voice review)
  "prior_round_cluster_id": null           // cross-round lineage if this cluster was tracked from earlier round (null on round 1)
}
```

**Post-downgrade example (single-lineage P1 → P2 demotion).** Illustrates the actual shape produced by `applyConvergenceDowngrade` in `lib/convergence-downgrade.ts`. The downgrade fires only when `distinct_lineages === 1`; it shifts severity one notch (P0→P1, P1→P2) and records the pre-downgrade severity in `severity_consensus_pre_convergence`. The idempotency guard at `lib/convergence-downgrade.ts:51` skips clusters that already carry the field, so a P0-downgraded-to-P1 in round 1 stays P1 in round 2 (it is not further demoted to P2):

```jsonc
{
  "cluster_id": "cluster-014",
  "round": 1,
  "member_finding_ids": ["uuid-99"],
  "member_count": 1,

  // ── Cross-vendor signals — only one lineage flagged this finding ──
  "distinct_lineages": 1,
  "lineages_flagging": ["anthropic"],
  "has_western": true,
  "has_eastern": false,
  "multiplier_value": 1.0,                  // sqrt(1) × 1.0

  // ── Consensus severity (post-downgrade) ──
  "severity_consensus": "P2",               // demoted one notch
  "severity_distribution": {"P1": 1},
  "severity_consensus_pre_convergence": "P1", // PRESENT — the original severity before downgrade fired

  // ── Inherited from cluster representative ──
  "title": "Variable shadowing in helper",
  "is_holistic": false,
  "file_path": "src/utils/format.ts",
  "line": 88,
  "category": "code_quality",
  "code_path_type": "non_critical",
  "evidence": "...",
  "explanation_consensus": "...",
  "mechanically_verifiable": false,

  // ── Round-over-round tracking ──
  "patch_applied": false,
  "affected_code_changed": false,
  "content_hash": "sha256:abc...",
  "prior_round_cluster_id": null
}
```

### §2.3.5 Verification class registry (security boundary)

**Why this exists:** the original spec draft accepted free-form `verification_command` strings from reviewer LLMs. That is a remote command-execution surface — an adversarial PR comment could induce a reviewer to emit `rm -rf /`, and konsensu's halt logic would execute it. **Reviewer LLMs MUST NOT author shell strings**.

**Mechanism:** reviewers emit `verification_class` (enum). konsensu maps class → repo-configured command via allowlist. Unknown classes rejected during aggregation (logged as schema violation; finding still aggregated but `mechanically_verifiable` flipped to `false`).

**v0 enum**:

```typescript
type VerificationClass =
  | "lint_general"        // → e.g. "npm run lint"
  | "lint_security"       // → e.g. "npm run lint:security" or "semgrep --config=auto"
  | "type_check"          // → e.g. "tsc --noEmit" or "mypy ."
  | "unit_test"           // → e.g. "npm test" or "pytest"
  | "integration_test"    // → e.g. "npm run test:integration"
  | "build"               // → e.g. "npm run build"
  | "format_check"        // → e.g. "prettier --check ." or "black --check ."
  | "repo_custom"         // → reviewer-suggested but pre-approved by repo owner via allowlist
;
```

**Repo allowlist** lives at `.konsensu/verification.json` (per-repo, opt-in):

```jsonc
{
  "lint_general":    "npm run lint",
  "lint_security":   "npm run lint:security",
  "type_check":      "tsc --noEmit",
  "unit_test":       "npm test -- --reporter=json",
  "build":           "npm run build",
  // repo_custom map: reviewer can suggest, but konsensu only runs if pre-allowlisted here
  "repo_custom": {
    "schema_check":     "npm run schema:validate",
    "perf_smoke":       "npm run perf:smoke"
  },
  "_security_note": "Any verification_class not present here is treated as mechanically_verifiable=false. konsensu NEVER runs commands inferred from reviewer LLM output."
}
```

If `.konsensu/verification.json` is missing, konsensu treats all `mechanically_verifiable=true` findings as `false` for halt purposes (no oracle available). Soft-fail with warning, never silent execution.

### §2.4 Score JSON shape (per `round-N/score.json`)

```jsonc
{
  "round": 1,
  "base_score": {
    "starting": 100,
    "severity_penalty": 28.5,               // Σ weights[severity_calibrated] × multiplier per cluster
    "components": [                         // breakdown for telemetry / post-hoc replay
      {
        "cluster_id": "cluster-001",
        "severity_calibrated": "P0",
        "weight": 9.5,
        "multiplier": 2.25,
        "penalty_contribution": 21.4
      }
      // ...
    ],
    "improvement_bonus": 0,                 // round 1 has no prior to compare
    "subtotal": 71.5                        // 100 - 28.5 + 0
  },

  // Filled after arbiter runs (round-N/arbiter-verdict.json):
  "arbiter_adjustment": null,
  "final_score": null,                      // base + arbiter_adjustment, clamp[0,100]

  "decision_inputs": {
    "plateau_delta": 5,                     // ADR 010: round-over-round score improvement threshold
    "merge_threshold": 85,                  // ONLY used in auto_merge.safety_conditions; NOT a primary gate
    "max_rounds": 3,
    "current_round": 2,
    "unresolved_p0_p1_count": 1,            // ADR 005 binary gate: 0 = arbiter eligible
    "unresolved_p0_p1_clusters": ["cluster-001"],
    "score_delta_from_prev_round": 12       // round 2 base_score - round 1 base_score; null on round 1
  }
}
```

### §2.5 Score formula `[DM hypothesis]` ` (full evidence chain in Appendix A)

```python
# Step 1 — Pre-arbiter base score (cross-vendor signal sets floor)
# severity_penalty already incorporates per-cluster multiplier (see definition below);
# do NOT apply a global multiplier here.
base_score = 100 - severity_penalty + improvement_bonus
base_score = clamp(base_score, 0, 100)

# Step 2 — Arbiter adjustment (modulates within bounded range)
arbiter_adjustment = arbiter_confidence * 20 * sign(arbiter_verdict)
# arbiter_confidence ∈ [0, 1]; arbiter_verdict ∈ {+1 approve, -1 decline, 0 abstain}

# Step 3 — Final
final_score = clamp(base_score + arbiter_adjustment, 0, 100)
```

**Where `multiplier(cluster)` is**:

```python
def multiplier(cluster):
    distinct = cluster.distinct_lineages
    base = sqrt(distinct)
    if cluster.has_western and cluster.has_eastern:
        return base * 1.3                   # cross-cultural bonus [DM hypothesis]
    elif distinct >= 3:
        return base * 0.9                   # same-region penalty (Popularity Trap mitigation) [DM hypothesis]
    else:
        return base
```

**Where `severity_penalty` is**:

```python
weights = {"P0": 9.5, "P1": 8.0, "P2": 5.5, "P3": 2.0}  # CVSS-shape [DM hypothesis]
severity_penalty = sum(
    weights[cluster.severity_consensus] * multiplier(cluster)
    for cluster in aggregated_clusters
)
# cluster.severity_consensus is the median of members' severity_calibrated values
# (set during aggregation; see §2.3 aggregated cluster schema).
```

**Where `severity_calibrated` is** (3-layer with explicit numeric model):

```python
# Numeric mapping (P0 most severe → P3 least severe)
SEVERITY_NUMERIC = {"P0": 0, "P1": 1, "P2": 2, "P3": 3}
NUMERIC_TO_SEVERITY = ["P0", "P1", "P2", "P3"]

def calibrate(severity_normalized: str, offset: float) -> str:
    """Apply per-vendor offset to severity.
    offset > 0  = downgrade severity (provider tends to inflate, e.g., +0.5 for Eastern)
    offset = 0  = calibration neutral (Western frontier baseline)
    offset < 0  = upgrade severity (provider tends to under-flag — uncommon)
    """
    n = SEVERITY_NUMERIC[severity_normalized] + offset
    n_int = round(n)                        # banker's rounding (Python default — half-to-even)
    n_int = max(0, min(3, n_int))           # clamp to [P0, P3]
    return NUMERIC_TO_SEVERITY[n_int]

severity_normalized = f(category, code_path_type, scope, specificity)  # [RV+RC]
severity_calibrated = calibrate(severity_normalized, per_vendor_offset[provider])  # [DM hypothesis]
```

**Cluster-level severity** for scoring:
- `cluster.severity_consensus` = median of `member.severity_calibrated` (using NUMERIC mapping; tie broken toward more-severe = lower number)
- Score formula uses `cluster.severity_consensus`, NOT individual member calibrated values.

`per_vendor_offset` table is in Appendix A. v0 priors (sign convention: positive = downgrade):
- Western frontier (Claude, Codex, Gemini, Copilot): **0.0** (baseline)
- Eastern open-weights with documented inflation tendency (Qwen, Ling, MiniMax, Hy3, Nemotron-large): **+0.5**
- DeepSeek family (R1, Coder): **+0.3** (Spec R H1 partial evidence of less inflation than Qwen-class)
- Open-weight Western (Mistral, Phi, Nemotron-mini): **0.0** (no inflation evidence)

### §2.6 Round-history shape (passed to fixer in round 2+)

```jsonc
{
  "current_round": 2,
  "prior_rounds": [
    {
      "round": 1,
      "score": 35,
      "findings_summary": [
        {"cluster_id": "c1", "category": "security", "resolved": false},
        {"cluster_id": "c2", "category": "logic", "resolved": true}
      ],
      "fix_introduced_regressions": ["c3"],
      "fix_failed_to_resolve": ["c1"]
    }
  ],
  "anti_pingpong_directive": "In round 1 you fixed c2 but introduced c3. c1 persists despite previous patch. Reset and address c1 + c3 together; don't re-introduce the c2-fix's side effect."
}
```

### §2.7 Telemetry shape (per `telemetry.jsonl`) `[RC]`

```jsonc
{
  "trace_id": "...",
  "span_id": "...",
  "parent_span_id": "...",
  "name": "konsensu.review.provider",
  "start_time": "2026-05-01T17:23:05.123Z",
  "end_time": "2026-05-01T17:23:42.567Z",
  "attributes": {
    // OTel GenAI standard
    "gen_ai.request.model": "qwen/qwen3-coder:free",
    "gen_ai.usage.input_tokens": 4521,        // estimated for OAuth-CLI per KEY-5
    "gen_ai.usage.output_tokens": 892,
    "gen_ai.response.finish_reason": "stop",

    // konsensu custom
    "konsensu.run.id": "2026-05-01T17-23-04Z-pr34",
    "konsensu.round.number": 1,
    "konsensu.reviewer.lineage": "alibaba_qwen",
    "konsensu.reviewer.region": "eastern",
    "konsensu.findings.count": 7,
    "konsensu.findings.is_holistic_count": 1,
    "konsensu.tokens_estimated": true         // KEY-5 — OAuth-CLI no exact tokens
  }
}
```

### §2.8 Prompt versioning & backtesting `[DU + DM + RC]`

Prompts live versioned in `prompts/`:

```
prompts/
├── review-v1.0.md
├── review-v1.0.frontmatter        # YAML: hash, created_at, supersedes, hypothesis
├── consolidate-v1.0.md
├── consolidate-v1.0.frontmatter
├── fix-v1.0.md
├── fix-v1.0.frontmatter
├── arbiter-v1.0.md
└── arbiter-v1.0.frontmatter
```

Each finding's `prompt_version` field + serialized `input-diff.patch` enables **post-hoc replay**:

```bash
# Replay history runs with new prompt without re-fan-out
konsensu backtest \
  --prompt review-v1.1 \
  --against-runs "runs/2026-05-*" \
  --output runs/backtest-review-v1.1/
```

Backtesting use cases v0 — distinguish replay-only (free) from re-fan-out (LLM cost):

**Replay-only** (no LLM calls; uses already-captured findings):
- Severity weight calibration: re-score existing aggregated.jsonl with new weights
- Per-vendor offset calibration: re-aggregate review/<provider>.jsonl with new offsets
- Multiplier shape calibration: re-compute scores with sqrt vs linear vs log
- Threshold calibration: re-evaluate halt/continue decisions at different thresholds
- Aggregation strategy: union vs majority vs weighted on existing findings

**Re-fan-out required** (LLM calls; subscription quota or paid):
- **Review prompt iteration**: a new review prompt produces different findings → MUST re-run reviewers against the same `input-diff.patch`. Replay alone cannot validate recall of new prompt because reviewers' output set changes.
- Consolidator prompt iteration: re-runs consolidator with stored findings input
- Fixer prompt iteration: re-runs fixer with stored consolidation
- Arbiter prompt iteration: re-runs arbiter with stored fix-diff

The `konsensu backtest --prompt review-v1.1` command **internally distinguishes** these modes — review-prompt re-fan-out is gated by `--allow-llm-calls` flag for cost transparency.

### §2 Decisions & provenance

| Decision | Provenance | Status |
|---|---|---|
| Filesystem state in `runs/<id>/` | `[ADR + DM]` | Locked |
| 3-layer severity (raw/normalized/calibrated) | `[RV + RC + DM]` | Structure locked; offset values `[hypothesis]` |
| `is_holistic` flag | `[RV]` claude-sonnet d7 KEY-1 | Locked |
| `mechanically_verifiable` + `verification_command` | `[RV + RC]` gemini d1 + Probe 7 | Locked structure; class taxonomy `[hypothesis]` |
| `prompt_version` + backtesting | `[DU + DM + RC]` | Locked |
| JSONL format | `[DM]` | Locked |
| `file_path_hash` in telemetry, raw path only in run dir | `[RV]` codex d2 + compliance | Locked |
| Score formula structure (3-step, multiplier shape) | `[DM hypothesis]` | All magnitudes hypothesis (Appendix A) |
| Round-history with regressions/failures | `[RV + DM]` claude-sonnet KEY-3 anti-pingpong | Locked |
| OTel telemetry conventions + custom konsensu attrs | `[RC]` Probe 9 | Locked |

---

## §3 Error handling, quorum, resume, escalation

### §3.1 Provider failure taxonomy `[EM + DM]`

| Failure class | Detection | Handling | Recoverable? |
|---|---|---|---|
| Rate limit (429 / quota) | HTTP status, error msg regex | Mark `rate_limited` in metadata, write `.partial`, continue with remaining | ✅ via `konsensu resume` after window/quota |
| Auth failure (401/403) | HTTP status | Mark `auth_failed`, halt that provider permanently for this run | ✅ via fix auth + `konsensu resume` |
| Timeout (no response in N sec) | `run_with_timeout` returns 124 | Mark `timeout`, retry once 2× timeout, then mark failed | ⚠️ partial — retry consumes quota |
| Empty/malformed response | Output parse fails | Log raw to `.raw`, mark `parse_error`, continue | ❌ not without prompt iteration |
| Context window exceeded | Pre-flight token count vs model limits | Skip provider with `context_too_large`; do NOT count toward quorum | ✅ via different chunking (v1.5) |
| Provider unavailable (CLI missing / not installed) | Pre-flight at run start | Mark `unavailable_cli` in metadata, **count against quorum**, continue with available providers; only hard-fail if **zero** providers available. Sticky comment lists missing providers with install hints. | ✅ via install + `konsensu resume` |
| Konsensu binary crash mid-run | User observes process exit | FS state preserved; `konsensu resume` resumes | ✅ |

### §3.2 Quorum thresholds `[RV + DM hypothesis]`

```jsonc
"zero_cost": {
  "providers": [...],
  "quorum_min_count": 8,                   // anchor: Spec R H1 fleet size
  "quorum_min_lineages": 4,                // ensures cross-vendor multiplier still meaningful
  "quorum_min_cross_cultural": false       // soft preference; not blocker for v0
}
```

If `providers_succeeded < quorum_min_count` OR `distinct_lineages_succeeded < quorum_min_lineages` (after retry):
- Halt without aggregation
- Apply label `konsensu-quorum-fail`
- Sticky comment lists failed providers + Retry-After windows

If quorum met but providers degraded: aggregation proceeds; `final-state.json` carries `degraded: true` + missing providers list.

### §3.3 Token-limit-aware checkpoint/resume `[DM + ADR]`

Resume detection (auto):

```bash
konsensu resume <run_id>
# Walks runs/<run_id>/:
# 1. Open metadata.json → know preset.providers[]
# 2. For round in [1, max_rounds]:
#    Check completeness (within-round):
#      a) Every provider in preset has review/<provider>.jsonl OR failure record?
#      b) aggregated.jsonl exists?
#      c) consolidated-fix-plan.md exists?
#      d) fix-diff.patch exists AND working tree applied?
#      e) score.json exists with base_score populated
#         (arbiter_adjustment is null on intermediate rounds — NOT required mid-pipeline)
#    First incomplete = resume here.
# 3. After last round's score.json complete:
#    - If unresolved_p0_p1_count > 0 (ADR 005 binary gate): final-state.json should
#      reflect halt; arbiter-verdict.json should NOT exist
#    - Else: arbiter-verdict.json must exist + final-state.json built from it
#    Arbiter runs ONCE per run (after the round achieving zero P0/P1, OR never if
#    rounds exhausted with P0/P1 remaining)
```

Pause (graceful, signal-driven):

```bash
konsensu pause <run_id>
# SIGINT handler in active konsensu process:
# 1. Finishes current in-flight provider call
# 2. Writes pause state to metadata.json
# 3. Exits cleanly
```

Per-provider rate-limit autopause logic when `Retry-After` returned:
1. Provider gravado como `rate_limited`; `Retry-After` preserved
2. Fan-out continues with remaining providers
3. After all complete: quorum check
4. Quorum OK → pipeline continues; degraded ensemble noted
5. Quorum NOT OK → halt with `konsensu-quorum-fail` + sticky comment listing absent providers + windows
6. User: `konsensu resume <run_id>` after window expires OR `konsensu resume <run_id> --accept-degraded` (proceeds with available providers; final-state.json carries `degraded: true`)

`konsensu resume` does NOT auto-retry rate-limited providers when Retry-After active — user decides. Warn + exit.

### §3.4 Halt conditions `[ADR + RC + RV + DM]`

**V1 default behavior** (table below). Per [ADR 021](../adr/021-verdict-v2-per-round-arbiter-deliberation.md) and spec [`2026-05-10-arbiter-deliberation-redesign.md`](2026-05-10-arbiter-deliberation-redesign.md), the V1 arbiter binary gate (only reachable when `unresolved_p0_p1_count == 0`) is partially superseded by Verdict V2 (per-round deliberator) when `--use-verdict-v2` is enabled — see §3.7 below for V2-specific halt semantics. V1 behavior is preserved when the flag is off; this table documents V1.

| Condition | Trigger | Reason recorded |
|---|---|---|
| Round cap reached | `current_round == max_rounds` AND `unresolved_p0_p1_count > 0` | `rounds_exhausted` |
| Plateau detected (ADR 010) | `current_round >= 2 AND current_round < max_rounds AND unresolved_p0_p1_count > 0 AND score_delta_from_prev_round < plateau_delta` (default 5). Round 1 cannot trigger this — no prior delta. | `plateau_detected` |
| Arbiter explicit decline | `arbiter_verdict == "decline"` (only reachable when `unresolved_p0_p1_count == 0`) | `arbiter_declined` |
| Quorum not met | `providers_succeeded < quorum_min_count` after retry | `quorum_not_met` |
| Convergence theater detected | Round N severity downgraded vs N-1 without code change | `convergence_theater_suspected` |
| Mechanically-verifiable failure unresolved | After round-N autofix: any finding with `mechanically_verifiable=true` AND `verification_class` resolved via repo allowlist (§2.3.5) AND its command still exits non-zero | `verification_oracle_failure` |
| Manual pause | User invoked `konsensu pause` | `user_paused` |
| Review-only opt-out | Invoked with `--review-only` flag — halts after the first review/aggregate/score pass; consolidate/fix/arbiter skipped entirely. Used by `scripts/konsensu-review-pr.sh` for safe in-session PR review. | `review_only` |

**Key semantic** (per ADR 005 + ADR 010 cross-vendor evidence in `docs/archive/2026-05/2026-05-01-cross-check-option-a-evidence.md`):
- ADR 005's binary "P0/P1 remain → halt at max_rounds" is the trust gate
- ADR 010's delta-based plateau adds early-halt when round-over-round score isn't improving (saves quota on stuck PRs)
- Score is the **loop progress signal**, NOT a merge gate
- The arbiter is only reachable when `unresolved_p0_p1_count == 0`
- A single-lineage P1 cannot bypass the gate by scoring high — the gate is binary on P0/P1 count, score is delta-only. **Note (PR #34):** the convergence-downgrade rule (`lib/convergence-downgrade.ts`) demotes a single-lineage P1 to P2 *before* `unresolved_p0_p1_count` is computed, so it leaves the gate by structural reclassification rather than by scoring high. Functionally the gate is still binary; the P1 is just no longer a P1 once the multi-lineage signal is missing.
- **Convergence-downgrade can drive `unresolved_p0_p1_count` to 0 in one round.** When every remaining single-lineage cluster is **P1** (no P0s), the downgrade demotes them all to P2 and the binary gate flips immediately to `arbiter_eligible`. Single-lineage P0 clusters become P1 after downgrade — still inside the gate, still counted in `unresolved_p0_p1_count`. The idempotency guard in `lib/convergence-downgrade.ts` then prevents these P1s from being further downgraded; they remain P1 until either the fix loop addresses them or an additional lineage flags the same finding (re-classifying the cluster as multi-lineage). This is a new path to arbiter eligibility introduced by PR #34, on top of the prior path (multi-lineage P0/P1 actually fixed across rounds).
- Round 1 always continues if P0/P1 remain — plateau detection requires ≥2 rounds for delta computation

### §3.5 Escalation UX (GitHub-native) `[DU + DM]`

**Sticky comment** (overwritten on each round, not appended):

```markdown
<!-- konsensu-sticky-comment -->
## 🐙 konsensu cross-vendor review — round 2 of 3

**Status**: ⚠️ Plateau detected — escalated for human review
**Final score**: 67 / 100 (merge threshold: 85, continue threshold: 60)
**Reason**: `plateau_zone_no_progress`

### Findings (top 5 by penalty contribution)

| Cluster | Severity | Lineages flagging | Category | File:Line | Title |
|---|---|---|---|---|---|
| c1 | P0 | 3 (Anthropic, Qwen, DeepSeek) ✓ cross-cultural | security | src/auth/users.ts:42 | Unsanitized SQL |
| c2 | P1 | 2 (Codex, Gemini) | logic | src/cleanup.ts:15 | Race in async handler |

### Cross-vendor signal
- Distinct lineages: 6 / 16 providers flagged ≥1 P0/P1
- Cross-cultural agreement: c1 caught by Western + Eastern — high confidence
- Convergence theater check: ✓ Round 2 fix actually changed code

### Round history
- Round 1: score 35, 8 P0/P1
- Round 2: score 67 (+32), 3 P0/P1 remain

### Next steps
- Review c1 manually — cross-cultural agreement = strong signal
- If findings accepted as not-real-issues: human merges via standard GitHub UI (override is implicit)
- (`@konsensu approve` mention-handling override → deferred to v1)
- Resume with extra round: `konsensu resume <run_id> --extra-round` (deferred to v1; v0 caps at max_rounds strictly)

[Full artifacts: `runs/2026-05-01T17-23-04Z-pr34/`]
```

**Labels applied** (state machine):
- `konsensu/v1-arbiter-approved` — score ≥ merge_threshold + arbiter approves + auto_merge.enabled=false
- `konsensu/v1-auto-merged` — auto_merge.enabled=true + all safety_conditions met (v1+ feature)
- `konsensu-needs-review` — escalated for human review
- `konsensu-quorum-fail` — providers_succeeded < quorum
- `konsensu-paused` — deliberate user opt-out (either `konsensu pause` mid-loop OR `--review-only` flag at invocation). Distinct from `konsensu-needs-review` so humans skimming PR lists can tell intentional pauses apart from real escalations.

**No konsensu-specific notification channels.** Push notifications via existing infra (Anthropic Channels MCP, Claude Remote, GitHub mobile-app subscribe) are user's responsibility/configuration.

### §3.6 Idempotency `[DM]`

- `konsensu run <pr_url>` twice on same PR detects existing `run_id` → prompts user to resume OR start new
- `konsensu resume <run_id>` is idempotent — already-complete artifacts not re-generated
- Provider invocations: `temperature=0` when supported (deterministic-replay); `invocation_params` field captures actual values
- Working tree check: `git status --porcelain` before applying fix-diff.patch; refuse if uncommitted non-konsensu changes

### §3.7 Verdict V2 — per-round deliberator `[ADR 021]`

Per [ADR 021](../adr/021-verdict-v2-per-round-arbiter-deliberation.md) and the redesign spec ([`2026-05-10-arbiter-deliberation-redesign.md`](2026-05-10-arbiter-deliberation-redesign.md)), the V1 arbiter pattern (single Opus call gated by `unresolved_p0_p1_count == 0`) is partially superseded by a per-round deliberator. The arbiter (renamed `deliberator` in V2 conceptually; file location `lib/arbiter.ts` retained for migration) runs at the **end of the final round of any run** (convergence, halt, or round-N cap), gated only by `!isMockMode && !args.reviewOnly`. The `arbiter_eligible` gate from §3.4 is **removed** under V2.

V2 is opt-in via `--use-verdict-v2` CLI flag (default `false`); legacy V1 behavior is preserved when the flag is off. Both shapes coexist via the `prompt_version` discriminant on the verdict object during migration phases (see redesign spec §7).

**VerdictV2 shape vs V1 ArbiterVerdict:**

| V1 ArbiterVerdict (legacy) | V2 VerdictV2 |
|---|---|
| `verdict: "approve" \| "decline"` | `verdict: "merge" \| "merge_with_followup" \| "block_pending_fixes" \| "decline"` |
| `fixDiffPath` REQUIRED (single call post-fix) | `fixDiffPath` OPTIONAL — absent on cross-repo / `--review-only` / round-1-clean cases |
| `flagged_concerns: string[]` | `blocking_findings: cluster_id[]` + `advisory_findings: cluster_id[]` |
| `prompt_version: "arbiter-v1.0"` | `prompt_version: "arbiter-v2.0"` (acts as discriminant) |
| Single call post-convergence | Per-run (final-round-only) |

Both verdicts share `confidence` ∈ [0, 1], `reasoning: string`, and `adjustment: number` (= `confidence × 20 × sign(verdict)` for V1; for V2 the sign is `+1` for `merge|merge_with_followup`, `-1` for `block_pending_fixes|decline`).

**Halt condition changes under V2** (§3.4 table semantics — V2 rows below are additive, V1 rows preserved when flag off):

| Condition | V1 behavior | V2 behavior |
|---|---|---|
| Deliberator decline | Only reachable when `unresolved_p0_p1_count == 0`; reason `arbiter_declined` | Reachable on any final round (convergence, halt, round-N cap) when `verdict == "decline"`; reason `arbiter_declined` (unchanged label) |
| Halt cases (`rounds_exhausted`, `plateau_detected`, etc.) | Arbiter SKIPPED — no verdict in sticky comment | Deliberator FIRES — verdict included in sticky comment as final-round artifact |
| Cross-repo runs (fix patches can't apply) | Loop force-continues to `rounds_exhausted`; arbiter never fires (redesign spec §2.3 killer gap) | Deliberator fires at `rounds_exhausted` with `fixDiffPath` omitted; produces verdict on the diff alone |

The 3-round cap, severity criterion (P0/P1 = `critical|serious`), and escalation surface (sticky comment + label) are **unchanged** under V2 — see ADR 005 Status line for the preservation scope and ADR 021 for the full supersession definition.

**Migration phasing** (per redesign spec §7): Phase 1 ships V2 behind the flag (default off); Phase 2 runs empirical comparison on N≥10 PRs (observational per ADR 011); Phase 3 flips default; Phase 4 removes legacy V1.

### §3 Decisions & provenance

| Decision | Provenance | Status |
|---|---|---|
| Provider failure taxonomy | `[EM + DM]` | Locked structure; specific behaviors `[hypothesis]` |
| Quorum 8/4 | `[RV + DM hypothesis]` | M4 calibration target |
| Resume by filesystem walk | `[ADR + DM]` | Locked |
| Halt conditions | `[ADR + RC + RV + DM]` | Locked structure |
| Convergence theater detection | `[RV + RC]` claude-sonnet KEY-2 + Probe 7 | Locked direction; heuristic specifics `[hypothesis]` |
| Sticky comment + label UX | `[DU + DM]` | Locked |
| GitHub-native (no Telegram, no custom listener) | `[DU + ADR]` ADR 003 + 005 | Locked |
| Idempotency | `[DM]` | Locked |
| Verdict V2 (per-round deliberator) | `[ADR 021]` + redesign spec 2026-05-10 | Locked direction; default-flip pending Phase 2 telemetry (observational per ADR 011) |

---

## §4 Testing strategy

### §4.1 Six-layer testing pyramid `[DM]`

```
6. Provider regression tests        Operational — daily cron, detect CLI breakage
5. Backtesting framework            Research — replay history with new prompts/weights
4. M4 calibration (separate spec)   Research — labeled corpus, multi-labeler
3. Smoke + Mini-Baseline            Functional — synthetic PR + 10 BugsInPy bugs
2. Integration tests                Functional — provider mocks, end-to-end
1. Unit tests                       Functional — Bun framework
```

### §4.2 Unit + integration tests (Layers 1-2) `[DM]`

**Tooling**: Bun TypeScript (ADR 003 says bash OR Bun; Bun chosen for type safety + test framework).

Coverage targets v0:
- `lib/preset-resolver`: lineages.json + path globs → providers list correctness
- `lib/aggregate`: dedupe correctness; is_holistic separate path
- `lib/score`: severity_penalty + multiplier + base_score per Appendix A
- `lib/resume`: partial run dir → next-step detection
- `lib/dispatch-{provider}`: CLI invocation + output schema parse
- `lib/halt`: each halt condition triggers correctly
- `lib/backtest`: replay command produces correct diff stats

Integration via provider mocks (`--mock <fixture>` flag on each dispatcher returns canned JSONL).

Test fixtures:
- `pr-with-3-p0/` — synthetic PR, 3 known bugs
- `pr-clean/` — PR with no findings expected
- `pr-many-providers-disagree/` — same diff, 16 mocks with different finding sets (validates multiplier)
- `pr-eastern-aggressive-flagging/` — fixture validates per-vendor offset

### §4.3 Smoke test (Layer 3 part A) `[DM triggered by DU]`

**Synthetic PR**: `test/fixtures/smoke-pr-synthetic/` — crafted PR with 3 documented bugs (1 SQL injection, 1 race condition, 1 missing test). Pipeline must complete + detect ≥2 of 3.

**Why synthetic, not personal PR**: per `[DU]` 2026-05-01 — PRs from personal/legacy projects don't represent industry ground truth. Synthetic guarantees known bugs + reproducible + zero token cost ambiguity. Personal PRs documented as **secondary smoke targets** in research notes when running manually.

### §4.4 Mini-baseline 1: BugsInPy 10 bugs (Layer 3 part B) `[DU + DM]`

10 real bugs from BugsInPy, stratified:
- 3 from `pandas` (large mature codebase)
- 3 from `requests` (smaller, well-engineered)
- 2 from `youtube-dl` (parsing-heavy)
- 2 from `tqdm` (async/threading)

Protocol:
1. For each bug: checkout fixed version + revert fix commit → buggy state
2. Run `konsensu run` against buggy state
3. Measure: konsensu finding cluster overlaps BugsInPy bug record on `(file, line ±10, category-or-fuzzy-match)`. Bug counted as detected if **at least one cluster** in any round overlaps. Operational match tolerance: file = exact path; line = within ±10 (BugsInPy fix may span multi-line); category = soft-match (BugsInPy doesn't strictly categorize, judge by description keywords).
4. Output: `docs/research/2026-XX-XX-v0-mini-baseline-bugsinpy.md`

Pass criteria (loose for v0):
- Pipeline completes for all 10
- Detection rate ≥ 50% (5/10 bugs caught by konsensu's union of P0/P1)
- ≥3 cross-cultural-confirmed findings (Western+Eastern lineages agreeing)
- No `quorum_not_met` halts (graceful degradation working)

Cost: 10 bugs × ~96 LLM calls = ~960 calls. Free tier (`zero_cost` preset) = $0 marginal. Distributable ~3 days under daily quota.

### §4.5 Lifecycle: v0 → v0.5 → v1 → v2 `[DU + DM]`

| Layer | What ships | When |
|---|---|---|
| 1. Unit tests | Bun framework | v0 |
| 2. Integration tests | Provider mocks, fixtures | v0 |
| 3. Synthetic-PR smoke + Mini-baseline 1 BugsInPy 10 | Both validates pipeline empirically | v0 |
| 4. Full Baseline 1 BugsInPy 20 + Baseline 2 CodeReviewer 30 | Expanded external-labeled validation | v0.5 |
| 4. Mini-M4 self-labeled 10 PRs | User as labeler with acknowledged bias | v0.5 |
| 4. Baseline 3 CVE/CVSS calibration 20 CVEs | Severity calibration anchor | v0.5 (optional) |
| 4. Defects4J Java baseline | Cross-language validation | v1 |
| 4. Full M4 calibration 50 PRs, 2 labelers | Per-parameter precision/F1 calibration | v1 |
| 4. Publishable M4 100 PRs, 2-3 labelers, IRB-style | Workshop paper / preprint corpus | v2 |
| 5. Backtesting infra (`konsensu backtest`) | Already in v0 architecture | v0 |
| 6. Provider regression smoke daily | Detect silent CLI breakage | v0 |

### §4.6 M4 calibration spec `[RC]`

Deserves its own spec — **`docs/specs/2026-XX-XX-spec-r-v2-m4-calibration.md`** (TBW).

Pre-registered hypothesis pattern from Spec R H1 (Probe 8 + survey §233). Mirror structure:

| M4 element | Detail |
|---|---|
| Corpus | 50 PRs minimum (target 100); stratified across language, repo, PR size |
| Labelers | 2 humans per PR, blinded to konsensu output |
| Label schema | **Two-pass labeling for F1 support:** (1) **Independent enumeration**: labeler reads PR diff WITHOUT seeing konsensu output, lists all real issues they would flag (`{file, line, category, severity_human, evidence}`). This enables **recall** measurement. (2) **Konsensu emission judgment**: labeler then sees konsensu's findings and judges each `{real_issue: bool, severity_match: bool}`. This enables **precision** measurement. (3) **Per-PR verdict**: `{merge, escalate, fix}` independent of finding-level labels. Inter-rater agreement (Cohen's κ) computed on enumeration overlap and emission judgments. |
| Inter-rater agreement | Cohen's κ; κ < 0.6 = re-label after calibration discussion |
| Pre-registered hypotheses | (a) continue_threshold=60 → F1 ≥ 0.7 on loop-decision (continue vs halt); (b) per-vendor offsets validate Eastern precision < Western at same severity_normalized; (c) cross-cultural bonus ≥ no-bonus by F1 ≥ 0.05; (d) two-step F1 > arbiter-only by ≥ 0.05; (e) **arbiter confidence calibration** — fixed `arbiter_confidence = 1.0` (binary verdict) vs self-reported float: per Kadavath 2207.05221 LLM calibration degrades under CoT, fixed-confidence may outperform; M4 ablates and picks better |
| Decision rule | Per-parameter: M4 F1 > v0 F1 by ≥ 0.05 → update; else preserve v0 |
| Output | `docs/research/2026-XX-XX-m4-calibration-results.md` + numerical revision of `lineages.json` defaults |

### §4.7 Backtesting framework (Layer 5)

Designed in §2.8. v0 ships `konsensu backtest` command + replay artifacts.

### §4.8 Provider regression smoke (Layer 6)

```bash
# scripts/provider-smoke.sh — daily cron OR pre-run check
for provider in $(jq -r '.providers[]' lineages.json); do
  konsensu probe-provider <provider> "Reply with exactly: ok" \
    --timeout 30 \
    --output-format json \
  | jq -e '.status == "success"' \
  || echo "REGRESSION: $provider failed smoke" >> regression-log.txt
done
```

Pre-run check before `konsensu run`:
- Last entry < 24h old AND clean → proceed
- Stale OR has failures → warn user, allow `--skip-precheck` flag

### §4.9 Token budget for tests

| Layer | Frequency | LLM calls per run | Free tier? |
|---|---|---|---|
| 1. Unit tests | Per commit | 0 | — |
| 2. Integration | Per commit | 0 (mocks) | — |
| 3. Smoke + Mini-baseline | Per major version | ~96 + ~960 | ✓ |
| 4. M4 calibration | Per quarter | ~5000 | ✓ (overnight ~3 days) |
| 5. Backtesting | Ad-hoc | varies (often 0 if replay-only) | ✓ |
| 6. Provider regression | Daily | ~16 | ✓ |

### §4 Decisions & provenance

| Decision | Provenance | Status |
|---|---|---|
| Bun TypeScript framework | `[DM]` | Locked |
| Provider mocks via `--mock` | `[DM]` | Locked |
| Synthetic PR smoke target | `[DM]` triggered by `[DU]` | Locked |
| Mini-baseline BugsInPy 10 in v0 | `[DU + DM]` | Locked |
| M4 protocol design | `[RC]` Probe 8 + Spec R H1 | Discipline locked; numbers `[hypothesis]` |
| Pass criteria 50% detection rate | `[DM hypothesis]` | M4 may revise |
| 6-layer testing pyramid | `[DM]` | Locked |

---

## §5 Non-goals & future work

### §5.1 Non-goals (what v0 explicitly does NOT do)

| Cut | Provenance |
|---|---|
| Auto-merge default-on for v0 | `[ADR + RV + DM]` ADR 005 permissive but codex d2 cautious; v0 disabled-by-default, v1+ enable on M4 |
| Custom channel listener (Telegram bot, Slack listener, Discord daemon) | `[DU + ADR]` user feedback + ADR 003 |
| IDE / interactive flow integration | `[RC]` Probe 6 + 10 explicit |
| Generation tasks (impl/refactor/doc-write) | `[RC]` Probe 6 + 10 + 11 + discover synthesis |
| Replace human reviewer entirely | `[RC + RV]` Probe 6 + codex d2 |
| CI gate enforcement (block merge via CI rule) | `[DM]` extension |
| Eastern arbiter as default | `[DM]` based on `[RV]` claude-sonnet KEY-4 + ADR 002 free-first tradeoff |
| Per-provider credential management in konsensu | `[ADR]` ADR 004 |
| Custom severity taxonomy override at runtime | `[DM]` |

**Goal explicitly NOT cut**: push notifications via existing infrastructure (Anthropic Channels MCP, Claude Remote sessions, GitHub mobile-app subscribe). Users configure these per their workflow; konsensu's job is generating the signal (label + sticky comment), not delivering it.

### §5.2 Future work (v0.5 → v2)

**v0.5** (immediate post-ship):
- Full Baseline 1: BugsInPy 20 bugs `[DU + DM]`
- Baseline 2: CodeReviewer category alignment 30 PRs `[DU + DM]`
- Mini-M4 self-labeled 10 PRs (user as labeler, acknowledged bias) `[DM]`
- Optional Baseline 3: CVE/CVSS calibration 20 CVEs `[DM]`

**v1** (~3 months post-ship):
- Full M4 calibration spec (separate doc) `[RC]`
- 50-PR labeled corpus, 2 human labelers, Cohen's κ check `[RC]`
- Per-parameter calibration with pre-registered decision rules `[RC]`
- ZDR mode (`--zdr` flag, Ollama-only) `[RV + RC]` Probe 6 + 13
- Eastern arbiter flag (`--arbiter eastern`) `[RV + DM]`
- Cross-round dedup with line-shift handling (v1.1 scope) `[DM]`
- Defects4J Java baseline `[DU + DM]`
- Auto-merge enable conditional on M4 evidence `[ADR + DM]`

**v2** (~6 months, publishable):
- 100-PR corpus across multiple repos/languages `[DM]`
- 2-3 labelers + IRB-style protocol `[RC]`
- Per-stage konsensu invocation (spec, plan, test design) `[RC]` Probe 10
- Per-stage error propagation measurement `[RC]` Probe 11 gap
- Anthropic Channels MCP push integration if user demand surfaces `[DM]`
- Workshop paper / preprint with full empirical results `[RC]`

**Out of scope (forever, or until pivot)**:
- Mobile native UI `[ADR]` ADR 001 pivot dropped
- Daemon process model `[ADR]` ADR 003
- Custom permission relay `[ADR]` ADR 003 + Anthropic Remote Control commoditized

### §5.3 Open research questions `[RC]`

These are research gaps v0 does NOT close:

| Question | Probe source | Closed by |
|---|---|---|
| Per-finding precision distribution across providers | Probe 4 | M4 v1 |
| Per-stage error propagation rates | Probe 11 gap | v2 study |
| Western vs Eastern qualitative split on code | Probe 12 hypothesis | M4 stratified v1 |
| Threshold curves for paid escalation | Probe 13 gap | `max` ablation v1 |
| Adversarial prompt injection through code comments | Probe 6 + claude-sonnet d7 | Hardening study (v2 prereq) |
| Generalization beyond bugfix to greenfield | Probe 6 | v2 corpus stratification |
| Formal mathematical model of epistemic orthogonality | Probe 3 + octo-13-probes RQ4 | Open theoretical question |
| Anthropic shipping cross-lineage Ultrareview | competitive-landscape.md | Existential risk; mitigation = ship + measure + publish fast |

### §5 Decisions & provenance

Already labeled in §5.1, §5.2, §5.3 tables.

---

## §6 Pre-mortem: where this spec might be wrong

Per "justificatory theater" risk: this section enumerates **8 high-risk assumptions explicitly**, not exhaustively. Each is candidate for external review (§7) and M4 falsification.

| # | Assumption | How it could be wrong | What would tell us |
|---|---|---|---|
| 1 | **Severity weights CVSS-shape `[9.5, 8, 5.5, 2]`** | Code review severity ≠ vulnerability severity; weight ratios may not transfer | Mini-baseline 1 detection rate per severity class; M4 ablation |
| 2 | **Cross-cultural bonus 1.3×** | Bonus magnitude is informed guess; could be 1.0 (no bonus) or 2.0 (much higher) | M4 ablation: bonus ∈ {1.0, 1.2, 1.3, 1.5, 2.0}; correlation with human-precision |
| 3 | **Per-vendor offset Eastern -0.5** | Probe 12 RLHF differential is qualitative; magnitude guessed | M4 per-vendor precision rate measurement |
| 4 | **Quorum 8/4 thresholds** | Could be tighter (10/5) or looser (5/3); too tight blocks runs, too loose dilutes consensus | Production ops: how often does quorum_not_met actually fire; what's the FN rate at degraded ensemble |
| 5 | **Score formula structure** (subtraction-from-100, not e.g., logistic) | Linear subtraction may not match human judgment shape; could be multiplicative or sigmoid | M4 correlation between final_score and human verdict; alternative formulae ablation |
| 6 | **Convergence theater detection heuristic** ("severity downgrade without code change") | Heuristic may have high FP rate (legitimate severity reclassification) or miss subtle cases | Manual review of detected cases on first 50 runs; recalibrate or expand to AST-level diff |
| 7 | **Pipeline halt at plateau zone** (60 ≤ score < 85) | Maybe a 4th round would converge for some PRs; aggressive halt wastes potential | M4: measure round-4 hypothetical scores via backtesting on actual halted runs |
| 8 | **Direct CLI dispatch (not orchestrate.sh probe-single)** | This session showed Octopus has Windows bugs; but on Linux/macOS probe-single may work fine; we may be working around a Windows-specific issue | Test orchestrate.sh probe-single on Linux/macOS production environments before committing to direct dispatch as permanent |

**Meta-assumption (largest risk)**: every magnitude shipped in v0 is `[hypothesis]`. If M4 reveals systematic miscalibration across multiple parameters, the cumulative re-calibration may invalidate downstream decisions (e.g., halt conditions tuned to current score formula). v1 spec revision protocol must handle correlated parameter updates.

---

## §7 External review plan

konsensu's spec is by-design susceptible to non-expert authoring bias. Mitigation:

### §7.1 Review path before v1 calibrated ship

**Required**:
- ≥1 external expert review of:
  - The 4 parameter hypothesis structures (§Appendix A.a-d) — does each shape make sense?
  - The schema design — any compliance / privacy / methodological gaps?
  - The M4 protocol — methodologically sound for paper-grade publication?

### §7.2 Reviewer recruitment (staged)

**Stage 1 (immediate, project-owner network)**:
- Project owner has personal contacts in research adjacent to this domain — recruit before public outreach. Names confidential at this stage.

**Stage 2 (post-stage-1 if more breadth needed)**:
- Author of CodeReviewer dataset (Microsoft Research) or similar code-review research
- Author of OSS code-review system (CodeRabbit, Greptile, Aider, etc.)
- Academic researcher in software-engineering ML / agent reliability
- Peer practitioner in production code-review tooling

### §7.3 Review channel

- Open issue in konsensu **public** repo (post-fork per ADR 008) with `external-review-request` label
- Linked PR proposing changes
- Review feedback documented as ADR-supplement OR new ADR superseding decisions that don't survive review
- M4 protocol may be updated based on methodology critique

### §7.4 Why this is non-optional

Paper credibility (the v2 deliverable per §5.2) depends on calibration data being defensible to reviewers who didn't author the spec. Internal review is necessary but not sufficient — known bias toward justifying our own design choices ("convergence theater" applied to our own reasoning).

---

## Appendix A: Parameter hypothesis registry

Full evidence chain per parameter is in `docs/archive/2026-05/2026-05-01-13-probes-parameter-evidence-extraction.md`. This appendix summarizes v0 ship values:

### A.a Thresholds & loop parameters (per preset)

| Preset | plateau_delta | merge_threshold (auto_merge.safety_conditions only) | Status |
|---|---|---|---|
| `zero_cost` | 5 | 85 | `[hypothesis]` — plateau_delta default per ADR 010; merge_threshold is informational/auto_merge only |
| `max` | 4 | 80 | `[hypothesis]` — paid voices may improve smaller per-round; lower delta accepts modest progress |

**Note:** `continue_threshold` (was 60 in earlier draft) **removed** post-ADR 010. Absolute-threshold gating replaced by delta-based plateau detection. `merge_threshold` is no longer a loop gate — only contributes to `auto_merge.safety_conditions.score_min` (§1.3).

### A.b Severity weights & per-vendor offset

```jsonc
"severity_weights": { "P0": 9.5, "P1": 8.0, "P2": 5.5, "P3": 2.0 },  // CVSS-shape [hypothesis]
"per_vendor_offset": {
  "claude":         0.0,
  "codex":          0.0,
  "gemini":         0.0,
  "copilot":        0.0,
  "openrouter:free_qwen_coder":          -0.5,
  "openrouter:free_eastern_large":       -0.5,
  "openrouter:free_minimax":             -0.5,
  "openrouter:free_hy3":                 -0.5,
  "openrouter:free_ling":                -0.5,
  "ollama:qwen":                         -0.5,
  "ollama:deepseek_r1":                  -0.3,
  "ollama:deepseek_coder":               -0.3,
  "ollama:mistral":                       0.0,
  "ollama:phi":                           0.0,
  "ollama:nemotron":                      0.0
}
```

All offset values `[hypothesis]` — Probe 12 RLHF differential is qualitative.

### A.c Cross-vendor multiplier

```python
def multiplier(cluster):
    distinct = cluster.distinct_lineages
    base = sqrt(distinct)
    if cluster.has_western and cluster.has_eastern:
        return base * 1.3                  # cross-cultural bonus [hypothesis]
    elif distinct >= 3:
        return base * 0.9                  # same-region penalty [hypothesis]
    else:
        return base
```

Lineage region map maintained alongside `lineages.json`.

### A.d Score timing

```python
base_score = 100 - severity_penalty + improvement_bonus  # severity_penalty already includes per-cluster multiplier; clamp [0,100]
arbiter_adjustment = arbiter_confidence * 20 * sign(arbiter_verdict)  # ±20 [hypothesis]
final_score = clamp(base_score + arbiter_adjustment, 0, 100)
```

`improvement_bonus` shape: `max(0, 5 × (current_score - prev_score) / 10)` capped at +5 pts `[hypothesis]`.

---

## Appendix B: Schema reference (compact)

See §2.2-2.7 for schemas. Authoritative TypeScript types live in `lib/types.ts` (TBW).

---

## Appendix C: Decision update rules (pre-registered)

For each `[hypothesis]` parameter, M4 update rule pre-registered:

| Parameter | v0 value | M4 update rule | Update document |
|---|---|---|---|
| plateau_delta (zero_cost) | 5 | Ablate against {3, 5, 8, 10}; if F1(M4 best) > F1(v0=5) by ≥0.05, update default. Per ADR 010. | M4 results doc |
| plateau_delta (max) | 4 | Same shape, paid preset | M4 results doc |
| merge_threshold (zero_cost, auto_merge only) | 85 | If F1(M4 thresh=X in auto_merge safety) > F1(v0 85) by ≥0.05 with X≠85, update | M4 results doc |
| merge_threshold (max, auto_merge only) | 80 | Same rule, paid preset | M4 results doc |
| severity_weights | [9.5, 8, 5.5, 2] | If F1(weights=W) > F1(v0) by ≥0.05 with W≠v0, update | M4 results doc |
| per_vendor_offset[provider] | per Appendix A.b | If precision-rate-derived offset differs from v0 by ≥ 0.3 with bootstrap CI, update | M4 results doc |
| cross_cultural_bonus | 1.3 | F1 ≥ 0.05 improvement at different bonus, update | M4 results doc |
| same_region_penalty | 0.9 | Same | M4 results doc |
| arbiter_adjustment_magnitude | ±20 | F1 ≥ 0.05 at ±10/30, update | M4 results doc |
| improvement_bonus_cap | +5 | F1 ≥ 0.05 at different cap, update | M4 results doc |
| quorum_min_count | 8 | Production ops: if quorum_not_met fires > 10% of runs without genuine signal loss, lower. If FN rate at degraded ensemble > 5%, raise. | Ops review |
| quorum_min_lineages | 4 | Same shape | Ops review |

---

## Appendix D: M4 calibration protocol reference

Detailed in separate spec: `docs/specs/2026-XX-XX-spec-r-v2-m4-calibration.md` (TBW). High-level summary in §4.6.

---

## End of v0 spec

This is **v0 pre-registered hypothesis state**. Every magnitude is candidate for revision via:
1. M4 calibration (Layer 4 of testing)
2. External review (§7)
3. Production ops feedback (Appendix C ops review)

Decision rules are declared in advance (Appendix C). Updates from v0 → v1 are documented with M4 evidence; not silent.

Pre-registration discipline mirrors `docs/specs/cross-model-review-delta-study.md` (kuroboto era — Spec R H1) — the empirical anchor that justifies konsensu's existence.
