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
