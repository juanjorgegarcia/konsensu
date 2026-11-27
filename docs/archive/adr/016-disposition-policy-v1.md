# ADR 016: Disposition policy v1 — per-finding contract (C+ shape)

**Status:** Accepted
**Date:** 2026-05-04
**Scope qualification:** This ADR governs **konsensu's per-finding disposition contract for v1**: how findings emitted by the multi-vendor review pipeline are accepted, dismissed, deferred, and tracked across PRs. It applies only to **P0/P1 severity** findings (P2/P3 stay convention-only). It applies regardless of `--review-only` flag (mode-shape per Decision 5). It establishes the contract; it does NOT specify the implementation file layout, build tooling, or deployment surface (those are spec-level concerns deferred to a follow-up implementation spec).
**Authority:** This ADR consumes [ADR 017](017-accountability-primitives-first-class.md) (accountability primitives are first-class) as authorizing principle. Cross-references throughout.

## Context

konsensu's multi-vendor review pipeline finds **+444% unique P0/P1 findings vs Anthropic-only baseline** (Spec R H1, ADR 001). Without a disposition policy, that volume creates two failure modes:

1. **Dev fatigue → Value-Hacking.** Same findings reappear in every PR (no recurrence memory); developers mark everything `dispute-with-rationale: false-positive` to unblock merge. The system optimizes toward dismissal; signal collapses (gemini cross-stream §2 in `docs/research/2026-05-04-disposition-discover-synthesis-v0.md`).
2. **No audit trail.** Dismissals lack rationale, owner, expiry, fingerprint. Six months later, a fresh reviewer re-investigates the same finding from scratch. Audit-trail-as-process-debt accumulates.

The discover phase (2026-05-04, multi-vendor: claude/codex/gemini directly dispatched per ADR 009) converged on a **C+ shape** (per-finding disposition contract + mandatory rationale + finding fingerprint + TTL + recurrence trigger as observation-only + cross-vendor severity floor as observation-only + Disposition Manifest emit). Documented in `docs/research/2026-05-04-disposition-discover-synthesis-v0.md` §4 and §6.

The define phase (2026-05-04, multi-vendor: claude/backend-architect + codex/code-reviewer + gemini/security-auditor directly dispatched, synthesized in `docs/research/2026-05-04-disposition-define-synthesis-v0.md`) resolved 5 open questions from discover §7 with explicit ADR 015 classification per answer.

The 2026-05-04 an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) provided strategic context (H1/H2/H3) consumed via the post-define audit (`docs/archive/2026-05/2026-05-04-adr-audit-pre-016.md`) which clarified ADRs 002/004/006 and authorized ADR 017 before this ADR drafts.

## Decision

konsensu's v1 disposition policy is the **C+ shape** with five resolved sub-decisions below. Each sub-decision is classified per ADR 015. The decisions are designed to **compose into a coherent system**, not stand independently — interaction effects are flagged.

### Meta-decision: enforced multi-vendor governance for P0/P1 findings

konsensu chooses **enforced multi-vendor governance** over advisory-only multi-vendor review for P0/P1 severity findings. P2/P3 stay convention-only.

**Classification:** `[value]` — methodological choice about what konsensu *is* per ADR 014's evidence trust gate framing. Reversibility: high (config). Sacrifices "advisory-only purist" stance for "governance with guardrails." Trade acceptable per ADR 006 dual-axis trust framing (precision-axis loss of advisory-only is real because dismissed findings recur).

**Cites:** ADR 014 (evidence trust gate), ADR 006 (dual-axis trust), ADR 017 primitive #1 (audit trail mandatory).

---

### Decision 1: Finding fingerprint scheme — two-tier durable + instance

**Recommended answer (adopted from define synthesis §4):**

```
finding_fingerprint  = sha256(severity || category/rule_id || normalized_file_path
                              || ast_node_signature)
finding_instance_id  = sha256(finding_fingerprint || start_line || end_line
                              || provider || run_id)
```

Where:
- `normalized_file_path` strips repo-root prefix; lowercases on case-insensitive filesystems.
- `ast_node_signature` is best-effort: `tree-sitter` parse where supported (top-N languages); fallback to `surrounding_symbol_name` (regex-recoverable enclosing function/class) for unsupported languages; fallback to `normalized_file_path + category + message_signature` if no structure available.
- `finding_instance_id` carries line range for exact occurrence reporting; `finding_fingerprint` does NOT carry line numbers (line drift on unrelated edits would destroy recurrence detection).

**Match logic:**
- `finding_fingerprint` match across PRs = "same finding"; honor existing disposition.
- `finding_fingerprint` miss + `finding_instance_id` match = "likely-same finding"; flag for human confirmation.
- Both miss = "new finding."

**Classification:** `[hypothesis]`.
- **Predicted observation:** ≥70% of manually identified repeated P0/P1 findings share the same `finding_fingerprint` across PRs (codex's threshold; conservative).
- **Falsification criterion:** <60% match rate at 60 days post-rollout → fingerprint scheme is too brittle to support v2 D₁ recurrence gating; rebuild before relying on it.
- **Evidence pointer:** SARIF `partialFingerprints` field aggregated from `runs/<run-id>/results.sarif` + manual audit set of repeated P0/P1 findings during ADR 016 rollout.

**Cites:** ADR 017 primitive #6 (finding fingerprints first-class), ADR 015 (hypothesis classification mandatory).

---

### Decision 2: Disposition state physical location — repo-checked YAML canonical

**Recommended answer (adopted from define synthesis §4):**

- **Canonical store:** `.konsensu/dispositions.yml` repo-checked, append-only, later-wins on duplicate fingerprints, with `konsensu disposition compact` tooling.
- **UI surface:** GitHub sticky comment, rendered from YAML (sticky comment is NOT canonical; reading-only).
- **Per-run telemetry:** `runs/<run-id>/dispositions.json` (CI artifact by default; NOT committed unless explicitly flagged for ADR evidence bundles).

**Disposition record schema (illustrative):**

```yaml
- finding_fingerprint: "sha256:abc123..."
  finding_instance_id: "sha256:def456..."  # most-recent observation
  state: dismissed   # accepted | dismissed | deferred | fixed
  rationale: "false_positive: input validated upstream in middleware.ts:42"
  decided_by: "@juangarcia"
  decided_at: "2026-05-04T14:22:00Z"
  decided_in_pr: 23
  expires_at: "2026-08-04T14:22:00Z"   # 30d default for `deferred`; null = permanent for other states
  review_only: false   # see Decision 5
  rationale_quality: null   # populated by v1.1 LLM grader if/when activated
```

**Classification:** `[value]`.
- **Values protected:** durability across PR archival, git-blame audit trail, v2-readiness per discover synthesis §5.1.
- **Sacrificed:** v1 implementation cheapness (YAML parser, merge-conflict UX, sticky↔file sync logic, `konsensu disposition compact` tooling).
- **Trade acceptable:** sticky-only or run-artifact-only forces v2 migration that breaks contract; YAML never needs replacement when v2 ledger features (D₂) are added — they extend the same record schema.
- **Reversibility cost:** moderate — switching canonical store later requires data migration, but record schema is preserved.

**Cites:** ADR 017 primitive #1 (audit trail) + primitive #5 (disposition manifest), ADR 003 (no daemon — file-backed state, no IPC), ADR 014 (konsensu owns evidence).

---

### Decision 3: Manifest schema — SARIF 2.1.0 outward, YAML inward

**Recommended answer (adopted from define synthesis §4, with claude's explicit format separation):**

- **Outward (compliance-facing):** SARIF 2.1.0 emitted at `runs/<run-id>/results.sarif`. Includes `partialFingerprints` for Decision 1, `suppressions[].kind` for Decision 2 state, `properties.konsensu` extension for konsensu-specific governance fields (rationale, decided_by, expires_at, review_only flag, rationale_quality when populated). `baselineState` mandatory (gemini's recommendation).
- **Inward (konsensu-internal):** YAML store from Decision 2. Internal disposition state lives here; SARIF is the interchange format for external consumers.

**Two formats, two purposes** — do NOT unify. SARIF is too verbose for the disposition store; YAML is too informal for compliance ingest. Translation layer is one extra step paid once.

**SARIF version pinning:** **2.1.0** (broadest tooling — GitHub Code Scanning, Vanta, Drata, Wiz, SonarQube). 2.2 upgrade tracked when GitHub Code Scanning adopts.

**Classification:** `[value]`.
- **Values protected:** ecosystem leverage (free Vanta/Drata/Wiz/GitHub-Security-tab ingest), compliance-readiness, schema stability for downstream tooling.
- **Sacrificed:** schema flexibility (SARIF spec is ~200 pages; emission cost real).
- **Trade acceptable:** cost paid once (SARIF emitter); value compounds with every future compliance/scanning integration. Custom-only schema is the "we'll figure it out later" anti-pattern (synthesis §4).
- **Reversibility cost:** low — SARIF schema can evolve in-place (extension fields under `properties`); konsensu doesn't lock to a specific SARIF version semantics.

**Cites:** ADR 017 primitive #1 (audit trail must be reconstructable from artifacts) + primitive #5 (disposition manifest as canonical interchange), ADR 014 (compliance ingest is part of evidence trust gate), forthcoming spec for SARIF emitter implementation.

---

### Decision 4: Friction guardrail — structured rationale gated + Meta-Review observation-only

**Recommended answer (adopted from define synthesis §4 — claude's middle path):**

**v1 (gated from day 1):** structured rationale required. CLI rejects free-text-only dismissals. Categories:
- `false_positive: <one-line reason>`
- `accepted_risk: <link to risk register or rationale>`
- `wont_fix: <reason>`
- `duplicate_of: <fingerprint or PR#>`

**v1 (observation-only):** **Meta-Review** runs post-merge on a sample (100% of P0 dismissals, 20% sample of P1 dismissals). Each sampled disposition is re-reviewed by a *different* vendor lineage (per ADR 014 multi-vendor with disagreement noted) with one question: "Is this dismissal rationale defensible?" Output: `runs/meta-review/*.json` aggregated weekly. **No gating; observation only.**

**v1.1 (deferred, gated by v1 telemetry — trigger criteria pre-committed):**
- LLM grader synchronous PR-time **IF** Q4 falsifier breached (see below).
- Two-reviewer dismissal requirement on P0 **IF** v1.1 still falsifies.

**Why the middle path** (per define synthesis §2 resolution):
- Codex's pure-velocity (no human gate) is the **hold position** if v1 telemetry stays clean — pre-committed, not retroactively justified.
- Gemini's mandatory-Meta-Review (hard human gate) is the **fallback** if v1 telemetry falsifies — pre-committed, not retroactive.
- Claude's middle path **contains both extremes as instrumented branch points** based on real telemetry, not on rhetoric.

**Classification:** `[hypothesis]`.
- **Predicted observation:** structured rationales + post-merge sampled Meta-Review keeps dismissal rate stable (<60% sustained over any 14-day window) AND Meta-Review thin-rate (% of sampled dispositions deemed thin) trends to <25% across 3 consecutive weekly samples.
- **Falsification criterion:** EITHER threshold breached → v1.1 escalates as documented (LLM grader synchronous; if still falsifying, mandatory two-reviewer P0 in v2).
- **Evidence pointer:** `runs/meta-review/*.json` aggregated weekly into `docs/research/YYYY-MM-DD-disposition-telemetry.md`.

**Cites:** ADR 005 (3-round cap with manual escalation — Meta-Review rides on existing escalation surface), ADR 011 (self-validation prohibition — Meta-Review uses different vendor lineage to avoid LLM-judges-LLM bias), ADR 015 (hypothesis classification mandatory; v1.1 trigger pre-committed not retroactive), ADR 017 primitive #3 (escalation surface).

---

### Decision 5: Interaction with `--review-only` flag — logging-only with violation detection

**Recommended answer (adopted from define synthesis §4 — claude/codex base + gemini violation-detection extension):**

In `--review-only` mode, the disposition contract is **applied at logging-only level** (NOT skipped):

- Pipeline runs full: review → fingerprint → disposition lookup → would-be-action.
- **SARIF manifest IS emitted** with `properties.konsensu.review_only: true` flag.
- **YAML write is SKIPPED** (canonical store not mutated).
- **Sticky comment posted with `[REVIEW-ONLY]` banner** explaining the would-be-action without enforcing.
- **Disposition violation events ARE logged** (gemini contribution): when a previously-disposed code block reappears (same `finding_fingerprint`, but the disposition expired or context shifted), this is logged as `disposition_drift` event in SARIF properties. Even in review-only mode.
- **Meta-Review sample (Decision 4) IGNORES `--review-only` runs** — they're not real decisions. Tag with `review_only: true` from disposition record.

**Why logging-only, not skip:**
- Skipping creates a "second weaker data path" (codex contribution) — users adopting konsensu cannot see "if you turned governance on, X% of these would auto-dismiss."
- Telemetry continuity: `--review-only` runs are the cheapest pre-adoption observation data; skipping discards it.
- Per ADR 017 primitive #1: audit trail must survive advisory mode — accountability is not toggled off by a CLI flag.

**Classification:** `[value]`.
- **Values protected:** adoption-path observability, telemetry continuity, consistent evidence shape across modes.
- **Sacrificed:** extra code paths for `[REVIEW-ONLY]` banner and conditional YAML-write gates.
- **Trade acceptable:** the alternative (skip entirely) creates the "ship blind, hope it works" failure mode synthesis §5 warned against.
- **Reversibility cost:** low — YAML-write gate is a single conditional.

**Cites:** ADR 017 primitive #1 (audit trail must survive advisory mode), PR #14 (where `--review-only` was introduced), ADR 014 (evidence trust gate applies regardless of mode).

---

### Implementation sequencing (v1 / v1.1 / v2)

Adopted from define synthesis §6.

**v1 ships, enforced from day 1:**
- P0/P1-only disposition contract scope (per Meta-decision above).
- Two-tier finding fingerprint per Decision 1.
- `.konsensu/dispositions.yml` canonical + sticky comment UI per Decision 2.
- SARIF 2.1.0 emission with konsensu extension properties + GitHub Code Scanning upload per Decision 3.
- Structured rationale gated per Decision 4 (CLI rejects free-text-only).
- `--review-only` logging-only mode per Decision 5.
- 30d default TTL for `deferred`; 90d max TTL.

**v1 ships, observation-only per discover synthesis §5:**
- Meta-Review post-merge sampling per Decision 4 (100% P0, 20% P1).
- Recurrence-fingerprint registry (records on every finding, no gating).
- `runs/meta-review/*.json` weekly aggregation telemetry.

**v1.1 deferred, gated by v1 telemetry (trigger criteria pre-committed in Decision 4):**
- LLM grader synchronous PR-time IF Q4 falsifier breached.
- AST parser expansion beyond tree-sitter's grammar set (per Decision 1 open dep).
- File-rename-aware fingerprint matching.

**v2 deferred, separate ADR (trigger criteria pre-committed):**
- (D₁) Recurrence-trigger gating IF v1 fingerprint match rate ≥80% at 60d AND recurrence-debt label fires for ≥3 finding-classes in 90d.
- (D₃) Cross-vendor severity floor gating IF observation data shows ≥30% of single-vendor P0/P1 drops below floor on cross-vendor check.
- Mandatory two-reviewer dismissal on P0 IF v1.1 still falsifies.
- Storage-backing migration to alternative format (only if YAML proves operationally insufficient).

This sequencing applies the **observation-only-first pattern** explicitly: instrument cheaply in v1, gather data, escalate to gating only when the data warrants. Per ADR 015, this is testability discipline applied to rollout itself, not just to decision shape.

---

### Open dependencies (defaults adopted; user can supersede)

The synthesis §7 flagged 8 sub-decisions as user-decision-required. ADR 016 adopts the synthesis recommendations as v1 defaults. User can supersede any of these via follow-up ADR or inline configuration; defaults are not retroactively binding.

1. **AST parser:** **tree-sitter** (one binary, ~40 grammars). Symbol-name fallback for unsupported languages. Build dependency accepted in v1.
2. **`runs/<run-id>/dispositions.json` storage:** **CI artifact by default**, committed only for ADR evidence bundles.
3. **Merge-conflict UX on `.konsensu/dispositions.yml`:** **manual `konsensu disposition compact`** in v1. CI enforcement deferred to v1.1+ if conflicts become operational.
4. **Meta-Review sample rate:** **100% of P0 dismissals + 20% sample of P1 dismissals**. Tunable via config; falsifier thresholds in Decision 4 scale with sample rate.
5. **LLM grader `kuroboto_zero_cost` behavior:** **disable rather than spend money** when free-tier provider unavailable. Per ADR 002 free-first contract.
6. **Sticky comment in `--review-only`:** **explicit-flag-only** to avoid PR noise. CLI flag `--post-review-comment` to override.
7. **CODEOWNERS Security Shepherd roster:** **deferred to v2** (only relevant when v1.1+ escalation activates).
8. **SARIF version pinning:** **2.1.0** (broadest tooling); 2.2 upgrade tracked when GitHub Code Scanning supports.

---

## ADR 015 self-classification (the meta-policy)

ADR 016 is **[hybrid]**. The composition (per discover synthesis §6 self-classification, refined here):

| Component | Shape | Justification |
|---|---|---|
| Enforced governance for P0/P1 | `[value]` | Methodological stance per ADR 014. Reversibility: high. |
| P0/P1-only enforcement scope | `[value]` | Friction-vs-coverage trade. Reversibility: low (config). |
| Two-tier fingerprint scheme (Decision 1) | `[hypothesis]` | ≥70% match rate predicted; falsifier <60% at 60d. |
| Repo-checked YAML store (Decision 2) | `[value]` | Durability + v2-readiness over implementation cheapness. |
| SARIF 2.1.0 outward (Decision 3) | `[value]` | Ecosystem leverage over schema flexibility. |
| Structured rationale gated (Decision 4 v1) | `[value]` | Minimum-viable accountability. |
| Meta-Review observation-only (Decision 4 v1) | `[hypothesis]` | Dismissal-rate <60% + thin-rate <25% predicted; falsifier triggers v1.1 escalation. |
| `--review-only` logging-only (Decision 5) | `[value]` | Adoption-path observability. |

**Self-falsification trigger** (per claude §6.2 self-application rule from discover synthesis): at 12 months post-rollout, if **none** of the three measured hypothesis dimensions (fingerprint match rate, Meta-Review thin-rate, dismissal-rate stability) shows the predicted direction, ADR 016 is fully falsified and supersedes itself with a value-only stance acknowledging that enforced governance was wrong at this stage.

## Consequences

**Positive:**
- Multi-vendor finding flood now has structural management — no more re-flagging of dismissed findings every PR.
- v2-ready abstractions ship in v1 (per discover synthesis §5.1 hard constraint) — no breaking migration required when D₁/D₃ activate.
- Compliance-readiness from day 1 (SARIF + audit trail per ADR 017 primitive #1).
- Testability-by-design (Decision 1 + Decision 4 carry pre-committed falsifiers).
- Decisions are derived from authorizing principle (ADR 017) rather than ad-hoc, reducing drift risk.

**Negative:**
- Implementation surface non-trivial: tree-sitter integration, SARIF emitter, YAML parser/writer, sticky comment renderer, dispatch path documentation in `runs/<run-id>/`. ~50-70 person-hours estimated (codex Stream 7 in discover synthesis).
- Two formats (SARIF + YAML) is friction; "could we just use one" pressure will recur from future contributors.
- Meta-Review observation-only adds telemetry overhead (per-PR Meta-Review LLM calls); cost real even at $0 marginal (rate limits, latency).

**Neutral:**
- The Q1+Q2+Q3 encoding/storage decisions form the v1 critical path; Q4+Q5 layer on top with bounded new mechanism cost.
- Reversibility: most decisions are config/spec-level, not architecture-level. Re-doing later is feasible; design is not locking the project into a corner.

## Empirical citation

- 2026-05-04 — Discover synthesis (`docs/research/2026-05-04-disposition-discover-synthesis-v0.md`) — converged on C+ shape across claude/codex/gemini independently; §4 candidate shape and §6 recommendation are this ADR's primary evidence base.
- 2026-05-04 — Define synthesis (`docs/research/2026-05-04-disposition-define-synthesis-v0.md`) — resolved 5 open questions with explicit ADR 015 classification per answer; §4 surviving shape is the source of Decision 1-5 specifics.
- 2026-05-04 — an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) — H1 (dual-axis trust per ADR 006 update) + H2 (Proprietary Judge Moat per ADR 002 + ADR 004 clarifications) + H3 (Accountability primitives per ADR 017) provided strategic constraints. **NOT used as priming input** to the discover/define rounds (per ADR 014 verification rules); used as post-synthesis sanity-check authority for related ADR work.
- 2026-05-04 — Pre-ADR 016 audit (`docs/archive/2026-05/2026-05-04-adr-audit-pre-016.md`) — identified 3 ADRs requiring update (002/004/006) and 1 missing ADR (017) before this ADR could draft cleanly.
- Spec R H1 (`kuroboto/research/cross-model-review-study/results/delta-report.md`) — +444% unique P0/P1 cross-lineage uplift evidence motivating the disposition policy in the first place.

## Provenance attribution

- The **C+ shape** (per-finding contract + extensions) is **multi-vendor convergent** in discover synthesis — claude/codex/gemini independently arrived at the same shape; no single vendor or persona is its origin.
- The **Decision 4 middle path** (structured-rationale + Meta-Review observation-only + LLM grader deferred) is **claude/backend-architect contribution** in define synthesis §2 resolution — chosen over codex's pure-velocity (no human gate) and gemini's mandatory-meta-review (hard human gate) because it contains both as instrumented branch points.
- The **Decision 5 violation detection** (disposition drift events even in --review-only mode) is **gemini/security-auditor contribution** in define synthesis.
- The **format separation** (SARIF outward + YAML inward in Decision 3) is **claude/backend-architect contribution** in define synthesis.
- The **two-tier fingerprint with finding_instance_id** (Decision 1) is **codex/code-reviewer contribution** in define synthesis.
- Strategic constraints (H1/H2/H3 from the reviewer) consumed via ADRs 002/004/006 updates and ADR 017 — all **reformulated konsensu-side**; the reviewer's literal contribution was provocations (oracle/judge framing, moat challenge, engineer-civil analogy), not the specific decision shapes here.

## Relationship to other ADRs

- **ADR 001** (cross-vendor consensus as headline): preserved. ADR 016 is the disposition layer on top of the consensus mechanism — managing the volume the consensus produces.
- **ADR 002** (free-first as default tier; temporal scope clarified 2026-05-04): preserved. Decision 4 LLM grader explicitly disables when free-tier provider unavailable, honoring ADR 002 free-first contract.
- **ADR 003** (no daemon, thin CLI): preserved. All disposition state is file-backed; no daemon required.
- **ADR 004** (compose-don't-compete; scope clarified 2026-05-04): preserved + applied. Disposition policy is konsensu-distinct layer (not Octopus's territory) per ADR 004 §"Compose-don't-compete: scope clarification".
- **ADR 005** (3-round cap, manual escalation): preserved. Meta-Review (Decision 4 observation-only) does not add a 4th round; it runs post-merge and uses the existing GitHub-native escalation surface (sticky comment + label) when flagging.
- **ADR 006** (trust as reviewer-cost reduction; dual-axis refined 2026-05-04): preserved + applied. Decision 4 Meta-Review measures BOTH precision-axis (rationale quality) AND recall-axis indirectly (post-merge incident review captures recall failures).
- **ADR 010** (plateau halt): preserved. Disposition state is read by the loop's halt logic (a finding with valid disposition does not block proceeding to arbiter even with score plateau).
- **ADR 011** (self-validation prohibition): preserved. Meta-Review uses different vendor lineage to avoid LLM-judges-LLM-of-same-lineage bias.
- **ADR 012** (validate-fix must execute): preserved. Disposition `state: fixed` requires reproduction artifact per ADR 012; not just static review approval.
- **ADR 014** (Octopus context engine; konsensu evidence trust gate): preserved + applied. Disposition manifest IS the evidence trust gate's audit artifact for governance decisions.
- **ADR 015** (decisions reviewed for testability): self-applied above per §ADR 015 self-classification.
- **ADR 017** (accountability primitives are first-class): **authorizing principle**. Decision 1-5 each cite ADR 017 primitives explicitly. ADR 016 is the first concrete instantiation of ADR 017's design priority.

## Update history

### 2026-05-10 — Cluster-and-propose alignment from cross-vendor product-direction synthesis

**Trigger:** 2026-05-10 cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) — R-H4 (root-cause clustering: 4 VALIDATED + 7 NUANCED, 0 FALSIFIED — strongest direction-supporting verdict in the cohort) operationally validates the C+ shape's cluster-friendly semantics.

**Pre-update state:** ADR 016 Decision 1 introduced two-tier fingerprint (durable + instance) for cross-PR identity. Decision 4 introduced gated rationale + post-merge Meta-Review observation-only. The C+ shape is conceptually cluster-friendly but did not yet name "cluster" as a first-class concept.

**2026-05-10 evidence (operational, per ADR 011):**
R-H4 surfaced consistent cohort agreement that root-cause clustering of findings (grouping symptoms by underlying mechanism) is a high-leverage layer between raw multi-vendor output and disposition contracts. The synthesis flagged "suggest-don't-auto-merge" as the operational discipline — clusters propose merges to disposition records but do not bypass the structured-rationale gate. This is consistent with ADR 016 Decision 4's middle-path framing (structured rationale + observation-only Meta-Review) and Decision 5 (logging-only `--review-only`).

**Operationalization (no Decision text change required):**
- Decision 1 two-tier fingerprint scheme already accommodates cluster keys: `finding_fingerprint` groups findings with the same category + ast-signature; cluster suggestions can group findings by `finding_fingerprint` prefix matching without schema changes.
- Decision 4 Meta-Review can extend to "cluster-thin-rate" telemetry (alongside per-finding thin-rate) when cluster suggestions are activated. Tracked as a v1.1 implementation expansion; not a new ADR.
- Decision 5 `--review-only` logging-only mode handles cluster-suggestions without YAML mutation — same semantic as individual disposition logging.

**Verdict:** The C+ shape is forward-compatible with cluster-and-propose semantics. R-H4 validates the design direction without requiring Decision text changes; cluster suggestions are an implementation extension within the existing Decision surface.

**Stage 2 disposition:** the reviewer Stage 2 not held. User 2026-05-10: resolve solo. The 13-perspective cohort R-H4 verdict is the cross-validation surrogate.

**ADR 015 classification preserved as [hybrid].** No verdict shifts; the cluster-and-propose direction is an additional confirming signal for the Decision 4 [hypothesis] component (dismissal-rate stability + Meta-Review thin-rate predictions).
