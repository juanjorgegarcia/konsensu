import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProviderEntry } from "./types.ts";
import { lookupSubstitutions, type SubstitutionEntry } from "./substitution-catalog.ts";

function sanitizeProvider(provider: string): string {
  return provider.replace(/[^a-zA-Z0-9_-]/g, "_");
}

/**
 * Generates a human-readable markdown proposal artifact for a substitution candidate.
 * Does not write to disk — see writeProposalArtifact for persistence.
 */
export function generateProposalMarkdown(
  entry: SubstitutionEntry,
  runId: string,
  reason: string,
): string {
  const now = new Date().toISOString();
  const lines: string[] = [];

  lines.push("# konsensu substitution proposal");
  lines.push("");
  lines.push(`**Excluded provider**: \`${entry.excluded_provider}\``);
  lines.push(`**Why excluded**: ${reason}`);
  lines.push(`**Run**: \`${runId}\``);
  lines.push(`**Generated**: ${now}`);
  lines.push("");

  lines.push("## Candidates");
  lines.push("");

  if (entry.candidates.length === 0) {
    lines.push("(none — see Notes below)");
  } else {
    entry.candidates.forEach((c, i) => {
      lines.push(`### Option ${i + 1}: \`${c.alias}\``);
      lines.push(`- **Model**: \`${c.model_id}\``);
      lines.push(`- **Lineage**: \`${c.lineage}\` (\`${c.region}\`)`);
      lines.push(`- **Why**: ${c.why}`);
      lines.push("");
    });
  }

  lines.push("## How to apply");
  lines.push("");
  lines.push("Edit `~/.claude-octopus/config/lineages.json` (active preset `zero_cost.providers`):");
  lines.push("");
  lines.push("```diff");
  lines.push(`- "${entry.excluded_provider}",`);
  lines.push(`+ "<chosen candidate alias>",`);
  lines.push("```");
  lines.push("");
  lines.push("Or add to `.konsensu/structural-quorum.json` if you want to relax the structural requirement instead.");

  if (entry.notes) {
    lines.push("");
    lines.push("## Notes");
    lines.push("");
    lines.push(entry.notes);
  }

  lines.push("");
  lines.push("---");
  lines.push("*This is a proposal artifact. konsensu does not auto-apply substitutions per ADR 018 (diagnostics-as-IP). User confirms via manual edit.*");

  return lines.join("\n");
}

/**
 * Writes a substitution proposal artifact to disk.
 * Path: <proposalsDir>/<sanitized-provider>.md
 *
 * Throws if no catalog entry exists for the given provider.
 * Returns the absolute path of the written file.
 */
export async function writeProposalArtifact(
  proposalsDir: string,
  runId: string,
  excludedProvider: ProviderEntry,
  reason: string,
): Promise<string> {
  const entry = lookupSubstitutions(excludedProvider);
  if (!entry) {
    throw new Error(`[self-heal] no catalog entry for provider: ${excludedProvider}`);
  }

  const md = generateProposalMarkdown(entry, runId, reason);
  const filename = `${sanitizeProvider(excludedProvider)}.md`;
  const filePath = join(proposalsDir, filename);

  await mkdir(proposalsDir, { recursive: true });
  await writeFile(filePath, md, "utf-8");

  return filePath;
}
