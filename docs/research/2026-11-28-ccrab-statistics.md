# c-CRAB matcher sweep: uncertainty estimates

Date: 2026-11-28, corrected 2026-12-01. Companion to FINDINGS.md, Result 1b.

> **Correction (2026-12-01).** The first version read every tool with Claude Code's
> field names. PR-Agent calls them `start_line` and `issue_content` and emits no
> `type`, so its 524 findings (15% of 3,528) entered with no line and no text. All
> numbers below are recomputed. The file/line rule changed most (28.4% to 34.4%);
> the 0% to 60.1% range did not change. Rules that use `type` cannot match PR-Agent
> with any other tool.

## Question

Result 1b reports that, on the same 3,528 c-CRAB findings, the cross-tool merge
rate ranges from 0.0% to 60.1% depending only on the identity function used to
group findings. This note asks how much of that is sampling noise across the
184 instances, and whether the differences between rules as detectors of
execution-verified agreement are larger than chance.

## Method

`scripts/ccrab-stats.py` (Python stdlib only) loads the data exactly as
`scripts/ccrab-matcher-sweep.py` does and reproduces its numbers (97/234 comments
resolved, 59/184 instances with execution-verified agreement, 3,528 findings).
All point estimates below are identical to the Result 1b table.

- **Merge rate CI.** Percentile bootstrap, 10,000 resamples, seed 20261128.
  The unit of resampling is the instance (findings within an instance are not
  independent); each resample recomputes multi-tool groups / groups as a ratio
  of sums.
- **Detector view.** For each rule, an instance is "claimed" if the rule forms at
  least one multi-tool group in it. Against the 59 verified-agreement
  instances this gives recall; on the other 125 it gives a "claims agreement"
  rate. Both get Wilson 95% intervals. Precision and F1 get percentile bootstrap
  intervals from the same instance resamples (resamples where a statistic is
  undefined are dropped).
- **Rule vs rule.** Two-sided exact McNemar tests (binomial on discordant
  instances) on the per-instance claimed/not-claimed decisions, run separately
  on the 59 verified-agreement and the 125 other instances. No correction for
  the 10 comparisons.

Reproduce: `python3 -I scripts/ccrab-stats.py <extracted c-CRAB root>`.

## Results

### Merge rate (95% instance-level bootstrap CI, 10,000 resamples, seed 20261128)

| identity function | groups | multi-tool groups | merge rate | 95% CI |
| --- | ---: | ---: | ---: | --- |
| `file │ type │ description[0:120]` | 3528 | 0 | 0.0% | [0.0%, 0.0%] |
| `file │ type │ line//10` | 2881 | 370 | 12.8% | [11.4%, 14.3%] |
| `file │ line//10` | 2015 | 693 | 34.4% | [31.8%, 37.2%] |
| `file │ type` | 2038 | 546 | 26.8% | [24.8%, 28.9%] |
| `file` | 919 | 552 | 60.1% | [56.4%, 64.1%] |

### Rule as a detector of execution-verified agreement (59 verified-agreement instances, 125 other instances)

| identity function | recall (detected) | 95% CI (Wilson) | other instances claimed | 95% CI (Wilson) | precision (lower bound) | 95% CI (bootstrap) | F1 | 95% CI (bootstrap) |
| --- | ---: | --- | ---: | --- | ---: | --- | ---: | --- |
| `file │ type │ description[0:120]` | 0/59 = 0.0% | [0.0%, 6.1%] | 0/125 = 0.0% | [0.0%, 3.0%] | n/a | n/a | 0.000 | [0.000, 0.000] |
| `file │ type │ line//10` | 54/59 = 91.5% | [81.6%, 96.3%] | 97/125 = 77.6% | [69.5%, 84.0%] | 35.8% | [28.2%, 43.7%] | 0.514 | [0.429, 0.596] |
| `file │ line//10` | 59/59 = 100.0% | [93.9%, 100.0%] | 123/125 = 98.4% | [94.4%, 99.6%] | 32.4% | [25.8%, 39.3%] | 0.490 | [0.410, 0.565] |
| `file │ type` | 59/59 = 100.0% | [93.9%, 100.0%] | 120/125 = 96.0% | [91.0%, 98.3%] | 33.0% | [26.3%, 39.9%] | 0.496 | [0.416, 0.570] |
| `file` | 59/59 = 100.0% | [93.9%, 100.0%] | 125/125 = 100.0% | [97.0%, 100.0%] | 32.1% | [25.5%, 39.1%] | 0.486 | [0.407, 0.562] |

Caveat: c-CRAB only tests 234 human review comments, so the other instances are not verified negatives. Precision is a lower bound; the other-instances column is an upper bound on spurious agreement. Precision/F1 are undefined when a rule claims no agreement (n/a); bootstrap CIs exclude resamples where the statistic is undefined.

### Pairwise exact McNemar tests on instance-level decisions (two-sided)

b = instances where only rule A claims agreement, c = only rule B. No multiple-comparison correction.

| rule A | rule B | verified-agreement: b / c | p | other: b / c | p |
| --- | --- | ---: | ---: | ---: | ---: |
| `file │ type │ description[0:120]` | `file │ type │ line//10` | 0 / 54 | 1.1e-16 | 0 / 97 | 1.3e-29 |
| `file │ type │ description[0:120]` | `file │ line//10` | 0 / 59 | 3.5e-18 | 0 / 123 | 1.9e-37 |
| `file │ type │ description[0:120]` | `file │ type` | 0 / 59 | 3.5e-18 | 0 / 120 | 1.5e-36 |
| `file │ type │ description[0:120]` | `file` | 0 / 59 | 3.5e-18 | 0 / 125 | 4.7e-38 |
| `file │ type │ line//10` | `file │ line//10` | 0 / 5 | 0.062 | 0 / 26 | 3.0e-08 |
| `file │ type │ line//10` | `file │ type` | 0 / 5 | 0.062 | 0 / 23 | 2.4e-07 |
| `file │ type │ line//10` | `file` | 0 / 5 | 0.062 | 0 / 28 | 7.5e-09 |
| `file │ line//10` | `file │ type` | 0 / 0 | 1 | 5 / 2 | 0.453 |
| `file │ line//10` | `file` | 0 / 0 | 1 | 0 / 2 | 0.500 |
| `file │ type` | `file` | 0 / 0 | 1 | 0 / 5 | 0.062 |

## Caveats

- **The 125 "other" instances are not verified negatives.** c-CRAB only has tests
  for 234 human comments. Tools may genuinely agree on issues outside those
  comments, so the "other instances claimed" column is an upper bound on spurious
  agreement and precision is a lower bound. The detector numbers should be read
  as "how a rule's claims line up with the agreement we can verify", not as a
  true false-positive rate.
- The bootstrap captures variation across instances only. It does not capture
  variation from re-running the tools (non-deterministic outputs), from
  c-CRAB's test generation, or from a different choice of benchmark.
- The [0.0%, 0.0%] bootstrap interval for the strict rule is degenerate: no
  resample can contain a multi-tool group because none exists. It says nothing
  beyond "0 of 3,528 groups".
- Wilson intervals at 0/n and n/n are informative upper/lower limits, not a
  claim that the true rate is exactly 0% or 100%.
- The McNemar p-values are not corrected for multiple comparisons; with 10
  pairs, a Bonferroni threshold would be 0.005. The conclusions below do not
  depend on borderline p-values.
- Merge rates are not comparable across rules as "better or worse"; they are
  descriptive of how much each rule groups.

## Interpretation

The main result of Result 1b holds up: the 95% intervals for the merge rate do
not overlap between the strict text rule (0.0%), the file/type/line rule (about
11-14%), the file/type rule (about 25-29%), the file/line rule (about 32-37%) and
the file-only rule (about 56-64%), so the 0%-to-60% spread is a property of the matcher, not of
which instances happened to be sampled. As detectors of the agreement c-CRAB can
verify, the strict text rule finds none of it (recall 0/59, upper 95% limit about
6%), and the McNemar tests show every looser rule finds significantly more.
But the looser rules also claim agreement on 78-100% of the other instances, and
their precision lower bounds (about 32-36%) sit close to the 32% base rate of
verified-agreement instances (59/184): a rule that flagged every instance would
score about the same. Among the three loosest rules the differences are small
and mostly not significant. What the statistics do not establish is how often
any rule's claimed agreement is actually wrong, because the "other" instances are
unverified; nor do they say anything about tools, benchmarks or matchers beyond
these five rules on this one dataset.
