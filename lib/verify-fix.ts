/**
 * Verify-fix — runs a build/lint oracle against an applied fix in an isolated
 * git worktree. Spec §4.10 transaction semantics: worktree add → optional
 * deps → oracle → discard if NEW failure (vs round-0 baseline).
 *
 * Per ADR 009: konsensu owns CLI invocation; we shell out to git directly.
 * Worktree GC runs at every konsensu run start to collect orphans from
 * crashed prior runs.
 */

import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getCleanEnv } from "./env.ts";

import type { VerificationClass } from "./types.ts";

const DEFAULT_TIMEOUT_MS = 60_000;
const FALLBACK_ORACLE = "git diff --check";
const TMP_ROOT = tmpdir();

export interface VerifyOpts {
  branch: string;
  round: number;
  runDir: string;
  repoRoot: string;
  verificationClasses?: VerificationClass[];
  timeoutMs?: number;
}

export interface VerifyResult {
  success: boolean;
  output: string;
  oracle_command: string;
  is_new_failure: boolean;
}

// Top-level keys match VerificationClass values; repo_custom is a nested map.
// Per spec §2.3.5 example: { "type_check": "tsc --noEmit", "repo_custom": { ... } }
type VerificationConfig = Partial<Record<VerificationClass, string>> & {
  repo_custom?: Record<string, string>;
};

function truncate(s: string, max = 2000): string {
  return s.length > max ? s.slice(0, max) + "\n…[truncated]" : s;
}

async function loadVerificationConfig(repoRoot: string): Promise<VerificationConfig> {
  try {
    const raw = await readFile(join(repoRoot, ".konsensu", "verification.json"), "utf-8");
    return JSON.parse(raw) as VerificationConfig;
  } catch {
    return {};
  }
}

function resolveOracleCommand(
  config: VerificationConfig,
  classes: VerificationClass[] | undefined,
): string {
  for (const cls of classes ?? []) {
    const cmd = config[cls];
    if (cmd) return cmd;
  }
  return FALLBACK_ORACLE;
}

/** Spawn a command in a given cwd with a timeout; capture combined stdout+stderr. */
async function runWithTimeout(
  argv: string[],
  cwd: string,
  timeoutMs: number,
): Promise<{ code: number | null; output: string; timedOut: boolean }> {
  const ctrl = new AbortController();
  let timedOut = false;
  const killTimer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);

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
    return { code, output: stdout + stderr, timedOut };
  } catch (err) {
    if (timedOut) {
      return { code: null, output: `oracle timed out after ${timeoutMs}ms`, timedOut: true };
    }
    return { code: null, output: String(err), timedOut: false };
  } finally {
    clearTimeout(killTimer);
  }
}

function suffixFromRunDir(runDir: string): string {
  const base = runDir.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "run";
  return base.slice(-8);
}

export async function verifyFix(opts: VerifyOpts): Promise<VerifyResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const suffix = suffixFromRunDir(opts.runDir);
  const worktreePath = join(TMP_ROOT, `konsensu-round-${opts.round}-${suffix}`);

  // Hard precondition: worktree add must succeed (branch exists)
  const addResult = await runWithTimeout(
    ["git", "worktree", "add", worktreePath, opts.branch],
    opts.repoRoot,
    timeoutMs,
  );
  if (addResult.code !== 0) {
    throw new Error(
      `git worktree add failed (exit ${addResult.code}): ${truncate(addResult.output, 500)}`,
    );
  }

  try {
    const config = await loadVerificationConfig(opts.repoRoot);
    const oracle_command = resolveOracleCommand(config, opts.verificationClasses);

    // Split oracle command into argv (whitespace split — keep simple per CLAUDE.md no over-abstraction)
    const argv = oracle_command.split(/\s+/).filter(Boolean);
    const oracleResult = await runWithTimeout(argv, worktreePath, timeoutMs);

    const success = !oracleResult.timedOut && oracleResult.code === 0;
    const output = truncate(oracleResult.output);

    // Compare against baseline if it exists; new failure only if our output
    // differs from baseline (treat baseline as "the failures that were already
    // there"). If baseline contains current output as substring → not new.
    let is_new_failure = !success;
    if (!success) {
      try {
        const baseline = await readFile(join(opts.runDir, ".baseline-oracle.txt"), "utf-8");
        const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
        const a = normalize(output);
        const b = normalize(baseline);
        if (a === b || b.includes(a)) is_new_failure = false;
      } catch {
        // no baseline → treat any failure as new
      }
    } else {
      is_new_failure = false;
    }

    return { success, output, oracle_command, is_new_failure };
  } finally {
    await runWithTimeout(
      ["git", "worktree", "remove", "--force", worktreePath],
      opts.repoRoot,
      30_000,
    );
  }
}

export async function gcWorktrees(): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(TMP_ROOT);
  } catch {
    return;
  }
  const targets = entries.filter((e) => /^konsensu-round-/.test(e));
  for (const entry of targets) {
    const path = join(TMP_ROOT, entry);
    // Use cwd: TMP_ROOT — worktree remove doesn't strictly need a repo cwd,
    // but git refuses outside any repo. Try and ignore failures.
    await runWithTimeout(
      ["git", "worktree", "remove", "--force", path],
      TMP_ROOT,
      15_000,
    ).catch(() => undefined);
  }
}
