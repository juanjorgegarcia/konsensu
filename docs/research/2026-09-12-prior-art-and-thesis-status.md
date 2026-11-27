# Prior art sweep and thesis status — session of 2026-09-12

**Read this first on resume.** It carries the things that exist in no other
file: what the literature says, which claims were verified and by whom, what
was retracted, and the one experiment that decides whether konsensu's central
claim survives.

Companion documents from the same session:
- [`docs/STATE-2026-09.md`](../STATE-2026-09.md) — repo reality check, repairs applied
- [`2026-09-12-lineage-effect-vs-sampling-noise.md`](2026-09-12-lineage-effect-vs-sampling-noise.md) — partially retracted, read the retraction
- [`2026-09-12-bugsinpy-report-to-defect-ratio.md`](2026-09-12-bugsinpy-report-to-defect-ratio.md) — contains a corrected error, read §Correction

---

## 1. The thesis, and where each leg now stands

konsensu's claim has two legs.

**Leg 1 — cross-vendor agreement is a trust signal.** Status: **badly damaged
by peer-reviewed work.**

**Leg 2 — the cross-vendor union finds more real bugs (+444% unique P0/P1).**
Status: **untested, and testable from the existing corpus.** See §5.

---

## 2. Literature — verified, with reception checked

Reception was checked for each because scrutiny applied only to inconvenient
papers is its own bias.

### Against the thesis, and methodologically sound

**arXiv:2506.07962 — "Correlated Errors in Large Language Models"** (Kim, Garg,
Peng, Garg; Cornell). **ICML 2025 main proceedings**
(proceedings.mlr.press/v267/kim25e.html). Cited by ≥3 later papers. 350+ models.

> "models agree 60% of the time when both models err" (random choice among
> wrong answers would give 1/3)

> "even after conditioning on these factors, pairs of models that are more
> accurate individually also have more correlated errors. **This means that
> newer models that differ on the surface may be converging in their outputs.**"

Note the date: **June 2025 / ICML July 2025 — ten months before H1 began.**
This was findable and was missed.

**arXiv:2605.29800 — "Nine Judges, Two Effective Votes"** (Guneet Kohli,
Apple). Hosted at machinelearning.apple.com. Cited by ≥2 later papers
(RoPoLL 2606.30931; Forged Peer Judgments 2608.07920). 9 frontier LLMs, 7
families, 3 NLI datasets, 100 human annotations per item.

Arithmetic verified independently in-session — Kish formula
`neff = k/(1+(k−1)·φ̄)` reproduces **every** row of Table 4 exactly:

| condition | φ̄ | computed neff | reported |
| --- | ---: | ---: | ---: |
| baseline T=0 | .391 | 2.180 | 2.18 |
| reframed prompt | .394 | 2.168 | 2.17 |
| reversed labels | .399 | 2.147 | 2.15 |
| chain-of-thought | .456 | 1.936 | 1.94 |
| temp 0.5 | .393 | 2.172 | 2.17 |
| RewardBench | .440 | 1.991 | 1.99 |

Independence ratio 2.18/9 = 24.2% ✓. Cross-validated by an independent
eigenvalue estimate (2.16) and a permutation test (p < 10⁻⁴, z = 65.6).

The number that matters most for konsensu:

> "Even for unanimous items (panel entropy = 0, n = 319), accuracy is 90.9% —
> not the 99.99% that Condorcet would predict for 9 independent voters each
> with ∼68% accuracy."

**When all nine agree, they are still wrong ~9% of the time.** 51 items (5.1%)
had all 9 judges wrong, against an independence prediction of under 1.

Scope limit: NLI classification, not code review. Whether code review behaves
the same is open — and is a question konsensu could answer.

### The control has been run, and konsensu loses it

**arXiv:2607.21656 — "Cross-Model LLM Code Review: Should you use Claude to
review Codex or vice versa?"** (Xiang, Zhang, Zhang, Xu; 2026-07-22; Agentic SE
@ KDD'26 workshop). Abstract verified directly. 116 LiveCodeBench tasks, six
conditions including **both same-model controls**.

> "Claude review raises Codex drafts from 71.6% to 89.7% (p_BH=.001); **Codex
> self review raises them to 84.5%** (p_BH=.022). The reverse direction does not
> pay off: Codex reviewing Claude drafts drops the pass rate from 91.4% to
> 82.8% (p_BH=.046), and Claude self review leaves the 91.4% baseline
> unchanged."

Cross-vendor +18.1pp; same-vendor self-review +12.9pp. **The same model
reviewing its own work captures 71% of the cross-vendor gain**, and the reverse
ordering is *negative*. The effect tracks **reviewer strength, not lineage
distance**.

Workshop-tier, no citations yet, but the numbers are in the abstract and
self-consistent.

### For the thesis

**arXiv:2603.23448 — c-CRAB** (NUS, Zhejiang, SonarSource). The cleanest
cross-vendor union measurement in code review. Ground truth is executable tests
synthesised from human review comments.

> "Taking the union across all four tools, 97 out of the 234 tests were passed
> by at least one tool (41.5%)"

Best single tool (Claude Code) = 75. **Union/best = 1.29× (+29.3%)**, and 32%
of the union is single-tool-unique. Venn region counts sum to exactly 97 —
arithmetic clean.

**Decisive caveat: c-CRAB is recall-only. There is no precision metric**, so
adding tools cannot lose. Derived from its own comment counts (the paper never
divides them): **99.6 extra comments per extra useful finding.** That is the
reviewer-cost number, and it is unpublished.

**Greptile model-inversion** (greptile.com/blog/model-inversion, 2026-07-21).
500 Claude-authored + 500 Codex-authored PRs, ~1500 ground-truth comments, **3
runs per PR**.

> "both models find more bugs in code written by the other model than in code
> they wrote themselves"

**Unresolved:** the recall figures exist only in a chart, not in text. Two
independent readings disagree on which values map to which cell — effect is
either +2.0/+3.2pp or +8.3/+9.5pp. Direction consistent both ways. Needs
someone to open the SVG.

### The paper that supposedly refutes the thesis is broken

**arXiv:2606.15689 — "Bigger Isn't Always Better"** (Kumar, Bararia, Raj;
2026-04-09). Same lineage mix as konsensu (Sonnet 4.6, Haiku 4.5, GPT-5.4-mini,
MiniMax M2.7, GLM-5 Turbo). Concluded "ensembles hurt F1."

**Read in full from PDF. Its §4.7 Table 9 is arithmetically impossible.**

Stated definition: *"Union means: a finding is kept if either model flagged
it."* Under that definition union recall cannot fall below any input's recall.
Reported: Haiku alone R = 0.293; every union row lower (0.226, 0.223, 0.215,
0.195). Meanwhile precision rises above both inputs (0.486 → 0.627/0.634/
0.664/0.694).

Both metrics move exactly as an **intersection** does. The ordering confirms
it: Sonnet (closest lineage) shows the smallest recall drop, GLM (most distant)
the largest drop and largest precision gain — intersection behaviour under
shrinking overlap. Under a real union the most distant model should give the
*largest* recall gain.

F1 = 2PR/(P+R) checks out on every row, so the arithmetic is internally
consistent; the set operation is mislabelled.

Second defect: its evidence for "models largely detect the same bugs" is *"for
55 of 150 samples, all five models found something."* Finding **something** on
the same sample is not finding the **same bug** — sample-level co-occurrence
reported as finding-level agreement.

Third: the abstract claims *"The evaluation framework and dataset are publicly
available"*; **no URL appears anywhere in the paper**, and §5.6 says release is
planned, not done.

Fourth: the ensemble test is **pairwise only** (Haiku + one other), never 3+.
konsensu runs 13.

**Reception: zero.** No citations, no discussion, no institutional page — only
arXiv mirrors and a ResearchGate copy. Five months in public, unchecked.

Undiscussed evidence *in its own Table 6* that favours lineage diversity:

```
Category      Haiku  Sonnet  GPT   Mini.  GLM
Security       69.6   69.6   69.6   71.1  69.6   ← identical across all five
Best Practice   6.7    0.0    0.0    0.0   0.0   ← only Haiku
Performance     0.0    0.0    0.0    0.0   4.5   ← only GLM
```

GLM (Zhipu lineage) is the sole model with nonzero recall on performance bugs.

---

## 3. The gap that is genuinely unexamined

**No paper studies the finding-identity function** — the matcher deciding when
two findings are the same finding. Every overlap, Jaccard, union and dedupe
number in this literature depends on one, and none specify theirs well enough
to reuse. Searched for specifically; nothing found.

The one paper that admits it is Snyk's (arXiv:2606.15762):

> "Different normalization choices change the exact percentages, which is why
> the signature is part of the chart handoff and reproducibility notes."

> "The scorer is generous. It matches by vulnerability type, not exact file,
> line, severity, or source-to-sink identity. A stricter scorer would likely
> reduce model agreement scores."

**konsensu has already quantified this effect.** Measured in-session over 1687
raw findings, varying only the identity function:

| identity function | groups | multi-lineage | merge rate |
| --- | ---: | ---: | ---: |
| current: `path │ category │ code_path_type │ title[0:120]` | 1588 | 7 | **0.4%** |
| drop title | 932 | 241 | **25.9%** |
| `path + category` | 775 | 255 | 32.9% |
| `path + line±7` | 1075 | 216 | 20.1% |
| `path` only | 465 | 233 | 50.1% |

Hashing the **model-authored title** collapses cross-lineage agreement from
~26% to 0.4%. But dropping title over-merges genuinely distinct bugs (verified
by inspection: four unrelated bugs in `poe_ninja_client.py` collapse to one).
**Line proximity is the missing signal; neither variant uses it.**

ADR 016 already specifies the fix on paper — a durable `finding_fingerprint`
excluding line numbers, split from a `finding_instance_id` carrying them. Never
implemented.

---

## 4. Corrections made this session — calibration record

Claims asserted then retracted, all caught by the user:

1. PoeAltCrafter as a clean corpus → ADR 011 bias #1 names it explicitly.
2. "ADR 011 is the most valuable thing in your repo" → rhetorical inflation,
   asserted before reading it.
3. ADR 011 pushes toward synthetic PRs → **false.** It prescribes external
   benchmarks: *"Phase 7 BugsInPy 20-PR baseline is the formal v0 benchmark.
   Future external benchmarks (OSS PRs from unrelated projects, third-party
   code-review datasets) extend it."* SWR-Bench is therefore sanctioned.
4. "No dataset can label your findings — not transferable in principle" →
   overstated. Clean-PRs, injected bugs, executable tests and SZZ-style history
   mining all adjudicate arbitrary findings.
5. "Commodity since Feb 2026" → overstated from a blog post and a 22-star repo.
6. "The control arm the field is missing" → **false**, it has been run three
   times. Retracted in the lineage doc.
7. "57 findings not even in the target file" → **false.** Measurement bug:
   compared against `manifest.affected_file` (which names only the known
   defect's file) instead of the diff's actual file set, and counted
   `is_holistic` findings as location misses. Recomputed: **0 off-diff.**
8. "More research wouldn't accomplish anything" → wrong, and the research
   overturned most of the above.

Pattern: relaying secondhand summaries at the confidence of verified fact.
**Standing rule going forward: if the primary source has not been opened, say
so.**

Also discovered, unprompted — a third provenance defect:
`lib/dispatch-claude.ts:93` records `temperature: 0.0` in metadata, but line
136 spawns `claude -p --model <m> --print` with **no temperature flag**. The
recorded `invocation_params` is fiction.

---

## 5. THE NEXT EXPERIMENT — singleton vs. consensus precision

This is the highest-value next action. It tests **both legs of the thesis at
once**, needs no new runs, no new corpus, and no external harness.

**Setup.** 1603 of 1635 clusters were found by exactly one lineage; 1625 by a
single lineage. So the corpus is overwhelmingly singletons, with a small
multi-lineage population.

**Procedure.** Draw a blind sample of singleton findings and a blind sample of
multi-lineage findings. Strip lineage, provider, and assigned severity. Shuffle.
Label into the three buckets (real-and-important / real-and-trivial / wrong,
plus `ambiguous`). Compare precision between the two groups.

**Interpretation.**
- Singletons much worse than multi-lineage findings → the +444% union breadth is
  largely noise. **konsensu is debunked by its own data**, which is a publishable
  result.
- Singletons comparable to multi-lineage findings → breadth is real, and
  agreement-as-trust is dead *without that mattering*, because the value was
  never agreement. konsensu is a **coverage** system, not a consensus system —
  and "consensus" was the wrong name for what it does.

Either outcome is publishable. That is what makes it the right experiment.

**Constraint carried from §3:** whichever identity function is used to define
"multi-lineage" changes the answer. Report the identity function alongside the
result, and ideally report under two.

---

## 6. Publishable directions, most defensible first

1. **Matcher sensitivity study.** How much reported cross-model complementarity
   is an artifact of identity-function choice. Data exists, effect measured,
   nobody has published it, and it reframes everyone else's numbers.
2. **Singleton vs. consensus precision** (§5).
3. **A public labeled corpus** of LLM review findings with lineage attribution
   and TP/trivial/FP labels. Does not exist. Contribution regardless of results.
4. **The negative result**: "we built cross-vendor consensus review, measured
   it, and here is why agreement is the wrong signal" — with the
   identity-function artifact as the mechanism, and ICML 2025 + Apple as
   supporting citations rather than refutations.

## 7. Product status

The pipeline is commodity: Mozilla.ai's Star Chamber (2026-02-22, now
`peteski22/agent-pragma`, 22 stars, Apache 2.0) implements fan-out, structured
JSON, location+category grouping, three agreement tiers, and debate rounds.
2ndOpinion sells weighted consensus. `ignite-corp/ai-dev-pr-review` has Jaccard
dedup at 0.6. CodeRabbit's "ensemble" is **routing** (different models per
pipeline stage), confirmed twice from their own posts.

**None of them publish evaluation numbers.** Star Chamber: none. 2ndOpinion:
n=1 codebase, "maybe 15%". Anthropic's "<1% false positive" is the rate
engineers *marked* findings incorrect — no ground truth, no denominator
discipline. CodeRabbit publishes pass-rate on 100 curated known issues, no
precision, and **no ensemble-vs-single ablation anywhere**.

On Martian's offline benchmark CodeRabbit — the one confirmed multi-lab tool —
ranks 15th of 18 on F1 and **last on precision** (32.6%, 194 FPs).

The surviving product angle is **accountability / audit trail** — unmeasured,
unmarketed by anyone, and specified in ADR 016/017 which are merged, binding,
and entirely unimplemented (grep for `disposition`, `sarif`, `fingerprint`
across `lib/` returns zero hits).

---

## 7b. Plan for the next session (decided 2026-09-13 01:45 BRT)

Order chosen by the user: **finish the evidence base, then act on it.**

**First — audit what is still unverified.** Do not act on the strategic picture
until these close, because the picture changed twice in one session on the
strength of single sources.

1. `2604.19049` (Refute-or-Promote) — PDF is in `C:\Users\juanj\Downloads\`.
   Only its OpenSSL narrative was read; the arithmetic was never checked. It is
   currently the main support for "refutation beats voting", so it matters.
2. Greptile chart — open `greptile.com/blog/model-inversion` in a browser and
   read the four bar values off the SVG. Two automated readings disagree by 4×
   (+2/+3pp vs +8/+9pp) and the numbers appear nowhere in the text.
3. Re-run the sweeps that hit HTTP 429 (arXiv API, Semantic Scholar) so ACM DL
   / IEEE / SSRN get real coverage. The file-drawer question was answered from
   thinner evidence than intended.
4. `2606.15689`'s diff-size claim (F1 0.657 → 0.043) — same harness as the
   broken table, currently unverified and currently being cited in these notes.
5. Reception check for `2603.23448` (c-CRAB) and `2509.01494` (SWR-Bench),
   which have not had one. Scrutiny has so far been applied unevenly.

**Then — the labeler and the singleton experiment (§5).** The labeler's three
defects block everything downstream; the user fixes those himself, with
questions and tests from me, not implementations.

## 8. Open items

**Unresolved factual questions**
- Greptile chart values: +2/+3pp or +8/+9pp (chart-only, two readings disagree).
- 2604.19049 (Refute-or-Promote) arithmetic not yet audited; only its narrative
  was read. PDF downloaded.
- arXiv and Semantic Scholar APIs returned HTTP 429 during the sweep, so
  ACM DL / IEEE / SSRN coverage is thinner than intended.
- 2606.15689's diff-size claim (F1 0.657 → 0.043, 15× drop) comes from the same
  harness that produced the broken table. Unverified.

**Awaiting a decision**
- Labeler defects (see below) — the user is fixing these deliberately, as a
  learning exercise. Do not write that code.
- Whether to accept ADR 011's strict reading or use PoeAltCrafter with bias
  disclosed. User leans toward "usable if disclosed", which is defensible.
- Identity key for labels: `content_hash` ("this bug") vs `(run_id, cluster_id)`
  ("this occurrence"). User leans toward judging once, with deliberate
  re-presentation for self-consistency checks.

**`scripts/blind-labeler.ts` — three defects, user is fixing**
1. Fixed-depth directory walk reaches 3 of 137 files (50 of 1635 findings).
   Corpus has three depths and rounds 1–3; the walk only opens `round-1`.
2. Dedupe on `cluster_id` alone. `cluster_id` is a per-run row number
   (`r${round}-c${idx}`) — 1635 findings, 148 distinct values, `r1-c0` occurs
   76×. Would offer **18 findings** today.
3. `sort(() => Math.random() - 0.5)` is not a uniform shuffle.

Also needed per user: duplicate-noting must be a **quantitative field**
(record which finding a duplicate duplicates), not a free-text note, so the
dedupe error rate becomes a measured result.

**Repo state**
- Suite 686 pass / 0 fail; `tsc --noEmit` clean.
- Fleet: `claude` works (claude-sonnet-4-6). `codex` v0.130.0 fails
  (`--full-auto` deprecated, removed in v0.147.0). `gemini` dead —
  Google retired Code Assist for individuals **2026-06-18**, no grace period.
  `opencode`/`ollama` not installed. `OPENROUTER_API_KEY` unset; free roster
  turned over completely, pinned `:free` IDs likely stale.
  `.konsensu/structural-quorum.json` requires openai + google lineages, so
  full-fleet live runs cannot pass the gate.
- `runs/` is **20MB, gitignored, and exists only on this machine and the stale
  Windows checkout** (`C:\Users\juanj\work\konsensu\runs\`, 17MB). It is the
  entire corpus. No third copy.
- Paper PDFs the user downloaded sit in `C:\Users\juanj\Downloads\`
  (2606.15689v1, 2604.19049v1, 2506.07962v1, 2605.29800v1). Not backed up.

**Artifacts published this session**
- Anatomy of a Finding — https://claude.ai/code/artifact/e6a201da-8c24-4d9c-bbbc-fe275d2481ec
- The konsensu Register — https://claude.ai/code/artifact/bd7c97ca-6367-4b17-940e-1944726ebbca
