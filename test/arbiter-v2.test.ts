/**
 * Unit tests for Verdict V2 (per ADR 021 + redesign spec 2026-05-10).
 *
 * Covers:
 *   - runArbiter dispatch via useV2 flag (mock path, no real LLM)
 *   - V2 verdict parsing for all 4 verdict values
 *   - Invalid verdict rejection
 *   - Confidence clamping to [0, 1]
 *   - Adjustment sign correctness per verdict type
 *   - blocking_findings / advisory_findings array handling
 *   - prompt_version discriminant correctness
 *   - sticky-comment status line rendering for V2 verdicts
 *
 * Layer: 1 (unit) per spec §4.2.
 */

import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runArbiter } from "../lib/arbiter.ts";
import { buildStickyComment } from "../lib/sticky-comment.ts";
import { isVerdictV2 } from "../lib/types.ts";
import type {
  AggregatedCluster,
  RoundHistory,
  ScoreJson,
  VerdictV2,
  VerdictV2Decision,
} from "../lib/types.ts";

function makeRunDir(): string {
  return mkdtempSync(join(tmpdir(), "konsensu-test-arbiter-v2-"));
}

function makePromptDir(): string {
  // Tests don't invoke claude; they use mockFixturePath. Prompt dir is required
  // by the signature but unused in mock mode.
  return join(import.meta.dir, "..", "prompts");
}

function makeMockFixture(verdict: Partial<VerdictV2>): string {
  const dir = makeRunDir();
  const path = join(dir, "mock-verdict.json");
  writeFileSync(path, JSON.stringify(verdict), "utf-8");
  return path;
}

function emptyRoundHistory(): RoundHistory {
  return { current_round: 1, prior_rounds: [], anti_pingpong_directive: "" };
}

function makeScoreJson(p0p1Count: number = 0): ScoreJson {
  return {
    round: 1,
    base_score: { starting: 100, severity_penalty: 0, components: [], improvement_bonus: 0, subtotal: 100 },
    arbiter_adjustment: null,
    final_score: null,
    decision_inputs: {
      plateau_delta: 5,
      merge_threshold: 85,
      max_rounds: 3,
      current_round: 1,
      unresolved_p0_p1_count: p0p1Count,
      unresolved_p0_p1_clusters: [],
      score_delta_from_prev_round: null,
    },
  };
}

describe("runArbiter — V2 dispatch via useV2 flag", () => {
  test("V2 parses valid 'merge' verdict from mock fixture", async () => {
    const mockFixturePath = makeMockFixture({
      verdict: "merge",
      confidence: 0.92,
      reasoning: "PR is safe to merge; zero blocking findings.",
      blocking_findings: [],
      advisory_findings: [],
      prompt_version: "arbiter-v2.0",
    });
    const result = await runArbiter({
      clusters: [],
      roundHistory: emptyRoundHistory(),
      runDir: makeRunDir(),
      promptDir: makePromptDir(),
      mockFixturePath,
      useV2: true,
    });
    expect(isVerdictV2(result)).toBe(true);
    if (!isVerdictV2(result)) return; // type narrowing for TS
    expect(result.verdict).toBe("merge");
    expect(result.confidence).toBeCloseTo(0.92);
    expect(result.adjustment).toBeCloseTo(0.92 * 20); // +18.4 (positive sign)
    expect(result.blocking_findings).toEqual([]);
    expect(result.advisory_findings).toEqual([]);
    expect(result.prompt_version).toBe("arbiter-v2.0");
  });

  const cases: Array<{ verdict: VerdictV2Decision; expectedSign: number }> = [
    { verdict: "merge", expectedSign: +1 },
    { verdict: "merge_with_followup", expectedSign: +1 },
    { verdict: "block_pending_fixes", expectedSign: -1 },
    { verdict: "decline", expectedSign: -1 },
  ];

  for (const { verdict, expectedSign } of cases) {
    test(`V2 adjustment sign for '${verdict}' is ${expectedSign > 0 ? "+" : "-"}`, async () => {
      const mockFixturePath = makeMockFixture({
        verdict,
        confidence: 0.5,
        reasoning: "test",
        blocking_findings: [],
        advisory_findings: [],
        prompt_version: "arbiter-v2.0",
      });
      const result = await runArbiter({
        clusters: [],
        roundHistory: emptyRoundHistory(),
        runDir: makeRunDir(),
        promptDir: makePromptDir(),
        mockFixturePath,
        useV2: true,
      });
      expect(isVerdictV2(result)).toBe(true);
      expect(Math.sign(result.adjustment)).toBe(expectedSign);
      expect(Math.abs(result.adjustment)).toBeCloseTo(0.5 * 20);
    });
  }

  test("V2 rejects invalid verdict value", async () => {
    const mockFixturePath = makeMockFixture({
      verdict: "approve" as unknown as VerdictV2Decision, // V1 verdict, invalid for V2
      confidence: 0.9,
      reasoning: "test",
      blocking_findings: [],
      advisory_findings: [],
      prompt_version: "arbiter-v2.0",
    });
    await expect(
      runArbiter({
        clusters: [],
        roundHistory: emptyRoundHistory(),
        runDir: makeRunDir(),
        promptDir: makePromptDir(),
        mockFixturePath,
        useV2: true,
      }),
    ).rejects.toThrow(/invalid verdict/i);
  });

  test("V2 clamps out-of-range confidence", async () => {
    const mockFixturePath = makeMockFixture({
      verdict: "merge",
      confidence: 1.5, // out of [0, 1]
      reasoning: "test",
      blocking_findings: [],
      advisory_findings: [],
      prompt_version: "arbiter-v2.0",
    });
    const result = await runArbiter({
      clusters: [],
      roundHistory: emptyRoundHistory(),
      runDir: makeRunDir(),
      promptDir: makePromptDir(),
      mockFixturePath,
      useV2: true,
    });
    expect(result.confidence).toBe(1);
  });

  test("V2 captures blocking_findings + advisory_findings arrays", async () => {
    const mockFixturePath = makeMockFixture({
      verdict: "block_pending_fixes",
      confidence: 0.85,
      reasoning: "Two blocking issues found.",
      blocking_findings: ["c1", "c2"],
      advisory_findings: ["c3"],
      prompt_version: "arbiter-v2.0",
    });
    const result = await runArbiter({
      clusters: [],
      roundHistory: emptyRoundHistory(),
      runDir: makeRunDir(),
      promptDir: makePromptDir(),
      mockFixturePath,
      useV2: true,
    });
    if (!isVerdictV2(result)) throw new Error("expected V2 verdict");
    expect(result.blocking_findings).toEqual(["c1", "c2"]);
    expect(result.advisory_findings).toEqual(["c3"]);
  });

  test("V1 dispatch (useV2:false default) still produces ArbiterVerdict", async () => {
    const mockFixturePath = makeMockFixture({
      verdict: "approve" as unknown as VerdictV2Decision,
      confidence: 0.9,
      reasoning: "ok",
      // V1 shape uses flagged_concerns, not blocking/advisory
      // Casting via unknown for testing isolation
    } as unknown as Partial<VerdictV2>);
    const result = await runArbiter({
      clusters: [],
      roundHistory: emptyRoundHistory(),
      fixDiffPath: makeMockFixture({}), // V1 requires fixDiffPath; mock-mode bypasses the read
      runDir: makeRunDir(),
      promptDir: makePromptDir(),
      mockFixturePath,
      // useV2 omitted → defaults to V1
    });
    expect(isVerdictV2(result)).toBe(false);
    expect(result.prompt_version).toBe("arbiter-v1.0");
  });
});

describe("buildStickyComment — V2 verdict status line", () => {
  function emptyClusters(): AggregatedCluster[] {
    return [];
  }

  function makeOpts(verdict?: VerdictV2) {
    return {
      prUrl: "https://github.com/org/repo/pull/1",
      round: 3,
      maxRounds: 3,
      score: makeScoreJson(0),
      clusters: emptyClusters(),
      verdict,
      runDir: makeRunDir(),
      runId: "test-run-id",
      totalActiveLineages: 5,
      dryRun: true,
    };
  }

  function makeV2(verdict: VerdictV2Decision, blocking: string[] = [], advisory: string[] = []): VerdictV2 {
    return {
      verdict,
      confidence: 0.88,
      reasoning: "test",
      blocking_findings: blocking,
      advisory_findings: advisory,
      adjustment: 0,
      prompt_version: "arbiter-v2.0",
    };
  }

  test("merge → ✅ Verdict: merge", () => {
    const md = buildStickyComment(makeOpts(makeV2("merge")));
    expect(md).toContain("✅ Verdict: merge");
    expect(md).toContain("confidence 0.88");
  });

  test("merge_with_followup with advisory count", () => {
    const md = buildStickyComment(makeOpts(makeV2("merge_with_followup", [], ["c5", "c6"])));
    expect(md).toContain("✅ Verdict: merge with follow-up");
    expect(md).toContain("2 advisory");
  });

  test("block_pending_fixes with blocking count", () => {
    const md = buildStickyComment(makeOpts(makeV2("block_pending_fixes", ["c1", "c2", "c3"], [])));
    expect(md).toContain("⚠️ Verdict: block pending fixes");
    expect(md).toContain("3 blocking");
  });

  test("decline", () => {
    const md = buildStickyComment(makeOpts(makeV2("decline", ["c1"])));
    expect(md).toContain("❌ Verdict: decline");
  });

  test("no verdict falls back to V1 status logic", () => {
    const md = buildStickyComment(makeOpts(undefined));
    // With unresolved_p0_p1_count=0 and no haltReason, falls back to legacy "✅ Arbiter approved"
    expect(md).toContain("✅ Arbiter approved");
  });
});
