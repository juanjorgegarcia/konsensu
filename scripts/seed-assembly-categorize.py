#!/usr/bin/env python
"""
seed-assembly-categorize.py — categorize SWE-Bench Verified PRs by category.

Per M4 spec (docs/specs/2026-05-11-m4-deliberator-efficiency-design.md §3),
categorizes the 500 SWE-Bench Verified PRs into 6 buckets via keyword matching
on problem_statement + patch. Outputs a JSONL file with one record per PR
containing instance_id + chosen category + confidence + all-categories-matched.

Categories (M4 spec §3):
    security      — auth, input validation, injection, secret handling, crypto, permissions
    perf          — algorithmic complexity, caching, lazy eval, memory, query optimization
    logic         — control flow bugs, off-by-one, condition errors, state mismanagement
    refactor      — code organization without behavior change
    API           — interface/contract/signature changes, breaking changes
    test-coverage — tests added/changed/removed, fixture/mocking changes

Categorization is keyword-matching by design (per ADR 011 framing — LLM-based
categorization would defeat the "less biased external" framing). Rules are
literal and auditable; see CATEGORY_KEYWORDS below.

PR-with-multiple-category-matches resolution: highest-scoring category wins.
Score = sum of matched-keyword weights. Ties broken by category priority order
(security > test-coverage > API > perf > refactor > logic). Reasoning: rarer
categories take precedence so the 5-per-bucket target is feasible; logic is the
catch-all fallback.

Output: writes JSONL to argv[1] (one record per PR).

Usage:
    seed-assembly-categorize.py <output-jsonl-path>
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

from datasets import load_dataset

# ── Keyword rules per category ────────────────────────────────────────────────
# Each entry: (regex_pattern, weight). Pattern is matched case-insensitively
# against problem_statement and patch concatenated.
#
# Weights chosen by signal strength: explicit security/test/perf vocabulary
# scores higher than weaker signals (e.g. "refactor" verb).
#
# Rules are AUDITABLE and LITERAL by design — no LLM, no heuristics beyond
# regex/keyword counts. Reviewing this list is reviewing the categorization.

CATEGORY_KEYWORDS: dict[str, list[tuple[str, int]]] = {
    "security": [
        (r"\bauth(?:entication|orization)?\b", 3),
        (r"\bpermission(?:s|denied)?\b", 3),
        (r"\bsql injection\b", 5),
        (r"\bxss\b", 4),
        (r"\bcsrf\b", 4),
        (r"\bcve[- ]?\d", 5),
        (r"\bsanitize\b", 3),
        (r"\bescape\b.*(?:html|sql|shell)", 3),
        (r"\bvulnerabilit(?:y|ies)\b", 4),
        (r"\bsecret\b|\bcredentials?\b|\bpassword\b", 2),
        (r"\bcrypto(?:graph|graphic|graphy)?\b", 3),
        (r"\bhash(?:ing)?\b|\bsign(?:ature|ing)?\b", 2),
        (r"\bvalidate input\b|\binput validation\b", 4),
        (r"\baccess control\b|\brole[- ]based\b", 3),
        (r"\bsafe[_ ]?eval\b|\beval\(\b", 3),
        (r"\bpath traversal\b|\bdirectory traversal\b", 4),
    ],
    "perf": [
        (r"\bperformance\b|\bslow(?:ness)?\b", 3),
        (r"\boptimi[sz](?:e|ation|ing)\b", 3),
        (r"\bcach(?:e|ing|ed)\b", 3),
        (r"\blazy (?:eval|evaluation|load|loading)\b", 4),
        (r"\bmemoiz(?:e|ed|ation)\b", 4),
        (r"\bO\(n[^)]*\)|\balgorithmic complexity\b", 4),
        (r"\bquadratic\b.*\b(?:complexity|behavior|time)\b", 4),
        (r"\bmemory (?:leak|usage|consumption)\b", 4),
        (r"\bn\+1\b|\bn plus 1\b", 5),
        (r"\bquery (?:optimi[sz]|count|performance)", 3),
        (r"\bregression\b.*\b(?:speed|performance|slow)\b", 4),
        (r"\btoo slow\b|\btakes too long\b|\bvery slow\b", 4),
        (r"\bbenchmark\b", 2),
        (r"\bbottleneck\b", 3),
    ],
    "logic": [
        (r"\boff[- ]by[- ]one\b", 5),
        (r"\bincorrect(?:ly)? (?:compute|calculat|return|handl)", 3),
        (r"\bwrong(?:ly)? (?:return|comput|handle)", 3),
        (r"\bedge case\b", 2),
        (r"\bcondition (?:bug|error|wrong)\b", 3),
        (r"\bregress(?:ion|es)\b", 1),
        (r"\bnone(?:type)? (?:error|object)\b|\bnull (?:pointer|reference)\b", 3),
        (r"\bunexpected (?:result|behavior|output|value)\b", 2),
        (r"\bbug\b", 1),
        (r"\bfix(?:es|ed)?\b.*\b(?:issue|bug|problem)\b", 1),
        (r"\bcrash\b|\bsegfault\b|\btraceback\b", 2),
        (r"\bstate (?:not |mis)?(?:updated|managed|tracked)\b", 3),
        (r"\binconsistent (?:state|result|behavior)\b", 3),
        (r"\bnan\b|\binfinit(?:y|e)\b", 2),
    ],
    "refactor": [
        (r"\brefactor(?:ing|ed)?\b", 4),
        (r"\b(?:extract|inline)[- ](?:method|function|variable)\b", 4),
        (r"\brename\b.*\b(?:class|function|variable|method|param)", 3),
        (r"\bclean[- ]?up\b", 2),
        (r"\bdead code\b|\bunused (?:import|function|variable|class)\b", 3),
        (r"\bsimpli(?:fy|fied|fication)\b", 3),
        (r"\bcode (?:organi[sz]|structure)\b", 3),
        (r"\bdeduplicat(?:e|ion)\b|\bduplicate code\b", 3),
        (r"\bno (?:behavior|behaviour|functional)[- ]?change\b", 4),
        (r"\bnfc\b", 3),  # "no functional change" abbreviation
        (r"\bDRY\b", 2),
        (r"\bcosmetic\b|\bformatting\b|\bstyle\b", 1),
    ],
    "API": [
        (r"\bAPI (?:break|change|deprecat|signature)", 4),
        (r"\bbreaking change\b", 4),
        (r"\bdeprecat(?:e|ed|ion)\b", 3),
        (r"\bsignature (?:change|mismatch)\b", 4),
        (r"\bbackward (?:incompatible|compat)\b", 4),
        (r"\binterface change\b", 4),
        (r"\bcontract (?:violation|change|break)\b", 3),
        (r"\bpublic (?:method|api|interface)\b", 2),
        (r"\bkeyword[- ]?arg(?:ument)?\b.*\b(?:rename|remove|add|change)\b", 3),
        (r"\bargument (?:rename|removed|added|order)\b", 3),
        (r"\bpositional (?:arg|argument)\b", 2),
        (r"\btype (?:signature|annotation|hint) (?:change|mismatch|wrong)\b", 3),
        (r"\bdocumented (?:behavior|behaviour|interface)\b", 2),
    ],
    "test-coverage": [
        # NOTE: These keywords fire only against problem_statement + fix patch
        # (test_patch is excluded because SWE-Bench guarantees its presence).
        # The strongest signal is structural: see _fix_patch_is_test_only().
        # Below patterns catch problem statements explicitly describing test work.
        (r"\b(?:add|added|adding|missing)[ \t]+(?:a |new |regression )?tests?\b", 4),
        (r"\bfixture (?:update|change|add|fix)\b", 4),
        (r"\bmock(?:ing)? (?:change|update|add|patch|broken)\b", 3),
        (r"\bconftest\.py\b", 4),
        (r"\bregression test\b", 4),
        (r"\btest (?:coverage|harness|infrastructure)\b", 4),
    ],
}

# Priority ordering for tie-breaking. Rarer categories first so the 5-per-bucket
# target stays feasible.
CATEGORY_PRIORITY = ["security", "test-coverage", "API", "perf", "refactor", "logic"]


def _fix_patch_test_file_ratio(patch: str) -> float:
    """
    SWE-Bench Verified ALWAYS has a non-empty test_patch (the FAIL_TO_PASS
    contract requires it). So test_patch presence is not a signal. What IS a
    signal is whether the FIX patch itself touches test files — i.e., the PR's
    primary purpose was test changes, not production-code changes.

    Returns the fraction of touched files that are test files. Returns 0.0
    if no files touched.
    """
    file_paths = re.findall(r"^diff --git a/(\S+)", patch, flags=re.MULTILINE)
    if not file_paths:
        return 0.0
    test_file_pat = re.compile(
        r"(^|/)tests?/|test_[^/]+\.py$|[^/]+_test\.py$|conftest\.py$",
        flags=re.IGNORECASE,
    )
    test_files = sum(1 for p in file_paths if test_file_pat.search(p))
    return test_files / len(file_paths)


def categorize_one(problem_statement: str, patch: str, test_patch: str) -> dict:
    """
    Returns:
        {
          "scores": {category: int_score},
          "matched_keywords": {category: [keyword_pattern, ...]},
          "chosen_category": str,
          "confidence": float,  # winner_score / sum_of_all_scores, in [0, 1]
        }

    Note: test_patch is NOT included in the keyword haystack because SWE-Bench
    Verified guarantees its presence (FAIL_TO_PASS contract) — every PR would
    score the test-coverage signals universally. test-coverage is instead
    determined structurally by whether the FIX patch touches only test files.
    """
    # Combine into haystack — patch contains both code + comments, useful signal.
    # test_patch deliberately excluded; see structural fix-patch check below.
    haystack = f"{problem_statement}\n\n{patch}".lower()

    scores: dict[str, int] = {c: 0 for c in CATEGORY_KEYWORDS}
    matched: dict[str, list[str]] = {c: [] for c in CATEGORY_KEYWORDS}

    for category, patterns in CATEGORY_KEYWORDS.items():
        for pattern, weight in patterns:
            if re.search(pattern, haystack, flags=re.IGNORECASE | re.MULTILINE):
                scores[category] += weight
                matched[category].append(pattern)

    # Structural test-coverage signal: fix patch is dominated by test files.
    # SWE-Bench Verified filters for code bugs, so this is rare-but-strong:
    # - ratio == 1.0 means EVERY file touched by the fix is a test file (cert)
    # - ratio >= 0.5 means the fix is majority-test files (probable)
    test_ratio = _fix_patch_test_file_ratio(patch)
    if test_ratio >= 1.0:
        scores["test-coverage"] += 12
        matched["test-coverage"].append("<fix_patch_test_ratio=1.0>")
    elif test_ratio >= 0.5:
        scores["test-coverage"] += 6
        matched["test-coverage"].append(f"<fix_patch_test_ratio={test_ratio:.2f}>")

    # Pick winner: highest score; tie-break by CATEGORY_PRIORITY order.
    max_score = max(scores.values())
    if max_score == 0:
        chosen = "logic"  # default fallback per spec — logic is catch-all
        confidence = 0.0
    else:
        candidates = [c for c, s in scores.items() if s == max_score]
        chosen = next(c for c in CATEGORY_PRIORITY if c in candidates)
        total = sum(scores.values())
        confidence = max_score / total if total else 0.0

    return {
        "scores": scores,
        "matched_keywords": matched,
        "chosen_category": chosen,
        "confidence": round(confidence, 3),
    }


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2

    out_path = Path(sys.argv[1])
    out_path.parent.mkdir(parents=True, exist_ok=True)

    print("[categorize] Loading princeton-nlp/SWE-bench_Verified...", file=sys.stderr)
    ds = load_dataset("princeton-nlp/SWE-bench_Verified", split="test")
    print(f"[categorize] Loaded {len(ds)} instances.", file=sys.stderr)

    distribution: Counter[str] = Counter()
    with out_path.open("w", encoding="utf-8", newline="\n") as fh:
        for r in ds:
            categorization = categorize_one(
                r["problem_statement"] or "",
                r["patch"] or "",
                r["test_patch"] or "",
            )
            distribution[categorization["chosen_category"]] += 1
            record = {
                "instance_id": r["instance_id"],
                "repo": r["repo"],
                "base_commit": r["base_commit"],
                "version": r["version"],
                "difficulty": r["difficulty"],
                **categorization,
            }
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")

    print(f"[categorize] Wrote {out_path}", file=sys.stderr)
    print("[categorize] Distribution:", file=sys.stderr)
    for cat in CATEGORY_PRIORITY:
        print(f"  {cat:14s}: {distribution[cat]:4d}", file=sys.stderr)
    print(f"  TOTAL         : {sum(distribution.values()):4d}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
