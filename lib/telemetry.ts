import { mkdir, appendFile } from "node:fs/promises";
import { join } from "node:path";
import type { TelemetrySpan } from "./types.ts";

const RUNS_DIR = "runs";

/**
 * Records a telemetry span for a specific run.
 * Spans are stored in JSONL format in the run directory.
 * 
 * Path: runs/<run_id>/telemetry.jsonl
 */
export async function recordSpan(runId: string, span: TelemetrySpan): Promise<void> {
  const runDir = join(RUNS_DIR, runId);
  const telemetryFile = join(runDir, "telemetry.jsonl");

  // Ensure directory exists
  try {
    await mkdir(runDir, { recursive: true });
  } catch {}

  // Append span as JSONL
  const line = JSON.stringify(span) + "\n";
  await appendFile(telemetryFile, line, "utf-8");
}
