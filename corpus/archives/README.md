# Run corpus archives

Dated snapshot of `runs/`, which is gitignored and otherwise exists only on
working machines.

`runs-snapshot-20260913-public.tar.gz` — public subset of the 2026-09-13 snapshot.
Contains konsensu-on-konsensu reviews, BugsInPy defects and local/synthetic
fixtures. **Runs against two private codebases were removed before publication**
(about 400 findings), so totals here are lower than the 1,687 / 1,635 findings
quoted in the analysis documents, which were computed on the full corpus.

The corpus cannot be regenerated: the provider fleet that produced it is partly
gone (Gemini Code Assist for individuals was retired 2026-06-18; codex
`--full-auto` removed; the OpenRouter free roster turned over completely).

Restore with `tar -xzf runs-snapshot-20260913-public.tar.gz` from the repo root.
