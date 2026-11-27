/**
 * Modality smoke + telemetry schema tests (spec §6.3 + §6.4).
 *
 * These tests verify:
 * 1. routeModality() returns the correct modality for each synthetic fixture.
 * 2. The derived reviewPromptFile matches the expected per-modality prompt filename.
 * 3. The modality.json telemetry artifact schema matches spec §5.4.
 *
 * ADR 011 compliance: fixtures are synthetic (not real PR diffs from production).
 */
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

import { routeModality } from "../lib/modality.ts";
import type { Modality } from "../lib/types.ts";

const FIXTURES_DIR = join(import.meta.dir, "fixtures");

// ── §6.3 Smoke: correct prompt path for each fixture ────────────────────────

const MODALITY_PROMPT_MAP: Record<Modality, string> = {
  "code-review":     "review-code-v1.0.md",
  "spec-review":     "review-spec-v1.0.md",
  "research-review": "review-research-v1.0.md",
};

function deriveReviewPromptFile(modality: Modality): string {
  return MODALITY_PROMPT_MAP[modality];
}

describe("modality smoke — routeModality correctly classifies each fixture's file list", () => {
  test("modality-smoke-code fixture → code-review → review-code-v1.0.md", () => {
    const files = ["src/auth/users.ts"];
    const result = routeModality(files);
    expect(result.modality).toBe("code-review");
    expect(deriveReviewPromptFile(result.modality)).toBe("review-code-v1.0.md");
  });

  test("modality-smoke-spec fixture → spec-review → review-spec-v1.0.md", () => {
    const files = ["docs/adr/099-example.md"];
    const result = routeModality(files);
    expect(result.modality).toBe("spec-review");
    expect(deriveReviewPromptFile(result.modality)).toBe("review-spec-v1.0.md");
  });

  test("modality-smoke-research fixture → research-review → review-research-v1.0.md", () => {
    const files = ["docs/research/2026-05-12-example.md"];
    const result = routeModality(files);
    expect(result.modality).toBe("research-review");
    expect(deriveReviewPromptFile(result.modality)).toBe("review-research-v1.0.md");
  });
});

// ── §6.3 Smoke: prompt files actually exist on disk ──────────────────────────

describe("modality smoke — per-modality prompt files exist on disk", () => {
  const PROMPTS_DIR = join(import.meta.dir, "..", "prompts");

  test("review-code-v1.0.md exists", async () => {
    const content = await readFile(join(PROMPTS_DIR, "review-code-v1.0.md"), "utf-8");
    expect(content.length).toBeGreaterThan(0);
  });

  test("review-spec-v1.0.md exists", async () => {
    const content = await readFile(join(PROMPTS_DIR, "review-spec-v1.0.md"), "utf-8");
    expect(content.length).toBeGreaterThan(0);
  });

  test("review-research-v1.0.md exists", async () => {
    const content = await readFile(join(PROMPTS_DIR, "review-research-v1.0.md"), "utf-8");
    expect(content.length).toBeGreaterThan(0);
  });

  test("review-v1.0.md does NOT exist (was renamed)", async () => {
    try {
      await readFile(join(PROMPTS_DIR, "review-v1.0.md"), "utf-8");
      expect(true).toBe(false); // should not reach here
    } catch (e) {
      expect((e as NodeJS.ErrnoException).code).toBe("ENOENT");
    }
  });
});

// ── §6.4 Telemetry schema validation ─────────────────────────────────────────

/**
 * Inline JSON schema for modality.json (spec §5.4).
 * Validates the shape of the artifact; not testing a live run artifact
 * (that would require a full pipeline run). Instead validates the schema
 * contract with a synthetic object.
 */
interface ModalityArtifact {
  modality_version: string;
  effective_modality: Modality;
  router_modality: Modality;
  flag_modality: Modality | null;
  match_vector: Record<Modality, number>;
  tiebreak_applied: boolean;
  changed_files_count: number;
  prompt_path: string;
}

function validateModalityArtifact(obj: unknown): ModalityArtifact {
  if (typeof obj !== "object" || obj === null) throw new Error("not an object");
  const o = obj as Record<string, unknown>;
  const VALID_MODALITIES = new Set<string>(["code-review", "spec-review", "research-review"]);

  if (o.modality_version !== "v1") throw new Error("modality_version must be 'v1'");
  if (!VALID_MODALITIES.has(o.effective_modality as string)) throw new Error("invalid effective_modality");
  if (!VALID_MODALITIES.has(o.router_modality as string)) throw new Error("invalid router_modality");
  if (o.flag_modality !== null && !VALID_MODALITIES.has(o.flag_modality as string)) throw new Error("invalid flag_modality");
  if (typeof o.match_vector !== "object" || o.match_vector === null) throw new Error("match_vector must be object");
  const mv = o.match_vector as Record<string, unknown>;
  if (typeof mv["code-review"] !== "number") throw new Error("match_vector.code-review must be number");
  if (typeof mv["spec-review"] !== "number") throw new Error("match_vector.spec-review must be number");
  if (typeof mv["research-review"] !== "number") throw new Error("match_vector.research-review must be number");
  if (typeof o.tiebreak_applied !== "boolean") throw new Error("tiebreak_applied must be boolean");
  if (typeof o.changed_files_count !== "number") throw new Error("changed_files_count must be number");
  if (typeof o.prompt_path !== "string" || !o.prompt_path.startsWith("prompts/")) throw new Error("prompt_path must start with 'prompts/'");

  return o as unknown as ModalityArtifact;
}

describe("modality.json telemetry artifact schema (§6.4)", () => {
  test("canonical spec example passes schema validation", () => {
    const example = {
      modality_version: "v1",
      effective_modality: "spec-review" as Modality,
      router_modality: "spec-review" as Modality,
      flag_modality: null,
      match_vector: { "code-review": 2, "spec-review": 7, "research-review": 0 },
      tiebreak_applied: false,
      changed_files_count: 9,
      prompt_path: "prompts/review-spec-v1.0.md",
    };
    expect(() => validateModalityArtifact(example)).not.toThrow();
  });

  test("schema rejects missing effective_modality", () => {
    const bad = { modality_version: "v1", router_modality: "code-review", flag_modality: null,
      match_vector: { "code-review": 1, "spec-review": 0, "research-review": 0 },
      tiebreak_applied: false, changed_files_count: 1, prompt_path: "prompts/review-code-v1.0.md" };
    expect(() => validateModalityArtifact(bad)).toThrow("invalid effective_modality");
  });

  test("schema rejects invalid modality value", () => {
    const bad = { modality_version: "v1", effective_modality: "prose-review",
      router_modality: "code-review", flag_modality: null,
      match_vector: { "code-review": 1, "spec-review": 0, "research-review": 0 },
      tiebreak_applied: false, changed_files_count: 1, prompt_path: "prompts/review-code-v1.0.md" };
    expect(() => validateModalityArtifact(bad)).toThrow("invalid effective_modality");
  });

  test("schema rejects prompt_path not starting with 'prompts/'", () => {
    const bad = { modality_version: "v1", effective_modality: "code-review",
      router_modality: "code-review", flag_modality: null,
      match_vector: { "code-review": 1, "spec-review": 0, "research-review": 0 },
      tiebreak_applied: false, changed_files_count: 1, prompt_path: "review-code-v1.0.md" };
    expect(() => validateModalityArtifact(bad)).toThrow("prompt_path must start with 'prompts/'");
  });
});
