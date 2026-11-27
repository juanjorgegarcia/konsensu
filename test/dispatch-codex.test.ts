import { describe, expect, test, spyOn } from "bun:test";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { dispatchCodex } from "../lib/dispatch-codex.ts";

const OPTS = {
  runId: "test-run",
  round: 1,
  promptVersion: "review-v1.0",
};

const FIXTURE_LINE = JSON.stringify({
  severity_raw: "P1",
  category: "logic",
  code_path_type: "other",
  scope: "function",
  specificity: "high",
  is_holistic: false,
  file_path: "src/worker.ts",
  line: 26,
  title: "Race condition in cleanup",
  evidence: "setTimeout(() => { await cleanup(); }, 100); return;",
  explanation: "Async work fires after function returns; caller has no completion signal",
  confidence: 0.92,
  mechanically_verifiable: false,
});

async function withFixture(content: string, fn: (path: string) => Promise<void>) {
  const path = join(tmpdir(), `dispatch-codex-test-${randomUUID()}.jsonl`);
  await writeFile(path, content, "utf-8");
  try {
    await fn(path);
  } finally {
    await unlink(path).catch(() => {});
  }
}

describe("dispatchCodex — mock mode", () => {
  test("returns parsed findings from fixture", async () => {
    await withFixture(`${FIXTURE_LINE}\n`, async (fixturePath) => {
      const findings = await dispatchCodex("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.provider).toBe("codex");
      expect(findings[0]!.lineage).toBe("openai");
      expect(findings[0]!.severity_normalized).toBe("P1");
      expect(findings[0]!.title).toBe("Race condition in cleanup");
    });
  });

  test("strips code-fence wrappers before parsing", async () => {
    const fenced = `\`\`\`json\n${FIXTURE_LINE}\n\`\`\`\n`;
    await withFixture(fenced, async (fixturePath) => {
      const findings = await dispatchCodex("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.title).toBe("Race condition in cleanup");
    });
  });

  test("unknown severity defaults to P2", async () => {
    const line = JSON.stringify({ ...JSON.parse(FIXTURE_LINE), severity_raw: "IMPORTANT" });
    await withFixture(`${line}\n`, async (fixturePath) => {
      const findings = await dispatchCodex("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings[0]!.severity_normalized).toBe("P2");
    });
  });

  test("malformed JSON lines are skipped with warning", async () => {
    const content = `not valid json\n${FIXTURE_LINE}\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchCodex("", "", { ...OPTS, mockFixturePath: fixturePath });
        expect(findings).toHaveLength(1);
      });
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("JSON.parse failed"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("all-garbage fixture triggers post-loop summary warning", async () => {
    // ADR 015: assert the actual signal — the post-loop "0 findings" warn
    // must fire when every non-empty line fails JSON.parse.
    const content = `not valid json\nstill garbage\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchCodex("", "", { ...OPTS, mockFixturePath: fixturePath });
        expect(findings).toHaveLength(0);
      });
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("dispatch returned 0 findings"))).toBe(true);
      expect(calls.some((m) => m.includes("JSON.parse failed"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("empty fixture returns empty array", async () => {
    await withFixture("", async (fixturePath) => {
      const findings = await dispatchCodex("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(0);
    });
  });
});
