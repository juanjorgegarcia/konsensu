# ADR 014: Octopus as context/workflow engine; konsensu as evidence trust gate

**Status:** Accepted
**Date:** 2026-05-03

## Context

ADR 004 established a non-competitive stance toward Claude Octopus. ADR 009 later revised the runtime boundary after empirical Windows/MSYS failures in `orchestrate.sh probe-single`: konsensu now owns direct provider invocation for the core review loop, while still reading Octopus's `lineages.json` preset configuration.

Claude Octopus has since proven valuable in a different layer: workflow intelligence. Its documented architecture includes smart routing, Double Diamond phases, personas, role-to-model defaults, context detection, auto-detection engines, MCP tools, and review/debate/research workflows. Competing with that prompt/workflow surface is not konsensu's product thesis.

konsensu's durable thesis is narrower: turn multi-model outputs into auditable merge evidence.

## Decision

konsensu treats Octopus as an optional **context and workflow intelligence source**, not as the authoritative trust gate.

The boundary is:

| Layer | Octopus role | konsensu role |
|---|---|---|
| Workflow routing | Selects research/review/build/debate flows | Records which workflow produced evidence |
| Context detection | Detects framework, build tool, structure, risk areas | Consumes context packs as prompt input and run metadata |
| Provider orchestration | May run multi-provider workflows for ad-hoc or imported evidence | Runs direct reviewers for reproducible baseline evidence |
| Synthesis | Produces useful human reports | Does not count a synthesis as multiple independent voices |
| Trust gate | Provides quality gates for workflow progress | Owns merge evidence: JSONL findings, lineage quorum, score, replay, telemetry, validate-fix |

Claude remains a bootstrap default for synthesis-heavy roles, but the architecture target is role/provider agnostic. Role routing must be explicit, versioned, and observable before it becomes part of merge evidence.

## Double Diamond integration

konsensu can integrate with every Double Diamond phase, but each phase has a different evidence contract:

| Phase | Octopus output | konsensu verification |
|---|---|---|
| Discover | Research/context pack, alternatives, risks | Citation/provenance capture, source freshness, disagreement log, hypothesis registry |
| Define | Requirements, constraints, success criteria | Spec/ADR consistency checks, measurable acceptance criteria, traceability to issues |
| Develop | Implementation plan or generated patch | Build/type/test/validate-fix oracle, patch touch detection, regression replay |
| Deliver | Review report, security findings, go/no-go | Normalized findings, dedupe, lineage quorum, calibrated score, final arbiter, GitHub sticky comment |

The first production integration should focus on Deliver, then Develop:

1. Deliver is closest to konsensu's current review schema and scoring loop.
2. Develop benefits directly from ADR 012 validate-fix oracles.
3. Discover/Define are valuable, but their evidence is more qualitative and should start as metadata/context rather than merge-blocking gates.

## Integration modes

### 1. Context pack mode

Octopus produces a context artifact before konsensu review:

```json
{
  "source": "octopus",
  "workflow": "discover",
  "framework": "react",
  "build_tool": "vite",
  "risk_areas": ["auth", "ci", "error_handler"],
  "suggested_verification": ["bun test", "bun run type-check"],
  "confidence": 0.82
}
```

konsensu injects this into a versioned review prompt and records it in run metadata. The reviewer providers still run through konsensu's direct dispatchers, so replay and lineage scoring remain intact.

### 2. Review import mode

konsensu imports `/octo:review` or MCP `octopus_review` output as external evidence.

Rules:

- If only a synthesized Octopus report is available, it counts as one composite evidence source.
- If raw provider outputs are available with provider/model/prompt metadata, each can be normalized as an individual `Finding` source.
- Imported Octopus evidence must preserve command, timestamp, Octopus version when available, and raw artifact path.

### 3. Consult/verify mode

konsensu may actively consult Octopus during a run, then verify whether the Octopus artifact is strong enough to influence the gate.

Flow:

1. konsensu invokes an Octopus command or MCP tool with a bounded request, such as `octopus_review`, `octopus_discover`, or `octopus_deliver`.
2. konsensu stores the raw Octopus artifact under the run directory.
3. konsensu extracts structured evidence when possible.
4. konsensu verifies the artifact against import rules:
   - raw provider outputs present, or explicit composite-source labeling;
   - provider/model metadata present when independent voices are claimed;
   - command, timestamp, and artifact hash recorded;
   - output can be mapped to `Finding` or context-pack schema without manual interpretation.
5. If verification fails, the artifact remains useful context but does not count toward provider quorum or independent-lineage scoring.

If the Octopus MCP tool is not installed or otherwise unavailable, the consult/verify path logs a warning ("octopus consult skipped: MCP tool unavailable") and proceeds with konsensu-direct baseline only. Per ADR 009 and the project's broader silent-failure policy, an unavailable optional dependency must surface as an explicit signal rather than a silent zero-finding result.

This lets konsensu ask Octopus for a second opinion while preventing "Octopus said so" from becoming uninspectable merge evidence.

### 4. Comparison mode

Run the same PR through:

- `konsensu direct` — current baseline.
- `octopus review` — Octopus workflow output.
- `konsensu direct + octopus context pack` — context-enriched baseline.

Compare P0/P1 recall, false positives, parse rate, quorum failures, latency, and validate-fix pass rate.

## Consequences

Positive:

- Avoids competing with Octopus's mature prompt/workflow/persona surface.
- Preserves konsensu's replayable evidence model.
- Creates an empirical bridge: Octopus can improve context quality while konsensu measures whether that actually improves merge decisions.
- Keeps claims honest: workflow synthesis is useful, but not automatically independent multi-lineage evidence.

Negative:

- Two-tool integration increases operational surface area.
- Imported Octopus artifacts may not expose enough raw provider metadata for full scoring.
- Context-enriched prompts can improve recall but complicate prompt-version comparisons; backtests must record the context pack hash.

## Follow-up

Research issue #12 defines:

- `octopus-context.json` schema.
- Which Octopus commands/MCP tools expose raw provider outputs.
- Mapping from Octopus roles/personas to konsensu prompt overlays.
- A/B evaluation plan for direct vs Octopus vs context-enriched review.

## Relationship to other ADRs

- **ADR 004** (Octopus as multi-vendor runtime): further extends the partial supersession started by ADR 009. ADR 004's non-competition stance and composition principle survive; the "Octopus as runtime" framing is now narrowed — Octopus is workflow/context intelligence, not the invocation runtime. ADR 004's Status line is updated to reflect this cumulative supersession.
- **ADR 009** (konsensu owns CLI invocation): preserved and extended. konsensu's direct dispatchers remain authoritative for the reproducible baseline review path; this ADR adds the consult/verify and import modes on top of that boundary, not in place of it.
- **ADR 005** (3-round cap, manual escalation): preserved. Round cap, arbiter, sticky comment, and label-based GitHub-native escalation are unchanged.
- **ADR 011** (self-validation prohibition): preserved. The verification rules in this ADR distinguish *one composite source* (a synthesized Octopus report) from *N independent voices* (raw provider outputs with metadata) — operationalizing ADR 011's general principle for the import case.
- **ADR 012** (validate-fix must execute): preserved and referenced. The Develop-phase verification contract (§Double Diamond integration) depends on ADR 012's execution-based oracle; konsensu does not accept Octopus-side patch synthesis as merge evidence without running the oracle.

## Empirical citation / Provenance

- Claude Octopus (`octo` plugin v9.30.0, https://github.com/nyldn/claude-octopus): README and `docs/ARCHITECTURE.md` describe smart routing, provider role defaults, Double Diamond workflows, consensus gates, personas, MCP tools, and provider transparency.
- Claude Octopus (`octo` plugin v9.30.0): `docs/architecture/auto-detection-engine.md` documents a static context detection pipeline with confidence scoring, monorepo support, caching, incremental detection, and graceful degradation.
- ADR 009 records why konsensu owns core provider invocation despite composing with Octopus elsewhere.
