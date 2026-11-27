/**
 * Tolerant JSONL parser for LLM dispatcher output.
 *
 * Handles natural variance in LLM JSON-output behavior:
 * - Single-line JSONL (standard happy path — `{...}\n{...}\n`)
 * - Multi-line pretty-print JSON — `{\n  "field": value,\n  ...\n}` (codegemma:7b,
 *   granite3.2:8b, liquid lfm-thinking, qwen2.5-coder:14b emit this empirically)
 * - Chatty preamble — `"Here are the findings:"\n{...}` (granite-code:8b emits this)
 * - JSON wrapped in code fences — ```json\n{...}\n``` or ```jsonl\n{...}\n```
 * - Multiple JSON objects per stream separated by arbitrary whitespace/newlines
 * - JSON with strings containing `{` or `}` (string-aware bracket counting)
 *
 * Strategy: bracket-balance scanner. Concatenate input, strip code fences, scan
 * for balanced `{...}` blocks (string-aware), attempt JSON.parse on each block.
 * Skip blocks that fail and record the error for caller diagnostics.
 *
 * NOT supported:
 * - JSON with malformed escaping inside string values (unescaped quotes inside
 *   `evidence` field, etc.). nemotron-3-nano-omni-30b-a3b-reasoning currently
 *   fails this way; mitigation is provider-side prompt tightening, not parser.
 *
 * Per ADR 009 (silent failures must be audible): the result returns BOTH
 * the parsed objects and the parse errors. Callers that warn on errors keep the
 * silent-failure-detection guarantee.
 */

export interface TolerantParseError {
  /** Sequential index of this error among all parse failures. */
  index: number;
  /** First 120 chars of the failed block, for diagnostics. */
  preview: string;
  /** Error message from JSON.parse, truncated to 100 chars. */
  error: string;
}

export interface TolerantParseResult<T> {
  /** Successfully parsed JSON objects, in source order. */
  objects: T[];
  /** Per-block parse errors. Empty array on full success. */
  parseErrors: TolerantParseError[];
  /** Total balanced blocks found (objects.length + parseErrors.length). */
  blocksFound: number;
}

/**
 * Parse arbitrary text into JSON objects via balanced-bracket scan.
 *
 * @param input  raw text from LLM stdout/response
 * @returns      parsed objects + parse errors (caller decides how to surface)
 */
export function extract_jsonl<T = unknown>(input: string): TolerantParseResult<T> {
  const objects: T[] = [];
  const parseErrors: TolerantParseError[] = [];

  // Strip ANSI escape sequences (some CLIs emit them mid-output).
  const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;
  // Strip ` > build · model` status header lines from opencode CLI.
  const STATUS_HEADER_RE = /^>.*$/gm;

  const cleaned = input
    .replace(ANSI_RE, "")
    .replace(STATUS_HEADER_RE, "")
    .replace(/```(?:json|jsonl)?\n?/g, "")
    .replace(/```/g, "");

  // String-aware balanced-bracket scanner.
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]!;

    // Escape handling is scoped to inString context — a `\` outside a string
    // is just prose noise and must not consume the following bracket char.
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        continue;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && start !== -1) {
          const block = cleaned.slice(start, i + 1);
          try {
            const obj = JSON.parse(block) as T;
            objects.push(obj);
          } catch (err) {
            parseErrors.push({
              index: parseErrors.length,
              preview: block.slice(0, 120),
              error: (err as Error).message.slice(0, 100),
            });
          }
          start = -1;
        }
      }
      // Unbalanced `}` (depth < 0) — ignore, scan continues.
    }
  }

  return {
    objects,
    parseErrors,
    blocksFound: objects.length + parseErrors.length,
  };
}
