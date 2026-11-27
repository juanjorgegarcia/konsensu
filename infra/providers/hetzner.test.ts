import { describe, expect, test, beforeAll } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: { ...args.inputs, ipv4Address: "203.0.113.42" },
    }),
    call: (args: pulumi.runtime.MockCallArgs) => ({ outputs: args.inputs }),
  },
  "konsensu-hetzner-test",
);

const { createHetznerRunner } = await import("./hetzner.ts");

function unwrap<T>(out: pulumi.Output<T>): Promise<T> {
  return new Promise((res) => out.apply(res));
}

const BASELINE_OPTS = {
  hostname: "jjg-runner-arm-1",
  location: "fsn1",
  serverType: "cax21",
  image: "ubuntu-24.04",
  cloudInitUserData: "#cloud-config\nhostname: jjg-runner-arm-1\n",
  sshPublicKey: "ssh-ed25519 AAAA-mock",
};

describe("createHetznerRunner (mocked)", () => {
  let result: ReturnType<typeof createHetznerRunner>;

  beforeAll(() => {
    result = createHetznerRunner(BASELINE_OPTS);
  });

  test("returns server + firewall handles", () => {
    expect(result.server).toBeDefined();
    expect(result.firewall).toBeDefined();
  });

  test("server name + serverType + image + location plumbed through", async () => {
    expect(await unwrap(result.server.name)).toBe("jjg-runner-arm-1");
    expect(await unwrap(result.server.serverType)).toBe("cax21");
    expect(await unwrap(result.server.image)).toBe("ubuntu-24.04");
    expect(await unwrap(result.server.location)).toBe("fsn1");
  });

  test("server has a public IPv4 (mocked)", async () => {
    expect(await unwrap(result.server.ipv4Address)).toBe("203.0.113.42");
  });

  test("server gets cloud-init user_data (raw — Hetzner accepts unencoded)", async () => {
    const ud = await unwrap(result.server.userData);
    expect(ud).toContain("#cloud-config");
    expect(ud).toContain("hostname: jjg-runner-arm-1");
  });

  test("server tagged with managedBy=konsensu, role=runner", async () => {
    const labels = await unwrap(result.server.labels);
    expect(labels?.managedBy).toBe("konsensu");
    expect(labels?.role).toBe("runner");
  });

  test("firewall has ZERO ingress rules (deny-all by policy, not oversight)", async () => {
    const rules = (await unwrap(result.firewall.rules)) as Array<{
      direction: string;
      protocol: string;
    }>;
    const ingress = rules.filter((r) => r.direction === "in");
    expect(ingress.length).toBe(0);
  });

  test("firewall has egress rules for tcp + udp + icmp", async () => {
    const rules = (await unwrap(result.firewall.rules)) as Array<{
      direction: string;
      protocol: string;
      destinationIps?: string[];
    }>;
    const egress = rules.filter((r) => r.direction === "out");
    expect(egress.length).toBe(3);
    const protocols = egress.map((r) => r.protocol).sort();
    expect(protocols).toEqual(["icmp", "tcp", "udp"]);
  });

  test("egress destinations include 0.0.0.0/0 AND ::/0 (dual stack)", async () => {
    const rules = (await unwrap(result.firewall.rules)) as Array<{
      direction: string;
      destinationIps?: string[];
    }>;
    const egressTcp = rules.find((r) => r.direction === "out");
    expect(egressTcp?.destinationIps).toContain("0.0.0.0/0");
    expect(egressTcp?.destinationIps).toContain("::/0");
  });

  test("firewall is attached to server (firewallIds populated)", async () => {
    const fwIds = await unwrap(result.server.firewallIds);
    expect(Array.isArray(fwIds)).toBe(true);
    expect((fwIds ?? []).length).toBeGreaterThan(0);
  });
});

describe("createHetznerRunner — input validation", () => {
  test("rejects empty hostname", () => {
    expect(() => createHetznerRunner({ ...BASELINE_OPTS, hostname: "" })).toThrow(
      /hostname/,
    );
  });

  test("rejects empty location", () => {
    expect(() => createHetznerRunner({ ...BASELINE_OPTS, location: "" })).toThrow(
      /location/,
    );
  });

  test("rejects empty serverType", () => {
    expect(() => createHetznerRunner({ ...BASELINE_OPTS, serverType: "" })).toThrow(
      /serverType/,
    );
  });

  test("rejects empty image", () => {
    expect(() => createHetznerRunner({ ...BASELINE_OPTS, image: "" })).toThrow(
      /image/,
    );
  });

  test("rejects empty sshPublicKey", () => {
    expect(() => createHetznerRunner({ ...BASELINE_OPTS, sshPublicKey: "" })).toThrow(
      /sshPublicKey/,
    );
  });
});
