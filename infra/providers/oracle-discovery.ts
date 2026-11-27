/**
 * Live Oracle data-source lookups used at plan/apply time.
 *
 * Pulumi resolves these via OCI APIs when running against real cloud; tests
 * intercept via setMocks(). Returns plain promises (consumed in oracle.ts).
 */

import * as oci from "@pulumi/oci";

export async function firstAvailabilityDomain(compartmentId: string): Promise<string> {
  const ads = await oci.identity.getAvailabilityDomains({ compartmentId });
  if (!ads.availabilityDomains || ads.availabilityDomains.length === 0) {
    throw new Error(`No availability domains visible in compartment ${compartmentId}`);
  }
  return ads.availabilityDomains[0]!.name;
}

export async function latestUbuntuArm64Image(compartmentId: string): Promise<string> {
  const images = await oci.core.getImages({
    compartmentId,
    operatingSystem: "Canonical Ubuntu",
    operatingSystemVersion: "24.04",
    shape: "VM.Standard.A1.Flex",
    sortBy: "TIMECREATED",
    sortOrder: "DESC",
  });
  if (!images.images || images.images.length === 0) {
    throw new Error("No Canonical Ubuntu 24.04 aarch64 image available in this region");
  }
  return images.images[0]!.id;
}
