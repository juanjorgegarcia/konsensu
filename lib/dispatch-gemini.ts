/**
 * Gemini dispatcher — invokes `gemini -p "" -o text --approval-mode yolo` and
 * parses JSONL output into Finding[].
 *
 * Per ADR 009 (konsensu owns CLI invocation, not orchestrate.sh probe-single).
 *
 * Why --approval-mode yolo (not plan): plan blocks for interactive tool-use
 * approval on large diffs (gemini triggers read-tool calls), causing 120s
 * timeout. yolo auto-approves all tool use.
 *
 * Security (yolo + CWD isolation): subprocess is spawned in a fresh empty
 * temp directory (mkdtemp). Even if yolo auto-approves a ReadFile call
 * triggered by prompt injection from a reviewed diff, the CWD contains
 * nothing sensitive — .env, source files, etc. are not accessible.
 * Docker sandbox (--sandbox flag) is the stronger fix but requires a pulled
 * image; CWD isolation is the fallback that works without Docker.
 *
 * Why stdout (not tempfile like codex): gemini stdout is clean JSONL — no
 * banner header, no echoed prompt, no duplicate output, no token summary line.
 * We can parse stdout directly, exactly like dispatch-claude.ts. Codex needed
 * the --output-last-message tempfile workaround specifically because its stdout
 * is polluted; that workaround does not apply here.
 *
 * Note: -p "" is REQUIRED — gemini CLI requires the -p flag; an empty string
 * causes the actual prompt to be read from stdin (per gemini CLI help: "appended
 * to input on stdin if any").
 *
 * Empirical (2026-05-01, gemini CLI 0.40.1): 20s on synthetic smoke fixture,
 * exit 0, 3 clean JSONL lines (P0 SQLi, P1 race, P1 MD5). Stderr may contain
 * benign warnings (e.g., "True color not detected", "Ripgrep not available").
 * These are suppressed on exit 0, same convention as the other dispatchers.
 *
 * Modes:
 *   - real: spawn `gemini` subprocess with diff + prompt on stdin
 *   - mock: read JSONL from fixture file (for integration tests without LLM calls)
 */

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Finding, InvocationParams, ProviderEntry, Severity, VerificationClass } from "./types.ts";
import { parseSeverityAttrs } from "./parse-severity-attrs.ts";
import { parseSeverity } from "./severity-numeric.ts";
import { getLineage, getRegion } from "./lineage-region-map.ts";
import { extract_jsonl } from "./parse-jsonl-tolerant.ts";
import { getCleanEnv } from "./env.ts";

import { computeTimeout } from "./timeout-policy.ts";
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
import { persistRawOutput } from "./raw-output.ts";

const PROVIDER: ProviderEntry = "gemini";
const MODEL_ID = "gemini-2.5-pro"; // approximate; CLI may resolve differently per ~/.gemini/... config

export interface DispatchOptions {
  /** Path to a JSONL fixture file. When set, skips real LLM invocation. */
  mockFixturePath?: string;
  /** Override timeout (default 120s). */
  timeoutMs?: number;
  /** Override model. */
  model?: string;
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

  const findingId = `${opts.runId}-r${opts.round}-${PROVIDER}-${opts.sequenceIndex}`;
  const region = getRegion(PROVIDER) ?? "western";

  return {
    finding_id: findingId,
    run_id: opts.runId,
    round: opts.round,
    prompt_version: opts.promptVersion,

    provider: PROVIDER,
    lineage: getLineage(PROVIDER) ?? "google",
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
 * Invoke `gemini -p "" -o text --approval-mode yolo` with the review prompt
 * via stdin. Returns raw stdout text (caller parses).
 *
 * Stderr may contain benign warnings on first run; captured but not surfaced
 * on exit 0. Only non-zero exit triggers rejection.
 */
// CWD isolation: subprocess spawns in a fresh empty temp dir so --approval-mode yolo
// file-reads see nothing sensitive even if the reviewed diff contains prompt injection.
async function invokeGeminiSubprocess(prompt: string, silenceMs: number): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "konsensu-gemini-"));
  return new Promise((resolve, reject) => {
    const proc = spawn("gemini", ["-p", "", "-o", "text", "--approval-mode", "yolo"], {
      stdio: ["pipe", "pipe", "pipe"],
      cwd,
      env: getCleanEnv(),
    });
    const cleanup = () => rm(cwd, { recursive: true, force: true }).catch(() => {});

    let stdout = "";
    let stderr = "";
    const heart = createHeartbeatTimer(silenceMs, () => {
      proc.kill("SIGTERM");
      cleanup();
      reject(new Error(`gemini subprocess silent for ${silenceMs}ms (heartbeat timeout)`));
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
        reject(new Error(`gemini exit ${code}: ${stderr.slice(0, 500)}`));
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
 * Dispatch the Gemini reviewer against a PR diff. Returns parsed findings.
 *
 * @param diffPath Absolute path to the PR diff (.patch file)
 * @param promptDir Directory containing prompt templates (e.g., repo-root/prompts)
 * @param opts Dispatch options including run/round metadata
 */
export async function dispatchGemini(
  diffPath: string,
  promptDir: string,
  opts: DispatchOptions,
): Promise<Finding[]> {
  let raw: string;
  if (opts.mockFixturePath) {
    raw = await readFile(opts.mockFixturePath, "utf-8");
  } else {
    const prompt = await buildReviewPrompt(diffPath, promptDir, opts.reviewPromptFile);
    const timeout = opts.timeoutMs ?? computeTimeout(PROVIDER, prompt.length);
    raw = await invokeGeminiSubprocess(prompt, timeout);
  }

  if (!opts.mockFixturePath) {
    void persistRawOutput(opts.runId, opts.round, PROVIDER, raw);
  }

  // Tolerant parse: handles single-line JSONL, multi-line pretty-print JSON,
  // chatty preamble, code fences via balanced-bracket scanner.
  const result = extract_jsonl<Record<string, unknown>>(raw);

  for (const err of result.parseErrors) {
    console.warn(
      `[${PROVIDER}] JSON.parse failed on block ${err.index} (${err.error}); preview: ${err.preview.slice(0, 80)}`,
    );
  }

  if (result.objects.length === 0 && raw.trim().length > 0) {
    console.warn(
      `[${PROVIDER}] dispatch returned 0 findings from ${raw.length} chars of output and ${result.blocksFound} balanced JSON blocks (${result.parseErrors.length} parse errors). Provider likely returned non-JSON content (rate-limit page, error prose, malformed-escape JSON). Check raw output before treating as 'no bugs found'.`,
    );
  }

  return result.objects.map((obj, sequenceIndex) =>
    wrapAsFinding(obj, { ...opts, sequenceIndex }),
  );
}
