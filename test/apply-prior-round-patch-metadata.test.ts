import { describe, expect, test } from "bun:test";

import { applyPriorRoundPatchMetadata } from "../consensus-review.ts";
import type { AggregatedCluster } from "../lib/types.ts";

function cluster(overrides: Partial<AggregatedCluster> = {}): AggregatedCluster {
  return {
    cluster_id: "r1-c0",
    round: 1,
    member_finding_ids: ["f1"],
    member_count: 1,
    distinct_lineages: 1,
    lineages_flagging: ["anthropic"],
    has_western: true,
    has_eastern: false,
    multiplier_value: 1,
    severity_consensus: "P1",
    severity_distribution: { P0: 0, P1: 1, P2: 0, P3: 0 },
    convergence_strength: "low",
    title: "bug",
    is_holistic: false,
    file_path: "src/auth/users.ts",
    line: 10,
    category: "logic",
    code_path_type: "other",
    evidence: "",
    explanation_consensus: "",
    mechanically_verifiable: false,
    patch_applied: false,
    affected_code_changed: false,
    content_hash: "sha256:test",
    prior_round_cluster_id: null,
    ...overrides,
  };
}

describe("applyPriorRoundPatchMetadata", () => {
  test("persisting cluster inherits patch metadata from prior round", () => {
    const prior = cluster({
      cluster_id: "r1-c7",
      patch_applied: false,
      affected_code_changed: false,
      content_hash: "sha256:same",
    });
    const current = cluster({
      cluster_id: "r2-c0",
      round: 2,
      patch_applied: true,
      affected_code_changed: true,
      content_hash: "sha256:same",
    });

    const [result] = applyPriorRoundPatchMetadata([current], [prior]);

    expect(result!.patch_applied).toBe(false);
    expect(result!.affected_code_changed).toBe(false);
    expect(result!.prior_round_cluster_id).toBe("r1-c7");
  });

  test("new cluster is not blocked by prior fix metadata", () => {
    const prior = cluster({ content_hash: "sha256:old" });
    const current = cluster({
      cluster_id: "r2-c1",
      round: 2,
      patch_applied: false,
      affected_code_changed: false,
      content_hash: "sha256:new",
    });

    const [result] = applyPriorRoundPatchMetadata([current], [prior]);

    expect(result!.patch_applied).toBe(true);
    expect(result!.affected_code_changed).toBe(true);
    expect(result!.prior_round_cluster_id).toBeNull();
  });

  test("round 1 returns clusters unchanged when no prior clusters exist", () => {
    const current = cluster({
      patch_applied: false,
      affected_code_changed: false,
      content_hash: "sha256:round1",
    });

    const result = applyPriorRoundPatchMetadata([current], undefined);

    expect(result).toEqual([current]);
  });
});
