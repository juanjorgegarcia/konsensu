#!/usr/bin/env python3
"""
Matcher sweep on c-CRAB's released per-tool review outputs.

c-CRAB (arXiv:2603.23448) scores four code-review tools (Claude Code, Codex,
Devin, PR-Agent) by applying each tool's findings and running generated tests
against 234 human review comments. That gives an execution-verified notion of
"two tools caught the same issue": both tools' findings made the same comment's
test pass. This script:

  1. reproduces c-CRAB's union (97 of 234 comments resolved by at least one tool);
  2. groups the tools' raw text findings under several identity functions, the way
     text-based comparisons do, and reports how much cross-tool agreement each
     rule claims;
  3. compares each rule against the execution-verified agreement, per instance.

Usage (from a clone of github.com/c-CRAB-Benchmark/dataset):
  mkdir -p x && for z in raw_results_compressed/{results_eval_*,agent_resolution_combined,reviews_combined}.zip; do unzip -qo "$z" -d x; done
  python3 ccrab-matcher-sweep.py x
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict

TOOLS = ["claude-code", "codex", "devin", "pr-agent"]
root = sys.argv[1] if len(sys.argv) > 1 else "x"


def jload(p):
    with open(p) as f:
        return json.load(f)


# --- 1. execution-verified resolution (c-CRAB's own scoring) -------------------
resolved = set()
for p in glob.glob(os.path.join(root, "**", "agent_resolution_combined", "*", "result.json"), recursive=True):
    d = jload(p)
    for r in d.get("results", []):
        if r.get("resolved"):
            resolved.add((d["instance_id"], r.get("comment_text")))

passed = {t: set() for t in TOOLS}
for t in TOOLS:
    for p in glob.glob(os.path.join(root, "**", f"results_eval_{t}", "*", "result.json"), recursive=True):
        d = jload(p)
        for r in d["results"]:
            k = (d["instance_id"], r["comment_text"])
            if k in resolved and r["test_passed"]:
                passed[t].add(k)

union = set().union(*passed.values())
instances = {iid for iid, _ in resolved}
print(f"c-CRAB reproduction: {len(union)} of {len(resolved)} comments resolved by >=1 tool "
      f"({', '.join(f'{t} {len(passed[t])}' for t in TOOLS)})")

# instances where >=2 tools resolved the same comment = verified agreement exists
verified_agree = set()
for k in union:
    if sum(k in passed[t] for t in TOOLS) >= 2:
        verified_agree.add(k[0])
print(f"instances with execution-verified cross-tool agreement: {len(verified_agree)} of {len(instances)}\n")

# --- 2. raw text findings -------------------------------------------------------
findings = []  # (instance, tool, file, line, type, desc)
for t in TOOLS:
    for p in glob.glob(os.path.join(root, "**", "reviews_combined", t, "*", "result.json"), recursive=True):
        d = jload(p)
        iid = d["instance_id"]
        if iid not in instances:
            continue
        for f in (d.get("tools", {}).get(t, {}) or {}).get("findings", []) or []:
            # PR-Agent names these fields start_line / issue_content and has no type.
            if "description" not in f and "issue_content" not in f:
                raise ValueError(f"unknown finding schema in {p}: {sorted(f)}")
            line = f["line"] if "line" in f else f.get("start_line")
            try:
                line = int(line)
            except (TypeError, ValueError):
                line = None
            findings.append((iid, t, str(f.get("file") or ""), line, str(f.get("type") or ""),
                             re.sub(r"\s+", " ", str(f.get("description") or f.get("issue_content") or "")).strip()))

print(f"{len(findings)} raw findings from {len(TOOLS)} tools on {len(instances)} instances\n")


def line_bucket(n, w=10):
    return "" if n is None else str(n // w)


RULES = [
    ("file │ type │ description[0:120]", lambda f: (f[2], f[4], f[5][:120])),
    ("file │ type │ line//10", lambda f: (f[2], f[4], line_bucket(f[3]))),
    ("file │ line//10", lambda f: (f[2], line_bucket(f[3]))),
    ("file │ type", lambda f: (f[2], f[4])),
    ("file", lambda f: (f[2],)),
]

print("| identity function | groups | multi-tool groups | merge rate | verified-agreement instances detected | instances claiming agreement without verified agreement |")
print("| --- | ---: | ---: | ---: | ---: | ---: |")
for name, key in RULES:
    groups = defaultdict(set)
    for f in findings:
        groups[(f[0],) + key(f)].add(f[1])
    multi = {k for k, s in groups.items() if len(s) > 1}
    inst_with_multi = {k[0] for k in multi}
    detected = len(inst_with_multi & verified_agree)
    spurious = len(inst_with_multi - verified_agree)
    rate = 100 * len(multi) / len(groups) if groups else 0
    print(f"| `{name}` | {len(groups)} | {len(multi)} | {rate:.1f}% | "
          f"{detected}/{len(verified_agree)} | {spurious}/{len(instances) - len(verified_agree)} |")
