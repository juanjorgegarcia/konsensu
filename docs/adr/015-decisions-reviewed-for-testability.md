# ADR 015: Decisions reviewed for testability — hypothesis-shaped or value-shaped

**Status:** Accepted
**Date:** 2026-05-03

## Context

konsensu's project culture is empirical: ADRs cite primary data when applicable, and the project memory explicitly captures both product-why and data-why for each decision (`feedback_adr_decisions_capture_both_whys`).

The 2026-05-03 multi-vendor critique on the strategic briefing (`docs/archive/2026-05/2026-05-03-octopus-context-prototype-payload-v0.md`) surfaced a credibility crack: when value-shaped decisions (architectural preferences, conventions, scope boundaries) are dressed in hypothesis language, the result is "pseudo-rigor" / "Science Theater" — a coherent but undefendable mix of testable claims and untestable values sharing the same template.

Specifically, two of the three "credibility hypotheses" the briefing proposed (H-cred-1 and H-cred-2) were independently flagged by all three providers (gemini, codex, claude/env-stripped) as not well-formed: H-cred-1 bundled multiple confounders into one claim; H-cred-2 was circular — falsifying it would destroy the project's premise. Only H-cred-3 was deemed well-formed.

The criticism applies more generally than to those two cases: **not every decision is a hypothesis, and the language of falsifiability is load-bearing only when there is a real falsification path.** Universalizing the hypothesis frame dilutes the strength of genuinely-empirical claims by drowning them in untested cosplay.

> **Correction, 2026-09-13.** The original sentence named "Spec R H1 +444%" and "ADR 010
> plateau-halt thresholds" as the genuinely-empirical claims being protected. Neither was.
> The +444% is the untested union leg, and ADR 010's `plateau_delta = 5` was still
> `[hypothesis]` with its ablation never run. This ADR's own examples of rigour were
> instances of the failure it describes — which is the strongest possible argument that
> the rule it sets out is the right one.

## Decision

Every ADR — and every research-doc claim that drives a decision — must be reviewed against one question:

> **Could empirical data, observable within konsensu's lifetime, change this decision?**

The answer determines the ADR's required template additions.

### If yes → hypothesis-shaped

Required template additions:

- **Predicted observation:** what we expect to see if the decision is correct.
- **Falsification criterion:** what observation would change the decision.
- **Evidence pointer:** where data is being tracked (research doc, telemetry span, replay artifact).

Example shape (to be applied to ADR 010 plateau-halt as a follow-up):

> *Predicted observation:* across N runs of the BugsInPy mini-baseline, P0/P1 finding count plateaus by round 2 in ≥X% of runs.
> *Falsification:* if round 3 reliably adds ≥Y% new findings, the 3-round cap is undertuned.
> *Evidence pointer:* `runs/<UUID>/round-N/score.json` aggregated in backtest replay.

### If no → value-shaped

Required template additions (codex's sharpened "Decision + Consequences + Revisit if"):

- **Values protected:** legibility, integrity, cost, scope, simplicity, reversibility cost, contributor cognitive load.
- **Reversibility cost:** how expensive is it to undo the decision later (in days/weeks)?
- **Revisit if:** cosmetic-but-realistic triggers under which we'd reconsider — even values change with context (team size, scale, new tooling).

Example shape (to be applied to ADR 003 "no daemon" as a follow-up):

> *Values protected:* operational simplicity, contributor cognitive load, deploy-without-server cost basis.
> *Reversibility cost:* moderate — adding a daemon is ~weeks of work and changes the deploy story.
> *Revisit if:* (a) per-PR latency stops dominating wall-clock cost, OR (b) we need persistent state across runs that cannot live in artifact files, OR (c) team grows beyond solo and a shared coordinator becomes valuable.

### Hybrid case

Some decisions are partly value, partly hypothesis. The template accommodates both sections; the decision text should explicitly mark which parts are which to avoid the conflation this ADR is trying to prevent.

## Consequences

**Positive:**

- Names the failure mode the multi-vendor critique flagged (Science Theater / pseudo-rigor).
- Preserves the project's empirical-first culture without diluting its strongest claims.
- Gives a clear, mechanical rule for future ADRs — testability is the rule, not aesthetic judgment.
- Compatible with the existing product-why-plus-data-why convention (data-why becomes hypothesis fields when applicable; product-why becomes values fields when not).
- Per codex's critique, makes value-shaped decisions explicitly contestable on values rather than smuggling them in under fake empirical authority.

**Negative:**

- Existing ADRs (001-014) need backfill review for shape. **This is meta-work and must NOT block live code fixes** (per multi-vendor critique on solo-builder bias and "documentation as displacement activity"). Backfill is a separate, explicitly-deferred task tracked under the disposition policy from candidate ADR-tbd (see `governance_observation` and the "ADR for finding-disposition policy" row in `candidate_next_threads` of `docs/archive/2026-05/2026-05-03-octopus-context-prototype-payload-v0.md`).
- The decision-shape distinction is itself value-shaped (we are choosing to split decisions). The "Revisit if" for this very ADR: revisit if the testability question proves uninformative for >25% of new decisions, suggesting the binary itself is too coarse.
- Risk that the rule becomes another rationalization surface — "this is value-shaped because I say so." Mitigated by requiring the actual values to be named (legibility / cost / scope / etc.) rather than just labeled.

## This ADR's own self-application

Following its own rule:

- **Could empirical data change this decision?** Indirectly: data showing that ≥25% of new ADRs don't fit either shape would falsify the binary. So this is mostly value-shaped with a measurable abandonment criterion.
- **Values protected:** rigor calibration, prevention of pseudo-rigor, contributor honesty.
- **Reversibility cost:** low — could be superseded with another ADR that proposes a different split (e.g., a 3-shape taxonomy).
- **Revisit if:** ≥25% of new ADRs require an ad-hoc third category, OR the multi-vendor review process stops flagging shape mismatches for >5 ADRs in a row (suggesting the rule is being applied rotely without surfacing real issues).

## Backfill — retired 2026-09-13

This section carried a table assigning a "likely shape" to ADRs 001–014, plus the note
that backfill PRs would land "after the silent JSON parse fix and the disposition policy
ADR". That was 2026-05-03. The disposition policy ADR (016) landed and was never
implemented; the backfill never started, and was deferred four further times.

It is retired rather than deferred a fifth time: ADRs 001–010 and 013–014 left the
governing path in the 2026-09-13 archive pass, so there is nothing left to backfill.
The obligation is discharged by removal, not by completion — which is the honest
description of what happened.

## Provenance

- 2026-05-03 multi-vendor critique on `docs/archive/2026-05/2026-05-03-octopus-context-prototype-payload-v0.md`:
  - All three providers (gemini, codex/gpt-5.5, claude/env-stripped) independently flagged universal hypothesis framing as pseudo-rigor / "Science Theater" / hypothesis cosplay.
  - Codex proposed the "Decision + Expected consequences + Revisit if" template adopted here.
  - Gemini coined "Science Theater" for the failure mode.
  - Claude noted the asymmetric-rigor pattern: "sharp analysis of others' code; soft analysis of own reasoning."
  - Synthesis: [`docs/research/2026-05-03-critique-synthesis-v0.md`](../research/2026-05-03-critique-synthesis-v0.md).
  - Raw artifacts: `docs/archive/2026-05/2026-05-03-critique-{gemini,codex,claude}-v0.md`.
- Operationalizes the existing memory rule `feedback_adr_decisions_capture_both_whys` by giving "data-why" and "product-why" distinct, mandatory template positions per shape.
