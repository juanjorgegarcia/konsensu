import { describe, expect, test, beforeAll } from "bun:test";
import { parse as parseYaml } from "yaml";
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

  test("throws when a template variable is missing from vars", () => {
    // Build a deliberately incomplete vars object by deleting one field.
    // We bypass TS strictness via `unknown` cast — the goal is to exercise
    // the runtime guard, not the compile-time check.
    const incomplete = { ...BASELINE_VARS, hostname: undefined } as unknown as RunnerCloudInitVars;
    expect(() => renderCloudInit("runner", incomplete)).toThrow(
      /cloud-init template variable not provided/,
    );
  });
});

// ── Integration: render → valid YAML (PR #70 coverage gap) ───────────────────
// Existing unit tests verify variable substitution only.  These tests render
// the full template with realistic fixtures and assert structural validity.

const INTEGRATION_VARS: RunnerCloudInitVars = {
  hostname: "konsensu-runner-arm-1",
  tailscale_authkey_placeholder: "${TAILSCALE_AUTHKEY}",
  gh_runner_url: "https://github.com/jjg-projects",
  gh_runner_token_placeholder: "${GH_RUNNER_TOKEN}",
  gh_runner_labels: ["self-hosted", "linux", "arm64", "konsensu", "runner"],
  gh_runner_version: "2.317.0",
  preset_default: "kuroboto_zero_cost",
  preset_paid_template: "cloud_paid_v1",
};

describe("renderCloudInit — integration: render → valid YAML", () => {
  let integrationRendered: string;
  let integrationParsed: Record<string, unknown>;

  beforeAll(() => {
    integrationRendered = renderCloudInit("runner", INTEGRATION_VARS);
    integrationParsed = parseYaml(integrationRendered) as Record<string, unknown>;
  });

  test("(a) output starts with #cloud-config header and parses as valid YAML", () => {
    expect(integrationRendered.startsWith("#cloud-config")).toBe(true);
    expect(() => parseYaml(integrationRendered)).not.toThrow();
    expect(typeof integrationParsed).toBe("object");
    expect(integrationParsed).not.toBeNull();
  });

  test("(b) top-level keys present: users, runcmd, package_update, packages, write_files", () => {
    expect(integrationParsed).toHaveProperty("users");
    expect(integrationParsed).toHaveProperty("runcmd");
    expect(integrationParsed).toHaveProperty("package_update");
    expect(integrationParsed).toHaveProperty("packages");
    expect(integrationParsed).toHaveProperty("write_files");
  });

  test("(c) no {{...}} template placeholders remain in rendered output", () => {
    expect(integrationRendered).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/);
  });

  test("(d1) cost-guardrail: free preset kuroboto_zero_cost written to /etc/konsensu/presets/default", () => {
    // spec §3.2: free-only default keeps $0 marginal cost (ADR 002 + 007).
    // Block scalar `|` appends a trailing newline — trim before exact match.
    const writeFiles = integrationParsed["write_files"] as Array<{ path: string; content: string }>;
    expect(Array.isArray(writeFiles)).toBe(true);
    const defaultPreset = writeFiles.find((f) => f.path === "/etc/konsensu/presets/default");
    expect(defaultPreset).toBeDefined();
    expect(defaultPreset!.content.trim()).toBe("kuroboto_zero_cost");
  });

  test("(d2) cost-guardrail: paid preset cloud_paid_v1 written to /etc/konsensu/presets/paid_template", () => {
    const writeFiles = integrationParsed["write_files"] as Array<{ path: string; content: string }>;
    const paidPreset = writeFiles.find((f) => f.path === "/etc/konsensu/presets/paid_template");
    expect(paidPreset).toBeDefined();
    expect(paidPreset!.content.trim()).toBe("cloud_paid_v1");
  });

  test("(d3) security hardening: ufw default-deny inbound + Tailscale-only SSH in runcmd", () => {
    // spec §3.3: ufw default-deny inbound, allow SSH from tailnet only.
    const runcmdStr = JSON.stringify(integrationParsed["runcmd"]);
    expect(runcmdStr).toContain("ufw default deny incoming");
    expect(runcmdStr).toContain("ufw allow in on tailscale0 to any port 22 proto tcp");
  });

  test("(d4) runcmd uses `runuser -u <user> --` not `sudo -u` for user switches", () => {
    // Hetzner Ubuntu cloud images ship with root marked "password must be
    // changed" (chage -d 0 root). PAM rejects `sudo` from any caller with
    // that flag — including root in cloud-init runcmd. `sudo -u konsensu`
    // therefore fails with "Account or password is expired" before the
    // NOPASSWD rule for konsensu is even consulted, and downstream commands
    // (config.sh, svc.sh) never execute. `runuser -u <user> --` is the
    // correct primitive in init-context: it does a plain setuid without the
    // PAM account stack. Incident: runner provisioning failure 2026-05-16.
    const runcmd = integrationParsed["runcmd"] as unknown[];
    const offenders: string[] = [];
    for (const item of runcmd) {
      if (typeof item === "string" && /\bsudo\s+-u\b/.test(item)) {
        const firstLine = item.split("\n").find((l) => /\bsudo\s+-u\b/.test(l)) ?? item;
        offenders.push(firstLine.trim().slice(0, 100));
      }
    }
    expect(offenders).toEqual([]);
  });

  test("packages list includes required security packages", () => {
    const packages = integrationParsed["packages"] as string[];
    expect(packages).toContain("ufw");
    expect(packages).toContain("fail2ban");
    expect(packages).toContain("unattended-upgrades");
  });

  test("gh_runner_labels CSV substituted correctly in runcmd --labels flag", () => {
    const runcmdStr = JSON.stringify(integrationParsed["runcmd"]);
    expect(runcmdStr).toContain("--labels self-hosted,linux,arm64,konsensu,runner");
  });

  test("runner install block is a multi-line string (YAML literal block scalar preserved)", () => {
    const runcmd = integrationParsed["runcmd"] as unknown[];
    const runnerInstall = runcmd.find(
      (c) => typeof c === "string" && (c as string).includes("actions-runner"),
    );
    expect(typeof runnerInstall).toBe("string");
    expect(runnerInstall as string).toContain("./config.sh");
    expect(runnerInstall as string).toContain("./svc.sh install");
  });

  // ── Impl Plan PR 4: LLM CLI installs (regression guard) ────────────────────
  // Spec: docs/specs/2026-05-14-runner-host-platform-design.md §3 / impl plan
  // §3 Task 3 lines 499-503. These five CLIs unblock Module A (review loop)
  // and Module C (probes). Auth is post-provision interactive — cloud-init
  // installs binaries only, NEVER bakes API keys. Explicit string-presence
  // checks (not regex) per simplest-possible regression guard.
  test("(llm1) claude-code CLI install line present in runcmd", () => {
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    expect(out).toContain("bun install -g @anthropic-ai/claude-code");
  });

  test("(llm2) codex CLI install line present in runcmd", () => {
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    expect(out).toContain("bun install -g @openai/codex");
  });

  test("(llm3) gemini-cli install line present in runcmd", () => {
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    expect(out).toContain("bun install -g @google/gemini-cli");
  });

  test("(llm4) opencode install line present in runcmd", () => {
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    expect(out).toContain("bun install -g opencode-ai");
  });

  test("(llm5) ollama install script invoked in runcmd", () => {
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    expect(out).toContain("ollama.com/install.sh");
  });

  test("(llm6) ollama service is disabled by default (Module F prepared but off)", () => {
    // Spec §3 Module F: binary installed, systemd unit disabled. Dispatchers
    // reach user's dev box over Tailscale, so the VM-local daemon stays off.
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    expect(out).toMatch(/systemctl\s+disable\s+ollama/);
  });

  test("(llm7) LLM CLI installs use runuser -u konsensu (not sudo -u) per d4", () => {
    // Re-enforces d4 at the line level: the five new install steps run as the
    // konsensu user via `runuser -u konsensu --`. If a future edit drops back
    // to `sudo -u konsensu ...` the line will be flagged here AND by d4 above.
    const out = renderCloudInit("runner", INTEGRATION_VARS);
    const claudeLine = out.split("\n").find((l) => l.includes("@anthropic-ai/claude-code"));
    expect(claudeLine).toBeDefined();
    expect(claudeLine).toContain("runuser -u konsensu --");
  });
});
