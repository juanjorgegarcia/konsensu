import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectResumePoint } from "../lib/resume.ts";

describe("detectResumePoint", () => {
  let runDir: string;

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), "konsensu-test-"));
  });

  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true });
  });

  test("empty run dir → stage: review, round 1", async () => {
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("review");
    expect(p.round).toBe(1);
  });

  test("review dir with claude.jsonl → stage: aggregate", async () => {
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), '{"finding_id":"f1"}\n');
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("aggregate");
    expect(p.round).toBe(1);
  });

  test("aggregated.jsonl present → stage: consolidate", async () => {
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), '{"finding_id":"f1"}\n');
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), '{"cluster_id":"c1"}\n');
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("consolidate");
    expect(p.round).toBe(1);
  });

  test("fix-diff.patch present → stage: score", async () => {
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), '{"finding_id":"f1"}\n');
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), '{"cluster_id":"c1"}\n');
    await writeFile(join(runDir, "round-1", "consolidated-fix-plan.md"), "# Fix Plan\n");
    await writeFile(join(runDir, "round-1", "fix-diff.patch"), "--- a/x\n+++ b/x\n");
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("score");
    expect(p.round).toBe(1);
  });

  test("score.json with P0/P1 remaining and round < maxRounds → continues to round 2 review", async () => {
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), "");
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), "");
    await writeFile(join(runDir, "round-1", "consolidated-fix-plan.md"), "");
    await writeFile(join(runDir, "round-1", "fix-diff.patch"), "");
    const score = {
      round: 1,
      base_score: { subtotal: 60 },
      decision_inputs: { unresolved_p0_p1_count: 2 },
    };
    await writeFile(join(runDir, "round-1", "score.json"), JSON.stringify(score));
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("review");
    expect(p.round).toBe(2);
  });

  test("score.json with zero P0/P1 → stage: arbiter", async () => {
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), "");
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), "");
    await writeFile(join(runDir, "round-1", "consolidated-fix-plan.md"), "");
    await writeFile(join(runDir, "round-1", "fix-diff.patch"), "");
    const score = {
      round: 1,
      base_score: { subtotal: 95 },
      decision_inputs: { unresolved_p0_p1_count: 0 },
    };
    await writeFile(join(runDir, "round-1", "score.json"), JSON.stringify(score));
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("arbiter");
    expect(p.round).toBe(1);
  });

  test("arbiter-verdict.json present, no final-state.json → stage: halt", async () => {
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), "");
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), "");
    await writeFile(join(runDir, "round-1", "consolidated-fix-plan.md"), "");
    await writeFile(join(runDir, "round-1", "fix-diff.patch"), "");
    const score = {
      round: 1,
      base_score: { subtotal: 95 },
      decision_inputs: { unresolved_p0_p1_count: 0 },
    };
    await writeFile(join(runDir, "round-1", "score.json"), JSON.stringify(score));
    await writeFile(join(runDir, "arbiter-verdict.json"), JSON.stringify({ verdict: "ok" }));
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("halt");
    expect(p.round).toBe(1);
  });

  test("max rounds reached with P0/P1 still unresolved → stage: halt", async () => {
    for (let n = 1; n <= 3; n++) {
      await mkdir(join(runDir, `round-${n}`, "review"), { recursive: true });
      await writeFile(join(runDir, `round-${n}`, "review", "claude.jsonl"), "");
      await writeFile(join(runDir, `round-${n}`, "aggregated.jsonl"), "");
      await writeFile(join(runDir, `round-${n}`, "consolidated-fix-plan.md"), "");
      await writeFile(join(runDir, `round-${n}`, "fix-diff.patch"), "");
      const score = {
        round: n,
        base_score: { subtotal: 60 },
        decision_inputs: { unresolved_p0_p1_count: 1 },
      };
      await writeFile(join(runDir, `round-${n}`, "score.json"), JSON.stringify(score));
    }
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("halt");
    expect(p.round).toBe(3);
  });

  test("final-state.json exists → stage: done", async () => {
    await writeFile(join(runDir, "final-state.json"), JSON.stringify({ final_score: 95 }));
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("done");
  });

  // ── Per-round V2 regression tests (ADR 021 §Update 2026-05-12) ────────────
  // With per-round V2, arbiter-verdict.json is written every round the gate is
  // open — including "continue" rounds.  Resume must NOT return stage:"halt"
  // when a subsequent round is still incomplete.

  test("V2 per-round: arbiter-verdict.json after round 1 continue does not mask incomplete round 2 review", async () => {
    // Round 1 complete with P0/P1 remaining (continue action) + arbiter-verdict.json
    // written by per-round V2 deliberator.
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), '{"finding_id":"f1"}\n');
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), "");
    await writeFile(join(runDir, "round-1", "consolidated-fix-plan.md"), "");
    await writeFile(join(runDir, "round-1", "fix-diff.patch"), "");
    const score = {
      round: 1,
      base_score: { subtotal: 60 },
      decision_inputs: { unresolved_p0_p1_count: 2 },
    };
    await writeFile(join(runDir, "round-1", "score.json"), JSON.stringify(score));
    // Per-round deliberator wrote arbiter-verdict.json at round 1 (continue action).
    await writeFile(join(runDir, "arbiter-verdict.json"), JSON.stringify({ verdict: "block_pending_fixes" }));
    // Round 2 not yet started.
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("review");
    expect(p.round).toBe(2);
  });

  test("V2 per-round: arbiter-verdict.json after round 2 continue does not mask incomplete round 3 review", async () => {
    for (let n = 1; n <= 2; n++) {
      await mkdir(join(runDir, `round-${n}`, "review"), { recursive: true });
      await writeFile(join(runDir, `round-${n}`, "review", "claude.jsonl"), '{"finding_id":"f1"}\n');
      await writeFile(join(runDir, `round-${n}`, "aggregated.jsonl"), "");
      await writeFile(join(runDir, `round-${n}`, "consolidated-fix-plan.md"), "");
      await writeFile(join(runDir, `round-${n}`, "fix-diff.patch"), "");
      await writeFile(
        join(runDir, `round-${n}`, "score.json"),
        JSON.stringify({ round: n, base_score: { subtotal: 70 }, decision_inputs: { unresolved_p0_p1_count: 1 } }),
      );
    }
    await writeFile(join(runDir, "arbiter-verdict.json"), JSON.stringify({ verdict: "block_pending_fixes" }));
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("review");
    expect(p.round).toBe(3);
  });

  test("V2 per-round: arbiter-verdict.json at zero-P0P1 round means halt (correct signal)", async () => {
    // Round 1 complete with zero P0/P1 + arbiter-verdict.json = arbiter ran, halt correct.
    await mkdir(join(runDir, "round-1", "review"), { recursive: true });
    await writeFile(join(runDir, "round-1", "review", "claude.jsonl"), '{"finding_id":"f1"}\n');
    await writeFile(join(runDir, "round-1", "aggregated.jsonl"), "");
    await writeFile(join(runDir, "round-1", "consolidated-fix-plan.md"), "");
    await writeFile(join(runDir, "round-1", "fix-diff.patch"), "");
    await writeFile(
      join(runDir, "round-1", "score.json"),
      JSON.stringify({ round: 1, base_score: { subtotal: 95 }, decision_inputs: { unresolved_p0_p1_count: 0 } }),
    );
    await writeFile(join(runDir, "arbiter-verdict.json"), JSON.stringify({ verdict: "approve" }));
    const p = await detectResumePoint(runDir, 3);
    expect(p.stage).toBe("halt");
    expect(p.round).toBe(1);
  });
});
