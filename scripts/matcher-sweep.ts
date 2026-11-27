#!/usr/bin/env bun
/**
 * Matcher sweep: how much does "cross-model agreement" depend on the rule that
 * decides when two findings are the same finding?
 *
 * Reads raw per-provider findings (`runs/<run>/round-N/review/<provider>.jsonl`),
 * groups them within each run under several identity functions, and reports:
 *   - groups:               number of distinct findings after merging
 *   - multi-lineage groups: groups containing findings from 2+ lineages
 *   - merge rate:           multi-lineage groups / groups
 *
 * Usage:
 *   tar -xzf corpus/archives/runs-snapshot-20260913-public.tar.gz
 *   bun scripts/matcher-sweep.ts [runs-dir]
 *
 * The table in FINDINGS.md was computed on the full private corpus (1,687
 * findings). The public snapshot omits runs against private codebases, so the
 * absolute numbers differ; the point is the spread between rows.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

type Raw = Record<string, unknown>;

interface Finding {
  run: string;
  lineage: string;
  path: string;
  category: string;
  codePathType: string;
  title: string;
}

function attr(attrs: unknown, key: string): string {
  if (attrs && typeof attrs === "object") return String((attrs as Raw)[key] ?? "");
  // Some records store severity_attrs as a Python-style dict string.
  const m = String(attrs ?? "").match(new RegExp(`['"]${key}['"]\\s*:\\s*['"]([^'"]*)['"]`));
  return m?.[1] ?? "";
}

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (p.endsWith(".jsonl") && /round-\d+[\\/]review[\\/]/.test(p)) yield p;
  }
}

function load(runsDir: string): Finding[] {
  const out: Finding[] = [];
  for (const file of walk(runsDir)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      let r: Raw;
      try {
        r = JSON.parse(line);
      } catch {
        continue;
      }
      out.push({
        run: String(r.run_id ?? ""),
        lineage: String(r.lineage ?? r.provider ?? ""),
        path: String(r.file_path ?? ""),
        category: attr(r.severity_attrs, "category"),
        codePathType: attr(r.severity_attrs, "code_path_type"),
        title: String(r.title ?? "").slice(0, 120),
      });
    }
  }
  return out;
}

const IDENTITY: [string, (f: Finding) => string][] = [
  ["path │ category │ code_path_type │ title[0:120]", (f) => [f.path, f.category, f.codePathType, f.title].join("\u0000")],
  ["path │ category │ code_path_type", (f) => [f.path, f.category, f.codePathType].join("\u0000")],
  ["path │ category", (f) => [f.path, f.category].join("\u0000")],
  ["path", (f) => f.path],
];

const runsDir = process.argv[2] ?? "runs";
if (!existsSync(runsDir)) {
  console.error(`No runs directory at ${runsDir}. Extract the corpus archive first.`);
  process.exit(1);
}

const findings = load(runsDir);
const lineages = new Set(findings.map((f) => f.lineage));
console.log(`${findings.length} findings, ${new Set(findings.map((f) => f.run)).size} runs, ${lineages.size} lineages\n`);
console.log("| identity function | groups | multi-lineage | merge rate |");
console.log("| --- | ---: | ---: | ---: |");
for (const [name, key] of IDENTITY) {
  const groups = new Map<string, Set<string>>();
  for (const f of findings) {
    const k = f.run + "\u0001" + key(f);
    if (!groups.has(k)) groups.set(k, new Set());
    groups.get(k)!.add(f.lineage);
  }
  const multi = [...groups.values()].filter((s) => s.size > 1).length;
  const rate = groups.size ? ((100 * multi) / groups.size).toFixed(1) : "0.0";
  console.log(`| \`${name}\` | ${groups.size} | ${multi} | ${rate}% |`);
}
