# Internal consistency is not verification

**Date:** 2026-09-13

## What

Checking that a paper's reported numbers add up tests transcription and
arithmetic. It says nothing about whether those numbers describe what the
authors' experiments actually produced.

## Why it mattered

konsensu's evidence base leaned on c-CRAB's union figure, and the support
offered for trusting it was that its Venn region counts summed exactly to its
reported total. That was described as "verified". It was not. A paper whose
pipeline misfired, whose tool labels were swapped, or whose numbers were
adjusted by hand would produce a sum that adds up identically.

The same weak check was then used in both directions — to accept c-CRAB's
numbers, and to wave away a third party's complaint about c-CRAB's data. One
check cannot do both jobs.

## Evidence

Caught by Juan, 2026-09-13:

> "we did not look into the data itself, we only made up a sum that they were
> showing. its like trusting then."

Sequel the same afternoon: c-CRAB does release a full replication package
(github.com/c-CRAB-Benchmark/dataset, 17.9 MB — pipeline code, stage0–stage4
funnel JSONL, and four per-tool result archives). Its `summary.json` stage 4
reports 184 instances / 234 comments, reconciling with the paper. So the
numbers are checkable — which was not known when they were called verified.

Contrast: `2604.19049` claims artifacts as arXiv ancillary files;
`arxiv.org/src/2604.19049/anc` returns "No Ancillary files". `2606.15689`
claims a public release and gives no URL anywhere.

## Theoretical parallel

The distinction between internal validity and construct validity. An
arithmetic check is a consistency check on the reported representation; it
does not reach the construct the numbers claim to measure.

## How to apply it

Three distinct verbs, never interchanged:

- **consistent** — the reported numbers agree with each other
- **reproducible** — the released artifacts regenerate the reported numbers
- **verified** — we ran it and got the same thing

Use the weakest one that is true.

## What would falsify it

Nothing — it is a definitional distinction. The operational risk is the
opposite failure: refusing to use any published number without full
reproduction, which would make literature review impossible. Grade the claim,
do not discard it.
