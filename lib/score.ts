/**
 * Scoring — computes round score per spec §2.4.
 *
 * Formula: base_score = 100 - severity_penalty + improvement_bonus
 * Per-cluster penalty = severity_weight × multiplier_value
 *
 * Phase 3: multiplier_value now ranges [1.0, 1.5] from consensus-scorer.ts:
 *   1.0 — single-voice cluster
 *   1.3 — multi-Western agreement (e.g., claude + codex + gemini all flag it)
 *   1.5 — cross-cultural signal (Eastern + Western lineages both flag it)
 *
 * Score floor: Math.max(0, subtotal) — many simultaneous P0s can't push score
 * negative; the binary P0/P1-unresolved gate is the real enforcement mechanism.
 *
 * ADR 005 reminder: score is a LOOP signal (plateau detection per ADR 010),
 * NOT the primary merge gate. Binary P0/P1 unresolved count is the gate.
 */

import type { AggregatedCluster, ScoreComponent, ScoreJson, Severity } from "./types.ts";

// ── Severity weights (`[hypothesis]` per spec preamble) ───────────────────────
// Eventually moves to lineages.json preset config; hardcoded here for Phase 3.
// Calibration plan: M4 milestone uses BugsInPy 20-PR baseline to tune.
// Exported so tests and display layers can reference the authoritative values.
export const SEVERITY_WEIGHT: Readonly<Record<Severity, number>> = {
  P0: 40, // critical — single P0 alone drops score from 100 → 60
  P1: 15,
  P2: 5,
  P3: 1,
} as const;

const STARTING_SCORE = 100;

/**
 * Compute round score from aggregated clusters.
 *
 * @param clusters Aggregated clusters for the current round
 * @param round 1-indexed round number
 * @param mergeThreshold From preset (used in decision_inputs telemetry, NOT as gate)
 * @param plateauDelta From preset (ADR 010)
 * @param maxRounds From preset (default 3 per ADR 005)
 * @param priorRoundScore Score from round-1 if exists (null on round 1)
 */
export function computeScore(
  clusters: readonly AggregatedCluster[],
  round: number,
  mergeThreshold: number,
  plateauDelta: number,
  maxRounds: number,
  priorRoundScore: number | null,
  weightsOverride?: Partial<Record<Severity, number>>,
): ScoreJson {
  const weights: Record<Severity, number> = weightsOverride
    ? { ...SEVERITY_WEIGHT, ...weightsOverride }
    : SEVERITY_WEIGHT;
  const components: ScoreComponent[] = clusters.map((c): ScoreComponent => {
    const weight = weights[c.severity_consensus];
    const penalty = weight * c.multiplier_value;
    return {
      cluster_id: c.cluster_id,
      severity_calibrated: c.severity_consensus,
      weight,
      multiplier: c.multiplier_value,
      penalty_contribution: penalty,
    };
  });

  const severityPenalty = components.reduce((sum, c) => sum + c.penalty_contribution, 0);
  const improvementBonus = 0; // Phase 5 wires round-over-round bonus; 0 for Phase 3
  const subtotal = Math.max(0, STARTING_SCORE - severityPenalty + improvementBonus);

  // Binary P0/P1 gate per ADR 005 — score is loop signal, this is the merge gate
  const unresolvedP0P1Clusters = clusters
    .filter((c) => c.severity_consensus === "P0" || c.severity_consensus === "P1")
    .map((c) => c.cluster_id);

  const scoreDelta = priorRoundScore === null ? null : subtotal - priorRoundScore;

  return {
    round,
    base_score: {
      starting: STARTING_SCORE,
      severity_penalty: severityPenalty,
      components,
      improvement_bonus: improvementBonus,
      subtotal,
    },
    arbiter_adjustment: null, // populated only when arbiter runs (zero P0/P1 case)
    final_score: null,        // arbiter_adjustment + subtotal, populated after arbiter
    decision_inputs: {
      plateau_delta: plateauDelta,
      merge_threshold: mergeThreshold,
      max_rounds: maxRounds,
      current_round: round,
      unresolved_p0_p1_count: unresolvedP0P1Clusters.length,
      unresolved_p0_p1_clusters: unresolvedP0P1Clusters,
      score_delta_from_prev_round: scoreDelta,
    },
  };
}
