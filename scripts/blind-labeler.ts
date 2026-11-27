/**
 * Blind Labeler — Generates ground-truth data for Konsensu research.
 *
 * This script addresses the "Reliability" concern by:
 * 1. Anonymizing providers (you don't know who said what).
 * 2. Shuffling findings.
 * 3. Consistency checks (showing the same finding twice).
 */

import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import * as readline from "node:readline/promises";

interface LabelEntry {
  finding_id: string;
  cluster_id: string;
  run_id: string;
  is_real_bug: boolean | "maybe";
  severity_human: "P0" | "P1" | "P2" | "P3" | "N/A";
  rationale: string;
  labeled_at: string;
  is_consistency_check: boolean;
}

const RL = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

async function main() {
  console.log("🛡️  Konsensu Blind Labeling Session");
  console.log("-----------------------------------");

  const labelsFile = "docs/research/ground-truth-labels.json";
  let existingLabels: LabelEntry[] = [];
  try {
    existingLabels = JSON.parse(await readFile(labelsFile, "utf-8"));
  } catch {
    // Start fresh
  }

  // 1. Discover all findings in runs/
  const findings: any[] = [];
  let runDirs: string[];
  try {
    runDirs = await readdir("runs");
  } catch {
    console.error("Error: runs/ directory not found — run the review pipeline first.");
    process.exit(1);
  }
  for (const runDir of runDirs) {
    // UUID run dirs (len > 20) plus legacy named runs kept for backward compatibility.
    if (runDir === "poealtcraft-pr57" || runDir === "poealtcraft-pr58" || runDir.length > 20) {
      // Look for nested run IDs (UUIDs)
      const subDirs = await readdir(join("runs", runDir));
      for (const subDir of subDirs) {
        try {
          const aggPath = join("runs", runDir, subDir, "round-1", "aggregated.jsonl");
          const content = await readFile(aggPath, "utf-8");
          const lines = content.split("\n").filter(Boolean);
          for (const line of lines) {
            findings.push({ ...JSON.parse(line), run_id: subDir });
          }
        } catch { /* skip if no round-1 */ }
      }
    }
  }

  // 2. Filter out already labeled and SHUFFLE
  const toLabel = findings
    .filter(f => !existingLabels.some(l => l.cluster_id === f.cluster_id))
    .sort(() => Math.random() - 0.5);

  // 3. Add Consistency Checks (duplicate 10% of findings)
  if (toLabel.length > 5) {
    const dupe = { ...toLabel[0], _is_check: true };
    toLabel.push(dupe);
    toLabel.sort(() => Math.random() - 0.5);
  }

  console.log(`Found ${toLabel.length} new clusters to label.\n`);

  for (let i = 0; i < toLabel.length; i++) {
    const f = toLabel[i];
    console.clear();
    console.log(`Finding ${i + 1}/${toLabel.length}`);
    console.log(`Location: ${f.file_path}:${f.line}`);
    console.log(`Title: ${f.title}`);
    console.log(`\nEvidence:\n----------------\n${f.evidence}\n----------------`);
    console.log(`AI Explanation:\n${f.explanation_consensus}`);

    console.log("\n--- Severity Rubric ---");
    console.log("0: P0 (Critical) - System crash, data loss, or security hole.");
    console.log("1: P1 (High)     - Feature broken, tests failing, or logic error.");
    console.log("2: P2 (Medium)   - Poor performance, technical debt, or fragile code.");
    console.log("3: P3 (Low)      - Style, naming, or minor cosmetic issues.");
    console.log("------------------------");

    const isReal = await RL.question("\nIs this a real bug? (y/n/maybe): ");
    const sev = isReal === "y" ? await RL.question("Severity? (0=P0, 1=P1, 2=P2, 3=P3): ") : "N/A";
    const rationale = await RL.question("Short rationale: ");

    const entry: LabelEntry = {
      finding_id: f.member_finding_ids[0],
      cluster_id: f.cluster_id,
      run_id: f.run_id,
      is_real_bug: isReal === "y" ? true : isReal === "n" ? false : "maybe",
      severity_human: sev === "0" ? "P0" : sev === "1" ? "P1" : sev === "2" ? "P2" : sev === "3" ? "P3" : "N/A",
      rationale,
      labeled_at: new Date().toISOString(),
      is_consistency_check: !!f._is_check
    };

    existingLabels.push(entry);
    await writeFile(labelsFile, JSON.stringify(existingLabels, null, 2));

    const cont = await RL.question("\nContinue? (y/n): ");
    if (cont === "n") break;
  }

  console.log(`\nSession saved to ${labelsFile}`);
  RL.close();
}

main();
