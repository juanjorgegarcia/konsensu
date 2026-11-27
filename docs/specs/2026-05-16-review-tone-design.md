---
spec: review-tone
version: v1.0
status: design (no implementation yet; re-scoped 2026-05-16 to L1-only — see §Update history)
date: 2026-05-16
references:
  - docs/specs/2026-05-12-modality-routing-design.md
  - docs/specs/2026-05-12-convergence-as-signal-design.md
  - docs/specs/2026-05-03-telemetry-v1-design.md
  - docs/adr/004-octopus-as-runtime.md
  - docs/adr/006-trust-as-root-cause-framing.md
  - docs/adr/011-self-validation-prohibition.md
  - docs/adr/015-decisions-reviewed-for-testability.md
  - docs/adr/016-disposition-policy-v1.md
  - docs/adr/017-accountability-primitives-first-class.md
  - docs/adr/018-diagnostics-as-ip-instrumentation-first.md
  - docs/adr/021-verdict-v2-per-round-arbiter-deliberation.md
---

# review-tone v1 design

> **konsensu adds a `--tone` axis for the human-facing render layer.**
> The same N=10 cross-vendor pipeline runs, the same JSONL machine
> artifacts ship, the same arbiter/deliberator semantics apply.
> Only the *rendered* sticky PR comment + arbiter reasoning bubble + GH
> check-run summary change shape based on tone. Default `narrative`
> (current behavior). Opt-in `caveman` via `--tone=caveman` CLI flag or
> `[review] tone = "caveman"` in `konsensu.config.toml`.

## Goal

Reduce reviewer-time-to-action on konsensu's PR sticky comment and the
sibling human surfaces (arbiter reasoning bubble, GH check-run conclusion)
— without changing finding-detection, severity calibration, JSONL
machine artifacts, prompt files, or any inter-LLM payload.

**Non-goal:** changing what konsensu finds. Tone is pure render-layer; the
engine and its prompts stay unchanged.

## Motivation

The caveman compression skill (`caveman:caveman`) saves reviewer
attention on dense technical prose ("Inline obj prop → new ref →
re-render. `useMemo`." vs the equivalent 3-sentence narrative). The
sticky PR comment is the primary human surface; check-run summary is
the merge-button-area surface; arbiter reasoning is the deliberator's
prose statement. All three benefit from terser presentation when the
reviewer wants speed over completeness.

The original v1 design (2026-05-16 first draft) attempted three layers:
human render (L1), inter-LLM JSONL prose fields (L2), and prompt-file
directive injection (L3). Empirical compression tests on five konsensu
docs (CLAUDE.md, 00-journey.md, ADR 016, modality-routing spec,
review-tone impl plan) showed:

| File | Compression % |
|---|---|
| CLAUDE.md | **-23%** (got bigger) |
| 00-journey.md | 0% |
| ADR 016 | 0% |
| modality-routing | +6% |
| impl-plan | +1% |

Already-terse prose **expanded** under caveman compression (scaffolding
overhead exceeded savings). Verbose narrative compressed modestly.
Inter-LLM JSONL is already structured + short — minimal prose to
compress; substantial bias risk if directive shifts LLM finding-detection.

**Conclusion**: L2/L3 are not worth the risk-vs-reward at this stage.
v1 ships L1 only. See §Update history 2026-05-16 for the data + rescope.

## §1 Architecture

### §1.1 Tone as a render-only axis

konsensu has one existing template-injection axis today (modality
routing per Spec A — picks which prompt sub-instructions fire). This
spec adds **a sibling axis that does NOT inject into prompts** — it
runs entirely on the consolidated output, after every LLM call.

| Axis | Spec | Where it acts |
|---|---|---|
| **Modality** | [2026-05-12-modality-routing-design.md](2026-05-12-modality-routing-design.md) | Prompt-injection (pre-dispatch); changes WHICH instructions fire |
| **Tone** (this spec) | — | Render layer (post-consolidation); changes HOW dense the output is rendered |

### §1.2 Pipeline view

```
                    +------- konsensu.config.toml [review] tone --------+
                    |                                                   |
CLI --tone=caveman ──→ resolveTone() ──→ ToneContext                   |
                                                                        |
[Prompts, dispatch, JSONL findings, consolidate, clusters, arbiter — UNCHANGED.
 No {{TONE_INSTRUCTION}} slot. No directive injection. konsensu engine intact.]
                                                                        |
                                                                        ↓
        renderStickyComment(clusters, verdict, tone)  → sticky PR comment
        renderArbiterBubble(verdict, tone)            → arbiter reasoning bubble
        renderCheckRunSummary(clusters, tone)         → GH check-run conclusion
```

Tone is a parameter to three render functions. Everything upstream of
the render layer is tone-agnostic.

## §2 Components

### §2.1 New files

| File | Purpose |
|---|---|
| `lib/tone.ts` | `resolveTone(args, config) → ToneContext`. Pure resolver. CLI > config > default. Returns `{tone, intensity, source}`. Plus `writeToneArtifact(runDir, ctx)`. |
| `lib/render-caveman.ts` | Caveman render templates: sticky, arbiter-bubble, check-run summary. Pure functions over cluster + verdict types. |
| `test/tone.test.ts` | Resolver unit tests (precedence, validation, defaults). |
| `test/render-caveman.test.ts` | Snapshot tests vs fixture clusters. |
| `test/sticky-comment-tone.test.ts` | Sticky-branch test. |
| `test/telemetry-tone.test.ts` | Artifact + span attribute. |
| `test/config-tone.test.ts` | TOML `[review]` parse. |
| `test/mock-mode-tone.test.ts` | End-to-end pipeline mock-mode with `--tone=caveman`. |

### §2.2 Modified files

| File | Change |
|---|---|
| `consensus-review.ts` | Add `--tone`, `--tone-intensity` CLI flags. Resolve tone early; pass to `buildStickyComment`; emit telemetry artifact. |
| `lib/sticky-comment.ts` | Branch on `tone`: narrative (existing path) or `render-caveman.ts` (new path). |
| `lib/types.ts` | Add `Tone`, `ToneIntensity`, `ToneContext`. |
| `konsensu.config.example.toml` | Add `[review]` section. |
| `docs/STATE.md` | Specs index entry. |
| `README.md` | §Usage note for `--tone`. |

**Explicitly NOT modified** (compared to first v1.0 draft):
- `lib/parallel-dispatch.ts` — no tone threading through dispatch
- `prompts/*-v1.0.md` — no `{{TONE_INSTRUCTION}}` slot
- `prompts/arbiter-v2.0.md` — no `{{TONE_INSTRUCTION}}` slot
- `lib/tone-directive.ts` — not created; directive content lives in the render templates only

### §2.3 Types

```typescript
// lib/types.ts (additions)

export type Tone = "narrative" | "caveman";
// Future tones (out of v1 scope): "wenyan", "auto"

export type ToneIntensity = "lite" | "full" | "ultra";
// "full" is default when tone === "caveman". Intensity is no-op when narrative.

export interface ToneContext {
  readonly tone: Tone;
  readonly intensity: ToneIntensity;
  readonly source: "cli" | "config" | "default";
}
```

### §2.4 Interface

**CLI flags:**

```
--tone=<narrative|caveman>           default: narrative
--tone-intensity=<lite|full|ultra>   default: full; only meaningful when tone=caveman
```

**`konsensu.config.toml`:**

```toml
[review]
tone = "narrative"        # narrative | caveman (future: wenyan, auto)
tone_intensity = "full"   # lite | full | ultra (caveman only)
```

**Precedence:** CLI flag > TOML > default `narrative`.

## §3 Render templates

The three render templates live in `lib/render-caveman.ts`. Each is a
pure synchronous function over already-aggregated clusters / verdict /
opts. No LLM calls; no I/O beyond the artifact write in §7.

Intensity (`lite | full | ultra`) is honored by the render module as
follows:

- **`lite`**: drop hedging words / pleasantries; preserve articles +
  full sentences. Reviewer sees professional-terse prose.
- **`full`** (default): drop articles, fragments OK, severity-emoji
  per-line findings. Reviewer sees dense scannable list.
- **`ultra`**: abbreviate common prose words (DB/auth/config/fn/impl),
  arrows for causality, one-word-when-one-word-fits. Code symbols /
  function names / API names / error strings NEVER abbreviated.

Intensity rules are codified in `lib/render-caveman.ts` as pure helpers
(`compressDescription(text, intensity)`, etc.) so behavior is testable
without LLM calls.

### §3.1 Sticky comment caveman render

Shape:

```
🪨 konsensu r{round}/{max} {statusEmoji} score={score}{Δ-2.1}

🔴 `auth/login.ts:42` token expiry `<` should `<=`. fix: `<=`. [3🤖]
🟡 `lib/parse.ts:88` regex catastrophic-backtrack nested groups. fix: anchor + atomic. [2🤖]
🟡 `lib/cache.ts:140` race on concurrent invalidate. fix: Mutex. [4🤖]

<details><summary>cross-vendor matrix</summary>

| lineage-pair | jaccard | converged-clusters |
|---|---|---|
| claude+codex  | 0.31 | 5 |
| claude+gemini | 0.28 | 4 |

</details>

rounds: runs/{id}/score.jsonl
next: address 1🔴 → re-run
```

Per-finding line format:
```
{severity_emoji} `{file}:{line}` {description}. fix: {fix_text}. [{n_lineages}🤖]
```

Note: `{description}` and `{fix_text}` come from JSONL as-is — render
does NOT compress them at intensity `lite`/`full`. At `ultra`, the
render module applies the abbreviation helpers from §3 above to those
two specific fields.

Severity emoji map:
- `P0` → 🔴
- `P1` → 🟡
- `P2` → 🔵
- `P3` → ⚪ (suppressed in caveman; rendered only if no P0/P1/P2 findings exist)

Edge case — **0 total findings**: sticky body renders single line
`🪨 konsensu r{round}/{max} clean. No findings.` followed by the
collapsible cross-vendor matrix (which may still show converged
no-finding clusters). Round/score footer same as non-empty case.

Cross-vendor matrix is **kept** but collapsed in `<details>` block —
out of sight by default, scannable on demand. Per the disposition-policy
ADR 016 stance that escalation surfaces cannot be stripped.

### §3.2 Arbiter reasoning bubble

When the arbiter/deliberator's `reasoning` field renders into the sticky:

```
🪨 verdict: block_pending_fixes (0.82)
{verdict.reasoning}        ← rendered as-is at lite/full; abbreviated at ultra
```

No prompt-side change. The arbiter still emits whatever prose it would
otherwise. Render decides how to present it.

### §3.3 GitHub check-run summary

Single-line summary on the merge-button area:

```
🔴 1 P0, 🟡 2 P1 → block until P0 clear. [konsensu r2/3 score=47.3]
```

Conclusion mapping (mechanical, deterministic):

| State | GH conclusion | Summary prefix |
|---|---|---|
| 0 P0 + 0 P1 | `success` | 🪨 clean |
| 0 P0 + ≥1 P1 | `neutral` | 🪨 warnings |
| ≥1 P0 | `failure` | 🪨 block |

## §4 Composition with modality (Spec A)

Modality and tone are orthogonal:

- Modality runs PRE-dispatch (picks prompt sub-instructions).
- Tone runs POST-consolidation (picks render template).

No interaction. No prompt-file combinatorics. No shared state.

## §5 Accountability + invariants (ADR 017)

Tone is **render-only**. Machine fields stay structurally identical
regardless of tone:

- `runs/<id>/aggregated.jsonl` — finding objects unchanged
- `runs/<id>/arbiter-verdict.json` — unchanged
- ADR 016 finding fingerprints — unchanged (no prose mutation upstream
  of the hash; the AST-fallback edge case from the original draft is
  moot because L2 is dropped, so prose `message_signature` in fallback
  derives from the same un-cavemaned `description` the LLM emitted)
- Audit trail per ADR 017 §accountability primitives — preserved verbatim
- Cross-vendor matrix kept (collapsible) — never hidden

## §6 Testing

### §6.1 Unit + snapshot

| Test | Asserts |
|---|---|
| `test/tone.test.ts` | resolver precedence (CLI > TOML > default); intensity defaults; invalid values reject |
| `test/render-caveman.test.ts` | snapshot tests vs fixture clusters; severity emoji map; P3 suppression edge case; 0-findings render; cross-vendor matrix collapsible; artifact links |
| `test/sticky-comment-tone.test.ts` | tone=caveman branch hits caveman renderer; narrative path unchanged |
| `test/config-tone.test.ts` | TOML `[review]` parse; example.toml validates |
| `test/telemetry-tone.test.ts` | `tone-resolved.json` artifact shape |
| `test/mock-mode-tone.test.ts` | full pipeline mock-mode with `--tone=caveman`; assert sticky shape |

### §6.2 No accuracy regression gate needed

Because L2/L3 are dropped, tone cannot affect finding-detection
accuracy. The accuracy-regression test from the v1.0 first draft (§6.2
falsifier) is **no longer required**. Sticky-comment and arbiter-bubble
render functions are pure transforms over already-aggregated data;
their tests are snapshot-based, not corpus-based.

If future work re-introduces L2/L3 (e.g., post-M4 calibration shows
prompt-directive injection is safe), the accuracy regression gate from
the original draft is the right shape — reuse the §6.2 framework from
the git history of this file.

### §6.3 Manual UX validation

After tests pass, manual review of caveman sticky comment shape against
the `caveman:caveman` skill's examples (lite/full/ultra). Ensure render
output reads coherently to a human reviewer.

## §7 Telemetry (ADR 018)

- `runs/<id>/tone-resolved.json` — `{tone, intensity, source}` per run
- Span attribute on root pipeline span: `tone`, `tone_intensity`
- Span schema follows the OTel-shaped envelope from
  [`docs/specs/2026-05-03-telemetry-v1-design.md`](2026-05-03-telemetry-v1-design.md);
  no new span type required.

## §8 Rollout

Single-phase ship:

| Phase | Scope | Default | Gate |
|---|---|---|---|
| 1 | L1 render templates + flag + config + telemetry | `narrative` | unit + snapshot tests green |

No phase 2 / phase 3. L2 / L3 deferred indefinitely; only re-considered
if a future spec presents independent evidence (e.g., M4-corpus run
showing inter-LLM prose compression saves >X% tokens without bias).

## §9 Migration

- `konsensu.config.example.toml` adds `[review] tone = "narrative"` +
  `tone_intensity = "full"`
- `README.md` notes the new flag under §Usage
- `docs/STATE.md` Specs index adds an entry
- Backward compat: existing tests pass unchanged (default `narrative` =
  no behavior change)

## §10 Future work (out of v1 scope)

- **Tones beyond caveman**: `wenyan-lite/full/ultra` — same render axis,
  different language register. Add when adopter demand surfaces.
- **`tone=auto`**: M4-corpus-trainable classifier picks tone per PR
  context (size, modality, severity distribution). Per ADR 011, requires
  pre-registered telemetry trigger + falsification corpus. Defer until
  M4 validation runs produce signal.
- **L2 / L3 revisit**: if a future telemetry study or external paper
  shows prompt-directive injection saves >10% inter-LLM tokens without
  accuracy degradation, re-introduce per a new spec. Empirical data as
  of 2026-05-16 does not support it.

## §11 Decision-record framing (ADR 015 §testability)

This is a **design choice** under ADR 015. Falsifiable axis (much
smaller than the original draft):

- **Hypothesis**: caveman render reduces reviewer time-to-action on the
  sticky PR comment.
- **Measurement**: reviewer click-through / comment-time telemetry once
  GH PR analytics surface that data. Until then, qualitative reports
  from active reviewers.
- **No new ADR**: tone = render layer; doesn't alter consensus /
  scoring / arbiter / prompts / dispatch. Reference back to ADR 004
  §Update 2026-05-12 for modality compositionality precedent (modality
  is pre-dispatch; tone is post-consolidation; both orthogonal to the
  engine).

## §Update history

### 2026-05-16 — Re-scoped to L1-only (this commit)

**Trigger**: pre-implementation empirical test of caveman compression on
five konsensu docs.

**Data**:

| File | Compression % |
|---|---|
| CLAUDE.md | **-23%** (got bigger — scaffolding overhead) |
| docs/00-journey.md | 0% |
| docs/adr/016-disposition-policy-v1.md | 0% |
| docs/specs/2026-05-12-modality-routing-design.md | +6% |
| docs/specs/2026-05-16-review-tone-implementation-plan.md | +1% |

**Finding**: already-terse prose expands under caveman compression
(scaffolding overhead exceeds savings); verbose narrative compresses
modestly; structured / code-heavy content is unaffected.

**Implication for spec**: L2 (inter-LLM JSONL prose) and L3 (prompt
directive injection) carry meaningful bias risk for ~0% expected token
savings. Their original justification (motivation #2 in the first
draft) was an unvalidated hypothesis that the data now falsifies.

**Action**: dropped L2 + L3 from this spec. Kept L1 (human-facing
render layer) where the value is independent of L2/L3 and the bias
risk is zero. Spec scope shrank ~40%; implementation task count
shrinks 13 → 6.

**Reference**: the data table above is the durable record of the
empirical run. Raw artifacts in `/tmp/caveman-test/` at commit time
were ephemeral (tmp dir; not committed). To reproduce: copy any
candidate doc to a working dir, run `/caveman:caveman-compress
<path>`, diff sizes pre/post.
