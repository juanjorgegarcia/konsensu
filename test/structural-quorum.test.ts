import { describe, expect, test, beforeEach, afterEach, spyOn } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import {
  DEFAULT_STRUCTURAL_QUORUM,
  loadStructuralQuorum,
  checkStructuralQuorum,
} from "../lib/structural-quorum.ts";

// ── DEFAULT_STRUCTURAL_QUORUM ─────────────────────────────────────────────────

describe("DEFAULT_STRUCTURAL_QUORUM", () => {
  test("requires western triad lineages", () => {
    expect(DEFAULT_STRUCTURAL_QUORUM.required_lineages).toContain("anthropic");
    expect(DEFAULT_STRUCTURAL_QUORUM.required_lineages).toContain("openai");
    expect(DEFAULT_STRUCTURAL_QUORUM.required_lineages).toContain("google");
  });

  test("eastern_min_count is 1", () => {
    expect(DEFAULT_STRUCTURAL_QUORUM.eastern_min_count).toBe(1);
  });
});

// ── loadStructuralQuorum ──────────────────────────────────────────────────────

describe("loadStructuralQuorum", () => {
  let tmpDir: string;
  let konsensuDir: string;

  beforeEach(async () => {
    tmpDir = join(tmpdir(), `sq-test-${randomUUID()}`);
    konsensuDir = join(tmpDir, ".konsensu");
    await mkdir(konsensuDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("returns default when .konsensu/structural-quorum.json absent", async () => {
    const result = await loadStructuralQuorum(tmpDir);
    expect(result).toEqual(DEFAULT_STRUCTURAL_QUORUM);
  });

  test("returns parsed override when file present and valid", async () => {
    const override = {
      required_lineages: ["anthropic", "openai"],
      eastern_min_count: 2,
    };
    await writeFile(
      join(konsensuDir, "structural-quorum.json"),
      JSON.stringify(override),
      "utf-8",
    );
    const result = await loadStructuralQuorum(tmpDir);
    expect(result.required_lineages).toEqual(["anthropic", "openai"]);
    expect(result.eastern_min_count).toBe(2);
  });

  test("falls back to default + console.warn when override JSON malformed", async () => {
    await writeFile(
      join(konsensuDir, "structural-quorum.json"),
      "{ not valid json",
      "utf-8",
    );
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await loadStructuralQuorum(tmpDir);
      expect(result).toEqual(DEFAULT_STRUCTURAL_QUORUM);
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("structural-quorum.json"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("falls back to default + console.warn when required_lineages is wrong type", async () => {
    // Valid JSON but wrong types — the shape validator must catch this and warn
    await writeFile(
      join(konsensuDir, "structural-quorum.json"),
      JSON.stringify({ required_lineages: "anthropic", eastern_min_count: "one" }),
      "utf-8",
    );
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await loadStructuralQuorum(tmpDir);
      expect(result).toEqual(DEFAULT_STRUCTURAL_QUORUM);
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("shape validation failed"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("falls back to default when eastern_min_count is negative (silent identity-claim bypass)", async () => {
    await writeFile(
      join(konsensuDir, "structural-quorum.json"),
      JSON.stringify({ required_lineages: ["anthropic"], eastern_min_count: -1 }),
      "utf-8",
    );
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await loadStructuralQuorum(tmpDir);
      expect(result).toEqual(DEFAULT_STRUCTURAL_QUORUM);
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("eastern_min_count is negative"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("falls back to default when required_lineages contains non-string element", async () => {
    await writeFile(
      join(konsensuDir, "structural-quorum.json"),
      JSON.stringify({ required_lineages: ["anthropic", 42], eastern_min_count: 1 }),
      "utf-8",
    );
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = await loadStructuralQuorum(tmpDir);
      expect(result).toEqual(DEFAULT_STRUCTURAL_QUORUM);
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("non-string element"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });
});

// ── checkStructuralQuorum ─────────────────────────────────────────────────────

describe("checkStructuralQuorum", () => {
  test("passes for {claude, codex, gemini, openrouter:free_minimax}", () => {
    const result = checkStructuralQuorum(
      ["claude", "codex", "gemini", "openrouter:free_minimax"],
      DEFAULT_STRUCTURAL_QUORUM,
    );
    expect(result.passed).toBe(true);
    expect(result.missing_lineages).toHaveLength(0);
    expect(result.eastern_count).toBeGreaterThanOrEqual(1);
  });

  test("fails for {claude, codex, openrouter:free_minimax} — missing google", () => {
    const result = checkStructuralQuorum(
      ["claude", "codex", "openrouter:free_minimax"],
      DEFAULT_STRUCTURAL_QUORUM,
    );
    expect(result.passed).toBe(false);
    expect(result.missing_lineages).toContain("google");
    expect(result.reason).toMatch(/google/);
  });

  test("fails for {claude, codex, gemini} — no eastern", () => {
    const result = checkStructuralQuorum(
      ["claude", "codex", "gemini"],
      DEFAULT_STRUCTURAL_QUORUM,
    );
    expect(result.passed).toBe(false);
    expect(result.eastern_count).toBe(0);
    expect(result.reason).toMatch(/eastern_min_count/);
  });

  test("fails for {claude, codex, gemini, copilot} — copilot is western, eastern_min not met", () => {
    const result = checkStructuralQuorum(
      ["claude", "codex", "gemini", "copilot"],
      DEFAULT_STRUCTURAL_QUORUM,
    );
    expect(result.passed).toBe(false);
    expect(result.eastern_count).toBe(0);
    expect(result.reason).toMatch(/eastern_min_count/);
  });

  test("exposes correct eastern_min from policy", () => {
    const result = checkStructuralQuorum(["claude", "codex", "gemini"], DEFAULT_STRUCTURAL_QUORUM);
    expect(result.eastern_min).toBe(DEFAULT_STRUCTURAL_QUORUM.eastern_min_count);
  });
});
