import { describe, expect, test, afterEach } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { backtest, discoverRunDirs, replayRun } from "../lib/backtest.ts";
import type { AggregatedCluster, ScoreJson } from "../lib/types.ts";

// ── Fixture helpers ────────────────────────────────────────────────────────────

const dirs: string[] = [];

async function mkRound(
  base: string,
  round: number,
  clusters: AggregatedCluster[],
  score: ScoreJson,
): Promise<void> {
  const roundDir = join(base, `round-${round}`);
  await mkdir(roundDir, { recursive: true });
  await writeFile(join(roundDir, "aggregated.jsonl"), clusters.map((c) => JSON.stringify(c)).join("\n"), "utf-8");
  await writeFile(join(roundDir, "score.json"), JSON.stringify(score), "utf-8");
}

async function mkRunDir(clusters: AggregatedCluster[], score: ScoreJson): Promise<string> {
  const base = join(tmpdir(), `konsensu-bt-${randomUUID()}`);
  dirs.push(base);
  await mkRound(base, 1, clusters, score);
  return base;
}

afterEach(async () => {
  for (const d of dirs.splice(0)) {
    await rm(d, { recursive: true, force: true });
  }
});

function makeCluster(severity: AggregatedCluster["severity_consensus"], multiplier = 1.0): AggregatedCluster {
  return {
    cluster_id: randomUUID().slice(0, 8),
    severity_consensus: severity,
    multiplier_value: multiplier,
    file_path: "src/foo.py",
    line_start: 10,
    category: "logic_error",
    patch_applied: null,
    affected_code_changed: null,
    provider_ids: ["claude"],
  } as unknown as AggregatedCluster;
}

function makeScore(clusters: AggregatedCluster[], round = 1, scoreDeltaFromPrev: number | null = null): ScoreJson {
  const subtotal = Math.max(
    0,
    100 - clusters.reduce((s, c) => {
      const w = { P0: 40, P1: 15, P2: 5, P3: 1 }[c.severity_consensus] ?? 0;
      return s + w * c.multiplier_value;
    }, 0),
  );
  const p0p1 = clusters.filter((c) => c.severity_consensus === "P0" || c.severity_consensus === "P1").map((c) => c.cluster_id);
  return {
    round,
    base_score: { starting: 100, severity_penalty: 100 - subtotal, components: [], improvement_bonus: 0, subtotal },
    arbiter_adjustment: null,
    final_score: null,
    decision_inputs: {
      plateau_delta: 5,
      merge_threshold: 80,
      max_rounds: 3,
      current_round: round,
      unresolved_p0_p1_count: p0p1.length,
      unresolved_p0_p1_clusters: p0p1,
      score_delta_from_prev_round: scoreDeltaFromPrev,
    },
  };
}

// ── discoverRunDirs ────────────────────────────────────────────────────────────

describe("discoverRunDirs", () => {
  test("finds literal run dir by path", async () => {
    const c = makeCluster("P1");
    const runDir = await mkRunDir([c], makeScore([c]));
    const found = await discoverRunDirs(runDir);
    expect(found).toHaveLength(1);
    expect(found[0]).toBe(runDir);
  });

  test("returns empty for non-existent path (no glob chars)", async () => {
    const found = await discoverRunDirs("/____nonexistent____/path");
    expect(found).toHaveLength(0);
  });

  test("returns empty for glob with no matches", async () => {
    const found = await discoverRunDirs("/____nonexistent____/*/");
    expect(found).toHaveLength(0);
  });

  test("returns dirs sorted alphabetically for determinism", async () => {
    // Two run dirs — names differ only in last char so alphabetic order is predictable
    const base = join(tmpdir(), `konsensu-bt-sort-${randomUUID()}`);
    dirs.push(base);
    const dirA = join(base, "run-aaa");
    const dirB = join(base, "run-zzz");
    const c = makeCluster("P2");
    await mkRound(dirA, 1, [c], makeScore([c]));
    await mkRound(dirB, 1, [c], makeScore([c]));
    const found = await discoverRunDirs(join(base, "*/"));
    expect(found).toHaveLength(2);
    expect(found[0]!.endsWith("run-aaa") || found[0]!.endsWith("run-aaa/")).toBe(true);
    expect(found[1]!.endsWith("run-zzz") || found[1]!.endsWith("run-zzz/")).toBe(true);
  });
});

// ── replayRun — score changes ──────────────────────────────────────────────────

describe("replayRun", () => {
  test("returns null for dir without aggregated.jsonl", async () => {
    const emptyDir = join(tmpdir(), `konsensu-bt-empty-${randomUUID()}`);
    dirs.push(emptyDir);
    await mkdir(emptyDir, { recursive: true });
    const result = await replayRun(emptyDir, { againstRunsGlob: "", allowLlmCalls: false });
    expect(result).toBeNull();
  });

  test("originalScore matches stored subtotal", async () => {
    const clusters = [makeCluster("P1", 1.3)]; // P1×1.3 = 19.5 → score 80.5
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    const result = await replayRun(runDir, { againstRunsGlob: "", allowLlmCalls: false });
    expect(result).not.toBeNull();
    expect(result!.originalScore).toBeCloseTo(80.5, 1);
  });

  test("severity weight override changes backtestScore", async () => {
    const clusters = [makeCluster("P0")]; // default P0=40 → score 60
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    const result = await replayRun(runDir, {
      againstRunsGlob: "",
      allowLlmCalls: false,
      severityWeights: { P0: 20 }, // P0=20 → score 80
    });
    expect(result!.originalScore).toBeCloseTo(60, 1);
    expect(result!.backtestScore).toBeCloseTo(80, 1);
    expect(result!.scoreDelta).toBeCloseTo(20, 1);
  });

  test("no P0/P1 clusters → arbiter_eligible regardless of weights", async () => {
    const clusters = [makeCluster("P2")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    const result = await replayRun(runDir, {
      againstRunsGlob: "",
      allowLlmCalls: false,
      severityWeights: { P2: 999 },
    });
    // unresolved_p0_p1_count=0 gate fires before round/plateau checks
    expect(result!.originalDecision).toBe("arbiter_eligible");
    expect(result!.backtestDecision).toBe("arbiter_eligible");
    expect(result!.decisionChanged).toBe(false);
  });

  test("plateauDelta override affects loop re-evaluation", async () => {
    // Round 2 with delta=3, plateau_delta=5 → |3|<5 → plateau_detected → halt
    const clusters = [makeCluster("P1")];
    const score = makeScore(clusters, 2, 3);
    const runDir = await mkRunDir(clusters, score);

    const original = await replayRun(runDir, { againstRunsGlob: "", allowLlmCalls: false });
    expect(original!.originalDecision).toBe("halt");

    // Lower plateauDelta to 2 → |3|≥2 → progress → continue
    const bt = await replayRun(runDir, { againstRunsGlob: "", allowLlmCalls: false, plateauDelta: 2 });
    expect(bt!.backtestDecision).toBe("continue");
    expect(bt!.decisionChanged).toBe(true);
  });

  test("non-contiguous rounds throw an error with gap description", async () => {
    // Simulate a run where round-2 was manually deleted after round-3 was created.
    const base = join(tmpdir(), `konsensu-bt-gap-${randomUUID()}`);
    dirs.push(base);
    const c = makeCluster("P1");
    // Create round-1 and round-3, but NOT round-2
    await mkRound(base, 1, [c], makeScore([c], 1, null));
    await mkRound(base, 3, [c], makeScore([c], 3, null));
    await expect(replayRun(base, { againstRunsGlob: "", allowLlmCalls: false })).rejects.toThrow(
      "non-contiguous",
    );
  });

  test("multi-round: weight shift that shrinks delta below plateauDelta flips decision to halt", async () => {
    // This is the decision-level regression guard for the priorScore chain.
    // Scenario: P0 weight drops 40→10, inflating round-1 score 60→90.
    //   Round 2 P1 score: original 85, backtest 95 (P1=5).
    //   Correct backtest delta = 95 - 90 = 5   < plateauDelta 20 → halt
    //   Buggy   backtest delta = 95 - 60 = 35  ≥ plateauDelta 20 → continue (WRONG)
    // If replayRun regresses to using original priorScore, this test fails.
    const base = join(tmpdir(), `konsensu-bt-decision-${randomUUID()}`);
    dirs.push(base);

    const r1clusters = [makeCluster("P0")];          // original score 60, backtest 90 (P0=10)
    await mkRound(base, 1, r1clusters, makeScore(r1clusters, 1, null));

    const r2clusters = [makeCluster("P1")];          // original score 85, backtest 95 (P1=5)
    const r2score = makeScore(r2clusters, 2, 25);    // stored original delta = 85-60 = 25
    await mkRound(base, 2, r2clusters, r2score);

    const result = await replayRun(base, {
      againstRunsGlob: "",
      allowLlmCalls: false,
      severityWeights: { P0: 10, P1: 5 },
      plateauDelta: 20,
    });

    expect(result).not.toBeNull();
    // Original decision: stored plateau_delta=5, stored delta=25 → |25|≥5 → continue
    expect(result!.originalDecision).toBe("continue");
    // Backtest decision: correct priorScore=90, delta=5 → |5|<20 → plateau → halt
    expect(result!.backtestDecision).toBe("halt");
    expect(result!.decisionChanged).toBe(true);
  });

  test("multi-round: priorScore uses backtest weights not original weights", async () => {
    // Round 1: P0 with default weights → score 60
    // Round 2: P1 with default weights → score 85, delta from 60 = +25
    // With P0 weight=20 for round 1 → backtestScore for round 1 = 80
    // With P1 weight=5 for round 2  → backtestScore for round 2 = 95, delta from 80 = +15
    // (if priorScore were mixed, delta would be 95-60=+35, incorrect)
    const base = join(tmpdir(), `konsensu-bt-multi-${randomUUID()}`);
    dirs.push(base);

    const r1clusters = [makeCluster("P0")]; // score 60 original, 80 with P0=20
    const r1score = makeScore(r1clusters, 1, null);
    await mkRound(base, 1, r1clusters, r1score);

    const r2clusters = [makeCluster("P1")]; // score 85 original, 95 with P1=5
    const r2score = makeScore(r2clusters, 2, 25); // stored delta=25 (original: 85-60)
    await mkRound(base, 2, r2clusters, r2score);

    const bt = await replayRun(base, {
      againstRunsGlob: "",
      allowLlmCalls: false,
      severityWeights: { P0: 20, P1: 5 },
    });

    expect(bt).not.toBeNull();
    expect(bt!.roundsFound).toBe(2);
    // Original last-round score is 85 (P1 default weight)
    expect(bt!.originalScore).toBeCloseTo(85, 1);
    // Backtest last-round score: P1×1.0×5 = 5 penalty → 95
    expect(bt!.backtestScore).toBeCloseTo(95, 1);
    // The delta stored in score_delta_from_prev_round should use backtest priorScore (80),
    // not original (60) — this is the key multi-round correctness check
    expect(bt!.scoreDelta).toBeCloseTo(10, 1); // 95 - 85
  });
});

// ── backtest — gate and output ─────────────────────────────────────────────────

describe("backtest", () => {
  test("throws without --allow-llm-calls when --prompt is set", async () => {
    const clusters = [makeCluster("P2")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    await expect(
      backtest({ againstRunsGlob: runDir, promptVersion: "review-v1.1", allowLlmCalls: false }),
    ).rejects.toThrow("--allow-llm-calls");
  });

  test("throws 'not yet implemented' when --prompt + --allow-llm-calls (re-fanout stub)", async () => {
    const clusters = [makeCluster("P2")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    await expect(
      backtest({ againstRunsGlob: runDir, promptVersion: "review-v1.1", allowLlmCalls: true }),
    ).rejects.toThrow("not yet implemented");
  });

  test("throws when no runs match glob", async () => {
    await expect(
      backtest({ againstRunsGlob: "/____nonexistent____/*/", allowLlmCalls: false }),
    ).rejects.toThrow("no run dirs matched");
  });

  test("replay: writes diff-summary.md and aggregate-stats.json", async () => {
    const clusters = [makeCluster("P1", 1.3)];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    const outDir = join(tmpdir(), `konsensu-bt-out-${randomUUID()}`);
    dirs.push(outDir);

    const result = await backtest({ againstRunsGlob: runDir, allowLlmCalls: false, outputDir: outDir });

    expect(result.mode).toBe("replay");
    expect(result.runsProcessed).toBe(1);
    expect(await Bun.file(join(outDir, "diff-summary.md")).exists()).toBe(true);
    expect(await Bun.file(join(outDir, "aggregate-stats.json")).exists()).toBe(true);
  });

  test("aggregate-stats.json does not include per-run array", async () => {
    const clusters = [makeCluster("P1")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    const outDir = join(tmpdir(), `konsensu-bt-out-${randomUUID()}`);
    dirs.push(outDir);

    await backtest({ againstRunsGlob: runDir, allowLlmCalls: false, outputDir: outDir });

    const stats = JSON.parse(await Bun.file(join(outDir, "aggregate-stats.json")).text());
    expect(stats).not.toHaveProperty("runs");
    expect(stats).toHaveProperty("aggregateStats");
    expect(stats).toHaveProperty("backtestId");
  });

  test("throws for negative severity weight", async () => {
    const clusters = [makeCluster("P1")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    await expect(
      backtest({ againstRunsGlob: runDir, allowLlmCalls: false, severityWeights: { P1: -5 } }),
    ).rejects.toThrow("invalid severity weight");
  });

  test("throws for NaN severity weight", async () => {
    const clusters = [makeCluster("P0")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    await expect(
      backtest({ againstRunsGlob: runDir, allowLlmCalls: false, severityWeights: { P0: NaN } }),
    ).rejects.toThrow("invalid severity weight");
  });

  test("throws for non-positive plateauDelta", async () => {
    const clusters = [makeCluster("P2")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    await expect(
      backtest({ againstRunsGlob: runDir, allowLlmCalls: false, plateauDelta: 0 }),
    ).rejects.toThrow("invalid plateauDelta");
  });

  test("throws for Infinity plateauDelta", async () => {
    const clusters = [makeCluster("P2")];
    const runDir = await mkRunDir(clusters, makeScore(clusters));
    await expect(
      backtest({ againstRunsGlob: runDir, allowLlmCalls: false, plateauDelta: Infinity }),
    ).rejects.toThrow("invalid plateauDelta");
  });

  test("aggregate stats are correct across two separate runs", async () => {
    const c1 = [makeCluster("P0")]; // score 60
    const c2 = [makeCluster("P2")]; // score 95
    const outDir = join(tmpdir(), `konsensu-bt-out-${randomUUID()}`);
    dirs.push(outDir);

    const [d1, d2] = await Promise.all([mkRunDir(c1, makeScore(c1)), mkRunDir(c2, makeScore(c2))]);
    const r1 = await backtest({ againstRunsGlob: d1, allowLlmCalls: false, outputDir: outDir });
    const r2 = await backtest({ againstRunsGlob: d2, allowLlmCalls: false, outputDir: outDir });

    expect(r1.aggregateStats.avgOriginalScore).toBeCloseTo(60, 0);
    expect(r2.aggregateStats.avgOriginalScore).toBeCloseTo(95, 0);
  });
});
