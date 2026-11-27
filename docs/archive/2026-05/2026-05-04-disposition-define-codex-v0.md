---
date: 2026-05-04
provider: codex
lineage: western/openai
model: gpt-5
persona: production code review / security / quality assurance
---

# ADR 016 Define Artifact: Disposition Policy v1

## Q1. Finding Fingerprint Scheme Details

**Recommended Answer**

Use a two-tier fingerprint:

1. `finding_fingerprint`: stable recurrence identity
2. `finding_instance_id`: exact occurrence identity

`finding_fingerprint` should hash:

```text
rule_or_category
normalized_severity_floor
normalized_file_path
symbol_or_ast_context
normalized_message_signature
```

Do **not** include exact line numbers in the durable fingerprint. Include line range only in `finding_instance_id`.

`finding_instance_id` should hash:

```text
finding_fingerprint
start_line
end_line
provider
run_id
```

For v1, AST context should be best-effort:

- For code files: nearest function/class/module symbol when detectable.
- For config/docs/CI files: nearest YAML/JSON/TOML key path or markdown heading.
- If no structure is available: use normalized file path + category + message signature.

This gives recurrence tracking enough stability without pretending v1 has perfect semantic identity.

**Classification: [hypothesis]**

Predicted observation: across 60-90 days of observation-only recurrence data, at least 70% of manually identified repeated P0/P1 findings map to the same `finding_fingerprint`.

Falsification criterion: if fewer than 60% of manually sampled repeated findings share a fingerprint, the scheme is too brittle and cannot support v2 recurrence gating.

Evidence pointer: `runs/<run-id>/dispositions.json`, SARIF `partialFingerprints`, and a small manual audit set of repeated P0/P1 findings during ADR 016 rollout.

**Interaction Effects**

This constrains Q3: if SARIF is used, `finding_fingerprint` should map into `partialFingerprints.primaryLocationLineHash` only if line-sensitive, but the durable recurrence hash should live in `partialFingerprints.konsensuFindingFingerprint`.

It also constrains Q2: the same fingerprint must be used whether state is in PR comments, sticky comment, run artifact, or future `.konsensu/dispositions.yml`.

**Open Dependency On User Choice**

The project owner should decide whether file renames should preserve recurrence identity in v1. My recommendation is no: use normalized path in v1 and treat rename-aware matching as v2, because reliable rename tracking requires git history logic and increases implementation surface.

## Q2. Where The Disposition State Physically Lives

**Recommended Answer**

Use a hybrid v1 storage model:

1. Canonical per-run artifact: `runs/<run-id>/dispositions.json`
2. GitHub sticky comment: human interaction and latest PR-visible state
3. No repo-checked `.konsensu/dispositions.yml` in v1

The structured disposition object must be identical across all surfaces:

```json
{
  "finding_fingerprint": "...",
  "state": "accepted-risk | false-positive | fixed | deferred",
  "rationale": "...",
  "expires_at": "2026-06-03T00:00:00Z",
  "owner": "github-login",
  "pr_url": "...",
  "run_id": "...",
  "evidence_links": []
}
```

The sticky comment is not the source of truth; it is an editable/control surface. The run artifact is the canonical v1 record. The future ledger can adopt the same schema without migration of meaning.

**Classification: [value]**

Value trade: prioritize v1 implementation speed, GitHub-native workflow, and no-daemon operation while preserving v2 durability through structured artifacts. Sacrifice: repo-level state is not durable across PRs in the strongest possible sense until v2. That is acceptable because recurrence gating is explicitly observation-only in v1, and run artifacts are sufficient for telemetry and audit replay.

**Interaction Effects**

This supports Q5: `--review-only` can emit the same `dispositions.json` with empty or logging-only dispositions without participating in merge governance.

It also reduces Q4 friction: reviewers do not need to edit YAML in normal PR flow, and meta-review can inspect structured artifacts plus sticky comment rationales.

**Open Dependency On User Choice**

The owner must choose whether `runs/<run-id>/dispositions.json` is committed, uploaded as CI artifact, or both. My recommendation is CI artifact by default, committed only for local research runs or ADR evidence bundles.

## Q3. Manifest Schema

**Recommended Answer**

Use SARIF 2.1.0 as the canonical interchange manifest, with a small konsensu extension object for disposition fields.

Emit:

1. `runs/<run-id>/results.sarif`
2. Optional convenience mirror: `runs/<run-id>/dispositions.json`

SARIF should carry the finding, locations, severity mapping, provider metadata, and fingerprints. The konsensu extension should carry governance fields SARIF does not model cleanly:

```json
"properties": {
  "konsensu": {
    "finding_fingerprint": "...",
    "disposition_state": "deferred",
    "disposition_rationale": "...",
    "expires_at": "...",
    "owner": "...",
    "review_only": false
  }
}
```

Do not invent a custom-only schema for v1. Custom JSON can exist as a developer convenience, but SARIF should be the compliance-facing artifact.

**Classification: [value]**

Value trade: prioritize interoperability, compliance ingest, and tool ecosystem compatibility over unconstrained schema flexibility. Sacrifice: SARIF is verbose and not a perfect native fit for disposition governance. The trade is acceptable because the extension point preserves needed fields while avoiding a proprietary audit format on day one.

**Interaction Effects**

This constrains Q1: fingerprints must be represented in SARIF `partialFingerprints` and repeated in `properties.konsensu.finding_fingerprint`.

It also affects Q2: if SARIF is canonical, `runs/<run-id>/results.sarif` becomes the durable audit artifact, while sticky comments remain workflow UI.

**Open Dependency On User Choice**

The owner should decide whether the custom `dispositions.json` mirror is mandatory in v1. My recommendation: yes, emit it as a thin normalized view because it simplifies tests, local debugging, and future ledger migration.

## Q4. Friction Guardrail Mechanism

**Recommended Answer**

Ship v1 with an LLM grader as signal-only plus mandatory structured rationale validation. Do not gate on meta-review in v1.

Mechanism:

- Parser enforces non-empty rationale, valid state, required expiry for `deferred`, and required evidence link for `fixed` when available.
- LLM grader assigns `rationale_quality`: `substantive | vague | evasive | mismatched`.
- Low-quality rationale creates a warning in the sticky comment and SARIF properties.
- It does not block merge in v1.
- Meta-review is reserved for manual escalation, repeated abuse, or v2 governance.

This avoids the main failure mode: turning disposition into a rubber stamp while also avoiding a heavy process that developers route around.

**Classification: [hypothesis]**

Predicted observation: signal-only grading will identify a meaningful minority of weak rationales, at least 10% of dismissed/deferred P0/P1 findings during early rollout, without increasing merge-blocking friction.

Falsification criterion: if fewer than 5% of rationales are flagged while manual audit finds obvious weak rationales, the grader is ineffective. If reviewer satisfaction drops materially or users bulk-template rationales to satisfy the grader, the mechanism is creating Value-Hacking pressure.

Evidence pointer: SARIF `properties.konsensu.rationale_quality`, sticky comment warnings, and manual audit samples from the first 30-60 days.

**Interaction Effects**

This depends on Q3: SARIF properties need to record grader output so it remains auditable without becoming a hidden model judgment.

It also interacts with Q2: sticky comments should show the warning, but run artifacts must preserve the raw rationale and grader result for later analysis.

**Open Dependency On User Choice**

The owner should decide whether the LLM grader uses only free-tier providers under `kuroboto_zero_cost` or is disabled when no free model is available. My recommendation: disable rather than spend money; Q4 must not break the free-first contract.

## Q5. Interaction With `--review-only` Flag

**Recommended Answer**

Apply disposition at logging-only level under `--review-only`.

`--review-only` should:

- Run reviewers normally.
- Compute fingerprints normally.
- Emit SARIF and `dispositions.json`.
- Mark `review_only: true`.
- Never block, require disposition, add labels, or enforce TTL.
- Optionally include suggested disposition placeholders in the output.

Do not skip the disposition contract entirely. Skipping would create a second, weaker data path exactly where the project needs observation data for v2-ready fingerprints and recurrence analysis.

**Classification: [value]**

Value trade: prioritize consistent evidence shape and telemetry over strict semantic purity of “review-only.” Sacrifice: review-only outputs contain governance-shaped fields even though governance is not enforced. That is acceptable because the fields are explicitly marked `review_only: true` and no merge behavior depends on them.

**Interaction Effects**

This supports Q1 and Q4: review-only runs become valuable fingerprint and rationale-quality calibration data without imposing process.

It also supports Q3: SARIF output remains stable across review-only and enforcing modes, which keeps downstream tooling simple.

**Open Dependency On User Choice**

The owner should decide whether review-only sticky comments are posted by default. My recommendation: no. Emit artifacts locally/CI; post comments only when explicitly requested to avoid PR noise.

# Cross-Question Synthesis

These five answers form a coherent v1 system, not a stitched-together compromise.

The center is a stable evidence contract: every finding gets a durable fingerprint, every run emits SARIF, every disposition is a structured object, and every enforcement decision can be replayed from artifacts. GitHub comments are UI, not durable truth. `--review-only` still produces the same evidence shape, which means observation data accumulates before v2 gates exist.

The system respects the locked ADRs:

- No daemon: all state is artifact/comment/file based.
- Octopus composition boundary: this does not duplicate runtime orchestration.
- Free-first: the LLM grader is optional signal and can be disabled at zero cost.
- Three-round cap and GitHub-native escalation remain unchanged.
- ADR 014 is preserved because SARIF artifacts are auditable merge evidence.
- ADR 015 is honored by separating value decisions from measurable hypotheses.

The main risk is schema overreach: SARIF plus konsensu extensions plus JSON mirror can become heavier than the current repo needs. The mitigation is to make SARIF canonical but keep the custom mirror mechanically derived and test-focused.

# Implementation Sequencing

**Ship in v1, enforced from day 1:**

- P0/P1-only disposition contract.
- Mandatory structured rationale.
- Required `expires_at` for `deferred`.
- Stable `finding_fingerprint` and `finding_instance_id`.
- SARIF 2.1.0 manifest with konsensu extension fields.
- `runs/<run-id>/dispositions.json` mirror.
- Sticky comment as PR interaction surface.
- `--review-only` logging-only mode.

**Ship in v1, instrument only:**

- Recurrence metrics by fingerprint.
- Rationale-quality LLM grader.
- Weak-rationale warnings.
- Cross-run disposition statistics.
- Review-only telemetry.

**Defer to v2:**

- Repo-checked `.konsensu/dispositions.yml`.
- Recurrence-trigger gating.
- Cross-vendor severity floor gating.
- Meta-review as a required dismissal process.
- Rename-aware or deeper semantic fingerprinting.

The v1 test strategy should focus on schema stability, parser enforcement, SARIF validity, and deterministic fingerprint behavior. Governance quality should be measured first, then gated later.

# Disagreement Signal

A security-auditor persona would likely diverge on Q2 and Q4. They would prefer `.konsensu/dispositions.yml` in v1 and mandatory meta-review for P0/P1 dismissals. The value conflict is audit durability and abuse resistance versus implementation speed and developer friction.

A backend-architect persona might diverge on Q3, preferring custom JSON as canonical with SARIF as export. Their argument would be domain-model clarity and simpler internal code. I reject that for v1 because compliance-facing interoperability is valuable immediately, and SARIF extension fields are sufficient.

A product-focused reviewer might diverge on Q5 and skip disposition entirely under `--review-only`. The value conflict is semantic simplicity versus telemetry continuity. I recommend logging-only because v1 needs observation data to validate fingerprints and future recurrence policy without adding merge friction.