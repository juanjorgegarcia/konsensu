/**
 * Round history — synthesizes prior-round summaries for the fixer prompt.
 *
 * Purpose: prevent ping-pong fixes across the 3-round review→fix loop.
 * In round 2+, the fixer needs context: which clusters got resolved last round,
 * which persisted (fix failed), and which new ones appeared (fix introduced
 * regressions). The `anti_pingpong_directive` is the human-readable instruction
 * synthesized from those signals.
 *
 * Cross-round cluster identity uses `content_hash` (per task 3.8a) — fuzzy
 * across line shifts and renames. A cluster "persists" if its content_hash
 * appears in the next round; it's "resolved" if absent.
 *
 * Lenient I/O: a missing aggregated.jsonl or score.json is treated as empty
 * rather than an error — round-2 may be called before round-2 results are
 * fully written, and degraded provider runs may produce partial outputs.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AggregatedCluster, RoundHistory, RoundHistorySummary } from "./types.ts";

/**
 * Build round history for the fixer prompt.
 *
 * @param runDir Run directory path (e.g., "runs/abc-123")
 * @param currentRound 1-indexed current round number
 * @returns null on round 1 (no prior rounds); otherwise summary for rounds 1..currentRound-1
 */
export async function buildRoundHistory(
  runDir: string,
  currentRound: number,
): Promise<RoundHistory | null> {
  if (currentRound === 1) return null;

  // Load all prior rounds + the current round (for resolved/regression diffing).
  const roundsData: Array<{ clusters: AggregatedCluster[]; score: number }> = [];
  for (let r = 1; r <= currentRound; r++) {
    const dir = join(runDir, `round-${r}`);
    const [clusters, score] = await Promise.all([
      readAggregatedClusters(dir),
      readRoundScore(dir),
    ]);
    roundsData.push({ clusters, score });
  }

  const priorRounds: RoundHistorySummary[] = [];
  for (let i = 0; i < currentRound - 1; i++) {
    const thisRound = roundsData[i]!;
    const nextRound = roundsData[i + 1]!;
    const nextHashes = new Set(nextRound.clusters.map((c) => c.content_hash));
    const thisHashes = new Set(thisRound.clusters.map((c) => c.content_hash));

    // fix_failed_to_resolve: this-round clusters whose content_hash persists into next round
    const fixFailed = thisRound.clusters
      .filter((c) => nextHashes.has(c.content_hash))
      .map((c) => c.cluster_id);

    // fix_introduced_regressions: next-round clusters that are new (no prior_round_cluster_id
    // AND content_hash not seen this round) — likely caused by the fix.
    const fixRegressions = nextRound.clusters
      .filter((c) => c.prior_round_cluster_id === null && !thisHashes.has(c.content_hash))
      .map((c) => c.cluster_id);

    priorRounds.push({
      round: i + 1,
      score: thisRound.score,
      findings_summary: thisRound.clusters.map((c) => ({
        cluster_id: c.cluster_id,
        category: c.category,
        resolved: !nextHashes.has(c.content_hash),
      })),
      fix_introduced_regressions: fixRegressions,
      fix_failed_to_resolve: fixFailed,
    });
  }

  return {
    current_round: currentRound,
    prior_rounds: priorRounds,
    anti_pingpong_directive: synthesizeDirective(priorRounds),
  };
}

/**
 * Compose a ≤200-char directive summarizing prior-round fix outcomes.
 */
function synthesizeDirective(priorRounds: RoundHistorySummary[]): string {
  if (priorRounds.length === 0) return "";

  const last = priorRounds[priorRounds.length - 1]!;
  const resolved = last.findings_summary.filter((f) => f.resolved).map((f) => f.cluster_id);
  const persisted = last.fix_failed_to_resolve;
  const regressions = last.fix_introduced_regressions;

  const parts: string[] = [];
  if (regressions.length > 0) {
    parts.push(
      `Round ${last.round} fix introduced ${regressions.slice(0, 2).join(", ")}; do not re-introduce that side effect.`,
    );
  }
  if (persisted.length > 0) {
    parts.push(`${persisted.slice(0, 2).join(", ")} persists — address without regression.`);
  }
  if (parts.length === 0 && resolved.length > 0) {
    parts.push(`Round ${last.round} fix resolved ${resolved.slice(0, 2).join(", ")}; preserve those gains.`);
  }

  const out = parts.join(" ");
  return out.length > 200 ? out.slice(0, 197) + "..." : out;
}

/**
 * Read aggregated.jsonl from a round directory. Lenient: returns [] if missing
 * or malformed. Skips empty lines and lines that fail JSON.parse individually.
 */
async function readAggregatedClusters(roundDir: string): Promise<AggregatedCluster[]> {
  let raw: string;
  try {
    raw = await readFile(join(roundDir, "aggregated.jsonl"), "utf8");
  } catch {
    return [];
  }
  const out: AggregatedCluster[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed) as AggregatedCluster);
    } catch {
      // skip invalid lines (lenient)
    }
  }
  return out;
}

/**
 * Read base_score.subtotal from a round's score.json. Returns 0 if missing/malformed.
 */
async function readRoundScore(roundDir: string): Promise<number> {
  try {
    const raw = await readFile(join(roundDir, "score.json"), "utf8");
    const parsed = JSON.parse(raw) as { base_score?: { subtotal?: number } };
    return parsed.base_score?.subtotal ?? 0;
  } catch {
    return 0;
  }
}
