/**
 * OpenCode dispatcher — invokes `opencode run -m google/gemini-2.5-flash
 * --dangerously-skip-permissions` and parses JSONL output into Finding[].
 *
 * Per ADR 009 (konsensu owns CLI invocation, not orchestrate.sh probe-single).
 *
 * Why --dangerously-skip-permissions: opencode 1.14.20 prompts for tool-use
 * approval in interactive mode. --dangerously-skip-permissions suppresses all
 * such prompts; review dispatchers don't write files so the "dangerous" surface
 * is zero in practice. Mirrors the --full-auto / --approval-mode convention in
 * other dispatchers.
 *
 * Why stdout (not tempfile like codex): opencode stdout emits ANSI escape
 * sequences + a `> build · model` status header line, then clean JSONL.
 * We strip both BEFORE the JSONL parse loop:
 *   - ANSI via regex (handles sequences that straddle newline boundaries).
 *   - `> build · model` status lines via `^>.*$` regex.
 * Stripping the header (rather than letting parseFindingLine null-skip it)
 * is critical for warning hygiene: without this, every healthy run emits a
 * spurious "JSON.parse failed" warning AND the post-loop "0 findings from N
 * non-empty lines" summary fires as a false positive on legitimately clean
 * PRs. Operators must be able to trust those warnings as real signal.
 *
 * Model flag format: opencode requires provider-qualified form
 * (`google/gemini-2.5-flash`, not just `gemini-2.5-flash`). The model override
 * in DispatchOptions must follow the same format when specified.
 *
 * Empirical (2026-05-01, opencode 1.14.20): 9s on synthetic smoke fixture,
 * exit 0, 3 clean JSONL lines (P0 SQLi, P1 race, P1 MD5). Stderr may contain
 * ANSI-aware warnings ("True color not detected" etc.); suppressed on exit 0.
 *
 * Modes:
 *   - real: spawn `opencode run` subprocess with diff + prompt on stdin
 *   - mock: read JSONL from fixture file (for integration tests without LLM calls)
 */

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCleanEnv } from "./env.ts";

import type { Finding, InvocationParams, ProviderEntry, Severity, VerificationClass } from "./types.ts";
import { parseSeverityAttrs } from "./parse-severity-attrs.ts";
import { parseSeverity } from "./severity-numeric.ts";
import { getLineage, getRegion } from "./lineage-region-map.ts";
import { extract_jsonl } from "./parse-jsonl-tolerant.ts";

import { computeTimeout } from "./timeout-policy.ts";
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
import { persistRawOutput } from "./raw-output.ts";

const PROVIDER: ProviderEntry = "opencode";
const MODEL_ID = "google/gemini-2.5-flash"; // provider-qualified; CLI requires this format

// Matches any ANSI CSI escape sequence (e.g. \x1b[0m, \x1b[32m, \x1b[2J)
const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;

export interface DispatchOptions {
  /** Path to a JSONL fixture file. When set, skips real LLM invocation. */
  mockFixturePath?: string;
  /** Override timeout (default 120s). */
  timeoutMs?: number;
  /** Override model (must use opencode's provider/model format, e.g. "google/gemini-2.5-pro"). */
  model?: string;
  /** Override provider alias for lineage tagging (e.g. "opencode:go_deepseek"). */
  provider?: string;
  /** Run-level metadata for tagging findings. */
  runId: string;
  round: number;
  promptVersion: string; // e.g., "review-v1.0"
  /** Filename (not full path) of the review prompt to load from promptDir. */
  reviewPromptFile?: string;
}

/**
 * Read prompt template + diff, build full reviewer prompt.
 */
async function buildReviewPrompt(
  diffPath: string,
  promptDir: string,
  reviewPromptFile = "review-code-v1.0.md",
): Promise<string> {
  const template = await readFile(join(promptDir, reviewPromptFile), "utf-8");
  const diff = await readFile(diffPath, "utf-8");
  return `${template}\n${diff}`;
}

/**
 * Augment a parsed JSON finding object with run-level metadata.
 * Defaults missing fields per Finding schema. Returns Finding-shaped object.
 */
function wrapAsFinding(
  raw: Record<string, unknown>,
  opts: DispatchOptions & { sequenceIndex: number },
): Finding {
  const severityNormalized: Severity = parseSeverity(String(raw.severity_raw ?? "P2"));
  const parsedAttrs = parseSeverityAttrs(raw as Record<string, unknown>);

  const effectiveProvider = (opts.provider ?? PROVIDER) as ProviderEntry;
  const findingId = `${opts.runId}-r${opts.round}-${effectiveProvider}-${opts.sequenceIndex}`;
  const region = getRegion(effectiveProvider) ?? "western";

  return {
    finding_id: findingId,
    run_id: opts.runId,
    round: opts.round,
    prompt_version: opts.promptVersion,

    provider: effectiveProvider,
    lineage: getLineage(effectiveProvider) ?? "google",
    lineage_region: region,
    model_id: opts.model ?? MODEL_ID,
    invocation_params: {
      temperature: null,
      max_tokens: null,
      seed: null,
    } satisfies InvocationParams,

    severity_raw: String(raw.severity_raw ?? ""),
    severity_normalized: severityNormalized,
    severity_calibrated: severityNormalized, // Phase 2: no per-vendor offset (google offset = 0)
    severity_attrs: parsedAttrs.attrs,
    ...(parsedAttrs.coercions.length > 0 ? { schema_coercions: parsedAttrs.coercions } : {}),

    is_holistic: Boolean(raw.is_holistic ?? false),
    file_path_hash: "", // Phase 2: skip hashing for telemetry; populated in Phase 6
    file_path: raw.file_path as string | undefined,
    line: typeof raw.line === "number" ? raw.line : undefined,

    title: String(raw.title ?? "(untitled)"),
    evidence: String(raw.evidence ?? ""),
    explanation: String(raw.explanation ?? ""),
    suggested_fix: raw.suggested_fix as string | undefined,
    confidence: typeof raw.confidence === "number" ? raw.confidence : 0.5,

    mechanically_verifiable: Boolean(raw.mechanically_verifiable ?? false),
    verification_class: raw.verification_class as VerificationClass | undefined,

    channel: "content",
    finding_kind: String(raw.finding_kind ?? raw.category ?? "other"),
  };
}

/**
 * Invoke `opencode run -m <model> --dangerously-skip-permissions` with the
 * review prompt via stdin. Returns raw stdout text (caller parses).
 *
 * Stderr may contain ANSI warnings; captured but not surfaced on exit 0.
 */
// CWD isolation: subprocess spawns in a fresh empty temp dir. --dangerously-skip-permissions
// auto-approves all tool use; isolation ensures prompt-injected reads see nothing sensitive.
async function invokeOpencodeSubprocess(prompt: string, model: string, silenceMs: number): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "konsensu-opencode-"));
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "opencode",
      ["run", "-m", model, "--dangerously-skip-permissions"],
      {
        stdio: ["pipe", "pipe", "pipe"],
        cwd,
        env: getCleanEnv(),
      },
    );
    const cleanup = () => rm(cwd, { recursive: true, force: true }).catch(() => {});

    let stdout = "";
    let stderr = "";
    const heart = createHeartbeatTimer(silenceMs, () => {
      proc.kill("SIGTERM");
      cleanup();
      reject(new Error(`opencode subprocess silent for ${silenceMs}ms (heartbeat timeout)`));
    });

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
      heart.beat();
    });
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
      heart.beat();
    });
    proc.on("close", (code) => {
      heart.stop();
      cleanup();
      if (code !== 0) {
        reject(new Error(`opencode exit ${code}: ${stderr.slice(0, 500)}`));
      } else {
        resolve(stdout);
      }
    });
    proc.on("error", (err) => {
      heart.stop();
      cleanup();
      reject(err);
    });

    proc.stdin.write(prompt);
    proc.stdin.end();
  });
}

/**
 * Dispatch the OpenCode reviewer against a PR diff. Returns parsed findings.
 *
 * @param diffPath Absolute path to the PR diff (.patch file)
 * @param promptDir Directory containing prompt templates (e.g., repo-root/prompts)
 * @param opts Dispatch options including run/round metadata
 */
export async function dispatchOpencode(
  diffPath: string,
  promptDir: string,
  opts: DispatchOptions,
): Promise<Finding[]> {
  const model = opts.model ?? MODEL_ID;
  const effectiveProvider = (opts.provider ?? PROVIDER) as ProviderEntry;

  let raw: string;
  if (opts.mockFixturePath) {
    raw = await readFile(opts.mockFixturePath, "utf-8");
  } else {
    const prompt = await buildReviewPrompt(diffPath, promptDir, opts.reviewPromptFile);
    const timeout = opts.timeoutMs ?? computeTimeout(effectiveProvider, prompt.length);
    raw = await invokeOpencodeSubprocess(prompt, model, timeout);
  }

  if (!opts.mockFixturePath) {
    void persistRawOutput(opts.runId, opts.round, effectiveProvider, raw);
  }

  // Tolerant parse: handles single-line JSONL, multi-line pretty-print JSON,
  // chatty preamble, ANSI escape sequences, and opencode `> build` status
  // headers via balanced-bracket scanner. effectiveProvider already declared
  // earlier in this function for timeout-policy class lookup.
  const result = extract_jsonl<Record<string, unknown>>(raw);

  for (const err of result.parseErrors) {
    console.warn(
      `[${effectiveProvider}] JSON.parse failed on block ${err.index} (${err.error}); preview: ${err.preview.slice(0, 80)}`,
    );
  }

  // Post-parse summary warn: only fire if there's substantive content but
  // zero findings — silent failure mode. Skip if input is just status headers
  // / ANSI noise (no real prose), which is "no bugs found" territory.
  const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;
  const STATUS_HEADER_RE = /^>.*$/gm;
  const substantiveContent = raw
    .replace(ANSI_RE, "")
    .replace(STATUS_HEADER_RE, "")
    .trim();
  if (result.objects.length === 0 && substantiveContent.length > 0) {
    console.warn(
      `[${effectiveProvider}] dispatch returned 0 findings from ${substantiveContent.length} chars of substantive output and ${result.blocksFound} balanced JSON blocks (${result.parseErrors.length} parse errors). Provider likely returned non-JSON content (rate-limit page, error prose, malformed-escape JSON). Check raw output before treating as 'no bugs found'.`,
    );
  }

  return result.objects.map((obj, sequenceIndex) =>
    wrapAsFinding(obj, { ...opts, sequenceIndex }),
  );
}
