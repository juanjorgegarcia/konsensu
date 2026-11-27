/**
 * Unit tests for konsensu init provision pure logic.
 *
 * Covers: argv parsing for provision actions, secret resolution from env.
 *
 * I/O-bound paths (Pulumi Automation API, interactive prompts, config file
 * reads) belong in integration tests (Phase 2.1+). See
 * docs/specs/2026-05-14-cloud-runner-provisioning-design.md §9.
 */

import { describe, expect, test } from "bun:test";
import {
  parseProvisionArgs,
  ProvisionArgError,
  resolveSecretsFromEnv,
  type ProvisionArgs,
} from "../lib/provision.ts";

describe("parseProvisionArgs", () => {
  test("recognises the plan action", () => {
    const args = parseProvisionArgs(["plan"]);
    expect(args.action).toBe("plan");
  });

  test("recognises the apply action", () => {
    const args = parseProvisionArgs(["apply"]);
    expect(args.action).toBe("apply");
  });

  test("recognises the destroy action", () => {
    const args = parseProvisionArgs(["destroy"]);
    expect(args.action).toBe("destroy");
  });

  test("recognises the status action", () => {
    const args = parseProvisionArgs(["status"]);
    expect(args.action).toBe("status");
  });

  test("recognises --config flag", () => {
    const args = parseProvisionArgs(["plan", "--config", "custom.toml"]);
    expect(args.configPath).toBe("custom.toml");
  });

  test("recognises --provider flag", () => {
    const args = parseProvisionArgs(["apply", "--provider", "hetzner"]);
    expect(args.providerOverride).toBe("hetzner");
  });

  test("recognises --vm-count flag with value 1", () => {
    const args = parseProvisionArgs(["plan", "--vm-count", "1"]);
    expect(args.vmCountOverride).toBe(1);
  });

  test("recognises --vm-count flag with value 2", () => {
    const args = parseProvisionArgs(["apply", "--vm-count", "2"]);
    expect(args.vmCountOverride).toBe(2);
  });

  test("rejects --vm-count with value 0", () => {
    expect(() => parseProvisionArgs(["plan", "--vm-count", "0"])).toThrow(
      ProvisionArgError,
    );
  });

  test("rejects --vm-count with value 3", () => {
    expect(() => parseProvisionArgs(["plan", "--vm-count", "3"])).toThrow(
      ProvisionArgError,
    );
  });

  test("rejects --vm-count with non-numeric value", () => {
    expect(() => parseProvisionArgs(["plan", "--vm-count", "abc"])).toThrow(
      ProvisionArgError,
    );
  });

  test("recognises --secrets-from=env", () => {
    const args = parseProvisionArgs(["apply", "--secrets-from", "env"]);
    expect(args.secretsFrom).toBe("env");
  });

  test("recognises --secrets-from=file", () => {
    const args = parseProvisionArgs(["apply", "--secrets-from", "file"]);
    expect(args.secretsFrom).toBe("file");
  });

  test("recognises --secrets-from=interactive", () => {
    const args = parseProvisionArgs(["apply", "--secrets-from", "interactive"]);
    expect(args.secretsFrom).toBe("interactive");
  });

  test("rejects invalid --secrets-from value", () => {
    expect(() =>
      parseProvisionArgs(["apply", "--secrets-from", "invalid"]),
    ).toThrow(ProvisionArgError);
  });

  test("default secretsFrom is interactive for apply action", () => {
    const args = parseProvisionArgs(["apply"]);
    expect(args.secretsFrom).toBe("interactive");
  });

  test("default secretsFrom is env for plan action", () => {
    const args = parseProvisionArgs(["plan"]);
    expect(args.secretsFrom).toBe("env");
  });

  test("recognises --yes / -y flag", () => {
    const args1 = parseProvisionArgs(["apply", "--yes"]);
    expect(args1.yes).toBe(true);
    const args2 = parseProvisionArgs(["apply", "-y"]);
    expect(args2.yes).toBe(true);
  });

  test("default configPath is ./konsensu.config.toml", () => {
    const args = parseProvisionArgs(["plan"]);
    expect(args.configPath).toBe("./konsensu.config.toml");
  });

  test("rejects unknown action", () => {
    expect(() => parseProvisionArgs(["fly"])).toThrow(ProvisionArgError);
  });

  test("rejects no action", () => {
    expect(() => parseProvisionArgs([])).toThrow(ProvisionArgError);
  });

  test("rejects --config without value", () => {
    expect(() => parseProvisionArgs(["plan", "--config"])).toThrow(
      ProvisionArgError,
    );
  });

  test("rejects --provider without value", () => {
    expect(() => parseProvisionArgs(["apply", "--provider"])).toThrow(
      ProvisionArgError,
    );
  });

  test("rejects --vm-count without value", () => {
    expect(() => parseProvisionArgs(["plan", "--vm-count"])).toThrow(
      ProvisionArgError,
    );
  });

  test("rejects --secrets-from without value", () => {
    expect(() => parseProvisionArgs(["apply", "--secrets-from"])).toThrow(
      ProvisionArgError,
    );
  });

  test("rejects unknown flag", () => {
    expect(() => parseProvisionArgs(["plan", "--bogus"])).toThrow(
      ProvisionArgError,
    );
  });

  test("allows multiple flags in combination", () => {
    const args = parseProvisionArgs([
      "apply",
      "--config",
      "prod.toml",
      "--provider",
      "oracle",
      "--vm-count",
      "2",
      "--secrets-from",
      "env",
      "--yes",
    ]);
    expect(args.action).toBe("apply");
    expect(args.configPath).toBe("prod.toml");
    expect(args.providerOverride).toBe("oracle");
    expect(args.vmCountOverride).toBe(2);
    expect(args.secretsFrom).toBe("env");
    expect(args.yes).toBe(true);
  });
});

describe("resolveSecretsFromEnv", () => {
  test("reads required secrets from env, errors on missing", () => {
    const env = {
      TAILSCALE_AUTHKEY: "tskey-x",
      GH_RUNNER_TOKEN: "ghrt-y",
      OPENROUTER_API_KEY: "or-z",
    };
    const secrets = resolveSecretsFromEnv(
      ["TAILSCALE_AUTHKEY", "GH_RUNNER_TOKEN", "OPENROUTER_API_KEY"],
      [],
      env,
    );
    expect(secrets.TAILSCALE_AUTHKEY).toBe("tskey-x");
    expect(secrets.GH_RUNNER_TOKEN).toBe("ghrt-y");
    expect(secrets.OPENROUTER_API_KEY).toBe("or-z");
  });

  test("throws when a required env var is missing", () => {
    expect(() => resolveSecretsFromEnv(["MISSING_KEY"], [], {})).toThrow(
      /MISSING_KEY/,
    );
  });

  test("optional secrets are included when present, skipped when absent", () => {
    const env = { OPTIONAL_KEY: "value" };
    const secrets = resolveSecretsFromEnv([], ["OPTIONAL_KEY", "OTHER"], env);
    expect(secrets.OPTIONAL_KEY).toBe("value");
    expect(secrets.OTHER).toBeUndefined();
  });

  test("returns empty object when no required or optional secrets", () => {
    const secrets = resolveSecretsFromEnv([], [], {});
    expect(Object.keys(secrets).length).toBe(0);
  });

  test("handles empty env gracefully for optional secrets", () => {
    const secrets = resolveSecretsFromEnv(
      [],
      ["OPTIONAL_A", "OPTIONAL_B"],
      {},
    );
    expect(secrets.OPTIONAL_A).toBeUndefined();
    expect(secrets.OPTIONAL_B).toBeUndefined();
  });

  test("mixed required and optional secrets", () => {
    const env = {
      REQUIRED_1: "r1",
      REQUIRED_2: "r2",
      OPTIONAL_1: "o1",
    };
    const secrets = resolveSecretsFromEnv(
      ["REQUIRED_1", "REQUIRED_2"],
      ["OPTIONAL_1", "OPTIONAL_2"],
      env,
    );
    expect(secrets.REQUIRED_1).toBe("r1");
    expect(secrets.REQUIRED_2).toBe("r2");
    expect(secrets.OPTIONAL_1).toBe("o1");
    expect(secrets.OPTIONAL_2).toBeUndefined();
  });

  test("throws on first missing required secret", () => {
    const env = { REQUIRED_2: "r2" };
    expect(() =>
      resolveSecretsFromEnv(["REQUIRED_1", "REQUIRED_2"], [], env),
    ).toThrow(/REQUIRED_1/);
  });
});
