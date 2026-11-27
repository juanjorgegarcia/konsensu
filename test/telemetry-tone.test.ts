/**
 * End-to-end test: tone attributes reach telemetry.jsonl — Task 5, review-tone v1.
 *
 * Tests that `konsensu.tone` and `konsensu.tone_intensity` are present on the
 * run-total span when recordSpan is called with tone attributes.
 *
 * Does NOT run consensus-review.ts end-to-end (that would require live providers
 * or fixture setup). Instead exercises the telemetry pipeline directly, mirroring
 * the pattern in consensus-review.ts lines ~1161-1183.
 */
import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { recordSpan } from "../lib/telemetry.ts";
import type { TelemetrySpan } from "../lib/types.ts";

const TEST_RUN_ID = "test-telemetry-tone";
const RUNS_DIR = "runs";

describe("telemetry — tone attributes", () => {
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

  test("recordSpan writes konsensu.tone and konsensu.tone_intensity attributes", async () => {
    const span: TelemetrySpan = {
      trace_id: TEST_RUN_ID,
      span_id: "tone-span-01",
      name: "run-total",
      start_time: new Date().toISOString(),
      end_time: new Date().toISOString(),
      attributes: {
        "gen_ai.request.model": "konsensu-orchestrator",
        "gen_ai.usage.input_tokens": 0,
        "gen_ai.usage.output_tokens": 0,
        "gen_ai.response.finish_reason": "converged",
        "konsensu.run.id": TEST_RUN_ID,
        "konsensu.round.number": 1,
        "konsensu.reviewer.lineage": "orchestrator",
        "konsensu.reviewer.region": "western",
        "konsensu.findings.count": 3,
        "konsensu.findings.is_holistic_count": 0,
        "konsensu.tokens_estimated": false,
        "konsensu.tone": "caveman",
        "konsensu.tone_intensity": "ultra",
      },
    };

    await recordSpan(TEST_RUN_ID, span);

    const content = await readFile(telemetryFile, "utf-8");
    const spans = content
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as TelemetrySpan);

    const hasToneAttr = spans.some(
      (s) =>
        s.attributes?.["konsensu.tone"] === "caveman" &&
        s.attributes?.["konsensu.tone_intensity"] === "ultra",
    );
    expect(hasToneAttr).toBe(true);
  });

  test("recordSpan without tone attributes — older spans remain valid (back-compat)", async () => {
    // Spans from per-provider review steps won't have tone attrs (optional fields).
    const span: TelemetrySpan = {
      trace_id: TEST_RUN_ID,
      span_id: "no-tone-span",
      name: "review-provider",
      start_time: new Date().toISOString(),
      end_time: new Date().toISOString(),
      attributes: {
        "gen_ai.request.model": "claude-sonnet-4-5",
        "gen_ai.usage.input_tokens": 500,
        "gen_ai.usage.output_tokens": 200,
        "gen_ai.response.finish_reason": "stop",
        "konsensu.run.id": TEST_RUN_ID,
        "konsensu.round.number": 1,
        "konsensu.reviewer.lineage": "anthropic",
        "konsensu.reviewer.region": "western",
        "konsensu.findings.count": 2,
        "konsensu.findings.is_holistic_count": 0,
        "konsensu.tokens_estimated": true,
        // NO tone attrs — intentional
      },
    };

    await recordSpan(TEST_RUN_ID, span);

    const content = await readFile(telemetryFile, "utf-8");
    const spans = content
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as TelemetrySpan);

    // Should write successfully; tone attrs absent = undefined, not an error.
    expect(spans).toHaveLength(1);
    expect(spans[0]!.attributes["konsensu.tone"]).toBeUndefined();
    expect(spans[0]!.attributes["konsensu.tone_intensity"]).toBeUndefined();
  });

  test("tone = narrative writes the correct attribute value", async () => {
    const span: TelemetrySpan = {
      trace_id: TEST_RUN_ID,
      span_id: "narrative-tone-span",
      name: "run-total",
      start_time: new Date().toISOString(),
      end_time: new Date().toISOString(),
      attributes: {
        "gen_ai.request.model": "konsensu-orchestrator",
        "gen_ai.usage.input_tokens": 0,
        "gen_ai.usage.output_tokens": 0,
        "gen_ai.response.finish_reason": "converged",
        "konsensu.run.id": TEST_RUN_ID,
        "konsensu.round.number": 1,
        "konsensu.reviewer.lineage": "orchestrator",
        "konsensu.reviewer.region": "western",
        "konsensu.findings.count": 0,
        "konsensu.findings.is_holistic_count": 0,
        "konsensu.tokens_estimated": false,
        "konsensu.tone": "narrative",
        "konsensu.tone_intensity": "full",
      },
    };

    await recordSpan(TEST_RUN_ID, span);

    const content = await readFile(telemetryFile, "utf-8");
    const parsed = JSON.parse(content.trim()) as TelemetrySpan;
    expect(parsed.attributes["konsensu.tone"]).toBe("narrative");
    expect(parsed.attributes["konsensu.tone_intensity"]).toBe("full");
  });
});
