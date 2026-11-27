import { describe, expect, test } from "bun:test";

import {
  computeCrossCulturalSignals,
  EASTERN_LINEAGES,
  getLineage,
  getRegion,
  PROVIDER_TO_LINEAGE,
  WESTERN_LINEAGES,
} from "../lib/lineage-region-map.ts";

describe("getLineage / getRegion — provider lookups", () => {
  test("Western frontier OAuth subscriptions map correctly", () => {
    expect(getLineage("claude")).toBe("anthropic");
    expect(getRegion("claude")).toBe("western");
    expect(getLineage("codex")).toBe("openai");
    expect(getRegion("codex")).toBe("western");
    expect(getLineage("gemini")).toBe("google");
    expect(getRegion("gemini")).toBe("western");
    expect(getLineage("copilot")).toBe("github_copilot");
    expect(getRegion("copilot")).toBe("western");
  });

  test("Eastern open-weights map correctly", () => {
    expect(getLineage("openrouter:free_qwen_coder")).toBe("alibaba_qwen");
    expect(getRegion("openrouter:free_qwen_coder")).toBe("eastern");
    expect(getLineage("openrouter:free_minimax")).toBe("minimax");
    expect(getRegion("openrouter:free_minimax")).toBe("eastern");
    expect(getLineage("openrouter:free_glm")).toBe("zhipu_glm");
    expect(getRegion("openrouter:free_glm")).toBe("eastern");
    expect(getLineage("openrouter:free_ring")).toBe("inclusionai");
    expect(getRegion("openrouter:free_ring")).toBe("eastern");
    expect(getLineage("openrouter:free_baidu")).toBe("baidu");
    expect(getRegion("openrouter:free_baidu")).toBe("eastern");
    expect(getLineage("ollama:deepseek_r1")).toBe("deepseek");
    expect(getRegion("ollama:deepseek_r1")).toBe("eastern");
    expect(getLineage("ollama:qwen")).toBe("alibaba_qwen");
    expect(getRegion("ollama:qwen")).toBe("eastern");
  });

  test("misleading alias names map by actual model lineage", () => {
    // openrouter:free_eastern_large is actually nvidia/nemotron — Western
    expect(getLineage("openrouter:free_eastern_large")).toBe("nvidia");
    expect(getRegion("openrouter:free_eastern_large")).toBe("western");
  });

  test("OpenRouter paid prototype aliases map to actual model lineages", () => {
    expect(getLineage("openrouter:paid_haiku")).toBe("anthropic");
    expect(getRegion("openrouter:paid_haiku")).toBe("western");
    expect(getLineage("openrouter:paid_gpt5_codex_mini")).toBe("openai");
    expect(getRegion("openrouter:paid_gpt5_codex_mini")).toBe("western");
    expect(getLineage("openrouter:paid_gemini_pro")).toBe("google");
    expect(getRegion("openrouter:paid_gemini_pro")).toBe("western");
    expect(getLineage("openrouter:paid_deepseek_v32")).toBe("deepseek");
    expect(getRegion("openrouter:paid_deepseek_v32")).toBe("eastern");
    expect(getLineage("openrouter:paid_qwen_coder")).toBe("alibaba_qwen");
    expect(getRegion("openrouter:paid_qwen_coder")).toBe("eastern");
    expect(getLineage("openrouter:paid_kimi_k2")).toBe("moonshot_kimi");
    expect(getRegion("openrouter:paid_kimi_k2")).toBe("eastern");
    expect(getLineage("openrouter:paid_minimax_m2")).toBe("minimax");
    expect(getRegion("openrouter:paid_minimax_m2")).toBe("eastern");
    // paid_reasoning_west removed 2026-05-05 — opus via claude CLI sub instead.
    expect(getLineage("openrouter:paid_reasoning_east")).toBe("deepseek");
    expect(getRegion("openrouter:paid_reasoning_east")).toBe("eastern");
  });

  test("unknown provider returns null", () => {
    expect(getLineage("nonexistent:foo")).toBeNull();
    expect(getRegion("nonexistent:foo")).toBeNull();
  });
});

describe("WESTERN_LINEAGES and EASTERN_LINEAGES are disjoint", () => {
  test("no lineage in both sets", () => {
    for (const w of WESTERN_LINEAGES) {
      expect(EASTERN_LINEAGES.has(w)).toBe(false);
    }
  });
});

describe("computeCrossCulturalSignals — multiplier inputs", () => {
  test("all-Western providers produce no cross-cultural agreement", () => {
    const signals = computeCrossCulturalSignals(["claude", "codex", "gemini"]);
    expect(signals.distinct_lineages).toBe(3);
    expect(signals.has_western).toBe(true);
    expect(signals.has_eastern).toBe(false);
    expect(signals.unclassified_count).toBe(0);
  });

  test("all-Eastern providers produce no cross-cultural (still Eastern-only)", () => {
    const signals = computeCrossCulturalSignals([
      "openrouter:free_qwen_coder",
      "openrouter:free_minimax",
      "ollama:deepseek_r1",
    ]);
    expect(signals.distinct_lineages).toBe(3);
    expect(signals.has_western).toBe(false);
    expect(signals.has_eastern).toBe(true);
  });

  test("mixed Western+Eastern triggers cross-cultural bonus eligibility", () => {
    const signals = computeCrossCulturalSignals([
      "claude",
      "openrouter:free_qwen_coder",
      "ollama:deepseek_r1",
    ]);
    expect(signals.distinct_lineages).toBe(3);
    expect(signals.has_western).toBe(true);
    expect(signals.has_eastern).toBe(true);
  });

  test("paid OpenRouter prototype has Western and Eastern lineage diversity", () => {
    const signals = computeCrossCulturalSignals([
      "openrouter:paid_haiku",
      "openrouter:paid_gpt5_codex_mini",
      "openrouter:paid_deepseek_v32",
      "openrouter:paid_qwen_coder",
      "openrouter:paid_kimi_k2",
      "openrouter:paid_minimax_m2",
      "openrouter:paid_reasoning_east",
    ]);
    expect(signals.distinct_lineages).toBe(6);
    expect(signals.has_western).toBe(true);
    expect(signals.has_eastern).toBe(true);
  });

  test("counts distinct lineages, not raw providers (Popularity Trap mitigation)", () => {
    // All 3 are alibaba_qwen / deepseek combinations
    const signals = computeCrossCulturalSignals([
      "openrouter:free_qwen_coder",
      "ollama:qwen",
      "ollama:deepseek_r1",
    ]);
    // 2 distinct lineages: alibaba_qwen + deepseek
    expect(signals.distinct_lineages).toBe(2);
  });

  test("unclassified providers tracked separately", () => {
    const signals = computeCrossCulturalSignals([
      "claude",
      "completely:unknown",
      "another:unknown",
    ]);
    expect(signals.unclassified_count).toBe(2);
    expect(signals.distinct_lineages).toBe(1);
  });
});

describe("PROVIDER_TO_LINEAGE map invariants", () => {
  test("every provider has a non-empty lineage", () => {
    for (const [provider, lineage] of PROVIDER_TO_LINEAGE) {
      expect(lineage.length).toBeGreaterThan(0);
      expect(provider.length).toBeGreaterThan(0);
    }
  });

  test("every mapped lineage is either Western or Eastern (or fail-open Western)", () => {
    for (const [provider] of PROVIDER_TO_LINEAGE) {
      const region = getRegion(provider);
      // null only happens for unmapped providers; mapped ones always classify
      expect(region).not.toBeNull();
      // assert non-null for type narrowing
      if (region !== null) {
        expect(["western", "eastern"]).toContain(region);
      }
    }
  });
});
