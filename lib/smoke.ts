import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import type { ProviderEntry } from "./types.ts";
import { dispatchClaude } from "./dispatch-claude.ts";
import { dispatchCodex } from "./dispatch-codex.ts";
import { dispatchGemini } from "./dispatch-gemini.ts";
import { dispatchCopilot } from "./dispatch-copilot.ts";
import { dispatchOpencode } from "./dispatch-opencode.ts";
import { dispatchOllama } from "./dispatch-ollama.ts";
import { dispatchOpenrouter, OPENROUTER_MODELS } from "./dispatch-openrouter.ts";
import { isOpenRouterAutoFreeProvider } from "./openrouter-catalog.ts";
import type { Finding } from "./types.ts";

// ── Default fixture path ──────────────────────────────────────────────────────

const DEFAULT_FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "test",
  "fixtures",
  "smoke",
  "tiny-bug.diff",
);

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SmokeResult {
  provider: ProviderEntry;
  passed: boolean;
  reason: string;
  findings_count?: number;
  duration_ms: number;
}

/**
 * Options for injecting test behavior without calling real LLMs.
 * In production these are never set.
 */
export interface SmokeMockOpts {
  mockFixturePath?: string;
  throwError?: Error;
  delayMs?: number;
}

/**
 * The smoke fixture (tiny-bug.diff) is source code, so the gate exercises the
 * code-review modality. Passed explicitly rather than left to each dispatcher's
 * default — see test/prompt-files-resolve.test.ts.
 */
const SMOKE_PROMPT_VERSION = "review-code-v1.0";

type DispatchFn = (
  diffPath: string,
  promptDir: string,
  opts: {
    runId: string;
    round: number;
    promptVersion: string;
    mockFixturePath?: string;
    reviewPromptFile?: string;
  },
) => Promise<Finding[]>;

// ── Registry ──────────────────────────────────────────────────────────────────

function buildRegistry(): ReadonlyMap<ProviderEntry, DispatchFn> {
  const reg = new Map<ProviderEntry, DispatchFn>();
  reg.set("claude", dispatchClaude);
  reg.set("codex", dispatchCodex);
  reg.set("gemini", dispatchGemini);
  reg.set("copilot", dispatchCopilot);
  reg.set("opencode", dispatchOpencode);
  reg.set("ollama:qwen",             (d, p, o) => dispatchOllama(d, p, { ...o, model: "qwen2.5-coder:14b",   provider: "ollama:qwen" }));
  reg.set("ollama:deepseek_r1",      (d, p, o) => dispatchOllama(d, p, { ...o, model: "deepseek-r1:latest",  provider: "ollama:deepseek_r1" }));
  reg.set("ollama:deepseek_coder",   (d, p, o) => dispatchOllama(d, p, { ...o, model: "deepseek-coder:6.7b", provider: "ollama:deepseek_coder" }));
  reg.set("ollama:mistral",          (d, p, o) => dispatchOllama(d, p, { ...o, model: "mistral-small:latest",provider: "ollama:mistral" }));
  reg.set("ollama:devstral",         (d, p, o) => dispatchOllama(d, p, { ...o, model: "devstral:24b",        provider: "ollama:devstral" }));
  reg.set("ollama:llama",            (d, p, o) => dispatchOllama(d, p, { ...o, model: "llama3.1:latest",     provider: "ollama:llama" }));
  reg.set("ollama:codegemma",        (d, p, o) => dispatchOllama(d, p, { ...o, model: "codegemma:7b",        provider: "ollama:codegemma" }));
  reg.set("ollama:granite_thinking", (d, p, o) => dispatchOllama(d, p, { ...o, model: "granite3.2:8b",       provider: "ollama:granite_thinking" }));
  reg.set("opencode:go_deepseek", (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/deepseek-v4-pro",  provider: "opencode:go_deepseek" }));
  reg.set("opencode:go_kimi",     (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/kimi-k2.6",         provider: "opencode:go_kimi" }));
  reg.set("opencode:go_qwen",     (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/qwen3.6-plus",      provider: "opencode:go_qwen" }));
  reg.set("opencode:go_glm",      (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/glm-5.1",           provider: "opencode:go_glm" }));
  reg.set("opencode:go_minimax",  (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/minimax-m2.7",      provider: "opencode:go_minimax" }));
  reg.set("opencode:go_mimo",     (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/mimo-v2.5-pro",     provider: "opencode:go_mimo" }));
  for (const alias of OPENROUTER_MODELS.keys()) {
    const captured = alias;
    reg.set(captured, (d, p, o) => dispatchOpenrouter(d, p, captured, o));
  }
  return reg;
}

const SMOKE_REGISTRY: ReadonlyMap<ProviderEntry, DispatchFn> = buildRegistry();

/**
 * Default smoke timeout. Provider's own heartbeat is the primary dead-man
 * switch; this is defense-in-depth against dispatchers that loop continuously
 * producing noise rather than stalling.
 */
export const SMOKE_TIMEOUT_MS = 90_000;

// ── Core ──────────────────────────────────────────────────────────────────────

/**
 * Validate whether raw output from a provider constitutes a passing smoke
 * result. Pass criterion: ≥1 parsed finding with severity_raw + title fields
 * OR explicit empty output (clean code signal).
 */
function evaluateSmokeOutput(raw: string): { passed: boolean; reason: string; findings_count: number } {
  const cleaned = raw.trim();

  // Empty output means the provider returned nothing for a diff that contains
  // a known hardcoded-credential bug — either JSONL pipeline is broken or the
  // prompt format was not followed. Both are fail cases for the smoke gate.
  if (!cleaned) {
    return { passed: false, reason: "no_findings", findings_count: 0 };
  }

  // Try to parse each non-empty line as JSON
  const lines = cleaned.split("\n").filter((l) => l.trim());
  let validCount = 0;

  for (const line of lines) {
    try {
      const obj = JSON.parse(line.trim()) as Record<string, unknown>;
      if (obj && typeof obj === "object" && "severity_raw" in obj && "title" in obj) {
        validCount++;
      } else {
        // Line parsed as JSON but missing required fields — still count as non-jsonl
        return { passed: false, reason: "non-jsonl", findings_count: 0 };
      }
    } catch {
      // Not valid JSON on this line — prose or malformed
      return { passed: false, reason: "non-jsonl", findings_count: 0 };
    }
  }

  return { passed: true, reason: "ok", findings_count: validCount };
}

/**
 * Run smoke check on a single provider.
 *
 * In production: calls the real dispatcher with the tiny-bug.diff fixture.
 * In tests: accepts SmokeMockOpts to inject behavior without LLM calls.
 *
 * Pass criterion: provider returns ≥1 valid JSONL finding (with severity_raw
 * and title). Empty output, non-JSONL, dispatcher throw, and timeout all fail.
 *
 * @param fixturePath  Path to the diff to send (default: tiny-bug.diff)
 * @param promptDir    Directory containing prompt templates
 * @param timeoutMs    Abort after this many ms (default: no timeout for smoke)
 * @param mockOpts     Test-injection options (never set in production)
 */
export async function smokeProvider(
  provider: ProviderEntry,
  fixturePath: string = DEFAULT_FIXTURE_PATH,
  promptDir: string,
  timeoutMs?: number,
  mockOpts?: SmokeMockOpts,
): Promise<SmokeResult> {
  const t0 = Date.now();

  const runPromise = async (): Promise<SmokeResult> => {
    // Test injection: simulate throw
    if (mockOpts?.throwError) {
      throw mockOpts.throwError;
    }

    // Test injection: simulate delay (for timeout test)
    if (mockOpts?.delayMs) {
      await new Promise<void>((r) => setTimeout(r, mockOpts.delayMs!));
    }

    let raw: string;

    if (mockOpts?.mockFixturePath) {
      // Test mock: read fixture file directly to simulate dispatcher output
      raw = await readFile(mockOpts.mockFixturePath, "utf-8");
    } else {
      // Real dispatch: use the dispatcher registry
      const fn = SMOKE_REGISTRY.get(provider) ??
        (isOpenRouterAutoFreeProvider(provider)
          ? ((d: string, p: string, o: Parameters<DispatchFn>[2]) => dispatchOpenrouter(d, p, provider, o))
          : undefined);

      if (!fn) {
        return {
          provider,
          passed: false,
          reason: "tool_crash",
          duration_ms: Date.now() - t0,
        };
      }

      const findings = await fn(fixturePath, promptDir, {
        runId: "smoke",
        round: 0,
        promptVersion: SMOKE_PROMPT_VERSION,
        reviewPromptFile: `${SMOKE_PROMPT_VERSION}.md`,
      });

      // Re-serialize findings as JSONL for uniform evaluation
      raw = findings.map((f) => JSON.stringify(f)).join("\n");
    }

    const evaluation = evaluateSmokeOutput(raw);
    return {
      provider,
      passed: evaluation.passed,
      reason: evaluation.reason,
      findings_count: evaluation.findings_count,
      duration_ms: Date.now() - t0,
    };
  };

  try {
    if (timeoutMs !== undefined) {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`smoke timeout after ${timeoutMs}ms`)), timeoutMs),
      );
      return await Promise.race([runPromise(), timeoutPromise]);
    }
    return await runPromise();
  } catch (err) {
    const msg = (err as Error).message ?? String(err);
    const reason = msg.includes("timeout") ? "timeout" : "tool_crash";
    return {
      provider,
      passed: false,
      reason,
      duration_ms: Date.now() - t0,
    };
  }
}

/**
 * Run smoke checks on all providers in parallel.
 * Returns one SmokeResult per provider.
 *
 * @param fixturePath  Diff fixture to use (default: tiny-bug.diff)
 * @param promptDir    Prompt template directory
 * @param mockOpts     Test-injection options applied to ALL providers
 * @param timeoutMs    Per-provider abort timeout (default: SMOKE_TIMEOUT_MS)
 */
export async function smokeFleet(
  providers: ProviderEntry[],
  fixturePath?: string,
  promptDir?: string,
  mockOpts?: SmokeMockOpts,
  timeoutMs: number = SMOKE_TIMEOUT_MS,
): Promise<SmokeResult[]> {
  const diffPath = fixturePath ?? DEFAULT_FIXTURE_PATH;
  const pDir = promptDir ?? join(dirname(fileURLToPath(import.meta.url)), "..", "prompts");
  return Promise.all(
    providers.map((p) => smokeProvider(p, diffPath, pDir, timeoutMs, mockOpts)),
  );
}
