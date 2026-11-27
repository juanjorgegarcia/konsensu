/**
 * OpenRouter dispatcher — calls the OpenRouter HTTP API (OpenAI-compatible)
 * and parses JSONL output into Finding[].
 *
 * Per ADR 009 (konsensu owns CLI invocation, not orchestrate.sh probe-single).
 *
 * Why HTTP fetch (not CLI): OpenRouter is a pure HTTP API; there is no CLI
 * binary. HTTP is also used for dispatch-ollama.ts (same pattern).
 *
 * Provider aliasing: konsensu maps openrouter:* aliases → actual model
 * IDs via OPENROUTER_MODELS. The alias is what appears in lineages.json (not
 * a real model string); the model ID is what OpenRouter's API expects. This
 * keeps the lineage map as the single source of truth for alias semantics.
 *
 * 429 handling: free-tier models are rate-limited aggressively. A 429 throws
 * an OpenRouterRateLimitError (subclass of Error) so the parallel dispatcher
 * (lib/parallel-dispatch.ts) can distinguish rate-limit from hard failure and
 * apply per-provider retry/quorum logic.
 *
 * Requires env var OPENROUTER_API_KEY. If absent, throws on real invocation.
 * Mock mode (mockFixturePath) skips API entirely — no key required.
 *
 * Empirical (2026-05-01, free tier): all tested free models
 * (gemma-4-31b-it, qwen3-coder, llama-3.3-70b) returned 429 on
 * first attempt under burst load. Dispatcher is correct; retries are the
 * parallel dispatcher's responsibility.
 *
 * Modes:
 *   - real: POST to https://openrouter.ai/api/v1/chat/completions
 *   - mock: read JSONL from fixture file (for integration tests without API key)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Finding, InvocationParams, ProviderEntry, Severity, VerificationClass } from "./types.ts";
import { parseSeverityAttrs } from "./parse-severity-attrs.ts";
import { parseSeverity } from "./severity-numeric.ts";
import { getLineage, getRegion } from "./lineage-region-map.ts";
import { decodeOpenRouterAutoFreeProvider } from "./openrouter-catalog.ts";
import { extract_jsonl } from "./parse-jsonl-tolerant.ts";
import { computeTimeout } from "./timeout-policy.ts";
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
import { persistRawOutput } from "./raw-output.ts";
import { dedupeSameProvider } from "./dedupe.ts";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

/**
 * Map from openrouter:* provider alias → actual OpenRouter model ID.
 * Matches the comments in lineage-region-map.ts. When lineages.json gains
 * a proper providers section, this table should be derived from it.
 */
export const OPENROUTER_MODELS: ReadonlyMap<string, string> = new Map([
  // Prototype free aliases — use OpenRouter credits to raise :free daily quota.
  ["openrouter:free_general",         "google/gemma-4-31b-it:free"],
  ["openrouter:free_coding",          "qwen/qwen3-coder:free"],
  ["openrouter:free_qwen_coder",      "qwen/qwen3-coder:free"],
  ["openrouter:free_eastern_large",   "nvidia/nemotron-3-super-120b:free"],
  ["openrouter:free_long_ctx",        "openrouter/owl-alpha"],
  ["openrouter:free_minimax",         "minimax/minimax-m2.5:free"],
  // 2026-05-09: free_hy3 (tencent) + free_ling (inclusionai/ling) delisted by OR → replaced with free_glm + free_ring + free_baidu
  ["openrouter:free_glm",             "z-ai/glm-4.5-air:free"],
  ["openrouter:free_ring",            "inclusionai/ring-2.6-1t:free"],
  ["openrouter:free_baidu",           "baidu/cobuddy:free"],
  ["openrouter:free_nemotron_small",  "nvidia/nemotron-3-nano-30b-a3b:free"],
  ["openrouter:free_llama_70b",       "meta-llama/llama-3.3-70b-instruct:free"],
  ["openrouter:free_gpt_oss_120b",    "openai/gpt-oss-120b:free"],
  // Free tier reasoning (tier-1) — see end of map for the canonical drop notice.

  // Prototype paid aliases — low/medium-cost paid ablation fleet.
  // Catalog-verified against https://openrouter.ai/api/v1/models on 2026-05-03.
  ["openrouter:paid_haiku",           "anthropic/claude-haiku-4.5"],
  ["openrouter:paid_gpt5_codex_mini", "openai/gpt-5.1-codex-mini"],
  ["openrouter:paid_gemini_pro",      "google/gemini-2.5-pro"],
  ["openrouter:paid_deepseek_v32",    "deepseek/deepseek-v3.2"],
  ["openrouter:paid_qwen_coder",      "qwen/qwen3-coder"],
  ["openrouter:paid_kimi_k2",         "moonshotai/kimi-k2"],
  ["openrouter:paid_minimax_m2",      "minimax/minimax-m2"],

  // Paid tier — reasoning (tier-2). Registered for future preset activation
  // when application matures; not active in zero_cost. Per ADR 002,
  // paid-compute reasoning is opt-in for high-stakes review cycles.
  // Catalog-verified against OpenRouter API 2026-05-05.
  // openrouter:paid_reasoning_west removed 2026-05-05: opus access already available
  // via the claude CLI dispatcher (Claude Pro/Max OAuth subscription handles
  // claude-opus-4-7 via --model opus). Routing through OpenRouter paid would
  // duplicate cost for the same model the user already has subscription access to.
  ["openrouter:paid_reasoning_east",                "deepseek/deepseek-v3.2-speciale"], // distinct from deepseek-v3.2
  ["openrouter:paid_reasoning_qwen_thinking",       "qwen/qwen3-235b-a22b-thinking-2507"],
  ["openrouter:paid_reasoning_kimi_thinking",       "moonshotai/kimi-k2-thinking"],
  ["openrouter:paid_reasoning_olmo_think",          "allenai/olmo-3-32b-think"],
  ["openrouter:paid_reasoning_ernie_thinking",      "baidu/ernie-4.5-21b-a3b-thinking"],
  ["openrouter:paid_reasoning_perplexity_sonar",    "perplexity/sonar-reasoning-pro"],
  ["openrouter:paid_reasoning_anthropic_thinking",  "anthropic/claude-3.7-sonnet:thinking"],

  // Free tier reasoning (tier-1) — both candidate models tested 2026-05-05:
  // - liquid/lfm-2.5-1.2b-thinking:free: HTTP 502 consistently (OR provider issue)
  // - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free: malformed-escape JSON
  // Neither parser-fixable. Pending OR-side reliability + provider prompt tightening.
]);

const OPENROUTER_DEEP_REASONING_PROVIDERS = new Set<ProviderEntry>([
  // Tier-1 free reasoning empty: liquid 1.2b returns HTTP 502 (OR provider issue),
  // nemotron-reasoning emits malformed-escape JSON. Neither parser-fixable.
  // Tier-2 paid reasoning (paid_reasoning_west removed — opus via claude CLI sub)
  "openrouter:paid_reasoning_east",
  "openrouter:paid_reasoning_qwen_thinking",
  "openrouter:paid_reasoning_kimi_thinking",
  "openrouter:paid_reasoning_olmo_think",
  "openrouter:paid_reasoning_ernie_thinking",
  "openrouter:paid_reasoning_perplexity_sonar",
  "openrouter:paid_reasoning_anthropic_thinking",
]);

export function resolveOpenRouterModelId(provider: ProviderEntry): string {
  return decodeOpenRouterAutoFreeProvider(provider) ?? OPENROUTER_MODELS.get(provider) ?? provider;
}

/** Thrown specifically on HTTP 429 so callers can distinguish rate-limit from hard failure. */
export class OpenRouterRateLimitError extends Error {
  constructor(public readonly provider: ProviderEntry, message: string) {
    super(message);
    this.name = "OpenRouterRateLimitError";
  }
}

export interface DispatchOptions {
  /** Path to a JSONL fixture file for the content channel. When set, skips real LLM invocation. */
  mockFixturePath?: string;
  /** Path to a JSONL fixture file for the reasoning channel (mock mode only). */
  mockReasoningFixturePath?: string;
  /** Override timeout (default 120s). */
  timeoutMs?: number;
  /** Override model ID (raw OpenRouter model string, bypasses alias lookup). */
  model?: string;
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
  provider: ProviderEntry,
  modelId: string,
  opts: DispatchOptions & { sequenceIndex: number },
  channel: Finding["channel"],
): Finding {
  const severityNormalized: Severity = parseSeverity(String(raw.severity_raw ?? "P2"));
  const parsedAttrs = parseSeverityAttrs(raw as Record<string, unknown>);

  const findingId = `${opts.runId}-r${opts.round}-${provider.replace(":", "_")}-${opts.sequenceIndex}`;
  const region = getRegion(provider) ?? "western";

  return {
    finding_id: findingId,
    run_id: opts.runId,
    round: opts.round,
    prompt_version: opts.promptVersion,

    provider,
    lineage: getLineage(provider) ?? "unknown",
    lineage_region: region,
    model_id: modelId,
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

    channel,
    finding_kind: String(raw.finding_kind ?? raw.category ?? "other"),
  };
}

export function reasoningConfigForProvider(provider: ProviderEntry): Record<string, unknown> | undefined {
  if (!OPENROUTER_DEEP_REASONING_PROVIDERS.has(provider)) return undefined;
  return {
    reasoning: {
      effort: "high",
      // Use reasoning internally, but do not return reasoning text into the
      // response stream that the JSONL parser consumes.
      //
      // §4 dual-channel interaction: with `exclude: true`, OpenRouter omits
      // delta.reasoning from the SSE stream, so the reasoning buffer stays
      // empty and dual-channel parse degrades to single-channel for these
      // providers. That is intentional — CoT-leak is a free-tier phenomenon;
      // these paid providers have controlled APIs that already filter the
      // reasoning text out.
      exclude: true,
    },
  };
}

/**
 * POST to OpenRouter ChatCompletion API. Returns the model's response text.
 *
 * Throws OpenRouterRateLimitError on 429; Error on other non-200 responses.
 */
export interface SseAccumulated {
  content: string;
  reasoning: string;
}

export async function invokeOpenRouterApi(
  prompt: string,
  modelId: string,
  provider: ProviderEntry,
  apiKey: string,
  silenceMs: number,
): Promise<SseAccumulated> {
  const controller = new AbortController();
  let heartbeatFired = false;
  const heart = createHeartbeatTimer(silenceMs, () => {
    heartbeatFired = true;
    controller.abort();
  });

  const reasoningCfg = reasoningConfigForProvider(provider);
  const body: Record<string, unknown> = {
    model: modelId,
    messages: [{ role: "user", content: prompt }],
    stream: true,
    ...(reasoningCfg ?? {}),
  };

  let resp: Response;
  try {
    resp = await fetch(OPENROUTER_API_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/kuroboto/konsensu",
        "X-Title": "konsensu",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    heart.stop();
    if (heartbeatFired) {
      throw new Error(`openrouter silent for ${silenceMs}ms for ${provider} (${modelId}) (heartbeat timeout)`);
    }
    throw err;
  }

  if (resp.status === 429) {
    heart.stop();
    const text = await resp.text().catch(() => "");
    throw new OpenRouterRateLimitError(provider, `openrouter 429 rate-limit for ${provider} (${modelId}): ${text.slice(0, 300)}`);
  }
  if (!resp.ok) {
    heart.stop();
    const text = await resp.text().catch(() => "");
    throw new Error(`openrouter ${resp.status} for ${provider} (${modelId}): ${text.slice(0, 500)}`);
  }

  if (!resp.body) {
    heart.stop();
    throw new Error(`openrouter returned no response body for ${provider} (${modelId})`);
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let accumulated: SseAccumulated = { content: "", reasoning: "" };
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      heart.beat();
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";
      for (const event of events) {
        accumulated = processOpenrouterSseEvent(event, accumulated, provider, modelId);
      }
    }
    // Drain final buffered event if stream closed without trailing \n\n.
    // Otherwise the last SSE event is silently dropped (konsensu c2/c20).
    if (buffer.trim()) {
      accumulated = processOpenrouterSseEvent(buffer, accumulated, provider, modelId);
    }
  } catch (err) {
    if (heartbeatFired) {
      throw new Error(`openrouter silent for ${silenceMs}ms for ${provider} (${modelId}) (heartbeat timeout)`);
    }
    throw err;
  } finally {
    heart.stop();
  }

  return accumulated;
}

/**
 * Internal: process one SSE event (multi-line `data: {...}` block).
 * - Routes `delta.content` → content buffer; `delta.reasoning` /
 *   `delta.reasoning_content` → reasoning buffer (per §4 channel-aware capture).
 * - Surfaces in-stream OpenRouter `error` events as thrown Error (HTTP 200 but
 *   error mid-stream — silently ignoring violates ADR 009).
 *
 * Exported for unit testing.
 */
export function processOpenrouterSseEvent(
  event: string,
  accumulated: SseAccumulated,
  provider: ProviderEntry,
  modelId: string,
): SseAccumulated {
  let { content, reasoning } = accumulated;
  for (const line of event.split("\n")) {
    if (!line.startsWith("data: ")) continue;
    const data = line.slice(6).trim();
    if (data === "[DONE]") continue;
    let obj: {
      choices?: Array<{ delta?: { content?: string; reasoning?: string; reasoning_content?: string } }>;
      error?: { message?: string; code?: number | string };
    };
    try {
      obj = JSON.parse(data);
    } catch {
      continue; // malformed event — tolerate per existing convention
    }
    if (obj.error) {
      const msg = obj.error.message ?? JSON.stringify(obj.error);
      throw new Error(`openrouter in-stream error for ${provider} (${modelId}): ${msg.slice(0, 500)}`);
    }
    const delta = obj.choices?.[0]?.delta;
    if (!delta) continue;
    if (delta.content) content += delta.content;
    if (delta.reasoning) reasoning += delta.reasoning;
    if (delta.reasoning_content) reasoning += delta.reasoning_content;
  }
  return { content, reasoning };
}

function persistChannelTelemetry(
  runId: string,
  round: number,
  provider: string,
  scanned_chars_per_channel: { content: number; reasoning: number },
): void {
  if (!runId) return;
  const dir = join("runs", runId, `round-${round}`, "telemetry");
  const file = join(dir, `${provider.replace(/[^a-zA-Z0-9_-]/g, "_")}-channel-scan.json`);
  mkdir(dir, { recursive: true })
    .then(() => writeFile(file, JSON.stringify({ provider, round, scanned_chars_per_channel }), "utf-8"))
    .catch((err: Error) => {
      console.warn(`[channel-telemetry] persist failed for ${provider}: ${err.message.slice(0, 200)}`);
    });
}

/**
 * Dispatch an OpenRouter reviewer against a PR diff. Returns parsed findings.
 *
 * §4 dual-channel parse: content and reasoning buffers are kept separate,
 * each parsed independently, findings tagged with channel provenance, then
 * same-provider deduplicated before returning.
 *
 * @param diffPath Absolute path to the PR diff (.patch file)
 * @param promptDir Directory containing prompt templates (e.g., repo-root/prompts)
 * @param provider The openrouter:* alias (e.g., "openrouter:free_qwen_coder")
 * @param opts Dispatch options including run/round metadata
 */
export async function dispatchOpenrouter(
  diffPath: string,
  promptDir: string,
  provider: ProviderEntry,
  opts: DispatchOptions,
): Promise<Finding[]> {
  const modelId = opts.model ?? resolveOpenRouterModelId(provider);

  let channels: SseAccumulated;
  if (opts.mockFixturePath) {
    const contentRaw = await readFile(opts.mockFixturePath, "utf-8");
    const reasoningRaw = opts.mockReasoningFixturePath
      ? await readFile(opts.mockReasoningFixturePath, "utf-8")
      : "";
    channels = { content: contentRaw, reasoning: reasoningRaw };
  } else {
    const apiKey = process.env["OPENROUTER_API_KEY"];
    if (!apiKey) {
      throw new Error("OPENROUTER_API_KEY environment variable not set");
    }
    const prompt = await buildReviewPrompt(diffPath, promptDir, opts.reviewPromptFile);
    const timeout = opts.timeoutMs ?? computeTimeout(provider, prompt.length);
    channels = await invokeOpenRouterApi(prompt, modelId, provider, apiKey, timeout);
    // §4 criterion (c): persist channels separately so postmortem can
    // reconstruct which bytes came from which channel (concat would lose
    // the boundary that motivates the dual-channel pipeline).
    void persistRawOutput(opts.runId, opts.round, provider, channels.content, "content");
    void persistRawOutput(opts.runId, opts.round, provider, channels.reasoning, "reasoning");
  }

  persistChannelTelemetry(opts.runId, opts.round, provider, {
    content: channels.content.length,
    reasoning: channels.reasoning.length,
  });

  const contentResult = extract_jsonl<Record<string, unknown>>(channels.content);
  const reasoningResult = extract_jsonl<Record<string, unknown>>(channels.reasoning);

  for (const err of contentResult.parseErrors) {
    console.warn(
      `[${provider}][content] JSON.parse failed on block ${err.index} (${err.error}); preview: ${err.preview.slice(0, 80)}`,
    );
  }
  for (const err of reasoningResult.parseErrors) {
    console.warn(
      `[${provider}][reasoning] JSON.parse failed on block ${err.index} (${err.error}); preview: ${err.preview.slice(0, 80)}`,
    );
  }

  const totalObjects = contentResult.objects.length + reasoningResult.objects.length;
  if (totalObjects === 0 && (channels.content.trim().length > 0 || channels.reasoning.trim().length > 0)) {
    console.warn(
      `[${provider}] dispatch returned 0 findings from ${channels.content.length + channels.reasoning.length} chars of output. Provider likely returned non-JSON content. Check raw output before treating as 'no bugs found'.`,
    );
  }

  let sequenceIndex = 0;
  const contentFindings = contentResult.objects.map((obj) =>
    wrapAsFinding(obj, provider, modelId, { ...opts, sequenceIndex: sequenceIndex++ }, "content"),
  );
  const reasoningFindings = reasoningResult.objects.map((obj) =>
    wrapAsFinding(obj, provider, modelId, { ...opts, sequenceIndex: sequenceIndex++ }, "reasoning"),
  );

  return dedupeSameProvider([...contentFindings, ...reasoningFindings]);
}
