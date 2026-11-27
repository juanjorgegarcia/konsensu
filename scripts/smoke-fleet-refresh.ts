#!/usr/bin/env bun
/**
 * scripts/smoke-fleet-refresh.ts — validates the fleet refresh PR (2026-05-05).
 *
 * For each new/modified provider alias, runs a real dispatch against a synthetic
 * diff and reports: lineage lookup correctness, subprocess exit, JSONL parseability.
 *
 * Scope: tier-1 (free/subscription) reasoning fleet ONLY. Tier-2 paid reasoning
 * aliases are registered but NOT smoke-tested here (would burn OpenRouter credits).
 *
 * Usage:
 *   bun scripts/smoke-fleet-refresh.ts            # all tier-1 new aliases
 *   bun scripts/smoke-fleet-refresh.ts ollama     # ollama only
 *   bun scripts/smoke-fleet-refresh.ts opencode   # opencode-go only
 *   bun scripts/smoke-fleet-refresh.ts openrouter # OR free reasoning only
 *
 * Prereqs:
 *   - ollama: mistral-small:latest pulled (only ollama provider in smoke after
 *     2026-05-05 drops; granite_thinking/granite_code/codegemma/phi4_reasoning
 *     reactivation deferred to PR-B parser fix)
 *   - opencode: OpenCode Go subscription auth configured
 *   - openrouter: $OPENROUTER_API_KEY set
 */

import { dispatchOllama } from "../lib/dispatch-ollama.ts";
import { dispatchOpencode } from "../lib/dispatch-opencode.ts";
import { dispatchOpenrouter } from "../lib/dispatch-openrouter.ts";
import { getLineage } from "../lib/lineage-region-map.ts";
import type { ProviderEntry } from "../lib/types.ts";

const DIFF_PATH = "test/fixtures/smoke-pr-synthetic/input-diff.patch";
const PROMPT_DIR = "prompts";
const RUN_ID = `smoke-fleet-${Date.now()}`;
const PROMPT_VERSION = "review-v1.0";

interface SmokeCase {
  alias: ProviderEntry;
  channel: "ollama" | "opencode" | "openrouter";
  model?: string;
  expectedLineage: string;
  /**
   * Per-case dispatch timeout. Defaults to 240s. Reasoning-class models
   * (kimi-k2.6, deepseek-v4-pro) need 360s+ to match dispatcher registry.
   */
  timeoutMs?: number;
}

// Smoke covers ONLY providers we claim to validate. Empirically broken
// providers dropped 2026-05-05 after strict-criteria smoke:
// - codegemma:7b, granite_thinking, granite_code, qwen2.5-coder:14b: pretty-print JSON
// - liquid 1.2B, nemotron-reasoning: malformed JSONL / pretty-print
// - phi4-reasoning:14b: VRAM-incompatible on RTX 3080 12GB
// All pending PR-B parser fix for reactivation. The qwen alias remains
// registered with `:latest` (pre-bump value) so the lib doesn't lose its
// alibaba_qwen local entry; the bump itself is reverted until parser supports
// multi-line JSON.
const NEW_ALIASES: SmokeCase[] = [
  // ── Ollama: working bump only ──
  { alias: "ollama:mistral", channel: "ollama", model: "mistral-small:latest", expectedLineage: "mistral" },

  // ── OpenCode Go: corrected IDs + new (6 entries, all smoke-validated) ──
  // Per-case timeoutMs aligned with parallel-dispatch.ts registry closures so
  // smoke evidence transfers to production (registry hardcodes timeoutMs after
  // ...o spread, callers can't override). go_deepseek + go_kimi are reasoning-
  // class, need 360s; others routinely complete <60s under 180s production cap.
  { alias: "opencode:go_deepseek", channel: "opencode", model: "opencode-go/deepseek-v4-pro", expectedLineage: "deepseek",      timeoutMs: 360_000 },
  { alias: "opencode:go_kimi",     channel: "opencode", model: "opencode-go/kimi-k2.6",        expectedLineage: "moonshot_kimi", timeoutMs: 360_000 },
  { alias: "opencode:go_qwen",     channel: "opencode", model: "opencode-go/qwen3.6-plus",     expectedLineage: "alibaba_qwen",  timeoutMs: 180_000 },
  { alias: "opencode:go_glm",      channel: "opencode", model: "opencode-go/glm-5.1",          expectedLineage: "zhipu_glm",     timeoutMs: 180_000 },
  { alias: "opencode:go_minimax",  channel: "opencode", model: "opencode-go/minimax-m2.7",     expectedLineage: "minimax",       timeoutMs: 180_000 },
  { alias: "opencode:go_mimo",     channel: "opencode", model: "opencode-go/mimo-v2.5-pro",    expectedLineage: "xiaomi_mimo",   timeoutMs: 180_000 },

  // OpenRouter free reasoning (tier-1) empty after smoke; PR-B reactivation pending.
];

export interface Result {
  alias: string;
  lineage_ok: boolean;
  dispatch_ok: boolean;
  finding_count: number;
  duration_ms: number;
  error?: string;
}

async function runOne(c: SmokeCase): Promise<Result> {
  const result: Result = {
    alias: c.alias,
    lineage_ok: false,
    dispatch_ok: false,
    finding_count: 0,
    duration_ms: 0,
  };

  // 1. Lineage check
  const actualLineage = getLineage(c.alias);
  result.lineage_ok = actualLineage === c.expectedLineage;
  if (!result.lineage_ok) {
    result.error = `lineage mismatch: expected ${c.expectedLineage}, got ${actualLineage}`;
    return result;
  }

  // 2. Dispatch check
  const start = Date.now();
  try {
    let findings;
    const opts = {
      runId: RUN_ID,
      round: 0,
      promptVersion: PROMPT_VERSION,
      timeoutMs: c.timeoutMs ?? 240_000,
      ...(c.model ? { model: c.model } : {}),
      provider: c.alias,
    };

    if (c.channel === "ollama") {
      findings = await dispatchOllama(DIFF_PATH, PROMPT_DIR, opts);
    } else if (c.channel === "opencode") {
      findings = await dispatchOpencode(DIFF_PATH, PROMPT_DIR, opts);
    } else {
      findings = await dispatchOpenrouter(DIFF_PATH, PROMPT_DIR, c.alias, opts);
    }

    result.dispatch_ok = true;
    result.finding_count = findings.length;
  } catch (err) {
    result.dispatch_ok = false;
    result.error = (err as Error).message.slice(0, 200);
  }
  result.duration_ms = Date.now() - start;
  return result;
}

/**
 * Strict pass criteria: dispatch must complete AND lineage map must resolve
 * AND finding_count must be > 0. Empty findings on the synthetic 3-bug diff
 * indicate the model returned non-JSONL content (pretty-print JSON, prose,
 * truncation) — same silent-failure pattern that konsensu's whole thesis
 * (per ADR 005) is built to surface, not swallow. Lenient criteria
 * (`dispatch_ok && lineage_ok`) marks pretty-print models as ✓ with 0 findings,
 * which contradicts the project's silent-failure-detection goal.
 */
export function isPass(r: Result): boolean {
  return r.dispatch_ok && r.lineage_ok && r.finding_count > 0;
}

async function main() {
  const filter = process.argv[2];
  const cases = filter
    ? NEW_ALIASES.filter(c => c.channel === filter || c.alias.startsWith(filter))
    : NEW_ALIASES;

  console.log(`[smoke-fleet-refresh] running ${cases.length} cases (filter=${filter ?? "all"})`);
  console.log(`[smoke-fleet-refresh] diff=${DIFF_PATH} promptDir=${PROMPT_DIR} runId=${RUN_ID}\n`);

  const results: Result[] = [];
  for (const c of cases) {
    process.stdout.write(`  ${c.alias.padEnd(45)} ... `);
    const r = await runOne(c);
    results.push(r);
    const status = isPass(r) ? "✓" : "✗";
    const detail = !r.dispatch_ok
      ? `FAILED — ${r.error}`
      : r.finding_count === 0
        ? `0 findings (silent failure — likely pretty-print JSON or non-JSONL output), ${(r.duration_ms / 1000).toFixed(1)}s`
        : `${r.finding_count} findings, ${(r.duration_ms / 1000).toFixed(1)}s`;
    console.log(`${status} ${detail}`);
  }

  const passed = results.filter(isPass).length;
  const failed = results.length - passed;
  console.log(`\n[smoke-fleet-refresh] ${passed} passed / ${failed} failed / ${results.length} total`);
  if (failed > 0) {
    console.log("\nFailed cases:");
    for (const r of results.filter(r => !isPass(r))) {
      // r.dispatch_ok=false covers both lineage failures (early return with
      // r.error set) and dispatch errors. The !r.lineage_ok branch is unreachable
      // here since runOne returns early on lineage mismatch with dispatch_ok=false.
      const reason = !r.dispatch_ok
        ? r.error
        : "0 findings — model returned no parseable JSONL on synthetic 3-bug diff";
      console.log(`  ${r.alias}: ${reason}`);
    }
    process.exit(1);
  }
}

// Only run main() when this file is the entry point (e.g.
// `bun scripts/smoke-fleet-refresh.ts`). Imports from test files must NOT
// trigger real dispatches — `isPass`/`Result` are exported for unit testing
// and importing should be side-effect-free.
if (import.meta.main) {
  main().catch((err) => {
    console.error("[smoke-fleet-refresh] fatal:", err);
    process.exit(2);
  });
}
