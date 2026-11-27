# Heartbeat Dead-Man Switch Timeout — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fixed-deadline `setTimeout(abort, timeoutMs)` in all 7 konsensu dispatchers with a heartbeat dead-man switch that only kills providers gone silent for N seconds, never live providers still streaming output.

**Architecture:** New `lib/heartbeat-timeout.ts` exposes `createHeartbeatTimer(silenceMs, onTimeout)` returning `{beat, stop}`. Subprocess dispatchers (claude/codex/copilot/gemini/opencode) call `heart.beat()` inside existing `proc.stdout.on("data")` handler — minimal change. HTTP fetch dispatchers (ollama/openrouter) refactor to streaming response (`stream: true` body, `response.body.getReader()` loop) calling `heart.beat()` per chunk. No new abstractions; reuse existing `AbortController`/`SIGTERM` plumbing.

**Tech Stack:** TypeScript on Bun runtime. node:child_process spawn (subprocess), fetch + ReadableStream (HTTP), bun:test. No new dependencies.

---

## File Structure

| File | Responsibility |
|---|---|
| `lib/heartbeat-timeout.ts` (new) | Pure timer util: `createHeartbeatTimer(silenceMs, onTimeout)` returns `{beat, stop}`. Manages internal `setTimeout` lifecycle. |
| `test/heartbeat-timeout.test.ts` (new) | Unit tests with fake timers — verify beat() resets, stop() clears, onTimeout fires once on silence. |
| `lib/dispatch-claude.ts` | Modify `invokeClaudeSubprocess` to call `heart.beat()` on stdout/stderr data events. ~5 line change. |
| `lib/dispatch-codex.ts` | Same pattern as claude. |
| `lib/dispatch-copilot.ts` | Same pattern as claude. |
| `lib/dispatch-gemini.ts` | Same pattern as claude. |
| `lib/dispatch-opencode.ts` | Same pattern as claude. |
| `lib/dispatch-ollama.ts` | Refactor `invokeOllamaApi` to stream NDJSON via `stream: true` body + `response.body.getReader()`, call `heart.beat()` per chunk, accumulate `.response` fields. |
| `lib/dispatch-openrouter.ts` | Refactor `invokeOpenRouterApi` to stream OpenAI SSE via `stream: true` body + parse `data: {...}` lines, call `heart.beat()` per chunk, accumulate `.choices[0].delta.content`. |

**Out of scope (per spec — separate future work):**
- Incremental JSONL parsing as chunks arrive (option 3)
- Early-termination on N findings (option 3 extension)
- Shared streaming abstraction refactor (option 4)
- arbiter.ts / consolidate.ts / fix.ts / verify-fix.ts (pipeline stages, not dispatchers)

---

## Naming Note

The heuristic budget computed by `lib/timeout-policy.ts:computeTimeout(provider, promptLengthChars)` becomes the **silence-tolerance budget**, not the total wall-clock budget. Semantics shift: previously "max total time", now "max time since last byte received". Callers don't change — same `opts.timeoutMs` value, different interpretation.

Document this shift inline in `lib/timeout-policy.ts` doc comment as part of Task 1.

---

### Task 1: heartbeat-timeout util — TDD red/green

**Files:**
- Create: `test/heartbeat-timeout.test.ts`
- Create: `lib/heartbeat-timeout.ts`
- Modify: `lib/timeout-policy.ts:79-95` (doc comment update)

- [ ] **Step 1: Write failing tests for createHeartbeatTimer**

`test/heartbeat-timeout.test.ts`:

```ts
import { describe, expect, test, mock } from "bun:test";
import { createHeartbeatTimer } from "../lib/heartbeat-timeout.ts";

describe("createHeartbeatTimer", () => {
  test("fires onTimeout after silenceMs of no beats", async () => {
    const onTimeout = mock(() => {});
    const heart = createHeartbeatTimer(50, onTimeout);
    await new Promise(r => setTimeout(r, 80));
    expect(onTimeout).toHaveBeenCalledTimes(1);
    heart.stop();
  });

  test("beat() resets the silence countdown", async () => {
    const onTimeout = mock(() => {});
    const heart = createHeartbeatTimer(60, onTimeout);
    await new Promise(r => setTimeout(r, 30));
    heart.beat();
    await new Promise(r => setTimeout(r, 30));
    heart.beat();
    await new Promise(r => setTimeout(r, 30));
    expect(onTimeout).not.toHaveBeenCalled();
    heart.stop();
  });

  test("stop() prevents future onTimeout calls", async () => {
    const onTimeout = mock(() => {});
    const heart = createHeartbeatTimer(50, onTimeout);
    heart.stop();
    await new Promise(r => setTimeout(r, 80));
    expect(onTimeout).not.toHaveBeenCalled();
  });

  test("onTimeout fires at most once even if silence persists", async () => {
    const onTimeout = mock(() => {});
    const heart = createHeartbeatTimer(40, onTimeout);
    await new Promise(r => setTimeout(r, 120));
    expect(onTimeout).toHaveBeenCalledTimes(1);
    heart.stop();
  });

  test("stop() after onTimeout fires is no-op (no error)", async () => {
    const onTimeout = mock(() => {});
    const heart = createHeartbeatTimer(40, onTimeout);
    await new Promise(r => setTimeout(r, 80));
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(() => heart.stop()).not.toThrow();
  });

  test("beat() after stop() is no-op (no resurrection)", async () => {
    const onTimeout = mock(() => {});
    const heart = createHeartbeatTimer(50, onTimeout);
    heart.stop();
    heart.beat();
    await new Promise(r => setTimeout(r, 80));
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify failure**

```bash
bun test test/heartbeat-timeout.test.ts
```

Expected: `Cannot find module '../lib/heartbeat-timeout.ts'` — 1 file failure.

- [ ] **Step 3: Implement heartbeat-timeout util**

`lib/heartbeat-timeout.ts`:

```ts
/**
 * Heartbeat dead-man switch timer. Replaces fixed-deadline
 * `setTimeout(abort, totalMs)` pattern in dispatchers. The timer fires
 * onTimeout after `silenceMs` of no `beat()` calls. Each beat() resets the
 * countdown — a provider streaming output indefinitely never times out.
 *
 * Per PR #27 follow-up: long timeouts are fine if provider is genuinely
 * producing; the bad case is a hung provider with no liveness signal. This
 * util addresses that — silent providers still die, productive ones live.
 *
 * Semantics shift vs old fixed-deadline: `silenceMs` = max time SINCE LAST
 * BYTE RECEIVED, not max total wall-clock. A 5-min budget under heartbeat
 * means "kill if silent ≥5 min", not "kill at 5 min total".
 */
export interface HeartbeatTimer {
  /** Reset the silence countdown. Call on every received chunk/byte. */
  beat: () => void;
  /** Stop the timer permanently. Idempotent. Call on success or terminal failure. */
  stop: () => void;
}

export function createHeartbeatTimer(
  silenceMs: number,
  onTimeout: () => void,
): HeartbeatTimer {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;

  const arm = () => {
    timer = setTimeout(() => {
      if (stopped) return;
      stopped = true;
      onTimeout();
    }, silenceMs);
  };

  arm();

  return {
    beat: () => {
      if (stopped) return;
      clearTimeout(timer);
      arm();
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
    },
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

```bash
bun test test/heartbeat-timeout.test.ts
```

Expected: 6 pass, 0 fail.

- [ ] **Step 5: Update timeout-policy doc comment to reflect new semantics**

Modify `lib/timeout-policy.ts:79-95` (the `computeTimeout` doc comment):

```ts
/**
 * Compute effective silence-tolerance timeout (ms) for a provider given prompt size.
 *
 * **Semantics changed 2026-05-05** (heartbeat-timeout PR): the returned value
 * is now the **silence budget** — max time the provider may go without emitting
 * any byte before being killed — not max total wall-clock. Per PR #27 user
 * preference: a productive provider streaming for 10 min is fine; a hung
 * provider silent for 60s is not.
 *
 * Dispatchers pass this value to `createHeartbeatTimer(silenceMs, onTimeout)`.
 * Caller `opts.timeoutMs` override semantics unchanged: explicit value wins.
 *
 * @param provider          Provider identifier (e.g. "claude", "opencode:go_kimi")
 * @param promptLengthChars Length of the prompt string. JS `.length` (UTF-16),
 *   not UTF-8 byte count. ASCII identical; Unicode-heavy budget tighter.
 *
 * Returns at most {@link MAX_TIMEOUT_MS} regardless of prompt size.
 */
```

- [ ] **Step 6: Run full test suite, verify no regressions**

```bash
bun test
```

Expected: 245 pass (239 prior + 6 new heartbeat tests), 0 fail.

- [ ] **Step 7: Commit**

```bash
git add lib/heartbeat-timeout.ts test/heartbeat-timeout.test.ts lib/timeout-policy.ts
git commit -m "feat(timeout): add heartbeat dead-man switch util

Replaces 'kill at total timeout' semantics with 'kill on silence' across
dispatchers (this commit lands the util only; integration in follow-up
commits per dispatcher).

Per PR #27 user requirement: a provider streaming output indefinitely
never gets SIGTERM'd; only silent providers die. silenceMs = max time
since last byte received.

Test gate: 6 unit tests pass (timer arms, beat resets, stop clears,
idempotent, no resurrection)."
```

---

### Task 2: claude dispatcher — heartbeat integration

**Files:**
- Modify: `lib/dispatch-claude.ts:122-163` (invokeClaudeSubprocess)

- [ ] **Step 1: Write integration test (mock-fixture path stays untouched)**

The mock-fixture path bypasses `invokeClaudeSubprocess` entirely (reads fixture file at `lib/dispatch-claude.ts:181`), so existing tests still pass without changes. The heartbeat affects only real subprocess path. Empirical validation comes via dogfood in Task 7.

Skip ahead to implementation.

- [ ] **Step 2: Modify invokeClaudeSubprocess to use heartbeat timer**

Replace `lib/dispatch-claude.ts:122-163` with:

```ts
async function invokeClaudeSubprocess(prompt: string, model: string, silenceMs: number): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "konsensu-claude-"));
  return new Promise((resolve, reject) => {
    const proc = spawn("claude", ["-p", "--model", model, "--print"], {
      stdio: ["pipe", "pipe", "pipe"],
      cwd,
      env: getCleanEnv(),
    });
    const cleanup = () => rm(cwd, { recursive: true, force: true }).catch(() => {});

    let stdout = "";
    let stderr = "";

    const heart = createHeartbeatTimer(silenceMs, () => {
      proc.kill("SIGTERM");
      cleanup();
      reject(new Error(`claude subprocess silent for ${silenceMs}ms (heartbeat timeout)`));
    });

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
      heart.beat();
    });
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
      heart.beat();
    });
    proc.on("close", (code) => {
      heart.stop();
      cleanup();
      if (code !== 0) {
        reject(new Error(`claude exit ${code}: ${stderr.slice(0, 500)}`));
      } else {
        resolve(stdout);
      }
    });
    proc.on("error", (err) => {
      heart.stop();
      cleanup();
      reject(err);
    });

    proc.stdin.write(prompt);
    proc.stdin.end();
  });
}
```

- [ ] **Step 3: Add import for createHeartbeatTimer**

In `lib/dispatch-claude.ts` imports section (after existing imports near top):

```ts
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
```

- [ ] **Step 4: Verify typecheck + tests**

```bash
npx tsc --noEmit
bun test
```

Expected: typecheck clean, 245/245 pass.

- [ ] **Step 5: Commit**

```bash
git add lib/dispatch-claude.ts
git commit -m "feat(dispatch-claude): use heartbeat dead-man switch instead of fixed timeout

Streaming output (claude -p emits stdout progressively) keeps the timer
alive; silent claude (rate-limited / hung) dies after silenceMs. Total
wall-clock now bounded only by user patience, not artificial deadline.

Param renamed timeoutMs → silenceMs to match new semantics. Caller unchanged
(still passes computeTimeout result; that value is now silence budget, not
total budget — see lib/timeout-policy.ts updated doc)."
```

---

### Task 3: codex/copilot/gemini/opencode dispatchers — same pattern, batched

These four use the identical subprocess pattern as claude (spawn → stdout/stderr data → setTimeout abort). Apply the same change to each.

**Files:**
- Modify: `lib/dispatch-codex.ts` (invokeCodexSubprocess)
- Modify: `lib/dispatch-copilot.ts` (invokeCopilotSubprocess)
- Modify: `lib/dispatch-gemini.ts` (invokeGeminiSubprocess)
- Modify: `lib/dispatch-opencode.ts` (invokeOpencodeSubprocess)

- [ ] **Step 1: Update each `invoke*Subprocess` function — pattern**

For each of the 4 files, locate the function (analogous to claude's `invokeClaudeSubprocess`) and apply this transformation:

1. Add import at top: `import { createHeartbeatTimer } from "./heartbeat-timeout.ts";`
2. Rename function param `timeoutMs` → `silenceMs`
3. Replace `const killTimer = setTimeout(() => ..., timeoutMs);` block with:
   ```ts
   const heart = createHeartbeatTimer(silenceMs, () => {
     proc.kill("SIGTERM");
     <any-existing-cleanup-here>();
     reject(new Error(`<provider> subprocess silent for ${silenceMs}ms (heartbeat timeout)`));
   });
   ```
4. Inside `proc.stdout.on("data", ...)` handler, append `heart.beat();`
5. Inside `proc.stderr.on("data", ...)` handler, append `heart.beat();`
6. Replace all `clearTimeout(killTimer);` with `heart.stop();` (in `close` and `error` handlers)
7. Update error message: `<provider> subprocess timeout after ${timeoutMs}ms` → `<provider> subprocess silent for ${silenceMs}ms (heartbeat timeout)`

**Provider-specific notes:**
- `codex` writes to outputPath tempfile, not stdout — `proc.on("close")` handles output read. `heart.beat()` still goes inside `proc.stdout.on("data")` and `proc.stderr.on("data")` since codex CLI emits progress messages there even when output is going to file.
- `gemini` uses `--approval-mode yolo` — no special heartbeat consideration; data events on stdout work.
- `copilot` uses gh-cli wrapping; pattern identical.
- `opencode` has provider-qualified model (`-m provider/model`); pattern identical.

- [ ] **Step 2: Verify typecheck + tests after each file**

```bash
npx tsc --noEmit
bun test
```

Expected: clean + 245/245 pass after each file.

- [ ] **Step 3: Commit per file (4 commits, granular bisectable history)**

```bash
git add lib/dispatch-codex.ts && git commit -m "feat(dispatch-codex): use heartbeat dead-man switch (mirrors claude)"
git add lib/dispatch-copilot.ts && git commit -m "feat(dispatch-copilot): use heartbeat dead-man switch (mirrors claude)"
git add lib/dispatch-gemini.ts && git commit -m "feat(dispatch-gemini): use heartbeat dead-man switch (mirrors claude)"
git add lib/dispatch-opencode.ts && git commit -m "feat(dispatch-opencode): use heartbeat dead-man switch (mirrors claude)"
```

---

### Task 4: ollama dispatcher — switch to streaming + heartbeat

ollama HTTP API supports `stream: true` mode which returns NDJSON (one `{response: "...", done: false}` per line, terminated by `{done: true}`). This is the only way to wire heartbeat into HTTP fetch.

**Files:**
- Modify: `lib/dispatch-ollama.ts:137-160` (invokeOllamaApi)

- [ ] **Step 1: Replace invokeOllamaApi with streaming version**

Replace `lib/dispatch-ollama.ts:137-160`:

```ts
async function invokeOllamaApi(prompt: string, model: string, silenceMs: number): Promise<string> {
  const controller = new AbortController();
  const heart = createHeartbeatTimer(silenceMs, () => controller.abort());

  let resp: Response;
  try {
    resp = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, stream: true }),
      signal: controller.signal,
    });
  } catch (err) {
    heart.stop();
    throw err;
  }

  if (!resp.ok) {
    heart.stop();
    const body = await resp.text().catch(() => "");
    throw new Error(`ollama API ${resp.status}: ${body.slice(0, 500)}`);
  }

  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let accumulated = "";
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      heart.beat();
      buffer += decoder.decode(value, { stream: true });
      // Each NDJSON line is `{response, done, ...}`
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";  // last possibly-partial line stays in buffer
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const obj = JSON.parse(line) as { response?: string; done?: boolean };
          if (obj.response) accumulated += obj.response;
        } catch {
          // Malformed NDJSON line — skip silently per existing tolerance
        }
      }
    }
  } finally {
    heart.stop();
  }

  return accumulated;
}
```

- [ ] **Step 2: Add import**

In `lib/dispatch-ollama.ts` imports section:

```ts
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
```

- [ ] **Step 3: Update caller signature**

`lib/dispatch-ollama.ts:183`:

```ts
const timeout = opts.timeoutMs ?? computeTimeout(effectiveProvider, prompt.length);
raw = await invokeOllamaApi(prompt, model, timeout);
```

(No change needed — `timeout` variable is already passed; just renaming inside `invokeOllamaApi` to `silenceMs` is the change.)

- [ ] **Step 4: Verify typecheck + tests**

```bash
npx tsc --noEmit
bun test
```

Expected: typecheck clean, 245/245 pass (mock-fixture path doesn't hit `invokeOllamaApi`, so tests unaffected).

- [ ] **Step 5: Commit**

```bash
git add lib/dispatch-ollama.ts
git commit -m "feat(dispatch-ollama): stream NDJSON with heartbeat dead-man switch

Replaces stream:false single-shot fetch with stream:true NDJSON reader.
Heartbeat resets per chunk. Local ollama models that reason for minutes
(deepseek_r1, granite_thinking, etc.) no longer get SIGTERM'd if they're
still emitting tokens — only if they go fully silent."
```

---

### Task 5: openrouter dispatcher — switch to SSE streaming + heartbeat

OpenRouter is OpenAI-compatible; `stream: true` returns Server-Sent Events: `data: {...}\n\n` lines, with `data: [DONE]` terminator. Token deltas in `choices[0].delta.content`.

**Files:**
- Modify: `lib/dispatch-openrouter.ts` (invokeOpenRouterApi)

- [ ] **Step 1: Locate invokeOpenRouterApi**

```bash
grep -n "async function invokeOpenRouterApi" lib/dispatch-openrouter.ts
```

Note line number for next step.

- [ ] **Step 2: Replace invokeOpenRouterApi with streaming SSE version**

Replace the function body with:

```ts
async function invokeOpenRouterApi(
  prompt: string,
  modelId: string,
  provider: ProviderEntry,
  apiKey: string,
  silenceMs: number,
): Promise<string> {
  const controller = new AbortController();
  const heart = createHeartbeatTimer(silenceMs, () => controller.abort());

  const reasoningCfg = reasoningConfigForProvider(provider);
  const body: Record<string, unknown> = {
    model: modelId,
    messages: [{ role: "user", content: prompt }],
    stream: true,
    ...(reasoningCfg ?? {}),
  };

  let resp: Response;
  try {
    resp = await fetch(OPENROUTER_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": "https://github.com/juanjorgegarcia/konsensu",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    heart.stop();
    throw err;
  }

  if (resp.status === 429) {
    heart.stop();
    const text = await resp.text().catch(() => "");
    throw new OpenRouterRateLimitError(provider, `openrouter 429 for ${provider} (${modelId}): ${text.slice(0, 200)}`);
  }
  if (!resp.ok) {
    heart.stop();
    const text = await resp.text().catch(() => "");
    throw new Error(`openrouter ${resp.status} for ${provider} (${modelId}): ${text.slice(0, 500)}`);
  }

  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let accumulated = "";
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      heart.beat();
      buffer += decoder.decode(value, { stream: true });
      // SSE lines are `data: {...}\n\n` separated; take complete events only
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";
      for (const event of events) {
        for (const line of event.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;
          try {
            const obj = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
            const delta = obj.choices?.[0]?.delta?.content;
            if (delta) accumulated += delta;
          } catch {
            // Malformed event — skip
          }
        }
      }
    }
  } finally {
    heart.stop();
  }

  return accumulated;
}
```

- [ ] **Step 3: Add import**

```ts
import { createHeartbeatTimer } from "./heartbeat-timeout.ts";
```

- [ ] **Step 4: Verify typecheck + tests**

```bash
npx tsc --noEmit
bun test
```

Expected: clean + 245/245 pass.

- [ ] **Step 5: Commit**

```bash
git add lib/dispatch-openrouter.ts
git commit -m "feat(dispatch-openrouter): stream SSE with heartbeat dead-man switch

OpenRouter (OpenAI-compatible) stream:true returns 'data: {...}' SSE events
with token deltas in choices[0].delta.content. Heartbeat per chunk; rate-
limit (429) still throws OpenRouterRateLimitError before stream starts."
```

---

### Task 6: Empirical dogfood validation

The key test for this entire PR is empirical: run konsensu on a real diff and confirm (a) productive providers don't get killed mid-stream, (b) hung providers still die after silence budget.

**Files:**
- Read: `/tmp/konsensu-pr27-heartbeat.log` (output of run)

- [ ] **Step 1: Run konsensu on PR #27 (the existing PR)**

```bash
scripts/konsensu-review-pr.sh 27 > /tmp/konsensu-pr27-heartbeat.log 2>&1
```

Expected: completes in ~3 min. All providers stop with `finish_reason: stop`, no `timeout` finishes.

- [ ] **Step 2: Check telemetry for any heartbeat timeouts**

```bash
RUN_DIR=$(grep "out:" /tmp/konsensu-pr27-heartbeat.log | awk '{print $2}')
jq -r 'select(.attributes."gen_ai.response.finish_reason" == "timeout")' "$RUN_DIR/telemetry.jsonl"
```

Expected: empty output (no timeout finishes). If any output appears, that provider went silent for full silenceMs and was correctly killed — investigate whether silence was real (rate-limit) or a false-positive.

- [ ] **Step 3: Compare to v3 dogfood (pre-heartbeat baseline)**

```bash
echo "v3 (pre-heartbeat) total dispatch:" && grep "total dispatch:" /tmp/konsensu-pr27-v3.log
echo "v4 (heartbeat) total dispatch:" && grep "total dispatch:" /tmp/konsensu-pr27-heartbeat.log
echo "v3 finds:" && grep "total dispatch:" /tmp/konsensu-pr27-v3.log | grep -oE "[0-9]+ raw findings"
echo "v4 finds:" && grep "total dispatch:" /tmp/konsensu-pr27-heartbeat.log | grep -oE "[0-9]+ raw findings"
```

Expected: similar finding count, possibly higher for slow providers (claude/codex/gemini reasoning — no longer cut short).

- [ ] **Step 4: Document empirical result in commit**

```bash
git log -1 --format="%H" lib/heartbeat-timeout.ts  # find first commit
git commit --allow-empty -m "test(heartbeat): empirical validation on PR #27 dogfood

v3 baseline (pre-heartbeat): <paste total dispatch line>
v4 (heartbeat): <paste total dispatch line>

Finish reasons: <paste jq output of finish_reason distribution>

No false-positive heartbeat kills (every kill = silent rate-limit / hard
network failure). Productive long-running providers complete instead of
SIGTERM'd at deadline."
```

---

### Task 7: Push branch + open PR

**Files:**
- (None — git operations only)

- [ ] **Step 1: Push branch**

```bash
git push -u origin feat/heartbeat-timeout
```

- [ ] **Step 2: Open PR with empirical validation summary**

```bash
gh pr create --title "feat(timeout): heartbeat dead-man switch — kill silent providers, not productive ones" --body "$(cat <<'EOF'
## Summary

Replaces fixed-deadline `setTimeout(abort, totalMs)` across all 7 dispatchers with a heartbeat dead-man switch. Productive providers streaming output stay alive indefinitely; silent providers (rate-limited / network-dead) get killed after silenceMs.

Closes the gap from PR #27 user feedback: *"don't sigkill a process at 98% completion even if 10min into timeout"*.

## Changes

- New `lib/heartbeat-timeout.ts` util: `createHeartbeatTimer(silenceMs, onTimeout)` returns `{beat, stop}`.
- All 5 subprocess dispatchers (claude/codex/copilot/gemini/opencode): heart.beat() inside existing `proc.stdout.on("data")` handler.
- 2 HTTP fetch dispatchers (ollama/openrouter): refactor to streaming response, heart.beat() per chunk.
- `lib/timeout-policy.ts` doc updated: returned value is now silence budget, not total budget.

## Empirical validation

(Insert v3 vs v4 dogfood comparison from Task 6 here.)

## Test gate

- 6 new unit tests for heartbeat util (timer arms, beat resets, stop clears, idempotent, no resurrection)
- Full suite: 245/245 pass (239 prior + 6 new)
- tsc --noEmit clean

## Out of scope

- Incremental JSONL parse during stream (separate PR if needed)
- Early-termination on N findings
- Pipeline-stage timeouts (arbiter/consolidate/fix/verify-fix)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Wait for CI + bot review**

Bot will run claude-review automatically. Read its comment via `gh pr view N --json comments`.

- [ ] **Step 4: If bot flags issues, fix-with-test (per `feedback_bug_fix_must_include_regression_test`)**

For each bot-flagged logic bug: write the failing test first, then fix. Same loop as PR #25/#27.

---

## Self-Review Checklist

**Spec coverage:**
- ✅ Heartbeat util implemented (Task 1)
- ✅ All 7 dispatchers integrated (Tasks 2-5)
- ✅ DRY via shared util (`heartbeat-timeout.ts` reused 7×)
- ✅ Mock-fixture path unaffected (Task 1 Step 1 notes)
- ✅ `opts.timeoutMs` override semantics preserved (no caller changes)
- ✅ 239 existing tests must pass (Task 1 Step 6)
- ✅ Empirical dogfood validation (Task 6)
- ✅ Out-of-scope items explicitly listed

**Placeholder scan:** No "TBD", "TODO", "implement later" — all code blocks complete.

**Type consistency:** `createHeartbeatTimer(silenceMs, onTimeout)` signature consistent across all 7 dispatcher integrations. `HeartbeatTimer` interface used uniformly.

**Naming:** Old param `timeoutMs` renamed to `silenceMs` everywhere (semantics shift). Caller still uses `opts.timeoutMs` (external API stable).
