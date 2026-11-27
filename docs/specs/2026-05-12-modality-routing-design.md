---
spec: modality-routing
version: v1.0
status: design (locked 2026-05-12, no implementation yet)
date: 2026-05-12
references:
  - docs/adr/003-no-daemon-thin-cli.md
  - docs/adr/004-octopus-as-runtime.md
  - docs/adr/006-trust-as-root-cause-framing.md
  - docs/adr/011-self-validation-prohibition.md
  - docs/adr/015-decisions-reviewed-for-testability.md
  - docs/adr/018-diagnostics-as-ip-instrumentation-first.md
  - docs/adr/020-fleet-preflight-and-structural-quorum.md
  - docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md
  - docs/specs/2026-05-01-consensus-review-v1-design.md
  - docs/specs/2026-05-12-convergence-as-signal-design.md
  - prompts/review-v1.0.md (current single-modality prompt; reviewee-agnostic)
empirical_sources:
  - memory project_konsensu_v2_positioning_post_research — per-modality
    routing as backend; arbiter + auto-router as proprietary IP slots
  - memory project_deliberation_spec_tracks_2026_05_12 — Spec A
    brainstorm decomposition (this spec)
---

# Modality routing — per-input-class prompt dispatch (v1.0)

## §0 Goal

Today konsensu sends every reviewee — code patch, spec change, research note — through one uniform `prompts/review-v1.0.md`. That prompt was written for code review; applied to a spec PR it produces shallow line-by-line nitpicks instead of catching ADR contradictions, and applied to a research note it does not enforce the framing discipline locked by ADR 011. This spec adds a **modality** enum (`code-review` | `spec-review` | `research-review`), an explicit `--modality=<enum>` CLI flag, and a backend **auto-router** that infers modality from file paths when no flag is passed. Day-0 routes to three modality-specific prompt files; the per-modality prompt content (especially research-review's ADR 011 framing duties) is the proprietary IP slot M4 corpus data will later refine.

## §1 Non-goals

- **Not per-modality severity ladders.** v1 keeps the single P0/P1/P2/P3 ladder across all modalities. Per-modality calibration deferred until the M4 corpus has enough per-modality samples to compare.
- **Not a trained classifier.** v1 router is a heuristic file-path lookup table (extensions + path globs). The trained-on-corpus classifier is a v2+ proprietary-IP slot per ADR 018; **must not** ship in v1.
- **Not modality on non-PR surfaces.** This spec scopes modality to PR-shaped reviewees consumed by the `consensus-review` pipeline. Chat-inline reviews, ad-hoc CLI text snippets, and other non-PR surfaces are out of scope.
- **Not modality-aware fleet preflight.** Structural quorum (ADR 020) is modality-blind in v1; same lineage set fires for all modalities. Per-modality quorum tuning deferred to follow-ups.
- **Not a multi-modality dispatch.** Mixed PRs collapse to a single primary modality (file-count tiebreak, §4.4). Parallel multi-modality runs on one PR are explicitly out of scope.
- **Not full per-modality prompt content.** The three modality prompts are listed as follow-up artifacts (§5.5). This spec defines the *contract* each prompt must satisfy, not the prose.
- **Not a change to convergence-as-signal (Spec C) semantics.** The convergence band attached per cluster (per the 2026-05-12 convergence-as-signal spec) applies uniformly across modalities.

## §2 ADR compliance

### ADR 003 — No daemon, thin CLI + slash commands

> "konsensu has no daemon. Implementation is: One thin entry script (bash or TypeScript-via-Bun) — argv parsing, dispatch routing, ~100 lines [...]" — ADR 003 §Decision

Adding a `--modality=<enum>` flag and an auto-router module is consistent with ADR 003: the flag lives in argv parsing, the router is a pure synchronous function over the PR's file list (no daemon, no persistent state, no IPC). Auto-routing happens once per `consensus-review` invocation and exits with the run; nothing resident. The added surface area is bounded — one enum, one lookup table, one function — and remains compatible with the post-update LOC-estimate note in ADR 003's 2026-05-11 history block (`konsensu init` already broke the literal 300-LOC bound; the spirit is preserved).

### ADR 004 — Octopus composes, does not compete (scope clarified 2026-05-04 + 2026-05-10)

> "It does not apply to layers Octopus has no primitive for. [...] The arbiter layer is already konsensu-managed [...] H2's evolution [...] is a model swap within konsensu's already-claimed layer, not new competition with Octopus." — ADR 004 §Compose-don't-compete scope clarification

Octopus has no modality-router primitive. `lineages.json` resolves *which providers* fan out; it does not resolve *which prompt* to use against the reviewee. Modality routing therefore belongs in konsensu, at the prompt-selection layer that sits between Octopus's invocation runtime and konsensu's evidence trust gate. This is a konsensu-distinct layer per the 2026-05-10 §Update history entry (the typed-internal program-graph / cluster-and-propose / arbiter layers are all konsensu IP for the same structural reason — Octopus has no primitive there). Modality routing extends the same enumeration without contradicting it.

### ADR 011 — Self-validation prohibition (research-review's framing duty)

> "Operational dogfood (A) is permitted from day 1 [...] Validation/calibration use (B) is prohibited in any published claim." — ADR 011 §Decision

The research-review modality prompt is the most opinionated of the three because ADR 011 forces a discipline at the prompt level: a research note under review may itself make accuracy claims. The research-review prompt MUST instruct reviewers to flag any research claim that:
- conflates operational dogfood with validation evidence (the exact failure mode ADR 011 prohibits),
- cites cross-vendor convergence as evidence without naming the lineage cohort,
- ships a hypothesis-shaped claim without a falsifier (per ADR 015 testability rule).

This is not policing prose style; it is the prompt-level enforcement layer for ADR 011 — without it, the research-review modality offers no incremental value over code-review's generic finding loop. The framing requirement IS the modality.

### ADR 015 — Decisions reviewed for testability

> "Every ADR — and every research-doc claim that drives a decision — must be reviewed against one question: Could empirical data, observable within konsensu's lifetime, change this decision?" — ADR 015 §Decision

This spec is **[hybrid]** per ADR 015:

- **The decision to split prompts by modality** is **[value]** — a methodological choice that a generic code-review prompt is structurally insufficient for spec and research inputs. The reasoning is design-shape, not empirical.
- **The specific v1 heuristic table** (§4.3) and **the canonical tiebreak order** (§4.4) are **[hypothesis]** — testable on M4 corpus once modality labels are populated. Predicted observation: ≥90% of PRs in the M4 sample land in the modality a human reviewer would have hand-routed them to. Falsifier: if heuristic agreement with hand-routing drops below 70% across N≥30 PRs, the heuristic table needs revision (or the trained classifier slot accelerates from v2+ to v1.1).
- **Reversibility cost:** low. The heuristic table is a single config object; the per-modality prompts are three files. Re-tuning is a doc-change PR.

### ADR 018 — Diagnostics-as-IP

> "Where a design fork exists between (a) minimum complexity to support automated behavior and (b) richer instrumentation that captures diagnostic data without immediate automated use, default to (b) when the diagnostic data is plausibly useful for future konsensu-proprietary decision-making" — ADR 018 §Decision

The router's output is captured in telemetry (`runs/<id>/modality.json` + per-run telemetry span — schema in §5.4) as **evidence**, not just as runtime metadata. The fields recorded include the matched-files-per-modality vector and the tiebreak path taken, not just the final modality selection. This is the data substrate for the v2+ trained classifier (the IP slot ADR 018 protects); recording only the final pick would be the minimum-viable path that forecloses the proprietary follow-up.

### ADR 020 — Fleet preflight and structural quorum

> "konsensu's identity claim: a valid trial requires the western frontier triad (anthropic + openai + google) plus at least one eastern lineage for cross-cultural signal." — ADR 020 §Decision §3

Modality routing does **not** modify the structural-quorum requirement. v1 ships the same fleet shape across all modalities. The auto-router runs **after** preflight (preflight is step 0; routing happens just before prompt selection in step 2). If preflight aborts, the modality never gets dispatched, which is correct — a structurally invalid fleet cannot produce a trustworthy verdict regardless of modality.

Per-modality quorum tuning (e.g., research-review might tolerate a smaller eastern cohort because the failure mode for research is different from code) is recorded as a follow-up in §8 but not specified here; v1 is modality-blind for quorum to keep the change-set bounded.

## §3 Current state (what is changing)

konsensu's `consensus-review` pipeline currently dispatches `prompts/review-v1.0.md` to every provider regardless of reviewee shape. The prompt is reviewee-agnostic:

> "You are a code reviewer. Review the PR diff below and emit findings as JSONL [...] `category`: one of "security", "logic", "perf", "style", "spec", "other"" — `prompts/review-v1.0.md:1-9`

Concrete consequences of the uniform prompt:

- **Spec PR symptom.** When the PR diff is a markdown spec or ADR change, the prompt's categories (`security`, `logic`, `perf`, `style`) map poorly. Findings degenerate into prose nits because the reviewer has no schema for "this spec contradicts ADR 006."
- **Research note symptom.** When the PR diff is a `docs/research/*.md` synthesis, the prompt does not instruct the reviewer to enforce ADR 011 framing or ADR 015 testability — the discipline lives outside the prompt and gets silently dropped.
- **Code PR is the only happy path.** The current prompt is the right tool for `consensus-review.ts` patches and the wrong tool for everything else.

There is no router today. There is no modality field in run telemetry. Every run's modality is implicitly "code-review" with no record.

The prompt file inventory at present:

| File | Purpose |
|---|---|
| `prompts/review-v1.0.md` | Single review prompt — modality-blind, code-shaped |
| `prompts/consolidate-v1.0.md` | Consolidation fix-plan prompt |
| `prompts/fix-v1.0.md` | Autofix prompt |
| `prompts/arbiter-v1.0.md` | V1 single-final arbiter (legacy per ADR 021) |
| `prompts/arbiter-v2.0.md` | V2 per-round deliberator (ADR 021) |

## §4 The new rule

### §4.1 The modality enum

`type Modality = "code-review" | "spec-review" | "research-review";`

Day-0 ships exactly these three. Any future modality (e.g., `prose-review`, `infra-review`) is an additive enum extension behind its own design entry; this spec does not pre-commit to additions.

### §4.2 CLI surface

```
consensus-review [--modality=<enum>] <reviewee>
```

- **`--modality=<enum>` explicit.** Caller overrides the auto-router. Accepted values: `code-review`, `spec-review`, `research-review`. Invalid value → exit code 2 with diagnostic listing the valid enum members.
- **Flag absent.** Backend auto-router computes modality from the reviewee's file list. Zero-config experience: workflow YAML never passes the flag and adopters still get the right prompt.
- **The flag is the only modality surface in v1.** No env var, no config file override. Keeps the surface area minimal per ADR 003.

### §4.3 Auto-router heuristic table (v1)

The router takes the list of files touched by the reviewee (the PR's `changed_files` set) and matches each file against the table below. Per-modality match counts are computed; the highest count wins (tiebreak per §4.4).

Two embedded judgment calls (locked 2026-05-12): (1) `docs/research/*` routes to `research-review` while `docs/specs/*` and `docs/adr/*` route to `spec-review` — research-notes and design-commitments need distinct review disciplines; (2) `prompts/*.md` routes to `spec-review` rather than `code-review` because prompt files are configuration-shaped artifacts that need the ADR-contradiction check, not code-style lint.

| Path pattern | Modality |
|---|---|
| `docs/adr/**/*.md` | spec-review |
| `docs/specs/**/*.md` | spec-review |
| `prompts/**/*.md` | spec-review |
| `docs/research/**/*.md` | research-review |
| `**/*.ts`, `**/*.tsx`, `**/*.js`, `**/*.jsx` | code-review |
| `**/*.py`, `**/*.rs`, `**/*.go`, `**/*.java` | code-review |
| `**/*.sh`, `**/*.bash`, `**/*.ps1` | code-review |
| `**/*.json`, `**/*.yaml`, `**/*.yml`, `**/*.toml` | code-review |
| `**/*.sql` | code-review |
| `test/**`, `tests/**`, `**/__tests__/**` | code-review |
| `**/*.md` (catch-all, no path match above) | spec-review |
| Anything else (no match) | code-review (default) |

Order of evaluation: most-specific-first (the table is read top-to-bottom; first match per file wins). The `**/*.md` catch-all sits **above** the unconditional default specifically so unmatched markdown does not silently fall to code-review.

### §4.4 Mixed-PR handling (single primary modality)

When matched-file counts produce more than one nonzero modality bucket, the PR's *primary modality* is the bucket with the highest count. On a tie, the canonical priority order resolves it:

Canonical priority order (locked 2026-05-12): `spec-review > research-review > code-review`. Rationale: tiebreak defaults to the *more opinionated* prompt because under-opinionating is worse than over-opinionating (a code-shaped finding loop still surfaces obvious code bugs even when applied to a spec PR; a code-review prompt applied to a spec PR misses ADR contradictions silently).

```
canonical_priority = ["spec-review", "research-review", "code-review"]
```

The router emits the *full match vector* into telemetry (§5.4) even though only the primary modality drives prompt selection. This preserves the option of a per-modality multi-dispatch in a v2+ follow-up without re-instrumenting.

### §4.5 Per-modality prompt files

Three new prompt files, named under the existing `prompts/<role>-v<N>.md` convention:

| File | Role |
|---|---|
| `prompts/review-code-v1.0.md` | code-review modality prompt |
| `prompts/review-spec-v1.0.md` | spec-review modality prompt |
| `prompts/review-research-v1.0.md` | research-review modality prompt |

The existing `prompts/review-v1.0.md` is **renamed** to `prompts/review-code-v1.0.md` to preserve its content as the code-review baseline. The other two are new authored files whose prose is OUT OF SCOPE for this spec (§8 follow-up). What each prompt MUST contain at the contract level is specified in §5.5.

### §4.6 Router contract

```typescript
/**
 * Modality auto-router (v1 heuristic).
 *
 * Pure / synchronous / no I/O. Reads only the file-path list passed in;
 * does not touch the filesystem of the reviewee. Idempotent.
 *
 * @param changedFiles paths relative to the reviewee repo root
 * @returns the primary modality plus the full per-modality match vector
 *          (vector retained in telemetry per ADR 018)
 */
export function routeModality(changedFiles: string[]): {
  modality: Modality;
  matchVector: Record<Modality, number>;
  tiebreakApplied: boolean;
};
```

The CLI consumes this when `--modality` is absent. When the flag IS passed, the router still runs and its output is recorded in telemetry — the caller's override and the router's pick are both logged so disagreement is auditable (per ADR 018, diagnostic capture even when not driving the decision).

## §5 Components and migration

### §5.1 Files changed

| File | Change |
|---|---|
| `lib/modality.ts` | **CREATE** — exports `type Modality`, the heuristic table (§4.3 as a const), `canonicalPriority` (§4.4), and `routeModality()` (§4.6) |
| `test/modality.test.ts` | **CREATE** — unit tests per §6.1 |
| `consensus-review.ts` (argv + dispatch step) | Add `--modality=<enum>` argv parsing; invoke `routeModality(changedFiles)` when flag absent; load the per-modality prompt file at the dispatch step; record telemetry entry per §5.4 |
| `prompts/review-v1.0.md` | **RENAME** to `prompts/review-code-v1.0.md`. Content unchanged in the rename commit. |
| `prompts/review-spec-v1.0.md` | **CREATE** (placeholder header + TODO marker; full prose is §8 follow-up artifact) |
| `prompts/review-research-v1.0.md` | **CREATE** (same — placeholder + TODO) |
| `lib/types.ts` | Add `Modality` type re-export; add `modality: Modality` field to the per-run state record |
| `runs/<id>/modality.json` | **NEW artifact** — written once per run (schema §5.4) |
| `STATE.md` | Operational artifacts entry; no new open gap |

### §5.2 Module shape — `lib/modality.ts`

```typescript
export type Modality = "code-review" | "spec-review" | "research-review";

export const canonicalPriority: readonly Modality[] = [
  "spec-review",
  "research-review",
  "code-review",
] as const;

// Heuristic table is a readonly array of {pattern, modality} pairs evaluated
// in order. First match per file wins. The catch-all and default rows are
// the last two entries by convention. Exact prose:

interface HeuristicRow {
  readonly pattern: string;   // glob, matched via minimatch or equivalent
  readonly modality: Modality;
}

export const heuristicTable: readonly HeuristicRow[] = [ /* see §4.3 */ ];

export function routeModality(
  changedFiles: readonly string[],
): {
  modality: Modality;
  matchVector: Record<Modality, number>;
  tiebreakApplied: boolean;
} {
  // Implementation skeleton (NOT prescriptive code; spec-level contract):
  //   1. Initialize matchVector to {code-review:0, spec-review:0, research-review:0}
  //   2. For each file in changedFiles: find first row in heuristicTable whose
  //      pattern matches; increment matchVector[row.modality].
  //   3. Pick the modality with the highest count.
  //   4. If tie: apply canonicalPriority; set tiebreakApplied=true.
  //   5. Return.
}
```

### §5.3 CLI integration point

In `consensus-review.ts` after argv parsing and after preflight (ADR 020), before the parallel-dispatch step (§1.1 step 2 of the v1 spec):

1. Parse `--modality` from argv. If present, validate against the enum (exit 2 on invalid).
2. Compute `routeModality(changedFiles)` regardless of whether the flag was passed.
3. If flag was passed: use the flag's value as `effectiveModality`; record both `flagModality` and `routerModality` in telemetry.
4. If flag was absent: `effectiveModality = routerModality`.
5. Resolve the prompt path: `prompts/review-${effectiveModality.replace("-review", "")}-v1.0.md` (i.e., `review-code-v1.0.md` / `review-spec-v1.0.md` / `review-research-v1.0.md`).
6. Pass that prompt path into the existing parallel-dispatch step in place of the hardcoded `prompts/review-v1.0.md` reference.

### §5.4 Telemetry artifact — `runs/<id>/modality.json`

```json
{
  "modality_version": "v1",
  "effective_modality": "spec-review",
  "router_modality": "spec-review",
  "flag_modality": null,
  "match_vector": {
    "code-review": 2,
    "spec-review": 7,
    "research-review": 0
  },
  "tiebreak_applied": false,
  "changed_files_count": 9,
  "prompt_path": "prompts/review-spec-v1.0.md"
}
```

Written once per run, right after the router returns. The fields exist to support the v2+ trained classifier per ADR 018: each run contributes a `(match_vector, effective_modality, downstream_finding_set)` tuple to the corpus.

### §5.5 Per-modality prompt contracts

The prose of each prompt is OUT OF SCOPE for this spec (each is its own follow-up artifact in §8). What each prompt MUST satisfy at the contract level:

**`review-code-v1.0.md`** — inherits the existing `review-v1.0.md` body verbatim in the rename commit. No content change in this spec's scope. Subsequent code-review refinements are tracked separately.

**`review-spec-v1.0.md`** — MUST:
- Instruct the reviewer to load the reviewee repo's locked ADR set as context (path detail in the open question below).
- Direct findings toward ADR contradictions, unstated assumptions, missing falsifiers (per ADR 015), and undocumented supersessions.
- Reuse the same JSONL schema as code-review (severity ladder unchanged per §1 non-goal).
- Map findings to categories appropriate for spec content (`spec`, `other` from the existing enum, plus introduce no new categories in v1).

ADR-loading path (locked 2026-05-12): hardcoded to `docs/adr/*.md` relative to the reviewee repo root. Works for konsensu and any clone of its conventions; minimizes v1 surface area. Configurable path via `.konsensu/modality.json` (similar to `.konsensu/structural-quorum.json` from ADR 020) is a documented v2 follow-up — gated on a non-konsensu reviewee surfacing with a different docs layout.

**`review-research-v1.0.md`** — MUST:
- Enforce the ADR 011 framing rule: any operational-dogfood evidence cited as validation evidence MUST be flagged.
- Enforce the ADR 015 testability rule: any hypothesis-shaped claim without a falsifier or evidence pointer MUST be flagged.
- Enforce the cross-vendor convergence-weighing rule: claims citing convergence MUST name the lineage cohort and the contra-evidence search method (per the 2026-05-10 synthesis pattern).
- Reuse the same JSONL schema as code-review.

These three contract bullets are the proprietary IP slot — the per-modality prompts are where konsensu's review discipline differentiates from generic LLM code-review, and where M4 corpus data will later refine the prose.

### §5.6 Backwards compatibility

- Callers that pass no `--modality` flag continue to work; behavior depends on router pick. For PRs touching only `*.ts` files, the router emits `code-review` and the loaded prompt is the renamed `review-code-v1.0.md` — identical content to today's `review-v1.0.md`. Net behavior: zero change for the historical happy path.
- The rename `review-v1.0.md` → `review-code-v1.0.md` is a single-commit move; the implementation PR updates the one call site in `consensus-review.ts` and the prompt loader. No external consumer references the old filename.
- Existing telemetry parsers ignore the new `runs/<id>/modality.json` artifact; it is additive, not a schema mutation of any existing file.

## §6 Tests

### §6.1 Router unit tests (`test/modality.test.ts`)

TDD contract — each row is one test case. `routeModality(files)` is the function under test.

| Input `changedFiles` | Expected `modality` | Expected `tiebreakApplied` |
|---|---|---|
| `["src/foo.ts"]` | `code-review` | false |
| `["docs/adr/099-foo.md"]` | `spec-review` | false |
| `["docs/specs/2026-05-12-bar.md"]` | `spec-review` | false |
| `["docs/research/2026-05-12-baz.md"]` | `research-review` | false |
| `["prompts/review-v1.0.md"]` | `spec-review` | false |
| `["README.md"]` | `spec-review` | false (catch-all `**/*.md`) |
| `["data/foo.csv"]` | `code-review` | false (default) |
| `["src/foo.ts", "docs/adr/099-bar.md"]` | `spec-review` | true (1-1 tie, priority wins) |
| `["src/a.ts", "src/b.ts", "docs/adr/x.md"]` | `code-review` | false (2 vs 1, no tie) |
| `["docs/research/r.md", "docs/specs/s.md"]` | `spec-review` | true (1-1 tie, priority wins) |
| `[]` | `code-review` | false (empty input — default modality, zero match vector) |

Additional invariants asserted across all cases:
- `matchVector` sums to `changedFiles.length` for inputs where every file matches *some* row (including the default).
- Idempotency: `routeModality(files)` called twice produces deep-equal output.
- Order-independence: shuffling `files` does not change the result.

### §6.2 CLI flag parsing test

- `--modality=spec-review` → accepted, `effectiveModality = "spec-review"`.
- `--modality=invalid` → exit code 2, stderr lists valid enum members.
- Flag absent → router output used; no exit-2.

### §6.3 Smoke / integration

A smoke fixture per modality is the v1 end-to-end contract. Each fixture is a tiny PR-shape with files in exactly one modality's footprint. The smoke assertion is the *prompt path loaded*, not the finding content (prompt content is its own follow-up):

| Fixture | Expected loaded prompt |
|---|---|
| `test/fixtures/modality-smoke-code/` | `prompts/review-code-v1.0.md` |
| `test/fixtures/modality-smoke-spec/` | `prompts/review-spec-v1.0.md` |
| `test/fixtures/modality-smoke-research/` | `prompts/review-research-v1.0.md` |

These fixtures stay in `test/fixtures/` per the existing convention; they are synthetic per the ADR 011 / `smoke-pr-synthetic/README.md:33-34` discipline.

### §6.4 Telemetry artifact test

Assert that `runs/<id>/modality.json` is written and matches §5.4's schema after a smoke run. Schema validation against an inline JSON schema in the test file.

## §7 Doc changes

### §7.1 Consensus-review v1 spec (`docs/specs/2026-05-01-consensus-review-v1-design.md`)

Inline amendment block at the §1.2 components table and the §1.1 pipeline diagram step 2:

- `§1.1 step 2` "Fan-out review": amend to note that the prompt loaded at this step is `prompts/review-${modality}-v1.0.md`, resolved per the modality-routing spec (this doc).
- `§1.2` components table: add `lib/modality.ts` row and split the `prompts/{review,...}-vN.md` row into the three per-modality prompts.
- Preamble pointer: "Amended 2026-05-12: see [modality-routing spec]" at the top of §1.1 and §1.2.

### §7.2 ADR 003 — no new §Update history block needed

ADR 003's 2026-05-11 history block already opens the door for additive CLI entrypoints to extend beyond the original 300-LOC estimate. The modality flag and router fit under that existing acknowledgment; no new ADR 003 update is required.

### §7.3 ADR 004 — §Update history block (required)

Add `### 2026-05-12 — Modality routing as konsensu-distinct prompt-selection layer` to ADR 004's history. Consistent with the 2026-05-10 §Update's enumeration of konsensu IP layers (cluster-and-propose / typed-internal program graphs), and matches the per-PR-update doc convention of recording each new konsensu IP layer at the time of introduction. Locked 2026-05-12.

### §7.4 ADR 011 — no §Update history block needed

The research-review prompt's framing duties (§5.5) *operationalize* ADR 011 rather than amending it. ADR 011's text is unchanged; this spec is a downstream application of its existing rules.

### §7.5 STATE.md

- Operational artifacts: note `runs/<id>/modality.json` as a new per-run artifact.
- Open gaps: none new.
- ADR index: no change (no new ADR; existing ADRs referenced only).

## §8 Out-of-scope / follow-ups

- **Per-modality prompt prose authoring.** Three separate follow-up PRs: `prompts/review-spec-v1.0.md` body, `prompts/review-research-v1.0.md` body, and `prompts/review-code-v1.0.md` refinements (the renamed-but-unchanged baseline). Each is its own spec/PR.
- **Trained-on-corpus classifier (v2+).** The proprietary-IP slot per ADR 018. Trigger: M4 corpus reaches ≥100 modality-labeled PRs. Until then, heuristic table only.
- **Per-modality severity calibration.** Defer until per-modality corpus exists; v1 ships single shared P0/P1/P2/P3 ladder.
- **Per-modality structural quorum** (ADR 020 interaction). Research-review may justifiably tolerate a smaller eastern cohort; defer to a follow-up that has telemetry on per-modality failure modes.
- **Modality on non-PR surfaces.** Chat-inline review, CLI text snippet, post-merge incident review — all out of scope.
- **Multi-modality dispatch for mixed PRs.** Run code-review AND spec-review prompts on a mixed PR in parallel and merge finding sets. The §4.4 single-primary-modality rule forecloses this in v1 but the telemetry vector (§5.4) preserves the data needed to evaluate it later.
- **Auto-router agreement metrics.** Add a `router_agreement_rate` metric to M4 corpus reporting once enough hand-routed labels exist to compare against the heuristic. This is the falsifier substrate for the §2 ADR 015 [hypothesis] component.

## §9 Implementation order (suggested for the writing-plans phase)

1. Type + module skeleton (`lib/modality.ts`) — `Modality` enum, `canonicalPriority`, empty `heuristicTable`, function signature for `routeModality()`. No logic yet.
2. Populate `heuristicTable` per §4.3 (pending open-question confirmation).
3. Implement `routeModality()` body (~30 LOC pure-function logic) and write `test/modality.test.ts` per §6.1.
4. Rename `prompts/review-v1.0.md` → `prompts/review-code-v1.0.md` (single git mv, no content change).
5. Create placeholder `prompts/review-spec-v1.0.md` and `prompts/review-research-v1.0.md` with header + TODO marker referencing this spec's §5.5 contract.
6. Wire `--modality` argv parsing and router invocation into `consensus-review.ts` per §5.3.
7. Wire telemetry write of `runs/<id>/modality.json` per §5.4.
8. Smoke fixtures for the three modalities (§6.3) + telemetry schema test (§6.4).
9. Doc updates: v1 spec §1.1 + §1.2 amendment (§7.1); ADR 004 §Update history if confirmed per open question (§7.3); STATE.md operational artifacts entry (§7.5).
10. Run full suite + smoke; verify the three fixtures load the right prompt path.

Each step is small (~30 min). Total: single-day implementation PR with bundled doc updates per the per-PR-update convention. Per-modality prompt prose (the §5.5 follow-up artifacts) ships as separate PRs after this scaffolding lands.
