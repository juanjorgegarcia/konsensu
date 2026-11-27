# v0 Mini-baseline: BugsInPy 10-bug detection study

**Status**: template — fill after running `scripts/run-mini-baseline.sh`
**Date**: 2026-05-01
**Spec ref**: §4.4 (Layer 3b), §6 (Eastern offset hypothesis)
**Branch**: feat/phase-7-bugsinpy → main

---

## Setup

```bash
bash scripts/setup-bugsinpy-corpus.sh
bash scripts/run-mini-baseline.sh
```

Pass criteria (loose v0): detection rate ≥ 50% across the 10 stratified bugs.

---

## Corpus

| Bug ID | Project | Category | File | Line |
|--------|---------|----------|------|------|
| pandas-1 | pandas | _(from bug-meta.json)_ | | |
| pandas-2 | pandas | | | |
| pandas-3 | pandas | | | |
| requests-1 | requests | | | |
| requests-2 | requests | | | |
| requests-3 | requests | | | |
| youtube-dl-1 | youtube-dl | | | |
| youtube-dl-2 | youtube-dl | | | |
| tqdm-1 | tqdm | | | |
| tqdm-2 | tqdm | | | |

---

## Detection results

> Copy from `runs/bugsinpy-baseline/results.json` after running.

| Bug ID | Detected | Konsensu severity | Providers agreeing | Cross-cultural |
|--------|----------|-------------------|--------------------|----------------|
| pandas-1 | | | | |
| pandas-2 | | | | |
| pandas-3 | | | | |
| requests-1 | | | | |
| requests-2 | | | | |
| requests-3 | | | | |
| youtube-dl-1 | | | | |
| youtube-dl-2 | | | | |
| tqdm-1 | | | | |
| tqdm-2 | | | | |

**Overall detection rate**: ___ / 10 (___%)
**Pass threshold (≥50%)**: PASS / FAIL

---

## Per-provider breakdown

> Fill after reviewing per-round review JSONL in `runs/bugsinpy-baseline/<bug>/round-1/`.

| Provider | Detected (of 10) | Notes |
|----------|-----------------|-------|
| claude | | |
| codex | | |
| gemini | | |
| opencode | | |
| ollama-* | | |
| openrouter-* | | |

---

## Cross-cultural confirmation

Findings confirmed by ≥1 Western + ≥1 Eastern lineage:

| Bug ID | Finding | Western providers | Eastern providers |
|--------|---------|-------------------|-------------------|
| | | | |

Count: ___ / 10 bugs with cross-cultural confirmation (target: ≥3)

---

## Eastern offset hypothesis (§6 item 3)

Spec ADR 007 applies `eastern_provider_severity_offset: -0.5` to Eastern lineage
providers by default. This study tests the directional hypothesis:

> *Eastern providers detect MORE bugs than Western at same severity_normalized → offset was correct direction.*
> *Eastern providers detect FEWER → hypothesis was wrong direction.*

| Direction | Count (Eastern-detected bugs WHERE Western missed) |
|-----------|---------------------------------------------------|
| Eastern detects, Western misses | ___ |
| Western detects, Eastern misses | ___ |
| Both detect | ___ |
| Neither detects | ___ |

**Hypothesis verdict**: (correct direction / wrong direction / inconclusive)

---

## Quorum failures

Any `quorum_not_met` halts: ___ / 10 runs (target: 0)

If non-zero, record which bugs and which providers were missing.

---

## Observations and next steps

_Fill after running._

- Were P0/P1 categories used for the bugs that were detected?
- Did cross-cultural multiplier (1.3×/1.5×) contribute to detection?
- Were any bugs detected in mock-mode smoke run first?

---

## Methodology notes

- **PR diff representation**: the `bug_patch.txt` from BugsInPy is used as the
  "PR under review" (fix diff). Reviewers see the fix as a proposed change;
  detecting the *original bug* requires noticing what the removed lines did wrong.
- **Match tolerance**: file exact, line ±10, category fuzzy (word overlap).
- **Run mode**: `zero_cost` preset (free-tier providers only).
- **Round cap**: ADR 005 maximum 3 rounds (single-round detection expected for
  most bugs; round 2+ triggered by unresolved P0/P1).
