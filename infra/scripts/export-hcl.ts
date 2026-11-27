/**
 * HCL exporter for konsensu Track B adopters (Terraform / OpenTofu).
 *
 * Emits equivalent HCL for the OCI Compute Instance resource defined in
 * infra/providers/oracle.ts.  Approach: manual emission — `pulumi convert`
 * is not available in the konsensu dev environment.
 *
 * Usage:
 *   bun run infra/scripts/export-hcl.ts              # stdout
 *   bun run infra/scripts/export-hcl.ts --out=main.tf
 *
 * See infra/README.md §"Track B: export to Terraform" for full details.
 *
 * Source of truth: infra/providers/oracle.ts provisionOracleRunner().
 * Spec: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §7.
 */

import { writeFile } from "node:fs/promises";

// ── HCL template ─────────────────────────────────────────────────────────────
// Fields mirror oracle.ts provisionOracleRunner() exactly.
// Variable names follow the Terraform OCI provider naming convention
// (snake_case; oci_core_instance not oci.core.Instance).

const HCL = `terraform {
  required_providers {
    # Provider source: "oracle/oci" is the canonical Terraform Registry namespace
    # (maintained by Oracle, not HashiCorp). "hashicorp/oci" is a legacy alias
    # that no longer resolves on OpenTofu registries — use "oracle/oci".
    oci = {
      source  = "oracle/oci"
      version = "~> 6.0"
    }
  }
}

# Configure the OCI provider with the target region.
# This maps to OracleRunnerOpts.region in oracle.ts (validated with assertNonEmpty).
provider "oci" {
  region = var.region
}

# ── Variables (map to OracleRunnerOpts fields in oracle.ts) ─────────────────

variable "region" {
  type        = string
  description = "OCI region identifier (e.g. us-ashburn-1)"
}

variable "compartment_id" {
  type        = string
  description = "OCI compartment OCID"
}

variable "availability_domain" {
  type        = string
  description = "OCI availability domain (e.g. AD-1)"
}

variable "subnet_id" {
  type        = string
  description = "VCN subnet OCID for the runner NIC"
}

variable "boot_image_id" {
  type        = string
  description = "Oracle Linux / Ubuntu image OCID for arm64"
}

variable "ssh_public_key" {
  type        = string
  sensitive   = true
  description = "SSH public key installed to the konsensu user"
}

variable "cloud_init_user_data" {
  type        = string
  sensitive   = true
  # IMPORTANT: pass raw (unencoded) YAML here. Terraform calls base64encode()
  # at apply time. Do NOT pre-encode — if migrating from Pulumi state, decode
  # the base64 blob first (Pulumi pre-encodes before passing to the OCI API).
  description = "Raw (unencoded) cloud-init YAML rendered from infra/cloud-init/runner-vm.user-data.yml.tmpl"
}

variable "hostname" {
  type        = string
  default     = "konsensu-runner-arm-1"
  description = "Display name and runner label (maps to OracleRunnerOpts.hostname)"
}

variable "shape" {
  type        = string
  default     = "VM.Standard.A1.Flex"
  description = "OCI compute shape (maps to OracleRunnerOpts.shape). Default is Ampere A1 Flex — free-tier eligible (spec §5)."
}

# ── OCI Compute Instance (runner VM — VM1) ───────────────────────────────────
# Equivalent to: new oci.core.Instance(opts.hostname, { ... }) in oracle.ts

resource "oci_core_instance" "runner" {
  display_name        = var.hostname
  compartment_id      = var.compartment_id
  availability_domain = var.availability_domain

  # Ampere A1 Flex — free-tier eligible (2 OCPU / 12 GB per VM, spec §5 defaults)
  shape = var.shape

  shape_config {
    ocpus         = 2
    memory_in_gbs = 12
  }

  source_details {
    source_type = "image"
    source_id   = var.boot_image_id
  }

  create_vnic_details {
    subnet_id        = var.subnet_id
    # Bool in HCL (OCI provider schema type = bool). The Pulumi SDK uses a string
    # "true" as a Go-to-TS binding artifact; that does NOT carry over to HCL.
    assign_public_ip = true
  }

  metadata = {
    ssh_authorized_keys = var.ssh_public_key
    # Terraform base64encodes the raw YAML at apply time.
    # Do not pass a pre-encoded value in var.cloud_init_user_data.
    user_data = base64encode(var.cloud_init_user_data)
  }

  freeform_tags = {
    managedBy = "konsensu"
    role      = "runner"
  }
}

# ── Outputs ──────────────────────────────────────────────────────────────────

output "instance_id" {
  value = oci_core_instance.runner.id
}

output "public_ip" {
  # Not marked sensitive — the public IP is intended to be visible in plan/apply
  # output so operators can confirm network reachability.
  value = oci_core_instance.runner.public_ip
}
`;

/** Returns the HCL string. Pure function — safe to call from tests. */
export function generateHcl(): string {
  return HCL;
}

// ── CLI entry point ───────────────────────────────────────────────────────────

if (import.meta.main) {
  const outArg = process.argv.find((a) => a.startsWith("--out="));
  if (outArg) {
    const outPath = outArg.slice("--out=".length);
    await writeFile(outPath, HCL, "utf-8");
    console.log(`HCL written to ${outPath}`);
  } else {
    process.stdout.write(HCL);
  }
}
