/**
 * Tests for the arbiter / deliberator gate logic in consensus-review.ts.
 *
 * Covers ADR 021 §Update 2026-05-12:
 *   (a) Decouple from autofix gate — deliberator fires in review-only mode
 *       when --use-verdict-v2 is active.
 *   (b) Per-round firing in autofix mode — deliberator fires once per round,
 *       not once post-loop.
 *
 * These tests pin the gate semantics so the decoupling cannot silently regress.
 */

import { describe, expect, test } from "bun:test";

import { computeArbiterGate } from "../consensus-review.ts";

describe("computeArbiterGate — V2 path decoupled from effectiveReviewOnly", () => {
  test("V2 fires in review-only mode when !isMockMode", () => {
    // ADR 021 §Update 2026-05-12(a): effectiveReviewOnly must NOT block V2 gate.
    const open = computeArbiterGate({
      isMockMode: false,
      effectiveReviewOnly: true,  // review-only — old code would block here
      useVerdictV2: true,
      loopDecisionAction: "halt",
    });
    expect(open).toBe(true);
  });

  test("V2 fires when effectiveReviewOnly is false", () => {
    const open = computeArbiterGate({
      isMockMode: false,
      effectiveReviewOnly: false,
      useVerdictV2: true,
      loopDecisionAction: "halt",
    });
    expect(open).toBe(true);
  });

  test("V2 blocked by isMockMode (mock runs never pay LLM cost)", () => {
    const open = computeArbiterGate({
      isMockMode: true,
      effectiveReviewOnly: false,
      useVerdictV2: true,
      loopDecisionAction: "halt",
    });
    expect(open).toBe(false);
  });

  test("V2 blocked by isMockMode even in review-only mode", () => {
    const open = computeArbiterGate({
      isMockMode: true,
      effectiveReviewOnly: true,
      useVerdictV2: true,
      loopDecisionAction: "halt",
    });
    expect(open).toBe(false);
  });

  test("V1 path — arbiter_eligible opens gate (V1 semantics unchanged)", () => {
    const open = computeArbiterGate({
      isMockMode: false,
      effectiveReviewOnly: false,
      useVerdictV2: false,
      loopDecisionAction: "arbiter_eligible",
    });
    expect(open).toBe(true);
  });

  test("V1 path — halt does NOT open gate (V1 requires arbiter_eligible)", () => {
    const open = computeArbiterGate({
      isMockMode: false,
      effectiveReviewOnly: false,
      useVerdictV2: false,
      loopDecisionAction: "halt",
    });
    expect(open).toBe(false);
  });

  test("V1 path — review-only does NOT open gate (V1 unchanged by ADR 021 §Update)", () => {
    // V1 only gates on arbiter_eligible; review-only + V1 = no arbiter.
    const open = computeArbiterGate({
      isMockMode: false,
      effectiveReviewOnly: true,
      useVerdictV2: false,
      loopDecisionAction: "halt",
    });
    expect(open).toBe(false);
  });

  test("V1 path — isMockMode + arbiter_eligible = blocked", () => {
    const open = computeArbiterGate({
      isMockMode: true,
      effectiveReviewOnly: false,
      useVerdictV2: false,
      loopDecisionAction: "arbiter_eligible",
    });
    expect(open).toBe(false);
  });

  test("V2 fires on any loopDecisionAction (halt, continue, arbiter_eligible)", () => {
    // V2 is not gated on loopDecisionAction at all — it fires per-round
    // regardless of loop state.
    for (const action of ["halt", "continue", "arbiter_eligible", "rounds_exhausted"] as const) {
      const open = computeArbiterGate({
        isMockMode: false,
        effectiveReviewOnly: false,
        useVerdictV2: true,
        loopDecisionAction: action,
      });
      expect(open).toBe(true);
    }
  });
});
