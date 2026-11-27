# Label identity keys — key judgments to content, never to a derived grouping

**Date:** 2026-09-13

## What

A human judgment ("is this finding real?") must be stored against something
that does not move. Storing it against a cluster identifier ties the judgment
to the matcher's opinion, and the matcher is a parameter we intend to vary.

## Why it mattered

The matcher sensitivity study re-clusters the corpus under several identity
functions. Labels keyed to `(run_id, cluster_id)` would have to be redone by
hand after every re-clustering, because `r1-c0` groups different findings under
each key. Labels keyed to a content hash of the raw finding survive all of
them, and one labeling pass then answers singleton precision, per-lineage
precision, and — the one that matters — whether the merges the matcher made
were correct, since the labels of everything it merged are visible.

## Evidence

`cluster_id` is a per-run row number of the form `r${round}-c${idx}`. Across
1635 findings there are only 148 distinct values, and `r1-c0` occurs 76 times.
It is a position, not an identity.
(`docs/research/2026-09-12-prior-art-and-thesis-status.md` §8)

Merge rate over the same 1687 raw findings, varying only the identity function:
0.4% under the current key, 25.9% dropping title, 50.1% on path alone. The
number of multi-lineage groups moves from 7 to 255. (§3, same file)

Same principle already recorded as a preference: *"judging once, with
deliberate re-presentation for self-consistency checks"* — re-presentation is a
measurement of rater consistency only if the judgment is keyed to the finding.

## Theoretical parallel

Normalisation, and the distinction between a natural key and a surrogate key.
Also the general rule in measurement design: never store a derived quantity
where the underlying observation would do, because the derivation will change.

## How to apply it

Label store schema: `content_hash → {verdict, rater, timestamp, rubric_version,
duplicate_of}`. Never `cluster_id`. Record `duplicate_of` as a reference to
another content hash, not free text, so the rater's own dedupe error rate
becomes a measured result.

## What would falsify it

If the identity function were frozen forever — if we published one matcher and
never varied it — cluster-keyed labels would cost nothing. That is precisely
the assumption the matcher study exists to break.
