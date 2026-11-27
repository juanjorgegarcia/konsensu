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
