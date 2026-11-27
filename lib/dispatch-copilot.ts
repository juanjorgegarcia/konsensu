/**
 * Copilot dispatcher — invokes `copilot -p "" --output-format text -s
 * --allow-all-tools --no-ask-user --deny-tool=shell --deny-tool=write`
 * and parses JSONL output into Finding[].
 *
 * Per ADR 009 (konsensu owns CLI invocation, not orchestrate.sh probe-single).
 *
 * Why -p "": copilot CLI requires the -p flag for non-interactive mode; an
 * empty string causes the actual prompt to be read from stdin.
 *
 * Why --output-format text (not json): --output-format json emits a ~221KB
 * structured event log containing encrypted reasoning blobs, message_deltas,
 * and session events — not useful for finding extraction. text mode gives
 * clean JSONL on stdout, same as claude and gemini.
 *
 * Why -s / --silent: suppresses info chrome (headers, footers, progress
 * indicators) so stdout is pure agent response text.
 *
 * Why --allow-all-tools: REQUIRED for non-interactive mode. Without it,
 * copilot prompts for tool-use approval on each tool call and hangs.
 * This is the most agentic CLI in the konsensu fleet; tool gating is the
 * default interactive UX, not a safety guarantee.
 *
 * Why --no-ask-user: disables the ask_user tool, which would otherwise
 * block waiting for a human response in review pipelines.
 *
 * Why --deny-tool=shell --deny-tool=write (belt-and-suspenders): denies
 * have precedence over allow-all-tools. This enforces read-only review
 * behaviour — equivalent to codex --sandbox read-only and gemini
 * --approval-mode plan — while still satisfying the --allow-all-tools
 * requirement. The combination of --allow-all-tools + deny-tool is
 * intentional and non-contradictory; future readers should not remove
 * either side without understanding both.
 *
 * Why stdout (not tempfile like codex): copilot stdout with
 * --output-format text -s is clean JSONL — no banner, no echoed prompt,
 * no token summary. We parse stdout directly, same as claude and gemini.
 * The codex tempfile workaround was codex-specific and does not apply here.
 *
 * Empirical (2026-05-01): 23s on synthetic smoke fixture, exit 0, 3 clean
 * JSONL lines (P0 SQLi line 12, P1 race line 26, P1 MD5 line 41). Stderr
 * suppressed on exit 0.
 *
 * Modes:
 *   - real: spawn `copilot` subprocess with diff + prompt on stdin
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

import { computeTimeout } from "./timeout-policy.ts";
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
import { persistRawOutput } from "./raw-output.ts";

const PROVIDER: ProviderEntry = "copilot";
const MODEL_ID = "gpt-5.2"; // approximate; CLI may resolve differently per ~/.copilot/config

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
    lineage: getLineage(PROVIDER) ?? "github_copilot",
    lineage_region: region,
    model_id: opts.model ?? MODEL_ID,
    invocation_params: {
      temperature: null,
      max_tokens: null,
      seed: null,
    } satisfies InvocationParams,

    severity_raw: String(raw.severity_raw ?? ""),
    severity_normalized: severityNormalized,
    severity_calibrated: severityNormalized, // Phase 2: no per-vendor offset (github_copilot offset = 0)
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
 * Invoke copilot with the review prompt via stdin. Returns raw stdout text
 * (caller parses).
 *
 * Stderr may contain benign warnings; captured but not surfaced on exit 0.
 * Only non-zero exit triggers rejection.
 *
 * See module docstring for rationale behind each flag — especially the
 * --allow-all-tools + --deny-tool combination which is intentional.
 */
// CWD isolation: subprocess spawns in a fresh empty temp dir. --allow-all-tools
// enables the read tool; isolation ensures prompt-injected reads see nothing sensitive.
async function invokeCopilotSubprocess(prompt: string, silenceMs: number): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "konsensu-copilot-"));
  return new Promise((resolve, reject) => {
    const proc = spawn("copilot", [
      "-p", "",
      "--output-format", "text",
      "-s",
      "--allow-all-tools",
      "--no-ask-user",
      "--deny-tool=shell",
      "--deny-tool=write",
    ], {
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
      reject(new Error(`copilot subprocess silent for ${silenceMs}ms (heartbeat timeout)`));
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
        reject(new Error(`copilot exit ${code}: ${stderr.slice(0, 500)}`));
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
 * Dispatch the Copilot reviewer against a PR diff. Returns parsed findings.
 *
 * @param diffPath Absolute path to the PR diff (.patch file)
 * @param promptDir Directory containing prompt templates (e.g., repo-root/prompts)
 * @param opts Dispatch options including run/round metadata
 */
export async function dispatchCopilot(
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
    raw = await invokeCopilotSubprocess(prompt, timeout);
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
