/**
 * Environment utilities for subprocess isolation.
 */

/**
 * Returns a copy of process.env with sensitive or recursion-triggering
 * variables stripped.
 *
 * Specifically targets:
 *  - CLAUDECODE, AI_AGENT: prevents Claude Code from killing "nested"
 *    claude -p subprocesses via SIGTERM (Issue #8).
 */
export function getCleanEnv(): Record<string, string | undefined> {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.AI_AGENT;
  return env;
}
