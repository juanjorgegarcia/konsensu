import { describe, expect, test } from "bun:test";
import { evaluateLoop } from "../lib/loop.ts";
import type { AggregatedCluster, ScoreJson } from "../lib/types.ts";

function makeCluster(overrides: Partial<AggregatedCluster> = {}): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["f1", "f2"],
    member_count: 2,
    distinct_lineages: 2,
    lineages_flagging: ["anthropic", "openai"],
    has_western: true,
    has_eastern: false,
    multiplier_value: 1.3,
    severity_consensus: "P0",
    severity_distribution: { P0: 2, P1: 0, P2: 0, P3: 0 },
    convergence_strength: "medium",
    title: "SQL injection via string interpolation",
    is_holistic: false,
    file_path: "src/auth.ts",
    line: 42,
    category: "security",
    code_path_type: "auth",
    evidence: "db.query(`SELECT * FROM users WHERE id=${id}`)",
    explanation_consensus: "Direct interpolation allows injection",
    mechanically_verifiable: true,
    verification_class: "lint_security",
    patch_applied: true,
    affected_code_changed: true,
    content_hash: "sha256:abc",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

function makeScore(round: number, unresolved: number, delta: number | null, overrides: Partial<ScoreJson["decision_inputs"]> = {}): ScoreJson {
  return {
    round,
    base_score: { starting: 100, severity_penalty: 40, components: [], improvement_bonus: 0, subtotal: Math.max(0, 100 - 40 + (delta ?? 0)) },
    arbiter_adjustment: null,
    final_score: null,
    decision_inputs: {
      plateau_delta: 5,
      merge_threshold: 85,
      max_rounds: 3,
      current_round: round,
      unresolved_p0_p1_count: unresolved,
      unresolved_p0_p1_clusters: unresolved > 0 ? ["r1-c0"] : [],
      score_delta_from_prev_round: delta,
      ...overrides,
    },
  };
}

describe("evaluateLoop — 3-round convergence scenario", () => {
  test("round 1 with P0+P1: always continue", () => {
    const clusters = [makeCluster({ severity_consensus: "P0" }), makeCluster({ cluster_id: "r1-c1", severity_consensus: "P1" })];
    const score = makeScore(1, 2, null);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("continue");
    expect(decision.reason).toBe("round_1_no_delta");
  });

  test("round 2 with P0, score improved by 10: continue", () => {
    const clusters = [makeCluster({ patch_applied: true, affected_code_changed: true })];
    const score = makeScore(2, 1, 10);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("continue");
    expect(decision.reason).toBe("progress");
    expect(decision.force_continued).toBe(false);
  });

  test("round 3 with zero P0/P1: arbiter_eligible", () => {
    const clusters: AggregatedCluster[] = [];
    const score = makeScore(3, 0, 40);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("arbiter_eligible");
    expect(decision.reason).toBe("converged");
  });
});

describe("evaluateLoop — plateau detection", () => {
  test("round 2, delta=2 (< plateau_delta=5): plateau_detected", () => {
    const clusters = [makeCluster({ patch_applied: true, affected_code_changed: true })];
    const score = makeScore(2, 1, 2);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("halt");
    expect(decision.reason).toBe("plateau_detected");
  });

  test("round 2, delta=0: plateau_detected", () => {
    const clusters = [makeCluster({ patch_applied: true, affected_code_changed: true })];
    const score = makeScore(2, 1, 0);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("halt");
    expect(decision.reason).toBe("plateau_detected");
  });

  test("round 2, delta=-8 (regression but |delta|>=5): continue", () => {
    const clusters = [makeCluster({ patch_applied: true, affected_code_changed: true })];
    const score = makeScore(2, 1, -8);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("continue");
    expect(decision.reason).toBe("progress");
  });
});

describe("evaluateLoop — force-continue rules", () => {
  test("round 2, patch_applied=false: force_continue_patch_not_applied", () => {
    const clusters = [makeCluster({ patch_applied: false, affected_code_changed: false })];
    const score = makeScore(2, 1, 0);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("continue");
    expect(decision.reason).toBe("force_continue_patch_not_applied");
    expect(decision.force_continued).toBe(true);
  });

  test("round 2, patch_applied=true but affected_code_changed=false: force_continue_code_not_changed", () => {
    const clusters = [makeCluster({ patch_applied: true, affected_code_changed: false })];
    const score = makeScore(2, 1, 0);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("continue");
    expect(decision.reason).toBe("force_continue_code_not_changed");
    expect(decision.force_continued).toBe(true);
  });
});

describe("evaluateLoop — max rounds", () => {
  test("round 3 with P0 still present: rounds_exhausted", () => {
    const clusters = [makeCluster({ patch_applied: true, affected_code_changed: true })];
    const score = makeScore(3, 1, 10);
    const decision = evaluateLoop(score, clusters);
    expect(decision.action).toBe("halt");
    expect(decision.reason).toBe("rounds_exhausted");
  });
});
