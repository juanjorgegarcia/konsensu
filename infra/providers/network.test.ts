import { describe, expect, test, beforeAll } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: { ...args.inputs },
    }),
    call: (args: pulumi.runtime.MockCallArgs) => ({ outputs: args.inputs }),
  },
  "konsensu-network-test",
);

const { createOracleNetwork } = await import("./network.ts");

function unwrap<T>(out: pulumi.Output<T>): Promise<T> {
  return new Promise((res) => out.apply(res));
}

const BASELINE_OPTS = {
  compartmentId: "ocid1.compartment.oc1..mockcompartment",
  vcnCidr: "10.0.0.0/16",
  subnetCidr: "10.0.0.0/24",
};

describe("createOracleNetwork (mocked)", () => {
  let net: ReturnType<typeof createOracleNetwork>;

  beforeAll(() => {
    net = createOracleNetwork(BASELINE_OPTS);
  });

  test("returns all five resource handles", () => {
    expect(net.vcn).toBeDefined();
    expect(net.internetGateway).toBeDefined();
    expect(net.routeTable).toBeDefined();
    expect(net.securityList).toBeDefined();
    expect(net.subnet).toBeDefined();
  });

  test("VCN carries the requested CIDR", async () => {
    expect(await unwrap(net.vcn.cidrBlock)).toBe("10.0.0.0/16");
  });

  test("subnet carries the requested CIDR", async () => {
    expect(await unwrap(net.subnet.cidrBlock)).toBe("10.0.0.0/24");
  });

  test("subnet allows public IP assignment (Tailscale + cloud-init bootstrap need egress)", async () => {
    expect(await unwrap(net.subnet.prohibitPublicIpOnVnic)).toBe(false);
  });

  test("route table has a single default route to the IGW", async () => {
    const rules = await unwrap(net.routeTable.routeRules);
    expect(Array.isArray(rules)).toBe(true);
    expect(rules?.length).toBe(1);
    expect(rules?.[0]?.destination).toBe("0.0.0.0/0");
    expect(rules?.[0]?.destinationType).toBe("CIDR_BLOCK");
  });

  test("security list ingress is empty (deny-all by policy, not by oversight)", async () => {
    const ingress = await unwrap(net.securityList.ingressSecurityRules);
    expect(Array.isArray(ingress)).toBe(true);
    expect(ingress?.length).toBe(0);
  });

  test("security list egress allows all protocols to 0.0.0.0/0", async () => {
    const egress = await unwrap(net.securityList.egressSecurityRules);
    expect(Array.isArray(egress)).toBe(true);
    expect(egress?.length).toBe(1);
    expect(egress?.[0]?.protocol).toBe("all");
    expect(egress?.[0]?.destination).toBe("0.0.0.0/0");
  });

  test("internet gateway is enabled", async () => {
    expect(await unwrap(net.internetGateway.enabled)).toBe(true);
  });

  test("all resources tagged with managedBy=konsensu", async () => {
    const tagVcn = await unwrap(net.vcn.freeformTags);
    const tagSubnet = await unwrap(net.subnet.freeformTags);
    expect(tagVcn?.managedBy).toBe("konsensu");
    expect(tagSubnet?.managedBy).toBe("konsensu");
  });

  test("resources carry distinct role tags (audit trail per ADR 017)", async () => {
    expect((await unwrap(net.vcn.freeformTags))?.role).toBe("vcn");
    expect((await unwrap(net.internetGateway.freeformTags))?.role).toBe("igw");
    expect((await unwrap(net.routeTable.freeformTags))?.role).toBe("route-table");
    expect((await unwrap(net.securityList.freeformTags))?.role).toBe("security-list");
    expect((await unwrap(net.subnet.freeformTags))?.role).toBe("subnet");
  });
});

describe("createOracleNetwork — input validation", () => {
  test("rejects empty compartmentId", () => {
    expect(() =>
      createOracleNetwork({ ...BASELINE_OPTS, compartmentId: "" }),
    ).toThrow(/compartmentId/);
  });

  test("rejects empty vcnCidr", () => {
    expect(() =>
      createOracleNetwork({ ...BASELINE_OPTS, vcnCidr: "" }),
    ).toThrow(/vcnCidr/);
  });

  test("rejects empty subnetCidr", () => {
    expect(() =>
      createOracleNetwork({ ...BASELINE_OPTS, subnetCidr: "" }),
    ).toThrow(/subnetCidr/);
  });
});

describe("createOracleNetwork — namePrefix override", () => {
  test("respects custom namePrefix for resource displayNames", async () => {
    const customNet = createOracleNetwork({
      ...BASELINE_OPTS,
      namePrefix: "my-org",
    });
    expect(await unwrap(customNet.vcn.displayName)).toBe("my-org-vcn");
    expect(await unwrap(customNet.subnet.displayName)).toBe("my-org-subnet");
  });

  test("derives valid OCI dnsLabel: lowercases + strips non-alphanumeric", async () => {
    const net = createOracleNetwork({ ...BASELINE_OPTS, namePrefix: "My-Org_42" });
    // expected: "myorg42" (lowercased, hyphens/underscores stripped, digits kept after letters)
    expect(await unwrap(net.vcn.dnsLabel)).toBe("myorg42");
  });

  test("rejects namePrefix that yields empty dnsLabel (all digits)", () => {
    expect(() => createOracleNetwork({ ...BASELINE_OPTS, namePrefix: "123" })).toThrow(
      /dnsLabel|start with a letter/,
    );
  });

  test("rejects namePrefix that yields empty dnsLabel (only symbols)", () => {
    expect(() => createOracleNetwork({ ...BASELINE_OPTS, namePrefix: "---" })).toThrow(
      /dnsLabel|start with a letter/,
    );
  });

  test("drops leading digits to satisfy OCI 'must start with letter' constraint", async () => {
    const net = createOracleNetwork({ ...BASELINE_OPTS, namePrefix: "9konsensu" });
    expect(await unwrap(net.vcn.dnsLabel)).toBe("konsensu");
  });
});
