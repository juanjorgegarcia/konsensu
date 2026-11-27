// SIGINT handler that records pause state into runs/<run_id>/metadata.json.
// The filesystem state in runDir is the ground truth for resume; metadata.json
// just records *why* the run stopped so operators can tell paused-by-user from
// crashed-or-killed.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function installPauseHandler(runDir: string, runId: string): void {
  const metadataPath = join(runDir, "metadata.json");

  process.on("SIGINT", () => {
    console.log("\nkonsensu: pausing after current operation...");

    try {
      // Read-modify-write metadata.json synchronously so we finish before exit.
      const raw = readFileSync(metadataPath, "utf8");
      const metadata = JSON.parse(raw) as Record<string, unknown>;
      metadata["paused_at"] = new Date().toISOString();
      metadata["paused_reason"] = "user_paused";
      writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));
      console.log(`konsensu: run ${runId} paused — resume with \`konsensu resume ${runId}\``);
    } catch (err) {
      // Filesystem state is the source of truth for resume; metadata is
      // supplementary, so don't block exit on a write failure.
      console.error(`konsensu: failed to update metadata.json on pause: ${String(err)}`);
    }

    process.exit(0);
  });
}
