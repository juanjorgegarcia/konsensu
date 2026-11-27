/**
 * Tests for scripts/extract-deliberator-record.sh.
 *
 * Covers per M4 spec (docs/specs/2026-05-11-m4-deliberator-efficiency-design.md):
 *   - Records emit per the v1 schema (§2.1) for a fully-populated run dir
 *   - Missing arbiter-verdict.json → deliberator_output: [] (halt case + in-flight)
 *   - Idempotent overwrite (re-run produces 1 line, not 2)
 *   - clustered_findings inlined from LAST round (not round-1 by default)
 *   - Storage layout (§2.3): comparison-smoke-* / comparison-batch-* land
 *     under v1/seed/; everything else under v1/continuous/
 *   - round_n: null when no round dirs are detected (not the internal 0
 *     sentinel)
 *
 * Pattern: build a synthetic run dir tree, invoke the bash script via
 * Bun.spawn, parse JSONL output, assert shape. Skips on Windows-without-bash;
 * runs cleanly on git-bash / WSL / Linux / macOS.
 */

import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "..", "scripts", "extract-deliberator-record.sh");

function makeTmpRoot(): string {
  return mkdtempSync(join(tmpdir(), "konsensu-extract-deliberator-"));
}

interface SeedOpts {
  rootDir: string;
  comparisonLabel: string;
  side: "v1" | "v2";
  uuid: string;
  metadata?: object;
  finalState?: object | null;
  arbiterVerdict?: object | null;
  inputDiff?: string;
  roundsAggregated?: Array<{ round: number; aggregated: string }>;
}

/**
 * Build a comparison run directory tree matching what consensus-review.ts
 * creates. Returns the absolute path to the comparison-<label>/ dir.
 */
function seedRun(opts: SeedOpts): string {
  const compDir = join(opts.rootDir, "runs", `comparison-${opts.comparisonLabel}`);
  const sideDir = join(compDir, opts.side, opts.uuid);
  mkdirSync(sideDir, { recursive: true });

  const metadata = opts.metadata ?? {
    run_id: opts.uuid,
    pr_url: "https://github.com/example/example/pull/1",
    pr_diff_sha256: "sha256:dead",
    preset_used: "zero_cost",
    prompts_used: { review: "review-v1.0", arbiter: "arbiter-v2.0" },
    providers: [
      { provider: "claude", model_id: "claude-sonnet-4-6", status: "succeeded" },
      { provider: "codex", model_id: "gpt-5.5", status: "succeeded" },
      { provider: "gemini", model_id: "gemini-2.5-pro", status: "rate_limited" },
    ],
    started_at: "2026-05-11T00:00:00.000Z",
    konsensu_version: "0.0.0-test",
  };
  writeFileSync(join(sideDir, "metadata.json"), JSON.stringify(metadata), "utf-8");

  if (opts.inputDiff !== undefined) {
    writeFileSync(join(sideDir, "input-diff.patch"), opts.inputDiff, "utf-8");
  }

  if (opts.finalState !== null) {
    const fs = opts.finalState ?? {
      final_score: 80,
      decision: "arbiter_approved_label_only",
      reason: "converged",
      label_to_apply: "konsensu/v1-arbiter-approved",
      sticky_comment_md: "",
      degraded: false,
      missing_providers: [],
    };
    writeFileSync(join(sideDir, "final-state.json"), JSON.stringify(fs), "utf-8");
  }

  if (opts.arbiterVerdict !== null && opts.arbiterVerdict !== undefined) {
    writeFileSync(
      join(sideDir, "arbiter-verdict.json"),
      JSON.stringify(opts.arbiterVerdict),
      "utf-8",
    );
  }

  const rounds = opts.roundsAggregated ?? [
    {
      round: 1,
      aggregated: JSON.stringify({
        cluster_id: "r1-c0",
        round: 1,
        title: "test cluster",
        severity_consensus: "P2",
        file_path: "lib/x.ts",
        line: 10,
      }),
    },
  ];
  for (const r of rounds) {
    const roundDir = join(sideDir, `round-${r.round}`);
    mkdirSync(roundDir, { recursive: true });
    writeFileSync(join(roundDir, "aggregated.jsonl"), r.aggregated, "utf-8");
  }

  return compDir;
}

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

async function runScript(args: string[], cwd: string): Promise<RunResult> {
  const proc = Bun.spawn(["bash", SCRIPT, ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  const exitCode = await proc.exited;
  return { stdout, stderr, exitCode };
}

function readJsonl(path: string): Array<Record<string, unknown>> {
  const raw = readFileSync(path, "utf-8");
  return raw
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

describe("extract-deliberator-record.sh", () => {
  test("emits v1-schema record for fully-populated run dir (V2 with verdict)", async () => {
    const root = makeTmpRoot();
    const verdict = {
      verdict: "merge_with_followup",
      confidence: 0.72,
      reasoning: "test reasoning",
      blocking_findings: [],
      advisory_findings: ["r1-c0"],
      adjustment: 14.4,
      prompt_version: "arbiter-v2.0",
    };
    seedRun({
      rootDir: root,
      comparisonLabel: "test-happy-v2",
      side: "v2",
      uuid: "test-uuid-happy",
      arbiterVerdict: verdict,
    });

    const result = await runScript(["runs/comparison-test-happy-v2"], root);
    expect(result.exitCode).toBe(0);

    const rec = readJsonl(
      join(root, "corpus/deliberator-records/v1/continuous/test-happy-v2-v2.jsonl"),
    )[0];
    expect(rec).toBeDefined();
    // Type narrow for TS strict-mode in test file:
    if (!rec) throw new Error("record missing");

    const input = rec.input as Record<string, unknown>;
    const round_context = input.round_context as Record<string, unknown>;
    const metadata = input.metadata as Record<string, unknown>;

    // §2.1 schema fields present:
    expect(rec.input).toBeDefined();
    expect(rec.deliberator_output).toBeDefined();
    expect(rec.label).toBeDefined();
    expect(rec.meta).toBeDefined();

    // input.* fields:
    expect(input.diff_sha).toBe("sha256:dead");
    expect((input.clustered_findings as unknown[]).length).toBe(1);
    expect(round_context.round_n).toBe(1);
    expect(round_context.gate_status).toBe("arbiter_approved_label_only");
    expect(metadata.preset).toBe("zero_cost");
    // providers_active only includes succeeded providers per §2.1:
    expect(metadata.providers_active).toEqual(["claude", "codex"]);

    // deliberator_output[0] correctness:
    const out = (rec.deliberator_output as Array<Record<string, unknown>>)[0];
    expect(out).toBeDefined();
    if (!out) throw new Error("deliberator output missing");
    expect(out.provider_id).toBe("anthropic/claude-opus-4.7");
    expect(out.verdict).toBe("merge_with_followup");
    expect(out.confidence).toBe(0.72);
    expect(out.advisory_findings).toEqual(["r1-c0"]);
    expect(out.prompt_version).toBe("arbiter-v2.0");
    // tokens/latency may be null in v1 records per §5:
    expect(out.tokens_in).toBeNull();
    expect(out.tokens_out).toBeNull();
    expect(out.latency_ms).toBeNull();

    // label.* all null until labeling per §4:
    const label = rec.label as Record<string, unknown>;
    expect(label.was_correct).toBeNull();
    expect(label.correction_target).toBeNull();
    expect(label.label_source).toBeNull();

    // meta.extraction_version pinned to "v1":
    const meta = rec.meta as Record<string, unknown>;
    expect(meta.extraction_version).toBe("v1");
    expect(meta.run_id).toBe("test-uuid-happy");
  });

  test("missing arbiter-verdict.json → deliberator_output: [] (V1 halt case)", async () => {
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "test-v1-halt",
      side: "v1",
      uuid: "test-uuid-halt",
      arbiterVerdict: null, // explicit absence — V1 halt case
      finalState: {
        final_score: 11,
        decision: "escalated",
        reason: "rounds_exhausted",
        label_to_apply: "konsensu-needs-review",
        sticky_comment_md: "",
        degraded: false,
        missing_providers: [],
      },
      roundsAggregated: [
        {
          round: 1,
          aggregated: JSON.stringify({ cluster_id: "r1-c0", round: 1, title: "r1" }),
        },
        {
          round: 2,
          aggregated: JSON.stringify({ cluster_id: "r2-c0", round: 2, title: "r2" }),
        },
        {
          round: 3,
          aggregated: JSON.stringify({ cluster_id: "r3-c0", round: 3, title: "r3" }),
        },
      ],
    });

    const result = await runScript(["runs/comparison-test-v1-halt"], root);
    // Exit 3 expected because the v2 side dir is absent (only v1 seeded).
    // The v1 side itself succeeds. Per spec §2.1, missing-side != error.
    expect([0, 3]).toContain(result.exitCode);

    const v1path = join(root, "corpus/deliberator-records/v1/continuous/test-v1-halt-v1.jsonl");
    const rec = readJsonl(v1path)[0];
    expect(rec).toBeDefined();
    if (!rec) throw new Error("record missing");

    // Critical assertion: empty deliberator_output array, not absent or null.
    expect(rec.deliberator_output).toEqual([]);
    // gate_status surfaces the halt reason from final-state.decision:
    const input = rec.input as Record<string, unknown>;
    const round_context = input.round_context as Record<string, unknown>;
    expect(round_context.gate_status).toBe("escalated");
    // round_n is the LAST round (3), not the first:
    expect(round_context.round_n).toBe(3);
    // clustered_findings is from the LAST round's aggregated.jsonl:
    expect((input.clustered_findings as Array<Record<string, unknown>>)[0]?.cluster_id).toBe(
      "r3-c0",
    );
  });

  test("missing arbiter-verdict.json + missing final-state.json → in_progress gate (mid-batch)", async () => {
    // Simulates an in-flight batch run: metadata.json exists, round-1
    // aggregated exists, but neither final-state nor arbiter-verdict has
    // been written yet. Record should still emit successfully.
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "test-in-flight",
      side: "v2",
      uuid: "test-uuid-inflight",
      arbiterVerdict: null,
      finalState: null, // explicit absence
    });

    const result = await runScript(["runs/comparison-test-in-flight"], root);
    expect([0, 3]).toContain(result.exitCode);

    const recs = readJsonl(
      join(root, "corpus/deliberator-records/v1/continuous/test-in-flight-v2.jsonl"),
    );
    expect(recs.length).toBe(1);
    const rec = recs[0]!;
    expect(rec.deliberator_output).toEqual([]);
    const input = rec.input as Record<string, unknown>;
    const round_context = input.round_context as Record<string, unknown>;
    expect(round_context.gate_status).toBe("in_progress");
  });

  test("idempotent overwrite — re-running produces 1 line, not 2", async () => {
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "test-idem",
      side: "v2",
      uuid: "test-uuid-idem",
      arbiterVerdict: {
        verdict: "merge",
        confidence: 0.9,
        reasoning: "",
        blocking_findings: [],
        advisory_findings: [],
        adjustment: 0,
        prompt_version: "arbiter-v2.0",
      },
    });

    const outPath = join(root, "corpus/deliberator-records/v1/continuous/test-idem-v2.jsonl");

    await runScript(["runs/comparison-test-idem"], root);
    expect(readJsonl(outPath).length).toBe(1);

    // Run again — overwrite, not append:
    await runScript(["runs/comparison-test-idem"], root);
    expect(readJsonl(outPath).length).toBe(1);

    // And a third time, to be safe:
    await runScript(["runs/comparison-test-idem"], root);
    expect(readJsonl(outPath).length).toBe(1);
  });

  // Windows process spawn overhead is ~0.2-0.5s per bash/jq invocation; --all
  // with 2 runs accumulates ~22 such spawns, which exceeds the 5s Bun default
  // on GHA windows-latest runners (observed: ~8s locally, sometimes more in CI).
  test("--all iterates over runs/comparison-*/ directories", async () => {
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "test-bulk-a",
      side: "v2",
      uuid: "uuid-a",
      arbiterVerdict: {
        verdict: "merge",
        confidence: 0.9,
        reasoning: "",
        blocking_findings: [],
        advisory_findings: [],
        adjustment: 0,
        prompt_version: "arbiter-v2.0",
      },
    });
    seedRun({
      rootDir: root,
      comparisonLabel: "test-bulk-b",
      side: "v2",
      uuid: "uuid-b",
      arbiterVerdict: {
        verdict: "decline",
        confidence: 0.4,
        reasoning: "",
        blocking_findings: ["r1-c0"],
        advisory_findings: [],
        adjustment: -10,
        prompt_version: "arbiter-v2.0",
      },
    });

    const result = await runScript(["--all"], root);
    expect([0, 3]).toContain(result.exitCode);

    // Both labels produced records:
    const aRec = readJsonl(
      join(root, "corpus/deliberator-records/v1/continuous/test-bulk-a-v2.jsonl"),
    )[0]!;
    const bRec = readJsonl(
      join(root, "corpus/deliberator-records/v1/continuous/test-bulk-b-v2.jsonl"),
    )[0]!;
    expect((aRec.deliberator_output as Array<Record<string, unknown>>)[0]!.verdict).toBe("merge");
    expect((bRec.deliberator_output as Array<Record<string, unknown>>)[0]!.verdict).toBe(
      "decline",
    );
  }, 30000);

  test("non-existent run dir → exit 1", async () => {
    const root = makeTmpRoot();
    const result = await runScript(["runs/comparison-does-not-exist"], root);
    expect(result.exitCode).toBe(1);
  });

  test("jq schema validity — output is valid JSONL (parses cleanly)", async () => {
    // Per spec §2.1, every record is a single JSON object on a single line.
    // This test pipes the produced file through `jq -e .` (the same check
    // downstream consumers will perform).
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "test-jq-valid",
      side: "v2",
      uuid: "uuid-jq",
      arbiterVerdict: {
        verdict: "block_pending_fixes",
        confidence: 0.55,
        reasoning: "multi-line\nreasoning text\nwith \"quotes\" and special chars: $ ` \\",
        blocking_findings: ["r1-c0", "r1-c1"],
        advisory_findings: [],
        adjustment: -5,
        prompt_version: "arbiter-v2.0",
      },
    });

    await runScript(["runs/comparison-test-jq-valid"], root);
    const outPath = join(
      root,
      "corpus/deliberator-records/v1/continuous/test-jq-valid-v2.jsonl",
    );

    // Validate via jq subprocess (this is what consumers do).
    const proc = Bun.spawn(["jq", "-e", ".", outPath], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const exitCode = await proc.exited;
    expect(exitCode).toBe(0);

    // And via Bun's JSON.parse (already done in readJsonl, but explicit here):
    const rec = readJsonl(outPath)[0]!;
    const out = (rec.deliberator_output as Array<Record<string, unknown>>)[0]!;
    expect(out.verdict).toBe("block_pending_fixes");
    expect(out.blocking_findings).toEqual(["r1-c0", "r1-c1"]);
    // Special chars in reasoning survived JSON round-trip:
    expect(out.reasoning).toContain("\"quotes\"");
    expect(out.reasoning).toContain("$");
    expect(out.reasoning).toContain("`");
  });

  test("comparison-smoke-* routes to v1/seed/ per §2.3 storage layout", async () => {
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "smoke-pr-99",
      side: "v2",
      uuid: "uuid-smoke",
      arbiterVerdict: {
        verdict: "merge",
        confidence: 0.9,
        reasoning: "",
        blocking_findings: [],
        advisory_findings: [],
        adjustment: 0,
        prompt_version: "arbiter-v2.0",
      },
    });

    const result = await runScript(["runs/comparison-smoke-pr-99"], root);
    expect([0, 3]).toContain(result.exitCode);

    // Lands under seed/, NOT continuous/:
    const seedPath = join(root, "corpus/deliberator-records/v1/seed/smoke-pr-99-v2.jsonl");
    const continuousPath = join(
      root,
      "corpus/deliberator-records/v1/continuous/smoke-pr-99-v2.jsonl",
    );
    expect(readJsonl(seedPath).length).toBe(1);
    // Continuous path must not exist for this run:
    expect(() => readJsonl(continuousPath)).toThrow();
  });

  test("comparison-batch-* routes to v1/seed/ per §2.3 storage layout", async () => {
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "batch-pr-99",
      side: "v2",
      uuid: "uuid-batch",
      arbiterVerdict: {
        verdict: "merge",
        confidence: 0.9,
        reasoning: "",
        blocking_findings: [],
        advisory_findings: [],
        adjustment: 0,
        prompt_version: "arbiter-v2.0",
      },
    });

    const result = await runScript(["runs/comparison-batch-pr-99"], root);
    expect([0, 3]).toContain(result.exitCode);

    const seedPath = join(root, "corpus/deliberator-records/v1/seed/batch-pr-99-v2.jsonl");
    expect(readJsonl(seedPath).length).toBe(1);
  });

  test("non-bootstrap run-label routes to v1/continuous/ per §2.3 storage layout", async () => {
    // A label that doesn't match smoke-/batch- prefixes (the M4-γ hook case).
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "pr-77",
      side: "v2",
      uuid: "uuid-cont",
      arbiterVerdict: {
        verdict: "merge",
        confidence: 0.9,
        reasoning: "",
        blocking_findings: [],
        advisory_findings: [],
        adjustment: 0,
        prompt_version: "arbiter-v2.0",
      },
    });

    const result = await runScript(["runs/comparison-pr-77"], root);
    expect([0, 3]).toContain(result.exitCode);

    const continuousPath = join(
      root,
      "corpus/deliberator-records/v1/continuous/pr-77-v2.jsonl",
    );
    expect(readJsonl(continuousPath).length).toBe(1);
  });

  test("round_n is null when no round-* dirs are present (not 0 sentinel)", async () => {
    // §2.1 schema: round_n is integer N for round-N or null for "no rounds
    // yet detected". The internal bash 0-sentinel must NEVER reach output.
    const root = makeTmpRoot();
    seedRun({
      rootDir: root,
      comparisonLabel: "test-no-rounds",
      side: "v2",
      uuid: "uuid-noround",
      arbiterVerdict: null,
      finalState: null,
      // Override default rounds to empty:
      roundsAggregated: [],
    });

    const result = await runScript(["runs/comparison-test-no-rounds"], root);
    expect([0, 3]).toContain(result.exitCode);

    const rec = readJsonl(
      join(root, "corpus/deliberator-records/v1/continuous/test-no-rounds-v2.jsonl"),
    )[0]!;
    const input = rec.input as Record<string, unknown>;
    const round_context = input.round_context as Record<string, unknown>;
    // CRITICAL: null, not 0:
    expect(round_context.round_n).toBeNull();
    // clustered_findings still falls back to empty array:
    expect(input.clustered_findings).toEqual([]);
  });
});
