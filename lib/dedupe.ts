/**
 * Content-hash anchor deduplication — groups findings from multiple providers
 * by a deterministic content hash, enabling round-over-round cluster identity
 * tracking even as line numbers shift or files are renamed.
 *
 * Per task 3.8a. The hash anchors on structural fields that should be stable:
 * (is_holistic flag / file_path, severity category, code_path_type, normalized
 * title). It does NOT anchor on line number (shifts on every fix attempt) or
 * provider (same bug flagged by multiple providers → same hash).
 *
 * Limitation: exact-hash matching only. Two providers describing the same bug
 * with different titles produce different hashes (false split). Full semantic
 * clustering via embeddings is deferred to v0.5. For Phase 3 the exact-hash
 * anchor is sufficient to demonstrate cross-vendor agreement on the smoke
 * fixture where all providers produce identical titles.
 *
 * `computeContentHash` is the canonical implementation shared by dedupe.ts
 * and aggregate.ts.
 */

import { createHash } from "node:crypto";

import type { Finding } from "./types.ts";

export function normalize_finding_kind(s: string): string {
  return s.toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Deterministic content hash for round-over-round cluster identity.
 * Anchors on stable structural fields so line shifts/file renames in round N+1
 * still match the same logical issue.
 *
 * Algorithm: SHA-256 of "|"-joined anchor fields, hex-truncated to 32 chars,
 * prefixed with "sha256:". Matches the aggregate.ts Phase-2 convention.
 */
export function computeContentHash(finding: Finding): string {
  const anchor = [
    finding.is_holistic ? "holistic" : finding.file_path ?? "",
    finding.severity_attrs.category,
    finding.severity_attrs.code_path_type,
    finding.title.trim().toLowerCase().slice(0, 120),
  ].join("|");
  return "sha256:" + createHash("sha256").update(anchor).digest("hex").slice(0, 32);
}

/**
 * Group findings by content hash. Findings with the same hash represent the
 * same logical issue detected by one or more providers.
 *
 * Insertion order is preserved within each group (findings arrive provider-by-
 * provider from parallel-dispatch.ts, so group order reflects dispatch order,
 * not severity order — the caller handles representative selection).
 */
export function groupByContentHash(findings: Finding[]): Map<string, Finding[]> {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    const hash = computeContentHash(f);
    const group = groups.get(hash);
    if (group) {
      group.push(f);
    } else {
      groups.set(hash, [f]);
    }
  }
  return groups;
}

/**
 * Same-provider channel-aware dedupe (§4 step 3).
 *
 * Groups findings within each provider by the §4 dedupe key
 * (file_path, line, normalize(finding_kind)). When two records collide,
 * the content channel wins; otherwise the first record is kept.
 *
 * Cross-provider records are not deduplicated here — that is the job of
 * the downstream cross-provider clustering step.
 */
function sameProviderDedupeKey(f: Finding): string {
  // Holistic findings have no file/line anchor; key on title so distinct
  // holistic findings of the same kind don't collapse (trial #8 r1-c1).
  if (f.is_holistic) {
    return JSON.stringify(["holistic", f.title.trim().toLowerCase(), normalize_finding_kind(f.finding_kind)]);
  }
  // JSON.stringify on the 3-tuple avoids '|' injection from file paths
  // (trial #8 r1-c3) and distinguishes undefined from empty string.
  return JSON.stringify([f.file_path ?? null, f.line ?? null, normalize_finding_kind(f.finding_kind)]);
}

export function dedupeSameProvider(findings: Finding[]): Finding[] {
  const byProvider = new Map<string, Finding[]>();
  for (const f of findings) {
    const bucket = byProvider.get(f.provider);
    if (bucket) bucket.push(f);
    else byProvider.set(f.provider, [f]);
  }

  const result: Finding[] = [];
  for (const providerFindings of byProvider.values()) {
    const seen = new Map<string, Finding>();
    for (const f of providerFindings) {
      const key = sameProviderDedupeKey(f);
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, f);
      } else if (f.channel === "content" && existing.channel !== "content") {
        seen.set(key, f);
      }
    }
    result.push(...seen.values());
  }
  return result;
}

/**
 * Select the representative finding from a cluster group.
 *
 * Strategy: highest confidence score, with provider name as tiebreaker
 * (alphabetical, for determinism). The representative supplies the human-
 * readable fields (title, evidence, explanation) for the AggregatedCluster.
 */
export function selectRepresentative(group: Finding[]): Finding {
  return group.reduce((best, f) => {
    if (f.confidence > best.confidence) return f;
    if (f.confidence === best.confidence && f.provider < best.provider) return f;
    return best;
  });
}
