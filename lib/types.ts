/**
 * Konsensu v0 — TypeScript types matching spec §2.2-2.7 schemas.
 *
 * All magnitudes (thresholds, weights, multipliers, etc.) live in lineages.json
 * as `[hypothesis]` per spec preamble; this file is type contracts only.
 *
 * See docs/specs/2026-05-01-consensus-review-v1-design.md for authoritative schemas.
 */

// ── Severity ──────────────────────────────────────────────────────────────────
export type Severity = "P0" | "P1" | "P2" | "P3";
export type ConvergenceStrength = "high" | "medium" | "low";
export type Modality = "code-review" | "spec-review" | "research-review";

// ── Tone / output formatting (review-tone v1) ─────────────────────────────────
export type Tone = "narrative" | "caveman";
// Future tones (out of v1 scope): "wenyan", "auto"

export type ToneIntensity = "lite" | "full" | "ultra";
// "full" is the default when tone === "caveman".
// Intensity is a no-op when tone === "narrative".

export interface ToneContext {
  readonly tone: Tone;
  readonly intensity: ToneIntensity;
  readonly source: "cli" | "config" | "default";
}

// ── Lineage / region (cross-cultural multiplier inputs per Appendix A.c) ──────
export type LineageRegion = "western" | "eastern";

// ── Verification class enum (security boundary per §2.3.5) ────────────────────
// SECURITY: reviewer LLMs emit verification_class (enum), NOT raw shell strings.
// konsensu maps class → repo-configured command via .konsensu/verification.json allowlist.
export type VerificationClass =
  | "lint_general"
  | "lint_security"
  | "type_check"
  | "unit_test"
  | "integration_test"
  | "build"
  | "format_check"
  | "repo_custom";

import type { Coercion } from "./parse-severity-attrs.ts";

// ── Severity attributes (claude-sonnet d7 KEY-3 structural normalization) ─────
export interface SeverityAttrs {
  category: "security" | "logic" | "perf" | "style" | "spec" | "other";
  code_path_type: "auth" | "payment" | "init" | "error_handler" | "hot_path" | "test" | "other";
  scope: "expression" | "function" | "module" | "system";
  specificity: "high" | "med" | "low";
}

// ── Provider invocation params (deterministic-replay metadata per §2.2) ───────
// null = konsensu did not send this parameter; the provider's own default applied.
// Only record a number here when the dispatcher actually passes the value to the
// provider. No CLI dispatcher exposes a temperature flag, and the two HTTP
// dispatchers (openrouter, ollama) do not put one in the request body, so every
// dispatcher currently records null. Recording a value we never sent would make
// this field fiction, and it ships with every published finding.
export interface InvocationParams {
  temperature: number | null;
  max_tokens: number | null;
  seed: number | null;
}

// ── Finding (per §2.2 — one JSONL line per finding from a single provider) ────
export interface Finding {
  // Identity
  finding_id: string;        // uuid-v7
  run_id: string;
  round: number;
  prompt_version: string;    // e.g., "review-v1.0"

  // Source
  provider: string;          // e.g., "openrouter:free_qwen_coder"
  lineage: string;           // e.g., "alibaba_qwen"
  lineage_region: LineageRegion;
  model_id: string;          // exact model invoked
  invocation_params: InvocationParams;

  // Severity (3-layer per Appendix A.b)
  severity_raw: string;      // verbatim from provider (may not be valid Severity)
  severity_normalized: Severity;
  severity_calibrated: Severity;
  severity_attrs: SeverityAttrs;

  // Location
  is_holistic: boolean;      // KEY-1 — true → no file:line anchor
  file_path_hash: string;    // sha256:... (in telemetry; raw path in run dir only)
  file_path?: string;        // raw path; only in run dir
  line?: number;
  line_range?: [number, number];

  // Content
  title: string;
  evidence: string;
  explanation: string;
  suggested_fix?: string;    // CAPTURED but suppressed from fixer prompt (KEY-3)
  confidence: number;        // [0, 1] — provider self-report (Kadavath calibration risk)

  // Verification (Probe 7 + gemini d1 §10.2 Deterministic Grounding)
  mechanically_verifiable: boolean;
  /** Departures from the severity_attrs schema in the model's raw output.
   *  Omitted when the model complied. Populated by parseSeverityAttrs. */
  schema_coercions?: Coercion[];
  verification_class?: VerificationClass;  // resolved to command via §2.3.5 registry

  // Channel provenance (§4 dual-channel parse — all dispatchers populate;
  // non-OpenRouter always emit channel: 'content' since their stdout has no
  // reasoning-channel split)
  channel: "content" | "reasoning";
  finding_kind: string;

  // Aggregation (set post-dedupe)
  dedupe_cluster_id?: string;
  is_cluster_representative?: boolean;
}

// ── Aggregated cluster (per §2.3 — JSONL line in aggregated.jsonl) ────────────
export interface AggregatedCluster {
  cluster_id: string;
  round: number;
  member_finding_ids: string[];
  member_count: number;

  // Cross-vendor signals (multiplier inputs per Appendix A.c)
  distinct_lineages: number;
  lineages_flagging: string[];
  has_western: boolean;
  has_eastern: boolean;
  multiplier_value: number;

  // Consensus severity
  severity_consensus: Severity;
  severity_distribution: Record<Severity, number>;

  /**
   * Convergence strength band derived from `distinct_lineages`. Required
   * at prompt-build time — the V2 arbiter template renders this field
   * directly. Populated by `annotateConvergenceMetadata` on the live path;
   * legacy corpus deserializers default to "low" when the field is absent
   * (matches what would have been produced for `distinct_lineages === 1`).
   * See spec 2026-05-12-convergence-as-signal-design.md §4.3.
   */
  convergence_strength: ConvergenceStrength;

  /**
   * @deprecated 2026-05-12 — legacy field from the convergence-downgrade
   * rule (PR #34, superseded by the 2026-05-12 convergence-as-signal spec).
   * New code does NOT populate this field. Kept in schema for parsing
   * legacy corpus records and old telemetry without deserializer errors.
   */
  severity_legacy_demote?: Severity;

  // Inherited from cluster representative
  title: string;
  is_holistic: boolean;
  file_path?: string;
  line?: number;
  category: SeverityAttrs["category"];
  code_path_type: SeverityAttrs["code_path_type"];
  evidence: string;
  explanation_consensus: string;
  mechanically_verifiable: boolean;
  verification_class?: VerificationClass;

  // Round-over-round tracking (per task 4.8 + 3.8a content-hash anchor)
  patch_applied: boolean;
  affected_code_changed: boolean;
  content_hash: string;       // sha256: per task 3.8a — enables fuzzy matching across line shifts/renames
  prior_round_cluster_id: string | null;
}

// ── Score JSON (per §2.4 — round-N/score.json) ────────────────────────────────
export interface ScoreComponent {
  cluster_id: string;
  severity_calibrated: Severity;
  weight: number;
  multiplier: number;
  penalty_contribution: number;
}

export interface ScoreJson {
  round: number;
  base_score: {
    starting: number;
    severity_penalty: number;
    components: ScoreComponent[];
    improvement_bonus: number;
    subtotal: number;
  };
  arbiter_adjustment: number | null;  // null on intermediate rounds; populated only after arbiter runs
  final_score: number | null;
  decision_inputs: {
    plateau_delta: number;             // ADR 010: round-over-round score improvement threshold
    merge_threshold: number;           // ONLY used in auto_merge.safety_conditions; NOT a primary gate
    max_rounds: number;
    current_round: number;
    unresolved_p0_p1_count: number;    // ADR 005 binary gate: 0 = arbiter eligible
    unresolved_p0_p1_clusters: string[];
    score_delta_from_prev_round: number | null;  // null on round 1
  };
}

// ── Run metadata (per §2.1 — runs/<run_id>/metadata.json) ─────────────────────
export interface ProviderInvocation {
  provider: string;
  model_id: string;
  invocation_params: InvocationParams;
  status: "pending" | "succeeded" | "rate_limited" | "auth_failed" | "timeout" | "parse_error" | "context_too_large" | "unavailable_cli" | "tool_crash";
  retry_after_seconds?: number;        // only when status === "rate_limited"
  failure_reason?: string;
}

export interface RunMetadata {
  run_id: string;
  pr_url: string;
  pr_diff_sha256: string;              // hash of input diff — invariant for replay
  pr_diff_path: string;                // serialized diff path within run dir
  preset_used: string;                 // e.g., "zero_cost"
  prompts_used: {
    review: string;                    // e.g., "review-v1.0"
    consolidate: string;
    fix: string;
    arbiter: string;
  };
  providers: ProviderInvocation[];
  /**
   * True when the run was dispatched with --mock, i.e. every provider replayed
   * a fixture and no model was contacted. Without this, a mock run and a live
   * run are indistinguishable after the fact: mocked providers are recorded
   * `succeeded` like any other. Any empirical claim drawn from a run directory
   * has to be able to exclude mock runs.
   */
  mock_mode: boolean;
  started_at: string;                  // ISO-8601
  paused_at?: string;
  paused_reason?: string;
  konsensu_version: string;            // e.g., "0.0.0-pre-alpha"
}

// ── Round history (per §2.6 — passed to fixer in round 2+) ────────────────────
export interface RoundHistorySummary {
  round: number;
  score: number;
  findings_summary: Array<{
    cluster_id: string;
    category: SeverityAttrs["category"];
    resolved: boolean;
  }>;
  fix_introduced_regressions: string[];   // cluster_ids appearing in next round
  fix_failed_to_resolve: string[];        // cluster_ids persisting from this round
}

export interface RoundHistory {
  current_round: number;
  prior_rounds: RoundHistorySummary[];
  anti_pingpong_directive: string;        // human-readable instruction to fixer
}

// ── Arbiter verdict V1 (per arbiter-verdict.json) ─────────────────────────────
// Legacy under V2 migration per ADR 021. Distinguished from VerdictV2 via the
// `prompt_version` field discriminant ("arbiter-v1.0" → V1; "arbiter-v2.0" → V2).
// Removed in a future minor version once V2 default flip + legacy deprecation
// completes (see redesign spec 2026-05-10 §7).
export interface ArbiterVerdict {
  verdict: "approve" | "decline";
  confidence: number;                     // [0, 1]
  reasoning: string;
  adjustment: number;                     // computed = confidence * 20 * sign(verdict)
  flagged_concerns: string[];             // any KEY-2 convergence-theater suspicions
  prompt_version: string;                 // arbiter prompt version used
}

// ── Verdict V2 (per ADR 021 + redesign spec 2026-05-10) ───────────────────────
// Per-round deliberator output. Fires at the end of the final round of any run
// (convergence, halt, or round-N cap), gated only by `!isMockMode && !args.reviewOnly`.
// Coexists with ArbiterVerdict via prompt_version discriminant; both shapes flow
// through the same `runs/<run-id>/arbiter-verdict.json` artifact path during
// migration. ArbiterOpts.fixDiffPath is OPTIONAL under V2 to handle cross-repo /
// --review-only / round-1-clean cases where no fix loop ran.
export type VerdictV2Decision =
  | "merge"
  | "merge_with_followup"
  | "block_pending_fixes"
  | "decline";

export interface VerdictV2 {
  verdict: VerdictV2Decision;
  confidence: number;                     // [0, 1]
  reasoning: string;
  /** Cluster IDs the deliberator considers must-fix-before-merge. */
  blocking_findings: string[];
  /** Cluster IDs flagged but not blocking. */
  advisory_findings: string[];
  /** Score adjustment for back-compat with §2.4 scoring: confidence × 20 × sign,
   *  where sign = +1 for merge|merge_with_followup, −1 for block_pending_fixes|decline. */
  adjustment: number;
  prompt_version: string;                 // e.g., "arbiter-v2.0" — discriminates V1 vs V2
}

/**
 * Union type during V1→V2 migration. Discriminated by `prompt_version`:
 *   - "arbiter-v1.0" → ArbiterVerdict (legacy)
 *   - "arbiter-v2.0" → VerdictV2
 * Once V2 becomes default + V1 is removed (per redesign spec 2026-05-10 §7
 * phase 4), this can be simplified to `VerdictV2` directly.
 */
export type AnyVerdict = ArbiterVerdict | VerdictV2;

/** Type guard discriminating V1 vs V2 via prompt_version prefix. */
export function isVerdictV2(v: AnyVerdict): v is VerdictV2 {
  return v.prompt_version.startsWith("arbiter-v2");
}

// ── Final state (per final-state.json) ────────────────────────────────────────
export type FinalDecision = "merged" | "arbiter_approved_label_only" | "escalated";

export type HaltReason =
  | "rounds_exhausted"
  | "plateau_detected"                   // ADR 010 delta-based
  | "arbiter_declined"
  | "quorum_not_met"
  | "convergence_theater_suspected"
  | "verification_oracle_failure"
  | "user_paused"
  | "review_only";

export interface FinalState {
  final_score: number;
  decision: FinalDecision;
  reason: HaltReason | "converged";
  label_to_apply: string;
  sticky_comment_md: string;
  actionable_for_user: string;
  degraded: boolean;                      // true if any provider failed but quorum held
  missing_providers: string[];            // populated when degraded
}

// ── Telemetry span (per §2.7 — OTel-compatible) ───────────────────────────────
export interface TelemetrySpan {
  trace_id: string;
  span_id: string;
  parent_span_id?: string;
  name: string;
  start_time: string;                     // ISO-8601 with millis
  end_time: string;
  attributes: {
    // OTel GenAI standard
    "gen_ai.request.model": string;
    "gen_ai.usage.input_tokens": number;
    "gen_ai.usage.output_tokens": number;
    "gen_ai.response.finish_reason": string;

    // Konsensu custom attributes (per Probe 9 telemetry conventions)
    "konsensu.run.id": string;
    "konsensu.round.number": number;
    "konsensu.reviewer.lineage": string;
    "konsensu.reviewer.region": LineageRegion;
    "konsensu.findings.count": number;
    "konsensu.findings.is_holistic_count": number;
    "konsensu.tokens_estimated": boolean;  // true for OAuth-CLI per KEY-5

    // review-tone v1 (optional — omitted on per-provider spans that predate tone)
    "konsensu.tone"?: Tone;
    "konsensu.tone_intensity"?: ToneIntensity;
  };
}

// ── Provider entry from lineages.json preset ──────────────────────────────────
// Format examples:
//   "claude"
//   "openrouter:free_qwen_coder"  (provider:capability resolves via providers.json alias)
//   "ollama:qwen"
export type ProviderEntry = string;
