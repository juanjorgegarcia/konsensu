/**
 * Hidden Consensus Verifier — The "Shortcut"
 * 
 * Since the Phase 2 code doesn't merge findings yet, this script
 * uses the 'content_hash' to virtually group them and see if 
 * multi-vendor agreement improves precision.
 */

import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

async function main() {
  console.log("🔍 Verifying Hidden Consensus");
  console.log("-----------------------------\n");

  let labels: any[];
  try {
    labels = JSON.parse(await readFile("docs/research/ground-truth-labels.json", "utf-8"));
  } catch {
    console.error("Error: labels file not found — run scripts/blind-labeler.ts first.");
    process.exit(1);
  }

  let baseDirs: string[];
  try {
    baseDirs = await readdir("runs");
  } catch {
    console.error("Error: runs/ directory not found — run the review pipeline first.");
    process.exit(1);
  }
  
  // Virtual clusters: Map< "run_id|content_hash", { findings: any[], lineages: Set<string>, human_label: any } >
  const virtualClusters = new Map<string, { findings: any[], lineages: Set<string>, label: any }>();

  for (const label of labels) {
    const clusterData = await findClusterData(label.run_id, label.cluster_id, baseDirs);
    if (!clusterData) continue;

    // FUZZY KEY: Group by file, category, and a line bucket (e.g., same 10-line block)
    const lineBucket = Math.floor((clusterData.line || 0) / 10);
    const key = `${label.run_id}|${clusterData.file_path}|${clusterData.category}|${lineBucket}`;
    
    if (!virtualClusters.has(key)) {
      virtualClusters.set(key, { findings: [], lineages: new Set(), label: label.is_real_bug });
    }
    
    const v = virtualClusters.get(key)!;
    v.findings.push(clusterData);
    v.lineages.add(clusterData.lineages_flagging[0]);
    
    // Resolution: if any finding in the same virtual group is marked 'true', the whole group is 'true'
    if (label.is_real_bug === true) v.label = true;
  }

  const consensusStats = {
    single: { total: 0, real: 0, maybe: 0 },
    multi: { total: 0, real: 0, maybe: 0 },
    western_eastern: { total: 0, real: 0, maybe: 0 }
  };

  for (const v of virtualClusters.values()) {
    const lineages = Array.from(v.lineages);
    const isMulti = lineages.length > 1;
    
    // Western/Eastern Check (simple mapping for this shortcut)
    const isWestern = (l: string) => ["anthropic", "openai", "google"].includes(l);
    const isEastern = (l: string) => ["inclusionai", "tencent", "alibaba", "deepseek"].includes(l);
    
    const hasW = lineages.some(isWestern);
    const hasE = lineages.some(isEastern);
    const isWE = hasW && hasE;

    const target = isWE ? consensusStats.western_eastern : (isMulti ? consensusStats.multi : consensusStats.single);
    target.total++;
    if (v.label === true) target.real++;
    if (v.label === "maybe") target.maybe++;
  }

  console.log("Virtual Cluster Analysis (After Hidden Dedupe):");
  console.table([
    { Type: "Single Lineage", ...formatConsensus(consensusStats.single) },
    { Type: "Multi Lineage (Same Region)", ...formatConsensus(consensusStats.multi) },
    { Type: "Western + Eastern", ...formatConsensus(consensusStats.western_eastern) }
  ]);
  
  console.log("\n★ Insight: This table shows what happens when we UNIFY the voices.");
}

async function findClusterData(runId: string, clusterId: string, baseDirs: readonly string[]) {
    for (const d of baseDirs) {
        const fullPath = join("runs", d);
        let path = "";
        if (d === runId) path = fullPath;
        else {
            try {
                const sub = await readdir(fullPath);
                if (sub.includes(runId)) path = join(fullPath, runId);
            } catch {}
        }
        
        if (path) {
            try {
                const content = await readFile(join(path, "round-1", "aggregated.jsonl"), "utf-8");
                for (const line of content.split("\n").filter(Boolean)) {
                    const c = JSON.parse(line);
                    if (c.cluster_id === clusterId) return c;
                }
            } catch {}
        }
    }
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
