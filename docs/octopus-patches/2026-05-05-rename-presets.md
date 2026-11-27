# Patches 2026-05-05: Rename preset keys (drop `kuroboto_` prefix)

> **Atomic with konsensu PR-A.5.** This Octopus-side patch MUST apply
> simultaneously with the konsensu code rename. Either both apply or neither —
> mismatched state breaks `lib/preset-resolver.ts` (it looks up the active
> preset by name in `lineages.json:presets`).
>
> Rationale: legacy `kuroboto_` prefix carried over from the predecessor
> project. ADR 008 (private repo + pivot) and the kuroboto→konsensu rename
> are complete; preset keys carrying the predecessor prefix create ongoing
> identifier confusion. Per ADR 007 §Update history (2026-05-05), drop the
> prefix entirely — context is konsensu, prefix is redundant.

## Patch A: rename `kuroboto_zero_cost` → `zero_cost`

### Why

`~/.claude-octopus/config/lineages.json` has the active preset key
`kuroboto_zero_cost`. konsensu's `preset-resolver.ts` reads `config.active`
verbatim and looks up `config.presets[active]`. After konsensu PR-A.5 merges,
the resolver expects `zero_cost`. Without this patch, resolver throws:

```
konsensu: active preset "zero_cost" not found in lineages.json. ...
```

### Patch

```diff
 {
-  "active": "kuroboto_zero_cost",
+  "active": "zero_cost",
   "presets": {
-    "kuroboto_zero_cost": {
+    "zero_cost": {
       "providers": [...],
       ...
     },
```

## Patch B: rename `kuroboto_max` → `max`

### Why

Same rationale. The `max` opt-in preset (per ADR 007) is referenced from
path-override rules (e.g., `auth/payment/security` paths force higher preset).
After rename, those rules must point to `max` not `kuroboto_max`.

### Patch

```diff
   "presets": {
     "zero_cost": { ... },
-    "kuroboto_max": {
+    "max": {
       "providers": [...],
       ...
     }
   },
   "path_overrides": [
     {
       "patterns": ["**/auth/**", "**/payment/**", "**/security/**"],
-      "min_preset": "kuroboto_max"
+      "min_preset": "max"
     }
   ]
```

## Application procedure

1. Backup current state: `cp ~/.claude-octopus/config/lineages.json ~/.claude-octopus/config/lineages.json.bak.2026-05-05`
2. Apply Patch A and Patch B in the same edit (both keys, plus any reference in `path_overrides[].min_preset`, plus `auto_select.thresholds[].preset` if present).
3. Validate JSON: `jq empty ~/.claude-octopus/config/lineages.json` (no output = valid).
4. Smoke-test with konsensu's preset-resolver: `bun -e 'import { loadLineagesConfig, resolveActivePreset } from "./lib/preset-resolver.ts"; const { config } = await loadLineagesConfig(); console.log(resolveActivePreset(config).preset_name);'` should print `zero_cost`.
5. Sync timing: apply this patch ONLY when konsensu PR-A.5 lands on `main`. If applied earlier, konsensu's main breaks (resolver looks for `kuroboto_zero_cost`, finds `zero_cost`, throws).

## Re-application procedure (after octopus plugin update)

Octopus updates clobber the install. After plugin update:
1. Re-apply Patch A + B using the diffs above.
2. Re-validate steps 3-4.

## Verification

After patch + konsensu PR-A.5 merged:
```bash
# konsensu side
grep -r "kuroboto_zero_cost\|kuroboto_max" lib/ test/ docs/ scripts/ .github/  # → empty
# octopus side
jq -r '.active, (.presets | keys[])' ~/.claude-octopus/config/lineages.json
# → zero_cost
# → max
# → zero_cost
# (active matches a preset key; no kuroboto_* anywhere)
```
