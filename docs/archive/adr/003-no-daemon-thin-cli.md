# ADR 003: No daemon — thin CLI + slash commands

**Status:** Accepted
**Date:** 2026-05-01

## Context

[kuroboto](https://github.com/juanjorgegarcia/kuroboto) v0.3 ships a Node + TypeScript daemon (~10K lines) supporting:
- Telegram bot listener (long-running socket)
- HTTP `/v1/permission` endpoint (Claude Code hooks call this for mobile permission relay)
- Sleep cycle scheduler (autonomous overnight runs)
- Watchdog for crash recovery (PR #29)
- State management across hook invocations

Each function is genuinely useful. But each function is also addressed by Anthropic-shipped commodity since April 2026:
- Telegram listener → **Channels MCP**
- Mobile permission relay → **Remote Control**
- Sleep scheduler → **Routines** (cloud-managed)
- Watchdog/state → no longer needed if daemon doesn't exist

The cross-vendor consensus pipeline (konsensu's actual product) does not require any of these. It is fundamentally **shell orchestration over existing CLIs** — read PR diff via `gh`, fan out to N providers via Octopus / opencode / ollama / curl, aggregate outputs, post sticky comment. No persistent state. No long-running socket. No HTTP endpoint.

## Decision

konsensu **has no daemon**. Implementation is:
- One thin entry script (bash or TypeScript-via-Bun) — argv parsing, dispatch routing, ~100 lines
- One or more slash commands (markdown files) installable into Claude Code — `/consensus-review`, `/consensus-sleep`
- Lineage policy resolver (reads `~/.claude-octopus/config/lineages.json`) — ~50 lines
- Telemetry capture (lifted from Spec R promptfoo harness) — reused, not rewritten

Total target: ~300 lines of code. State lives in flat files (run logs, JSONL telemetry) and standard configs. No daemon, no watchdog, no IPC.

If users want autonomous overnight runs, they use `cron` / `launchd` / `systemd` timers + the konsensu CLI. If users want mobile access, they use Anthropic Remote Control. If users want notifications on halt, delivery comes for free via Claude Remote channels — konsensu generates the signal (GitHub label + sticky comment) and GitHub's notification infrastructure plus Claude Remote handles delivery. No custom listener needed.

## Consequences

**Positive:**
- ~95% reduction in code surface vs kuroboto (~10K → ~300 lines target)
- No daemon means: no crash recovery needed, no port conflicts, no startup ordering, no health endpoint, no shutdown semantics
- Simpler distribution — clone repo or install via npm/curl, no runtime dependencies beyond standard CLIs (`gh`, `jq`, `claude`, `opencode`, `ollama`, `curl`)
- Easier multi-machine sync (just `git pull` — no daemon state to migrate)

**Negative:**
- Cannot offer real-time bidirectional UX (e.g., "agent asks user a clarifying question mid-run") — manual escalation only; Claude Remote handles any interactive follow-up out of band
- Worktree management for concurrent runs becomes user's responsibility (or shell helper)
- Loses kuroboto's permission audit log structure (replaced by simpler shell logging)

**Neutral:**
- Trade-off makes konsensu less "platform" and more "tool". Aligned with the pivot's narrower scope (cross-vendor consensus, not full mobile harness).

## Empirical citation

- [docs/competitive-landscape.md](https://github.com/juanjorgegarcia/kuroboto/blob/main/docs/competitive-landscape.md) — Anthropic's commodity wave eliminating each daemon-justified function
- Probe 8 + 9 in research findings — research-OSS exemplars (lm-evaluation-harness, BIG-bench) ship as thin tooling + datasets, not daemons

## Update history

### 2026-05-11 — `~300 LOC` target predates additive CLI entrypoints

- **Trigger:** PR #54 (`konsensu init` Phase 1) Claude-review noted that Phase 1 alone ships 621 LOC of production code (290 in `konsensu-init.ts` + 331 in `lib/init.ts`), already above the ADR-stated `~300 lines of code` target — and Phases 2–4 of the init spec will add more.
- **Pre-refinement gap:** §Decision states "Total target: ~300 lines of code" covering the entry script + lineage policy resolver + telemetry capture. The estimate was written before `konsensu init` (self-hosted runner adoption command, spec'd 2026-05-09) existed as a concept. The original 300-LOC bound applied to the *review-pipeline* slice; it does not (and was never intended to) cover new CLI entrypoints added after the pivot.
- **Change scope:** documentation-only — this update acknowledges that the `~300 LOC` figure is stale as a project-wide bound. Spirit (no daemon, no socket, no resident process, no IPC) **unchanged** and verified by the PR #54 review: `konsensu init` is one-shot, exits cleanly, and shells out to `gh` directly without indirection.
- **Why-not-supersede:** the decision being captured (no daemon) is unaffected. Only the LOC estimate is stale, and only because additive CLI commands the original estimate did not anticipate. Per ADR 015 classification, this is `[editorial]` — no decision content modified.
- **ADR 015 classification of this update:** `[editorial]` — estimate refresh, no decision content modified.
- **Provenance:** PR #54 Claude-review (2026-05-10) flagged the LOC mismatch as a doc-staleness issue, not as a decision drift. Pattern follows the 6-field §Update history convention emerging across ADRs 002/004/006/007 refinements.
