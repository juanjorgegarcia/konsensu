# Provenance honesty — never record a parameter you did not send

**Date:** 2026-09-13

## What

Metadata describing how a result was produced must describe what actually
happened. A hardcoded plausible-looking value is worse than an absent one,
because it survives review by looking correct.

## Why it mattered

Every one of konsensu's 1687 findings carried
`invocation_params: { temperature: 0.0, max_tokens: 4096, seed: null }`,
commented in `lib/types.ts` as "deterministic-replay metadata". No dispatcher
sent any of it. Published, that would have shipped 1687 false claims about
provenance — the same artifact-integrity failure this project just docked two
papers for.

## Evidence

Audited 2026-09-13 across all seven dispatchers:

- Five spawn a command-line tool with no temperature flag, e.g.
  `spawn("claude", ["-p", "--model", model, "--print"])` in
  `lib/dispatch-claude.ts`.
- `lib/dispatch-openrouter.ts` request body is
  `{ model, messages, stream, ...reasoningCfg }` — no temperature, no max_tokens.
- `lib/dispatch-ollama.ts` request body is `{ model, prompt, stream: true }`.

The two dispatchers that *could* have set it — both HTTP APIs that accept the
field — did not.

Fix: `InvocationParams` fields are now `number | null`; all dispatchers and the
fallback in `lib/parallel-dispatch.ts` record `null`, meaning "konsensu did not
send this; the provider default applied". Type-check clean, 686 tests pass.

Originally surfaced as a single line (`lib/dispatch-claude.ts:93`). The audit
found it in seven files. Worth remembering that a defect first seen in one
place is rarely in one place.

## Theoretical parallel

Provenance in scientific workflow systems — W3C PROV, and the reproducibility
literature's distinction between the *recorded* and the *enacted* configuration.
Also ADR 017's accountability primitives, which make the audit trail
non-strippable.

## How to apply it

Any field describing how a result was produced is either measured at the call
site or `null`. Never a default, never a plausible constant. If a value cannot
be observed, the schema must permit saying so.

## What would falsify it

If a provider's documented default were guaranteed stable and published, a
recorded default would be defensible. No provider here offers that guarantee,
and CLI defaults change between versions without notice.
