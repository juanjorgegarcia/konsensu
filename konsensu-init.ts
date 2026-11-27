#!/usr/bin/env bun
/**
 * konsensu init — Phase 1 scaffolding (CLI surface only).
 *
 * Implements §7 Phase 1 of docs/specs/2026-05-09-self-hosted-runner-init-design.md:
 * argv parsing, interactive prompt loop with defaults, gh-based repo detection,
 * public-repo abort path, output-dir resolution.
 *
 * Out of scope (deferred to subsequent PRs):
 *   • Phase 1b — extending consensus-review.ts with --pr / --preset /
 *     --enable-autofix / --max-rounds. Until that lands the workflow YAML
 *     this command will eventually emit cannot execute end-to-end.
 *   • Phase 2 — workflow YAML emission (.github/workflows/konsensu.yml) and
 *     runner setup scripts (setup-runner.sh, setup-runner.ps1).
 *   • Phase 3 — security hardening, adoption doc, fallback issue script.
 *   • Phase 4 — live e2e validation (requires user-side runner registration).
 *
 * This entrypoint exits successfully after collecting & echoing the resolved
 * options. File generation is the Phase 2 deliverable. The current behaviour
 * is observable for the user (can confirm prompt UX) without writing any
 * workflow files that would be incomplete.
 */

import * as readline from "node:readline/promises";
import { spawn } from "node:child_process";

import {
  DEFAULT_CONCURRENCY,
  DEFAULT_PRESET,
  DEFAULT_RUNNER_LABEL,
  DEFAULT_RUNNER_VERSION,
  InitArgError,
  PublicRepoAbortError,
  enforcePublicRepoGate,
  parseGhRepoView,
  parseInitArgs,
  resolveInitOptions,
  usage,
  type ConcurrencyMode,
  type InitArgs,
  type InitOptions,
  type RepoInfo,
} from "./lib/init.ts";
import { getCleanEnv } from "./lib/env.ts";
import {
  parseProvisionArgs,
  ProvisionArgError,
  type ProvisionArgs,
} from "./lib/provision.ts";

// ── gh shellout ───────────────────────────────────────────────────────────────

class GhCliMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GhCliMissingError";
  }
}

/**
 * Run `gh repo view --json visibility,nameWithOwner,owner,name,isPrivate` in
 * the current directory. Returns parsed `RepoInfo`. Throws on:
 *   • `gh` not installed (ENOENT) → friendly install hint
 *   • gh subcommand failure (exit ≠ 0) → forward stderr to caller
 *   • non-conformant JSON → handled inside parseGhRepoView
 *
 * konsensu owns this invocation directly (ADR 009) rather than indirecting
 * through `orchestrate.sh probe-single`.
 */
async function detectRepo(): Promise<RepoInfo> {
  let proc;
  try {
    proc = Bun.spawn(
      [
        "gh", "repo", "view",
        "--json", "visibility,nameWithOwner,owner,name,isPrivate",
      ],
      { stdout: "pipe", stderr: "pipe", env: getCleanEnv() },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new GhCliMissingError(
      `gh CLI not available (${msg}). Install: https://cli.github.com/`,
    );
  }

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  if (exitCode !== 0) {
    throw new Error(
      `gh repo view failed (exit ${exitCode}): ${stderr.trim() || "(empty stderr)"}\n` +
        "Hint: run 'gh auth status' and 'gh auth login' if not authenticated, or " +
        "ensure the current directory is a GitHub-hosted repository.",
    );
  }

  return parseGhRepoView(stdout);
}

// ── Interactive prompt loop ───────────────────────────────────────────────────

interface Prompter {
  question(prompt: string): Promise<string>;
  close(): void;
}

function createReadlinePrompter(): Prompter {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return {
    question: (p) => rl.question(p),
    close: () => rl.close(),
  };
}

/**
 * Pure-ish prompt loop: takes the parsed `InitArgs`, asks the user about
 * each field that's still undefined, and returns a NEW `InitArgs` with the
 * answers folded in. Does NOT mutate the input. The I/O contract (readline
 * questions) is unavoidable, but the function does not reach into globals
 * other than the injected `prompter`.
 *
 * The dual-write style (mutate-in-place + return) was tightened to pure
 * after PR #54 Claude-review pointed out the ambiguous contract: `lib/init.ts`
 * is documented as pure, so the entrypoint's prompt-folding should match.
 */
async function promptForOptions(args: InitArgs, repo: RepoInfo, prompter: Prompter): Promise<InitArgs> {
  console.log("");
  console.log(`Detected repo: ${repo.nameWithOwner} (${repo.isPublic ? "PUBLIC" : "PRIVATE"})`);

  // Build up the next InitArgs as a fresh object spread from the input.
  // Each prompt branch overrides one field; nothing mutates `args`.
  let next: InitArgs = { ...args };

  // ── (1) Confirm detected repo / visibility. Public-repo abort lives in §6.
  if (repo.isPublic && !next.iUnderstandPublicRepoRisk) {
    const ans = await prompter.question(
      "This is a PUBLIC repository. Any GitHub user can trigger code execution on the runner.\n" +
        "Proceed anyway? [y/N] ",
    );
    if (/^[Yy]/.test(ans.trim())) {
      next = { ...next, iUnderstandPublicRepoRisk: true };
    }
    // If the user says no, the subsequent enforcePublicRepoGate call aborts.
  }

  // ── (2) Preset
  if (next.preset === undefined) {
    const ans = await prompter.question(`preset [${DEFAULT_PRESET}]: `);
    next = { ...next, preset: ans.trim() || DEFAULT_PRESET };
  }

  // ── (3) Runner label
  if (next.runnerLabel === undefined) {
    const ans = await prompter.question(`runner label [${DEFAULT_RUNNER_LABEL}]: `);
    next = { ...next, runnerLabel: ans.trim() || DEFAULT_RUNNER_LABEL };
  }

  // ── (4) Loop mode
  if (!next.enableFullLoop) {
    const ans = await prompter.question(
      "loop mode: enable 3-round review→fix loop? [y/N] (default: review-only) ",
    );
    if (/^[Yy]/.test(ans.trim())) {
      next = { ...next, enableFullLoop: true };
    }
  }

  // ── (5) Concurrency
  if (next.concurrency === undefined) {
    const ans = await prompter.question(`concurrency [${DEFAULT_CONCURRENCY}|cancel]: `);
    const trimmed = ans.trim();
    if (trimmed === "") {
      next = { ...next, concurrency: DEFAULT_CONCURRENCY };
    } else if (trimmed === "queue" || trimmed === "cancel") {
      next = { ...next, concurrency: trimmed as ConcurrencyMode };
    } else {
      throw new InitArgError(`concurrency must be "queue" or "cancel" (got: ${trimmed})`);
    }
  }

  // ── (6) Optional label gate
  if (next.labelGate === undefined) {
    const ans = await prompter.question(
      "label gate (only run when PR has this label; leave blank for none): ",
    );
    const trimmed = ans.trim();
    if (trimmed !== "") next = { ...next, labelGate: trimmed };
  }

  // ── (7) Confirm runner version (warn on drift — drift check Phase 2)
  if (next.runnerVersion === undefined) {
    const ans = await prompter.question(`runner version [${DEFAULT_RUNNER_VERSION}]: `);
    next = { ...next, runnerVersion: ans.trim() || DEFAULT_RUNNER_VERSION };
  }
  // Phase 2: query https://api.github.com/repos/actions/runner/releases/latest
  // and warn if next.runnerVersion ≠ tag_name.

  return next;
}

async function confirmPlan(opts: InitOptions, repo: RepoInfo, prompter: Prompter): Promise<boolean> {
  console.log("");
  console.log("Plan:");
  console.log(`  repo:           ${repo.nameWithOwner} (${repo.isPublic ? "public" : "private"})`);
  console.log(`  preset:         ${opts.preset}`);
  console.log(`  runner label:   ${opts.runnerLabel}`);
  console.log(`  runner version: ${opts.runnerVersion}`);
  console.log(`  loop mode:      ${opts.loopMode}`);
  console.log(`  concurrency:    ${opts.concurrency}`);
  console.log(`  label gate:     ${opts.labelGate ?? "(none)"}`);
  console.log(`  output dir:     ${opts.outDir}`);
  console.log("");
  const ans = await prompter.question("proceed? [y/N] ");
  return /^[Yy]/.test(ans.trim());
}

// ── provision subcommand ──────────────────────────────────────────────────────

async function runProvisionSubcommand(
  args: ProvisionArgs,
): Promise<void> {
  const { resolve, isAbsolute } = await import("node:path");
  const cwd = process.cwd();
  const configPath = isAbsolute(args.configPath)
    ? args.configPath
    : resolve(cwd, args.configPath);

  console.log(`konsensu init provision ${args.action}`);
  console.log(`  config: ${configPath}`);

  const infraDir = resolve(cwd, "infra");
  const pulumiCmd = args.action === "plan" ? "preview" : args.action;

  // Pulumi inherits process.env via spawn's `env` field. Secret validation
  // lives inside `infra/index.ts`'s `runProvisioning` function — single source
  // of truth. Keeping it there (instead of importing config-schema here)
  // avoids pulling the infra/ sub-project into the root tsc graph, which would
  // require @iarna/toml and zod at root (currently they live only in
  // infra/node_modules). `--secrets-from` is honoured by runProvisioning;
  // konsensu-init.ts is a thin dispatcher.
  const child = spawn("pulumi", [pulumiCmd, "--cwd", infraDir, "--yes"], {
    stdio: "inherit",
    env: {
      ...process.env,
      KONSENSU_CONFIG_PATH: configPath,
    },
  });

  await new Promise<void>((resolve, reject) => {
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`pulumi ${pulumiCmd} exited with code ${code}`));
    });
    child.on("error", reject);
  });

  console.log(`✓ konsensu init provision ${args.action} complete`);
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);

  // Subcommand dispatch: `konsensu init provision <action>`
  if (rawArgs[0] === "provision") {
    try {
      const provisionArgs = parseProvisionArgs(rawArgs.slice(1));
      await runProvisionSubcommand(provisionArgs);
      return;
    } catch (err) {
      if (err instanceof ProvisionArgError) {
        console.error(`konsensu init provision: ${err.message}`);
        process.exit(2);
      }
      throw err;
    }
  }

  let args: InitArgs;
  try {
    args = parseInitArgs(process.argv);
  } catch (err) {
    if (err instanceof InitArgError) {
      console.error(err.message);
      process.exit(2);
    }
    throw err;
  }

  // Repo detection runs unconditionally — the public-repo gate (§6) depends on
  // knowing visibility before either prompting or applying defaults.
  let repo: RepoInfo;
  try {
    repo = await detectRepo();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`error: repo detection failed: ${msg}`);
    process.exit(3);
  }

  let prompter: Prompter | undefined;
  try {
    if (!args.nonInteractive) {
      prompter = createReadlinePrompter();
      try {
        args = await promptForOptions(args, repo, prompter);
      } catch (err) {
        // Interactive validation failures (e.g. invalid --concurrency entered
        // at the prompt) surface as InitArgError. Match the exit code from the
        // argv-level error path (exit 2) so a scripted caller can distinguish
        // arg/input errors (2) from unexpected exceptions (1).
        if (err instanceof InitArgError) {
          console.error(err.message);
          process.exit(2);
        }
        throw err;
      }
    }

    const opts = resolveInitOptions(args, process.cwd());

    // Public-repo gate (§6) — enforced after prompt loop so the user has had a
    // chance to opt in interactively. In non-interactive mode the gate is
    // enforced solely on the --i-understand-public-repo-risk flag.
    try {
      enforcePublicRepoGate(repo, opts);
    } catch (err) {
      if (err instanceof PublicRepoAbortError) {
        console.error(err.message);
        process.exit(4);
      }
      throw err;
    }

    if (!opts.nonInteractive && prompter) {
      const ok = await confirmPlan(opts, repo, prompter);
      if (!ok) {
        console.log("aborted by user.");
        process.exit(0);
      }
    } else {
      // Non-interactive: still echo the resolved plan for observability.
      console.log(`konsensu init (non-interactive)`);
      console.log(`  repo:           ${repo.nameWithOwner}`);
      console.log(`  preset:         ${opts.preset}`);
      console.log(`  runner label:   ${opts.runnerLabel}`);
      console.log(`  runner version: ${opts.runnerVersion}`);
      console.log(`  loop mode:      ${opts.loopMode}`);
      console.log(`  concurrency:    ${opts.concurrency}`);
      console.log(`  label gate:     ${opts.labelGate ?? "(none)"}`);
      console.log(`  output dir:     ${opts.outDir}`);
    }

    // Phase 2: emit .github/workflows/konsensu.yml + scripts/konsensu/setup-runner.{sh,ps1}
    // + docs/konsensu-adoption.md. For Phase 1 we stop here — the CLI surface
    // works, options resolve, the public-repo gate enforces. File generation
    // is the next deliverable.
    console.log("");
    console.log("konsensu init Phase 1 (CLI scaffolding) complete.");
    console.log("File generation (Phase 2) is not yet implemented — no files written.");
  } finally {
    prompter?.close();
  }
}

// Show usage when --help is anywhere in argv (without spawning prompts/gh).
// This entrypoint guard is the SOLE handler for --help / -h — parseInitArgs
// (in lib/init.ts) does not handle these flags because help is not an error
// and printing to stderr with exit 2 would be incorrect UX.
if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(usage());
  process.exit(0);
}

main().catch((err) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
