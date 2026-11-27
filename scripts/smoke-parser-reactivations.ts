#!/usr/bin/env bun
/**
 * scripts/smoke-parser-reactivations.ts — validates PR-B (parser fix) by
 * smoke-testing the providers that PR #23 dropped due to multi-line JSON /
 * chatty-preamble output. With the new parseTolerantJsonl util, these
 * should now pass strict (finding_count > 0).
 *
 * Strict pass criteria (same as smoke-fleet-refresh.ts post-review):
 *   dispatch_ok && lineage_ok && finding_count > 0
 *
 * Usage:
 *   bun scripts/smoke-parser-reactivations.ts
 *   bun scripts/smoke-parser-reactivations.ts ollama       # ollama only
 *   bun scripts/smoke-parser-reactivations.ts openrouter   # OR free_reasoning_liquid only
 *
 * Prereqs:
 *   - ollama: codegemma:7b, granite-code:8b, granite3.2:8b, qwen2.5-coder:14b pulled
 *   - $OPENROUTER_API_KEY set
 */

import { dispatchOllama } from "../lib/dispatch-ollama.ts";
import { dispatchOpenrouter } from "../lib/dispatch-openrouter.ts";
import { getLineage } from "../lib/lineage-region-map.ts";
import type { ProviderEntry } from "../lib/types.ts";

const DIFF_PATH = "test/fixtures/smoke-pr-synthetic/input-diff.patch";
const PROMPT_DIR = "prompts";
const RUN_ID = `smoke-parser-${Date.now()}`;
const PROMPT_VERSION = "review-v1.0";

interface SmokeCase {
  alias: ProviderEntry;
  channel: "ollama" | "openrouter";
  model?: string;
  expectedLineage: string;
  /** Per-case dispatch timeout. Defaults to 240s. */
  timeoutMs?: number;
  /** Notes for PR body — what was the original failure mode? */
  reactivationReason: string;
}

// Reactivations that pass strict smoke after the parser fix.
// granite-code:8b: tested + dropped (non-deterministic output, not parser-fixable).
// liquid/lfm-2.5-1.2b-thinking:free: tested + dropped (OR HTTP 502 provider issue).
// nemotron-reasoning: not in this PR (malformed-escape JSON, parser can't repair).
const REACTIVATIONS: SmokeCase[] = [
  {
    alias: "ollama:qwen",
    channel: "ollama",
    model: "qwen2.5-coder:14b",
    expectedLineage: "alibaba_qwen",
    reactivationReason: ":14b emits multi-line pretty-print; bracket-balance scanner now parses it",
  },
  {
    alias: "ollama:codegemma",
    channel: "ollama",
    model: "codegemma:7b",
    expectedLineage: "google",
    reactivationReason: "Google local — pretty-print JSON tolerated",
  },
  {
    alias: "ollama:granite_thinking",
    channel: "ollama",
    model: "granite3.2:8b",
    expectedLineage: "ibm_granite",
    reactivationReason: "IBM reasoning (new lineage) — pretty-print tolerated",
  },
];

interface Result {
  alias: string;
  reactivationReason: string;
  lineage_ok: boolean;
  dispatch_ok: boolean;
  finding_count: number;
  duration_ms: number;
  error?: string;
}

async function runOne(c: SmokeCase): Promise<Result> {
  const result: Result = {
    alias: c.alias,
    reactivationReason: c.reactivationReason,
    lineage_ok: false,
    dispatch_ok: false,
    finding_count: 0,
    duration_ms: 0,
  };

  const actualLineage = getLineage(c.alias);
  result.lineage_ok = actualLineage === c.expectedLineage;
  if (!result.lineage_ok) {
    result.error = `lineage mismatch: expected ${c.expectedLineage}, got ${actualLineage}`;
    return result;
  }

  const start = Date.now();
  try {
    const opts = {
      runId: RUN_ID,
      round: 0,
      promptVersion: PROMPT_VERSION,
      timeoutMs: c.timeoutMs ?? 240_000,
      ...(c.model ? { model: c.model } : {}),
      provider: c.alias,
    };

    const findings =
      c.channel === "ollama"
        ? await dispatchOllama(DIFF_PATH, PROMPT_DIR, opts)
        : await dispatchOpenrouter(DIFF_PATH, PROMPT_DIR, c.alias, opts);

    result.dispatch_ok = true;
    result.finding_count = findings.length;
  } catch (err) {
    result.dispatch_ok = false;
    result.error = (err as Error).message.slice(0, 200);
  }
  result.duration_ms = Date.now() - start;
  return result;
}

function isPass(r: Result): boolean {
  return r.dispatch_ok && r.lineage_ok && r.finding_count > 0;
}

async function main() {
  const filter = process.argv[2];
  const cases = filter
    ? REACTIVATIONS.filter(c => c.channel === filter || c.alias.startsWith(filter))
    : REACTIVATIONS;

  console.log(`[smoke-parser-reactivations] running ${cases.length} cases (filter=${filter ?? "all"})`);
  console.log(`[smoke-parser-reactivations] diff=${DIFF_PATH} runId=${RUN_ID}\n`);

  const results: Result[] = [];
  for (const c of cases) {
    process.stdout.write(`  ${c.alias.padEnd(40)} ... `);
    const r = await runOne(c);
    results.push(r);
    const status = isPass(r) ? "✓" : "✗";
    const detail = !r.dispatch_ok
      ? `FAILED — ${r.error}`
      : r.finding_count === 0
        ? `0 findings (parser couldn't extract — investigate), ${(r.duration_ms / 1000).toFixed(1)}s`
        : `${r.finding_count} findings, ${(r.duration_ms / 1000).toFixed(1)}s`;
    console.log(`${status} ${detail}`);
  }

  const passed = results.filter(isPass).length;
  const failed = results.length - passed;
  console.log(`\n[smoke-parser-reactivations] ${passed} passed / ${failed} failed / ${results.length} total`);
  if (failed > 0) {
    console.log("\nFailed cases:");
    for (const r of results.filter(r => !isPass(r))) {
      const reason = !r.dispatch_ok
        ? r.error
        : !r.lineage_ok
          ? `lineage mismatch (got ${getLineage(r.alias as ProviderEntry)})`
          : "0 findings — parser couldn't extract any JSON object";
      console.log(`  ${r.alias}: ${reason}`);
      console.log(`    (originally dropped because: ${r.reactivationReason})`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[smoke-parser-reactivations] fatal:", err);
  process.exit(2);
});
