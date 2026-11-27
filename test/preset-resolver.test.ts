import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  loadLineagesConfig,
  resolveActivePreset,
} from "../lib/preset-resolver.ts";

describe("preset-resolver — load and parse lineages.json", () => {
  test("loads valid config", async () => {
    const tmpDir = await mkdir(join(tmpdir(), `konsensu-test-${Date.now()}`), { recursive: true });
    if (!tmpDir) throw new Error("tmpdir mkdir failed");
    const cfgPath = join(tmpDir, "lineages.json");

    const validConfig = {
      version: "2",
      active: "test_preset",
      presets: {
        test_preset: {
          name: "Test",
          description: "Test preset",
          providers: ["claude", "codex"],
          merge_threshold: 90,
          plateau_delta: 7,
        },
      },
    };
    await writeFile(cfgPath, JSON.stringify(validConfig));

    const { config, path } = await loadLineagesConfig(cfgPath);
    expect(config.active).toBe("test_preset");
    expect(path).toBe(cfgPath);

    await rm(tmpDir, { recursive: true, force: true });
  });

  test("throws on missing file with helpful message", async () => {
    const missing = join(tmpdir(), `nonexistent-${Date.now()}.json`);
    await expect(loadLineagesConfig(missing)).rejects.toThrow(/failed to read lineages config/);
  });

  test("throws on malformed JSON", async () => {
    const tmpDir = join(tmpdir(), `konsensu-test-malformed-${Date.now()}`);
    await mkdir(tmpDir, { recursive: true });
    const cfgPath = join(tmpDir, "lineages.json");
    await writeFile(cfgPath, "{ not valid json }");

    await expect(loadLineagesConfig(cfgPath)).rejects.toThrow(/malformed JSON/);

    await rm(tmpDir, { recursive: true, force: true });
  });
});

describe("resolveActivePreset — extract providers and apply defaults", () => {
  test("uses preset's merge_threshold when present", () => {
    const config = {
      version: "2",
      active: "p1",
      presets: {
        p1: {
          name: "P1",
          description: "",
          providers: ["claude"],
          merge_threshold: 90,
          plateau_delta: 7,
        },
      },
    };
    const resolved = resolveActivePreset(config, "/fake/path");
    expect(resolved.merge_threshold).toBe(90);
    expect(resolved.plateau_delta).toBe(7);
  });

  test("applies defaults when fields absent", () => {
    const config = {
      version: "2",
      active: "p1",
      presets: {
        p1: {
          name: "P1",
          description: "",
          providers: ["claude"],
        },
      },
    };
    const resolved = resolveActivePreset(config, "/fake/path");
    expect(resolved.merge_threshold).toBe(85);     // default hypothesis
    expect(resolved.plateau_delta).toBe(5);        // default hypothesis (ADR 010)
    expect(resolved.quorum_min_count).toBe(8);
    expect(resolved.quorum_min_lineages).toBe(4);
    expect(resolved.auto_merge_enabled).toBe(false); // disabled by default
  });

  test("normalizes providers (string OR object) to flat string array", () => {
    const config = {
      version: "2",
      active: "p1",
      presets: {
        p1: {
          name: "P1",
          description: "",
          providers: [
            "claude",
            { id: "codex", role: "primary" },
            "openrouter:free_qwen_coder",
          ],
        },
      },
    };
    const resolved = resolveActivePreset(config, "/fake/path");
    expect(resolved.providers).toEqual(["claude", "codex", "openrouter:free_qwen_coder"]);
  });

  test("throws when active preset not found", () => {
    const config = {
      version: "2",
      active: "nonexistent",
      presets: {
        p1: { name: "", description: "", providers: ["claude"] },
      },
    };
    expect(() => resolveActivePreset(config, "/fake/path")).toThrow(/active preset "nonexistent" not found/);
  });

  test("throws when active preset has empty providers", () => {
    const config = {
      version: "2",
      active: "empty",
      presets: {
        empty: { name: "", description: "", providers: [] },
      },
    };
    expect(() => resolveActivePreset(config, "/fake/path")).toThrow(/empty providers list/);
  });

  test("auto_merge.enabled flag carries through", () => {
    const config = {
      version: "2",
      active: "p1",
      presets: {
        p1: {
          name: "",
          description: "",
          providers: ["claude"],
          auto_merge: { enabled: true },
        },
      },
    };
    const resolved = resolveActivePreset(config, "/fake/path");
    expect(resolved.auto_merge_enabled).toBe(true);
  });
});

describe("integration — bundled lineages.zero-cost.json", () => {
  // Save/restore the env var around each test so other test files (or a
  // previously-set env in the shell) aren't silently clobbered.
  let prevEnv: string | undefined;
  beforeEach(() => {
    prevEnv = process.env.KONSENSU_LINEAGES_PATH;
    delete process.env.KONSENSU_LINEAGES_PATH;
  });
  afterEach(() => {
    if (prevEnv === undefined) delete process.env.KONSENSU_LINEAGES_PATH;
    else process.env.KONSENSU_LINEAGES_PATH = prevEnv;
  });

  test("loadLineagesConfig() with no args loads the repo-bundled config", async () => {
    const { config, path } = await loadLineagesConfig();
    expect(path.endsWith("/config/lineages.zero-cost.json")).toBe(true);
    expect(config.active).toBe("konsensu_zero_cost_cli");
    const resolved = resolveActivePreset(config, path);
    expect(resolved.preset_name).toBe("konsensu_zero_cost_cli");
    expect(resolved.providers).toContain("claude");
    expect(resolved.providers).toContain("codex");
    expect(resolved.providers).toContain("openrouter:auto_free");
    expect(resolved.providers.length).toBeGreaterThanOrEqual(6);
    // Sanity: konsensu-specific fields from preset (not just defaults).
    expect(resolved.merge_threshold).toBe(85);
    expect(resolved.auto_merge_enabled).toBe(false);
  });
});

describe("integration — KONSENSU_LINEAGES_PATH env var override", () => {
  let prevEnv: string | undefined;
  beforeEach(() => {
    prevEnv = process.env.KONSENSU_LINEAGES_PATH;
  });
  afterEach(() => {
    if (prevEnv === undefined) delete process.env.KONSENSU_LINEAGES_PATH;
    else process.env.KONSENSU_LINEAGES_PATH = prevEnv;
  });

  test("env var redirects loader to a custom path", async () => {
    const tmpDir = join(tmpdir(), `konsensu-envtest-${Date.now()}`);
    await mkdir(tmpDir, { recursive: true });
    const cfgPath = join(tmpDir, "custom-lineages.json");
    await writeFile(cfgPath, JSON.stringify({
      version: "2",
      active: "custom_preset",
      presets: {
        custom_preset: {
          name: "Custom",
          description: "Env-var redirected",
          providers: ["claude"],
        },
      },
    }));

    process.env.KONSENSU_LINEAGES_PATH = cfgPath;
    try {
      const { config, path } = await loadLineagesConfig();
      expect(path).toBe(cfgPath);
      expect(config.active).toBe("custom_preset");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
