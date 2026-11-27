import { test, expect } from "bun:test";
import {
  renderStickyCaveman,
  renderArbiterCaveman,
  renderCheckRunCaveman,
} from "../lib/render-caveman.ts";
import type { FindingRenderInput } from "../lib/render-caveman.ts";

const baseFinding = (over: Partial<FindingRenderInput> = {}): FindingRenderInput => ({
  cluster_id: "c1",
  file_path: "lib/foo.ts",
  line: 42,
  severity_consensus: "P0",
  description: "off-by-one on retry counter",
  suggested_fix: "use `<=` not `<`",
  distinct_lineages: ["claude", "codex", "gemini"],
  ...over,
});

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
    clusters: [baseFinding()],
    round: 2, maxRounds: 3, score: 47.3, deltaArrow: "Δ-2.1",
    statusEmoji: "🔁", runId: "abc123", nextStep: "address 1🔴 → re-run",
    intensity: "full",
  });
  expect(out).toContain("🪨 konsensu r2/3");
  expect(out).toContain("🔴 `lib/foo.ts:42` off-by-one on retry counter. fix: use `<=` not `<`. [3🤖]");
});

test("severity emoji map", () => {
  const c0 = baseFinding({ severity_consensus: "P0" });
  const c1 = baseFinding({ severity_consensus: "P1", cluster_id: "c2", file_path: "a.ts" });
  const c2 = baseFinding({ severity_consensus: "P2", cluster_id: "c3", file_path: "b.ts" });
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
      baseFinding({ severity_consensus: "P0" }),
      baseFinding({ severity_consensus: "P3", cluster_id: "c2", file_path: "nit.ts" }),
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
    clusters: [baseFinding({ severity_consensus: "P3", file_path: "nit.ts" })],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "✅", runId: "x", nextStep: "", intensity: "full",
  });
  expect(out).toContain("⚪ `nit.ts:42`");
});

test("cross-vendor matrix collapsible", () => {
  const out = renderStickyCaveman({
    clusters: [baseFinding()],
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
    clusters: [baseFinding()],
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
    clusters: [baseFinding({ severity_consensus: "P1" })],
    round: 2, maxRounds: 3, score: 50,
  });
  expect(r.conclusion).toBe("neutral");
  expect(r.summary).toContain("🪨 warnings");
});

test("renderCheckRunCaveman — P0 = failure", () => {
  const r = renderCheckRunCaveman({
    clusters: [baseFinding({ severity_consensus: "P0" })],
    round: 2, maxRounds: 3, score: 50,
  });
  expect(r.conclusion).toBe("failure");
  expect(r.summary).toContain("🪨 block");
});

test("ultra intensity abbreviates common prose words in description", () => {
  const out = renderStickyCaveman({
    clusters: [baseFinding({ description: "authentication check on configuration loader implementation" })],
    round: 1, maxRounds: 3, score: 0, deltaArrow: "",
    statusEmoji: "🔁", runId: "x", nextStep: "", intensity: "ultra",
  });
  // Ultra abbreviates common prose: authentication→auth, configuration→config, implementation→impl
  expect(out).toContain("auth");
  expect(out).toContain("config");
  expect(out).toContain("impl");
});
