import { describe, expect, test, afterEach, spyOn } from "bun:test";
import { mkdir, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { persistRawOutput } from "../lib/raw-output.ts";

const TEST_RUNS = "runs";

async function cleanupRun(runId: string) {
  await rm(join(TEST_RUNS, runId), { recursive: true, force: true }).catch(() => {});
}

describe("persistRawOutput", () => {
  const cleanup: string[] = [];

  afterEach(async () => {
    for (const id of cleanup.splice(0)) await cleanupRun(id);
    delete process.env["KONSENSU_PERSIST_RAW"];
  });

  test("writes raw output to runs/<runId>/round-<N>/raw/<provider>.txt", async () => {
    const runId = `test-persist-${randomUUID()}`;
    cleanup.push(runId);

    await persistRawOutput(runId, 2, "claude", "raw stdout content");

    const expected = join("runs", runId, "round-2", "raw", "claude.txt");
    expect(existsSync(expected)).toBe(true);
    expect(await readFile(expected, "utf-8")).toBe("raw stdout content");
  });

  test("sanitizes provider name with colons (e.g., ollama:deepseek_r1)", async () => {
    const runId = `test-sanitize-${randomUUID()}`;
    cleanup.push(runId);

    await persistRawOutput(runId, 1, "ollama:deepseek_r1", "hello");

    const expected = join("runs", runId, "round-1", "raw", "ollama_deepseek_r1.txt");
    expect(existsSync(expected)).toBe(true);
  });

  test("skips when runId is empty (mock/test mode)", async () => {
    await persistRawOutput("", 1, "claude", "should not write");
    // No assertion needed beyond "did not throw"; verify no errant runs/ dir was created
    // (would be at runs//round-1/raw/claude.txt which is invalid path on most FS)
  });

  test("does NOT crash on filesystem errors (graceful warning)", async () => {
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});

    // Force a path that would fail mkdir on most filesystems (NUL char in name)
    // by making the helper see an invalid runId; on Windows colon would also fail.
    // Use a runId that would resolve to an invalid path component.
    const runId = "test\0with-null-char";

    // Should not throw
    await persistRawOutput(runId, 1, "claude", "content");

    // Audible-failure thesis: warn MUST fire so the failure is not silent.
    // A future refactor that drops the warn line would otherwise pass this test.
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0] ?? "").toContain("[raw-output]");

    // Restore
    warnSpy.mockRestore();
  });

  test("channel suffix appended when channel arg provided (§4 criterion c)", async () => {
    const runId = `test-channel-${randomUUID()}`;
    cleanup.push(runId);

    await persistRawOutput(runId, 3, "openrouter:free_minimax", "content bytes", "content");
    await persistRawOutput(runId, 3, "openrouter:free_minimax", "reasoning bytes", "reasoning");

    const contentFile = join("runs", runId, "round-3", "raw", "openrouter_free_minimax-content.txt");
    const reasoningFile = join("runs", runId, "round-3", "raw", "openrouter_free_minimax-reasoning.txt");
    expect(existsSync(contentFile)).toBe(true);
    expect(existsSync(reasoningFile)).toBe(true);
    expect(await readFile(contentFile, "utf-8")).toBe("content bytes");
    expect(await readFile(reasoningFile, "utf-8")).toBe("reasoning bytes");
  });

  test("KONSENSU_PERSIST_RAW=0 disables persistence", async () => {
    const runId = `test-env-${randomUUID()}`;
    cleanup.push(runId);
    process.env["KONSENSU_PERSIST_RAW"] = "0";

    await persistRawOutput(runId, 1, "claude", "content");

    const expected = join("runs", runId, "round-1", "raw", "claude.txt");
    expect(existsSync(expected)).toBe(false);
  });
});
