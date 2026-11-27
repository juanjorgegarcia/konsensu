# konsensu — STATE

> **5D synthesis.** Reviewer entry point: read this first, then drill into linked
> docs. Last updated: 2026-05-16.
> Convention: every PR that changes architecture/specs/impl bundles a STATE.md
> update (see §Maintenance notes).

## TL;DR

konsensu is a cross-vendor LLM **evidence trust gate** for AI-generated code:
dispatches the same review to a structurally diverse council (Western frontier
+ Eastern open-weights), reconciles findings, runs deterministic fix-oracle,
surfaces auditable evidence so an engineer can sign the PR with civil-engineer-like
liability. Pre-alpha, docs-first, $0 marginal cost (free-first preset). Core
pipeline + Verdict V2 deliberator shipped in v0.2.0; next deliverable is M4
calibration corpus + cross-repo oracle decision.

## Reading order

1. [`README.md`](../README.md) — 1-page elevator pitch
2. [`docs/intro/2026-05-konsensu-pitch.md`](intro/2026-05-konsensu-pitch.md) — full pitch deck
3. [`docs/00-journey.md`](00-journey.md) — kuroboto → konsensu pivot story
4. [`docs/adr/README.md`](adr/README.md) — 21 ADRs indexed
5. **This file** — current state, gaps, drift map

## Timeline

```
2026-04        ●─── kuroboto (mobile harness, pivoted away)
2026-04-30     ●─── Anthropic ships commodity — pivot decision
2026-05-01     ●─── Discover: 13 probes + synthesis + v1 spec drafted
2026-05-03     ●─── Define: ADRs 014/015 + cross-vendor critique
2026-05-04     ●─── External review (an external reviewer) → ADRs 016/017 + amend 002/004/006
2026-05-06     ●─── Spec hardening (5 critique rounds → input-quality-hardening)
2026-05-09     ●─── Build wave: fleet preflight, cron, PoeAltCrafter pilot
2026-05-10     ●─── Verdict V2 spec + ADR 021 + 6-hypothesis product-direction synthesis
2026-05-11     ●─── v0.1.0 + v0.2.0 ship (V2 trio: PR-A #48, PR-B #50, PR-C #53)
2026-05-12     ●─── Spec A (modality) + Spec B (devil-advocate) + Spec C (convergence-as-signal)
2026-05-14     ●─── Infra pivot: Hetzner ARM64 runner spec + ADR 002 subscription-CLI taxonomy
2026-05-16     ●─── Hetzner runner live, ARM64 CI validated, STATE.md 5D refactor (this commit)
```

Granular events live in `git log --oneline` and in each spec/ADR §Update history.

## §Goal

konsensu's defensible moat is **agent-agnostic cross-lineage consensus**.
Spec R H1 study (2026-04-30, kuroboto repo) validated +444% unique P0/P1
cross-lineage findings vs Anthropic-only baseline at $0 marginal cost.
Anthropic cannot ship cross-lineage by commercial conflict.

Success = engineers sign AI-generated PRs with stamped-blueprint-grade assurance.
Scope-2026: PR-review communities (Rust RFCs, Python PEPs, K8s KEPs).

## §Discover (research)

Live load-bearing artifacts in [`docs/research/`](research/):

| Artifact | Role |
|---|---|
| [`cross-vendor-trust-survey-findings.md`](research/cross-vendor-trust-survey-findings.md) | Foundational 13-probe literature survey + research-gap map |
| [`2026-05-01-cli-and-model-inventory.md`](research/2026-05-01-cli-and-model-inventory.md) | Runtime ground truth — what CLIs/models exist |
| [`2026-05-01-consensus-review-v1-discover-synthesis.md`](research/2026-05-01-consensus-review-v1-discover-synthesis.md) | Multi-vendor synthesis informing v1 spec |
| [`2026-05-03-critique-synthesis-v0.md`](research/2026-05-03-critique-synthesis-v0.md) | Per-vendor critique consolidation |
| [`2026-05-04-disposition-discover-synthesis-v0.md`](research/2026-05-04-disposition-discover-synthesis-v0.md) | Disposition policy discover-phase |
| [`2026-05-04-disposition-define-synthesis-v0.md`](research/2026-05-04-disposition-define-synthesis-v0.md) | Disposition policy define-phase (→ ADR 016) |
| [`2026-05-06-spec-critique-cross-vendor.md`](research/2026-05-06-spec-critique-cross-vendor.md) | 5-round critique on input-quality-hardening spec |
| [`2026-05-10-product-direction-hypothesis-tests.md`](research/2026-05-10-product-direction-hypothesis-tests.md) | 13-perspective × 6-hypothesis synthesis |
| [`2026-05-10-six-hypothesis-pivot-report.md`](research/2026-05-10-six-hypothesis-pivot-report.md) | Web-research companion to product direction synthesis |
| [`2026-05-10-verdict-v2-comparison-framework.md`](research/2026-05-10-verdict-v2-comparison-framework.md) | V1↔V2 empirical comparison harness + §7 N=10 |
| [`ground-truth-labels.json`](research/ground-truth-labels.json) | Asset used by orthogonality study |

18 frozen-input research artifacts archived 2026-05-16. See
[`docs/archive/2026-05/README.md`](archive/2026-05/README.md) §Wave 2 for the
catalog (`git log --follow` for full provenance).

## §Define (ADRs + specs)

**21 ADRs** (001-021) — see [`docs/adr/README.md`](adr/README.md) for status,
titles, and supersession notes.

**Specs** (16 files in `docs/specs/`):

| Spec | Status | Notes |
|---|---|---|
| [`consensus-review-v1-design.md`](specs/2026-05-01-consensus-review-v1-design.md) | Active foundation (amended-in-parts) | Update inline; amendments captured below |
| [`consensus-review-v1-implementation-plan.md`](specs/2026-05-01-consensus-review-v1-implementation-plan.md) | Mostly historical | Phases 1-8 in `main` |
| [`telemetry-v1-design.md`](specs/2026-05-03-telemetry-v1-design.md) | Active draft | OTel-shaped JSONL spans |
| [`consensus-review-input-quality-hardening.md`](specs/2026-05-06-consensus-review-input-quality-hardening.md) | Active v1.3.x | Dispatcher dual-channel + structural quorum + fleet preflight + self-heal |
| [`fleet-preflight-design.md`](specs/2026-05-09-fleet-preflight-design.md) | Implemented PR #32 | ADR 020 companion |
| [`self-hosted-runner-init-design.md`](specs/2026-05-09-self-hosted-runner-init-design.md) | Phase 1+1b shipped PR #54/#57; 2-4 open | `konsensu init` CLI |
| [`arbiter-deliberation-redesign.md`](specs/2026-05-10-arbiter-deliberation-redesign.md) | Shipped v0.2.0 | PR-A #48 + PR-B #50 + PR-C #53 |
| [`m4-deliberator-efficiency-design.md`](specs/2026-05-11-m4-deliberator-efficiency-design.md) | Spec shipped PR #55; corpus build in progress | M4 calibration framework |
| [`convergence-as-signal-design.md`](specs/2026-05-12-convergence-as-signal-design.md) | Shipped PR #67 | Spec C — supersedes convergence-downgrade rule |
| [`modality-routing-design.md`](specs/2026-05-12-modality-routing-design.md) | Shipped PR #68 | Spec A — per-input-class prompt dispatch |
| [`devil-advocate-round-design.md`](specs/2026-05-12-devil-advocate-round-design.md) | Locked, impl blocked on PR #69 | Spec B — optional advocate round |
| [`runner-host-platform-design.md`](specs/2026-05-14-runner-host-platform-design.md) | Implemented Hetzner CAX21 ARM64 | Spec + 7-PR impl plan; PRs 1-3 merged |
| [`cloud-runner-provisioning-design.md`](specs/2026-05-14-cloud-runner-provisioning-design.md) | Draft, partially superseded | §7 superseded by hcl-exporter-track-b |
| [`hcl-exporter-track-b-design.md`](specs/2026-05-15-hcl-exporter-track-b-design.md) | Draft | Track B — supersedes cloud-runner §7 |
| [`review-tone-design.md`](specs/2026-05-16-review-tone-design.md) | Shipped PR #108 | **Tone axis** (L1 only — render-layer transform on sticky / arbiter bubble / check-run). `--tone caveman` opt-in via CLI/TOML. L2/L3 explicitly out of v1 scope per empirical compression data 2026-05-16. |
| [`track-1-vm-preflight-design.md`](specs/2026-05-18-track-1-vm-preflight-design.md) | Draft (audit-only) | Hetzner VM gap-audit workflow + remediation matrix for Track 1 (BugsInPy baseline + V1↔V2 N>1 + M4 extract). Dispatch workflows follow in subsequent PRs. |

### Supersession matrix

| Original | Superseded-by | Date | Trigger |
|---|---|---|---|
| ADR 004 invocation clause | ADR 009 | 2026-05-01 | 4 silent-failure modes in probe-single |
| ADR 005 arbiter timing | ADR 021 (Verdict V2 per-round) | 2026-05-10 | Verdict V2 redesign |
| ADR 005 auto-fix default | ADR 005 §Update 2026-05-11 (opt-in via `--enable-autofix`) | 2026-05-11 | Auto-fix-as-opt-in |
| ADR 005 deliberator gate (`!effectiveReviewOnly`) | ADR 021 §Update 2026-05-12 (per-round firing) | 2026-05-12 | PR #69 |
| Convergence-downgrade rule (PR #34) | convergence-as-signal (Spec C, PR #67) | 2026-05-12 | Preprocessing-as-evidence principle |
| `prompts/review-v1.0.md` (single prompt) | modality-routing (Spec A, PR #68) | 2026-05-12 | Per-input-class dispatch |
| spec v1 §1.1 step 2 (Fan-out prompt) | modality-routing | 2026-05-12 | Per-modality routing |
| ADRs 002/004/006 (pre-the reviewer framing) | §Update 2026-05-04 (Reviewer H1/H2/H3) | 2026-05-04 | External review |
| ADRs 002/004/006/016/017 (pre-13-perspective) | §Update 2026-05-10 (cross-vendor synthesis) | 2026-05-10 | Product-direction synthesis |
| `2026-05-14-cloud-runner-provisioning-design.md` §7 | `2026-05-15-hcl-exporter-track-b-design.md` | 2026-05-15 | Track B graduation |

## §Develop (implementation)

`lib/` has 39 modules. See [`docs/00-journey.md`](00-journey.md) §"Phase 7" for
inventory. Subsystem map:

| Subsystem | Spec | Code | Status |
|---|---|---|---|
| Multi-vendor review pipeline | v1 §2 | `lib/dispatch-*.ts` × 7 | ✅ |
| Aggregation + dedupe | v1 §2.3 | `lib/consolidate.ts` | ✅ |
| Lineage quorum | hardening + ADR 020 | `lib/structural-quorum.ts` | ✅ |
| Score + plateau halt | ADR 005 + 010 | `lib/score.ts`, `lib/loop.ts` | ✅ |
| Convergence-as-signal (Spec C) | 2026-05-12 (PR #67) | `lib/convergence-metadata.ts` | ✅ |
| Modality routing (Spec A) | 2026-05-12 (PR #68) | `lib/modality.ts` | ✅ |
| Validate-fix oracle | ADR 012 + v1 §4.10 | `lib/verify-fix.ts` | ⚠️ in-repo only (Gap #1) |
| Arbiter / Verdict V2 deliberator | spec 2026-05-10 + ADR 021 | `lib/arbiter.ts` | ✅ v0.2.0 |
| Self-heal L1 | self-heal-design (PR #33) | `.konsensu/proposals/` | ✅ |
| Cron auto-review | PR #35 + PR #39 | `scripts/auto-review-poealtcrafter.sh` | ✅ |
| Fleet preflight | spec 2026-05-09 + ADR 020 | `lib/preflight.ts` | ✅ |
| Diagnostics-as-IP | ADR 018 | `runs/<id>/telemetry.jsonl` | ✅ |
| Cloud-free CI workflow | PR #37 | `.github/workflows/` | ✅ |
| `konsensu init` runner CLI | 2026-05-09 spec | argv + flags (PRs #54/#57) | ⚠️ Phase 2-4 open (Gap #4) |
| M4 deliberator efficiency catalog | 2026-05-11 spec (PR #55) | `scripts/extract-deliberator-record.sh` + corpus | ⚠️ corpus build ongoing |
| Devil-advocate round (Spec B) | 2026-05-12 spec | not started | Blocked on PR #69 |
| Octopus integration modes 1-4 | ADR 014 | none built | ❌ |
| Self-hosted ARM64 runner (Hetzner) | 2026-05-14 spec | `jjg-runner-arm-1` live | ✅ (5 PRs this session) |

### In-flight

| # | Branch | Status |
|---|---|---|
| 69 | `feat/deliberator-per-round` | Decouple V2 from autofix gate + per-round firing (ADR 021 §Update). Unblocks Spec B impl. |
| 60 | `release-please--branches--main--components--konsensu` | chore(main): release 0.3.0. Bundles ~12 merged PRs since v0.2.0. |

## §Deliver

| Tag | Date | Bundle |
|---|---|---|
| `v0.1.0` | 2026-05-11 | First numbered release post-pre-alpha |
| `v0.2.0` | 2026-05-11 | Verdict V2 trio (PRs #48 + #50 + #53) + ADR 021 |
| `v0.3.0` | open (PR #60) | Spec A + Spec C + init-cli Phase 1+1b + M4 spec + V2 §7 + ARM64 CI migration |

## §Learnings

**Survived:**
- ADR 001 (cross-vendor consensus as headline) — H1 +444% replicated; reframed as DUAL-AXIS in 2026-05-04 the reviewer refinement
- ADR 003 (no daemon, thin CLI) — never challenged
- ADR 005 3-round cap + manual escalation — preserved through V2 redesign
- Free-first default ($0 marginal) — preserved as v0/v1 tactical (per ADR 002 §Update 2026-05-04 temporal scope)
- Reflexive validation discipline — multiple ADR amendments cite cross-vendor critique data

**Superseded / amended (positive learning):**
- Auto-fix as default flipped to opt-in (ADR 005 §Update 2026-05-11) after dogfooding
- Convergence-downgrade rule → convergence-as-signal (preprocessing-as-evidence principle generalized)
- Single-prompt → modality routing (per-input-class dispatch)
- Arbiter end-of-run binary gate → per-round deliberator (Verdict V2)
- ADRs 002/004/006 broad framings refined with §Update temporal-scope / scope-clarification / dual-axis-trust blocks after external review

**Falsified:**
- H6 (interaction nets / HVM substrate for deliberation) — falsified 2026-05-10 via 8/10 cross-vendor convergence + academic persona. Double Diamond integration framing remains valuable for context-pack and review-import modes only.

**Process learning:**
- Doc-sprawl is real. Wave 1 archive (2026-05-14, 72773e5) moved 10 frozen artifacts; Wave 2 (this commit) moves 18 more — see §Drift.
- Pre-push hook (PR #99) catches `TS2532` errors that `bun test` alone misses — TypeScript strict-mode + JIT transpile divergence.

## §Drift / archive

Two archive waves keep `docs/research/` navigable. Frozen ≠ deleted —
`git log --follow` preserves full provenance, inbound refs were path-rewritten.

| Wave | Date | Commit | Files | Where |
|---|---|---|---|---|
| 1 | 2026-05-14 | `72773e5` | 10 (per-vendor critique drafts + spec-critique rounds 2-5) | `docs/archive/2026-05/` |
| 2 | 2026-05-16 | this commit | 18 (stable-input research from STATE.md 5D refactor) | `docs/archive/2026-05/` |

Full catalog: [`docs/archive/2026-05/README.md`](archive/2026-05/README.md).

After Wave 2, `docs/research/` holds **11 files** (was 27 pre-Wave-2; reduced ~60%).

## §Open gaps (status 2026-05-16)

1. **Cross-repo oracle gap** — `lib/verify-fix.ts` only fires in-repo. Cross-repo runs lose oracle. Direction undecided (clone target on CI / accept review-only / hybrid). Blocks init CLI Phase 2-3 but not V2 default-flip or M4. Open since 2026-05-10.
2. **Verdict V2 default-flip** — PR #58's N=10 first-pass not sufficient signal. Need N>1 replication + per-arbiter cost capture + action-signal telemetry. M4 (PR #55) upstream.
3. **Init CLI Phase 2** — Workflow YAML emission. Needs V2-aligned design (modality enum first-class via PR #68; `--use-verdict-v2` handling). Intersects ARM64 cloud runner migration (now live, this session).
4. **Double Diamond integration** (ADR 014) — All 4 modes zero-built. H6 falsification dropped the formal-substrate angle; context-pack and review-import modes still valid.
5. **Spec doc convention** — when is a spec doc mandatory vs an inline section in an existing one? Unresolved.
6. **Open GH issues** — #12 (Octopus context-pack integration), #16 (GHA auto-trigger; partially served by self-hosted runner + local Sonnet hook), #21 (OpenRouter free-pool rate limit stall; substitution shipped but full reachability unconfirmed).
7. **GHA `claude-review` workflow deprecated** — RESOLVED 2026-05-16 — workflow removed in PR #103; PR review covered by `caveman-review.yml` (PR #101, $0 marginal subscription path) + local Sonnet hook for ad-hoc.
8. **STATE.md per-PR update discipline** — automation deferred. Currently manual per-commit. Tracked as follow-up to this 5D refactor.

## §Maintenance notes

- **Per-PR update convention** — every PR that materially changes architecture/specs/impl bundles a STATE.md update in the same commit. New ADRs/specs/research files MUST appear in their index section.
- **Sprawl-control rule** — before creating a new ADR/spec, check whether the content fits as a `### Update YYYY-MM-DD` block in an existing one. New documents are for genuinely new architectural surface area, not for amendments.
- **Archive convention** — when an artifact becomes stable-input to a locked ADR/spec, `git mv` to `docs/archive/YYYY-MM/`, update archive README, rewrite inbound refs. Mirror pattern from commit `72773e5` (Wave 1).
- **Follow-up: automation** — `scripts/docs-status.ts` + frontmatter `status:` enum + pre-push or post-merge hook to refresh STATE.md indexes are deferred to a separate spec. Goal: STATE.md updates become mechanical, not heroic.
