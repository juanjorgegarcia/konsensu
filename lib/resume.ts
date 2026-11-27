// Filesystem-walk resume detection per spec §3.3.
// Determines at which pipeline stage a run is incomplete so
// `konsensu resume <run_id>` can continue from the right point.

import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ScoreJson } from "./types.ts";

export type ResumeStage =
  | "review"        // round-N/review/ dir incomplete or missing
  | "aggregate"     // aggregated.jsonl missing
  | "consolidate"   // consolidated-fix-plan.md missing
  | "fix"           // fix-diff.patch missing
  | "score"         // score.json missing
  | "loop"          // score.json present, loop check needed
  | "arbiter"       // zero P0/P1, arbiter-verdict.json missing
  | "halt"          // needs final-state.json
  | "done";         // final-state.json exists

export interface ResumePoint {
  stage: ResumeStage;
  round: number;          // which round is incomplete (1..maxRounds)
  message: string;        // human-readable
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function reviewDirHasJsonl(reviewDir: string): Promise<boolean> {
  try {
    const entries = await readdir(reviewDir);
    return entries.some((e) => e.endsWith(".jsonl"));
  } catch {
    return false;
  }
}

export async function detectResumePoint(
  runDir: string,
  maxRounds: number,
): Promise<ResumePoint> {
  // 1. Run already complete.
  if (await exists(join(runDir, "final-state.json"))) {
    return { stage: "done", round: maxRounds, message: "Run complete" };
  }

  // 2. Walk rounds first — this MUST precede the arbiter-verdict.json check.
  //    Per-round V2 (ADR 021 §Update 2026-05-12) writes arbiter-verdict.json on
  //    every round where the gate is open, including "continue" rounds where
  //    subsequent rounds still need to run.  Checking arbiter-verdict.json before
  //    the round walk would return stage:"halt" for a mid-run V2 interruption.
  for (let n = 1; n <= maxRounds; n++) {
    const roundDir = join(runDir, `round-${n}`);
    const reviewDir = join(roundDir, "review");

    if (!(await reviewDirHasJsonl(reviewDir))) {
      return { stage: "review", round: n, message: `Round ${n}: review incomplete` };
    }
    if (!(await exists(join(roundDir, "aggregated.jsonl")))) {
      return { stage: "aggregate", round: n, message: `Round ${n}: aggregate pending` };
    }
    if (!(await exists(join(roundDir, "consolidated-fix-plan.md")))) {
      return { stage: "consolidate", round: n, message: `Round ${n}: consolidate pending` };
    }
    if (!(await exists(join(roundDir, "fix-diff.patch")))) {
      return { stage: "fix", round: n, message: `Round ${n}: fix pending` };
    }
    if (!(await exists(join(roundDir, "score.json")))) {
      return { stage: "score", round: n, message: `Round ${n}: score pending` };
    }

    // score.json present — read it for loop decision.
    const raw = await readFile(join(roundDir, "score.json"), "utf8");
    const score = JSON.parse(raw) as ScoreJson;
    const unresolved = score.decision_inputs?.unresolved_p0_p1_count ?? 0;

    if (unresolved === 0) {
      // Arbiter eligible — check if arbiter already ran (verdict written).
      if (await exists(join(runDir, "arbiter-verdict.json"))) {
        return {
          stage: "halt",
          round: n,
          message: `Arbiter complete; final-state.json pending (round ${n})`,
        };
      }
      return {
        stage: "arbiter",
        round: n,
        message: `Round ${n}: zero unresolved P0/P1 — arbiter pending`,
      };
    }

    if (n === maxRounds) {
      // Last round, still has P0/P1 — halt path.
      return {
        stage: "halt",
        round: n,
        message: `Round ${n}: max rounds reached with ${unresolved} unresolved P0/P1`,
      };
    }

    // Otherwise loop continues to round n+1 — keep walking.
  }

  // Should be unreachable given the per-round halt guard, but be defensive.
  return {
    stage: "arbiter",
    round: maxRounds,
    message: `All ${maxRounds} rounds complete; arbiter pending`,
  };
}
