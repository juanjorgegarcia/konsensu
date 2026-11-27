import { test, expect, describe } from "bun:test";

import { applyVendorOffsets, getVendorOffset, VENDOR_SEVERITY_OFFSETS } from "../lib/normalizer.ts";
import { listRegisteredProviders } from "../lib/parallel-dispatch.ts";
import type { Finding, ProviderEntry, Severity } from "../lib/types.ts";

/**
 * `applyVendorOffsets` sits between dispatch and aggregation, so it decides the
 * severity every downstream P0/P1 count is computed from. The arithmetic it
 * delegates to (`calibrate`, `bankersRound`) is covered in
 * severity-numeric.test.ts; what is untested is the wiring — offset lookup,
 * the zero-offset fast path, and whether the offset table still matches the
 * fleet that actually dispatches.
 */

function finding(provider: ProviderEntry, normalized: Severity): Finding {
  return {
    finding_id: `${provider}-0`,
    run_id: "test",
    round: 1,
    prompt_version: "review-code-v1.0",
    provider,
    lineage: "test-lineage",
    lineage_region: "western",
    model_id: "test-model",
    invocation_params: { temperature: 0, max_tokens: 4096, seed: null },
    severity_raw: normalized,
    severity_normalized: normalized,
    severity_calibrated: normalized,
    severity_attrs: {
      category: "logic",
      code_path_type: "hot_path",
      scope: "function",
      specificity: "high",
    },
    is_holistic: false,
    file_path_hash: "",
    file_path: "a.ts",
    line: 1,
    title: "t",
    evidence: "e",
    explanation: "x",
    confidence: 0.9,
    mechanically_verifiable: false,
    channel: "content",
    finding_kind: "bug",
  };
}

describe("applyVendorOffsets — offset lookup", () => {
  test("a zero offset leaves the finding untouched", () => {
    const input = [finding("claude", "P1")];
    const [out] = applyVendorOffsets(input);

    expect(out!.severity_calibrated).toBe("P1");
    expect(getVendorOffset("claude")).toBe(0);
  });

  test("an unknown provider falls back to offset 0 rather than throwing", () => {
    // ProviderEntry is `string`, so the offset table carries no compile-time
    // completeness guarantee — an unrecognized provider has to be safe at
    // runtime. This is the path every uncovered provider currently takes.
    const [out] = applyVendorOffsets([finding("not-a-real-provider", "P0")]);

    expect(out!.severity_calibrated).toBe("P0");
    expect(getVendorOffset("not-a-real-provider")).toBe(0);
  });

  test("severity_normalized is never rewritten, only severity_calibrated", () => {
    // Calibration has to stay reversible: the pre-calibration severity is what
    // a later calibration pass recomputes from.
    const input = [finding("claude", "P1")];
    applyVendorOffsets(input);

    expect(input[0]!.severity_normalized).toBe("P1");
  });
});

describe("applyVendorOffsets — purity", () => {
  test("the input array and its findings are not mutated", () => {
    const input = [finding("claude", "P1"), finding("codex", "P2")];
    const snapshot = JSON.stringify(input);

    applyVendorOffsets(input);

    expect(JSON.stringify(input)).toBe(snapshot);
  });

  test("a zero-offset finding is returned by reference, not copied", () => {
    // Documented fast path (lib/normalizer.ts: "no allocation"). Pinned because
    // it means callers share objects with the input: mutating a returned
    // finding mutates the caller's. Changing this is a real behavior change,
    // not an implementation detail.
    const input = [finding("claude", "P1")];
    const [out] = applyVendorOffsets(input);

    expect(out).toBe(input[0]!);
  });

  test("applying twice is idempotent", () => {
    // `calibrate` always reads severity_normalized, never the already-calibrated
    // value, so a second pass cannot double-shift. The module header claims
    // this only for a zero-offset table; it in fact holds for any offset.
    const input = [finding("claude", "P0"), finding("codex", "P3")];

    const once = applyVendorOffsets(input);
    const twice = applyVendorOffsets(once);

    expect(twice.map((f) => f.severity_calibrated)).toEqual(
      once.map((f) => f.severity_calibrated),
    );
  });

  test("an empty list returns an empty list", () => {
    expect(applyVendorOffsets([])).toEqual([]);
  });
});

describe("VENDOR_SEVERITY_OFFSETS — table integrity", () => {
  test("every offset is currently zero (Phase 3 baseline, ADR 011)", () => {
    // Guards the claim in the module header. If this fails, a calibration pass
    // has landed — and the coverage test below stops being informational and
    // starts being load-bearing.
    const nonzero = Object.entries(VENDOR_SEVERITY_OFFSETS).filter(([, v]) => v !== 0);
    expect(nonzero).toEqual([]);
  });

  test("a nonzero offset requires the table to cover the dispatch fleet", () => {
    // The table has drifted from the fleet: providers such as
    // openrouter:free_ling, openrouter:free_hy3, ollama:deepseek_r1 and the
    // opencode:go_* family dispatch findings but have no entry, so they take
    // the `?? 0` fallback. While every offset is 0 that is invisible — the
    // fallback and the table agree. The moment any offset becomes nonzero,
    // those providers stay silently uncalibrated while others shift.
    //
    // So this test is green today and goes red exactly when the gap starts to
    // matter. Fix then is to extend the table, not to weaken this assertion.
    const anyNonzero = Object.values(VENDOR_SEVERITY_OFFSETS).some((v) => v !== 0);
    if (!anyNonzero) return;

    const uncovered = listRegisteredProviders().filter(
      (p) => !(p in VENDOR_SEVERITY_OFFSETS),
    );
    expect(
      uncovered.sort(),
      "calibration is active but these dispatchable providers have no offset entry",
    ).toEqual([]);
  });

  test("getVendorOffset agrees with the table", () => {
    for (const [provider, offset] of Object.entries(VENDOR_SEVERITY_OFFSETS)) {
      expect(getVendorOffset(provider)).toBe(offset);
    }
  });
});
