import { expect, test, describe, beforeEach, afterEach } from "bun:test";
import { rm, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { recordSpan } from "../lib/telemetry.ts";
import type { TelemetrySpan } from "../lib/types.ts";

const TEST_RUN_ID = "test-run-telemetry";
const RUNS_DIR = "runs";

describe("Telemetry (TDD)", () => {
  const runDir = join(RUNS_DIR, TEST_RUN_ID);
  const telemetryFile = join(runDir, "telemetry.jsonl");

  beforeEach(async () => {
    try {
      await rm(runDir, { recursive: true, force: true });
    } catch {}
  });

  afterEach(async () => {
    try {
      await rm(runDir, { recursive: true, force: true });
    } catch {}
  });

  test("recordSpan writes a JSONL line to the run directory", async () => {
    const span: TelemetrySpan = {
      trace_id: "trace-123",
      span_id: "span-456",
      name: "review-provider",
      start_time: new Date().toISOString(),
      end_time: new Date().toISOString(),
      attributes: {
        "gen_ai.request.model": "claude-3-5-sonnet-20240620",
        "gen_ai.usage.input_tokens": 100,
        "gen_ai.usage.output_tokens": 50,
        "gen_ai.response.finish_reason": "stop",
        "konsensu.run.id": TEST_RUN_ID,
        "konsensu.round.number": 1,
        "konsensu.reviewer.lineage": "anthropic",
        "konsensu.reviewer.region": "western",
        "konsensu.findings.count": 2,
        "konsensu.findings.is_holistic_count": 0,
        "konsensu.tokens_estimated": true,
      }
    };

    await recordSpan(TEST_RUN_ID, span);

    const content = await readFile(telemetryFile, "utf-8");
    const lines = content.trim().split("\n");
    expect(lines).toHaveLength(1);
    
    const parsed = JSON.parse(lines[0]!) as TelemetrySpan;
    expect(parsed.attributes["konsensu.run.id"]).toBe(TEST_RUN_ID);
    expect(parsed.attributes["konsensu.findings.count"]).toBe(2);
  });

  test("multiple calls append lines to the same file", async () => {
    const spanBase = {
      trace_id: "trace-123",
      name: "review-provider",
      start_time: new Date().toISOString(),
      end_time: new Date().toISOString(),
      attributes: {
        "gen_ai.request.model": "test-model",
        "gen_ai.usage.input_tokens": 0,
        "gen_ai.usage.output_tokens": 0,
        "gen_ai.response.finish_reason": "stop",
        "konsensu.run.id": TEST_RUN_ID,
        "konsensu.round.number": 1,
        "konsensu.reviewer.lineage": "test",
        "konsensu.reviewer.region": "western" as const,
        "konsensu.findings.count": 0,
        "konsensu.findings.is_holistic_count": 0,
        "konsensu.tokens_estimated": true,
      }
    };

    await recordSpan(TEST_RUN_ID, { ...spanBase, span_id: "s1" } as TelemetrySpan);
    await recordSpan(TEST_RUN_ID, { ...spanBase, span_id: "s2" } as TelemetrySpan);

    const content = await readFile(telemetryFile, "utf-8");
    const lines = content.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]!).span_id).toBe("s1");
    expect(JSON.parse(lines[1]!).span_id).toBe("s2");
  });
});
