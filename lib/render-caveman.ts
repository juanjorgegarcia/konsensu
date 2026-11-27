/**
 * Caveman render templates: sticky PR comment, arbiter reasoning bubble,
 * GH check-run summary. Pure synchronous functions over FindingRenderInput
 * + verdict types. No LLM calls, no I/O.
 *
 * Per docs/specs/2026-05-16-review-tone-design.md §3.
 *
 * NOTE: This module defines its own render-layer input type (FindingRenderInput)
 * rather than depending on AggregatedCluster directly. This decouples the render
 * layer from engine schema evolution. Callers map AggregatedCluster →
 * FindingRenderInput at the call site (Task 4 sticky-comment branch).
 */
import type { Severity, ToneIntensity } from "./types.ts";

// ── Render-layer input type ────────────────────────────────────────────────────
// Decoupled from AggregatedCluster so render functions stay pure and stable
// across schema evolution. Mapping happens at the caller.
export interface FindingRenderInput {
  cluster_id: string;
  severity_consensus: Severity;
  file_path?: string;
  line?: number;
  description: string;           // typically AggregatedCluster.title at the call site
  suggested_fix?: string;        // not on AggregatedCluster; caller may pass empty or threaded
  distinct_lineages: readonly string[];  // typically AggregatedCluster.lineages_flagging at call site
}

// ── Severity emoji map ─────────────────────────────────────────────────────────
const SEVERITY_EMOJI: Record<Severity, string> = {
  P0: "🔴",
  P1: "🟡",
  P2: "🔵",
  P3: "⚪",
};

// ── Ultra-intensity abbreviation map ──────────────────────────────────────────
// Prose words ONLY; code symbols inside backtick spans are never abbreviated.
// Values lowercase by convention; case is restored from the matched input token
// by restoreCase(). Whole-word match only — never partial substitutions inside
// identifiers.
const ULTRA_ABBREVIATIONS: Record<string, string> = {
  authentication: "auth",
  authorization: "authz",
  configuration: "config",
  implementation: "impl",
  database: "db",
  request: "req",
  response: "res",
  function: "fn",
};

function restoreCase(match: string, abbrev: string): string {
  // If the original first char was uppercase, capitalize the abbreviation.
  // Preserves sentence-initial / proper-name capitalization at minimum.
  // `\b(\w+)\b` guarantees a non-empty match, so charAt(0) is always one char.
  const first = match.charAt(0);
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return abbrev.charAt(0).toUpperCase() + abbrev.slice(1);
  }
  return abbrev;
}

function compressForUltra(text: string): string {
  // Whole-word replacement only — preserves code symbols inside backticks
  // by splitting on backtick spans and processing only the non-code parts.
  const parts = text.split(/(`[^`]*`)/);
  return parts.map(p => {
    if (p.startsWith("`")) return p; // code span — leave verbatim
    return p.replace(/\b(\w+)\b/g, (match) => {
      const lower = match.toLowerCase();
      const abbrev = ULTRA_ABBREVIATIONS[lower];
      if (abbrev === undefined) return match;
      return restoreCase(match, abbrev);
    });
  }).join("");
}

function compressDescription(text: string, intensity: ToneIntensity): string {
  if (intensity === "ultra") return compressForUltra(text);
  // lite and full do not mutate `description` — only stripping/rephrasing
  // would require an LLM-style transform, which v1 explicitly avoids per
  // the spec re-scope (no LLM calls in render).
  return text;
}

// ── Cross-vendor matrix ────────────────────────────────────────────────────────
export interface CrossVendorMatrixRow {
  pair: string;
  jaccard: number;
  convergedClusters: number;
}

// ── Sticky comment opts ────────────────────────────────────────────────────────
export interface RenderStickyCavemanOpts {
  clusters: readonly FindingRenderInput[];
  round: number;
  maxRounds: number;
  score: number;
  deltaArrow: string;       // e.g. "Δ-2.1" or ""
  statusEmoji: string;      // "✅" | "🔁" | "🛑"
  runId: string;
  nextStep: string;
  intensity: ToneIntensity;
  crossVendorMatrix?: readonly CrossVendorMatrixRow[];
}

function lineageCountBadge(f: FindingRenderInput): string {
  const n = f.distinct_lineages.length;
  return `[${n}🤖]`;
}

// Append `.` only when text doesn't already end with one. Avoids double-period
// noise from LLM-generated title / suggested_fix fields that end with `.`.
function dotSuffix(text: string): string {
  return text.endsWith(".") ? "" : ".";
}

function findingLine(f: FindingRenderInput, intensity: ToneIntensity): string {
  const sev = SEVERITY_EMOJI[f.severity_consensus];
  const lineSuffix = f.line !== undefined ? `:${f.line}` : "";
  const loc = `\`${f.file_path ?? "(holistic)"}${lineSuffix}\``;
  const desc = compressDescription(f.description, intensity);
  // Sticky-comment in v1 always passes suggested_fix: undefined (not on
  // AggregatedCluster). Omitting the `fix:` segment entirely drops noise.
  let fixSegment = "";
  if (f.suggested_fix !== undefined) {
    const fixText = compressDescription(f.suggested_fix, intensity);
    fixSegment = ` fix: ${fixText}${dotSuffix(fixText)}`;
  }
  return `${sev} ${loc} ${desc}${dotSuffix(desc)}${fixSegment} ${lineageCountBadge(f)}`;
}

function renderFindings(clusters: readonly FindingRenderInput[], intensity: ToneIntensity): string {
  if (clusters.length === 0) return "clean. No findings.";
  const hasHigher = clusters.some(c => c.severity_consensus !== "P3");
  const visible = hasHigher
    ? clusters.filter(c => c.severity_consensus !== "P3")
    : clusters;
  return visible.map(c => findingLine(c, intensity)).join("\n");
}

function renderCrossVendorMatrix(rows?: readonly CrossVendorMatrixRow[]): string {
  if (!rows || rows.length === 0) return "";
  const header = "| lineage-pair | jaccard | converged-clusters |\n|---|---|---|";
  const body = rows.map(r => `| ${r.pair} | ${r.jaccard.toFixed(2)} | ${r.convergedClusters} |`).join("\n");
  return `\n<details><summary>cross-vendor matrix</summary>\n\n${header}\n${body}\n\n</details>\n`;
}

// Render numeric score as integer when whole, 1-decimal otherwise. Keeps the
// caveman header / check-run tail readable even after fractional arbiter
// adjustments.
function fmtScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function renderStickyCaveman(opts: RenderStickyCavemanOpts): string {
  const deltaSegment = opts.deltaArrow ? ` ${opts.deltaArrow}` : "";
  const header = `🪨 konsensu r${opts.round}/${opts.maxRounds} ${opts.statusEmoji} score=${fmtScore(opts.score)}${deltaSegment}`;
  const findings = renderFindings(opts.clusters, opts.intensity);
  const matrix = renderCrossVendorMatrix(opts.crossVendorMatrix);
  const tail = `rounds: runs/${opts.runId}/score.jsonl\nnext: ${opts.nextStep}`;
  return `${header}\n\n${findings}\n${matrix}\n${tail}\n`;
}

// ── Arbiter bubble opts ────────────────────────────────────────────────────────
export interface RenderArbiterBubbleOpts {
  action: string;
  confidence: number;
  reasoning: string;
  intensity: ToneIntensity;
}

export function renderArbiterCaveman(opts: RenderArbiterBubbleOpts): string {
  const reasoning = compressDescription(opts.reasoning, opts.intensity);
  return `🪨 verdict: ${opts.action} (${opts.confidence.toFixed(2)})\n${reasoning}`;
}

// ── Check-run opts + result ────────────────────────────────────────────────────
export interface RenderCheckRunOpts {
  clusters: readonly FindingRenderInput[];
  round: number;
  maxRounds: number;
  score: number;
}

export interface CheckRunResult {
  conclusion: "success" | "neutral" | "failure";
  summary: string;
}

export function renderCheckRunCaveman(opts: RenderCheckRunOpts): CheckRunResult {
  const counts: Record<Severity, number> = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const c of opts.clusters) counts[c.severity_consensus]++;
  const ctxTail = `[konsensu r${opts.round}/${opts.maxRounds} score=${fmtScore(opts.score)}]`;
  if (counts.P0 === 0 && counts.P1 === 0) {
    return {
      conclusion: "success",
      summary: `🪨 clean. 🔵 ${counts.P2} P2, ⚪ ${counts.P3} P3 ${ctxTail}`,
    };
  }
  if (counts.P0 === 0) {
    return {
      conclusion: "neutral",
      summary: `🪨 warnings. 🟡 ${counts.P1} P1, 🔵 ${counts.P2} P2 → review. ${ctxTail}`,
    };
  }
  return {
    conclusion: "failure",
    summary: `🪨 block. 🔴 ${counts.P0} P0, 🟡 ${counts.P1} P1 → block until P0 clear. ${ctxTail}`,
  };
}
