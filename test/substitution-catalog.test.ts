import { describe, expect, test } from "bun:test";
import { lookupSubstitutions, SUBSTITUTION_CATALOG } from "../lib/substitution-catalog.ts";

describe("SUBSTITUTION_CATALOG", () => {
  test("lookupSubstitutions returns entry with correct candidates for openrouter:free_minimax", () => {
    const entry = lookupSubstitutions("openrouter:free_minimax");
    expect(entry).toBeDefined();
    expect(entry!.excluded_provider).toBe("openrouter:free_minimax");
    expect(entry!.candidates).toHaveLength(3);
    const aliases = entry!.candidates.map((c) => c.alias);
    expect(aliases).toContain("openrouter:free_glm");
    expect(aliases).toContain("openrouter:free_baidu");
    expect(aliases).toContain("openrouter:free_ring");
  });

  test("lookupSubstitutions returns undefined for unknown provider", () => {
    const entry = lookupSubstitutions("nonexistent:provider");
    expect(entry).toBeUndefined();
  });

  test("catalog covers oauth_cli providers with notes", () => {
    const claude = lookupSubstitutions("claude");
    expect(claude).toBeDefined();
    expect(claude!.category).toBe("oauth_cli");
    expect(claude!.notes).toBeTruthy();
  });

  test("copilot entry has empty candidates array", () => {
    const copilot = lookupSubstitutions("copilot");
    expect(copilot).toBeDefined();
    expect(copilot!.candidates).toHaveLength(0);
    expect(copilot!.notes).toBeTruthy();
  });

  test("catalog entries have valid candidate structure", () => {
    for (const entry of SUBSTITUTION_CATALOG) {
      for (const c of entry.candidates) {
        expect(c.alias).toBeTruthy();
        expect(c.model_id).toBeTruthy();
        expect(c.lineage).toBeTruthy();
        expect(["western", "eastern"]).toContain(c.region);
        expect(c.why).toBeTruthy();
      }
    }
  });
});
