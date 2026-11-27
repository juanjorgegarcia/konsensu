import { describe, expect, test } from "bun:test";

import { parseSeverityAttrs } from "../lib/parse-severity-attrs.ts";

describe("parseSeverityAttrs", () => {
  test("records a coercion instead of silently accepting an out-of-schema value", () => {
    const { attrs, coercions } = parseSeverityAttrs({
      category: "logic",
      code_path_type: "auth",
      scope: "function",
      specificity: "medium",
    });

    expect(attrs.specificity).toBe("med");
    expect(coercions).toEqual([
      { field: "specificity", raw: "medium", resolved: "med", reason: "alias" },
    ]);
  });

  test("distinguishes an omitted field from a wrong one", () => {
    const { attrs, coercions } = parseSeverityAttrs({
      category: "error_handler", // a code_path_type value in the wrong field
      code_path_type: "auth",
      scope: "function",
      // specificity omitted entirely
    });

    expect(attrs.category).toBe("other");
    expect(attrs.specificity).toBe("med");

    const byField = Object.fromEntries(coercions.map((c) => [c.field, c.reason]));
    expect(byField.category).toBe("fallback");
    expect(byField.specificity).toBe("missing");
  });
});
