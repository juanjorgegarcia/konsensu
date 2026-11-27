---
spec: devil-advocate-round
version: v1.0
status: design (locked 2026-05-12, no implementation yet)
date: 2026-05-12
references:
  - docs/specs/2026-05-12-convergence-as-signal-design.md
  - docs/specs/2026-05-12-modality-routing-design.md
  - docs/specs/2026-05-01-consensus-review-v1-design.md
  - docs/adr/006-trust-as-root-cause-framing.md
  - docs/adr/005-three-round-cap-manual-escalation.md
  - docs/adr/011-self-validation-prohibition.md
  - docs/adr/018-diagnostics-as-ip-instrumentation-first.md
  - docs/adr/020-fleet-preflight-and-structural-quorum.md
  - docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md
empirical_sources:
  - memory project_deliberation_spec_tracks_2026_05_12 — Spec B brainstorm
    decomposition (this spec); 4 open design questions captured
  - memory project_konsensu_v2_positioning_post_research — devil-advocate
    surfaces as a konsensu-distinct IP layer (cluster-and-propose +
    cross-vendor critique on shared-bias false consensus)
  - corpus/deliberator-records/v1/seed/batch-pr-28-v1.jsonl — 13-cluster
    record used for §4.4 token-budget back-of-envelope (16.6KB raw)
---

# Devil-advocate round design (v1.0)

## §0 Goal

Add an **opt-in** pipeline round, inserted between `review` and `arbiter`, in which each vendor (or a designated advocate — Q1 below) reads the other vendors' findings and emits substantive critique. Critique attaches to the aggregated clusters as **evidence**, not as a mechanical severity mutator; the arbiter weighs it alongside reasoning content. The principle inherits directly from Spec C: preprocessing layers produce evidence, not verdicts. The round's primary value is on `research-review` modality (Spec A) where shared training-data bias produces false consensus that autofix cannot catch. v1 is modality-blind in scope but motivated by that asymmetric payoff.

## §0.1 Amendment 2026-05-12 (post-lock)

**Reference:** ADR 021 §Update history 2026-05-12 — Deliberator independence + per-round firing. Read that entry first; this amendment records the downstream consequences for Spec B.

**Trigger:** Same late-session user feedback that drove the ADR 021 amendment: decoupling the deliberator from `--enable-autofix`, and shifting default firing to per-round in autofix mode. Devil-advocate timing inherits the same shape change.

---

### §0.1.1 Per-round timing is now the default for devil-advocate in autofix mode

Spec B's §1 Non-goals (locked 2026-05-12) stated: "No multi-round devil-advocate. Round-N critiques do not inform round-(N+1) critique generation in v1. Critique fires at most once per run." That non-goal is **amended**: the prohibition on multi-round remains (round-N critiques do NOT inform round-(N+1) critique prompt generation — that cross-round feedback loop is still M5+), but the firing frequency changes from "once per run" to **per-round in autofix mode; once at the single-round aggregate in review-only mode**.

In review-only mode (default per ADR 005 2026-05-11 amendment), there is only one review round; "per-round" collapses to "once" naturally — no behavioral change from the original spec in that mode.

In autofix mode (`--enable-autofix`), devil-advocate now fires after each round's `annotateConvergenceMetadata` call, before the per-round deliberator dispatch. Each round produces its own `runs/<id>/round-N-critique/critiques.jsonl` artifact (the path is already round-keyed per §5.4 — this is forward-compatible without schema migration; the §5.4 risk the drafting subagent surfaced about "once per run" framing vs per-round path was correct).

§3.2 Pipeline combinations table: replace "Devil-advocate fires **once per run**, after the final aggregate" with "Devil-advocate fires **per-round in autofix mode** (after each round's aggregate, before that round's deliberator); fires **once** in review-only mode (single-round aggregate, before deliberator)."

§3.3 Insertion point: the single `if (args.enableDevilAdvocate && preflightLineageCount >= 2)` conditional moves into the per-round loop body (not post-loop). In review-only mode, the loop body executes exactly once, so the behavior is identical.

§5.4 Critique artifact path: `round-N-critique/` is now a per-loop-iteration sibling of `round-N/`, not post-loop. The path scheme is unchanged (`round-N-critique/` keyed by round number); the "post-loop" framing in §5.4 is superseded. In autofix runs with K rounds, up to K `round-N-critique/` directories are produced.

---

### §0.1.2 CLI flag shape change: tri-state replaces boolean

`--enable-devil-advocate` (boolean, default off) is replaced by:

```
--devil-advocate-timing=<per-round|final-only|off>   (default: off)
```

**Migration:** `--enable-devil-advocate` is silently translated to `--devil-advocate-timing=per-round` for one release cycle, then deprecated. Callers passing `--enable-devil-advocate` get per-round behavior; callers who want the original once-per-run (post-loop, final-round-only) shape must explicitly pass `--devil-advocate-timing=final-only`.

**Rationale (Decision C):** User's framing — "default + opt-out ou vamos ter q criar um arq de config" — resolved as flag-based for v1 (avoid introducing a config file just for one new degree of freedom). If flag count grows beyond the current trio (`--enable-autofix`, `--devil-advocate-timing`, `--use-verdict-v2`), a `.konsensu/runtime.json` config file path is the planned §8 follow-up (see §0.1.4 below).

§4.1 Q1 lock note (Locked 2026-05-12): add — "Per-round firing in autofix mode is the default when devil-advocate is enabled; opt-out via `--devil-advocate-timing=final-only` reverts to once-per-run (post-loop) behavior."

§5.1 Files changed: `consensus-review.ts` arg-parsing row — replace "`--enable-devil-advocate` arg parsing" with "`--devil-advocate-timing` enum arg parsing; translate `--enable-devil-advocate` → `per-round` with deprecation warning."

---

### §0.1.3 Schema implication: `critique_summary?` is per-round

The `critique_summary?: CritiqueSummary` field on `AggregatedCluster` (§4.3, locked 2026-05-12) is per-round — each round's aggregate gets its own `critique_summary` if devil-advocate fired that round. In autofix runs where devil-advocate ran K times, each `round-N-critique/critiques.jsonl` holds one round's critique records, and the in-memory clusters passed to that round's deliberator carry `critique_summary` populated for that round. No schema migration is needed; `critique_summary?` is optional by design (§4.3: "optional because the field is only present when devil-advocate ran"). The per-round shape is a subset of that invariant.

---

### §0.1.4 Config file follow-up noted

If flag count grows beyond the current trio (`--enable-autofix`, `--devil-advocate-timing`, `--use-verdict-v2`), `.konsensu/runtime.json` is the planned v2 config path. This is out-of-scope for v1 Spec B implementation but noted here so the CLI surface design does not foreclose it. The §8 follow-up list should include: "`.konsensu/runtime.json` config file (v2 follow-up) — if flag count exceeds trio." See also ADR 021 §Update 2026-05-12 (deliberator independence) which motivates the same config-file observation from the deliberator side.

---

### §0.1.5 Implementation status after this amendment

Spec B implementation is **BLOCKED** on the ADR 021 amendment code change (removing `!effectiveReviewOnly` from `consensus-review.ts:795` and adding per-round deliberator dispatch to the autofix loop — separate PR, post-merge of PR #67). The implementation plan at `docs/superpowers/plans/2026-05-12-devil-advocate-round.md` must be re-checked against this amendment before dispatch. Specifically: the plan's §3.3 single-insertion-point approach (post-loop `if` conditional) must be reworked as a per-round loop body insertion; a new Task should be added to the plan for the per-round dispatch loop wiring. The type additions (`lib/types.ts`), prompt files, and test suite structure are **not** affected by this amendment and remain as drafted.

---

## §1 Non-goals

- **Not mandatory.** Devil-advocate is gated behind `--enable-devil-advocate` and is orthogonal to `--enable-autofix`. Both can be on, both off, either alone. The default v1 pipeline (per ADR 005 2026-05-11 amendment) is unchanged review-only.
- **Not a severity mutator.** Critique never silently downgrades or upgrades cluster severity. All judgment routes through the arbiter per Spec C principle inheritance.
- **Not on non-PR surfaces.** v1 fires only inside `consensus-review.ts` runs. Standalone CLI critique (e.g., critique a fixed corpus record) is M4 territory.
- **No trained critique scorer.** The substantive-vs-reflex challenge is enforced via prompt + typed-form schema (Q2), not via a recursive scoring LLM. M4 follow-up.
- **No multi-round devil-advocate.** Round-N critiques do not inform round-(N+1) critique generation in v1. Critique fires at most once per run.
- **Not modality-routed in v1.** Spec A (modality routing) is a separate brainstorm. v1 here applies the same critique shape across whatever modality the caller dispatches; Spec A may later route different prompts per modality.
- **No critique-only mode.** `--enable-devil-advocate` requires a completed `review` round upstream. It cannot fire alone.

## §2 ADR compliance

### ADR 005 — Three-round cap with manual escalation

> "When `--enable-autofix` is passed, the pipeline runs **at most 3 rounds** of (review → auto-fix). After round 3 [...] **If P0/P1 findings remain:** halt automation." — ADR 005 §Decision

> "**Default behavior is review-only (since 2026-05-11 amendment).** Auto-fix is invoked only when the caller opts in via `--enable-autofix`; without that flag, the pipeline runs a single cross-vendor review pass and halts" — ADR 005 §Decision (2026-05-11 amendment)

**Round-counter treatment.** Devil-advocate does **not** increment the ADR 005 round counter. Rationale: ADR 005's round counter bounds the `review → auto-fix` loop body; devil-advocate is a one-shot post-loop preprocessing layer that produces evidence for the arbiter, not a loop body iteration. The 3-round cap and severity criterion (P0/P1) survive untouched; devil-advocate runs once after the loop has terminated (whether by convergence, plateau, or round-N cap) and before the arbiter fires.

ADR 005 gets a `### 2026-05-12 — Devil-advocate round insertion point` §Update history block noting the new round does not extend the cap.

### ADR 006 — Trust as dual-axis precision+recall (Spec C principle inheritance)

> "These axes are jointly optimized, not traded off as OR. A trust-improving intervention must reduce total reviewer-cost (precision-axis triage + recall-axis incident review), not just one component. Single-axis optimization can mask offsetting losses on the other axis — a system that drops noise to zero by also dropping real findings is not trust-improving." — ADR 006 §Trust is dual-axis

The convergence-as-signal spec (2026-05-12) generalized the operational rule: *preprocessing layers between providers and arbiter MUST produce evidence the arbiter consumes; they MUST NOT make verdict-shaping decisions (severity mutation, finding suppression)*. Devil-advocate is exactly such a preprocessing layer. Critique is the **evidence**; the arbiter is the **verdict surface**. v1 does not auto-downgrade a finding even on unanimous-vendors-disagree critique — the arbiter holds the gavel.

This spec inherits the principle without amending ADR 006. The 2026-05-12 §Update block on ADR 006 (added by Spec C) generalizes forward; this spec is its first downstream consumer.

### ADR 011 — Self-validation prohibition (research-review modality framing)

> "Operational dogfood (A) is permitted from day 1. Run konsensu on konsensu PRs operationally — for dev workflow, UX surfacing, sanity check. No restriction. Validation/calibration use (B) is prohibited in any published claim." — ADR 011 §Decision

Devil-advocate's strongest motivating case is `research-review` modality (Spec A): a research-claim or spec-shape review where all vendors share training corpora and may converge on a *wrong* consensus (false-consensus failure mode). Critique externalizes one vendor's structural skepticism toward the others' agreement. **Per ADR 011 this remains operational evidence**; any published claim of "devil-advocate reduces false-consensus rate by X%" requires external blind-benchmark provenance, not konsensu-on-konsensu measurement. v1 ships the mechanism; M4 measures it.

### ADR 018 — Diagnostics-as-IP (critique artifact preservation)

> "Where a design fork exists between (a) minimum complexity to support automated behavior and (b) richer instrumentation that captures diagnostic data without immediate automated use, **default to (b) when the diagnostic data is plausibly useful for future konsensu-proprietary decision-making**" — ADR 018 §Decision

Critique data is precisely the shape ADR 018 protects. Whether or not the arbiter weights critique heavily in v1, the **corpus of critique-tuples** (finding-id × critiquing-vendor × typed-form × evidence-citation × deliberator-outcome) is plausibly load-bearing for future calibration, severity remapping, and proprietary arbiter design. v1 therefore preserves every critique as a structured artifact regardless of which §4 schema option wins Q3. Per ADR 018 the default is instrumentation-first; this spec adheres.

Critique artifact path: `runs/<id>/round-N-critique/critiques.jsonl` (decoupled artifact, joinable by `finding_id` / `cluster_id`). Survives even if the chosen Q3 schema embeds critique inline on `AggregatedCluster`; the standalone artifact is the diagnostics-as-IP substrate.

### ADR 020 — Fleet preflight and structural quorum

> "A valid trial requires the western frontier triad (anthropic + openai + google) plus at least one eastern lineage for cross-cultural signal." — ADR 020 §3 Structural quorum default

Devil-advocate **requires N≥2 surviving distinct lineages** in the post-preflight fleet — otherwise there is nothing to critique. v1 enforces this as a hard precondition: if fewer than 2 lineages survive preflight, `--enable-devil-advocate` no-ops with a `console.warn` and the run continues to arbiter as if the flag had been absent. This is degraded-mode behavior, not abort: the rest of the pipeline still produces useful output. Structural quorum (≥1 western + ≥1 eastern) is **not** additionally required for critique — N≥2 distinct lineages of any cultural origin suffices, because critique value comes from architectural divergence not cultural divergence (a tighter precondition would unnecessarily disable critique on all-western fleets where Anthropic vs OpenAI structural difference is still substantive).

### ADR 021 — Verdict V2 per-round deliberation

> "Arbiter (renamed `deliberator`) runs at the end of the **final round** of any run (whether convergence, halt, or round-N cap)" — ADR 021 §Decision

Devil-advocate inserts **between** the final review round and the per-round deliberator's final-round invocation. The deliberator sees critique as part of its cluster input, alongside `convergence_strength` (from Spec C). V2 prompt template (`prompts/arbiter-v2.0.md`) gets a new section instructing the deliberator how to weight critique (§5.3). V1 prompt is legacy per Spec C and is not updated.

## §3 Current pipeline and insertion point

### §3.1 Current shape (post-Spec C, post-ADR 021)

```
review (round-N parallel fan-out)
   │
   ▼
aggregate + dedupe + convergence-annotate (Spec C)
   │
   ▼
[optional: consolidate + autofix when --enable-autofix]
   │
   ▼
loop-check (ADR 005 / ADR 010)  ──► loop body if not done
   │
   ▼ (final round only)
deliberator (ADR 021 / arbiter-v2.0)
   │
   ▼
halt + escalate (sticky comment + label)
```

### §3.2 Pipeline combinations table

| `--enable-autofix` | `--enable-devil-advocate` | Pipeline shape |
|---|---|---|
| off | off | review → aggregate → deliberator (review-only default) |
| **on** | off | review → autofix → review → aggregate → deliberator (ADR 005 loop) |
| off | **on** | review → aggregate → **devil-advocate** → deliberator (this spec, single-round) |
| **on** | **on** | review → autofix → review → aggregate → **devil-advocate** → deliberator |

Devil-advocate fires **once per run**, after the final aggregate, before the final-round deliberator. It is orthogonal to the loop body's existence.

### §3.3 Insertion point in code

`consensus-review.ts` between the post-aggregate `annotateConvergenceMetadata(clusters)` call (Spec C) and the deliberator dispatch (ADR 021). Single conditional: `if (args.enableDevilAdvocate && preflightLineageCount >= 2) clusters = await runDevilAdvocate(clusters, providers, ...)`. The branch is fail-soft: critique errors are caught and logged but do not abort the run (clusters pass through unmodified — arbiter still fires).

## §4 The new round — four open design questions

This section is structured around the four design forks the brainstorm deliberately left open. Each subsection: question → options → recommendation with rationale → **explicit user-decision callout**.

### §4.1 Q1 — Critique topology

**Question.** Who critiques whom? Three shapes are on the table.

| Option | Calls | Cost shape (N=10 fleet) | Risk |
|---|---|---|---|
| (a) all-vendors-critique-all | N×(N-1) = 90 calls | 10× a review round | noisy overlap; cluster bloat |
| (b) single designated advocate | N-1 = 9 calls | ~1× review round | advocate is single bias point |
| (c) hybrid (advocate primary + others agree/disagree) | 1 long + (N-1) short = ~10 calls | ~1.2× review round | adds schema complexity |

**Recommended: (c) hybrid.** Rationale:

- (a) is N× expensive and the empirical risk is wasted budget; konsensu's free-first default (ADR 002) absorbs token cost but latency and parse-failure rates scale linearly with call count. Trial #4/#5 silent-failure taxonomy (ADR 018 provenance) already showed dispatcher-level parsing degrades superlinearly on long batches.
- (b) is cheap but the advocate becomes a single point of bias — exactly the failure mode devil-advocate is supposed to fix. The advocate would need to be sampled per-run to avoid drift, adding complexity that (c) sidesteps.
- (c) produces structured primary critique from one advocate (designated by max-lineage-diversity heuristic at dispatch time) plus N-1 short `concur`/`dissent` responses. Schema cost: one extra field. Token cost: small (short responses are ~50-100 tokens each). Value: the dissent count on the advocate's critique becomes second-order signal the arbiter can weight.

**Locked 2026-05-12: (c) hybrid.** v1 ships with a single `advocate` persona as the designated primary critic + N-1 vendors emitting `concur`/`dissent` short responses. The schema is intentionally extensible: `CritiquePersona` enum from day-0 supports adding more personas in v2+ (candidates: `security-specialist`, `cost-efficiency-expert`, `ux-reviewer`) without schema migration. See §8 follow-up "Multi-persona critique panel".

### §4.2 Q2 — Prompt design (substantive challenge vs reflex contrarianism)

**Question.** How does the prompt bias critique toward *substantive* challenge (pointing at missing context, incorrect assumption, oversight) rather than reflex "let me play devil's advocate" disagreement?

| Option | Mechanism | Cost | Failure mode |
|---|---|---|---|
| (a) require evidence-citation | every critique must cite a specific file/line that contradicts the finding | prompt complexity; some valid critiques have no file-line anchor (e.g., "missing prior ADR") | over-restricts holistic critique |
| (b) typed-form schema | critique must take one of N typed forms: `false-positive-by-author-context`, `missing-prior-ADR`, `shared-bias-suspect`, `out-of-scope-for-PR`, `evidence-misread`, `severity-mismatch` | enum maintenance; misclassification | category drift over time |
| (c) recursive scoring | follow-up LLM call scores each critique's substance | doubles cost; recursive trust problem | self-validation hazard |

**Recommended: (b) typed-form schema.** Rationale:

- (a) is too restrictive — research-review modality (Spec A) often produces holistic critique (e.g., "this ADR conflicts with ADR 011's self-validation rule") that has no file-line anchor. Forcing one would either suppress valid critique or coerce hallucinated anchors.
- (c) is methodologically poisoned: a critique-scoring LLM is itself a verdict-shaping layer, which Spec C forbids. Recursive judgment compounds bias rather than counteracting it. Also: ADR 011 self-validation prohibition reads naturally as forbidding "model A scores model A's critique".
- (b) maps each critique to one of 6 well-defined categories. The categories are themselves diagnostic — over time they form an ADR 018 corpus showing which failure modes critique catches most often. Misclassification is real but bounded; the arbiter sees both the typed label and the prose reasoning, so a wrong label doesn't suppress the substance.

The 6 categories are the v1 starter set. M4 corpus (per ADR 018 §Revisit-if-c) tests whether any category populates identically across runs (>95% match), indicating it should be merged or dropped.

**Locked 2026-05-12: (b) typed-form schema** with the 6 starter categories above. M4 corpus tests for category drift per ADR 018 §Revisit-if-c.

### §4.3 Q3 — Aggregation schema (linking critiques to finding IDs)

**Question.** Where does the critique data live in the data model?

| Option | Shape | Type-check coverage | Downstream cost |
|---|---|---|---|
| (a) inline on `AggregatedCluster` | `critiques: Array<{vendor, lineage, typed_form, severity_challenge, reasoning}>` field | strong (TS enforces) | bloats cluster record; ~5-15KB per critiqued cluster |
| (b) standalone `critiques.jsonl` | separate artifact, joined by `finding_id` | weaker (cross-file join) | downstream consumers add a join step |
| (c) free-text in `evidence` | append critique prose to existing `evidence` field | none (untyped) | cheapest; loses structure for ADR 018 |

**Recommended: hybrid (a) + (b).** Rationale:

- (a) alone bloats clusters and complicates sticky-comment / telemetry serialization.
- (b) alone weakens the prompt-build path — the deliberator template (§5.3) wants critique inline at render time.
- (c) violates ADR 018 — critique structure is exactly the diagnostic substrate that pays off later.

**Hybrid shape (recommended):**

- `AggregatedCluster.critique_summary?: CritiqueSummary` — typed compact summary fragment, ~200 bytes/cluster, embedded inline. Contains: count of critiques, dominant typed-form, advocate verdict (`concur`/`dissent`/`split`), single representative reasoning sentence.
- `runs/<id>/round-N-critique/critiques.jsonl` — full critique records (verbose reasoning, all typed-form annotations, agree/disagree counts). Joinable by `finding_id`. The diagnostics-as-IP artifact per ADR 018.

```typescript
// lib/types.ts additions (locked 2026-05-12):
type CritiqueTypedForm =
  | "false-positive-by-author-context"
  | "missing-prior-ADR"
  | "shared-bias-suspect"
  | "out-of-scope-for-PR"
  | "evidence-misread"
  | "severity-mismatch";

/**
 * v1 ships with only `advocate`. Enum is extensible from day-0 so future
 * personas (security-specialist, cost-efficiency-expert, ux-reviewer)
 * slot in without schema migration. See §8 follow-up.
 */
type CritiquePersona = "advocate";

interface CritiqueSummary {
  critique_count: number;
  dominant_typed_form: CritiqueTypedForm | null;
  /** Which personas fired this round. v1 always emits ["advocate"]. */
  personas_run: CritiquePersona[];
  /** Verdict from the primary persona (v1 = advocate). */
  primary_verdict: "concur" | "dissent" | "split";
  representative_reasoning: string;  // ≤200 chars
}

interface AggregatedCluster {
  // ... existing fields unchanged ...
  critique_summary?: CritiqueSummary;  // present only when devil-advocate ran
}
```

**Locked 2026-05-12: hybrid (a) + (b).** Inline `critique_summary` on `AggregatedCluster` for the deliberator prompt build path; full critique records in `runs/<id>/round-N-critique/critiques.jsonl` for the ADR 018 corpus.

### §4.4 Q4 — Arbiter input shape (context bloat budget)

**Question.** Critique inflates the deliberator prompt's `CLUSTERS_JSON` section. How much, and how do we cap it?

**Back-of-envelope using `corpus/deliberator-records/v1/seed/batch-pr-28-v1.jsonl`** (13 clusters, 16.6KB total record; ~600 bytes/cluster body):

| Scenario | Per-cluster overhead | 13-cluster delta | % of v2.0 prompt |
|---|---|---|---|
| (a) full critiques verbatim (hybrid topology Q1=c, 1 primary + 9 short = ~800 bytes prose) | ~800B | ~10KB | ~+60% on CLUSTERS_JSON section |
| (b) compressed `critique_summary` only (~200B) | ~200B | ~2.6KB | ~+15% |
| (c) top-3 critiques by some score | ~400B | ~5.2KB | ~+30% |

Cross-repo big-diff cases (e.g., `batch-pac-75-v1`) scale linearly — a 30-cluster record under option (a) adds ~24KB; well under v2.0 deliberator's typical context budget but non-trivial latency-wise.

| Option | Cost | Information loss | Risk |
|---|---|---|---|
| (a) verbatim all | +60% prompt size on cluster section | none | latency, possible cluster ordering issues |
| (b) summary only | +15% | lose verbose prose reasoning | arbiter may miss substantive nuance |
| (c) top-3 by score | +30% | losses bounded by score quality | introduces a scoring step (Q2 forbids recursive LLM) |

**Recommended: (b) summary only in arbiter prompt; verbatim preserved in `critiques.jsonl` artifact.** Rationale:

- The deliberator's job is verdict, not critique adjudication. Compressed summary (typed form + advocate verdict + representative sentence) is sufficient signal for "weigh this finding differently". Verbose prose belongs in the audit trail, not in real-time deliberation.
- (a) verbatim risks the deliberator over-anchoring on critique prose at the expense of the original finding's evidence — defeats the dual-axis trust framing (ADR 006).
- (c) requires a critique-scoring mechanism, which Q2 explicitly rejects.
- Diagnostics-as-IP (ADR 018) is satisfied by `critiques.jsonl`; arbiter input shape is a separate concern from corpus shape.

**Locked 2026-05-12: (b) summary only.** Verbose critique prose preserved in `critiques.jsonl` per ADR 018; deliberator prompt receives only the compact `critique_summary` field per cluster.

## §5 Components and migration

### §5.1 Files changed

| File | Change |
|---|---|
| `lib/devil-advocate.ts` | **CREATE** — `runDevilAdvocate(clusters, providers, opts): Promise<AggregatedCluster[]>`. Reads §4.1 topology, dispatches per-vendor critique, parses to typed schema, attaches `critique_summary` to clusters, writes `critiques.jsonl`. ~150-200 LOC. |
| `lib/types.ts` | Add `CritiqueTypedForm`, `CritiqueSummary`, `CritiqueRecord` types. Add optional `critique_summary?: CritiqueSummary` field to `AggregatedCluster` (optional because the field is only present when devil-advocate ran — distinct from Spec C's required `convergence_strength` where every run produces a value). |
| `prompts/devil-advocate-v1.0.md` | **CREATE** — system prompt for the advocate role (§5.2). Loaded by `lib/devil-advocate.ts`. |
| `prompts/devil-advocate-concur-dissent-v1.0.md` | **CREATE** (only if Q1=(c) selected) — shorter prompt for the concur/dissent responders. |
| `prompts/arbiter-v2.0.md` | Inject §5.3 critique-handling block. V2-only target per ADR 021. V1 prompt is legacy. |
| `consensus-review.ts` | Add `--enable-devil-advocate` arg parsing (orthogonal to `--enable-autofix`). Single insertion point after `annotateConvergenceMetadata` call: `if (args.enableDevilAdvocate && totalActiveLineages >= 2) clusters = await runDevilAdvocate(...)`. Fail-soft on error. |
| `lib/sticky-comment.ts` | Optional v1 enhancement: render `(critique: 3 dissent, 1 concur)` annotation on top-5 findings when critique present. Tracked as §8 follow-up, not blocking. |
| `lib/telemetry.ts` | New span type `devil_advocate` recording: advocate selection, per-vendor call latency, parse success/fail, dominant typed-form distribution. Per ADR 018. |

### §5.2 Devil-advocate prompt (illustration; final per Q2 decision)

`prompts/devil-advocate-v1.0.md` shape (assuming Q2 = (b) typed-form schema):

```
You are a designated devil-advocate reviewer for a cross-vendor code-review
pipeline. You see the other vendors' findings (the CLUSTERS below) and must
emit substantive critique — not reflex disagreement.

For each cluster you challenge, classify your critique as exactly ONE of:
  - "false-positive-by-author-context": the author's broader context invalidates the finding
  - "missing-prior-ADR": the finding contradicts a documented architectural decision
  - "shared-bias-suspect": the finding pattern matches a known LLM-training-corpus bias
  - "out-of-scope-for-PR": the finding addresses code not in this PR's diff
  - "evidence-misread": the finding's cited evidence does not say what the finding claims
  - "severity-mismatch": the finding's severity is materially over- or under-stated

If you have no substantive critique for a cluster, OMIT it from output. Do
NOT generate filler. Empty critique array is a valid output.

You are NOT producing a verdict. The arbiter weighs your critique alongside
other signals. Your job is to surface what the original reviewers missed
or got wrong, in structured form.

CLUSTERS: {{CLUSTERS_JSON}}
DIFF: {{INPUT_DIFF}}

Output: JSONL, one critique per line, fields: cluster_id, typed_form,
severity_challenge ("upgrade"|"downgrade"|"none"), reasoning (≤500 chars).
```

Token budget: ~180 tokens prompt header; ~50-150 tokens output per critique.

### §5.3 Arbiter prompt injection

Added section in `prompts/arbiter-v2.0.md` (per ADR 021, V2 only):

```
Devil-advocate critique (when present) is evidence, not verdict.

Each cluster may carry:
  critique_summary: {
    critique_count: <int>,
    dominant_typed_form: <enum or null>,
    advocate_verdict: "concur" | "dissent" | "split",
    representative_reasoning: <string>
  }

Weight critique alongside reasoning content and convergence_strength:
- Multiple dissents from architecturally diverse vendors are strong
  signal the finding may be false-positive or mis-severitied.
- Concur (advocate agrees finding is real) is reinforcing signal.
- Split indicates genuine uncertainty — flag as advisory rather than
  blocking unless code evidence is overwhelming.
- Dominant typed_form "shared-bias-suspect" on a high-convergence
  cluster is the signature pattern this round was designed to catch;
  treat as substantial downgrade evidence.

Critique is NOT a vote. Reasoning content still beats critique count.
```

Token budget: ~120 tokens. Combined with Spec C's convergence block (~95 tokens), the deliberator's preamble grows by ~215 tokens — within reasonable v2.0 envelope.

### §5.4 Critique artifact path

Per ADR 018 instrumentation-first default:

```
runs/<id>/round-N-critique/
├── critiques.jsonl              # one CritiqueRecord per line
├── advocate-selection.json      # which vendor was designated; lineage-diversity score
└── telemetry-spans.jsonl        # per-vendor critique-call spans
```

`round-N-critique/` is a sibling of `round-N/`, not nested inside, because devil-advocate fires after all rounds and is logically one-shot post-loop. The numbering `round-N-critique` uses the final round number (e.g., `round-3-critique` if the loop ran 3 rounds) for join-by-roundnum operations.

## §6 Tests

### §6.1 Unit tests (`test/devil-advocate.test.ts`)

- Critique JSONL parsing: valid record → `CritiqueRecord`; malformed line → skipped with telemetry; empty output → empty array.
- Typed-form enum validation: unknown typed-form → record dropped + telemetry warning.
- `CritiqueSummary` construction from N critique records: count, dominant typed-form (mode), advocate verdict aggregation, representative reasoning truncation to ≤200 chars.
- Cluster attachment: clusters without critique are untouched; clusters with critique get `critique_summary` populated.
- Idempotency: running `runDevilAdvocate` twice on the same input (mocked dispatch) produces identical output.
- Precondition gate: `totalActiveLineages < 2` → no-op + console.warn + clusters returned unchanged.

### §6.2 Schema validation

`CritiqueRecord` JSONL schema test: required fields present, typed-form in enum, reasoning ≤500 chars, severity_challenge in `{upgrade, downgrade, none}`.

### §6.3 Integration smoke

Two fixtures, both end-to-end through `consensus-review.ts`:

1. `--enable-devil-advocate` off (default) — pipeline runs unchanged; clusters have no `critique_summary`; no `round-N-critique/` dir produced; deliberator output identical to pre-spec baseline.
2. `--enable-devil-advocate` on with mocked critique dispatch returning 3 typed critiques on a 5-cluster fixture — pipeline produces `round-N-critique/critiques.jsonl`, clusters 1/2/3 carry `critique_summary`, deliberator receives them via the §5.3 prompt block.

Both must produce a deliberator verdict (i.e., arbiter input shape is well-formed regardless of devil-advocate enablement).

### §6.4 ADR 020 precondition smoke

Fixture with `totalActiveLineages = 1` (degraded fleet) + `--enable-devil-advocate` on → expect: no-op with `console.warn`, run continues to deliberator without critique data, exit code unchanged.

## §7 Doc changes

### §7.1 ADR amendments

| ADR | Block to add | Content |
|---|---|---|
| 005 | `### 2026-05-12 — Devil-advocate round insertion point` | Note that devil-advocate runs once post-loop, does not extend the 3-round cap; severity criterion unchanged. |
| 018 | `### 2026-05-12 — Critique artifact path canonicalized` | Note `runs/<id>/round-N-critique/critiques.jsonl` as diagnostics-as-IP artifact per spec §5.4. |
| 020 | `### 2026-05-12 — Devil-advocate precondition` | Note N≥2 surviving lineages required; structural quorum NOT additionally required (architectural divergence sufficient). |
| 021 | `### 2026-05-12 — Devil-advocate input integration` | Note V2 deliberator prompt receives `critique_summary` per cluster when devil-advocate ran; prompt section in `prompts/arbiter-v2.0.md`. |

ADR 006 is **not** amended — Spec C's 2026-05-12 §Update block (preprocessing-produces-evidence) already covers this spec's principle inheritance; restating would be noise.

ADR 011 is **not** amended — the research-review modality framing is honored by reference; no new self-validation surface is opened.

### §7.2 consensus-review-v1 spec amendment

`docs/specs/2026-05-01-consensus-review-v1-design.md` §1.1 (pipeline shape ASCII diagram) gets an inline pointer: "*Devil-advocate round* (opt-in, see [this spec](2026-05-12-devil-advocate-round-design.md)) may insert between aggregate and arbiter when `--enable-devil-advocate` is passed." Preserves the original §1.1 layout.

### §7.3 STATE.md

- Operational artifacts: add `runs/<id>/round-N-critique/` entry.
- CLI flags: document `--enable-devil-advocate` (opt-in, orthogonal to `--enable-autofix`).
- Open gaps: no new gap. (Spec A modality routing remains the long-open dependency for full devil-advocate calibration.)

## §8 Out-of-scope / follow-ups

- **Trained critique scorer** — Q2 option (c). Defer to M4+ if typed-form schema proves insufficient.
- **Per-modality critique calibration** — research-review may want different typed-form categories than code-review. Tied to Spec A.
- **Critique on non-PR surfaces** — standalone critique CLI for ad-hoc corpus / spec critique. M4+.
- **Multi-round devil-advocate** — round-N critiques inform round-(N+1) critique. M5+; depends on first establishing N=1 baseline.
- **Sticky-comment critique rendering** — surfacing critique counts on top-5 findings in the PR sticky comment. Trivial follow-up; one-line addition to `lib/sticky-comment.ts` once Q3 schema is locked.
- **Critique → severity automatic downgrade** — explicit non-goal in v1 (Spec C principle inheritance). Could be revisited in v2 if M4 telemetry shows arbiter consistently agrees with dissent-majority critique on shared-bias-suspect typed-form, AND a measurable recall-axis cost (per ADR 006) does not surface. Falsification of the "evidence-only" stance requires both signals.
- **Multi-persona critique panel** — v2+ extension. v1 ships `CritiquePersona = "advocate"` as the sole persona. Candidates for v2: `security-specialist` (OWASP/threat-modeling lens), `cost-efficiency-expert` ($/time-axis lens — flags wasteful patterns, premature optimization, unnecessary complexity), `ux-reviewer` (frontend-facing PRs). Each new persona adds one prompt file (`prompts/devil-advocate-<persona>-v1.0.md`) and one enum entry; the schema's `personas_run: CritiquePersona[]` array already accommodates the multi-persona output shape without migration. Trigger condition for activation: a single-persona run produces blind spots that critique typed-forms can't capture across N≥10 PRs.

## §9 Implementation order (BLOCKED on Q1-Q4 user decision)

Each step ~30min. **None of these are actionable until Q1-Q4 are resolved by the user.**

1. Resolve Q1-Q4 in this spec (user decision; mark checkboxes in §Open questions summary).
2. Type additions (`lib/types.ts`) — `CritiqueTypedForm`, `CritiqueSummary`, `CritiqueRecord`. Final shape per Q3 decision.
3. Prompt files — `prompts/devil-advocate-v1.0.md` (and `concur-dissent` variant if Q1=(c)). Final wording per Q2 decision.
4. Core module (`lib/devil-advocate.ts`) — advocate selection, dispatch, parse, summarize. Final dispatch shape per Q1; final summary shape per Q4.
5. Test suite (`test/devil-advocate.test.ts`) — §6 cases.
6. CLI wiring in `consensus-review.ts` — arg parsing + insertion-point branch + fail-soft handling.
7. Arbiter prompt injection (`prompts/arbiter-v2.0.md`) per §5.3.
8. Telemetry span addition (`lib/telemetry.ts`).
9. Doc changes — ADR §Update blocks (§7.1), v1 spec amendment (§7.2), STATE.md (§7.3).
10. Smoke run on a real PR with `--enable-devil-advocate` + mocked critique dispatch (rate-limit hygiene); confirm artifact paths + arbiter prompt assembly. Then optionally a live smoke against `corpus/deliberator-records/v1/seed/batch-pr-28-v1.jsonl`-equivalent fresh PR.

Total: single-day PR if Q1-Q4 resolved upfront and devil-advocate module stays ~150-200 LOC. Multi-day if Q1=(a) (all-critique-all) wins — dispatch complexity and parse failure surface grows quadratically.

## Open questions summary — RESOLVED 2026-05-12

- [x] Q1 — Critique topology: **(c) hybrid — designated advocate + concur/dissent**. v1 single `advocate` persona; schema extensible to multi-persona panel (§8 follow-up).
- [x] Q2 — Prompt design: **(b) typed-form schema with 6 starter categories**
- [x] Q3 — Aggregation schema: **hybrid (a) + (b) — inline `critique_summary` + standalone `critiques.jsonl`**
- [x] Q4 — Arbiter input shape: **(b) summary only in arbiter prompt; verbatim preserved in `critiques.jsonl`**
