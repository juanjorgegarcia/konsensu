/**
 * Hetzner Cloud provider — Server + Firewall for the runner.
 *
 * Phase 2.5+ fallback for Oracle A1 Always Free capacity scarcity (~€6.49/mo
 * CAX21 ARM instance, deterministic provisioning, no host-capacity drama).
 * Architectural parity with `oracle.ts` (single Server + ingress-deny Firewall
 * + cloud-init user-data + Tailscale-mediated operator access).
 *
 * Security posture matches the Oracle Security List (ADR 017):
 *   - Firewall ingress: NONE (operator SSH via Tailscale NAT traversal)
 *   - Firewall egress: ALL to 0.0.0.0/0 + ::/0 (cloud-init apt + Tailscale)
 *
 * Spec: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §6
 *       (Hetzner was anticipated as fallback per konsensu.config.toml stub.)
 */

import * as hcloud from "@pulumi/hcloud";
import { assertNonEmpty } from "./shared.ts";

export interface HetznerRunnerOpts {
  hostname: string;
  /** Hetzner location: e.g. "fsn1" (Falkenstein), "nbg1" (Nuremberg), "hel1" (Helsinki), "ash" (Ashburn US), "hil" (Hillsboro US). */
  location: string;
  /** Hetzner server type: e.g. "cax21" (ARM 4 vCPU/8 GB), "cax11" (ARM 2 vCPU/4 GB), "cpx11" (x86 2 vCPU/2 GB). */
  serverType: string;
  /** Hetzner image: e.g. "ubuntu-24.04". */
  image: string;
  /** Raw cloud-init YAML — Hetzner accepts it as user_data unencoded. */
  cloudInitUserData: string;
  /** Pub key content (NOT path). Passed via cloud-init `ssh_authorized_keys`. */
  sshPublicKey: string;
}

export interface HetznerRunnerOutputs {
  server: hcloud.Server;
  firewall: hcloud.Firewall;
}

const TAGS = { managedBy: "konsensu", role: "runner" };

/**
 * Builds a Hetzner Server + ingress-deny Firewall for konsensu's runner.
 *
 * Hetzner's default behavior (unlike OCI): without an attached firewall, ALL
 * inbound ports are open. We MUST attach the firewall — that's the only
 * boundary between the public internet and the VM at the cloud layer. Host
 * ufw is the second layer (per cloud-init template).
 */
export function createHetznerRunner(opts: HetznerRunnerOpts): HetznerRunnerOutputs {
  assertNonEmpty(opts.hostname, "hostname");
  assertNonEmpty(opts.location, "location");
  assertNonEmpty(opts.serverType, "serverType");
  assertNonEmpty(opts.image, "image");
  assertNonEmpty(opts.sshPublicKey, "sshPublicKey");

  // Ingress: empty array → Hetzner denies all inbound when firewall is attached.
  // Egress: explicit allow to 0.0.0.0/0 + ::/0 (cloud-init apt + Tailscale NAT
  // traversal). ADR 017 spirit: empty ingress is policy, not oversight.
  const firewall = new hcloud.Firewall(`${opts.hostname}-fw`, {
    name: `${opts.hostname}-fw`,
    rules: [
      {
        direction: "out",
        protocol: "tcp",
        destinationIps: ["0.0.0.0/0", "::/0"],
        port: "any",
      },
      {
        direction: "out",
        protocol: "udp",
        destinationIps: ["0.0.0.0/0", "::/0"],
        port: "any",
      },
      {
        direction: "out",
        protocol: "icmp",
        destinationIps: ["0.0.0.0/0", "::/0"],
      },
    ],
    labels: TAGS,
  });

  const server = new hcloud.Server(opts.hostname, {
    name: opts.hostname,
    serverType: opts.serverType,
    image: opts.image,
    location: opts.location,
    // cloud-init user-data carries ssh_authorized_keys; we do NOT register an
    // hcloud.SshKey resource (avoids a separate-resource sync surface).  The
    // Oracle provider follows the same pattern via metadata.ssh_authorized_keys.
    userData: opts.cloudInitUserData,
    firewallIds: [firewall.id.apply((id) => parseInt(id, 10))],
    labels: TAGS,
  });

  return { server, firewall };
}
