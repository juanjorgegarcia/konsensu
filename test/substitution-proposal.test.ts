import { describe, expect, test, afterEach } from "bun:test";
import { rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { generateProposalMarkdown, writeProposalArtifact } from "../lib/substitution-proposal.ts";
import { lookupSubstitutions } from "../lib/substitution-catalog.ts";

// ── Cycle 2: generateProposalMarkdown ──────────────────────────────────────────

describe("generateProposalMarkdown", () => {
  test("minimax entry: contains first candidate alias + rationale + structural sections", () => {
    const entry = lookupSubstitutions("openrouter:free_minimax")!;
    const md = generateProposalMarkdown(entry, "run-abc", "smoke failed: no_findings");

    expect(md).toContain("openrouter:free_glm");
    expect(md).toContain("Distinct Eastern");
    expect(md).toContain("## How to apply");
    expect(md).toContain("ADR 018");
    expect(md).toContain("openrouter:free_minimax");
    expect(md).toContain("smoke failed: no_findings");
    expect(md).toContain("run-abc");
  });

  test("oauth_cli entry with notes: markdown contains notes section", () => {
    const entry = lookupSubstitutions("claude")!;
    const md = generateProposalMarkdown(entry, "run-xyz", "smoke failed: auth_failed");

    expect(md).toContain("## Notes");
    expect(md).toContain("OAuth-CLI providers can't be substituted");
    expect(md).toContain("claude login");
  });

  test("copilot entry with empty candidates: generates without crashing, notes present", () => {
    const entry = lookupSubstitutions("copilot")!;
    const md = generateProposalMarkdown(entry, "run-cop", "smoke failed: 402");

    // Should not throw, notes section must appear
    expect(md).toContain("## Notes");
    expect(md).toContain("Repair, don't substitute");
    // Header sections always present
    expect(md).toContain("# konsensu substitution proposal");
    expect(md).toContain("## How to apply");
  });

  test("includes ISO date in generated output", () => {
    const entry = lookupSubstitutions("openrouter:free_glm")!;
    const md = generateProposalMarkdown(entry, "run-date", "no_findings");
    // ISO date pattern YYYY-MM-DD
    expect(md).toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

// ── Cycle 3: writeProposalArtifact ─────────────────────────────────────────────

const TEST_PROPOSALS_ROOT = join(import.meta.dir, "..", ".konsensu", "proposals");

async function cleanupProposalRun(runId: string) {
  await rm(join(TEST_PROPOSALS_ROOT, runId), { recursive: true, force: true }).catch(() => {});
}

describe("writeProposalArtifact", () => {
  const cleanup: string[] = [];

  afterEach(async () => {
    for (const id of cleanup.splice(0)) await cleanupProposalRun(id);
  });

  test("creates .konsensu/proposals/<runId>/openrouter_free_minimax.md with generated content", async () => {
    const runId = `test-proposal-${randomUUID()}`;
    cleanup.push(runId);

    const writtenPath = await writeProposalArtifact(
      join(TEST_PROPOSALS_ROOT, runId),
      runId,
      "openrouter:free_minimax",
      "smoke failed: no_findings",
    );

    const expectedFile = join(TEST_PROPOSALS_ROOT, runId, "openrouter_free_minimax.md");
    expect(writtenPath).toBe(expectedFile);
    expect(existsSync(expectedFile)).toBe(true);

    const { readFile } = await import("node:fs/promises");
    const content = await readFile(expectedFile, "utf-8");
    expect(content).toContain("openrouter:free_minimax");
    expect(content).toContain("## How to apply");
  });

  test("throws when provider has no catalog entry", async () => {
    const runId = `test-no-entry-${randomUUID()}`;
    cleanup.push(runId);

    await expect(
      writeProposalArtifact(
        join(TEST_PROPOSALS_ROOT, runId),
        runId,
        "unknown:provider",
        "some reason",
      ),
    ).rejects.toThrow();
  });

  test("sanitizes provider colon to underscore in filename", async () => {
    const runId = `test-sanitize-${randomUUID()}`;
    cleanup.push(runId);

    const writtenPath = await writeProposalArtifact(
      join(TEST_PROPOSALS_ROOT, runId),
      runId,
      "ollama:deepseek_r1",
      "smoke failed: timeout",
    );

    expect(writtenPath).toContain("ollama_deepseek_r1.md");
    expect(existsSync(writtenPath)).toBe(true);
  });
});
