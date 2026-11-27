import { test, expect } from "bun:test";
import { buildStickyComment } from "../lib/sticky-comment.ts";
import type { AggregatedCluster, ScoreJson } from "../lib/types.ts";

const NARRATIVE = { tone: "narrative", intensity: "full", source: "default" } as const;
const CAVEMAN = { tone: "caveman", intensity: "full", source: "cli" } as const;

const minimalScore: ScoreJson = {
  round: 1,
  base_score: { starting: 100, severity_penalty: 0, components: [], improvement_bonus: 0, subtotal: 0 },
  arbiter_adjustment: null,
  final_score: null,
  decision_inputs: {
    plateau_delta: 5,
    merge_threshold: 80,
    max_rounds: 3,
    current_round: 1,
    unresolved_p0_p1_count: 0,
    unresolved_p0_p1_clusters: [],
    score_delta_from_prev_round: null,
  },
};

const baseOpts = (over: any = {}) => ({
  prUrl: "https://github.com/org/repo/pull/1",
  round: 1,
  maxRounds: 3,
  clusters: [] as AggregatedCluster[],
  score: minimalScore,
  runDir: "/tmp/run",
  runId: "test-run-id",
  totalActiveLineages: 3,
  dryRun: true as const,
  tone: NARRATIVE,
  ...over,
});

test("narrative tone produces existing prose body", () => {
  const out = buildStickyComment(baseOpts({ tone: NARRATIVE }));
  expect(out).toContain("<!-- konsensu-sticky-comment -->");
  expect(out).toMatch(/konsensu cross-vendor review/);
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
