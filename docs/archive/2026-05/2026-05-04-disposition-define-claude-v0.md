---
date: 2026-05-04
provider: claude
lineage: anthropic-native
model: claude-opus-4-7
persona: backend-architect
---

# konsensu disposition policy v1 — define phase (claude / backend-architect)

## Q1. Finding fingerprint scheme

**Recommended answer:** Two-tier fingerprint with stability anchor + drift-tolerant secondary.

```
primary_fingerprint = sha256(severity || category || normalized_file_path || ast_node_signature)
secondary_fingerprint = sha256(severity || category || normalized_file_path || surrounding_symbol_name)
```

Where:
- `normalized_file_path` strips repo-root prefix, lowercases on case-insensitive filesystems
- `ast_node_signature` = `{node_type}:{normalized_identifier}:{depth_in_enclosing_function}` (NOT line numbers — line numbers drift on every unrelated edit and destroy recurrence detection)
- `surrounding_symbol_name` = enclosing function/class/method name (recoverable via simple regex, no AST parser needed for non-supported languages)

Match logic: primary match = "same finding"; primary miss + secondary match = "likely-same finding, flag for human confirmation"; both miss = "new finding."

**Why two tiers:** AST parsers don't exist for every language konsensu reviews (shell, YAML, Dockerfiles). The secondary fingerprint degrades gracefully when AST extraction fails or the file gets refactored (function renamed but logic identical → secondary still matches).

**Classification: `[value]`** — prioritizes recurrence-detection robustness over fingerprint simplicity. Sacrifice: implementation complexity (two hash functions + match logic + per-language AST adapters). Trade is acceptable because false-negative recurrence (missing a re-introduced P0) is the failure mode that destroys disposition policy credibility — once devs see "I dismissed this last week and now you're showing it again as new," they stop trusting the system. Tighter fingerprints fail safe.

**Interaction effects:**
- **Q3 constraint:** if SARIF is chosen for Q3, the primary fingerprint maps to `partialFingerprints["konsensu/v1"]` and secondary to `partialFingerprints["konsensu/v1-symbol"]` — SARIF natively supports multi-tier fingerprints, this is not a hack.
- **Q2 constraint:** fingerprints become the join key for disposition lookup. Whatever store Q2 picks must index by fingerprint, not by PR/line.

**Open dependency:** which AST parser? `tree-sitter` is the obvious free-first answer (one binary, ~40 grammars), but adds a build dependency to a docs-first repo. User decision: tree-sitter now, or symbol-name-only fingerprint in v1 with AST upgrade in v1.1?

---

## Q2. Where disposition state lives

**Recommended answer:** Repo-checked file `.konsensu/dispositions.yml` as canonical source of truth; sticky PR comment as ephemeral surface rendered from it.

Structure:
```yaml
# .konsensu/dispositions.yml
version: 1
dispositions:
  - fingerprint: "sha256:abc123..."
    fingerprint_secondary: "sha256:def456..."
    status: dismissed  # accepted | dismissed | deferred
    rationale: "False positive — input is validated upstream in middleware.ts:42"
    decided_by: "@juangarcia"
    decided_at: "2026-05-04T14:22:00Z"
    decided_in_pr: 23
    expires_at: "2026-08-04T14:22:00Z"  # 90-day default; null = permanent
    review_only: false  # interaction with Q5
```

The CLI writes proposed dispositions into the sticky comment for in-PR UX; on merge, a hook (or manual `konsensu disposition sync`) promotes confirmed dispositions into the YAML file. Sticky comment is the input surface; YAML is the durable record.

**Why repo-checked over PR-comments-only:**
1. **Durability across PR closure** — PR comments vanish from search after PRs are archived; reviewers six months later have no way to know "this was already accepted as a false positive."
2. **Diffable & reviewable** — disposition changes get the same code-review scrutiny as code, including blame for "who dismissed this and why."
3. **v2-ready (synthesis §5.1 hard constraint)** — file-backed is the v2 shape; PR-comment-only forces an irreversible migration later.
4. **Works offline** — local `konsensu review` can consult dispositions without GitHub API calls.

**Why not JSON in `runs/<run-id>/dispositions.json`:** that's per-run telemetry, orthogonal. Keep it for raw run output, but it's not the disposition store — it's the disposition *log*.

**Classification: `[value]`** — prioritizes durability and v2-readiness over v1 implementation cheapness. Sacrifice: more code (YAML parser, merge conflict handling on the file, sticky↔file sync logic) and the social cost of "PRs now touch a `.konsensu/` file." Trade is acceptable per synthesis §5.1 hard constraint that v2-ready abstractions ship in v1 — sticky-only would force breaking migration; file-backed never needs replacement.

**Interaction effects:**
- **Q1 dependency:** YAML records carry both fingerprints from Q1; lookup is O(1) via fingerprint index built at CLI startup.
- **Q3 dependency:** the YAML schema is konsensu's internal format; SARIF (Q3) is the *interchange* format for external consumers. They are not the same artifact — don't conflate them.
- **Q4 enables:** Meta-Review (if chosen) reads YAML history to detect dismissal patterns — impossible with PR-comments-only.
- **Q5 cleanly composes:** `--review-only` writes to YAML with `review_only: true` flag; future runs can filter.

**Open dependency:** merge-conflict UX on `.konsensu/dispositions.yml` when two PRs dismiss findings simultaneously. Recommendation: append-only YAML list with later-wins semantics on duplicate fingerprints + `konsensu disposition compact` command. User decision needed: enforce compaction in CI, or leave it manual?

---

## Q3. Manifest schema — SARIF 2.1.0 vs custom JSON

**Recommended answer:** SARIF 2.1.0 as the manifest interchange format; custom YAML (Q2) as the konsensu-internal disposition store.

**Why SARIF for the manifest:**
1. **Free Vanta/Drata ingest** is real money saved at the moment the project crosses any compliance threshold (SOC 2 prep, ISO 27001, customer security questionnaires). A custom JSON forces either a future schema migration or a custom adapter per compliance vendor.
2. **GitHub Code Scanning native ingest** — `github/codeql-action/upload-sarif` will accept konsensu output for free, surfacing findings in the Security tab. This is observability infrastructure konsensu gets to skip building.
3. **`partialFingerprints` field** is purpose-designed for exactly Q1's use case — the spec authors thought about fingerprint stability already.
4. **`suppressions` field** maps directly to Q2's disposition concept; konsensu is not inventing semantics.
5. **OASIS-standardized** — agents and tools exist; future konsensu users won't ask "why your weird format?"

**Why not custom JSON:** the only honest case for custom is "we don't know our schema yet." But synthesis §5.1 requires v2-ready abstractions in v1 — committing to SARIF *is* the v2-ready posture. Custom JSON is "we'll figure it out later," which is the anti-pattern.

**Caveat — what stays custom:** the `.konsensu/dispositions.yml` file (Q2) is konsensu-internal and *not* SARIF. SARIF is for emitting findings outward; YAML is for storing decisions internally. Two formats, two purposes. Don't try to unify them — SARIF is too verbose for the disposition store and YAML is too informal for compliance ingest.

**Classification: `[value]`** — prioritizes ecosystem leverage and compliance readiness over schema flexibility. Sacrifice: SARIF is verbose (spec is ~200 pages), tooling to emit it correctly takes more code than `JSON.stringify(findings)`. Trade is acceptable because the *cost is paid once* (SARIF emitter) while the *value compounds forever* (every future compliance/scanning integration is free).

**Interaction effects:**
- **Q1 fingerprints** map to SARIF `partialFingerprints` natively — this is the single biggest reason Q1's two-tier scheme is implementable cheaply.
- **Q2 dispositions** map to SARIF `suppressions[].kind` (`accepted`/`underReview`/`falsePositive`); the YAML file is a konsensu-private projection over SARIF semantics.
- **Q4 Meta-Review** can be itself a SARIF post-processor reading manifest + YAML.

**Open dependency:** SARIF version pinning. SARIF 2.2 draft exists. User decision: pin to 2.1.0 (broadest tooling) or track 2.2 (more expressive)? Recommendation: pin 2.1.0, plan 2.2 upgrade when GitHub Code Scanning supports it.

---

## Q4. Friction guardrail mechanism

**Recommended answer:** Structured-rationale-required + Meta-Review-as-observation-only in v1; LLM grader deferred to v1.1 pending data.

**v1 mechanism (gated):**
Dismissal must include a structured rationale matching one of:
- `false_positive: <one-line reason>`
- `accepted_risk: <link to risk register or rationale>`
- `wont_fix: <reason>`
- `duplicate_of: <fingerprint or PR#>`

Free-text-only dismissals are rejected by the CLI. This is *cheap* (regex validation), *enforceable* in v1 ($0 path), and *creates the data substrate* for v1.1 grading.

**v1 mechanism (observation-only per synthesis §5):**
Meta-Review runs *post-merge*, scheduled or on-demand, on a sample of dispositions. Each sampled disposition gets re-reviewed by a different vendor lineage (ADR 014 multi-vendor) with one question: "Is this dismissal rationale defensible?" Output goes to `runs/meta-review/` as observation telemetry — no gating, no automated re-opening. The point is to surface "user X has 8 'false_positive' dismissals that look thin" to the user, not to police.

**Why not LLM grader as primary:**
- ADR 015 violation risk: an LLM grader is hypothesis-shaped (predicted observation: "graded scores correlate with dismissal quality") with no falsification criterion in v1. Frame it as defensive mitigation only.
- Free-first constraint (ADR 002+007): grader at $0 means OpenRouter free-tier, which has rate limits incompatible with synchronous PR-time grading. Async post-hoc only.

**Why not nothing:**
Synthesis §6 flagged Value-Hacking risk explicitly. Shipping zero guardrail signals "dismissals are unaccountable" — the system optimizes toward dismissal. Even observation-only Meta-Review changes behavior because users know it exists.

**Classification: `[hypothesis]`** — claim is "structured rationales + Meta-Review-as-observation reduces low-quality dismissals more than nothing, less than synchronous grading."
- **Predicted observation:** dismissal rate stabilizes at <40% of P0/P1 findings within 30 days of v1 launch; Meta-Review flagged-rate (% of sampled dispositions deemed thin) trends down month-over-month.
- **Falsification criterion:** if dismissal rate exceeds 60% sustained for 14 days OR Meta-Review flagged-rate stays >25% across 3 consecutive samples, the mechanism is insufficient and v1.1 must escalate (LLM grader, two-reviewer dismissal, or both).
- **Evidence pointer:** `runs/meta-review/*.json` aggregated weekly into `docs/research/YYYY-MM-DD-disposition-telemetry.md`.

**Interaction effects:**
- **Q2 dependency:** structured rationales require structured fields in YAML — already designed in.
- **Q1 dependency:** Meta-Review samples by fingerprint; needs Q1's stable fingerprints to track "this exact finding was dismissed N times across PRs."
- **Q3 dependency:** SARIF `suppressions[].justification` carries the rationale — same data, two surfaces.

**Open dependency:** sample rate for Meta-Review. 100% is expensive even at $0 (rate limits); 5% might miss patterns. Recommendation: 100% of P0 dismissals, 20% sample of P1 dismissals. User decision needed.

---

## Q5. Interaction with `--review-only` flag

**Recommended answer:** Apply at "logging only" level — disposition contract is *evaluated* but not *enforced*.

Concretely: `--review-only` runs the full pipeline (review → findings → fingerprint → disposition lookup → would-be-action), writes everything to `runs/<run-id>/` and to the sticky comment with a clear `[REVIEW-ONLY]` banner, but does *not* write to `.konsensu/dispositions.yml` and does *not* block the PR.

**Why not skip entirely:**
1. The whole point of `--review-only` (per PR #14) is to let users *see what would happen* before adopting the gate. Skipping disposition logic defeats this — users wouldn't see "if you adopt the gate, 3 of these 5 findings would auto-dismiss because matching fingerprints exist."
2. Telemetry value: `--review-only` runs are the *cheapest* way to gather data on disposition system behavior pre-adoption. Skipping disposition evaluation throws this signal away.

**Classification: `[value]`** — prioritizes adoption-path observability over implementation simplicity. Sacrifice: extra code paths and a banner-and-flag everywhere disposition writes occur. Trade is acceptable because the alternative (skip entirely) creates exactly the "ship blind, hope it works" failure mode synthesis §5 warns against.

**Interaction effects:**
- **Q2 direct:** YAML writes are gated by `!review_only`; reads are not.
- **Q4 direct:** Meta-Review should ignore `--review-only` runs in its sample (they're not real decisions). Tag them via the `review_only: true` field from Q2.
- **Q1/Q3:** unchanged — fingerprints and SARIF emission run regardless of mode.

**Open dependency:** banner placement and verbiage in sticky comment. UX detail; user decision.

---

## § Cross-question synthesis

The five answers compose into a coherent system, not a Frankenstein. The spine:

```
finding → Q1 fingerprint → Q3 SARIF manifest → Q2 YAML disposition store
                                                          ↓
                                              Q4 Meta-Review (observation)
                                                          ↓
                                              Q5 --review-only flag (mode)
```

The two formats (SARIF outward, YAML inward) is the only joint that smells; everywhere else the answers reinforce. Q1's two-tier fingerprint is implementable *because* Q3 chose SARIF (`partialFingerprints` is built for it). Q4's Meta-Review is implementable *because* Q2 stores enough structure to sample. Q5 is a clean mode-flag because Q2's records have a `review_only` field.

The risk of incoherence would be: SARIF as both manifest and disposition store (verbosity makes it unusable for the latter), or YAML as the manifest (loses compliance-ingest benefit). Keeping them separate at the cost of one extra translation layer is the correct trade.

## § Implementation sequencing

**v1 (ships, gates):**
- Q1 fingerprint scheme — both tiers, AST via tree-sitter for top 5 languages, symbol-name fallback elsewhere
- Q2 YAML store — read + write + index
- Q3 SARIF emission — manifest output + GitHub Code Scanning upload
- Q4 structured rationale — gated (rejects free-text dismissals)
- Q5 `--review-only` — logging-only mode

**v1 (ships, observation-only per synthesis §5):**
- Q4 Meta-Review — sampled, post-hoc, no gating
- D₁/D₃ from synthesis (out of scope for design but worth noting they instrument here)

**v1.1 (deferred, gated by v1 telemetry):**
- LLM grader synchronous at PR time — only if Meta-Review data shows structured-rationale alone is insufficient (>60% dismissal rate or >25% thin-rationale rate)
- Two-reviewer dismissal requirement on P0 — same gating criterion
- AST parser expansion beyond tree-sitter's grammar set

**v2 (already accommodated by v1 contract):**
- Storage migration is a no-op — YAML file is already the v2 shape
- Manifest format is already SARIF — no migration

The pattern matches synthesis §5 observation-only-first explicitly: instrument cheaply in v1, gather data, only escalate to gating when the data warrants. The mechanism that earns gating is the one with falsifiable predictions (Q4's classification).

## § Disagreement signal

I expect the **security-auditor** seat to push hardest on **Q4** — they will argue that observation-only Meta-Review is insufficient guardrail and that v1 needs synchronous LLM grading or two-reviewer mandatory on every P0 dismissal. The value-conflict driving it: security-auditor's job is "no bypassed control"; my backend-architect lens accepts "instrumented control with telemetry-driven escalation path" as adequate. Both positions are defensible — the disagreement is about how much friction is acceptable cost for how much guardrail strength.

I also expect the **code-reviewer** seat to diverge on **Q3**, preferring custom JSON for v1 because SARIF emission is genuinely heavy code and they'll prioritize "ship something simple, iterate." The value-conflict: my answer trades v1 implementation cost for compounding ecosystem leverage; theirs trades ecosystem leverage for v1 velocity. If the project's v1 timeline is weeks-not-months, code-reviewer's answer might be correct and mine over-engineered — which is exactly the kind of judgment the synthesis pass should resolve, not me.

A third smaller divergence on **Q2**: a code-reviewer or pragmatist would likely propose sticky-comment-only for v1 with file-backed deferred. I'm overruling that with synthesis §5.1's hard constraint that v2-ready abstractions ship in v1 — but it's worth flagging that this hard constraint is itself a value choice, not a derived fact. If user wants to relax §5.1 for velocity reasons, my Q2 answer changes to sticky-only with explicit migration debt logged.
