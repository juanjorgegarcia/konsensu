/**
 * TOML config parsing + resolveTone integration tests — Task 5, review-tone v1.
 *
 * Tests that `resolveTone` correctly handles TOML-parsed config objects, covering
 * the `[review]` section used by consensus-review.ts's config load path.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveTone } from "../lib/tone.ts";

// Simulate what Bun.TOML.parse produces from a [review] section.
function parseToml(src: string): Record<string, unknown> {
  return Bun.TOML.parse(src) as Record<string, unknown>;
}

describe("resolveTone — TOML config integration", () => {
  test("TOML [review] tone=narrative → config source", () => {
    const cfg = parseToml('[review]\ntone = "narrative"');
    expect(resolveTone({}, cfg as any)).toEqual({
      tone: "narrative",
      intensity: "full",
      source: "config",
    });
  });

  test("TOML [review] tone=caveman → config source", () => {
    const cfg = parseToml('[review]\ntone = "caveman"');
    expect(resolveTone({}, cfg as any)).toEqual({
      tone: "caveman",
      intensity: "full",
      source: "config",
    });
  });

  test("TOML [review] tone=caveman + tone_intensity=lite", () => {
    const cfg = parseToml('[review]\ntone = "caveman"\ntone_intensity = "lite"');
    expect(resolveTone({}, cfg as any)).toEqual({
      tone: "caveman",
      intensity: "lite",
      source: "config",
    });
  });

  test("TOML [review] tone=caveman + tone_intensity=ultra", () => {
    const cfg = parseToml('[review]\ntone = "caveman"\ntone_intensity = "ultra"');
    expect(resolveTone({}, cfg as any)).toEqual({
      tone: "caveman",
      intensity: "ultra",
      source: "config",
    });
  });

  test("TOML empty config (no [review] section) → default", () => {
    const cfg = parseToml("[provision]\nprovider = \"oracle\"");
    expect(resolveTone({}, cfg as any)).toEqual({
      tone: "narrative",
      intensity: "full",
      source: "default",
    });
  });

  test("CLI flag overrides TOML config", () => {
    const cfg = parseToml('[review]\ntone = "caveman"\ntone_intensity = "lite"');
    // CLI says narrative — should win over TOML caveman.
    expect(resolveTone({ tone: "narrative" }, cfg as any)).toEqual({
      tone: "narrative",
      intensity: "full",
      source: "cli",
    });
  });

  test("CLI flag caveman + intensity=ultra overrides TOML narrative", () => {
    const cfg = parseToml('[review]\ntone = "narrative"');
    expect(resolveTone({ tone: "caveman", toneIntensity: "ultra" }, cfg as any)).toEqual({
      tone: "caveman",
      intensity: "ultra",
      source: "cli",
    });
  });

  test("invalid TOML tone value → throws", () => {
    const cfg = parseToml('[review]\ntone = "shouty"');
    expect(() => resolveTone({}, cfg as any)).toThrow(/invalid tone/);
  });

  test("invalid TOML tone_intensity value → throws", () => {
    const cfg = parseToml('[review]\ntone = "caveman"\ntone_intensity = "aggressive"');
    expect(() => resolveTone({}, cfg as any)).toThrow(/invalid intensity/);
  });

  test("konsensu.config.example.toml values are valid", () => {
    // Validates that the shipped example config parses without error.
    const raw = readFileSync(join(import.meta.dir, "..", "konsensu.config.example.toml"), "utf-8");
    const cfg = Bun.TOML.parse(raw);
    // Should resolve without error.
    const ctx = resolveTone({}, cfg as any);
    expect(["narrative", "caveman"]).toContain(ctx.tone);
    expect(["lite", "full", "ultra"]).toContain(ctx.intensity);
    expect(ctx.source).toBe("config");
  });
});
