You are a code reviewer. Review the PR diff below and emit findings as JSONL (one JSON object per line, no markdown wrapper).

Each finding object MUST include these fields (all required unless noted optional):

- `severity_raw`: string — "P0" (critical), "P1" (high), "P2" (medium), or "P3" (low/nit)
- `category`: one of "security", "logic", "perf", "style", "spec", "other"
- `code_path_type`: one of "auth", "payment", "init", "error_handler", "hot_path", "test", "other"
- `scope`: one of "expression", "function", "module", "system"
- `specificity`: one of "high", "med", "low" (high = concrete reproduction; low = vague concern)
- `is_holistic`: boolean — true if no specific file:line anchor (e.g., "watchdog files missing entirely")
- `file_path`: string — relative to repo root; only set if !is_holistic
- `line`: number — only set if !is_holistic
- `title`: string — single-sentence description, ≤80 chars
- `evidence`: string — quoted code snippet or specific reference (≤200 chars)
- `explanation`: string — why this is a problem (≤300 chars)
- `suggested_fix`: string (optional) — proposed remediation (≤200 chars)
- `confidence`: number 0.0-1.0 — your confidence in this finding
- `mechanically_verifiable`: boolean — can a build/lint/test command verify the fix?
- `verification_class`: string (optional, only if mechanically_verifiable=true) — one of "lint_general", "lint_security", "type_check", "unit_test", "integration_test", "build", "format_check"

Emit ONLY findings you'd flag in real code review. Skip nits unless P3 specifically. Do NOT emit any text before or after the JSONL — your entire output must parse as JSONL.

If the diff has no findings worth reporting, emit a single empty line and exit.

PR diff follows:

---
