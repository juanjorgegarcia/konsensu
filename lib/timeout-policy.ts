/**
 * Centralized timeout policy for all dispatchers.
 *
 * Replaces 6 ad-hoc `DEFAULT_TIMEOUT_MS` constants in dispatch-*.ts AND
 * 6 per-provider `timeoutMs:` overrides in `lib/parallel-dispatch.ts`
 * (12 spread configurations across 8 files) with a single source of truth.
 *
 * Heuristic: each provider belongs to a class with a base timeout + per-KB
 * factor. Effective timeout scales linearly with prompt size:
 *
 *     timeout = CLASS_BASE_MS[class] + CLASS_PER_KB_MS[class] * ceil(promptSize / 1024)
 *
 * Empirical calibration (smoke data 2026-05-05):
 * - claude on 50KB diff completes in 228s actual → reasoning class budgets 260s ✓
 * - opencode:go_kimi smoke 149s → reasoning class budgets 260s ✓
 * - opencode:go_qwen smoke 32s → standard class budgets 160s ✓
 * - ollama:mistral smoke 101s → local class budgets 130s ✓
 *
 * Per ADR 004 (Octopus owns preset config) + ADR 009 (konsensu owns dispatch
 * code), this module lives in konsensu side — it's dispatch-time logic, not
 * preset declaration.
 */

export type ProviderClass = "reasoning" | "standard" | "local";

/** Base timeout (ms) for each class, applied regardless of prompt size. */
export const CLASS_BASE_MS: Record<ProviderClass, number> = {
  reasoning: 60_000,  // 60s — frontier reasoning needs warm-up + thinking
  standard:  60_000,  // 60s — fast frontier or generalist
  local:     30_000,  // 30s — no network round-trip
};

/**
 * Additional timeout (ms) per KB of prompt content. Reasoning is ~2x slower.
 *
 * Calibrated for CONCURRENT dispatch (7+ providers in parallel), not solo
 * runs. Empirical 2026-05-05 PR #27 v2 dogfood:
 * - claude solo on 49KB: 228s (per-KB ~4.6s/KB)
 * - claude concurrent on 33KB: ≥200s (per-KB ~6.0s/KB)
 * - gemini concurrent on 33KB: timed out at 126s standard budget
 *
 * Concurrent overhead bumps factors above solo-run measurements. User
 * preference: long timeouts OK if provider is genuinely working — bad case
 * is hung provider with no liveness signal (separate concern, future
 * heartbeat work).
 */
export const CLASS_PER_KB_MS: Record<ProviderClass, number> = {
  reasoning: 6_000,   // 6s/KB — reasoning under concurrent load
  standard:  3_000,   // 3s/KB — fast models under concurrent load
  local:     3_000,   // 3s/KB — local GPU under concurrent contention
};

/**
 * Hard upper bound for any computed timeout (ms). Prevents unbounded waits on
 * huge prompts (e.g., 1MB diff would otherwise budget 69 minutes in reasoning
 * class). Caller can still override via `opts.timeoutMs` if a longer wait is
 * intentional. Set to 10 minutes — empirically sufficient for any frontier
 * model on any plausible code-review diff size.
 */
export const MAX_TIMEOUT_MS = 600_000;

/**
 * Explicit provider → class assignments. Order: most-specific first.
 *
 * Unknown providers fall through to `standard` (see resolveClass).
 */
const PROVIDER_CLASS = new Map<string, ProviderClass>([
  // ── Frontier OAuth CLIs ──
  ["claude", "reasoning"],   // Anthropic via OAuth, sonnet+ default
  ["codex", "reasoning"],    // OpenAI codex, gpt-5-codex reasoning
  ["copilot", "standard"],   // GitHub Copilot, fast generalist
  ["gemini", "standard"],    // Gemini 2.5 fast
  ["opencode", "standard"],  // OpenCode default → google/gemini-2.5-flash

  // ── OpenCode Go Eastern frontier (per opencode-go/* IDs) ──
  ["opencode:go_deepseek", "reasoning"], // deepseek-v4-pro
  ["opencode:go_kimi",     "reasoning"], // kimi-k2.6 (k2 family is reasoning-class)
  ["opencode:go_mimo",     "reasoning"], // Xiaomi MiMo v2.5-pro is reasoning-class
  ["opencode:go_qwen",     "standard"],  // qwen3.6-plus is fast generalist
  ["opencode:go_glm",      "standard"],  // glm-5.1 is fast generalist
  ["opencode:go_minimax",  "standard"],  // minimax-m2.7 fast

  // ── Ollama local reasoning models (per PR #27 dogfood empirical) ──
  // ollama:deepseek_r1 timed out under 'local' class (130s budget for 50KB)
  // 2026-05-05; reasoning models on local GPU need reasoning-class budget.
  ["ollama:deepseek_r1",      "reasoning"],
  ["ollama:granite_thinking", "reasoning"],
]);

/**
 * Prefix-based fallback rules. Checked after exact match misses. Most-specific
 * prefixes must come BEFORE less-specific ones (longest match wins via order).
 *
 * Note: ollama: prefix → local is the GENERALIST default. Ollama reasoning
 * models (deepseek_r1, granite_thinking) need explicit entries above in
 * PROVIDER_CLASS to override to "reasoning" class.
 */
const PREFIX_CLASS_RULES: Array<{ prefix: string; klass: ProviderClass }> = [
  { prefix: "openrouter:paid_reasoning_",   klass: "reasoning" },
  { prefix: "openrouter:free_reasoning_",   klass: "reasoning" }, // forward-looking; no current providers but covers future free reasoning aliases
  { prefix: "ollama:",                      klass: "local" },
  { prefix: "openrouter:",                  klass: "standard" },  // catch-all for OR
];

/**
 * Resolve provider → class. Exact match wins, then prefix rules,
 * then fall back to "standard" (safer default than "reasoning" which
 * would over-allocate timeout for unknown providers).
 */
export function resolveClass(provider: string): ProviderClass {
  const exact = PROVIDER_CLASS.get(provider);
  if (exact !== undefined) return exact;
  for (const rule of PREFIX_CLASS_RULES) {
    if (provider.startsWith(rule.prefix)) return rule.klass;
  }
  return "standard";
}

/**
 * Compute effective silence-tolerance timeout (ms) for a provider given prompt size.
 *
 * **Semantics changed 2026-05-05** (heartbeat-timeout PR): the returned value
 * is now the **silence budget** — max time the provider may go without emitting
 * any byte before being killed — not max total wall-clock. Per PR #27 user
 * preference: a productive provider streaming for 10 min is fine; a hung
 * provider silent for 60s is not.
 *
 * Dispatchers pass this value to `createHeartbeatTimer(silenceMs, onTimeout)`.
 * Caller `opts.timeoutMs` override semantics unchanged: explicit value wins.
 *
 * @param provider          Provider identifier (e.g. "claude", "opencode:go_kimi")
 * @param promptLengthChars Length of the prompt string. JS `.length` (UTF-16),
 *   not UTF-8 byte count. ASCII identical; Unicode-heavy budget tighter.
 *
 * Returns at most {@link MAX_TIMEOUT_MS} regardless of prompt size.
 */
export function computeTimeout(provider: string, promptLengthChars: number): number {
  const klass = resolveClass(provider);
  const promptKb = Math.ceil(promptLengthChars / 1024);
  const computed = CLASS_BASE_MS[klass] + CLASS_PER_KB_MS[klass] * promptKb;
  return Math.min(computed, MAX_TIMEOUT_MS);
}
