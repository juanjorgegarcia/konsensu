import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { extract_jsonl } from "../lib/parse-jsonl-tolerant.ts";
import { processOpenrouterSseEvent, dispatchOpenrouter } from "../lib/dispatch-openrouter.ts";
import type { Finding } from "../lib/types.ts";

const FIXTURES = join(import.meta.dir, "fixtures", "channel-aware");

const DISPATCH_OPTS = {
  runId: "",
  round: 1,
  promptVersion: "review-v1.0",
};

describe("§4 parser export name (parser-instance invariant prerequisite)", () => {
  test("extract_jsonl is the exported parser function name (matches spec §4 line 178)", () => {
    const result = extract_jsonl<{ a: number }>('{"a":1}');
    expect(result.objects).toHaveLength(1);
    expect(result.objects[0]).toEqual({ a: 1 });
  });
});

describe("SSE split buffers (Cycle 4)", () => {
  test("delta.content goes to content buffer, delta.reasoning goes to reasoning buffer", () => {
    const contentEvent = `data: ${JSON.stringify({ choices: [{ delta: { content: "hello" } }] })}`;
    const reasoningEvent = `data: ${JSON.stringify({ choices: [{ delta: { reasoning: "think" } }] })}`;

    let acc = { content: "", reasoning: "" };
    acc = processOpenrouterSseEvent(contentEvent, acc, "openrouter:free_minimax", "minimax/minimax-m2.5:free");
    acc = processOpenrouterSseEvent(reasoningEvent, acc, "openrouter:free_minimax", "minimax/minimax-m2.5:free");

    expect(acc.content).toBe("hello");
    expect(acc.reasoning).toBe("think");
  });

  test("delta.reasoning_content alias goes to reasoning buffer", () => {
    const event = `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: "alias-think" } }] })}`;
    let acc = { content: "", reasoning: "" };
    acc = processOpenrouterSseEvent(event, acc, "openrouter:free_minimax", "minimax/minimax-m2.5:free");
    expect(acc.reasoning).toBe("alias-think");
    expect(acc.content).toBe("");
  });

  test("mixed event with both content and reasoning in same delta", () => {
    const event = `data: ${JSON.stringify({ choices: [{ delta: { content: "answer", reasoning: "cot" } }] })}`;
    let acc = { content: "", reasoning: "" };
    acc = processOpenrouterSseEvent(event, acc, "openrouter:free_minimax", "minimax/minimax-m2.5:free");
    expect(acc.content).toBe("answer");
    expect(acc.reasoning).toBe("cot");
  });
});

describe("§4 criterion (b) — coverage check: distinct findings survive both dedupe stages", () => {
  test("3 distinct content + 2 distinct reasoning findings, non-overlapping keys → all 5 survive", async () => {
    const findings = await dispatchOpenrouter(
      "dummy-diff.patch",
      "dummy-prompts",
      "openrouter:free_minimax",
      {
        ...DISPATCH_OPTS,
        mockFixturePath: join(FIXTURES, "content-3-findings.jsonl"),
        mockReasoningFixturePath: join(FIXTURES, "reasoning-2-findings.jsonl"),
      },
    );
    expect(findings).toHaveLength(5);
    const contentFindings = findings.filter(f => f.channel === "content");
    const reasoningFindings = findings.filter(f => f.channel === "reasoning");
    expect(contentFindings).toHaveLength(3);
    expect(reasoningFindings).toHaveLength(2);
  });
});

describe("§4 criterion (e) — empty-empty case", () => {
  test("empty content + empty reasoning → returns []", async () => {
    const tmpFile = join(FIXTURES, "empty.jsonl");
    await Bun.write(tmpFile, "");
    const findings = await dispatchOpenrouter(
      "dummy-diff.patch",
      "dummy-prompts",
      "openrouter:free_minimax",
      {
        ...DISPATCH_OPTS,
        mockFixturePath: tmpFile,
        mockReasoningFixturePath: tmpFile,
      },
    );
    expect(findings).toHaveLength(0);
  });
});

describe("§4 criterion (a) — producing-positive: CoT-leak scenario", () => {
  test("reasoning channel with 50K CoT prose + 6 embedded JSONL records → ≥1 finding extracted", async () => {
    const tmpEmpty = join(FIXTURES, "empty.jsonl");
    await Bun.write(tmpEmpty, "");
    const findings = await dispatchOpenrouter(
      "dummy-diff.patch",
      "dummy-prompts",
      "openrouter:free_minimax",
      {
        ...DISPATCH_OPTS,
        mockFixturePath: tmpEmpty,
        mockReasoningFixturePath: join(FIXTURES, "cot-leak-reasoning.txt"),
      },
    );
    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings.every(f => f.channel === "reasoning")).toBe(true);
  });
});

describe("§4 criterion (d) — per-channel scan-cost telemetry", () => {
  test("dispatchOpenrouter completes without error; telemetry persist is fire-and-forget (no throw)", async () => {
    const findings = await dispatchOpenrouter(
      "dummy-diff.patch",
      "dummy-prompts",
      "openrouter:free_minimax",
      {
        ...DISPATCH_OPTS,
        runId: "test-run-telemetry",
        mockFixturePath: join(FIXTURES, "content-3-findings.jsonl"),
        mockReasoningFixturePath: join(FIXTURES, "reasoning-2-findings.jsonl"),
      },
    );
    expect(findings.length).toBeGreaterThan(0);
  });
});

describe("Finding type has channel and finding_kind fields (Cycle 2)", () => {
  test("Finding accepts channel: 'content' and finding_kind: 'security'", () => {
    const f: Finding = {
      finding_id: "test-id",
      run_id: "run-1",
      round: 1,
      prompt_version: "review-v1.0",
      provider: "openrouter:free_qwen_coder",
      lineage: "alibaba_qwen",
      lineage_region: "eastern",
      model_id: "qwen/qwen3-coder:free",
      invocation_params: { temperature: 0, max_tokens: 4096, seed: null },
      severity_raw: "P2",
      severity_normalized: "P2",
      severity_calibrated: "P2",
      severity_attrs: { category: "security", code_path_type: "other", scope: "function", specificity: "med" },
      is_holistic: false,
      file_path_hash: "",
      title: "test",
      evidence: "",
      explanation: "",
      confidence: 0.5,
      mechanically_verifiable: false,
      channel: "content",
      finding_kind: "security",
    };
    expect(f.channel).toBe("content");
    expect(f.finding_kind).toBe("security");
  });

  test("Finding accepts channel: 'reasoning'", () => {
    const f: Partial<Finding> & { channel: Finding["channel"] } = { channel: "reasoning" };
    expect(f.channel).toBe("reasoning");
  });
});
