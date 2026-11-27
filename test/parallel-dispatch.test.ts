import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { parallelDispatch, QuorumError, listRegisteredProviders } from "../lib/parallel-dispatch.ts";

const fixture = join(
  import.meta.dir,
  "fixtures",
  "smoke-pr-synthetic",
  "mock-claude-output.jsonl",
);
const diff = join(import.meta.dir, "fixtures", "smoke-pr-synthetic", "input-diff.patch");
const promptDir = join(import.meta.dir, "..", "prompts");

function mockMap(providers: string[]): Map<string, string> {
  return new Map(providers.map((p) => [p, fixture]));
}

describe("parallelDispatch — quorum by providers and lineages", () => {
  test("paid OpenRouter aliases are registered", () => {
    const registered = listRegisteredProviders();
    expect(registered).toContain("openrouter:paid_haiku");
    expect(registered).toContain("openrouter:paid_gpt5_codex_mini");
    expect(registered).toContain("openrouter:paid_gemini_pro");
    expect(registered).toContain("openrouter:paid_deepseek_v32");
    expect(registered).toContain("openrouter:paid_qwen_coder");
    expect(registered).toContain("openrouter:paid_kimi_k2");
    expect(registered).toContain("openrouter:paid_minimax_m2");
    // paid_reasoning_west removed 2026-05-05 — opus via claude CLI sub instead.
    expect(registered).toContain("openrouter:paid_reasoning_east");
  });

  test("succeeds when provider and distinct-lineage quorum both hold", async () => {
    const providers = [
      "openrouter:paid_haiku",
      "openrouter:paid_gpt5_codex_mini",
      "openrouter:paid_gemini_pro",
      "openrouter:paid_deepseek_v32",
    ];
    const result = await parallelDispatch({
      providers,
      diffPath: diff,
      promptDir,
      runId: "test-run",
      round: 1,
      promptVersion: "review-v1.0",
      quorumMin: 4,
      quorumMinLineages: 4,
      mockFixtures: mockMap(providers),
    });
    expect(result.successCount).toBe(4);
    expect(result.lineageCount).toBe(4);
  });

  test("throws when provider count holds but lineage quorum does not", async () => {
    const providers = [
      "openrouter:paid_gpt5_codex_mini",
      "openrouter:free_gpt_oss_120b",
    ];
    await expect(
      parallelDispatch({
        providers,
        diffPath: diff,
        promptDir,
        runId: "test-run",
        round: 1,
        promptVersion: "review-v1.0",
        quorumMin: 2,
        quorumMinLineages: 2,
        mockFixtures: mockMap(providers),
      }),
    ).rejects.toThrow(QuorumError);
  });
});
