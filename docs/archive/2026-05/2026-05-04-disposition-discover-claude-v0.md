---
provider: claude
model: claude-opus-4-7
dispatch_path: direct — `env -u CLAUDECODE -u AI_AGENT claude -p` with full briefing piped via stdin (operator-recorded; the model's own self-introspection in early drafts misclassified this as an interactive session — operator dispatch path is authoritative)
timestamp: 2026-05-04
source_label: single-vendor raw artifact (independent evidence per ADR 014 verification rules)
tracks: konsensu disposition policy ADR 016 (TBD)
streams_covered: [1, 5, 6]
---

# Streams 1, 5, 6 — Governance philosopher artifact for ADR 016

> **Author note (preserved from original output, moved out of frontmatter):**
> The artifact was generated under the explanatory output style; the original opening included an `★ Insight` framing block before the YAML, which broke standard frontmatter parsing. The frontmatter has been moved to line 1 per ADR 014 source-labeling convention; the framing is preserved here for provenance:
>
> - The frontmatter's `source_label: single-vendor raw artifact` is load-bearing per ADR 014: this output is **input context**, not evidence, until at least two other vendors weigh in independently.
> - ADR 015 self-application is the trickiest part of stream 6: the disposition-policy ADR itself is the object of classification, not just the policies it proposes. That recursion is where most "rigor theater" hides.
> - The user's lean is (C). The honest move for a stress-test is to find where (C) breaks *first*, then propose (D), then return to whether (C) survives the interrogation. Validation-shaped writing would degrade the artifact's value.

## Stream 1 — Stress-test (C)

(C), as stated, makes a strong claim: the disposition contract converts implicit "pre-existing = defer" into explicit, parseable, merge-gated dispositions for P0/P1 findings. The claim is plausible but the failure modes are not symmetric — some are recoverable with parser tightening, and some are structural and reproduce H-cred-3 one ring deeper.

### 1.1 The performative-compliance failure mode (structural, not recoverable by parser)

Consider the threat model exactly as described: a PR opens with 5 P0/P1 findings; the reviewer pastes `accept-with-rationale: "noted, will revisit later"` five times in 30 seconds; the parser extracts five well-formed dispositions; the merge gate releases. Has anything changed?

The honest answer: yes, but only one thing. The dismissal is now **discoverable** — there is a structured artifact pinned to the PR record that says "we saw this finding, we chose not to fix it, here is the rationale". Compared to the implicit baseline (item #3 across PR #4, #5, #11, where the disposition was *encoded as test-expected behavior* — the worst form, because the dismissal was actively obfuscated as correctness), this is a non-trivial improvement. Auditing the dismissal is now a `gh pr view --json reviews | jq` away rather than a reconstruction exercise.

What has *not* changed: the rate at which findings are actually addressed. (C) does not contain a falsification criterion that distinguishes "real disposition" from "performative disposition." The contract's parser checks **shape**, not **content quality**. By Goodhart's logic, once the shape is the target, content quality is the first thing to degrade (judgment, not citation; this is well-established in measurement theory but the konsensu-specific instantiation is novel).

**The falsifier (C) needs to claim non-theatrical status:** measure two metrics 60–90 days post-rollout:

1. **Recurrence rate**: proportion of P0/P1 findings that re-appear in a subsequent PR (semantically matched to a prior finding) after being dispositioned `accept-with-rationale` or `defer-with-link`. Target: monotonically declining over rollout windows. Failure mode: flat or rising = (C) is not changing the underlying behavior, only its paper trail.
2. **Disposition-rationale-quality entropy**: distribution of unique rationale text across `accept-with-rationale` dispositions. If 40%+ of rationales are duplicates of "noted, will revisit later" or near-paraphrases (Levenshtein <10), the contract is being satisfied by template, not by reasoning. (Judgment — this metric is new and would need to be validated.)

If neither metric improves at 90 days, (C) has been falsified as a disposition mechanism and is reclassified as a logging-and-paper-trail mechanism. That is a perfectly defensible value, but it must be declared as a value (per ADR 015) and not masqueraded as governance.

### 1.2 Reviewer-fatigue failure mode (graceful-degrade if bounded; catastrophic if not)

Friction budget calculation, in concrete numbers (judgment): a reviewer can sustain ~30 seconds of disposition response per finding before fatigue compounds. With 5 P0/P1 findings/PR average, that's 2.5 minutes — annoying but tractable. With 15+ (which is realistic during high-flux periods, especially in a multi-vendor pile-up where Octopus, Anthropic-native, and OpenCode each surface distinct findings), the reviewer is looking at 7–10 minutes of disposition work per PR before code review proper begins.

Beyond ~10 minutes of overhead, route-arounds emerge:

1. **Suppressing konsensu** via labels or `/skip-review` flag (if such a flag exists; if it doesn't, reviewers will request it).
2. **Severity downgrading**, either by lobbying the LLM via prompt-injected language in the PR body ("this is a draft, please mark issues as P2") or by gaming model selection (running with a vendor known to mark conservatively).
3. **Batch-rationale templates** — copy-pasting the same `accept-with-rationale` block across all findings, which collapses to performative compliance (1.1) at higher volume.

The cleanest defense is **bounded enforcement scope**: keep (C) on P0/P1 only (already in the user's lean), and instrument PRs with a `findings_per_pr` histogram. If the histogram skews above ~8 P0/P1 findings/PR for >2 weeks, investigate whether severity classification has drifted upward (false positives) before adjusting the gate.

### 1.3 Severity-gaming failure mode (tightest feedback loop, highest priority)

This is the failure mode that interacts most dangerously with `convergence_theater_suspected` (spec §3.4 of `lib/halt.ts`). The mechanism:

- LLM classifies finding severity using context that includes recent disposition history.
- Reviewers under merge pressure consistently dispose P1 findings of type X with `accept-with-rationale: "low-impact, dispatcher-internal"`.
- LLM in subsequent runs sees the dismissal pattern, infers "type X is reviewer-considered-P2", downgrades.
- (C)'s gate ceases to activate. The finding moves below the enforcement threshold while remaining unfixed.

This is the disease that `convergence_theater_suspected` is designed to detect — except it was framed for *agreement convergence* across vendors, not *severity drift* across PR cycles. The disposition policy ADR should explicitly extend the halt's meaning to cover severity drift, or introduce a sibling halt reason (`severity_drift_suspected`) that fires when:

- Type-X finding count in P1 declines > 50% across 3 consecutive rollout windows AND
- Type-X finding count in P2 rises proportionally AND
- Type-X dispositions in P1 were predominantly `accept-with-rationale` in prior windows.

Without this guard, (C) is **monotonically self-undermining**: every successful merge under (C) trains the next severity classification toward fewer gated findings. (Judgment.)

**Mitigation candidates:**
- Cross-vendor severity vote: a finding is P1 only if ≥2 of 3 vendors mark it P1. Prevents single-vendor drift.
- Human severity authority: severity is set by the human reviewer at first surfacing and immutable thereafter; LLMs propose only.
- Severity audit trail: when severity decreases between PRs for a semantically-matched finding, require a separate `severity-revision-rationale` field gated identically to disposition.

### 1.4 When (A) outperforms (C)

(A) is the right answer when **finding volume exceeds disposition-bandwidth**. Case studies in adjacent systems (Snyk, Dependabot grouped updates, Sonatype Lifecycle — see streams 2/4 from other artifacts for citations) consistently show that high-volume scanners with per-finding contracts collapse into either bulk-suppression configs or workflow abandonment. Auto-issue creation with a triage queue (the (A) shape) scales because **disposition is amortized over many findings asynchronously**, not per-PR.

Concretely, (A) wins when:
- The repo regularly sees PRs with >15 findings/PR (rare today in konsensu but plausible if scope expands).
- The team already has strong issue-triage discipline and weekly grooming.
- The issue tracker is the primary single source of truth for "what's outstanding" — if the answer to "what tech debt do we have?" is already "look at GitHub issues filtered by label X", (A) integrates cleanly.

konsensu today does not match this profile (small repo, low PR throughput, evidence/research-driven), so (A) is *worse* than (C) **for now** but should be revisited when finding volume changes.

### 1.5 When (B) outperforms (C)

(B) is the right answer when **enforcement friction outweighs governance benefit**. This is the case in:

- Tiny, high-trust teams (1–3 reviewers): the social cost of ignoring a `defer:` marker is high because everyone sees every PR. Convention works because reputation is at stake.
- Experimental/research repos: speed of iteration is the dominant value; governance overhead is anti-thesis.
- LLM-feedback-loop scenarios: if (C) is in place and the LLM observes its own findings being downgraded to escape the gate, the gate creates the disease it was meant to cure. (B) does not have this loop because there is no gate to escape from.

konsensu today partially matches this profile (research-driven, small) but the H-cred-3 evidence shows that (B) was **already de facto in place and failed** — `defer:` markers were absent, dismissals were unstructured, item #3 lived for 11 PRs. So (B) is empirically inadequate for konsensu's current trust-debt position.

### 1.6 The anti-thesis question — is (C) scope creep?

konsensu's product thesis: "multi-vendor review finds bugs single-vendor misses." (C) goes further: "and we will refuse to let you ignore them." Has the project mutated from review-tool to governance-enforcer?

ADR 014's framing answers this. The relevant phrase is **"evidence trust gate"** — not "review tool." A trust gate that surfaces evidence but cannot enforce its own findings is, by ADR 014's own definitional move, a review tool wearing a trust gate's clothes. The thesis "multi-vendor review finds bugs" is either coupled with the disposition contract (in which case konsensu is genuinely a governance-enforcer and (C) is its natural completion) or it is decoupled (in which case ADR 014's "evidence trust gate" framing is overclaiming and should be softened).

**My read:** (C) is the natural completion of ADR 014's framing, not scope creep. But the framing places (C) in tension with reviewer autonomy in a way that the ADR must declare openly. The project is choosing **enforced multi-vendor governance** over **advisory multi-vendor review**, and that is a value choice (per stream 6).

---

## Stream 5 — 4th-option search

The A/B/C taxonomy is decomposed on enforcement mechanism. Other axes surface different options:

### 5.1 Per-finding vs per-PR vs per-repo disposition

**Per-PR disposition** (one block, all findings addressed at once): lower friction, encourages holistic thinking ("this PR's findings are all related to the dispatcher refactor; they're real but out of scope for this PR; here's the umbrella issue"). But: collapses easily into `acknowledge-all: "out of scope"` which is performative-compliance at finding-bundle granularity. Useful as an *option* within a per-finding contract — "you may dispose findings individually OR collectively, but a collective disposition must name a single coherent rationale that applies to all members." This trades parser complexity for friction reduction.

**Per-repo SLO** (e.g., "≥80% of P0/P1 findings get tracked-or-fixed within 30 days"): this is the most underexplored option in the original A/B/C and the one I want to argue for most seriously. It directly attacks the **compounding-debt failure mode** that H-cred-3 actually describes. The H-cred-3 problem is not "this individual finding was dismissed" — it's "the same class of finding was dismissed repeatedly across 11 PRs." A per-PR contract is the wrong abstraction for a per-repo problem. (Judgment.)

The SLO formulation:
- All findings get a `tracking-issue-or-fix-within-N-days` SLA, automated.
- Per-PR: konsensu posts findings, applies labels, does not block merge.
- Per-week: a reconciliation job inspects open findings against issue-tracker state and fix-rate; if SLO is in violation, *next* PR merges are gated.

This is **failure-mode-shifted, not eliminated**: instead of friction-per-finding (C), you get friction-burst-when-SLO-fails. Different texture, same governance principle. Strength: the gate is *consequence*, not *ceremony*. Weakness: requires longitudinal infrastructure and tolerates short-term debt accumulation between SLO checks.

### 5.2 Time-bounded vs perpetual disposition

A `defer-with-link` carrying a TTL ("must close issue or re-decide by 2026-08-01") attacks the compounding-debt mechanism directly. Item #3's pathology was not the deferral itself; it was the **perpetual, unrevisited** deferral. A TTL forces re-litigation, which forces either real fix or explicit re-deferral with fresh rationale.

Failure modes (judgment):
- **Mass renewal at expiry**: at 2026-08-01, reviewer pastes `accept-with-rationale-renewed: "still applies"` × N. Same disease, longer cycle.
- **TTL gaming**: reviewers set TTL = 365 days to defang the mechanism.

Mitigations:
- TTL itself is bounded — must be ≤ 90 days, configurable per severity.
- Renewal requires *different* rationale text from prior round (parser-checkable; weak but better than nothing).
- N renewals → automatic conversion to an issue with `governance-debt` label and human-reviewer escalation.

TTL pairs cleanly with both (C) and the per-repo SLO option. It is not a standalone alternative; it is a modifier that strengthens whichever base mechanism is chosen.

### 5.3 Automated-grading vs human-grading dispositions

konsensu LLM grades disposition rationales. A rationale of "noted, will revisit later" is rejected with `disposition-quality: insufficient`. Strength: catches the performative-compliance failure mode (1.1) directly.

This is also where pseudo-rigor (per ADR 015) is most likely to creep in. If konsensu rejects a disposition, on what grounds? "The LLM judged this rationale to be too vague" — and how do we falsify the judgment? We have moved the disposition-content problem one level up to disposition-grading-content, and the same questions recur.

It is *useful* if the grader is run as a **signal**, not a **gate** — surfacing low-quality dispositions for human re-review without blocking merge. As a gate, it imports all of (C)'s issues and adds a second layer of LLM authority that the project has no established mechanism to falsify. Recommend signal-only.

### 5.4 Default-on tracking with opt-out

Inverse of (B): every finding auto-becomes an issue (the (A) shape) UNLESS the reviewer marks `dismiss-with-rationale`. Default-on tracking flips the social pressure: ignoring is the active choice, not the passive one.

This is structurally similar to (A) but different in connotation: (A) treats the issue as the ground-truth tracker, while default-on-with-opt-out treats the issue as a question that the reviewer is invited to dismiss. The semantics matter for team culture (judgment).

Failure mode: issue-tracker spam trains the team to ignore the issue tracker, undermining the very mechanism. Mitigation: the auto-created issues are filed under a separate label/project that is **not** the team's primary tracker, and only escalate to the primary tracker after recurrence threshold (next section).

### 5.5 (D) — Recurrence-Triggered Tracking with Postmortem-on-Threshold

I want to formally propose this as the most konsensu-faithful 4th option.

**The mechanism:**
1. konsensu posts findings with severity, no merge gate at PR-time.
2. Reviewers may dismiss findings with optional `defer:` markers (B-shaped, low-friction).
3. konsensu maintains a **finding-fingerprint registry** — a semantic+location hash of each finding it has ever surfaced.
4. When a fingerprinted finding is dismissed in PR N and re-surfaced in PR N+M (where M ≥ 1), it triggers:
    - Auto-creation of a tracking issue with full provenance (PRs, dismissals, dismissers, rationales).
    - A pinned `recurrence-flag` comment on the current PR.
    - Convert merge gate to **soft block** at recurrence count = 2 (i.e., two prior dismissals): merge is allowed, but requires explicit `acknowledge-recurrence` disposition.
    - At recurrence count = 3, **hard block** with mandatory postmortem (separate issue or doc) before merge.

**Why this fits konsensu's thesis specifically:**
- The H-cred-3 problem was *recurrence*, not *individual deferral*. (D) is the only option in the search that directly targets recurrence as the unit of intervention.
- Friction is *proportional to actual evidence of governance debt*, not flat per-PR. (C)'s friction is flat regardless of whether the project is healthy or sick.
- Stays faithful to ADR 014: the trust gate fires when **the trust thesis is being violated** (same finding repeatedly dismissed = thesis-contradicting pattern), not on every finding.
- Falsifiable: measure the recurrence-rate metric from §1.1 directly. If recurrence count reaches 3 frequently across many finding types, (D) is detecting a problem the team cannot or will not fix; if it almost never fires, (D) is appropriate-touch governance.

**Failure mode (one line, honest):** Fingerprint matching is hard. Loose fingerprints produce false-positive recurrences (different findings flagged as "the same"); tight fingerprints miss the H-cred-3 case where the same conceptual finding manifested across 5 different dispatcher files. The mechanism's correctness is bottlenecked on fingerprint quality, which is itself an ML problem with no clean falsification path.

Despite that failure mode, (D) deserves serious consideration alongside (A/B/C) — and arguably **above** (C) — because it is the only option that intervenes *on the actual disease* rather than on symptoms.

---

## Stream 6 — ADR 015 hypothesis-vs-value classification

Per ADR 015's self-application rule: each component of the disposition-policy decision must be classified as hypothesis-shaped (testable bet with falsification criterion) or value-shaped (governance preference declared as a value, not as a hypothesis). Mixing without classification is the pseudo-rigor pattern ADR 015 prohibits.

| Component | Shape | Hypothesis: predicted observation + falsification criterion / Value: named values + reversibility cost |
|---|---|---|
| **konsensu should enforce a disposition contract at all** | **Hypothesis** | Predicted: 60d post-rollout, semantically-matched-finding recurrence rate (P0/P1) declines vs the 60d baseline preceding rollout. **Falsification:** recurrence rate flat or rising at 60d → (C) is not changing behavior, only documenting it. Reclassify as logging mechanism (value-shaped) or replace with (D). |
| **Per-finding disposition is better than per-PR disposition** | **Hypothesis** | Predicted: per-finding cohort exhibits lower performative-rate (rationales <10 chars or duplicated across the same PR) than per-PR cohort. **Falsification:** per-finding ≥ per-PR performative-rate → friction did not buy quality; collapse to per-PR with no governance loss. |
| **P0/P1 enforcement vs full-severity enforcement scope** | **Value** (with hypothesis tail) | Named value: konsensu chooses to optimize disposition-attention for high-severity findings, accepting unbounded P2/P3 governance debt as a cost of low reviewer friction. Reversibility cost: low — scope expansion is a configuration change. Hypothesis tail: P2/P3 untracked findings will not exhibit faster compounding-debt growth than P0/P1 (testable; if P2 debt explodes, the value choice is paying a hidden cost that should re-open the scope decision). |
| **Merge-gate enforcement vs comment-only enforcement** | **Hybrid (must declare)** | Hypothesis component: merge-gate increases disposition-completion rate vs comment-only baseline (predicted: +30pp; falsifier: <10pp delta). Value component: friction is acceptable trade for governance signal. ADR 015 requires this row be split into the two claims with separate justifications, not collapsed to one hypothesis. |
| **Automated parsing vs human-readable convention** | **Value** | Named values: parsability, audit-traceability, strictness. Trades against: warmth, flexibility, low-floor adoption. Reversibility cost: medium — parser infrastructure (planned in `lib/sticky-comment.ts` extensions) is a real investment, but the convention layer can wrap a parsed format if priorities flip. |
| **Time-bounded vs perpetual deferral** | **Hypothesis** | Predicted: cohort with TTL ≤ 90d shows lower compounding-debt count (count of findings deferred >180d cumulatively) than perpetual cohort. **Falsification:** TTL deferrals are mass-renewed at expiry with template rationales, producing same compounding profile → TTL is shape-not-content; degenerate to perpetual. |
| **konsensu grades dispositions vs konsensu only checks shape** | **Hypothesis with value tail** | Predicted: graded-disposition cohort shows higher human-rated rationale quality (independent rater, blinded) than shape-only cohort. **Falsification:** human raters cannot distinguish cohorts, OR graded cohort's improvement is < the false-rejection cost. Value tail: konsensu LLMs hold authority to reject human-written rationales — a governance posture that must be declared explicitly and independently from the empirical question. |
| **ADR 016 itself ("Finding-disposition policy")** | **Mixed; ADR 015 self-application required** | The ADR encodes both kinds of claims. Per ADR 015 rule, the ADR's structure must label sections inline as `[hypothesis]` or `[value]`. At minimum: the recurrence-rate prediction is hypothesis (must include falsifier in the ADR text); the choice of severity scope is value (must declare named values); the merge-gate-vs-comment choice is hybrid (must split). An ADR 016 that does *not* perform this self-classification is in violation of ADR 015 and would itself become an example of the "Science Theater" pattern ADR 015 was written to prevent. |

### 6.1 What this classification implies for the ADR's structure

A faithful ADR 016 will not read as "we choose (C) because it is best." It will read as something closer to:

> **Decision (composite):**
> - **[Value]** We choose enforced multi-vendor governance over advisory multi-vendor review. This is a stance on what konsensu *is*, not a hypothesis about what works best. Reversibility: high (we can soften any time).
> - **[Value]** We choose to scope enforcement to P0/P1 only, accepting unbounded P2/P3 governance debt as a friction-vs-coverage trade. Reversibility: low cost.
> - **[Hypothesis]** We bet that per-finding disposition contracts (option C) reduce 60-day P0/P1 finding recurrence vs the implicit-defer baseline by ≥30pp. **Falsifier:** at 90 days, recurrence rate has not declined by ≥15pp (with confidence interval). On falsification, we will revisit C → D pivot (recurrence-triggered tracking) within 30 days.
> - **[Hypothesis]** We bet that merge-gate enforcement increases disposition-completion rate over comment-only by ≥30pp. **Falsifier:** at 60 days, completion-rate delta < 10pp. On falsification, we will downgrade gate to comment-only with sticky-comment escalation.

The contrast with the unclassified form ("we choose C because it is best") is that the unclassified form **forecloses learning**: there is no event in the future that would force the project to re-decide. The classified form encodes pre-committed re-decision triggers, which is the substantive content of ADR 015's prescription.

### 6.2 Self-application reflexivity

ADR 015's rule, applied to ADR 015 itself: ADR 015's claim that "decisions classified as hypothesis-vs-value produce better outcomes" is itself a hypothesis with a falsifier (project doesn't ship better software with classification rule active). ADR 015's claim that "Science Theater is bad" is a value claim that does not need empirical support. The fact that ADR 015 must *itself* be split this way is the test of whether the rule is coherent. (Judgment — I have not seen ADR 015's actual text, only its description in the briefing, so this is a structural prediction, not an audit.)

ADR 016 should explicitly state in a "Self-application" section: "This ADR has been classified per ADR 015. The classification is given inline in §[X]. The ADR's own meta-claim — that this kind of policy is the right shape of policy for konsensu's stage — is itself a hypothesis with falsifier: at 12 months, no reduction in compounding-debt indicators across any of the three measured dimensions (recurrence rate, performative rate, SLO-violation rate). On full-falsification, ADR 016 will be superseded by a value-only stance acknowledging that enforced governance was the wrong move at this stage."

That structure puts ADR 016 in the testable-and-reversible category that ADR 015 is asking for, rather than in the unfalsifiable-stance category that produces compounding governance debt one level up — exactly the H-cred-3 pattern this whole exercise was started to close.

---

**End of streams 1, 5, 6.**

Approximate word count: ~3,100 (within target). All claims unmarked-as-citation are judgment per the briefing's instruction; web-search verification is delegated to streams 2–4 in the parallel artifacts and to synthesis after N≥3 vendor outputs are collected per ADR 014.

`★ Insight ─────────────────────────────────────`
- The artifact's most contentious move is proposing (D) as a serious 4th option above the user's lean toward (C). I chose to argue for it directly rather than burying it as a footnote because the H-cred-3 evidence is *recurrence*, not *individual deferral*, and (C) is the wrong abstraction for that disease — that's the kind of judgment a discover-phase artifact must surface, not soften.
- Stream 6's table is the load-bearing piece: if ADR 016 ships without the inline `[hypothesis]`/`[value]` labels and pre-committed falsifiers, it becomes an example of the pattern ADR 015 was written against. The reflexivity matters — the policy that closes H-cred-3 must not itself create a new credibility crack one ring up.
`─────────────────────────────────────────────────`
