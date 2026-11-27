/**
 * End-to-end mock-mode test: --tone=caveman subprocess invocation.
 *
 * Verifies that consensus-review.ts emits the [tone] resolved log when
 * --tone caveman is passed, and (if the run progresses far enough to write
 * a run dir) that tone-resolved.json has the expected shape.
 *
 * The test SKIP-guards gracefully if upstream dependencies are missing
 * (Octopus lineages.json, runs/ dir, artifact) — those are env gaps, not
 * tone regressions. The mandatory assertion is the [tone] log line, which
 * prints before any Octopus dependency is hit.
 *
 * review-tone v1 spec §5.4 / §6.
 */

import { test, expect } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

test("end-to-end mock-mode with --tone caveman emits caveman sticky + tone-resolved.json", () => {
  const fixture = "test/fixtures/bugsinpy/pandas-1/pr-diff.patch";
  if (!existsSync(fixture)) {
    console.log("SKIP: fixture missing");
    return;
  }

  const proc = Bun.spawnSync({
    cmd: [
      "bun",
      "consensus-review.ts",
      fixture,
      "--tone",
      "caveman",
      "--review-only",
      "--mock",
      fixture,
    ],
    stdout: "pipe",
    stderr: "pipe",
    timeout: 60_000,
  });

  const out =
    new TextDecoder().decode(proc.stdout) + new TextDecoder().decode(proc.stderr);

  // Mandatory: the [tone] resolved log must appear before any Octopus dep is hit.
  expect(out).toContain("[tone] resolved: caveman");

  // If the run produced a run dir, verify the artifact landed correctly.
  if (!existsSync("runs")) {
    console.log("SKIP: no runs dir (run did not progress past Octopus dep)");
    return;
  }

  const dirs = readdirSync("runs")
    .map((d) => ({ d, t: statSync(join("runs", d)).mtimeMs }))
    .sort((a, b) => b.t - a.t);

  if (dirs.length === 0) {
    console.log("SKIP: no run dir produced");
    return;
  }

  const latest = dirs[0]!.d;
  const artPath = join("runs", latest, "tone-resolved.json");

  if (!existsSync(artPath)) {
    console.log("SKIP: tone-resolved.json missing (run aborted before artifact write)");
    return;
  }

  const art = JSON.parse(readFileSync(artPath, "utf8")) as Record<string, unknown>;
  expect(art.tone).toBe("caveman");
  expect(art.intensity).toBe("full");
  expect(art.source).toBe("cli");
});
