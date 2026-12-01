# konsensu

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24618274.svg)](https://doi.org/10.5281/zenodo.24618274)

> Does a panel of LLMs from different vendors actually help review code —
> and if so, at which layer?

> **Status: concluded (Nov 2026).** This research programme is no longer active.
> The main result is negative and methodological: reported cross-model "agreement"
> and "complementarity" in LLM code review depend heavily on how two findings are
> declared to be the same finding. See [`FINDINGS.md`](FINDINGS.md) for the
> one-page summary. The repository is published as-is for transparency and reuse.

## What this is

A research programme, plus the pipeline built to run it.

konsensu dispatches the same review to a structurally diverse set of LLMs
(Western frontier CLIs, Eastern open-weights, OpenRouter free tier), normalizes
their findings, clusters them, and keeps replayable artifacts of every run. It
has produced a corpus of **1687 findings across 13 lineages**, which is the
dataset the research uses.

It started as a product with research as a backbone. Evidence gathered
2026-09-12/13 inverted that, for two reasons: the pipeline is commodity — Mozilla
AI's Star Chamber, 2ndOpinion and `agent-pragma` all ship fan-out plus structured
findings plus agreement tiers — and the central claim did not survive contact with
the literature in the shape it was written.

A registered report for MSR 2027 was drafted and **not submitted**. The protocol is kept in
[`docs/research/2026-09-13-registered-report-protocol-v0.md`](docs/research/2026-09-13-registered-report-protocol-v0.md).

## How this project got here

The direction changed three times, each time because evidence said the previous
direction was wrong. The full record, written as it happened, is in
[`docs/00-journey.md`](docs/00-journey.md).

| when | what it was | why it changed |
| --- | --- | --- |
| Apr 2026 | [kuroboto](https://github.com/juanjorgegarcia/kuroboto): a mobile harness for Claude Code (permission prompts on Telegram, overnight autonomous runs) | Anthropic shipped the same capabilities natively (Channels, Remote Control, Routines). The harness became commodity. |
| 30 Apr 2026 | A pre-registered study inside kuroboto: the same review prompt over 4 PRs and 8 model lineages | It reported **+444%** unique high-severity findings for the cross-vendor union over Anthropic-only. That looked like a product. |
| May 2026 | konsensu as a product: a free-first, cross-vendor "consensus" reviewer to make autonomous coding agents trustworthy | Built fast: dispatch to 13+ lineages, normalisation, clustering, verdicts, cloud runners, replayable runs. 1,687 findings collected. |
| 12–14 Sep 2026 | Reality check | Prior art already shipped the pipeline; the literature shows LLM errors are correlated; a matcher sweep showed the "near-zero overlap" behind +444% was mostly an artifact of how findings were matched. The product claims were retracted and the repo became a research programme, with a registered-report protocol for MSR 2027. |
| Nov 2026 | Concluded | The registered report was not submitted. The matcher result was repeated on a published benchmark's data (c-CRAB), and the repository was published with [`FINDINGS.md`](FINDINGS.md). |

What stayed constant was the question — *does model diversity make code review more
trustworthy?* — and the habit of writing claims down before testing them, which is
what made it possible to see when they failed.

## The claims, stated honestly

**"Cross-vendor agreement is a trust signal."** The mechanism this depends on —
independent models make independent errors, so agreement implies correctness —
fails in two adjacent domains. Kim et al. (ICML 2025, 350+ models, [public
replication package](https://github.com/nikhgarg/llm_correlated_errors_public))
find models agree 60% of the time *when both are wrong*, against a 33% chance
baseline, and that error correlation **rises** with capability. Kohli finds nine
frontier judges carry ~2.18 independent votes, with unanimous panels still wrong
about 9% of the time.

Neither studies code review. Nobody has tested the claim directly in this domain,
including us. It is a live question whose mechanism is in serious doubt.

**"The cross-vendor union finds more real bugs."** The original headline was
+444% unique P0/P1 findings over an Anthropic-only baseline (kuroboto Spec R H1).
**This is untested, and one of its supporting numbers is probably an artifact.**

An earlier version of this README said "Pairwise Jaccard between lineages ≈ 0 on
most pairs. Different vendors find structurally different bugs." Jaccard near zero
is also exactly what you get from a matcher that never merges anything. Measured
2026-09-13 over the same 1687 findings, varying only the rule that decides when
two findings are the same finding:

| identity function | groups | multi-lineage | merge rate |
| --- | ---: | ---: | ---: |
| `path │ category │ code_path_type │ title[0:120]` (what we shipped) | 1588 | 7 | **0.4%** |
| drop title | 932 | 241 | 25.9% |
| `path + category` | 775 | 255 | 32.9% |
| `path` only | 465 | 233 | 50.1% |

The merge rate moves 125× and the multi-lineage count moves 36×, on identical
findings. The reason the shipped rule merges almost nothing: it hashes the model's
free-text title, and titles name project-specific symbols, so two models describing
the same bug rarely produce the same string.

Every union, overlap and Jaccard figure in this literature depends on a choice like
this. The general point is not new: usability research showed it in 2008 (Hornbæk &
Frøkjær, *Interacting with Computers* 20), and VulnBench 2.0 (arXiv:2610.38617) rescored
security tools under 20 rules. An earlier version of this file said no paper specified
its rule; that was too strong.

## What the research asks

1. **Equal budget.** Do N distinct lineages detect more known defects than N runs of
   the strongest single lineage? Published comparisons pit a diverse panel against a
   *single* run, which is not a fair match. Where the control has been run, it has not
   favoured diversity.
2. **Matcher sensitivity.** How much reported cross-model complementarity is an
   artifact of the identity function, in our numbers and in everyone else's?
3. **Mechanical precision.** Can the false-positive cost of a union be estimated
   without labeling every finding by hand?
4. **Adjudication.** Does a panel of different lineages *judge* findings better than
   the best single judge? Every favourable result in the literature is on the
   adjudication side; every unfavourable one is on the generation side.

Any outcome is publishable, including the one where konsensu's premise dies.

## Status

Concluded, Nov 2026. 689 tests, `tsc --noEmit` clean at the last commit.

The registered report targeting MSR 2027 was drafted but not submitted.

**The provider fleet is degraded, so new dispatch runs no longer work as configured.** `codex` fails on a
removed `--full-auto` flag; Google retired Gemini Code Assist for individuals on
2026-06-18; `.konsensu/structural-quorum.json` requires anthropic + openai + google
and therefore cannot pass. `claude` works.

## Where to start

- [`FINDINGS.md`](FINDINGS.md) — one-page summary of what this project found
- [`docs/research/2026-09-13-registered-report-protocol-v0.md`](docs/research/2026-09-13-registered-report-protocol-v0.md)
  — research questions, analysis plan, falsification table, limitations
- [`docs/research/2026-09-12-prior-art-and-thesis-status.md`](docs/research/2026-09-12-prior-art-and-thesis-status.md)
  — the literature, verified, with a record of claims this project asserted and retracted
- [`docs/learning/`](docs/learning/) — method lessons, each with the evidence that produced it
- [`docs/adr/`](docs/adr/) — four live decision records; seventeen archived 2026-09-13
- [`docs/00-journey.md`](docs/00-journey.md) — kuroboto → konsensu pivot story

## What still runs (Nov 2026)

Everything needed to check the findings runs offline, with no API keys:

| what | command | status |
| --- | --- | --- |
| test suite | `bun test` | 689 passing |
| matcher sweep, own corpus (Result 1) | `bun scripts/matcher-sweep.ts runs` | works |
| matcher sweep, c-CRAB data (Result 1b) | `python3 scripts/ccrab-matcher-sweep.py x` | works |
| replay archived runs with new scoring | `bun backtest.ts --against-runs "runs/*"` | works |
| live multi-vendor review | `bun consensus-review.ts <diff>` | degraded: only the `claude` provider still works; see Status |

The live fleet was not repaired on purpose: the research question no longer depends
on new runs, and the provider landscape it targeted (free tiers, specific CLIs) has
changed.

## Running it

```bash
bun install && (cd infra && bun install)
bun test                                   # 689 tests
bun scripts/matcher-sweep.ts runs          # reproduce FINDINGS.md Result 1 (extract the corpus archive first)
python3 scripts/ccrab-matcher-sweep.py x   # Result 1b, on c-CRAB's released data (see script header)
bun consensus-review.ts <diff-path>        # needs provider CLIs; see Status
```

Flags: `--tone narrative|caveman` (default `narrative`) selects output tone for the
sticky PR comment, arbiter reasoning and check-run summary; `--tone-intensity
lite|full|ultra` (default `full`) sets caveman intensity and is a no-op under
`narrative`. Repo-wide default via `konsensu.config.toml` `[review] tone`.

Lineages come from the bundled `config/lineages.zero-cost.json`; override with
`KONSENSU_LINEAGES_PATH`.

## What konsensu is not

Not a competitor to [Claude Octopus](https://github.com/nyldn/claude-octopus).
Octopus is a workflow and context layer; konsensu owns its own provider dispatch so
that baseline reviews are reproducible, and calls the CLIs directly rather than
going through `probe-single`, which has four documented silent-failure modes on
Windows.

Not a product pitch. Earlier versions of this file claimed the +444% result was
"empirically validated" and described a trust gate you could stamp a pull request
with. Those claims are not supported by evidence we can currently show, and the
work of showing them is what the protocol is for.

## License

MIT.

## Acknowledgments

- [kuroboto](https://github.com/juanjorgegarcia/kuroboto) — predecessor project, Spec R primary data source, now legacy
- [claude-octopus](https://github.com/nyldn/claude-octopus) — multi-vendor orchestration runtime
- The authors of c-CRAB, who shipped a full replication package when most of this field ships none
