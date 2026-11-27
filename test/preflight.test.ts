import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { preflightFleet } from "../lib/preflight.ts";
import type { ProviderEntry } from "../lib/types.ts";

const FIXTURES_DIR = join(import.meta.dir, "fixtures", "smoke");
const SMOKE_FINDINGS_FIXTURE = join(FIXTURES_DIR, "smoke-findings.jsonl");
const PROSE_FIXTURE = join(FIXTURES_DIR, "prose-output.txt");
const TINY_BUG_DIFF = join(FIXTURES_DIR, "tiny-bug.diff");
const PROMPT_DIR = join(import.meta.dir, "..", "prompts");

describe("preflightFleet", () => {
  test("all providers pass smoke + quorum → passed=true, survivors == providers", async () => {
    // claude=anthropic, codex=openai, gemini=google, openrouter:free_minimax=minimax(eastern)
    const providers: ProviderEntry[] = ["claude", "codex", "gemini", "openrouter:free_minimax"];
    const result = await preflightFleet(providers, PROMPT_DIR, {
      mockFixturePath: SMOKE_FINDINGS_FIXTURE,
      repoRoot: join(import.meta.dir, ".."),
    });
    expect(result.passed).toBe(true);
    expect(result.surviving_providers).toHaveLength(providers.length);
    expect(result.excluded_providers).toHaveLength(0);
  });

  test("2 providers fail smoke → excluded contains them, survivors is the rest", async () => {
    const providers: ProviderEntry[] = ["claude", "codex", "gemini", "openrouter:free_minimax"];
    // claude + codex get prose (fail), gemini + minimax get valid JSONL (pass)
    const result = await preflightFleet(providers, PROMPT_DIR, {
      perProviderMockFixtures: new Map([
        ["claude", PROSE_FIXTURE],
        ["codex", PROSE_FIXTURE],
        ["gemini", SMOKE_FINDINGS_FIXTURE],
        ["openrouter:free_minimax", SMOKE_FINDINGS_FIXTURE],
      ]),
      repoRoot: join(import.meta.dir, ".."),
    });
    expect(result.excluded_providers.map((e) => e.provider)).toContain("claude");
    expect(result.excluded_providers.map((e) => e.provider)).toContain("codex");
    expect(result.surviving_providers).toContain("gemini");
    expect(result.surviving_providers).toContain("openrouter:free_minimax");
    // Excluding claude+codex removes anthropic+openai from the triad → structural quorum fails
    expect(result.passed).toBe(false);
  });

  test("survivors fail structural quorum → passed=false, reason cites missing lineages", async () => {
    // claude + codex pass smoke (anthropic + openai) but google missing → quorum fails
    const providers: ProviderEntry[] = ["claude", "codex", "openrouter:free_minimax"];
    const result = await preflightFleet(providers, PROMPT_DIR, {
      mockFixturePath: SMOKE_FINDINGS_FIXTURE,
      repoRoot: join(import.meta.dir, ".."),
    });
    expect(result.passed).toBe(false);
    expect(result.quorum_check.missing_lineages).toContain("google");
    expect(result.reason).toBeTruthy();
  });

  test("all pass smoke but quorum fails (no eastern) → passed=false", async () => {
    // claude + codex + gemini all pass smoke, but no eastern provider
    const providers: ProviderEntry[] = ["claude", "codex", "gemini"];
    const result = await preflightFleet(providers, PROMPT_DIR, {
      mockFixturePath: SMOKE_FINDINGS_FIXTURE,
      repoRoot: join(import.meta.dir, ".."),
    });
    expect(result.passed).toBe(false);
    expect(result.quorum_check.eastern_count).toBe(0);
    expect(result.reason).toMatch(/eastern_min_count/);
  });
});
