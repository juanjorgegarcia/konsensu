# 13-Probes → consensus-review v1 Parameter Evidence Extraction

> Systematic mapping of every research probe to the v1 design parameters it informs.
> Built from three research artifacts:
> 1. `docs/research/cross-vendor-trust-survey-findings.md` (44KB, Claude single-model 13-probe survey)
> 2. `docs/archive/2026-05/octo-research-13-probes-findings.md` (10KB, multi-AI literature synthesis via octo)
> 3. `docs/research/2026-05-01-consensus-review-v1-discover-synthesis.md` (16KB, multi-AI design-space synthesis 2026-05-01)
>
> Status: **v0 hypotheses confirmed for ship**. M4 calibration validates / refines specific magnitudes; shapes are research-grounded.

## Why this doc

The v1 spec for `consensus-review` defines a scoring pipeline with four parameters whose values must be set somehow:

- **(a)** Merge / continue thresholds (e.g., score ≥ 85 → mergeable)
- **(b)** Severity weights for finding penalty (e.g., P0 × 9.5)
- **(c)** Cross-vendor multiplier shape (e.g., sqrt(distinct_lineages) × cultural bonus)
- **(d)** Score timing pre/post-arbiter (two-step)

User feedback (2026-05-01 brainstorming): "I want solid decision choices, they should be based on the extensive research that we have done." This doc is the answer — every parameter ships as a **v0 pre-registered hypothesis** with explicit citation chain back to the 13 probes.

## Per-probe synthesis

| # | Probe title | Findings essential for v1 parameters | Parameter relevance |
|---|---|---|---|
| 1 | Trust as root cause for autonomous code agent adoption | METR/Devin postmortems → verification cost dominates wall-clock benefit. Trust ≠ capability (orthogonal axes). | (a) frame: optimize FN over FP |
| 2 | Solution mechanisms to increase LLM trust | MoA/Multi-Agent Debate (Du 2305.14325, Zhang 2024) → **disjoint verification** mandatory: separate Actor/Critic avoids correlated blind spots. | (d) two-step structure (cross-vendor = Actor, arbiter = Critic) |
| 3 | Cross-vendor consensus gap analysis | No published Western+Eastern code-review studies. Spec R M3 is the first empirical demonstration. **No formal mathematical model of epistemic orthogonality for LLM lineages exists** (research gap explicitly named). | (c) we're proposing a model, not deriving from prior |
| 4 | Measurement frameworks and benchmarks | "Per-finding precision = **must measure ourselves**" (line 115). ECE = standard. Cost-per-finding = research gap. | (a) + (b) — directly defines what M4 measures |
| 5 | Market state for autonomous coding products | CodeRabbit / Greptile / Qodo / Ultrareview = **all single-model**. **No competitor publishes precision/recall numbers.** | (a) no industry baseline for thresholds |
| 6 | Devil's advocate: stress-test the trust thesis | Scenarios where cross-vendor doesn't help: latency-critical, formal-ground-truth, correlated-ensembles. Pro argument: "disagreement between models is itself an explainability signal." | (a) thresholds don't apply to interactive flows; (d) score components must be inspectable |
| 7 | Self-elaboration / self-refinement deep-dive | **Huang 2310.01798**: "Without external signal, LLM self-correction often degrades on hard tasks." Within-Anthropic Jaccard 0.13 vs cross-vendor ≤0.05. Cross-vendor targets **systematic blind spots in training corpus**, self-refinement targets stochastic noise — structurally different failure modes. | (c) shape = sqrt of distinct lineages (rare agreement = high signal); (d) two-step (arbiter alone = degraded mode) |
| 8 | Documentation & reproducibility patterns | Pre-registration as credibility multiplier (rare in ML, high signal). ADR + empirical citation pattern. | meta — ship parameters as pre-registered hypothesis |
| 9 | Living-results: publishing ongoing telemetry | Pattern: separate methodology (preprint) from current numbers (live page). Promptfoo / OTel / Langfuse standard. | (next §) telemetry shape; score components must be independently citable |
| 10 | Cross-vendor benefits across dev lifecycle | Cross-vendor net positive on **verification phases** (review, test design, completeness audit), net negative on **generation phases** (impl, refactor). | role-based dispatch (already in design); (a) thresholds apply to verification only |
| 11 | Compounding failure modes & trust propagation | "PR review gate — last cheap intervention before merge. Where ROI is fastest." | (a) thresholds **must** prioritize avoiding bad merges (FN >> FP cost asymmetry) |
| 12 | Eastern LLM landscape & cross-cultural ensembles | Eastern models train on **30-50% Chinese pre-training tokens** vs Western <5%. RLHF labeling pools differ. **Eastern more aggressive in flagging issues** (Kimi 20 findings vs Claude-Opus 2 on PR #29) — RLHF "be helpful by being honest" vs Anthropic constitutional "be harmless by hedging". | (b) per-vendor severity offset (NEW); (c) cross-cultural bonus quantification |
| 13 | Free-first hypothesis | Spec R M3 +444% achieved at **$0 marginal**. Tail use cases for paid frontier: long-horizon planning, novel synthesis, latency. **Two-tier policy** (free default, paid as Nth voter optional). | preset config; (a) tier-dependent thresholds (zero_cost stricter) |

## Per-parameter evidence chain

### (a) Thresholds 85/60

**Probes informing**: 1, 4, 5, 6, 11, 13.

**Evidence chain:**

- **Probe 4** (`survey.md:115`): "Per-finding precision = **must measure ourselves**" — confirms no published baseline. Hypothesis territory.
- **Probe 5** (`survey.md:131-141`): all competitors single-model; Ultrareview mono-lineage. **No competitor publishes precision/recall.** Industry baseline absent.
- **Probe 11** (`survey.md:305`): "PR review gate — last cheap intervention before merge. Where ROI is fastest." → optimize **FN >> FP**: a missed bug costs production incident; a false flag costs reviewer minutes.
- **Probe 13** (`survey.md:372-379`): two-tier product policy table justifies **tier-dependent thresholds** — `zero_cost` may use stricter (escalate sooner since free voices have unmeasured precision); `max` looser (paid voices add precision, can be more permissive).
- **Probe 6** (`survey.md:166-171`): cross-vendor doesn't help in latency-critical flows → konsensu thresholds **only apply to async PR review**, not interactive/IDE.
- **Anthropic March 2026** (gemini d1, discover): 16% → 54% review coverage with **<1% FP** at their internal threshold. Used as proxy target for our calibration.

**v0 hypothesis:**

```json
"zero_cost": {
  "merge_threshold": 85,
  "continue_threshold": 60,
  "_fn_fp_asymmetry": "tune toward higher recall (catch more) over precision",
  "_target_fp_rate": "≤1% (Anthropic Mar 2026 baseline)"
},
"max": {
  "merge_threshold": 80,
  "continue_threshold": 55,
  "_rationale": "paid voices add precision → can be slightly looser"
}
```

**What this evidence does NOT determine:**
- Specific numbers (85, 60, 80, 55) are placeholders. The 25-pt gap (60→85) magnitude is hypothesis (could be 20 or 30).

**M4 calibration protocol:**
50-PR labeled corpus → ROC analysis at thresholds {65/40, 75/55, 85/60, 90/70} → asymmetric loss function (FN cost = 5 × FP cost) → pick pair maximizing F1 ∩ FP ≤ 1%.

---

### (b) Severity weights — CVSS-shape + per-vendor offset

**Probes informing**: 4, 12.

**Evidence chain:**

- **Probe 4** (`survey.md:115-117`): per-finding precision/recall on human-labeled review = primary calibration target. Must measure ourselves.
- **Probe 12** (`survey.md:333-336`): "Eastern models may be **more aggressive in flagging issues** because RLHF 'be helpful by being honest about problems' weighs differently than Anthropic constitutional 'be harmless by hedging' register." Spec R confirms volume difference (Kimi 20 findings vs Claude-Opus 2 on PR #29). **Quality (precision) of extra findings unmeasured.**
- **CVSS framework** (copilot d3 cite, discover §10.2): industry-standard 0-10 severity scale since 2007. Critical 9-10, high 7-9, medium 4-7, low 0-4. Implied weight ratios ~5:4:3:1.

**v0 hypothesis (THREE-LAYER):**

```python
# Layer 1 — Structural severity normalization (per claude-sonnet d7 KEY-3)
severity_normalized = f(category, code_path_type, scope, specificity)
# Examples:
# category=security AND code_path=auth → at-least-P1
# test-only changes → downgrade by 1
# has_concrete_repro → match provider's claim minimum

# Layer 2 — Per-vendor offset (NEW per Probe 12)
severity_calibrated = severity_normalized + per_vendor_offset[provider]
# v0 priors (calibrate in M4):
per_vendor_offset = {
    # Western frontier (RLHF "harmless by hedging") — calibration neutral
    "claude":         0.0,
    "codex":          0.0,
    "gemini":         0.0,
    "copilot":        0.0,
    # Eastern open-weights / OpenRouter free Eastern (RLHF "honest by flagging")
    "openrouter:free_qwen_coder":          -0.5,
    "openrouter:free_eastern_large":       -0.5,
    "openrouter:free_minimax":             -0.5,
    "openrouter:free_hy3":                 -0.5,
    "openrouter:free_ling":                -0.5,
    "ollama:qwen":                         -0.5,
    "ollama:deepseek_r1":                  -0.3,
    "ollama:deepseek_coder":               -0.3,
    # Open-weight Western (Mistral, Llama, Phi) — neutral
    "ollama:mistral":  0.0,
    "ollama:phi":      0.0,
    "ollama:nemotron": 0.0,
}
# Negative offset = "this provider tends to inflate severity → discount its claim by 0.5 levels"
# round to nearest valid severity for weighting

# Layer 3 — Weights (CVSS shape)
weights = {"P0": 9.5, "P1": 8.0, "P2": 5.5, "P3": 2.0}
severity_penalty = sum_findings(weights[round(severity_calibrated)])
```

**Why CVSS shape (not arbitrary):** 18 years of empirical calibration data on what severity ratios make sense for security vulnerability prioritization. Review-finding severity is broader (logic bugs, perf, etc.) but the cognitive shape "critical >> high >> medium >> low" maps directly. CVSS ratios more conservative than naive linear (5:4:3:1 vs 4:3:2:1) — emphasizes critical less aggressively than my earlier 25:10:2 placeholder.

**Why per-vendor offset (NEW):** Probe 12's RLHF differential is qualitative but specific — Eastern models flag more aggressively. Spec R primary data confirms volume delta. The -0.5 / -0.3 priors are starting hypotheses; precise per-vendor offset is M4 target.

**What this evidence does NOT determine:**
- Exact per-vendor offsets (-0.5 vs -0.3 vs -0.7) — Probe 12 qualitative, not quantified
- Whether CVSS ratios transfer cleanly from vulnerability scoring to general code-review findings

**M4 calibration protocol:**
For each labeled finding by provider p with severity_normalized s and human ground-truth severity g:
- Compute precision rate per (provider × severity_level).
- Derive offset[p] = mean(g - s) for findings flagged by p.
- Validate offset stability via bootstrap CI.

---

### (c) Cross-vendor multiplier — sqrt(distinct_lineages) × cultural × same-region

**Probes informing**: 3, 7, 12.

**Evidence chain:**

- **Probe 7** (`survey.md:202`): "Anthropic models' internal disagreement (opus×sonnet Jaccard 0.13) is non-zero — but cross-lineage disagreement (most pairs ≤0.05) is much larger." → **cross-vendor agreement is empirically rare** (5% of finding pairs cross paths) → high-signal when it occurs.
- **Probe 7** (`survey.md:198-200`): "Self-refinement targets stochastic generation noise; cross-vendor consensus targets systematic blind spots in training corpus" — **structurally different failure modes**. Additivity is structural not coincidental.
- **Probe 12** (`survey.md:327-331`): Training data composition: Eastern 30-50% Chinese, Western <5%. RLHF pools differ (Western: Scale AI / Surge / in-house English; Eastern: in-house Chinese pools). **Cross-cultural lineage diversity is the strongest orthogonality dimension** in current ensemble inventory.
- **Probe 3** (octo-13-probes §4.1 RQ4): "The field lacks a formal mathematical model of epistemic orthogonality for LLM lineages." We're proposing one.
- **Popularity Trap** (gemini d1, discover §10.1): "homogeneous ensembles converge on syntactically plausible but semantically wrong answers" — supports same-region penalty.
- **Dawid-Skene** (copilot d3): independent annotator votes multiply confidence linearly under independence.

**v0 hypothesis:**

```python
WESTERN_LINEAGES = {"anthropic", "openai", "google", "github_copilot", "meta", "mistral", "microsoft_phi", "nvidia"}
EASTERN_LINEAGES = {"alibaba_qwen", "deepseek", "moonshot_kimi", "zhipu_glm", "minimax", "tencent", "inclusionai", "01ai_yi"}

def lineage_of(provider_id: str) -> str:
    # Maps "openrouter:free_qwen_coder" -> "alibaba_qwen", etc.
    # Mapping table maintained alongside lineages.json.

def multiplier(findings_in_cluster: list) -> float:
    lineages = {lineage_of(f.provider) for f in findings_in_cluster}
    distinct = len(lineages)
    
    has_western = any(l in WESTERN_LINEAGES for l in lineages)
    has_eastern = any(l in EASTERN_LINEAGES for l in lineages)
    
    base = sqrt(distinct)  # 1→1.0, 3→1.73, 5→2.24, 8→2.83
    
    if has_western and has_eastern:
        return base * 1.3   # cross-cultural bonus
    elif distinct >= 3:
        return base * 0.9   # same-region penalty (Popularity Trap mitigation)
    else:
        return base
```

**Why three layers (not flat sqrt):**
- **sqrt** (not log, not linear): Probe 7 Jaccard data argues cross-vendor agreement is rare → sub-linear (log) UNDER-weights signal; super-linear (linear) over-amplifies single bug flagged by all 16 providers. sqrt is the compromise.
- **Cross-cultural bonus 1.3** (was 1.2 in earlier draft): Probe 12 RLHF + training-data differential is stronger evidence than I initially weighted. Bumped to 1.3.
- **Same-region penalty 0.9** (NEW): operationalizes Popularity Trap — 5 Western lineages agreeing carries 10% discount vs same N including Eastern voices.
- **Distinct lineages, not raw providers** (Popularity Trap evidence): 3 Anthropic models = 1 lineage's vote. Always count distinct lineages.

**What this evidence does NOT determine:**
- Exact bonus value (1.3 vs 1.2 vs 1.5) — qualitative claim quantified arbitrarily.
- Same-region penalty magnitude (0.9 vs 0.85 vs 0.95).
- Whether distinct == 1 should still get penalty (currently no — only N≥3).

**M4 calibration protocol:**
For each labeled finding cluster, compute correlation between:
- `(distinct_lineages, has_cross_cultural)` and `human_precision_rating`.
- If `has_cross_cultural` is significant predictor independent of `distinct_lineages`, bonus validated.
- Compare F1 with bonus = {1.0, 1.2, 1.3, 1.4, 1.5}; pick best.

---

### (d) Score timing — Two-step (pre-arbiter base + arbiter ±20)

**Probes informing**: 2, 6, 7, 9.

**Evidence chain:**

- **Probe 7** (`survey.md:190`): Huang 2310.01798: "Without external signal, LLM self-correction often **degrades** on hard tasks." Arbiter doing meta-reasoning over findings WITHOUT cross-vendor signal as ground-truth = exactly this degraded mode.
- **Probe 2** (octo-13-probes §2.2): MoA/Multi-Agent Debate literature mandates **disjoint verification** — Actor/Critic separation. Translates: cross-vendor signal (Actor) → arbiter (Critic) two-step. Arbiter alone collapses to mono-Critic.
- **Probe 6** (`survey.md:159`): "Disagreement between models is itself an explainability signal" — pre-arbiter score IS that signal in numeric form. Bundling into arbiter-only verdict obscures the moat.
- **Probe 9** (`survey.md:243-247`): living-results pattern separates methodology from current numbers; each component independently citable. Pre-arbiter score and arbiter adjustment are independent telemetry artifacts.
- **Kadavath et al. 2207.05221** (`survey.md:25`): "LLMs can self-report confidence with non-trivial calibration on factual QA, but **calibration degrades under chain-of-thought / agent settings**" — arbiter doing CoT meta-reasoning is calibrationally weakest mode.

**v0 hypothesis (no change from prior brainstorm):**

```python
# Step 1 — Pre-arbiter base score (cross-vendor signal sets floor)
base_score = 100 - severity_penalty * multiplier + improvement_bonus
base_score = clamp(base_score, 0, 100)

# Step 2 — Arbiter adjustment (Critic role, modulates within bounded range)
# arbiter_confidence ∈ [0, 1]; arbiter_verdict ∈ {+1 approve, -1 decline, 0 abstain}
arbiter_adjustment = arbiter_confidence * 20 * sign(arbiter_verdict)

# Step 3 — Final
final_score = clamp(base_score + arbiter_adjustment, 0, 100)
```

**Why ±20 magnitude:**
- ±10 too small: arbiter can't flip merge → escalate at boundary (85 → 75 still > continue_threshold 60).
- ±30 too large: arbiter can override clear cross-vendor signal (50 → 80 = merge despite findings).
- ±20: preserves cross-vendor floor for clear signals (50 → 30-70 still escalates), allows boundary flip (85 → 65-105 = escalate or merge appropriately).

**What this evidence does NOT determine:**
- Exact ±20 magnitude — derived from threshold geometry (60/85 thresholds), not empirical.
- Whether `arbiter_confidence` comes from arbiter self-report or external proxy (consistency across multiple arbiter runs?).
- Whether `improvement_bonus` shape (linear in delta, capped at +5 pts) is right.

**M4 calibration protocol:**
- Ablate (a) base only, (b) arbiter only, (c) two-step variants with ±10/20/30. F1 vs human label.
- Hypothesis: F1(c±20) > F1(c±10) > F1(a) > F1(b±anything).
- If arbiter_confidence self-report is poorly calibrated, replace with external proxy (e.g., agreement rate between two arbiter runs).

## Honest summary table

| Parameter | Shape grounded? | Numbers grounded? | Primary M4 target |
|---|---|---|---|
| (a) thresholds | ✅ FN/FP asymmetry from Probe 11; tier-dependent from Probe 13 | ❌ specific values placeholders (only Anthropic <1% FP as proxy) | thresholds 85/60; gap magnitude |
| (b) severity weights | ✅ CVSS shape (industry standard) + per-vendor offset structure (Probe 12 differential) | ❌ exact offsets per vendor (Probe 12 qualitative only) | per-vendor offset values |
| (c) multiplier | ✅ sqrt(distinct) from Probe 7 Jaccard data; cross-cultural bonus from Probe 12; same-region penalty from Popularity Trap | ❌ exact magnitudes (1.3, 0.9) | bonus + penalty magnitudes |
| (d) score timing | ✅ two-step from Probes 2+7+9 disjoint verification; cross-vendor floor + arbiter modulation | ❌ exact ±20 magnitude (geometric reasoning, not empirical) | adjustment magnitude |

**Every shape has explicit citation chain to the 13 probes. Every magnitude is hypothesis (v0) → calibrate via M4.**

## v0 → v1 lifecycle

This is **v0** — pre-registered hypothesis state.

**v0 ships (consensus-review v1 spec):**
- All four parameters with values from this doc.
- Telemetry schema captures all components separately (severity_penalty, multiplier breakdown, base_score, arbiter_adjustment, final_score) so post-hoc re-scoring with different weights is feasible without re-running providers.
- `lineages.json` carries `_hypothesis` annotations per parameter pointing back to this doc.

**M4 → v1+ calibration cycle:**
- Run consensus-review on labeled corpus (50 PRs minimum, target 100).
- Each labeled finding gets ground-truth severity + accept/reject decision from 2 human reviewers.
- Fit each parameter's specific magnitude against ground truth.
- v1+ values published with calibration data; v1 spec can ship updated values as numerical revision while preserving overall shape.

**Pre-registration discipline:**
- Document v0 values + M4 protocol BEFORE collecting M4 data (this doc satisfies that).
- Decision rule for each parameter declared in advance: "if F1(observed) > F1(v0) by ≥0.05, update parameter; else preserve v0 as ground-truth-validated."
- Mirrors Spec R H1 pattern (`docs/specs/cross-model-review-delta-study.md` pre-registered H1/H0 before M2).

## References to forward artifacts

- `docs/specs/2026-05-01-consensus-review-v1-design.md` — the spec these parameters live in (TBW)
- `docs/specs/cross-model-review-delta-study-v2.md` — M4 calibration spec (TBW; will follow Spec R H1 pre-registration template)
- `~/.claude-octopus/config/lineages.json` — runtime config; will gain `_hypotheses` annotations referencing this doc

## References to source research

- `docs/research/cross-vendor-trust-survey-findings.md` — 13-probe survey (Claude single-model, kuroboto era)
- `docs/archive/2026-05/octo-research-13-probes-findings.md` — multi-AI literature synthesis via octo
- `docs/research/2026-05-01-cli-and-model-inventory.md` — runtime CLI/model inventory
- `docs/research/2026-05-01-consensus-review-v1-discover-synthesis.md` — multi-AI design-space synthesis (this session)
