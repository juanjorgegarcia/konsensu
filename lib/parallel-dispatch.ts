/**
 * Parallel dispatcher — runs all active-preset providers concurrently and
 * aggregates findings with partial-failure tolerance.
 *
 * Concurrency model: all providers start at t=0 via Promise.allSettled. A
 * per-provider retry fires inline (not as a second allSettled round) so the
 * retry runs concurrently with other providers' normal completion, adding only
 * the retry delay to the critical path when one provider rate-limits.
 *
 * Retry policy: OpenRouter free-tier 429 retries once after RATE_LIMIT_RETRY_MS
 * (5s, per expected-providers.json convention). All other errors are terminal.
 * Non-openrouter CLI dispatchers don't have rate-limit semantics.
 *
 * Quorum: if successCount < quorumMin, throws QuorumError. The caller
 * (consensus-review.ts) maps this to HaltReason "quorum_not_met" per types.ts.
 * Quorum min comes from the resolved preset (ResolvedPreset.quorum_min_count).
 *
 * Provider registry: built once at module load. All openrouter:free_* aliases
 * from dispatch-openrouter.ts are auto-registered with the alias captured in
 * a closure so all dispatchers share the same (diffPath, promptDir, opts)
 * call signature.
 */

import { randomUUID } from "node:crypto";
import type { Finding, ProviderEntry, ProviderInvocation } from "./types.ts";
import { computeCrossCulturalSignals, getLineage, getRegion } from "./lineage-region-map.ts";
import { recordSpan } from "./telemetry.ts";
import { dispatchClaude } from "./dispatch-claude.ts";
import { dispatchCodex } from "./dispatch-codex.ts";
import { dispatchGemini } from "./dispatch-gemini.ts";
import { dispatchCopilot } from "./dispatch-copilot.ts";
import { dispatchOpencode } from "./dispatch-opencode.ts";
import { dispatchOllama } from "./dispatch-ollama.ts";
import { dispatchOpenrouter, OpenRouterRateLimitError, OPENROUTER_MODELS } from "./dispatch-openrouter.ts";
import { isOpenRouterAutoFreeProvider } from "./openrouter-catalog.ts";

export { OpenRouterRateLimitError };

const RATE_LIMIT_RETRY_MS = 5_000;

// ── Common opts passed to every individual dispatcher ─────────────────────────

interface ProviderCallOpts {
  mockFixturePath?: string;
  timeoutMs?: number;
  runId: string;
  round: number;
  promptVersion: string;
  /**
   * Filename (not full path) of the review prompt template to load from
   * promptDir. Defaults to "review-v1.0.md" for backward compat when
   * callers do not yet pass the field; the modality-routing spec sets this
   * to the effective per-modality filename (e.g., "review-code-v1.0.md").
   * See docs/specs/2026-05-12-modality-routing-design.md §5.3.
   */
  reviewPromptFile?: string;
}

// ── Dispatch function type (normalized signature) ─────────────────────────────

type DispatchFn = (
  diffPath: string,
  promptDir: string,
  opts: ProviderCallOpts,
) => Promise<Finding[]>;

// ── Registry: ProviderEntry → dispatch closure ─────────────────────────────────

function buildRegistry(): ReadonlyMap<ProviderEntry, DispatchFn> {
  const reg = new Map<ProviderEntry, DispatchFn>();

  reg.set("claude",    (d, p, o) => dispatchClaude(d, p, o));
  reg.set("codex",     (d, p, o) => dispatchCodex(d, p, o));
  reg.set("gemini",    (d, p, o) => dispatchGemini(d, p, o));
  reg.set("copilot",   (d, p, o) => dispatchCopilot(d, p, o));
  reg.set("opencode",  (d, p, o) => dispatchOpencode(d, p, o));

  // Ollama local models — model name AND provider alias captured per entry
  // so lineage/region resolve correctly for the cross-cultural multiplier.
  //
  // VRAM budget (RTX 3080 12GB target): individual models fit fine; concurrent
  // pressure depends on which subset the active preset selects. Models >9GB
  // (e.g. devstral:24b at ~14GB) are registered for single-provider use or
  // higher-VRAM environments — preset chooses concurrent slate.
  //
  // extract_jsonl (lib/parse-jsonl-tolerant.ts) handles multi-line
  // pretty-print JSON, enabling these providers that emit non-single-line
  // JSONL: qwen2.5-coder:14b, codegemma:7b, granite3.2:8b.
  //
  // TODO(spec §4-f): when §5 classifier lands in this file, import
  // { extract_jsonl } directly so the parser-instance invariant
  // (spec §4 line 178) holds — both dispatch-openrouter.ts and this file
  // resolve to the same module specifier. Currently parallel-dispatch.ts
  // does not call the parser; classifier work will introduce the import.
  reg.set("ollama:qwen",             (d, p, o) => dispatchOllama(d, p, { ...o, model: "qwen2.5-coder:14b",   provider: "ollama:qwen" }));
  reg.set("ollama:deepseek_r1",      (d, p, o) => dispatchOllama(d, p, { ...o, model: "deepseek-r1:latest",  provider: "ollama:deepseek_r1" }));
  reg.set("ollama:deepseek_coder",   (d, p, o) => dispatchOllama(d, p, { ...o, model: "deepseek-coder:6.7b", provider: "ollama:deepseek_coder" }));
  reg.set("ollama:mistral",          (d, p, o) => dispatchOllama(d, p, { ...o, model: "mistral-small:latest",provider: "ollama:mistral" }));
  reg.set("ollama:devstral",         (d, p, o) => dispatchOllama(d, p, { ...o, model: "devstral:24b",        provider: "ollama:devstral" }));
  reg.set("ollama:llama",            (d, p, o) => dispatchOllama(d, p, { ...o, model: "llama3.1:latest",     provider: "ollama:llama" }));
  reg.set("ollama:codegemma",        (d, p, o) => dispatchOllama(d, p, { ...o, model: "codegemma:7b",        provider: "ollama:codegemma" }));
  reg.set("ollama:granite_thinking", (d, p, o) => dispatchOllama(d, p, { ...o, model: "granite3.2:8b",       provider: "ollama:granite_thinking" }));
  // granite-code:8b tested + dropped 2026-05-05 — non-deterministic output
  // (sometimes JSON, sometimes pure prose). Parser fix can't compensate when
  // model emits zero `{` chars. Re-evaluate with future granite revisions.
  // phi4_reasoning (phi4-reasoning:14b) dropped 2026-05-05 — VRAM-incompatible on
  // RTX 3080 12GB target hardware: model loads at ~91% VRAM (11.26/12.3 GB measured
  // via nvidia-smi); GPU util only 17-22% indicates CPU-offload paging; inference
  // exceeds 300s solo even with 900s timeout configured. May be viable on >16GB
  // VRAM hardware (RTX 4090, A100); preset author should re-evaluate per-environment.
  // ollama:phi (phi3.5) + ollama:nemotron (nemotron-mini) dropped per PR #23
  // (lineage redundancy + size-vs-JSONL-compliance issues).

  // opencode:go_* — OpenCode Go subscription, Eastern frontier coding models.
  // IDs verified against https://opencode.ai/docs/pt-br/go (2026-05-05).
  // Timeout per provider class is computed by lib/timeout-policy.ts based on
  // prompt size — no per-provider hardcoded timeoutMs needed here anymore.
  reg.set("opencode:go_deepseek", (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/deepseek-v4-pro",  provider: "opencode:go_deepseek" }));
  reg.set("opencode:go_kimi",     (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/kimi-k2.6",         provider: "opencode:go_kimi" }));
  reg.set("opencode:go_qwen",     (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/qwen3.6-plus",      provider: "opencode:go_qwen" }));
  reg.set("opencode:go_glm",      (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/glm-5.1",           provider: "opencode:go_glm" }));
  reg.set("opencode:go_minimax",  (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/minimax-m2.7",      provider: "opencode:go_minimax" }));
  reg.set("opencode:go_mimo",     (d, p, o) => dispatchOpencode(d, p, { ...o, model: "opencode-go/mimo-v2.5-pro",     provider: "opencode:go_mimo" }));

  // openrouter:free_* aliases — each captures its alias in a closure
  for (const alias of OPENROUTER_MODELS.keys()) {
    const captured = alias;
    reg.set(captured, (d, p, o) => dispatchOpenrouter(d, p, captured, o));
  }

  return reg;
}

const DISPATCH_REGISTRY: ReadonlyMap<ProviderEntry, DispatchFn> = buildRegistry();

// ── Error classification ───────────────────────────────────────────────────────

function classifyError(err: unknown): ProviderInvocation["status"] {
  if (err instanceof OpenRouterRateLimitError) return "rate_limited";
  if (err instanceof Error) {
    if (err.name === "AbortError" || err.message.includes("timeout")) return "timeout";
  }
  return "tool_crash";
}

// ── Exported error types ───────────────────────────────────────────────────────

/** Thrown when fewer providers succeed than quorumMin requires. */
export class QuorumError extends Error {
  constructor(
    public readonly successCount: number,
    public readonly quorumMin: number,
    public readonly lineageCount: number,
    public readonly lineageMin: number,
    public readonly missingProviders: ProviderEntry[],
    public readonly partialFindings: Finding[],
    public readonly providerInvocations: ProviderInvocation[],
  ) {
    super(
      `quorum not met: ${successCount} / ${quorumMin} providers, ` +
      `${lineageCount} / ${lineageMin} lineages succeeded. ` +
      `Failed: ${missingProviders.join(", ")}`,
    );
    this.name = "QuorumError";
  }
}

// ── Public interface ───────────────────────────────────────────────────────────

export interface ParallelDispatchOpts {
  /** Provider list from the active preset (ResolvedPreset.providers). */
  providers: ProviderEntry[];
  diffPath: string;
  promptDir: string;
  runId: string;
  round: number;
  promptVersion: string;
  /**
   * Per-provider silence-budget timeout in ms — max time without any output
   * before killing the provider. Forwarded to dispatchers' `silenceMs` param.
   *
   * **Semantics changed in PR #28** (heartbeat dead-man switch): this is no
   * longer a wall-clock deadline. A productive provider streaming output
   * stays alive indefinitely; only silent providers (rate-limited, hung)
   * get killed after this many ms of zero output.
   *
   * Default (when unset): each dispatcher computes via
   * `lib/timeout-policy.ts:computeTimeout(provider, prompt.length)`.
   */
  timeoutMs?: number;
  /** Minimum successful providers for quorum (from ResolvedPreset.quorum_min_count). */
  quorumMin?: number;
  /** Minimum distinct successful lineages for quorum (from ResolvedPreset.quorum_min_lineages). */
  quorumMinLineages?: number;
  /** Per-provider mock fixture paths. Provider runs in mock mode when present in map. */
  mockFixtures?: Map<ProviderEntry, string>;
  /**
   * Filename (not full path) of the review prompt template to load from
   * promptDir. Defaults to "review-v1.0.md" when absent (backward compat).
   * Set by consensus-review.ts after modality routing resolves the effective
   * per-modality filename. See docs/specs/2026-05-12-modality-routing-design.md §5.3.
   */
  reviewPromptFile?: string;
}

export interface ParallelDispatchResult {
  findings: Finding[];
  providerInvocations: ProviderInvocation[];
  successCount: number;
  lineageCount: number;
  /** true if any provider failed but quorum still held */
  degraded: boolean;
  missingProviders: ProviderEntry[];
}

// ── Internal outcome per provider ─────────────────────────────────────────────

interface ProviderOutcome {
  provider: ProviderEntry;
  status: ProviderInvocation["status"];
  findings: Finding[];
  failureReason?: string;
  retried: boolean;
}

// ── Per-provider dispatch with single retry on rate-limit ─────────────────────

async function dispatchOne(
  provider: ProviderEntry,
  fn: DispatchFn,
  diffPath: string,
  promptDir: string,
  callOpts: ProviderCallOpts,
): Promise<ProviderOutcome> {
  const startTime = new Date().toISOString();
  const attempt = async (): Promise<Finding[]> => fn(diffPath, promptDir, callOpts);

  let outcome: ProviderOutcome;
  try {
    const findings = await attempt();
    outcome = { provider, status: "succeeded", findings, retried: false };
  } catch (firstErr) {
    // Only retry on OpenRouter rate-limit — all other errors are terminal
    if (!(firstErr instanceof OpenRouterRateLimitError)) {
      outcome = {
        provider,
        status: classifyError(firstErr),
        findings: [],
        failureReason: String(firstErr),
        retried: false,
      };
    } else {
      // Rate-limited: wait and retry once
      await new Promise<void>((r) => setTimeout(r, RATE_LIMIT_RETRY_MS));
      try {
        const findings = await attempt();
        outcome = { provider, status: "succeeded", findings, retried: true };
      } catch (retryErr) {
        outcome = {
          provider,
          status: classifyError(retryErr),
          findings: [],
          failureReason: String(retryErr),
          retried: true,
        };
      }
    }
  }

  const endTime = new Date().toISOString();

  // ── Emit Telemetry Span ──────────────────────────────────────────────────
  try {
    await recordSpan(callOpts.runId, {
      trace_id: callOpts.runId, // runId as traceId for now
      span_id: randomUUID().slice(0, 8),
      name: "review-provider",
      start_time: startTime,
      end_time: endTime,
      attributes: {
        "gen_ai.request.model": outcome.findings[0]?.model_id ?? "unknown",
        "gen_ai.usage.input_tokens": 0, // estimate not yet wired
        "gen_ai.usage.output_tokens": 0,
        "gen_ai.response.finish_reason": outcome.status === "succeeded" ? "stop" : outcome.status,
        "konsensu.run.id": callOpts.runId,
        "konsensu.round.number": callOpts.round,
        "konsensu.reviewer.lineage": getLineage(provider) ?? "unknown",
        "konsensu.reviewer.region": getRegion(provider) ?? "western",
        "konsensu.findings.count": outcome.findings.length,
        "konsensu.findings.is_holistic_count": outcome.findings.filter(f => f.is_holistic).length,
        "konsensu.tokens_estimated": true,
      }
    });
  } catch (telemetryErr) {
    // Telemetry failure should NEVER crash the main pipeline
    console.error(`[telemetry] failed to record span for ${provider}:`, telemetryErr);
  }

  return outcome;
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Dispatch all providers from the active preset concurrently. Returns all
 * findings from successful providers plus invocation metadata.
 *
 * Throws QuorumError if successCount < quorumMin (caller maps to
 * HaltReason "quorum_not_met").
 *
 * Providers not in DISPATCH_REGISTRY are logged and skipped (graceful
 * degradation — registry will grow across phases).
 */
export async function parallelDispatch(
  opts: ParallelDispatchOpts,
): Promise<ParallelDispatchResult> {
  const quorumMin = opts.quorumMin ?? 4; // fallback; ResolvedPreset default is 8
  const quorumMinLineages = opts.quorumMinLineages ?? 4; // fallback; ResolvedPreset default is DEFAULT_QUORUM_MIN_LINEAGES
  const mockFixtures = opts.mockFixtures ?? new Map<ProviderEntry, string>();

  // Build per-provider call opts (mock fixture overrides real dispatch)
  const providerTasks = opts.providers.map((provider) => {
    const fn = DISPATCH_REGISTRY.get(provider) ??
      (isOpenRouterAutoFreeProvider(provider)
        ? ((d, p, o) => dispatchOpenrouter(d, p, provider, o) satisfies Promise<Finding[]>)
        : undefined);
    if (!fn) {
      // Unknown provider — skip rather than crash; logs for debugging
      console.warn(`[parallel-dispatch] unknown provider "${provider}" — skipped (not in registry)`);
      const skipped: ProviderOutcome = {
        provider,
        status: "unavailable_cli",
        findings: [],
        failureReason: `provider "${provider}" not registered in DISPATCH_REGISTRY`,
        retried: false,
      };
      return Promise.resolve(skipped);
    }

    const callOpts: ProviderCallOpts = {
      runId: opts.runId,
      round: opts.round,
      promptVersion: opts.promptVersion,
      timeoutMs: opts.timeoutMs,
      mockFixturePath: mockFixtures.get(provider),
      reviewPromptFile: opts.reviewPromptFile,
    };

    return dispatchOne(provider, fn, opts.diffPath, opts.promptDir, callOpts);
  });

  // Run all concurrently — allSettled so one crash never blocks others.
  // dispatchOne already catches internally, so allSettled should always see
  // fulfilled; this guards against unexpected throws from dispatchOne itself.
  const settled = await Promise.allSettled(providerTasks);

  const outcomes: ProviderOutcome[] = settled.map((result, i) => {
    if (result.status === "fulfilled") return result.value;
    // Unexpected throw from dispatchOne — shouldn't happen but be defensive
    const provider = opts.providers[i] ?? "unknown";
    return {
      provider,
      status: "tool_crash" as const,
      findings: [],
      failureReason: `dispatchOne threw unexpectedly: ${result.reason}`,
      retried: false,
    };
  });

  // Aggregate findings and build ProviderInvocation records
  const allFindings: Finding[] = [];
  const providerInvocations: ProviderInvocation[] = [];
  const missingProviders: ProviderEntry[] = [];
  const succeededProviders: ProviderEntry[] = [];
  let successCount = 0;

  for (const outcome of outcomes) {
    if (outcome.status === "succeeded") {
      allFindings.push(...outcome.findings);
      successCount++;
      succeededProviders.push(outcome.provider);
    } else {
      missingProviders.push(outcome.provider);
    }

    providerInvocations.push({
      provider: outcome.provider,
      model_id: outcome.findings[0]?.model_id ?? "unknown",
      invocation_params: outcome.findings[0]?.invocation_params ?? {
        temperature: null,
        max_tokens: null,
        seed: null,
      },
      status: outcome.status,
      ...(outcome.status === "rate_limited"
        ? { retry_after_seconds: RATE_LIMIT_RETRY_MS / 1000 }
        : {}),
      ...(outcome.failureReason ? { failure_reason: outcome.failureReason } : {}),
    });
  }

  const degraded = missingProviders.length > 0;
  const lineageCount = computeCrossCulturalSignals(succeededProviders).distinct_lineages;

  if (successCount < quorumMin || lineageCount < quorumMinLineages) {
    throw new QuorumError(
      successCount,
      quorumMin,
      lineageCount,
      quorumMinLineages,
      missingProviders,
      allFindings,
      providerInvocations,
    );
  }

  return { findings: allFindings, providerInvocations, successCount, lineageCount, degraded, missingProviders };
}

/**
 * Check whether a given provider is registered (useful for preflight checks).
 */
export function isProviderRegistered(provider: ProviderEntry): boolean {
  return DISPATCH_REGISTRY.has(provider);
}

/**
 * List all registered providers. Useful for CLI help and preflight reporting.
 */
export function listRegisteredProviders(): ProviderEntry[] {
  return [...DISPATCH_REGISTRY.keys()];
}
