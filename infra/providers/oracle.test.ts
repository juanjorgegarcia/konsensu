import { describe, expect, test, beforeAll } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

// Pulumi mock — runs in-memory, no real cloud calls.
pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: { ...args.inputs, publicIp: "203.0.113.10" },
    }),
    call: (args: pulumi.runtime.MockCallArgs) => ({ outputs: args.inputs }),
  },
  "konsensu-test",
);

// Import AFTER mocks are set
const { provisionOracleRunner } = await import("./oracle.ts");

interface ProvisionedRunner {
  vm: { publicIp: pulumi.Output<string>; displayName: pulumi.Output<string> };
}

function unwrap<T>(out: pulumi.Output<T>): Promise<T> {
  return new Promise((res) => out.apply(res));
}

describe("provisionOracleRunner (mocked)", () => {
  let runner: ProvisionedRunner;

  beforeAll(() => {
    runner = provisionOracleRunner({
      hostname: "jjg-runner-arm-1",
      region: "us-ashburn-1",
      shape: "VM.Standard.A1.Flex",
      ocpus: 2,
      memoryGb: 12,
      bootImageId: "ocid1.image.oc1..mockimage",
      availabilityDomain: "MOCK-AD-1",
      compartmentId: "ocid1.compartment.oc1..mockcompartment",
      subnetId: "ocid1.subnet.oc1..mocksubnet",
      cloudInitUserData: "#cloud-config\nhostname: jjg-runner-arm-1\n",
      sshPublicKey: "ssh-ed25519 AAAA...",
    }) as ProvisionedRunner;
  });

  test("creates a VM with the requested hostname", async () => {
    expect(await unwrap(runner.vm.displayName)).toBe("jjg-runner-arm-1");
  });

  test("VM has a public IP (mocked)", async () => {
    expect(await unwrap(runner.vm.publicIp)).toBe("203.0.113.10");
  });
});
