/**
 * Replay mode — reads existing provider JSONL files instead of dispatching live LLM calls.
 *
 * Implements task 4.9 of consensus-review v1 implementation plan. Used by
 * `konsensu run --replay-providers <run_id>` to re-run aggregation/scoring
 * without making API calls (deterministic, $0, fast for testing Phase 4+).
 *
 * Schema versioning is lenient in v0 (pre-alpha): version mismatches yield
 * warnings rather than errors, since there is no stable schema yet. Hard
 * failure only when the round's review/ directory is missing entirely.
 */
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Finding, ProviderInvocation, RunMetadata } from "./types.ts";

export interface ReplayOpts {
  replayRunId: string;
  runsDir: string;
  round: number;
  currentVersion: string;
  currentPrompts: {
    review: string;
    consolidate: string;
    fix: string;
    arbiter: string;
  };
}

export interface ReplayResult {
  findings: Finding[];
  providerInvocations: ProviderInvocation[];
  compatible: boolean;
  warnings: string[];
}

/**
 * Resolves the run directory for a given runs base + run_id.
 * Exported for testing — pure path join, no I/O.
 */
export function detectReplayDir(runsDir: string, runId: string): string {
  return join(runsDir, runId);
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

export async function replayProviders(opts: ReplayOpts): Promise<ReplayResult> {
  const runDir = detectReplayDir(opts.runsDir, opts.replayRunId);
  const metadataPath = join(runDir, "metadata.json");

  if (!(await pathExists(metadataPath))) {
    throw new Error(`replay: run '${opts.replayRunId}' not found`);
  }

  const metadataRaw = await readFile(metadataPath, "utf8");
  const metadata = JSON.parse(metadataRaw) as RunMetadata;
  const warnings: string[] = [];

  // Schema compatibility (v0: warn-only)
  let compatible = true;
  if (metadata.konsensu_version !== opts.currentVersion) {
    compatible = false;
    warnings.push(
      `replay: konsensu_version mismatch: original=${metadata.konsensu_version}, current=${opts.currentVersion}`,
    );
  }
  for (const key of ["review", "consolidate", "fix", "arbiter"] as const) {
    const orig = metadata.prompts_used?.[key];
    const curr = opts.currentPrompts[key];
    if (orig && orig !== curr) {
      compatible = false;
      warnings.push(
        `replay: prompt version mismatch: original=${orig}, current=${curr} — findings may not be schema-compatible`,
      );
    }
  }

  // Read provider JSONL files
  const reviewDir = join(runDir, `round-${opts.round}`, "review");
  if (!(await pathExists(reviewDir))) {
    throw new Error(
      `replay: round ${opts.round} review directory not found for run ${opts.replayRunId}`,
    );
  }

  const findings: Finding[] = [];
  const entries = await readdir(reviewDir);
  for (const entry of entries) {
    if (!entry.endsWith(".jsonl")) continue;
    const raw = await readFile(join(reviewDir, entry), "utf8");
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        findings.push(JSON.parse(trimmed) as Finding);
      } catch {
        // lenient: skip malformed lines
      }
    }
  }

  // Write replay compatibility record
  const compatRecord = {
    replayed_at: new Date().toISOString(),
    replayed_by_version: opts.currentVersion,
    original_version: metadata.konsensu_version,
    round: opts.round,
    compatible,
    warnings,
  };
  await writeFile(
    join(runDir, ".replay-compatibility.json"),
    JSON.stringify(compatRecord, null, 2),
    "utf8",
  );

  return {
    findings,
    providerInvocations: metadata.providers,
    compatible,
    warnings,
  };
}
