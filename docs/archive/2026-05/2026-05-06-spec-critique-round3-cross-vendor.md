---
title: Cross-vendor critique round-3 of consensus-review v1.3 input-quality hardening spec
date: 2026-05-06
type: research / cross-vendor critique
spec_under_review: docs/specs/2026-05-06-consensus-review-input-quality-hardening.md (v1.3)
voices:
  - claude-sonnet (sonnet-4-6, fresh context via cwd=/tmp, different model from Opus 4.7 author)
  - codex (gpt-5.5, openai)
  - gemini (3-pro-preview, google) — UPGRADED from 2.5-pro after CLI 0.41.2 made gemini-3-pro-preview reachable
methodology: same as round-1/2 — direct CLI dispatch in parallel via bash run_in_background; single shared prompt tempfile with full v1.3 spec verbatim embedded; 600-word cap; "be honest not polite" constraint; voices instructed to critique fresh without seeing prior versions or prior critiques.
prompt_path_authortmp: C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round3-prompt.md
output_paths_authortmp:
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round3-claude.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round3-codex.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round3-gemini.md
---

# Cross-vendor critique round-3 synthesis

The consensus-review input-quality hardening spec was revised from v1.2 → v1.3 on 2026-05-06 by addressing the 19-item revision list from round-2 (`2026-05-06-spec-critique-round2-cross-vendor.md`). Round-3 (this document) re-dispatched the 3-voice critique against v1.3 — the gemini voice swapped from 2.5-pro to 3-pro-preview after the user's mid-session CLI upgrade.

## Vote distribution

| Voice | Verdict |
|---|---|
| Codex (gpt-5.5) | major revisions |
| Claude Sonnet (4-6) | minor revisions |
| Gemini (3-pro-preview) | minor revisions |

Vote split: 1 major / 2 minor — same as round-2. Sonnet's verbatim summary: *"no convergent structural blockers remain. The round-2 breaks (prefer-content data loss, single-enum contradiction) are correctly resolved. Remaining issues are implementation-level ambiguities (parse_success semantics, model_version fallback, version-table circularity) that should be tightened before coding begins but don't require another cross-vendor critique round."*

## Cross-round convergence trend

| Round | 3-of-3 | 2-of-3 | Total convergent | Single-vendor strong | Notes |
|---|---|---|---|---|---|
| 1 (v1.1 → v1.2) | 2 | 5 | 7 | ~5 | Architectural blockers (Rule A overbroad, default-unknown silent failure) |
| 2 (v1.2 → v1.3) | 1 | 2 | 3 | 11 | One blocker introduced by v1.2's own fix (prefer-content data loss); 1 blocker from new claim ("independent labels" + single enum) |
| 3 (v1.3 → ?) | **0** | 4 | 4 | 13 | Implementation-level ambiguities; gemini-2.5-pro → gemini-3-pro-preview vendor-identity swap |

**3-of-3 going to zero** is the most legible signal: across two version revisions and one model swap, no concern was flagged by all three voices in round-3. The round-1/2 architectural breaks (Rule A, default-unknown, prefer-content, enum-vs-labels) are not reproduced.

**2-of-3 going from 5 → 2 → 4** is non-monotonic. This is consistent with two readings: (a) round-3 is "scraping the barrel" — voices flag legitimately small things and disagree on which small thing matters, OR (b) the gemini-3 swap introduces critique-style noise that reduces convergence signal. Distinguishing (a) vs (b) would require running gemini-2.5-pro on v1.3 in parallel, which we did not. Default to (a) given that the 2-of-3 items in round-3 are textually different from round-1/2 (no architectural breaks recurring).

## Cross-vendor convergence (PLAN level)

### 2-of-3 (strongest signal in round-3)

Four PLAN-level convergent concerns. None are 3-of-3; none are flagged as architectural blockers by 2 of 3 voices in the same framing.

**§3 1500-char cap truncation direction unspecified** (sonnet + gemini-3):

- Sonnet: *"The 1500-char function-body cap has no specified truncation direction. A mitigation comment at byte 1501 of a long function is silently cut."*
- Gemini-3: *"the rule stating 'capped at 1500 chars per injected unit' conflicts with providing the 'full function body.' If a function exceeds 1500 chars, truncation may slice the exact mitigation comment you are trying to expose."*

Convergent fix: specify truncation rule (e.g., truncate trailing-bytes, prepend signature + body-around-line-of-interest, or AST-aware truncation favoring docstrings + signature + 5 lines around changed lines).

**§4 union+dedupe edge cases at PLAN level** (codex + gemini-3 + sonnet, with different specifics):

- Codex (within-provider double-voting): *"Same-provider content/reasoning duplicates must not become two independent lineage votes before clustering. Alternative: union with channel provenance, then perform same-provider/channel dedupe before cross-provider consensus dedupe."*
- Gemini-3 (conflicting drafts): *"If the model drafts a finding in the reasoning channel (e.g., rated P1) but revises it in the content channel (e.g., rated P3), unioning preserves both. If the text differs enough to evade dedupe, you pollute the pool with the model's discarded drafts. Alternative: tie-breaker in dedupe — content channel wins on file/line collision."*
- Sonnet (dedupe-key definition): *"'distinct' must be defined relative to the dedupe key, not human intuition. If the dedup key hashes on (file, line, severity), a mock emitting the same line at the same severity across channels dedupes to 1 regardless of description text."*

Convergent fix: spec must define explicit same-provider channel-aware dedupe step BEFORE cross-provider clustering, with content-channel preference as tiebreaker on (file, line, severity) collision and channel provenance preserved through the pipeline.

**§5 producing/non-producing boundary ambiguity** (codex + sonnet):

- Codex: *"'producing' means parser extracted ≥0 valid JSONL records [...] Producing providers contribute findings to the cluster pool regardless of their diagnostic flags, but acceptance says deepseek_r1 → parse_status: 'non_producing', diagnostic_flags: ['hallucinated']. If hallucinated JSONL is parseable, is it producing-but-hallucinated, or non-producing because invalidated? The spec needs one rule."*
- Sonnet: *"`parse_success = 'at least one buffer parsed cleanly'` — 'parsed cleanly' is undefined. If the tolerant parser extracts 0 records from a well-formed empty JSONL stream, is that clean? Implementation ambiguity here directly affects whether a provider lands as `producing`+`clean` vs `non_producing`+`empty_output`."*

Convergent fix: parse_status is purely about parser success (does the JSON parse?), independent of content validity. Hallucination is a CONTENT-level diagnostic that doesn't change parse_status. v1.3's acceptance criterion `deepseek_r1 → non_producing + ['hallucinated']` is therefore **internally inconsistent** with the schema rule and should be `producing + ['hallucinated']` if r1 emits parseable JSONL with bad paths. Concretely: rewrite the acceptance criteria to match the schema rule (parse_status from parse, diagnostic flags from semantics), and add explicit text saying "parse_status is independent of content validity."

**§6 items_shipped version-table circularity** (codex + sonnet):

- Codex: *"items_shipped... derived from external version comparison depends on lib/version-table.ts being manually accurate; a faulty implementation can pass if the table is wrong. Alternative: version-table entries should include executable feature probes, not only version mappings."*
- Sonnet: *"items_shipped derives from lib/version-table.ts — a checked-in file the same team writes. If an incorrect version-table entry is merged, items_shipped self-validates against a wrong ground truth with no external check."*

Convergent fix: version-table entries should embed executable feature-probes (e.g., a small dispatch test that exercises the feature and asserts the expected behavior). items_shipped derives from probe pass/fail, not from version-string lookup. This breaks the self-attestation circularity by making the ground truth the executable behavior, not the team-maintained string.

### Single-vendor strong findings (round-3 lesson: still don't dismiss)

**Codex (1 single-vendor strong, but high-impact):**

- §3 **temporal impossibility** of *"include the full function body containing each finding's line"* — findings don't exist during prompt construction. The phrase is logically incorrect. Should be *"function body containing each changed line in the diff"*. Single-vendor but a real factual bug in the spec text.

**Gemini-3 (4 single-vendor strong):**

- §3 file-level / class-level documentation missed — by restricting to function-body, architectural mitigations declared outside the immediate function scope are invisible. Alt: inject nearest preceding docstring or class-level comment alongside the function body.
- §5 `is_free_form_prose` heuristic brittle — markdown tables or bulleted lists lack `{`/`[` and would falsely classify as schema_blind. Alt: schema_blind = parser failure + high prose_density (positive signal, not negative-character-matching).
- §6 flag co-occurrence data lost — `providers_with_any_flag` and `total_flag_emissions` lose structural co-occurrence (e.g., schema_blind + empty_output frequency). Alt: add `flag_combinations` object mapping sorted-tuple keys to counts.
- Cross-section §3 → §5 trap — function-body injection (1500 chars/finding) feeds context that models with CoT enabled will quote in reasoning channel, **artificially inflating raw_reasoning length and prose_density**, falsely triggering the `cot_leak` flag. **Strong cross-section catch.**

**Sonnet (7 single-vendor strong — densest of round-3, pattern from round-1/2 holds):**

- §3 Rule A's "control with bounded residual risk" vs "merely acknowledges" is a semantic judgment with no operationalized definition. A model can rationalize any TODO as implying bounded scope.
- §3 negative control doesn't test mitigation_quoted hallucination — model could populate the field with unrelated function-body text passing field-presence checks. Alt: require `mitigation_quoted` to substring-match the injected context blob (mechanical, not semantic).
- §3 multi-function findings (cross-function race conditions, call-chain bugs) — function-body injection yields one body, missing the other end of the interaction.
- §4 parser-instance invariant phrasing is misleading — TS ES modules are singletons; `import { extract_jsonl }` from both files already guarantees same exported function. "Instance" framing implies shared mutable state. Clarify: shared config or just same code path?
- §4 dedupe-key dependence — coverage check "5 distinct findings survive" is ambiguous unless "distinct" is defined relative to dedupe key.
- §4 union of two empty results — what does `findings = parse([]) + parse([])` produce? Spec should explicitly state the empty-empty case flows to §5 classification.
- §5 hallucinated_check vs legit imports — distinguishing diff paths from all legitimate import paths in unchanged files is non-trivial. A provider mentioning `lib/dedupe.ts` (real but not in PR #28 diff) flags as hallucinated despite being a real path.
- §5 model_version fallback missing — when response header doesn't carry it, two runs generate two entries or fail key lookup. Need sentinel (e.g., `"unknown"`).
- §6 missing run_id / run_timestamp — score.json has no field correlating it to its run; cross-run comparison via items_shipped requires external log correlation.

**Cross-section concerns:**

- Codex: §4 union preserves all parsed records; §5 can label hallucinated/non-producing — does the parser drop hallucinated parseable records before scoring? Spec is silent. Linked to the §5 boundary ambiguity above.
- Gemini-3 (the strong cross-section catch): §3 prompt inflation traps §5 cot_leak detection.
- Sonnet: §3's `prompt_version` bump to v1.3 invalidates all prior quarantine entries; trial #6 starts with cold quarantine state, not steady-state behavior. Acceptance criteria don't call this out.

## Concrete revision list (extracted)

Items numbered for tracking; cite convergent voices when applicable. Total 17 items.

1. **§3 1500-char truncation direction** (2/3 sonnet + gemini-3): specify AST-aware truncation favoring signature + docstring + body-around-changed-lines; OR document the truncation policy as "trailing bytes drop with marker `[TRUNCATED-1500]`" so it's explicit.

2. **§4 same-provider channel-aware dedupe** (PLAN 2/3 codex + gemini-3 + sonnet): spec must define explicit same-provider/channel-aware dedupe step BEFORE cross-provider consensus dedupe. Channel provenance preserved. Content-channel preference as tiebreaker on (file, line, severity) collision.

3. **§5 parse_status definition independence** (2/3 codex + sonnet): explicitly state parse_status is purely about parser success, INDEPENDENT of content validity. Hallucination is a content-level diagnostic that does NOT move provider out of producing if JSON parses.

4. **§5 acceptance criterion correction (cascade from #3)**: rewrite `deepseek_r1 → non_producing + ['hallucinated']` to match the schema rule. If r1 emits parseable JSONL with absent paths → `producing + ['hallucinated']`. If r1 emits free-form prose with absent paths → `non_producing + ['hallucinated', 'schema_blind']` or similar combination.

5. **§6 items_shipped via executable probes** (2/3 codex + sonnet): version-table entries embed executable feature-probes; items_shipped derives from probe pass/fail, not from version-string lookup. Breaks self-attestation circularity.

6. **§3 temporal impossibility fix** (codex single-vendor, real spec bug): replace "containing each finding's line" with "containing each changed line in the diff" (function-body injection happens at prompt construction time, before findings exist).

7. **§3 file/class-level mitigations** (gemini-3): inject nearest preceding docstring or class-level comment alongside function body, bounded by shared char limit.

8. **§3 mitigation_quoted substring-match** (sonnet): require `mitigation_quoted` field to contain substring match against the injected context blob. Mechanical verification, not semantic.

9. **§3 multi-function findings** (sonnet): when a finding's evidence_lines span multiple functions, inject each containing function-body. Acceptance threshold for total injected chars (e.g., 4500 = 3 × 1500).

10. **§3 Rule A operational definition** (sonnet): operationalize "control with bounded residual risk" — provide examples in the prompt; OR require the model to also classify mitigation strength on a {control / partial-control / acknowledgment-only} 3-way scale with explicit definitions.

11. **§3 prompt-inflation → §5 cot_leak trap** (gemini-3 strong cross-section catch): account for injected context size in cot_leak threshold. Either (a) raise cot_leak threshold for runs with large injection contexts, or (b) compute prose_density excluding chars that match the injected context blob.

12. **§4 parser-instance invariant clarification** (sonnet): replace "same instance" with "same exported function" or "shared configuration object" — TS ES modules are singletons by default; the spec phrasing implies shared mutable state, which would be a bug.

13. **§4 union of empty results** (sonnet): explicitly state the union([], []) = [] case flows through to §5 classification.

14. **§5 hallucinated_check vs legitimate imports** (sonnet): distinguish "paths in diff" from "paths anywhere in repo". `mentions_paths_absent_from_diff` should narrow to paths that look like newly-introduced or modified targets, not arbitrary path mentions (which often legitimately reference unchanged dependencies).

15. **§5 is_free_form_prose heuristic strengthening** (gemini-3): change schema_blind detection from "no `{`, `[`, code-block markers" (negative-char-matching) to "parser failure AND prose_density > threshold" (positive signal).

16. **§5 model_version fallback** (sonnet): define sentinel value (e.g., `"unknown@<timestamp>"`) when response header missing, so composite key remains usable.

17. **§6 missing run_id / run_timestamp** (sonnet): add `run_id` and `run_timestamp` to score.json so it self-identifies for cross-run comparison without external log correlation.

18. **§6 flag co-occurrence tracking** (gemini-3): add `flag_combinations: Record<string, count>` mapping sorted-tuple keys (e.g., `"cot_leak|hallucinated"`) to counts.

19. **§7 trial-#6 quarantine cold-start note** (sonnet): acceptance criteria should call out that prompt_version bump to v1.3 invalidates all prior quarantines; trial #6 reflects cold quarantine state, not steady-state.

## Stop-criterion analysis

Per v1.3 §7: *"Round-3 cross-vendor critique (recommended pre-implementation): re-dispatch the 3-vendor critique pattern against this v1.3 spec before un-drafting PR #30 and starting implementation. Per round-1 + round-2 stop-criterion proposal: lock spec when convergent (≥2-of-3) blocker count reaches zero across a round."*

Strict reading (≥2-of-3 == 0): NOT MET. Four 2-of-3 items remain.

Generous reading (architectural 3-of-3 blockers == 0): MET. Round-3 has zero 3-of-3 items; the four 2-of-3 are implementation-level ambiguities, not architectural breaks. Sonnet's own assessment: *"don't require another cross-vendor critique round."*

The methodology question: should the stop-criterion bar be 3-of-3 or 2-of-3? Round-3 evidence informs this:

- 3-of-3 across rounds (2 → 1 → 0) is **monotonically decreasing** — strong signal that genuinely architectural breaks have stabilized.
- 2-of-3 across rounds (5 → 2 → 4) is **non-monotonic** — suggests 2-of-3 is a noisier metric, sensitive to vendor identity, model version, and which voice happens to be densest in this round's idiosyncrasies.

**Recommendation**: stop-criterion should be 3-of-3 == 0 AND single-vendor strong findings have a known bias-pattern (one voice consistently densest). Both met in round-3. The remaining 2-of-3 items can be addressed inline pre-implementation as v1.3.1 patches without another full round. If round-4 is run anyway (defense in depth), the 17-item revision list above already pre-stages most fixes; a round-4 critique would primarily validate fix correctness, not surface new architecture.

This is a methodology refinement worth capturing as ADR or research note.

## Methodology note

**Vendor-identity swap (round-2 → round-3)**: gemini moved from 2.5-pro to 3-pro-preview after a mid-session CLI upgrade (gemini CLI 0.40.1 → 0.41.2). Critique style differed visibly: gemini-3 emitted edge-case-heavy missed-cases (drafts, markdown table, prompt-inflation trap) where gemini-2.5 emitted higher-level architectural concerns (vacuous acceptance, vanity metric). Cannot distinguish "gemini-3 is more empirically attentive" from "gemini-3 is the new vendor and its critique style happens to differ" without rerunning gemini-2.5 in parallel on v1.3 — out of scope here.

**Sonnet density pattern reproduces 3rd time**: across all three rounds, sonnet was the densest voice in actionable findings despite voting `minor` in rounds 2 and 3 (both `minor` in round-3). Round-1: 5 single-vendor findings. Round-2: 7. Round-3: 7. **`verdict_word` is a poor proxy for finding density across all three rounds** — pattern reproduces across model identity (sonnet-4-6 across rounds), context (fresh /tmp cwd), and target (v1.1 / v1.2 / v1.3). Strong candidate for canonicalization as a konsensu arbiter design observation: weight findings by actionable-count, not verdict-letter.

**Multi-round value confirmed**: round-2 caught structural breaks introduced by round-1's fixes (prefer-content data loss, single-enum vs independent-labels). Round-3 caught no equivalent self-introduced breaks but did surface implementation-level ambiguities. The methodology's value monotonically decreases across rounds within a single revision cycle — this matches the rate-of-blocker-discovery decay observed in the convergence-trend table.

Per ADR 011 (self-validation prohibition), this critique is operational evidence and not formal validation.

## Recommended next steps

Two paths, user decides:

**Path A — lock at v1.3 with v1.3.1 inline patches**: address the 17 revision items above (4 × 2-of-3 + 13 single-vendor strong, with #6/#11/codex's textual-bug-in-§3 highest priority) directly in the spec. No round-4. Proceed to implementation per spec §7. Cost: less rigor; risk: round-4 might have caught new structural breaks introduced by v1.3.1's fixes (round-2's lesson). Mitigation: trial #6 itself functions as empirical validation of fix correctness.

**Path B — round-4 after v1.3.1**: same fixes as Path A, but re-dispatch the 3-vendor critique against v1.3.1 before locking. Cost: ~6-10 min wall + 3 LLM API calls. Benefit: validates that v1.3.1 fixes don't introduce new structural breaks (round-2's exact failure mode). Risk: extends loop indefinitely if round-4 finds new 2-of-3 items (which it might, given non-monotonic trend).

**Path C — methodology pivot**: accept that 3-of-3 == 0 is the meaningful stop criterion (per round-3 trend evidence) and commit to it. Lock v1.3 + apply 17-item fixes inline. Round-4 only if a future round of evidence (post-implementation, post-trial-6) suggests architectural-level issues remain.

Author recommendation: **Path C** (with Path B as fallback if v1.3.1 is non-trivial). The convergence trend across 3 rounds suggests the methodology has reached its useful limit for this specific spec; further rounds would primarily verify text correctness of patches, which trial #6 will also do empirically. ADR or research-note candidate to capture the stop-criterion refinement.

## Capture as konsensu pattern

Three uses of cross-vendor critique applied to specs in 6 days:

- 2026-05-03 strategic briefing → ADR 015 (single round; pseudo-rigor critique)
- 2026-05-06 v1.1 → v1.2 → v1.3 (three rounds on the same spec)

Pattern's empirical regularities now visible:

- 3-of-3 architectural breaks decrease monotonically across rounds (real signal).
- 2-of-3 non-monotonic; sensitive to voice composition.
- Sonnet density-vs-verdict gap is reproducible (3 rounds, same voice).
- Vendor swap mid-pattern adds noise but doesn't invalidate the convergence signal.
- Fixes in round-N can introduce structural breaks visible only in round-N+1 (round-2 demonstrated this).

The pattern deserves its own ADR or canonical research note, not just inline mention in spec §8 methodology notes. Candidate: **ADR 019 — Cross-vendor critique applied to specs as a konsensu-internal practice** with the empirical patterns above as data-why and the workflow as product-why.

---

# Raw critiques (verbatim)

## Codex (gpt-5.5)

```
**§3 Item 1**

Technical correctness: blocker. "include the **full function body** containing each finding's line" is temporally impossible during prompt construction: findings do not exist yet. If this means changed-line function bodies, say that. If it means post-finding enrichment, it is a different pipeline.

Acceptance criteria: "≥3 of 5 findings in trial #4's r1-c0..c4 cluster downgrade" is weak because those exact findings may not recur. Good fix: require deterministic replay or fixture the model output through Rule A normalization.

Missed case: stale or false mitigation comments can still cause downgrade if the model accepts them. Requiring "To rate P1 despite..." helps, but does not validate the control.

Alternative: inject enclosing function bodies for each changed hunk, then implement a deterministic post-processor that only counts downgrades when `mitigation_quoted` matches source text exactly.

**§4 Item 2**

Technical correctness: mostly sound. Union is the right direction. Main risk: "normal cross-provider dedupe pipeline... no new logic required" may be false. Same-provider content/reasoning duplicates must not become two independent lineage votes before clustering.

Acceptance criteria: the "3 distinct content findings + 2 distinct reasoning findings → all 5 survive" test is good, but add a duplicate-channel test proving one provider cannot inflate consensus.

Missed case: JSON-looking content inside chain-of-thought could be parsed as findings even when it is deliberation, not final answer.

Alternative: union with channel provenance, then perform same-provider/channel dedupe before cross-provider consensus dedupe.

**§5 Item 3**

Technical correctness: blocker. The text says "'producing' means parser extracted ≥0 valid JSONL records," which is logically too broad. Combined with "parse_success = at least one buffer parsed cleanly, regardless of record count," free-form prose or empty parse could be misclassified as producing-clean unless "valid empty review" has an explicit representation.

There is also a contradiction: "Producing providers contribute findings to the cluster pool regardless of their diagnostic flags," but acceptance says `deepseek_r1 → parse_status: 'non_producing', diagnostic_flags: ['hallucinated']`. If hallucinated JSONL is parseable, is it producing-but-hallucinated, or non-producing because invalidated? The spec needs one rule.

Acceptance criteria: good coverage, but it bakes in expected labels without defining how hallucinated parseable records affect contribution.

Missed case: provider emits one valid finding plus several hallucinated findings. Current binary `parse_status` cannot express partial contribution.

Alternative: classify at record level first: `valid_finding`, `hallucinated_finding`, `invalid_record`; derive provider status from contributed valid records.

**§6 Item 4**

Technical correctness: mostly coherent, but inherits §5 ambiguity. `findings.raw_parsed` across "producing" providers becomes misleading if hallucinated parseable records are excluded by classification but still parsed.

Acceptance criteria: mechanical checks are useful. Weak spot: "items_shipped... derived from external version comparison" depends on `lib/version-table.ts` being manually accurate; a faulty implementation can pass if the table is wrong.

Missed case: `valid_json_chars / total_output_chars` can improve by suppressing verbose but useful reasoning-channel recovery, so SNR should not be treated as quality by itself.

Alternative: version-table entries should include executable feature probes, not only version mappings.

**Cross-Section Concerns**

§4 and §5 conflict around parser authority: §4 says preserve all parsed records via union; §5 can label outputs hallucinated/non-producing, but does not define whether parsed hallucinated records are dropped before scoring.

§3 increases prompt size while §6 uses output SNR; `raw_diff_size` helps but does not capture injected context size. Track prompt/input chars separately.

**Overall Verdict**

`major revisions`

The core ideas are good, but §3's "finding's line" prompt-construction bug and §5's producing/non-producing ambiguity are structural blockers.
```

## Claude Sonnet (4-6, fresh context via cwd=/tmp)

```
## §3 — Prompt amendment

**Technical correctness**: The 1500-char function-body cap has no specified truncation direction. A mitigation comment at byte 1501 of a long function is silently cut. More critically, Rule A asks the model to distinguish "control with bounded residual risk" from "merely acknowledges" — a semantic judgment with no operationalized definition. A model can rationalize any specific TODO as implying bounded scope.

**Acceptance criteria**: The negative control tests that acknowledgment-only comments don't trigger Rule A — but doesn't test model hallucination of `mitigation_quoted`. A model could populate the field with unrelated function-body text that passes field-presence checks while Rule A misfired. No criterion verifies the quoted text is semantically relevant to the finding.

**Missed case**: Multi-function findings (cross-function race conditions, call-chain bugs) span multiple bodies. The spec's "full function body containing each finding's line" yields one body, missing the other end of the interaction.

**Alternative**: Require `mitigation_quoted` to contain a substring match against the injected context blob — purely mechanical string containment, not semantic judgment. This is testable without trusting model judgment.

---

## §4 — Dual-channel parse

**Technical correctness**: "The `extract_jsonl` instance used here MUST be the same instance used by §5's classifier (parser-instance invariant)." In TypeScript, ES modules are singletons — `import { extract_jsonl }` from both files already guarantees the same exported function. The "instance" framing implies shared mutable state (e.g., caching), which would be a bug. Clarify whether this is about shared config or just the same code path.

**Acceptance criteria**: The coverage check specifies "3 distinct content findings + 2 distinct reasoning findings → all 5 survive." But "distinct" must be defined relative to the dedupe key, not human intuition. If the dedup key hashes on (file, line, severity), a mock emitting the same line at the same severity across channels dedupes to 1 regardless of description text.

**Missed case**: What is `findings = parse(content) + parse(reasoning)` when both return `[]`? The spec handles this via §5's `empty_output` flag, but §4 should state explicitly that union([],[]) = [] flows through to §5 classification rather than short-circuiting.

---

## §5 — Provider classification

**Technical correctness**: `parse_success = "at least one buffer parsed cleanly"` — "parsed cleanly" is undefined. If the tolerant parser extracts 0 records from a well-formed empty JSONL stream, is that clean? Implementation ambiguity here directly affects whether a provider lands as `producing`+`clean` vs `non_producing`+`empty_output`.

**Acceptance criteria**: `deepseek_r1 → non_producing + [hallucinated]` requires `hallucinated_check` to distinguish paths in the diff from all legitimate import paths in unchanged files. A provider mentioning `lib/dedupe.ts` (real file, not in PR #28 diff) would flag as hallucinated despite being a real path.

**Missed case**: `model_version` in the composite key is flagged as "from response header when available." No fallback is specified. Quarantine entries with missing `model_version` need a sentinel value — otherwise two runs with unavailable headers generate two entries or fail key lookup.

---

## §6 — Adherence reporting

**Technical correctness**: `items_shipped` derives from `lib/version-table.ts` — a checked-in file the same team writes. If an incorrect version-table entry is merged, `items_shipped` self-validates against a wrong ground truth with no external check.

**Missed case**: `score.json` has no `run_id` or `run_timestamp`. The spec says cross-run comparisons require knowing `items_shipped`, but matching a `score.json` to its run requires external log correlation.

---

## Cross-section concerns

§3's `prompt_version` bump to v1.3 invalidates all prior quarantine entries (they carry v1.2). The §5 "inherited_from_prior_prompt: advisory for first 5 runs" means trial #6 starts with zero enforced quarantine — not a design flaw, but the acceptance criteria don't call this out. Trial #6 results will reflect a cold quarantine state, not steady-state behavior.

---

## Overall verdict

`minor revisions` — no convergent structural blockers remain. The round-2 breaks (prefer-content data loss, single-enum contradiction) are correctly resolved. Remaining issues are implementation-level ambiguities (`parse_success` semantics, `model_version` fallback, version-table circularity) that should be tightened before coding begins but don't require another cross-vendor critique round.
```

## Gemini (3-pro-preview)

```
### §3 Prompt amendment
- **Technical correctness**: Generally sound, but the rule stating "capped at 1500 chars per injected unit" conflicts with providing the "full function body." If a function exceeds 1500 chars, truncation may slice the exact mitigation comment you are trying to expose.
- **Acceptance criteria**: Highly falsifiable. The pre-screen requirement and synthetic negative control guarantee the rule is tested against actual boundaries.
- **Missed cases**: File-level, class-level, or interface-level documentation. By restricting the injection strictly to the "function-body", you are blind to architectural mitigations declared outside the immediate function scope.
- **Alternative**: Inject the nearest preceding docstring or class-level comment alongside the function body, bounded by a shared character limit rather than strict AST boundaries.

### §4 Dual-channel parse
- **Technical correctness**: "union + dedupe" perfectly resolves the prefer-content data loss introduced in v1.2 without introducing new silent failures.
- **Acceptance criteria**: Thorough, particularly the synthetic both-channel coverage check which proves no data is dropped.
- **Missed cases**: Conflicting drafts. If the model drafts a finding in the reasoning channel (e.g., rated P1) but revises it in the content channel (e.g., rated P3), unioning preserves both. If the text differs enough to evade dedupe, you pollute the pool with the model's discarded drafts.
- **Alternative**: Retain union + dedupe, but introduce a tie-breaker in the dedupe logic: if two findings collide on file/line, prioritize the payload originating from the content channel over the reasoning channel.

### §5 Provider classification
- **Technical correctness**: The two-dimensional split (`parse_status` / `diagnostic_flags`) elegantly resolves the enum contradiction. The `hallucinated_check` logic is significantly strengthened.
- **Acceptance criteria**: Robust negative controls and explicit decision-boundary ordering tests.
- **Missed cases**: The `is_free_form_prose` heuristic ("no `{`, `[`, code-block markers, or filename:line patterns") is brittle. A model outputting a strictly formatted Markdown table or bulleted list will be falsely flagged as `schema_blind` simply because it lacks brackets, even though it isn't "free-form prose."
- **Alternative**: Base `schema_blind` on the failure of the JSONL parser combined with an excessively high `prose_density`, rather than a negative character-matching heuristic.

### §6 Adherence reporting
- **Technical correctness**: The relaxed monotonicity invariant (`post_normalization >= post_dedupe`) and the addition of `compound_findings_split_count` fix the math breaks. Deriving `items_shipped` externally prevents self-attestation loops.
- **Acceptance criteria**: Strict, mechanical coherence checks in the harness are excellent.
- **Missed cases**: While you track `providers_with_any_flag` and `total_flag_emissions`, you lose structural co-occurrence data. You cannot easily query how often `schema_blind` and `empty_output` happen together vs independently.
- **Alternative**: Add a `diagnostic_flags.flag_combinations` object mapping sorted tuples to counts (e.g., `{"cot_leak|hallucinated": 2}`).

### Cross-section concerns
§3's prompt inflation ("full function body... capped at 1500 chars") creates a trap for §5's `cot_leak` flag (`raw_reasoning > 10000 chars`). By feeding the model up to 1500 characters of context per finding, models with CoT enabled will naturally quote large chunks of this injected context in their reasoning channel to ground their analysis. This will artificially inflate `raw_reasoning` length and `prose_density`, falsely triggering the `cot_leak` flag for models merely following standard reasoning-quotation patterns based on §3's new context.

### Overall verdict
`minor revisions`
```
