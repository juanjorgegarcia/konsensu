import { describe, expect, test } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: { ...args.inputs, publicIp: "203.0.113.10" },
    }),
    call: (args: pulumi.runtime.MockCallArgs) => {
      // Note: capitalized tokens per Task 5 findings — oci:Identity/... and oci:Core/...
      if (args.token === "oci:Identity/getAvailabilityDomains:getAvailabilityDomains") {
        return { availabilityDomains: [{ name: "MOCK-AD-1" }] };
      }
      if (args.token === "oci:Core/getImages:getImages") {
        return { images: [{ id: "ocid1.image.oc1..mockubuntu" }] };
      }
      return args.inputs;
    },
  },
  "konsensu-index-test",
);

const { runProvisioning } = await import("./index.ts");

const BASELINE_TOML = `
[provision]
provider = "oracle"
region = "us-ashburn-1"
[provision.vms.runner]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted","linux","arm64","konsensu","runner"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"
[provision.networking]
tailscale_required = true
ufw_default_deny = true
ssh_only_from_tailnet = true
[provision.secrets]
required = ["TAILSCALE_AUTHKEY","GH_RUNNER_TOKEN","OPENROUTER_API_KEY"]
optional = ["ANTHROPIC_API_KEY"]
[provision.presets]
default = "kuroboto_zero_cost"
paid_template = "cloud_paid_v1"
`;

const BASELINE_OPTS = {
  configToml: BASELINE_TOML,
  secrets: {
    TAILSCALE_AUTHKEY: "tskey-mock",
    GH_RUNNER_TOKEN: "ghrt-mock",
    OPENROUTER_API_KEY: "or-mock",
  },
  ociCompartmentId: "ocid1.compartment.oc1..mock",
  sshPublicKey: "ssh-ed25519 AAAA-mock",
};

describe("runProvisioning (mocked)", () => {
  test("bring-your-own subnet: uses the provided ociSubnetId (legacy path)", async () => {
    const out = await runProvisioning({
      ...BASELINE_OPTS,
      ociSubnetId: "ocid1.subnet.oc1..mock",
    });

    await new Promise<void>((resolve) =>
      out.runnerPublicIp.apply((ip) => {
        expect(ip).toBe("203.0.113.10");
        resolve();
      }),
    );
  });

  test("Pulumi-managed network: omits ociSubnetId → createOracleNetwork wires it (Phase 2.5 default)", async () => {
    // ociSubnetId NOT provided — createOracleNetwork must run and feed
    // subnet.id into provisionOracleRunner. End-to-end smoke that the auto-create
    // path doesn't throw and still yields a public-IP-bearing VM.
    const out = await runProvisioning({
      ...BASELINE_OPTS,
      // ociSubnetId intentionally omitted
    });

    await new Promise<void>((resolve) =>
      out.runnerPublicIp.apply((ip) => {
        expect(ip).toBe("203.0.113.10");
        resolve();
      }),
    );
  });
});
