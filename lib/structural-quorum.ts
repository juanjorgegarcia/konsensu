import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { ProviderEntry } from "./types.ts";
import { getLineage } from "./lineage-region-map.ts";
import { EASTERN_LINEAGES } from "./lineage-region-map.ts";

export interface StructuralQuorum {
  required_lineages: string[];
  eastern_min_count: number;
}

export const DEFAULT_STRUCTURAL_QUORUM: StructuralQuorum = {
  required_lineages: ["anthropic", "openai", "google"],
  eastern_min_count: 1,
};

/**
 * Load the structural quorum policy. Reads .konsensu/structural-quorum.json
 * relative to repoRoot if present and valid; otherwise returns the default.
 */
export async function loadStructuralQuorum(repoRoot?: string): Promise<StructuralQuorum> {
  const root = repoRoot ?? process.cwd();
  const configPath = join(root, ".konsensu", "structural-quorum.json");
  try {
    const raw = await readFile(configPath, "utf-8");
    const parsed = JSON.parse(raw) as StructuralQuorum;
    if (!Array.isArray(parsed.required_lineages)) {
      console.warn(
        "[structural-quorum] shape validation failed: required_lineages is not an Array — falling back to default",
      );
      return DEFAULT_STRUCTURAL_QUORUM;
    }
    if (typeof parsed.eastern_min_count !== "number") {
      console.warn(
        "[structural-quorum] shape validation failed: eastern_min_count is not a number — falling back to default",
      );
      return DEFAULT_STRUCTURAL_QUORUM;
    }
    if (parsed.eastern_min_count < 0) {
      console.warn(
        "[structural-quorum] shape validation failed: eastern_min_count is negative — falling back to default",
      );
      return DEFAULT_STRUCTURAL_QUORUM;
    }
    if (!parsed.required_lineages.every((l) => typeof l === "string")) {
      console.warn(
        "[structural-quorum] shape validation failed: required_lineages contains non-string element — falling back to default",
      );
      return DEFAULT_STRUCTURAL_QUORUM;
    }
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return DEFAULT_STRUCTURAL_QUORUM;
    }
    console.warn(
      `[structural-quorum] .konsensu/structural-quorum.json parse error — falling back to default: ${(err as Error).message}`,
    );
    return DEFAULT_STRUCTURAL_QUORUM;
  }
}

export interface QuorumCheckResult {
  passed: boolean;
  missing_lineages: string[];
  eastern_count: number;
  eastern_min: number;
  reason?: string;
}

/**
 * Check whether a set of surviving providers satisfies the structural quorum policy.
 */
export function checkStructuralQuorum(
  surviving_providers: ProviderEntry[],
  policy: StructuralQuorum,
): QuorumCheckResult {
  const presentLineages = new Set(
    surviving_providers.map((p) => getLineage(p)).filter((l): l is string => l !== null),
  );

  const missing_lineages = policy.required_lineages.filter((l) => !presentLineages.has(l));

  const eastern_count = surviving_providers.filter((p) => {
    const lineage = getLineage(p);
    return lineage !== null && EASTERN_LINEAGES.has(lineage);
  }).length;

  const eastern_min = policy.eastern_min_count;

  if (missing_lineages.length > 0) {
    return {
      passed: false,
      missing_lineages,
      eastern_count,
      eastern_min,
      reason: `required lineages missing: ${missing_lineages.join(", ")}`,
    };
  }

  if (eastern_count < eastern_min) {
    return {
      passed: false,
      missing_lineages: [],
      eastern_count,
      eastern_min,
      reason: `eastern_min_count not met: ${eastern_count} < ${eastern_min}`,
    };
  }

  return {
    passed: true,
    missing_lineages: [],
    eastern_count,
    eastern_min,
  };
}
