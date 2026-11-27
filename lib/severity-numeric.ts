/**
 * Severity ↔ numeric mapping with banker's rounding (per spec §2.5 + §A.b).
 *
 * P0 = most severe (0); P3 = least severe (3). Offset > 0 = downgrade
 * (provider tends to inflate; calibrated value moves toward P3). Offset < 0
 * = upgrade (provider under-flags; rare).
 *
 * Banker's rounding (half-to-even) chosen to match Python's `round()`
 * default — spec was authored with Python semantics in mind. JavaScript's
 * `Math.round` uses half-away-from-zero, which would produce different
 * results at exact half values (0.5, 1.5, 2.5).
 */

import type { Severity } from "./types.ts";

export const SEVERITY_NUMERIC: Readonly<Record<Severity, number>> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
} as const;

export const NUMERIC_TO_SEVERITY: readonly Severity[] = ["P0", "P1", "P2", "P3"] as const;

/**
 * Banker's rounding (half-to-even / "round half to even" / "Gaussian rounding").
 *
 * Matches Python's `round()` for non-Decimal inputs at half values:
 *   round(0.5) = 0   (rounds to even)
 *   round(1.5) = 2   (rounds to even)
 *   round(2.5) = 2   (rounds to even)
 *   round(3.5) = 4   (rounds to even)
 *
 * For non-half values, behaves identically to Math.round.
 *
 * Why banker's: avoids systematic bias when summing many rounded values,
 * which matters for severity_calibrated → severity_consensus aggregation
 * across many findings per cluster.
 */
export function bankersRound(n: number): number {
  const truncated = Math.trunc(n);
  const fractional = Math.abs(n - truncated);

  // Normalize -0 to 0 (Object.is distinguishes them; we don't want to)
  const normalize = (x: number): number => (x === 0 ? 0 : x);

  // Standard rounding for non-half values
  if (fractional !== 0.5) {
    return normalize(Math.round(n));
  }

  // Half-to-even: pick the nearest even integer
  // For positive 0.5: truncated is the floor (even? return it; odd? return +1)
  // For negative 0.5: truncated is the ceiling (even? return it; odd? return -1)
  if (truncated % 2 === 0) {
    return normalize(truncated);
  }
  return normalize(n > 0 ? truncated + 1 : truncated - 1);
}

/**
 * Apply per-vendor offset to a normalized severity per spec §2.5.
 *
 * @param severity_normalized - The structurally-normalized severity from
 *   `f(category, code_path_type, scope, specificity)` (KEY-3 logic).
 * @param offset - Per-vendor offset from `lineages.json:per_vendor_offset[provider]`.
 *   Convention: positive = downgrade (provider inflates), negative = upgrade.
 * @returns The calibrated severity, clamped to [P0, P3].
 */
export function calibrate(severity_normalized: Severity, offset: number): Severity {
  const n = SEVERITY_NUMERIC[severity_normalized] + offset;
  const rounded = bankersRound(n);
  const clamped = Math.max(0, Math.min(3, rounded));
  return NUMERIC_TO_SEVERITY[clamped]!;
}

/**
 * Convert a raw provider severity string to a typed Severity, with a
 * fallback to P2 for unknown values (per spec convention: unknown = medium).
 *
 * Providers may emit "P0", "P1", etc. with varying capitalization or
 * surrounding text. This is best-effort extraction.
 */
export function parseSeverity(raw: string): Severity {
  const upper = raw.toUpperCase();
  if (upper.includes("P0") || upper.includes("CRITICAL")) return "P0";
  if (upper.includes("P1") || upper.includes("HIGH") || upper.includes("SERIOUS")) return "P1";
  if (upper.includes("P2") || upper.includes("MEDIUM") || upper.includes("MINOR")) return "P2";
  if (upper.includes("P3") || upper.includes("LOW") || upper.includes("NIT") || upper.includes("STYLE")) return "P3";
  return "P2"; // Unknown defaults to medium per spec convention
}

/**
 * Compute median severity across an array of calibrated severities, used for
 * cluster `severity_consensus` per spec §2.5. On ties, picks more-severe
 * (lower numeric value) per spec convention.
 */
export function medianSeverity(severities: Severity[]): Severity {
  if (severities.length === 0) {
    throw new Error("medianSeverity: empty array");
  }
  const numerics = severities.map((s) => SEVERITY_NUMERIC[s]).sort((a, b) => a - b);
  const mid = numerics.length / 2;

  let median: number;
  if (numerics.length % 2 === 1) {
    median = numerics[Math.floor(mid)]!;
  } else {
    // Even count: average of two middle values, rounded toward more-severe (down)
    const lo = numerics[mid - 1]!;
    const hi = numerics[mid]!;
    median = Math.floor((lo + hi) / 2);
  }
  return NUMERIC_TO_SEVERITY[median]!;
}
