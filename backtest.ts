#!/usr/bin/env bun
/**
 * konsensu backtest — replay prior runs with new scoring parameters.
 *
 * Usage:
 *   bun backtest.ts --against-runs "runs/2026-05-*" [flags]
 *
 * Flags:
 *   --against-runs <glob>        Required. Glob matching run directories.
 *   --severity-weights <json>    JSON object e.g. '{"P0":20,"P1":10}'
 *   --plateau-delta <n>          Override plateau_delta for loop re-evaluation (ADR 010).
 *   --prompt <version>           New prompt version (re-fanout — not yet implemented).
 *   --allow-llm-calls            Required with --prompt (re-fanout costs quota).
 *   --output <dir>               Output directory (default: runs/backtest-<id>/).
 */

import { backtest, type SeverityWeights } from "./lib/backtest.ts";

function parseArgs(argv: readonly string[]): Parameters<typeof backtest>[0] {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    console.error(
      "usage: bun backtest.ts --against-runs <glob> " +
        "[--severity-weights <json>] [--plateau-delta <n>] " +
        "[--prompt <version>] [--allow-llm-calls] [--output <dir>]",
    );
    process.exit(1);
  }

  let againstRunsGlob = "";
  let severityWeights: SeverityWeights | undefined;
  let plateauDelta: number | undefined;
  let promptVersion: string | undefined;
  let allowLlmCalls = false;
  let outputDir: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--against-runs") againstRunsGlob = args[++i] ?? "";
    else if (flag === "--severity-weights") severityWeights = JSON.parse(args[++i] ?? "{}") as SeverityWeights;
    else if (flag === "--plateau-delta") plateauDelta = parseFloat(args[++i] ?? "5");
    else if (flag === "--prompt") promptVersion = args[++i];
    else if (flag === "--allow-llm-calls") allowLlmCalls = true;
    else if (flag === "--output") outputDir = args[++i];
  }

  if (!againstRunsGlob) {
    console.error("error: --against-runs is required");
    process.exit(1);
  }

  return { againstRunsGlob, severityWeights, plateauDelta, promptVersion, allowLlmCalls, outputDir };
}

const opts = parseArgs(process.argv);
try {
  const result = await backtest(opts);
  console.log(`[backtest] ${result.mode} complete — ${result.runsProcessed} run(s) processed`);
  console.log(`  avg score delta : ${result.aggregateStats.avgScoreDelta >= 0 ? "+" : ""}${result.aggregateStats.avgScoreDelta}`);
  console.log(`  decision changes: ${result.aggregateStats.decisionChanges} / ${result.aggregateStats.runsProcessed}`);
  console.log(`  output          : ${opts.outputDir ?? `runs/${result.backtestId}`}/`);
} catch (err) {
  console.error(`[backtest] error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
