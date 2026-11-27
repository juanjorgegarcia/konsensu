import { describe, expect, test } from "bun:test";

import { routeModality, canonicalPriority, heuristicTable } from "../lib/modality.ts";
import type { Modality } from "../lib/types.ts";

// ── §6.1 Router unit tests (spec table) ──────────────────────────────────────

describe("routeModality — spec §6.1 table cases", () => {
  test("single TS file → code-review, no tiebreak", () => {
    const r = routeModality(["src/foo.ts"]);
    expect(r.modality).toBe("code-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("ADR markdown → spec-review, no tiebreak", () => {
    const r = routeModality(["docs/adr/099-foo.md"]);
    expect(r.modality).toBe("spec-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("specs markdown → spec-review, no tiebreak", () => {
    const r = routeModality(["docs/specs/2026-05-12-bar.md"]);
    expect(r.modality).toBe("spec-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("research markdown → research-review, no tiebreak", () => {
    const r = routeModality(["docs/research/2026-05-12-baz.md"]);
    expect(r.modality).toBe("research-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("prompts markdown → spec-review, no tiebreak", () => {
    const r = routeModality(["prompts/review-v1.0.md"]);
    expect(r.modality).toBe("spec-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("README.md (catch-all **/*.md) → spec-review, no tiebreak", () => {
    const r = routeModality(["README.md"]);
    expect(r.modality).toBe("spec-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("data/foo.csv (no match) → code-review default, no tiebreak", () => {
    const r = routeModality(["data/foo.csv"]);
    expect(r.modality).toBe("code-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("1 TS + 1 ADR (tie) → spec-review by canonical priority, tiebreak=true", () => {
    const r = routeModality(["src/foo.ts", "docs/adr/099-bar.md"]);
    expect(r.modality).toBe("spec-review");
    expect(r.tiebreakApplied).toBe(true);
  });

  test("2 TS + 1 ADR (no tie) → code-review, tiebreak=false", () => {
    const r = routeModality(["src/a.ts", "src/b.ts", "docs/adr/x.md"]);
    expect(r.modality).toBe("code-review");
    expect(r.tiebreakApplied).toBe(false);
  });

  test("1 research + 1 specs (tie) → spec-review by canonical priority, tiebreak=true", () => {
    const r = routeModality(["docs/research/r.md", "docs/specs/s.md"]);
    expect(r.modality).toBe("spec-review");
    expect(r.tiebreakApplied).toBe(true);
  });

  test("empty input → code-review default, tiebreak=false", () => {
    const r = routeModality([]);
    expect(r.modality).toBe("code-review");
    expect(r.tiebreakApplied).toBe(false);
  });
});

// ── §6.1 Additional invariants ────────────────────────────────────────────────

describe("routeModality — invariants", () => {
  test("matchVector sums to changedFiles.length when every file matches some row", () => {
    const files = ["src/foo.ts", "docs/adr/001.md", "docs/specs/bar.md"];
    const r = routeModality(files);
    const sum = Object.values(r.matchVector).reduce((a, b) => a + b, 0);
    expect(sum).toBe(files.length);
  });

  test("matchVector sums to changedFiles.length for files matching the default row", () => {
    const files = ["data/foo.csv", "assets/logo.png"];
    const r = routeModality(files);
    const sum = Object.values(r.matchVector).reduce((a, b) => a + b, 0);
    expect(sum).toBe(files.length);
  });

  test("idempotency: calling twice produces deep-equal output", () => {
    const files = ["src/a.ts", "docs/adr/001.md"];
    const once = routeModality(files);
    const twice = routeModality(files);
    expect(twice).toEqual(once);
  });

  test("order-independence: shuffling files does not change result", () => {
    const files = ["src/a.ts", "docs/adr/001.md", "docs/research/r.md"];
    const r1 = routeModality(files);
    const r2 = routeModality([...files].reverse());
    expect(r2.modality).toBe(r1.modality);
    expect(r2.tiebreakApplied).toBe(r1.tiebreakApplied);
    expect(r2.matchVector).toEqual(r1.matchVector);
  });
});

// ── Canonical priority export ─────────────────────────────────────────────────

describe("canonicalPriority", () => {
  test("is [spec-review, research-review, code-review]", () => {
    expect(canonicalPriority).toEqual(["spec-review", "research-review", "code-review"]);
  });
});

// ── Heuristic table invariants ────────────────────────────────────────────────

describe("heuristicTable", () => {
  test("has at least 12 entries (spec §4.3 table rows)", () => {
    expect(heuristicTable.length).toBeGreaterThanOrEqual(12);
  });

  test("last entry is the catch-all **.* or ** default", () => {
    const last = heuristicTable[heuristicTable.length - 1]!;
    // default entry — modality is code-review (the unconditional default)
    expect(last.modality).toBe("code-review");
  });

  test("second-to-last entry is the **/*.md catch-all", () => {
    const secondLast = heuristicTable[heuristicTable.length - 2]!;
    expect(secondLast.modality).toBe("spec-review");
    expect(secondLast.pattern).toContain("*.md");
  });
});
