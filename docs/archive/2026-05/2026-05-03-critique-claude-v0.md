---
provider: anthropic
model: claude (claude -p default, Sonnet 4.6 / Opus 4.7 depending on invocation context)
dispatch_path: direct — `env -u CLAUDECODE -u AI_AGENT claude -p -` with full briefing+prompt piped via stdin
issue8_note: "EMPIRICAL CONFIRMATION of issue #8 hypothesis A — env-stripping CLAUDECODE and AI_AGENT allowed claude -p to complete successfully with 9.5KB output and zero stderr. Without env-strip, claude -p has historically hung/silently failed in this session context."
timestamp: 2026-05-03
source_label: single-vendor raw artifact (independent evidence per ADR 014)
tracks: issue #12, issue #8
---

# Critique of konsensu briefing v0 — Claude (env-stripped)

> Raw response from `claude -p` dispatch with CLAUDECODE + AI_AGENT stripped. ~9.5KB, ~1400 words. Content unedited.

---

## 1. The H-cred trio doesn't survive pressure

**H-cred-1** ("dogfood ≠ validation") bundles an outcome claim (non-equivalence) with three causal mechanisms (selection effects, prompt overlap, reviewer-effort drift). That's not one hypothesis, that's four glued together. Falsifying "dogfood = validation" requires defining a divergence threshold (>X% on metric Y); the briefing supplies neither, so the hypothesis collapses to a definitional assertion. The cited Probe 11 (METR autonomy evals) treats this as established, not as an open question — calling it a hypothesis now is retrofitting.

**H-cred-2** ("synthesis ≠ N independent voices") is the +444% R H1 finding rebranded as a forward-looking hypothesis. You can't claim something as both the empirical basis for the project (`README.md`, CLAUDE.md "Spec R H1 study") *and* a hypothesis-eligible-for-falsification. Pick one.

**H-cred-3** (detection ≠ disposition) is the only one that's actually shaped right — but it's not independent of H-cred-2. Both are mechanisms by which "the multi-vendor thesis erodes from the inside." The trio framing implies orthogonality; the content shows H-cred-2 and H-cred-3 stacked on the same underlying claim about credibility surface area.

Smuggled assumption shared by all three: "trust" is the operational unit, but trust is never operationalized. No metric, no stakeholder, no audit criterion. Without that, none of the three is falsifiable in the strict sense — they're rationales dressed as predictions.

The `governance_observation` table (`Detected by | Acknowledged | Acted on | Tracked`) is genuinely good — that's the rigorous part. The hypothesis trio above it is the performative part.

## 2. Universal hypothesis framing is pseudo-rigor

Against. Strongly.

The right line: a decision is hypothesis-shaped iff (a) it predicts a measurable outcome that would differ under the alternative, and (b) you can imagine collecting data that would actually flip your mind. **ADR 005** (3-round cap) passes both — falsification is "telemetry shows ≥N PRs where round 4 produced new P0/P1." **ADR 003** ("no daemon") passes neither. The decision is operational-complexity preference; no daemon-prototype experiment would convert a thin-CLI proponent because the objection isn't latency, it's surface area.

If you forced ADR 003 into hypothesis form:

> H: A daemon-mode konsensu would not reduce end-to-end PR-review latency by >50% for the PR-triggered batch workloads konsensu actually serves. Falsification: prototype daemon, measure against CLI cold-start across 20 PRs.

That's silly. Nobody is running that experiment. The "falsification criterion" exists to make the decision look rigorous, not to drive future learning. Universalizing the frame dilutes the actual hypotheses (H-cred-3, the round cap, free-tier cost basis) by drowning them in cosplay.

Value-shaped decisions deserve their own pattern: **product-why + values-why + reversibility cost**. Don't smuggle them into hypothesis-shape just because that template is fashionable in the project.

## 3. What's missing

**External context not cited (despite the entire `external_context` section):**

- "Static analysis baseline + ratchet" is a solved pattern (SonarQube, Coverity, ESLint `--max-warnings`, Google Tricorder, GitHub's CodeQL ratchet via baseline). H-cred-3 is a known problem with known mechanisms; the briefing names this in candidate sources but never grapples with the implication that the disposition gap is well-trodden territory, not a novel credibility crack.
- METR / training-data contamination literature already covers H-cred-1; the briefing cites Probe 11 then ignores the citation when framing the hypothesis as open.

**Hypotheses not surfaced:**

- **H-cost-stability**: free-tier OpenRouter rate limits and quotas remain stable enough to sustain `zero_cost` cadence. Load-bearing for ADR 002/007. Vendor-controlled, falsifiable, unstated.
- **H-cli-stability**: `claude -p`, `codex exec`, `gemini -p` remain stable invocation interfaces. The entire ADR 009 bet rides on this; vendors deprecate flags.
- **H-arbiter-signal**: arbiter LLM resolution adds signal beyond majority vote. ADR 005's 3-round cap presumes this; no falsification path defined.

**Sequencing risks not flagged in `sequencing_thoughts`:**

- This briefing exists *because* the session conflated "produce an artifact" with "make progress." That's an instance of the disposition gap it diagnoses (effort spent on adjacent work while the named live items remain open). The briefing names the gap and doesn't notice the irony.
- Issue #8 (30s probe) is sequenced behind PR #13 verification *and* behind drafting this briefing. It should have run first.

**Scope creep not named:**

- `external_context` "stub" silently commits future-self to a multi-source literature scan. That's a research-doc deliverable hidden inside a tactical planning artifact.
- `next iteration` lays out a 5-step path that produces more ADRs and more iterations with no termination criterion.
- The "v0 schema" framing in `Schema notes` invents a formalism (n=1) and labels it as such, importing design-system vocabulary unearned.

## 4. Sequencing critique

The proposed order optimizes *narrative coherence* (verify → cleanup → probe → workaround → fix → ADR → spec → policy). That's not the same as optimizing *value*.

What I'd actually do:

1. **Issue #8 probe** (30s) — empirical, cheaper than the `git rev-parse` verification step. Outcome dictates whether `--review-only` is a workaround or the wrong workaround.
2. **PR #13 state verification** (1min) — administrative unblock.
3. **Disposition policy ADR draft** — your own analysis says this is *upstream* of the silent-JSON-parse problem (it's why the finding survived three PR cycles). Drafting it is a 1-2hr policy ADR with no code dependencies. Doing it before the JSON fix means the fix lands inside the new policy, not outside it.
4. **Silent JSON parse fix across 5 dispatchers** (#3 punch-list item) — the briefing itself ranks this "the single highest-signal action." Then why is it #5 in the proposed order? Doc-rot fixes ahead of it is bike-shedding.
5. **Convention-violation PR** (ADR 004 + 007 supersede notes, ~5 lines) — mechanical, but only after #4 because otherwise the doc-rot PR is the most visible recent activity, which encodes the same disposition gap pattern.
6. **`--review-only` PR** — only if #1 confirms env-strip alone doesn't solve #8.
7. **Stale-facts CLAUDE.md update** — lower urgency than its position in the proposed order. It hurts new sessions, not prod.
8. **Drop the `consensus-review` v1 spec** OR replace it with a 1-page "shipped surface vs original sketch" delta. Writing a retro-spec for 80%-shipped surface is busywork.
9. **ADR 010+12 composition** — defer until next code change touches the affected area. No current callers hit the gap (your own assessment).

Key inversion: **policy before fix before docs**. The briefing's order is **docs before probe before fix before policy**, which is ass-backwards relative to the briefing's own argument about where credibility actually erodes.

## 5. Solo-builder bias check

Direct, since you asked:

1. **Recursive justification.** This briefing exists partly because writing a Mode 3 prototype artifact lets the session ship something while no code moves. The doc names the disposition gap and is itself an instance of the same pattern (effort drawn to adjacent surface instead of the named live item). When you finish reading this critique, the open question is whether you'll fix the JSON parse issue today or write a v1 of the briefing.

2. **Structure-as-credibility.** The hypothesis trio in a tidy three-row table reads as rigorous. Reread H-cred-2 cold — it's a known finding rebranded. A peer reviewer would have caught this; absence of one means the rhetorical move went unchallenged.

3. **Escalation language.** "The credibility crack," "erodes the thesis from the inside," "worst-shaped form of silent failure outliving its discovery." Each of these is doing advocacy work to justify the proposed ADR slot. The disposition gap is a routine triage problem on every team; framing it existentially is what justifies the briefing's length. Watch for the pattern.

4. **External context as IOU.** "Intentionally a stub today" with "explicit todo for v1+" is a way to claim coverage without doing the work. The honest move is "I don't know what the literature says about H-cred-3 and that means I can't yet claim it's an open question rather than a solved pattern."

5. **Schema invented mid-artifact.** Calling a one-instance section layout "v0 schema" imports formal-design vocabulary unearned. n=1 isn't a schema, it's a document.

6. **No exit criterion.** The `next iteration` section maps an indefinite continuation path. Every iteration produces evidence to justify another iteration. Without a kill-switch, this becomes a side-project inside the side-project.

7. **The `consensus-review` v1 spec is "mostly retroactive"** is the briefing telling on itself. A spec that documents already-shipped surface is documentation, not specification. Calling it a spec preserves the original CLAUDE.md framing ("next deliverable") rather than admitting the surface shipped without the spec and that's fine.

The briefing's analysis of *other people's* code (the punch list, the disposition table) is sharp. The analysis of *itself* is where the bias lives. The rigor is asymmetric — that's the most useful single thing to fix.
