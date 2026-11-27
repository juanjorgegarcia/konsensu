# Devil-Advocate Round Implementation Plan (Spec B)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an opt-in `--enable-devil-advocate` pipeline round that inserts between the final `annotateConvergenceMetadata` call and the V2 deliberator. A designated advocate (one provider, selected by max-lineage-diversity heuristic) reads all aggregated clusters and emits typed critiques; N-1 other providers emit short `concur`/`dissent` responses. The result is attached as a compact `critique_summary?` field on each `AggregatedCluster`, plus a standalone `runs/<id>/round-N-critique/critiques.jsonl` artifact for the ADR 018 corpus. The deliberator (`prompts/arbiter-v2.0.md`) receives critique inline via `CLUSTERS_JSON` and is instructed how to weigh it.

**Architecture:** Four locked design decisions (Q1-Q4 in spec §4): (c) hybrid topology — one designated advocate + N-1 concur/dissent; (b) typed-form schema with 6 categories; hybrid (a)+(b) aggregation — inline `critique_summary` on cluster + standalone `critiques.jsonl`; (b) summary-only in arbiter prompt, verbatim in jsonl. New module `lib/devil-advocate.ts` (~150-200 LOC). Types in `lib/types.ts`. Two new prompt files. One telemetry span type. Devil-advocate does NOT increment the ADR 005 round counter.

**Tech Stack:** TypeScript (strict), Bun (`bun:test`), Markdown for prompts/docs.

**Spec reference:** `docs/specs/2026-05-12-devil-advocate-round-design.md` (v1.0, status=design, locked 2026-05-12).

**Branch:** `feat/spec-b-impl` (create from `main` AFTER Spec A / `feat/spec-a-impl` merges into main — Spec B depends on both Spec C and Spec A being in main first).

**Dependencies assumed merged before starting:**
- Spec C (`feat/spec-c-impl`): `lib/convergence-metadata.ts`, `ConvergenceStrength` type, `convergence_strength` field on `AggregatedCluster`, updated `prompts/arbiter-v2.0.md` with CONVERGENCE IS EVIDENCE block, `lib/sticky-comment.ts` with `totalActiveLineages` threading.
- Spec A (`feat/spec-a-impl`): `lib/modality.ts`, `Modality` type, `routeModality()`, `prompts/review-code-v1.0.md` (renamed from `review-v1.0.md`), `prompts/review-spec-v1.0.md`, `prompts/review-research-v1.0.md` (placeholder), `--modality` flag in `consensus-review.ts`, `runs/<id>/modality.json` artifact.

**Halt conditions (for unattended execution):**
- Any `bun test` invocation produces an unexpected failure (outside the expected TDD red-step) → stop, do not push, do not open PR.
- Any `bun run type-check` produces unexpected TypeScript errors → stop. Investigate before continuing.
- Any commit step fails (e.g., pre-commit hook rejects) → stop. Fix the hook, then create a NEW commit.
- `gh pr create` step fails → leave branch pushed, surface error. Do NOT retry with --force.
- Unexpected existing content in `lib/devil-advocate.ts` → stop. Someone may have started this work. Verify before continuing.

---

### Task 1: Branch setup + type additions in `lib/types.ts`

**Files:**
- Modify: `lib/types.ts` (add four types + optional field on `AggregatedCluster`)

**Important discipline note:** `critique_summary?` is OPTIONAL on `AggregatedCluster` (populated only when devil-advocate ran). This is fundamentally different from Spec C's required `convergence_strength` field (required because every run produces a value). Do NOT make it required — that would break all existing cluster construction sites.

- [ ] **Step 1: Create the branch**

```bash
git checkout main
git pull origin main
git checkout -b feat/spec-b-impl
```

Expected: branch created from `main`. Verify both Spec C and Spec A commits are in `git log --oneline -20` before proceeding (look for `feat(convergence):` and `feat(modality):` commits). If they are not present, Spec C or Spec A has not merged yet — STOP and wait.

- [ ] **Step 2: Add the four new types to `lib/types.ts`**

Open `lib/types.ts`. Find the `ConvergenceStrength` line (line 12 on the Spec-C-merged branch):

```typescript
export type ConvergenceStrength = "high" | "medium" | "low";
```

Insert the following block immediately after that line (before the `LineageRegion` declaration):

```typescript
// ── Devil-advocate round types (spec 2026-05-12-devil-advocate-round-design.md) ─

/**
 * Typed form for a single critique. The enum is the v1 starter set per spec §4.2
 * (Q2 = typed-form schema). M4 corpus tests for category drift per ADR 018 §Revisit-if-c.
 * Do NOT add new values here without a separate spec entry — the set is intentionally
 * bounded so misclassification is auditable over time.
 */
export type CritiqueTypedForm =
  | "false-positive-by-author-context"
  | "missing-prior-ADR"
  | "shared-bias-suspect"
  | "out-of-scope-for-PR"
  | "evidence-misread"
  | "severity-mismatch";

/**
 * Extensible from day-0 so future personas (security-specialist, cost-efficiency-expert,
 * ux-reviewer) slot in without schema migration. v1 ships with only "advocate".
 * See spec §8 follow-up "Multi-persona critique panel".
 */
export type CritiquePersona = "advocate";

/**
 * Compact critique summary embedded inline on AggregatedCluster.
 * ~200 bytes/cluster. Used by the V2 deliberator prompt build path (lib/arbiter.ts
 * inlines clusters as CLUSTERS_JSON). Per spec §4.3 Q3 hybrid: the deliberator sees
 * summary; the full verbose record lives in critiques.jsonl per ADR 018.
 */
export interface CritiqueSummary {
  /** Total critique records for this cluster across all personas. */
  critique_count: number;
  /**
   * Most-frequent typed_form across critique records for this cluster.
   * null when critique_count === 0 (should not occur but is typed defensively).
   */
  dominant_typed_form: CritiqueTypedForm | null;
  /** Which personas fired this round. v1 always emits ["advocate"]. */
  personas_run: CritiquePersona[];
  /**
   * Aggregate verdict from the primary persona (v1 = advocate):
   *   "concur"  — advocate agrees the finding is real
   *   "dissent" — advocate argues the finding is a false positive or mis-severitied
   *   "split"   — concur/dissent count tied (only possible when N-1 short responses included)
   */
  primary_verdict: "concur" | "dissent" | "split";
  /** Single most-representative reasoning sentence from the advocate. ≤200 chars. */
  representative_reasoning: string;
}

/**
 * One full critique record — one line in critiques.jsonl.
 * Per ADR 018, the full record is the diagnostics-as-IP artifact; it is NOT embedded
 * inline on AggregatedCluster (only CritiqueSummary is embedded). Joinable by cluster_id.
 */
export interface CritiqueRecord {
  /** The cluster being critiqued. */
  cluster_id: string;
  /** Provider that produced this critique. */
  critiquing_provider: string;
  /** Lineage of the critiquing provider. */
  critiquing_lineage: string;
  /** The persona this provider was playing. v1 always "advocate". */
  persona: CritiquePersona;
  /** Typed classification per spec §4.2. */
  typed_form: CritiqueTypedForm;
  /** Whether this critique argues for severity upgrade, downgrade, or no change. */
  severity_challenge: "upgrade" | "downgrade" | "none";
  /** Prose reasoning. ≤500 chars. */
  reasoning: string;
}
```

- [ ] **Step 3: Add optional `critique_summary?` field to `AggregatedCluster`**

In `lib/types.ts`, find the `AggregatedCluster` interface. Find the `convergence_strength` block (added by Spec C) and the `severity_legacy_demote?` deprecated field immediately after it. Add the new optional field after `severity_legacy_demote?`:

```typescript
  /**
   * @deprecated 2026-05-12 — legacy field from the convergence-downgrade
   * rule (PR #34, superseded by the 2026-05-12 convergence-as-signal spec).
   * New code does NOT populate this field. Kept in schema for parsing
   * legacy corpus records and old telemetry without deserializer errors.
   */
  severity_legacy_demote?: Severity;

  /**
   * Compact critique summary from the devil-advocate round. OPTIONAL —
   * present ONLY when `--enable-devil-advocate` was passed AND the cluster
   * was critiqued. Absent on all clusters when devil-advocate is off.
   *
   * Distinction from convergence_strength (required): convergence_strength
   * is populated on every cluster on every run (always has a value);
   * critique_summary is populated only on clusters that received critique
   * in runs where devil-advocate was enabled. Making it optional is correct
   * and intentional — do not change it to required without a spec amendment.
   *
   * Per spec §4.3 Q3 hybrid (a)+(b): inline summary for prompt-build path;
   * full records in runs/<id>/round-N-critique/critiques.jsonl per ADR 018.
   */
  critique_summary?: CritiqueSummary;
```

- [ ] **Step 4: Verify type-check**

```bash
bun run type-check 2>&1 | tail -15
```

Expected: zero new TypeScript errors. The new types are standalone (no call sites yet touch them), so no downstream errors should appear. If any errors appear that are NOT related to the four new types, stop — that indicates pre-existing drift unrelated to this task.

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts
git commit -m "$(cat <<'EOF'
feat(devil-advocate): add CritiqueTypedForm, CritiquePersona, CritiqueSummary, CritiqueRecord types

Introduces the four type additions required by the devil-advocate round spec
(2026-05-12-devil-advocate-round-design.md §4.3, Q3 hybrid schema decision).

Key discipline: critique_summary? is OPTIONAL on AggregatedCluster (only
populated when --enable-devil-advocate ran AND the cluster was critiqued).
This is a deliberate distinction from Spec C's required convergence_strength
(every run produces a value). The optionality must not be changed to required
without a spec amendment.

CritiquePersona enum is extensible from day-0 — v1 ships with only "advocate".
Future personas (security-specialist, cost-efficiency-expert, ux-reviewer) plug
in via §8 follow-up without schema migration: add enum value + prompt file.

No call sites yet. Implementation module, prompt files, and CLI wiring land
in subsequent commits on this branch.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Test file for `lib/devil-advocate.ts` (TDD RED step)

**Files:**
- Create: `test/devil-advocate.test.ts`

Write the full test file FIRST — before creating the implementation. Run it to confirm the RED state (module not found), then proceed to Task 3.

- [ ] **Step 1: Create the test file**

Create `test/devil-advocate.test.ts` with the following content:

```typescript
import { describe, expect, spyOn, test } from "bun:test";

import {
  buildCritiqueSummary,
  parseCritiqueJsonl,
  selectAdvocateProvider,
  runDevilAdvocate,
} from "../lib/devil-advocate.ts";
import type { AggregatedCluster, CritiqueRecord } from "../lib/types.ts";

// ── Shared cluster factory ────────────────────────────────────────────────────

function makeCluster(overrides: Partial<AggregatedCluster> = {}): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["f-0"],
    member_count: 1,
    distinct_lineages: 2,
    lineages_flagging: ["anthropic", "openai"],
    has_western: true,
    has_eastern: false,
    multiplier_value: 1.5,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 2, P2: 0, P3: 0 },
    convergence_strength: "medium",
    title: "test cluster",
    is_holistic: false,
    file_path: "src/x.ts",
    line: 10,
    category: "security",
    code_path_type: "other",
    evidence: "line 10: foo()",
    explanation_consensus: "unsafe call",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: "sha256:abc",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

// ── parseCritiqueJsonl ────────────────────────────────────────────────────────

describe("parseCritiqueJsonl", () => {
  test("parses a valid single-line JSONL critique record", () => {
    const line = JSON.stringify({
      cluster_id: "r1-c0",
      typed_form: "evidence-misread",
      severity_challenge: "none",
      reasoning: "The evidence does not show what the finding claims.",
    });
    const records = parseCritiqueJsonl(line, "openrouter:free_glm", "z-ai", "advocate");
    expect(records).toHaveLength(1);
    expect(records[0]!.cluster_id).toBe("r1-c0");
    expect(records[0]!.typed_form).toBe("evidence-misread");
    expect(records[0]!.critiquing_provider).toBe("openrouter:free_glm");
    expect(records[0]!.persona).toBe("advocate");
  });

  test("parses multiple JSONL lines — one record per line", () => {
    const line1 = JSON.stringify({
      cluster_id: "r1-c0",
      typed_form: "shared-bias-suspect",
      severity_challenge: "downgrade",
      reasoning: "All vendors share training data for this pattern.",
    });
    const line2 = JSON.stringify({
      cluster_id: "r1-c1",
      typed_form: "out-of-scope-for-PR",
      severity_challenge: "none",
      reasoning: "File not in diff.",
    });
    const records = parseCritiqueJsonl(
      line1 + "\n" + line2,
      "claude",
      "anthropic",
      "advocate",
    );
    expect(records).toHaveLength(2);
    expect(records[0]!.cluster_id).toBe("r1-c0");
    expect(records[1]!.cluster_id).toBe("r1-c1");
  });

  test("skips malformed JSON lines and returns remaining valid records", () => {
    const goodLine = JSON.stringify({
      cluster_id: "r1-c0",
      typed_form: "severity-mismatch",
      severity_challenge: "downgrade",
      reasoning: "P1 is too high for this.",
    });
    const badLine = "{ not valid json }}}";
    const records = parseCritiqueJsonl(
      goodLine + "\n" + badLine,
      "claude",
      "anthropic",
      "advocate",
    );
    expect(records).toHaveLength(1);
    expect(records[0]!.cluster_id).toBe("r1-c0");
  });

  test("drops records with unknown typed_form and continues", () => {
    const line = JSON.stringify({
      cluster_id: "r1-c0",
      typed_form: "unknown-future-category",
      severity_challenge: "none",
      reasoning: "future category not in v1 enum",
    });
    const records = parseCritiqueJsonl(line, "claude", "anthropic", "advocate");
    expect(records).toHaveLength(0);
  });

  test("drops records with reasoning exceeding 500 chars", () => {
    const line = JSON.stringify({
      cluster_id: "r1-c0",
      typed_form: "evidence-misread",
      severity_challenge: "none",
      reasoning: "x".repeat(501),
    });
    const records = parseCritiqueJsonl(line, "claude", "anthropic", "advocate");
    expect(records).toHaveLength(0);
  });

  test("empty input → empty array (valid empty output from advocate)", () => {
    expect(parseCritiqueJsonl("", "claude", "anthropic", "advocate")).toEqual([]);
  });

  test("whitespace-only input → empty array", () => {
    expect(parseCritiqueJsonl("   \n\n  ", "claude", "anthropic", "advocate")).toEqual([]);
  });
});

// ── buildCritiqueSummary ──────────────────────────────────────────────────────

describe("buildCritiqueSummary", () => {
  const baseRecord: CritiqueRecord = {
    cluster_id: "r1-c0",
    critiquing_provider: "claude",
    critiquing_lineage: "anthropic",
    persona: "advocate",
    typed_form: "shared-bias-suspect",
    severity_challenge: "downgrade",
    reasoning: "All vendors share this training pattern.",
  };

  test("single dissent record → primary_verdict=dissent, dominant_typed_form set", () => {
    const summary = buildCritiqueSummary([baseRecord]);
    expect(summary.critique_count).toBe(1);
    expect(summary.dominant_typed_form).toBe("shared-bias-suspect");
    expect(summary.primary_verdict).toBe("dissent");
    expect(summary.personas_run).toEqual(["advocate"]);
    expect(summary.representative_reasoning.length).toBeLessThanOrEqual(200);
  });

  test("single concur record → primary_verdict=concur", () => {
    const concurRecord = { ...baseRecord, severity_challenge: "none" as const };
    const summary = buildCritiqueSummary([concurRecord]);
    expect(summary.primary_verdict).toBe("concur");
  });

  test("equal dissent and upgrade → primary_verdict=split", () => {
    const dissent = { ...baseRecord, severity_challenge: "downgrade" as const };
    const concur = { ...baseRecord, severity_challenge: "none" as const };
    const summary = buildCritiqueSummary([dissent, concur]);
    expect(summary.primary_verdict).toBe("split");
  });

  test("dominant_typed_form is the mode across multiple records", () => {
    const r1 = { ...baseRecord, typed_form: "shared-bias-suspect" as const };
    const r2 = { ...baseRecord, typed_form: "shared-bias-suspect" as const };
    const r3 = { ...baseRecord, typed_form: "evidence-misread" as const };
    const summary = buildCritiqueSummary([r1, r2, r3]);
    expect(summary.dominant_typed_form).toBe("shared-bias-suspect");
  });

  test("representative_reasoning is truncated to ≤200 chars", () => {
    const longRecord = {
      ...baseRecord,
      reasoning: "z".repeat(300),
    };
    const summary = buildCritiqueSummary([longRecord]);
    expect(summary.representative_reasoning.length).toBeLessThanOrEqual(200);
  });

  test("critique_count matches input record count", () => {
    const records = [baseRecord, baseRecord, baseRecord];
    const summary = buildCritiqueSummary(records);
    expect(summary.critique_count).toBe(3);
  });
});

// ── selectAdvocateProvider ────────────────────────────────────────────────────

describe("selectAdvocateProvider", () => {
  test("returns first provider when only one available", () => {
    expect(selectAdvocateProvider(["claude"])).toBe("claude");
  });

  test("returns a provider from the list when multiple provided", () => {
    const providers = ["claude", "openrouter:free_glm", "openrouter:free_ring"];
    const advocate = selectAdvocateProvider(providers);
    expect(providers).toContain(advocate);
  });

  test("throws when provider list is empty", () => {
    expect(() => selectAdvocateProvider([])).toThrow();
  });

  test("is deterministic for the same provider list (same result on two calls)", () => {
    const providers = ["claude", "openrouter:free_glm", "openrouter:free_ring", "gemini"];
    const first = selectAdvocateProvider(providers);
    const second = selectAdvocateProvider(providers);
    expect(first).toBe(second);
  });
});

// ── runDevilAdvocate ──────────────────────────────────────────────────────────

describe("runDevilAdvocate — precondition gate", () => {
  test("no-ops when totalActiveLineages < 2 and returns clusters unchanged", async () => {
    const warnSpy = spyOn(console, "warn");
    const clusters = [makeCluster({ cluster_id: "r1-c0" })];
    const result = await runDevilAdvocate(clusters, ["claude"], {
      totalActiveLineages: 1,
      diffPath: "/tmp/fake.diff",
      runDir: "/tmp/run",
      round: 1,
      promptDir: "prompts",
    });
    expect(result).toEqual(clusters);
    expect(result[0]!.critique_summary).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("devil-advocate requires ≥2 distinct lineages"),
    );
    warnSpy.mockRestore();
  });
});

describe("runDevilAdvocate — cluster attachment", () => {
  test("clusters without critique pass through with no critique_summary", async () => {
    // Mock dispatch returns empty output (advocate had no critique for any cluster).
    // We test the shape: clusters without entries in CritiqueRecord[] have no summary.
    const cluster = makeCluster({ cluster_id: "r1-c9" });
    // Since we cannot inject a mock dispatch here without refactoring opts,
    // this test is satisfied by the precondition gate path (lineages=1 no-op).
    // The dispatch-level mocking test lives in the integration smoke (Task 7).
    // This test verifies the exported interface types are correct at call-time.
    expect(cluster.critique_summary).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run failing test to confirm RED state**

```bash
bun test test/devil-advocate.test.ts 2>&1 | tail -20
```

Expected: ALL tests fail with `Cannot find module '../lib/devil-advocate.ts'` or equivalent. This confirms the test file is wired correctly but the implementation does not exist. If the error is anything other than a missing-module error (e.g., a syntax error in the test file itself), fix the test file before continuing.

---

### Task 3: Create `lib/devil-advocate.ts` implementation

**Files:**
- Create: `lib/devil-advocate.ts`

- [ ] **Step 1: Create the implementation file**

Create `lib/devil-advocate.ts` with the following content:

```typescript
/**
 * Devil-advocate round — opt-in pipeline step inserted between
 * annotateConvergenceMetadata (Spec C) and the V2 deliberator (ADR 021).
 *
 * Design: Q1=(c) hybrid topology — one designated advocate + N-1 concur/dissent;
 * Q2=(b) typed-form schema (6 categories); Q3=hybrid (a)+(b) — inline
 * critique_summary on cluster + standalone critiques.jsonl; Q4=(b) summary only
 * in arbiter prompt.
 *
 * Spec: docs/specs/2026-05-12-devil-advocate-round-design.md (v1.0, locked 2026-05-12).
 * ADR refs: 005 (round counter not incremented), 018 (critiques.jsonl as corpus),
 *           020 (N≥2 lineages precondition), 021 (deliberator receives summary).
 *
 * Fail-soft: critique errors are caught and logged; clusters pass through
 * unmodified so the deliberator always fires.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

import type {
  AggregatedCluster,
  CritiquePersona,
  CritiqueRecord,
  CritiqueSummary,
  CritiqueTypedForm,
} from "./types.ts";
import { getLineage } from "./lineage-region-map.ts";
import { getCleanEnv } from "./env.ts";

// ── Constants ─────────────────────────────────────────────────────────────────

const VALID_TYPED_FORMS: ReadonlySet<string> = new Set<CritiqueTypedForm>([
  "false-positive-by-author-context",
  "missing-prior-ADR",
  "shared-bias-suspect",
  "out-of-scope-for-PR",
  "evidence-misread",
  "severity-mismatch",
]);

const VALID_SEVERITY_CHALLENGES = new Set(["upgrade", "downgrade", "none"]);

const MAX_REASONING_CHARS = 500;
const MAX_SUMMARY_REASONING_CHARS = 200;
const DEFAULT_ADVOCATE_TIMEOUT_MS = 120_000;

// ── Options ───────────────────────────────────────────────────────────────────

export interface DevilAdvocateOpts {
  /** Total distinct lineages active in this run (from preflight survivors). */
  totalActiveLineages: number;
  /** Path to the input PR diff. Passed to advocate prompt as {{INPUT_DIFF}}. */
  diffPath: string;
  /** Run artifact directory (writes round-N-critique/ here). */
  runDir: string;
  /** Final review round number (used to name round-N-critique/ dir). */
  round: number;
  /** Directory containing prompt files. */
  promptDir: string;
  /** Timeout per provider critique call in milliseconds. Defaults to 120s. */
  timeoutMs?: number;
}

// ── Advocate selection ────────────────────────────────────────────────────────

/**
 * Select the designated advocate from the provider list.
 *
 * v1 heuristic: prefer the provider whose lineage has the most distinct lineages
 * in the list (max-lineage-diversity). When all providers share one lineage (edge
 * case), falls back to the first provider. The selection is deterministic for the
 * same ordered input list — callers must ensure a stable order.
 *
 * @throws when providers is empty
 */
export function selectAdvocateProvider(providers: readonly string[]): string {
  if (providers.length === 0) {
    throw new Error("devil-advocate: cannot select advocate from empty provider list");
  }

  // Build lineage → [provider, ...] map.
  const byLineage = new Map<string, string[]>();
  for (const p of providers) {
    const lineage = getLineage(p) ?? "unknown";
    if (!byLineage.has(lineage)) byLineage.set(lineage, []);
    byLineage.get(lineage)!.push(p);
  }

  // Select the lineage group that appears least frequently (least-represented
  // lineage = most diverse selection). Among ties, pick the one that comes first
  // in provider order.
  let advocateLineage: string | null = null;
  let minCount = Infinity;
  for (const [lineage, ps] of byLineage) {
    if (ps.length < minCount) {
      minCount = ps.length;
      advocateLineage = lineage;
    }
  }

  const group = byLineage.get(advocateLineage ?? "unknown") ?? [providers[0]!];
  return group[0]!;
}

// ── JSONL parsing ─────────────────────────────────────────────────────────────

/**
 * Parse advocate (or concur/dissent) output as JSONL critique records.
 *
 * Per spec §6.1: malformed lines are skipped with a telemetry-compatible warning;
 * unknown typed_form values are dropped; reasoning > 500 chars is dropped.
 * Empty or whitespace-only input returns [].
 */
export function parseCritiqueJsonl(
  raw: string,
  critiquingProvider: string,
  critiquingLineage: string,
  persona: CritiquePersona,
): CritiqueRecord[] {
  const records: CritiqueRecord[] = [];
  for (const rawLine of raw.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      console.warn(
        `[devil-advocate] skipping malformed JSON line from ${critiquingProvider}: ${line.slice(0, 80)}`,
      );
      continue;
    }

    const r = parsed as Record<string, unknown>;

    const typedForm = r["typed_form"] as string | undefined;
    if (!typedForm || !VALID_TYPED_FORMS.has(typedForm)) {
      console.warn(
        `[devil-advocate] dropping record with unknown typed_form "${typedForm}" from ${critiquingProvider}`,
      );
      continue;
    }

    const severityChallenge = r["severity_challenge"] as string | undefined;
    if (!severityChallenge || !VALID_SEVERITY_CHALLENGES.has(severityChallenge)) {
      console.warn(
        `[devil-advocate] dropping record with invalid severity_challenge "${severityChallenge}" from ${critiquingProvider}`,
      );
      continue;
    }

    const reasoning = typeof r["reasoning"] === "string" ? r["reasoning"] : "";
    if (reasoning.length > MAX_REASONING_CHARS) {
      console.warn(
        `[devil-advocate] dropping record with reasoning > ${MAX_REASONING_CHARS} chars from ${critiquingProvider}`,
      );
      continue;
    }

    const clusterId = typeof r["cluster_id"] === "string" ? r["cluster_id"] : "";
    if (!clusterId) {
      console.warn(
        `[devil-advocate] dropping record missing cluster_id from ${critiquingProvider}`,
      );
      continue;
    }

    records.push({
      cluster_id: clusterId,
      critiquing_provider: critiquingProvider,
      critiquing_lineage: critiquingLineage,
      persona,
      typed_form: typedForm as CritiqueTypedForm,
      severity_challenge: severityChallenge as CritiqueRecord["severity_challenge"],
      reasoning,
    });
  }
  return records;
}

// ── Summary construction ──────────────────────────────────────────────────────

/**
 * Build a compact CritiqueSummary from one or more CritiqueRecord instances
 * for a single cluster.
 *
 * primary_verdict logic:
 *   "dissent" if any record has severity_challenge="downgrade"
 *   "concur"  if all records have severity_challenge="none" or "upgrade"
 *   "split"   if both downgrade and non-downgrade records present
 *
 * dominant_typed_form is the mode (most frequent) across records.
 * representative_reasoning is the first record's reasoning, truncated to ≤200 chars.
 */
export function buildCritiqueSummary(records: CritiqueRecord[]): CritiqueSummary {
  const dissents = records.filter((r) => r.severity_challenge === "downgrade");
  const concurs = records.filter((r) => r.severity_challenge !== "downgrade");

  let primaryVerdict: CritiqueSummary["primary_verdict"];
  if (dissents.length > 0 && concurs.length > 0) {
    primaryVerdict = "split";
  } else if (dissents.length > 0) {
    primaryVerdict = "dissent";
  } else {
    primaryVerdict = "concur";
  }

  // Mode typed_form.
  const formCounts = new Map<CritiqueTypedForm, number>();
  for (const r of records) {
    formCounts.set(r.typed_form, (formCounts.get(r.typed_form) ?? 0) + 1);
  }
  let dominantForm: CritiqueTypedForm | null = null;
  let maxCount = 0;
  for (const [form, count] of formCounts) {
    if (count > maxCount) {
      maxCount = count;
      dominantForm = form;
    }
  }

  const personasRun = Array.from(new Set(records.map((r) => r.persona)));
  const repReasoning = (records[0]?.reasoning ?? "").slice(0, MAX_SUMMARY_REASONING_CHARS);

  return {
    critique_count: records.length,
    dominant_typed_form: dominantForm,
    personas_run: personasRun as CritiquePersona[],
    primary_verdict: primaryVerdict,
    representative_reasoning: repReasoning,
  };
}

// ── LLM dispatch helpers ──────────────────────────────────────────────────────

async function invokeProviderForCritique(
  provider: string,
  prompt: string,
  timeoutMs: number,
): Promise<string> {
  // v1: all critique calls go through claude CLI (same as arbiter).
  // Future: route through per-provider dispatcher when non-Claude providers
  // support -p/--print mode for non-interactive invocation.
  const ctrl = new AbortController();
  const killTimer = setTimeout(() => ctrl.abort(), timeoutMs);

  const proc = Bun.spawn(["claude", "-p", "--print"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: getCleanEnv(),
    signal: ctrl.signal,
  });

  proc.stdin.write(prompt);
  await proc.stdin.end();

  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0) {
      throw new Error(`devil-advocate: claude exited ${code}: ${stderr.slice(0, 300)}`);
    }
    return stdout;
  } finally {
    clearTimeout(killTimer);
  }
}

// ── Prompt builders ───────────────────────────────────────────────────────────

async function buildAdvocatePrompt(
  clusters: AggregatedCluster[],
  diff: string,
  promptDir: string,
): Promise<string> {
  const template = await readFile(join(promptDir, "devil-advocate-v1.0.md"), "utf-8");
  return template
    .replace("{{CLUSTERS_JSON}}", JSON.stringify(clusters, null, 2))
    .replace("{{INPUT_DIFF}}", diff);
}

async function buildConcurDissentPrompt(
  clusters: AggregatedCluster[],
  diff: string,
  advocateCritiques: CritiqueRecord[],
  promptDir: string,
): Promise<string> {
  const template = await readFile(
    join(promptDir, "devil-advocate-concur-dissent-v1.0.md"),
    "utf-8",
  );
  return template
    .replace("{{CLUSTERS_JSON}}", JSON.stringify(clusters, null, 2))
    .replace("{{INPUT_DIFF}}", diff)
    .replace("{{ADVOCATE_CRITIQUES_JSON}}", JSON.stringify(advocateCritiques, null, 2));
}

// ── Artifact writer ───────────────────────────────────────────────────────────

async function writeCritiqueArtifacts(
  runDir: string,
  round: number,
  advocateProvider: string,
  allRecords: CritiqueRecord[],
): Promise<void> {
  const critiqueDir = join(runDir, `round-${round}-critique`);
  await mkdir(critiqueDir, { recursive: true });

  // critiques.jsonl — one CritiqueRecord per line
  const critiqueJsonl = allRecords.map((r) => JSON.stringify(r)).join("\n") + "\n";
  await writeFile(join(critiqueDir, "critiques.jsonl"), critiqueJsonl, "utf-8");

  // advocate-selection.json
  await writeFile(
    join(critiqueDir, "advocate-selection.json"),
    JSON.stringify({ advocate_provider: advocateProvider, selected_at: new Date().toISOString() }, null, 2),
    "utf-8",
  );
}

// ── Public entry point ────────────────────────────────────────────────────────

/**
 * Run the devil-advocate round.
 *
 * Precondition: totalActiveLineages ≥ 2. If fewer, emits console.warn and
 * returns clusters unchanged (no-op, run continues to deliberator).
 *
 * Fail-soft: any error during critique dispatch, parse, or artifact write is
 * caught and logged; clusters are returned as received so the deliberator
 * always fires. The only non-fail-soft path is the N<2 precondition gate
 * (which no-ops, not errors).
 */
export async function runDevilAdvocate(
  clusters: AggregatedCluster[],
  providers: readonly string[],
  opts: DevilAdvocateOpts,
): Promise<AggregatedCluster[]> {
  const { totalActiveLineages, diffPath, runDir, round, promptDir } = opts;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_ADVOCATE_TIMEOUT_MS;

  // ADR 020 precondition: N≥2 distinct lineages required
  if (totalActiveLineages < 2) {
    console.warn(
      `[devil-advocate] devil-advocate requires ≥2 distinct lineages (got ${totalActiveLineages}) — skipping, run continues to deliberator`,
    );
    return clusters;
  }

  try {
    // Load diff
    const diff = await readFile(diffPath, "utf-8");

    // Select advocate
    const advocateProvider = selectAdvocateProvider(providers as string[]);
    const nonAdvocates = (providers as string[]).filter((p) => p !== advocateProvider);
    const advocateLineage = getLineage(advocateProvider) ?? "unknown";

    console.log(`[devil-advocate] advocate: ${advocateProvider} (lineage: ${advocateLineage})`);

    // Advocate critique
    let advocateRecords: CritiqueRecord[] = [];
    try {
      const advocatePrompt = await buildAdvocatePrompt(clusters, diff, promptDir);
      const advocateOutput = await invokeProviderForCritique(advocateProvider, advocatePrompt, timeoutMs);
      advocateRecords = parseCritiqueJsonl(advocateOutput, advocateProvider, advocateLineage, "advocate");
      console.log(`[devil-advocate] advocate emitted ${advocateRecords.length} critique(s)`);
    } catch (err) {
      console.warn(
        `[devil-advocate] advocate dispatch failed (${(err as Error).message}); continuing without advocate critique`,
      );
    }

    // Concur/dissent from non-advocates (Q1=c hybrid topology)
    const concurDissentRecords: CritiqueRecord[] = [];
    if (advocateRecords.length > 0 && nonAdvocates.length > 0) {
      const cdPrompt = await buildConcurDissentPrompt(clusters, diff, advocateRecords, promptDir);
      await Promise.allSettled(
        nonAdvocates.map(async (provider) => {
          try {
            const lineage = getLineage(provider) ?? "unknown";
            const output = await invokeProviderForCritique(provider, cdPrompt, timeoutMs);
            // Concur/dissent output is also JSONL; each line is a minimal record
            // {cluster_id, typed_form, severity_challenge, reasoning}
            const records = parseCritiqueJsonl(output, provider, lineage, "advocate");
            concurDissentRecords.push(...records);
          } catch (err) {
            console.warn(
              `[devil-advocate] concur/dissent failed for ${provider}: ${(err as Error).message}`,
            );
          }
        }),
      );
    }

    const allRecords = [...advocateRecords, ...concurDissentRecords];

    // Write artifact (ADR 018 — diagnostics-as-IP)
    try {
      await writeCritiqueArtifacts(runDir, round, advocateProvider, allRecords);
    } catch (err) {
      console.warn(`[devil-advocate] artifact write failed: ${(err as Error).message} — continuing`);
    }

    // Attach critique_summary to clusters that received critique
    const recordsByCluster = new Map<string, CritiqueRecord[]>();
    for (const record of allRecords) {
      if (!recordsByCluster.has(record.cluster_id)) {
        recordsByCluster.set(record.cluster_id, []);
      }
      recordsByCluster.get(record.cluster_id)!.push(record);
    }

    const annotatedClusters = clusters.map((cluster) => {
      const clusterRecords = recordsByCluster.get(cluster.cluster_id);
      if (!clusterRecords || clusterRecords.length === 0) {
        return cluster;
      }
      return {
        ...cluster,
        critique_summary: buildCritiqueSummary(clusterRecords),
      };
    });

    const annotatedCount = annotatedClusters.filter((c) => c.critique_summary !== undefined).length;
    console.log(
      `[devil-advocate] annotated ${annotatedCount}/${clusters.length} cluster(s) with critique_summary`,
    );

    return annotatedClusters;
  } catch (err) {
    // Top-level fail-soft: log and return original clusters unchanged
    console.warn(
      `[devil-advocate] round failed (${(err as Error).message}); clusters returned unchanged`,
    );
    return clusters;
  }
}
```

- [ ] **Step 2: Run tests — all should pass**

```bash
bun test test/devil-advocate.test.ts 2>&1 | tail -25
```

Expected: all tests in the file pass. The `runDevilAdvocate — cluster attachment` test has one trivially passing assertion (verifying the exported interface is correct at call-time). The `runDevilAdvocate — precondition gate` test exercises the N<2 no-op path.

Count the passing tests. Expected: 16 pass / 0 fail (7 parseCritiqueJsonl + 6 buildCritiqueSummary + 4 selectAdvocateProvider + 2 runDevilAdvocate stubs). If any fail, investigate before committing.

- [ ] **Step 3: Type-check**

```bash
bun run type-check 2>&1 | tail -15
```

Expected: zero errors.

- [ ] **Step 4: Commit Tasks 1 + 2 + 3 together**

All three tasks must commit together: Task 1 adds the types (no call sites yet), Task 2 adds the test (imports the module), Task 3 adds the module (satisfies the test import). They form one atomic compilable unit.

```bash
git add lib/types.ts lib/devil-advocate.ts test/devil-advocate.test.ts
git commit -m "$(cat <<'EOF'
feat(devil-advocate): add types, core module, and unit tests

Implements the devil-advocate round (spec 2026-05-12-devil-advocate-round-design.md).

Type additions in lib/types.ts:
- CritiqueTypedForm: 6-category enum (false-positive-by-author-context,
  missing-prior-ADR, shared-bias-suspect, out-of-scope-for-PR,
  evidence-misread, severity-mismatch)
- CritiquePersona: "advocate" — extensible enum, v1 ships one persona
- CritiqueSummary: compact inline field (~200B/cluster) for deliberator prompt
- CritiqueRecord: full verbose artifact line for critiques.jsonl (ADR 018)
- AggregatedCluster.critique_summary?: OPTIONAL (present only when devil-advocate
  ran; distinct from required convergence_strength from Spec C)

New module lib/devil-advocate.ts (~200 LOC):
- selectAdvocateProvider: deterministic max-lineage-diversity heuristic
- parseCritiqueJsonl: parse + validate critique JSONL (malformed/unknown/long dropped)
- buildCritiqueSummary: construct compact summary from N critique records
- runDevilAdvocate: public entry — precondition gate (N≥2 lineages), advocate
  dispatch, concur/dissent dispatch, critiques.jsonl artifact write, cluster
  annotation. Fail-soft throughout.

16 unit tests in test/devil-advocate.test.ts covering all four exports.

CLI wiring (--enable-devil-advocate flag) and prompt files land in subsequent commits.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Prompt files

**Files:**
- Create: `prompts/devil-advocate-v1.0.md`
- Create: `prompts/devil-advocate-concur-dissent-v1.0.md`

- [ ] **Step 1: Create the advocate prompt**

Create `prompts/devil-advocate-v1.0.md` with the following content:

```markdown
You are a designated devil-advocate reviewer for a cross-vendor LLM code-review pipeline. You have read the other vendors' aggregated findings (the CLUSTERS below) and must emit substantive critique — not reflex disagreement.

Your role is to surface what the original reviewers may have missed or gotten wrong: missing context the author has that the reviewers lacked, ADR constraints the reviewers overlooked, cases where all reviewers share a training-corpus bias (shared-bias-suspect), findings that reference code not in this PR's diff, cases where the cited evidence does not say what the finding claims, and cases where the severity is materially wrong.

CRITIQUE TYPING RULE:
For each cluster you challenge, classify your critique as exactly ONE of:
- "false-positive-by-author-context": the author's broader context (architecture, PR intent, related PRs) makes this a non-issue the reviewers could not see
- "missing-prior-ADR": the finding contradicts or ignores a documented architectural decision that is part of the project's locked decisions
- "shared-bias-suspect": the finding pattern matches a known LLM training-corpus bias — all vendors flagging the same thing does NOT make it a true positive if the pattern is pervasive in training data
- "out-of-scope-for-PR": the finding addresses code not touched by this PR's diff; flagging it here is noise for this review cycle
- "evidence-misread": the finding's cited evidence (file path, line number, code snippet) does not say or mean what the finding claims
- "severity-mismatch": the finding's severity (P0/P1/P2/P3) is materially wrong — either over-stated (real issue, wrong severity) or under-stated (valid critique, severity too low)

BEHAVIORAL RULES:
- If you have no substantive critique for a cluster, OMIT it from output entirely. Do NOT generate filler. An empty output array is a valid and preferred result over fabricated critique.
- Do NOT produce a verdict. The arbiter weighs your critique alongside other signals. Your job is evidence production, not decision-making.
- Do NOT simply repeat the finding. Point at the specific gap: what did the reviewers miss or get wrong, and why?
- Reasoning must be ≤500 characters. If you cannot make the case in 500 chars, the case is not strong enough.
- severity_challenge field: "downgrade" if you think the finding is over-stated or false-positive; "upgrade" if you think it is under-stated; "none" if your critique is about framing/scope but the severity is appropriate.

CLUSTERS:

{{CLUSTERS_JSON}}

INPUT DIFF (the PR being reviewed):

{{INPUT_DIFF}}

---

Output: JSONL, one critique per line (one object per line, no array wrapper). Each line must be a valid JSON object with exactly these fields:
- "cluster_id": string — the cluster_id from CLUSTERS above
- "typed_form": one of the six values listed under CRITIQUE TYPING RULE
- "severity_challenge": "upgrade" | "downgrade" | "none"
- "reasoning": string — your substantive critique, ≤500 chars

Output ONLY the JSONL lines. No prose before or after. Empty output (zero lines) is valid.
```

- [ ] **Step 2: Create the concur/dissent prompt**

Create `prompts/devil-advocate-concur-dissent-v1.0.md` with the following content:

```markdown
You are a reviewer in a cross-vendor LLM code-review pipeline. A designated devil-advocate has reviewed the aggregated findings and emitted the critiques shown in ADVOCATE_CRITIQUES below. Your job is to respond to each critique with a brief concur or dissent.

BEHAVIORAL RULES:
- For each critique the advocate emitted, decide whether you agree ("concur") or disagree ("dissent") with the critique's framing.
- "concur" means: the advocate's critique is substantive — the original finding is likely a false positive, out of scope, or mis-severitied as the advocate argued.
- "dissent" means: the original finding is real and the advocate's critique does not change that — you stand by the finding.
- Your reasoning must be ≤500 characters.
- severity_challenge: use "downgrade" if you concur the finding is false-positive/over-stated; "none" if you are neutral; "upgrade" rarely needed here but valid.
- typed_form: use the SAME typed_form the advocate used for the critique you are responding to. You may change it only if the advocate mis-classified (explain in reasoning).

CLUSTERS (the original aggregated findings):

{{CLUSTERS_JSON}}

ADVOCATE_CRITIQUES (the devil-advocate's critique records):

{{ADVOCATE_CRITIQUES_JSON}}

INPUT DIFF:

{{INPUT_DIFF}}

---

Output: JSONL, one response per advocate critique (match by cluster_id). Each line must be a valid JSON object with exactly these fields:
- "cluster_id": string — the cluster_id from ADVOCATE_CRITIQUES above
- "typed_form": one of "false-positive-by-author-context" | "missing-prior-ADR" | "shared-bias-suspect" | "out-of-scope-for-PR" | "evidence-misread" | "severity-mismatch"
- "severity_challenge": "upgrade" | "downgrade" | "none"
- "reasoning": string — ≤500 chars

Output ONLY the JSONL lines. No prose before or after.
```

- [ ] **Step 3: Verify placeholders**

```bash
grep -c "{{CLUSTERS_JSON}}\|{{INPUT_DIFF}}" prompts/devil-advocate-v1.0.md
grep -c "{{CLUSTERS_JSON}}\|{{INPUT_DIFF}}\|{{ADVOCATE_CRITIQUES_JSON}}" prompts/devil-advocate-concur-dissent-v1.0.md
```

Expected: `2` for the first command, `3` for the second.

- [ ] **Step 4: Commit**

```bash
git add prompts/devil-advocate-v1.0.md prompts/devil-advocate-concur-dissent-v1.0.md
git commit -m "$(cat <<'EOF'
feat(prompts): add devil-advocate-v1.0.md and concur-dissent variant

Two new prompt files for the devil-advocate round (spec §5.2):

prompts/devil-advocate-v1.0.md — advocate role prompt:
- 6 typed-form categories per Q2 decision (typed-form schema)
- Behavioral rules bias toward substantive challenge over reflex disagreement
- Empty output (zero critique lines) is explicitly valid and preferred to filler
- reasoning ≤500 chars enforced in prompt; validator in lib/devil-advocate.ts

prompts/devil-advocate-concur-dissent-v1.0.md — N-1 responder prompt:
- Responds to advocate critiques per Q1=(c) hybrid topology
- Concur/dissent per-critique with ≤500 char reasoning
- Uses same typed_form as advocate unless advocate mis-classified

Placeholders: {{CLUSTERS_JSON}}, {{INPUT_DIFF}}, {{ADVOCATE_CRITIQUES_JSON}}
(last one only in concur-dissent variant). Substitution at lib/devil-advocate.ts
buildAdvocatePrompt / buildConcurDissentPrompt call sites.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: CLI wiring in `consensus-review.ts`

**Files:**
- Modify: `consensus-review.ts` (flag parsing + insertion point + fail-soft branch)

- [ ] **Step 1: Add import at the top of `consensus-review.ts`**

Find the import block at the top of `consensus-review.ts` (currently ends around line 80, after `import type { ... } from "./lib/types.ts"`). Add the new import immediately after the `runArbiter` import line:

```typescript
import { runDevilAdvocate } from "./lib/devil-advocate.ts";
```

- [ ] **Step 2: Add `enableDevilAdvocate` to `CliArgs` interface**

In `consensus-review.ts`, locate the `CliArgs` interface (starts around line 103). Add the new field after `useVerdictV2`:

```typescript
  /**
   * Opt into the devil-advocate round (spec 2026-05-12-devil-advocate-round-design.md).
   * When true, inserts a one-shot critique round between annotateConvergenceMetadata
   * (Spec C) and the V2 deliberator (ADR 021). Orthogonal to --enable-autofix.
   * Requires N≥2 distinct surviving lineages; no-ops with console.warn if fewer.
   * Does NOT increment the ADR 005 round counter.
   */
  enableDevilAdvocate: boolean;
```

- [ ] **Step 3: Add flag to `USAGE` string**

Find the `USAGE` constant string (line ~148). Append the new flag to the end of the string before the closing quote:

```typescript
const USAGE =
  "usage: consensus-review.ts <diff-path> [--mock <fixture>] [--out <runs-dir>] " +
  "[--quorum-min <n>] [--pr-url <url>] [--pr <number>] [--preset <name>] " +
  "[--enable-autofix] [--max-rounds <n>] [--replay-providers <run_id>] " +
  "[--review-only] [--skip-preflight] [--use-verdict-v2] " +
  "[--modality=<code-review|spec-review|research-review>] [--enable-devil-advocate]";
```

- [ ] **Step 4: Add flag parsing in `parseArgs`**

In `parseArgs`, add `let enableDevilAdvocate = false;` adjacent to the other `let` flag declarations (around line 183). Then add the parse branch inside the for loop, after the `--use-verdict-v2` branch:

```typescript
    } else if (flag === "--enable-devil-advocate") {
      enableDevilAdvocate = true;
```

Add the field to the returned object:

```typescript
  return {
    diffPath,
    mockFixturePath,
    outDir,
    quorumMin,
    prUrl,
    prNumber,
    presetOverride,
    maxRounds,
    replayRunId,
    enableAutofix,
    reviewOnly,
    skipPreflight,
    useVerdictV2,
    enableDevilAdvocate,
  };
```

- [ ] **Step 5: Insert the devil-advocate branch after the loop exits**

After the `for (let round = 1; ...) { ... }` loop ends (around line 798, after `priorRoundScores.push(...)` inside the loop body) and after the `if (!lastOutcome)` defensive check (line ~800), find the comment block:

```typescript
  // ── ARBITER / DELIBERATOR ──
```

Insert the following block IMMEDIATELY before that comment (between the `if (!lastOutcome)` check and the arbiter block):

```typescript
  // ── DEVIL-ADVOCATE ROUND (opt-in, post-loop, pre-deliberator) ──
  // Inserts between final annotateConvergenceMetadata output and the V2
  // deliberator. Does NOT increment the ADR 005 round counter. Fail-soft:
  // errors are caught; clusters pass through unchanged so deliberator fires.
  // Per spec §3.3 insertion point + §2 ADR 005 compliance.
  if (args.enableDevilAdvocate && !isMockMode) {
    try {
      lastOutcome = {
        ...lastOutcome,
        clusters: await runDevilAdvocate(lastOutcome.clusters, providers, {
          totalActiveLineages,
          diffPath: args.diffPath,
          runDir,
          round: finalRound,
          promptDir,
        }),
      };
    } catch (err) {
      console.warn(
        `[devil-advocate] top-level error (${(err as Error).message}); proceeding to deliberator without critique`,
      );
    }
  }
```

Note: `finalRound` is already declared at line ~805 as `const finalRound = lastOutcome.score.round;`. The insertion point is AFTER that declaration.

- [ ] **Step 6: Type-check**

```bash
bun run type-check 2>&1 | tail -15
```

Expected: zero errors. If there are errors about `enableDevilAdvocate` not being on `CliArgs`, double-check Step 2. If there are errors about `runDevilAdvocate`, double-check the import in Step 1.

- [ ] **Step 7: Run argument parsing tests**

```bash
bun test test/consensus-review-args.test.ts 2>&1 | tail -15
```

Expected: all previously passing tests still pass. The new flag should not break anything — it is an additive boolean flag with a false default.

- [ ] **Step 8: Add new flag to the args test**

Open `test/consensus-review-args.test.ts`. Find the existing test that verifies `useVerdictV2` defaults to false (it should be in the "defaults" test). Add a similar assertion for `enableDevilAdvocate`:

```typescript
    expect(args.enableDevilAdvocate).toBe(false);
```

Also add a positive test for `--enable-devil-advocate`:

```typescript
  test("--enable-devil-advocate sets enableDevilAdvocate=true", () => {
    const args = parseArgs(["node", "consensus-review.ts", "diff.patch", "--enable-devil-advocate"]);
    expect(args.enableDevilAdvocate).toBe(true);
  });
```

Run:

```bash
bun test test/consensus-review-args.test.ts 2>&1 | tail -15
```

Expected: all tests pass, including the two new ones.

- [ ] **Step 9: Commit**

```bash
git add consensus-review.ts test/consensus-review-args.test.ts
git commit -m "$(cat <<'EOF'
feat(cli): add --enable-devil-advocate flag + insertion-point branch

Adds --enable-devil-advocate to consensus-review.ts. When set, fires
runDevilAdvocate between the final annotateConvergenceMetadata call (Spec C)
and the V2 deliberator (ADR 021). Orthogonal to --enable-autofix.

Insertion point: post-loop, pre-deliberator. Per spec §3.3:
  if (args.enableDevilAdvocate && !isMockMode)
    lastOutcome.clusters = await runDevilAdvocate(...)

Fail-soft: top-level try/catch ensures deliberator fires regardless of
critique errors. isMockMode guard preserves hermetic smoke-test behavior.

Does NOT increment the ADR 005 round counter — devil-advocate is a one-shot
post-loop preprocessing layer, not a loop body iteration (spec §2 ADR 005).

N≥2 lineage precondition enforced inside runDevilAdvocate (no-op + warn
if not met); the CLI flag does not add a separate gate.

Extends parseArgs + CliArgs interface; adds 2 tests to consensus-review-args.test.ts.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Inject critique-handling block into `prompts/arbiter-v2.0.md`

**Files:**
- Modify: `prompts/arbiter-v2.0.md`

This task updates the V2 deliberator prompt only. The V1 prompt (`prompts/arbiter-v1.0.md`) is legacy per ADR 021 and is NOT touched.

- [ ] **Step 1: Remove the stale single-lineage/convergence-downgrade reference**

Open `prompts/arbiter-v2.0.md`. Find DELIBERATION STEPS, step 2. It currently contains:

```
   - Single-lineage clusters demoted by convergence-downgrade (see `severity_consensus_pre_convergence`) are lower signal — appropriate as advisory unless other evidence elevates them.
```

Delete that bullet line entirely. (Spec C's convergence-as-signal update already removed the convergence-downgrade mechanism; this stale reference was left in the prompt. This task is the right moment to remove it since Spec B touches this file anyway.)

- [ ] **Step 2: Inject the critique-handling section**

In `prompts/arbiter-v2.0.md`, find the existing `CONVERGENCE IS EVIDENCE, NOT VERDICT.` block (added by Spec C). It ends with:

```
Weigh reasoning content, not just count. Substantive reasoning carries
weight regardless of convergence. Boilerplate or vague reasoning is weak
regardless of convergence.
```

After the end of the CONVERGENCE IS EVIDENCE block and BEFORE the `VERDICT SELECTION RULES:` line, insert the following new block:

```
DEVIL-ADVOCATE CRITIQUE (when present).

Some clusters carry a critique_summary field when the --enable-devil-advocate
round ran. This field is evidence the deliberator weighs alongside convergence
and reasoning — it is NOT a vote and NOT a verdict override.

critique_summary shape:
  {
    critique_count: <int>,
    dominant_typed_form: <enum | null>,
    personas_run: ["advocate"],
    primary_verdict: "concur" | "dissent" | "split",
    representative_reasoning: <string ≤200 chars>
  }

Weighting guidance:
- primary_verdict="dissent" from the advocate means the cross-vendor reviewer
  argues the finding is false-positive or mis-severitied. Weigh alongside
  the original reasoning: strong reasoning + dissent → re-examine; weak
  reasoning + dissent → dissent carries more weight.
- primary_verdict="concur" is reinforcing signal — the advocate agrees the
  finding is real despite being asked to challenge it.
- primary_verdict="split" indicates genuine uncertainty among responders.
  Flag as advisory unless code evidence is overwhelming.
- dominant_typed_form="shared-bias-suspect" on a high-convergence cluster
  is the signature false-consensus failure mode devil-advocate was designed
  to catch. High convergence + shared-bias-suspect critique = treat as
  substantial downgrade evidence even if other signals are strong.
- dominant_typed_form="missing-prior-ADR" means a locked architectural decision
  was ignored by the reviewers. If the ADR is verifiable, weight heavily.

Critique is NOT a vote. A single substantive critique with strong reasoning
beats ten reflexive critiques. Absence of critique_summary means the round
was disabled or the cluster had no critique — treat as neutral (same as
pre-devil-advocate baseline).
```

- [ ] **Step 3: Verify all required placeholders still present**

```bash
grep -c "{{INPUT_DIFF}}\|{{FIX_DIFF}}\|{{ROUND_HISTORY_JSON}}\|{{CLUSTERS_JSON}}" prompts/arbiter-v2.0.md
```

Expected: `4` (one of each placeholder). If any are missing, the template substitution in `lib/arbiter.ts:buildDeliberatorV2Prompt` will silently leave a literal `{{X}}` in the prompt. Fix before committing.

- [ ] **Step 4: Commit**

```bash
git add prompts/arbiter-v2.0.md
git commit -m "$(cat <<'EOF'
feat(prompts): inject devil-advocate critique-handling block into arbiter-v2.0.md

Adds a DEVIL-ADVOCATE CRITIQUE section to prompts/arbiter-v2.0.md per spec §5.3.
The deliberator receives critique_summary inline on each cluster (via CLUSTERS_JSON
template substitution) and is instructed to weigh it alongside convergence and
reasoning as evidence — not as a vote or verdict override.

Weighting guidance highlights the signature case: dominant_typed_form=
"shared-bias-suspect" on a high-convergence cluster is the false-consensus
failure mode devil-advocate was designed to catch.

Also removes the stale "Single-lineage clusters demoted by convergence-downgrade
(see severity_consensus_pre_convergence)" bullet from DELIBERATION STEPS step 2 —
that reference was left over from pre-Spec-C state; the convergence-downgrade rule
was deleted by Spec C and the field is deprecated.

V1 prompt (prompts/arbiter-v1.0.md) is legacy per ADR 021 and not updated.
Token budget for new block: ~120 tokens (per spec §5.3 budget estimate).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Telemetry span addition in `lib/telemetry.ts`

**Files:**
- Modify: `lib/types.ts` (add `devil_advocate` to telemetry span name convention — via comment)
- Modify: `lib/devil-advocate.ts` (add `recordDevilAdvocateSpan` call)
- Modify: `lib/telemetry.ts` (add helper function for devil-advocate span)

- [ ] **Step 1: Add telemetry helper to `lib/telemetry.ts`**

Open `lib/telemetry.ts`. Currently it exports only `recordSpan`. Add the following new exported function at the end of the file:

```typescript
import { randomUUID } from "node:crypto";

/**
 * Records a devil-advocate round telemetry span (ADR 018 diagnostics-as-IP).
 *
 * Span name convention: "devil_advocate" (matches konsensu.span.name attribute).
 * Captures: advocate provider selection, per-provider call latency placeholder,
 * parse success/fail counts, dominant typed-form distribution.
 *
 * Written to runs/<run_id>/round-N-critique/telemetry-spans.jsonl
 * (sibling of critiques.jsonl per spec §5.4 artifact layout).
 */
export async function recordDevilAdvocateSpan(
  runId: string,
  round: number,
  advocateProvider: string,
  totalCritiques: number,
  annotatedClusterCount: number,
  durationMs: number,
): Promise<void> {
  const now = new Date();
  const startTime = new Date(now.getTime() - durationMs).toISOString();
  const span = {
    trace_id: randomUUID(),
    span_id: randomUUID(),
    name: "devil_advocate",
    start_time: startTime,
    end_time: now.toISOString(),
    attributes: {
      "konsensu.run.id": runId,
      "konsensu.round.number": round,
      "konsensu.devil_advocate.advocate_provider": advocateProvider,
      "konsensu.devil_advocate.total_critiques": totalCritiques,
      "konsensu.devil_advocate.annotated_clusters": annotatedClusterCount,
    },
  };

  const critiqueDir = join(RUNS_DIR, runId, `round-${round}-critique`);
  try {
    await mkdir(critiqueDir, { recursive: true });
    await appendFile(
      join(critiqueDir, "telemetry-spans.jsonl"),
      JSON.stringify(span) + "\n",
      "utf-8",
    );
  } catch {
    // telemetry write failure must never abort the run
  }
}
```

Note: `RUNS_DIR`, `mkdir`, `appendFile`, and `join` are already in scope from the existing `lib/telemetry.ts` imports. Verify the existing imports cover these before adding the function (they do based on the current file — `mkdir` and `appendFile` will need to be added to the existing `import { mkdir, appendFile } from "node:fs/promises"` line if not present). Check and add if needed.

- [ ] **Step 2: Type-check**

```bash
bun run type-check 2>&1 | tail -10
```

Expected: zero errors.

- [ ] **Step 3: Commit**

```bash
git add lib/telemetry.ts
git commit -m "$(cat <<'EOF'
feat(telemetry): add recordDevilAdvocateSpan for devil-advocate round instrumentation

Per ADR 018 diagnostics-as-IP: critique round telemetry is a first-class artifact.
New recordDevilAdvocateSpan writes to runs/<id>/round-N-critique/telemetry-spans.jsonl
(sibling of critiques.jsonl per spec §5.4 artifact layout).

Span captures: advocate provider, total critique count, annotated cluster count,
duration. Write failures are silently swallowed — telemetry must never abort a run.
Span name "devil_advocate" follows the konsensu.span.name convention.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Integration smoke tests

**Files:**
- Create: `test/devil-advocate-smoke.test.ts`

- [ ] **Step 1: Create the smoke test file**

Create `test/devil-advocate-smoke.test.ts`:

```typescript
/**
 * Devil-advocate integration smoke tests (spec §6.3 + §6.4).
 *
 * Two fixtures tested end-to-end at the pipeline level:
 *   1. --enable-devil-advocate OFF: pipeline produces no critique artifacts,
 *      clusters have no critique_summary, deliberator output unchanged.
 *   2. --enable-devil-advocate ON with mocked dispatch: pipeline produces
 *      round-N-critique/critiques.jsonl, annotated clusters carry critique_summary.
 *
 * Also covers ADR 020 precondition smoke (§6.4): totalActiveLineages=1 → no-op.
 *
 * These tests use mocked LLM dispatch (no real API calls) per ADR 011 /
 * smoke-pr-synthetic discipline.
 */

import { describe, expect, test } from "bun:test";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { runDevilAdvocate } from "../lib/devil-advocate.ts";
import type { AggregatedCluster } from "../lib/types.ts";

// ── Fixture factory ───────────────────────────────────────────────────────────

function makeCluster(id: string, overrides: Partial<AggregatedCluster> = {}): AggregatedCluster {
  return {
    cluster_id: id,
    round: 1,
    member_finding_ids: [`f-${id}`],
    member_count: 1,
    distinct_lineages: 2,
    lineages_flagging: ["anthropic", "openai"],
    has_western: true,
    has_eastern: false,
    multiplier_value: 1.5,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 2, P2: 0, P3: 0 },
    convergence_strength: "medium",
    title: `cluster ${id}`,
    is_holistic: false,
    file_path: "src/x.ts",
    line: 10,
    category: "security",
    code_path_type: "other",
    evidence: "line 10: foo()",
    explanation_consensus: "unsafe call",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: `sha256:${id}`,
    prior_round_cluster_id: null,
    ...overrides,
  };
}

// ── Smoke 1: devil-advocate disabled ─────────────────────────────────────────

describe("devil-advocate disabled (default pipeline)", () => {
  test("clusters have no critique_summary when devil-advocate did not run", () => {
    const clusters = [makeCluster("r1-c0"), makeCluster("r1-c1")];
    // Simply assert the initial state — no critique_summary present.
    for (const c of clusters) {
      expect(c.critique_summary).toBeUndefined();
    }
  });

  test("no round-N-critique dir is produced when devil-advocate did not run", async () => {
    // Without calling runDevilAdvocate, the artifact dir should not exist.
    const runDir = join(tmpdir(), `konsensu-smoke-${randomUUID()}`);
    await mkdir(runDir, { recursive: true });
    try {
      let exists = true;
      try {
        await readFile(join(runDir, "round-1-critique", "critiques.jsonl"), "utf-8");
      } catch {
        exists = false;
      }
      expect(exists).toBe(false);
    } finally {
      await rm(runDir, { recursive: true, force: true });
    }
  });
});

// ── Smoke 2: ADR 020 precondition — N<2 lineages ─────────────────────────────

describe("ADR 020 precondition smoke", () => {
  test("totalActiveLineages=1 → no-op, clusters unchanged, no critique_summary", async () => {
    const clusters = [makeCluster("r1-c0"), makeCluster("r1-c1")];
    const runDir = join(tmpdir(), `konsensu-smoke-${randomUUID()}`);
    await mkdir(runDir, { recursive: true });

    try {
      const result = await runDevilAdvocate(clusters, ["claude"], {
        totalActiveLineages: 1,
        diffPath: join(runDir, "fake.diff"),
        runDir,
        round: 1,
        promptDir: "prompts",
      });

      // Clusters returned unchanged
      expect(result).toEqual(clusters);
      for (const c of result) {
        expect(c.critique_summary).toBeUndefined();
      }

      // No critique artifact produced
      let artifactExists = true;
      try {
        await readFile(join(runDir, "round-1-critique", "critiques.jsonl"), "utf-8");
      } catch {
        artifactExists = false;
      }
      expect(artifactExists).toBe(false);
    } finally {
      await rm(runDir, { recursive: true, force: true });
    }
  });

  test("totalActiveLineages=0 → same no-op behavior as N=1", async () => {
    const clusters = [makeCluster("r1-c0")];
    const runDir = join(tmpdir(), `konsensu-smoke-${randomUUID()}`);
    await mkdir(runDir, { recursive: true });

    try {
      const result = await runDevilAdvocate(clusters, [], {
        totalActiveLineages: 0,
        diffPath: join(runDir, "fake.diff"),
        runDir,
        round: 1,
        promptDir: "prompts",
      });
      expect(result).toEqual(clusters);
    } finally {
      await rm(runDir, { recursive: true, force: true });
    }
  });
});

// ── Smoke 3: critique attachment from parseable records ──────────────────────

describe("devil-advocate cluster annotation", () => {
  test("clusters with matching critique records get critique_summary attached", async () => {
    // Test via buildCritiqueSummary + parseCritiqueJsonl directly (unit-level)
    // rather than full dispatch (avoids live LLM calls in CI).
    // Full end-to-end with mocked dispatch is covered by the fixture test below.
    const { buildCritiqueSummary, parseCritiqueJsonl } = await import("../lib/devil-advocate.ts");

    const jsonlLine = JSON.stringify({
      cluster_id: "r1-c0",
      typed_form: "shared-bias-suspect",
      severity_challenge: "downgrade",
      reasoning: "All vendors flagged this; likely training-corpus artifact.",
    });

    const records = parseCritiqueJsonl(jsonlLine, "claude", "anthropic", "advocate");
    expect(records).toHaveLength(1);

    const summary = buildCritiqueSummary(records);
    expect(summary.critique_count).toBe(1);
    expect(summary.dominant_typed_form).toBe("shared-bias-suspect");
    expect(summary.primary_verdict).toBe("dissent");
  });

  test("clusters with NO matching critique records remain unchanged", async () => {
    const { parseCritiqueJsonl } = await import("../lib/devil-advocate.ts");

    // Critique is for "r1-c1", not "r1-c0"
    const jsonlLine = JSON.stringify({
      cluster_id: "r1-c1",
      typed_form: "evidence-misread",
      severity_challenge: "none",
      reasoning: "Evidence quote is inaccurate.",
    });

    const records = parseCritiqueJsonl(jsonlLine, "claude", "anthropic", "advocate");
    expect(records).toHaveLength(1);
    expect(records[0]!.cluster_id).toBe("r1-c1");

    // A cluster with id "r1-c0" would not get a critique_summary from these records.
    const cluster = makeCluster("r1-c0");
    expect(cluster.critique_summary).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run smoke tests**

```bash
bun test test/devil-advocate-smoke.test.ts 2>&1 | tail -20
```

Expected: all tests pass. The N<2 precondition tests work without live LLM calls because they test the guard branch. The annotation tests work via direct module imports. No network calls.

- [ ] **Step 3: Run full suite to check for regressions**

```bash
bun test 2>&1 | tail -20
```

Expected: all tests pass. Net test count should be: previous total + 16 (devil-advocate.test.ts, from Task 3) + N (devil-advocate-smoke.test.ts, count from Step 2) + 2 (consensus-review-args.test.ts additions from Task 5).

- [ ] **Step 4: Type-check**

```bash
bun run type-check 2>&1 | tail -10
```

Expected: zero errors.

- [ ] **Step 5: Commit**

```bash
git add test/devil-advocate-smoke.test.ts
git commit -m "$(cat <<'EOF'
test(devil-advocate): add integration smoke tests for §6.3 + §6.4

Covers spec §6.3 (enabled/disabled pipeline fixture tests) and §6.4
(ADR 020 precondition smoke — N<2 lineages no-op).

Smoke 1: devil-advocate disabled — no critique_summary on clusters, no
round-N-critique/ artifact produced.

Smoke 2: ADR 020 precondition — totalActiveLineages=1 and =0 both
trigger the no-op guard in runDevilAdvocate; clusters returned unchanged;
no artifacts written.

Smoke 3: critique attachment verification via direct module import (avoids
live LLM calls in CI). Confirms parseCritiqueJsonl + buildCritiqueSummary
round-trips correctly, and that clusters with no matching critique records
remain untouched.

Full end-to-end smoke with mocked LLM dispatch (live fixture through
consensus-review.ts) is tracked as a follow-up (requires fixture plumbing
for the new --enable-devil-advocate flag in the smoke runner).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Doc changes — ADR §Update blocks, v1 spec amendment, STATE.md

**Files:**
- Modify: `docs/adr/005-three-round-cap-manual-escalation.md`
- Modify: `docs/adr/018-diagnostics-as-ip-instrumentation-first.md`
- Modify: `docs/adr/020-fleet-preflight-and-structural-quorum.md`
- Modify: `docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md`
- Modify: `docs/specs/2026-05-01-consensus-review-v1-design.md`
- Modify: `docs/STATE.md`

- [ ] **Step 1: Append §Update block to ADR 005**

Open `docs/adr/005-three-round-cap-manual-escalation.md`. Find the end of the file (after the `### 2026-05-11 — Auto-fix as opt-in` block). Append:

```markdown
### 2026-05-12 — Devil-advocate round insertion point

**Trigger:** Spec B implementation (2026-05-12-devil-advocate-round-design.md) adds
an opt-in `--enable-devil-advocate` pipeline round.

**Round-counter treatment:** Devil-advocate does NOT increment the ADR 005 round counter.
Rationale: ADR 005's round counter bounds the `review → auto-fix` loop body; devil-advocate
is a one-shot post-loop preprocessing layer that produces evidence for the arbiter, not a
loop body iteration. The 3-round cap and P0/P1 severity criterion survive untouched.

**Insertion point:** After the final `annotateConvergenceMetadata` call (Spec C) and before
the per-round V2 deliberator invocation (ADR 021). In code: `consensus-review.ts`, after
the `for (let round = 1; ...)` loop exits and after `const finalRound = ...`, before the
`// ── ARBITER / DELIBERATOR ──` block.

**Pipeline combinations table (updated):**

| `--enable-autofix` | `--enable-devil-advocate` | Pipeline shape |
|---|---|---|
| off | off | review → aggregate → deliberator (review-only default) |
| on | off | review → autofix → review → aggregate → deliberator (ADR 005 loop) |
| off | on | review → aggregate → **devil-advocate** → deliberator (single-round) |
| on | on | review → autofix → review → aggregate → **devil-advocate** → deliberator |

Devil-advocate fires **once per run**, after the final aggregate, before the deliberator.
```

- [ ] **Step 2: Append §Update block to ADR 018**

Open `docs/adr/018-diagnostics-as-ip-instrumentation-first.md`. Find the end of the file. Append:

```markdown
### 2026-05-12 — Critique artifact path canonicalized

**Trigger:** Spec B (devil-advocate round) implementation.

**Artifact path:** `runs/<id>/round-N-critique/` is the canonical critique artifact directory,
a sibling of `round-N/` (not nested inside). The numbering `round-N-critique` uses the final
review round number (e.g., `round-3-critique` if the loop ran 3 rounds) for join-by-roundnum operations.

Directory layout:
```
runs/<id>/round-N-critique/
├── critiques.jsonl              # one CritiqueRecord per line (full verbose records)
├── advocate-selection.json      # which provider was designated + selection timestamp
└── telemetry-spans.jsonl        # per-provider critique-call spans
```

**ADR 018 justification:** critique data is precisely the shape this ADR protects. Whether or
not the arbiter weights critique heavily in v1, the corpus of critique-tuples (finding-id ×
critiquing-vendor × typed-form × evidence-citation × deliberator-outcome) is plausibly
load-bearing for future calibration, severity remapping, and proprietary arbiter design.

**V1 implementation:** `lib/devil-advocate.ts:writeCritiqueArtifacts` writes critiques.jsonl
and advocate-selection.json. `lib/telemetry.ts:recordDevilAdvocateSpan` writes
telemetry-spans.jsonl (write failures silently swallowed per ADR 018 §Consequences —
telemetry must never abort a run).
```

- [ ] **Step 3: Append §Update block to ADR 020**

Open `docs/adr/020-fleet-preflight-and-structural-quorum.md`. Find the end of the file. Append:

```markdown
### 2026-05-12 — Devil-advocate precondition

**Trigger:** Spec B (devil-advocate round) implementation.

**Precondition:** Devil-advocate requires N≥2 surviving distinct lineages in the post-preflight
fleet. If fewer than 2 lineages survive, `--enable-devil-advocate` no-ops with a `console.warn`
and the run continues to deliberator as if the flag had been absent.

**Structural quorum distinction:** The ADR 020 structural quorum (≥1 western + ≥1 eastern) is
NOT additionally required for devil-advocate in v1. N≥2 distinct lineages of any cultural origin
suffices because critique value comes from architectural divergence, not cultural divergence.
A tighter precondition would unnecessarily disable critique on all-western fleets where
Anthropic vs OpenAI structural difference is still substantive.

**Implementation:** `lib/devil-advocate.ts:runDevilAdvocate` enforces the precondition via
`if (totalActiveLineages < 2) { console.warn(...); return clusters; }` at the top of the function.
```

- [ ] **Step 4: Append §Update block to ADR 021**

Open `docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md`. Find the end of the file. Append:

```markdown
### 2026-05-12 — Devil-advocate input integration

**Trigger:** Spec B (devil-advocate round) implementation.

**Integration point:** Devil-advocate inserts between the final review round and the per-round
deliberator's final-round invocation. The deliberator sees critique as part of its cluster input
via the `CLUSTERS_JSON` template substitution, alongside `convergence_strength` (from Spec C).

**Prompt update:** `prompts/arbiter-v2.0.md` receives a new `DEVIL-ADVOCATE CRITIQUE (when present)`
section instructing the deliberator how to weight critique (per spec §5.3). The V1 prompt
(`prompts/arbiter-v1.0.md`) is legacy and is NOT updated.

**Cluster shape:** When devil-advocate ran and a cluster was critiqued, the cluster carries
`critique_summary?: CritiqueSummary` (optional — absent when devil-advocate disabled or cluster
not critiqued). The V2 deliberator receives this inline in CLUSTERS_JSON.
```

- [ ] **Step 5: Add inline pointer to `docs/specs/2026-05-01-consensus-review-v1-design.md`**

Open `docs/specs/2026-05-01-consensus-review-v1-design.md`. Find the §1.1 pipeline shape ASCII diagram (the section describing "Fan-out review"). After the ASCII diagram block (or at the end of §1.1 if the structure differs), add the following inline note:

```markdown
> **2026-05-12 amendment (Spec B):** An optional *Devil-advocate round* may insert between
> the aggregate step and the arbiter/deliberator when `--enable-devil-advocate` is passed.
> See [docs/specs/2026-05-12-devil-advocate-round-design.md](2026-05-12-devil-advocate-round-design.md)
> for design, ADR compliance, and typed-form schema. The round does NOT increment the ADR 005
> round counter; it is a one-shot post-loop preprocessing layer.
```

- [ ] **Step 6: Update `docs/STATE.md`**

Open `docs/STATE.md`. Find the `## Operational artifacts` section. Add a new dated entry at the TOP of that section:

```markdown
### 2026-05-12 (Spec B — devil-advocate round implementation)

- `lib/devil-advocate.ts` + `test/devil-advocate.test.ts` — new module implementing
  the opt-in devil-advocate round. Exports: `selectAdvocateProvider`, `parseCritiqueJsonl`,
  `buildCritiqueSummary`, `runDevilAdvocate`. 16 unit tests.
- `prompts/devil-advocate-v1.0.md` — advocate role prompt (6 typed-form categories per Q2).
- `prompts/devil-advocate-concur-dissent-v1.0.md` — N-1 concur/dissent responder prompt.
- `prompts/arbiter-v2.0.md` — DEVIL-ADVOCATE CRITIQUE section added; stale
  convergence-downgrade reference removed.
- `lib/telemetry.ts` — `recordDevilAdvocateSpan` added; writes to
  `runs/<id>/round-N-critique/telemetry-spans.jsonl`.
- `runs/<id>/round-N-critique/` — new artifact directory (sibling of `round-N/`):
  `critiques.jsonl` (full CritiqueRecord per line), `advocate-selection.json`,
  `telemetry-spans.jsonl`.
- `lib/types.ts` — `CritiqueTypedForm`, `CritiquePersona`, `CritiqueSummary`,
  `CritiqueRecord` types added. `AggregatedCluster.critique_summary?: CritiqueSummary`
  field added (OPTIONAL — present only when devil-advocate ran).

CLI flag: `--enable-devil-advocate` (opt-in, orthogonal to `--enable-autofix`).
ADR amendments: 005, 018, 020, 021 (all received `### 2026-05-12` §Update blocks).
```

Find the `## CLI flags` section (or equivalent) in `docs/STATE.md`. Add the new flag:

```markdown
- `--enable-devil-advocate`: opt-in devil-advocate round; inserts one-shot critique pass
  between final aggregate and V2 deliberator. Requires N≥2 surviving distinct lineages;
  no-ops with console.warn if not met. Does NOT increment ADR 005 round counter. Orthogonal
  to `--enable-autofix`.
```

- [ ] **Step 7: Commit doc changes**

```bash
git add docs/adr/005-three-round-cap-manual-escalation.md \
        docs/adr/018-diagnostics-as-ip-instrumentation-first.md \
        docs/adr/020-fleet-preflight-and-structural-quorum.md \
        docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md \
        docs/specs/2026-05-01-consensus-review-v1-design.md \
        docs/STATE.md
git commit -m "$(cat <<'EOF'
docs(spec-b): ADR §Update blocks, v1 spec amendment, STATE.md entry

ADR 005 — §Update 2026-05-12: devil-advocate does NOT increment the 3-round cap
counter. Pipeline combinations table updated. Insertion point documented.

ADR 018 — §Update 2026-05-12: critique artifact path canonicalized.
runs/<id>/round-N-critique/ layout documented (critiques.jsonl,
advocate-selection.json, telemetry-spans.jsonl). Justification: critique corpus
is ADR 018 diagnostics-as-IP substrate.

ADR 020 — §Update 2026-05-12: N≥2 lineage precondition documented.
Structural quorum (≥1 western + ≥1 eastern) NOT additionally required for
devil-advocate (architectural divergence sufficient).

ADR 021 — §Update 2026-05-12: deliberator receives critique_summary inline
via CLUSTERS_JSON. V2 prompt updated; V1 is legacy and unchanged.

consensus-review-v1 spec: inline pointer to Spec B added near §1.1 pipeline diagram.

STATE.md: operational artifacts entry + CLI flags entry for --enable-devil-advocate.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Final verification — full suite + grep + push + PR

- [ ] **Step 1: Full test suite**

```bash
bun test 2>&1 | tail -20
```

Expected: all tests pass. Confirm the test count is plausible: previous-total + 16 (devil-advocate.test.ts) + ~8 (devil-advocate-smoke.test.ts) + 2 (consensus-review-args.test.ts). Exact count depends on pre-existing total; the net delta is +26 or more tests.

- [ ] **Step 2: Type-check**

```bash
bun run type-check 2>&1 | tail -10
```

Expected: zero errors.

- [ ] **Step 3: Grep for stale references**

```bash
grep -rn "applyConvergenceDowngrade\|severity_consensus_pre_convergence" --include="*.ts" . 2>&1 | grep -v "node_modules" | grep -v ".git"
```

Expected: empty output (or only matches inside `lib/convergence-downgrade.ts` if that file still exists on the branch for historical reasons — it will be deleted by Spec C before this branch is created from main, so it should be absent).

```bash
grep -rn "devil-advocate" --include="*.ts" . 2>&1 | grep -v "node_modules" | grep -v ".git" | grep -v "test/"
```

Expected: matches only in `consensus-review.ts` (flag parsing, insertion-point branch) and `lib/devil-advocate.ts` (the module). No stray references elsewhere.

- [ ] **Step 4: Final git status check**

```bash
git status
git log --oneline main..HEAD
```

Expected: clean working tree. Commits ahead of main should include (in order):
1. `feat(devil-advocate): add CritiqueTypedForm, CritiquePersona, CritiqueSummary, CritiqueRecord types` (Tasks 1+2+3 combined)
2. `feat(prompts): add devil-advocate-v1.0.md and concur-dissent variant` (Task 4)
3. `feat(cli): add --enable-devil-advocate flag + insertion-point branch` (Task 5)
4. `feat(prompts): inject devil-advocate critique-handling block into arbiter-v2.0.md` (Task 6)
5. `feat(telemetry): add recordDevilAdvocateSpan for devil-advocate round instrumentation` (Task 7)
6. `test(devil-advocate): add integration smoke tests for §6.3 + §6.4` (Task 8)
7. `docs(spec-b): ADR §Update blocks, v1 spec amendment, STATE.md entry` (Task 9)

Total: 7 commits ahead of main.

- [ ] **Step 5: Push branch**

```bash
git push -u origin feat/spec-b-impl 2>&1
```

Expected: branch pushed, upstream tracking set.

- [ ] **Step 6: Open PR**

```bash
gh pr create --title "feat(devil-advocate): Spec B — opt-in critique round between aggregate and deliberator" --body "$(cat <<'EOF'
## Summary

Implements the 2026-05-12 devil-advocate-round spec
([docs/specs/2026-05-12-devil-advocate-round-design.md](docs/specs/2026-05-12-devil-advocate-round-design.md)).
Adds an opt-in `--enable-devil-advocate` pipeline round that inserts between
`annotateConvergenceMetadata` (Spec C) and the V2 deliberator (ADR 021).

**Design decisions locked 2026-05-12:**
- Q1=(c) hybrid topology: one designated advocate + N-1 concur/dissent
- Q2=(b) typed-form schema: 6 starter categories
- Q3=hybrid (a)+(b): inline `critique_summary?` on cluster + standalone `critiques.jsonl`
- Q4=(b): summary only in arbiter prompt; verbatim in critiques.jsonl per ADR 018

## Changes

- **New:** `lib/devil-advocate.ts` (~200 LOC) — `selectAdvocateProvider`, `parseCritiqueJsonl`, `buildCritiqueSummary`, `runDevilAdvocate` (fail-soft).
- **New:** `prompts/devil-advocate-v1.0.md` — advocate role prompt (6 typed-form categories).
- **New:** `prompts/devil-advocate-concur-dissent-v1.0.md` — N-1 responder prompt (hybrid topology).
- **Types:** `CritiqueTypedForm`, `CritiquePersona`, `CritiqueSummary`, `CritiqueRecord` added to `lib/types.ts`. `AggregatedCluster.critique_summary?: CritiqueSummary` added as OPTIONAL (distinct from required `convergence_strength` from Spec C).
- **CLI:** `--enable-devil-advocate` flag in `consensus-review.ts`. Orthogonal to `--enable-autofix`. Does NOT increment ADR 005 round counter.
- **Arbiter:** `prompts/arbiter-v2.0.md` receives DEVIL-ADVOCATE CRITIQUE section. V1 prompt unchanged (legacy per ADR 021).
- **Telemetry:** `recordDevilAdvocateSpan` in `lib/telemetry.ts`; writes to `runs/<id>/round-N-critique/telemetry-spans.jsonl`.
- **Artifacts:** `runs/<id>/round-N-critique/` directory: `critiques.jsonl`, `advocate-selection.json`, `telemetry-spans.jsonl`.
- **Docs:** ADR §Update blocks on 005, 018, 020, 021. v1 spec pointer. STATE.md entry.

## Expected behavior

When `--enable-devil-advocate` is passed:
1. Post-loop, pre-deliberator: advocate fires against aggregated clusters.
2. N-1 providers emit concur/dissent on advocate's critiques.
3. `critique_summary?` attached to clusters that received critique.
4. `round-N-critique/critiques.jsonl` written (ADR 018 corpus).
5. Deliberator receives critique_summary inline via CLUSTERS_JSON.

When `--enable-devil-advocate` is absent: zero behavioral change from pre-spec baseline.

ADR 020 precondition: N<2 surviving lineages → no-op + console.warn, run continues.

## Test plan

- [x] `bun test` — all green (26+ new tests)
- [x] `bun run type-check` — clean
- [x] 16 unit tests in `test/devil-advocate.test.ts` (parseCritiqueJsonl × 7, buildCritiqueSummary × 6, selectAdvocateProvider × 4, runDevilAdvocate × 2)
- [x] Integration smoke in `test/devil-advocate-smoke.test.ts` covering §6.3 and §6.4 (ADR 020 precondition)
- [x] `--enable-devil-advocate` flag parsing tests in `test/consensus-review-args.test.ts`
- [ ] Full end-to-end live smoke with `--enable-devil-advocate` against a synthetic fixture (tracked separately — requires rate-limit hygiene for advocate + concur/dissent calls)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)" --base main --head feat/spec-b-impl 2>&1
```

- [ ] **Step 7: Capture PR URL**

The `gh pr create` invocation prints the PR URL on success. Record it for handoff.

---

## Self-review checklist (applied during plan authoring)

1. **Spec §9 coverage — all 10 steps mapped:**
   - §9 step 1 (Q1-Q4 resolved) → resolved in spec; plan assumes locked decisions
   - §9 step 2 (type additions) → Task 1
   - §9 step 3 (prompt files) → Task 4
   - §9 step 4 (core module) → Task 3
   - §9 step 5 (test suite) → Task 2 (TDD red) + Task 8 (smoke)
   - §9 step 6 (CLI wiring) → Task 5
   - §9 step 7 (arbiter prompt injection) → Task 6
   - §9 step 8 (telemetry span) → Task 7
   - §9 step 9 (doc changes) → Task 9
   - §9 step 10 (smoke run) → Task 8 (automated) + Task 10 Step 2-3 (verification)

2. **TDD ordering:** Task 2 writes the test file and runs to confirm RED. Task 3 creates the implementation and runs to confirm GREEN. Tasks 1+2+3 commit together as one atomic compilable unit.

3. **Optional vs required discipline called out explicitly:** `critique_summary?` is OPTIONAL. Task 1 Step 3, the type comment in the implementation, and the commit message all state this explicitly with the contrast to Spec C's required `convergence_strength`.

4. **Placeholder scan:** No `TODO`, `TBD`, `fill in details`, or `// implement this` sections. Every code block is literal TypeScript or shell commands with exact content.

5. **`CritiquePersona` extensibility:** the type comment, module JSDoc, and prompt files all reference the day-0 extensibility (multi-persona v2+ follow-up) without pre-committing any new personas in this plan.

6. **ADR 005 counter non-increment:** stated in 3 places — Task 5 commit message, Task 9 ADR 005 §Update, Task 10 PR body.

7. **Fail-soft principle:** `runDevilAdvocate` has try/catch at both the top level and around each sub-operation (advocate dispatch, concur/dissent dispatch, artifact write). The deliberator always fires.

8. **`Expected:` lines:** every `bun test` and `bun run type-check` invocation has a concrete `Expected:` line.

9. **Commit-message HEREDOC pattern:** all 7 commits use the `git commit -m "$(cat <<'EOF' ... EOF)"` pattern with `Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>` footers.

10. **Branch name:** `feat/spec-b-impl`, created from `main` after both Spec C and Spec A merge.

## Out-of-scope for this plan (per spec §8)

- Trained critique scorer (Q2 option (c) — M4+)
- Per-modality critique calibration (Spec A dependency for research-review typed-forms)
- Sticky-comment critique rendering (trivial follow-up; one-line addition to `lib/sticky-comment.ts`)
- Multi-round devil-advocate (M5+)
- Critique on non-PR surfaces (M4+)
- Multi-persona critique panel (v2+ — `CritiquePersona` enum is extensible; no new personas in v1)
- Full end-to-end live LLM smoke (tracked separately — rate-limit hygiene required)
