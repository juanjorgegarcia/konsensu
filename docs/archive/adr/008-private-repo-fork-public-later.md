# ADR 008: Private repo with fork-to-public release strategy

**Status:** Accepted
**Date:** 2026-05-01

## Context

konsensu's strategic position depends on:
1. **Empirical claims** that need to hold up to scrutiny (Spec R H1 +444% uplift; free-first viability hypothesis)
2. **Pre-registration** as a credibility multiplier in research-OSS culture
3. **A coherent narrative** when published — the kuroboto → konsensu pivot is signal, not noise, but only if documented contemporaneously

Three release-strategy options were considered:

**Option A — Public from day one.**
Pros: maximum visibility, builds-in-public credibility. Cons: every dead end, every failed dispatch, every crude commit message becomes part of the public record. Risks chilling exploration. Risks early adoption of half-formed APIs that lock in mistakes. Risks publishing claims before empirical validation.

**Option B — Refactor kuroboto in place to konsensu.**
Pros: continuity with existing repo, no migration. Cons: kuroboto's daemon code (~10K lines) is no longer load-bearing for konsensu's thesis but stays around as cognitive overhead. Story arc ("we built this then realized it should be different") is harder to tell when the artifact is one continuous git history.

**Option C — New private repo, fork to public when stabilized.**
Pros: free exploration in private, narrative coherence when published, kuroboto preserved as legacy reference, no rebrand confusion. Cons: contributors and external collaborators delayed; double overhead during private phase.

## Decision

**Option C: konsensu starts as a private repo at `juanjorgegarcia/konsensu`. When the reference implementation, telemetry pipeline, and at least one Spec R v2 result are stable, fork to public.**

Specifically:

- Private development now: docs, ADRs, reference implementation, smoke tests, lineage upgrades, manual experiments
- **Fork-to-public criteria** (any one of):
  - First clean Spec R v2 run with N≥3 per cell + human ground-truth on a defensible corpus
  - First end-to-end smoke of `consensus-review v1` (review→fix→review→fix→Opus arbiter→merge gate) on a real PR
  - User decides narrative is coherent enough to ship publicly with an arxiv-style preprint as companion

- Fork-to-public preserves git history (full transition from kuroboto → konsensu) with optional sanitization (commit message rewrites, removal of any embedded secrets — none expected since no API keys are committed)
- License: MIT for both private and public (no dual-license complexity)

### Why not branch in kuroboto

The kuroboto pivot decision in this conversation explicitly rejected refactor-in-place. Kuroboto's daemon-era code remains valuable as Spec R primary data source and historical reference. konsensu starts clean.

## Consequences

**Positive:**
- Free exploration without "building in public" pressure
- Coherent narrative arc when published (Phase 1-6 in [docs/00-journey.md](../00-journey.md))
- Spec R primary data preserved in kuroboto repo, citable from konsensu
- Public release timing aligned with empirical readiness rather than calendar pressure

**Negative:**
- External collaborators cannot see the project until public fork
- Some private-phase commits may need sanitization before public (cosmetic, not load-bearing)
- Public release is a one-shot event, not a gradual ramp — needs to land well

**Neutral:**
- The decision implicitly accepts that some early adopters will discover konsensu only at public release rather than during development — acceptable given the alternative cost (Option A's noise)

## Empirical citation

- Linus Torvalds / git → BitKeeper as private predecessor → public release pattern
- Stripe internal infrastructure → eventual targeted public releases pattern
- See [Probe 8 + 9 in research findings](../research/cross-vendor-trust-survey-findings.md) — research-OSS reproducibility patterns; pre-registration as credibility multiplier (rare in ML, high-impact when done)

## Follow-ups when public

- Translate docs to English (currently mixed PT/EN)
- Add CITATION.cff for arxiv-style citation
- Add CONTRIBUTING.md
- Decide on dual-license (MIT for code; CC-BY-4.0 for data/findings) if data publication scales
- Migrate `kuroboto_*` preset names to `konsensu_*` in `lineages.json` if not already
