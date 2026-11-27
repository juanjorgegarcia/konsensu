import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { smokeProvider, smokeFleet, SMOKE_TIMEOUT_MS } from "../lib/smoke.ts";
import type { ProviderEntry } from "../lib/types.ts";

const FIXTURES_DIR = join(import.meta.dir, "fixtures", "smoke");
const SMOKE_FINDINGS_FIXTURE = join(FIXTURES_DIR, "smoke-findings.jsonl");
const TINY_BUG_DIFF = join(FIXTURES_DIR, "tiny-bug.diff");
const PROMPT_DIR = join(import.meta.dir, "..", "prompts");

describe("smokeProvider — mock dispatcher returning valid JSONL", () => {
  test("passed=true, findings_count >= 1", async () => {
    const provider: ProviderEntry = "claude";
    const result = await smokeProvider(provider, TINY_BUG_DIFF, PROMPT_DIR, undefined, {
      mockFixturePath: SMOKE_FINDINGS_FIXTURE,
    });
    expect(result.passed).toBe(true);
    expect(result.reason).toBe("ok");
    expect(result.findings_count).toBeGreaterThanOrEqual(1);
    expect(result.duration_ms).toBeGreaterThanOrEqual(0);
    expect(result.provider).toBe(provider);
  });
});

describe("smokeProvider — mock dispatcher returning empty output", () => {
  test("passed=false, reason=no_findings, findings_count=0", async () => {
    // Empty output against tiny-bug.diff (which contains a known credential bug)
    // means the provider either broke JSONL pipeline or did not follow the prompt.
    // Both are smoke failures — the gate must reject them.
    const provider: ProviderEntry = "codex";
    const result = await smokeProvider(provider, TINY_BUG_DIFF, PROMPT_DIR, undefined, {
      mockFixturePath: join(FIXTURES_DIR, "empty-findings.jsonl"),
    });
    expect(result.passed).toBe(false);
    expect(result.reason).toBe("no_findings");
    expect(result.findings_count).toBe(0);
  });
});

describe("smokeProvider — mock dispatcher returning prose (non-JSONL)", () => {
  test("passed=false, reason=non-jsonl", async () => {
    const provider: ProviderEntry = "gemini";
    const result = await smokeProvider(provider, TINY_BUG_DIFF, PROMPT_DIR, undefined, {
      mockFixturePath: join(FIXTURES_DIR, "prose-output.txt"),
    });
    expect(result.passed).toBe(false);
    expect(result.reason).toBe("non-jsonl");
  });
});

describe("smokeProvider — dispatcher throwing", () => {
  test("passed=false, reason=tool_crash", async () => {
    const provider: ProviderEntry = "claude";
    const result = await smokeProvider(provider, TINY_BUG_DIFF, PROMPT_DIR, undefined, {
      throwError: new Error("subprocess crashed"),
    });
    expect(result.passed).toBe(false);
    expect(result.reason).toBe("tool_crash");
  });
});

describe("smokeProvider — timeout", () => {
  test("passed=false, reason=timeout", async () => {
    const provider: ProviderEntry = "claude";
    const result = await smokeProvider(provider, TINY_BUG_DIFF, PROMPT_DIR, 1, {
      delayMs: 100,
      mockFixturePath: SMOKE_FINDINGS_FIXTURE,
    });
    expect(result.passed).toBe(false);
    expect(result.reason).toBe("timeout");
  });
});

describe("smokeFleet", () => {
  test("runs N providers in parallel and returns N results", async () => {
    const providers: ProviderEntry[] = ["claude", "codex", "gemini"];
    const results = await smokeFleet(providers, TINY_BUG_DIFF, PROMPT_DIR, {
      mockFixturePath: SMOKE_FINDINGS_FIXTURE,
    });
    expect(results).toHaveLength(3);
    for (const r of results) {
      expect(r.passed).toBe(true);
      expect(r.provider).toBeTruthy();
    }
  });

  test("SMOKE_TIMEOUT_MS is exported and is 90000", () => {
    expect(SMOKE_TIMEOUT_MS).toBe(90_000);
  });

  test("fleet timeout fires when delayMs exceeds timeoutMs", async () => {
    // Use a tiny timeout (5ms) and a delay (50ms) to trigger the timeout path
    // without slowing the test suite. This validates that smokeFleet passes
    // timeoutMs down to each smokeProvider call.
    const providers: ProviderEntry[] = ["claude"];
    const results = await smokeFleet(
      providers,
      TINY_BUG_DIFF,
      PROMPT_DIR,
      { delayMs: 50, mockFixturePath: SMOKE_FINDINGS_FIXTURE },
      5,
    );
    expect(results).toHaveLength(1);
    const r = results[0]!;
    expect(r.passed).toBe(false);
    expect(r.reason).toBe("timeout");
  });
});
