/**
 * Sticky PR comment — single-comment upsert via `gh pr comment --edit-last`.
 *
 * Per spec §3.5: konsensu posts ONE comment per PR, overwritten each round.
 * The HTML marker `<!-- konsensu-sticky-comment -->` lets future tooling
 * disambiguate it from human comments. Format is human-readable Markdown
 * (no JSON dump) — the full artifacts live in the run dir, this is a digest.
 *
 * `buildStickyComment` is a pure synchronous function (testable without gh CLI).
 * `postStickyComment` shells out to `gh` and SWALLOWS errors — sticky comment
 * failure must never halt the consensus loop (per ADR 005: human escalation
 * via labels + GitHub UI is the override path, sticky is informational only).
 */

import { getCleanEnv } from "./env.ts";
import { renderStickyCaveman, type FindingRenderInput } from "./render-caveman.ts";
import { DEFAULT_TONE_CONTEXT } from "./tone.ts";
import type { AggregatedCluster, AnyVerdict, HaltReason, ScoreJson, Severity, ToneContext } from "./types.ts";
import { isVerdictV2 } from "./types.ts";

const STICKY_MARKER = "<!-- konsensu-sticky-comment -->";

export interface StickyCommentOpts {
  /** GitHub PR URL (passed to `gh pr comment`). */
  prUrl: string;
  /** Current round number (1-indexed). */
  round: number;
  /** Max-rounds cap from preset (typically 3 per ADR 005). */
  maxRounds: number;
  /** Score JSON for the current round. */
  score: ScoreJson;
  /** Aggregated clusters for the current round (top 5 picked by penalty). */
  clusters: AggregatedCluster[];
  /** Halt reason (undefined while loop is still in progress). */
  haltReason?: HaltReason;
  /**
   * Arbiter (V1) or deliberator (V2) verdict when it ran this round; undefined
   * if it didn't. When present, the status line surfaces the verdict directly
   * (per ADR 021); when absent, falls back to "Round complete — continuing"
   * (V1 pre-arbiter / mid-loop rendering).
   */
  verdict?: AnyVerdict;
  /** Compact prior-round history; rendered in "Round history" section. */
  priorRoundScores?: Array<{ round: number; score: number; p0p1Count: number }>;
  /** Path to run dir — embedded in artifacts footer. */
  runDir: string;
  /**
   * Total distinct lineages active in this run. Denominator for the
   * `(N/M lineages)` rendering in formatSeverityCell. Cascaded from
   * consensus-review.ts where it is derived from preflight survivors
   * (or configured providers on skip-preflight / replay / mock paths).
   * See spec 2026-05-12-convergence-as-signal-design.md §5.1.1.
   */
  totalActiveLineages: number;
  /** When true, return markdown without invoking gh (for replay/tests). */
  dryRun?: boolean;
  /** Run identifier (e.g., short uuid). Required for caveman tail artifact links. */
  runId: string;
  /** Tone context — defaults to narrative if absent (back-compat). */
  tone?: ToneContext;
}

// ── Status line ───────────────────────────────────────────────────────────────

const HALT_STATUS: Record<HaltReason, string> = {
  rounds_exhausted: "⚠️ Rounds exhausted — escalated for human review",
  plateau_detected: "⚠️ Plateau detected — no progress in score",
  arbiter_declined: "❌ Arbiter declined — escalated for human review",
  quorum_not_met: "❌ Quorum not met — insufficient providers",
  convergence_theater_suspected: "⚠️ Convergence theater detected",
  verification_oracle_failure: "⚠️ Verification oracle failed",
  user_paused: "⏸ User paused",
  review_only: "Review-only run complete — fix loop skipped",
};

const V2_STATUS: Record<string, string> = {
  merge: "✅ Verdict: merge",
  merge_with_followup: "✅ Verdict: merge with follow-up",
  block_pending_fixes: "⚠️ Verdict: block pending fixes",
  decline: "❌ Verdict: decline",
};

function statusLine(opts: StickyCommentOpts): string {
  // Verdict takes precedence over haltReason — V2 fires on every final round
  // (including halt cases) per ADR 021, so the verdict is the canonical signal
  // when present. V1 verdict (approve/decline) is also surfaced when present.
  if (opts.verdict) {
    const v = opts.verdict;
    if (isVerdictV2(v)) {
      const advisoryCount = v.advisory_findings.length;
      const blockingCount = v.blocking_findings.length;
      const base = V2_STATUS[v.verdict] ?? `Verdict: ${v.verdict}`;
      const detail: string[] = [];
      if (blockingCount > 0) detail.push(`${blockingCount} blocking`);
      if (advisoryCount > 0) detail.push(`${advisoryCount} advisory`);
      const suffix = detail.length > 0 ? ` (${detail.join(", ")})` : "";
      return `${base}${suffix} — confidence ${v.confidence.toFixed(2)}`;
    }
    // V1
    return v.verdict === "approve"
      ? `✅ Arbiter approved — confidence ${v.confidence.toFixed(2)}`
      : `❌ Arbiter declined — confidence ${v.confidence.toFixed(2)}`;
  }
  if (opts.haltReason) return HALT_STATUS[opts.haltReason];
  if (opts.score.decision_inputs.unresolved_p0_p1_count === 0) {
    return "✅ Arbiter approved";
  }
  return "🔄 Round complete — continuing";
}

// ── Severity → numeric weight (for top-N ordering) ────────────────────────────

const SEVERITY_WEIGHT: Record<Severity, number> = { P0: 4, P1: 3, P2: 2, P3: 1 };

function clusterPenalty(c: AggregatedCluster): number {
  return c.multiplier_value * (SEVERITY_WEIGHT[c.severity_consensus] ?? 1);
}

// ── Markdown helpers ──────────────────────────────────────────────────────────

function formatLineageList(c: AggregatedCluster): string {
  const tag = c.has_eastern && c.has_western ? " ✓ cross-cultural" : "";
  return `${c.distinct_lineages} (${c.lineages_flagging.join(", ")})${tag}`;
}

function formatLocation(c: AggregatedCluster): string {
  if (c.is_holistic || !c.file_path) return "(holistic)";
  return c.line ? `${c.file_path}:${c.line}` : c.file_path;
}

function formatSeverityCell(
  c: AggregatedCluster,
  totalActiveLineages: number,
): string {
  // Render severity with (N/M lineages) annotation. N = distinct lineages
  // that flagged this cluster (signal of cross-vendor convergence);
  // M = total active lineages in the run (denominator from preflight
  // survivors). The arbiter — not this rendering — decides what to do
  // with low convergence. See spec 2026-05-12-convergence-as-signal-design.md.
  return `${c.severity_consensus} (${c.distinct_lineages}/${totalActiveLineages} lineages)`;
}

function buildFindingsTable(
  clusters: AggregatedCluster[],
  totalActiveLineages: number,
): string {
  const top = [...clusters].sort((a, b) => clusterPenalty(b) - clusterPenalty(a)).slice(0, 5);
  if (top.length === 0) return "_No findings._\n";

  const header =
    "| Cluster | Severity | Lineages flagging | Category | File:Line | Title |\n" +
    "|---|---|---|---|---|---|\n";
  const rows = top
    .map(
      (c) =>
        `| ${c.cluster_id} | ${formatSeverityCell(c, totalActiveLineages)} | ${formatLineageList(c)} | ${c.category} | ${formatLocation(c)} | ${c.title} |`,
    )
    .join("\n");
  return header + rows + "\n";
}

function buildCrossVendorSignal(clusters: AggregatedCluster[]): string {
  const flagging = clusters.filter(
    (c) => c.severity_consensus === "P0" || c.severity_consensus === "P1",
  );
  const allLineages = new Set<string>();
  for (const c of clusters) for (const l of c.lineages_flagging) allLineages.add(l);

  const crossCultural = clusters.find((c) => c.has_eastern && c.has_western);
  const culturalLine = crossCultural
    ? `- Cross-cultural agreement: ${crossCultural.cluster_id} caught by Western + Eastern — high confidence`
    : "- Cross-cultural agreement: none in top findings";

  return [
    `- Distinct lineages: ${allLineages.size} flagged across ${flagging.length} P0/P1 clusters`,
    culturalLine,
    "- Convergence theater check: see arbiter verdict in artifacts",
  ].join("\n");
}

function buildRoundHistorySection(
  prior: StickyCommentOpts["priorRoundScores"],
  current: { round: number; score: number; p0p1Count: number },
): string {
  const all = [...(prior ?? []), current];
  const lines: string[] = [];
  for (let i = 0; i < all.length; i++) {
    const r = all[i]!;
    const prev = i > 0 ? all[i - 1]! : null;
    const delta = prev ? r.score - prev.score : null;
    const deltaStr = delta === null ? "" : ` (${delta >= 0 ? "+" : ""}${delta})`;
    lines.push(`- Round ${r.round}: score ${r.score}${deltaStr}, ${r.p0p1Count} P0/P1`);
  }
  return lines.join("\n");
}

function buildNextSteps(clusters: AggregatedCluster[]): string {
  const lines: string[] = [];
  const top = [...clusters].sort((a, b) => clusterPenalty(b) - clusterPenalty(a)).slice(0, 5);
  const crossCultural = top.find((c) => c.has_eastern && c.has_western);
  if (crossCultural) {
    lines.push(
      `- Review ${crossCultural.cluster_id} manually — cross-cultural agreement = strong signal`,
    );
  }
  lines.push(
    "- If findings accepted as not-real-issues: human merges via standard GitHub UI (override is implicit)",
  );
  return lines.join("\n");
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Build the sticky-comment markdown. Pure / synchronous.
 *
 * Top-5 cluster ordering: `multiplier_value * severity_weight` descending,
 * where severity_weight = P0:4, P1:3, P2:2, P3:1.
 */
export function buildStickyComment(opts: StickyCommentOpts): string {
  const tone: ToneContext = opts.tone ?? DEFAULT_TONE_CONTEXT;

  if (tone.tone === "caveman") {
    // Map AggregatedCluster → FindingRenderInput at the boundary.
    const findings: FindingRenderInput[] = opts.clusters.map((c) => ({
      cluster_id: c.cluster_id,
      severity_consensus: c.severity_consensus,
      file_path: c.file_path,
      line: c.line,
      description: c.title,                          // AggregatedCluster.title → render-layer description
      suggested_fix: undefined,                       // not on AggregatedCluster; v1 omits
      distinct_lineages: c.lineages_flagging,         // string[] of lineage names
    }));
    // Match narrative path: prefer arbiter-adjusted final_score when present;
    // fall back to base_score.subtotal on intermediate rounds.
    const score = opts.score.final_score ?? opts.score.base_score.subtotal;
    // v1 caveman status omits opts.verdict — V2 arbiter verdicts (per ADR 021)
    // are not surfaced in the caveman header yet. Tracked for v1.1: extract a
    // shared deriveStatus(opts) helper covering verdict + haltReason + cluster
    // count, used by both renderStickyCaveman and the narrative statusLine().
    const statusEmoji = opts.haltReason
      ? "🛑"
      : opts.clusters.length === 0
        ? "✅"
        : "🔁";
    const nextStep = opts.haltReason
      ? "halt — see runs"
      : opts.clusters.length === 0
        ? "merge-ready"
        : "address findings";
    const body = renderStickyCaveman({
      clusters: findings,
      round: opts.round,
      maxRounds: opts.maxRounds,
      score,
      deltaArrow: "",        // populated by follow-up when score-delta extraction is wired
      statusEmoji,
      runId: opts.runId,
      nextStep,
      intensity: tone.intensity,
      // crossVendorMatrix wired in a follow-up; absent for v1.
    });
    return `${STICKY_MARKER}\n${body}`;
  }

  // ── Existing narrative path stays intact below ───────────────────────────
  const { round, maxRounds, score, clusters, runDir } = opts;
  const reason = opts.haltReason ?? "in_progress";

  const currentSummary = {
    round,
    score: score.base_score.subtotal,
    p0p1Count: score.decision_inputs.unresolved_p0_p1_count,
  };

  return [
    STICKY_MARKER,
    `## 🐙 konsensu cross-vendor review — round ${round} of ${maxRounds}`,
    "",
    `**Status**: ${statusLine(opts)}`,
    `**Score**: ${score.base_score.subtotal} / 100 (merge threshold: ${score.decision_inputs.merge_threshold})`,
    `**Reason**: \`${reason}\``,
    "",
    "### Findings (top 5 by penalty contribution)",
    "",
    buildFindingsTable(clusters, opts.totalActiveLineages),
    "### Cross-vendor signal",
    buildCrossVendorSignal(clusters),
    "",
    "### Round history",
    buildRoundHistorySection(opts.priorRoundScores, currentSummary),
    "",
    "### Next steps",
    buildNextSteps(clusters),
    "",
    `[Full artifacts: \`${runDir}\`]`,
    "",
  ].join("\n");
}

/**
 * Parse owner/repo/PR-number from a GitHub PR URL.
 * Returns null if the URL doesn't match the expected shape.
 */
function parsePrUrl(prUrl: string): { owner: string; repo: string; number: string } | null {
  const m = prUrl.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
  if (!m) return null;
  return { owner: m[1]!, repo: m[2]!, number: m[3]! };
}

/**
 * Look up an existing konsensu sticky comment on the PR by scanning comments
 * for the STICKY_MARKER. Returns the comment ID (as a string), or null if no
 * konsensu comment exists yet (the first-run case).
 *
 * Uses `gh api` rather than `gh pr comment --edit-last` because the latter
 * targets the most-recent comment regardless of author/marker, which would
 * overwrite human comments posted between konsensu rounds.
 */
async function findKonsensuCommentId(prUrl: string): Promise<string | null> {
  const parsed = parsePrUrl(prUrl);
  if (!parsed) return null;
  const { owner, repo, number } = parsed;

  const proc = Bun.spawn(
    [
      "gh", "api",
      `repos/${owner}/${repo}/issues/${number}/comments`,
      "--paginate",
      "--jq", `.[] | select(.body | contains("${STICKY_MARKER}")) | .id`,
    ],
    // stderr: "ignore" because we don't read it — leaving it as "pipe" would
    // let it fill the OS buffer and stall the process (same family of bug as
    // the PATCH path below).
    { stdout: "pipe", stderr: "ignore", env: getCleanEnv() },
  );
  const [stdout, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    proc.exited,
  ]);
  if (exitCode !== 0) return null;
  const ids = stdout.trim().split("\n").filter(Boolean);
  // If multiple matches exist (a prior bug), keep the first — the older one;
  // newer duplicates are tolerable until a cleanup pass.
  return ids[0] ?? null;
}

/**
 * Post (upsert) the sticky comment.
 *
 * Strategy: marker-based lookup via the embedded `<!-- konsensu-sticky-comment -->`
 * marker. If a konsensu comment already exists on the PR, PATCH it by ID via
 * `gh api`. Otherwise create a new comment via `gh pr comment`. This avoids the
 * `--edit-last` failure mode where a human comment posted between rounds would
 * be overwritten.
 *
 * Failure modes are SWALLOWED with a console warning — sticky comment is
 * informational; the consensus loop must not halt because gh isn't authed,
 * the PR URL is malformed, or the lookup transiently failed. Caller can pass
 * `dryRun: true` to skip gh entirely (used by replay + tests).
 */
export async function postStickyComment(opts: StickyCommentOpts): Promise<void> {
  const body = buildStickyComment(opts);
  if (opts.dryRun) return;

  try {
    const existingId = await findKonsensuCommentId(opts.prUrl);

    if (existingId) {
      // PATCH the existing comment by ID. gh api -F reads body from stdin
      // when "@-" is used, avoiding ARG_MAX limits on long markdown bodies.
      const parsed = parsePrUrl(opts.prUrl);
      if (!parsed) {
        console.warn(`[sticky-comment] could not parse PR URL: ${opts.prUrl}`);
        return;
      }
      const proc = Bun.spawn(
        [
          "gh", "api", "-X", "PATCH",
          `repos/${parsed.owner}/${parsed.repo}/issues/comments/${existingId}`,
          "-F", "body=@-",
        ],
        // stdout: "ignore" because gh api PATCH echoes the full updated comment
        // JSON (can exceed the ~64KB OS pipe buffer for long sticky markdown).
        // If left as "pipe" without a reader, gh blocks on write → proc.exited
        // never resolves → postStickyComment silently hangs.
        { stdin: "pipe", stdout: "ignore", stderr: "pipe", env: getCleanEnv() },
      );
      proc.stdin.write(body);
      proc.stdin.end();
      const [stderr, exitCode] = await Promise.all([
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      if (exitCode !== 0) {
        console.warn(`[sticky-comment] gh PATCH exit ${exitCode}: ${stderr.slice(0, 300)}`);
      }
      return;
    }

    // First konsensu run on this PR — create a new comment.
    const proc = Bun.spawn(
      ["gh", "pr", "comment", opts.prUrl, "--body-file", "-"],
      { stdin: "pipe", stdout: "ignore", stderr: "pipe", env: getCleanEnv() },
    );
    proc.stdin.write(body);
    proc.stdin.end();
    const [stderr, exitCode] = await Promise.all([
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (exitCode !== 0) {
      console.warn(`[sticky-comment] gh create exit ${exitCode}: ${stderr.slice(0, 300)}`);
    }
  } catch (err) {
    console.warn(`[sticky-comment] failed to post: ${(err as Error).message}`);
  }
}
