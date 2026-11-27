/**
 * Unit tests for konsensu init pure logic (Phase 1).
 *
 * Covers: argv parsing, output-dir resolution, option resolution with defaults,
 * public-repo gate enforcement, gh-repo-view JSON parsing.
 *
 * I/O-bound paths (interactive readline prompt, `gh` subprocess invocation,
 * file writes) are not unit-tested — they belong to integration tests in a
 * later phase. See docs/specs/2026-05-09-self-hosted-runner-init-design.md §7.
 */

import { describe, expect, test } from "bun:test";
import { isAbsolute } from "node:path";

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
  resolveOutDir,
  usage,
} from "../lib/init.ts";

// Helper: synthesize argv with the bun/script prefix `parseInitArgs` slices off.
function argv(...flags: string[]): string[] {
  return ["bun", "konsensu-init.ts", ...flags];
}

/**
 * Normalize a resolved path for cross-platform asserts:
 *   • replace backslash with forward slash
 *   • strip leading Windows drive letter (e.g. "C:/work" → "/work")
 *
 * On Linux/macOS `path.resolve("/work/repo")` returns `/work/repo`; on Windows
 * the same call returns `C:\work\repo` because `resolve` prepends the current
 * drive root. This normalization lets one assertion form work on both.
 */
function normalize(p: string): string {
  const forwardSlash = p.replace(/\\/g, "/");
  return forwardSlash.replace(/^[A-Za-z]:\//, "/");
}

// ── parseInitArgs ─────────────────────────────────────────────────────────────

describe("parseInitArgs", () => {
  test("no flags → all optional fields undefined, booleans false", () => {
    const result = parseInitArgs(argv());
    expect(result.preset).toBeUndefined();
    expect(result.runnerLabel).toBeUndefined();
    expect(result.runnerVersion).toBeUndefined();
    expect(result.concurrency).toBeUndefined();
    expect(result.labelGate).toBeUndefined();
    expect(result.outDir).toBeUndefined();
    expect(result.enableFullLoop).toBe(false);
    expect(result.iUnderstandPublicRepoRisk).toBe(false);
    expect(result.nonInteractive).toBe(false);
  });

  test("all value flags parse correctly", () => {
    const result = parseInitArgs(
      argv(
        "--preset", "kuroboto_max",
        "--runner-label", "my-runner",
        "--runner-version", "2.500.0",
        "--concurrency", "cancel",
        "--label-gate", "needs-review",
        "--out", "./custom",
      ),
    );
    expect(result.preset).toBe("kuroboto_max");
    expect(result.runnerLabel).toBe("my-runner");
    expect(result.runnerVersion).toBe("2.500.0");
    expect(result.concurrency).toBe("cancel");
    expect(result.labelGate).toBe("needs-review");
    expect(result.outDir).toBe("./custom");
  });

  test("presence flags set booleans true", () => {
    const result = parseInitArgs(
      argv("--enable-full-loop", "--i-understand-public-repo-risk", "--non-interactive"),
    );
    expect(result.enableFullLoop).toBe(true);
    expect(result.iUnderstandPublicRepoRisk).toBe(true);
    expect(result.nonInteractive).toBe(true);
  });

  test("unknown flag throws InitArgError with usage", () => {
    expect(() => parseInitArgs(argv("--bogus"))).toThrow(InitArgError);
    try {
      parseInitArgs(argv("--bogus"));
    } catch (err) {
      expect(err).toBeInstanceOf(InitArgError);
      expect((err as Error).message).toContain("unknown flag: --bogus");
      expect((err as Error).message).toContain("usage:");
    }
  });

  test("missing value for --preset throws", () => {
    expect(() => parseInitArgs(argv("--preset"))).toThrow(/--preset requires a value/);
  });

  test("missing value for --out throws", () => {
    expect(() => parseInitArgs(argv("--out"))).toThrow(/--out requires a value/);
  });

  test("invalid --concurrency value throws", () => {
    expect(() => parseInitArgs(argv("--concurrency", "maybe"))).toThrow(
      /--concurrency must be "queue" or "cancel"/,
    );
  });

  test("valid --concurrency queue parses", () => {
    const result = parseInitArgs(argv("--concurrency", "queue"));
    expect(result.concurrency).toBe("queue");
  });

  // Note: --help / -h are NOT handled inside parseInitArgs by design. The
  // entrypoint guard in konsensu-init.ts intercepts them before this
  // function runs and prints usage to stdout with exit 0. If --help reaches
  // parseInitArgs in a future refactor, it would fall through the unknown-flag
  // branch — a regression test asserts that to lock the contract.
  test("--help is treated as unknown flag at the parseInitArgs layer (entrypoint must intercept)", () => {
    expect(() => parseInitArgs(argv("--help"))).toThrow(/unknown flag: --help/);
  });

  test("-h is treated as unknown flag at the parseInitArgs layer (entrypoint must intercept)", () => {
    expect(() => parseInitArgs(argv("-h"))).toThrow(/unknown flag: -h/);
  });
});

// ── usage ─────────────────────────────────────────────────────────────────────

describe("usage", () => {
  test("includes all spec §3 flag names", () => {
    const text = usage();
    expect(text).toContain("--preset");
    expect(text).toContain("--runner-label");
    expect(text).toContain("--runner-version");
    expect(text).toContain("--enable-full-loop");
    expect(text).toContain("--concurrency");
    expect(text).toContain("--label-gate");
    expect(text).toContain("--i-understand-public-repo-risk");
    expect(text).toContain("--out");
    expect(text).toContain("--non-interactive");
  });
});

// ── resolveOutDir ─────────────────────────────────────────────────────────────

describe("resolveOutDir", () => {
  const HOME = "/home/dev";
  const CWD = "/work/repo";

  test("absolute path stays absolute", () => {
    expect(normalize(resolveOutDir("/tmp/out", CWD, HOME))).toBe("/tmp/out");
  });

  test("relative path resolves against cwd", () => {
    const result = resolveOutDir("./generated", CWD, HOME);
    expect(isAbsolute(result)).toBe(true);
    expect(normalize(result)).toBe("/work/repo/generated");
  });

  test("bare relative path resolves against cwd", () => {
    const result = resolveOutDir("generated", CWD, HOME);
    expect(normalize(result)).toBe("/work/repo/generated");
  });

  test("tilde expands to home", () => {
    const result = resolveOutDir("~/konsensu", CWD, HOME);
    expect(normalize(result)).toBe("/home/dev/konsensu");
  });

  test("bare tilde returns home as absolute", () => {
    const result = resolveOutDir("~", CWD, HOME);
    expect(normalize(result)).toBe("/home/dev");
  });

  test("tilde with backslash separator (Windows-style) throws on non-Windows", () => {
    // ~\foo is Windows path syntax. On Linux/macOS, path.resolve does not
    // interpret \ as a separator, so the old behavior produced /home/dev\foo
    // (literal backslash in filename, not a subdirectory). resolveOutDir now
    // throws explicitly on this combination with a remediation hint.
    expect(() => resolveOutDir("~\\konsensu", CWD, HOME, "linux")).toThrow(InitArgError);
    expect(() => resolveOutDir("~\\konsensu", CWD, HOME, "darwin")).toThrow(/Windows-style path/);
  });

  test("tilde with backslash separator on win32 expands correctly", () => {
    // On Windows, ~\foo is a valid syntax — home + \foo joined is a real path.
    const result = resolveOutDir("~\\konsensu", CWD, HOME, "win32");
    expect(result).toContain("konsensu");
    expect(result).not.toContain("~");
  });

  test("empty string throws InitArgError", () => {
    expect(() => resolveOutDir("", CWD, HOME)).toThrow(InitArgError);
  });

  test("whitespace-only string throws InitArgError", () => {
    expect(() => resolveOutDir("   ", CWD, HOME)).toThrow(InitArgError);
  });

  test("trims surrounding whitespace before expansion", () => {
    const result = resolveOutDir("  ~/foo  ", CWD, HOME);
    expect(normalize(result)).toBe("/home/dev/foo");
  });
});

// ── resolveInitOptions ────────────────────────────────────────────────────────

describe("resolveInitOptions", () => {
  const CWD = "/work/repo";

  test("empty args → all defaults applied", () => {
    const args = parseInitArgs(argv());
    const opts = resolveInitOptions(args, CWD);
    expect(opts.preset).toBe(DEFAULT_PRESET);
    expect(opts.runnerLabel).toBe(DEFAULT_RUNNER_LABEL);
    expect(opts.runnerVersion).toBe(DEFAULT_RUNNER_VERSION);
    expect(opts.concurrency).toBe(DEFAULT_CONCURRENCY);
    expect(opts.enableFullLoop).toBe(false);
    expect(opts.loopMode).toBe("review-only");
    expect(opts.labelGate).toBeUndefined();
    expect(opts.iUnderstandPublicRepoRisk).toBe(false);
    expect(opts.nonInteractive).toBe(false);
    // No --out → cwd
    expect(normalize(opts.outDir)).toBe(CWD);
  });

  test("--enable-full-loop → loopMode = full-3-round-loop", () => {
    const args = parseInitArgs(argv("--enable-full-loop"));
    const opts = resolveInitOptions(args, CWD);
    expect(opts.enableFullLoop).toBe(true);
    expect(opts.loopMode).toBe("full-3-round-loop");
  });

  test("partial args use defaults for omitted fields", () => {
    const args = parseInitArgs(argv("--preset", "kuroboto_max"));
    const opts = resolveInitOptions(args, CWD);
    expect(opts.preset).toBe("kuroboto_max");
    // Untouched defaults
    expect(opts.runnerLabel).toBe(DEFAULT_RUNNER_LABEL);
    expect(opts.runnerVersion).toBe(DEFAULT_RUNNER_VERSION);
    expect(opts.concurrency).toBe(DEFAULT_CONCURRENCY);
  });

  test("--out is resolved through resolveOutDir", () => {
    const args = parseInitArgs(argv("--out", "./subdir"));
    const opts = resolveInitOptions(args, CWD);
    expect(normalize(opts.outDir)).toBe("/work/repo/subdir");
  });

  test("all flags explicit → all values pass through", () => {
    const args = parseInitArgs(
      argv(
        "--preset", "kuroboto_max",
        "--runner-label", "x",
        "--runner-version", "9.9.9",
        "--enable-full-loop",
        "--concurrency", "cancel",
        "--label-gate", "needs-review",
        "--i-understand-public-repo-risk",
        "--out", "/abs/out",
        "--non-interactive",
      ),
    );
    const opts = resolveInitOptions(args, CWD);
    expect(opts.preset).toBe("kuroboto_max");
    expect(opts.runnerLabel).toBe("x");
    expect(opts.runnerVersion).toBe("9.9.9");
    expect(opts.enableFullLoop).toBe(true);
    expect(opts.loopMode).toBe("full-3-round-loop");
    expect(opts.concurrency).toBe("cancel");
    expect(opts.labelGate).toBe("needs-review");
    expect(opts.iUnderstandPublicRepoRisk).toBe(true);
    expect(opts.nonInteractive).toBe(true);
    expect(normalize(opts.outDir)).toBe("/abs/out");
  });
});

// ── enforcePublicRepoGate ─────────────────────────────────────────────────────

describe("enforcePublicRepoGate", () => {
  test("private repo without opt-in → no throw", () => {
    const repo = { nameWithOwner: "user/repo", owner: "user", name: "repo", isPublic: false };
    expect(() =>
      enforcePublicRepoGate(repo, { iUnderstandPublicRepoRisk: false }),
    ).not.toThrow();
  });

  test("public repo without opt-in → PublicRepoAbortError with remediation note", () => {
    const repo = { nameWithOwner: "user/public-thing", owner: "user", name: "public-thing", isPublic: true };
    expect(() =>
      enforcePublicRepoGate(repo, { iUnderstandPublicRepoRisk: false }),
    ).toThrow(PublicRepoAbortError);
    try {
      enforcePublicRepoGate(repo, { iUnderstandPublicRepoRisk: false });
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toContain("user/public-thing");
      expect(msg).toContain("PUBLIC");
      expect(msg).toContain("--i-understand-public-repo-risk");
    }
  });

  test("public repo with opt-in → no throw", () => {
    const repo = { nameWithOwner: "user/public-thing", owner: "user", name: "public-thing", isPublic: true };
    expect(() =>
      enforcePublicRepoGate(repo, { iUnderstandPublicRepoRisk: true }),
    ).not.toThrow();
  });

  test("private repo with opt-in → no throw (opt-in is no-op when private)", () => {
    const repo = { nameWithOwner: "user/secret", owner: "user", name: "secret", isPublic: false };
    expect(() =>
      enforcePublicRepoGate(repo, { iUnderstandPublicRepoRisk: true }),
    ).not.toThrow();
  });
});

// ── parseGhRepoView ───────────────────────────────────────────────────────────

describe("parseGhRepoView", () => {
  test("typical private-repo payload parses", () => {
    const raw = JSON.stringify({
      nameWithOwner: "user/repo",
      name: "repo",
      owner: { id: "MDQ6VXNlcjE=", login: "user" },
      isPrivate: true,
      visibility: "PRIVATE",
    });
    const info = parseGhRepoView(raw);
    expect(info.nameWithOwner).toBe("user/repo");
    expect(info.name).toBe("repo");
    expect(info.owner).toBe("user");
    expect(info.isPublic).toBe(false);
  });

  test("typical public-repo payload parses with isPublic=true", () => {
    const raw = JSON.stringify({
      nameWithOwner: "user/open-source",
      name: "open-source",
      owner: { id: "x", login: "user" },
      isPrivate: false,
      visibility: "PUBLIC",
    });
    const info = parseGhRepoView(raw);
    expect(info.isPublic).toBe(true);
  });

  test("INTERNAL visibility treated as non-public", () => {
    const raw = JSON.stringify({
      nameWithOwner: "org/internal-thing",
      name: "internal-thing",
      owner: { login: "org" },
      visibility: "INTERNAL",
      // isPrivate intentionally omitted to force visibility-string fallback
    });
    const info = parseGhRepoView(raw);
    expect(info.isPublic).toBe(false);
  });

  test("only visibility field present (no isPrivate)", () => {
    const raw = JSON.stringify({
      nameWithOwner: "user/repo",
      name: "repo",
      owner: { login: "user" },
      visibility: "PUBLIC",
    });
    const info = parseGhRepoView(raw);
    expect(info.isPublic).toBe(true);
  });

  test("owner as bare string (test fixtures)", () => {
    const raw = JSON.stringify({
      nameWithOwner: "user/repo",
      name: "repo",
      owner: "user",
      isPrivate: false,
    });
    const info = parseGhRepoView(raw);
    expect(info.owner).toBe("user");
  });

  test("invalid JSON throws InitArgError", () => {
    expect(() => parseGhRepoView("not-json")).toThrow(InitArgError);
  });

  test("missing required field throws InitArgError", () => {
    const raw = JSON.stringify({ name: "repo", owner: { login: "user" }, isPrivate: false });
    expect(() => parseGhRepoView(raw)).toThrow(InitArgError);
  });

  test("missing owner login throws InitArgError", () => {
    const raw = JSON.stringify({ nameWithOwner: "u/r", name: "r", isPrivate: false });
    expect(() => parseGhRepoView(raw)).toThrow(InitArgError);
  });

  test("missing both isPrivate and visibility throws InitArgError", () => {
    const raw = JSON.stringify({ nameWithOwner: "u/r", name: "r", owner: { login: "u" } });
    expect(() => parseGhRepoView(raw)).toThrow(/visibility/);
  });
});
