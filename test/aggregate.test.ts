import { describe, expect, test } from "bun:test";

import { aggregateDegenerate } from "../lib/aggregate.ts";
import type { Finding } from "../lib/types.ts";

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    finding_id: "finding-0001",
    run_id: "run-0001",
    round: 1,
    prompt_version: "review-v1.0",
    provider: "claude",
    lineage: "anthropic",
    lineage_region: "western",
    model_id: "claude-sonnet-4-6",
    invocation_params: { temperature: 0, max_tokens: 4096, seed: null },
    severity_raw: "P1",
    severity_normalized: "P1",
    severity_calibrated: "P1",
    severity_attrs: {
      category: "logic",
      code_path_type: "other",
      scope: "function",
      specificity: "med",
    },
    is_holistic: false,
    file_path_hash: "sha256:aabbccdd",
    file_path: "src/index.ts",
    line: 42,
    title: "Default finding title",
    evidence: "some evidence",
    explanation: "some explanation",
    confidence: 0.8,
    mechanically_verifiable: false,
    channel: "content",
    finding_kind: "other",
    ...overrides,
  };
}

describe("aggregateDegenerate — empty input", () => {
  test("empty findings returns empty array", () => {
    expect(aggregateDegenerate([], 1)).toEqual([]);
  });
});

describe("aggregateDegenerate — cluster_id generation", () => {
  test("3 findings produce cluster_ids r1-c0, r1-c1, r1-c2", () => {
    const findings = [
      makeFinding({ finding_id: "f1" }),
      makeFinding({ finding_id: "f2" }),
      makeFinding({ finding_id: "f3" }),
    ];
    const clusters = aggregateDegenerate(findings, 1);
    expect(clusters.length).toBe(3);
    expect(clusters[0]!.cluster_id).toBe("r1-c0");
    expect(clusters[1]!.cluster_id).toBe("r1-c1");
    expect(clusters[2]!.cluster_id).toBe("r1-c2");
  });
});

describe("aggregateDegenerate — single-voice invariants", () => {
  test("every cluster has multiplier_value === 1, distinct_lineages === 1, member_count === 1", () => {
    const findings = [
      makeFinding({ finding_id: "f1" }),
      makeFinding({ finding_id: "f2" }),
      makeFinding({ finding_id: "f3" }),
    ];
    const clusters = aggregateDegenerate(findings, 1);
    for (const cluster of clusters) {
      expect(cluster.multiplier_value).toBe(1);
      expect(cluster.distinct_lineages).toBe(1);
      expect(cluster.member_count).toBe(1);
    }
  });

  test("member_finding_ids contains exactly the source finding_id", () => {
    const f = makeFinding({ finding_id: "my-finding-id" });
    const clusters = aggregateDegenerate([f], 1);
    expect(clusters.length).toBe(1);
    expect(clusters[0]!.member_finding_ids).toEqual(["my-finding-id"]);
  });
});

describe("aggregateDegenerate — region propagation", () => {
  test("western finding sets has_western=true, has_eastern=false", () => {
    const f = makeFinding({ lineage_region: "western" });
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.has_western).toBe(true);
    expect(cluster.has_eastern).toBe(false);
  });

  test("eastern finding sets has_eastern=true, has_western=false", () => {
    const f = makeFinding({ lineage_region: "eastern", lineage: "alibaba_qwen" });
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.has_eastern).toBe(true);
    expect(cluster.has_western).toBe(false);
  });
});

describe("aggregateDegenerate — severity_distribution", () => {
  test("P1 finding produces {P0:0, P1:1, P2:0, P3:0}", () => {
    const f = makeFinding({ severity_calibrated: "P1" });
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.severity_distribution).toEqual({ P0: 0, P1: 1, P2: 0, P3: 0 });
  });

  test("P0 finding produces {P0:1, P1:0, P2:0, P3:0}", () => {
    const f = makeFinding({ severity_calibrated: "P0" });
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.severity_distribution).toEqual({ P0: 1, P1: 0, P2: 0, P3: 0 });
  });

  test("P3 finding produces {P0:0, P1:0, P2:0, P3:1}", () => {
    const f = makeFinding({ severity_calibrated: "P3" });
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.severity_distribution).toEqual({ P0: 0, P1: 0, P2: 0, P3: 1 });
  });
});

describe("aggregateDegenerate — round-1 invariants", () => {
  test("patch_applied===false, affected_code_changed===false, prior_round_cluster_id===null", () => {
    const f = makeFinding();
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.patch_applied).toBe(false);
    expect(cluster.affected_code_changed).toBe(false);
    expect(cluster.prior_round_cluster_id).toBeNull();
  });
});

describe("aggregateDegenerate — content_hash", () => {
  test("same finding aggregated twice produces identical content_hash", () => {
    const f = makeFinding({ finding_id: "f-same" });
    const [c1] = aggregateDegenerate([f], 1);
    const [c2] = aggregateDegenerate([f], 1);
    expect(c1!.content_hash).toBe(c2!.content_hash);
  });

  test("different titles produce different hashes", () => {
    const f1 = makeFinding({ title: "Title A" });
    const f2 = makeFinding({ title: "Title B" });
    const c1 = aggregateDegenerate([f1], 1)[0]!;
    const c2 = aggregateDegenerate([f2], 1)[0]!;
    expect(c1.content_hash).not.toBe(c2.content_hash);
  });

  test("content_hash starts with 'sha256:'", () => {
    const f = makeFinding();
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.content_hash.startsWith("sha256:")).toBe(true);
  });
});

describe("aggregateDegenerate — representative content fields", () => {
  test("cluster fields match source finding fields", () => {
    const f = makeFinding({
      title: "My unique title",
      evidence: "line 42: foo = bar",
      explanation: "this is wrong because",
      mechanically_verifiable: true,
      severity_attrs: {
        category: "security",
        code_path_type: "auth",
        scope: "module",
        specificity: "high",
      },
    });
    const cluster = aggregateDegenerate([f], 1)[0]!;
    expect(cluster.title).toBe(f.title);
    expect(cluster.category).toBe(f.severity_attrs.category);
    expect(cluster.code_path_type).toBe(f.severity_attrs.code_path_type);
    expect(cluster.evidence).toBe(f.evidence);
    expect(cluster.explanation_consensus).toBe(f.explanation);
    expect(cluster.mechanically_verifiable).toBe(f.mechanically_verifiable);
  });
});

describe("aggregateDegenerate — round parameter", () => {
  test("round=2 produces cluster_ids r2-c0, r2-c1 and cluster.round === 2", () => {
    const findings = [makeFinding({ finding_id: "f1" }), makeFinding({ finding_id: "f2" })];
    const clusters = aggregateDegenerate(findings, 2);
    expect(clusters[0]!.cluster_id).toBe("r2-c0");
    expect(clusters[1]!.cluster_id).toBe("r2-c1");
    expect(clusters[0]!.round).toBe(2);
    expect(clusters[1]!.round).toBe(2);
  });
});
