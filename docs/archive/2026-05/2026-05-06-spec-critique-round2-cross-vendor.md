---
title: Cross-vendor critique round-2 of consensus-review v1.2 input-quality hardening spec
date: 2026-05-06
type: research / cross-vendor critique
spec_under_review: docs/specs/2026-05-06-consensus-review-input-quality-hardening.md (v1.2)
voices:
  - claude-sonnet (sonnet-4-6, fresh context via cwd=/tmp, different model from Opus 4.7 author)
  - codex (gpt-5.5, openai)
  - gemini (2.5-pro, google) — gemini-3 variants probed (gemini-3, gemini-3-flash, gemini-3.0-pro, gemini-3-pro-latest, gemini-3-pro-preview-06-05) all returned ModelNotFoundError 404 with gemini CLI 0.40.1; held to 2.5-pro pending CLI upgrade
methodology: same as round-1 — direct CLI dispatch in parallel via bash run_in_background; single shared prompt tempfile with full v1.2 spec verbatim embedded; 600-word cap; "be honest not polite" constraint; voices instructed to critique fresh without seeing v1.1 nor round-1 critique. Same workaround for `/octo:debate` codex Round-2 bug as round-1.
prompt_path_authortmp: C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round2-prompt.md
output_paths_authortmp:
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round2-claude.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round2-codex.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round2-gemini.md
---

# Cross-vendor critique round-2 synthesis

The consensus-review input-quality hardening spec was revised from v1.1 to v1.2 on 2026-05-06 by addressing the 15-item revision list from round-1 (`2026-05-06-spec-critique-cross-vendor.md`). Round-2 (this document) re-dispatched the same 3-voice cross-vendor critique against v1.2 to test whether the revisions resolved the original concerns without introducing new ones. They did not — round-2 surfaced 19 new revision items, including 3 structural blockers introduced by the v1.2 fixes themselves.

## Vote distribution

| Voice | Verdict |
|---|---|
| Codex (gpt-5.5) | major revisions |
| Claude Sonnet (4-6) | minor revisions |
| Gemini (2.5-pro) | minor revisions |

Vote split: 1 major / 2 minor (round-1 was 2 major / 1 minor — verdict polarity inverted while the same "vote != signal density" pattern held). Sonnet was again the densest voice in actionable findings (7 single-vendor strong items vs codex 3 vs gemini 1) despite being one of the two `minor revisions` voices. The discipline observation from round-1 holds: PLAN-level convergence is more robust than VOTE-level alignment, and density of actionable findings is more predictive of pool quality than verdict word.

## Cross-vendor convergence (PLAN level)

### 3-of-3 (strongest signal — structural blocker)

**§4 prefer-content discards reasoning-channel data** — all three voices flagged that the v1.2 dual-channel decision rule "if both buffers yield ≥1 valid finding → use `content`" creates a new silent failure when both channels emit distinct valid JSONL:

- Codex: *"can discard better reasoning-channel findings when content has one trivial valid record and reasoning has the actual answer"*
- Gemini: *"creates a new silent failure. If a model provides valid, distinct findings in both the content and reasoning channels, the findings from the reasoning channel will be discarded"*
- Sonnet: *"if content yields 1 finding and reasoning yields 12, the spec silently drops 11 findings. This is undetectable without explicit logging"*

Convergent fix (gemini + sonnet explicit, codex implicit via "explicit quality rule"): **union + dedupe** the parsed JSONL records from both channels. Gemini's exact alternative: *"final_findings = parse(content_buffer) + parse(reasoning_buffer)"*. Sonnet: *"union and dedupe rather than prefer-content. Deduplication already exists; no new mechanism needed."* Codex: *"parse both with bounded scanning/extraction, then select by explicit quality rule: valid record count, schema completeness, diff-path grounding, then channel preference as tiebreaker."*

This is the most direct refutation of v1.2's §4 design. Notably, this regression was introduced by misreading round-1 sonnet's alternative (*"Parse both channels independently, attempt JSON extraction from each, prefer the channel that yields valid JSONL"*) as "prefer one channel" rather than "prefer the channel that yields valid JSONL when only one does, but union when both do".

### 2-of-3 (strong signal — structural blocker)

**§5 `>= 0` text vs `>= 1` pseudocode inconsistency** — codex + sonnet flagged the same internal contradiction:

- Codex: *"there is a direct contradiction. The field says `'producing' // parser extracted ≥0 valid JSONL records`, but classifier pseudocode says `if extract_jsonl(...).length >= 1 ... return 'producing'`. Zero findings cannot be represented unless there is an explicit valid empty record or envelope."*
- Sonnet: *"Prose says `producing` 'includes the 0-findings-on-clean-code case' (≥0 records), but the classifier pseudocode fires on `.length >= 1`. A valid-JSONL provider that finds zero issues fails the `>= 1` branch, falls through, and gets classified by subsequent heuristics — likely `schema_blind` if output is short. The inconsistency will cause a compliant implementation to misclassify producing-clean providers."*

Convergent fix (sonnet explicit): change `>= 1` to `>= 0` in the pseudocode AND add an explicit `raw_output_empty` guard above the decision tree to handle the zero-output case distinctly from the zero-findings case.

**§5 single enum cannot encode "cot_leak provider can also be producing"** — codex + gemini flagged the structural break:

- Codex: *"`provider_classification` is 5-way single field, then says 'a cot_leak provider can also be producing — these are independent labels'. A single enum cannot encode both."* Alternative: *"split into `parse_status: producing|clean|non_producing` and independent `diagnostic_flags: ['cot_leak', 'hallucinated', ...]`"*
- Gemini: *"the classify function should return an array of tags (e.g., ['producing', 'cot_leak']), not a single string, to align with the design intent"*

Convergent fix: split classification into two dimensions — a single-valued `parse_status` enum (binary or trinary) for the gating decision, and a multi-valued `diagnostic_flags` array for the diagnostics-as-IP layer (per ADR 018). Cascade fix into §6 schema: per-dimension counters instead of a single bucket sum.

This regression was introduced by adding a "Note on Rev 4 / §4 interaction" to v1.2 that explicitly stated "cot_leak and producing are independent labels" without adjusting the underlying enum schema to support that semantics.

### Single-vendor strong findings (round-1 lesson held: do not dismiss)

**Codex (3 single-vendor strong):**

- §3 `response_format: { type: 'json_object' }` enforcement conflicts with Rule B "newline-delimited JSON objects" output. JSON object mode pushes a single JSON object, not JSONL. Implementation-breaking. Alternatives: wrap output in envelope `{"findings": [...]}` if using object-mode, OR keep JSONL and skip object-mode entirely.
- §5 `unclassified` collapses HTTP timeouts, empty outputs, and API errors into a single bucket; should be distinct categories.
- §6 `items_shipped` self-attestation too easy — derived from "capability flags" the dispatcher sets on itself.

**Gemini (1 single-vendor strong):**

- §5 hallucinated heuristic `>50% of mentioned paths absent` is fragile — a model that hallucinates one critical but non-existent file path in all its findings stays under the threshold and is misclassified.

**Claude Sonnet (7 single-vendor strong — densest of round-2):**

- §3 PR #25 acceptance criterion "(if any)" is a **lethal loophole**: if PR #25's diff has zero findings that intersect inline comments, the criterion vacuously passes. Negative-control test is the strongest gate; PR #25 criterion should be equally concrete (require ≥1 finding exercising Rule A or pre-screen the diff).
- §3 multi-hunk mitigation distance — finding on line 200 with mitigation on line 180 (outside ±5-line injection window) sees no inline context and Rule A cannot fire. Cross-hunk mitigation is unhandled. Alternative: inject the function body containing the finding's line, capped at 1500 chars.
- §4 acceptance threshold (b) `< 2000 chars` will **falsely fail a legitimate provider** emitting 8 well-formed findings (~2400 chars). The threshold was derived from cot_leak recovery, not max legit output.
- §5 decision-boundary ordering not validated — heuristics order matters (hallucinated checked before cot_leak); a CoT-heavy model that mentions a stray training-data path gets tagged hallucinated not cot_leak. Ordering is unvalidated by trial-6 acceptance.
- §5 HTTP timeout and network errors produce empty raw output → falls to `unclassified`, but no `classifier_trace` can fire — silent diagnosis.
- §6 `capability flags` underspecified — items_shipped *"derived at run-time from prompt-version field, dispatcher capability flags, and telemetry-schema version"* — but capability flags are not defined anywhere in the spec.
- §6 coherence check `raw_parsed >= post_normalization >= post_dedupe` assumes normalization is monotone-decreasing. If normalization splits compound findings, `post_normalization > raw_parsed` is possible and the harness throws a false alarm.
- §6 no field tracks how many findings were Rule-A-downgraded (§3 impact). Without it, §6 cannot isolate whether score changes between runs are from §3 or §4.
- §3 ±5-line injection increases prompt → `total_output_chars` in §6 SNR denominator increases even when output improves; SNR can decrease despite the fix working correctly.

**Cross-section (sonnet):** §4 and §5 share `extract_jsonl` but the spec doesn't confirm they use the same parser instance. If §5's classifier uses a stricter parser than §4's tolerant parser (PR #25), a provider that §4 recovers as `producing` could be classified non-producing by §5's classifier.

## Concrete revision list (extracted from convergence)

Items numbered for tracking; each cites the convergent voices that motivated it.

1. **§4 prefer-content → union + dedupe** (3/3): replace "if both → use content" with "parse both; union the parsed JSONL records; pass through normal cross-provider dedupe". Eliminates data-loss case.

2. **§5 fix `>=1` to `>=0` in classifier pseudocode** (codex + sonnet): change classifier first branch to `if extract_jsonl(content).length >= 0 OR extract_jsonl(reasoning).length >= 0 [meaning: parse-success]`. Add explicit `raw_output_empty` guard above the decision tree.

3. **§5 split classification into two dimensions** (codex + gemini): replace single 5-way enum with `parse_status: producing | non_producing` (binary) + `diagnostic_flags: array of: clean | cot_leak | schema_blind | hallucinated | timeout | network_error | empty_output`. These coexist; `parse_status: producing, diagnostic_flags: ['cot_leak']` is valid.

4. **§6 per-dimension counters cascade** (consequence of #3): replace single-bucket counts with two-dimensional schema. Coherence checks update.

5. **§3 response_format vs JSONL conflict** (codex): drop `response_format: json_object` from v1.3 — keep prompt rule + tolerant parser only. Defer object-mode envelope as v1.4 candidate pending evidence prompt-only is insufficient.

6. **§3 PR #25 acceptance loophole** (codex + sonnet): pre-screen PR #25 for ≥1 finding that exercises Rule A; if absent, pick a different PR. Make the criterion non-vacuous.

7. **§3 multi-hunk mitigation distance** (sonnet): replace ±5-line injection with function-body injection capped at 1500 chars.

8. **§4 acceptance threshold (b)** (sonnet): drop the `< 2000 chars` constraint; replace with SNR-style ratio of in-channel useful content vs noise, OR remove the bound entirely (relying on raw-stdout persistence to bound diagnosable space without bounding parser input).

9. **§4 acceptance scan-cost hidden** (codex): track `scanned_chars_before_finding` for each channel separately; the existing acceptance shows only winning-channel size, hiding scan cost.

10. **§5 unclassified decomposition** (codex + sonnet): split `unclassified` into `timeout`, `network_error`, `empty_output`, and a true `unclassified` catch-all. Mandate `classifier_trace` even for empty/timeout cases.

11. **§5 hallucinated heuristic strengthening** (gemini): change from "≥50% paths absent" to "≥1 critical-path mention absent (path appears in ≥3 finding entries) OR ≥50% of total mentioned paths absent".

12. **§5 decision-boundary ordering validation** (sonnet): explicit list of evaluation order in pseudocode + add ordering validation to trial-6 acceptance (synthetic provider per category exercises each ordering branch).

13. **§5 acceptance overfit to anecdotes** (codex): keep current 3-anecdote validation but add structural test (synthetic provider per category) so classifier robustness is testable without depending on the same 3 providers.

14. **§5 / §4 parser-instance invariant** (sonnet): explicit invariant — §5 classifier MUST use the same `extract_jsonl` instance as §4 dispatcher. Add to spec text and to verification harness.

15. **§6 normalization monotone relax** (sonnet): relax coherence check; if normalization can split compound findings, drop the `raw_parsed >= post_normalization` constraint and add a `compound_findings_split_count` field.

16. **§6 capability_flags definition** (sonnet): add explicit definition. Specify that items_shipped derives from external version comparison (prompt-version field + dispatcher unit-test signature + telemetry-schema version), not from self-attested capability flags.

17. **§6 Rule-A downgrades counter** (sonnet): add `rule_a_downgrades_count` field to score.json so §3's impact is measurable independently from §4's impact.

18. **§3 SNR denominator interaction** (sonnet): note as known confound; track `raw_diff_size` separately so SNR numerator/denominator decomposition is interpretable across runs with different injection sizes.

19. **§3 ≥3-of-5 acceptance proof gap** (codex): require finding-level reasoning trace that explicitly cites Rule A's mitigation language for downgrades to count toward the ≥3 threshold; drops alone don't count unless the trace shows Rule-A reasoning.

## Methodology note

Same workaround pattern as round-1: `orchestrate.sh grapple` (slash: `/octo:debate`) remains broken on Round-2 codex per `reference_orchestrate_grapple_round2_codex_bug` (cited in spec §8). Direct CLI parallelism via bash run_in_background with shared prompt tempfile is the operational fallback.

**Author-context contamination check**: claude-sonnet was first dispatched with `--bare` flag to avoid CLAUDE.md auto-loading from the konsensu repo cwd. `--bare` failed instantly with "Not logged in · Please run /login" because it requires explicit `ANTHROPIC_API_KEY` env var (no OAuth keychain). Re-dispatched from `cd /tmp` without `--bare` so CLAUDE.md auto-discovery wouldn't fire (claude reads from cwd's CLAUDE.md, and `/tmp` has none). This is a fragile assumption about claude CLI's auto-discovery scope — if claude ever adds global discovery (e.g. `~/.claude.md`), the fresh-context property breaks silently. Worth instrumenting as a periodic smoke test if the cross-vendor methodology becomes pattern.

**Gemini model availability**: gemini-3 variants (`gemini-3`, `gemini-3-flash`, `gemini-3.0-pro`, `gemini-3-pro-latest`, `gemini-3-pro-preview-06-05`) all returned `ModelNotFoundError 404` from gemini CLI 0.40.1 at round-2 dispatch time. Held to gemini-2.5-pro for round-2. Post-round-2 the user upgraded gemini CLI to 0.41.2 via `npm i -g @google/gemini-cli@latest`; re-probe found `gemini-3-pro-preview` and `gemini-3-flash-preview` reachable on paid tier. Round-3 will use `gemini-3-pro-preview` (pro > flash for analysis depth; preview > 2.5 for newer training data). The gemini voice's identity therefore differs across rounds — vote-density patterns are noisier across rounds than they would be with a frozen lineup, but the cross-vendor convergence signal remains interpretable at the PLAN level.

**Round-2 pattern observation**: this is the second instance where the "minor revisions" voice (sonnet) was the densest in actionable findings. Round-1 same. If the pattern reproduces in round-3, it's worth canonicalizing: `verdict_word` is a poor proxy for "how much work is left to do" and `actionable_findings_count` is a stronger signal for arbiter design. ADR or research note candidate (already flagged in v1.2 spec §8 and earlier insight).

Per ADR 011 (self-validation prohibition), this critique is operational evidence and not formal validation. The convergence patterns above are useful design signal, but should be triaged manually and not auto-applied.

## Recommended next steps

1. Address the 19-item revision list before round-3.
2. Re-dispatch round-3 cross-vendor critique against the revised v1.3 spec.
3. **Stop condition for cross-vendor critique loop**: convergent (≥2-of-3) blocker count == 0 across a round. Round-1 had 2 × 3-of-3 + several 2-of-3. Round-2 has 1 × 3-of-3 + 2 × 2-of-3. If round-3 has zero convergent blockers, lock the spec. Otherwise, repeat. (Open question: is there a maximum round count before declaring the methodology insufficient and requiring human-only synthesis? Not encountered yet — leave open.)
4. Once spec locks, proceed to implementation per the spec's §7 trial-6 acceptance criteria (which themselves should be revised per #6, #11, #12, #13 above).
5. Capture the cross-vendor critique pattern (used here twice on a spec) as a documented konsensu-internal practice in its own ADR or research note. Two rounds of meaningful signal warrants explicit canonicalization of the methodology.

---

# Raw critiques (verbatim)

## Codex (gpt-5.5)

```
**§3**
Technical correctness: `response_format: { type: 'json_object' }` conflicts with `"Respond only with newline-delimited JSON objects"`. JSON object mode usually pushes one JSON object, not JSONL. This may break multi-finding output.

Acceptance: `"PR #25 diff: documented-mitigation findings (if any) downgrade"` is weak: if there are no such findings, it vacuously passes. `"≥3 of 5 findings... downgrade severity OR are dropped entirely"` also accepts dropped findings without proving the drop was caused by Rule A rather than parser/model variance.

Missed cases: mitigation comments outside `"same hunk +/- 5 lines"`; stale or false comments; comments documenting controls whose implementation is absent.

Alternative: switch output to one schema-wrapped object, e.g. `{ "findings": [...] }`, if using `json_object`; otherwise keep JSONL and do not enable object-mode response formatting.

**§4**
Technical correctness: the dual-channel parse is sounder than concatenation. But `"If both buffers yield ≥1 valid finding → use content"` can discard better reasoning-channel findings when content has one trivial valid record and reasoning has the actual answer.

Acceptance: `"parser-input chars from the channel ultimately used by the parser < 2000"` tests only the winning channel, not whether the parser had to scan 50K reasoning first. It could hide expensive or unsafe parsing behavior.

Missed cases: both channels contain partial, divergent, or contradictory valid JSONL; content has malformed JSONL plus reasoning has valid JSONL; reasoning has CoT plus buried valid records and content is empty.

Alternative: parse both with bounded scanning/extraction, then select by explicit quality rule: valid record count, schema completeness, diff-path grounding, then channel preference as tiebreaker.

**§5**
Technical correctness: there is a direct contradiction. The field says `'producing' // parser extracted ≥0 valid JSONL records`, but classifier pseudocode says `if extract_jsonl(...).length >= 1 ... return 'producing'`. Zero findings cannot be represented unless there is an explicit valid empty record or envelope.

Bigger contradiction: spec says `provider_classification` is 5-way single field, then says `"a cot_leak provider can also be producing — these are independent labels"`. A single enum cannot encode both.

Acceptance: expected labels are overfit: `"deepseek_coder → schema_blind"`, `"deepseek_r1 → hallucinated"`, `"free_hy3 → producing"`. It validates current anecdotes, not classifier robustness. Empty stdout → `unclassified` is also semantically poor; timeout/empty/error should be distinct.

Missed cases: invalid JSON with correct paths; valid JSON hallucinating absent paths; providers emitting `[]`; providers with API errors; multilingual prose; filenames mentioned in stack traces.

Alternative: split into `parse_status: producing|clean|non_producing` and independent `diagnostic_flags: ["cot_leak", "hallucinated", ...]`.

**§6**
Technical correctness: schema is useful, but inherits §5 ambiguity. `cot_leak_count` cannot coexist coherently with `producing_count` if cot_leak is an independent raw-output flag.

Acceptance: coherence check `total_dispatched == producing_count + schema_blind_count + hallucinated_count + cot_leak_count + unclassified_count` will fail or mislead if a provider is both producing and cot_leak. `"items_shipped" ... derived at run-time from prompt-version field, dispatcher capability flags, and telemetry-schema version` is too easy to self-attest.

Missed cases: score denominator should report excluded-after-dispatch vs excluded-pre-dispatch separately; probes for quarantined providers may affect output chars/counts unless isolated.

Alternative: report two separate tables: parse/adherence status counts and diagnostic flag counts, with explicit denominator for each.

**Cross-Section Concerns**
§4 recovers cot-leak providers, while §5 still models cot_leak as a mutually exclusive classification, and §6 requires mutually exclusive count arithmetic. This is the main structural break.

§3's JSONL/object-mode conflict can reduce parse success, which then triggers §5 quarantine and distorts §6 adherence metrics.

**Overall Verdict**
`major revisions` before implementation. The core direction is good, but the schema/classification contradictions and JSONL response-format conflict are implementation-breaking.
```

## Claude Sonnet (4-6, fresh context via cwd=/tmp)

```
## Critique: konsensu input-quality hardening v1.2

### §3 — Prompt amendment

**Technical correctness**: Sound. The evidence-gated Rule A correctly distinguishes control-specifying from acknowledgment-only comments. `response_format` catalog defaulting to `false` is the right conservative choice.

**Acceptance criteria**: The PR #25 criterion — *"documented-mitigation findings (if any) downgrade per Rule A"* — contains a lethal loophole. If PR #25's diff has zero findings that intersect inline comments, the criterion vacuously passes. The negative-control test is the spec's strongest gate; make PR #25's criterion equally concrete (require at least one finding that exercises Rule A, or explicitly call out that the diff was pre-screened for that property).

**Missed cases**: Multi-hunk diffs where the mitigating comment is outside the `+/- 5 lines` injection window. A finding on line 200 with its mitigation on line 180 would see no inline context and Rule A can't fire. The spec doesn't handle cross-hunk mitigation distance.

**Alternative**: Inject the entire *function body* containing the finding's line rather than a fixed ±5-line window. Bounded by a char cap (say 1500), more semantically coherent.

### §4 — Dual-channel parse

**Technical correctness**: Architecturally correct. One real gap: *"if both buffers yield ≥1 valid finding → use `content`"* is an unconditional preference. If content yields 1 finding and reasoning yields 12, the spec silently drops 11 findings. This is undetectable without explicit logging.

**Acceptance criteria**: Criterion (b) *"parser-input chars from the channel ultimately used < 2000"* will falsely fail a legitimate provider emitting 8 well-formed findings (~2400 chars). The threshold was derived from the cot_leak recovery case, not from the max legitimate output size. Needs an explicit carve-out or a higher threshold.

**Missed cases**: A provider that returns valid JSONL in both channels with non-overlapping findings (not a catalog artifact — possible if a model's reasoning refines its content answer). The spec treats this as a model artifact and silently discards reasoning findings.

**Alternative**: When both channels produce valid JSONL, union and dedupe rather than prefer-content. Deduplication already exists; no new mechanism needed.

### §5 — Provider quarantine

**Technical correctness**: Real spec defect. Prose says `producing` *"includes the 0-findings-on-clean-code case"* (≥0 records), but the classifier pseudocode fires on `.length >= 1`. A valid-JSONL provider that finds zero issues fails the `>= 1` branch, falls through, and gets classified by subsequent heuristics — likely `schema_blind` if output is short. The inconsistency will cause a compliant implementation to misclassify producing-clean providers.

**Acceptance criteria**: The trial-#6 acceptance list tests expected classifications but not decision-boundary ordering. The classifier checks `hallucinated` before `cot_leak`, so a CoT-heavy model that mentions a stray path from training data would be tagged `hallucinated` not `cot_leak`. The ordering is unvalidated.

**Missed cases**: HTTP timeout and network errors produce empty raw output — not covered by any of the five categories. Falls to `unclassified` but no `classifier_trace` can fire, making diagnosis silent.

**Alternative**: Fix `>= 1` to `>= 0` in the pseudocode and add an explicit `raw_output_empty` guard above the decision tree.

### §6 — Adherence reporting

**Technical correctness**: `items_shipped` derivation is underspecified — *"derived at run-time from prompt-version field, dispatcher capability flags, and telemetry-schema version"* — but `capability flags` are not defined anywhere in the spec. If Item 2 (dual-channel parse) ships without a capability flag, the field can claim full shipment when only Item 1 is active.

**Acceptance criteria**: The coherence check `raw_parsed >= post_normalization >= post_dedupe` assumes normalization is monotone-decreasing. If normalization splits compound findings, `post_normalization > raw_parsed` is possible and the harness would throw a false alarm.

**Missed cases**: No field tracks how many findings were Rule-A-downgraded (§3 impact). Without it, §6 can't isolate whether score changes between runs are from §3 or §4.

### Cross-section concerns

§4 and §5 share `extract_jsonl` but the spec doesn't confirm they use the same parser instance. If §5's classifier uses a stricter parser than §4's tolerant parser (PR #25), a provider that §4 recovers as `producing` could be classified non-producing by §5's classifier.

§3's ±5-line injection increases prompt output size, which raises `total_output_chars` in §6's SNR denominator even when output improves — SNR can decrease despite the fix working correctly.

### Overall verdict: `minor revisions`

The two convergent round-1 failures (Rule A overbroad, default-unknown silent failure) are correctly resolved. Three items need fixes before implementation: the §3 "(if any)" loophole, the §5 `>= 0` / `>= 1` inconsistency (real spec defect), and the §6 `capability flags` definition gap. None are architectural; all are text or boundary corrections.
```

## Gemini (2.5-pro)

```
## Critique of v1.2 Spec

### §3 Item 1 — Prompt amendment

- **Technical correctness**: Sound. The "evidence-gated mitigation" rule is a major improvement over v1.1. It correctly forces the model to justify severity downgrades by quoting and classifying the mitigation, preventing the "get out of jail free card" scenario where any `// TODO` comment would suppress a valid finding.
- **Acceptance criteria**: Strong and falsifiable. The inclusion of a negative control test (`// TODO: fix race condition`) is crucial for ensuring the rule isn't too loose. Testing against a different PR (#25) than the one that inspired the change avoids circular validation.
- **Missed cases**: The rule assumes a model can correctly assess if a documented control is "insufficient." A comment could lie (e.g., claim a lock exists where there is none), and a model might not be able to verify this, leading to an incorrect downgrade. This is an acceptable risk for a v1.2 rule, however.
- **Alternative**: None. The proposed mechanism is a robust, well-reasoned step.

### §4 Item 2 — delta.reasoning gate

- **Technical correctness**: The dual-channel parse is a clever, self-healing mechanism that avoids brittle, high-maintenance cataloging of model behavior.
- **Acceptance criteria**: Excellent. The criteria are specific, measurable, and correctly test that the fix recovers findings while also confirming that noisy data is being isolated (`parser-input chars < 2000`).
- **Missed cases**: The decision rule "If both buffers yield ≥1 valid finding → use `content`" creates a new silent failure. If a model provides valid, distinct findings in *both* the `content` and `reasoning` channels, the findings from the `reasoning` channel will be discarded.
- **Alternative**: Instead of picking one channel, concatenate the lists of *parsed JSONL objects* from both channels: `final_findings = parse(content_buffer) + parse(reasoning_buffer)`. This merges all valid findings, preventing data loss.

### §5 Item 3 — Provider quarantine

- **Technical correctness**: Mostly sound. The 5-way taxonomy and detailed quarantine state (composite key, branch isolation, version tracking) are excellent. However, the `classify` function's pseudocode appears to return a single classification, which is logically inconsistent with the spec's own correct observation that a provider can be both `producing` and `cot_leak` post-§4.
- **Acceptance criteria**: The validation plan is solid, testing against the known historical failures.
- **Missed cases**: The heuristic for `hallucinated` (`>50% of mentioned paths absent`) is fragile. A model could hallucinate one non-existent but critical file path in all its findings and still stay under this threshold.
- **Alternative**: The `classify` function should be defined to return an array of tags (e.g., `['producing', 'cot_leak']`), not a single string, to align with the design intent.

### §6 Item 4 — Adherence reporting

- **Technical correctness**: Excellent. This schema provides critical visibility into the pipeline's health, properly separating input quality from the final score. The inclusion of `raw_parsed`, `post_normalization`, and `post_dedupe` counts allows for precise measurement of each stage's effect. The `items_shipped` confound flag is an inspired and necessary addition for enabling valid longitudinal analysis.
- **Acceptance criteria**: Comprehensive and clear. The coherence checks ensure the metrics are mechanically sound.
- **Missed cases**: None. This section is robust.
- **Alternative**: None.

### Cross-section concerns

The interaction between §4 and §5 is the main concern. If the `classify` logic in §5 is implemented as a simple `if/else if` chain, it will incorrectly fail to label a provider as `cot_leak` if the §4 fix successfully recovers findings from the `content` channel. This would defeat the purpose of `cot_leak` as a diagnostic marker for misbehaving models, as stated in the spec.

### Overall verdict

**minor revisions**

The spec is exceptionally well-structured and empirically grounded. The proposed changes are significant improvements. The verdict is not `ship as-is` only because of the data-loss edge case in §4's decision rule and the logical contradiction in §5's classification pseudocode. These are minor but important fixes required before implementation.
```
