---
title: Cross-vendor critique round-4 of consensus-review v1.3.1 input-quality hardening spec
date: 2026-05-06
type: research / cross-vendor critique
spec_under_review: docs/specs/2026-05-06-consensus-review-input-quality-hardening.md (v1.3.1)
voices:
  - claude-sonnet (sonnet-4-6, fresh context via cwd=/tmp, different model from Opus 4.7 author)
  - codex (gpt-5.5, openai)
  - gemini (3-pro-preview, google)
  - note: SAME LINEUP as round-3. The vendor-identity swap of round-3 (gemini-2.5 → 3-pro-preview) was held constant for round-4 to test whether the round-3 increase from 2 → 4 in 2-of-3 items reflected new spec issues OR an instrument-sensitivity bump from the gemini upgrade.
methodology: same as rounds 1-3 — direct CLI dispatch in parallel via bash run_in_background; single shared prompt tempfile with full v1.3.1 spec verbatim embedded; 600-word cap; "be honest not polite" constraint; voices instructed to critique fresh without seeing prior versions or prior critiques.
prompt_path_authortmp: C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round4-prompt.md
output_paths_authortmp:
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round4-claude.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round4-codex.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round4-gemini.md
---

# Cross-vendor critique round-4 synthesis

Round-4 was a controlled re-test of the input-quality hardening spec after v1.3.1's
implementation-level patches addressed all 19 round-3 revision items. The same
3-voice lineup as round-3 (claude-sonnet, codex, gemini-3-pro-preview) was used to
distinguish two hypotheses for round-3's anomalous 2-of-3 increase (2 → 4):

- **H_lineup**: round-3's increase reflected gemini-2.5 → 3-pro-preview vendor-identity confound; v1.3.1 patches were sufficient and round-4 with stable lineup should drop 2-of-3 toward zero.
- **H_substantive**: v1.3.1 has actual unaddressed structural issues (or its patches introduced new breaks, the round-2 failure mode); round-4 with stable lineup will still flag convergent items.

The headline result: round-4 produced **0 × 3-of-3 + 6 × 2-of-3** — a substantial
**increase** in convergent items vs round-3 (4 → 6), all with the same lineup.
**H_lineup is not supported by round-4 evidence.** The round-3 → round-4 delta with
controlled lineup indicates v1.3.1 did introduce new structural issues and/or left
incomplete patches on round-3 items. Two of the six 2-of-3 items are
implementation-blockers in the same architectural sense as round-2's `prefer-content`
data-loss break: contradictions/incoherent enums internal to v1.3.1's own patch text.

## Vote distribution

| Voice | Verdict |
|---|---|
| Codex (gpt-5.5) | major revisions |
| Claude Sonnet (4-6) | minor revisions |
| Gemini (3-pro-preview) | minor revisions |

Vote split: 1 major / 2 minor — identical to round-2 and round-3. Codex's verbatim
summary: *"major revisions. The architecture is close, but §4's dedupe-key
contradiction and §5's incoherent `clean` state are implementation blockers."*
Sonnet's verbatim summary: *"minor revisions — The §3/§5 acceptance criterion
mismatch (mitigation_quoted prohibition), the §4 dedupe-key contradiction, the dead
`clean` flag in schema + telemetry, and the §6 `==`/`<=` coherence error are all
implementation traps that a conforming but careless developer would hit. None are
architectural blockers."*

The sonnet/codex split on the same items is interesting: both flag the §4 dedupe-key
contradiction and the §5 dead `clean` flag, but sonnet calls them "implementation
traps" while codex calls them "implementation blockers". The findings are the same;
the verdict-word disagreement reproduces sonnet's round-1/2/3 density-vs-verdict
gap for a fourth time.

## Cross-round convergence trend

| Round | 3-of-3 | 2-of-3 | Total convergent | Single-vendor strong | Notes |
|---|---|---|---|---|---|
| 1 (v1.1 → v1.2) | 2 | 5 | 7 | ~5 | Architectural blockers (Rule A overbroad, default-unknown silent failure) |
| 2 (v1.2 → v1.3) | 1 | 2 | 3 | 11 | One blocker introduced by v1.2's own fix (prefer-content data loss); 1 blocker from new claim ("independent labels" + single enum) |
| 3 (v1.3 → v1.3.1) | 0 | 4 | 4 | 13 | Implementation-level ambiguities; gemini-2.5-pro → gemini-3-pro-preview vendor-identity swap |
| 4 (v1.3.1 → v1.3.2?) | **0** | **6** | **6** | **~6** | **Same lineup as round-3.** Two new implementation blockers (§4 dedupe-key contradiction, §5 dead `clean` flag) plus four PLAN-level concerns; lineup-stability hypothesis NOT supported |

**3-of-3 monotone decrease holds for the fourth round** (2 → 1 → 0 → 0). The
architectural surface remains stable; no voice flagged any concern that all three
others also raised. This pattern — 4 rounds of monotone-or-zero 3-of-3 — is the
strongest empirical signal the methodology has produced.

**2-of-3 increased from 4 to 6** with controlled lineup. Round-3's increase was
plausibly attributable to gemini-2.5 → 3 swap; round-4's further increase removes
that explanation. The round-4 2-of-3 items are textually distinct from round-3's
2-of-3 items (round-3 flagged truncation direction, dedupe edge cases, parse_status
independence, items_shipped circularity — all of which v1.3.1 patched; round-4
flags new contradictions and dead schema fields introduced by those very patches,
plus stricter critiques of the patches themselves).

This matches the round-2 failure mode: **fixes can introduce structural breaks
visible only in the next round**, observed for a second time across the methodology's
4-round lifespan.

## Cross-vendor convergence at PLAN level

### 3-of-3 (architectural blockers)

**Zero** — for the second consecutive round under the same lineup. The architectural
surface (parse_status independence, two-stage dedupe shape, evidence-gated Rule A,
adherence reporting separate from score) remains stable.

### 2-of-3 (PLAN-level convergent concerns)

Six convergent items in round-4. Two are implementation-blockers internal to
v1.3.1's own patch text; four are PLAN-level concerns about the mechanisms.

**1. §4 dedupe-key textual contradiction (sonnet + codex) — IMPLEMENTATION BLOCKER:**

The spec contradicts itself within v1.3.1's own §4 patch. Both voices quote the same
two passages:

- Sonnet: *"The body first states 'dedupes findings within the same provider by `(file, line, severity)`-key collision' then later corrects to '`(file, line)` for same-provider channel-aware dedupe.' An implementor reading top-down hits the wrong key first. This is an implementation trap, not editorial sloppiness."*
- Codex: *"Step 3 says dedupe uses `'(file, line, severity)-key collision'`, but later says `'v1.3.1 specifies the key as (file, line)'`. This is implementation-breaking because the P1/P3 draft case depends on the latter."*

Both voices identify the same internal contradiction in the same spec text. The
contradiction is a direct artifact of v1.3.1's incomplete patch on round-3 item #2:
v1.3 used (file, line, severity); v1.3.1's prose corrected this to (file, line) but
left the original key in step 3. Single-source-of-truth violation; concrete fix is
removing the obsolete key text from step 3.

**2. §5 `clean` flag dead/incoherent (sonnet + codex) — IMPLEMENTATION BLOCKER:**

The `clean` flag in `diagnostic_flags` is provably unreachable per v1.3.1's own
schema. Both voices catch this:

- Sonnet: *"The `clean` flag is dead by definition. `parse_status='producing'` requires `records.length >= 1`; the code comment says 'impossible per parse_status definition; left for completeness.' Yet `clean_count` persists as a live counter in §6's schema. This guarantees a permanently-zero counter in telemetry and will confuse future readers of `score.json`."*
- Codex: *"`clean` is incoherent. The enum defines `'clean' // parse_status='producing' AND findings_count=0`, but parse status is defined as producing iff `'records.length >= 1'`. The pseudocode admits this is `'impossible'` and then redefines clean as `'reserved'` for trivial findings. That should not ship in a schema."*

Both voices identify the same dead-by-definition flag. v1.3.1 inherited the `clean`
flag from v1.3's enum but never reconciled it with the round-3 fix that made
`parse_status` parser-driven (Rev 3). The schema-pseudocode-comment chain admits
impossibility but ships the flag anyway. Concrete fix: remove `clean` from
`diagnostic_flags` enum AND from `clean_count` in score.json schema. (Reserve the
slot in a comment if the trivial-findings-only case is desired post-trial-#6.)

**3. §3 backwards-compat acceptance criterion non-falsifiable (sonnet + codex):**

Both voices critique the same threshold ("≥3 of 5 findings in trial #4's r1-c0..c4
cluster downgrade") with different angles on its weakness:

- Sonnet: *"admits an implementation that downgrades any 3 arbitrary findings. Why not require all 5? The pre-screen requirement for PR #25 (ensuring ≥1 mitigation intersection exists) is the right discipline; extend it to the backwards-compat case."*
- Codex: *"weak and partly model-behavior-dependent. ... assumes the same historical cluster is reproduced. A correct implementation could fail if the model stops emitting those findings."*

Both flag the same acceptance criterion as inadequate, though for different reasons
(vacuous-pass vs brittle-fail). The convergent fix differs slightly between voices
but the same direction emerges: tighten threshold (sonnet: 4/5 with pre-screen;
codex: deterministic replay or fixture-based).

**4. §4 (file, line) dedupe too lossy (codex + gemini):**

Both voices flag that strict (file, line) dedupe drops legitimate distinct findings
on the same line:

- Codex: *"The `(file, line)` rule is also too lossy. `'content channel wins on file/line collision'` can drop a real reasoning-channel issue when content has a different issue on the same line."*
- Gemini: *"Collapsing on `(file, line)` strict assumes only one valid finding can exist per line. If a line has both a security vulnerability (P1) and a stylistic error (P3), same-provider dedupe drops one, artificially suppressing valid distinct findings from the same provider."*

Same risk; same direction of fix (expand key with finding kind/type or use
semantic-similarity hash). This is also a classic round-2 failure-mode signal:
v1.3.1's `(file, line)` choice (round-3 patch on item #2's tiebreaker) introduced
the very data loss the round-2 prefer-content fix was designed to prevent. The
patch over-corrected.

**5. §3 substring-match check is defeatable (codex + gemini):**

Both voices flag that the mechanical substring-match for `mitigation_quoted` is
game-able by the model:

- Codex: *"Substring matching catches fabricated quotes, not irrelevant real quotes. A model can quote an unrelated `// SAFETY:` comment from the blob and still get a downgrade unless semantic relevance is separately checked."*
- Gemini: *"the negative control assumes the LLM won't bypass the rule by simply extracting a single word (e.g., `'race'`) from the injected context and citing it as a `control` mitigation, which would pass the substring check mechanically."*

Same mechanism flagged; same direction of fix (semantic-relevance gating beyond
mere substring containment). This is round-3 sonnet's own proposed substring-match
fix being attacked in round-4 — a clear instance of round-N+1 finding holes in
round-N's adopted patches.

**6. Cross-section: §5 cot_leak strip_substrings_of fragility (codex + gemini):**

Both voices identify the strip mechanism as fragile, though in opposite directions:

- Codex (over-strips): *"§3 context injection affects §5 `cot_leak`, but stripping `'substrings of the §3 injected context blob'` is fragile: repeated common code/comment snippets may remove genuine model prose."*
- Gemini (under-strips): *"If the model echoes the pre-truncated context without the marker, `strip_substrings_of` will fail, leaving the echoed context in the buffer. This inflates `prose_density` and falsely triggers `cot_leak`."*

The two voices flag the same mechanism (substring-stripping) as flawed but for
opposite failure modes (over-stripping vs under-stripping). Both arrive at the same
implication: substring-stripping is the wrong mechanism. This is 2-of-3 by
"both call this fragile" but with non-symmetric framings; treat as weaker
convergence than items 1-2.

### Single-vendor strong findings (round-4)

**Sonnet (4 single-vendor strong, density gap reproduces 4th time):**

- §3 acceptance criterion vs Rule A text mismatch: *"Rule A's verbatim text contains no such prohibition — it says emit `mitigation_quoted` and `mitigation_class` for every finding. A model that emits `mitigation_quoted` + `acknowledgment-only` + no downgrade correctly satisfies Rule A but fails the stated acceptance test."*
- §3 cross-file mitigation gap: *"Injection covers enclosing function body + nearest preceding class/file docstring in the SAME file. A mitigation comment in an interface or base class in a different file is never injected; Rule A cannot fire on it."*
- §4 missed test for content=0/reasoning>0 non-overlapping case: *"does the union correctly surface reasoning-only findings when content is non-producing?"*
- §5 missed schema-validity gap: *"Valid JSONL with structurally invalid field values (e.g., `'severity': 'critical'` or `'line': 'foo'`) parses successfully → `parse_status='producing'`, no applicable diagnostic flag."*
- §6 `<=` should be `==` coherence check: *"The coherence check uses `<=` but should be `==`. All downgrades must have `mitigation_quoted` (acknowledgment-only doesn't downgrade; control/partial-control require a quoted substring). A `<` result would silently indicate unaccounted downgrades."*
- §6 missing normalization-split coherence: *"`findings.raw_parsed + findings.compound_findings_split_count >= findings.post_normalization` is absent."*
- Cross-section: §3 injected_context per-finding capped at 4500 but no run-level cap → quadratic substring scan over total blob.

**Codex (3 single-vendor strong):**

- §3 missed global prompt-budget cap: *"many changed lines can each inject up to 1500 chars, but there is no global prompt-budget cap. `injected_context_chars` only reports the blast radius after the fact."*
- §5 model_version `unknown@<run_id>` weakens learning: *"prevents collision but also prevents learning persistent bad behavior across unknown-version runs. That weakens quarantine exactly where provider metadata is poor."* (Round-3 sonnet proposed this exact sentinel; round-4 codex catches the side-effect.)
- §6 `items_shipped` omits item_4: *"the schema still omits Item 4 from its own shipped list: `'items_shipped': ['item_1', 'item_2', 'item_3']`. Since §6 is Item 4, adherence reporting cannot report itself as shipped."* (Real spec bug; should be `["item_1", "item_2", "item_3", "item_4"]`.)
- §4 missed: multi-line findings overlapping partially across channels; renamed files; missing/approximate line numbers.
- §6 `signal_to_noise.valid_json_chars` undefined: *"Is it raw matched JSON bytes, normalized JSON bytes, or accepted-record bytes?"*

**Gemini-3 (3 single-vendor strong):**

- §3 substring-match brittleness on whitespace/indentation: *"LLMs frequently normalize whitespace, strip comments, or alter indentation when quoting text. A strict substring check will fail spuriously."* (Different concern from substring-match defeatability; this is false-negative due to normalization, not gameability.)
- §3 mid-function mitigation truncation: *"If the mitigation comment exists in the middle of a large function (outside the ±5 lines of the diff), it gets truncated out."*
- §5 hallucinated_check broken on rename/move: *"A finding might reference the pre-rename path (which is valid context) but get flagged as hallucinated if only post-rename paths are in the set."*
- §5 schema_blind heuristic defeated by code-snippet density: *"easily defeated if a model outputs a few lines of prose and hundreds of lines of code snippets (which are dense in symbols and lower the prose ratio) without emitting JSONL."*
- §6 probe execution failure mode unspecified: *"If a probe throws an unhandled exception or hangs, the spec doesn't define if it counts as a `fail`, a `not_run`, or if it crashes the entire `score.json` emission process."*

## Concrete revision list (extracted)

Items numbered for tracking; cite convergent voices when applicable. Total 14 items
(2 blockers + 4 PLAN-level convergent + 8 single-vendor strong worth addressing).

1. **§4 dedupe-key contradiction** (BLOCKER, 2/3 sonnet + codex): remove `(file, line, severity)` text from step 3; define key once as `(file, line)` in a "Definition" callout and reference everywhere.

2. **§5 dead `clean` flag** (BLOCKER, 2/3 sonnet + codex): remove `clean` from `diagnostic_flags` enum AND remove `clean_count` from §6 score.json schema. Remove the "impossible per parse_status definition; left for completeness" branch in pseudocode. Reserve via comment if a future trivial-findings-only flag is intended.

3. **§3 backwards-compat acceptance threshold** (2/3 sonnet + codex): tighten from "≥3 of 5" to "all 5" or "≥4 of 5 with pre-screen confirming all 5 have intersecting mitigation comments." Match the round-3 PR #25 pre-screen discipline.

4. **§4 (file, line) dedupe is too lossy** (2/3 codex + gemini): expand same-provider dedupe key to `(file, line, finding_type)` OR use a semantic-similarity hash. Add an acceptance test: "two distinct findings on the same line (P1 security + P3 style) → both survive same-provider dedupe."

5. **§3 substring-match is defeatable** (2/3 codex + gemini): add a `mitigation_applies_to: <risk_category>` structured field that the model must populate alongside `mitigation_quoted`; harness audits that the field corresponds to the finding's risk_category. Substring-match alone is necessary but not sufficient.

6. **Cross-section: cot_leak strip mechanism fragility** (2/3 codex + gemini): replace substring-stripping with explicit per-finding context-echo accounting — track `injected_context_chars_quoted_in_reasoning` separately, compute prose_density on the residual after exact context-line-removal (not arbitrary substring removal). OR raise cot_leak threshold proportional to `injected_context_chars`.

7. **§3 acceptance criterion vs Rule A text mismatch** (sonnet single-vendor, real spec bug): add explicit prohibition into Rule A's prompt text — *"Do NOT emit `mitigation_quoted` for `acknowledgment-only` classification."* — to align Rule A behavior with the §7 negative-control acceptance.

8. **§3 cross-file mitigation gap** (sonnet single-vendor): document the limitation explicitly (mitigations in interfaces/base classes in different files are not injected); OR extend injection to follow type/import resolution one hop. Defer to v1.4+ if the latter is non-trivial.

9. **§3 global prompt-budget cap** (codex single-vendor): cap total `injected_context_chars` at run-level (e.g., 30K) with overflow logged in telemetry. Per-finding cap is reactive; global cap prevents prompt-bombing.

10. **§5 schema-validity gap** (sonnet single-vendor): add a `malformed_schema` diagnostic flag for parseable-but-schema-invalid records (e.g., severity not in enum, line not numeric). Distinct from `hallucinated`.

11. **§6 `<=` → `==` coherence check** (sonnet single-vendor): tighten `rule_a.downgrades_with_mitigation_quoted + rule_a.downgrades_substring_match_failed == rule_a.downgrades_count` to make under-accounted downgrades visible.

12. **§6 `items_shipped` omits item_4** (codex single-vendor, real spec bug): fix `["item_1", "item_2", "item_3"]` → `["item_1", "item_2", "item_3", "item_4"]` and add corresponding `item_4` probe.

13. **§6 probe execution failure handling** (gemini single-vendor): wrap probe execution in timeout/catch; defaults to `fail` without crashing score.json emission. Document `not_run` vs `fail` semantics.

14. **§5 model_version `unknown@<run_id>` learning gap** (codex single-vendor, side-effect of round-3 fix): add `version_observed: false` field alongside the unknown sentinel. When `version_observed: false` runs accumulate diagnostic_flag patterns, these contribute to a separate `unknown_version_pattern` quarantine entry, preserving learning.

15. **§5 hallucinated_check on rename/move** (gemini single-vendor): augment the diff filename set with renamed-from paths from `git status -M`; OR query the full git tree at the PR's base commit.

## Stop-criterion analysis

Per v1.3.1 §7 stop criterion: *"lock the spec when 3-of-3 convergent blocker count == 0 AND 2-of-3 convergent blocker count == 0 across two consecutive rounds with the same vendor lineup."*

Empirical state across the two same-lineup rounds:

| Round | 3-of-3 | 2-of-3 |
|---|---|---|
| Round-3 (gemini-3-pro-preview) | 0 | 4 |
| Round-4 (gemini-3-pro-preview, same lineup) | 0 | 6 |

**Stop criterion NOT met.** The 3-of-3 == 0 leg holds across both rounds (architectural
stability confirmed); the 2-of-3 == 0 leg fails in both rounds, with round-4
worsening (4 → 6). The two-consecutive-rounds bar correctly prevents premature
locking — round-3 alone might have looked acceptable, but round-4 reveals
v1.3.1's patches introduced new convergent issues.

Two of round-4's six 2-of-3 items (§4 dedupe contradiction, §5 dead `clean` flag)
are textual artifacts of v1.3.1's own incomplete patches — the spec contradicts
itself, the schema retains a flag that the schema rules forbid. These are not
philosophical disagreements; they are literal blockers a careful implementor would
report as broken-as-written.

## Confound test result

**Round-3 → round-4 2-of-3 delta with same lineup: 4 → 6 (+2).**

- H_lineup (round-3's 2-of-3 increase reflected gemini-2.5 → 3 swap; v1.3.1
  patches sufficient): **NOT SUPPORTED.** With the swap held constant, 2-of-3
  did not drop; it rose.
- H_substantive (v1.3.1 has unaddressed structural issues): **SUPPORTED.** The
  round-4 convergent items include two textual contradictions internal to
  v1.3.1's own patches plus four PLAN-level concerns about the patch mechanisms
  themselves. This matches the round-2 failure mode where round-1's fix
  (prefer-content) introduced a new convergent break detectable only in round-2.

The lineup-stability hypothesis was the simpler explanation. Round-4 falsifies it.
The methodology continues to produce real signal even with stable lineup, which
strengthens (not weakens) confidence in the cross-vendor critique pattern itself.

## Methodology note

**Empirical regularities across rounds 1-4:**

- **3-of-3 monotone-or-zero across 4 rounds** (2 → 1 → 0 → 0). Strongly canonicalizable. Architectural blockers do stabilize and stay stabilized; the methodology has graduated past architectural critique into implementation-level critique.
- **2-of-3 non-monotonic** (5 → 2 → 4 → 6). Round-4's increase under stable lineup falsifies the gemini-swap-as-confound hypothesis from round-3. The non-monotonicity reflects substantive iteration on the spec, not vendor noise.
- **Sonnet density-vs-verdict gap reproduces a fourth time.** Across rounds 1-4, sonnet was the densest voice in actionable findings while voting `minor` in rounds 2/3/4. Round-4 sonnet emitted 11 distinct findings while voting `minor`; codex emitted 9 while voting `major`. The verdict letter is decisively a poor proxy for finding density across 4 rounds, 4 spec versions, identical voice (sonnet-4-6), identical context (fresh /tmp). This is canonicalization-grade reproducibility.
- **Fixes-introduce-new-breaks pattern reproduces a second time.** Round-2 demonstrated this with the prefer-content data loss break. Round-3 did not demonstrate it (fewer convergent items than round-2 suggested architectural stabilization). Round-4 demonstrates it again: v1.3.1's own patches introduced two textual contradictions (§4 dedupe-key, §5 `clean` flag) plus the (file, line) over-correction. The pattern is not extinct; it lives at the implementation-level once architectural-level stabilizes.
- **Lineup-stability is not a precondition for convergent signal.** Round-4 with stable lineup produced more convergent items than round-3 with the swap. Vendor-identity is one signal source among many; spec-text quality dominates.

Per ADR 011 (self-validation prohibition), this critique is operational evidence,
not formal validation.

## Recommended next steps

The round-4 evidence supports **Path B'** (continue iterating, do not lock):

**Path A — lock at v1.3.1 with only the 2 blockers patched**: address only items
1-2 (§4 dedupe contradiction, §5 dead `clean` flag) and proceed to implementation.
Risk: items 3-6 (the 4 PLAN-level convergent concerns) are not contradictions but
real mechanism weaknesses; trial #6 may surface them as failures requiring
re-design after implementation cost is sunk. Cost: the 6 single-vendor strong
items also stand. Not recommended given the round-4 evidence of new convergent
breaks.

**Path B — patch v1.3.1 → v1.3.2 covering all 6 convergent items + select single-vendor strong, run round-5**: address items 1-6 plus high-priority single-vendor strong (items 7, 11, 12 are real spec bugs; 9 closes a clear gap). Re-dispatch round-5 with same lineup. Cost: ~6-10 min wall + 3 LLM calls + author time on patches. Benefit: tests whether v1.3.2 patches stabilize 2-of-3 toward zero with the same lineup, which would meet the stop criterion if achieved.

**Path C — lock and accept implementation will surface the rest**: trust trial #6 to
empirically validate fix correctness; the cost of one more round is small but
non-zero, and the convergent items are clearly identified. Risk: the same risk as
Path A, with the added recognition that round-3 already advised this and round-4
falsified it. Not recommended.

**Author recommendation: Path B.** Round-4 provides clean evidence that the
methodology has not exhausted its useful signal; the convergent items in round-4
are concrete, fixable, and the spec is one round-iteration away from genuinely
meeting the stop criterion (or revealing a deeper issue the methodology cannot
resolve, in which case the loop terminates at round-5 with a documented
architectural decision rather than a premature lock).

If round-5 produces 2-of-3 == 0 under the same lineup, the spec locks at v1.3.2
and ADR 019 (cross-vendor critique applied to specs) is authored with rounds 1-5
as the empirical basis.

If round-5 again produces 2-of-3 > 0, the methodology has reached its useful
limit for this spec; lock at v1.3.2 with documented residual convergent items
and let trial #6 + post-implementation telemetry inform v1.4+. The
methodology's value-of-information is bounded; round-5 is the principled stopping
point even if it doesn't meet the criterion.

## Capture as konsensu pattern

Four rounds now provide enough data to canonicalize the cross-vendor-critique-on-specs
practice:

- **3-of-3 monotone-or-zero across 4 rounds** is the strongest signal.
- **Sonnet density-vs-verdict gap reproduces 4 times** across same model, fresh context, different specs. Verdict letter is a known-bad proxy.
- **Fixes-introduce-new-breaks reproduces 2 times** (round-2, round-4). The pattern is
  characteristic of the methodology, not a one-off.
- **Lineup stability is not a confound source** at the convergent-signal level. Vendor
  swap (round-2→3) coincided with 2-of-3 increase but stable lineup (round-3→4)
  also produced 2-of-3 increase. Vendor identity contributes < spec-text-quality.
- **Stop criterion (3-of-3 == 0 AND 2-of-3 == 0 over two consecutive same-lineup rounds)** is
  appropriately strict. Round-3 alone would have looked locked-able under a
  generous reading; the two-round bar correctly prevented premature lock.

**ADR 019 candidate**: "Cross-vendor critique applied to specs as a konsensu-internal
practice." Empirical patterns above as data-why; workflow (3 voices, direct CLI
dispatch, 600-word cap, "be honest not polite", same lineup across rounds, two-round
stop criterion) as product-why. To be authored once the round-5 outcome is known
(round-5's verdict determines whether the stop criterion is even reachable for
non-trivial spec changes, which the ADR should reflect honestly).

---

# Raw critiques (verbatim)

## Codex (gpt-5.5)

```
## §3 Item 1 — Prompt Amendment

Technical correctness: mostly sound, but the mechanical check is overstated. The spec says `"mitigation_quoted ∈ injected_context_blob" exactly` and claims `"Model-side rationalization of unrelated function-body text is therefore caught."` It is not. Substring matching catches fabricated quotes, not irrelevant real quotes. A model can quote an unrelated `// SAFETY:` comment from the blob and still get a downgrade unless semantic relevance is separately checked.

Acceptance criteria: weak and partly model-behavior-dependent. `"≥3 of 5 findings in trial #4's r1-c0..c4 cluster downgrade"` assumes the same historical cluster is reproduced. A correct implementation could fail if the model stops emitting those findings.

Missed cases: many changed lines can each inject up to 1500 chars, but there is no global prompt-budget cap. `injected_context_chars` only reports the blast radius after the fact.

Alternative: make Rule A downgrade harness-gated: quote must substring-match and the finding must include a structured `mitigation_applies_to` field tied to the risk category, then audit that field in synthetic tests.

## §4 Item 2 — Dual-Channel Parse

Technical correctness: there is a direct contradiction. Step 3 says dedupe uses `"(file, line, severity)-key collision"`, but later says `"v1.3.1 specifies the key as (file, line)"`. This is implementation-breaking because the P1/P3 draft case depends on the latter.

The `(file, line)` rule is also too lossy. `"content channel wins on file/line collision"` can drop a real reasoning-channel issue when content has a different issue on the same line.

Acceptance criteria: the tests cover duplicate and draft cases, but not two distinct findings on the same line. A faulty deduper that collapses unrelated same-line issues would pass.

Missed cases: multi-line findings where content and reasoning overlap partially but start on different lines; renamed files; findings with missing/approximate line numbers.

Alternative: same-provider dedupe should use a semantic fingerprint: normalized file + line span overlap + finding kind/message similarity, with content preferred only when records are judged equivalent.

## §5 Item 3 — Provider Classification

Technical correctness: `clean` is incoherent. The enum defines `'clean' // parse_status='producing' AND findings_count=0`, but parse status is defined as producing iff `"records.length >= 1"`. The pseudocode admits this is `"impossible"` and then redefines clean as `"reserved"` for trivial findings. That should not ship in a schema.

Acceptance criteria: `"Markdown table negative control... new heuristic doesn't (parser succeeds OR prose_density check fails)"` is confused. A markdown table with no JSON should not make the parser succeed, and prose density may still exceed 0.7.

Missed cases: `model_version` fallback `"unknown@<run_id>"` prevents collision but also prevents learning persistent bad behavior across unknown-version runs. That weakens quarantine exactly where provider metadata is poor.

Alternative: split `clean` out of `diagnostic_flags`; represent no findings as a provider outcome derived after valid empty JSONL support exists. Use `model_version: unknown` plus a separate `version_observed: false` field if quarantine persistence matters.

## §6 Item 4 — Adherence Reporting

Technical correctness: the schema still omits Item 4 from its own shipped list: `"items_shipped": ["item_1", "item_2", "item_3"]`. Since §6 is Item 4, adherence reporting cannot report itself as shipped.

Acceptance criteria: executable probes are good, but underspecified. `"small dispatch tests that exercise the feature"` is not enough to prevent shallow probes that assert mocks rather than real integration behavior.

Missed cases: `signal_to_noise.valid_json_chars` is undefined for tolerant extraction from prose. Is it raw matched JSON bytes, normalized JSON bytes, or accepted-record bytes?

Alternative: define each item probe by contract in the spec, including fixture input, execution boundary, and required observable output.

## Cross-Section Concerns

§4 and §5 duplicate parsing via `extract_jsonl_union(...)`; if §4 already dedupes per channel but §5 recomputes from raw channels, classification counts may diverge from findings counts.

§3 context injection affects §5 `cot_leak`, but stripping `"substrings of the §3 injected context blob"` is fragile: repeated common code/comment snippets may remove genuine model prose.

## Overall Verdict

major revisions. The architecture is close, but §4's dedupe-key contradiction and §5's incoherent `clean` state are implementation blockers.
```

## Claude Sonnet (4-6, fresh context via cwd=/tmp)

```
## §3 — Prompt amendment

**Technical correctness**: The acceptance criterion states *"The model should not emit `mitigation_quoted` for acknowledgment-only comments"* but Rule A's verbatim text contains no such prohibition — it says emit `mitigation_quoted` and `mitigation_class` for every finding. A model that emits `mitigation_quoted` + `acknowledgment-only` + no downgrade correctly satisfies Rule A but fails the stated acceptance test. These are different requirements and the spec conflates them.

**Acceptance criteria loophole**: The backwards-compat criterion — *"≥3 of 5 findings in trial #4's r1-c0..c4 cluster downgrade"* — admits an implementation that downgrades any 3 arbitrary findings. Why not require all 5? The pre-screen requirement for PR #25 (ensuring ≥1 mitigation intersection exists) is the right discipline; extend it to the backwards-compat case.

**Missed case**: Cross-file mitigation documentation. Injection covers enclosing function body + nearest preceding class/file docstring in the SAME file. A mitigation comment in an interface or base class in a different file is never injected; Rule A cannot fire on it.

**Alternative**: Add explicit prohibition on emitting `mitigation_quoted` for `acknowledgment-only` classification directly into Rule A's prompt text, and tighten backwards-compat to 4/5.

---

## §4 — Dual-channel parse

**Technical correctness**: The spec contradicts itself on the dedupe key. The body first states *"dedupes findings within the same provider by `(file, line, severity)`-key collision"* then later corrects to *"`(file, line)` for same-provider channel-aware dedupe."* An implementor reading top-down hits the wrong key first. This is an implementation trap, not editorial sloppiness.

**Missed case**: No acceptance test for `content_channel=0 findings, reasoning_channel=N>0 findings` (non-overlapping). The empty-empty test (Rev 13) covers `N=0,M=0`; coverage test (b) requires non-overlapping keys so dedupe trivially passes. The gap is: does the union correctly surface reasoning-only findings when content is non-producing?

**Alternative**: Remove the `(file, line, severity)` phrasing from the body entirely; define the key once in a "Definition" callout, reference it everywhere.

---

## §5 — Provider classification

**Technical correctness**: The `clean` flag is dead by definition. `parse_status='producing'` requires `records.length >= 1`; the code comment says *"impossible per parse_status definition; left for completeness."* Yet `clean_count` persists as a live counter in §6's schema. This guarantees a permanently-zero counter in telemetry and will confuse future readers of `score.json`.

**Acceptance criteria**: The decision-boundary pseudocode retains the dead branch `if parse_status == 'producing' and parse_result.records.length == 0` — dead code in the spec itself.

**Missed case**: Valid JSONL with structurally invalid field values (e.g., `"severity": "critical"` or `"line": "foo"`) parses successfully → `parse_status='producing'`, no applicable diagnostic flag. The schema has no `malformed_schema` flag for parseable-but-schema-invalid records.

**Alternative**: Remove `clean` from the enum and schema; reserve the counter slot if needed for a future "trivial-findings-only" flag.

---

## §6 — Adherence reporting

**Technical correctness**: The coherence check `rule_a.downgrades_with_mitigation_quoted + rule_a.downgrades_substring_match_failed <= rule_a.downgrades_count` uses `<=` but should be `==`. All downgrades must have `mitigation_quoted` (acknowledgment-only doesn't downgrade; control/partial-control require a quoted substring). A `<` result would silently indicate unaccounted downgrades.

**Missing coherence check**: `findings.raw_parsed + findings.compound_findings_split_count >= findings.post_normalization` is absent. `compound_findings_split_count` is tracked but not bounded.

**Alternative**: Tighten `<=` to `==` and add the normalization-split coherence check to the acceptance table.

---

## Cross-section concerns

§3's `injected_context_blob` is used by §5's cot_leak strip (`prose_density(strip_substrings_of(raw_reasoning, injected_context_blob))`). The spec caps per-finding injection at 4500 chars but imposes no cap on the **run-level total** (`injected_context_chars`). With many findings, the combined blob passed to `strip_substrings_of` can grow large, making the substring scan quadratic. No performance bound is specified.

---

## Overall verdict

`minor revisions` — The §3/§5 acceptance criterion mismatch (mitigation_quoted prohibition), the §4 dedupe-key contradiction, the dead `clean` flag in schema + telemetry, and the §6 `==`/`<=` coherence error are all implementation traps that a conforming but careless developer would hit. None are architectural blockers.
```

## Gemini (3-pro-preview)

```
### §3 Item 1 — Prompt amendment
- **Technical correctness**: The mechanical substring match for `mitigation_quoted` is logically sound but practically brittle. LLMs frequently normalize whitespace, strip comments, or alter indentation when quoting text. A strict substring check will fail spuriously.
- **Acceptance criteria**: Falsifiable. However, the negative control assumes the LLM won't bypass the rule by simply extracting a single word (e.g., `"race"`) from the injected context and citing it as a `control` mitigation, which would pass the substring check mechanically.
- **Missed cases**: The 1500-char truncation prioritizes signature + docstring + 5 lines + body-tail. If the mitigation comment exists in the middle of a large function (outside the ±5 lines of the diff), it gets truncated out. The model misses the mitigation, and the finding avoids a justified downgrade.
- **Alternative**: Use a whitespace-agnostic substring match or normalized Levenshtein distance for `mitigation_quoted`.

### §4 Item 2 — Dual-channel parse
- **Technical correctness**: Same-provider dedupe prioritizing the content channel on `(file, line)` collision is structurally risky. If reasoning correctly identifies a P1 but content hallucinates a P3 revision, blindly keeping content's severity loses signal.
- **Acceptance criteria**: Clear and falsifiable.
- **Missed cases**: Collapsing on `(file, line)` strict assumes only one valid finding can exist per line. If a line has both a security vulnerability (P1) and a stylistic error (P3), same-provider dedupe drops one, artificially suppressing valid distinct findings from the same provider.
- **Alternative**: Expand the same-provider dedupe key to `(file, line, finding_type)` or a semantic similarity hash to prevent dropping distinct issues on the same line.

### §5 Item 3 — Provider classification
- **Technical correctness**: Decoupling `parse_status` from `diagnostic_flags` is the correct boundary. However, `hallucinated_check_records` defining hallucination as "absent from the diff filename set" is flawed for rename/move operations. A finding might reference the pre-rename path (which is valid context) but get flagged as hallucinated if only post-rename paths are in the set.
- **Acceptance criteria**: Falsifiable, provided "absent from diff filename set" is strictly defined.
- **Missed cases**: Relying on prose density > 0.7 for `schema_blind` is easily defeated if a model outputs a few lines of prose and hundreds of lines of code snippets (which are dense in symbols and lower the prose ratio) without emitting JSONL.
- **Alternative**: Query the full git tree at the PR's base commit for path existence, rather than restricting the hallucination check strictly to the diff filename set.

### §6 Item 4 — Adherence reporting
- **Technical correctness**: Executable feature probes are an excellent defense against self-attestation.
- **Acceptance criteria**: Mathematically sound coherence checks.
- **Missed cases**: Probes are executable tests. If a probe throws an unhandled exception or hangs, the spec doesn't define if it counts as a `fail`, a `not_run`, or if it crashes the entire `score.json` emission process.
- **Alternative**: Wrap probe execution in a strict timeout/catch block that defaults to `fail` without disrupting the overall scoring pipeline.

### Cross-section concerns
- **§3 vs §5 Substring collision**: §3 injects a `[TRUNCATED-1500]` marker into the context blob. In §5, the `cot_leak` heuristic strips exact substrings of the injected blob from the raw reasoning. If the model echoes the pre-truncated context without the marker, `strip_substrings_of` will fail, leaving the echoed context in the buffer. This inflates `prose_density` and falsely triggers `cot_leak`.

### Overall verdict
`minor revisions`
```
