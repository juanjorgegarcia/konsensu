# ADR 017: Accountability primitives are first-class design citizens

**Status:** Accepted
**Date:** 2026-05-04
**Scope qualification:** This ADR governs konsensu's evidence/audit layer at all phases (v0 onward). It does NOT govern review/orchestration mechanics (ADR 004, 009, 014) or pipeline shape (ADR 005, 010). It declares a design priority for one specific layer: how konsensu makes itself auditable.

## Context

konsensu's existing ADRs treat individual accountability mechanisms (audit trail in ADR 014's "evidence trust gate", manual escalation in ADR 005, lineage tracking implicitly in ADR 014, dispatch-path documentation in ADR 009) but **no ADR has authorized accountability as a design priority** — they treat each mechanism as instrumental to its own goal (review reliability, escalation UX, etc.) rather than as instances of a shared principle.

The forthcoming ADR 016 (disposition policy) embeds accountability primitives heavily — SARIF manifest with audit fields, structured dispositions with `decided_by`/`decided_at`/`expires_at`, sticky comment as audit surface, dispatch-path documentation in `runs/<run-id>/`. Without an authorizing ADR, ADR 016's accountability choices read as "ADR 016 author's preference" rather than as derived from a project-level principle. This creates two failure modes:

1. **Future drift.** A future ADR optimizing for performance/simplicity could legitimately strip accountability primitives ("we don't need fingerprints in v1.5; reduce surface") because no prior ADR claimed they're load-bearing. The original 2026-05-03 ADR 015 backfill warning ("ADRs without explicit principle → vulnerable to misreading") applies here.
2. **Provenance gap.** Each accountability mechanism re-derives its own justification (ADR 005 derives escalation, ADR 014 derives evidence-gate, ADR 016 will derive audit-trail-fields) instead of citing one shared rule.

The 2026-05-04 an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) surfaced **H3 (Accountability como Moat Universal)** which provides the missing principle. the reviewer's literal contribution was the engineer-civil framing ("existe para ir preso caso algo aconteça" — accountability legal as the moat in regulated professions) plus the moat challenge ("o que faz seu produto não ser copiável?"). Konsensu-side reformulation extended this from regulated-professions to universal-applicability: as AI-generated code becomes default rather than exception, accountability/audit-trail becomes a universal need across all codebases, not just regulated industries.

The ADR 015 backfill audit (`docs/archive/2026-05/2026-05-04-adr-audit-pre-016.md` §3) flagged ADR 017 as the missing ADR explicitly.

## Decision

The following are **first-class design citizens** of konsensu and **MUST NOT** be removed, deferred, or made optional without an explicit superseding ADR:

1. **Audit trail** — every merge that touched konsensu must have reconstructable evidence: which providers were consulted, which prompts they received, which outputs they returned, which decisions were made and by whom, when each step occurred.
2. **Lineage tracking** — multi-vendor lineage signal must be preserved through synthesis (per ADR 014). Synthesized output that obscures which provider contributed which evidence violates this primitive.
3. **Escalation surface** — manual escalation on automation halt must be GitHub-native (sticky comment + label per ADR 005). The escalation event must be reconstructable from the artifacts.
4. **Dispatch path documentation** — how each provider invocation was made (command, env vars, version, timestamp) must be recorded in the run artifact. Per ADR 009 lessons (4 silent-failure modes from undocumented dispatch); per 2026-05-04 lessons (`/octo:define` gemini-only behavior was discoverable only because dispatch path was inspected).
5. **Disposition manifest** — every disposition (accept/dismiss/defer) must have structured fields: state, rationale, decided-by, decided-at, expires-at, fingerprint reference (per forthcoming ADR 016).
6. **Finding fingerprints** — stable cross-PR identity for findings (per forthcoming ADR 016) — required for accountability across time, not just per-PR.

**Operational implications:**

- **Cannot strip for simplicity.** A future ADR that proposes "drop fingerprints from v1 to ship faster" requires explicit supersession of this ADR. Performance optimizations that compromise audit trail are subject to the same gate.
- **Cannot defer to v2 silently.** Per synthesis §5.1's v2-ready abstractions hard constraint: even when a primitive's *gating* is deferred to v2 (e.g., recurrence trigger D₁), the primitive's *recording* must ship in v1 as observation-only. Deferring observation itself requires this ADR's explicit supersession.
- **Must be tested in CI.** A primitive that is "first-class" but not tested in CI is theatrical — accountability that doesn't survive refactors is no accountability. CI gates on schema validity, fingerprint stability across runs, dispatch-path completeness in artifacts, manifest emission.
- **Must survive plugin updates.** Where konsensu composes upstream plugins (Octopus per ADR 004 + 014), the accountability primitives must be konsensu-side, not Octopus-side. If Octopus loses an audit field, konsensu must already record it independently. This is the durable application of ADR 014's "konsensu owns evidence" principle.

**Cannot supersede via implicit drift.** A PR that strips an accountability primitive without referencing this ADR by number must be rejected on review (per ADR 005 escalation). Reviewer reading konsensu PRs uses "is this primitive still recorded?" as a checklist item.

## ADR 015 self-classification

This ADR is **[hybrid]**:

- **The decision to treat accountability as a first-class design priority** is **[value]** — a methodological/architectural choice. It privileges audit-reconstructability over implementation cheapness. No falsifier; this is a stance.
- **The strategic claim that accountability is a universal moat** (the H3 hypothesis from the reviewer's external review reformulated konsensu-side) is **[hypothesis]** — testable via market and operational telemetry over M4-M5 phases.

### Falsification criteria (for the hypothesis component)

**Market falsifier:** if, at M5+ telemetry collection (segmented by codebase AI-generation rate), teams reaching >50% AI-generated PR rate **measurably converge on single-vendor branded review** (CodeRabbit, Anthropic Claude Review native, GitHub Code Review native) at higher adoption rates than konsensu/multi-vendor-with-audit-trail approaches, then the universal accountability moat is concentrated in **single-vendor brand trust**, not in multi-vendor consensus + auditability. H3 is falsified at the market layer; the [value] component (treating accountability as first-class) survives but loses its strategic justification.

**Technical falsifier:** if, during M4-M5, konsensu's audit trail (lineage tracking, dispatch path, sticky comments, disposition manifests) is **not cited as reconstructive evidence in any real incident review** when AI-generated PRs cause production issues, then the accountability primitives are **process theater** — they exist on paper but don't function as accountability when needed. The [value] component must then be re-justified on grounds other than empirical accountability use.

**Combined falsifier:** if BOTH falsifiers fire (market converges on single-vendor brands AND audit trail isn't used in real incident reviews), this ADR should be considered for full supersession — the design priority was wrong about both *what users want* and *what works operationally*.

### Evidence pointers

- M5+ adoption telemetry (TBW): repos segmented by AI-gen rate × review tool choice × audit-trail-usage events.
- Incident review citations (TBW): qualitative tracking of which artifacts get cited when post-merge issues are diagnosed.
- Tied to M4 calibration protocol per `docs/research/2026-XX-XX-m4-calibration-results.md` (TBW).

## Consequences

**Positive:**

- ADR 016 (disposition policy) drafts cleanly with this ADR as named source for SARIF/audit-trail/manifest decisions, eliminating per-decision re-derivation.
- Future ADRs that touch accountability mechanisms (ADR 018+, ADR 019+) inherit a clear default: keep the primitive intact, supersede explicitly if removing.
- konsensu's narrative coherence improves — accountability becomes part of the product story (per H3) rather than incidental implementation detail.
- The audit doc (`docs/archive/2026-05/2026-05-04-adr-audit-pre-016.md`) §3 backfill is closed by this ADR's adoption.

**Negative:**

- Adds a checkpoint to PR review (verify no accountability primitive stripped). Adds friction; may surface false positives when refactors look like stripping but actually preserve via different mechanism.
- The "must be tested in CI" requirement adds CI complexity: schema validation, fingerprint stability tests, dispatch-path completeness assertion. Cost is real for v1.
- Falsifiers depend on telemetry that does not yet exist (M4+); the hypothesis component is unfalsifiable until then. This is acknowledged: the hypothesis is pre-registered for falsification in the future, not falsified now.

**Neutral:**

- Reversibility cost (per ADR 015 backfill style): low for the [value] component (could supersede with another value ADR if priorities change), high for the [hypothesis] component once telemetry instrumentation is built (rebuilding instrumentation is expensive).
- The provenance trail (the reviewer's regulated-professions framing → konsensu-side universal-applicability extension) is preserved in §Provenance for future ADR auditors.

## Provenance attribution

The accountability framing has two distinct origins that this ADR must keep separate:

**an external reviewer's literal contribution (2026-05-04 external review):**

- The engineer-civil analogy: "O engenheiro civil não existe porque só ele saber calcular. Na verdade ele nem calcula. Ele só existe para ir preso caso algo aconteça."
- The moat challenge: "O que faz o seu produto não ser copiável?"
- These provoked the accountability framing in regulated-professions context.

**Konsensu-side reformulation (post-conversation, 2026-05-04):**

- The extension from regulated-professions to universal-applicability ("à medida que código gerado por IA vira default, accountability vira universal need").
- The H3 falsifier shape (market convergence on single-vendor + technical incident-review citation).
- The specific list of accountability primitives (audit trail, lineage, escalation, dispatch path, manifest, fingerprints).
- The ADR 017 design-priority framing.

**Stage 2 follow-up:** when ADR 016 + this ADR + the broader strategy stabilize, a follow-up conversation with the reviewer should validate the universal-applicability extension. If Stage 2 reveals the reviewer considers the universal extension overreach (his point may have been narrower — accountability for regulated industries specifically), this ADR's hypothesis component may need revision. Tracked in `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §5 step 5.

## Relationship to other ADRs

- **ADR 005** (3-round cap with manual escalation): reinforced. Escalation surface IS an accountability primitive (item 3); ADR 005's mechanism becomes part of this ADR's enumerated set.
- **ADR 011** (self-validation prohibition): reinforced. The bias firewall is an accountability primitive — preventing self-data from contaminating evidence is auditability hygiene.
- **ADR 014** (Octopus context engine; konsensu evidence trust gate): strongly aligned. ADR 014 established that konsensu owns merge evidence; ADR 017 makes it explicit that evidence quality includes audit-trail/lineage/dispatch-path/manifest as mandatory fields, not optional.
- **ADR 015** (hypothesis vs value classification): self-applied above.
- **ADR 004** (compose-don't-compete): cross-references the 2026-05-04 scope clarification (`docs/adr/004-octopus-as-runtime.md` §"Compose-don't-compete: scope clarification"), which explicitly lists accountability primitives as konsensu-distinct layer (not Octopus's territory).
- **Forthcoming ADR 016** (disposition policy v1): authorized by this ADR for its SARIF + audit trail + structured disposition + fingerprint choices. ADR 016 cites ADR 017 instead of re-deriving these as ADR 016 author's preference.

## Empirical citation

- 2026-05-04 — an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) §3 H3 — Accountability as Universal Moat (konsensu-side reformulation derived from the reviewer's engineer-civil framing). Stage 2 validation pending.
- 2026-05-04 — Pre-ADR 016 audit (`docs/archive/2026-05/2026-05-04-adr-audit-pre-016.md`) §3 — flagged this ADR as the missing principle authorizing accountability primitives.
- 2026-05-04 — Define synthesis (`docs/research/2026-05-04-disposition-define-synthesis-v0.md`) §1 + §4 — implicit application of accountability primitives across all 3 vendor artifacts (SARIF mandatory, structured rationales mandatory, audit-trail fields universally adopted). Pre-ADR-017 evidence that the primitives are load-bearing in practice.
- AI-generated code adoption telemetry (background): GitHub Octoverse 2025, Stack Overflow Developer Survey 2025 — show AI-gen code rising rapidly, accountability ambiguity (per ADR 006 §Context) growing.

## Update history

### 2026-05-10 — Reviewer-H3 universal-applicability extension narrowed by cohort contra-evidence

**Trigger:** 2026-05-10 cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) — cohort contra-evidence partially falsifies the universal-applicability extension declared in §Provenance attribution and used in the §ADR 015 self-classification market falsifier.

**Pre-update state:** ADR 017 declared accountability primitives first-class, with the hypothesis component framed as "universal moat as AI-generated code becomes default rather than exception, across all codebases not just regulated industries." §Provenance noted this extension was konsensu-side reformulation of the reviewer's narrower regulated-professions framing, with Stage 2 validation pending.

**2026-05-10 evidence (operational, per ADR 011):**
- **Engineering-community subset VALIDATED.** PR-reasoning engineering communities (Rust RFCs, Python PEPs, Kubernetes KEPs, ADR-as-PR conventions) operationally use audit-trail-as-process. The accountability-primitives-first-class design priority applies cleanly here. R-H2 (PR-of-anything as universal input shape) cohort evidence affirms PR-reasoning is well-established in this subset.
- **Non-engineering review communities subset FALSIFIED.** R-H2 contra-evidence (Atlassian 2022 study, Facebook engineering blog 2021, Chromium 2019 PR/spec split per the synthesis) shows non-PR review communities do not converge on PR-shaped audit surfaces. Extending "accountability as universal moat" to those communities is not supported by cohort evidence.

**Refinement scope (narrowing the hypothesis component, not the value component):**
- §Decision: design priority (first-class accountability primitives) stands unchanged — the [value] component survives at full scope.
- §ADR 015 self-classification, Market falsifier scope: "teams reaching >50% AI-generated PR rate" is operationalized for *engineering teams that already reason in PRs*. Non-PR-review communities are explicitly out of scope for the hypothesis component as currently framed.
- §Provenance attribution: konsensu-side extension to *engineering communities that already reason in PRs* is validated by 2026-05-10 cohort. Extension to non-PR review communities is not supported by current evidence; this extension is withdrawn pending future market data.

**Verdict:** PARTIALLY REFINED. [Value] component (treat accountability as first-class) intact at full scope. [Hypothesis] component narrowed to engineering-PR-reasoning subset.

**Stage 2 disposition:** the reviewer Stage 2 not held. User 2026-05-10: resolve solo. The 13-perspective cohort serves as the cross-validation surrogate. Notably, the reviewer's original framing was *narrower* than the konsensu-side extension, so the 2026-05-10 narrowing brings the hypothesis component closer to the reviewer's literal contribution — the narrowing is a movement *toward* the reviewer, not away from him.

**ADR 015 classification preserved as [hybrid]** with narrowed hypothesis scope.

**Companion update:** `README.md` (analogy narrowing clause) and `docs/00-journey.md` §Phase 8 the reviewer integration section reflect this same narrowing.
