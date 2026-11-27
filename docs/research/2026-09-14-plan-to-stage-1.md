# Plan to MSR Stage 1 — 20 Nov 2026

**Written 2026-09-14. 67 days to the Stage 1 report, 61 to the abstract.**
Sequence will change; the priority logic is the part worth keeping.

---

## The ordering insight: the fleet is not on the critical path

The instinct is to fix the broken fleet first, because nothing can run without it.
That is wrong for this deadline.

**Stage 1 is a protocol, not results.** The submission is 6 pages describing a
method whose outcome nobody knows. Reviewers assess whether the design is sound and
whether it is feasible. Experiments run *after* in-principle acceptance — notified
4 Feb 2027, Stage 2 due 30 Sep 2027. There are eight months for the running.

So the fleet needs to be **credibly repairable**, not repaired. A preflight audit
naming what is alive, what replaces `codex` and `gemini`, and whether the quorum
config still makes sense answers the feasibility question. Actually repairing it
before 20 Nov spends the scarcest resource — the weeks before the deadline — on work
that has eight months of slack behind it.

**What is on the critical path:** anything that makes the protocol stronger on paper.
Pilot evidence that the method works, and the 6-page compression.

The strongest available pilot evidence needs no fleet and no labels:

1. **The matcher sweep on our own corpus.** 1687 findings already on disk. Produces
   the RQ2 result.
2. **The same sweep on c-CRAB's released per-tool outputs.** Also already on disk,
   once downloaded. This is what turns RQ2 from "our numbers are fragile" into
   "the field's numbers are fragile" — and it is the difference between a note and
   a paper.

Neither needs a working provider. Both are re-analysis.

---

## Week 1 — 14 to 20 Sep: the sweep

**Blocking on Juan, ~15 minutes:** three decisions left open on
`lib/fingerprint.ts`.

- Severity as a strategy parameter rather than baked into the hash (recommended —
  it is instrumentation, not a deviation, and RQ2 needs the variant).
- Signature tier 3 accepted, with line proximity added as an additional strategy.
- `end_line` on `Finding` and `round` in the instance id. Both need a prompt change
  too, since `review-code-v1.0.md` asks for a single `line`.

**Then:**

1. Implement the identity-function strategy set. At minimum: current shipped rule,
   drop-title, path+category, path-only, line±N, category+line±N, and
   severity-on/severity-off across the useful ones.
2. Run the sweep over the 1687-finding corpus. Report every complementarity figure
   as a **range across identity functions**, never a point estimate. That reporting
   rule is pre-committed in the protocol.
3. Download c-CRAB's four per-tool archives from
   `github.com/c-CRAB-Benchmark/dataset` and **recompute their union of 97 of 234**.
   We have verified their funnel reconciles (`summary.json` stage 4 = 184 instances,
   234 comments) but never their headline. Their numbers are recomputable and we
   have not recomputed them.
4. Run our sweep on their data.

**Send this week, because it waits on humans:** email the MSR 2027 RR chairs
(Steffen Herbold, Universität Passau; Masanari Kondo, Kyushu University) asking
whether the Registered Reports track is double-anonymous. The call says nothing;
MSR 2020's RR track was unblinded or single-blind; the mandatory public-DOI preprint
at Stage 1→2 is hard to reconcile with heavy anonymity. It changes how the report is
written, so ask now.

## Week 2 — 21 to 27 Sep: prompt v2 and the feasibility story

1. **Prompt v2.** The highest-value change is not a better `category` — it is a
   **closed-vocabulary defect-class field separate from the free-text title**, so
   there is something hashable that is not a project-specific sentence. Also:
   separate the `category` and `code_path_type` enum listings so models stop leaking
   values between them, and ask for a line range.

   Constraint: the 1687-finding corpus was produced under `review-code-v1.0`.
   A prompt change creates a discontinuity. `prompt_version` is on every finding,
   which makes it recoverable — but prompt version becomes an explicit variable in
   the protocol rather than the unexamined constant §11 warns about.

2. **Fleet preflight audit, for the paper not for the pipeline.** What is alive,
   what replaces `codex` (broken on the removed `--full-auto`) and `gemini`
   (retired for individuals 2026-06-18), and whether
   `.konsensu/structural-quorum.json` requiring anthropic + openai + google is still
   the right gate. Output is a paragraph in the protocol, not a repaired fleet.

3. **Start the compression.** 6 pages plus 1 of references, ACM double-column,
   strict. The protocol is ~740 lines. Four research questions, three corpora and a
   rater panel do not fit. Something gets demoted to future work and that choice is
   Juan's.

## Weeks 3–4 — 28 Sep to 11 Oct: pilot design and first draft

1. Pilot design on paper: 30 instances, four arms, N at both 4 and 8 to see whether
   the curves separate. Resumable harness with per-dispatch checkpointing and a
   manifest of completed (instance, arm, replicate) cells — hitting a quota must cost
   the request in flight, nothing more.
2. First full Stage 1 draft at length, then cut.
3. Decide the two still-open protocol items: who the external rater is, and whether
   held-out injection stays in v1 as the oracle-calibration component.

## Weeks 5–7 — 12 Oct to 1 Nov: buffer and revision

Compression, internal critique, and the pieces that always take longer than planned.
If the sweep produced a surprise, this is where the protocol absorbs it.

## Weeks 8–9 — 2 to 20 Nov: submission

Abstract 13 Nov. Report 20 Nov. Format is unforgiving — leave a week for it.

---

## Priorities, in one line each

1. **Matcher sweep, ours then c-CRAB's.** No fleet, no labels, and it is the most
   defensible contribution regardless of what RQ1 eventually shows.
2. **The 6-page compression.** The single largest piece of work and the one most
   likely to be underestimated.
3. **Prompt v2.** Blocks any new data collection being worth doing.
4. **Fleet — credibly repairable, not repaired.** Eight months of slack behind it.
5. **Everything else.** Labeling design, rater panel, held-out injection: all
   post-acceptance work. Do not let them consume September.

## Still unverified, carried forward

- `2606.15689`'s diff-size claim (F1 0.657 → 0.043), from the same harness that
  produced the arithmetically broken ensemble table. Low priority now that the paper
  is downgraded, but it is still cited in our notes.
- Whether anyone publishes precision numbers for *ensembles* specifically. Precision
  data exists in this field; what is absent is precision for a union versus a single
  model at matched budget. That absence is load-bearing for RQ3 and has not been
  swept systematically.
- EMSE's article-processing charges for Stage 2. MSR RR avoids the ACM open-access
  fee by routing to a Springer journal, but Springer's own charges were not checked.
