#!/usr/bin/env bun
/**
 * konsensu consensus-review — entry point.
 *
 * Phase 4-6 (full pipeline): parallel dispatch → aggregate → score → loop
 * decision → consolidate → fix → next round (up to maxRounds=3 per ADR 005).
 * Deliberator fires per-round in V2 (ADR 021 §Update 2026-05-12, decoupled
 * from autofix gate) or post-convergence in V1 (ADR 005); on final
 * round: final state → sticky comment + label.
 *
 * Pipeline (per round):
 *   parallelDispatch → applyVendorOffsets → aggregateFindings → computeScore
 *   → evaluateLoop → deliberator → (consolidate → fix → next round) | halt
 *
 * ADR 003 stateless model: no daemon — process exits after writing artifacts;
 * resume happens by filesystem walk on subsequent invocations.
 *
 * Usage:
 *   bun consensus-review.ts <diff-path> [flags]
 *
 * Flags:
 *   --mock <fixture>           Apply same JSONL fixture to ALL providers.
 *                              In mock mode the loop runs ONE round only —
 *                              consolidate/fix/arbiter are skipped (Phase 3
 *                              backward-compat for hermetic smoke tests).
 *   --out <runs-dir>           Override default ./runs output root.
 *   --quorum-min <n>           Override preset quorum_min_count.
 *   --pr-url <url>             Real GitHub PR URL — enables `gh` CLI for
 *                              sticky comment + label application. Without
 *                              this flag, gh calls are skipped. Mutually
 *                              exclusive with --pr.
 *   --pr <number>              CI-friendly alternative to --pr-url. Synthesizes
 *                              the URL from $GITHUB_REPOSITORY (CI default) or
 *                              from `gh repo view` (local fallback). Mutually
 *                              exclusive with --pr-url. Per init-spec §7 phase 1b.
 *   --preset <name>            Override the active preset for CI determinism
 *                              (bypasses lineages.json `active` field). Per
 *                              init-spec §3 / §7 phase 1b.
 *   --enable-autofix           Opt into the consolidate/fix/arbiter loop. When
 *                              absent (default): behaves like --review-only.
 *                              Mutually exclusive with --review-only. Per
 *                              init-spec §3 / §4 (LOOP_MODE_FLAGS) / §7 phase 1b.
 *   --max-rounds <n>           Override the ADR 005 default 3-round cap.
 *                              Integer in [1, 10]. Per init-spec §7 phase 1b.
 *   --replay-providers <id>    Replay mode — read existing round-N/review/*
 *                              jsonl files instead of dispatching.
 *   --review-only              Stop after review/aggregate/score. Skips
 *                              consolidate, fix, later rounds, and arbiter.
 *                              Equivalent to omitting --enable-autofix. Mutually
 *                              exclusive with --enable-autofix.
 */

import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { routeModality } from "./lib/modality.ts";
import type { Modality } from "./lib/types.ts";
import { parallelDispatch, QuorumError } from "./lib/parallel-dispatch.ts";
import { preflightFleet } from "./lib/preflight.ts";
import { recordSpan } from "./lib/telemetry.ts";
import { applyVendorOffsets } from "./lib/normalizer.ts";
import { aggregateFindings } from "./lib/consensus-scorer.ts";
import { annotateConvergenceMetadata } from "./lib/convergence-metadata.ts";
import { getLineage } from "./lib/lineage-region-map.ts";
import { computeScore } from "./lib/score.ts";
import { getActivePreset, loadLineagesConfig, resolveActivePreset } from "./lib/preset-resolver.ts";
import { consolidate } from "./lib/consolidate.ts";
import { fix } from "./lib/fix.ts";
import { evaluateLoop, type LoopDecision } from "./lib/loop.ts";
import { buildRoundHistory } from "./lib/round-history.ts";
import { runArbiter } from "./lib/arbiter.ts";
import { buildFinalState } from "./lib/halt.ts";
import { buildStickyComment, postStickyComment } from "./lib/sticky-comment.ts";
import { applyLabel, type KonsensuLabel } from "./lib/labels.ts";
import { installPauseHandler } from "./lib/pause.ts";
import { gcWorktrees } from "./lib/verify-fix.ts";
import { replayProviders } from "./lib/replay.ts";
import { DEFAULT_TONE_CONTEXT, resolveTone, writeToneArtifact } from "./lib/tone.ts";
import { expandOpenRouterAutoFreeProviders } from "./lib/openrouter-catalog.ts";
import { writeProposalArtifact } from "./lib/substitution-proposal.ts";
import type {
  AggregatedCluster,
  AnyVerdict,
  ArbiterVerdict,
  Finding,
  HaltReason,
  ProviderEntry,
  ProviderInvocation,
  RunMetadata,
  ScoreJson,
  ToneContext,
} from "./lib/types.ts";

const KONSENSU_VERSION = "0.0.0-pre-alpha";
/** ADR 005 default 3-round cap. Override per-invocation via --max-rounds. */
const DEFAULT_MAX_ROUNDS = 3;
const MAX_ROUNDS_HARD_CEILING = 10; // sanity bound on --max-rounds override

/**
 * `review` is absent by design — the review prompt is modality-dependent and
 * derived per run from the router (see `reviewPromptVersion` in main()).
 */
const PROMPT_VERSIONS = {
  consolidate: "consolidate-v1.0",
  fix: "fix-v1.0",
  arbiter: "arbiter-v1.0",
} as const;

export interface CliArgs {
  diffPath: string;
  mockFixturePath?: string;
  outDir: string;
  quorumMin?: number;
  prUrl?: string;
  /**
   * Numeric PR number from --pr. Resolved into `prUrl` in main() by synthesizing
   * `https://github.com/${owner}/${repo}/pull/${prNumber}` from $GITHUB_REPOSITORY
   * (CI) or `gh repo view` (local fallback). Mutually exclusive with prUrl at
   * parse time. Per init-spec §7 phase 1b.
   */
  prNumber?: number;
  /**
   * Optional preset name override (--preset). When set, replaces the active
   * preset from `getActivePreset()`. Invalid names error downstream (we do not
   * duplicate validation here). Per init-spec §3 / §7 phase 1b.
   */
  presetOverride?: string;
  /**
   * Per-invocation override of the ADR 005 default 3-round cap (--max-rounds).
   * Validated at parse time: integer, range [1, 10]. Per init-spec §7 phase 1b.
   */
  maxRounds: number;
  replayRunId?: string;
  /**
   * True iff --enable-autofix was passed. Mutually exclusive with reviewOnly.
   * When neither --enable-autofix nor --review-only is passed, the run is
   * review-only by default — matching the spec §4 LOOP_MODE_FLAGS table where
   * an empty placeholder means review-only. Local callers that previously
   * relied on default full-loop behavior must now pass --enable-autofix.
   */
  enableAutofix: boolean;
  reviewOnly: boolean;
  skipPreflight: boolean;
  /**
   * Opt into Verdict V2 (per ADR 021 + redesign spec 2026-05-10). When true,
   * the arbiter is invoked at the end of the final round of every run
   * (convergence, halt, or round-N cap) and produces a V2 verdict
   * (merge | merge_with_followup | block_pending_fixes | decline). Default
   * false preserves legacy V1 behavior (single-call gated by zero P0/P1).
   */
  useVerdictV2: boolean;
  /**
   * Explicit modality override from --modality flag. When set, the auto-router
   * still runs and records its pick in telemetry, but effectiveModality uses
   * this value instead. When absent, effectiveModality = router output.
   * Per spec 2026-05-12-modality-routing-design.md §4.2.
   */
  modality?: Modality;
  /**
   * Tone override from --tone flag. When absent, falls back to TOML config
   * `[review].tone` → default narrative. Per review-tone v1 spec.
   */
  tone?: string;
  /**
   * Intensity override from --tone-intensity flag. Applies when tone === "caveman".
   * No-op for narrative. When absent, defaults to "full".
   * Per review-tone v1 spec.
   */
  toneIntensity?: string;
}

const USAGE =
  "usage: consensus-review.ts <diff-path> [--mock <fixture>] [--out <runs-dir>] " +
  "[--quorum-min <n>] [--pr-url <url>] [--pr <number>] [--preset <name>] " +
  "[--enable-autofix] [--max-rounds <n>] [--replay-providers <run_id>] " +
  "[--review-only] [--skip-preflight] [--use-verdict-v2] " +
  "[--modality <code-review|spec-review|research-review>] " +
  "[--tone <narrative|caveman>] [--tone-intensity <lite|full|ultra>]";

/**
 * Parse argv. Exported for unit tests. Throws on:
 * - missing positional diff-path
 * - unknown flag
 * - mutually exclusive --pr + --pr-url both set
 * - mutually exclusive --enable-autofix + --review-only both set
 * - --max-rounds outside [1, MAX_ROUNDS_HARD_CEILING]
 * - non-integer --max-rounds value
 *
 * Spec §7 phase 1b — `docs/specs/2026-05-09-self-hosted-runner-init-design.md`.
 */
export function parseArgs(argv: readonly string[]): CliArgs {
  const args = argv.slice(2);
  if (args.length < 1 || args[0]?.startsWith("--")) {
    throw new Error(USAGE);
  }
  const diffPath = resolve(args[0]!);

  let mockFixturePath: string | undefined;
  let outDir = resolve("runs");
  let quorumMin: number | undefined;
  let prUrl: string | undefined;
  let prNumber: number | undefined;
  let presetOverride: string | undefined;
  let maxRoundsRaw: string | undefined;
  let replayRunId: string | undefined;
  let enableAutofix = false;
  let reviewOnly = false;
  let skipPreflight = false;
  let useVerdictV2 = false;
  let modalityFlag: Modality | undefined;
  let toneFlag: string | undefined;
  let toneIntensityFlag: string | undefined;
  for (let i = 1; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--mock") {
      mockFixturePath = resolve(args[++i] ?? "");
    } else if (flag === "--out") {
      outDir = resolve(args[++i] ?? "runs");
    } else if (flag === "--quorum-min") {
      quorumMin = parseInt(args[++i] ?? "4", 10);
    } else if (flag === "--pr-url") {
      prUrl = args[++i];
    } else if (flag === "--pr") {
      const raw = args[++i];
      if (!raw || !/^\d+$/.test(raw)) {
        throw new Error(`--pr requires a positive integer (got: ${raw ?? "<missing>"})`);
      }
      prNumber = parseInt(raw, 10);
      if (prNumber <= 0) {
        throw new Error(`--pr must be a positive integer (got: ${prNumber})`);
      }
    } else if (flag === "--preset") {
      presetOverride = args[++i];
      if (!presetOverride) {
        throw new Error("--preset requires a preset name");
      }
    } else if (flag === "--enable-autofix") {
      enableAutofix = true;
    } else if (flag === "--max-rounds") {
      maxRoundsRaw = args[++i];
    } else if (flag === "--replay-providers") {
      replayRunId = args[++i];
    } else if (flag === "--review-only") {
      reviewOnly = true;
    } else if (flag === "--skip-preflight") {
      skipPreflight = true;
    } else if (flag === "--use-verdict-v2") {
      useVerdictV2 = true;
    } else if (flag === "--modality") {
      const raw = args[++i];
      const valid: readonly string[] = ["code-review", "spec-review", "research-review"];
      if (!raw || !valid.includes(raw)) {
        process.stderr.write(
          `--modality requires one of: ${valid.join(", ")} (got: ${raw ?? "<missing>"})\n`,
        );
        process.exit(2);
      }
      modalityFlag = raw as Modality;
    } else if (flag === "--tone") {
      const raw = args[++i];
      if (!raw) throw new Error("--tone requires a value (narrative|caveman)");
      toneFlag = raw;
    } else if (flag === "--tone-intensity") {
      const raw = args[++i];
      if (!raw) throw new Error("--tone-intensity requires a value (lite|full|ultra)");
      toneIntensityFlag = raw;
    } else {
      throw new Error(`unknown flag: ${flag}`);
    }
  }

  // Mutual exclusion: --pr and --pr-url cannot both be set.
  if (prUrl !== undefined && prNumber !== undefined) {
    throw new Error(
      "--pr and --pr-url are mutually exclusive — pass exactly one (or neither for offline runs)",
    );
  }

  // Mutual exclusion: --enable-autofix and --review-only cannot both be set.
  if (enableAutofix && reviewOnly) {
    throw new Error(
      "--enable-autofix and --review-only are mutually exclusive — they are inverses of the same mode toggle",
    );
  }

  // Validate --max-rounds: integer in [1, MAX_ROUNDS_HARD_CEILING]. Default if absent.
  let maxRounds = DEFAULT_MAX_ROUNDS;
  if (maxRoundsRaw !== undefined) {
    if (!/^-?\d+$/.test(maxRoundsRaw)) {
      throw new Error(
        `--max-rounds requires an integer in [1, ${MAX_ROUNDS_HARD_CEILING}] (got: ${maxRoundsRaw})`,
      );
    }
    maxRounds = parseInt(maxRoundsRaw, 10);
    if (maxRounds < 1 || maxRounds > MAX_ROUNDS_HARD_CEILING) {
      throw new Error(
        `--max-rounds must be in [1, ${MAX_ROUNDS_HARD_CEILING}] (got: ${maxRounds})`,
      );
    }
  }

  return {
    diffPath,
    mockFixturePath,
    outDir,
    quorumMin,
    prUrl,
    prNumber,
    presetOverride,
    maxRounds,
    replayRunId,
    enableAutofix,
    reviewOnly,
    skipPreflight,
    useVerdictV2,
    modality: modalityFlag,
    tone: toneFlag,
    toneIntensity: toneIntensityFlag,
  };
}

/**
 * Synthesize a GitHub PR URL from a PR number, using $GITHUB_REPOSITORY when
 * available (CI default) or falling back to `gh repo view --json nameWithOwner`
 * (local dev). Throws with a remediation note if neither source is available.
 *
 * Per init-spec §7 phase 1b: "If GITHUB_REPOSITORY env var is missing AND --pr
 * is supplied without --pr-url: fall back to `gh repo view --json nameWithOwner
 * --jq .nameWithOwner` to detect the repo."
 */
export async function synthesizePrUrl(prNumber: number, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const fromEnv = env.GITHUB_REPOSITORY;
  if (fromEnv && /^[^/\s]+\/[^/\s]+$/.test(fromEnv)) {
    return `https://github.com/${fromEnv}/pull/${prNumber}`;
  }
  // Fallback: gh repo view. Tolerates absent gh / unauthenticated gh by
  // surfacing the original error with a remediation note.
  let slug: string;
  try {
    const proc = Bun.spawn(["gh", "repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderrText, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (exitCode !== 0) {
      const detail = stderrText.trim() || `exit code ${exitCode}`;
      throw new Error(`gh repo view failed: ${detail}`);
    }
    slug = stdout.trim();
  } catch (err) {
    throw new Error(
      `--pr requires repo context: $GITHUB_REPOSITORY is unset and \`gh repo view\` failed ` +
        `(${(err as Error).message}). Remediation: export GITHUB_REPOSITORY=owner/repo or use --pr-url instead.`,
    );
  }
  if (!/^[^/\s]+\/[^/\s]+$/.test(slug)) {
    throw new Error(
      `--pr fallback: \`gh repo view\` returned an unexpected slug (${JSON.stringify(slug)}). ` +
        `Remediation: export GITHUB_REPOSITORY=owner/repo or use --pr-url instead.`,
    );
  }
  return `https://github.com/${slug}/pull/${prNumber}`;
}

async function sha256OfFile(path: string): Promise<string> {
  const buf = await readFile(path);
  return "sha256:" + createHash("sha256").update(buf).digest("hex");
}

function toJsonl(items: readonly unknown[]): string {
  return items.map((x) => JSON.stringify(x)).join("\n") + (items.length > 0 ? "\n" : "");
}

/** Group findings by provider for per-provider review files. */
function groupByProvider(findings: readonly Finding[]): Map<ProviderEntry, Finding[]> {
  const groups = new Map<ProviderEntry, Finding[]>();
  for (const f of findings) {
    const group = groups.get(f.provider);
    if (group) {
      group.push(f);
    } else {
      groups.set(f.provider, [f]);
    }
  }
  return groups;
}

function isRealGithubPrUrl(prUrl: string | undefined): prUrl is string {
  return !!prUrl && prUrl.startsWith("https://github.com");
}

async function writeMetadata(
  runDir: string,
  metadata: RunMetadata,
): Promise<void> {
  await writeFile(join(runDir, "metadata.json"), JSON.stringify(metadata, null, 2), "utf-8");
}

interface RoundOutcome {
  clusters: AggregatedCluster[];
  score: ScoreJson;
  loopDecision: LoopDecision;
  providerInvocations: ProviderInvocation[];
  degraded: boolean;
  missingProviders: ProviderEntry[];
}

/**
 * Pure gate predicate for the arbiter / deliberator dispatch decision.
 *
 * V2 (--use-verdict-v2, per ADR 021 §Update 2026-05-12):
 *   Fires whenever !isMockMode. effectiveReviewOnly does NOT block the V2
 *   gate — the deliberator fires in review-only mode (single-round aggregate
 *   is sufficient deliberation input) and in any autofix round. loopDecisionAction
 *   is ignored for V2 (the deliberator fires per-round regardless of loop state).
 *
 * V1 (default, ADR 005 semantics preserved):
 *   Only fires when !isMockMode && !effectiveReviewOnly &&
 *   loopDecisionAction === "arbiter_eligible". V1 semantics are unchanged.
 *
 * Exported for unit-test coverage of the gate predicate without requiring a
 * full integration run.
 */
export function computeArbiterGate(opts: {
  isMockMode: boolean;
  effectiveReviewOnly: boolean;
  useVerdictV2: boolean;
  loopDecisionAction: string;
}): boolean {
  const { isMockMode, effectiveReviewOnly, useVerdictV2, loopDecisionAction } = opts;
  if (isMockMode) return false;
  if (useVerdictV2) return true; // ADR 021 §Update 2026-05-12(a): decoupled from effectiveReviewOnly
  // V1 path: unchanged — only fires on arbiter_eligible (ADR 005).
  if (effectiveReviewOnly) return false;
  return loopDecisionAction === "arbiter_eligible";
}

/**
 * Options for the per-round deliberator helper (see runPerRoundDeliberator).
 */
export interface PerRoundDeliberatorOpts {
  /** Current round number (1-based). Used for the verdicts/round-N.json artifact path. */
  round: number;
  /** Run-level output directory (contains all round artifacts). */
  runDir: string;
  /** Prompts directory (prompts/arbiter-v1.0.md, prompts/arbiter-v2.0.md). */
  promptDir: string;
  /** Current round's annotated clusters (input to deliberation). */
  clusters: AggregatedCluster[];
  /** Path to the most recent fix diff (optional — absent on review-only / round-1-clean). */
  lastFixDiffPath?: string;
  /** Path to the original input PR diff (always present). */
  inputDiffPath: string;
  /** Whether the gate is open for this round (from computeArbiterGate). */
  arbiterGateOpen: boolean;
  /** When true, dispatch V2 deliberator; when false, dispatch V1 arbiter. */
  useVerdictV2: boolean;
  /**
   * Mock fixture path for the arbiter response (V1 or V2 shape JSON).
   * When set, the arbiter skips the real claude subprocess call.
   * Only for testing — main() passes undefined; CLI has no --mock-arbiter flag.
   */
  mockArbiterFixturePath?: string;
}

/**
 * Per-round deliberator dispatch — fires after each round's aggregate in the
 * review→fix loop per ADR 021 §Update 2026-05-12(b).
 *
 * Responsibilities:
 *   1. Guard on arbiterGateOpen (returns undefined if closed — no LLM cost).
 *   2. Build round history from the run directory.
 *   3. Call runArbiter (V1 or V2 per useVerdictV2).
 *   4. Write the per-round verdict artifact to runs/<id>/verdicts/round-N.json
 *      (ADR 017 audit-trail primitive).
 *   5. Return the verdict for the caller to track (main() accumulates into
 *      arbiterVerdict — sticky-comment uses the LATEST round's verdict).
 *
 * Exported for unit-test coverage. main() is the only production caller.
 */
export async function runPerRoundDeliberator(
  opts: PerRoundDeliberatorOpts,
): Promise<AnyVerdict | undefined> {
  const {
    round,
    runDir,
    promptDir,
    clusters,
    lastFixDiffPath,
    inputDiffPath,
    arbiterGateOpen,
    useVerdictV2,
    mockArbiterFixturePath,
  } = opts;

  if (!arbiterGateOpen) return undefined;

  try {
    const roundHistory =
      (await buildRoundHistory(runDir, round)) ?? {
        current_round: round,
        prior_rounds: [],
        anti_pingpong_directive: "",
      };

    // V1: fix-diff required (falls back to inputDiffPath if no fix ran — round-1
    // converged case). V2: fix-diff optional (cross-repo / clean-r1 / review-only).
    const fixDiffPath = useVerdictV2 ? lastFixDiffPath : (lastFixDiffPath ?? inputDiffPath);

    const verdict = await runArbiter({
      clusters,
      roundHistory,
      fixDiffPath,
      inputDiffPath,
      runDir,
      promptDir,
      useV2: useVerdictV2,
      mockFixturePath: mockArbiterFixturePath,
    });

    console.log(
      `  ${useVerdictV2 ? "deliberator" : "arbiter"} round ${round}: ${verdict.verdict} ` +
        `(confidence=${verdict.confidence.toFixed(2)}, ` +
        `adjustment=${verdict.adjustment.toFixed(1)})`,
    );

    // ── Write per-round verdict artifact (ADR 017 audit-trail primitive) ──
    // Path: runs/<run-id>/verdicts/round-N.json
    const verdictsDir = join(runDir, "verdicts");
    await mkdir(verdictsDir, { recursive: true });
    await writeFile(
      join(verdictsDir, `round-${round}.json`),
      JSON.stringify(verdict, null, 2),
      "utf-8",
    );

    return verdict;
  } catch (err) {
    console.warn(
      `  ${useVerdictV2 ? "deliberator" : "arbiter"} round ${round} failed: ` +
        `${(err as Error).message} — proceeding without verdict`,
    );
    return undefined;
  }
}

export function applyPriorRoundPatchMetadata(
  clusters: readonly AggregatedCluster[],
  priorClusters: readonly AggregatedCluster[] | undefined,
): AggregatedCluster[] {
  if (!priorClusters) return clusters as AggregatedCluster[];

  const priorByHash = new Map(priorClusters.map((c) => [c.content_hash, c]));
  return clusters.map((cluster) => {
    const prior = priorByHash.get(cluster.content_hash);
    if (!prior) {
      // New finding/regression in this round. It was not a target of the prior
      // fix, so do not let patch_applied=false defaults trigger force-continue.
      // The true sentinel here means "not blocked by the prior fix attempt".
      return {
        ...cluster,
        patch_applied: true,
        affected_code_changed: true,
        prior_round_cluster_id: null,
      };
    }
    return {
      ...cluster,
      patch_applied: prior.patch_applied,
      affected_code_changed: prior.affected_code_changed,
      prior_round_cluster_id: prior.cluster_id,
    };
  });
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv);
  const here = dirname(fileURLToPath(import.meta.url));
  const promptDir = isAbsolute(here) ? join(here, "prompts") : resolve("prompts");
  const repoRoot = process.cwd();
  const maxRounds = args.maxRounds;

  // Verdict V2 arbiter prompt version overrides PROMPT_VERSIONS.arbiter when
  // --use-verdict-v2 is set (per ADR 021). All other prompts (review/consolidate/fix)
  // are V1 unchanged.
  const promptVersionsForRun = {
    ...PROMPT_VERSIONS,
    arbiter: args.useVerdictV2 ? "arbiter-v2.0" : PROMPT_VERSIONS.arbiter,
  };

  // ── Resolve --pr → prUrl (init-spec §7 phase 1b) ──
  // Mutual exclusion with --pr-url was enforced at parse time; synthesize here so
  // a single `resolvedPrUrl` covers both code paths downstream.
  let resolvedPrUrl: string | undefined = args.prUrl;
  if (args.prNumber !== undefined) {
    resolvedPrUrl = await synthesizePrUrl(args.prNumber);
    console.log(`  pr-url synthesized from --pr ${args.prNumber}: ${resolvedPrUrl}`);
  }

  // ── Tone resolution (CLI > TOML [review] section > default narrative) ────────
  // Uses Bun.TOML.parse (built-in) — no external dep needed for root project.
  // Missing file → empty config (silently). Parse error → warn + empty config.
  // Resolved early (before preset load) so the log line appears upfront and
  // tone is available throughout main().
  let tomlConfig: { review?: { tone?: string; tone_intensity?: string } } = {};
  try {
    if (existsSync("./konsensu.config.toml")) {
      tomlConfig = Bun.TOML.parse(readFileSync("./konsensu.config.toml", "utf-8")) as typeof tomlConfig;
    }
  } catch (err) {
    console.warn(`[tone] config load failed: ${(err as Error).message} — falling back to default`);
    tomlConfig = {};
  }

  // Validator throws on bad CLI / TOML values; treat as soft-fail so a misconfigured
  // konsensu.config.toml or stray flag doesn't abort the whole run. Caveman PR #108
  // review caught the unhandled-throw path.
  let toneContext: ToneContext;
  try {
    toneContext = resolveTone(
      { tone: args.tone, toneIntensity: args.toneIntensity },
      tomlConfig,
    );
  } catch (err) {
    console.warn(`[tone] resolve failed: ${(err as Error).message} — falling back to default`);
    toneContext = DEFAULT_TONE_CONTEXT;
  }
  console.log(`[tone] resolved: ${toneContext.tone} (${toneContext.intensity}) from ${toneContext.source}`);

  // ── Resolve preset (Phase 1) ──
  // --preset overrides getActivePreset() for CI determinism. The override is
  // applied by passing a config path stamped with the override into the resolver.
  // Validation of the preset name lives downstream (resolveActivePreset throws on
  // unknown names) — per spec §7 phase 1b: "let downstream code error if invalid".
  const preset = await (async () => {
    if (args.presetOverride === undefined) return getActivePreset();
    // Re-resolve from the same source config but force the active preset name.
    // Downstream `resolveActivePreset` throws on unknown names — spec §7 phase 1b
    // explicitly defers validation: "let downstream code error if invalid".
    const { config, path } = await loadLineagesConfig();
    const overridden = resolveActivePreset({ ...config, active: args.presetOverride }, path);
    console.log(`  preset overridden via --preset: ${args.presetOverride}`);
    return overridden;
  })();
  const providers = await expandOpenRouterAutoFreeProviders(preset.providers);
  const quorumMin = args.quorumMin ?? preset.quorum_min_count;
  const isMockMode = !!args.mockFixturePath;
  const isReplayMode = !!args.replayRunId;
  // Effective review-only mode: explicit --review-only OR (default) when
  // --enable-autofix is absent. The two flags are mutually exclusive (enforced
  // at parse time). Per spec §4 LOOP_MODE_FLAGS table: empty placeholder means
  // review-only; --enable-autofix opts into the consolidate/fix/arbiter loop.
  const effectiveReviewOnly = args.reviewOnly || !args.enableAutofix;

  // ── Run setup ──
  const runId = randomUUID();
  const runDir = join(args.outDir, runId);
  await mkdir(runDir, { recursive: true });

  const diffSha = await sha256OfFile(args.diffPath);
  const runDiffPath = join(runDir, "input-diff.patch");
  await copyFile(args.diffPath, runDiffPath);

  // Write tone-resolved.json artifact (review-tone v1 spec §5.4).
  writeToneArtifact(runDir, toneContext);

  // ── Worktree GC + pause handler (real-mode only) ──
  if (!isMockMode) {
    await gcWorktrees();
  }

  // ── Modality routing (spec 2026-05-12-modality-routing-design.md §5.3) ──
  // Router always runs; effectiveModality uses the flag when present.
  // Both picks are recorded in telemetry (ADR 018: diagnostic capture even
  // when the router is overridden by the caller).
  //
  // Runs before metadata is written so prompts_used.review names the prompt
  // that actually dispatches, not a modality-blind constant.
  const changedFiles = await (async (): Promise<string[]> => {
    try {
      const diffText = await readFile(args.diffPath, "utf-8");
      // Extract file paths from unified diff headers ("--- a/..." and "+++ b/...").
      const paths = new Set<string>();
      for (const line of diffText.split("\n")) {
        if (line.startsWith("--- a/") || line.startsWith("+++ b/")) {
          const p = line.replace(/^[+-]{3} [ab]\//, "").trim();
          if (p && p !== "/dev/null") paths.add(p);
        }
      }
      return [...paths];
    } catch {
      // Diff unreadable (e.g., mock mode with non-existent path) — router
      // defaults to code-review on empty input per spec §6.1.
      return [];
    }
  })();

  const routerResult = routeModality(changedFiles);
  const effectiveModality: Modality = args.modality ?? routerResult.modality;
  const reviewPromptFile = `review-${effectiveModality.replace("-review", "")}-v1.0.md`;
  const reviewPromptVersion = reviewPromptFile.replace(/\.md$/, "");

  // Initial metadata so the pause handler has something to mutate.
  const baseMetadata: RunMetadata = {
    run_id: runId,
    pr_url: isRealGithubPrUrl(resolvedPrUrl) ? resolvedPrUrl : `file://${args.diffPath}`,
    pr_diff_sha256: diffSha,
    pr_diff_path: runDiffPath,
    preset_used: preset.preset_name,
    prompts_used: { ...promptVersionsForRun, review: reviewPromptVersion },
    providers: [],
    mock_mode: isMockMode,
    started_at: new Date().toISOString(),
    konsensu_version: KONSENSU_VERSION,
  };
  await writeMetadata(runDir, baseMetadata);
  installPauseHandler(runDir, runId);

  // ── Console header ──
  console.log(`konsensu run ${runId}`);
  console.log(`  preset:     ${preset.preset_name} (${providers.length} providers)`);
  console.log(`  quorum_min: ${quorumMin}`);
  console.log(`  max_rounds: ${maxRounds}${maxRounds !== DEFAULT_MAX_ROUNDS ? " (overridden via --max-rounds)" : " (ADR 005 default)"}`);
  console.log(`  diff:       ${args.diffPath}`);
  console.log(`  diff sha:   ${diffSha.slice(7, 23)}…`);
  console.log(`  out:        ${runDir}`);
  if (isMockMode) {
    console.log(`  mock:       ${args.mockFixturePath} (single-round, skip consolidate/fix/arbiter)`);
  }
  if (isReplayMode) {
    console.log(`  replay:     ${args.replayRunId}`);
  }
  if (effectiveReviewOnly) {
    const why = args.reviewOnly ? "via --review-only" : "default (no --enable-autofix)";
    console.log(`  mode:       review-only — skip consolidate/fix/arbiter (${why})`);
  } else {
    console.log(`  mode:       autofix loop (--enable-autofix, max ${maxRounds} rounds)`);
  }
  if (isRealGithubPrUrl(resolvedPrUrl)) {
    console.log(`  pr-url:     ${resolvedPrUrl}`);
  }

  // ── Step 0: Fleet preflight ──
  // Skip in replay mode (no live providers needed) and in --mock mode
  // (hermetic test runs use canned fixtures, not real LLM calls).
  //
  // totalActiveLineages: cascaded to sticky-comment for the "(N/M lineages)"
  // rendering. On the preflight path, M = distinct lineages among surviving
  // providers. On the bypass paths (skip/replay/mock), M = distinct lineages
  // among configured providers (slightly overstates if any silently failed
  // mid-run — acceptable for off-default modes; see spec §5.1.1).
  let totalActiveLineages: number;
  if (!args.skipPreflight && !isReplayMode && !args.mockFixturePath) {
    const preflight = await preflightFleet(providers, promptDir);
    const preflightArtifactPath = join(runDir, "preflight.json");
    await writeFile(preflightArtifactPath, JSON.stringify(preflight, null, 2), "utf-8");
    if (!preflight.passed) {
      console.error("[preflight] fleet not ready:", preflight.reason);
      console.error("[preflight] missing:", preflight.quorum_check.missing_lineages);
      console.error(
        "[preflight] excluded:",
        preflight.excluded_providers.map((e) => `${e.provider}: ${e.reason}`).join(", "),
      );
      process.exit(1);
    }
    console.log(
      `[preflight] fleet ready: ${preflight.surviving_providers.length}/${providers.length} providers passed`,
    );
    if (preflight.excluded_providers.length > 0) {
      console.warn(`[preflight] excluded: ${preflight.excluded_providers.length} providers`);
    }
    // L1 self-heal: emit proposal artifact for each excluded provider
    if (preflight.excluded_providers.length > 0) {
      for (const exc of preflight.excluded_providers) {
        try {
          const path = await writeProposalArtifact(
            join(repoRoot, ".konsensu", "proposals", runId),
            runId,
            exc.provider,
            exc.reason,
          );
          console.log(`[self-heal] proposal written: ${path}`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`[self-heal] skipping proposal for ${exc.provider}: ${msg}`);
        }
      }
    }
    // Continue with survivors only
    providers.splice(0, providers.length, ...preflight.surviving_providers);
    totalActiveLineages = new Set(
      preflight.surviving_providers
        .map((p) => getLineage(p))
        .filter((l): l is string => l !== null),
    ).size;
  } else {
    if (args.skipPreflight) {
      console.warn("[preflight] skipped via --skip-preflight flag");
    }
    totalActiveLineages = new Set(
      providers
        .map((p) => getLineage(p))
        .filter((l): l is string => l !== null),
    ).size;
  }

  // ── Build mock fixtures map (same fixture for all providers in --mock mode) ──
  const mockFixtures = args.mockFixturePath
    ? new Map(providers.map((p) => [p, args.mockFixturePath!] as const))
    : undefined;

  console.log(
    `  modality: ${effectiveModality}${args.modality ? " (flag override)" : " (auto-routed)"}` +
    ` — prompt: ${reviewPromptFile}` +
    ` — vector: code=${routerResult.matchVector["code-review"]}` +
    ` spec=${routerResult.matchVector["spec-review"]}` +
    ` research=${routerResult.matchVector["research-review"]}`,
  );

  // Write modality.json telemetry artifact (spec §5.4, ADR 018).
  await writeFile(
    join(runDir, "modality.json"),
    JSON.stringify(
      {
        modality_version: "v1",
        effective_modality: effectiveModality,
        router_modality: routerResult.modality,
        flag_modality: args.modality ?? null,
        match_vector: routerResult.matchVector,
        tiebreak_applied: routerResult.tiebreakApplied,
        changed_files_count: changedFiles.length,
        prompt_path: `prompts/${reviewPromptFile}`,
      },
      null,
      2,
    ),
    "utf-8",
  );

  // ── Loop state ──
  const priorRoundScores: Array<{ round: number; score: number; p0p1Count: number }> = [];
  let lastOutcome: RoundOutcome | undefined;
  let lastFixDiffPath: string | undefined;
  let allProviderInvocations: ProviderInvocation[] = [];
  // arbiterVerdict accumulates across rounds — sticky-comment uses the LATEST
  // round's verdict. Declared here so post-loop UX can reference it without a
  // separate post-loop arbiter block. (ADR 021 §Update 2026-05-12 per-round firing.)
  let arbiterVerdict: AnyVerdict | undefined;

  // ── Multi-round loop ──
  for (let round = 1; round <= maxRounds; round++) {
    const roundDir = join(runDir, `round-${round}`);
    const reviewDir = join(roundDir, "review");
    await mkdir(reviewDir, { recursive: true });

    console.log("");
    console.log(`── round ${round} of ${maxRounds} ──`);

    // ── REVIEW PHASE ──
    let allFindings: Finding[];
    let providerInvocations: ProviderInvocation[];
    let degraded = false;
    let missingProviders: ProviderEntry[] = [];

    const t0 = Date.now();
    try {
      if (isReplayMode) {
        const replay = await replayProviders({
          replayRunId: args.replayRunId!,
          runsDir: args.outDir,
          round,
          currentVersion: KONSENSU_VERSION,
          currentPrompts: { ...promptVersionsForRun, review: reviewPromptVersion },
        });
        allFindings = replay.findings;
        providerInvocations = replay.providerInvocations;
        for (const w of replay.warnings) console.warn(`  [replay] ${w}`);
      } else {
        const result = await parallelDispatch({
          providers,
          diffPath: args.diffPath,
          promptDir,
          runId,
          round,
          promptVersion: reviewPromptVersion,
          reviewPromptFile,
          quorumMin,
          quorumMinLineages: preset.quorum_min_lineages,
          mockFixtures,
        });
        allFindings = result.findings;
        providerInvocations = result.providerInvocations;
        degraded = result.degraded;
        missingProviders = result.missingProviders;

        for (const inv of result.providerInvocations) {
          const count = allFindings.filter((f) => f.provider === inv.provider).length;
          const status = inv.status === "succeeded" ? `${count} findings` : `FAILED (${inv.status})`;
          console.log(`  [${inv.provider}]: ${status}`);
        }
        if (degraded) {
          console.log(`  WARNING: degraded — missing: ${missingProviders.join(", ")}`);
        }
      }
    } catch (err) {
      if (!(err instanceof QuorumError)) throw err;

      // Quorum not met: write partial metadata and exit non-zero (preserved from Phase 3).
      console.error(
        `\n  QUORUM NOT MET: ${err.successCount}/${err.quorumMin} providers succeeded.\n` +
          `  Lineages: ${err.lineageCount}/${err.lineageMin} distinct lineages succeeded.\n` +
          `  Failed: ${err.missingProviders.join(", ")}\n` +
          `  Partial artifacts NOT written (quorum gate requires ${err.quorumMin}).`,
      );
      const metadata: RunMetadata = {
        ...baseMetadata,
        providers: err.providerInvocations,
        paused_reason: "quorum_not_met",
      };
      await writeMetadata(runDir, metadata);
      process.exit(1);
    }

    allProviderInvocations = providerInvocations;
    const dispatchMs = Date.now() - t0;
    const succeededCount = providerInvocations.filter((i) => i.status === "succeeded").length;
    console.log(
      `  total dispatch: ${dispatchMs}ms, ${allFindings.length} raw findings across ${succeededCount} providers`,
    );

    // ── Per-provider review files ──
    const byProvider = groupByProvider(allFindings);
    for (const [provider, pfindings] of byProvider) {
      const safeProvider = provider.replace(":", "_");
      await writeFile(join(reviewDir, `${safeProvider}.jsonl`), toJsonl(pfindings), "utf-8");
    }

    // ── Normalize + aggregate ──
    const normalizedFindings = applyVendorOffsets(allFindings);
    const clusters = applyPriorRoundPatchMetadata(
      aggregateFindings(normalizedFindings, round),
      round === 1 ? undefined : lastOutcome?.clusters,
    );

    // ── Convergence-as-signal annotation ──
    // Attaches a `convergence_strength` band derived from `distinct_lineages`
    // to each cluster. Severity is NOT mutated; the arbiter weighs the band
    // alongside reasoning. Replaces the deleted convergence-downgrade rule
    // (PR #34) per the 2026-05-12 convergence-as-signal spec.
    const annotatedClusters = annotateConvergenceMetadata(clusters);

    // ── Observability: log convergence-strength distribution (per ADR 018 —
    //    diagnostics-as-IP, structural state must be auditable). The
    //    aggregate cluster count is unchanged by annotation; this log
    //    surfaces the band distribution that the arbiter will weigh. ──
    {
      const high = annotatedClusters.filter((c) => c.convergence_strength === "high").length;
      const medium = annotatedClusters.filter((c) => c.convergence_strength === "medium").length;
      const low = annotatedClusters.filter((c) => c.convergence_strength === "low").length;
      console.log(
        `  convergence: ${high} high / ${medium} medium / ${low} low strength clusters`,
      );
    }

    // ── Score (with prior-round delta context) ──
    const priorRoundScore =
      round === 1 ? null : (lastOutcome?.score.base_score.subtotal ?? null);
    const score = computeScore(
      annotatedClusters,
      round,
      preset.merge_threshold,
      preset.plateau_delta,
      maxRounds,
      priorRoundScore,
    );

    await writeFile(join(roundDir, "aggregated.jsonl"), toJsonl(annotatedClusters), "utf-8");
    await writeFile(join(roundDir, "score.json"), JSON.stringify(score, null, 2), "utf-8");

    const p0p1 = score.decision_inputs.unresolved_p0_p1_count;
    console.log(
      `  clusters: ${annotatedClusters.length} (from ${allFindings.length} raw)  ` +
        `score: ${score.base_score.subtotal}  P0+P1: ${p0p1}`,
    );

    // ── Loop decision ──
    const loopDecision = evaluateLoop(score, annotatedClusters);
    console.log(`  loop decision: ${loopDecision.action} (${loopDecision.reason})`);

    let updatedClusters: AggregatedCluster[] = annotatedClusters as AggregatedCluster[];

    lastOutcome = {
      clusters: updatedClusters,
      score,
      loopDecision,
      providerInvocations,
      degraded,
      missingProviders,
    };

    // ── PER-ROUND DELIBERATOR (ADR 021 §Update 2026-05-12) ──
    // Fires after each round's aggregate + annotate, before the fix step.
    // Gate handles isMockMode suppression; effectiveReviewOnly is decoupled from V2.
    // In review-only mode this fires once (the single round), then the break below
    // exits the loop — semantically equivalent to "once at the final round."
    // In autofix mode this fires per-round; arbiterVerdict accumulates and sticky-
    // comment always uses the LATEST round's verdict. Loop decision is unchanged:
    // the deliberator does NOT short-circuit the loop (ADR 005 §3-round cap preserved).
    //
    // Pre-fix snapshot caveat: in autofix continue-rounds (action === "continue"),
    // this runs BEFORE the consolidate+fix block below, so runs/<id>/verdicts/round-N.json
    // for N < final-round describes the unpatched state and is superseded by round N+1's
    // verdict. Halt/arbiter-eligible/final rounds have no subsequent fix, so their verdict
    // is terminal. Sticky-comment consumers reading arbiterVerdict get the latest.
    {
      const perRoundGate = computeArbiterGate({
        isMockMode,
        effectiveReviewOnly,
        useVerdictV2: args.useVerdictV2,
        loopDecisionAction: loopDecision.action,
      });
      const perRoundVerdict = await runPerRoundDeliberator({
        round,
        runDir,
        promptDir,
        clusters: updatedClusters,
        lastFixDiffPath,
        inputDiffPath: runDiffPath,
        arbiterGateOpen: perRoundGate,
        useVerdictV2: args.useVerdictV2,
        // mockArbiterFixturePath not available from CLI args — undefined for production
      });
      if (perRoundVerdict !== undefined) {
        arbiterVerdict = perRoundVerdict;
      }
    }

    if (effectiveReviewOnly) {
      lastOutcome = {
        ...lastOutcome,
        loopDecision: { ...loopDecision, action: "halt", reason: "review_only" },
      };
      priorRoundScores.push({ round, score: score.base_score.subtotal, p0p1Count: p0p1 });
      break;
    }

    // Mock mode: stop after round 1 — preserves Phase 3 backward-compat for
    // smoke tests. Real consolidate/fix/arbiter require live LLM calls.
    if (isMockMode) {
      priorRoundScores.push({ round, score: score.base_score.subtotal, p0p1Count: p0p1 });
      break;
    }

    // Halt or arbiter-eligible → exit loop, post-loop block handles UX.
    if (loopDecision.action !== "continue") {
      priorRoundScores.push({ round, score: score.base_score.subtotal, p0p1Count: p0p1 });
      break;
    }

    // Final round guard: evaluateLoop should already have flipped to halt at
    // round === maxRounds, but be defensive.
    if (round === maxRounds) {
      priorRoundScores.push({ round, score: score.base_score.subtotal, p0p1Count: p0p1 });
      break;
    }

    // ── CONSOLIDATE + FIX ──
    try {
      const roundHistory = (await buildRoundHistory(runDir, round)) ?? undefined;

      const fixPlan = await consolidate({
        clusters: updatedClusters,
        round,
        roundDir,
        promptDir,
        roundHistory,
      });

      const fixResult = await fix({
        fixPlan,
        clusters: updatedClusters,
        round,
        runDir,
        repoRoot,
        diffPath: args.diffPath,
        promptDir,
        roundHistory,
      });

      updatedClusters = fixResult.clusters;
      lastFixDiffPath = fixResult.patchPath;

      // Re-write aggregated.jsonl with patch_applied stamps from fix step.
      await writeFile(join(roundDir, "aggregated.jsonl"), toJsonl(updatedClusters), "utf-8");

      console.log(
        `  fix: patch_applied=${fixResult.patchApplied}` +
          (fixResult.verifyResult
            ? ` verify=${fixResult.verifyResult.success ? "pass" : "fail"}`
            : ""),
      );

      lastOutcome = { ...lastOutcome, clusters: updatedClusters };
    } catch (err) {
      // consolidate/fix failure must not abort the whole run — surface as
      // patch_applied=false (loop's force-continue rule will pick it up).
      console.warn(`  consolidate/fix failed: ${(err as Error).message} — marking patch_applied=false`);
      updatedClusters = updatedClusters.map((c) => ({ ...c, patch_applied: false }));
      await writeFile(join(roundDir, "aggregated.jsonl"), toJsonl(updatedClusters), "utf-8");
      lastOutcome = { ...lastOutcome, clusters: updatedClusters };
    }

    priorRoundScores.push({ round, score: score.base_score.subtotal, p0p1Count: p0p1 });
  }

  if (!lastOutcome) {
    // Defensive: should never happen — loop runs at least once.
    throw new Error("konsensu: loop produced no outcome");
  }

  const finalRound = lastOutcome.score.round;

  // ── ARBITER / DELIBERATOR — per-round (ADR 021 §Update 2026-05-12) ──
  // arbiterVerdict is populated by runPerRoundDeliberator() inside the loop above.
  // Each round writes verdicts/round-N.json (ADR 017 audit-trail primitive).
  // The variable declared before the loop accumulates across rounds; by this point
  // it holds the LATEST round's verdict — which is what the sticky-comment renderer
  // consumes. No additional arbiter call is needed here.
  //
  // Legacy note: prior to ADR 021 §Update 2026-05-12, this block contained the
  // single post-loop runArbiter() call. That call is now folded into the loop body
  // via runPerRoundDeliberator(). The arbiterVerdict variable name is preserved so
  // downstream consumers (buildStickyComment, buildFinalState) require no changes.

  // ── Build sticky-comment markdown (always — used for final-state archive) ──
  const haltReason: HaltReason | undefined =
    lastOutcome.loopDecision.action === "halt"
      ? (lastOutcome.loopDecision.reason as HaltReason)
      : undefined;

  // priorRoundScores currently includes the final round; sticky-comment expects
  // only PRIOR rounds (final round rendered separately). Drop the last entry.
  const stickyPriorRounds = priorRoundScores.slice(0, -1);

  const stickyMd = buildStickyComment({
    prUrl: isRealGithubPrUrl(resolvedPrUrl) ? resolvedPrUrl : `file://${args.diffPath}`,
    round: finalRound,
    maxRounds,
    score: lastOutcome.score,
    clusters: lastOutcome.clusters,
    haltReason,
    verdict: arbiterVerdict,
    priorRoundScores: stickyPriorRounds,
    runDir,
    runId,
    totalActiveLineages,
    dryRun: !isRealGithubPrUrl(resolvedPrUrl),
    tone: toneContext,
  });

  // ── Final state ──
  const finalState = await buildFinalState({
    loopDecision: {
      action: lastOutcome.loopDecision.action,
      reason: lastOutcome.loopDecision.reason,
    },
    arbiterVerdict,
    clusters: lastOutcome.clusters,
    score: lastOutcome.score,
    degraded: lastOutcome.degraded,
    missingProviders: lastOutcome.missingProviders.map(String),
    runDir,
    stickyCommentMd: stickyMd,
  });

  // ── Final metadata ──
  const finalMetadata: RunMetadata = {
    ...baseMetadata,
    providers: allProviderInvocations,
  };
  await writeMetadata(runDir, finalMetadata);

  // ── Escalation UX (real GitHub PR URL only) ──
  if (isRealGithubPrUrl(resolvedPrUrl)) {
    try {
      await postStickyComment({
        prUrl: resolvedPrUrl,
        round: finalRound,
        maxRounds,
        score: lastOutcome.score,
        clusters: lastOutcome.clusters,
        haltReason,
        verdict: arbiterVerdict,
        priorRoundScores: stickyPriorRounds,
        runDir,
        runId,
        totalActiveLineages,
        dryRun: false,
        tone: toneContext,
      });
    } catch (err) {
      console.warn(`  sticky comment failed: ${(err as Error).message}`);
    }
    try {
      await applyLabel(resolvedPrUrl, finalState.label_to_apply as KonsensuLabel);
    } catch (err) {
      console.warn(`  label apply failed: ${(err as Error).message}`);
    }
  }

  // ── Summary ──
  console.log("");
  console.log(`  final state:  ${finalState.decision}`);
  console.log(`  final score:  ${finalState.final_score} / 100`);
  console.log(`  rounds:       ${finalRound} of ${maxRounds}`);
  if (lastOutcome.degraded) {
    console.log(`  degraded:     yes — missing: ${lastOutcome.missingProviders.join(", ")}`);
  }
  console.log(`  artifacts  → ${runDir}`);

  // ── Final Telemetry ──
  try {
    await recordSpan(runId, {
      trace_id: runId,
      span_id: randomUUID().slice(0, 8),
      name: "run-total",
      start_time: baseMetadata.started_at,
      end_time: new Date().toISOString(),
      attributes: {
        "gen_ai.request.model": "konsensu-orchestrator",
        "gen_ai.usage.input_tokens": 0,
        "gen_ai.usage.output_tokens": 0,
        "gen_ai.response.finish_reason": finalState.decision,
        "konsensu.run.id": runId,
        "konsensu.round.number": finalRound,
        "konsensu.reviewer.lineage": "orchestrator",
        "konsensu.reviewer.region": "western",
        "konsensu.findings.count": lastOutcome.clusters.length,
        "konsensu.findings.is_holistic_count": lastOutcome.clusters.filter(c => c.is_holistic).length,
        "konsensu.tokens_estimated": false,
        "konsensu.tone": toneContext.tone,
        "konsensu.tone_intensity": toneContext.intensity,
      }
    });
  } catch (err) {
    console.warn(`[telemetry] run-total span failed: ${(err as Error).message}`);
  }
}

if (import.meta.main) {
  main().catch((err: Error) => {
    console.error(`konsensu: ${err.message}`);
    process.exit(1);
  });
}
