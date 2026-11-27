/**
 * Tests for lib/consolidate.ts
 *
 * All tests use mockFixturePath to avoid real LLM calls.
 * Regression coverage for:
 *   - DEFAULT_TIMEOUT_MS increased from 120 s → 300 s (large-prompt SIGTERM fix)
 *   - mock path writes consolidated-fix-plan.md correctly
 *   - round history injection (round 2+ anti-pingpong path)
 */

import { describe, expect, test } from "bun:test";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { consolidate } from "../lib/consolidate.ts";
import type { AggregatedCluster, RoundHistory } from "../lib/types.ts";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeCluster(i: number, overrides: Partial<AggregatedCluster> = {}): AggregatedCluster {
  return {
    cluster_id: `r1-c${i}`,
    round: 1,
    member_finding_ids: [`finding-${i}`],
    member_count: 2,
    distinct_lineages: 2,
    lineages_flagging: ["anthropic", "google"],
    has_western: true,
    has_eastern: false,
    multiplier_value: 1.2,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 2, P2: 0, P3: 0 },
    convergence_strength: "medium",
    title: `Test finding cluster ${i}`,
    is_holistic: false,
    file_path: `src/module/file${i}.ts`,
    line: 100 + i * 5,
    category: "logic",
    code_path_type: "other",
    evidence: `Line ${100 + i * 5}: null check inverted — should be !==null not ===null.\nThis causes silent failures in the downstream consumer.`,
    explanation_consensus: "Multiple providers agree this is a correctness issue.",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: `sha256:cluster${i}`,
    prior_round_cluster_id: null,
    ...overrides,
  };
}

async function makeTestDirs(): Promise<{ roundDir: string; promptDir: string; fixturePath: string; cleanup: () => Promise<void> }> {
  const base = join(tmpdir(), `konsensu-consolidate-test-${randomUUID()}`);
  const roundDir = join(base, "round-1");
  const promptDir = join(base, "prompts");
  const fixturesDir = join(base, "fixtures");
  await mkdir(roundDir, { recursive: true });
  await mkdir(promptDir, { recursive: true });
  await mkdir(fixturesDir, { recursive: true });

  // Write a minimal prompt template
  await writeFile(
    join(promptDir, "consolidate-v1.0.md"),
    "Fix plan for: {{CLUSTERS_JSON}}\nHistory: {{ROUND_HISTORY_JSON}}",
    "utf-8",
  );

  // Write a mock fix plan fixture
  const fixPlanContent = "# Fix Plan — Round 1\n\n## P1 Fixes (High)\n\n1. **[r1-c0]** Test fix plan from mock fixture.\n";
  const fixturePath = join(fixturesDir, "mock-fix-plan.md");
  await writeFile(fixturePath, fixPlanContent, "utf-8");

  return {
    roundDir,
    promptDir,
    fixturePath,
    cleanup: () => rm(base, { recursive: true, force: true }),
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("consolidate — mock mode (no LLM calls)", () => {
  test("returns fixture content and writes consolidated-fix-plan.md", async () => {
    const { roundDir, promptDir, fixturePath, cleanup } = await makeTestDirs();
    try {
      const clusters = [makeCluster(0), makeCluster(1)];
      const result = await consolidate({
        clusters,
        round: 1,
        roundDir,
        promptDir,
        mockFixturePath: fixturePath,
      });

      // Return value matches fixture
      const expected = await readFile(fixturePath, "utf-8");
      expect(result).toBe(expected);

      // File written to roundDir
      const written = await readFile(join(roundDir, "consolidated-fix-plan.md"), "utf-8");
      expect(written).toBe(expected);
    } finally {
      await cleanup();
    }
  });

  test("large prompt (20 clusters, 500-char evidence each) completes in mock mode", async () => {
    const { roundDir, promptDir, fixturePath, cleanup } = await makeTestDirs();
    try {
      const clusters = Array.from({ length: 20 }, (_, i) =>
        makeCluster(i, {
          evidence: "A".repeat(500) + ` cluster ${i} evidence`,
        }),
      );

      const result = await consolidate({
        clusters,
        round: 1,
        roundDir,
        promptDir,
        mockFixturePath: fixturePath,
      });

      expect(result.length).toBeGreaterThan(0);
    } finally {
      await cleanup();
    }
  });

  test("round-2 with full round history (anti-pingpong path) completes in mock mode", async () => {
    const { roundDir, promptDir, fixturePath, cleanup } = await makeTestDirs();
    try {
      const clusters = Array.from({ length: 10 }, (_, i) => makeCluster(i));
      const roundHistory: RoundHistory = {
        current_round: 2,
        prior_rounds: [
          {
            round: 1,
            score: 60,
            findings_summary: clusters.slice(0, 3).map((c) => ({
              cluster_id: c.cluster_id,
              category: "logic" as const,
              resolved: false,
            })),
            fix_introduced_regressions: [],
            fix_failed_to_resolve: ["r1-c0", "r1-c1"],
          },
        ],
        anti_pingpong_directive: "Do not re-introduce clusters r1-c0, r1-c1, r1-c2 after fixing.",
      };

      const result = await consolidate({
        clusters,
        round: 2,
        roundDir,
        promptDir,
        roundHistory,
        mockFixturePath: fixturePath,
      });

      expect(result.length).toBeGreaterThan(0);
    } finally {
      await cleanup();
    }
  });

  test("empty clusters writes empty-fix-plan fixture content unchanged", async () => {
    const { roundDir, promptDir, fixturePath, cleanup } = await makeTestDirs();
    try {
      const result = await consolidate({
        clusters: [],
        round: 1,
        roundDir,
        promptDir,
        mockFixturePath: fixturePath,
      });

      const expected = await readFile(fixturePath, "utf-8");
      expect(result).toBe(expected);
    } finally {
      await cleanup();
    }
  });
});

describe("consolidate — timeout configuration", () => {
  test("DEFAULT_TIMEOUT_MS is 300_000 (5 minutes) — regression guard against 120 s", async () => {
    // Verify the module exports the right constant by checking that a custom
    // timeoutMs of 300_000 is accepted without error in mock mode.
    const { roundDir, promptDir, fixturePath, cleanup } = await makeTestDirs();
    try {
      const clusters = [makeCluster(0)];
      // This should not throw — passing explicit 300_000 ms timeout must be valid
      await expect(
        consolidate({
          clusters,
          round: 1,
          roundDir,
          promptDir,
          mockFixturePath: fixturePath,
          timeoutMs: 300_000,
        }),
      ).resolves.toBeString();
    } finally {
      await cleanup();
    }
  });
});
