/**
 * Tests for per-round deliberator firing per ADR 021 §Update 2026-05-12(b).
 *
 * Verifies that in a multi-round context, the per-round deliberator:
 *   1. Writes verdicts/round-N.json for each round it fires.
 *   2. Returns the latest round's verdict as the "current" verdict.
 *   3. Respects the arbiterGateOpen predicate (does not fire when closed).
 *
 * Tests use runPerRoundDeliberator() — the extracted helper exported from
 * consensus-review.ts — with mockFixturePath to avoid real LLM calls.
 */

import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

import { runPerRoundDeliberator } from "../consensus-review.ts";
import type { AggregatedCluster } from "../lib/types.ts";

function makeRunDir(): string {
  return mkdtempSync(join(tmpdir(), "konsensu-test-per-round-"));
}

function makePromptDir(): string {
  return join(import.meta.dir, "..", "prompts");
}

function makeMockVerdictFixture(runDir: string, verdict = "merge"): string {
  const path = join(runDir, "mock-verdict.json");
  writeFileSync(
    path,
    JSON.stringify({
      verdict,
      confidence: 0.88,
      reasoning: "mock deliberator output",
      blocking_findings: [],
      advisory_findings: [],
      prompt_version: "arbiter-v2.0",
    }),
    "utf-8",
  );
  return path;
}

function makeEmptyDiff(runDir: string): string {
  const path = join(runDir, "input.diff");
  writeFileSync(path, "--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-old\n+new\n", "utf-8");
  return path;
}

function emptyClusters(): AggregatedCluster[] {
  return [];
}

describe("runPerRoundDeliberator — per-round artifact writing", () => {
  test("fires for V2 gate-open and writes verdicts/round-N.json", async () => {
    const runDir = makeRunDir();
    const mockFixturePath = makeMockVerdictFixture(runDir);
    const inputDiffPath = makeEmptyDiff(runDir);

    const verdict = await runPerRoundDeliberator({
      round: 1,
      runDir,
      promptDir: makePromptDir(),
      clusters: emptyClusters(),
      lastFixDiffPath: undefined,
      inputDiffPath,
      arbiterGateOpen: true,
      useVerdictV2: true,
      mockArbiterFixturePath: mockFixturePath,
    });

    expect(verdict).not.toBeUndefined();
    expect(verdict?.verdict).toBe("merge");

    // Artifact written to verdicts/round-1.json
    const artifactPath = join(runDir, "verdicts", "round-1.json");
    expect(existsSync(artifactPath)).toBe(true);
    const written = JSON.parse(await readFile(artifactPath, "utf-8"));
    expect(written.verdict).toBe("merge");
    expect(written.prompt_version).toBe("arbiter-v2.0");
  });

  test("does not fire and returns undefined when gate is closed", async () => {
    const runDir = makeRunDir();
    const mockFixturePath = makeMockVerdictFixture(runDir);
    const inputDiffPath = makeEmptyDiff(runDir);

    const verdict = await runPerRoundDeliberator({
      round: 1,
      runDir,
      promptDir: makePromptDir(),
      clusters: emptyClusters(),
      lastFixDiffPath: undefined,
      inputDiffPath,
      arbiterGateOpen: false, // gate closed — deliberator must not fire
      useVerdictV2: true,
      mockArbiterFixturePath: mockFixturePath,
    });

    expect(verdict).toBeUndefined();

    // No artifact written
    const artifactPath = join(runDir, "verdicts", "round-1.json");
    expect(existsSync(artifactPath)).toBe(false);
  });

  test("writes distinct artifact files for rounds 1, 2, and 3", async () => {
    const runDir = makeRunDir();
    const inputDiffPath = makeEmptyDiff(runDir);

    const verdictsByRound = ["merge", "block_pending_fixes", "merge_with_followup"] as const;

    for (let round = 1; round <= 3; round++) {
      const mockFixturePath = join(runDir, `mock-r${round}.json`);
      writeFileSync(
        mockFixturePath,
        JSON.stringify({
          verdict: verdictsByRound[round - 1],
          confidence: 0.7 + round * 0.05,
          reasoning: `round ${round} deliberation`,
          blocking_findings: [],
          advisory_findings: [],
          prompt_version: "arbiter-v2.0",
        }),
        "utf-8",
      );

      const verdict = await runPerRoundDeliberator({
        round,
        runDir,
        promptDir: makePromptDir(),
        clusters: emptyClusters(),
        lastFixDiffPath: undefined,
        inputDiffPath,
        arbiterGateOpen: true,
        useVerdictV2: true,
        mockArbiterFixturePath: mockFixturePath,
      });

      expect(verdict?.verdict).toBe(verdictsByRound[round - 1]);
    }

    // All 3 round artifacts exist with correct verdicts
    for (let round = 1; round <= 3; round++) {
      const artifactPath = join(runDir, "verdicts", `round-${round}.json`);
      expect(existsSync(artifactPath)).toBe(true);
      const written = JSON.parse(await readFile(artifactPath, "utf-8"));
      expect(written.verdict).toBe(verdictsByRound[round - 1]);
    }
  });

  test("latest round verdict overwrites prior in returned value (sticky-comment semantics)", async () => {
    // Simulates the accumulation pattern: arbiterVerdict variable
    // in the main loop holds the LATEST round's verdict.
    const runDir = makeRunDir();
    const inputDiffPath = makeEmptyDiff(runDir);

    let latestVerdict: Awaited<ReturnType<typeof runPerRoundDeliberator>> = undefined;

    for (const [round, v] of [
      [1, "block_pending_fixes"],
      [2, "merge"],
    ] as const) {
      const mockFixturePath = join(runDir, `mock-r${round}.json`);
      writeFileSync(
        mockFixturePath,
        JSON.stringify({
          verdict: v,
          confidence: 0.8,
          reasoning: "test",
          blocking_findings: [],
          advisory_findings: [],
          prompt_version: "arbiter-v2.0",
        }),
        "utf-8",
      );
      const result = await runPerRoundDeliberator({
        round,
        runDir,
        promptDir: makePromptDir(),
        clusters: emptyClusters(),
        lastFixDiffPath: undefined,
        inputDiffPath,
        arbiterGateOpen: true,
        useVerdictV2: true,
        mockArbiterFixturePath: mockFixturePath,
      });
      if (result !== undefined) latestVerdict = result;
    }

    // After 2 rounds, latestVerdict holds round-2's verdict ("merge")
    expect(latestVerdict?.verdict).toBe("merge");

    // But round-1 artifact still records the original round-1 verdict
    const r1 = JSON.parse(await readFile(join(runDir, "verdicts", "round-1.json"), "utf-8"));
    expect(r1.verdict).toBe("block_pending_fixes");
  });

  test("V1 gate-open fires arbiter and writes artifact", async () => {
    const runDir = makeRunDir();
    const inputDiffPath = makeEmptyDiff(runDir);

    // V1 fixture — approve/decline shape
    const mockFixturePath = join(runDir, "mock-v1.json");
    writeFileSync(
      mockFixturePath,
      JSON.stringify({
        verdict: "approve",
        confidence: 0.9,
        reasoning: "V1 arbiter",
        flagged_concerns: [],
        prompt_version: "arbiter-v1.0",
      }),
      "utf-8",
    );

    const verdict = await runPerRoundDeliberator({
      round: 3,
      runDir,
      promptDir: makePromptDir(),
      clusters: emptyClusters(),
      lastFixDiffPath: inputDiffPath, // V1 requires fixDiffPath
      inputDiffPath,
      arbiterGateOpen: true,
      useVerdictV2: false, // V1 path
      mockArbiterFixturePath: mockFixturePath,
    });

    expect(verdict).not.toBeUndefined();
    expect(verdict?.verdict).toBe("approve");

    // Artifact written to verdicts/round-3.json
    const artifactPath = join(runDir, "verdicts", "round-3.json");
    expect(existsSync(artifactPath)).toBe(true);
  });
});
