import { describe, expect, test } from "bun:test";

import { doesPatchTouchCluster } from "../lib/fix.ts";
import type { AggregatedCluster } from "../lib/types.ts";

function cluster(file_path?: string, is_holistic = false): AggregatedCluster {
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
    is_holistic,
    file_path,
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
  };
}

describe("doesPatchTouchCluster", () => {
  const patch = [
    "diff --git a/src/auth/users.ts b/src/auth/users.ts",
    "--- a/src/auth/users.ts",
    "+++ b/src/auth/users.ts",
    "@@ -1,1 +1,1 @@",
    "-old",
    "+new",
  ].join("\n");

  test("returns true when patch touches the cluster file", () => {
    expect(doesPatchTouchCluster(patch, cluster("src/auth/users.ts"))).toBe(true);
  });

  test("returns false when patch does not touch the cluster file", () => {
    expect(doesPatchTouchCluster(patch, cluster("src/payments/charge.ts"))).toBe(false);
  });

  test("handles patch header paths containing spaces", () => {
    const spacedPathPatch = [
      "diff --git a/src/auth/user service.ts b/src/auth/user service.ts",
      "--- a/src/auth/user service.ts",
      "+++ b/src/auth/user service.ts",
      "@@ -1,1 +1,1 @@",
      "-old",
      "+new",
    ].join("\n");

    expect(doesPatchTouchCluster(spacedPathPatch, cluster("src/auth/user service.ts"))).toBe(true);
  });

  test("holistic clusters are considered touched when any patch applies", () => {
    expect(doesPatchTouchCluster(patch, cluster(undefined, true))).toBe(true);
  });
});
