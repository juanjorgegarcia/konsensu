/**
 * Persist a provider's raw stdout/stream output to disk for postmortem.
 *
 * Motivation: when a provider returns 0 findings, dispatchers emit `console.warn`
 * with a 120-char truncated preview (audible-failure pattern established in
 * `dispatch-ollama.ts` via PR #15). For
 * deeper diagnosis (output adherence failures, prose-instead-of-JSONL,
 * reasoning-model chain-of-thought leakage), the full raw output is needed —
 * but historically dispatchers held it only in memory and discarded it after
 * parse. This helper writes the raw text to `runs/<runId>/round-<N>/raw/`
 * so trial postmortems can inspect what each provider actually emitted.
 *
 * Failure-safe: any persistence error (disk full, permission denied) is logged
 * via `console.warn` and swallowed. NEVER crashes the dispatch path —
 * postmortem helpers must not affect production behavior.
 *
 * Disabled when `KONSENSU_PERSIST_RAW=0`. Default: enabled. The runs/ tree is
 * gitignored, so persistence is local-only.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

function sanitizeProvider(provider: string): string {
  return provider.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export async function persistRawOutput(
  runId: string,
  round: number,
  provider: string,
  content: string,
  channel?: string,
): Promise<void> {
  if (process.env.KONSENSU_PERSIST_RAW === "0") return;
  if (!runId) return;
  const dir = join("runs", runId, `round-${round}`, "raw");
  const safeProvider = sanitizeProvider(provider);
  const filename = channel ? `${safeProvider}-${channel}.txt` : `${safeProvider}.txt`;
  const file = join(dir, filename);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(file, content, "utf-8");
  } catch (err) {
    const tag = channel ? `${provider}/${channel}` : provider;
    console.warn(
      `[raw-output] failed to persist raw for ${tag}: ${(err as Error).message.slice(0, 200)}`,
    );
  }
}
