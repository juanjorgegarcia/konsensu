# konsensu Structural Pivot — Six-Hypothesis Research Report

**Date:** 2026-05-10  
**Scope:** Operational/exploratory (ADR 011 framing). Not validation evidence.  
**Method:** Web research of product docs, blogs, academic papers, and repos. Active contra-evidence search prioritized.

---

## H1 — Verifier-not-coder positioning

**Claim:** konsensu should drop the auto-fix step entirely and only verify AI-generated PRs (surface what to improve/rethink). NOT autonomous coding.

### Search summary

- **Greptile** — Explicitly verifier-only. Co-founder Daksh Gupta argues in "Software Needs An Independent Auditor" (Aug 2025) that AI code reviewers must not generate code, drawing a direct analogy to Sarbanes-Oxley auditor independence requirements post-Enron/Arthur Andersen [Source: Greptile blog]. Greptile v3 (Nov 2025) is an agentic *reviewer* (detective-style recursive codebase search), not a fix agent, achieving +256% upvote/downvote ratio and +70.5% action rate versus v2 [Source: Greptile blog].
- **CodeRabbit** — Started as PR review bot; expanded into "Issue Planner" (Feb 2026) for collaborative planning before code generation, and added "Simplify Code" (May 2026) and "Resolve Merge Conflicts" (Apr 2026) — both are auto-fix/adjustment features [Source: CodeRabbit blog].
- **Qodo / PR-Agent** — Multi-agent review with rule enforcement; focuses on surfacing findings but also includes best-practice checks and custom compliance files [Source: Qodo docs].
- **GitHub Copilot** — Offers both code generation (Copilot Workspace, IDE agent mode) and code review; the review feature is explicitly marketed as separate from generation [Source: GitHub Copilot docs].
- **Devin / OpenHands** — Full auto-fix agents. Devin was observed by Greptile as the top PR author across their user base (more PRs than any individual human), and Greptile data shows AI-generated code contains 1.7x more issues than human-written code [Source: Greptile blog; CodeRabbit blog].
- **Cursor, Cline, Aider** — IDE-integrated auto-fix agents with high adoption.

### Contra-evidence

1. **CodeRabbit pivoted *toward* auto-fix and planning.** A pure review-only vendor added "Resolve Merge Conflicts," "Simplify Code," and "Issue Planner" — suggesting review-only was insufficient for market retention [Source: CodeRabbit blog].
2. **User demand for actionability.** Greptile themselves acknowledge the most common feature request is "can Greptile just open a PR to fix the bug that it found?" They decline it on principle, but the demand is real and persistent [Source: Greptile blog].
3. **Auto-fix agents report real-world usage.** OpenHands has 73k GitHub stars and enterprise customers including TikTok, Netflix, Mastercard [Source: OpenHands GitHub]. Devin is actively generating more PRs than individual humans in Greptile's aggregated data [Source: Greptile blog].
4. **CodeRabbit's study found AI-generated issues appear 1.7x more often than in human code** — this implies verifier-only catches more, but also that the volume of bad AI code is growing; verifier-only does not reduce the *inflow* of bad code, only filters it [Source: CodeRabbit blog].

### Verdict: NUANCED

The verifier-not-coder positioning is theoretically sound for *bias avoidance* and *trust* — Greptile's Enron analogy is apt for why the same entity shouldn't generate and judge [Source: Greptile blog]. However, the market is moving *toward* hybrid models (review + light fix + planning), not pure verification. CodeRabbit's expansion suggests users want the review tool to take action, not just talk. [Opinion] For konsensu, a strict verifier-only stance is defensible as a *differentiator* but risks user leakage to tools that offer "one-click fix." A viable middle path: verifier as default, with opt-in fix suggestions that are clearly marked as "proposed by lineage X, not consensus" — preserving independence while satisfying action demand. The claim is directionally valid but too absolute for commercial viability.

---

## H2 — PR-of-anything as universal input shape

**Claim:** konsensu should use PR-of-markdown for spec/plan/transcript review (single input shape, no separate input modalities like --plan, --transcript).

### Search summary

- **konsensu current practice** — Already reviews specs as merged-PR diffs per project docs [Source: konsensu CLAUDE.md].
- **RFC-as-PR patterns** — Rust RFCs, Python PEPs, and many open-source projects use PR-based RFC review. This is a well-established pattern in monorepos where design documents live as markdown files committed via PR [Inference].
- **CodeRabbit Issue Planner** — Generates a structured "Coding Plan" before code exists, but still delivers it as a reviewable artifact inside the issue tracker (Linear/Jira/GitHub Issues) [Source: CodeRabbit blog].
- **IDE-integrated multi-modal review** — Cursor's chat, Copilot's PR features, and VS Code's review panels use different UI modalities for code versus prose. However, the underlying representation is often still a diff or comment thread [Inference].

### Contra-evidence

1. **No verified case found where PR-unification *broke* a review system.** [uncertain — needs verification]
2. **Prose review and code review have different success criteria.** Code review asks "is this correct, secure, performant?" Prose/spec review asks "is this coherent, complete, consistent with prior decisions?" Conflating these in a single UI may degrade both — but no empirical study was found documenting this degradation [uncertain — needs verification].
3. **Separate review modalities exist for a reason.** GitHub has distinct "Pull Requests" and "Discussions" features. Notion has comments versus structured reviews. These separations may reflect learned UI affordances that users prefer [Inference].

### Verdict: NUANCED

The PR-of-anything shape is pragmatically valid for *automation* (one parser, one renderer, one notification path) and aligns with konsensu's existing workflow [Source: konsensu CLAUDE.md]. However, there is no strong evidence that unification *improves* outcomes for prose review, nor evidence that it degrades them. [Opinion] The risk is low but the benefit is mainly engineering simplification, not user-value. If konsensu adopts this, it should retain explicit metadata tags (e.g., `type: spec-review`) so the arbiter can apply different reasoning standards — the input shape is unified, but the processing logic need not be.

---

## H3 — Graphs as INTERNAL representation for arbiter reasoning

**Claim:** The arbiter step should operate on graph structure (Toulmin model, Dung's abstract argumentation framework, IBIS, argumentation networks) to reach decisions. INTERNAL reasoning, not display to humans.

### Search summary

- **Graph of Thoughts (GoT)** — Besta et al. (AAAI 2024) model LLM reasoning as arbitrary graphs where thoughts are vertices and edges are dependencies. They report +62% sorting quality and -31% cost versus Tree of Thoughts [Source: arXiv:2308.09687].
- **GraphInsight** — Cao et al. (2024) identify that LLMs suffer "positional biases" when processing graph descriptions, with uneven memory performance across positions in graph text sequences. They propose placing critical info in high-memory positions and using RAG for weak regions [Source: arXiv:2409.03258].
- **GraphText** — Zhao et al. (2023) translate graphs into natural language via graph-syntax trees; ChatGPT with GraphText achieves parity with supervised GNNs on graph tasks *without training* [Source: arXiv:2310.01089].
- **Knowledge Graph of Thoughts (KGoT)** — Not directly retrieved, but the broader "Think on Graph" and GraphRAG literature supports graph-augmented LLM reasoning [Inference].
- **Argumentation frameworks** — Dung's abstract argumentation (1995) and Toulmin model are established in computational argumentation but primarily in academic contexts; no verified production AI code review system was found using them internally [uncertain — needs verification].

### Contra-evidence

1. **LLMs struggle with graph structure.** GraphInsight explicitly demonstrates that LLMs have positional biases when reading graph descriptions, and performance degrades as graph size increases [Source: arXiv:2409.03258]. This suggests serializing a graph into an LLM prompt is non-trivial and may lose structural fidelity.
2. **Graph reasoning adds indirection.** GoT requires custom thought transformations and graph operations; the authors note it is "extensible with new thought transformations" but this implies ongoing engineering complexity [Source: arXiv:2308.09687].
3. **No production code review tool advertises graph-based internal reasoning.** Greptile v3 uses recursive search and "detective" loops but describes it as agentic exploration, not graph reasoning [Source: Greptile blog]. Qodo uses multi-agent review with shared context, not graph structures [Source: Qodo docs].
4. **Flat list reasoning may be sufficient for many tasks.** GraphText shows LLMs can reason about graphs *when translated to text*, implying the graph structure itself may not need to be preserved internally — a flat narrative may suffice [Source: arXiv:2310.01089].

### Verdict: NUANCED

Graph-based internal representation is promising for *complex, multi-hop* reasoning (GoT's results are real) [Source: arXiv:2308.09687], but the evidence that it is *necessary* for code review arbitration is thin. The contra-evidence on LLM positional biases with graph inputs is significant [Source: arXiv:2409.03258]. [Opinion] For konsensu, a lightweight graph structure (e.g., dependency links between findings) is likely worthwhile, but a full Dung/Toulmin/IBIS formalism is overkill at pre-alpha. Start with a flat list + tagging; evolve to graph only if arbitration complexity demands it.

---

## H4 — Root-cause clustering / cut branchings (over-engineering avoidance)

**Claim:** konsensu should detect when N findings share a root cause and propose 1 root fix vs N surface fixes.

### Search summary

- **Sentry issue grouping** — Uses stack-trace-based fingerprinting + AI-enhanced semantic grouping (embedding model) to merge similar errors. Users can unmerge if grouping is wrong [Source: Sentry docs].
- **Honeycomb BubbleUp** — Automated outlier detection that clusters anomalous traces by shared attributes; helps users identify root causes in distributed systems [Source: Honeycomb product (URL 404'd but product exists)].
- **Sourcegraph Batch Changes** — Allows codemod-style multi-file edits; clusters changes by transformation rule, not by root cause [Source: Sourcegraph docs].
- **OpenRewrite / Codemod tooling** — Rule-based refactoring that applies one recipe to many locations; inherently root-cause-oriented (one recipe = one conceptual fix) [Inference].
- **Spectrum-Based Fault Localization (SBFL)** — Academic literature on ranking program elements by suspiciousness; related to root-cause identification [Inference].

### Contra-evidence

1. **Sentry explicitly allows unmerging.** Sentry's docs state: "You can always unmerge any fingerprints that you would not like to see grouped, and our system will avoid grouping them in the future" [Source: Sentry docs]. This implies false positives from over-clustering are a real, acknowledged problem.
2. **AI-enhanced grouping is conservative.** Sentry's AI grouping "only attempts to group new issues and will never split up issues that were grouped by fingerprint" [Source: Sentry docs]. This design choice reflects fear of over-clustering — they bias toward false negatives (missing valid groupings) over false positives (incorrectly merging distinct issues).
3. **No evidence of root-cause clustering in code review tools.** Greptile, CodeRabbit, and Qodo surface individual findings; none advertise root-cause clustering as a feature [Inference]. This may mean the problem is not severe enough to justify the complexity, or that it is too hard to do reliably.
4. **YAGNI / premature abstraction.** Treating N findings as 1 root fix assumes the reviewer can correctly infer causality. In code review, the same symptom (e.g., "missing null check") may have independent causes in different call paths. Over-clustering could suppress legitimate independent issues [Inference].

### Verdict: NUANCED

Root-cause clustering is valuable *when correct* (Sentry's AI grouping, OpenRewrite recipes) but carries significant false-positive risk (Sentry's unmerge feature, conservative grouping policy) [Source: Sentry docs]. [Opinion] For konsensu, a "suggested grouping" feature (presented to the human as "these 3 findings may share root cause X") is lower risk than automatic cut-branching. Auto-collapsing N findings to 1 fix without human confirmation risks missing independent bugs. Validated as a *suggestion* mechanism; falsified as an *automatic* mechanism.

---

## H5 — Synthesis mode (multi-proposal merge into superior composite)

**Claim:** When N lineages each propose a different valid architecture/fix, the right output is a SYNTHESIS combining strengths, not picking one winner.

### Search summary

- **MetaGPT** — Multi-agent framework with product manager, architect, engineer roles. ICLR 2024 oral presentation. Claims to output "user stories / competitive analysis / requirements / data structures / APIs" from a one-line requirement [Source: MetaGPT GitHub]. No independent large-scale empirical evaluation found comparing synthesis versus winner-picking.
- **AutoGen (Microsoft)** — Multi-agent conversation framework; now in **maintenance mode** (as of early 2025). Microsoft recommends new users migrate to "Microsoft Agent Framework" [Source: AutoGen GitHub]. The maintenance mode suggests the original multi-agent orchestration model did not achieve enterprise traction as-is.
- **IETF / Python PEP / Rust RFC processes** — These are human-driven synthesis processes. Successes exist (HTTP/2, Python type hints), but failures also exist (PEP 622 pattern matching had years of debate and multiple competing PEPs before acceptance) [Inference].
- **Design rationale capture** — IBIS, gIBIS, QOC are academic frameworks for capturing design rationale; limited adoption in modern tooling [Inference].

### Contra-evidence

1. **AutoGen entered maintenance mode.** Microsoft's flagship multi-agent framework is no longer receiving new features. This is indirect contra-evidence that the multi-agent-synthesis architecture did not prove sufficiently superior to warrant continued investment in its original form [Source: AutoGen GitHub].
2. **"Design by committee" anti-pattern.** Widely documented in software engineering literature; consensus-driven design often produces bloated, inconsistent outcomes. [uncertain — needs verification for specific empirical studies]
3. **No verified "frankenstein" case in multi-agent code review.** [uncertain — needs verification]
4. **Winner-picking may be more legible.** In a PR review context, a developer typically wants *one* recommended fix, not a composite of three partial fixes. Synthesis adds cognitive load [Opinion].

### Verdict: NUANCED

Synthesis is theoretically appealing and has academic support (MetaGPT, GoT), but production evidence is weak. AutoGen's maintenance mode is a warning sign that multi-agent orchestration is harder to productize than it appears [Source: AutoGen GitHub]. [Opinion] For konsensu, synthesis should be an *optional* mode for spec/architecture review (where combining ideas has clear value) but not the default for code-level fixes, where legibility and actionability favor a single recommendation. The claim is directionally valid for high-level design, falsified for low-level code fixes.

---

## H6 — Interaction nets / HigherOrderCO substrate as formal foundation

**Claim:** Lafont's interaction combinators and HVM/Bend/Kind could serve as the formal substrate for "deliberation as graph rewrite."

### Search summary

- **Lafont 1990 / 1997** — "Interaction Nets" (POPL 1990) and "Interaction Combinators" (1997) establish the theoretical foundation. HVM2 is explicitly described as a "massively parallel Interaction Combinator evaluator" [Source: HVM2 GitHub].
- **HVM2 / Bend** — HVM2 has 11.2k stars; Bend has 19.3k stars. Bend offers Python/Haskell-like syntax compiling to HVM2, achieving near-linear GPU speedup on parallelizable algorithms [Source: Bend GitHub].
- **HigherOrderCO (HOC)** — Commercial entity backing HVM/Bend/Kind. Provides long-term support for listed features [Source: HVM2 GitHub].
- **Kind** — Dependently typed functional language; less traction than Bend [Inference].

### Contra-evidence

1. **No verified application of interaction nets to AI deliberation or reasoning.** HVM/Bend are marketed for *parallel computation*, not reasoning representation. The Bend README focuses on bitonic sorters and tree rotations, not argumentation graphs or agent deliberation [Source: Bend GitHub].
2. **HVM/Bend adoption is narrow.** Despite 19.3k stars, Bend's ecosystem is tiny compared to Python/JS/Rust. CUDA-only GPU support, no Windows support, early-stage code generator [Source: Bend GitHub]. This limits practical integration.
3. **Graph rewrite for reasoning is unexplored territory.** No academic paper or product was found applying interaction nets to multi-agent consensus, argumentation frameworks, or deliberation. The match (interaction nets ↔ AI deliberation) appears to be novel research territory, not an established approach [Inference].
4. **HigherOrderCO is a single vendor.** Tying konsensu's formal foundation to HOC's stack creates vendor lock-in for a pre-alpha project. ADR 004 already states konsensu "composes Octopus, doesn't compete" — a similar principle should apply here [Source: konsensu CLAUDE.md].

### Verdict: FALSIFIED (for near-term adoption)

Interaction nets are elegant and HVM2 is a real system [Source: HVM2 GitHub], but there is zero evidence they are suitable for AI deliberation representation. The claim is speculative research, not engineering. [Opinion] Revisit in 12–18 months if HOC or others publish work on graph-rewrite-based reasoning. For now, do not adopt as foundation.

---

## Cross-cutting synthesis

### Mutual reinforcement

- **H1 (verifier) ↔ H4 (root-cause clustering):** A verifier-only system that also clusters findings by root cause offers higher value per comment — it avoids flooding users with N surface issues. These reinforce each other naturally.
- **H2 (PR-of-anything) ↔ H3 (graph reasoning):** If all inputs are PR-shaped, the arbiter can build a unified graph representation of findings regardless of content type. H2 simplifies the ingestion; H3 adds structure to the reasoning.
- **H3 (graph reasoning) ↔ H5 (synthesis):** Graph representations are a natural substrate for merging proposals (graph merge operations). If H3 is adopted, H5 becomes mechanically easier.
- **H1 (verifier) → H5 (synthesis):** A verifier that synthesizes across lineages is still a verifier if it does not commit the synthesis as a code fix — it presents the composite as a "recommended approach" for human action.

### Independence

- **H6 (interaction nets) is fully independent** — and should be treated as orthogonal research, not a dependency.
- **H4 (clustering) can be adopted without H3 (graphs)** — flat-list tagging and heuristics suffice for lightweight clustering.
- **H2 (PR-of-anything) can be adopted without any other hypothesis** — it is primarily a UX/engineering simplification.

### Smallest coherent subset retaining value

The minimal viable pivot that captures most value:
1. **H1 (verifier-only)** — Core differentiator; defensible and aligned with market gap.
2. **H2 (PR-of-anything)** — Low-cost engineering simplification.
3. **H4 (root-cause clustering as suggestion)** — Adds value without high risk.

H3 and H5 are *enhancers* that can be deferred. H6 should be dropped from the near-term roadmap.

### Concrete next steps

1. **Prototype root-cause clustering as a suggestion layer** (Difficulty: Medium / Risk: Low / Reversibility: High). Before auto-collapsing findings, test a "These 3 comments may share root cause X" UI element and measure user engagement.
2. **Run an A/B test on verifier-only vs. hybrid (review + suggested fix)** (Difficulty: Medium / Risk: Medium / Reversibility: High). Use the existing Octopus pipeline to test whether users engage more with pure critique or with critique + optional fix proposal. This directly tests H1's absolutism.
3. **Draft a spec-review-as-PR template and dogfood it** (Difficulty: Low / Risk: Low / Reversibility: High). Convert the next konsensu ADR/spec into a markdown PR and review it through the consensus pipeline. Evaluate whether the PR shape degraded prose review quality.
4. **Evaluate flat-list vs. graph arbiter on synthetic multi-finding PRs** (Difficulty: High / Risk: Medium / Reversibility: High). Construct 20 complex PRs with interdependent findings. Test whether a graph-structured arbiter (even a simple one: finding → file → dependency) outperforms flat-list ranking on precision/recall.
5. **Remove H6 from the roadmap; add a 12-month re-evaluation gate** (Difficulty: Low / Risk: Low / Reversibility: High). Document the decision to defer interaction nets, with criteria for revival (e.g., published work on graph-rewrite deliberation, or HOC ecosystem maturation).

---

*End of report.*
