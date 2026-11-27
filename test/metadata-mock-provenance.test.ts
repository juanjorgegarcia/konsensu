import { test, expect } from "bun:test";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import type { RunMetadata } from "../lib/types.ts";

/**
 * A --mock run records every provider as `succeeded` with `model_id: "unknown"`,
 * exactly as a live run with an unparsed model would. Four runs in this repo's
 * runs/ tree were mock and indistinguishable from real ones until their
 * telemetry was read (a 14ms `run-total` span across 13 providers gave it away).
 *
 * `mock_mode` makes that structural instead of forensic. The labeled set for the
 * measurement release has to be able to exclude mock runs by field.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

async function readRunMetadata(outDir: string): Promise<RunMetadata> {
  const [runId] = await readdir(outDir);
  expect(runId, "no run directory was created").toBeDefined();
  return JSON.parse(
    await readFile(join(outDir, runId!, "metadata.json"), "utf-8"),
  ) as RunMetadata;
}

test("a --mock run records mock_mode: true", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "konsensu-mock-"));

  const proc = Bun.spawn(
    [
      "bun",
      join(REPO_ROOT, "consensus-review.ts"),
      join(REPO_ROOT, "test/fixtures/smoke/tiny-bug.diff"),
      "--mock",
      join(REPO_ROOT, "test/fixtures/smoke/smoke-findings.jsonl"),
      "--review-only",
      "--skip-preflight",
      "--out",
      outDir,
    ],
    { cwd: REPO_ROOT, stdout: "pipe", stderr: "pipe" },
  );
  await proc.exited;

  const metadata = await readRunMetadata(outDir);

  expect(metadata.mock_mode).toBe(true);

  // The trap this guards: every provider that dispatched is recorded
  // `succeeded`, so provider status alone can never distinguish the two run
  // kinds. (Providers absent from the dispatch registry fail for their own
  // reasons and are not part of the claim.)
  const dispatched = metadata.providers.filter((p) => p.status !== "unavailable_cli");
  expect(dispatched.length).toBeGreaterThan(0);
  expect(dispatched.every((p) => p.status === "succeeded")).toBe(true);
}, 120_000);

test("mock_mode is a required field on RunMetadata", async () => {
  // Compile-time guarantee, asserted structurally so a later `?` on the field
  // does not silently reintroduce runs that omit it.
  const src = await readFile(join(REPO_ROOT, "lib/types.ts"), "utf-8");
  expect(src).toContain("mock_mode: boolean;");
  expect(src).not.toContain("mock_mode?:");
});
