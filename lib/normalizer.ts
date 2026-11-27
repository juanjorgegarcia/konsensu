/**
 * Per-vendor severity normalizer — applies per-provider calibration offsets
 * to produce `severity_calibrated` from `severity_normalized`.
 *
 * Per spec §2.5 + spec Appendix A.b. Offset convention (from severity-numeric.ts):
 *   positive offset = downgrade (provider inflates; calibrated moves toward P3)
 *   negative offset = upgrade (provider under-flags; calibrated moves toward P0)
 *
 * Phase 3 baseline: all offsets are 0 (`[hypothesis]`). The empirical observation
 * that claude rates MD5 as P0 vs Western consensus P1 is an input signal, not
 * confirmed calibration data. Per ADR 011, calibration MUST NOT use konsensu-on-
 * konsensu finding distributions as evidence; Phase M4 BugsInPy benchmark data
 * drives the first real calibration pass.
 *
 * `applyVendorOffsets` is idempotent: calling it twice with a 0-offset table
 * returns findings structurally identical to the input (severity_calibrated
 * already equals severity_normalized in all Phase 2/3 dispatchers).
 *
 * For openrouter:free_* providers, the alias is used as the lookup key. Any
 * unknown provider falls back to offset = 0 (no adjustment).
 */

import type { Finding, ProviderEntry } from "./types.ts";
import { calibrate } from "./severity-numeric.ts";

/**
 * Per-vendor severity offset table.
 *
 * All values are `[hypothesis]` — zero means "no evidence of systematic bias
 * at Phase 3 benchmark size (N=6 providers, N=4 synthetic findings)".
 * Positive = provider inflates severity (calibrate down).
 * Negative = provider under-flags (calibrate up, rare).
 *
 * M4 calibration update: run BugsInPy 20-PR benchmark, compare each provider's
 * severity distribution against ground truth, compute mean error → offset.
 */
export const VENDOR_SEVERITY_OFFSETS: Readonly<Record<ProviderEntry, number>> = {
  "claude":         0, // empirical observation: MD5→P0 vs P1 consensus; N too small to calibrate
  "codex":          0,
  "gemini":         0,
  "copilot":        0,
  "opencode":       0,
  "ollama:qwen":    0,
  // OpenRouter aliases
  "openrouter:free_general":        0,
  "openrouter:free_coding":         0,
  "openrouter:free_qwen_coder":     0,
  "openrouter:free_eastern_large":  0,
  "openrouter:free_long_ctx":       0,
  "openrouter:free_minimax":        0,
  "openrouter:free_glm":            0,
  "openrouter:free_ring":           0,
  "openrouter:free_baidu":          0,
  "openrouter:free_nemotron_small": 0,
  "openrouter:free_llama_70b":      0,
  "openrouter:free_gpt_oss_120b":   0,
  "openrouter:paid_haiku":          0,
  "openrouter:paid_gpt5_codex_mini": 0,
  "openrouter:paid_gemini_pro":     0,
  "openrouter:paid_deepseek_v32":   0,
  "openrouter:paid_qwen_coder":     0,
  "openrouter:paid_kimi_k2":        0,
  "openrouter:paid_minimax_m2":     0,
  "openrouter:paid_reasoning_east": 0,
} as const;

/**
 * Apply per-vendor severity offsets to a list of findings.
 *
 * Returns a new Finding[] where each finding's `severity_calibrated` is
 * adjusted by the provider's offset. When offset = 0 (Phase 3 baseline),
 * the returned object is the original reference (no allocation).
 */
export function applyVendorOffsets(findings: Finding[]): Finding[] {
  return findings.map((f) => {
    const offset = VENDOR_SEVERITY_OFFSETS[f.provider] ?? 0;
    if (offset === 0) return f; // fast path: no copy needed
    return {
      ...f,
      severity_calibrated: calibrate(f.severity_normalized, offset),
    };
  });
}

/**
 * Get the calibration offset for a specific provider.
 * Returns 0 for unknown providers (no adjustment).
 */
export function getVendorOffset(provider: ProviderEntry): number {
  return VENDOR_SEVERITY_OFFSETS[provider] ?? 0;
}
