# Verdict V1↔V2 Empirical Comparison — Framework

**Date:** 2026-05-10
**Status:** Framework + harness ready; N≥10 real runs deferred to future session (cost-budget-authorized).
**ADR 011 framing:** Operational evidence only. NOT validation. Verdict V2 verdict-vs-verdict comparison is at most a strong prior; calibration falsifiers in ADR 021 §ADR 015 self-classification remain the binding standard.

## §1 Purpose

ADR 021 (Verdict V2 per-round deliberator) and redesign spec [`2026-05-10-arbiter-deliberation-redesign.md`](../specs/2026-05-10-arbiter-deliberation-redesign.md) introduce a per-round deliberator that partially supersedes ADR 005's single-final-arbiter pattern. The supersession was authorized on three theoretical grounds (spec §2.1, §2.2, §2.3) plus 2026-05-10 cross-vendor cohort R-H1 + R-H4 verdicts (operational signal).

Per redesign spec §7 phase 2, empirical V1↔V2 comparison is the data-collection step before flipping `--use-verdict-v2` to default. This document is the framework + observational template for that comparison.

## §2 What the framework captures

For each input PR diff, the framework runs `consensus-review.ts` twice:

| Run | Flags | Verdict shape | Gate |
|---|---|---|---|
| V1 | (none — default) | `ArbiterVerdict` (approve\|decline) | `arbiter_eligible` only (zero P0/P1) |
| V2 | `--use-verdict-v2` | `VerdictV2` (merge\|merge_with_followup\|block_pending_fixes\|decline) | every final round (convergence, halt, round-N cap) |

Both runs use the same input diff, same preset (`zero_cost` default), and write verdict files to `runs/<id>/arbiter-verdict.json`. The harness collects both into `runs/comparison-<label>/comparison.{json,md}` for side-by-side review.

## §3 Metrics

### §3.1 Verdict agreement

For each comparison row, classify whether V1 and V2 reach the same merge-vs-decline decision:

- **Agree-approve**: V1 `approve` AND V2 `merge` or `merge_with_followup`
- **Agree-decline**: V1 `decline` AND V2 `block_pending_fixes` or `decline`
- **V2-only verdict** (the §2.3 cross-repo / halt-case fix): V1 produced no verdict (gate `unresolved_p0_p1_count > 0`); V2 produced one
- **Disagree**: V1 and V2 reached opposite merge/decline decisions
- **Both-missing**: neither produced a verdict (rare; quorum_not_met / setup failure)

### §3.2 Confidence delta

V1 confidence vs V2 confidence on the same input. Same-direction (both positive or both negative) confidence should align within ±0.15 in well-calibrated cases. Wide gaps are signal for prompt-template review.

### §3.3 Findings cited

V1 emits `flagged_concerns: string[]` (free-text KEY-2 violation strings). V2 emits `blocking_findings: cluster_id[]` + `advisory_findings: cluster_id[]`. Compare:

- Do V2's blocking_findings match V1's flagged_concerns in substance?
- Do V2's advisory_findings surface signal V1 missed (or hid)?

### §3.4 Halt case coverage

The most consequential V2 advantage per redesign spec §2.3. For runs that halted with `rounds_exhausted` / `plateau_detected` / `convergence_theater_suspected` / `verification_oracle_failure`:

- V1: verdict file is **expected to be absent** (gate blocks arbiter)
- V2: verdict file is **expected to be present** with substantive `reasoning` and (typically) one or more `blocking_findings`

This single binary observation is the strongest direct empirical signal of the §2.3 fix.

### §3.5 Cost delta

For each comparison, capture:

- Per-PR Opus arbiter calls (V1: 1 if gate opened, 0 otherwise; V2: 1 if gate open, 0 otherwise — almost always 1)
- Per-PR review-fleet dispatches (same for V1 and V2 — same preset, same loop)
- Per-PR wall time
- Per-PR `runs/<id>/telemetry.jsonl` token counts (when available)

V2 introduces per-PR cost on halt cases (where V1 was free of arbiter cost). The delta is the cost of the new verdict signal.

### §3.6 Convergence-theater detection (KEY-2)

V1's `flagged_concerns` is intended to surface severity-downgrade-without-code-change events (KEY-2). V2's `block_pending_fixes` should fire on the same signal. Comparison: do both detect the same convergence-theater PRs?

## §4 How to run

### §4.1 Single comparison

```bash
scripts/run-verdict-comparison.sh path/to/pr.diff --label sample-1 --pr-url https://github.com/org/repo/pull/N
```

Output: `runs/comparison-sample-1/{v1/,v2/,comparison.json,comparison.md}`.

### §4.2 Batch comparison (N≥10 target)

A driver loop is left as a follow-up exercise (typically a one-liner over a list of PR fixtures):

```bash
for diff in fixtures/*.diff; do
  label=$(basename "$diff" .diff)
  scripts/run-verdict-comparison.sh "$diff" --label "$label"
done
```

After all runs complete, aggregate the `comparison.json` files into a single observational matrix (jq one-liner; see §6).

### §4.3 Cost expectation (per ADR 002)

- **Subscription-amortized (claude CLI, Opus arbiter)**: $0 marginal per call within subscription quota.
- **Free-tier OpenRouter providers**: $0 marginal.
- **Local Ollama providers**: $0 marginal.
- **Paid OpenRouter fallback** (rare; only when free providers are throttled): empirically ~$0.02 per dispatch (2026-05-10 reference).
- **Estimated total for N=10 comparison (20 runs)**: $1–2 OpenRouter spend; $0 subscription/local marginal.

### §4.4 Wall time

- Single in-repo run: 3–8 min typical.
- Single cross-repo run: 5–15 min typical (no fix loop converges; halts at round 3).
- 20 runs serialized: 1.5–4 hours wall time. Parallel runs risk rate-limit contention; serial recommended for first batch.

## §5 Fixture selection

For N=10 target, suggested mix:

- **5 in-repo konsensu PRs** (mergeed historical PRs work — see `gh pr list --state merged`):
  - 2 PRs that originally converged on round-1 or round-2 (V1 produced approve; baseline confirmation)
  - 2 PRs that halted on plateau or rounds_exhausted (V1 produced no verdict; V2 expected to)
  - 1 PR with severity-downgrade event (V1 flagged_concerns expected; V2 block_pending_fixes expected)
- **5 cross-repo PRs** (PoeAltCrafter or similar — per 2026-05-09 dogfooding pattern):
  - All 5 expected to halt with V1 producing no verdict
  - All 5 expected to produce V2 verdicts — this is the §2.3 fix's empirical proof

## §6 Aggregation template (post-run)

Once individual `comparison.json` files exist under `runs/comparison-*`, aggregate via:

```bash
jq -s '[.[] | {
  label,
  v1_verdict: (.v1.verdict.verdict // "absent"),
  v2_verdict: (.v2.verdict.verdict // "absent"),
  v1_confidence: (.v1.verdict.confidence // null),
  v2_confidence: (.v2.verdict.confidence // null),
  v2_blocking_count: (.v2.verdict.blocking_findings // [] | length),
  v2_advisory_count: (.v2.verdict.advisory_findings // [] | length)
}]' runs/comparison-*/comparison.json > runs/verdict-v2-comparison-matrix.json
```

Then fill in §7 below by hand from the matrix.

## §7 Observational results — N=10 (2026-05-11)

_First-pass results: 1 smoke + 9 batch runs executed 2026-05-11 03:12–07:08 UTC against `zero_cost` preset. Aggregated via §6 jq query; per-ADR-011, this is **operational evidence only**, not validation._

### §7.1 Per-run matrix

| label | V1 | V2 | V1 conf | V2 conf | V2 blocking | V2 advisory | notes |
|---|---|---|---|---|---|---|---|
| smoke-pr-31 | absent | merge_with_followup | — | 0.72 | 0 | 7 | V1 halt (rounds_exhausted) → no verdict; V2 converged round 1. **§2.1/halt-case fix candidate** (in-repo halt; NOT §2.3, which is the cross-repo-fix-step gap). |
| batch-pr-45 | approve | merge_with_followup | 0.90 | 0.85 | 0 | 4 | Tiny chore PR (release-please pin, 411 byte diff). Both arbiters at high confidence. |
| batch-pr-47 | approve | merge_with_followup | 0.90 | 0.78 | 0 | 8 | ADR 021 docs only. V2 slightly less confident despite docs-only diff. |
| batch-pr-28 | approve | merge_with_followup | 0.85 | 0.72 | 0 | 13 | Heartbeat dead-man switch (multi-file). V2 surfaced 13 advisory items. |
| batch-pr-34 | approve | merge_with_followup | 0.85 | 0.78 | 0 | 6 | convergence-downgrade itself. Self-referential review of the demote rule. |
| batch-pac-82 | approve | merge_with_followup | 0.82 | 0.78 | 0 | 6 | PoeAltCrafter +502 lines (smallest cross-repo). |
| batch-pac-74 | approve | merge_with_followup | 0.85 | 0.78 | 0 | 6 | PoeAltCrafter +1762 (config split). |
| batch-pac-75 | approve | merge_with_followup | 0.85 | 0.78 | 0 | 9 | PoeAltCrafter +1194 (PoE 2 trade routes). |
| batch-pac-76 | approve | **block_pending_fixes** | 0.85 | 0.78 | **4** | 24 | PoeAltCrafter +1056 (poe.ninja pricing). **V2 disagrees with V1.** Highest advisory count. |
| batch-pac-78 | approve | **block_pending_fixes** | 0.82 | 0.85 | **7** | 15 | PoeAltCrafter +2428 (Supabase foundation, largest). **V2 disagrees with V1.** V1 converged round 3 via convergence-downgrade (5 single-lineage P1→P2 demoted, gate opened, score 27/100); V2 halted round 2 plateau_detected and the deliberator emitted `block_pending_fixes` anyway. |

### §7.2 Summary statistics

- **Agree-approve** (V1 approve + V2 merge/merge_with_followup): **7/10 (70%)**
- **Agree-decline** (V1 decline + V2 block_pending_fixes/decline): **0/10 (0%)** — V1 never declined
- **V2-only verdict (the §2.1/halt-case fix candidate)**: **1/10 (10%)** — smoke-pr-31 only (in-repo halt, NOT cross-repo §2.3 — see §7.3 observation 2)
- **Disagree** (V1 approve + V2 block_pending_fixes): **2/10 (20%)** — batch-pac-76 and batch-pac-78 (both cross-repo)
- **Both missing**: 0/10 (0%)
- **Mean V1 confidence** (over 9 non-absent): 0.854 (variance very low: 7/9 cluster at exactly 0.85)
- **Mean V2 confidence** (over 10): 0.782
- **Mean pairwise V1-V2 confidence delta** (over 9 paired): +0.066 (V1 slightly higher)
- **Mean V2 blocking findings**: 1.1 (zero on 8/10 runs; concentrated on pac-76 + pac-78)
- **Mean V2 advisory findings**: 9.8 (range 4-24)

### §7.3 Observations (per ADR 011: operational, not validation)

**1. V1 over-approval pattern.** V1 returned `approve` on 9/9 batch PRs and absent (halt) on 1/1 smoke. Across N=10, V1 never declined. This is **suspicious**, not vindicating: the ADR 005 binary gate fires when `unresolved_p0_p1_count == 0`, and convergence-downgrade (single-lineage P0/P1 → P2 demotion, per PR #34) appears to clear the gate often enough to make `approve` the default outcome. The data is consistent with V1 being structurally biased toward approval at this fleet+preset combination, not with these PRs being uniformly bug-free. Cf. `feedback_konsensu_false_positives_verify_against_code` for prior caution on V1 over-approval.

**2. None of the 5 cross-repo PRs exhibited the §2.3 gap that ADR 021 motivates.** ADR 021 §2.3 describes the cross-repo arbiter-silencing problem: the fix step's apply target is konsensu's own working tree, patches cannot apply, the loop force-continues until `rounds_exhausted`, `halt ≠ arbiter_eligible`, **and the V1 arbiter never fires**. Per that premise, all 5 PoeAltCrafter cross-repo PRs (pac-82/74/75/76/78) should have produced V1 = `absent`. Literally, all 5 produced V1 = `approve`.

The data **directly contradicts the §2.3 premise** for this corpus. Probable mechanism: convergence-downgrade (PR #34, single-lineage P0/P1 → P2 demotion) cleared `unresolved_p0_p1_count` to 0 before round 3, so V1's gate opened on cross-repo runs the same way it opens on in-repo. pac-78's V1 final-state confirms this: 5 clusters demoted from P1 to P2, gate opened, V1 = `approve`. **A true §2.3 proof requires a cross-repo PR where convergence-downgrade does NOT fully clear P0/P1** — not present in this batch.

V2 differentiated on the 2 largest cross-repo PRs (`pac-76` +1056, `pac-78` +2428) emitting `block_pending_fixes` where V1 approved. This is meaningful but **not** §2.3 fix evidence — V1 *did* reach the gate; V2 simply surfaced a different verdict shape (finer-grained "block" vs binary "approve") for the same gate-open scenario. Hypothesis: V2's per-round deliberator weighs the demoted clusters differently than V1's binary unresolved-count gate. Single-sample-per-PR cannot distinguish this from cluster-assembly stochasticity (see `project_smoke_v1_v2_divergence_2026_05_11.md` memory).

**3. V1 confidence has near-zero variance (7/9 == 0.85 exact).** This is a smell, not a finding: a generative process producing exactly the same confidence value seven times out of nine on different PRs strongly suggests a prompt-template default rather than calibrated estimation. V2 confidence ranges 0.72–0.85 with more variance.

**4. The smoke is the only V2-only verdict — §2.1/halt-case, not §2.3.** That's 1/10 for the framework's primary metric (per §3.4). With N=10 and no replication, 95% CI is ±~19%, so the point estimate is uninformative on its own. Importantly, smoke-pr-31 is an **in-repo** PR — its halt is the §2.1 hard-PR-arbiter-silencing case (the loop exhausts rounds without satisfying the gate), not the §2.3 cross-repo-fix-step-failure case. The §2.3 premise is **not exercised by any row in this corpus** because convergence-downgrade clears the gate before §2.3's halt path triggers (see observation 2). The two `block_pending_fixes` disagreements (pac-76, pac-78) are V2-surfaces-finer-grained-verdict evidence, not §2.3 fix proofs.

### §7.4 Caveats

- **N=1 per PR with no replication.** Provider rate-limit variance, cluster assembly noise, and stochastic prompt sampling all confound any single-run comparison. See `project_smoke_v1_v2_divergence_2026_05_11.md` for the worked example on the smoke.
- **Cost falsifier (§3.5) not computed in this pass.** Both V1 and V2 use the same fleet dispatch; only the deliberator step differs in cost. The current dispatcher does not surface per-arbiter token counts in `comparison.json`; this is a TODO for §6 aggregation extension.
- **No human-citation data.** ADR 021's action-signal falsifier (≥30% V2 verdict citation in human merge/decline decisions) requires field telemetry from real review sessions. This batch was mechanical comparison, not in-the-wild usage.
- **Convergence-downgrade interaction not isolated.** Every run hit the demote rule (smoke: 4 clusters; pac-78: 8 clusters). The V1 vs V2 verdict differences observed are confounded by the demote rule's interaction with cluster assembly noise.

### §7.5 Pre-committed falsifier read

Per ADR 021 §Falsification criteria (Read 2026-05-11 before drafting this section):

> "**Action-signal falsifier:** if at M4+ telemetry, per-round verdicts on `halt` cases (the §2.1 problem this fixes) are NOT cited in human reviewer's merge/decline decisions at ≥30% rate, the per-round shape adds noise without action signal."

This dataset has 1 halt case (smoke-pr-31) where V2 emitted a verdict V1 did not. Citation by a human reviewer is not measured here — out-of-scope for this batch. **The action-signal falsifier is neither fired nor cleared by this data.**

> "**Cost falsifier:** if per-round arbiter inflates per-PR LLM costs by >2× vs ADR 005's pattern without proportional reviewer-cost reduction (per ADR 006's dual-axis trust metric), the cost is not justified."

Per-arbiter cost not captured in this batch (see §7.4 caveat). **Cost falsifier is neither fired nor cleared.**

Pre-committed thresholds remain intact for the M4 calibration spec (see PR #55, `docs/specs/2026-05-11-m4-deliberator-efficiency-design.md`).

## §8 Falsification connection (per ADR 021 §ADR 015 self-classification)

Once §7 is populated, the data feeds the **action-signal falsifier**:

> If at M4+ telemetry, per-round verdicts on `halt` cases (the §2.1 problem this fixes) are NOT cited in human reviewer's merge/decline decisions at ≥30% rate, the per-round shape adds noise without action signal.

This framework captures the LLM-side data (do V2 verdicts arrive on halt cases?). The human-side citation rate requires field telemetry from real review sessions and is downstream of M4 calibration spec (TBW per ADR 002 §Trigger to revisit).

Combined with the cost falsifier (§3.5 data) — if V2 inflates cost >2× without proportional human-cited value — ADR 021 has its two pre-committed revert conditions instrumented.

## §9 Methodology note (per ADR 011)

This document and the script `scripts/run-verdict-comparison.sh` are **infrastructure** for empirical comparison. They do not themselves produce validation evidence. Verdict-vs-verdict agreement metrics are at most a **prior on whether V2 is doing something different**, not validation of correctness. Correctness vs ground-truth labels requires M4 calibration corpus (separate spec, not yet authored).

This framing is mandatory: per ADR 011, any reading of §7 results as "V2 validated" or "V1 falsified" without M4 calibration backing is a category error. The framework is operational dogfood, not science.

## §10 Open follow-ups

- ~~**§7 fill-in**: requires N≥10 real runs.~~ **Done 2026-05-11** (see §7 above).
- **Aggregation tooling**: §6 jq query is a starting point; per-cluster overlap analysis + per-arbiter cost extraction are real gaps (cost falsifier currently uncomputable from `comparison.json` alone — see §7.4).
- **N>1 per PR replication study**: this batch was N=1 per cell. Stochasticity (provider rate-limit drops, cluster assembly variance) confounds single-row reads. A 3-sample-per-PR replication on the same fixtures would let us separate V2 §2.3 fix signal from cluster-assembly noise. ~6-9h additional wall + ~$3-6 OpenRouter.
- **M4 calibration corpus** (PR #55, `docs/specs/2026-05-11-m4-deliberator-efficiency-design.md`): the canonical falsification surface; this comparison framework is upstream. M4-β phase will absorb this batch's records as part of its in-the-wild anchor (10 PRs of in-house slot in M4 spec §3).
- **V2 default flip decision**: redesign spec §7 phase 3 — depends on §7 results AND a replication pass AND action-signal field telemetry. **This batch alone is insufficient signal** to flip the default; the data is consistent with V2 surfacing finer-grained verdicts but does not rule out cluster-assembly stochasticity as the source.

## §11 Revision log

- v0.1 (2026-05-10): framework + script + template (this PR). §7 empty pending N≥10 runs.
- v0.2 (2026-05-11): **§7 populated** with N=10 (1 smoke + 9 batch). Key findings: V1 over-approves (9/9 approve in batch); V2 disagrees on 2 largest cross-repo PRs with `block_pending_fixes`; 1 V2-only verdict (smoke halt); cost falsifier uncomputable from current `comparison.json` schema. Pre-committed ADR 021 falsifiers neither fired nor cleared — both require data this batch did not capture (per-arbiter cost; human-citation rate).
- v0.3 (2026-05-11): **§7 attribution corrections** per PR #58 Claude-review feedback. (1) pac-78 row notes corrected: V1 converged via convergence-downgrade clearing the gate (NOT halt); V2 halted plateau_detected then emitted block_pending_fixes anyway. (2) smoke-pr-31 reclassified from "§2.3 fix candidate" to "§2.1/halt-case fix candidate" — smoke is in-repo halt, not cross-repo §2.3. (3) §7.3 obs 2 expanded: all 5 cross-repo PRs produced V1=`approve` (not `absent`), directly contradicting ADR 021 §2.3's premise. Probable mechanism: convergence-downgrade (PR #34) cleared `unresolved_p0_p1_count` before round 3, opening the gate. True §2.3 proof requires a cross-repo PR where convergence-downgrade does NOT fully clear P0/P1 — not present in this corpus.
