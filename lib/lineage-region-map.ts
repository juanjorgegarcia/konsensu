/**
 * Provider → lineage → region map.
 *
 * Used by `lib/consensus-scorer.ts` to compute cross-cultural multiplier
 * inputs (`has_western`, `has_eastern`) on aggregated clusters per spec
 * Appendix A.c.
 *
 * The provider entries are from `lineages.json:zero_cost.providers`
 * (e.g., "claude", "openrouter:free_qwen_coder", "ollama:deepseek_r1").
 * Mapping is to the actual *model lineage*, not the alias label — alias
 * names like "free_eastern_large" can be misleading (it's actually NVIDIA
 * Nemotron, Western).
 *
 * v0 hypothesis annotation: this map is `[hypothesis]` because lineage
 * boundaries are themselves an editorial choice (e.g., is Mistral "Western"
 * or "European-distinct-from-US"? We classify Western per RLHF pool, not
 * geography). M4 calibration may revise.
 */

import type { LineageRegion, ProviderEntry } from "./types.ts";
import {
  decodeOpenRouterAutoFreeProvider,
  inferOpenRouterLineage,
} from "./openrouter-catalog.ts";

/**
 * Western model families — share substantial RLHF pool (Scale AI / Surge /
 * in-house English) and training-data composition (<5% Chinese tokens).
 * Per spec Appendix A.c citing Probe 12.
 */
export const WESTERN_LINEAGES = new Set([
  "anthropic",
  "openai",
  "google",
  "github_copilot",
  "meta",
  "mistral",
  "microsoft_phi",
  "nvidia",
  "ibm_granite",   // granite3.2:8b thinking — local. granite-code:8b tested + dropped:
                   // non-deterministic output (sometimes JSON, sometimes pure prose).
                   // Future granite revision may unblock; not parser-fixable today.
  "allenai",       // olmo-3-32b-think — paid reasoning (tier-2)
  "perplexity",    // sonar-reasoning-pro — paid reasoning (tier-2)
]);

/**
 * Eastern model families — different RLHF labeling pools (in-house Chinese)
 * and training-data composition (30-50% Chinese tokens).
 */
export const EASTERN_LINEAGES = new Set([
  "alibaba_qwen",
  "deepseek",
  "moonshot_kimi",
  "zhipu_glm",
  "minimax",
  "tencent",
  "inclusionai",
  "01ai_yi",
  "baichuan",
  "baidu",
  "xiaomi_mimo",   // MiMo via OpenCode Go subscription
]);

/**
 * Map from provider entry (verbatim from lineages.json preset) to lineage family.
 * Lineage in turn determines region.
 *
 * Provider entry format: either bare name ("claude", "codex") or
 * "provider:capability" alias ("openrouter:free_qwen_coder", "ollama:qwen").
 * The capability part resolves to a model via providers.json; the lineage
 * here reflects that final model.
 *
 * @v0_naming_debt: some aliases like "openrouter:free_eastern_large" are
 * misleading — that one resolves to nvidia/nemotron-3-super (Western).
 * v0.5 cleanup: rename aliases to reflect actual model.
 */
export const PROVIDER_TO_LINEAGE: ReadonlyMap<ProviderEntry, string> = new Map([
  // ── Western frontier OAuth subscriptions ────────────────────────────────────
  ["claude", "anthropic"],
  ["codex", "openai"],
  ["gemini", "google"],
  ["copilot", "github_copilot"],

  // ── OpenRouter free tier — generalist (active in zero_cost) ────────
  ["openrouter:free_general", "google"],            // google/gemma-4-31b-it:free
  ["openrouter:free_coding", "alibaba_qwen"],       // qwen/qwen3-coder:free
  ["openrouter:free_qwen_coder", "alibaba_qwen"],   // same as above
  ["openrouter:free_eastern_large", "nvidia"],      // nvidia/nemotron-3-super-120b — Western, despite the misleading alias name
  ["openrouter:free_long_ctx", "openrouter_owl"],   // openrouter/owl-alpha — unclassified provider; treat as Western per default
  ["openrouter:free_minimax", "minimax"],           // minimax/minimax-m2.5:free
  ["openrouter:free_glm", "zhipu_glm"],             // z-ai/glm-4.5-air:free (2026-05-09 replacement for free_hy3)
  ["openrouter:free_ring", "inclusionai"],          // inclusionai/ring-2.6-1t:free (2026-05-09 replacement for free_ling)
  ["openrouter:free_baidu", "baidu"],               // baidu/cobuddy:free (2026-05-09 new Eastern lineage)
  ["openrouter:free_nemotron_small", "nvidia"],     // nvidia/nemotron-3-nano-30b-a3b:free
  ["openrouter:free_llama_70b", "meta"],            // meta-llama/llama-3.3-70b-instruct:free
  ["openrouter:free_gpt_oss_120b", "openai"],       // openai/gpt-oss-120b:free

  // ── OpenRouter free tier — reasoning (tier-1) — empty after 2026-05-05 smoke
  // - liquid/lfm-2.5-1.2b-thinking:free: HTTP 502 consistently (OR provider issue)
  // - nemotron-3-nano-omni-30b-a3b-reasoning: malformed-escape JSON
  // Neither parser-fixable. Pending OR-side reliability + prompt tightening.

  // ── OpenRouter paid prototype — generalist ──────────────────────────────────
  ["openrouter:paid_haiku", "anthropic"],            // anthropic/claude-haiku-4.5
  ["openrouter:paid_gpt5_codex_mini", "openai"],     // openai/gpt-5.1-codex-mini
  ["openrouter:paid_gemini_pro", "google"],          // google/gemini-2.5-pro
  ["openrouter:paid_deepseek_v32", "deepseek"],      // deepseek/deepseek-v3.2
  ["openrouter:paid_qwen_coder", "alibaba_qwen"],    // qwen/qwen3-coder
  ["openrouter:paid_kimi_k2", "moonshot_kimi"],      // moonshotai/kimi-k2
  ["openrouter:paid_minimax_m2", "minimax"],         // minimax/minimax-m2

  // ── OpenRouter paid — reasoning (tier-2, registered for future preset activation) ──
  // paid_reasoning_west removed 2026-05-05: claude-opus-4.7 access via claude CLI
  // sub (Claude Pro/Max) avoids paying twice for the same model.
  ["openrouter:paid_reasoning_east", "deepseek"],             // deepseek/deepseek-v3.2-speciale
  ["openrouter:paid_reasoning_qwen_thinking", "alibaba_qwen"],// qwen/qwen3-235b-a22b-thinking-2507
  ["openrouter:paid_reasoning_kimi_thinking", "moonshot_kimi"],// moonshotai/kimi-k2-thinking
  ["openrouter:paid_reasoning_olmo_think", "allenai"],        // allenai/olmo-3-32b-think
  ["openrouter:paid_reasoning_ernie_thinking", "baidu"],      // baidu/ernie-4.5-21b-a3b-thinking
  ["openrouter:paid_reasoning_perplexity_sonar", "perplexity"],// perplexity/sonar-reasoning-pro
  ["openrouter:paid_reasoning_anthropic_thinking", "anthropic"],// anthropic/claude-3.7-sonnet:thinking

  // ── Ollama local — coding-tuned + reasoning ─────────────────────────────────
  // Multi-line / chatty-preamble JSON tolerated via extract_jsonl
  // (lib/parse-jsonl-tolerant.ts).
  ["ollama:qwen", "alibaba_qwen"],                  // qwen2.5-coder:14b (bumped, parser tolerates pretty-print)
  ["ollama:deepseek_r1", "deepseek"],               // deepseek-r1:latest (also reasoning-tier)
  ["ollama:deepseek_coder", "deepseek"],            // deepseek-coder:6.7b
  ["ollama:mistral", "mistral"],                    // mistral-small:latest
  ["ollama:devstral", "mistral"],                   // devstral:24b (Mistral codegen)
  ["ollama:llama", "meta"],                         // llama3.1:latest
  ["ollama:codegemma", "google"],                   // codegemma:7b — Google local (pretty-print tolerated by parser)
  ["ollama:granite_thinking", "ibm_granite"],       // granite3.2:8b — IBM reasoning (pretty-print tolerated by parser)
  // granite-code:8b tested + dropped 2026-05-05: non-deterministic output
  // (sometimes JSON, sometimes pure prose). Not parser-fixable.
  // phi4_reasoning dropped 2026-05-05: VRAM-incompatible on RTX 3080 12GB.
  // ollama:phi + ollama:nemotron dropped per PR #23.

  // ── OpenCode default gateway ────────────────────────────────────────────────
  // Default: opencode → google/gemini-2.5-flash (lineage depends on chosen model)
  ["opencode", "google"],

  // ── OpenCode Go subscription — Eastern frontier coding models ───────────────
  // IDs verified against https://opencode.ai/docs/pt-br/go (2026-05-05)
  ["opencode:go_deepseek", "deepseek"],             // opencode-go/deepseek-v4-pro
  ["opencode:go_kimi", "moonshot_kimi"],            // opencode-go/kimi-k2.6
  ["opencode:go_qwen", "alibaba_qwen"],             // opencode-go/qwen3.6-plus
  ["opencode:go_glm", "zhipu_glm"],                 // opencode-go/glm-5.1
  ["opencode:go_minimax", "minimax"],               // opencode-go/minimax-m2.7
  ["opencode:go_mimo", "xiaomi_mimo"],              // opencode-go/mimo-v2.5-pro — new Xiaomi MiMo lineage
]);

/**
 * Look up the region for a given provider entry.
 *
 * @returns the region, or `null` if the provider/lineage is unknown
 *   (caller decides: fail-closed = treat as Western default for safety,
 *   or fail-open = exclude from cross-cultural-bonus calculation).
 */
export function getRegion(provider: ProviderEntry): LineageRegion | null {
  const lineage = getLineage(provider);
  if (!lineage) {
    return null;
  }
  if (WESTERN_LINEAGES.has(lineage)) return "western";
  if (EASTERN_LINEAGES.has(lineage)) return "eastern";
  // Unclassified lineage (e.g., openrouter_owl) — fail-open, treat as Western
  // per spec convention (avoids over-rewarding ambiguous voices in cross-cultural bonus)
  return "western";
}

/**
 * Look up the lineage for a given provider entry.
 */
export function getLineage(provider: ProviderEntry): string | null {
  const autoFreeModel = decodeOpenRouterAutoFreeProvider(provider);
  if (autoFreeModel) return inferOpenRouterLineage(autoFreeModel);
  return PROVIDER_TO_LINEAGE.get(provider) ?? null;
}

/**
 * Compute cross-cultural agreement signals for a set of providers.
 * Returns the inputs needed by `lib/consensus-scorer.ts` multiplier formula.
 */
export function computeCrossCulturalSignals(providers: readonly ProviderEntry[]): {
  distinct_lineages: number;
  has_western: boolean;
  has_eastern: boolean;
  unclassified_count: number;
} {
  const lineages = new Set<string>();
  let has_western = false;
  let has_eastern = false;
  let unclassified_count = 0;

  for (const p of providers) {
    const lineage = getLineage(p);
    if (lineage === null) {
      unclassified_count++;
      continue;
    }
    lineages.add(lineage);
    if (WESTERN_LINEAGES.has(lineage)) has_western = true;
    else if (EASTERN_LINEAGES.has(lineage)) has_eastern = true;
  }

  return {
    distinct_lineages: lineages.size,
    has_western,
    has_eastern,
    unclassified_count,
  };
}
