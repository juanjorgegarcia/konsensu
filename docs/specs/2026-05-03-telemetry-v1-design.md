# Telemetry v1 Design

**Date:** 2026-05-03
**Status:** Draft

## Context

konsensu needs provider-level and run-level observability before tuning quorum,
calibration, and cost/performance tradeoffs. Telemetry v1 records local JSONL
spans with OpenTelemetry-compatible `gen_ai.*` attributes without introducing a
daemon, external collector, or network dependency.

## Decision

Add `lib/telemetry.ts` with `recordSpan(runId, span)` that appends one JSON
object per line to `runs/<run_id>/telemetry.jsonl`.

Emit two span classes:

- `review-provider`: one span per provider invocation from `parallelDispatch`.
- `run-total`: one final orchestrator span from `consensus-review.ts`.

Telemetry is a side channel. A telemetry write failure must never crash the
review pipeline, but failures should be logged so missing data is visible.

## Schema

Each span records:

- `trace_id`: current `runId`.
- `span_id`: short random id.
- `name`: span class.
- `start_time` / `end_time`: ISO timestamps.
- `attributes`: `gen_ai.*` usage/model fields plus `konsensu.*` run, round,
  reviewer, finding-count, and token-estimation fields.

Token counts are placeholders in v1. They are marked with
`konsensu.tokens_estimated` until provider-specific usage parsing exists.

## Non-Goals

- No external OpenTelemetry exporter.
- No cost calculation.
- No prompt or source-code capture in telemetry.
- No blocking behavior when telemetry cannot be written.

## Test Plan

- `test/telemetry.test.ts` verifies JSONL creation and append semantics.
- Existing dispatch tests continue to cover review execution with telemetry as
  non-blocking side-effect.
- `bun run type-check` validates the telemetry schema against `TelemetrySpan`.
