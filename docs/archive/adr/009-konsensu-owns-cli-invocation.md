# ADR 009: konsensu owns CLI invocation; Octopus is preset/lineages source-of-truth

**Status:** Accepted (partially supersedes ADR 004)
**Date:** 2026-05-01

## Context

ADR 004 (2026-05-01) established that konsensu **uses Claude Octopus as the multi-vendor invocation runtime** and explicitly states "konsensu does not reimplement what Octopus provides." The intent was composition over construction: avoid duplicating provider adapters, auth handling, and parallel CLI invocation since Octopus already implements all of these.

Empirical evidence from this same day's spec-writing session (2026-05-01) revealed multiple silent-failure modes in Octopus's invocation layer (`orchestrate.sh probe-single`) that required **4 patches** to make the `zero_cost` preset run end-to-end on Windows MSYS:

1. `lib/providers.sh:get_openrouter_model` had hardcoded paid Anthropic models as defaults — broke any free-only OpenRouter setup with HTTP 402.
2. `providers.json:routing.roles.researcher = "gemini"` (bare provider name) was misinterpreted as literal model name when resolving for non-gemini providers — caused ollama agent to attempt `ollama run gemini` (42GB pull).
3. `lib/dispatch.sh:get_agent_model` provider-mapping case statement was missing `ollama*` and `copilot*` arms — left provider="" and fell through to hardcoded `llama3.3` fallback.
4. `lib/provider-routing.sh:build_provider_env` used `env -i` to isolate provider CLI environments, stripping Windows-essential vars (USERPROFILE, APPDATA, SystemRoot, HOMEDRIVE/HOMEPATH, TEMP/TMP, nvm-managed paths) — Node.js CLIs (codex, gemini) silently exited mid-invocation. Compounded by a `set -e` interaction in conditional env-var resolution.

Detailed in `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md` (with re-application protocol).

Each patched bug is a silent failure mode: the orchestrator returned exit codes that satisfied "success" predicates while producing empty/wrong outputs. For konsensu specifically, **silent provider dropouts violate the trust thesis** — if 5 of 16 ensemble voices vanish without escalation, the cross-vendor signal is silently degraded and the consensus moat compromised.

The patches themselves are fragile: plugin updates overwrite the runtime install (`~/.claude-octopus/plugin/`); patch maintenance becomes ongoing operational burden; and the `probe-single` model-resolution path doesn't honor lineages.json model aliases (independent issue documented in `docs/research/2026-05-01-cli-and-model-inventory.md` Issue 2).

ADR 004 was written **before** this empirical evidence existed. The composition principle ("don't reimplement upstream") remains correct; the specific operational implication ("call orchestrate.sh probe-single per provider") does not.

## Decision

konsensu **owns CLI invocation directly**, while preserving ADR 004's compose-over-construct principle for everything else:

| Concern (from ADR 004) | ADR 004 stance | ADR 009 revision |
|---|---|---|
| Parallel multi-vendor CLI invocation | **Caller** of `orchestrate.sh probe-single` | **SUPERSEDED.** konsensu invokes provider CLIs directly via `lib/dispatch-{provider}.ts` modules (~30 LOC each) |
| Lineage config (presets, auto-select, roles) | Reader of `lineages.json` | **PRESERVED.** konsensu reads preset config from Octopus's lineages.json |
| OAuth CLI provider adapters | Consumer of Octopus adapters | **SUPERSEDED.** konsensu invokes provider CLIs natively (`claude -p`, `codex exec`, `gemini -p`, `copilot --no-ask-user`, `ollama run`, OpenRouter via `curl`) |
| Lineage policy resolver (PR size + path → preset) | konsensu (ADR 004) | PRESERVED. konsensu owns. |
| **Review → autofix → review loop with 3-round cap** | konsensu (ADR 004) | PRESERVED. konsensu owns. |
| **Final Opus 4.7 arbiter step** | konsensu (ADR 004) | PRESERVED. konsensu owns. |
| **Telemetry capture** | konsensu reuses promptfoo from Spec R | PRESERVED with revision: konsensu emits OTel-compatible spans directly per-provider (since konsensu owns invocation). |
| **GitHub escalation (sticky-comment + label)** | konsensu (ADR 004) | PRESERVED. konsensu owns. |

## Consequences

**Positive:**
- konsensu robustness is independent of upstream Octopus runtime bugs (especially Windows-platform fragility documented this session)
- Silent provider dropouts surface as konsensu-level errors with explicit escalation, not silent ensemble degradation
- Plugin updates to Octopus do not require konsensu re-validation or patch re-application
- ~6 dispatcher modules × ~30 LOC = ~180 LOC additional konsensu surface — small relative to the trust-gate operational risk it eliminates
- Direct invocation enables konsensu-specific observability per-provider (latency, tokens-estimated, error class) without depending on Octopus telemetry shape

**Negative:**
- Some duplication of provider invocation primitives across konsensu and Octopus (each maintains CLI flag knowledge, output parsing)
- Future Octopus improvements to its invocation layer don't automatically benefit konsensu — would require new ADR to revisit
- Increased konsensu LOC vs ADR 004 estimates (the 300-400 LOC target in ADR 003 was anchored on Octopus owning invocation)

**Neutral:**
- Octopus remains valuable for ad-hoc multi-AI workflows (`/octo:research`, `/octo:debate`, `/octo:auto`, `/octo:embrace`) — konsensu's choice does not preclude users from also using Octopus for those.
- The composition stance remains: konsensu still composes Octopus's *preset/lineages config* primitive; it just doesn't compose its *invocation* primitive.
- Future re-adoption path: if Octopus ships a stable cross-platform invocation layer (especially with Windows MSYS first-class support), konsensu can revisit. Would require a new ADR to supersede this one.

## Empirical citation

- `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md` — full patch documentation with diffs and re-application procedure for the 4 fixes
- `docs/research/2026-05-01-cli-and-model-inventory.md` — "Octopus integration: known issues" section (Issue 1 patched, Issues 2-3 still open)
- `docs/research/2026-05-01-consensus-review-v1-discover-synthesis.md` — recommendation in §2 KEY-3 "konsensu's review pipeline must invoke OpenRouter models directly per lineage entry, not through `probe-single openrouter`"
- This session was the first end-to-end run of the `zero_cost` preset. 7/7 providers eventually returned `Status: SUCCESS` only after all 4 patches; 0/7 worked on first attempt.

## Relationship to other ADRs

- **ADR 003** (no daemon, thin CLI): preserved. konsensu remains stateless shell-pipeline-shaped.
- **ADR 004** (Octopus as runtime): partially superseded — composition principle preserved; invocation operational implication revised.
- **ADR 005** (3-round cap, escalation): preserved. konsensu-owned invocation enables konsensu-owned escalation cleanly.
- **ADR 007** (presets): preserved. konsensu reads lineages.json preset config; this ADR doesn't change preset contents.

## Forward path

This ADR documents the lesson that **upstream tools fail silently on platforms different from their primary development target**. konsensu's eventual `konsensu doctor --apply-patches` command should both (a) re-apply this session's Octopus patches if user opts to also use Octopus for non-konsensu workflows, AND (b) validate konsensu's own dispatcher modules don't have analogous silent-failure modes (per-provider smoke test in CI).
