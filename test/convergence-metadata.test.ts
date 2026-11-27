import { describe, expect, test } from "bun:test";

import { annotateConvergenceMetadata } from "../lib/convergence-metadata.ts";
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

describe("annotateConvergenceMetadata", () => {
  test("single-lineage P0 → severity preserved, convergence_strength=low", () => {
    const cluster = makeCluster({ distinct_lineages: 1, severity_consensus: "P0" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P0");
    expect(out!.convergence_strength).toBe("low");
  });

  test("single-lineage P1 → severity preserved, convergence_strength=low", () => {
    const cluster = makeCluster({ distinct_lineages: 1, severity_consensus: "P1" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P1");
    expect(out!.convergence_strength).toBe("low");
  });

  test("2-lineage P0 → severity preserved, convergence_strength=medium", () => {
    const cluster = makeCluster({ distinct_lineages: 2, severity_consensus: "P0" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P0");
    expect(out!.convergence_strength).toBe("medium");
  });

  test("3-lineage P0 → severity preserved, convergence_strength=high", () => {
    const cluster = makeCluster({ distinct_lineages: 3, severity_consensus: "P0" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P0");
    expect(out!.convergence_strength).toBe("high");
  });

  test("5-lineage P2 → severity preserved, convergence_strength=high", () => {
    const cluster = makeCluster({ distinct_lineages: 5, severity_consensus: "P2" });
    const [out] = annotateConvergenceMetadata([cluster]);
    expect(out!.severity_consensus).toBe("P2");
    expect(out!.convergence_strength).toBe("high");
  });

  test("idempotency: applying twice yields identical output", () => {
    const cluster = makeCluster({ distinct_lineages: 2, severity_consensus: "P1" });
    const once = annotateConvergenceMetadata([cluster]);
    const twice = annotateConvergenceMetadata(once);
    expect(twice).toEqual(once);
  });

  test("empty input → empty output", () => {
    expect(annotateConvergenceMetadata([])).toEqual([]);
  });
});
