/**
 * Modality auto-router (v1 heuristic).
 *
 * Pure, synchronous, idempotent. Reads only the file-path list passed in;
 * does not touch the filesystem of the reviewee.
 *
 * See spec docs/specs/2026-05-12-modality-routing-design.md §4 for the
 * heuristic table rationale and canonical priority order.
 *
 * ADR 004 compliance: Octopus has no modality-router primitive; this module
 * is konsensu-distinct prompt-selection layer between the invocation runtime
 * and the evidence trust gate.
 *
 * ADR 018 compliance: routeModality returns the full matchVector and
 * tiebreakApplied flag so telemetry captures the complete routing evidence,
 * not just the final pick — data substrate for the v2+ trained classifier.
 */
import { minimatch } from "minimatch";

import type { Modality } from "./types.ts";

export type { Modality };

export interface HeuristicRow {
  readonly pattern: string;
  readonly modality: Modality;
}

/**
 * Canonical tiebreak priority order (spec §4.4, locked 2026-05-12).
 * Defaults to the most opinionated prompt on a tie because under-opinionating
 * is worse: a code-review prompt misses ADR contradictions silently.
 */
export const canonicalPriority: readonly Modality[] = [
  "spec-review",
  "research-review",
  "code-review",
] as const;

/**
 * Heuristic routing table (spec §4.3, locked 2026-05-12).
 * Evaluated top-to-bottom; first match per file wins.
 * Last two entries are the **\/*.md catch-all and the unconditional default.
 */
export const heuristicTable: readonly HeuristicRow[] = [
  { pattern: "docs/adr/**/*.md",         modality: "spec-review"      },
  { pattern: "docs/specs/**/*.md",        modality: "spec-review"      },
  { pattern: "prompts/**/*.md",           modality: "spec-review"      },
  { pattern: "docs/research/**/*.md",     modality: "research-review"  },
  { pattern: "**/*.ts",                   modality: "code-review"      },
  { pattern: "**/*.tsx",                  modality: "code-review"      },
  { pattern: "**/*.js",                   modality: "code-review"      },
  { pattern: "**/*.jsx",                  modality: "code-review"      },
  { pattern: "**/*.py",                   modality: "code-review"      },
  { pattern: "**/*.rs",                   modality: "code-review"      },
  { pattern: "**/*.go",                   modality: "code-review"      },
  { pattern: "**/*.java",                 modality: "code-review"      },
  { pattern: "**/*.sh",                   modality: "code-review"      },
  { pattern: "**/*.bash",                 modality: "code-review"      },
  { pattern: "**/*.ps1",                  modality: "code-review"      },
  { pattern: "**/*.json",                 modality: "code-review"      },
  { pattern: "**/*.yaml",                 modality: "code-review"      },
  { pattern: "**/*.yml",                  modality: "code-review"      },
  { pattern: "**/*.toml",                 modality: "code-review"      },
  { pattern: "**/*.sql",                  modality: "code-review"      },
  { pattern: "test/**",                   modality: "code-review"      },
  { pattern: "tests/**",                  modality: "code-review"      },
  { pattern: "**/__tests__/**",           modality: "code-review"      },
  { pattern: "**/*.md",                   modality: "spec-review"      }, // catch-all
  { pattern: "**",                        modality: "code-review"      }, // unconditional default
] as const;

const MINIMATCH_OPTS = { matchBase: false, dot: true };

function classifyFile(filePath: string): Modality {
  for (const row of heuristicTable) {
    if (minimatch(filePath, row.pattern, MINIMATCH_OPTS)) {
      return row.modality;
    }
  }
  // Should never reach here — the "**" catch-all always matches.
  return "code-review";
}

/**
 * Modality auto-router (v1 heuristic).
 *
 * @param changedFiles paths relative to the reviewee repo root
 * @returns primary modality, full per-modality match vector, and
 *          tiebreakApplied flag — all three retained in telemetry (ADR 018).
 */
export function routeModality(changedFiles: readonly string[]): {
  modality: Modality;
  matchVector: Record<Modality, number>;
  tiebreakApplied: boolean;
} {
  const matchVector: Record<Modality, number> = {
    "code-review": 0,
    "spec-review": 0,
    "research-review": 0,
  };

  for (const file of changedFiles) {
    matchVector[classifyFile(file)]++;
  }

  // Empty input → default to code-review with no tiebreak (spec §6.1).
  if (changedFiles.length === 0) {
    return { modality: "code-review", matchVector, tiebreakApplied: false };
  }

  const maxCount = Math.max(...Object.values(matchVector));

  // Collect all modalities that share the max count.
  const winners = (Object.keys(matchVector) as Modality[]).filter(
    (m) => matchVector[m] === maxCount,
  );

  let tiebreakApplied = false;
  let modality: Modality;

  if (winners.length === 1) {
    modality = winners[0]!;
  } else {
    // Multiple modalities tied — apply canonical priority (spec §4.4).
    tiebreakApplied = true;
    modality = canonicalPriority.find((m) => winners.includes(m)) ?? "code-review";
  }

  return { modality, matchVector, tiebreakApplied };
}
