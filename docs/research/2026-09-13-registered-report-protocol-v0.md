# Registered-report protocol v0 — does lineage diversity do anything?

**Status:** draft for review. Literature sweep landed 2026-09-13 18:00 BRT;
§3.3, §14 and §17 rewritten against it. One earlier project claim was wrong and
is corrected in §3.3.
**Decisions still owed by Juan** are collected in §16 and marked `[DECIDE]`
inline. Nothing here is committed until those close.

**Target:** a registered-report track (MSR, ICSE or FSE). A registered report
is reviewed on its method before results exist; acceptance in principle means
publication follows whether the result is positive or negative. That property
is doing real work for us — see §2.3.

---

## 1. The claim under test

konsensu was built on two propositions.

**Leg 1 — cross-vendor agreement is a trust signal.** Not refuted. The word
was used loosely earlier in this project's notes and does not survive contact
with what the sources actually claim.

What is established is that the **mechanism** leg 1 depends on — independent
models make independent errors, so agreement is evidence of correctness — fails
in two adjacent domains. Kim et al. (ICML 2025, 350+ models) find models agree
60% of the time when both err against a 33% chance baseline, and that error
correlation *rises* with capability. Kohli (Apple) finds nine frontier judges
carry ~2.18 independent votes, and unanimous items are 90.9% accurate rather
than the 99.99% independence would predict.

Neither paper studies code review. **Nobody has tested the claim directly in
this domain, including us.** So leg 1 is a live question whose mechanism is in
serious doubt, not a closed one — and RQ4 (§3.4) is where it gets tested, since
adjudication is the layer where the favourable evidence sits. Details and
verification in
[`2026-09-12-prior-art-and-thesis-status.md`](2026-09-12-prior-art-and-thesis-status.md).

**Leg 2 — the cross-lineage union finds more real defects.** Untested. This
protocol tests it, and tests it against the control that decides the matter.

### 1.1 The control nobody has run at scale

Published comparisons pit a diverse ensemble against a *single* run of a single
model. That comparison is rigged: the ensemble had more compute. The honest
question is whether diversity of lineage buys anything **that repetition of the
best single lineage would not buy at the same cost**.

Where that control has been run, it has not favoured diversity:

- Xiang et al. (Agentic SE @ KDD'26): cross-vendor review lifts pass rate
  +18.1pp, same-vendor self-review +12.9pp. Self-review captures **71%** of the
  cross-vendor gain at n=1.
- Self-MoA: same-model repeated sampling beats heterogeneous mixture-of-agents
  by 6.6% on general tasks.

Neither runs it at n>2 for code review. konsensu dispatches 13 lineages, so it
is positioned to run exactly that comparison, and it is the experiment most
likely to kill the project. That is why it is first.

---

## 2. Research questions

**RQ1 — equal budget.** At matched compute budget, does a panel of *N distinct
lineages* detect more known defects than *N runs of the single strongest
lineage*?

**RQ2 — matcher sensitivity.** How much of any measured complementarity — ours
and the published figures — is an artifact of the finding-identity function
used to decide when two findings are the same finding?

**RQ3 — mechanical precision.** Can the false-positive cost of a union be
estimated without per-finding human labeling, and does multi-lineage agreement
predict precision?

**RQ4 — the same question at the adjudication layer.** Does a panel of raters
from distinct lineages *judge* findings more accurately than the best single
rater? konsensu's thesis pointed at arbitration rather than generation, and it
may be where the thesis actually lives (§3.4).

### 2.1 Hypotheses, stated so they can fail

- **H1.** Detection rate of N distinct lineages > detection rate of N runs of
  the best single lineage, at equal N. *Directional; konsensu requires it.*
- **H2.** Complementarity metrics (union/best ratio, Jaccard, unique-finding
  share) vary by more than 2× across reasonable identity functions applied to
  the same underlying findings. *Non-directional in effect on konsensu; a
  methodological claim about the field.*
- **H3.** Findings reported by ≥2 lineages have higher precision than findings
  reported by exactly one. *Directional; konsensu's union story requires
  either this, or H3 failing while precision stays flat — see §9.*

### 2.2 Why these three

RQ1 is decisive: it can end the project. RQ2 is the only question in this space
that is genuinely unexamined and it is already half-measured, so it is the most
defensible contribution regardless of RQ1's outcome. RQ3 is the methodological
enabler — without it, RQ1 and every published union result are recall-only and
therefore cannot see a union's cost.

### 2.3 Why a registered report specifically

Three problems it solves at once.

1. **The rubric cannot be tuned to the answer.** Fixing the labeling rubric and
   analysis plan before seeing results removes the strongest objection to a
   single-author corpus.
2. **The negative result gets published.** The most likely outcome is that H1
   fails. Under normal review a null result on one's own system is hard to
   place; under a registered report it is guaranteed.
3. **The design is reviewed before the expensive part.** Eleven hours of
   labeling and a fleet of dispatches happen after reviewers have said the
   method is sound, not before.

---

## 3. Design

### 3.1 RQ1 — equal-budget detection

**Unit of analysis:** one benchmark instance (a pull request or a defect
fixture) with a known defect.

**Arms**, each at budget N (`[DECIDE]` N; 4 and 8 proposed):

| arm | composition |
| --- | --- |
| A — diverse | N distinct lineages, one run each |
| B — repeated-best | N runs of the single strongest lineage |
| C — repeated-median | N runs of a median-performing lineage |
| D — singleton | 1 run of the strongest lineage (reference point) |

Arm C exists to separate "diversity helps" from "the best model helps". If A
beats C but not B, the effect is model strength, not lineage distance — which
is what Xiang et al. found at n=1.

**Strongest lineage** is determined on a held-out calibration split, never on
the evaluation split, and fixed before the main run.

**Outcome:** per-instance binary detection of the known defect, aggregated to a
detection rate per arm. Paired across instances, since every arm sees every
instance.

**Test:** McNemar's test for paired binary outcomes on A vs B; effect reported
as a difference in detection rate with a confidence interval, not only a
p-value. Multiple comparisons across arms corrected Benjamini-Hochberg.

**Budget accounting is part of the result.** Report wall-clock, token count and
dollar cost per arm. If A and B tie on detection but differ 3× in cost, that is
the finding.

### 3.2 RQ2 — matcher sensitivity

Hold the findings fixed; vary only the identity function. Already partially
measured on the konsensu corpus:

| identity function | groups | multi-lineage | merge rate |
| --- | ---: | ---: | ---: |
| `path │ category │ code_path_type │ title[0:120]` (current) | 1588 | 7 | 0.4% |
| drop title | 932 | 241 | 25.9% |
| `path + category` | 775 | 255 | 32.9% |
| `path + line±7` | 1075 | 216 | 20.1% |
| `path` only | 465 | 233 | 50.1% |

Extensions this protocol commits to:

- Add line proximity in combination with category and with title similarity —
  the current set has no variant using both title and line, and inspection
  showed dropping title over-merges (four unrelated bugs in one file collapsing
  to one) while keeping it under-merges catastrophically.
- Implement ADR 016's split: a durable `finding_fingerprint` excluding line
  numbers, and a `finding_instance_id` carrying them. This is the same code as
  the sweep; the ADR is merged, binding and unimplemented.
- Re-run the sweep **on c-CRAB's released per-tool outputs**, so the sensitivity
  claim is demonstrated on somebody else's data as well as ours. This is what
  converts H2 from "our numbers are fragile" to "the field's numbers are
  fragile", and it is the difference between a note and a paper.
- Report every RQ1 and RQ3 result under at least two identity functions.

**Reporting rule, pre-committed:** any complementarity figure is reported as a
range across identity functions, never as a point estimate.

### 3.3 RQ3 — mechanical precision

Five designs, from Juan's 2026-09-12 formulation (see
[`../learning/2026-09-13-mechanical-precision.md`](../learning/2026-09-13-mechanical-precision.md)).
Literature swept 2026-09-13; status per design:

| design | published? | applied to LLM review findings? |
| --- | --- | --- |
| 1 clean control | **yes** | **yes** — Automated Software Engineering 2026 (2603.00539, 8 citations), PrimeVul (2403.18624) |
| 2 held-out injection + capture-recapture reclassification | **no instances found, in any subfield** | no |
| 3 temporal / SZZ validation | yes, mature, for static analysis | **no** |
| 4 human dismissal mining | yes, well developed | **yes** |
| 5 execution-based refutation | yes (ISSTA 2021) | partial |

**Correction to the project's earlier position.** This protocol previously
asserted that clean-control runs were an unused idea in this literature. That
was wrong. 2603.00539 builds paired canonical-correct and buggy variants and
measures how often an LLM flags the correct implementation as defective — a
clean control on LLM reviewers, at a journal venue, with 8 citations. PrimeVul
does the paired vulnerable/patched design for vulnerability detection. The
design is established and we cite it rather than claim it.

**Primary instrument — clean control, in a variant that is genuinely untested.**
The published work scores *paired binary classification over whole functions*:
given this function, is it defective. konsensu produces free-form findings over
a diff, from many lineages. The sweep found no method paper that runs an
agentic reviewer on already-merged clean diffs and reports the resulting
finding rate as a precision ceiling. That is the narrow gap, and it is the one
we occupy — the instrument is borrowed, the application is new.

**Secondary — held-out injected defects. This is the novel contribution.**
Inject faults, reveal a subset to the oracle, withhold the rest, and check
findings the oracle scores as false positives against the withheld set. The
sweep found **zero published instances of this inversion**, not merely zero for
LLMs. Capture-recapture exists in software engineering — Mills' error seeding
(1972), Petersson et al. (*JSS* 2004), Briand, El Emam, Freimut & Laitenberger
(*IEEE TSE*) — and every use estimates **defects remaining**, the recall axis.
None estimates precision. None uses a held-out arm to promote an apparent false
positive back to a true positive. Seven distinct queries returned nothing;
they are listed in the sweep record so the gap claim is checkable rather than
asserted. `[DECIDE]` whether this is in v1 — it is the strongest novelty claim
available and also the most work.

**Calibration anchors from design 4, and they are unfavourable.** Two studies
mine real dismissals of automated review comments:

- 2607.03316 (31,073 review/feedback pairs, 10,191 PRs, 239 repos): **36.4%
  accepted, 7.3% discussion, 56.3% rejected**; 35.8% of functional-defect
  reviews rejected as invalid.
- 2508.18771 (*IEEE TSE* 2025, >22,000 comments, 178 repos, 16 AI review
  actions): human review comments addressed **60%** of the time, AI comments
  **0.9%–19.2%**.

These are the best external estimates of LLM review precision in the wild, and
they set expectations for what our clean-control numbers should look like. If
ours come out far more flattering, that is a signal to distrust our oracle
before celebrating.

**Caveat that constrains the "no human labeling" framing.** Neither design-4
study is label-free. Both hand-coded a sample (297 and 150 comments
respectively) and used an LLM classifier for the remainder, reporting agreement
against the manual labels (Cohen's kappa 0.674–0.78). That is the same shape
our §6 validation sample takes, and it is the honest standard: mechanical
scoring validated against a small dual-rated human sample, with the agreement
statistic published.

**Design 5 limitation worth pre-empting.** Kallingal Joshy et al. (ISSTA 2021,
arXiv:2106.04735) could make only **68.5%** of static-analysis warnings
executable at all, confirming 48 true and 27 false positives from 1,955
warnings. Execution decides a minority of findings. It is a supplement, not a
primary instrument.

**Deferred, stated so reviewers see we know they exist.** Design 3 applied to
LLM findings is empty — but it is unapplied rather than uninvented, since SZZ,
warning-lifetime and actionable-alert prediction are mature and portable. Kim &
Ernst's own caveat applies: there is no clean split between the lifetimes of
actionable and unactionable alerts, so lifetime is a weak proxy. Design 4 at
scale is a separate paper.

**Human labeling, minimised.** Used only to validate that the mechanical
matcher agrees with a human on a sample — target ~50 findings, dual-rated,
agreement beyond chance reported (Cohen's kappa). Not the primary precision
measure.

### 3.4 RQ4 — cross-lineage adjudication

**Origin:** Juan, 2026-09-13, on seeing LLM raters proposed as panel members:
*"what if different lineages get more precision here? like the sum of them get
all the right labels decided."*

**Why this is not a footnote.** konsensu fans out to many reviewers, then
arbitrates. RQ1 tests the fan-out. This tests the arbiter — and ADR 004 already
locates konsensu's claimed IP at the arbiter layer, not the invocation layer.
More to the point, the evidence assembled over the last two days splits cleanly
along that seam:

| evidence | layer | direction |
| --- | --- | --- |
| Xiang et al.: cross-vendor review of drafts +18.1pp | adjudication | favourable |
| Refute-or-Promote: cross-model critic found errors in 3/19 same-family-approved fixes | adjudication | favourable |
| Kim et al. (ICML 2025): error correlation rises with capability | generation | unfavourable |
| Self-MoA: same-model repeated sampling beats heterogeneous mixture | generation | unfavourable |
| Kohli (Apple): 9 judges = 2.18 effective votes; unanimous items still 9% wrong | adjudication | mixed — saturates fast, but 90.9% on unanimous beats base rate |

**Every favourable result is adjudication-side. Every unfavourable one is
generation-side.** That pattern sat in the notes for two days unnamed. If it
holds under test, konsensu is not a fan-out generator that happens to
arbitrate; it is an arbiter that happens to need inputs — a reframing that
survives RQ1 killing the generation thesis.

**Design.** Raters: N LLM raters of distinct lineages, plus the random and
majority-class baselines, plus the human seed sample (§6b). Items: findings of
known status — planted fabrications, findings that provably locate a benchmark
defect, and the held-out injected defects from §3.3. Ground truth exists by
construction, so this measures **accuracy**, not merely agreement.

Compare best single rater against majority vote, unanimity-gated, and
Dawid-Skene aggregate, at matched rater count. The equal-budget discipline from
RQ1 applies unchanged: N distinct lineages against N samples of the strongest
single rater.

**Why it is cheap.** Adjudicating an existing finding is a short prompt with a
short answer. Quota reaches much further than for full diff reviews, so RQ4 is
affordable at an N where RQ1 is not.

**What would falsify it.** If panel accuracy saturates at the best single
rater, adjudication behaves like generation and the reframing dies with the
original thesis. Kohli's 2.18-of-9 predicts heavy saturation, so this is a real
possibility rather than a formality. If distinct-lineage panels beat
same-lineage panels of equal size, it is the first such result for code-review
adjudication.

**Second-order result, free either way.** If LLM raters of different lineages
converge on the *same wrong* labels — measurable against the planted items —
that is correlated error reproduced on the judging task rather than the
answering task, extending Kim et al. into a domain they did not test.

## 4. Materials

| corpus | what it gives | what it cannot give |
| --- | --- | --- |
| **c-CRAB** (184 instances / 234 executable tests, Docker images, 4 published baselines) | external validity, mechanical adjudication, comparison against PR-agent / Devin / Claude Code / Codex | recall-only by construction; truth source is human review comments, so findings outside that set are unadjudicated |
| **BugsInPy** | paired buggy/fixed versions for the clean control; real defects, externally curated; sanctioned by ADR 011 | Python only; small defects |
| **konsensu corpus** (1687 raw findings, 13 lineages, multi-round) | the only place the matcher sensitivity study can run at lineage depth; multi-round data | produced by us; PoeAltCrafter bias documented in ADR 011 |

**Why all three rather than one.** They fail in different directions. c-CRAB is
credible and shallow — four tools, no lineage control, recall-only. The
konsensu corpus is deep and suspect — thirteen lineages, multiple rounds,
authored by the person reporting the result. BugsInPy supplies the paired
clean versions neither of the others gives cheaply. A result that holds on our
corpus and fails on c-CRAB is an artifact of our data; a result that holds on
both is a result. This is the ordinary internal-versus-external validity
pairing, and reviewers ask for it.

---

## 5. Analysis plan, fixed in advance

1. Calibration split selects the strongest and median lineages. Evaluation
   split untouched until arms are fixed.
2. Detection scored mechanically. The finding-to-ground-truth matcher is itself
   an identity function and is reported under the same two variants as §3.2.
3. Primary test: McNemar on A vs B. Secondary: A vs C, A vs D, B vs D.
   Benjamini-Hochberg across the family.
4. Clean-control finding rates per arm, reported alongside detection.
5. Every table reported twice, once per identity function.
6. No arm, instance or lineage is dropped after seeing results. Exclusions are
   specified now: an instance is excluded only if its Docker image fails to
   build or its test does not reproduce fail→pass before any arm runs.

---

## 6. Sampling and power

RQ1 is paired binary; power depends on the discordant-pair rate, which is
unknown until the pilot. Pilot: 30 instances, all arms, to estimate.

RQ3's human-validation sample: ~50 findings, dual-rated.

If the §3.3-secondary or an H3 precision comparison is run on the konsensu
corpus, the two-proportion sizing applies: roughly 96 per group to detect a
20-percentage-point difference, 171 per group for 15 points, at the
conventional 5% / 80% settings. See
[`../learning/2026-09-13-statistical-power.md`](../learning/2026-09-13-statistical-power.md).

**Constraint that gates H3:** under the current identity function only 7
clusters are multi-lineage. H3 is not runnable at all without adopting a looser
matcher — which is the variable RQ2 studies. This circularity is not avoidable
and is handled by reporting H3 under both matchers and treating the spread as
part of the result.

---

### 6b. Rater panel design

A single second rater is the weakest available answer, and the labeling problem
has better machinery. Five components, all cheap:

**Baselines, to establish the floor.** A *random rater* labeling at the observed
base rate, and a *majority-class rater* always answering "real". Any human or
classifier must beat both. Reporting them makes "agreement was 0.74"
interpretable rather than decorative.

**Planted items, to measure accuracy rather than agreement.** Insert findings
whose status is known — fabricated ones that are definitely wrong, and ones
that provably locate a benchmark's known defect. Agreement says whether two
raters are consistent; planted items say whether either is *correct*. Standard
gold-item methodology from crowdsourcing; costs only the items.

**Perturbed re-presentation, to test what the judgment tracks.** Show the same
finding twice, separated in time, once with its title reworded. If verdicts
change with surface form, the rater is responding to phrasing, not content —
exactly the failure mode RQ2 measures in the *matcher*. Same construct, applied
to the human. Juan's formulation: *"same finding different time, same finding
different title wording."*

**Dawid-Skene aggregation, instead of one agreement number.** With several
imperfect raters and no ground truth, Dawid & Skene (1979) jointly estimates the
true label *and* each rater's reliability rather than assuming any rater is
correct. Standard for this exact situation, and it accepts human and machine
raters in one model.

**LLM raters as panel members, not as the answer.** Several LLM raters of
different lineages, scored against the planted items like everyone else.
Legitimate only because the planted items make their accuracy measurable. Bonus
result: if LLM raters of different lineages converge on the *same wrong* labels,
that is correlated error in a new domain — the ICML 2025 finding reproduced on
the judging task rather than the answering task.

Human seed sample: Juan plus one external rater (`[DECIDE]` who; an external reviewer
ruled out 2026-09-13). Size follows the design-4 precedent — 150 to 300
hand-coded items, machine classification of the remainder, agreement reported.

---

## 7. Falsification — what kills what

| result | consequence |
| --- | --- |
| A ≈ B at equal N | **konsensu's core premise is dead.** Lineage diversity buys nothing repetition would not. Publish as a negative result. |
| A > B but A ≈ C | The effect is reviewer strength, not lineage distance. konsensu's framing is wrong even if the panel helps. Matches Xiang et al. |
| A > B and A > C | Leg 2 survives at equal budget. First such evidence at n>2 for code review. |
| Clean-control rate scales with N in A but not B | Union breadth is bought with noise; the cost is quantified for the first time. |
| Complementarity range across matchers < 2× | H2 fails; the identity function is not the artifact we claim, and RQ2 becomes a null worth reporting anyway. |
| H3 fails while singleton precision stays high | Agreement is not the signal *and that does not matter* — konsensu is a coverage system, and "consensus" was the wrong name. |

Every row is publishable. That is the test of whether the design is honest.

---

## 8. Assumptions

Stated so they can be attacked.

1. **Known defects are representative of defects reviewers should catch.**
   Benchmark defects are ones someone already found, fixed and wrote a test
   for. They are not a random sample of real defects.
2. **Detection is decidable by location plus description matching.** It is not,
   fully — the "right location, wrong explanation" case will be scored as a hit.
3. **Lineage is the right diversity axis.** We treat vendor/lineage as the unit
   of independence. Kim et al. suggest capability may matter more than lineage,
   which RQ1 arm C partially addresses and does not settle.
4. **Findings on fixed code approximate false positives.** They may be real
   pre-existing defects. This biases the false-positive proxy *upward*, making
   it conservative for our purposes — the direction matters and is stated.
5. **Equal N is a fair budget match.** Token counts differ across lineages. We
   report cost three ways rather than asserting one is correct.
6. **The corpus is reusable.** 1687 findings were produced under a pipeline that
   has since changed. Runs predating the provenance fixes are flagged, not
   silently merged.

---

## 9. Where we could be oversimplifying

- **Treating detection as binary.** A finding that identifies the defect but
  misjudges severity, or catches one of three interacting causes, is scored
  identically to a perfect one.
- **Treating lineage as a clean partition.** Models within a lineage differ by
  size and training date; models across lineages may share data sources. The
  partition is a convenience.
- **One round.** konsensu's pipeline is a 3-round review→fix loop. Evaluating
  round 1 in isolation measures a different system than the one we ship.
  `[DECIDE]` whether rounds are in scope for v1.

## 10. Where we could be overcomplicating

- Four arms may be two arms too many. If A ≈ B, arms C and D are decoration.
  Mitigation: run the pilot with all four, drop to the informative pair for the
  main run, and pre-register that decision rule now rather than after seeing
  the numbers.
- Three corpora may be one too many. BugsInPy earns its place only if c-CRAB's
  fixed versions turn out to be awkward to reach. Check that first.

## 11. Where we could be wrong

- **The strongest-lineage choice may not transfer.** A model strongest on
  calibration may not be strongest on evaluation, which would deflate arm B
  unfairly and flatter konsensu. Report calibration-vs-evaluation rank stability.
- **Free-tier models may be rate-limited into a worse arm.** Availability is not
  capability. Failed dispatches must be recorded as failures, not as misses.
- **We may be measuring prompt quality, not lineage.** All lineages get the same
  prompt, which may suit some better. A prompt-sensitivity check on two
  lineages is cheap insurance.

---

## 12. Threats to validity

**Internal.** Provider non-determinism; version drift over a multi-week run;
fleet breakage mid-experiment (`codex` v0.130.0 fails on removed `--full-auto`;
`gemini` retired for individuals 2026-06-18). Pin versions, record them per
dispatch, and rerun a calibration subset at the end to detect drift.

**External.** c-CRAB derives from SWE-CARE; BugsInPy is Python. Neither
generalises to large proprietary codebases. Say so.

**Construct.** "Real defect" is operationalised as "the benchmark's known
defect", which is narrower than the concept. The clean control partially
compensates by measuring what is reported when no known defect exists.

**Conclusion.** Single operator. Mitigated by mechanical adjudication for the
primary outcomes, dual rating with reported agreement for the human sample,
pre-registration of the analysis, and full artifact release.

---

## 13. What we do not claim

- Not that agreement is a trust signal. That is refuted and we cite it as such.
- Not that konsensu is a better product than any commercial reviewer.
- Not a precision figure for arbitrary findings in the wild.
- Not that these results transfer beyond Python and the benchmark's defect
  classes.

---

## 14. Contributions if everything works

1. The first equal-budget diversity-versus-repetition comparison at n>2 for
   code review.
2. A demonstration that published complementarity numbers are a function of an
   unspecified identity function, shown on the field's own released data.
3. The first held-out-injection capture-recapture estimate of *detector
   precision*. Capture-recapture in software engineering has always estimated
   defects remaining; inverting it to reclassify apparent false positives has
   no published instance in any subfield (§3.3). Plus the first clean-control
   measurement applied to free-form agentic review output rather than paired
   binary classification.
4. A public corpus of LLM review findings with lineage attribution, labels, the
   rubric, and every matcher implementation — the thing nobody in this space
   currently ships.

Contribution 2 survives even if 1 and 3 return nulls, which is the design's
insurance policy.

---

## 15. Sequence and dependencies

1. Implement ADR 016 fingerprints. Unblocks RQ2. No new runs, no labels.
2. Run the matcher sweep on the konsensu corpus, then on c-CRAB's released
   outputs. Produces H2's result.
3. Repair the fleet. Required before any new dispatch. `codex` flag removal,
   `gemini` replacement, OpenRouter roster refresh, structural-quorum gate in
   `.konsensu/structural-quorum.json` currently requires openai + google.
4. Pilot: 30 instances, four arms, both corpora reachable.
5. Size the main run from the pilot. Write the registered report. Submit.
6. Main run after acceptance in principle.

Steps 1 and 2 are unblocked today and need nothing from step 3.

---

## 15a. Quota is the binding constraint, not money

The zero-cost preset makes marginal dollar cost ~$0. It does not make the study
free: free and subscription tiers are rate-limited, and the limits bind
**asymmetrically across arms**.

Verified 2026-09-13, OpenRouter free models (IDs ending `:free`):

| limit | value |
| --- | --- |
| requests per minute | 20 |
| requests per day, lifetime credits < $10 | **50** |
| requests per day, lifetime credits >= $10 | **1000** |

A one-time $10 purchase raises the daily ceiling 20x, permanently. Cheapest
unblock available; do it before the pilot.

Run volume, at 3N+1 runs per instance:

| N | runs/instance | x 184 instances | x 60 instances |
| ---: | ---: | ---: | ---: |
| 4 | 13 | 2,392 | 780 |
| 8 | 25 | 4,600 | 1,500 |

**The asymmetry matters more than the totals.** Arm A spreads N runs across N
providers — one call against each of N separate quotas. Arm B concentrates N
runs on a single provider — N calls against one quota. Repetition is therefore
*operationally more expensive than diversity* under free and subscription
tiers, the reverse of the usual assumption.

Two consequences:

1. **Resumability is an engineering requirement, not a statistical rule.**
   Hitting a rate limit must not end a run — the harness checkpoints per
   dispatch, so exhausting a quota costs at most the request in flight and the
   run resumes on the next window. Requirements: idempotent per-dispatch run
   IDs, a manifest recording which (instance, arm, replicate) cells are
   complete, and a resume path that re-dispatches only the missing cells. With
   that in place a quota ceiling changes wall-clock, not the design.

   The scoring rule then applies only to genuine unavailability — a retired
   model, a dead API, a provider that will not serve at all. In that case the
   cell is recorded as a failure and the comparison suspended, never scored as
   a miss. Pre-committed here so it cannot be decided after seeing results.

   **Status 2026-09-13:** the $10 OpenRouter threshold is already met, so the
   free-tier ceiling is 1000 requests/day, not 50.
2. **A finding worth reporting.** "At zero marginal cost, diversity is easier to
   obtain than repetition" is a practical observation independent of whether
   diversity detects more. Discussion, not results.

**Budget dial: cut instances, never N.** N is the hypothesis — the question is
whether the diversity-versus-repetition gap scales with panel size. Instance
count is sampling. A stratified sample of 60-80 c-CRAB instances may have
adequate power for a paired binary comparison; the pilot's discordant-pair rate
decides. Shrinking N to save quota trades the experiment for the budget.

**Decided:** arm B runs on a subscription CLI (`claude`, `codex`), not the
OpenRouter free tier, so the control is not the arm most likely to starve.
Product-side cost constraints (ADR 002) do not govern the evaluation harness —
this is research, and the harness buys whatever compute the comparison needs.
The paper states which arm ran on which tier.

## 15b. Venue — verified 2026-09-13

**Correction.** This section previously warned that posting to arXiv might
foreclose a registered-report track irreversibly, and advised checking before
posting. **The opposite is true.** MSR's registered-reports track *requires*
public preprinting: the Stage 1 accepted report must be posted to a preprint
server with a publicly accessible DOI before 28 Feb 2027, as a precondition for
Stage 2. Unfalsifiable timestamping is the point of the format. None of the
four venues surveyed prohibits or restricts preprint posting; every restriction
found concerns anonymity hygiene (do not name the venue; at MSR-Technical and
ASE, do not reuse the submission title), never the preprint's existence.

FSE 2027 states the carve-out outright: *"The double submission restriction
applies only to refereed journals and conferences, not to unrefereed forums
(e.g. arXiv.org)."* ACM's own policy agrees: *"Issuing the paper as a technical
report, posting the paper on a web site … does not disqualify it from appearing
in an ACM publication."* IEEE's preprint policy likewise permits arXiv, subject
to stamping the preprint with *"This work has been submitted to the IEEE for
possible publication"* at submission time.

### Target: MSR 2027 Registered Reports

MSR 2027, 26–27 April 2027, Convention Centre Dublin, co-located with ICSE 2027.
Track page: https://2027.msrconf.org/track/msr-2027-registered-reports

| date | milestone | days from 2026-09-13 |
| --- | --- | ---: |
| **Fri 13 Nov 2026** | Stage 1 abstract | **61** |
| **Fri 20 Nov 2026** | Stage 1 report submission | **68** |
| Wed 23 Dec 2026 | reviews returned | |
| Fri 15 Jan 2027 | response letter + revised report | |
| Thu 4 Feb 2027 | Stage 1 notification (IPA / CA / reject) | |
| Sun 28 Feb 2027 | **accepted report posted to a preprint server with public DOI** | |
| Thu 30 Sep 2027 | Stage 2 full paper to EMSE | |

Three outcomes at Stage 1. **In-Principle Acceptance**: *"If the protocol is
adhered to (or deviations are thoroughly justified), the study is likely to be
published."* **Continuity Acceptance**: feedback plus the chance to present, but
no Stage 2. **Rejection**. Four PC members review Stage 1, three review Stage 2.

**Hard format constraint.** Stage 1 must not exceed **6 pages plus 1 page of
references**, ACM double-column, *"The page limit is strict."* This document is
674 lines. Compression to ~6 pages is the single largest piece of writing work
between here and submission.

**Stage 2 goes to EMSE** (Springer, *Empirical Software Engineering*), not to
ACM or IEEE proceedings — so the ACM open-access APC does not apply on this
path. EMSE's own charges are **NOT VERIFIED**.

**No affiliation requirement found** in the call. Practical costs that do apply:
in-person presentation in Dublin is required for accepted reports, and an ORCID
iD is needed at publication.

**Anonymity model NOT VERIFIED.** The MSR 2027 RR call says nothing about
blinding. MSR 2020's RR call said review would be *"unblinded or single blind"*,
and the mandatory public-DOI preprint is logically incompatible with sustained
double-anonymity — but that is inference, not a 2027 statement. Ask the chairs
(Steffen Herbold, Universität Passau; Masanari Kondo, Kyushu University).

### The other three

| venue | registered reports | next deadline | note |
| --- | --- | --- | --- |
| **FSE 2027** | no | **2 Oct 2026** — 19 days | 18 pages, results required; ACM APC USD500/750 for an unaffiliated author unless waived, and ASE's page says *"waivers are rare"* |
| **ICSE 2027** | no | **passed** (30 Jun 2026) | next actionable edition is ICSE 2028, unannounced |
| **ASE** | no | ASE 2026 **passed**; ASE 2027 **NOT FOUND** — no site, no dates | |

FSE 2027 at 19 days would require a finished 18-page paper with results. Not
reachable. MSR RR at 68 days requires a 6-page protocol with no results, which
is what this document already is, over-long.

**Concurrent submission is prohibited everywhere** — ACM: *"Under no
circumstances shall a paper (or substantially the same paper) be simultaneously
submitted to two or more publications."* ICSE adds that resubmitting elsewhere
before withdrawing *"will lead to automatic rejection from ICSE 2027 as well as
any other venue adhering to this policy."* Sequential only.

## 16. Open decisions

Decided 2026-09-13:

- **Held-out injected defects — deferred as a full research question**, kept in
  v1 only as a calibration component that puts an error bar on the detection
  oracle (§3.3 secondary). Full treatment is the follow-up paper.
- **Multi-round evaluation — deferred to v2.** Round 1 only in v1, limitation
  stated in §12. v2 shape decided 2026-09-13: **round 2 is refutation, round 3
  is re-review** — two different operations, separately testable, rather than
  three homogeneous passes. Flagged for v2: konsensu's rounds 2–3 are a
  *refutation* loop,
  and there is a testable claim there — Song (cited in 2604.19049) reports that
  additional rounds **degrade** quality, while Refute-or-Promote's whole design
  assumes adversarial rounds help. Nobody has tested which holds for code
  review at n>1 round. Investigate before committing v2 scope.
- **Venue — arXiv plus MSR**, then ICSE/FSE sequentially if the result is
  strong. See the two constraints in §15b before anything is posted anywhere.
- **PoeAltCrafter — included throughout, bias disclosed** (ADR 011 bias #1),
  per Juan: exposure to attack is where the lesson is. Paired with a
  pre-registered sensitivity analysis reporting every headline result with and
  without PoeAltCrafter-derived runs, so the attack is answered inside the
  paper rather than at review time.

Still open:

- `[DECIDE]` N for the equal-budget arms, and instance count — now a quota
  question, see §15a.
- `[DECIDE]` Rater panel design, see §6b.

---

## 17. References

Verified in [`2026-09-12-prior-art-and-thesis-status.md`](2026-09-12-prior-art-and-thesis-status.md)
unless noted.

- Kim, Garg, Peng, Garg. "Correlated Errors in Large Language Models." ICML 2025.
- Kohli. "Nine Judges, Two Effective Votes." arXiv:2605.29800.
- Xiang, Zhang, Zhang, Xu. "Cross-Model LLM Code Review." Agentic SE @ KDD'26. arXiv:2607.21656.
- Zhang, Pan, Yusuf, Ruan, Shariffdeen, Roychoudhury. "Code Review Agent Benchmark" (c-CRAB). arXiv:2603.23448. Artifacts: github.com/c-CRAB-Benchmark/dataset.
- Zeng et al. "SWR-Bench." FSE 2026, `10.1145/3808144`. arXiv:2509.01494.
- Agarwal. "Refute-or-Promote." arXiv:2604.19049. *Cited for its §4.2 anecdote only; no artifacts behind it — see §Reception in the prior-art file.*
- "Are LLMs reliable code reviewers? Systematic overcorrection in requirement conformance judgement." arXiv:2603.00539, `10.1007/s10515-026-00638-5`, *Automated Software Engineering* 2026. *(Clean control on LLM reviewers — the design we borrow.)*
- PrimeVul. "Vulnerability Detection with Code Language Models: How Far Are We?" arXiv:2403.18624. *(435 vulnerable/patched pairs.)*
- "Is Agentic Code Review Helpful? Mining Developers' Feedback to CodeRabbit Reviews in the Wild." arXiv:2607.03316. *(56.3% rejected.)*
- "Does AI Code Review Lead to Code Changes?" arXiv:2508.18771, *IEEE TSE* 2025. *(AI comments addressed 0.9–19.2% vs human 60%.)*
- Kallingal Joshy, Chen, Steenhoek, Le. "Validating static warnings via testing code fragments." ISSTA 2021, arXiv:2106.04735. *(68.5% executable ceiling.)*
- Petersson, Thelin, Runeson, Wohlin. "Capture–recapture in software inspections after 10 years research." *JSS* 2004. *(Recall-only, as is all SE capture-recapture.)*
- Briand, El Emam, Freimut, Laitenberger. "A Comprehensive Evaluation of Capture-Recapture Models for Estimating Software Defect Content." *IEEE TSE*.
- Kim, Ernst. "Which warnings should I fix first?" ESEC/FSE 2007. *(Warning lifetime; deferred design 3.)*
- Śliwerski, Zimmermann, Zeller. "When Do Changes Induce Fixes?" MSR 2005. *(SZZ, for deferred temporal validation.)*
- Mills. Defect seeding / error injection, 1970s. *(For §3.3 secondary.)*
