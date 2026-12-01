#!/usr/bin/env python3
"""
Uncertainty estimates for the c-CRAB matcher sweep (FINDINGS.md, Result 1b).

Loads the same data as ccrab-matcher-sweep.py (the loading code is copied, since
that script runs at import time) and, per identity rule, reports:

  a. merge rate (multi-tool groups / groups) with a 95% percentile bootstrap CI,
     resampling instances with replacement (10,000 resamples, fixed seed);
  b. the rule as an instance-level detector of execution-verified agreement:
     recall on the verified-agreement instances, "claims agreement" rate on the
     other instances (Wilson 95% CIs), precision and F1 (bootstrap 95% CIs);
  c. pairwise exact McNemar tests between rules on the instance-level decisions,
     separately for the verified-agreement and the other instances.

Caveat: c-CRAB only tests 234 human comments, so the "other" instances are not
verified negatives. Precision is a lower bound and the "claims agreement" rate on
other instances is an upper bound on spurious agreement.

Python stdlib only. Usage: python3 -I ccrab-stats.py <extracted c-CRAB root>
"""
import glob
import itertools
import json
import math
import os
import random
import re
import sys
from collections import defaultdict

TOOLS = ["claude-code", "codex", "devin", "pr-agent"]
N_BOOT = 10_000
SEED = 20261128
Z = 1.959963984540054  # 97.5th percentile of the standard normal


def jload(p):
    with open(p) as f:
        return json.load(f)


def load(root):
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
    verified = {k[0] for k in union if sum(k in passed[t] for t in TOOLS) >= 2}
    findings = []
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
    return union, resolved, instances, verified, findings


def line_bucket(n, w=10):
    return "" if n is None else str(n // w)


RULES = [
    ("file │ type │ description[0:120]", lambda f: (f[2], f[4], f[5][:120])),
    ("file │ type │ line//10", lambda f: (f[2], f[4], line_bucket(f[3]))),
    ("file │ line//10", lambda f: (f[2], line_bucket(f[3]))),
    ("file │ type", lambda f: (f[2], f[4])),
    ("file", lambda f: (f[2],)),
]


def wilson(k, n):
    if n == 0:
        return (float("nan"), float("nan"))
    p = k / n
    den = 1 + Z * Z / n
    c = (p + Z * Z / (2 * n)) / den
    h = Z * math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n)) / den
    return (max(0.0, c - h), min(1.0, c + h))


def pct(xs, q):
    xs = sorted(x for x in xs if not math.isnan(x))
    if not xs:
        return float("nan")
    i = q * (len(xs) - 1)
    lo, hi = math.floor(i), math.ceil(i)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def mcnemar_exact(b, c):
    """Two-sided exact McNemar (binomial on discordant pairs, p=0.5)."""
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    tail = sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n
    return min(1.0, 2 * tail)


def prf(tp, fp, fn):
    prec = tp / (tp + fp) if tp + fp else float("nan")
    rec = tp / (tp + fn) if tp + fn else float("nan")
    f1 = 2 * tp / (2 * tp + fp + fn) if tp + fp + fn else float("nan")
    return prec, rec, f1


def fmt(x, pc=True):
    if math.isnan(x):
        return "n/a"
    return f"{100 * x:.1f}%" if pc else f"{x:.3f}"


def ci(lo, hi, pc=True):
    if math.isnan(lo) or math.isnan(hi):
        return "n/a"
    return f"[{fmt(lo, pc)}, {fmt(hi, pc)}]"


def fmt_p(p):
    return "1" if p >= 0.9995 else (f"{p:.3f}" if p >= 0.001 else f"{p:.1e}")


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "x"
    union, resolved, instances, verified, findings = load(root)
    inst = sorted(instances)
    others = [i for i in inst if i not in verified]
    pos = [i for i in inst if i in verified]
    print(f"c-CRAB reproduction: {len(union)}/{len(resolved)} comments resolved; "
          f"{len(verified)}/{len(inst)} instances with verified agreement; {len(findings)} findings\n")

    # per-rule, per-instance: (groups, multi-tool groups)
    per = {}
    for name, key in RULES:
        g = defaultdict(set)
        for f in findings:
            g[(f[0],) + key(f)].add(f[1])
        cnt = {i: [0, 0] for i in inst}
        for k, s in g.items():
            cnt[k[0]][0] += 1
            cnt[k[0]][1] += len(s) > 1
        per[name] = cnt

    rng = random.Random(SEED)
    idx = list(range(len(inst)))
    samples = [[inst[rng.choice(idx)] for _ in idx] for _ in range(N_BOOT)]

    rows = []
    for name, _ in RULES:
        cnt = per[name]
        G = sum(v[0] for v in cnt.values())
        M = sum(v[1] for v in cnt.values())
        claim = {i: cnt[i][1] > 0 for i in inst}
        tp = sum(claim[i] for i in pos)
        fp = sum(claim[i] for i in others)
        fn = len(pos) - tp
        prec, rec, f1 = prf(tp, fp, fn)
        br, bp, bf = [], [], []
        for s in samples:
            g = sum(cnt[i][0] for i in s)
            m = sum(cnt[i][1] for i in s)
            br.append(m / g if g else float("nan"))
            stp = sum(1 for i in s if claim[i] and i in verified)
            sfp = sum(1 for i in s if claim[i] and i not in verified)
            sfn = sum(1 for i in s if not claim[i] and i in verified)
            p_, _, f_ = prf(stp, sfp, sfn)
            bp.append(p_)
            bf.append(f_)
        rows.append(dict(name=name, G=G, M=M, rate=M / G, rate_ci=(pct(br, .025), pct(br, .975)),
                         tp=tp, fp=fp, rec=rec, rec_ci=wilson(tp, len(pos)),
                         oth=fp / len(others), oth_ci=wilson(fp, len(others)),
                         prec=prec, prec_ci=(pct(bp, .025), pct(bp, .975)),
                         prec_undef=sum(math.isnan(x) for x in bp),
                         f1=f1, f1_ci=(pct(bf, .025), pct(bf, .975)), claim=claim))

    print(f"### Merge rate (95% instance-level bootstrap CI, {N_BOOT:,} resamples, seed {SEED})\n")
    print("| identity function | groups | multi-tool groups | merge rate | 95% CI |")
    print("| --- | ---: | ---: | ---: | --- |")
    for r in rows:
        print(f"| `{r['name']}` | {r['G']} | {r['M']} | {fmt(r['rate'])} | {ci(*r['rate_ci'])} |")

    print(f"\n### Rule as a detector of execution-verified agreement ({len(pos)} verified-agreement instances, "
          f"{len(others)} other instances)\n")
    print("| identity function | recall (detected) | 95% CI (Wilson) | other instances claimed | 95% CI (Wilson) "
          "| precision (lower bound) | 95% CI (bootstrap) | F1 | 95% CI (bootstrap) |")
    print("| --- | ---: | --- | ---: | --- | ---: | --- | ---: | --- |")
    for r in rows:
        print(f"| `{r['name']}` | {r['tp']}/{len(pos)} = {fmt(r['rec'])} | {ci(*r['rec_ci'])} | "
              f"{r['fp']}/{len(others)} = {fmt(r['oth'])} | {ci(*r['oth_ci'])} | "
              f"{fmt(r['prec'])} | {ci(*r['prec_ci'])} | {fmt(r['f1'], False)} | {ci(*r['f1_ci'], False)} |")
    print("\nCaveat: c-CRAB only tests 234 human review comments, so the other instances are not verified "
          "negatives. Precision is a lower bound; the other-instances column is an upper bound on spurious "
          "agreement. Precision/F1 are undefined when a rule claims no agreement (n/a); bootstrap CIs exclude "
          "resamples where the statistic is undefined.")

    print("\n### Pairwise exact McNemar tests on instance-level decisions (two-sided)\n")
    print("b = instances where only rule A claims agreement, c = only rule B. No multiple-comparison correction.\n")
    print("| rule A | rule B | verified-agreement: b / c | p | other: b / c | p |")
    print("| --- | --- | ---: | ---: | ---: | ---: |")
    for a, b in itertools.combinations(rows, 2):
        out = []
        for grp in (pos, others):
            nb = sum(1 for i in grp if a["claim"][i] and not b["claim"][i])
            nc = sum(1 for i in grp if b["claim"][i] and not a["claim"][i])
            out.append(f"{nb} / {nc} | {fmt_p(mcnemar_exact(nb, nc))}")
        print(f"| `{a['name']}` | `{b['name']}` | {out[0]} | {out[1]} |")


if __name__ == "__main__":
    main()
