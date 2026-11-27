# ADR 004: Octopus is the multi-vendor runtime; konsensu composes, does not compete

**Status:** Accepted — partially superseded by [ADR 009](009-konsensu-owns-cli-invocation.md) (invocation boundary: konsensu now owns direct CLI dispatch, not `orchestrate.sh probe-single`) and [ADR 014](014-octopus-context-engine-konsensu-trust-gate.md) (role reframe: Octopus is workflow/context intelligence, konsensu is the evidence trust gate). The non-competition stance and composition principle survive; the "Octopus as runtime" framing has been narrowed. **Compose-don't-compete scope clarified 2026-05-04** (applies to layers where Octopus has primitives; does NOT preclude konsensu IP at layers Octopus does not cover, e.g., proprietary arbiter per H2 — see §Update history).
**Date:** 2026-05-01 (initial); 2026-05-04 (compose-don't-compete scope clarification)

## Context

[Claude Octopus](https://github.com/nyldn/claude-octopus) (`octo` plugin v9.30.0) already provides multi-vendor LLM orchestration:
- `orchestrate.sh` spawns multiple CLIs in parallel and aggregates outputs
- `lineages.json` declares provider presets with auto-select by PR size and path overrides (schema v2 supports per-provider roles: primary / redundant / devil_advocate / tiebreaker)
- Slash commands: `/octo:review`, `/octo:loop`, `/octo:multi`, `/octo:debate`, `/octo:research`, `/octo:embrace`, etc.
- Three-tier provider strategy mirrors what konsensu needs (OAuth CLIs, OpenCode Zen+Go, Ollama)

konsensu's pipeline (review → autofix → review → autofix → final Opus arbiter) is built **on top of** these primitives. The pipeline does not need to reimplement parallel CLI invocation, provider authentication, lineage management, or output aggregation — Octopus already does all of it.

The architectural risk: drift into "rebuild Octopus" if konsensu starts adding provider abstractions, auth handling, or invocation logic. That would duplicate effort, fragment the ecosystem, and abandon a maintained dependency for an unmaintained fork.

## Decision

konsensu **uses Octopus as the multi-vendor invocation runtime** and adds only what Octopus does not provide:

| Concern | Provided by | konsensu's role |
|---|---|---|
| Parallel multi-vendor CLI invocation | Octopus `orchestrate.sh`, `/octo:review` | Caller |
| Lineage config (presets, auto-select, roles) | Octopus `lineages.json` | Reader (resolves preset for given PR) |
| OAuth CLI provider adapters | Octopus | Consumer |
| Zen / Go / Ollama / OpenRouter routes | Octopus + opencode CLI + ollama + curl | Composes via Octopus where possible |
| **Review → autofix → review loop with 3-round cap** | Not in Octopus | **konsensu** |
| **Final Opus 4.7 arbiter step** | Not in Octopus | **konsensu** |
| **Manual escalation on halt (GitHub-native)** | Not in Octopus | **konsensu** (label + sticky comment; delivery via Claude Remote channels) |
| **Lineage policy resolver (PR size + path overrides → preset)** | Declarative in lineages.json; not wired to runner | **konsensu** (as kuroboto issue #35 originally specified) |
| **Telemetry capture (per-provider latency, cost, output)** | promptfoo harness from Spec R | konsensu reuses |
| **Sticky-comment formatting + GitHub posting** | Not in Octopus | **konsensu** |

**konsensu does not reimplement what Octopus provides.** If a need arises that overlaps with existing Octopus functionality, the answer is one of: (a) call Octopus, (b) contribute upstream to Octopus, (c) document a specific gap that motivates extending Octopus rather than working around it.

### Compose-don't-compete: scope clarification (2026-05-04)

The principle "konsensu composes Octopus, does not compete" applies **specifically to layers where Octopus has primitives**: provider invocation, OAuth CLI adapters, lineages config, parallel orchestration, personas, Double Diamond workflows, MCP tools (per ADR 014's broader composition surface).

It does **not** apply to layers Octopus has no primitive for. The §Decision table above already assigns these to konsensu — the clarification just makes the boundary explicit:

- **Arbiter layer** — final verdict step (today: Opus 4.7 reviewing findings post-loop). Already shown in §Decision table as "Final Opus 4.7 arbiter step | Not in Octopus | **konsensu**". Octopus has no arbiter primitive; this layer was always konsensu's IP.
- **Lineage policy resolver** — explicitly konsensu's per §Decision table.
- **Review→autofix loop with 3-round cap** — explicitly konsensu's per §Decision table.
- **GitHub-native escalation (sticky comment + label)** — explicitly konsensu's per §Decision table.
- **Evidence trust gate** (per ADR 014's reframe) — konsensu's IP layer.
- **Disposition policy** (per forthcoming ADR 016) — konsensu's IP layer; Octopus has no disposition primitive.
- **Accountability primitives** (audit trail, lineage tracking, escalation surface — per potential future ADR 017) — konsensu's IP layer.

**Why this clarification matters:** the 2026-05-04 an external reviewer external review surfaced **H2 (Proprietary Judge Moat — `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §3 H2)** — konsensu's long-term defense at v2+ may be a fine-tuned OSS arbiter (Llama/Qwen base on M4 calibration data) replacing the current Opus 4.7 dependency. Read superficially, ADR 004's broad headline ("konsensu composes, does not compete") could be misread as "konsensu commits to thin-layer permanently / cannot have proprietary IP." That reading is wrong:

- The arbiter layer is **already** konsensu-managed (delegating to Anthropic API today, but the layer itself was claimed by konsensu in the original §Decision table).
- H2's evolution (Opus 4.7 → fine-tuned OSS) is a **model swap within konsensu's already-claimed layer**, not new competition with Octopus.
- ADR 004's composition principle does **not** block H2 activation. They operate at different layers.

**Trigger for follow-up note** (not supersede — clarification already authorized it):
- If H2 activates and konsensu hosts a proprietary fine-tuned arbiter, log a §Update history entry confirming the path was authorized by this clarification.
- If Octopus ever ships an arbiter primitive of its own, that would create new tension worth a fresh ADR (genuine new competition vector).

## Consequences

**Positive:**
- konsensu codebase stays small (no provider adapter layer)
- Improvements to Octopus benefit konsensu automatically
- Clear contribution path: Octopus gaps surface as upstream PRs, not internal forks
- Coexistence is unambiguous — Octopus users can adopt konsensu without conflict; konsensu users implicitly use Octopus

**Negative:**
- konsensu inherits Octopus's bugs and limitations (e.g., orchestrate.sh's documented OAuth-only break for codex+gemini headless — see kuroboto memory `feedback_octo_orchestrate_oauth_bypass`)
- Octopus is third-party; if abandoned or radically changed, konsensu must respond
- Some konsensu features (lineage policy resolver) live in awkward gap — Octopus declares config but does not yet enforce; konsensu fills the enforcement gap pending upstream integration

**Neutral:**
- The naming `zero_cost` and `max` presets in lineages.json reflect the predecessor project's branding and are kept for historical continuity. Renaming to `konsensu_zero_cost` etc. is a follow-up if/when Octopus integrates the policy resolver upstream.

## Empirical citation

- Octopus `lineages.json` `_doc` field literally states: "the wrapper that resolves auto -> concrete preset lives in kuroboto (see kuroboto issue #35)" — explicit acknowledgment that the policy resolver gap was assigned to a downstream consumer
- Spec R M3 used Octopus's three-tier strategy as the architecture; konsensu's free-first lineage builds directly on it
- 2026-05-04 — an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) — H2 (Proprietary Judge Moat) prompted compose-don't-compete scope clarification (§Decision subsection above) to prevent misreading ADR 004 as permanent thin-layer commitment.

## Update history

### 2026-05-04 — Compose-don't-compete scope clarification

**Trigger:** Pre-ADR 016 audit (`docs/archive/2026-05/2026-05-04-adr-audit-pre-016.md`) flagged tension between ADR 004's broad "konsensu composes, does not compete" headline and an external reviewer **H2 (Proprietary Judge Moat)** in the 2026-05-04 external review.

**Pre-clarification ambiguity:** ADR 004's title and headline framing ("konsensu composes, does not compete") were broad scoping that could be misread as "konsensu commits to thin-layer architecture permanently / cannot have proprietary IP at any layer." The §Decision section was actually narrower in substance (specifically scoped to Octopus's existing primitives, with the arbiter and other layers explicitly assigned to konsensu in the table), but the broader title invited misinterpretation.

**Change scope:**
- §Decision: added subsection "Compose-don't-compete: scope clarification (2026-05-04)" articulating that the principle applies to layers where Octopus has primitives, NOT to layers Octopus does not cover (arbiter, evidence trust gate, disposition policy, accountability primitives).
- Status line: appended scope-clarification note alongside existing ADR 009/014 supersession info.
- §Empirical citation: added an external reviewer 2026-05-04 reference.

**Why this is clarification, not supersede:** ADR 004's actual decision claims — non-competition with Octopus's existing primitives, composition over construction at the invocation/runtime layer — are **preserved**. The §Decision table already showed the arbiter as konsensu-distinct. What changed is making the **scope** of the broader headline explicit so future readers don't over-extend it. No code, no architecture, no current behavior shifts.

**ADR 015 classification of the clarification:** **[value]** — the scope split (Octopus-layers vs konsensu-distinct-layers) is a methodological/architectural choice about where the composition principle applies. No falsifier; this is a definitional matter about scope of an existing principle.

**Consequence-of-non-clarification (the actual risk this addresses):** without explicit scoping, forthcoming ADR 016 (disposition policy) and potential future ADR 017 (accountability primitives) and future H2 activation (proprietary arbiter) could face procedural blockers — "but ADR 004 says we don't compete." The clarification removes that procedural friction by making the scope explicit.

**Provenance attribution:** the H2 framing ("treinar IA para ser judge = empresa de tecnologia / produto proprietário") is an external reviewer's literal suggestion (transcript in `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §1). The compose-don't-compete-scope clarification framing is **konsensu-side methodological work** — the reviewer did not directly comment on ADR 004; the clarification was triggered by the audit identifying the misreading risk that H2 could face under ADR 004's broad headline.

### 2026-05-10 — Compose-don't-compete scope operationally validated by cohort

**Trigger:** 2026-05-10 cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) operationalizes Stage 1's scope clarification by specifying *what* konsensu IP populates the non-Octopus layers.

**Pre-update state:** §Compose-don't-compete: scope clarification (2026-05-04) declared the arbiter layer and other konsensu-distinct layers (evidence trust gate, disposition policy, accountability primitives) as konsensu IP. Specific IP shapes for each layer were not yet committed.

**2026-05-10 evidence (operational, per ADR 011):**
- **Arbiter layer**: Verdict V2 spec (PR #40, merged 2026-05-10) ships per-round deliberator design as konsensu IP — concretizes the §Compose-scope clarification.
- **Cluster-and-propose suggestion layer**: R-H4 (4 VALIDATED + 7 NUANCED, 0 FALSIFIED) → suggestion layer between findings and disposition is *also* konsensu-distinct (Octopus has no clustering primitive). Operationally an additional non-Octopus layer.
- **Typed internal program graph data structures**: R-H3-weak NUANCED → internal arbiter data model is konsensu IP; no Octopus equivalent. The R-H3-strong form (serialized graphs in LLM prompts) is FALSIFIED and the design correctly keeps graphs typed-internal.

**Refinement scope (clarification, not supersession):**
- §Compose-don't-compete: scope clarification subsection: existing enumeration is preserved; the cluster-and-propose suggestion layer and typed internal arbiter data structures are recorded here as additional konsensu-distinct layers operationalized 2026-05-10.
- §Empirical citation: appended 2026-05-10 synthesis reference.

**Boundary check:** None of the new layers compete with Octopus primitives. Octopus has no arbiter, no clustering, no typed program graph. The compose-don't-compete principle continues to apply at the runtime/invocation layer (where ADR 009 + ADR 014 already narrowed it); the new layers operate at the evidence/judgment layer where Octopus has no surface area.

**Stage 2 disposition:** the reviewer Stage 2 not held. User 2026-05-10: resolve solo. The cohort cross-validation surrogate is the empirical anchor.

### 2026-05-12 — Modality routing as konsensu-distinct prompt-selection layer

Trigger: modality-routing spec (docs/specs/2026-05-12-modality-routing-design.md)
introducing `lib/modality.ts` — a new konsensu IP layer between the Octopus
invocation runtime and the evidence trust gate.

Principle restatement (consistent with 2026-05-10 §Update): Octopus has no
modality-router primitive. `lineages.json` resolves *which providers* fan out;
it does not resolve *which prompt* to use against the reviewee. Modality routing
therefore belongs at konsensu's prompt-selection layer — the same structural
argument that places the arbiter, cluster-and-propose, and accountability
primitives at konsensu's layer per ADR 004 §Compose-don't-compete scope
clarification.

The IP slot: per ADR 018, the v1 heuristic router captures the full match
vector + tiebreak path in telemetry (not just the final pick) as the data
substrate for the v2+ trained classifier. That classifier is a konsensu-native
proprietary-IP slot; per ADR 018's diagnostic-first rule, recording only the
final modality pick would foreclose that follow-up.

ADR 015 classification (same as spec §2 ADR 015 entry):
- The decision to split prompts by modality is **[value]** (design-shape).
- The v1 heuristic table is **[hypothesis]** — testable on M4 corpus once
  modality labels are populated. Predicted: ≥90% agreement with hand-routed
  labels across N≥30 PRs.

No new ADR required; this is an additive application of the existing ADR 004
scope clarification documented at 2026-05-04 and extended at 2026-05-10.

### 2026-05-20 — Config schema vs runtime install decoupling

**Trigger:** Empirical audit (this session) of the actual `claude-octopus`
runtime dependency surface in konsensu's codebase. Single touchpoint
identified: `lib/preset-resolver.ts:loadLineagesConfig()` reads
`~/.claude-octopus/config/lineages.json` to extract the active preset.
`orchestrate.sh` / `probe-single` is referenced only in documentation
*warnings against* using it (per ADR 009). Octopus CLI commands are never
invoked at runtime. Modality routing was already konsensu-native per the
2026-05-12 §Update entry.

**Pre-update state:** the resolver hard-failed without
`~/.claude-octopus/config/lineages.json`, forcing konsensu deployments to
provision Octopus end-to-end purely as a config-file source — the file
itself is small (~50 lines for a single zero_cost preset) and shipping it
in-repo costs nothing relative to the install footprint it eliminates.

**Change:**
- `lib/preset-resolver.ts` resolves the config path via `KONSENSU_LINEAGES_PATH`
  env var > repo-bundled `config/lineages.zero-cost.json` default. Users who
  still run Octopus locally and want konsensu to defer to it set the env var
  to `~/.claude-octopus/config/lineages.json`.
- New file `config/lineages.zero-cost.json` ships the
  `konsensu_zero_cost_cli` preset (5 free local CLIs +
  `openrouter:auto_free`). Schema deliberately tracks Octopus's
  `lineages.json` shape so the file format remains Octopus-compatible —
  copy-paste in either direction is non-lossy.
- Test `test/preset-resolver.test.ts:156` rewritten: was "skip if no real
  Octopus config", now "always-on bundled-config integration check".
  Additional `KONSENSU_LINEAGES_PATH` override test added.

**Principle restatement:** the compose-don't-compete principle applies to
**runtime invocation primitives** (parallel CLI orchestration, OAuth
adapters, etc.) which konsensu still does not duplicate (ADR 009 +
direct-dispatch CLAUDE.md rule). The **config schema** is Octopus-defined
and konsensu remains Octopus-compatible: any user can move their
Octopus-managed `lineages.json` into konsensu's loader via the env var,
and any user can edit the bundled file using the same schema Octopus
documents. What changed is the **installation precondition**: konsensu no
longer hard-requires an Octopus install on the host. This unblocks Track 1
dispatch on the Hetzner runner (cf. `docs/specs/2026-05-18-track-1-vm-preflight-design.md`)
and any future ARM64 / minimal-image deployment.

**ADR 015 classification:** **[value]** — install-vs-bundle is a
deployment-shape choice. No falsifier. The schema-compatibility commitment
keeps the H2 / cross-vendor-debate / Octopus-roles paths open (Path Y in
the 2026-05-20 session discussion): once the integration work for Octopus
personas / Double Diamond modes becomes priority, the user installs
Octopus locally and sets `KONSENSU_LINEAGES_PATH` to point at the live
Octopus config — same loader path.

**Boundary check:** No competing layer. The runtime layer is still
Octopus's (when present); konsensu just no longer hard-requires that
presence to read a JSON file whose schema it already understands.
