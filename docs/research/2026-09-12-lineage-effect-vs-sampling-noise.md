# Lineage effect vs. sampling noise — first control measurement

**Date:** 2026-09-12
**Status:** ⚠️ **PARTIALLY RETRACTED the same day.** The observational result below
did not replicate when a clean control was run. See §Clean control at the end
before using any number from this document.
**Measured from:** the recovered `runs/` corpus (137 `aggregated.jsonl`, 1 635 findings,
89 runs, 16 lineages). Raw per-provider findings read from `round-N/review/*.jsonl`.

## The question

konsensu's headline claim is that different vendor lineages find structurally
different bugs, so the cross-vendor union surfaces far more than any single
vendor ("+444% unique P0/P1", Spec R H1).

The obvious attack on that claim: **LLM output is stochastic.** If you run the
*same* model twice you also get different findings. If run-to-run variance is
as large as cross-lineage variance, then "different lineages find different
bugs" is a restatement of "sampling is noisy", and the +444% is a temperature
artifact rather than a property of vendor lineages.

This attack is not hypothetical. SWR-Bench (arXiv:2509.01494, v1 2025-09-01,
Peking University + Northwestern Polytechnical, 1000 PRs) reports 36
overlapping change-points across different LLMs versus 27 across five runs of
the *same* model.

**Correction 2026-09-12 (later the same day):** an earlier draft of this
document cited SWR-Bench as "PACM SE / FSE, 2026-06-05" — wrong date, wrong
venue — and claimed "no published work separates the two effects." **That
claim is false.** See §Prior work below. The separation has been published at
least three times, and the published results do not agree with the measurement
in this document.

## Method

Jaccard similarity between finding sets, where a finding's identity is

```
file_path (or "holistic") | category | code_path_type
```

The shipped `content_hash` was **not** used: it also hashes the LLM-authored
`title`, which collapses cross-lineage merge rate to 0.4% (see
`docs/STATE-2026-09.md`) and would trivially guarantee the answer.

Two populations compared:

- **A — cross-lineage, within one run-round.** Every pair of distinct lineages
  that produced findings in the same round of the same run. Same diff, same
  moment, different vendor.
- **B — same lineage, same diff, different run.** The control. 25 of the 49
  distinct diffs in the corpus were reviewed more than once, which makes this
  measurable without new dispatch. Round 1 only.

## Result

| population | pairs | mean Jaccard | median |
| --- | --- | --- | --- |
| A — different lineages, same run | 1 207 | **0.252** | 0.000 |
| B — same lineage, same diff, different run | 105 | **0.459** | 0.400 |

**A lineage agrees with itself roughly 1.8× more than it agrees with another
lineage.** The lineage effect is larger than run-to-run variance, so
cross-vendor divergence is not purely a sampling artifact.

The median of population A is 0.000: more than half of all cross-lineage pairs
share no finding at all under this identity function.

## Confound — read before citing

Many of the repeat runs in population B are the `v1` / `v2` **prompt variants**
of the same PR (the `comparison-batch-*` runs). Those pairs differ in prompt as
well as in sampling, which should *depress* B relative to a clean same-prompt
repeat.

This makes 0.459 a **conservative** estimate of same-lineage self-agreement,
and therefore makes the A-vs-B gap a conservative estimate of the lineage
effect. It does not invalidate the direction of the result, but it does mean
the effect size is not yet trustworthy.

A clean control requires: one model, one prompt, N samples on the same diff.
That runs on `claude` alone, which is the one provider CLI still working as of
2026-09-12.

## Why this matters

As of 2026-09-12 the cross-vendor review *mechanism* is commodity — Mozilla.ai's
Star Chamber (2026-02-22), 2ndOpinion, `ignite-corp/ai-dev-pr-review`, and
CodeRabbit's multi-lab ensemble all predate or match konsensu's pipeline.
arXiv:2606.15689 (2026-04-09) benchmarked konsensu's exact lineage mix and
concluded the opposite — that ensembles hurt F1 because models "largely detect
the same bugs".

Separating the lineage effect from sampling noise is, as far as the 2026-09-12
prior-art sweep found, **unpublished**. It is also the measurement that decides
whether konsensu's central claim survives. This document records the first
evidence that it does.

## Clean control — run 2026-09-12 evening. It did not replicate.

Population B above was confounded by prompt variants, so a clean control was
run: **one model (`claude`), one prompt, one diff (`bugsinpy/pandas-1`), five
independent invocations.**

First, a prerequisite finding: `lib/dispatch-claude.ts:93` writes
`temperature: 0.0` into the metadata record, but the actual subprocess at line
136 is `spawn("claude", ["-p", "--model", model, "--print"])` — **no
temperature is ever passed to the CLI.** The recorded `invocation_params` is
fiction. Sampling runs at CLI default, so run-to-run variance is real and
measurable.

Result:

- **2 of 5 runs produced zero findings at all.**
- The 3 runs that produced findings produced 1, 2, and 2 findings respectively.
- Pairwise Jaccard across those 3 runs: **n=3, mean 0.111, min 0.000, max 0.333.**

That is *lower* than the cross-lineage figure of 0.252 from population A. Taken
at face value, it inverts the conclusion above: same-model run-to-run variance
would be as large as cross-lineage variance, and the lineage effect would be
sampling noise after all.

**It should not be taken at face value.** Three reasons:

1. **n=3 pairs.** No conclusion of any kind is supported.
2. **1–2 findings per run.** Jaccard over sets this small is quantized to
   {0, 0.333, 1.0}. It is not a continuous measure at this scale.
3. **The identity function fails visibly here.** Two runs produced what a human
   reads as the same finding:
   - `P1 … is_string_dtype now always False for Categorical dtype, even string categories`
   - `P2 … Categorical dtype now always excluded from is_string_dtype, even with string categories`

   Same bug, different wording, different severity — and the key
   `path|category|code_path_type` separated them. Two other runs both reported
   "no test included in diff" and were likewise split. **Measured disagreement
   here is mostly identity-function failure, not model disagreement.**

## Prior work — the control HAS been run, and it goes against us

Established by literature sweep 2026-09-12. The first item was verified
directly from the arXiv abstract; the rest are as reported by the sweep.

**arXiv:2607.21656 — "Cross-Model LLM Code Review: Should you use Claude to
review Codex or vice versa?"** (Xiang, Zhang, Zhang, Xu; 2026-07-22; Agentic SE
@ KDD'26). A controlled six-condition design: both solo baselines, both
cross-model orderings, **and both same-model orderings.** Verbatim from the
abstract:

> "Claude review raises Codex drafts from 71.6% to 89.7% (p_BH=.001); Codex
> self review raises them to 84.5% (p_BH=.022). The reverse direction does not
> pay off: Codex reviewing Claude drafts drops the pass rate from 91.4% to
> 82.8% (p_BH=.046), and Claude self review leaves the 91.4% baseline
> unchanged."

Cross-vendor gain **+18.1pp**; same-vendor self-review gain **+12.9pp**. The
same-model control reproduces **71%** of the cross-vendor gain. And the reverse
ordering is *negative*. The effect tracks **reviewer strength, not lineage
distance**: the stronger model helps the weaker one, and the weaker one harms
the stronger.

**arXiv:2509.01494 (SWR-Bench) Figure 6**, decoded from the paper's LaTeX
source by the sweep: cross-model mean pairwise Jaccard **0.324**, same-model
**0.346**; union/best-single 1.80× cross-model versus **2.06× same-model.** On
those statistics the two effects are near-identical, and the same model
repeated yields the *larger* relative union gain. Their headline "36 vs 27"
compares 5-way centre cells, which conflates set sizes.

**arXiv:2606.15762 (Snyk VulnBench JS 1.0)** runs the pure same-model arm: 5
repetitions × 5 configs. Recurrence separates signal from noise without any
second vendor — 134 of 158 reference-matched findings appeared in all five
runs, while 80 of 161 unmatched findings appeared in only one.

**arXiv:2603.25773** finds the opposite pattern on planted domain bugs: 19 of
20 cells are 0/5 or 5/5 (near-zero within-model variance), but Claude and Codex
had *identical* detection patterns, and the cross-vendor union added nothing
over the single best model.

### What this does to the measurement in this document

The 0.252-vs-0.459 result is not a first. It is a fourth measurement, it used
a weaker design than at least one of the others, and it disagrees with the
published ones. It should not be cited as novel, and the framing "the control
arm the field is missing" was wrong.

## Standing conclusion

Both numbers in this document are unreliable, for the same underlying reason:
there is no identity function that reliably decides when two findings are the
same finding. That defect sits upstream of every agreement, convergence, and
union measurement konsensu makes — including the +444% claim.

**The identity problem is prior to the lineage question.** It cannot be
measured around.

A valid control needs: a diff large enough to yield 10+ findings per run
(pandas-1 is 13 lines and yields 1–2), 10+ runs, and an identity function
validated against human judgement on a sample. None of those exist yet.

**And the literature now says the identity function is the actual gap.** Every
overlap, Jaccard, union and dedupe number in this field depends on a matcher,
and the 2026-09-12 sweep found **no paper that studies the matcher itself**.
The one paper that admits the problem is Snyk's (arXiv:2606.15762):

> "Different normalization choices change the exact percentages, which is why
> the signature is part of the chart handoff and reproducibility notes."

and, on its own scorer: *"The scorer is generous. It matches by vulnerability
type, not exact file, line, severity, or source-to-sink identity. A stricter
scorer would likely reduce model agreement scores."*

This also explains why our numbers disagree with SWR-Bench's. They anchor
identity to ground truth ("was this known change-point hit"); we anchor it to
finding attributes. **Two studies cannot be compared on overlap unless they
share an identity function, and none state one precisely enough to reuse.**

The local measurement that title-hashing collapses cross-lineage merge from
~26% to 0.4% is therefore a quantified instance of a published-nowhere
sensitivity. That, rather than the lineage effect, is the defensible
contribution available here.

## Reproduce

Identity function and populations A/B are computed directly from
`runs/**/round-*/review/*.jsonl` plus `metadata.json` (`pr_diff_sha256` groups
repeat runs of the same diff). No LLM calls required — the corpus is on disk.
The clean control requires 5 live `claude` invocations (~15s each).
