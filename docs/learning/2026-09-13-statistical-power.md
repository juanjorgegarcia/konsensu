# Statistical power — small samples manufacture null results

**Date:** 2026-09-13

## What

Sizing a labeling study is not "label as many as I have patience for". The
number of items you label determines which differences you are *capable* of
detecting. Label too few and a real effect returns as "no significant
difference", which reads like evidence of absence and is not.

## Why it mattered

The singleton-vs-multi-lineage precision comparison is the experiment that
decides whether konsensu's union claim survives. Run underpowered, it returns
"no difference" whether or not a difference exists, and that null would have
been read as a result.

## Evidence

Comparing two proportions, at the conventional 5% false-positive rate and 80%
power:

| difference to detect | per group | total |
| --- | ---: | ---: |
| 20 percentage points (30% vs 50%) | ~96 | ~200 |
| 15 percentage points (30% vs 45%) | ~171 | ~340 |

Halving the difference you want to catch roughly quadruples the sample.

The required size depends on the true proportions, which are what the study
measures — hence a pilot of ~30 first, to estimate, then size properly.

Constraint discovered the same day: under konsensu's current identity function
there are only **7** multi-lineage clusters out of 1635. The comparison is not
runnable at all under that matcher, at any budget.
(`docs/research/2026-09-12-prior-art-and-thesis-status.md` §3, §5)

## Theoretical parallel

Statistical power, and the file-drawer problem. Cohen, *Statistical Power
Analysis for the Behavioral Sciences* (1988) is the standard reference.
Underpowered studies in software engineering are a known, documented problem —
see Dybå, Kampenes & Sjøberg, "A systematic review of statistical power in
software engineering experiments", *Information and Software Technology* (2006).

## How to apply it

State the smallest effect worth detecting **before** collecting data, compute
the sample from it, and report both in the paper. If the budget cannot reach
the required sample, say so and do not run the comparison — a null from an
underpowered design is not publishable and is not informative.

## What would falsify it

Nothing falsifies the arithmetic. What would change the application: if the
effect turns out to be very large (a 40-point gap), a much smaller sample
suffices, and the pilot is what reveals that.
