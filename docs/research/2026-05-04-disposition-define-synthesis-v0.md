---
date: 2026-05-04
source_label: "composite — synthesized from 3 independent provider+persona artifacts (per ADR 014 §verification rules)"
providers: [claude/opus-4-7 (backend-architect), codex/gpt-5 (code-reviewer), gemini/2.0-flash-thinking (security-auditor)]
raw_artifacts:
  - docs/archive/2026-05/2026-05-04-disposition-define-claude-v0.md
  - docs/archive/2026-05/2026-05-04-disposition-define-codex-v0.md
  - docs/archive/2026-05/2026-05-04-disposition-define-gemini-v0.md
tracks: konsensu disposition policy ADR 016
resolves: 5 open questions from docs/research/2026-05-04-disposition-discover-synthesis-v0.md §7
---

# Disposition policy define — multi-vendor synthesis (composite per ADR 014)

## §0 Methodology and source labeling

This synthesis composites three single-vendor + single-persona artifacts produced 2026-05-04 in parallel via direct CLI dispatch. Per ADR 014 §verification rules, the upstream artifacts are independent (no cross-vendor coordination during generation; persona-priming was identical-shape but role-specific). Per ADR 015, every recommendation in §4–§6 carries explicit value-vs-hypothesis classification.

**Provider × persona assignment** (mirroring the discover phase's role-shaping pattern):
- **claude / opus-4-7 → backend-architect** (architectural reasoning lens for Q1 fingerprint + Q2 storage shape)
- **codex / gpt-5 → code-reviewer** (code-rigor lens for Q4 friction + Q5 --review-only)
- **gemini / 2.0-flash-thinking → security-auditor** (compliance/audit lens for Q3 SARIF — gemini's strongest angle from discover §3)

**On dispatch path:** this round used direct CLI dispatch (`claude -p` / `codex exec` / `gemini -p`) rather than `/octo:define` or `/octo:debate`. Rationale: `/octo:define` is gemini-only synthesizer (validated in `lib/heuristics.sh:186`), violating ADR 014 multi-vendor requirement; `/octo:debate` (`grapple`) hit a `codex-review` agent compatibility bug at Round 2. The direct-dispatch path is the documented Windows fallback per `docs/octopus-patches/` and was validated for the discover phase the prior day. Full audit trail in §8.

---

## §1 Convergence — where all three vendors+personas agree

The strongest signal from this define round: **all three personas independently converge on the encoding/storage layer despite very different priorities** (architecture / code-quality / audit).

**Convergent specific claims:**

1. **SARIF 2.1.0 is the manifest format.** All three artifacts hard-recommend SARIF over custom JSON. Cited reasons: free Vanta/Drata/Wiz ingest (gemini cross-stream from discover), GitHub Code Scanning native upload (claude), `partialFingerprints` purpose-built for fingerprint stability (claude+codex+gemini all reach this), `suppressions[].kind` natively models disposition state (claude), avoiding "we'll figure out the schema later" anti-pattern (claude+codex). **Zero dissent.**

2. **Fingerprints must include AST/structural component, not just line numbers.** All three reject pure line-number hashing as failure-prone. Claude calls it "destroys recurrence detection on every unrelated edit." Gemini calls it a "security anti-pattern" leading to "fingerprint drift." Codex includes line-range in instance ID only, not in durable fingerprint. The structural component varies (AST node signature / surrounding symbol / rule_id + normalized message), but the principle is identical.

3. **Two-tier fingerprint scheme.** Claude and codex both propose two-tier explicitly (`primary + secondary` / `finding_fingerprint + finding_instance_id`). Gemini's "logical fingerprint" is single-tier but compatible with two-tier extension. The two-tier shape is the convergent pattern; the third-tier (instance ID for exact occurrence) is codex's distinct contribution but doesn't conflict with claude's secondary-as-degraded-fallback.

4. **`--review-only` applies disposition logic at logging-only level, NOT skipped.** All three agree disposition pipeline runs (fingerprint + lookup + would-be-action), output is recorded, but no merge gating. All three cite telemetry continuity / observation-data accumulation as the reason. Codex frames it as "second weaker data path" risk; claude as "ship blind, hope it works"; gemini as "security visibility must not be toggled off."

5. **Mandatory structured rationale, not free-text-only.** All three require dismissal rationales to follow a structured shape. Codex enforces via parser; gemini integrates with CODEOWNERS for shepherd approval; claude enforces via CLI regex gate with discrete categories (`false_positive` / `accepted_risk` / `wont_fix` / `duplicate_of`).

6. **Q1 fingerprint stability is `[hypothesis]`, not `[value]`.** Codex predicts ≥70% match rate for repeated P0/P1 (falsifier <60%). Claude doesn't bind a number but acknowledges the predictive nature. Gemini classifies as `[value]` but the underlying claim ("AST-normalized hash binds to logic, not coordinates") is empirically testable. **The synthesis carries this forward as `[hypothesis]` per claude+codex.**

---

## §2 Divergence — three distinct positions

The most actionable contribution of the multi-vendor pass: **three irreducibly different positions on Q2 and Q4**, each defensible from its persona's value system.

### Q2 — Where disposition state physically lives

| Persona | Recommendation | Driving value |
|---|---|---|
| **claude / backend-architect** | `.konsensu/dispositions.yml` repo-checked (canonical) + sticky comment (UI) | Durability + v2-readiness per synthesis §5.1 hard constraint |
| **codex / code-reviewer** | `runs/<run-id>/dispositions.json` (canonical) + sticky comment (UI), **NO repo-checked file in v1** | v1 implementation speed + GitHub-native workflow + no-daemon |
| **gemini / security-auditor** | `.konsensu/dispositions.json` repo-checked + sticky comment (UI) | "If it isn't in git, it didn't happen" — audit durability |

**Resolution shape:** claude+gemini agree on repo-checked (2-of-3); codex dissents. The synthesis adopts repo-checked because synthesis §5.1 explicitly requires v2-ready abstractions in v1, and codex's run-artifact-only approach forces an irreversible migration to file-backed at v2. The remaining sub-disagreement (YAML vs JSON) is minor and resolved by claude's argument: YAML for human-edited `.konsensu/dispositions.{yml|json}` (better diff UX, comments allowed), JSON for `runs/<run-id>/*.json` telemetry (machine-only).

### Q4 — Friction guardrail mechanism

| Persona | Recommendation | Driving value |
|---|---|---|
| **claude / backend-architect** | Structured rationale (gated) + Meta-Review (observation-only post-merge sampling) + LLM grader deferred to v1.1 | Instrumented control with telemetry-driven escalation path |
| **codex / code-reviewer** | LLM grader signal-only (`substantive`/`vague`/`evasive`/`mismatched`) + structured rationale required, no merge block | Velocity preservation + ADR 011 caution about LLM judgments |
| **gemini / security-auditor** | **Mandatory Meta-Review** (human Security Shepherd) for P0/P1 dismissals + CODEOWNERS-enforced + LLM as signal only | Audit resistance to Value-Hacking; "Legal cover requires human peer review" |

**This is the sharpest divergence in the round.** Three vendors, three distinct mechanism shapes:
- codex = velocity (no human gate; LLM signals quality but doesn't block)
- gemini = audit (mandatory human gate via CODEOWNERS for P0/P1)
- claude = instrumented escalation (observation-only in v1; gate only triggered if telemetry warrants in v1.1)

**Resolution shape:** claude's middle path is the synthesis-recommended position because:
- It honors gemini's Value-Hacking concern (Meta-Review exists, just runs post-merge sampled)
- It honors codex's velocity concern (no synchronous PR-time block)
- It honors ADR 015 testability rule (claude's classification carries falsification thresholds: dismissal-rate <60% sustained 14d, Meta-Review thin-rate <25% across 3 samples)
- It pre-commits to v1.1 escalation criteria, so gemini's hard-gate position is the predetermined upgrade path if v1 telemetry falsifies the lighter-touch hypothesis

This is **not consensus by averaging** — it's adopting the position that *contains the disagreement as instrumented branch points*. Gemini's hard-gate becomes the v1.1 fallback; codex's pure-velocity becomes the v1.1 hold position if telemetry stays clean.

### Q5 — Disposition violation in `--review-only` mode (sub-divergence)

claude and codex propose pure logging-only ("apply, mark `review_only: true`, don't write to canonical store"). Gemini adds **disposition violation detection** — when previously-disposed code reappears, log this as a "disposition drift" event even in review-only mode. This is gemini's distinct contribution and doesn't conflict with the other two; it's an additional telemetry event class. Synthesis adopts it.

### Q3 — Manifest vs disposition store separation (subtle but matters)

claude is the only artifact that explicitly separates SARIF (outward, compliance-facing) from the konsensu-internal disposition store (inward, YAML). Codex implicitly does the same (SARIF canonical + JSON convenience mirror). Gemini doesn't explicitly distinguish but doesn't conflict — gemini's "compliance-first audit loop" framing assumes both purposes from the SARIF artifact. Claude's explicit separation is adopted as the synthesis position because trying to use SARIF as the disposition store creates verbosity-versus-flexibility friction (~200 spec pages, machine-oriented format) that no internal tooling needs.

---

## §3 What each vendor+persona brought distinctly

Per ADR 014, value of the multi-vendor pass is in *non-overlapping* contributions.

### claude / opus-4-7 / backend-architect — distinctive

- **Explicit format separation** — SARIF outward, YAML inward, with reasoning ("SARIF too verbose for disposition store; YAML too informal for compliance ingest"). The other two artifacts conflate this.
- **Concrete tool selection** — tree-sitter for AST, with explicit fallback ladder (tree-sitter where supported → symbol-name regex elsewhere → no-AST fallback). Implementable, not aspirational.
- **Two-tier fingerprint with graceful degradation** — primary match = "same finding," primary miss + secondary match = "likely-same, flag for human confirmation," both miss = "new." The match logic itself is a contribution.
- **Falsification thresholds with numbers** — Q4 dismissal rate <60% sustained 14d, Meta-Review thin-rate <25% across 3 samples. Operationalizable.
- **Observation-only Meta-Review pattern with deferred LLM grader** — explicit v1/v1.1/v2 boundary and gating criterion ("LLM grader ships in v1.1 only if v1 telemetry falsifies the structured-rationale-alone hypothesis").
- **Q1 enables Q3 cheaply** — single-sentence insight that SARIF's `partialFingerprints` natively supports two-tier without invention.

### codex / gpt-5 / code-reviewer — distinctive

- **Two-key fingerprint design** — `finding_fingerprint` (durable identity) + `finding_instance_id` (exact occurrence with line/PR/run). The second key isn't in the other artifacts; it solves the "report this occurrence specifically while preserving recurrence identity" problem.
- **`rationale_quality` taxonomy** — four explicit categories (`substantive`/`vague`/`evasive`/`mismatched`). Codex is the only artifact giving the LLM grader output a discrete schema rather than a numeric score.
- **CI-artifact-vs-committed split** — explicit recommendation that `runs/<run-id>/*.json` is CI artifact by default, committed only for ADR evidence bundles. Operational nuance the other two miss.
- **Free-first hard rule for Q4** — "disable rather than spend money; Q4 must not break the free-first contract." Most explicit application of ADR 002+007 to a concrete decision.
- **Open dependency: file-rename handling** — flagged that recurrence identity across renames requires git-history logic and should be deferred to v2. Other artifacts don't address this edge case.

### gemini / 2.0-flash-thinking / security-auditor — distinctive

- **"Disposition violation" as a distinct event class** — when disposed code reappears (same fingerprint, but disposition expired or context shifted), this is logged as drift. Other artifacts don't have this category.
- **CODEOWNERS integration** — concrete mechanism: route changes to `.konsensu/dispositions.{yml|json}` through CODEOWNERS to require security-team approval. Implementable today on GitHub without new tooling.
- **Three-stage rollout (V1 instrumentation → V1.5 frictionless → V2 hard gating)** — gemini's sequencing is finer-grained than the v1/v1.1/v2 boundary the other two use.
- **SARIF `baselineState` recommendation** — flags that the `baselineState` field (new vs existing) should be mandatory for konsensu, not optional.
- **Equifax/Vanta/Drata/SonarQube pipeline framing** — gemini grounds the SARIF choice in "fits into existing supply-chain security ecosystem" with concrete tools the project would integrate with.
- **"If it isn't in git, it didn't happen"** — quotable framing for the audit-durability argument that the other two artifacts express more abstractly.

---

## §4 The shape that survives all three critiques

Triangulating §1 convergence + §2 divergence resolutions + §3 distinct contributions:

```
ADR 016 final shape (define-resolved C+)
═════════════════════════════════════════

Q1 fingerprint scheme:
  • Two-tier: finding_fingerprint (durable) + finding_instance_id (exact)
  • finding_fingerprint inputs: severity + category/rule_id + normalized_file_path
                              + ast_node_signature (tree-sitter where available;
                                fallback: surrounding-symbol-name regex)
  • finding_instance_id inputs: finding_fingerprint + start_line + end_line
                              + provider + run_id
  • SARIF mapping: primary → partialFingerprints["konsensu/v1"]
                  secondary → partialFingerprints["konsensu/v1-symbol"]
  • Match logic: primary-match = "same"; primary-miss + secondary-match
                = "likely-same, flag for confirmation"; both-miss = "new"

Q2 disposition state:
  • Canonical: .konsensu/dispositions.yml (repo-checked, append-only,
              later-wins on duplicate fingerprints, compaction tooling)
  • UI surface: GitHub sticky comment, rendered from YAML
  • Per-run telemetry: runs/<run-id>/dispositions.json (CI artifact;
                       NOT canonical, NOT committed by default)
  • Schema: structured records with finding_fingerprint, state, rationale,
            decided_by, decided_at, decided_in_pr, expires_at, review_only flag

Q3 manifest:
  • SARIF 2.1.0 outward (compliance-facing artifact, GitHub Code Scanning
                          upload, Vanta/Drata/Wiz ingest)
  • Custom YAML inward (.konsensu/dispositions.yml — internal disposition store)
  • SARIF properties.konsensu extension: finding_fingerprint,
    disposition_state, disposition_rationale, expires_at, owner, review_only,
    rationale_quality (when grader runs)
  • SARIF baselineState: mandatory (per gemini)
  • SARIF version pinned to 2.1.0 (broadest tooling); 2.2 upgrade tracked

Q4 friction guardrail:
  • v1 (gated): structured rationale required; CLI rejects free-text-only.
                Categories: false_positive | accepted_risk | wont_fix
                          | duplicate_of
  • v1 (observation-only): Meta-Review post-merge sampling (100% of P0
                            dismissals, 20% sample of P1 dismissals).
                            Different vendor lineage per ADR 014.
                            Output: runs/meta-review/*.json (no gating).
  • v1.1 (deferred, gated by telemetry): LLM grader synchronous PR-time
                                          IF v1 falsifies the lighter-touch
                                          hypothesis (see Q4 falsifier)
  • v2 (deferred, separate ADR): Mandatory two-reviewer dismissal on P0
                                  IF v1.1 still falsifies

Q5 --review-only flag:
  • Applies disposition contract at logging-only level
  • Full pipeline runs: fingerprint, lookup, would-be-action recorded
  • Sticky comment posted with [REVIEW-ONLY] banner
  • SARIF emitted; YAML write SKIPPED (no canonical-state mutation)
  • Disposition violation events ARE logged (gemini contribution): when
    previously-disposed code reappears, marked as drift event in SARIF
    properties + sticky banner section
  • Meta-Review sample IGNORES --review-only runs (review_only: true tag)
```

This shape resolves all 5 questions, honors all locked ADRs, encodes the v2-ready abstractions per synthesis §5.1, and contains gemini+codex's positions as instrumented branch points rather than rejecting them.

---

## §5 ADR 015 classification table

Self-application of ADR 015 to the shape above. Failing to do so makes ADR 016 itself an example of the pattern ADR 015 was written against (per discover synthesis §6).

| Component | Shape (per ADR 015) | Justification |
|---|---|---|
| Two-tier fingerprint scheme | **`[hypothesis]`** | Predicted: ≥70% of repeated P0/P1 findings share `finding_fingerprint` across PRs (codex's number; conservative). **Falsifier:** <60% match rate at 60d → fingerprint scheme broken; rebuild before relying on D₁. **Evidence:** SARIF `partialFingerprints` + manual audit of repeated P0/P1 sample. |
| Repo-checked `.konsensu/dispositions.yml` (canonical) | **`[value]`** | Prioritizes durability + v2-readiness + git-blame audit trail. Sacrifices v1 implementation cheapness (YAML parser, merge-conflict UX, sync logic). Trade acceptable per synthesis §5.1 hard constraint. Reversibility: high (config). |
| SARIF 2.1.0 outward / YAML inward | **`[value]`** | Prioritizes ecosystem leverage + compliance-readiness over schema flexibility. Sacrifices SARIF emitter complexity. Trade acceptable: cost paid once, value compounds with every future compliance/scanning integration. Reversibility: low (SARIF schema can evolve in-place). |
| Structured rationale gated (v1) | **`[value]`** | Prioritizes minimum-viable accountability over v1 implementation cheapness. Sacrifices "free-text dismissals" UX. Trade acceptable: regex-validation is cheap; structured data substrate is required for v1.1 grading. |
| Meta-Review observation-only (v1) | **`[hypothesis]`** | Predicted: structured rationales + post-merge Meta-Review keeps dismissal-rate <60% sustained, Meta-Review thin-rate <25% across 3 samples. **Falsifier:** either threshold breached → v1.1 escalates to LLM grader synchronous PR-time. **Evidence:** `runs/meta-review/*.json` aggregated weekly. |
| `rationale_quality` taxonomy (4 categories) | **`[hypothesis]`** | Predicted (codex): grader output discriminates dismissal quality classes well enough that ≥10% of dismissals get flagged as `vague`/`evasive`/`mismatched` during early rollout. **Falsifier:** <5% flagged AND manual audit finds obvious weak rationales unlabeled → grader is ineffective; redesign or escalate to Meta-Review. |
| `--review-only` logging-only with violation detection | **`[value]`** | Prioritizes adoption-path observability + telemetry continuity over implementation simplicity. Sacrifices: extra code paths for `[REVIEW-ONLY]` banner everywhere. Trade acceptable: alternative (skip entirely) creates "ship blind, hope it works" failure mode. |
| ADR 016 itself (the meta-policy) | **`[hybrid]`** | The decision *to enforce P0/P1 disposition contract* is `[value]` (per discover §6). The mechanism choices above are mixed value/hypothesis. Self-falsification: if at 12 months **none** of the three measured dimensions (recurrence rate, fingerprint match rate, friction satisfaction) shows the predicted direction, ADR 016 supersedes itself with a value-only stance acknowledging that enforced governance was wrong at this stage. |

---

## §6 Implementation sequencing recommendation

**v1 (ships, enforced from day 1):**
- P0/P1-only disposition contract scope (per discover §6 [value])
- Two-tier finding fingerprint (`finding_fingerprint` + `finding_instance_id`)
- `.konsensu/dispositions.yml` canonical store + sticky comment UI
- SARIF 2.1.0 emission with konsensu extension properties + GitHub Code Scanning upload
- Structured rationale gated (CLI rejects free-text-only)
- `--review-only` logging-only mode with disposition violation detection
- 30d default TTL, 90d max TTL

**v1 (ships, observation-only per synthesis §5):**
- Meta-Review post-merge sampling (100% P0 dismissals, 20% P1 sample)
- Recurrence-fingerprint registry (records on every finding, no gating)
- `runs/meta-review/*.json` weekly aggregation telemetry

**v1.1 (deferred, gated by v1 telemetry; trigger criteria pre-committed):**
- LLM grader synchronous PR-time **IF** Q4 falsifier breached (dismissal-rate >60% sustained 14d OR Meta-Review thin-rate >25% across 3 samples)
- AST parser expansion beyond tree-sitter's grammar set
- File-rename-aware fingerprint matching (codex's flagged open dep)

**v2 (deferred, separate ADR; trigger criteria pre-committed):**
- (D₁) Recurrence-trigger gating **IF** v1 fingerprint match rate ≥80% at 60d AND recurrence-debt label fires for ≥3 finding-classes in 90d
- (D₃) Cross-vendor severity floor gating **IF** observation data shows ≥30% of single-vendor P0/P1 drops below floor on cross-vendor check
- Mandatory two-reviewer dismissal on P0 **IF** v1.1 still falsifies
- Storage-backing migration to a different format (only if YAML proves operationally insufficient — currently no evidence it will)

This sequencing applies the **observation-only-first pattern** explicitly: instrument cheaply in v1, gather data, escalate to gating only when the data warrants. Per ADR 015, this is testability discipline applied to rollout itself.

---

## §7 Open dependencies (bounce back to user choice)

The vendors flagged the following as user-decision-required, not vendor-resolvable. These should be settled in the ADR 016 *Decision* section:

1. **AST parser choice (Q1):** tree-sitter now (one binary, ~40 grammars, build dep) vs symbol-name-only fingerprint in v1 with AST upgrade in v1.1. Synthesis recommends tree-sitter, but the build-dependency cost is real for a docs-first repo.
2. **`runs/<run-id>/dispositions.json` storage policy (Q2):** CI artifact only, committed by default, or hybrid (CI default + committed for ADR evidence bundles)? Synthesis recommends CI-only with explicit-commit for evidence bundles.
3. **Merge-conflict UX on `.konsensu/dispositions.yml` (Q2):** enforce `konsensu disposition compact` in CI, or leave manual? Synthesis defers to operational preference; mechanism supports both.
4. **Meta-Review sample rate (Q4):** synthesis recommends 100% of P0 dismissals + 20% of P1. User can tune; the falsifier thresholds change with sample rate.
5. **LLM grader `kuroboto_zero_cost` behavior (Q4):** if free-tier provider unavailable, disable grader vs hold for next free-tier window? Synthesis adopts codex's "disable rather than spend" rule for free-first compliance.
6. **Sticky comment posting in `--review-only` (Q5):** post by default vs explicit-flag-only. Synthesis recommends explicit-flag to avoid PR noise; codex+claude agree.
7. **CODEOWNERS Security Shepherd roster (Q4 / v2 trigger):** if v1 telemetry escalates to v1.1+ requiring shepherd review, who is on the list? Defer to v2 ADR.
8. **SARIF version pinning (Q3):** 2.1.0 (broadest tooling) vs 2.2 (more expressive). Synthesis adopts 2.1.0; tracks 2.2.

---

## §8 Audit trail (per ADR 014)

This synthesis was generated 2026-05-04 by composing three single-vendor + single-persona artifacts produced in parallel via direct CLI dispatch from the operator's interactive Claude Code session. The exact commands run:

- **claude artifact:** `env -u CLAUDECODE -u AI_AGENT claude -p < prompt-claude-fixed.md > docs/archive/2026-05/2026-05-04-disposition-define-claude-v0.md` (the `-fixed` variant included an explicit "no tools, text-only output" instruction after the initial dispatch had claude attempt to call a Write tool — see §8a)
- **codex artifact:** `codex exec --ephemeral --ignore-user-config --skip-git-repo-check -o <output> - < prompt-codex.md`
- **gemini artifact:** `gemini --skip-trust -p - < prompt-gemini.md > <output>`

Each prompt was structured as: persona-priming (extracted from `~/.claude/plugins/marketplaces/nyldn-plugins/agents/personas/<persona>.md` with frontmatter stripped) + shared-task content (Q1-Q5 + ADR 015 classification requirement + 3 closing sections + ADR constraints + DO-NOT-read rule for the the reviewer external review).

### §8a — Why direct dispatch instead of `/octo:define` or `/octo:debate`

Per memory file `feedback_octo_workflow_vs_konsensu_runtime.md`, dev work on konsensu should normally use octo properly. The deviation here is justified and documented:

1. **`/octo:define` attempted first** — produced gemini-only output across 4 separate runs (3 grouped by question + 1 full). Validated in source: `lib/heuristics.sh:186` and `lib/parallel.sh:337` hardcode gemini as synthesizer. Single-vendor output violates ADR 014 multi-vendor requirement; cannot be used as ADR 016 evidence.
2. **`/octo:debate` (`grapple` subcommand) attempted second** — Round 1 (proposals from codex+gemini) completed, but Round 2 (cross-critique) failed with `codex-review` agent error: "Specify --uncommitted, --base, --commit, or provide custom review instructions." This is a known incompatibility between octo v9.30.0's `lib/debate.sh:186,265` and current codex CLI (which requires explicit flags for the `review` subcommand).
3. **Direct CLI dispatch** is the documented Windows fallback per existing memory `reference_direct_dispatch_multi_vendor_path.md` and the discover synthesis §8 audit trail. The pattern is: each vendor receives identical-shape prompt with persona priming; outputs are saved to `docs/research/2026-05-04-disposition-define-{provider}-v0.md` independently; this synthesis composes them.

Memory updated to reflect the `/octo:debate` codex-review breakage so future runs can route around it.

### §8b — Per ADR 014 verification rules

- **N≥3 independent provider artifacts:** ✓ (claude + codex + gemini)
- **Distinct lineages:** ✓ (anthropic / openai / google — all Western, but lineage-distinct; an Eastern-lineage round (DeepSeek / Qwen via OpenCode) would further strengthen the disagreement signal in a future round)
- **Disagreement noted explicitly:** ✓ (§2 documents Q2 and Q4 divergence with persona-by-persona positions and value-conflict drivers)
- **Synthesis is composite, not single-vendor:** ✓ (this document, distinct from the upstream artifacts)
- **Persona-priming was identical-shape:** ✓ (each prompt = persona file (frontmatter stripped) + shared task content; no per-vendor task customization beyond the persona role)

Per ADR 014 verification rules, this synthesis is now eligible to inform ADR 016 final text. Per ADR 015, ADR 016's Decision section must perform inline hypothesis-vs-value classification per §5 above; failure to do so makes ADR 016 itself an example of the pattern ADR 015 was written against.

### §8c — Independent provider artifacts

- `docs/archive/2026-05/2026-05-04-disposition-define-claude-v0.md` — backend-architect lens; tree-sitter+two-tier+SARIF+observation-only-Meta-Review
- `docs/archive/2026-05/2026-05-04-disposition-define-codex-v0.md` — code-reviewer lens; two-key fingerprint+hybrid-storage+LLM-grader-signal-only
- `docs/archive/2026-05/2026-05-04-disposition-define-gemini-v0.md` — security-auditor lens; logical-fingerprint+repo-checked-canonical+mandatory-Meta-Review+CODEOWNERS

### §8d — Material NOT used as input to this synthesis

Per the dispatch instructions and ADR 014 verification rules, the following material was **deliberately excluded** as input to the vendor artifacts and to this synthesis:

- `docs/archive/2026-05/2026-05-04-external-review-external-review.md` — external review by an external reviewer is **post-synthesis sanity check**, not input. Reading it during define would be priming and invalidate ADR 014 verification. The the reviewer review can be cross-referenced *after* this synthesis lands as a separate sanity-check pass.
- The 4 wrong-shape `/octo:define` runs (gemini-only synthesis at `~/.claude-octopus/results/grasp-consensus-*.md`) are **not** treated as ADR 014 evidence; they are session telemetry only, archived in `/c/tmp/konsensu-define-2026-05-04/` for audit.
