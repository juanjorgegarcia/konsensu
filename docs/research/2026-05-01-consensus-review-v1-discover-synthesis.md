# consensus-review v1 — Discover Phase Synthesis

> Multi-vendor research synthesis informing the spec at `docs/specs/2026-05-01-consensus-review-v1-design.md` (to be written).
> Sources: 5 cross-vendor probes (claude-sonnet, opencode, copilot, codex, ollama). Probe d6 (openrouter) failed on free-tier rate limit; d1 (gemini) still in flight at synthesis time.

## 1. Executive Summary

`consensus-review v1` is the thin orchestrator that turns Octopus's parallel-invocation primitive into a **bounded, escalation-aware code-review pipeline**. The five-probe synthesis converges on three high-leverage v1 decisions:

1. **Aggregate via union of all P0/P1 findings + a finding-consolidation step**, not majority voting (no calibration data yet to weight providers; union maximizes recall while a consolidation pass collapses overlap).
2. **Severity normalization through structured-attribute re-scoring**, not ordinal label mapping (P0/P1 mean different things across vendors; calibrate from category × code-path × scope independent of model labels).
3. **Direct CLI dispatch per provider**, not via `orchestrate.sh probe-single` (Octopus's invocation layer has Windows-platform fragility; konsensu owns CLI invocation, Octopus stays the lineage/preset config source of truth — empirically validated this session by 4 patches needed to make probe-single work end-to-end).

V1 ships a structured finding schema, deterministic dedupe, single-agent fixer informed by a consolidated finding plan, Opus 4.7 arbiter (with documented same-lineage caveat), and OTel-conventional telemetry. V1 does NOT auto-merge, auto-commit, treat the arbiter as ground truth, or store raw code/prompts in telemetry by default.

## 2. Key Findings (ranked by impact)

### 🔴 KEY-1 — Holistic findings have no file:line anchor and are silently dropped by Jaccard dedup
*(claude-sonnet, codex)*

The most striking Spec R H1 finding — Moonshot Kimi K2.6 flagging "watchdog files completely missing from diff" on PR #29 — has no `(file × line ±3 × category)` key. Under naive Jaccard deduplication, it falls through. **The findings most likely to be cross-lineage unique are the ones the system most easily drops**.

**Mitigation in v1**: structured finding schema flags `is_holistic: true` for findings without file:line anchor; these route through a separate aggregation path (typically: surface verbatim if any provider raised it, no dedup attempt). Alternative: lift the dedup key to "category + scope" for these.

### 🔴 KEY-2 — Convergence theater: severity downgrade without actual fix
*(claude-sonnet, copilot)*

Round 1 reviewer flags P0. Round 1 "fix" inserts `// TODO: sanitize` comment, no actual sanitization. Round 2 reviewer sees the TODO and re-classifies as P2 "unresolved technical debt". Convergence criterion (no P0/P1 remain) passes. Bug ships. **The hardest failure mode to detect because it satisfies both the threshold AND a same-lineage arbiter.**

**Mitigation in v1**: arbiter prompt instructed to verify fix substance (not just presence of changes); for mechanically-verifiable classes (test failures, type errors, lint violations), require CI oracle pass before counting as resolved; surface "downgrade without code change" as a structured warning to the arbiter.

### 🔴 KEY-3 — Multi-reviewer → single-fixer priority conflict needs an explicit consolidation step
*(claude-sonnet, copilot, codex)*

Five reviewers flag the same auth gap with three architecturally-conflicting fixes: extract-to-service, inline validation, repository-pattern. Fixer (single LLM call) picks one based on position bias / verbosity bias (Zheng et al., 2306.05685). Result: non-deterministic, non-reproducible patches.

**Mitigation in v1**: insert a finding-consolidation step between aggregation and fixer. One LLM call reads the full finding set, produces a prioritized + conflict-resolved fix plan, hands that to the fixer. Adds one invocation, removes a class of failure. Echoes LLM-Blender's "generative fusion" pattern (Jiang et al., ACL 2023, 2306.02561) adapted from generation to fix-instruction synthesis.

### 🟡 KEY-4 — Same-lineage Opus arbiter inherits reviewer blind spots
*(claude-sonnet, opencode)*

`zero_cost` preset includes Claude-Sonnet (and frequently Claude as parent). Final arbiter is Opus 4.7. Same Anthropic family. The exact P0s the family missed in Spec R M3 (Kimi's spec-violation, Qwen's promise-handling, DeepSeek's daemon-crash) are the ones the arbiter is least equipped to surface as missing.

**Tension with free-first**: Eastern-lineage arbiter (Kimi K2.6, DeepSeek-V3) requires either Ollama local (capability ceiling) or OpenCode Zen (cost ceiling). No clean free + capable + orthogonal answer. **V1 spec should document this preset-dependent caveat explicitly** rather than imply uniform arbiter quality. Per-preset arbiter doc string: zero_cost = "Anthropic-lineage arbiter; same-family bias acknowledged; cross-lineage diversity preserved at reviewer layer".

### 🟡 KEY-5 — Cost-per-finding metric is uncomputable from `zero_cost` preset
*(claude-sonnet, codex)*

OAuth-CLI providers (Claude Pro, ChatGPT Plus, Gemini, Copilot) don't expose token counts. The "cost per finding" chart envisioned in ADR 006 as the killer publication artifact requires paid API access for exact counts. Tokenizer-based estimation works approximately but breaks if providers compress context internally.

**Implication for v1 telemetry**: capture wall-clock latency, finding count by severity, response length (bytes / approx tokens via tokenizer estimate), error/timeout events. Document "exact token counts unavailable for OAuth-CLI tier" as a known telemetry gap that must be filled by `max` runs for empirical chart production.

## 3. Themes & Patterns (where multiple sources agree)

| Theme | Sources converging | Concrete v1 implication |
|---|---|---|
| **Aggregation: union over intersection or majority** | claude-sonnet, opencode, copilot | Default to union of all P0/P1; document the precision-vs-recall asymmetry (false neg = prod incident, false pos = reviewer minutes — recall wins under trust framing of ADR 006) |
| **Structured finding schema is non-negotiable** | claude-sonnet, copilot, codex | JSON schema with: `provider`, `severity_raw`, `severity_normalized`, `category`, `file_path?`, `line?`, `is_holistic`, `confidence`, `dedupe_cluster_id`, `evidence`, `suggested_fix?` (suppressed before passing to fixer per KEY-3 mitigation) |
| **OTel GenAI conventions for telemetry, custom span attrs for ensemble** | copilot, codex, claude-sonnet | OTel spans: `gen_ai.request.model`, `gen_ai.usage.{input,output}_tokens`, `gen_ai.response.finish_reason`. Custom: `konsensu.run.id`, `konsensu.round.number`, `konsensu.reviewer.lineage`, `konsensu.finding.is_new` (cross-round), `konsensu.convergence.state` |
| **3-round cap is reasonable but anti-pingpong needs explicit history** | claude-sonnet, opencode, copilot | Pass round-history diff to fixer ("you introduced B while fixing A in round 1; you fixed B but reintroduced A in round 2; here is the original — start over"). Without this, the documented Self-Refine plateau (Madaan et al.) and self-correct failure (Huang et al., 2310.01798) reproduces each round |
| **Quorum / graceful degradation under provider dropout** | copilot, claude-sonnet | Define minimum quorum (e.g., ≥3 of N providers must respond) for aggregation to be considered valid. If quorum miss, escalate immediately (don't pretend fewer-vendor consensus is the same thing) |

## 4. Conflicts & Trade-offs (where sources disagree)

### Conflict 1: Should the fixer see reviewer-suggested fixes?

- **claude-sonnet**: NO. Fixer should receive findings (what is wrong) but suppress suggested fixes (how to fix it) to prevent suggestion anchoring — "the reviewers anchoring the fixer, not the fixer anchoring the reviewers".
- **opencode, codex**: implicit YES. Default flow includes suggestions in the fixer's context for efficiency.
- **Resolution for v1**: claude-sonnet's argument is structurally tighter. Suppress suggested fixes from the fixer's prompt by default; surface them only when the consolidation step (KEY-3) determines suggestions converge across providers (high-confidence signal). Cost: maybe a few percent worse fix quality on the 80% trivial case; benefit: removes a class of incorrect-confident-fix failures. Acceptable.

### Conflict 2: Severity normalization mechanism

- **claude-sonnet**: structural attributes (category × code-path × scope × specificity), independent of model-assigned labels.
- **codex**: deterministic mapping from raw → normalized scale, with both stored.
- **copilot**: heuristic + LLM classifier hybrid.
- **Resolution for v1**: store both `severity_raw` (provider's label verbatim) AND `severity_normalized` (konsensu-assigned). For v1, normalize via a small rule set (security category → at-least-P1; auth path → at-least-P1; test-only changes downgraded by 1; etc). Don't fine-tune a classifier yet — no labeled data. Document this is a v2 calibration target.

### Conflict 3: Eastern arbiter requirement

- **claude-sonnet**: arbiter MUST be from a lineage not in reviewer ensemble (else same-family contamination).
- **opencode, copilot, codex**: arbiter quality matters more than lineage diversity at this layer.
- **Resolution for v1**: respect the free-first constraint (ADR 002). Use Opus 4.7 for `zero_cost` preset; document the same-lineage caveat in the spec; offer a `--arbiter eastern` flag that switches to a Kimi/DeepSeek arbiter (paid) for high-stakes runs. Don't make Eastern arbiter the default — empirical question whether the diversity benefit at the arbiter layer outweighs the capability gap. Spec R v2 measurement target.

## 5. Gaps (what's still unknown)

| Gap | Why it matters | When to fill |
|---|---|---|
| Per-finding precision (Spec R H1 measured uplift, not precision) | Calibration weights, false-positive cost analysis | Spec R M4 — labeled dataset of 50 PRs |
| Variance across runs (single-sample per cell in M3) | Stochastic false-convergence risk (KEY-3 mitigation depends on this) | Spec R M4 — 3+ samples per cell |
| Cost-per-finding under paid `max` | The ADR 006 publication chart can't be produced from `zero_cost` alone | Run `max` preset on subset of M4 corpus |
| Adversarial prompt injection through PR code | Real attack surface when extending to external contributors (v2 use case) | Hardening study before public release |
| Cross-round dedup keying when fix shifts line numbers | "Round 1 finding at :50, round 1 fix inserts 10 lines, round 2 finding at :60 — same finding?" | Implementation detail; canonical block-hash + AST-level reference |

## 6. Priority Matrix

| Finding | Impact | Effort | Action |
|---|---|---|---|
| KEY-1 holistic findings flag in schema | High | Low | **MUST: ship in v1** |
| KEY-3 finding-consolidation step before fixer | High | Medium | **MUST: ship in v1** |
| KEY-2 arbiter checks fix substance | High | Medium | **MUST: ship in v1** (prompt design) |
| Structured finding JSON schema | High | Low | **MUST: ship in v1** |
| OTel telemetry conventions + custom konsensu span attrs | Medium | Medium | **SHOULD: ship in v1** |
| Quorum threshold for aggregation | Medium | Low | **SHOULD: ship in v1** |
| Round-history to fixer | Medium | Medium | **SHOULD: ship in v1** |
| Severity normalization (rule-based) | Medium | Medium | **SHOULD: ship in v1** |
| KEY-4 same-lineage arbiter caveat docs | Medium | Trivial | **MUST: document in spec** |
| KEY-5 cost-per-finding gap docs | Medium | Trivial | **MUST: document in spec** |
| `--arbiter eastern` flag | Low | Medium | DEFER to v2 (empirical question) |
| Calibrated weighting of provider votes | Low (no data) | High | DEFER to v2 (needs M4 dataset) |
| Cross-round dedup with line-shift handling | Medium | High | DEFER to v1.1 (implement basic, refine after smoke) |

## 7. Recommended Approach for v1 spec

### Pipeline shape (one entry point: `/consensus-review`)

```
1. read PR diff (gh pr diff)
2. resolve preset (lineages.json zero_cost; path-based override per ADR 007)
3. fan-out review (parallel, per-provider, direct CLI dispatch — NOT orchestrate.sh probe-single):
   for each provider in preset.providers:
     dispatch via {claude|codex|gemini|copilot} -p ... | curl OR | ollama run
   collect findings as structured JSON
4. aggregate:
   union of all P0/P1
   dedupe: cluster by (file × line ±3 × category) for anchored; passthrough for is_holistic
   normalize: apply rule-based severity adjustment
5. consolidate (single LLM call):
   read full finding set → produce prioritized fix plan, conflict-resolved
6. autofix (single LLM call):
   apply fix plan to working tree, commit as separate "konsensu/round-N-fix" branch
   suppress reviewer-suggested fixes from fixer prompt (use only consolidated plan)
7. round counter ++; if rounds < 3 AND P0/P1 non-empty, GOTO 3 (with round history)
8. converged (no P0/P1 OR rounds = 3 AND only P2/P3 remain):
   arbiter (Opus 4.7) reviews the patched diff + round history
   prompt instructs: verify fix substance; flag downgrade-without-change as warning
   arbiter approves → mark konsensu/v1-arbiter-approved label, do NOT auto-merge (per codex SHIP/AVOID)
   arbiter declines OR rounds=3 with P0/P1 → halt + post sticky comment + label konsensu-needs-review (delivery via Claude Remote channels)
9. emit telemetry (JSONL): per-provider span, per-round summary, final state
```

### V1 ships (codex SHIP/AVOID list adopted)

**SHIP**: structured finding schema, raw + normalized severity, deterministic dedupe, finding-consolidation step, fixer with round-history, arbiter verification (substance check), SARIF-compatible export, OTel telemetry, human-feedback capture (accepted/dismissed/fixed/stale/duplicate), `is_holistic` flag, quorum threshold, graceful provider degradation.

**AVOID**: fully autonomous merge blocking (only label), auto-committing fixes to PR branch (use stacked PR), treating arbiter output as ground truth (always preserve human override), storing raw prompts/code in telemetry by default (privacy), complex learned weighting before M4 feedback data, fine-tuned severity classifier without labels, Eastern arbiter as default (preset-dependent flag only).

### Telemetry minimum dimensions (codex)

`run_id, round_number, provider, model, prompt_version, severity_raw, severity_normalized, category, file_path_hash (NOT path, for privacy), is_holistic, confidence, latency_ms, input_tokens_estimated, output_tokens_estimated, dedupe_cluster_id, decision (passthrough|deduped_into|escalated), human_feedback (post-hoc field), arbiter_verdict, convergence_state (in_progress|converged|halted_for_review)`.

## 8. Sources

| Source | Provider | Output size | Contribution |
|---|---|---|---|
| 🔵 claude-sonnet probe-d7 | Claude Sonnet 4.6 | 17 KB | Most comprehensive: all 6 design questions, 12-gap risk matrix, KEY-1/2/3 analysis depth, Eastern arbiter tension, prompt injection vector |
| 🟢 opencode probe-konsensu-d4 | google/gemini-2.5-flash via opencode | 20.5 KB | Synthesis-style, contextualized to konsensu repo's empirical Spec R H1, walks each design question with advantages/disadvantages framing |
| 🟢 copilot probe-konsensu-d3 | GitHub Copilot CLI | 9.5 KB | Actionable: paper citations (Zheng 2306.05685, Huang 2310.01798, Chen FrugalGPT 2305.05176, Jiang LLM-Blender 2306.02561), prereq checklist, recommended experiments roadmap, M4 dataset proposal |
| 🔴 codex probe-konsensu-d2 | gpt-5.5 | 8.5 KB | V1 SHIP/AVOID lists adopted into §7. Telemetry schema dimensions adopted. Compliance citations (SOC 2, HIPAA, PCI DSS) inform privacy defaults |
| 🟠 ollama probe-konsensu-d5 | qwen2.5-coder | 6.9 KB | Generic but on-topic; Eastern lineage perspective on simplicity-vs-complexity trade-off; balance framing reinforced "v1 minimal" stance. ANSI noise in output (orchestrate.sh stripping issue, non-blocking) |
| 🌐 openrouter probe-konsensu-d6 | google/gemma-4-31b-it:free | FAILED (429) | Free-tier rate limit after smoke + 7-probe run. Acceptable for v1 — confirms quorum threshold (KEY theme) is essential since free-tier providers can vanish |
| 🟡 gemini probe-konsensu-d1 | gemini-3.1-pro-preview | 10 KB | Late-arriving, distinct contributions appended in §10 below |

## 9. Methodology

- **Workflow**: Octopus `flow-discover` skill, intensity=deep (build-fleet returned 7 perspectives across 6 model families)
- **Dispatch path**: direct `orchestrate.sh probe-single` per provider via Bash `run_in_background`, NOT via Agent subagent (subagent permission inheritance broke initial run; pivoted to parent-context Bash mid-session)
- **Octopus runtime fixes required mid-session** (4 patches — see `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md`): paid OpenRouter defaults, role-routing format, missing ollama/copilot provider mapping, env -i isolation incompatibility on Windows. Each fix surfaced as a silent-failure mode in the orchestrator — itself empirical evidence for the konsensu trust thesis.
- **Quorum**: 5 substantial results synthesized (skill minimum is 2). Two providers absent (openrouter rate-limited, gemini delayed) — material loss assessed as low; remaining 5 cover all 6 design questions with overlap.
- **Synthesis style**: themes-and-patterns-with-conflicts, then priority matrix, then concrete v1 pipeline. Format chosen for direct consumption by spec author (next: `docs/specs/2026-05-01-consensus-review-v1-design.md`).

## 10. Late additions from gemini d1

Gemini's probe arrived after initial synthesis. Distinct angles worth integrating:

### 10.1 The "Popularity Trap" — direct empirical validation of heterogeneity thesis

A late-2025 research finding (per gemini): **homogeneous ensembles (e.g., three GPT-4 instances voting) converge on syntactically plausible but semantically wrong answers**. Same-family models share inductive biases that survive majority voting — the appearance of consensus without the substance of correctness.

This is the missing piece for ADR 001's framing. Spec R H1 showed cross-lineage finds more bugs; the Popularity Trap finding shows **single-lineage actively manufactures false consensus**. Heterogeneity isn't just additive recall — it's structural protection against confidently-wrong agreement.

**V1 spec implication**: explicit `min_lineages` field in lineage config (not just provider count). A run with 5 Anthropic models and no Eastern voice should be flagged as susceptible to Popularity Trap regardless of token spend. (Already implicitly enforced by `zero_cost` preset structure; making it explicit in schema makes the property checkable.)

### 10.2 Deterministic Grounding — the 2026 production pattern

Production systems in 2025-2026 (Uber AutoCover, GitHub Copilot CLI Exploration agents, GitLab Agentic SAST) **don't trust LLM-generated fixes**. They pipe proposed fixes into deterministic engines: linters, CodeQL, compilers, test runners. GitLab's pattern traces data flows deterministically *before* a finding is surfaced to a human.

Maps onto KEY-2 (convergence theater) mitigation. For mechanically-verifiable failure classes:
- Test failures → require test pass before counting as resolved
- Type errors → require type-checker pass
- Lint violations → require linter pass
- Import / syntax → require parse success

For semantic bugs (SQL injection, spec violations) where no cheap oracle exists, Deterministic Grounding doesn't help and the arbiter remains the gate.

**V1 spec implication**: structured finding schema gets a `mechanically_verifiable: bool` field. When true AND a `verification_command` is provided (e.g., `pytest tests/test_x.py`), the round-3 convergence check requires the command to pass. This is a tighter signal than arbiter approval and removes a class of false-pass failures.

### 10.3 Production numbers (anchor for ADR 006 publication arc)

Concrete 2025-2026 production deltas worth referencing:

- **Anthropic internal** (March 2026): parallel reviewer agents + Verification Agent → review coverage 16% → 54%, false positive rate <1%
- **Rakuten** (2025-2026): LangGraph-based validators → complex feature migrations from 3-5 days to 7 hours
- **Uber AutoCover** (2025): saved 21,000 developer hours in 2025

These give konsensu's eventual paper concrete comparison anchors. The 16% → 54% Anthropic figure is mono-lineage; konsensu's claim is that cross-lineage adds meaningful precision-preserving recall on top.

### 10.4 Thinking-model arbiters

Industry shifted from instruction-tuned arbiters (Claude Sonnet, GPT-4) to "thinking" models (OpenAI o1, Claude 3.7, DeepSeek R1) — CoT reasoning lets the arbiter simulate execution paths, acting as pseudo-sandbox when real execution unavailable.

**V1 spec implication**: arbiter config field `arbiter_model` should default to a reasoning-tuned model. `claude-opus-4-7` is a thinking-mode-capable Anthropic model — appropriate default. Doc the upgrade path: when DeepSeek-R1 quality matches at a useful cost point, switch the `eastern arbiter` flag default.

### 10.5 Compliance / ZDR mode (additive to KEY-5)

ZDR (Zero Data Retention) deployment loses cognitive diversity (no Claude / OpenAI / Gemini cloud — strictly local Ollama) but guarantees regulatory compliance. **Consensus verdicts must be immutably logged** for SOC 2 audit ("who or what approved this code change").

**V1 spec implication**: `--zdr` flag at invocation: bypasses subscription CLIs and OpenRouter, dispatches only Ollama providers. Telemetry stays local. Consensus log written to repo-local `runs/<timestamp>/verdict.jsonl` with cryptographic hash of input, providers consulted, individual votes, final state. ZDR is opt-in, not default — but its possibility is part of v1 product positioning.

---

*Multi-AI Research powered by Claude Octopus*
*Providers (working): 🔵 Claude · 🟢 OpenCode · 🟢 Copilot · 🔴 Codex · 🟠 Ollama · 🟡 Gemini*
*Providers (failed): 🌐 OpenRouter (rate limit on free tier — confirms quorum threshold theme)*
