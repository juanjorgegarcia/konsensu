import { describe, expect, test } from "bun:test";

import {
  OPENROUTER_MODELS,
  reasoningConfigForProvider,
  resolveOpenRouterModelId,
} from "../lib/dispatch-openrouter.ts";
import { encodeOpenRouterAutoFreeProvider } from "../lib/openrouter-catalog.ts";

describe("OpenRouter alias registry", () => {
  test("free prototype aliases resolve to concrete model ids", () => {
    expect(OPENROUTER_MODELS.get("openrouter:free_general")).toBe("google/gemma-4-31b-it:free");
    expect(OPENROUTER_MODELS.get("openrouter:free_coding")).toBe("qwen/qwen3-coder:free");
    expect(OPENROUTER_MODELS.get("openrouter:free_minimax")).toBe("minimax/minimax-m2.5:free");
    expect(OPENROUTER_MODELS.get("openrouter:free_glm")).toBe("z-ai/glm-4.5-air:free");
    expect(OPENROUTER_MODELS.get("openrouter:free_ring")).toBe("inclusionai/ring-2.6-1t:free");
    expect(OPENROUTER_MODELS.get("openrouter:free_baidu")).toBe("baidu/cobuddy:free");
    expect(OPENROUTER_MODELS.get("openrouter:free_gpt_oss_120b")).toBe("openai/gpt-oss-120b:free");
  });

  test("paid prototype aliases resolve to concrete model ids", () => {
    expect(OPENROUTER_MODELS.get("openrouter:paid_haiku")).toBe("anthropic/claude-haiku-4.5");
    expect(OPENROUTER_MODELS.get("openrouter:paid_gpt5_codex_mini")).toBe("openai/gpt-5.1-codex-mini");
    expect(OPENROUTER_MODELS.get("openrouter:paid_gemini_pro")).toBe("google/gemini-2.5-pro");
    expect(OPENROUTER_MODELS.get("openrouter:paid_deepseek_v32")).toBe("deepseek/deepseek-v3.2");
    expect(OPENROUTER_MODELS.get("openrouter:paid_qwen_coder")).toBe("qwen/qwen3-coder");
    expect(OPENROUTER_MODELS.get("openrouter:paid_kimi_k2")).toBe("moonshotai/kimi-k2");
    expect(OPENROUTER_MODELS.get("openrouter:paid_minimax_m2")).toBe("minimax/minimax-m2");
  });

  test("deep reasoning aliases enable high-effort reasoning without returning reasoning text", () => {
    // paid_reasoning_west removed 2026-05-05 (opus via claude CLI sub instead).
    expect(reasoningConfigForProvider("openrouter:paid_reasoning_east")).toEqual({
      reasoning: { effort: "high", exclude: true },
    });
  });

  test("non-reasoning aliases do not include reasoning config", () => {
    expect(reasoningConfigForProvider("openrouter:paid_haiku")).toBeUndefined();
    expect(reasoningConfigForProvider("openrouter:free_ring")).toBeUndefined();
  });

  test("auto-free runtime aliases resolve to decoded model ids", () => {
    const provider = encodeOpenRouterAutoFreeProvider("qwen/qwen3-coder:free");
    expect(resolveOpenRouterModelId(provider)).toBe("qwen/qwen3-coder:free");
  });
});
