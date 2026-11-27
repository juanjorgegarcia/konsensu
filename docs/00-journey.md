# Journey: kuroboto → konsensu

> Documented in real time during the pivot conversation, 2026-05-01.
> Pre-registered for transparency. The path here was not a clean line.

## Phase 1 — Kuroboto's original thesis (April 2026)

[kuroboto](https://github.com/juanjorgegarcia/kuroboto) was conceived as a **mobile harness for Claude Code**:

- Telegram bot listener
- Daemon with HTTP `/v1/permission` endpoint relaying CC permission prompts to mobile
- Sleep dispatch — autonomous overnight PR generation while the developer is asleep
- Custom permission UX, audit log, watchdog for crash recovery

The pitch: bring agentic coding to mobile, with a custom permission flow Anthropic didn't have.

Stack: Node + TypeScript, ~10K lines, distributed via npm. Multi-machine workflow (Mac desk + Windows desk) via git pull + Tailscale + Telegram bot.

## Phase 2 — Anthropic shipped commodity (April 2026, parallel)

Between the kuroboto v0.1 design and v0.3 release, Anthropic shipped (verified via [code.claude.com/docs/llms.txt](https://code.claude.com/docs/llms.txt) on 2026-04-30):

| Anthropic feature | Kuroboto equivalent |
|---|---|
| **Channels** (MCP for Telegram/Discord/iMessage) | Telegram bot listener |
| **Remote Control** (continue local sessions from phone/tablet/browser) | Mobile permission relay |
| **Routines** (scheduled cloud tasks, GitHub-event reactions) | Sleep cycle |
| **`/autofix-pr`** (autonomous PR fix in cloud) | (planned) |
| **`/ultraplan`** (cloud planning) | (planned) |
| **`/ultrareview`** (multi-agent Claude review in cloud) | Auto-review on PR |
| **Desktop App** (parallel sessions, phone dispatch) | Worktree isolation |
| **Sandboxing** (FS + network isolation) | Gaming mode (auto-allow) |

Reading the [docs/competitive-landscape.md](https://github.com/juanjorgegarcia/kuroboto/blob/main/docs/competitive-landscape.md) snapshot from 2026-04-30: **8 of kuroboto's surface features became Anthropic commodity in one release cycle**. The original 4-pillar moat (mobile, autonomous, custom permission, Telegram-as-channel) collapsed to one defensible pillar: **agent-agnostic cross-vendor diversity**, because Anthropic cannot ship cross-lineage by commercial conflict.

## Phase 3 — Spec R H1 validated (2026-04-30)

Before pivoting blind, the [Spec R cross-model PR review delta study](https://github.com/juanjorgegarcia/kuroboto/blob/main/docs/specs/cross-model-review-delta-study.md) ran a controlled experiment:

- **Corpus**: 4 merged kuroboto PRs (#19, #21, #29, #30)
- **Lineages**: 8 (Anthropic Claude Opus + Sonnet, OpenAI Codex, Google Gemini, GitHub Copilot, Moonshot Kimi K2.6, MiniMax M2.7, Alibaba Qwen-2.5-Coder, DeepSeek-Coder)
- **Identical review prompt** sourced verbatim from `.github/workflows/claude-code-review.yml` for parity with production
- **Pre-registered hypothesis** H1: ≥20% unique P0/P1 cross-lineage uplift over Anthropic-only baseline
- **Decision rule** declared in spec **before** running M2

Result: H1 confirmed at **+444%**. Cross-lineage union added 71 unique P0/P1 findings on top of Anthropic union of 16. Pairwise Jaccard on `(file × line ±3 × category)` converged to ~0 on most lineage pairs. Within-Anthropic Jaccard (0.13) was actually higher than several cross-lineage pairs — meaning **same-vendor variance is real, but different vendors are categorically different in their finding sets**.

Concrete examples from M3 [delta-report.md](https://github.com/juanjorgegarcia/kuroboto/blob/main/research/cross-model-review-study/results/delta-report.md):

- **Moonshot Kimi K2.6** flagged P0 spec violation on PR #29 ("Watchdog implementation files completely missing from diff") that no Anthropic model surfaced. Holistic finding requiring reasoning over diff manifest vs spec.
- **Alibaba Qwen-2.5-coder** flagged P0 promise-handling bug on `lifecycle.ts:192` that no Western frontier model caught.
- **DeepSeek-Coder 6.7B** (smallest local Ollama model in the fleet, ~$0 marginal cost) flagged a P0 daemon crash on PR #19.

The defensible moat became unambiguous: **agent-agnostic cross-lineage consensus**.

## Phase 4 — The pivot (2026-05-01, this conversation)

Reframing the product:

- **From** "mobile harness for autonomous Claude Code"
- **To** "cross-vendor consensus framework for autonomous code agent trust"

Implications:

1. **Trust ≠ capability.** Reading the literature (probes 1, 6) — Devin postmortems, METR autonomy evals, SWE-bench Verified adoption telemetry — converges on *verification cost dominates wall-clock benefit*. The bottleneck is the human reviewer's inability to cheaply distinguish a good PR from a plausible-looking bad one. Capability climbed faster than trust in 2024–2025; cross-vendor consensus addresses one mechanism (correlated-error reduction).

2. **The daemon model lost its purpose.** Kuroboto's daemon existed to support: (a) Telegram bot — now commodity via Channels MCP; (b) `/v1/permission` mobile relay — now commodity via Remote Control; (c) sleep cycle scheduler — partially commodity via Routines. None of these are required for cross-vendor consensus. The pipeline is **shell orchestration over existing tools**, not a new product.

3. **Free-first is not a compromise; it's the substrate.** The Spec R fleet was almost entirely subscription-amortized OAuth CLIs (Claude Pro, ChatGPT Plus, Gemini, Copilot) + Ollama local. The validating ensemble cost ~$0 marginal per review — a paid-API-only equivalent would be $0.20–$1+ per provider per PR. Free-first is what makes ensembling economically viable at scale.

4. **Composition over construction.** Octopus already orchestrates multi-vendor invocation (`/octo:review`, `/octo:loop`). Anthropic ships free voices (`/ultrareview`, `/autofix-pr`). OpenCode unifies Zen + Go (50+ models including Eastern frontier). Ollama hosts Eastern open-weights locally. OpenRouter free tier adds Poolside Laguna (purpose-built coding agent), Owl Alpha (1M ctx), NVIDIA Nemotron, Tencent Hy3. **konsensu composes these — it does not reimplement any of them.**

The cost: ~10K lines of kuroboto Node code → ~hundreds of lines of konsensu (slash commands + entry script + lineage config + telemetry harness lifted from Spec R).

## Phase 5 — Why a new repo?

Three reasons to fork rather than refactor kuroboto in place:

1. **Clean break.** Kuroboto's daemon model carries cognitive overhead (~10K lines, watchdog, pending state, HTTP server, Telegram listener) that is no longer load-bearing. Fresh start lets konsensu be doc-first, code-second — the architecture is communicated by reading 5 docs, not 50 files.

2. **Story coherence.** Documenting the kuroboto → konsensu transition as a narrative is more honest than pretending kuroboto always meant this. The pivot itself is signal — it shows responsiveness to empirical evidence (Spec R H1) and competitive landscape (Anthropic commodity). When public, this story is more compelling than "we built the right thing first try".

3. **Public release strategy.** Konsensu starts private to allow rough drafts, dead ends, unsanitized commit messages, and architectural exploration. When ready, fork to public — narrative is already coherent because the journey was documented from day 1, not retrofitted.

Kuroboto status: marked **LEGACY**. Maintenance only — no new features. Codebase preserved for historical reference and as the source of Spec R primary data.

## Phase 6 — Where this is going

### Immediate (this session / next)

- ADRs documenting decisions taken in this conversation:
  - 001: Cross-vendor consensus as headline thesis (vs mobile / vs single-aspect review)
  - 002: Free-first as default tier (`zero_cost` preset, $0 marginal)
  - 003: No daemon — thin CLI + slash commands compose existing tools
  - 004: Octopus as multi-vendor invocation runtime
  - 005: 3-round review→fix→review loop with manual escalation on halt (GitHub-native; delivery via Claude Remote channels)
  - 006: Trust = reviewer-cost reduction (not model accuracy) as root-cause framing
  - 007: Two presets — `zero_cost` (default) + `max` (opt-in paid) — to empirically test free-first hypothesis
  - 008: New private repo + fork-public-later strategy
- Spec for `consensus-review` v1 — minimum viable thin pipeline
- Smoke test on a real PR (kuroboto's PR #34 cleanupStale follow-up is a candidate target)

### Medium-term (Spec R v2 research program)

Six research gaps identified in [the 13-probe survey](research/cross-vendor-trust-survey-findings.md):

1. Precision on the 444% extra findings (no human ground-truth in M3)
2. Variance across runs (single run per cell in M3)
3. Western vs Eastern qualitative split (large enough corpus to stratify)
4. Generalization beyond 4-PR kuroboto corpus (cross-repo validation)
5. Threshold curves for paid escalation (when does paid frontier add measurable trust beyond free ensemble?)
6. Per-stage error propagation with intervention deltas (where in the dev lifecycle does cross-vendor pay off most?)

Together these constitute a workshop paper or preprint. The empirical claim **"cross-vendor consensus catches +444% critical findings vs single-vendor at $0 marginal cost on real PR review"** is, to my knowledge, unpublished as of 2026-Q1. That gap is the publishable contribution.

### Long-term (existential risk monitoring)

Per [docs/competitive-landscape.md](https://github.com/juanjorgegarcia/kuroboto/blob/main/docs/competitive-landscape.md) decision rule: **if Anthropic ships cross-lineage Ultrareview, the technical moat collapses entirely**. Mitigation: ship + measure + publish *fast* before incumbent forecloses. Routine re-validation of competitor docs (every 2 weeks) is operational, not strategic.

The story konsensu wants to tell publicly — once the journey is far enough — is one where the empirical regime (Western frontier OAuth-CLI × Eastern open-weight × code review × free-first cost basis × pre-registered hypothesis × open dataset) is documented and reproducible *first*, regardless of whether the moat lasts. The contribution stands as research even if the product doesn't.

## Phase 7 — May 2026 update

> Written 2026-05-06. Phase 6 above was forward-looking from 2026-05-01. The
> five days since covered most of the "Immediate" items plus a wave of
> post-build hardening. This section is a state-of-build snapshot.

### Implementation status

`git log --oneline --since="2026-05-01"` returns ~39 commits since the doc was
written. Phases 1–8 of [`docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md`](specs/2026-05-01-consensus-review-v1-implementation-plan.md)
are all in `main` (commit prefixes `feat(p1)` through `feat(p8)` are visible
in the log).

Concrete inventory:

- **39 modules in `lib/`** (`lib/*.ts`) — types, severity, lineage,
  consensus-scorer, dedupe, normalizer, arbiter, halt, fix, consolidate,
  loop, replay, resume/pause, backtest, telemetry, sticky-comment, labels,
  auto-merge, parallel-dispatch, raw-output, parse-jsonl-tolerant,
  heartbeat-timeout, timeout-policy, lineage-region-map, env, score,
  openrouter-catalog, preset-resolver, severity-numeric, round-history,
  verify-fix, aggregate.
- **7 provider dispatchers** (`lib/dispatch-*.ts`): claude, codex, gemini,
  copilot, ollama, opencode, openrouter.
- **27 test files** under `test/**/*.test.ts` — one per dispatcher plus
  per-module unit suites and a `smoke-ispass.test.ts` regression.

The "minimum viable thin pipeline" target from Phase 6 is on disk and
exercised by both unit tests and dogfood runs (see Empirical validation
below).

### ADRs since the original 8

[`docs/adr/README.md`](adr/README.md) index lists ADRs 009–015 added since
the original 001–008 set:

- **009** — konsensu owns CLI invocation; bypasses Octopus probe-single
- **010** — Score-based early-halt on plateau detection (extends ADR 005)
- **011** — Self-validation prohibition: operational dogfood ≠ validation evidence
- **012** — validate-fix step must execute, not just cross-review
- **013** — OpenRouter prototype preset for early pipeline viability
- **014** — Octopus as context/workflow engine; konsensu as evidence trust gate
- **015** — Decisions reviewed for testability — hypothesis-shaped vs value-shaped

ADR 016/017 referenced in CLAUDE.md as PR #22 draft. Verified via
`gh pr view 22`: `{"isDraft":true,"state":"OPEN","title":"docs: ADR 016 + 017
disposition policy & accountability primitives (Stage 1 — awaiting the reviewer
Stage 2)"}`.

### Post-build fixes that became structural

Four PRs landed (or are in flight) after the Phase-1–8 build whose behaviors
are now part of normal pipeline operation — i.e. the pipeline silently
relies on each:

- **#25** — `feat(parser): tolerant JSONL parser — multi-line + chatty
  preamble support` (commit `30c0665`). Recovers findings from providers
  that emit pretty-print JSON or precede JSONL with conversational text.
- **#27** — `fix(dispatch): centralize timeout policy — class + size based`
  (commit `962b3bb`). Single source of truth for per-provider timeouts;
  scales with diff size.
- **#28** — `feat(timeout): heartbeat dead-man switch — kill silent
  providers, not productive ones` (commit `fb9b9f9`). Replaces wall-clock
  cutoffs with an idle-detector that lets long-running productive providers
  finish.
- **#29** — `feat(dispatcher): persist raw provider output to runs/ for
  postmortem` (commit `fc399c9`, currently on draft branch
  `feat/persist-raw-dispatcher-output`). Captures pre-parse stdout per
  provider per round to enable post-hoc diagnosis of "0 findings" failures.

### Empirical validation activity

Two meta-konsensu trials ran on 2026-05-05, both targeting PR #28
(heartbeat dead-man switch) under `zero_cost` preset.

**Trial #4** (UUID `d23ce6b8-009f-451b-a898-a197a5693a88`). From the trial
memory: "0 of 6 P1 findings were real bugs but score read 0/100 — exposed
severity calibration drift across lineages and dedupe granularity failures."
The memo notes "Score 0/100 was math theater... With proper dedupe (13
clusters) + calibration normalization (single-lineage P1 → P2 unless
cross-vendor), real score ≈ 50-70 — different ordinality, different signal."

**Trial #5** (UUID `ffb2ff3c-c24e-48ad-bf55-a9e87e26e57b`). Same diff, same
preset, re-run with the persist-raw feature (PR #29) enabled so the raw
stdout of the three "0 findings" providers could be inspected. From the
trial memory: "revealed 3 distinct non-conformity mechanisms (schema-blind /
hallucinated / CoT-leak); retroactively validated claude r1-c7 P2 from
trial #4." The memo's directive: "When triaging a '0 findings' warning, do
NOT default to 'drop the provider'. First check raw output... and classify
into schema-blind / hallucinated / CoT-leak. Each category has different fix
path and different cost/risk profile."

Both trials targeted PR #28 as the diff-under-review; trial #5 was the
first to exercise the PR #29 persist-raw artifact path end-to-end.

### Open work as of today

- **PR #29 (persist-raw)** — branch `feat/persist-raw-dispatcher-output`,
  draft, pending merge. Verified via `gh pr view 29`:
  `{"headRefName":"feat/persist-raw-dispatcher-output","isDraft":true,"state":"OPEN"}`.
- **PR #22 (ADR 016/017)** — draft, awaiting Stage 2 review (per `gh pr
  view 22` quoted above; title indicates "awaiting the reviewer Stage 2").
- **Input-quality hardening spec** at
  `docs/specs/2026-05-06-consensus-review-input-quality-hardening.md`,
  committed in `f06d653` (initial v1.1) and revised to v1.2 after cross-vendor
  critique (3 voices: gemini-2.5-pro / codex-gpt-5.5 / claude-sonnet-4-6)
  yielded a 15-item revision list captured at
  `docs/research/2026-05-06-spec-critique-cross-vendor.md`. Scope is the
  4-item ship list (prompt revision + dual-channel parse + provider quarantine
  with 5-way taxonomy + adherence reporting). v1.2 introduces ADR 018
  (diagnostics-as-IP) which canonicalizes the principle behind keeping the
  taxonomy 5-way rather than collapsing to binary.

### Routine note

This Phase-N pattern is the project's state-of-build update mechanism.
Future updates (Phase 8, Phase 9, ...) will be appended here as: (a) trials
complete with new findings, (b) major architectural ADRs ship, (c)
significant fixes change pipeline behavior. The intent is to keep
`00-journey.md` as both narrative arc and living state pointer — a single
file a new contributor can read top-to-bottom to know both how the project
got here and what state it is in today.

## Phase 8 — 2026-05-10 sprint: 9 PRs merged, cross-vendor research synthesis, doc consolidation

Single-day arc covering three threads in parallel: (1) shipping queued v1.3.x amendments
left over from the 2026-05-09 session, (2) running cross-repo dogfooding against an external
project (PoeAltCrafter), and (3) executing a 13-perspective cross-vendor research dispatch
to test six structural-pivot hypotheses. All three threads landed; the session merged 9 PRs
(#34, #35, #37, #38, #39, #40, #41, #36, #42 in chronological merge order).

### Threads

**v1.3.x amendment ship**:
- PR #34 (`feat(convergence-downgrade)`): downgrade single-lineage P0/P1 clusters to P1/P2;
  preserves `severity_consensus_pre_convergence` for telemetry. Empirically grounded in
  trial #4 calibration gap.
- PR #35 (`feat(scripts): cron auto-review`): bash polling script that dispatches
  `bun consensus-review.ts` against open PoeAltCrafter PRs.
- Both shipped with follow-up fix-up PRs (#38, #39) addressing Claude-review feedback
  the original PRs missed.

**Cross-repo dogfooding**:
- PR #37 (`feat(workflows): cloud-free CI run against PoeAltCrafter PRs`): GitHub Actions
  workflow using the `cloud_free_only` preset (7 OpenRouter free providers) with structural
  quorum override (`required_lineages: ["openai", "google"]`, `eastern_min_count: 1`). The
  4 cross-repo runs against PoeAltCrafter #74-77 produced 3 sticky comments (PR #74 timed
  out at 1800s) and surfaced operational data on free-fleet reliability under load.

**Research synthesis** (the strategic deliverable):
- PR #36 (konsensu init spec): self-hosted runner adoption design, 7 design decisions
  resolved in Q&A round, 13-19h impl plan across 4 phases. ADR 005 reference added in fix-up.
- PR #40 (Verdict V2 spec): arbiter redesign as per-round deliberator. Captures the
  cross-repo gap (arbiter never fires on cross-repo runs because fix-step's `repoRoot` is
  `process.cwd()` = konsensu, not the diff source repo).
- PR #41 (`docs/STATE.md`): meta-index for the doc sprawl (18 ADRs + 7 specs + 29 research
  docs + 50+ files). First consolidation pass.
- PR #42 (cross-vendor product-direction research): 13 perspectives across 10 distinct
  LLM lineages tested 6 hypotheses with active contra-evidence search. Total cost
  $0.108 OpenRouter paid + $0 marginal subscription/local. Aggregated verdicts:
  - H1 verifier-not-coder: NUANCED (verify-led with opt-in patch — Greptile validates
    verify-first, CodeRabbit's pivot validates keeping fix as opt-in).
  - H2 PR-of-anything: NUANCED (container OK, logic per content-type).
  - H3 graphs internal: FALSIFIED for LLM-input form, NUANCED for typed-internal-data-
    structure form (matches GraphRAG / ToG-2 / Graph-CoT production patterns).
  - H4 root-cause clustering: NUANCED-leaning-VALIDATED (suggest-don't-auto-merge —
    Sentry's `fingerprint` override is canonical contra-evidence to auto-merge).
  - H5 synthesis mode: NUANCED (works for spec/architecture, falsified for code fixes —
    PEP 572 walrus operator caused Guido van Rossum's BDFL resignation, the most concrete
    Frankenstein evidence found).
  - H6 interaction nets / HigherOrderCO: FALSIFIED (strongest cross-vendor convergence
    in the dispatch; confluence is structurally wrong property for deliberation).

### Operational lessons captured

- **Background agent transcript file size is unreliable as progress signal**: agents using
  PowerShell Add-Content chunked-write fallback (worktree-permission-blocked path) finish
  writing direct to disk; the `*.output` transcript can read 0 bytes after the work is
  complete. Wait for the explicit task-completion notification; do not gate "ready to commit"
  on transcript file size.
- **State-check before polling, not poll-pre-emptively**: Claude code-review on a freshly-
  pushed PR lands in 3-5 min; if you start polling AFTER push, the review usually arrives
  BEFORE polling baseline is captured, yielding 0 detected changes despite work being done.
  Pattern: query `gh pr view` directly first; poll only if state still volatile.
- **OpenRouter model-id deprecation is a real silent-failure**: `cohere/command-r-plus`
  and `01-ai/yi-large` both returned 404 "No endpoints found" in the multi-vendor research
  dispatch. Add live-id-check to dispatch preflight when model lists evolve.
- **Doc sprawl is structural, not just behavioral**: 50+ doc files mean even a careful
  navigator burns budget locating canonical state. `docs/STATE.md` (PR #41) is the first
  meta-index pass. Subsequent sessions should default to UPDATING existing docs (especially
  STATE.md) rather than creating new ones.

### the reviewer Stage 1 ↔ 2026-05-10 research integration

The 2026-05-04 brainstorming with external reviewer an external reviewer (PR #22, still
draft) produced three high-leverage hypotheses (Reviewer-H1/H2/H3) that motivated
ADR 016 + ADR 017 (new) and refined ADR 002 / 004 / 006. The 2026-05-10
research synthesis covered six different hypotheses (R-H1 through R-H6) but
the results bear directly on whether the konsensu-side Stage 1 reformulations
of the reviewer's hypotheses hold up. Both hypothesis sets share the H1/H2/H3
numbering prefix; subsequent docs should use the reviewer-H vs R-H prefixes to avoid
confusion. The literal source-by-source mapping is captured in the auto-memory
entry `project_reviewer_research_integration_2026_05_10`.

Cross-thread integration verdicts:

- **Reviewer-H1 (achar OU validar?, konsensu reformulated to AND)** — VALIDATED
  by the 2026-05-10 cohort. R-H1's verdict (verifier-led with opt-in patch
  handoff) is the concrete product wedge for the reviewer's "find AND validate"
  framing. Greptile market data validates the verify-first wedge; CodeRabbit's
  verify→fix pivot validates keeping fix as opt-in (users demand action).
- **Reviewer-H2 (treinar IA pra ser judge, konsensu elaborated to F1×N curve)** —
  REFINED. The judge architecture is now concrete via R-H3-weak (typed
  internal program graph, never serialized topology in LLM prompts) plus
  R-H4 (cluster-and-propose, never auto-merge). The F1×N asymptote shape
  remains the right frame for benchmark evaluation; what was missing was a
  concrete arbiter design, which the 2026-05-10 research now supplies.
- **Reviewer-H3 (engineer-civil framing, konsensu extended to all-codebases)** —
  PARTIALLY REFINED. R-H2 contra-evidence (Atlassian 2022 study, Facebook
  engineering blog 2021, Chromium 2019 PR/spec split) falsifies the extension
  to non-engineering communities. The engineering-community subset (Rust
  RFCs, Python PEPs, Kubernetes KEPs, ADR-as-PR) is validated. The
  civil-engineer-signing-blueprint analogy in README survives but should
  narrow scope to engineering teams that already reason in PRs.

PR #22 unfreeze sequence (proposed for next session): add a `### Update
2026-05-10` block to PR #22 body capturing these integration verdicts;
append `§Update history` entries to ADR 002 / 004 / 006 / 016 / 017
referencing the cross-vendor evidence (operational per ADR 011, NOT
validation evidence); drop draft flag; squash-merge. Post-merge ADR
amendments lock the references for downstream Verdict V2 / konsensu init /
per-modality routing implementation work.

## 2026-05-10 evening → 2026-05-11 morning — Verdict V2 ships + first calibration data

### Release pipeline activation (v0.1.0 → v0.2.0)

The repo went from "no numbered release" to two tagged releases in <24h via release-please:

- **PR #45** added `release-as: "0.1.0"` pin to `release-please-config.json`. Without
  the pin, release-please defaults a 0.0.0-manifest repo to v1.0.0 regardless of
  `-pre-alpha` suffix (now captured as `reference_release_please_pre_1_zero_track`
  memory).
- **PR #46** (release-please bot) generated `v0.1.0` → merged → tag created.
- **PR #51** removed the sticky `release-as` pin (release-please was regenerating PR
  #49 forever otherwise). PR #49 was closed as stuck.
- **PR #52** (release-please bot) generated `v0.2.0` → merged → tag created,
  bundling the Verdict V2 trio + ADR 021.

### Verdict V2 trio (PR-A → PR-B → PR-C)

3-stage rollout of the V2 deliberator per ADR 021's partial supersession of
ADR 005's arbiter timing/shape semantics. Implemented in deep-work mode while
user was offline:

- **PR-A (#48) — foundation**: `VerdictV2` type in `lib/types.ts` + spec §3.7. Pure
  type addition; no runtime change yet.
- **PR-B (#50) — implementation**: V2 prompt + `lib/arbiter.ts` V2 dispatch path +
  `--use-verdict-v2` flag + sticky V2 header. **`lib/arbiter.ts` retained as file
  location** (not renamed to `deliberator.ts`) to avoid import-graph churn; V1 and
  V2 paths coexist inside, dispatched by `opts.useV2`. 14 new V2 unit tests. **V2 is
  opt-in via flag**; default remains V1 pending calibration.
- **PR-C (#53) — comparison framework**: `scripts/run-verdict-comparison.sh` runs
  the same diff through V1 and V2, emits side-by-side `comparison.{json,md}`.
  Framework doc `docs/research/2026-05-10-verdict-v2-comparison-framework.md`
  includes per-PR matrix template, §6 jq aggregation, §7 observational results
  placeholder, ADR 011 framing (operational only, NOT validation).

### V1↔V2 first batch (N=10, 2026-05-11 03:12–07:08 UTC)

Executed against `zero_cost` preset on 1 smoke + 9 batch PRs (4 in-repo +
5 cross-repo PoeAltCrafter). Captured in PR #58 §7 fill-in. Headline findings,
none of which fire ADR 021's pre-committed falsifiers:

- **V1 over-approval pattern**: V1 returned `approve` on 9/9 batch PRs. V1
  confidence stuck at exactly 0.85 in 7 of 9 runs — strongly suggests prompt-
  template default + convergence-downgrade (PR #34) clearing the ADR 005 binary
  gate too aggressively. V1 baseline is structurally biased toward approval at
  this fleet+preset combination and is **too noisy to compare against** for
  V2 default-flip decisions. Saved as `project_v1_over_approval_pattern_2026_05_11`
  memory.
- **V2 differentiation**: V2 emitted `block_pending_fixes` on the 2 largest
  cross-repo PRs (pac-76 +1056, pac-78 +2428) where V1 approved. Hypothesis (not
  tested): larger diffs accumulate enough cross-vendor findings that
  convergence-downgrade cannot demote them all to single-lineage. V2's per-round
  deliberator then surfaces blocking findings V1's gate had cleared.
- **V2-only verdict**: 1/10 (smoke halt case). With N=1 no replication, this
  point estimate is uninformative; the framework's primary metric (per §3.4)
  lands at 10% in this dataset but the 95% CI is ±~19%.
- **Cluster-assembly stochasticity**: the smoke run (`smoke-pr-31`) showed V1
  halt + V2 converge on the SAME diff because V2 had 2 rate-limited providers
  changing cluster assembly. Captured as `project_smoke_v1_v2_divergence_2026_05_11`
  memory. **N=1 per PR is genuinely noisy**; N>1 replication is the right next
  experiment.

### Init CLI track (Phase 1 + Phase 1b in parallel agents)

Two background agents in isolated worktrees overnight:

- **PR #54 — Phase 1 (scaffolding)**: `konsensu-init.ts` entrypoint +
  `lib/init.ts` pure logic (argv parsing, output-dir resolution, public-repo
  gate, gh-repo-view JSON parsing) + 38 unit tests. Pure/IO separation enables
  testable pure functions without mocking. Drift warning for runner version
  deferred to Phase 2 (a documented gap vs spec §1).
- **PR #57 — Phase 1b (4 flags on consensus-review.ts)**: `--pr <n>` (synthesizes
  URL from `$GITHUB_REPOSITORY` or `gh repo view` fallback), `--preset <name>`,
  `--enable-autofix`, `--max-rounds <n>` (range [1, 10]). 34 unit tests.
  **Behavior change**: `--enable-autofix` is opt-in; default flips to review-only.
  Two internal scripts (`run-mini-baseline.sh`, `run-verdict-comparison.sh`)
  updated in the same commit to preserve full-loop behavior. Other in-tree
  callers (`auto-review-poealtcrafter.sh`, `konsensu-review-pr.sh`,
  `poealtcrafter-cloud-free.yml`) verified literally to already pass
  `--review-only` explicitly — unaffected.

### M4 calibration spec + first records

Reframed from the original "validate ADR 021 falsifiers" to **continuous
deliberator efficiency catalog**: every V2 production run produces a training-
corpus record; once OSS fine-tune candidates arrive (per ADR 002 H2), same
inputs re-run produce A/B comparison records on the same input keys.

- **PR #55 — M4 spec + extraction script + 9 seed records**: spec at
  `docs/specs/2026-05-11-m4-deliberator-efficiency-design.md` (10 sections);
  `scripts/extract-deliberator-record.sh` + `extract-all-deliberator-records.sh`
  (idempotent JSONL emission); 7 new tests. 9 records pre-extracted from
  smoke-pr-31 + 4 batch runs into `corpus/deliberator-records/v1/`.
- **PR #56 — SWE-Bench Verified seed corpus**: 29 of 30 PRs stratified 5×6
  categories (security/perf/logic/refactor/API/test-coverage). Test-coverage
  shortfall (4 of 5) documented — SWE-Bench Verified's `patch` vs `test_patch`
  separation means 0/500 fix-patches touch only test files. Keyword-matching
  categorization with priority tie-break; `seed=11052026` random sample; full
  audit log at `corpus/seed/swe-bench/_categorization.jsonl`.

### Operational lessons captured (this session)

- **Release-please pre-1.0 track**: bot defaults 0.0.0 → 1.0.0 regardless of
  `-pre-alpha` suffix. Fix is `release-as: "0.1.0"` in config, REMOVE after target
  ships (sticky pin regenerates the same release PR forever). Saved as
  `reference_release_please_pre_1_zero_track` memory.
- **GitHub Actions `pull_request:` default types** exclude `ready_for_review`.
  PR #22's draft→ready transition didn't fire CI; required an empty
  `--allow-empty` commit. Saved as `reference_github_actions_pull_request_types`
  memory.
- **Cluster-assembly stochasticity confounds N=1 comparison**: rate-limit drops
  in cloud_free providers change which providers contribute findings, which
  changes cluster assembly, which changes which clusters convergence-downgrade
  demotes, which changes the gate state. Smoke `smoke-pr-31` is the worked
  example.
- **`runs/` is gitignored; structured extraction is the right corpus layer**:
  raw artifacts in `runs/` are transient (large, gitignored, can evaporate on
  cleanup). M4 spec §Storage formalizes `corpus/deliberator-records/` as
  the committed, structured, persistent corpus layer.

### State at 2026-05-11 morning session end

- **Main HEAD**: `c3c7ebb` (PR #52 v0.2.0 release merge).
- **Tags**: `v0.0.0-p6`, `v0.1.0`, `v0.2.0`.
- **Open PRs**: 5 awaiting review — #54 (init Phase 1), #55 (M4 spec),
  #56 (SWE-Bench seed), #57 (init Phase 1b), #58 (V1↔V2 §7 fill-in). Plus a
  6th in flight (this STATE.md + journey update PR).
- **Tests at last batch baseline**: 346 pass / 0 fail / 1066 expects across 36
  files (pre-PR-#54 + pre-PR-#57). Post-merge tests would be ~425 combined
  (per agent reports; not yet run locally for the merged combined state).
- **Worktrees**: main + 3 agent worktrees from this session (PR #54/55/57 agents;
  #56 already cleaned via post-completion) + permanent fixtures.
- **M4 corpus state**: 9 records in `corpus/deliberator-records/v1/` (smoke +
  4 batch); needs re-extraction post-PR-#55-merge to capture remaining 5 batch
  runs. 29 SWE-Bench PRs in `corpus/seed/swe-bench/`.
- **Memory entries added this session**: 2 new project memories
  (`project_smoke_v1_v2_divergence_2026_05_11`,
  `project_v1_over_approval_pattern_2026_05_11`). Prior session added 2 more
  (`project_konsensu_v2_positioning_post_research`,
  `project_reviewer_research_integration_2026_05_10`).
- **Total OpenRouter spend**: ~$0 marginal (batch ran on cloud_free providers;
  subscription-amortized claude/opus arbiter). Per ADR 002 §Cost.
- **Subscription/local marginal**: $0.

### State at prior session end (2026-05-10, preserved for continuity)

- Main HEAD: `773c47b` (PR #42 final fix commit; trailing fix-up of PR #41 STATE.md
  metadata in PR #43 if it lands).
- Open PRs: #22 only (draft, ADR 016/017 awaiting the reviewer Stage 2; user decided in this
  session to resolve solo without external review — fix-up commit pending in next session).
- Worktrees: 7 still on disk (review-runner is a permanent fixture; 6 others are
  session-specific worktrees that can be cleaned up when their branches are deleted from
  origin).
- Total session OpenRouter spend: $0.108 (mistral $0.022 + deepseek-r1 $0.019 + grok
  $0.067 + llama-paid $0.001).
- Subscription/local marginal cost: $0.
