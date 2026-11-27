/**
 * Regression tests for `isPass` — the strict smoke gate criteria added in
 * PR #23 commit `af61d43` to address the silent-failure issue the bot review
 * flagged. The fix landed without unit tests and was validated empirically
 * only; per `feedback_bug_fix_must_include_regression_test`, every bot-flagged
 * logic bug must have a regression test in the same fix commit.
 *
 * This is the retroactive test that should have been in af61d43.
 *
 * Per ADR 009: silent failures must be audible. A model returning
 * non-JSONL content (pretty-print, truncation, prose) yields 0 findings on
 * the synthetic 3-bug diff and MUST fail the smoke gate, not pass with ✓.
 */

import { describe, expect, test } from "bun:test";
import { isPass, type Result } from "../scripts/smoke-fleet-refresh.ts";

const baseResult: Result = {
  alias: "ollama:test",
  lineage_ok: true,
  dispatch_ok: true,
  finding_count: 1,
  duration_ms: 1000,
};

describe("isPass — strict smoke gate", () => {
  test("passes only when dispatch_ok AND lineage_ok AND finding_count > 0", () => {
    expect(isPass(baseResult)).toBe(true);
  });

  test("fails when dispatch_ok is false (subprocess error / timeout)", () => {
    expect(isPass({ ...baseResult, dispatch_ok: false })).toBe(false);
  });

  test("fails when lineage_ok is false (lineage map mismatch)", () => {
    // In practice runOne returns early with dispatch_ok=false on lineage
    // mismatch, but isPass must still reject the case independently.
    expect(isPass({ ...baseResult, lineage_ok: false })).toBe(false);
  });

  test("FAILS when finding_count is 0 — the silent-failure case", () => {
    // This is the regression case from PR #23 review. Pre-fix, isPass
    // accepted dispatch_ok && lineage_ok with finding_count=0, masking
    // models that returned pretty-print JSON / chatty prose / truncated
    // output as ✓. Post-fix, this case correctly fails.
    expect(isPass({ ...baseResult, finding_count: 0 })).toBe(false);
  });

  test("passes with high finding_count (no upper bound)", () => {
    expect(isPass({ ...baseResult, finding_count: 100 })).toBe(true);
  });

  test("requires ALL three conditions — no two-of-three pass", () => {
    // Permutations covering each "missing one condition" case.
    expect(isPass({ ...baseResult, dispatch_ok: false, lineage_ok: false })).toBe(false);
    expect(isPass({ ...baseResult, dispatch_ok: false, finding_count: 0 })).toBe(false);
    expect(isPass({ ...baseResult, lineage_ok: false, finding_count: 0 })).toBe(false);
    expect(isPass({ alias: "x", dispatch_ok: false, lineage_ok: false, finding_count: 0, duration_ms: 0 })).toBe(false);
  });

  test("does NOT inspect duration_ms or error fields (irrelevant to pass)", () => {
    // Slow or fast — irrelevant. Error message presence — irrelevant if
    // dispatch_ok somehow true (defensive: ensures no future code adds
    // implicit dependencies on auxiliary fields).
    expect(isPass({ ...baseResult, duration_ms: 0 })).toBe(true);
    expect(isPass({ ...baseResult, duration_ms: 999_999 })).toBe(true);
    expect(isPass({ ...baseResult, error: "shouldn't matter when dispatch_ok=true" })).toBe(true);
  });
});
