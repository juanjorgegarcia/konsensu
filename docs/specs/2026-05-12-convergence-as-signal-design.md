---
spec: convergence-as-signal
version: v1.0
status: design (no implementation yet)
date: 2026-05-12
references:
  - docs/adr/006-trust-as-root-cause-framing.md
  - docs/adr/011-self-validation-prohibition.md
  - docs/adr/018-diagnostics-as-ip-instrumentation-first.md
  - docs/adr/020-fleet-preflight-and-structural-quorum.md
  - docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md
  - docs/specs/2026-05-01-consensus-review-v1-design.md
  - lib/convergence-downgrade.ts (to be deleted)
  - test/convergence-downgrade.test.ts (to be deleted)
empirical_sources:
  - memory project_v1_over_approval_pattern_2026_05_11 — N=10 batch showed V1
    rubber-stamped 9/9 PRs with confidence stuck at ~0.85; convergence-downgrade
    cleared the gate by demoting single-lineage P0/P1 findings even when
    substantive
  - PR #34 (merged 2026-05-10) — original convergence-downgrade introduction;
    superseded by this spec
---

# Convergence is signal, not action — convergence-downgrade rule supersession (v1.0)

## §0 Goal

Replace the mechanical convergence-downgrade rule (PR #34) with a *signal-not-action* design: convergence count is attached to each cluster as structured evidence, and the arbiter weighs it alongside reasoning content. The current rule preprocesses severity (single-lineage P0/P1 → P2) before the arbiter sees the cluster; this spec removes that preprocessing and pushes the judgment to where it belongs — the arbiter, with full evidence in hand.

## §1 Non-goals

- **Not a deletion of the convergence concept.** Cross-lineage agreement remains konsensu's primary trust signal per ADR 006. What changes is *who acts on it*: the arbiter, not a mechanical preprocessor.
- **No new fact gathering.** `distinct_lineages` is already populated on every cluster via `lib/structural-quorum.ts`. This spec changes consumers of that fact, not producers.
- **Not a per-modality rule.** Modality routing is Spec A (separate brainstorm). The convergence-as-signal principle applies uniformly across modalities.
- **Not a devil-advocate round.** That is Spec B (separate brainstorm). The principle articulated here generalizes forward to that spec's downgrade-rule design.
- **No retroactive corpus migration.** Existing telemetry records (`runs/<id>/round-N/aggregated.jsonl`, `corpus/deliberator-records/v1/seed/*.jsonl`) keep the `severity_consensus_pre_convergence` field — schema parses old data unchanged. New records do not populate the field.
- **Not a behavioral change to severity producers.** Per-provider review outputs and the aggregator are untouched.

## §2 ADR compliance

### ADR 006 — Trust as dual-axis precision+recall

> "These axes are jointly optimized, not traded off as OR. A trust-improving intervention must reduce total reviewer-cost (precision-axis triage + recall-axis incident review), not just one component. Single-axis optimization can mask offsetting losses on the other axis — a system that drops noise to zero by also dropping real findings is not trust-improving." — ADR 006 §Trust is dual-axis

Convergence-downgrade was a **precision-axis intervention** (reduce false positives from single-lineage flags) that produces **recall-axis loss** (real findings demoted to P2 escape the P0/P1 gate). The N=10 batch evidence (V1 approved 9/9 with confidence stuck at ~0.85) is exactly the failure mode ADR 006 §Trust is dual-axis predicts. This spec realigns the rule with the dual-axis discipline: convergence count becomes *evidence* the arbiter uses to weigh both axes, not a preprocessing step that silently sacrifices recall for precision.

ADR 006 gets a `### 2026-05-12 — Convergence is signal, not action` §Update history block recording the principle generalization.

### ADR 011 — Self-validation prohibition (operational dogfood vs validation evidence)

> "Operational dogfood (A) is permitted from day 1. Run konsensu on konsensu PRs operationally — for dev workflow, UX surfacing, sanity check. No restriction. Validation/calibration use (B) is prohibited in any published claim." — ADR 011 §Decision

The N=10 batch (`runs/comparison-batch-*` across konsensu PRs + cross-repo PoeAltCrafter PRs) is **operational dogfood** evidence. ADR 011 permits using such evidence to motivate rule revision and inform design — what this spec does. It is **not** framed as a published validation claim ("convergence-downgrade is N% worse on benchmark X"); the spec's claim is **the rule is structurally miscalibrated against the dual-axis discipline of ADR 006** based on operational dogfood. A future M4 calibration corpus run on the new rule, against external benchmark provenance (per ADR 011), is the validation surface for any published comparison.

### ADR 018 — Diagnostics-as-IP

> Preserve original signal so downstream UX, telemetry, and forensic re-runs can reason about what the system did.

PR #34 satisfied ADR 018 by preserving the pre-downgrade severity in `severity_consensus_pre_convergence`. This spec preserves the principle by renaming the field to `severity_legacy_demote` and keeping it in the schema for parsing legacy data. New records do not populate it; the field is documented as deprecated.

## §3 The current rule (what is changing)

`lib/convergence-downgrade.ts` defines `applyConvergenceDowngrade(clusters)`:

> distinct_lineages === 1 AND severity_consensus in {"P0","P1"}
>   -> downgrade one notch (P0->P1, P1->P2)
>   -> preserve original in `severity_consensus_pre_convergence`

Called from `consensus-review.ts:647` between aggregation and scoring. Affects:
- `computeScore` (penalty totals)
- `aggregated.jsonl` write (round artifact)
- `evaluateLoop` (P0/P1 gate)
- `formatSeverityCell` in sticky-comment (renders "P1 ↓ (was P0, single-lineage)")
- Arbiter input (sees post-downgrade severity)

## §4 The new rule

### §4.1 Delete-and-recreate

`lib/convergence-downgrade.ts` and `test/convergence-downgrade.test.ts` are **deleted**. The architectural slot is replaced by `lib/convergence-metadata.ts` and `test/convergence-metadata.test.ts`.

### §4.2 Module shape

`lib/convergence-metadata.ts` exports `annotateConvergenceMetadata(clusters)`:

```typescript
/**
 * Convergence is signal, not action — see ADR 006 §Update 2026-05-12.
 *
 * Attaches a derived `convergence_strength` band to each cluster based on
 * `distinct_lineages`. Severity is NOT mutated; the arbiter weighs the band
 * alongside reasoning content. Pure / synchronous / idempotent.
 */
export function annotateConvergenceMetadata(
  clusters: AggregatedCluster[],
): AggregatedCluster[] {
  return clusters.map((cluster) => ({
    ...cluster,
    convergence_strength: bandFor(cluster.distinct_lineages),
  }));
}
```

`bandFor(n)`:
- `n >= 3` → `"high"`
- `n === 2` → `"medium"`
- `n === 1` → `"low"`
- `n === 0` → `"low"` (defensive; should not occur per aggregator contract)

Thresholds chosen for v1 readability; the M4 corpus is the substrate for re-tuning post-ship.

### §4.3 Type changes

`lib/types.ts` `AggregatedCluster`:

```typescript
type ConvergenceStrength = "high" | "medium" | "low";

interface AggregatedCluster {
  // ... existing fields unchanged ...
  distinct_lineages: number;
  convergence_strength: ConvergenceStrength;   // NEW — REQUIRED at prompt-build time

  /** @deprecated 2026-05-12 — legacy field from convergence-downgrade rule
   *  (PR #34, superseded). New rule does not populate this. Kept in schema
   *  for parsing legacy corpus records and telemetry. */
  severity_legacy_demote?: Severity;  // RENAMED from severity_consensus_pre_convergence
}
```

**`convergence_strength` is required, not optional.** Rationale: the arbiter prompt template renders the field directly (§5.2). If it were optional, legacy corpus deserialization would produce `undefined`, which would render as `convergence_strength: undefined` in the prompt — benign but wrong. Two safeties together:

1. `annotateConvergenceMetadata` always populates the field for live clusters (never produces `undefined`).
2. Legacy corpus loaders (replay/backtest paths reading old `aggregated.jsonl`) defensively default the field to `"low"` (band corresponding to `distinct_lineages === 1`) if the field is absent. This matches what `annotateConvergenceMetadata` would have produced had it been run on the legacy data. Implementation: a single `.map()` over loaded clusters in the deserializer.

The rename `severity_consensus_pre_convergence` → `severity_legacy_demote` is mechanical — every read site is renamed. New code does not write to the field. Existing corpus data is renamed via §5.3 migration step.

### §4.4 Severity is untouched

`severity_consensus` on each cluster reflects what the providers reported (after consolidation/dedupe). The arbiter sees the original severity plus the convergence band.

## §5 Components and migration

### §5.1 Files changed

| File | Change |
|---|---|
| `lib/convergence-downgrade.ts` | **DELETE** |
| `test/convergence-downgrade.test.ts` | **DELETE** |
| `lib/convergence-metadata.ts` | **CREATE** (§4.2) |
| `test/convergence-metadata.test.ts` | **CREATE** — assert no severity mutation, assert correct band assignment, assert idempotency |
| `lib/types.ts` | Add `ConvergenceStrength`, add required `convergence_strength` field (see §4.3 — required, not optional), rename `severity_consensus_pre_convergence` → `severity_legacy_demote` with deprecation comment |
| `consensus-review.ts:642-664` | Replace `applyConvergenceDowngrade(clusters)` call with `annotateConvergenceMetadata(clusters)`. Update console log: from `"convergence-downgrade: N cluster(s) demoted"` to `"convergence: N high / M medium / K low strength clusters"` |
| `lib/sticky-comment.ts` `formatSeverityCell()` | Remove "P1 ↓ (was P0)" annotation. Add convergence-band annotation: `P1 (N/M lineages)` for the top-5 findings table. **Denominator cascade** — value flows through 4 layers: (a) `consensus-review.ts` computes `totalActiveLineages` from preflight survivors when preflight ran, with a fallback when it didn't (see §5.1.1 below); (b) added to `StickyCommentOpts` (`lib/sticky-comment.ts:21`) as `totalActiveLineages: number`; (c) `buildStickyComment` (`lib/sticky-comment.ts:203`) passes it to `buildFindingsTable` (current signature gains the parameter); (d) `buildFindingsTable` (`lib/sticky-comment.ts:129`) passes it to `formatSeverityCell` (current signature `(c: AggregatedCluster)` gains the parameter → `(c, totalActiveLineages)`). Concrete `5/10` and `1/10` test values in §6.3 assume a run with 10 distinct active lineages. |
| `prompts/arbiter-v2.0.md` (V2 deliberator prompt template, loaded by `lib/arbiter.ts:184`) | Inject the §5.2 prompt section. **V2-only target per ADR 021** — V1's `arbiter_eligible` gate is removed in V2, so the deliberator now fires on halt + cross-repo cases, which are exactly the cases where single-lineage P0/P1 convergence guidance matters most. V1 prompt is legacy; not updated. |

### §5.1.1 `totalActiveLineages` derivation (layer (a) detail for the `lib/sticky-comment.ts` row above)

The lineage accessor for `ProviderEntry` is `getLineage(provider: ProviderEntry): string | null` from `lib/lineage-region-map.ts:176`. **`ProviderEntry` is a `string` alias** (defined at `lib/types.ts:330`); a direct `.lineage` property access does not exist. The canonical "distinct lineages from a provider list" pattern used elsewhere in the codebase (see `lib/structural-quorum.ts:80`):

```typescript
new Set(providers.map(p => getLineage(p)).filter((l): l is string => l !== null)).size
```

The value must be captured **before** the `if (!args.skipPreflight && !isReplayMode && !args.mockFixturePath)` block closes — `preflight` (the local variable name at `consensus-review.ts:496`, declared inside the guard at line 495, not `preflightResult`) is block-scoped to that guard. Hoist into a `let totalActiveLineages: number` declared above the guard and assign inside on the happy path.

**Fallback for skip-preflight / replay / mock modes** (the three paths that bypass the preflight block): compute the count from the input `providers` array directly, using the same accessor:

```typescript
let totalActiveLineages: number;
if (!args.skipPreflight && !isReplayMode && !args.mockFixturePath) {
  const preflight = await preflightFleet(providers, promptDir);
  // ... existing preflight handling ...
  totalActiveLineages = new Set(
    preflight.surviving_providers.map(p => getLineage(p)).filter((l): l is string => l !== null)
  ).size;
} else {
  // Fallback: no preflight ran — use the configured provider set as the
  // active lineage proxy. The sticky-comment denominator slightly overstates
  // in this path (some providers may have failed silently mid-run), but the
  // overstatement is bounded and acceptable for these three off-default modes.
  totalActiveLineages = new Set(
    providers.map(p => getLineage(p)).filter((l): l is string => l !== null)
  ).size;
}
```

Both branches deliver a `number ≥ 0`. Empty-fleet edge case (`totalActiveLineages === 0`) is handled by `formatSeverityCell` rendering "`(N/0 lineages)`" — acceptable degenerate output for a degenerate input; not worth special-casing.

### §5.2 Arbiter prompt change

Inserted into the V2 deliberator system prompt at `prompts/arbiter-v2.0.md` (per ADR 021 — V1 is legacy and not updated):

```
Convergence is evidence, not verdict.
Each cluster carries:
  distinct_lineages: <count of independent lineages flagging the cluster>
  convergence_strength: high | medium | low

Treat this as signal:
- High convergence (3+ lineages) is evidence of robustness — multiple
  structurally diverse models independently caught it.
- Low convergence (1 lineage) is NOT automatically a downgrade. A
  reasoning-class model catching what others miss can be a true positive;
  shared training-data bias can produce false consensus.

Weigh reasoning content, not just count. Substantive reasoning carries
weight regardless of convergence. Boilerplate or vague reasoning is weak
regardless of convergence.
```

Token budget: ~95 tokens. Acceptable.

### §5.3 Corpus data rename

`corpus/deliberator-records/v1/seed/*.jsonl` records contain the old field name `severity_consensus_pre_convergence` (per PR #34's schema). The implementation PR includes a one-shot migration:

```bash
# Inside the implementation PR. Use `find -print0 | xargs -0` for portability
# — bash `runs/**` glob requires `shopt -s globstar` and silently no-ops on
# shells without it (then sed would try to edit a literal "runs/**/..." path).
# `runs/` is gitignored; the find pass affects local-only data, not committed
# artifacts. The corpus pass is the only one that commits.
find corpus/deliberator-records/v1/seed -name "*.jsonl" -print0 \
  | xargs -0 sed -i 's/severity_consensus_pre_convergence/severity_legacy_demote/g'

# Local-only (gitignored runs/): keep replay/backtest readable on this machine.
# Safe to skip if runs/ is empty (find produces no input → xargs no-op).
[ -d runs ] && find runs -name "aggregated.jsonl" -print0 \
  | xargs -0 -r sed -i 's/severity_consensus_pre_convergence/severity_legacy_demote/g'
```

Idempotent (the sed expression is a one-way string rename; running twice is a no-op since the new name doesn't match the old pattern). Run once at PR creation; commit the renamed corpus records in the same commit as the type rename. The `runs/` pass is local-only (gitignored); no commit impact.

## §6 Tests

### §6.1 New test contract (`test/convergence-metadata.test.ts`)

- Single-lineage P0 → severity stays P0, `convergence_strength: "low"`.
- Single-lineage P1 → severity stays P1, `convergence_strength: "low"`.
- 2-lineage P0 → severity stays P0, `convergence_strength: "medium"`.
- 3+ lineage P0 → severity stays P0, `convergence_strength: "high"`.
- P2/P3 with any lineage count → severity stays, `convergence_strength` set correctly.
- Idempotency: applying twice yields identical output.
- Empty input → empty output.

7 test cases mirroring the original count. All should pass without invoking severity mutation.

### §6.2 Loop-control regression

`evaluateLoop` consumes severities. The convergence-downgrade rule was previously demoting single-lineage P0/P1 → P2, which cleared the gate. After this spec, single-lineage P0/P1 stays at P0/P1, so the gate is *less easily cleared*. Expected behavior change:

- PRs that previously **converged-clear** due to all P0/P1 being single-lineage will now **halt + escalate** with sticky comment.
- This is the **intended recall-axis recovery**.
- The N=10 batch (where V1 approved 9/9) is expected to show a substantial shift toward halts on the same PRs after this rule is implemented.

Tests: add a smoke-level integration test seeding a fixture with all-single-lineage P0/P1 → assert loop halts after round-3 cap. Add a fixture with mixed convergence → assert mixed-mode behavior.

### §6.3 Sticky-comment rendering

`formatSeverityCell` test cases:
- P1 with `convergence_strength: "high"` → rendered as `P1 (5/10 lineages)`.
- P1 with `convergence_strength: "low"` → rendered as `P1 (1/10 lineages)`.
- No regression in the existing top-5 ordering by penalty.

## §7 Doc changes

### §7.1 ADR 006 §Update history

Add `### 2026-05-12 — Convergence is signal, not action` block:

- **Trigger:** N=10 V1↔V2 batch (memory `project_v1_over_approval_pattern_2026_05_11`) showed V1 over-approval — 9/9 PRs approved, confidence stuck at ~0.85 — driven by convergence-downgrade clearing the P0/P1 gate when single-lineage findings were demoted to P2.
- **Pre-update state:** Convergence-downgrade rule (PR #34) ran as preprocessing between aggregation and scoring, mutating severity.
- **Change scope:** Rule deleted. Replaced with `annotateConvergenceMetadata` which attaches a `convergence_strength` band as evidence; arbiter weighs it alongside reasoning.
- **Why amendment, not supersede:** ADR 006's dual-axis precision+recall framing is **preserved** unchanged. What changed is one specific rule that violated the joint-optimization discipline (precision gain at recall cost). The principle itself is reinforced.
- **Principle generalization:** Preprocessing layers between providers and arbiter MUST produce evidence the arbiter consumes; they MUST NOT make verdict-shaping decisions (severity mutation, finding suppression). This applies forward to Spec B (devil-advocate round) and any future preprocessing.
- **ADR 015 classification:** [hybrid]. The principle is **[value]** (methodological — verdict belongs at the arbiter). The expected recall recovery is **[hypothesis]** (testable on the M4 corpus after implementation — predicted: post-change PR halt rate on the N=10 set increases from 0/9 to ≥3/9; falsification if no recall recovery is measurable across N≥30 PRs).
- **Consequence-of-non-amendment:** without this entry, the convergence-downgrade rule remains in place, V1 continues to rubber-stamp, and the V2 default-flip decision (STATE.md Open Gap #2) stays blocked on a noisy baseline.

### §7.2 consensus-review-v1 spec §3.3

Inline amendment block on `docs/specs/2026-05-01-consensus-review-v1-design.md` §3.3 (the section PR #34 cited as the convergence-downgrade source). Brief pointer to ADR 006 §Update and this spec; preserves the original §3.3 text with an "Amended 2026-05-12: see [this spec]" preamble.

### §7.3 STATE.md

- Operational artifacts: note rule change.
- Open gaps: no new gap. (Existing Gap #2 — V2 default-flip — gets a note that its noisy-baseline blocker is partially resolved by this spec; full resolution requires N>1 replication study, still pending.)
- ADR index: note ADR 006 amendment alongside existing 2026-05-04 + 2026-05-10 entries.

## §8 Out-of-scope / follow-ups

- **Re-run the N=10 batch with the new rule** to produce post-change comparison data. This is the operational evidence for the [hypothesis] component of the ADR 015 classification. Tracked separately; should happen within ~1 week of this spec's implementation merging.
- **Threshold tuning** (high/medium/low band boundaries) — v1 picks 3 / 2 / 1 by intuition. M4 corpus data is the substrate for re-tuning.
- **Per-modality convergence calibration** — different modalities may have different healthy lineage counts (e.g., research-review with 5 vendors looks different from code-review with 10). Defer to Spec A (modality routing); v1 here is modality-blind.
- **Devil-advocate round** (Spec B) — the principle articulated here governs that spec's design.

## §9 Implementation order (suggested for the writing-plans phase)

1. Type changes (`lib/types.ts`) — add `convergence_strength`, rename field.
2. New module (`lib/convergence-metadata.ts`) + tests.
3. Call site update (`consensus-review.ts:642-664`).
4. Sticky-comment rendering (`lib/sticky-comment.ts`).
5. Inject §5.2 block into `prompts/arbiter-v2.0.md` (per §5.1 — V2-only target, loaded by `lib/arbiter.ts:184`).
6. Corpus rename (`sed -i` migration).
7. Delete old module + test (`lib/convergence-downgrade.ts`, `test/convergence-downgrade.test.ts`).
8. Doc changes (ADR 006 §Update, spec §3.3 amendment, STATE.md).
9. Run full suite + smoke. Verify N=10-like fixture halts the loop as expected.

Each step is small (~30 min). Total: single-day implementation PR with bundled doc updates per the per-PR-update convention.
