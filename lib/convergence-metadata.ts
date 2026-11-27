/**
 * Convergence-as-signal — attaches a derived `convergence_strength` band
 * to each cluster based on `distinct_lineages`. Severity is NOT mutated.
 *
 * See spec docs/specs/2026-05-12-convergence-as-signal-design.md and
 * ADR 006 §Update 2026-05-12 for the principle: preprocessing layers
 * between providers and arbiter MUST produce evidence the arbiter
 * consumes; they MUST NOT make verdict-shaping decisions (severity
 * mutation, finding suppression).
 *
 * Replaces the deleted lib/convergence-downgrade.ts module from PR #34.
 *
 * Pure, synchronous, idempotent — running the function on its own output
 * produces an identical result.
 */
import type { AggregatedCluster, ConvergenceStrength } from "./types.ts";

function bandFor(distinctLineages: number): ConvergenceStrength {
  if (distinctLineages >= 3) return "high";
  if (distinctLineages === 2) return "medium";
  return "low";
}

export function annotateConvergenceMetadata(
  clusters: AggregatedCluster[],
): AggregatedCluster[] {
  return clusters.map((cluster) => ({
    ...cluster,
    convergence_strength: bandFor(cluster.distinct_lineages),
  }));
}
