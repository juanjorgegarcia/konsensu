# BugsInPy: report-to-defect ratio, and why locality says little here

**Date:** 2026-09-12
**Status:** computed from existing artifacts. No labeling, no judgment, no LLM calls.
**Source:** `runs/bugsinpy-baseline/` (recovered corpus), `test/fixtures/bugsinpy/manifest.json`

## What was computed

For each of the 7 BugsInPy fixtures, every finding in the baseline run was
compared against the known defect location from `manifest.json`. Dry-run stub
rows (`cluster_id: "dry-run"`, no `content_hash`) were excluded.

| fixture | findings | in target file | within ±5 lines of defect |
| --- | ---: | ---: | ---: |
| pandas-1 | 52 | 48 | 47 |
| pandas-2 | 77 | 74 | 35 |
| pandas-3 | 31 | 31 | 23 |
| youtube-dl-1 | 68 | 67 | 67 |
| youtube-dl-2 | 46 | 44 | 17 |
| tqdm-1 | 65 | 61 | 61 |
| tqdm-2 | 51 | 8 | 6 |
| **total** | **390** | **333** | **256** |

## The one number that stands up

**55.7 findings reported per known defect.** 390 findings across 7 bugs.

That is the reviewer-cost figure, and it does not depend on any judgment call
about what counts as correct. Whatever else is true, the pipeline emits ~56
items per fixture for a human to read.

## The number that does NOT stand up

256 of 390 findings (65.6%) fall within ±5 lines of the known defect. **This is
not a precision estimate**, and should not be reported as one.

The fixtures are tiny:

| fixture | diff lines | changed lines | hunk span |
| --- | ---: | ---: | --- |
| pandas-1 | 13 | 2 | 599,7 |
| tqdm-1 | 13 | 2 | 38,7 |
| youtube-dl-1 | 15 | 3 | 2574,8 |
| pandas-3 | 24 | 5 | 4684,7 |
| pandas-2 | 29 | 8 | 2016,10 |
| youtube-dl-2 | 29 | 9 | 2007,16 |
| tqdm-2 | 41 | 8 | 485,8 |

Hunks span 7–16 lines. A ±5-line window therefore covers most or all of the
changed region — "near the defect" and "anywhere in the diff" are nearly the
same predicate at this size. The 65.6% mostly measures that the models
commented on the diff they were given.

### Correction 2026-09-13 — the "not in the target file" figure was an error

An earlier version of this document claimed 57 findings were "not even in the
target file". **That was wrong, and the error was in the measurement, not the
model output.** Two mistakes:

1. It compared `file_path` against `manifest.affected_file`, which names only
   the file containing the *known defect* — not the set of files the diff
   touches. `tqdm-2`'s diff changes **two** files (`tqdm/std.py` and
   `tqdm/utils.py`); the manifest lists only the first. All 43 findings scored
   as "wrong file" were on `tqdm/utils.py` lines 363–367, squarely inside the
   second hunk.
2. It counted `is_holistic: true` findings as location misses. Those carry no
   `file_path` by design — they are diff-level observations such as "no
   regression test added for this change."

Recomputed against the files each diff actually modifies:

| fixture | total | holistic | on a changed file | genuinely off-diff |
| --- | ---: | ---: | ---: | ---: |
| pandas-1 | 52 | 4 | 48 | 0 |
| pandas-2 | 77 | 5 | 72 | 0 |
| pandas-3 | 31 | 0 | 31 | 0 |
| youtube-dl-1 | 68 | 1 | 67 | 0 |
| youtube-dl-2 | 46 | 2 | 44 | 0 |
| tqdm-1 | 65 | 4 | 61 | 0 |
| tqdm-2 | 51 | 0 | 51 | 0 |
| **total** | **390** | **16 (4.1%)** | **374 (95.9%)** | **0 (0.0%)** |

**No finding points at a file outside the diff.** There is no evidence of
fabricated locations in this corpus. Any future claim about off-diff or
hallucinated findings must be computed against the diff's own file set.

What remains open is unchanged and is the real question: of the 374 findings
that *are* on changed code, how many are correct and how many matter. That
needs labels.

## Caveat that must travel with the 7/7 recall claim

`runs/bugsinpy-baseline/results.json` records 7/7 detection. That result was
obtained on diffs of 13–41 lines.

arXiv:2606.15689 (2026-04-09) stratifies code-review F1 by diff size and reports
0.657 on diffs under 10 lines falling to 0.043 on diffs over 150 lines — a 15×
drop. Its "Tiny" bucket (<10 lines) held 92 of its 150 samples.

The konsensu fixtures sit in the easiest bucket available. 7/7 recall on 13–41
line diffs does not license any claim about behaviour on real pull requests,
where diffs are an order of magnitude larger. Any recall figure published from
this corpus needs the diff-size distribution printed beside it.

## Reproduce

Pure computation over `runs/bugsinpy-baseline/**/aggregated.jsonl` plus
`test/fixtures/bugsinpy/manifest.json`. Filter rows lacking `content_hash` to
drop DRY_RUN stubs. Compare `file_path` basename and `line` against
`affected_file` / `affected_line`.
