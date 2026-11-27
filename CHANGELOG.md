# Changelog

> Commit and PR references point to the original private repository and were removed in this public snapshot.

## 0.3.0 (2026-05-14)


### Features

* **cli:** konsensu init provision subcommand dispatch
* **cli:** pure logic for konsensu init provision
* **convergence:** convergence-as-signal — supersede convergence-downgrade rule
* **deliberator:** decouple from autofix gate + fire per-round per ADR 021 §Update 2026-05-12
* **deliberator:** decouple from autofix gate per ADR 021 §Update 2026-05-12
* **deliberator:** fire per-round in autofix mode per ADR 021 §Update 2026-05-12
* **infra:** cloud-init renderer + runner VM template
* **infra:** live AD + image OCID lookups via Pulumi OCI data sources
* **infra:** Oracle OCI provider — runner VM resource
* **infra:** Pulumi entrypoint wiring config → cloud-init → OCI
* **infra:** scaffold Pulumi project for cloud-runner provisioning
* **infra:** zod schema for konsensu.config.toml
* **init-cli:** Phase 1 scaffolding — argv + prompt loop + repo detection
* **init-cli:** Phase 1b — 4 flags on consensus-review.ts
* **m4:** corpus extension — 10 new deliberator records (pac batch + pr-34-v2)
* **m4:** deliberator efficiency catalog — spec + extraction script
* **m4:** SWE-Bench Verified seed corpus — 29/30 PRs stratified 5×6 (test-coverage shortfall documented)
* **modality:** modality routing — per-input-class prompt dispatch (Spec A)


### Bug Fixes

* **ci:** install infra/ deps before root bun test
* **ci:** pin bun-version to 1.3.6 (JJ_DESK installed version)
* **ci:** separate infra/ type-check + tests from root
* **cli:** remove dynamic infra/ import from konsensu-init.ts dispatch
* **extract:** refactor final jq call to avoid Windows ARG_MAX (Gap #11)
* **infra:** address PR #70 Sonnet review — env validation + cloud-init shell-context + workflow diff gen
* **infra:** align Task 1 scaffolding with root tsconfig + README + .gitignore
* **infra:** narrow vars[key] type + add missing-var error test
* **test:** raise extract-deliberator-record --all timeout for Windows-bash overhead


### Documentation

* **adr-005:** auto-fix-as-opt-in amendment — closes STATE.md Open Gap #3
* **adr-020:** update §Testability test counts to match current state (closes Gap #8)
* **adr+spec:** amend ADR 021 + ADR 005 + Spec B — deliberator independence + per-round firing
* **deliberator:** align consensus-review header with ADR 021 §Update
* **deliberator:** clarify pre-fix snapshot semantics for continue-rounds
* **infra:** example config + secrets README + workflow YAML examples
* **plan:** cloud-runner provisioning Phase 2.0.2-2.0.7 implementation plan
* **plan:** convergence-as-signal implementation plan (10 tasks, zero-context)
* **plans:** add implementation plans for Specs A + B
* **spec+plan+impl:** cloud-runner provisioning — konsensu init Phase 2
* **spec:** add v0 paid OpenRouter preset template requirement
* **spec:** cloud-runner provisioning — konsensu init Phase 2 design
* **spec:** convergence-as-signal — supersede convergence-downgrade rule (PR #34)
* **specs:** land modality-routing + devil-advocate specs (locked)
* **state:** catch up to 2026-05-14 — Spec A/B/C status, PRs #54-68, ADR 021 §Update
* **state:** update STATE.md + 00-journey for 2026-05-11 morning state
* **verdict-v2:** §7 fill-in — N=10 batch results (operational only per ADR 011)

## 0.2.0 (2026-05-11)


### Features

* **verdict-v2:** PR-A foundation — spec §3.7 + VerdictV2 type per ADR 021
* **verdict-v2:** PR-A foundation — spec §3.7 + VerdictV2 type per ADR 021
* **verdict-v2:** PR-B impl — prompt + arbiter.ts V2 path + --use-verdict-v2 flag + sticky V2 header
* **verdict-v2:** PR-B implementation — V2 prompt + arbiter dispatch + --use-verdict-v2 flag + sticky V2 header
* **verdict-v2:** PR-C framework — comparison harness + observational template
* **verdict-v2:** PR-C framework — comparison harness + observational template

## 0.1.0 (2026-05-10)


### Features

* add --review-only flag and subprocess env isolation (Issue #8)
* **convergence-downgrade:** apply downgrade rule for single-lineage P0/P1 clusters
* **convergence-downgrade:** implement applyConvergenceDowngrade per blueprint
* **dispatcher:** persist raw provider output to runs/ for postmortem
* **dispatch:** implement spec §4 dual-channel parse + same-provider dedupe
* **dispatch:** implement spec §4 dual-channel parse + same-provider dedupe
* implement telemetry v1 and research ground-truth tools
* **openrouter:** add prototype presets and lineage quorum
* **p1:** Phase 1 Foundation — types, severity, lineage, preset, smoke
* **p2:** Phase 2 plumbing — claude dispatch, degenerate aggregate/score, entry point
* **p3:** 3.1 dispatch-codex.ts — subprocess dispatcher with --output-last-message
* **p3:** 3.10 consensus-review.ts — Phase 3 multi-provider wiring
* **p3:** 3.2 dispatch-gemini.ts — stdout pattern, plan-mode read-only
* **p3:** 3.3 dispatch-copilot.ts — text-format with belt-and-suspenders read-only
* **p3:** 3.4 dispatch-opencode.ts — opencode 1.14.20 dispatcher
* **p3:** 3.5 dispatch-ollama.ts — ollama REST API dispatcher (Eastern lineage)
* **p3:** 3.6 dispatch-openrouter.ts — parameterized HTTP dispatcher + rate-limit error
* **p3:** 3.7 parallel-dispatch.ts — concurrency governor + quorum enforcement
* **p3:** 3.8a-c dedupe, normalizer, consensus-scorer — multi-voice aggregation
* **p3:** 3.9 score.ts — export SEVERITY_WEIGHT, add score floor, update docs
* **p4:** Phase 4 — loop logic, consolidator, autofix, plateau detection
* **p5:** Phase 5 — arbiter, escalation, labels, halt, auto-merge scaffold
* **p6:** Phase 6 — resume/pause + resume detection tests
* **p7:** Phase 7 BugsInPy mini-baseline — corpus setup + detection harness
* **p8:** backtesting framework — replay-only + re-fanout stub
* **parser:** tolerant JSONL parser — multi-line + chatty preamble support
* **preflight:** fleet readiness gate with structural quorum
* **preflight:** fleet readiness gate with structural quorum (ADR 020)
* **scripts:** cron auto-review for PoeAltCrafter PRs
* **scripts:** cron auto-review for PoeAltCrafter PRs
* **scripts:** wait-for-pr-checks.sh — bash polling for CI completion
* **self-heal:** L1 substitution proposal artifact
* **self-heal:** L1 substitution proposal artifact
* **timeout:** heartbeat dead-man switch — kill silent providers, not productive ones
* **wire:** consensus-review.ts — full Phase 4-6 multi-round pipeline
* **workflows:** cloud-free CI run against PoeAltCrafter PRs
* **workflows:** cloud-free CI run against PoeAltCrafter PRs


### Bug Fixes

* **baseline:** add xargs -r to prevent false agg_file on empty find (konsensu r3 c4)
* **consolidate:** resolve SIGTERM/exit 143 + baseline path mismatch (score 0→71%)
* **dedupe:** handle holistic findings + pipe-injection in same-provider key
* **dispatch:** apply claude-review findings on §4 implementation
* **dispatch:** centralize timeout policy — class + size based
* **dispatch:** make silent JSON parse failures audible across 7 dispatchers
* **docs:** address PR #43 Claude-review issues (2 blocking + 2 minor)
* **fleet:** refresh provider aliases — opencode-go IDs corrected + reasoning slots + new lineages
* **p2:** bump claude subprocess timeout 60s-&gt;120s
* **preflight:** claude-review v2 follow-ups (3 gaps)
* provider fleet stabilization + BugsInPy baseline 0% → 71%
* **research:** address PR #42 Claude-review issues (3 count fixes + 3 caveat/insight additions)
* **research:** correct H4 llama-paid count (5→4 VALIDATED in 3 places)
* **scripts:** address PR #35 Claude-review shell bugs (3 blocking + 3 moderate)
* **scripts:** address PR #35 Claude-review shell bugs (3 blocking + 3 moderate)
* **scripts:** address PR #39 Claude-review follow-ups (4 issues)
* **scripts:** convert shell scripts to LF + add .gitattributes
* **self-heal:** claude-review v1 + trial #11 unified triage
* **self-heal:** correct ADR cite in proposal artifact footer
* **self-heal:** test assertion ADR 011 → ADR 018 (regression from 5fe072f)
* **spec:** address PR #34 Claude-review follow-ups (issues 1, 2, 4)
* **spec:** address PR #34 Claude-review follow-ups (issues 1, 2, 4)
* **spec:** address PR #38 Claude-review issues (2 blocking + ADR ref)
* **specs:** address PR #36 Claude-review issues (3 blocking + ADR 005 ref)
* **specs:** address PR #40 Claude-review issues (4 main + 3 minor)
* **specs:** correct platform detection for macOS (osx) and ARM Linux (arm64)
* **state:** address PR #41 Claude-review issues (3 corrections + PR #29 entry)
* **state:** close STATE.md ↔ README quote drift (re-review minor)
* **workflow:** address PR #37 Claude-review blocking issues + 2 P2


### Documentation

* 2026-05-03 multi-vendor critique session + ADR 015
* 2026-05-04 disposition-policy discover bundle (multi-vendor)
* 8 ADRs + README clarification (konsensu composes Octopus, doesn't compete)
* address validate-fix review notes
* ADR 016 + 017 disposition policy & accountability primitives (Stage 1 + 2026-05-10 cross-vendor integration)
* **adr:** 012 — validate-fix must execute, not just cross-review
* **adr:** add 021 — Verdict V2 per-round arbiter (partially supersedes ADR 005 arbiter semantics)
* **adr:** ADR 011 — self-validation prohibition
* **adr:** ADR 021 Verdict V2 — per-round arbiter (partially supersedes ADR 005)
* CLI/model inventory + Octopus openrouter free-defaults patch
* define Octopus integration boundary
* input-quality v1.3.2.1 spec + ADRs 018+019 + 5 rounds cross-vendor critique
* **journey:** add the reviewer Stage 1 ↔ 2026-05-10 research integration section
* **octopus-patches:** consolidate 4 fixes — kuroboto_zero_cost runs end-to-end on Windows
* **readme:** add "What this is" section + promote pitch link
* **research:** 13-probes evidence extraction → v0 parameter hypotheses
* **research:** 6-hypothesis product direction test — cross-vendor synthesis (13 perspectives, 10 lineages)
* **research:** complete the synthesis (chunks 3-5 from background agent)
* **research:** consensus-review v1 discover synthesis (multi-vendor 6/7 probes)
* **research:** cross-vendor critique of input-quality hardening spec
* **research:** cross-vendor synthesis — 6-hypothesis product direction test
* **research:** round-3 cross-vendor critique synthesis (v1.3)
* **research:** round-4 cross-vendor critique synthesis (v1.3.1)
* **research:** round-5 cross-vendor critique synthesis (v1.3.2)
* **research:** single-source web research for 6-hypothesis pivot
* **research:** single-source web research for 6-hypothesis pivot (companion to #42)
* scrub Telegram escalation refs — escalation is GitHub-native + Claude Remote
* **spec+adr:** v1.2 input-quality + ADR 018 diagnostics-as-IP
* **spec+adr:** v1.3.2.1 errata patch + ADR 019 (cross-vendor critique on specs)
* **specs:** arbiter deliberation redesign — capture per-round-judge gap
* **specs:** arbiter deliberation redesign — capture per-round-judge gap
* **specs:** self-hosted runner init design (konsensu init CLI)
* **specs:** self-hosted runner init design (konsensu init CLI)
* **spec:** v1.3 input-quality + round-2 cross-vendor synthesis
* **spec:** v1.3.1 input-quality patches from round-3 cross-vendor critique
* **spec:** v1.3.2 patches from round-4 cross-vendor critique
* state-of-build snapshot, input-quality v1.1 spec, pitch deck import
* **state:** 2026-05-10 session wrap — STATE.md + README + journey + the reviewer integration
* **state:** 2026-05-10 session wrap — STATE.md + README + journey updates
* **state:** meta-index — first consolidation pass on ADR/spec/research sprawl
* **state:** meta-index consolidating ADRs/specs/research/gaps


### Spec

* 7 worth-applying expansions from 14 (post-3-voice-review)
* address second-round review (Gemini sign-off + Codex deep-dive)
* consensus-review v1 (v0 pre-registered hypothesis)
* **consensus-review v1:** self-review fixes (5 ambiguity/clarity edits)
* v0 implementation plan (single-voice draft, 8 phases, ~3-5 weeks)


### Research

* 3-voice octo:review caught 3.12↔3.8a logical contradiction
* cross-check #2 — implementation plan adversarial debate
* cross-check round 2 — Gemini adds 2 novel HIGH findings + Llama 429
* workshop-paper arc — konsensu reflexively validated own thesis
