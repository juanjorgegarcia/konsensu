# Cloud-runner provisioning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Phase 2.0.2 through 2.0.7 of `docs/specs/2026-05-14-cloud-runner-provisioning-design.md` — scaffolding through first real Oracle ARM VM1 provision (runner only). Dev box (VM2), decommission, and Phase 2.0.8-2.0.13 are deferred to a follow-up plan.

**Architecture:** Pulumi (TypeScript) program in `infra/` reads declarative intent from `konsensu.config.toml`, dispatches to provider-specific modules (`infra/providers/oracle.ts` ships in v1), renders cloud-init user-data for VM post-boot configuration. The `konsensu init` entrypoint gains a `provision` subcommand with `plan` / `apply` actions calling Pulumi via the Automation API. Tests use `@pulumi/pulumi/runtime/mocks` for unit coverage; one manual-gated E2E test creates real Oracle resources.

**Tech Stack:** TypeScript, Bun, Pulumi (`@pulumi/pulumi`, `@pulumi/oci`), zod (schema validation), `@iarna/toml` (TOML parsing), cloud-init.

**Spec branch:** `docs/cloud-runner-provisioning-spec` (commits `3204c47` + `e379736`).

---

## Pre-flight: read the spec

Before starting Task 1, read these spec sections to ground the work:

- `docs/specs/2026-05-14-cloud-runner-provisioning-design.md` §1-§3 (problem, locked decisions, topology)
- §3.2 (free→paid preset flipping — v0 requirement)
- §5.1 (`konsensu.config.toml` schema)
- §9 (TDD strategy)

The plan implements §4-§6 (CLI surface, file layout, bootstrap flow) plus §3.2 preset flipping.

---

## Task 1: `infra/` scaffolding — Pulumi project skeleton

**Files:**
- Create: `infra/package.json`
- Create: `infra/tsconfig.json`
- Create: `infra/Pulumi.yaml`
- Create: `infra/.gitignore`
- Create: `infra/README.md`

- [ ] **Step 1: Create `infra/` directory and Pulumi project metadata**

Create `infra/Pulumi.yaml`:

```yaml
name: konsensu-cloud-runner
runtime:
  name: nodejs
  options:
    typescript: true
    packagemanager: bun
description: konsensu cloud-runner provisioning — Phase 2 of konsensu init.
```

- [ ] **Step 2: Create infra-local `package.json`**

Create `infra/package.json`:

```json
{
  "name": "konsensu-infra",
  "version": "0.0.0-pre-alpha",
  "private": true,
  "type": "module",
  "main": "index.ts",
  "scripts": {
    "preview": "pulumi preview",
    "up": "pulumi up",
    "destroy": "pulumi destroy"
  },
  "dependencies": {
    "@pulumi/pulumi": "^3.137.0",
    "@pulumi/oci": "^2.18.0",
    "zod": "^3.23.8",
    "@iarna/toml": "^2.2.5"
  },
  "devDependencies": {
    "@types/node": "^22.0.0"
  }
}
```

Note: exact versions to be reconfirmed against current Pulumi registry at install time. The Pulumi nodejs SDK 3.x line is stable.

- [ ] **Step 3: Create `infra/tsconfig.json`**

```json
{
  "compilerOptions": {
    "strict": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "target": "es2022",
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "outDir": "dist"
  },
  "include": ["**/*.ts"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 4: Create `infra/.gitignore`**

```gitignore
node_modules/
dist/
Pulumi.*.yaml
*.tfstate
*.tfstate.backup
.pulumi/
```

- [ ] **Step 5: Create `infra/README.md`**

```markdown
# konsensu-infra

Cloud-runner provisioning for konsensu via Pulumi (TypeScript) + cloud-init.

See `docs/specs/2026-05-14-cloud-runner-provisioning-design.md` for the design.

## Quickstart

From repo root:

    konsensu init provision plan       # show diff
    konsensu init provision apply      # provision/update

## Layout

- `index.ts` — entry; reads `../konsensu.config.toml`, dispatches to provider.
- `providers/oracle.ts` — Oracle Cloud Infrastructure (OCI) provider.
- `providers/shared.ts` — cloud-agnostic helpers.
- `cloud-init/*.tmpl` — VM post-boot configuration templates.
- `secrets/README.md` — secret manifest convention.

## State

Pulumi state lives in `.pulumi/` by default (local file backend). Switch to an Oracle Object Storage bucket later if a shared backend is needed.
```

- [ ] **Step 6: Install dependencies and verify**

Run:

```bash
cd infra && bun install
bun --version
node_modules/.bin/tsc --noEmit
```

Expected: install succeeds, `tsc --noEmit` exits 0 (no .ts files yet so no type errors).

- [ ] **Step 7: Commit**

```bash
git add infra/
git commit -m "feat(infra): scaffold Pulumi project for cloud-runner provisioning

Phase 2.0.2 of docs/specs/2026-05-14-cloud-runner-provisioning-design.md.
Empty Pulumi project — no resources yet. Subsequent tasks add the OCI
provider, cloud-init templates, and CLI wiring."
```

---

## Task 2: `konsensu.config.toml` schema with zod

**Files:**
- Create: `infra/lib/config-schema.ts`
- Create: `infra/lib/config-schema.test.ts`

- [ ] **Step 1: Write the failing test**

Create `infra/lib/config-schema.test.ts`:

```typescript
import { describe, expect, test } from "bun:test";
import { parseKonsensuConfig, KonsensuConfigError } from "./config-schema.ts";

const VALID_TOML = `
[provision]
provider = "oracle"
region = "us-ashburn-1"

[provision.vms.runner]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted", "linux", "arm64", "konsensu", "runner"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"

[provision.networking]
tailscale_required = true
ufw_default_deny = true
ssh_only_from_tailnet = true

[provision.secrets]
required = ["TAILSCALE_AUTHKEY", "GH_RUNNER_TOKEN", "OPENROUTER_API_KEY"]
optional = ["ANTHROPIC_API_KEY"]

[provision.presets]
default = "kuroboto_zero_cost"
paid_template = "cloud_paid_v1"
`;

describe("parseKonsensuConfig", () => {
  test("accepts a valid minimal config with runner VM only", () => {
    const cfg = parseKonsensuConfig(VALID_TOML);
    expect(cfg.provision.provider).toBe("oracle");
    expect(cfg.provision.vms.runner.ocpus).toBe(2);
    expect(cfg.provision.presets.default).toBe("kuroboto_zero_cost");
    expect(cfg.provision.presets.paid_template).toBe("cloud_paid_v1");
  });

  test("rejects missing required field with KonsensuConfigError", () => {
    const broken = VALID_TOML.replace('provider = "oracle"', "");
    expect(() => parseKonsensuConfig(broken)).toThrow(KonsensuConfigError);
  });

  test("rejects out-of-bound ocpus", () => {
    const broken = VALID_TOML.replace("ocpus = 2", "ocpus = 99");
    expect(() => parseKonsensuConfig(broken)).toThrow(KonsensuConfigError);
  });

  test("rejects unknown provider", () => {
    const broken = VALID_TOML.replace(
      'provider = "oracle"',
      'provider = "azure"',
    );
    expect(() => parseKonsensuConfig(broken)).toThrow(KonsensuConfigError);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd infra && bun test lib/config-schema.test.ts
```

Expected: FAIL with `Cannot find module './config-schema.ts'`.

- [ ] **Step 3: Implement minimal `config-schema.ts`**

Create `infra/lib/config-schema.ts`:

```typescript
/**
 * konsensu.config.toml schema and parser.
 *
 * Schema source: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §5.1.
 * Validates declarative intent; secrets are NEVER stored in TOML (names only).
 */

import * as TOML from "@iarna/toml";
import { z } from "zod";

export class KonsensuConfigError extends Error {
  constructor(message: string, public readonly zodIssues?: z.ZodIssue[]) {
    super(message);
    this.name = "KonsensuConfigError";
  }
}

const SUPPORTED_PROVIDERS = ["oracle"] as const;

const VmSchema = z.object({
  shape: z.string().min(1),
  ocpus: z.number().int().min(1).max(8),
  memory_gb: z.number().int().min(1).max(48),
  labels: z.array(z.string().min(1)).min(1),
  boot_image: z.string().min(1),
  claude_code_remote: z.boolean().optional().default(false),
});

const KonsensuConfigSchema = z.object({
  provision: z.object({
    provider: z.enum(SUPPORTED_PROVIDERS),
    region: z.string().min(1),
    vms: z.object({
      runner: VmSchema,
      devbox: VmSchema.optional(),
    }),
    networking: z.object({
      tailscale_required: z.boolean().default(true),
      ufw_default_deny: z.boolean().default(true),
      ssh_only_from_tailnet: z.boolean().default(true),
    }),
    secrets: z.object({
      required: z.array(z.string().min(1)),
      optional: z.array(z.string().min(1)).default([]),
    }),
    presets: z.object({
      default: z.string().min(1),
      paid_template: z.string().min(1),
    }),
  }),
});

export type KonsensuConfig = z.infer<typeof KonsensuConfigSchema>;

export function parseKonsensuConfig(tomlText: string): KonsensuConfig {
  let parsed: unknown;
  try {
    parsed = TOML.parse(tomlText);
  } catch (err) {
    throw new KonsensuConfigError(
      `TOML parse error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const result = KonsensuConfigSchema.safeParse(parsed);
  if (!result.success) {
    const pathSummary = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new KonsensuConfigError(
      `konsensu.config.toml schema validation failed: ${pathSummary}`,
      result.error.issues,
    );
  }
  return result.data;
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd infra && bun test lib/config-schema.test.ts
```

Expected: 4 pass / 0 fail.

- [ ] **Step 5: Commit**

```bash
git add infra/lib/config-schema.ts infra/lib/config-schema.test.ts
git commit -m "feat(infra): zod schema for konsensu.config.toml

Validates provider, vm shape, secrets manifest, and preset names per
spec §5.1. Parses TOML via @iarna/toml. Schema errors include zod issue
paths for actionable user feedback."
```

---

## Task 3: Cloud-init render helper with snapshot tests

**Files:**
- Create: `infra/lib/cloud-init.ts`
- Create: `infra/lib/cloud-init.test.ts`
- Create: `infra/cloud-init/runner-vm.user-data.yml.tmpl`

- [ ] **Step 1: Write the failing test**

Create `infra/lib/cloud-init.test.ts`:

```typescript
import { describe, expect, test } from "bun:test";
import { renderCloudInit, type RunnerCloudInitVars } from "./cloud-init.ts";

const BASELINE_VARS: RunnerCloudInitVars = {
  hostname: "jjg-runner-arm-1",
  tailscale_authkey_placeholder: "${TAILSCALE_AUTHKEY}",
  gh_runner_url: "https://github.com/jjg-projects",
  gh_runner_token_placeholder: "${GH_RUNNER_TOKEN}",
  gh_runner_labels: ["self-hosted", "linux", "arm64", "konsensu", "runner"],
  gh_runner_version: "2.317.0",
  preset_default: "kuroboto_zero_cost",
  preset_paid_template: "cloud_paid_v1",
};

describe("renderCloudInit (runner template)", () => {
  test("renders a non-empty YAML string with the hostname", () => {
    const out = renderCloudInit("runner", BASELINE_VARS);
    expect(out).toContain("jjg-runner-arm-1");
    expect(out.startsWith("#cloud-config")).toBe(true);
  });

  test("renders both preset names so paid flip is reachable on VM1", () => {
    const out = renderCloudInit("runner", BASELINE_VARS);
    expect(out).toContain("kuroboto_zero_cost");
    expect(out).toContain("cloud_paid_v1");
  });

  test("is idempotent — same input gives byte-identical output", () => {
    const a = renderCloudInit("runner", BASELINE_VARS);
    const b = renderCloudInit("runner", BASELINE_VARS);
    expect(a).toBe(b);
  });

  test("escapes secret placeholders rather than substituting them", () => {
    const out = renderCloudInit("runner", BASELINE_VARS);
    expect(out).toContain("${TAILSCALE_AUTHKEY}");
    expect(out).toContain("${GH_RUNNER_TOKEN}");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd infra && bun test lib/cloud-init.test.ts
```

Expected: FAIL with `Cannot find module './cloud-init.ts'`.

- [ ] **Step 3: Create the runner cloud-init template**

Create `infra/cloud-init/runner-vm.user-data.yml.tmpl`:

```yaml
#cloud-config
# konsensu runner cloud-init — VM1
# Spec: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §3, §4
hostname: {{hostname}}
preserve_hostname: false

package_update: true
package_upgrade: true
packages:
  - curl
  - jq
  - git
  - unzip
  - build-essential
  - ufw
  - fail2ban
  - unattended-upgrades

users:
  - name: konsensu
    sudo: ALL=(ALL) NOPASSWD:ALL
    shell: /bin/bash
    groups: [users, sudo]

write_files:
  - path: /etc/konsensu/presets/default
    permissions: "0644"
    content: |
      {{preset_default}}
  - path: /etc/konsensu/presets/paid_template
    permissions: "0644"
    content: |
      {{preset_paid_template}}

runcmd:
  # ── Tailscale install + connect ─────────────────────────────────────
  - curl -fsSL https://tailscale.com/install.sh | sh
  - tailscale up --authkey={{tailscale_authkey_placeholder}} --hostname={{hostname}} --ssh
  # ── ufw default-deny inbound, allow tailnet SSH only ────────────────
  - ufw default deny incoming
  - ufw default allow outgoing
  - ufw allow in on tailscale0 to any port 22 proto tcp
  - ufw --force enable
  # ── fail2ban (cheap insurance on SSH brute attempts) ────────────────
  - systemctl enable fail2ban
  - systemctl start fail2ban
  # ── unattended-upgrades ─────────────────────────────────────────────
  - dpkg-reconfigure --priority=low unattended-upgrades
  # ── bun (konsensu runtime) ──────────────────────────────────────────
  - sudo -u konsensu bash -lc 'curl -fsSL https://bun.sh/install | bash'
  # ── node 22 LTS (for Pulumi + tooling) ─────────────────────────────
  - curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  - apt-get install -y nodejs
  # ── gh CLI ──────────────────────────────────────────────────────────
  - curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
  - chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg
  - echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list
  - apt-get update && apt-get install -y gh
  # ── GitHub Actions self-hosted runner ───────────────────────────────
  - mkdir -p /home/konsensu/actions-runner && cd /home/konsensu/actions-runner
  - curl -fsSL -o runner.tar.gz https://github.com/actions/runner/releases/download/v{{gh_runner_version}}/actions-runner-linux-arm64-{{gh_runner_version}}.tar.gz
  - tar xzf runner.tar.gz
  - chown -R konsensu:konsensu /home/konsensu/actions-runner
  - sudo -u konsensu bash -lc 'cd /home/konsensu/actions-runner && ./config.sh --unattended --url {{gh_runner_url}} --token {{gh_runner_token_placeholder}} --labels {{gh_runner_labels_csv}} --name {{hostname}}'
  - cd /home/konsensu/actions-runner && ./svc.sh install konsensu && ./svc.sh start

final_message: "konsensu runner $HOSTNAME ready in $UPTIME seconds"
```

- [ ] **Step 4: Implement `infra/lib/cloud-init.ts`**

```typescript
/**
 * Cloud-init template renderer for konsensu VMs.
 *
 * Renders Mustache-style `{{var}}` placeholders against a typed variables
 * object. Idempotent (pure function). Templates live in `infra/cloud-init/`.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface RunnerCloudInitVars {
  hostname: string;
  tailscale_authkey_placeholder: string;
  gh_runner_url: string;
  gh_runner_token_placeholder: string;
  gh_runner_labels: string[];
  gh_runner_version: string;
  preset_default: string;
  preset_paid_template: string;
}

const TEMPLATES = {
  runner: resolve(__dirname, "..", "cloud-init", "runner-vm.user-data.yml.tmpl"),
} as const;

export type TemplateName = keyof typeof TEMPLATES;

function applyVars(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
    if (!(key in vars)) {
      throw new Error(`cloud-init template variable not provided: ${key}`);
    }
    return vars[key];
  });
}

export function renderCloudInit(
  template: TemplateName,
  vars: RunnerCloudInitVars,
): string {
  const path = TEMPLATES[template];
  const raw = readFileSync(path, "utf-8");
  const flat: Record<string, string> = {
    hostname: vars.hostname,
    tailscale_authkey_placeholder: vars.tailscale_authkey_placeholder,
    gh_runner_url: vars.gh_runner_url,
    gh_runner_token_placeholder: vars.gh_runner_token_placeholder,
    gh_runner_labels_csv: vars.gh_runner_labels.join(","),
    gh_runner_version: vars.gh_runner_version,
    preset_default: vars.preset_default,
    preset_paid_template: vars.preset_paid_template,
  };
  return applyVars(raw, flat);
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
cd infra && bun test lib/cloud-init.test.ts
```

Expected: 4 pass / 0 fail.

- [ ] **Step 6: Commit**

```bash
git add infra/lib/cloud-init.ts infra/lib/cloud-init.test.ts infra/cloud-init/runner-vm.user-data.yml.tmpl
git commit -m "feat(infra): cloud-init renderer + runner VM template

Pure mustache-style {{var}} substitution. Renders idempotently from
a typed variables object. Runner template installs Tailscale, ufw,
fail2ban, unattended-upgrades, bun, node 22, gh CLI, and the GitHub
Actions self-hosted runner. Both preset names written to
/etc/konsensu/presets/ per spec §3.2."
```

---

## Task 4: Oracle provider — VM1 resource definition

**Files:**
- Create: `infra/providers/oracle.ts`
- Create: `infra/providers/oracle.test.ts`
- Create: `infra/providers/shared.ts`

- [ ] **Step 1: Write the failing test using Pulumi mocks**

Create `infra/providers/oracle.test.ts`:

```typescript
import { describe, expect, test, beforeAll } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

// Pulumi mock — runs in-memory, no real cloud calls.
pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: { ...args.inputs, publicIp: "203.0.113.10" },
    }),
    call: (args: pulumi.runtime.MockCallArgs) => ({ outputs: args.inputs }),
  },
  "konsensu-test",
);

// Import AFTER mocks are set
const { provisionOracleRunner } = await import("./oracle.ts");

interface ProvisionedRunner {
  vm: { publicIp: pulumi.Output<string>; displayName: pulumi.Output<string> };
}

function unwrap<T>(out: pulumi.Output<T>): Promise<T> {
  return new Promise((res) => out.apply(res));
}

describe("provisionOracleRunner (mocked)", () => {
  let runner: ProvisionedRunner;

  beforeAll(() => {
    runner = provisionOracleRunner({
      hostname: "jjg-runner-arm-1",
      region: "us-ashburn-1",
      shape: "VM.Standard.A1.Flex",
      ocpus: 2,
      memoryGb: 12,
      bootImageId: "ocid1.image.oc1..mockimage",
      compartmentId: "ocid1.compartment.oc1..mockcompartment",
      subnetId: "ocid1.subnet.oc1..mocksubnet",
      cloudInitUserData: "#cloud-config\nhostname: jjg-runner-arm-1\n",
      sshPublicKey: "ssh-ed25519 AAAA...",
    }) as ProvisionedRunner;
  });

  test("creates a VM with the requested hostname", async () => {
    expect(await unwrap(runner.vm.displayName)).toBe("jjg-runner-arm-1");
  });

  test("VM has a public IP (mocked)", async () => {
    expect(await unwrap(runner.vm.publicIp)).toBe("203.0.113.10");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd infra && bun test providers/oracle.test.ts
```

Expected: FAIL with `Cannot find module './oracle.ts'`.

- [ ] **Step 3: Implement `infra/providers/shared.ts` first (small helper)**

Create `infra/providers/shared.ts`:

```typescript
/**
 * Cloud-agnostic helpers shared across provider modules.
 */

export function labelsToCsv(labels: readonly string[]): string {
  return labels.join(",");
}

export function assertNonEmpty(value: string, fieldName: string): string {
  if (!value || value.trim() === "") {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value;
}
```

- [ ] **Step 4: Implement `infra/providers/oracle.ts`**

```typescript
/**
 * Oracle Cloud Infrastructure (OCI) provider — VM1 (runner) resource.
 *
 * Phase 2.0.3-2.0.4 of spec §8. Creates a single Ampere A1 Flex instance
 * with the supplied cloud-init user-data. Dev box (VM2) is added in Phase
 * 2.0.9 (follow-up plan).
 */

import * as oci from "@pulumi/oci";
import { assertNonEmpty } from "./shared.ts";

export interface OracleRunnerOpts {
  hostname: string;
  region: string;
  shape: string;
  ocpus: number;
  memoryGb: number;
  bootImageId: string;
  compartmentId: string;
  subnetId: string;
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
  assertNonEmpty(opts.subnetId, "subnetId");
  assertNonEmpty(opts.bootImageId, "bootImageId");

  const vm = new oci.core.Instance(opts.hostname, {
    displayName: opts.hostname,
    compartmentId: opts.compartmentId,
    availabilityDomain: "PLACEHOLDER",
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
```

Note: `availabilityDomain: "PLACEHOLDER"` is intentional for now. Pulumi OCI requires AD selection; in the next task we replace this with an `oci.identity.getAvailabilityDomains` lookup. The mock tests don't exercise this path; the live path does (Task 7).

- [ ] **Step 5: Run test to verify it passes**

```bash
cd infra && bun test providers/oracle.test.ts
```

Expected: 2 pass / 0 fail.

- [ ] **Step 6: Commit**

```bash
git add infra/providers/oracle.ts infra/providers/oracle.test.ts infra/providers/shared.ts
git commit -m "feat(infra): Oracle OCI provider — runner VM resource

Single Ampere A1 Flex instance with cloud-init user-data. Tested via
@pulumi/pulumi/runtime/mocks (in-memory, no cloud calls). AvailabilityDomain
is a placeholder pending the AD lookup in Task 5."
```

---

## Task 5: Availability domain lookup + image OCID resolution

**Files:**
- Modify: `infra/providers/oracle.ts:30-65`
- Create: `infra/providers/oracle-discovery.ts`
- Create: `infra/providers/oracle-discovery.test.ts`

- [ ] **Step 1: Write the failing test**

Create `infra/providers/oracle-discovery.test.ts`:

```typescript
import { describe, expect, test } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: args.inputs,
    }),
    call: (args: pulumi.runtime.MockCallArgs) => {
      if (args.token === "oci:identity/getAvailabilityDomains:getAvailabilityDomains") {
        return {
          outputs: {
            availabilityDomains: [
              { name: "MOCK-AD-1" },
              { name: "MOCK-AD-2" },
              { name: "MOCK-AD-3" },
            ],
          },
        };
      }
      if (args.token === "oci:core/getImages:getImages") {
        return {
          outputs: {
            images: [
              { id: "ocid1.image.oc1..mockubuntu24" },
            ],
          },
        };
      }
      return { outputs: args.inputs };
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd infra && bun test providers/oracle-discovery.test.ts
```

Expected: FAIL with module not found.

- [ ] **Step 3: Implement `infra/providers/oracle-discovery.ts`**

```typescript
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
  return ads.availabilityDomains[0]!.name!;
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
  return images.images[0]!.id!;
}
```

- [ ] **Step 4: Run discovery test**

```bash
cd infra && bun test providers/oracle-discovery.test.ts
```

Expected: 2 pass / 0 fail.

- [ ] **Step 5: Wire discovery into `provisionOracleRunner`**

In `infra/providers/oracle.ts`, change the function signature so callers pass either an explicit `availabilityDomain` or let discovery pick one. Replace lines 30-65 region of the function with:

```typescript
export interface OracleRunnerOpts {
  hostname: string;
  region: string;
  shape: string;
  ocpus: number;
  memoryGb: number;
  bootImageId: string;            // resolved by caller; pass output of latestUbuntuArm64Image()
  availabilityDomain: string;      // resolved by caller; pass output of firstAvailabilityDomain()
  compartmentId: string;
  subnetId: string;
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
  assertNonEmpty(opts.subnetId, "subnetId");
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
```

- [ ] **Step 6: Update `oracle.test.ts` to pass the new field**

Modify `infra/providers/oracle.test.ts`, in the `beforeAll` block, add `availabilityDomain: "MOCK-AD-1",` to the `provisionOracleRunner` call. Re-run:

```bash
cd infra && bun test providers/
```

Expected: 4 pass / 0 fail across both test files.

- [ ] **Step 7: Commit**

```bash
git add infra/providers/
git commit -m "feat(infra): live AD + image OCID lookups via Pulumi OCI data sources

firstAvailabilityDomain() + latestUbuntuArm64Image() resolve at plan time
against real OCI APIs; intercepted by setMocks() in unit tests. Caller
(infra/index.ts) wires the resolved values into provisionOracleRunner."
```

---

## Task 6: `infra/index.ts` — entry point that ties config → cloud-init → provider

**Files:**
- Create: `infra/index.ts`
- Modify: `infra/lib/config-schema.ts` — export `readKonsensuConfigFile`

- [ ] **Step 1: Add file-reading helper to `config-schema.ts`**

Append to `infra/lib/config-schema.ts`:

```typescript
import { readFileSync } from "node:fs";

export function readKonsensuConfigFile(path: string): KonsensuConfig {
  let raw: string;
  try {
    raw = readFileSync(path, "utf-8");
  } catch (err) {
    throw new KonsensuConfigError(
      `Cannot read konsensu.config.toml at ${path}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return parseKonsensuConfig(raw);
}
```

- [ ] **Step 2: Write the failing test for `index.ts`**

Create `infra/index.test.ts`:

```typescript
import { describe, expect, test } from "bun:test";
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks(
  {
    newResource: (args: pulumi.runtime.MockResourceArgs) => ({
      id: `${args.name}-mock-id`,
      state: { ...args.inputs, publicIp: "203.0.113.10" },
    }),
    call: (args: pulumi.runtime.MockCallArgs) => {
      if (args.token === "oci:identity/getAvailabilityDomains:getAvailabilityDomains") {
        return { outputs: { availabilityDomains: [{ name: "MOCK-AD-1" }] } };
      }
      if (args.token === "oci:core/getImages:getImages") {
        return { outputs: { images: [{ id: "ocid1.image.oc1..mockubuntu" }] } };
      }
      return { outputs: args.inputs };
    },
  },
  "konsensu-index-test",
);

const { runProvisioning } = await import("./index.ts");

describe("runProvisioning (mocked)", () => {
  test("returns the runner VM with a public IP", async () => {
    const out = await runProvisioning({
      configToml: `
[provision]
provider = "oracle"
region = "us-ashburn-1"
[provision.vms.runner]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted","linux","arm64","konsensu","runner"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"
[provision.networking]
tailscale_required = true
ufw_default_deny = true
ssh_only_from_tailnet = true
[provision.secrets]
required = ["TAILSCALE_AUTHKEY","GH_RUNNER_TOKEN","OPENROUTER_API_KEY"]
optional = ["ANTHROPIC_API_KEY"]
[provision.presets]
default = "kuroboto_zero_cost"
paid_template = "cloud_paid_v1"
`,
      secrets: {
        TAILSCALE_AUTHKEY: "tskey-mock",
        GH_RUNNER_TOKEN: "ghrt-mock",
        OPENROUTER_API_KEY: "or-mock",
      },
      ociCompartmentId: "ocid1.compartment.oc1..mock",
      ociSubnetId: "ocid1.subnet.oc1..mock",
      sshPublicKey: "ssh-ed25519 AAAA-mock",
    });

    await new Promise<void>((resolve) =>
      out.runnerPublicIp.apply((ip) => {
        expect(ip).toBe("203.0.113.10");
        resolve();
      }),
    );
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

```bash
cd infra && bun test index.test.ts
```

Expected: FAIL with `Cannot find module './index.ts'`.

- [ ] **Step 4: Implement `infra/index.ts`**

```typescript
/**
 * konsensu cloud-runner — Pulumi program entrypoint.
 *
 * Reads konsensu.config.toml, resolves cloud-init user-data, dispatches to the
 * configured provider's `provisionOracleRunner`. Exports `runnerPublicIp` as a
 * stack output for downstream tools (gh CLI registration confirmation,
 * Tailscale ACL helpers, etc.).
 */

import * as pulumi from "@pulumi/pulumi";
import { parseKonsensuConfig, type KonsensuConfig } from "./lib/config-schema.ts";
import { renderCloudInit } from "./lib/cloud-init.ts";
import { provisionOracleRunner } from "./providers/oracle.ts";
import {
  firstAvailabilityDomain,
  latestUbuntuArm64Image,
} from "./providers/oracle-discovery.ts";

export interface ProvisioningOpts {
  configToml: string;
  secrets: Record<string, string>;
  ociCompartmentId: string;
  ociSubnetId: string;
  sshPublicKey: string;
  /** Pinned for cloud-init runner registration */
  ghRunnerUrl?: string;
  ghRunnerVersion?: string;
}

export interface ProvisioningOutputs {
  runnerPublicIp: pulumi.Output<string>;
  runnerHostname: pulumi.Output<string>;
}

const DEFAULT_GH_RUNNER_URL = "https://github.com/jjg-projects";
const DEFAULT_GH_RUNNER_VERSION = "2.317.0";

export async function runProvisioning(opts: ProvisioningOpts): Promise<ProvisioningOutputs> {
  const cfg: KonsensuConfig = parseKonsensuConfig(opts.configToml);

  if (cfg.provision.provider !== "oracle") {
    throw new Error(`Provider not implemented: ${cfg.provision.provider}. v1 ships oracle only.`);
  }

  // Validate required secrets are present
  for (const name of cfg.provision.secrets.required) {
    if (!opts.secrets[name]) {
      throw new Error(`Required secret missing: ${name}`);
    }
  }

  const hostname = "jjg-runner-arm-1";
  const ghRunnerUrl = opts.ghRunnerUrl ?? DEFAULT_GH_RUNNER_URL;
  const ghRunnerVersion = opts.ghRunnerVersion ?? DEFAULT_GH_RUNNER_VERSION;

  const cloudInitUserData = renderCloudInit("runner", {
    hostname,
    tailscale_authkey_placeholder: opts.secrets.TAILSCALE_AUTHKEY!,
    gh_runner_url: ghRunnerUrl,
    gh_runner_token_placeholder: opts.secrets.GH_RUNNER_TOKEN!,
    gh_runner_labels: cfg.provision.vms.runner.labels,
    gh_runner_version: ghRunnerVersion,
    preset_default: cfg.provision.presets.default,
    preset_paid_template: cfg.provision.presets.paid_template,
  });

  const availabilityDomain = await firstAvailabilityDomain(opts.ociCompartmentId);
  const bootImageId = await latestUbuntuArm64Image(opts.ociCompartmentId);

  const { vm } = provisionOracleRunner({
    hostname,
    region: cfg.provision.region,
    shape: cfg.provision.vms.runner.shape,
    ocpus: cfg.provision.vms.runner.ocpus,
    memoryGb: cfg.provision.vms.runner.memory_gb,
    bootImageId,
    availabilityDomain,
    compartmentId: opts.ociCompartmentId,
    subnetId: opts.ociSubnetId,
    cloudInitUserData,
    sshPublicKey: opts.sshPublicKey,
  });

  return {
    runnerPublicIp: vm.publicIp,
    runnerHostname: vm.displayName,
  };
}

// Top-level program — invoked by `pulumi up`. Reads config from filesystem and env.
const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const { readKonsensuConfigFile } = await import("./lib/config-schema.ts");
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");

  const configPath = resolve(process.cwd(), "..", "konsensu.config.toml");
  const cfg = readKonsensuConfigFile(configPath);
  const configToml = readFileSync(configPath, "utf-8");

  const secrets: Record<string, string> = {};
  for (const name of cfg.provision.secrets.required) {
    const v = process.env[name];
    if (!v) throw new Error(`Required secret env var missing: ${name}`);
    secrets[name] = v;
  }
  for (const name of cfg.provision.secrets.optional) {
    const v = process.env[name];
    if (v) secrets[name] = v;
  }

  const out = await runProvisioning({
    configToml,
    secrets,
    ociCompartmentId: process.env.OCI_COMPARTMENT_ID!,
    ociSubnetId: process.env.OCI_SUBNET_ID!,
    sshPublicKey: process.env.SSH_PUBLIC_KEY!,
  });

  // Export stack outputs
  pulumi.output(out.runnerPublicIp).apply((ip) => pulumi.log.info(`runner public IP: ${ip}`));
}
```

- [ ] **Step 5: Run all infra tests**

```bash
cd infra && bun test
```

Expected: all tests across config-schema / cloud-init / oracle / oracle-discovery / index pass. ~10-12 tests, 0 fail.

- [ ] **Step 6: Run type check**

```bash
cd infra && node_modules/.bin/tsc --noEmit
```

Expected: exit 0 with no errors.

- [ ] **Step 7: Commit**

```bash
git add infra/index.ts infra/index.test.ts infra/lib/config-schema.ts
git commit -m "feat(infra): Pulumi entrypoint wiring config → cloud-init → OCI

runProvisioning() parses konsensu.config.toml, validates required secrets,
renders cloud-init user-data with both preset names (§3.2), looks up
the first availability domain + latest Canonical Ubuntu 24.04 aarch64
image, and calls provisionOracleRunner(). Top-level program reads from
filesystem + env for live pulumi up; runProvisioning is exported for
test injection."
```

---

## Task 7: `lib/provision.ts` — pure logic for the konsensu init provision subcommand

**Files:**
- Create: `lib/provision.ts`
- Create: `test/provision.test.ts`

- [ ] **Step 1: Write the failing test**

Create `test/provision.test.ts`:

```typescript
import { describe, expect, test } from "bun:test";
import {
  parseProvisionArgs,
  ProvisionArgError,
  resolveSecretsFromEnv,
  type ProvisionArgs,
} from "../lib/provision.ts";

describe("parseProvisionArgs", () => {
  test("recognises the plan action", () => {
    const args = parseProvisionArgs(["plan"]);
    expect(args.action).toBe("plan");
  });

  test("recognises the apply action", () => {
    const args = parseProvisionArgs(["apply"]);
    expect(args.action).toBe("apply");
  });

  test("recognises --config flag", () => {
    const args = parseProvisionArgs(["plan", "--config", "custom.toml"]);
    expect(args.configPath).toBe("custom.toml");
  });

  test("rejects unknown action", () => {
    expect(() => parseProvisionArgs(["fly"])).toThrow(ProvisionArgError);
  });

  test("rejects no action", () => {
    expect(() => parseProvisionArgs([])).toThrow(ProvisionArgError);
  });
});

describe("resolveSecretsFromEnv", () => {
  test("reads required secrets from env, errors on missing", () => {
    const env = {
      TAILSCALE_AUTHKEY: "tskey-x",
      GH_RUNNER_TOKEN: "ghrt-y",
      OPENROUTER_API_KEY: "or-z",
    };
    const secrets = resolveSecretsFromEnv(
      ["TAILSCALE_AUTHKEY", "GH_RUNNER_TOKEN", "OPENROUTER_API_KEY"],
      [],
      env,
    );
    expect(secrets.TAILSCALE_AUTHKEY).toBe("tskey-x");
  });

  test("throws when a required env var is missing", () => {
    expect(() => resolveSecretsFromEnv(["MISSING_KEY"], [], {})).toThrow(
      /MISSING_KEY/,
    );
  });

  test("optional secrets are included when present, skipped when absent", () => {
    const env = { OPTIONAL_KEY: "value" };
    const secrets = resolveSecretsFromEnv([], ["OPTIONAL_KEY", "OTHER"], env);
    expect(secrets.OPTIONAL_KEY).toBe("value");
    expect(secrets.OTHER).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun test test/provision.test.ts
```

Expected: FAIL with module not found.

- [ ] **Step 3: Implement `lib/provision.ts`**

```typescript
/**
 * konsensu init provision — pure argv parsing + secret resolution.
 *
 * Phase 2 of docs/specs/2026-05-09-self-hosted-runner-init-design.md, scoped
 * by docs/specs/2026-05-14-cloud-runner-provisioning-design.md §4.
 *
 * I/O-bound paths (Pulumi automation API invocation, interactive secret
 * prompt) live in konsensu-init.ts; this module is pure for testability.
 */

export type ProvisionAction = "plan" | "apply" | "destroy" | "status";

export interface ProvisionArgs {
  action: ProvisionAction;
  configPath: string;
  providerOverride?: string;
  vmCountOverride?: number;
  secretsFrom: "interactive" | "env" | "file";
  yes: boolean;
}

export class ProvisionArgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProvisionArgError";
  }
}

const VALID_ACTIONS: readonly ProvisionAction[] = ["plan", "apply", "destroy", "status"];

export function parseProvisionArgs(argv: readonly string[]): ProvisionArgs {
  if (argv.length === 0) {
    throw new ProvisionArgError(
      "missing action: expected one of plan | apply | destroy | status",
    );
  }
  const action = argv[0] as ProvisionAction;
  if (!VALID_ACTIONS.includes(action)) {
    throw new ProvisionArgError(
      `unknown action: ${action}. Expected one of ${VALID_ACTIONS.join(" | ")}`,
    );
  }

  let configPath = "./konsensu.config.toml";
  let providerOverride: string | undefined;
  let vmCountOverride: number | undefined;
  let secretsFrom: ProvisionArgs["secretsFrom"] = action === "apply" ? "interactive" : "env";
  let yes = false;

  for (let i = 1; i < argv.length; i++) {
    const flag = argv[i];
    switch (flag) {
      case "--config": {
        const next = argv[++i];
        if (!next) throw new ProvisionArgError("--config requires a path");
        configPath = next;
        break;
      }
      case "--provider": {
        const next = argv[++i];
        if (!next) throw new ProvisionArgError("--provider requires a name");
        providerOverride = next;
        break;
      }
      case "--vm-count": {
        const next = argv[++i];
        if (!next) throw new ProvisionArgError("--vm-count requires a number");
        const n = Number.parseInt(next, 10);
        if (!Number.isFinite(n) || n < 1 || n > 2) {
          throw new ProvisionArgError(`--vm-count must be 1 or 2; got: ${next}`);
        }
        vmCountOverride = n;
        break;
      }
      case "--secrets-from": {
        const next = argv[++i];
        if (next !== "interactive" && next !== "env" && next !== "file") {
          throw new ProvisionArgError(
            `--secrets-from must be interactive | env | file; got: ${next}`,
          );
        }
        secretsFrom = next;
        break;
      }
      case "--yes":
      case "-y":
        yes = true;
        break;
      default:
        throw new ProvisionArgError(`unknown flag: ${flag}`);
    }
  }

  return { action, configPath, providerOverride, vmCountOverride, secretsFrom, yes };
}

export function resolveSecretsFromEnv(
  required: readonly string[],
  optional: readonly string[],
  env: Record<string, string | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of required) {
    const v = env[name];
    if (!v) {
      throw new Error(`Required secret env var missing: ${name}`);
    }
    out[name] = v;
  }
  for (const name of optional) {
    const v = env[name];
    if (v) out[name] = v;
  }
  return out;
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun test test/provision.test.ts
```

Expected: 8 pass / 0 fail.

- [ ] **Step 5: Commit**

```bash
git add lib/provision.ts test/provision.test.ts
git commit -m "feat(cli): pure logic for konsensu init provision

parseProvisionArgs covers plan|apply|destroy|status + --config / --provider /
--vm-count / --secrets-from / --yes flags. resolveSecretsFromEnv reads
required + optional secrets from a typed env map. I/O paths (Pulumi
Automation API, interactive prompts) wired in the next task."
```

---

## Task 8: Extend `konsensu-init.ts` to dispatch the `provision` subcommand

**Files:**
- Modify: `konsensu-init.ts` (top, dispatch + new helper functions)

- [ ] **Step 1: Read current `konsensu-init.ts` structure**

```bash
head -80 konsensu-init.ts
```

Identify the `main()` function and the spot where argv is parsed. The dispatch needs to happen BEFORE the Phase 1 prompt loop runs.

- [ ] **Step 2: Add subcommand dispatch at the top of `main()`**

Modify `konsensu-init.ts` — find the `async function main()` and add subcommand dispatch as the first thing it does. Add after the existing imports a new import block:

```typescript
import {
  parseProvisionArgs,
  resolveSecretsFromEnv,
  ProvisionArgError,
  type ProvisionAction,
} from "./lib/provision.ts";
import { spawn } from "node:child_process";
```

Then in `main()`, before any existing logic, add:

```typescript
async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);

  // Subcommand dispatch: `konsensu init provision <action>`
  if (rawArgs[0] === "provision") {
    const provisionArgs = parseProvisionArgs(rawArgs.slice(1));
    await runProvisionSubcommand(provisionArgs);
    return;
  }

  // … existing Phase 1 logic unchanged below
}
```

- [ ] **Step 3: Implement `runProvisionSubcommand` helper**

Append to `konsensu-init.ts` (before `main()`):

```typescript
async function runProvisionSubcommand(
  args: ReturnType<typeof parseProvisionArgs>,
): Promise<void> {
  // Resolve absolute path to konsensu.config.toml
  const { resolve, isAbsolute } = await import("node:path");
  const cwd = process.cwd();
  const configPath = isAbsolute(args.configPath)
    ? args.configPath
    : resolve(cwd, args.configPath);

  // Inform user what we're about to do
  console.log(`konsensu init provision ${args.action}`);
  console.log(`  config: ${configPath}`);

  // Dispatch to pulumi via child_process. Streaming stdout to console keeps
  // the user informed during long applies. We DO NOT pipe through the
  // Automation API in this task (kept as a future refinement); for now we
  // shell out, which keeps the surface simple and matches existing
  // konsensu CLI patterns (gh shellout).
  const infraDir = resolve(cwd, "infra");
  const pulumiCmd = args.action === "plan" ? "preview" : args.action;

  // Resolve secrets from env when --secrets-from=env (default for plan/destroy/status)
  const { readKonsensuConfigFile } = await import("./infra/lib/config-schema.ts");
  const cfg = readKonsensuConfigFile(configPath);
  const secrets =
    args.secretsFrom === "env"
      ? resolveSecretsFromEnv(
          cfg.provision.secrets.required,
          cfg.provision.secrets.optional,
          process.env,
        )
      : {};

  // Spawn pulumi
  const child = spawn("pulumi", [pulumiCmd, "--cwd", infraDir, "--yes"], {
    stdio: "inherit",
    env: {
      ...process.env,
      ...secrets,
      KONSENSU_CONFIG_PATH: configPath,
    },
  });

  await new Promise<void>((resolve, reject) => {
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`pulumi ${pulumiCmd} exited with code ${code}`));
    });
    child.on("error", reject);
  });

  console.log(`✓ konsensu init provision ${args.action} complete`);
}
```

- [ ] **Step 4: Manual sanity check — argv parsing only (no pulumi yet)**

```bash
bun konsensu-init.ts provision plan --config ./konsensu.config.toml 2>&1 | head -20
```

Expected: error about missing pulumi binary OR missing konsensu.config.toml (since no example file shipped yet). The dispatch path itself should print `konsensu init provision plan` and the config path. If that prints before the error, dispatch works.

- [ ] **Step 5: Commit**

```bash
git add konsensu-init.ts
git commit -m "feat(cli): konsensu init provision subcommand dispatch

Recognises 'provision <action>' as the first positional arg, parses
remaining argv via lib/provision.ts, and shells out to pulumi with
secrets injected from env. Dispatch precedes Phase 1 prompt logic so
the new subcommand never enters the interactive flow. Automation API
wiring is a future refinement; child_process matches existing CLI
patterns (gh shellout)."
```

---

## Task 9: Example `konsensu.config.toml` + secrets README

**Files:**
- Create: `konsensu.config.example.toml`
- Create: `infra/secrets/README.md`

- [ ] **Step 1: Write the example config**

Create `konsensu.config.example.toml`:

```toml
# konsensu.config.toml — declarative intent for konsensu init provision.
#
# Copy this file to konsensu.config.toml and edit values for your environment.
# Secret values are NEVER stored here; only secret NAMES are declared. Set the
# actual values via environment variables when running `konsensu init provision`.
#
# Spec: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §5.1

[provision]
provider = "oracle"            # "oracle" (v1); "hetzner" stub-only
region = "us-ashburn-1"        # Oracle Always Free region

[provision.vms.runner]
shape = "VM.Standard.A1.Flex"
ocpus = 2
memory_gb = 12
labels = ["self-hosted", "linux", "arm64", "konsensu", "runner"]
boot_image = "Canonical-Ubuntu-24.04-aarch64"  # human-readable hint; live OCID resolved at plan time

[provision.networking]
tailscale_required = true
ufw_default_deny = true
ssh_only_from_tailnet = true

[provision.secrets]
# Names only. Set values via env at apply time:
#   export TAILSCALE_AUTHKEY=tskey-...
#   export GH_RUNNER_TOKEN=...
#   export OPENROUTER_API_KEY=sk-or-...
#   konsensu init provision apply --secrets-from=env
required = ["TAILSCALE_AUTHKEY", "GH_RUNNER_TOKEN", "OPENROUTER_API_KEY"]
optional = ["ANTHROPIC_API_KEY"]  # enables claude-review GHA control on the runner

[provision.presets]
default = "kuroboto_zero_cost"        # free-only preset; every workflow run
paid_template = "cloud_paid_v1"       # paid OpenRouter; opt-in via workflow_dispatch
                                       # Cost guardrail: $5/mo cap on OpenRouter
                                       # account before paid preset is exercised.
```

- [ ] **Step 2: Write `infra/secrets/README.md`**

```markdown
# konsensu secrets — manifest convention

`konsensu.config.toml` declares secret **names**; secret **values** never live in version control. This file documents the required and optional secrets and how to set them.

## Required secrets (every provision)

| Name | Where to get it | Cost cap recommendation |
|---|---|---|
| `TAILSCALE_AUTHKEY` | `https://login.tailscale.com/admin/settings/keys` — generate a reusable auth-key | n/a (free tier) |
| `GH_RUNNER_TOKEN` | `https://github.com/orgs/jjg-projects/settings/actions/runners/new` — copy the `--token` value | n/a |
| `OPENROUTER_API_KEY` | `https://openrouter.ai/keys` — create a new key | **$5/month hard cap** in OpenRouter dashboard before the paid preset is ever used |

## Optional secrets

| Name | Effect when set | Cost cap recommendation |
|---|---|---|
| `ANTHROPIC_API_KEY` | Restores the `claude-review` GHA workflow (control group for konsensu's empirical-validity story; STATE.md Open Gap #13). | Workspace spending limit in `console.anthropic.com` — recommended $5/month while shipping the migration |

## Setting secrets at apply time

```bash
export TAILSCALE_AUTHKEY=tskey-...
export GH_RUNNER_TOKEN=...
export OPENROUTER_API_KEY=sk-or-...
export ANTHROPIC_API_KEY=sk-ant-...   # optional
konsensu init provision apply --secrets-from=env
```

Or run `apply` without `--secrets-from=env` for interactive prompts (default).

## Cost guardrails

The paid preset template (`cloud_paid_v1`) is installed on VM1 at cloud-init time but never exercised unless a workflow explicitly selects it via `workflow_dispatch` or `--preset=cloud_paid_v1`. Even so, set the OpenRouter credit cap **before** first apply — that is the only hard stop against accidental paid usage.
```

- [ ] **Step 3: Commit**

```bash
git add konsensu.config.example.toml infra/secrets/README.md
git commit -m "docs(infra): example konsensu.config.toml + secrets manifest

Example covers oracle provider, single runner VM, default + paid preset
templates. README documents required/optional secrets, where to get
each, and the $5/month OpenRouter + $5/month Anthropic Console cost
caps that must be set BEFORE the paid preset is ever exercised."
```

---

## Task 10: Workflow YAML examples (default free preset + paid-comparison)

**Files:**
- Create: `infra/workflows-examples/default-review.yml`
- Create: `infra/workflows-examples/paid-comparison.yml`
- Create: `infra/workflows-examples/README.md`

- [ ] **Step 1: Write the default workflow example**

Create `infra/workflows-examples/default-review.yml`:

```yaml
# konsensu default review workflow — runs free preset on every PR.
# Copy to .github/workflows/konsensu-review.yml and adjust as needed.

name: konsensu review (free preset)

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]

permissions:
  contents: read
  pull-requests: write

jobs:
  review:
    runs-on: [self-hosted, linux, arm64, konsensu, runner]
    timeout-minutes: 30

    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Run konsensu review (free preset)
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: |
          bun consensus-review.ts diff.patch \
            --preset=kuroboto_zero_cost \
            --pr ${{ github.event.pull_request.number }} \
            --review-only
```

- [ ] **Step 2: Write the paid-comparison workflow example**

Create `infra/workflows-examples/paid-comparison.yml`:

```yaml
# konsensu paid-preset comparison — manual workflow_dispatch only.
# Use sparingly; this exercises paid OpenRouter models.

name: konsensu review (paid comparison)

on:
  workflow_dispatch:
    inputs:
      pr_number:
        description: "PR number to review"
        required: true
        type: number

permissions:
  contents: read
  pull-requests: write

jobs:
  paid-review:
    runs-on: [self-hosted, linux, arm64, konsensu, runner]
    timeout-minutes: 60

    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Verify OpenRouter credit cap is set
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
        run: |
          # Soft guard: print account balance before running.
          # Hard guard lives in the OpenRouter dashboard credit cap.
          curl -sS https://openrouter.ai/api/v1/credits \
            -H "Authorization: Bearer $OPENROUTER_API_KEY"

      - name: Run konsensu review (paid preset)
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: |
          bun consensus-review.ts diff.patch \
            --preset=cloud_paid_v1 \
            --pr ${{ inputs.pr_number }} \
            --review-only
```

- [ ] **Step 3: Write the README for the workflow examples**

Create `infra/workflows-examples/README.md`:

```markdown
# konsensu workflow examples

These workflows are example YAML files for konsensu's GitHub Actions integration. They live under `infra/workflows-examples/` rather than `.github/workflows/` so they ship with the repo as templates without auto-running.

Copy to `.github/workflows/` and rename to activate.

## `default-review.yml`

- Triggers on every PR open/sync/reopen/ready_for_review.
- Uses the free preset (`kuroboto_zero_cost`).
- `$0` marginal cost per run.
- Targets the self-hosted Oracle ARM runner via labels.

## `paid-comparison.yml`

- Manual `workflow_dispatch` only.
- Uses the paid preset (`cloud_paid_v1`).
- Costs real money — set the OpenRouter credit cap BEFORE first use.
- Intended for: high-stakes review, Verdict V2 default-flip replication, future fine-tuned arbiter baseline comparisons.

## Required GH secrets

| Secret | Required for | Cost cap |
|---|---|---|
| `OPENROUTER_API_KEY` | both workflows | $5/mo in OpenRouter dashboard |
| `ANTHROPIC_API_KEY` | both workflows; enables claude-review GHA control | $5/mo in Anthropic Console |
```

- [ ] **Step 4: Commit**

```bash
git add infra/workflows-examples/
git commit -m "docs(infra): workflow YAML examples — default free + paid comparison

Two example workflows shipped under infra/workflows-examples/ rather than
.github/workflows/ so they don't auto-run from the konsensu repo itself.
Adopters copy them into their own .github/workflows/. Paid workflow is
manual-only with an in-job credit balance probe; the real guardrail is
the OpenRouter dashboard credit cap."
```

---

## Task 11: Full infra test pass + tsc + smoke-test the dispatch

**Files:**
- None — verification only.

- [ ] **Step 1: Run all konsensu repo tests**

```bash
bun test 2>&1 | tail -5
```

Expected: ~493+ pass / 0 fail (483 from existing repo + ~10 new from infra/ via the konsensu repo's bun test discovery; if infra/ is excluded by `bunfig.toml`, run `cd infra && bun test` separately).

Note: confirm whether root `bun test` picks up `infra/`. If not, add to `package.json` or run both:

```bash
bun test && cd infra && bun test
```

- [ ] **Step 2: Type-check both root and infra**

```bash
bun run type-check
cd infra && node_modules/.bin/tsc --noEmit
```

Expected: both exit 0.

- [ ] **Step 3: Dispatch smoke (no pulumi binary required)**

```bash
bun konsensu-init.ts provision plan --config ./konsensu.config.example.toml --secrets-from=env 2>&1 | head -10
```

Expected: prints `konsensu init provision plan` and config path, then errors on missing `pulumi` binary or missing required secret env vars. The dispatch itself should run.

- [ ] **Step 4: Commit (only if anything changed; usually a no-op verification task)**

If everything passes without changes, no commit needed. If you had to fix anything (e.g., a `bunfig.toml` update to include `infra/`), commit that fix.

---

## Task 12: First real provision (manual gate)

**Files:**
- None — operational task.
- This task is the human-in-the-loop validation that all prior tasks integrate. **Not run by autonomous agents**.

- [ ] **Step 1: Verify Oracle Cloud account ready**

Confirm:
- Oracle Cloud account exists in `us-ashburn-1` (or chosen Always Free region).
- Default compartment + VCN + public subnet exist (provision them via Oracle Console if not — they are also free tier).
- An SSH public key is available locally.

Print the relevant OCIDs for use in env:

```bash
oci iam compartment list --query 'data[?name==`root`].id | [0]'
oci network subnet list --compartment-id <compartment-ocid> --query 'data[0].id'
```

- [ ] **Step 2: Install Pulumi CLI**

```bash
curl -fsSL https://get.pulumi.com | sh
pulumi version
```

Expected: prints `v3.x.x`.

- [ ] **Step 3: Initialise the Pulumi stack (local file backend)**

```bash
cd infra
pulumi login --local
pulumi stack init dev
```

Expected: stack created at `.pulumi/stacks/dev.json`.

- [ ] **Step 4: Set Pulumi config**

```bash
pulumi config set oci:region us-ashburn-1
```

- [ ] **Step 5: Prepare secrets + env**

```bash
cp ../konsensu.config.example.toml ../konsensu.config.toml
# Edit konsensu.config.toml if needed (e.g., labels)

export OCI_COMPARTMENT_ID=ocid1.compartment.oc1..your_real_one
export OCI_SUBNET_ID=ocid1.subnet.oc1..your_real_one
export SSH_PUBLIC_KEY="$(cat ~/.ssh/id_ed25519.pub)"
export TAILSCALE_AUTHKEY=tskey-real
export GH_RUNNER_TOKEN=real-runner-token
export OPENROUTER_API_KEY=sk-or-real
export ANTHROPIC_API_KEY=sk-ant-real  # optional
```

- [ ] **Step 6: Run `plan` (dry-run)**

From repo root:

```bash
bun konsensu-init.ts provision plan --secrets-from=env
```

Expected: Pulumi shows a planned diff with one `oci.core.Instance` resource. No resources are created yet.

- [ ] **Step 7: Run `apply`**

```bash
bun konsensu-init.ts provision apply --secrets-from=env
```

Expected: Pulumi creates the VM (takes 2-5 minutes). On completion, the stack output shows the public IP.

- [ ] **Step 8: Verify the runner registered**

In a separate shell:

```bash
gh api orgs/jjg-projects/actions/runners --jq '.runners[] | {name, status, busy, labels: [.labels[].name]}'
```

Expected: `jjg-runner-arm-1` appears with `status: "online"` once cloud-init finishes (5-10 min after apply).

- [ ] **Step 9: Re-push PR #69 to confirm runner picks up jobs**

```bash
git -C ../konsensu push origin feat/deliberator-per-round --force-with-lease
gh pr view 69 --json statusCheckRollup --jq '.statusCheckRollup'
```

Expected: `test` check transitions from QUEUED → IN_PROGRESS within ~30s (jjg-runner-arm-1 picks it up). Eventually SUCCESS.

- [ ] **Step 10: Document the live provision**

Append to `docs/STATE.md` under §Operational artifacts a new entry for 2026-05-XX (the actual provision day) documenting the live VM (without exposing IPs/secrets):

```markdown
### 2026-05-XX (first cloud-runner provision — Phase 2.0.7 ship)

- `infra/Pulumi.dev.yaml` — Pulumi state on local file backend (gitignored).
- `jjg-runner-arm-1` Oracle ARM VM provisioned in `us-ashburn-1`, registered to `jjg-projects` actions runner pool with labels `["self-hosted","linux","arm64","konsensu","runner"]`.
- Verified PR #69 `test` check picked up by the new runner and completed: <paste literal output from bun test or the GHA log here>.
- JJ_DESK runner remains registered for a 7-day overlap window (Phase 2.0.8 decommission deferred to follow-up plan).
- Both preset templates (`kuroboto_zero_cost` + `cloud_paid_v1`) installed under `/etc/konsensu/presets/` on the runner.
```

Commit (on feat/deliberator-per-round or a fresh ops branch):

```bash
git add docs/STATE.md
git commit -m "docs(state): record 2026-05-XX first cloud-runner provision

Phase 2.0.7 of cloud-runner-provisioning-design.md shipped — jjg-runner-arm-1
online in jjg-projects pool. PR #69 test check picked up by the new runner."
```

---

## Phases deferred to follow-up plan

The spec §8 lists 2.0.8-2.0.13 as the next set after first-provision lands. These are NOT covered in this plan:

- **2.0.8** Decommission JJ_DESK from org runner list (once VM1 stable for ~1 week).
- **2.0.9** Extend `oracle.ts` for VM2 (dev box).
- **2.0.10** `cloud-init/devbox-vm.user-data.yml.tmpl` — Claude Code + Remote Control wiring.
- **2.0.11** First real dev-box provision; SSH via Tailscale + run `claude /login` manually.
- **2.0.12** `status` + `destroy` actions in `konsensu init provision`.
- **2.0.13** STATE.md update marking Open Gap #4 resolved; ADR amendment if Phase 2.0.7 surfaces new architecture decisions.

Generate a follow-up plan via `superpowers:writing-plans` once Task 12 of this plan ships.

---

## Self-review checklist (run after writing)

Performed as part of writing this plan:

**1. Spec coverage:**
- §3.1 auth matrix → Tasks 3 (cloud-init writes both preset names), 7 (secrets resolved from env), 9 (example config declares all required + optional secret names). ✓
- §3.2 free→paid preset flipping → Task 3 (both preset names in cloud-init), Task 10 (paid-comparison.yml workflow), Task 9 (cost guardrail documented). ✓
- §3.3 security posture → Task 3 (ufw, fail2ban, unattended-upgrades in cloud-init), Task 12 (Tailscale verified via real provision). VM2-specific hardening (chmod 600 OAuth tokens) deferred to follow-up plan with dev-box VM2. ✓
- §4.1 actions plan/apply/destroy/status → Tasks 7 + 8 implement plan/apply. destroy/status deferred to Task 2.0.12 (follow-up). ⚠️ Documented as deferred.
- §4.2 flags → Task 7 covers --config, --provider, --vm-count, --secrets-from, --yes. --interactive deferred (default behaviour when --secrets-from=interactive). --rollback-on-error deferred to follow-up. ⚠️ Documented in spec §11 already as informal "to be confirmed at implementation".
- §5.1 schema → Task 2 zod schema + Task 9 example. ✓
- §6 bootstrap flow → Tasks 1-12 implement happy path (preflight via Task 11 step 3, schema validation Task 2, secret resolution Task 7, Pulumi shellout Task 8, post-apply summary Task 12 step 10). ✓
- §9 TDD → Every code task starts with a failing test. ✓
- §10 observability — telemetry.jsonl + pulumi-events.jsonl + cloud-init-render.yml — NOT covered in this plan; deferred to follow-up (these are operational evidence emission, low priority before first-provision works). ⚠️ Documented gap.

**2. Placeholder scan:** No "TBD", "TODO", or "implement later" in step bodies. Code blocks contain real code. ✓

**3. Type consistency:** `ProvisionArgs` shape consistent between Task 7 (definition) and Task 8 (consumer). `RunnerCloudInitVars` consistent between Task 3 (definition) and Task 6 (caller). `OracleRunnerOpts` updated in Task 5 (added `availabilityDomain`) and Task 6 updated to pass it. ✓

**4. Spec gaps closed during self-review:**
- Added explicit deferral notes for §10 observability, §4.1 destroy/status, §4.2 --rollback-on-error to Phase 2.0.12+ follow-up plan above. No code changes needed in this plan as a result.

---

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-14-cloud-runner-provisioning.md`. Two execution options:

1. **Subagent-Driven (recommended)** — fresh subagent per task with review between tasks. Better isolation, faster iteration.
2. **Inline Execution** — execute tasks in this session via `superpowers:executing-plans`, batch with checkpoints.

Decision pending user.
