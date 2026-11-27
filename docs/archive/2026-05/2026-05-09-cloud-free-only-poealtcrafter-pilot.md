# Cloud-free-only PoeAltCrafter pilot — research doc skeleton

> **Date:** 2026-05-09
> **Status:** SKELETON — populated after first scheduled / manual workflow run
> **Workflow:** [`.github/workflows/poealtcrafter-cloud-free.yml`](../../.github/workflows/poealtcrafter-cloud-free.yml)
> **Preset:** [`config/presets/cloud_free_only.json`](../../config/presets/cloud_free_only.json)

## Hypothesis

> **Framing per ADR 011 — descriptive only, not validation.** This pilot is
> not a comparison against a paid baseline; it is an operational dogfood of
> the `cloud_free_only` preset on real cross-repo PRs. Findings reported here
> are observations of free-tier behavior on a real workload, not benchmark
> claims.

Descriptive question: **does konsensu's `cloud_free_only` preset, running on
github-hosted GitHub Actions runners against open PoeAltCrafter PRs, produce
parseable findings across at least the quorum minimum (3 distinct lineages,
4 findings) without local CLI/runtime dependencies?**

If yes, the cloud-free CI path is operationally viable for solo-dev and
external-contributor adoption (no Ollama, no OAuth CLI installs, no
self-hosted runner).

## Preset

Source-of-truth: [`config/presets/cloud_free_only.json`](../../config/presets/cloud_free_only.json).

| Provider alias                  | OpenRouter model id                       | Region role           |
|---------------------------------|-------------------------------------------|-----------------------|
| `openrouter:free_general`       | `google/gemma-4-31b-it:free`              | western_generalist    |
| `openrouter:free_gpt_oss_120b`  | `openai/gpt-oss-120b:free`                | western_large         |
| `openrouter:free_llama_70b`     | `meta-llama/llama-3.3-70b-instruct:free`  | western_instruct      |
| `openrouter:free_minimax`       | `minimax/minimax-m2.5:free`               | eastern_startup       |
| `openrouter:free_glm`           | `z-ai/glm-4.5-air:free`                   | eastern_zhipu         |
| `openrouter:free_ring`          | `inclusionai/ring-2.6-1t:free`            | eastern_inclusionai   |
| `openrouter:free_baidu`         | `baidu/cobuddy:free`                      | eastern_bigsearch     |

7 distinct lineages, 4 western + 3 eastern. Quorum bar:
`quorum_min_count=4`, `quorum_min_lineages=3`. Cost: $0 marginal (OpenRouter
free tier; subject to per-key daily quota).

## Methodology

- **Trigger surface:** github-hosted `ubuntu-latest` runner via GitHub Actions
  workflow `.github/workflows/poealtcrafter-cloud-free.yml`. Cron every 6h
  plus `workflow_dispatch` for manual single-PR runs.
- **Inputs:** open PRs in `juanjorgegarcia/PoeAltCrafter` at trigger time,
  capped at 5 PRs per run.
- **Dispatch:** for each PR, `gh pr diff <n> -R juanjorgegarcia/PoeAltCrafter`
  → save to `runs/diffs/`, then `bun consensus-review.ts <diff> --review-only
  --pr-url <url>` with a 1800s `timeout` ceiling.
- **Auth surface (the whole point of this pilot):** only two secrets
  - `OPENROUTER_API_KEY` for the dispatcher
  - `POEALTCRAFTER_PAT` (fine-grained PAT, `contents: read` +
    `pull-requests: write` on the target repo) for cross-repo `gh` calls
  - **No** `CLAUDE_CODE_OAUTH_TOKEN`, **no** Ollama install, **no**
    self-hosted runner registration.
- **Structural-quorum override (per ADR 020).** The `cloud_free_only` preset
  has no `anthropic` lineage provider — Claude is not free on OpenRouter.
  The default `DEFAULT_STRUCTURAL_QUORUM` in `lib/structural-quorum.ts:13-16`
  requires `["anthropic", "openai", "google"]`, which would deadlock every
  dispatch in this pilot at `consensus-review.ts:281` (`process.exit(1)`)
  with the workflow logging only a `WARN: bun exited with code 1` per PR
  while no sticky comments post and no review output appears. To prevent
  this silent-failure mode (the worst-case category konsensu's
  diagnostics-as-IP discipline targets), the repo ships
  `.konsensu/structural-quorum.json` overriding `required_lineages` to
  `["openai", "google"]` while keeping `eastern_min_count: 1`. Caveat: the
  override is repo-level and weakens quorum for `zero_cost`/`max` presets
  when those are run from the same checkout; the long-term fix is a
  per-preset quorum field in the preset schema (deferred follow-up). The
  workflow does **not** use `--skip-preflight`; per ADR 020 §Negative,
  > "`--skip-preflight` is a footgun in production. It exists for diagnostic
  > runs and must not be used in automated CI workflows."
- **Telemetry:** `runs/` is uploaded as a workflow artifact on `always()`
  (per ADR 018 diagnostics-as-IP). Per-provider raw output, channel scan
  bytes, and finding JSONL are inspectable post-run.

## Results

> TODO — populate after first scheduled or manual workflow run.
>
> Schema for the table once populated:
>
> | Run id | PR # | Wall time | Providers responded | Findings (raw → deduped) | Quorum met? | Notes |
> |--------|------|-----------|---------------------|--------------------------|-------------|-------|
>
> Also note for each PR run: which lineages 429-rate-limited, which produced
> zero findings (and which silent-failure category per `project_silent_failure_mechanisms.md`),
> and how many findings cross-vendor-converged (≥2 lineages — trust signal
> per `project_session_2026_05_09_summary.md`).

## Notes & limitations

- **Free-tier latency variance:** documented in `lib/dispatch-openrouter.ts`
  comment — burst load on free tier returns 429 frequently. The parallel
  dispatcher (`lib/parallel-dispatch.ts`) handles per-provider retry/quorum;
  the workflow's 1800s `timeout` is the outer bound.
- **No paid baseline in this pilot.** This run cannot answer "did
  cloud_free_only catch what `zero_cost`/`max` would have caught" — it can
  only answer "did cloud_free_only run end-to-end on a github-hosted runner
  with parseable output." A paired comparison would require a separate
  workflow run (or the same workflow with a paid-preset variant) and is
  out of scope for this pilot.
- **ADR 011 framing — quoted literally:**
  > "There is one observational use of self-PRs that is not (B): measuring
  > *disagreement* between vendors on konsensu code (e.g., "P0 finding
  > flagged only by Eastern lineages") is a descriptive observation, not an
  > accuracy claim. This is permitted but must be framed and labeled as
  > observational, not as validation. Reserved for nuance; default to
  > forbidding self-data in published numbers."
  >
  > — `docs/adr/011-self-validation-prohibition-operational-dogfood-not-validation.md`
  >
  > Note: PoeAltCrafter is not a self-PR (it is a different repo by the same
  > author), but the spirit of ADR 011 still applies — single-author labeling
  > bias is present, and any numbers from this run are operational, not
  > validation.
- **Generation step is a temporary shim.** The workflow generates
  `~/.claude-octopus/config/lineages.json` on the runner from
  `config/presets/cloud_free_only.json` because `lib/preset-resolver.ts`
  hardcodes the `~/.claude-octopus/config/` path. Future work: have konsensu
  accept `--preset-config <path>` so the in-repo preset is consumed
  directly without filesystem munging.

## Follow-up

- **Paid baseline.** Add a sibling workflow `poealtcrafter-cloud-paid.yml`
  using the `max` preset (per ADR 002 / 007 — paid is opt-in for
  high-stakes review). Compare yields side-by-side on the same PR set;
  difference is the cloud-free-only delta.
- **Konsensu init marketplace UX.** Tie back to the broader
  `2026-05-09-self-hosted-runner-init-design.md` (when it lands on
  `origin/main`) — the full `konsensu init` flow should generate this
  workflow as one of its templated outputs for new adopters who pick the
  "no local hardware" path.
- **`--preset-config` flag.** Drop the in-workflow `jq` shim once konsensu
  reads in-repo preset paths directly. Reduces blast radius of any future
  lineages.json schema change.
- **Per-preset quorum field.** The `.konsensu/structural-quorum.json`
  override is repo-level and weakens quorum for *all* presets run from this
  checkout. Long-term cleanup: move `required_lineages` and
  `eastern_min_count` into the preset schema itself so each preset declares
  its own quorum policy, eliminating the cross-preset bleed. Deferred from
  PR #37 to keep this fix focused.
- **ADR 007 update.** ADR 007 (free-first defaults) describes
  `zero_cost`/`max` only and predates the `cloud_free_only` preset shape.
  An editorial update or a new ADR is needed to document the third preset
  shape and its CI-only auth surface. Deferred from PR #37.