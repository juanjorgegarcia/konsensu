import type { ProviderEntry } from "./types.ts";

export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

const AUTO_FREE_PREFIX = "openrouter:auto_free:";

export interface OpenRouterCatalogModel {
  id: string;
  name?: string;
  description?: string;
  created?: number;
  context_length?: number;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
    modality?: string;
  };
  pricing?: {
    prompt?: string;
    completion?: string;
    request?: string;
  };
  supported_parameters?: string[];
}

interface OpenRouterModelsResponse {
  data: OpenRouterCatalogModel[];
}

export function encodeOpenRouterAutoFreeProvider(modelId: string): ProviderEntry {
  return `${AUTO_FREE_PREFIX}${encodeURIComponent(modelId)}`;
}

export function decodeOpenRouterAutoFreeProvider(provider: ProviderEntry): string | null {
  if (!provider.startsWith(AUTO_FREE_PREFIX)) return null;
  return decodeURIComponent(provider.slice(AUTO_FREE_PREFIX.length));
}

export function isOpenRouterAutoFreeProvider(provider: ProviderEntry): boolean {
  return decodeOpenRouterAutoFreeProvider(provider) !== null;
}

export async function fetchOpenRouterModels(
  apiKey = process.env["OPENROUTER_API_KEY"],
  fetchImpl: typeof fetch = fetch,
): Promise<OpenRouterCatalogModel[]> {
  const headers: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
  const resp = await fetchImpl(OPENROUTER_MODELS_URL, { headers });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`openrouter models ${resp.status}: ${body.slice(0, 300)}`);
  }
  const data = await resp.json() as OpenRouterModelsResponse;
  return data.data;
}

export function isFreeTextModel(model: OpenRouterCatalogModel): boolean {
  // Catalog auto-selection is intentionally limited to explicit ":free" SKUs.
  // Provider-named free entries such as "openrouter/owl-alpha" can still be
  // used through static aliases, but are not selected by openrouter:auto_free.
  if (!model.id.endsWith(":free")) return false;
  const outputs = model.architecture?.output_modalities ?? ["text"];
  if (!outputs.includes("text")) return false;
  const modality = model.architecture?.modality ?? "text->text";
  return !/image|audio|embedding/i.test(modality);
}

export function inferOpenRouterLineage(modelId: string): string | null {
  const id = modelId.toLowerCase();
  if (id.startsWith("anthropic/")) return "anthropic";
  if (id.startsWith("openai/")) return "openai";
  if (id.startsWith("google/")) return "google";
  if (id.startsWith("meta-llama/") || id.startsWith("meta/")) return "meta";
  if (id.startsWith("nvidia/")) return "nvidia";
  if (id.startsWith("mistralai/")) return "mistral";
  if (id.startsWith("qwen/")) return "alibaba_qwen";
  if (id.startsWith("deepseek/")) return "deepseek";
  if (id.startsWith("moonshotai/")) return "moonshot_kimi";
  if (id.startsWith("z-ai/") || id.startsWith("thudm/")) return "zhipu_glm";
  if (id.startsWith("minimax/")) return "minimax";
  if (id.startsWith("tencent/")) return "tencent";
  if (id.startsWith("inclusionai/")) return "inclusionai";
  if (id.startsWith("01-ai/")) return "01ai_yi";
  if (id.startsWith("baidu/")) return "baidu";
  return null;
}

function scoreFreeModel(model: OpenRouterCatalogModel): number {
  const haystack = `${model.id} ${model.name ?? ""} ${model.description ?? ""}`.toLowerCase();
  let score = 0;
  if (/coder|coding|code/.test(haystack)) score += 50;
  if (/reason|thinking|r1/.test(haystack)) score += 35;
  if (/instruct|chat/.test(haystack)) score += 15;
  if (/preview|experimental/.test(haystack)) score -= 10;
  score += Math.min(model.context_length ?? 0, 256_000) / 10_000;
  score += (model.created ?? 0) / 1_000_000_000;
  return score;
}

export interface SelectAutoFreeOpts {
  maxModels?: number;
  maxPerLineage?: number;
}

export function selectAutoFreeModels(
  models: readonly OpenRouterCatalogModel[],
  opts: SelectAutoFreeOpts = {},
): OpenRouterCatalogModel[] {
  const maxModels = opts.maxModels ?? 8;
  const maxPerLineage = opts.maxPerLineage ?? 2;
  const perLineage = new Map<string, number>();
  const selected: OpenRouterCatalogModel[] = [];

  const candidates = models
    .filter(isFreeTextModel)
    .filter((m) => inferOpenRouterLineage(m.id) !== null)
    .sort((a, b) => scoreFreeModel(b) - scoreFreeModel(a));

  for (const model of candidates) {
    const lineage = inferOpenRouterLineage(model.id);
    if (!lineage) continue;
    const used = perLineage.get(lineage) ?? 0;
    if (used >= maxPerLineage) continue;
    selected.push(model);
    perLineage.set(lineage, used + 1);
    if (selected.length >= maxModels) break;
  }

  return selected;
}

export async function expandOpenRouterAutoFreeProviders(
  providers: readonly ProviderEntry[],
  models?: readonly OpenRouterCatalogModel[],
): Promise<ProviderEntry[]> {
  if (!providers.includes("openrouter:auto_free")) return [...providers];
  const catalog = models ?? await fetchOpenRouterModels();
  const selected = selectAutoFreeModels(catalog).map((m) => encodeOpenRouterAutoFreeProvider(m.id));
  const expanded = providers.flatMap((p) => (p === "openrouter:auto_free" ? selected : [p]));
  return [...new Set(expanded)];
}
