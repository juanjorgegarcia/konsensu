/**
 * Arbiter / Deliberator — top-level verdict step.
 *
 * V1 (legacy ArbiterVerdict, prompt_version "arbiter-v1.0"):
 *   Final quality gate. Runs Claude Opus 4.7 with the patched diff +
 *   round history + final clusters and gets back a JSON verdict. Only
 *   invoked when zero P0/P1 clusters remain (ADR 005 binary gate).
 *
 * V2 (VerdictV2, prompt_version "arbiter-v2.0", per ADR 021):
 *   Per-round deliberator. Fires at the END of the final round of any
 *   run (convergence, halt, or round-N cap), gated only by
 *   `!isMockMode && !args.reviewOnly`. The `arbiter_eligible` gate is
 *   removed. `fixDiffPath` becomes OPTIONAL — absent on cross-repo /
 *   --review-only / round-1-clean cases.
 *
 * Caller selects V1 vs V2 via `opts.useV2`. Both write to the same
 * `runs/<id>/arbiter-verdict.json` path; downstream consumers
 * discriminate via the `prompt_version` field on the result.
 *
 * Per ADR 009 we dispatch the CLI directly (not via orchestrate.sh probe-single).
 * Adjustment formula per spec §2.5: confidence * 20 * sign(verdict), clamped to
 * [-20, 20].
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getCleanEnv } from "./env.ts";

import type {
  AggregatedCluster,
  AnyVerdict,
  ArbiterVerdict,
  RoundHistory,
  VerdictV2,
  VerdictV2Decision,
} from "./types.ts";

const MODEL_ID = "claude-opus-4-7";
const PROMPT_VERSION_V1 = "arbiter-v1.0";
const PROMPT_VERSION_V2 = "arbiter-v2.0";
const DEFAULT_TIMEOUT_MS = 180_000;
const MAX_ADJUSTMENT = 20;

export interface ArbiterOpts {
  clusters: AggregatedCluster[];
  roundHistory: RoundHistory;
  /**
   * Path to the most-recent fix patch.
   * - V1: REQUIRED — V1 verifies the patched state.
   * - V2: OPTIONAL — absent on cross-repo / --review-only / round-1-clean cases;
   *   the V2 prompt handles absence by deliberating on the input diff alone.
   */
  fixDiffPath?: string;
  /**
   * Path to the input PR diff (the diff being reviewed). V2-only: always
   * present for V2 callers per redesign spec §3.1; provides the deliberator
   * the diff context when no fix patch ran. Ignored by V1 (V1 only consumes
   * the fix patch).
   */
  inputDiffPath?: string;
  runDir: string;
  promptDir: string;
  mockFixturePath?: string;
  timeoutMs?: number;
  /** When true, use Verdict V2 (per ADR 021). Default false (V1 behavior). */
  useV2?: boolean;
}

// ── Shared invocation + parse helpers ────────────────────────────────────────

async function invokeClaudeSubprocess(prompt: string, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController();
  const killTimer = setTimeout(() => ctrl.abort(), timeoutMs);

  const proc = Bun.spawn(["claude", "-p", "--model", MODEL_ID, "--print"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: getCleanEnv(),
    signal: ctrl.signal,
  });

  proc.stdin.write(prompt);
  await proc.stdin.end();

  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0) {
      throw new Error(`arbiter: claude exited ${code}: ${stderr.slice(0, 500)}`);
    }
    return stdout;
  } finally {
    clearTimeout(killTimer);
  }
}

function parseVerdictJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    const match = stdout.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // fall through
      }
    }
    throw new Error("arbiter: invalid JSON response: " + stdout.slice(0, 200));
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// ── V1 (legacy) — ArbiterVerdict ─────────────────────────────────────────────

async function buildArbiterV1Prompt(
  clusters: AggregatedCluster[],
  roundHistory: RoundHistory,
  fixDiffPath: string,
  promptDir: string,
): Promise<string> {
  const template = await readFile(join(promptDir, "arbiter-v1.0.md"), "utf-8");
  const fixDiff = await readFile(fixDiffPath, "utf-8");
  return template
    .replace("{{FIX_DIFF}}", fixDiff)
    .replace("{{ROUND_HISTORY_JSON}}", JSON.stringify(roundHistory, null, 2))
    .replace("{{CLUSTERS_JSON}}", JSON.stringify(clusters, null, 2));
}

function buildArbiterVerdictV1(raw: unknown): ArbiterVerdict {
  const r = raw as Partial<ArbiterVerdict>;

  if (r.verdict !== "approve" && r.verdict !== "decline") {
    throw new Error(`arbiter: invalid verdict value: ${String(r.verdict)}`);
  }

  let confidence = typeof r.confidence === "number" ? r.confidence : 0;
  if (confidence < 0 || confidence > 1) {
    console.warn(`arbiter: confidence ${confidence} out of [0,1], clamping`);
    confidence = clamp(confidence, 0, 1);
  }

  const sign = r.verdict === "approve" ? 1 : -1;
  const adjustment = clamp(confidence * MAX_ADJUSTMENT * sign, -MAX_ADJUSTMENT, MAX_ADJUSTMENT);

  return {
    verdict: r.verdict,
    confidence,
    reasoning: typeof r.reasoning === "string" ? r.reasoning : "",
    adjustment,
    flagged_concerns: Array.isArray(r.flagged_concerns) ? r.flagged_concerns : [],
    prompt_version: PROMPT_VERSION_V1,
  };
}

// ── V2 (per ADR 021) — VerdictV2 ─────────────────────────────────────────────

const V2_VALID_VERDICTS: ReadonlySet<VerdictV2Decision> = new Set([
  "merge",
  "merge_with_followup",
  "block_pending_fixes",
  "decline",
]);

const V2_POSITIVE_VERDICTS: ReadonlySet<VerdictV2Decision> = new Set([
  "merge",
  "merge_with_followup",
]);

async function buildDeliberatorV2Prompt(
  clusters: AggregatedCluster[],
  roundHistory: RoundHistory,
  inputDiffPath: string | undefined,
  fixDiffPath: string | undefined,
  promptDir: string,
): Promise<string> {
  const template = await readFile(join(promptDir, "arbiter-v2.0.md"), "utf-8");
  const inputDiff = inputDiffPath
    ? await readFile(inputDiffPath, "utf-8")
    : "(unavailable — caller did not provide input diff)";
  const fixDiff = fixDiffPath
    ? await readFile(fixDiffPath, "utf-8")
    : "(none — no fix patch applied; deliberate on the input diff alone)";
  return template
    .replace("{{INPUT_DIFF}}", inputDiff)
    .replace("{{FIX_DIFF}}", fixDiff)
    .replace("{{ROUND_HISTORY_JSON}}", JSON.stringify(roundHistory, null, 2))
    .replace("{{CLUSTERS_JSON}}", JSON.stringify(clusters, null, 2));
}

function buildVerdictV2(raw: unknown): VerdictV2 {
  const r = raw as Partial<VerdictV2>;

  if (!r.verdict || !V2_VALID_VERDICTS.has(r.verdict as VerdictV2Decision)) {
    throw new Error(`deliberator: invalid verdict value: ${String(r.verdict)}`);
  }
  const verdict = r.verdict as VerdictV2Decision;

  let confidence = typeof r.confidence === "number" ? r.confidence : 0;
  if (confidence < 0 || confidence > 1) {
    console.warn(`deliberator: confidence ${confidence} out of [0,1], clamping`);
    confidence = clamp(confidence, 0, 1);
  }

  const sign = V2_POSITIVE_VERDICTS.has(verdict) ? 1 : -1;
  const adjustment = clamp(confidence * MAX_ADJUSTMENT * sign, -MAX_ADJUSTMENT, MAX_ADJUSTMENT);

  return {
    verdict,
    confidence,
    reasoning: typeof r.reasoning === "string" ? r.reasoning : "",
    blocking_findings: Array.isArray(r.blocking_findings)
      ? r.blocking_findings.filter((s): s is string => typeof s === "string")
      : [],
    advisory_findings: Array.isArray(r.advisory_findings)
      ? r.advisory_findings.filter((s): s is string => typeof s === "string")
      : [],
    adjustment,
    prompt_version: PROMPT_VERSION_V2,
  };
}

// ── Public entry: dispatch V1 vs V2 ──────────────────────────────────────────

export async function runArbiter(opts: ArbiterOpts): Promise<AnyVerdict> {
  const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const verdict: AnyVerdict = opts.useV2
    ? await runV2(opts, timeout)
    : await runV1(opts, timeout);

  await writeFile(
    join(opts.runDir, "arbiter-verdict.json"),
    JSON.stringify(verdict, null, 2),
    "utf-8",
  );
  return verdict;
}

async function runV1(opts: ArbiterOpts, timeout: number): Promise<ArbiterVerdict> {
  if (opts.mockFixturePath) {
    const raw = JSON.parse(await readFile(opts.mockFixturePath, "utf-8"));
    return buildArbiterVerdictV1(raw);
  }
  if (!opts.fixDiffPath) {
    throw new Error("arbiter v1: fixDiffPath is required (use useV2:true for cross-repo/no-fix-loop cases)");
  }
  const prompt = await buildArbiterV1Prompt(
    opts.clusters,
    opts.roundHistory,
    opts.fixDiffPath,
    opts.promptDir,
  );
  const stdout = await invokeClaudeSubprocess(prompt, timeout);
  return buildArbiterVerdictV1(parseVerdictJson(stdout));
}

async function runV2(opts: ArbiterOpts, timeout: number): Promise<VerdictV2> {
  if (opts.mockFixturePath) {
    const raw = JSON.parse(await readFile(opts.mockFixturePath, "utf-8"));
    return buildVerdictV2(raw);
  }
  const prompt = await buildDeliberatorV2Prompt(
    opts.clusters,
    opts.roundHistory,
    opts.inputDiffPath,
    opts.fixDiffPath,
    opts.promptDir,
  );
  const stdout = await invokeClaudeSubprocess(prompt, timeout);
  return buildVerdictV2(parseVerdictJson(stdout));
}
