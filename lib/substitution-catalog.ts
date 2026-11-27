import type { ProviderEntry } from "./types.ts";

export interface SubstitutionCandidate {
  alias: string;
  model_id: string;
  lineage: string;
  region: "western" | "eastern";
  why: string;
}

export interface SubstitutionEntry {
  excluded_provider: ProviderEntry;
  category: "openrouter_free" | "openrouter_paid" | "oauth_cli" | "ollama_local";
  candidates: SubstitutionCandidate[];
  notes?: string;
}

// Policy: prefer new-vendor substitutes over siblings when possible.
export const SUBSTITUTION_CATALOG: ReadonlyArray<SubstitutionEntry> = [
  {
    excluded_provider: "openrouter:free_minimax",
    category: "openrouter_free",
    candidates: [
      { alias: "openrouter:free_glm", model_id: "z-ai/glm-4.5-air:free", lineage: "zhipu_glm", region: "eastern", why: "Distinct Eastern lineage (Zhipu GLM family, distinct from minimax)" },
      { alias: "openrouter:free_baidu", model_id: "baidu/cobuddy:free", lineage: "baidu", region: "eastern", why: "Big-tech Eastern lineage (Baidu/ERNIE family)" },
      { alias: "openrouter:free_ring", model_id: "inclusionai/ring-2.6-1t:free", lineage: "inclusionai", region: "eastern", why: "Different Eastern vendor (inclusionAI Ring 1T)" },
    ],
  },
  {
    excluded_provider: "openrouter:free_glm",
    category: "openrouter_free",
    candidates: [
      { alias: "openrouter:free_minimax", model_id: "minimax/minimax-m2.5:free", lineage: "minimax", region: "eastern", why: "Distinct Eastern lineage (MiniMax — startup-lineage contrast vs GLM/Zhipu)" },
      { alias: "openrouter:free_baidu", model_id: "baidu/cobuddy:free", lineage: "baidu", region: "eastern", why: "Big-tech Eastern lineage (Baidu/ERNIE family)" },
    ],
  },
  {
    excluded_provider: "openrouter:free_ring",
    category: "openrouter_free",
    candidates: [
      { alias: "openrouter:free_baidu", model_id: "baidu/cobuddy:free", lineage: "baidu", region: "eastern", why: "Distinct Eastern vendor (Baidu/ERNIE — different from inclusionAI lineage)" },
      { alias: "openrouter:free_minimax", model_id: "minimax/minimax-m2.5:free", lineage: "minimax", region: "eastern", why: "Distinct Eastern lineage (MiniMax)" },
    ],
  },
  {
    excluded_provider: "openrouter:free_baidu",
    category: "openrouter_free",
    candidates: [
      { alias: "openrouter:free_glm", model_id: "z-ai/glm-4.5-air:free", lineage: "zhipu_glm", region: "eastern", why: "Distinct Eastern vendor (Zhipu GLM — different from Baidu lineage)" },
      { alias: "openrouter:free_ring", model_id: "inclusionai/ring-2.6-1t:free", lineage: "inclusionai", region: "eastern", why: "Distinct Eastern vendor (inclusionAI Ring 1T)" },
    ],
  },
  {
    excluded_provider: "claude",
    category: "oauth_cli",
    candidates: [
      { alias: "openrouter:paid_haiku", model_id: "anthropic/claude-haiku-4.5", lineage: "anthropic", region: "western", why: "Same anthropic lineage via OpenRouter paid (loses Pro/Max OAuth subscription cost advantage)" },
    ],
    notes: "OAuth-CLI providers can't be substituted cross-vendor without losing the lineage signal. Repair the local CLI (claude login / token refresh) instead. Paid OpenRouter equivalent listed only as last resort.",
  },
  {
    excluded_provider: "codex",
    category: "oauth_cli",
    candidates: [
      { alias: "openrouter:paid_gpt5_codex_mini", model_id: "openai/gpt-5.1-codex-mini", lineage: "openai", region: "western", why: "Same openai lineage via OpenRouter paid (loses ChatGPT Plus OAuth subscription cost advantage)" },
    ],
    notes: "OAuth-CLI providers can't be substituted cross-vendor without losing the lineage signal. Repair the local CLI (codex login) instead. Paid OpenRouter equivalent listed only as last resort.",
  },
  {
    excluded_provider: "gemini",
    category: "oauth_cli",
    candidates: [
      { alias: "openrouter:paid_gemini_pro", model_id: "google/gemini-2.5-pro", lineage: "google", region: "western", why: "Same google lineage via OpenRouter paid (loses Gemini Advanced OAuth subscription cost advantage)" },
    ],
    notes: "OAuth-CLI providers can't be substituted cross-vendor without losing the lineage signal. Repair the local CLI (gemini login) instead. Paid OpenRouter equivalent listed only as last resort.",
  },
  {
    excluded_provider: "copilot",
    category: "oauth_cli",
    candidates: [],
    notes: "Copilot CLI is the only github_copilot lineage entry; no in-catalog substitute. If 402 'no quota': either your free tier limit was hit (resets monthly) or Pro subscription needs renewal. Repair, don't substitute.",
  },
  {
    excluded_provider: "ollama:deepseek_r1",
    category: "ollama_local",
    candidates: [
      { alias: "ollama:qwen", model_id: "qwen2.5-coder:14b", lineage: "alibaba_qwen", region: "eastern", why: "Distinct Eastern lineage (Alibaba Qwen — code-tuned, different from DeepSeek)" },
      { alias: "ollama:deepseek_coder", model_id: "deepseek-coder:6.7b", lineage: "deepseek", region: "eastern", why: "Same DeepSeek lineage, different model variant — only if you specifically want to preserve deepseek lineage" },
    ],
  },
  {
    excluded_provider: "ollama:deepseek_coder",
    category: "ollama_local",
    candidates: [
      { alias: "ollama:qwen", model_id: "qwen2.5-coder:14b", lineage: "alibaba_qwen", region: "eastern", why: "Distinct Eastern lineage (Alibaba Qwen — code-tuned)" },
      { alias: "ollama:codegemma", model_id: "codegemma:7b", lineage: "google", region: "western", why: "Different region (Western, Google) — adds cross-cultural diversity" },
    ],
  },
];

export function lookupSubstitutions(provider: ProviderEntry): SubstitutionEntry | undefined {
  return SUBSTITUTION_CATALOG.find((e) => e.excluded_provider === provider);
}
