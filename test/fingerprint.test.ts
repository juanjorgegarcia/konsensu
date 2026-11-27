import { describe, expect, test } from "bun:test";

import { computeFindingFingerprint, computeFindingInstanceId } from "../lib/fingerprint.ts";
import type { Finding } from "../lib/types.ts";

function makeF(overrides: Partial<Finding> = {}): Finding {
  return {
    finding_id: "f-default",
    run_id: "run-1",
    round: 1,
    prompt_version: "review-v1.0",
    provider: "claude",
    lineage: "anthropic",
    lineage_region: "western",
    model_id: "claude-sonnet-4-6",
    invocation_params: { temperature: null, max_tokens: null, seed: null },
    severity_raw: "P1",
    severity_normalized: "P1",
    severity_calibrated: "P1",
    severity_attrs: { category: "security", code_path_type: "auth", scope: "function", specificity: "high" },
    is_holistic: false,
    file_path_hash: "",
    file_path: "src/auth/session.ts",
    line: 42,
    title: "Session token compared with == instead of timing-safe equal",
    evidence: "",
    explanation: "",
    confidence: 0.8,
    mechanically_verifiable: false,
    channel: "content",
    finding_kind: "security",
    ...overrides,
  };
}

describe("ADR 016 Decision 1 — two-tier fingerprint", () => {
  test("fingerprint survives line drift, instance id does not", () => {
    const before = makeF({ line: 42 });
    const after = makeF({ line: 118 });

    const fpBefore = computeFindingFingerprint(before);
    const fpAfter = computeFindingFingerprint(after);
    expect(fpAfter).toBe(fpBefore);

    expect(computeFindingInstanceId(after, fpAfter)).not.toBe(
      computeFindingInstanceId(before, fpBefore),
    );
  });
});
