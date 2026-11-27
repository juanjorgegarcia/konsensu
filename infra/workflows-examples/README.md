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
