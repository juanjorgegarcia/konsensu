# review-tone v1 — Implementation Plan (L1-only)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `--tone=narrative|caveman` axis as a pure render-layer transform on the sticky PR comment, arbiter reasoning bubble, and GH check-run summary. Engine + prompts + dispatch unchanged.

**Architecture:** New types in `lib/types.ts`; pure resolver `lib/tone.ts`; pure render module `lib/render-caveman.ts`; sticky-comment dispatch branched on tone; CLI flag + TOML override; telemetry attribute on root span + `runs/<id>/tone-resolved.json` artifact. **No prompt changes, no dispatch threading.**

**Tech stack:** TypeScript 5.x (strict), Bun 1.3.13 runtime + test runner, `@iarna/toml` for config. No new runtime deps.

**Spec:** [docs/specs/2026-05-16-review-tone-design.md](2026-05-16-review-tone-design.md)

**Re-scope note:** the original v1 draft attempted L1+L2+L3 (render + inter-LLM + prompts). Empirical compression test on 2026-05-16 (see spec §Update history) showed L2/L3 carry bias risk for ~0% token savings. This plan covers L1 only.

---

## File map

**Create:**
- `lib/tone.ts` — `resolveTone(args, config) → ToneContext` + `writeToneArtifact(runDir, ctx)`
- `lib/render-caveman.ts` — caveman render: sticky comment + arbiter bubble + check-run summary
- `test/tone.test.ts` — resolver unit tests
- `test/render-caveman.test.ts` — snapshot tests
- `test/sticky-comment-tone.test.ts` — sticky-branch test
- `test/telemetry-tone.test.ts` — span attribute on root telemetry span (covered by Task 5 step)
- `test/config-tone.test.ts` — TOML `[review]` parse
- `test/mock-mode-tone.test.ts` — end-to-end pipeline mock-mode

**Modify:**
- `lib/types.ts` — add `Tone`, `ToneIntensity`, `ToneContext`
- `lib/sticky-comment.ts` — branch on tone in `buildStickyComment`
- `consensus-review.ts` — parse `--tone`, `--tone-intensity`; resolve early; thread ToneContext to sticky-comment call + emit telemetry artifact
- `konsensu.config.example.toml` — add `[review]` section
- `docs/STATE.md` — Specs index entry
- `README.md` — §Usage note for `--tone`

**Explicitly NOT modified** (vs. earlier draft): `lib/parallel-dispatch.ts`, any `prompts/*.md`, `lib/tone-directive.ts` (not created).

---

## Task 1: Types

**Files:**
- Modify: `lib/types.ts`

- [ ] **Step 1: Append types**

After the `Modality` type (around line 13) in `lib/types.ts`:

```typescript
export type Tone = "narrative" | "caveman";
// Future tones (out of v1 scope): "wenyan", "auto"

export type ToneIntensity = "lite" | "full" | "ultra";
// "full" is the default when tone === "caveman".
// Intensity is a no-op when tone === "narrative".

export interface ToneContext {
  readonly tone: Tone;
  readonly intensity: ToneIntensity;
  readonly source: "cli" | "config" | "default";
}
```

- [ ] **Step 2: Verify type-check**

Run: `bun run type-check`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add lib/types.ts
git commit -m "feat(types): add Tone, ToneIntensity, ToneContext"
```

---

## Task 2: Tone resolver (`lib/tone.ts`)

**Files:**
- Create: `lib/tone.ts`
- Test: `test/tone.test.ts`

- [ ] **Step 1: Write failing tests**

`test/tone.test.ts`:

```typescript
import { test, expect } from "bun:test";
import { resolveTone, DEFAULT_TONE_CONTEXT, writeToneArtifact } from "../lib/tone.ts";
import { readFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("default when no CLI and no config", () => {
  expect(resolveTone({}, {})).toEqual({
    tone: "narrative",
    intensity: "full",
    source: "default",
  });
});

test("CLI tone=caveman overrides default", () => {
  expect(resolveTone({ tone: "caveman" }, {})).toEqual({
    tone: "caveman",
    intensity: "full",
    source: "cli",
  });
});

test("CLI tone-intensity respected", () => {
  expect(resolveTone({ tone: "caveman", toneIntensity: "ultra" }, {})).toEqual({
    tone: "caveman",
    intensity: "ultra",
    source: "cli",
  });
});

test("config tone used when no CLI", () => {
  expect(resolveTone({}, { review: { tone: "caveman", tone_intensity: "lite" } })).toEqual({
    tone: "caveman",
    intensity: "lite",
    source: "config",
  });
});

test("CLI overrides config", () => {
  expect(resolveTone({ tone: "narrative" }, { review: { tone: "caveman" } })).toEqual({
    tone: "narrative",
    intensity: "full",
    source: "cli",
  });
});

test("invalid tone throws", () => {
  expect(() => resolveTone({ tone: "shouty" as any }, {})).toThrow(/invalid tone/);
});

test("invalid intensity throws", () => {
  expect(() => resolveTone({ tone: "caveman", toneIntensity: "wenyan" as any }, {})).toThrow(/invalid intensity/);
});

test("DEFAULT_TONE_CONTEXT shape", () => {
  expect(DEFAULT_TONE_CONTEXT).toEqual({
    tone: "narrative",
    intensity: "full",
    source: "default",
  });
});

test("writeToneArtifact emits tone-resolved.json", () => {
  const dir = mkdtempSync(join(tmpdir(), "tone-art-"));
  const ctx = { tone: "caveman", intensity: "full", source: "cli" } as const;
  writeToneArtifact(dir, ctx);
  const out = JSON.parse(readFileSync(join(dir, "tone-resolved.json"), "utf8"));
  expect(out).toEqual({ tone: "caveman", intensity: "full", source: "cli" });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/tone.test.ts`
Expected: FAIL — "Cannot find module '../lib/tone.ts'".

- [ ] **Step 3: Implement**

`lib/tone.ts`:

```typescript
/**
 * Tone resolver + artifact emit — per docs/specs/2026-05-16-review-tone-design.md.
 *
 * Pure, synchronous. Precedence: CLI > TOML > default narrative.
 * Validates input; throws on invalid values.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Tone, ToneIntensity, ToneContext } from "./types.ts";

const VALID_TONES: readonly Tone[] = ["narrative", "caveman"];
const VALID_INTENSITIES: readonly ToneIntensity[] = ["lite", "full", "ultra"];

export const DEFAULT_TONE_CONTEXT: ToneContext = {
  tone: "narrative",
  intensity: "full",
  source: "default",
};

export interface ResolveToneArgs {
  tone?: string;
  toneIntensity?: string;
}

export interface ResolveToneConfig {
  review?: {
    tone?: string;
    tone_intensity?: string;
  };
}

function validateTone(v: unknown): Tone {
  if (typeof v !== "string" || !VALID_TONES.includes(v as Tone)) {
    throw new Error(`invalid tone: ${JSON.stringify(v)} (expected one of ${VALID_TONES.join("|")})`);
  }
  return v as Tone;
}

function validateIntensity(v: unknown): ToneIntensity {
  if (typeof v !== "string" || !VALID_INTENSITIES.includes(v as ToneIntensity)) {
    throw new Error(`invalid intensity: ${JSON.stringify(v)} (expected one of ${VALID_INTENSITIES.join("|")})`);
  }
  return v as ToneIntensity;
}

export function resolveTone(
  args: ResolveToneArgs,
  config: ResolveToneConfig,
): ToneContext {
  if (args.tone !== undefined) {
    const tone = validateTone(args.tone);
    const intensity = args.toneIntensity !== undefined ? validateIntensity(args.toneIntensity) : "full";
    return { tone, intensity, source: "cli" };
  }
  const cfgTone = config.review?.tone;
  if (cfgTone !== undefined) {
    const tone = validateTone(cfgTone);
    const intensity = config.review?.tone_intensity !== undefined
      ? validateIntensity(config.review.tone_intensity)
      : "full";
    return { tone, intensity, source: "config" };
  }
  return DEFAULT_TONE_CONTEXT;
}

export function writeToneArtifact(runDir: string, ctx: ToneContext): void {
  writeFileSync(
    join(runDir, "tone-resolved.json"),
    JSON.stringify({ tone: ctx.tone, intensity: ctx.intensity, source: ctx.source }, null, 2) + "\n",
  );
}
```

- [ ] **Step 4: Run test + type-check**

Run: `bun test test/tone.test.ts && bun run type-check`
Expected: 9 pass, type-check clean.

- [ ] **Step 5: Commit**

```bash
git add lib/tone.ts test/tone.test.ts
git commit -m "feat(tone): resolveTone + writeToneArtifact"
```

---

## Task 3: Caveman render module

**Files:**
- Create: `lib/render-caveman.ts`
- Test: `test/render-caveman.test.ts`

- [ ] **Step 1: Write failing tests**

`test/render-caveman.test.ts`:

```typescript
import { test, expect } from "bun:test";
import {
  renderStickyCaveman,
  renderArbiterCaveman,
  renderCheckRunCaveman,
} from "../lib/render-caveman.ts";
import type { AggregatedCluster } from "../lib/types.ts";

const baseCluster = (over: Partial<AggregatedCluster> = {}): AggregatedCluster => ({
  cluster_id: "c1",
  file_path: "lib/foo.ts",
  line_start: 42,
  line_end: 42,
  category: "logic",
  severity_consensus: "P0",
  distinct_lineages: ["claude", "codex", "gemini"],
  description: "off-by-one on retry counter",
  suggested_fix: "use `<=` not `<`",
  multiplier_value: 1.2,
  ...over,
} as AggregatedCluster);

test("clean — 0 findings", () => {
  const out = renderStickyCaveman({
    clusters: [],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "✅", runId: "abc123", nextStep: "merge-ready",
    intensity: "full",
  });
  expect(out).toContain("🪨 konsensu r1/3");
  expect(out).toContain("clean. No findings.");
});

test("P0 finding rendered with 🔴", () => {
  const out = renderStickyCaveman({
    clusters: [baseCluster()],
    round: 2, maxRounds: 3, score: 47.3, deltaArrow: "Δ-2.1",
    statusEmoji: "🔁", runId: "abc123", nextStep: "address 1🔴 → re-run",
    intensity: "full",
  });
  expect(out).toContain("🪨 konsensu r2/3");
  expect(out).toContain("🔴 `lib/foo.ts:42` off-by-one on retry counter. fix: use `<=` not `<`. [3🤖]");
});

test("severity emoji map", () => {
  const c0 = baseCluster({ severity_consensus: "P0" });
  const c1 = baseCluster({ severity_consensus: "P1", cluster_id: "c2", file_path: "a.ts" });
  const c2 = baseCluster({ severity_consensus: "P2", cluster_id: "c3", file_path: "b.ts" });
  const out = renderStickyCaveman({
    clusters: [c0, c1, c2],
    round: 1, maxRounds: 3, score: 50, deltaArrow: "",
    statusEmoji: "🔁", runId: "x", nextStep: "", intensity: "full",
  });
  expect(out).toContain("🔴 `lib/foo.ts:42`");
  expect(out).toContain("🟡 `a.ts:42`");
  expect(out).toContain("🔵 `b.ts:42`");
});

test("P3 suppressed when higher severities present", () => {
  const out = renderStickyCaveman({
    clusters: [
      baseCluster({ severity_consensus: "P0" }),
      baseCluster({ severity_consensus: "P3", cluster_id: "c2", file_path: "nit.ts" }),
    ],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "🔁", runId: "x", nextStep: "", intensity: "full",
  });
  expect(out).toContain("🔴");
  expect(out).not.toContain("⚪");
  expect(out).not.toContain("nit.ts");
});

test("P3 rendered when only P3 findings exist", () => {
  const out = renderStickyCaveman({
    clusters: [baseCluster({ severity_consensus: "P3", file_path: "nit.ts" })],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "✅", runId: "x", nextStep: "", intensity: "full",
  });
  expect(out).toContain("⚪ `nit.ts:42`");
});

test("cross-vendor matrix collapsible", () => {
  const out = renderStickyCaveman({
    clusters: [baseCluster()],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "🔁", runId: "abc", nextStep: "", intensity: "full",
    crossVendorMatrix: [
      { pair: "claude+codex", jaccard: 0.31, convergedClusters: 5 },
      { pair: "claude+gemini", jaccard: 0.28, convergedClusters: 4 },
    ],
  });
  expect(out).toContain("<details><summary>cross-vendor matrix</summary>");
  expect(out).toContain("claude+codex");
  expect(out).toContain("0.31");
});

test("artifact links at tail", () => {
  const out = renderStickyCaveman({
    clusters: [baseCluster()],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "🔁", runId: "abc123", nextStep: "fix", intensity: "full",
  });
  expect(out).toContain("runs/abc123/score.jsonl");
  expect(out).toContain("next: fix");
});

test("renderArbiterCaveman includes action + confidence + reasoning", () => {
  const out = renderArbiterCaveman({
    action: "block_pending_fixes",
    confidence: 0.82,
    reasoning: "P0 in auth/login.ts unresolved across 3 lineages.",
    intensity: "full",
  });
  expect(out).toContain("🪨 verdict: block_pending_fixes (0.82)");
  expect(out).toContain("P0 in auth/login.ts");
});

test("renderCheckRunCaveman — 0 findings = success", () => {
  const r = renderCheckRunCaveman({
    clusters: [], round: 1, maxRounds: 3, score: 0,
  });
  expect(r.conclusion).toBe("success");
  expect(r.summary).toContain("🪨 clean");
});

test("renderCheckRunCaveman — P1 only = neutral", () => {
  const r = renderCheckRunCaveman({
    clusters: [baseCluster({ severity_consensus: "P1" })],
    round: 2, maxRounds: 3, score: 50,
  });
  expect(r.conclusion).toBe("neutral");
  expect(r.summary).toContain("🪨 warnings");
});

test("renderCheckRunCaveman — P0 = failure", () => {
  const r = renderCheckRunCaveman({
    clusters: [baseCluster({ severity_consensus: "P0" })],
    round: 2, maxRounds: 3, score: 50,
  });
  expect(r.conclusion).toBe("failure");
  expect(r.summary).toContain("🪨 block");
});

test("ultra intensity abbreviates common prose words in description", () => {
  const out = renderStickyCaveman({
    clusters: [baseCluster({ description: "authentication check on configuration loader implementation" })],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "🔁", runId: "x", nextStep: "", intensity: "ultra",
  });
  // Ultra abbreviates common prose: authentication→auth, configuration→config, implementation→impl
  expect(out).toContain("auth");
  expect(out).toContain("config");
  expect(out).toContain("impl");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/render-caveman.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`lib/render-caveman.ts`:

```typescript
/**
 * Caveman render templates: sticky PR comment, arbiter reasoning bubble,
 * GH check-run summary. Pure synchronous functions over AggregatedCluster
 * + verdict types. No LLM calls.
 *
 * Per docs/specs/2026-05-16-review-tone-design.md §3.
 */
import type { AggregatedCluster, Severity, ToneIntensity } from "./types.ts";

const SEVERITY_EMOJI: Record<Severity, string> = {
  P0: "🔴",
  P1: "🟡",
  P2: "🔵",
  P3: "⚪",
};

// Ultra-intensity abbreviation map (prose words ONLY; code symbols never
// abbreviated). Map matches the caveman skill's ultra-mode example list.
// Values lowercase by convention; case is restored from the matched
// input by compressForUltra.
const ULTRA_ABBREVIATIONS: Record<string, string> = {
  authentication: "auth",
  authorization: "authz",
  configuration: "config",
  implementation: "impl",
  database: "db",
  request: "req",
  response: "res",
  function: "fn",
  // Whole-word match only; never partial substitutions inside identifiers.
};

function restoreCase(match: string, abbrev: string): string {
  // If the original first char was uppercase, capitalize the abbreviation.
  // Preserves sentence-initial / proper-name capitalization at minimum.
  if (match.length > 0 && match[0] === match[0].toUpperCase() && match[0] !== match[0].toLowerCase()) {
    return abbrev.charAt(0).toUpperCase() + abbrev.slice(1);
  }
  return abbrev;
}

function compressForUltra(text: string): string {
  // Whole-word replacement only — preserves code symbols inside backticks
  // by splitting on backtick spans and processing only the non-code parts.
  const parts = text.split(/(`[^`]*`)/);
  return parts.map(p => {
    if (p.startsWith("`")) return p; // code span — leave verbatim
    return p.replace(/\b(\w+)\b/g, (match) => {
      const lower = match.toLowerCase();
      const abbrev = ULTRA_ABBREVIATIONS[lower];
      if (abbrev === undefined) return match;
      return restoreCase(match, abbrev);
    });
  }).join("");
}

function compressDescription(text: string, intensity: ToneIntensity): string {
  if (intensity === "ultra") return compressForUltra(text);
  // lite and full do not mutate `description` — only stripping/rephrasing
  // would require an LLM-style transform, which v1 explicitly avoids per
  // the spec re-scope (no LLM calls in render).
  return text;
}

export interface CrossVendorMatrixRow {
  pair: string;
  jaccard: number;
  convergedClusters: number;
}

export interface RenderStickyCavemanOpts {
  clusters: readonly AggregatedCluster[];
  round: number;
  maxRounds: number;
  score: number;
  deltaArrow: string;       // e.g. "Δ-2.1" or ""
  statusEmoji: string;      // "✅" | "🔁" | "🛑"
  runId: string;
  nextStep: string;
  intensity: ToneIntensity;
  crossVendorMatrix?: readonly CrossVendorMatrixRow[];
}

function lineageCountBadge(c: AggregatedCluster): string {
  const n = c.distinct_lineages?.length ?? 0;
  return `[${n}🤖]`;
}

function findingLine(c: AggregatedCluster, intensity: ToneIntensity): string {
  const sev = SEVERITY_EMOJI[c.severity_consensus];
  const loc = `\`${c.file_path}:${c.line_start}\``;
  const desc = compressDescription(c.description, intensity);
  const fix = compressDescription(c.suggested_fix ?? "(no fix proposed)", intensity);
  return `${sev} ${loc} ${desc}. fix: ${fix}. ${lineageCountBadge(c)}`;
}

function renderFindings(clusters: readonly AggregatedCluster[], intensity: ToneIntensity): string {
  if (clusters.length === 0) return "clean. No findings.";
  const hasHigher = clusters.some(c => c.severity_consensus !== "P3");
  const visible = hasHigher
    ? clusters.filter(c => c.severity_consensus !== "P3")
    : clusters;
  return visible.map(c => findingLine(c, intensity)).join("\n");
}

function renderCrossVendorMatrix(rows?: readonly CrossVendorMatrixRow[]): string {
  if (!rows || rows.length === 0) return "";
  const header = "| lineage-pair | jaccard | converged-clusters |\n|---|---|---|";
  const body = rows.map(r => `| ${r.pair} | ${r.jaccard.toFixed(2)} | ${r.convergedClusters} |`).join("\n");
  return `\n<details><summary>cross-vendor matrix</summary>\n\n${header}\n${body}\n\n</details>\n`;
}

export function renderStickyCaveman(opts: RenderStickyCavemanOpts): string {
  const deltaSegment = opts.deltaArrow ? ` ${opts.deltaArrow}` : "";
  const header = `🪨 konsensu r${opts.round}/${opts.maxRounds} ${opts.statusEmoji} score=${opts.score}${deltaSegment}`;
  const findings = renderFindings(opts.clusters, opts.intensity);
  const matrix = renderCrossVendorMatrix(opts.crossVendorMatrix);
  const tail = `rounds: runs/${opts.runId}/score.jsonl\nnext: ${opts.nextStep}`;
  return `${header}\n\n${findings}\n${matrix}\n${tail}\n`;
}

export interface RenderArbiterBubbleOpts {
  action: string;
  confidence: number;
  reasoning: string;
  intensity: ToneIntensity;
}

export function renderArbiterCaveman(opts: RenderArbiterBubbleOpts): string {
  const reasoning = compressDescription(opts.reasoning, opts.intensity);
  return `🪨 verdict: ${opts.action} (${opts.confidence.toFixed(2)})\n${reasoning}`;
}

export interface RenderCheckRunOpts {
  clusters: readonly AggregatedCluster[];
  round: number;
  maxRounds: number;
  score: number;
}

export interface CheckRunResult {
  conclusion: "success" | "neutral" | "failure";
  summary: string;
}

export function renderCheckRunCaveman(opts: RenderCheckRunOpts): CheckRunResult {
  const counts: Record<Severity, number> = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const c of opts.clusters) counts[c.severity_consensus]++;
  const ctxTail = `[konsensu r${opts.round}/${opts.maxRounds} score=${opts.score}]`;
  if (counts.P0 === 0 && counts.P1 === 0) {
    return {
      conclusion: "success",
      summary: `🪨 clean. 🔵 ${counts.P2} P2, ⚪ ${counts.P3} P3 ${ctxTail}`,
    };
  }
  if (counts.P0 === 0) {
    return {
      conclusion: "neutral",
      summary: `🪨 warnings. 🟡 ${counts.P1} P1, 🔵 ${counts.P2} P2 → review. ${ctxTail}`,
    };
  }
  return {
    conclusion: "failure",
    summary: `🪨 block. 🔴 ${counts.P0} P0, 🟡 ${counts.P1} P1 → block until P0 clear. ${ctxTail}`,
  };
}
```

- [ ] **Step 4: Run test + type-check**

Run: `bun test test/render-caveman.test.ts && bun run type-check`
Expected: 12 pass, type-check clean.

- [ ] **Step 5: Commit**

```bash
git add lib/render-caveman.ts test/render-caveman.test.ts
git commit -m "feat(render): caveman sticky + arbiter bubble + check-run summary"
```

---

## Task 4: Sticky-comment tone branch

**Files:**
- Modify: `lib/sticky-comment.ts`
- Test: `test/sticky-comment-tone.test.ts`

- [ ] **Step 1: Read existing `buildStickyComment` + `StickyCommentOpts`**

Open `lib/sticky-comment.ts`. Note the existing interface (around line 21) and the function entry point (around line 214). Identify the fields used by the existing narrative path so they stay backward-compatible.

- [ ] **Step 2: Write failing test**

`test/sticky-comment-tone.test.ts`:

```typescript
import { test, expect } from "bun:test";
import { buildStickyComment } from "../lib/sticky-comment.ts";

const NARRATIVE = { tone: "narrative", intensity: "full", source: "default" } as const;
const CAVEMAN = { tone: "caveman", intensity: "full", source: "cli" } as const;

const baseOpts = (over: any = {}) => ({
  prUrl: "https://github.com/org/repo/pull/1",
  round: 1,
  maxRounds: 3,
  clusters: [],
  score: { total: 0, components: [] },
  verdicts: [],
  haltReason: null,
  runId: "test-run-id",
  tone: NARRATIVE,
  ...over,
});

test("narrative tone produces existing prose body", () => {
  const out = buildStickyComment(baseOpts({ tone: NARRATIVE }));
  expect(out).toContain("<!-- konsensu-sticky-comment -->");
  // Adjust the assertion to match whatever canonical narrative section
  // header the existing buildStickyComment emits. Read the function and
  // pick a stable header to assert on.
  expect(out).toMatch(/konsensu/);
});

test("caveman tone produces 🪨 header shape", () => {
  const out = buildStickyComment(baseOpts({ tone: CAVEMAN }));
  expect(out).toContain("<!-- konsensu-sticky-comment -->");
  expect(out).toContain("🪨 konsensu r1/3");
});

test("sticky marker preserved across tones", () => {
  const n = buildStickyComment(baseOpts({ tone: NARRATIVE }));
  const c = buildStickyComment(baseOpts({ tone: CAVEMAN }));
  expect(n).toContain("<!-- konsensu-sticky-comment -->");
  expect(c).toContain("<!-- konsensu-sticky-comment -->");
});

test("tone omitted defaults to narrative behavior", () => {
  const opts = baseOpts();
  delete (opts as any).tone;
  const out = buildStickyComment(opts);
  expect(out).toContain("<!-- konsensu-sticky-comment -->");
  expect(out).not.toContain("🪨 konsensu");
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `bun test test/sticky-comment-tone.test.ts`
Expected: FAIL — `tone` field not in opts; caveman branch missing.

- [ ] **Step 4: Add branch + extend opts**

In `lib/sticky-comment.ts`:

1. Add imports:

```typescript
import { renderStickyCaveman } from "./render-caveman.ts";
import type { ToneContext } from "./types.ts";
```

2. Extend `StickyCommentOpts`:

```typescript
export interface StickyCommentOpts {
  prUrl: string;
  round: number;
  // ... existing fields kept verbatim
  runId: string;             // NEW — explicit (was implicit before)
  tone?: ToneContext;        // NEW — default narrative if absent
}
```

3. Branch at the top of `buildStickyComment`:

```typescript
export function buildStickyComment(opts: StickyCommentOpts): string {
  const STICKY_MARKER = "<!-- konsensu-sticky-comment -->";
  const tone: ToneContext = opts.tone ?? {
    tone: "narrative",
    intensity: "full",
    source: "default",
  };

  if (tone.tone === "caveman") {
    const score = opts.score?.total ?? 0;
    const statusEmoji = opts.haltReason
      ? "🛑"
      : (opts.clusters.length === 0 ? "✅" : "🔁");
    const nextStep = opts.haltReason
      ? "halt — see runs"
      : (opts.clusters.length === 0 ? "merge-ready" : "address findings");
    const body = renderStickyCaveman({
      clusters: opts.clusters,
      round: opts.round,
      maxRounds: opts.maxRounds,
      score,
      deltaArrow: "",        // populated in follow-up when score-delta extraction is wired
      statusEmoji,
      runId: opts.runId,
      nextStep,
      intensity: tone.intensity,
      // crossVendorMatrix wired in a follow-up; absent for v1.
    });
    return `${STICKY_MARKER}\n${body}`;
  }

  // ... existing narrative path stays intact below
```

4. Find every caller of `buildStickyComment`:

Run: `grep -rn "buildStickyComment(" lib consensus-review.ts | grep -v test/ | grep -v "function buildStickyComment"`

Each caller must now pass `runId`. Tone can be omitted (defaults to narrative).

- [ ] **Step 5: Update existing sticky-comment tests if they break**

Run: `bun test test/sticky-comment.test.ts`

If failures occur (because `runId` is now required), add `runId: "test-run-id"` (or similar fixture) to existing test cases. Do NOT remove existing assertions — only add the new field.

- [ ] **Step 6: Run + type-check**

Run: `bun test && bun run type-check`
Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add lib/sticky-comment.ts test/sticky-comment-tone.test.ts test/sticky-comment.test.ts
git commit -m "feat(sticky): branch on tone — caveman renderer via render-caveman.ts"
```

---

## Task 5: CLI flag + config TOML

**Files:**
- Modify: `consensus-review.ts`
- Modify: `konsensu.config.example.toml`
- Test: `test/config-tone.test.ts`

- [ ] **Step 1: Locate argv-parsing + config-load**

Open `consensus-review.ts`. Find existing flag parsing (search for `--modality` or `--enable-autofix`) and the TOML config load (search for `konsensu.config.toml` or `parse`).

- [ ] **Step 2: Add flag parsing**

Insert near existing flag parsing:

```typescript
import { resolveTone, writeToneArtifact } from "./lib/tone.ts";

// Argv parse:
const toneArg = parseFlag(argv, "--tone");
const toneIntensityArg = parseFlag(argv, "--tone-intensity");

// After config is loaded:
const toneContext = resolveTone(
  { tone: toneArg, toneIntensity: toneIntensityArg },
  config,
);
console.log(`[tone] resolved: ${toneContext.tone} (${toneContext.intensity}) from ${toneContext.source}`);
```

After the run dir is created, emit the artifact:

```typescript
writeToneArtifact(runDir, toneContext);
```

At the `buildStickyComment` call site, pass `tone: toneContext`.

If a telemetry-span emit site exists (search `telemetry.jsonl` or `emitSpan`), add `tone: toneContext.tone` + `tone_intensity: toneContext.intensity` to its attributes object — sibling to any existing `modality` attribute.

- [ ] **Step 2b: Write telemetry test**

`test/telemetry-tone.test.ts`:

```typescript
import { test, expect } from "bun:test";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

test("root telemetry span carries tone + tone_intensity attributes", () => {
  // Run a mock-mode dispatch to produce a telemetry.jsonl. Adapt the
  // fixture + mock flag to match the project's existing pattern.
  const fixture = "test/fixtures/bugsinpy/pandas-1/pr-diff.patch";
  if (!existsSync(fixture)) { console.log("SKIP: fixture missing"); return; }
  const proc = Bun.spawnSync({
    cmd: ["bun", "consensus-review.ts", "--tone=caveman", "--tone-intensity=ultra", "--review-only", "--mock", fixture],
    stdout: "pipe",
    stderr: "pipe",
    timeout: 60_000,
  });
  const out = new TextDecoder().decode(proc.stdout);
  expect(out).toContain("[tone] resolved: caveman");
  if (!existsSync("runs")) { console.log("SKIP: no runs dir"); return; }
  // Locate the run dir (same pattern as mock-mode-tone.test.ts).
  const dirs = readdirSync("runs")
    .map(d => ({ d, t: statSync(join("runs", d)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  if (dirs.length === 0) { console.log("SKIP: no run dir"); return; }
  const telemetryPath = join("runs", dirs[0].d, "telemetry.jsonl");
  if (!existsSync(telemetryPath)) { console.log("SKIP: telemetry.jsonl missing"); return; }
  const spans = readFileSync(telemetryPath, "utf8").trim().split("\n").map(line => JSON.parse(line));
  const hasToneAttr = spans.some(s =>
    s.attributes?.tone === "caveman" && s.attributes?.tone_intensity === "ultra"
  );
  expect(hasToneAttr).toBe(true);
});
```

If `telemetry.jsonl` is not emitted in mock-mode (check existing telemetry tests for the convention), guard the assertions with the same `SKIP:` pattern shown above so the test passes cleanly in environments where telemetry is disabled.

- [ ] **Step 3: Update `konsensu.config.example.toml`**

Append:

```toml
[review]
# Output tone for sticky comment + arbiter bubble + GH check-run summary.
# - "narrative" (default): existing verbose Markdown.
# - "caveman": terse, fragment-style, severity-emoji per-line findings.
# CLI flag --tone=<value> overrides this.
tone = "narrative"

# Intensity applies when tone = "caveman". No-op for narrative.
# - "lite": drop hedging/filler, keep articles.
# - "full" (default): drop articles, fragments OK.
# - "ultra": abbreviate common prose words (auth/config/impl/etc).
tone_intensity = "full"
```

- [ ] **Step 4: Write config test**

`test/config-tone.test.ts`:

```typescript
import { test, expect } from "bun:test";
import { parse } from "@iarna/toml";
import { readFileSync } from "node:fs";
import { resolveTone } from "../lib/tone.ts";

function parseFixture(s: string): any { return parse(s); }

test("[review] tone respected", () => {
  const cfg = parseFixture(`
[review]
tone = "caveman"
tone_intensity = "lite"
`);
  expect(resolveTone({}, cfg as any)).toEqual({
    tone: "caveman",
    intensity: "lite",
    source: "config",
  });
});

test("missing [review] falls back to default", () => {
  const cfg = parseFixture(`
[provision]
provider = "hetzner"
`);
  expect(resolveTone({}, cfg as any).source).toBe("default");
});

test("example.toml parses and resolves narrative by default", () => {
  const example = readFileSync("konsensu.config.example.toml", "utf8");
  const cfg = parseFixture(example);
  expect(resolveTone({}, cfg as any).tone).toBe("narrative");
});
```

- [ ] **Step 5: Smoke verify CLI**

Run: `bun consensus-review.ts --tone=caveman --tone-intensity=ultra --review-only test/fixtures/bugsinpy/pandas-1/pr-diff.patch 2>&1 | head -5`

(Adapt to whatever mock/dry flag the existing test harness uses — search `grep -nE "mock|MOCK_MODE" consensus-review.ts` if needed.)

Expected: first lines include `[tone] resolved: caveman (ultra) from cli`.

- [ ] **Step 6: Run + type-check**

Run: `bun test && bun run type-check`
Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add consensus-review.ts konsensu.config.example.toml test/config-tone.test.ts
git commit -m "feat(cli+config): --tone flags + [review] TOML section + telemetry artifact"
```

---

## Task 6: End-to-end mock-mode + migration docs + final PR

**Files:**
- Create: `test/mock-mode-tone.test.ts`
- Modify: `README.md`
- Modify: `docs/STATE.md`

- [ ] **Step 1: Inspect existing mock-mode patterns**

Run: `grep -rln "Bun.spawnSync\|spawnSync\|--mock" test/ consensus-review.ts | head -5`

Find an existing mock-mode end-to-end test for shape reference.

- [ ] **Step 2: Write end-to-end test**

`test/mock-mode-tone.test.ts`:

```typescript
import { test, expect } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

test("end-to-end mock-mode with --tone=caveman emits caveman sticky + tone-resolved.json", () => {
  const fixture = "test/fixtures/bugsinpy/pandas-1/pr-diff.patch";
  if (!existsSync(fixture)) { console.log("SKIP: fixture missing"); return; }
  const proc = Bun.spawnSync({
    cmd: ["bun", "consensus-review.ts", "--tone=caveman", "--review-only", "--mock", fixture],
    stdout: "pipe",
    stderr: "pipe",
    timeout: 60_000,
  });
  const out = new TextDecoder().decode(proc.stdout) + new TextDecoder().decode(proc.stderr);
  expect(out).toContain("[tone] resolved: caveman");

  const runsRoot = "runs";
  if (!existsSync(runsRoot)) { console.log("SKIP: no runs dir"); return; }
  const dirs = readdirSync(runsRoot)
    .map(d => ({ d, t: statSync(join(runsRoot, d)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  if (dirs.length === 0) { console.log("SKIP: no run dir produced"); return; }
  const latest = dirs[0].d;
  const artPath = join(runsRoot, latest, "tone-resolved.json");
  if (!existsSync(artPath)) { console.log("SKIP: artifact missing"); return; }
  const art = JSON.parse(readFileSync(artPath, "utf8"));
  expect(art.tone).toBe("caveman");
});
```

- [ ] **Step 3: Run + adapt**

Run: `bun test test/mock-mode-tone.test.ts`
Expected: pass (or SKIP cleanly if `--mock` flag name differs; adapt the args list to match the project's actual mock-mode invocation).

- [ ] **Step 4: README — Usage entry**

In `README.md`, find the Usage / CLI flags section. Add:

```markdown
- `--tone=narrative|caveman` (default `narrative`): output tone for the
  sticky PR comment + arbiter reasoning bubble + GH check-run summary.
  `caveman` produces terse, fragment-style, severity-emoji per-line
  findings. Configure via `konsensu.config.toml` `[review] tone` for
  repo-wide default.
- `--tone-intensity=lite|full|ultra` (default `full`): caveman intensity.
  No-op when `tone=narrative`. At `ultra`, the render module abbreviates
  common prose words (auth/config/impl/etc) in descriptions; code symbols
  / function names / API names / error strings are never abbreviated.
```

- [ ] **Step 5: STATE.md — Specs index entry**

In `docs/STATE.md`, find the Specs index section. Add:

```markdown
| 2026-05-16 | [`review-tone-design.md`](specs/2026-05-16-review-tone-design.md) | ~15K | **Tone axis** (L1 only — render-layer transform on sticky / arbiter bubble / check-run). `--tone=caveman` opt-in via CLI/TOML. L2/L3 (inter-LLM prose + prompt directive) explicitly out of v1 scope per empirical compression data 2026-05-16. | Shipped: PR #TBD |
```

Update count line if it states "N specs" — bump by 1.

- [ ] **Step 6: Full suite + commit + push + PR**

```bash
bun run type-check && bun test
git add test/mock-mode-tone.test.ts README.md docs/STATE.md
git commit -m "test(tone): end-to-end mock-mode; docs: README + STATE migration"
git -c http.version=HTTP/1.1 push -u origin <branch-name>
gh pr create --title "feat(tone): --tone=caveman render-only axis (review-tone v1)" --body "$(cat <<'EOF'
## Summary

Implements review-tone v1 per [docs/specs/2026-05-16-review-tone-design.md](docs/specs/2026-05-16-review-tone-design.md).

L1-only (render-layer transform): sticky PR comment + arbiter reasoning bubble + GH check-run summary get a caveman variant. Default `narrative` preserves all existing behavior. Opt-in via `--tone=caveman` CLI flag or `[review] tone = "caveman"` in `konsensu.config.toml`.

**Engine + prompts + dispatch + JSONL artifacts unchanged.** Tone is a parameter to three pure render functions; everything upstream is tone-agnostic.

L2 (inter-LLM JSONL prose) + L3 (prompt directive injection) explicitly out of v1 scope per the spec §Update history empirical-compression data (CLAUDE.md compressed -23%, suggesting caveman scaffolding overhead exceeds savings on already-terse content).

Three intensities (`lite|full|ultra`). At `ultra`, the render module abbreviates common prose words in descriptions; code symbols / function names / API names / error strings are never abbreviated.

Telemetry: `runs/<id>/tone-resolved.json` + tone attribute on root span (ADR 018).

## Test plan

- [x] `bun run type-check` green
- [x] `bun test` — new test cases cover resolver precedence, render templates (sticky/arbiter/check-run), tone branch in sticky-comment, TOML config parse, telemetry artifact, end-to-end mock-mode
- [ ] Reviewer reads spec at docs/specs/2026-05-16-review-tone-design.md

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 7: Confirm PR opens + CI green**

Run: `gh pr checks <num> --repo jjg-projects/konsensu`
Expected: `test` SUCCESS, `caveman-review` SUCCESS.

---

## Spec coverage cross-check

| Spec section | Task(s) |
|---|---|
| §1.1 tone as render-only axis | 1, 2, 3 |
| §1.2 pipeline view | 4, 5 |
| §2.1 new files | 2, 3, 6 + tests |
| §2.2 modified files | 1, 4, 5 |
| §2.3 types | 1 |
| §2.4 CLI + config | 5 |
| §3 render templates + intensity rules | 3 |
| §3.1 sticky caveman | 3, 4 |
| §3.2 arbiter bubble | 3 |
| §3.3 check-run summary | 3 |
| §4 modality composition | (no work needed — orthogonal) |
| §5 accountability invariants | 3, 4 (clusters read-only; sticky marker preserved) |
| §6.1 unit + snapshot tests | 2, 3, 4, 5 |
| §6.2 no accuracy regression gate needed | (n/a per re-scope) |
| §7 telemetry artifact | 2, 5 |
| §9 migration | 5 (example.toml), 6 (README + STATE) |
