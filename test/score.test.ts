import { describe, expect, test } from "bun:test";

import { computeScore } from "../lib/score.ts";
import type { AggregatedCluster, Severity } from "../lib/types.ts";

function makeCluster(
  severity: Severity,
  overrides: Partial<AggregatedCluster> = {},
): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["finding-0001"],
    member_count: 1,
    distinct_lineages: 1,
    lineages_flagging: ["anthropic"],
    has_western: true,
    has_eastern: false,
    multiplier_value: 1,
    severity_consensus: severity,
    severity_distribution: { P0: 0, P1: 0, P2: 0, P3: 0 },
    convergence_strength: "low",
    title: "Test cluster",
    is_holistic: false,
    category: "logic",
    code_path_type: "other",
    evidence: "some evidence",
    explanation_consensus: "some explanation",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: "sha256:aabbccddee112233445566778899aabb",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

describe("computeScore — no clusters", () => {
  test("empty clusters → subtotal=100, severity_penalty=0, components=[], unresolved_p0_p1_count=0", () => {
    const result = computeScore([], 1, 80, 5, 3, null);
    expect(result.base_score.subtotal).toBe(100);
    expect(result.base_score.severity_penalty).toBe(0);
    expect(result.base_score.components).toEqual([]);
    expect(result.decision_inputs.unresolved_p0_p1_count).toBe(0);
    expect(result.decision_inputs.unresolved_p0_p1_clusters).toEqual([]);
  });
});

describe("computeScore — single cluster penalties", () => {
  test("one P0 cluster → subtotal=60, severity_penalty=40, component has weight=40 multiplier=1 penalty=40", () => {
    const result = computeScore([makeCluster("P0")], 1, 80, 5, 3, null);
    expect(result.base_score.subtotal).toBe(60);
    expect(result.base_score.severity_penalty).toBe(40);
    expect(result.base_score.components.length).toBe(1);
    const comp = result.base_score.components[0]!;
    expect(comp.weight).toBe(40);
    expect(comp.multiplier).toBe(1);
    expect(comp.penalty_contribution).toBe(40);
  });

  test("one P1 cluster → subtotal=85", () => {
    const result = computeScore([makeCluster("P1")], 1, 80, 5, 3, null);
    expect(result.base_score.subtotal).toBe(85);
  });

  test("one P2 cluster → subtotal=95", () => {
    const result = computeScore([makeCluster("P2")], 1, 80, 5, 3, null);
    expect(result.base_score.subtotal).toBe(95);
  });

  test("one P3 cluster → subtotal=99", () => {
    const result = computeScore([makeCluster("P3")], 1, 80, 5, 3, null);
    expect(result.base_score.subtotal).toBe(99);
  });
});

describe("computeScore — mixed clusters", () => {
  test("1 P0 + 2 P1 → subtotal=30", () => {
    const clusters = [
      makeCluster("P0", { cluster_id: "r1-c0" }),
      makeCluster("P1", { cluster_id: "r1-c1" }),
      makeCluster("P1", { cluster_id: "r1-c2" }),
    ];
    const result = computeScore(clusters, 1, 80, 5, 3, null);
    expect(result.base_score.subtotal).toBe(30);
  });
});

describe("computeScore — multiplier scaling", () => {
  test("P1 with multiplier_value=2 → penalty_contribution=30, subtotal=70", () => {
    const cluster = makeCluster("P1", { multiplier_value: 2 });
    const result = computeScore([cluster], 1, 80, 5, 3, null);
    expect(result.base_score.components[0]!.penalty_contribution).toBe(30);
    expect(result.base_score.subtotal).toBe(70);
  });
});

describe("computeScore — unresolved_p0_p1_count", () => {
  test("1 P0 + 1 P1 + 1 P2 + 1 P3 → count=2, only P0 and P1 cluster_ids in list", () => {
    const clusters = [
      makeCluster("P0", { cluster_id: "r1-c0" }),
      makeCluster("P1", { cluster_id: "r1-c1" }),
      makeCluster("P2", { cluster_id: "r1-c2" }),
      makeCluster("P3", { cluster_id: "r1-c3" }),
    ];
    const result = computeScore(clusters, 1, 80, 5, 3, null);
    expect(result.decision_inputs.unresolved_p0_p1_count).toBe(2);
    expect(result.decision_inputs.unresolved_p0_p1_clusters).toContain("r1-c0");
    expect(result.decision_inputs.unresolved_p0_p1_clusters).toContain("r1-c1");
    expect(result.decision_inputs.unresolved_p0_p1_clusters).not.toContain("r1-c2");
    expect(result.decision_inputs.unresolved_p0_p1_clusters).not.toContain("r1-c3");
  });
});

describe("computeScore — arbiter fields null on intermediate rounds", () => {
  test("arbiter_adjustment === null and final_score === null", () => {
    const result = computeScore([], 1, 80, 5, 3, null);
    expect(result.arbiter_adjustment).toBeNull();
    expect(result.final_score).toBeNull();
  });
});

describe("computeScore — score_delta_from_prev_round", () => {
  test("priorRoundScore=null → delta is null", () => {
    const result = computeScore([], 1, 80, 5, 3, null);
    expect(result.decision_inputs.score_delta_from_prev_round).toBeNull();
  });

  test("priorRoundScore=80, subtotal=85 (one P1 cluster) → delta === 5", () => {
    // one P1 cluster: 100 - 15 = 85; prior=80 → delta=+5
    const result = computeScore([makeCluster("P1")], 1, 80, 5, 3, 80);
    expect(result.decision_inputs.score_delta_from_prev_round).toBe(5);
  });

  test("priorRoundScore=90, subtotal=85 (one P1 cluster) → delta === -5", () => {
    // one P1 cluster: 100 - 15 = 85; prior=90 → delta=-5
    const result = computeScore([makeCluster("P1")], 1, 80, 5, 3, 90);
    expect(result.decision_inputs.score_delta_from_prev_round).toBe(-5);
  });
});

describe("computeScore — decision_inputs propagation", () => {
  test("merge_threshold, plateau_delta, max_rounds, current_round are passed through", () => {
    const result = computeScore([], 2, 75, 3, 5, null);
    expect(result.decision_inputs.merge_threshold).toBe(75);
    expect(result.decision_inputs.plateau_delta).toBe(3);
    expect(result.decision_inputs.max_rounds).toBe(5);
    expect(result.decision_inputs.current_round).toBe(2);
  });
});

describe("computeScore — improvement_bonus", () => {
  test("improvement_bonus is 0 in Phase 2", () => {
    const result = computeScore([], 1, 80, 5, 3, null);
    expect(result.base_score.improvement_bonus).toBe(0);
  });
});
