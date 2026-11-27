import { describe, expect, test } from "bun:test";

import {
  decodeOpenRouterAutoFreeProvider,
  encodeOpenRouterAutoFreeProvider,
  expandOpenRouterAutoFreeProviders,
  inferOpenRouterLineage,
  isFreeTextModel,
  selectAutoFreeModels,
} from "../lib/openrouter-catalog.ts";

const models = [
  {
    id: "qwen/qwen3-coder:free",
    name: "Qwen Coder Free",
    description: "code model",
    created: 10,
    context_length: 262_000,
    architecture: { output_modalities: ["text"], modality: "text->text" },
  },
  {
    id: "deepseek/deepseek-r1:free",
    name: "DeepSeek R1 Free",
    description: "reasoning model",
    created: 9,
    context_length: 128_000,
    architecture: { output_modalities: ["text"], modality: "text->text" },
  },
  {
    id: "google/gemma-4-31b-it:free",
    name: "Gemma Free",
    description: "instruct",
    created: 8,
    context_length: 128_000,
    architecture: { output_modalities: ["text"], modality: "text->text" },
  },
  {
    id: "qwen/qwen-small:free",
    name: "Qwen Small Free",
    description: "chat",
    created: 7,
    context_length: 32_000,
    architecture: { output_modalities: ["text"], modality: "text->text" },
  },
  {
    id: "image/foo:free",
    name: "Image Free",
    architecture: { output_modalities: ["image"], modality: "text->image" },
  },
  {
    id: "openai/gpt-paid",
    name: "Paid",
    architecture: { output_modalities: ["text"], modality: "text->text" },
  },
];

describe("OpenRouter catalog helpers", () => {
  test("encodes and decodes runtime auto-free provider aliases", () => {
    const provider = encodeOpenRouterAutoFreeProvider("qwen/qwen3-coder:free");
    expect(provider).toBe("openrouter:auto_free:qwen%2Fqwen3-coder%3Afree");
    expect(decodeOpenRouterAutoFreeProvider(provider)).toBe("qwen/qwen3-coder:free");
    expect(decodeOpenRouterAutoFreeProvider("openrouter:fake_alias")).toBeNull();
  });

  test("filters free text models only", () => {
    expect(isFreeTextModel(models[0]!)).toBe(true);
    expect(isFreeTextModel(models[4]!)).toBe(false);
    expect(isFreeTextModel(models[5]!)).toBe(false);
    expect(isFreeTextModel({ id: "openrouter/owl-alpha" })).toBe(false);
  });

  test("infers lineage from OpenRouter model ids", () => {
    expect(inferOpenRouterLineage("qwen/qwen3-coder:free")).toBe("alibaba_qwen");
    expect(inferOpenRouterLineage("deepseek/deepseek-r1:free")).toBe("deepseek");
    expect(inferOpenRouterLineage("google/gemma-4-31b-it:free")).toBe("google");
    expect(inferOpenRouterLineage("unknown/vendor:free")).toBeNull();
  });

  test("selects free models with per-lineage cap", () => {
    const selected = selectAutoFreeModels(models, { maxModels: 3, maxPerLineage: 1 });
    expect(selected.map((m) => m.id)).toContain("qwen/qwen3-coder:free");
    expect(selected.map((m) => m.id)).toContain("deepseek/deepseek-r1:free");
    expect(selected.filter((m) => m.id.startsWith("qwen/")).length).toBe(1);
    expect(selected.length).toBe(3);
  });

  test("expands openrouter:auto_free into runtime model aliases", async () => {
    const expanded = await expandOpenRouterAutoFreeProviders(
      ["claude", "openrouter:auto_free"],
      models,
    );
    expect(expanded[0]).toBe("claude");
    expect(expanded.slice(1).every((p) => p.startsWith("openrouter:auto_free:"))).toBe(true);
  });

  test("deduplicates repeated openrouter:auto_free expansion", async () => {
    const expanded = await expandOpenRouterAutoFreeProviders(
      ["openrouter:auto_free", "openrouter:auto_free"],
      models,
    );

    expect(expanded.length).toBe(new Set(expanded).size);
  });
});
