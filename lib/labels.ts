/**
 * GitHub PR label application via `gh` CLI.
 *
 * Per spec §3.5, konsensu applies one of a small enum of labels to a PR to
 * communicate halt state to humans (and to gate future tooling like Mergify).
 *
 * Label semantics:
 *   - konsensu/v1-arbiter-approved → arbiter approved, auto_merge disabled
 *   - konsensu/v1-auto-merged      → arbiter approved + auto_merge enabled +
 *                                    all safety conditions met (v1+)
 *   - konsensu-needs-review        → escalated for human review (any halt)
 *   - konsensu-quorum-fail         → providers_succeeded < quorum
 *   - konsensu-paused              → user-initiated pause
 *
 * Failure modes are SWALLOWED (warn + continue) — label application failure
 * must never halt the consensus loop. The sticky comment + run dir already
 * carry the halt evidence; labels are an affordance for humans skimming a
 * PR list, not a primary signal.
 */

import { getCleanEnv } from "./env.ts";

export type KonsensuLabel =
  | "konsensu/v1-arbiter-approved"
  | "konsensu/v1-auto-merged"
  | "konsensu-needs-review"
  | "konsensu-quorum-fail"
  | "konsensu-paused";

/**
 * Extract `owner/repo` from a GitHub PR URL.
 * Accepts `https://github.com/owner/repo/pull/123` shape.
 * Returns null if the URL doesn't parse.
 */
function extractRepo(prUrl: string): string | null {
  const m = prUrl.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/(?:pull|issues)\/\d+/i);
  return m && m[1] && m[2] ? `${m[1]}/${m[2]}` : null;
}

async function runGh(args: string[]): Promise<{ exitCode: number; stderr: string }> {
  const proc = Bun.spawn(["gh", ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: getCleanEnv(),
  });
  const [stderr, exitCode] = await Promise.all([
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { exitCode, stderr };
}

/**
 * Apply a konsensu label to the given PR.
 *
 * If `gh` reports the label doesn't exist (typical on first run in a fresh
 * repo), creates it via `gh label create` and retries once.
 */
export async function applyLabel(prUrl: string, label: KonsensuLabel): Promise<void> {
  try {
    const first = await runGh(["pr", "edit", prUrl, "--add-label", label]);
    if (first.exitCode === 0) return;

    // Detect "label not found" — gh phrasing varies; match a few flavors.
    const looksMissing = /not found|could not add label|no such label/i.test(first.stderr);
    const repo = extractRepo(prUrl);
    if (looksMissing && repo) {
      const create = await runGh(["label", "create", label, "--repo", repo, "--force"]);
      if (create.exitCode !== 0) {
        console.warn(`[labels] failed to create '${label}': ${create.stderr.slice(0, 300)}`);
        return;
      }
      const retry = await runGh(["pr", "edit", prUrl, "--add-label", label]);
      if (retry.exitCode !== 0) {
        console.warn(`[labels] retry add '${label}' failed: ${retry.stderr.slice(0, 300)}`);
      }
      return;
    }

    console.warn(`[labels] gh exit ${first.exitCode}: ${first.stderr.slice(0, 300)}`);
  } catch (err) {
    console.warn(`[labels] failed to apply '${label}': ${(err as Error).message}`);
  }
}
