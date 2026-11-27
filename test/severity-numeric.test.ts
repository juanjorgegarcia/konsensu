import { describe, expect, test } from "bun:test";

import {
  bankersRound,
  calibrate,
  medianSeverity,
  NUMERIC_TO_SEVERITY,
  parseSeverity,
  SEVERITY_NUMERIC,
} from "../lib/severity-numeric.ts";

describe("bankersRound (Python round() semantics)", () => {
  test("non-half values round normally", () => {
    expect(bankersRound(0.4)).toBe(0);
    expect(bankersRound(0.6)).toBe(1);
    expect(bankersRound(-0.4)).toBe(0);   // -0 normalized to 0
    expect(bankersRound(2.3)).toBe(2);
    expect(bankersRound(2.7)).toBe(3);
  });

  test("half values round to even", () => {
    expect(bankersRound(0.5)).toBe(0);   // 0 is even
    expect(bankersRound(1.5)).toBe(2);   // 2 is even
    expect(bankersRound(2.5)).toBe(2);   // 2 is even
    expect(bankersRound(3.5)).toBe(4);   // 4 is even
  });

  test("negative half values round to even", () => {
    expect(bankersRound(-0.5)).toBe(0);  // 0 is even (closer to 0)
    expect(bankersRound(-1.5)).toBe(-2); // -2 is even
    expect(bankersRound(-2.5)).toBe(-2); // -2 is even
  });
});

describe("calibrate — apply per-vendor offset", () => {
  test("zero offset preserves severity (Western frontier baseline)", () => {
    expect(calibrate("P0", 0.0)).toBe("P0");
    expect(calibrate("P1", 0.0)).toBe("P1");
    expect(calibrate("P2", 0.0)).toBe("P2");
    expect(calibrate("P3", 0.0)).toBe("P3");
  });

  test("positive offset downgrades inflated provider claim (Eastern +0.5)", () => {
    // P0 + 0.5 = 0.5 → banker's rounds to 0 (even) → P0
    expect(calibrate("P0", 0.5)).toBe("P0");
    // P1 + 0.5 = 1.5 → banker's rounds to 2 (even) → P2
    expect(calibrate("P1", 0.5)).toBe("P2");
    // P2 + 0.5 = 2.5 → banker's rounds to 2 (even) → P2
    expect(calibrate("P2", 0.5)).toBe("P2");
    // P3 + 0.5 = 3.5 → banker's rounds to 4, clamp to 3 → P3
    expect(calibrate("P3", 0.5)).toBe("P3");
  });

  test("DeepSeek offset +0.3 (less inflation than Qwen)", () => {
    // P0 + 0.3 = 0.3 → rounds to 0 → P0 (no change at boundaries)
    expect(calibrate("P0", 0.3)).toBe("P0");
    // P1 + 0.3 = 1.3 → rounds to 1 → P1
    expect(calibrate("P1", 0.3)).toBe("P1");
  });

  test("clamps to [P0, P3]", () => {
    expect(calibrate("P0", -2.0)).toBe("P0");  // clamps low
    expect(calibrate("P3", 2.0)).toBe("P3");   // clamps high
  });

  test("integer offset shifts severity directly", () => {
    expect(calibrate("P0", 1.0)).toBe("P1");
    expect(calibrate("P1", 1.0)).toBe("P2");
    expect(calibrate("P2", -1.0)).toBe("P1");
  });
});

describe("parseSeverity — extract typed severity from raw provider string", () => {
  test("extracts P0-P3 directly", () => {
    expect(parseSeverity("P0")).toBe("P0");
    expect(parseSeverity("P1")).toBe("P1");
    expect(parseSeverity("P2")).toBe("P2");
    expect(parseSeverity("P3")).toBe("P3");
  });

  test("recognizes severity keywords (case-insensitive)", () => {
    expect(parseSeverity("critical")).toBe("P0");
    expect(parseSeverity("HIGH")).toBe("P1");
    expect(parseSeverity("medium")).toBe("P2");
    expect(parseSeverity("Low")).toBe("P3");
    expect(parseSeverity("nit")).toBe("P3");
    expect(parseSeverity("style")).toBe("P3");
  });

  test("unknown severity defaults to P2", () => {
    expect(parseSeverity("unknown")).toBe("P2");
    expect(parseSeverity("")).toBe("P2");
  });
});

describe("medianSeverity — cluster consensus", () => {
  test("odd-length array picks middle", () => {
    expect(medianSeverity(["P0", "P1", "P2"])).toBe("P1");
    expect(medianSeverity(["P0", "P3", "P2"])).toBe("P2");
  });

  test("even-length array picks toward more-severe (lower numeric)", () => {
    // [P0, P1] sorted → numerics [0, 1] → median = floor(0.5) = 0 → P0 (more severe)
    expect(medianSeverity(["P0", "P1"])).toBe("P0");
    // [P1, P2, P3, P3] sorted → [1, 2, 3, 3] → median = floor((2+3)/2) = 2 → P2
    expect(medianSeverity(["P1", "P2", "P3", "P3"])).toBe("P2");
  });

  test("single element returns itself", () => {
    expect(medianSeverity(["P1"])).toBe("P1");
  });

  test("empty throws", () => {
    expect(() => medianSeverity([])).toThrow("empty array");
  });
});

describe("SEVERITY_NUMERIC and NUMERIC_TO_SEVERITY are inverse", () => {
  test("round-trip preserves severity", () => {
    for (const s of ["P0", "P1", "P2", "P3"] as const) {
      const n = SEVERITY_NUMERIC[s];
      expect(NUMERIC_TO_SEVERITY[n]).toBe(s);
    }
  });
});
