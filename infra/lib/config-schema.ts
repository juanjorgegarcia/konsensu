/**
 * konsensu.config.toml schema and parser.
 *
 * Schema source: docs/specs/2026-05-14-cloud-runner-provisioning-design.md §5.1.
 * Validates declarative intent; secrets are NEVER stored in TOML (names only).
 */

import * as TOML from "@iarna/toml";
import { z } from "zod";
import { readFileSync } from "node:fs";

export class KonsensuConfigError extends Error {
  // Declared as a regular field (not a constructor parameter property) because
  // Pulumi's Node.js TS runtime uses strip-only mode (Node ≥22.6) which doesn't
  // support parameter properties — the syntax `constructor(public readonly x)`
  // looks like a type annotation to the stripper but is actually load-bearing
  // JS (declares + assigns the field). Move the declaration out, assign in body.
  public readonly zodIssues?: z.ZodIssue[];

  constructor(message: string, zodIssues?: z.ZodIssue[]) {
    super(message);
    this.name = "KonsensuConfigError";
    this.zodIssues = zodIssues;
  }
}

const SUPPORTED_PROVIDERS = ["oracle", "hetzner"] as const;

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
      // Pulumi-managed VCN/Subnet (created by createOracleNetwork). Both CIDRs
      // must be RFC1918 and the subnet CIDR must be inside the VCN CIDR; OCI
      // rejects invalid combinations at apply time.
      vcn_cidr: z.string().min(1).default("10.0.0.0/16"),
      subnet_cidr: z.string().min(1).default("10.0.0.0/24"),
    }),
    secrets: z.object({
      required: z.array(z.string().min(1)),
      optional: z.array(z.string().min(1)).default([]),
    }),
    presets: z.object({
      default: z.string().min(1),
      paid_template: z.string().min(1),
    }),
    /**
     * Hetzner-specific configuration. Optional at parse time so existing oracle
     * configs aren't broken; runProvisioning checks presence when provider="hetzner".
     */
    hetzner: z
      .object({
        location: z.string().min(1), // "fsn1", "nbg1", "hel1", "ash", "hil"
        server_type: z.string().min(1), // "cax21" (ARM 4 vCPU/8 GB), "cax11" (ARM 2 vCPU/4 GB), "cpx11" (x86)
        image: z.string().min(1), // "ubuntu-24.04"
      })
      .optional(),
  }),
});

export type KonsensuConfig = z.infer<typeof KonsensuConfigSchema>;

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
