import { describe, expect, test, spyOn } from "bun:test";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { dispatchOpencode } from "../lib/dispatch-opencode.ts";

const OPTS = {
  runId: "test-run",
  round: 1,
  promptVersion: "review-v1.0",
};

const FIXTURE_LINE = JSON.stringify({
  severity_raw: "P0",
  category: "security",
  code_path_type: "auth",
  scope: "function",
  specificity: "high",
  is_holistic: false,
  file_path: "src/auth/users.ts",
  line: 12,
  title: "SQL injection via string interpolation",
  evidence: "db.query(`SELECT * FROM users WHERE id=${user_id}`)",
  explanation: "user_id flows from req.params into raw SQL",
  confidence: 0.98,
  mechanically_verifiable: true,
  verification_class: "lint_security",
});

async function withFixture(content: string, fn: (path: string) => Promise<void>) {
  const path = join(tmpdir(), `dispatch-opencode-test-${randomUUID()}.jsonl`);
  await writeFile(path, content, "utf-8");
  try {
    await fn(path);
  } finally {
    await unlink(path).catch(() => {});
  }
}

describe("dispatchOpencode — mock mode", () => {
  test("returns parsed findings from fixture", async () => {
    await withFixture(`${FIXTURE_LINE}\n`, async (fixturePath) => {
      const findings = await dispatchOpencode("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.provider).toBe("opencode");
      expect(findings[0]!.lineage).toBe("google");
      expect(findings[0]!.severity_normalized).toBe("P0");
      expect(findings[0]!.title).toBe("SQL injection via string interpolation");
    });
  });

  test("provider alias flows through to findings when overridden", async () => {
    await withFixture(`${FIXTURE_LINE}\n`, async (fixturePath) => {
      const findings = await dispatchOpencode("", "", {
        ...OPTS,
        mockFixturePath: fixturePath,
        provider: "opencode:go_deepseek",
        model: "deepseek/deepseek-r1-0528:free",
      });
      expect(findings[0]!.provider).toBe("opencode:go_deepseek");
      expect(findings[0]!.lineage).toBe("deepseek");
    });
  });

  test("strips ANSI escape sequences and code-fence wrappers", async () => {
    // opencode emits ANSI status lines before JSONL output
    const withAnsi = `\x1b[32m> build · model\x1b[0m\n${FIXTURE_LINE}\n`;
    await withFixture(withAnsi, async (fixturePath) => {
      const findings = await dispatchOpencode("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings).toHaveLength(1);
      expect(findings[0]!.title).toBe("SQL injection via string interpolation");
    });
  });

  test("unknown severity defaults to P2", async () => {
    const line = JSON.stringify({ ...JSON.parse(FIXTURE_LINE), severity_raw: "BOGUS_LEVEL" });
    await withFixture(`${line}\n`, async (fixturePath) => {
      const findings = await dispatchOpencode("", "", { ...OPTS, mockFixturePath: fixturePath });
      expect(findings[0]!.severity_normalized).toBe("P2");
    });
  });

  test("status-header lines are stripped silently — no warning on healthy run", async () => {
    // Both ANSI-wrapped and bare `> build · model` headers must not trigger
    // the JSON.parse warning OR the post-loop "0 findings from N lines" summary.
    // This is the regression PR #14 review-1 flagged: the silent-failure-audible
    // fix was firing false positives on every healthy opencode run.
    const content = `\x1b[32m> build · model\x1b[0m\n> build · model\n${FIXTURE_LINE}\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchOpencode("", "", { ...OPTS, mockFixturePath: fixturePath });
        expect(findings).toHaveLength(1);
      });
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("genuine garbage still triggers post-loop summary warning (signal preserved)", async () => {
    // After tolerant-parser refactor (PR-B), per-line "JSON.parse failed" warnings
    // are replaced by per-block warnings (only fire when a balanced `{...}` block
    // fails to parse — pretty-print JSON case). Pure prose garbage with no `{...}`
    // blocks doesn't trigger per-block warnings, but the post-loop "0 findings
    // from N chars of substantive output" summary still fires and is the
    // silent-failure-detection signal that matters per ADR 009.
    const content = `not valid json at all\nstill garbage here\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchOpencode("", "", { ...OPTS, mockFixturePath: fixturePath });
        expect(findings).toHaveLength(0);
      });
      const calls = warnSpy.mock.calls.map((c) => String(c[0]));
      expect(calls.some((m) => m.includes("dispatch returned 0 findings"))).toBe(true);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test("clean PR with only status header → 0 findings, NO false-positive summary", async () => {
    // The bug specifically: an opencode run where the model finds no issues
    // and emits only the `> build · model` preamble. Pre-fix, this triggered
    // "dispatch returned 0 findings from 1 non-empty lines" on every clean PR,
    // training operators to ignore the warning.
    const content = `> build · model\n`;
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      await withFixture(content, async (fixturePath) => {
        const findings = await dispatchOpencode("", "", { ...OPTS, mockFixturePath: fixturePath });
        expect(findings).toHaveLength(0);
      });
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
