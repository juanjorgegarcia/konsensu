/**
 * Aggregator — clusters findings across providers per spec §2.3.
 *
 * Phase 2 (this file): DEGENERATE single-voice path. 1 finding = 1 cluster.
 * No semantic dedupe, no cross-provider merging. Schema is the same as the
 * Phase 3+ multi-voice clustering — only the inner algorithm differs.
 *
 * Phase 3 will replace `aggregateDegenerate` with `aggregateClustered` doing
 * real cross-provider semantic clustering (per task 3.6 in implementation plan).
 */
import type { AggregatedCluster, Finding, Severity } from "./types.ts";
import { computeContentHash } from "./dedupe.ts";

function emptySeverityDistribution(): Record<Severity, number> {
  return { P0: 0, P1: 0, P2: 0, P3: 0 };
}

/**
 * Phase 2 degenerate aggregation: each finding becomes its own cluster.
 *
 * @param findings All findings from all providers in this round (Phase 2: just claude)
 * @param round Round number (1-indexed)
 */
export function aggregateDegenerate(findings: Finding[], round: number): AggregatedCluster[] {
  return findings.map((f, idx): AggregatedCluster => {
    const cluster_id = `r${round}-c${idx}`;
    const sev = f.severity_calibrated;
    const distribution = emptySeverityDistribution();
    distribution[sev] = 1;

    return {
      cluster_id,
      round,
      member_finding_ids: [f.finding_id],
      member_count: 1,

      // Single-voice: one lineage, multiplier = 1 (no cross-vendor signal)
      distinct_lineages: 1,
      lineages_flagging: [f.lineage],
      has_western: f.lineage_region === "western",
      has_eastern: f.lineage_region === "eastern",
      multiplier_value: 1,

      severity_consensus: sev,
      severity_distribution: distribution,
      convergence_strength: "low",

      title: f.title,
      is_holistic: f.is_holistic,
      file_path: f.file_path,
      line: f.line,
      category: f.severity_attrs.category,
      code_path_type: f.severity_attrs.code_path_type,
      evidence: f.evidence,
      explanation_consensus: f.explanation,
      mechanically_verifiable: f.mechanically_verifiable,
      verification_class: f.verification_class,

      patch_applied: false,            // round 1: no prior fix
      affected_code_changed: false,    // round 1: no prior diff to compare
      content_hash: computeContentHash(f),
      prior_round_cluster_id: null,    // round 1: no prior round
    };
  });
}
