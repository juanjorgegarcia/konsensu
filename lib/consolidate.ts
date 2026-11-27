/**
 * Consolidation step — feeds aggregated clusters + round history to Claude
 * Sonnet, gets back a markdown fix plan. Per ADR 009 we dispatch the CLI
 * directly rather than going through orchestrate.sh probe-single.
 *
 * Spec §2.6 KEY-3 anti-anchoring: AggregatedCluster intentionally has no
 * suggested_fix; the prompt template enforces "derive fixes from evidence
 * only". Caller must not inject suggested_fix into the cluster payload.
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getCleanEnv } from "./env.ts";

import type { AggregatedCluster, RoundHistory } from "./types.ts";

const MODEL_ID = "claude-sonnet-4-6";
// 120 s was too short: a 30-cluster round (~37 k tokens) reliably hits it.
// Measured: 20 clusters ≈ 86 s, 30 clusters ≈ 120 s+.  5 min gives headroom.
const DEFAULT_TIMEOUT_MS = 300_000;

export interface ConsolidateOpts {
  clusters: AggregatedCluster[];
  round: number;
  roundDir: string;
  promptDir: string;
  roundHistory?: RoundHistory;
  mockFixturePath?: string;
  timeoutMs?: number;
}

async function buildConsolidatePrompt(
  clusters: AggregatedCluster[],
  roundHistory: RoundHistory | undefined,
  promptDir: string,
): Promise<string> {
  const template = await readFile(join(promptDir, "consolidate-v1.0.md"), "utf-8");
  const clustersJson = JSON.stringify(clusters, null, 2);
  const historyJson = roundHistory ? JSON.stringify(roundHistory, null, 2) : "";
  return template
    .replace("{{CLUSTERS_JSON}}", clustersJson)
    .replace("{{ROUND_HISTORY_JSON}}", historyJson);
}

async function invokeClaudeSubprocess(prompt: string, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController();
  const killTimer = setTimeout(() => ctrl.abort(), timeoutMs);

  const proc = Bun.spawn(["claude", "-p", "--model", MODEL_ID, "--print"], {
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
      throw new Error(`consolidate: claude exited ${code}: ${stderr.slice(0, 500)}`);
    }
    return stdout;
  } finally {
    clearTimeout(killTimer);
  }
}

export async function consolidate(opts: ConsolidateOpts): Promise<string> {
  const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let fixPlan: string;
  if (opts.mockFixturePath) {
    fixPlan = await readFile(opts.mockFixturePath, "utf-8");
  } else {
    const prompt = await buildConsolidatePrompt(opts.clusters, opts.roundHistory, opts.promptDir);
    fixPlan = await invokeClaudeSubprocess(prompt, timeout);
  }

  await writeFile(join(opts.roundDir, "consolidated-fix-plan.md"), fixPlan, "utf-8");
  return fixPlan;
}
