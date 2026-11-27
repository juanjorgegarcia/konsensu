/**
 * Tests for the centralized timeout policy.
 *
 * Replaces 6 ad-hoc DEFAULT_TIMEOUT_MS constants across dispatch-*.ts AND
 * 6 per-provider timeoutMs overrides in parallel-dispatch.ts (12 lugares
 * spread across 8 files). Single source of truth here.
 *
 * Heuristic: timeout = base[class] + perKb[class] * promptKbCeil
 *
 * Empirical calibration (smoke runs 2026-05-05):
 * - claude solo on 50KB diff: 228s actual → reasoning class with 50KB → 260s budget ✓
 * - opencode:go_kimi smoke: 149s → reasoning class fits comfortably ✓
 * - opencode:go_qwen smoke: 32s → standard class with 50KB → 160s budget (over-budget OK)
 * - ollama:mistral smoke: 101s → local class with 50KB → 130s budget ✓
 */

import { describe, expect, test } from "bun:test";
import {
  computeTimeout,
  resolveClass,
  CLASS_BASE_MS,
  CLASS_PER_KB_MS,
  MAX_TIMEOUT_MS,
  type ProviderClass,
} from "../lib/timeout-policy.ts";

describe("resolveClass — provider → class", () => {
  test("known frontier reasoning providers map to 'reasoning'", () => {
    expect(resolveClass("claude")).toBe("reasoning");
    expect(resolveClass("codex")).toBe("reasoning");
  });

  test("known opencode-go reasoning aliases map to 'reasoning'", () => {
    expect(resolveClass("opencode:go_deepseek")).toBe("reasoning");
    expect(resolveClass("opencode:go_kimi")).toBe("reasoning");
    expect(resolveClass("opencode:go_mimo")).toBe("reasoning");
  });

  test("opencode-go non-reasoning aliases map to 'standard'", () => {
    expect(resolveClass("opencode:go_qwen")).toBe("standard");
    expect(resolveClass("opencode:go_glm")).toBe("standard");
    expect(resolveClass("opencode:go_minimax")).toBe("standard");
  });

  test("frontier non-reasoning CLIs map to 'standard'", () => {
    expect(resolveClass("gemini")).toBe("standard");
    expect(resolveClass("copilot")).toBe("standard");
    expect(resolveClass("opencode")).toBe("standard");
  });

  test("ollama:* generalist providers default to 'local'", () => {
    // Note: ollama:deepseek_r1 and ollama:granite_thinking are reasoning models
    // and have explicit overrides — see "ollama reasoning models" describe block below.
    expect(resolveClass("ollama:qwen")).toBe("local");
    expect(resolveClass("ollama:mistral")).toBe("local");
    expect(resolveClass("ollama:codegemma")).toBe("local");
    expect(resolveClass("ollama:deepseek_coder")).toBe("local");
  });

  test("openrouter:paid_reasoning_* providers map to 'reasoning'", () => {
    // paid_reasoning_west removed 2026-05-05 (opus via claude CLI sub instead).
    expect(resolveClass("openrouter:paid_reasoning_east")).toBe("reasoning");
    expect(resolveClass("openrouter:paid_reasoning_qwen_thinking")).toBe("reasoning");
    expect(resolveClass("openrouter:paid_reasoning_anthropic_thinking")).toBe("reasoning");
  });

  test("openrouter:free_* generalist providers map to 'standard'", () => {
    expect(resolveClass("openrouter:free_general")).toBe("standard");
    expect(resolveClass("openrouter:free_coding")).toBe("standard");
    expect(resolveClass("openrouter:free_minimax")).toBe("standard");
  });

  test("openrouter:free_reasoning_* maps to 'reasoning' (forward-looking prefix rule)", () => {
    // Forward-looking prefix rule: no current free OR reasoning providers exist
    // (liquid + nemotron-reasoning both dropped post-smoke 2026-05-05). Test
    // ensures prefix ordering is correct for when they eventually appear, so the
    // free_reasoning_ prefix wins over the openrouter: catch-all → "standard".
    expect(resolveClass("openrouter:free_reasoning_qwen")).toBe("reasoning");
    expect(resolveClass("openrouter:free_reasoning_future_model")).toBe("reasoning");
  });

  test("openrouter:paid_* generalist (non-reasoning) maps to 'standard'", () => {
    expect(resolveClass("openrouter:paid_haiku")).toBe("standard");
    expect(resolveClass("openrouter:paid_gemini_pro")).toBe("standard");
    expect(resolveClass("openrouter:paid_qwen_coder")).toBe("standard");
  });

  test("unknown providers default to 'standard' (safe middle ground)", () => {
    expect(resolveClass("totally:unknown")).toBe("standard");
    expect(resolveClass("future:provider")).toBe("standard");
  });
});

describe("computeTimeout — empirical calibration vs smoke + concurrent dispatch data", () => {
  test("claude on 33KB diff under concurrent load allows >200s", () => {
    // Empirical (PR #27 v2 dogfood 2026-05-05): claude killed at 200.031s on
    // 33KB concurrent dispatch. Per-KB factor calibrated for solo runs (4s/KB)
    // is too tight under concurrent load. Bumped reasoning factor to 6s/KB.
    const t = computeTimeout("claude", 33 * 1024);
    expect(t).toBeGreaterThan(200_000);
  });

  test("claude on 50KB diff allows >228s (solo standalone reference)", () => {
    const fiftyKb = 50 * 1024;
    const t = computeTimeout("claude", fiftyKb);
    expect(t).toBeGreaterThan(228_000);
  });

  test("gemini on 33KB diff under concurrent load allows >126s", () => {
    // Empirical (PR #27 v2 dogfood): gemini timed out at standard-class budget
    // 60+33*2=126s. Standard factor bumped 2→3 s/KB to account for concurrent.
    const t = computeTimeout("gemini", 33 * 1024);
    expect(t).toBeGreaterThan(126_000);
  });

  test("opencode:go_kimi on 50KB diff allows >150s (smoke v5 actual)", () => {
    const fiftyKb = 50 * 1024;
    const t = computeTimeout("opencode:go_kimi", fiftyKb);
    // Empirical: kimi-k2.6 smoke v5 took 149.2s on synthetic diff.
    expect(t).toBeGreaterThan(150_000);
  });

  test("ollama:mistral on 50KB diff allows >101s (smoke v5 actual)", () => {
    const fiftyKb = 50 * 1024;
    const t = computeTimeout("ollama:mistral", fiftyKb);
    // Empirical: mistral-small smoke v5 took 101.2s on synthetic diff.
    expect(t).toBeGreaterThan(101_000);
  });

  test("small prompts (<5KB) get reasonable lower-bound timeout", () => {
    // A 1KB prompt should still get >= base timeout for its class.
    const t = computeTimeout("claude", 1024);
    expect(t).toBeGreaterThanOrEqual(CLASS_BASE_MS.reasoning);
  });

  test("computeTimeout scales linearly with promptSizeBytes (per-class factor)", () => {
    const small = computeTimeout("gemini", 1024);   // 1KB
    const large = computeTimeout("gemini", 100 * 1024); // 100KB
    // 99 KB difference × per-kb factor should be in (large - small)
    const expectedDelta = 99 * CLASS_PER_KB_MS.standard;
    expect(large - small).toBe(expectedDelta);
  });

  test("ceil rounds promptSizeBytes up to whole KB", () => {
    // 1500 bytes → ceil(1500/1024) = 2 KB → base + 2 * factor
    const t = computeTimeout("claude", 1500);
    const expected = CLASS_BASE_MS.reasoning + 2 * CLASS_PER_KB_MS.reasoning;
    expect(t).toBe(expected);
  });

  test("zero-byte prompt → just the base timeout", () => {
    const t = computeTimeout("claude", 0);
    expect(t).toBe(CLASS_BASE_MS.reasoning);
  });
});

describe("class taxonomy — reasoning > standard ≥ local on per-KB cost", () => {
  test("reasoning per-KB factor > standard per-KB factor", () => {
    expect(CLASS_PER_KB_MS.reasoning).toBeGreaterThan(CLASS_PER_KB_MS.standard);
  });

  test("local base timeout < reasoning/standard base (no network)", () => {
    expect(CLASS_BASE_MS.local).toBeLessThan(CLASS_BASE_MS.reasoning);
    expect(CLASS_BASE_MS.local).toBeLessThan(CLASS_BASE_MS.standard);
  });
});

describe("upper bound cap — prevent unbounded timeouts on huge prompts", () => {
  test("computeTimeout respects MAX_TIMEOUT_MS for very large prompts", () => {
    // 1 MB prompt in reasoning class without cap = 60_000 + 1024*4_000 = 4.156M ms = 69 minutes.
    // Real production ceiling: 10 min is the hard upper bound (caller can override via opts.timeoutMs if intentional).
    const huge = computeTimeout("claude", 1_000_000);
    expect(huge).toBeLessThanOrEqual(600_000);
  });

  test("MAX_TIMEOUT_MS exported as constant for callers/tests", () => {
    // Ensure the cap value is visible/documented.
    expect(MAX_TIMEOUT_MS).toBe(600_000);
  });

  test("normal-sized prompts unaffected by cap", () => {
    // 50 KB prompt in reasoning = 60+50*6 = 360s (concurrent-calibrated factors), below cap.
    const normal = computeTimeout("claude", 50 * 1024);
    expect(normal).toBe(360_000);
    expect(normal).toBeLessThan(600_000);
  });
});

describe("ollama reasoning models — explicit class assignment (PR #27 dogfood empirical)", () => {
  // Empirical 2026-05-05 dogfood: ollama:deepseek_r1 timed out at 130s under
  // 'local' class budget. deepseek-r1 IS a reasoning model — its compute time
  // tracks reasoning class, not local generalist.
  test("ollama:deepseek_r1 maps to 'reasoning' (it's a reasoning model)", () => {
    expect(resolveClass("ollama:deepseek_r1")).toBe("reasoning");
  });

  test("ollama:granite_thinking maps to 'reasoning'", () => {
    expect(resolveClass("ollama:granite_thinking")).toBe("reasoning");
  });

  test("ollama:qwen (coder generalist) stays in 'local' class", () => {
    expect(resolveClass("ollama:qwen")).toBe("local");
  });

  test("ollama:deepseek_coder (coder generalist) stays in 'local' class", () => {
    expect(resolveClass("ollama:deepseek_coder")).toBe("local");
  });
});
