/**
 * Oracle Cloud Infrastructure (OCI) provider — VM1 (runner) resource.
 *
 * Phase 2.0.3-2.0.4 of spec §8. Creates a single Ampere A1 Flex instance
 * with the supplied cloud-init user-data. Dev box (VM2) is added in Phase
 * 2.0.9 (follow-up plan).
 */

import * as oci from "@pulumi/oci";
import type * as pulumi from "@pulumi/pulumi";
import { assertNonEmpty } from "./shared.ts";

export interface OracleRunnerOpts {
  hostname: string;
  region: string;
  shape: string;
  ocpus: number;
  memoryGb: number;
  bootImageId: string;
  availabilityDomain: string;
  compartmentId: string;
  /**
   * Subnet OCID. Accepts both a plain string (bring-your-own subnet) and a
   * `pulumi.Output<string>` (when the subnet is created in the same Pulumi
   * program via `createOracleNetwork`). Pulumi resolves Output at apply time.
   */
  subnetId: pulumi.Input<string>;
  cloudInitUserData: string;
  sshPublicKey: string;
}

export interface OracleRunnerOutputs {
  vm: oci.core.Instance;
}

export function provisionOracleRunner(opts: OracleRunnerOpts): OracleRunnerOutputs {
  assertNonEmpty(opts.hostname, "hostname");
  assertNonEmpty(opts.region, "region");
  assertNonEmpty(opts.compartmentId, "compartmentId");
  // subnetId is pulumi.Input<string> — may be Output<string> (created in same
  // program by createOracleNetwork). assertNonEmpty only works on plain strings;
  // Pulumi validates the OCID at apply time when it resolves the Output.
  if (typeof opts.subnetId === "string") {
    assertNonEmpty(opts.subnetId, "subnetId");
  }
  assertNonEmpty(opts.bootImageId, "bootImageId");
  assertNonEmpty(opts.availabilityDomain, "availabilityDomain");

  const vm = new oci.core.Instance(opts.hostname, {
    displayName: opts.hostname,
    compartmentId: opts.compartmentId,
    availabilityDomain: opts.availabilityDomain,
    shape: opts.shape,
    shapeConfig: {
      ocpus: opts.ocpus,
      memoryInGbs: opts.memoryGb,
    },
    sourceDetails: {
      sourceType: "image",
      sourceId: opts.bootImageId,
    },
    createVnicDetails: {
      subnetId: opts.subnetId,
      assignPublicIp: "true",
    },
    metadata: {
      ssh_authorized_keys: opts.sshPublicKey,
      user_data: Buffer.from(opts.cloudInitUserData).toString("base64"),
    },
    freeformTags: {
      managedBy: "konsensu",
      role: "runner",
    },
  });

  return { vm };
}
