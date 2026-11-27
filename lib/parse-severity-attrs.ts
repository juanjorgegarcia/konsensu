/**
 * Validating parser for `severity_attrs`.
 *
 * Dispatchers previously did `(raw.category as SeverityAttrs["category"]) ?? "other"`.
 * That is a cast, not a check: whatever the model emitted passed straight into
 * the corpus while TypeScript believed the union held. An audit of 1687 stored
 * findings found 23 out-of-schema values, including `category: "error_handler"`
 * and `category: "test"` (both `code_path_type` members) and
 * `code_path_type: "system"` (a `scope` member) — models cross-contaminate the
 * enums, which is a signal about the taxonomy, not just about parsing.
 *
 * Every departure from the schema is recorded rather than silently repaired, so
 * prompt-compliance is measurable instead of invisible.
 */

import type { SeverityAttrs } from "./types.ts";

export interface Coercion {
  field: keyof SeverityAttrs;
  raw: string;
  resolved: string;
  reason: "alias" | "fallback" | "missing";
}

export interface ParsedSeverityAttrs {
  attrs: SeverityAttrs;
  coercions: Coercion[];
}

const ALIASES: Record<string, string> = {
  medium: "med",
};

function resolveField<K extends keyof SeverityAttrs>(
  field: K,
  rawValue: unknown,
  allowed: readonly string[],
  fallback: SeverityAttrs[K],
  coercions: Coercion[],
): SeverityAttrs[K] {
  const raw = typeof rawValue === "string" ? rawValue : "";
  const normalized = raw.trim().toLowerCase();

  if (normalized === "") {
    // An omitted field and a garbage field are different compliance signals:
    // one model ignored the schema, the other misread it.
    coercions.push({ field, raw, resolved: fallback, reason: "missing" });
    return fallback;
  }

  if (allowed.includes(normalized)) {
    // Case and whitespace differences are not worth recording as coercions;
    // "Style" and "style" mean the same thing to every reader.
    return normalized as SeverityAttrs[K];
  }

  const alias = ALIASES[normalized];
  if (alias !== undefined && allowed.includes(alias)) {
    coercions.push({ field, raw, resolved: alias, reason: "alias" });
    return alias as SeverityAttrs[K];
  }

  coercions.push({ field, raw, resolved: fallback, reason: "fallback" });
  return fallback;
}

const CATEGORY = ["security", "logic", "perf", "style", "spec", "other"] as const;
const CODE_PATH_TYPE = ["auth", "payment", "init", "error_handler", "hot_path", "test", "other"] as const;
const SCOPE = ["expression", "function", "module", "system"] as const;
const SPECIFICITY = ["high", "med", "low"] as const;

export function parseSeverityAttrs(raw: Record<string, unknown>): ParsedSeverityAttrs {
  const coercions: Coercion[] = [];
  const attrs: SeverityAttrs = {
    category: resolveField("category", raw.category, CATEGORY, "other", coercions),
    code_path_type: resolveField("code_path_type", raw.code_path_type, CODE_PATH_TYPE, "other", coercions),
    scope: resolveField("scope", raw.scope, SCOPE, "function", coercions),
    specificity: resolveField("specificity", raw.specificity, SPECIFICITY, "med", coercions),
  };
  return { attrs, coercions };
}
