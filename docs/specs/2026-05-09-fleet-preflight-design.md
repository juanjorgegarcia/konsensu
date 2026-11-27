---
spec: fleet-preflight-design
version: v1.0
status: implemented (PR #32 — feat/fleet-preflight)
date: 2026-05-09
references:
  - docs/adr/020-fleet-preflight-and-structural-quorum.md
  - docs/specs/2026-05-06-consensus-review-input-quality-hardening.md
  - docs/research/2026-05-01-cli-and-model-inventory.md
  - lib/smoke.ts
  - lib/structural-quorum.ts
  - lib/preflight.ts
  - consensus-review.ts
empirical_sources:
  - ADR 020 §Context — trial #8/trial #9 reversal exhibit (factual record of fleet flapping)
  - §1 below — three silent-failure modes (schema-blind, hallucinated-structure, CoT-leak) inlined from earlier trial postmortems
---

# fleet preflight — design (v1.0)

## §0 State-of-build bridge

Drift between the feature branch base and this spec:

- **Base state**: PR #31 merged into `main` with the full consensus-review v1
  pipeline (phases 1-8 shipped). `lib/` contains 39+ TypeScript modules.
  ADR index: 001-019 Accepted. ADR 020 introduced by this PR.

- **This PR (#32 — `feat/fleet-preflight`)**: adds the fleet preflight gate as
  Step 0 in `consensus-review.ts`. Three new modules: `lib/smoke.ts`,
  `lib/structural-quorum.ts`, `lib/preflight.ts`. Three new test files:
  `test/smoke.test.ts`, `test/structural-quorum.test.ts`,
  `test/preflight.test.ts`. Smoke fixture directory:
  `test/fixtures/smoke/` (tiny-bug.diff + smoke-findings.jsonl +
  empty-findings.jsonl + prose-output.txt).

- **Fixes applied in this PR** (claude-review v1 + trial #10 triage, 6 items):
  - A: empty smoke output → `passed=false, reason="no_findings"` (was
    incorrectly passing as "clean code signal").
  - B: `SMOKE_TIMEOUT_MS = 90000` exported; `smokeFleet` passes timeout to
    each `smokeProvider` call (defense-in-depth against looping dispatchers).
  - C: `loadStructuralQuorum` validates JSON shape (`Array.isArray` +
    `typeof === "number"`) before accepting override; falls back to default
    with `console.warn` on type mismatch.
  - D: preflight result persisted to `runDir/preflight.json` before pass/fail
    branch (ADR 018 diagnostics-as-IP).
  - E: `test/preflight.test.ts` — "2 providers fail smoke" test now asserts
    `result.passed === false` (was only asserting exclusion membership).
  - F: this spec document.

## §1 Why this exists

### The problem: silent fleet degradation

Trials ran without checking provider availability before dispatching.
Failures manifested at runtime as `tool_crash`, partial fleet dispatch, or
verdicts produced without cross-cultural signal. Three categories of silent
failure were documented: schema-blind (deepseek_coder returns empty),
hallucinated-structure (deepseek_r1 emits plausible but non-conformant JSON),
and CoT-leak (free_hy3 buries JSONL in 50K of chain-of-thought prose). Each
has a distinct fix path; lumping them as "provider failed" blocked diagnosis.

### Empirical exhibit: trial #8 vs #9 reversal

| Run | codex | gemini | free_minimax | free_glm | Net effect |
|---|---|---|---|---|---|
| Trial #8 (aa9b3ed2) | OK | OK | FAILED | FAILED | No eastern signal |
| Trial #9 (21ecae06) | timeout | timeout | OK | OK | No western frontier signal |

Both trials produced verdicts. Neither had cross-cultural validity. The score
delta between runs reflected fleet composition, not code quality. This is the
canonical evidence that fleet shape must be verified before dispatch.

### Why count quorum is not enough

`quorum_min_count` and `quorum_min_lineages` on the preset are count-based:
they reject runs where too few providers succeed, but they do not distinguish
*which* lineages are present. Trial #9 passed count quorum with all-eastern
survivors. Structural quorum adds "right providers" on top of "enough providers."

## §2 Scope

**IN — this PR:**

- Smoke probe contract: mini-diff fixture with a known credential bug; JSONL
  compliance gate.
- Structural quorum: required-lineage check (western triad + eastern minimum)
  with override file.
- Preflight orchestrator (`lib/preflight.ts:preflightFleet`): composes smoke +
  quorum; wired as Step 0 in `consensus-review.ts`.
- Adherence artifact: `runDir/preflight.json` persisted before pass/fail branch.
- Timeout default: `SMOKE_TIMEOUT_MS = 90000` as defense-in-depth.
- Shape validation: `loadStructuralQuorum` rejects wrong-type overrides.

**OUT — deferred:**

- Smoke result caching between runs (smoke result valid for N minutes).
- Retry logic for transient smoke failures (currently: fail = excluded immediately).
- Per-provider quarantine state carried forward from prior runs (ADR 020
  abandonment criterion may trigger this reconsideration).
- Smoke prompt versioning independent of review prompt version.
- Automated CI enforcement of `--skip-preflight` prohibition.

## §3 Design — smoke probe contract

### Mini-diff fixture

`test/fixtures/smoke/tiny-bug.diff` contains a synthetic patch with a
hardcoded-credential bug:

- `password = "hardcoded_admin_2024"` visible in a diff hunk.
- `# FIXME: secret in code` comment in the same hunk.

The fixture is intentionally minimal (single-file, single-hunk) so smoke round
latency is bounded by provider response time, not input processing.

### JSONL compliance gate

`lib/smoke.ts:evaluateSmokeOutput(raw: string)` applies the following contract:

| Condition | passed | reason |
|---|---|---|
| `raw.trim()` is empty | `false` | `"no_findings"` |
| Any line fails `JSON.parse` | `false` | `"non-jsonl"` |
| Any parsed object lacks `severity_raw` or `title` | `false` | `"non-jsonl"` |
| All lines parse and carry required fields, count ≥ 1 | `true` | `"ok"` |

Empty output is a fail — not a "clean code" signal — because `tiny-bug.diff`
contains an intentional credential leak. A provider returning nothing either has
a broken JSONL pipeline or did not follow the prompt format. Both are
disqualifying. (Fix A, cross-vendor: claude-review v1 #1 + trial #10 r1-c2
anthropic + r1-c6 zhipu_glm.)

### Timeout (defense-in-depth)

`SMOKE_TIMEOUT_MS = 90_000` (90 seconds) is exported from `lib/smoke.ts` and
applied as the default per-provider timeout in `smokeFleet`. The provider's own
heartbeat dead-man switch (PR #28) is the primary mechanism catching stalled
dispatchers. The smoke timeout is a secondary defense against dispatchers that
loop continuously producing noise without stalling. (Fix B, cross-vendor:
claude-review v1 #2 + trial #10 r1-c4 google + r1-c7 zhipu_glm.)

### Pass criterion summary

A provider passes smoke if and only if:
1. The dispatcher does not throw.
2. The dispatcher returns within `timeoutMs`.
3. `evaluateSmokeOutput` returns `passed: true` — at least one valid JSONL
   finding with `severity_raw` and `title` fields.

## §4 Design — structural quorum

### Default policy

`lib/structural-quorum.ts:DEFAULT_STRUCTURAL_QUORUM`:

```json
{
  "required_lineages": ["anthropic", "openai", "google"],
  "eastern_min_count": 1
}
```

This encodes konsensu's identity claim: a valid trial requires the western
frontier triad (anthropic + openai + google) plus at least one eastern lineage
for cross-cultural signal. GitHub Copilot (`github_copilot`) is classified as
western lineage and does not satisfy the eastern requirement.

### Override file

`.konsensu/structural-quorum.json` in the repo root supersedes the default
when present and shape-valid. This enables A/B experimentation (e.g., testing
"duo + 2 east") without a code deploy.

### Shape validation

`loadStructuralQuorum` validates the parsed JSON before accepting an override:

1. `Array.isArray(parsed.required_lineages)` — must be an array.
2. `typeof parsed.eastern_min_count === "number"` — must be a number.

If either check fails, the function logs:
`[structural-quorum] shape validation failed: <reason> — falling back to default`
and returns `DEFAULT_STRUCTURAL_QUORUM`. (Fix C, cross-vendor: claude-review v1
#3 + trial #10 r1-c1 anthropic + r1-c3 google.)

Wrong-type overrides such as `{"required_lineages": "anthropic",
"eastern_min_count": "one"}` previously caused an opaque `TypeError` at
runtime; shape validation converts this to a recoverable warn+fallback.

### Quorum check algorithm

`checkStructuralQuorum(surviving_providers, policy)`:

1. Derive lineage for each surviving provider via `getLineage(p)`.
2. Collect present lineages into a Set.
3. Compute `missing_lineages = policy.required_lineages.filter(l => !present.has(l))`.
4. Count eastern survivors: providers whose lineage is in `EASTERN_LINEAGES`.
5. If `missing_lineages.length > 0`: fail with reason citing missing names.
6. If `eastern_count < eastern_min`: fail with reason citing counts.
7. Otherwise: pass.

## §5 Design — preflight orchestrator + integration step 0

### lib/preflight.ts

`preflightFleet(providers, promptDir, opts?)`:

1. Smoke all providers in parallel via `smokeFleet`.
2. Split into `surviving_providers` (passed smoke) and `excluded_providers`
   (failed smoke).
3. Load structural quorum policy via `loadStructuralQuorum(opts?.repoRoot)`.
4. Run `checkStructuralQuorum(surviving_providers, policy)`.
5. Return `PreflightResult`:
   - `passed`: boolean (smoke survivors satisfy quorum).
   - `surviving_providers`: `ProviderEntry[]`.
   - `excluded_providers`: `{provider, reason}[]`.
   - `quorum_check`: `QuorumCheckResult`.
   - `reason`: human-readable string when `passed=false`.

### consensus-review.ts — Step 0

Step 0 runs in `main()` before `parallelDispatch`, and is skipped in replay
mode and `--mock` mode (hermetic test runs do not need live providers).

Flow:

```
preflightFleet(providers, promptDir)
  → write runDir/preflight.json        ← Fix D (ADR 018 diagnostics-as-IP)
  → if !passed: log diagnostics, exit(1)
  → if passed: splice survivors into providers array
```

The `--skip-preflight` flag bypasses the gate for emergency manual runs. It
must not be used in automated CI workflows.

## §6 Adherence reporting

### preflight.json artifact

`runDir/preflight.json` is written before the pass/fail branch. The file
persists the full `PreflightResult` object serialized as indented JSON:

```json
{
  "passed": true,
  "surviving_providers": ["claude", "codex", "gemini", "openrouter:free_minimax"],
  "excluded_providers": [],
  "quorum_check": {
    "passed": true,
    "missing_lineages": [],
    "eastern_count": 1,
    "eastern_min": 1
  },
  "reason": null
}
```

When `passed=false`, the artifact captures the exact exclusion list and quorum
failure reason, making the run state reconstructable from artifacts alone
(ADR 018: diagnostics-as-IP). Before this fix, preflight failures were only
visible in console logs; post-run forensics required log capture.

Cross-vendor source: claude-review v1 #4 + trial #10 r1-c8 (inclusionai, framing
as "run artifacts should be complete even on abort paths").

### Artifact lifecycle

`preflight.json` lives in `runDir/` alongside `input-diff.patch`,
`metadata.json`, and `round-N/` directories. It is included in the standard
`runs/` artifact set and is git-ignored by the existing `.gitignore` rule
covering `runs/`.

## §7 Validation plan

### Acceptance criteria

**(a) Empty-output smoke gate**: given `tiny-bug.diff` and a mock dispatcher
returning empty output, `smokeProvider` must return `{ passed: false,
reason: "no_findings", findings_count: 0 }`. Verified by
`test/smoke.test.ts` — "passed=false, reason=no_findings, findings_count=0".

**(b) Smoke fleet timeout propagation**: `smokeFleet` called with
`timeoutMs=5` and `mockOpts.delayMs=50` must return results where every
provider has `passed=false, reason="timeout"`. Verified by
`test/smoke.test.ts` — "fleet timeout fires when delayMs exceeds timeoutMs".

**(c) Shape validation fallback**: `loadStructuralQuorum` given a JSON file
with `{"required_lineages": "anthropic", "eastern_min_count": "one"}` (valid
JSON, wrong types) must return `DEFAULT_STRUCTURAL_QUORUM` and emit exactly one
`console.warn` containing `"shape validation failed"`. Verified by
`test/structural-quorum.test.ts` — "falls back to default + console.warn when
required_lineages is wrong type".

**(d) Preflight verdict propagation**: `preflightFleet` given a provider set
where claude+codex fail smoke (prose fixture) and gemini+minimax pass — losing
both anthropic and openai lineages — must return `passed=false`. Verified by
`test/preflight.test.ts` — "2 providers fail smoke → excluded contains them,
survivors is the rest" (Fix E — now asserts `result.passed === false`).

**(e) preflight.json reconstructability**: a real run (not `--mock`) with
any outcome must produce `runDir/preflight.json`. File must be valid JSON
containing `passed`, `surviving_providers`, `excluded_providers`,
`quorum_check`, and `reason` keys. Manual acceptance via `cat
runs/<run-id>/preflight.json | bun -e "JSON.parse(await require('fs').promises
.readFile('/dev/stdin','utf8'))"` (or equivalent parse check).

**(f) SMOKE_TIMEOUT_MS export**: `import { SMOKE_TIMEOUT_MS } from
"lib/smoke.ts"` must resolve to exactly `90000`. Verified by
`test/smoke.test.ts` — "SMOKE_TIMEOUT_MS is exported and is 90000".

### Out-of-scope validation (deferred to trial #11)

- Real-provider smoke pass rate under `zero_cost` preset.
- Latency overhead of smoke round on trial wall-clock time.
- Actual `preflight.json` content for a live fleet (requires real provider
  dispatch).

## §8 Methodology note

This spec documents the implementation state of PR #32 after applying 6 fixes
from the unified triage of claude-review v1 and meta-konsensu trial #10. It is
not a pre-registered hypothesis document; all design decisions were made before
the spec was written. The spec serves as the retroactive design record for
cross-vendor critique alignment (future trial #11 can cite §7 acceptance
criteria directly).

ADR 020 (`docs/adr/020-fleet-preflight-and-structural-quorum.md`) is the
normative decision record. This spec document is the detailed design reference.
The two are complementary: ADR 020 records *why* (context + decision +
consequences); this spec records *what exactly* (contract, algorithm, artifact
schema, acceptance criteria). When they conflict, ADR 020 takes precedence on
the decision itself; this spec takes precedence on implementation detail.

Cross-vendor critique methodology applied: the 6 fixes in this PR had
cross-vendor convergence evidence from claude-review v1 (automated) and
meta-konsensu trial #10 (multi-lineage), confirmed by Opus triage review.
Single-vendor findings (Fix E) were included given low implementation risk and
high testability.

## §9 Revision log

| Version | Date | Changes |
|---|---|---|
| v1.0 | 2026-05-09 | Initial — documents PR #32 implementation state after 6-fix triage (claude-review v1 + trial #10). |
