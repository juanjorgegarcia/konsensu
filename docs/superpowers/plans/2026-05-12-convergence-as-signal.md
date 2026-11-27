# Convergence-as-Signal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the mechanical convergence-downgrade preprocessing rule with `annotateConvergenceMetadata`. Convergence count becomes evidence the arbiter weighs alongside reasoning, not a severity-mutating preprocessor.

**Architecture:** Delete `lib/convergence-downgrade.ts` + its test. Create `lib/convergence-metadata.ts` (pure, idempotent, attaches `convergence_strength: "high" | "medium" | "low"` band to each cluster derived from `distinct_lineages`). Rename `severity_consensus_pre_convergence` → `severity_legacy_demote` (deprecated, kept in schema for legacy corpus parsing). Update sticky comment to render `P1 (N/M lineages)` with `N = distinct_lineages` and `M = totalActiveLineages` cascaded from preflight survivors through a 4-layer plumbing (consensus-review → StickyCommentOpts → buildStickyComment → buildFindingsTable → formatSeverityCell). Update V2 arbiter prompt (`prompts/arbiter-v2.0.md`) to treat convergence as evidence, not as a verdict-shaping preprocessor.

**Tech Stack:** TypeScript (strict), Bun (`bun:test`), Markdown for prompts/docs, bash + sed + find for corpus rename.

**Spec reference:** `docs/specs/2026-05-12-convergence-as-signal-design.md` (v1.0, status=design).

**Branch:** `feat/spec-c-impl` (created from `main` at commit `c6a4d7e` or later).

**Halt conditions (for unattended execution):**
- Any `bun test` invocation produces an unexpected failure (a failure outside the expected TDD red-step) → stop, do not push, do not open PR.
- Any `bun run type-check` produces an unexpected TypeScript error → stop.
- Any commit step fails (e.g., pre-commit hook rejects) → stop.
- `gh pr create` step fails → leave branch pushed, surface error.

---

### Task 1: Type changes in `lib/types.ts`

**Files:**
- Modify: `lib/types.ts:11` (add `ConvergenceStrength` adjacent to `Severity`)
- Modify: `lib/types.ts:113-120` (rename field + add new required field)

- [ ] **Step 1: Add `ConvergenceStrength` type after `Severity`**

Open `lib/types.ts`. Line 11 currently reads:

```typescript
export type Severity = "P0" | "P1" | "P2" | "P3";
```

Insert a new line immediately after it (becomes line 12+):

```typescript
export type Severity = "P0" | "P1" | "P2" | "P3";
export type ConvergenceStrength = "high" | "medium" | "low";
```

- [ ] **Step 2: Add required `convergence_strength` field + rename legacy field in `AggregatedCluster`**

In the `AggregatedCluster` interface, locate the block (around line 110-120) that currently reads:

```typescript
  // Consensus severity
  severity_consensus: Severity;
  severity_distribution: Record<Severity, number>;

  /**
   * Original severity before convergence-downgrade rule fired (P0/P1
   * single-lineage clusters get downgraded one notch). Set ONLY when
   * downgrade was applied; absent on multi-lineage and pre-downgrade
   * clusters. Per ADR 018 (diagnostics-as-IP) the original is preserved
   * for telemetry / sticky-comment annotation; downgrade is idempotent
   * (only fires when this field is undefined).
   */
  severity_consensus_pre_convergence?: Severity;
```

Replace that entire block with:

```typescript
  // Consensus severity
  severity_consensus: Severity;
  severity_distribution: Record<Severity, number>;

  /**
   * Convergence strength band derived from `distinct_lineages`. Required
   * at prompt-build time — the V2 arbiter template renders this field
   * directly. Populated by `annotateConvergenceMetadata` on the live path;
   * legacy corpus deserializers default to "low" when the field is absent
   * (matches what would have been produced for `distinct_lineages === 1`).
   * See spec 2026-05-12-convergence-as-signal-design.md §4.3.
   */
  convergence_strength: ConvergenceStrength;

  /**
   * @deprecated 2026-05-12 — legacy field from the convergence-downgrade
   * rule (PR #34, superseded by the 2026-05-12 convergence-as-signal spec).
   * New code does NOT populate this field. Kept in schema for parsing
   * legacy corpus records and old telemetry without deserializer errors.
   */
  severity_legacy_demote?: Severity;
```

- [ ] **Step 3: Verify type-check still passes (will fail in many call sites — that's expected)**

Run:

```bash
bun run type-check 2>&1 | head -40
```

Expected: TypeScript errors. The required new field `convergence_strength` is not yet populated anywhere; legacy field references in other files still point to the old name. **DO NOT proceed if errors are unrelated to those two changes** — that means an unrelated drift. Investigate before continuing.

The errors should look like:
- `Property 'convergence_strength' is missing in type` (places that construct `AggregatedCluster` literals)
- `Property 'severity_consensus_pre_convergence' does not exist on type` (places that read the old name)

These are addressed by subsequent tasks. Do NOT commit yet — wait for Task 2 to make the rename compile.

---

### Task 2: New module `lib/convergence-metadata.ts` (TDD)

**Files:**
- Create: `test/convergence-metadata.test.ts`
- Create: `lib/convergence-metadata.ts`

- [ ] **Step 1: Write failing test file**

Create `test/convergence-metadata.test.ts` with the full content below. This mirrors the existing `test/convergence-downgrade.test.ts` factory pattern but updated for the new field surface and new behavior contract.

```typescript
import { describe, expect, test } from "bun:test";

import { annotateConvergenceMetadata } from "../lib/convergence-metadata.ts";
import type { AggregatedCluster } from "../lib/types.ts";

function makeCluster(overrides: Partial<AggregatedCluster>): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["f-0"],
    member_count: 1,
    distinct_lineages: 1,
    lineages_flagging: ["minimax"],
    has_western: false,
    has_eastern: true,
    multiplier_value: 1.0,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 1, P2: 0, P3: 0 },
    convergence_strength: "low",
    title: "test cluster",
    is_holistic: false,
    file_path: "src/x.ts",
    line: 10,
    category: "security",
    code_path_type: "other",
    evidence: "",
    explanation_consensus: "",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: "sha256:abc",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

describe("annotateConvergenceMetadata", () => {
  test("single-lineage P0 → severity preserved, convergence_strength=low", () => {
    const cluster = makeCluster({ distinct_lineages: 1, severity_consensus: "P0" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P0");
    expect(out!.convergence_strength).toBe("low");
  });

  test("single-lineage P1 → severity preserved, convergence_strength=low", () => {
    const cluster = makeCluster({ distinct_lineages: 1, severity_consensus: "P1" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P1");
    expect(out!.convergence_strength).toBe("low");
  });

  test("2-lineage P0 → severity preserved, convergence_strength=medium", () => {
    const cluster = makeCluster({ distinct_lineages: 2, severity_consensus: "P0" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P0");
    expect(out!.convergence_strength).toBe("medium");
  });

  test("3-lineage P0 → severity preserved, convergence_strength=high", () => {
    const cluster = makeCluster({ distinct_lineages: 3, severity_consensus: "P0" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P0");
    expect(out!.convergence_strength).toBe("high");
  });

  test("5-lineage P2 → severity preserved, convergence_strength=high", () => {
    const cluster = makeCluster({ distinct_lineages: 5, severity_consensus: "P2" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P2");
    expect(out!.convergence_strength).toBe("high");
  });

  test("idempotency: applying twice yields identical output", () => {
    const cluster = makeCluster({ distinct_lineages: 2, severity_consensus: "P1" });
    const once = annotateConvergenceMetadata([cluster]);
    const twice = annotateConvergenceMetadata(once);
    expect(twice).toEqual(once);
  });

  test("empty input → empty output", () => {
    expect(annotateConvergenceMetadata([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run failing test to confirm RED state**

Run:

```bash
bun test test/convergence-metadata.test.ts 2>&1 | tail -20
```

Expected: ALL 7 tests fail with "Cannot find module '../lib/convergence-metadata.ts'" (or similar resolution error). That confirms the test file is wired up but the implementation does not exist yet.

- [ ] **Step 3: Create the implementation file**

Create `lib/convergence-metadata.ts` with this exact content:

```typescript
/**
 * Convergence-as-signal — attaches a derived `convergence_strength` band
 * to each cluster based on `distinct_lineages`. Severity is NOT mutated.
 *
 * See spec docs/specs/2026-05-12-convergence-as-signal-design.md and
 * ADR 006 §Update 2026-05-12 for the principle: preprocessing layers
 * between providers and arbiter MUST produce evidence the arbiter
 * consumes; they MUST NOT make verdict-shaping decisions (severity
 * mutation, finding suppression).
 *
 * Replaces the deleted lib/convergence-downgrade.ts module from PR #34.
 *
 * Pure, synchronous, idempotent — running the function on its own output
 * produces an identical result.
 */
import type { AggregatedCluster, ConvergenceStrength } from "./types.ts";

function bandFor(distinctLineages: number): ConvergenceStrength {
  if (distinctLineages >= 3) return "high";
  if (distinctLineages === 2) return "medium";
  return "low";
}

export function annotateConvergenceMetadata(
  clusters: AggregatedCluster[],
): AggregatedCluster[] {
  return clusters.map((cluster) => ({
    ...cluster,
    convergence_strength: bandFor(cluster.distinct_lineages),
  }));
}
```

- [ ] **Step 4: Run tests — all should pass**

Run:

```bash
bun test test/convergence-metadata.test.ts 2>&1 | tail -20
```

Expected: `7 pass / 0 fail`. If anything else, stop and inspect.

- [ ] **Step 5: Commit Tasks 1 + 2 together**

Both tasks must commit together because Task 1's required-field change makes the existing call sites' literals fail type-check; Task 2 introduces the helper that populates the field. Stage and commit:

```bash
git add lib/types.ts lib/convergence-metadata.ts test/convergence-metadata.test.ts
git commit -m "$(cat <<'EOF'
feat(convergence): add convergence-metadata module + types

Introduces lib/convergence-metadata.ts with annotateConvergenceMetadata,
the replacement for the convergence-downgrade preprocessing rule
(PR #34, superseded by 2026-05-12 convergence-as-signal spec). The new
function attaches a convergence_strength band (high|medium|low) derived
from distinct_lineages without mutating severity — the arbiter weighs
the band alongside reasoning instead of consuming a pre-demoted severity.

Type changes in lib/types.ts:
- Add ConvergenceStrength type.
- Add required convergence_strength field on AggregatedCluster (required
  so the V2 arbiter template renders it without undefined-rendering).
- Rename severity_consensus_pre_convergence -> severity_legacy_demote
  (kept as deprecated optional field for legacy corpus parsing).

Call sites + sticky-comment + arbiter prompt + corpus rename land in
subsequent commits on this branch.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Update call site in `consensus-review.ts`

**Files:**
- Modify: `consensus-review.ts:62` (import swap)
- Modify: `consensus-review.ts:495-510` (hoist `totalActiveLineages` derivation)
- Modify: `consensus-review.ts:642-664` (replace call + replace observability log)

- [ ] **Step 1: Replace the import at line 62**

Current line 62:

```typescript
import { applyConvergenceDowngrade } from "./lib/convergence-downgrade.ts";
```

Replace with:

```typescript
import { annotateConvergenceMetadata } from "./lib/convergence-metadata.ts";
```

- [ ] **Step 2: Hoist `totalActiveLineages` derivation around the preflight block**

The preflight block currently starts at line 495 with:

```typescript
  // ── Step 0: Fleet preflight ──
  // Skip in replay mode (no live providers needed) and in --mock mode
  // (hermetic test runs use canned fixtures, not real LLM calls).
  if (!args.skipPreflight && !isReplayMode && !args.mockFixturePath) {
    const preflight = await preflightFleet(providers, promptDir);
```

The local `preflight` variable is block-scoped inside the guard. We need `totalActiveLineages` available later (passed to sticky-comment). The accessor is `getLineage` from `lib/lineage-region-map.ts` (already imported elsewhere in `consensus-review.ts`; verify the import exists at the top of the file).

First, verify the import is present:

```bash
grep -n "getLineage" consensus-review.ts | head -5
```

If `getLineage` is NOT already imported in `consensus-review.ts`, add it to the existing `lib/lineage-region-map.ts` import block at the top of the file. Otherwise, skip the import addition.

Then, modify the preflight block. The whole block currently looks like (lines 492-516 approximately):

```typescript
  // ── Step 0: Fleet preflight ──
  // Skip in replay mode (no live providers needed) and in --mock mode
  // (hermetic test runs use canned fixtures, not real LLM calls).
  if (!args.skipPreflight && !isReplayMode && !args.mockFixturePath) {
    const preflight = await preflightFleet(providers, promptDir);
    const preflightArtifactPath = join(runDir, "preflight.json");
    await writeFile(preflightArtifactPath, JSON.stringify(preflight, null, 2), "utf-8");
    if (!preflight.passed) {
      console.error("[preflight] fleet not ready:", preflight.reason);
      console.error("[preflight] missing:", preflight.quorum_check.missing_lineages);
      console.error(
        "[preflight] excluded:",
        preflight.excluded_providers.map((e) => `${e.provider}: ${e.reason}`).join(", "),
      );
      process.exit(1);
    }
    console.log(
      `[preflight] fleet ready: ${preflight.surviving_providers.length}/${providers.length} providers passed`,
    );
  }
```

Rewrite it to hoist `totalActiveLineages` and compute it both inside the preflight branch and in the fallback (skip/replay/mock) branch. After the change the block reads:

```typescript
  // ── Step 0: Fleet preflight ──
  // Skip in replay mode (no live providers needed) and in --mock mode
  // (hermetic test runs use canned fixtures, not real LLM calls).
  //
  // totalActiveLineages: cascaded to sticky-comment for the "(N/M lineages)"
  // rendering. On the preflight path, M = distinct lineages among surviving
  // providers. On the bypass paths (skip/replay/mock), M = distinct lineages
  // among configured providers (slightly overstates if any silently failed
  // mid-run — acceptable for off-default modes; see spec §5.1.1).
  let totalActiveLineages: number;
  if (!args.skipPreflight && !isReplayMode && !args.mockFixturePath) {
    const preflight = await preflightFleet(providers, promptDir);
    const preflightArtifactPath = join(runDir, "preflight.json");
    await writeFile(preflightArtifactPath, JSON.stringify(preflight, null, 2), "utf-8");
    if (!preflight.passed) {
      console.error("[preflight] fleet not ready:", preflight.reason);
      console.error("[preflight] missing:", preflight.quorum_check.missing_lineages);
      console.error(
        "[preflight] excluded:",
        preflight.excluded_providers.map((e) => `${e.provider}: ${e.reason}`).join(", "),
      );
      process.exit(1);
    }
    console.log(
      `[preflight] fleet ready: ${preflight.surviving_providers.length}/${providers.length} providers passed`,
    );
    totalActiveLineages = new Set(
      preflight.surviving_providers
        .map((p) => getLineage(p))
        .filter((l): l is string => l !== null),
    ).size;
  } else {
    totalActiveLineages = new Set(
      providers
        .map((p) => getLineage(p))
        .filter((l): l is string => l !== null),
    ).size;
  }
```

- [ ] **Step 3: Replace the `applyConvergenceDowngrade` block at lines 642-664**

Current block (the entire convergence-downgrade region from the comment line through the closing of the `if (downgradedCount > 0)` block):

```typescript
    // ── Convergence-downgrade rule (cross-vendor signal asymmetry) ──
    // Single-lineage P0/P1 clusters are demoted one notch with the original
    // severity preserved in `severity_consensus_pre_convergence` for the
    // sticky-comment annotation. Multi-lineage P0/P1 and P2/P3 pass through
    // unchanged. See lib/convergence-downgrade.ts.
    const downgradedClusters = applyConvergenceDowngrade(clusters);

    // ── Observability: log convergence-downgrade actions (per ADR 018 —
    //    diagnostics-as-IP, silent state changes must be auditable). The aggregate cluster count
    //    is unchanged by the downgrade, so absent this log the demotion is
    //    invisible in the round summary printed below. ──
    const downgradedCount = downgradedClusters.filter(
      (c) => c.severity_consensus_pre_convergence !== undefined,
    ).length;
    if (downgradedCount > 0) {
      const downgradedIds = downgradedClusters
        .filter((c) => c.severity_consensus_pre_convergence !== undefined)
        .map((c) => c.cluster_id)
        .join(", ");
      console.log(
        `  convergence-downgrade: ${downgradedCount} cluster(s) demoted (single-lineage P0/P1) — ids: ${downgradedIds}`,
      );
    }
```

Replace the entire block with:

```typescript
    // ── Convergence-as-signal annotation ──
    // Attaches a `convergence_strength` band derived from `distinct_lineages`
    // to each cluster. Severity is NOT mutated; the arbiter weighs the band
    // alongside reasoning. Replaces the deleted convergence-downgrade rule
    // (PR #34) per the 2026-05-12 convergence-as-signal spec.
    const annotatedClusters = annotateConvergenceMetadata(clusters);

    // ── Observability: log convergence-strength distribution (per ADR 018 —
    //    diagnostics-as-IP, structural state must be auditable). The
    //    aggregate cluster count is unchanged by annotation; this log
    //    surfaces the band distribution that the arbiter will weigh. ──
    {
      const high = annotatedClusters.filter((c) => c.convergence_strength === "high").length;
      const medium = annotatedClusters.filter((c) => c.convergence_strength === "medium").length;
      const low = annotatedClusters.filter((c) => c.convergence_strength === "low").length;
      console.log(
        `  convergence: ${high} high / ${medium} medium / ${low} low strength clusters`,
      );
    }
```

- [ ] **Step 4: Rename downstream reference variable**

Search the rest of `consensus-review.ts` for usages of `downgradedClusters` (the variable just renamed to `annotatedClusters`):

```bash
grep -n "downgradedClusters" consensus-review.ts
```

For every occurrence, replace `downgradedClusters` → `annotatedClusters`. There should be exactly the references that previously consumed the downgrade output (scoring, aggregated.jsonl write, evaluateLoop input). The semantic is identical — same `AggregatedCluster[]` passed through.

- [ ] **Step 5: Type-check should now compile**

Run:

```bash
bun run type-check 2>&1 | tail -20
```

Expected: zero errors (or only errors from files NOT YET TOUCHED in subsequent tasks — `lib/sticky-comment.ts` will still have stale references to `severity_consensus_pre_convergence`). If you see errors in any file other than `lib/sticky-comment.ts`, `lib/convergence-downgrade.ts`, `test/convergence-downgrade.test.ts`, or `prompts/*`, investigate before proceeding.

- [ ] **Step 6: Commit**

```bash
git add consensus-review.ts
git commit -m "$(cat <<'EOF'
refactor(consensus-review): swap applyConvergenceDowngrade for annotateConvergenceMetadata

Replaces the convergence-downgrade preprocessing call with the new
annotate-metadata call (lib/convergence-metadata.ts). The aggregator
no longer mutates severity; the arbiter consumes the convergence_strength
band as evidence. Observability log changed from "N cluster(s) demoted"
to "N high / M medium / K low strength clusters" — surfaces the
distribution the arbiter will weigh rather than a mutation count.

Hoists totalActiveLineages out of the preflight block (was block-scoped
to the `preflight` local). On preflight paths it counts distinct lineages
among surviving providers; on skip/replay/mock paths it falls back to
configured providers. Needed by lib/sticky-comment.ts (next commit) for
the "(N/M lineages)" rendering.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Sticky-comment changes in `lib/sticky-comment.ts`

**Files:**
- Modify: `lib/sticky-comment.ts:21` (add field to `StickyCommentOpts`)
- Modify: `lib/sticky-comment.ts:117` (`formatSeverityCell` signature + body)
- Modify: `lib/sticky-comment.ts:129` (`buildFindingsTable` signature + pass-through)
- Modify: `lib/sticky-comment.ts:203` (`buildStickyComment` signature + pass-through)
- Modify: `consensus-review.ts` (call-site update to pass `totalActiveLineages` in opts)
- Create: `test/sticky-comment.test.ts` (new test file — no pre-existing test for this module)

- [ ] **Step 1: Add `totalActiveLineages` to `StickyCommentOpts`**

In `lib/sticky-comment.ts`, locate the `StickyCommentOpts` interface (starts at line 21). Find a good insertion point — between `runDir` (current line ~46) and the dry-run boolean field that follows. Add this field with documentation:

```typescript
  /**
   * Total distinct lineages active in this run. Denominator for the
   * `(N/M lineages)` rendering in formatSeverityCell. Cascaded from
   * consensus-review.ts where it is derived from preflight survivors
   * (or configured providers on skip-preflight / replay / mock paths).
   * See spec 2026-05-12-convergence-as-signal-design.md §5.1.1.
   */
  totalActiveLineages: number;
```

Make sure the field is `: number` (required), not optional. The empty-fleet edge case (`totalActiveLineages === 0`) renders as `(N/0 lineages)` — acceptable degenerate output per spec §5.1.1.

- [ ] **Step 2: Rewrite `formatSeverityCell` (line 117 onward)**

The current `formatSeverityCell` body reads:

```typescript
function formatSeverityCell(c: AggregatedCluster): string {
  // (was demoted by applyConvergenceDowngrade, the original severity is
  // preserved in `severity_consensus_pre_convergence`. Surface that fact
  // in the rendered cell.)
  // [comments around lines 118-122]
  if (c.severity_consensus_pre_convergence !== undefined) {
    return `${c.severity_consensus} ↓ (was ${c.severity_consensus_pre_convergence}, single-lineage)`;
  }
  return c.severity_consensus;
}
```

Replace the entire function with the new signature and body:

```typescript
function formatSeverityCell(
  c: AggregatedCluster,
  totalActiveLineages: number,
): string {
  // Render severity with (N/M lineages) annotation. N = distinct lineages
  // that flagged this cluster (signal of cross-vendor convergence);
  // M = total active lineages in the run (denominator from preflight
  // survivors). The arbiter — not this rendering — decides what to do
  // with low convergence. See spec 2026-05-12-convergence-as-signal-design.md.
  return `${c.severity_consensus} (${c.distinct_lineages}/${totalActiveLineages} lineages)`;
}
```

- [ ] **Step 3: Thread the parameter through `buildFindingsTable` (line 129)**

Current `buildFindingsTable` signature:

```typescript
function buildFindingsTable(clusters: AggregatedCluster[]): string {
```

Replace with:

```typescript
function buildFindingsTable(
  clusters: AggregatedCluster[],
  totalActiveLineages: number,
): string {
```

In the body, the `formatSeverityCell(c)` call (line 139) must pass the new argument:

```typescript
        `| ${c.cluster_id} | ${formatSeverityCell(c, totalActiveLineages)} | ${formatLineageList(c)} | ${c.category} | ${formatLocation(c)} | ${c.title} |`,
```

- [ ] **Step 4: Thread the parameter through `buildStickyComment` (line 203)**

The `buildStickyComment` function reads from `opts: StickyCommentOpts` (already has the new field after Step 1). Find the call to `buildFindingsTable` on line 223 (or wherever it is post-edits):

```typescript
    buildFindingsTable(clusters),
```

Replace with:

```typescript
    buildFindingsTable(clusters, opts.totalActiveLineages),
```

- [ ] **Step 5: Update call sites in `consensus-review.ts` to pass `totalActiveLineages` in opts**

Search for all `buildStickyComment` and `postStickyComment` invocations in `consensus-review.ts`:

```bash
grep -n "buildStickyComment\|postStickyComment" consensus-review.ts
```

For every call site, add `totalActiveLineages,` to the opts object. The variable is already in scope after Task 3 Step 2 (hoisted at line ~495). Example transformation — if the call is:

```typescript
    await postStickyComment({
      prUrl,
      round,
      maxRounds,
      score,
      clusters: annotatedClusters.slice(0, 5),
      runDir,
      // ... other fields ...
    });
```

Make it:

```typescript
    await postStickyComment({
      prUrl,
      round,
      maxRounds,
      score,
      clusters: annotatedClusters.slice(0, 5),
      runDir,
      totalActiveLineages,
      // ... other fields ...
    });
```

Apply to every call.

- [ ] **Step 6: Write tests for the new sticky-comment behavior**

Create `test/sticky-comment.test.ts` (file does not exist yet):

```typescript
import { describe, expect, test } from "bun:test";

import { buildStickyComment } from "../lib/sticky-comment.ts";
import type { AggregatedCluster } from "../lib/types.ts";

function makeCluster(overrides: Partial<AggregatedCluster>): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["f-0"],
    member_count: 1,
    distinct_lineages: 1,
    lineages_flagging: ["minimax"],
    has_western: false,
    has_eastern: true,
    multiplier_value: 1.0,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 1, P2: 0, P3: 0 },
    convergence_strength: "low",
    title: "test cluster",
    is_holistic: false,
    file_path: "src/x.ts",
    line: 10,
    category: "security",
    code_path_type: "other",
    evidence: "",
    explanation_consensus: "",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: "sha256:abc",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

const BASE_OPTS = {
  prUrl: "https://github.com/example/repo/pull/1",
  round: 1,
  maxRounds: 3,
  score: {
    schema_version: "v1.0",
    base_score: { subtotal: 50, multiplier: 1.0, total: 50 },
    penalties: [],
    delta: { score_delta: null, reasoning: "round 1 — no prior" },
  } as any,
  runDir: "/tmp/run",
  dryRun: true as const,
};

describe("buildStickyComment — convergence rendering", () => {
  test("renders P1 with high convergence as 'P1 (5/10 lineages)'", () => {
    const cluster = makeCluster({
      distinct_lineages: 5,
      severity_consensus: "P1",
      convergence_strength: "high",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 10,
    });
    expect(out).toContain("P1 (5/10 lineages)");
  });

  test("renders P1 with low convergence as 'P1 (1/10 lineages)'", () => {
    const cluster = makeCluster({
      distinct_lineages: 1,
      severity_consensus: "P1",
      convergence_strength: "low",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 10,
    });
    expect(out).toContain("P1 (1/10 lineages)");
  });

  test("does NOT render the old '↓ (was P0, single-lineage)' annotation", () => {
    const cluster = makeCluster({
      distinct_lineages: 1,
      severity_consensus: "P1",
      convergence_strength: "low",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 10,
    });
    expect(out).not.toContain("↓");
    expect(out).not.toContain("single-lineage");
  });

  test("degenerate empty-fleet edge case renders (N/0 lineages)", () => {
    const cluster = makeCluster({
      distinct_lineages: 0,
      severity_consensus: "P2",
      convergence_strength: "low",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 0,
    });
    expect(out).toContain("P2 (0/0 lineages)");
  });
});
```

- [ ] **Step 7: Run tests**

```bash
bun test test/sticky-comment.test.ts 2>&1 | tail -20
```

Expected: `4 pass / 0 fail`. If anything fails, inspect — likely the `BASE_OPTS.score` shape is mismatched (recent score schema changes); fix the cast or the shape to match the current `ScoreJson` interface, do not loosen the test assertions.

- [ ] **Step 8: Type-check**

```bash
bun run type-check 2>&1 | tail -10
```

Expected: zero errors related to `lib/sticky-comment.ts` or `consensus-review.ts`. Remaining errors should only be in `lib/convergence-downgrade.ts` (still imports the renamed field name), to be deleted in Task 7.

- [ ] **Step 9: Commit**

```bash
git add lib/sticky-comment.ts test/sticky-comment.test.ts consensus-review.ts
git commit -m "$(cat <<'EOF'
refactor(sticky-comment): render (N/M lineages) instead of ↓ demotion arrow

Replaces the "P1 ↓ (was P0, single-lineage)" rendering with
"P1 (N/M lineages)" where N is distinct_lineages and M is the run's
total active lineages cascaded from preflight survivors. The new
rendering surfaces convergence strength as readable evidence rather
than as a mutation trace; matches the spec 2026-05-12 principle that
convergence is signal-for-the-arbiter, not action-by-preprocessing.

Plumbing change: totalActiveLineages added to StickyCommentOpts as a
required field, threaded through buildStickyComment -> buildFindingsTable
-> formatSeverityCell. Consensus-review.ts call sites updated to pass
the value (already in scope from the preflight hoist in the previous
commit).

Adds test/sticky-comment.test.ts (no pre-existing test for this module).
4 cases: high convergence, low convergence, absence of old ↓ rendering,
empty-fleet (N/0) degenerate case.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Update V2 arbiter prompt `prompts/arbiter-v2.0.md`

**Files:**
- Modify: `prompts/arbiter-v2.0.md`

- [ ] **Step 1: Remove obsolete convergence-downgrade references**

Line 26 currently reads (inside DELIBERATION STEPS step 1):

> If absent: verify FIX_DIFF (when present) touches a file consistent with the cluster's file_path. If no fix patch, note that the cluster was downgraded or dropped by structural rules (e.g., convergence-downgrade), not by a fix.

Replace with:

> If absent: verify FIX_DIFF (when present) touches a file consistent with the cluster's file_path. If no fix patch, note that the cluster was dropped by an upstream rule, not by a fix — inspect the round artifact if uncertain.

Line 30 currently reads (inside DELIBERATION STEPS step 2):

>    - Single-lineage clusters demoted by convergence-downgrade (see `severity_consensus_pre_convergence`) are lower signal — appropriate as advisory unless other evidence elevates them.

**Delete that line entirely** (the obsolete bullet about convergence-downgrade demotion).

- [ ] **Step 2: Inject the new convergence-as-evidence block**

Add a new top-level section between BEHAVIORAL RULES (currently lines 5-10) and VERDICT SELECTION RULES (line 12). Insert this block after the closing of BEHAVIORAL RULES, before the line "VERDICT SELECTION RULES:":

```
CONVERGENCE IS EVIDENCE, NOT VERDICT.

Each cluster carries:
  distinct_lineages: <count of independent lineages flagging the cluster>
  convergence_strength: high | medium | low

Treat this as signal:
- High convergence (3+ lineages) is evidence of robustness — multiple
  structurally diverse models independently caught it.
- Low convergence (1 lineage) is NOT automatically a downgrade. A
  reasoning-class model catching what others miss can be a true positive;
  shared training-data bias can produce false consensus.

Weigh reasoning content, not just count. Substantive reasoning carries
weight regardless of convergence. Boilerplate or vague reasoning is weak
regardless of convergence.
```

- [ ] **Step 3: Verify the prompt still has valid placeholders**

Grep to confirm `{{INPUT_DIFF}}`, `{{FIX_DIFF}}`, `{{ROUND_HISTORY_JSON}}`, `{{CLUSTERS_JSON}}` are all still present (they MUST be — `lib/arbiter.ts:184-198` does the substitution and would crash silently or render literal `{{X}}` to the model if any are missing):

```bash
grep -c "{{INPUT_DIFF}}\|{{FIX_DIFF}}\|{{ROUND_HISTORY_JSON}}\|{{CLUSTERS_JSON}}" prompts/arbiter-v2.0.md
```

Expected: `4` (one of each).

- [ ] **Step 4: Commit**

```bash
git add prompts/arbiter-v2.0.md
git commit -m "$(cat <<'EOF'
feat(prompts): teach V2 deliberator that convergence is evidence not verdict

Updates prompts/arbiter-v2.0.md per the 2026-05-12 convergence-as-signal
spec §5.2. Adds a top-level CONVERGENCE IS EVIDENCE block instructing
the deliberator to weigh reasoning content alongside convergence strength
rather than treating low-convergence as automatic downgrade.

Also drops two obsolete references: the line 26 mention of
"convergence-downgrade" as an example structural rule (rule is being
deleted in a subsequent commit) and the line 30 bullet about single-
lineage clusters demoted by convergence-downgrade (no such demotion
happens anymore).

Token budget for the new block: ~95 tokens. V1 prompt is legacy and
not updated (per ADR 021 + spec §5.1).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Corpus + local-runs field rename (sed migration)

**Files:**
- Modify (in-place, committed): every `corpus/deliberator-records/v1/seed/*.jsonl` containing the old field name
- Modify (in-place, local-only / gitignored): every `runs/*/aggregated.jsonl` containing the old field name

- [ ] **Step 1: Dry-run grep to count old occurrences in corpus**

```bash
grep -rln "severity_consensus_pre_convergence" corpus/deliberator-records/v1/seed/ 2>&1 | wc -l
```

Record the count. This is the expected number of files to be rewritten.

- [ ] **Step 2: Apply rename to corpus (this is the committed change)**

The `find -print0 | xargs -0` pattern is portable across shells without `shopt -s globstar`. The sed expression is a literal string rewrite — idempotent (running twice is a no-op since the new name does not match the old pattern).

```bash
find corpus/deliberator-records/v1/seed -name "*.jsonl" -print0 \
  | xargs -0 sed -i 's/severity_consensus_pre_convergence/severity_legacy_demote/g'
```

- [ ] **Step 3: Apply rename to local runs (gitignored — not committed)**

```bash
[ -d runs ] && find runs -name "aggregated.jsonl" -print0 \
  | xargs -0 -r sed -i 's/severity_consensus_pre_convergence/severity_legacy_demote/g' || echo "[runs] dir absent or empty — skipping local rename"
```

The `-r` flag on xargs makes it a no-op when find produces no input (instead of running sed with empty stdin and erroring). On systems where `xargs -r` is not supported (rare on Windows + Git Bash), the `[ -d runs ] &&` guard provides a fallback.

- [ ] **Step 4: Verify zero occurrences remain in corpus**

```bash
grep -rln "severity_consensus_pre_convergence" corpus/deliberator-records/v1/seed/ 2>&1 | wc -l
```

Expected: `0`. If non-zero, investigate which files were missed (likely permission/encoding issues).

- [ ] **Step 5: Commit corpus changes (runs/ is gitignored, no impact)**

```bash
git add corpus/deliberator-records/v1/seed/
git commit -m "$(cat <<'EOF'
chore(corpus): rename severity_consensus_pre_convergence -> severity_legacy_demote

Mechanical rename across the deliberator-records corpus to match the
type rename in lib/types.ts (2026-05-12 convergence-as-signal spec §5.3).
The old field name is preserved in the schema as a deprecated optional
field, so legacy parsers continue to deserialize — but new code does
not populate the field, and the canonical name in stored records
should match. Idempotent sed rename; safe to re-run.

Local-only runs/ directory (gitignored) renamed in parallel as part of
the implementation but is not part of this commit.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Delete the old convergence-downgrade module

**Files:**
- Delete: `lib/convergence-downgrade.ts`
- Delete: `test/convergence-downgrade.test.ts`

- [ ] **Step 1: Verify no remaining references**

```bash
grep -rn "applyConvergenceDowngrade\|convergence-downgrade\|severity_consensus_pre_convergence" --include="*.ts" --include="*.md" . 2>&1 | grep -v "^./docs/" | grep -v "^./node_modules/"
```

Expected: empty output (or only matches inside `lib/convergence-downgrade.ts` / `test/convergence-downgrade.test.ts` themselves, which are about to be deleted). Any other reference means the rename in earlier tasks missed a spot — fix it before deletion.

It is OK for `docs/` files to still reference the old names (history, ADRs, spec references). The grep filter `grep -v "^./docs/"` excludes those.

- [ ] **Step 2: Delete the files**

```bash
rm lib/convergence-downgrade.ts
rm test/convergence-downgrade.test.ts
```

- [ ] **Step 3: Run full test suite — should be green**

```bash
bun test 2>&1 | tail -20
```

Expected: all tests pass. Total count should be the previous total minus the 7 cases in `convergence-downgrade.test.ts` plus the 7 cases in `convergence-metadata.test.ts` plus the 4 cases in `sticky-comment.test.ts`. Net: +4 tests overall. If any test fails or the count is wrong, stop and investigate.

- [ ] **Step 4: Type-check — should be clean**

```bash
bun run type-check 2>&1 | tail -10
```

Expected: zero errors.

- [ ] **Step 5: Commit**

```bash
git add -A lib/convergence-downgrade.ts test/convergence-downgrade.test.ts
git commit -m "$(cat <<'EOF'
refactor: delete lib/convergence-downgrade.ts + its test

Removes the now-unused convergence-downgrade module. The architectural
slot is taken by lib/convergence-metadata.ts (introduced earlier on this
branch). All call sites, types, sticky-comment, V2 arbiter prompt, and
corpus records have been migrated to the new field surface.

Closes the supersession arc started by PR #66 (Spec C land) per the
2026-05-12 convergence-as-signal spec §4.1 (delete-and-recreate).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Doc updates — ADR 006 §Update + v1 spec amendment + STATE.md

**Files:**
- Modify: `docs/adr/006-trust-as-root-cause-framing.md` (append §Update block)
- Modify: `docs/specs/2026-05-01-consensus-review-v1-design.md` (add SUPERSEDED preamble + inline notes)
- Modify: `docs/STATE.md` (operational artifacts + maintenance index)

- [ ] **Step 1: Append §Update history block to ADR 006**

In `docs/adr/006-trust-as-root-cause-framing.md`, find the existing §Update headers (currently `### 2026-05-04 — Recall axis refinement` and `### 2026-05-10 — Reviewer-H1 AND-not-OR framing operationally validated by cross-vendor cohort`). Append a third block after the most recent one (line ~98+ — find the end of the 2026-05-10 block, then add):

```markdown
### 2026-05-12 — Convergence is signal, not action

Trigger: N=10 V1↔V2 batch (memory `project_v1_over_approval_pattern_2026_05_11`)
showed V1 over-approval — 9/9 PRs approved with confidence stuck at ~0.85 —
driven by the convergence-downgrade rule clearing the P0/P1 gate when
single-lineage findings were demoted to P2.

Pre-update state: convergence-downgrade rule (PR #34) ran as preprocessing
between aggregation and scoring, mutating severity.

Change scope: rule deleted. Replaced with `annotateConvergenceMetadata`
which attaches a `convergence_strength` band (high/medium/low) as evidence;
the arbiter weighs the band alongside reasoning content.

Why amendment, not supersede: ADR 006's dual-axis precision+recall framing
is preserved unchanged. What changed is one specific rule that violated the
joint-optimization discipline (precision gain at recall cost — exactly the
failure mode the §Trust-is-dual-axis section predicts). The principle itself
is reinforced.

Principle generalization: preprocessing layers between providers and arbiter
MUST produce evidence the arbiter consumes; they MUST NOT make verdict-
shaping decisions (severity mutation, finding suppression). This applies
forward to Spec B (devil-advocate round, brainstormed) and any future
preprocessing.

ADR 015 classification: [hybrid]. The principle is **[value]**
(methodological — verdict belongs at the arbiter). The expected recall
recovery is **[hypothesis]** (testable on the M4 corpus after implementation
— predicted: post-change PR halt rate on the N=10 set increases from 0/9 to
≥3/9; falsification if no recall recovery is measurable across N≥30 PRs).

Consequence of non-amendment: without this entry, the convergence-downgrade
rule remains in place, V1 continues to rubber-stamp, and the V2 default-flip
decision (STATE.md Open Gap #2) stays blocked on a noisy baseline.

Implementation: 2026-05-12 convergence-as-signal-design.md (spec) plus this
branch's implementation commits.
```

- [ ] **Step 2: Add SUPERSEDED preamble to v1 spec**

In `docs/specs/2026-05-01-consensus-review-v1-design.md`, immediately after the YAML frontmatter and the first `#` heading, insert this block:

```markdown
> **2026-05-12 amendment:** the convergence-downgrade rule referenced throughout
> this spec (PR #34) was **superseded** by
> [docs/specs/2026-05-12-convergence-as-signal-design.md](2026-05-12-convergence-as-signal-design.md).
> Severity is no longer mutated by preprocessing; convergence-as-signal is
> attached as evidence (`convergence_strength: high | medium | low`) for the
> arbiter to weigh. Subsection references below to "severity_consensus_pre_convergence"
> and "applyConvergenceDowngrade" are preserved for historical context but no
> longer reflect runtime behavior — see ADR 006 §Update 2026-05-12.
```

- [ ] **Step 3: Update `docs/STATE.md` — Operational artifacts**

Find the `## Operational artifacts` section in `docs/STATE.md` (around line 188). Add a new dated block at the top of that section:

```markdown
### 2026-05-12 (convergence-as-signal implementation)

- `lib/convergence-metadata.ts` + `test/convergence-metadata.test.ts` — new module replacing the deleted `lib/convergence-downgrade.ts` rule. Pure / synchronous / idempotent attachment of `convergence_strength` band derived from `distinct_lineages`.
- `lib/sticky-comment.ts` — formatSeverityCell now renders `(N/M lineages)` rather than `↓ (was P0, single-lineage)`. M is `totalActiveLineages` cascaded from preflight survivors via a new required field on `StickyCommentOpts`.
- `prompts/arbiter-v2.0.md` — V2 deliberator prompt updated to treat convergence as evidence (not as a verdict-shaping preprocessor). V1 prompt unchanged (legacy per ADR 021).
- `corpus/deliberator-records/v1/seed/*.jsonl` — field rename `severity_consensus_pre_convergence` → `severity_legacy_demote` applied in-place. Deprecated field preserved in schema for legacy parsing.
```

- [ ] **Step 4: Update `docs/STATE.md` — ADR index reference**

Find the ADR index section in `docs/STATE.md` (search for `006-trust-as-root-cause-framing` or `ADR 006`). Append the new §Update date to the existing entry. If the index shows ADR 006 as:

> ADR 006 (2026-05-04, 2026-05-10 amendments)

update it to:

> ADR 006 (2026-05-04, 2026-05-10, 2026-05-12 amendments)

If the index format is different, follow the local convention. The key is that the 2026-05-12 amendment appears alongside the existing two.

- [ ] **Step 5: Commit doc updates**

```bash
git add docs/adr/006-trust-as-root-cause-framing.md docs/specs/2026-05-01-consensus-review-v1-design.md docs/STATE.md
git commit -m "$(cat <<'EOF'
docs(spec): amend ADR 006 + v1 spec + STATE.md for convergence-as-signal

ADR 006 gets a 2026-05-12 §Update history block documenting the convergence-
downgrade supersession. The dual-axis precision+recall framing is preserved
unchanged; what changed is one specific rule that violated joint-optimization
discipline (precision gain at recall cost). Records the generalized principle:
preprocessing layers produce evidence, not verdicts.

consensus-review-v1 spec gets a SUPERSEDED preamble pointing to the 2026-05-12
spec; inline subsection references to "severity_consensus_pre_convergence" and
"applyConvergenceDowngrade" stay for historical context.

STATE.md gets a 2026-05-12 operational-artifacts block plus the ADR index
amendment-list update.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Final verification — full suite + smoke

- [ ] **Step 1: Full test suite**

```bash
bun test 2>&1 | tail -15
```

Expected: all tests pass. Count = previous-total - 7 (convergence-downgrade.test.ts removed) + 7 (convergence-metadata.test.ts added) + 4 (sticky-comment.test.ts added) = previous-total + 4.

- [ ] **Step 2: Type check**

```bash
bun run type-check 2>&1 | tail -10
```

Expected: zero errors.

- [ ] **Step 3: Grep for any remaining stale references**

```bash
grep -rn "applyConvergenceDowngrade\|severity_consensus_pre_convergence" --include="*.ts" --include="*.md" . 2>&1 | grep -v "^./docs/" | grep -v "^./node_modules/" | grep -v "^./.git/"
```

Expected: empty output. `docs/` is excluded — historical refs in ADRs/specs are allowed and intentional.

- [ ] **Step 4: Final overall git status check**

```bash
git status
git log --oneline main..HEAD
```

Expected: clean working tree, 7 commits ahead of main (Tasks 1+2 combined commit, then Tasks 3 through 8 each = 7 commits total).

---

### Task 10: Push branch and open PR

- [ ] **Step 1: Push branch to remote**

```bash
git push -u origin feat/spec-c-impl 2>&1
```

Expected: branch pushed, upstream tracking set.

- [ ] **Step 2: Open PR via gh CLI**

```bash
gh pr create --title "feat(convergence): convergence-as-signal — supersede convergence-downgrade rule" --body "$(cat <<'EOF'
## Summary

Implements the 2026-05-12 convergence-as-signal spec
([docs/specs/2026-05-12-convergence-as-signal-design.md](docs/specs/2026-05-12-convergence-as-signal-design.md)).
Replaces the mechanical convergence-downgrade preprocessing rule
(PR #34) with `annotateConvergenceMetadata` — convergence count
becomes evidence the arbiter weighs, severity is no longer mutated.

## Changes

- **New:** `lib/convergence-metadata.ts` — pure, idempotent annotation
  attaching `convergence_strength: "high" | "medium" | "low"` derived
  from `distinct_lineages`.
- **Deleted:** `lib/convergence-downgrade.ts` + its test.
- **Types:** added `ConvergenceStrength`; added required
  `convergence_strength` on `AggregatedCluster`; renamed
  `severity_consensus_pre_convergence` → `severity_legacy_demote`
  (deprecated, kept in schema for legacy corpus parsing).
- **Sticky comment:** `formatSeverityCell` renders `P1 (N/M lineages)`
  instead of `P1 ↓ (was P0, single-lineage)`. New required
  `totalActiveLineages` field on `StickyCommentOpts` cascaded from
  preflight survivors.
- **V2 arbiter prompt** (`prompts/arbiter-v2.0.md`): new CONVERGENCE IS
  EVIDENCE block instructing the deliberator to weigh reasoning
  content alongside convergence strength rather than treating low
  convergence as automatic downgrade.
- **Corpus rename:** `severity_consensus_pre_convergence` →
  `severity_legacy_demote` applied via `sed` across
  `corpus/deliberator-records/v1/seed/*.jsonl`.
- **Docs:** ADR 006 §Update 2026-05-12 + v1 spec SUPERSEDED preamble
  + STATE.md operational-artifacts entry.

## Expected behavior change

PRs that previously cleared the P0/P1 gate due to single-lineage
findings being demoted to P2 will now halt and escalate. The N=10
batch baseline (`project_v1_over_approval_pattern_2026_05_11`,
9/9 approved) is the immediate validation surface. Spec §7.1
falsifier predicts post-change halt rate ≥3/9; falsification if
no recall recovery is measurable across N≥30 PRs.

## Test plan

- [x] `bun test` — all green
- [x] `bun run type-check` — clean
- [x] New tests added: 7 in `test/convergence-metadata.test.ts`,
      4 in `test/sticky-comment.test.ts`
- [ ] Out-of-scope: re-run the N=10 batch with this branch to produce
      post-change comparison data (tracked separately per spec §8).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)" --base main --head feat/spec-c-impl 2>&1
```

- [ ] **Step 3: Capture PR URL**

The `gh pr create` invocation prints the URL on success. Record it in the routine's exit log.

---

## Self-review checklist (already applied during plan authoring)

1. **Spec coverage:** every section of `docs/specs/2026-05-12-convergence-as-signal-design.md` has a corresponding task:
   - §4.1 delete-and-recreate → Task 7
   - §4.2 module shape → Task 2
   - §4.3 type changes → Task 1
   - §4.4 severity untouched → enforced by Task 2 tests
   - §5.1 files-changed table → Tasks 1, 2, 3, 4, 5, 6, 7
   - §5.1.1 totalActiveLineages derivation → Task 3 Step 2 + Task 4
   - §5.2 arbiter prompt change → Task 5
   - §5.3 corpus rename → Task 6
   - §6.1 new test contract → Task 2 Step 1
   - §6.2 loop-control regression → Task 9 Step 1 (smoke fixture deferred to follow-up; spec §6.2 says "add fixture" — left as out-of-scope follow-up per spec §8 "Re-run the N=10 batch")
   - §6.3 sticky-comment rendering tests → Task 4 Step 6
   - §7.1 ADR 006 §Update → Task 8 Step 1
   - §7.2 v1 spec §3.3 amendment → Task 8 Step 2 (note: the spec §7.2 said §3.3 but the actual convergence-downgrade references are in §6/§7 of v1; this plan adds a top-level preamble instead of an inline §3.3 block — captures the spec intent more accurately given the actual file structure)
   - §7.3 STATE.md update → Task 8 Steps 3-4

2. **Placeholder scan:** no `TODO`, `TBD`, `fill in details`, or "add appropriate X" sections. Every step has either exact code or an exact command + expected output.

3. **Type consistency:** `convergence_strength`, `ConvergenceStrength`, `severity_legacy_demote`, `totalActiveLineages`, `annotateConvergenceMetadata`, `bandFor`, `annotatedClusters` are used identically across all tasks where they appear.

## Out-of-scope (per spec §8)

- N=10 batch re-run with this branch — tracked separately.
- Threshold tuning (high/medium/low band boundaries) — v1 picks 3/2/1 by intuition.
- Per-modality convergence calibration — defer to Spec A (modality routing).
- Devil-advocate round — Spec B.
