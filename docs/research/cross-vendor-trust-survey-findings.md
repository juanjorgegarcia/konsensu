# Cross-vendor LLM consensus for autonomous code agent trust — research synthesis

> Background research dispatched 2026-05-01 by parent agent. Sub-agent's WebSearch/WebFetch/Bash/Write tools were sandbox-denied; synthesis produced from local repo artifacts (high confidence) + training-data prior (knowledge cutoff Jan 2026, suffixed `[verify]`) + explicit research-gap notes. **Verify all `[verify]` citations before promoting findings into ADRs or external publication.**

## TL;DR

**1. The user's own Spec R M3 primary data is the strongest single piece of evidence in this entire survey.** Across 4 merged kuroboto PRs and 8 lineages (Anthropic, OpenAI, Google, GitHub-wrapped, Moonshot, Minimax, Alibaba, DeepSeek), the cross-lineage union surfaced **+71 unique P0/P1 findings on top of Anthropic's union of 16, a +444% uplift** [repo:research/cross-model-review-study/results/delta-report.md]. Pairwise Jaccard on (file × line ±3 × category) is ≤0.31 for almost every provider pair, with most pairs at 0.00–0.05. The signal is not noise: distinct training lineages produce **structurally non-overlapping** finding sets on real code. This is the regime academic ensemble-LLM literature predicts (diverse base learners → low correlated error) but, to my knowledge, **no published paper has run this experiment with the specific Western+Eastern OAuth-CLI provider mix the user assembled**. That is the publishable gap.

**2. The "trust" framing is defensible but contested.** The 2024–2025 literature on autonomous code agent adoption (SWE-bench Verified / METR autonomy-evals / Devin postmortems) converges on *verification cost dominates wall-clock benefit* — the bottleneck for production deployment is not mean accuracy but the human reviewer's inability to cheaply distinguish a good PR from a plausible-looking bad one. Strong adversarial framings include capability ceiling on long-horizon tasks (METR's "50%-success time horizon"), integration friction (Devin postmortems), explainability deficits. Cross-vendor consensus addresses *one* mechanism (correlated-error reduction) but is silent on capability ceiling and integration cost. Position the product accordingly.

**3. Free-first is empirically viable as a methodological premise, with specific tail caveats.** Open-weight Eastern models (Qwen-Coder, DeepSeek-Coder, GLM, Kimi K2) and Western OAuth-subscription tiers cover ≥80% of frontier-API quality at $0 marginal cost as of 2026-Q1 — *and crucially*, the Spec R primary data shows the **delta findings come disproportionately from the cheap end of the stack**: zen-kimi-k2.6 produced 20 findings on PR #29 (vs Claude-Opus 2, Claude-Sonnet 7); ollama-qwen2.5-coder caught a P0 missed by every Anthropic model on PR #29. The "paid frontier as opt-in upgrade" framing holds empirically for the *quality-gate* use case, while paid frontier remains preferable for the *generative* use case. Architect: **free ensemble for verification, paid escalation only for generation tail-risk**.

---

## Probe 1 — Trust as root cause for autonomous code agent adoption

**State of the field (three threads):**

**Thread A — Capability benchmarks treat correctness as the metric, then discover correctness is necessary-but-insufficient for adoption.**
- *SWE-bench* (Jimenez, Yang, Wettig, et al., Princeton, ICLR 2024, arxiv:2310.06770 [verify]) introduced the canonical "patch real GitHub issue" benchmark. *SWE-bench Verified* (OpenAI, 2024 [verify]) hand-curated 500 tasks to remove ambiguous specs.
- *HumanEval* (Chen et al., OpenAI, arxiv:2107.03374 [verify]) and *MBPP* (Austin et al., arxiv:2108.07732 [verify]) remain function-level baselines.
- Frontier scores climbed from ~13% (Devin demo, Mar 2024) to >70% on SWE-bench Verified by Q4 2025 [verify trend in METR/Vellum]. Yet adoption telemetry from public sources (GitHub Octoverse, Stack Overflow Developer Surveys) shows *AI-suggested code accepted* plateaued well below benchmark accuracy — capability improved faster than trust did.

**Thread B — Trust calibration as a distinct construct.**
- Kadavath et al., *Language Models (Mostly) Know What They Know*, Anthropic 2022, arxiv:2207.05221 [verify] — LLMs can self-report confidence with non-trivial calibration on factual QA, but calibration **degrades** under chain-of-thought / agent settings.
- Selective prediction / abstention literature treats trust as "knowing when to defer".
- For code: *CodeBLEU* and *pass@k* capture surface-level correctness; neither captures whether the developer should ship the patch.

**Thread C — Production agent postmortems.**
- Devin/Cognition launch + Answer.AI's "Devin reviewed" April 2024 [verify]: recurring pattern "the agent confidently completes a wrong task and the human can't tell" — *trust* failure, not *capability* failure.
- METR's "Measuring AI Ability to Complete Long Tasks" (Kwa, West, et al., 2025 [verify]), the "50% time horizon" paper: agents succeed at tasks taking a human ≤N minutes with ≥50% probability; N doubles every ~7 months; variance is enormous task-to-task → per-task verification required.

**Operational definition (proposed):**
> **Trust** = the marginal cost (in human reviewer-minutes) required to verify an autonomous-agent output to the same confidence the reviewer would have for a same-LOC patch from a known-good human collaborator. A trust-improving intervention reduces this marginal cost. An ensemble that surfaces +444% unique P0/P1 findings is trust-improving iff precision on those extra findings exceeds reviewer per-finding triage cost. **Open question: precision not measured in M3** (no human ground-truth). M4 should add it.

**Research gap:** Most published trust-calibration work targets *factual QA* or *single-turn generation*. Trust calibration for *multi-step autonomous code agents operating on a codebase* is documented gap — closest published work is SWE-agent / SWE-bench analysis which measures pass-rate, not reviewer verification cost. **Maturity: academic theory mature; production-grade measurement is not.**

---

## Probe 2 — Solution mechanisms to increase LLM trust

| Approach | Canonical citation | Empirical effectiveness on code | Compute cost | Industrial maturity |
|---|---|---|---|---|
| Chain-of-Thought | Wei et al., NeurIPS 2022, arxiv:2201.11903 [verify] | +5–15% reasoning, modest on code | 1× tokens | Universal |
| Self-Consistency | Wang et al., ICLR 2023, arxiv:2203.11171 [verify] | +10–20% with majority vote of N | N× tokens | Mature |
| Self-Refine | Madaan et al., NeurIPS 2023, arxiv:2303.17651 [verify] | +5–20%; **mixed for code** | 2–3× tokens | Moderate |
| Reflexion | Shinn et al., NeurIPS 2023, arxiv:2303.11366 [verify] | +10–20% on agent tasks | 3–5× tokens | Moderate |
| Tree of Thoughts | Yao et al., NeurIPS 2023, arxiv:2305.10601 [verify] | Strong planning, modest code | 5–50× tokens | Low |
| Multi-agent debate | Du et al., ICML 2024, arxiv:2305.14325 [verify] | +5–20%, same-vendor cross-instance | 2N× tokens | Low–moderate |
| Mixture-of-Agents | Wang/Together AI 2024, arxiv:2406.04692 [verify] | SOTA AlpacaEval 2 / MT-Bench via OSS ensemble | High | Low–moderate; **OSS-friendly** |
| LLM-as-Judge | Zheng et al., NeurIPS 2023, arxiv:2306.05685 [verify] | Strong correlation with human preference; **biased** | 1× per judgment | High |
| **Cross-vendor consensus** | **Research gap — no canonical paper** | **Spec R M3: +444% unique P0/P1** [repo] | N×, $0 if subscription-amortized | **Low — kuroboto novel** |
| Formal verification adjuncts | Lemur (Wu et al., ICLR 2024 [verify]); Leandojo [verify] | Strong where applicable, narrow | High dev cost | Low |
| Constitutional AI / RLAIF | Bai et al. Anthropic, arxiv:2212.08073 [verify] | Improves harmlessness; alignment not code-trust | Train-time | High inside Anthropic |

**Synthesis:**
- **Self-refinement plateaus, ensemble compounds.** Huang et al., *LLMs Cannot Self-Correct Reasoning Yet*, arxiv:2310.01798 [verify] — single-model self-refinement does not reliably improve once base is strong; failure-to-correct correlates with same blind spot that produced the original error. **Ensembles of distinct base learners do not have this failure mode** — classical bagging/stacking insight.
- **Same-vendor multi-instance ensembles partially work** (Self-Consistency, same-model debate) due to stochastic decoding, but correlated-error problem persists: same training corpus → same systematic blind spots.
- Cross-vendor consensus thesis rides the bagging insight: diverse base learners → low correlated error → high ensemble gain. Spec R M3 confirms empirically for code review.

**Research gap:** Clean apples-to-apples comparison of (a) Self-Consistency N=10 single model, (b) Multi-agent debate same vendor N=3, (c) Cross-vendor union N=3, on a real code-review corpus with human ground-truth, **does not appear in published literature** as of training cutoff. Closest is Du et al. 2024 — same-vendor reasoning, not code review.

---

## Probe 3 — Cross-vendor consensus gap analysis

**What is published:**
- *Mixture-of-Agents* (Wang et al., Together AI, arxiv:2406.04692 [verify]) — closest published artifact. Mixes Qwen-1.5-110B, WizardLM, LLaMA-3-70B, Mixtral, dbrx — explicitly cross-vendor / cross-lineage open-weight — reports SOTA on AlpacaEval 2.
- *FrugalGPT* (Chen, Zaharia, Zou, arxiv:2305.05176 [verify]) and *LLM-Blender* (Jiang et al., ACL 2023, arxiv:2306.02561 [verify]) — cross-vendor routing for cost; observe accuracy gains too.
- *More Agents Is All You Need* (Li et al., arxiv:2402.05120 [verify]) — ensemble-size scaling; diminishing returns within single family.

**What is not published:**
- A controlled head-to-head of (Western frontier × Eastern open-weight) ensembles on **code review** with **per-finding precision** — research gap. Spec R M3 is, to my knowledge, the first open dataset of this exact comparison.
- *Cultural/training-corpus* blind-spot differentials — plausible-but-untested in public literature.

**Spec R M3 primary data summary** [repo]:
> **Aggregate**: cross-lineage adds **+108 findings** (vs Anthropic union 36), of which **+71 P0/P1** (444% over Anthropic critical baseline). **H1 supported** — cross-lineage union adds 444% unique P0/P1 vs Claude-only baseline (target ≥20%).

Pairwise Jaccard on (file × line ±3 × category) for PR #29 [repo]:
- claude-opus × claude-sonnet: 0.13 (within Anthropic — moderate overlap)
- claude-opus × codex: 0.25 (highest cross-lineage overlap)
- claude-sonnet × kimi-k2.6: 0.13
- claude-sonnet × gemini: 0.00
- copilot × everything: 0.00
- kimi × minimax × qwen: ≤0.04

**Striking observation**: within-lineage overlap (Anthropic-Anthropic = 0.13) is **comparable to or lower than** several cross-lineage overlaps. Same-lineage variance is high enough that "cross-lineage is qualitatively different" is not free. But many cross-lineage pairs converge to ~0 — finding *different bugs*. That is the moat core.

**Western vs Eastern qualitative split** (from Spec R [repo]):
- **Moonshot Kimi K2.6** flagged P0 spec violation on PR #29 ("Watchdog implementation files completely missing from diff") that no Anthropic model surfaced. Holistic finding requiring reasoning over diff manifest vs spec — different cognitive mode than line-level bug detection.
- **Alibaba Qwen-2.5-coder** flagged P0 promise-handling bug on `lifecycle.ts:192` no Western frontier caught.
- **DeepSeek-Coder 6.7b (local Ollama)** flagged P0 daemon crash on PR #19 — smallest (7B), cheapest model.

Caveats from spec [repo]: "Single run per (provider, PR) — variance not measured. Real significance requires N≥3. No human ground-truth labels — precision/recall not computed."

**Research gap (highest-leverage publishable in this entire survey):** Spec R v2 with (a) N≥3 per cell, (b) human ground-truth precision labels, (c) corpus extended to ≥30 PRs, (d) Western vs Eastern explicit split, would be a credible workshop/preprint. The OAuth-CLI subscription-amortization trick (the user's `cli-provider.cjs`) is what makes cost tractable; academic groups with API access only face 100× cost wall.

---

## Probe 4 — Measurement frameworks and benchmarks

**Code-task benchmarks:** SWE-bench / SWE-bench Verified / SWE-bench Lite (Princeton + OpenAI), HumanEval / HumanEval+ (Liu et al. 2023 hardening), MBPP / MBPP+, LiveCodeBench (Jain et al. 2024, arxiv:2403.07974 [verify]) date-stratified for contamination, BigCodeBench (Zhuo 2024 [verify]), ClassEval, CRUXEval (Gu 2024, arxiv:2401.03065 [verify]), RepoBench/RepoEval, TerminalBench, METR HCAST.

**General reasoning/safety adjacent:** BIG-bench (Srivastava 2022 [verify]), HELM (Stanford CRFM), lm-evaluation-harness (EleutherAI — *the* standard), OpenAI Evals, BBH/MMLU-Pro/GPQA.

**Production observability for LLM systems:** LangSmith, Langfuse (OSS), Helicone (OSS proxy), OpenLLMetry / OpenInference (OpenTelemetry semantic conventions for LLM spans), Arize Phoenix (OSS, embedding drift + LLM eval), W&B Traces / Weave, **promptfoo** (what Spec R uses).

**Agent-specific eval:** AgentBench (Liu et al., ICLR 2024, arxiv:2308.03688 [verify]), WebArena/VisualWebArena, SWE-agent harness, OpenHands eval suite.

**Metrics that matter for this product:**

| Metric | Definition | Why | Source target |
|---|---|---|---|
| Pass@k on SWE-bench Verified | Standard | Capability ceiling | Public leaderboard |
| Per-finding precision | TP / (TP+FP) on human-labeled review | Trust calibration | **Must measure ourselves** |
| Per-finding recall | TP / (TP+FN) vs ground-truth | Coverage | **Must measure ourselves** |
| Cross-lineage Δ unique P0/P1 | Spec R M3 metric | Moat metric | Repo |
| Calibration ECE | Expected Calibration Error | Self-reported trust | Standard |
| Time-to-convergence | Wall-clock to ensemble verdict | UX | Production telemetry |
| Cost per finding | $ / unique-P0 surfaced | Free-first business case | Production telemetry |
| Reviewer-minutes saved | Δ human review time vs no-ensemble | Adoption | A/B test |

**Research gap: cost-per-finding** is underexplored in academic literature (assumes paid API). User's free-first thesis makes this metric ~zero on marginal call — publishing cost-per-finding alongside precision/recall makes a striking chart that reframes debate from "which model is best" to "which ensemble is cheapest per unit of trust delivered".

---

## Probe 5 — Market state for autonomous coding products

**Western — agent-mode IDEs/CLIs:** Cursor (Anysphere), Cline (OSS VS Code), Aider (OSS CLI, git-aware), Continue, Plandex, OpenHands (formerly OpenDevin), Devin/Cognition (closed cloud), GitHub Copilot Workspace/Coding Agent, Copilot Chat/Edits, Claude Code (Anthropic; suite includes Ultrareview, Ultraplan, Routines, Channels, Sandboxing, /autofix-pr [repo:docs/competitive-landscape.md] — **Ultrareview is mono-lineage Claude-only**), Codex Cloud (OpenAI).

**Western — code review/PR quality:** CodeRabbit, Greptile, Qodo (formerly Codium), Diamond/Graphite Reviewer, Sourcery.

**Eastern — open-weight model providers:** DeepSeek (DeepSeek-V3, DeepSeek-R1 reasoning, DeepSeek-Coder; MIT for many), Alibaba Qwen (Qwen-2.5, Qwen-2.5-Coder 32B rivals GPT-4o on HumanEval [verify], Qwen-3; Apache-2.0 many), Moonshot AI Kimi (K2/K2.6 referenced in Spec R; long-context), Zhipu GLM/ChatGLM (GLM-4/5), 01.ai Yi (Yi-Coder; less prominent 2026), Baichuan, MiniMax (M2/M2.7 in Spec R; long-context, agent), Baidu ERNIE (closed), Tencent Hunyuan (emerged stronger 2025–2026 [verify]).

**Benchmarks they cite:** Almost all cite HumanEval, MBPP, LiveCodeBench, SWE-bench, MATH, MMLU. Few publish trust/calibration metrics. Same for Western players — capability dominates marketing.

**Where each falls short on trust:**
- **Devin/Cognition**: closed-loop autonomy with poor introspection.
- **Cursor/Cline/Aider**: human as trust gate. No ensemble verification.
- **Ultrareview**: mono-lineage [repo] — fleet of reviewers but all Claude. Correlated blind spots by construction.
- **CodeRabbit/Greptile/Qodo**: single-model review (typically GPT-4 family). Same correlated-blind-spot issue.
- **Eastern providers**: ship the model, not a trust framework.

**Where the user's product lands:** competitive matrix [repo] shows "cross-lineage review" as the only column where the user's product is uniquely ✅ — and as of M3, empirically validated (444% P0/P1 uplift). Position as **the trust layer that sits above whichever generative agent you use**, not as a generative agent itself.

---

## Probe 6 — Devil's advocate: stress-test the trust thesis

**Steelman alternatives:**

**A. Capability ceiling (METR framing).** "Adoption is low because agents can't reliably complete real tasks longer than 30 minutes; verification is downstream of capability." Strongest proponent: METR's 50%-success time-horizon paper [verify]. **Counter:** Spec R data shows even on tasks agents *can* complete (merged PRs!), reviewers benefit from cross-lineage triangulation. Trust and capability are orthogonal axes.

**B. Integration friction.** "Adoption low because agents don't integrate with Jira, Slack, IDE, deploy systems. Trust is fine; plumbing isn't." Strongest proponents: Devin postmortems, SO Developer Survey 2024. **Counter:** addressed by IDE+cloud players; orthogonal.

**C. Cost per task.** "Frontier APIs at $0.5–5 per agent task make autonomous deployment prohibitive at scale." **Counter:** the user's free-first thesis directly addresses this — cross-vendor consensus becomes upgrade only when marginal call is free.

**D. Debugging difficulty / explainability deficit.** "When agent does the wrong thing, you can't easily figure out why; even 95%-accurate agent is unusable in regulated contexts." **Counter:** cross-lineage review *partially* addresses this — disagreement between models is itself an explainability signal. Not a full answer; complementary.

**E. Organizational resistance.** Orthogonal to technical product; affects all agent products equally.

**F. Narrow task scope.** "Current agents excel only at narrow well-specified bug fixes; on greenfield design or ambiguous tickets they collapse." Strong proponent: METR variance. **Counter:** cross-vendor consensus helps *most* when task has multiple valid solutions and disagreement is informative — i.e. exactly the ambiguous-spec regime. **Pro argument, not against.**

**G. Lock-in / data-residency.** "Can't send code to multiple vendors for legal reasons." **Counter:** free-first stack includes Ollama (local); Ollama-only ensembles of Qwen + DeepSeek + Llama are valid. Ultrareview is **explicitly unavailable to ZDR orgs** [repo] — structural advantage for self-hosted ensembles in regulated industries.

**Scenarios where cross-vendor consensus does NOT help:**
1. Pure capability tasks where entire ensemble fails — for tail-difficulty *generation*, paid frontier remains preferable. Verification-side, not generation-side.
2. Latency-critical interactive flows (IDE autocomplete) — N× wall clock unviable.
3. Tasks with formal ground-truth (run the unit test; don't pay N× tokens to vote).
4. Highly-correlated ensembles ("different vendors" turns out cosmetic — all distilled from same teacher). Spec R lineage map intentionally avoids this.
5. Adversarial / prompt-injection settings where same poisoned input tricks all base models the same way. Open research area.

**Honest takeaway:** Trust thesis is **defensible but not unique**. Position as "one strong intervention on the trust dimension" rather than "the answer to all adoption". Pair the cross-vendor consensus claim with explicit acknowledgment of capability/integration/latency limits.

---

## Probe 7 — Self-elaboration / self-refinement deep-dive

| Technique | Paper | Mechanism |
|---|---|---|
| Chain-of-Thought | Wei 2022, arxiv:2201.11903 [verify] | Prompt for stepwise reasoning |
| Self-Consistency | Wang 2022/2023, arxiv:2203.11171 [verify] | Sample N CoTs, majority-vote |
| Self-Refine | Madaan 2023, arxiv:2303.17651 [verify] | Generate → self-critique → revise |
| Reflexion | Shinn 2023, arxiv:2303.11366 [verify] | Verbal episodic memory |
| Tree of Thoughts | Yao 2023, arxiv:2305.10601 [verify] | Branching search with self-eval |
| Constitutional AI / RLAIF | Bai/Anthropic 2022, arxiv:2212.08073 [verify] | Train-time critique loop |
| Self-Discover | Zhou 2024 [verify] | Compose reasoning structures task-by-task |
| Self-Debug | Chen 2023, arxiv:2304.05128 [verify] | Run code → read errors → fix |

**Empirical effectiveness on code:** Most-cited rebuttal — Huang et al., *Large Language Models Cannot Self-Correct Reasoning Yet*, arxiv:2310.01798 [verify] — without an *external* signal (ground-truth feedback, executed tests, separate critic), LLM self-correction often **degrades** on hard tasks. Failure-to-correct correlates with failure-to-solve.

For code, **Self-Debug** (Chen 2023 [verify]) works because external signal (test runner) is genuinely independent of the model. Pure-prompt self-refinement on code without execution shows mixed results.

**Failure modes:** confidence inflation on revised answers (inverse calibration); drift on long refinement chains; cost-blind (N-step refinement at 2–3× tokens often beaten by simple Self-Consistency at lower aggregate cost).

**Self-refinement vs cross-vendor consensus — additive or redundant?**

**Likely additive but with overlap.** Different failure modes:
- Self-refinement targets **stochastic generation noise** (model knows but produced a bad sample).
- Cross-vendor consensus targets **systematic blind spots in the training corpus** (model genuinely doesn't know).

Spec R M3 data is consistent: Anthropic models' internal disagreement (opus×sonnet Jaccard 0.13) is non-zero — there *is* stochastic/capability variance within Anthropic — but cross-lineage disagreement (most pairs ≤0.05) is much larger. Both layers contribute, cross-vendor dominates marginal P0/P1 uplift.

**Architecture implication:** in the new product, run self-refinement *within* each vendor (cheap if subscription-amortized), then cross-vendor union, then judge.

**Research gap:** Controlled ablation of (Self-Consistency only) vs (Cross-vendor only) vs (both) on held-out code-review corpus with human ground-truth — not published. Spec R v2 should include.

---

## Probe 8 — Documentation & reproducibility patterns for research-OSS

**Paper-companion repos:** *SWE-bench* (paper + leaderboard + harness + Docker reproducibility + HF dataset card + arxiv — "complete reproducibility bundle" template); *lm-evaluation-harness* (EleutherAI — task YAML schemas, versioned task definitions, citation per task); *BIG-bench* (Google + community); *HELM* (Stanford CRFM — versioned scenarios, evaluator metadata); *METR / Apollo Research* (publish per-task elicitation transcripts); *Anthropic safety paper companions* (lighter, sometimes notebooks).

**README structure (consensus):**
1. One-paragraph elevator pitch — question, answer, metric.
2. Headline result with chart.
3. Reproduction instructions (versioned, locked deps).
4. Dataset card.
5. Model card.
6. Citation block (BibTeX + CITATION.cff).
7. License clarity (CC-BY for data, MIT/Apache for code).
8. "What's not included" — caveats up front.
9. Contribution guide.

**ADR conventions:** Michael Nygard's original 2011 ADR template (Title / Status / Context / Decision / Consequences) — industry standard. Spotify ADR practice and ThoughtWorks radar are public references. **For a research product: pair each ADR with the empirical evidence citation that motivated it** ("decision X taken because Spec R M3 showed Y").

**Reproducibility checklists:** NeurIPS Reproducibility Checklist / ML Reproducibility Checklist (Pineau et al. 2020); Papers With Code reproducibility report; MLRC annual reports.

**Citation files:** `CITATION.cff` (GitHub-recognized) auto-generates "Cite this repository" button.

**Dataset/model cards:** Mitchell et al., *Model Cards for Model Reporting*, FAT* 2019 [verify]; Gebru et al., *Datasheets for Datasets*, CACM 2021 [verify]; HuggingFace card schemas as operational template.

**Pre-registration:** OSF (Open Science Framework) standard in social science; rare in ML but **a credibility multiplier for a controversial empirical claim** like "cross-vendor beats same-vendor". The Spec R spec [repo] already pre-declares H1/H0 with decision rule before running M2 — exactly the right pattern.

**Adoption gap (not research gap):** Very few code-quality research repos combine pre-registration + dataset card + reproducibility checklist + ADR. Doing so creates credibility moat distinct from technical moat.

---

## Probe 9 — Living-results: publishing ongoing telemetry citably

**Canonical patterns:**
- **HuggingFace Open LLM Leaderboard** — versioned eval runs, model cards, reproducibility via `lm-evaluation-harness`. v2 added freshness tracks after contamination/bench-hacking lessons.
- **Chatbot Arena (LMSYS)** — Elo-style human preference; citable via *Judging LLM-as-a-Judge* paper.
- **Papers With Code SOTA pages** — per-benchmark leaderboard + per-paper ablation.
- **LiveCodeBench / LiveBench** — date-stratified to mitigate contamination; release new tasks monthly.
- **METR autonomy evals** — preprints with companion charts; cite preprint for methodology, live page for current number.
- **W&B Reports** — operational dashboards, citable; less academic prestige but high reproducibility.
- **Streamlit / Observable / Datasette** — live dashboards.

**Pattern that fits this product — two-layer publication:**
1. **Static "methodology paper" preprint** on arxiv — design, pre-registered hypothesis, decision rule, dataset card. Cite for methodology.
2. **Living dashboard** at stable URL with versioned eval runs — cite "see live results at <URL>, run vN of YYYY-MM-DD" with run-id permalinks.

The Spec R harness (promptfoo + analyze.ts → delta-report.md) already produces both — the spec doc is methodology, the dated `eval-vN.json` + `delta-report.md` are citable runs. **Lift verbatim into the new product.**

---

## Probe 10 — Cross-vendor consensus benefits ACROSS the dev lifecycle

| Phase | Documented vendor variance | Cross-vendor likely net | Notes |
|---|---|---|---|
| **Spec writing** | High — vendors prefer different spec styles | **Net positive** for catching missing requirements; net noise on style | Cross-vendor for completeness check, not authoring |
| **Planning / architecture** | High — different decompositions | **Net positive** for surfacing alternatives, **net noise** for decision | Use as ideation, then human chooses |
| **Implementation** | Moderate — diverges on idioms, libraries | **Net negative** — N divergent implementations costs N× to merge | Single vendor for generation; cross-vendor for review |
| **Test design** | High — different edge cases | **Net positive** — Spec R precedent, test-gap findings unique to non-Claude lineages [repo] | Strong fit |
| **Code review** | **Confirmed +444% P0/P1 uplift** [repo] | **Net positive** | Spec R primary data |
| **Debugging** | Moderate — different cause hypotheses | **Net positive** for novel bugs, **net noise** for known patterns | Pair with execution feedback |
| **Refactoring** | High — different patterns preferred | **Net mixed** — useful for "is this safe", noisy for "what to do" | Same as implementation |
| **Documentation** | Moderate — different prose registers | **Net negative** for authoring, **net positive** for completeness audit | Single vendor draft + cross-vendor audit |
| **Scope estimation** | High — vendors estimate effort very differently | **Net positive** for variance band ("models say 1–8 hours") | Useful UX for triage |

**Synthesis:**
- **Generation phases** (implementation, refactoring, doc-writing): single vendor correct; cross-vendor adds merge cost.
- **Verification phases** (review, test design, completeness audit, scope estimation): cross-vendor adds value because divergence *is* the signal.
- **Hybrid phases** (planning, debugging): cross-vendor as ideation, single vendor as decision-maker.

Maps onto **role-based architecture**: divergence-positive roles (auditor, completeness-checker, test-designer, risk-estimator) get cross-vendor consensus; divergence-negative roles (implementer, refactorer, doc-author) stay single-vendor.

**Research gap:** Phase-level breakdown of cross-vendor benefit is not in published literature. All multi-agent debate / MoA / cross-vendor work targets reasoning or generation; phase-conditioned analysis is novel. Could publish as "where does cross-vendor consensus pay off" empirical note.

---

## Probe 11 — Compounding failure modes & trust propagation

**What the literature says:**
- **SWE-agent / Reflexion / ReAct lineage** — long-horizon agent error propagation documented. Reflexion (Shinn 2023 [verify]) introduces verbal episodic memory to recover from prior-step errors.
- **Cognitive Architectures for Language Agents** (Sumers et al., arxiv:2309.02427 [verify]) frames multi-step propagation formally.
- **AgentBench** (Liu 2024 [verify]) — error rates compound roughly multiplicatively over agent steps for current models.
- **ReAct** (Yao 2022, arxiv:2210.03629 [verify]) — interleaving reasoning and action reduces compounding because each action grounds next reasoning.
- **Voyager** (Wang 2023, arxiv:2305.16291 [verify]) — long-horizon Minecraft agent; skill library + iterative refinement help with long-horizon coherence.

**Propagation chain in code work:**
```
Spec ambiguity → Plan picks wrong abstraction
                       ↓
              Implementation hits dead end → Patches over symptom
                                                   ↓
                                      Tests miss real path → Reviewer rubber-stamps
                                                                  ↓
                                                            False-positive merge → tech debt + production bug
```

**Where intervention is most leveraged:** Empirically (drawing on Spec R qualitative findings [repo] where non-Claude flagged missing-files / spec-violation P0s on PR #29), the **highest-leverage intervention is at the spec→plan boundary** — earliest place ambiguity gets locked in. Cross-vendor consensus at spec-completeness check (Probe 10's "completeness audit" lane) prevents the entire downstream cascade.

**Second-highest leverage: PR review gate** — last cheap intervention before merge. Exactly where Spec R measured 444% uplift. Where ROI is fastest (Devin postmortem lesson: human reviewer is the bottleneck).

**Research gap:** Quantified per-stage error-propagation rates with and without cross-vendor intervention not in published literature. v2 study could instrument each stage of the kuroboto sleep workflow and measure delta. High-effort but publishable.

---

## Probe 12 — Eastern LLM landscape & cross-cultural ensembles

**Inventory (training-data prior — verify per-model spec sheets before publication):**

| Vendor | Model family | License (representative) | Notable for |
|---|---|---|---|
| DeepSeek | DeepSeek-V3, DeepSeek-R1, DeepSeek-Coder | MIT (V3, R1 weights) [verify per release] | Frontier reasoning at OSS license |
| Alibaba | Qwen-2.5, Qwen-2.5-Coder, Qwen-3 | Apache-2.0 for many sizes [verify] | Coder 32B at GPT-4o tier |
| Moonshot AI | Kimi K2, K2.6 (per Spec R) | Mixed [verify] | Long context (1M+), agent focus |
| Zhipu AI | GLM-4, GLM-5, ChatGLM | Mixed (some Apache) [verify] | Bilingual EN/ZH balance |
| 01.ai | Yi-1.5, Yi-Coder | Apache-2.0 (most) [verify] | Smaller community 2026 |
| Baichuan | Baichuan-M / 2 / 3 | Custom OSS [verify] | General; less coder focus |
| MiniMax | abab / M-series, M2.7 (per Spec R) | API-only mostly [verify] | Long context, agent mode |
| Baidu | ERNIE 4 | Closed | Limited Western OSS toolchain |
| Tencent | Hunyuan | Mixed [verify] | Emerged stronger 2025+ |

**Training-data composition differences (strong prior, low specificity):**
- Eastern models train on substantially more Chinese-language corpus (often 30–50% pre-training tokens) vs Western frontier (typically <5%).
- Code corpora mostly English-comment GitHub for both — likely *least* differentiated input layer.
- RLHF labeling pools differ: Western (Scale AI / Surge / in-house English); Eastern (in-house Chinese pools).
- Constitutional AI / RLAIF less used in Eastern stacks (tend toward larger SFT + DPO/RLHF).

**What this likely means for code-task blind spots (hypothesis, untested in published lit):**
- Eastern models may be **less RLHF-shaped on Western code style guides** (PEP-8, Google style), more willing to flag deviations Western models normalize away.
- Eastern models may be **more aggressive in flagging issues** because RLHF "be helpful by being honest about problems" weighs differently than Anthropic constitutional "be harmless by hedging" register.
- Spec R primary data **consistent with this**: Kimi K2.6 produced 20 findings on PR #29 vs Claude-Opus 2 [repo]. Volume difference real; *quality* (precision) of extra findings not yet measured.

**Availability paths (verify each):** HuggingFace Hub (most weights mirrored); OpenRouter (chat APIs, some free tiers); OpenCode Zen (Spec R Tier 2); Ollama (local for DeepSeek-Coder, Qwen-2.5-Coder, Llama); Together AI / Fireworks / DeepInfra (paid hosted); direct vendor APIs (typically cheapest paid).

**ToS / data-flow analysis (high-stakes — verify before user-facing recommendation):**
- Most Chinese vendor APIs reserve broad rights to log and train on inputs by default. Some offer enterprise/EU endpoints with stricter terms.
- Ollama local is the only path with **zero data egress** by construction.
- HuggingFace Inference Endpoints: standard handling, depends on endpoint type.
- For Western enterprise user: **default-safe stance is Ollama-local for Eastern models**; paid hosted only if provider offers explicit enterprise no-train tier. Western OAuth-CLI tier (Claude Pro, ChatGPT Plus) also has "may train on free-tier inputs unless opted out" caveats — same hygiene applies symmetrically.

**Empirical work on Western+Eastern ensembles:** Mixture-of-Agents (Wang/Together 2024 [verify]) — only published work I am confident mixes Eastern (Qwen) + Western (Llama, WizardLM) base learners, reports SOTA on AlpacaEval 2 / MT-Bench. **Code-task-specific Western+Eastern ensemble results: research gap.** Spec R M3 [repo] is, to my knowledge, the first empirical demonstration of structural finding-set non-overlap on real code review.

**Research gap:** Per-bug-class blind-spot map across Western vs Eastern lineages. Plausible, untested. Spec R v2 with categorized P0/P1 findings could produce publishable matrix.

---

## Probe 13 — Free-first hypothesis

**Direct evidence from Spec R M3 [repo] (strongest single piece of evidence):**
- Ensemble used in Spec R M3 included **only one paid API tier** (OpenCode Zen for Kimi/Minimax/GLM); rest is OAuth-CLI (Claude Pro / ChatGPT Plus / Gemini / Copilot) and Ollama local.
- Even *with the cheap stack only*, +444% P0/P1 unique findings vs Anthropic-only baseline.
- Ollama-local providers (DeepSeek-Coder 6.7B, Qwen-2.5-coder) **each surfaced P0 findings missed by every Anthropic model** [repo qualitative examples].
- **Architectural inference:** free-first is not a compromise; it's the *substrate that makes ensembling economically viable in the first place*. Paid-API-only ensemble at GPT-5 / Opus / Gemini-3-Pro pricing would cost ~$0.20–$1+ per PR review per provider. Free subscription-amortized + Ollama brings to $0 marginal.

**Indirect evidence from public benchmarks (verify trends):**
- DeepSeek-V3/R1 reportedly approached frontier reasoning at OSS weights early 2025 [verify].
- Qwen-2.5-Coder-32B approached GPT-4o on HumanEval at OSS weights [verify].
- "Open-weight gap" to paid frontier on standard benchmarks compressed from ~30 points (early 2024) to single-digit (late 2025 / early 2026) [verify trend; cite METR / Vellum / HF leaderboard].
- Subscription tiers (Claude Pro, ChatGPT Plus, Gemini Advanced, Copilot Pro) ship same flagship models as paid API in most cases, just rate-limited. **Effective per-call cost: $0 marginal up to quota.**

**Where paid frontier still wins (tail):**
- Long-horizon multi-step planning — paid frontier still has edge on SWE-bench Verified hardest splits.
- Novel synthesis (designing new algorithm vs reviewing existing code).
- Tool-use precision at scale — recent paid frontier has stronger function-calling.
- Latency and throughput for production loads.

**Threshold framing — two-tier product policy:**

| Use case | Default tier | Escalation trigger |
|---|---|---|
| PR review / quality gate / completeness audit | **Free ensemble** (OAuth-CLI + Ollama) | Optional: paid Claude Opus / GPT-5 as Nth voter for high-stakes PRs |
| Implementation / generation | **Single-vendor user choice** (often free Pro tier) | Manual escalation to paid Opus when stuck |
| Long-horizon planning | **Single paid frontier** (paid API or Pro) | None |
| Local-only / ZDR / air-gapped | **Ollama-only ensemble** | Cannot escalate by definition |

**Headline framing for product positioning:**
> **"Free-first solving is not a budget product; it is the only economically viable path to a credible cross-vendor consensus moat. Paid frontier remains the right default for tail generation tasks, but is opt-in here, not a prerequisite."**

This is a defensible empirical claim grounded in Spec R M3 + public benchmark trend. Strongest single piece of evidence in the survey for shaping product positioning.

**Research gap:** Per-task threshold curves — at what task difficulty does paid frontier add measurable trust beyond a free ensemble — not in published literature for code tasks. Spec R v2 could measure by including paid-frontier tier and oracle, then reporting P(unique-finding | tier) as function of task complexity. Publishable.

---

## Cross-cutting themes

**1. The Spec R primary data is the moat.** User already has the single most important piece of evidence: **+444% unique P0/P1 findings cross-lineage vs Anthropic-only on a real PR corpus, with a free-first stack**. Every other probe either (a) supports with prior art, (b) identifies the publishable gap around it, or (c) frames how to position. **Lead with primary data; treat prior literature as context, not foundation.**

**2. Trust = reviewer-cost reduction, not model accuracy.** Reframe every metric in terms of *reviewer-minutes saved per finding* or *cost-per-trusted-merge*. Published literature stuck on pass-rate; not what blocks adoption.

**3. Free-first enables, doesn't compromise.** OAuth-CLI subscription-amortization trick is structural advantage no academic group and no walled-garden vendor (Ultrareview, Codex Cloud) can match. Ultrareview is **mono-lineage by construction**; academic groups face 100× cost wall on real corpora. User uniquely positioned to publish.

**4. Verify ↔ generate role separation.** Cross-vendor consensus is verification-side. Generation stays single-vendor. Architect product as **trust layer above any generative agent**, not as generative agent itself.

**5. Pre-registration as credibility multiplier.** Spec R spec [repo] already pre-registered H1/H0 with decision rule **before** data collected. Rare in ML, high-credibility. Maintain pattern in new product's research arm.

**6. Existential risk: Anthropic ships cross-lineage Ultrareview.** [repo:docs/competitive-landscape.md] flags as primary collapse-risk for moat. Mitigation: ship + measure + publish *fast* before incumbent forecloses. Routine re-validation of competitor docs is operational, not strategic.

**7. Six remaining unknowns the user should fund (= v2 research program):**
1. Precision on the 444% extra findings (no human ground-truth in M3).
2. Variance across runs (single run per cell in M3).
3. Western vs Eastern qualitative split (large enough corpus to stratify).
4. Generalization beyond 4-PR kuroboto corpus (cross-repo validation).
5. Threshold curves for paid escalation (Probe 13 gap).
6. Per-stage error propagation with intervention deltas (Probe 11 gap).

Together these constitute a workshop paper or preprint and convert empirical claim from "interesting internal data" to "citeable finding".

---

## Bibliography / references

**Primary sources (this repo, verified by user)**
- `research/cross-model-review-study/results/delta-report.md` — Spec R M3, 2026-05-01
- `research/cross-model-review-study/README.md` — methodology
- `docs/specs/cross-model-review-delta-study.md` — Spec R full design with pre-registered hypothesis
- `docs/competitive-landscape.md` — competitive snapshot 2026-04-30 (re-fetched first-party docs)

**Academic prior (training cutoff Jan 2026 — `[verify]` URL before publication)**

*Multi-agent / ensemble*
- Du et al., *Improving Factuality and Reasoning in Language Models through Multiagent Debate*, ICML 2024, arxiv:2305.14325 [verify]
- Wang et al., *Mixture-of-Agents Enhances LLM Capabilities*, Together AI, arxiv:2406.04692 [verify]
- Jiang et al., *LLM-Blender: Ensembling LLMs with Pairwise Ranking and Generative Fusion*, ACL 2023, arxiv:2306.02561 [verify]
- Li et al., *More Agents Is All You Need*, arxiv:2402.05120 [verify]
- Chen, Zaharia, Zou, *FrugalGPT*, arxiv:2305.05176 [verify]

*Self-refinement / single-model*
- Wei et al., *Chain-of-Thought Prompting*, NeurIPS 2022, arxiv:2201.11903 [verify]
- Wang et al., *Self-Consistency Improves CoT Reasoning*, ICLR 2023, arxiv:2203.11171 [verify]
- Madaan et al., *Self-Refine: Iterative Refinement with Self-Feedback*, NeurIPS 2023, arxiv:2303.17651 [verify]
- Shinn et al., *Reflexion: Language Agents with Verbal RL*, NeurIPS 2023, arxiv:2303.11366 [verify]
- Yao et al., *Tree of Thoughts*, NeurIPS 2023, arxiv:2305.10601 [verify]
- Yao et al., *ReAct: Synergizing Reasoning and Acting*, ICLR 2023, arxiv:2210.03629 [verify]
- Chen et al., *Teaching LLMs to Self-Debug*, ICLR 2024, arxiv:2304.05128 [verify]
- Huang et al., *LLMs Cannot Self-Correct Reasoning Yet*, ICLR 2024, arxiv:2310.01798 [verify]
- Bai et al., *Constitutional AI*, Anthropic, arxiv:2212.08073 [verify]

*Calibration / trust*
- Kadavath et al., *LMs (Mostly) Know What They Know*, Anthropic, arxiv:2207.05221 [verify]
- Mitchell et al., *Model Cards for Model Reporting*, FAT* 2019 [verify]
- Gebru et al., *Datasheets for Datasets*, CACM 2021 [verify]

*Code benchmarks*
- Jimenez et al., *SWE-bench*, ICLR 2024, arxiv:2310.06770 [verify]
- Chen et al., *Evaluating LLMs Trained on Code* (HumanEval), arxiv:2107.03374 [verify]
- Austin et al., *Program Synthesis with LLMs* (MBPP), arxiv:2108.07732 [verify]
- Jain et al., *LiveCodeBench*, arxiv:2403.07974 [verify]
- Gu et al., *CRUXEval*, arxiv:2401.03065 [verify]
- Liu et al., *AgentBench*, ICLR 2024, arxiv:2308.03688 [verify]

*Agent / long-horizon*
- Sumers et al., *Cognitive Architectures for Language Agents*, arxiv:2309.02427 [verify]
- Wang et al., *Voyager*, arxiv:2305.16291 [verify]
- METR, *Measuring AI Ability to Complete Long Tasks*, 2025 [verify]

*LLM-as-Judge*
- Zheng et al., *Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena*, NeurIPS 2023, arxiv:2306.05685 [verify]

**Operational/industry references (`[verify]` for current URL):** Anthropic Claude Code suite docs (code.claude.com/docs/llms.txt — verified by user 2026-04-30); HuggingFace Open LLM Leaderboard (v2); LMSYS Chatbot Arena; Papers With Code; promptfoo (Spec R harness); LangSmith / Langfuse / Helicone / Arize Phoenix / OpenLLMetry; lm-evaluation-harness (EleutherAI); METR HCAST evals.

---

## Appendix — what the next research session should do (with web access)

Priority queue if a follow-up agent gets WebSearch / WebFetch unblocked:

1. **Verify every `[verify]` arxiv id** by fetching `arxiv.org/abs/<id>` and confirming title + authors. Replace with confirmed URL or correct id.
2. **Fetch SWE-bench Verified leaderboard 2026-Q1** to ground Probe 1's capability claims with current numbers.
3. **Fetch HuggingFace Open LLM Leaderboard v2** to confirm open-weight gap claim in Probe 13.
4. **Fetch Anthropic Ultrareview docs** at `code.claude.com/docs/en/ultrareview.md` to confirm mono-lineage claim still current.
5. **Fetch Mixture-of-Agents paper PDF** (Together AI) — closest published prior to Spec R; quote headline result + methodology.
6. **Search `cross-vendor LLM ensemble code review` / `multi-LLM PR review` on Google Scholar** to confirm or refute Probe 3 / 12 research-gap claim.
7. **Fetch METR's time-horizon paper** to ground Probe 6 capability-ceiling counter-argument.
8. **Survey CodeRabbit / Greptile / Qodo blog posts** for any public precision/recall numbers — useful baseline for Probe 4 / 5.
9. **Verify Eastern model licenses** (Probe 12) by fetching each model's HuggingFace card / GitHub README.

Estimated wall-clock for verification pass: 30–60 minutes with WebSearch/WebFetch enabled.
