import { describe, expect, test } from "bun:test";

import { buildStickyComment } from "../lib/sticky-comment.ts";
import type { AggregatedCluster } from "../lib/types.ts";

function makeCluster(overrides: Partial<AggregatedCluster>): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["f-0"],
    member_count: 1,
    distinct_lineages: 1,
    lineages_flagging: ["minimax"],
    has_western: false,
    has_eastern: true,
    multiplier_value: 1.0,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 1, P2: 0, P3: 0 },
    convergence_strength: "low",
    title: "test cluster",
    is_holistic: false,
    file_path: "src/x.ts",
    line: 10,
    category: "security",
    code_path_type: "other",
    evidence: "",
    explanation_consensus: "",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: "sha256:abc",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

const BASE_OPTS = {
  prUrl: "https://github.com/example/repo/pull/1",
  round: 1,
  maxRounds: 3,
  score: {
    round: 1,
    base_score: {
      starting: 100,
      severity_penalty: 50,
      components: [],
      improvement_bonus: 0,
      subtotal: 50,
    },
    arbiter_adjustment: null,
    final_score: null,
    decision_inputs: {
      plateau_delta: 5,
      merge_threshold: 80,
      max_rounds: 3,
      current_round: 1,
      unresolved_p0_p1_count: 1,
      unresolved_p0_p1_clusters: ["r1-c0"],
      score_delta_from_prev_round: null,
    },
  } as any,
  runDir: "/tmp/run",
  runId: "test-run-id",
  dryRun: true as const,
};

describe("buildStickyComment — convergence rendering", () => {
  test("renders P1 with high convergence as 'P1 (5/10 lineages)'", () => {
    const cluster = makeCluster({
      distinct_lineages: 5,
      severity_consensus: "P1",
      convergence_strength: "high",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 10,
    });
    expect(out).toContain("P1 (5/10 lineages)");
  });

  test("renders P1 with low convergence as 'P1 (1/10 lineages)'", () => {
    const cluster = makeCluster({
      distinct_lineages: 1,
      severity_consensus: "P1",
      convergence_strength: "low",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 10,
    });
    expect(out).toContain("P1 (1/10 lineages)");
  });

  test("does NOT render the old '↓ (was P0, single-lineage)' annotation", () => {
    const cluster = makeCluster({
      distinct_lineages: 1,
      severity_consensus: "P1",
      convergence_strength: "low",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 10,
    });
    expect(out).not.toContain("↓");
    expect(out).not.toContain("single-lineage");
  });

  test("degenerate empty-fleet edge case renders (N/0 lineages)", () => {
    const cluster = makeCluster({
      distinct_lineages: 0,
      severity_consensus: "P2",
      convergence_strength: "low",
    });
    const out = buildStickyComment({
      ...BASE_OPTS,
      clusters: [cluster],
      totalActiveLineages: 0,
    });
    expect(out).toContain("P2 (0/0 lineages)");
  });
});
