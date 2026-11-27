# Octopus → konsensu integration prototype: payload v0

**Date:** 2026-05-03
**Tracks:** [issue #12](https://github.com/juanjorgegarcia/konsensu/issues/12), [ADR 014](../adr/014-octopus-context-engine-konsensu-trust-gate.md) Mode 3 (consult/verify) prototype
**Scope:** dev workflow (Scope B per session terminology); not part of konsensu's product runtime
**Source labeling:** single-vendor — Claude Opus 4.7 + user, with Sonnet 4.6 sub-task for mechanical doc-rot audit. **No cross-vendor critique attached yet** → per ADR 014 §"verification rules," this artifact counts as **input context only**, not as evidence eligible to influence sequencing decisions.

## Purpose

Today's session asked: "what should we work on next? validate yesterday's decisions before implementing more." Answering required surveying repo state, reconciling stale handoff context with merged work, identifying live findings from konsensu's own meta-review of merged PRs, and choosing among competing threads.

This doc shapes that survey as a **prototype consult/verify artifact** rather than as ad-hoc notes. Reasons:

1. Issue #12 lists `octopus-context.json` schema (Mode 1, code-focused) as a deliverable. This doc is a worked example of a *different* shape — Mode 3 strategic-context — but the same overall integration. It exercises the artifact-shape question with concrete content rather than speculation.
2. Treating today's exploration as a tracked iteration of #12 gives every output a citable home rather than free-floating brainstorming.
3. Future iterations can attach multi-vendor critique as additional sections, upgrading this v0 from "input context" to "evidence eligible to influence quorum" per ADR 014.

## Schema notes (informal, v0)

ADR 014 §1 sketched a code-focused payload: `framework`, `build_tool`, `risk_areas`, `suggested_verification`, `confidence`. That fits Mode 1 (context pack injected before code review).

This doc demonstrates a different flavor — strategic-planning context for Mode 3 — with these sections:

| Field | Purpose |
|---|---|
| `repo_state` | Current branch / main / uncommitted / open PRs+issues snapshot |
| `punch_list` | Findings konsensu/Claude-bot caught in merged PRs that are still live in main |
| `governance_observation` | Cross-cutting policy/credibility gaps surfaced by the punch list, named as testable hypotheses |
| `external_context` | Stub linking to existing internal research + identifying gaps for future external survey |
| `doc_rot_delta` | Stale references / outdated framings flagged by mechanical audit |
| `strategic_questions` | Decision points the session is being asked to answer |
| `candidate_next_threads` | Competing work threads with for/against |
| `sequencing_thoughts` | Cheap-vs-expensive ordering observations |

Both schemas (Mode 1 code-context + this v0 strategic-context) can coexist; the relevant one depends on what konsensu was invoking Octopus *for*.

## repo_state

- **Branch:** `docs/provider-roles-boundary` — git refs ambiguous in this session (`git diff main HEAD -- README.md` empty; `git rev-parse main HEAD` returned same hash; needs fresh verification before any merge action).
- **Main HEAD includes (verified):** telemetry v1 (PR #11), validate-fix oracle / ADR 012 (PR #9), openrouter quorum / ADR 013 (PR #10), CWD isolation (PR #5), baseline xargs fix (PR #7), consolidate fixes (PR #6 — partial; see issue #8).
- **Open PRs:** #2 (release-please 1.0.0 — pending recompute), #13 (Octopus boundary docs / ADR 014 — open per `gh pr list`, but README diff against main is empty; status genuinely ambiguous).
- **Open issues:** #8 (consolidate SIGTERM root cause unfixed), #12 (this doc tracks).
- **Uncommitted on current branch:**
  - `consensus-review.ts` + `lib/sticky-comment.ts` + `lib/types.ts` — adds `--review-only` flag halting after review/aggregate/score, skipping consolidate/fix/arbiter. New `HaltReason` variant `review_only`.
  - `test/fixtures/bugsinpy/` — 7 real BugsInPy bugs (pandas, tqdm, youtube-dl) + manifest. Looks intentional.
  - `telemetry-research-only.patch` — 181KB, binary-ish; looks like debris (probably gitignore + delete).
- **Worktrees active:** 4 (`C:/tmp/konsensu-pr10`, `.worktrees/research`, `.worktrees/review-runner`, root). Three are on already-merged feature branches.
- **Stale local branches:** `konsensu/round-1-fix` (handoff noted unmerged), several feature branches post-merge.

## punch_list — findings from konsensu's own automated review of merged PRs, still live in main

Sweep methodology: read every PR comment from claude[bot] on merged PRs (#1, #3, #4, #5, #6, #7, #9, #10, #11). For each finding, verify against current source.

| # | Finding | Verified file:line | Severity by konsensu's own thesis | Status |
|---|---|---|---|---|
| 1 | `lib/fix.ts` empty catch on `verifyFix` (PR #11 first review) | `lib/fix.ts:215-218` | Would violate ADR 012 if unfixed | ✅ **resolved before merge** — now logs `[fix] verifyFix threw; treating as null: ...` |
| 2 | `consensus-review.ts` empty catch on `run-total` telemetry span (PR #11 first review) | `consensus-review.ts:617-619` | Silent drop of highest-signal span | ✅ **resolved before merge** — now logs `[telemetry] run-total span failed: ...` |
| 3 | All 5 dispatchers — silent JSON parse failure → `findings = []` (PR #5 review, "pre-existing in all 5 dispatchers") | `lib/dispatch-claude.ts:61` (confirmed; same pattern asserted across 4 others) | Violates ADR 009 silent-dropout rationale | 🔴 **OPEN** — and the new tests in PR #5 explicitly encode this as expected behavior, which is the worst-shaped form of "silent failure outliving its discovery" |
| 4 | ADR 007 line 24 inline parenthetical edit recording ADR 013 change (PR #10 review, "ADR 007 doc rot") | `docs/adr/007-two-presets-zero-cost-and-max.md:24` | Violates project's append-only ADR convention | 🟡 **OPEN** — partial fix landed; convention violation remains |
| 5 | ADR 010 (plateau halt) ↔ ADR 012 (replay outcome gate) composition undefined (PR #9 review) | n/a | Architectural gap; behavior on oracle failure unspecified | 🟡 **OPEN** — needs ADR amendment or new ADR (~015) |
| 6 | ADR 004 Status line missing "Partially superseded by ADR 009, ADR 014" (mechanical audit, today) | `docs/adr/004-octopus-as-runtime.md:1` (Status line) | Highest-traffic architecture doc with stale framing | 🟡 **OPEN** — readers who stop at ADR 004 build wrong mental model |

**Meta-pattern observation:** the live items (3-6) are the ones that escaped to main; the resolved items (1-2) were caught and fixed in the same PR cycle. The interesting one is #3, which has been flagged across 3 PRs (#4, #5, #11) and is now actively encoded as expected behavior in tests. That's not a tooling failure (the review *caught* it) — it's a triage/governance gap (the disposition was *ignore*, repeatedly).

## governance_observation — the disposition gap

Reviewing the punch list above reveals a pattern not captured by any existing ADR. konsensu's automated review **detected** items 3, 4, 5 — repeatedly, across multiple PR cycles. The credibility crack isn't in detection; it's in **disposition**: how the project decides what to do with a true-positive finding when the current PR's scope doesn't cover the fix.

| Finding | Detected by | Acknowledged | Acted on | Tracked |
|---|---|---|---|---|
| #1 `fix.ts` empty catch | claude-bot, PR #11 | yes (same PR) | yes | n/a |
| #2 telemetry empty catch | claude-bot, PR #11 | yes (same PR) | yes | n/a |
| #3 silent JSON parse | claude-bot, PRs #4, #5, #11 | yes ("pre-existing debt") | **no** (and now encoded as test-expected) | **no** |
| #4 ADR 007 inline edit | claude-bot, PR #10 | yes (partial fix) | partial | **no** |
| #5 ADR 010 + 012 composition | claude-bot, PR #9 | yes (in review comment) | **no** | **no** |
| #6 ADR 004 supersede note | mechanical audit, today | newly flagged | n/a yet | n/a yet |

The implicit policy in effect today appears to be: **"if the finding is pre-existing, defer indefinitely."** That has no mechanism to:
- Prevent the same finding being re-flagged in the next PR (cost: review noise, eventual learned-helplessness)
- Track the deferred backlog (cost: findings disappear from organizational memory)
- Ratchet on whether related future changes must address known-deferred items (cost: drift compounds)
- Set a cadence for periodic review of the deferred backlog (cost: forever-deferred-effectively-rejected without ever stating so)

**Distinguishing from neighboring ADRs:**

- **Not ADR 011** (self-validation prohibition: operational dogfood ≠ validation evidence). ADR 011 governs whether experiment results count as evidence. This question is about whether findings *already accepted as accurate* get acted on.
- **Not yesterday's deferred ADR-013-candidate** (when run-loop self-feedback is signal vs. noise — a within-run halt question per ADRs 010 + 011 + 012). This is a cross-PR, repo-level governance question with a different time horizon.

**Framing as a hypothesis trio.** The decision-shaped ADR captures the policy choice; the hypothesis below captures what the policy is operationalizing — useful for future falsification or comparison work. ADRs 011 + 014 + the proposed disposition ADR form a coherent set of *credibility hypotheses* about how trust erodes if not actively defended:

| ID | Hypothesis (what the ADR claims, in falsifiable form) | Operationalized by |
|---|---|---|
| **H-cred-1** | Operational dogfood (running konsensu on its own PRs) is *not* equivalent to validation evidence — confounded by selection effects, prompt overlap, and reviewer-effort drift. | ADR 011 |
| **H-cred-2** | A single-vendor synthesized review report is *not* equivalent to N independent multi-vendor sources — even when the synthesis is internally consistent. | ADR 014 |
| **H-cred-3** *(proposed)* | Detection of true-positive findings, without an explicit disposition policy, is insufficient to maintain trust at scale — implicit "pre-existing = defer" produces compounding governance debt that erodes the multi-vendor thesis from the inside. | ADR-tbd (the "ADR for finding-disposition policy" row in `candidate_next_threads` below; surfaced by `governance_observation`) |

These are testable: each predicts a specific failure mode whose absence would falsify the hypothesis. Each ADR makes the corresponding hypothesis *load-bearing* in konsensu's governance (the ADR becomes the contract for keeping the hypothesis defensible). When/if a hypothesis is falsified empirically, the ADR can be superseded with the data citation — the same product-why-plus-data-why structure that's already a project convention.

**Why naming this matters for konsensu specifically:** konsensu's product thesis is that multi-vendor review finds bugs single-vendor misses. If the project's own internal disposition policy implicitly answers "yes the bug is real, no we won't fix it" without tracking, that *is* the thesis being contradicted at the dogfood layer — exactly the kind of credibility crack ADR 014's evidence/synthesis distinction was drawn to prevent.

**Candidate framing for an ADR:** "Disposition policy for accepted-but-deferred review findings." Possible mechanisms (not pre-deciding):

- Auto-convert acknowledged-but-deferred findings into tracking issues at PR merge time
- Require explicit `defer: <issue-link>` markers in PR review responses, not implicit "pre-existing" dismissal
- Ratchet rule: PRs touching files with known deferred findings must address them or document why not (label-based exception)
- Cadence: periodic deferred-backlog review (monthly? per-release?) where items are converted to "won't fix" or scheduled

This deserves its own ADR slot. Item added to candidate_next_threads below.

## external_context (stub — independently searchable)

This section gives the briefing's hypotheses an explicit external-context anchor. **It is intentionally a stub today** — the full literature/market scan is a future research-doc deliverable, not an in-session task. The structure is fixed so future iterations can append into specific subsections without restructuring.

### existing internal context (link, don't duplicate)

- [`docs/research/cross-vendor-trust-survey-findings.md`](cross-vendor-trust-survey-findings.md) — 13-probe literature survey. Covers H1/H2 territory (cross-vendor finding diversity, trust-vs-capability gap, free-first cost basis viability). **Does not cover H-cred-3** (disposition policy / governance gap) — that's a gap.
- [`docs/research/2026-05-01-cli-and-model-inventory.md`](2026-05-01-cli-and-model-inventory.md) — runtime ground truth.
- [`docs/research/2026-05-01-consensus-review-v1-discover-synthesis.md`](2026-05-01-consensus-review-v1-discover-synthesis.md) — design-space synthesis (multi-vendor).
- [`docs/archive/2026-05/2026-05-03-master-dossie.md`](2026-05-03-master-dossie.md) — current dossier.

### gaps relative to today's hypotheses

| Hypothesis | Existing internal coverage | Gap |
|---|---|---|
| **H-cred-1** (dogfood ≠ validation) | Probe 11 (METR autonomy evals); ADR 011 rationale | Limited explicit literature on *operational* dogfood biases vs designed experiment biases |
| **H-cred-2** (synthesis ≠ N independent voices) | Probe 7 (ensemble methods); ADR 014 framing | Sparse on the *artifact-import* side — when is "Octopus said X" a citation vs evidence? |
| **H-cred-3** (detection ≠ disposition; needs policy) | **None** | Open question: is there published work on disposition-policy gaps in automated review? Code-review tools (PR-Agent, CodeRabbit, Greptile, Sweep), governance-as-code, ratchet rules in CI, deferred-finding tracking patterns? |

### candidate external sources to scan (for a future iteration)

- **Academic:** Devin postmortem write-ups, METR autonomy task evals, SWE-bench Verified adoption telemetry, code-review-effort literature, multi-LLM ensembling papers, software-engineering governance and technical-debt-management research, deferred-defect lifecycle studies.
- **Market / tools:** PR-Agent, CodeRabbit, Greptile, Sweep, Aider, Cody review, Coderabbit's "incremental review" pattern, Octopus's own consensus mechanisms, GitHub's `auto-merge` + ratchet rules, Linear/Jira deferral patterns for true-positive findings.
- **Adjacent practices:** static-analysis tool baselines (where teams accept N pre-existing findings then ratchet new ones), Google's "monitoring as TODO ratchet" pattern, OSS projects with explicit "stale finding" policies.

### independent search anchors

For future agents/researchers picking up this work without rereading the full briefing, useful query starting points:

- *"automated code review disposition policy deferred findings"*
- *"static analysis ratchet pre-existing"*
- *"multi-LLM ensemble code review precision recall"*
- *"governance as code review finding lifecycle"*
- *"silent failure detection vs disposition triage"*

### explicit todo for v1+

When this briefing iterates to v1 (multi-vendor critique attached), one of the cross-vendor tasks should be: *"survey what existing tools/research say about each of the three hypotheses; flag any prior work that falsifies, supports, or complicates them."* That output lands either back into this section or into a dedicated `docs/research/2026-05-NN-credibility-hypotheses-external-survey.md`.

## doc_rot_delta (Sonnet audit, 2026-05-03)

15 findings across `CLAUDE.md`, `docs/00-journey.md`, `docs/adr/004-octopus-as-runtime.md`, `docs/adr/007-two-presets-zero-cost-and-max.md`, `docs/adr/README.md`, `docs/specs/2026-05-01-consensus-review-v1-design.md`, `docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md`, `docs/research/2026-05-01-consensus-review-v1-discover-synthesis.md`, `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md`.

Grouped:
- **2 convention violations** — ADR 004 + ADR 007 missing supersede notes (item #6 above + item #4 above).
- **7 stale facts** — CLAUDE.md says "11 ADRs" (now 14); CLAUDE.md says active preset is `zero_cost` (now `konsensu_openrouter_proto` per ADR 013); ADR 004 README index title still says "multi-vendor runtime"; spec ASCII diagram + filesystem layout hardcode `zero_cost`; implementation plan status says "planned (not started)" when phases have shipped.
- **4 stale framings** — "thin orchestrator," "Octopus's parallel-invocation primitive" appear in CLAUDE.md, design spec, discover-synthesis, ADR 004 body. All predate ADR 009/014.
- **2 stale next-steps** — CLAUDE.md and journey doc still describe `consensus-review` v1 spec as "next deliverable" when most of the surface has shipped through PRs 1-11.

**Riskiest item:** ADR 004 Status line. It's the architecture doc readers hit first; missing supersede note actively misleads.
**Second-riskiest:** CLAUDE.md (auto-loaded every session — three stale facts compound).

**Suggested split:** one PR for the two convention violations (~5 lines total, restores append-only invariant). One PR for the stale facts/framing (touches ~5 files, mechanical updates). Research-doc framings can carry "Note: superseded framing" footnotes rather than rewrites.

## strategic_questions (user-picked validation targets)

1. **ADR 014 boundary.** Does the framing survive once we actually try to consume Octopus artifacts? Are the 4 integration modes overlapping or genuinely distinct? **(This very doc is a partial answer — Mode 3 in practice.)**
2. **`--review-only` flag design** (uncommitted). Open Qs: HaltReason vs ExitMode axis? Sticky-comment behavior? Composition with `--mock` and `--replay-providers`? Counts as meta-konsensu trial corpus?
3. **Next-thread choice after PR #13.** Issue #12 (already in motion) vs `consensus-review` v1 spec vs ADR-on-self-feedback (deferred from yesterday's handoff). Note: `consensus-review` v1 surface is ~80% shipped already through PRs 1-11; the spec would be partly retroactive.
4. **Issue #8 hypothesis A** (env-strip `CLAUDECODE`/`AI_AGENT` before `Bun.spawn`). Verifiable in 30 seconds. Empirical, not debatable.
5. **Disposition policy for accepted-but-deferred findings** (newly surfaced — see `governance_observation` above). Should this become an explicit ADR with a mechanism (auto-issue-creation, ratchet rule, cadence), or stay implicit? If implicit, what's the contract? This is policy-shaped, not code-shaped.

## candidate_next_threads

| Thread | For | Against | Cost |
|---|---|---|---|
| Verify PR #13 actual state (merged or not?) | Unblocks all downstream sequencing | None — must do first | 1 min |
| Convention-violation fix PR (ADR 004 + ADR 007 supersede notes) | Restores ADR convention; cheap; mechanical | Not blocking | ~10 min |
| Stale-fact / framing fix PR (CLAUDE.md + spec + journey) | Removes drift from auto-loaded files | Touches ~5 files | ~30 min |
| Issue #8 env-strip probe | 30-sec experiment; unblocks meta-konsensu trials inside CC sessions | Hypothesis A could fail (then need plan B) | ~1 min |
| Open PR #14 with `--review-only` | Self-contained workaround for #8; doubles as meta-konsensu trial #3 candidate | Has open design Qs | ~30 min after design Qs settled |
| Fix punch-list #3 (silent JSON parse across 5 dispatchers) | Loudest live self-violation of konsensu's own thesis | Touches all 5 dispatchers; non-trivial test changes | ~2-4 hours |
| Resolve ADR 010 + 012 composition (punch #5) | Real architectural gap | Less urgent than live bugs; no current callers hit the gap | ~ADR-sized |
| `consensus-review` v1 spec write-up | CLAUDE.md "next deliverable" | Mostly retroactive after PRs 1-11; would document existing surface, not design new | ~half-day |
| Continue #12 (this work, attach multi-vendor critique) | Already in progress; small marginal cost | Self-perpetuating if we don't end the iteration | ~1-2 hours |
| ADR for finding-disposition policy (newly surfaced, see `governance_observation`) | Names the credibility crack the punch list reveals; cheap to draft as ADR-only (no code) | Policy ADRs are easy to write but hard to enforce without tooling — risk of becoming aspirational | ~1-2 hours for ADR; tooling later |

## sequencing_thoughts

- **Cheapest first:** verify PR #13 state → run #8 probe → land convention-violation PR. All under 30 minutes combined. Unblocks several downstream items.
- **Issue #8 probe before punch-list #3:** if `--review-only` is the workaround, we want to ship it before fixing #3 so meta-konsensu trial #3 can validate the dispatcher fix.
- **Punch-list #3 (silent JSON parse) is the loudest credibility issue.** Fixing it is the single highest-signal action we can take to align konsensu's behavior with its own thesis. But it's not the cheapest.
- **The disposition-policy ADR is the cheapest way to address the *governance* layer of the same credibility issue.** Even before any specific finding is fixed, naming the policy gap reduces the risk of the same pattern repeating across the next 10 PRs. Could land alongside or before the punch-list-#3 code fix.
- **`consensus-review` v1 spec is mostly retroactive.** Writing it now would document existing surface rather than design new. Not bad, but lower marginal value than fixing the live bugs.

## verification (per ADR 014 Mode 3 rules)

- ✅ Source labeled (Claude Opus 4.7 + user; Sonnet 4.6 sub-task)
- ✅ Command/timestamp recorded (filename date)
- ✅ Single composite source — no claim of multi-vendor independence
- ✅ Output mappable to a clear schema (this doc's section structure)
- ❌ Cross-vendor critique not yet attached
- ❌ No raw provider artifacts hashed/stored (none invoked)

**Conclusion:** this v0 artifact serves as **input context, not as merge evidence**. To upgrade to "evidence eligible to influence quorum," the same payload would need to be processed through konsensu's direct dispatchers (claude / codex / gemini) and synthesized.

## next iteration (if useful)

1. Dispatch this v0 payload to direct dispatchers (claude-via-Agent or codex / gemini) with an open critique prompt. Capture each as a labeled raw artifact.
2. Compare critiques to find where vendors disagree on punch-list priorities — the disagreement itself is signal.
3. If the comparison is informative, that's the empirical hook for ADR 014 Mode 4 (comparison mode). Promote to v1.
4. If the consult/verify pattern looks worth investing in: decide adapter / MCP client / CLI wrapper (#12 deliverable #4).
5. Either way, comment summary back on issue #12 and link this doc.

## cross-references

- [Issue #12 — Octopus context engine + konsensu trust gate research](https://github.com/juanjorgegarcia/konsensu/issues/12)
- [ADR 014 — Octopus as context/workflow engine; konsensu as evidence trust gate](../adr/014-octopus-context-engine-konsensu-trust-gate.md)
- [ADR 009 — konsensu owns CLI invocation](../adr/009-konsensu-owns-cli-invocation.md)
- [Issue #8 — consolidate SIGTERM root cause](https://github.com/juanjorgegarcia/konsensu/issues/8)
- [PR #13 — Octopus integration boundary docs](https://github.com/juanjorgegarcia/konsensu/pull/13)
