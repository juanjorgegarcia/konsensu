# konsensu: findings

*Juan Jorge Garcia · research conducted May–Nov 2026 · concluded*

## Question

Does dispatching the same code review to a panel of LLMs from different vendors
("lineages") find more real bugs, or produce a more trustworthy signal, than using a
single strong model?

## What was built

A pipeline that sends one diff to 13+ model lineages (Western frontier CLIs, Eastern
open-weights models, OpenRouter free tier), normalises their findings into a common
schema, clusters them across models, and stores every run as a replayable artifact.
It produced a corpus of 1,687 findings across 13 lineages.

## Result 1: agreement metrics are an artifact of the matching rule

Any claim of the form "model A and model B found the same bug", or "the union of
models finds X% more bugs", depends on a rule that decides when two findings are
the same finding. On identical findings, only that rule was varied:

| identity function | groups | multi-lineage groups | merge rate |
| --- | ---: | ---: | ---: |
| `path │ category │ code_path_type │ title[0:120]` (originally shipped) | 1588 | 7 | **0.4%** |
| drop title | 932 | 241 | 25.9% |
| `path + category` | 775 | 255 | 32.9% |
| `path` only | 465 | 233 | 50.1% |

The merge rate moves **125×** and the number of multi-lineage groups **36×**. The
originally shipped rule hashed the model's free-text title, which names
project-specific symbols, so two models describing the same bug almost never
produced the same key. The resulting "near-zero overlap between vendors" looked like
evidence of diversity but was mostly an artifact of the matcher.

**Reproduce it.** `scripts/matcher-sweep.ts` recomputes the table from raw
findings. On the public snapshot (1,135 findings, 50 runs, 14 lineages; runs on
private codebases removed) the same pattern holds:

| identity function | groups | multi-lineage | merge rate |
| --- | ---: | ---: | ---: |
| `path │ category │ code_path_type │ title[0:120]` | 1083 | 3 | **0.3%** |
| `path │ category │ code_path_type` | 502 | 124 | 24.7% |
| `path │ category` | 415 | 117 | 28.2% |
| `path` | 242 | 104 | 43.0% |

```bash
tar -xzf corpus/archives/runs-snapshot-20260913-public.tar.gz
bun scripts/matcher-sweep.ts runs
```

No paper I reviewed specifies its matching rule precisely enough to reproduce, so
the same fragility probably applies to published cross-model comparisons.

## Result 2: the project's own headline did not survive

The original claim was **+444% unique high-severity findings** for the
cross-vendor union over a single-vendor baseline. It was retracted:

- Result 1 explains most of the apparent lack of overlap.
- A small same-model control (one model, one diff, five runs) produced pairwise
  overlap *lower* than the cross-lineage figure. With n=3 pairs it proves nothing on
  its own, but it showed that "different lineages find different bugs" cannot be
  separated from sampling noise without a proper control, and that much of the
  measured disagreement was again identity-function failure; see
  [`docs/research/2026-09-12-lineage-effect-vs-sampling-noise.md`](docs/research/2026-09-12-lineage-effect-vs-sampling-noise.md).
  Published work that ran this control at scale (e.g. SWR-Bench) found it does not
  favour diversity.
- The literature points the same way: models agree far more than chance *when both
  are wrong*, and error correlation rises with capability (Kim et al., ICML 2025),
  which undercuts "independent models make independent errors".

## What remains open

The registered-report protocol
([`docs/research/2026-09-13-registered-report-protocol-v0.md`](docs/research/2026-09-13-registered-report-protocol-v0.md))
lays out the questions this work could not settle:

1. **Equal budget:** do N lineages beat N runs of the best single model?
2. **Matcher sensitivity:** how much published complementarity survives a stricter
   or looser identity function?
3. **Mechanical precision:** can the false-positive cost of a union be estimated
   without hand-labelling every finding?
4. **Adjudication:** are panels better as *judges* than as *generators*? Favourable
   results in the literature cluster on the judging side.

## Data

`corpus/archives/runs-snapshot-20260913-public.tar.gz` contains the replayable runs
for konsensu-on-konsensu, BugsInPy and synthetic fixtures. Runs against two private
codebases were removed before publication, so the public snapshot is smaller than
the full corpus used for the table above (see `corpus/archives/README.md`).

## What I took from it

The engineering worked. The hypothesis did not. The most useful output turned out to
be methodological: before comparing models, define and publish what counts as "the
same finding", and always run the same-model control.
