import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { generateHcl } from "./export-hcl.ts";

// Regex-based HCL sanity checks (terraform fmt / terraform validate unavailable
// in the konsensu dev env).  These catch structural regressions without a full
// HCL parser.

const __dirname = dirname(fileURLToPath(import.meta.url));
const hcl = generateHcl();

describe("export-hcl: HCL structure sanity check", () => {
  test("contains terraform {} block with oracle/oci provider source", () => {
    expect(hcl).toMatch(/terraform\s*\{/);
    expect(hcl).toContain('source  = "oracle/oci"');
  });

  test("contains provider oci {} block configuring region", () => {
    expect(hcl).toMatch(/provider\s+"oci"\s*\{/);
    expect(hcl).toContain("region = var.region");
  });

  test("contains oci_core_instance resource block named runner", () => {
    expect(hcl).toMatch(/resource\s+"oci_core_instance"\s+"runner"\s*\{/);
  });

  test("braces are balanced (necessary condition for valid HCL)", () => {
    const opens = (hcl.match(/\{/g) ?? []).length;
    const closes = (hcl.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
  });

  test("required OCI instance fields present", () => {
    expect(hcl).toContain("compartment_id");
    expect(hcl).toContain("availability_domain");
    expect(hcl).toContain("shape_config");
    expect(hcl).toContain("source_details");
    expect(hcl).toContain("create_vnic_details");
    expect(hcl).toContain("metadata");
  });

  test("freeform_tags match oracle.ts values (managedBy=konsensu, role=runner)", () => {
    expect(hcl).toContain('managedBy = "konsensu"');
    expect(hcl).toContain('role      = "runner"');
  });

  test("shape defaults to VM.Standard.A1.Flex (ARM64, free-tier eligible)", () => {
    expect(hcl).toContain('"VM.Standard.A1.Flex"');
    // shape should be a variable reference, not a literal in the resource block
    expect(hcl).toContain("shape = var.shape");
  });

  test("shape_config matches spec defaults (2 OCPU / 12 GB)", () => {
    expect(hcl).toContain("ocpus         = 2");
    expect(hcl).toContain("memory_in_gbs = 12");
  });

  test("assign_public_ip is a boolean true, not a string 'true'", () => {
    // The OCI Terraform provider schema types this as bool. The Pulumi SDK
    // uses a string "true" as a Go-to-TS binding artifact — that must NOT
    // carry over into HCL or terraform validate will reject it.
    expect(hcl).toContain("assign_public_ip = true");
    expect(hcl).not.toContain('assign_public_ip = "true"');
  });

  test("user_data uses base64encode() Terraform built-in (not a pre-encoded literal)", () => {
    expect(hcl).toContain("user_data = base64encode(var.cloud_init_user_data)");
  });

  test("cloud_init_user_data variable description mentions raw/unencoded", () => {
    // Guard: if description is changed to imply pre-encoded input, Terraform
    // users will pass a double-encoded blob and cloud-init will silently fail.
    expect(hcl).toMatch(/cloud_init_user_data[\s\S]*?Raw \(unencoded\)/);
  });

  test("all declared variables have a type attribute", () => {
    const varBlocks = hcl.match(/variable\s+"[^"]+"\s*\{[^}]*\}/gs) ?? [];
    expect(varBlocks.length).toBeGreaterThan(0);
    for (const block of varBlocks) {
      expect(block).toMatch(/type\s*=/);
    }
  });

  test("outputs block present for instance_id and public_ip", () => {
    expect(hcl).toMatch(/output\s+"instance_id"/);
    expect(hcl).toMatch(/output\s+"public_ip"/);
  });

  // ── Sync-guard: oracle.ts source-of-truth field presence ─────────────────
  // Each field in provisionOracleRunner() should appear in the HCL.  This test
  // reads oracle.ts at test time so drift between the two files is immediately
  // visible as a test failure, not a silent divergence.
  test("sync-guard: oracle.ts OracleRunnerOpts fields are represented in HCL", () => {
    const oracleSrc = readFileSync(
      join(__dirname, "..", "providers", "oracle.ts"),
      "utf-8",
    );
    // Required fields in OracleRunnerOpts — each must appear in both files.
    const requiredOracleFields = [
      "compartmentId",   // → compartment_id
      "availabilityDomain", // → availability_domain
      "subnetId",        // → subnet_id
      "bootImageId",     // → boot_image_id
      "sshPublicKey",    // → ssh_public_key
      "hostname",        // → hostname (var)
      "region",          // → region (was missing before this PR)
      "shape",           // → shape (was hardcoded before this PR)
    ];
    for (const field of requiredOracleFields) {
      expect(oracleSrc).toContain(field); // sanity: field still in oracle.ts
    }
    // All camelCase oracle.ts fields should have snake_case equivalents in HCL.
    const hclFields = [
      "compartment_id",
      "availability_domain",
      "subnet_id",
      "boot_image_id",
      "ssh_public_key",
      "hostname",
      "region",
      "shape",
    ];
    for (const field of hclFields) {
      expect(hcl).toContain(field);
    }
  });
});
