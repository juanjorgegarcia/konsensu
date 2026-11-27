/**
 * Codex dispatcher — invokes `codex exec --full-auto --sandbox read-only
 * --output-last-message <tempfile>` and parses JSONL output into Finding[].
 *
 * Per ADR 009 (konsensu owns CLI invocation, not orchestrate.sh probe-single).
 *
 * Why --output-last-message instead of stdout: codex stdout is polluted with
 * a banner header, echoed prompt, inline stderr ERROR messages, a "tokens
 * used" summary line, and a duplicate of the JSONL output. The
 * --output-last-message flag writes only the model's final message cleanly to
 * a file, which is the only reliable parse target. Empirically verified
 * 2026-05-01 on codex v0.125.0.
 *
 * Sandbox is read-only (not workspace-write from the original plan): reviewers
 * don't write anything. workspace-write is reserved for Phase 4 fix
 * dispatchers.
 *
 * Modes:
 *   - real: spawn `codex exec` subprocess, read tempfile on exit 0
 *   - mock: read JSONL from fixture file (for integration tests without LLM calls)
 */

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { getCleanEnv } from "./env.ts";

import type { Finding, InvocationParams, ProviderEntry, Severity, VerificationClass } from "./types.ts";
import { parseSeverityAttrs } from "./parse-severity-attrs.ts";
import { parseSeverity } from "./severity-numeric.ts";
import { getLineage, getRegion } from "./lineage-region-map.ts";

import { computeTimeout } from "./timeout-policy.ts";
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
import { persistRawOutput } from "./raw-output.ts";

const PROVIDER: ProviderEntry = "codex";
const MODEL_ID = "gpt-5.5"; // approximate; CLI may resolve differently per ~/.codex/config.toml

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
 * Parse one JSONL line into a Finding, augmenting with run-level metadata.
 * Lenient: skips malformed lines, defaults missing fields.
 */
function parseFindingLine(
  line: string,
  opts: DispatchOptions & { lineIndex: number },
): Finding | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(trimmed) as Record<string, unknown>;
  } catch (err) {
    console.warn(
      `[${PROVIDER}] JSON.parse failed on line ${opts.lineIndex} (${(err as Error).message.slice(0, 60)}); preview: ${trimmed.slice(0, 80)}`,
    );
    return null;
  }

  const severityNormalized: Severity = parseSeverity(String(raw.severity_raw ?? "P2"));

  const parsedAttrs = parseSeverityAttrs(raw as Record<string, unknown>);

  const findingId = `${opts.runId}-r${opts.round}-${PROVIDER}-${opts.lineIndex}`;
  const region = getRegion(PROVIDER) ?? "western";

  return {
    finding_id: findingId,
    run_id: opts.runId,
    round: opts.round,
    prompt_version: opts.promptVersion,

    provider: PROVIDER,
    lineage: getLineage(PROVIDER) ?? "openai",
    lineage_region: region,
    model_id: opts.model ?? MODEL_ID,
    invocation_params: {
      temperature: null,
      max_tokens: null,
      seed: null,
    } satisfies InvocationParams,

    severity_raw: String(raw.severity_raw ?? ""),
    severity_normalized: severityNormalized,
    severity_calibrated: severityNormalized, // Phase 2: no per-vendor offset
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
 * Invoke `codex exec` with the review prompt via stdin. Writes model output
 * to a tempfile (avoiding polluted stdout) and resolves with the file path.
 *
 * A benign stderr line "failed to record rollout items: thread ... not found"
 * may appear on exit 0 — we only reject on non-zero exit code.
 */
// CWD isolation: subprocess spawns in a fresh empty temp dir so --sandbox read-only
// is complemented by an empty working directory — prompt-injected reads see nothing.
async function invokeCodexSubprocess(
  prompt: string,
  model: string,
  silenceMs: number,
  outputPath: string,
): Promise<void> {
  const cwd = await mkdtemp(join(tmpdir(), "konsensu-codex-"));
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "codex",
      [
        "exec",
        "--skip-git-repo-check",
        "--full-auto",
        "--sandbox", "read-only",
        "--model", model,
        "--output-last-message", outputPath,
        "-",
      ],
      {
        // stdin: pipe (we send prompt); stdout: ignore (polluted); stderr: pipe (error reporting only)
        stdio: ["pipe", "ignore", "pipe"],
        cwd,
        env: getCleanEnv(),
      },
    );
    const cleanup = () => rm(cwd, { recursive: true, force: true }).catch(() => {});

    let stderr = "";
    // codex stdio uses stdout: "ignore" (model output goes to the tempfile via
    // --output-last-message, not stdout). Heartbeat fires only on stderr
    // activity. Empirically codex emits sufficient stderr progress
    // ("thread spawned", session events, error reporting) during long runs to
    // keep the heartbeat alive. If a future codex version goes silent on
    // stderr while writing the tempfile for >silenceMs, the heartbeat would
    // SIGTERM a productive process — investigate by polling the tempfile mtime
    // as a secondary liveness signal.
    const heart = createHeartbeatTimer(silenceMs, () => {
      proc.kill("SIGTERM");
      cleanup();
      reject(new Error(`codex subprocess silent for ${silenceMs}ms (heartbeat timeout)`));
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
      heart.beat();
    });
    proc.on("close", (code) => {
      heart.stop();
      cleanup();
      if (code !== 0) {
        reject(new Error(`codex exit ${code}: ${stderr.slice(0, 500)}`));
      } else {
        resolve();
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
 * Dispatch the Codex reviewer against a PR diff. Returns parsed findings.
 *
 * @param diffPath Absolute path to the PR diff (.patch file)
 * @param promptDir Directory containing prompt templates (e.g., repo-root/prompts)
 * @param opts Dispatch options including run/round metadata
 */
export async function dispatchCodex(
  diffPath: string,
  promptDir: string,
  opts: DispatchOptions,
): Promise<Finding[]> {
  const model = opts.model ?? MODEL_ID;

  let raw: string;
  if (opts.mockFixturePath) {
    raw = await readFile(opts.mockFixturePath, "utf-8");
  } else {
    const outputPath = join(tmpdir(), `konsensu-codex-${randomUUID()}.jsonl`);
    try {
      const prompt = await buildReviewPrompt(diffPath, promptDir, opts.reviewPromptFile);
      const timeout = opts.timeoutMs ?? computeTimeout(PROVIDER, prompt.length);
      await invokeCodexSubprocess(prompt, model, timeout, outputPath);
      raw = await readFile(outputPath, "utf-8");
    } finally {
      // Always clean up tempfile — even on parse error or process error.
      // Tempfile may not exist if subprocess failed before --output-last-message wrote it; suppress that case.
      await unlink(outputPath).catch(() => {});
    }
  }

  if (!opts.mockFixturePath) {
    void persistRawOutput(opts.runId, opts.round, PROVIDER, raw);
  }

  // Parse JSONL — strip any code-fence wrappers the model might add despite instructions
  const cleaned = raw
    .replace(/```(?:json|jsonl)?\n?/g, "")
    .replace(/```/g, "");

  const findings: Finding[] = [];
  const lines = cleaned.split("\n");
  let nonEmptyLineCount = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.trim()) nonEmptyLineCount++;
    const finding = parseFindingLine(lines[i]!, { ...opts, lineIndex: i });
    if (finding) findings.push(finding);
  }
  if (findings.length === 0 && nonEmptyLineCount > 0) {
    console.warn(
      `[${PROVIDER}] dispatch returned 0 findings from ${nonEmptyLineCount} non-empty lines — provider likely returned non-JSONL content (rate-limit page, error prose, truncated output). Check raw output before treating as 'no bugs found'.`,
    );
  }
  return findings;
}
