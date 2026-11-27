# ADR 001: Cross-vendor consensus as the product headline

**Status:** Accepted
**Date:** 2026-05-01

## Context

The predecessor project [kuroboto](https://github.com/juanjorgegarcia/kuroboto) was originally pitched as "mobile harness for Claude Code" — Telegram bot + daemon + permission relay enabling autonomous overnight PR generation while the developer is on mobile. Between the kuroboto v0.1 design and v0.3 release, Anthropic shipped a suite of features (Channels MCP, Remote Control, Routines, Ultrareview, Ultraplan, /autofix-pr, Desktop App parallel sessions, Sandboxing) that closed approximately 8 of kuroboto's surface features. The original 4-pillar moat (mobile, autonomous, custom permission, Telegram channel) collapsed; only "agent-agnostic cross-vendor diversity" remained defensible because Anthropic cannot ship cross-lineage by commercial conflict.

Before pivoting blind, [Spec R cross-model PR review delta study](https://github.com/juanjorgegarcia/kuroboto/blob/main/docs/specs/cross-model-review-delta-study.md) ran a controlled experiment: 4 merged PRs × 8 lineages × identical review prompt × pre-registered hypothesis. Result: **+444% unique P0/P1 findings cross-lineage vs Anthropic-only baseline**, with pairwise Jaccard ≈ 0 between most lineage pairs. Different vendors find structurally different bugs.

## Decision

konsensu's product headline is **cross-vendor LLM consensus for autonomous code agent trust**. Not "mobile-first", not "single-aspect review", not "yet another agent IDE". The defensible and publishable contribution is:

- Composing structurally different LLM lineages (Western frontier × Eastern open-weight × subscription-amortized)
- Verifying outputs through the consensus they form (or don't form)
- Empirically demonstrating where this beats single-vendor (Spec R H1 supported)

## Consequences

**Positive:**
- Anthropic, OpenAI, Google, and other walled-garden vendors cannot directly compete (commercial conflict prevents cross-vendor offerings).
- Single-vendor PR review tools (CodeRabbit, Greptile, Qodo) are vendor-locked by contract; konsensu's structural advantage is independent of any single API.
- The pivot is grounded in empirical primary data, not speculation.

**Negative:**
- Mobile-first work in kuroboto becomes legacy without direct continuation.
- Headline depends on continued availability of multi-vendor OAuth subscription tiers (Claude Pro, ChatGPT Plus, Gemini, Copilot). If any major provider locks down headless CLI usage, the free-first path narrows.

**Neutral:**
- The product surface area shrinks dramatically (no mobile bot, no daemon, no permission UX). What looked like loss of scope is actually clarity.

## Empirical citation

- Spec R M3 delta-report — `kuroboto/research/cross-model-review-study/results/delta-report.md` — primary data validating cross-vendor uplift (+444% unique P0/P1 vs Anthropic-only)
- [docs/competitive-landscape.md](https://github.com/juanjorgegarcia/kuroboto/blob/main/docs/competitive-landscape.md) — competitive snapshot 2026-04-30 documenting the Anthropic commodity wave that triggered the pivot
- [docs/research/cross-vendor-trust-survey-findings.md](../research/cross-vendor-trust-survey-findings.md) — 13-probe literature survey identifying cross-vendor coding-task consensus as a research gap (Probe 3)
