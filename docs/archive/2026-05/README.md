# Archive — May 2026

Frozen research artifacts from konsensu's pre-alpha spec-derivation phase.
Moved here from `docs/research/` to keep the active research surface
navigable. Nothing is deleted — `git log --follow` preserves full
provenance.

Two archive waves:

| Wave | Date | Commit | Files |
|---|---|---|---|
| 1 | 2026-05-14 | `72773e5` | 10 per-vendor critique drafts + spec-critique rounds 2-5 |
| 2 | 2026-05-16 | this commit | 18 stable-input research artifacts from STATE.md 5D refactor |

## What's here

### Wave 1 — per-vendor critique drafts (synthesized into `critique-synthesis-v0`)
- `2026-05-03-critique-claude-v0.md`
- `2026-05-03-critique-codex-v0.md`
- `2026-05-03-critique-gemini-v0.md`

`2026-05-03-critique-synthesis-v0.md` stays in `docs/research/` — it's the load-bearing consolidation.

### Wave 1 — per-vendor disposition-discovery drafts (synthesized into `disposition-discover-synthesis-v0`)
- `2026-05-04-disposition-discover-claude-v0.md`
- `2026-05-04-disposition-discover-codex-v0.md`
- `2026-05-04-disposition-discover-gemini-v0.md`

`2026-05-04-disposition-discover-synthesis-v0.md` stays in `docs/research/`.

### Wave 1 — spec-critique rounds (referenced from ADR 019 + hardening spec)
- `2026-05-06-spec-critique-round2-cross-vendor.md`
- `2026-05-06-spec-critique-round3-cross-vendor.md`
- `2026-05-06-spec-critique-round4-cross-vendor.md`
- `2026-05-06-spec-critique-round5-cross-vendor.md`

The synthesis `2026-05-06-spec-critique-cross-vendor.md` (no round number) stays in `docs/research/`.

### Wave 2 — 13-probes / consensus-review v1 stable-input artifacts
- `2026-05-01-13-probes-parameter-evidence-extraction.md` — systematic mapping of probes to v1 design parameters (referenced from v1 spec frontmatter + appendix)
- `octo-research-13-probes-findings.md` — multi-AI literature synthesis via octo workflow

### Wave 2 — consensus-review v1 reflexive-validation arc
- `2026-05-01-cross-check-option-a-evidence.md` — primary research data: cross-vendor adversarial debate on ADR 005 Option A (referenced from ADR 010 + v1 spec §V1 default behavior)
- `2026-05-01-cross-check-implementation-plan-debate.md` — implementation plan adversarial debate
- `2026-05-01-octo-review-revised-plan.md` — 3-voice cross-check of revised plan
- `2026-05-01-paper-arc-reflexive-validation.md` — workshop/preprint material on the reflexive-validation arc

### Wave 2 — baselines and proto plans
- `2026-05-01-v0-mini-baseline-bugsinpy.md` — BugsInPy detection study template (never populated)
- `2026-05-02-openrouter-proto-vs-zero-cost-cli-plan.md` — comparison plan that became ADR 013

### Wave 2 — 2026-05-03 snapshot artifacts
- `2026-05-03-master-dossie.md` — pt-BR project summary snapshot
- `2026-05-03-octopus-context-prototype-payload-v0.md` — Scope B prototype dev workflow (informs ADR 014)
- `2026-05-03-orthogonality-proof-results.md` — first empirical signal of orthogonality

### Wave 2 — define / per-vendor disposition drafts (synthesized into `disposition-define-synthesis-v0`)
- `2026-05-04-disposition-define-claude-v0.md`
- `2026-05-04-disposition-define-codex-v0.md`
- `2026-05-04-disposition-define-gemini-v0.md`

`2026-05-04-disposition-define-synthesis-v0.md` stays in `docs/research/`.

### Wave 2 — external review + ADR audit
- `2026-05-04-external-review-external-review.md` — Stage 1 external review (referenced from ADRs 002/004/006/016/017)
- `2026-05-04-adr-audit-pre-016.md` — pre-ADR-016 audit (ADR 016 has since landed)

### Wave 2 — abandoned pilot
- `2026-05-09-cloud-free-only-poealtcrafter-pilot.md` — skeleton, never populated

### Wave 2 — run log
- `octo-synthesize-run.log` — raw log

## Why move them

These docs are stable inputs to specs and ADRs that are now locked. They are
referenced (path-updated to point here), but not actively edited. Keeping them
in `docs/research/` made the active surface harder to navigate — pre-Wave 2
research/ had 27 files including ~150K of round-by-round critique that's no
longer modifiable without a new ADR.

After Wave 2, `docs/research/` holds 11 files (vs 27): only load-bearing
synthesis docs + active hypothesis-test reports + the ground-truth-labels
asset.

## Finding things

- `git log --follow docs/archive/2026-05/<file>` — full history including the
  pre-archive path
- Inbound references in the live tree: `git grep '<filename>'`
