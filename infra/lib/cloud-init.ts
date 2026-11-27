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
    const value = vars[key];
    if (value === undefined) {
      throw new Error(`cloud-init template variable not provided: ${key}`);
    }
    return value;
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
