---
title: Cross-vendor critique of consensus-review v1.1 input-quality hardening spec
date: 2026-05-06
type: research / cross-vendor critique
spec_under_review: docs/specs/2026-05-06-consensus-review-input-quality-hardening.md
voices:
  - claude-sonnet (sonnet-4-6, fresh context, different model from Opus 4.7 author)
  - codex (gpt-5.5, openai)
  - gemini (2.5-pro, google)
methodology: direct CLI dispatch in parallel via bash run_in_background; single shared
  prompt tempfile with full spec verbatim embedded; 600-word cap; "be honest not polite"
  constraint. Same workaround pattern documented in `reference_orchestrate_grapple_round2_codex_bug`.
prompt_path_authortmp: C:/Users/juanj/AppData/Local/Temp/konsensu-critique-prompt.md
output_paths_authortmp:
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-claude-sonnet.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-codex.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-gemini.md
---

# Cross-vendor critique synthesis

The consensus-review v1.1 input-quality hardening spec was drafted single-voice (Claude Opus 4.7) on 2026-05-06. The spec's own §9 self-flagged this limitation and recommended cross-vendor review before locking. This document captures that review.

## Vote distribution

| Voice | Verdict |
|---|---|
| Gemini (2.5-pro) | major revisions |
| Codex (gpt-5.5) | major |
| Claude Sonnet (4-6) | minor revisions |

Verdict-level split: 2 majors / 1 minor. **Applying the spec's own discipline** (per `project_consensus_review_v1_debate_synthesis`): cross-vendor agreement at PLAN level (concrete shared findings) is more robust than agreement at VOTE level (which letter wins). Sonnet's "minor" is hedged with two blocking issues, so plan-level signal is closer to "major" than the vote split suggests.

## Cross-vendor convergence (PLAN level)

### 3-of-3 (strongest signal)

**§3 Rule A is overbroad** — all three voices flagged the comment-as-mitigation rule as too loose:

- Gemini: *"creates a 'get out of jail free' card for vulnerabilities. Models often hallucinate that a comment 'addresses' a risk when it merely acknowledges it (e.g., `// TODO: fix race condition`)."*
- Codex: *"A comment can be wrong, stale, incomplete, or document the risk without mitigating it. The fix addresses one false-positive cluster, but turns 'comment exists' into a severity cap."*
- Sonnet: *"a model can interpret any `//` comment as a documented tradeoff and systematically suppress real P1s. No floor on mitigation quality is defined."*

**§4 default `unknown → don't concatenate` recreates silent failure** — all three voices flagged that the conservative default substitutes one failure mode for another:

- Gemini: *"the default 'unknown' policy ('err on NOT concatenating') will cause 'silent deaths' for any new model that puts its actual answer in the reasoning channel."*
- Codex: *"Default 'unknown' should err on NOT concatenating can silently drop valid answer text for answer-in-reasoning models, recreating the exact missing-output failure in another class."*
- Sonnet: *"the draft doesn't address what happens to unknown-classified models that ARE answer-in-reasoning — they silently produce zero findings, which is the original failure mode renamed."*

### 2-of-3 (strong signal)

**§5 "producing while 0 findings = bug" logic is wrong** (gemini + codex):

- Gemini: *"On clean code, a `producing` provider *should* emit 0 findings."*
- Codex: *"`Failure mode to flag: any provider classified as producing while emitting 0 findings` is also wrong: zero findings can be a valid review result."*

**§3 acceptance criterion is circular / weak** (gemini + sonnet):

- Gemini: *"weak, single-case threshold that doesn't prove the rule won't cause false negatives on real bugs."*
- Sonnet: *"Circular. The acceptance criterion tests exactly the five findings that *inspired* the rule [...] That's training-data validation."*

**§5 classifier specification is missing** (codex + sonnet):

- Codex: *"`hallucinated` cannot be reliably identified from schema alone."*
- Sonnet: *"The classifier heuristics for distinguishing `schema_blind` from `hallucinated` are not specified — both fail to produce valid JSON, but the spec says classification happens 'at parallel-dispatch layer' without describing the decision boundary."*

**§4 acceptance criterion has loophole** (codex + sonnet):

- Codex: *"`raw stdout for free_hy3 < 1000 chars` conflicts with raw-output persistence. Raw stdout should remain raw; the parser input should shrink. This criterion could pass by truncating evidence."*
- Sonnet: *"'or empty' is a loophole. A gate that aggressively strips the answer channel also passes this check while producing a new silent failure."*

**§6 collapsed `schema_failed_providers` loses §5 taxonomy** (codex + sonnet):

- Codex: *"`schema_failed_providers = count of others` collapses schema-blind, hallucinated, and CoT-leak into one misleading bucket. That loses the diagnostic value §5 introduced."*
- Sonnet (related): *"`accepted_findings` is post-dedupe [...] conflates provider input quality with dedupe quality."*

### Single-vendor strong findings

- **Codex**: §4 raw-stdout-persistence conflict — *"Raw stdout should remain raw; the parser input should shrink."* Critical because PR #29 (persist-raw) is the existing mechanism.
- **Codex**: quarantine-state.json fragile under *"concurrent runs, branch differences, prompt changes, and model version drift."*
- **Sonnet**: no un-quarantine path — *"If a provider gets fixed upstream, quarantine is permanent."*
- **Sonnet**: post-§4 interaction — *"`cot_leak` providers should classify as `producing` — the category becomes vestigial unless §4 partially fails. Interaction not addressed."*
- **Sonnet** (alternative): *"Parse both channels independently, attempt JSON extraction from each, prefer the channel that yields valid JSONL. Eliminates catalog maintenance entirely for the parse step."* — strong design alternative for §4.
- **Sonnet** (alternative): *"inject comment text inline into the diff context so the model sees the mitigation content, not just its presence."* — strong alternative for §3 Rule A.
- **Gemini** (alternative): *"A dedicated 'Consolidator' or 'Arbiter' pass should evaluate the validity of findings against the code context rather than overloading the 'Reviewer' prompt with complex conditional logic."* — strong alternative architecture for §3.

## Concrete revision list (extracted from convergence)

Items numbered for tracking; each cites the convergent voices that motivated it.

1. **§3 Rule A — evidence-gated mitigation** (3/3): change from "comment exists → severity cap" to "documented mitigation lowers severity only if the model can state the actual control and residual risk" (codex). Or alternative: inject comment text inline into diff context so model evaluates content, not presence (sonnet).
2. **§3 Rule B — strengthen format enforcement** (gemini noted brittleness): consider model-side schema enforcement (e.g., OpenRouter's `response_format: json_object` where supported) in addition to prompt rule.
3. **§3 acceptance criterion — break circularity** (2/3): test on a different PR diff than trial #4's source; add negative-control case (comment acknowledges risk but does not mitigate it).
4. **§4 default behavior — eliminate dual-failure mode** (3/3): instead of binary concat/no-concat for `unknown`, parse both channels independently and prefer the channel yielding valid JSONL (sonnet). Or use heuristic (c) self-healing variant (gemini).
5. **§4 acceptance criterion — decouple from raw-output persistence** (2/3): "raw stdout < 1000 chars" conflicts with PR #29's persist-raw. Re-frame as "parser input < 1000 chars" with raw evidence still captured. Remove "or empty" loophole; require positive signal (findings produced when real bugs exist).
6. **§4 catalog maintenance — define refresh trigger** (sonnet): OpenRouter free models rotate; spec needs a re-evaluation trigger or fallback when catalog entry is stale.
7. **§5 fix logical error** (2/3): "producing while 0 findings = bug" is wrong. Re-word the failure-to-flag mode; on clean code, 0 findings is valid. Distinguish "0 findings + valid JSONL output" (producing-clean) from "0 findings + no parseable output" (silent-failure).
8. **§5 classifier specification** (2/3): define decision boundary between `schema_blind` / `hallucinated` / `cot_leak`. Currently spec says "computed at dispatch time" which codex notes is structurally wrong (classification needs post-parse signal).
9. **§5 simplify taxonomy if no per-category remediation** (sonnet): if only action is "quarantine", binary `producing / non-producing` is sufficient for v1.1; defer 4-way taxonomy until per-category remediation paths exist.
10. **§5 add un-quarantine path** (sonnet): mechanism to reset quarantine when provider behavior changes (e.g., manual override, time-based expiry, schema-test re-evaluation).
11. **§5 quarantine-state.json robustness** (codex): address concurrent runs, branch differences, prompt changes, model version drift. Spec currently says "latest by start time" which doesn't handle these.
12. **§6 don't collapse §5 taxonomy** (2/3): report per-class counts (`schema_blind_count` / `hallucinated_count` / `cot_leak_count` / `producing_count`) instead of binary `valid_providers / schema_failed_providers`.
13. **§6 metric definition precision** (sonnet): split `accepted_findings` into pre-dedupe and post-dedupe counts. Spec currently conflates "parse + normalization + dedupe" into one number, hiding provider volume effects.
14. **§6 — `rejected_output_bytes` is vanity** (gemini): consider replacing with signal-to-noise ratio (valid JSON chars / total chars).
15. **§6 sequential dependency on Items 1-3** (sonnet): spec doesn't address how to validate Item 4 if Items 1-3 partially fail. Counters confounded by upstream changes — need explicit handling.

## Methodology note

Cross-vendor critique was dispatched directly via bash `run_in_background` parallelism, not via `/octo:debate`, because of the same orchestrator bug documented in `reference_orchestrate_grapple_round2_codex_bug`. Each vendor received the spec verbatim embedded in the prompt (no file-reading dependency), with structured response format. Wall time: ~6 minutes for the slowest voice (gemini).

Per ADR 011 (self-validation prohibition), this critique is operational evidence and not formal validation. The convergence patterns above are useful design signal, but should be triaged manually and not auto-applied to the spec without human judgment on tradeoffs.

## Recommended next steps

1. Address the 15-item revision list before un-drafting PR #30.
2. After revisions, re-dispatch a second round of cross-vendor critique to confirm the revisions resolved the flagged issues without introducing new ones.
3. Once cross-vendor consensus is "ship as-is" or "minor", un-draft PR #30 and proceed to implementation.
4. Capture the cross-vendor critique pattern (used here for the first time on a spec, not just on code) as a documented konsensu-internal practice — the methodology may warrant its own ADR or research note if it proves repeatedly useful.

---

# Raw critiques (verbatim)

## Gemini (2.5-pro)

```
## §3 Item 1 — Prompt amendment
- **Technical correctness**: Rule A ("Do not rate P1 if a mitigation is documented") creates a "get out of jail free" card for vulnerabilities. Models often hallucinate that a comment "addresses" a risk when it merely acknowledges it (e.g., `// TODO: fix race condition`). Rule B is brittle; models frequently prepend "Here is the JSON:" despite "No prose" instructions.
- **Validation**: "at least 3 of the 5 findings... downgrade" is a weak, single-case threshold that doesn't prove the rule won't cause false negatives on real bugs.
- **Missed**: The prompt assumes models can distinguish between a comment *mitigating* a risk and a comment *describing* the risk.
- **Alternative**: A dedicated "Consolidator" or "Arbiter" pass should evaluate the validity of findings against the code context rather than overloading the "Reviewer" prompt with complex conditional logic.

## §4 Item 2 — delta.reasoning gate
- **Technical correctness**: The static catalog approach is a maintenance debt trap. OpenRouter frequently updates models or swaps underlying providers without changing the ID (especially in `free` tiers).
- **Validation**: Acceptance rests solely on `free_hy3`. This is over-fitting to one model's current behavior.
- **Missed**: The default `unknown` policy ("err on NOT concatenating") will cause "silent deaths" for any new model that puts its actual answer in the reasoning channel.
- **Alternative**: Use Heuristic (c). If the main `content` stream is empty but `reasoning` contains valid JSON brackets, parse the reasoning. This is self-healing and catalog-independent.

## §5 Item 3 — Provider quarantine
- **Technical correctness**: High risk of false-positive quarantine. The spec states: "Failure mode to flag: any provider classified as producing while emitting 0 findings." This is logically broken. On clean code, a `producing` provider *should* emit 0 findings.
- **Validation**: The acceptance criteria for `deepseek_coder` and `deepseek_r1` are based on current failure states, not a guarantee that the classifier handles edge cases (like a model that is schema-blind on 9/10 runs but valid on 1/10).
- **Missed**: The "N=3 consecutive runs" trigger lacks a "reset" or "retry" mechanism. A temporary API glitch could permanently blind `konsensu` to a vendor.
- **Alternative**: Separate "Schema Adherence" (JSON vs Prose) from "Output Volume" (Findings vs 0 Findings). Only quarantine for repeated Schema Adherence failures.

## §6 Item 4 — Adherence reporting
- **Technical correctness**: Metadata addition is sound, but `rejected_output_bytes` is a vanity metric. 100kb of CoT is "worse" than 10 bytes of "Error 500" but doesn't necessarily mean the model is "lower quality."
- **Validation**: "Score.json contains all 5 fields" is a structural check, not a semantic one.
- **Missed**: No reporting on *partial* adherence (e.g., 5 valid JSON lines followed by 1 prose line).
- **Alternative**: Report a "Signal-to-Noise" ratio (Valid JSON Characters / Total Characters).

## Verdict
**major revisions** — The proposed quarantine logic incorrectly penalizes models that correctly find zero bugs, and the prompt-level mitigation rule creates a dangerous blind spot by trusting unverified comments over raw code risk.
```

## Codex (gpt-5.5)

```
## §3 Item 1 — Prompt amendment
- Technical correctness: Rule A is overbroad: `"Do not rate P1 if a mitigation is documented."` A comment can be wrong, stale, incomplete, or document the risk without mitigating it. The fix addresses one false-positive cluster, but turns "comment exists" into a severity cap.
- Validation: `"at least 3 of the 5 findings... downgrade severity... OR are dropped entirely"` can pass by suppressing findings without learning mitigation quality. It measures movement, not correctness.
- Missed: Require the finding to quote the mitigation and explain why it is insufficient before keeping P1. Also add a negative control where a comment acknowledges risk but does not mitigate it.
- Alternative: Make Rule A evidence-gated: documented mitigation lowers severity only if the model can state the actual control and residual risk.

## §4 Item 2 — delta.reasoning gate
- Technical correctness: Direction is right, but `"Default 'unknown' should err on NOT concatenating"` can silently drop valid answer text for answer-in-reasoning models, recreating the exact missing-output failure in another class.
- Validation: `"raw stdout for free_hy3 < 1000 chars"` conflicts with raw-output persistence. Raw stdout should remain raw; the parser input should shrink. This criterion could pass by truncating evidence. `"findings produced or empty"` is too weak; empty output could still be failure.
- Missed: Keep separate buffers: raw provider stream, parser candidate text, discarded reasoning bytes. Validate no CoT reaches parser while raw evidence remains auditable.
- Alternative: Prefer explicit provider/API controls to disable or exclude reasoning where available, then fall back to catalog semantics.

## §5 Item 3 — Provider quarantine
- Technical correctness: `"classification computed at dispatch time"` is wrong; classification depends on post-dispatch parse/normalization and sometimes semantic checks. `"hallucinated"` cannot be reliably identified from schema alone.
- Validation: `"deepseek_r1 → hallucinated"` bakes current trial labels into acceptance, but gives no falsifiable classifier rule. `"Failure mode to flag: any provider classified as producing while emitting 0 findings"` is also wrong: zero findings can be a valid review result.
- Missed: Quarantine state in `"latest runs/*/quarantine-state.json"` is fragile under concurrent runs, branch differences, prompt changes, and model version drift.
- Alternative: Split syntactic production status from semantic-quality labels. Quarantine on machine-checkable failures first; keep hallucination as diagnostic unless manually confirmed.

## §6 Item 4 — Adherence reporting
- Technical correctness: Useful, but `"schema_failed_providers = count of others"` collapses schema-blind, hallucinated, and CoT-leak into one misleading bucket. That loses the diagnostic value §5 introduced.
- Validation: `"score.json contains all 5 fields"` is mostly schema presence. It can pass with wrong counts. `"sticky comment renders the input-pool section above the score section"` tests placement, not truth.
- Missed: Define whether `"accepted_findings"` means raw parsed findings, normalized findings, or deduped clusters; the spec says all three: `"parse + normalization + dedupe"`, which hides provider volume and dedupe effects.
- Alternative: Report per-class counts plus total dispatched, parser-accepted findings, normalized findings, and deduped clusters separately.

## Verdict
**major** — The four items are directionally right, but several acceptance criteria can pass through suppression, truncation, or field presence without proving the underlying mechanisms are fixed. Tighten falsifiability before locking v1.1.
```

## Claude Sonnet (4-6, fresh context)

```
## §3 Item 1 — Prompt amendment

- **Technical correctness**: Rule A's scope is under-specified. "design note, or documented tradeoff in the same file" — a model can interpret any `//` comment as a documented tradeoff and systematically suppress real P1s. No floor on mitigation quality is defined.
- **Validation**: Circular. The acceptance criterion tests exactly the five findings that *inspired* the rule — "at least 3 of the 5 findings in the r1-c0..c4 cluster downgrade." That's training-data validation. It passes trivially if the rule pattern-matches the training case but fails on any other PR's comment style.
- **Missed**: Rule A and Rule B address orthogonal failure modes (false-positive inflation vs. CoT prelude) but share a single acceptance threshold. If validation fails, you can't isolate which rule failed. Also zero protection against false-negative amplification: Rule A could suppress real bugs whose mitigations are coincidentally commented.
- **Alternative**: Instead of trusting the model to judge comment quality, inject comment text inline into the diff context so the model sees the mitigation content, not just its presence. Keeps the rule tighter.

## §4 Item 2 — delta.reasoning gate

- **Technical correctness**: Option (b) is correct directionally. The `'unknown'` default → don't concatenate is the right conservative choice. But the draft doesn't address what happens to `unknown`-classified models that *are* answer-in-reasoning — they silently produce zero findings, which is the original failure mode renamed.
- **Validation**: The acceptance criterion "raw stdout for free_hy3 < 1000 chars **OR empty**" — "or empty" is a loophole. A gate that aggressively strips the answer channel also passes this check while producing a new silent failure. Need a positive signal: *findings produced* when real bugs exist, not just short output.
- **Missed**: Catalog maintenance process undefined. OpenRouter free models rotate. No trigger defined for when `reasoning_channel_semantics` needs re-evaluation. Stale catalog entries reproduce the original failure silently.
- **Alternative**: Parse both channels independently, attempt JSON extraction from each, prefer the channel that yields valid JSONL. Eliminates catalog maintenance entirely for the parse step.

## §5 Item 3 — Provider quarantine

- **Technical correctness**: N=3 threshold appears in the spec without justification. The classifier heuristics for distinguishing `schema_blind` from `hallucinated` are not specified — both fail to produce valid JSON, but the spec says classification happens "at parallel-dispatch layer" without describing the decision boundary.
- **Validation**: "Failure mode to flag: any provider classified as producing while emitting 0 findings" — this is a manual eyeball check, not an acceptance criterion. It's not falsifiable from the trial output alone.
- **Missed**: No un-quarantine path. If a provider gets fixed upstream, quarantine is permanent. Also: post-§4, `cot_leak` providers should classify as `producing` — the category becomes vestigial unless §4 partially fails. Interaction not addressed.
- **Alternative**: Binary `producing / non-producing` is sufficient for v1.1 action (quarantine). The 4-way taxonomy adds maintenance without changing the decision. Defer taxonomy until per-category remediation paths exist.

## §6 Item 4 — Adherence reporting

- **Technical correctness**: `accepted_findings` is post-dedupe ("surviving JSONL parse + normalization + dedupe") — conflates provider input quality with dedupe quality. A single prolific provider dominating before dedupe looks the same as broad coverage after.
- **Validation**: Sequential dependency on Items 1-3 ships first. If Items 1-3 partially fail, Item 4's validation is confounded — you can't tell whether the counters are wrong or the pool quality just changed.
- **Missed**: `cot_leak` providers before §4 ships: do they count toward `schema_failed_providers`? Interaction between Items 2 and 3 on Item 4's counter values isn't specified.
- **Alternative**: Split `accepted_findings` into pre-dedupe and post-dedupe counts — two numbers, one question answered cleanly.

## Verdict

**Minor revisions** — The architectural choices are sound and the empirical grounding is solid. The blocking issues are: (1) the §4 acceptance criterion's "or empty" loophole masks a new silent failure, and (2) §5 lacks a classifier spec, making the quarantine category unimplementable from this document alone. Fix those two before locking.
```
