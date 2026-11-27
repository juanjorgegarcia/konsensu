/**
 * Preset resolver — reads a lineages.json config and returns the active
 * preset's providers list.
 *
 * Config resolution order (first wins):
 *   1. `KONSENSU_LINEAGES_PATH` env var — escape hatch, point at a custom
 *      config file. Users who still run Octopus locally can set this to
 *      `~/.claude-octopus/config/lineages.json` and konsensu will defer to
 *      that source-of-truth.
 *   2. Repo-bundled `config/lineages.zero-cost.json` — default. Ships the
 *      `konsensu_zero_cost_cli` preset so konsensu runs self-contained on
 *      any host without a separate Octopus install.
 *
 * Schema deliberately tracks Octopus's lineages.json shape (per ADR 004 the
 * config schema remains Octopus-compatible) but the runtime no longer
 * requires Octopus to be installed. See ADR 004 §Update 2026-05-20.
 *
 * Per ADR 009 konsensu still owns invocation (direct CLI dispatch), never
 * via Octopus's probe-single.
 *
 * Path overrides per ADR 007 (auth/payment/security paths force higher
 * preset) are deferred to v0.5 — Phase 1 resolves the active preset only.
 * `applyPathOverrides()` stub included for forward compatibility.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

import type { ProviderEntry } from "./types.ts";

// ── Lineages.json schema (subset we care about) ───────────────────────────────

interface LineagesPathOverride {
  patterns: string[];
  min_preset: string;
  rationale?: string;
}

interface LineagesAutoSelect {
  enabled: boolean;
  metric: string;
  thresholds: Array<{ max: number | null; preset: string }>;
  path_overrides?: LineagesPathOverride[];
}

interface LineagesPreset {
  name: string;
  description: string;
  providers: Array<ProviderEntry | { id: ProviderEntry; role?: string; rationale?: string }>;
  estimated_overhead_seconds?: number;
  // ── Konsensu-specific fields per spec §A.a ──
  merge_threshold?: number;
  continue_threshold?: number;     // deprecated post-ADR-010; replaced by plateau_delta
  plateau_delta?: number;          // ADR 010
  quorum_min_count?: number;
  quorum_min_lineages?: number;
  auto_merge?: {
    enabled: boolean;
    safety_conditions?: Record<string, unknown>;
  };
  // Allow additional fields without breaking parse
  [key: string]: unknown;
}

interface LineagesJson {
  _doc?: string;
  version: string;
  scope?: string;
  active: string;
  auto_select?: LineagesAutoSelect;
  presets: Record<string, LineagesPreset>;
}

// ── Resolved preset shape (what callers consume) ──────────────────────────────

export interface ResolvedPreset {
  preset_name: string;
  providers: ProviderEntry[];
  merge_threshold: number;        // hypothesis default 85 if absent in config
  plateau_delta: number;          // hypothesis default 5 if absent
  quorum_min_count: number;       // hypothesis default 8
  quorum_min_lineages: number;    // hypothesis default 4
  auto_merge_enabled: boolean;    // default false (v0 ships disabled)
  source_path: string;            // for telemetry/debugging
}

// ── Defaults (all `[hypothesis]` per spec preamble) ───────────────────────────

const DEFAULT_MERGE_THRESHOLD = 85;
const DEFAULT_PLATEAU_DELTA = 5;
const DEFAULT_QUORUM_MIN_COUNT = 8;
const DEFAULT_QUORUM_MIN_LINEAGES = 4;

// ── Resolution ────────────────────────────────────────────────────────────────

/**
 * Repo-bundled default config path. preset-resolver.ts lives at
 * `<repo>/lib/preset-resolver.ts`, so the bundled config is one level up
 * under `config/`.
 *
 * NOTE: konsensu runs source-direct via Bun (e.g., `bun consensus-review.ts`)
 * — no build/bundle step, so `import.meta.url` resolves to the actual source
 * file path. If konsensu ever ships a bundled distribution, this resolution
 * needs to be reworked (e.g., bundle the JSON into the module, or accept an
 * explicit path at startup).
 */
const BUNDLED_LINEAGES_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "config",
  "lineages.zero-cost.json",
);

/**
 * Resolve the lineages config path. KONSENSU_LINEAGES_PATH env var > bundled
 * default. See module header for rationale.
 */
function defaultLineagesPath(): string {
  return process.env.KONSENSU_LINEAGES_PATH || BUNDLED_LINEAGES_PATH;
}

/**
 * Load and parse the lineages.json config.
 *
 * @throws if file is missing or malformed.
 */
export async function loadLineagesConfig(
  configPath: string = defaultLineagesPath(),
): Promise<{ config: LineagesJson; path: string }> {
  let raw: string;
  try {
    raw = await readFile(configPath, "utf-8");
  } catch (err) {
    const hint =
      configPath === BUNDLED_LINEAGES_PATH
        ? `The repo-bundled config at ${BUNDLED_LINEAGES_PATH} is missing — reinstall or re-clone the konsensu repository, or set KONSENSU_LINEAGES_PATH to an alternative config.`
        : `Either KONSENSU_LINEAGES_PATH is set and points at a missing file, or the caller passed an invalid path. Unset KONSENSU_LINEAGES_PATH to fall back to the bundled default at ${BUNDLED_LINEAGES_PATH}.`;
    throw new Error(
      `konsensu: failed to read lineages config at ${configPath}. ${hint} ` +
        `Original error: ${(err as Error).message}`,
    );
  }

  let config: LineagesJson;
  try {
    config = JSON.parse(raw);
  } catch (err) {
    throw new Error(`konsensu: lineages.json at ${configPath} is malformed JSON: ${(err as Error).message}`);
  }

  if (!config.active || !config.presets) {
    throw new Error(`konsensu: lineages.json missing required fields (active, presets)`);
  }

  return { config, path: configPath };
}

/**
 * Extract provider entries from a preset, normalizing the heterogeneous
 * format (string or object with id) into a flat string array.
 */
function extractProviderEntries(preset: LineagesPreset): ProviderEntry[] {
  return preset.providers.map((p) => (typeof p === "string" ? p : p.id));
}

/**
 * Resolve the active preset from a parsed config. The active preset name
 * is from `config.active`. v0 does NOT support `auto_select` PR-size routing
 * (deferred to v0.5+); just uses the literal active preset.
 */
export function resolveActivePreset(
  config: LineagesJson,
  source_path: string,
): ResolvedPreset {
  const presetName = config.active;
  const preset = config.presets[presetName];
  if (!preset) {
    throw new Error(
      `konsensu: active preset "${presetName}" not found in lineages.json. ` +
        `Available presets: ${Object.keys(config.presets).join(", ")}`,
    );
  }

  const providers = extractProviderEntries(preset);
  if (providers.length === 0) {
    throw new Error(`konsensu: active preset "${presetName}" has empty providers list`);
  }

  return {
    preset_name: presetName,
    providers,
    merge_threshold: preset.merge_threshold ?? DEFAULT_MERGE_THRESHOLD,
    plateau_delta: preset.plateau_delta ?? DEFAULT_PLATEAU_DELTA,
    quorum_min_count: preset.quorum_min_count ?? DEFAULT_QUORUM_MIN_COUNT,
    quorum_min_lineages: preset.quorum_min_lineages ?? DEFAULT_QUORUM_MIN_LINEAGES,
    auto_merge_enabled: preset.auto_merge?.enabled ?? false,
    source_path,
  };
}

/**
 * Convenience: load + resolve in one call.
 */
export async function getActivePreset(configPath?: string): Promise<ResolvedPreset> {
  const { config, path } = await loadLineagesConfig(configPath);
  return resolveActivePreset(config, path);
}

/**
 * Apply ADR 007 path overrides — risk-sensitive paths (auth/payment/security)
 * force minimum preset.
 *
 * v0: STUB. Returns input preset unchanged. Path overrides require analyzing
 * the PR diff path set, which is operational logic for the consensus-review
 * entry point (Phase 5+).
 */
export function applyPathOverrides(
  preset: ResolvedPreset,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  changedPaths: readonly string[],
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  config: LineagesJson,
): ResolvedPreset {
  // TODO(v0.5): walk config.auto_select.path_overrides; if any pattern matches
  // changedPaths, upgrade preset to min_preset (re-resolve). For v0, return as-is.
  return preset;
}
