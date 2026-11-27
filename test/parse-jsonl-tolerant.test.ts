import { describe, expect, test } from "bun:test";
import { extract_jsonl } from "../lib/parse-jsonl-tolerant.ts";

describe("extract_jsonl", () => {
  test("standard JSONL — one object per line", () => {
    const input = `{"a":1,"b":"x"}\n{"a":2,"b":"y"}\n{"a":3,"b":"z"}`;
    const r = extract_jsonl<{ a: number; b: string }>(input);
    expect(r.objects).toHaveLength(3);
    expect(r.objects[0]).toEqual({ a: 1, b: "x" });
    expect(r.objects[2]).toEqual({ a: 3, b: "z" });
    expect(r.parseErrors).toHaveLength(0);
  });

  test("multi-line pretty-print JSON — codegemma/granite_thinking pattern", () => {
    const input = `{
  "severity_raw": "P0",
  "category": "security",
  "title": "SQL injection in login flow",
  "evidence": "raw query concat with user input"
}
{
  "severity_raw": "P1",
  "category": "logic",
  "title": "Race condition on session check"
}`;
    const r = extract_jsonl<Record<string, string>>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.objects[0]?.severity_raw).toBe("P0");
    expect(r.objects[1]?.title).toBe("Race condition on session check");
    expect(r.parseErrors).toHaveLength(0);
  });

  test("chatty preamble before first JSON — granite-code:8b pattern", () => {
    const input = `Here are the findings from the code review based on the provided PR diff:

{"severity_raw":"P0","title":"hashPassword uses MD5"}
{"severity_raw":"P1","title":"missing rate limit on login endpoint"}`;
    const r = extract_jsonl<{ severity_raw: string; title: string }>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.objects[0]?.severity_raw).toBe("P0");
    expect(r.parseErrors).toHaveLength(0);
  });

  test("strings containing braces — must NOT be confused with object boundaries", () => {
    const input = `{"code":"if (x) { return 1; }","title":"nested braces in string"}`;
    const r = extract_jsonl<{ code: string; title: string }>(input);
    expect(r.objects).toHaveLength(1);
    expect(r.objects[0]?.code).toBe("if (x) { return 1; }");
  });

  test("escaped quotes inside strings — string-aware scanner handles correctly", () => {
    const input = `{"q":"she said \\"hi\\" loudly","n":42}`;
    const r = extract_jsonl<{ q: string; n: number }>(input);
    expect(r.objects).toHaveLength(1);
    expect(r.objects[0]?.q).toBe(`she said "hi" loudly`);
    expect(r.objects[0]?.n).toBe(42);
  });

  test("mixed input — preamble + multi-line + trailing junk", () => {
    const input = `Some preamble.
\`\`\`json
{
  "a": 1,
  "b": "first"
}
\`\`\`
trailing prose
{"a":2,"b":"second"}
ends with text`;
    const r = extract_jsonl<{ a: number; b: string }>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.objects[0]?.a).toBe(1);
    expect(r.objects[1]?.b).toBe("second");
  });

  test("malformed JSON inside otherwise-balanced block — recorded in parseErrors", () => {
    const input = `{"a":1}
{garbage syntax: not json,}
{"b":2}`;
    const r = extract_jsonl<Record<string, number>>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.parseErrors).toHaveLength(1);
    expect(r.parseErrors[0]?.preview).toContain("garbage");
    expect(r.blocksFound).toBe(3);
  });

  test("empty input returns empty result", () => {
    const r = extract_jsonl("");
    expect(r.objects).toHaveLength(0);
    expect(r.parseErrors).toHaveLength(0);
    expect(r.blocksFound).toBe(0);
  });

  test("only-prose input returns empty result, no errors", () => {
    const input = "I have no findings to report on this diff.";
    const r = extract_jsonl(input);
    expect(r.objects).toHaveLength(0);
    expect(r.parseErrors).toHaveLength(0);
  });

  test("ANSI escape sequences are stripped", () => {
    const input = `\x1b[1G\x1b[K{"a":1}\x1b[1G{"a":2}`;
    const r = extract_jsonl<{ a: number }>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.objects[0]?.a).toBe(1);
    expect(r.objects[1]?.a).toBe(2);
  });

  test("opencode `> build` status header is stripped", () => {
    const input = `> build · provider/model
{"a":1}
> build · status update
{"a":2}`;
    const r = extract_jsonl<{ a: number }>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.parseErrors).toHaveLength(0);
  });

  test("nested objects parse correctly", () => {
    const input = `{"outer":{"inner":{"deep":42}},"list":[1,2,3]}`;
    const r = extract_jsonl<{ outer: { inner: { deep: number } }; list: number[] }>(input);
    expect(r.objects).toHaveLength(1);
    expect(r.objects[0]?.outer.inner.deep).toBe(42);
    expect(r.objects[0]?.list).toEqual([1, 2, 3]);
  });

  test("stray backslash in prose before { does NOT swallow the brace (PR #25 regression)", () => {
    // Per PR #25 bot review: escape flag must be scoped to inString context.
    // Pre-fix, a stray `\` in prose set escape=true, and the next `{` got
    // consumed as "the escaped char" without opening depth → object silently
    // dropped. Mirrors the pattern of an LLM emitting a Windows path or
    // escaped sequence in its prose preamble before the JSON output.
    const input = `Note: file path C:\\Users\\foo wraps to {"a":1}`;
    const r = extract_jsonl<{ a: number }>(input);
    expect(r.objects).toHaveLength(1);
    expect(r.objects[0]?.a).toBe(1);
  });

  test("multiple multi-line objects with prose between them", () => {
    const input = `Finding 1:
{
  "id": "a",
  "severity": "P0"
}

Finding 2:
{
  "id": "b",
  "severity": "P1"
}

End of report.`;
    const r = extract_jsonl<{ id: string; severity: string }>(input);
    expect(r.objects).toHaveLength(2);
    expect(r.objects[0]?.id).toBe("a");
    expect(r.objects[1]?.id).toBe("b");
  });
});
