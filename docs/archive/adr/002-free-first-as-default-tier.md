# ADR 002: Free-first as default tier; paid as opt-in upgrade

**Status:** Accepted — temporal scope clarified 2026-05-04 (free-first is v0/v1 default; H2 proprietary arbiter trigger documented; see §Update history)
**Date:** 2026-05-01 (initial); 2026-05-04 (temporal scope clarification)

## Context

Multi-LLM ensembling is computationally expensive at paid-API pricing. Frontier-API ensemble at GPT-5 + Opus + Gemini-3-Pro pricing would cost ~$0.20–$1+ per provider per code review — a 6-vendor ensemble approaches several dollars per PR. At meaningful PR volume, this becomes a business-case blocker even when the technical thesis (cross-vendor consensus catches more bugs) is correct.

The alternative substrate consists of:
- **Subscription-amortized OAuth CLIs** — Claude Pro, ChatGPT Plus, Gemini Advanced, GitHub Copilot Pro. Same flagship models as paid API; subscription cost paid regardless; effective marginal cost per call is $0 up to quota.
- **Open-weight Eastern models via Ollama** (Qwen-Coder, DeepSeek-Coder, GLM, Mistral, Devstral) — locally hosted, $0 marginal, ZDR-compatible.
- **OpenRouter free tier** — Poolside Laguna (purpose-built coding agent), Owl Alpha (1M ctx), Google Gemma 4, NVIDIA Nemotron, Tencent Hy3, inclusionAI Ling 1T, MiniMax M2.5 free, etc.
- **OpenCode Zen free tier** — Trinity, Nemotron Super, Hy3, MiniMax M2.5, Ling 2.6 Flash.

Spec R M3 evidence: the validating fleet was almost entirely subscription-amortized + Ollama. The +444% uplift was **achieved at $0 marginal cost** on real PRs.

## Decision

konsensu's **default operational tier is `zero_cost`** — 16 providers spanning 13+ distinct lineages, all $0 marginal. Paid frontier APIs (`max` preset) are **opt-in upgrades** for tail performance, used only when:

- Critical-path PR (e.g., security/payment paths) where the cost of a missed bug exceeds the cost of paid escalation
- Empirical telemetry shows a specific paid model adds findings the free fleet misses

The methodological premise: "free-first solving is not a budget compromise; it is the substrate that makes ensembling economically viable."

### Temporal scope (clarified 2026-05-04)

This decision establishes free-first as the **operational default for konsensu's v0/v1 thin-layer architecture**. It is **not** a permanent commitment to zero paid compute or zero IP investment at all layers indefinitely.

**Why this matters:** the 2026-05-04 an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) surfaced **H2 (Proprietary Judge Moat)** — konsensu's long-term defense is plausibly an arbiter proprietário fine-tuned on the M4 calibration dataset (Llama/Qwen base + "Erros Correlacionados de Fronteira" annotations), replacing the current Opus 4.7 arbiter dependency. If H2 activates, the arbiter layer requires:

- Compute for fine-tuning (one-time, paid)
- Hosting for inference (recurring, paid)
- Neither fits the `kuroboto_zero_cost` preset

Free-first thus survives intact for the **review** layer (multi-vendor invocation across OAuth CLIs, OpenRouter free, Ollama) but may not survive for the **arbiter** layer at v2+.

**Trigger to revisit:** publication of M4 calibration ablation table at `docs/research/2026-XX-XX-m4-calibration-results.md` showing fine-tuned OSS arbiter F1-score approaching Opus 4.7 within ε on tractable N (per H2 falsification criterion in `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §3 H2). On positive trigger:

- Possible new ADR introducing tier `konsensu_proprietary_arbiter` (paid compute for fine-tune + hosting), distinct from existing `kuroboto_max` (paid frontier API access)
- ADR 002 may require explicit supersede acknowledging the v2+ paid-compute reality at the arbiter layer

**On negative trigger** (H2 falsified — F1 plateau below Opus 4.7 - ε across the N ablation): free-first remains intact at all layers; ADR 002 stands as written.

**Reversibility cost:** low for this clarification (no operational change today); high for a future supersede that introduces paid compute (requires training pipeline, hosting infrastructure, billing model).

## Consequences

**Positive:**
- Per-PR cost approximates $0; budget no longer gates ensemble depth or frequency
- ZDR-compatible mode possible (Ollama-only ensemble)
- Cost-per-finding metric becomes a strong differentiating publication chart vs paid-only baselines

**Negative:**
- Subscription quota limits create rate-limit risk at high PR volume per machine
- OAuth CLI providers retain right to change ToS or block headless usage; brittle dependency
- Paid-only tail tasks (long-horizon planning, novel synthesis) are not in scope for default mode — must explicitly opt in

**Neutral:**
- Empirical validation of "free matches paid on review tasks" is itself a research contribution; if false, the product downgrades to "paid-also-an-option" — not collapse

## Empirical citation

- Spec R M3 delta-report — most P0 findings in the dataset came from non-paid voices (Ollama DeepSeek-Coder 6.7B, OAuth-Kimi K2.6, Ollama Qwen-2.5-Coder)
- Public benchmark trend: open-weight gap to paid frontier compressed from ~30 points (early 2024) to single-digit (late 2025/early 2026) on standard code benchmarks
- See [Probe 13 in research findings](../research/cross-vendor-trust-survey-findings.md) for full citation thread
- 2026-05-04 — an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) — H2 (Proprietary Judge Moat) framed thin-layer free-first composition as v0/v1 tactical, not permanent strategic. §Temporal scope above formalizes the trigger condition for revisiting.

## Update history

### 2026-05-04 — Temporal scope clarification

**Trigger:** an external reviewer external review (`docs/archive/2026-05/2026-05-04-external-review-external-review.md`) — specifically H2 (Proprietary Judge Moat). the reviewer's question "o que faz seu produto não ser copiável?" highlighted that thin-layer free-first composition has no IP defense at the strategic level. His suggestion ("se você treinar uma IA para ser judge, passamos a falar de um produto proprietário") opened a path where v2+ konsensu plausibly needs paid compute for proprietary arbiter hosting.

**Pre-clarification gap:** ADR 002 declared `kuroboto_zero_cost` as default operational tier without temporal qualification. Read literally, it implied permanent commitment to zero paid compute at all konsensu layers. That reading is incompatible with H2's long-term moat path. The risk: future readers (or future me) interpret ADR 002 as a forever-binding zero-paid-compute rule, and either reject H2 prematurely or require ADR 002 supersede merely to consider H2 — when in fact H2 doesn't conflict with ADR 002's review-layer claim, only with a too-broad reading.

**Change scope:**
- §Decision: added subsection "Temporal scope" articulating v0/v1 vs v2+ split, with H2 trigger condition explicitly named.
- §Empirical citation: added an external reviewer 2026-05-04 reference with attribution scoping (H2 framing is the reviewer's; specific F1×N falsifier shape is konsensu-side elaboration).

**Why this is clarification, not supersede:** ADR 002's operational claim — free-first is the default during the v0/v1 thin-layer architecture — is **preserved**. What changed is making the temporal qualification explicit. No code, no preset, no current behavior shifts. The clarification protects against future readers interpreting ADR 002 as a permanent zero-paid-compute commitment.

**ADR 015 classification of the clarification:** [hybrid].
- The decision to split v0/v1 vs v2+ scope is **[value]** — a methodological choice about the temporal applicability of the rule.
- The H2 trigger condition (fine-tuned OSS arbiter F1 within ε of Opus 4.7 at tractable N) is **[hypothesis]** — testable via M4 calibration; falsifier explicitly named (F1 plateau below Opus 4.7 - ε across N ablation).
- Evidence pointer: M4 calibration ablation table (TBW) at `docs/research/2026-XX-XX-m4-calibration-results.md`.

**Provenance attribution:** the H2 framing ("treinar IA para ser judge = empresa de tecnologia / produto proprietário") is **an external reviewer's literal suggestion** during the 2026-05-04 conversation (transcript in `docs/archive/2026-05/2026-05-04-external-review-external-review.md` §1). The specific shape used to make H2 falsifiable (Llama/Qwen base, M4 dataset of "Erros Correlacionados de Fronteira", F1×N curve with asymptote-based falsifier) is **konsensu-side elaboration** post-conversation; the reviewer did not see or comment on M4 protocol specifics. See same doc §2 for the separation between the reviewer's points and konsensu's interpretation.

### 2026-05-10 — H2 architecture concretization from cross-vendor product-direction synthesis

**Trigger:** 2026-05-10 cross-vendor product-direction synthesis (`docs/research/2026-05-10-product-direction-hypothesis-tests.md`) tested 6 hypotheses across 13 perspectives spanning 10 LLM lineages with active contra-evidence search. Three of those verdicts (R-H1, R-H3, R-H4) jointly concretize the H2 trigger condition's target architecture — what the v2+ proprietary OSS arbiter would be a model swap *within*.

**Pre-update state:** §Temporal scope (2026-05-04) named H2 (Proprietary Judge Moat) as the trigger for revisiting free-first at the arbiter layer, with the F1×N falsification criterion. The measurement falsifier was specified; the target architecture of the OSS arbiter itself was not.

**2026-05-10 evidence (operational, per ADR 011):**
- **R-H1** (verifier-not-coder) — 10/11 cohort NUANCED → verifier-led with opt-in patch handoff is the supported product wedge.
- **R-H3** (typed program graphs for arbiter) — FALSIFIED for *serialized-graph-in-LLM-prompt* form (4 cohort FALSIFIED); NUANCED for *typed-internal-data-structure* form (7 cohort NUANCED).
- **R-H4** (root-cause clustering) — NUANCED-leaning-VALIDATED (4 VALIDATED + 7 NUANCED, 0 FALSIFIED) → cluster-and-propose suggestion layer; suggest-don't-auto-merge.

Combined: arbiter target architecture = verifier-led + typed internal program graph (not LLM-input-graph) + cluster-aware suggest-don't-decide. PR #40 (Verdict V2 spec, merged 2026-05-10) supplies the formal per-round deliberator within this architecture.

**Refinement scope (clarification, not supersession):**
- §Temporal scope: H2 trigger condition (F1 within ε at tractable N) unchanged. What's now concrete is the target architecture the OSS arbiter would replace Opus 4.7 *within*. Free-first at the review layer remains intact.
- §Empirical citation: appended 2026-05-10 cross-vendor synthesis reference.

**Stage 2 disposition:** the reviewer Stage 2 conversation did not occur. User 2026-05-10 decision: resolve solo, no the reviewer Stage 2. The 13-perspective cohort serves as cross-validation surrogate for the Stage 2 expectation. The architecture concretization is user-resolved + cohort-cross-validated, not the reviewer-confirmed.

**ADR 015 classification preserved as [hybrid].** The F1×N falsifier shape and Llama/Qwen base remain [hypothesis]. The 2026-05-10 architecture concretization adds [value] (target architecture choice) + [hypothesis] (whether the chosen architecture beats Opus 4.7 within ε is testable at M4 calibration time).

**Provenance attribution:** The H2 framing originates from an external reviewer 2026-05-04 conversation (proprietary judge moat). The 2026-05-10 architecture concretization is konsensu-side cohort aggregation; the reviewer did not see or comment on cohort outputs.

### 2026-05-14 — OpenAI Codex joins subscription-CLI substrate; metered SDKs forbidden by static check

**Trigger:** 2026-05-14 runner-host-platform brainstorm + verification of 2026 vendor pricing pages. OpenAI's `developers.openai.com/codex/pricing` (fetched 2026-05-14) confirms a structural shift since this ADR's original §Context was written: **Codex CLI is now included in ChatGPT Free / Go / Plus / Pro / Business / Enterprise plans** with 5-hour rolling quotas. ChatGPT Plus ($20/mo) covers 15-80 GPT-5.5 messages per 5h via `codex` CLI sign-in; no separate API spend. Pre-2026, `codex exec` consumed metered `OPENAI_API_KEY` credit — outside this ADR's free-first substrate. Post-2026, it's eligible.

**Pre-update state:** §Context's substrate enumeration listed "Claude Pro, ChatGPT Plus, Gemini Advanced, GitHub Copilot Pro" as subscription-amortized OAuth CLIs. That was aspirational for ChatGPT Plus — the CLI side (`codex`) was metered-API-only at the time. The list now matches reality on all four entries.

**Verified 2026-05-14 (all class-1 subscription-CLI as of fetch date):**
- `claude` CLI ↔ Claude Pro $17-20/mo / Max $100-200/mo (https://claude.com/pricing)
- `codex` CLI ↔ ChatGPT Free / Go $8 / Plus $20 / Pro 5x $100 / Pro 20x $200 (https://developers.openai.com/codex/pricing)
- `gh copilot` CLI ↔ Copilot Free (50 chat + 2000 completions / mo) / Pro $10 / Pro+ $39 (https://github.com/features/copilot/plans)
- `gemini` CLI ↔ Google AI Studio free tier API key (1500 RPD on `gemini-2.5-flash` per https://ai.google.dev/pricing); **class-2 free-tier-API**, not class-1 subscription (no `gemini` CLI subscription auth exists as of 2026-05).

**Refinement scope (clarification, not supersession):**

1. §Context substrate list — accurate as written. No change.
2. §Decision — operational policy unchanged. konsensu's default dispatch path uses (a) subscription-CLI subprocess, (b) free-tier API key over HTTP, (c) OpenRouter `:free` HTTP, (d) Ollama local. Never metered SDK.
3. **Enforcement added:** `test/no-metered-llm-imports.test.ts` (lands alongside `docs/specs/2026-05-14-runner-host-platform-design.md`) statically forbids imports of `@anthropic-ai/sdk`, `@anthropic-ai/bedrock-sdk`, `@anthropic-ai/vertex-sdk`, `openai`, `@openai/agents` from `lib/`, `scripts/`, and root `*.ts`. `import type` is exempt (compile-time only, no runtime cost). Verified empirically against `main` 2026-05-14: zero matches — every existing dispatcher already uses CLI subprocess (`Bun.spawn(["claude", ...])`, etc.).

**Why this is clarification, not supersede:** §Decision's free-first claim is **preserved**. What changed is (a) one provider crossed from class-3 metered into class-1 subscription-CLI in 2026, expanding the substrate, and (b) the dispatch invariant is now machine-checked instead of conventional.

**ADR 015 classification:** [value] — the lint-test enforcement is a methodological choice about how konsensu enforces the free-first default at the code-level boundary. The Codex pricing shift is empirically observed (not a hypothesis konsensu owns).

**Provenance attribution:** The pricing-shift verification was a 2026-05-14 Opus 4.7 brainstorm session with the user; specific page snapshots cited in `docs/specs/2026-05-14-runner-host-platform-design.md` §empirical_sources. The user-side trigger was discovery that ChatGPT Plus / R$100 covers Codex CLI subscription (page was unknown prior; user pointed Opus at it during the brainstorm).
