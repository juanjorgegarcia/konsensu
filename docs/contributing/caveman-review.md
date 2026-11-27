# Caveman Review

Every PR opened against konsensu gets two automatic LLM reviews:

1. **`claude-code-review`** — deep, ADR-aware, narrative reviewer. Focuses
   on architectural coherence, spec adherence, silent-failure patterns.
2. **`caveman-review`** — terse, severity-tagged triage reviewer. Focuses
   on surfacing problems fast with zero diplomatic padding.

This doc covers (2). For (1), read the workflow file directly.

## Tone and format

The caveman reviewer is intentionally blunt. The output contract:

- One line per finding.
- Format: `path:line: <emoji> <severity>: <problem>. <fix>.`
- Severities:
  - 🔴 **P0** — bug, security issue, or behavior regression.
  - 🟡 **P1** — correctness or performance risk.
  - 🔵 **P2** — code smell or nit worth a quick fix.
- No praise. No "looks good overall." No scope creep into things the diff
  doesn't touch. Pure-formatting nits skipped.
- If nothing meaningful to flag: a single line — `🪨 Clean. No findings.`

The reviewer always posts as a top-level PR comment prefixed with
`🪨 Caveman review (auto, <UTC ISO timestamp>)` so it's easy to scan PR
history and distinguish automated vs human comments.

## Why two reviewers

Multi-lineage instinct from Spec R H1: cross-vendor / cross-style review
surfaces ~444% more unique P0/P1 findings than a single voice at $0
marginal cost (since both use the Claude subscription, not metered API).
Same logic applies within a single vendor when the prompt persona differs
enough — narrative ADR reviewer and triage caveman reviewer catch
different things.

## How to opt out

Per-PR skip:

- Mark the PR as **draft** — both auto-reviewers skip drafts.
- Prefix the PR title with `[skip-caveman]` — only caveman-review skips.
  (`[skip-review]` skips claude-code-review.)

Repo-wide disable: delete `.github/workflows/caveman-review.yml`. Nothing
else depends on it.

## Cost

Runs on the `CLAUDE_CODE_OAUTH_TOKEN` subscription path, same as the other
Claude action workflows. No metered API spend per ADR 002.

## Reference

- Workflow: [`.github/workflows/caveman-review.yml`](../../.github/workflows/caveman-review.yml)
- Sibling reviewer: [`.github/workflows/claude-code-review.yml`](../../.github/workflows/claude-code-review.yml)
- Caveman skill provenance: external Claude Code plugin (`caveman:cavecrew-reviewer` agent).
