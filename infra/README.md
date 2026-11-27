# konsensu-infra

Cloud-runner provisioning for konsensu via Pulumi (TypeScript) + cloud-init.

See `docs/specs/2026-05-14-cloud-runner-provisioning-design.md` for the design.

## Quickstart

The fastest path is the orchestrator script `scripts/deploy-runner.sh` (idempotent wrapper around the operator flow below):

    KONSENSU_OCI_COMPARTMENT_ID=ocid1.tenancy.oc1..… \
    KONSENSU_TAILSCALE_AUTHKEY=tskey-… \
    KONSENSU_OPENROUTER_API_KEY=sk-or-… \
    PULUMI_CONFIG_PASSPHRASE=… \
    ./scripts/deploy-runner.sh

See `./scripts/deploy-runner.sh --help` for the full env var list and flags (`--dry-run`, `--skip-preflight`).

### Provider selection (oracle | hetzner)

konsensu supports two cloud providers, selected via `provider` in `konsensu.config.toml`:

- **`provider = "oracle"`** — Oracle Cloud A1 ARM (4 OCPU + 24 GB total in Always Free band, $0/mo). High-demand capacity; deploys may need retries. Use `scripts/deploy-runner-retry.sh` for exponential backoff loops.
- **`provider = "hetzner"`** — Hetzner Cloud CAX21 ARM (4 vCPU + 8 GB, ~€6.49/mo). Deterministic provisioning, no capacity drama. Requires a Hetzner Cloud API token in BW item `konsensu/hetzner`.

Switching providers: edit `konsensu.config.toml` `provider` field (uncomment `[provision.hetzner]` if switching to Hetzner) → `pulumi destroy --yes` to clean old provider state → `./scripts/deploy-runner.sh` to provision under the new provider. See `konsensu.config.example.toml` for the full Hetzner shape table.

Manual setup (what the script orchestrates):

    pulumi login --local       # local file backend; .pulumi/ ignored by git
    cd infra && pulumi stack init prod

### Secrets (Phase 2.5+)

`pulumi up` reads secrets from **Pulumi stack config** (encrypted in state),
not env vars. Set once per stack:

    cd infra
    # plain config (non-sensitive)
    pulumi config set ociCompartmentId "ocid1.tenancy.oc1..…"
    pulumi config set sshPublicKey "$(cat ~/.ssh/konsensu-runner.pub)"
    # pulumi config set ociSubnetId "ocid1.subnet.oc1..…"   # OPTIONAL: BYO subnet

    # secrets (encrypted via pulumi passphrase or configured KMS)
    pulumi config set --secret tailscaleAuthkey "tskey-…"
    pulumi config set --secret openrouterApiKey "sk-or-…"
    # pulumi config set --secret anthropicApiKey "sk-ant-…"  # OPTIONAL

`GH_RUNNER_TOKEN` is the **one exception** — it stays as an env var because
GitHub runner tokens expire in ~1 hour; storing in stack state would invite
stale-token apply failures with no UX gain:

    GH_RUNNER_TOKEN=$(gh api repos/jjg-projects/konsensu/actions/runners/registration-token --jq .token) \
      pulumi up

### Layout

- `index.ts` — entry; reads `../konsensu.config.toml` + `pulumi.Config()`, dispatches to provider.
- `providers/oracle.ts` — Oracle Cloud Infrastructure (OCI) compute provider.
- `providers/network.ts` — OCI VCN + Subnet (auto-created if `ociSubnetId` is unset).
- `providers/oracle-discovery.ts` — live OCI data sources (AD, image OCID).
- `providers/shared.ts` — cloud-agnostic helpers.
- `cloud-init/*.tmpl` — VM post-boot configuration templates.
- `secrets/README.md` — secret manifest convention.

## State

Pulumi state lives in `.pulumi/` by default (local file backend). Switch to an Oracle Object Storage bucket later if a shared backend is needed.

## Track B: export to Terraform

If you prefer Terraform / OpenTofu instead of Pulumi, export the OCI resource definitions as HCL:

    bun run infra/scripts/export-hcl.ts               # print to stdout
    bun run infra/scripts/export-hcl.ts --out=main.tf  # write to file

The generated `main.tf` defines:

- `terraform {}` block requiring `oracle/oci ~> 6.0` (canonical provider namespace, compatible with OpenTofu)
- `provider "oci" { region = var.region }` block
- Variables for `region`, `compartment_id`, `availability_domain`, `subnet_id`, `boot_image_id`, `ssh_public_key`, `cloud_init_user_data`, `hostname`, `shape` (defaults to `VM.Standard.A1.Flex`)
- `resource "oci_core_instance" "runner"` — Ampere A1 Flex, 2 OCPU / 12 GB (free-tier eligible; override with `var.shape`)
- Outputs for `instance_id` and `public_ip`

**Important**: pass raw (unencoded) YAML as `cloud_init_user_data` — Terraform calls `base64encode()` at apply time. If migrating from existing Pulumi state, decode the base64 blob first.

Fields are derived from `infra/providers/oracle.ts` (`provisionOracleRunner`); both files must be kept in sync if the resource definition changes. The sync-guard test in `infra/scripts/export-hcl.test.ts` catches missing fields.

> **Note**: This is a static export — it does not read Pulumi state. Track B does NOT auto-create VCN/Subnet (the Pulumi path does, via `providers/network.ts`); a Track B user must bring their own subnet OCID. If you've already applied via Pulumi, import the existing resource with `terraform import oci_core_instance.runner <instance-ocid>` before applying the HCL.
>
> Design spec: `docs/specs/2026-05-15-hcl-exporter-track-b-design.md`.
