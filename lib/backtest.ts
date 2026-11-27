/**
 * Backtesting framework — spec §2.8.
 *
 * Two modes (must never be confused):
 *   replay-only  — re-scores stored aggregated.jsonl with new params. Zero LLM calls.
 *   re-fanout    — re-dispatches providers against stored input-diff.patch. Costs quota.
 *                  Gated by opts.allowLlmCalls (throws if false AND if stub not yet wired).
 *
 * Replay supports:
 *   severityWeights — override P0/P1/P2/P3 weights
 *   plateauDelta    — override plateau_delta in loop re-evaluation (ADR 010 terminology)
 *
 * multiplierShape calibration is v1 (stored multiplier_value is already linearised;
 * re-computing log/sqrt requires raw voice-count data not stored in aggregated.jsonl).
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import type { AggregatedCluster, ScoreJson, Severity } from "./types.ts";
import { computeScore, SEVERITY_WEIGHT } from "./score.ts";
import { evaluateLoop, type LoopAction } from "./loop.ts";

export type SeverityWeights = Partial<Record<Severity, number>>;

export interface BacktestOpts {
  againstRunsGlob: string;
  promptVersion?: string;
  severityWeights?: SeverityWeights;
  /** Override plateau_delta for loop re-evaluation (ADR 010). */
  plateauDelta?: number;
  allowLlmCalls: boolean;
  outputDir?: string;
}

export interface BacktestRunResult {
  runId: string;
  roundsFound: number;
  originalScore: number;
  backtestScore: number;
  scoreDelta: number;
  originalDecision: LoopAction;
  backtestDecision: LoopAction;
  decisionChanged: boolean;
}

export interface BacktestAggregateStats {
  runsProcessed: number;
  decisionChanges: number;
  avgOriginalScore: number;
  avgBacktestScore: number;
  avgScoreDelta: number;
}

export interface BacktestResult {
  backtestId: string;
  mode: "replay" | "re-fanout";
  promptVersion: string | null;
  runsProcessed: number;
  runs: BacktestRunResult[];
  aggregateStats: BacktestAggregateStats;
}

// ── Discovery ──────────────────────────────────────────────────────────────────

/** Find run dirs matching glob by looking for the sentinel file inside each.
 *  Handles both literal paths (no glob chars) and real glob patterns. */
export async function discoverRunDirs(globPattern: string): Promise<string[]> {
  const sentinel = join("round-1", "aggregated.jsonl");
  const hasGlobChars = /[*?[\]{}]/.test(globPattern);

  if (!hasGlobChars) {
    // Literal path — just validate it's a real run dir
    const exists = await Bun.file(join(globPattern, "round-1", "aggregated.jsonl")).exists();
    return exists ? [globPattern] : [];
  }

  // Pattern has globs — scan relative to cwd, normalise separators for Bun.Glob
  const g = new Bun.Glob(globPattern.replace(/[\\/]?$/, "") + "/" + sentinel.replace(/\\/g, "/"));
  const dirs: string[] = [];
  try {
    for await (const match of g.scan(".")) {
      const suffixLen = sentinel.length + 1; // +1 for the path separator
      dirs.push(match.slice(0, match.length - suffixLen));
    }
  } catch {
    // glob root doesn't exist → no matches
  }
  return [...new Set(dirs)].sort();
}

// ── Per-run replay ─────────────────────────────────────────────────────────────

type RoundData = { round: number; clusters: AggregatedCluster[]; score: ScoreJson };

/** Read all rounds present in runDir (1-indexed, stops at first missing round).
 *  Throws if the sequence is non-contiguous (e.g. round-1 and round-3 exist but round-2 is
 *  missing), which would silently drop round data and corrupt multi-round replay. */
async function readAllRounds(runDir: string): Promise<RoundData[]> {
  const MAX_ROUNDS = 3;
  const rounds: RoundData[] = [];
  let gapAt: number | null = null;

  for (let r = 1; r <= MAX_ROUNDS; r++) {
    const roundDir = join(runDir, `round-${r}`);
    const exists = await Bun.file(join(roundDir, "aggregated.jsonl")).exists();
    if (!exists) {
      gapAt = r;
      // Continue scanning so we can detect rounds that exist past this gap.
      continue;
    }
    if (gapAt !== null) {
      // A round exists beyond a gap — non-contiguous sequence detected.
      const presentRounds = [...rounds.map((rd) => rd.round), r];
      throw new Error(
        `backtest: non-contiguous round sequence in ${runDir}: ` +
          `round-${gapAt} is missing but round-${r} exists ` +
          `(present: [${presentRounds.join(",")}])`,
      );
    }
    const raw = await readFile(join(roundDir, "aggregated.jsonl"), "utf-8");
    const clusters = raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as AggregatedCluster);
    const score = JSON.parse(await readFile(join(roundDir, "score.json"), "utf-8")) as ScoreJson;
    rounds.push({ round: r, clusters, score });
  }

  return rounds;
}

export async function replayRun(
  runDir: string,
  opts: BacktestOpts,
): Promise<BacktestRunResult | null> {
  const rounds = await readAllRounds(runDir);
  if (rounds.length === 0) return null;

  // Re-score all rounds sequentially so priorScore for round N uses the
  // backtest-weighted round-(N-1) subtotal, not the original weights.
  // (Bug if using original priorScore: mixed-weight delta corrupts plateau detection.)
  let priorBacktestScore: number | null = null;
  let lastBacktestScore: ScoreJson | null = null;

  for (const { round, clusters, score } of rounds) {
    const di = score.decision_inputs;
    lastBacktestScore = computeScore(
      clusters,
      round,
      di.merge_threshold,
      opts.plateauDelta ?? di.plateau_delta,
      di.max_rounds,
      priorBacktestScore,
      opts.severityWeights,
    );
    priorBacktestScore = lastBacktestScore.base_score.subtotal;
  }

  const lastRound = rounds[rounds.length - 1]!;
  const originalScore = lastRound.score.base_score.subtotal;
  const backtestScore = lastBacktestScore!.base_score.subtotal;

  const originalLoop = evaluateLoop(lastRound.score, lastRound.clusters);
  const backtestLoop = evaluateLoop(lastBacktestScore!, lastRound.clusters);

  return {
    runId: runDir.split(/[\\/]/).pop() ?? runDir,
    roundsFound: rounds.length,
    originalScore,
    backtestScore,
    scoreDelta: backtestScore - originalScore,
    originalDecision: originalLoop.action,
    backtestDecision: backtestLoop.action,
    decisionChanged: originalLoop.action !== backtestLoop.action,
  };
}

// ── Aggregate stats ────────────────────────────────────────────────────────────

function computeAggregateStats(runs: BacktestRunResult[]): BacktestAggregateStats {
  const n = runs.length;
  if (n === 0) {
    return { runsProcessed: 0, decisionChanges: 0, avgOriginalScore: 0, avgBacktestScore: 0, avgScoreDelta: 0 };
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    runsProcessed: n,
    decisionChanges: runs.filter((r) => r.decisionChanged).length,
    avgOriginalScore: r1(runs.reduce((s, r) => s + r.originalScore, 0) / n),
    avgBacktestScore: r1(runs.reduce((s, r) => s + r.backtestScore, 0) / n),
    avgScoreDelta: r1(runs.reduce((s, r) => s + r.scoreDelta, 0) / n),
  };
}

// ── Output writers ─────────────────────────────────────────────────────────────

function buildDiffSummary(result: BacktestResult, opts: BacktestOpts): string {
  const effectiveWeights = { ...SEVERITY_WEIGHT, ...opts.severityWeights };
  const lines = [
    `# Backtest diff summary`,
    ``,
    `**ID**: ${result.backtestId}  `,
    `**Mode**: ${result.mode}  `,
    `**Prompt**: ${result.promptVersion ?? "unchanged"}  `,
    `**Severity weights**: P0=${effectiveWeights.P0} P1=${effectiveWeights.P1} P2=${effectiveWeights.P2} P3=${effectiveWeights.P3}  `,
    `**plateau_delta override**: ${opts.plateauDelta ?? "preset default"}  `,
    ``,
    `## Per-run results`,
    ``,
    `| Run ID | Orig score | BT score | Δ | Orig decision | BT decision | Changed |`,
    `|--------|-----------|---------|---|---------------|-------------|---------|`,
    ...result.runs.map((r) =>
      `| ${r.runId} | ${r.originalScore.toFixed(1)} | ${r.backtestScore.toFixed(1)} | ${r.scoreDelta >= 0 ? "+" : ""}${r.scoreDelta.toFixed(1)} | ${r.originalDecision} | ${r.backtestDecision} | ${r.decisionChanged ? "**YES**" : "no"} |`,
    ),
    ``,
    `## Aggregate stats`,
    ``,
    `- Runs processed: ${result.aggregateStats.runsProcessed}`,
    `- Decision changes: ${result.aggregateStats.decisionChanges} / ${result.aggregateStats.runsProcessed}`,
    `- Avg original score: ${result.aggregateStats.avgOriginalScore}`,
    `- Avg backtest score: ${result.aggregateStats.avgBacktestScore}`,
    `- Avg score delta: ${result.aggregateStats.avgScoreDelta >= 0 ? "+" : ""}${result.aggregateStats.avgScoreDelta}`,
  ];
  return lines.join("\n");
}

// ── Main entry ─────────────────────────────────────────────────────────────────

export async function backtest(opts: BacktestOpts): Promise<BacktestResult> {
  const isRefanout = !!opts.promptVersion;

  if (isRefanout && !opts.allowLlmCalls) {
    throw new Error(
      `backtest: --prompt requires --allow-llm-calls (re-fanout costs quota). ` +
        `Pass --allow-llm-calls to confirm.`,
    );
  }
  if (isRefanout && opts.allowLlmCalls) {
    // Re-fanout stub: explicit failure so callers know this is not yet wired
    throw new Error(
      `backtest: re-fanout dispatch not yet implemented (Phase 8.3+). ` +
        `Only --severity-weights and --plateau-delta replay modes are available.`,
    );
  }

  // Validate override parameters at the entry boundary — bad values should fail loudly here
  // rather than producing subtly wrong scores deep in the replay loop.
  if (opts.severityWeights !== undefined) {
    for (const [sev, w] of Object.entries(opts.severityWeights)) {
      if (!Number.isFinite(w) || w < 0) {
        throw new Error(
          `backtest: invalid severity weight for ${sev}: ${w} (must be a non-negative finite number)`,
        );
      }
    }
  }
  if (opts.plateauDelta !== undefined) {
    if (!Number.isFinite(opts.plateauDelta) || opts.plateauDelta <= 0) {
      throw new Error(
        `backtest: invalid plateauDelta: ${opts.plateauDelta} (must be a positive finite number)`,
      );
    }
  }

  const runDirs = await discoverRunDirs(opts.againstRunsGlob);
  if (runDirs.length === 0) {
    throw new Error(`backtest: no run dirs matched "${opts.againstRunsGlob}"`);
  }

  const backtestId = `backtest-${randomUUID().slice(0, 8)}`;
  const runs: BacktestRunResult[] = [];
  for (const dir of runDirs) {
    const result = await replayRun(dir, opts);
    if (result) runs.push(result);
  }

  const aggregateStats = computeAggregateStats(runs);
  const backtestResult: BacktestResult = {
    backtestId,
    mode: "replay",
    promptVersion: null,
    runsProcessed: runs.length,
    runs,
    aggregateStats,
  };

  const outputDir = opts.outputDir ?? join("runs", backtestId);
  await mkdir(outputDir, { recursive: true });

  // aggregate-stats.json: exclude per-run array (can be large); keep summary fields
  const { runs: _runs, ...statsBody } = backtestResult;
  await writeFile(join(outputDir, "aggregate-stats.json"), JSON.stringify(statsBody, null, 2), "utf-8");
  await writeFile(join(outputDir, "diff-summary.md"), buildDiffSummary(backtestResult, opts), "utf-8");

  return backtestResult;
}
