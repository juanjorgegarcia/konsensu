# Patches 2026-05-01: Octopus runtime fixes for zero_cost on Windows

> Empirical-data event. Multiple bugs in Octopus 9.30.0 prevented `zero_cost`
> preset from running multi-vendor on Windows/MSYS. All providers now confirmed working
> via `probe-single` after these fixes (codex, gemini, copilot, opencode, ollama, openrouter,
> claude-sonnet — 7/7).

## Patch A: OpenRouter free model defaults

### Why

`lib/providers.sh:get_openrouter_model()` had paid Anthropic models hardcoded:
```bash
3) echo "anthropic/claude-opus-4-6${routing_suffix}" ;;
1) echo "anthropic/claude-haiku${routing_suffix}" ;;
*) echo "anthropic/claude-sonnet-4${routing_suffix}" ;;
```

Empirical failure: probe-d6 returned `HTTP 402` (Payment Required) on a free-only OR account. Function ignores `providers.json` `openrouter.default` field — uses its own hardcoded table.

### Patch

```diff
+    # konsensu patch 2026-05-01: OpenRouter free defaults
     case "$task_type" in
         coding|review)
             case "$complexity" in
-                3) echo "anthropic/claude-opus-4-6${routing_suffix}" ;;
-                1) echo "anthropic/claude-haiku${routing_suffix}" ;;
-                *) echo "anthropic/claude-sonnet-4${routing_suffix}" ;;
+                3) echo "qwen/qwen3-coder:free${routing_suffix}" ;;
+                1) echo "meta-llama/llama-3.2-3b-instruct:free${routing_suffix}" ;;
+                *) echo "nvidia/nemotron-3-super-120b-a12b:free${routing_suffix}" ;;
             esac ;;
         research|design)
-            echo "anthropic/claude-sonnet-4${routing_suffix}" ;;
+            echo "google/gemma-4-31b-it:free${routing_suffix}" ;;
         *)
-            echo "anthropic/claude-sonnet-4${routing_suffix}" ;;
+            echo "google/gemma-4-31b-it:free${routing_suffix}" ;;
     esac
```

## Patch B: roles.researcher routing format

### Why

`providers.json:routing.roles.researcher` was set to bare provider name `"gemini"`. The model resolver (`lib/model-resolver.sh:Tier 3`) treated this as a literal model name when resolving for any provider. Empirical failure: ollama agent → resolver returned "gemini" → `ollama run gemini` → ollama tried to pull a model named "gemini" (huge wrong manifest, exit 1).

### Patch

`~/.claude-octopus/config/providers.json`:
```diff
 "roles": {
-  "researcher": "gemini",
-  "code-reviewer-secondary": "copilot"
+  "researcher": "gemini:default",
+  "code-reviewer-secondary": "copilot:default"
 },
```

The resolver has explicit cross-provider-skip logic for `provider:capability` form (line 117-120) that doesn't fire for bare provider names. Adding `:default` makes routing intent explicit.

## Patch C: get_agent_model missing ollama/copilot cases

### Why

`lib/dispatch.sh:get_agent_model()` had a case statement mapping agent_type → provider. Missing `ollama*` and `copilot*` arms left `provider=""` for those agents, causing the resolver to fall through to hardcoded fallback `llama3.3` (42GB pull on user's machine — infeasible).

### Patch

```diff
 case "$agent_type" in
     codex*)      provider="codex" ;;
     gemini*)     provider="gemini" ;;
     claude*)     provider="claude" ;;
     openrouter*) provider="openrouter" ;;
     perplexity*) provider="perplexity" ;;
     qwen*)       provider="qwen" ;;
     opencode*)   provider="opencode" ;;
+    ollama*)     provider="ollama" ;;
+    copilot*)    provider="copilot" ;;
 esac
```

## Patch D: skip env -i isolation on Windows/MSYS

### Why

`lib/provider-routing.sh:build_provider_env()` uses `env -i` to isolate provider CLI environments. On Linux/macOS this strips most env vars and re-adds essentials. On Windows/MSYS this strips USERPROFILE, APPDATA, LOCALAPPDATA, SystemRoot, HOMEDRIVE, HOMEPATH, TEMP, TMP, nvm-managed paths — Node.js CLIs (codex, gemini) can't locate their auth/config dirs and silently exit.

Symptom: probe_single_agent stopped at "Updated metric 'provider'" with no result file. With `set -eo pipefail` active in orchestrate.sh, internal failures cascade silently.

Additional bug found while patching: `[[ -z "${OPENAI_API_KEY:-}" ]] && resolve_provider_env "OPENAI_API_KEY"` is a `&&`-chain whose exit status under `set -e` is the chain's last command. When `resolve_provider_env` returns 1 (key not findable), the chain returns 1, `set -e` aborts the function before reaching `return 0`. Wrapping in `{ ...; || true; }` block fixes.

### Patch

In `build_provider_env()`, prepend before the existing `case "$provider" in`:
```bash
# Windows/MSYS: skip env -i isolation (security model is moot on Windows since
# provider CLIs have full filesystem access regardless; benefits don't outweigh
# the breakage on Node.js CLIs that need Windows-specific env vars).
if [[ "${OCTOPUS_PLATFORM:-}" == MINGW* ]] || [[ "${OCTOPUS_PLATFORM:-}" == MSYS* ]] || [[ -n "${USERPROFILE:-}" ]]; then
    case "$provider" in
        codex*)
            [[ -z "${OPENAI_API_KEY:-}" ]] && { resolve_provider_env "OPENAI_API_KEY" 2>/dev/null || true; }
            ;;
        gemini*)
            [[ -z "${GEMINI_API_KEY:-}" ]] && { resolve_provider_env "GEMINI_API_KEY" 2>/dev/null || true; }
            [[ -z "${GOOGLE_API_KEY:-}" ]] && { resolve_provider_env "GOOGLE_API_KEY" 2>/dev/null || true; }
            ;;
    esac
    return 0
fi
```

## Files affected (both copies of providers.sh)

**TWO copies of `providers.sh` exist; both must be patched:**

1. `~/.claude/plugins/cache/nyldn-plugins/octo/<version>/scripts/lib/providers.sh` — plugin cache
2. `~/.claude-octopus/plugin/scripts/lib/providers.sh` — runtime install (what orchestrate.sh actually loads)

Patch B/C/D edits go to (#2) only since orchestrate.sh runs from there. Patch A goes to both for consistency.

## Validation

After all 4 patches applied (2026-05-01 session), all 7 providers return `Status: SUCCESS` via `orchestrate.sh probe-single`:

| Provider | Smoke output | Notes |
|---|---|---|
| codex | `Hello, I hope you're well.` | OAuth subscription, gpt-5.5 |
| gemini | `Hello and welcome to Gemini.` | OAuth subscription, gemini-3.1-pro-preview |
| copilot | (3KB structured output) | OAuth subscription |
| opencode | `Hello, I am here to help.` | google/gemini-2.5-flash default |
| ollama | `Hello! How can I assist you today?` | local, qwen2.5-coder |
| openrouter | `Hello! I am ready to begin your technical research project.` | google/gemma-4-31b-it:free (research task type) |
| claude-sonnet | (17KB synthesis) | parent context |

## Re-application after plugin upgrade

The runtime install (`~/.claude-octopus/plugin/`) is overwritten on plugin update. After any `octo` plugin upgrade:

1. Confirm new version: `cat ~/.claude-octopus/plugin/manifest.json | jq '.version'`
2. Verify patches missing: `grep -c "konsensu patch 2026-05-01" ~/.claude-octopus/plugin/scripts/lib/providers.sh ~/.claude-octopus/plugin/scripts/lib/provider-routing.sh ~/.claude-octopus/plugin/scripts/lib/dispatch.sh`. Each should be 0 if missing, ≥1 if present.
3. Re-apply all 4 patches above against the new version. Function signatures have been stable since v8.0; if changed, adapt.
4. Re-test smoke: `for p in codex gemini copilot opencode ollama openrouter; do orchestrate.sh probe-single "$p" "smoke" "smoke-$p" "smoke" 2>&1 | tail -1; done`. All should print result file paths with Status: SUCCESS.
5. Future konsensu CLI will include `konsensu doctor --apply-patches` to automate.

## Upstream contribution candidates

Per ADR 004, file these as issues / PRs to `github.com/nyldn/claude-octopus`:

- **Patch A**: `get_openrouter_model` should read defaults from `providers.json` rather than hardcoding paid models. Or accept `OPENROUTER_FREE_ONLY=1` env var.
- **Patch B**: `roles.researcher = "gemini"` (bare provider name) is ambiguous — resolver treats as model name. Either error on bare-provider-name routing or auto-promote to `provider:default`.
- **Patch C**: Missing `ollama*` and `copilot*` cases in `get_agent_model` provider mapping. Two-line fix.
- **Patch D**: `build_provider_env` env-isolation breaks Node.js CLIs on Windows/MSYS. Either expand the env preservation list or document the Windows incompatibility and skip isolation on that platform.

Each is small + isolated, easy to upstream.

## konsensu's design implication

These bugs validate ADR 004's "Negative" consequence ("konsensu inherits Octopus's bugs and limitations"). The trust-as-reviewer-cost framing (ADR 006) becomes especially load-bearing here: if konsensu invokes Octopus probe-single per provider and one of these silent-failure modes triggers, the consensus ensemble shrinks to a subset without the user knowing. The 3-round cap with manual escalation (ADR 005) would still fire eventually but the user wouldn't know whether escalation reflects genuine convergence failure or silent provider dropouts.

Recommendation: konsensu's `consensus-review` should NOT delegate model invocation to `orchestrate.sh probe-single`. Instead, dispatch CLIs directly per the recipe in `docs/research/2026-05-01-cli-and-model-inventory.md`. Octopus is the policy/preset/lineages source of truth; konsensu owns the actual CLI invocation. This separation is robust to upstream regressions.
