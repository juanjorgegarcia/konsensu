import { describe, expect, test } from "bun:test";
import { parseKonsensuConfig, KonsensuConfigError } from "./config-schema.ts";

const VALID_TOML = `
[provision]
provider = "oracle"
region = "us-ashburn-1"

[provision.vms.runner]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted", "linux", "arm64", "konsensu", "runner"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"

[provision.networking]
tailscale_required = true
ufw_default_deny = true
ssh_only_from_tailnet = true

[provision.secrets]
required = ["TAILSCALE_AUTHKEY", "GH_RUNNER_TOKEN", "OPENROUTER_API_KEY"]
optional = ["ANTHROPIC_API_KEY"]

[provision.presets]
default = "kuroboto_zero_cost"
paid_template = "cloud_paid_v1"
`;

describe("parseKonsensuConfig", () => {
  test("accepts a valid minimal config with runner VM only", () => {
    const cfg = parseKonsensuConfig(VALID_TOML);
    expect(cfg.provision.provider).toBe("oracle");
    expect(cfg.provision.vms.runner.ocpus).toBe(2);
    expect(cfg.provision.presets.default).toBe("kuroboto_zero_cost");
    expect(cfg.provision.presets.paid_template).toBe("cloud_paid_v1");
  });

  test("rejects missing required field with KonsensuConfigError", () => {
    const broken = VALID_TOML.replace('provider = "oracle"', "");
    expect(() => parseKonsensuConfig(broken)).toThrow(KonsensuConfigError);
  });

  test("rejects out-of-bound ocpus", () => {
    const broken = VALID_TOML.replace("ocpus = 2", "ocpus = 99");
    expect(() => parseKonsensuConfig(broken)).toThrow(KonsensuConfigError);
  });

  test("rejects unknown provider", () => {
    const broken = VALID_TOML.replace(
      'provider = "oracle"',
      'provider = "azure"',
    );
    expect(() => parseKonsensuConfig(broken)).toThrow(KonsensuConfigError);
  });
});
