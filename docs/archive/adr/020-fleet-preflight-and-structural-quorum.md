# ADR 020: Fleet preflight gate and structural quorum

**Status:** Accepted
**Date:** 2026-05-09
**Shape:** hypothesis-shaped (per ADR 015) — structural quorum threshold testable; preflight abort testable

## Context

### The problem: silent fleet degradation

Trials ran without checking provider availability before dispatching. Failures
manifested at runtime as `tool_crash`, partial fleet dispatch, or verdicts
produced without cross-cultural signal. Three categories of silent failure
were observed across trials #4 and #5: **schema-blind** (deepseek_coder
returns prose with zero balanced JSON blocks), **hallucinated-structure**
(deepseek_r1 emits plausibly-formatted but non-conformant JSON), and
**CoT-leak** (free_hy3 buries valid JSONL inside chain-of-thought prose).
Each has a distinct fix path. Lumping them as "provider failed" masked
that the fleet composition varied run-to-run without any code change.

### Empirical exhibit A: trial #8 vs #9 reversal

| Run | codex | gemini | free_minimax | free_glm | Net effect |
|---|---|---|---|---|---|
| Trial #8 (aa9b3ed2) | OK | OK | FAILED | FAILED | No eastern signal |
| Trial #9 (21ecae06) | timeout | timeout | OK | OK | No western frontier signal |

Both trials produced verdicts. Neither verdict had cross-cultural validity.
The score delta between runs reflected fleet composition, not code quality.
This is the canonical evidence that fleet shape must be verified before dispatch.

### Count-based quorum is insufficient

`quorum_min_count` and `quorum_min_lineages` in the existing preset gate are
count-based: they reject runs where too few providers succeed, but they do not
distinguish *which* lineages are present. Trial #9 passed count quorum with
all-eastern survivors. Count quorum says "enough providers"; structural quorum
says "right providers."

### Source of truth for konsensu

Octopus's `lineages.json` is supplementary/optional — never source of truth
for konsensu. The structural shape of the fleet (which lineages are required)
is a konsensu identity claim, not a preset detail. It belongs in konsensu-native
config, not delegated to Octopus.

## Decision

### 1. Fleet preflight as step 0

`lib/preflight.ts:preflightFleet()` runs before `parallelDispatch` in
`consensus-review.ts`. If preflight fails, the trial aborts with exit code 1
and a clear diagnostic. A `--skip-preflight` flag bypasses the gate for
emergency manual runs.

Preflight steps:
1. Smoke-test all active preset providers in parallel (`lib/smoke.ts`).
2. Collect survivors (providers that passed smoke).
3. Apply structural quorum check against survivors.
4. If quorum passes: continue with survivors only (degraded but valid fleet).
5. If quorum fails: abort trial.

### 2. Smoke prompt redesign

The old "Reply with exactly: ok" smoke prompt is replaced by a mini-diff
fixture (`test/fixtures/smoke/tiny-bug.diff`) with a known hardcoded-credential
bug. Pass criterion: provider returns ≥1 valid JSONL finding with
`severity_raw` and `title` fields. Empty output, non-JSONL output, dispatcher
throw, and timeout all fail.

Empty output is a fail — not a "clean code" signal — because `tiny-bug.diff`
contains an intentional credential leak (`password = "hardcoded_admin_2024"` +
`# FIXME: secret in code`). A provider that returns nothing either has a broken
JSONL pipeline or ignored the prompt format. Both are disqualifying. Cross-vendor
convergence: claude-review v1 #1 + konsensu trial #10 r1-c2 (anthropic) + r1-c6
(zhipu_glm).

Rationale: "Reply with exactly: ok" validates CLI presence but not JSONL
compliance. The new fixture validates the full dispatch→parse pipeline that
konsensu actually depends on.

### 3. Structural quorum default and override

Default in `lib/structural-quorum.ts`:

```json
{
  "required_lineages": ["anthropic", "openai", "google"],
  "eastern_min_count": 1
}
```

This encodes konsensu's identity claim: a valid trial requires the western
frontier triad (anthropic + openai + google) plus at least one eastern lineage
for cross-cultural signal. GitHub Copilot (`github_copilot`) is western and
does not satisfy the eastern requirement.

Override: `.konsensu/structural-quorum.json` in the repo root. If present and
valid, it supersedes the default. If malformed, the system falls back to the
default with a `console.warn`. This enables A/B experimentation (e.g., testing
"duo + 2 east") by changing config without a code deploy.

### 4. Interaction with existing count-based quorum

`quorum_min_count` and `quorum_min_lineages` on the preset remain as secondary
gates during `parallelDispatch`. Structural quorum is an earlier, shape-aware
gate. Both must pass for a trial to complete.

## Consequences

### Positive

- Trials abort cleanly with actionable diagnostics when the fleet is degraded.
- Konsensu becomes self-aware: it knows when its cross-cultural signal is
  incomplete before dispatching tokens.
- Structural shape is version-controlled in konsensu config, not implicit in
  preset provider lists.
- A/B testing of quorum policy requires only a config file change.

### Negative / trade-offs

- Each trial costs approximately +9k tokens for the smoke round (~1k per
  provider × 9 providers in `zero_cost` preset). At current OpenRouter free
  tier pricing this is $0 marginal cost; at paid tiers this is approximately
  $0.01. Accepted per the preflight design discussion.
- Preflight adds latency proportional to the slowest smoke response. Smoke
  runs in parallel, so the critical path is max(smoke_latency) not sum.
- `--skip-preflight` is a footgun in production. It exists for diagnostic runs
  and must not be used in automated CI workflows.

## Testability (per ADR 015)

Hypothesis-shaped tests in:
- `test/structural-quorum.test.ts` — 13 tests covering default, load, and check
- `test/smoke.test.ts` — 8 tests covering pass/fail/timeout/fleet
- `test/preflight.test.ts` — 4 tests covering end-to-end preflight scenarios

Abandonment criteria:
- If smoke round causes >5% of trial runs to abort due to transient provider
  flapping (provider was available at smoke time but failed at dispatch time),
  consider adding a "smoke-then-dispatch-gap" tolerance or removing smoke from
  the gate.
- If structural quorum policy proves too rigid for valid use cases (e.g., all
  eastern providers down globally), the `.konsensu/structural-quorum.json`
  override mechanism is the escape hatch.

See `docs/specs/2026-05-09-fleet-preflight-design.md` for the full test plan
and acceptance criteria.
