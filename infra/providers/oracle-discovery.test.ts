import { describe, expect, test } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: args.inputs,
    }),
    call: (args: pulumi.runtime.MockCallArgs) => {
      if (args.token === "oci:Identity/getAvailabilityDomains:getAvailabilityDomains") {
        return {
          availabilityDomains: [
            { name: "MOCK-AD-1", id: "mock-ad-1", compartmentId: args.inputs["compartmentId"] },
            { name: "MOCK-AD-2", id: "mock-ad-2", compartmentId: args.inputs["compartmentId"] },
            { name: "MOCK-AD-3", id: "mock-ad-3", compartmentId: args.inputs["compartmentId"] },
          ],
          compartmentId: args.inputs["compartmentId"] as string,
          id: "mock-ads-id",
        };
      }
      if (args.token === "oci:Core/getImages:getImages") {
        return {
          images: [
            { id: "ocid1.image.oc1..mockubuntu24" },
          ],
          compartmentId: args.inputs["compartmentId"] as string,
          id: "mock-images-id",
        };
      }
      return args.inputs;
    },
  },
  "konsensu-discovery-test",
);

const { firstAvailabilityDomain, latestUbuntuArm64Image } = await import("./oracle-discovery.ts");

describe("oracle-discovery", () => {
  test("firstAvailabilityDomain returns the first AD name", async () => {
    const name = await firstAvailabilityDomain("ocid1.compartment.oc1..mock");
    expect(name).toBe("MOCK-AD-1");
  });

  test("latestUbuntuArm64Image returns the first matching image OCID", async () => {
    const id = await latestUbuntuArm64Image("ocid1.compartment.oc1..mock");
    expect(id).toBe("ocid1.image.oc1..mockubuntu24");
  });
});
