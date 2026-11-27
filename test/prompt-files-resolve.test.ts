import { test, expect } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import type { Modality } from "../lib/types.ts";

/**
 * Prompt templates are loaded by filename at dispatch time, so a rename in
 * prompts/ breaks production while every unit test stays green — the provider
 * tests all pass `mockFixturePath`, which short-circuits inside the dispatcher
 * before the template is ever read.
 *
 * That happened: commit d727cbd (modality routing) replaced
 * prompts/review-v1.0.md with the per-modality variants, leaving
 * lib/smoke.ts and every dispatcher default pointed at a deleted file. Real
 * preflight died with ENOENT, surfaced as `tool_crash`, on all providers.
 *
 * These tests assert the filenames the code actually asks for resolve on disk.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROMPT_DIR = join(REPO_ROOT, "prompts");

/** Source files that may name a prompt template. */
const SCANNED_SOURCES = [
  join(REPO_ROOT, "consensus-review.ts"),
  ...readdirSync(join(REPO_ROOT, "lib"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(REPO_ROOT, "lib", f)),
];

const MODALITIES: Modality[] = ["code-review", "spec-review", "research-review"];

/**
 * Prompt-template reference: `<name>-v<major>.<minor>`, optionally with `.md`.
 * Matches both the filename form ("review-code-v1.0.md") used by
 * `reviewPromptFile` and the bare version form ("review-v1.0") used by
 * `promptVersion` / PROMPT_VERSIONS.
 */
const PROMPT_REF = /"([a-z][a-z0-9-]*-v\d+\.\d+)(\.md)?"/g;

/**
 * Strip comments so documentation examples (`// e.g., "review-v1.0"`, present
 * in every dispatcher) are not scanned as real references.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

test("every modality routes to a prompt template that exists", () => {
  for (const modality of MODALITIES) {
    // Mirrors consensus-review.ts:810.
    const file = `review-${modality.replace("-review", "")}-v1.0.md`;
    expect(
      existsSync(join(PROMPT_DIR, file)),
      `modality "${modality}" routes to prompts/${file}, which does not exist`,
    ).toBe(true);
  }
});

test("every prompt template named in source resolves in prompts/", () => {
  const missing: string[] = [];

  for (const path of SCANNED_SOURCES) {
    const src = stripComments(readFileSync(path, "utf-8"));
    for (const [, name] of src.matchAll(PROMPT_REF)) {
      if (!existsSync(join(PROMPT_DIR, `${name}.md`))) {
        missing.push(`${path.slice(REPO_ROOT.length + 1)} → prompts/${name}.md`);
      }
    }
  }

  expect(
    [...new Set(missing)].sort(),
    "source references a prompt template that is not on disk",
  ).toEqual([]);
});

test("smoke preflight requests a prompt template that exists", () => {
  // lib/smoke.ts drives the ADR 020 fleet gate. It builds dispatcher options
  // itself rather than inheriting them from consensus-review.ts, so it can
  // drift independently — this pins it directly.
  const src = stripComments(readFileSync(join(REPO_ROOT, "lib", "smoke.ts"), "utf-8"));
  const refs = [...src.matchAll(PROMPT_REF)].map(([, name]) => name);

  expect(refs.length, "lib/smoke.ts names no prompt template").toBeGreaterThan(0);
  for (const name of refs) {
    expect(
      existsSync(join(PROMPT_DIR, `${name}.md`)),
      `lib/smoke.ts requests prompts/${name}.md, which does not exist — ` +
        `real preflight will fail every provider with tool_crash`,
    ).toBe(true);
  }
});

test("dispatcher default prompt templates exist", () => {
  // Each dispatcher defaults `reviewPromptFile` for callers that pass none.
  const dispatchers = readdirSync(join(REPO_ROOT, "lib"))
    .filter((f) => f.startsWith("dispatch-") && f.endsWith(".ts"));

  expect(dispatchers.length).toBeGreaterThan(0);

  const missing: string[] = [];
  for (const f of dispatchers) {
    const src = stripComments(readFileSync(join(REPO_ROOT, "lib", f), "utf-8"));
    for (const m of src.matchAll(/reviewPromptFile\s*=\s*"([^"]+)"/g)) {
      const name = m[1]!;
      if (!existsSync(join(PROMPT_DIR, name))) missing.push(`${f} → prompts/${name}`);
    }
  }

  expect(missing.sort(), "dispatcher default prompt template missing").toEqual([]);
});
