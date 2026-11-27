import { describe, expect, test } from "bun:test";

import { normalize_finding_kind, dedupeSameProvider } from "../lib/dedupe.ts";
import type { Finding } from "../lib/types.ts";

function makeF(overrides: Partial<Finding> & { channel: Finding["channel"]; finding_kind: string }): Finding {
  return {
    finding_id: "f-default",
    run_id: "run-1",
    round: 1,
    prompt_version: "review-v1.0",
    provider: "openrouter:free_minimax",
    lineage: "minimax",
    lineage_region: "eastern",
    model_id: "minimax/minimax-m2.5:free",
    invocation_params: { temperature: 0, max_tokens: 4096, seed: null },
    severity_raw: "P2",
    severity_normalized: "P2",
    severity_calibrated: "P2",
    severity_attrs: { category: "security", code_path_type: "other", scope: "function", specificity: "med" },
    is_holistic: false,
    file_path_hash: "",
    file_path: "src/index.ts",
    line: 10,
    title: "test finding",
    evidence: "",
    explanation: "",
    confidence: 0.5,
    mechanically_verifiable: false,
    ...overrides,
  };
}

describe("dedupeSameProvider", () => {
  test("(b'') same file/line/finding_kind in both channels → 1 record, content wins", () => {
    const reasoning = makeF({ channel: "reasoning", finding_kind: "security", severity_normalized: "P1", severity_calibrated: "P1", severity_raw: "P1" });
    const content = makeF({ channel: "content", finding_kind: "security", severity_normalized: "P3", severity_calibrated: "P3", severity_raw: "P3" });
    const result = dedupeSameProvider([reasoning, content]);
    expect(result).toHaveLength(1);
    expect(result[0]!.channel).toBe("content");
    expect(result[0]!.severity_calibrated).toBe("P3");
  });

  test("(b''') same file/line but distinct finding_kind → both survive", () => {
    const security = makeF({ channel: "content", finding_kind: "security", line: 42, file_path: "src/auth.ts" });
    const style = makeF({ channel: "content", finding_kind: "style", line: 42, file_path: "src/auth.ts" });
    const result = dedupeSameProvider([security, style]);
    expect(result).toHaveLength(2);
  });

  test("(b') same finding_kind case-insensitive collision → collide, content wins", () => {
    const reasoning = makeF({ channel: "reasoning", finding_kind: "Security" });
    const content = makeF({ channel: "content", finding_kind: "security" });
    const result = dedupeSameProvider([reasoning, content]);
    expect(result).toHaveLength(1);
    expect(result[0]!.channel).toBe("content");
  });

  test("cross-provider records do not collide within dedupeSameProvider", () => {
    const provA = makeF({ channel: "content", finding_kind: "security", provider: "openrouter:free_ring" });
    const provB = makeF({ channel: "content", finding_kind: "security", provider: "openrouter:free_qwen_coder" });
    const result = dedupeSameProvider([provA, provB]);
    expect(result).toHaveLength(2);
  });

  test("no-content duplicate → first record kept (tiebreaker)", () => {
    const first = makeF({ channel: "reasoning", finding_kind: "logic" });
    const second = makeF({ channel: "reasoning", finding_kind: "logic" });
    const result = dedupeSameProvider([first, second]);
    expect(result).toHaveLength(1);
  });

  test("(holistic-distinct) two holistic findings of same kind but different titles → both survive (trial #8 r1-c1)", () => {
    const a = makeF({
      channel: "content",
      finding_kind: "security",
      is_holistic: true,
      file_path: undefined,
      line: undefined,
      title: "Token leakage in logs",
    });
    const b = makeF({
      channel: "content",
      finding_kind: "security",
      is_holistic: true,
      file_path: undefined,
      line: undefined,
      title: "Hardcoded credentials in fixture",
    });
    const result = dedupeSameProvider([a, b]);
    expect(result).toHaveLength(2);
  });

  test("(holistic-collision) two holistic findings of same kind AND same title → collapse, content wins", () => {
    const reasoning = makeF({
      channel: "reasoning",
      finding_kind: "security",
      is_holistic: true,
      file_path: undefined,
      line: undefined,
      title: "Token leakage in logs",
    });
    const content = makeF({
      channel: "content",
      finding_kind: "security",
      is_holistic: true,
      file_path: undefined,
      line: undefined,
      title: "Token leakage in logs",
    });
    const result = dedupeSameProvider([reasoning, content]);
    expect(result).toHaveLength(1);
    expect(result[0]!.channel).toBe("content");
  });
});

describe("normalize_finding_kind", () => {
  test("lowercases", () => {
    expect(normalize_finding_kind("Security")).toBe("security");
  });

  test("trims leading/trailing whitespace", () => {
    expect(normalize_finding_kind("  Code Quality  ")).toBe("code quality");
  });

  test("collapses multiple spaces", () => {
    expect(normalize_finding_kind("multi   space")).toBe("multi space");
  });

  test("collapses tabs and mixed whitespace", () => {
    expect(normalize_finding_kind("Tab\there")).toBe("tab here");
  });
});
