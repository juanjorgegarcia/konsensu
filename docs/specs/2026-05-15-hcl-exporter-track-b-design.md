# 2026-05-15 — HCL exporter (Track B) design

> Status: **draft**, supersedes `2026-05-14-cloud-runner-provisioning-design.md` §7 deferral for the HCL exporter scope.
>
> Spec authored retroactively to authorize the implementation in PR #74. The original provisioning spec deferred this work to "Track B / follow-up issue" in three locations (§2 locked decision #6, §4.1 actions table, §7 out-of-scope). With Phase 2.5 landing the live Pulumi path (PRs #71, #75, #76, #72, #73), Track B graduates from out-of-scope to in-scope as a static export adjacent to (not blocking) the canonical Pulumi flow.

## 1. Context

konsensu's runner provisioning lives in `infra/` as a Pulumi (TypeScript) program. ADR 004 (compose-don't-compete, refined 2026-05-04) requires konsensu to be agnostic at the IaC layer where possible — operators who prefer Terraform / OpenTofu over Pulumi should not be blocked by konsensu's runtime choice.

Track B closes that gap with a **static HCL export**: a TypeScript script that emits Terraform-compatible HCL from the same field set the Pulumi program uses, so a Terraform user can `terraform apply` an equivalent runner without touching Pulumi.

This is **not** a live state translator (`pulumi convert` is not used; not available in the dev environment). It is a **template emitter** parameterized over `OracleRunnerOpts`. Pulumi remains the source of truth for state; the HCL export is a one-shot artifact for Track B adopters.

## 2. Locked decisions

1. **Static emission only.** The script emits HCL from a fixed template parameterized by `OracleRunnerOpts` field names. It does NOT read live Pulumi state, does NOT call OCI APIs, does NOT perform `pulumi convert`. Pure file generation.
2. **Provider source = `oracle/oci ~> 6.0`.** Canonical Terraform Registry namespace (maintained by Oracle, OpenTofu-compatible). `hashicorp/oci` is a deprecated legacy alias and MUST NOT be used.
3. **Sync-guard is mandatory.** The HCL exporter's field set MUST be detectably synchronized with `infra/providers/oracle.ts`'s `OracleRunnerOpts` interface. Drift between the two files is a silent-failure risk that maps onto ADR 017 (accountability primitives: silent failures are first-class concerns).
4. **No reverse import.** Track B users provision via Terraform; konsensu does NOT support importing Terraform-managed state back into Pulumi. That would be a separate spec.
5. **No automatic regeneration.** The HCL is emitted on demand by `bun run infra/scripts/export-hcl.ts`. CI MAY assert that the checked-in HCL (if any) matches the emitter output; this spec does not mandate that workflow.

## 3. Surface

### 3.1 CLI

```bash
# stdout (default — pipe to file or inspect)
bun run infra/scripts/export-hcl.ts

# write to file
bun run infra/scripts/export-hcl.ts --out=main.tf
```

Exit codes:
- `0` — HCL emitted successfully
- non-zero — emitter error (no partial files written)

### 3.2 Generated HCL structure

The emitted `main.tf` contains exactly these blocks, in order:

1. **`terraform {}`** — `required_providers.oci` with `source = "oracle/oci"` and `version = "~> 6.0"`.
2. **`provider "oci" {}`** — `region = var.region`.
3. **`variable` declarations** — one per `OracleRunnerOpts` field (snake_case names; see §4 mapping). Sensitive variables (`ssh_public_key`, `cloud_init_user_data`) carry `sensitive = true`.
4. **`resource "oci_core_instance" "runner"`** — full instance spec including `shape_config`, `source_details`, `create_vnic_details`, `metadata`, and `freeform_tags` matching `provisionOracleRunner()`.
5. **`output` declarations** — `instance_id` and `public_ip`.

### 3.3 Variable defaults

- `shape` defaults to `"VM.Standard.A1.Flex"` (matches the Pulumi default).
- `shape_config` is hardcoded to 2 OCPU / 12 GB inside the resource block (the spec's free-tier baseline). Adopters who want non-default sizing must edit the emitted HCL or extend the variable list (out of scope for v1).
- `assign_public_ip = true` MUST be emitted as a boolean literal, NOT the string `"true"`. The Pulumi SDK exposes this as a string for Go-to-TS binding reasons; the Terraform provider schema types it as `bool`. Emitting the wrong type causes `terraform validate` to reject the file.
- `user_data` MUST use `base64encode(var.cloud_init_user_data)` (Terraform built-in). The variable must accept raw (unencoded) cloud-init YAML; double-encoding silently breaks cloud-init.

## 4. Field-parity contract

The HCL exporter's variable / attribute names MUST follow this camelCase ↔ snake_case mapping. Adding a field to `OracleRunnerOpts` without updating the HCL emitter is a sync-guard test failure.

| `OracleRunnerOpts` (TS) | `oci_core_instance` HCL                   | Notes                                          |
|-------------------------|-------------------------------------------|------------------------------------------------|
| `hostname`              | `var.hostname` → `display_name`           | also used in dnsLabel scope (Pulumi only)      |
| `region`                | `var.region` → `provider "oci" { region }` | introduced for HCL emit (was missing pre-#74)  |
| `shape`                 | `var.shape`                               | variable for adopter override                  |
| `ocpus`                 | hardcoded `2` in `shape_config.ocpus`     | constant per spec free-tier baseline           |
| `memoryGb`              | hardcoded `12` in `shape_config.memory_in_gbs` | constant per spec free-tier baseline      |
| `bootImageId`           | `var.boot_image_id`                       | required input                                 |
| `availabilityDomain`    | `var.availability_domain`                 | required input                                 |
| `compartmentId`         | `var.compartment_id`                      | required input                                 |
| `subnetId`              | `var.subnet_id`                           | required input (Track B does NOT auto-create VCN/Subnet; that lives in `network.ts` Pulumi-side per PR #75) |
| `cloudInitUserData`     | `var.cloud_init_user_data` (sensitive) → `metadata.user_data` via `base64encode` | passed RAW; Terraform encodes |
| `sshPublicKey`          | `var.ssh_public_key` (sensitive)          | required input                                 |

Any field added to `OracleRunnerOpts` after this spec lands MUST appear here and in the HCL emitter — the sync-guard test enforces this.

## 5. Sync-guard test

### 5.1 Current implementation (PR #74)

`infra/scripts/export-hcl.test.ts` contains a `sync-guard: oracle.ts OracleRunnerOpts fields are represented in HCL` test that:

1. Reads `infra/providers/oracle.ts` via `readFileSync`.
2. Asserts each expected camelCase field appears in the source.
3. Asserts the corresponding snake_case field appears in the generated HCL.

Both lists are hardcoded in the test.

### 5.2 Known limitations

The regex approach is fragile against:
- Field rename (test still passes if old name appears in a comment or JSDoc).
- Field addition (test passes silently — no force to update the test list).
- Whitespace / formatting changes in `oracle.ts`.

These are acknowledged limitations of v1; the test catches the **primary risk** (field deletion without HCL update) which is the most common drift scenario in practice.

### 5.3 Future improvement (non-blocking)

A type-system-based check would derive the expected field set from the `OracleRunnerOpts` type itself, eliminating the parallel list maintenance. Approaches:
- Compile-time: `Record<keyof OracleRunnerOpts, string>` completeness check on the HCL emitter's field map.
- Codegen: emit the HCL field list from a TypeScript build step, with a CI assertion that the checked-in HCL field set equals the codegen output.

Tracked as a follow-up; not required for spec acceptance.

## 6. Test plan (matches PR #74)

- [x] HCL structure: `terraform {}`, `provider "oci" {}`, `resource "oci_core_instance"` blocks present.
- [x] Brace balance check (`{` count == `}` count).
- [x] Required OCI instance fields present (`compartment_id`, `availability_domain`, `shape_config`, `source_details`, `create_vnic_details`, `metadata`).
- [x] `freeform_tags` match `oracle.ts` values (`managedBy = "konsensu"`, `role = "runner"`).
- [x] Default shape `VM.Standard.A1.Flex`; `shape = var.shape` reference.
- [x] `shape_config` matches free-tier defaults (2 OCPU / 12 GB).
- [x] `assign_public_ip = true` (bool literal, NOT `"true"` string).
- [x] `user_data = base64encode(var.cloud_init_user_data)`.
- [x] `cloud_init_user_data` variable description explicitly mentions "Raw (unencoded)".
- [x] All `variable` blocks declare `type`.
- [x] `output "instance_id"` and `output "public_ip"` present.
- [x] Sync-guard: all required `OracleRunnerOpts` fields appear in oracle.ts AND in HCL (both camel and snake forms).

## 7. Out of scope (Track B v2+)

- **VCN / Subnet provisioning in Track B**: The Pulumi path auto-creates these via `createOracleNetwork` (per PR #75). A Track B user must bring their own subnet OCID, OR a future spec can extend the HCL exporter to also emit VCN/Subnet resources. Not in v1.
- **`konsensu init export --to=hcl` CLI command**: The provisioning spec §4.1 anticipates this CLI wrapper. v1 ships only the `bun run infra/scripts/export-hcl.ts` raw invocation; a CLI wrapper is a future konsensu CLI scope.
- **Terraform state import**: If a user wants to migrate from Pulumi to Terraform on an existing runner, they must `terraform import oci_core_instance.runner <ocid>`. This spec does not document that migration path.
- **OpenTofu-specific differences**: The HCL is OpenTofu-compatible by virtue of using the `oracle/oci` provider (not `hashicorp/oci`). Any OpenTofu-only feature is out of scope.
- **Reverse direction (import Terraform-managed runner into Pulumi state)**: Out of scope; would require `pulumi import` workflow documentation.

## 8. Risks

- **Drift between Pulumi and HCL field semantics**. Sync-guard catches missing fields but not semantic drift (e.g., `subnetId` meaning changes). Mitigation: changes to `provisionOracleRunner()` MUST update both the implementation and the HCL emitter in the same PR; reviewer checks both.
- **Adopter confusion about provisioning ownership**. If a user runs `terraform apply` on the emitted HCL while a Pulumi-managed runner exists, both Pulumi state and Terraform state will track separate resources. Mitigation: README documents this explicitly; HCL emitter is "export, not sync".
- **Free-tier billing**. The emitted HCL hardcodes 2 OCPU / 12 GB. If a user uncomments / modifies these constants and goes over Always Free band (4 OCPU / 24 GB), they will be billed. Mitigation: emitted HCL carries a comment block matching `scripts/preflight-oracle.sh` step `[8/9]` warning.

## 9. Migration path from §7 of the provisioning spec

The provisioning spec (`2026-05-14-cloud-runner-provisioning-design.md`) currently has the HCL exporter under §7 "Out of scope (Track B placeholder)". After this Track B spec lands, the provisioning spec §7 should be amended:

> ~~`konsensu init export --to=hcl` — emit OpenTofu HCL from Pulumi program for adopters who prefer HCL. Tracked as a follow-up issue (§8).~~
>
> **Updated 2026-05-15**: HCL exporter implemented per `docs/specs/2026-05-15-hcl-exporter-track-b-design.md`. The `konsensu init export --to=hcl` CLI wrapper remains out-of-scope; v1 ships the raw `bun run infra/scripts/export-hcl.ts` invocation.

The amendment is a follow-up commit / PR; this Track B spec does not require simultaneous edit of the parent spec to land.

## 10. Acceptance criteria

This spec is satisfied when:
- [x] `infra/scripts/export-hcl.ts` emits HCL matching §3.2 structure.
- [x] All 11 mappings in §4 hold (verified by tests in §6).
- [x] Sync-guard test §5.1 exists and catches missing fields.
- [x] `infra/README.md` has a Track B section explaining adopter workflow.
- [ ] Provisioning spec §7 is amended per §9 (deferred to follow-up PR).
- [ ] This spec is merged.

Of the above, only the last two are pending at time of writing (this spec PR + the provisioning spec amendment commit).
