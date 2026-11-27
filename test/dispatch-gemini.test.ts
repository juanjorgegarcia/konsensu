import { describe, expect, test, spyOn } from "bun:test";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { dispatchGemini } from "../lib/dispatch-gemini.ts";

const OPTS = {
  runId: "test-run",
  round: 1,
  promptVersion: "review-v1.0",
};

const FIXTURE_LINE = JSON.stringify({
  severity_raw: "P1",
  category: "security",
  code_path_type: "auth",
  scope: "function",
  specificity: "high",
  is_holistic: false,
  file_path: "src/auth.ts",
  line: 42,
  title: "MD5 password hash",
  evidence: "md5(password)",
  explanation: "MD5 is broken",
  confidence: 0.9,
  mechanically_verifiable: false,
});

async function withFixture(content: string, fn: (path: string) => Promise<void>) {
  const path = join(tmpdir(), `dispatch-gemini-test-${randomUUID()}.jsonl`);
  await writeFile(path, content, "utf-8");
  try {
    await fn(path);
  } finally {
    await unlink(path).catch(() => {});
  }
}

describe("dispatchGemini — mock mode", () => {
  test("returns parsed findings from fixture", async () => {
    await withFixture(`${FIXTURE_LINE}\n`, async (fixturePath) => {
      const findings = await dispatchGemini("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.provider).toBe("gemini");
      expect(findings[0]!.lineage).toBe("google");
      expect(findings[0]!.severity_normalized).toBe("P1");
      expect(findings[0]!.title).toBe("MD5 password hash");
    });
  });

  test("strips code-fence wrappers before parsing", async () => {
    const fenced = `\`\`\`json\n${FIXTURE_LINE}\n\`\`\`\n`;
    await withFixture(fenced, async (fixturePath) => {
      const findings = await dispatchGemini("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.title).toBe("MD5 password hash");
    });
  });

  test("unknown severity defaults to P2", async () => {
    const line = JSON.stringify({ ...JSON.parse(FIXTURE_LINE), severity_raw: "BOGUS_LEVEL" });
    await withFixture(`${line}\n`, async (fixturePath) => {
      const findings = await dispatchGemini("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings[0]!.severity_normalized).toBe("P2");
    });
  });

  test("malformed-prose lines before valid JSON are tolerated, valid JSON parsed", async () => {
    // After tolerant-parser refactor (PR-B), prose without `{...}` blocks is
    // skipped silently (it's not "garbage that failed JSON.parse" — it's just
    // preamble before the actual JSON). The valid JSON line still parses.
    const content = `not-json-at-all\n${FIXTURE_LINE}\n`;
    await withFixture(content, async (fixturePath) => {
      const findings = await dispatchGemini("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
    });
  });

  test("all-garbage fixture triggers post-loop summary warning", async () => {
    // ADR 009: the post-loop "0 findings from N chars" warn fires when
    // substantive content yields zero findings — the silent-failure-detection
    // signal that matters per project thesis. Per-block warns fire only when
    // a balanced `{...}` block fails to parse (post-PR-B refactor).
    const content = `not valid json\nstill garbage\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchGemini("", "", { ...OPTS, mockFixturePath: fixturePath });
        expect(findings).toHaveLength(0);
      });
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("dispatch returned 0 findings"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("empty fixture returns empty array", async () => {
    await withFixture("", async (fixturePath) => {
      const findings = await dispatchGemini("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(0);
    });
  });
});
