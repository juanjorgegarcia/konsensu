/**
 * Konsensu loop controller (task 4.5 + 4.8).
 *
 * Pure synchronous decision function: given a round's score and aggregated
 * clusters, decide whether to continue to the next review→fix round, halt,
 * or proceed to arbiter eligibility.
 *
 * Spec: docs/specs/2026-05-01-consensus-review-v1-design.md §1.1
 * ADRs:  005 (3-round cap), 010 (plateau delta gate)
 *
 * Force-continue rule (task 4.8): on round ≥ 2, if any P0/P1 cluster shows
 * patch_applied=false OR affected_code_changed=false we must continue
 * regardless of score delta — this prevents silent false convergence where
 * the score plateaus only because the fixer never touched the affected code.
 */
import type { AggregatedCluster, HaltReason, ScoreJson } from "./types.ts";

export type LoopAction = "continue" | "halt" | "arbiter_eligible";

export type LoopReason =
  | HaltReason
  | "converged"
  | "progress"
  | "round_1_no_delta"
  | "force_continue_patch_not_applied"
  | "force_continue_code_not_changed";

export interface LoopDecision {
  action: LoopAction;
  reason: LoopReason;
  /** True iff the force-continue rule (task 4.8) overrode plateau detection. */
  force_continued: boolean;
  plateau_delta_used: number;
  score_delta: number | null;
}

/**
 * Decide loop control flow at the boundary between two rounds.
 *
 * @param score    Score JSON for the round just completed.
 * @param clusters Aggregated clusters for the round just completed.
 * @returns        Action ("continue" | "halt" | "arbiter_eligible") + reason.
 */
export function evaluateLoop(
  score: ScoreJson,
  clusters: readonly AggregatedCluster[],
): LoopDecision {
  const {
    plateau_delta,
    max_rounds,
    current_round,
    unresolved_p0_p1_count,
    score_delta_from_prev_round,
  } = score.decision_inputs;

  // Zero P0/P1 → arbiter step (ADR 005 binary gate).
  if (unresolved_p0_p1_count === 0) {
    return {
      action: "arbiter_eligible",
      reason: "converged",
      force_continued: false,
      plateau_delta_used: plateau_delta,
      score_delta: score_delta_from_prev_round,
    };
  }

  // Hard ceiling on review→fix rounds (ADR 005).
  if (current_round >= max_rounds) {
    return {
      action: "halt",
      reason: "rounds_exhausted",
      force_continued: false,
      plateau_delta_used: plateau_delta,
      score_delta: score_delta_from_prev_round,
    };
  }

  // Round 1 has no prior round → no delta to evaluate; always continue.
  if (current_round === 1) {
    return {
      action: "continue",
      reason: "round_1_no_delta",
      force_continued: false,
      plateau_delta_used: plateau_delta,
      score_delta: score_delta_from_prev_round,
    };
  }

  // Round 2+: force-continue checks (task 4.8) over P0/P1 clusters.
  const p0p1 = clusters.filter(
    (c) => c.severity_consensus === "P0" || c.severity_consensus === "P1",
  );

  if (p0p1.some((c) => c.patch_applied === false)) {
    return {
      action: "continue",
      reason: "force_continue_patch_not_applied",
      force_continued: true,
      plateau_delta_used: plateau_delta,
      score_delta: score_delta_from_prev_round,
    };
  }

  if (p0p1.some((c) => c.affected_code_changed === false)) {
    return {
      action: "continue",
      reason: "force_continue_code_not_changed",
      force_continued: true,
      plateau_delta_used: plateau_delta,
      score_delta: score_delta_from_prev_round,
    };
  }

  // Plateau check (ADR 010): absolute delta — regressions also count as
  // "progress" because they require another round to address.
  const score_delta = score_delta_from_prev_round ?? 0;
  if (Math.abs(score_delta) >= plateau_delta) {
    return {
      action: "continue",
      reason: "progress",
      force_continued: false,
      plateau_delta_used: plateau_delta,
      score_delta: score_delta_from_prev_round,
    };
  }

  return {
    action: "halt",
    reason: "plateau_detected",
    force_continued: false,
    plateau_delta_used: plateau_delta,
    score_delta: score_delta_from_prev_round,
  };
}
