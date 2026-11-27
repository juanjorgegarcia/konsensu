# konsensu — Claude Code project context

> Auto-loaded by Claude Code when you `cd` into this repo. Keep terse —
> long context costs tokens every turn.

## What this project is

A research programme on whether cross-vendor LLM panels actually help with code
review — and, if so, at which layer. It started as a product with research as a
backbone; the evidence gathered 2026-09-12/13 inverted that. The review pipeline
itself is commodity (Mozilla.ai's Star Chamber, 2ndOpinion, agent-pragma all ship
fan-out + structured findings + agreement tiers, none publishing evaluation numbers).

**Status:** pre-alpha. Current deliverable is a registered report targeting
**MSR 2027 Registered Reports — Stage 1 due 20 Nov 2026, 6 pages strict**, with
Stage 2 to EMSE by 30 Sep 2027.

The two original claims, stated honestly:

- **Agreement as a trust signal.** The mechanism it depends on — independent models
  make independent errors, so agreement implies correctness — fails in two adjacent
  domains (Kim et al., ICML 2025, on general benchmarks; Kohli on NLI classification).
  Neither studies code review. Nobody has tested it directly here, including us.
- **The cross-lineage union finds more real bugs (+444% unique P0/P1, Spec R H1).**
  Untested. This is the claim under test, not a result. Do not cite it as established.

## Read before changing anything

1. [`docs/research/2026-09-13-registered-report-protocol-v0.md`](docs/research/2026-09-13-registered-report-protocol-v0.md)
   — the four research questions, the analysis plan, what kills what
2. [`docs/research/2026-09-12-prior-art-and-thesis-status.md`](docs/research/2026-09-12-prior-art-and-thesis-status.md)
   — what the literature says, verified, with a calibration record of retracted claims
3. [`docs/learning/`](docs/learning/) — method lessons with the evidence that produced them
4. [`docs/adr/`](docs/adr/) — **four** live decision records (011, 012, 015, 018).
   Seventeen others were archived 2026-09-13 to `docs/archive/adr/`; the README carries
   the manifest. Archived ADRs are history, not authority — do not cite them as binding.
5. [`README.md`](README.md) — what konsensu IS / IS NOT
6. [`docs/00-journey.md`](docs/00-journey.md) — kuroboto → konsensu pivot story

## How the system behaves (facts, not authority)

These describe what the code does. They are here because this file is read every
session and the ADRs were not. Change them if the evidence says so — no document
grants them standing.

- **No daemon.** Thin CLI plus slash commands. Nothing listens on a port.
- **konsensu owns CLI invocation.** Seven dispatchers call `claude -p`, `codex exec`,
  `gemini -p`, `ollama`, OpenRouter HTTP directly — never via Octopus `probe-single`,
  which has four documented silent-failure modes on Windows.
- **3-round review→fix cap**, manual escalation on halt via GitHub label plus sticky
  comment. No custom listener.
- **Preflight gate before dispatch.** `lib/preflight.ts` plus `lib/structural-quorum.ts`.
  ⚠ `.konsensu/structural-quorum.json` currently requires anthropic + openai + google;
  `codex` is broken on the removed `--full-auto` flag and `gemini` was retired for
  individuals 2026-06-18, so **the gate cannot pass and new dispatch runs are blocked.**
- **Free-first by default** (`zero_cost` preset, bundled at `config/lineages.zero-cost.json`,
  override with `KONSENSU_LINEAGES_PATH`). This governs the product default, not the
  evaluation harness — research runs buy whatever compute the comparison needs.
- **Verification must execute.** A fix is not accepted because reviewers approve the
  diff; it needs an artifact that fails before and passes after. Still binding — ADR 012.
- **Self-validation is prohibited as evidence.** konsensu-on-konsensu runs are
  operational dogfood, never a published number. Still binding — ADR 011, and its
  2026-05-01 date is a pre-registration asset for the paper.
- **Disposition policy and accountability primitives do not exist.** ADRs 016 and 017
  specified them; `grep -r "disposition\|sarif\|audit_trail" lib/` returns nothing.
  Both are archived. Do not write code that assumes they are there.
- **Provenance fields must be measured or null.** Never record a parameter the code did
  not send. `invocation_params` is nullable for exactly this reason.

## Known-bad, do not trust

- **`severity_attrs` taxonomy is degenerate.** Over 1687 findings: `code_path_type`
  54.2% "other", `specificity` 72.3% "high", `category` 57.7% "logic" with 65% of those
  matching no standard defect class. Only `scope` carries signal.
- **Titles are unhashable.** They name project-specific symbols, which is why the
  current content-hash identity function merges at 0.4%.
- **`review-code-v1.0.md` asks for a free-text description and no class label**, and
  lists `category` and `code_path_type` on adjacent lines, which is why models leak
  enum values between the two fields. The prompt is ours and is not settled.

## Conventions

- Specs: `docs/specs/YYYY-MM-DD-<topic>-design.md`
- Research: `docs/research/YYYY-MM-DD-<topic>.md`
- ADRs: `docs/adr/NNN-<kebab-case-headline>.md`. Four live records. Correct one in
  place with a dated note saying what changed and why; a new ADR is a last resort,
  not the default. The old append-only-supersede-via-new-ADR convention produced 21
  documents of which 17 bound nothing — prefer editing this file over writing another.
- Octopus patches: `docs/octopus-patches/YYYY-MM-DD-<topic>.md` with diffs +
  re-application procedure (patches get clobbered on plugin update)
- Commits: lowercase type prefix (`docs:`, `feat:`, `fix:`) and the **why**
  beats the **what** in the body
- User language: pt-BR ok, English technical terms ok, terse responses
  preferred. Explanatory output style on — include `★ Insight` blocks.

## Active session continuity

`.remember/remember.md` (gitignored) holds session-local handoff state. Read it
on resume if working on the consensus-review v1 spec — the bigger structured
deliverables are in `docs/research/` and committed.
