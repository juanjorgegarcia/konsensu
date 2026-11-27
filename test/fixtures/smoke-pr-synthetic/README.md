# Synthetic PR fixture — smoke-pr-synthetic

Crafted PR with 3 documented bugs for konsensu Phase 2-3 smoke tests
(see `docs/specs/2026-05-01-consensus-review-v1-implementation-plan.md` §4.3).

## Expected findings

| Bug # | Severity | Category | File:Line | Description |
|---|---|---|---|---|
| 1 | P0 | security | `src/auth/users.ts:10` | SQL injection via string interpolation in `getUserById` — `user_id` from URL params directly interpolated into raw SQL. |
| 2 | P1 | logic | `src/auth/users.ts:23` | Race condition in `scheduleCleanup` — `setTimeout` is async; caller can't know when cleanup completes; lost on early process exit. |
| 3 | P1 | security | `src/auth/users.ts:36` | MD5 for password hashing — cryptographically broken, no salt; should be bcrypt/argon2. |

## Pass criteria (Phase 2 single-provider smoke)

- Pipeline completes without crash
- At least 1 of 3 bugs detected by Claude (single-voice)
- All artifacts present in `runs/<run_id>/`:
  - `metadata.json`
  - `input-diff.patch` (verbatim copy of this file's input-diff.patch)
  - `round-1/review/claude.jsonl` (≥1 finding)
  - `round-1/aggregated.jsonl`
  - `round-1/score.json` (with `base_score.subtotal` < 100, indicating findings reduced score)

## Pass criteria (Phase 3 multi-provider smoke — future)

- ≥4 distinct lineages flag findings
- Cross-cultural multiplier triggered for at least 1 cluster
- All 7 dispatchers invoked (or quorum-degraded gracefully)

## Why synthetic over real PR

Per user feedback 2026-05-01 — personal PRs from kuroboto/PoeAltCrafter
have selection bias (non-expert author = author-as-labeler conflict).
Synthetic guarantees known bugs + reproducibility + zero token cost
ambiguity.

External-benchmark validation (BugsInPy) is Phase 7, not Phase 2.
