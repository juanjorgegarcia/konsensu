---
date: 2026-05-03
source_label: "composite — synthesized from 3 independent provider artifacts (per ADR 014 §verification rules)"
providers: [gemini, codex/gpt-5.5, claude/env-stripped]
raw_artifacts:
  - docs/archive/2026-05/2026-05-03-critique-gemini-v0.md
  - docs/archive/2026-05/2026-05-03-critique-codex-v0.md
  - docs/archive/2026-05/2026-05-03-critique-claude-v0.md
tracks: issue #12
---

# Multi-vendor critique synthesis — konsensu briefing v0

> Per ADR 014: this synthesis counts as **one composite source**. The three raw artifacts are labeled as per-provider independent evidence. Neither the synthesis nor the raw artifacts are merge-gate evidence without a quorum pass through konsensu's own dispatch pipeline — they are input context for human decision-making.

---

## Dispatch-path notes

| Provider | Dispatch method | Result | Notes |
|---|---|---|---|
| `orchestrate.sh probe-single` | Octopus attempt | **FAILED** — not on PATH on Windows | Expected per ADR 009 / octopus-patches doc |
| `gemini -p -` (stdin) | Direct dispatch | **SUCCESS** — 896 words, no stderr | gemini CLI on PATH at `/c/nvm4w/nodejs/gemini` |
| `codex exec --ephemeral -o <file> -` (stdin) | Direct dispatch | **SUCCESS** — ~1500 words, 10,081 tokens | First attempt with `--no-project-doc` failed (flag doesn't exist); second attempt with correct flags succeeded |
| `env -u CLAUDECODE -u AI_AGENT claude -p -` | Direct + env-strip | **SUCCESS** — 9.5KB, zero stderr | **CONFIRMS issue #8 hypothesis A**: stripping `CLAUDECODE` and `AI_AGENT` allows `claude -p` to complete. This is the first clean empirical confirmation in this session. |

**Octopus note:** `orchestrate.sh` was not found on PATH (Windows). This matches the documented behavior in `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md` — Octopus probe-single has multiple silent-failure modes on Windows. Direct dispatch worked for all three providers.

**Issue #8 note:** `claude -p` with env-strip completed successfully with substantive output and zero stderr in approximately 3 minutes. Without env-strip, `claude -p` in a CC session context has historically produced zero output. This is empirical evidence for hypothesis A (stripping `CLAUDECODE`/`AI_AGENT` resolves the hang). Should be captured in issue #8.

---

## Agreements (≥2 providers concur)

### A1. H-cred-1 and H-cred-2 are not well-formed hypotheses

All three providers flagged this independently and forcefully.

- **Gemini**: H-cred-1 is "a truism, not a hypothesis" (inherent constants in a solo context); H-cred-2 is "circular logic" that would destroy the project's reason-for-existence if falsified.
- **Codex**: H-cred-1 is "almost trivially true" and "bundles several different confounders." H-cred-2 "does not need empirical falsification because it follows from the meaning of 'independent.'" Proposes a sharper falsifiable version: *"Single-vendor synthesis systematically overstates consensus and under-reports dissent."*
- **Claude**: H-cred-1 is "four glued together" (outcome claim + 3 causal mechanisms). H-cred-2 is "the +444% R H1 finding rebranded as a forward-looking hypothesis — you can't claim something as both the empirical basis and a hypothesis."

**Consensus finding**: H-cred-1 and H-cred-2 are definitional or circular as written. H-cred-3 is the only well-formed one — though all three providers noted it's not fully independent of the others.

### A2. Universal ADR-as-hypothesis framing is pseudo-rigor

All three providers argued against it.

- **Gemini**: "Science Theater — using the language of the scientific method to justify aesthetic or pragmatic engineering choices." Provides ADR 003 example with fake falsification criteria, notes "you're not going to run those 1000 tests."
- **Codex**: Provides a clear split: *hypothesis-shaped* (predicts measurable outcome) vs *value-shaped* (constrains behavior to protect integrity/legibility/cost/scope). Proposes hybrid template: "Decision + Expected consequences + Revisit if."
- **Claude**: "Universalizing the frame dilutes the actual hypotheses by drowning them in cosplay." ADR 005 (3-round cap) and the free-tier cost basis are genuinely hypothesis-shaped; ADR 003 ("no daemon") is operational preference, not an empirical bet.

**Consensus finding**: Use hypothesis framing only when the ADR predicts a measurable outcome and you can imagine data changing the decision. Value-shaped decisions deserve a different template (product-why + values-why + reversibility cost).

### A3. Silent JSON parse fix (punch-list #3) should sequence much earlier

All three providers independently moved this higher than the briefing's proposed position.

- **Gemini**: "Punch List #3 is a catastrophic failure of the core mission... generating 'False Agreement.'" Puts it at #1 in revised sequence.
- **Codex**: "This should move earlier than `--review-only`, ADR composition, and consensus spec... Leaving that in place while writing more credibility policy is exactly the solo-builder failure mode."
- **Claude**: "The briefing itself ranks this 'the single highest-signal action.' Then why is it #5 in the proposed order? Doc-rot fixes ahead of it is bike-shedding."

**Consensus finding**: Fix the silent JSON parse failure before doc-rot PRs, before disposition policy ADR, and before the v1 spec. Its current position in the proposed sequence is the primary sequencing error.

### A4. Solo-builder bias: documentation as displacement activity

All three identified this pattern, each in different terms.

- **Gemini**: "Document-First as Procrastination. You have 14 ADRs for a project that barely handles a JSON parse error." Calls the governance framing a "sophisticated way of avoiding the work."
- **Codex**: "The project is at risk of becoming a beautifully governed argument for a tool whose core loop is still too immature." Flags meta-work attraction: #12, Mode 3/4, external surveys, ADR composition.
- **Claude**: "This briefing exists partly because writing a Mode 3 prototype artifact lets the session ship something while no code moves. The doc names the disposition gap and is itself an instance of the same pattern."

**Consensus finding**: The briefing correctly identifies the disposition gap but risks being another instance of it — naming the problem at length while not moving the fix. This is the sharpest solo-builder bias flag.

### A5. `external_context` stub is weaker than it claims

- **Codex**: "cites internal research, not actual outside counterpressure... many teams solve 'pre-existing findings' with baselines, new-issue gates, and suppression expiry."
- **Claude**: H-cred-3 disposition gap is "well-trodden territory, not a novel credibility crack" — citing SonarQube, Coverity, CodeQL ratchet patterns. "The honest move is 'I don't know what the literature says.'"
- **Gemini** (implicitly): mentions alert fatigue and reviewer drift literature as missing.

**Consensus finding**: The briefing's framing of H-cred-3 as novel is not yet defended. The static-analysis baseline/ratchet pattern is prior art. Should be acknowledged before promoting H-cred-3 to ADR status.

---

## Disagreements (providers diverge)

### D1. Sequencing of disposition policy ADR vs. silent JSON fix

The most interesting divergence.

- **Gemini and Codex**: Fix the JSON parse bug first (#1 or early), then policy.
- **Claude**: Draft the disposition policy ADR *before* the JSON fix — "doing it before the JSON fix means the fix lands inside the new policy, not outside it." Sequence: probe → verify → policy ADR → JSON fix → doc-rot.

**Disagreement signal**: This is a real architectural choice: do you establish the governance container before filling it, or does a code fix have more forcing function than policy? The solo-builder context probably favors fixing first (less risk of policy-as-displacement), but the "fix lands inside the policy" argument has structural merit.

### D2. H-cred-2 characterization

- **Gemini**: "Circular logic" — frames it as a logical flaw.
- **Codex**: "Close to tautology" — frames it as definitionally true but not empirically falsifiable. Proposes a sharpened version that would be falsifiable.
- **Claude**: "The +444% R H1 finding rebranded" — frames it as a category error (forward hypothesis vs. established empirical basis).

All three critique the same thing but from different angles; the distinction matters for how to fix it. Codex's sharpened version ("synthesis systematically overstates consensus") is probably the most actionable.

### D3. Severity of the briefing's rigor problems

- **Gemini** is harshest: "masterclass in sophisticated avoidance. Stop writing ADRs and fix the dispatchers."
- **Codex** and **Claude** are comparably direct but more constructive: both propose specific fixes and alternatives rather than purely diagnostic.

---

## Unique flags per provider

### Gemini unique

- Named the "Specification-Implementation Gap" explicitly: code is shipping faster than architecture docs, making the spec "historical fiction rather than blueprint." This framing doesn't appear in the other two.
- Called governance mechanisms ("auto-issue creation," "ratchet rules") "gold-plating" for a pre-alpha project. More dismissive of the governance work than codex/claude.

### Codex unique

- Proposed a concrete **Decision + Hypothesis + Falsification/Revisit** template for mixed-type ADRs — the most actionable reform of the ADR format.
- Named **vendor diversity vs. epistemic diversity** as an unstated distinction H-cred-2 needs to defend. This is a meaningful conceptual addition: independent bad reviewers can be worse than one good one.
- Called out `--review-only` risk: "may become a workaround that delays fixing #8."
- Noted that debris cleanup (`telemetry-research-only.patch`, stale worktrees) should precede more governance work — "every subsequent decision is built on unclear local state."
- Flagged that `consensus-review v1 spec` dismissed as "retroactive" may still be necessary if "implementation has outrun design."

### Claude unique

- **Issue #8 hypothesis A confirmed by this very dispatch** — the metadata records this as live empirical evidence.
- Identified three **unstated load-bearing hypotheses**: H-cost-stability (free-tier quota stability), H-cli-stability (CLI interface longevity), H-arbiter-signal (arbiter adds signal beyond majority vote). These are genuinely novel additions not surfaced by the other two.
- Named the **recursive justification** pattern most sharply: the briefing and this critique exercise are themselves instances of the disposition gap they diagnose — "effort drawn to adjacent surface instead of the named live item."
- "Schema invented mid-artifact" — the `v0 schema` framing imports design-system vocabulary unearned at n=1.
- "No exit criterion" for the `next iteration` path — without a kill-switch, this becomes a meta-project inside the project.
- **"Rigor is asymmetric"** — sharp analysis of others' code (punch list, disposition table) vs. soft analysis of own reasoning. This is the most precise framing of the solo-builder bias.

---

## Meta-observation: cross-vendor divergence is itself signal

The three providers agreed on the highest-priority issues (H-cred-1/2 weakness, universal hypothesis framing, JSON fix sequence, documentation-as-avoidance). Where they diverged (policy-before-fix vs. fix-before-policy; severity framing; specific new hypotheses) reflects genuine interpretive differences, not noise. The divergence on sequencing is the most actionable disagreement — a human tiebreaker call is warranted.

Per ADR 014 Mode 4 (comparison mode): this divergence on sequencing order is the kind of finding that justifies attaching this synthesis to issue #12's tracking context.

---

## Recommended next actions (synthesis view, not editorial)

Drawn from ≥2-provider consensus, ordered by signal:

1. **Fix silent JSON parse across 5 dispatchers** (punch-list #3) — before any governance work. All three providers say this.
2. **Run issue #8 env-strip probe** — already done as a byproduct of this dispatch exercise (confirmed working). Update issue #8 with empirical result.
3. **Reframe H-cred-1/2** — either retire them as "established rules" or sharpen them to codex's proposed falsifiable forms. Don't promote the tautological versions to ADR rationale.
4. **Add `Revisit if` section to value-shaped ADRs** rather than forcing hypothesis frame on them. Adopt codex's template.
5. **PR #13 state verification** — still ambiguous per `repo_state`.
6. **Disposition policy ADR** — after #1, or alongside it if policy-before-fix argument (claude) wins the human tiebreaker.

Items 7-10 from the briefing's proposed sequence (v1 spec, ADR 010+12, doc-rot) remain valid but lower priority than the above.
