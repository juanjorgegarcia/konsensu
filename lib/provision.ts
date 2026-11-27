/**
 * konsensu init provision — pure logic for cloud-runner provisioning (Phase 2).
 *
 * Argv parsing for `konsensu init provision <action> [--flags]` and secret
 * resolution from environment. This module is pure (no fs, no spawn, no cloud
 * APIs) so it can be unit-tested without mocking.
 *
 * I/O-bound paths (Pulumi Automation API invocation, interactive secret
 * prompts, config file reads/writes) live in the entrypoint (`konsensu-init.ts`
 * Phase 2.1); this module handles deterministic logic only.
 *
 * Scope: §4 CLI surface of docs/specs/2026-05-14-cloud-runner-provisioning-design.md.
 */

export type ProvisionAction = "plan" | "apply" | "destroy" | "status";

/**
 * Parsed CLI flags for the `konsensu init provision` subcommand.
 * Fields are `undefined` when the flag was omitted at the argv layer — the
 * entrypoint applies defaults (e.g., `configPath` defaults to `./konsensu.config.toml`).
 */
export interface ProvisionArgs {
  /** The action to perform: plan | apply | destroy | status. */
  action: ProvisionAction;

  /** Path to the config file (default: ./konsensu.config.toml). */
  configPath: string;

  /** Override provider from config (e.g., "oracle", "hetzner"). */
  providerOverride?: string;

  /** Override VM count from config (1 or 2). */
  vmCountOverride?: number;

  /** Where to read secrets: "interactive" | "env" | "file". */
  secretsFrom: "interactive" | "env" | "file";

  /** Skip confirmation prompts (for CI / automation). */
  yes: boolean;
}

export class ProvisionArgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProvisionArgError";
  }
}

const VALID_ACTIONS: readonly ProvisionAction[] = [
  "plan",
  "apply",
  "destroy",
  "status",
];

/**
 * Parse argv into structured `ProvisionArgs`. Throws `ProvisionArgError` with
 * a message on unknown action, missing flag value, invalid flag value, or
 * unknown flag.
 *
 * Matches the style of `lib/init.ts:parseInitArgs` — manual flag loop, no
 * yargs/commander dependency.
 */
export function parseProvisionArgs(argv: readonly string[]): ProvisionArgs {
  if (argv.length === 0) {
    throw new ProvisionArgError(
      "missing action: expected one of plan | apply | destroy | status",
    );
  }

  const first = argv[0];
  if (!first || !VALID_ACTIONS.includes(first as ProvisionAction)) {
    throw new ProvisionArgError(
      `unknown action: ${first ?? "(empty)"}. Expected one of ${VALID_ACTIONS.join(" | ")}`,
    );
  }
  const action = first as ProvisionAction;

  let configPath = "./konsensu.config.toml";
  let providerOverride: string | undefined;
  let vmCountOverride: number | undefined;
  let secretsFrom: ProvisionArgs["secretsFrom"] =
    action === "apply" ? "interactive" : "env";
  let yes = false;

  for (let i = 1; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--config") {
      const value = argv[++i];
      if (!value) throw new ProvisionArgError("--config requires a path");
      configPath = value;
    } else if (flag === "--provider") {
      const value = argv[++i];
      if (!value) throw new ProvisionArgError("--provider requires a name");
      providerOverride = value;
    } else if (flag === "--vm-count") {
      const value = argv[++i];
      if (!value) throw new ProvisionArgError("--vm-count requires a number");
      const n = Number.parseInt(value, 10);
      if (!Number.isFinite(n) || n < 1 || n > 2) {
        throw new ProvisionArgError(
          `--vm-count must be 1 or 2; got: ${value}`,
        );
      }
      vmCountOverride = n;
    } else if (flag === "--secrets-from") {
      const value = argv[++i];
      if (value !== "interactive" && value !== "env" && value !== "file") {
        throw new ProvisionArgError(
          `--secrets-from must be interactive | env | file; got: ${value}`,
        );
      }
      secretsFrom = value;
    } else if (flag === "--yes" || flag === "-y") {
      yes = true;
    } else {
      throw new ProvisionArgError(`unknown flag: ${flag}`);
    }
  }

  return { action, configPath, providerOverride, vmCountOverride, secretsFrom, yes };
}

/**
 * Resolve a list of required and optional secrets from an environment object.
 * Throws an error if any required secret is missing.
 *
 * Required secrets must be present; their absence is a hard error with the
 * missing key in the message. Optional secrets are included if present, omitted
 * if absent (no error).
 *
 * @param required - Array of required env var names.
 * @param optional - Array of optional env var names.
 * @param env - Object mapping env var names to values (or undefined).
 * @returns Object with keys from required + optional, values from env (or undefined for missing optional).
 */
export function resolveSecretsFromEnv(
  required: readonly string[],
  optional: readonly string[],
  env: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};

  for (const name of required) {
    const v = env[name];
    if (!v) {
      throw new Error(`Required secret env var missing: ${name}`);
    }
    out[name] = v;
  }

  for (const name of optional) {
    const v = env[name];
    if (v) {
      out[name] = v;
    }
  }

  return out;
}
