# Artifact availability as credibility

**Date:** 2026-09-13

## What

In this subfield, what a paper actually ships predicts how seriously it is
taken far better than its abstract does. Claiming a release and not making one
is common enough to be the norm rather than the exception.

## Why it mattered

It sets the standard konsensu has to meet if the corpus is ever published, and
it supplies the reason direction 3 (a public labeled corpus of LLM review
findings with lineage attribution) is a contribution regardless of what the
results say. The gap is not that nobody thought of it. The gap is that nobody
ships.

## Evidence

Three papers examined in depth, 2026-09-12/13:

| paper | artifact | citations |
| --- | --- | ---: |
| `2606.15689` "Bigger Isn't Always Better" | abstract claims "publicly available"; **no URL anywhere in the paper**; §5.6 says release is planned | 0 |
| `2604.19049` Refute-or-Promote | claims arXiv ancillary files; `arxiv.org/src/2604.19049/anc` returns "No Ancillary files". Zenodo DOI resolves to a 3-file GitHub repo: MIT `LICENSE`, `README.md` of **33 bytes** containing only the arXiv URL, and `strat.md`, a 76-line prompt playbook. No code, no logs, no dataset | 0 |
| `2603.23448` c-CRAB | github.com/c-CRAB-Benchmark/dataset — 17.9 MB: pipeline code, Docker builders, stage0–stage4 funnel JSONL, four per-tool result archives, `run_batch_tool_eval.py` | 7, two in journals |

`2509.01494` SWR-Bench, the only peer-reviewed one of the set (FSE 2026,
`10.1145/3808144`), has 11 citations.

## Theoretical parallel

Artifact evaluation tracks — ICSE, FSE and ASE all run one, awarding
Available / Functional / Reusable badges. The badges exist because
unreproducible claims were endemic. Related: the replication crisis literature,
and Collberg & Proebsting, "Repeatability in Computer Systems Research",
*CACM* (2016), which found most published systems results could not be rebuilt
from what the authors shipped.

## How to apply it

Ship the corpus, the labels, the rubric, the matcher implementations and the
analysis scripts, and target an artifact badge. The weakness Juan identified —
"my own corpus judged by me seems as suspect as the other papers" — is
partially answered by making every judgment inspectable and correctable by
critics. Exposure is the feature.

## What would falsify it

If a heavily-cited paper in this space turned out to ship nothing, the
correlation weakens. n = 4 here; treat it as a working heuristic, not a law.
