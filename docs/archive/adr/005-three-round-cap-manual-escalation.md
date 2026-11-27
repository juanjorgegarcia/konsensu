# ADR 005: Three-round review→fix cap with manual escalation on halt

**Status:** Accepted — arbiter timing/shape semantics partially superseded by [ADR 021](021-verdict-v2-per-round-arbiter-deliberation.md) 2026-05-10 (Verdict V2: per-round deliberator replaces single-final-arbiter; verdict shape expands `approve|decline` → `merge|merge_with_followup|block_pending_fixes|decline`); 2026-05-11 auto-fix-as-opt-in amendment (verifier-led default per H1 NUANCED verdict — see §Update history). The 3-round cap, GitHub-native escalation surface, and severity criterion (P0/P1 = `critical|serious`) survive unchanged.
**Date:** 2026-05-01 (initial); 2026-05-10 (arbiter semantics partially superseded by ADR 021); 2026-05-11 (auto-fix-as-opt-in amendment)

## Context

The pipeline has two modes, both gated on the same 3-round cap and escalation contract:

1. **Review-only mode (default since 2026-05-11)** — cross-vendor review → aggregate → score → halt. No auto-fix step. Findings surface as a sticky comment + label; the engineer decides whether to act on them, hand them off to a code-generating agent (Claude Code / Codex / Cursor), or dismiss them. This mode is what runs when neither `--enable-autofix` nor `--review-only` is passed (the empty placeholder case in the spec §4 LOOP_MODE_FLAGS table).

2. **Autofix loop mode (opt-in via `--enable-autofix`)** — cross-vendor review → auto-fix → cross-vendor review → auto-fix → ... until findings converge to "no critical (P0/P1) issues remain", with a final rigorous review by Opus 4.7 as arbiter (since [ADR 021](021-verdict-v2-per-round-arbiter-deliberation.md): per-round deliberator) before merge. The 3-round cap, severity criterion, and escalation surface specified below apply to this mode.

The original ADR (2026-05-01) assumed autofix-by-default. The 2026-05-11 amendment (see §Update history) flipped the default to review-only per the 2026-05-10 H1 NUANCED verdict on verifier-led positioning. The "two failure modes" the round cap was originally designed to prevent are autofix-mode concerns:
1. **Runaway cost** — each round costs N provider invocations. Even at $0 marginal, latency accumulates and cache pressure grows. At paid tiers, unbounded loops are a real money risk.
2. **Convergence trap** — auto-fix may not reliably eliminate all findings; a small number of "stubborn" issues can ping-pong between fix attempts indefinitely without progress.

User requirement: when the autofix loop is engaged, bound it with a finite round cap and hand off to human on non-convergence rather than continue automation.

## Decision

**Default behavior is review-only (since 2026-05-11 amendment).** Auto-fix is invoked only when the caller opts in via `--enable-autofix`; without that flag, the pipeline runs a single cross-vendor review pass and halts (no consolidate, no fix, no arbiter). The 3-round cap and convergence semantics below apply to the **autofix loop mode** when it is engaged.

When `--enable-autofix` is passed, the pipeline runs **at most 3 rounds** of (review → auto-fix). After round 3:

- **If P0/P1 findings remain:** halt automation. Post sticky comment to PR with full finding context. Tag PR with `konsensu-needs-review` label. Notification UX is GitHub-native (user's existing subscribe/email/mobile-app settings; optional integration via Anthropic Channels MCP / Claude Remote — konsensu does NOT ship a custom listener). **Do not merge.**
- **If only P2/P3 (style, nits, suggestions) remain:** proceed to Opus 4.7 final arbiter step. If arbiter approves, allow merge; if arbiter declines, halt + escalate as above.
- **If no findings remain after any round** (including round 1): proceed to Opus 4.7 final arbiter directly.

The convergence criterion uses **P0/P1 only** (`severity ∈ {critical, serious}`) — P2/P3 are noisy and hard to auto-fix without behavioral side effects. Severity tagging is the responsibility of each provider's structured review output (already established in Spec R harness).

### Why 3, not 2 or 5

- 1 round = no auto-fix benefit; equivalent to single review pass
- 2 rounds = often insufficient — first auto-fix often introduces minor regressions caught in round 2 review
- 3 rounds = empirical sweet spot in informal observation; allows initial fix + correction + final pass
- 5+ rounds = diminishing returns and high latency; correlates with stubborn issues that need human judgment anyway

The cap is configurable (`konsensu.config.json` field `maxRounds`) but **3 is the default and recommended value**. Changing requires explicit user override.

## Consequences

**Positive:**
- Bounded cost (at most 3N + 1 invocations per PR)
- Bounded wall time (predictable for autonomous overnight runs)
- Forced human-in-loop on hard cases preserves trust on adoption
- Escalation channel is GitHub-native (label + sticky comment); konsensu generates the SIGNAL but delegates DELIVERY to GitHub's existing notification infrastructure (subscribe/email/mobile-app) plus user-managed integrations (Anthropic Channels MCP, Claude Remote). **No custom Telegram listener — that was kuroboto-era and superseded by the pivot (ADR 001 + 003).**

**Negative:**
- Some PRs that would converge at round 4 get unnecessarily escalated to human
- Severity classification is provider-dependent and noisy — a P1 from one provider may be P3 from another. Defining the "P0/P1 remain" criterion across the ensemble requires care (proposed: union of all providers' P0/P1 findings; intersection drops too much signal).
- Final Opus arbiter on round-3 success is an additional cost (one more provider call), but limited to a single shot

**Neutral:**
- Manual escalation only fires when automation fails — high signal, low noise. Mobile notification delivery comes for free via Claude Remote channels; no custom listener needed.

## Empirical citation

- Self-refinement research (Madaan et al., Self-Refine; Huang et al., LLMs Cannot Self-Correct Reasoning Yet) — single-LLM iterative refinement plateaus quickly without external signal; 3 rounds is consistent with documented diminishing returns
- See [Probe 7 in research findings](../research/cross-vendor-trust-survey-findings.md) — cross-vendor + auto-fix is hypothesized additive but with overlap; 3 rounds gives both layers space without runaway
- 2026-05-10 — 13-perspective cross-vendor product-direction research ([`docs/research/2026-05-10-product-direction-hypothesis-tests.md`](../research/2026-05-10-product-direction-hypothesis-tests.md)) — H1 (verifier-not-coder) reached NUANCED with directional convergence on **verify-first, not verifier-only** (10/11 NUANCED); auto-fix as opt-in/delegable identified as §9 next-session track #1 ("Reframe auto-fix as opt-in/delegable in spec + ADR 005"). Motivates §Update history 2026-05-11 entry below.

## Update history

### 2026-05-11 — Auto-fix as opt-in (verifier-led default)

**Trigger:** PR #57 (merged 2026-05-11) shipped `--enable-autofix` on `consensus-review.ts` and flipped the default — when neither `--enable-autofix` nor `--review-only` is passed, the pipeline runs review-only (skips consolidate/fix/arbiter). Verified at `consensus-review.ts:179` (`enableAutofix = false` initial), `:437` (`effectiveReviewOnly = args.reviewOnly || !args.enableAutofix`), `:482` (review-only short-circuits the consolidate/fix/arbiter branch). This was an **informal partial movement** — the runtime changed, but ADR 005's §Decision text still read as autofix-by-default. STATE.md Open Gap #3 (`docs/STATE.md`) flagged this gap; the present entry closes it.

**Pre-update state:** ADR 005 §Decision described "**at most 3 rounds** of (review → auto-fix)" — i.e., auto-fix was assumed as the inner step of each round, on by default. The escalation surface, severity criterion, and 3-round cap were all framed around auto-fix being the convergence engine.

**Change scope:**
- §Context: rewritten to describe the **two modes** (review-only default + opt-in autofix loop) at the top of the ADR. The "two failure modes" the round cap was designed to prevent are now explicitly attributed to autofix-mode-only.
- §Decision: opens with the explicit statement that default behavior is review-only since 2026-05-11; the 3-round cap and convergence rules below apply to the autofix loop mode when `--enable-autofix` is passed. The inner loop step is now **opt-in**. The 3-round cap, severity criterion, and GitHub-native escalation surface remain unchanged; they bound the auto-fix loop **when it runs**, and are inert in review-only mode.
- Status line: appended auto-fix-as-opt-in amendment note alongside existing ADR 021 supersession info.
- §Empirical citation: added 2026-05-10 product-direction research reference linking to §9 next-session track #1.

**Why this is amendment, not supersede:** The decision claims that survive — 3-round cap as the bound, P0/P1 severity criterion, GitHub-native escalation (label + sticky comment), no custom listener — are unchanged. What changed is the **default** for whether the loop's inner fix step runs at all. The supersession of arbiter semantics by ADR 021 was the more structural change; this amendment is a default-flip on an existing degree of freedom (the loop body), not a redefinition of the loop's bound or escalation contract.

**Why the original coordination hazard is now retroactive:** Memory `project_konsensu_v2_positioning_post_research` flagged the sequencing constraint *"ADR 005 supersession (or amendment) MUST land before PR #40 (Verdict V2 spec) commits to its arbiter semantics."* PR #40 merged 2026-05-10 before this amendment landed — so the hazard is now historical cleanup rather than prevention. The arbiter semantics in ADR 021 / PR #40 / v0.2.0 do not assume autofix-by-default (the per-round deliberator fires per-round regardless of whether the round was a review-only pass or a review→fix pass), so the inversion of sequence did not produce a substantive conflict — but the present entry formally aligns the doc with the runtime.

**ADR 015 classification of the amendment:** **[falsifiable]** — the verify-first default is hypothesis-shaped per the 2026-05-10 H1 NUANCED verdict, and has a concrete falsifier: per-PR convergence rate, disposition outcome distribution, and reviewer-cost (per ADR 006 dual-axis trust) under the opt-in default. If telemetry shows that auto-fix-on-default produced materially better convergence/disposition outcomes — and the false-fix risk (PR #28 ~46% false-positive baseline) did not actually surface in production — the default flips back. Telemetry capture is already operational per ADR 018 (diagnostics-as-IP); the M4 deliberator efficiency corpus (PR #55 + this session's PR #61 extension) is the upstream substrate that would surface such a falsification.

**Consequence-of-non-amendment (the actual risk this addresses):** without this entry, ADR 005 and `consensus-review.ts` drift apart. New contributors reading the ADR-first onboarding path (per CLAUDE.md's "Read before changing anything" sequence — ADR index is item 3) would form an incorrect mental model of the default behavior. The cost is procedural friction in design discussions ("but ADR 005 says auto-fix by default"), inaccurate spec inputs to downstream agents, and slow accumulation of stale-doc trust debt. Closing STATE.md Open Gap #3 removes the procedural debt accumulator.

### 2026-05-12 — Defer arbiter timing to ADR 021 amendment

ADR 005's arbiter-timing language was already partially superseded by ADR 021 (2026-05-10), which replaced the single-final-arbiter pattern with a per-round deliberator. The 2026-05-12 amendment to ADR 021 (deliberator independence + per-round firing in autofix mode) further refines that timing: the deliberator now fires per-round in autofix mode and independently of the `--enable-autofix` flag when `--use-verdict-v2` is active. ADR 005's core claims — the 3-round cap on the review→fix loop, the P0/P1 severity criterion, GitHub-native sticky-comment escalation, and manual escalation on halt — are unchanged and not affected by the ADR 021 amendment. Read ADR 021 §Update history 2026-05-12 for current arbiter/deliberator timing semantics.
