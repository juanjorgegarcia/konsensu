/**
 * Auto-merge safety check — v0 SCAFFOLDING ONLY.
 *
 * v0 default is `auto_merge.enabled = false`. The function short-circuits to
 * `eligible: false` whenever the preset has auto-merge disabled, surfacing a
 * single blocker that explains *why* (so callers and humans see the v0
 * intentional gate, not a silent skip).
 *
 * The full safety-condition logic is wired up so that turning the flag on in
 * a future v1 preset (post-M4 calibration) will exercise every gate: score
 * floor, arbiter approve + confidence floor, mechanically-verifiable green,
 * required CI green, no path-override match, diff size cap, no holistic
 * findings above P2, and konsensu loop completion. Each violation appends a
 * human-readable blocker string; eligibility is purely the absence of blockers.
 *
 * NOTE: v0 INTENTIONALLY does not gate on auto_merge — `konsensu-needs-review`
 * + arbiter labels are the trust path until M4 produces the calibration data
 * needed to turn auto-merge on safely.
 */

import type { AggregatedCluster, ArbiterVerdict } from "./types.ts";

export interface AutoMergeSafetyConditions {
  score_min: number;
  arbiter_verdict: "approve";
  arbiter_confidence_min: number;
  mechanically_verifiable_all_pass: boolean;
  ci_status_required_passed: boolean;
  no_path_override_match: boolean;
  diff_size_max_loc: number;
  no_holistic_findings_above_p2: boolean;
  konsensu_review_complete: boolean;
}

export interface AutoMergeConfig {
  enabled: boolean;
  safety_conditions: AutoMergeSafetyConditions;
}

export interface AutoMergeCheck {
  /** True only when every safety condition holds. */
  eligible: boolean;
  /** Human-readable reasons why auto-merge was blocked (empty when eligible). */
  blockers: string[];
}

/** Severity ranks for the holistic-finding gate. P0/P1 are "above P2". */
function isAboveP2(severity: AggregatedCluster["severity_consensus"]): boolean {
  return severity === "P0" || severity === "P1";
}

/**
 * Decide whether the run satisfies every preset safety condition for auto-merge.
 *
 * v0 ALWAYS returns `eligible: false` when `config.enabled === false` (the
 * v0 default). Callers should treat the returned `blockers` as guidance only —
 * the merge decision in v0 is "label only, human merges via GitHub UI".
 *
 * @param config - `auto_merge` block from the resolved preset.
 * @param finalScore - `FinalState.final_score` (post-arbiter adjustment, clamped 0..100).
 * @param arbiterVerdict - Arbiter verdict; required for eligibility (decline → blocker).
 * @param clusters - Aggregated clusters for the final round (for holistic-finding gate).
 * @param prHasHolisticFindingsAboveP2 - Pre-computed convenience for the holistic gate.
 *   Callers may pass this directly instead of re-deriving from clusters; both checks
 *   contribute blockers independently so a stale flag won't hide a P0/P1 holistic.
 */
export function checkAutoMergeSafety(
  config: AutoMergeConfig,
  finalScore: number,
  arbiterVerdict: ArbiterVerdict | undefined,
  clusters: AggregatedCluster[],
  prHasHolisticFindingsAboveP2: boolean,
): AutoMergeCheck {
  if (!config.enabled) {
    return {
      eligible: false,
      blockers: ["auto_merge.enabled=false (v0 default — disabled pending M4 calibration)"],
    };
  }

  const blockers: string[] = [];
  const sc = config.safety_conditions;

  if (finalScore < sc.score_min) {
    blockers.push(`final_score ${finalScore} < score_min ${sc.score_min}`);
  }
  if (!arbiterVerdict) {
    blockers.push("arbiter did not run (verdict required for auto-merge)");
  } else {
    if (arbiterVerdict.verdict !== sc.arbiter_verdict) {
      blockers.push(
        `arbiter verdict '${arbiterVerdict.verdict}' != required '${sc.arbiter_verdict}'`,
      );
    }
    if (arbiterVerdict.confidence < sc.arbiter_confidence_min) {
      blockers.push(
        `arbiter confidence ${arbiterVerdict.confidence} < min ${sc.arbiter_confidence_min}`,
      );
    }
  }
  if (!sc.mechanically_verifiable_all_pass) {
    blockers.push("mechanically_verifiable_all_pass=false (verification gate not green)");
  }
  if (!sc.ci_status_required_passed) {
    blockers.push("ci_status_required_passed=false (required CI checks not green)");
  }
  if (!sc.no_path_override_match) {
    blockers.push("no_path_override_match=false (PR touches a path-override-protected area)");
  }
  if (!sc.no_holistic_findings_above_p2) {
    blockers.push("no_holistic_findings_above_p2=false (P0/P1 holistic finding present)");
  }
  if (prHasHolisticFindingsAboveP2 || clusters.some((c) => c.is_holistic && isAboveP2(c.severity_consensus))) {
    blockers.push("aggregated clusters contain a holistic finding above P2");
  }
  if (!sc.konsensu_review_complete) {
    blockers.push("konsensu_review_complete=false (loop did not run to completion)");
  }
  // diff_size_max_loc is enforced by the caller (which has access to the diff);
  // we surface the configured cap so the caller can compare and add a blocker
  // upstream if needed. Recorded here as a no-op for now.
  void sc.diff_size_max_loc;

  return { eligible: blockers.length === 0, blockers };
}
