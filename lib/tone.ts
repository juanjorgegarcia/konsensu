/**
 * Tone resolver + artifact emit — per docs/specs/2026-05-16-review-tone-design.md.
 *
 * Pure, synchronous. Precedence: CLI > TOML > default narrative.
 * Validates input; throws on invalid values.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Tone, ToneIntensity, ToneContext } from "./types.ts";

const VALID_TONES: readonly Tone[] = ["narrative", "caveman"];
const VALID_INTENSITIES: readonly ToneIntensity[] = ["lite", "full", "ultra"];

export const DEFAULT_TONE_CONTEXT: ToneContext = Object.freeze({
  tone: "narrative",
  intensity: "full",
  source: "default",
});

export interface ResolveToneArgs {
  tone?: string;
  toneIntensity?: string;
}

export interface ResolveToneConfig {
  review?: {
    tone?: string;
    tone_intensity?: string;
  };
}

function validateTone(v: unknown): Tone {
  if (typeof v !== "string" || !(VALID_TONES as readonly string[]).includes(v)) {
    throw new Error(`invalid tone: ${JSON.stringify(v)} (expected one of ${VALID_TONES.join("|")})`);
  }
  return v as Tone;
}

function validateIntensity(v: unknown): ToneIntensity {
  if (typeof v !== "string" || !(VALID_INTENSITIES as readonly string[]).includes(v)) {
    throw new Error(`invalid intensity: ${JSON.stringify(v)} (expected one of ${VALID_INTENSITIES.join("|")})`);
  }
  return v as ToneIntensity;
}

export function resolveTone(
  args: ResolveToneArgs,
  config: ResolveToneConfig,
): ToneContext {
  if (args.tone !== undefined) {
    const tone = validateTone(args.tone);
    const intensity = args.toneIntensity !== undefined ? validateIntensity(args.toneIntensity) : "full";
    return { tone, intensity, source: "cli" };
  }
  const cfgTone = config.review?.tone;
  if (cfgTone !== undefined) {
    const tone = validateTone(cfgTone);
    const intensity = config.review?.tone_intensity !== undefined
      ? validateIntensity(config.review.tone_intensity)
      : "full";
    return { tone, intensity, source: "config" };
  }
  return DEFAULT_TONE_CONTEXT;
}

export function writeToneArtifact(runDir: string, ctx: ToneContext): void {
  writeFileSync(
    join(runDir, "tone-resolved.json"),
    JSON.stringify({ tone: ctx.tone, intensity: ctx.intensity, source: ctx.source }, null, 2) + "\n",
  );
}
