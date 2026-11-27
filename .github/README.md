# GitHub configuration

## Workflows

- [`workflows/claude.yml`](workflows/claude.yml) — interactive Claude Code via
  `@claude` mentions on issues, PR comments, and PR reviews.
- [`workflows/claude-code-review.yml`](workflows/claude-code-review.yml) —
  auto-review on every PR (skip via draft status or `[skip-review]` title prefix).
  Reviews against the 8 ADRs + journey doc + research synthesis.

Both workflows depend on a `CLAUDE_CODE_OAUTH_TOKEN` repo secret.

## One-time setup

In a local Claude Code session inside this repo, run:

```
/install-github-app
```

This:
1. Installs the Anthropic GitHub App on the repo (browser prompt).
2. Sets the `CLAUDE_CODE_OAUTH_TOKEN` secret automatically.
3. Optionally drops in workflow files (we already have ours, so decline that
   step or keep them — `/install-github-app` won't overwrite without prompt).

Verify after install:

```bash
gh secret list --repo juanjorgegarcia/konsensu | grep CLAUDE_CODE_OAUTH_TOKEN
gh workflow list --repo juanjorgegarcia/konsensu
```

## Test the auto-review

After install, open a draft PR (any small docs tweak), mark it ready for
review, and watch the `Claude Code Review` workflow run. Expect a top-level PR
comment + inline comments + a one-line verdict (`LGTM` / `comments` /
`request changes`).

To skip auto-review on a specific PR:
- Keep the PR in draft state, OR
- Prefix the PR title with `[skip-review]`.

## Test the interactive bot

After install, comment `@claude what does ADR 005 say about loop bounds?` on
any issue or PR. The `Claude Code` workflow should run within ~30s and reply.

## Cost note

Both workflows use OAuth subscription minutes (Claude Pro / Max), not API
credits, when authenticated via `claude_code_oauth_token`. GitHub Actions
minutes still apply per the repo's GitHub plan; on a private repo this counts
against your monthly free minutes (2000 minutes/month on Free plan as of 2026).

## Troubleshooting

- **Workflow doesn't trigger**: check the `if:` clause in `claude.yml` — only
  comments containing literal `@claude` fire the bot. The auto-review only
  fires on non-draft, non-`[skip-review]` PRs.
- **Auth failure**: re-run `/install-github-app` to refresh the OAuth token.
  Tokens rotate when you log out of Claude Code.
- **No inline comments**: ensure the workflow has `pull-requests: write`
  permission and that branch protection rules don't block bot comments.
