/**
 * Oracle Cloud Infrastructure (OCI) provider — VCN + Subnet for runner(s).
 *
 * Creates the network substrate Pulumi needs before `provisionOracleRunner`
 * can place an Instance. Replaces the prior workflow of pointing at a
 * pre-existing OCI_SUBNET_ID; the network is now part of the IaC graph.
 *
 * Security posture (matches konsensu.config [provision.networking]):
 *   - Egress: ALL protocols to 0.0.0.0/0 (cloud-init apt fetch + Tailscale NAT-traversal)
 *   - Ingress: NONE at the security-list level. Operator SSH arrives via Tailscale
 *     (UDP hole-punching, no inbound port required); host-level ufw mirrors the
 *     deny-by-default policy. ADR-017 spirit: explicit boundary, no silent allow.
 *
 * Escape hatch for stuck cloud-init: OCI Console Cloud Shell / Serial Console
 * are browser-based and bypass network config entirely.
 *
 * Spec: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §6
 */

import * as oci from "@pulumi/oci";
import { assertNonEmpty } from "./shared.ts";

export interface OracleNetworkOpts {
  /** Tenancy / compartment OCID where the network lives. */
  compartmentId: string;
  /** VCN CIDR block, e.g. "10.0.0.0/16". RFC1918 expected. */
  vcnCidr: string;
  /** Subnet CIDR block within the VCN, e.g. "10.0.0.0/24". */
  subnetCidr: string;
  /**
   * Resource name prefix; defaults to "konsensu".
   *
   * OCI DNS label constraint: after stripping non-alphanumeric chars and leading
   * digits, the prefix must yield ≥1 character (OCI requires DNS labels to start
   * with a letter). Examples: `"konsensu"` ✓, `"my-org"` → `"myorg"` ✓,
   * `"123"` ✗ (rejected at function entry with a clear error).
   */
  namePrefix?: string;
}

export interface OracleNetworkOutputs {
  vcn: oci.core.Vcn;
  internetGateway: oci.core.InternetGateway;
  routeTable: oci.core.RouteTable;
  securityList: oci.core.SecurityList;
  subnet: oci.core.Subnet;
}

const DEFAULT_NAME_PREFIX = "konsensu";

/**
 * Builds VCN + IGW + Route Table + Security List + Subnet for a konsensu runner.
 *
 * Caller passes the resulting `subnet.id` into `provisionOracleRunner.subnetId`.
 * All five resources carry `freeformTags = { managedBy: "konsensu", role: "<r>" }`
 * for auditability and so `pulumi destroy` can be scoped without surprises.
 */
export function createOracleNetwork(opts: OracleNetworkOpts): OracleNetworkOutputs {
  assertNonEmpty(opts.compartmentId, "compartmentId");
  assertNonEmpty(opts.vcnCidr, "vcnCidr");
  assertNonEmpty(opts.subnetCidr, "subnetCidr");

  const prefix = opts.namePrefix ?? DEFAULT_NAME_PREFIX;
  const tag = (role: string) => ({ managedBy: "konsensu", role });

  // OCI DNS label rules: 1-15 chars, alphanumeric, must START with a letter.
  // Strip non-alphanumeric, then drop leading digits to satisfy "starts with letter".
  // Validate eagerly — failing here surfaces the misconfig immediately, instead of
  // letting OCI reject the apply mid-flight with a less-obvious error.
  const dnsLabel = prefix
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/^[0-9]+/, "")
    .slice(0, 15);
  if (!dnsLabel) {
    throw new Error(
      `namePrefix='${prefix}' yields an invalid OCI dnsLabel ` +
        `(after lowercasing + stripping non-alphanumeric + leading digits, no chars remain). ` +
        `dnsLabel must start with a letter; use a prefix containing at least one letter.`,
    );
  }

  const vcn = new oci.core.Vcn(`${prefix}-vcn`, {
    compartmentId: opts.compartmentId,
    displayName: `${prefix}-vcn`,
    cidrBlock: opts.vcnCidr,
    dnsLabel,
    freeformTags: tag("vcn"),
  });

  const internetGateway = new oci.core.InternetGateway(`${prefix}-igw`, {
    compartmentId: opts.compartmentId,
    vcnId: vcn.id,
    displayName: `${prefix}-igw`,
    enabled: true,
    freeformTags: tag("igw"),
  });

  const routeTable = new oci.core.RouteTable(`${prefix}-rt`, {
    compartmentId: opts.compartmentId,
    vcnId: vcn.id,
    displayName: `${prefix}-rt`,
    routeRules: [
      {
        destination: "0.0.0.0/0",
        destinationType: "CIDR_BLOCK",
        networkEntityId: internetGateway.id,
      },
    ],
    freeformTags: tag("route-table"),
  });

  // ingressSecurityRules intentionally [] — Tailscale handles operator access
  // via NAT traversal; host ufw is the second layer. ADR-017: explicit
  // empty-list is the policy, not an oversight.
  const securityList = new oci.core.SecurityList(`${prefix}-sl`, {
    compartmentId: opts.compartmentId,
    vcnId: vcn.id,
    displayName: `${prefix}-sl`,
    ingressSecurityRules: [],
    egressSecurityRules: [
      {
        protocol: "all",
        destination: "0.0.0.0/0",
        destinationType: "CIDR_BLOCK",
      },
    ],
    freeformTags: tag("security-list"),
  });

  const subnet = new oci.core.Subnet(`${prefix}-subnet`, {
    compartmentId: opts.compartmentId,
    vcnId: vcn.id,
    displayName: `${prefix}-subnet`,
    cidrBlock: opts.subnetCidr,
    // Omit availabilityDomain → regional subnet (multi-AD; OCI default for new subnets).
    routeTableId: routeTable.id,
    securityListIds: [securityList.id],
    prohibitPublicIpOnVnic: false, // VM gets a public IP; required for cloud-init + Tailscale bootstrap
    dnsLabel: "runner",
    freeformTags: tag("subnet"),
  });

  return { vcn, internetGateway, routeTable, securityList, subnet };
}
