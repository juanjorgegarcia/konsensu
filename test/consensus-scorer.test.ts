/**
 * Tests for consensus-scorer.ts (3.8c) and dedupe.ts (3.8a).
 *
 * Task 3.11 (many-providers-disagree fixture): Tests aggregateFindings with
 * a multi-provider scenario where providers disagree — some flag a finding,
 * others don't. Verifies correct multiplier computation based on the set of
 * agreeing providers.
 *
 * Task 3.12 (cluster identity stability test): Verifies that content_hash
 * is stable when line numbers shift between rounds (simulating round-over-
 * round tracking when a fix causes line offsets). Line number is NOT in the
 * content_hash anchor, so the same logical issue maps to the same cluster
 * across rounds.
 */

import { describe, expect, test } from "bun:test";

import { aggregateFindings, computeMultiplier } from "../lib/consensus-scorer.ts";
import { computeContentHash, groupByContentHash } from "../lib/dedupe.ts";
import type { Finding } from "../lib/types.ts";

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    finding_id: "f-default",
    run_id: "run-test",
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
      category: "security",
      code_path_type: "auth",
      scope: "function",
      specificity: "high",
    },
    is_holistic: false,
    file_path_hash: "",
    file_path: "src/db.ts",
    line: 15,
    title: "SQL injection via string interpolation",
    evidence: "db.query(`SELECT * FROM users WHERE id=${id}`)",
    explanation: "user_id is interpolated without parameterization",
    confidence: 0.95,
    mechanically_verifiable: true,
    verification_class: "lint_security",
    channel: "content",
    finding_kind: "security",
    ...overrides,
  };
}

// ── 3.11: many-providers-disagree scenario ────────────────────────────────────

/**
 * Scenario:
 *   Bug A (P0 SQLi):   ALL 4 providers agree → cross-cultural multiplier 1.5
 *   Bug B (P1 race):   Western only (claude + codex) → multi-Western 1.3
 *   Bug C (P1 crypto): Eastern only (ollama:qwen + openrouter:free_minimax) → multi-Eastern 1.3
 */
describe("aggregateFindings — many-providers-disagree scenario (3.11)", () => {
  const bugA = { title: "SQL injection via string interpolation", file_path: "src/db.ts", category: "security", code_path_type: "auth" } as const;
  const bugB = { title: "Race condition in async handler", file_path: "src/api.ts", category: "logic", code_path_type: "other" } as const;
  const bugC = { title: "Weak cryptographic algorithm", file_path: "src/crypto.ts", category: "security", code_path_type: "auth" } as const;

  const findings: Finding[] = [
    // Bug A — all 4 providers
    makeFinding({ finding_id: "a-claude",  provider: "claude",                   lineage: "anthropic",    lineage_region: "western", severity_calibrated: "P0", severity_attrs: { ...makeFinding().severity_attrs, ...bugA }, title: bugA.title, file_path: bugA.file_path }),
    makeFinding({ finding_id: "a-codex",   provider: "codex",                    lineage: "openai",       lineage_region: "western", severity_calibrated: "P0", severity_attrs: { ...makeFinding().severity_attrs, ...bugA }, title: bugA.title, file_path: bugA.file_path }),
    makeFinding({ finding_id: "a-qwen",    provider: "ollama:qwen",              lineage: "alibaba_qwen", lineage_region: "eastern", severity_calibrated: "P0", severity_attrs: { ...makeFinding().severity_attrs, ...bugA }, title: bugA.title, file_path: bugA.file_path }),
    makeFinding({ finding_id: "a-minimax", provider: "openrouter:free_minimax",  lineage: "minimax",      lineage_region: "eastern", severity_calibrated: "P0", severity_attrs: { ...makeFinding().severity_attrs, ...bugA }, title: bugA.title, file_path: bugA.file_path }),

    // Bug B — Western only
    makeFinding({ finding_id: "b-claude", provider: "claude", lineage: "anthropic", lineage_region: "western", severity_calibrated: "P1", severity_attrs: { ...makeFinding().severity_attrs, category: "logic", code_path_type: "other" }, title: bugB.title, file_path: bugB.file_path }),
    makeFinding({ finding_id: "b-codex",  provider: "codex",  lineage: "openai",    lineage_region: "western", severity_calibrated: "P1", severity_attrs: { ...makeFinding().severity_attrs, category: "logic", code_path_type: "other" }, title: bugB.title, file_path: bugB.file_path }),

    // Bug C — Eastern only
    makeFinding({ finding_id: "c-qwen",    provider: "ollama:qwen",             lineage: "alibaba_qwen", lineage_region: "eastern", severity_calibrated: "P1", severity_attrs: { ...makeFinding().severity_attrs, ...bugC }, title: bugC.title, file_path: bugC.file_path }),
    makeFinding({ finding_id: "c-minimax", provider: "openrouter:free_minimax", lineage: "minimax",      lineage_region: "eastern", severity_calibrated: "P1", severity_attrs: { ...makeFinding().severity_attrs, ...bugC }, title: bugC.title, file_path: bugC.file_path }),
  ];

  const clusters = aggregateFindings(findings, 1);

  test("produces exactly 3 clusters (one per unique bug)", () => {
    expect(clusters.length).toBe(3);
  });

  test("cluster 0 is Bug A (P0, sorted first)", () => {
    const c = clusters[0]!;
    expect(c.severity_consensus).toBe("P0");
    expect(c.member_count).toBe(4);
  });

  test("Bug A cluster has cross-cultural multiplier 1.5 (Eastern + Western)", () => {
    const bugACluster = clusters.find((c) => c.severity_consensus === "P0")!;
    expect(bugACluster.has_western).toBe(true);
    expect(bugACluster.has_eastern).toBe(true);
    expect(bugACluster.multiplier_value).toBe(1.5);
  });

  test("Bug B cluster (Western only) has multiplier 1.3 and member_count 2", () => {
    const bugBCluster = clusters.find((c) => c.title === bugB.title)!;
    expect(bugBCluster).toBeDefined();
    expect(bugBCluster.member_count).toBe(2);
    expect(bugBCluster.has_western).toBe(true);
    expect(bugBCluster.has_eastern).toBe(false);
    expect(bugBCluster.multiplier_value).toBe(1.3);
    expect(bugBCluster.severity_consensus).toBe("P1");
  });

  test("Bug C cluster (Eastern only) has multiplier 1.3 and member_count 2", () => {
    const bugCCluster = clusters.find((c) => c.title === bugC.title)!;
    expect(bugCCluster).toBeDefined();
    expect(bugCCluster.member_count).toBe(2);
    expect(bugCCluster.has_eastern).toBe(true);
    expect(bugCCluster.has_western).toBe(false);
    expect(bugCCluster.multiplier_value).toBe(1.3);
  });

  test("Bug A distinct_lineages includes anthropic, openai, alibaba_qwen, minimax", () => {
    const bugACluster = clusters.find((c) => c.severity_consensus === "P0")!;
    expect(bugACluster.distinct_lineages).toBe(4);
    expect(bugACluster.lineages_flagging).toContain("anthropic");
    expect(bugACluster.lineages_flagging).toContain("openai");
    expect(bugACluster.lineages_flagging).toContain("alibaba_qwen");
    expect(bugACluster.lineages_flagging).toContain("minimax");
  });

  test("member_finding_ids lists all contributing finding IDs", () => {
    const bugACluster = clusters.find((c) => c.severity_consensus === "P0")!;
    expect(bugACluster.member_finding_ids).toContain("a-claude");
    expect(bugACluster.member_finding_ids).toContain("a-codex");
    expect(bugACluster.member_finding_ids).toContain("a-qwen");
    expect(bugACluster.member_finding_ids).toContain("a-minimax");
  });

  test("clusters are sorted P0 first, then P1 clusters", () => {
    expect(clusters[0]!.severity_consensus).toBe("P0");
    expect(clusters[1]!.severity_consensus).toBe("P1");
    expect(clusters[2]!.severity_consensus).toBe("P1");
  });

  test("cluster_ids are sequential r1-c0, r1-c1, r1-c2", () => {
    expect(clusters[0]!.cluster_id).toBe("r1-c0");
    expect(clusters[1]!.cluster_id).toBe("r1-c1");
    expect(clusters[2]!.cluster_id).toBe("r1-c2");
  });
});

// ── 3.12: cluster identity stability (content_hash ignores line shifts) ──────

describe("computeContentHash — cluster identity stability (3.12)", () => {
  test("same bug at different line numbers produces identical hash", () => {
    const f1 = makeFinding({ line: 10 });
    const f2 = makeFinding({ line: 99 });
    expect(computeContentHash(f1)).toBe(computeContentHash(f2));
  });

  test("same bug in same file produces identical hash regardless of provider", () => {
    const f1 = makeFinding({ provider: "claude",  lineage: "anthropic" });
    const f2 = makeFinding({ provider: "codex",   lineage: "openai" });
    expect(computeContentHash(f1)).toBe(computeContentHash(f2));
  });

  test("different categories produce different hashes (even same title)", () => {
    const f1 = makeFinding({ severity_attrs: { ...makeFinding().severity_attrs, category: "security" } });
    const f2 = makeFinding({ severity_attrs: { ...makeFinding().severity_attrs, category: "logic" } });
    expect(computeContentHash(f1)).not.toBe(computeContentHash(f2));
  });

  test("different file_path produces different hash", () => {
    const f1 = makeFinding({ file_path: "src/a.ts" });
    const f2 = makeFinding({ file_path: "src/b.ts" });
    expect(computeContentHash(f1)).not.toBe(computeContentHash(f2));
  });

  test("title normalization: trailing whitespace and case don't affect hash", () => {
    const f1 = makeFinding({ title: "SQL injection via string interpolation" });
    const f2 = makeFinding({ title: "sql injection via string interpolation  " });
    expect(computeContentHash(f1)).toBe(computeContentHash(f2));
  });

  test("holistic finding ignores file_path (anchors on 'holistic' sentinel)", () => {
    const f1 = makeFinding({ is_holistic: true, file_path: "src/foo.ts" });
    const f2 = makeFinding({ is_holistic: true, file_path: "src/bar.ts" });
    expect(computeContentHash(f1)).toBe(computeContentHash(f2));
  });

  test("holistic and non-holistic findings with same title produce different hashes", () => {
    const f1 = makeFinding({ is_holistic: false, file_path: "src/foo.ts" });
    const f2 = makeFinding({ is_holistic: true,  file_path: "src/foo.ts" });
    expect(computeContentHash(f1)).not.toBe(computeContentHash(f2));
  });

  test("groupByContentHash groups line-shifted findings into one group", () => {
    const f1 = makeFinding({ finding_id: "f1", line: 10 });
    const f2 = makeFinding({ finding_id: "f2", line: 99 }); // same bug, shifted
    const groups = groupByContentHash([f1, f2]);
    expect(groups.size).toBe(1);
    const [group] = groups.values();
    expect(group!.length).toBe(2);
    expect(group!.map((f) => f.finding_id)).toContain("f1");
    expect(group!.map((f) => f.finding_id)).toContain("f2");
  });
});

// ── computeMultiplier unit tests ──────────────────────────────────────────────

describe("computeMultiplier — formula per spec Appendix A.c", () => {
  test("single lineage → 1.0", () => {
    expect(computeMultiplier({ distinct_lineages: 1, has_eastern: false, has_western: true })).toBe(1.0);
  });

  test("multi-Western only → 1.3", () => {
    expect(computeMultiplier({ distinct_lineages: 3, has_eastern: false, has_western: true })).toBe(1.3);
  });

  test("multi-Eastern only → 1.3", () => {
    expect(computeMultiplier({ distinct_lineages: 2, has_eastern: true, has_western: false })).toBe(1.3);
  });

  test("Eastern + Western → 1.5 (cross-cultural signal)", () => {
    expect(computeMultiplier({ distinct_lineages: 2, has_eastern: true, has_western: true })).toBe(1.5);
  });

  test("Eastern + Western with many lineages → still 1.5", () => {
    expect(computeMultiplier({ distinct_lineages: 6, has_eastern: true, has_western: true })).toBe(1.5);
  });
});
