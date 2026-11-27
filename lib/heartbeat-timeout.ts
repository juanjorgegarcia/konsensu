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
