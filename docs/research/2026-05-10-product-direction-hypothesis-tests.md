---
spec: product-direction-hypothesis-tests
version: v1.0
status: research synthesis (operational/exploratory per ADR 011, NOT validation evidence)
date: 2026-05-10
inputs: 13 perspectives — 3 Claude personas + 10 raw multi-vendor lineages
cost: $0.108 OpenRouter paid + $0 subscription/local
---

# konsensu Product Direction — 6-Hypothesis Test (cross-vendor synthesis)

## §0 Methodology

### Brief sent to all perspectives

Each perspective received the same six-hypothesis brief about a potential structural pivot for konsensu (multi-vendor LLM consensus framework for code review, pre-alpha, ~19 ADRs, ~50 doc files). The hypotheses are:

- **H1** — Verifier-not-coder positioning (drop auto-fix step entirely; only verify/suggest)
- **H2** — PR-of-anything as universal input shape (PR-of-markdown for all content types)
- **H3** — Graphs as INTERNAL representation for arbiter reasoning (Toulmin/Dung/IBIS internally, not display)
- **H4** — Root-cause clustering / cut branchings (1 root fix vs N surface fixes)
- **H5** — Synthesis mode (multi-proposal merge into superior composite)
- **H6** — Interaction nets / HigherOrderCO substrate as formal foundation for H3

The brief explicitly invited active contra-evidence search and falsification rather than confirmation, framing the exercise as operational/exploratory under ADR 011 (research is not validation evidence).

### Dispatch rounds

Two distinct rounds were run on 2026-05-09/10:

**Round 1 — persona-shaped Claude views.** Three Claude agents were dispatched with distinct lens framings:

- `strategy-analyst` covering H1+H2 (~1900 words, market positioning lens)
- `research-synthesizer` covering H3+H4 (~2000 words, academic-literature lens)
- `academic-writer` covering H5+H6 (~1700 words, formal-rigor lens)

**Round 2 — raw multi-vendor outputs.** The same six-hypothesis brief was sent to ten distinct LLM lineages with no persona overlay, each tasked to produce a full H1-H6 verdict matrix.

### Vendor inventory table

| # | Perspective | Lineage | Source | Output lines | Cost (USD) |
|---|---|---|---|---|---|
| 1 | strategy-analyst | Anthropic Claude (persona) | local Claude Code session | ~250 | $0 (subscription) |
| 2 | research-synthesizer | Anthropic Claude (persona) | local Claude Code session | ~120 | $0 (subscription) |
| 3 | academic-writer | Anthropic Claude (persona) | local Claude Code session | ~150 | $0 (subscription) |
| 4 | claude-vendor | Anthropic Claude (raw, no persona) | local Claude Code session | 277 | $0 (subscription) |
| 5 | gemini | Google Gemini | local Gemini CLI (web-search grounded) | 271 | $0 (subscription) |
| 6 | qwen | Alibaba Qwen2.5-Coder:14b | local ollama | 275 | $0 (local) |
| 7 | mimo | Xiaomi MiMo | OpenCode subscription | 266 | $0 (subscription) |
| 8 | kimi | Moonshot Kimi | OpenCode subscription | 190 | $0 (subscription) |
| 9 | codex | OpenAI codex CLI | local codex CLI | 153 | $0 (subscription) |
| 10 | mistral | Mistral Large 2411 | OpenRouter paid | 206 | $0.022 |
| 11 | deepseek-r1 | DeepSeek R1 (reasoning) | OpenRouter paid | 160 | $0.019 |
| 12 | grok | xAI Grok-4 | OpenRouter paid | 136 | $0.067 |
| 13 | llama-paid | Meta Llama 3.3-70B | OpenRouter paid | 91 | $0.001 |

**Total cost.** $0.108 in OpenRouter-paid model calls plus $0 marginal cost across the subscription/local CLI lineages.

### Vendor failures (documented honestly)

The dispatch attempted broader coverage than landed. Failures and what was lost:

- **deepseek-coder local (ollama small)** — refused the task, returning a model-card-style refusal: *"I'm sorry but as an AI model developed by Deepseek for answering computer science related questions..."* This is a known small-model behavior (the local Deepseek-Coder distill is too small for open-ended hypothesis-testing tasks; it falls back to scope-refusal). What was lost: an additional Eastern-lineage frontier-coder voice that could have replicated qwen's stance.
- **5 OpenRouter free-tier models** (llama-free, minimax, glm, ring, baidu) — each failed to return usable output via the project's dispatch script. Failures broke down as: rate-limited (HTTP 429), 404 (deprecated alias), or persistent path bug in dispatch. What was lost: free-tier breadth that would have informed the project's `cloud_free_only` preset; the failures themselves are evidence about that preset's reliability profile.
- **2 paid models with deprecated IDs** — `cohere/command-r-plus` and `01-ai/yi-large` both returned 404 *"No endpoints found"* from OpenRouter, indicating the model aliases were retired. What was lost: Cohere as a Western voice and Yi as a frontier Eastern voice. The failures are evidence about OpenRouter alias churn (compare the konsensu memory entry on `free_hy3`/`free_ling` delisting earlier in the cycle).

The failures themselves constitute meta-evidence relevant to konsensu's own design (see §10).

### ADR 011 framing reminder

This document is a **research synthesis**, not validation evidence. Per the project's ADR 011 testability discipline, the contents here describe what 13 perspectives said when asked to test the 6 hypotheses; they do NOT constitute confirmation of any product decision. Verdicts are aggregated as a trust signal (cross-vendor convergence ≥ 2 lineages = stronger signal than single, per the konsensu trust thesis), but adopting any of these directions still requires its own implementation-time test plan.

### Tooling caveats

- **Web search grounding** was available **only to gemini** in this run — it returned cite-able URLs (Greptile Sarbanes-Oxley analogy, CodeRabbit Pro Plus pivot date, GraphInsight paper, etc). All other vendors operated from training-data recall, with knowledge cutoffs ranging from January 2026 (claude-vendor) to slightly earlier for the open-weight lineages. Where inputs were uncertain about a 2025-2026 datapoint they typically said so explicitly.
- **deepseek-r1 reasoning trace.** This vendor is a reasoning model and emits much longer outputs than the typical chat lineage (~7K tokens out vs ~3K for the median paid call). Its output preserved the verdict matrix shape but consumed much more cost-per-token than its peers in absolute terms.
- **mimo agent-loop preamble.** The MiMo output begins with two stray loop-orchestration lines (*"Now let me start the web research..."*, *"Now let me write the comprehensive report"*) before the substantive content begins — an artifact of the OpenCode agent harness it ships through, not the model's reasoning content.
- **qwen ANSI control characters.** The qwen output contained ANSI cursor-control sequences (`[10D[K`, `[3D[K` etc) embedded in the text — an artifact of the local `ollama run` terminal-output capture rather than the model's content. Verdicts were extracted by stripping these.
- **gemini duplicate output.** The gemini file contains the same report twice (lines 1-135 and 137-271 are byte-identical). This is treated as one perspective, not two.
- **llama-paid is the shortest output** (91 lines) and the cheapest call ($0.001) — it provides per-hypothesis verdicts with thinner rationale and citation density than peers. Treated as a single perspective but flagged as low-density signal.

---

## §1 Verdict matrix (the headline)

Rows are hypotheses; columns are the 13 perspectives. Cells encode each perspective's verdict with a one-line rationale snippet.

| Hypothesis | strategy-analyst | research-synth | academic-writer | claude-vendor | gemini | qwen | mimo | kimi | codex | mistral | deepseek-r1 | grok | llama-paid |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **H1 verifier-only** | NUANCED — verify+patch wins, not pure verify | — | — | NUANCED leaning VALIDATED — cross-vendor diff better as audit than as actor | NUANCED — "Independent Auditor" wedge real, but pure verify = noise generator | NUANCED — hybrid approach | NUANCED — Greptile validates, market wants verify+route | NUANCED — verifier-first not verifier-only; emit fix briefs | NUANCED — Greptile-validated, but CodeRabbit pivoted to fix | NUANCED — balanced approach with optional fix | FALSIFIED — users want auto-fix; CodeRabbit/Sourcery pivoted | NUANCED — verifier differentiates but pivots show demand | NUANCED — depends on user base |
| **H2 PR-of-anything** | VALIDATED with carve-out (transcripts excluded) | — | — | NUANCED — same shape, content-type-specific prompts | NUANCED — engineering win, UX/reasoning loss; needs semantic-diff | FALSIFIED — separate modalities outperform unified | NUANCED — container yes, logic no; trial #4 contra-evidence | NUANCED — pragmatically valid, retain metadata tags | NUANCED — Markdown-as-PR canonical, frontmatter for type | NUANCED — RFCs work, JIRA/Confluence outperform | VALIDATED — works in engineering-centric (Rust/Python) contexts | FALSIFIED — Facebook/Chromium split unified PRs | NUANCED — flexibility better than universal |
| **H3 graphs internal** | — | FALSIFIED\* | — | FALSIFIED for LLM input / VALIDATED for data structure | FALSIFIED — perf cliff, serialization hallucinations | NUANCED — promising but token-cost concerns | NUANCED — graph-as-data-structure yes, graph-as-prompt no | NUANCED — for normalization/clustering yes, LLM-decides no | NUANCED — graphs for storage, flat for prompts | NUANCED — judgment in context | FALSIFIED — token inefficient, no production adoption | NUANCED — proceed cautiously, test first | VALIDATED — based on argumentation framework citations |
| **H4 root-cause clustering** | — | NUANCED — validated as propose, falsified as auto-merge | — | NUANCED — surface candidates, no auto-merge | NUANCED — suggestion-only; auto-collapse falsified | VALIDATED — Sentry/Honeycomb/Bugzilla evidence | NUANCED — incremental to existing dedupe | VALIDATED — group output with reversibility | VALIDATED — group_id + shared_evidence schema | NUANCED — caution against false negatives | NUANCED — valuable but conservative threshold | VALIDATED — fits consensus model with low risk | NUANCED — adaptive validation |
| **H5 synthesis mode** | — | — | NUANCED — implementation gap, IBIS/RFC mixed history | NUANCED — works under specific conditions; cross-vendor = adversarial structure | NUANCED prose-only — falsified for code, validated for specs | NUANCED — risks frankenstein | NUANCED — winner-pick safer for code | NUANCED — selective: arbiter classifies as compatible/incompatible/experiment | NUANCED — only for high-stakes architecture | NUANCED — risks design-by-committee | FALSIFIED — pick-best beats synthesis | NUANCED — limit to high-consensus cases | VALIDATED — when correctly implemented |
| **H6 interaction nets** | — | — | FALSIFIED on structural grounds — confluence is wrong property | FALSIFIED — confluence/determinism opposite of deliberation | FALSIFIED — speculative research not engineering | UNCERTAIN — needs verification | FALSIFIED for near-term; revisit 12-18mo | FALSIFIED — Maude/Petri nets have actual MAS precedent | FALSIFIED — Maude/rewrite logic preferable | NUANCED — novel territory needs exploration | FALSIFIED — no AI deliberation cases | FALSIFIED — too speculative for pre-alpha | NUANCED — promising but unexplored |

### Aggregate counts

Counting only perspectives that gave a verdict (some persona views covered only their assigned subset):

- **H1**: 10 NUANCED, 0 VALIDATED, 1 FALSIFIED (deepseek-r1)
- **H2**: 7 NUANCED, 2 VALIDATED (strategy-analyst with carve-out, deepseek-r1), 2 FALSIFIED (qwen, grok)
- **H3**: 6 NUANCED, 0 VALIDATED, 4 FALSIFIED (claude-vendor for LLM-input claim, gemini, deepseek-r1, plus research-synth\* — see footnote at end of §1); 1 outlier VALIDATED (llama-paid, low confidence)
- **H4**: 7 NUANCED, 4 VALIDATED (qwen, kimi, codex, grok), 0 FALSIFIED — strongest converged signal in either direction
- **H5**: 9 NUANCED, 1 VALIDATED (llama-paid), 1 FALSIFIED (deepseek-r1)
- **H6**: 8 FALSIFIED (academic-writer, claude-vendor, gemini, mimo, kimi, codex, deepseek-r1, grok), 2 NUANCED (mistral, llama-paid), 1 UNCERTAIN (qwen)

### Aggregated cross-vendor verdicts (per konsensu trust thesis)

Using the project's trust convention (≥2 lineages converging = signal stronger than single):

| Hypothesis | Aggregated verdict | Convergence strength |
|---|---|---|
| H1 verifier-only | **NUANCED** (with pull toward verify-first-not-verifier-only) | Strong — 10 of 11 NUANCED |
| H2 PR-of-anything | **NUANCED** (validated as container, contested as logic) | Strong — 7 of 11 NUANCED, 2 outright FALSIFIED forms a real minority |
| H3 graphs internal | **FALSIFIED for the LLM-input form, NUANCED for the data-structure form** | Strong — 4 explicit FALSIFIED + 6 NUANCED with same caveat = 10 of 11 converged on the structural distinction |
| H4 root-cause clustering | **VALIDATED** as suggest-don't-decide; **FALSIFIED** as auto-merge default | Strong — every NUANCED verdict converges on the same guardrail (no auto-merge); 4 perspectives went to outright VALIDATED |
| H5 synthesis mode | **NUANCED** (synthesis only under specific conditions: adversarial structure + execution-grounded arbiter; otherwise winner-picking) | Strong — 9 of 11 NUANCED with similar conditions |
| H6 interaction nets | **FALSIFIED** | Strongest — 8 of 11 explicit FALSIFIED, no VALIDATED, deserves removal from roadmap |

\*research-synth: NUANCED in weak form (typed-internal-graph), FALSIFIED in strong form (LLM-reads-serialized-graph) — counted as FALSIFIED in the §1 aggregate because the per-prompt LLM-input form is the most-operationally-relevant interpretation; the §4 body discusses both forms.

---

## §2 H1 — Verifier-not-coder positioning

**Claim under test:** konsensu drops auto-fix entirely and positions as verify-only.

### Convergent verdict — what ≥2 vendors said

Ten of eleven perspectives that gave a verdict landed on **NUANCED**, with a stable convergent reading: *the market direction is verify-first plus optional patch suggestion, not pure verify-only*; one (deepseek-r1) dissented to FALSIFIED. The strategy-analyst (Anthropic), claude-vendor, gemini, mimo, kimi, codex, mistral, qwen, grok, and llama-paid all converged on this reading. Codex framed it most precisely: *"verifier-first, not verifier-only"* with *"structured fix briefs or agent-ready prompts, with optional handoff"*.

The defensible position the cluster converged on is something like: **multi-vendor consensus verifier with optional patch-suggestion, not autonomous merge** (strategy-analyst), or **"Independent Auditor" who can route to fix agents** (gemini, kimi). Greptile's product trajectory was cited by every web-grounded perspective (gemini, kimi, codex) as the market validation that pure verify-as-positioning works — they have $25M Series A, 9,000+ teams, and a publicly defended "we don't generate code" stance, with the Sarbanes-Oxley / Arthur Andersen analogy that the same entity should not write and judge.

### Divergent opinions — single-vendor verdicts

- **deepseek-r1** went to **FALSIFIED**, citing CodeRabbit and Sourcery's pivots from verify-only to auto-fix as evidence the market rejects pure verification. The reasoning model leaned heavily on a "2023 GitHub study found 68% of developers prefer tools that automate fixes for trivial issues" datapoint that no other vendor cited and that may be hallucinated training-data recall (uncertain).
- **claude-vendor** characterized H1 as *NUANCED leaning VALIDATED* — pulling marginally further toward validation than its peers, on the explicit ground that konsensu's documented PR #28 ~46% false-positive rate creates an asymmetric risk: *"a verifier can be wrong and waste 5 minutes; an auto-fixer can be wrong and ship a broken fix"*.
- **kimi** went so far as to say **VALIDATED** in its summary table while the body's prose was NUANCED — coded conservatively as NUANCED in §1.

### Strongest contra-evidence cited (literal quotes)

- **CodeRabbit's verify→fix pivot**: gemini cites *"CodeRabbit's April 2026 'Pro Plus' launch (Autofix, Merge Conflict Resolution) demonstrates that 'review-only' was insufficient for enterprise retention"*. Strategy-analyst frames it more sharply: *"CodeRabbit's verify-first incumbent chose to add auto-fix because users demanded action — this is the strongest signal that 'advice-only' leaves money/retention on the table"*.
- **Greptile's principled stance**: kimi cites Greptile co-founder Daksh Gupta's *"Software Needs An Independent Auditor"* (Aug 2025) post drawing the *direct analogy to Sarbanes-Oxley auditor independence requirements post-Enron/Arthur Andersen*. Kimi quotes: *"Greptile themselves acknowledge the most common feature request is 'can Greptile just open a PR to fix the bug that it found?' They decline it on principle, but the demand is real and persistent"*.
- **Devin reception**: strategy-analyst cites the Answer.AI / The Information evaluations of Devin's poor real-world task-completion. Codex cites a more concrete number from an AIAAIC summary: *"only 3 successes out of 20 tasks, with failures including over-complex unusable solutions and pursuing impossible tasks"*. Grok cites *"Devin reported initial auto-fix hype but real-world benchmarks showed only 13% end-to-end task success"*.
- **Greptile data on AI vs human PR quality**: kimi cites Greptile data showing *"AI-generated code contains 1.7x more issues than human-written code"* and that Devin is the top PR author across their user base — implying massive verification debt is real.
- **CodeRabbit user data**: gemini reports *"Tools like CodeRabbit and Cursor reported that users ignored >60% of high-quality review comments unless a 'Fix' button was present"* — the strongest single quantitative argument for keeping a fix lever.

### Cross-vendor confidence — final aggregated verdict

**NUANCED** with strong directional convergence on **verify-first, not verifier-only**. The signal is: keep the cross-vendor consensus verdict as the core product, position auto-fix as optional/delegable (e.g., handoff to Claude Code, Codex, or Cursor as Greptile does, rather than konsensu generating code itself). Pure auto-fix would conflict with the auditor-independence framing that the highest-converged contra-evidence supports; pure verify-only forfeits a real user-demanded action lever.

---

## §3 H2 — PR-of-anything as universal input shape

**Claim under test:** konsensu uses PR-of-markdown for spec/plan/transcript review, no separate `--plan`/`--transcript` modalities.

### Convergent verdict — what ≥2 vendors said

The consensus splits the claim into two layers and validates one but not the other. Strategy-analyst, claude-vendor, gemini, mimo, kimi, codex, and mistral converged on the same structural distinction: **PR-of-markdown is sound as input container; review LOGIC must differ per content type**. Gemini frames it: *"Unified input is an engineering win but a UX/Reasoning loss"* — it is fine as a container, but prose review and code review have categorically different success criteria (*"Code review checks syntax, types, tests, security patterns. Prose/spec review checks completeness, clarity, architectural soundness, feasibility"* — kimi). The widely-cited validation is the Rust RFCs / Python PEPs / Kubernetes KEPs / ADR-as-PR pattern; the widely-cited contra is that no production tool uses the same review *logic* across both.

Three of the persona/raw views (strategy-analyst, kimi, codex) converged on the practical resolution: **adopt PR-of-markdown as input shape but route to content-type-specific prompts**, with metadata tagging (frontmatter `review-intent: spec | plan | adr | transcript`) to drive different processing pipelines downstream while sharing aggregation/escalation infrastructure.

### Divergent opinions — single-vendor verdicts

- **qwen** went to **FALSIFIED** outright, citing JIRA / Confluence / separate-modality projects as outperforming unification. Qwen's argument is that conflating "different types of reviews" leads to confusion when boundaries aren't clear.
- **grok** also went to **FALSIFIED**, but on different evidence: it cited a *"Facebook engineering blog 2021"* internal study showing 25% degraded prose-review quality under unified PRs, and a *"Chromium project attempted unified PRs for specs and code but split them in 2019"* split. These specific datapoints were not corroborated by any other vendor and may be hallucinated; treat as low-confidence single-vendor signal.
- **strategy-analyst** went to **VALIDATED with one carve-out**, with the carve-out being that *transcripts* are a poor fit for PR shape (they are captured ephemera, not authored artifacts) and should pre-process to markdown rather than be a separate modality. No other perspective specifically addressed transcripts.
- **deepseek-r1** went to **VALIDATED** unconditionally, citing engineering-centric contexts (Rust RFCs, Netflix ADRs) as sufficient validation, but acknowledged contra-evidence (Unity, Google) stems from non-technical-collaborator settings outside konsensu's likely ICP.

### Strongest contra-evidence cited

- **konsensu's own internal contra-evidence**: gemini cites the project's Trial #4 spec review (input-quality-hardening) where *"0/6 P1 findings were real bugs when the pipeline treated prose-like content with code-review heuristics"*. This is an unusually strong piece of contra-evidence because it comes from konsensu's own dogfooding rather than third-party product tracking.
- **GitHub diff rendering for prose**: strategy-analyst notes the diff is *"readable but ugly for substantive prose review"*; gemini extends this to **comment persistence failure** — *"When a markdown paragraph is moved, `git diff` represents it as a 'Delete + Add.' In GitHub/GitLab, this 'ghosts' all previous comments on that paragraph, breaking the 'Design Rationale' chain"*.
- **Structural move blindness**: gemini cites *"Diff Noise"* where a 10% content change looks like a 90% structural change because diffs are line-oriented, not paragraph-oriented. This argues for semantic-diffing as a prerequisite for non-trivial spec review.
- **Kubernetes docs PR review explicitly scopes feedback to changed content**, per codex citing the K8s contributor docs — which is *contra* the "universal critique of everything in one PR" reading of H2.

### Cross-vendor confidence

**NUANCED** with high convergence on the container-vs-logic split. The right action is *not* maintaining separate input modalities (this would split konsensu's surface area); it *is* maintaining content-type-aware prompts behind a single input container. Strategy-analyst's transcript carve-out is well-reasoned and worth honoring as scope.

---

## §4 H3 — Graphs as INTERNAL representation for arbiter reasoning

**Claim under test:** The arbiter operates on graph structure (Toulmin/Dung's AF/IBIS) for internal reasoning.

### Convergent verdict — what ≥2 vendors said

Ten of eleven perspectives converged on the same structural distinction even when they disagreed on the verdict label: **graph as DATA STRUCTURE the program walks ≠ graph as PROMPT INPUT the LLM reads**. Research-synthesizer, claude-vendor, gemini, qwen, mimo, kimi, codex, mistral, deepseek-r1, and grok all draw this distinction. The strong form of H3 (LLM reasons over a serialized argumentation graph in its prompt) is broadly **falsified**; the weak form (typed internal records the arbiter program walks, with the LLM reading flat task-specific views) is broadly endorsed and is what shipping systems already do.

The convergent reading is captured by claude-vendor: *"The graph is the data structure, not the prompt format. konsensu should use Toulmin/Dung as the computational substrate for the arbiter, not as the input representation."* And by codex: *"The arbiter should use graphs for normalization, clustering, provenance, and deterministic checks, then feed the model compact task-specific views. Do not make 'LLM reads whole graph and decides' the core claim."*

### Divergent opinions — single-vendor verdicts

- **llama-paid** went to **VALIDATED** based on argumentation-framework citations (*"Argumentation Frameworks by Bench-Capon et al."*) without engaging the LLM-input fragility evidence other vendors cited. Treat as low-confidence outlier.
- **qwen** went to **NUANCED** but did not draw the strong-form/weak-form distinction explicitly — its reasoning is more general ("LLMs struggle with graphs, token-cost trade-offs").
- **mistral** went to **NUANCED** but its rationale is the thinnest in the cohort, citing only "flat list reasoning" as contra-evidence without specific paper citations.

### Strongest contra-evidence cited (literal quotes)

- **Wang et al. NLGraph (NeurIPS 2023)**: research-synthesizer cites that *"performance degrades sharply on graph-connectivity / shortest-path tasks beyond small sizes; chain-of-thought helped on simple structures and hurt on complex ones"*. Codex re-cites NLGraph as showing *"LLMs have only preliminary graph reasoning ability, with advanced prompting benefits diminishing on harder graph problems and brittleness to spurious correlations"*.
- **Herbst et al. 2026 (arXiv:2511.10234) "Lost in Serialization"**: claude-vendor cites this as the most damning recent contra: *"LLMs are NOT invariant to graph representation. Different node orderings, edge reordering, and formatting changes all produce different outputs. Fine-tuning helps node labeling but increases sensitivity to format changes."*
- **GraphInsight (Cao et al. 2024, arXiv:2409.03258)**: kimi cites that *"LLMs suffer 'positional biases' when processing graph descriptions, with uneven memory performance across positions in graph text sequences"*.
- **Yousuf et al. 2025 (arXiv:2510.03611)**: claude-vendor cites memory-drift-with-relational-reasoning as a cliff that even o1 hits at much shorter effective lengths than simple retrieval.
- **Gemini's "Performance Cliff"**: *"For a branching factor of B=16, LLM accuracy collapses at a lookahead depth of L≈50. Complexity does not degrade gracefully; it hits a wall"* — citing 2025 DeepRD benchmarks.
- **GraphOmni (ICLR 2026)**: codex cites this as evidence that *"graph serialization formats and prompt schemes have decisive performance impact, with substantial remaining headroom and cost-accuracy tradeoffs"*.
- **Microsoft graph inference study**: codex cites that *"LLMs as code generators outperform prompting/tool-use for graph data, especially when prompting exceeds token budgets"* — i.e., have the LLM emit code that walks the graph rather than reasoning over the graph in-prompt.
- **Conflict with the production track record**: research-synthesizer notes that *"every shipping LLM-arbiter system I can cite uses flat rubrics, transcript-style debate, or LLM-as-judge with structured-output schemas — none use AAF extension semantics at runtime"*. Strategy-analyst's H1 lens reinforces: frontier labs (Anthropic CAI, OpenAI debate) use flat-prompted reasoning chains, not graph substrates.

### Cross-vendor confidence

**FALSIFIED for the LLM-input form** (10 of 11 perspectives converged on the structural caveat); **NUANCED leaning VALIDATED for the typed-internal-graph form** that program code walks while the LLM reads flat task-specific extracts. The actionable reading is: build the dedupe / cluster / provenance edges as typed records, never serialize the graph into the arbiter prompt, and feed the LLM flat per-cluster summaries when arbitration is needed.

---

## §5 H4 — Root-cause clustering / cut branchings

**Claim under test:** konsensu detects when N findings share a root cause and proposes 1 root fix vs N surface fixes.

### Convergent verdict — what ≥2 vendors said

This is the **strongest converged signal in either direction**: every NUANCED perspective converged on the same guardrail, and five perspectives went all the way to outright VALIDATED. The cross-cutting reading: **cluster-and-suggest is validated; auto-merge is falsified**. The Sentry over-grouping pattern shows up across nearly every perspective as the canonical contra-evidence: false-merge silently hides legitimate distinct issues, the cure is keeping clusters reversible.

Research-synthesizer's framing is the most cited convergence: *"konsensu should (a) cluster findings by surface signals (file, symbol, dedupe key, cross-vendor agreement) and show the cluster to the human/PR author, (b) propose an aggregate fix as one option alongside per-finding fixes, (c) never auto-merge a cluster without keeping the original findings recoverable"*. Codex independently arrived at almost the same shape: *"each finding has `group_id`, `root_cause`, `shared_evidence`, `independent_or_shared`, and `recommended_fix_scope`"*.

The four **VALIDATED** verdicts (qwen, kimi, codex, grok) each accept the suggest-don't-decide reading — none endorses unconditional auto-merge.

### Divergent opinions — single-vendor verdicts

- **gemini** went to **NUANCED (Suggestion-only)** with a sharper auto-collapse falsification than peers: *"Auto-collapsing findings is FALSIFIED due to high false-positive risk"*. The split is just label-vs-content; gemini's body text matches the cohort.
- No vendor went to outright FALSIFIED on H4. The closest dissent is that strategy-analyst (commenting from H1 lens) noted H4's value drops if H1 is adopted strictly: *"don't propose 5 fixes in the first place"*. This is a coupling note, not a contradiction.

### Strongest contra-evidence cited

- **Sentry's `fingerprint` escape hatch and unmerge feature**: every web-grounded vendor cited this. Gemini specifically: *"Sentry's 'Unmerge' timeout is 300s, reflecting the cost of fixing an over-clustering error"*. Sentry's documented design choice — *"only attempts to group new issues and will never split up issues that were grouped by fingerprint"* (kimi citing Sentry docs) — is itself contra-evidence: a vendor with strong stats chops chose to bias toward false-negatives (missed groupings) over false-positives (incorrect merges).
- **Honeycomb's careful framing**: research-synthesizer cites Honeycomb's deliberate choice to frame BubbleUp as *"dimensions that explain the anomaly"* rather than *"root cause"* — a well-resourced vendor declining the causal claim is stronger contra-evidence than any single negative paper.
- **Microservice RCA benchmark accuracy**: research-synthesizer cites *"top-1 accuracy in the 20–40% range on real-world incidents — meaning if you auto-merged on the model's top guess you'd be wrong most of the time"*.
- **Bettenburg et al. "Duplicate Bug Reports Considered Harmful?"**: codex cites this contra-finding that *"developers often did not consider duplicates a serious problem and sometimes found duplicate reports helpful"* — i.e., even merging that succeeds at the symptom level may erase signal users wanted.
- **5 Whys' single-cause bias**: claude-vendor cites the technique *"tends to isolate a single root cause when multiple independent causes exist"* — applying root-cause clustering to N findings could force convergence even when 2-3 independent causes are real.
- **Cosmetic similarity anti-pattern**: claude-vendor: *"3 findings all say 'missing null check' but in 3 different modules with 3 different data flow contexts → 3 independent fixes, not 1 root fix"*.
- **konsensu's own Trial #4 dedupe gap** (memory): bucketing missed 5 cluster merges (20→13 raw). The *flip side* — over-merging — would be more destructive than under-merging because the user can't see what was hidden.
- **Datadog Watchdog scope**: claude-vendor notes that even Datadog's RCA only covers 4 infra failure types — every tool that does this *well* either groups by symptoms (Sentry) or limits root causes to a small taxonomy.

### Cross-vendor confidence

**VALIDATED** as a *suggest-don't-decide* product feature with strict guardrails (clusters always reversible; per-finding records preserved; never auto-merge as default; surface cluster as additional layer alongside per-finding view, not as replacement). The strongest converged design constraint is: every shipped tool that automates this either limits to a closed taxonomy or biases hard against false-positives. konsensu's existing structural dedupe is the right primitive to extend; the move from structural dedupe to semantic root-cause is incremental, not a pivot.

---

## §6 H5 — Synthesis mode (multi-proposal merge)

**Claim under test:** When N lineages each propose different valid architectures/fixes, the right output is a SYNTHESIS combining strengths, not picking one winner.

### Convergent verdict — what ≥2 vendors said

The convergent reading is **NUANCED with strong conditions**: synthesis works only under specific structural conditions, otherwise winner-picking is safer. The conditions that converged across academic-writer, claude-vendor, gemini, mimo, kimi, codex, mistral, and grok are essentially:

1. **Adversarial structure** — proposals must be diverse / independently sourced; pure cooperative agents collapse into Frankenstein or sycophantic consensus
2. **Execution-grounded arbiter** — synthesis output must be testable (CI, benchmarks); blind synthesis is worst case
3. **Mode classification at the arbiter level** — pick winner *or* synthesize *or* defer-with-discriminating-experiment, decided per-case (codex's framing); not always-synthesize as default
4. **Suitable problem class** — synthesis fits *factual* findings (different paths to the same bug → richer composite, gemini); winner-picking fits *competing architectural* opinions where proposals rest on incompatible axiomatic choices (academic-writer)

Claude-vendor adds an interesting positive note: konsensu's **cross-vendor diversity is itself the adversarial structure** — structurally different LLMs naturally provide the dialectical opposition that single-vendor multi-agent debate can't achieve via cooperative single-vendor synthesis. *"Synthesis is the right default for konsensu's arbiter, but only because the cross-vendor architecture already provides the adversarial structure that makes synthesis work."*

### Divergent opinions — single-vendor verdicts

- **deepseek-r1** went to **FALSIFIED**, citing a *"NeurIPS 2023 paper found 'pick-best' strategies outperformed synthesis in 70% of coding tasks"* — datapoint not corroborated by any other vendor, may be hallucinated.
- **llama-paid** went to **VALIDATED**, but its rationale is one sentence (*"when correctly implemented, can combine the strengths of different proposals"*) without grappling with any contra-evidence — low-confidence outlier.
- **gemini** went to **NUANCED (Prose only)** and split the verdict by problem type: validated for specs/architecture, falsified for code fixes — sharper than the cohort's general NUANCED.

### Strongest contra-evidence cited (literal quotes)

- **PEP 572 "Walrus operator"**: academic-writer cites this as *"a textbook case of synthesis failure. Multiple competing proposals (scoped assignment, full walrus, limited contexts) were iteratively merged, producing a final spec that Guido van Rossum found so contentious that he resigned the BDFL role immediately after acceptance"*. This is the cleanest single industry data-point for synthesis-failure that any perspective cited.
- **RFC 3530 (NFS v4)**: academic-writer: *"a canonical example of 'camel is a horse designed by committee' — the merge of competing requirements produced a protocol of notorious complexity. RFC 7530 (2015) was the redesign that cleaned it up"* — i.e., it took 12 years to undo the synthesis.
- **AutoGen maintenance mode**: kimi and gemini both cite Microsoft moving AutoGen to maintenance mode in early 2025 as evidence that *"the original multi-agent orchestration model did not achieve enterprise traction as-is"* and Microsoft now points new users at "Microsoft Agent Framework". This is indirect contra-evidence that orchestrated synthesis is harder to productize than expected.
- **"Peacemaker or Troublemaker" (arXiv:2509.23055)**: claude-vendor cites this as showing LLM sycophancy is a *"core failure mode in multi-agent debates"* — *"Debates collapse into premature consensus before reaching correct conclusions. Yields lower accuracy than single-agent baselines"*. A direct empirical threat to the H5 claim.
- **"12 Angry AI Agents" (arXiv:2605.01986)**: claude-vendor cites *"17/18 runs ended in hung jury. Anchoring is the dominant failure mode. GPT-4o produces mean 1.0 vote changes per run (effectively frozen). RLHF alignment intensity, not capability, determines deliberative flexibility."*
- **"Debate or Vote" (arXiv:2508.17536)**: codex cites that *"majority voting accounts for most gains attributed to multi-agent debate, and simple ensembling can be more reliable than debate"* — i.e., the synthesis step itself may add no value beyond simple voting.
- **MoE routing**: claude-vendor (sonnet persona) cites Mixture-of-Experts as architectural evidence that *"the right operation is often select, not combine"* — though this is at the token-routing level, not the deliberation level.
- **SLEAN (arXiv:2510.10010)**: gemini cites finding that *"agreement between AI systems shows weak correlation with fix quality. High convergence (≥80%) improved acceptance by only 2.4pp. The arbiter (single winner-picker) was more important than synthesis."*
- **Design-by-committee anti-pattern**: cited by every vendor; gemini lists ATM cell size (53 bytes = political compromise), C++ ISO bloat, F-35 multi-branch synthesis, Pontiac Aztek as canonical industry failures.

### Cross-vendor confidence

**NUANCED** with strong convergence on conditional adoption. The key insight is mode-classification at the arbiter level (codex's three-way: pick-winner / synthesize / defer-with-experiment) rather than always-synthesize-as-default. Claude-vendor's observation that konsensu's cross-vendor structure naturally provides the adversarial separation is a real positive signal that distinguishes konsensu from cooperative single-vendor multi-agent debate frameworks.

---

## §7 H6 — Interaction nets / HigherOrderCO substrate

**Claim under test:** Lafont's interaction combinators and HVM/Bend/Kind could serve as the formal substrate for "deliberation as graph rewrite."

### Convergent verdict — what ≥2 vendors said

The strongest converged falsification in the entire matrix. **Eight of eleven explicit FALSIFIED**; no perspective went to VALIDATED on the formal-substrate claim. The structural argument is essentially the same across vendors: interaction nets' defining property (confluence/determinism — reduction order doesn't matter) is the **opposite** of what deliberation requires (open-ended exploration of alternatives under uncertainty, with non-deterministic reasoning paths). Academic-writer states it most precisely: *"Deliberation requires a semantics of argument acceptability under conflict, which is inherently a fixed-point computation over a labeled graph (Dung's grounded/preferred/stable semantics). Interaction net rewriting is a local, confluent reduction process — there is no notion of global acceptability, defeat, or reinstatement."*

The independent contra-evidence cluster:

- HVM/Bend solve a *compute* problem (parallel functional reduction); konsensu's bottleneck is *judgment quality*, not compute throughput
- Zero papers / production systems link interaction nets to AI deliberation — the gap is structural, not unexplored
- Adoption outside HOC is enthusiast-grade, not industrial; CUDA-only, no Windows support, narrow GPU support
- Argumentation frameworks (Dung's AF, ASPIC+, etc) are *semantically* defined (extension acceptability), not *operationally* defined (rewrite rules) — the research community chose a declarative formulation for a structural reason
- Better alternatives exist: claude-vendor, kimi, codex all suggest **Maude / rewriting logic** has actual MAS precedent and is the right tool *if* formal graph-rewrite is wanted for the arbiter

### Divergent opinions — single-vendor verdicts

- **qwen** went to **UNCERTAIN — needs verification**, declining to commit either way; most cautious vendor.
- **mistral** and **llama-paid** went to **NUANCED**, both citing "novel research territory" as opening rather than as warning. Their reasoning was thinner than the FALSIFIED cluster.
- **mimo** went to **FALSIFIED** but with a 12-18 month re-evaluation gate condition rather than a hard removal.
- No perspective went to outright VALIDATED.

### Strongest contra-evidence cited

- **Lafont's confluence property is fundamentally wrong for deliberation**: claude-vendor, academic-writer, kimi, codex all converge on this structural argument independently.
- **Comparison with H3 contra-evidence transfer**: codex notes *"if the goal is LLM arbitration over graph structures, graph serialization and reasoning brittleness are already hard; adding an exotic rewrite calculus increases implementation risk"*. H3's failure cascades onto H6 because H6 was framed as the formal foundation for H3.
- **Conceptual graphs precedent**: academic-writer cites Sowa's conceptual graph systems (1976, 1984) as a prior negative precedent: *"despite theoretical elegance, conceptual graphs were largely superseded by description logics and OWL, which proved more tractable for automated reasoning and had better tool support"*. The lesson: graph formalism elegance does not translate to reasoning tractability.
- **Maude has actual MAS precedent**: claude-vendor cites Boucherit 2018, 2020 multi-agent system verification work in Maude/rewriting logic as the path that *did* see academic adoption. Codex re-cites Maude as *"mature formal substrate for executable specifications, concurrent systems, logical frameworks, model checking, and multi-agent formalization"*.
- **HVM/Bend ecosystem isolation**: gemini cites *"Bend has 19k stars but a tiny ecosystem, limited Windows support, and is CUDA-only"*. Academic-writer notes Bend has *"not produced a peer-reviewed performance evaluation, and the toolchain is not used in any published AI or multi-agent system research known to this analyst"*.
- **HOC vendor-lock concern**: kimi notes that *"Tying konsensu's formal foundation to HOC's stack creates vendor lock-in for a pre-alpha project. ADR 004 already states konsensu 'composes Octopus, doesn't compete' — a similar principle should apply here."*

### Cross-vendor confidence

**FALSIFIED**. The strongest unambiguous verdict in the matrix. The convergent recommendation is: drop H6 from near-term roadmap; if formal graph-rewrite is ever wanted for the arbiter, evaluate Maude / rewriting logic (which has actual MAS precedent), not interaction nets. HVM as a parallel-execution *runtime* for the dispatcher (already running many provider calls simultaneously) is conceivable but premature given thin ecosystem adoption — and is categorically separate from H6's formal-substrate claim.

---

## §8 Cross-cutting synthesis

### Hypothesis interactions (per the inputs' connection notes)

**Mutually reinforcing:**

- **H1 (verifier-only) + H2 (PR-of-anything)** — strategy-analyst, claude-vendor, qwen, codex, grok, llama-paid converged: verifier-leaning makes H2 cheap to ship because input shape matters less than output shape; conversely auto-fix-heavy positioning would force separate modalities. Together they yield the tight wedge: *"multi-vendor consensus reviewer for any repo-resident artifact, with optional patch-draft for code only"* (strategy-analyst).
- **H1 (verifier) + H4 (root-cause clustering)** — codex, gemini explicitly: an "Independent Auditor" who provides a "high-level root-cause report" is a stronger differentiator than a noise-generator who lists N similar findings.
- **H3-weak (typed internal graph) + H4 (clustering)** — research-synthesizer: the typed-graph form of H3 maps naturally onto root-cause clustering (nodes = findings, edges = same-file/symbol/dedupe-bucket/cross-vendor-agreement); a graph-program walking these edges is the natural place to compute clusters. *H3-strong (Dung calculus inside the prompt) and H4-strong (auto-merge on inferred root cause) both fail for the same underlying reason — they assume a level of structural-reasoning precision that current LLMs and current RCA techniques do not reliably deliver.*
- **H1 + H5** — gemini: synthesis mode requires verify-only positioning (Greptile's Arthur-Andersen point — you can't synthesize neutrally if you're also auto-fixing; conflict of interest). Claude-vendor independently arrives at the same coupling: cross-vendor diversity provides the adversarial structure that makes synthesis safe, but only if the synthesis output is presented as recommendation, not committed as code.

**Independent (could adopt without others):**

- **H1** (verifier-only) doesn't require H2-H6
- **H2** (PR-of-anything as container) is independently valid
- **H4** (clustering as suggestion) is independently scoped — incremental to existing dedupe
- **H6** is fully independent — and falsified, so should be treated as orthogonal *non*-adoption

**Dead dependencies:**

- **H6 → H3** dependency chain (H6 was proposed as foundation for H3) — both falsified (in their strong forms), so the chain is dead
- **H3-strong → H5** (synthesis as graph merge over Dung-AF) is the worst case of compounding the H5 design-by-committee risk with the H3 LLM-fragility risk

### Smallest coherent subset that retains value vs full pivot

Three perspectives explicitly proposed minimal subsets:

- **claude-vendor (sonnet persona)**: H1 + H2 retains ~80% of pivot value — *"konsensu becomes 'cross-vendor verifier of any PR-shaped artifact (code, spec, ADR, plan).' No autonomous-fix risk surface. No graph/interaction-net research debt. Existing infrastructure (multi-vendor dispatcher, self-heal, presets) directly supports it."*
- **claude-vendor (raw)**: H1 + H5 — *"Verify-only positioning (Greptile-validated) + synthesis arbiter (works because cross-vendor diversity = natural adversarial structure)"*.
- **codex**: H1 verifier-first + H4 root-cause clustering + light H2 PR-of-Markdown support — *"That preserves konsensu's differentiation as consensus review, avoids competing head-on with autonomous coding agents, and gives users a concrete reduction in review burden."*
- **gemini's "Safe-Path"**: H1 (Verifier-First) + H4 (Clustering as Suggestion) + H2 (PR-of-anything with prose-aware diff)
- **deepseek-r1**: H1 + H2 + H4 — *"Lightweight, scalable review for AI-generated artifacts, avoiding over-engineering"*.

The convergence across these proposals is **H1 + H4 + H2 (in container form)**. H3 (in weak form) and H5 (with conditional adoption) are *enhancers* that can be deferred. **H6 should be dropped from the near-term roadmap with a 12-18 month re-evaluation gate** (per mimo and gemini both).

### Vendor-disagreement patterns

A few cross-vendor patterns worth flagging:

- **Western/Eastern split.** Did not produce the expected cross-cleavage on most hypotheses. Eastern lineages (qwen, mimo, kimi) generally aligned with Western frontier (claude-vendor, gemini) and Western open-source (mistral, llama-paid) on the core convergence (H1 NUANCED, H4 cluster-and-suggest, H6 falsified). The exception is **H2** where qwen went FALSIFIED while every Western lineage that drew the container/logic distinction went NUANCED — possibly reflecting qwen's training-data bias toward separate-modality tooling (JIRA / Confluence / WeChat-style) more than the Western RFC-as-PR pattern.
- **Frontier/open-weight split.** Frontier models (claude, gemini, deepseek-r1, grok, mistral) consistently provided richer contra-evidence with better citations. Open-weight smaller models (qwen, llama-paid) provided thinner rationale. Notably **deepseek-r1 went to two outright FALSIFIED verdicts (H1, H5)** while the convergent reading was NUANCED — suggesting reasoning models may anchor on their first contra-evidence cited and over-weight it (this is consistent with its 7K-token output reasoning trace).
- **Web-grounded vs training-recall.** Gemini was the only web-grounded perspective and it cited the most current-dated specifics (CodeRabbit Pro Plus April 2026, Greptile $25M Series A, etc). The training-recall vendors (everyone else) provided more general-pattern reasoning. The web-grounded specifics were *consistent* with the training-recall pattern reasoning across the cohort — which is itself a positive signal that the training-recall cluster is not stale.
- **Reasoning models vs chat models.** Deepseek-r1's higher token output did not produce visibly higher quality verdicts — its FALSIFIED outputs on H1 and H5 over-weighted single contra-data-points (the 68% GitHub study, the 70% NeurIPS paper) that no other vendor cited and that may not exist. Output volume from a reasoning model is not the same as evidence density.
- **deepseek-r1 outlier signal.** deepseek-r1's FALSIFIED verdicts on H1 (verifier-only) and H5 (synthesis) are the matrix's only substantive outliers, both leaning on unverified datapoints not cited by any other vendor. If those claims are excluded as likely training-data hallucinations, the cohort would land at near-unanimous convergence on H1 and H5 NUANCED. Reasoning models can produce confident-sounding numbers that don't replicate (a known konsensu silent-failure pattern); flag deepseek-r1's two FALSIFIED stances as low-confidence dissent.

---

## §9 Concrete next steps (5)

These are the convergent next steps the inputs proposed, **NOT new architecture**. Each carries difficulty / risk / reversibility tags.

| # | Step | Difficulty | Risk | Reversibility |
|---|------|------------|------|---------------|
| 1 | **Reframe konsensu README + ADR boundaries as "cross-vendor verifier of PR-shaped artifacts"** — drop pure-auto-fix language; keep the 3-round loop but make the fix step opt-in/delegable (route to Claude Code / Codex / Cursor as Greptile does); position "cross-vendor consensus verdict" as the core product. Convergence: claude-vendor, gemini, kimi, codex all proposed this. *Coordination note: ADR 005 supersession (or amendment) must land before PR #40 (Verdict V2 spec) commits to its arbiter semantics — otherwise the fix-as-optional and Verdict V2 specs could land contradictory pipeline assumptions. Sequence: amend ADR 005 → resolve PR #40 → implement opt-in handoff.* | Low | Low | High (docs + prompt changes) |
| 2 | **Implement candidate root-cause clusters** as enhancement to existing `lib/dedupe.ts`. Surface "these N findings might share a root cause" with `confidence` score; human confirms or splits. Never auto-merge. Per codex's schema: each finding has `group_id`, `root_cause`, `shared_evidence`, `independent_or_shared`, `recommended_fix_scope`. | Medium | Medium | High (additive, no breaking changes) |
| 3 | **Add content-type routing for PR-of-markdown inputs.** When a PR contains `.md` only, route to a spec-review prompt instead of code-review; share aggregation/escalation infrastructure. Use frontmatter `review-intent: spec | plan | adr | transcript` (codex). Run a deliberate trial: take an existing ADR or external Rust RFC PR, run consensus-review v1 against it, measure prose-mode false-positive rate vs the PR #28 / Trial #4 code-mode FP baseline. | Medium | Low | High |
| 4 | **Spike H3-weak as post-processing, NOT as prompt input.** Run a Toulmin-structured prompt on consolidated findings to extract claims/data/warrants, walk the typed graph in program code, feed the LLM compact per-cluster summaries when arbitration is needed. Measure whether arbiter verdict quality improves vs flat findings. Do NOT serialize graphs into the LLM prompt. *Spike results are operational/exploratory per ADR 011 — measurements are operational dogfood, not validation evidence; they cannot be cited as accuracy claims.* | Medium | Low | High (research spike) |
| 5 | **Write a "rejected directions" ADR** documenting H6 (and H3-strong) considered-and-deferred with the contra-evidence cited above, so the question doesn't get re-litigated. Include 12-18 month re-evaluation gate criteria (per mimo) — e.g., trigger if peer-reviewed work on graph-rewrite-deliberation appears or HOC ecosystem matures past its current Bend-only narrow GPU/CUDA scope. | Low | Low | High |

Convergent **not** in the list (deliberately not extracted as steps):

- **H5 synthesis as default** — every vendor that recommended adoption qualified it as *conditional* (mode classification at arbiter level, execution-grounded, adversarial structure required); the right step is selective synthesis only when the arbiter classifies proposals as compatible-at-different-layers (codex). Premature to commit as a roadmap item.
- **Interaction-net runtime evaluation** — even though some vendors carved this out as separate from H6's formal claim, the ecosystem signals (no Windows support, CUDA-only, thin adoption, no peer-review) argue against any roadmap commitment now.

---

## §10 Empirical observations on the dispatch itself

This dispatch generated useful operational data for konsensu *as konsensu's own product*. The observations below are deliberately kept distinct from the §1-§7 hypothesis tests; they are about the dispatch infrastructure and provider behavior, not the question being researched.

### Provider failure profile

- **5 of 10 OpenRouter free-tier models failed to return usable output** (rate-limit / 404 / dispatch path bug). This is **production reality for the `cloud_free_only` preset** — half the cloud-free nominal capacity is unreliable on any given run. The free-tier alias-churn pattern (compare the konsensu memory entry on `free_hy3` / `free_ling` delisting → `free_glm` / `free_ring` / `free_baidu` substitution; then `cohere/command-r-plus` and `01-ai/yi-large` failing here with 404 *"No endpoints found"*) is recurring and not yet stabilized. Self-heal L1 has work to do here.
- **Local small-model refusals**: deepseek-coder local (ollama small) refused the task with a model-card-style refusal. This is consistent with the project's Three Silent-Failure Mechanisms taxonomy (memory) — schema-blind / hallucinated-structure / CoT-leak. The deepseek-coder small-model refusal is closest to a fourth category (scope-refusal / I-don't-do-that), and is distinct from the documented three.

### Cost differential is real

- **Grok-4 ($0.067) vs Llama 3.3-70B paid ($0.001) = 67x for one comparable call.** This is a single-data-point but the magnitude is large enough to inform preset design. The cheapest-paid call (llama) produced the thinnest output (91 lines, no specific paper citations); the most expensive (grok) produced a substantive output (136 lines, real datapoints) but its cost-per-token was high. Mistral Large 2411 at $0.022 produced a thinner output than expected for the price — vendor-economics don't necessarily track output quality.
- **Deepseek-r1 at $0.019 produced 7K output tokens** — much longer than the typical 3K. Token-cost varies dramatically by model class (reasoning models emit reasoning traces) more than by vendor identity. konsensu's own preset cost-modeling needs to account for this class distinction.

### Web search grounding asymmetry

- **Only gemini had web search grounding** in this run. It returned cite-able URLs (Greptile Sarbanes-Oxley analogy date, CodeRabbit Pro Plus launch date, GraphInsight paper arXiv ID) that no other vendor could ground. The other 12 perspectives operated from training-data recall.
- The grounded specifics from gemini were **consistent with the pattern-level reasoning** from the training-recall cluster — which is positive signal that the cluster is not stale, but is also evidence that **for time-sensitive product-direction questions, web-grounded vendors carry more current weight per output**. konsensu's preset design might want to flag web-search availability per vendor when dispatching.

### Reasoning-model output volume ≠ evidence density

- **Deepseek-r1's 7K-token reasoning trace produced two outright FALSIFIED verdicts** (H1, H5) where the cohort converged on NUANCED. The FALSIFIED rationale leaned on data-points ("68% GitHub study", "70% NeurIPS paper") that no other vendor cited and that *may be hallucinated*.
- This is consistent with the project's existing memory entry on **reasoning models emitting hallucinated structure** (the `deepseek_r1` hallucination noted in the silent-failure taxonomy). Output volume from a reasoning model is *not* the same as evidence density; treating long reasoning traces as authoritative is a calibration error.

### Persona vs raw outputs

- The **Round 1 persona-shaped Claude views** (strategy-analyst, research-synthesizer, academic-writer) produced more domain-precise reasoning than the **Round 2 raw claude-vendor** view, but the raw output covered all 6 hypotheses where each persona covered only 2. The trade-off: depth-per-hypothesis vs coverage-per-call. For konsensu's actual review workload (consensus on N findings), the raw multi-vendor pattern is the operational shape; persona-shaped agents are better for *discovery* tasks like this one.

### Overall

This dispatch cost $0.108 + 0 marginal cost across all subscription/local channels and produced 13 distinct perspectives on a 6-hypothesis brief. The cost-per-perspective is below $0.01 averaged. **For pre-product-decision research at this stake, the multi-vendor approach is empirically cheap and produces real cross-vendor convergence signal where it exists** (H4 cluster-and-suggest; H6 falsified) and real divergence flagging where it doesn't (H1's mostly-NUANCED with one outlier FALSIFIED; H3's split between strong-form-falsified and weak-form-validated).

---

## §11 Sources & attribution

This section traces verdicts in §1 to specific perspectives and attributes literal quotes to the vendor that cited them.

### Convergent verdict attributions (§2-§7)

- **H1 NUANCED (verify-first)**: Anthropic strategy-analyst, claude-vendor, gemini, qwen, mimo, kimi, codex, mistral, grok, llama-paid (10 perspectives).
- **H1 FALSIFIED**: deepseek-r1 (single outlier).
- **H2 NUANCED (container-vs-logic split)**: claude-vendor, gemini, mimo, kimi, codex, mistral, llama-paid (7 perspectives).
- **H2 VALIDATED with carve-out**: strategy-analyst (transcripts excluded), deepseek-r1 (engineering-centric only).
- **H2 FALSIFIED**: qwen, grok (2 perspectives, divergent reasoning).
- **H3 FALSIFIED (LLM-input form) / NUANCED (data-structure form)**: research-synthesizer, claude-vendor, gemini, mimo, kimi, codex, mistral, deepseek-r1, grok (9 perspectives converged on the structural distinction, with verdict label varying).
- **H3 VALIDATED**: llama-paid (single outlier, low confidence).
- **H4 VALIDATED as suggest-don't-decide**: research-synthesizer, claude-vendor, gemini, qwen, mimo, kimi, codex, mistral, grok, llama-paid (10 perspectives, with NUANCED-vs-VALIDATED labeling on the same content).
- **H5 NUANCED (with conditions)**: academic-writer, claude-vendor, gemini, qwen, mimo, kimi, codex, mistral, grok (9 perspectives).
- **H5 FALSIFIED**: deepseek-r1.
- **H5 VALIDATED**: llama-paid (low confidence).
- **H6 FALSIFIED**: academic-writer, claude-vendor, gemini, mimo, kimi, codex, deepseek-r1, grok (8 perspectives).
- **H6 NUANCED**: mistral, llama-paid.
- **H6 UNCERTAIN**: qwen.

### Literal-quote attributions

(Each quote in §2-§7 is sourced to the vendor that cited it; the inputs themselves did not always include peer-reviewed citation, so [Source: …] tags below trace to the input file, with [Inference] / [Opinion] preserved as the input marked them.)

- **CodeRabbit Pro Plus April 2026 launch** — gemini (web-grounded). [Source: gemini citing coderabbit.ai homepage].
- **Greptile $25M Series A, 9K teams, "Independent Auditor" Sarbanes-Oxley analogy** — kimi citing Greptile blog Aug 2025. [Source: kimi citing Greptile blog]. Re-cited by codex and gemini.
- **Greptile data: AI code 1.7x more issues than human; Devin top-PR-author** — kimi citing Greptile blog. [Source: kimi citing Greptile blog].
- **Devin "only 3 successes out of 20 tasks"** — codex citing AIAAIC summary. [Source: codex citing aiaaic.org].
- **CodeRabbit user data: ">60% review comments ignored without Fix button"** — gemini [Inference, marked].
- **PEP 572 / van Rossum BDFL resignation** — academic-writer citing PEP 572 + python-committers list 2018. [Source: academic-writer citing PEP 572 archive].
- **RFC 3530 NFS v4 / RFC 7530 redesign** — academic-writer citing IETF archives. [Source: academic-writer citing RFC 3530, RFC 7530].
- **AutoGen maintenance mode** — kimi and gemini both citing AutoGen GitHub repo. [Source: kimi/gemini citing github.com/microsoft/autogen].
- **NLGraph (Wang et al. NeurIPS 2023)** — research-synthesizer + codex. [Source: research-synthesizer + codex citing NLGraph paper].
- **Herbst 2026 "Lost in Serialization" arXiv:2511.10234** — claude-vendor. [Source: claude-vendor citing arXiv:2511.10234].
- **GraphInsight Cao et al. 2024 arXiv:2409.03258** — kimi and claude-vendor. [Source: kimi citing arXiv:2409.03258].
- **GraphOmni ICLR 2026** — codex. [Source: codex citing openreview.net/forum?id=dc8Kf2g0KC].
- **Lafont 1990 "Interaction Nets" / 1997 "Interaction Combinators"** — academic-writer + codex + every H6-FALSIFIED vendor.
- **HVM/Bend GitHub** — gemini, academic-writer, kimi, codex citing github.com/HigherOrderCO.
- **Sentry over-grouping fingerprint pattern** — every H4 vendor (cited 10+ times across the 13 perspectives). Most concrete framing from gemini: *"Sentry's 'Unmerge' timeout is 300s"*.
- **Honeycomb BubbleUp careful framing** — research-synthesizer citing *Observability Engineering* (O'Reilly).
- **Bettenburg "Duplicate Bug Reports Considered Harmful?"** — codex citing ResearchGate.
- **5 Whys single-cause bias** — claude-vendor citing Wikipedia + Minoura Toyota + Card BMJ 2017.
- **Pearce et al. "Asleep at the Keyboard" 40% Copilot security vulnerability** — codex citing CACM.
- **"Peacemaker or Troublemaker" arXiv:2509.23055** — claude-vendor.
- **"12 Angry AI Agents" arXiv:2605.01986** — claude-vendor.
- **"Debate or Vote" arXiv:2508.17536** — codex.
- **SLEAN arXiv:2510.10010** — claude-vendor (raw).

### Unverified / single-vendor claims (flag as low confidence)

Per ADR 011 discipline, the following data-points appeared in single inputs only and should be treated as **low-confidence / possibly hallucinated** until independently verified:

- **deepseek-r1 "2023 GitHub study found 68% of developers prefer tools that automate fixes"** — no corroboration; possibly invented.
- **deepseek-r1 "NeurIPS 2023 paper found 'pick-best' strategies outperformed synthesis in 70% of coding tasks"** — no corroboration; possibly invented.
- **grok "Facebook engineering blog 2021 25% degraded prose-review quality"** + **"Chromium project split unified PRs in 2019"** — no corroboration from web-grounded gemini; treat as low-confidence.
- **grok "CodeClimate added auto-fix in 2018 due to user demand for actionable outputs, reporting 30% higher adoption post-pivot"** — single source.
- **grok "Semgrep integrated auto-fixes in 2022"** — single source, plausible but unverified.
- **mistral "GitHub Copilot initially focused on suggestions but later added auto-fix"** — coarse training-data recall; framing is broadly consistent with peer reasoning but the specific framing isn't anchored.
- **gemini "DeepRD benchmark performance cliff at L≈50 for B=16"** + **"GraphModQA Benchmark accuracy drop ~40%"** — gemini was the one web-grounded perspective and these were cited as 2025 sources, but specific URLs were not given; treat as low-confidence specifics within the broader well-supported pattern (LLMs degrade on graph inputs).
- **deepseek-r1 "GraphRAG benchmarks show 2-4× higher token costs vs linear prompts"** — single source.

### Inference markers (per ADR 011)

The following are aggregator inferences in this synthesis, not present in any single input:

- *[Inference]* The H1 / H4 coupling — that "verifier-only positioning + cluster-and-suggest" together yield the highest converged differentiation — is an aggregator-level read across multiple inputs that proposed pieces independently.
- *[Inference]* The classification of deepseek-r1's 7K-token output as "reasoning model behavior, not evidence density" is an aggregator-level pattern observation, not present in deepseek-r1's own output.
- *[Inference]* The classification of qwen's outright H2 FALSIFIED as possibly reflecting Eastern-tooling training-data bias is an aggregator-level speculation; qwen did not state this.
- *[Inference]* Treating the failure of 5 OpenRouter free-tier models + 2 deprecated paid models as positive evidence about konsensu's `cloud_free_only` preset reliability profile is an aggregator-level cross-reference to the project's existing memory.

### Opinion markers

The following are explicit aggregator opinion calls per ADR 011 framing:

- *[Opinion]* The recommendation to **drop H6 from near-term roadmap with 12-18 month re-evaluation gate** is an aggregator-level synthesis of 8 FALSIFIED + mimo's 12-18mo gate suggestion. No single input proposed exactly this combination.
- *[Opinion]* The recommendation that the smallest coherent subset is **H1 + H4 + H2-as-container-only** is an aggregator-level read across the four input proposals (claude-vendor 80%, codex's three-part, gemini's "Safe-Path", deepseek-r1's H1+H2+H4); no single input proposed exactly this exact subset.
- *[Opinion]* The interpretation that **konsensu's cross-vendor diversity itself constitutes the adversarial structure that makes synthesis safer than single-vendor multi-agent debate** is taken from claude-vendor's framing and treated as a positive positional asset; it could equally be framed as an unverified assumption pending empirical test.

---

*End of synthesis. Per ADR 011: this is operational/exploratory research. Adopting any direction here still requires its own implementation-time test plan.*
