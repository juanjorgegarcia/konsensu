/**
 * Consensus scorer — aggregates normalized findings from multiple providers
 * into AggregatedCluster[] with cross-vendor consensus severity and
 * cross-cultural multiplier.
 *
 * Pipeline:
 *   normalizedFindings → groupByContentHash → per-group cluster computation
 *
 * For each cluster:
 *   - severity_consensus = medianSeverity(all calibrated votes)
 *   - multiplier_value   = computeMultiplier(distinct_lineages, has_eastern/western)
 *   - representative     = selectRepresentative (highest confidence)
 *
 * This is the multi-voice replacement for aggregateDegenerate (Phase 2 path).
 * The spec formula for multiplier is from Appendix A.c (all values [hypothesis]):
 *   1 lineage            → 1.0  (single-voice; no multi-vendor signal)
 *   >1, all-Western      → 1.3  (multi-vendor agreement; same RLHF pool)
 *   Eastern + Western    → 1.5  (cross-cultural signal; distinct labeling pools)
 *
 * Note: this function expects NORMALIZED findings (severity_calibrated already
 * set by normalizer.ts). Calling it on raw findings from dispatchers gives the
 * same result at Phase 3 (all offsets = 0) but is semantically incorrect.
 */

import type { AggregatedCluster, Finding, Severity } from "./types.ts";
import { groupByContentHash, selectRepresentative, computeContentHash } from "./dedupe.ts";
import { medianSeverity, SEVERITY_NUMERIC } from "./severity-numeric.ts";
import { computeCrossCulturalSignals } from "./lineage-region-map.ts";

// ── Multiplier formula constants (`[hypothesis]` per spec preamble) ───────────

const MULTIPLIER_SINGLE_VOICE      = 1.0;
const MULTIPLIER_MULTI_WESTERN     = 1.3;
const MULTIPLIER_CROSS_CULTURAL    = 1.5;

/**
 * Compute the cross-cultural multiplier for a cluster.
 *
 * Formula from spec Appendix A.c:
 *   - 1 distinct lineage:              1.0 (single-voice)
 *   - >1 lineages, no Eastern:         1.3 (multi-Western agreement)
 *   - Eastern + Western both present:  1.5 (cross-cultural signal)
 *
 * `[hypothesis]` — to be calibrated at M4 using BugsInPy benchmark.
 */
export function computeMultiplier(signals: {
  distinct_lineages: number;
  has_eastern: boolean;
  has_western: boolean;
}): number {
  if (signals.distinct_lineages <= 1) return MULTIPLIER_SINGLE_VOICE;
  if (signals.has_eastern && signals.has_western) return MULTIPLIER_CROSS_CULTURAL;
  return MULTIPLIER_MULTI_WESTERN;
}

/**
 * Aggregate normalized findings from all providers into AggregatedCluster[].
 *
 * Each unique content_hash → one cluster. Clusters are ordered by descending
 * severity consensus (P0 first), then descending multiplier, for stable output.
 *
 * @param findings Normalized findings (severity_calibrated set by normalizer.ts)
 * @param round    1-indexed round number
 */
export function aggregateFindings(findings: Finding[], round: number): AggregatedCluster[] {
  const groups = groupByContentHash(findings);
  const clusters: AggregatedCluster[] = [];
  let clusterIdx = 0;

  for (const [hash, group] of groups) {
    const rep = selectRepresentative(group);

    const providerEntries = group.map((f) => f.provider);
    const signals = computeCrossCulturalSignals(providerEntries);

    const calibratedSeverities = group.map((f) => f.severity_calibrated);
    const severityConsensus: Severity = medianSeverity(calibratedSeverities);

    const severityDistribution: Record<Severity, number> = { P0: 0, P1: 0, P2: 0, P3: 0 };
    for (const sev of calibratedSeverities) {
      severityDistribution[sev]++;
    }

    const multiplier = computeMultiplier(signals);

    clusters.push({
      cluster_id: `r${round}-c${clusterIdx}`,
      round,
      member_finding_ids: group.map((f) => f.finding_id),
      member_count: group.length,

      distinct_lineages: signals.distinct_lineages,
      lineages_flagging: [...new Set(group.map((f) => f.lineage))],
      has_western: signals.has_western,
      has_eastern: signals.has_eastern,
      multiplier_value: multiplier,

      severity_consensus: severityConsensus,
      severity_distribution: severityDistribution,
      convergence_strength: "low",

      // Representative content fields
      title: rep.title,
      is_holistic: rep.is_holistic,
      file_path: rep.file_path,
      line: rep.line,
      category: rep.severity_attrs.category,
      code_path_type: rep.severity_attrs.code_path_type,
      evidence: rep.evidence,
      explanation_consensus: rep.explanation,
      mechanically_verifiable: rep.mechanically_verifiable,
      verification_class: rep.verification_class,

      patch_applied: false,           // round 1: no prior fix
      affected_code_changed: false,   // round 1: no prior diff to compare
      content_hash: hash,             // already computed by groupByContentHash
      prior_round_cluster_id: null,   // round 1: no prior round
    });

    clusterIdx++;
  }

  // Sort: most-severe first (lowest P-number), then highest multiplier
  clusters.sort((a, b) => {
    const sevDiff = SEVERITY_NUMERIC[a.severity_consensus] - SEVERITY_NUMERIC[b.severity_consensus];
    if (sevDiff !== 0) return sevDiff;
    return b.multiplier_value - a.multiplier_value;
  });

  // Re-assign cluster_ids after sorting for stable sequential numbering
  for (let i = 0; i < clusters.length; i++) {
    clusters[i]!.cluster_id = `r${round}-c${i}`;
  }

  return clusters;
}

// Re-export computeContentHash for callers that need it without importing dedupe directly
export { computeContentHash };
