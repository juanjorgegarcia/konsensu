# CLI & Model Inventory — 2026-05-01

> Audit of available CLIs, local models, and OpenRouter free tier on user's machine. Used to rebuild the `zero_cost` Octopus preset with verified-existing providers only (was aspirational, referenced ~5 nonexistent opencode model IDs).

## Summary

| Layer | Provider | Status | Cost |
|---|---|---|---|
| Subscription CLI | Claude Code | ✅ active (parent) | $0 marginal (Pro plan) |
| Subscription CLI | Codex CLI 0.125.0 (`gpt-5.5`) | ✅ verified | $0 marginal (ChatGPT Plus) |
| Subscription CLI | Gemini CLI 0.40.0 | ✅ verified | $0 marginal (Gemini Advanced) |
| Subscription CLI | Copilot CLI 1.0.39 | ✅ verified | $0 marginal (Copilot Pro) |
| Multi-model gateway | OpenCode 1.14.20 | ✅ installed, 30+ models accessible | mostly paid; user opted out of paid OpenCode use |
| Local | Ollama | ✅ 10 models pulled | $0, local GPU/CPU |
| Free API | OpenRouter | ✅ 33+ models verified `:free` | $0, rate-limited per OR free tier |
| — | Qwen CLI | ❌ not installed | accessible via Ollama (`qwen2.5-coder`) and OpenRouter (`qwen3-coder:free`) |
| — | Perplexity CLI | ❌ not installed | optional; substitutable by Gemini for research |

## Subscription CLIs (4)

All verified working via `--version`:

```text
gemini  0.40.0    /c/nvm4w/nodejs/gemini
codex   0.125.0   /c/nvm4w/nodejs/codex          (default model: gpt-5.5)
copilot 1.0.39    /c/Users/juanj/AppData/Local/Microsoft/WinGet/Links/copilot
opencode 1.14.20  /c/ProgramData/chocolatey/bin/opencode
```

Codex config (`~/.codex/config.toml`): `personality = "pragmatic"`, `model = "gpt-5.5"`, `model_reasoning_effort = "high"`.

Gemini, Copilot, OpenCode have no project-local config detected.

## Ollama local models (10)

```text
NAME                    SIZE     LINEAGE                  USE
devstral:24b            14 GB    Mistral code-engineering  large code reasoning (partial CPU offload on 12GB GPU)
mistral-small:latest    14 GB    Mistral general 24B       general tasks
qwen2.5-coder:14b       9.0 GB   Alibaba code              primary local code voice (fits Q4 GPU)
qwen2.5-coder:latest    4.7 GB   Alibaba code (smaller)    fast Eastern code voice
mistral:7b              4.4 GB   Mistral classic           small general
phi3.5:latest           2.2 GB   Microsoft small-model     distinct-architecture lineage
nemotron-mini:4b        2.7 GB   NVIDIA fine-tune          distinct lineage
deepseek-r1:latest      5.2 GB   DeepSeek RL-reasoning     reasoning-tuned
deepseek-coder:6.7b     3.8 GB   DeepSeek code             smallest in Spec R H1 fleet, validated useful
llama3.1:latest         4.9 GB   Meta general              fallback general
```

Hardware: RTX 3080 12GB VRAM + 32GB RAM. Models ≤9GB fit GPU full Q4. 14GB+ partial CPU offload (workable but slower wall-clock).

Distinct lineages locally: **Alibaba (Qwen) × Mistral × Microsoft (Phi) × NVIDIA (Nemotron) × DeepSeek × Meta (Llama)** = 6 distinct.

## OpenRouter free tier — verified models (selected, 33+ total)

Queried from `https://openrouter.ai/api/v1/models` and filtered `pricing.prompt == 0 && pricing.completion == 0`.

Curated subset adopted into Octopus config:

| Alias | Model ID | Lineage | Context | Use case |
|---|---|---|---|---|
| `free_general` (default) | `google/gemma-4-31b-it:free` | Google open-weight | 262K | general fallback |
| `free_coding` | `qwen/qwen3-coder:free` | Alibaba code-tuned | 262K | premium coding/review |
| `free_eastern_large` | `nvidia/nemotron-3-super-120b-a12b:free` | NVIDIA Nemotron Super | 262K | large Eastern (proxy) |
| `free_long_ctx` | `openrouter/owl-alpha` | OpenRouter Owl | 1M | very long context |
| `free_minimax` | `minimax/minimax-m2.5:free` | MiniMax | 196K | distinct Eastern |
| `free_glm` | `z-ai/glm-4.5-air:free` | Zhipu GLM (z-ai distrib) | 131K | distinct Eastern (replaced free_hy3 2026-05-09; tencent:free delisted by OR) |
| `free_ring` | `inclusionai/ring-2.6-1t:free` | inclusionAI Ring 1T | 262K | huge-MoE Eastern (replaced free_ling 2026-05-09; ling:free delisted by OR, sibling preserved) |
| `free_baidu` | `baidu/cobuddy:free` | Baidu | 131K | big-tech Eastern (added 2026-05-09 to compensate for tencent loss) |
| `free_nemotron_small` | `nvidia/nemotron-3-nano-30b-a3b:free` | NVIDIA Nano | 256K | small fast |
| `free_qwen_coder` | `qwen/qwen3-coder:free` | Alibaba code-tuned | 262K | code review |
| `free_llama_70b` | `meta-llama/llama-3.3-70b-instruct:free` | Meta | 65K | classical baseline |
| `free_gpt_oss_120b` | `openai/gpt-oss-120b:free` | OpenAI open-weight | 131K | distinct OpenAI lineage |

Other notable free models in the catalog (not yet wired into presets):
- `liquid/lfm-2.5-1.2b-thinking:free` (32K) — tiny reasoning model, useful for fast triage
- `google/gemma-3-{4b,12b,27b}-it:free` — smaller Gemma variants
- `nousresearch/hermes-3-llama-3.1-405b:free` (131K) — research-tuned 405B

## OpenCode model catalog (informational — not used in zero_cost preset)

OpenCode is installed and exposes 30+ models. User does NOT use OpenCode paid for this preset; available list captured for future reference:

```
opencode/{claude-haiku-4-5, claude-opus-4-{1,5,6,7}, claude-sonnet-4{,-5,-6},
gemini-3-flash, gemini-3.1-pro, glm-5{,1}, gpt-5{,-codex,-nano}, gpt-5.{1,2,3,4,5}{-codex,-pro,-mini,-nano,...},
gpt-5.5{,-pro}, gpt-5.4-codex-spark, ...}
```

The 5 `opencode:*-free` IDs referenced in the prior aspirational `zero_cost` preset (`ling-2.6-flash-free`, `trinity-large-preview-free`, `nemotron-3-super-free`, `minimax-m2.5-free`, `hy3-preview-free`) are **not present** in OpenCode's catalog. They exist on OpenRouter (`:free`) and have been remapped accordingly.

## Octopus integration: known issues

### Issue 1 (PATCHED): hardcoded paid Anthropic in openrouter agent

`lib/providers.sh:get_openrouter_model()` had `anthropic/claude-{opus-4-6,sonnet-4,haiku}` hardcoded as defaults. This made the openrouter agent always charge against paid OR credits regardless of `providers.json` config — broke `zero_cost` smoke (HTTP 402). Patched 2026-05-01 to use OpenRouter free tier models. See `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md`. **Critical:** two file copies exist — `~/.claude/plugins/cache/.../scripts/lib/providers.sh` AND `~/.claude-octopus/plugin/scripts/lib/providers.sh`. The runtime install (second path) is what's loaded by orchestrate.sh; patching only the cache has no effect. Both must be patched. Smoke test 2026-05-01 confirmed: after patching #2, `probe-single openrouter` returned `Status: SUCCESS` with free model. Patch will be overwritten on plugin upgrade — re-apply via the documented procedure.

### Issue 2 (open): model alias resolution path uncertain

`probe-single openrouter` calls `execute_openrouter` which calls `get_openrouter_model(task_type, complexity)` — this ignores any model alias passed in the lineages.json provider entry (`openrouter:free_ling` etc). Effectively, all openrouter agents currently route to the same model per task_type. Cross-lineage diversity from OpenRouter free tier is not achieved by Octopus probe alone; konsensu's eventual review pipeline must invoke OpenRouter models directly per lineage entry, not through `probe-single openrouter`.

This is acceptable for konsensu's design: Octopus is the parallel-invocation primitive, but konsensu's review pipeline reads `providers` from lineages.json and dispatches each one specifically. The probe-single mismatch is a limitation of Octopus's `/octo:probe`, not of konsensu's review pipeline.

### Issue 3 (open): `OPENROUTER_API_KEY` not in current shell env

Moved key to Windows user env via `setx` earlier this session. `setx` only persists for FUTURE shell sessions; current Bash inherits parent's env which lacks the key. New Claude Code session will have it. Smoke tests of openrouter agent in this current session require passing `OPENROUTER_API_KEY=...` inline, or restarting Claude Code.

## Files modified 2026-05-01

| File | Change |
|---|---|
| `~/.claude/plugins/cache/nyldn-plugins/octo/9.30.0/scripts/lib/providers.sh` | Patched `get_openrouter_model()` lines ~771-789 to use OpenRouter free tier models |
| `~/.claude-octopus/config/providers.json` | `openrouter` block: free model defaults + `free_*` alias keys |
| `~/.claude-octopus/config/lineages.json` | `zero_cost` preset: 16 verified-existing providers (was 17 with 5 nonexistent) |
| `docs/octopus-patches/2026-05-01-openrouter-free-defaults.md` | (this session) Patch record |
| `docs/research/2026-05-01-cli-and-model-inventory.md` | (this file) |

## Recommendation for konsensu's review pipeline

When konsensu's `consensus-review` command dispatches reviewers, it should:

1. Read `lineages.json` `zero_cost` `providers` array
2. For each entry, dispatch via the **direct CLI** (not via Octopus `probe-single openrouter`):
   - `claude` → `claude -p ...` (subprocess) with appropriate prompt + diff
   - `codex` → `codex exec ...`
   - `gemini` → `gemini -p ...`
   - `copilot` → `copilot --no-stream ...` or equivalent
   - `openrouter:KEY` → `curl -X POST https://openrouter.ai/api/v1/chat/completions ...` with `model = providers.json["openrouter"][KEY]`
   - `ollama:KEY` → `ollama run providers.json["ollama"][KEY] ...`
3. This bypasses Octopus's probe model-resolution bug entirely while still using its preset config

This matches ADR 004's stance: konsensu **uses Octopus for invocation** but does the **policy resolution** (lineage entry → concrete model + CLI) itself. The current Octopus `probe-single openrouter` is one possible invocation path, not the only one — and for cross-lineage fidelity, direct dispatch is more correct.
