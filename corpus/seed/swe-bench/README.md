# SWE-Bench Verified seed corpus

29 PRs from [princeton-nlp/SWE-bench_Verified](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified)
materialized per M4 spec §3 (`docs/specs/2026-05-11-m4-deliberator-efficiency-design.md`).

## What this is

The SWE-Bench Verified portion of the M4 seed corpus. **Externally-labeled**
(SWE-Bench team curated the ground-truth bug/fix pairs), satisfying ADR 011's
"external blind-benchmark provenance" requirement for any future validation
claim.

Per ADR 011 §Decision: "The +444% number, accuracy claims, false-positive
rates, precision/recall — all such empirical claims **MUST** cite external
blind-benchmark provenance only." This corpus is one such anchor. M4 spec §8
self-classifies this subset as `validation-eligible`.

## Layout

```
swe-bench/
  <category>/
    <swe-bench-instance-id>/
      diff.patch       # The SWE-Bench fix patch (consensus-review.ts input later)
      metadata.json    # repo, base_commit, category + confidence, hashes
      label.json       # was_buggy:true, bug/fix summaries, FAIL_TO_PASS tests
  _categorization.jsonl  # Full categorization output for all 500 source PRs
                          # (kept for audit; not consumed by downstream tools)
  README.md            # This file
```

## How it was assembled

Reproducible via `bash scripts/seed-assembly-swe-bench.sh`.

- **Source:** `princeton-nlp/SWE-bench_Verified` test split (500 PRs)
- **Categorization:** keyword matching on `problem_statement` + `patch`
  (see `scripts/seed-assembly-categorize.py` for literal regex rules).
  LLM categorization is deliberately avoided per ADR 011 — the "less biased
  external" framing requires that label assignment not depend on the system
  under test.
- **Sampling:** stratified random sample, 5 PRs per category × 6 categories,
  seed=11052026 (deterministic; documented).
- **Tie-breaking:** PRs matching multiple categories assigned by priority
  order security > test-coverage > API > perf > refactor > logic (rarer
  categories first so the per-bucket target stays feasible; logic is the
  catch-all fallback).

## Categorization rules (audit surface)

Rules live in `scripts/seed-assembly-categorize.py::CATEGORY_KEYWORDS`. Each
category is a list of `(regex_pattern, weight)` pairs. The chosen category
is `argmax(score)` with the priority tie-break above. Confidence =
`winner_score / sum_of_all_scores`.

Test-coverage has a structural component: if the fix-patch touches only
test files (ratio ≥ 1.0 across `diff --git a/<path>` headers), score +12;
≥ 0.5, score +6. SWE-Bench Verified's construction means **no** instance
has fix-patch-only-test-files (the `patch` field is by definition the
source-code fix, `test_patch` is held separate); the structural signal
never fires on this dataset, so all test-coverage hits come from
problem-statement keywords. This is documented as a shortfall — see below.

## Per-category count

| Category      | Count | Target | Notes |
|---------------|-------|--------|-------|
| security      | 5     | 5      | All confidence 1.0 (single-category match) |
| perf          | 5     | 5      |       |
| logic         | 5     | 5      | Catch-all fallback bucket; 344 available |
| refactor      | 5     | 5      |       |
| API           | 5     | 5      |       |
| test-coverage | 4     | 5      | SWE-Bench Verified shortfall — see below |
| **Total**     | **29**| **30** |       |

## Shortfall: test-coverage

SWE-Bench Verified is structurally biased against pure test-coverage PRs:
its construction is `(buggy code, fix patch, separate test patch)` where the
`patch` field never touches test files. Only PRs whose **problem statement**
explicitly describes adding/fixing tests get classified as test-coverage,
and there are only 4 such instances in 500.

**Mitigation:** the M4 spec already plans an in-house (10 PRs) and a
synthetic (30 PRs) sub-corpus where test-coverage PRs are first-class
(spec §3 table). Those follow-up sub-corpora — outside this PR's scope —
will fill the test-coverage bucket.

## Cross-refs

- M4 spec: `docs/specs/2026-05-11-m4-deliberator-efficiency-design.md` §3
  (PR #55, may not yet be merged when this PR opens)
- ADR 011: `docs/adr/011-self-validation-prohibition.md`
- Categorization rules: `scripts/seed-assembly-categorize.py`
- Materialization: `scripts/seed-assembly-materialize.py`
- Orchestration: `scripts/seed-assembly-swe-bench.sh`
