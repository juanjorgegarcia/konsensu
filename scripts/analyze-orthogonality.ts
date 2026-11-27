/**
 * Orthogonality Analyzer — Validates the Konsensu thesis using human labels.
 * 
 * It calculates:
 * 1. Precision per provider.
 * 2. Precision for Single vs. Multi-lineage clusters.
 * 3. The "Consensus Multiplier" effectiveness.
 */

import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

async function main() {
  console.log("📊 Konsensu Orthogonality Analysis");
  console.log("----------------------------------\n");

  let labels: any[];
  try {
    labels = JSON.parse(await readFile("docs/research/ground-truth-labels.json", "utf-8"));
  } catch {
    console.error("Error: labels file not found — run scripts/blind-labeler.ts first.");
    process.exit(1);
  }
  
  const stats: Record<string, { total: number, real: number, maybe: number }> = {};
  const consensusStats = {
    single: { total: 0, real: 0, maybe: 0 },
    multi: { total: 0, real: 0, maybe: 0 },
    western_eastern: { total: 0, real: 0, maybe: 0 }
  };

  let baseDirs: string[];
  try {
    baseDirs = await readdir("runs");
  } catch {
    console.error("Error: runs/ directory not found — run the review pipeline first.");
    process.exit(1);
  }

  for (const label of labels) {
    // Find the cluster data in runs/
    const runDir = label.run_id; 
    // We need to find where this run is stored (could be in poealtcraft-pr57/UUID or just UUID)
    let clusterData: any = null;

    for (const d of baseDirs) {
      const fullPath = join("runs", d);
      if (d === runDir) {
          clusterData = await findClusterInDir(fullPath, label.cluster_id);
      } else {
          // Check subdirs
          try {
              const subDirs = await readdir(fullPath);
              if (subDirs.includes(runDir)) {
                  clusterData = await findClusterInDir(join(fullPath, runDir), label.cluster_id);
              }
          } catch {}
      }
      if (clusterData) break;
    }

    if (!clusterData) continue;

    const lineages = clusterData.lineages_flagging || [];
    const isMulti = lineages.length > 1;
    const isWE = clusterData.has_western && clusterData.has_eastern;

    // Track per provider
    for (const lineage of lineages) {
      if (!stats[lineage]) stats[lineage] = { total: 0, real: 0, maybe: 0 };
      stats[lineage].total++;
      if (label.is_real_bug === true) stats[lineage].real++;
      if (label.is_real_bug === "maybe") stats[lineage].maybe++;
    }

    // Track consensus
    const target = isWE ? consensusStats.western_eastern : (isMulti ? consensusStats.multi : consensusStats.single);
    target.total++;
    if (label.is_real_bug === true) target.real++;
    if (label.is_real_bug === "maybe") target.maybe++;
  }

  console.log("Table 1: Provider Performance (Precision)");
  console.table(Object.entries(stats).map(([name, s]) => ({
    Provider: name,
    Total: s.total,
    "Real Bug %": ((s.real / s.total) * 100).toFixed(1) + "%",
    "Maybe %": ((s.maybe / s.total) * 100).toFixed(1) + "%"
  })));

  console.log("\nTable 2: Consensus Effectiveness");
  console.table([
    { Type: "Single Lineage", ...formatConsensus(consensusStats.single) },
    { Type: "Multi Lineage", ...formatConsensus(consensusStats.multi) },
    { Type: "Western + Eastern", ...formatConsensus(consensusStats.western_eastern) }
  ]);
}

async function findClusterInDir(dir: string, clusterId: string) {
    try {
        const content = await readFile(join(dir, "round-1", "aggregated.jsonl"), "utf-8");
        const lines = content.split("\n").filter(Boolean);
        for (const line of lines) {
            const c = JSON.parse(line);
            if (c.cluster_id === clusterId) return c;
        }
    } catch {}
    return null;
}

function formatConsensus(s: any) {
    return {
        Total: s.total,
        "Precision (Real)": s.total ? ((s.real / s.total) * 100).toFixed(1) + "%" : "0%",
        "Uncertainty (Maybe)": s.total ? ((s.maybe / s.total) * 100).toFixed(1) + "%" : "0%"
    };
}

main();
