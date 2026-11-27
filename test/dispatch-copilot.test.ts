import { describe, expect, test, spyOn } from "bun:test";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { dispatchCopilot } from "../lib/dispatch-copilot.ts";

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
  file_path: "src/auth/users.ts",
  line: 36,
  title: "MD5 used for password hashing",
  evidence: "crypto.createHash('md5').update(plaintext).digest('hex')",
  explanation: "MD5 is cryptographically broken; use bcrypt/argon2",
  confidence: 0.99,
  mechanically_verifiable: true,
  verification_class: "lint_security",
});

async function withFixture(content: string, fn: (path: string) => Promise<void>) {
  const path = join(tmpdir(), `dispatch-copilot-test-${randomUUID()}.jsonl`);
  await writeFile(path, content, "utf-8");
  try {
    await fn(path);
  } finally {
    await unlink(path).catch(() => {});
  }
}

describe("dispatchCopilot — mock mode", () => {
  test("returns parsed findings from fixture", async () => {
    await withFixture(`${FIXTURE_LINE}\n`, async (fixturePath) => {
      const findings = await dispatchCopilot("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.provider).toBe("copilot");
      expect(findings[0]!.lineage).toBe("github_copilot");
      expect(findings[0]!.severity_normalized).toBe("P1");
      expect(findings[0]!.title).toBe("MD5 used for password hashing");
    });
  });

  test("strips code-fence wrappers before parsing", async () => {
    const fenced = `\`\`\`json\n${FIXTURE_LINE}\n\`\`\`\n`;
    await withFixture(fenced, async (fixturePath) => {
      const findings = await dispatchCopilot("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.title).toBe("MD5 used for password hashing");
    });
  });

  test("unknown severity defaults to P2", async () => {
    const line = JSON.stringify({ ...JSON.parse(FIXTURE_LINE), severity_raw: "WARN" });
    await withFixture(`${line}\n`, async (fixturePath) => {
      const findings = await dispatchCopilot("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings[0]!.severity_normalized).toBe("P2");
    });
  });

  test("malformed JSON lines are skipped with warning", async () => {
    const content = `[not json]\n${FIXTURE_LINE}\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchCopilot("", "", { ...OPTS, mockFixturePath: fixturePath });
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
        const findings = await dispatchCopilot("", "", { ...OPTS, mockFixturePath: fixturePath });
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
      const findings = await dispatchCopilot("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(0);
    });
  });
});
