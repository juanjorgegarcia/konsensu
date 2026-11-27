---
spec: consensus-review-input-quality-hardening
version: v1.3.2.1 (round-5 errata patch: §5 cot_leak acceptance criterion + §3 marker set + §4 finding_kind normalization)
status: design (post-trial design; not yet validated by trial #6)
date: 2026-05-06
amends: docs/specs/2026-05-01-consensus-review-v1-design.md
references:
  - docs/specs/2026-05-01-consensus-review-v1-design.md
  - docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md
  - docs/research/2026-05-06-spec-critique-cross-vendor.md
  - docs/archive/2026-05/2026-05-06-spec-critique-round2-cross-vendor.md
  - docs/archive/2026-05/2026-05-06-spec-critique-round3-cross-vendor.md
  - docs/archive/2026-05/2026-05-06-spec-critique-round4-cross-vendor.md
  - docs/adr/004-octopus-as-runtime.md
  - docs/adr/005-three-round-cap-manual-escalation.md
  - docs/adr/009-konsensu-owns-cli-invocation.md
  - docs/adr/010-score-based-early-halt-on-plateau.md
  - docs/adr/011-self-validation-prohibition.md
  - docs/adr/013-openrouter-proto-preset.md
  - docs/adr/015-decisions-reviewed-for-testability.md
  - docs/adr/018-diagnostics-as-ip-instrumentation-first.md
  - runs/d23ce6b8-009f-451b-a898-a197a5693a88/
  - runs/ffb2ff3c-c24e-48ad-bf55-a9e87e26e57b/
empirical_sources:
  # Author-local; cited inline in body with verbatim quotes.
  - .claude/projects/<repo-slug>/memory/project_consensus_review_v1_debate_synthesis.md
  - .claude/projects/<repo-slug>/memory/project_meta_konsensu_trial_4_results.md
  - .claude/projects/<repo-slug>/memory/project_meta_konsensu_trial_5_results.md
  - .claude/projects/<repo-slug>/memory/project_silent_failure_mechanisms.md
  - .claude/projects/<repo-slug>/memory/reference_orchestrate_grapple_round2_codex_bug.md
---

# consensus-review v1 — input-quality hardening (v1.3.2.1)

## §0 State-of-build bridge

Drift between the original spec date (2026-05-01) and today (2026-05-06):

- **Implementation**: Phases 1-8 of the implementation plan have shipped on `main`. Visible in git log: `feat(p1)` foundation (`616ce0e`), `feat(p2)` plumbing (`a9a182d`), `feat(p3)` dispatchers 3.1-3.10 (`ca726df`..`270ea4c`), `feat(p4)` loop+consolidator+autofix (`40b34ce`), `feat(p5)` arbiter+escalation+halt+merge (`8d3c0f4`), `feat(p6)` resume/pause (`35751f5`), `feat(p7)` BugsInPy mini-baseline (`d149a63`), `feat(p8)` backtesting framework (`f203558`). Wiring of the Phase 4-6 multi-round pipeline landed in `d495da2`. The `lib/` directory contains 39 TypeScript modules.

- **ADRs**: 5 added since the original 10 referenced by `2026-05-01-consensus-review-v1-design.md`, plus this amendment introduces ADR 018. Current ADR index lists 001-015 Accepted, 016/017 reserved by PR #22 draft, and 018 (diagnostics-as-IP) introduced with v1.2.

- **Fixes that became structural**: PR #25 (tolerant JSONL parser, `30c0665`); PR #27 (centralized timeout policy, `962b3bb`); PR #28 (heartbeat dead-man switch, `fb9b9f9`); PR #29 (persist raw provider output to `runs/`, merged into `main` via squash `2ead407` on 2026-05-06).

- **Empirical validation**: Trials #4 (UUID `d23ce6b8-009f-451b-a898-a197a5693a88`) and #5 (UUID `ffb2ff3c-c24e-48ad-bf55-a9e87e26e57b`) executed 2026-05-05 against PR #28 are the empirical basis of this amendment.

- **Cross-vendor reviews**:
  - Round-1 (on v1.1): 15 revisions, 2-major / 1-minor → `2026-05-06-spec-critique-cross-vendor.md`.
  - Round-2 (on v1.2): 19 revisions, 1-major / 2-minor → `2026-05-06-spec-critique-round2-cross-vendor.md`.
  - Round-3 (on v1.3): 19 revisions, 1-major / 2-minor → `2026-05-06-spec-critique-round3-cross-vendor.md`. Vendor-identity swap mid-loop: gemini upgraded from 2.5-pro to 3-pro-preview after CLI 0.41.2. Zero 3-of-3 convergent blockers; four 2-of-3 PLAN-level concerns plus 13 single-vendor strong items addressed in v1.3.1.
  - Round-4 (on v1.3.1): 1-major / 2-minor → `2026-05-06-spec-critique-round4-cross-vendor.md`. Same lineup as round-3 (claude-sonnet, codex, gemini-3-pro-preview) — controlled lineup-stability confound test. Result: **0 × 3-of-3 + 6 × 2-of-3** convergent items; the H_lineup hypothesis (round-3's 2-of-3 increase reflected the gemini-2.5 → 3 vendor swap) was **NOT supported** — 2-of-3 rose 4 → 6 with stable lineup. Two of the six convergent items are textual contradictions internal to v1.3.1's own patches (§4 dedupe-key, §5 dead `clean` flag); v1.3.2 (this version) addresses all 6 convergent items plus 3 single-vendor strong real spec bugs.

**Scope statement**: This amendment scopes ONLY input-quality hardening. The original v1 design's other pre-registered hypotheses — severity weights, cross-cultural multiplier, quorum 8/4, plateau threshold, M4 calibration protocol, full pipeline architecture — remain pre-registered v1 hypotheses out of scope here.

## §1 Why this amendment exists

Trial #4 (run UUID `d23ce6b8-009f-451b-a898-a197a5693a88`, 2026-05-05) ran the konsensu pipeline against PR #28 under `zero_cost` preset and produced "Score: 0/100, escalated". Manual triagem showed 0 of 6 P1 findings were real bugs. Trial #5 captured raw provider stdout, diagnosing schema-blind / hallucinated / chain-of-thought-leak silent-failure mechanisms.

The v1.1 → v1.2 → v1.3 → v1.3.1 → v1.3.2 evolution reflects four rounds of cross-vendor critique applied to the spec itself:

- v1.1 → v1.2 (round-1): 15 revisions; 3-of-3 convergent blockers were §3 Rule A overbroad and §4 default-unknown silent failure.
- v1.2 → v1.3 (round-2): 19 revisions; 3-of-3 was §4 prefer-content data loss (introduced by v1.2's own fix); 2 × 2-of-3 on §5 enum/text inconsistency.
- v1.3 → v1.3.1 (round-3): 19 revisions; **zero 3-of-3 convergent blockers** — the architectural surface stabilized. Remaining items were implementation-level ambiguities (truncation directions, parser-instance phrasing, model_version fallbacks). Per round-3 sonnet's verbatim assessment: *"no convergent structural blockers remain"*.
- v1.3.1 → v1.3.2 (round-4, this version): 9 patches; **zero 3-of-3 convergent blockers (4th round running)**; **6 × 2-of-3 convergent items** under the same lineup as round-3, of which two were textual contradictions introduced by v1.3.1's own patches (§4 dedupe-key contradiction, §5 dead `clean` flag) and four were PLAN-level mechanism concerns. The lineup-stability confound test (H_lineup) was **NOT supported**: 2-of-3 rose 4 → 6 with stable lineup, matching the round-2 *fixes-introduce-new-breaks* failure mode for the second time. v1.3.2 addresses all 6 convergent items plus 3 single-vendor strong real spec bugs.

The v1.3.2 patch reflects acceptance that the cross-vendor methodology continues to surface real issues at the implementation level even after the architectural surface stabilizes. Round-5 against this v1.3.2 (recommended in §7) is the next controlled test under the same round-3/4 lineup; the stop criterion (3-of-3 == 0 AND 2-of-3 == 0 across two consecutive same-lineup rounds) remains unmet but is now testable on round-5 vs round-4.

## §2 Scope

**IN — the 4-item ship list (this amendment, v1.3.2):**

- Item 1: Prompt amendment to `prompts/review-v1.0.md` (evidence-gated mitigation rule + AST-aware function-body comment injection + strict JSONL output + multi-function support).
- Item 2: Dual-channel parse at `lib/dispatch-openrouter.ts:347` and `lib/parse-jsonl-tolerant.ts` — **union + same-provider channel-aware dedupe** (round-3 codex / gemini-3 / sonnet PLAN convergence) followed by cross-provider consensus dedupe.
- Item 3: Provider classification via two-dimensional schema — `parse_status` (binary; **purely about parser success, independent of content validity** — round-3 codex / sonnet) + `diagnostic_flags` (multi-valued array). Quarantine, decision-boundary ordering, composite key with model_version sentinel, un-quarantine paths.
- Item 4: Adherence reporting separate from score — `score.json` schema with two-dimensional counters, pre/post-dedupe split, signal-to-noise ratio, Rule-A downgrades counter, `raw_diff_size`, `injected_context_chars`, `flag_combinations`, `run_id` / `run_timestamp`, items-shipped derived from **executable feature probes** (round-3 codex / sonnet).

**DEFERRED to v1.4+:**

- `response_format: { type: 'json_object' }` API-level format enforcement — round-2 codex JSONL conflict still standing; envelope-schema design pending.
- Dedupe granularity (debate option C). Reconsider after trial #6.
- Score formula calibration (debate option D). The r1-c7 retroactive-validation counter-example still blocks bias-by-construction tiering.
- Cross-branch quarantine inheritance: per-branch isolation in scope; merge-time promotion deferred.
- Few-shot prompt for `schema_blind`-flagged providers: deferred until taxonomy data shows persistent clustering.
- Record-level classification (round-3 codex single-vendor alt): classify each parsed record as `valid_finding | hallucinated_finding | invalid_record`, derive provider status from contributed valid records. Defer pending evidence the v1.3.1 provider-level granularity is insufficient.

**OUT — still pre-registered v1 hypotheses (governed by `2026-05-01-consensus-review-v1-design.md`):**

- Pipeline architecture (3-round cap, arbiter, escalation per ADR 005, ADR 010).
- M4 calibration protocol.
- Severity weights `[hypothesis]` magnitudes (15/5/1).
- Cross-cultural multiplier (Western Frontier 1.5x, etc.).
- Quorum thresholds (8 voices producing / 4 producing per round).
- Plateau detection threshold.

## §3 Item 1 — Prompt amendment [DM]

**What**: edit `prompts/review-v1.0.md` and bump prompt version to **v1.3.2**. Three layered changes:

### Dispatcher change (multi-context comment injection)

When building diff context for the review prompt, the dispatcher injects code context **at prompt-construction time** (BEFORE the model emits findings). v1.3.1 corrects v1.3's temporally-impossible phrasing per round-3 codex (Rev 6).

For each **changed line** in the diff, inject:

1. The **enclosing function body** (containing the changed line). Multi-function support (Rev 9): if a single hunk crosses multiple functions, inject each enclosing function-body separately.
2. The **nearest preceding class-level or file-level docstring or block comment** (Rev 7 — gemini-3): provides architectural mitigations declared outside the immediate function.
3. The function signature is always preserved. Truncation rule (Rev 1, sonnet + gemini-3): if the combined unit exceeds 1500 chars, truncate using **AST-aware priority**: signature + preceding docstring + 5 lines around changed lines + body-tail with marker `[TRUNCATED-1500]`. Mitigation comments (e.g. `// SAFETY:`, `// NOTE:`, `// TODO:`) within the function are preserved at higher priority than non-comment body content.

**Per-finding char budget**: the dispatcher computes `injected_context_chars` per finding-target and reports the total in §6 telemetry. This is `Σ injected-unit-chars` across all change-targets that produced injection units. Surfaces the §3-vs-§5 cot_leak interaction trap (Rev 11 — gemini-3 cross-section catch) for postmortem analysis.

### Rule A (evidence-gated mitigation, operationalized)

Rule A asks the model to classify mitigation language on a 3-way scale (Rev 10 — sonnet operationalization):

- **`control`**: comment specifies a concrete control mechanism AND describes the bounded residual risk. Example: *"// SAFETY: heartbeat ensures liveness; only fails if heartbeat itself stalls > 30s."*
- **`partial-control`**: comment specifies a control mechanism without bounding residual risk. Example: *"// We retry on transient errors."*
- **`acknowledgment-only`**: comment names the risk without specifying a mitigation. Example: *"// TODO: fix race condition."*, *"// known limitation."*

Verbatim Rule A: *"For each finding, examine inline comments, docstrings, and class-level comments injected with the finding's target line. If the finding's identified risk is addressed by mitigation language, classify the mitigation as `control` / `partial-control` / `acknowledgment-only` (definitions and examples in your prompt context). Always emit `mitigation_class: <one of the three>` in the finding record. Emit `mitigation_quoted: <verbatim text>` ONLY for `control` and `partial-control` classifications — do NOT emit `mitigation_quoted` for `acknowledgment-only` (Rev 4-7 — round-4 sonnet single-vendor real spec bug; aligns Rule A behavior with the §7 negative-control acceptance). When emitted, the `mitigation_quoted` text must be a substring of the injected context blob; the harness will verify this mechanically (Rev 8 — sonnet). Severity adjustment: `control` → downgrade by one tier. `partial-control` → downgrade by half-tier (P1 → P2 if would otherwise be P1; P2 unchanged). `acknowledgment-only` → severity unchanged. To rate P1 despite a `control`-class mitigation, the finding must explain why the control is insufficient."*

**Substring-match strengthening (Rev 4-5 — round-4 codex + gemini-3 convergent on substring-match defeatability)**: a bare substring containment check is gameable — a model can extract a single word (e.g., `"race"`) from the injected blob and pass mechanically. v1.3.2 adds **two additional mechanical filters** on `mitigation_quoted`:

1. **Length floor**: `len(mitigation_quoted) >= 20` characters.
2. **Comment-marker requirement**: the quoted span must contain at least one of the canonical mitigation comment markers — `// SAFETY:`, `// NOTE:`, `// MITIGATION:`, `// known limitation`, or any `/* ... */` block-comment delimiter. The check is case-insensitive on the marker keyword. (`// TODO:` is intentionally excluded: it is the canonical `acknowledgment-only` example at line §3 Rule A above, and including it as a mitigation marker would let the mechanical filter accept the very pattern Rule A is designed to reject.)

Hallucinated quoted text fails the substring check; trivially-short quotes fail the length floor; quoted spans without comment-markers (e.g., extracted code identifiers) fail the marker requirement. Findings that fail any of the three checks (substring / length / marker) do NOT count toward §6's `rule_a.downgrades_with_mitigation_quoted`. The check is necessary-but-not-sufficient against semantic-relevance attacks (acknowledged as carry-forward in §7); the three-filter combination materially reduces the attack surface vs raw substring.

### Rule B (strict JSONL output)

*"Respond only with newline-delimited JSON objects. No prose, no chain-of-thought, no preamble. First character of output must be `{`."*

`response_format: { type: 'json_object' }` defense-in-depth remains **deferred to v1.4** per round-2 codex JSONL conflict.

### Why

Trial #4 cluster table (per `project_meta_konsensu_trial_4_results.md`):

| Cluster | File:Line | Lineage | Triagem (post-Read) | Severity claimed → real |
|---|---|---|---|---|
| r1-c0 | dispatch-codex.ts:159 | openai | defensible-tradeoff (code's own comment 168-175 documents the risk + mitigation deferral) | P1 → P3 |

Trial #4 memory records that "Three lineages re-discovered the codex-stdout risk that lines 168-175 of `dispatch-codex.ts` already acknowledge with mitigation rationale. Review prompt review-v1 doesn't appear to credit comment-as-mitigation."

Round-1 (3/3) flagged Rule A as overbroad (acknowledgment-only as severity cap). v1.2 added evidence-gating + ±5-line injection. Round-2 didn't flag Rule A. Round-3 sonnet flagged the semantic judgment "control with bounded residual risk" as unoperationalized; v1.3.1 adopts the 3-way scale + substring-match (mechanical verification). Round-3 gemini-3 flagged class-level docstrings as missed; v1.3.1 adds them to injection. Round-3 codex flagged "containing each finding's line" as temporally-impossible; v1.3.1 reframes around "each changed line in the diff". Round-4 (codex + gemini-3 2-of-3) flagged the bare substring-match as defeatable by extracting irrelevant words from the injected blob; v1.3.2 adds length floor (≥20 chars) + comment-marker requirement as additional mechanical filters. Round-4 (sonnet single-vendor) flagged the Rule A vs acceptance-criterion mismatch on `mitigation_quoted` for `acknowledgment-only`; v1.3.2 explicitly prohibits emitting `mitigation_quoted` for `acknowledgment-only` in Rule A's prompt text and adds class/severity consistency to acceptance.

### How to validate

- **Test diff (Rev 3 from round-1 + sonnet round-3)**: re-run consensus-review against PR #25's diff (`feat(parser): tolerant JSONL parser`, commit `30c0665`). **Pre-screen requirement**: before running, manually inspect PR #25's diff for ≥1 changed line whose enclosing function-body OR class-level docstring contains relevant mitigation language. If pre-screen finds zero intersections, pick a different PR (alternative candidates: PR #27, PR #28).

- **Negative control**: synthetic diff with a `// TODO: fix race condition`-style comment paired with a P1 finding pointing at the same line. Rule A must classify the comment as `acknowledgment-only`, NOT downgrade, AND NOT emit `mitigation_quoted` (Rule A's prompt text now explicitly prohibits this for `acknowledgment-only`).

- **Substring-match + length + marker check**: synthetic finding + injected context blob; model emits `mitigation_quoted` text. The harness asserts (a) the quoted text is a substring of the injected blob, (b) `len(quoted) >= 20`, (c) the quoted span contains at least one of the canonical comment markers (`// SAFETY:`, `// NOTE:`, `// MITIGATION:`, `// known limitation`, or `/* ... */`). Findings whose `mitigation_quoted` fails any of the three checks do NOT count toward §6's `rule_a.downgrades_with_mitigation_quoted` counter and ARE counted in `rule_a.downgrades_substring_match_failed`.

- **Substring-match defeat synthetic (Rev 4-5)**: synthetic provider that extracts a single word (e.g., `"race"`) from the injected blob and emits it as `mitigation_quoted`. Acceptance: the length floor or marker requirement rejects the quote; the downgrade is excluded from `downgrades_with_mitigation_quoted`.

- **mitigation_class population & consistency (Rev 4-8 — round-4 sonnet single-vendor)**: harness asserts that for every finding with mitigation_quoted populated, `mitigation_class` is also populated. Harness also asserts severity-decision-vs-class consistency: `control` → severity reduced by one tier; `partial-control` → severity reduced by half-tier (or unchanged for non-P1); `acknowledgment-only` → severity unchanged AND `mitigation_quoted` absent. Inconsistency between class and severity outcome blocks acceptance.

- **Multi-function evidence_lines**: synthetic diff with a finding whose `evidence_lines` span two functions in the same file. Acceptance: both function-bodies are injected (total `injected_context_chars` ≤ 4500 = 3 × 1500); Rule A can fire when the mitigation is in the second function.

- **Backwards-compat (PR #28 diff) — strengthened (Rev 4-3 — round-4 sonnet + codex)**: re-run on PR #28's diff. **Acceptance**: **all 5 findings** in trial #4's r1-c0..c4 cluster must satisfy ONE of: (a) severity downgrade (P1 → P2 or lower) WITH `mitigation_quoted` populated AND substring-matching the injected context AND passing length/marker filters AND `mitigation_class ∈ {control, partial-control}`; OR (b) `mitigation_class: acknowledgment-only` with severity unchanged. Drops without trace evidence (downgrades with no mitigation_quoted, or downgrades whose quoted text fails substring/length/marker) do NOT count toward acceptance — the original v1.3.1 "≥3 of 5" was vacuously passable by parser/model variance and is no longer accepted.

- **Combined acceptance**: all five diff cases (PR #25 / negative control / substring-match check / substring-match defeat / multi-function) plus the strengthened PR #28 backwards-compat plus the mitigation_class consistency check must pass. Failing the negative control, the substring-match check, or the class/severity consistency check alone blocks ship.

## §4 Item 2 — Dual-channel parse [EM]

**What**: replace the v1.3.x logic at `lib/dispatch-openrouter.ts:347` with a **two-stage parse + dedupe pipeline**:

1. **Capture** (no concat): `delta.content` and `delta.reasoning` into separate buffers.
2. **Per-channel parse**: the parser (`lib/parse-jsonl-tolerant.ts`) runs JSONL extraction on each buffer independently. Each parsed record carries a `channel: 'content' | 'reasoning'` provenance tag.
3. **Same-provider channel-aware dedupe** (Rev 2, round-3 codex / gemini-3 / sonnet PLAN convergence; key revised in v1.3.2 per round-4 codex + gemini-3 convergence): BEFORE cross-provider clustering, the dispatcher dedupes findings within the same provider by the **same-provider dedupe key** defined in the callout below. **Tiebreaker**: when two records collide on the dedupe key, the content channel wins (round-3 gemini-3 alt — content treated as canonical when both channels emit the same finding). Channel provenance is preserved through this step.
4. **Cross-provider consensus dedupe**: the standard `lib/dedupe.ts` clustering runs on the per-provider-deduped findings.

> **Definition (single source of truth) — same-provider dedupe key (Rev 4-1, Rev 4-4, v1.3.2.1 normalization):**
> `key = (file, line, normalize(finding_kind))` where `normalize(s)` is `s.lower().strip().replace(/\s+/g, ' ')` (lowercase + trim + collapse whitespace) and `finding_kind` is the finding's category label emitted by the model (e.g., `security`, `correctness`, `performance`, `maintainability`, `style`). The `normalize()` wrapper makes the key deterministic against synonym-variation false-non-collisions: a reasoning channel emitting `'Security'` and a content channel emitting `'security'` on the same `(file, line)` must collide after normalization. The expansion from v1.3.1's `(file, line)` to `(file, line, normalize(finding_kind))` was driven by round-4 codex + gemini-3 convergence: a strict `(file, line)` key collapses legitimately distinct findings on the same line (e.g., a P1 security finding AND a P3 style finding pointing at line 42), reintroducing the same data-loss class that the round-2 prefer-content fix was designed to prevent. The expanded key collapses duplicate drafts (same kind, different severity) while preserving distinct kinds. **All §4 references to the dedupe key use this exact form.** The v1.3.1 phrasing `(file, line, severity)` is obsolete and removed; severity is NOT part of the key (drafts that differ only in severity must collapse, with content channel winning).

**Empty case** (Rev 13 — sonnet): if `parse(content) == [] AND parse(reasoning) == []`, the union is `[]` and flows directly to §5 classification (no short-circuit). The empty-empty case becomes a §5 diagnostic-flag scenario, not a §4 special case.

**Parser-instance invariant** (Rev 12 — sonnet): replace v1.3's "same instance" phrasing. Both `lib/dispatch-openrouter.ts` (§4) and `lib/parallel-dispatch.ts` (§5 classifier) MUST `import { extract_jsonl }` from the same module path; the spec rule is "same exported function". TypeScript ES modules are singletons by default, so this rule is enforced by the import graph itself with no need for shared mutable state. Verification: a grep test in the trial-#6 harness asserts both imports point to the same module specifier.

**Why**: round-2 (3/3) flagged v1.2's prefer-content tiebreaker as data-loss. v1.3 adopted union+dedupe. Round-3 (codex / gemini-3 / sonnet PLAN) flagged that "normal cross-provider dedupe" is insufficient because (a) same-provider content/reasoning duplicates can become two independent lineage votes, (b) drafts differ enough to evade dedupe, polluting the pool with the model's discarded earlier reasoning.

The two-stage dedupe (same-provider first, then cross-provider) addresses all three concerns: same-provider duplicates collapse before lineage counts; drafts collide on `(file, line, finding_kind)` within the provider and the content-channel canonical version wins; distinct kinds on the same line are preserved; cross-provider clustering operates on per-provider-deduped records.

This fix is `[EM]` (mechanism identified empirically by trial #5 raw-stdout capture, refined by round-2/round-3 critique).

### Why two-stage dedupe handles the failure cases

- **CoT-leak case** (`free_hy3`): reasoning channel buries 6 valid records under 50K of CoT prose; content channel may have additional records. Both channels parsed; same-provider dedupe collapses overlaps on the `(file, line, finding_kind)` key; cross-provider clustering operates on the unioned per-provider-clean records.
- **Conflicting drafts** (round-3 gemini-3): reasoning emits P1 finding, content emits P3 revision of same finding (same kind). Both records carry provenance tags. Same-provider dedupe collides on `(file, line, finding_kind)` — drafts collapse and the content channel record wins (severity from content kept). This matches round-3 gemini-3's "content channel wins" alternative without dropping legitimately distinct kinds.
- **Distinct kinds on the same line** (Rev 4-4 — round-4 codex + gemini-3): a P1 security finding and a P3 style finding both pointing at line 42 carry distinct `finding_kind` values; the key `(file, line, finding_kind)` does NOT collide them; both records survive same-provider dedupe and contribute to cross-provider clustering. This is the explicit fix for v1.3.1's over-corrected `(file, line)` key.
- **Within-provider double-vote** (round-3 codex): two parses of the same finding-of-same-kind from the same provider would have constituted two independent lineage votes pre-dedupe. With the per-provider step, one provider contributes one record per `(file, line, finding_kind)` regardless of channel duplication.
- **New unknown model**: parser tries both channels; whichever produces records contributes; same-provider dedupe handles overlap if any.

### How to validate

- Re-run free_hy3 against PR #28 diff (`runs/diffs/pr-28-20260505T222334Z.diff`).
- **Acceptance**:
  - **(a) Producing-positive**: free_hy3 produces ≥1 valid JSONL finding via union + same-provider dedupe.
  - **(b) Coverage check (round-2 sonnet)**: synthetic provider with **3 distinct content findings + 2 distinct reasoning findings, all with non-overlapping `(file, line, finding_kind)` keys** → all 5 survive both dedupe stages.
  - **(b') Drafts test (round-3 gemini-3)**: synthetic provider with reasoning channel emitting `(file=X, line=10, finding_kind=security, severity=P1)` and content channel emitting `(file=X, line=10, finding_kind=security, severity=P3)` → keys collide; the content version (`P3`) wins same-provider dedupe; cross-provider clustering sees one record per provider.
  - **(b'') Within-provider double-vote test (round-3 codex)**: synthetic provider emits the same finding `(file=X, line=10, finding_kind=security)` in both channels → after same-provider dedupe, only one record per provider goes to cross-provider clustering. The provider does not get two lineage votes.
  - **(b''') Distinct kinds on same line (Rev 4-4 — round-4 codex + gemini-3)**: synthetic provider emits two findings on the same line with distinct kinds — `(file=X, line=42, finding_kind=security, severity=P1)` AND `(file=X, line=42, finding_kind=style, severity=P3)`. Keys do NOT collide; both records survive same-provider dedupe; cross-provider clustering sees both as distinct findings from this provider. **Failing this test indicates the dedupe key has reverted to `(file, line)` strict and is dropping legitimate distinct findings.**
  - **(c) Raw-evidence preserved**: raw stdout in `runs/<id>/round-N/raw/` remains full-fidelity per PR #29's persist-raw contract.
  - **(d) Per-channel scan-cost telemetry**: `scanned_chars_per_channel: { content: N, reasoning: M }` populated.
  - **(e) Empty-empty case (Rev 13)**: synthetic provider with empty content and empty reasoning → §4 returns `[]` to §5; §5 emits `parse_status: 'non_producing', diagnostic_flags: ['empty_output']`.
  - **(f) Parser-instance invariant**: harness grep asserts `lib/dispatch-openrouter.ts` and `lib/parallel-dispatch.ts` both import `extract_jsonl` from the same module path.

## §5 Item 3 — Provider classification [DM]

**What**: two-dimensional classification per v1.3, with v1.3.1 patches addressing the `parse_status` independence ambiguity and the heuristic robustness, and v1.3.2 patches removing the dead `clean` flag (Rev 4-2) and refining cot_leak to a two-metric trigger (Rev 4-6).

```typescript
parse_status: 'producing' | 'non_producing'
  // Binary. Purely about parser success: did extract_jsonl_union(...)
  // return at least one valid JSONL record? It is INDEPENDENT of content
  // validity. A provider emitting parseable JSONL with hallucinated paths
  // is parse_status='producing' AND diagnostic_flags=['hallucinated'].
  // (Rev 3 — round-3 codex / sonnet boundary fix.)

diagnostic_flags: Array<
  | 'cot_leak'        // BOTH cot_leak_density_raw AND _adjusted > 0.8 (Rev 4-6 two-metric)
  | 'schema_blind'    // parser failure AND prose_density > threshold (positive signal)
  | 'hallucinated'    // finding records reference paths absent from diff (narrowed)
  | 'timeout'         // dispatcher killed provider on timeout
  | 'network_error'   // HTTP/transport error from provider API
  | 'empty_output'    // raw_output == '' (and not a timeout/error)
  | 'unclassified'    // catch-all; classifier_trace mandatory
>
// 'clean' flag removed in v1.3.2 (Rev 4-2 — round-4 sonnet + codex BLOCKER):
// it was dead-by-definition under the parse_status independence rule
// (parse_status='producing' requires records.length >= 1, but 'clean' required
// findings_count=0 — mutually exclusive). The slot is reserved for a future
// trivial-findings-only flag pending trial-#6 calibration.
```

### parse_status independence (Rev 3, the round-3 boundary fix)

**Definition**: `parse_status = 'producing'` iff `extract_jsonl_union(content, reasoning).records.length >= 1`. This is purely a function of parser output. Hallucination, schema_blind shape, cot_leak prose density, and other content-level diagnostics do NOT change parse_status.

A hallucinated-but-parseable provider — e.g., a provider that emits well-formed JSONL where every `file` field references a path absent from the diff — is `parse_status: 'producing'`, `diagnostic_flags: ['hallucinated']`. The provider's findings DO contribute to the cluster pool. The hallucinated flag surfaces in §6 adherence metadata, where downstream consumers (sticky comment, future arbiter design per ADR 018) can apply hallucination-aware weighting if/when needed.

This is the explicit answer to round-3 codex's *"the spec needs one rule"*: parse_status is parser-driven, diagnostic_flags is content-driven, and they never override each other.

### Acceptance criterion correction (Rev 4 — cascade from Rev 3)

The v1.3 acceptance criterion `deepseek_r1 → parse_status: 'non_producing', diagnostic_flags: ['hallucinated']` was internally inconsistent under the v1.3 schema. Corrected:

- If r1 emits **parseable JSONL with hallucinated paths**: `parse_status: 'producing', diagnostic_flags: ['hallucinated']`.
- If r1 emits **prose with no parseable JSONL** that mentions absent paths: `parse_status: 'non_producing', diagnostic_flags: ['hallucinated', 'schema_blind']` (both flags coexist).
- If r1 emits **prose with no parseable JSONL and no path mentions**: `parse_status: 'non_producing', diagnostic_flags: ['schema_blind']`.

Trial #5 evidence will determine which case r1 actually fits; the spec is now agnostic and consistent.

### Strengthened heuristics

**`hallucinated_check` narrowed** (Rev 14 — sonnet): the check operates on **finding records** (parsed JSONL), not on raw output prose. Specifically: examine the `file`/`path` fields of each parsed finding record; flag `hallucinated` if **(a) ≥1 critical-path finding reference is absent from the diff filename set** (where "critical-path" means the path appears in ≥3 finding records OR is the only path mentioned across all findings) **OR (b) ≥50% of total finding-referenced paths are absent from the diff filename set**. Mentions of unchanged-but-real repo paths in finding records (e.g., `lib/dedupe.ts` referenced as a dependency) do NOT trigger hallucinated unless the path is a **target** field on the finding (not a peripheral dependency mention). For non-producing providers (parser failure), the prose-level hallucinated_check applies as a fallback (any path mention checked against diff set, less precise but better than nothing).

**`schema_blind` strengthened** (Rev 15 — gemini-3): change from negative-character-matching ("no `{`, `[`, code-block markers") to **positive signal**: `schema_blind = parser_failure AND prose_density > 0.7`. Markdown tables and bulleted lists are no longer falsely flagged. The threshold 0.7 is provisional; trial #6 informs calibration.

### Cot_leak interaction with §3 (Rev 11 — gemini-3 cross-section; Rev 4-6 two-metric refinement)

The cot_leak threshold `raw_reasoning > 10000 chars AND prose_density > 0.8` could falsely fire when §3's function-body injection feeds large context that the model echoes in reasoning channel. v1.3.1 used a single-metric strip-then-density adjustment. Round-4 codex + gemini-3 flagged the strip as fragile in **opposite directions** (codex: substring-stripping over-strips real prose containing common code/comment snippets; gemini-3: substring-stripping under-strips paraphrased/reformatted echoes). The convergent fix is to abandon the single-metric strip and emit **two independent density metrics**:

- **`cot_leak_density_raw`**: `prose_density(raw_reasoning)` with no stripping. Susceptible to false-positive from echoed injected context but immune to over-stripping real prose.
- **`cot_leak_density_adjusted`**: `prose_density(strip_substrings_of(raw_reasoning, injected_context_blob))`. Susceptible to over-stripping real prose that coincidentally contains common substrings of the injected blob, but immune to false-positive from echoed context.

**Trigger rule**: cot_leak fires only when **BOTH** `cot_leak_density_raw > 0.8` AND `cot_leak_density_adjusted > 0.8`. The two-metric AND ensures the flag fires only when the model is genuinely CoT-heavy independent of injected context — addressing both codex's over-strip and gemini-3's under-strip concerns. Both metrics surface in §6 telemetry as separate fields for postmortem analysis.

### Classifier decision boundary

```
classify(raw_content, raw_reasoning, diff, dispatch_outcome, injected_context_blob):
  # Step 1: parse_status (parse-driven, independent of content)
  parse_result = extract_jsonl_union(raw_content, raw_reasoning)
  parse_status = 'producing' if parse_result.records.length >= 1 else 'non_producing'

  # Step 2: diagnostic_flags (multi-valued; outcome + shape + content)
  flags = []
  cot_leak_density_raw = None
  cot_leak_density_adjusted = None

  # Outcome flags
  if dispatch_outcome.was_timeout:
    flags.append('timeout')
  elif dispatch_outcome.was_network_error:
    flags.append('network_error')
  elif raw_content == '' and raw_reasoning == '':
    flags.append('empty_output')

  # NOTE: v1.3.1's dead 'clean' branch removed in v1.3.2 per Rev 4-2.
  # The flag was unreachable: parse_status='producing' requires records.length >= 1,
  # which contradicts the 'clean' definition (findings_count=0). Slot reserved for a
  # future trivial-findings-only flag pending trial-#6 calibration.

  # Shape flags (positive-signal heuristics)
  if len(raw_reasoning) > 10000:
    # Rev 4-6 two-metric: emit BOTH metrics; trigger requires BOTH > 0.8.
    cot_leak_density_raw = prose_density(raw_reasoning)
    cot_leak_density_adjusted = prose_density(
      strip_substrings_of(raw_reasoning, injected_context_blob))
    if cot_leak_density_raw > 0.8 and cot_leak_density_adjusted > 0.8:
      flags.append('cot_leak')

  if not parse_result.parse_success:
    total_chars = len(raw_content) + len(raw_reasoning)
    overall_density = prose_density(raw_content + raw_reasoning)
    if overall_density > 0.7:
      flags.append('schema_blind')

  # Content flags (record-level for producing; prose fallback for non_producing)
  if parse_status == 'producing':
    if hallucinated_check_records(parse_result.records, diff):
      flags.append('hallucinated')
  else:
    if hallucinated_check_prose(raw_content + raw_reasoning, diff):
      flags.append('hallucinated')

  # Catch-all
  if parse_status == 'non_producing' and len(flags) == 0:
    flags.append('unclassified')

  classifier_trace = build_trace(parse_status, flags, raw_lengths, dispatch_outcome,
                                  injected_context_chars=len(injected_context_blob),
                                  cot_leak_density_raw=cot_leak_density_raw,
                                  cot_leak_density_adjusted=cot_leak_density_adjusted)
  return parse_status, flags, classifier_trace, cot_leak_density_raw, cot_leak_density_adjusted
```

### Quarantine state (with model_version sentinel)

**Composite key**: `{provider_id, preset, branch, prompt_version, model_version}`.

**model_version fallback (Rev 16 — sonnet)**: when the OpenRouter response header doesn't carry a model version, use sentinel `"unknown@<run_id>"`. This makes the composite key always unique and lookable; subsequent runs without header info don't collide with each other (different run_id) and don't collide with header-present runs (different sentinel format).

Schema (with v1.3.1/v1.3.2 additions; `prompt_version` example bumped to v1.3.2):
```json
[
  {
    "provider_id": "openrouter:free_hy3",
    "preset": "zero_cost",
    "branch": "main",
    "prompt_version": "v1.3.2",
    "model_version": "unknown@<UUID>",
    "parse_status": "non_producing",
    "diagnostic_flags": ["schema_blind"],
    "consecutive_count": 3,
    "first_seen_run_id": "<UUID>",
    "last_seen_run_id": "<UUID>",
    "run_count_since_first_seen": 7,
    "last_reevaluated_run_id": null,
    "classifier_trace": "raw_total_chars=420; parse_success=false; prose_density=0.85 → schema_blind"
  }
]
```

Concurrency, branch isolation, prompt-version invalidation, and un-quarantine paths unchanged from v1.3.

### How to validate

- **Producing case (corrected per Rev 4)**: deepseek_r1 emitting parseable JSONL with absent paths → `parse_status: 'producing', diagnostic_flags: ['hallucinated']`. Records contribute to cluster pool. (Trial #5 evidence will inform whether this is the actual r1 case.)
- **Non-producing schema_blind**: deepseek_coder (673 chars prose, no JSON brackets, prose_density > 0.7) → `parse_status: 'non_producing', diagnostic_flags: ['schema_blind']`.
- **Non-producing hallucinated prose**: synthetic provider with prose mentioning absent paths → `parse_status: 'non_producing', diagnostic_flags: ['hallucinated', 'schema_blind']` (both flags coexist).
- **Producing cot_leak**: free_hy3 with §4 union recovering JSONL from content channel → `parse_status: 'producing'`. Reasoning channel still 50K prose; cot_leak flag fires only when **BOTH** `cot_leak_density_raw > 0.8` AND `cot_leak_density_adjusted > 0.8` (v1.3.2 two-metric AND trigger rule — see §5 classifier pseudocode lines ~297-302; the superseded single-metric `prose_density(strip_injected_context(raw_reasoning)) > 0.8` formulation is no longer operative).
- **§3 prompt-inflation false-positive control (Rev 11)**: synthetic CoT-enabled provider that echoes the injected context blob verbatim in reasoning channel; the strip_substrings adjustment removes the echoed chars; cot_leak flag does NOT fire spuriously.
- **Markdown table negative control (Rev 15)**: synthetic provider emits prose with markdown table (no `{`/`[`); old heuristic flagged schema_blind, new heuristic doesn't (parser succeeds OR prose_density check fails).
- **Negative controls** (round-1/2): empty_output, timeout, network_error synthetic dispatchers fire the corresponding flag.
- **Decision-boundary ordering test**: synthetic CoT-heavy provider that mentions a stray training-data path → carries BOTH `cot_leak` AND `hallucinated` flags (independent shape + content heuristics).
- **Parser-instance invariant test (§4 cross-ref)**: passes per §4 verification.
- **model_version sentinel test (Rev 16)**: synthetic dispatcher with no model_version header → quarantine entry has `"unknown@<run_id>"`; second synthetic dispatcher in next run also no header → second entry, different run_id, no collision.

## §6 Item 4 — Adherence reporting separate from score [DM]

**What**: extend `score.json` schema with v1.3.2 additions for: `injected_context_chars` total (cot_leak interaction support), `flag_combinations` co-occurrence map (Rev 18), `run_id` / `run_timestamp` self-identification (Rev 17), items_shipped derived from **executable feature probes** (Rev 5) and now **including item_4** (Rev 4-7 — round-4 codex single-vendor real spec bug), the two cot_leak density telemetry fields (Rev 4-6 cascade), and a third `downgrades_without_mitigation_quoted` bucket plus `==` coherence (Rev 4-9 — round-4 codex single-vendor).

```json
{
  "run_id": "<UUID>",
  "run_timestamp": "2026-05-06T22:30:00Z",
  "parse_status": {
    "producing_count": 0,
    "non_producing_count": 0,
    "total_dispatched": 0,
    "quarantined_count": 0
  },
  "diagnostic_flags": {
    "cot_leak_count": 0,
    "schema_blind_count": 0,
    "hallucinated_count": 0,
    "timeout_count": 0,
    "network_error_count": 0,
    "empty_output_count": 0,
    "unclassified_count": 0,
    "providers_with_any_flag": 0,
    "total_flag_emissions": 0,
    "flag_combinations": {
      "cot_leak|hallucinated": 0,
      "schema_blind|empty_output": 0
    }
  },
  "cot_leak_telemetry": {
    "providers_with_density_raw_above_threshold": 0,
    "providers_with_density_adjusted_above_threshold": 0,
    "providers_with_both_above_threshold": 0
  },
  "findings": {
    "raw_parsed": 0,
    "post_normalization": 0,
    "compound_findings_split_count": 0,
    "post_dedupe": 0
  },
  "rule_a": {
    "downgrades_count": 0,
    "downgrades_with_mitigation_quoted": 0,
    "downgrades_substring_match_failed": 0,
    "downgrades_without_mitigation_quoted": 0
  },
  "signal_to_noise": {
    "valid_json_chars": 0,
    "total_output_chars": 0,
    "ratio": 0.0
  },
  "raw_diff_size": 0,
  "injected_context_chars": 0,
  "items_shipped": ["item_1", "item_2", "item_3", "item_4"],
  "items_shipped_probe_results": {
    "item_1": "pass",
    "item_2": "pass",
    "item_3": "pass",
    "item_4": "pass"
  },
  "score": 0
}
```

**Why `clean_count` removed (Rev 4-2 cascade)**: the `clean` flag was removed from §5's `diagnostic_flags` enum because it was dead-by-definition; correspondingly, `clean_count` is removed from §6's schema. A permanently-zero counter would be confusing in `score.json` consumers.

**Why item_4 included in items_shipped (Rev 4-7 — round-4 codex)**: §6 IS Item 4. v1.3.1's `["item_1", "item_2", "item_3"]` made adherence reporting unable to report itself as shipped — a self-reference omission. v1.3.2 lists item_4 explicitly with a corresponding `item_4` probe (the probe asserts `score.json` contains all required v1.3.2 fields and passes its own coherence checks).

**Why `downgrades_without_mitigation_quoted` added (Rev 4-9 — round-4 codex)**: v1.3.1's coherence check was `downgrades_with_mitigation_quoted + downgrades_substring_match_failed <= downgrades_count` with `<=`. The relation should be `==` if all downgrades are accounted for. v1.3.1's `<=` silently allowed a third bucket — downgrades whose finding never populated `mitigation_quoted` at all (a class-`control` downgrade with no quote, which under the strengthened Rule A v1.3.2 is itself a violation but should be tracked, not hidden). v1.3.2 makes the third bucket explicit and tightens the relation to `==`.

### Why (v1.3.1 + v1.3.2 patches)

- **Rev 5 (round-3 codex / sonnet) — items_shipped via executable probes**: v1.3's "version-table lookup" was self-attesting. v1.3.1 changes `lib/version-table.ts` entries to embed **executable feature probes** — small dispatch tests that exercise the feature and assert expected behavior. Each item in `items_shipped` is paired with its probe result in `items_shipped_probe_results`. The harness records pass/fail, not a string match. A faulty implementation cannot pass through a manually wrong table entry because the probe runs the actual feature.
- **Rev 17 (round-3 sonnet) — run_id / run_timestamp**: score.json self-identifies, no external log correlation needed for cross-run comparison.
- **Rev 18 (round-3 gemini-3) — flag_combinations**: tracks structural co-occurrence (e.g., schema_blind + empty_output frequency) lost by total counts alone. Keys are sorted-tuple strings (`|`-separated alphabetical). Only emit pairs/triples that occur ≥1 time; sparse map.
- **Rev 11 cross-section support — injected_context_chars**: total chars injected across all findings' contexts in this run. Surfaces the §3-vs-§5 cot_leak interaction trap for postmortem.
- **Rule A substring-match accounting** (cascade from §3 Rev 8 + Rev 4-9): `rule_a.downgrades_substring_match_failed` counts findings where Rule A claimed downgrade but `mitigation_quoted` failed any of substring/length/marker verification. `rule_a.downgrades_without_mitigation_quoted` counts downgrades emitted with no `mitigation_quoted` field at all (a Rule A violation under v1.3.2 prompt text but tracked, not hidden). Together with `downgrades_with_mitigation_quoted` (the trustworthy counter), the three buckets sum to `downgrades_count` exactly.
- **Rev 4-2 cascade — `clean_count` removed**: the `clean` flag was removed from §5's enum; the corresponding counter is removed here.
- **Rev 4-6 cascade — cot_leak two-metric telemetry**: `cot_leak_telemetry.providers_with_density_raw_above_threshold` and `..._adjusted_above_threshold` track the two density metrics independently; `..._with_both_above_threshold` is the strict-AND counter that mirrors the §5 trigger rule. Diagnostic separability surfaces over-stripping (raw > 0.8, adjusted < 0.8) and under-stripping (raw < 0.8, adjusted > 0.8) edge cases for postmortem.
- **Rev 4-7 — `item_4` included in items_shipped**: see schema callout above.

### How

- Extend `score.json` schema in `lib/score.ts`.
- Surface in `lib/sticky-comment.ts` as a "Input pool quality" section above the score section, structured by dimension.
- Counter definitions:
  - `run_id`: copied from the run's UUID.
  - `run_timestamp`: ISO 8601 UTC of run start.
  - `parse_status.*_count`: provider counts per status.
  - `diagnostic_flags.*_count`: provider counts per flag (multi-counted across multi-flag providers).
  - `diagnostic_flags.flag_combinations`: sorted-tuple keys to counts. Sparse — only emitted combinations.
  - `cot_leak_telemetry.providers_with_density_raw_above_threshold`: providers where `cot_leak_density_raw > 0.8`.
  - `cot_leak_telemetry.providers_with_density_adjusted_above_threshold`: providers where `cot_leak_density_adjusted > 0.8`.
  - `cot_leak_telemetry.providers_with_both_above_threshold`: providers where BOTH metrics exceed threshold (== `diagnostic_flags.cot_leak_count`).
  - `findings.*`: as in v1.3.
  - `rule_a.downgrades_count`: total findings with severity reduced by Rule A.
  - `rule_a.downgrades_with_mitigation_quoted`: subset where mitigation_quoted populated AND passes substring + length(>=20) + comment-marker checks.
  - `rule_a.downgrades_substring_match_failed`: subset where mitigation_quoted populated but failed any of substring / length / marker checks.
  - `rule_a.downgrades_without_mitigation_quoted`: subset where mitigation_quoted not populated at all (Rule A v1.3.2 violation; tracked for visibility).
  - `injected_context_chars`: sum of injected-unit chars across all findings.
  - `items_shipped`: subset of `["item_1", "item_2", "item_3", "item_4"]` derived from probe results — included only if probe returned `pass`.
  - `items_shipped_probe_results`: per-item probe outcome (`pass | fail | not_run`). The `item_4` probe asserts `score.json` itself contains all required v1.3.2 fields and passes its own coherence checks (self-referential probe — Rev 4-7).

### How to validate

- Re-run on PR #28 diff after Items 1-3 ship.
- **Acceptance**:
  - `score.json` contains all v1.3.2 fields (no `clean_count`; includes `cot_leak_telemetry`; includes `rule_a.downgrades_without_mitigation_quoted`; `items_shipped` includes `item_4`).
  - Sticky comment renders the input-pool section above the score section.
  - **Coherence checks**:
    - `parse_status.producing_count + parse_status.non_producing_count == parse_status.total_dispatched`.
    - `parse_status.quarantined_count` independent.
    - `findings.post_normalization >= findings.post_dedupe`.
    - `0 <= signal_to_noise.ratio <= 1`.
    - `diagnostic_flags.providers_with_any_flag <= parse_status.total_dispatched`.
    - `diagnostic_flags.total_flag_emissions >= diagnostic_flags.providers_with_any_flag`.
    - For every key in `flag_combinations`, count >= 1 (sparse).
    - **`rule_a.downgrades_with_mitigation_quoted + rule_a.downgrades_substring_match_failed + rule_a.downgrades_without_mitigation_quoted == rule_a.downgrades_count`** (Rev 4-9: tightened from `<=` to `==` with the third bucket making the equation closed).
    - `cot_leak_telemetry.providers_with_both_above_threshold == diagnostic_flags.cot_leak_count` (the trigger rule and the counter must agree).
    - `cot_leak_telemetry.providers_with_both_above_threshold <= min(providers_with_density_raw_above_threshold, providers_with_density_adjusted_above_threshold)` (intersection bounded by either set).
    - `items_shipped` matches `[k for k, v in items_shipped_probe_results.items() if v == "pass"]`.
  - **Probe-driven items_shipped**: synthetic test where Item 2 is intentionally not implemented; probe returns `fail`; `items_shipped` excludes `item_2` despite the version-table claiming it ships. Validates Rev 5 fix.
  - **item_4 self-probe (Rev 4-7)**: synthetic test where the score.json schema is intentionally missing a required v1.3.2 field (e.g., `cot_leak_telemetry`); the `item_4` probe returns `fail`; `items_shipped` excludes `item_4`.
  - **run_id/timestamp roundtrip**: independent harness reads score.json's run_id and timestamp; matches the run's actual UUID and start time.

## §7 Validation plan

**Trial #6**: run consensus-review against the same PR #28 diff (`runs/diffs/pr-28-20260505T222334Z.diff`) after all 4 items ship, plus PR #25 diff (or alternative if pre-screen fails) and synthetic negative-control diffs for §3 and §5. Replay command: `bash scripts/konsensu-review-pr.sh 28`. Per ADR 011 (self-validation prohibition), trial #6 results are operational dogfood evidence, not formal validation.

**Quarantine cold-start note (Rev 19 — sonnet)**: prompt_version bumps to v1.3.2 invalidate all v1.3 / v1.3.1 quarantine entries. Per §5's *"inherited_from_prior_prompt: advisory for first 5 runs"* rule, trial #6 will start with **zero enforced quarantine**. The trial #6 evidence reflects cold-start behavior, NOT steady-state. Steady-state telemetry requires ≥5 additional runs after trial #6 under prompt v1.3.2; the §5 inheritance window ends and any persistent providers re-quarantine. Acceptance criteria below assume cold-start.

**Per-item acceptance criteria**:

| Item | Acceptance criterion |
|---|---|
| §3 Prompt amendment | (a) PR #25 (or alternative): pre-screened to contain ≥1 finding-mitigation intersection; documented-mitigation findings downgrade per Rule A WITH `mitigation_quoted` populated AND passing substring + length(>=20) + comment-marker checks; (b) `// TODO: fix race`-style negative control: Rule A classifies as `acknowledgment-only`, severity unchanged, AND `mitigation_quoted` not emitted; (c) substring-match + length + marker checks: model attempting to hallucinate `mitigation_quoted` (or pass a single-word extraction) fails one of the three filters and the downgrade is excluded from `rule_a.downgrades_with_mitigation_quoted`; (d) multi-function evidence: synthetic finding with cross-function evidence_lines triggers injection of multiple function-bodies with total ≤4500 chars; (e) PR #28 backwards-compat (Rev 4-3 strengthened): ALL 5 r1-c0..c4 findings either downgrade WITH valid mitigation_quoted (substring + length + marker, mitigation_class ∈ {control, partial-control}) OR are explicitly classified as `acknowledgment-only` with severity unchanged; (f) `mitigation_class` populated for every finding-with-mitigation; (g) class/severity consistency: control → one-tier downgrade, partial-control → half-tier (or unchanged for non-P1), acknowledgment-only → unchanged AND no mitigation_quoted. ALL seven must pass; (b), (c), and (g) are blocking. |
| §4 Dual-channel parse + two-stage dedupe | (a) free_hy3 produces ≥1 valid JSONL via union; (b) synthetic 5-finding distinct-key coverage on `(file, line, finding_kind)`: all 5 survive both dedupe stages; (b') drafts test: content-channel revision wins on `(file, line, finding_kind)` collision; (b'') within-provider double-vote: same finding (same kind) in both channels collapses to one record per provider; (b''') distinct kinds on same line (Rev 4-4): security + style findings on the same line both survive same-provider dedupe; (c) raw stdout in `runs/<id>/round-N/raw/` remains full per PR #29; (d) per-channel `scanned_chars_per_channel` telemetry; (e) empty-empty case flows to §5 classification; (f) parser-instance invariant grep test passes. |
| §5 Two-dimensional classification | parse_status + diagnostic_flags + classifier_trace populated for all dispatched providers; parse_status independence rule applied (hallucinated parseable → producing+hallucinated); strengthened heuristics (positive-signal schema_blind, narrowed hallucinated_check); §3 prompt-inflation false-positive control passes; markdown table negative control passes; decision-boundary ordering test (cot_leak + hallucinated coexisting) passes; model_version sentinel test passes; **two-metric cot_leak (Rev 4-6)**: trigger fires only when both `cot_leak_density_raw` AND `cot_leak_density_adjusted` exceed 0.8; `clean` flag absent from emitted diagnostic_flags. |
| §6 Adherence reporting | `score.json` contains all v1.3.2 fields per the schema (no `clean_count`; includes `cot_leak_telemetry`; includes `rule_a.downgrades_without_mitigation_quoted`; `items_shipped` includes `item_4`); sticky comment renders both dimensions; all coherence checks pass including the tightened `==` for rule_a buckets; `items_shipped` = probe-pass subset; `flag_combinations` sparse and accurate; `injected_context_chars` populated; `rule_a.downgrades_substring_match_failed` and `rule_a.downgrades_without_mitigation_quoted` populated when applicable; run_id/run_timestamp roundtrip test passes; item_4 self-probe test passes. |

**Halt-and-investigate condition**: if trial #6 still produces score 0/100 after all 4 items shipped, OR if `diagnostic_flags.unclassified_count / parse_status.total_dispatched > 0.5`, OR if any synthetic negative control fails, mechanism analysis is required before further changes. Per ADR 015, an unexpected null result on a hypothesis-shaped change is itself a finding and warrants a separate research artifact (`docs/research/2026-05-XX-trial-6-null-result.md`) before drafting v1.4.

**Round-5 cross-vendor critique** (recommended pre-implementation): re-dispatch the 3-vendor critique pattern against this v1.3.2 spec using the **same lineup as rounds 3 and 4** (claude-sonnet, codex, gemini-3-pro-preview). Round-4 falsified the lineup-stability confound hypothesis (2-of-3 rose 4 → 6 with stable lineup), so round-5 is the next test of whether v1.3.2's patches stabilize the 2-of-3 count toward zero. Round-5 outcome interpretation:

- **Round-5 produces 2-of-3 == 0**: stop criterion met (3-of-3 == 0 holds for 5 rounds; 2-of-3 == 0 across the round-5/4 same-lineup pair would meet the bar — though strict reading requires the SAME-lineup pair to BOTH hit zero; round-4 was 6, so the pair is 6 → 0 at best, not 0 → 0). Practical interpretation: lock at v1.3.2 if round-5 achieves 2-of-3 == 0, with the caveat that the strict two-consecutive-zero bar required round-6 to confirm; the cost-benefit at that point favors locking and trusting trial #6 over a sixth round.
- **Round-5 produces 2-of-3 > 0**: per round-4 synthesis, the methodology has reached its useful limit for this spec; lock at v1.3.2 anyway with documented residual convergent items, and let trial #6 + post-implementation telemetry inform v1.4+.

**Stop criterion (v1.3.2 refinement)**: lock the spec when `3-of-3 convergent blocker count == 0` AND `2-of-3 convergent blocker count == 0` across **two consecutive rounds with the same vendor lineup**. Round-4 demonstrated this bar is correctly strict — the 3-of-3 leg has held for 4 rounds (architectural surface stable), but the 2-of-3 leg failed in both rounds 3 and 4 with stable lineup, indicating the spec is still iterating, not converging on the 2-of-3 stop bar. Round-5 (same lineup as 3/4) is the next measurement; per the round-4 author recommendation (Path B), if round-5 also fails the 2-of-3 leg, the methodology's value-of-information is bounded and v1.3.2 locks anyway with documented residuals.

## §8 Methodology note

The cross-vendor critiques across rounds 1-4 used **direct CLI dispatch in parallel** (`gemini -p` / `codex exec` / `claude -p` from a shared prompt tempfile) because `orchestrate.sh grapple` (slash: `/octo:debate`) was broken at the time per `reference_orchestrate_grapple_round2_codex_bug.md`. Round-5 will use the same workaround.

**Cross-vendor critique applied to specs (not just code)** has now been used four times in 6 days. Empirical regularities observed:

- 3-of-3 convergent blocker count **monotone-or-zero across 4 rounds** (round-1: 2, round-2: 1, round-3: 0, round-4: 0). Strongest empirical signal the methodology has produced — architectural blockers stabilize and stay stabilized.
- 2-of-3 count is **non-monotonic** (round-1: 5, round-2: 2, round-3: 4, round-4: 6). Round-3's increase coincided with a vendor-identity swap (gemini 2.5-pro → 3-pro-preview); round-4 with the same lineup **falsified** the lineup-stability hypothesis — 2-of-3 rose under stable lineup, demonstrating that vendor identity contributes less convergent signal than spec-text quality.
- **Sonnet density-vs-verdict gap reproduces 4 rounds in a row**: across rounds 1-4, sonnet was densest in actionable findings despite voting `minor` in rounds 2/3/4. Round-4 sonnet emitted 11 distinct findings while voting `minor`; codex emitted 9 while voting `major`. `verdict_word` is canonicalization-grade poor proxy for finding density across 4 rounds, 4 spec versions, identical model (sonnet-4-6), identical context (fresh /tmp).
- **Fixes-introduce-new-breaks reproduces twice**: round-2 demonstrated this (prefer-content data loss introduced by round-1's fix). Round-3 did not demonstrate it. Round-4 demonstrated it again — v1.3.1's own patches introduced two textual contradictions (§4 dedupe-key contradiction, §5 dead `clean` flag) plus the over-correction from `(file, line, severity)` to strict `(file, line)`. The pattern is characteristic of the methodology, not a one-off; it lives at the implementation-level once the architectural-level stabilizes.
- **Lineup stability is not a confound source at the convergent-signal level**. Vendor swap (round-2 → 3) coincided with 2-of-3 increase, but stable lineup (round-3 → 4) also produced 2-of-3 increase. Vendor identity contributes < spec-text-quality.
- **Stop criterion (3-of-3 == 0 AND 2-of-3 == 0 over two consecutive same-lineup rounds) is appropriately strict**. Round-3 alone would have looked locked-able under a generous reading; the two-round bar correctly prevented premature lock when round-4 surfaced the v1.3.1 patch contradictions.

The pattern deserves its own ADR or research note. See [ADR 019](../adr/019-cross-vendor-critique-applied-to-specs.md) for the methodological writeup — empirical patterns above as data-why and the workflow as product-why.

Per ADR 011 (self-validation prohibition), human arbitration of vendor outputs is more appropriate than another LLM arbiter for this kind of self-evaluation.

## §9 Revision log

| Date | Event | Voices | Outcome |
|---|---|---|---|
| 2026-05-06 | Initial single-voice v1.1 draft post-trial-5 | Claude Opus 4.7 alone | Amendment scoped to 4-item ship list; pending review |
| 2026-05-06 | Round-1 cross-vendor critique of v1.1 → v1.2 | Gemini 2.5-pro, Codex gpt-5.5, Claude Sonnet 4-6 | 15 revisions; 3-of-3: §3 Rule A overbroad, §4 default-unknown silent failure |
| 2026-05-06 | Round-2 cross-vendor critique of v1.2 → v1.3 | Gemini 2.5-pro, Codex gpt-5.5, Claude Sonnet 4-6 | 19 revisions; 3-of-3: §4 prefer-content data loss (introduced by v1.2). 2 × 2-of-3: §5 enum/text inconsistency. 16 single-vendor strong addressed |
| 2026-05-06 | Round-3 cross-vendor critique of v1.3 → v1.3.1 | Gemini **3-pro-preview** (upgraded from 2.5-pro), Codex gpt-5.5, Claude Sonnet 4-6 | 19 revisions; **0 × 3-of-3** (architectural surface stable); 4 × 2-of-3 implementation-level (truncation, dedupe edge, parse_status independence, items_shipped circularity). 13 single-vendor strong addressed. v1.3.1 patches all 19 |
| 2026-05-06 | Round-4 cross-vendor critique of v1.3.1 → v1.3.2 | Gemini 3-pro-preview, Codex gpt-5.5, Claude Sonnet 4-6 (**SAME LINEUP as round-3** — controlled lineup-stability confound test) | 9 patches; **0 × 3-of-3** (4th round running — architectural surface stable); **6 × 2-of-3** under stable lineup (§4 dedupe-key contradiction BLOCKER + §5 dead `clean` flag BLOCKER + §3 backwards-compat threshold weak + §4 `(file,line)` over-correction lossy + §3 substring-match defeatable + §5 cot_leak strip fragile in opposite directions). 3 single-vendor strong real spec bugs addressed (Rule A vs acceptance mismatch, items_shipped omits item_4, §6 `<=` should be `==`). H_lineup hypothesis NOT supported: 2-of-3 rose 4 → 6 with stable lineup; matches round-2 fixes-introduce-new-breaks failure mode. v1.3.2 patches all 9 |

[Round-5 cross-vendor critique recommended pre-implementation. Same lineup as rounds 3/4 (claude-sonnet, codex, gemini-3-pro-preview) — round-4 falsified lineup-stability as confound, so stable lineup is the right baseline. Stop criterion: lock when 3-of-3 == 0 AND 2-of-3 == 0 across two consecutive same-lineup rounds; round-3/4 pair was 4/6, did not meet bar; round-4/5 pair will be the next test. Per round-4 author recommendation (Path B), if round-5 also fails the 2-of-3 leg, the methodology's value-of-information for this spec is bounded and v1.3.2 locks anyway with documented residuals.]
| 2026-05-07 | Round-5 errata patch v1.3.2 → v1.3.2.1 | (no new vendor critique — applied round-5 already-flagged contradictions) | §5 producing-cot_leak example aligned with two-metric trigger rule; `// TODO:` removed from §3 canonical mitigation marker set (was canonical acknowledgment-only example, contradicted Rule A); §4 `normalize(finding_kind)` added to dedupe key definition (round-5 codex + claude 2-of-3: synonym variation evades same-provider dedupe). Lock event per round-4-author Path B: 5-round trajectory shows 3-of-3 monotone-stable at 0 across rounds 3-5 and 2-of-3 oscillating 5→2→4→6→5 with no monotone descent — strict stop criterion (3-of-3 == 0 AND 2-of-3 == 0 over two consecutive same-lineup rounds) structurally unreachable for non-trivial spec changes. Locked v1.3.2.1 with documented residuals; ADR 019 captures the methodological observation. |
