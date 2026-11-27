import { test, expect } from "bun:test";
import { resolveTone, DEFAULT_TONE_CONTEXT, writeToneArtifact } from "../lib/tone.ts";
import { readFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("default when no CLI and no config", () => {
  expect(resolveTone({}, {})).toEqual({
    tone: "narrative",
    intensity: "full",
    source: "default",
  });
});

test("CLI tone=caveman overrides default", () => {
  expect(resolveTone({ tone: "caveman" }, {})).toEqual({
    tone: "caveman",
    intensity: "full",
    source: "cli",
  });
});

test("CLI tone-intensity respected", () => {
  expect(resolveTone({ tone: "caveman", toneIntensity: "ultra" }, {})).toEqual({
    tone: "caveman",
    intensity: "ultra",
    source: "cli",
  });
});

test("config tone used when no CLI", () => {
  expect(resolveTone({}, { review: { tone: "caveman", tone_intensity: "lite" } })).toEqual({
    tone: "caveman",
    intensity: "lite",
    source: "config",
  });
});

test("CLI overrides config", () => {
  expect(resolveTone({ tone: "narrative" }, { review: { tone: "caveman" } })).toEqual({
    tone: "narrative",
    intensity: "full",
    source: "cli",
  });
});

test("invalid tone throws", () => {
  expect(() => resolveTone({ tone: "shouty" as any }, {})).toThrow(/invalid tone/);
});

test("invalid intensity throws", () => {
  expect(() => resolveTone({ tone: "caveman", toneIntensity: "wenyan" as any }, {})).toThrow(/invalid intensity/);
});

test("DEFAULT_TONE_CONTEXT shape", () => {
  expect(DEFAULT_TONE_CONTEXT).toEqual({
    tone: "narrative",
    intensity: "full",
    source: "default",
  });
});

test("writeToneArtifact emits tone-resolved.json", () => {
  const dir = mkdtempSync(join(tmpdir(), "tone-art-"));
  const ctx = { tone: "caveman", intensity: "full", source: "cli" } as const;
  writeToneArtifact(dir, ctx);
  const out = JSON.parse(readFileSync(join(dir, "tone-resolved.json"), "utf8"));
  expect(out).toEqual({ tone: "caveman", intensity: "full", source: "cli" });
});
