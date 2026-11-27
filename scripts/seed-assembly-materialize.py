#!/usr/bin/env python
"""
seed-assembly-materialize.py — stratified-sample 30 SWE-Bench Verified PRs
and materialize them as corpus/seed/swe-bench/<category>/<pr-id>/.

Per M4 spec §3 (docs/specs/2026-05-11-m4-deliberator-efficiency-design.md):

    5 PRs × 6 categories = 30 PRs total

Input:  JSONL produced by seed-assembly-categorize.py
Output: corpus/seed/swe-bench/<category>/<instance_id>/{diff.patch,metadata.json,label.json}

Sampling:
    - For each category: pick 5 PRs uniformly at random with the seed below.
    - If a category has <5 available, take all available (documented shortfall).
    - Seed = 11052026 (deterministic; documented in PR body for reproducibility).
    - Preference: among the 5 picked, sort by confidence DESC, then by
      instance_id ASC (reproducible canonical ordering).

Per-PR materialization writes three files:
    diff.patch     — the fix patch (will be the consensus-review.ts input later)
    metadata.json  — repo, instance_id, base_commit, category, confidence,
                     selection_seed, fix_patch_hash, test_patch_hash,
                     swe_bench_problem_statement_excerpt (first 500 chars)
    label.json     — { was_buggy: true, bug_summary, fix_summary,
                     label_source: "swe_bench", FAIL_TO_PASS, PASS_TO_PASS }

Usage:
    seed-assembly-materialize.py <categorized-jsonl> <output-corpus-root>
"""

from __future__ import annotations

import hashlib
import json
import random
import re
import sys
from collections import defaultdict
from pathlib import Path

from datasets import load_dataset

CATEGORIES = ["security", "perf", "logic", "refactor", "API", "test-coverage"]
SEED = 11052026
TARGET_PER_CATEGORY = 5


def sha256(s: str) -> str:
    return "sha256:" + hashlib.sha256(s.encode("utf-8")).hexdigest()


def first_line(s: str, max_len: int = 200) -> str:
    """Extract first non-empty line, truncated. Used for one-line summaries."""
    for line in s.splitlines():
        line = line.strip()
        if line:
            return line[:max_len] + ("..." if len(line) > max_len else "")
    return ""


def extract_fix_summary(patch: str, max_len: int = 200) -> str:
    """
    Heuristic: 'fix summary' is hard to derive automatically. Best signal is the
    first commented line in the patch or the first non-empty hunk header. We
    don't have commit messages in SWE-Bench schema, so this is intentionally
    short — just identifies WHAT FILE the fix touches.
    """
    files = re.findall(r"^diff --git a/(\S+)", patch, flags=re.MULTILINE)
    if not files:
        return ""
    primary = files[0]
    n_files = len(files)
    if n_files == 1:
        return f"single-file fix in {primary}"[:max_len]
    return f"multi-file fix ({n_files} files), primary={primary}"[:max_len]


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__, file=sys.stderr)
        return 2

    in_path = Path(sys.argv[1])
    out_root = Path(sys.argv[2])
    out_root.mkdir(parents=True, exist_ok=True)

    print(f"[materialize] Loading categorizations from {in_path}", file=sys.stderr)
    by_category: dict[str, list[dict]] = defaultdict(list)
    with in_path.open(encoding="utf-8") as fh:
        for line in fh:
            rec = json.loads(line)
            by_category[rec["chosen_category"]].append(rec)

    print("[materialize] Available per category:", file=sys.stderr)
    for cat in CATEGORIES:
        print(f"  {cat:14s}: {len(by_category[cat]):4d}", file=sys.stderr)

    # Stratified random sample with fixed seed
    rng = random.Random(SEED)
    selected: dict[str, list[dict]] = {}
    shortfalls: list[tuple[str, int]] = []
    for cat in CATEGORIES:
        available = by_category[cat]
        if len(available) >= TARGET_PER_CATEGORY:
            sampled = rng.sample(available, TARGET_PER_CATEGORY)
        else:
            sampled = list(available)
            shortfalls.append((cat, len(available)))
        # Canonical ordering: confidence DESC, instance_id ASC
        sampled.sort(key=lambda r: (-r["confidence"], r["instance_id"]))
        selected[cat] = sampled

    # Load full dataset to recover patch + test_patch + problem_statement
    print("[materialize] Loading princeton-nlp/SWE-bench_Verified...", file=sys.stderr)
    ds = load_dataset("princeton-nlp/SWE-bench_Verified", split="test")
    by_iid = {r["instance_id"]: r for r in ds}

    total_written = 0
    for cat, records in selected.items():
        cat_dir = out_root / cat
        cat_dir.mkdir(parents=True, exist_ok=True)
        for cat_rec in records:
            iid = cat_rec["instance_id"]
            full = by_iid[iid]
            pr_dir = cat_dir / iid
            pr_dir.mkdir(parents=True, exist_ok=True)

            # diff.patch — the source-code fix patch.
            # newline="\n" disables Python-side line-ending translation; bytes
            # on disk match the hashed content. (We don't strip pre-existing
            # \r from the HuggingFace string — hash and file remain consistent
            # whichever way the upstream data happens to be encoded.)
            with (pr_dir / "diff.patch").open("w", encoding="utf-8", newline="\n") as fh:
                fh.write(full["patch"])

            # SWE-Bench instance_id suffix is the GitHub issue number the task
            # was built from. We link to the issue (more reliable than guessing
            # PR number) and let the reader navigate to the PR from there.
            issue_number = iid.split("-")[-1]
            metadata = {
                "source_repo": full["repo"],
                "source_issue_url": f"https://github.com/{full['repo']}/issues/{issue_number}",
                "swe_bench_id": iid,
                "base_commit": full["base_commit"],
                "environment_setup_commit": full["environment_setup_commit"],
                "version": full["version"],
                "difficulty": full["difficulty"],
                "category": cat,
                "category_confidence": cat_rec["confidence"],
                "category_scores": cat_rec["scores"],
                "category_matched_keywords": cat_rec["matched_keywords"][cat],
                "fix_patch_hash": sha256(full["patch"]),
                "test_patch_hash": sha256(full["test_patch"]),
                "selection_seed": SEED,
                "swe_bench_problem_statement_excerpt": full["problem_statement"][:500],
            }
            with (pr_dir / "metadata.json").open("w", encoding="utf-8", newline="\n") as fh:
                fh.write(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n")

            label = {
                "was_buggy": True,  # All SWE-Bench Verified PRs are bug fixes by definition
                "bug_summary": first_line(full["problem_statement"]),
                "fix_summary": extract_fix_summary(full["patch"]),
                "label_source": "swe_bench",
                "FAIL_TO_PASS": json.loads(full["FAIL_TO_PASS"]) if isinstance(full["FAIL_TO_PASS"], str) else full["FAIL_TO_PASS"],
                "PASS_TO_PASS": json.loads(full["PASS_TO_PASS"]) if isinstance(full["PASS_TO_PASS"], str) else full["PASS_TO_PASS"],
            }
            with (pr_dir / "label.json").open("w", encoding="utf-8", newline="\n") as fh:
                fh.write(json.dumps(label, indent=2, ensure_ascii=False) + "\n")
            total_written += 1
            print(f"[materialize] {cat}/{iid}", file=sys.stderr)

    print(f"\n[materialize] Wrote {total_written} PR corpora under {out_root}", file=sys.stderr)
    if shortfalls:
        print("[materialize] SHORTFALLS:", file=sys.stderr)
        for cat, n in shortfalls:
            print(f"  {cat}: {n} of {TARGET_PER_CATEGORY} target", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
