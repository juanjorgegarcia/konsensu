/**
 * Ollama dispatcher — calls the ollama REST API at localhost:11434 and parses
 * JSONL output into Finding[].
 *
 * Per ADR 009 (konsensu owns CLI invocation, not orchestrate.sh probe-single).
 *
 * Why REST API (not `ollama run` subprocess): `ollama run` emits terminal
 * animation (spinner frames via [1G+[K ANSI sequences) that accumulate on
 * line 1 of captured stdout, corrupting the first JSONL finding. The REST API
 * (`POST /api/generate`) returns a clean JSON envelope with the model response
 * in the `response` field — no ANSI, no spinner, no line-1 corruption.
 * Empirically verified 2026-05-01 on ollama 0.22.0.
 *
 * The REST API approach also mirrors dispatch-openrouter.ts (HTTP fetch for
 * all rate-limited providers), keeping the HTTP pattern consistent.
 *
 * Empirical (2026-05-01, ollama 0.22.0, qwen2.5-coder:latest): 5s on
 * synthetic smoke fixture, 3 clean JSONL lines (P0 SQLi, P1 race, P1 MD5)
 * wrapped in ```jsonl fences (stripped by code-fence cleanup). Model agrees
 * with 3-of-4 vendor consensus: MD5 = P1 (not P0 outlier like claude).
 *
 * First Eastern-lineage dispatcher: PROVIDER=ollama:qwen → lineage=alibaba_qwen
 * → region=eastern. Contributes cross-cultural signal when Eastern + Western
 * providers both fire in the same cluster.
 *
 * Modes:
 *   - real: POST to ollama REST API at OLLAMA_HOST (default localhost:11434)
 *   - mock: read JSONL from fixture file (for integration tests without local model)
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Finding, InvocationParams, ProviderEntry, Severity, VerificationClass } from "./types.ts";
import { parseSeverityAttrs } from "./parse-severity-attrs.ts";
import { parseSeverity } from "./severity-numeric.ts";
import { getLineage, getRegion } from "./lineage-region-map.ts";
import { extract_jsonl } from "./parse-jsonl-tolerant.ts";

import { computeTimeout } from "./timeout-policy.ts";
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
import { persistRawOutput } from "./raw-output.ts";

const PROVIDER: ProviderEntry = "ollama:qwen";
const MODEL_ID = "qwen2.5-coder:latest";
const OLLAMA_BASE_URL = process.env["OLLAMA_HOST"] ?? "http://localhost:11434";

export interface DispatchOptions {
  /** Path to a JSONL fixture file. When set, skips real LLM invocation. */
  mockFixturePath?: string;
  /** Override timeout (default 120s). */
  timeoutMs?: number;
  /** Override ollama model name (e.g. "qwen2.5-coder:14b"). */
  model?: string;
  /**
   * Override provider alias used in finding_id and lineage lookup.
   * Required when using dispatch-ollama.ts for non-qwen ollama models
   * (e.g., "ollama:deepseek_r1", "ollama:mistral") so that lineage and
   * region resolve correctly for the cross-cultural multiplier.
   * Defaults to PROVIDER ("ollama:qwen") when omitted.
   */
  provider?: string;
  /** Run-level metadata for tagging findings. */
  runId: string;
  round: number;
  promptVersion: string; // e.g., "review-v1.0"
  /** Filename (not full path) of the review prompt to load from promptDir. */
  reviewPromptFile?: string;
}

/**
 * Read prompt template + diff, build full reviewer prompt.
 */
async function buildReviewPrompt(
  diffPath: string,
  promptDir: string,
  reviewPromptFile = "review-code-v1.0.md",
): Promise<string> {
  const template = await readFile(join(promptDir, reviewPromptFile), "utf-8");
  const diff = await readFile(diffPath, "utf-8");
  return `${template}\n${diff}`;
}

/**
 * Augment a parsed JSON finding object with run-level metadata.
 * Defaults missing fields per Finding schema. Returns Finding-shaped object.
 */
function wrapAsFinding(
  raw: Record<string, unknown>,
  opts: DispatchOptions & { sequenceIndex: number },
): Finding {
  const severityNormalized: Severity = parseSeverity(String(raw.severity_raw ?? "P2"));
  const parsedAttrs = parseSeverityAttrs(raw as Record<string, unknown>);

  const effectiveProvider = opts.provider ?? PROVIDER;
  const findingId = `${opts.runId}-r${opts.round}-${effectiveProvider.replace(":", "_")}-${opts.sequenceIndex}`;
  const region = getRegion(effectiveProvider) ?? "eastern";

  return {
    finding_id: findingId,
    run_id: opts.runId,
    round: opts.round,
    prompt_version: opts.promptVersion,

    provider: effectiveProvider,
    lineage: getLineage(effectiveProvider) ?? "alibaba_qwen",
    lineage_region: region,
    model_id: opts.model ?? MODEL_ID,
    invocation_params: {
      temperature: null,
      max_tokens: null,
      seed: null,
    } satisfies InvocationParams,

    severity_raw: String(raw.severity_raw ?? ""),
    severity_normalized: severityNormalized,
    severity_calibrated: severityNormalized, // Phase 2: no per-vendor offset
    severity_attrs: parsedAttrs.attrs,
    ...(parsedAttrs.coercions.length > 0 ? { schema_coercions: parsedAttrs.coercions } : {}),

    is_holistic: Boolean(raw.is_holistic ?? false),
    file_path_hash: "", // Phase 2: skip hashing for telemetry; populated in Phase 6
    file_path: raw.file_path as string | undefined,
    line: typeof raw.line === "number" ? raw.line : undefined,

    title: String(raw.title ?? "(untitled)"),
    evidence: String(raw.evidence ?? ""),
    explanation: String(raw.explanation ?? ""),
    suggested_fix: raw.suggested_fix as string | undefined,
    confidence: typeof raw.confidence === "number" ? raw.confidence : 0.5,

    mechanically_verifiable: Boolean(raw.mechanically_verifiable ?? false),
    verification_class: raw.verification_class as VerificationClass | undefined,

    channel: "content",
    finding_kind: String(raw.finding_kind ?? raw.category ?? "other"),
  };
}

/**
 * POST to ollama REST API `/api/generate`. Returns the model's response text.
 *
 * The API returns NDJSON (one JSON object per line); each line has a
 * `response` chunk + `done` flag. We accumulate `response` across chunks
 * and use a heartbeat dead-man switch — silenceMs since the last received
 * chunk aborts the request. Long-reasoning local models (deepseek_r1,
 * granite_thinking, etc.) that stream tokens for minutes stay alive as long
 * as they're emitting; only true silence kills them.
 */
/**
 * Internal: process one NDJSON chunk line. Mutates `accumulator` via return.
 * Surfaces in-stream `error` field as thrown Error (Ollama returns errors
 * mid-stream with HTTP 200 — silently ignoring drops error context per
 * ADR 009 silent-failure prevention).
 *
 * Exported for unit testing the parser independently of HTTP.
 */
export function processOllamaStreamLine(line: string, accumulated: string): string {
  if (!line.trim()) return accumulated;
  let obj: { response?: string; done?: boolean; error?: string };
  try {
    obj = JSON.parse(line);
  } catch {
    return accumulated; // malformed line — tolerate per existing convention
  }
  if (typeof obj.error === "string" && obj.error.length > 0) {
    throw new Error(`ollama API in-stream error: ${obj.error.slice(0, 500)}`);
  }
  if (obj.response) return accumulated + obj.response;
  return accumulated;
}

export async function invokeOllamaApi(prompt: string, model: string, silenceMs: number): Promise<string> {
  const controller = new AbortController();
  let heartbeatFired = false;
  const heart = createHeartbeatTimer(silenceMs, () => {
    heartbeatFired = true;
    controller.abort();
  });

  let resp: Response;
  try {
    resp = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: true }),
      signal: controller.signal,
    });
  } catch (err) {
    heart.stop();
    if (heartbeatFired) {
      throw new Error(`ollama API silent for ${silenceMs}ms (heartbeat timeout)`);
    }
    throw err;
  }

  if (!resp.ok) {
    heart.stop();
    const body = await resp.text().catch(() => "");
    throw new Error(`ollama API ${resp.status}: ${body.slice(0, 500)}`);
  }

  if (!resp.body) {
    heart.stop();
    throw new Error("ollama API returned no response body (unexpected null stream)");
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = "";
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      heart.beat();
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";  // last possibly-partial line stays in buffer
      for (const line of lines) {
        accumulated = processOllamaStreamLine(line, accumulated);
      }
    }
    // Drain final buffered line if stream ended without trailing newline.
    // Otherwise the last response chunk is silently dropped (konsensu c1/c21).
    if (buffer.trim()) {
      accumulated = processOllamaStreamLine(buffer, accumulated);
    }
  } catch (err) {
    if (heartbeatFired) {
      throw new Error(`ollama API silent for ${silenceMs}ms (heartbeat timeout)`);
    }
    throw err;
  } finally {
    heart.stop();
  }

  return accumulated;
}

/**
 * Dispatch the Ollama (qwen2.5-coder) reviewer against a PR diff.
 * Returns parsed findings.
 *
 * @param diffPath Absolute path to the PR diff (.patch file)
 * @param promptDir Directory containing prompt templates (e.g., repo-root/prompts)
 * @param opts Dispatch options including run/round metadata
 */
export async function dispatchOllama(
  diffPath: string,
  promptDir: string,
  opts: DispatchOptions,
): Promise<Finding[]> {
  const model = opts.model ?? MODEL_ID;
  const effectiveProvider = opts.provider ?? PROVIDER;

  let raw: string;
  if (opts.mockFixturePath) {
    raw = await readFile(opts.mockFixturePath, "utf-8");
  } else {
    const prompt = await buildReviewPrompt(diffPath, promptDir, opts.reviewPromptFile);
    const timeout = opts.timeoutMs ?? computeTimeout(effectiveProvider, prompt.length);
    raw = await invokeOllamaApi(prompt, model, timeout);
  }

  if (!opts.mockFixturePath) {
    void persistRawOutput(opts.runId, opts.round, effectiveProvider, raw);
  }

  // Tolerant parse: handles single-line JSONL, multi-line pretty-print JSON,
  // chatty preamble, and code-fence wrappers via balanced-bracket scanner.
  // Per ADR 009 (silent failures must be audible), parse errors and
  // empty-with-content cases emit warnings. effectiveProvider already declared
  // earlier in this function for timeout-policy class lookup.
  const result = extract_jsonl<Record<string, unknown>>(raw);

  for (const err of result.parseErrors) {
    console.warn(
      `[${effectiveProvider}] JSON.parse failed on block ${err.index} (${err.error}); preview: ${err.preview.slice(0, 80)}`,
    );
  }

  if (result.objects.length === 0 && raw.trim().length > 0) {
    console.warn(
      `[${effectiveProvider}] dispatch returned 0 findings from ${raw.length} chars of output and ${result.blocksFound} balanced JSON blocks (${result.parseErrors.length} parse errors). Provider likely returned non-JSON content (rate-limit page, error prose, malformed-escape JSON). Check raw output before treating as 'no bugs found'.`,
    );
  }

  return result.objects.map((obj, sequenceIndex) =>
    wrapAsFinding(obj, { ...opts, sequenceIndex }),
  );
}
