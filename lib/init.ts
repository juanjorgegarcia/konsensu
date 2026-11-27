/**
 * konsensu init — pure logic library (Phase 1).
 *
 * Argv parsing, output-dir resolution, prompt-default resolution. This module
 * is pure (no fs, no spawn, no readline) so it can be unit-tested without
 * mocking. The thin entrypoint (`konsensu-init.ts`) handles the I/O — readline,
 * `gh` shellout, file writes (Phase 2+) — and calls into this module for
 * deterministic logic.
 *
 * Scope: §7 Phase 1 of docs/specs/2026-05-09-self-hosted-runner-init-design.md.
 * Phase 1b (consensus-review.ts flag additions) and Phase 2-4 (workflow YAML
 * emission, runner setup scripts, security hardening, live e2e) are out of
 * scope and deferred to subsequent PRs.
 */

import { homedir, platform } from "node:os";
import { isAbsolute, resolve } from "node:path";

// ── Defaults ──────────────────────────────────────────────────────────────────

/** Default GitHub Actions runner version pinned at konsensu-CI validated tag. */
export const DEFAULT_RUNNER_VERSION = "2.317.0";

/** Default preset name — free-first per ADR 002/007. */
export const DEFAULT_PRESET = "zero_cost";

/** Default runner label, appended to `[self-hosted, …]` in the workflow. */
export const DEFAULT_RUNNER_LABEL = "konsensu";

/** Default concurrency mode — queue on new pushes (do not cancel inflight runs). */
export const DEFAULT_CONCURRENCY: ConcurrencyMode = "queue";

// ── Types ─────────────────────────────────────────────────────────────────────

export type ConcurrencyMode = "queue" | "cancel";
export type LoopMode = "review-only" | "full-3-round-loop";

/**
 * Parsed CLI flags. Fields are `undefined` when the flag was omitted at the
 * argv layer — the prompt loop in the entrypoint applies defaults later via
 * `resolveInitOptions` so the user can see and confirm them.
 *
 * Exception: `iUnderstandPublicRepoRisk`, `nonInteractive`, and `enableFullLoop`
 * are booleans (presence-only flags), so they default to `false` at parse time.
 */
export interface InitArgs {
  preset?: string;
  runnerLabel?: string;
  runnerVersion?: string;
  enableFullLoop: boolean;
  concurrency?: ConcurrencyMode;
  labelGate?: string;
  iUnderstandPublicRepoRisk: boolean;
  outDir?: string;
  nonInteractive: boolean;
}

/**
 * Fully resolved options after defaults applied. This is what the workflow
 * emitter (Phase 2) consumes.
 */
export interface InitOptions {
  preset: string;
  runnerLabel: string;
  runnerVersion: string;
  enableFullLoop: boolean;
  loopMode: LoopMode;
  concurrency: ConcurrencyMode;
  labelGate: string | undefined;
  iUnderstandPublicRepoRisk: boolean;
  outDir: string;
  nonInteractive: boolean;
}

/** Repo detection result from `gh repo view`. */
export interface RepoInfo {
  nameWithOwner: string;
  owner: string;
  name: string;
  /** True when the repo is public. Sourced from `isPrivate === false`. */
  isPublic: boolean;
}

// ── Argv parsing ──────────────────────────────────────────────────────────────

export class InitArgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InitArgError";
  }
}

/**
 * Parse argv into structured `InitArgs`. Throws `InitArgError` with a usage
 * string on unknown flag, missing flag value, or invalid `--concurrency`.
 *
 * Matches the style of `consensus-review.ts:parseArgs` — manual flag loop,
 * no yargs/commander dependency.
 *
 * Note: `--help` / `-h` are intentionally NOT handled here. The entrypoint
 * (`konsensu-init.ts`) intercepts those flags before `parseInitArgs` is
 * called and prints usage to stdout with exit 0. Handling `--help` here
 * would either dead-code (entrypoint guard always fires first) or force
 * help to surface as an error on stderr with exit 2, which is wrong UX.
 */
export function parseInitArgs(argv: readonly string[]): InitArgs {
  // Skip the bun/script prefix (argv[0]=bun, argv[1]=script-path).
  const args = argv.slice(2);

  const result: InitArgs = {
    enableFullLoop: false,
    iUnderstandPublicRepoRisk: false,
    nonInteractive: false,
  };

  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--preset") {
      const value = args[++i];
      if (value === undefined) throw new InitArgError(`--preset requires a value\n${usage()}`);
      result.preset = value;
    } else if (flag === "--runner-label") {
      const value = args[++i];
      if (value === undefined) throw new InitArgError(`--runner-label requires a value\n${usage()}`);
      result.runnerLabel = value;
    } else if (flag === "--runner-version") {
      const value = args[++i];
      if (value === undefined) throw new InitArgError(`--runner-version requires a value\n${usage()}`);
      result.runnerVersion = value;
    } else if (flag === "--enable-full-loop") {
      result.enableFullLoop = true;
    } else if (flag === "--concurrency") {
      const value = args[++i];
      if (value === undefined) throw new InitArgError(`--concurrency requires a value\n${usage()}`);
      if (value !== "queue" && value !== "cancel") {
        throw new InitArgError(`--concurrency must be "queue" or "cancel" (got: ${value})\n${usage()}`);
      }
      result.concurrency = value;
    } else if (flag === "--label-gate") {
      const value = args[++i];
      if (value === undefined) throw new InitArgError(`--label-gate requires a value\n${usage()}`);
      result.labelGate = value;
    } else if (flag === "--i-understand-public-repo-risk") {
      result.iUnderstandPublicRepoRisk = true;
    } else if (flag === "--out") {
      const value = args[++i];
      if (value === undefined) throw new InitArgError(`--out requires a value\n${usage()}`);
      result.outDir = value;
    } else if (flag === "--non-interactive") {
      result.nonInteractive = true;
    } else {
      throw new InitArgError(`unknown flag: ${flag}\n${usage()}`);
    }
  }

  return result;
}

export function usage(): string {
  return [
    "usage: bun konsensu-init.ts [flags]",
    "",
    "Flags (all optional; missing values prompted interactively unless --non-interactive):",
    "  --preset <name>                       (default: zero_cost)",
    "  --runner-label <label>                (default: konsensu)",
    "  --runner-version <ver>                (default: " + DEFAULT_RUNNER_VERSION + ")",
    "  --enable-full-loop                    enable 3-round review→fix loop",
    "  --concurrency <queue|cancel>          (default: queue)",
    "  --label-gate <label>                  only run when PR carries this label (noise control)",
    "  --i-understand-public-repo-risk       required to proceed on a public repo",
    "  --out <dir>                           output root for generated files (default: .)",
    "  --non-interactive                     skip prompts; apply defaults to all unspecified flags",
    "  --help, -h                            show this help and exit",
  ].join("\n");
}

// ── Output-dir resolution ─────────────────────────────────────────────────────

/**
 * Resolve an `--out` value to an absolute path. Expands a leading `~` to the
 * user's home directory, then normalizes to absolute. Relative paths are
 * resolved against `cwd`. Empty/whitespace values are rejected.
 *
 * Pure: takes `home`, `cwd`, and `osPlatform` as inputs so tests can pin them
 * deterministically.
 *
 * Cross-platform note: `~\foo` is Windows-style. On non-Windows platforms,
 * `path.resolve` does not interpret `\` as a separator, so `home + "\\foo"`
 * would produce a path with a literal backslash in the filename rather than
 * a subdirectory. To prevent silently-wrong paths, `~\` on non-Windows
 * platforms throws `InitArgError` with a clear remediation hint.
 */
export function resolveOutDir(
  raw: string,
  cwd: string,
  home: string = homedir(),
  osPlatform: NodeJS.Platform = platform(),
): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw new InitArgError("--out value cannot be empty");
  }

  let expanded: string;
  if (trimmed === "~") {
    expanded = home;
  } else if (trimmed.startsWith("~/")) {
    expanded = home + trimmed.slice(1);
  } else if (trimmed.startsWith("~\\")) {
    if (osPlatform !== "win32") {
      throw new InitArgError(
        `--out: Windows-style path "${trimmed}" not supported on ${osPlatform}. ` +
          `Use "~/${trimmed.slice(2)}" instead.`,
      );
    }
    expanded = home + trimmed.slice(1);
  } else {
    expanded = trimmed;
  }

  return isAbsolute(expanded) ? resolve(expanded) : resolve(cwd, expanded);
}

// ── Option resolution (apply defaults) ────────────────────────────────────────

/**
 * Resolve parsed `InitArgs` to fully-defaulted `InitOptions`. This is the pure
 * function the prompt loop uses to compute "default to show in prompt" when
 * the user is choosing per-field interactively, AND the function
 * `--non-interactive` uses to skip prompting entirely.
 *
 * `cwd` is injected so tests don't depend on process.cwd().
 */
export function resolveInitOptions(args: InitArgs, cwd: string): InitOptions {
  const outDir = args.outDir !== undefined ? resolveOutDir(args.outDir, cwd) : resolve(cwd);
  const loopMode: LoopMode = args.enableFullLoop ? "full-3-round-loop" : "review-only";

  return {
    preset: args.preset ?? DEFAULT_PRESET,
    runnerLabel: args.runnerLabel ?? DEFAULT_RUNNER_LABEL,
    runnerVersion: args.runnerVersion ?? DEFAULT_RUNNER_VERSION,
    enableFullLoop: args.enableFullLoop,
    loopMode,
    concurrency: args.concurrency ?? DEFAULT_CONCURRENCY,
    labelGate: args.labelGate,
    iUnderstandPublicRepoRisk: args.iUnderstandPublicRepoRisk,
    outDir,
    nonInteractive: args.nonInteractive,
  };
}

// ── Public-repo gate (§6) ─────────────────────────────────────────────────────

export class PublicRepoAbortError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublicRepoAbortError";
  }
}

/**
 * Enforce the public-repo gate (spec §6 Q1). When the detected repo is public
 * and the user has not passed `--i-understand-public-repo-risk`, throw
 * `PublicRepoAbortError` with a message that includes the exact opt-in command
 * and a one-line rationale. Mirrors GitHub's official guidance on self-hosted
 * runners attached to public repos.
 */
export function enforcePublicRepoGate(
  repo: RepoInfo,
  options: Pick<InitOptions, "iUnderstandPublicRepoRisk">,
): void {
  if (!repo.isPublic) return;
  if (options.iUnderstandPublicRepoRisk) return;

  throw new PublicRepoAbortError(
    [
      `error: ${repo.nameWithOwner} is a PUBLIC repository.`,
      "",
      "Any GitHub user can open a PR on a public repo and trigger code execution on the",
      "registered self-hosted runner. This mirrors GitHub's official guidance:",
      "  https://docs.github.com/en/actions/hosting-your-own-runners/about-self-hosted-runners",
      "",
      "To proceed anyway, re-run with the explicit opt-in:",
      "  bun konsensu-init.ts --i-understand-public-repo-risk [other flags...]",
    ].join("\n"),
  );
}

// ── Repo-info parsing helpers ─────────────────────────────────────────────────

/**
 * Parse the JSON payload returned by `gh repo view --json
 * visibility,nameWithOwner,owner,name,isPrivate` into a structured `RepoInfo`.
 *
 * Tolerates either `isPrivate` (boolean) or `visibility` (string) being
 * present; `isPrivate === false` OR `visibility === "PUBLIC"` marks the repo
 * public.
 *
 * Throws `InitArgError` on missing required fields. The owner object from gh is
 * `{ id, login }` shape; we extract `login` and accept a bare string for test
 * fixtures.
 */
export function parseGhRepoView(raw: string): RepoInfo {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new InitArgError(
      `failed to parse gh repo view output as JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new InitArgError("gh repo view returned non-object JSON");
  }
  const obj = parsed as Record<string, unknown>;

  const nameWithOwner = obj["nameWithOwner"];
  const name = obj["name"];
  const ownerRaw = obj["owner"];
  if (typeof nameWithOwner !== "string" || typeof name !== "string") {
    throw new InitArgError(
      "gh repo view missing required fields (nameWithOwner, name)",
    );
  }

  let owner: string;
  if (typeof ownerRaw === "string") {
    owner = ownerRaw;
  } else if (typeof ownerRaw === "object" && ownerRaw !== null && "login" in ownerRaw && typeof (ownerRaw as { login?: unknown }).login === "string") {
    owner = (ownerRaw as { login: string }).login;
  } else {
    throw new InitArgError("gh repo view missing required field (owner.login)");
  }

  const isPrivateRaw = obj["isPrivate"];
  const visibilityRaw = obj["visibility"];
  let isPublic: boolean;
  if (typeof isPrivateRaw === "boolean") {
    isPublic = !isPrivateRaw;
  } else if (typeof visibilityRaw === "string") {
    // GitHub returns "PUBLIC" | "PRIVATE" | "INTERNAL" — INTERNAL is GHE-only
    // and is NOT public-internet-visible, so we treat it as non-public.
    isPublic = visibilityRaw.toUpperCase() === "PUBLIC";
  } else {
    throw new InitArgError(
      "gh repo view missing visibility info (isPrivate or visibility)",
    );
  }

  return { nameWithOwner, owner, name, isPublic };
}
