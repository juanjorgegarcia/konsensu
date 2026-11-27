/**
 * Fix step — feeds consolidated fix plan + original diff to Claude Sonnet,
 * gets back a unified-diff patch, applies it on a `konsensu/round-N-fix`
 * branch, and oracle-verifies via verify-fix. Per ADR 009 we dispatch the
 * CLI directly (not via orchestrate.sh probe-single).
 *
 * Spec §4.4 best-effort apply: a failed `git apply` does NOT abort the run;
 * it surfaces as patch_applied=false on every cluster so the caller can
 * record the round and decide on retry.
 *
 * Spec §2.6 KEY-3 anti-anchoring is enforced by prompts/fix-v1.0.md;
 * this module just performs template injection.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

import type { AggregatedCluster, RoundHistory, VerificationClass } from "./types.ts";
import { verifyFix, type VerifyResult } from "./verify-fix.ts";
import { getCleanEnv } from "./env.ts";

const MODEL_ID = "claude-sonnet-4-6";
// 120 s was too short: the fix prompt includes fix plan + original diff,
// which can push well past 20 k tokens. Match consolidate's 5-min budget.
const DEFAULT_TIMEOUT_MS = 300_000;

export interface FixOpts {
  fixPlan: string;
  clusters: AggregatedCluster[];
  round: number;
  runDir: string;
  repoRoot: string;
  diffPath: string;
  promptDir: string;
  roundHistory?: RoundHistory;
  mockFixturePath?: string;
  timeoutMs?: number;
}

export interface FixResult {
  patchPath: string;
  branch: string;
  clusters: AggregatedCluster[];
  verifyResult: VerifyResult | null;
  patchApplied: boolean;
}

async function buildFixPrompt(opts: FixOpts): Promise<string> {
  const template = await readFile(join(opts.promptDir, "fix-v1.0.md"), "utf-8");
  const originalDiff = await readFile(opts.diffPath, "utf-8");
  const historyJson = opts.roundHistory ? JSON.stringify(opts.roundHistory, null, 2) : "";
  return template
    .replace("{{FIX_PLAN}}", opts.fixPlan)
    .replace("{{ORIGINAL_DIFF}}", originalDiff)
    .replace("{{ROUND_HISTORY_JSON}}", historyJson);
}

async function invokeClaudeSubprocess(prompt: string, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController();
  const killTimer = setTimeout(() => ctrl.abort(), timeoutMs);

  const proc = Bun.spawn(["claude", "-p", "--model", MODEL_ID, "--print"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    signal: ctrl.signal,
    env: getCleanEnv(),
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
      throw new Error(`fix: claude exited ${code}: ${stderr.slice(0, 500)}`);
    }
    return stdout;
  } finally {
    clearTimeout(killTimer);
  }
}

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

async function runGit(argv: string[], cwd: string, timeoutMs = 30_000): Promise<RunResult> {
  const ctrl = new AbortController();
  const killTimer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const proc = Bun.spawn(argv, {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      signal: ctrl.signal,
      env: getCleanEnv(),
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { code, stdout, stderr };
  } finally {
    clearTimeout(killTimer);
  }
}

async function checkoutBranch(branch: string, repoRoot: string): Promise<void> {
  const created = await runGit(["git", "checkout", "-b", branch], repoRoot);
  if (created.code === 0) return;
  // Branch likely exists from a prior round-N attempt — switch to it.
  const switched = await runGit(["git", "checkout", branch], repoRoot);
  if (switched.code !== 0) {
    throw new Error(
      `fix: could not create or switch to ${branch}: ${(created.stderr + switched.stderr).slice(0, 500)}`,
    );
  }
}

function uniqueVerificationClasses(clusters: AggregatedCluster[]): VerificationClass[] {
  const set = new Set<VerificationClass>();
  for (const c of clusters) if (c.verification_class) set.add(c.verification_class);
  return [...set];
}

function normalizePatchPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^([ab])\//, "");
}

function parsePatchHeaderPath(raw: string): string {
  if (raw === "/dev/null") return raw;
  const match = raw.match(/^(.+?)(?:\t.*)?$/);
  return match?.[1] ?? raw;
}

export function doesPatchTouchCluster(patchText: string, cluster: AggregatedCluster): boolean {
  if (cluster.is_holistic || !cluster.file_path) return true;
  const target = normalizePatchPath(cluster.file_path);
  const touched = new Set<string>();

  for (const line of patchText.split(/\r?\n/)) {
    if (!line.startsWith("+++ ") && !line.startsWith("--- ")) continue;
    const raw = line.slice(4).trim();
    if (raw === "/dev/null") continue;
    touched.add(normalizePatchPath(parsePatchHeaderPath(raw)));
  }

  return touched.has(target);
}

export async function fix(opts: FixOpts): Promise<FixResult> {
  const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const branch = `konsensu/round-${opts.round}-fix`;
  const roundDir = join(opts.runDir, `round-${opts.round}`);
  await mkdir(roundDir, { recursive: true });
  const patchPath = join(roundDir, "fix-diff.patch");

  // 1. Get patch text (mock or live claude call)
  let patchText: string;
  if (opts.mockFixturePath) {
    patchText = await readFile(opts.mockFixturePath, "utf-8");
  } else {
    const prompt = await buildFixPrompt(opts);
    patchText = await invokeClaudeSubprocess(prompt, timeout);
  }
  await writeFile(patchPath, patchText, "utf-8");

  // 2. Branch off current HEAD (or reuse on retry)
  await checkoutBranch(branch, opts.repoRoot);

  // 3. Best-effort apply (spec §4.4)
  const apply = await runGit(
    ["git", "apply", "--whitespace=fix", patchPath],
    opts.repoRoot,
  );
  let patchApplied = apply.code === 0;

  // 4. Stamp every cluster. File-level touch detection is intentionally
  // conservative: it proves the patch at least reached the affected file.
  const clusters = opts.clusters.map((c) => ({
    ...c,
    patch_applied: patchApplied,
    affected_code_changed: patchApplied && doesPatchTouchCluster(patchText, c),
  }));

  // 5. Commit if applied so worktree-based verify can check it out
  if (patchApplied) {
    await runGit(["git", "add", "-A"], opts.repoRoot);
    const ids = clusters.map((c) => c.cluster_id).join(", ");
    const commit = await runGit(
      ["git", "commit", "-m", `konsensu: round-${opts.round} autofix [${ids}]`],
      opts.repoRoot,
    );
    if (commit.code !== 0) {
      // commit failure (e.g., no-op patch) → treat as not-applied for downstream
      patchApplied = false;
      for (const c of clusters) {
        c.patch_applied = false;
        c.affected_code_changed = false;
      }
    }
  }

  // 6. Oracle verify (only if we have a committed branch to worktree-check out)
  let verifyResult: VerifyResult | null = null;
  if (patchApplied) {
    try {
      verifyResult = await verifyFix({
        branch,
        round: opts.round,
        runDir: opts.runDir,
        repoRoot: opts.repoRoot,
        verificationClasses: uniqueVerificationClasses(clusters),
      });
    } catch (err) {
      console.warn(`[fix] verifyFix threw; treating as null: ${(err as Error).message}`);
      verifyResult = null;
    }

    // 7. Discard branch on NEW failure (regression introduced by our fix)
    if (verifyResult && !verifyResult.success && verifyResult.is_new_failure) {
      await runGit(["git", "checkout", "main"], opts.repoRoot);
      await runGit(["git", "branch", "-D", branch], opts.repoRoot);
      patchApplied = false;
      for (const c of clusters) {
        c.patch_applied = false;
        c.affected_code_changed = false;
      }
    }
  }

  return { patchPath, branch, clusters, verifyResult, patchApplied };
}
