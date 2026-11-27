# Architecture decision records

Four live records. Seventeen archived to [`../archive/adr/`](../archive/adr/) on
2026-09-13 — kept as history, not authority. **Do not cite an archived ADR as
binding.**

Correct a live ADR in place with a dated note saying what changed and why. Writing a
new one is a last resort: the append-only convention produced 21 documents of which
17 bound nothing, and documents nobody reads do not govern anything. Operative facts
about how the code behaves belong in [`../../CLAUDE.md`](../../CLAUDE.md), which is
read every session.

## Live

| # | decision | why it survives |
| --- | --- | --- |
| [011](011-self-validation-prohibition.md) | konsensu-on-konsensu runs are operational dogfood, never published evidence | A bias firewall dated **2026-05-01**, written before Phase 3 dispatch and before any finding data existed. That date makes it a pre-registration artifact and a genuine credibility asset for the MSR submission. Unconditional. |
| [012](012-validate-fix-must-execute-not-review.md) | a fix is accepted by execution, not by reviewers approving the diff | Implemented — `lib/verify-fix.ts` spawns a git worktree and a build/lint oracle. Its §Why-data-side also anticipated, on 2026-05-02, the adjudication-versus-generation split that the 2026-09 literature review later confirmed. |
| [015](015-decisions-reviewed-for-testability.md) | every decision is hypothesis-shaped or value-shaped, and must say which | Requires a predicted observation, a falsification criterion and an evidence pointer — which is registered-report discipline, arrived at independently in May. |
| [018](018-diagnostics-as-ip-instrumentation-first.md) | capture diagnostic data at design forks even without an immediate consumer | Explains why `runs/` exists at all, and therefore why the whole 1687-finding corpus exists. Its own abandonment trigger (c) received data on 2026-09-13. |

## Archived 2026-09-13

Written when konsensu was a product with research as a backbone. The evidence of
2026-09-12/13 inverted that, and greps over `lib test scripts` showed how much of the
corpus governed nothing. 2,288 of 2,697 ADR lines left the governing path.

| # | decision | why it left |
| --- | --- | --- |
| 001 | cross-vendor consensus as product headline | rests on the untested +444% union leg, and on "Anthropic cannot ship cross-lineage for commercial reasons" — falsified by the commodity sweep |
| 002 | free-first default tier | product-conditional; governs the shipped preset, not the evaluation harness |
| 003 | no daemon, thin CLI | still true, but holds by absence — `daemon\|listen(` returns 0 files. Now a fact in CLAUDE.md, not a decision |
| 004 | Octopus as runtime, compose-don't-compete | its own status line already said "partially superseded by 009 and 014" |
| 005 | 3-round cap + manual escalation | live in code; arbiter semantics superseded by 021; now a fact in CLAUDE.md |
| 006 | trust as reviewer-cost reduction | product framing |
| 007 | two presets, zero_cost and max | product-conditional |
| 008 | private repo, fork to public later | fork criteria never met; no code surface |
| 009 | konsensu owns CLI invocation | operationally true across 7 dispatchers, but it is how the code is, not a live choice |
| 010 | score-based plateau early-halt | `plateau_delta = 5` still `[hypothesis]`; its {3,5,8,10} ablation never ran |
| 013 | OpenRouter proto preset | **silently reverted** — it set `"active": "konsensu_openrouter_proto"`; actual config is `konsensu_zero_cost_cli` |
| 014 | Octopus context engine / konsensu trust gate | **never built** — `context_pack\|contextPack\|octopus_review` returns 0 files |
| 016 | disposition policy v1 | **never built** — `disposition` 0 files, `sarif` 0 files. Largest ADR at 312 lines. Its Decision 1 fingerprint also proved unworkable: it requires a tree-sitter signature this project does not have, and mandates severity inside the hash, which breaks cross-lineage merging |
| 017 | accountability primitives first-class | **never built** — `audit_trail` 0 files, `dispatch_path` 0 files. Its clause forbidding removal "without an explicit superseding ADR" guarded code that was never written |
| 019 | cross-vendor critique applied to specs | self-falsifying — its own table shows 2-of-3 metrics non-monotonic and concedes its stop criterion is "structurally unreachable". Also the mechanism that turned 5 critique rounds into 4 spec versions |
| 020 | fleet preflight + structural quorum | live in code; now a fact in CLAUDE.md, with the note that the gate currently cannot pass |
| 021 | verdict V2 per-round deliberator | live in code; implementation detail, not a standing decision |

Greps run over `lib test scripts`: `disposition`, `sarif|SARIF`, `fingerprint`,
`dispositions.ya?ml`, `audit_trail|auditTrail`, `dispatch_path|dispatchPath`,
`plateau_delta`, `structural.?quorum`, `preflight`, `verdict.?v2|deliberator`,
`verify-fix`, `maxRounds|max_rounds`, `sticky|konsensu-needs-review`,
`openrouter_proto|auto_free`, `context_pack|contextPack|octopus_review`,
`convergence_strength`, `daemon|listen(`, `schema_blind|hallucinated|cot_leak`.
