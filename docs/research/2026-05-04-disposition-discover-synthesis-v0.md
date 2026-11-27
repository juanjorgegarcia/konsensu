---
date: 2026-05-04
source_label: "composite — synthesized from 3 independent provider artifacts (per ADR 014 §verification rules)"
providers: [claude/opus-4-7, codex/gpt-5-codex, gemini/2.0-flash-thinking-exp]
raw_artifacts:
  - docs/archive/2026-05/2026-05-04-disposition-discover-claude-v0.md
  - docs/archive/2026-05/2026-05-04-disposition-discover-codex-v0.md
  - docs/archive/2026-05/2026-05-04-disposition-discover-gemini-v0.md
tracks: konsensu disposition policy ADR 016 (forthcoming)
streams_covered: [1, 2, 3, 4, 5, 6, 7, cross-stream]
---

# Disposition policy discover — multi-vendor synthesis (composite per ADR 014)

## §0 Methodology and source labeling

This document is a **composite synthesis** drawn from three single-vendor raw artifacts produced 2026-05-04 in parallel via direct CLI dispatch (`claude -p`, `codex exec`, `gemini -p`). Per ADR 014 §verification rules, the upstream artifacts are independent (no cross-vendor coordination during generation). This synthesis becomes evidence eligible to inform ADR 016 sequencing only because it cites N≥3 independent provider artifacts AND notes points of agreement vs disagreement explicitly (per ADR 014 verification rules).

Per ADR 015, the recommendation in §6 is classified hypothesis-vs-value inline.

---

## §1 Convergence — where all three vendors agree

The strongest signal from this discover pass: **all three vendors independently arrive at the same shape for production-grade finding disposition**, despite operating from different research bases (governance philosophy / production scanner docs / compliance tools). The shape:

> **A durable governance state object with: finding identity + explicit state + rationale + optional expiry + recurrence behavior.**

Codex stated this directly (Stream 2 summary judgment). Claude's (D) "Recurrence-Triggered Tracking" is a specific instantiation. Gemini's compliance-tool inventory (Vanta Snooze, Drata Exclusion, Wiz Suppression Rules, Sonatype Waivers) is a 4-vendor demonstration that this is the shape regulated industries converge on under audit pressure.

**Convergent specific claims:**

1. **Pure (C) as proposed in the brief is insufficient.** All three artifacts identify the *performative-compliance* failure mode (claude §1.1, codex's "ceremony" warning in Stream 2 summary, gemini's "Value-Hacking" cross-stream §2). The shape-checking parser approves "noted, will revisit later" × N just as readily as substantive rationales.

2. **Time-bounded deferral (TTL / Snooze / expiry) is non-optional.** Claude §5.2 derives this from first principles. Codex documents Snyk's expiry-as-policy + Sonatype's waiver-with-expiration. Gemini documents Vanta Snooze + Wiz Snooze + the explicit warning that Snyk's 30-day default is "annoying but vital." A disposition policy without TTL recreates the H-cred-3 governance debt at lower frequency.

3. **Recurrence handling is the load-bearing piece, not the per-finding contract.** The H-cred-3 evidence is *the same finding flagged across 11 PRs*, not *one PR with bad disposition*. Claude makes this explicit (§5.5 "the H-cred-3 problem was *recurrence*, not *individual deferral*"). Codex documents Sonatype's "Continuous Monitoring re-evaluates daily" pattern. Gemini's recommendation is "if the issue is still open after 14 days, konsensu re-flags in every new PR in that subsystem."

4. **Mandatory rationale field with non-empty validation is the cheapest meaningful guardrail.** All three vendors converge on this. Codex documents Semgrep's `/fp <COMMENT>` requirement and Snyk's `--reason=`. Gemini lists Vanta/Drata/Wiz all enforcing rationale. Claude treats it as the floor below which (C) has no claim to non-theatrical status.

5. **Cross-vendor severity classification reduces severity-drift gaming.** Claude derives this from analyzing the LLM-feedback-loop failure mode (§1.3). Gemini proposes it as the (4th option) "Consensus Suppressor." Both arrive at: severity should not be set by any single vendor in isolation under disposition-gate pressure.

---

## §2 Divergence — three distinct (D) options surface

The most actionable contribution of the multi-vendor pass: **three different (D) candidates, each defensible, each with a different theory of what the disposition gap actually is.** This is exactly what ADR 014's "evidence requires multi-vendor with disagreement noted" rule was designed to surface.

| (D) candidate | Author | Unit of intervention | What problem it solves first |
|---|---|---|---|
| **(D₁) Recurrence-Triggered Tracking + Postmortem on Threshold** | Claude (§5.5) | Same finding re-occurring across PRs | Recurrence = thesis-violating signal; gate fires only when governance debt is empirically present |
| **(D₂) Governed Waiver Ledger** | Codex (Stream 7 §D) | Durable YAML file checked into repo (`.konsensu/dispositions.yml`) | Disposition state survives across PRs as first-class repo artifact, with schema validation + expiry + ownership |
| **(D₃) Consensus Suppressor** | Gemini (Cross-stream §4) | Cross-vendor disagreement auto-downgrades severity | Single-vendor false-positive amplification reduced; (C) gate triggers less often by triggering more correctly |

**Crucially, these are not mutually exclusive.** Each addresses a different layer of the disposition problem:

- (D₁) is about **when** the gate fires (only on recurrence, not on every PR)
- (D₂) is about **where** disposition state lives (file-backed, not PR-comment-backed)
- (D₃) is about **what** severities reach the gate at all (cross-vendor consensus, not single-vendor flag)

A maximally-defended ADR 016 could combine all three: **(C) hybrid contract + (D₁) recurrence trigger + (D₂) ledger as backing store + (D₃) cross-vendor severity vote.** The combinatorial design space is larger than the original A/B/C framing suggested.

**Disagreement signal:** None of the three vendors arrived at the same (D). This is significant. It means the problem space is genuinely under-explored — a single-vendor synthesis would have produced ONE (D) and the project would have committed to it. Multi-vendor surfaced three legitimate framings that the user must now choose among (or compose).

---

## §3 What each vendor brought that the others did not

Per ADR 014, value of the multi-vendor pass is in the *non-overlapping* contributions. By the project's lineage convention (see `lineages.json`), all three providers are **Western lineages** — claude/anthropic, codex/openai, gemini/google — which predicts low cross-cultural disagreement. The actual divergence below is therefore **mechanism-level** rather than cultural. (A future round with an Eastern-lineage provider — opencode-go via DeepSeek/Qwen — would test whether the (D) option set shifts.)

### Claude (Anthropic, Western) — distinctive contributions

- **Severity-drift / monotonic self-undermining** mechanism (§1.3): under (C), the LLM observes its dismissal patterns and downgrades, making the gate fire less over time. This interacts with `convergence_theater_suspected` in spec §3.4. Proposes a sibling halt reason `severity_drift_suspected`.
- **The "anti-thesis" question** (§1.6): is enforced disposition scope creep beyond review? Anchored to ADR 014's "evidence trust gate" framing — concludes (C) is the natural completion, not creep, but the value choice must be declared openly.
- **Full ADR 015 classification table** for 8 disposition-decision components (§6). Includes self-application reflexivity for ADR 016 itself.

### Codex (OpenAI, Western) — distinctive contributions

- **Production scanner taxonomy with citation density** (Stream 2): Semgrep state machine with 7 states and PR-comment commands; Snyk's split-workflow failure (CLI vs SCM Project boundaries); CodeQL's `dismissed_reason` enum; Sonatype's bulk waivers + expiry duration menu.
- **Code-review bot landscape** (Stream 3): Copilot Code Review explicit policy ("does not block merging" — GitHub's choice); CodeRabbit's bulk `@coderabbitai resolve` as failure mode; Greptile's learning-suppresses-routinely-ignored as institutional risk; Qodo's label-as-gate pattern.
- **Concrete LOC + person-hour estimates** for A/B/C/D (Stream 7): A=18-28h, B=3-6h, C=35-55h, D₂=50-75h. Recommends "C now, designed so D₂ can replace the backing store later."

### Gemini (Google, Western) — distinctive contributions

- **Compliance tool patterns under regulatory pressure** (Stream 4): Vanta Snooze-vs-Accept bifurcation; Drata Exclusion-with-Business-Rationale + Risk Register integration; Wiz scoped suppressions + default-Snooze; Hyperproof contextual accountability.
- **Regulatory exposure framing** (Cross-stream §1): if konsensu output gets ingested by Vanta/Drata, dismissal-without-rationale is a SOC 2 CC7.1 / ISO 27001 Annex A.12.6.1 violation. Recommends **Disposition Manifest** (SARIF or JSON) at merge time as compliance-ready artifact.
- **The Equifax cautionary case** (Stream 2-supplement): 19-month suppressed certificate as "macro version" of konsensu's silent JSON parse pattern. Frames disposition policy as the "Execution Gap" closer.
- **Sociotechnical "Value-Hacking" warning** (Cross-stream §2): if friction is too high under (C), reviewers will mark everything `dispute-with-rationale: false-positive` to unblock. Recommends "Meta-Review" step where independent peer reviews dismissal *rationales*.

---

## §4 The shape that survives all three critiques

Triangulating the converging signals from §1 and the non-overlapping contributions from §3:

```
ADR 016 candidate shape
═══════════════════════

Per-finding disposition contract (C-shaped)
  + structured rationale (mandatory, non-empty, parser-validated)
  + finding fingerprint (semantic+location hash, stable across PRs)
  + optional TTL on defer-with-link (default 30d, max 90d)
  + recurrence trigger (D₁): if same fingerprint dismissed N times
    across PRs, escalate via konsensu-recurrence-debt label + soft block
  + cross-vendor severity floor (D₃): P0/P1 only enforces if ≥2 vendors
    flag at that severity; single-vendor P0 surfaces but doesn't gate
  + Disposition Manifest emit (gemini): JSON file under runs/<run-id>/
    listing all dispositions for compliance-ingest replay
  + scope: P0/P1 only (P2/P3 stay convention-only per the original lean)
  + falsification: 60-90d post-rollout, recurrence-rate metric must
    decline ≥15pp vs pre-rollout baseline; if not, ADR 016 reclassified
    as logging mechanism (per claude §1.1 falsifier)
```

This is **C+** — the original (C) augmented with the load-bearing additions all three artifacts independently called out. The ADR 015 classification:

| Component | Shape (per ADR 015) | Justification |
|---|---|---|
| Per-finding contract scope (P0/P1) | **Value** | Friction-vs-coverage trade. Reversibility cost: low (config). |
| Structured rationale required | **Value** | Audit-trail, parsability. Reversibility: medium (parser invested). |
| Finding fingerprint stability | **Hypothesis** | Predicted: ≥80% of semantically-related findings get the same fingerprint across PRs. Falsifier: <60% match rate at 60d → fingerprint scheme broken; rebuild before relying on (D₁). |
| TTL default 30d, max 90d | **Value with hypothesis tail** | Value: bounded forgiveness. Hypothesis: TTL renewals show distinct rationale text >50% of time. Falsifier: bulk renewal pattern emerges. |
| Recurrence trigger (D₁) | **Hypothesis** | Predicted: recurrence-debt label fires for ≥3 finding-classes in 90d. Falsifier: never fires → either H-cred-3 was a one-off (unlikely given evidence) or fingerprint scheme can't detect it. |
| Cross-vendor severity floor (D₃) | **Hypothesis** | Predicted: ≥30% of single-vendor P0/P1 findings drop below floor on cross-vendor check. Falsifier: <10% drop → mechanism is no-op overhead. |
| Disposition Manifest format | **Value** | Compliance-ingest readiness. Reversibility: low (JSON schema can evolve). |
| ADR 016 itself ("the meta-policy") | **Hybrid (must declare per §6.2 of claude artifact)** | Will be classified inline in the ADR. |

---

## §5 Implementation reality check

Codex Stream 7 estimates for the C+ shape above (composite of C + D₁ + D₃ + Manifest emit):

- **Conservative estimate:** ~50-70 person-hours (C: 35-55h baseline + D₁ recurrence: ~10h + D₃ severity floor: ~5h + Manifest emit: ~5h)
- **Aggressive estimate:** ~35h if D₁ + D₃ are deferred to v2 and only C+TTL+Manifest ship in v1

Gemini's friction warning is the binding constraint: if v1 ships full C+ and friction is too high, reviewers will route around (Value-Hack) and the policy is worse than B. **Recommended sequencing**:

1. **v1 (target ADR 016):** C with mandatory rationale + TTL + Manifest emit. Ship without (D₁) recurrence trigger and without (D₃) severity floor.
2. **v1 instrumentation:** ship the recurrence-fingerprint registry **as observation only** — record fingerprints on every finding, but do not gate on them. This produces 90 days of data on whether recurrence patterns exist.
3. **v2 (separate ADR, ~90d post-v1):** if observation data shows recurrence is real and v1 friction is sustainable, layer (D₁). If observation shows single-vendor false-positive amplification, layer (D₃).

This sequencing **lets the project measure the falsifiers from §4 before committing to the heavier mechanisms.** Per ADR 015, this is the testability discipline applied to the rollout itself, not just the decision shape.

### §5.1 v1 implementation constraints (forwarded from codex Stream 7 §D)

Codex made an explicit design-level recommendation that survived all three artifacts and must be carried into the ADR 016 implementation contract: **the v1 (C+) implementation must be designed so that the v2 (D₂) ledger backing store can replace the v1 PR-comment-backed state without rewriting the contract.**

Concretely, that means v1 must already treat the following as **first-class fields** (not afterthought attributes):

1. **Stable finding fingerprints** — a `finding_fingerprint: string` field on every disposition record, computed identically whether state lives in PR comments (v1) or `.konsensu/dispositions.yml` (v2). The fingerprint scheme is shared; only the storage moves.
2. **Structured disposition objects** — disposition is a record with explicit keys (`state`, `rationale`, `expires_at`, `link`, `author`, `pr_url`), not free-form text. v1 parses these from PR comments; v2 reads them from a YAML ledger; the consumer code is identical.
3. **Explicit expiry fields** — `expires_at: ISO-8601 | null` on every record, even when expiry is optional in v1. If v1 ships with all expiries `null`, v2 introducing TTL gating doesn't require a schema migration.
4. **Disposition Manifest as the canonical interchange** — the per-run JSON manifest emitted in v1 (gemini's recommendation, §4 above) is the same format v2 emits. v2 just sources from a different backing store.

If these four constraints are violated in v1, the v2 migration becomes a rewrite and the project pays the design-debt for two ADRs at once. Forwarding the constraint here so ADR 016 authors can encode it in §Decision rather than discovering it during v2 scoping.

---

## §6 Recommendation for ADR 016

**Recommended decision (composite, per ADR 015 inline classification):**

- **[Value]** konsensu chooses **enforced multi-vendor governance** over advisory-only multi-vendor review. This is a stance on what konsensu *is* per ADR 014's "evidence trust gate" framing. Reversibility: high.
- **[Value]** Enforcement scope: **P0/P1 only**. P2/P3 stay convention-only with optional `defer:` markers.
- **[Hypothesis]** Per-finding disposition contracts (the (C) shape) + mandatory rationale + 30d default TTL reduce 60-day P0/P1 finding recurrence by ≥15pp vs the implicit-defer baseline. **Falsifier:** at 90d, recurrence rate has not declined by ≥15pp. **On falsification:** revisit C+→ (D₁) pivot within 30d.
- **[Hypothesis]** Finding fingerprint scheme matches semantically-related findings across PRs at ≥80% rate. **Falsifier:** <60% match rate at 60d. **On falsification:** rebuild fingerprint scheme before D₁ layer.
- **[Value]** Disposition Manifest emitted per run as JSON per spec, enabling compliance-tool ingest.
- **[Hypothesis]** Friction is sustainable: reviewer satisfaction (annual survey, Likert 1-5) does not decline by ≥1.0 vs pre-rollout. **Falsifier:** ≥1.0 decline. **On falsification:** scope back to comment-only enforcement (B-shape) or extend to per-PR disposition.

**Deferred to v2 (separate ADR):**
- (D₁) Recurrence-Triggered Tracking gate — observation-only in v1
- (D₃) Cross-vendor severity floor — observation-only in v1

**Self-application of ADR 015 to ADR 016 itself:** ADR 016 is hybrid. The hypothesis components above carry their own falsifiers. The value components are declared as values, not dressed in hypothesis language. At 12 months, if **none** of the three measured dimensions (recurrence rate, fingerprint match rate, friction) shows the predicted direction, ADR 016 is fully falsified and supersedes itself with a value-only stance acknowledging that enforced governance was wrong at this stage. Per claude §6.2, this self-falsification is the test of whether the rule is coherent.

---

## §7 Open questions (deferred to /octo:define phase)

The discover phase surfaced these as decision-shaped, not exploratory:

1. **Finding fingerprint scheme details.** Hash inputs (severity + category + file_path + line range? + AST-derived signature?). Tradeoff: tighter = misses recurrence; looser = false-positive recurrence.
2. **Where the disposition state physically lives.** PR comments only? Sticky comment block? Separate artifact in `runs/<run-id>/dispositions.json`? File in repo (`.konsensu/dispositions.yml` per D₂)?
3. **Manifest schema.** SARIF 2.1.0 (gemini's compliance-friendly suggestion) vs custom JSON? SARIF gives free Vanta/Drata ingest but constrains the field set.
4. **Friction guardrail mechanism.** Gemini's Meta-Review proposal (independent peer reviews dismissal rationales) vs codex's signal-only LLM grader vs no automated quality check at all.
5. **Interaction with `--review-only` flag** (PR #14): does `--review-only` skip the disposition contract entirely (review without governance) or apply the contract at "logging only" level?

**These should be resolved in /octo:define before drafting ADR 016 final text.** The discover phase's job is to surface the option space; define's job is to commit.

---

## §8 Audit trail (per ADR 014)

This synthesis was generated 2026-05-04 by composing three single-vendor raw artifacts produced in parallel via direct CLI dispatch from the operator's interactive Claude Code session. The exact commands run:

- **claude artifact:** `env -u CLAUDECODE -u AI_AGENT claude -p < prompt-claude.md > docs/archive/2026-05/2026-05-04-disposition-discover-claude-v0.md` (env-strip per Issue #8 / PR #14 fix)
- **codex artifact:** `codex exec --ephemeral --ignore-user-config --skip-git-repo-check -o <output> - < prompt-codex.md`
- **gemini artifact:** `gemini --skip-trust -p - < prompt-gemini.md > <output>`

The dispatch path bypassed Octopus's `probe-single` per the Windows silent-failure modes documented in `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md`, instead using the direct-dispatch pattern from PR #14's `scripts/konsensu-review-pr.sh` wrapper. All three artifacts are checked into `docs/archive/2026-05/2026-05-04-disposition-discover-{provider}-v0.md`.

**Note on the claude artifact's `dispatch_path` field:** the model's own self-introspection in early drafts misclassified the dispatch as "interactive Claude Code session." The operator-recorded dispatch (above) is authoritative. The artifact's frontmatter has been corrected to match.

Per ADR 014 §verification rules, this composite is now eligible to inform ADR 016 sequencing. Per ADR 015, ADR 016 must perform the inline hypothesis-vs-value classification per §4 above; failure to do so makes ADR 016 itself an example of the pattern ADR 015 was written against.

**Independent provider artifacts:**
- `docs/archive/2026-05/2026-05-04-disposition-discover-claude-v0.md` — Streams 1, 5, 6 (governance philosopher)
- `docs/archive/2026-05/2026-05-04-disposition-discover-codex-v0.md` — Streams 2, 3, 7 (ecosystem investigator)
- `docs/archive/2026-05/2026-05-04-disposition-discover-gemini-v0.md` — Streams 4, 2-supplement, cross-stream (compliance scout)
