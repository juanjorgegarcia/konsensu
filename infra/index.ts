/**
 * konsensu cloud-runner — Pulumi program entrypoint.
 *
 * Reads konsensu.config.toml, resolves cloud-init user-data, dispatches to the
 * configured provider's `provisionOracleRunner`. Exports `runnerPublicIp` as a
 * stack output for downstream tools (gh CLI registration confirmation,
 * Tailscale ACL helpers, etc.).
 */

import * as pulumi from "@pulumi/pulumi";
import { parseKonsensuConfig, type KonsensuConfig } from "./lib/config-schema.ts";
import { renderCloudInit } from "./lib/cloud-init.ts";
import { provisionOracleRunner } from "./providers/oracle.ts";
import { createOracleNetwork } from "./providers/network.ts";
import {
  firstAvailabilityDomain,
  latestUbuntuArm64Image,
} from "./providers/oracle-discovery.ts";
import { createHetznerRunner } from "./providers/hetzner.ts";

export interface ProvisioningOpts {
  configToml: string;
  secrets: Record<string, string>;
  ociCompartmentId: string;
  sshPublicKey: string;
  /**
   * Optional: bring-your-own subnet OCID. If omitted, the stack creates a VCN +
   * Subnet via `createOracleNetwork` using the CIDRs from
   * `[provision.networking]`. Pass this only if you have an existing VCN you
   * want konsensu to live inside (legacy / multi-stack setups).
   */
  ociSubnetId?: string;
  /** Pinned for cloud-init runner registration */
  ghRunnerUrl?: string;
  ghRunnerVersion?: string;
}

export interface ProvisioningOutputs {
  runnerPublicIp: pulumi.Output<string>;
  runnerHostname: pulumi.Output<string>;
}

const DEFAULT_GH_RUNNER_URL = "https://github.com/jjg-projects";
const DEFAULT_GH_RUNNER_VERSION = "2.317.0";

export async function runProvisioning(opts: ProvisioningOpts): Promise<ProvisioningOutputs> {
  const cfg: KonsensuConfig = parseKonsensuConfig(opts.configToml);

  // Validate required secrets are present (common to all providers).
  for (const name of cfg.provision.secrets.required) {
    if (!opts.secrets[name]) {
      throw new Error(`Required secret missing: ${name}`);
    }
  }

  const hostname = "jjg-runner-arm-1";
  const ghRunnerUrl = opts.ghRunnerUrl ?? DEFAULT_GH_RUNNER_URL;
  const ghRunnerVersion = opts.ghRunnerVersion ?? DEFAULT_GH_RUNNER_VERSION;

  const cloudInitUserData = renderCloudInit("runner", {
    hostname,
    tailscale_authkey_placeholder: opts.secrets["TAILSCALE_AUTHKEY"]!,
    gh_runner_url: ghRunnerUrl,
    gh_runner_token_placeholder: opts.secrets["GH_RUNNER_TOKEN"]!,
    gh_runner_labels: cfg.provision.vms.runner.labels,
    gh_runner_version: ghRunnerVersion,
    preset_default: cfg.provision.presets.default,
    preset_paid_template: cfg.provision.presets.paid_template,
  });

  // Dispatch on provider. Each branch returns the common ProvisioningOutputs shape
  // (runnerPublicIp + runnerHostname) so downstream code stays provider-agnostic.
  if (cfg.provision.provider === "oracle") {
    const availabilityDomain = await firstAvailabilityDomain(opts.ociCompartmentId);
    const bootImageId = await latestUbuntuArm64Image(opts.ociCompartmentId);

    const subnetId: pulumi.Input<string> =
      opts.ociSubnetId ??
      createOracleNetwork({
        compartmentId: opts.ociCompartmentId,
        vcnCidr: cfg.provision.networking.vcn_cidr,
        subnetCidr: cfg.provision.networking.subnet_cidr,
      }).subnet.id;

    const { vm } = provisionOracleRunner({
      hostname,
      region: cfg.provision.region,
      shape: cfg.provision.vms.runner.shape,
      ocpus: cfg.provision.vms.runner.ocpus,
      memoryGb: cfg.provision.vms.runner.memory_gb,
      bootImageId,
      availabilityDomain,
      compartmentId: opts.ociCompartmentId,
      subnetId,
      cloudInitUserData,
      sshPublicKey: opts.sshPublicKey,
    });

    return {
      runnerPublicIp: vm.publicIp,
      runnerHostname: vm.displayName,
    };
  }

  if (cfg.provision.provider === "hetzner") {
    if (!cfg.provision.hetzner) {
      throw new Error(
        "[provision.hetzner] section missing in konsensu.config.toml — required when provider='hetzner'",
      );
    }
    const { server } = createHetznerRunner({
      hostname,
      location: cfg.provision.hetzner.location,
      serverType: cfg.provision.hetzner.server_type,
      image: cfg.provision.hetzner.image,
      cloudInitUserData,
      sshPublicKey: opts.sshPublicKey,
    });

    return {
      runnerPublicIp: server.ipv4Address,
      runnerHostname: server.name,
    };
  }

  // Exhaustive check: TS enforces SUPPORTED_PROVIDERS shape; this only fires on
  // schema/impl drift (e.g. a new provider lands in schema but not here).
  const _exhaustive: never = cfg.provision.provider;
  throw new Error(`Provider not implemented: ${_exhaustive}`);
}

// Top-level program — invoked by `pulumi up`. Reads config from filesystem and env.
//
// Detect whether this module is the program entrypoint. Three ways to be "main":
//   (a) Pulumi loaded us as the stack program — set via env `PULUMI_NODEJS_PROJECT`.
//       This is the production path; Pulumi loads the file via dynamic require so
//       `import.meta.url` vs `process.argv[1]` don't match. Without this branch,
//       `pulumi up` would report "no resources in your stack" (silent no-op).
//   (b) Run directly via `bun infra/index.ts` for manual one-off ops. Path-equality
//       check (normalized) detects this.
// Tests import `runProvisioning` directly without setting PULUMI_NODEJS_PROJECT and
// don't match the path-equality, so the main block stays inert during tests.
function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\/([A-Za-z]):/, "$1:");
}

const selfUrl = normalizePath(new URL(import.meta.url).pathname);
const argv1 = process.argv[1] ? normalizePath(process.argv[1]) : "";
const isPulumiRuntime = !!process.env["PULUMI_NODEJS_PROJECT"];
const isCliEntry = selfUrl === argv1 || (argv1 !== "" && selfUrl.endsWith(argv1));
const isMain = isPulumiRuntime || isCliEntry;

/**
 * Map an env-style secret name (e.g. "TAILSCALE_AUTHKEY") to its Pulumi config
 * key (camelCase, e.g. "tailscaleAuthkey"). Pulumi config keys conventionally
 * use camelCase; konsensu.config.toml lists secrets in their env-var form.
 */
function envToConfigKey(envName: string): string {
  return envName.toLowerCase().replace(/_(.)/g, (_, c: string) => c.toUpperCase());
}

/**
 * Secrets that ALWAYS read from env, never from Pulumi config, because their
 * lifetime is too short for stack-state storage to make sense:
 *   - GH_RUNNER_TOKEN: GitHub runner registration tokens expire in ~1 hour.
 *     Storing in Pulumi state risks stale-token apply failures + has no UX win
 *     (operator has to fetch a fresh value before every apply either way).
 */
const ENV_ONLY_SECRETS = new Set(["GH_RUNNER_TOKEN"]);

// Module-scoped holders for the stack outputs assigned inside the `if (isMain)`
// gate. Exported below as `runnerPublicIp` / `runnerHostname` — Pulumi reads
// the module's exports to populate stack outputs (`pulumi stack output --json`
// surfaces these). Holder pattern lets us keep all the runtime setup inside
// `if (isMain)` while still exposing typed top-level exports.
let _runnerPublicIp: pulumi.Output<string> | undefined;
let _runnerHostname: pulumi.Output<string> | undefined;

if (isMain) {
  const { readKonsensuConfigFile } = await import("./lib/config-schema.ts");
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");

  const configPath = resolve(process.cwd(), "..", "konsensu.config.toml");
  const cfg = readKonsensuConfigFile(configPath);
  const configToml = readFileSync(configPath, "utf-8");

  // Phase 2.5+: secrets live in Pulumi stack config (encrypted in state), set
  // once via `pulumi config set --secret <key> <value>`. Env-only escape hatch
  // for short-lived tokens like GH_RUNNER_TOKEN. See infra/README.md §Secrets.
  const pcfg = new pulumi.Config();

  // Non-sensitive infra inputs — plain pulumi.Config().require()
  const ociCompartmentId = pcfg.require("ociCompartmentId");
  const ociSubnetId = pcfg.get("ociSubnetId"); // optional; undefined → Pulumi auto-creates
  const sshPublicKey = pcfg.require("sshPublicKey"); // public key — not a secret

  // Collect secret inputs. Each entry is Output<string> (Pulumi config) or a
  // resolved Output (env). pulumi.all() merges them into Output<Record<...>>
  // which we unwrap inside apply() to call the pure runProvisioning().
  const secretInputs: Record<string, pulumi.Output<string>> = {};

  const collect = (name: string, required: boolean) => {
    if (ENV_ONLY_SECRETS.has(name)) {
      const v = process.env[name];
      if (!v) {
        if (required) {
          throw new Error(
            `Required env-only secret missing: ${name} (transient — must be set in env, not Pulumi config)`,
          );
        }
        return;
      }
      secretInputs[name] = pulumi.output(v);
    } else {
      const configKey = envToConfigKey(name);
      if (required) {
        secretInputs[name] = pcfg.requireSecret(configKey);
      } else {
        const v = pcfg.getSecret(configKey);
        if (v) secretInputs[name] = v;
      }
    }
  };

  for (const name of cfg.provision.secrets.required) collect(name, true);
  for (const name of cfg.provision.secrets.optional) collect(name, false);

  // Wrap the pure runProvisioning() in pulumi.all().apply() so it sees plain
  // resolved strings, while exporting Output<...> stack outputs.
  const result = pulumi.all(secretInputs).apply(async (resolvedSecrets) => {
    return runProvisioning({
      configToml,
      secrets: resolvedSecrets,
      ociCompartmentId,
      ociSubnetId,
      sshPublicKey,
    });
  });

  // Wire the stack outputs (declared at module scope below so they survive
  // the `if (isMain)` gate). `result` is `Output<ProvisioningOutputs>` because
  // Pulumi's `.apply` auto-unwraps Promises returned from async callbacks.
  // `o.runnerPublicIp` is itself `Output<string>`; `.apply` auto-flattens
  // nested `Output<Output<string>>` → `Output<string>`.
  //
  // `pulumi.unsecret` declassifies: Pulumi marks anything in an apply chain
  // built from secret inputs (here: tailscaleAuthkey/openrouterApiKey via
  // `pulumi.all(secretInputs)`) as secret too. Public IP + hostname are NOT
  // sensitive (IPs are scannable; hostname is hardcoded) — without
  // declassification, `pulumi stack output` renders them as `[secret]` and the
  // deploy-runner.sh summary block can't display them without --show-secrets.
  _runnerPublicIp = pulumi.unsecret(result.apply((o) => o.runnerPublicIp));
  _runnerHostname = pulumi.unsecret(result.apply((o) => o.runnerHostname));

  // Keep the streaming log for visibility during `pulumi up` (spec §6.1 step 4).
  _runnerPublicIp.apply((ip) => pulumi.log.info(`runner public IP: ${ip}`));
  _runnerHostname.apply((h) => pulumi.log.info(`runner hostname: ${h}`));
}

// Module-level stack outputs (spec §6.1 step 5 / §4.3 step 10). Undefined when
// this module is imported by tests rather than loaded by Pulumi runtime —
// Pulumi only inspects exports from the file pointed at by Pulumi.yaml.
export const runnerPublicIp = _runnerPublicIp;
export const runnerHostname = _runnerHostname;
