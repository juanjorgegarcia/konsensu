/**
 * Build and persist `final-state.json` from all evidence accumulated during
 * the consensus loop.
 *
 * `FinalState` is the canonical halt record — it captures the decision
 * (merged | arbiter_approved_label_only | escalated), the halting reason,
 * the label that was applied, and a pre-built sticky-comment markdown blob
 * for replay. Written once per run, at the end of the loop.
 *
 * Decision mapping (per spec §3.5 + ADR 005):
 *   - arbiter approved             → arbiter_approved_label_only
 *   - rounds_exhausted / plateau /
 *     convergence_theater_suspected → escalated (konsensu-needs-review)
 *   - quorum_not_met                → escalated (konsensu-quorum-fail)
 *   - arbiter declined              → escalated (konsensu-needs-review)
 *   - review_only                   → escalated (konsensu-paused) — deliberate
 *                                     opt-out via --review-only, not a failure
 *
 * `final_score` applies the arbiter adjustment (clamped 0..100) when the
 * arbiter ran; otherwise falls back to the raw round subtotal.
 */

import { join } from "node:path";
import type {
  AggregatedCluster,
  AnyVerdict,
  FinalState,
  HaltReason,
  ScoreJson,
} from "./types.ts";
import { isVerdictV2 } from "./types.ts";

export interface HaltOpts {
  /** Output of `evaluateLoop` for the final round. */
  loopDecision: { action: string; reason: string };
  /**
   * Arbiter / deliberator verdict if it ran this round; undefined if it didn't.
   * Discriminated union (ArbiterVerdict | VerdictV2) per ADR 021; both shapes
   * flow through this field. resolveDecisionAndLabel below handles both.
   */
  arbiterVerdict?: AnyVerdict;
  /** Aggregated clusters for the final round. */
  clusters: AggregatedCluster[];
  /** Score JSON for the final round. */
  score: ScoreJson;
  /** Whether the run completed with one or more provider failures. */
  degraded: boolean;
  /** Names of providers that did not contribute (populated if degraded). */
  missingProviders: string[];
  /** Run dir — `final-state.json` is written here. */
  runDir: string;
  /** Pre-rendered sticky-comment markdown (built by sticky-comment.ts). */
  stickyCommentMd: string;
}

/** Stable label names — duplicated from `KonsensuLabel` to avoid a circular import. */
const LABEL_ARBITER_APPROVED = "konsensu/v1-arbiter-approved";
const LABEL_NEEDS_REVIEW = "konsensu-needs-review";
const LABEL_QUORUM_FAIL = "konsensu-quorum-fail";
const LABEL_PAUSED = "konsensu-paused";

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function resolveDecisionAndLabel(opts: HaltOpts): {
  decision: FinalState["decision"];
  reason: FinalState["reason"];
  label: string;
} {
  const reason = opts.loopDecision.reason as HaltReason | "converged";

  // Arbiter verdict takes precedence — if the arbiter (V1) or deliberator (V2)
  // ran, its verdict is the decisive signal regardless of the loop reason.
  // V1 verdicts: "approve" | "decline"
  // V2 verdicts: "merge" | "merge_with_followup" | "block_pending_fixes" | "decline"
  // Per ADR 021 the V2→V1 decision mapping is: merge|merge_with_followup → approved_label;
  // block_pending_fixes|decline → escalated. merge_with_followup uses the same approval
  // label as merge in PR-B; v1.1+ may introduce a distinct followup label.
  if (opts.arbiterVerdict) {
    const v = opts.arbiterVerdict;
    if (isVerdictV2(v)) {
      if (v.verdict === "merge" || v.verdict === "merge_with_followup") {
        return {
          decision: "arbiter_approved_label_only",
          reason,
          label: LABEL_ARBITER_APPROVED,
        };
      }
      // block_pending_fixes or decline → escalated
      return {
        decision: "escalated",
        reason: "arbiter_declined",
        label: LABEL_NEEDS_REVIEW,
      };
    }
    // V1 path
    if (v.verdict === "approve") {
      return {
        decision: "arbiter_approved_label_only",
        reason,
        label: LABEL_ARBITER_APPROVED,
      };
    }
    if (v.verdict === "decline") {
      return {
        decision: "escalated",
        reason: "arbiter_declined",
        label: LABEL_NEEDS_REVIEW,
      };
    }
  }

  if (opts.loopDecision.reason === "quorum_not_met") {
    return { decision: "escalated", reason: "quorum_not_met", label: LABEL_QUORUM_FAIL };
  }

  // Deliberate opt-out via --review-only: not a failure, fix loop was skipped.
  // Distinct label so humans skimming PR lists can tell intentional pauses
  // apart from real escalations.
  if (opts.loopDecision.reason === "review_only") {
    return { decision: "escalated", reason: "review_only", label: LABEL_PAUSED };
  }

  // rounds_exhausted, plateau_detected, convergence_theater_suspected,
  // verification_oracle_failure, user_paused, and any other halt reason
  // all funnel into a generic needs-review escalation.
  return { decision: "escalated", reason, label: LABEL_NEEDS_REVIEW };
}

function actionableForUser(
  decision: FinalState["decision"],
  label: string,
  degraded: boolean,
  missingProviders: string[],
): string {
  let base: string;
  switch (decision) {
    case "arbiter_approved_label_only":
      base = `PR is ready for human merge decision. Label \`${label}\` applied.`;
      break;
    case "escalated":
      if (label === LABEL_PAUSED) {
        base = "Review-only run complete — fix loop skipped. See findings in sticky comment.";
      } else {
        base = `Human review required. See findings in sticky comment. Label \`${label}\` applied.`;
      }
      break;
    case "merged":
      // v0 default never produces this — auto_merge is disabled. Provided for
      // completeness when v1+ enables it.
      base = `PR auto-merged. Label \`${label}\` applied.`;
      break;
  }
  if (degraded) {
    base += ` (degraded: missing providers: [${missingProviders.join(", ")}])`;
  }
  return base;
}

/**
 * Build the `FinalState` record and persist it to `<runDir>/final-state.json`.
 * Returns the same object so callers can pass it to label application + telemetry.
 */
export async function buildFinalState(opts: HaltOpts): Promise<FinalState> {
  const { decision, reason, label } = resolveDecisionAndLabel(opts);

  const final_score = opts.arbiterVerdict
    ? clampScore(opts.score.base_score.subtotal + opts.arbiterVerdict.adjustment)
    : opts.score.base_score.subtotal;

  const state: FinalState = {
    final_score,
    decision,
    reason,
    label_to_apply: label,
    sticky_comment_md: opts.stickyCommentMd,
    actionable_for_user: actionableForUser(
      decision,
      label,
      opts.degraded,
      opts.missingProviders,
    ),
    degraded: opts.degraded,
    missing_providers: opts.missingProviders,
  };

  const out = join(opts.runDir, "final-state.json");
  await Bun.write(out, JSON.stringify(state, null, 2));
  return state;
}
