/**
 * Two-tier finding identity per ADR 016 Decision 1.
 *
 *   finding_fingerprint  = sha256(severity || category || normalized_file_path
 *                                 || ast_node_signature)
 *   finding_instance_id  = sha256(finding_fingerprint || start_line || end_line
 *                                 || provider || run_id)
 *
 * The fingerprint deliberately excludes line numbers so that unrelated edits
 * above a finding do not break recurrence detection across PRs. The instance id
 * carries them, so an exact occurrence can still be reported.
 */

import { createHash } from "node:crypto";

import type { Finding } from "./types.ts";

const PREFIX = "sha256:";
const HASH_CHARS = 32;

function sha256(parts: string[]): string {
  return PREFIX + createHash("sha256").update(parts.join("|")).digest("hex").slice(0, HASH_CHARS);
}

/** Strips a leading repo-root marker and lowercases. ADR 016 Decision 1. */
export function normalizeFilePath(path: string | undefined): string {
  if (!path) return "";
  return path.replace(/^\.?\//, "").trim().toLowerCase();
}

/**
 * Best-effort structural signature for the code the finding points at.
 *
 * ADR 016 specifies three tiers: tree-sitter parse, then enclosing symbol name,
 * then `normalized_file_path + category + message_signature`. konsensu has no
 * tree-sitter dependency and the stored corpus carries no source, so only the
 * third tier is reachable today. `messageSignature` is the normalized title.
 */
export function astNodeSignature(finding: Finding): string {
  return [
    normalizeFilePath(finding.file_path),
    finding.severity_attrs.category,
    messageSignature(finding.title),
  ].join("~");
}

/** Normalized finding title: collapsed whitespace, lowercased, length-capped. */
export function messageSignature(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 120);
}

/** Durable cross-PR identity. Carries no line numbers by design. */
export function computeFindingFingerprint(finding: Finding): string {
  return sha256([
    finding.severity_calibrated,
    finding.severity_attrs.category,
    finding.is_holistic ? "holistic" : normalizeFilePath(finding.file_path),
    astNodeSignature(finding),
  ]);
}

/** Exact-occurrence identity: fingerprint plus location, provider and run. */
export function computeFindingInstanceId(finding: Finding, fingerprint: string): string {
  const start = finding.line ?? -1;
  // Finding carries no end_line; a single-line finding has start == end.
  const end = finding.line ?? -1;
  return sha256([fingerprint, String(start), String(end), finding.provider, finding.run_id]);
}
