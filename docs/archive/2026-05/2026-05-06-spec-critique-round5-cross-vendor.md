---
title: Cross-vendor critique round-5 of consensus-review v1.3.2 input-quality hardening spec
date: 2026-05-06
type: research / cross-vendor critique
spec_under_review: docs/specs/2026-05-06-consensus-review-input-quality-hardening.md (v1.3.2)
voices:
  - claude-sonnet (sonnet-4-6, fresh context via cwd=/tmp, different model from Opus 4.7 author)
  - codex (gpt-5.5, openai)
  - gemini (3-pro-preview, google)
  - note: SAME LINEUP as rounds 3 and 4. Round-5 completes the second consecutive-rounds pair (round-4 → round-5) under controlled lineup. Per spec §7, the strict stop criterion ("3-of-3 == 0 AND 2-of-3 == 0 across two consecutive rounds with same lineup") is structurally testable on the round-4/5 pair. Round-4 was 0/6; round-5 is the second leg.
methodology: same as rounds 1-4 — direct CLI dispatch in parallel via bash run_in_background; single shared prompt tempfile with full v1.3.2 spec verbatim embedded; 600-word cap; "be honest not polite" constraint; voices instructed to critique fresh without seeing prior versions or prior critiques.
prompt_path_authortmp: C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round5-prompt.md
output_paths_authortmp:
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round5-claude.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round5-codex.md
  - C:/Users/juanj/AppData/Local/Temp/konsensu-critique-round5-gemini.md
---

# Cross-vendor critique round-5 synthesis

Round-5 was the controlled second leg of the round-4/round-5 same-lineup pair
designed to test v1.3.2 against the strict stop criterion in spec §7. Round-4
under the round-3/4 controlled lineup produced 0 × 3-of-3 + 6 × 2-of-3 — a worse
2-of-3 result than round-3 despite stable lineup, falsifying the
lineup-stability confound and demonstrating that v1.3.1's patches had introduced
new convergent breaks. The hypothesis tested in round-5 was whether v1.3.2's
patches (addressing all 9 round-4 items including the two implementation
blockers) stabilized the 2-of-3 count toward zero.

The headline result: round-5 produced **0 × 3-of-3 + 5 × 2-of-3** — a marginal
improvement over round-4 (6 → 5) but still well above the stop-criterion bar
of zero. Two of the five round-5 2-of-3 items are textual artifacts of v1.3.2's
own patches (the §5 acceptance-criterion mismatch and the §3 marker-set
contradiction with the acknowledgment-only example). The fixes-introduce-new-breaks
pattern reproduces a **third time** in five rounds. Strict reading of §7 makes
the round-4/5 pair 6 → 5, not 0 → 0; the bar is not met. Practical reading
per the round-4 author recommendation ("if round-5 again produces 2-of-3 > 0,
methodology has reached its useful limit; lock at v1.3.2 with documented
residuals") supports locking at v1.3.2 anyway.

## Vote distribution

| Voice | Verdict |
|---|---|
| Codex (gpt-5.5) | major revisions |
| Claude Sonnet (4-6) | minor revisions |
| Gemini (3-pro-preview) | minor revisions |

Vote split: 1 major / 2 minor — **identical to rounds 2, 3, and 4 (four rounds
running)**. The verdict-letter distribution has been frozen for four
consecutive rounds across two spec-version major iterations and one vendor
swap. Verdict letter remains a known-bad proxy for finding density.

Codex's verdict line: *"major revisions."*
Sonnet's verdict line: *"minor revisions"* (with three named correctness bugs
in spec text, including one that "a literal acceptance test that a correct
implementation would fail").
Gemini's verdict line: *"minor revisions."*

## Cross-round convergence trend

| Round | 3-of-3 | 2-of-3 | Total convergent | Single-vendor strong | Notes |
|---|---|---|---|---|---|
| 1 (v1.1 → v1.2) | 2 | 5 | 7 | ~5 | Architectural blockers (Rule A overbroad, default-unknown silent failure) |
| 2 (v1.2 → v1.3) | 1 | 2 | 3 | 11 | One blocker introduced by v1.2's own fix (prefer-content data loss) |
| 3 (v1.3 → v1.3.1) | 0 | 4 | 4 | 13 | gemini-2.5 → gemini-3 vendor swap |
| 4 (v1.3.1 → v1.3.2) | 0 | 6 | 6 | ~10 | Controlled lineup (round-3/4); v1.3.1 patches introduced new breaks |
| **5 (v1.3.2 → v1.3.3?)** | **0** | **5** | **5** | **~7** | **Same lineup as rounds 3/4 (round-4/5 pair).** Marginal improvement (6 → 5); v1.3.2 patches introduced two new internal contradictions (§5 acceptance criterion, §3 marker/acknowledgment overlap); fixes-introduce-new-breaks reproduces 3rd time |

**3-of-3 monotone-or-zero across 5 rounds** (2 → 1 → 0 → 0 → 0). This is the
fifth consecutive round of zero architectural blockers. The pattern is now
canonicalization-grade.

**2-of-3 trajectory** (5 → 2 → 4 → 6 → 5). Round-5's marginal drop indicates
v1.3.2's patches did partial work (round-4 had two implementation blockers,
round-5 has zero outright contradictions of the same severity — the v1.3.2
patches resolved §4's dedupe-key text contradiction and removed the dead
`clean` flag). However, the v1.3.2 patches simultaneously introduced two
new internal contradictions (the §5 acceptance criterion still references
the superseded single-metric cot_leak trigger; the §3 marker set lists `// TODO:`
which is itself the canonical example of the acknowledgment-only case the
markers are supposed to exclude). The fixes-introduce-new-breaks pattern
reproduces a **third time** (rounds 2, 4, 5).

## Cross-vendor convergence at PLAN level

### 3-of-3 (architectural blockers)

**Zero — for the third consecutive round, fifth round overall.** Architectural
surface (parse_status independence, two-stage dedupe shape, evidence-gated Rule A,
adherence reporting separated from score, two-metric cot_leak) remains
stable.

### 2-of-3 (PLAN-level convergent concerns)

Five convergent items. None are textual contradictions on the same severity
level as round-4 items #1-#2 (which were "implementor reading top-down hits
the wrong key" / "permanently-zero counter advertised in schema"). Round-5
items split into two implementation-text bugs (items 1, 4) and three
mechanism-design weaknesses (items 2, 3, 5).

**1. §5 producing-cot_leak acceptance criterion still single-metric (claude + codex, indirect):**

Claude: *"§5's `producing cot_leak` acceptance criterion reads: 'cot_leak flag
fires if `prose_density(strip_injected_context(raw_reasoning)) > 0.8`' — the
old single-metric formulation. v1.3.2's trigger requires BOTH `cot_leak_density_raw
> 0.8` AND `cot_leak_density_adjusted > 0.8`. The acceptance criterion is wrong
and a correct two-metric implementation would fail it."*

Codex: *"§3 and §5 still interact badly: large injected context plus quote
filtering can suppress `cot_leak`, while §5's adjusted metric relies on fragile
`strip_substrings_of(raw_reasoning, injected_context_blob)`."*

The convergence here is on the §5 cot_leak machinery being internally
inconsistent post-v1.3.2 patch, with claude pinpointing the literal
spec-body bug (line 363 vs lines 267/301) and codex pointing at the
mechanism's cross-section dependency. Treat as 2-of-3 with claude's
finding being the actionable one (spec text contradicts itself) and codex's
as supporting evidence the mechanism is fragile beyond just the criterion
text. Real spec bug; concrete fix: rewrite line 363 to require BOTH metrics
> 0.8.

**2. §4 dedupe key `finding_kind` lacks normalization (claude + codex):**

Both voices flag the same gap: the `(file, line, finding_kind)` key delegates
identity to a free-form model-emitted label that has no normalized vocabulary.

- Claude: *"The same-provider dedupe key `(file, line, finding_kind)` requires
  exact-match on `finding_kind`, a free-form model-emitted label. A reasoning
  channel emitting `'security'` and a content channel emitting `'vulnerability'`
  on the same file:line will NOT collide, producing the within-provider
  double-vote the key was introduced to prevent."*
- Codex: *"`key = (file, line, finding_kind)` where `finding_kind` is the
  finding's category label emitted by the model — delegates identity to an
  unstable model label. Same issue can evade dedupe as `security` vs
  `correctness`."*

Both voices independently use `security` as the example synonym. Same failure
mode (synonym evasion of within-provider double-vote prevention). Both
propose normalization: claude wants a closed vocabulary in the prompt + harness
normalization; codex wants normalized title/message similarity instead of
raw model category. Real mechanism gap; concrete fix: enumerate a closed
finding-kind vocabulary in the §3 review prompt and normalize incoming records
to that set before applying the dedupe key.

**3. §4 distinct same-kind findings on same line collapse (codex + gemini):**

Both voices flag that the v1.3.2 patch's `(file, line, finding_kind)` key —
introduced specifically to fix v1.3.1's over-corrected `(file, line)` —
still loses signal when two distinct findings of the same kind sit on the
same line.

- Codex: *"distinct same-line same-kind issues can collapse"* — and the
  acceptance tests *"use controlled exact `finding_kind` values, so a faulty
  implementation with no category normalization can pass."*
- Gemini: *"Redefining the dedupe key as `key = (file, line, finding_kind)`
  guarantees data loss when a model legitimately identifies two distinct
  issues of the same kind on a single complex line. If there are two distinct
  `security` vulnerabilities on line 42, the `content channel wins` tiebreaker
  forces one to overwrite the other."*

Same risk; both suggest expanding the key further — gemini proposes
`(file, line, finding_kind, snippet_hash)` with a localized semantic hash;
codex proposes normalized title/message similarity instead of category
identity. This is the third round in a row that the dedupe-key construction
has been the locus of a 2-of-3 finding (round-3: severity-confounding;
round-4: over-correction to (file, line); round-5: still lossy with
finding_kind alone). The patch sequence has not yet converged.

**4. §3 marker set / language coverage gap (codex + gemini):**

Both voices flag that the canonical mitigation comment marker list is
language-restrictive and creates false-negatives.

- Codex: *"The marker filter conflicts with the injection scope: spec injects
  'docstring or block comment,' but validation requires `// SAFETY:`,
  `// NOTE:`, `// MITIGATION:`, `// TODO:`, `// known limitation`, or
  `/* ... */`. Python docstrings, `#` comments, Markdown comments, and many
  real block comments will fail even when they contain real mitigation."*
- Gemini: *"The 'canonical mitigation comment markers' explicitly restrict
  matching to JS/C-style syntax (`//`, `/* ... */`). Codebases using Python
  (`#`), Ruby (`#`), or HTML (`<!-- -->`) are completely ignored, breaking
  Rule A for non-C-family languages."*

Same defect; same scope (non-C-family language coverage); same direction of
fix (extend marker set / use language-aware regex). Codex additionally
notes the inconsistency with §3's injection scope which says "docstring or
block comment" — Python docstrings are explicitly listed as injection input
but cannot satisfy the marker filter on output. This is internal
spec-self-inconsistency layered on top of the language coverage gap.

**5. §6 item_4 self-probe is bootstrap-circular (claude + codex):**

Both voices flag that the self-referential item_4 probe (Rev 4-7) cannot
detect the failure mode it was introduced to detect.

- Claude: *"the item_4 self-probe is bootstrap-circular: if the §6 schema
  (item_4) is not implemented, `score.json` lacks the
  `items_shipped_probe_results` field where the probe failure would be
  recorded. The acceptance criterion describes detecting this failure,
  but the mechanism for recording it depends on the schema it is
  validating."*
- Codex: *"self-probe is circular. The `item_4` probe asserts `score.json`
  itself contains all required v1.3.2 fields and passes its own coherence
  checks proves schema presence, not that counters are semantically
  correct. ... A hardcoded zero-filled `score.json` can satisfy many checks
  unless tied to fixture runs with known expected counts."*

Two distinct circularity arguments converging on the same conclusion: the
self-probe doesn't validate what it claims to validate. Claude's framing is
about bootstrap (the probe-failure recording channel depends on the thing
being validated being implemented); codex's framing is about semantic
emptiness (presence of fields ≠ correctness of values). Both point at the
same mechanism (the Rev 4-7 self-referential probe) and both arrive at
the same proposed fix direction (fixture-based score tests with known
expected counts, per codex's alternative; alerting path for not_run, per
claude's alternative). Real mechanism gap; concrete fix: replace or
augment the self-probe with at least one fixture-based test where the
expected `score.json` contents are known a-priori from a synthetic
provider-output set.

### Single-vendor strong findings (round-5)

**Claude Sonnet (4 single-vendor strong, density gap reproduces 5th time):**

- §3 multi-function injection has no upper bound on number of functions:
  *"A hunk spanning five functions hits 7500 chars with no truncation rule
  defined."* (Per-finding cap is 4500 = 3×1500, but the rule is "up to N
  functions ≤4500" — when a hunk crosses more than three functions, the
  spec is silent.)
- §3 injection-unit ambiguity (per-line vs per-finding vs per-run):
  *"The 'per-finding char budget' section says `injected_context_chars` is
  per 'finding-target,' but §3's injection loop runs per *changed line in
  the diff*, not per finding."* (Real spec bug; the unit reappears in
  three places with three different framings.)
- §4 missed case for absent/null `finding_kind`: *"The dedupe key becomes
  `(file, line, null)`, silently collapsing all kind-less findings from
  the same provider."*
- §5 reasoning-channel-only producing case structurally identical to
  schema_blind: *"A provider producing records only from the reasoning
  channel (content channel empty, parse_success=True from reasoning alone)
  gets `parse_status: 'producing'` with no flag. This is structurally
  identical to the schema_blind case the spec is trying to distinguish,
  but with enough CoT JSON to parse."*

**Codex (3 single-vendor strong):**

- §3 backwards-compat acceptance loophole admits zero false-positive
  reduction: *"'ALL 5 r1-c0..c4 findings either downgrade ... OR are
  explicitly classified as `acknowledgment-only` with severity unchanged'
  can pass with zero false-positive reduction if all five become
  acknowledgment-only."* (Real spec acceptance loophole; the OR-branch
  defeats the whole intent.)
- §5 partial-parse interaction with schema_blind undefined: *"`parse_status =
  'producing' iff records.length >= 1` means one parseable junk record
  among a broken response marks the provider producing. ... 'schema_blind
  = parser_failure AND prose_density > 0.7' depends on undefined interaction
  between partial recovery and parser failure."*
- §7 process contradiction (real spec self-inconsistency): *"§7 contains a
  process contradiction: it says strict stop requires two zero rounds, then
  allows locking after one zero or even after nonzero round 5. That
  weakens the stated convergence criterion."* (Codex correctly identifies
  the gap between the strict spec wording at line 518 and the practical
  interpretations at lines 515-516; whether to keep both readings or
  collapse to one needs an explicit decision.)
- §6 missed cases on coherence checks: *"denominator drift after quarantine,
  providers excluded from dispatch, duplicate flag emissions, and whether
  `raw_parsed/post_normalization/post_dedupe` count records or findings
  consistently."*

**Gemini-3 (3 single-vendor strong):**

- §3 length floor of 20 chars excludes valid short mitigations:
  *"`// SAFETY: null checked` is 23 chars, but `// TODO: fix race` is 16
  chars and fails."* (Different concern from the language-coverage 2-of-3:
  this is about short-but-valid mitigations being dropped by the length
  floor independent of language family.)
- §5 hallucinated_check broken on architectural-omission findings:
  *"penalizes models that correctly identify an architectural omission
  requiring modification of an untouched file in the broader repository."*
  (Different from round-4's rename/move concern; this is about correct
  cross-file findings being mis-flagged.)
- Cross-section: §3 truncation marker mismatch with §5 cot_leak strip:
  *"If §3 truncates a large function, but the model (relying on pre-trained
  knowledge or full-file context) echoes the *entire* function body in its
  reasoning channel, §5's `strip_substrings_of` will only strip the 1500
  characters present in `injected_context_blob`. The remaining un-stripped
  code acts as prose, inflating `cot_leak_density_adjusted` and causing a
  false-positive `cot_leak` flag."* (Same mechanism gemini flagged in
  round-4; the v1.3.2 two-metric AND was supposed to address this but
  gemini argues both metrics still trigger from the un-stripped echo.)

## Concrete revision list (extracted)

Items numbered for tracking; cite convergent voices when applicable. Total 12
items (5 PLAN-level convergent + 7 single-vendor strong worth addressing).

1. **§5 producing-cot_leak acceptance criterion mismatch with two-metric trigger**
   (2/3 claude + codex, BLOCKER-light): rewrite the line at §5 *"Producing
   cot_leak"* (around line 363) to require BOTH `cot_leak_density_raw > 0.8`
   AND `cot_leak_density_adjusted > 0.8`, matching the trigger rule at
   line 267 and the pseudocode at line 301. Currently a literal acceptance
   test a correct implementation would fail.

2. **§4 finding_kind normalization gap** (2/3 claude + codex): enumerate a
   closed finding-kind vocabulary in the §3 review prompt (e.g., the §6
   category buckets) and require records to be normalized to this set
   before applying the dedupe key. Add an acceptance test: synthetic
   provider with `finding_kind='security'` in reasoning + `'vulnerability'`
   in content on the same `(file, line)` → after normalization, keys
   collide and dedupe collapses.

3. **§4 distinct same-kind findings on same line still collapse**
   (2/3 codex + gemini): augment the dedupe key with a localized identity
   discriminator (snippet hash, token-overlap score, or normalized
   message-similarity threshold). Add an acceptance test: two distinct
   `security` findings on line 42 → both survive same-provider dedupe.
   This is the third round flagging this dedupe-key locus; resolution
   requires moving past raw-key construction.

4. **§3 marker set / language coverage gap** (2/3 codex + gemini, real spec
   bug): extend the canonical mitigation marker set to include `#` for
   Python/Ruby, `<!-- -->` for HTML/Markdown, and `"""` / `'''` for
   Python docstrings (which §3's injection scope already specifies as
   input). Codex additionally calls out internal inconsistency: §3
   injects docstrings but the marker filter rejects docstring-style
   syntax. Concrete fix: enumerate language-aware marker patterns OR use
   a regex like `/(SAFETY|NOTE|MITIGATION|TODO|known limitation):/i`
   without anchoring to comment-syntax delimiters.

5. **§6 item_4 self-probe is bootstrap-circular** (2/3 claude + codex):
   replace the pure self-referential probe with a fixture-based test —
   given a synthetic dispatch run with known provider outputs, assert
   the resulting `score.json` matches expected counters value-for-value.
   Keep the schema-presence probe as a secondary check, but the primary
   item_4 validation must run against known-expected output, not
   self-attestation.

6. **§3 multi-function injection has no upper-bound rule** (sonnet
   single-vendor): define a rule for hunks crossing more than 3 functions:
   either (a) cap total injected chars at 4500 across all functions in
   the hunk (proportional truncation per function), or (b) pick the N
   functions with the most evidence_lines hits and skip the rest. Currently
   a hunk crossing 5 functions hits 7500 chars per the §3 spec text
   without a truncation rule.

7. **§3 injection unit ambiguity (per-line vs per-finding vs per-run)**
   (sonnet single-vendor): canonicalize the injection unit in a single
   "Definition" callout and reference it from §3, §5, and §6. Currently
   §3 injects per-changed-line; §5 strip is per-run; §6 telemetry
   `injected_context_chars` is per-finding-target. Pick one and propagate.

8. **§3 length-floor drops valid short mitigations** (gemini single-vendor):
   reduce the length floor below 20 OR remove it when a valid marker is
   present. `// TODO: fix race` (16 chars) is rejected by the floor but
   would be (correctly) classified as acknowledgment-only by Rule A —
   the floor is a redundant defense that creates false-negatives.

9. **§3 backwards-compat acceptance loophole** (codex single-vendor, real
   spec bug): the OR-branch *"OR are explicitly classified as
   `acknowledgment-only` with severity unchanged"* allows a model to escape
   the entire false-positive-reduction goal by reclassifying all findings.
   Require at least 3 of 5 to downgrade with valid mitigation_quoted; if
   all 5 reclassify to acknowledgment-only, the test fails.

10. **§5 partial-parse interaction with schema_blind** (codex single-vendor):
    define the partial-parse case explicitly in the schema_blind heuristic.
    Currently `parse_status='producing'` triggers from `records.length >= 1`,
    so a provider with 1 valid record + 49K of schema-blind prose is
    `producing` with no schema_blind flag. Add: *"if `valid_records` < 5%
    of total parsed bytes AND prose_density > 0.7, flag schema_blind even
    when records.length >= 1."*

11. **§5 reasoning-channel-only producing case** (sonnet single-vendor):
    define the case where content channel is empty but reasoning channel
    parses. Currently this gets `parse_status='producing'` with no
    diagnostic flag — structurally identical to the case the schema_blind
    flag is trying to surface but evades it. Add a `reasoning_only_production`
    flag or document this as accepted behavior.

12. **§7 process contradiction (codex single-vendor, real spec bug)**:
    reconcile the strict stop criterion at line 518 ("two consecutive
    rounds with same vendor lineup at 0/0") with the practical
    interpretations at lines 515-516 (lock after one zero, or after
    nonzero round 5). Either the strict criterion is the binding rule
    and the practical interpretations are documented as
    cost-benefit overrides, or the practical reading replaces the
    strict criterion. Currently both readings appear to be normative
    and contradict each other.

## Stop-criterion analysis

Per spec §7 (line 518): *"lock the spec when 3-of-3 convergent blocker count == 0
AND 2-of-3 convergent blocker count == 0 across two consecutive rounds with
the same vendor lineup."*

Empirical state across the same-lineup rounds (3, 4, 5 all gemini-3-pro-preview):

| Round | 3-of-3 | 2-of-3 |
|---|---|---|
| Round-3 (gemini-3-pro-preview) | 0 | 4 |
| Round-4 (gemini-3-pro-preview, same lineup) | 0 | 6 |
| Round-5 (gemini-3-pro-preview, same lineup) | **0** | **5** |

**Strict reading**: stop criterion NOT met. The 3-of-3 == 0 leg holds across
three consecutive same-lineup rounds (architectural stability strongly
confirmed). The 2-of-3 == 0 leg fails in all three rounds. The round-4/5
pair is 6 → 5, not 0 → 0; the bar requires both legs of the pair to be
zero, which round-5 alone cannot satisfy regardless of round-4.

**Practical reading per round-4 author recommendation**: round-4 synthesis
explicitly anticipated this case: *"If round-5 again produces 2-of-3 > 0,
the methodology has reached its useful limit for this spec; lock at v1.3.2
with documented residual convergent items and let trial #6 + post-implementation
telemetry inform v1.4+. The methodology's value-of-information is bounded;
round-5 is the principled stopping point even if it doesn't meet the
criterion."* Round-5 produced 2-of-3 = 5 > 0 → this branch fires.

**Codex round-5 §7 critique adds a procedural concern**: *"§7 contains a
process contradiction: it says strict stop requires two zero rounds, then
allows locking after one zero or even after nonzero round 5. That weakens
the stated convergence criterion."* This is independently a real spec bug
(item 12 above) — the strict and practical readings appear together as
normative and need explicit disambiguation. The author's recommendation
(below) treats the practical reading as binding and the strict reading as
the unmet ideal.

## Confound test result

**Round-3 → 4 → 5 2-of-3 trajectory with stable lineup: 4 → 6 → 5.**

- H_lineup (round-3's increase reflected gemini swap; subsequent rounds
  with stable lineup will drop): falsified twice now. Round-4 rose under
  stable lineup; round-5 dropped only marginally despite v1.3.2 patches
  on all 9 round-4 items.
- H_substantive (v1.3.x has unaddressed structural issues that surface
  with each iteration): supported. Round-5's items #1 and #4 are textual
  artifacts of v1.3.2's own patches — same failure mode as round-4's
  items #1-#2 and round-2's prefer-content fix.

The methodology continues to produce real signal at the implementation/text
level even as the architectural surface stays stable. Round-5's marginal
2-of-3 drop (6 → 5) reflects partial work by v1.3.2's patches; the residual
2-of-3 reflects fresh contradictions introduced by those very patches plus
mechanism weaknesses the previous rounds did not fully resolve.

## Methodology note

**Empirical regularities across rounds 1-5:**

- **3-of-3 monotone-or-zero across 5 rounds** (2 → 1 → 0 → 0 → 0). Five
  consecutive rounds at zero is canonicalization-grade. Architectural
  blockers stabilize and stay stabilized; the methodology has graduated
  past architectural critique into implementation-text and mechanism
  critique.
- **2-of-3 non-monotonic** (5 → 2 → 4 → 6 → 5). Round-5's marginal drop
  is the first decrease since round-2. The trajectory is consistent with
  spec-text quality fluctuating around an asymptote of ~5 implementation-level
  convergent issues per round, NOT a monotone decrease toward zero. The
  stop criterion at zero may be unreachable for non-trivial spec changes;
  round-5 is the empirical evidence for this hypothesis.
- **Sonnet density-vs-verdict gap reproduces a 5th time**. Across rounds
  1-5, sonnet was the densest voice in actionable findings while voting
  `minor` in rounds 2/3/4/5. Round-5 sonnet emitted 9 distinct findings
  (3 §3 + 3 §4 + 2 §5 + 2 §6 + 1 cross-section) plus a verdict line that
  enumerates three correctness bugs in spec text including one that "a
  literal acceptance test that a correct implementation would fail" — yet
  voted `minor revisions`. Codex emitted ~9 findings of comparable
  severity and voted `major revisions`. Five rounds, four spec versions,
  identical model (sonnet-4-6), identical context (fresh /tmp). This is
  beyond canonicalization-grade reproducibility; the verdict letter is
  decisively a poor proxy for finding density.
- **Fixes-introduce-new-breaks reproduces a 3rd time** (rounds 2, 4, 5).
  v1.3.2's two-metric cot_leak patch left an internal contradiction with
  the §5 acceptance criterion at line 363 (still single-metric);
  v1.3.2's prompt-amendment patch added `// TODO:` to the canonical
  marker list while keeping `// TODO: fix race condition` as the
  canonical acknowledgment-only example, creating an internal contradiction.
  The pattern is clearly characteristic of the methodology, not a one-off.
- **Lineup stability is not a confound source** at the convergent-signal
  level. Three same-lineup rounds (3, 4, 5) produced 4, 6, 5 × 2-of-3.
  Vendor swap (round-2 → 3) coincided with 2-of-3 increase but stable
  lineup also produces fluctuations; vendor identity contributes
  < spec-text-quality.
- **2-of-3 floor hypothesis emerges from round-5**: the trajectory
  4 → 6 → 5 across same-lineup rounds suggests an asymptotic floor
  rather than monotone descent. If true, the strict zero-zero stop
  criterion is structurally unreachable for specs of this complexity
  class, and the practical reading (lock with documented residuals) is
  the appropriate operational rule.

Per ADR 011 (self-validation prohibition), this critique is operational
evidence, not formal validation.

## Recommended next steps

The round-5 evidence supports **Path B** (lock at v1.3.2 with documented
residuals; do not iterate to v1.3.3):

**Path A — patch v1.3.2 → v1.3.3 covering all 5 convergent items + select
single-vendor strong, run round-6**: address items 1-5 + items 6, 9, 12
(real spec bugs). Cost: ~6-10 min wall + 3 LLM calls + author time on
patches. Risk: round-4/5 trajectory (6 → 5) and v1.3.2's repeat of the
fixes-introduce-new-breaks pattern suggest round-6 will produce another
~5 × 2-of-3, just as round-4/5 did. The methodology's value-of-information
appears bounded; round-6 is unlikely to meet the strict zero-zero bar
even with diligent patches. Not recommended.

**Path B — lock at v1.3.2 with documented residuals; let trial #6
empirically validate**: address only items 1, 4, 12 (textual contradictions
in v1.3.2 spec body that an implementor literally cannot ship around)
as v1.3.2.1 errata, defer items 2, 3, 5 + single-vendor strong to v1.4
informed by trial #6 telemetry. Author the ADR 019 candidate using rounds
1-5 as empirical basis — the asymptotic-floor hypothesis is a finding worth
canonicalizing, not a failure mode to keep grinding against. **Recommended.**

**Path C — lock at v1.3.2 unchanged, defer all residuals to v1.4**: trust
trial #6 entirely for fix correctness. Risk: items 1 and 4 are literal
spec-text contradictions that will confuse implementors before trial #6
even runs. Item 1 specifically is a passing acceptance criterion that a
correct two-metric implementation would fail. Not recommended given the
trivial cost of an errata patch.

**Author recommendation: Path B.** The strict stop criterion (3-of-3 == 0
AND 2-of-3 == 0 across two consecutive same-lineup rounds) is unmet for
the round-4/5 pair (6 → 5, not 0 → 0). The practical stop criterion (per
round-4 synthesis: lock at v1.3.2 if round-5 produces 2-of-3 > 0,
documented residuals) IS met. The asymptotic-floor evidence from rounds
4 and 5 makes round-6 unlikely to meet the strict criterion regardless
of patches. ADR 019 is the right artifact to crystallize the rounds 1-5
findings into a canonical practice description, with both the
empirical regularities AND the asymptotic-floor caveat as part of the
methodology description.

## Capture as konsensu pattern

Five rounds now provide canonicalization-grade data for the
cross-vendor-critique-on-specs practice:

- **3-of-3 monotone-or-zero across 5 rounds** (2 → 1 → 0 → 0 → 0). Strongest
  signal. Architectural blockers stabilize and stay stabilized.
- **Sonnet density-vs-verdict gap reproduces 5 times** across same model,
  fresh context, four different specs. Verdict letter is a known-bad
  proxy; finding density and severity-of-named-bugs is the right metric.
- **Fixes-introduce-new-breaks reproduces 3 times** (rounds 2, 4, 5). The
  pattern is characteristic; spec-author mitigation is to run the next
  round before assuming fixes are clean.
- **Lineup stability is not a confound source** at the convergent-signal
  level. Three same-lineup rounds (3, 4, 5) produced 4, 6, 5 × 2-of-3.
  Vendor identity contributes less than spec-text quality.
- **2-of-3 asymptotic floor hypothesis** (new in round-5): the round-3 → 4 → 5
  trajectory of 4 → 6 → 5 with stable lineup suggests an asymptotic floor
  near 5, not monotone descent toward zero. If validated by future spec
  iterations, the strict zero-zero stop criterion is structurally
  unreachable for non-trivial specs and the practical "lock with
  documented residuals" rule is the correct operational form.
- **Stop criterion (strict zero-zero across two same-lineup rounds) is
  appropriately strict but possibly unreachable**. Round-3 alone would
  have looked locked-able under a generous reading. The two-round bar
  prevented premature lock when round-4 surfaced v1.3.1's contradictions.
  But three same-lineup rounds at 4/6/5 indicate the bar may never be
  hit; the asymptotic-floor hypothesis recommends an explicit "lock with
  residuals" practical rule alongside the strict ideal.

**ADR 019 candidate**: "Cross-vendor critique applied to specs as a
konsensu-internal practice." Empirical patterns above as data-why; workflow
(3 voices, direct CLI dispatch, 600-word cap, "be honest not polite", same
lineup across rounds, two-round stop criterion with practical "lock with
residuals" override) as product-why. The asymptotic-floor finding is the
key honesty cost: the methodology produces real signal indefinitely, but
the strict stop criterion may be unreachable; ADR 019 should describe both
the strict ideal and the practical "lock with residuals" rule as part of
the same workflow, not as a fallback. Authoring the ADR is now warranted
on rounds 1-5 evidence.

---

# Raw critiques (verbatim)

## Codex (gpt-5.5)

```
## §3 Item 1

Technical correctness: weak. The marker filter conflicts with the injection scope: spec injects "docstring or block comment," but validation requires `// SAFETY:`, `// NOTE:`, `// MITIGATION:`, `// TODO:`, `// known limitation`, or `/* ... */`. Python docstrings, `#` comments, Markdown comments, and many real block comments will fail even when they contain real mitigation.

Acceptance criteria: loophole. "ALL 5 r1-c0..c4 findings either downgrade ... OR are explicitly classified as `acknowledgment-only` with severity unchanged" can pass with zero false-positive reduction if all five become acknowledgment-only.

Missed cases: semantic irrelevance remains large. A 20-char `// NOTE:` quote can still be unrelated to the risk.

Alternative: require quote span plus a model-emitted `mitigation_rationale`, then mechanically verify quote provenance and audit downgrade rate separately from semantic correctness.

## §4 Item 2

Technical correctness: the dedupe key is brittle. "`key = (file, line, finding_kind)` where `finding_kind` is the finding's category label emitted by the model" delegates identity to an unstable model label. Same issue can evade dedupe as `security` vs `correctness`; distinct same-line same-kind issues can collapse.

Acceptance criteria: too synthetic. Tests use controlled exact `finding_kind` values, so a faulty implementation with no category normalization can pass.

Missed cases: missing/novel categories, multi-line findings, same line with two security bugs, providers emitting `kind`, `category`, or free-text labels inconsistently.

Alternative: cap lineage contribution by provider after cross-provider clustering, using normalized file/range plus normalized title/message similarity, not raw model category as identity.

## §5 Item 3

Technical correctness: parse status is overly coarse. "`parse_status = 'producing' iff ... records.length >= 1`" means one parseable junk record among a broken response marks the provider producing. That may be intentional, but then "schema_blind = parser_failure AND prose_density > 0.7" depends on undefined interaction between partial recovery and parser failure.

Acceptance criteria: weak around partial parse. It validates parseable hallucination and total failure, not mixed outputs with 1 valid record plus large schema-blind prose.

Missed cases: valid path but wrong line/range, stale renamed paths, generated files absent from diff but real in repo, and hallucinated symbols inside correct files.

Alternative: add record-level validity counters: `valid_records`, `invalid_records`, `hallucinated_records`, and derive provider health from ratios while keeping binary parse status if desired.

## §6 Item 4

Technical correctness: mostly sound, but self-probe is circular. "The `item_4` probe asserts `score.json` itself contains all required v1.3.2 fields and passes its own coherence checks" proves schema presence, not that counters are semantically correct.

Acceptance criteria: coherence checks are necessary but insufficient. A hardcoded zero-filled `score.json` can satisfy many checks unless tied to fixture runs with known expected counts.

Missed cases: denominator drift after quarantine, providers excluded from dispatch, duplicate flag emissions, and whether `raw_parsed/post_normalization/post_dedupe` count records or findings consistently.

Alternative: fixture-based score tests with known provider outputs and exact expected telemetry, not only schema/coherence validation.

## Cross-Section Concerns

§3 and §5 still interact badly: large injected context plus quote filtering can suppress `cot_leak`, while §5's adjusted metric relies on fragile `strip_substrings_of(raw_reasoning, injected_context_blob)`.

§4 and §6 lack a shared invariant proving same-provider dedupe actually prevents double votes in final score lineage, not just before one named dedupe stage.

§7 contains a process contradiction: it says strict stop requires two zero rounds, then allows locking after one zero or even after nonzero round 5. That weakens the stated convergence criterion.

## Overall Verdict

major revisions.
```

## Claude Sonnet (4-6, fresh context via cwd=/tmp)

```
## §3 — Prompt amendment

**Technical correctness**: The canonical mitigation-comment markers include `// TODO:` alongside `// SAFETY:` and `// NOTE:`. But `// TODO:` is also the spec's own canonical example of `acknowledgment-only` ("// TODO: fix race condition"). This is internally contradictory: a model emitting `mitigation_quoted: "// TODO: fix race condition"` (≥20 chars, contains `// TODO:` marker, substring of injected blob) passes all three mechanical filters while describing an acknowledgment-only case Rule A says must NOT produce `mitigation_quoted`. The class/severity consistency check is the only backstop, but the filters are advertised as independent defense-in-depth, not as depending on a higher-level consistency guard to catch their own exceptions.

**Acceptance criteria gap**: The multi-function injection cap is 4500 chars = 3×1500, but the spec sets no upper bound on the *number* of functions a hunk may cross. A hunk spanning five functions hits 7500 chars with no truncation rule defined.

**Missed case**: The "per-finding char budget" section says `injected_context_chars` is per "finding-target," but §3's injection loop runs per *changed line in the diff*, not per finding. Whether these units align depends on implementation — the ambiguity propagates to §5's `injected_context_blob` (used in `strip_substrings_of`) and §6's telemetry counter.

**Alternative**: Remove `// TODO:` from the canonical marker set; it is the only acknowledgment-only exemplar and its inclusion undermines the mechanical filter's advertised independence.

---

## §4 — Dual-channel parse

**Technical correctness**: The same-provider dedupe key `(file, line, finding_kind)` requires exact-match on `finding_kind`, a free-form model-emitted label. A reasoning channel emitting `"security"` and a content channel emitting `"vulnerability"` on the same file:line will NOT collide, producing the within-provider double-vote the key was introduced to prevent. No normalization step is specified.

**Acceptance criteria gap**: Test (b) checks 3+2 findings with non-overlapping keys but doesn't exercise synonym collision. A conformant harness can pass (b) while the synonym failure mode goes undetected.

**Missed case**: The spec doesn't define behavior when `finding_kind` is absent/null in a parsed record. The dedupe key becomes `(file, line, null)`, silently collapsing all kind-less findings from the same provider.

**Alternative**: Enumerate a closed finding-kind vocabulary in the review prompt (matching §6's existing category buckets) and normalize model output to this set before applying the dedupe key.

---

## §5 — Provider classification

**Technical correctness**: The "producing cot_leak" acceptance criterion reads: *"cot_leak flag fires if `prose_density(strip_injected_context(raw_reasoning)) > 0.8`"* — the old single-metric formulation. v1.3.2's trigger requires BOTH `cot_leak_density_raw > 0.8` AND `cot_leak_density_adjusted > 0.8`. The acceptance criterion is wrong and a correct two-metric implementation would fail it.

**Missed case**: A provider producing records only from the reasoning channel (content channel empty, parse_success=True from reasoning alone) gets `parse_status: 'producing'` with no flag. This is structurally identical to the schema_blind case the spec is trying to distinguish, but with enough CoT JSON to parse.

---

## §6 — Adherence reporting

**Technical correctness**: The item_4 self-probe is bootstrap-circular: if the §6 schema (item_4) is not implemented, `score.json` lacks the `items_shipped_probe_results` field where the probe failure would be recorded. The acceptance criterion describes detecting this failure, but the mechanism for recording it depends on the schema it is validating.

**Acceptance criteria gap**: Probes returning `not_run` silently exclude items from `items_shipped`. A harness that fails to execute a probe is indistinguishable from one that intentionally marks it not_run. No alerting path is specified.

---

## Cross-section concerns

The §3 `injected_context_blob` (built from per-changed-line injection) feeds §5's `strip_substrings_of` and §6's `injected_context_chars`. If §3 builds one blob per finding-target and §5/§6 use a run-global blob, the strip operation either over-removes or under-removes. The injection unit (per-line vs per-finding vs per-run) must be specified as a single canonical definition — it currently appears in three places with three different framings.

---

## Overall verdict: `minor revisions`

Three correctness bugs in spec text: (1) `// TODO:` in the canonical marker set contradicts the acknowledgment-only definition; (2) §5's producing-cot_leak acceptance criterion still references the superseded single-metric trigger; (3) §4's dedupe key has no `finding_kind` normalization, making it non-deterministic for synonym variation. None are architectural blockers, but (2) is a literal acceptance test that a correct implementation would fail.
```

## Gemini (3-pro-preview)

```
### §3 Item 1 — Prompt amendment

- **Technical correctness**: The mechanical filter *"Length floor: `len(mitigation_quoted) >= 20` characters"* will incorrectly drop short but perfectly valid mitigations (e.g., `// SAFETY: null checked` is 23 chars, but `// TODO: fix race` is 16 chars and fails).
- **Acceptance criteria**: The substring match is falsifiable, but fails to account for valid parser stripping (e.g., trailing whitespace or normalized indentation).
- **Missed cases**: The *"canonical mitigation comment markers"* explicitly restrict matching to JS/C-style syntax (`//`, `/* ... */`). Codebases using Python (`#`), Ruby (`#`), or HTML (`<!-- -->`) are completely ignored, breaking Rule A for non-C-family languages.
- **Alternative**: Drop the length floor entirely if a valid comment marker is present, and replace the hardcoded marker list with a language-agnostic regex (e.g., matching `#`, `<!--`).

### §4 Item 2 — Dual-channel parse

- **Technical correctness**: Redefining the dedupe key as *"`key = (file, line, finding_kind)`"* guarantees data loss when a model legitimately identifies two distinct issues of the same kind on a single complex line. If there are two distinct `security` vulnerabilities on line 42, the *"content channel wins"* tiebreaker forces one to overwrite the other.
- **Acceptance criteria**: The drafts test assumes same-kind on the same line always implies a draft/duplicate, which is empirically false.
- **Missed cases**: Compound statements or multi-operation lines where multiple independent findings exist.
- **Alternative**: Incorporate a localized semantic hash or title slug into the key: `(file, line, finding_kind, snippet_hash)`.

### §5 Item 3 — Provider classification

- **Technical correctness**: The `hallucinated_check` flags a provider if a referenced path *"is absent from the diff filename set"*. This penalizes models that correctly identify an architectural omission requiring modification of an untouched file in the broader repository.
- **Acceptance criteria**: The threshold requiring *"BOTH > 0.8"* for `cot_leak` is easily defeated. If a model generates massive CoT that heavily quotes unmodified code outside the injected context, it acts as prose and triggers the flag.
- **Missed cases**: The `schema_blind` positive signal relies on a parser failure. A model outputting perfectly valid JSON that entirely ignores the requested schema (e.g., emitting `{"message": "hello"}`) will not fail the parser if using a tolerant JSONL extractor, evading the `schema_blind` flag.
- **Alternative**: For hallucination, distinguish between "absent from diff" (advisory) and "absent from git tree" (hallucinated), penalizing only the latter.

### §6 Item 4 — Adherence reporting

- **Technical correctness**: Structurally sound. Tightening the math to *"rule_a.downgrades_with_mitigation_quoted + rule_a.downgrades_substring_match_failed + rule_a.downgrades_without_mitigation_quoted == rule_a.downgrades_count"* correctly closes the accounting loophole from v1.3.1.
- **Acceptance criteria**: Highly falsifiable and strict.
- **Missed cases**: No obvious missed cases. The self-referential `item_4` probe is an elegant enforcement mechanism.
- **Alternative**: This section seems fine; ship as-is.

### Cross-section concerns

There is a fatal collision between §3's truncation (`[TRUNCATED-1500]`) and §5's `cot_leak_density_adjusted`. If §3 truncates a large function, but the model (relying on pre-trained knowledge or full-file context) echoes the *entire* function body in its reasoning channel, §5's `strip_substrings_of` will only strip the 1500 characters present in `injected_context_blob`. The remaining un-stripped code acts as prose, inflating `cot_leak_density_adjusted` and causing a false-positive `cot_leak` flag.

### Overall verdict
`minor revisions`
```
