/**
 * Streaming-edge-case tests for dispatch-ollama and dispatch-openrouter.
 *
 * Covers konsensu-flagged bugs from PR #28 review (run b8d38cd0):
 *   - c1/c21: Final NDJSON line lost if not newline-terminated (ollama)
 *   - c2/c20: Final SSE event lost if not double-newline terminated (openrouter)
 *   - c0:     OpenRouter delta.reasoning / delta.reasoning_content silently dropped
 *   - c15:    Ollama in-stream `error` field silently ignored
 *   - c16:    OpenRouter SSE in-stream `error` event silently ignored
 *   - c18-c25: resp.body null assertion fix (explicit null check)
 *   - c26:    Heartbeat-timeout AbortError surfaces as descriptive Error
 *
 * Strategy: tests exercise pure parser helpers (processOllamaStreamLine,
 * processOpenrouterSseEvent) directly. The full HTTP path is covered by
 * existing smoke fixtures + dogfood runs; pure-function tests here are
 * deterministic and fast.
 */

import { describe, expect, test } from "bun:test";

import { processOllamaStreamLine } from "../lib/dispatch-ollama.ts";
import { processOpenrouterSseEvent } from "../lib/dispatch-openrouter.ts";
import type { SseAccumulated } from "../lib/dispatch-openrouter.ts";

const EMPTY: SseAccumulated = { content: "", reasoning: "" };

function wrap(s: string): SseAccumulated {
  return { content: s, reasoning: "" };
}

describe("processOllamaStreamLine — final-buffer drain & in-stream error", () => {
  test("appends `response` field to accumulator", () => {
    const out = processOllamaStreamLine(
      JSON.stringify({ response: "hello", done: false }),
      "",
    );
    expect(out).toBe("hello");
  });

  test("preserves accumulator when line is empty", () => {
    expect(processOllamaStreamLine("", "previous")).toBe("previous");
    expect(processOllamaStreamLine("   \t  ", "previous")).toBe("previous");
  });

  test("tolerates malformed JSON (matches existing convention)", () => {
    // Pre-existing parser tolerated malformed lines silently; tests lock in.
    expect(processOllamaStreamLine("{broken json", "abc")).toBe("abc");
  });

  test("throws on in-stream error field (Ollama emits errors with HTTP 200)", () => {
    expect(() =>
      processOllamaStreamLine(
        JSON.stringify({ error: "model 'nonexistent' not found, pull first" }),
        "",
      ),
    ).toThrow(/in-stream error.*model 'nonexistent' not found/);
  });

  test("ignores empty error string (don't throw on falsy error)", () => {
    expect(processOllamaStreamLine(JSON.stringify({ error: "" }), "abc")).toBe("abc");
  });

  test("simulates final-buffer drain: line not newline-terminated still parsed", () => {
    // The full invokeOllamaApi calls this on `buffer` after `done` if buffer.trim()
    // exists. This test confirms a valid JSON object inside that buffer is parsed.
    const finalChunk = JSON.stringify({ response: "[final-chunk]", done: true });
    const out = processOllamaStreamLine(finalChunk, "earlier-output ");
    expect(out).toBe("earlier-output [final-chunk]");
  });
});

describe("processOpenrouterSseEvent — drain + reasoning + in-stream error", () => {
  const provider = "openrouter:paid_reasoning_east" as const;
  const modelId = "deepseek/deepseek-v3.2-speciale";

  test("appends delta.content to content buffer", () => {
    const event = `data: ${JSON.stringify({ choices: [{ delta: { content: "hello" } }] })}`;
    const out = processOpenrouterSseEvent(event, EMPTY, provider, modelId);
    expect(out.content).toBe("hello");
    expect(out.reasoning).toBe("");
  });

  test("ignores [DONE] sentinel", () => {
    const out = processOpenrouterSseEvent("data: [DONE]", wrap("abc"), provider, modelId);
    expect(out.content).toBe("abc");
  });

  test("appends delta.reasoning to reasoning buffer (regression: konsensu c0)", () => {
    // Some reasoning models emit answer text in `reasoning` rather than `content`.
    // Old parser dropped this silently → empty raw output → 0 findings.
    const event = `data: ${JSON.stringify({
      choices: [{ delta: { reasoning: "step 1: analyze; finding: P1 issue at L42" } }],
    })}`;
    const out = processOpenrouterSseEvent(event, EMPTY, provider, modelId);
    expect(out.reasoning).toContain("step 1: analyze");
    expect(out.reasoning).toContain("finding: P1 issue at L42");
    expect(out.content).toBe("");
  });

  test("appends delta.reasoning_content variant to reasoning buffer", () => {
    const event = `data: ${JSON.stringify({
      choices: [{ delta: { reasoning_content: "alt-channel reasoning text" } }],
    })}`;
    const out = processOpenrouterSseEvent(event, EMPTY, provider, modelId);
    expect(out.reasoning).toBe("alt-channel reasoning text");
    expect(out.content).toBe("");
  });

  test("routes content and reasoning to separate buffers when both present", () => {
    const event = `data: ${JSON.stringify({
      choices: [{ delta: { content: "answer-A", reasoning: " thought-B" } }],
    })}`;
    const out = processOpenrouterSseEvent(event, EMPTY, provider, modelId);
    expect(out.content).toBe("answer-A");
    expect(out.reasoning).toBe(" thought-B");
  });

  test("throws on in-stream error event (HTTP 200 but error mid-stream)", () => {
    const event = `data: ${JSON.stringify({
      error: { message: "rate limit exceeded mid-stream", code: 429 },
    })}`;
    expect(() => processOpenrouterSseEvent(event, EMPTY, provider, modelId)).toThrow(
      /in-stream error.*rate limit exceeded mid-stream/,
    );
  });

  test("throws on in-stream error without message (uses JSON fallback)", () => {
    const event = `data: ${JSON.stringify({ error: { code: "internal_error" } })}`;
    expect(() => processOpenrouterSseEvent(event, EMPTY, provider, modelId)).toThrow(
      /in-stream error.*internal_error/,
    );
  });

  test("tolerates malformed JSON in data line", () => {
    const out = processOpenrouterSseEvent("data: {broken", wrap("previous"), provider, modelId);
    expect(out.content).toBe("previous");
  });

  test("ignores non-data lines (event:, id:, comments)", () => {
    const event = `event: ping\nid: 42\n: heartbeat-comment`;
    const out = processOpenrouterSseEvent(event, wrap("kept"), provider, modelId);
    expect(out.content).toBe("kept");
  });

  test("simulates final-buffer drain: event without trailing \\n\\n still parsed", () => {
    // If server closes after `data: {...}` with no final blank line, the old
    // parser dropped the chunk. The full invokeOpenRouterApi now drains buffer
    // via this helper after the read-loop ends.
    const finalEvent = `data: ${JSON.stringify({
      choices: [{ delta: { content: "[final-token]" } }],
    })}`;
    const out = processOpenrouterSseEvent(finalEvent, wrap("earlier "), provider, modelId);
    expect(out.content).toBe("earlier [final-token]");
  });
});
