import { test, expect } from "bun:test";

/**
 * ADR 002 §Update history 2026-05-14: konsensu's default dispatch path must use
 * (a) subscription-CLI subprocess, (b) free-tier API HTTP, (c) OpenRouter `:free`,
 * or (d) Ollama local. Never metered SDK. This test enforces (1)-(4) via static
 * scan for forbidden package imports.
 *
 * `import type` is exempt — types compile away, no runtime cost.
 *
 * Allowlist exists for legitimate exceptions (e.g., research-only paid scripts
 * gated by --paid flag). Each entry must reference a justification doc.
 */

const FORBIDDEN_PACKAGES = [
  "@anthropic-ai/sdk",
  "@anthropic-ai/bedrock-sdk",
  "@anthropic-ai/vertex-sdk",
  "openai",
  "@openai/agents",
] as const;

const SCAN_GLOBS = ["lib/**/*.ts", "scripts/**/*.ts", "*.ts"] as const;

const ALLOWLIST: ReadonlyMap<string, string> = new Map([
  // [file_path, justification_doc_path]
  // (empty at v1 — populate as exceptions arise)
]);

function isRuntimeImport(content: string, fromIndex: number): boolean {
  const lookback = content.slice(Math.max(0, fromIndex - 2000), fromIndex);
  const lastImportIdx = lookback.lastIndexOf("import");
  if (lastImportIdx === -1) return false;
  const importChunk = lookback.slice(lastImportIdx);
  if (/^import\s+type\b/m.test(importChunk)) return false;
  return true;
}

test("no metered LLM SDK runtime imports — ADR 002 §Update history 2026-05-14", async () => {
  const offenders: Array<{ file: string; pkg: string; kind: string }> = [];

  for (const pattern of SCAN_GLOBS) {
    for await (const file of new Bun.Glob(pattern).scan(".")) {
      if (ALLOWLIST.has(file)) continue;
      const content = await Bun.file(file).text();

      for (const pkg of FORBIDDEN_PACKAGES) {
        const esc = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        const fromRe = new RegExp(`from\\s+["']${esc}["']`, "g");
        for (const m of content.matchAll(fromRe)) {
          if (isRuntimeImport(content, m.index!)) {
            offenders.push({ file, pkg, kind: "from" });
          }
        }

        const reqRe = new RegExp(`require\\(\\s*["']${esc}["']\\s*\\)`);
        if (reqRe.test(content)) offenders.push({ file, pkg, kind: "require" });

        const dynRe = new RegExp(`import\\s*\\(\\s*["']${esc}["']\\s*\\)`);
        if (dynRe.test(content)) offenders.push({ file, pkg, kind: "dynamic" });
      }
    }
  }

  expect(
    offenders,
    `Metered LLM SDKs forbidden in lib/, scripts/, root *.ts. ADR 002 §Update history 2026-05-14: use CLI subprocess (subscription) or OpenRouter free-tier HTTP. To except a file, add it to ALLOWLIST with a justification doc path. Offenders: ${JSON.stringify(offenders, null, 2)}`,
  ).toEqual([]);
});

test("isRuntimeImport — multi-line type-only import is exempt", () => {
  const sample = `// some prelude\nimport type {\n  Anthropic,\n} from "@anthropic-ai/sdk";\n`;
  const fromIdx = sample.indexOf(`from`);
  expect(isRuntimeImport(sample, fromIdx)).toBe(false);
});

test("isRuntimeImport — single-line value import is runtime", () => {
  const sample = `import { Anthropic } from "@anthropic-ai/sdk";\n`;
  const fromIdx = sample.indexOf(`from`);
  expect(isRuntimeImport(sample, fromIdx)).toBe(true);
});

test("isRuntimeImport — `import type` followed by value `import` from same pkg", () => {
  const sample = `import type { Tools } from "@anthropic-ai/sdk";\nimport { Anthropic } from "@anthropic-ai/sdk";\n`;
  const fromMatches = [...sample.matchAll(/from/g)];
  expect(fromMatches.length).toBe(2);
  // Non-null on array access too (noUncheckedIndexedAccess: true in tsconfig);
  // the length=2 expect above guarantees the indices are populated.
  expect(isRuntimeImport(sample, fromMatches[0]!.index!)).toBe(false);
  expect(isRuntimeImport(sample, fromMatches[1]!.index!)).toBe(true);
});
